// eslint.config.js — CryptoGuard mobile (Expo / React Native + TypeScript)
const js = require('@eslint/js');
const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');

module.exports = [
  js.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: {
        // React Native / browser globals
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        FormData: 'readonly',
        Blob: 'readonly',
        btoa: 'readonly',
        atob: 'readonly',
        __DEV__: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      // TypeScript handles unused-vars and no-undef via tsc
      'no-unused-vars': 'off',
      'no-undef': 'off',
      'no-console': 'warn',
      // Disallow TypeScript any (HARD RULE)
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Ignore node_modules and build artifacts
    ignores: ['node_modules/**', 'dist/**', 'build/**'],
  },
];
