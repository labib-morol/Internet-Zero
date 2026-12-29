import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// SSR build of the static preview: bundle every dependency so node can load it.
export default defineConfig({
  plugins: [react()],
  ssr: { noExternal: true },
  build: { ssr: "preview/render.tsx", outDir: "preview-dist/ssr", emptyOutDir: true },
});
