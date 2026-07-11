import { builtinModules } from 'node:module';

import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const [, eslintRecommendedRules, typeCheckedRules] = tseslint.configs.recommendedTypeChecked;
const rendererBoundaryMessage =
  'Renderer code must use the typed preload bridge instead of Node or Electron capabilities.';
const restrictedRendererGlobals = [
  'Buffer',
  '__dirname',
  '__filename',
  'exports',
  'global',
  'module',
  'process',
  'require',
].map((name) => ({ name, message: rendererBoundaryMessage }));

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
  {
    files: ['apps/desktop/src/contracts/**/*.{ts,tsx}', 'apps/desktop/src/renderer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': ['error', ...restrictedRendererGlobals],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            ...builtinModules.map((name) => ({ name, message: rendererBoundaryMessage })),
            { name: 'electron', message: rendererBoundaryMessage },
          ],
          patterns: [
            {
              group: ['node:*', 'electron/*'],
              message: rendererBoundaryMessage,
            },
            {
              regex: '(?:^|/)(?:main|preload)(?:/|$)',
              message: rendererBoundaryMessage,
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        ...['Buffer', 'process', 'require'].flatMap((property) => [
          { object: 'globalThis', property, message: rendererBoundaryMessage },
          { object: 'window', property, message: rendererBoundaryMessage },
        ]),
      ],
      'no-restricted-syntax': [
        'error',
        ...[
          "ImportExpression[source.type!='Literal']",
          'ImportExpression[source.value=/^node:/]',
          "ImportExpression[source.value='electron']",
          "ImportExpression[source.value^='electron/']",
          ...builtinModules.map((name) => `ImportExpression[source.value='${name}']`),
          'ImportExpression[source.value=/(?:^|\\x2f)(?:main|preload)(?:\\x2f|$)/]',
        ].map((selector) => ({ selector, message: rendererBoundaryMessage })),
      ],
    },
  },
];
