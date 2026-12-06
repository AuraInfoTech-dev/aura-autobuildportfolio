// Shared plumbing for the check scripts: system Chromium through playwright-core
// (no browser download), a Vite server, and watchers for console noise and
// layout shift.

import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const SHOTS = fileURLToPath(new URL('../../screenshots/', import.meta.url));
export const EXECUTABLE = process.env.CHROMIUM ?? '/usr/bin/chromium';
export const GL_ARGS = ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'];

export function launch(options = {}) {
  mkdirSync(SHOTS, { recursive: true });
  return chromium.launch({ executablePath: EXECUTABLE, args: GL_ARGS, ...options });
}

export async function serveDev() {
  const server = await createServer({ root: ROOT, server: { port: 5416, strictPort: false }, logLevel: 'warn' });
  await server.listen();
  return { url: server.resolvedUrls.local[0].replace(/\/$/, ''), close: () => server.close() };
}

/** Serves dist/ as built. Run `npm run build` first. */
export async function servePreview() {
  const server = await preview({ root: ROOT, preview: { port: 4416, strictPort: false }, logLevel: 'warn' });
  return { url: server.resolvedUrls.local[0].replace(/\/$/, ''), close: () => server.close() };
}

/** Sums layout shift for the life of a page and remembers what moved. */
export const LAYOUT_SHIFT_PROBE = () => {
  window.__cls = 0;
  window.__shifts = [];
  const name = (n) =>
    n ? `${n.nodeName.toLowerCase()}${n.id ? `#${n.id}` : ''}${typeof n.className === 'string' && n.className ? `.${n.className.split(' ')[0]}` : ''}` : '(gone)';
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (!e.hadRecentInput) window.__cls += e.value;
      window.__shifts.push({
        value: Number(e.value.toFixed(5)),
        at: Math.round(e.startTime),
        input: e.hadRecentInput,
        moved: (e.sources ?? []).map((s) => name(s.node)),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
};

/** Collects console errors and warnings, page errors and failed requests. */
export function watch(page, problems, tag = '') {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${tag} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${tag} page error: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`${tag} request failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${tag} HTTP ${r.status()}: ${r.url()}`));
}

export function createReport() {
  let failed = 0;
  let passed = 0;
  return {
    ok(condition, message, detail) {
      if (condition) passed += 1;
      else failed += 1;
      console.log(`${condition ? '  ok  ' : '  FAIL'} ${message}${!condition && detail !== undefined ? `  → ${JSON.stringify(detail)}` : ''}`);
      return condition;
    },
    section(name) {
      console.log(`\n${name}`);
    },
    finish(problems = []) {
      if (problems.length) {
        console.log('\nProblems seen in the browser:');
        for (const p of problems) console.log(`  ${p}`);
      }
      console.log(`\n${passed} passed, ${failed} failed, ${problems.length} browser problems`);
      process.exitCode = failed || problems.length ? 1 : 0;
    },
  };
}
