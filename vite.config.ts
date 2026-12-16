import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // GitHub Pages 挂在 /<repo>/ 子路径下，资源必须用相对地址；也便于静态托管
  base: './',
  server: { host: '127.0.0.1', port: 5173 },
});
