import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  // tsconfig keeps JSX as-is for Next ("preserve"); tests need it compiled.
  oxc: { jsx: { runtime: "automatic" } },
  // The heaviest tests (two offline runs streamed at once, every follow-up click) take about 2s on a quiet machine. The
  // default 5s limit failed them when the dev server was compiling alongside, so a red run didn't mean a real break.
  test: { include: ["src/**/*.test.ts"], testTimeout: 20_000 },
});
