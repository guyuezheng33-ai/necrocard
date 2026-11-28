// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Minimal flat config: the lint gate exists to catch real slips (mutable bindings that
 * never mutate, unused names), not to restyle a finished codebase. Type-aware rules are
 * off; `npm run typecheck` owns types.
 */
export default tseslint.config(
  { ignores: ["dist/**", "coverage/**", "node_modules/**", "demo/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    rules: {
      "prefer-const": "error",
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  {
    // The share codec is deliberately dual-environment: injected into the browser page and
    // required by Node tests. Its globals exist in both hosts; catch bindings are unused by design.
    files: ["src/studio/share-codec.cjs"],
    languageOptions: {
      globals: { TextEncoder: "readonly", TextDecoder: "readonly", btoa: "readonly", atob: "readonly", module: "writable" },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
);