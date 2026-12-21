import { defineConfig } from 'vitest/config';
import { randomBytes } from 'node:crypto';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000,
    pool: 'forks',
    env: { CORTICO_LANGUAGE: 'zh', CORTICO_GEMINI_ENTERPRISE_OAUTH_KEY: randomBytes(32).toString('base64') },
  },
});
