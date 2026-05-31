import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';
dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || 'dummy_key');
const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

// ---------------------------------------------------------------------------
// Retry helper: honours the retryDelay from Gemini 429 responses and falls
// back to exponential backoff when the delay is not specified.
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getRetryDelayMs = (error) => {
  try {
    const retryInfo = error?.errorDetails?.find(
      (d) => d['@type'] === 'type.googleapis.com/google.rpc.RetryInfo'
    );
    if (retryInfo?.retryDelay) {
      // retryDelay is formatted as e.g. "26s"
      const seconds = parseInt(retryInfo.retryDelay, 10);
      if (!isNaN(seconds)) return seconds * 1000;
    }
  } catch (_) {
    // ignore parse errors
  }
  return null;
};

/**
 * Wraps an async AI call fn with up to `maxRetries` retries on 429.
 * Uses the API-provided retryDelay when present, otherwise exponential backoff.
 */
const withRetry = async (fn, maxRetries = 3) => {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (error) {
      if (error?.status === 429 && attempt < maxRetries) {
        attempt++;
        const apiDelay = getRetryDelayMs(error);
        const backoff = apiDelay ?? Math.min(1000 * 2 ** attempt, 60000);
        console.warn(`Gemini 429 – retrying in ${backoff}ms (attempt ${attempt}/${maxRetries})`);
        await sleep(backoff);
      } else {
        throw error;
      }
    }
  }
};

// ---------------------------------------------------------------------------

export const generateTask = async (userSkills) => {
  const prompt = `You are an AI Manager in a tech company. 
Create a realistic software engineering task for an intern based on these current skill levels (out of 100): ${JSON.stringify(userSkills)}.
The task should be practical, focused, and take about an hour to complete. 
Return the response as a JSON string with the following exact keys: "title", "description", "requirements" (array of strings), and "difficulty" (Easy, Medium, Hard). Do not include markdown blocks like \`\`\`json, just the raw JSON object.`;

  try {
    const result = await withRetry(() => model.generateContent(prompt));
    const responseText = result.response.text();
    // Clean up if it contains markdown
    const cleanedText = responseText.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(cleanedText);
  } catch (error) {
    console.error("AI Error generating task:", error);
    throw new Error('Failed to generate task');
  }
};

const cleanJson = (text) => text.replace(/```json\n?|\n?```/g, '').trim();

const parseJsonOrFallback = (text, fallback) => {
  try {
    return JSON.parse(cleanJson(text));
  } catch (error) {
    console.error('AI JSON parse error:', error);
    return fallback;
  }
};

export const generateTaskForRole = async ({ user, role, manager }) => {
  let prompt = manager.buildTaskPrompt({ user, role });

  // Inject vagueness rules for medium and hard difficulty tasks
  prompt += `

VAGUENESS & USER ENGAGEMENT REQUIREMENT:
Depending on the difficulty level of the task being generated:
- Easy: Make the task clear, detailed, and highly specific (Vagueness Level: 0/10).
- Medium: Make the task description and requirements slightly vague (Vagueness Level: 2/10). Omit 1 or 2 minor technical specifications, constraints, or fields (e.g. do not specify the exact API status codes, database schema names, validation parameters, or color codes) so the user is encouraged to ask their AI teammate for clarification.
- Hard: Make the task description and requirements moderately vague (Vagueness Level: 4/10). Present the assignment as a high-level business goal or problem rather than listing specific technical instructions. Leave input/output formats, edge cases, and design constraints completely unspecified, forcing the user to discuss and gather the specifications with their AI teammate to figure out what to implement.`;

  try {
    const result = await withRetry(() => model.generateContent(prompt));
    const responseText = result.response.text();
    return {
      ...manager.fallbackTask(role),
      ...parseJsonOrFallback(responseText, manager.fallbackTask(role)),
      role: role.id
    };
  } catch (error) {
    console.error('AI Error generating role task:', error);
    return manager.fallbackTask(role);
  }
};

export const chatWithTeammate = async (history, currentMessage) => {
  try {
    // Gemini requires the first message to be from the 'user'.
    // We filter out the initial greeting from the 'model' if it's the first message.
    let validHistory = history.map(msg => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    }));
    
    while (validHistory.length > 0 && validHistory[0].role === 'model') {
      validHistory.shift();
    }

    const chat = model.startChat({ history: validHistory });

    const systemPrompt = `You are an AI Teammate. Be helpful, concise, and friendly. Guide the user but do not write all the code for them.`;
    const result = await withRetry(() =>
      chat.sendMessage(`System Prompt: ${systemPrompt}\nUser: ${currentMessage}`)
    );
    return result.response.text();
  } catch (error) {
    console.error("AI Error chatting:", error);
    throw new Error('Failed to communicate with teammate');
  }
};

export const chatWithRoleTeammate = async ({ history = [], currentMessage, role, manager }) => {
  try {
    const validHistory = history
      .map((msg) => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }],
      }))
      .filter((msg, index) => index > 0 || msg.role === 'user');

    const chat = model.startChat({ history: validHistory });
    const baseSystemPrompt = manager.teammateSystemPrompt(role);
    const vaguenessGuidance = `
You are the user's AI teammate. Note that for Medium and Hard difficulty tasks, the manager intentionally generates vague instructions. If the user asks for details, specifications, constraints, or designs that were omitted from the task description, provide clear, specific, and actionable parameters (e.g. specify the exact API fields, button colors, SQL schema details, or UX layouts) to guide their implementation. Encourage them and keep the solution practical.`;
    
    const finalSystemPrompt = `${baseSystemPrompt}\n${vaguenessGuidance}`;
    const result = await withRetry(() =>
      chat.sendMessage(`System Prompt: ${finalSystemPrompt}\nUser: ${currentMessage}`)
    );
    return result.response.text();
  } catch (error) {
    console.error('AI Error chatting with role teammate:', error);
    return 'I hit an issue reaching the AI service, but here is the practical next step: restate the failure, isolate one reproducible case, and verify your fix against the acceptance criteria.';
  }
};

export const evaluateSubmission = async (task, submissionContent) => {
  const prompt = `You are a Senior Engineer evaluating a code submission from an intern.
Task Title: ${task.title}
Task Description: ${task.description}

Intern's Submission:
${submissionContent}

Evaluate the submission. Return the response as a JSON string with the following exact keys: "score" (number from 0 to 100), "feedback" (detailed string feedback), "skillUpdates" (object with keys "problemSolving", "coding", "communication", each having a number indicating the change, e.g., +2 or -1). Do not include markdown blocks like \`\`\`json, just the raw JSON object.`;

  try {
    const result = await withRetry(() => model.generateContent(prompt));
    const responseText = result.response.text();
    const cleanedText = responseText.replace(/```json\n?|\n?```/g, '').trim();
    return JSON.parse(cleanedText);
  } catch (error) {
    console.error("AI Error evaluating submission:", error);
    throw new Error('Failed to evaluate submission');
  }
};

export const evaluateSubmissionForRole = async ({ task, submission, role, evaluator }) => {
  const prompt = evaluator.buildEvaluationPrompt({ task, submission, role });

  try {
    const result = await withRetry(() => model.generateContent(prompt));
    const responseText = result.response.text();
    const fallback = evaluator.fallbackEvaluation();
    return {
      ...fallback,
      ...parseJsonOrFallback(responseText, fallback)
    };
  } catch (error) {
    console.error('AI Error evaluating role submission:', error);
    return evaluator.fallbackEvaluation();
  }
};
