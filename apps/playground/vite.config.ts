import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  build:
    mode === "test"
      ? { rolldownOptions: { input: ["index.html", "e2e/fixture.html", "e2e/gap.html"] } }
      : undefined,
}));
