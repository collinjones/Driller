import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// npm run dev:https: the network dev server over https (scripts/dev-https.sh makes the certificate), so the microphone works
const https = process.env.DEV_HTTPS ? { key: readFileSync('.cert/key.pem'), cert: readFileSync('.cert/cert.pem') } : undefined;

export default defineConfig({
  // relative asset paths: the build runs from any folder (GitHub Pages serves it under /Driller/; the iPad app from its bundle)
  base: './',
  server: { host: '127.0.0.1', https },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // the solo stitcher's tests take a second or two here, several on CI's slower machines
    testTimeout: 20_000,
  },
});
