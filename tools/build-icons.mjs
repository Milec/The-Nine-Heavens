// Optimize Gemini-generated item/technique icons and bake matching ink-wash
// raster WebP icons for slots blocked by Gemini's image-generation quota.
// Run: node tools/build-icons.mjs [--gemini-dir <dir>]
import { chromium } from 'playwright';
import { existsSync } from 'fs';
import { mkdir, readdir, readFile, writeFile } from 'fs/promises';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ITEMS_OUT = join(ROOT, 'web', 'assets', 'items');
const TECHS_OUT = join(ROOT, 'web', 'assets', 'techniques');
const SIZE = 256;

const argIdx = process.argv.indexOf('--gemini-dir');
const GEMINI_DIR = argIdx >= 0 ? process.argv[argIdx + 1] : null;

const BG_DEFS = `
  <radialGradient id="bg" cx="50%" cy="50%" r="68%">
    <stop offset="0%" stop-color="#172238"/>
    <stop offset="58%" stop-color="#0d1322"/>
    <stop offset="100%" stop-color="#080b14"/>
  </radialGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#fff0c2"/>
    <stop offset="45%" stop-color="#e6c585"/>
    <stop offset="100%" stop-color="#9e7835"/>
  </linearGradient>
  <linearGradient id="jade" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#c9ffee"/>
    <stop offset="48%" stop-color="#74dcb4"/>
    <stop offset="100%" stop-color="#2c7a62"/>
  </linearGradient>
  <linearGradient id="crimson" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#ffaa9a"/>
    <stop offset="45%" stop-color="#d94e45"/>
    <stop offset="100%" stop-color="#6b161b"/>
  </linearGradient>
  <linearGradient id="ice" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#eefaff"/>
    <stop offset="50%" stop-color="#8fd8f6"/>
    <stop offset="100%" stop-color="#2e6799"/>
  </linearGradient>
  <linearGradient id="violet" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#f2e4ff"/>
    <stop offset="45%" stop-color="#b79be8"/>
    <stop offset="100%" stop-color="#452778"/>
  </linearGradient>
  <filter id="glow"><feGaussianBlur stdDeviation="8"/></filter>
  <filter id="soft"><feGaussianBlur stdDeviation="4"/></filter>`;

const glowAura = (color, op = 0.28, r = 82) =>
  `<circle cx="128" cy="128" r="${r}" fill="${color}" opacity="${op}" filter="url(#glow)"/>`;

