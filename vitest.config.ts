import { defineConfig, type ViteUserConfig } from 'vitest/config';

const config: ViteUserConfig = defineConfig({
  test: {
    environment: 'node',
    include: ['{lib,scripts}/**/*.test.ts'],
  },
});

export default config;
