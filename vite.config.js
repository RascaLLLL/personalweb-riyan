import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const root = (f) => fileURLToPath(new URL(f, import.meta.url));

// Two pages: the 3D planet (index) and the classic 2D portfolio.
export default defineConfig({
  build: {
    rollupOptions: {
      input: { main: root('./index.html'), classic: root('./classic.html') },
    },
  },
});