const ITEM_SVGS = {
  treasure_gourd: `
    ${glowAura('#e8724a', 0.32, 86)}
    <g stroke="#2a1210" stroke-width="2.5">
      <ellipse cx="128" cy="166" rx="50" ry="52" fill="url(#crimson)"/>
      <ellipse cx="128" cy="96" rx="31" ry="33" fill="url(#crimson)"/>
      <path d="M114 66 Q128 54 142 66 L138 50 Q128 45 118 50 Z" fill="url(#gold)"/>
      <ellipse cx="128" cy="122" rx="23" ry="6" fill="url(#gold)"/>
    </g>
    <path d="M98 118 Q128 134 158 118" fill="none" stroke="#ffd98c" stroke-width="3.5"/>
    <path d="M148 122 Q178 136 168 164" fill="none" stroke="#e0584a" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="168" cy="166" r="5" fill="url(#gold)"/>
    <path d="M108 156 Q114 140 124 148" fill="none" stroke="#ffd8b8" stroke-width="3" opacity=".55" stroke-linecap="round"/>
    <path d="M94 82 Q74 108 86 138 M164 76 Q188 104 176 132" fill="none" stroke="#ffbd73" stroke-width="2.2" opacity=".6" filter="url(#soft)"/>`,

  treasure_pagoda: `
    ${glowAura('#e6c585', 0.30, 88)}
    <g fill="url(#gold)" stroke="#241a0b" stroke-width="2">
      <rect x="78" y="198" width="100" height="14" rx="2"/>
      <polygon points="62,198 194,198 176,180 80,180"/>
      <rect x="88" y="156" width="80" height="24"/>
      <polygon points="72,156 184,156 166,138 90,138"/>
      <rect x="96" y="116" width="64" height="22"/>
      <polygon points="82,116 174,116 158,98 98,98"/>
      <rect x="106" y="78" width="44" height="20"/>
      <polygon points="94,78 162,78 128,46"/>
      <line x1="128" y1="46" x2="128" y2="26" stroke="#fff0c2" stroke-width="4" stroke-linecap="round"/>
      <circle cx="128" cy="26" r="5" fill="#74dcb4" stroke="#fff0c2" stroke-width="1.5"/>
    </g>
    <g fill="#74dcb4" opacity=".88">
      <rect x="122" y="164" width="12" height="16" rx="2"/>
      <rect x="123" y="123" width="10" height="14" rx="2"/>
      <rect x="124" y="84" width="8" height="12" rx="2"/>
    </g>`,

  treasure_mirror: `
    ${glowAura('#8fd8f6', 0.32, 86)}
    <circle cx="128" cy="128" r="76" fill="url(#gold)" stroke="#241c10" stroke-width="3"/>
    <circle cx="128" cy="128" r="64" fill="#162338" stroke="#74dcb4" stroke-width="2"/>
    <circle cx="128" cy="128" r="56" fill="url(#ice)" opacity=".92"/>
    <path d="M96 102 Q128 84 158 106" fill="none" stroke="#ffffff" stroke-width="5" opacity=".75" stroke-linecap="round"/>
    <path d="M92 152 Q128 172 164 146" fill="none" stroke="#2c7a62" stroke-width="3" opacity=".55" stroke-linecap="round"/>
    <circle cx="128" cy="128" r="70" fill="none" stroke="#fff0c2" stroke-width="1.5" stroke-dasharray="6 6" opacity=".8"/>
    <path d="M128 52 L128 38 M128 204 L128 218 M52 128 L38 128 M204 128 L218 128" stroke="#e6c585" stroke-width="4" stroke-linecap="round"/>`,

  boots_cloud: `
    ${glowAura('#74dcb4', 0.28, 86)}
    <g stroke="#101828" stroke-width="2.5">
      <path d="M68 78 L114 78 L118 158 Q154 162 174 178 Q186 188 182 200 L64 200 Q58 184 68 154 Z" fill="#1d2c4a"/>
      <path d="M114 66 L154 66 L156 138 Q184 142 198 156 Q206 164 202 174 L122 174 L114 140 Z" fill="#16223b" opacity=".9"/>
    </g>
    <path d="M68 86 H114 M66 192 H182 M114 74 H154" stroke="url(#gold)" stroke-width="4" stroke-linecap="round"/>
    <path d="M84 114 Q98 104 106 118 Q94 132 82 124" fill="none" stroke="url(#gold)" stroke-width="2.5"/>
    <path d="M46 180 Q68 164 92 178 Q112 190 138 174 M154 198 Q184 186 210 198" fill="none" stroke="url(#jade)" stroke-width="4" stroke-linecap="round" opacity=".85"/>`,

  ring_jade: `
    ${glowAura('#74dcb4', 0.34, 84)}
    <ellipse cx="128" cy="136" rx="64" ry="58" fill="none" stroke="url(#gold)" stroke-width="22"/>
    <ellipse cx="128" cy="136" rx="64" ry="58" fill="none" stroke="url(#jade)" stroke-width="12"/>
    <ellipse cx="128" cy="136" rx="64" ry="58" fill="none" stroke="#eafff6" stroke-width="2" stroke-dasharray="14 26" opacity=".85"/>
    <polygon points="128,54 150,76 128,98 106,76" fill="url(#gold)" stroke="#241a0b" stroke-width="2.5"/>
    <polygon points="128,62 142,76 128,90 114,76" fill="url(#jade)"/>
    <circle cx="124" cy="72" r="4" fill="#ffffff" opacity=".85"/>`,

  pill_qi: `
    ${glowAura('#6fb6ff', 0.36, 86)}
    <defs><radialGradient id="pqi" cx="38%" cy="34%" r="62%">
      <stop offset="0%" stop-color="#e8ffff"/><stop offset="40%" stop-color="#74dcb4"/>
      <stop offset="78%" stop-color="#2b7da8"/><stop offset="100%" stop-color="#112f4c"/>
    </radialGradient></defs>
    <circle cx="128" cy="128" r="64" fill="url(#pqi)" stroke="#c9ffee" stroke-width="2"/>
    <path d="M78 134 Q108 104 134 128 T182 118" fill="none" stroke="#fff0c2" stroke-width="3.5" opacity=".8" stroke-linecap="round"/>
    <path d="M84 150 Q122 168 170 144" fill="none" stroke="#c9ffee" stroke-width="2.5" opacity=".7" stroke-linecap="round"/>
    <ellipse cx="106" cy="98" rx="16" ry="9" transform="rotate(-28 106 98)" fill="#ffffff" opacity=".6"/>
    <path d="M56 168 Q128 214 200 164" fill="none" stroke="#74dcb4" stroke-width="4" opacity=".45" filter="url(#soft)"/>`,

  herb_spirit: `
    ${glowAura('#74dcb4', 0.32, 86)}
    <path d="M128 208 Q126 154 132 96" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>
    <path d="M128 176 Q82 166 64 122 Q102 124 128 160 Z" fill="url(#jade)" stroke="#163b30" stroke-width="2"/>
    <path d="M130 162 Q178 152 194 108 Q154 110 130 146 Z" fill="url(#jade)" stroke="#163b30" stroke-width="2"/>
    <path d="M128 124 Q88 100 84 58 Q118 76 130 112 Z" fill="url(#jade)" stroke="#163b30" stroke-width="2"/>
    <path d="M132 114 Q170 92 174 52 Q142 70 132 104 Z" fill="url(#jade)" stroke="#163b30" stroke-width="2"/>
    <circle cx="132" cy="78" r="14" fill="url(#gold)" stroke="#fff8dc" stroke-width="2"/>
    <circle cx="96" cy="140" r="3.5" fill="#fff0c2"/><circle cx="164" cy="128" r="3.5" fill="#fff0c2"/>
    <circle cx="106" cy="84" r="3" fill="#e8ffff"/><circle cx="156" cy="76" r="3" fill="#e8ffff"/>`,

  stone_spirit: `
    ${glowAura('#74dcb4', 0.34, 88)}
    <g stroke="#142938" stroke-width="2.5" stroke-linejoin="round">
      <polygon points="128,36 166,94 152,204 104,204 90,94" fill="url(#ice)"/>
      <polygon points="128,36 166,94 128,120 90,94" fill="#d8fbff" opacity=".85"/>
      <polygon points="74,98 100,136 92,202 58,196 52,138" fill="url(#jade)"/>
      <polygon points="184,96 204,136 196,198 162,202 156,136" fill="url(#jade)"/>
    </g>
    <path d="M128 36 L128 204 M90 94 L128 120 L166 94" stroke="#ffffff" stroke-width="2" opacity=".65"/>
    <circle cx="128" cy="86" r="5" fill="#fff0c2" filter="url(#soft)"/>`,

  manual_scroll: `
    ${glowAura('#e6c585', 0.28, 86)}
    <g transform="rotate(-14 128 128)">
      <rect x="64" y="64" width="128" height="128" rx="6" fill="#232c42" stroke="url(#gold)" stroke-width="4"/>
      <rect x="78" y="76" width="100" height="104" fill="#161e30" stroke="#7c6531" stroke-width="1.5"/>
      <path d="M96 96 H160 M96 116 H154 M96 136 H160 M96 156 H138" stroke="#e6c585" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>
      <rect x="52" y="56" width="152" height="16" rx="8" fill="url(#gold)"/>
      <rect x="52" y="184" width="152" height="16" rx="8" fill="url(#gold)"/>
    </g>
    <rect x="150" y="114" width="44" height="86" rx="8" transform="rotate(14 172 157)" fill="url(#jade)" stroke="#eafff6" stroke-width="2.5"/>
    <path d="M168 134 L174 178" stroke="#18473a" stroke-width="3" stroke-linecap="round" opacity=".7"/>`,
};

