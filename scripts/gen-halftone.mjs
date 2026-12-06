// Renders the fallback portrait (used when there is no Gemini key): a procedural
// halftone bust of a fictional person on a transparent background.
//
//   npm run halftone                 full quality (about a minute)
//   npm run halftone -- --draft       quick preview
//
// Output: public/img/portrait-420.webp and portrait-840.webp (committed).

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './lib/browser.mjs';

const art = fileURLToPath(new URL('./halftone-art.js', import.meta.url));
const out = (name) => fileURLToPath(new URL(`../public/img/${name}`, import.meta.url));

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><title>portrait</title>');
await page.addScriptTag({ path: art });
const started = Date.now();
const detail = process.argv.includes('--draft') ? 1 : 2;
const result = await page.evaluate((d) => window.drawPortrait(d), detail);
for (const [name, url] of [['portrait-840.webp', result.large], ['portrait-420.webp', result.small]]) {
  const bytes = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  writeFileSync(out(name), bytes);
  console.log(`${name}: ${(bytes.length / 1024).toFixed(0)} KB`);
}
console.log(`rendered in ${((Date.now() - started) / 1000).toFixed(1)} s`);
await browser.close();
