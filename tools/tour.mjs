// Walk the UI and capture a labelled set of screenshots into tools/shots/.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer } from 'http';
import { readFile, readdir, mkdir } from 'fs/promises';
import { extname, join, normalize, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'tools', 'shots');
const TYPES = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.webmanifest':'application/manifest+json',
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.jpg':'image/jpeg', '.woff2':'font/woff2' };

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    if (p.endsWith('/')) p += 'index.html';
    const file = join(ROOT, normalize(p));
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;
await mkdir(OUT, { recursive: true });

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
const page = await browser.newPage({ viewport: { width: 414, height: 896 }, reducedMotion: "reduce", deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

const shot = async name => {
  await page.screenshot({ path: join(OUT, name + '.png'), animations: 'disabled' });
  console.log('  shot', name);
};
const tap = selector => page.locator(selector).first().click({ timeout: 12000 });
const button = (name, options) => page.getByRole('button', { name, ...options });
const tab = name => tap(`#tabbar .tab[data-tab="${name}"]`);
const close = () => tap('#overlay-close');
const overlay = page.locator('#overlay-body');

try {
  await page.goto(`http://localhost:${port}/web/`, { waitUntil: 'networkidle' });
  await shot('01-landing');
  await button(/Roll a Soul/).click({ timeout: 12000 });
  if (await button(/Enter the Mortal World/).count()) await button(/Enter the Mortal World/).click({ timeout: 12000 });
  await page.locator('#pf-avatar img').waitFor();
  await shot('02-ingame');

  // Resume a mature cultivator so the mobile tour covers unlocked menus.
  await page.evaluate(async () => {
    const [E, L, D] = await Promise.all([
      import('/web/engine.js'), import('/web/life.js'), import('/web/data.js'),
    ]);
    const rng = new E.RNG(204);
    const c = L.bornCharacter(rng, 'Lin Xue', 'female', { rootKey: 'heavenly' });
    const market = c.world.locations.find(loc => loc.type === 'city');
    Object.assign(c, {
      awakened: true, age: 25, realm: 5, stage: D.REALMS[5][2] - 1,
      spiritStones: 500, herbs: 20, location: market.id, region: market.biome,
      techniques: ['basic_breathing', 'azure_cloud', 'moon_mirror'],
      artifacts: ['iron_sword'], equipment: { weapon: 'iron_sword' },
      talismans: { shield: 1, flame: 1 }, bodyRealm: 3,
      arcs: { demonpath: { stage: 1, since: 25 } }, _scouted: true, _scoutedSect: D.SECTS[0][0],
    });
    c.qi = E.qiToNext(c);
    delete c.saveVersion;
    E.recomputeMaxHp(c);
    localStorage.setItem('nineheavens.save.v3', JSON.stringify({ c, s: rng.s }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await button(/Continue Your Saga/).click();
  await page.locator('#pf-avatar img').waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('nineheavens.save.v3')).c.saveVersion), 2);
  const sizing = await page.locator('#log').boundingBox();
  assert(sizing.height > 550, 'the profile and navigation should leave most of the mobile screen to the log');
  await shot('03-mature-profile');
  await page.locator('#pf-chips').getByRole('button', { name: 'Sagas 1' }).click();
  await overlay.getByText('The Demon Path').waitFor();
  await close();

  await tab('cultivate');
  await button(/Attempt Breakthrough/).waitFor();
  await shot('tab-cultivate');
  await button('Arts & Forge').click();
  await overlay.locator('.tech-art').first().waitFor();
  await shot('cultivate-arts');
  await button('Daos', { exact: true }).click();
  await button(/Comprehend the Dao/).waitFor();
  await shot('cultivate-daos');
  await close();

  await tab('people');
  await overlay.locator('.portrait-art').first().waitFor();
  await shot('tab-people');
  await button('Family').click();
  assert.equal(await button('Family').getAttribute('aria-pressed'), 'true');
  await close();

  await tab('sect');
  await overlay.getByText(/recommendation token/).waitFor();
  await shot('tab-sect');
  await close();

  await tab('activities');
  await button('Map & Travel').waitFor();
  await shot('tab-activities');
  await button(/Equipment & Beast/).click();
  await overlay.locator('.trove-cell .grade-mortal').waitFor();
  await shot('equipment');
  await tap('#overlay-back');
  await button(/^Market/).click();
  await overlay.locator('.item-art').first().waitFor();
  await shot('market');
  await tap('#overlay-back');

  await button(/^Adventure/).click();
  await button(/Spar in the Arena/).click();
  await overlay.locator('.gc-roster .portrait-art').waitFor();
  await overlay.locator('.cbt-skill .tech-art').first().waitFor();
  await shot('grid-combat');
  const shield = button(/Golden-Bell Talisman/);
  await shield.click();
  assert.equal(await shield.count(), 0, 'using a shield should consume its talisman');
  const flame = button(/Flame-Burst Talisman/);
  if (!await flame.isEnabled()) {
    // In the arena the enemy starts ahead of the player along the central file.
    await tap('.gc-cell.reach');
  }
  await flame.click();
  await overlay.locator('.gc-cell.target').first().waitFor();
  await shot('grid-talisman-target');
  await tap('.gc-cell.target');
  assert.equal(await flame.count(), 0, 'hitting a target should consume its talisman');

  const broken = await page.locator('img.game-art').evaluateAll(images =>
    images.filter(img => img.complete && !img.naturalWidth).map(img => img.src));
  assert.deepEqual(broken, []);
} finally {
  console.log('CONSOLE/PAGE ERRORS:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
  server.close();
}
process.exitCode = errors.length ? 1 : 0;
