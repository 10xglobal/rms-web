import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
import prettier from "eslint-config-prettier";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  prettier,
  {
    rules: {
      // "any" needs a justification comment, so make it an error rather than a warning.
      "@typescript-eslint/no-explicit-any": "error",
      // The em dash is banned project wide. Also catches it inside string literals and templates.
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/\\u2014/]",
          message:
            "The em dash character is not allowed. Use commas, periods, colons or parentheses.",
        },
        {
          selector: "TemplateElement[value.raw=/\\u2014/]",
          message:
            "The em dash character is not allowed. Use commas, periods, colons or parentheses.",
        },
      ],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "public/mockServiceWorker.js",
    ],
  },
];

export default eslintConfig;
