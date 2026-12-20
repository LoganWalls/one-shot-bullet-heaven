import { defineConfig } from "vite";

export default defineConfig({
  root: ".",
  base: "./",
  build: { target: "es2022", outDir: "dist" },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true }
});
