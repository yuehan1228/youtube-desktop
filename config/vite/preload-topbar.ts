import { defineConfig } from "vite";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

export default defineConfig({
  build: {
    outDir: ".vite/preload/topbar",
  },
  resolve: {
    alias: {
      "~shared": path.resolve(root, "src/shared"),
    },
  },
});
