import react from 'eslint-plugin-react';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.wrangler/**',
      '.pnpm-store/**',
      '**/worker-configuration.d.ts',
      'playwright-report/**',
      'test-results/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': [
        'error',
        { selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML)$/]', message: '禁止使用 innerHTML／outerHTML' },
        { selector: 'CallExpression[callee.property.name="insertAdjacentHTML"]', message: '禁止使用 insertAdjacentHTML' },
      ],
    },
  },
  {
    files: ['**/*.{jsx,tsx}'],
    ...react.configs.flat.recommended,
    settings: { react: { version: '19.0' } },
  },
  { files: ['**/*.{jsx,tsx}'], ...react.configs.flat['jsx-runtime'] },
  { files: ['**/*.{jsx,tsx}'], rules: { 'react/no-danger': 'error' } },
);