const TECH_SVGS = {
  tech_guard: `
    ${glowAura('#e6c585', 0.34, 92)}
    <path d="M128 42 C180 56 196 114 188 186 C168 202 88 202 68 186 C60 114 76 56 128 42 Z" fill="url(#gold)" opacity=".22" stroke="url(#gold)" stroke-width="5"/>
    <path d="M128 60 C166 72 178 118 172 174 C156 186 100 186 84 174 C78 118 90 72 128 60 Z" fill="none" stroke="url(#jade)" stroke-width="3" stroke-dasharray="10 6"/>
    <circle cx="128" cy="126" r="28" fill="none" stroke="#fff0c2" stroke-width="3.5"/>
    <path d="M128 94 L128 158 M96 126 L160 126" stroke="#fff0c2" stroke-width="2.5" opacity=".75"/>`,

  tech_sword: `
    ${glowAura('#74dcb4', 0.34, 90)}
    ${[-38, -18, 0, 18, 38].map((deg, i) => `
      <g transform="rotate(${deg} 128 186)">
        <polygon points="128,${i === 2 ? 32 : 48} 135,142 128,156 121,142" fill="${i === 2 ? 'url(#ice)' : 'url(#jade)'}" stroke="#ffffff" stroke-width="1.2"/>
        <rect x="117" y="146" width="22" height="6" rx="2" fill="url(#gold)"/>
        <rect x="125" y="152" width="6" height="20" rx="2" fill="url(#gold)"/>
      </g>`).join('')}
    <path d="M52 174 Q128 210 204 174" fill="none" stroke="#74dcb4" stroke-width="4" opacity=".6" filter="url(#soft)"/>`,

  tech_sabre: `
    ${glowAura('#e0746c', 0.34, 92)}
    <path d="M36 184 Q108 58 218 52 Q164 134 62 204 Z" fill="url(#crimson)" opacity=".35" filter="url(#soft)"/>
    <path d="M40 190 Q114 68 220 56 Q146 118 56 202 Z" fill="url(#gold)"/>
    <path d="M48 186 Q118 82 210 62" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
    <path d="M36 96 L88 124 M156 164 L212 192" stroke="#e0746c" stroke-width="3" opacity=".65" stroke-linecap="round"/>`,

  tech_fire: `
    ${glowAura('#ff7b3b', 0.42, 92)}
    <path d="M128 34 C166 74 198 112 186 164 C178 196 154 214 128 214 C96 214 68 188 70 150 C72 114 102 88 106 60 C118 76 118 90 128 34 Z" fill="url(#crimson)"/>
    <path d="M128 76 C154 106 170 132 162 166 C156 190 140 202 128 202 C110 202 94 184 96 158 C98 134 114 114 128 76 Z" fill="url(#gold)"/>
    <circle cx="128" cy="156" r="22" fill="#fff6d6" opacity=".88" filter="url(#soft)"/>
    <circle cx="128" cy="128" r="82" fill="none" stroke="#e6c585" stroke-width="2" stroke-dasharray="14 10" opacity=".6"/>`,

  tech_ice: `
    ${glowAura('#8fd8f6', 0.36, 90)}
    ${[0, 60, 120, 180, 240, 300].map(deg => `
      <g transform="rotate(${deg} 128 128)">
        <polygon points="128,40 142,88 128,124 114,88" fill="url(#ice)" stroke="#ffffff" stroke-width="1.5" opacity=".92"/>
      </g>`).join('')}
    <circle cx="128" cy="128" r="22" fill="#ffffff" opacity=".85"/>
    <circle cx="128" cy="128" r="12" fill="url(#ice)"/>`,

  tech_wood: `
    ${glowAura('#74dcb4', 0.34, 90)}
    <path d="M128 52 C178 52 204 96 190 144 C178 184 134 204 96 192 C60 180 46 138 64 104 C80 74 118 68 144 86 C166 102 166 136 144 152 C124 166 98 156 96 134" fill="none" stroke="url(#jade)" stroke-width="11" stroke-linecap="round"/>
    <path d="M128 52 C178 52 204 96 190 144 C178 184 134 204 96 192" fill="none" stroke="#eafff6" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M168 78 Q196 66 202 88 Q182 96 168 78 Z M62 166 Q44 188 64 198 Q78 182 62 166 Z" fill="url(#gold)"/>`,

  tech_earth: `
    ${glowAura('#d9a452', 0.34, 90)}
    <polygon points="128,42 206,184 50,184" fill="url(#gold)" stroke="#241a0b" stroke-width="3"/>
    <polygon points="128,42 168,184 128,184" fill="#9e7835" opacity=".55"/>
    <polygon points="128,42 150,84 128,96 106,84" fill="#fff0c2" opacity=".75"/>
    <path d="M40 198 Q128 214 216 198 M56 212 Q128 224 200 212" fill="none" stroke="#e6c585" stroke-width="4" stroke-linecap="round"/>`,

  tech_lightning: `
    ${glowAura('#b79be8', 0.42, 92)}
    <polygon points="148,30 82,134 126,134 102,226 178,114 134,114" fill="url(#violet)" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
    <polygon points="144,44 96,126 130,126 112,206 166,122 132,122" fill="#ffffff" opacity=".82"/>
    <path d="M56 88 L88 104 M176 156 L208 172" stroke="#b79be8" stroke-width="3.5" stroke-linecap="round"/>`,

  tech_dark: `
    ${glowAura('#c14040', 0.38, 92)}
    <path d="M188 64 C118 44 54 96 58 164 C62 198 86 218 118 220 C84 196 80 144 108 110 C134 80 170 76 198 92 Z" fill="url(#crimson)" stroke="#ff9c94" stroke-width="2"/>
    <path d="M188 64 C132 58 84 96 76 146" fill="none" stroke="#ffd4cc" stroke-width="3" stroke-linecap="round"/>
    <circle cx="148" cy="148" r="24" fill="#2a0d16" stroke="#b79be8" stroke-width="2.5" opacity=".85"/>`,

  tech_void: `
    ${glowAura('#9070c6', 0.40, 92)}
    <circle cx="128" cy="128" r="76" fill="none" stroke="url(#violet)" stroke-width="4" stroke-dasharray="18 10"/>
    <circle cx="128" cy="128" r="54" fill="none" stroke="url(#gold)" stroke-width="2.5"/>
    <ellipse cx="128" cy="128" rx="68" ry="26" transform="rotate(-32 128 128)" fill="#05060c" stroke="#f2e4ff" stroke-width="3"/>
    <ellipse cx="128" cy="128" rx="46" ry="12" transform="rotate(-32 128 128)" fill="#b79be8" opacity=".4" filter="url(#soft)"/>
    <circle cx="96" cy="92" r="3" fill="#fff0c2"/><circle cx="168" cy="162" r="3.5" fill="#fff0c2"/><circle cx="164" cy="84" r="2.5" fill="#c9ffee"/>`,

  tech_beast: `
    ${glowAura('#e6c585', 0.34, 90)}
    <g stroke="#241608" stroke-width="2">
      <path d="M58 76 Q106 116 128 202 Q96 144 48 96 Z" fill="url(#gold)"/>
      <path d="M104 52 Q140 106 156 208 Q126 142 88 76 Z" fill="url(#gold)"/>
      <path d="M154 58 Q182 112 192 196 Q166 138 136 82 Z" fill="url(#crimson)"/>
    </g>
    <path d="M56 80 Q100 120 124 196 M102 58 Q134 108 152 200 M152 64 Q176 114 188 188" fill="none" stroke="#fff6d6" stroke-width="2.5" stroke-linecap="round"/>`,

  tech_movement: `
    ${glowAura('#74dcb4', 0.32, 90)}
    <path d="M40 166 Q104 148 152 104 Q188 72 214 76" fill="none" stroke="url(#jade)" stroke-width="10" stroke-linecap="round"/>
    <path d="M46 196 Q116 184 166 140 Q198 112 218 118" fill="none" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>
    <path d="M62 122 Q112 104 152 64" fill="none" stroke="#eafff6" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    <circle cx="188" cy="86" r="5" fill="#fff0c2"/><circle cx="122" cy="154" r="4" fill="#c9ffee"/><circle cx="76" cy="182" r="3.5" fill="#fff0c2"/>`,
};

