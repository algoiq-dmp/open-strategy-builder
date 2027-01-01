import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: { JWT_SECRET: 'test-only-secret' },
    include: ['src/**/*.{test,spec}.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/**/*.spec.*', 'src/**/*.test.*'],
      // Sprint 6 ratchet (31 Dec 2026): measured 70.1% lines / 55.97% branches /
      // 60.79% functions / 67.19% statements; floors raised to 65/52/57/64 (target >=50% lines).
      thresholds: {
        lines: 65,
        branches: 52,
        functions: 57,
        statements: 64,
        // Module-level floors (conservative below the measured unit baseline;
        // CI integration coverage only adds lines and keeps them green).
        'src/modules/external-source/**': { lines: 75 },
        'src/modules/strategies/**': { lines: 75 },
        'src/modules/connectivity/**': { lines: 70 },
        'src/modules/strategy-testing/**': { lines: 60 },
        'src/modules/rule-evaluator/**': { lines: 85 },
        'src/modules/engine-registry/**': { lines: 75 },
        'src/modules/kuber-alpha-compat/**': { lines: 80 },
      },
    },
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: process.env.CI ? 'test-results/junit.xml' : undefined,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
