import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    {
      name: 'forge-index',
      closeBundle() {
        const directory = path.resolve(__dirname, 'build-project');
        const page = path.join(directory, 'project.html');
        if (fs.existsSync(page)) {
          fs.renameSync(page, path.join(directory, 'index.html'));
        }
      },
    },
  ],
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
    outDir: 'build-project',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'project.html'),
    },
  },
  server: {
    port: 3001,
    strictPort: true,
    host: 'localhost',
  },
}));
