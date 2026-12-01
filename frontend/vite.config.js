import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// In development the browser talks to the Vite server (http://localhost:5173) and Vite forwards
// /api to the API Gateway, so no CORS setup is needed. Change the target in .env if your gateway is elsewhere.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_GATEWAY_URL || 'http://localhost:4000';
  return {
    plugins: [react()],
    server: { port: 5173, proxy: { '/api': { target, changeOrigin: true } } },
  };
});
