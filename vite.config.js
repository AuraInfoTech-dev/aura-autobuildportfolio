import { defineConfig } from 'vite';
import { siteMarkup } from './scripts/site-markup.mjs';

export default defineConfig({
  plugins: [siteMarkup()],
  server: { port: 5406 },
  preview: { port: 4406 },
  build: { target: 'es2022' },
});
