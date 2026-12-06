// HTML for the sections that come from data. Pure string building, used at build
// time by scripts/site-markup.mjs so the page reads in full without JavaScript.
// Every element that an agent builds carries data-b="id" (see src/agents/sections.js).

import { diagramSvg } from './diagram.js';

export const esc = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function projectsMarkup(projects) {
  const rows = projects
    .map(
      (p, i) =>
        `<li class="row" data-idle tabindex="0" data-project="${esc(p.id)}">` +
        `<span class="row__no" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>` +
        `<div class="row__main"><h3 class="row__title">${esc(p.title)}</h3><p class="row__sum">${esc(p.summary)}</p></div>` +
        `<p class="row__meta"><span class="row__role">${esc(p.role)}</span><span class="row__year">${p.year}</span></p>` +
        `<ul class="row__stack" aria-label="Stack">${p.stack.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` +
        `<div class="row__diagram" aria-hidden="true">${diagramSvg(p)}</div>` +
        `</li>`,
    )
    .join('');
  return `<ol class="rows" id="flag-list" data-b="flag-list">${rows}</ol>`;
}

export function timelineMarkup(entries) {
  const items = entries
    .map(
      (e, i) =>
        `<li class="tl__item${e.now ? ' tl__item--now' : ''}" data-idle>` +
        `<time class="tl__year" datetime="${e.year}">${e.year}</time>` +
        `<i class="tl__dot" aria-hidden="true"${i === 0 ? ' data-b="tl-start"' : ''}></i>` +
        `<div class="tl__body"><h3 class="tl__title">${esc(e.title)}</h3><p class="tl__text">${esc(e.text)}</p></div>` +
        `</li>`,
    )
    .join('');
  return `<div class="tl"><span class="tl__axis" aria-hidden="true"><i></i></span><ol class="tl__list" id="tl-list">${items}</ol></div>`;
}

export function stackMarkup({ groups, marquee }) {
  const chips = (items) => items.map((s) => `<li>${esc(s)}</li>`).join('');
  const grid = groups
    .map((g) => `<div class="stack__group"><h3 class="stack__name">${esc(g.name)}</h3><ul class="chips">${chips(g.items)}</ul></div>`)
    .join('');
  return (
    `<div class="stack__grid" id="stack-grid" data-b="stack-grid">${grid}</div>` +
    `<div class="marquee" data-b="stack-marquee"><div class="marquee__run">` +
    `<ul class="marquee__list" aria-label="Day-to-day tools">${chips(marquee)}</ul>` +
    `<ul class="marquee__list" aria-hidden="true">${chips(marquee)}</ul>` +
    `</div></div>`
  );
}

/* ------------------------------------------------------------ architecture */

const n1 = (n) => Number(n.toFixed(1));

function edgeGeometry(a, b, box) {
  const A = { l: a.x, r: a.x + box.w, t: a.y, b: a.y + box.h, cx: a.x + box.w / 2, cy: a.y + box.h / 2 };
  const B = { l: b.x, r: b.x + box.w, t: b.y, b: b.y + box.h, cx: b.x + box.w / 2, cy: b.y + box.h / 2 };
  if (B.l >= A.r) {
    const m = (A.r + B.l) / 2;
    return { d: `M${A.r} ${A.cy}C${n1(m)} ${A.cy} ${n1(m)} ${B.cy} ${B.l} ${B.cy}`, tip: [B.l, B.cy], dir: 'r' };
  }
  if (B.t >= A.b) {
    const m = (A.b + B.t) / 2;
    return { d: `M${A.cx} ${A.b}C${A.cx} ${n1(m)} ${B.cx} ${n1(m)} ${B.cx} ${B.t}`, tip: [B.cx, B.t], dir: 'd' };
  }
  // Back to an earlier stage: round the bottom of the picture.
  const y = Math.max(A.b, B.b) + 20;
  return {
    d: `M${A.cx} ${A.b}V${y - 8}Q${A.cx} ${y} ${A.cx - 8} ${y}H${B.cx + 8}Q${B.cx} ${y} ${B.cx} ${y - 8}V${B.b}`,
    tip: [B.cx, B.b],
    dir: 'u',
  };
}

const HEAD = {
  r: ([x, y]) => `${x},${y} ${x - 10},${y - 5} ${x - 10},${y + 5}`,
  d: ([x, y]) => `${x},${y} ${x - 5},${y - 10} ${x + 5},${y - 10}`,
  u: ([x, y]) => `${x},${y} ${x - 5},${y + 10} ${x + 5},${y + 10}`,
};

export function architectureMarkup(arch) {
  const byId = new Map(arch.nodes.map((n) => [n.id, n]));
  const edges = arch.edges.map(([from, to]) => ({ from, to, ...edgeGeometry(byId.get(from), byId.get(to), arch.box) }));
  const lines = edges
    .map(
      (e) =>
        `<g class="edge" id="edge-${e.from}-${e.to}" data-from="${e.from}" data-to="${e.to}">` +
        `<path pathLength="1" d="${e.d}"/><polygon points="${HEAD[e.dir](e.tip)}"/></g>`,
    )
    .join('');
  const boxes = arch.nodes
    .map(
      (n) =>
        `<g class="node" id="node-${n.id}" data-node="${n.id}" data-b="node-${n.id}">` +
        `<rect x="${n.x}" y="${n.y}" width="${arch.box.w}" height="${arch.box.h}" rx="4"/>` +
        `<text x="${n.x + arch.box.w / 2}" y="${n.y + arch.box.h / 2}">${esc(n.label)}</text></g>`,
    )
    .join('');
  const legend = arch.nodes
    .map(
      (n) =>
        `<li><button type="button" class="arch__item" data-node="${n.id}" data-meta="${esc(n.meta)}" aria-pressed="false">` +
        `<b>${esc(n.label)}</b><span>${esc(n.text)}</span></button></li>`,
    )
    .join('');
  return (
    `<div class="arch__scroll" tabindex="0" role="region" aria-label="Diagram of the five parts, scrolls sideways on small screens">` +
    `<div class="arch__stage">` +
    `<svg class="arch__svg" viewBox="0 0 ${arch.width} ${arch.height}" focusable="false" aria-hidden="true">` +
    `<g class="draw-lines" id="arch-edges" data-b="arch-edges">${lines}</g>` +
    `<g class="packets"></g>${boxes}</svg>` +
    `<div class="arch__tip" aria-hidden="true"><b></b><span></span><i></i></div>` +
    `</div></div>` +
    `<ul class="arch__legend" aria-label="The five parts">${legend}</ul>`
  );
}
