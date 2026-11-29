import { defineConfig } from "vite";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

export default defineConfig({
  root: "src/renderer/topbar",
  base: "./",
  build: {
    outDir: "../../../.vite/renderer/topbar",
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      "~shared": path.resolve(root, "src/shared"),
    },
  },
});
