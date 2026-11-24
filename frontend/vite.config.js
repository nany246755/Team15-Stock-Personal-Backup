import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// While developing, /cognito goes to Floci and /api to the local backend, so the browser sees one address.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        '/cognito': { target: env.COGNITO_PROXY_TARGET || 'http://localhost:4566', changeOrigin: true, rewrite: () => '/' },
        '/api': { target: env.API_PROXY_TARGET || 'http://127.0.0.1:4001', changeOrigin: true },
      },
    },
  };
});
