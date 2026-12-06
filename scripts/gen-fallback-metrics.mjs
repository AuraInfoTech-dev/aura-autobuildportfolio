// Computes size-adjust / ascent-override / descent-override so local fallback
// fonts take almost the same space as the webfonts. Late font swaps then barely
// move anything. Prints CSS to paste into src/styles/fonts.css.
//
//   node scripts/gen-fallback-metrics.mjs

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const font = (p) => {
  const bytes = readFileSync(p);
  return opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
};
const web = (pkg, file) => fileURLToPath(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url));

// Rough English letter frequency, weighted towards what the page actually sets.
const SAMPLE =
  'Architecting 24/7 autonomous agent systems, multi-agent swarms and real-time execution engines, from first principles. No frameworks for the sake of it. SYSTEM ARCHITECT & AUTONOMOUS OPERATOR DAKKY. About Flagships Lab Contact';

function averageWidth(f) {
  // charToGlyph skips shaping, which opentype.js cannot do for some of these fonts.
  const glyphs = [...SAMPLE].map((c) => f.charToGlyph(c));
  return glyphs.reduce((sum, g) => sum + g.advanceWidth, 0) / glyphs.length / f.unitsPerEm;
}

const faces = [
  {
    family: 'Anton Fallback',
    web: web('anton', 'anton-latin-400-normal.woff'),
    local: '/usr/share/fonts/opentype/urw-base35/NimbusSansNarrow-Bold.otf',
    sources: ["local('Nimbus Sans Narrow Bold')", "local('NimbusSansNarrow-Bold')", "local('Arial Narrow Bold')"],
    style: 'normal',
    weight: 400,
  },
  {
    family: 'Inter Fallback',
    web: web('inter', 'inter-latin-400-normal.woff'),
    local: '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    sources: ["local('Liberation Sans')", "local('Arial')", "local('ArialMT')"],
    style: 'normal',
    weight: 400,
  },
  {
    family: 'Inter Fallback',
    web: web('inter', 'inter-latin-600-normal.woff'),
    local: '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    sources: ["local('Liberation Sans Bold')", "local('LiberationSans-Bold')", "local('Arial Bold')", "local('Arial-BoldMT')"],
    style: 'normal',
    weight: 600,
  },
  {
    family: 'Instrument Serif Fallback',
    web: web('instrument-serif', 'instrument-serif-latin-400-italic.woff'),
    local: '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf',
    sources: ["local('Liberation Serif Italic')", "local('Times New Roman Italic')"],
    style: 'italic',
    weight: 400,
  },
  {
    family: 'JetBrains Mono Fallback',
    web: web('jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff'),
    local: '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
    sources: ["local('Liberation Mono')", "local('Courier New')", "local('CourierNewPSMT')"],
    style: 'normal',
    weight: 400,
  },
];

const pct = (n) => `${(n * 100).toFixed(2)}%`;

for (const face of faces) {
  if (!existsSync(face.local)) {
    console.error(`skipping ${face.family}: ${face.local} not found`);
    continue;
  }
  const a = font(face.web);
  const b = font(face.local);
  const sizeAdjust = averageWidth(a) / averageWidth(b);
  const m = a.tables.hhea;
  console.log(`@font-face {
  font-family: '${face.family}';
  src: ${face.sources.join(', ')};
  font-style: ${face.style};
  font-weight: ${face.weight};
  size-adjust: ${pct(sizeAdjust)};
  ascent-override: ${pct(m.ascender / a.unitsPerEm / sizeAdjust)};
  descent-override: ${pct(Math.abs(m.descender) / a.unitsPerEm / sizeAdjust)};
  line-gap-override: ${pct(m.lineGap / a.unitsPerEm / sizeAdjust)};
}
`);
}
