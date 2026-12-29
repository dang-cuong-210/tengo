import js from "@eslint/js";
import ts from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
export default ts.config(
  {
    ignores: [
      "dist",
      ".bundle-test-dist",
      "node_modules",
      "test-results",
      "playwright-report",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": hooks },
    rules: { ...hooks.configs.recommended.rules },
  },
  {
    files: ["public/offline/study.js"],
    languageOptions: { globals: {
      document: "readonly", navigator: "readonly", caches: "readonly", window: "readonly",
      setTimeout: "readonly", clearTimeout: "readonly",
    } },
  },
  {
    files: ["public/offline/worker.js"],
    languageOptions: { globals: {
      self: "readonly", caches: "readonly", URL: "readonly", Request: "readonly", fetch: "readonly",
    } },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", URL: "readonly" },
    },
  },
);
