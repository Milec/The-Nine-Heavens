// Deep UI smoke test: roll a soul and play ~35 years through the real
// interface — resolving event cards, dialogue trees and grid battles as a
// player would — then fail loudly on any console or page error. Complements
// tests/test_web.mjs (logic-only) by exercising the DOM layer end to end.
//
//   node tools/smoke.mjs [years] [--large-save]
// The optional flag leaves too little localStorage for a world and verifies
// the IndexedDB fallback by continuing the same life after a page reload.
//
// Exits 0 when the run is clean, 1 if any error surfaced.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer } from 'http';
import { readFile, readdir } from 'fs/promises';
import { extname, join, normalize, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const YEARS = Math.max(1, Number(process.argv[2]) || 35);
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.woff2':'font/woff2' };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    if (p.endsWith('/')) p += 'index.html';
    const body = await readFile(join(ROOT, normalize(p)));
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;

let browser;
try {
  browser = await chromium.launch();
} catch (error) {
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache', 'ms-playwright');
  const entries = await readdir(cache).catch(() => []);
  const executablePath = entries.filter(name => name.startsWith('chromium_headless_shell-'))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .flatMap(name => ['chrome-linux/headless_shell', 'chrome-headless-shell-linux64/chrome-headless-shell']
      .map(path => join(cache, name, path)))
    .find(path => existsSync(path));
  if (!executablePath) throw error;
  browser = await chromium.launch({ executablePath });
}
const page = await browser.newPage({ viewport: { width: 414, height: 896 }, reducedMotion: "reduce" });
page.setDefaultTimeout(12000);
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

// The tour exercises physical taps. Dispatch clicks here so a long smoke run
// can drive the UI at the pace of its synchronous updates.
const click = locator => locator.first().dispatchEvent('click');
const overlay = page.locator('#overlay:not(.hidden)');
const ageChip = page.locator('#pf-chips .chip').first();
const tab = name => page.locator(`#tabbar .tab[data-tab="${name}"]`);

async function resolveOverlay() {
  for (let step = 0; await overlay.count(); step++) {
    if (step >= 120) throw new Error('Overlay did not resolve after 120 actions');
    const close = overlay.locator('#overlay-close:visible');
    const end = overlay.getByRole('button', { name: 'End Turn' });
    const target = overlay.locator('.gc-cell.target');
    const choice = overlay.locator('#overlay-body > .mbtn.full:not([disabled])');

    if (await close.count()) await click(close);
    else if (await target.count()) await click(target);
    else if (await end.count()) {
      const skill = overlay.locator('.cbt-skill:not([disabled])');
      await click(step % 2 === 0 && await skill.count() ? skill : end);
    } else if (await choice.count()) await click(choice);
    else throw new Error(`No action available on ${await overlay.locator('h2').textContent()}`);
  }
}

try {
  await page.goto(`http://localhost:${port}/web/`, { waitUntil: 'networkidle' });
  const largeSave = process.argv.includes('--large-save');
  if (largeSave) await page.evaluate(() => localStorage.setItem('test-filler', 'x'.repeat(5000000)));
  await click(page.getByRole('button', { name: /Roll a Soul/ }));
  const enterWorld = page.getByRole('button', { name: /Enter the Mortal World/ });
  if (await enterWorld.count()) await click(enterWorld);
  await ageChip.waitFor();
  if (largeSave) {
    const name = await page.locator('#pf-name').textContent();
    await page.waitForFunction(() => localStorage.getItem('nineheavens.save.v3') === 'indexeddb:v1');
    await page.reload({ waitUntil: 'networkidle' });
    await click(page.getByRole('button', { name: /Continue Your Saga/ }));
    await ageChip.waitFor();
    if (await page.locator('#pf-name').textContent() !== name) throw new Error('Large save did not restore the same character');
  }

  for (let i = 0; i < YEARS; i++) {
    if (i % 4 === 2) {
      await click(tab('cultivate'));
      const focus = overlay.getByRole('button', { name: /Focused Cultivation/ });
      if (await focus.count()) await click(focus);
      await resolveOverlay();
    }
    if (i === 10) {
      await click(tab('people'));
      const row = overlay.locator('.listrow');
      if (await row.count()) await click(row);
      await resolveOverlay();
    }
    const before = await ageChip.textContent();
    await click(tab('age'));
    if (await overlay.locator('.event-card').count()) await overlay.locator('.event-card .portrait-art').waitFor();
    await resolveOverlay();
    if (await ageChip.textContent() === before) throw new Error(`Age did not change on click ${i + 1}`);
  }

  await click(page.locator('#pf-more'));
  await resolveOverlay();
  const name = await page.locator('#pf-name').textContent();
  const sub = await page.locator('#pf-sub').textContent();
  console.log(`Played ${YEARS} age-up clicks. Character: ${name.trim()} — ${sub.trim()}`);
} finally {
  console.log('CONSOLE/PAGE ERRORS:', errors.length ? '\n  ' + errors.join('\n  ') : 'none');
  await browser.close();
  server.close();
}
process.exitCode = errors.length ? 1 : 0;
