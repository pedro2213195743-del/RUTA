import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const rawEnv = (process.env.VITE_RUTA_API_URL || "").trim();
const unwrapped = /^\[[^\]]*\]\(([^)]+)\)$/.exec(rawEnv)?.[1]?.trim() || rawEnv;

export default defineConfig({
  base: "./",
  plugins: [react()],
  ...(unwrapped ? { define: { "import.meta.env.VITE_RUTA_API_URL": JSON.stringify(unwrapped) } } : {})
});