const wrapSvg = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${BG_DEFS}</defs><rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>${inner}</svg>`;

await mkdir(ITEMS_OUT, { recursive: true });
await mkdir(TECHS_OUT, { recursive: true });

let browser;
try {
  browser = await chromium.launch();
} catch {
  const cacheDir = join(homedir(), '.cache', 'ms-playwright');
  const all = existsSync(cacheDir) ? (await readdir(cacheDir)).sort().reverse() : [];
  const exe = [
    ...all.filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cacheDir, d, 'chrome-linux', 'headless_shell')),
    ...all.filter(d => d.startsWith('chromium-')).map(d => join(cacheDir, d, 'chrome-linux', 'chrome')),
  ].find(p => existsSync(p));
  if (!exe) throw new Error('No Chromium executable found');
  browser = await chromium.launch({ executablePath: exe });
}
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });

async function renderDataUrlToWebp(dataUrl, cropFrac = 0) {
  const b64 = await page.evaluate(async ({ url, size, crop }) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const sx = img.width * crop, sy = img.height * crop;
    const sw = img.width * (1 - crop * 2), sh = img.height * (1 - crop * 2);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
    return c.toDataURL('image/webp', 0.88).split(',')[1];
  }, { url: dataUrl, size: SIZE, crop: cropFrac });
  return Buffer.from(b64, 'base64');
}

const geminiDone = new Set();
if (GEMINI_DIR) {
  const files = (await readdir(GEMINI_DIR)).filter(f => f.endsWith('.jpg') || f.endsWith('.png'));
  for (const f of files) {
    const key = f.replace(/_[0-9]+\.(jpg|png)$/, '').replace(/\.(jpg|png)$/, '');
    const buf = await readFile(join(GEMINI_DIR, f));
    const mime = f.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const crop = key === 'weapon_heavy' ? 0.095 : 0;
    const webp = await renderDataUrlToWebp(`data:${mime};base64,${buf.toString('base64')}`, crop);
    const outDir = key.startsWith('tech_') ? TECHS_OUT : ITEMS_OUT;
    await writeFile(join(outDir, `${key}.webp`), webp);
    geminiDone.add(key);
    console.log('gemini-webp:', key, webp.length, 'bytes');
  }
}

for (const [key, inner] of Object.entries(ITEM_SVGS)) {
  if (geminiDone.has(key)) continue;
  const svg = wrapSvg(inner);
  const webp = await renderDataUrlToWebp(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, 0);
  await writeFile(join(ITEMS_OUT, `${key}.webp`), webp);
  console.log('baked-item:', key, webp.length, 'bytes');
}

for (const [key, inner] of Object.entries(TECH_SVGS)) {
  if (geminiDone.has(key)) continue;
  const svg = wrapSvg(inner);
  const webp = await renderDataUrlToWebp(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`, 0);
  await writeFile(join(TECHS_OUT, `${key}.webp`), webp);
  console.log('baked-tech:', key, webp.length, 'bytes');
}

await browser.close();
console.log('Done! Gemini:', geminiDone.size, 'Baked items:', Object.keys(ITEM_SVGS).length, 'Baked techs:', Object.keys(TECH_SVGS).length);
