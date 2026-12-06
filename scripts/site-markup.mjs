// Writes content into index.html at build time, so the page reads in full
// without JavaScript, and stamps every build target with the "unbuilt" modes the
// choreography script will reveal. The script stays the single source of truth.
//
// Markers: <!-- build:name --> is replaced by blocks[name]().

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allHeroSteps } from '../src/agents/script.js';
import { collectModes, referencedIds, unbuiltRules } from '../src/agents/steps.js';
import { wordmarkMarkup } from '../src/effects/wordmark.js';

const data = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`../src/${name}`, import.meta.url)), 'utf8'));

export const blocks = {
  wordmark: () => wordmarkMarkup(data('assets/wordmark.json')),
  // The "before" colours and offsets of recolor and nudge steps.
  'unbuilt-style': () => `<style>${unbuiltRules(allHeroSteps(), '.is-unbuilt')}</style>`,
};

/** Add data-build="modes" next to every data-b="id" the script will reveal. */
export function stamp(html, steps = allHeroSteps()) {
  const modes = collectModes(steps);
  const found = new Map();
  const mark = (match, id) => {
    found.set(id, (found.get(id) ?? 0) + 1);
    return modes.has(id) ? `${match} data-build="${[...modes.get(id)].join(' ')}"` : match;
  };
  // Only real attributes: inline styles and scripts mention data-b in selectors.
  const out = html
    .split(/(<(?:style|script)\b[\s\S]*?<\/(?:style|script)>|<!--[\s\S]*?-->)/)
    .map((chunk, i) => (i % 2 ? chunk : chunk.replace(/(?<=\s)data-b="([^"]+)"/g, mark)))
    .join('');
  const problems = [];
  for (const id of referencedIds(steps)) {
    const n = found.get(id) ?? 0;
    if (n !== 1) problems.push(`script target "${id}" appears ${n} times in the page (want exactly once)`);
  }
  if (problems.length) throw new Error(`site-markup:\n  ${problems.join('\n  ')}`);
  return out;
}

export function renderPage(html) {
  const filled = html.replace(/<!--\s*build:([\w-]+)\s*-->/g, (_, name) => {
    if (!blocks[name]) throw new Error(`site-markup: no block called "${name}"`);
    return blocks[name]();
  });
  return stamp(filled);
}

export function siteMarkup() {
  return {
    name: 'site-markup',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        return context.path === '/index.html' ? renderPage(html) : html;
      },
    },
    configureServer(server) {
      server.watcher.on('change', (file) => {
        if (file.includes('/src/data/') || file.includes('/src/assets/')) server.ws.send({ type: 'full-reload' });
      });
    },
  };
}
