import js from "@eslint/js";
import tseslint from "typescript-eslint";

/** Service rules use interfaces of src/core, so that tests can replace everything outside (README, "Structure"). */
const AZURE_SDK = ["@azure/*", "openai", "openai/*"];

export default tseslint.config(
  { ignores: ["dist/**", "out/**", "coverage/**", "src/generated/**"] },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.mts"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      // Answers of outside services are checked although their types promise more, and the rule overlooks values set in callbacks.
      "@typescript-eslint/no-unnecessary-condition": "off",
      eqeqeq: "error",
      "no-console": "error",
      "no-eval": "error",
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/core/clock.ts"],
    rules: {
      // The current time comes from the clock of src/core/clock.ts, which tests can set.
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "Use the clock that the class or runtime was given." },
        { selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']", message: "Use the clock that the class or runtime was given." },
      ],
    },
  },
  {
    files: ["src/services/**/*.ts", "src/functions/**/*.ts"],
    ignores: ["src/services/container.ts"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: AZURE_SDK, message: "Azure clients are created in src/services/container.ts only." }] }] },
  },
  {
    // Tests read any field of a JSON answer, and replacements are asynchronous only because the real parts are.
    files: ["test/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-base-to-string": "off",
      "@typescript-eslint/require-await": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { Buffer: "readonly", console: "readonly", process: "readonly" } },
  },
);
