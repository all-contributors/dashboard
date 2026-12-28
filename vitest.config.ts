import { defineConfig, type ViteUserConfig } from 'vitest/config';

const config: ViteUserConfig = defineConfig({
  test: {
    environment: 'node',
    include: ['{lib,scripts}/**/*.test.ts'],
    // remove once the first test is added
    passWithNoTests: true,
  },
});

export default config;
