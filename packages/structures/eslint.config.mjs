import baseConfig from '../../eslint.config.mjs';

const eslintConfig = [
  ...baseConfig,
  {
    ignores: ['**/out-tsc', '**/test-output'],
  },
];

export default eslintConfig;
