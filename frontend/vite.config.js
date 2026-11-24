import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/api/products": {
        target: "http://localhost:3001",
        changeOrigin: true
      },
      "/api/pricing": {
        target: "http://localhost:3001",
        changeOrigin: true
      },
      "/api/repricing": {
        target: "http://localhost:3001",
        changeOrigin: true
      },
      "/api/dashboard/products": {
        target: "http://localhost:3001",
        changeOrigin: true
      },
      "/api/owner": {
        target: "http://localhost:3001",
        changeOrigin: true
      }
    }
  }
});
