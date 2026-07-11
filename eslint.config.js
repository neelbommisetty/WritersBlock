import js from '@eslint/js';

export default [
  {
    ignores: ['dist', '**/dist/**', 'node_modules', '.next', '**/.next/**', '.turbo'],
  },
  js.configs.recommended,
];
