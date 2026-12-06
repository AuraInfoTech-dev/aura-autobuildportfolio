// In-page probes and helpers shared by the check and screenshot scripts.

/** Installed before any page script: largest paint and long tasks. */
export const PAINT_PROBES = () => {
  window.__lcp = null;
  window.__long = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      const el = e.element;
      window.__lcp = { at: Math.round(e.startTime), el: el ? `${el.tagName.toLowerCase()}#${el.id}` : null, size: Math.round(e.size) };
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__long.push(Math.round(e.duration));
  }).observe({ type: 'longtask', buffered: true });
};

/**
 * Everything still looking unbuilt or half built. Empty means it is whole.
 * scope: 'hero' (nav and hero), 'all' (the page), or a selector for one section.
 */
export const audit = (scope = 'hero') => {
  const bad = [];
  const roots = scope === 'hero' ? '.nav-wrap, .hero' : scope === 'all' ? 'body' : scope;
  const targets = [...document.querySelectorAll(roots)].flatMap((root) => [...root.querySelectorAll('[data-b]')]);
  for (const el of targets) {
    const id = el.dataset.b;
    const style = getComputedStyle(el);
    if (id === 'frame') {
      if (style.display !== 'none') bad.push('the empty image frame is still showing');
      continue;
    }
    if (!el.getClientRects().length) continue; // not part of this layout
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
    if (opacity < 0.99) bad.push(`${id}: opacity ${opacity.toFixed(2)}`);
    if (style.color === 'rgba(0, 0, 0, 0)') bad.push(`${id}: transparent text`);
    if (style.translate !== 'none') bad.push(`${id}: still offset ${style.translate}`);
    if (style.clipPath !== 'none') bad.push(`${id}: still clipped`);
    const leftover = [...el.style].filter((p) => !p.startsWith('--'));
    if (leftover.length) bad.push(`${id}: inline ${leftover.join(', ')}`);
  }
  if (scope !== 'hero' && globalThis.CSS?.highlights?.get('unbuilt')?.size && scope === 'all') bad.push('some text is still highlighted as untyped');
  if (scope === 'hero' && globalThis.CSS?.highlights?.get('unbuilt')?.size) {
    // Sections further down may still hold their own text back.
    const held = [...CSS.highlights.get('unbuilt')].filter((r) => r.startContainer.parentElement?.closest('.nav-wrap, .hero'));
    if (held.length) bad.push('some text is still highlighted as untyped');
  }
  for (const layer of document.querySelectorAll('[data-wipe]')) {
    if (getComputedStyle(layer).display !== 'none') bad.push('an image cover is still showing');
  }
  const dashed = scope === 'hero' ? '.hero .wm-lines path' : scope === 'all' ? '.wm-lines path, .draw-lines path' : `${scope} .draw-lines path`;
  for (const path of document.querySelectorAll(dashed)) {
    if (getComputedStyle(path).strokeDasharray !== 'none') bad.push('a letter is still dashed');
  }
  const inScope = [...document.querySelectorAll(roots)];
  for (const final of inScope.flatMap((root) => [...root.querySelectorAll('[data-final]')])) {
    const live = final.parentElement.querySelector('[data-live]').textContent;
    if (live.trim() !== final.textContent.trim()) bad.push(`counter reads ${live}, not ${final.textContent}`);
  }
  const underline = inScope.flatMap((root) => [...root.querySelectorAll('.cta--ghost')])[0];
  if (underline && getComputedStyle(underline, '::after').transform !== 'none') bad.push('the link underline is still hidden');
  const scraps = document.querySelectorAll('#agents .ghost, #agents .swatch').length;
  if (scraps) bad.push(`${scraps} temporary nodes left in the overlay`);
  return bad;
};

/** Where every hero build target sits in the layout, ignoring transforms and translate. */
export const layout = () =>
  [...document.querySelectorAll('.nav-wrap [data-b]:not([data-b="frame"]), .hero [data-b]:not([data-b="frame"])')].map((el) => {
    let x = 0;
    let y = 0;
    // Summed up the chain: a translated ancestor becomes an offset parent.
    for (let n = el; n; n = n.offsetParent) {
      x += n.offsetLeft + (n.offsetParent?.clientLeft ?? 0);
      y += n.offsetTop + (n.offsetParent?.clientTop ?? 0);
    }
    return `${el.dataset.b} ${x},${y} ${el.offsetWidth}x${el.offsetHeight}`;
  });

/**
 * Build targets poking out of the sides. `body` clips overflow, so look at the
 * boxes. Things inside a scroller (the diagram, the marquee) are meant to.
 */
export const clipped = (scope = 'hero') =>
  [...document.querySelectorAll(scope === 'hero' ? '.nav-wrap [data-b], .hero [data-b], .nav, .nav__menu' : '[data-b], .nav, .nav__menu')]
    .filter((el) => el.getClientRects().length && !el.closest('.arch__scroll, .marquee') && !el.matches('.marquee'))
    .map((el) => [el.dataset.b ?? el.className, el.getBoundingClientRect()])
    .filter(([, r]) => r.width && (r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5))
    .map(([name, r]) => `${name} ${Math.round(r.left)}…${Math.round(r.right)}`);

export const sizes = () => ({
  overlay: document.getElementById('agents')?.offsetHeight ?? null,
  scroll: document.documentElement.scrollHeight,
  wide: document.documentElement.scrollWidth,
  viewport: document.documentElement.clientWidth,
});

export const untilState = (page, state, timeout = 20000) =>
  page.waitForFunction((s) => window.__noor?.state === s, state, { timeout, polling: 50 });

/** The build is over and the unbuilt bookkeeping has been dropped. */
export const untilWhole = (page, timeout = 20000) =>
  page.waitForFunction(() => window.__noor?.state === 'idle' && !document.documentElement.classList.contains('is-unbuilt'), null, { timeout, polling: 50 });

/** Scroll down a screen at a time, so everything gets its chance to be seen. */
export async function readThrough(page) {
  const steps = await page.evaluate(() => Math.ceil(document.documentElement.scrollHeight / (innerHeight * 0.6)));
  for (let i = 1; i <= steps; i++) {
    await page.evaluate((n) => window.scrollTo(0, n * innerHeight * 0.6), i);
    await page.waitForTimeout(350);
  }
}

/** How many pixels differ noticeably between two PNG buffers. */
export async function pixelDifference(browser, a, b) {
  const page = await browser.newPage();
  const url = (buffer) => `data:image/png;base64,${buffer.toString('base64')}`;
  const result = await page.evaluate(
    async ([first, second]) => {
      const load = async (src) => createImageBitmap(await (await fetch(src)).blob());
      const [x, y] = await Promise.all([load(first), load(second)]);
      const read = (image) => {
        const g = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
        g.drawImage(image, 0, 0);
        return g.getImageData(0, 0, image.width, image.height).data;
      };
      const p = read(x);
      const q = read(y);
      let count = 0;
      for (let i = 0; i < p.length; i += 4) {
        if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 24) count += 1;
      }
      return { share: count / (p.length / 4), same: x.width === y.width && x.height === y.height };
    },
    [url(a), url(b)],
  );
  await page.close();
  return result;
}
