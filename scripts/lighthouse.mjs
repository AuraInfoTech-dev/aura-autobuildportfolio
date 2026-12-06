// Lighthouse, desktop and mobile, against the production build.
//
//   npm run build && npm run lighthouse
//
// Uses the system Chromium and fetches Lighthouse through npx. Error reporting
// is off, so nothing about the run is sent anywhere.

import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { EXECUTABLE, SHOTS, servePreview } from './lib/browser.mjs';

const VERSION = '13.7.0';
const FLOORS = { desktop: 90, mobile: 80 };

const run = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn('npx', args, { stdio: 'inherit', env: { ...process.env, CHROME_PATH: EXECUTABLE } });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`lighthouse exited with ${code}`))));
  });

mkdirSync(SHOTS, { recursive: true });
const server = await servePreview();
let failed = false;

for (const form of ['desktop', 'mobile']) {
  const path = `${SHOTS}lighthouse-${form}.json`;
  await run([
    '--yes',
    `lighthouse@${VERSION}`,
    `${server.url}/`,
    '--quiet',
    '--no-enable-error-reporting',
    '--output=json',
    `--output-path=${path}`,
    '--chrome-flags=--headless=new --use-angle=gl --enable-gpu --ignore-gpu-blocklist',
    ...(form === 'desktop' ? ['--preset=desktop'] : []),
  ]);
  const report = JSON.parse(readFileSync(path, 'utf8'));
  const scores = Object.values(report.categories).map((c) => `${c.title} ${Math.round(c.score * 100)}`);
  const value = (id) => report.audits[id]?.displayValue ?? 'n/a';
  console.log(`\n${form}: ${scores.join(' · ')}`);
  console.log(
    `  FCP ${value('first-contentful-paint')} · LCP ${value('largest-contentful-paint')} · TBT ${value('total-blocking-time')} · CLS ${value('cumulative-layout-shift')} · SI ${value('speed-index')}`,
  );
  const weak = Object.values(report.audits).filter((a) => a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative');
  for (const audit of weak) console.log(`  - ${audit.id}: ${audit.title}${audit.displayValue ? ` (${audit.displayValue})` : ''}`);
  const performance = Math.round(report.categories.performance.score * 100);
  if (performance < FLOORS[form]) {
    console.log(`  below the ${FLOORS[form]} target`);
    failed = true;
  }
}

await server.close();
process.exitCode = failed ? 1 : 0;
