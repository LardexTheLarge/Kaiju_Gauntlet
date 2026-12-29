import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths let the built `dist/index.html` run from any folder,
  // including VS Code Live Server at http://127.0.0.1:5500/.
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
