import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// What the published page may load. (The development server needs more, so it is only in the build.)
const policy = [
  "default-src 'self'", "script-src 'self'", 'worker-src blob:', "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com',
  'img-src * data: blob:', 'media-src * blob:', 'connect-src * ws: wss:', "object-src 'none'", "base-uri 'none'", "form-action 'self'"
].join('; ');
const contentPolicy = {
  name: 'content-policy',
  apply: 'build' as const,
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' as const }]
};

export default defineConfig({
  base: './', // Ready for GitHub Pages subpath hosting
  plugins: [react(), tailwindcss(), contentPolicy]
});
