// Screenshots of the build in progress and of the finished page, for review.
//
//   npm run build && npm run shots
//
// Writes screenshots/build-<width>-<time>.png, built-<width>.png,
// full-<width>.png, and a few finished views at other common sizes.

import { SHOTS, launch, servePreview, watch } from './lib/browser.mjs';
import { readThrough, untilState, untilWhole } from './lib/page.mjs';

const WIDTHS = {
  1440: { viewport: { width: 1440, height: 900 } },
  390: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const OTHERS = [
  [1920, 1080],
  [1366, 768],
  [1366, 657],
  [1280, 720],
  [1024, 768],
  [768, 1024],
  [320, 640],
];

const problems = [];
const server = await servePreview();
const browser = await launch();

for (const [width, options] of Object.entries(WIDTHS)) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  watch(page, problems, width);
  await page.goto(`${server.url}/?debug`, { waitUntil: 'commit' });
  // Times are the agents' own clock, so a slow screenshot does not skew them.
  for (const seconds of [1, 3, 5]) {
    await page.waitForFunction(
      (ms) => window.__noor?.state === 'idle' || (window.__noor?.state === 'building' && window.__noor.time >= ms),
      seconds * 1000,
      { polling: 'raf', timeout: 20000 },
    );
    await page.screenshot({ path: `${SHOTS}build-${width}-${seconds}s.png` });
  }
  await untilState(page, 'idle');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}built-${width}.png` });
  await readThrough(page);
  await untilWhole(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
  // A phone at 2x is taller than the GPU's texture limit and would come out tiled,
  // so the full-page shot of a phone is taken at 1x.
  if (options.deviceScaleFactor > 1) {
    await context.close();
    const flat = await browser.newContext({ ...options, deviceScaleFactor: 1 });
    const again = await flat.newPage();
    watch(again, problems, `${width} full page`);
    await again.goto(`${server.url}/?debug`, { waitUntil: 'commit' });
    await untilState(again, 'idle');
    await readThrough(again);
    // Give the lab terminal time to run, so its output is in the picture.
    await again.evaluate(() => window.scrollTo(0, document.getElementById('lab').getBoundingClientRect().top + scrollY - 150));
    await again.waitForTimeout(4500);
    await again.waitForTimeout(1500);
    await again.evaluate(() => window.scrollTo(0, 0));
    await again.waitForTimeout(900);
    await again.screenshot({ path: `${SHOTS}full-${width}.png`, fullPage: true });
    await flat.close();
  } else {
    await page.screenshot({ path: `${SHOTS}full-${width}.png`, fullPage: true });
    // Each section, finished, for review.
    for (const id of ['about', 'flagships', 'architecture', 'lab', 'timeline', 'stack', 'contact']) {
      await page.evaluate((n) => window.scrollTo(0, document.getElementById(n).getBoundingClientRect().top + scrollY - 70), id);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}section-${id}-${width}.png` });
    }
    await context.close();
  }
  console.log(`${width}: build at 1s, 3s, 5s, built and full page`);
}

for (const [width, height] of OTHERS) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 720, hasTouch: width < 720 });
  const page = await context.newPage();
  watch(page, problems, `${width}x${height}`);
  await page.goto(`${server.url}/?debug`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__noor, null, { timeout: 20000 });
  await page.evaluate(() => window.__noor.skip());
  await untilState(page, 'idle');
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${SHOTS}view-${width}x${height}.png` });
  console.log(`${width}×${height}: finished view`);
  await context.close();
}

// Whole finished pages at widths between the breakpoints (reduced motion = no waiting for agents).
for (const [width, height] of [[1024, 768], [768, 1024], [1366, 768]]) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  watch(page, problems, `${width} full page`);
  await page.goto(`${server.url}/`, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}full-${width}.png`, fullPage: true });
  console.log(`${width}: full page`);
  await context.close();
}

await browser.close();
await server.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
}
