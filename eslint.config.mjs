import typescriptEslint from "typescript-eslint";
import eslintComments from "@eslint-community/eslint-plugin-eslint-comments";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "out/**",
      "build/**",
      "coverage/**",
      "**/*.min.js",
    ],
  },
  {
    files: ["**/*.ts"],
  },
  {
    plugins: {
      "@typescript-eslint": typescriptEslint.plugin,
      "@eslint-community/eslint-comments": eslintComments,
    },
    languageOptions: {
      parser: typescriptEslint.parser,
      ecmaVersion: 2022,
      sourceType: "module",
    },
    rules: {
      "@typescript-eslint/naming-convention": [
        "warn",
        {
          selector: "import",
          format: ["camelCase", "PascalCase"],
        },
      ],
      curly: "warn",
      eqeqeq: "warn",
      "no-throw-literal": "warn",
      semi: "warn",
      "@eslint-community/eslint-comments/disable-enable-pair": [
        "error",
        { allowWholeFile: false },
      ],
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      "@eslint-community/eslint-comments/no-unused-disable": "error",
      "@eslint-community/eslint-comments/require-description": "error",
    },
  },
  {
    files: ["src/test/**/*.ts"],
    linterOptions: {
      noInlineConfig: true,
    },
    rules: {
      "no-unreachable": "error",
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/internal/**"],
              message: "Test features through their public index.ts entrypoint, not internal/*.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name=/^(skip|only|todo)$/][callee.object.name=/^(test|it|specify|suite|describe|context|liveTest)$/]",
          message: "Do not commit skipped, focused (.only), or .todo tests; select tests via the runner.",
        },
        {
          selector:
            "CallExpression[callee.object.type='ThisExpression'][callee.property.name='skip']",
          message: "Do not skip tests with this.skip(); select tests via the runner.",
        },
      ],
    },
  },
];
