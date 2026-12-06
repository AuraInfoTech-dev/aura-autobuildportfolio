// Optional: replace the procedural portrait with one made by the Gemini image
// API, cut out from its white background.
//
//   echo 'GEMINI_API_KEY=...' > .env.local     (gitignored)
//   npm run portrait
//
//   npm run portrait -- --from photo.png      cut out a local image instead
//   --out some/dir                            write somewhere else
//
// Without a key this exits cleanly and the committed halftone stays. The key is
// only ever sent in a request header and is never printed.
//
// Model id looked up in Google's image generation docs on 2026-12-05. Override
// with GEMINI_IMAGE_MODEL (the docs now also list gemini-nano-banana-2.1).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './lib/browser.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MODEL = 'gemini-3.1-flash-image';
const PROMPT =
  'Black and white studio portrait of a fictional man in his late 20s with curly dark hair and a black shirt, ' +
  'cut out cleanly against a plain flat white background, high contrast, editorial magazine style, chest-up, looking slightly off camera';

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const entries = readFileSync(path, 'utf8')
    .split('\n')
    .map((line) => /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line))
    .filter(Boolean)
    .map(([, name, value]) => [name, value.replace(/^(['"])(.*)\1$/, '$2')]);
  return Object.fromEntries(entries);
}

const argument = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
};

async function generate(key, model) {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '4:5', imageSize: '1K' } },
    }),
  });
  if (!response.ok) {
    const detail = (await response.text()).split(key).join('[key]').slice(0, 600);
    throw new Error(`the API answered ${response.status} for model ${model}:\n${detail}`);
  }
  const parts = (await response.json()).candidates?.[0]?.content?.parts ?? [];
  const image = parts.filter((p) => !p.thought && p.inlineData?.data).at(-1);
  if (!image) throw new Error('the API returned no image');
  return `data:${image.inlineData.mimeType ?? 'image/png'};base64,${image.inlineData.data}`;
}

/** Runs in the page: cover-fit to the portrait frame, flood the white away from the edges, go monochrome. */
async function cutOut(source) {
  const picture = await createImageBitmap(await (await fetch(source)).blob());
  const [w, h] = [840, 1040];
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const scale = Math.max(w / picture.width, h / picture.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(picture, (w - picture.width * scale) / 2, h - picture.height * scale, picture.width * scale, picture.height * scale);
  const image = g.getImageData(0, 0, w, h);
  const d = image.data;
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) luma[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;

  // Background: bright pixels connected to the top or side edges.
  const outside = new Uint8Array(w * h);
  const queue = [];
  const visit = (i) => {
    if (!outside[i] && luma[i] > 0.9) {
      outside[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < w; x++) visit(x);
  for (let y = 0; y < h; y++) {
    visit(y * w);
    visit(y * w + w - 1);
  }
  while (queue.length) {
    const i = queue.pop();
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }

  let cleared = 0;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(luma[i] * 255);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    if (outside[i]) {
      d[i * 4 + 3] = 0;
      cleared += 1;
    } else if (luma[i] > 0.7 && (outside[i - 1] || outside[i + 1] || outside[i - w] || outside[i + w])) {
      d[i * 4 + 3] = Math.round(255 * Math.min(1, (0.9 - luma[i]) / 0.2)); // soften the rim
    }
  }
  g.putImageData(image, 0, 0);

  const encode = async (width) => {
    const out = new OffscreenCanvas(width, Math.round((width * h) / w));
    const c = out.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(canvas, 0, 0, out.width, out.height);
    const bytes = new Uint8Array(await (await out.convertToBlob({ type: 'image/webp', quality: 0.86 })).arrayBuffer());
    let text = '';
    for (const b of bytes) text += String.fromCharCode(b);
    return btoa(text);
  };
  return { large: await encode(840), small: await encode(420), cleared: cleared / (w * h) };
}

const env = { ...readEnvFile(join(ROOT, '.env.local')), ...process.env };
const from = argument('--from');
const key = env.GEMINI_API_KEY?.trim();

if (!from && !key) {
  console.log('No GEMINI_API_KEY in .env.local: keeping the procedural halftone portrait (npm run halftone).');
  process.exit(0);
}

try {
  const type = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(from ?? '').toLowerCase()] ?? 'image/png';
  const source = from ? `data:${type};base64,${readFileSync(from).toString('base64')}` : await generate(key, env.GEMINI_IMAGE_MODEL?.trim() || MODEL);
  const folder = resolve(argument('--out') ?? join(ROOT, 'public/img'));
  mkdirSync(folder, { recursive: true });
  const browser = await launch();
  const page = await browser.newPage();
  const result = await page.evaluate(cutOut, source);
  await browser.close();
  if (result.cleared < 0.08) console.warn('Warning: almost no background was removed. Check the result before using it.');
  for (const [name, data] of [['portrait-840.webp', result.large], ['portrait-420.webp', result.small]]) {
    writeFileSync(join(folder, name), Buffer.from(data, 'base64'));
    console.log(`wrote ${name} (${(Buffer.byteLength(data, 'base64') / 1024).toFixed(0)} KB)`);
  }
  console.log(`background removed from ${(result.cleared * 100).toFixed(0)}% of the frame. Update CREDITS.md if you keep it.`);
} catch (error) {
  console.error(`portrait: ${error.message}`);
  process.exit(1);
}
