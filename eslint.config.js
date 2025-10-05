import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const [, eslintRecommendedRules, typeCheckedRules] = tseslint.configs.recommendedTypeChecked;

export default [
  {
    ignores: ['dist', 'node_modules'],
  },
  js.configs.recommended,
  {
    files: ['packages/**/*.{ts,tsx}', 'apps/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: './tsconfig.base.json',
        tsconfigRootDir: import.meta.dirname,
      },
      sourceType: 'module',
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
    },
    rules: {
      ...eslintRecommendedRules.rules,
      ...typeCheckedRules.rules,
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
];
