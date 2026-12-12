const tsPluginModule = await import("@typescript-eslint/eslint-plugin");
const tsPlugin = tsPluginModule.default ?? tsPluginModule;
const importPluginModule = await import("eslint-plugin-import");
const importPlugin = importPluginModule.default ?? importPluginModule;

export default [
  {
    ignores: ["dist/**", "node_modules/**", "prisma/**", "*.config.*", "*.json"],
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: (await import("@typescript-eslint/parser")).default,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        project: "./tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      import: importPlugin,
    },
    rules: {
      ...tsPlugin.configs["flat/recommended-type-checked"].rules,
      ...tsPlugin.configs["flat/stylistic-type-checked"].rules,
      "import/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", "parent", "sibling", "index"],
          pathGroups: [
            { pattern: "@/**", group: "internal" },
            { pattern: "@cafe/**", group: "external" },
          ],
          pathGroupsExcludedImportTypes: ["builtin"],
          alphabetize: { order: "asc", caseInsensitive: true },
          "newlines-between": "always",
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-floating-promises": "warn",
      "@typescript-eslint/no-misused-promises": "warn",
      "@typescript-eslint/require-await": "warn",
    },
  },
];
