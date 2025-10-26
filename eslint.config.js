import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import tseslint from 'typescript-eslint';

const [, eslintRecommendedRules, typeCheckedRules] = tseslint.configs.recommendedTypeChecked;
const nextCoreWebVitals = nextPlugin.configs['core-web-vitals'];

export default [
  {
    ignores: ['dist', 'node_modules', '.next', '**/.next/**'],
  },
  js.configs.recommended,
  {
    files: ['packages/**/*.{ts,tsx}', 'apps/api/**/*.{ts,tsx}', 'libs/**/*.{ts,tsx}'],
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
  {
    files: ['apps/web/**/*.{js,jsx,ts,tsx}'],
    plugins: nextCoreWebVitals.plugins,
    rules: nextCoreWebVitals.rules,
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: './apps/web/tsconfig.json',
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
