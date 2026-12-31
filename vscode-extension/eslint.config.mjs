import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import eslintConfigPrettier from 'eslint-config-prettier';

const tsRecommendedRules = tsPlugin.configs.recommended.rules;
const tsTypeCheckedRules = tsPlugin.configs['recommended-requiring-type-checking'].rules;

export default [
  {
    ignores: [
      'out/**',
      'dist/**',
      'node_modules/**',
      '**/*.js',
      'playwright.config.ts',
      'src/test/playwright/**',
    ],
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2021,
        sourceType: 'module',
        project: './tsconfig.json',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      ...tsRecommendedRules,
      ...tsTypeCheckedRules,
      '@typescript-eslint/naming-convention': [
        'warn',
        { selector: 'default', format: ['camelCase'] },
        { selector: 'variable', format: ['camelCase', 'UPPER_CASE'] },
        { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'classProperty', format: ['camelCase'], leadingUnderscore: 'allow' },
        { selector: 'typeLike', format: ['PascalCase'] },
        { selector: 'enumMember', format: ['PascalCase'] },
        {
          selector: 'objectLiteralProperty',
          format: null,
          filter: { regex: '^[a-z]+(_[a-z]+)+$', match: true },
        },
        {
          selector: 'typeProperty',
          format: null,
          filter: { regex: '^[a-z]+(_[a-z]+)+$', match: true },
        },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'warn',
      'no-console': 'off',
    },
  },
  {
    files: [
      'src/**/webview/**/*.ts',
      'src/**/webview/**/*.tsx',
      'src/shared-protocol/**/*.tsx',
      'src/shared-ui/**/*.ts',
      'src/shared-ui/**/*.tsx',
    ],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2021,
        sourceType: 'module',
        project: './tsconfig.webview.json',
      },
    },
    rules: {
      '@typescript-eslint/naming-convention': 'off',
    },
  },
  {
    files: ['src/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/naming-convention': 'off',
    },
  },
  eslintConfigPrettier,
];
