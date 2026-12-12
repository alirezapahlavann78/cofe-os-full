const tsPluginModule = await import('@typescript-eslint/eslint-plugin');
const tsPlugin = tsPluginModule.default ?? tsPluginModule;
const tsParserModule = await import('@typescript-eslint/parser');
const tsParser = tsParserModule.default ?? tsParserModule;

export default [
  {
    ignores: ['.next/**', 'node_modules/**', 'dist/**', '*.js', '*.cjs', '*.mjs'],
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      ...tsPlugin.configs['flat/recommended'].rules,
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
];
