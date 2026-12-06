import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../../shared'),
      '@atlaskit/button/new': path.resolve(__dirname, 'node_modules/@atlaskit/button/dist/esm/entry-points/new.js'),
      ...(command === 'serve'
        ? { '@forge/bridge': path.resolve(__dirname, 'src/dev/forge-bridge-stub.ts') }
        : {}),
    },
  },
  build: {
    outDir: 'build',
    emptyOutDir: true,
  },
  server: {
    port: Number(process.env.DEV_SERVER_PORT) || 3000,
    strictPort: true,
    host: 'localhost',
  },
}));
