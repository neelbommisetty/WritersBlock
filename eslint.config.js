import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const [, eslintRecommendedRules, typeCheckedRules] = tseslint.configs.recommendedTypeChecked;

export default [
  {
    ignores: ['dist', '**/dist/**', 'node_modules', '.next', '**/.next/**', '.turbo'],
  },
  js.configs.recommended,
  {
    files: [
      'apps/**/*.{ts,tsx}',
      'libs/**/*.{ts,tsx}',
      'packages/**/*.{ts,tsx}',
      'scripts/**/*.ts',
    ],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        projectService: true,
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
