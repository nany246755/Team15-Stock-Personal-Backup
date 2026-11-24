import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = {
    ...loadEnv(mode, process.cwd(), ""),
    ...process.env
  };

  const productsTarget =
    env.PRODUCTS_API_PROXY_TARGET || "http://localhost:3001";

  const salesTarget =
    env.API_PROXY_TARGET || "http://127.0.0.1:4001";

  const cognitoTarget =
    env.COGNITO_PROXY_TARGET || "http://localhost:4566";

  return {
    plugins: [
      react(),
      tailwindcss()
    ],

    server: {
      proxy: {

        // =====================================
        // NANY - PRODUCTS LAMBDA
        // Port 3001
        // =====================================

        "/api/products": {
          target: productsTarget,
          changeOrigin: true
        },

        "/api/pricing": {
          target: productsTarget,
          changeOrigin: true
        },

        "/api/repricing": {
          target: productsTarget,
          changeOrigin: true
        },

        "/api/dashboard/products": {
          target: productsTarget,
          changeOrigin: true
        },

        // Owner Approvals and User Management

        "/api/owner": {
          target: productsTarget,
          changeOrigin: true
        },

        // =====================================
        // ANDRO - SALES BACKEND
        // Port 4001
        // =====================================

        // General API fallback.
        // Keep this AFTER the specific Products routes.

        "/api": {
          target: salesTarget,
          changeOrigin: true
        },

        // =====================================
        // SHARED COGNITO / FLOCI
        // Port 4566
        // =====================================

        "/cognito": {
          target: cognitoTarget,
          changeOrigin: true,
          rewrite: () => "/"
        }

      }
    }
  };
});