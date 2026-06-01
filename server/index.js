import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server } from 'socket.io';
import connectDB from './config/db.js';

import authRoutes from './routes/authRoutes.js';
import taskRoutes from './routes/taskRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import roleRoutes from './routes/roleRoutes.js';
import { registerWorkplaceSocket } from './sockets/workplaceSocket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
const server = http.createServer(app);


const ALLOWED_ORIGIN = process.env.CLIENT_URL || 'https://ai-work-simulator.vercel.app';
const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'];

const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGIN,
    credentials: true,
    methods: ALLOWED_METHODS,
  }
});

app.set('io', io);

const corsOptions = {
  origin: ALLOWED_ORIGIN,
  credentials: true,
  methods: ALLOWED_METHODS,
  allowedHeaders: ['Content-Type', 'Authorization'],
};

//preflight requests before anything else
app.options('/{*any}', cors(corsOptions));
app.use(cors(corsOptions));

app.use(express.json());

connectDB();

app.use('/api/auth', authRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/roles', roleRoutes);

registerWorkplaceSocket(io);

app.get('/', (req, res) => {
  res.send('AI Workplace Simulator API is running...');
});

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
