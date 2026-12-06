import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import os from "os";
import path from "path";

export default defineConfig({
  plugins: [react()],
  // keep Vite cache outside OneDrive (avoids EPERM errors)
  cacheDir: path.join(os.tmpdir(), "vite-cost-monitoring-3rd"),
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
      "/reinforcement-drawings": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
