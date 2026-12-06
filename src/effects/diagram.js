// A small "system diagram" for each flagship, generated from the project's own
// node names and a seed. Pure string building: the build step bakes one into every
// row (so touch screens and no-JS readers get a static thumbnail) and the hover
// preview reuses the same markup. Edges carry class "e"; the preview animates
// their dashes.

import { rng } from '../agents/math.js';

const W = 360;
const H = 204;
const BOX = { w: 80, h: 28 };
const COLUMNS = [14, 140, 266];
const SPLIT = { 3: [1, 1, 1], 4: [1, 2, 1], 5: [1, 2, 2], 6: [1, 3, 2], 7: [1, 3, 3] };

const f = (n) => Number(n.toFixed(1));

/** Where the nodes of a project sit: three columns, jittered by the seed. */
export function layout(project) {
  const random = rng(project.seed);
  const split = SPLIT[project.nodes.length] ?? SPLIT[5];
  const nodes = [];
  let at = 0;
  split.forEach((count, col) => {
    const top = 20;
    const room = H - 20 - BOX.h - top;
    for (let i = 0; i < count; i++) {
      const base = count === 1 ? room / 2 : (room * i) / (count - 1);
      const jitter = (random() - 0.5) * (count === 1 ? 26 : 10);
      nodes.push({ label: project.nodes[at++], col, x: COLUMNS[col] + (random() - 0.5) * 8, y: f(top + base + jitter) });
    }
  });
  return nodes;
}

const right = (n) => [n.x + BOX.w, n.y + BOX.h / 2];
const left = (n) => [n.x, n.y + BOX.h / 2];

/** Edges: the first node feeds the middle column, which feeds the last; the last reports back. */
export function edges(nodes) {
  const first = nodes.filter((n) => n.col === 0);
  const mid = nodes.filter((n) => n.col === 1);
  const last = nodes.filter((n) => n.col === 2);
  const list = [];
  for (const m of mid) list.push([first[0], m]);
  mid.forEach((m, i) => last.length && list.push([m, last[i % last.length]]));
  const paths = list.map(([a, b]) => {
    const [x1, y1] = right(a);
    const [x2, y2] = left(b);
    const mx = (x1 + x2) / 2;
    return { d: `M${f(x1)} ${f(y1)}C${f(mx)} ${f(y1)} ${f(mx)} ${f(y2)} ${f(x2)} ${f(y2)}`, arrow: [x2, y2] };
  });
  if (last.length && nodes.length >= 5) {
    const a = last.at(-1);
    const target = first[0];
    const ax = a.x + BOX.w / 2;
    const bx = target.x + BOX.w / 2;
    const y = H - 9;
    paths.push({
      d: `M${f(ax)} ${f(a.y + BOX.h)}V${y - 7}Q${f(ax)} ${y} ${f(ax - 7)} ${y}H${f(bx + 7)}Q${f(bx)} ${y} ${f(bx)} ${y - 7}V${f(target.y + BOX.h)}`,
      arrow: [bx, target.y + BOX.h],
      up: true,
    });
  }
  return paths;
}

export function diagramSvg(project) {
  const nodes = layout(project);
  const lines = edges(nodes)
    .map((e, i) => {
      const [x, y] = e.arrow;
      const head = e.up ? `${f(x)},${f(y)} ${f(x - 4)},${f(y + 8)} ${f(x + 4)},${f(y + 8)}` : `${f(x)},${f(y)} ${f(x - 8)},${f(y - 4)} ${f(x - 8)},${f(y + 4)}`;
      return `<path class="e" style="animation-delay:-${(i * 0.43).toFixed(2)}s" d="${e.d}"/><polygon points="${head}"/>`;
    })
    .join('');
  const boxes = nodes
    .map(
      (n) =>
        `<g><rect x="${f(n.x)}" y="${n.y}" width="${BOX.w}" height="${BOX.h}" rx="3"/>` +
        `<text x="${f(n.x + BOX.w / 2)}" y="${f(n.y + BOX.h / 2)}">${n.label}</text></g>`,
    )
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" focusable="false" aria-hidden="true">${lines}${boxes}</svg>`;
}
