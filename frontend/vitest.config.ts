import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    pool: "threads",
    hookTimeout: 60000,
    testTimeout: 20000,
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", ".next"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    typecheck: {
      tsconfig: "./tsconfig.vitest.json",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts", "src/**/*.test.*", "src/**/*.spec.*"],
      // Sprint 6 ratchet (31 Dec 2026): measured ~43% lines / ~40% branches / ~32% functions /
      // ~42% statements; floors raised to 38/35/28/37 (target >=35% lines).
      thresholds: {
        lines: 38,
        branches: 35,
        functions: 28,
        statements: 37,
        // Module-level floors below the measured unit baseline.
        "src/lib/**": { lines: 60 },
        "src/stores/**": { lines: 60 },
        "src/services/**": { lines: 60 },
      },
    },
    reporters: process.env.CI ? ["default", "junit"] : ["default"],
    outputFile: process.env.CI ? "test-results/junit.xml" : undefined,
  },
});
