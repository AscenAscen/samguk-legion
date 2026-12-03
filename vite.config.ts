import { defineConfig } from 'vite';

// base: './' 덕분에 GitHub Pages의 하위 주소(…/samguk-legion/)에서도 그대로 동작한다.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
});
