import { defineConfig, type ViteUserConfig } from 'vitest/config';

const config: ViteUserConfig = defineConfig({
  test: {
    environment: 'node',
    include: ['{scripts,src}/**/*.test.ts'],
  },
});

export default config;
