import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // cli.ts is argument plumbing and studio/export.ts is the snapshot builder;
      // both are exercised by hand in the demo, not by the suite.
      exclude: ["src/cli.ts", "src/studio/export.ts", "src/**/*.d.ts"],
      reporter: ["text-summary", "lcov"],
      thresholds: {
        statements: 80,
        branches: 68,
        functions: 90,
        lines: 80,
      },
    },
  },
});
