import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // No proxy needed in production; API calls use VITE_API_URL or /api fallback
  server: {}
});