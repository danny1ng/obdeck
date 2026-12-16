import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    ssr: true,
    target: 'node24',
    sourcemap: true,
    rollupOptions: { input: ['src/main.ts', 'src/cli.ts', 'src/worker.ts'] },
  },
  // Workspace packages ship TypeScript sources, so they become part of the bundle.
  ssr: { noExternal: [/^@obdeck\//] },
  test: {
    name: 'api',
    include: ['test/**/*.test.ts'],
    globalSetup: './test/global-setup.ts',
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
