# Credits

Dakshan Sounthararasa is a fictional person. The projects, companies, numbers and copy on
the site were invented for this template.

## Portrait

| File | Origin |
| --- | --- |
| `public/img/portrait-840.webp`, `portrait-420.webp` | A retro halftone portrait supplied by the site owner (`Retro Halftone Portrait on Red.png`, 1123 × 1401), cropped to 21:26 and resized to 420 × 520 and 840 × 1040. **Fill in its origin here** (who made it, with which tool or model, and whether the person is real or fictional). |

The brief asked for an AI-generated portrait if a Gemini key was available. None
was, so the halftone fallback was used. `npm run portrait` (see README) can
replace it with a generated one; if you do, change this table to say so: which
model, that the person is fictional, and that Google adds a SynthID watermark.

## Content

Everything in the sections is invented: the six flagships, the nine timeline
entries, the stack groups, the address, social handles and phone number
(`+1 416 555 0148`, a number range reserved for fiction). The flagship diagrams
and the architecture graph are drawn by `src/effects/diagram.js` from each
project's own seeded data; they are not taken from anywhere.

## Artwork made for this project

| Item | Origin |
| --- | --- |
| The "PORTFOLIO" outlines (`src/assets/wordmark.json`) | Generated from the Anton font by `scripts/gen-wordmark.mjs` |
| Agent cursors, selection boxes, icons, `public/favicon.svg` | Drawn for this project |

## Fonts

Served from the site itself through [Fontsource](https://fontsource.org), Latin subset.

| Font | Used for | Licence |
| --- | --- | --- |
| Anton | Wordmark, name block, nav, stat numbers | SIL OFL 1.1 |
| Instrument Serif (italic) | "Hello, I'm" | SIL OFL 1.1 |
| Inter (400, 600) | Body text | SIL OFL 1.1 |
| JetBrains Mono (400, 600) | Tags, badges, buttons, build log | SIL OFL 1.1 |

## Libraries

| Package | Version | Used for | Licence |
| --- | --- | --- | --- |
| [motion](https://motion.dev) | 15.0.1 | Frame loop and spring curves | MIT |
| [lenis](https://lenis.darkroom.engineering) | 1.3.30 | Smooth scrolling | MIT |

Development only:

| Package | Version | Used for | Licence |
| --- | --- | --- | --- |
| [vite](https://vite.dev) | 8.4.1 | Dev server and build | MIT |
| [playwright-core](https://playwright.dev) | 1.65.2 | Checks and screenshots with the system Chromium | Apache-2.0 |
| [opentype.js](https://opentype.js.org) | 2.0.0 | Wordmark outlines and fallback font metrics | MIT |
| [Lighthouse](https://github.com/GoogleChrome/lighthouse) | 13.7.0 (via npx) | Audits | Apache-2.0 |
