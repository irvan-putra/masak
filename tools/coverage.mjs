#!/usr/bin/env node
// Measures what the recipe pages' own scripts run in a real browser.
//
//     node tools/coverage.mjs
//
// The pages are static files with their data inline and their quantities computed
// by the Tangle block at the bottom of each one, so the harness serves the
// repository at /masak/ the way the site is served and loads a sample: the index,
// which lists the recipes and copies a section link, and two recipe pages, whose
// portion scaler has to have run before their amounts are right.
//
// Each page is its own run: V8 drops a document's inline-script coverage when the
// page navigates, so one run per page is the only way to measure more than the
// last one. Prints the ranges V8 executed per document. Exits non-zero when a
// check fails, so a run that breaks a page is red.
//
// Needs Node 22 or newer (the CDP client is the global WebSocket) and a
// Chrome/Chromium binary (CHROME_PATH overrides the search).

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { collect } = require('./v8-coverage.cjs');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PREFIX = '/masak/';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

const server = createServer(async (request, response) => {
  let path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!path.startsWith(PREFIX)) {
    response.writeHead(404);
    response.end('not found');
    return;
  }
  path = path.slice(PREFIX.length - 1);
  if (path === '/' || path.endsWith('/')) path += 'index.html';
  const file = join(ROOT, path);
  try {
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}${PREFIX}`;

// The clipboard is not available to a headless page without a permission, and the
// index's own handler is what is being measured, so it is stubbed before load.
const STUB = `(() => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true });
})();`;

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok, detail });
}

async function evaluate(cdp, sessionId, expression) {
  const result = await cdp.send(
    'Runtime.evaluate',
    { expression, returnByValue: true, awaitPromise: true },
    sessionId
  );
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

const runs = [];
try {
  runs.push(
    await collect({
      url: base,
      settleMs: 300,
      beforeNavigate: async ({ cdp, sessionId }) => {
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB, runImmediately: true }, sessionId);
      },
      setup: async ({ cdp, sessionId }) => {
        const index = JSON.parse(
          await evaluate(
            cdp,
            sessionId,
            `JSON.stringify({
              links: document.querySelectorAll('a[href$="/"]').length,
              permalinks: document.querySelectorAll(".permalink").length,
            })`
          )
        );
        check('the index lists the recipes', index.links > 5, JSON.stringify(index));
        check('the sections carry a copy-link button', index.permalinks > 0, JSON.stringify(index.permalinks));

        const copied = JSON.parse(
          await evaluate(
            cdp,
            sessionId,
            `(async function () {
              const b = document.querySelector(".permalink");
              const before = b.textContent;
              b.click();
              await new Promise((r) => setTimeout(r, 150));
              return JSON.stringify({before, after: b.textContent});
            })()`
          )
        );
        check(
          'clicking a section link reports that it copied',
          copied.before !== copied.after && /copied/i.test(copied.after),
          JSON.stringify(copied)
        );
      },
    })
  );

  for (const page of ['minestrone/', 'tumis-kangkung/']) {
    let rendered = null;
    const run = await collect({
      url: `${base}${page}`,
      settleMs: 300,
      setup: async ({ cdp, sessionId }) => {
        rendered = JSON.parse(
          await evaluate(
            cdp,
            sessionId,
            `JSON.stringify({
              title: document.title,
              box: !!document.getElementById("recipe-box"),
              ingredients: document.querySelectorAll("#recipe-box li").length,
            })`
          )
        );
      },
    });
    runs.push(run);
    // The Tangle block at the foot of the page binds no elements on these two
    // recipes, so what it leaves behind is a page that rendered and threw
    // nothing; the ranges it ran are in the coverage figure below.
    check(
      `${page} renders its card and raises nothing`,
      rendered.box && rendered.title.length > 0 && rendered.ingredients > 0 && run.consoleErrors.length === 0,
      JSON.stringify([rendered, run.consoleErrors])
    );
  }
} finally {
  server.close();
}

for (const { name, ok, detail } of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' :: got ' + detail}`);
}

const totals = new Map();
for (const result of runs) {
  for (const entry of result.scripts) {
    if (!entry.url) continue;
    let covered = 0;
    let total = 0;
    for (const fn of entry.functions) {
      for (const range of fn.ranges) {
        total += 1;
        if (range.count > 0) covered += 1;
      }
    }
    const previous = totals.get(entry.url) || { covered: 0, total: 0 };
    totals.set(entry.url, { covered: previous.covered + covered, total: previous.total + total });
  }
}
const files = [...totals.entries()]
  .map(([url, counts]) => ({ url, ...counts }))
  .sort((a, b) => a.url.localeCompare(b.url));
const covered = files.reduce((n, f) => n + f.covered, 0);
const total = files.reduce((n, f) => n + f.total, 0);
console.log(`browser coverage (masak): ${files.length} documents, ranges ${covered}/${total}`);
for (const f of files) console.log(`  ${new URL(f.url).pathname} ${f.covered}/${f.total}`);
for (const result of runs) for (const error of result.consoleErrors) console.error(`page error: ${error}`);

process.exit(checks.every((c) => c.ok) ? 0 : 1);
