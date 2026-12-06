// Turns a word set in Anton into one SVG path per letter, so the hero can stroke
// it in with stroke-dashoffset and it never depends on a webfont loading.
//
//   node scripts/gen-wordmark.mjs [WORD]
//
// Output: src/assets/wordmark.json (committed).

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const WORD = (process.argv[2] ?? 'PORTFOLIO').toUpperCase();
const FONT = fileURLToPath(new URL('../node_modules/@fontsource/anton/files/anton-latin-400-normal.woff', import.meta.url));
const OUT = fileURLToPath(new URL('../src/assets/wordmark.json', import.meta.url));

const WIDTH = 1000; // viewBox width of the letters, without padding
const PAD = 4; // room for the stroke
const TRACKING = 0.012; // em of extra space between letters, so outlines don't touch

const bytes = readFileSync(FONT);
const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const glyphs = font.stringToGlyphs(WORD);

/** Lay the word out at a given size and return [path, ...] positioned on a common baseline. */
function layout(size) {
  const scale = size / font.unitsPerEm;
  let x = 0;
  return glyphs.map((glyph, i) => {
    const path = glyph.getPath(x, 0, size);
    x += glyph.advanceWidth * scale;
    const next = glyphs[i + 1];
    if (next) x += font.getKerningValue(glyph, next) * scale + TRACKING * size;
    return path;
  });
}

function bounds(paths) {
  const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (const p of paths) {
    const b = p.getBoundingBox();
    box.x1 = Math.min(box.x1, b.x1);
    box.y1 = Math.min(box.y1, b.y1);
    box.x2 = Math.max(box.x2, b.x2);
    box.y2 = Math.max(box.y2, b.y2);
  }
  return box;
}

// Measure once at a nominal size, then re-lay at the size that makes the ink exactly WIDTH wide.
const first = bounds(layout(1000));
const size = (1000 * WIDTH) / (first.x2 - first.x1);
const paths = layout(size);
const box = bounds(paths);

const dx = PAD - box.x1;
const dy = PAD - box.y1;
const round = (n) => Math.round(n * 100) / 100;

function toData(path) {
  return path.commands
    .map((c) => {
      const p = (x, y) => `${round(x + dx)} ${round(y + dy)}`;
      if (c.type === 'M') return `M${p(c.x, c.y)}`;
      if (c.type === 'L') return `L${p(c.x, c.y)}`;
      if (c.type === 'Q') return `Q${p(c.x1, c.y1)} ${p(c.x, c.y)}`;
      if (c.type === 'C') return `C${p(c.x1, c.y1)} ${p(c.x2, c.y2)} ${p(c.x, c.y)}`;
      return 'Z';
    })
    .join('');
}

const letters = paths.map((p, i) => {
  const b = p.getBoundingBox();
  return {
    char: WORD[i],
    d: toData(p),
    x: round(b.x1 + dx),
    width: round(b.x2 - b.x1),
  };
});

const result = {
  word: WORD,
  width: round(WIDTH + PAD * 2),
  height: round(box.y2 - box.y1 + PAD * 2),
  pad: PAD,
  letters,
};

writeFileSync(OUT, JSON.stringify(result, null, 1) + '\n');
console.log(`${WORD}: viewBox ${result.width} × ${result.height} (aspect ${(result.width / result.height).toFixed(3)}), ${letters.length} letters`);
