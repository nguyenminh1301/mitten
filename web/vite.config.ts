import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = process.env.MITTEN_API_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': api, '/twilio': api, '/health': api } },
});
