/* The Nine Heavens -- BitLife-style life-sim UI controller. */
import * as E from "./engine.js";
import * as D from "./data.js";
import * as L from "./life.js";
import * as C from "./combat.js";
import * as GC from "./gridcombat.js";
import * as MG from "./minigames.js";
import * as meta from "./meta.js";
import * as W from "./world.js";
import { birthHouses, estate, houseRevenue } from "./lineage.js";
import { drawAtlas, geographyLines, locationOrigin } from "./atlas-ui.js";
import * as F from "./factions.js";
import * as H from "./history-sim.js";
import * as LW from "./living-world.js";
import * as Ev from "./events.js";
import * as Hx from "./hexcrawl.js";
import * as WC from "./world-codex.js";
import { WORLD_SETTING_PRESETS } from "./world-prose.js";
import {
  codexBacklinks, codexIdForGlossary, entriesInCategory, getCodexEntry,
  listCodexCategories, parseCodexText, searchCodex,
} from "./codex.js";
import { icon } from "./icons.js";
import {
  describePortrait, describePlayerPortrait, renderDynamicPortrait,
  portraitForNpc, portraitForPlayer, portraitTraitsHtml,
  itemIconHtml, techIconHtml, eventSplashHtml, deedSplashBgHtml, EVENT_SPLASH_MAP,
} from "./assets.js";

/* Plain-language explanations for every stat, shown as tap hints with Codex links. */
const GLOSSARY = {
  age: ["Age", "Your years lived, and your lifespan ceiling. Reaching a new realm extends how long you can live."],
  deeds: ["Deeds", "Each year you have three separate budgets of deeds — Cultivation, Pursuit and Social — three of each. They never pass time; only Age Up passes a year, fires life events, and refreshes all your deeds."],
  cultivationMethod: ["Cultivation Method 功法·吐纳法", "The breathing style that draws heaven-and-earth qi through your spiritual root — without one, qi cultivation is sealed (body cultivation is not). Tiers run Mortal 凡 → Profound 玄 → Earth 地 → Heaven 天 → Immortal 仙. Root compatibility multiplies its speed: Supreme ×1.38, Harmonious ×1.18, Compatible ×1.00, Strained ×0.60, Incompatible (cannot circulate). Get one from a sect, market, auction, master, clan hall, ruin or Secret Realm; heirs and sealed spirit-wills carry them on."],
  cultivation: ["Cultivation (Qi)", "Progress toward your next stage. Fills as you cultivate; at a realm's peak you attempt a breakthrough to the next realm."],
  power: ["Power ✦", "Your overall combat strength, drawn from your realm, body, soul, techniques, bound treasure, beast and Daos."],
  health: ["Health", "Your physical condition (0–100). Wounds and illness lower it; rest, pills and spirit springs restore it. Hit zero and you die."],
  happiness: ["Happiness", "Your state of mind (0–100). A serene heart steadies breakthroughs; deep misery invites the heart-demon."],
  comprehension: ["Comprehension 悟性", "How fast you grasp the Dao. Helps cultivation, breakthroughs, and Dao insight. Study Scriptures to improve it. Tiers run Dull → Sage-Minded."],
  constitution: ["Constitution 根骨", "Bodily strength — battle stamina, damage-reduction, a sturdier resistance to death. Born in tiers 1–3 of 8; raised by Training the Body. Tiers run Frail → Indestructible."],
  soul: ["Soul Sense 神识", "Expands combat qi and regeneration, wards mind afflictions, and sharpens alchemy, forging, and Dao insight. Temper the Soul to improve it."],
  fortune: ["Fortune 气运", "Heaven’s favour improves critical hits, lucky finds, pill quality, and survival. Good Karma raises Fortune and ill Karma lowers it."],
  charm: ["Charm 魅力", "Helps you win allies, attract recruits, and build fame. Raise it with Pursuits → Refine your Presence."],
  karma: ["Karma 业力", "Merit versus sin. Merit softens the Heavenly Tribulation; deep sin summons a heart-demon and bounty hunters."],
  fame: ["Fame 声望", "How the cultivation world regards your name — Unknown up to Legendary. Fame draws invitations and gifts; infamy brings hunters."],
  monikers: ["Monikers 名号", "Names the world hangs on you, earned through your dao, deeds, fame and nature — a Sword Immortal, a Pill Sage, a Devil Sovereign. Greater fame unlocks grander names; the grandest you hold is how the world speaks of you, shown beneath your name."],
  stones: ["Spirit Stones 灵石", "The currency of cultivators. Spend them at the Market on herbs, pills, technique manuals and treasures, on your cave abode and sect, or at auctions. Market prices float with the world era."],
  herbs: ["Spirit Herbs 灵草", "Raw materials gathered in the wild and refined into pills at the alchemy furnace."],
  region: ["Location 所在", "Your place in the realm. Towns host markets, while wilds and ruins hold beasts and treasures. For travel, open Pursuits → Map & Travel."],
  era: ["World Era 天时", "The age the realm is passing through. An Age of Abundance quickens cultivation and calms the roads; a Warring Era or Demon Tide makes the world far deadlier; a Spiritual Drought stifles all qi; a Dawn of Ascension eases breakthroughs. The world turns on across your reincarnations."],
  wanted: ["Wanted", "Low standing or heavy sin puts a price on your head; bounty hunters will hunt you down."],
  breakthrough: ["Breakthrough", "You stand at a realm wall. Attempt it from the Cultivate tab to ascend — risky, and from Golden Core up it summons a Heavenly Tribulation."],
  root: ["Spiritual Root 灵根", "Your innate talent for cultivation — the single biggest factor in how far you can ever climb. Revealed at the age-6 Awakening."],
  physique: ["Physique 体质", "Your body's nature. Special physiques grant lasting boons to cultivation, combat, healing or survival (see your sheet)."],
  realm: ["Realm 境界", "Your cultivation stage — from Mortal up the eleven realms to Immortal Ascension. Each realm lengthens your lifespan."],
  abode: ["Cave Abode 洞府", "A home on a spirit vein that yields herbs and stones, boosts cultivation, and unlocks seclusion. Manage it in Pursuits → Cave Abode."],
  body: ["Body Cultivation 炼体", "A path parallel to qi: temper your flesh into something monstrous. It needs no spiritual root — the salvation of the rootless — and stacks atop qi cultivation. Driven by Constitution and physique, it grants raw power, stamina, damage-reduction and long life. Temper it from the Cultivate tab."],
  clanRank: ["Clan Rank 族中地位", "Your place in your own house: Clansman → Inner Clansman → Deacon → Elder → Patriarch/Matriarch. Remitting stones, worship, patrols and other deeds earn contribution; promotion also needs realm, clan standing and age. The vault opens to Inner Clansmen, the treasury and kinsmen to Deacons, hall-raising and diplomacy to Elders, and marriage pacts and the Grand Manor to the head of the house. Clan leadership (Deacon+) opens at 16."],
  nobility: ["Nobility & Imperial Court 爵位朝堂", "The mortal dynasty's peerage: Commoner → Baron → Viscount → Earl → Marquis → Duke → Grand Duke or Grand Duchess. Dynasts can claim the throne. Outsiders must conquer the capital. Attend court (from age 14) to earn favour, petition for higher titles, tax your fief and issue decrees. Every rank draws on the dynasty's Dragon Qi (龙气), lending a single bonus to cultivation speed and breakthroughs; imperial blood and a high mandate deepen it."],
  clan: ["Ancestral Clan 世家", "Your generational noble house. Upgrade your Ancestral Hall, store heirlooms in the Clan Vault, mentor Clan Prodigies, forge Marriage Alliances, and pass your dynasty down to your heirs."],
  concord: [D.DYNASTIC_TRAIT.name, "Imperial Blood carries this trait. One carrier reduces the inherited penalty risk for family unions by 80%. The effect applies once."],
  bloodline: ["Ancestral Bloodline 血脉", "Dormant ancient lineage awakened in Cultivate → Ascend & Legacy and tempered with Star-Cores or Beast Cores. Grants passive cultivation & attack bonuses plus a once-per-battle Bloodline Burst."],
  grotto: ["Pocket Grotto 洞天", "A folded inner cave-heaven inside your Cave Abode that dilates time for seclusion, accelerates spirit gardens, nurtures beasts, and suppresses foes in battle."],
  avatar: ["Soul Avatar 身外化身", "An external incarnation forged from Golden Core (Realm 4+) with spirit stones and a Star-Core or Nether-Essence. Post it to Co-Cultivate, Tend Furnace & Fields, Scout, or Fight at Your Side."],
  weaponIntent: ["Weapon Intent 剑意", "Pure martial edge honed through technique drills, sparring, and combat victories — adds armor pierce, critical rate, and execution power."],
  insects: ["Spirit-Insect Swarm 灵虫", "Rare cultivated Gu swarms kept in your Abode. Jade-Cloud Bees enrich alchemy & gardens, Void-Moths aid relic appraisal, and your active swarm unleashes a once-per-battle Swarm Strike."],
  haze: ["Heart-Demon Haze 心魔", "Spiritual corruption from broken Heavenly Vows or Forbidden Taboo Arts. Purge it through Still the Heart, Ancient Pills, or the Heart-Demon Crucible."],
  abyss: ["Abyssal Chasm 幽冥深渊", "A 9-floor subterranean expedition beneath the mortal world yielding Nether-Essence, Spirit Stones, and lost Ancient Pill Formulas."],
  destinies: ["Innate Destinies 先天气运", "2–3 fated boons (or double-edged Karmic destinies) rolled at birth — shaping cultivation, combat, crafting, clans, beasts, markets, and mini-games across your entire life. Heritable destinies can pass to your children."],
  natalStar: ["Natal Constellation 生辰星宿", "The celestial constellation stamped on your soul at birth. Every 8 years when the turning heavens return to your Natal Star, Natal Star Resonance surges your cultivation, breakthroughs, Dao insight, crafting, and combat."],
  omen: ["Birth Omen 异象命印", "The prodigy or portent witnessed on the night of your birth. Beyond its initial nudge, every omen leaves a lasting lifelong imprint on your fate."],
  birthGrade: ["Fate Grade 命品", "An overall reading of your soul's birth gifts — Mortal, Earth-Blessed, Heaven-Chosen, Immortal Sovereign, or Chaos-Defying — shaped by root, physique, destinies, omen, and Birth Resonances."],
  birthSynergy: ["Birth Resonance 天生共鸣", "Rare cross-trait harmonies unlocked when your Spiritual Root, Physique, Background, Omen, Natal Star, and Destinies align into an extraordinary archetype."],
};
// `codexId` points the tip's Codex link at a specific entry (your own root,
// physique, star…) instead of the general guide for the glossary term.
function showTip(key, codexId = null) {
  const g = GLOSSARY[key]; if (!g) return;
  let t = $("tip");
  // On <body>, not inside #app: #app is its own stacking context (z-index 1), which
  // buried the tip — and its Codex link — beneath any open overlay such as the sheet.
  if (!t) { t = el("div"); t.id = "tip"; document.body.appendChild(t); }
  const dismiss = () => { t.classList.remove("show"); t.inert = true; };
  t.onclick = dismiss;
  t.innerHTML = `<b>${escapeHtml(g[0])}</b><br>${escapeHtml(g[1])}<div class="tip-x">tap to dismiss</div>`;
  const specific = codexId ? getCodexEntry(codexId) : null;
  const id = specific ? specific.id : codexIdForGlossary(key);
  if (id) {
    const link = el("button", "codex-link", specific ? `Open ${escapeHtml(specific.title)} in Codex →` : "Open in Codex →");
    link.type = "button";
    link.onclick = e => {
      e.stopPropagation();
      dismiss();
      const fromSheet = !$("overlay").classList.contains("hidden") && $("overlay-title").textContent === "Character Sheet";
      openCodex(id, fromSheet ? openSheet : null);
    };
    t.insertBefore(link, t.lastElementChild);
  }
  t.inert = false;
  t.classList.add("show");
  clearTimeout(state.tipTimer);
  state.tipTimer = setTimeout(dismiss, 7000);
}

const regionMult = c => (D.REGION_BY_KEY[c.region || "azuredomain"] || [, , , 1])[3] || 1;
// Combat danger combines where you are (region) with when you live (world era).
const eraDanger = c => D.eraAt(c.era)[5];
const worldDanger = c => regionMult(c) * eraDanger(c);
// A combatant: a qi cultivator, or a body cultivator who has tempered past mortal.
const isCultivator = c => c.awakened && (c.root.key !== "none" || (c.bodyRealm || 0) >= 1);
// Strong enough for bosses / secret realms: Foundation+ in qi, or Steel Bone+ in body.
const isStrong = c => c.realm >= 2 || (c.bodyRealm || 0) >= 3;
function applyFavor(c) {
  const f = meta.favor();
  if (f > 0) {
    c.comprehension = Math.min(160, c.comprehension + Math.min(15, f));
    c.luck = Math.min(160, c.luck + Math.min(10, Math.floor(f / 2)));
  }
  // Each past Ascension echoes down the ages, gifting future souls greater talent.
  const asc = meta.stat("ascensions");
  if (asc > 0) {
    c.comprehension = Math.min(160, c.comprehension + Math.min(20, asc * 4));
    c.soul = Math.min(160, c.soul + Math.min(15, asc * 3));
    c.luck = Math.min(160, c.luck + Math.min(15, asc * 3));
  }
  return f;
}
function award(id) { const a = meta.unlock(id); if (a) logMessages([`🏆 Achievement unlocked — ${a[1]}: ${a[2]}`]); }
function checkAchievements() {
  const c = state.c; if (!c) return;
  if (c.realm >= 3) award("foundation");
  if (c.realm >= 4) award("golden");
  if (c.realm >= 5) award("nascent");
  if (c.realm >= 10) award("ascend");
  if (c.reputation >= 180) award("legendary");
  if (c.karma <= -120) award("devil");
  if (c.karma >= 120) award("saint");
  if (c.daos && c.daos.length) award("daoist");
  if (c.daoLevels && Object.values(c.daoLevels).some(l => l >= D.DAO_MAX_TIER)) award("dao_master");
  if (c.beast) award("tamer");
  const spouses = c.relationships.filter(n => E.isCompanion(n) && n.married && n.alive).length;
  if (spouses >= 1) award("companion");
  if (spouses >= 3) award("harem");
  if (c.relationships.filter(n => E.isChildOfPlayer(n) && n.alive).length >= 5) award("dynasty");
  if ((c.generation || 1) > 1) award("bloodline");
  if ((c.bodyRealm || 0) >= 5) { award("bodysaint"); if (c.root?.key === "none" || c.root?.key === D.TRUE_FIVE_ROOT[0]) award("rootless_legend"); }
  if (c.reincarnationCount >= 5) award("eternal");
  if (c.sectKey && c.sectRank >= D.SECT_RANKS.length - 1) award("sectmaster");
  const t = c.titles || [];
  if (t.some(x => x.startsWith("Nemesis Slain"))) award("nemesis");
  if (t.includes("Tournament Champion")) award("champion");
  if (t.includes("Secret Realm Delver")) award("delver");
  if (t.some(x => x.startsWith("Slayer of"))) award("bossslayer");
  const taught = (c.relationships || []).reduce((a, n) => a + ((n.learned && n.learned.length) || 0), 0);
  if (taught >= 5) award("patriarch");
}

const STORAGE_KEY = "nineheavens.save.v3";
const state = { c: null, rng: null, deadHandled: false, overlayClosable: true };

const $ = id => document.getElementById(id);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const escapeHtml = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const clampPct = (a, b) => b <= 0 ? 0 : Math.max(0, Math.min(100, (a / b) * 100));
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* ----------------------------- persistence ------------------------------- */
// Keep ordinary saves synchronous. Once the growing world outgrows localStorage,
// switch to IndexedDB, replacing the old save only after the first write commits.
const LARGE_SAVE = "indexeddb:v1";
let saveDb, largeWorld = false, saveGeneration = 0;
async function storedWorld(action, data) {
  saveDb ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("nineheavens", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("sagas");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch(error => { saveDb = null; throw error; });
  const db = await saveDb;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("sagas", action === "get" ? "readonly" : "readwrite");
    const store = tx.objectStore("sagas");
    const request = action === "put" ? store.put(data, STORAGE_KEY) : store[action](STORAGE_KEY);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
async function save() {
  const generation = saveGeneration;
  try {
    const data = JSON.stringify({ c: state.c, s: state.rng.s, deeds: state.deeds });
    if (!largeWorld) {
      try { localStorage.setItem(STORAGE_KEY, data); return; }
      catch (error) {
        if (error.name !== "QuotaExceededError") throw error;
        largeWorld = true;
      }
    }
    await storedWorld("put", data);
    if (generation === saveGeneration) localStorage.setItem(STORAGE_KEY, LARGE_SAVE);
  } catch {
    if (generation === saveGeneration) toast(["Your latest progress could not be saved. Check browser storage."]);
  }
}
async function loadSave() {
  try {
    let data = localStorage.getItem(STORAGE_KEY);
    largeWorld = data === LARGE_SAVE;
    if (largeWorld) {
      data = await storedWorld("get");
      if (!data) throw new Error("Missing world");
    }
    return data ? JSON.parse(data) : null;
  } catch {
    toast(["Your saved world could not be loaded. Check browser storage before starting a new life."]);
    return null;
  }
}
function clearSave() {
  saveGeneration++;
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  if (largeWorld) storedWorld("delete").catch(() => toast(["Could not clear the previous world from browser storage."]));
  largeWorld = false;
}

/* ------------------------------ log feed --------------------------------- */
function classify(text) {
  const t = text.trim(), cl = [];
  if (text.startsWith("  ") || text.startsWith("   ")) cl.push("sub");
  if (t.includes("☠") || t.startsWith("✗")) cl.push("bad");
  else if (t.includes("BREAKTHROUGH") || t.startsWith("☯") || t.includes("✦") || t.startsWith("⮝")) cl.push("epic");
  else if (t.startsWith("⚡") || t.startsWith("Wave") || t.includes("Wave ")) cl.push("trib");
  else if (t.startsWith("👁")) cl.push("demon");
  return cl.join(" ");
}
// Append a turn and keep the feed bounded: a long life would otherwise accrete
// thousands of nodes under the blurred header and get janky on real phones.
const LOG_MAX_TURNS = 250;
function appendTurn(t) {
  const log = $("log"); if (!log) return;
  log.appendChild(t);
  while (log.children.length > LOG_MAX_TURNS) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
function logMessages(msgs) {
  if (!msgs) return;
  if (typeof msgs === "string") msgs = [msgs];
  else if (!Array.isArray(msgs) && Array.isArray(msgs.messages)) msgs = msgs.messages;
  if (!Array.isArray(msgs) || !msgs.length) return;
  const turn = el("div", "turn");
  for (const m of msgs) {
    if (m === "") turn.appendChild(el("div", "line spacer"));
    else turn.appendChild(el("div", "line " + classify(m), escapeHtml(m)));
  }
  appendTurn(turn);
}
function logBanner(html) { const t = el("div", "turn"); t.appendChild(el("div", "banner", html)); appendTurn(t); }
function logYear(age) { const t = el("div", "turn"); t.appendChild(el("div", "year-tag", `❖ Age ${age}`)); appendTurn(t); }
// A bundled ink-wash "scene" for life's turning points — birth, tribulation,
// ascension, death — shown full-bleed in the feed and on the milestone card.
function sceneEl(name, caption) {
  const fig = el("div", "scene");
  fig.innerHTML = `<img src="assets/scenes/${name}.jpg" alt="" decoding="async">`
    + `<span class="scene-frame" aria-hidden="true"></span><span class="chop" aria-hidden="true"></span>`
    + (caption ? `<div class="scene-cap">${escapeHtml(caption)}</div>` : "");
  return fig;
}
function logScene(name, caption) { const t = el("div", "turn"); t.appendChild(sceneEl(name, caption)); appendTurn(t); }
function sceneCard(name) { const e = sceneEl(name); e.classList.add("scene-card"); return e; }
function logEventSplash(ev) {
  const t = el("div", "turn splash-turn");
  if (ev.sagaName) t.appendChild(el("div", "ev-saga", escapeHtml(ev.sagaName)));
  t.insertAdjacentHTML("beforeend", eventSplashHtml(ev, "", "event-log-splash"));
  appendTurn(t);
}
function applySplashBtn(btn, splashId) {
  if (!splashId) return btn;
  btn.classList.add("mbtn-splash");
  btn.innerHTML = `${deedSplashBgHtml(splashId)}<span class="mbtn-body">${btn.innerHTML}</span>`;
  return btn;
}
function applySplashRow(row, splashId) {
  if (!splashId) return row;
  row.classList.add("listrow-splash");
  row.insertAdjacentHTML("afterbegin", deedSplashBgHtml(splashId, "row-splash-bg"));
  return row;
}

/* ---------------------- automatic stat-change readout -------------------- *
 * Rather than instrument every place a stat is touched, we snapshot the
 * meaningful stats and, on each profile render (which follows every action and
 * every aged-up year), log exactly what changed and by how much. Object
 * identity baselines silently whenever a new life begins, so no spurious lines. */
const TRACKED_STATS = [
  ["comprehension", "Comprehension"], ["constitution", "Constitution"], ["soul", "Soul Sense"],
  ["luck", "Fortune"], ["charm", "Charm"], ["alchemySkill", "Alchemy"],
  ["reputation", "Fame"], ["karma", "Karma"], ["daoHeart", "Dao Heart"],
  ["spiritStones", "Spirit Stones"], ["herbs", "Spirit Herbs"], ["contribution", "Contribution"],
];
function snapStats(c) { const s = {}; for (const [k] of TRACKED_STATS) s[k] = Math.round(c[k] || 0); return s; }
function reportStatChanges(c) {
  if (!c) return;
  if (state.prevStatsOwner !== c) { state.prevStats = snapStats(c); state.prevStatsOwner = c; return; }
  const prev = state.prevStats, now = snapStats(c);
  const lines = [];
  for (const [k, label] of TRACKED_STATS) {
    const d = (now[k] || 0) - (prev[k] || 0);
    if (!d) continue;
    const up = d > 0;
    lines.push(`${up ? "▲" : "▼"} ${label} ${up ? "+" : ""}${d} (now ${now[k]})`);
  }
  state.prevStats = now;
  if (lines.length) {
    const t = el("div", "turn stat-turn");
    for (const ln of lines) t.appendChild(el("div", "line stat " + (ln[0] === "▲" ? "up" : "down"), escapeHtml(ln)));
    appendTurn(t);
  }
}

/* ------------------------------ profile ---------------------------------- */
function vbar(label, val, max, cls, valText, tip) {
  return `<div class="vbar${tip ? " tappable" : ""}"${tip ? ` data-tip="${tip}"` : ""}><div class="vb-label"><span>${label}</span><span>${valText != null ? valText : Math.floor(val)}</span></div>
    <div class="vb-track"><div class="vb-fill ${cls}" style="width:${clampPct(val, max)}%"></div></div></div>`;
}
/* The interface's accent colour follows the soul's nature: jade-gold for the
 * righteous, amethyst then cinnabar as karma turns toward the demonic dao. */
const KARMA_THEMES = ["k-saint", "k-virtuous", "k-neutral", "k-tainted", "k-demonic"];
function karmaTheme(k) {
  if (k >= 70) return "k-saint";
  if (k >= 25) return "k-virtuous";
  if (k <= -70) return "k-demonic";
  if (k <= -25) return "k-tainted";
  return "k-neutral";
}
function applyKarmaTheme(c) {
  const cls = karmaTheme(c ? c.karma || 0 : 0);
  const b = document.body;
  for (const t of KARMA_THEMES) b.classList.toggle(t, t === cls);
}

// The standing shown beside your realm: a sect rank, or — for those outside any
// sect — the dynasty, the Imperial Service or a great clan before "Rogue Cultivator".
function affiliationLabel(c) {
  if (c.sectKey) return E.rankName(c).split(" (")[0];
  if (c.ownSect) return `Founder · ${c.ownSect.name}`;
  const nob = c.nobility;
  const dynasty = () => (c.world && E.imperialDynastyName(c)) || "the Dynasty";
  if (nob && (nob.rank >= 1 || nob.imperialBlood)) return `${nob.rank >= 1 ? E.nobilityRankName(c) : "Imperial Scion"} · ${dynasty()}`;
  if (nob?.courtService) return `Imperial Retainer · ${dynasty()}`;
  if ((c.clan?.hallTier || 0) >= 2) return `${E.clanStanding(c).name} · ${c.clan.name}`;
  return "Rogue Cultivator";
}
// Compact cross-system status chips for the HUD (only when relevant): the active
// Cultivation Method (or an amber "No Method" alert), Peerage / Imperial Blood and
// Clan Rank. Each opens its own hub.
function profileSystemChips(c) {
  const out = [];
  if (c.awakened && c.root && c.root.key !== "none") {
    const gate = E.canCultivateQi(c);
    if (gate.ok) out.push({ key: "method", label: "功法", val: escapeHtml(gate.method.name.split(" ").slice(0, 2).join(" ")), cls: "hud-chip hud-method", open: () => openCultivationMethods() });
    else out.push({ key: "method", label: "⚠ No Method", val: "功法", cls: "warn hud-chip hud-method", open: () => openCultivationMethods() });
  }
  const nob = c.nobility;
  if (nob && (nob.rank >= 1 || nob.imperialBlood || nob.courtService)) {
    const row = D.NOBILITY_RANKS[nob.rank] || D.NOBILITY_RANKS[0];
    out.push({ key: "peerage", label: nob.imperialBlood ? "🐉" : nob.rank >= 1 ? "爵" : "供", val: escapeHtml(nob.rank >= 1 ? E.resolveTitle(c, c) || row.name : nob.imperialBlood ? "Imperial Blood" : "Retainer"), cls: "hud-chip hud-peerage", open: () => openNobilityCourt(nob.rank >= 1 || nob.imperialBlood ? "Court" : "Pavilion") });
  }
  if (c.awakened && c.clan) {
    out.push({ key: "clan", label: "族", val: escapeHtml(E.clanStanding(c).name), cls: "hud-chip hud-clan", open: () => openClanHall("Overview") });
  }
  return out;
}
function renderProfile() {
  const c = state.c;
  applyKarmaTheme(c);
  const pfDesc = describeBirthPortrait(c);
  $("pf-avatar").innerHTML = renderDynamicPortrait(pfDesc, c.name, birthAuraClass(pfDesc));
  $("pf-name").textContent = c.name + (c.reincarnationCount ? `  ·  ☯${c.reincarnationCount}` : "");
  // The sub-line shows realm + standing — or, once the world has named you, the
  // grandest moniker you hold (the world's name for you) ahead of your realm.
  const ep = E.activeEpithet(c);
  if (ep) {
    const standing = c.awakened ? E.realmLabel(c) : `Unawakened ${c.sex === "female" ? "girl" : "boy"}`;
    $("pf-sub").innerHTML = `<span class="pf-epithet">「${escapeHtml(ep.text)}」</span> · ${escapeHtml(standing)}`;
  } else {
    const sub = !c.awakened
      ? `Unawakened ${c.sex === "female" ? "girl" : "boy"} · ${c.backgroundName.split(" (")[0]}`
      : `${E.realmLabel(c)} · ${affiliationLabel(c)}`;
    $("pf-sub").textContent = sub;
  }

  const qiOpen = c.awakened && c.root.key !== "none";
  const qiGoal = qiOpen ? E.qiToNext(c) : 1;
  const qiFlowing = qiOpen && E.canCultivateQi(c).ok;
  const bars = [vbar("Qi", qiOpen ? c.qi : 0, qiGoal, "qi",
    qiOpen ? (qiFlowing ? `${Math.floor(clampPct(c.qi, qiGoal))}%` : "No Method") : c.awakened ? "Rootless" : "Locked", qiFlowing || !qiOpen ? "cultivation" : "cultivationMethod")];
  bars.push(vbar("Health", c.health, 100, "health", null, "health"));
  bars.push(vbar("Happiness", c.happiness, 100, "happy", null, "happiness"));
  $("pf-bars").innerHTML = bars.join("");

  // The innate-attribute banner: each number read as a tier relative to a
  // mortal, with a custom glyph and a colour that tracks how rare it is.
  const attrs = $("pf-attrs");
  if (attrs) {
    attrs.innerHTML = "";
    const ATTR_ROW = [
      ["comprehension", "comprehension", "comprehension"],
      ["constitution", "constitution", "constitution"],
      ["soul", "soul", "soul"],
      ["luck", "fortune", "fortune"],
      ["charm", "charm", "charm"],
    ];
    for (const [field, ico, tip] of ATTR_ROW) {
      const val = c[field];
      const t = D.attrTier(field, val, c.age);
      const tile = el("button", "attr-tile " + D.attrTierClass(t.idx));
      tile.innerHTML = `${icon(ico, { size: 15 })}<span class="at-name">${{ comprehension: "Insight", constitution: "Body", soul: "Soul", fortune: "Fortune", charm: "Charm" }[tip]}</span><span class="at-num">${val}</span>`;
      tile.title = t.name;
      tile.setAttribute("aria-label", `${GLOSSARY[tip][0]}, ${val}, ${t.name}`);
      tile.onclick = () => showTip(tip);
      attrs.appendChild(tile);
    }
  }

  const chips = $("pf-chips"); chips.innerHTML = "";
  const add = (label, val, cls, tip) => {
    const ch = el("button", "chip tappable" + (cls ? " " + cls : ""), `${label} <b>${val}</b>`);
    ch.onclick = typeof tip === "function" ? tip : () => showTip(tip);
    chips.appendChild(ch);
  };
  add("Age", `${c.age}/${c.maxAge}`, "", "age");
  add("Deeds", ["cult", "act", "social"].map(cat =>
    `<span class="dg">${DEED_ICON[cat]}${deedsLeft(cat)}</span>`).join(""), "deeds-chip", "deeds");
  const scheduled = Object.values(L.yearlySchedule(c)).flat().filter(Boolean).length;
  add("Yearly Schedule", scheduled ? (c.yearlySchedulePaused ? "Paused" : scheduled) : "Set up", "", openYearlySchedule);
  if (c.awakened) add("Power", Math.floor(E.power(c)), "", "power");
  add(itemIconHtml("stone", null, "Spirit stones", "chip-art"), c.spiritStones, "", "stones");
  add(itemIconHtml("herb", null, "Spirit herbs", "chip-art"), c.herbs, "", "herbs");
  const loc = W.currentLoc(c);
  if (loc) add(icon(W.typeOf(loc).icon, { size: 13, cls: "chip-ic" }), escapeHtml(loc.name), "", "region");
  if (c.era) add("", D.eraAt(c.era)[1], "", "era");
  if (c.awakened && E.isNatalStarActive(c)) add("✦ Natal Star", D.CONSTELLATION_BY_KEY[c.natalConstellation]?.cn || "Resonance", "good", openSheet);
  if (c.ascended) add("✸", "Ascended Immortal", "good", () => openHeavenlyGate());
  for (const hc of profileSystemChips(c)) add(hc.label, hc.val, hc.cls, hc.open);
  if (c.awakened && E.canBreakthrough(c)) add("⚑ Breakthrough", `${Math.floor(E.breakthroughChance(c) * 100)}%`, "warn", () => openCultivate("Cultivate"));
  if (c.clan?.crisis) add("⚠ Clan Crisis", D.CLAN_CRISIS_BY_KEY[c.clan.crisis.key]?.cn || "Alert", "warn", () => openClanHall("Overview"));
  const liveAsm = E.currentAssembly(c);
  if (liveAsm?.active) add("🏮 Assembly", "OPEN", "good", () => openAnnals("Heavens & Era"));
  const liveSf = E.activeStarfalls(c).length;
  if (liveSf) add("🌠 Starfall", `×${liveSf}`, "good", () => openAnnals("Heavens & Era"));
  const liveCal = E.activeCalamities(c).length;
  if (liveCal) add("☄ Calamity", `×${liveCal}`, "warn", () => openAnnals("Threats & Rumors"));
  const sagas = Ev.activeSagas(c).length;
  if (sagas) add("Sagas", sagas, "good", openSagas);

  const ageTab = $("tabbar").querySelector(".tab-age");
  ageTab.classList.toggle("ready", c.awakened && E.canBreakthrough(c));
  const allSpent = ["cult", "act", "social"].every(cat => deedsLeft(cat) <= 0);
  ageTab.classList.toggle("spent", allSpent && c.alive);
  reportStatChanges(c);
  save();
  checkAchievements();
}

/* ------------------------------ overlays --------------------------------- */
function openOverlay(title, build, closable = true) {
  if (state.mgCleanup) { state.mgCleanup(); state.mgCleanup = null; }
  $("overlay-title").textContent = title;
  const body = $("overlay-body"); body.innerHTML = "";
  $("overlay-close").style.display = closable ? "" : "none";
  state.overlayClosable = closable;
  state.overlayBack = null; $("overlay-back").classList.add("hidden");
  build(body);
  $("overlay").classList.remove("hidden");
  armHistory();
}
function closeOverlay() {
  if (state.mgCleanup) { state.mgCleanup(); state.mgCleanup = null; }
  state.forgeMini = null;
  state.talMini = null;
  state.arrMini = null;
  state.starMini = null;
  state.appMini = null;
  state.flameMini = null;
  state.clanMini = null;
  state.fateRoll = null;
  if (state.brew?.ancientFormulaKey && state.brew.round === 1) state.brew = null;
  $("overlay").classList.add("hidden"); state.overlayBack = null;
}
/* Keep one history entry armed while the game runs, so the system back button
 * (Android / browser gesture) steps up a screen or closes the sheet instead of
 * exiting the game mid-life. */
function armHistory() { if (!history.state || !history.state.nh) { try { history.pushState({ nh: 1 }, ""); } catch (e) {} } }
window.addEventListener("popstate", () => {
  if ($("overlay").classList.contains("hidden")) return;   // nothing open — let back leave
  if (state.overlayBack) state.overlayBack();
  else if (state.overlayClosable) closeOverlay();
  armHistory();                                            // consume it and re-arm
});

/* ----------------------- time model: deeds per year ---------------------- *
 * Only Age Up advances the year. Other actions are instantaneous but limited
 * to a few "deeds" per year so you can't do everything at once. Deeds are split
 * into three separate budgets — Cultivation, Pursuit and Social — so a year
 * of training doesn't crowd out adventuring or tending your relationships. */
const DEEDS_PER_CAT = L.DEEDS_PER_CATEGORY;
const DEED_LABEL = { cult: "Cultivation", act: "Pursuit", social: "Social" };
const DEED_ICON = {
  cult: icon("deedCult", { size: 13, cls: "chip-ic" }),
  act: icon("deedAct", { size: 13, cls: "chip-ic" }),
  social: icon("deedSocial", { size: 13, cls: "chip-ic" }),
};
/* A tiny tag naming which deed budget an action will spend — shown beneath
 * every deed-costing button so the cost is never a surprise. Colour-matched
 * to the in-sheet deed meter. */
const DEED_TAG_ICON = {
  cult: icon("deedCult", { size: 11, cls: "dt-ic" }),
  act: icon("deedAct", { size: 11, cls: "dt-ic" }),
  social: icon("deedSocial", { size: 11, cls: "dt-ic" }),
};
const deedTag = cat => `<span class="deed-tag dt-${cat}">${DEED_TAG_ICON[cat]}${DEED_LABEL[cat]} deed</span>`;
const defaultDeeds = () => ({ cult: DEEDS_PER_CAT, act: DEEDS_PER_CAT, social: DEEDS_PER_CAT });
// Coerce a persisted/restored deed tally back into [0, DEEDS_PER_CAT], defaulting a missing one to full.
const clampDeed = n => (typeof n === "number" && isFinite(n)) ? Math.max(0, Math.min(DEEDS_PER_CAT, Math.floor(n))) : DEEDS_PER_CAT;
const deedsLeft = cat => (state.deeds && state.deeds[cat] != null) ? state.deeds[cat] : DEEDS_PER_CAT;

/* Minimum ages for certain endeavours live in the shared data layer (the single
 * source of truth, also enforced model-side) so the UI greys a button out at
 * exactly the age the action itself would refuse. */
const AGE_MIN = D.AGE_MIN;
// True if old enough; otherwise emits a note and returns false.
function ageAllows(key) {
  const min = AGE_MIN[key] || 0;
  if (state.c.age >= min) return true;
  closeOverlay();
  logMessages([`You are too young for that yet — you must be at least ${min}.`]);
  renderProfile();
  return false;
}

function useAction(cat = "act") {
  if (!state.c || !state.c.alive) return false;
  if (!state.deeds) state.deeds = defaultDeeds();
  if (deedsLeft(cat) <= 0) {
    // Stay where you are — just say why nothing happened.
    const msg = `You have used all your ${DEED_LABEL[cat]} deeds this year — Age Up passes a year and refreshes them.`;
    logMessages([`· ${msg} ·`]); toast(msg);
    renderProfile();
    return false;
  }
  state.deeds[cat] = deedsLeft(cat) - 1;
  return true;
}
// Spend several deeds of a kind at once (a long journey eats more of the year).
function spendDeeds(cat, n) {
  if (!state.deeds) state.deeds = defaultDeeds();
  state.deeds[cat] = Math.max(0, deedsLeft(cat) - n);
}
// Run an effect without letting it advance the year (undo any internal aging).
function preserveAge(fn) {
  const c = state.c, a = c.age, wasAlive = c.alive;
  const r = fn();
  if (c.age !== a) c.age = a;
  if (wasAlive && !c.alive && /old age|lifespan/.test(c.causeOfDeath || "")) { c.alive = true; c.causeOfDeath = ""; }
  return r;
}
/* A transient toast floating above the sheet: the outcome of an action taken
 * in place, so repeatable deeds don't slam the sheet shut. The full narration
 * always lands in the life log behind it too. */
function toast(msgs) {
  const raw = typeof msgs === "string" ? [msgs] : Array.isArray(msgs) ? msgs : (msgs && Array.isArray(msgs.messages) ? msgs.messages : []);
  const lines = raw.filter(m => m && String(m).trim());
  if (!lines.length) return;
  let t = $("toast");
  if (!t) { t = el("div"); t.id = "toast"; document.body.appendChild(t); t.addEventListener("click", () => t.classList.remove("show")); }
  // Inside a sheet, dock beneath its header so the action buttons at the
  // bottom stay visible and tappable; float above the tab bar otherwise.
  const sheetOpen = !$("overlay").classList.contains("hidden");
  const host = sheetOpen ? $("overlay-card") : document.body;
  if (t.parentNode !== host) host.appendChild(t);
  t.classList.toggle("in-sheet", sheetOpen);
  t.innerHTML = lines.slice(0, 2).map(m => `<div>${escapeHtml(m)}</div>`).join("")
    + (lines.length > 2 ? `<div class="toast-more">…and more — see your life log</div>` : "");
  t.classList.add("show");
  clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => t.classList.remove("show"), 4200);
}
/* A compact in-sheet readout of the year's remaining deed budgets, so you can
 * pace a year without closing the sheet to check the header. */
function deedMeter(body, cats) {
  const wrap = el("div", "deed-meter");
  for (const cat of cats) {
    const n = deedsLeft(cat);
    wrap.appendChild(el("span", `dm-cat dm-${cat}` + (n <= 0 ? " out" : ""),
      `${DEED_ICON[cat]} ${DEED_LABEL[cat]} <b>${"●".repeat(n)}${"○".repeat(Math.max(0, DEEDS_PER_CAT - n))}</b>`));
  }
  body.appendChild(wrap);
}
/* a deed: costs one of the year's actions; never ages you.
 * opts.stay — a re-render fn for the current sheet: the action resolves in
 * place (outcome as a toast + the log) instead of closing the sheet, so
 * repeat actions cost one tap instead of three. */
function runTimed(fn, cat = "act", opts = {}) {
  const stay = opts.stay;
  if (!state.c || !state.c.alive) return;
  if (!state.deeds) state.deeds = defaultDeeds();
  if (deedsLeft(cat) <= 0) {
    if (stay) { toast(`No ${DEED_LABEL[cat]} deeds left this year — Age Up refreshes them.`); return; }
    useAction(cat);           // emits the standard out-of-deeds note + toast
    return;
  }
  state.deeds[cat] = deedsLeft(cat) - 1;
  const res = preserveAge(fn);
  const msgs = res && res.length ? res : ["You spend a season in focused effort."];
  logMessages(msgs);
  renderProfile();
  if (!state.c.alive) { closeOverlay(); checkDeath(); return; }
  if (stay) { stay(); toast(msgs); } else closeOverlay();
}
/* a free, instantaneous action (decisions, admin, social) — no deed, no year.
 * opts.stay keeps the current sheet open, as in runTimed. */
function runFree(fn, opts = {}) {
  if (!state.c.alive) return;
  const msgs = preserveAge(fn);
  if (msgs && msgs.length) logMessages(msgs);
  renderProfile();
  if (!state.c.alive) { closeOverlay(); checkDeath(); return; }
  if (opts.stay) { opts.stay(); toast(msgs); } else closeOverlay();
}
// Run an action that mutates state but keeps the current overlay open
// (e.g. equipping a treasure): feedback lands in the log and as a toast.
function runQuiet(fn) { const msgs = preserveAge(fn); if (msgs && msgs.length) { logMessages(msgs); toast(msgs); } }

/* ------------------------------- age up ---------------------------------- */
function openYearlySchedule() {
  const c = state.c;
  openOverlay("Yearly Schedule", body => {
    const schedule = L.yearlySchedule(c);
    body.appendChild(el("p", "note", "Age Up runs your tasks from top to bottom using this year's remaining deeds, then advances the year. Tasks you can't perform are skipped."));
    deedMeter(body, Object.keys(L.YEARLY_TASKS));
    const pause = el("label", "schedule-pause");
    const checkbox = el("input");
    checkbox.type = "checkbox";
    checkbox.checked = !!c.yearlySchedulePaused;
    checkbox.onchange = () => {
      c.yearlySchedulePaused = checkbox.checked;
      renderProfile();
    };
    pause.append(checkbox, "Pause schedule");
    body.appendChild(pause);
    for (const [category, tasks] of Object.entries(L.YEARLY_TASKS)) {
      const group = el("fieldset", "schedule-group");
      group.appendChild(el("legend", "section-h", DEED_LABEL[category]));
      schedule[category].forEach((id, i) => {
        const select = el("select", "cr-select");
        select.setAttribute("aria-label", `${DEED_LABEL[category]} task ${i + 1}`);
        select.append(new Option(`Task ${i + 1} · Unassigned`, ""));
        for (const [key, task] of Object.entries(tasks)) select.append(new Option(task.name, key));
        select.value = id;
        select.onchange = () => {
          schedule[category][i] = select.value;
          c.yearlySchedule = schedule;
          renderProfile();
        };
        group.appendChild(select);
      });
      body.appendChild(group);
    }
  });
}

function doAgeUp() {
  if (!state.c.alive) { startOrDeath(); return; }
  closeOverlay();
  if (!state.deeds) state.deeds = defaultDeeds();
  const tasks = L.runYearlySchedule(state.c, state.rng, state.deeds);
  if (tasks.length) logMessages(["Yearly Schedule", ...tasks]);
  if (!state.c.alive) { processQueue([]); return; }
  const { events } = L.ageUp(state.c, state.rng);
  state.deeds = defaultDeeds();   // a fresh year, fresh deeds
  logYear(state.c.age);
  if (!events.length) logMessages([idleFlavor()]);
  processQueue(events.slice());
}
function idleFlavor() {
  const c = state.c;
  const opts = c.awakened
    ? ["A quiet year of cultivation passes; your qi deepens by degrees.",
       "You drill, you breathe, you meditate. The seasons turn.",
       "Nothing of note — just the long, patient work of the dao."]
    : ["A year of childhood passes — chores, games, and growing.",
       c.backgroundKey === "beggar" ? "You roam the lanes and dream of immortals." : "You dream of immortals as the seasons turn.",
       "Another year older; the world stays small and close."];
  return opts[Math.floor(state.rng.random() * opts.length)];
}
function processQueue(q) {
  if (!state.c.alive || !q.length) { renderProfile(); save(); checkDeath(); return; }
  const ev = q.shift();
  if (ev.choices) showEventModal(ev, q);
  else {
    if (ev.sagaName || ev.milestone || (ev.id && EVENT_SPLASH_MAP[ev.id])) logEventSplash(ev);
    logMessages(ev.text);
    processQueue(q);
  }
}
// Renders an event card or any follow-on dialogue node. A choice's fn() returns
// either terminal narration (string[]) or another node to continue the exchange,
// so a single event can unfold into a multi-step conversation with NPC speakers.
function showEventModal(ev, q) {
  openOverlay(ev.dialogue || ev.speaker ? "Dialogue 对话" : "An Event", body => {
    const speaker = ev.speaker && ((state.c.relationships || []).find(n => n.name === ev.speaker)
      || (state.c.world?.npcs || []).find(n => n.name === ev.speaker));
    const portraitHtmlStr = !ev.speaker
      ? portraitForPlayer(state.c)
      : portraitForNpc(speaker || {
          name: ev.speaker,
          sex: /mother|sister|madam|lady|maiden|bride|woman/i.test(ev.speaker) ? "female" : undefined,
        });
    const card = el("div", "event-card ev-has-splash" + (ev.speaker ? " ev-dialogue" : ""));
    if (ev.sagaName) card.appendChild(el("div", "ev-saga", escapeHtml(ev.sagaName)));
    card.insertAdjacentHTML("beforeend", eventSplashHtml(ev, "", "ev-splash"));
    card.appendChild(el("div", "ev-emblem", portraitHtmlStr));
    if (ev.speaker) card.appendChild(el("div", "ev-speaker", escapeHtml(ev.speaker)));
    card.appendChild(el("div", "ev-text" + (ev.speaker ? " ev-quote" : ""), escapeHtml(ev.text)));
    card.appendChild(el("span", "chop"));
    body.appendChild(card);
    for (const ch of ev.choices) {
      const b = el("button", "mbtn full"); b.innerHTML = escapeHtml(ch.label);
      for (const { label, stats, chance } of ch.odds || []) {
        const percent = chance > 0 && chance < 0.001 ? "<0.1%"
          : chance < 1 && chance > 0.999 ? ">99.9%"
          : new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format(chance);
        b.appendChild(el("small", "ev-odds", escapeHtml(`${percent} · ${label} · ${stats || "Fixed odds"}`)));
      }
      if (ch.oddsNote) b.appendChild(el("small", "ev-odds", escapeHtml(ch.oddsNote)));
      else if (ch.odds && !ch.odds.length) b.appendChild(el("small", "ev-odds", "No stat roll"));
      b.onclick = () => {
        const res = ch.fn();
        if (state.c.statePreceptor) E.ensureNobility(state.c);
        closeOverlay();
        if (res && res.choices) { res.id = res.id || ev.id; showEventModal(res, q); }  // the conversation continues
        else { logMessages(res); processQueue(q); }          // terminal — narrate and move on
      };
      body.appendChild(b);
    }
  }, false);
}
function segments(parent, label, options, active, select) {
  const group = el("div", "seg game-seg");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);
  group.dataset.count = String(options.length);   // lets wide bars (e.g. the 6-tab Imperial Court) reflow on mobile
  for (const option of options) {
    const button = el("button", option === active ? "on" : "", option);
    button.setAttribute("aria-pressed", String(option === active));
    button.onclick = () => select(option);
    group.appendChild(button);
  }
  parent.appendChild(group);
}

function menuSection(parent, title) {
  const wrap = el("section", "menu-section");
  wrap.appendChild(el("h3", "section-h", title));
  parent.appendChild(wrap);
  return wrap;
}

/* ---------------- cultivation methods / breathing styles (功法·吐纳法) ---------------- */
function methodGradeHtml(comp, mult = null) {
  return `<span class="cm-grade cm-${comp.grade}">${escapeHtml(comp.label)} ${escapeHtml(comp.cn)} · ×${(mult ?? comp.mult).toFixed(2)}</span>`;
}
function methodTierHtml(m) {
  const t = D.METHOD_TIERS[m.tier] || D.METHOD_TIERS[1];
  return `<span class="cm-tier cm-tier-${m.tier}">${escapeHtml(t.name)} ${escapeHtml(t.cn)}</span>`;
}
const methodAffinityText = m => m.affinities.includes("Any") ? "Universal (any root)" : m.affinities.includes("Balanced") ? "Five-Element (balanced)" : `${m.affinities.join(" / ")}${m.strict ? " · strict" : ""}`;
// Where a methodless cultivator can find a breathing method.
const METHOD_PATHS = [
  "Join a sect — every sect hands new disciples its entry breathing style; its Scripture Pavilion sells higher methods for contribution.",
  "Buy a manual at a town Market (Mortal & Profound tiers; Earth tier in rich cities) — or bid for one at a Treasure Auction.",
  "Ask your Master — a master never leaves a rooted disciple without a method.",
  "Claim your clan's ancestral method in the Clan Hall.",
  "Plunder ancient ruins and Secret Realms, where lost scriptures (Profound → Immortal) still lie sealed.",
];
// Weapon-gated arts: the family badge on a weapon, and a "Needs X" / "X equipped"
// badge on any technique that demands a particular weapon in hand.
function weaponFamilyOf(c, key) {
  const meta = key ? E.artifactMeta(c, key) : null;
  return meta && meta[2] === "weapon" ? D.weaponTypeOf(key, meta) : null;
}
function weaponFamilyBadge(c, key) {
  const t = weaponFamilyOf(c, key);
  const wt = t && D.WEAPON_TYPES[t];
  return wt ? `<span class="wpn-badge wpn-${t}" title="Weapon family">⚔ ${escapeHtml(wt.name)} ${escapeHtml(wt.cn)}</span>` : "";
}
function techWeaponReqOf(techKey, skill = null) {
  return (skill && C.skillWeaponReq(skill)) || D.techWeaponReq(techKey) || null;
}
function techWeaponBadge(c, techKey, skill = null) {
  const req = techWeaponReqOf(techKey, skill);
  const wt = req && D.WEAPON_TYPES[req];
  if (!wt) return "";
  const have = E.equippedWeaponType(c) === req;
  return `<span class="wpn-badge ${have ? "wpn-ok" : "wpn-need"}">${have ? `✓ ${escapeHtml(wt.name)} equipped` : `Needs ${escapeHtml(wt.name)} ${escapeHtml(wt.cn)}`}</span>`;
}
// The active method's breakthrough modifier, as compact text ("" when none).
function methodBreakText(c) {
  const info = E.methodBreakthroughInfo(c);
  if (!info.method || !info.total && !info.ceiling) return "";
  const pct = v => `${v >= 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}%`;
  const parts = [];
  if (info.tier) parts.push(`${D.METHOD_TIERS[info.method.tier].name} canon ${pct(info.tier)}`);
  if (info.supreme) parts.push(`Supreme ${pct(info.supreme)}`);
  if (info.ceiling) parts.push(`past its ceiling ${pct(info.ceiling)}`);
  return parts.join(", ");
}
function methodHazeText(c) {
  const d = E.methodHazeDelta(c);
  return d < 0 ? `calms Heart-Demon Haze ${d}/yr` : d > 0 ? `feeds Heart-Demon Haze +${d}/yr (negative karma)` : "";
}
function methodCard(parent, c, gate = E.canCultivateQi(c)) {
  const m = E.methodOf(c.activeMethod);
  const card = el("div", "cm-card" + (gate.ok ? "" : " cm-locked"));
  if (m) {
    const comp = E.methodCompatibility(c, m.key);
    const mult = E.cultivationMethodSpeedMult(c);
    const taper = (c.realm || 0) > m.maxRealmHint;
    card.innerHTML = `<div class="cm-head">${icon("scroll", { size: 16 })} <b>${escapeHtml(m.name)}</b> <span class="cm-cn">${escapeHtml(m.cn)}</span> ${methodTierHtml(m)}</div>
      <div class="cm-sub">Affinity: ${escapeHtml(methodAffinityText(m))} · Your root: ${escapeHtml((c.root.elements || []).join("/") || c.root.display)}</div>
      <div class="cm-sub">Compatibility: ${methodGradeHtml(comp)} · Method speed <b>×${mult.toFixed(2)}</b>${taper ? ` <span class="cm-warn">(its ceiling is ${escapeHtml(D.REALMS[m.maxRealmHint][0])} — progress chokes beyond it)</span>` : ""}</div>
      ${gate.ok && (methodBreakText(c) || methodHazeText(c)) ? `<div class="cm-sub cm-break">${methodBreakText(c) ? `Breakthrough: <b class="${E.methodBreakthroughBonus(c) < 0 ? "cm-warn" : "cm-good"}">${escapeHtml(methodBreakText(c))}</b>` : ""}${methodBreakText(c) && methodHazeText(c) ? " · " : ""}${methodHazeText(c) ? `Dao Heart: ${escapeHtml(methodHazeText(c))}` : ""}</div>` : ""}
      <div class="cm-sub cm-perk">${escapeHtml(m.perk)} ${escapeHtml(m.blurb)}</div>`;
  } else {
    card.innerHTML = `<div class="cm-head">${icon("scroll", { size: 16 })} <b>No Cultivation Method</b> <span class="cm-cn">无功法</span></div>`;
  }
  if (!gate.ok) {
    const call = el("div", "cm-callout");
    call.innerHTML = `<b>🔒 Qi cultivation is sealed.</b> ${escapeHtml(gate.reason)}<ul>${METHOD_PATHS.map(p => `<li>${escapeHtml(p)}</li>`).join("")}</ul><i>Body cultivation below needs no method.</i>`;
    card.appendChild(call);
  }
  const b = el("button", "mbtn full");
  b.innerHTML = `Cultivation Methods 功法<small>${(c.cultivationMethods || []).length} known · switch your breathing style</small>`;
  applySplashBtn(b, "deed_breathing_art");
  b.onclick = () => openCultivationMethods();
  card.appendChild(b);
  parent.appendChild(card);
}
function openCultivationMethods() {
  const c = state.c;
  openOverlay("Cultivation Methods 功法", body => {
    body.insertAdjacentHTML("beforeend", eventSplashHtml("ev_cultivation_manual", "Cultivation Methods · 功法吐纳", "ev-splash"));
    body.appendChild(el("p", "note", `A breathing method (吐纳法) draws heaven-and-earth qi through your root. Its tier sets its raw speed; how well it suits your <b>${escapeHtml(c.root ? c.root.display : "root")}</b> decides the rest. Switching is free, but only one method circulates at a time.`));
    const owned = E.ownedMethods(c);
    if (!owned.length) body.appendChild(el("p", "note", "You know no breathing methods yet."));
    for (const o of owned.sort((a, b) => b.mult - a.mult)) {
      const m = o.method;
      const can = !o.active && o.compat.usable && o.realmOk;
      const r = el("div", "listrow" + (o.active ? " bound" : can ? "" : " disabled"));
      const why = o.active ? "✦ Circulating" : !o.compat.usable ? o.compat.reason : !o.realmOk ? `Needs ${D.REALMS[m.minRealm][0]}` : "Tap to circulate";
      const origin = o.origin ? (o.origin.kind === "inherited" ? "Inherited canon · " : "Learned art · ") : "";
      r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(m.name)} (${escapeHtml(m.cn)}) ${methodTierHtml(m)}</div><div class="lr-sub">${escapeHtml(origin)}${escapeHtml(methodAffinityText(m))} · ${methodGradeHtml(o.compat, o.mult)} · ${escapeHtml(why)}</div></div>`;
      if (can) r.onclick = () => { const res = E.setActiveMethod(c, m.key); logMessages(res); toast(res); renderProfile(); save(); openCultivationMethods(); };
      body.appendChild(r);
    }
    if (!E.canCultivateQi(c).ok) {
      const call = el("div", "cm-callout");
      call.innerHTML = `<b>Seeking a method?</b><ul>${METHOD_PATHS.map(p => `<li>${escapeHtml(p)}</li>`).join("")}</ul>`;
      body.appendChild(call);
    }
    sheetBack(() => openCultivate("Cultivate"));
  });
}

function openCultivate(tab = "Cultivate") {
  if (typeof tab !== "string") tab = "Cultivate";
  const c = state.c;
  openOverlay("Cultivate", body => {
    if (!c.awakened) { body.appendChild(el("p", "note", `Your spiritual root has not yet awakened. The Awakening Ceremony comes at age ${D.AWAKENING_AGE} — keep aging up.`)); return; }
    const hasRoot = c.root.key !== "none";
    const addBtn = (grid, l, s, h, opt = {}) => { const b = el("button", "mbtn" + (opt.full ? " full" : "") + (opt.primary ? " primary" : "")); b.innerHTML = `${l}<small>${opt.deed ? deedTag(opt.deed) + " · " : ""}${s}</small>`; if (opt.splash) applySplashBtn(b, opt.splash); if (opt.disabled) b.disabled = true; else b.onclick = h; grid.appendChild(b); };
    if (c.ascended) {
      const supp = Math.round(c.heavenlySuppression || 0);
      body.appendChild(el("p", "note", `You are an Ascended Immortal, lingering yet in the mortal world.${supp > 0 ? ` Heavenly Suppression (天道压制): <b>${supp}%</b> — the upper realms press heavier each year.` : ""}`));
      const gateGrid = el("div", "menu-grid");
      addBtn(gateGrid, "Return to the Heavenly Gate", "飞升 · ascend in glory — conclude this saga", () => openHeavenlyGate(), { full: true, primary: true });
      if (!c.spiritWillSealed) {
        addBtn(gateGrid, "Seal Spirit-Will Inheritance 封印道统", "leave a phantom trial & lost arts for future reincarnations", () => runFree(() => E.sealSpiritWill(c, `May my future self walk further than ${c.name} ever dared.`)), { full: true });
      }
      body.appendChild(gateGrid);
    } else if (c.realm >= 6 && !c.spiritWillSealed) {
      const willBtn = el("button", "mbtn full");
      willBtn.innerHTML = `Seal Spirit-Will Inheritance 封印道统<small>free · imprint your Dao &amp; arts into the realm for a future life</small>`;
      willBtn.onclick = () => runFree(() => E.sealSpiritWill(c, `Walk the Dao without regret — ${c.name}.`));
      body.appendChild(willBtn);
    }
    deedMeter(body, ["cult"]);
    if (E.canBreakthrough(c)) {
      const wall = E.checkEnlightenmentWall(c);
      if (c.realm >= 3) {
        const effStance = E.tribulationStanceEffect(c);
        const stWrap = el("div", "w4-stance-box");
        stWrap.appendChild(el("div", "w4-stance-head", `渡劫准备 · Tribulation Stance: <b>${escapeHtml(effStance.name)} (${escapeHtml(effStance.cn)})</b>`));
        const pills = el("div", "w3-pills");
        for (const st of D.TRIBULATION_STANCES) {
          const active = effStance.key === st.key;
          const b = el("button", "pill-btn" + (active ? " active" : ""), `${escapeHtml(st.name)} · ${escapeHtml(st.cn)}`);
          b.title = st.blurb || st.desc || "";
          b.onclick = () => { logMessages(E.setTribulationStance(c, st.key)); renderProfile(); openCultivate(tab); };
          pills.appendChild(b);
        }
        stWrap.appendChild(pills);
        stWrap.appendChild(el("p", "note", escapeHtml(effStance.blurb || effStance.desc || "")));
        body.appendChild(stWrap);
      }
      const cta = el("div", "menu-grid");
      const mbt = methodBreakText(c);
      addBtn(cta, "Attempt Breakthrough", `${Math.floor(E.breakthroughChance(c) * 100)}% chance${c.realm >= 3 ? " · Heavenly Tribulation" : ""}${wall ? " · −20% heart-wall" : ""}${mbt ? ` · 功法 ${mbt}` : ""}`, doBreakthrough, { full: true, primary: true });
      body.appendChild(cta);
      if (wall) {
        body.appendChild(el("div", "w3-callout warn", `<strong>心境瓶颈 · ${escapeHtml(wall.name)} (${escapeHtml(wall.cn)})</strong><p>${escapeHtml(wall.hint)}</p>`));
      }
    }
    segments(body, "Cultivation", ["Cultivate", "Arts & Forge", "Daos", "Ascend & Legacy"], tab, openCultivate);
    if (tab === "Daos") {
      renderDaos(body);
      // ---- Wave 6: Heavenly Vows, Karma Web, Three Corpses & Heart-Demon Crucible ----
      const haze = Math.round(c.heartDemonHaze || 0);
      const activeVows = c.vows || [];
      const brokenVows = c.brokenVows || [];
      const karmaOpen = (c.karmaLinks || []).filter(k => !k.settled);
      collapsibleSection(body, "Heavenly Vows & Heart-Demon Crucible 誓言·心魔", "cult.vows", w => {
        progress(w, `Heart-Demon Haze 心魔浊气${haze >= 60 ? " (focus clouded)" : ""}`, haze, 100, "hp", `${haze}/100`);
        const canCrucible = haze >= 25 || brokenVows.length > 0;
        const cbtn = el("button", "mbtn full" + (canCrucible ? " primary" : ""));
        cbtn.innerHTML = `Enter Heart-Demon Crucible 斩心魔<small>${canCrucible ? "tactical duel vs Inner-Demon Shadow · purges all haze &amp; broken vows" : "requires 25+ Heart-Demon Haze or a broken vow"}</small>`;
        applySplashBtn(cbtn, "ev_heart_demon");
        cbtn.disabled = !canCrucible;
        cbtn.onclick = () => {
          const prep = E.prepareInnerDemonCrucible(c, state.rng);
          logMessages(prep);
          if (!prep.ok) return;
          const foe = C.makeInnerDemonEnemy(c, state.rng);
          startBattle(foe, { title: "Heart-Demon Crucible · 斩心魔", map: "ring", solo: true, nonLethal: true, noSpoils: true }, outcome => {
            if (c.alive && outcome === "win") logMessages(E.resolveInnerDemonVictory(c, state.rng));
            else if (c.alive) { c.innerDemonCrucible = null; logMessages(["Your Inner Demon laughs and recedes into the mist — your haze remains unbroken."]); }
            renderProfile(); save(); if (!c.alive) checkDeath(); else openCultivate("Daos");
          });
        };
        w.appendChild(cbtn);
        if (c.realm >= 6) {
          w.appendChild(el("div", "section-h", "Severing the Three Corpses 斩三尸"));
          for (const cp of D.CORPSE_SEALS) {
            const done = (c.severedCorpses || []).includes(cp.key);
            const can = !done && c.realm >= cp.minRealm;
            const r = el("div", "listrow" + (done ? " bound" : can ? "" : " disabled"));
            r.innerHTML = `<div class="lr-ava tint-gold">${icon("dao", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(cp.name)} (${escapeHtml(cp.cn)})${done ? " · SEVERED" : ""}</div><div class="lr-sub">${D.REALMS[cp.minRealm][0]}+ · ${escapeHtml(cp.blurb)}</div></div>`;
            if (can) r.onclick = () => { logMessages(E.severCorpse(c, cp.key, state.rng)); renderProfile(); save(); openCultivate("Daos"); };
            w.appendChild(r);
          }
        }
        w.appendChild(el("div", "section-h", `Heavenly Dao Vows 天道誓言 (${activeVows.length}/2)`));
        for (const v of activeVows) {
          const key = typeof v === "string" ? v : v.key;
          const spec = D.VOW_BY_KEY[key];
          if (!spec) continue;
          const r = el("div", "listrow bound");
          r.innerHTML = `<div class="lr-ava tint-gold">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">✦ ${escapeHtml(spec.name)} (${escapeHtml(spec.cn)})</div><div class="lr-sub">${escapeHtml(spec.blurb)} · Rule: ${escapeHtml(spec.rule)}</div></div>`;
          w.appendChild(r);
        }
        if (activeVows.length < 2) {
          const taken = new Set([...activeVows, ...brokenVows].map(v => typeof v === "string" ? v : v.key));
          for (const spec of D.HEAVENLY_VOWS) {
            if (taken.has(spec.key)) continue;
            const r = el("div", "listrow");
            r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">Swear: ${escapeHtml(spec.name)} (${escapeHtml(spec.cn)})</div><div class="lr-sub">${escapeHtml(spec.blurb)}</div></div>`;
            r.onclick = () => { logMessages(E.swearHeavenlyVow(c, spec.key)); renderProfile(); save(); openCultivate("Daos"); };
            w.appendChild(r);
          }
        }
        if (karmaOpen.length) {
          w.appendChild(el("div", "section-h", `Karmic Web 因果线 (${karmaOpen.length})`));
          for (const kl of karmaOpen) {
            const r = el("div", "listrow");
            r.innerHTML = `<div class="lr-ava tint-jade">${icon("dao", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${kl.kind === "debt" ? "Repay Debt" : "Claim Boon"} · ${escapeHtml(kl.npcName)}</div><div class="lr-sub">${escapeHtml(kl.reason)} · ${kl.kind === "debt" ? "25 💎" : "+25 💎"} &amp; +Karma</div></div>`;
            r.onclick = () => { logMessages(E.settleKarmaLink(c, kl.id, state.rng)); renderProfile(); save(); openCultivate("Daos"); };
            w.appendChild(r);
          }
        }
      }, { count: haze >= 25 ? `Haze ${haze}` : `${activeVows.length}/2 vows`, startCollapsed: false });
      return;
    }
    if (tab === "Arts & Forge") {
      const sg = el("div", "menu-grid");
      const [ok, reason] = E.canForgeTech(c);
      addBtn(sg, "Forge Your Own Art", ok ? "weave a new technique" : escapeHtml(reason || "Requirements not met"), openForgeTech, { disabled: !ok });
      const learnedCount = (c.techniques?.length || 0) + (c.customTechs?.length || 0);
      const canFuse = c.realm >= 4 && learnedCount >= 2 && (c.customTechs?.length || 0) < E.forgeTechCap(c);
      addBtn(sg, "Fuse Scriptures 功法融合", canFuse ? "blend two arts into a composite Dao" : c.realm < 4 ? "needs Golden Core (Realm 4+)" : learnedCount < 2 ? "learn 2+ arts first" : "self-forged art cap reached", openFuseTech, { disabled: !canFuse });
      body.appendChild(sg);
      renderTechniques(body, () => openCultivate("Arts & Forge"));
      // ---- Wave 7: Weapon Intent & Forbidden Taboo Arts (剑意·禁忌秘术) ----
      const wi = E.weaponIntentInfo(c);
      const knownForb = c.forbiddenArts || [];
      collapsibleSection(body, "Weapon Intent & Forbidden Arts 剑意·禁忌", "cult.arcana", w => {
        w.appendChild(infoRows([
          ["Weapon Intent 器意", `${wi.name} (${wi.cn}) · Tier ${wi.tier}/4 (${c.weaponIntent?.exp || 0} exp)`],
          ["Combat Edge", `+${Math.round(wi.pierce * 100)}% armor pierce · +${Math.round(wi.crit * 100)}% crit · +${Math.round(wi.execBonus * 100)}% execute (<35% HP)`],
        ]));
        w.appendChild(el("div", "section-h", `Forbidden Taboo Arts 禁忌秘术 (${knownForb.length}/${D.FORBIDDEN_ARTS.length})`));
        for (const art of D.FORBIDDEN_ARTS) {
          const has = knownForb.includes(art.key);
          const can = !has && c.realm >= art.minRealm;
          const r = el("div", "listrow" + (has ? " bound" : can ? "" : " disabled"));
          r.innerHTML = `<div class="lr-ava tint-jade">${icon("flame", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(art.name)} (${escapeHtml(art.cn)})${has ? " · LEARNED" : ""}</div><div class="lr-sub">${D.REALMS[art.minRealm][0]}+ · −${art.lifeCost} yr life · +${art.hazeCost} Haze · ${escapeHtml(art.blurb)}</div></div>`;
          if (can) r.onclick = () => { logMessages(E.learnForbiddenArt(c, art.key)); renderProfile(); save(); openCultivate("Arts & Forge"); };
          w.appendChild(r);
        }
      }, { count: wi.tier > 0 ? wi.cn : `${knownForb.length} forbidden`, startCollapsed: false });
      return;
    }
    if (tab === "Ascend & Legacy") {
      // ---- Wave 6: Bloodline Awakening & Ancestral Physique (血脉觉醒) ----
      const bl = c.bloodline && D.BLOODLINE_BY_KEY[c.bloodline.key];
      collapsibleSection(body, "Ancestral Bloodline 血脉觉醒", "cult.bloodline", w => {
        if (bl) {
          const rankName = D.BLOODLINE_RANKS[(c.bloodline.rank || 1) - 1] || "Dormant";
          w.appendChild(infoRows([
            ["Bloodline", `${bl.name} (${bl.cn})`],
            ["Rank & Purity", `${rankName} (Rank ${c.bloodline.rank}/4) · ${Math.round(c.bloodline.purity || 0)}%`],
            ["Passive Resonance", `+${Math.round(bl.cultPerRank * c.bloodline.rank * 100)}% cult · +${Math.round(bl.atkPerRank * c.bloodline.rank * 100)}% atk · +${Math.round(bl.hpPerRank * c.bloodline.rank * 100)}% HP`],
            ["Battle Burst", `${bl.burstName} (${bl.burstCn}) · once per tactical battle`],
          ]));
          progress(w, "Bloodline Purity 血脉纯度", c.bloodline.purity || 0, 100, "qi", `${Math.round(c.bloodline.purity || 0)}%`);
          const stones = 75 * (c.bloodline.rank || 1);
          const hasCore = (c.starCores || 0) > 0 || (c.specialties?.beast_core || 0) > 0;
          const canTemper = (c.bloodline.purity || 0) < 100 && c.spiritStones >= stones && hasCore;
          const tb = el("button", "mbtn full" + (canTemper ? " primary" : ""));
          tb.innerHTML = `Temper Ancestral Bloodline 淬炼血脉<small>${(c.bloodline.purity || 0) >= 100 ? "sovereign purity attained" : `${stones} 💎 · 1 Star-Core (${c.starCores || 0}) or Beast Core (${c.specialties?.beast_core || 0})`}</small>`;
          applySplashBtn(tb, "deed_bloodline_awaken");
          tb.disabled = !canTemper;
          tb.onclick = () => { const r = E.temperBloodline(c, state.rng); logMessages(r); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
          w.appendChild(tb);
        } else {
          w.appendChild(el("p", "note", `Your primordial bloodline slumbers unseen. Awaken it to unlock passive cultivation bonuses, a once-per-battle Bloodline Burst, and hereditary legacy for your heirs. Star-Cores held: <b>${c.starCores || 0}</b>.`));
          const ab = el("button", "mbtn full primary");
          ab.innerHTML = `Awaken Primordial Bloodline 觉醒先天血脉<small>free · stir your latent ancestral physique</small>`;
          applySplashBtn(ab, "deed_bloodline_awaken");
          ab.onclick = () => { const r = E.awakenBloodline(c, state.rng); logMessages(r); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
          w.appendChild(ab);
        }
      }, { count: bl ? `${D.BLOODLINE_RANKS[(c.bloodline.rank || 1) - 1]}` : "Latent", startCollapsed: false });

      // ---- Wave 7: External Soul Avatar (身外化身) ----
      const av = c.soulAvatar;
      const avSpec = av && D.AVATAR_BY_KEY[av.key];
      const avDormant = av && (av.dormantUntil || 0) > (c.age || 0);
      collapsibleSection(body, "External Soul Avatar 身外化身", "cult.avatar", w => {
        if (av && avSpec) {
          w.appendChild(infoRows([
            ["Incarnation", `${avSpec.name} (${avSpec.cn}) · Tier ${av.tier}/4`],
            ["Status", avDormant ? `Dormant until Age ${av.dormantUntil} (soul-mending)` : `Active · Post: ${D.AVATAR_POST_BY_KEY[av.post]?.name || av.post}`],
            ["Materials Held", `${c.spiritStones} 💎 · ${c.starCores || 0} Star-Cores · ${c.netherEssence || 0} Nether-Essence`],
          ]));
          if (avDormant) {
            const canRepair = c.spiritStones >= 150 && ((c.netherEssence || 0) >= 1 || (c.starCores || 0) >= 1);
            const rb = el("button", "mbtn full" + (canRepair ? " primary" : ""));
            rb.innerHTML = `Mend Dormant Soul Avatar 唤醒化身<small>150 💎 · 1 Nether-Essence or 1 Star-Core (or wait until Age ${av.dormantUntil})</small>`;
            rb.disabled = !canRepair;
            rb.onclick = () => { logMessages(E.repairSoulAvatar(c)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(rb);
          }
          w.appendChild(el("div", "section-h", "Assign Avatar Post 化身职司"));
          const pg = leafGrid(w);
          for (const p of D.AVATAR_POSTS) {
            pg.mk(p.name, p.blurb, () => { logMessages(E.setAvatarPost(c, p.key)); renderProfile(); save(); openCultivate("Ascend & Legacy"); }, { primary: av.post === p.key, disabled: av.post === p.key });
          }
          if (av.tier < 4) {
            const upStones = 300 * av.tier, upNether = av.tier;
            const canUp = c.spiritStones >= upStones && (c.netherEssence || 0) >= upNether;
            const ub = el("button", "mbtn full" + (canUp ? " primary" : ""));
            ub.innerHTML = `Refine Avatar → Tier ${av.tier + 1}<small>${upStones} 💎 · ${upNether} Nether-Essence</small>`;
            applySplashBtn(ub, "deed_soul_avatar");
            ub.disabled = !canUp;
            ub.onclick = () => { logMessages(E.upgradeSoulAvatar(c)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(ub);
          }
        } else {
          w.appendChild(el("p", "note", `Split a wisp of your spirit to forge a second body (Realm 4+, 300 💎, and 1 Star-Core or 2 Nether-Essence). Held: <b>${c.starCores || 0}</b> Star-Cores · <b>${c.netherEssence || 0}</b> Nether-Essence.`));
          const canForge = c.realm >= 4 && c.spiritStones >= 300 && ((c.starCores || 0) >= 1 || (c.netherEssence || 0) >= 2);
          for (const arch of D.AVATAR_ARCHETYPES) {
            const r = el("div", "listrow" + (canForge ? "" : " disabled"));
            r.innerHTML = `<div class="lr-ava tint-gold">${icon("dao", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(arch.name)} (${escapeHtml(arch.cn)}) · ${arch.element}</div><div class="lr-sub">${escapeHtml(arch.blurb)}</div></div>`;
            if (canForge) r.onclick = () => { logMessages(E.forgeSoulAvatar(c, arch.key)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(r);
          }
        }
      }, { count: avSpec ? `T${av.tier} · ${avDormant ? "Dormant" : av.post}` : c.realm >= 4 ? "Ready" : "Realm 4+", startCollapsed: c.realm < 4 && !av });

      // ---- Wave 6: Upper Nine Heavens Gate & Ascended Ancestors (九天仙门) ----
      const immortals = meta.listAscendedImmortals();
      const ascInfo = E.ascensionReadiness(c);
      collapsibleSection(body, "Upper Nine Heavens 九天仙门", "cult.upper", w => {
        if (c.ascensionProgress?.ascendedUpper) {
          w.appendChild(el("p", "note", "✦ You have passed all three layers of the Upper Heavenly Gate and inscribed your name in the Immortal Hall of the Nine Heavens."));
        } else if (c.realm >= 8) {
          w.appendChild(el("p", "note", ascInfo.ready
            ? (ascInfo.sensed ? `The <b>${escapeHtml(ascInfo.layer.name)} (${escapeHtml(ascInfo.layer.cn)})</b> stands open before you (Layer ${ascInfo.layer.layer}/3). ${escapeHtml(ascInfo.layer.blurb)}` : "Your Dao Heart and Mahayana foundation resonate with the Upper Firmament. Sense the Heavenly Gate to begin the 3-layer Ascension Gauntlet.")
            : `Requirements for the Upper Gate: ${escapeHtml(ascInfo.requirements.join(" "))}`));
          if (!ascInfo.sensed) {
            const sb = el("button", "mbtn full" + (ascInfo.ready ? " primary" : ""));
            sb.innerHTML = `Sense the Upper Nine Heavens 感应上界<small>${ascInfo.ready ? "open the 3-layer Ascension Gate" : "complete Mahayana requirements first"}</small>`;
            applySplashBtn(sb, "saga_nine_heavens_ascension");
            sb.disabled = !ascInfo.ready;
            sb.onclick = () => { logMessages(E.senseUpperHeavens(c)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(sb);
          } else if (ascInfo.layer) {
            const lay = ascInfo.layer;
            const cb = el("button", "mbtn full primary");
            cb.innerHTML = `Challenge Layer ${lay.layer}: ${escapeHtml(lay.name)} (${escapeHtml(lay.cn)})<small>tactical boss trial · ${lay.layer}/3</small>`;
            applySplashBtn(cb, "saga_nine_heavens_ascension");
            cb.onclick = () => {
              const guardian = C.makeAscensionGuardianEnemy(c, lay.layer, state.rng);
              startBattle(guardian, { title: `Heavenly Gate · ${lay.name}`, map: "tribulation", solo: true, nonLethal: true, noSpoils: true }, outcome => {
                if (c.alive) logMessages(E.resolveAscensionLayer(c, lay.layer, outcome === "win", state.rng));
                renderProfile(); save(); if (!c.alive) checkDeath(); else openCultivate("Ascend & Legacy");
              });
            };
            w.appendChild(cb);
          }
        } else {
          w.appendChild(el("p", "note", "Reach Mahayana (Realm 9) to sense the three-layer Upper Heavenly Gate and enter the cross-life Immortal Hall."));
        }
        if (immortals.length) {
          w.appendChild(el("div", "section-h", `Immortal Hall 飞升仙录 (${immortals.length})`));
          for (const imm of immortals.slice(0, 4)) {
            const canPray = !c.ancestorInvoked;
            const r = el("div", "listrow" + (canPray ? "" : " disabled"));
            r.innerHTML = `<div class="lr-ava tint-gold">${icon("dao", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(imm.name)} · ${escapeHtml(imm.epithet || "Immortal Ancestor")}</div><div class="lr-sub">${canPray ? "Pray once per life: +Soul, +Luck, +Dao Heart, −15 Haze" : "Ancestor blessing already invoked in this life"}</div></div>`;
            if (canPray) r.onclick = () => { logMessages(E.invokeAscendedAncestor(c, imm.id, state.rng)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(r);
          }
        }
      }, { count: c.ascensionProgress?.ascendedUpper ? "Ascended" : ascInfo.sensed ? `Layer ${ascInfo.layer?.layer || 3}/3` : `${immortals.length} immortals`, startCollapsed: !ascInfo.sensed && c.realm < 8 && !immortals.length });

      // ---- Wave 7: Samsara Mirror Vault (轮回镜宝库) ----
      const vault = meta.listSamsaraVault();
      collapsibleSection(body, "Samsara Mirror Vault 轮回镜宝库", "cult.samsara", w => {
        w.appendChild(el("p", "note", `Enshrine up to 2 generational heirlooms (spare artifact, ancient pill formula, or spirit insect) beyond reincarnation. Future lives at Foundation+ (Realm 3+) may reclaim 1 heirloom per life.`));
        if (vault.length) {
          w.appendChild(el("div", "section-h", `Vaulted Heirlooms (${vault.length}/2)`));
          for (const item of vault) {
            const canClaim = c.realm >= 3 && !c.samsaraClaimed;
            const r = el("div", "listrow" + (canClaim ? " bound" : " disabled"));
            r.innerHTML = `<div class="lr-ava tint-gold">${icon("dao", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(item.label)} (${escapeHtml(item.kind)})${item.insectData ? ` · Rank ${item.insectData.rank}` : ""}</div><div class="lr-sub">${canClaim ? `Enshrined by ${escapeHtml(item.ownerName || "Past Self")} · Tap to reclaim (1/life)` : c.samsaraClaimed ? "Already reclaimed an heirloom in this life" : "Requires Foundation Establishment (Realm 3+)"}</div></div>`;
            if (canClaim) r.onclick = () => { logMessages(E.claimSamsaraHeirloom(c, item.id)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(r);
            const relBtn = el("button", "mbtn full");
            relBtn.innerHTML = `Release ${escapeHtml(item.label)} from Vault<small>frees a vault slot without destroying your inventory</small>`;
            relBtn.onclick = () => { meta.removeSamsaraHeirloom(item.id); logMessages([`You release ${item.label} from the Samsara Mirror Vault, opening a vault slot.`]); renderProfile(); openCultivate("Ascend & Legacy"); };
            w.appendChild(relBtn);
          }
        }
        const spareArts = (c.artifacts || []).filter(k => !E.isEquipped(c, k) && !E.isNatalTreasure(c, k));
        const storeOptions = [
          ...spareArts.slice(0, 2).map(k => ({ kind: "artifact", key: k, label: E.artifactMeta(c, k)?.[1] || k })),
          ...(c.ancientFormulas || []).slice(0, 2).map(k => ({ kind: "formula", key: k, label: D.ANCIENT_FORMULA_BY_KEY[k]?.name || k })),
          ...(c.spiritInsects || []).slice(0, 2).map(i => ({ kind: "insect", key: i.key, label: D.INSECT_BY_KEY[i.key]?.name || i.key })),
        ];
        if (storeOptions.length) {
          const vaultFull = vault.length >= 2;
          w.appendChild(el("div", "section-h", vaultFull ? "Enshrine Heirloom (Vault Full 2/2)" : "Enshrine Heirloom 封存传世"));
          for (const opt of storeOptions) {
            const r = el("div", "listrow" + (vaultFull ? " disabled" : ""));
            r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">Store ${escapeHtml(opt.label)}</div><div class="lr-sub">${vaultFull ? "Vault full (2/2) — release a vaulted heirloom first" : `Moves ${escapeHtml(opt.kind)} into the cross-life Samsara Mirror Vault`}</div></div>`;
            if (!vaultFull) r.onclick = () => { logMessages(E.storeInSamsaraVault(c, opt.kind, opt.key)); renderProfile(); save(); openCultivate("Ascend & Legacy"); };
            w.appendChild(r);
          }
        }
      }, { count: `${vault.length}/2`, startCollapsed: !vault.length });
      return;
    }

    // ---- Qi cultivation (only with a spiritual root) ----
    if (hasRoot) {
      const w = menuSection(body, "Qi Cultivation");
      w.appendChild(infoRows([
        ["Realm", `${E.realmLabel(c)} (${E.realmCn(c)})`, "realm"],
        ["Power", Math.floor(E.power(c)), "power"],
      ]));
      const atWall = E.canBreakthrough(c);
      progress(w, atWall ? "Qi — at the realm wall" : "Qi to next stage", c.qi, E.qiToNext(c), "qi",
        atWall ? `<b class="pb-ready">breakthrough ready</b>` : `${Math.floor(c.qi)} / ${Math.floor(E.qiToNext(c))}`);
      if (c.root.elements && c.root.elements.length) {
        const attune = Math.round(Math.min(0.45, Math.max(0.12, 0.10 + c.root.multiplier * 0.07)) * 100);
        const matchups = c.root.elements.map(e => { const m = C.elementMatchup(e); return m && (m.strong || m.weak) ? `${e} (▲${m.strong || "—"} ▼${m.weak || "—"})` : `${e} (exotic ▲all)`; }).join(", ");
        const plural = c.root.elements.length > 1;
        w.appendChild(el("p", "note", `Element${plural ? "s" : ""}: ${matchups}. Your arts of ${plural ? "these elements" : "this element"} strike +${attune}% (attuned) and you resist ${plural ? "them" : "it"}. ▲ strong vs · ▼ weak vs.`));
        const lightBonus = D.ROOT_EFFECTS[c.root.key]?.lightAttunement;
        if (lightBonus) w.appendChild(el("p", "note", `Light arts gain an extra ${Math.round(lightBonus * 100)} percentage points of attack attunement.`));
      }
      const brew = E.activeBrewEffects(c);
      if (brew.key) {
        w.appendChild(el("p", "note", `✦ Savoring <b>${escapeHtml(brew.name)}</b> (${escapeHtml(brew.cn)}) until age ${c.activeBrew.untilAge} — ${escapeHtml(brew.blurb || brew.desc || "")}`));
      }
      // ---- Active Cultivation Method (功法·吐纳法) ----
      const qiGate = E.canCultivateQi(c);
      methodCard(w, c, qiGate);
      const g = el("div", "menu-grid");
      const lockNote = qiGate.ok ? "" : "🔒 needs a breathing method";
      addBtn(g, "Focused Cultivation", qiGate.ok ? "deepen your qi" : lockNote, () => runTimed(() => E.gainQi(c, state.rng, 0.15), "cult", { stay: openCultivate }), { disabled: !qiGate.ok, deed: "cult", splash: "deed_cultivate" });
      addBtn(g, "Use a Qi Pill", qiGate.ok ? `${c.pills} left` : lockNote, () => runTimed(() => E.gainQi(c, state.rng, 0.15, true), "cult", { stay: openCultivate }), { disabled: !qiGate.ok || c.pills <= 0, deed: "cult", splash: "deed_qi_pill" });
      w.appendChild(g);
    } else {
      body.appendChild(el("p", "note", "The heavens have shut the gate of qi to you — but the road of the body remains open. Temper your flesh until even immortals must take notice."));
      body.appendChild(infoRows([["Power", Math.floor(E.power(c)), "power"]]));
    }

    // ---- Body cultivation (open to all; the rootless walk it alone) ----
    {
      const w = menuSection(body, "Body Cultivation");
      const br = D.bodyRealmAt(c.bodyRealm || 0), nb = E.canTemperMore(c) ? D.BODY_REALMS[(c.bodyRealm || 0) + 1] : null;
      const cap = E.bodyRealmCap(c);
      w.appendChild(infoRows([
        ["Body Realm", `${br[0]} (${br[1]})`, "body"],
        ["Limit (physique)", D.bodyRealmName(cap)],
        ["Body manual", D.BODY_MANUALS[c.bodyManual - 1]?.name || "None"],
        ["Martial power", "+" + br[3]],
        ...(D.physEffect(c).elements ? [["Innate affinities", "All elements"]] : []),
      ]));
      if (nb) progress(w, `Tempering → ${nb[0]}`, c.temper, nb[2], "body");
      else w.appendChild(el("p", "note", `Your body has reached the limit your ${c.physiqueName} can bear — the ${D.bodyRealmName(c.bodyRealm)}.`));
      const bg = el("div", "menu-grid");
      const offer = E.bodyStudyOffer(c);
      if (offer) addBtn(bg, offer.name, offer.effect + " · " + offer.cost + " 💎", () => {
        logMessages(E.studyBody(c)); renderProfile(); save(); openCultivate();
      }, { full: true, disabled: c.spiritStones < offer.cost });
      addBtn(bg, "Temper the Body", "+" + Math.round(E.bodyTemperingSpeed(c) * 1.5) + " tempering (approx.)", () => runTimed(() => E.temperBody(c, state.rng, 1.5), "cult", { stay: openCultivate }), { full: true, primary: !hasRoot, deed: "cult", splash: "deed_temper_body" });
      w.appendChild(bg);
    }

    // ---- Dao Heart ----
    {
      const w = menuSection(body, "Dao Heart");
      const mt = E.meritTier(c);
      const meritLabel = {
        halo: "✦ Golden Merit Halo 功德金轮 (−10% Tribulation)",
        righteous: "Virtuous Merit 功德",
        balanced: "Balanced Karma 因果平衡",
        sinful: "Heavy Sin 罪业缠身",
        karma_fire: "☠ Karmic Blood-Lightning 业火血劫 (+12% Tribulation · +15% Demonic Resonance)",
      }[mt] || "Balanced Karma";
      w.appendChild(infoRows([
        ["Resolve", `${E.daoHeartLabel(c.daoHeart || 0)} (${Math.round(c.daoHeart || 0)}/${E.DAO_HEART_MAX})`],
        ["Merit & Sin 功德·业力", meritLabel, "karma"],
      ]));
      progress(w, "Dao Heart", c.daoHeart || 0, E.DAO_HEART_MAX, "dao");
      w.appendChild(el("p", "note", "Your resolve wards the soul against heart demons, illusion and temptation, and shrugs off mind-afflictions in battle. Stillness tempers it."));
      const hg = el("div", "menu-grid");
      addBtn(hg, "Still the Heart 静心", "temper your resolve", () => runTimed(() => E.stillHeart(c, state.rng), "cult", { stay: openCultivate }), { full: true, deed: "cult", splash: "deed_still_heart" });
      w.appendChild(hg);
    }

    // ---- Cultivation Physiology: Pill Toxicity & Dao Scars (only shown when active) ----
    const tox = Math.round(c.pillToxicity || 0);
    const scars = (c.daoScars || []).filter(k => D.DAO_SCAR_TYPES[k]);
    if (tox > 0 || scars.length > 0) {
      const pw = menuSection(body, "Meridian Physiology 丹毒·道伤");
      if (tox > 0) {
        progress(pw, `Pill Toxicity 丹毒${tox > 25 ? " (meridians clogged)" : ""}`, tox, 100, "hp", `${tox}/100`);
        const hasLotus = (c.specialties?.frost_lotus || 0) > 0;
        const pbtn = el("button", "mbtn full");
        pbtn.innerHTML = hasLotus
          ? `Purge with Frostmere Ice-Lotus 寒渊冰莲<small>free · −30 toxicity · have ${c.specialties.frost_lotus}</small>`
          : `Purge Pill Toxicity 排毒<small>${deedTag("cult")} · temper meridians (−16 toxicity)</small>`;
        pbtn.onclick = () => {
          if (hasLotus) {
            c.specialties.frost_lotus--;
            E.purgeToxicity(c, 30);
            logMessages(["✦ Cold lotus fragrance courses through your meridians, flushing lingering pill toxicity (−30 丹毒)."]);
            renderProfile(); openCultivate("Cultivate");
          } else {
            runTimed(() => { E.purgeToxicity(c, 16); return ["You circulate pure breath through your dantian, driving impure pill dregs from your meridians (−16 丹毒)."]; }, "cult", { stay: openCultivate });
          }
        };
        pw.appendChild(pbtn);
      }
      for (const key of scars) {
        const sc = D.DAO_SCAR_TYPES[key];
        const canHeal = c.herbs >= sc.healHerb && c.spiritStones >= sc.healStones;
        const row = el("div", "listrow" + (canHeal ? "" : " disabled"));
        row.innerHTML = `<div class="lr-ava tint-jade">${icon("flame", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(sc.name)} (${escapeHtml(sc.cn)})</div><div class="lr-sub">Mend: ${sc.healHerb} herbs · ${sc.healStones} stones · −${Math.round(sc.qiPen * 100)}% qi, −${Math.round(sc.hpPen * 100)}% HP</div></div>`;
        if (canHeal) row.onclick = () => { logMessages(E.healDaoScar(c, key)); renderProfile(); openCultivate("Cultivate"); };
        pw.appendChild(row);
      }
    }
  });
}
// Reusable compact filter pill bar with accessible aria-pressed toggles.
// options: [{ key, label, count?, disabled? }]. Returns { wrap, update(activeKey, counts?) }.
function pillBar(parent, ariaLabel, options, activeKey, onSelect) {
  const wrap = el("div", "filter-pills");
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", ariaLabel);
  const btns = new Map();
  for (const opt of options) {
    const b = el("button", "filter-pill" + (opt.key === activeKey ? " on" : ""));
    b.type = "button";
    b.disabled = !!opt.disabled;
    b.setAttribute("aria-pressed", String(opt.key === activeKey));
    const countHtml = opt.count != null ? ` <span class="fp-count">${opt.count}</span>` : "";
    b.innerHTML = `${escapeHtml(opt.label)}${countHtml}`;
    b.onclick = () => { if (!b.disabled) onSelect(opt.key); };
    wrap.appendChild(b);
    btns.set(opt.key, { btn: b, opt });
  }
  parent.appendChild(wrap);
  return {
    wrap,
    update(nextKey, nextCounts) {
      for (const [k, { btn, opt }] of btns) {
        const on = k === nextKey;
        btn.classList.toggle("on", on);
        btn.setAttribute("aria-pressed", String(on));
        if (nextCounts && nextCounts[k] != null) {
          btn.innerHTML = `${escapeHtml(opt.label)} <span class="fp-count">${nextCounts[k]}</span>`;
        }
      }
    },
  };
}
// Reusable lightweight search box that keeps focus across list re-renders.
function searchBox(parent, placeholder, onInput, initialValue = "") {
  const wrap = el("div", "ui-search-wrap");
  const inp = el("input", "txtfield ui-search");
  inp.type = "search";
  inp.placeholder = placeholder;
  inp.value = initialValue;
  inp.setAttribute("aria-label", placeholder);
  const clr = el("button", "ui-search-clear" + (initialValue ? "" : " hidden"), "×");
  clr.type = "button";
  clr.setAttribute("aria-label", "Clear search");
  const emit = () => {
    clr.classList.toggle("hidden", !inp.value);
    onInput(inp.value);
  };
  inp.oninput = emit;
  clr.onclick = () => { inp.value = ""; emit(); inp.focus(); };
  wrap.append(inp, clr);
  parent.appendChild(wrap);
  return { wrap, input: inp };
}
// Safely resolve a location specialty trait from W.LOC_TRAITS with clean fallback.
function locTraitMeta(key) {
  if (!key) return null;
  if (typeof key === "object") {
    return {
      label: key.label || key.name || "Notable Site",
      blurb: key.blurb || key.desc || "",
      icon: key.icon || "lotus",
    };
  }
  const raw = W.LOC_TRAITS?.[key];
  const fallback = String(key).replace(/_/g, " ").replace(/\b\w/g, m => m.toUpperCase());
  if (raw && typeof raw === "object") {
    return {
      label: raw.label || raw.name || fallback,
      blurb: raw.blurb || raw.desc || "",
      icon: raw.icon || "lotus",
    };
  }
  if (typeof raw === "string") return { label: raw, blurb: "", icon: "lotus" };
  return { label: fallback, blurb: "", icon: "lotus" };
}
function martialRows(actor, npc = false) {
  const s = E.martialStats(actor, npc);
  return [
    ["Strength", s.strength + " · +" + s.strength + "% base might"],
    ["Agility", s.agility + " · " + (s.agility / 3.6).toFixed(1) + "% base dodge"],
    ["Endurance", s.endurance + " · +" + (s.endurance / 10).toFixed(1) + "% HP"],
  ];
}

function openRankboard() {
  const c = state.c;
  E.ensurePopulation(c, state.rng);
  openOverlay("Heaven Board 天骄榜", body => {
    const BOARD_SIZE = 25;
    const PAGE_SIZE = 25;
    const { ranked: boardRanked, rank: boardRank, total: boardTotal, worldRank, worldTotal } = E.rankboardStanding(c, BOARD_SIZE);
    const pop = ((c.world && c.world.npcs) || []).filter(n => n && n.alive && !E.isMortalNpc(n));
    const myPower = E.power(c);
    const allEntries = [
      ...pop.map(g => ({
        name: g.name, power: g.power || E.npcPower(g), realm: g.realm,
        title: E.resolveTitle(c, g) || DENIZEN_ROLE_LABEL[g.role] || "Cultivator",
        age: g.age, home: g.home, sectKey: g.sectKey || null, ref: g,
      })),
      { name: c.name, you: true, power: myPower, realm: c.realm, title: "you", age: c.age, home: c.location, sectKey: c.sectKey || null },
    ].sort((a, b) => b.power - a.power);
    allEntries.forEach((e, idx) => { e.globalRank = idx + 1; });

    // Challengeable targets: anyone ranked up to 4 places above you on the Top 25 board.
    const challengeableRefs = new Set();
    boardRanked.forEach((x, i) => {
      if (!x.you && i < boardRank - 1 && i >= boardRank - 5 && x.ref) challengeableRefs.add(x.ref);
    });
    const globalRankByRef = new Map();
    for (const e of allEntries) if (e.ref) globalRankByRef.set(e.ref, e.globalRank);

    const onBoard = worldRank <= BOARD_SIZE;
    const pct = worldTotal > 1 ? Math.max(1, Math.round((worldRank / worldTotal) * 100)) : 1;
    const census = el("div", "realm-census hb-census");
    census.innerHTML = `<div class="rc-stat"><span class="rc-val">#${worldRank}<small>/${worldTotal}</small></span><span class="rc-lbl">World Rank</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${Math.floor(myPower)}</span><span class="rc-lbl">Your Power</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${onBoard ? `Top ${BOARD_SIZE}` : `Top ${pct}%`}</span><span class="rc-lbl">Standing</span></div>`;
    body.appendChild(census);

    const standing = `Among the realm's <b>${worldTotal}</b> living cultivators you stand <b>#${worldRank}</b>` +
      (onBoard ? ` — seated among the Heaven Board's Top ${BOARD_SIZE}` : ` (rank #${boardRank} on the Top ${BOARD_SIZE} challenge ladder)`);
    body.appendChild(el("p", "note", `Cultivators ranked by combat power. ${standing}. Challenge anyone up to four places above you on the board to earn fame.`));

    const hereLoc = W.currentLoc(c);
    const sameLocCount = allEntries.filter(e => e.you || e.home === c.location).length;
    const sameSectCount = c.sectKey ? allEntries.filter(e => e.you || e.sectKey === c.sectKey).length : 0;

    let filter = "top25";
    let query = "";
    let shown = PAGE_SIZE;

    const pills = pillBar(body, "Filter Heaven Board", [
      { key: "top25", label: `Top ${BOARD_SIZE}` },
      { key: "loc", label: "Same Location", count: sameLocCount },
      { key: "sect", label: "Same Sect", count: c.sectKey ? sameSectCount : undefined, disabled: !c.sectKey },
    ], filter, next => {
      filter = next;
      shown = PAGE_SIZE;
      pills.update(filter);
      renderList();
    });
    searchBox(body, "Search cultivators by name, title, sect…", val => {
      query = val.trim().toLowerCase();
      shown = PAGE_SIZE;
      renderList();
    });

    const summaryEl = el("div", "ui-filter-meta");
    const listWrap = el("div", "ui-list-wrap");
    body.append(summaryEl, listWrap);

    const renderList = () => {
      listWrap.innerHTML = "";
      let items;
      if (filter === "top25" && !query) {
        items = boardRanked.map((x, idx) => ({
          ...x,
          home: x.you ? c.location : x.ref?.home,
          sectKey: x.you ? c.sectKey : x.ref?.sectKey,
          globalRank: x.you ? worldRank : (globalRankByRef.get(x.ref) || idx + 1),
          boardPos: idx + 1,
        }));
      } else {
        items = allEntries.filter(e => {
          if (filter === "loc" && !e.you && e.home !== c.location) return false;
          if (filter === "sect" && (!c.sectKey || (!e.you && e.sectKey !== c.sectKey))) return false;
          if (!query) return true;
          const sectName = e.sectKey && D.SECT_BY_KEY[e.sectKey] ? D.SECT_BY_KEY[e.sectKey][1] : "";
          const locName = e.home != null ? (W.locById(c, e.home)?.name || "") : "";
          const realmName = (D.REALMS[e.realm] && D.REALMS[e.realm][0]) || "";
          const hay = `${e.name} ${e.title || ""} ${D.RIVAL_CLAN_BY_KEY[e.ref?.clanKey]?.name || ""} ${sectName} ${locName} ${realmName}`.toLowerCase();
          return hay.includes(query);
        });
      }

      const modeLabel = query
        ? `Matching “${query}”`
        : filter === "loc" ? (hereLoc ? `At ${hereLoc.name}` : "Same Location")
        : filter === "sect" ? (c.sectKey && D.SECT_BY_KEY[c.sectKey] ? D.SECT_BY_KEY[c.sectKey][1].split(" (")[0] : "Same Sect")
        : `Top ${BOARD_SIZE} of ${worldTotal}`;
      summaryEl.textContent = `${modeLabel} · ${items.length} cultivator${items.length === 1 ? "" : "s"}`;

      if (!items.length) {
        listWrap.appendChild(el("p", "note", query
          ? "No living cultivators match that search."
          : "No cultivators found for this filter."));
        return;
      }

      const slice = items.slice(0, shown);
      for (const x of slice) {
        const displayRank = x.globalRank || x.boardPos || 1;
        const row = el("div", "listrow" + (x.you ? " bound" : ""));
        const canChallenge = !x.you && x.ref && challengeableRefs.has(x.ref);
        const sectShort = x.sectKey && D.SECT_BY_KEY[x.sectKey] ? D.SECT_BY_KEY[x.sectKey][1].split(" (")[0] : "";
        const placeName = x.home != null ? (W.locById(c, x.home)?.name || "") : "";
        const wherePart = [D.RIVAL_CLAN_BY_KEY[x.ref?.clanKey]?.name, sectShort, placeName].filter(Boolean).join(" · ");
        const sub = x.you
          ? `— you — · ${D.REALMS[x.realm][0]} · power ${Math.floor(x.power)}`
          : `${x.title} · ${D.REALMS[x.realm][0]}${x.age != null ? ` · age ${x.age}` : ""} · power ${Math.floor(x.power)}${wherePart ? ` · ${wherePart}` : ""}`;
        row.innerHTML = `<div class="lr-ava ${displayRank === 1 ? "tint-gold" : x.you ? "tint-jade" : ""}">${x.you ? portraitForPlayer(c, c.name, "", { compact: true }) : portraitForNpc(x.ref || x, x.name, "", { compact: true })}</div><div class="lr-main"><div class="lr-title">#${displayRank} ${escapeHtml(x.name)}</div><div class="lr-sub">${canChallenge ? `${deedTag("social")} · challenge · ` : ""}${escapeHtml(sub)}</div></div>`;
        if (canChallenge) { applySplashRow(row, "deed_rankboard"); row.onclick = () => challengeGenius(x.ref); }
        else if (!x.you && x.ref) row.onclick = () => c.relationships.includes(x.ref) ? openPerson(x.ref, openRankboard) : openDenizen(x.ref, openRankboard);
        listWrap.appendChild(row);
      }

      if (items.length > shown) {
        const rem = items.length - shown;
        const more = el("button", "mbtn full ui-more-btn");
        more.innerHTML = `Show More<small>${Math.min(PAGE_SIZE, rem)} more · ${rem} remaining</small>`;
        more.onclick = () => { shown += PAGE_SIZE; renderList(); };
        listWrap.appendChild(more);
      }
    };
    renderList();
    sheetBack(actWorld);
  });
}
function challengeGenius(g) {
  const c = state.c;
  if (!ageAllows("duel") || !useAction("social")) return;
  const enemy = C.makeEnemyFromNpc(c, g, state.rng, { reward: (c.realm + 1) * 8 });
  logMessages([`You ascend the challenge-platform and call out ${g.name}, ${g.title} — a contest for rank on the Heaven Board!`]);
  startBattle(enemy, { title: `Heaven Board · ${g.name}`, map: "ring", solo: true }, (outcome) => {
    if (state.c.alive) {
      if (outcome === "win") { const fame = E.gainFame(c, 6); g.power = Math.floor((g.power || 1) * 0.9); logMessages([`✦ You defeat ${g.name} before the watching world! Your name climbs the Heaven Board. (+${fame} fame)`]); }
      else { c.reputation = Math.max(-200, c.reputation - 3); logMessages([`${g.name} bests you. You withdraw, and the board remembers. (−Reputation)`]); }
    }
    renderProfile(); if (!state.c.alive) checkDeath(); else openRankboard();
  });
}

// Relationship actions, grouped for the person screen so the menu reads at a
// glance. Any action not listed here falls into a trailing "Other" section.
const REL_ACTION_CATS = [
  { label: "Warmth & Bonds", ids: ["talk", "audience", "gift", "court", "propose", "dual", "trychild", "reconcile", "swear"] },
  { label: "Cultivation & Arts", ids: ["teach", "seekteaching", "seekmethod", "teachmethod", "guide", "breakceiling", "mguidance", "guidance", "bodylesson", "mission", "bestow", "askmaster", "askhelp", "askdisciple"] },
  { label: "Sparring & Duels", ids: ["spar", "duel"] },
  { label: "Household", ids: ["invite", "sendaway", "enfeoff"] },
  { label: "Strain the Bond", ids: ["taunt", "harsh", "insult", "breakup", "expel", "leavemaster", "sever", "divorce"] },
];
// A foldaway section: tap the header to collapse/expand the group in place. The
// open/closed state lives in a session-scoped map so it survives re-renders.
// opts: { count, startCollapsed }. Returns the (already-filled) body wrapper.
const sectionCollapsed = {};
const sectionFolded = (key, opts = {}) => sectionCollapsed[key] != null ? sectionCollapsed[key] : !!opts.startCollapsed;
function collapsibleSection(parent, title, key, fill, opts = {}) {
  const collapsed = sectionFolded(key, opts);
  const h = el("div", "section-h collapsible" + (collapsed ? " collapsed" : ""));
  h.innerHTML = `<span>${escapeHtml(title)}</span>${opts.count != null ? `<span class="sh-count">${opts.count}</span>` : ""}`;
  // An inner wrapper lets the body animate its fold (grid-rows 1fr→0fr).
  const wrap = el("div", "collapse-body" + (collapsed ? " hidden" : ""));
  const inner = el("div", "collapse-inner");
  wrap.appendChild(inner);
  if (fill) fill(inner);
  h.onclick = () => {
    const now = !sectionFolded(key, opts); sectionCollapsed[key] = now;
    h.classList.toggle("collapsed", now);
    wrap.classList.toggle("hidden", now);
    if (!now) {   // expanding: replay the staggered content reveal
      inner.classList.remove("revealing"); void inner.offsetWidth; inner.classList.add("revealing");
    }
  };
  parent.appendChild(h); parent.appendChild(wrap);
  return inner;
}
// A one-tap Expand-all / Collapse-all control for a screen's foldable sections.
function foldControl(parent, keys, rerender) {
  if (!keys || keys.length < 2) return;
  const anyOpen = keys.some(k => !sectionCollapsed[k]);   // undefined counts as open
  const b = el("button", "fold-all");
  b.innerHTML = anyOpen ? "⊟ Collapse all" : "⊞ Expand all";
  b.onclick = () => { for (const k of keys) sectionCollapsed[k] = anyOpen; rerender(); };
  parent.appendChild(b);
}
function showMarriageProposal(body, back) {
  const c = state.c;
  const offer = L.pendingProposal(c);
  if (!offer) return;
  const { person, house, expires } = offer;
  body.appendChild(el("div", "section-h", "Marriage proposal · " + escapeHtml(house.name)));
  body.appendChild(el("p", "note", "Respond before age " + expires + ". Marriage adds a spouse and seals a pact (+18 standing, +15 stones yearly and local trade discounts). Divorce ends this pact."));
  const answer = accept => {
    logMessages(L.answerProposal(c, person.nid, accept, state.rng));
    renderProfile(); save(); back();
  };
  const g = leafGrid(body);
  g.mk("Meet " + escapeHtml(person.name), "Age " + person.age + " · " + E.npcRealmName(person) + " · inspect profile",
    () => c.relationships.includes(person) ? openPerson(person, back) : openDenizen(person, back), { full: true });
  g.mk("Accept and marry", "Seal the alliance", () => answer(true));
  g.mk("Decline", "No penalty", () => answer(false));
}

function openPeople(filter = "All") {
  const c = state.c;
  openOverlay("People", body => {
    // One row per real person: a relative who is also a world denizen (the
    // Sovereign father at the capital) is listed once, under their kinship.
    const all = E.uniquePeople(c.relationships.filter(n => n.alive));
    // Backfill cultivator profiles (root, realm, age…) so every row can show them.
    all.forEach(n => {
      if (!E.isChildOfPlayer(n) && (!L.isKinUnionKin(n) || n.age != null)) E.ensureNpcProfile(n, state.rng);
    });
    const family = all.filter(n => E.effectiveRole(n) === "family" && !n.clanRole && !E.isChildOfPlayer(n));
    const clanMembers = all.filter(n => n.clanRole && !E.isCompanion(n));
    const loves = all.filter(n => E.isCompanion(n)).sort((a, b) => (b.married ? 1 : 0) - (a.married ? 1 : 0) || b.affinity - a.affinity);
    const kids = all.filter(n => E.isChildOfPlayer(n) && !E.isCompanion(n));
    const bonds = all.filter(n => !n.clanRole && !E.isCompanion(n) && E.effectiveRole(n) !== "family");
    deedMeter(body, ["social"]);
    // Blood-feud alert strip (only shown when avengers are actively hunting you)
    const openFeuds = (c.feuds || []).filter(f => !f.resolved && !f.settled);
    if (openFeuds.length) {
      const names = openFeuds.slice(0, 3).map(f => escapeHtml(f.avengerName || E.npcByNid(c, f.nid)?.name || "an avenger")).join(", ");
      body.appendChild(el("div", "w3-callout danger", `<strong>因果血仇 · Blood-Feud Active (${openFeuds.length})</strong><p>${names} swore vengeance for their fallen kin. Settle the score, fortify your abode with a Concealment Array, or call in a friend's favor to mediate.</p>`));
    }
    segments(body, "People filters", ["All", "Family", "Loves", "Bonds"], filter, openPeople);
    if (filter !== "Bonds") showMarriageProposal(body, () => openPeople(filter));
    if (filter === "Family") familyTreeButton(body, () => openPeople("Family"));
    if (filter === "All" || filter === "Family") {
      const match = L.houseRecommendation(c);
      if (match) leafGrid(body).mk("House recommendation · " + escapeHtml(match.name),
        escapeHtml(L.bloodKinOf(match)) + " · age " + L.childAge(c, match) + " · review match",
        () => openPerson(match, () => openPeople(filter)), { full: true });
    }
    // Compact Ancestral Clan card inside All / Family with direct entry to the 4-tab Clan Hall
    if (filter === "All" || filter === "Family") {
      const clan = E.ensureClan(c);
      const tier = D.clanTierOf(clan.standing);
      const hall = D.CLAN_HALL_BY_TIER[clan.hallTier] || D.CLAN_HALLS[0];
      const seat = W.locById(c, clan.seatLoc);
      collapsibleSection(body, `Ancestral Clan 世家 · ${clan.name}`, "people.clan", w => {
        if (clan.crisis) {
          const sp = D.CLAN_CRISIS_BY_KEY[clan.crisis.key] || D.CLAN_CRISES[0];
          w.appendChild(el("div", "w3-callout danger", `<strong>⚠ Clan Crisis · ${escapeHtml(sp.name)} (${escapeHtml(sp.cn)})</strong><p>${escapeHtml(sp.blurb)}</p>`));
        }
        w.appendChild(infoRows([
          ["Standing", `${tier[1]} (${tier[2]}) · ${clan.standing}`],
          ["Compound & Seat", `${hall.name} · ${seat ? seat.name : "Home Village"}`, "region"],
          ["Treasury & Power", `${clan.wealth} 💎 treasury · Martial ${E.clanMartialPower(c)}`],
          ...(c.clan?.territory?.length ? [["Estate income", "+" + houseRevenue(c) + " 💎 to treasury per year"]] : []),
          ["Yearly Tribute", `+${tier[4]} 💎  +${tier[5]} 🌿${c.statePreceptor ? " (+20 💎 国师)" : ""}`],
        ]));
        const cg = leafGrid(w);
        cg.mk("Enter Clan Hall 世家宗祠", clan.crisis ? "⚠ Crisis active — lead defense & manage house" : `${E.clanStanding(c).label} · hall, kinsmen, vault & noble houses`, () => openClanHall("Overview"), { full: true, primary: true, splash: "deed_clan" });
        const acc = E.courtAccess(c);
        cg.mk("Imperial Court 朝堂", acc.ok ? `${E.nobilityRankName(c)} · peerage, fief & decrees` : `🔒 ${acc.reason}`, () => openNobilityCourt("Court"), { full: true, splash: "deed_nobility" });
        if (c.realm >= 4 && c.nobility.rank < 7) {
          if (!c.statePreceptor) {
            cg.mk("Accept State Preceptor 国师", "mortal court homage · +20 💎/yr", () => { logMessages(E.acceptStatePreceptor(c)); renderProfile(); openPeople(filter); }, { full: true });
          } else if (E.canInterveneMortalWar(c)) {
            cg.mk("Shield Mortal Realm 护凡 (+35 Karma)", "calm active unrest · righteous merit", () => { logMessages(E.interveneMortalWar(c, "protect")); renderProfile(); openPeople(filter); });
            cg.mk("Exploit Dynastic War 趁乱 (−35 Karma)", "+100 💎 · heavy karmic sin", () => { logMessages(E.interveneMortalWar(c, "exploit")); renderProfile(); openPeople(filter); });
          }
        }
      }, { count: clan.crisis ? "⚠ Crisis" : tier[1], startCollapsed: filter === "All" && !clan.crisis });
    }
    for (const [label, list] of [["Family", E.uniquePeople([...family, ...kids, ...(filter === "Family" ? loves.filter(n => n.married || n.bloodKin) : [])])], ["Clan members", clanMembers], ["Loves", loves], ["Bonds", bonds]]) {
      if (filter !== "All" && filter !== (label === "Clan members" ? "Family" : label)) continue;
      if (list.length) {
        const section = menuSection(body, label);
        list.forEach(n => section.appendChild(personRow(n)));
      } else if (filter === label) body.appendChild(el("p", "note", `No living ${label.toLowerCase()} yet.`));
    }
    if (filter === "All") {
      const { cultivators: here, mortals: mortalsHere } = E.peopleHere(c);
      if (here.length) {
        const locals = menuSection(body, "Cultivators Here");
        if (mortalsHere) locals.appendChild(el("p", "note", `${kindBadgeHtml({ isMortal: true })} ${mortalsHere} mortals also live here — farmers, artisans and merchants who never touch qi.`));
        here.slice(0, 6).forEach(n => locals.appendChild(denizenRow(n)));
        if (here.length > 6) {
          const more = el("button", "mbtn full", `See all ${here.length} local cultivators`);
          more.onclick = () => openLocationCard(c.location);
          locals.appendChild(more);
        }
      }
    }
    const b = el("button", "mbtn full primary");
    b.innerHTML = `Go Out & Mingle<small>${c.age < AGE_MIN.mingle ? `from age ${AGE_MIN.mingle}` : deedTag("social") + " · meet someone new"}</small>`;
    applySplashBtn(b, "deed_mingle");
    b.disabled = c.age < AGE_MIN.mingle;
    b.onclick = () => runTimed(() => L.mingle(c, state.rng), "social", { stay: () => openPeople(filter) });
    body.appendChild(b);
    if (c.realm >= 4 && L.getDisciples(c).length < L.MAX_DISCIPLES) {
      const d = el("button", "mbtn full"); d.innerHTML = `Take a Disciple<small>${deedTag("social")} · pass on your arts</small>`;
      applySplashBtn(d, "deed_take_disciple");
      d.onclick = () => { if (L.getDisciples(c).length >= L.MAX_DISCIPLES || !ageAllows("disciple") || !useAction("social")) return; logMessages(L.takeDisciple(c, state.rng)); renderProfile(); openPeople(); };
      body.appendChild(d);
    }
  });
}
function openTeachPicker(npc) {
  const c = state.c;
  openOverlay(`Teach · ${npc.name}`, body => {
    const techs = c.techniques.filter(t => t !== "basic_breathing");
    if (!techs.length) { body.appendChild(el("p", "note", "You know no techniques worth passing on yet.")); return; }
    body.appendChild(el("p", "note", `Pass one of your arts to ${npc.name}. They will carry it onward — and the teaching echoes into your next life.`));
    for (const t of techs) {
      const known = (npc.learned || []).includes(t);
      const row = el("div", "listrow" + (known ? " disabled" : ""));
      row.innerHTML = `<div class="lr-ava">${itemIconHtml("manual", t)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(D.TECHNIQUES[t][0])}</div><div class="lr-sub">${known ? "already learned" : deedTag("social") + " · " + D.TECHNIQUES[t][4]}</div></div>`;
      if (!known) { applySplashRow(row, "deed_teach_art"); row.onclick = () => { if (!useAction("social")) return; const res = L.teachTo(c, npc, t); logMessages(res); renderProfile(); openPerson(npc); toast(res); }; }
      body.appendChild(row);
    }
    sheetBack(() => openPerson(npc));
  });
}
// Every title shown here comes from the one resolver (E.imperialPosition /
// E.resolveTitle), so People, the Imperial Court and the Clan Hall always agree.
function relLabel(n) {
  const pos = state.c ? E.imperialPosition(state.c, n) : null;
  if (E.isCompanion(n)) {
    const bond = [n.bloodKin, n.married ? (n.kin || "Spouse") : "Sweetheart"].filter(Boolean).join(" · ");
    return pos ? `${bond} · ${pos.title}` : bond;   // an officeholder or consort keeps their seat
  }
  if (n.kin && state.c && E.isClanPatriarch(state.c, n))
    return `${n.kin} · ${pos ? `${pos.title} · ` : ""}${D.clanRankName(4, n.sex)} of the House`;
  if (n.clanRole) return [n.bloodKin, D.CLAN_ROLE_BY_KEY[n.clanRole]?.name || n.kin, n.recruited ? "Disciple" : null, pos?.title].filter(Boolean).join(" · ");
  if (n.kin && pos) return `${n.kin} · ${pos.title}`;
  return n.kin || (pos ? pos.title : E.npcRoleLabel(n));
}
function personRow(n) {
  const row = el("div", "listrow" + (E.isCompanion(n) && n.married ? " bound" : ""));
  const aff = Math.max(-100, Math.min(100, n.affinity));
  const col = aff < 0 ? "var(--red)" : aff < 40 ? "var(--muted)" : aff < 75 ? "var(--jade)" : "var(--pink)";
  const w = (aff + 100) / 2;
  const isChild = n.kin === "Son" || n.kin === "Daughter";
  const ageVal = isChild ? L.childAge(state.c, n) : n.age;
  const ageStr = (ageVal != null && ageVal >= 0) ? ` · age ${ageVal}` : "";
  const realmStr = (!isChild && n.realm != null && n.realm > 0) ? ` · ${E.npcRealmName(n)}` : "";
  const occupation = E.displayOccupation(state.c, n);
  const extra = occupation ? " · " + occupation : (n.parent ? " · child of " + escapeHtml(n.parent) : "");
  const homeLoc = (n.home != null && state.c.world) ? W.locById(state.c, n.home) : null;
  const where = homeLoc ? ` · of ${escapeHtml(homeLoc.name)}` : "";
  row.innerHTML = `<div class="lr-ava ${personTint(n)}">${portraitForNpc({ ...n, age: ageVal }, n.name, "", { compact: true })}</div><div class="lr-main">
    <div class="lr-title">${escapeHtml(n.name)} <span class="lr-sub" style="display:inline">· ${escapeHtml(relLabel(n))}</span></div>
    <div class="lr-sub">${E.npcStatus(n)}${ageStr}${realmStr}${extra}${where}</div>
    <div class="affbar"><div style="width:${w}%;background:${col}"></div></div></div>`;
  row.onclick = () => openPerson(n);
  return row;
}
function personTint(n) {
  if (E.isCompanion(n)) return "tint-pink";
  if (n.role === "master" || n.role === "rival") return "tint-gold";
  if (n.role === "disciple" || n.role === "friend") return "tint-jade";
  if (n.role === "nemesis") return "tint-purple";
  if (n.role === "enemy") return "tint-red";
  const aff = n.affinity || 0;
  return aff < 0 ? "tint-red" : aff >= 75 ? "tint-jade" : "";
}
function familyTreeButton(body, backFn) {
  const button = el("button", "mbtn full", "Family Tree · 家族世系图");
  button.onclick = () => openFamilyTree(backFn);
  body.appendChild(button);
}

function openFamilyTree(backFn, page = 0) {
  const c = state.c;
  const tree = E.syncFamilyTree(c);
  const relatives = new Map(c.relationships.map(n => [n.familyId, n]));
  const generations = new Map();
  for (const node of tree.nodes) {
    if (!generations.has(node.generation)) generations.set(node.generation, []);
    generations.get(node.generation).push(node);
  }
  const refresh = () => openFamilyTree(backFn,page);
  openOverlay("Family Tree · 家族世系图", body => {
    body.insertAdjacentHTML("beforeend", eventSplashHtml("ev_family_tree", tree.dynastyName, "ev-splash"));
    body.appendChild(el("h2", "pedigree-banner", escapeHtml(tree.dynastyName)));
    const houseKey=c.clan?.houseKey;
    if (c.world.atlas?.factions[houseKey]) {
      const link=el("button","atlas-btn","House history ›");
      link.onclick=()=>openAtlasHistory(houseKey,refresh);
      body.appendChild(link);
    }
    // Keep the canvas bounded even for ten millennia of ancestors.
    const bands = [...generations].sort((a,b)=>b[0]-a[0]);
    const pages = Math.ceil(bands.length/6);
    if (pages>1) {
      const nav=el("div","atlas-tools");
      const jump=(label,to)=>{
        const button=el("button","atlas-btn",label);
        button.disabled=to===page;
        button.onclick=()=>openFamilyTree(backFn,to);
        nav.appendChild(button);
      };
      jump("Founder",pages-1);
      jump("Older",Math.min(pages-1,page+1));
      jump("Newer",Math.max(0,page-1));
      jump("Today",0);
      body.appendChild(nav);
    }
    const chart = el("div", "pedigree");
    const connectors = el("canvas", "pedigree-lines");
    connectors.setAttribute("aria-hidden", "true");
    chart.appendChild(connectors);
    const cards = new Map();
    const labels = { "-1": "Parents", 0: "Your generation", 1: "Children", 2: "Grandchildren" };
    for (const [generation, members] of bands.slice(page*6,page*6+6).reverse()) {
      const group = el("section", "pedigree-generation");
      const label = labels[generation] || (generation < 0 ? `Ancestors · ${-generation} generations back` : `Descendants · Generation +${generation}`);
      group.appendChild(el("h3", "", label));
      const row = el("div", "pedigree-row");
      members.sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer));
      for (const node of members) {
        const realm = D.REALMS[node.realm]?.[0];
        const badges = [E.lifeStatus(node), realm,
          node.birthYear != null ? "Born "+node.birthYear : null,
          node.bodyRealm ? D.bodyRealmName(node.bodyRealm) : null,
          node.nobilityRank ? D.NOBILITY_RANKS[node.nobilityRank]?.name : null,
          node.imperialBlood ? "Imperial Blood · " + D.DYNASTIC_TRAIT.name : null].filter(Boolean);
        const links = [node.fatherId, node.motherId].filter(Boolean)
          .map(id => tree.nodes.find(person => person.id === id)?.name).filter(Boolean);
        const card = el("button", "pedigree-person" + (node.isPlayer ? " pedigree-player" : ""));
        card.innerHTML = `<strong>${escapeHtml(node.name)}</strong><span>${escapeHtml([node.kin, node.title, node.maidenSurname ? `née ${node.maidenSurname}` : null].filter(Boolean).join(" · "))}</span>
          ${links.length ? `<span>Child of ${escapeHtml(links.join(" & "))}</span>` : ""}
          <span class="pedigree-badges">${badges.map(badge => `<span>${escapeHtml(badge)}</span>`).join("")}</span>`;
        card.onclick = () => node.isPlayer ? openSheet(refresh) : openPerson(relatives.get(node.id) || node, refresh, !relatives.has(node.id));
        row.appendChild(card);
        cards.set(node.id, card);
      }
      group.appendChild(row);
      chart.appendChild(group);
    }
    body.appendChild(chart);
    const draw = () => {
      const frame = chart.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      connectors.width = Math.ceil(frame.width * scale);
      connectors.height = Math.ceil(frame.height * scale);
      const ctx = connectors.getContext("2d");
      ctx.scale(scale, scale);
      ctx.strokeStyle = "rgba(202, 162, 87, .55)";
      ctx.lineWidth = 1.5;
      for (const node of tree.nodes) {
        if (!cards.has(node.id)) continue;
        const child = cards.get(node.id).getBoundingClientRect();
        for (const parentId of [node.fatherId, node.motherId]) {
          if (!cards.has(parentId)) continue;
          const parent = cards.get(parentId).getBoundingClientRect();
          const x1 = parent.left + parent.width / 2 - frame.left;
          const x2 = child.left + child.width / 2 - frame.left;
          const y1 = parent.bottom - frame.top;
          const y2 = child.top - frame.top;
          const middle = (y1 + y2) / 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1, middle);
          ctx.lineTo(x2, middle);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    };
    const observer = new ResizeObserver(draw);
    observer.observe(chart);
    state.mgCleanup = () => observer.disconnect();
    sheetBack(backFn);
  });
}

function openPerson(n, backFn = openPeople, archived = false) {
  const c = state.c;
  const isChild = ["Son", "Daughter", "Grandson", "Granddaughter"].includes(E.familyRelation(n));
  if (n.alive && !isChild && !archived && (!L.isKinUnionKin(n) || n.age != null)) E.ensureNpcProfile(n, state.rng);   // normalize older-save / event NPCs
  openOverlay(n.name, body => {
    if (archived || !n.alive) {
      body.appendChild(infoRows([
        ["Relation", relLabel(n)], ["Status", E.lifeStatus(n)],
        ["Realm", D.REALMS[n.realm || 0][0]],
        ...(E.resolveTitle(c, n) ? [["Title", E.resolveTitle(c, n)]] : []),
        ...(n.maidenSurname ? [["Maiden surname", n.maidenSurname]] : []),
      ]));
      sheetBack(() => backFn());
      return;
    }
    const rootName = k => { const r = D.ROOT_TYPES.find(x => x[0] === k); return r ? r[1] : "—"; };
    const physName = k => { const p = D.PHYSIQUES.find(x => x[0] === k); return p && k !== "ordinary" ? p[1] : null; };
    const hidden = n._awakened === false || (isChild && !n._awakened);   // a child's talent is a mystery until the Awakening
    const cult = [];
    if (n.geno && !hidden) {
      cult.push(["Body Realm", D.bodyRealmName(n.bodyRealm || 0), "body"], ...martialRows(n, true));
      cult.push(["Spiritual Root", rootName(n.geno.rootKey), "root", `root:${n.geno.rootKey}`]);
      const ph = physName(n.physiqueKey || n.geno.physiqueKey); if (ph) cult.push(["Physique", ph, "physique", `physique:${n.physiqueKey || n.geno.physiqueKey}`]);
      {
        const pot = Number.isFinite(n.geno.potential) ? n.geno.potential : E.genomeQuality(n.geno);
        cult.push(["Genetic Potential", `${pot}/100 · ${D.geneticPotentialLabel(pot)}`]);
        const traits = E.inheritedTraits(n.geno).filter(t => t !== rootName(n.geno.rootKey) && t !== ph);
        if (traits.length) cult.push(["Inherited Traits", traits.join(", ")]);
      }
    } else if (hidden) {
      cult.push(["Spiritual Root", "Unrevealed (awakens at 6)", "root"]);
      cult.push(["Genetic Potential", "Unrevealed until the Awakening"]);
    }
    if (n.realm != null && !hidden) cult.push(["Realm", `${E.npcRealmName(n)} (${D.REALMS[n.realm][1]})`, "realm"]);
    if (n.techniques && n.techniques.length > 1 && !hidden) {
      const arts = n.techniques.filter(t => t !== "basic_breathing").map(t => D.TECHNIQUES[t][0]);
      if (arts.length) cult.push(["Arts", arts.join(", ")]);
    }
    if (n.power && !isChild) cult.push(["Power", Math.floor(n.power), "power"]);
    {
      const nm = E.methodOf(n.methodKey);
      if (nm && !hidden) {
        const comp = E.npcMethodCompatibility(n, nm.key);
        cult.push(["Cultivation Method", `${nm.name} (${nm.cn}) · ${D.METHOD_TIERS[nm.tier].name} · ${comp.label} · ×${E.npcMethodSpeedMult(n).toFixed(2)} pace`, "cultivationMethod"]);
      } else if (!hidden && !E.isMortalNpc(n) && n.geno && n.geno.rootKey !== "none") {
        cult.push(["Cultivation Method", "None learned", "cultivationMethod"]);
      }
    }
    if (n.geno && !hidden) cult.push(["Realm Ceiling", npcCeilingText(n)]);
    if (!hidden) {
      const destiny = D.DESTINY_BY_KEY[n.geno?.destinyKey];
      if (destiny) cult.push(["Innate Destiny", `${destiny.name} (${destiny.cn})`]);
      const star = D.CONSTELLATION_BY_KEY[n.natalConstellation];
      if (star) cult.push(["Natal Star", star.name]);

      if (n.weaponType) cult.push(["Weapon", `${D.ARTIFACT_BY_KEY[n.weaponKey]?.[1] || "Equipped weapon"} · ${D.WEAPON_TYPES[n.weaponType]?.name}`, "weapon"]);
    }
    const peerage = D.NOBILITY_RANKS[n.nobilityRank || 0];
    const imperial = n.imperialBlood || (!hidden && n.geno?.imperialBlood);
    const seat = E.imperialPosition(c, n);
    if (seat) cult.push(["Imperial Court", seatLabel(seat), "nobility"]);
    if (peerage.rank || imperial) cult.push(["Peerage", peerageLabel(peerage.rank, imperial, false, false, n), "nobility"]);
    const house = n.married ? n.clanName : D.RIVAL_CLAN_BY_KEY[n.clanKey]?.name || n.clanName;
    if (house) cult.push(["Clan", `${house} · ${D.clanRankName(n.clanRank, n.sex)} · ${n.clanContrib || 0} contribution`, "clanRank"]);
    const ageVal = isChild ? L.childAge(c, n) : n.age;
    const pSub = { ...n, age: ageVal };
    const pDesc = describePortrait(pSub);
    const visage = el("div", "dossier-visage");
    visage.appendChild(el("div", "dossier-art", renderDynamicPortrait(pDesc, n.name)));
    visage.insertAdjacentHTML("beforeend", portraitTraitsHtml(pDesc));
    body.appendChild(visage);
    const ageRow = (ageVal != null && ageVal >= 0)
      ? [["Age", `${ageVal}${!isChild && n.maxAge ? ` · lifespan ~${n.maxAge}` : ""}`]] : [];
    body.appendChild(infoRows([
      ["Relation", relLabel(n) + (E.isCompanion(n) && n.married ? " (married)" : "")], ["Feeling", `${E.npcStatus(n)} (${n.affinity >= 0 ? "+" : ""}${n.affinity})`],
      ...ageRow,
      ...(n.parent ? [["Parent", n.parent]] : []),
      ...cult,
      ...(E.displayOccupation(c, n) ? [["Occupation", E.displayOccupation(c, n)]] : []),
    ]));
    // Their own eight-tier attributes, once their talent is known (a child's is a
    // mystery until the Awakening; a babe has no profile to read yet).
    if (n.geno && !hidden && !(isChild && (n.realm == null))) {
      body.appendChild(el("div", "section-h", "Attributes"));
      body.appendChild(infoRows(npcAttrRows(n)));
    }
    if (L.kinUnionAllowed(c, n) && (E.isCompanion(n) || !L.courtshipBlock(c, n))) {
      const risk = Math.round(100 * L.kinUnionRisk(c, n));
      const trait = E.hasDragonConcord(c) || E.hasDragonConcord(n);
      body.appendChild(infoRows([["Inherited penalty risk", risk + "% per child" +
        (trait ? " · " + D.DYNASTIC_TRAIT.name : ""), trait ? "concord" : "bloodline", "guide_kin_unions"]]));
    }
    const mkActBtn = (act) => {
      const b = el("button", "mbtn full"); b.innerHTML = `${escapeHtml(act.label)}<small>${deedTag("social")}</small>`;
      applySplashBtn(b, act.id === "teachmethod" ? "deed_breathing_art" : act.id);
      b.onclick = () => {
        if (act.id === "teach") { openTeachPicker(n); return; }   // picker spends the deed on teach
        if (act.id === "spar") {  // a friendly, non-lethal bout — fought in the combat menu
          if (!ageAllows("spar") || !useAction("social")) return;
          const enemy = C.makeEnemyFromNpc(c, n, state.rng, { reward: 0 });
          logMessages([`You square off against ${n.name} for a friendly spar. (non-lethal)`]);
          startBattle(enemy, { title: `Spar · ${n.name}`, nonLethal: true, noSpoils: true }, (outcome) => {
            if (state.c.alive) {
              c.happiness = Math.min(100, c.happiness + 2);
              if (outcome === "win") { n.affinity = Math.min(100, n.affinity + state.rng.randint(2, 6)); logMessages([`You best ${n.name} in the friendly bout; they respect you for it.`]); }
              else if (outcome === "lose" || outcome === "yield") { n.affinity = Math.max(-100, n.affinity + state.rng.randint(-3, 2)); logMessages([`${n.name} gets the better of you. Humbling, but instructive.`]); }
              logMessages(E.sparReward(c, state.rng, outcome));
            }
            renderProfile(); if (!state.c.alive) checkDeath(); else openPerson(n, backFn);
          });
          return;
        }
        if (act.id === "duel") {  // an interactive duel to the finish
          if (n.role === "nemesis") { doNemesisReckoning(n); return; }
          if (!ageAllows("duel") || !useAction("social")) return;
          const enemy = C.makeEnemyFromNpc(c, n, state.rng, { reward: (c.realm + 1) * 6 });
          logMessages([`You challenge ${n.name} to settle things with qi and steel!`]);
          startBattle(enemy, { title: `Duel · ${n.name}`, map: "ring", solo: true }, outcome => {
            if (c.alive && outcome === "win") {
              n.alive = false;
              const succession = E.resolveImperialSuccession(c, n, state.rng);
              if (succession) logMessages([succession]);
              logMessages([`You defeat ${n.name} and end the feud for good.`]);
            }
            renderProfile(); if (!c.alive) checkDeath(); else openPeople();
          });
          return;
        }
        // Ending a bond is hard to undo: show what will happen and ask first.
        const sv = L.severance(c, n);
        if (sv && sv.id === act.id && !act._confirmed) {
          confirmStep(act.label, sv.lines, act.label, "this cannot easily be undone",
            () => { act._confirmed = true; try { b.onclick(); } finally { act._confirmed = false; } }, () => openPerson(n, backFn), { danger: true });
          return;
        }
        // A request on cooldown (or one the relative cannot grant) is explained without spending a deed.
        const blocked = L.relationActionBlock(c, n, act.id);
        if (blocked) { logMessages([blocked]); toast([blocked]); renderProfile(); openPerson(n, backFn); return; }
        if (!useAction("social")) return;
        const res = L.doRelationAction(c, n, act.id, state.rng);
        logMessages(res); renderProfile();
        if (act.id === "audience" || act.id === "enfeoff") save();
        if (!c.alive) { closeOverlay(); checkDeath(); return; }
        if (!n.alive) { closeOverlay(); openPeople(); return; }
        if (!c.relationships.some(r => E.sameNpc(r, n))) { openPeople(); toast(res); return; }   // a bond severed
        openPerson(n, backFn); toast(res);
      };
      return b;
    };
    // Group the available actions into tidy sections so a long relationship menu
    // reads at a glance, rather than as one undifferentiated wall of buttons.
    const acts = L.relationActions(c, n), placed = new Set();
    for (const cat of REL_ACTION_CATS) {
      const group = cat.ids.map(id => acts.find(a => a.id === id)).filter(Boolean);
      if (!group.length) continue;
      body.appendChild(el("div", "section-h", cat.label));
      for (const act of group) { placed.add(act.id); body.appendChild(mkActBtn(act)); }
    }
    const rest = acts.filter(a => !placed.has(a.id));
    if (rest.length) { body.appendChild(el("div", "section-h", "Other")); for (const act of rest) body.appendChild(mkActBtn(act)); }
    // Wave 6 Dao Companion Dual-Cultivation & Resonance (道侣双修)
    if (n.alive && E.isCompanion(n)) {
      const resRank = E.companionResonanceOf(c, n);
      body.appendChild(el("div", "section-h", `Dao Companion Resonance 道侣双修 · Rank ${resRank}/5`));
      const canDual = c.lastDualCultivationAge !== c.age;
      const dbtn = el("button", "mbtn full" + (canDual ? " primary" : ""));
      dbtn.innerHTML = `Dual Cultivate 双修合道<small>${canDual ? `1/yr · mutual Qi &amp; Dao Heart · −Haze${resRank >= 3 ? " · Battle Shield active!" : " · Rank 3 unlocks Battle Resonance Shield"}` : "already shared dual cultivation this year"}</small>`;
      applySplashBtn(dbtn, "deed_dual_cultivate");
      dbtn.disabled = !canDual;
      dbtn.onclick = () => { logMessages(E.dualCultivate(c, n, state.rng)); renderProfile(); save(); openPerson(n, backFn); };
      body.appendChild(dbtn);
    }
    const favorAmt = Math.floor((n.nid != null ? E.npcByNid(c, n.nid)?.favor : n.favor) || n.favor || 0);
    if (favorAmt >= 1 && n.alive) {
      body.appendChild(el("div", "section-h", `Favors Owed 人情 · ${favorAmt}`));
      const fg = leafGrid(body);
      fg.mk("Call for Defense 助阵", "guard against ambushes", () => { logMessages(E.callFavor(c, n, "defense", state.rng)); renderProfile(); openPerson(n, backFn); });
      fg.mk("Call for Delve 同行", "aid your next ruin delve", () => { logMessages(E.callFavor(c, n, "delve", state.rng)); renderProfile(); openPerson(n, backFn); });
      if ((c.feuds || []).some(f => !f.resolved && !f.settled)) {
        fg.mk("Mediate Blood-Feud 调解", "persuade an avenger to stand down", () => { logMessages(E.callFavor(c, n, "mediate", state.rng)); renderProfile(); openPerson(n, backFn); }, { full: true });
      }
    }
    const back = el("button", "mbtn full"); back.innerHTML = "‹ Back"; back.onclick = () => backFn(); body.appendChild(back);
    sheetBack(() => backFn());
  });
}

// A world denizen — a population NPC you don't personally know. Tapping the row
// opens a read-only dossier (you have no relationship actions with a stranger).
const DENIZEN_ROLE_LABEL = { sectmaster: "Sect Master", elder: "Elder", disciple: "Sect Disciple", rogue: "Rogue Cultivator", genius: "Wandering Genius", world: "Cultivator", scholar: "Academy Scholar", recluse: "Recluse", mortal: "Mortal" };
// A small badge telling the realm's mortal majority apart from its rare cultivators.
const kindBadgeHtml = n => E.isMortalNpc(n)
  ? `<span class="kind-badge mortal" title="A mortal — no qi, no realm">凡 Mortal</span>`
  : `<span class="kind-badge cultivator" title="A cultivator">修 Cultivator</span>`;
// How an NPC-to-NPC bond reads in a dossier's Ties (缘) list.
const BOND_LABEL = {
  rival: { label: "Rival", glyph: "fist", tint: "" }, nemesis: { label: "Sworn enemy", glyph: "flame", tint: "tint-jade" },
  sworn: { label: "Sworn kin", glyph: "couple", tint: "tint-gold" }, lover: { label: "Dao-companion", glyph: "heart", tint: "tint-gold" },
  spouse: { label: "Wedded", glyph: "heart", tint: "tint-gold" }, master: { label: "Master", glyph: "lotus", tint: "tint-gold" },
  disciple: { label: "Disciple", glyph: "lotus", tint: "" },
};
// The five attributes, as [field, label, tier-name key], for NPC dossiers.
const NPC_ATTRS = [["comprehension", "Comprehension", "comprehension"], ["constitution", "Constitution", "constitution"],
  ["soul", "Soul Sense", "soul"], ["luck", "Fortune", "luck"], ["charm", "Charm", "charm"]];
// An NPC's effective (realm-raised) attribute rows, each with its eight-tier banner.
function npcAttrRows(n) {
  return NPC_ATTRS.map(([field, label, attr]) => {
    const v = E.npcAttr(n, field), t = D.attrTier(attr, v, n.age);
    return [label, `${v} · ${t.name} (${t.idx + 1}/${t.of})`, attr];
  });
}
function denizenRow(n) {
  const mortal = E.isMortalNpc(n);
  const row = el("div", "listrow" + (mortal ? " mortal-row" : ""));
  const sub = mortal
    ? `${n.occupation || "Commoner"}${n.age != null ? ` · age ${n.age}` : ""}`
    : `${(n.demonic ? "☄ " : "") + (E.resolveTitle(state.c, n) || DENIZEN_ROLE_LABEL[n.role] || "Cultivator")} · ${E.npcRealmName(n)}${n.age != null ? ` · age ${n.age}` : ""}`;
  row.innerHTML = `<div class="lr-ava ${n.demonic ? "tint-jade" : n.sectKey ? "tint-gold" : ""}">${portraitForNpc(n, n.name, "", { compact: true })}</div><div class="lr-main">
    <div class="lr-title">${escapeHtml(n.name)} ${kindBadgeHtml(n)}</div><div class="lr-sub">${escapeHtml(sub)}</div></div>`;
  row.onclick = () => openDenizen(n);
  return row;
}
function openDenizen(n, backFn = closeOverlay) {
  const c = state.c;
  const rootName = k => { const r = D.ROOT_TYPES.find(x => x[0] === k); return r ? r[1] : "—"; };
  openOverlay(n.name, body => {
    const dDesc = describePortrait(n);
    const visage = el("div", "dossier-visage");
    visage.appendChild(el("div", "dossier-art", renderDynamicPortrait(dDesc, n.name)));
    visage.insertAdjacentHTML("beforeend", portraitTraitsHtml(dDesc));
    body.appendChild(visage);
    const arts = (n.techniques || []).filter(t => t !== "basic_breathing").map(t => D.TECHNIQUES[t][0]);
    const tmp = D.temperamentOf(E.npcTemperament(n));
    const rows = [
      ["Body Realm", D.bodyRealmName(n.bodyRealm || 0), "body"],
      ...martialRows(n, true),
      ...(E.hasDragonConcord(n) ? [["Dynastic trait", D.DYNASTIC_TRAIT.name, "concord", "guide_kin_unions"]] : []),
      ["Kind", E.isMortalNpc(n) ? `Mortal 凡人 · ${n.occupation || "Commoner"}` : "Cultivator 修士"],
      ["Standing", (n.demonic ? "☄ " : "") + (E.resolveTitle(c, n) || DENIZEN_ROLE_LABEL[n.role] || "Cultivator")],
      ...(n.sectKey ? [["Sect", D.SECT_BY_KEY[n.sectKey][1].split(" (")[0]]] : []),
      ["Realm", `${E.npcRealmName(n)} (${D.REALMS[n.realm][1]})`, "realm"],
      ...(n.age != null ? [["Age", `${n.age} · lifespan ~${n.maxAge}`]] : []),
      ["Spiritual Root", n.geno ? rootName(n.geno.rootKey) : "—", "root", n.geno ? `root:${n.geno.rootKey}` : null],
      ["Temperament", `${tmp.name} (${tmp.cn})`, "charm"],
      ...(arts.length ? [["Arts", arts.join(", ")]] : []),
      ["Power", Math.floor(n.power || E.npcPower(n)), "power"],
      ...(E.npcRenown(n) > 0 ? [["Renown 名望", E.npcRenown(n), "fortune"]] : []),
    ];
    body.appendChild(infoRows(rows));
    if (n.demonic) body.appendChild(el("p", "note", "☄ Fallen to the demon path — a terror of the realm, hunted by the righteous."));
    body.appendChild(el("p", "note", tmp.blurb));
    body.appendChild(el("div", "section-h", "Attributes"));
    body.appendChild(infoRows(npcAttrRows(n)));
    // A cultivator's tally of deeds and the web of bonds they have woven.
    const d = E.npcDeeds(n);
    if (d.wins || d.losses || d.kills)
      body.appendChild(infoRows([["Duels won / lost", `${d.wins} / ${d.losses}`], ...(d.kills ? [["Lives taken", d.kills]] : [])]));
    const ties = E.npcBonds(c, n);
    if (ties.length) {
      body.appendChild(el("div", "section-h", `Ties 缘 · ${ties.length}`));
      for (const t of ties.slice(0, 8)) {
        const row = el("div", "listrow");
        row.innerHTML = `<div class="lr-ava ${BOND_LABEL[t.kind] ? BOND_LABEL[t.kind].tint : ""}">${portraitForNpc(t.npc, t.npc.name, "", { compact: true })}</div><div class="lr-main">
          <div class="lr-title">${escapeHtml(t.npc.name)}</div><div class="lr-sub">${BOND_LABEL[t.kind] ? BOND_LABEL[t.kind].label : t.kind} · ${E.npcRealmName(t.npc)}</div></div>`;
        row.onclick = () => openDenizen(t.npc);
        body.appendChild(row);
      }
    }
    const courtActions = L.relationActions(c, n).filter(a => a.id === "audience" || a.id === "enfeoff");
    for (const action of courtActions) {
      const group = REL_ACTION_CATS.find(category => category.ids.includes(action.id));
      body.appendChild(el("div", "section-h", group.label));
      leafGrid(body).mk(action.label, "Imperial Court", () => {
        if (!useAction("social")) return;
        const res = L.doRelationAction(c, n, action.id, state.rng);
        logMessages(res);
        renderProfile();
        save();
        openDenizen(n, backFn);
        toast(res);
      }, { full: true });
    }
    if (n.demonic && n.alive && n.home === c.location && isCultivator(c)) {
      leafGrid(body).mk("Slay the Demon 除魔", "Lethal battle · 1 Pursuit deed", () => doSlayDemon(n), { full: true, deed: "act" });
    }
    const acts = L.denizenActions(c, n);
    body.appendChild(el("p", "note", acts.length
      ? "A cultivator of the realm, dwelling where you now stand. Seek them out and they may enter your life — as a friend, a rival, even a master — or cross blades to make your name."
      : "A cultivator of the wider realm, walking their own road. Travel to where they dwell to seek them out, or test yourself against the realm's strongest on the Heaven Board."));
    { const young = L.denizenAgeBlock(c, n); if (young && n.home === c.location) body.appendChild(el("p", "note", `🔒 ${escapeHtml(young)}`)); }
    for (const act of acts) {
      const b = el("button", "mbtn full"); b.innerHTML = `${escapeHtml(act.label)}<small>${deedTag("social")}</small>`;
      applySplashBtn(b, act.id === "teachmethod" ? "deed_breathing_art" : act.id);
      b.onclick = () => {
        if (act.id === "challenge") {
          if (!ageAllows("duel") || !useAction("social")) return;
          const enemy = C.makeEnemyFromNpc(c, n, state.rng, { reward: (c.realm + 1) * 6 });
          logMessages([`You bar ${n.name}'s path and call them to a duel before the watching realm!`]);
          startBattle(enemy, { title: `Duel · ${n.name}`, map: "ring", solo: true }, (outcome) => {
            if (state.c.alive) {
              if (outcome === "win") logMessages(L.defeatDenizen(c, n, state.rng));
              else { c.reputation = Math.max(-200, c.reputation - 2); logMessages([`${n.name} gets the better of the bout and walks on. (−Reputation)`]); }
            }
            renderProfile(); if (!state.c.alive) checkDeath(); else closeOverlay();
          });
          return;
        }
        if (!useAction("social")) return;
        const res = act.id === "recruit" ? L.recruitDenizen(c, n, state.rng) : L.acquaintDenizen(c, n, state.rng);
        logMessages(res); renderProfile();
        if (c.relationships.includes(n)) openPerson(n);   // they joined your life — hand off
        else openDenizen(n, backFn);
        toast(res);
      };
      body.appendChild(b);
    }
    sheetBack(backFn);
  });
}

function renderTechniques(body, refresh) {
  const c = state.c;
  const skills = c.techniques.map(t => ({ t, s: Object.values(C.SKILLS).find(x => x.tech === t) })).filter(o => o.s);
  for (const ct of (c.customTechs || [])) if (ct.skill) skills.push({ t: ct.key, s: ct.skill, forged: true });
  if (!skills.length) { body.appendChild(el("p", "note", "You have learned no combat techniques yet. Find manuals in ruins, from masters, the sect store — or forge your own from the Cultivate tab.")); return; }
  body.appendChild(el("p", "note", "Using a technique in battle deepens its mastery, raising its power. Drill an art for 1 Cultivation deed to raise its mastery. ✦ marks an art you forged yourself."));
  for (const { t, s, forged } of skills) {
    const pts = (c.mastery && c.mastery[t]) || 0;
    const rank = D.masteryRank(pts), next = D.masteryNext(pts);
    const pctTo = next ? clampPct(pts - rank[1], next[1] - rank[1]) : 100;
    const eff = s.type === "heal" ? `heal ${Math.round(s.heal * 100)}%+` : s.type === "defend" ? "shield" : `${Math.round(s.dmg * 100)}% power dmg`;
    const row = el("div", "listrow");
    row.innerHTML = `<div class="lr-ava">${techIconHtml(s)}</div><div class="lr-main">
      <div class="lr-title">${escapeHtml(s.name)}${forged ? " ✦" : ""} <span class="lr-sub" style="display:inline">· ${rank[0]} (+${Math.round(rank[2] * 100)}%)</span> ${techWeaponBadge(c, t, s)}</div>
      <div class="lr-sub">${deedTag("cult")} · ${eff}${s.qi ? ` · ⊙${s.qi} qi` : " · free"}${next ? ` · ${pts}/${next[1]} → ${next[0]}` : " · perfected"}</div>
      <div class="affbar"><div style="width:${pctTo}%;background:var(--gold2)"></div></div></div>`;
    applySplashRow(row, "deed_drill_art");
    row.onclick = () => runTimed(() => L.trainTechnique(c, state.rng, t), "cult", { stay: refresh });
    body.appendChild(row);
  }
}
// The Daos: review each comprehended Law, its tier of insight and battle
// manifestation, and choose where to focus your meditation.
function renderDaos(body) {
  const c = state.c;
  E.ensureDaos(c);
  const actions = leafGrid(body);
  actions.mk("Comprehend the Dao", E.canMeditate(c) ? "seek or deepen a Law" : "needs Nascent Soul",
    () => runTimed(() => E.meditate(c, state.rng, 1), "cult", { stay: () => openCultivate("Daos") }),
    { full: true, disabled: !E.canMeditate(c), deed: "cult", splash: "deed_comprehend_dao" });
  body.appendChild(el("p", "note", "A comprehended Dao deepens through four tiers — 初窥 → 小成 → 大成 → 圆满 — each scaling its bonuses, and from Great Mastery (大成) manifesting in battle. All known Laws remain active. Focus only selects what you study."));
  body.appendChild(infoRows([["Combined Dao power bonus", "+" + (E.daoPowerBonus(c) * 100).toFixed(1) + "%"]]));
  const target = E.meditationTarget(c);
  const thr = target ? (target.mode === "deepen" ? E.daoDeepenThreshold(c, target.key) : E.daoInsightThreshold(c)) : 1;
  if (target) progress(body, target.mode === "deepen" ? `Deepening the ${D.DAO_BY_KEY[target.key][1].split(" (")[0]}` : "Seeking a new Dao", c.daoInsight || 0, thr, "dao");

  // A row to focus on seeking an entirely new Dao.
  const newFocused = !c.daoFocus && E.canComprehend(c);
  if (E.canComprehend(c)) {
    const r = el("div", "listrow" + (newFocused ? " bound" : ""));
    r.innerHTML = `<div class="lr-ava">☯</div><div class="lr-main">
      <div class="lr-title">Seek a New Dao${newFocused ? " · focused" : ""}</div>
      <div class="lr-sub">${D.DAOS.length - c.daos.length} Law${D.DAOS.length - c.daos.length === 1 ? "" : "s"} yet unknown to you</div></div>`;
    r.onclick = () => { c.daoFocus = null; save(); openCultivate("Daos"); };
    body.appendChild(r);
  }

  if (!c.daos.length) { body.appendChild(el("p", "note", "You have comprehended no Dao yet. Meditate to glimpse your first Law.")); return; }
  for (const k of c.daos) {
    const dao = D.DAO_BY_KEY[k], lvl = E.daoTierOf(c, k);
    const focused = c.daoFocus === k;
    const atMax = lvl >= D.DAO_MAX_TIER;
    const pBon = Math.round(dao[2] * D.daoTierFactor(lvl) * 100);
    const bBon = Math.round(dao[3] * D.daoTierFactor(lvl) * 100);
    const manifest = lvl >= 3 && D.DAO_MANIFEST[k] ? D.DAO_MANIFEST[k] : (D.DAO_MANIFEST[k] ? `Manifests in battle at Great Mastery — ${D.DAO_MANIFEST[k]}` : "");
    const r = el("div", "listrow" + (focused ? " bound" : ""));
    r.innerHTML = `<div class="lr-ava">☯</div><div class="lr-main">
      <div class="lr-title">${escapeHtml(dao[1])} <span class="lr-sub" style="display:inline">· ${D.daoTierLabel(lvl)}</span></div>
      <div class="lr-sub">+${pBon}% power · +${bBon}% breakthrough${atMax ? " · 圆满" : focused ? " · focused" : ""}</div>
      ${manifest ? `<div class="lr-sub" style="opacity:.85">${escapeHtml(manifest)}</div>` : ""}
      <div class="affbar"><div style="width:${(lvl / D.DAO_MAX_TIER) * 100}%;background:var(--gold2)"></div></div></div>`;
    if (!atMax) r.onclick = () => { c.daoFocus = k; save(); openCultivate("Daos"); };
    body.appendChild(r);
  }
}

// Compute crisp stage progress for a saga from Ev.ARC_META safely.
function sagaProgress(s) {
  const stages = Ev.ARC_META?.[s.id]?.stages || {};
  const keys = Object.keys(stages).map(Number).filter(n => Number.isFinite(n) && n > 0 && n < 99);
  const linear = keys.filter(n => n < 10);
  const maxActive = linear.length ? Math.max(...linear) : 1;
  const total = maxActive + 1;
  const isBranch = (s.stage || 1) >= 10;
  const cur = isBranch ? Math.min(maxActive, 2) : Math.max(1, Math.min(maxActive, s.stage || 1));
  return { cur, total, pct: Math.round((cur / total) * 100), isBranch };
}

// The Sagas screen: the multi-year storylines you are living through, where each
// stands, and the sagas you have already brought to a close in this life.
function openSagas() {
  const c = state.c;
  openOverlay("Sagas 机缘", body => {
    const active = Ev.activeSagas(c), resolved = Ev.resolvedSagas(c);
    const totalSagas = Object.keys(Ev.ARC_META || {}).length || (active.length + resolved.length);
    const touched = active.length + resolved.length;

    const census = el("div", "realm-census saga-census");
    census.innerHTML = `<div class="rc-stat"><span class="rc-val">${active.length}</span><span class="rc-lbl">Active</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${resolved.length}</span><span class="rc-lbl">Resolved</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${touched}<small>/${totalSagas}</small></span><span class="rc-lbl">Threads</span></div>`;
    body.appendChild(census);

    body.appendChild(el("p", "note", "The great threads of your fate — sagas that play out over years. Some find you when the time is right; others your own deeds set in motion. Each unfolds beat by beat, and the choices you make turn them."));
    if (!active.length && !resolved.length) {
      body.appendChild(el("p", "note", "No saga has yet taken hold of your life. Walk the world, win and lose, love and cultivate — and the threads of fate will find you in time."));
      return;
    }

    let filter = "all";
    const listWrap = el("div", "ui-list-wrap");
    const renderSagas = () => {
      listWrap.innerHTML = "";
      const showActive = filter === "all" || filter === "active";
      const showResolved = filter === "all" || filter === "resolved";
      if (showActive && active.length) {
        listWrap.appendChild(el("div", "section-h", `Unfolding (${active.length})`));
        for (const s of active) {
          const p = sagaProgress(s);
          const badgeTxt = `Stage ${p.cur}/${p.total}${p.isBranch ? " · Branch" : ""}`;
          const r = el("div", "saga-card");
          r.innerHTML = `${eventSplashHtml(s.id, "", "saga-splash")}<div class="saga-body">
            <div class="saga-head">
              <div class="lr-title">${escapeHtml(s.name)} <span class="lr-sub" style="display:inline">· ${escapeHtml(s.cn)}</span></div>
              <span class="saga-stage-badge">${escapeHtml(badgeTxt)}</span>
            </div>
            <div class="lr-sub">${escapeHtml(s.text)}</div>
            <div class="saga-prog-row">
              <div class="saga-prog-track"><div class="saga-prog-fill" style="width:${p.pct}%"></div></div>
              <span class="saga-years">${s.years === 0 ? "begun this year" : `${s.years}y along`}</span>
            </div></div>`;
          listWrap.appendChild(r);
        }
      }
      if (showResolved && resolved.length) {
        const renderResolvedRows = w => {
          for (const s of resolved) {
            const r = el("div", "listrow saga-resolved-row");
            r.innerHTML = `<div class="lr-ava tint-gold" style="opacity:.75">✓</div><div class="lr-main">
              <div class="saga-head">
                <div class="lr-title" style="opacity:.82">${escapeHtml(s.name)} <span class="lr-sub" style="display:inline">· ${escapeHtml(s.cn)}</span></div>
                <span class="saga-stage-badge done">Resolved</span>
              </div>
              <div class="lr-sub">A saga brought to its close.</div></div>`;
            w.appendChild(r);
          }
        };
        if (filter === "resolved") {
          listWrap.appendChild(el("div", "section-h", `Resolved (${resolved.length})`));
          renderResolvedRows(listWrap);
        } else {
          collapsibleSection(listWrap, "Resolved", "sagas.resolved", renderResolvedRows, { count: resolved.length, startCollapsed: active.length > 0 });
        }
      }
    };

    if (active.length && resolved.length) {
      const pills = pillBar(body, "Filter sagas", [
        { key: "all", label: "All", count: touched },
        { key: "active", label: "Unfolding", count: active.length },
        { key: "resolved", label: "Resolved", count: resolved.length },
      ], filter, next => { filter = next; pills.update(filter); renderSagas(); });
    }
    body.appendChild(listWrap);
    renderSagas();
  });
}

// Forge an original technique from your element and insight — costly and uncertain.
function openForgeTech() {
  const c = state.c;
  const elems = ["none", ...((c.root && c.root.elements) || [])];
  const styles = Object.keys(E.FORGE_STYLES);
  const sel = { element: elems.length > 1 ? elems[1] : "none", style: "strike", name: "" };
  openOverlay("Forge Your Own Art 创功", body => {
    const [ok, reason] = E.canForgeTech(c);
    if (!ok) { body.appendChild(el("p", "note", reason)); sheetBack(() => openCultivate("Arts & Forge")); return; }
    const render = () => {
      body.innerHTML = "";
      body.appendChild(el("p", "note", `Weave qi into a shape no manual holds; its power grows with your Comprehension, Soul Sense and realm, and may collapse if your insight falls short. You hold ${c.spiritStones} stones · ${c.herbs} herbs · ${(c.customTechs || []).length}/${E.forgeTechCap(c)} forged arts.`));
      const nm = el("input", "txtfield"); nm.type = "text"; nm.placeholder = "Name your art (or leave it nameless)"; nm.maxLength = 30; nm.value = sel.name;
      nm.oninput = () => { sel.name = nm.value; };
      body.appendChild(nm);
      const seg = (label, opts, cur, key, fmt) => {
        body.appendChild(el("div", "cr-label", label));
        const rowEl = el("div", "seg"); rowEl.style.flexWrap = "wrap"; rowEl.style.gap = "6px";
        for (const o of opts) { const b = el("button"); b.className = cur === o ? "on" : ""; b.textContent = fmt ? fmt(o) : o; b.onclick = () => { sel[key] = o; render(); }; rowEl.appendChild(b); }
        body.appendChild(rowEl);
      };
      seg("Element", elems, sel.element, "element", o => o === "none" ? "Neutral" : o);
      seg("Form", styles, sel.style, "style", o => E.FORGE_STYLES[o].label);
      const s = E.forgeTechSpec(c, sel.element, sel.style, sel.name);
      const eff = s.skill.type === "heal" ? `heals ${Math.round(s.skill.heal * 100)}% +cleanse` : s.skill.type === "defend" ? `shield ${Math.round(s.skill.shield * 100)}% +regen` : `${Math.round(s.skill.dmg * 100)}% power${s.skill.hits ? ` ×${s.skill.hits}` : ""}${s.skill.pierce ? ` · pierce ${Math.round(s.skill.pierce * 100)}%` : ""}`;
      const pv = el("div", "cr-preview");
      pv.appendChild(el("div", "cr-pv-top", `${techIconHtml(s.skill, "", "preview-art")}<b>${escapeHtml(s.name)}</b>${s.element ? ` · ${s.element}` : " · Neutral"} · ${E.FORGE_STYLES[sel.style].label} · tier ${s.tier}`));
      pv.appendChild(infoRows([
        ["In battle", `${eff} · ⊙${s.skill.qi} qi`],
        ["Passive", `+${Math.round(s.qiBonus * 100)}% qi-power, +${s.atkPct} attack`],
        ["Materials", `${s.stones} stones · ${s.herbs} herbs`],
        ["Success", `${Math.floor(s.chance * 100)}%${(c.root && c.root.elements && c.root.elements.includes(s.element)) ? " (attuned)" : ""}`],
      ]));
      body.appendChild(pv);
      const afford = c.spiritStones >= s.stones && c.herbs >= s.herbs;
      const forgeBtn = el("button", "mbtn full primary");
      forgeBtn.innerHTML = `Forge the Art<small>${afford ? `${deedTag("cult")} · ${Math.floor(s.chance * 100)}% · ${s.stones} stones, ${s.herbs} herbs` : "not enough materials"}</small>`;
      applySplashBtn(forgeBtn, "deed_forge_art");
      if (afford) forgeBtn.onclick = () => runTimed(() => E.forgeTech(c, state.rng, sel.element, sel.style, sel.name), "cult");
      else forgeBtn.disabled = true;
      body.appendChild(forgeBtn);
      sheetBack(() => openCultivate("Arts & Forge"));
    };
    render();
  });
}
function openFuseTech() {
  const c = state.c;
  const allTechs = [
    ...(c.techniques || []).filter(k => D.TECHNIQUES[k]).map(k => ({ key: k, name: D.TECHNIQUES[k][0], el: C.SKILLS[k]?.element || "" })),
    ...(c.customTechs || []).map(t => ({ key: t.key, name: t.name, el: (t.elements || [t.element]).filter(Boolean).join("/") })),
  ];
  let selA = allTechs[0]?.key || null;
  let selB = allTechs[1]?.key || null;
  openOverlay("Scripture Fusion 功法融合", body => {
    body.appendChild(el("p", "note", `Weave two mastered arts into a single composite Dao scripture carrying both elemental lineages (+18% power, dual elemental attunement). Slots used: <b>${(c.customTechs || []).length}/${E.forgeTechCap(c)}</b>.`));
    if (allTechs.length < 2) {
      body.appendChild(el("p", "note", "Master at least two techniques before attempting Scripture Fusion."));
      sheetBack(() => openCultivate("Arts & Forge"));
      return;
    }
    const nameIn = el("input", "txtfield");
    nameIn.type = "text"; nameIn.placeholder = "Name your fused scripture (optional)"; nameIn.maxLength = 32;
    body.appendChild(nameIn);
    body.appendChild(el("div", "section-h", "1. Primary Scripture 主功法"));
    const wrapA = el("div", "w3-pills"); body.appendChild(wrapA);
    body.appendChild(el("div", "section-h", "2. Secondary Scripture 辅功法"));
    const wrapB = el("div", "w3-pills"); body.appendChild(wrapB);
    const go = el("button", "mbtn full primary"); body.appendChild(go);
    const redraw = () => {
      wrapA.innerHTML = "";
      for (const t of allTechs) {
        const b = el("button", "pill-btn" + (selA === t.key ? " active" : ""), `${escapeHtml(t.name)}${t.el ? ` (${escapeHtml(t.el)})` : ""}`);
        b.onclick = () => { selA = t.key; if (selB === selA) selB = allTechs.find(x => x.key !== selA)?.key || null; redraw(); };
        wrapA.appendChild(b);
      }
      wrapB.innerHTML = "";
      for (const t of allTechs) {
        const b = el("button", "pill-btn" + (selB === t.key ? " active" : ""), `${escapeHtml(t.name)}${t.el ? ` (${escapeHtml(t.el)})` : ""}`);
        b.disabled = t.key === selA;
        b.onclick = () => { selB = t.key; redraw(); };
        wrapB.appendChild(b);
      }
      const valid = selA && selB && selA !== selB && c.realm >= 4 && (c.customTechs?.length || 0) < E.forgeTechCap(c);
      go.disabled = !valid;
      go.innerHTML = `Fuse Scriptures 融合功法<small>free · creates a permanent composite combat art</small>`;
      go.onclick = () => {
        logMessages(E.fuseTechniques(c, state.rng, selA, selB, nameIn.value.trim()));
        renderProfile(); openCultivate("Arts & Forge");
      };
    };
    redraw();
    sheetBack(() => openCultivate("Arts & Forge"));
  });
}
function openOwnSectLibrary() {
  const c = state.c;
  openOverlay("Sect Library 藏经阁", body => {
    if (!c.ownSect) { sheetBack(openSect); return; }
    const lib = E.sectLibrary(c);
    body.appendChild(el("p", "note", `Enshrine arts you have mastered in your sect's library; its disciples train in them for generations, lifting the sect's prestige and its might in war. The library adds <b>+${E.sectLibraryBonus(c.ownSect)}</b> prestige each year.`));
    if (lib.length) {
      body.appendChild(el("div", "section-h", "Enshrined Arts"));
      for (const e of lib) {
        const row = el("div", "listrow bound");
        row.innerHTML = `<div class="lr-ava">${icon("sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(e.name)}</div><div class="lr-sub">tier ${e.tier} · +${e.tier} prestige/year</div></div>`;
        body.appendChild(row);
      }
    }
    const avail = E.assignableSectTechs(c);
    body.appendChild(el("div", "section-h", "Arts You Can Enshrine"));
    if (!avail.length) { body.appendChild(el("p", "note", "You have no further arts to enshrine — learn or forge more.")); }
    for (const a of avail) {
      const row = el("div", "listrow");
      row.innerHTML = `<div class="lr-ava">${icon("sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(a.name)}${a.custom ? " ✦" : ""}</div><div class="lr-sub">tier ${a.tier} · enshrine for +${a.tier * 6} prestige now, +${a.tier}/year</div></div>`;
      row.onclick = () => { const res = E.assignSectTech(c, a.key); logMessages(res); renderProfile(); save(); openOwnSectLibrary(); toast(res); };
      body.appendChild(row);
    }
    sheetBack(openSect);
  });
}
// Build a small grid of leaf-action buttons (the classic mbtn). Returns the grid.
function leafGrid(body) {
  const grid = el("div", "menu-grid"); body.appendChild(grid);
  grid.mk = (l, s, h, opt = {}) => { const b = el("button", "mbtn" + (opt.full ? " full" : "") + (opt.primary ? " primary" : "")); b.innerHTML = `${l}<small>${opt.deed ? deedTag(opt.deed) + " · " : ""}${escapeHtml(s)}</small>`; if (opt.splash) applySplashBtn(b, opt.splash); if (opt.disabled) b.disabled = true; else b.onclick = h; grid.appendChild(b); return b; };
  return grid;
}
// Pursuits groups actions by purpose and keeps travel at the top.
function openActivities() {
  openOverlay("Pursuits", body => {
    const c = state.c;
    const ab = D.abodeAt(c.abode || 0);
    const noCraft = c.age < AGE_MIN.alchemy;
    const loc = W.currentLoc(c);
    const vein = W.veinInfoOf(loc);
    const gHere = E.gatheringAtLoc(c, loc.id);
    const carDest = c.caravan && W.locById(c, c.caravan.toId);
    const calHere = E.calamityAtLoc(c, loc.id);
    const calSpec = calHere && D.CALAMITY_BY_KEY[calHere.key];
    const lmSpec = loc.landmark && D.LANDMARK_BY_KEY[loc.landmark.key];
    const banner = el("div", "pursuits-location");
    const place = el("div", "location-name", `<strong>${escapeHtml(loc.name)}</strong><small>${DANGER_TIER(worldDanger(c))} · ${escapeHtml(W.typeOf(loc).label)} · ${escapeHtml(vein[2])}${lmSpec ? ` · ◈ ${escapeHtml(lmSpec.cn)}` : ""}${gHere ? ` · ✦ ${escapeHtml(gHere.name)}` : ""}${calSpec ? ` · ☄ ${escapeHtml(calSpec.name)}` : ""}${carDest ? ` · ⚑ Escort → ${escapeHtml(carDest.name)} (${c.caravan.hopsLeft})` : ""}</small>`);
    place.style.cursor = "pointer";
    place.title = "Inspect & shape this location";
    place.onclick = () => openLocationCard(loc.id);
    const map = el("button", "mbtn", "Map &amp; Travel");
    map.onclick = openWorldMap;
    banner.append(place, map);
    body.appendChild(banner);

    const explore = leafGrid(menuSection(body, "Explore & Fight"));
    explore.mk("Adventure", gHere ? `${gHere.name} · delve · abyssal chasm` : "wander · delve · abyssal chasm · duel", actAdventure, { full: true, primary: !!gHere });
    const training = leafGrid(menuSection(body, "Training & Craft"));
    training.mk("Training", "train · study · recover", actTrain);
    training.mk("Refine your Presence", c.age < AGE_MIN.mingle ? `from age ${AGE_MIN.mingle}` : "raise Charm",
      () => runTimed(() => L.refinePresence(c, state.rng), "social", { stay: openActivities }),
      { disabled: c.age < AGE_MIN.mingle, deed: "social", splash: "deed_refine_presence" });
    training.mk("Refine Pills", noCraft ? `from age ${AGE_MIN.alchemy}` : `${c.herbs} herbs · ancient formulas · flames`, openAlchemy, { disabled: noCraft });
    training.mk("Talismans & Arrays", noCraft ? `from age ${AGE_MIN.alchemy}` : `符阵 · scrolls · array ${Math.round(c.arraySkill || 0)}`, () => openTalismans("Talismans"), { disabled: noCraft });
    const estate = leafGrid(menuSection(body, "Estate & Market"));
    estate.mk("Cave Abode", ab ? `${ab[1]}${c.grotto?.tier ? ` · Grotto T${c.grotto.tier}` : ""}` : "abode · garden · pocket grotto", openAbode);
    estate.mk("Market & Secrets", W.hasMarket(c) ? `坊市·鉴宝·天机 · ${c.spiritStones} stones` : "find a market town", () => openMarket("Market"));
    estate.mk("Equipment & Beast", "gear · puppet · spirit insects · beast", openAssets, { full: true });
    const realm = leafGrid(menuSection(body, "Realm & Sagas"));
    realm.mk("The Wider World", "Heaven Board · star-chart · annals · sects", actWorld);
    const count = Ev.activeSagas(c).length;
    realm.mk("Sagas", count ? `${count} active` : "view your storylines", openSagas);
  });
}
function actTrain() {
  const c = state.c;
  openOverlay("Training 修行", body => {
    const young = key => c.age < (AGE_MIN[key] || 0), sub = (key, n) => young(key) ? `from age ${AGE_MIN[key]}` : n;
    deedMeter(body, ["cult", "act"]);
    const g = leafGrid(body);
    g.mk("Train the Body", sub("train", "+constitution · tempers your body"), () => { if (!ageAllows("train")) return; runTimed(() => L.trainBody(c, state.rng), "cult", { stay: actTrain }); }, { disabled: young("train"), deed: "cult", splash: "deed_train_body" });
    g.mk("Study Scriptures", sub("study", "+comprehension"), () => { if (!ageAllows("study")) return; runTimed(() => L.studyScriptures(c, state.rng), "act", { stay: actTrain }); }, { disabled: young("study"), deed: "act", splash: "deed_study_scriptures" });
    g.mk("Temper the Soul", sub("study", "+soul · hone your spiritual sense"), () => { if (!ageAllows("study")) return; runTimed(() => L.temperSoul(c, state.rng), "cult", { stay: actTrain }); }, { disabled: young("study"), deed: "cult", splash: "deed_temper_soul" });
    g.mk("Rest & Recover", "health + happiness", () => runTimed(() => L.restAndRecover(c, state.rng), "act", { stay: actTrain }), { deed: "act", splash: "deed_rest" });
    g.mk("Take Odd Jobs", sub("oddjobs", "earn spirit stones"), () => runTimed(() => L.oddJobs(c, state.rng), "act", { stay: actTrain }), { disabled: young("oddjobs"), deed: "act", splash: "deed_odd_jobs" });
    { const art = E.bestMovementArt(c);
      g.mk("Practice Footwork 轻功", art ? `${D.MOVEMENT_BY_KEY[art][1]} · ${E.moveRankName(E.moveFraction(c, art))} · ${E.hopsPerDeed(c)}/deed` : "learn a movement art at the market first", () => runTimed(() => L.practiceMovement(c, state.rng), "act", { stay: actTrain }), { full: true, disabled: !art, deed: "act", splash: "deed_footwork" }); }
    sheetBack(openActivities);
  });
}
function actAdventure() {
  const c = state.c;
  openOverlay("Adventure 历练", body => {
    const young = key => c.age < (AGE_MIN[key] || 0), sub = (key, n) => young(key) ? `from age ${AGE_MIN[key]}` : n;
    const canHunt = isCultivator(c), canBoss = canHunt && isStrong(c);
    const here = W.currentLoc(c), reg = D.REGION_BY_KEY[c.region], t = W.typeOf(here);
    const menace = E.demonAtLoc(c);
    if (here) body.appendChild(el("p", "note", `You range out from <b>${escapeHtml(here.name)}</b> — ${reg ? reg[1] : ""} (${DANGER_TIER(reg ? reg[3] : 1)} country).${t.hunt ? " The surrounding wilds teem with spirit-beasts." : ""}${t.delve ? " Sealed ruins lie close at hand — ripe for delving." : ""}${menace ? ` <b style="color:var(--jade2)">A demon, ${escapeHtml(menace.title || menace.name)}, stalks this land — the people live in dread.</b>` : here && here.unrest ? " An unease hangs over the land." : ""}`));
    deedMeter(body, ["act"]);
    const g = leafGrid(body);
    g.mk("Wander the World", c.age < AGE_MIN.wander ? `from age ${AGE_MIN.wander}` : (canHunt ? "adventure & battle" : "roam for fortune"), doWander, { disabled: c.age < AGE_MIN.wander, deed: "act", splash: "deed_wander" });
    g.mk("Hunt Spirit Beasts", !canHunt ? "needs cultivation" : sub("hunt", "battle · tameable"), doHunt, { disabled: !canHunt || young("hunt"), deed: "act", splash: "deed_hunt_beast" });
    g.mk("Tactical Skirmish 群战", !canHunt ? "needs cultivation" : sub("hunt", "grid battle · many foes & allies"), doSkirmish, { disabled: !canHunt || young("hunt"), deed: "act", splash: "deed_skirmish" });
    g.mk("Spar in the Arena", !canHunt ? "needs cultivation" : sub("arena", "train · non-lethal"), doArena, { disabled: !canHunt || young("arena"), deed: "act", splash: "deed_arena" });
    g.mk("Seek a Worthy Foe", !canBoss ? "needs Foundation+" : sub("boss", "BOSS · great rewards"), doBossFight, { disabled: !canBoss || young("boss"), deed: "act", splash: "deed_boss_fight" });
    g.mk("Enter a Secret Realm", !canBoss ? "needs Foundation+" : sub("secret", "delve · escalating loot"), doSecretRealm, { disabled: !canBoss || young("secret"), deed: "act", splash: "deed_secret_realm" });
    // Wave 7 Abyssal Chasm Nine-Nether Expedition (幽冥深渊)
    {
      const nextFloor = E.nextAbyssFloor(c);
      const bestAbyss = meta.bestAbyssDepth();
      const canAbyss = E.canDelveAbyss(c);
      g.mk(
        nextFloor ? `Abyssal Chasm · Floor ${nextFloor.depth}/9` : "Abyssal Chasm · Conquered (9/9)",
        nextFloor
          ? `${nextFloor.name} (${nextFloor.cn}) · ${D.REALMS[nextFloor.minRealm][0]}+ · +${nextFloor.netherGain} Nether-Essence${bestAbyss.depth ? ` · Best ${bestAbyss.depth}/9` : ""}`
          : `All 9 Nine-Nether floors conquered · ${c.netherEssence || 0} Nether-Essence held`,
        () => {
          if (!nextFloor || !E.canDelveAbyss(c)) return;
          const boss = C.makeAbyssalLordEnemy(c, nextFloor.depth, state.rng);
          startBattle(boss, { title: `Abyssal Chasm F${nextFloor.depth} · ${nextFloor.name}`, map: "lair", nonLethal: false, noSpoils: true }, outcome => {
            if (c.alive) logMessages(E.resolveAbyssFloor(c, nextFloor.depth, outcome === "win", state.rng));
            renderProfile(); save(); if (!c.alive) checkDeath(); else actAdventure();
          });
        },
        { full: true, primary: canAbyss, disabled: !canAbyss, splash: "deed_abyss_delve" }
      );
    }
    { const nem = L.getNemesis(c); if (nem) { const tooYoung = c.age < AGE_MIN.showdown; g.mk("⚔ Settle the Score 宿敌", tooYoung ? `from age ${AGE_MIN.showdown}` : canHunt ? `duel ${nem.name} to the death` : "needs cultivation", () => doNemesisReckoning(), { full: true, disabled: !canHunt || tooYoung, deed: "act", splash: "deed_nemesis" }); } }
    if (menace) g.mk(`☄ Slay the Demon 除魔`, !canHunt ? "needs cultivation" : `hunt ${menace.name} · ${E.npcRealmName(menace)} · be the realm's hero`, () => doSlayDemon(menace), { full: true, disabled: !canHunt, deed: "act", splash: "deed_slay_demon" });
    // Wave 3 contextual encounters at this node (zero extra menus!)
    const gHere = E.gatheringAtLoc(c, c.location);
    if (gHere && !gHere.resolved) {
      const gt = D.GATHERING_TYPES[gHere.type];
      if (gHere.type === "auction") {
        g.mk(`✦ ${gt.name} (${gt.cn})`, "bid against named rivals for rare lots", () => openAuctionGathering(gHere), { full: true, primary: true, splash: "ev_auction" });
      } else if (gHere.type === "dao_debate") {
        g.mk(`✦ ${gt.name} (${gt.cn})`, "trade Dao insight (+20) & clear bottlenecks", () => runTimed(() => E.joinDaoDebate(c), "act", { stay: actAdventure }), { full: true, primary: true, deed: "act", splash: "ev_dao_debate" });
      } else if (gHere.type === "beast_tide") {
        g.mk(`✦ Defend ${gt.name} (${gt.cn})`, !canHunt ? "needs cultivation" : "tactical grid defense · earn Beast Cores", () => doBeastTideDefense(gHere), { full: true, primary: true, disabled: !canHunt, deed: "act", splash: "ev_beast_tide" });
      }
    }
    const localBounty = E.activeBounties(c).find(b => !b.posted && !b.defeatedByPlayer && E.npcByNid(c, b.nid)?.home === c.location);
    if (localBounty) {
      const target = E.npcByNid(c, localBounty.nid);
      g.mk(`⚔ Hunt Bounty: ${escapeHtml(localBounty.name)} 悬赏`, !canHunt ? "needs cultivation" : `Pavilion contract · ${localBounty.reward} stones`, () => doBountyHunt(localBounty, target), { full: true, primary: true, disabled: !canHunt, deed: "act", splash: "deed_feud_duel" });
    }
    const echoHere = (c.world?.echoes || []).find(e => e.locId === c.location && !e.resolved && !e.conquered);
    if (echoHere) {
      g.mk(`✦ Challenge Past-Life Will: ${escapeHtml(echoHere.name)} 前世道统`, !canHunt ? "needs cultivation" : `face your former self's phantom & claim lost arts`, () => doPastEchoTrial(echoHere), { full: true, primary: true, disabled: !canHunt, deed: "act", splash: "deed_secret_realm" });
    }
    // Wave 4 Ruin Atlas & Ancient Steles (compact collapsible inside Adventure)
    const clearedRealms = Object.keys(c.realmAtlas || {}).length;
    const totalFrags = Object.values(c.steleFragments || {}).reduce((s, n) => s + (n || 0), 0);
    collapsibleSection(body, "Ruin Atlas & Ancient Steles 秘境堪舆·古碑", "adv.atlas", w => {
      if (clearedRealms > 0) {
        const charted = Object.entries(c.realmAtlas).map(([k, n]) => `${D.SECRET_REALM_BY_KEY[k]?.name || k} ×${n}`).join(" · ");
        w.appendChild(el("p", "note", `Charted Realms: ${escapeHtml(charted)}. Clearing Secret Realms yields weathered stele rubbings.`));
      } else {
        w.appendChild(el("p", "note", "Conquer Secret Realms to chart their ley-lines and gather rubbings of primordial steles."));
      }
      for (const st of D.ANCIENT_STELES) {
        const done = (c.decipheredSteles || []).includes(st.key);
        const have = c.steleFragments?.[st.key] || 0;
        const can = !done && have >= st.fragmentsNeeded;
        const row = el("div", "listrow" + (done ? " bound" : can ? "" : " disabled"));
        row.innerHTML = `<div class="lr-ava">${itemIconHtml("manual", st.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(st.name)} (${escapeHtml(st.cn)})${done ? " · DECIPHERED" : ""}</div><div class="lr-sub">${done ? escapeHtml(st.blurb || st.desc || "") : `Rubbings ${have}/${st.fragmentsNeeded} · ${escapeHtml(st.blurb || st.desc || "")}`}</div></div>`;
        if (can) row.onclick = () => { logMessages(E.decipherStele(c, st.key)); renderProfile(); actAdventure(); };
        w.appendChild(row);
      }
    }, { count: `${(c.decipheredSteles || []).length}/${D.ANCIENT_STELES.length} steles${totalFrags ? ` · ${totalFrags} frags` : ""}`, startCollapsed: totalFrags === 0 && clearedRealms === 0 });
    sheetBack(openActivities);
  });
}
function openAuctionGathering(g) {
  const c = state.c;
  openOverlay(`${g.name} · 万宝拍卖会`, body => {
    const rivals = (g.attendees || []).map(id => E.npcByNid(c, id)).filter(Boolean);
    body.appendChild(el("p", "note", `Lanterns blaze beneath the auction dome. Your purse: <b>${c.spiritStones} spirit stones</b>.${rivals.length ? ` Notable rivals seated in the jade boxes: ${rivals.slice(0, 4).map(r => escapeHtml(r.name)).join(", ")}.` : ""} Each lot allows up to two bids before the gavel falls.`));
    for (const lot of g.lots || []) {
      const isMethod = lot.kind === "method";
      const meta = isMethod ? null : E.artifactMeta(c, lot.key);
      const mm = isMethod ? E.methodOf(lot.key) : null;
      if (!meta && !mm) continue;
      const bidHigh = Math.ceil(lot.minimum * 1.35);
      const left = Math.max(0, 2 - (lot.attempts || 0));
      const row = el("div", "listrow" + (lot.sold ? " disabled" : ""));
      if (mm) {
        const comp = E.methodCompatibility(c, lot.key);
        row.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">📜 ${escapeHtml(mm.name)} (${escapeHtml(mm.cn)}) ${methodTierHtml(mm)}${lot.sold ? " · SOLD" : ""}</div><div class="lr-sub">${lot.sold ? "Hammer fallen" : `Min ${lot.minimum} 💎 · Strong ${bidHigh} 💎 · ${left} bid${left === 1 ? "" : "s"} left · ${escapeHtml(methodAffinityText(mm))} · ${methodGradeHtml(comp, E.methodEffectiveMult(c, lot.key))}`}</div></div>`;
      } else
      row.innerHTML = `<div class="lr-ava">${itemIconHtml("artifact", lot.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(meta[1])} (${escapeHtml(meta[3])})${lot.sold ? " · SOLD" : ""}</div><div class="lr-sub">${lot.sold ? "Hammer fallen" : `Min ${lot.minimum} 💎 · Strong ${bidHigh} 💎 · ${left} bid${left === 1 ? "" : "s"} left · ${escapeHtml(E.artifactEffectText(lot.key, c))}`}</div></div>`;
      body.appendChild(row);
      if (!lot.sold && left > 0) {
        const bg = leafGrid(body);
        bg.mk(`Bid ${lot.minimum} 💎`, "opening offer", () => { logMessages(E.bidAtAuction(c, lot.key, lot.minimum, state.rng)); renderProfile(); openAuctionGathering(g); }, { disabled: c.spiritStones < lot.minimum });
        bg.mk(`Bid ${bidHigh} 💎`, "decisive raise", () => { logMessages(E.bidAtAuction(c, lot.key, bidHigh, state.rng)); renderProfile(); openAuctionGathering(g); }, { primary: true, disabled: c.spiritStones < bidHigh });
      }
    }
    sheetBack(actAdventure);
  });
}
function doBeastTideDefense(g) {
  const c = state.c;
  if (!useAction("act")) return;
  closeOverlay();
  const wave = C.makeBeastTideWave(c, state.rng);
  startGridBattle({
    enemies: wave.enemies, danger: wave.danger, title: "兽潮 · Frontier Beast Tide",
    intro: "A howling tide of spirit-beasts surges across the frontier ridge! Hold the line beside the realm's defenders.",
  }, outcome => {
    if (state.c.alive) {
      if (outcome === "win") {
        g.resolved = true;
        E.grantSpecialty(c, "beast_core", state.rng.randint(1, 3));
        E.gainFame(c, 10);
        W.shiftUnrest(W.currentLoc(c), -10);
        logMessages(["✦ You shatter the Alpha Beast and turn back the Frontier Beast Tide (兽潮)! (+Spirit Beast Cores 妖丹, +Renown)", ...E.satisfyEnlightenment(c, 4)]);
      } else {
        logMessages(["The beast vanguard overwhelms the outer rampart — you fall back wounded."]);
      }
    }
    endActivityYear();
  });
}
function doBountyHunt(bounty, target) {
  const c = state.c;
  if (!target || !useAction("act")) return;
  closeOverlay();
  const enemy = C.makeBountyTargetEnemy(c, target, state.rng);
  logMessages([`You corner Pavilion bounty target ${target.name} in ${W.currentLoc(c)?.name || "the streets"}!`]);
  startBattle(enemy, { title: `Bounty · ${target.name}`, map: "ring", solo: true }, outcome => {
    if (state.c.alive && outcome === "win") {
      logMessages([...L.defeatDenizen(c, target, state.rng), `✦ Contract fulfilled! Return to the Heavenly Secrets Pavilion (天机阁) in Market to claim ${bounty.reward} stones.`]);
    }
    endActivityYear();
  });
}
function doPastEchoTrial(echo) {
  const c = state.c;
  if (!useAction("act")) return;
  closeOverlay();
  const phantom = C.makePastSelfPhantom(c, echo, state.rng);
  logMessages([`Ancient runes flare across the monolith — the phantom of ${echo.name} steps forth to test whether you are worthy of your own past Dao!`]);
  startBattle(phantom, { title: `Spirit-Will Trial · ${echo.name}`, map: "realm", solo: true }, outcome => {
    if (state.c.alive && outcome === "win") {
      echo.resolved = true;
      echo.conquered = true;
      echo.conqueredAge = c.age;
      c.daoInsight += 20 + (echo.realm || 0) * 5;
      for (const art of echo.customTechs || []) {
        if (!c.techniques.includes(art.key)) { c.customTechs.push(structuredClone(art)); c.techniques.push(art.key); }
      }
      meta.unlock("past_will");
      logMessages([`✦ You overcome the Spirit-Will Phantom of ${echo.name} (前世道统) and inherit their Dao imprint!`, ...(echo.willMessage ? [`  「${echo.willMessage}」`] : []), ...E.satisfyEnlightenment(c, 6), ...E.satisfyEnlightenment(c, 8)]);
    }
    endActivityYear();
  });
}
function actWorld() {
  const c = state.c;
  openOverlay("The Wider World", body => {
    const g = leafGrid(body);
    g.mk("The Heaven Board", "天骄榜 · the realm's strongest", openRankboard, { full: true, disabled: !c.awakened });
    const nAnnals = (c.world && c.world.chronicle && c.world.chronicle.length) || 0;
    g.mk("Annals of the Realm 风云录", nAnnals ? `the unfolding deeds of ${nAnnals} recorded turns` : "the realm's history, as it is written", openAnnals, { full: true });
    const wars = E.sectWarsActive(c).length;
    const nSects = E.activeSects(c).length;
    g.mk("Sects of the Realm 宗门录", wars ? `the ${nSects} great sects · ${wars} war${wars > 1 ? "s" : ""} raging` : `the ${nSects} great sects & their feuds`, openSectsRealm, { full: true });
    g.mk("Achievements & Legacy", "feats across all your lives", () => openAchievements(actWorld), { full: true });
    sheetBack(openActivities);
  });
}
// The Annals (风云录): the living realm writes its own history — feuds, oaths,
// duels, betrayals, demonic falls and the heroes who answer them. Newest first.
const ANNAL_KIND = {
  rivalry: { glyph: "fist", tint: "", cat: "duels", tag: "Rivalry" },
  duel: { glyph: "blade", tint: "tint-jade", cat: "duels", tag: "Duel" },
  feud: { glyph: "flame", tint: "tint-jade", cat: "duels", tag: "Feud" },
  betrayal: { glyph: "mask", tint: "tint-jade", cat: "duels", tag: "Betrayal" },
  bond: { glyph: "couple", tint: "tint-gold", cat: "bonds", tag: "Bond" },
  love: { glyph: "heart", tint: "tint-gold", cat: "bonds", tag: "Bond" },
  hero: { glyph: "lotus", tint: "tint-gold", cat: "bonds", tag: "Legend" },
  fortune: { glyph: "key", tint: "tint-gold", cat: "bonds", tag: "Fortune" },
  ascension: { glyph: "dao", tint: "tint-gold", cat: "bonds", tag: "Ascension" },
  ascend: { glyph: "dao", tint: "tint-gold", cat: "bonds", tag: "Ascension" },
  legend: { glyph: "crown", tint: "tint-gold", cat: "bonds", tag: "Legend" },
  breakthrough: { glyph: "dao", tint: "tint-gold", cat: "bonds", tag: "Legend" },
  sect: { glyph: "sect", tint: "", cat: "sects", tag: "Sect" },
  sectwar: { glyph: "blade", tint: "tint-jade", cat: "sects", tag: "Sect War" },
  war: { glyph: "blade", tint: "tint-jade", cat: "sects", tag: "Sect War" },
  alliance: { glyph: "sect", tint: "tint-gold", cat: "sects", tag: "Alliance" },
  demon: { glyph: "flame", tint: "tint-jade", cat: "world", tag: "Demon" },
  migration: { glyph: "compass", tint: "", cat: "world", tag: "Migration" },
  pilgrimage: { glyph: "compass", tint: "", cat: "world", tag: "Pilgrimage" },
  travel: { glyph: "compass", tint: "", cat: "world", tag: "Migration" },
  ruin: { glyph: "ruin", tint: "tint-gold", cat: "world", tag: "Expedition" },
  expedition: { glyph: "ruin", tint: "tint-gold", cat: "world", tag: "Expedition" },
  delve: { glyph: "ruin", tint: "tint-gold", cat: "world", tag: "Expedition" },
  world: { glyph: "globe", tint: "", cat: "world", tag: "World" },
  era: { glyph: "globe", tint: "tint-gold", cat: "world", tag: "Era" },
};
function annalMeta(e) {
  const m = ANNAL_KIND[e && e.kind];
  if (m) return m;
  return { glyph: (e && e.glyph) || "scroll", tint: "", cat: "world", tag: "World" };
}
function openAnnals(tab = "Chronicle") {
  if (typeof tab !== "string") tab = "Chronicle";
  const c = state.c;
  const curStar = E.currentConstellation(c);
  const curOmen = E.activeOmen(c);
  const starfalls = E.activeStarfalls(c);
  const asm = E.currentAssembly(c);
  const asmRoll = meta.listAssemblyChampions();
  const actCals = E.activeCalamities(c);
  const rumors = (c.world?.rumors || []).slice(0, 6);
  const actG = E.activeGatherings(c), upG = E.upcomingGatherings(c);
  const echoes = (c.world?.echoes || []).filter(e => !e.resolved && !e.conquered);
  const demons = ((c.world && c.world.npcs) || []).filter(n => n.alive && n.demonic);
  openOverlay("Annals of the Realm 风云录", body => {
    segments(body, "Annals of the Realm", ["Chronicle", "Heavens & Era", "Threats & Rumors"], tab, openAnnals);
    if (c.world?.atlas) {
      const archive = el("button","atlas-btn","World history · " + c.world.atlas.years.toLocaleString("en-US") + " years");
      archive.onclick = () => openAtlasHistory(null, () => openAnnals(tab));
      body.appendChild(archive);
    }
    // Compact live realm pulse bar so urgent alerts are visible on every tab without cluttering the Chronicle
    const alerts = [];
    if (starfalls.length) alerts.push(`🌠 ${starfalls.length} Starfall${starfalls.length > 1 ? "s" : ""}`);
    if (asm && asm.active) alerts.push("🏮 Grand Assembly OPEN");
    if (actCals.length) alerts.push(`☄ ${actCals.length} Calamity`);
    if (actG.length) alerts.push(`✦ ${actG.length} Gathering`);
    if (alerts.length) {
      const pulse = el("p", "note", `<b>Live Realm Pulse:</b> ${alerts.join(" · ")} · Constellation: <b>${escapeHtml(curStar.name)} (${escapeHtml(curStar.cn)})</b>.`);
      body.appendChild(pulse);
    }

    if (tab === "Heavens & Era") {
      // Wave 6 Celestial Observatory, Starfalls & Grand Daoist Assembly (星象命盘·群仙大会)
      collapsibleSection(body, "Celestial Star-Chart & Grand Assembly 星象·群仙会", "annals.celestial", w => {
        w.appendChild(infoRows([
          ["Constellation 星象", `${curStar.name} (${curStar.cn}) · ${curStar.element}`],
          ["Celestial Influence", curStar.blurb],
          ["Active Omen Seal", curOmen ? `${curOmen.name} (${curOmen.cn}) — ${curOmen.blurb}` : "None divined this year"],
          ["Star-Cores Held 星核", `${c.starCores || 0}`],
        ]));
        const canDiv = c.lastDivinationAge !== c.age;
        const dv = el("button", "mbtn full" + (canDiv ? " primary" : ""));
        dv.innerHTML = `Divine the Star-Chart 观星推演<small>${canDiv ? "1/yr · draw an Omen Seal &amp; reveal Starfall Craters" : "already read the heavens this year"}</small>`;
        applySplashBtn(dv, "deed_star_divine");
        dv.disabled = !canDiv;
        dv.onclick = () => startStarChartMini();
        w.appendChild(dv);
        if (starfalls.length) {
          w.appendChild(el("div", "section-h", `Active Starfall Craters 星陨坑 (${starfalls.length})`));
          for (const sf of starfalls) {
            const r = el("div", "listrow bound");
            r.innerHTML = `<div class="lr-ava tint-gold">${itemIconHtml("specialty", "star_core")}</div><div class="lr-main"><div class="lr-title">🌠 Starfall at ${escapeHtml(sf.locName)}</div><div class="lr-sub">${sf.starCores} Star-Core${sf.starCores === 1 ? "" : "s"} · fades in ${Math.max(1, sf.expiresAge - c.age)} yr · Tap to travel &amp; harvest</div></div>`;
            r.onclick = () => openLocationCard(sf.locId);
            w.appendChild(r);
          }
        }
        if (asm) {
          const asmLoc = asm.locId != null ? W.locById(c, asm.locId) : null;
          const r = el("div", "listrow" + (asm.active ? " bound" : ""));
          r.innerHTML = `<div class="lr-ava tint-gold">${icon("trophy", { size: 16 })}</div><div class="lr-main"><div class="lr-title">🏮 Grand Daoist Assembly 群仙大会${asm.active ? " · OPEN NOW" : ""}</div><div class="lr-sub">${asm.active ? `Hosted at ${escapeHtml(asm.locName || "Realm Capital")} · Tap to compete!` : asmLoc ? `Convenes next year (Age ${asm.nextYear}) at ${escapeHtml(asmLoc.name)}` : `Next 12-year cycle opens at Age ${asm.nextYear}`}</div></div>`;
          if (asm.locId != null) r.onclick = () => openLocationCard(asm.locId);
          w.appendChild(r);
        }
        if (asmRoll.length) {
          w.appendChild(el("div", "section-h", "Assembly Roll of Honor 群仙榜"));
          for (const ch of asmRoll.slice(0, 4)) {
            w.appendChild(el("p", "note", `✦ <b>${escapeHtml(ch.name)}</b> — ${escapeHtml(D.ASSEMBLY_BRACKET_BY_KEY[ch.bracket]?.name || ch.bracket)} at ${escapeHtml(ch.locName || "the Realm")} (Age ${ch.year})`));
          }
        }
      }, { count: starfalls.length ? `${starfalls.length} starfall` : curStar.cn, startCollapsed: false });

      // Wave 5 Heavenly Mandate & Era Steering (天时感应·改换纪元)
      const em = c.world?.eraMomentum || { era: null, score: 0 };
      const eraHist = (c.world?.eraHistory || []).slice(0, 5);
      collapsibleSection(body, "Heavenly Mandate & Era Steering 天时·纪元", "annals.era", w => {
        const curEra = D.eraAt(c.era);
        w.appendChild(el("p", "note", `Current Era: <b>${escapeHtml(curEra[1])} (${escapeHtml(curEra[2])})</b>.${em.era ? ` Era Momentum toward <b>${escapeHtml(D.eraAt(em.era)[1])}</b>: <b>${em.score}/100</b>.` : ""} Great cultivators (Realm 6+) may perform celestial rituals to steer Heaven's tide.`));
        for (const rt of D.ERA_RITUALS) {
          const isCurrent = c.era === rt.targetEra;
          const can = !isCurrent && c.realm >= rt.minRealm && (c.arraySkill || 0) >= rt.minArray &&
            c.spiritStones >= rt.stones && c.herbs >= rt.herbs &&
            c.karma >= rt.karmaReq && (rt.maxKarma == null || c.karma <= rt.maxKarma);
          const r = el("div", "listrow" + (isCurrent ? " bound" : can ? "" : " disabled"));
          r.innerHTML = `<div class="lr-ava tint-gold">${icon("dao", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(rt.name)} (${escapeHtml(rt.cn)})${isCurrent ? " · ACTIVE ERA" : ""}</div><div class="lr-sub">${D.REALMS[rt.minRealm][0]} · Array ${rt.minArray}+ · ${rt.stones} 💎 · ${rt.herbs} 🌿 · +${rt.momentum} momentum · ${escapeHtml(rt.blurb)}</div></div>`;
          if (can) r.onclick = () => { logMessages(E.performEraRitual(c, rt.key, state.rng)); renderProfile(); save(); openAnnals("Heavens & Era"); };
          w.appendChild(r);
        }
        if (eraHist.length) {
          w.appendChild(el("div", "section-h", "Historic Turning Points 纪年铭刻"));
          for (const h of eraHist) w.appendChild(el("p", "note", `· Year ${h.y ?? h.age ?? c.age}: ${escapeHtml(h.text)}`));
        }
      }, { count: D.eraAt(c.era)[2], startCollapsed: c.realm < 6 && !em.score });

      // Wave 3 Realm Calendar (active/upcoming Grand Gatherings) & Past-Life Echoes
      if (actG.length || upG.length || echoes.length) {
        collapsibleSection(body, "Realm Calendar & Echoes 盛会·遗迹", "annals.calendar", w => {
          for (const g of actG) {
            const loc = W.locById(c, g.locId);
            const r = el("div", "listrow bound");
            r.innerHTML = `<div class="lr-ava tint-gold">${icon(D.GATHERING_TYPES[g.type]?.icon || "globe", { size: 16 })}</div><div class="lr-main"><div class="lr-title">✦ LIVE: ${escapeHtml(g.name)} (${escapeHtml(D.GATHERING_TYPES[g.type]?.cn || "")})</div><div class="lr-sub">${escapeHtml(loc ? loc.name : "Unknown")} · ends in ${Math.max(1, g.endAge - c.age)} yr</div></div>`;
            r.onclick = () => openLocationCard(g.locId);
            w.appendChild(r);
          }
          for (const g of upG) {
            const loc = W.locById(c, g.locId);
            const r = el("div", "listrow");
            r.innerHTML = `<div class="lr-ava">${icon(D.GATHERING_TYPES[g.type]?.icon || "globe", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(g.name)} (${escapeHtml(D.GATHERING_TYPES[g.type]?.cn || "")})</div><div class="lr-sub">${escapeHtml(loc ? loc.name : "Unknown")} · opens in ${Math.max(1, g.startAge - c.age)} yr</div></div>`;
            r.onclick = () => openLocationCard(g.locId);
            w.appendChild(r);
          }
          for (const ec of echoes) {
            const loc = W.locById(c, ec.locId);
            const r = el("div", "listrow");
            r.innerHTML = `<div class="lr-ava tint-gold">${icon("ruin", { size: 16 })}</div><div class="lr-main"><div class="lr-title">前世遗迹 · Will of ${escapeHtml(ec.name)}</div><div class="lr-sub">${escapeHtml(loc ? loc.name : "Ancient Ruins")} · ${D.REALMS[ec.realm || 0]?.[0] || "Immortal"} echo</div></div>`;
            r.onclick = () => openLocationCard(ec.locId);
            w.appendChild(r);
          }
        }, { count: actG.length + upG.length + echoes.length, startCollapsed: false });
      }
      sheetBack(actWorld);
      return;
    }

    if (tab === "Threats & Rumors") {
      collapsibleSection(body, "World Calamities & Rumors 天灾·传闻", "annals.calamities", w => {
        if (!actCals.length && !rumors.length) {
          w.appendChild(el("p", "note", "The Nine Heavens rest quiet this season — no active calamities or fresh teahouse rumors."));
        }
        for (const cal of actCals) {
          const sp = D.CALAMITY_BY_KEY[cal.key];
          const origin = W.locById(c, cal.locId);
          if (!sp) continue;
          const r = el("div", "listrow");
          r.innerHTML = `<div class="lr-ava tint-jade">${icon("flame", { size: 16 })}</div><div class="lr-main"><div class="lr-title">☄ ${escapeHtml(sp.name)} (${escapeHtml(sp.cn)})</div><div class="lr-sub">${escapeHtml(origin ? origin.name : "Frontier")} · ${cal.locations.length} node${cal.locations.length === 1 ? "" : "s"} afflicted · Tap to inspect &amp; quell</div></div>`;
          r.onclick = () => openLocationCard(cal.locId);
          w.appendChild(r);
        }
        for (const rm of rumors) {
          const r = el("div", "listrow");
          r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(rm.text)}</div><div class="lr-sub">Year ${rm.y ?? rm.age ?? c.age} · circulating through realm teahouses</div></div>`;
          if (rm.locId != null) r.onclick = () => openLocationCard(rm.locId);
          w.appendChild(r);
        }
      }, { count: actCals.length ? `${actCals.length} active` : rumors.length, startCollapsed: false });

      collapsibleSection(body, "Demonic Menaces 魔患", "annals.demons", w => {
        if (!demons.length) w.appendChild(el("p", "note", "No notorious demonic cultivators are known to stalk the realm right now."));
        else demons.sort((a, b) => (b.power || 0) - (a.power || 0)).slice(0, 6).forEach(n => w.appendChild(denizenRow(n)));
      }, { count: demons.length, startCollapsed: false });
      sheetBack(actWorld);
      return;
    }

    const log = ((c.world && c.world.chronicle) || []).slice().reverse();
    body.appendChild(el("p", "note", log.length
      ? `The realm writes its own history while you cultivate. <b>${log.length}</b> turns recorded${demons.length ? ` — and <b>${demons.length}</b> demon${demons.length > 1 ? "s" : ""} now stalk${demons.length > 1 ? "" : "s"} the land.` : "."}`
      : "The realm's history is yet unwritten. As the years turn, its cultivators will feud, swear brotherhood, duel, rise and fall — and their deeds will be set down here for you to follow."));

    const counts = { all: log.length, sects: 0, duels: 0, bonds: 0, world: 0 };
    for (const e of log) counts[annalMeta(e).cat] = (counts[annalMeta(e).cat] || 0) + 1;

    body.appendChild(el("div", "section-h", "The Chronicle"));
    let cat = "all";
    const PAGE_SIZE = 30;
    let shown = PAGE_SIZE;

    const pills = pillBar(body, "Filter chronicle entries", [
      { key: "all", label: "All", count: counts.all },
      { key: "sects", label: "Sects & Wars", count: counts.sects },
      { key: "duels", label: "Duels & Feuds", count: counts.duels },
      { key: "bonds", label: "Bonds & Legends", count: counts.bonds },
      { key: "world", label: "Demons & World", count: counts.world },
    ], cat, next => {
      cat = next;
      shown = PAGE_SIZE;
      pills.update(cat);
      renderChronicle();
    });

    const listWrap = el("div", "ui-list-wrap annal-list");
    body.appendChild(listWrap);

    const renderChronicle = () => {
      listWrap.innerHTML = "";
      const filtered = cat === "all" ? log : log.filter(e => annalMeta(e).cat === cat);
      if (!filtered.length) {
        listWrap.appendChild(el("p", "note", "No entries recorded in this category yet."));
        return;
      }
      for (const e of filtered.slice(0, shown)) {
        const meta = annalMeta(e);
        const row = el("div", `listrow annal-row annal-${meta.cat}`);
        row.innerHTML = `<div class="lr-ava ${meta.tint}">${icon(meta.glyph, { size: 18 })}</div><div class="lr-main">
          <div class="annal-meta"><span class="annal-yr">Age ${escapeHtml(e.y)}</span><span class="annal-tag">${escapeHtml(meta.tag)}</span></div>
          <div class="lr-title annal-text">${escapeHtml(e.text)}</div></div>`;
        listWrap.appendChild(row);
      }
      if (filtered.length > shown) {
        const rem = filtered.length - shown;
        const more = el("button", "mbtn full ui-more-btn");
        more.innerHTML = `Show More Entries<small>${Math.min(PAGE_SIZE, rem)} more · ${rem} remaining</small>`;
        more.onclick = () => { shown += PAGE_SIZE; renderChronicle(); };
        listWrap.appendChild(more);
      }
    };
    renderChronicle();
    sheetBack(actWorld);
  });
}
// Sects of the Realm (宗门录): all great sects as living institutions — their
// standing, their masters, member counts, and the web of alliance, rivalry and war.
const SECT_ALIGN_LABEL = { righteous: "Orthodox 正道", neutral: "Neutral 中立", demonic: "Demonic 魔道" };
const SECT_REL_TAG = { ally: "🤝 allied", rival: "● rival", war: "⚔ AT WAR" };
function sectMemberCounts(c) {
  const counts = new Map();
  for (const n of (c.world && c.world.npcs) || []) {
    if (n && n.alive && n.sectKey) counts.set(n.sectKey, (counts.get(n.sectKey) || 0) + 1);
  }
  if (c.sectKey) counts.set(c.sectKey, (counts.get(c.sectKey) || 0) + 1);
  return counts;
}
function openSectsRealm() {
  const c = state.c;
  E.ensurePopulation(c, state.rng);
  E.ensureSectWorld(c);
  openOverlay("Sects of the Realm 宗门录", body => {
    const wars = E.sectWarsActive(c);
    const nSects = E.activeSects(c).length;
    const memberCounts = sectMemberCounts(c);
    const warCountBySect = new Map();
    for (const w of wars) {
      warCountBySect.set(w.a, (warCountBySect.get(w.a) || 0) + 1);
      warCountBySect.set(w.b, (warCountBySect.get(w.b) || 0) + 1);
    }

    body.appendChild(el("p", "note", `The ${nSects} great sects are living powers, rising and falling on their own fortunes — forging alliances, nursing rivalries, and waging wars that shatter the loser for a generation.${wars.length ? ` <b style="color:var(--red)">${wars.length} war${wars.length > 1 ? "s" : ""} now rage${wars.length > 1 ? "" : "s"} across the realm.</b>` : ""}`));

    const ranked = D.SECTS.map(s => s[0]).sort((a, b) => E.sectStanding(c, b).ratio - E.sectStanding(c, a).ratio);
    const alignCounts = { all: ranked.length, righteous: 0, neutral: 0, demonic: 0 };
    for (const key of ranked) {
      const a = D.SECT_BY_KEY[key]?.[2];
      if (a && alignCounts[a] != null) alignCounts[a]++;
    }

    let align = "all";
    const pills = pillBar(body, "Filter sects by alignment", [
      { key: "all", label: "All", count: alignCounts.all },
      { key: "righteous", label: "Righteous", count: alignCounts.righteous },
      { key: "neutral", label: "Neutral", count: alignCounts.neutral },
      { key: "demonic", label: "Demonic", count: alignCounts.demonic },
    ], align, next => {
      align = next;
      pills.update(align);
      renderSects();
    });

    // Wave 5 World Sect Diplomacy & Proxy Schemes (宗门博弈)
    const brokenSects = D.SECTS.map(s => s[0]).filter(k => k !== c.sectKey && E.sectStanding(c, k).broken);
    const exposedKey = c.intel?.exposedSect;
    if (wars.length || brokenSects.length || exposedKey) {
      collapsibleSection(body, "World Sect Politics 宗门博弈", "sects.politics", w => {
        if (wars.length) {
          for (const wr of wars) {
            const aName = D.SECT_BY_KEY[wr.a]?.[1].split(" (")[0] || wr.a;
            const bName = D.SECT_BY_KEY[wr.b]?.[1].split(" (")[0] || wr.b;
            const mb = el("button", "mbtn full primary");
            mb.innerHTML = `Mediate Truce: ${escapeHtml(aName)} ↔ ${escapeHtml(bName)} 调停宗战<small>free · end war · −10 border unrest · +20 Karma &amp; favors</small>`;
            mb.onclick = () => { logMessages(E.mediateSectWar(c, wr.a, wr.b, state.rng)); renderProfile(); save(); openSectsRealm(); };
            w.appendChild(mb);
          }
        }
        if (exposedKey && D.SECT_BY_KEY[exposedKey]) {
          const rival = E.activeSectKeys(c).find(k => k !== exposedKey && !E.sectStanding(c, k).broken && !["ally", "war"].includes(E.sectRelOf(c, exposedKey, k)));
          if (rival) {
            const ib = el("button", "mbtn full danger");
            ib.innerHTML = `Incite Proxy War: ${escapeHtml(D.SECT_BY_KEY[exposedKey][1].split(" (")[0])} vs ${escapeHtml(D.SECT_BY_KEY[rival][1].split(" (")[0])} 挑拨离间<small>160 💎 + Pavilion intel · sparks war (−Karma)</small>`;
            ib.disabled = c.spiritStones < 160;
            ib.onclick = () => { logMessages(E.inciteSectWar(c, exposedKey, rival, state.rng)); renderProfile(); save(); openSectsRealm(); };
            w.appendChild(ib);
          }
        }
        for (const bk of brokenSects) {
          const bName = D.SECT_BY_KEY[bk]?.[1].split(" (")[0] || bk;
          const can = c.spiritStones >= 420 && (c.ownSect?.prestige || 0) >= 60;
          const rb = el("button", "mbtn full");
          rb.innerHTML = `Rebuild Fallen ${escapeHtml(bName)} 重立山门<small>420 💎 + 60 own-sect prestige · restores sect as sworn Ally</small>`;
          rb.disabled = !can;
          rb.onclick = () => { logMessages(E.restoreFallenSect(c, bk)); renderProfile(); save(); openSectsRealm(); };
          w.appendChild(rb);
        }
      }, { count: wars.length + brokenSects.length + (exposedKey ? 1 : 0), startCollapsed: false });
    }

    const listWrap = el("div", "ui-list-wrap");
    body.appendChild(listWrap);

    const renderSects = () => {
      listWrap.innerHTML = "";
      const keys = align === "all" ? ranked : ranked.filter(k => D.SECT_BY_KEY[k]?.[2] === align);
      if (!keys.length) {
        listWrap.appendChild(el("p", "note", "No great sects of this alignment walk the realm."));
        return;
      }
      for (const key of keys) {
        const s = D.SECT_BY_KEY[key], st = E.sectStanding(c, key), fig = E.sectFigures(key, c);
        const mine = c.sectKey === key || (c.ownSect && c.ownSect.key === key);
        const members = memberCounts.get(key) || 0;
        const warN = warCountBySect.get(key) || 0;
        const rels = D.SECTS.map(o => o[0]).filter(o => o !== key && E.sectRelOf(c, key, o) !== "neutral")
          .map(o => `${SECT_REL_TAG[E.sectRelOf(c, key, o)]} ${D.SECT_BY_KEY[o][1].split(" (")[0]}`);
        if (st.destroyed) {   // razed: a line of history, not a living power
          const gone = el("div", "listrow disabled");
          gone.innerHTML = `<div class="lr-ava">${icon("ruin", { size: 22 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(s[1].split(" (")[0])} <span class="sh-count">Eradicated 覆灭</span></div><div class="lr-sub">${escapeHtml(SECT_ALIGN_LABEL[s[2]] || s[2])} · razed by ${escapeHtml(st.destroyed.by || "unknown hands")}</div></div>`;
          gone.onclick = () => openSectDossier(key);
          listWrap.appendChild(gone);
          continue;
        }
        const row = el("div", "listrow" + (mine ? " bound" : "") + (warN ? " sect-at-war" : ""));
        const master = fig && fig.master ? `${fig.master.name} · ${D.REALMS[fig.master.realm][0]}` : "—";
        const tint = s[2] === "demonic" ? "tint-jade" : st.broken ? "" : "tint-gold";
        const warBadge = warN ? ` <span class="sect-war-badge">⚔ ${warN > 1 ? `${warN} WARS` : "AT WAR"}</span>` : "";
        row.innerHTML = `<div class="lr-ava ${tint}">${icon(st.broken ? "ruin" : "sect", { size: 22 })}</div><div class="lr-main">
          <div class="lr-title">${escapeHtml(s[1].split(" (")[0])}${mine ? " · your sect" : ""} <span class="sh-count">${escapeHtml(st.broken ? `Rebuilding (${st.broken}y)` : st.label)}</span>${warBadge}</div>
          <div class="lr-sub">${escapeHtml(SECT_ALIGN_LABEL[s[2]] || s[2])} · ${members} cultivator${members === 1 ? "" : "s"} · Master ${escapeHtml(master)}</div>
          ${rels.length ? `<div class="lr-sub">${rels.map(escapeHtml).join(" · ")}</div>` : ""}</div>`;
        row.onclick = () => openSectDossier(key);
        listWrap.appendChild(row);
      }
    };
    renderSects();
    sheetBack(actWorld);
  });
}
// One sect's standing-page: its nature, leadership, current standing & relations.
function renderSectFigures(c, key, figures, body) {
  if (!figures?.master) return;
  const section = menuSection(body, "Sect Leaders");
  for (const figure of [figures.master, ...figures.elders]) {
    const npc = c.world?.npcs?.find(n => n.alive && n.sectKey === key && n.name === figure.name);
    const person = { ...npc, ...figure, sectKey: key, role: figure === figures.master ? "sectmaster" : "elder" };
    const row = denizenRow(person);
    row.onclick = npc ? () => openDenizen(npc) : null;
    section.appendChild(row);
  }
}

function openSectDossier(key) {
  const c = state.c;
  const s = D.SECT_BY_KEY[key]; if (!s) { openSectsRealm(); return; }
  openOverlay(s[1].split(" (")[0], body => {
    const st = E.sectStanding(c, key), fig = E.sectFigures(key, c);
    const seat = W.sectSeat ? W.sectSeat(c, key) : null;
    const members = sectMemberCounts(c).get(key) || 0;
    const history = c.world.atlas?.factions[key];
    body.appendChild(infoRows([
      ["Nature", SECT_ALIGN_LABEL[s[2]] || s[2]],
      ["Standing", st.destroyed ? `Eradicated (覆灭) by ${st.destroyed.by || "unknown hands"}` : st.broken ? `Defeated — rebuilding (${st.broken}y)` : `${st.label} (${st.cn || ""})`],
      ["Cultivators", `${members} living`],
      ...(history ? [["Tradition", history.tradition], ["Founder", escapeHtml(history.founder) + " · Year " + history.founded]] : []),
      ...(seat ? [["Seat", seat.name]] : []),
    ]));
    body.appendChild(el("p", "note", s[9] || s[s.length - 1]));
    renderSectFigures(c, key, fig, body);
    if (!st.destroyed && c.awakened && key !== c.sectKey)
      leafGrid(body).mk("Sect Campaign 征伐", "odds, allies & consequences of an assault", () => openSectCampaign(key, {}, () => openSectDossier(key)), { full: true, splash: "deed_sect_war" });
    const rels = D.SECTS.map(o => o[0]).filter(o => o !== key && E.sectRelOf(c, key, o) !== "neutral");
    if (rels.length) {
      body.appendChild(el("div", "section-h", "Relations"));
      for (const o of rels) {
        const rel = E.sectRelOf(c, key, o), row = el("div", "listrow");
        const tint = rel === "war" ? "tint-jade" : rel === "ally" ? "tint-gold" : "";
        row.innerHTML = `<div class="lr-ava ${tint}">${icon(rel === "ally" ? "couple" : "blade", { size: 20 })}</div><div class="lr-main">
          <div class="lr-title">${escapeHtml(D.SECT_BY_KEY[o][1].split(" (")[0])}</div><div class="lr-sub">${SECT_REL_TAG[rel]}</div></div>`;
        row.onclick = () => openSectDossier(o);
        body.appendChild(row);
      }
    }
    sheetBack(openSectsRealm);
  });
}
function genMarket(c) {
  const rng = state.rng;
  const unknown = Object.keys(D.TECHNIQUES).filter(k => k !== "basic_breathing" && !c.techniques.includes(k));
  const tech = unknown.length ? rng.choice(unknown) : null;
  const keys = D.ARTIFACTS.map(a => a[0]);
  const treasures = [];
  for (let i = 0; i < 2 && keys.length; i++) treasures.push(keys.splice(Math.floor(rng.random() * keys.length), 1)[0]);
  const unknownMoves = D.MOVEMENT_ARTS.map(m => m[0]).filter(k => !(c.movementArts || []).includes(k));
  const move = unknownMoves.length && rng.random() < 0.7 ? rng.choice(unknownMoves) : null;
  return { year: c.age, loc: c.location, tech, move, treasures, sold: {} };
}
function marketDo(fn, refresh) {
  if (!state.c.alive) return;
  const msgs = fn();
  logMessages(msgs); toast(msgs);
  renderProfile(); save();
  (refresh || openMarket)();
}
function openMarket(tab = "Market") {
  if (typeof tab !== "string") tab = "Market";
  const c = state.c;
  if (!W.hasMarket(c)) {
    openOverlay("Market 坊市", body => {
      body.appendChild(el("p", "note", "There is no market out here in the wilds. Travel to a city, town or village to trade."));
      const b = el("button", "mbtn full primary"); b.innerHTML = "Open the Realm Map<small>find a settlement to trade in</small>";
      b.onclick = openWorldMap; body.appendChild(b);
      sheetBack(openActivities);
    });
    return;
  }
  if (!state.market || state.market.year !== c.age || state.market.loc !== c.location) state.market = genMarket(c);
  const M = state.market;
  const overlayTitle = tab === "Secrets & Bounties" ? "Secrets Pavilion 天机阁" : tab === "Trade & Relics" ? "Trade & Relics 商路·鉴宝" : "Market 坊市";
  openOverlay(overlayTitle, body => {
    segments(body, "Market & Pavilion", ["Market", "Trade & Relics", "Secrets & Bounties"], tab, openMarket);
    marketHeader(c, body);
    const row = (wrap, art, title, sub, can, fn, badge = "") => {
      const r = el("div", "listrow" + (can ? "" : " disabled"));
      r.innerHTML = `<div class="lr-ava">${art}</div><div class="lr-main"><div class="lr-title">${escapeHtml(title)}${badge ? " " + badge : ""}</div><div class="lr-sub">${escapeHtml(sub)}</div></div>`;
      if (can) r.onclick = () => marketDo(fn, () => openMarket(tab));
      wrap.appendChild(r);
    };
    if (tab === "Secrets & Bounties") {
      E.ensureBounties(c, state.rng);
      const bounties = E.activeBounties(c);
      body.appendChild(el("div", "section-h", "Bounty Hall 悬赏堂"));
      if (!bounties.length) body.appendChild(el("p", "note", "No active warrants hang upon the jade board this season."));
      for (const b of bounties) {
        const npc = E.npcByNid(c, b.nid);
        const loc = npc && W.locById(c, npc.home);
        const canClaim = !b.posted && b.defeatedByPlayer;
        const r = el("div", "listrow" + (canClaim ? " bound" : ""));
        r.innerHTML = `<div class="lr-ava ${canClaim ? "tint-gold" : "tint-jade"}">${npc ? portraitForNpc(npc, b.name, "", { compact: true }) : icon("blade", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(b.name)}${b.posted ? " (Your Contract)" : ""} · ${b.reward} 💎</div><div class="lr-sub">${canClaim ? "✦ Target defeated — tap to claim reward!" : loc ? `Last sighted in ${escapeHtml(loc.name)} · expires in ${Math.max(1, b.expiresAge - c.age)} yr` : "Target whereabouts unknown"}</div></div>`;
        if (canClaim) r.onclick = () => { logMessages(E.claimBounty(c, b.id)); renderProfile(); openMarket("Secrets & Bounties"); };
        else if (loc) r.onclick = () => openLocationCard(loc.id);
        body.appendChild(r);
      }
      // Post a bounty on an active nemesis/feud avenger
      const feudTargets = (c.feuds || []).filter(f => !f.resolved && !f.settled).map(f => E.npcByNid(c, f.nid)).filter(Boolean);
      const nem = L.getNemesis(c);
      const postable = [...feudTargets, ...(nem && nem.nid != null ? [nem] : [])].filter((v, i, a) => a.findIndex(x => x.nid === v.nid) === i);
      if (postable.length) {
        const t = postable[0];
        const pb = el("button", "mbtn full");
        pb.innerHTML = `Post Bounty on ${escapeHtml(t.name)} 发布悬赏<small>80 stones · realm hunters pursue them in the Annals</small>`;
        pb.disabled = c.spiritStones < 80;
        pb.onclick = () => { logMessages(E.postBounty(c, t, 80)); renderProfile(); openMarket("Secrets & Bounties"); };
        body.appendChild(pb);
      }
      body.appendChild(el("div", "section-h", "Buy Intelligence 买天机"));
      const eligibleSects = c.ownSect
        ? E.sectWarRivals(c).map(r => ({ key: r.key, name: r.sect[1].split(" (")[0] }))
        : E.activeSects(c).filter(s => s[0] !== c.sectKey).map(s => ({ key: s[0], name: s[1].split(" (")[0] }));
      if (!state._intelSect || !eligibleSects.some(s => s.key === state._intelSect)) {
        state._intelSect = eligibleSects[0]?.key || D.SECTS[0][0];
      }
      for (const offer of D.INTEL_OFFERS) {
        const afford = c.spiritStones >= offer.cost;
        const targetSectName = eligibleSects.find(s => s.key === state._intelSect)?.name || "";
        const sub = offer.key === "sect_weakness" && targetSectName
          ? `${offer.cost} stones · Target: ${targetSectName} · ${offer.blurb}`
          : `${offer.cost} stones · ${offer.blurb}`;
        row(body, icon("scroll", { size: 16 }), `${offer.name} (${offer.cn})`, sub, afford, () => {
          let target = null;
          if (offer.key === "locate_npc") {
            target = postable[0] || E.activeBounties(c)[0]?.nid || (c.world?.npcs || []).find(n => n.alive && n.title);
          } else if (offer.key === "sect_weakness") {
            target = state._intelSect;
          }
          return E.buyIntel(c, offer.key, target, state.rng);
        });
        if (offer.key === "sect_weakness" && eligibleSects.length > 1) {
          const swWrap = el("div", "w3-pills");
          for (const s of eligibleSects) {
            const sb = el("button", "pill-btn" + (state._intelSect === s.key ? " active" : ""), escapeHtml(s.name));
            sb.onclick = () => { state._intelSect = s.key; openMarket("Secrets & Bounties"); };
            swWrap.appendChild(sb);
          }
          body.appendChild(swWrap);
        }
      }
      sheetBack(openActivities);
      return;
    }

    if (tab === "Trade & Relics") {
      const secondHand = E.ensureSecondHandStall(c, state.rng).filter(l => !l.sold && !c.artifacts.includes(l.key));
      const barters = E.barterOffers(c);
      const topoSig = (c.world?.locations || []).map(l => `${(l.links || []).length}:${l.landmark?.key || ""}`).join("|");
      if (!c.caravan && (!M.caravans || !M.caravans.length || M.caravanTopo !== topoSig)) {
        M.caravans = E.caravanOffers(c, state.rng);
        M.caravanTopo = topoSig;
      }
      const tradeKeys = ["market.specialties", "market.appraisal", "market.caravans", "market.secondhand"];
      if (barters.length) tradeKeys.push("market.barter");
      foldControl(body, tradeKeys, () => openMarket("Trade & Relics"));

      collapsibleSection(body, "Biome Specialties 区域特产", "market.specialties", w => {
        const biome = W.biomeKeyOf(W.currentLoc(c));
        for (const sp of D.BIOME_SPECIALTIES) {
          const have = c.specialties?.[sp.key] || 0, buyP = E.specialtyPrice(c, sp.key, false), sellP = E.specialtyPrice(c, sp.key, true);
          const isLocal = sp.biome === biome;
          const dm = E.marketDemandMult(c, sp.key);
          const demandTag = dm >= 1.08 ? ` · ▲ Scarce +${Math.round((dm - 1) * 100)}%` : dm <= 0.92 ? ` · ▼ Surplus ${Math.round((dm - 1) * 100)}%` : "";
          const iconKind = sp.key === "beast_core" ? "beast_core" : sp.forForge ? "specialty" : "herb";
          row(w, itemIconHtml(iconKind, sp.key), `${sp.name} (${sp.cn}) · have ${have}`, `${isLocal ? "Local bargain" : "Imported"}${demandTag} · buy ${buyP} 💎 · sell ${sellP} 💎`, c.spiritStones >= buyP, () => E.buySpecialty(c, sp.key, 1));
          if (have > 0) row(w, itemIconHtml("stone"), `Sell ${sp.name} ×1`, `+${sellP} 💎${!isLocal ? " (foreign arbitrage!)" : ""}`, true, () => E.sellSpecialty(c, sp.key, 1));
        }
      }, { count: D.BIOME_SPECIALTIES.length, startCollapsed: false });

      // Wave 7 Mystery Relic Appraisal & Auction Consignment (奇珍鉴宝·寄拍行)
      collapsibleSection(body, "Relic Appraisal & Consignment 鉴宝·寄拍", "market.appraisal", w => {
        w.appendChild(el("p", "note", "Buy unappraised relics and probe them with Soul, Luck, Array Mastery, and Void-Moths to uncover Star-Cores, Ancient Pill Formulas, Spirit-Insect Eggs, or Heaven-grade treasures."));
        for (const rel of D.MYSTERY_RELICS) {
          const canRel = c.spiritStones >= rel.cost;
          const rr = el("div", "listrow" + (canRel ? "" : " disabled"));
          rr.innerHTML = `<div class="lr-ava">${itemIconHtml("specialty", rel.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(rel.name)} (${escapeHtml(rel.cn)})</div><div class="lr-sub">${rel.cost} 💎 · Tier ${rel.tier} interactive spirit-sense appraisal · ${escapeHtml(rel.blurb)}</div></div>`;
          if (canRel) rr.onclick = () => startAppraisalMini(rel.key);
          w.appendChild(rr);
        }
        const consignArts = c.artifacts.filter(k => !E.isEquipped(c, k) && !E.isNatalTreasure(c, k));
        const consignSpecs = D.BIOME_SPECIALTIES.filter(sp => (c.specialties?.[sp.key] || 0) > 0);
        if (consignArts.length || consignSpecs.length) {
          w.appendChild(el("div", "section-h", "Consign to Realm Auction 寄拍奇珍 (+25–55% markup)"));
          for (const ak of consignArts.slice(0, 4)) {
            const am = E.artifactMeta(c, ak);
            if (am) row(w, itemIconHtml("artifact", ak), `Consign ${am[1]}`, `est. ${Math.round(E.sellTreasureValue(c, ak) * 1.4)} 💎 + fame`, true, () => E.consignRelic(c, "artifact", ak, state.rng));
          }
          for (const sp of consignSpecs.slice(0, 3)) {
            row(w, itemIconHtml("specialty", sp.key), `Consign ${sp.name} ×1`, `est. ${Math.round(E.specialtyPrice(c, sp.key, true) * 1.4)} 💎 + fame`, true, () => E.consignRelic(c, "specialty", sp.key, state.rng));
          }
        }
      }, { count: D.MYSTERY_RELICS.length, startCollapsed: false });

      collapsibleSection(body, "Caravan Escort Contracts 押镖商路", "market.caravans", w => {
        if (c.caravan) {
          const dest = W.locById(c, c.caravan.toId);
          w.appendChild(el("p", "note", `⚑ Escorting <b>${escapeHtml(c.caravan.goods)}</b> to <b>${escapeHtml(dest ? dest.name : "destination")}</b> — ${c.caravan.hopsLeft} road stage${c.caravan.hopsLeft === 1 ? "" : "s"} left · Reward: <b>${c.caravan.reward} 💎</b> + Merchant Favor.`));
          const mb = el("button", "mbtn full primary");
          mb.innerHTML = `Open Realm Map 启程押镖<small>travel to ${escapeHtml(dest ? dest.name : "the destination")} to complete delivery</small>`;
          applySplashBtn(mb, "deed_caravan");
          mb.onclick = openWorldMap;
          w.appendChild(mb);
        } else {
          const offers = M.caravans || [];
          if (!offers.length) {
            w.appendChild(el("p", "note", "No merchant convoys are hiring guards from this market today."));
          } else {
            w.appendChild(el("p", "note", "Accept an escort banner and travel via the Realm Map to earn spirit stones, lower unrest, and win lasting Merchant Favor (up to −20% market prices)."));
            for (const ofr of offers) {
              const dest = W.locById(c, ofr.toId);
              const r = el("div", "listrow");
              r.innerHTML = `<div class="lr-ava">${itemIconHtml("stone")}</div><div class="lr-main"><div class="lr-title">Escort ${escapeHtml(ofr.goods)} → ${escapeHtml(dest ? dest.name : "Market")}</div><div class="lr-sub">${ofr.hopsLeft} stage${ofr.hopsLeft === 1 ? "" : "s"} · +${ofr.reward} 💎 · +Merchant Favor</div></div>`;
              applySplashRow(r, "deed_caravan");
              r.onclick = () => {
                logMessages(E.acceptCaravan(c, ofr));
                M.caravans = null;
                renderProfile(); save(); openMarket("Trade & Relics");
              };
              w.appendChild(r);
            }
          }
        }
      }, { count: c.caravan ? "Active" : (M.caravans?.length || 0), startCollapsed: !c.caravan });

      collapsibleSection(body, "Second-Hand Stall 寄售摊", "market.secondhand", w => {
        if (!secondHand.length) { w.appendChild(el("p", "note", "The wandering curio-brokers have sold out for this season.")); return; }
        for (const lot of secondHand) {
          const meta = E.artifactMeta(c, lot.key); if (!meta) continue;
          row(w, itemIconHtml("artifact", lot.key), `${meta[1]}${lot.refinement ? ` +${lot.refinement}` : ""} (${meta[3]})`, `${lot.price} stones (second-hand) · ${E.artifactEffectText(lot.key, c)}`, c.spiritStones >= lot.price, () => E.buySecondHand(c, lot.key), weaponFamilyBadge(c, lot.key));
        }
      }, { count: secondHand.length, startCollapsed: true });

      if (barters.length) {
        collapsibleSection(body, "High-Realm Elder Barter 以物易物", "market.barter", w => {
          for (const ofr of barters.slice(0, 6)) {
            const gSp = D.SPECIALTY_BY_KEY[ofr.give], rSp = D.SPECIALTY_BY_KEY[ofr.receive];
            const can = (c.specialties?.[ofr.give] || 0) >= ofr.giveAmount;
            row(w, itemIconHtml("manual"), `Trade ${ofr.giveAmount}× ${gSp.name} → ${ofr.receiveAmount}× ${rSp.name}`, `Have ${c.specialties?.[ofr.give] || 0} ${gSp.cn}`, can, () => E.executeBarter(c, ofr.id));
          }
        }, { count: Math.min(6, barters.length), startCollapsed: true });
      }
      sheetBack(openActivities);
      return;
    }

    const stallKeys = ["market.pills", "market.talismans", "market.methods", "market.arts", "market.treasures", "market.herbs"];
    const spare = c.artifacts.filter(k => !E.isEquipped(c, k) && !E.isNatalTreasure(c, k));
    if (c.herbs >= 5 || spare.length) stallKeys.push("market.sell");
    foldControl(body, stallKeys, () => openMarket("Market"));
    collapsibleSection(body, "Pills 丹药", "market.pills", w => {
      w.appendChild(el("p", "note", "Pill potency at your realm · ×" + E.pillPriceFactor(c).toFixed(2) + " base price before local rates."));
      for (const p of D.PILL_RECIPES) { const price = E.pricePill(c, p[0]); row(w, itemIconHtml("pill", p[0]), p[1], `${price} stones · ${p[4]}`, c.spiritStones >= price, () => E.buyPill(c, p[0], state.rng)); }
    }, { count: D.PILL_RECIPES.length });
    collapsibleSection(body, "Talismans 符箓", "market.talismans", w => {
      for (const key of D.TALISMAN_ORDER) { const t = D.TALISMANS[key], price = E.priceTalisman(c, key); row(w, itemIconHtml("talisman", key), `${t.name} (have ${(c.talismans && c.talismans[key]) || 0})`, `${price} stones · ${t.desc}`, c.spiritStones >= price, () => E.buyTalisman(c, key, state.rng)); }
    }, { count: D.TALISMAN_ORDER.length, startCollapsed: true });
    { const offers = E.marketMethods(c);
      const fresh = offers.filter(o => !o.owned).length;
      collapsibleSection(body, "Breathing Methods 吐纳法", "market.methods", w => {
        if (!E.canCultivateQi(c).ok && c.awakened && c.root.key !== "none") w.appendChild(el("p", "note", "🔒 You know no usable breathing method — without one, your root cannot draw qi at all."));
        for (const o of offers.sort((a, b) => a.method.tier - b.method.tier || b.mult - a.mult)) {
          const m = o.method, comp = o.compat;
          const r = el("div", "listrow" + (!o.owned && c.spiritStones >= o.price ? "" : " disabled") + (o.owned ? " bound" : ""));
          r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(m.name)} (${escapeHtml(m.cn)}) ${methodTierHtml(m)}${o.owned ? " · KNOWN" : ""}</div><div class="lr-sub">${o.price} stones · ${escapeHtml(methodAffinityText(m))} · ${methodGradeHtml(comp, o.mult)}${comp.usable ? "" : ` · ${escapeHtml(comp.reason)}`}</div></div>`;
          if (!o.owned && c.spiritStones >= o.price) r.onclick = () => marketDo(() => E.buyCultivationMethod(c, m.key), () => openMarket(tab));
          w.appendChild(r);
        }
      }, { count: fresh, startCollapsed: E.canCultivateQi(c).ok }); }
    { const tech = M.tech && !c.techniques.includes(M.tech), move = M.move && !(c.movementArts || []).includes(M.move);
      collapsibleSection(body, "Manuals & Arts 功法", "market.arts", w => {
        if (tech) { const price = E.priceTech(c, D.TECHNIQUES[M.tech][1]); row(w, itemIconHtml("manual", M.tech), D.TECHNIQUES[M.tech][0] + " (manual)", `${price} stones · ${D.TECHNIQUES[M.tech][4]}`, c.spiritStones >= price, () => E.buyTech(c, M.tech, state.rng), techWeaponBadge(c, M.tech)); }
        if (move) { const m = D.MOVEMENT_BY_KEY[M.move], price = E.priceMovement(c, M.move); row(w, techIconHtml(M.move), `${m[1]} · 轻功 (${m[2]})`, `${price} stones · +${m[4]} steps/deed at mastery · ${m[5]}`, c.spiritStones >= price, () => E.buyMovementArt(c, M.move)); }
        if (!tech && !move) w.appendChild(el("p", "note", "Nothing in stock this year — come back another year, or in another town."));
      }, { count: (tech ? 1 : 0) + (move ? 1 : 0), startCollapsed: !tech && !move }); }
    { const treasures = M.treasures.filter(k => !M.sold[k]);
      collapsibleSection(body, "Treasures 法宝", "market.treasures", w => {
        for (const k of treasures) { const meta = E.artifactMeta(c, k); if (!meta) continue; const price = E.priceTreasure(c, k), si = D.EQUIP_SLOT_BY_KEY[meta[2]]; row(w, itemIconHtml("artifact", k), meta[1] + ` (${meta[3]} ${si ? si[1] : ""})`, `${price} stones · ${E.artifactEffectText(k, c)} · ${meta[5]}`, c.spiritStones >= price, () => { M.sold[k] = true; return E.buyTreasure(c, k); }, weaponFamilyBadge(c, k)); }
        if (!treasures.length) w.appendChild(el("p", "note", "Nothing in stock this year — come back another year, or in another town."));
      }, { count: treasures.length, startCollapsed: !treasures.length }); }
    collapsibleSection(body, "Herbs & Stones", "market.herbs", w => {
      row(w, itemIconHtml("herb"), "Spirit Herbs ×5", `${E.priceHerbs(c, 5)} stones`, c.spiritStones >= E.priceHerbs(c, 5), () => E.buyHerbs(c, 5));
    }, { count: 1, startCollapsed: true });
    if (c.herbs >= 5 || spare.length) {
      collapsibleSection(body, "Sell 售卖", "market.sell", w => {
        if (c.herbs >= 5) row(w, itemIconHtml("herb"), "Sell Spirit Herbs ×5", `+${E.sellHerbs(c, 5)} stones`, true, () => E.sellSpareHerbs(c, 5));
        for (const k of spare) { const meta = E.artifactMeta(c, k); if (!meta) continue; row(w, itemIconHtml("artifact", k), "Sell " + meta[1], `+${E.sellTreasureValue(c, k)} stones (${meta[3]})`, true, () => E.sellTreasure(c, k)); }
      }, { count: spare.length + (c.herbs >= 5 ? 1 : 0), startCollapsed: true });
    }
    sheetBack(openActivities);
  });
}
function marketHeader(c, body) {
  const pm = E.eraPriceMult(c), here = W.currentLoc(c);
  const sent = E.regionalSentiment(c, c.location);
  const sentNote = sent.score >= 50 ? " Local merchants honor your goodwill (−6%)." : sent.score <= -45 ? " Hostile merchants mark up your prices (+8%)." : "";
  const locNote = (c.priceMult || 1) > 1.05 ? " This remote market charges a premium." : (c.priceMult || 1) < 0.95 ? " This prosperous market trades cheap." : "";
  body.appendChild(el("p", "note", `${here ? here.name + " market — " : ""}spirit stones: ${c.spiritStones} · herbs: ${c.herbs}. Prices ${pm > 1.05 ? "run high" : pm < 0.95 ? "are low" : "are fair"} in the ${D.eraAt(c.era)[1]}.${locNote}${sentNote}`));
}
function openAbode() {
  const c = state.c;
  openOverlay("Cave Abode 洞府", body => {
    const cur = D.abodeAt(c.abode || 0);
    const next = D.abodeNext(c.abode || 0);
    if (cur) {
      const reg = D.REGION_BY_KEY[L.abodeRegionKey(c)];
      const danger = reg ? reg[3] : 1;
      const residents = L.abodeResidents(c);
      const tenders = residents.filter(n => n.role === "disciple");
      const mate = residents.find(n => E.isCompanion(n));
      body.appendChild(el("div", "section-h", `${cur[1]} · ${cur[2]}`));
      body.appendChild(el("p", "note", cur[8]));
      const abLoc = W.locById(c, c.abodeLocation ?? c.location);
      const abVein = W.veinInfoOf(abLoc);
      body.appendChild(infoRows([
        ["Location", `${L.abodeLocName(c) ? L.abodeLocName(c) + " · " : ""}${reg ? reg[1] : "—"}${danger !== 1 ? ` (×${danger} yield)` : ""}`, "region"],
        ["Spirit Vein 灵脉", `${abVein[1]} (${abVein[2]}) · ×${abVein[4]} yield`],
        ["Cultivation bonus", `+${Math.round(cur[4] * 100)}%${E.abodeWardBonus(c, "cultBonus") > 0 ? ` +${Math.round(E.abodeWardBonus(c, "cultBonus") * 100)}% ward` : ""}`, "abode"],
        ["Spirit herbs / year", `+${Math.round((cur[5] + tenders.length * Math.max(1, Math.round(cur[5] * 0.3)) + (c.beast && c.beast.alive ? 1 + Math.floor(c.abode / 2) : 0)) * danger)} 🌿`],
        ["Spirit stones / year", `+${Math.round((cur[6] + (c.beast && c.beast.alive ? Math.floor(c.abode) : 0)) * danger)} 💎`],
        ["Guardian array", (c.abodeWard ? `${D.ABODE_WARD_BY_KEY[c.abodeWard]?.name} (${D.ABODE_WARD_BY_KEY[c.abodeWard]?.cn})` : c.abode >= 3 ? `standard (−${Math.round(Math.min(0.55, c.abode * 0.05 + (c.beast && c.beast.alive ? 0.12 : 0) + tenders.length * 0.08) * 100)}% raid threat)` : "none (install a ward below)")],
        ["Breakthrough array", (E.abodeBreakBonus(c) > 0 ? `+${(E.abodeBreakBonus(c) * 100).toFixed(1)}% breakthrough chance` : "none (tier 3+)")],
        ["Seclusion boost", `+${Math.round((cur[7] / 0.15 - 1) * 100)}% vs Focused Cultivation${mate ? " · ×1.15 dual" : ""}`],
      ]));
      collapsibleSection(body, `Abode Formation Ward 洞府阵法`, "abode.ward", w => {
        w.appendChild(el("p", "note", `Formation Mastery (阵道): <b>${Math.round(c.arraySkill || 0)}/100</b>. Lay a geomantic ward over your abode to quicken qi, veil your home from blood-feud avengers, or shatter raiders.`));
        for (const wd of D.ABODE_WARDS) {
          const active = c.abodeWard === wd.key;
          const can = !active && (c.arraySkill || 0) >= wd.minSkill && c.spiritStones >= wd.stones && c.herbs >= wd.herbs;
          const wr = el("div", "listrow" + (active ? " bound" : can ? "" : " disabled"));
          wr.innerHTML = `<div class="lr-ava">${itemIconHtml("array", wd.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(wd.name)} (${escapeHtml(wd.cn)})${active ? " · ACTIVE" : ""}</div><div class="lr-sub">${active ? wd.blurb : `Skill ${wd.minSkill}+ · ${wd.stones} 💎 · ${wd.herbs} 🌿 · ${wd.blurb}`}</div></div>`;
          if (can) wr.onclick = () => { logMessages(E.setAbodeWard(c, wd.key)); renderProfile(); openAbode(); };
          w.appendChild(wr);
        }
      }, { count: c.abodeWard ? D.ABODE_WARD_BY_KEY[c.abodeWard]?.cn : "None", startCollapsed: true });
      // ---- Wave 4 Spirit Medicine Garden (灵田) ----
      const plots = c.gardenPlots || [];
      const cap = E.gardenCapacity(c);
      const readyCount = plots.filter(p => p.ready).length;
      collapsibleSection(body, "Spirit Medicine Garden 灵田", "abode.garden", w => {
        const fastGrowth = W.veinGradeOf(abLoc) >= 4 || c.abodeWard === "spirit_gather";
        w.appendChild(el("p", "note", `Cultivate rare spirit flora on ${cap} garden plot${cap === 1 ? "" : "s"}.${fastGrowth ? " ✦ Rich spirit veins / Spirit-Gathering Ward double growth speed!" : " Grade 4+ Spirit Veins or a Spirit-Gathering Ward accelerate growth."}`));
        if (plots.length) {
          plots.forEach((plot, idx) => {
            const seed = D.SEED_BY_KEY[plot.seedKey];
            if (!seed) return;
            const yrsLeft = Math.max(0, plot.matureAge - c.age);
            const pr = el("div", "listrow" + (plot.ready ? " bound" : ""));
            pr.innerHTML = `<div class="lr-ava">${itemIconHtml("herb", plot.seedKey)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(seed.name)} (${escapeHtml(seed.cn)})${plot.ready ? " · RIPE!" : ""}</div><div class="lr-sub">${plot.ready ? `Tap to harvest (+${seed.yieldHerbs} herbs${seed.yieldSpecialty ? ", rare specialty" : ""}${seed.toxPurge ? `, −${seed.toxPurge} tox` : ""})` : `Maturing — ${yrsLeft} yr${yrsLeft === 1 ? "" : "s"} remaining`}</div></div>`;
            if (plot.ready) {
              applySplashRow(pr, "deed_spirit_field");
              pr.onclick = () => { logMessages(E.harvestPlot(c, idx)); renderProfile(); save(); openAbode(); };
            }
            w.appendChild(pr);
          });
        }
        if (plots.length < cap) {
          w.appendChild(el("div", "section-h", "Sow Spirit Seeds 播种"));
          for (const seed of D.SPIRIT_SEEDS) {
            const can = c.spiritStones >= seed.cost;
            const sr = el("div", "listrow" + (can ? "" : " disabled"));
            sr.innerHTML = `<div class="lr-ava">${itemIconHtml("herb", seed.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(seed.name)} (${escapeHtml(seed.cn)}) · ${seed.cost} 💎</div><div class="lr-sub">${seed.years} yrs · +${seed.yieldHerbs} herbs${seed.insight ? ` · +${seed.insight} insight` : ""}${seed.toxPurge ? ` · −${seed.toxPurge} tox` : ""} · ${escapeHtml(seed.blurb || seed.desc || "")}</div></div>`;
            applySplashRow(sr, "deed_spirit_field");
            if (can) sr.onclick = () => { logMessages(E.plantSeed(c, seed.key)); renderProfile(); save(); openAbode(); };
            w.appendChild(sr);
          }
        }
      }, { count: readyCount ? `${readyCount} ripe · ${plots.length}/${cap}` : `${plots.length}/${cap}`, startCollapsed: readyCount === 0 && plots.length === 0 });
      // ---- Wave 4 Life-Soul Lanterns (命魂灯) ----
      const lanterns = c.soulLanterns || [];
      const lanternCandidates = (c.relationships || []).filter(n => n.alive && !lanterns.some(l => l.nid === n.nid)).slice(0, 6);
      collapsibleSection(body, "Life-Soul Lanterns 命魂灯", "abode.lanterns", w => {
        w.appendChild(el("p", "note", "Kindle a Life-Soul Lantern for a cherished companion, disciple, or kin. Its quiet flame alerts you if fate claims them across the Nine Heavens (+12 Dao Insight on impermanence)."));
        for (const l of lanterns) {
          const lr = el("div", "listrow bound");
          lr.innerHTML = `<div class="lr-ava">${itemIconHtml("lantern", "soul_lantern")}</div><div class="lr-main"><div class="lr-title">${escapeHtml(l.name)} · Burning Bright</div><div class="lr-sub">Enshrined at age ${l.litAge}</div></div>`;
          w.appendChild(lr);
        }
        for (const cand of lanternCandidates) {
          const cr = el("div", "listrow");
          cr.innerHTML = `<div class="lr-ava">${itemIconHtml("lantern", "soul_lantern")}</div><div class="lr-main"><div class="lr-title">Enshrine ${escapeHtml(cand.name)} 点亮命魂灯</div><div class="lr-sub">free · link their vital spark to your shrine</div></div>`;
          cr.onclick = () => { logMessages(E.enshrineSoulLantern(c, cand)); renderProfile(); save(); openAbode(); };
          w.appendChild(cr);
        }
        if (!lanterns.length && !lanternCandidates.length) w.appendChild(el("p", "note", "Form bonds with family, companions, or disciples to enshrine their Life-Soul Lanterns."));
      }, { count: lanterns.length ? `${lanterns.length} lit` : "None", startCollapsed: true });
      const who = [mate && `${mate.name} (companion)`, tenders.length && `${tenders.length} disciple${tenders.length > 1 ? "s" : ""}`, c.beast && c.beast.alive && `${c.beast.name} the ${c.beast.species}`].filter(Boolean);
      body.appendChild(el("p", "note", who.length ? `Residents: ${who.join(", ")}. They tend the fields, help defend your home — and the most devoted fights at your side in battle.` : "No one lives here yet. Invite a dao companion or disciples (in People) to share your home, tend its fields, help defend it, and fight at your side."));
      if (c.ownSect) body.appendChild(el("p", "note", `🏯 This abode is the mountain seat of your sect, the ${c.ownSect.name} (${D.sectTier(c.ownSect.prestige)[1]}). A grander seat houses more disciples.`));
      else if (L.canFoundSect(c)) body.appendChild(el("p", "note", "🏯 Your abode is now grand enough to serve as the seat of your own sect — found one from the Sect tab."));
      const secGate = E.canCultivateQi(c);
      const sec = el("button", "mbtn full primary");
      sec.innerHTML = `Cultivate in Seclusion<small>${deedTag("cult")} · ${secGate.ok ? "seal yourself in for a deep cultivation" : "🔒 needs a usable breathing method (功法)"}</small>`;
      applySplashBtn(sec, "deed_seclusion");
      if (secGate.ok) sec.onclick = () => runTimed(() => L.secludeInAbode(c, state.rng), "cult", { stay: openAbode });
      else sec.disabled = true;
      body.appendChild(sec);
      if (c.pills > 0) {
        const secp = el("button", "mbtn full");
        secp.innerHTML = `Seclusion + Qi Pill<small>${deedTag("cult")} · ${c.pills} pill${c.pills === 1 ? "" : "s"} left</small>`;
        applySplashBtn(secp, "deed_qi_pill");
        secp.disabled = !secGate.ok;
        secp.onclick = () => runTimed(() => L.secludeInAbode(c, state.rng, true), "cult", { stay: openAbode });
        body.appendChild(secp);
      }
      // Compact Dao Banquet button (洞府雅集)
      const banquetGuests = (c.relationships || []).filter(n => n.alive &&
        (n.resides || n.home === c.location || (n.home == null && ["companion", "disciple"].includes(n.role))));
      const banquetCost = 35 + banquetGuests.length * 5;
      const canBanquet = c.location === c.abodeLocation && c.lastBanquetAge !== c.age && banquetGuests.length > 0 && c.spiritStones >= banquetCost;
      const bq = el("button", "mbtn full");
      bq.innerHTML = `Host Dao Banquet 洞府雅集<small>${c.lastBanquetAge === c.age ? "already hosted this year" : c.location !== c.abodeLocation ? "return to your abode to host" : banquetGuests.length ? `${banquetCost} 💎 · ${banquetGuests.length} guest${banquetGuests.length === 1 ? "" : "s"} · +affinity &amp; favors` : "no bonds nearby to attend"}</small>`;
      bq.disabled = !canBanquet;
      bq.onclick = () => { logMessages(E.hostAbodeBanquet(c, state.rng)); renderProfile(); save(); openAbode(); };
      body.appendChild(bq);
    } else {
      body.appendChild(el("p", "note", "You have no cave abode yet — only the open road and borrowed corners. Stake a claim on a spirit vein to build a home that cultivates while you live, yielding herbs and stones each year."));
    }
    // Wave 6 Portable Pocket Grotto & Inner World (洞天福地)
    const gTier = c.grotto?.tier || 0;
    const gCur = D.GROTTO_BY_TIER[gTier] || null;
    const gNext = D.GROTTO_BY_TIER[gTier + 1] || null;
    if (c.realm >= 4 || gTier > 0) {
      collapsibleSection(body, "Pocket Grotto & Inner World 洞天福地", "abode.grotto", w => {
        if (gCur) {
          w.appendChild(infoRows([
            ["Inner World", `${gCur.name} (${gCur.cn}) · Tier ${gCur.tier}/4`],
            ["Time Dilation", `×${gCur.dilation} inner flow (+${gCur.gardenBonus} extra herb growth/yr)`],
            ["Cultivation & Combat", `+${Math.round(gCur.cultBonus * 100)}% cult · −${Math.round(gCur.suppressPct * 100)}% foe battle atk`],
          ]));
        } else {
          w.appendChild(el("p", "note", `Refine a portable spatial world inside your dantian using harvested Star-Cores (${c.starCores || 0} held) to accelerate herb growth, speed cultivation, and suppress foes with world-weight.`));
        }
        if (gNext) {
          const gCost = Math.max(50, Math.round(gNext.stones * (1 - (E.birthModifiers(c).grottoDisc || 0))));
          const canG = c.realm >= gNext.minRealm && c.spiritStones >= gCost && (c.starCores || 0) >= gNext.starCores;
          const gb = el("button", "mbtn full" + (canG ? " primary" : ""));
          gb.innerHTML = `${gCur ? "Expand to" : "Refine"} ${escapeHtml(gNext.name)} (${escapeHtml(gNext.cn)})<small>${D.REALMS[gNext.minRealm][0]}+ · ${gCost} 💎 · ${gNext.starCores} Star-Core${gNext.starCores === 1 ? "" : "s"} (have ${c.starCores || 0})</small>`;
          applySplashBtn(gb, "deed_pocket_grotto");
          gb.disabled = !canG;
          gb.onclick = () => { logMessages(E.expandPocketGrotto(c, state.rng)); renderProfile(); save(); openAbode(); };
          w.appendChild(gb);
        }
      }, { count: gCur ? `T${gCur.tier} · ×${gCur.dilation}` : "Unformed", startCollapsed: !gCur });
    }
    if (next) {
      const tooYoung = !cur && c.age < AGE_MIN.abode;
      const abodeCost = L.abodeUpgradeCost(c);
      const canAfford = c.spiritStones >= abodeCost;
      body.appendChild(el("div", "section-h", cur ? "Upgrade" : "Establish an Abode"));
      body.appendChild(el("p", "note", `${next[1]} (${next[2]}) — ${next[8]}`));
      body.appendChild(infoRows([
        ["Cost", `${abodeCost} 💎 (you have ${c.spiritStones})${abodeCost < next[3] ? ` · discounted from ${next[3]}` : ""}`],
        ["Cultivation", `+${Math.round(next[4] * 100)}%`],
        ["Yield / year", `+${next[5]} 🌿  +${next[6]} 💎`],
      ]));
      if (tooYoung) {
        body.appendChild(el("p", "note", `You are too young to stake a claim on a spirit vein. Only at age ${AGE_MIN.abode} may one establish a cave dwelling.`));
      }
      const up = el("button", "mbtn full" + (canAfford && !tooYoung ? " primary" : ""));
      up.innerHTML = `${cur ? "Upgrade to" : "Establish"} ${escapeHtml(next[1])}<small>${tooYoung ? "from age " + AGE_MIN.abode : canAfford ? "free · spend " + abodeCost + " stones" : "need " + abodeCost + " stones"}</small>`;
      if (canAfford && !tooYoung) up.onclick = () => runFree(() => L.upgradeAbode(c, state.rng));
      else up.disabled = true;
      body.appendChild(up);
    } else if (cur) {
      body.appendChild(el("p", "note", "Your abode is a Cave Heaven — the very pinnacle. There is nothing higher to build."));
    }
    sheetBack(openActivities);
  });
}
function openTalismans(tab = "Talismans") {
  const c = state.c;
  openOverlay(tab === "Arrays" ? "Formation Arrays 阵道" : "Talismans & Arrays 符阵", body => {
    segments(body, "Talismans & Arrays", ["Talismans", "Arrays"], tab, openTalismans);
    if (tab === "Arrays") {
      body.appendChild(el("p", "note", `Formation Mastery (阵道): <b>${Math.round(c.arraySkill || 0)}/100</b> · Stones: ${c.spiritStones} · Herbs: ${c.herbs}. High Array Mastery disarms Secret Realm hazards, empowers Abode/Sect wards, and deploys Battle Arrays onto tactical grid tiles.`));
      deedMeter(body, ["act"]);
      const trainBtn = el("button", "mbtn full primary");
      trainBtn.innerHTML = `Study Formation Geometry 参悟阵道<small>${deedTag("act")} · raise Array Mastery (${Math.round(c.arraySkill || 0)}/100)</small>`;
      applySplashBtn(trainBtn, "deed_array");
      trainBtn.disabled = (c.arraySkill || 0) >= 100;
      trainBtn.onclick = () => startArrayMini("train");
      body.appendChild(trainBtn);
      body.appendChild(el("div", "section-h", "Battle Arrays 战阵旗盘"));
      for (const arr of D.BATTLE_ARRAYS) {
        const have = c.battleArrays?.[arr.key] || 0;
        const can = (c.arraySkill || 0) >= arr.minSkill && c.spiritStones >= arr.stones && c.herbs >= arr.herbs;
        const r = el("div", "listrow" + (can ? "" : " disabled"));
        r.innerHTML = `<div class="lr-ava">${itemIconHtml("array", arr.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(arr.name)} (${escapeHtml(arr.cn)}) <span class="lr-sub" style="display:inline">· have ${have}</span></div><div class="lr-sub">Skill ${arr.minSkill}+ · ${arr.stones} 💎 · ${arr.herbs} 🌿 · ${escapeHtml(arr.desc)}</div></div>`;
        if (can) r.onclick = () => startArrayMini("craft", arr.key);
        body.appendChild(r);
      }
      sheetBack(openActivities);
      return;
    }
    body.appendChild(el("p", "note", `Spirit Herbs: ${c.herbs}. Each inscription is a deed; soul sense and comprehension steady your brush. Talismans are one-use battle charms — loose them in combat from your action bar.`));
    deedMeter(body, ["act"]);
    for (const key of D.TALISMAN_ORDER) {
      const t = D.TALISMANS[key], can = c.herbs >= t.herbs, have = (c.talismans && c.talismans[key]) || 0;
      const r = el("div", "listrow" + (can ? "" : " disabled"));
      r.innerHTML = `<div class="lr-ava">${itemIconHtml("talisman", key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(t.name)} <span class="lr-sub" style="display:inline">· have ${have}</span></div><div class="lr-sub">${deedTag("act")} · ${t.herbs} herbs · ${escapeHtml(t.desc)}</div></div>`;
      applySplashRow(r, "deed_talisman");
      if (can) r.onclick = () => startTalismanMini(key, false);
      body.appendChild(r);
    }
    // Wave 7 Immortal Talisman Scrolls (神符刻录)
    collapsibleSection(body, `Immortal Talisman Scrolls 神符刻录`, "talismans.immortal", w => {
      w.appendChild(el("p", "note", `Talisman Mastery (符道): <b>${Math.round(c.talismanSkill || 0)}/100</b> · Engrave high-grade Immortal Scrolls usable directly from your tactical combat bar.`));
      for (const it of D.IMMORTAL_TALISMANS) {
        const have = c.immortalTalismans?.[it.key] || 0;
        const can = (c.talismanSkill || 0) >= it.minSkill && c.herbs >= it.herbs && c.spiritStones >= it.stones;
        const r = el("div", "listrow" + (can ? "" : " disabled"));
        r.innerHTML = `<div class="lr-ava tint-gold">${itemIconHtml("talisman", it.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(it.name)} (${escapeHtml(it.cn)}) <span class="lr-sub" style="display:inline">· have ${have}</span></div><div class="lr-sub">Skill ${it.minSkill}+ · ${it.herbs} 🌿 · ${it.stones} 💎 · ${escapeHtml(it.blurb)}</div></div>`;
        if (can) r.onclick = () => startTalismanMini(it.key, true);
        w.appendChild(r);
      }
    }, { count: `Skill ${Math.round(c.talismanSkill || 0)}`, startCollapsed: (c.talismanSkill || 0) < 15 });
    sheetBack(openActivities);
  });
}
function openAlchemy() {
  const c = state.c;
  openOverlay("Alchemy 炼丹", body => {
    body.appendChild(el("p", "note", `Spirit Herbs: ${c.herbs} · Skill: ${c.alchemySkill}. Each batch costs 1 Pursuit deed. Failed batches salvage herbs.`));
    deedMeter(body, ["act"]);
    if (E.abodeAlchemyBonus(c) > 0) body.appendChild(el("p", "note", `✦ Your abode's pill room steadies the furnace (+${Math.round(E.abodeAlchemyBonus(c) * 100)}% success, a wider jade band).`));
    const flame = E.activeFlame(c);
    if (flame) {
      body.appendChild(el("p", "note", `🔥 Bound Heavenly Flame (异火): <b>${escapeHtml(flame.name)} (${escapeHtml(flame.cn)})</b> — +${Math.round((flame.alchemyBonus || 0) * 100)}% alchemy, −${flame.toxReduce} toxicity, +${Math.round((flame.forgeBonus || 0) * 100)}% forge elevation, ${Math.round((flame.combatBurn || 0) * 100)}% battle scorch.`));
    }
    for (const r of D.PILL_RECIPES) {
      const can = c.herbs >= r[2];
      const row = el("div", "listrow" + (can ? "" : " disabled"));
      row.innerHTML = `<div class="lr-ava">${itemIconHtml("pill", r[0])}</div><div class="lr-main"><div class="lr-title">${r[1]}</div><div class="lr-sub">${deedTag("act")} · ${r[2]} herbs · ${r[4]}</div></div>`;
      applySplashRow(row, "deed_alchemy");
      if (can) row.onclick = () => startBrew(r);
      body.appendChild(row);
    }
    // ---- Wave 4 Heavenly Flames (异火榜) ----
    const disc = (c.discoveredFlames || []).filter(k => D.FLAME_BY_KEY[k]);
    // ---- Wave 7 Ancient Pill Formulas & Refining Cauldron (上古丹方·丹鼎) ----
    const curCaul = D.CAULDRON_BY_TIER[c.cauldronTier || 0] || null;
    const nextCaul = D.CAULDRON_BY_TIER[(c.cauldronTier || 0) + 1] || null;
    const knownFormulas = (c.ancientFormulas || []).filter(k => D.ANCIENT_FORMULA_BY_KEY[k]);
    collapsibleSection(body, "Ancient Pill Formulas & Cauldron 上古丹方·丹鼎", "alchemy.ancient", w => {
      w.appendChild(el("p", "note", curCaul
        ? `Active Cauldron: <b>${escapeHtml(curCaul.name)} (${escapeHtml(curCaul.cn)})</b> — ${escapeHtml(curCaul.blurb)}`
        : "Install a Refining Cauldron to improve ancient pill success, reduce toxicity, and unlock Heaven-Patterned Pills (2× potency)."));
      if (nextCaul) {
        const canC = c.spiritStones >= nextCaul.stones;
        const cb = el("button", "mbtn full" + (canC ? " primary" : ""));
        cb.innerHTML = `Install ${escapeHtml(nextCaul.name)} (${escapeHtml(nextCaul.cn)})<small>${nextCaul.stones} 💎 · ${escapeHtml(nextCaul.blurb)}</small>`;
        cb.disabled = !canC;
        cb.onclick = () => { logMessages(E.upgradeCauldron(c)); renderProfile(); save(); openAlchemy(); };
        w.appendChild(cb);
      }
      if (!knownFormulas.length) {
        w.appendChild(el("p", "note", "No Ancient Pill Formulas discovered yet. Uncover lost formulas through Mystery Relic Appraisal, Abyssal Chasm expeditions, or realm encounters."));
      } else {
        for (const fk of knownFormulas) {
          const fm = D.ANCIENT_FORMULA_BY_KEY[fk];
          const capped = fm.effect === "longevity" && (c.longevityPillsUsed || 0) >= 3;
          const canR = !capped && c.realm >= fm.minRealm && (c.alchemySkill || 0) >= fm.minAlch &&
            c.herbs >= fm.herbs && c.spiritStones >= fm.stones && (c.netherEssence || 0) >= fm.nether;
          const fr = el("div", "listrow" + (canR ? "" : " disabled"));
          fr.innerHTML = `<div class="lr-ava tint-gold">${itemIconHtml("pill", "breakthrough")}</div><div class="lr-main"><div class="lr-title">${escapeHtml(fm.name)} (${escapeHtml(fm.cn)})${capped ? " · MAX 3/LIFE" : ""}</div><div class="lr-sub">${D.REALMS[fm.minRealm][0]}+ · Alch ${fm.minAlch}+ · ${fm.herbs} 🌿 · ${fm.stones} 💎${fm.nether ? ` · ${fm.nether} Nether` : ""} · ${escapeHtml(fm.blurb)}</div></div>`;
          if (canR) fr.onclick = () => startAncientBrew(fk);
          w.appendChild(fr);
        }
      }
    }, { count: `${knownFormulas.length} formula${knownFormulas.length === 1 ? "" : "s"}`, startCollapsed: !knownFormulas.length && !curCaul });
    collapsibleSection(body, "Heavenly Flames 异火榜", "alchemy.flames", w => {
      if (!disc.length) {
        w.appendChild(el("p", "note", "No Heavenly Flame clues uncovered yet. Explore fiery reaches, decipher the Ancient Flame Stele in Secret Realms, or follow the Heavenly Flame Saga."));
      } else {
        for (const fk of disc) {
          const fl = D.FLAME_BY_KEY[fk];
          const bound = c.flame === fk;
          const can = !bound && c.realm >= fl.minRealm;
          const fr = el("div", "listrow" + (bound ? " bound" : can ? "" : " disabled"));
          fr.innerHTML = `<div class="lr-ava tint-gold">${icon("flame", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(fl.name)} (${escapeHtml(fl.cn)})${bound ? " · BOUND" : ""}</div><div class="lr-sub">${bound ? escapeHtml(fl.blurb || fl.desc || "") : `Requires ${D.REALMS[fl.minRealm][0]} · +${Math.round((fl.alchemyBonus || 0) * 100)}% alch · ${Math.round((fl.combatBurn || 0) * 100)}% burn · Tap to subdue`}</div></div>`;
          if (can) fr.onclick = () => startFlameMini(fk);
          w.appendChild(fr);
        }
      }
    }, { count: flame ? flame.cn : disc.length ? `${disc.length} clue${disc.length === 1 ? "" : "s"}` : "None", startCollapsed: !disc.length });
    // ---- Wave 4 Spirit Tea & Wine Brewing (灵茶灵酒) ----
    const curBrew = E.activeBrewEffects(c);
    collapsibleSection(body, "Spirit Tea & Wine 灵茶灵酒", "alchemy.brews", w => {
      if (curBrew.key) w.appendChild(el("p", "note", `✦ Currently active: <b>${escapeHtml(curBrew.name)}</b> until age ${c.activeBrew.untilAge}.`));
      for (const b of D.SPIRIT_BREWS) {
        const can = c.herbs >= b.herbs && c.spiritStones >= b.stones;
        const br = el("div", "listrow" + (curBrew.key === b.key ? " bound" : can ? "" : " disabled"));
        br.innerHTML = `<div class="lr-ava">${itemIconHtml("brew", b.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(b.name)} (${escapeHtml(b.cn)})</div><div class="lr-sub">${b.herbs} 🌿 · ${b.stones} 💎 · ${b.duration} yrs · ${escapeHtml(b.blurb || b.desc || "")}</div></div>`;
        if (can) br.onclick = () => { logMessages(E.brewSpiritDrink(c, b.key)); renderProfile(); save(); openAlchemy(); };
        w.appendChild(br);
      }
    }, { count: curBrew.key ? curBrew.cn : D.SPIRIT_BREWS.length, startCollapsed: true });
    sheetBack(openActivities);
  });
}
const biomeIdx = key => Math.max(0, D.REGIONS.findIndex(r => r[0] === key));
const DANGER_TIER = d => d <= 0.9 ? "safe" : d <= 1.1 ? "moderate" : d <= 1.35 ? "dangerous" : d <= 1.7 ? "perilous" : "deadly";

function openAtlasHistory(focus = null, back = openWorldMap) {
  const c = state.c, a = c.world.atlas;
  openOverlay("History of the Continent", body => {
    const year = a.years + (c.world.year || 0);
    const dynasty = E.imperialDynastyName(c);
    body.appendChild(infoRows([["Dynasty", escapeHtml(dynasty)],["God Emperor",escapeHtml(a.foundingSurname + " " + a.factions.throne.founder)],
      ["Unification","Year "+a.unification],["Present","Year "+year],["World seed",a.seed+" · "+a.size+" · "+a.years+" years"]]));
    const names = Object.values(a.factions).sort((l,r) => l.name.localeCompare(r.name));
    if (a.fallenHouses?.length || a.dynasty) {
      const minor = names.filter(f => F.isRetainerFaction(f));
      body.appendChild(infoRows([
        ...(a.dynasty ? [["Reigns chronicled", a.dynasty.reigns.length + (a.dynasty.disputes.length ? " · " + a.dynasty.disputes.length + " disputed" : "")],
          ["Imperial Banners", a.dynasty.armies.length + " · " + a.dynasty.governors.length + " governors"]] : []),
        ...(a.fallenHouses?.length ? [["Fallen & dispossessed", escapeHtml(a.fallenHouses.map(h => h.name).join(" · "))]] : []),
        ...(minor.length ? [["Guilds & outsiders", escapeHtml(minor.map(f => f.name + " (" + f.kind + ")").join(" · "))]] : []),
      ]));
    }
    // Phase 4: recorded lives, monuments, tombs and provenance across the continent.
    if (a.historyVersion) {
      body.appendChild(infoRows([["Recorded lives", String(a.historicalFigures.length) + " · " + a.familyTrees.length + " family trees"],
        ["Monuments & tombs", a.monuments.length + " monuments · " + a.tombs.length + " tombs"],
        ["Traced treasures", a.artifactProvenance.length + " artifacts · " + a.manualProvenance.length + " manuals"],
        ...(a.lostSects.length ? [["Lost sects", a.lostSects.map(x => x.name).join(" · ")]] : [])]));
    }
    const lwRows = LW.livingWorldSummary(c.world);
    if (lwRows.length) body.appendChild(infoRows(lwRows.map(([k, v]) => [escapeHtml(k), escapeHtml(v)])));
    if (c.world.reuse) body.appendChild(infoRows([["Saved world", escapeHtml(c.world.reuse.name + " · " + c.world.reuse.lives + " former " + (c.world.reuse.lives === 1 ? "life" : "lives") + " · " + (a.elapsedYears || 0) + " years carried over")]]));
    const worldCodex = el("button", "atlas-btn");
    worldCodex.type = "button";
    worldCodex.textContent = "Search the World Codex · 万象世界志  ›";
    worldCodex.onclick = () => openWorldCodex(() => openAtlasHistory(focus, back));
    body.appendChild(worldCodex);
    const historySections = (parent, key) => {
      for (const [title, rows] of H.factionHistorySections(a, key, c.world.imperialSurname || a.foundingSurname)) {
        collapsibleSection(parent, title, "history.phase4." + title, inner => {
          inner.append(infoRows(rows.map(([k, v]) => [String(k), String(v ?? "")])));
        }, { count: rows.length, startCollapsed: true });
      }
    };
    const filter = crSelect("Follow a faction",[{v:"",t:"All records"},...names.map(f=>({v:f.key,t:f.name}))],focus || "",show);
    const results = el("div","atlas-records");
    body.append(filter,results);
    function show(key) {
      results.replaceChildren();
      const f = a.factions[key];
      if (f) {
        const parent = a.factions[f.patron];
        const living = c.world.npcs.filter(n=>n.alive && [n.localFaction,n.clanKey,n.sectKey].includes(key)).length;
        const seat = W.locById(c,f.seat);
        results.append(infoRows([["Rank",f.kind],["Founder",escapeHtml(key === "throne" ? a.foundingSurname + " " + f.founder : f.founder)],
          ["Founded","Year "+f.founded],...(f.tradition ? [["Tradition",f.tradition]] : []),
          ...(parent ? [["Patron",parent.name]] : []),...(f.charter ? [["At unification",f.charter]] : []),
          ...(f.fell ? [["Fell","Year "+f.fell]] : key === "throne" ? [] : [["Living members",living]])]));
        // Phase 3 dossier: dynasty, house, sect, guild or minor-faction details.
        const dossier = F.factionDossier(c.world, f);
        if (dossier.length) {
          const title = key === "throne" ? "Dynasty dossier" : F.isHouse(f) ? "House dossier" : F.isSect(f) ? "Sect dossier" : f.fell ? "Fallen order" : "Faction dossier";
          collapsibleSection(results, title, "history.dossier", inner => {
            inner.append(infoRows(dossier.map(([k, v]) => [escapeHtml(k), escapeHtml(String(v ?? ""))])));
          }, { count: dossier.length, startCollapsed: false });
        }
        const visit = el("button","atlas-btn");
        visit.textContent = "View seat · " + seat.name + "  ›";
        visit.onclick = () => openLocationCard(f.seat,()=>openAtlasHistory(key,back));
        results.append(visit);
        if (f.lineage?.length) {
          collapsibleSection(results, "Ancestral line", "history.lineage", inner => {
            const rows = [];
            for (let i = 0; i < f.lineage.length; i += 2) {
              const ancestor = f.lineage[i], partner = f.lineage[i+1];
              const title = ancestor.crowned ? " · Crowned " + ancestor.crowned : "";
              rows.push(["Born " + ancestor.birthYear, ancestor.name + title + " & " + partner.name]);
            }
            inner.append(infoRows(rows));
          }, { count: f.lineage.length / 2, startCollapsed: true });
        }
      }
      historySections(results, f ? key : null);
      const events = a.events.filter(e=>!key || e.key===key || e.other===key).reverse();
      for (const event of events) {
        const loc = W.locById(c,event.site);
        const row = el("button","atlas-event");
        row.append(el("small","", "YEAR " + event.year + "  ·  " + escapeHtml(loc.name) + "  ›"),el("span","",escapeHtml(event.text)));
        row.onclick = () => openLocationCard(loc.id,()=>openAtlasHistory(key,back));
        results.appendChild(row);
      }
    }
    show(focus);
    sheetBack(back);
  });
}

function openWorldMap() {
  const c = state.c;
  if (!c.world) W.ensureWorld(c, state.rng);
  const empire = E.ensureEmpire(c);
  const capitalId = empire.capitalLocId;
  const fiefId = E.ensureNobility(c).fiefLocId;
  openOverlay("The Realm 寰宇", body => {
    const locs = c.world.locations, here = W.currentLoc(c);
    const isDense = locs.length > 22;
    const livingNpcs = (c.world?.npcs || []).filter(n => n && n.alive);
    const denizenCounts = new Map();
    const demonLocs = new Map();
    for (const n of livingNpcs) {
      if (n.home != null) {
        denizenCounts.set(n.home, (denizenCounts.get(n.home) || 0) + 1);
        if (n.demonic) demonLocs.set(n.home, n);
      }
    }
    const activeWars = E.sectWarsActive(c);
    const warSects = new Set();
    for (const w of activeWars) { warSects.add(w.a); warSects.add(w.b); }
    const ownThreat = !!(c.ownSect && c.ownSect.threat);

    // ---- compact Realm Census banner ----
    const census = el("div", "realm-census");
    census.innerHTML = `<div class="rc-stat"><span class="rc-val">${locs.length}</span><span class="rc-lbl">${c.world.atlas ? "Hexes" : "Places"}</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${livingNpcs.length}</span><span class="rc-lbl">Residents</span></div>`
      + `<div class="rc-stat"><span class="rc-val">${E.activeSects(c).length}</span><span class="rc-lbl">Great Sects</span></div>`
      + `<div class="rc-stat${activeWars.length ? " rc-alert" : ""}"><span class="rc-val">${activeWars.length}</span><span class="rc-lbl">Active Wars</span></div>`;
    body.appendChild(census);

    const art = E.bestMovementArt(c), perDeed = E.hopsPerDeed(c), bd = Math.round(E.movementDodge(c) * 100);
    const speedTxt = `You cover <b>${perDeed} ${c.world.atlas ? perDeed === 1 ? "hex" : "hexes" : "road stages"}</b> per travel deed${art ? ` — ${escapeHtml(D.MOVEMENT_BY_KEY[art][1])} (${escapeHtml(E.moveRankName(E.moveFraction(c, art)))})` : ""}.${bd > 0 ? ` Your light-body skill also lends <b>+${bd}% dodge</b> in battle.` : ""}`;
    body.appendChild(el("p", "note", `You stand at <b>${escapeHtml(here ? here.name : "—")}</b>${here && here.cn ? ` (${escapeHtml(here.cn)})` : ""} — ${escapeHtml(W.typeOf(here).label)}. ${speedTxt}`));

    // A journey already underway: offer to ride on toward the remembered goal.
    if (c.journeyTo != null && c.journeyTo !== c.location && W.locById(c, c.journeyTo)) {
      const dest = W.locById(c, c.journeyTo), left = c.world.atlas ? E.plannedTravelDeeds(c, c.journeyTo, { mode: Hx.travelMode(c) }) : E.travelDeeds(c, c.journeyTo);
      const canTravel = c.age >= AGE_MIN.travel;
      const cont = el("button", "mbtn full" + (canTravel ? " primary" : ""));
      cont.innerHTML = `Continue to ${escapeHtml(dest.name)}<small>${canTravel ? deedTag("act") + " · " + left + " deed" + (left > 1 ? "s" : "") + " left" : "from age " + AGE_MIN.travel}</small>`;
      applySplashBtn(cont, "deed_travel");
      if (canTravel) cont.onclick = () => travelTo(c.journeyTo);
      else cont.disabled = true;
      body.appendChild(cont);
    }

    const nodeById = new Map();
    const labelById = new Map();
    const gatheringLocs = new Map();
    for (const g of E.activeGatherings(c)) gatheringLocs.set(g.locId, g);
    const echoLocs = new Set((c.world?.echoes || []).filter(e => !e.resolved && !e.conquered).map(e => e.locId));
    const calamityLocs = new Set(E.activeCalamities(c).flatMap(cal => cal.locations));
    const starfallLocs = new Set(E.activeStarfalls(c).map(s => s.locId));
    const asmOpenLoc = (c.world?.assembly?.active && c.world.assembly.locId != null) ? c.world.assembly.locId : null;
    if (c.world.atlas) {
      const marks = new Map();
      for (const l of locs) {
        if (demonLocs.has(l.id) || calamityLocs.has(l.id) || warSects.has(l.sectKey)) marks.set(l.id,"!");
        else if (starfallLocs.has(l.id) || gatheringLocs.has(l.id) || echoLocs.has(l.id) || asmOpenLoc === l.id) marks.set(l.id,"✦");
        else if (l.id === c.abodeLocation) marks.set(l.id,"⌂");
        else if (l.landmark || l.id === fiefId) marks.set(l.id,"◆");
      }
      drawAtlas(c,body,nodeById,marks,openLocationCard,openAtlasHistory);
    } else {
    // Existing road-map saves retain their original cartography.
    const map = el("div", "worldmap" + (isDense ? " dense" : ""));
    const activePath = (c.journeyTo != null && c.journeyTo !== c.location && W.locById(c, c.journeyTo))
      ? W.path(c, c.location, c.journeyTo) : null;
    const routeEdges = new Set();
    let routeLines = "";
    if (activePath && activePath.length > 1) {
      for (let i = 0; i < activePath.length - 1; i++) {
        const aId = activePath[i], bId = activePath[i + 1];
        routeEdges.add(Math.min(aId, bId) + "-" + Math.max(aId, bId));
        const a = locs[aId], b = locs[bId];
        if (a && b) {
          routeLines += `<line class="wm-route-glow" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`
            + `<line class="wm-route" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
        }
      }
    }
    const seen = new Set(); let roads = "";
    for (const a of locs) for (const bid of a.links || []) {
      const key = Math.min(a.id, bid) + "-" + Math.max(a.id, bid);
      if (seen.has(key)) continue; seen.add(key);
      if (routeEdges.has(key)) continue;
      const b = locs[bid]; if (b) roads += `<line class="wm-road" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
    }

    map.innerHTML = `<svg class="wm-rings" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <circle cx="50" cy="50" r="60" class="wm-ring r4"/>
        <circle cx="50" cy="50" r="47" class="wm-ring r3"/>
        <circle cx="50" cy="50" r="33" class="wm-ring r2"/>
        <circle cx="50" cy="50" r="20" class="wm-ring r1"/>
      </svg>
      <svg class="wm-watermark" viewBox="0 0 400 296" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path class="wm-peak far" d="M-10 296 36 226 78 258 134 202 188 248 250 198 308 244 360 212 410 296Z"/>
        <path class="wm-peak near" d="M-10 296 22 254 68 274 114 238 164 272 224 240 286 270 342 236 410 296Z"/>
        <path class="wm-cloud" d="M26 52c14-9 32-8 44 0 9-5 24-4 32 3H18c2-3 5-3 8-3Z"/>
        <path class="wm-cloud" d="M286 42c16-10 38-9 50 1 10-5 22-3 28 3h-86c3-3 5-4 8-4Z"/>
        <g class="wm-compass" transform="translate(362 258)">
          <circle cx="0" cy="0" r="19" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="2 2" opacity=".55"/>
          <circle cx="0" cy="0" r="13" fill="none" stroke="currentColor" stroke-width=".8" opacity=".45"/>
          <path d="M0-18 3.2-3.2 18 0 3.2 3.2 0 18-3.2 3.2-18 0-3.2-3.2Z" fill="currentColor" opacity=".32"/>
          <path d="M0-18 2.6-2.6 0 0-2.6-2.6Z" fill="currentColor" opacity=".82"/>
          <text x="0" y="-21" text-anchor="middle" font-size="7.5" fill="currentColor" opacity=".75">北</text>
        </g>
      </svg>
      <svg class="wm-roads" viewBox="0 0 100 100" preserveAspectRatio="none">${roads}${routeLines}</svg>`;

    const labelLayer = el("div", "wm-labels");
    const labelCandidates = [];
    const nodeIconSize = isDense ? 11 : 13;
    for (const loc of locs) {
      const isHere = loc.id === c.location;
      const isDest = !!(activePath && loc.id === c.journeyTo);
      const isAbode = c.abodeLocation === loc.id;
      const isSeat = !!loc.sectKey && !loc.ruinOf;
      const hasDemon = demonLocs.has(loc.id);
      const hasGathering = gatheringLocs.has(loc.id);
      const hasEcho = echoLocs.has(loc.id);
      const hasCalamity = calamityLocs.has(loc.id);
      const hasStarfall = starfallLocs.has(loc.id);
      const hasAssembly = asmOpenLoc === loc.id;
      const hasLandmark = !!loc.landmark;
      const atWar = (loc.sectKey && warSects.has(loc.sectKey)) || (ownThreat && isAbode);
      const cls = [
        "wm-node",
        loc.id === capitalId ? "wm-capital" : "",
        loc.id === fiefId ? "wm-fief" : "",
        `biome-${biomeIdx(loc.biome)}`,
        isHere ? "here" : "",
        isDest ? "dest" : "",
        isSeat ? "seat" : "",
        isAbode ? "abode" : "",
        hasDemon ? "has-demon" : "",
        hasCalamity ? "has-calamity" : "",
        hasStarfall ? "has-starfall" : "",
        hasAssembly ? "has-assembly" : "",
        hasLandmark ? "has-landmark" : "",
        hasGathering ? "has-gathering" : "",
        hasEcho ? "has-echo" : "",
        atWar ? "at-war" : "",
      ].filter(Boolean).join(" ");
      const node = el("button", cls);
      node.type = "button";
      node.style.left = loc.x + "%"; node.style.top = loc.y + "%";
      let badges = "";
      if (hasCalamity) badges += `<span class="wm-badge wm-badge-calamity" aria-hidden="true">☄</span>`;
      else if (hasDemon) badges += `<span class="wm-badge wm-badge-demon" aria-hidden="true">☄</span>`;
      if (atWar) badges += `<span class="wm-badge wm-badge-war" aria-hidden="true">⚔</span>`;
      if (hasAssembly) badges += `<span class="wm-badge wm-badge-assembly" aria-hidden="true">🏮</span>`;
      else if (hasStarfall) badges += `<span class="wm-badge wm-badge-starfall" aria-hidden="true">🌠</span>`;
      else if (hasGathering) badges += `<span class="wm-badge wm-badge-gathering" aria-hidden="true">✦</span>`;
      else if (hasLandmark) badges += `<span class="wm-badge wm-badge-landmark" aria-hidden="true">◈</span>`;
      else if (hasEcho) badges += `<span class="wm-badge wm-badge-echo" aria-hidden="true">◈</span>`;
      const pin = loc.id === capitalId
        ? '<svg class="wm-crown" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="m3 7 5 4 4-7 4 7 5-4-2 12H5Z" fill="currentColor"/></svg>'
        : icon(W.typeOf(loc).icon, { size: nodeIconSize });
      if (loc.id === capitalId || loc.id === fiefId) {
        badges += `<span class="wm-court-badge">${[loc.id === capitalId ? "帝都" : "", loc.id === fiefId ? "封地" : ""].filter(Boolean).join(" · ")}</span>`;
      }
      node.innerHTML = pin + badges;
      const ariaExtra = [
        loc.id === capitalId ? "Imperial Capital" : "",
        loc.id === fiefId ? "your fief" : "",
        isHere ? "current location" : "",
        isDest ? "active destination" : "",
        isAbode ? "your abode" : "",
        hasDemon ? "demon threat" : "",
        atWar ? "sect war" : "",
      ].filter(Boolean).join(", ");
      node.setAttribute("aria-label", ariaExtra ? `${loc.name} (${ariaExtra})` : loc.name);
      node.onclick = () => openLocationCard(loc.id);
      map.appendChild(node);
      nodeById.set(loc.id, node);

      if (isHere || isDest || isAbode || isSeat) {
        const prio = isHere ? 4 : isDest ? 3 : isAbode ? 2 : 1;
        labelCandidates.push({ loc, isHere, isDest, isAbode, prio });
      }
    }
    const placedLabels = [];
    const colX = isDense ? 21 : 25, colY = isDense ? 8 : 9;
    labelCandidates.sort((a, b) => b.prio - a.prio);
    for (const item of labelCandidates) {
      const { loc, isHere, isDest, isAbode, prio } = item;
      const align = loc.x < 19 ? "align-left" : loc.x > 81 ? "align-right" : "align-mid";
      const prefAbove = loc.y > 80;
      const tryPos = above => ({ x: Math.max(4, Math.min(96, loc.x)), y: loc.y + (above ? -7 : 7), above });
      const collides = pt => placedLabels.some(p => Math.abs(p.x - pt.x) < colX && Math.abs(p.y - pt.y) < colY);
      let chosen = tryPos(prefAbove);
      if (collides(chosen)) {
        const alt = tryPos(!prefAbove);
        if (!collides(alt) && alt.y > 6 && alt.y < 94) chosen = alt;
        else if (prio === 1) continue; // skip crowded secondary sect label rather than overlapping
      }
      placedLabels.push(chosen);
      const pos = chosen.above ? "pos-above" : "pos-below";
      const kindCls = isHere ? "lbl-here" : isDest ? "lbl-dest" : isAbode ? "lbl-abode" : "lbl-seat";
      const lbl = el("span", `wm-label ${align} ${pos} ${kindCls}`);
      lbl.style.left = chosen.x + "%";
      lbl.style.top = loc.y + "%";
      const prefix = isHere ? "★ " : isDest ? "◈ " : isAbode ? "⌂ " : "";
      lbl.textContent = prefix + loc.name;
      labelLayer.appendChild(lbl);
      labelById.set(loc.id, lbl);
    }
    map.appendChild(labelLayer);
    body.appendChild(map);

    // ---- compact biome-danger & omen legend ----
    const legend = el("div", "wm-legend");
    const biomesHtml = D.REGIONS.map((r, i) =>
      `<span class="wm-leg-b"><i class="wm-dot biome-${i}"></i>${escapeHtml(DANGER_TIER(r[3]))} <em>×${r[3]}</em></span>`
    ).join("");
    const marksHtml = `<span class="wm-leg-m"><i class="wm-mk here">★</i>Here</span>`
      + (activePath ? `<span class="wm-leg-m"><i class="wm-mk route">┅</i>Route</span>` : "")
      + `<span class="wm-leg-m"><i class="wm-mk abode">●</i>Abode</span>`
      + `<span class="wm-leg-m"><i class="wm-mk demon">☄</i>Demon</span>`
      + `<span class="wm-leg-m"><i class="wm-mk war">⚔</i>War</span>`;
    legend.innerHTML = `<div class="wm-leg-row">${biomesHtml}</div><div class="wm-leg-row wm-leg-marks">${marksHtml}</div>`;
    body.appendChild(legend);
    }

    // ---- filter pills + search above Places of the Realm ----
    const distances = W.travelDistances(c), pace = E.hopsPerDeed(c);
    const ordered = locs.slice().sort((a,b) => distances[a.id] - distances[b.id] || a.id - b.id);
    const isThreatLoc = loc => demonLocs.has(loc.id) || calamityLocs.has(loc.id) || (loc.sectKey && warSects.has(loc.sectKey)) || (ownThreat && c.abodeLocation === loc.id) || (loc.unrest || 0) >= (c.world.atlas ? 45 : 1);
    const matchesCategory = (loc, f) => {
      if (f === "all") return true;
      const t = W.typeOf(loc);
      if (f === "settlements") return !loc.sectKey && (["city", "town", "village", "academy"].includes(loc.type) || (t.settle && t.market));
      if (f === "sects") return c.world.atlas?.factions[loc.seatOf]?.kind === "Lesser sect" || (!!loc.sectKey && !loc.ruinOf) || loc.type === "sect" || (!!c.ownSect && c.abodeLocation === loc.id);
      if (f === "wilds") return ["wild", "ruin", "frontier", "sanctum"].includes(loc.type) || (!t.market && (t.hunt > 0 || t.delve > 0));
      if (f === "threats") return isThreatLoc(loc);
      return true;
    };
    const catCounts = {
      all: ordered.length,
      settlements: ordered.filter(l => matchesCategory(l, "settlements")).length,
      sects: ordered.filter(l => matchesCategory(l, "sects")).length,
      wilds: ordered.filter(l => matchesCategory(l, "wilds")).length,
      threats: ordered.filter(l => matchesCategory(l, "threats")).length,
    };

    let activeFilter = "all";
    let searchQuery = "";
    const pills = pillBar(body, "Filter places of the realm", [
      { key: "all", label: "All", count: catCounts.all },
      { key: "settlements", label: "Settlements", count: catCounts.settlements },
      { key: "sects", label: "Sects", count: catCounts.sects },
      { key: "wilds", label: "Wilds & Ruins", count: catCounts.wilds },
      { key: "threats", label: "Threats", count: catCounts.threats },
    ], activeFilter, next => {
      activeFilter = next;
      pills.update(activeFilter);
      renderPlaces();
    });
    searchBox(body, "Search places, sects, biomes, traits…", val => {
      searchQuery = val.trim().toLowerCase();
      renderPlaces();
    });

    const placesHead = el("div", "section-h");
    const placesWrap = el("div", "ui-list-wrap");
    body.append(placesHead, placesWrap);

    const matchesPlace = loc => {
      if (!matchesCategory(loc, activeFilter)) return false;
      if (!searchQuery) return true;
      const reg = D.REGION_BY_KEY[loc.biome];
      const sectName = loc.sectKey && D.SECT_BY_KEY[loc.sectKey] ? D.SECT_BY_KEY[loc.sectKey][1] : "";
      const trait = loc.trait ? locTraitMeta(loc.trait) : null;
      const hay = `${c.world.atlas ? locationOrigin(c,loc) : ""} ${loc.name} ${loc.cn || ""} ${W.typeOf(loc).label} ${reg ? reg[1] : ""} ${sectName} ${trait ? trait.label : ""}`.toLowerCase();
      return hay.includes(searchQuery);
    };

    const renderPlaces = () => {
      const filtering = activeFilter !== "all" || searchQuery.length > 0;
      const matched = ordered.filter(matchesPlace);
      const matchIds = new Set(matched.map(l => l.id));

      for (const loc of locs) {
        const node = nodeById.get(loc.id);
        const lbl = labelById.get(loc.id);
        const hit = matchIds.has(loc.id);
        if (node) {
          node.classList.toggle("wm-dim", filtering && !hit);
          node.classList.toggle("wm-match", filtering && hit);
        }
        if (lbl) lbl.classList.toggle("wm-dim", filtering && !hit);
      }

      placesHead.innerHTML = `<span>Places of the Realm</span><span class="sh-count">${filtering ? `${matched.length}/${ordered.length}` : ordered.length}</span>`;
      placesWrap.innerHTML = "";
      if (!matched.length) {
        placesWrap.appendChild(el("p", "note", activeFilter === "threats" && !searchQuery
          ? "Peace holds across the realm — no demons, sect wars, or unrest threaten the map right now."
          : "No places match your filter or search."));
        return;
      }
      for (const loc of matched) {
        const reg = D.REGION_BY_KEY[loc.biome], danger = reg ? reg[3] : 1;
        const cost = Math.ceil((distances[loc.id] ?? 99) / pace);
        const hasDemon = demonLocs.has(loc.id);
        const atWar = (loc.sectKey && warSects.has(loc.sectKey)) || (ownThreat && c.abodeLocation === loc.id);
        const trait = loc.trait ? locTraitMeta(loc.trait) : null;
        const nHere = denizenCounts.get(loc.id) || 0;
        const seat = c.world.atlas?.factions[loc.seatOf];
        const tags = [W.typeOf(loc).label,
          seat && !seat.fell && !loc.sectKey && seat.key !== "throne" ? seat.name : null,
          loc.id === capitalId ? "Imperial Capital 帝都" : null,
          loc.id === fiefId ? "Your Fief 封地" : null,
          loc.sectKey && D.SECT_BY_KEY[loc.sectKey] ? (loc.ruinOf ? "☠ ruins of the " : "⚑ ") + D.SECT_BY_KEY[loc.sectKey][1].split(" (")[0] : null,
          trait ? "✦ " + trait.label : null,
          c.abodeLocation === loc.id ? (c.ownSect ? "⚑ your sect's seat" : "your abode") : null,
          hasDemon ? "☄ Demon" : null,
          atWar ? "⚔ At War" : null,
          nHere > 0 ? `${nHere} residents` : null].filter(Boolean);
        const dist = loc.id === c.location ? "here" : `${cost} deed${cost > 1 ? "s" : ""} away`;
        const row = el("div", "listrow" + (loc.id === c.location ? " bound" : ""));
        row.innerHTML = `<div class="lr-ava biome-${biomeIdx(loc.biome)}">${icon(W.typeOf(loc).icon, { size: 18 })}</div><div class="lr-main"><div class="lr-title">${loc.id === c.location ? "★ " : ""}${escapeHtml(loc.name)} <span class="lr-sub" style="display:inline">· ${escapeHtml(dist)}</span></div><div class="lr-sub">${escapeHtml(tags.join(" · "))} · ${escapeHtml(reg ? reg[1] : "")} (${escapeHtml(DANGER_TIER(danger))})</div></div>`;
        row.onclick = () => openLocationCard(loc.id);
        placesWrap.appendChild(row);
      }
    };
    renderPlaces();
    sheetBack(actAdventure);
  });
}
function openLocationCard(id, back = openWorldMap) {
  const c = state.c, loc = W.locById(c, id);
  if (!loc) return;
  E.ensurePopulation(c, state.rng);
  const reg = D.REGION_BY_KEY[loc.biome], danger = reg ? reg[3] : 1, t = W.typeOf(loc);
  openOverlay(loc.name, body => {
    // Phase 6 fog of war: an uncharted hex keeps its biome, type, geography, lore,
    // garrisons, local events and residents hidden (as on the atlas); you may still
    // plan and travel there.
    Hx.ensureExploration(c);
    const charted = !c.world.atlas || id === c.location || Hx.isRevealed(c, id);
    if (charted) {
      body.appendChild(el("p", "note", `<b>${escapeHtml(loc.name)}</b>${loc.cn ? ` (${escapeHtml(loc.cn)})` : ""} — ${escapeHtml(t.label)} of the ${escapeHtml(reg ? reg[1] : "")}${reg ? ` (${escapeHtml(reg[2])})` : ""}.`));
      body.appendChild(el("p", "note", escapeHtml(t.blurb)));
    } else {
      body.appendChild(el("p", "note", `<b>${escapeHtml(loc.name)}</b> — uncharted ground.`));
      body.appendChild(el("p", "note", "🌫 Uncharted — your map shows only rumor of this hex. Buy a provincial chart, follow a rumor or travel nearby to chart it."));
    }
    if (charted) {
    if (c.world.atlas) {
      const f = c.world.atlas.factions[loc.seatOf || loc.domain];
      body.appendChild(el("p","note", escapeHtml(locationOrigin(c,loc))));
      const past = el("button","atlas-btn");
      past.textContent = f.name + " · History ›";
      past.onclick = () => openAtlasHistory(f.key,()=>openLocationCard(id,back));
      body.appendChild(past);
      if (loc.relic) {
        const r = loc.relic;
        body.appendChild(el("p","note",escapeHtml(D.ARTIFACT_BY_KEY[r.key][1]+" · sealed in year "+r.buried+
          (r.foundBy ? " · recovered by "+r.foundBy : " · requires Foundation Establishment or Body Realm 3"))));
        if (id === c.location && !r.foundBy) {
          const recover = el("button","mbtn primary full","Open the sealed vault <small>"+deedTag("act")+"</small>");
          recover.disabled = !c.awakened || Math.max(c.realm,c.bodyRealm||0)<3;
          recover.onclick = () => runTimed(()=>E.recoverRelic(c),"act",{stay:()=>openLocationCard(id,back)});
          body.appendChild(recover);
        }
      }
      // Phase 4: monuments, tombs, the lives behind a ruin and the provenance of what lies here.
      const lore = H.locationHistoryRows(c.world.atlas, loc, c.world.imperialSurname || c.world.atlas.foundingSurname);
      if (lore.length) body.appendChild(infoRows(lore));
    }
    const livingRows = charted ? LW.locationLivingRows(loc) : [];
    if (livingRows.length) body.appendChild(infoRows(livingRows.map(([k, v]) => [escapeHtml(k), escapeHtml(v)])));
    const geo = charted ? geographyLines(c, loc) : [];   // Phase 2: region, climate, vein line, routes, population
    if (geo.length) {
      const card = el("div", "note loc-geography");
      card.innerHTML = geo.map(line => escapeHtml(line)).join("<br>");
      body.appendChild(card);
    }
    const capital = E.getImperialCapital(c);
    const nob = E.ensureNobility(c);
    const isCapital = loc === capital;
    const isFief = nob.rank > 0 && nob.fiefLocId === id;
    const isPreceptorSeat = c.statePreceptor?.locId === id;
    if (isCapital || isFief || isPreceptorSeat) {
      const rows = [];
      if (isCapital) rows.push(["Imperial Capital 帝都", `${E.imperialDynastyName(c)} · ${sittingSovereignLabel(E.getSittingSovereign(c))}`]);
      if (isFief) rows.push(["Your Fief 封地", loc.name]);
      if (isPreceptorSeat) rows.push(["State Preceptor Seat 国师府", loc.name]);
      body.appendChild(infoRows(rows));
      const court = leafGrid(body);
      if (isCapital) court.mk("Enter Imperial Court 朝堂", "Dynasty, Sovereign & peers", () => openNobilityCourt());
      if (isFief) court.mk("Manage Fief 封地", "Levies & local affairs", () => openNobilityCourt("Fief"));
    }
    const trait = charted && loc.trait ? locTraitMeta(loc.trait) : null;
    if (trait) {
      const card = el("div", "loc-trait-card");
      card.innerHTML = `<div class="lt-badge">${icon(trait.icon, { size: 14 })}<span>${escapeHtml(trait.label)}</span></div>`
        + (trait.blurb ? `<div class="lt-blurb">${escapeHtml(trait.blurb)}</div>` : "");
      body.appendChild(card);
    }
    const vein = W.veinInfoOf(loc);
    const sent = E.regionalSentiment(c, id);
    const lmSpec = loc.landmark && D.LANDMARK_BY_KEY[loc.landmark.key];
    const ctrlLabel = loc.controlSect === "own"
      ? (c.ownSect ? `${c.ownSect.name} (Your Sect)` : "Your Banner")
      : (loc.controlSect && D.SECT_BY_KEY[loc.controlSect] ? D.SECT_BY_KEY[loc.controlSect][1].split(" (")[0] : "Independent");
    const rows = [
      ["Region", `${reg ? reg[1] : ""} · ${DANGER_TIER(danger)} (×${danger})`, "region"],
      ["Spirit Vein 灵脉", `${vein[1]} (${vein[2]}) · ${vein[3] >= 0 ? "+" : ""}${Math.round(vein[3] * 100)}% qi`],
      ["Order & Trade", `Prosperity ${Math.round(loc.prosperity ?? 50)} · Unrest ${Math.round(loc.unrest || 0)}`],
      ...(() => {   // what presses on the land, and where it is settling
        const ord = E.regionalOrder(c, loc), u = Math.round(loc.unrest || 0);
        if (!ord.factors.length && u <= ord.unrest + 2) return [];
        return [["Order settling toward", `Unrest ${ord.unrest} · Prosperity ${ord.prosperity}${ord.factors.length ? ` — ${ord.factors.join("; ")}` : ""}`]];
      })(),
      ["Regional Sentiment 风评", `${sent.label} (${sent.cn}) · ${sent.score >= 0 ? "+" : ""}${Math.round(sent.score)}`],
      ["Sphere of Influence", ctrlLabel],
      ["Market", W.locMarket(loc) ? (loc.landmark?.key === "spirit_market" ? "yes — Grand Spirit Emporium" : "yes — buy & sell here") : "none (the wilds)"],
    ];
    if (lmSpec) rows.push(["World Landmark 奇观", `${lmSpec.name} (${lmSpec.cn})${loc.landmark.legacy ? " · Past-Era Relic" : ""}`]);
    if (loc.sectKey && D.SECT_BY_KEY[loc.sectKey]) {
      const razed = loc.ruinOf ? E.sectStanding(c, loc.sectKey).destroyed : null;
      rows.push(loc.ruinOf ? ["Ruined sect seat", `${D.SECT_BY_KEY[loc.sectKey][1]} — eradicated${razed?.by ? ` by ${razed.by}` : ""}`] : ["Sect seat", D.SECT_BY_KEY[loc.sectKey][1]]);
    }
    if (t.delve > 0) rows.push(["Secret realms", "sealed ruins to delve"]);
    if (c.abodeLocation === id) rows.push(["Your abode", c.ownSect ? `mountain seat of the ${c.ownSect.name}` : "rooted here"]);
    body.appendChild(infoRows(charted ? rows : [["Charted", "No — only rumor reaches you of this hex"]]));
    // A great sect's seat can be assaulted from its gates or any place on its roads.
    const seatKey = loc.sectKey && !loc.ruinOf && E.sectActive(c, loc.sectKey) ? loc.sectKey : null;
    if (seatKey && c.awakened && seatKey !== c.sectKey) {
      const plan = E.sectCampaignPlan(c, seatKey, {});
      const sName = D.SECT_BY_KEY[seatKey][1].split(" (")[0];
      const box = el("div", "w3-callout" + (D.SECT_BY_KEY[seatKey][2] === "demonic" ? " danger" : ""),
        `<strong>⚔ Sect Campaign · ${escapeHtml(sName)} (征伐)</strong><p>Garrison ${fmtMight(plan.garrison)} · your host ${fmtMight(plan.mine)}${plan.allies.length ? ` (${plan.allies.length} all${plan.allies.length > 1 ? "ies" : "y"})` : " (alone)"} · field ${Math.round(plan.odds * 100)}%${plan.canEradicate ? " · <b>can be eradicated</b>" : ""}.${plan.ok ? "" : ` ${escapeHtml(plan.reason)}`}</p>`);
      body.appendChild(box);
      leafGrid(box).mk(`Assault the ${escapeHtml(sName)}`, plan.ok ? "see odds, allies & consequences" : "see what it would take",
        () => openSectCampaign(seatKey, {}, () => openLocationCard(id)), { full: true, primary: plan.ok, splash: "deed_sect_war" });
    } else if (loc.ruinOf) {
      const razed = E.sectStanding(c, loc.ruinOf).destroyed;
      body.appendChild(el("div", "w3-callout", `<strong>☠ Ruins of the ${escapeHtml(D.SECT_BY_KEY[loc.ruinOf][1].split(" (")[0])}</strong><p>Eradicated${razed?.by ? ` by ${escapeHtml(razed.by)}` : ""}. Its halls stand empty; scavengers delve the sealed vaults below.</p>`));
    }
    const calLoc = E.calamityAtLoc(c, id);
    if (calLoc && D.CALAMITY_BY_KEY[calLoc.key]) {
      const cs = D.CALAMITY_BY_KEY[calLoc.key];
      const calBox = el("div", "w3-callout danger", `<strong>☄ World Calamity · ${escapeHtml(cs.name)} (${escapeHtml(cs.cn)})</strong><p>${escapeHtml(cs.blurb)}${id === c.location ? "" : " Travel here to quell or exploit it."}</p>`);
      body.appendChild(calBox);
      if (id === c.location) {
        const cg = leafGrid(body);
        cg.mk(`Quell ${cs.name} 镇压天灾`, `${D.REALMS[cs.minRealm][0]} · ${cs.quellCost ? cs.quellCost + " 💎" : "combat"}${cs.quellHerbs ? ` · ${cs.quellHerbs} 🌿` : ""}${cs.quellArray ? ` · Array ${cs.quellArray}+` : ""}`, () => { logMessages(E.quellCalamity(c, id, state.rng)); renderProfile(); save(); openLocationCard(id); }, { primary: true, splash: "ev_world_calamity" });
        cg.mk(`Harvest Chaos 趁劫掠夺`, `+${cs.exploitGain} 💎 · cores &amp; qi · ${cs.exploitKarma} Karma`, () => { logMessages(E.exploitCalamity(c, id, state.rng)); renderProfile(); save(); openLocationCard(id); }, { disabled: c.realm < cs.minRealm || calLoc.lastHarvestAge === c.age });
      }
    }
    const gLoc = E.gatheringAtLoc(c, id);
    if (gLoc) {
      const gt = D.GATHERING_TYPES[gLoc.type];
      body.appendChild(el("div", "w3-callout", `<strong>✦ Active Gathering · ${escapeHtml(gLoc.name)} (${escapeHtml(gt?.cn || "")})</strong><p>${escapeHtml(gt?.blurb || "")}${id === c.location ? " Open Adventure to participate!" : " Travel here before it closes."}</p>`));
    }
    const echoLoc = (c.world?.echoes || []).find(e => e.locId === id && !e.resolved && !e.conquered);
    if (echoLoc) {
      body.appendChild(el("div", "w3-callout", `<strong>◈ Past-Life Echo · Will of ${escapeHtml(echoLoc.name)} (前世遗迹)</strong><p>A sealed inheritance from an earlier life rests amid these ruins.${id === c.location ? " Challenge it from Adventure!" : " Travel here to claim it."}</p>`));
    }
    // Wave 6 Starfall Crater (星陨坑)
    const sfLoc = W.starfallAt(c, id);
    if (sfLoc) {
      body.appendChild(el("div", "w3-callout", `<strong>🌠 Starfall Crater · 星陨天降</strong><p>A blazing celestial meteor struck ${escapeHtml(loc.name)}, exposing ${sfLoc.starCores} Star-Core${sfLoc.starCores === 1 ? "" : "s"} and Star-Iron ore (fades in ${Math.max(1, sfLoc.expiresAge - c.age)} yr).${id === c.location ? "" : " Travel here before rivals claim it."}</p>`));
      if (id === c.location) {
        const sfg = leafGrid(body);
        sfg.mk("Harvest Star-Cores 采摘星核", `+${sfLoc.starCores} Star-Core &amp; Star-Iron ore`, () => { logMessages(E.harvestStarfall(c, id, state.rng, "core")); renderProfile(); save(); openLocationCard(id); }, { primary: true, splash: "ev_starfall_crater" });
        sfg.mk("Comprehend Star-Scripture 参悟星纹", "+10–20 Dao Insight", () => { logMessages(E.harvestStarfall(c, id, state.rng, "scripture")); renderProfile(); save(); openLocationCard(id); });
        sfg.mk("Infuse Spirit Vein 引星灌脉", "+1 Vein Grade &amp; surge of Qi", () => { logMessages(E.harvestStarfall(c, id, state.rng, "vein")); renderProfile(); save(); openLocationCard(id); });
        sfg.mk("Duel Crater Rival 夺星论剑", sfLoc.rivalDueled ? "rival already bested at this crater" : "contest a rival prodigy for 1 bonus Star-Core", () => {
          const foe = C.makeStarfallRivalEnemy(c, state.rng);
          startBattle(foe, { title: "Starfall Contest · 夺星之战", map: "battlefield" }, outcome => {
            if (c.alive && outcome === "win") { sfLoc.rivalDueled = true; c.starCores = (c.starCores || 0) + 1; logMessages(["✦ You defeat the rival prodigy and claim a bonus Star-Core from the crater's rim!"]); }
            renderProfile(); save(); if (!c.alive) checkDeath(); else openLocationCard(id);
          });
        }, { disabled: !!sfLoc.rivalDueled });
      }
    }
    // Wave 6 Grand Daoist Assembly (群仙大会)
    const asmLoc = W.assemblyAt(c, id);
    if (asmLoc) {
      const attended = asmLoc.attendedYear === c.age;
      body.appendChild(el("div", "w3-callout", `<strong>🏮 Grand Daoist Assembly · 群仙大会</strong><p>Once every twelve years, realm prodigies gather at ${escapeHtml(loc.name)} to compete for immortal renown.${attended ? " You have already entered this Assembly." : id === c.location ? " Choose one bracket to contest!" : " Travel here before the year turns!"}</p>`));
      if (id === c.location && !attended) {
        const ag = leafGrid(body);
        const runMartialRound = (round) => {
          const foe = C.makeAssemblyRivalEnemy(c, round, state.rng);
          startBattle(foe, { title: `Grand Assembly · Round ${round}/3`, map: "ring", solo: true, nonLethal: true, noSpoils: true }, outcome => {
            if (!c.alive) { checkDeath(); return; }
            if (outcome === "win") {
              if (round < 3) {
                logMessages([`✦ Round ${round} cleared! The crowd roars as your next rival ascends the lotus stage.`]);
                runMartialRound(round + 1);
              } else {
                logMessages(E.resolveAssemblyVictory(c, "martial", state.rng));
                renderProfile(); save(); openLocationCard(id);
              }
            } else {
              asmLoc.pendingBracket = null;
              logMessages([`Your martial run ends in Round ${round} of the Grand Daoist Assembly.`]);
              renderProfile(); save(); openLocationCard(id);
            }
          });
        };
        ag.mk("Martial Dao Arena 演武擂台", "3-round tactical gauntlet", () => {
          const r = E.competeAssemblyBracket(c, "martial", state.rng);
          logMessages(r);
          if (r.ok) runMartialRound(1);
        }, { primary: true, splash: "ev_grand_assembly" });
        ag.mk("Alchemy & Crafting Trial 丹器大比", "alchemy, arrays &amp; soul check", () => { logMessages(E.competeAssemblyBracket(c, "alchemy", state.rng)); renderProfile(); save(); openLocationCard(id); });
        ag.mk("Dao Debate Pavilion 论道天梯", "Dao tiers, Dao Heart &amp; soul check", () => { logMessages(E.competeAssemblyBracket(c, "debate", state.rng)); renderProfile(); save(); openLocationCard(id); }, { full: true });
      }
    }
    // Wave 5 World-Shaping Actions (改天换地) — right on the Location Card!
    if (c.ownSect && loc.controlSect !== "own" && (loc.links || []).some(lid => (c.abode > 0 && lid === c.abodeLocation) || W.locById(c, lid)?.controlSect === "own")) {
      const claimBtn = el("button", "mbtn full primary");
      claimBtn.innerHTML = loc.controlSect
        ? `Contest Spirit-Vein Territory 争夺灵脉<small>challenge ${escapeHtml(D.SECT_BY_KEY[loc.controlSect]?.[1]?.split(" (")[0] || loc.controlSect)} defenders for ${escapeHtml(loc.name)}</small>`
        : `Claim Neutral Territory 纳入版图<small>link ${escapeHtml(loc.name)} into ${escapeHtml(c.ownSect.name)}'s yearly tribute network</small>`;
      claimBtn.onclick = () => {
        const res = E.claimTerritoryNode(c, id);
        logMessages(res);
        if (res.ok && res.needsBattle) {
          const foe = C.makeVeinGuardianEnemy(c, loc, state.rng);
          startBattle(foe, { title: `Vein Campaign · ${loc.name}`, map: "battlefield" }, outcome => {
            if (c.alive) logMessages(E.resolveTerritoryClaim(c, id, outcome === "win"));
            renderProfile(); save(); if (!c.alive) checkDeath(); else openLocationCard(id);
          });
          return;
        }
        renderProfile(); save(); openLocationCard(id);
      };
      body.appendChild(claimBtn);
    }
    if (id === c.location && c.awakened) {
      collapsibleSection(body, "Shape This Land 改天换地", "loc.shape", w => {
        const wg = leafGrid(w);
        const grade = W.veinGradeOf(loc);
        const vSpec = D.specialtiesForBiome(loc.biome).find(sp => sp.key !== "beast_core");
        const vCost = 60 * grade;
        wg.mk("Nourish Spirit Vein 滋养灵脉", grade >= 5 ? "already Grade 5 Immortal Vein" : `Array 20+ · ${vCost} 💎 · 1 ${vSpec ? vSpec.name : "specialty"}`, () => { logMessages(E.nourishSpiritVein(c, id, state.rng)); renderProfile(); save(); openLocationCard(id); }, { disabled: grade >= 5 || (c.arraySkill || 0) < 20 || c.spiritStones < vCost || !(vSpec && (c.specialties?.[vSpec.key] || 0) >= 1), splash: "deed_spirit_vein" });
        wg.mk("Siphon Spirit Vein 抽取灵脉", grade <= 1 ? "no surplus vein qi" : `−1 vein · +Qi & +${35 * grade} 💎 · −18 Karma`, () => { logMessages(E.drainSpiritVein(c, id)); renderProfile(); save(); openLocationCard(id); }, { disabled: grade <= 1 });
        if (c.realm >= 6 && c.abodeLocation != null && c.abodeLocation !== id) {
          wg.mk("Relocate Vein → Abode 移脉定鼎", grade <= 1 ? "source vein too thin" : "move 1 grade to your Cave Abode", () => { logMessages(E.relocateSpiritVein(c, id)); renderProfile(); save(); openLocationCard(id); }, { full: true, disabled: grade <= 1 || W.veinGradeOf(W.locById(c, c.abodeLocation)) >= 5, splash: "deed_spirit_vein" });
        }
        if (t.settle) {
          const canLecture = c.realm >= 4 && c.lastDaoLectureAge !== c.age && (c.daos?.length || c.techniques?.some(k => E.techTier(c, k) >= 2) || c.customTechs?.some(x => x.tier >= 2));
          wg.mk("Hold Dao Lecture 开坛讲道", c.lastDaoLectureAge === c.age ? "already lectured this year" : c.realm < 4 ? "needs Golden Core (Realm 4+)" : "enlighten local NPCs · +Karma, +Insight, −unrest", () => { logMessages(E.holdDaoLecture(c, state.rng)); renderProfile(); save(); openLocationCard(id); }, { primary: !!canLecture, disabled: !canLecture, splash: "ev_dao_lecture" });
          wg.mk("Sponsor Settlement 兴建坊市", `100 💎 · +10 prosperity · draw wandering NPCs`, () => { logMessages(E.sponsorSettlement(c, id)); renderProfile(); save(); openLocationCard(id); }, { disabled: c.spiritStones < 100 });
        }
        if (sent.score <= -45 && c.realm >= 4) {
          wg.mk("Exact Dread Tribute 索取供奉", c.lastDreadTributeAge === c.age ? "collected this year" : "+stones & herbs · −18 Karma · +unrest", () => { logMessages(E.collectDreadTribute(c, id)); renderProfile(); save(); openLocationCard(id); }, { full: true, disabled: c.lastDreadTributeAge === c.age });
        }
        // Open Direct Trade Route (2-3 road hops away)
        const routeTargets = (c.world?.locations || []).filter(other => {
          if (other.id === id || (loc.links || []).includes(other.id)) return false;
          const rp = W.path(c, id, other.id, { roadsOnly: true });
          return rp && rp.length >= 3 && rp.length <= 4;
        }).slice(0, 3);
        if (routeTargets.length) {
          w.appendChild(el("div", "section-h", "Open Direct Trade Road 商道通衢"));
          for (const rt of routeTargets) {
            const hops = W.path(c, id, rt.id, { roadsOnly: true }).length - 1;
            const rCost = 70 * hops;
            const rr = el("div", "listrow" + (c.spiritStones >= rCost ? "" : " disabled"));
            rr.innerHTML = `<div class="lr-ava">${icon("compass", { size: 16 })}</div><div class="lr-main"><div class="lr-title">Link Road → ${escapeHtml(rt.name)} (${rCost} 💎)</div><div class="lr-sub">Cuts ${hops}-hop road to 1 direct stage · +6 prosperity to both hubs</div></div>`;
            if (c.spiritStones >= rCost) rr.onclick = () => { logMessages(E.openTradeRoute(c, id, rt.id)); renderProfile(); save(); openLocationCard(id); };
            w.appendChild(rr);
          }
        }
        // Construct World Landmark (奇观筑造)
        if (!loc.landmark) {
          w.appendChild(el("div", "section-h", "Construct World Landmark 奇观筑造"));
          for (const lm of D.WORLD_LANDMARKS) {
            const spName = D.SPECIALTY_BY_KEY[lm.specialty]?.name || lm.specialty;
            const can = c.realm >= lm.minRealm && (c.arraySkill || 0) >= lm.minArray && c.spiritStones >= lm.stones && c.herbs >= lm.herbs && (c.specialties?.[lm.specialty] || 0) >= 1;
            const lr = el("div", "listrow" + (can ? "" : " disabled"));
            lr.innerHTML = `<div class="lr-ava tint-gold">${icon(lm.key === "teleport_array" ? "dao" : "abode", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(lm.name)} (${escapeHtml(lm.cn)})</div><div class="lr-sub">${D.REALMS[lm.minRealm][0]} · Array ${lm.minArray}+ · ${lm.stones} 💎 · ${lm.herbs} 🌿 · 1 ${escapeHtml(spName)} · ${escapeHtml(lm.blurb)}</div></div>`;
            applySplashRow(lr, lm.key === "teleport_array" ? "deed_teleport_array" : "deed_world_monument");
            if (can) lr.onclick = () => { logMessages(E.buildLandmark(c, id, lm.key)); renderProfile(); save(); openLocationCard(id); };
            w.appendChild(lr);
          }
        }
      }, { count: lmSpec ? lmSpec.cn : `Vein G${W.veinGradeOf(loc)}`, startCollapsed: false });
    }
    const locals = c.relationships.filter(n => n.alive && n.home === id);
    if (locals.length) {
      const p = el("p", "note"); p.appendChild(document.createTextNode("People you know here: "));
      locals.slice(0, 8).forEach((n, i, arr) => {
        const a = el("span", "loc-person"); a.textContent = n.name; a.onclick = () => openPerson(n);
        p.appendChild(a); if (i < arr.length - 1) p.appendChild(document.createTextNode(", "));
      });
      p.appendChild(document.createTextNode("."));
      body.appendChild(p);
    }
    const denizens = ((c.world && c.world.npcs) || []).filter(n => n.alive && n.home === id)
      .sort((a, b) => (b.power || 0) - (a.power || 0));
    if (denizens.length) {
      const mortalCount = denizens.filter(n => E.isMortalNpc(n)).length;
      const hdr = loc.sectKey && !loc.ruinOf && D.SECT_BY_KEY[loc.sectKey]
        ? `The ${D.SECT_BY_KEY[loc.sectKey][1].split(" (")[0]} · ${denizens.length}`
        : `Residents Here · ${denizens.length - mortalCount} cultivators · ${mortalCount} mortals`;
      body.appendChild(el("div", "section-h", hdr));

      const GENIUS_ROOTS = new Set(["heavenly", "swordroot", "variant", "thunderroot", "iceroot", "voidroot", "chaos"]);
      const isHighRealm = n => (n.realm || 0) >= 4 || n.role === "sectmaster" || n.role === "elder" || (n.sectRank || 0) >= 3;
      const isGenius = n => n.role === "genius" || (n.title && !["Sect Master", "Grand Elder", "Elder"].includes(n.title)) || (n.geno && GENIUS_ROOTS.has(n.geno.rootKey));
      const isLocal = n => n.role === "rogue" || n.role === "world" || n.role === "disciple" || (!n.demonic && !isHighRealm(n) && !isGenius(n));

      const matchTier = (n, f) => {
        if (f === "all") return true;
        if (f === "cultivators") return !E.isMortalNpc(n);
        if (f === "mortals") return E.isMortalNpc(n);
        if (f === "high") return isHighRealm(n);
        if (f === "geniuses") return isGenius(n);
        if (f === "locals") return isLocal(n);
        return true;
      };

      const counts = {
        all: denizens.length,
        high: denizens.filter(isHighRealm).length,
        geniuses: denizens.filter(isGenius).length,
        locals: denizens.filter(isLocal).length,
        cultivators: denizens.length - mortalCount,
        mortals: mortalCount,
      };
      const PAGE_SIZE = 20;
      let tier = "all";
      let q = "";
      let shown = PAGE_SIZE;

      const pills = pillBar(body, "Filter cultivators dwelling here", [
        { key: "all", label: "All", count: counts.all },
        { key: "cultivators", label: "Cultivators", count: counts.cultivators },
        { key: "mortals", label: "Mortals", count: counts.mortals },
        { key: "high", label: "High Realm", count: counts.high },
        { key: "geniuses", label: "Geniuses", count: counts.geniuses },
        { key: "locals", label: "Locals", count: counts.locals },
      ], tier, next => {
        tier = next;
        shown = PAGE_SIZE;
        pills.update(tier);
        renderDenizens();
      });

      if (denizens.length > 15) {
        searchBox(body, "Search denizens by name, title, realm…", val => {
          q = val.trim().toLowerCase();
          shown = PAGE_SIZE;
          renderDenizens();
        });
      }

      const denizenWrap = el("div", "ui-list-wrap");
      body.appendChild(denizenWrap);

      const renderDenizens = () => {
        denizenWrap.innerHTML = "";
        const filtered = denizens.filter(n => {
          if (!matchTier(n, tier)) return false;
          if (!q) return true;
          const hay = `${n.name} ${n.title || ""} ${DENIZEN_ROLE_LABEL[n.role] || ""} ${n.occupation || ""} ${E.npcRealmName(n)}`.toLowerCase();
          return hay.includes(q);
        });
        if (!filtered.length) {
          denizenWrap.appendChild(el("p", "note", "No cultivators here match that filter."));
          return;
        }
        filtered.slice(0, shown).forEach(n => denizenWrap.appendChild(denizenRow(n)));
        if (filtered.length > shown) {
          const rem = filtered.length - shown;
          const more = el("button", "mbtn full ui-more-btn");
          more.innerHTML = `Show More<small>${Math.min(PAGE_SIZE, rem)} more · ${rem} remaining</small>`;
          more.onclick = () => { shown += PAGE_SIZE; renderDenizens(); };
          denizenWrap.appendChild(more);
        }
      };
      renderDenizens();
    }
    } else {
      body.appendChild(infoRows([["Charted", "No — only rumor reaches you of this hex"]]));
    }
    if (id === c.location) {
      body.appendChild(el("p", "note", "✦ You are here."));
      // The place is a hub: jump straight into what stands here.
      const acts = el("div", "menu-grid");
      const act = (label, sub, fn) => { const b = el("button", "mbtn"); b.innerHTML = `${escapeHtml(label)}<small>${escapeHtml(sub)}</small>`; b.onclick = fn; acts.appendChild(b); };
      if (W.locMarket(loc)) act("Visit the Market", "buy & sell here", () => openMarket("Market"));
      if (loc.sectKey && !loc.ruinOf && c.awakened) act("Sect Affairs", D.SECT_BY_KEY[loc.sectKey][1].split(" (")[0], openSect);
      if (c.abodeLocation === id) act("Your Abode", c.ownSect ? "your sect's seat" : "manage your home", openAbode);
      if (acts.children.length) body.appendChild(acts);
      if (c.world.atlas) expeditionActions(body, c, loc, () => openLocationCard(id, back));
    }
    else {
      const plan = c.world.atlas ? Hx.planRoute(c, c.location, id, { mode: Hx.travelMode(c) }) : null;
      const hops = plan ? plan.hops : W.travelHops(c, id), cost = plan ? Math.max(1, plan.deeds) : E.travelDeeds(c, id), avail = deedsLeft("act"), years = Math.ceil(cost / DEEDS_PER_CAT);
      const canTravel = c.age >= AGE_MIN.travel;
      if (plan) {   // Phase 6: terrain-priced route, danger, escort and companions
        const card = el("div", "note loc-route");
        card.innerHTML = Hx.routeSummaryLines(c, plan).map(line => escapeHtml(line)).join("<br>");
        body.appendChild(card);
        const modes = el("div", "seg");
        for (const mode of ["auto", ...Hx.TRAVEL_MODES]) {
          const b = el("button", Hx.travelMode(c) === mode ? "on" : "", escapeHtml(Hx.MODE_LABELS[mode]));
          b.onclick = () => { Hx.setTravelMode(c, mode); save(); openLocationCard(id, back); };
          modes.appendChild(b);
        }
        body.appendChild(modes);
      }
      body.appendChild(el("p", "note", canTravel ? `The route takes ${hops} step${hops > 1 ? "s" : ""} — ${cost} travel deed${cost > 1 ? "s" : ""} at your pace (${E.hopsPerDeed(c)}/deed). ${cost <= avail ? "You can reach it this year." : `Too far for one year — you'll rest at waystations along the way (about ${years} year${years > 1 ? "s" : ""} of travel).`}` : `You are too young to venture out into the world alone — travel opens at age ${AGE_MIN.travel}. For now, study this place from a distance.`));
      const go = el("button", "mbtn full" + (canTravel ? " primary" : ""));
      go.innerHTML = `Set out for ${escapeHtml(loc.name)}<small>${!canTravel ? "from age " + AGE_MIN.travel : cost <= avail ? `${deedTag("act")} ×${cost} · arrive this year` : `${avail > 0 ? deedTag("act") + " ×" + Math.min(avail, cost) + " · travel now, rest, continue" : "no Activity deeds left — age up first"}`}</small>`;
      applySplashBtn(go, "deed_travel");
      if (canTravel) go.onclick = () => travelTo(id);
      else go.disabled = true;
      body.appendChild(go);
    }
    sheetBack(back);
  });
}
// Phase 6 expedition actions for the hex you stand on: explore, gather, hunt,
// scout, rumors and provincial charts. Finds are preserved in the Codex.
function expeditionActions(body, c, loc, stay) {
  Hx.ensureExploration(c);
  const found = Hx.discoveriesAt(c, loc.id).filter(d => ["cave", "tomb", "hidden"].includes(d.kind));
  collapsibleSection(body, "Expedition 行旅探索", "loc.expedition", w => {
    const st = Hx.explorationStats(c);
    w.appendChild(el("p", "note", `Charted ${st.known}/${st.total} hexes · ${st.discoveries} discover${st.discoveries === 1 ? "y" : "ies"} in your Codex.` +
      (found.length ? ` Found here: ${found.map(d => escapeHtml(d.name)).join(", ")}.` : "")));
    const young = c.age < AGE_MIN.travel;
    const g = leafGrid(w);
    const run = fn => runTimed(() => { const r = fn(); save(); return r; }, "act", { stay });
    g.mk("Explore this Hex 探幽", young ? `from age ${AGE_MIN.travel}` : "caves · tombs · hidden sites", () => run(() => Hx.exploreHex(c, state.rng).messages), { disabled: young, deed: "act", splash: "deed_wander" });
    g.mk("Gather Herbs 采药", young ? `from age ${AGE_MIN.travel}` : `≈${Math.round(Hx.gatherYield(c, loc))} herbs · ${loc.terrain || "plains"}`, () => run(() => Hx.gatherAtHex(c, state.rng).messages), { disabled: young, deed: "act" });
    const herd = Hx.migrationsPassing(c, loc.id)[0];
    g.mk("Hunt the Land 狩猎", young ? `from age ${AGE_MIN.travel}` : `≈${Math.round(Hx.huntYield(c, loc))} stones${herd ? " · " + herd.name + " passing" : ""}`, () => run(() => Hx.huntAtHex(c, state.rng).messages), { disabled: young, deed: "act", splash: "deed_hunt_beast" });
    g.mk("Scout the Surroundings 望远", young ? `from age ${AGE_MIN.travel}` : "chart two rings of hexes", () => run(() => Hx.scoutAround(c)), { disabled: young, deed: "act" });
    if (W.locMarket(loc)) {
      g.mk("Hear Teahouse Rumors 茶馆传闻", `${Hx.rumoredSites(c).filter(s => !Hx.isExplored(c, s.locId)).length} rumored sites uncharted`, () => runTimed(() => { const r = Hx.gatherRumors(c); save(); return r; }, "social", { stay }), { deed: "social" });
      const provinces = [...new Set([loc.isIsland ? loc.island : loc.provinceId, ...(c.world.atlas.provinces || []).map(p => p.id), ...(c.world.atlas.islands || []).map(i => i.id)])]
        .filter(p => p != null && Hx.provinceHexes(c, p).some(h => !Hx.isExplored(c, h))).slice(0, 4);
      for (const p of provinces) {
        const price = Hx.mapPrice(c, p);
        g.mk(`Buy Chart: ${escapeHtml(Hx.provinceName(c, p))}`, `${price} stones · reveals the whole ${typeof p === "string" ? "isle" : "province"}`,
          () => runQuiet(() => { const r = Hx.buyProvinceMap(c, p); save(); renderProfile(); stay(); return r; }), { disabled: (c.spiritStones || 0) < price });
      }
    }
  });
}
// Travel is a journey by road, one hop per deed. A far place can't be reached
// in a single year's three deeds — you stop at a waystation and ride on after
// aging up. `c.journeyTo` remembers your destination so you can continue.
function travelTo(id) {
  const c = state.c;
  if (!ageAllows("travel")) return;
  const avail = deedsLeft("act");
  if (avail <= 0) {
    closeOverlay();
    logMessages(["You have no strength left for the road this year. Tap Age Up, then travel on."]);
    renderProfile(); return;
  }
  const perDeed = E.hopsPerDeed(c);                // road-stages covered per deed
  // Phase 6: on an atlas the leg is priced by terrain and the chosen travel mode.
  const leg = c.world.atlas ? E.plannedJourneyLeg(c, id, Math.min(avail, DEEDS_PER_CAT), { mode: Hx.travelMode(c) }) || E.journeyLeg(c, id, Math.min(avail, DEEDS_PER_CAT))
    : E.journeyLeg(c,id,Math.min(avail, DEEDS_PER_CAT));
  if (!leg) return;
  const { deeds, arriveId, left } = leg;
  spendDeeds("act", deeds);
  const roadMsgs = [];
  if (leg.plan) {
    Hx.revealPath(c, [c.location, ...leg.legs.map(l => l.to)], 1);
    for (const step of leg.legs) {
      const enc = Hx.rollRouteEncounter(c, step, state.rng, { mode: leg.plan.mode, escort: leg.plan.escort });
      if (enc) { roadMsgs.push(...Hx.applyRouteEncounter(c, enc)); break; }   // one tale per leg of travel
    }
  }
  // Travelling is practice: your footwork art ripens with the leagues you cross.
  const art = E.bestMovementArt(c);
  if (art) E.trainMovement(c, art, deeds * 7);
  c.location = arriveId; W.syncLocation(c);
  const caravanMsgs = [...roadMsgs, ...E.tickCaravanTravel(c, state.rng)];
  const dest = W.locById(c, id), at = W.locById(c, arriveId), reg = D.REGION_BY_KEY[at.biome];
  closeOverlay();
  // Phase 6: a hop dearer than this year's deeds keeps its paid toil for next time.
  if (leg.plan) Hx.recordJourneyProgress(c, leg.plan, leg); else c.journeyProgress = null;
  if (arriveId === id) {
    c.journeyTo = null;
    c.journeyProgress = null;
    const leap = perDeed >= 3 ? "You all but leap the mountains — " : "";
    logMessages([`${leap}You journey to ${dest.name}${dest.cn ? ` (${dest.cn})` : ""} — ${W.typeOf(dest).label} in the ${reg ? reg[1] : "wilds"}. ${reg && reg[3] > 1.1 ? `The dangers here run ×${reg[3]}.` : "A measure of safety, here."}`, ...caravanMsgs]);
  } else {
    c.journeyTo = id;
    if (!leg.hops && leg.plan) {
      const next = W.locById(c, leg.nextId);
      logMessages([`The way to ${next ? next.name : "the next hex"} is hard going. You toil on from ${at.name} — ${left} step${left > 1 ? "s" : ""} still ahead toward ${dest.name}. Age Up to refresh your deeds, then travel on.`, ...caravanMsgs]);
      endActivityYear();
      return;
    }
    logMessages([`The road to ${dest.name} is long. You break your journey at ${at.name} (${reg ? reg[1] : "the wilds"}) — ${left} step${left > 1 ? "s" : ""} still ahead. Age Up to refresh your deeds, then travel on.`, ...caravanMsgs]);
  }
  endActivityYear();
}
function openAchievements(backFn) {
  openOverlay("Achievements & Legacy", body => {
    const f = meta.favor();
    body.appendChild(el("p", "note", `Heavenly Favor: ${f} — every soul you raise is born with +${Math.min(15, f)} Comprehension and +${Math.min(10, Math.floor(f / 2))} Fortune. Feats persist across all reincarnations and new lives.`));
    for (const a of meta.list()) {
      const row = el("div", "listrow" + (a.got ? " bound" : " disabled"));
      row.innerHTML = `<div class="lr-ava ${a.got ? "tint-gold" : ""}">${icon(a.got ? "trophy" : "lock", { size: 22 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(a.name)}</div><div class="lr-sub">${escapeHtml(a.desc)}</div></div>`;
      body.appendChild(row);
    }
    if (backFn) sheetBack(backFn);
  });
}
function openBeast() {
  const c = state.c;
  if (!c.beast) { openAssets(); return; }
  E.normalizeBeast(c.beast);
  const b = c.beast;
  openOverlay(`${b.name} 灵兽`, body => {
    const req = D.BEAST_EXP_REQ[b.rank];
    body.appendChild(infoRows([
      ["Species", b.species],
      ["Rank", `${E.beastTier(b)} (${b.rank}/5)`],
      ["Element", b.element || "—"],
      ["Trait 天赋", E.beastTraitOf(b) ? D.beastTraitName(b.trait) : "—"],
      ["Power", Math.floor(b.power)],
    ]));
    if (E.beastTraitOf(b)) body.appendChild(el("p", "note", D.BEAST_TRAIT_BY_KEY[b.trait][3]));
    progress(body, "Bond", b.bond, 100, "bond", `${Math.round(b.bond)} / 100`);
    if (b.rank < 5) progress(body, `Experience → rank ${b.rank + 1}`, b.exp, req, "exp", b.bond >= 55 && b.exp >= req ? `<b class="pb-ready">ready to evolve</b>` : `${b.exp} / ${req}`);
    body.appendChild(el("p", "note", `${escapeHtml(b.name)} fights beside you${b.rank >= 3 ? " with elemental strikes" : ""}. Feed herbs or pills to build bond and experience for evolution. Fed ${b.fedThisYear}/3 times this year.`));
    const grid = el("div", "menu-grid");
    const mk = (l, s, h, opt = {}) => { const x = el("button", "mbtn" + (opt.full ? " full" : "") + (opt.primary ? " primary" : "")); x.innerHTML = `${l}<small>${s}</small>`; if (opt.disabled) x.disabled = true; else x.onclick = h; grid.appendChild(x); };
    const fedOut = b.fedThisYear >= 3;
    mk("Feed Herbs", fedOut ? "sated this year" : "2 herbs · +bond, +exp", () => runFree(() => E.feedBeast(c, state.rng, false), { stay: openBeast }), { disabled: fedOut || c.herbs < 2 });
    mk("Feed a Pill", fedOut ? "sated this year" : `${c.pills} pills · big boost`, () => runFree(() => E.feedBeast(c, state.rng, true), { stay: openBeast }), { disabled: fedOut || c.pills <= 0 });
    if (E.beastAdvanceReady(c))
      mk("✦ Evolve Your Beast", "advance to the next rank", () => { runFree(() => E.advanceBeast(c, state.rng), { stay: openBeast }); if (c.beast && c.beast.rank >= 5) award("beastlord"); }, { full: true, primary: true });
    body.appendChild(grid);
    sheetBack(openAssets);
  });
}
// Slot positions on the paperdoll (top%, left% of panel).
// Arranged anatomically: crown→head, weapon/treasure flanking arms,
// robe on torso, ring at waist, boots at feet.
const DOLL_POS = {
  headpiece: ["11%", "50%"],
  weapon:    ["40%", "12%"],
  robe:      ["46%", "50%"],
  treasure:  ["40%", "88%"],
  ring:      ["64%", "50%"],
  boots:     ["83%", "50%"],
};
// Chinese-character grade abbreviations for compact trove cells.
const GRADE_CN = { Mortal: "凡", Spirit: "灵", Earth: "地", Heaven: "天", Immortal: "仙" };

function openAssets() {
  const c = state.c;
  openOverlay("Equipment & Beast", body => {
    E.ensureEquipment(c);

    // ── Spirit Beast ──────────────────────────────────────────────────────
    body.appendChild(el("div", "section-h", "Spirit Beast 灵兽"));
    if (c.beast) {
      E.normalizeBeast(c.beast);
      const b = c.beast;
      const row = el("div", "listrow" + (E.beastAdvanceReady(c) ? " bound" : ""));
      row.innerHTML = `<div class="lr-ava">${techIconHtml("five_beasts")}</div><div class="lr-main"><div class="lr-title">${escapeHtml(b.name)} <span class="lr-sub" style="display:inline">· ${escapeHtml(b.species)}</span></div><div class="lr-sub">${E.beastTier(b)}${b.element ? " · " + b.element : ""} · power ${Math.floor(b.power)} · bond ${Math.round(b.bond)}/100${E.beastAdvanceReady(c) ? " · ✦ ready to evolve!" : ""}</div></div>`;
      row.onclick = () => openBeast();
      body.appendChild(row);
    } else body.appendChild(el("p", "note", "None. Defeat a wild beast while hunting or wandering to try taming it."));

    // ── Battle Puppet (战傀) ──────────────────────────────────────────────
    const pup = c.puppet;
    collapsibleSection(body, "Battle Puppet 战傀", "assets.puppet", w => {
      if (pup) {
        const spec = D.puppetTierAt(pup.tier);
        const needsRepair = pup.damaged || pup.hp < pup.maxHp;
        const prow = el("div", "listrow" + (needsRepair ? "" : " bound"));
        prow.innerHTML = `<div class="lr-ava">${itemIconHtml("puppet", "puppet_core")}</div><div class="lr-main"><div class="lr-title">${escapeHtml(pup.name)} (${spec ? escapeHtml(spec.cn) : "战傀"})</div><div class="lr-sub">${pup.damaged ? "☠ Damaged — needs repair" : `HP ${Math.round(pup.hp)}/${Math.round(pup.maxHp)} · Power ${Math.round(pup.power)} · deploys in ally battles &amp; guards abode`}</div></div>`;
        w.appendChild(prow);
        if (needsRepair && spec) {
          const rb = el("button", "mbtn full primary");
          rb.innerHTML = `Repair ${escapeHtml(pup.name)} 修复战傀<small>${spec.repairCost} 💎 · restore full HP &amp; battle readiness</small>`;
          rb.disabled = c.spiritStones < spec.repairCost;
          rb.onclick = () => { logMessages(E.repairPuppet(c)); renderProfile(); save(); openAssets(); };
          w.appendChild(rb);
        }
      } else {
        w.appendChild(el("p", "note", "Craft a Spirit-Core Battle Puppet using Array Mastery, Beast Cores, and rare Biome Specialties. It deploys beside you in tactical grid combat and fortifies your abode."));
      }
      const nextTiers = D.PUPPET_TIERS.filter(t => !pup || t.tier > pup.tier);
      for (const pt of nextTiers) {
        const spName = D.SPECIALTY_BY_KEY[pt.specialty]?.name || pt.specialty;
        const can = (c.arraySkill || 0) >= pt.minArray && c.spiritStones >= pt.stones &&
          (c.specialties?.beast_core || 0) >= pt.cores && (c.specialties?.[pt.specialty] || 0) > 0;
        const tr = el("div", "listrow" + (can ? "" : " disabled"));
        tr.innerHTML = `<div class="lr-ava">${itemIconHtml("puppet", "puppet_core")}</div><div class="lr-main"><div class="lr-title">Assemble ${escapeHtml(pt.name)} (${escapeHtml(pt.cn)})</div><div class="lr-sub">Array ${pt.minArray}+ · ${pt.stones} 💎 · ${pt.cores} Beast Cores · 1 ${escapeHtml(spName)}</div></div>`;
        if (can) tr.onclick = () => { logMessages(E.craftPuppet(c, pt.tier)); renderProfile(); save(); openAssets(); };
        w.appendChild(tr);
      }
    }, { count: pup ? (pup.damaged ? "Damaged" : pup.name) : "None", startCollapsed: !pup });

    // ── Wave 7 Spirit-Insect Gourd (灵虫宝匣) ───────────────────────────────
    const swarms = c.spiritInsects || [];
    collapsibleSection(body, "Spirit-Insect Gourd 灵虫宝匣", "assets.insects", w => {
      if (!swarms.length) {
        w.appendChild(el("p", "note", "Your Spirit-Insect Gourd is empty. Hatch rare Spirit-Insect eggs via Mystery Relic Appraisal, Abyssal Chasm expeditions, or realm encounters."));
      } else {
        for (const ins of swarms) {
          const sp = D.INSECT_BY_KEY[ins.key];
          if (!sp) continue;
          const active = (c.activeInsectKey || swarms[0].key) === ins.key;
          const rankName = D.INSECT_RANKS[(ins.rank || 1) - 1] || "Larval";
          const r = el("div", "listrow" + (active ? " bound" : ""));
          r.innerHTML = `<div class="lr-ava tint-gold">${itemIconHtml("insect", ins.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(sp.name)} (${escapeHtml(sp.cn)})${active ? " · ACTIVE" : ""}</div><div class="lr-sub">${rankName} (Rank ${ins.rank}/5 · ${ins.exp} exp) · ${escapeHtml(sp.passiveDesc)}</div></div>`;
          if (!active) r.onclick = () => { logMessages(E.setActiveInsect(c, ins.key)); renderProfile(); save(); openAssets(); };
          w.appendChild(r);
          if (ins.rank < 5) {
            const herbs = 3 * ins.rank, stones = 10 * ins.rank;
            const needCore = ins.rank >= 2, needNether = ins.rank >= 3;
            const canFeed = c.herbs >= herbs && c.spiritStones >= stones && (!needCore || (c.specialties?.beast_core || 0) >= 1) && (!needNether || (c.netherEssence || 0) >= 1);
            const fb = el("button", "mbtn full");
            fb.innerHTML = `Feed ${escapeHtml(sp.name)} 喂养灵虫<small>${herbs} 🌿 · ${stones} 💎${needCore ? " · 1 Beast Core" : ""}${needNether ? " · 1 Nether-Essence" : ""}</small>`;
            fb.disabled = !canFeed;
            fb.onclick = () => { logMessages(E.feedSpiritInsect(c, ins.key, state.rng)); renderProfile(); save(); openAssets(); };
            w.appendChild(fb);
          }
        }
      }
    }, { count: `${swarms.length}/3`, startCollapsed: !swarms.length });

    // ── Paperdoll body ────────────────────────────────────────────────────
    body.appendChild(el("div", "section-h", "Equipment 装备"));
    const panel = el("div", "doll-panel");
    // Cultivator silhouette: topknot, head, hanfu robes, wide sleeves, qi meridian.
    panel.innerHTML = `<svg class="doll-figure" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="currentColor">
      <line x1="50" y1="4.8" x2="50" y2="2" stroke-width=".8"/>
      <path d="M47,5.2 Q50,1.8 53,5.2" stroke-width=".8"/>
      <circle cx="50" cy="11" r="6.5" stroke-width="1.2"/>
      <line x1="50" y1="17.5" x2="50" y2="22" stroke-width="1"/>
      <path d="M44,22 L50,30 L56,22" stroke-width=".9"/>
      <path d="M44,22 Q30,24 19,32" stroke-width="1"/>
      <path d="M56,22 Q70,24 81,32" stroke-width="1"/>
      <path d="M19,32 L13,70 L50,77 L87,70 L81,32" stroke-width="1" fill="rgba(255,255,255,.02)"/>
      <path d="M16,52 Q50,57 84,52" stroke-width=".75" fill="none"/>
      <path d="M19,32 L7,46 L9,53" stroke-width="1" fill="none"/>
      <path d="M81,32 L93,46 L91,53" stroke-width="1" fill="none"/>
      <path d="M29,77 L21,94" stroke-width=".9"/>
      <path d="M71,77 L79,94" stroke-width=".9"/>
      <line x1="21" y1="94" x2="79" y2="94" stroke-width=".6"/>
      <line x1="50" y1="17.5" x2="50" y2="77" stroke-width=".35" stroke-dasharray="2,2.8" opacity=".65"/>
      <circle cx="50" cy="33" r="1.6" fill="currentColor" stroke="none" opacity=".7"/>
      <circle cx="50" cy="47" r="2" fill="currentColor" stroke="none" opacity=".9"/>
      <circle cx="50" cy="62" r="1.6" fill="currentColor" stroke="none" opacity=".7"/>
      <path d="M26,47 L74,47" stroke-width=".3" stroke-dasharray="1.5,2.5" opacity=".45"/>
    </svg>`;
    // One absolute-positioned slot button per gear slot.
    for (const [slot, name, cn] of D.EQUIP_SLOTS) {
      const pos = DOLL_POS[slot]; if (!pos) continue;
      const key = c.equipment[slot];
      const btn = el("button", "doll-slot" + (key ? " filled" : ""));
      btn.style.top = pos[0]; btn.style.left = pos[1];
      if (key) {
        const lv = E.refineLevel(c, key), art = E.artifactMeta(c, key);
        const isNatal = E.isNatalTreasure(c, key);
        if (art) {
          btn.innerHTML = `<span class="ds-icon">${itemIconHtml("artifact", key)}</span><span class="ds-cn">${isNatal ? "本命" : cn}</span><span class="ds-name">${escapeHtml(art[1])}${lv ? " +" + lv : ""}</span>${weaponFamilyBadge(c, key)}`;
          btn.onclick = () => openTreasureCard(key);
        }
      } else {
        btn.innerHTML = `<span class="ds-icon" style="opacity:.35">${itemIconHtml(key ? "artifact" : "slot", key || slot)}</span><span class="ds-cn">${cn}</span><span class="ds-name" style="color:var(--muted);opacity:.55">${name}</span>`;
        btn.onclick = () => openSlotPicker(slot);
      }
      panel.appendChild(btn);
    }
    body.appendChild(panel);

    // Loadout summary and set/elemental lines below the panel.
    const eff = E.equipmentEffects(c);
    if (E.equippedKeys(c).length) {
      const summary = ["atk", "def", "hp", "dodge", "crit", "life", "qi", "qiMax"]
        .filter(k => eff[k]).map(k => `+${Math.round(eff[k] * 100)}% ${{atk:"power",def:"defence",hp:"battle HP",dodge:"dodge",crit:"crit",life:"lifesteal",qi:"qi",qiMax:"max qi"}[k]}`).join(" · ");
      body.appendChild(el("p", "note", "✦ Total (gear + sets): " + summary));
    }
    const setLines = E.setBonusLines(c);
    if (setLines.length) for (const line of setLines) body.appendChild(el("p", "note", "套 " + line));
    { const wt = E.equippedWeaponType(c);
      const gated = (c.techniques || []).filter(t => D.techWeaponReq(t));
      if (wt || gated.length) {
        const ready = gated.filter(t => D.techWeaponReq(t) === wt).map(t => D.TECHNIQUES[t][0]);
        const idle = gated.filter(t => D.techWeaponReq(t) !== wt).map(t => `${D.TECHNIQUES[t][0]} (needs ${D.WEAPON_TYPES[D.techWeaponReq(t)].name})`);
        body.appendChild(el("p", "note wpn-note", `⚔ Wielding: <b>${wt ? `${escapeHtml(D.WEAPON_TYPES[wt].name)} ${escapeHtml(D.WEAPON_TYPES[wt].cn)}` : "bare hands"}</b>${ready.length ? ` · ready: ${escapeHtml(ready.join(", "))}` : ""}${idle.length ? ` · <span class="cm-warn">sealed: ${escapeHtml(idle.join(", "))}</span>` : ""}`));
      } }
    const gearEls = E.equipmentElements(c);
    if (gearEls.length) body.appendChild(el("p", "note", "灵 Attuned: " + gearEls.map(e => `${C.elementIcon(e)} ${e}`).join(" · ") + " — matching arts strike harder; you resist these elements."));
    if (c.natalTreasure) {
      const nArt = E.artifactMeta(c, c.natalTreasure);
      const ws = c.weaponSpirit, wt = ws && D.WEAPON_SPIRIT_TEMPERAMENTS[ws.temperament];
      if (nArt) body.appendChild(el("p", "note", `✦ Natal Treasure (本命法宝): <b>${escapeHtml(nArt[1])}</b>${ws ? ` · Weapon Spirit 「${escapeHtml(ws.name)}」 (${wt ? `${wt.name} ${wt.cn}` : ws.temperament})` : " (scales with realm & Daos)"}`));
    }

    // ── Artifact Forging CTA (compact, right above Trove) ─────────────────
    const haveMats = D.BIOME_SPECIALTIES.filter(s => s.forForge && (c.specialties?.[s.key] || 0) > 0);
    const forgeBtn = el("button", "mbtn full" + (haveMats.length ? " primary" : ""));
    forgeBtn.innerHTML = `Forge Custom Artifact 炼器<small>${haveMats.length ? `${haveMats.length} specialty material${haveMats.length > 1 ? "s" : ""} ready to smelt` : "gather or buy Biome Specialties (区域特产) to forge"}</small>`;
    applySplashBtn(forgeBtn, "deed_forge_artifact");
    forgeBtn.onclick = openForgeArtifact;
    body.appendChild(forgeBtn);

    // ── Treasure Trove — grid of owned artifacts ──────────────────────────
    foldControl(body, ["assets.trove", "assets.sundries"], openAssets);
    collapsibleSection(body, "Treasure Trove 法宝库", "assets.trove", w => {
      const filled = c.artifacts.length;
      const totalCells = Math.max(8, Math.ceil((filled + 1) / 4) * 4);
      const grid = el("div", "trove-grid");
      for (const key of c.artifacts) {
        const art = E.artifactMeta(c, key); if (!art) continue;
        const equipped = E.isEquipped(c, key);
        const lv = E.refineLevel(c, key);
        const grade = art[3];
        const natal = E.isNatalTreasure(c, key);
        const cell = el("div", "trove-cell" + (equipped ? " equipped" : " filled") + (natal ? " natal" : ""));
        cell.innerHTML = `<span class="tc-icon">${itemIconHtml("artifact", key)}</span><span class="tc-name">${escapeHtml(art[1])}</span><span class="grade-cn">${natal ? "本命" : lv ? "+" + lv : (GRADE_CN[grade] || grade)}</span>${weaponFamilyBadge(c, key)}`;
        cell.onclick = () => openTreasureCard(key);
        grid.appendChild(cell);
      }
      for (let i = 0; i < totalCells - filled; i++) grid.appendChild(el("div", "trove-cell empty"));
      w.appendChild(grid);
    }, { count: c.artifacts.length });

    // ── Sundries — described items ────────────────────────────────────────
    const counts = {};
    for (const item of c.inventory) counts[item] = (counts[item] || 0) + 1;
    collapsibleSection(body, "Sundries 杂物", "assets.sundries", w => {
      if (!c.inventory.length) { w.appendChild(el("p", "note", "(empty)")); return; }
      for (const [name, qty] of Object.entries(counts)) {
        const info = D.SUNDRY_DESCRIPTIONS[name] || { desc: "A miscellaneous item of uncertain purpose." };
        const card = el("div", "sundry-card");
        card.innerHTML = `<span class="sc-icon">${itemIconHtml("sundry", name)}</span><div class="sc-body"><div class="sc-top"><span class="sc-name">${escapeHtml(name)}</span>${qty > 1 ? `<span class="sc-qty">×${qty}</span>` : ""}</div><div class="sc-desc">${escapeHtml(info.desc)}</div></div>`;
        w.appendChild(card);
      }
    }, { count: Object.keys(counts).length, startCollapsed: true });
    sheetBack(openActivities);
  });
}

function openForgeArtifact() {
  const c = state.c;
  const mats = D.BIOME_SPECIALTIES.filter(s => s.forForge && (c.specialties?.[s.key] || 0) > 0);
  let selMat = mats[0]?.key || null;
  let selSlot = "weapon";
  openOverlay("Artifact Forging 炼器", body => {
    const flame = E.activeFlame(c);
    body.appendChild(el("p", "note", `Smelt rare Biome Specialties & Beast Cores into a bespoke treasure imbued with elemental qi. Stones: <b>${c.spiritStones}</b> · Herbs: <b>${c.herbs}</b>.${flame ? ` 🔥 <b>${escapeHtml(flame.name)}</b> fuels your furnace (+${Math.round(flame.forgeBonus * 100)}% grade elevation, ${flame.element} infusion)!` : ""}`));
    if (!mats.length) {
      body.appendChild(el("p", "note", "You hold no specialty ores, silk, lotus, or beast cores yet. Purchase Biome Specialties in Market towns or repel a Frontier Beast Tide."));
      sheetBack(openAssets); return;
    }
    const nameIn = el("input", "txtfield");
    nameIn.type = "text"; nameIn.placeholder = "Inscribe a name (optional)"; nameIn.maxLength = 28;
    body.appendChild(nameIn);
    body.appendChild(el("div", "section-h", "1. Choose Material 灵材"));
    const matWrap = el("div", "w3-pills");
    body.appendChild(matWrap);
    body.appendChild(el("div", "section-h", "2. Choose Slot 器型"));
    const slotWrap = el("div", "w3-pills");
    body.appendChild(slotWrap);
    const goBtn = el("button", "mbtn full primary");
    body.appendChild(goBtn);
    const redraw = () => {
      matWrap.innerHTML = "";
      for (const m of mats) {
        const b = el("button", "pill-btn" + (selMat === m.key ? " active" : ""), `${escapeHtml(m.name)} ×${c.specialties[m.key]}`);
        b.onclick = () => { selMat = m.key; redraw(); };
        matWrap.appendChild(b);
      }
      slotWrap.innerHTML = "";
      for (const [sk, slabel, scn] of D.EQUIP_SLOTS) {
        const b = el("button", "pill-btn" + (selSlot === sk ? " active" : ""), `${slabel} ${scn}`);
        b.onclick = () => { selSlot = sk; redraw(); };
        slotWrap.appendChild(b);
      }
      const spec = D.SPECIALTY_BY_KEY[selMat];
      const tier = Math.min(3, Math.floor(c.realm / 2), Math.floor(spec.basePrice / 45) + 1);
      const cost = 25 + spec.basePrice + tier * 40;
      const grade = ["Mortal", "Spirit", "Earth", "Heaven"][tier];
      const afford = c.spiritStones >= cost && c.herbs >= 3;
      goBtn.disabled = !afford;
      goBtn.innerHTML = `Smelt ${grade}-Grade ${D.EQUIP_SLOT_BY_KEY[selSlot][1]} 炼制<small>${cost} stones · 3 herbs · 1× ${escapeHtml(spec.name)} (${spec.element})</small>`;
      goBtn.onclick = () => startForgeMini({
        mode: "forge",
        label: `${grade}-Grade ${D.EQUIP_SLOT_BY_KEY[selSlot][1]}`,
        onFinish: (sum) => {
          logMessages(E.forgeArtifact(c, state.rng, selMat, selSlot, nameIn.value.trim(), {
            bonusElev: sum.bonusElev, bonusRefine: sum.bonusRefine, bloodCost: sum.bloodCost,
          }));
          renderProfile(); save(); openAssets();
        },
        onCancel: openForgeArtifact,
      });
    };
    redraw();
    sheetBack(openAssets);
  });
}

// Choose which owned treasure to bind into a given equipment slot.
function openSlotPicker(slot) {
  const c = state.c, si = D.EQUIP_SLOT_BY_KEY[slot];
  openOverlay(`Equip · ${si ? si[1] : "Slot"}`, body => {
    body.appendChild(el("p", "note", si ? `${si[2]} — ${si[4]}` : ""));
    const owned = c.artifacts.filter(k => { const m = E.artifactMeta(c, k); return m && m[2] === slot && !E.isEquipped(c, k); });
    if (!owned.length) body.appendChild(el("p", "note", "You own no unequipped treasures for this slot. Win, forge, or buy more at ruins, bosses and the market."));
    // Strongest first (refinement included), so the obvious upgrade is on top.
    owned.sort((a, b) => E.effectiveScore(c, b) - E.effectiveScore(c, a));
    for (const key of owned) {
      const m = E.artifactMeta(c, key); if (!m) continue;
      const lv = E.refineLevel(c, key), row = el("div", "listrow");
      row.innerHTML = `<div class="lr-ava">${itemIconHtml("artifact", key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(m[1])} (${m[3]}${lv ? ` +${lv}` : ""}${E.isNatalTreasure(c, key) ? " · 本命" : ""}) ${weaponFamilyBadge(c, key)}</div><div class="lr-sub">${escapeHtml(E.artifactEffectText(key, c))} · ${escapeHtml(m[5])}</div></div>`;
      row.onclick = () => { runQuiet(() => E.equipArtifact(c, key)); renderProfile(); openAssets(); };
      body.appendChild(row);
    }
    sheetBack(openAssets);
  });
}

// A treasure's detail card: its lore and live effects, with bind/unbind,
// refinement (祭炼), Natal Treasure (本命法宝) / Weapon Spirit (器灵), and sell actions.
function openTreasureCard(key) {
  const c = state.c, art = E.artifactMeta(c, key); if (!art) return;
  const si = D.EQUIP_SLOT_BY_KEY[art[2]];
  openOverlay(art[1], body => {
    body.appendChild(el("div", "dossier-art", itemIconHtml("artifact", key)));
    const lv = E.refineLevel(c, key), equipped = E.isEquipped(c, key), owned = c.artifacts.includes(key);
    const natal = E.isNatalTreasure(c, key);
    const elem = art[6] || D.artifactElement(key);
    const rows = [
      ["Slot", `${si ? si[1] : "Treasure"} · ${si ? si[2] : ""}`],
      ["Grade", `${art[3]}${lv ? ` · refinement +${lv}` : ""}${natal ? " · ✦ Natal Treasure (本命法宝)" : ""}`],
      ["Effects", E.artifactEffectText(key, c)],
    ];
    if (elem) rows.push(["Attunement", `${C.elementIcon(elem)} ${elem}`]);
    { const wf = weaponFamilyOf(c, key); if (wf) rows.push(["Weapon Family", `${D.WEAPON_TYPES[wf].name} (${D.WEAPON_TYPES[wf].cn}) — powers ${D.WEAPON_TYPES[wf].name.toLowerCase()} arts`]); }
    rows.push(["Status", equipped ? "★ Equipped" : owned ? "In your trove" : "Not owned"]);
    body.appendChild(infoRows(rows));
    body.appendChild(el("p", "note", art[5]));
    if (natal && c.weaponSpirit) {
      const wt = D.WEAPON_SPIRIT_TEMPERAMENTS[c.weaponSpirit.temperament];
      body.appendChild(el("div", "w3-callout", `<strong>器灵 · ${escapeHtml(c.weaponSpirit.name)} (${wt ? `${wt.name} · ${wt.cn}` : c.weaponSpirit.temperament}, Lv.${c.weaponSpirit.level || 1})</strong><p>${escapeHtml(wt ? wt.blurb : "A sentient spirit dwelling within your Natal Treasure.")}</p>`));
    }
    // Set membership, with progress toward its bonuses.
    const setKey = D.SET_OF_ARTIFACT[key];
    if (setKey) {
      const set = D.SET_BY_KEY[setKey];
      const equippedCount = set.members.filter(m => E.isEquipped(c, m)).length;
      body.appendChild(el("div", "section-h", `Set · ${set.name} (${set.cn})`));
      body.appendChild(el("p", "note", `${equippedCount}/${set.members.length} equipped — ${set.blurb}`));
      const lines = Object.keys(set.bonuses).map(Number).sort((a, b) => a - b)
        .map(n => `${equippedCount >= n ? "✓" : "○"} ${n}-piece: ${E.effectsText(set.bonuses[n])}`);
      for (const l of lines) body.appendChild(el("p", "note", l));
      const missing = set.members.filter(m => !E.isEquipped(c, m))
        .map(m => `${D.ARTIFACT_BY_KEY[m][1]}${c.artifacts.includes(m) ? " (in trove)" : ""}`);
      if (missing.length) body.appendChild(el("p", "note", "Still need: " + missing.join(", ")));
    }
    if (!owned) { sheetBack(openAssets); return; }
    // Bind / unbind
    const bindBtn = el("button", "mbtn full" + (equipped ? "" : " primary"));
    bindBtn.textContent = equipped ? "Unbind from slot" : `Equip in ${si ? si[1] : "slot"}`;
    bindBtn.onclick = () => { runQuiet(() => E.equipArtifact(c, key)); renderProfile(); openTreasureCard(key); };
    body.appendChild(bindBtn);
    // Refine (祭炼)
    if (lv >= E.REFINE_MAX) {
      body.appendChild(el("p", "note", `祭炼 +${lv} — refined to its very limit; its spirit can bear no more.`));
    } else {
      const cost = E.refineCost(c, key), chance = Math.round(E.refineChance(c, key) * 100), afford = c.spiritStones >= cost;
      const rb = el("button", "mbtn full" + (afford ? "" : " disabled"));
      rb.innerHTML = `祭炼 · Refine to +${lv + 1}<small>${cost} stones · ${chance}% success · each level +${Math.round(E.REFINE_PER_LEVEL * 100)}% of base effects</small>`;
      if (afford) rb.onclick = () => startForgeMini({
        mode: "refine",
        label: `Refine ${art[1]} (+${lv + 1})`,
        onFinish: (sum) => {
          runQuiet(() => E.refineTreasure(c, key, state.rng, { bonusChance: sum.refineChanceBonus }));
          renderProfile(); save(); openTreasureCard(key);
        },
        onCancel: () => openTreasureCard(key),
      });
      body.appendChild(rb);
      if (!afford) body.appendChild(el("p", "note", `You need ${cost} spirit stones to attempt this refinement.`));
    }
    // Natal Treasure binding & Weapon Spirit awakening
    if (!c.natalTreasure) {
      const nb = el("button", "mbtn full");
      nb.innerHTML = `Bind as Natal Treasure 本命法宝<small>free · grows with your realm &amp; absorbs your comprehended Daos</small>`;
      nb.onclick = () => { logMessages(E.bindNatalTreasure(c, key)); renderProfile(); openTreasureCard(key); };
      body.appendChild(nb);
    } else if (natal && !c.weaponSpirit) {
      const canAwaken = c.realm >= 4 && c.spiritStones >= 200;
      const wb = el("button", "mbtn full" + (canAwaken ? " primary" : " disabled"));
      wb.innerHTML = `Awaken Weapon Spirit 唤醒器灵<small>Golden Core+ · 200 stones · sentient battle spirit that crosses lives</small>`;
      if (canAwaken) wb.onclick = () => { logMessages(E.awakenWeaponSpirit(c, state.rng)); renderProfile(); openTreasureCard(key); };
      body.appendChild(wb);
    }
    // Sell (only when not equipped and not your Natal Treasure)
    if (!equipped && !natal) {
      const sb = el("button", "mbtn full");
      sb.innerHTML = `Sell<small>+${E.sellTreasureValue(c, key)} stones</small>`;
      sb.onclick = () => { runQuiet(() => E.sellTreasure(c, key)); renderProfile(); openAssets(); };
      body.appendChild(sb);
    }
    sheetBack(openAssets);
  });
}

// A deliberate second step before an action that is hard to undo: what will happen,
// then a confirm button and a way back. Used where one stray tap would cost a life's work.
function confirmStep(title, lines, label, sub, onConfirm, back, opts = {}) {
  openOverlay(title, body => {
    for (const line of lines) body.appendChild(el("p", "note", line));
    const g = leafGrid(body);
    const yes = g.mk(label, sub, onConfirm, { full: true, primary: !opts.danger });
    if (opts.danger) yes.classList.add("danger");
    g.mk("Go back", "change nothing", back, { full: true });
  });
}
function confirmJoinSect(c, s) {
  const entry = E.sectEntryRank(c, s), senior = entry.rank >= E.SECT_SENIOR_ENTRY;
  const grade = D.SECT_RANKS[entry.rank][0];
  const lines = [
    `You are about to seek entry to the ${s[1]} (${s[2]}).`,
    senior ? `Its elders will receive you without a test and seat you as ${D.withIndef(grade)}.`
      : `Admission is by assessment: ${Math.floor(E.joinChance(c, s) * 100)}% chance. If accepted you enter as ${D.withIndef(grade)}.`,
    entry.standing ? `Your cultivation alone earns ${D.withIndef(D.SECT_RANKS[entry.byRealm][0])}; ${entry.standing} lifts you one rank higher.` : "",
    "Sect Master is never granted at the gate: it is won through promotion from within.",
    s[2] === "demonic" ? "⚠ Joining a demonic sect will make the righteous world eye you with suspicion." : "",
  ].filter(Boolean);
  confirmStep(`Join the ${s[1].split(" (")[0]}?`, lines, senior ? "Accept the seat 入宗" : "Present yourself 求入山门", senior ? grade : "seek admission",
    () => runFree(() => E.attemptJoin(c, state.rng, s[0])), openSect);
}
function openSect() {
  const c = state.c;
  openOverlay("Sect Affairs", body => {
    if (!c.awakened) { body.appendChild(el("p", "note", "You cannot join a sect before your spiritual root awakens.")); return; }
    sectCampaignEntry(c, body);
    if (c.ownSect) { renderOwnSect(c, body); return; }
    if (!c.sectKey) {
      body.appendChild(el("p", "note", "Sects offer cultivation bonuses, stipends, missions, and exclusive arts. Travel to a sect’s mountain seat to seek entry."));
      for (const s of E.activeSects(c)) {
        const ok = c.realm >= s[5];
        const seat = W.sectSeat(c, s[0]);
        const atSeat = !!(seat && seat.id === c.location);
        const gate = !ok ? `needs ${D.REALMS[s[5]][0]}`
          : atSeat ? (E.sectEntryRank(c, s).rank >= E.SECT_SENIOR_ENTRY ? `received as ${D.SECT_RANKS[E.sectEntryRank(c, s).rank][0]} · you are at the gate` : `${Math.floor(E.joinChance(c, s) * 100)}% accepted · enter as ${D.SECT_RANKS[E.sectEntryRank(c, s).rank][0]} · you are at the gate`)
          : seat ? `journey to ${seat.name} to seek entry` : "seat unknown";
        const recommended = c._scouted && (!c._scoutedSect || c._scoutedSect === s[0]);
        const token = recommended ? " · recommendation token (+25% admission odds)" : "";
        const row = el("div", "listrow" + (!ok ? " disabled" : atSeat ? " bound" : ""));
        row.innerHTML = `<div class="lr-ava">${icon("sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${s[1]}${atSeat ? " ★" : ""}</div><div class="lr-sub">${s[2]} · ${gate}${token}<br>${s[9]}</div></div>`;
        if (ok && atSeat) row.onclick = () => confirmJoinSect(c, s);
        else if (ok && seat) row.onclick = () => openLocationCard(seat.id);
        body.appendChild(row);
      }
      body.appendChild(el("div", "section-h", "开宗立派 · Your Own Sect"));
      if (c.legacySect) {
        const lg = c.legacySect, t = D.sectTier(lg.prestige);
        body.appendChild(el("p", "note", `A sect from a past life awaits the founder's return: the ${lg.name} — ${t[1]} (${t[2]}), ~${lg.members} disciples${lg.steward ? `, held in trust by ${lg.steward}` : ""}, ${lg.generations} ${lg.generations === 1 ? "lifetime" : "lifetimes"} ago.`));
        if (L.canReclaimSect(c)) {
          const rb = el("button", "mbtn full primary");
          rb.innerHTML = `Reclaim the ${escapeHtml(lg.name)}<small>${L.RECLAIM_SECT_COST} stones · restore its ${t[1]} prestige</small>`;
          rb.onclick = () => { runFree(() => L.reclaimSect(c)); if (c.ownSect) award("reborn_founder"); };
          body.appendChild(rb);
        } else {
          body.appendChild(el("p", "note", L.reclaimSectReason(c) || ""));
        }
      } else if (L.canFoundSect(c)) {
        const fb = el("button", "mbtn full primary");
        fb.innerHTML = `Found Your Own Sect<small>${L.FOUND_SECT_COST} stones · your abode becomes its seat</small>`;
        fb.onclick = () => openFoundSect();
        body.appendChild(fb);
      } else {
        body.appendChild(el("p", "note", "Why bow to another's banner forever? " + (L.foundSectReason(c) || "")));
      }
      return;
    }
    body.appendChild(infoRows([
      ["Sect", E.sectName(c)],
      ["Your rank", E.rankName(c)],
      ["Contribution", c.contribution],
      ["Missions run", c.sectMissions || 0],
      ["Years a disciple", c.sectJoinedAge != null ? Math.max(0, c.age - c.sectJoinedAge) : "—"],
    ]));
    // ---- the sect's hierarchy ladder ----
    body.appendChild(el("div", "section-h", "Hierarchy 品级"));
    renderRankLadder(c, body);
    renderSectFigures(c, c.sectKey, E.sectFigures(c.sectKey, c), body);
    // ---- promotion status ----
    const req = E.nextRankReq(c);
    if (req) {
      const blockers = E.promotionBlockers(c);
      body.appendChild(el("p", "note", blockers.length
        ? `To rise to <b>${req[0]}</b> you must still: ${blockers.join("; ")}.`
        : `You meet every requirement for <b>${req[0]}</b> — face the promotion trial when ready.`));
    }
    // Your banner's wars: ride to the front for glory, contribution & fame.
    const foes = E.playerSectWarFoes(c);
    if (foes.length) {
      const foeNames = foes.map(k => D.SECT_BY_KEY[k][1].split(" (")[0]).join(", ");
      body.appendChild(el("p", "note", `<b style="color:var(--jade2)">⚔ The ${E.sectName(c).split(" (")[0]} is at war with the ${escapeHtml(foeNames)}.</b> Answer the call to arms and your valour will tip the war your sect's way.`));
    }
    const grid = el("div", "menu-grid");
    const mk = (l, s, h, full, deed, splash) => { const b = el("button", "mbtn" + (full ? " full" : "")); b.innerHTML = `${l}<small>${deed ? deedTag(deed) + " · " : ""}${escapeHtml(s)}</small>`; if (splash) applySplashBtn(b, splash); b.onclick = h; grid.appendChild(b); };
    if (foes.length) mk("⚔ Answer the Call to Arms 出征", "fight at the front", doCallToArms, true, "act", "deed_call_to_arms");
    mk("Take a Mission", "earn contribution", openQuests, false, "act", "deed_sect_mission");
    mk("Seek Promotion", req ? (E.canPromote(c) ? "trial of rank" : "view requirements") : "at the summit", doPromotion);
    mk("Sect Library 传功", "learn the sect's signature arts", openSectLibrary);
    mk("Grand Tournament", "interactive duels", doTournament, false, "act", "deed_tournament");
    mk("Sect Store", "25 contrib → pills & manuals", () => runFree(() => E.exchangeContribution(c, state.rng)));
    const leave = el("button", "mbtn full danger"); leave.innerHTML = "Leave the Sect<small>go rogue</small>"; leave.onclick = () => confirmStep("Leave the Sect?", [
      `You will renounce your place as ${D.withIndef(E.rankName(c))} of the ${E.sectName(c)}.`,
      `Your ${c.contribution || 0} contribution and every rank earned are forfeit; rejoining starts from what your cultivation and standing alone can claim.`,
      ...c.relationships.filter(n => n.alive && E.effectiveRole(n) === "master" && n.sectKey === c.sectKey)
        .map(m => `${m.name} remains your master after you go — leaving the sect makes it easier to take leave of them gracefully (People → ${m.name}).`)],
      "Renounce the sect 退出宗门", "go rogue", () => runFree(() => E.leaveSect(c)), openSect, { danger: true }); grid.appendChild(leave);
    body.appendChild(grid);
  });
}
// The rank ladder, Sect Master at the top down to Outer Disciple, with your rung
// lit and the requirements of the ranks still above you.
function renderRankLadder(c, body) {
  const wrap = el("div", "rankladder");
  for (let i = D.SECT_RANKS.length - 1; i >= 0; i--) {
    const rk = D.SECT_RANKS[i];
    const state = i < c.sectRank ? "past" : i === c.sectRank ? "current" : "future";
    const mark = state === "current" ? "▶" : state === "past" ? "✓" : "·";
    let req;
    if (i === 0) req = "entry rank";
    else { const bits = [D.REALMS[rk[1]][0], `${rk[2]} contrib`]; if (rk[5]) bits.push(`${rk[5]} missions`); if (rk[6]) bits.push(`${rk[6]} fame`); req = bits.join(" · "); }
    const detail = state === "current" ? "you are here" : state === "past" ? "attained" : req;
    const row = el("div", "rl-row " + state);
    row.innerHTML = `<span class="rl-mark">${mark}</span><span class="rl-name">${rk[0]}</span><span class="rl-req">${escapeHtml(detail)}</span>`;
    wrap.appendChild(row);
  }
  body.appendChild(wrap);
}
function openSectLibrary() {
  const c = state.c;
  openOverlay("Sect Library 传功堂", body => {
    const arts = E.sectArts(c);
    body.appendChild(el("p", "note", `The ${E.sectName(c)} imparts its arts to those who rise and earn merit. You are ${E.rankName(c).split(" (")[0]} with ${c.contribution} contribution. ✦ marks the sect's exclusive signature art.`));
    // Scripture Pavilion: the sect's breathing methods (功法·吐纳法).
    const scriptures = E.sectMethodOffers(c);
    if (scriptures.length) {
      body.appendChild(el("div", "section-h", "Scripture Pavilion · Breathing Methods 藏经阁"));
      for (const o of scriptures) {
        const m = o.method, afford = (c.contribution || 0) >= o.cost, can = !o.owned && o.rankOk && afford;
        const gate = o.owned ? "✓ known" : !o.rankOk ? `needs ${D.SECT_RANKS[o.minRank][0].split(" (")[0]}` : !afford ? `${o.cost} contrib (have ${c.contribution})` : o.cost ? `${o.cost} contribution` : "free to disciples";
        const row = el("div", "listrow" + (o.owned ? " bound" : can ? "" : " disabled"));
        row.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(m.name)} (${escapeHtml(m.cn)}) ${methodTierHtml(m)}</div><div class="lr-sub">${escapeHtml(gate)} · ${escapeHtml(methodAffinityText(m))} · ${methodGradeHtml(o.compat, o.mult)}</div></div>`;
        if (can) row.onclick = () => { if (!state.c.alive) return; const res = E.learnSectMethod(c, m.key); logMessages(res); renderProfile(); save(); openSectLibrary(); toast(res); };
        body.appendChild(row);
      }
      body.appendChild(el("div", "section-h", "Combat Arts 武技"));
    }
    if (!arts.length) { body.appendChild(el("p", "note", "This sect keeps no library of arts to teach.")); sheetBack(openSect); return; }
    const sigKey = arts[arts.length - 1][0];
    const learn = key => { if (!state.c.alive) return; const res = E.learnSectArt(c, key); logMessages(res); renderProfile(); save(); openSectLibrary(); toast(res); };
    for (const [key, minRank, cost] of arts) {
      const t = D.TECHNIQUES[key], known = c.techniques.includes(key);
      const rankOk = c.sectRank >= minRank, afford = c.contribution >= cost, can = !known && rankOk && afford;
      const gate = known ? "✓ learned" : !rankOk ? `needs ${D.SECT_RANKS[minRank][0].split(" (")[0]}` : !afford ? `${cost} contrib (have ${c.contribution})` : `${cost} contribution`;
      const row = el("div", "listrow" + (known ? " bound" : can ? "" : " disabled"));
      row.innerHTML = `<div class="lr-ava">${techIconHtml(key)}</div><div class="lr-main"><div class="lr-title">${t[0]}${key === sigKey ? " ✦" : ""} ${techWeaponBadge(c, key)}</div><div class="lr-sub">${gate} · tier ${t[1]}<br>${t[4]}</div></div>`;
      if (can) row.onclick = () => learn(key);
      body.appendChild(row);
    }
    sheetBack(openSect);
  });
}
function doPromotion() {
  const c = state.c;
  const req = E.nextRankReq(c);
  if (!req) { closeOverlay(); logMessages(["You already sit at the very summit of your sect."]); renderProfile(); return; }
  const blockers = E.promotionBlockers(c);
  if (blockers.length) { closeOverlay(); logMessages([`To rise to ${req[0]} you must still: ${blockers.join("; ")}.`]); renderProfile(); return; }
  const foe = E.promotionTrialFoe(c, state.rng);
  if (!foe) { runFree(() => E.completePromotion(c)); return; }     // low ranks: no trial
  closeOverlay();
  logMessages([`The elders set a promotion trial: best ${foe[0]} before the assembled sect to earn ${req[0]}.`]);
  const enemy = C.makeEnemy(c, state.rng, { kind: "rogue", name: foe[0], power: foe[1], element: null, reward: 0 });
  startBattle(enemy, { title: `Rank Trial · ${req[0]}`, nonLethal: true, noSpoils: true }, (outcome) => {
    if (state.c.alive && outcome === "win") logMessages(E.completePromotion(c));
    else if (state.c.alive) logMessages([`✗ ${foe[0]} bests you before the watching hall. The rank is not yet yours — grow stronger and return.`]);
    renderProfile(); if (!state.c.alive) checkDeath(); else openSect();
  });
}
function renderOwnSect(c, body) {
  const s = c.ownSect;
  const tier = D.sectTier(s.prestige), next = D.sectTierNext(s.prestige);
  const cap = L.sectCapacity(c);
  const align = { righteous: "Righteous", neutral: "Neutral", demonic: "Demonic" }[s.alignment] || "Neutral";
  body.appendChild(el("div", "section-h", `${s.name}`));
  body.appendChild(el("p", "note", `You are the Founder and Sect Master of the ${s.name}, a ${align}-path sect seated at your ${(D.abodeAt(c.abode || 0) || [, "abode"])[1]}.`));
  const ownedNodes = W.sectTerritory(c, "own").length;
  body.appendChild(infoRows([
    ["Standing", `${tier[1]} (${tier[2]})`],
    ["Cultivation bonus", `+${Math.round(tier[3] * 100)}%`, "abode"],
    ["Territory 势力版图", `${Math.max(1, ownedNodes)} node${ownedNodes > 1 ? "s" : ""}`],
    ["Mountain Ward 护宗阵", c.sectWard ? `${D.ABODE_WARD_BY_KEY[c.sectWard]?.name} (${D.ABODE_WARD_BY_KEY[c.sectWard]?.cn})` : "none"],
    ["Founded", `age ${s.founded}`],
  ]));
  collapsibleSection(body, "Mountain-Gate Ward 护宗大阵", "sect.ward", w => {
    for (const wd of D.ABODE_WARDS) {
      const active = c.sectWard === wd.key;
      const can = !active && (c.arraySkill || 0) >= wd.minSkill && c.spiritStones >= wd.stones && c.herbs >= wd.herbs;
      const wr = el("div", "listrow" + (active ? " bound" : can ? "" : " disabled"));
      wr.innerHTML = `<div class="lr-ava">${itemIconHtml("array", wd.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(wd.name)} (${escapeHtml(wd.cn)})${active ? " · ACTIVE" : ""}</div><div class="lr-sub">${active ? wd.blurb : `Skill ${wd.minSkill}+ · ${wd.stones} 💎 · ${wd.herbs} 🌿`}</div></div>`;
      if (can) wr.onclick = () => { logMessages(E.setSectWard(c, wd.key)); renderProfile(); openSect(); };
      w.appendChild(wr);
    }
  }, { count: c.sectWard ? D.ABODE_WARD_BY_KEY[c.sectWard]?.cn : "None", startCollapsed: true });
  // ---- Wave 4 Sect Diplomacy (宗门合纵) ----
  const treatyCount = Object.keys(c.sectTreaties || {}).length;
  collapsibleSection(body, "Sect Diplomacy 宗门合纵", "sect.diplomacy", w => {
    w.appendChild(el("p", "note", "Send envoys to great sects to seal Alliances (+war aid, cancels active raids) or Truces. Charm, favors with their elders, and Pavilion intelligence boost acceptance."));
    for (const sec of D.SECTS) {
      const sk = sec[0];
      const st = E.sectStanding(c, sk);
      if (st.broken || st.destroyed) continue;
      const curT = c.sectTreaties?.[sk];
      const row = el("div", "listrow" + (curT ? " bound" : ""));
      row.innerHTML = `<div class="lr-ava">${icon("sect", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(sec[1].split(" (")[0])}${curT ? ` · ${curT === "ally" ? "ALLIED 盟约" : "TRUCE 停战"}` : ""}</div><div class="lr-sub">${sec[2]} · ${curT ? "Protected by sworn pact" : "No active treaty"}</div></div>`;
      w.appendChild(row);
      const dg = leafGrid(w);
      dg.mk("Propose Alliance 结盟", curT === "ally" ? "already allied" : "+war aid · cancels threat", () => { logMessages(E.proposeSectTreaty(c, sk, "ally", state.rng)); renderProfile(); save(); openSect(); }, { disabled: curT === "ally" });
      dg.mk("Propose Truce 停战", curT === "truce" ? "truce in force" : "halting hostilities", () => { logMessages(E.proposeSectTreaty(c, sk, "truce", state.rng)); renderProfile(); save(); openSect(); }, { disabled: curT === "truce" });
    }
  }, { count: treatyCount ? `${treatyCount} pact${treatyCount === 1 ? "" : "s"}` : "None", startCollapsed: true });
  // ---- Wave 6 Living Lineage Halls, Codices & Disciple Dispatches (道统传承) ----
  const curTenet = c.lineageTenet && D.LINEAGE_TENET_BY_KEY[c.lineageTenet];
  const allCodices = [...(c.lineageCodices || []), ...meta.listLineageCodices().filter(mc => !(c.lineageCodices || []).some(lc => lc.id === mc.id || (lc.title === mc.title && lc.sectName === mc.sectName)))];
  const activeDispatches = c.discipleDispatches || [];
  collapsibleSection(body, "Lineage Hall & Disciple Dispatches 道统·派遣", "sect.lineage", w => {
    w.appendChild(el("p", "note", curTenet ? `Active Tenet: <b>${escapeHtml(curTenet.name)} (${escapeHtml(curTenet.cn)})</b> — ${escapeHtml(curTenet.blurb)}` : "Adopt a Lineage Hall Tenet to shape your sect's yearly yields, combat aura, and permanent Codices."));
    for (const tn of D.LINEAGE_TENETS) {
      const on = c.lineageTenet === tn.key;
      const tr = el("div", "listrow" + (on ? " bound" : ""));
      tr.innerHTML = `<div class="lr-ava tint-gold">${icon("sect", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(tn.name)} (${escapeHtml(tn.cn)})${on ? " · ACTIVE" : ""}</div><div class="lr-sub">${escapeHtml(tn.blurb)}</div></div>`;
      if (!on) tr.onclick = () => { logMessages(E.setLineageTenet(c, tn.key)); renderProfile(); save(); openSect(); };
      w.appendChild(tr);
    }
    if (curTenet && (c.techniques || []).length && (c.daos || []).length) {
      const techKey = c.techniques[c.techniques.length - 1];
      const daoKey = c.daoFocus || c.daos[0];
      const ib = el("button", "mbtn full");
      ib.innerHTML = `Inscribe Lineage Codex 刻录镇宗典籍<small>enshrine ${escapeHtml(E.techName(c, techKey))} + ${escapeHtml(D.DAO_BY_KEY[daoKey]?.name || daoKey)} across generations</small>`;
      ib.onclick = () => {
        const title = `${s.name} ${D.DAO_BY_KEY[daoKey]?.name || "Dao"} Sutra`;
        logMessages(E.inscribeLineageCodex(c, title, techKey, daoKey));
        renderProfile(); save(); openSect();
      };
      w.appendChild(ib);
    }
    if (allCodices.length) {
      w.appendChild(el("div", "section-h", `Ancestral Lineage Codices 镇派典籍 (${allCodices.length})`));
      for (const cd of allCodices.slice(0, 4)) {
        const sig = `${cd.title}::${cd.sectName || ""}`;
        const studied = (c.studiedLineageCodices || []).includes(cd.id) || (c.studiedLineageCodices || []).includes(sig);
        const cr = el("div", "listrow" + (studied ? " bound" : ""));
        cr.innerHTML = `<div class="lr-ava tint-gold">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(cd.title)}${studied ? " · STUDIED" : ""}</div><div class="lr-sub">${escapeHtml(cd.founderName || "Founder")} · ${escapeHtml(cd.techName || cd.techKey || "")} · +12 Dao Insight</div></div>`;
        if (!studied) cr.onclick = () => { logMessages(E.studyLineageCodex(c, cd.id)); renderProfile(); save(); openSect(); };
        w.appendChild(cr);
      }
    }
    const coreDisciples = L.getDisciples(c).filter(n => n.alive);
    if (coreDisciples.length) {
      w.appendChild(el("div", "section-h", `Dispatch Disciples 派遣弟子 (${activeDispatches.length} away)`));
      for (const disc of coreDisciples) {
        const dId = disc.nid ?? disc.id ?? disc.name;
        const busy = activeDispatches.find(d => d.discipleId === dId);
        if (busy) {
          const m = D.DISCIPLE_MISSION_BY_KEY[busy.missionKey];
          w.appendChild(el("p", "note", `· <b>${escapeHtml(disc.name)}</b> is away on <i>${escapeHtml(m?.name || busy.missionKey)}</i> (returns Age ${busy.returnAge}).`));
        } else {
          w.appendChild(el("p", "note", `Send <b>${escapeHtml(disc.name)}</b> on a 1-year mission:`));
          const dg = leafGrid(w);
          for (const ms of D.DISCIPLE_MISSIONS) {
            dg.mk(`${ms.name} ${ms.cn}`, ms.blurb, () => { logMessages(E.dispatchDisciple(c, dId, ms.key)); renderProfile(); save(); openSect(); });
          }
        }
      }
    }
  }, { count: curTenet ? curTenet.cn : "None", startCollapsed: true });
  if (next) progress(body, `Prestige → ${next[1]}`, s.prestige - tier[0], next[0] - tier[0], "prestige", `${Math.floor(s.prestige)} / ${next[0]}`);
  else progress(body, "Prestige — a Holy Land", 1, 1, "prestige", `${Math.floor(s.prestige)} (peak)`);
  progress(body, "Members", s.members, cap, "rank", `${s.members} / ${cap}`);
  body.appendChild(el("p", "note", `Each year your sect spreads your name (+${tier[4]} fame), pays a stipend from its treasury, and quickens your dao. Expand your cave abode to raise the members cap. Invite disciples (in People) to settle them as your core.`));
  const grid = el("div", "menu-grid");
  const mk = (l, sub, h, full, primary, splash) => { const b = el("button", "mbtn" + (full ? " full" : "") + (primary ? " primary" : "")); b.innerHTML = `${l}<small>${sub}</small>`; if (splash) applySplashBtn(b, splash); b.onclick = h; grid.appendChild(b); };
  mk("Hold a Recruitment", s.members < cap ? `${deedTag("act")} · draw new disciples` : "halls are full", () => runTimed(() => L.holdRecruitment(c, state.rng), "act", { stay: openSect }), true, s.members < cap, "deed_sect_recruit");
  if (c.realm >= 4 && L.getDisciples(c).length < L.MAX_DISCIPLES)
    mk("Take a Disciple", `${deedTag("social")} · a personal heir`, () => { if (L.getDisciples(c).length >= L.MAX_DISCIPLES || !ageAllows("disciple") || !useAction("social")) return; logMessages(L.takeDisciple(c, state.rng)); renderProfile(); openSect(); }, false, false, "deed_take_disciple");
  mk("Sect Library 藏经阁", `enshrine your arts · +${E.sectLibraryBonus(s)}/yr`, openOwnSectLibrary, true);
  mk("Sect Conflicts 宗门之争", s.threat ? `⚔ UNDER RAID — defend your sect!` : "wage war on rival sects", openSectWar, true, !!s.threat);
  body.appendChild(grid);
  // ---- your own sect's hierarchy ----
  body.appendChild(el("div", "section-h", "Your Hierarchy 麾下"));
  const core = L.getDisciples(c).filter(n => n.alive);
  const ladder = el("div", "rankladder");
  const row = (person, title, cls, htmlPortrait) => `<div class="rl-row ${cls}">${htmlPortrait}<span class="rl-name">${escapeHtml(person.name)}</span><span class="rl-req">${escapeHtml(title)}</span></div>`;
  let html = row(c, "Founder & Sect Master", "current", portraitForPlayer(c, c.name, "hierarchy-art", { compact: true }));
  core.slice(0, 6).forEach((n, i) => {
    html += row(n, i < 2 ? "Grand Elder" : "Core Disciple", "past", portraitForNpc(n, n.name, "hierarchy-art", { compact: true }));
  });
  ladder.innerHTML = html;
  body.appendChild(ladder);
  body.appendChild(el("p", "note", `${s.members} disciples in all throng the outer and inner halls beneath your core.${(s.conquered || []).length ? ` Your banner has broken ${s.conquered.length} rival sect${s.conquered.length > 1 ? "s" : ""}.` : ""}`));
  const dis = el("button", "mbtn full danger"); dis.innerHTML = "Disband the Sect<small>lower your banner</small>"; dis.onclick = () => runFree(() => L.disbandSect(c)); body.appendChild(dis);
}
function openSectWar() {
  const c = state.c;
  openOverlay("Sect Conflicts 宗门之争", body => {
    if (!c.ownSect) { body.appendChild(el("p", "note", "You lead no sect to send to war.")); sheetBack(openSect); return; }
    // A rival marching on you takes precedence — meet them or pay the price.
    if (c.ownSect.threat) {
      const rs = D.SECT_BY_KEY[c.ownSect.threat.key];
      const warn = el("p", "note");
      warn.innerHTML = `<b style="color:var(--jade2)">⚔ The ${escapeHtml(rs ? rs[1].split(" (")[0] : "raiders")} is marching on the ${escapeHtml(c.ownSect.name)}!</b> Lead your disciples to meet them now — leave it too long and they will press the attack, sacking your halls.`;
      body.appendChild(warn);
      const db = el("button", "mbtn full danger");
      db.innerHTML = `御敌 · Repel the Raiders<small>${deedTag("act")} · defend your sect in battle</small>`;
      applySplashBtn(db, "deed_defend_sect");
      db.onclick = doDefendSect;
      body.appendChild(db);
      body.appendChild(el("div", "section-h", "Take the Offensive"));
    }
    body.appendChild(el("p", "note", `March against a rival sect for 1 Pursuit deed. Victory claims disciples, prestige, and fame and breaks the rival for a decade. Defeat costs your sect resources and leaves you wounded.`));
    for (const r of E.sectWarRivals(c)) {
      const s = r.sect;
      const treaty = c.sectTreaties?.[r.key];
      const state2 = r.broken ? ` · defeated (~${r.brokenYears} yr to rebuild)` : treaty ? ` · protected by ${treaty === "ally" ? "Alliance" : "Truce"}` : "";
      const sub = `${r.broken || treaty ? "" : deedTag("act") + " · "}${s[2]} · might ${r.strength} · ${Math.floor(r.chance * 100)}% to prevail${state2}${r.hostile ? " · sworn foes" : ""}`;
      const rrow = el("div", "listrow" + (r.broken || treaty ? " disabled" : ""));
      rrow.innerHTML = `<div class="lr-ava">${icon("sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${s[1]}</div><div class="lr-sub">${sub}<br>${s[9]}</div></div>`;
      if (r.broken && !treaty) { rrow.classList.remove("disabled"); rrow.onclick = () => openSectCampaign(r.key, { eradicate: true }, openSectWar); }
      if (!r.broken && !treaty) { applySplashRow(rrow, "deed_sect_war"); rrow.onclick = () => { if (!useAction("act")) return; logMessages(E.wageSectWar(c, state.rng, r.key)); renderProfile(); if (!state.c.alive) checkDeath(); else openSectWar(); }; }
      body.appendChild(rrow);
    }
    sheetBack(openSect);
  });
}
function openFoundSect() {
  const c = state.c;
  openOverlay("Found a Sect 开宗立派", body => {
    body.appendChild(el("p", "note", `Raise your own banner with your cave abode as its mountain seat. It will gather disciples and prestige over the years, spread your name, quicken your dao, and pay you a stipend. Founding costs ${L.FOUND_SECT_COST} spirit stones.`));
    const input = el("input", "txtfield"); input.type = "text"; input.placeholder = "Name your sect (or leave it to fate)"; input.maxLength = 28;
    body.appendChild(input);
    const found = el("button", "mbtn full primary"); found.innerHTML = `Raise the Banner<small>${L.FOUND_SECT_COST} stones · you have ${c.spiritStones}</small>`;
    found.onclick = () => { runFree(() => L.foundSect(c, state.rng, input.value.trim() || null)); if (c.ownSect) award("founder"); };
    body.appendChild(found);
    sheetBack(openSect);
  });
}
function openQuests() {
  const c = state.c;
  const REWARD_LABEL = { herbs: "+herbs", pill: "+pills", rep: "+fame", treasure: "+treasure" };
  openOverlay("Sect Missions 任务", body => {
    body.appendChild(el("p", "note", `Run missions to earn contribution toward promotion (you have run ${c.sectMissions || 0}). Higher ranks unlock graver, richer charges.`));
    for (const q of E.availableQuests(c)) {
      const bonus = REWARD_LABEL[q[6]] ? " · " + REWARD_LABEL[q[6]] : "";
      const row = el("div", "listrow");
      row.innerHTML = `<div class="lr-ava">${icon("sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${q[0]}</div><div class="lr-sub">${deedTag("act")} · +${q[2]} contrib · +${q[3]} stones${bonus} · risk ${Math.floor(q[4] * 100)}%<br>${q[5]}</div></div>`;
      applySplashRow(row, "deed_sect_mission");
      row.onclick = () => { if (!ageAllows("quest")) return; runTimed(() => E.doQuest(c, state.rng, q)); };
      body.appendChild(row);
    }
    sheetBack(openSect);
  });
}

/* --------------------------- character sheet ----------------------------- */
function openGlossary(backFn) {
  openCodex(null, backFn);
}

function openCodex(id = null, backFn = null, opts = {}) {
  const categories = listCodexCategories(state.c);
  const initial = getCodexEntry(id, state.c);
  const history = [{ page: initial?.id ?? null, query: opts.query || "", scroll: 0 }];
  let cursor = 0;

  openOverlay("Grand Codex · 万象典籍", body => {
    const codex = el("section", "codex");
    const nav = el("nav", "codex-nav");
    nav.setAttribute("aria-label", "Codex history");
    const back = button("← Back", () => step(-1));
    const forward = button("Forward →", () => step(1));
    nav.append(back, forward);

    const crumbs = el("nav", "codex-crumbs");
    crumbs.setAttribute("aria-label", "Codex breadcrumbs");
    const search = el("input", "txtfield codex-search");
    search.type = "search";
    search.placeholder = "Search the Codex";
    search.setAttribute("aria-label", "Search the Codex");
    search.addEventListener("input", () => {
      history[cursor].query = search.value;
      body.scrollTop = 0;
      render();
    });
    const view = el("div", "codex-view");
    codex.append(nav, crumbs, search, view);
    body.append(codex);
    if (backFn) sheetBack(backFn);
    render();
    body.scrollTop = 0;   // the overlay body is reused: start a Codex page at its top, not at the sheet's scroll offset

    function button(label, action, cls = "codex-button") {
      const node = el("button", cls);
      node.type = "button";
      node.textContent = label;
      node.onclick = action;
      return node;
    }

    function navigate(page) {
      const current = history[cursor];
      if (current.page === page && !current.query.trim()) return;
      current.scroll = body.scrollTop;
      history.splice(cursor + 1, history.length, { page, query: "", scroll: 0 });
      step(1);
    }

    function step(direction) {
      const target = cursor + direction;
      if (!history[target]) return;
      history[cursor].scroll = body.scrollTop;
      cursor = target;
      render();
      body.scrollTop = history[cursor].scroll;
      view.querySelector("h3")?.focus({ preventScroll: true });
    }

    function heading(title) {
      const node = el("h3");
      node.textContent = title;
      node.tabIndex = -1;
      return node;
    }

    function richText(node, value) {
      let target = node;
      for (const part of parseCodexText(value)) {
        if (part.type === "link") {
          target.append(part.ok ? button(part.label, () => navigate(part.id), "codex-link") : part.label);
          continue;
        }
        const chunks = part.text.split("**");
        target.append(chunks[0]);
        for (const chunk of chunks.slice(1)) {
          if (target === node) {
            target = el("strong");
            node.append(target);
          } else {
            target = node;
          }
          target.append(chunk);
        }
      }
      return node;
    }

    function entryList(entries) {
      const list = el("div", "codex-grid");
      for (const entry of entries) {
        const item = button(entry.title, () => navigate(entry.id), "codex-button codex-card");
        const subtitle = el("small");
        subtitle.textContent = [entry.cn, entry.kindLabel].filter(Boolean).join(" · ");
        item.append(subtitle);
        list.append(item);
      }
      return list;
    }

    function linkGroup(title, entries) {
      if (!entries.length) return;
      const group = el("div", "codex-chips");
      for (const entry of entries) group.append(button(entry.title, () => navigate(entry.id)));
      view.append(heading(title), group);
    }

    function render() {
      const { page, query } = history[cursor];
      const entry = getCodexEntry(page, state.c);
      const category = categories.find(cat => cat.id === (entry?.category ?? page));
      back.disabled = cursor === 0;
      forward.disabled = cursor === history.length - 1;
      search.value = query;
      view.replaceChildren();
      crumbs.replaceChildren(button("Home", () => navigate(null)));
      if (query.trim()) {
        crumbs.append(" / Search");
        const results = searchCodex(query, 60, state.c);
        const status = heading(results.length ? "Search results" : "No entries found");
        status.setAttribute("aria-live", "polite");
        view.append(status, entryList(results));
        return;
      }
      if (category) {
        crumbs.append(" / ", entry ? button(category.name, () => navigate(category.id)) : category.name);
      }
      if (entry) {
        crumbs.append(" / ", entry.title);
        view.append(heading([entry.title, entry.cn].filter(Boolean).join(" · ")));
        const badges = el("div", "codex-chips");
        for (const { label, tone } of entry.badges || []) {
          const badge = el("span", `codex-badge codex-badge-${tone}`);
          badge.textContent = label;
          badges.append(badge);
        }
        if (badges.childElementCount) view.append(badges);
        if (entry.summary) view.append(richText(el("p", "note"), entry.summary));
        if (entry.facts.length) {
          const facts = el("dl", "codex-facts");
          for (const [label, value] of entry.facts) {
            if (value == null) continue;
            const term = el("dt");
            term.textContent = label;
            facts.append(term, richText(el("dd"), value));
          }
          view.append(facts);
        }
        for (const paragraph of entry.body.filter(Boolean)) view.append(richText(el("p"), paragraph));
        if (entry.tips.length) {
          const tips = el("ul");
          for (const tip of entry.tips) tips.append(richText(el("li"), tip));
          view.append(heading("Tips"), tips);
        }
        linkGroup("See Also", entry.related.map(key => getCodexEntry(key, state.c)).filter(Boolean));
        linkGroup("Referenced By", codexBacklinks(entry.id));
      } else if (category) {
        view.append(heading(`${category.name} · ${category.cn}`), entryList(entriesInCategory(category.id, state.c)));
      } else {
        view.append(el("div", "codex-hero", eventSplashHtml("ev_grand_codex")), heading("Categories"));
        const grid = el("div", "codex-grid");
        for (const cat of categories) {
          const item = button(`${cat.name} (${cat.count})`, () => navigate(cat.id), "codex-button codex-card");
          const subtitle = el("small");
          subtitle.textContent = `${cat.cn} · ${cat.blurb}`;
          item.append(subtitle);
          grid.append(item);
        }
        view.append(grid);
        // Phase 7: the living world's own records, searchable by section and tag.
        if (state.c?.world?.atlas) {
          const world = button("World Codex · 万象世界志", () => openWorldCodex(() => openCodex(null, backFn, opts)), "codex-button codex-card");
          const subtitle = el("small");
          subtitle.textContent = "Timelines, people, family trees, territories, faction ties, regions, artifacts, battles & discoveries";
          world.append(subtitle);
          view.append(heading("The Living World"), world);
        }
      }
    }
  });
}
// Romance Preference 情缘取向 pills: whom suitors & dao companions may be.
function orientationPills(current, onPick) {
  const wrap = el("div", "orientation-pref");
  wrap.appendChild(el("div", "section-h", "Romance Preference 情缘取向"));
  const seg = el("div", "seg");
  for (const o of D.ORIENTATIONS) {
    const on = current === o.key;
    const b = el("button", on ? "on" : "", `${o.name} ${o.cn}`);
    b.dataset.orientation = o.key;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.onclick = () => onPick(o.key);
    seg.appendChild(b);
  }
  wrap.appendChild(seg);
  return wrap;
}
function openSheet(backFn) {
  const c = state.c;
  openOverlay("Character Sheet", body => {
    const pDesc = describeBirthPortrait(c);
    const ep = E.activeEpithet(c);
    const standingLine = c.awakened
      ? `${E.realmLabel(c)} · ${affiliationLabel(c)}`
      : `Unawakened · ${c.backgroundName.split(" (")[0]}`;
    const visage = el("div", "sheet-visage");
    visage.innerHTML = `<div class="sheet-visage-art">${renderDynamicPortrait(pDesc, c.name, birthAuraClass(pDesc))}</div>
      <div class="sheet-visage-info">
        <div class="sheet-visage-name">${escapeHtml(c.name)}</div>
        <div class="sheet-visage-sub">${ep ? `「${escapeHtml(ep.text)}」 · ` : ""}${escapeHtml(standingLine)}</div>
        ${portraitTraitsHtml(pDesc)}
      </div>`;
    body.appendChild(visage);
    const gloss = el("button", "mbtn full"); gloss.innerHTML = "Grand Codex · 万象典籍<small>Browse guides, game systems, and lore</small>";
    gloss.onclick = () => openCodex(null, openSheet);
    body.appendChild(applySplashBtn(gloss, "deed_codex"));
    familyTreeButton(body, () => openSheet(backFn));
    if (backFn) sheetBack(backFn);
    body.appendChild(infoRows([
      ["Name", `${c.name} (${c.sex === "female" ? "♀" : "♂"})${(c.generation || 1) > 1 ? ` · gen ${c.generation}` : ""}`],
      ["Age", `${c.age} / ${c.maxAge}`, "age"],
      ["Realm", c.awakened ? `${E.realmLabel(c)} (${E.realmCn(c)})` : "Unawakened child", "realm"],
      ["Body Realm", `${D.bodyRealmName(c.bodyRealm || 0)} (${D.bodyRealmAt(c.bodyRealm || 0)[1]})`, "body"],
      ["Health / Happiness", `${Math.floor(c.health)} (${D.vitalLabel(c.health)}) / ${Math.floor(c.happiness)} (${D.vitalLabel(c.happiness)})`, "health"],
      ["Standing", `${c.reputation} (${D.standingLabel(c.reputation)})`, "fame"], ["Karma", `${c.karma >= 0 ? "+" : ""}${c.karma} (${E.karmaLabelFor(c)})`, "karma"],
      ...(c.era ? [["World Era", `${D.eraAt(c.era)[1]} (${D.eraAt(c.era)[2]})`, "era"]] : []),
    ]));
    body.appendChild(orientationPills(E.normalizeOrientation(c.orientation), key => {
      c.orientation = key; save(); openSheet(backFn);
    }));
    foldControl(body, ["sheet.born", "sheet.attrs", "sheet.path", "sheet.res", "sheet.chron"], openSheet);
    collapsibleSection(body, "Born With", "sheet.born", w => {
      const grade = D.computeBirthGrade(c);
      const natal = D.CONSTELLATION_BY_KEY?.[c.natalConstellation];
      const natalOn = E.isNatalStarActive(c);
      const imp = D.omenImprintAt(c.omenIndex ?? 6);
      const bgProf = D.BACKGROUND_PROFILES?.[c.backgroundKey];
      const rootEff = D.ROOT_EFFECTS?.[c.root?.key];
      const rows = [
        ["Fate Grade 命品", `${grade.name} (${grade.cn})`, "birthGrade", `grade:${grade.key}`],
        ["Birthplace 降生地", c.birthplace || (W.currentLoc(c)?.name ?? "Unknown"), "region"],
        ["Natal Star 生辰星宿", natal ? `${natal.name} (${natal.cn})${natalOn ? " · ✦ Resonating!" : ""}` : "—", "natalStar", natal ? `star:${natal.key}` : null],
        ["Spiritual Root", c.awakened ? `${c.root.display} · ×${c.root.multiplier} cultivation${c.root.elements.length ? " [" + c.root.elements.join(", ") + "]" : ""}` : "Unknown — awakens at age 6 (未测)", "root", c.awakened ? `root:${c.root.key}` : null],
        ["Cultivation Method 功法", (() => { const am = E.methodOf(c.activeMethod); if (!am) return (c.cultivationMethods || []).length ? "None circulating" : "None — seek a breathing method"; const cp = E.methodCompatibility(c, am.key); return `${am.name} (${am.cn}) · ${D.METHOD_TIERS[am.tier].name} · ${c.awakened ? cp.label : "untested"}`; })(), "cultivationMethod"],
        ["Physique", c.physiqueName, "physique", `physique:${c.physiqueKey}`],
        ["Appearance", c.appearanceName],
        ["Standing", c.backgroundName],
        ["Birth Omen 异象", `${imp.name} (${imp.cn})`, "omen", `omen:${c.omenIndex ?? 6}`],
      ];
      w.appendChild(infoRows(rows));
      w.appendChild(birthModsSummary(c, { open: true }));
      if (bgProf?.originSummary) w.appendChild(el("p", "note", "⚑ Origin: " + bgProf.originSummary));
      if (imp?.desc) w.appendChild(el("p", "note", `✦ Omen (${imp.name}): ${imp.desc}`));
      if (c.awakened && rootEff?.desc) w.appendChild(el("p", "note", "✦ Root: " + rootEff.desc));
      if (D.PHYSIQUE_EFFECTS[c.physiqueKey] && c.physiqueKey !== "ordinary")
        w.appendChild(el("p", "note", "✦ " + D.physEffect(c).desc));
      if ((c.destinies || []).length) {
        w.appendChild(el("div", "section-h", "Innate Destinies 先天气运"));
        w.appendChild(renderDestinyCards(c.destinies));
      }
      const syns = D.evaluateBirthSynergies(c);
      if (syns.length) {
        w.appendChild(el("div", "section-h", "Birth Resonance 天生共鸣"));
        w.appendChild(renderSynergyBanners(syns));
      }
    }, { startCollapsed: true });
    collapsibleSection(body, "Attributes", "sheet.attrs", w => {
      const attrRow = (label, field, attr, tip) => { const t = D.attrTier(attr, c[field], c.age); return [label, `${c[field]} · ${t.name} (${t.idx + 1}/${t.of})`, tip]; };
      w.appendChild(infoRows([
        attrRow("Comprehension 悟性", "comprehension", "comprehension", "comprehension"),
        attrRow("Constitution 根骨", "constitution", "constitution", "constitution"),
        attrRow("Soul Sense 神识", "soul", "soul", "soul"),
        attrRow("Fortune 气运", "luck", "luck", "fortune"),
        attrRow("Charm 魅力", "charm", "charm", "charm"),
        ...martialRows(c),
      ]));
    });
    collapsibleSection(body, "Path", "sheet.path", w => {
      const ab = D.abodeAt(c.abode || 0);
      const clan = E.ensureClan(c), clanTier = D.clanTierOf(clan.standing);
      const rows = [[c.ownSect || c.sectKey ? "Sect" : "Affiliation", c.ownSect ? `${c.ownSect.name} — Founder (${D.sectTier(c.ownSect.prestige)[1]})` : c.sectKey ? `${E.sectName(c)} — ${E.rankName(c)}` : affiliationLabel(c)],
        ["Ancestral Clan 世家", `${clan.name} · ${clanTier[1]} (Hall T${clan.hallTier || 0} · ${clan.standing} standing)`, "clan"],
        ["Abode", ab ? `${ab[1]} (${ab[2]})${c.ownSect ? " · sect seat" : ""}` : "None", "abode"],
        ["Equipment", E.equipmentSummary(c)]];
      if (E.hasDragonConcord(c)) rows.push(["Dynastic trait", D.DYNASTIC_TRAIT.name, "concord", "guide_kin_unions"]);
      if (c.beast) rows.push(["Beast", `${c.beast.name} the ${c.beast.species}`]);
      if (c.legacySect && !c.ownSect) rows.push(["Past Sect", `${c.legacySect.name} (awaits your return)`]);
      if (c.daos.length) rows.push(["Daos", c.daos.map(d => `${D.DAO_BY_KEY[d][1].split(" (")[0]} · ${D.daoTierName(E.daoTierOf(c, d))}`).join(", ")]);
      rows.push(["Dao Heart 道心", `${E.daoHeartLabel(c.daoHeart || 0)} (${Math.round(c.daoHeart || 0)}/${E.DAO_HEART_MAX})`]);
      if (c.bloodline?.key && D.BLOODLINE_BY_KEY[c.bloodline.key]) {
        const bl = D.BLOODLINE_BY_KEY[c.bloodline.key];
        rows.push(["Bloodline 血脉", `${bl.name} (${bl.cn}) · Rank ${c.bloodline.rank || 1} (${c.bloodline.purity || 0}%)`, "bloodline", `bloodline:${bl.key}`]);
      }
      if ((c.grotto?.tier || 0) > 0 && D.GROTTO_BY_TIER[c.grotto.tier]) {
        const gt = D.GROTTO_BY_TIER[c.grotto.tier];
        rows.push(["Pocket Grotto 洞天", `${gt.name} · Tier ${c.grotto.tier} (×${gt.dilation} time)`, "grotto"]);
      }
      if (c.soulAvatar?.key && D.AVATAR_BY_KEY[c.soulAvatar.key]) {
        const av = c.soulAvatar;
        const arch = D.AVATAR_BY_KEY[av.key];
        const post = D.AVATAR_POST_BY_KEY[av.post] || D.AVATAR_POSTS[0];
        const dormant = av.dormantUntil > c.age;
        rows.push(["Soul Avatar 化身", `${arch.name} · Tier ${av.tier || 1} · ${dormant ? `Dormant until Age ${av.dormantUntil}` : post.name}`, "avatar"]);
      }
      if (c.weaponIntent?.style && (c.weaponIntent.exp || 0) > 0) {
        const wiTier = D.weaponIntentTierOf(c.weaponIntent.exp);
        const styleName = c.weaponIntent.style.charAt(0).toUpperCase() + c.weaponIntent.style.slice(1);
        rows.push(["Weapon Intent 剑意", `${styleName} · ${wiTier.name} (${c.weaponIntent.exp} exp)`, "weaponIntent"]);
      }
      { const actIns = (c.spiritInsects || []).find(i => i.key === c.activeInsectKey) || (c.spiritInsects || [])[0];
        if (actIns && D.INSECT_BY_KEY[actIns.key]) {
          const sp = D.INSECT_BY_KEY[actIns.key];
          rows.push(["Spirit-Insect 灵虫", `${sp.name} (${sp.cn}) · Rank ${actIns.rank}`, "insects"]);
        } }
      if ((c.heartDemonHaze || 0) > 0) rows.push(["Heart-Demon Haze 心魔", `${Math.round(c.heartDemonHaze)}%`, "haze"]);
      if ((c.abyssDepth || 0) > 0) rows.push(["Abyssal Chasm 幽冥渊", `Floor ${c.abyssDepth}/${D.ABYSSAL_FLOORS.length} cleared`, "abyss"]);
      { const art = E.bestMovementArt(c), bd = Math.round(E.movementDodge(c) * 100); rows.push(["Movement 轻功", `${art ? `${D.MOVEMENT_BY_KEY[art][1]} (${E.moveRankName(E.moveFraction(c, art))})` : "—"} · ${E.hopsPerDeed(c)} ${c.world.atlas ? "hex" + (E.hopsPerDeed(c) > 1 ? "es" : "") : "steps"}/deed${bd > 0 ? ` · +${bd}% battle dodge` : ""}`]); }
      if ((c.epithets || []).length) rows.push(["Monikers 名号", c.epithets.map(e => `「${e.text}」`).join(" "), "monikers"]);
      if (c.titles.length) rows.push(["Titles", c.titles.join(", ")]);
      w.appendChild(infoRows(rows));
      if ((c.epithets || []).length) {
        const curEp = E.activeEpithet(c);
        const boon = E.activeEpithetBoon(c);
        w.appendChild(el("div", "section-h", "Active Epithet Boon 称号加持"));
        w.appendChild(el("p", "note", `Bearing <b>「${escapeHtml(curEp.text)}」</b> — ${escapeHtml(boon.desc || "Renown across the realm.")}`));
        const epWrap = el("div", "w3-pills");
        for (const e of c.epithets) {
          const eb = D.epithetBoonOf(e.id);
          const b = el("button", "pill-btn" + (curEp.id === e.id ? " active" : ""), `「${escapeHtml(e.text)}」`);
          b.title = eb.desc || "";
          b.onclick = () => { logMessages(E.setActiveEpithet(c, e.id)); renderProfile(); save(); openSheet(); };
          epWrap.appendChild(b);
        }
        w.appendChild(epWrap);
      }
    });
    collapsibleSection(body, "Resources", "sheet.res", w => {
      const immList = D.IMMORTAL_TALISMANS.filter(t => (c.immortalTalismans?.[t.key] || 0) > 0)
        .map(t => `${t.name.split(" ")[0]}×${c.immortalTalismans[t.key]}`);
      const resRows = [
        ["Spirit Stones", c.spiritStones], ["Spirit Herbs", c.herbs],
        ["Qi / Healing / Breakthrough Pills", `${c.pills} / ${c.healingPills} / ${c.breakthroughPills}`],
      ];
      if ((c.starCores || 0) > 0 || (c.netherEssence || 0) > 0) {
        resRows.push(["Star-Cores / Nether-Essence", `${c.starCores || 0} ★ / ${c.netherEssence || 0} ◈`]);
      }
      if ((c.cauldronTier || 0) > 0 && D.CAULDRON_BY_TIER[c.cauldronTier]) {
        resRows.push(["Refining Cauldron 丹炉", `${D.CAULDRON_BY_TIER[c.cauldronTier].name} (Tier ${c.cauldronTier})`]);
      }
      if ((c.ancientFormulas || []).length) {
        resRows.push(["Ancient Formulas 古丹方", `${c.ancientFormulas.length} / ${D.ANCIENT_PILL_FORMULAS.length} known`]);
      }
      if (c.talismans && Object.values(c.talismans).some(n => n > 0)) {
        resRows.push(["Talismans 符箓", D.TALISMAN_ORDER.filter(k => (c.talismans[k] || 0) > 0).map(k => `${D.TALISMANS[k].name.split(" ")[0]}×${c.talismans[k]}`).join(", ")]);
      }
      if (immList.length) resRows.push(["Immortal Talismans 神符", immList.join(", ")]);
      resRows.push(["Techniques", [...c.techniques.map(t => D.TECHNIQUES[t][0]), ...(c.customTechs || []).map(ct => ct.name + " ✦")].join(", ")]);
      w.appendChild(infoRows(resRows));
    });
    { const nActive = Ev.activeSagas(c).length, sg = el("button", "mbtn full");
      sg.innerHTML = `机 Sagas 机缘${nActive ? `<small>${nActive} unfolding now</small>` : "<small>your multi-year storylines</small>"}`;
      sg.onclick = openSagas; body.appendChild(sg); }
    const ach = el("button", "mbtn full"); ach.innerHTML = "✦ Achievements & Legacy";
    ach.onclick = () => openAchievements(openSheet); body.appendChild(ach);
    collapsibleSection(body, "Life Chronicle", "sheet.chron", w => {
      for (const [age, text] of c.log.slice(-30)) w.appendChild(el("div", "chron-line", `<b>Age ${age}</b> — ${escapeHtml(text)}`));
    }, { count: Math.min(30, c.log.length), startCollapsed: true });
  });
}
function infoRows(rows) {
  const wrap = el("div");
  for (const row of rows) {
    const [k, v, tip, codexId] = row;
    const r = el("div", "kv" + (tip ? " tappable" : ""));
    r.appendChild(el("span", "k", escapeHtml(String(k)) + (tip ? ' <span class="info-i">ⓘ</span>' : "")));
    r.appendChild(el("span", "v", escapeHtml(String(v))));
    if (tip) {
      r.tabIndex = 0;
      r.setAttribute("role", "button");
      r.onclick = () => showTip(tip, codexId);
      r.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); showTip(tip, codexId); } };
    }
    wrap.appendChild(r);
  }
  return wrap;
}
/* Register the sheet's parent screen: shows the ‹ chevron in the header and
 * makes the system back button / a downward swipe step up one screen instead
 * of closing. Called by any screen that has somewhere to go "up" to. */
function sheetBack(fn) { state.overlayBack = fn; $("overlay-back").classList.remove("hidden"); }
// A labelled progress bar. `right` overrides the default "val / max" readout.
function progress(parent, label, val, max, cls, right) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (val / max) * 100)) : 100;
  const p = el("div", "pbar");
  p.innerHTML = `<div class="pb-top"><span>${escapeHtml(label)}</span><span>${right != null ? right : Math.floor(val) + " / " + Math.floor(max)}</span></div>`
    + `<div class="pb-track"><div class="pb-fill ${cls || ""}" style="width:${pct}%"></div></div>`;
  parent.appendChild(p);
  return p;
}
// A navigation card that opens a nested sub-menu (icon tile · title · sub · chevron).
/* --------------------------- death & rebirth ----------------------------- */
function curateMilestones(c, limit = 6) {
  const entries = (c.log || []).filter(e => Array.isArray(e) && e[1]);
  if (entries.length <= limit) return entries;
  const score = (text, idx) => {
    let s = 1;
    if (/ascend|nine heavens/i.test(text)) s += 10;
    if (/broke through|breakthrough|reached|awakened/i.test(text)) s += 7;
    if (/founded|sect master|patriarch|matriarch/i.test(text)) s += 7;
    if (/slew|slain|nemesis|conquered|champion|demon/i.test(text)) s += 6;
    if (/comprehended|dao|epiphany|tribulation/i.test(text)) s += 6;
    if (/married|wed|child|son|daughter|heir/i.test(text)) s += 5;
    if (/joined|disciple|abode|tamed|beast|saga|epithet|moniker/i.test(text)) s += 4;
    if (/killed|died|fell|passed away|end/i.test(text)) s += 8;
    if (idx === 0 || idx === entries.length - 1) s += 3;
    return s;
  };
  const ranked = entries.map((e, idx) => ({ age: e[0], text: e[1], idx, s: score(e[1], idx) }));
  const picked = [];
  const used = new Set();
  const take = item => { if (item && !used.has(item.idx)) { used.add(item.idx); picked.push(item); } };
  take(ranked[ranked.length - 1]);
  ranked.slice().sort((a, b) => b.s - a.s || a.idx - b.idx).forEach(item => {
    if (picked.length >= limit) return;
    if (picked.some(p => p.text === item.text)) return;
    take(item);
  });
  return picked.sort((a, b) => a.idx - b.idx).map(p => [p.age, p.text]);
}
function renderLifeChronicle(c, mode = "death") {
  const isAsc = mode === "ascension";
  const ep = E.activeEpithet(c);
  const moniker = ep ? `「${ep.text}」` : (c.titles && c.titles.length ? c.titles[c.titles.length - 1] : (c.awakened ? E.realmLabel(c) : "A Mortal Soul"));
  const resolved = Ev.resolvedSagas(c);
  const livingHeirs = (c.relationships || []).filter(n => n.alive && E.isChildOfPlayer(n));
  const totalArts = (c.techniques || []).length + (c.customTechs || []).length;
  const topDao = (c.daos || []).length && D.DAO_BY_KEY[c.daos[0]] ? D.DAO_BY_KEY[c.daos[0]][1].split(" (")[0] : (c.awakened && c.root ? c.root.display : "Unawakened");
  const sectVal = c.ownSect ? c.ownSect.name : c.sectKey ? E.sectName(c).split(" (")[0] : affiliationLabel(c);
  const sectSub = c.ownSect ? `Founder · ${D.sectTier(c.ownSect.prestige)[1]}`
    : c.sectKey ? E.rankName(c)
    : c.abode ? (D.abodeAt(c.abode) ? D.abodeAt(c.abode)[1] : "Cave Abode") : "Wandering path";
  const stats = [
    ["Peak Realm & Body", c.awakened ? E.realmLabel(c) : "Mortal", D.bodyRealmName(c.bodyRealm || 0)],
    ["Age", `${c.age} yrs`, isAsc ? `lifespan ${c.maxAge}` : (c.causeOfDeath || "life's end")],
    ["Daos & Arts", `${(c.daos || []).length} Daos · ${totalArts} Arts`, topDao],
    ["Sagas Completed", `${resolved.length} Resolved`, `${(c.titles || []).length} renown title${(c.titles || []).length === 1 ? "" : "s"}`],
    ["Sect & Legacy", sectVal, sectSub],
    ["Bloodline", `Gen ${c.generation || 1}`, `${livingHeirs.length ? `${livingHeirs.length} living heir${livingHeirs.length === 1 ? "" : "s"}` : "No living heirs"}${c.reincarnationCount ? ` · Rebirth #${c.reincarnationCount}` : ""}`],
  ];
  const milestones = curateMilestones(c, 6);
  const card = el("section", `chronicle-card mode-${isAsc ? "ascension" : "death"}`);
  card.innerHTML = `<div class="chron-head">
      <div class="chron-portrait">${portraitForPlayer(c, c.name, "chron-art")}</div>
      <div class="chron-id">
        <div class="chron-kicker">${isAsc ? "Immortal Ascension · 飞升" : "Heirloom Chronicle · 命录"}</div>
        <div class="chron-name">${escapeHtml(c.name)}</div>
        <div class="chron-epithet">${escapeHtml(moniker)}</div>
      </div>
      <div class="chron-seal" aria-hidden="true">${isAsc ? "升" : "命"}</div>
    </div>
    <div class="chron-grid">${stats.map(([label, val, sub]) =>
      `<div class="chron-stat"><span class="cs-k">${escapeHtml(label)}</span><strong class="cs-v">${escapeHtml(val)}</strong><small class="cs-s">${escapeHtml(sub)}</small></div>`
    ).join("")}</div>
    ${milestones.length ? `<div class="chron-miles"><div class="chron-subh">Milestones of a Life</div>${milestones.map(([age, text]) =>
      `<div class="chron-mile"><span class="cm-age">Age ${age}</span><span class="cm-txt">${escapeHtml(text)}</span></div>`
    ).join("")}</div>` : ""}
    <blockquote class="chron-epitaph">${escapeHtml(E.epitaph(c))}</blockquote>`;
  return card;
}
function checkDeath() { if (!state.c.alive && !state.deadHandled) deathScreen(); }
function deathScreen() {
  state.deadHandled = true;
  const c = state.c;
  logScene("death", "The Thread of Fate Is Cut");
  logBanner("☠ THE THREAD OF FATE IS CUT ☠");
  logMessages([`${c.name} died at age ${c.age} — ${c.causeOfDeath}.`, `Final attainment: ${c.awakened ? E.realmLabel(c) : "a mortal life"}.`, E.epitaph(c)]);
  openOverlay("Death", body => {
    body.appendChild(sceneCard("death"));
    body.appendChild(renderLifeChronicle(c, "death"));
    const rein = el("button", "mbtn full primary");
    rein.innerHTML = "Reincarnate<small>be reborn carrying your soul's legacy</small>";
    rein.onclick = () => {
      state.c = L.reincarnateLife(c, state.rng); applyFavor(state.c); state.deeds = defaultDeeds(); state.deadHandled = false; closeOverlay();
      logBanner("☯ THE WHEEL OF REBIRTH TURNS ☯");
      const nc = state.c, grade = D.computeBirthGrade(nc), natal = D.CONSTELLATION_BY_KEY?.[nc.natalConstellation];
      const msgs = [
        `A new soul is born — ${nc.name} (Rebirth #${nc.reincarnationCount}), dimly recalling a former life.`,
        `Fate Grade — ${grade.name} (${grade.cn}) · Born in ${nc.birthplace || "the mortal realm"}${natal ? ` under ${natal.name} (${natal.cn})` : ""}.`,
      ];
      if ((nc.destinies || []).length) msgs.push(`Innate Destinies — ${nc.destinies.map(k => { const d = D.DESTINY_BY_KEY[k]; return d ? `${d.name} (${d.cn})` : k; }).join(" · ")}`);
      const syns = D.evaluateBirthSynergies(nc);
      if (syns.length) msgs.push(`✦ Birth Resonance — ${syns.map(k => D.BIRTH_SYNERGY_BY_KEY[k]?.name || k).join(" · ")}`);
      msgs.push("Age up to live this new life. Your past climb has sharpened your innate talent.");
      if (nc.legacySect) msgs.push(`Far away, the ${nc.legacySect.name} you founded in a past life still keeps your banner — reach the Nascent Soul realm with a worthy abode, and you may reclaim it.`);
      logMessages(msgs);
      renderProfile();
    };
    body.appendChild(rein);
    const heirs = L.eligibleHeirs(c);
    if (heirs.length) {
      const h = el("button", "mbtn full");
      h.innerHTML = `Continue as your Heir<small>play on as your child · inherit the family's legacy</small>`;
      h.onclick = () => heirs.length === 1 ? beginHeir(c, heirs[0]) : openHeirPicker(c, heirs);
      body.appendChild(h);
    }
    const fresh = el("button", "mbtn full"); fresh.innerHTML = "Let the Soul Rest<small>roll a brand-new, unrelated soul</small>";
    fresh.onclick = () => { clearSave(); startScreen(); };
    body.appendChild(fresh);
    if (c.world?.atlas) body.appendChild(preserveWorldButton(c));
  }, false);
}
function openHeirPicker(old, heirs) {
  openOverlay("Choose your Heir", body => {
    body.appendChild(el("p", "note", "Which of your children will carry the bloodline onward?"));
    for (const k of heirs) {
      const row = el("div", "listrow");
      row.innerHTML = `<div class="lr-ava">${portraitForNpc({ ...k, age: L.childAge(old, k) }, k.name, "", { compact: true })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(k.name)}</div><div class="lr-sub">${k.kin}, age ${L.childAge(old, k)}${k._awakened ? " · awakened" : ""}</div></div>`;
      row.onclick = () => beginHeir(old, k);
      body.appendChild(row);
    }
  }, false);
}
function beginHeir(old, child) {
  const heir = L.succeedAsHeir(old, child, state.rng);
  state.c = heir; state.rng = new E.RNG(); applyFavor(heir);
  state.deeds = defaultDeeds(); state.deadHandled = false; closeOverlay();
  $("log").innerHTML = "";
  logBanner("⚑ THE BLOODLINE ENDURES ⚑");
  const surname = old.name.split(" ")[0];
  logMessages([
    `${heir.name} takes up the mantle of the ${surname} family — now ${heir.generation} generations strong.`,
    `You inherit the family estate and a share of its fortune${heir.ownSect ? `, and leadership of the ${heir.ownSect.name} your forebear founded` : ""}. Carry the lineage onward.`,
  ]);
  renderProfile(); save();
}

/* ------------------------------ birth ------------------------------------ */
function renderDestinyCards(keys) {
  const wrap = el("div", "destiny-list");
  for (const k of keys || []) {
    const d = D.DESTINY_BY_KEY?.[k];
    if (!d) continue;
    const tm = D.DESTINY_TIERS[d.tier] || D.DESTINY_TIERS.mortal;
    const card = el("div", `destiny-card destiny-tier-${d.tier}`);
    card.innerHTML = `<div class="destiny-head"><span class="destiny-name">${escapeHtml(d.name)} <small>${escapeHtml(d.cn)}</small></span><span class="destiny-badge">${escapeHtml(tm.label)} · ${escapeHtml(tm.cn)}</span></div>
      <div class="destiny-blurb">${escapeHtml(d.blurb)}</div>`;
    wrap.appendChild(card);
  }
  return wrap;
}
// 'Active Birth Modifiers' pills — every line comes from E.describeBirthModifiers,
// so the UI never re-derives birth math. A native <details> keeps it keyboard-collapsible.
function birthModsSummary(c, opts = {}) {
  const lines = E.describeBirthModifiers(c, { veilRoot: !!opts.veilRoot });
  const det = el("details", "birth-mods");
  if (opts.open) det.open = true;
  det.appendChild(el("summary", "birth-mods-h", `Active Birth Modifiers 先天加持 <span class="birth-mods-n">${lines.length}</span>`));
  const pills = el("div", "birth-mod-pills");
  if (!lines.length) pills.appendChild(el("span", "birth-mod-pill muted", "No innate modifiers — a clean slate."));
  for (const t of lines) {
    const kind = t.startsWith("✦") ? " natal" : t.startsWith("☯") ? " syn" : "";
    pills.appendChild(el("span", `birth-mod-pill${kind}`, escapeHtml(t)));
  }
  det.appendChild(pills);
  if (opts.veilRoot) det.appendChild(el("p", "note birth-mods-veil", "Root-born gifts stay hidden until the Age-6 Awakening."));
  return det;
}
// The player's dynamic portrait plus mythic birth auras (destinies, Fate Grade, Natal Star).
function describeBirthPortrait(c) {
  const desc = describePlayerPortrait(c);
  const auras = E.birthPortraitAuras(c);
  if (!auras.length) return desc;
  return { ...desc, birthAuras: auras, traits: [...desc.traits, ...auras],
    summary: `${desc.summary} · ${auras.map(a => a.label).join(" · ")}` };
}
const birthAuraClass = desc => desc?.birthAuras?.length ? `pt-birth-aura pt-aura-${desc.birthAuras[0].tone}` : "";
function renderSynergyBanners(keys) {
  const wrap = el("div", "synergy-list");
  for (const k of keys || []) {
    const s = D.BIRTH_SYNERGY_BY_KEY?.[k];
    if (!s) continue;
    const box = el("div", "synergy-banner");
    box.innerHTML = `<div class="syn-head">✦ ${escapeHtml(s.name)} <small>${escapeHtml(s.cn)}</small></div><div class="syn-desc">${escapeHtml(s.desc)}</div>`;
    wrap.appendChild(box);
  }
  return wrap;
}

function renderBirth(c) {
  logScene("birth", "A New Soul Is Born");
  logBanner("✺ A NEW SOUL IS BORN ✺");
  const grade = D.computeBirthGrade(c);
  const natal = D.CONSTELLATION_BY_KEY?.[c.natalConstellation];
  const imp = D.omenImprintAt(c.omenIndex ?? 6);
  const bgProf = D.BACKGROUND_PROFILES?.[c.backgroundKey];
  const syns = D.evaluateBirthSynergies(c);
  const lines = [
    `A child enters the world: ${c.name}, ${c.sex === "female" ? "a girl" : "a boy"} — ${grade.name} (${grade.cn}).`,
    `Born in ${c.birthplace || "a quiet mortal valley"}${c.era ? ` during the ${D.eraAt(c.era)[1]} (${D.eraAt(c.era)[2]})` : ""}${natal ? `, under the ${natal.name} (${natal.cn})` : ""}.`,
    "",
    `${c.omen}`,
    `  ✦ Omen Imprint (${imp.name} · ${imp.cn}): ${imp.desc}`,
    "",
    `Born into — ${c.backgroundName}`,
    "  " + c.backgroundBlurb,
    ...(bgProf?.originSummary ? ["  ⚑ " + bgProf.originSummary] : []),
    "",
    `Physique — ${c.physiqueName}`, "  " + c.physiqueBlurb, "",
    `Appearance — ${c.appearanceName}`, "  " + c.appearanceBlurb, "",
  ];
  if ((c.destinies || []).length) {
    lines.push("Innate Destinies (先天气运):");
    for (const dk of c.destinies) {
      const d = D.DESTINY_BY_KEY[dk];
      if (d) lines.push(`  ✦ ${d.name} (${d.cn}) [${D.DESTINY_TIERS[d.tier]?.label || "Mortal"}] — ${d.blurb}`);
    }
    lines.push("");
  }
  if (syns.length) {
    lines.push("Birth Resonance (天生共鸣):");
    for (const sk of syns) {
      const s = D.BIRTH_SYNERGY_BY_KEY[sk];
      if (s) lines.push(`  ✸ ${s.name} (${s.cn}) — ${s.desc}`);
    }
    lines.push("");
  }
  lines.push(
    `Your spiritual root is still a mystery. The Awakening Ceremony comes at age ${D.AWAKENING_AGE}.`,
    `Each year grants 3 Cultivation, 3 Pursuit, and 3 Social deeds. Tap Age Up to pass a year, trigger life events, and refresh your deeds.`,
    "ⓘ Tip: tap a stat for a quick explanation, or open the Grand Codex from your Character Sheet to explore related entries.",
  );
  logMessages(lines);
}

/* ------------------------------ start ------------------------------------ */
// Commit a finished character and begin the life.
function beginLife(c) {
  state.c = c; state.rng = new E.RNG();
  applyFavor(c); state.deeds = defaultDeeds(); state.deadHandled = false;
  closeOverlay(); $("log").innerHTML = ""; renderBirth(c); renderProfile();
}

/* ---------------- Phase 7: world settings, preview and saved worlds ---------------- */
const WORLD_SETTING_LABELS = { population: "Population", factionCounts: "Faction count", stability: "Stability", qiAbundance: "Qi abundance", conflict: "Conflict" };
const titleCase = v => String(v).charAt(0).toUpperCase() + String(v).slice(1);
function worldSettingsPanel(parent, config, update) {
  for (const key of W.SETTING_KEYS) config[key] ??= "standard";
  const blurb = el("p", "note");
  const describe = () => {
    const lines = W.SETTING_KEYS.filter(k => config[k] !== "standard").map(k => WORLD_SETTING_PRESETS[k][config[k]]);
    blurb.textContent = lines.length ? lines.join(" ") : "All settings standard: the classic Nine Heavens.";
  };
  for (const key of W.SETTING_KEYS) {
    parent.append(crSelect(WORLD_SETTING_LABELS[key], W.WORLD_SETTINGS[key].map(v => ({ v, t: titleCase(v) })), config[key], v => { config[key] = v; describe(); update(); }));
  }
  parent.append(crSelect("Starting era", [{ v: "", t: "Fate decides" }, ...D.ERAS.map(e => ({ v: e[0], t: e[1] + " (" + e[2] + ")" }))], config.startingEra || "",
    v => { config.startingEra = v || null; update(); }), blurb);
  describe();
  // Preview: generate the world this config describes and summarize it.
  const previewBox = el("div", "world-preview");
  const previewBtn = el("button", "atlas-btn", "Preview this world ›");
  previewBtn.type = "button";
  previewBtn.onclick = () => {
    previewBox.replaceChildren(el("p", "note", "Divining the shape of the continent…"));
    previewBtn.disabled = true;
    setTimeout(() => {
      try {
        const reused = config.reuseWorld ? meta.getReusableWorld(config.reuseWorld) : null;
        renderWorldPreview(previewBox, reused ? WC.previewReusableWorld(reused, config.advanceYears || 0) : WC.previewWorld(config));
      }
      catch (err) { previewBox.replaceChildren(el("p", "note", "The vision clouds over: " + escapeHtml(String(err?.message || err)))); }
      previewBtn.disabled = false;
    }, 20);
  };
  parent.append(previewBtn, previewBox);
  // Saved worlds: be born into a continent an earlier life shaped.
  const saved = meta.listReusableWorlds();
  if (!saved.length) return;
  parent.append(el("div", "section-h", "Saved worlds 轮回故土"));
  const savedSlot = el("div", "");
  const drawSaved = () => {
    savedSlot.replaceChildren();
    const list = meta.listReusableWorlds();
    if (config.reuseWorld && !list.some(w => w.id === config.reuseWorld)) config.reuseWorld = null;
    savedSlot.append(crSelect("Born into", [{ v: "", t: "A new world" }, ...list.map(w => ({ v: w.id,
      t: w.name + " · " + w.lives + " " + (w.lives === 1 ? "life" : "lives") + " · " + w.elapsedYears + " yrs" }))], config.reuseWorld || "",
      v => { config.reuseWorld = v || null; drawSaved(); update(); }));
    if (config.reuseWorld) {
      savedSlot.append(crSelect("Years that pass before birth", [0, 10, 50, 100, 300].map(v => ({ v, t: v ? v + " years" : "None" })), config.advanceYears || 0,
        v => { config.advanceYears = Number(v) || 0; update(); }));
      const pick = list.find(w => w.id === config.reuseWorld);
      savedSlot.append(el("p", "note", escapeHtml(`Seed ${pick.config.seed} · ${pick.config.size} · last life: ${pick.lastLife || "—"}. The saved world's own settings and history replace the ones above.`)));
      const del = el("button", "atlas-btn", "Forget this world");
      del.type = "button";
      del.onclick = () => { meta.deleteReusableWorld(config.reuseWorld); config.reuseWorld = null; drawSaved(); update(); };
      savedSlot.append(del);
    }
  };
  drawSaved();
  parent.append(savedSlot);
}
function renderWorldPreview(box, p) {
  const kinds = Object.entries(p.factions.byKind).sort((a, b) => b[1] - a[1]).map(([k, n]) => n + " " + k).join(" · ");
  box.replaceChildren(infoRows([
    ["Seed", escapeHtml(p.seed + " · " + p.size + " · " + p.years.toLocaleString("en-US") + " years")],
    ["Land", escapeHtml(p.tiles + " hexes · " + p.provinces.length + " provinces · " + p.regions + " regions")],
    ["Provinces", escapeHtml(p.provinces.map(x => x.name).join(" · "))],
    ["Factions", escapeHtml(p.factions.total + " — " + kinds)],
    ["Spirit veins", escapeHtml("mean grade " + p.veins.meanGrade + " · " + p.veins.lines + " dragon-veins · " + p.veins.blessedLands + " blessed lands")],
    ["Population", escapeHtml(p.population.mortal.toLocaleString("en-US") + " mortals · " + p.population.cultivator.toLocaleString("en-US") + " cultivators")],
    ["Order", escapeHtml("unrest " + p.meanUnrest + " · prosperity " + p.meanProsperity + " · " + p.politics.rivalries + " rivalries")],
    ...(p.era ? [["Starting era", escapeHtml(p.era.name + " (" + p.era.cn + ")")]] : []),
  ]));
  const list = el("ul", "world-preview-highlights");
  for (const line of p.highlights) list.append(el("li", "", escapeHtml(line)));
  box.append(list);
}
// Keep the world of this life for future lives (start screen · Saved worlds).
function preserveWorldButton(c) {
  const btn = el("button", "mbtn full");
  btn.innerHTML = "Preserve this World<small>later lives may be born into this continent, its history continued</small>";
  btn.onclick = () => {
    const saved = L.saveWorldForReuse(c);
    btn.disabled = !!saved;
    btn.innerHTML = saved ? `World preserved<small>${escapeHtml(saved.name)} · ${saved.priorLives.length} recorded ${saved.priorLives.length === 1 ? "life" : "lives"}</small>`
      : "The world could not be preserved<small>no atlas to record</small>";
  };
  return btn;
}

/* ---------------- Phase 7: searchable World Codex (万象世界志) ---------------- */
function openWorldCodex(backFn = null, opts = {}) {
  const c = state.c;
  if (!c?.world?.atlas) return;
  const codex = WC.buildWorldCodex(c);
  let section = opts.section || "", query = opts.query || "";
  const reopen = () => openWorldCodex(backFn, { section, query });
  openOverlay("World Codex · 万象世界志", body => {
    if (backFn) sheetBack(backFn);
    const search = el("input", "txtfield codex-search");
    search.type = "search";
    search.placeholder = "Search people, places, wars, relics… (tag:tomb, #war)";
    search.setAttribute("aria-label", "Search the World Codex");
    search.value = query;
    search.addEventListener("input", () => { query = search.value; render(); });
    const chips = el("div", "codex-chips");
    chips.setAttribute("role", "toolbar");
    chips.setAttribute("aria-label", "World Codex sections");
    const view = el("div", "codex-view");
    body.append(el("p", "note", escapeHtml(`Live records of the continent as of Year ${codex.year}.`)), search, chips, view);
    const tabs = [{ key: "", label: "All", entries: codex.entries }, ...codex.sections];
    function drawChips() {
      chips.replaceChildren();
      for (const s of tabs) {
        const b = el("button", "codex-button" + (s.key === section ? " on" : ""));
        b.type = "button";
        b.textContent = s.label + " (" + s.entries.length + ")";
        b.setAttribute("aria-pressed", s.key === section ? "true" : "false");
        if (s.key === section) { b.style.borderColor = "var(--gold2)"; b.style.color = "var(--gold)"; }
        b.onclick = () => { section = s.key; drawChips(); render(); };
        chips.append(b);
      }
    }
    function fill(d, e) {
      if (e.text) d.append(el("p", "", escapeHtml(e.text)));
      if (e.facts.length) d.append(infoRows(e.facts.map(([k, v]) => [escapeHtml(k), escapeHtml(String(v ?? ""))])));
      if (e.tags.length) {
        const tags = el("div", "codex-chips");
        for (const t of e.tags) {
          const b = el("button", "codex-button");
          b.type = "button";
          b.textContent = "#" + t;
          b.onclick = () => { query = "tag:" + String(t).replace(/\s+/g, "_"); search.value = query; render(); };
          tags.append(b);
        }
        d.append(tags);
      }
      const loc = e.locId != null ? W.locById(c, e.locId) : null;
      if (loc) {
        const visit = el("button", "atlas-btn");
        visit.type = "button";
        visit.textContent = "View site · " + loc.name + "  ›";
        visit.onclick = () => openLocationCard(loc.id, reopen);
        d.append(visit);
      }
    }
    function render() {
      view.replaceChildren();
      const sec = codex.sections.find(s => s.key === section);
      if (sec) view.append(el("p", "note", escapeHtml(sec.cn + " · " + sec.blurb)));
      if (section === "territories" && codex.territorialMap) {
        const mapBox = el("div", "wcodex-map-wrap");
        mapBox.innerHTML = codex.territorialMap;
        view.append(mapBox);
      }
      const limit = 80;
      const hits = WC.searchWorldCodex(c, query, { codex, section: section || null, limit });
      const status = el("h3");
      status.textContent = hits.length ? hits.length + (hits.length >= limit ? "+" : "") + " records" : "No records found";
      status.setAttribute("aria-live", "polite");
      view.append(status);
      for (const e of hits) {
        const d = el("details", "wcodex-entry");
        const s = el("summary");
        s.textContent = e.title;
        if (e.subtitle) { const sub = el("small"); sub.textContent = " · " + e.subtitle; s.append(sub); }
        d.append(s);
        d.addEventListener("toggle", () => { if (d.open && !d.dataset.filled) { d.dataset.filled = "1"; fill(d, e); } });
        view.append(d);
      }
    }
    drawChips();
    render();
    body.scrollTop = 0;
  });
}

async function startScreen() {
  const sv = await loadSave();
  state.deadHandled = false;
  let chosenSex = null;
  let chosenOrientation = "opposite";
  openOverlay("Enter the Mortal World", body => {
    const card = el("div", "center-card");
    const mast = el("div", "masthead");
    mast.innerHTML = `<div class="wordmark">The Nine Heavens</div><div class="title-zh">九 重 天</div><div class="seal-stamp" aria-hidden="true">命</div>`;
    card.appendChild(mast);
    card.appendChild(el("div", "title-en", "A xianxia life — from birth to immortality, one year at a time"));
    const input = el("input", "txtfield"); input.type = "text"; input.placeholder = "Name your cultivator (or leave to fate)"; input.maxLength = 24;
    card.appendChild(input);
    const seg = el("div", "seg");
    [[`${icon("dice", { size: 16 })} Random`, null], ["♀ Girl", "female"], ["♂ Boy", "male"]].forEach(([lab, val], i) => {
      const b = el("button", i === 0 ? "on" : "", lab);
      b.onclick = () => { chosenSex = val; seg.querySelectorAll("button").forEach(x => x.classList.remove("on")); b.classList.add("on"); };
      seg.appendChild(b);
    });
    card.appendChild(seg);
    // Romance Preference sits right under Gender so the Wheel of Fate honours it too.
    const oriSlot = el("div", "title-orientation");
    const drawOri = () => {
      oriSlot.innerHTML = "";
      oriSlot.appendChild(orientationPills(chosenOrientation, key => { chosenOrientation = E.normalizeOrientation(key); drawOri(); }));
    };
    drawOri();
    card.appendChild(oriSlot);
    const config = state.worldConfig = { size: "standard", years: 5000, seed: newFateSeed() };
    const settings = el("details", "atlas-settings");
    const summary = el("summary");
    const update = () => {
      const saved = config.reuseWorld && meta.listReusableWorlds().find(w => w.id === config.reuseWorld);
      const custom = W.SETTING_KEYS.filter(k => config[k] && config[k] !== "standard").length + (config.startingEra ? 1 : 0);
      summary.textContent = saved ? "World · saved: " + saved.name + (config.advanceYears ? " · +" + config.advanceYears + " years" : "")
        : "World · " + config.size + " · " + config.years.toLocaleString("en-US") + " years" + (custom ? " · " + custom + " custom setting" + (custom > 1 ? "s" : "") : "");
    };
    update();
    const seed = el("input","txtfield");
    seed.type = "number"; seed.min = 0; seed.max = 4294967295;
    seed.value = config.seed;
    seed.setAttribute("aria-label","World seed");
    seed.oninput = () => { if (seed.value && seed.validity.valid) config.seed = Number(seed.value); };
    seed.onchange = () => { seed.value = config.seed; };
    const shuffle = el("button","atlas-btn","Reroll");
    shuffle.onclick = () => { seed.value = config.seed = newFateSeed(); };
    const seedBar = el("div","atlas-tools");
    seedBar.append(seed,shuffle);
    settings.append(summary,crSelect("Continent",Object.keys(W.SIZES).map((v,i)=>({v,t:["Small","Standard","Vast"][i]})),config.size,v=>{ config.size=v;update(); }),
      crSelect("Years before birth",W.AGES.map(v=>({v,t:v.toLocaleString("en-US")})),config.years,v=>{ config.years=Number(v);update(); }),
      el("div","cr-label","World seed"),seedBar,el("p","note","Reuse the same settings and seed to revisit the same geography and ancient history. Your character and living residents roll separately."));
    worldSettingsPanel(settings, config, update);
    card.appendChild(settings);
    const begin = el("button", "mbtn full primary");
    begin.innerHTML = `<span class="mb-line">${icon("dice", { size: 18 })}Roll a Soul &amp; Begin</span><small>turn the Wheel of Fate · destinies, natal star &amp; omen</small>`;
    begin.onclick = () => openFateRoll(input.value.trim(), chosenSex, chosenOrientation);
    const custom = el("button", "mbtn full");
    custom.innerHTML = `<span class="mb-line">${icon("brush", { size: 18 })}Create Your Soul</span><small>choose root, physique, destinies, natal star &amp; more</small>`;
    custom.onclick = () => openCreator(input.value.trim(), chosenSex, chosenOrientation);
    if (sv && sv.c) {
      const cont = el("button", "mbtn full");
      cont.innerHTML = `<span class="mb-line">${icon("chevron", { size: 18 })}Continue Your Saga</span><small>${escapeHtml(sv.c.name)} · age ${sv.c.age}</small>`;
      cont.onclick = () => resumeFrom(sv);
      body.appendChild(cont);
    }
    body.appendChild(card);
    body.appendChild(begin);
    body.appendChild(custom);
    const ach = el("button", "mbtn full");
    ach.innerHTML = `<span class="mb-line">${icon("trophy", { size: 18 })}Achievements &amp; Legacy</span><small>Heavenly Favor: ${meta.favor()}</small>`;
    ach.onclick = () => openAchievements(startScreen);
    body.appendChild(ach);
  }, false);
}

/* ------------------------- Wheel of Fate (Roll Birth) -------------------- */
function openFateRoll(name, sex, orientation) {
  state.fateRoll = {
    name: name || "",
    sex: sex !== undefined ? sex : null,
    orientation: E.normalizeOrientation(orientation),
    rolls: 0,
    peekRoot: false,
    candidate: null,
    lockName: !!name,
    lockSex: sex != null,
  };
  rollFateCandidate();
  renderFateRoll();
}
function rollFateCandidate() {
  const fr = state.fateRoll;
  fr.rolls += 1;
  fr.peekRoot = false;
  // Locked Name / Sex carry over from the current candidate; unlocked ones return to fate.
  const prev = fr.candidate;
  const name = fr.lockName ? (fr.name || prev?.name || null) : null;
  const sex = fr.lockSex ? (fr.sex || prev?.sex || null) : null;
  fr.candidate = L.bornCharacter(new E.RNG(), name, sex, { favor: meta.favor(), orientation: fr.orientation, worldConfig: state.worldConfig });
}
function renderFateRoll() {
  const fr = state.fateRoll;
  const c = fr.candidate;
  const fav = meta.favor();
  openOverlay("Wheel of Fate · 天命轮回", body => {
    body.insertAdjacentHTML("beforeend", eventSplashHtml("ev_wheel_of_fate", "Wheel of Fate · 天命轮回", "ev-splash"));
    body.appendChild(el("p", "note fate-turn", `<span class="fate-turn-n">Turn #${fr.rolls}</span>${fav > 0 ? ` · Heavenly Favor ${fav} gently lifts destiny rarity` : " · Your spiritual root stays veiled until Age 6 unless you peek"}.`));
    body.appendChild(creatorPreviewCard(c, { veilRoot: !fr.peekRoot }));

    // Lock a chosen Name / Sex so the wheel only re-rolls the rest of fate.
    const locks = el("div", "seg fate-locks");
    const lockBtn = (key, label, val) => {
      const on = !!fr[key];
      const b = el("button", on ? "on" : "", `${on ? "🔒" : "🔓"} ${label}: ${escapeHtml(val)}`);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.onclick = () => {
        fr[key] = !on;
        if (key === "lockName") fr.name = fr[key] ? c.name : "";
        if (key === "lockSex") fr.sex = fr[key] ? c.sex : null;
        renderFateRoll();
      };
      locks.appendChild(b);
    };
    lockBtn("lockName", "Name", c.name);
    lockBtn("lockSex", "Sex", c.sex === "female" ? "♀" : "♂");
    body.appendChild(locks);
    // Romance Preference is the player's choice, never fate's — it survives every re-roll.
    body.appendChild(orientationPills(fr.orientation, key => {
      fr.orientation = E.normalizeOrientation(key);
      c.orientation = fr.orientation;
      renderFateRoll();
    }));

    const peek = el("button", "mbtn full");
    peek.innerHTML = fr.peekRoot
      ? `${icon("comprehension", { size: 16 })} Veil Spiritual Root Again<small>keep the Age-6 Awakening a surprise</small>`
      : `${icon("comprehension", { size: 16 })} Divine Spiritual Root<small>peek past the veil before entering the world</small>`;
    peek.onclick = () => { fr.peekRoot = !fr.peekRoot; renderFateRoll(); };
    body.appendChild(peek);

    const reroll = el("button", "mbtn full");
    reroll.innerHTML = `<span class="mb-line">${icon("dice", { size: 18 })}Turn the Wheel Again (重转命轮)</span><small>roll a fresh soul, destinies, natal star &amp; omen</small>`;
    reroll.onclick = () => { rollFateCandidate(); renderFateRoll(); };
    body.appendChild(reroll);

    const enter = el("button", "mbtn full primary");
    enter.innerHTML = `<span class="mb-line">${icon("lotus", { size: 18 })}Enter the Mortal World (降世)</span><small>begin this life as ${escapeHtml(c.name)}</small>`;
    enter.onclick = () => beginLife(c);
    body.appendChild(enter);

    sheetBack(startScreen);
  }, false);
}

// One NPC's hard qi-realm ceiling and how it is built: the root's own reach, the
// bloodline / destiny / potential steps, and any recorded exception (with reason).
function npcCeilingText(n) {
  const info = E.npcCeilingInfo(n);
  const realm = i => D.REALMS[i]?.[0] || "Mortal";
  if (info.mortal) return "Mortal — no qi realm";
  const parts = [`root reaches ${realm(info.base)}`];
  for (const s of info.sources) parts.push(`+${s.amount} ${s.label}`);
  for (const x of info.exceptions) parts.push(`+${x.steps} ${x.reason}`);
  return `${realm(info.cap)} (${parts.join(" · ")})`;
}

/* ------------------------- character creator ----------------------------- */
function creatorOpts() {
  const cr = state.creator, o = { favor: meta.favor(), worldConfig: state.worldConfig };
  if (cr.rootKey) o.rootKey = cr.rootKey;
  if (cr.physiqueKey) o.physiqueKey = cr.physiqueKey;
  if (cr.appearanceKey) o.appearanceKey = cr.appearanceKey;
  if (cr.backgroundKey) o.backgroundKey = cr.backgroundKey;
  if (cr.houseKey) o.houseKey = cr.houseKey;
  if (cr.weaponStyle) o.weaponStyle = cr.weaponStyle;
  if (cr.omenIndex !== "") o.omenIndex = Number(cr.omenIndex);
  if (cr.constellationKey) o.constellationKey = cr.constellationKey;
  if (cr.destinyKey) o.destinyKey = cr.destinyKey;
  if (cr.eraKey) o.eraKey = cr.eraKey;
  o.orientation = E.normalizeOrientation(cr.orientation);
  o.fateSeed = cr.fateSeed;
  return o;
}
// The creator holds one fate seed: changing a selection re-births the same soul
// with only that choice altered (every facet draws from its own stream), so the
// base attribute rolls never shift under you. "Reroll" draws a fresh seed.
function newFateSeed() { return (Math.random() * 0x100000000) >>> 0; }
function rebuildPreview(reroll = false) {
  const cr = state.creator;
  if (reroll || !Number.isFinite(cr.fateSeed)) cr.fateSeed = newFateSeed();
  cr.previewName = cr.name;
  cr.preview = L.bornCharacter(new E.RNG(cr.fateSeed), cr.name || null, cr.sex || null, creatorOpts());
}
function crSelect(label, options, current, onChange) {
  const wrap = el("div", "cr-field");
  wrap.appendChild(el("div", "cr-label", label));
  const sel = el("select", "cr-select");
  for (const o of options) { const op = el("option"); op.value = o.v; op.textContent = o.t; if (String(o.v) === String(current)) op.selected = true; sel.appendChild(op); }
  sel.value = current == null ? "" : String(current);
  sel.addEventListener("change", () => onChange(sel.value));
  wrap.appendChild(sel);
  return wrap;
}
function openCreator(name, sex, orientation) {
  if (!state.creator) state.creator = { rootKey: "", physiqueKey: "", appearanceKey: "", backgroundKey: "", omenIndex: "", constellationKey: "", destinyKey: "", eraKey: "" };
  state.creator.name = name || state.creator.name || "";
  state.creator.sex = sex !== undefined ? sex : state.creator.sex;
  if (orientation !== undefined) state.creator.orientation = E.normalizeOrientation(orientation);
  rebuildPreview();
  renderCreator();
}
function renderCreator() {
  const cr = state.creator;
  openOverlay("Create Your Soul", body => {
    const nameIn = el("input", "txtfield"); nameIn.type = "text"; nameIn.placeholder = "Name (or leave to fate)"; nameIn.maxLength = 24; nameIn.value = cr.name || "";
    nameIn.addEventListener("input", () => { cr.name = nameIn.value; });
    body.appendChild(nameIn);

    const seg = el("div", "seg");
    [["🎲 Random", null], ["♀ Girl", "female"], ["♂ Boy", "male"]].forEach(([lab, val]) => {
      const b = el("button", cr.sex === val ? "on" : "", lab);
      b.onclick = () => { cr.sex = val; rebuildPreview(); renderCreator(); };
      seg.appendChild(b);
    });
    body.appendChild(seg);
    body.appendChild(orientationPills(E.normalizeOrientation(cr.orientation), key => { cr.orientation = key; if (cr.preview) cr.preview.orientation = key; renderCreator(); }));

    const rand = { v: "", t: "🎲 Random" };
    const change = (key) => (v) => {
      cr[key] = v;
      if (key === "backgroundKey") cr.houseKey = "";
      rebuildPreview(); renderCreator();
    };
    body.appendChild(crSelect("Spiritual Root 灵根", [rand, ...D.ROOT_TYPES.map(r => ({ v: r[0], t: r[1] }))], cr.rootKey, change("rootKey")));
    body.appendChild(crSelect("Physique 体质", [rand, ...D.PHYSIQUES.map(p => { const pr = D.physiqueProfile(p[0]); return { v: p[0], t: `${p[1]} · ${pr.rarity}${pr.focus !== "None" ? ` · ${pr.focus}` : ""}` }; })], cr.physiqueKey, change("physiqueKey")));
    body.appendChild(crSelect("Appearance 容貌", [rand, ...D.APPEARANCES.map(a => ({ v: a[0], t: a[1] }))], cr.appearanceKey, change("appearanceKey")));
    body.appendChild(crSelect("Birth Standing 出身", [rand, ...D.BACKGROUNDS.map(b => ({ v: b[0], t: b[1] }))], cr.backgroundKey, change("backgroundKey")));
    const birthWorld = cr.preview.world;
    const houses = birthHouses(birthWorld,cr.backgroundKey);
    if (houses.length > 1) {
      const options = houses.map(f => {
        const status = estate(birthWorld,f);
        return { v:f.key, t:f.name+" · "+(f.surname ? f.kind+" · " : "")+status.condition };
      });
      const first = cr.backgroundKey === "martial" ? {v:"",t:"Local martial clan"} : rand;
      body.appendChild(crSelect("Birth family 家族", [first,...options], cr.houseKey || "", change("houseKey")));
      body.appendChild(el("p","note","Your family supplies the surname. Leave a trait random to inherit it from your parents."));
    }
    if (cr.preview?.backgroundKey === "imperial_heir")
      body.appendChild(crSelect("Imperial martial inheritance", [{ v: "sword", t: "Azure Flying Sword · Azure Cloud Palm" }, { v: "fist", t: "Jade Thread Gauntlets · Vajra Fist" }], cr.weaponStyle || "sword", change("weaponStyle")));
    body.appendChild(crSelect("Birth Omen 异象", [rand, ...D.BIRTH_OMENS.map((o, i) => ({ v: String(i), t: `${D.omenImprintAt(i).name} — ${o[0].length > 34 ? o[0].slice(0, 32) + "…" : o[0]}` }))], cr.omenIndex, change("omenIndex")));
    body.appendChild(crSelect("Natal Constellation 生辰星宿", [rand, ...D.CONSTELLATIONS.map(k => ({ v: k.key, t: `${k.name} (${k.cn}) · ${k.element}` }))], cr.constellationKey || "", change("constellationKey")));
    body.appendChild(crSelect("Primary Destiny 主命格", [rand, ...D.BIRTH_DESTINIES.map(d => ({ v: d.key, t: `[${D.DESTINY_TIERS[d.tier]?.label || "Mortal"}] ${d.name} (${d.cn})` }))], cr.destinyKey || "", change("destinyKey")));
    body.appendChild(crSelect("World Era 降世纪元", [rand, ...D.ERAS.map(e => ({ v: e[0], t: `${e[1]} (${e[2]})` }))], cr.eraKey || "", change("eraKey")));

    body.appendChild(el("div", "section-h", "Preview"));
    let preview = creatorPreviewCard(cr.preview);
    body.appendChild(preview);
    nameIn.addEventListener("change", () => {
      rebuildPreview();
      const next = creatorPreviewCard(cr.preview);
      preview.replaceWith(next);
      preview = next;
    });

    const reroll = el("button", "mbtn full");
    reroll.innerHTML = "🎲 Reroll the Random Parts<small>re-rolls attributes, destinies &amp; anything left to fate</small>";
    reroll.onclick = () => { rebuildPreview(true); renderCreator(); };
    body.appendChild(reroll);

    const begin = el("button", "mbtn full primary");
    begin.innerHTML = "Begin This Life<small>born as previewed above</small>";
    begin.onclick = () => {
      if (cr.name !== cr.previewName) rebuildPreview();
      beginLife(cr.preview);
    };
    body.appendChild(begin);

    sheetBack(startScreen);
  }, false);
}
// A one-line read on how promising a birth is (root, physique, destinies & synergies).
function birthVerdict(c, veilRoot = false) {
  const grade = D.computeBirthGrade(c);
  if (veilRoot) {
    const syns = D.evaluateBirthSynergies(c).length;
    const highDest = (c.destinies || []).some(k => ["heaven", "immortal"].includes(D.DESTINY_BY_KEY[k]?.tier));
    if (syns > 0 || highDest) return "Extraordinary currents stir around this cradle — the Age-6 Awakening will reveal the rest.";
    if (c.physiqueKey !== "ordinary") return "An uncommon physique marks this child; their spiritual root still sleeps beneath the veil.";
    return "A mortal cradle filled with quiet possibility — only the Awakening Ceremony will tell how high you may soar.";
  }
  if (grade.key === "chaos" || grade.key === "immortal")
    return c.sex === "female" ? "A phoenix among mortals. The heavens have lavished gifts upon you." : "A dragon among mortals. The heavens have lavished gifts upon you.";
  if (grade.key === "heaven") return "A genuinely blessed birth. Great sects and ancient clans would war over you.";
  if (grade.key === "earth") return "A solid, promising hand of fate. Your road to immortality is wide open.";
  const score = c.root.multiplier * 45 + (c.comprehension + c.luck) * 0.25 + c.reputation * 0.3;
  if (score > 42) return "An unremarkable start. The climb will be steep, yet far from closed.";
  return "The dao has dealt you ashes. Only sheer will could forge a legend from this.";
}
// Cross-system birth summary: starting breathing method, peerage and clan rank.
function creatorSystemRows(c, veilRoot = false) {
  const m = E.methodOf(c.activeMethod) || E.methodOf((c.cultivationMethods || [])[0]);
  const methodTxt = m
    ? `${m.name} (${m.cn}) · ${D.METHOD_TIERS[m.tier].name}${veilRoot || !c.root || c.root.key === "none" ? "" : ` · ${E.methodCompatibility(c, m.key).label}`}`
    : "None — acquire after Awakening";
  const nob = E.ensureNobility(c);
  const peer = D.NOBILITY_RANKS[nob.rank] || D.NOBILITY_RANKS[0];
  const peerTxt = peerageLabel(peer.rank, nob.imperialBlood, nob.formerNoble, true);
  const clan = E.ensureClan(c);
  const standing = E.clanStanding(c);
  const clanTxt = `${standing.name} (${standing.cn}) of the ${clan.name}${standing.crownHeir ? ` · ${standing.note}` : ""}`;
  const rows = [["Cultivation Method", methodTxt], ["Peerage", peerTxt], ["Clan Rank", clanTxt]];
  if (c.backgroundKey === "imperial_heir") {
    const canon = E.methodOf(D.IMPERIAL_METHOD_KEY);
    const tier = D.clanTierOf(clan.standing);
    rows.splice(1, 0, ["Inherited Canon", `${canon.name} (${canon.cn}) · ${D.methodTierName(canon.tier)} · Realm ${canon.minRealm}+`]);
    rows.push(["Clan & Hall", `${tier[1]} (Tier ${tier[0]}) · ${D.CLAN_HALL_BY_TIER[clan.hallTier].name}`]);
  }
  return rows;
}
function creatorPreviewCard(c, opts = {}) {
  if (!c) return el("div");
  const veilRoot = !!opts.veilRoot;
  const wrap = el("div", "cr-preview");
  wrap.appendChild(el("span", "chop"));
  const grade = D.computeBirthGrade(c);
  const gradeBar = el("div", `birth-grade bg-${grade.key}`);
  gradeBar.innerHTML = `<span class="bg-seal">${escapeHtml(grade.cn)}</span><span class="bg-name">${veilRoot ? "Fate Aura · " : ""}${escapeHtml(grade.name)}</span><span class="bg-place">${escapeHtml(c.birthplace || D.REGION_BY_KEY[c.region]?.[1] || "Mortal Realm")}</span>`;
  wrap.appendChild(gradeBar);

  const adultPreview = {
    ...c, age: 22, maxAge: 180, awakened: true, realm: 2, daoHeart: 50,
    karma: c.backgroundKey === "demon" ? -120 : c.backgroundKey === "temple" ? 50 : c.karma || 0,
  };
  const adultDesc = describeBirthPortrait(adultPreview);
  const visage = el("div", "cr-pv-visage");
  visage.innerHTML = `<div class="cr-pv-portraits">
      <div class="cr-pv-art">${portraitForPlayer(c, c.name, "", { compact: true })}<span class="cr-pv-art-cap">Child</span></div>
      <div class="cr-pv-art">${renderDynamicPortrait(adultDesc, `${c.name} (grown)`, birthAuraClass(adultDesc), { compact: true })}<span class="cr-pv-art-cap">Grown</span></div>
    </div>
    <div class="cr-pv-meta">
      <div class="cr-pv-top" style="margin-bottom:4px"><b>${escapeHtml(c.name)}</b> · ${c.sex === "female" ? "♀" : "♂"}</div>
      ${portraitTraitsHtml(adultDesc)}
    </div>`;
  wrap.appendChild(visage);
  if (c.origin) {
    const o=c.origin, a=c.world.atlas;
    const ties=Object.entries(c.clan.rivalClans).filter(([,r])=>r.status!=="neutral")
      .map(([key,r])=>a.factions[key].name+" · "+r.status);
    wrap.appendChild(el("div","cr-subh","Birth family 家族"));
    wrap.appendChild(infoRows([
      ["House",o.name+" · "+o.condition],
      ["Founder",o.founder+" · Year "+o.founded],
      ["Birthplace",c.birthplace],
      ...(o.fell ? [["Exiled in", "Year "+o.fell+" · "+c.world.locations[o.seat].name]] : []),
      ...(o.patron ? [["Patron",a.factions[o.patron].name]] : []),
      ...(o.charter ? [["Unification",o.charter]] : []),
      ...c.relationships.filter(n=>["Father","Mother"].includes(n.kin)).map(n=>[n.kin,n.name+" · "+D.REALMS[n.realm][0]]),
      ["Domain",o.lands.length+(o.lands.length===1 ? " hex" : " hexes")+" · Hall tier "+c.clan.hallTier],
      ["Standing",c.clan.standing+" · "+c.clan.wealth+" treasury stones"],
      ...(ties.length ? [["House ties",ties.join(", ")]] : []),
    ]));
  }
  const tg = (field, attr) => { const t = D.attrTier(attr, c[field], c.age); return `${c[field]} · ${t.name} (tier ${t.idx + 1}/${t.of})`; };
  const natal = D.CONSTELLATION_BY_KEY?.[c.natalConstellation];
  const imp = D.omenImprintAt(c.omenIndex ?? 6);
  const bgProf = D.BACKGROUND_PROFILES?.[c.backgroundKey];
  const rows = [
    ["Spiritual Root", veilRoot ? "Veiled until Age 6 Awakening (未测)" : `${c.root.display}${c.root.elements.length ? " [" + c.root.elements.join(", ") + "]" : ""}`],
    ["Natal Star", natal ? `${natal.name} (${natal.cn}) · ${natal.element}` : "—"],
    ["Physique", c.physiqueName], ["Appearance", c.appearanceName], ["Standing", c.backgroundName],
    ...creatorSystemRows(c, veilRoot),
    ["Birth Era", c.era ? `${D.eraAt(c.era)[1]} (${D.eraAt(c.era)[2]})` : "—"],
    ["Omen", `${imp.name} (${imp.cn})`],
    ["Comprehension", tg("comprehension", "comprehension")], ["Constitution", tg("constitution", "constitution")],
    ["Soul Sense", tg("soul", "soul")], ["Fortune", tg("luck", "luck")], ["Charm", tg("charm", "charm")],
  ];
  wrap.appendChild(infoRows(rows));
  wrap.appendChild(birthBreakdown(c, veilRoot));
  if ((c.destinies || []).length) {
    wrap.appendChild(el("div", "cr-subh", "Innate Destinies 先天气运"));
    wrap.appendChild(renderDestinyCards(c.destinies));
  }
  const syns = D.evaluateBirthSynergies(c);
  if (syns.length && (!veilRoot || !syns.every(k => k === "body_sovereign" || k === "samsara_chaos"))) {
    const shownSyns = veilRoot ? syns.filter(k => k !== "body_sovereign" && k !== "samsara_chaos") : syns;
    if (shownSyns.length) {
      wrap.appendChild(el("div", "cr-subh", "Birth Resonance 天生共鸣"));
      wrap.appendChild(renderSynergyBanners(shownSyns));
    }
  }
  wrap.appendChild(birthModsSummary(c, { veilRoot, open: !!opts.modsOpen }));
  if (bgProf?.originSummary) wrap.appendChild(el("p", "note", "⚑ " + bgProf.originSummary));
  if (imp?.desc) wrap.appendChild(el("p", "note", `✦ Omen: ${imp.desc}`));
  if (D.PHYSIQUE_EFFECTS[c.physiqueKey] && c.physiqueKey !== "ordinary")
    wrap.appendChild(el("p", "note", "✦ " + D.physEffect(c).desc));
  wrap.appendChild(el("p", "note", "✦ " + birthVerdict(c, veilRoot)));
  return wrap;
}
// Where each birth attribute came from — base roll, omen, root, looks, upbringing,
// physique — exactly as generateCharacter applied it (c.birthAttrs), plus what the
// root and physique do to cultivation speed. Roots shape comprehension, speed and
// affinities; physiques shape the body and soul.
function birthBreakdown(c, veilRoot = false) {
  const box = el("details", "cr-breakdown");
  box.appendChild(el("summary", "cr-subh", "Birth Breakdown 根骨明细"));
  const b = c.birthAttrs;
  const names = { comprehension: "Comprehension", constitution: "Constitution", soul: "Soul Sense", luck: "Fortune", charm: "Charm" };
  const labels = [["roll", "base roll"], ["omen", "omen"], ["root", "root"], ["appearance", "looks"], ["upbringing", "upbringing"], ["physique", "physique"]];
  const sgn = v => (v > 0 ? `+${v}` : `${v}`);
  const rows = [];
  if (b) {
    for (const [k, nm] of Object.entries(names)) {
      const r = b[k]; if (!r) continue;
      const parts = labels.filter(([f]) => f === "roll" || r[f])
        .map(([f, l]) => f === "roll" ? `${l} ${r[f]}` : f === "root" && veilRoot ? "veiled root" : `${l} ${sgn(r[f])}`);
      const extra = c[k] !== r.total ? ` · later gifts ${sgn(c[k] - r.total)}` : "";
      rows.push([nm, `${c[k]} = ${parts.join(" · ")}${extra}`]);
    }
  } else rows.push(["Attributes", "(this soul was born before the breakdown was recorded)"]);
  const pr = D.physiqueProfile(c.physiqueKey);
  const physQi = E.physiqueQiMult(c);
  rows.push(["Physique", `${pr.rarity} · specialty ${pr.focus} · Constitution ×${pr.body} · Soul ×${pr.soul} · Qi ×${pr.qi}${pr.luck ? ` · Fortune +${pr.luck}` : ""}`]);
  if (!veilRoot && c.root) {
    const base = Number.isFinite(c.root.baseMultiplier) ? c.root.baseMultiplier : c.root.multiplier / physQi;
    rows.push(["Root", `Comprehension ${sgn(c.root.comprehensionBonus || 0)} before the birth curve · cultivation ×${base.toFixed(2)}${c.root.elements?.length ? ` · affinities ${c.root.elements.join(", ")}` : ""}`]);
    rows.push(["Cultivation Speed", `root ×${base.toFixed(2)} × physique ×${physQi} = ×${c.root.multiplier.toFixed(2)}`]);
  }
  box.appendChild(infoRows(rows));
  box.appendChild(el("p", "note", "Roots decide comprehension, cultivation speed and elemental affinity; physiques decide the body (Constitution) and soul. Changing a selection re-births only that facet — the base rolls stay until you reroll."));
  return box;
}
function resumeFrom(sv) {
  state.c = sv.c; state.rng = new E.RNG(0); state.rng.s = sv.s >>> 0; state.deadHandled = false;
  // Restore the year's spent deeds so closing & reopening can't refresh them (old saves get a fresh set).
  state.deeds = (sv.deeds && typeof sv.deeds === "object")
    ? { cult: clampDeed(sv.deeds.cult), act: clampDeed(sv.deeds.act), social: clampDeed(sv.deeds.social) }
    : defaultDeeds();
  const c = E.migrateSave(state.c, state.rng);
  closeOverlay(); $("log").innerHTML = ""; logBanner("☯ YOUR SAGA CONTINUES ☯"); renderProfile();
  if (!c.alive) checkDeath();
}
function startOrDeath() { if (!state.c) startScreen(); else if (!state.c.alive) checkDeath(); }

/* ---------------------------- combat minigame ---------------------------- */
// Every fight is now a tactical grid battle. This shim wraps an enemy stat-block
// (or a pre-built group via opts.enemies) into a grid spec with a map themed to
// the encounter, so all the old call sites flow onto the field unchanged.
function startBattle(enemyDef, opts, onDone) {
  opts = opts || {};
  const c = state.c, tribulation = !!enemyDef.tribulation;
  const map = opts.map || (tribulation ? "tribulation" : opts.nonLethal ? "ring" : enemyDef.boss ? "arena" : "wilds");
  // Honour duels, tournaments, trials and the lone Tribulation are fought solo.
  const solo = opts.solo != null ? opts.solo : (tribulation || opts.nonLethal);
  startGridBattle({
    enemies: opts.enemies || [enemyDef],
    map, danger: opts.danger != null ? opts.danger : biomeIdx(c.region),
    element: opts.element != null ? opts.element : enemyDef.element,
    title: opts.title, intro: opts.intro,
    nonLethal: !!opts.nonLethal, tribulation, noSpoils: !!opts.noSpoils,
    startHpFrac: opts.startHpFrac, startShieldPct: opts.startShieldPct || 0, noAllies: !!solo,
  }, onDone);
}
function doBreakthrough() {
  const c = state.c; if (!c.alive || !E.canBreakthrough(c)) return; closeOverlay();
  const msgs = E.attemptBreakthrough(c, state.rng, { deferTribulation: true });
  logMessages(msgs);
  if (c.alive && c._tribulationPending) {
    c._tribulationPending = false;
    logScene("tribulation", "Heavenly Tribulation");
    startTribulationTrial();
  } else { afterBreakthrough(); }
}
function afterBreakthrough() {
  const c = state.c;
  renderProfile(); save();
  if (c.alive && c.realm >= D.REALMS.length - 1 && !c.ascended) { ascensionFinale(); return; }
  checkDeath();
}
function ascensionFinale() {
  const c = state.c;
  c.ascended = true;
  if (!c.titles.includes("Ascended Immortal")) c.titles.push("Ascended Immortal");
  meta.bump("ascensions");
  award("ascend");
  logScene("ascend", "Ascension · 飞升");
  logBanner("✸ YOU ASCEND TO THE NINE HEAVENS ✸");
  logMessages([
    `Having shattered the final wall and survived the last tribulation, ${c.name} sheds the dust of the mortal world.`,
    "A great gate of golden light tears open the sky. Immortal music swells; the heavens themselves bow to acknowledge a new immortal.",
    "Few in ten thousand years walk this road to its end. You are one of them.",
  ]);
  openHeavenlyGate(true);
}
// The Heavenly Gate: offered at the moment of Ascension, and — for an immortal
// who chose to linger in the mortal world — reopenable any time from the
// Cultivate tab or the ✸ chip, so the saga can always be concluded in glory.
function openHeavenlyGate(first = false) {
  const c = state.c;
  openOverlay("Ascension 飞升", body => {
    body.appendChild(sceneCard("ascend"));
    body.appendChild(el("div", "title-zh", "飞升"));
    body.appendChild(el("p", "note", `<b>${escapeHtml(c.name)}</b> has reached <b>${E.realmLabel(c)}</b> and stands before the Heavenly Gate — a true Ascended Immortal. Your bloodline, your sect, and the world will tell this tale for ten thousand years.`));
    body.appendChild(el("p", "note", "Every soul you raise hereafter is born the more gifted for this triumph."));
    const go = el("button", "mbtn full primary");
    go.innerHTML = "Step through the Heavenly Gate<small>ascend in glory — conclude this saga</small>";
    go.onclick = () => { closeOverlay(); concludeAscension(); };
    body.appendChild(go);
    const stay = el("button", "mbtn full");
    stay.innerHTML = "Linger in the mortal world<small>walk among mortals as an immortal a while longer</small>";
    stay.onclick = () => { closeOverlay(); logMessages(["You turn from the gate, unwilling yet to leave the mortal world and those within it. The immortal heavens can wait — the Gate now stands open to you in the Cultivate tab, whenever you are ready."]); renderProfile(); };
    body.appendChild(stay);
  }, !first);
}
// A triumphant close — the immortal departs; the saga continues through legacy.
function concludeAscension() {
  const c = state.c;
  c.alive = false; c.causeOfDeath = "ascension to the Nine Heavens"; state.deadHandled = true;
  c.log.push([c.age, "Ascended to the Nine Heavens."]);
  logBanner("✸ A LEGEND PASSES INTO IMMORTALITY ✸");
  openOverlay("Ascended", body => {
    body.appendChild(sceneCard("ascend"));
    body.appendChild(renderLifeChronicle(c, "ascension"));
    body.appendChild(el("p", "note", `Heavenly Favor and the echo of your Ascension will bless every soul you raise hereafter.`));
    const rein = el("button", "mbtn full primary");
    rein.innerHTML = "Begin a New Saga<small>be reborn, carrying your soul's legacy</small>";
    rein.onclick = () => {
      state.c = L.reincarnateLife(c, state.rng); applyFavor(state.c); state.deeds = defaultDeeds(); state.deadHandled = false; closeOverlay();
      logBanner("☯ THE WHEEL OF REBIRTH TURNS ☯");
      const nc = state.c, grade = D.computeBirthGrade(nc), natal = D.CONSTELLATION_BY_KEY?.[nc.natalConstellation];
      logMessages([
        `A new soul is born — ${nc.name} (Rebirth #${nc.reincarnationCount}), the heir of an ascended immortal's legend.`,
        `Fate Grade — ${grade.name} (${grade.cn}) · Born in ${nc.birthplace || "the mortal realm"}${natal ? ` under ${natal.name} (${natal.cn})` : ""}.`,
        ...((nc.destinies || []).length ? [`Innate Destinies — ${nc.destinies.map(k => { const d = D.DESTINY_BY_KEY[k]; return d ? `${d.name} (${d.cn})` : k; }).join(" · ")}`] : []),
      ]);
      renderProfile();
    };
    body.appendChild(rein);
    const heirs = L.eligibleHeirs(c);
    if (heirs.length) {
      const h = el("button", "mbtn full");
      h.innerHTML = `Continue as your Heir<small>play on as your child · inherit the legacy</small>`;
      h.onclick = () => heirs.length === 1 ? beginHeir(c, heirs[0]) : openHeirPicker(c, heirs);
      body.appendChild(h);
    }
    const fresh = el("button", "mbtn full"); fresh.innerHTML = "Let the Soul Rest<small>roll a brand-new soul</small>";
    fresh.onclick = () => { clearSave(); startScreen(); };
    body.appendChild(fresh);
  }, false);
}
function doBossFight() {
  if (!ageAllows("boss") || !useAction()) return;
  const c = state.c; closeOverlay();
  const boss = C.makeBoss(c, state.rng, { factorMult: worldDanger(c) });
  logMessages([`You seek out a fearsome adversary — the ${D.stripThe(boss.name)} accepts your challenge!`]);
  startBattle(boss, { title: `Boss · ${boss.name}` }, () => endActivityYear());
}
// The reckoning: hunt down your sworn nemesis and settle the grudge in a duel to
// the death. They fight with their own realm-built arts, as a true boss-tier peer.
function doNemesisReckoning(nem = L.getNemesis(state.c)) {
  const c = state.c;
  if (!nem) return;
  if (!ageAllows("showdown")) return;   // a duel to the death is no child's affair
  if (!useAction()) return;
  closeOverlay();
  E.ensureNpcProfile(nem, state.rng);
  nem.encounters = (nem.encounters || 0) + 1;
  const foe = C.makeEnemyFromNpc(c, nem, state.rng, { boss: true, reward: (c.realm + 2) * 10 });
  logMessages([`You hunt down ${nem.name} and bar their road. "${nem.grudge ? "For " + nem.grudge + "," : "This ends today,"}" you say. "One of us does not walk away." Steel and killing intent fill the air.`]);
  startBattle(foe, { title: `Reckoning · ${nem.name}`, map: "arena", solo: true, noSpoils: true }, o => {
    const cc = state.c;
    if (o === "win") { logMessages(E.defeatNemesis(cc, nem, state.rng)); if (cc.titles.some(x => x.startsWith("Nemesis Slain"))) award("nemesis"); }
    else if (cc.alive) { nem.power *= 1.2; logMessages([`${nem.name} stands over you and laughs, then turns their back and walks away — sparing you, the cruelest cut of all. Their power swells, and your shame burns.`]); }
    endActivityYear();
  });
}
// Hunt a demon the living world has spawned at your location — boss-tier, with
// great renown and karma for the realm's would-be hero. The kill is written into
// the Annals with your name, and the land's unrest lifts.
// Ride to the front of your (joined) sect's war and fight an enemy champion. A
// victory wins contribution & fame and tips the war toward your sect.
function doCallToArms() {
  const c = state.c;
  const foes = E.playerSectWarFoes(c);
  if (!foes.length) { openSect(); return; }
  if (!ageAllows("boss") || !useAction()) return;
  const foeKey = foes[0], foeSect = D.SECT_BY_KEY[foeKey];
  const champs = ((c.world && c.world.npcs) || []).filter(n => n.alive && n.sectKey === foeKey).sort((a, b) => (b.power || 0) - (a.power || 0));
  const champ = champs[0] || null;
  closeOverlay();
  const foe = champ ? C.makeEnemyFromNpc(c, champ, state.rng, { boss: true, reward: (c.realm + 1) * 8 })
    : C.makeBoss(c, state.rng, { name: "Enemy Champion", factorMult: 1 });
  logMessages([`You ride to the front, where the ${E.sectName(c).split(" (")[0]} and the ${foeSect[1].split(" (")[0]} clash upon the slopes. ${champ ? champ.name : "An enemy champion"} strides out to meet you, blade bared!`]);
  startBattle(foe, { title: `出征 · ${champ ? champ.name : foeSect[1].split(" (")[0]}`, map: "battlefield" }, o => {
    const cc = state.c;
    if (o === "win") logMessages(E.callToArmsSpoils(cc, foeKey, state.rng));
    else if (cc.alive) logMessages(E.callToArmsLoss(cc));
    endActivityYear();
  });
}
// Lead your founded sect in battle against a rival's raid (御敌).
function doDefendSect() {
  const c = state.c, own = c.ownSect;
  if (!own || !own.threat) { openSectWar(); return; }
  if (!ageAllows("boss") || !useAction()) return;
  const raiderKey = own.threat.key, rs = D.SECT_BY_KEY[raiderKey];
  const champs = ((c.world && c.world.npcs) || []).filter(n => n.alive && n.sectKey === raiderKey).sort((a, b) => (b.power || 0) - (a.power || 0));
  const champ = champs[0] || null;
  closeOverlay();
  const foe = champ ? C.makeEnemyFromNpc(c, champ, state.rng, { boss: true, reward: (c.realm + 1) * 9 })
    : C.makeBoss(c, state.rng, { name: "Raid Commander", factorMult: 1 });
  logMessages([`The ${rs[1].split(" (")[0]} storms the gates of the ${own.name}! You stride out before your watching disciples to meet ${champ ? champ.name : "their commander"} in single combat.`]);
  startBattle(foe, { title: `御敌 · ${champ ? champ.name : rs[1].split(" (")[0]}`, map: "battlefield" }, o => {
    const cc = state.c;
    if (cc.alive) logMessages(E.resolveOwnSectRaid(cc, state.rng, o === "win"));
    endActivityYear();
  });
}
function doSlayDemon(demon) {
  const c = state.c;
  if (!demon || !demon.alive) { actAdventure(); return; }
  if (!ageAllows("boss") || !useAction()) return;
  closeOverlay();
  const foe = C.makeEnemyFromNpc(c, demon, state.rng, { boss: true, reward: (c.realm + 2) * 12 });
  logMessages([`You set out to end ${demon.title || demon.name}, the demon that haunts this land. The people watch from afar, scarcely daring to hope.`]);
  startBattle(foe, { title: `除魔 · ${demon.name}`, map: "lair" }, o => {
    const cc = state.c;
    if (o === "win") {
      E.slayDemon(cc, demon, state.rng);
      const fame = E.gainFame(cc, 12 + (demon.realm || 0)); cc.karma += 5;
      cc.happiness = Math.min(100, cc.happiness + 6);
      logMessages([`✦ You strike down ${demon.title || demon.name}! The land's dread lifts like morning mist, and the realm sings your name. (+${fame} fame, +Karma)`]);
    } else if (cc.alive) {
      cc.reputation = Math.max(-200, cc.reputation - 3);
      logMessages([`${demon.title || demon.name} proves too strong; you flee with your life and little else. The demon's shadow lengthens over the land.`]);
    }
    endActivityYear();
  });
}
/* --------------------- sect campaigns (征伐·剿灭·灭门) ---------------------- */
// Every route to war on a great sect: a rogue alone at its gates, allies at your
// back, the Imperial Banners. Shows odds, allies, costs and consequences first,
// then asks once more before committing (twice for an eradication).
// One label for a peerage row: an untitled member of the imperial house is of the
// Imperial Clan (宗室), never a "Commoner".
function peerageLabel(rank, imperial, fallen = false, cn = false, person = state.c) {
  const row = D.NOBILITY_RANKS[rank || 0] || D.NOBILITY_RANKS[0];
  if (!row.rank && imperial) return `Imperial Clan 宗室 · Imperial Blood`;
  return `${E.peerName(row.rank, person)}${cn ? ` (${row.cn})` : ""}${imperial ? " · Imperial Blood 皇族血脉" : fallen ? " · Fallen House" : ""}`;
}
const fmtMight = n => n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : `${Math.round(n)}`;
function sectCampaignEntry(c, body) {
  if (!c.awakened || c.age < 16) return;
  const g = leafGrid(body);
  g.mk("Sect Campaigns 征伐", "march on a great sect — alone or with allies", openSectCampaigns, { full: true, splash: "deed_sect_war" });
}
function openSectCampaigns() {
  const c = state.c;
  E.ensurePopulation(c, state.rng);
  openOverlay("Sect Campaigns 征伐", body => {
    body.appendChild(el("p", "note", `Any cultivator of ${D.REALMS[E.SECT_CAMPAIGN_MIN_REALM][0]} or above may assault a great sect from its seat or a place on its roads. You face its guardians in battle; then the hosts clash at the odds shown. Allies — your sect, sworn alliances, companions and, for the throne, the Imperial Banners — swell your side. A broken or overwhelmed sect may be <b>eradicated</b>.`));
    for (const s of D.SECTS) {
      const key = s[0], st = E.sectStanding(c, key), seat = W.sectSeat(c, key);
      const row = el("div", "listrow" + (st.destroyed ? " disabled" : ""));
      let sub;
      if (st.destroyed) sub = `Eradicated by ${escapeHtml(st.destroyed.by || "unknown hands")}${seat ? ` · ruins at ${escapeHtml(seat.name)}` : ""}`;
      else {
        const plan = E.sectCampaignPlan(c, key, {});
        sub = `${escapeHtml(SECT_ALIGN_LABEL[s[2]] || s[2])} · ${escapeHtml(st.broken ? `Rebuilding (${st.broken}y)` : st.label)} · garrison ${fmtMight(plan.garrison)} · field ${Math.round(plan.odds * 100)}%${plan.ok ? " · ready" : ` · ${escapeHtml(plan.reason)}`}`;
      }
      row.innerHTML = `<div class="lr-ava ${s[2] === "demonic" ? "tint-jade" : ""}">${icon(st.destroyed || st.broken ? "ruin" : "sect", { size: 18 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(s[1].split(" (")[0])}</div><div class="lr-sub">${sub}</div></div>`;
      if (!st.destroyed) row.onclick = () => openSectCampaign(key, {}, openSectCampaigns);
      body.appendChild(row);
    }
    sheetBack(openSect);
  });
}
function openSectCampaign(key, opts = {}, back = null) {
  const c = state.c, s = D.SECT_BY_KEY[key]; if (!s) return;
  E.ensurePopulation(c, state.rng);
  const name = s[1].split(" (")[0];
  openOverlay(`征伐 · ${name}`, body => {
    const plan = E.sectCampaignPlan(c, key, opts);
    const st = E.sectStanding(c, key);
    body.appendChild(infoRows([
      ["Sect", `${s[1]} · ${SECT_ALIGN_LABEL[s[2]] || s[2]}`],
      ["Standing", st.destroyed ? "Eradicated" : st.broken ? `Rebuilding (${st.broken}y)` : `${st.label} (${st.cn || ""})`],
      ["Seat", plan.seat ? `${plan.seat.name}${plan.atSeat ? " · you are here" : plan.nearSeat ? " · on its roads" : ""}` : "unknown"],
      ["Garrison might", fmtMight(plan.garrison)],
    ]));
    if (st.destroyed) { body.appendChild(el("p", "note", "Nothing remains to assault.")); sheetBack(back || openSectCampaigns); return; }
    // Mode pills: ride in person, raise the Banners, or (Sovereign) dispatch them.
    const banners = plan.banners;
    const sov = c.nobility?.rank === 7;
    if (banners.ok || sov || c.world?.empire?.offices?.marshal === "player") {
      const pills = el("div", "w3-pills");
      const mode = (label, o) => {
        const active = !!o.dispatch === !!opts.dispatch && !!o.banners === !!opts.banners;
        const b = el("button", "pill-btn" + (active ? " active" : ""), label);
        b.onclick = () => openSectCampaign(key, { ...o, eradicate: opts.eradicate }, back);
        pills.appendChild(b);
      };
      mode("In person", {});
      mode("+ Imperial Banners", { banners: true });
      if (sov) mode("Dispatch the Banners", { dispatch: true, banners: true });
      body.appendChild(pills);
      if (!banners.ok) body.appendChild(el("p", "note", `🐉 Banners: ${escapeHtml(banners.reason)}`));
      else body.appendChild(el("p", "note", `🐉 Banners: might ${fmtMight(banners.might)} · −${banners.cost.treasury} 💎 treasury · −${banners.cost.stability} stability${banners.marshal ? ` · Marshal ${escapeHtml(banners.marshal === c ? "you" : banners.marshal.name)}` : " · no Marshal"}`));
    }
    // The odds, laid bare.
    body.appendChild(el("div", "section-h", "Your Host 我方"));
    const hostRows = [];
    if (!plan.dispatch) hostRows.push(["You", fmtMight(plan.myMight)]);
    for (const a of plan.allies) hostRows.push([a.label, fmtMight(a.might)]);
    if (!hostRows.length) hostRows.push(["—", "no one marches"]);
    hostRows.push(["Total vs garrison beyond the duel", `${fmtMight(plan.mine)} vs ${fmtMight(plan.theirs)}`]);
    body.appendChild(infoRows(hostRows));
    body.appendChild(el("div", "section-h", "The Battle 战局"));
    const gNames = plan.guardians.map(n => `${escapeHtml(n.name)} (${escapeHtml(n.title || E.npcRealmName(n))}, ${escapeHtml(E.npcRealmName(n))}, ${fmtMight(n.power || E.npcPower(n))})`).join(" and ");
    const step1 = plan.dispatch
      ? `① Marshal ${escapeHtml(plan.duelist ? plan.duelist.name : "—")} duels ${gNames || "the sect's champion"} — ${Math.round((plan.duelOdds || 0) * 100)}% to prevail.`
      : `① You face ${gNames || "the sect's remnant guard"} in battle (your power ${fmtMight(plan.myMight)}).`;
    body.appendChild(el("p", "note", `${step1}<br>② Then the hosts clash: <b>${Math.round(plan.odds * 100)}%</b> to take the mountain gate${plan.dispatch ? ` (${Math.round(plan.oddsFull * 100)}% if the Marshal falls)` : ""}.`));
    if (plan.canEradicate) {
      const lab = el("label", "note");
      lab.innerHTML = `<input type="checkbox" ${opts.eradicate ? "checked" : ""}> <b>Eradicate</b> the ${escapeHtml(name)} (灭门) — ${plan.broken ? "it already lies broken" : "your host overwhelms it three to one"}. Irreversible.`;
      lab.querySelector("input").onchange = e => openSectCampaign(key, { ...opts, eradicate: e.target.checked }, back);
      body.appendChild(lab);
    } else body.appendChild(el("p", "note", "Eradication becomes possible once the sect lies broken, or if your host outnumbers its garrison three to one."));
    body.appendChild(el("div", "section-h", "Consequences 因果"));
    body.appendChild(el("p", "note", plan.consequences.map(x => `• ${escapeHtml(x)}`).join("<br>")));
    if (!plan.ok) {
      body.appendChild(el("p", "note", `🔒 ${escapeHtml(plan.reason)}`));
      if (plan.seat && !plan.nearSeat && !plan.dispatch) leafGrid(body).mk("View the Seat", plan.seat.name, () => openLocationCard(plan.seat.id), { full: true });
    } else {
      const go = el("button", "mbtn full " + (plan.eradicate ? "danger" : "primary"));
      go.innerHTML = `${plan.dispatch ? "Dispatch the Imperial Banners" : plan.eradicate ? "March to Eradicate" : "March on the Sect"}<small>${plan.dispatch ? "the Marshal leads · no deed" : `${deedTag("act")} · field ${Math.round(plan.odds * 100)}%`}</small>`;
      go.onclick = () => confirmSectCampaign(key, opts, plan, back);
      body.appendChild(go);
    }
    sheetBack(back || openSectCampaigns);
  });
}
function confirmSectCampaign(key, opts, plan, back) {
  const c = state.c, name = D.SECT_BY_KEY[key][1].split(" (")[0];
  openOverlay(plan.eradicate ? "Confirm Eradication 灭门" : "Confirm Campaign", body => {
    body.appendChild(el("p", "note", plan.eradicate
      ? `<b style="color:var(--red)">You are about to wipe the ${escapeHtml(name)} from the world.</b> If you prevail, its leaders die, its disciples scatter and ${escapeHtml(plan.seat ? plan.seat.name : "its seat")} becomes ruins. This cannot be undone.`
      : `March on the ${escapeHtml(name)}? Field odds ${Math.round(plan.odds * 100)}%.`));
    body.appendChild(el("p", "note", plan.consequences.map(x => `• ${escapeHtml(x)}`).join("<br>")));
    const g = leafGrid(body);
    g.mk(plan.eradicate ? "Yes — raze it 灭门" : "Commit 出征", plan.dispatch ? "send the host" : "to battle", () => launchSectCampaign(key, opts), { full: true, primary: true });
    g.mk("Back", "reconsider", () => openSectCampaign(key, opts, back), { full: true });
    sheetBack(() => openSectCampaign(key, opts, back));
  });
}
function launchSectCampaign(key, opts) {
  const c = state.c;
  if (opts.dispatch) {
    closeOverlay();
    logMessages(E.dispatchImperialBanners(c, state.rng, key, { eradicate: opts.eradicate }));
    endActivityYear();
    return;
  }
  if (!ageAllows("boss")) return;
  const pre = E.sectCampaignPlan(c, key, opts);
  if (!pre.ok) { logMessages([pre.reason]); return; }
  if (!useAction("act")) return;
  const begun = E.beginSectCampaign(c, key, opts);
  if (!begun.ok) { logMessages(begun.messages); return; }
  closeOverlay();
  logMessages(begun.messages);
  const plan = begun.plan, name = D.SECT_BY_KEY[key][1].split(" (")[0];
  const foes = plan.guardians.map(n => C.makeEnemyFromNpc(c, n, state.rng, { boss: true, reward: (c.realm + 1) * 10 }));
  if (!foes.length) foes.push(C.makeBoss(c, state.rng, { name: `${name} Gate Warden`, factorMult: 1 }));
  startBattle(foes[0], { enemies: foes, title: `征伐 · ${name}`, map: "battlefield" }, o => {
    const cc = state.c;
    const lines = E.concludeSectCampaign(cc, state.rng, o === "win" ? "win" : o === "flee" ? "flee" : "lose");
    if (cc.alive || o === "win") logMessages(lines);
    endActivityYear();
  });
}
/* ----------------------- alchemy furnace minigame ------------------------ */
// Keep the heat needle inside the drifting target band over several phases to
// build pill quality; stray too far and instability risks an explosion.
function brewZone(c) { return Math.round(Math.min(58, 18 + c.soul / 8 + c.comprehension / 14 + c.alchemySkill * 0.4 + E.abodeAlchemyBonus(c) * 90 + E.alchemyAssistBonus(c) * 60)); }
function startBrew(recipe) {
  const c = state.c; if (c.herbs < recipe[2]) return;
  if (!useAction()) return;
  closeOverlay();
  c.herbs -= recipe[2];
  const rng = state.rng;
  state.brew = { recipe, heat: 50, target: rng.randint(38, 62), zone: brewZone(c), rounds: 4, round: 1, quality: 0, instability: 0, msg: "Stoke the furnace and keep the flame within the jade band." };
  renderBrew();
}
function renderBrew() {
  const B = state.brew;
  openOverlay("Pill Furnace 丹炉", body => {
    const dist = Math.abs(B.heat - B.target);
    const ruptured = B.instability >= 5;
    const heatZone = (B.instability >= 4 || dist > B.zone * 1.5) ? "brew-danger"
      : dist <= B.zone / 2 ? "brew-jade"
      : B.heat < B.target ? "brew-cool"
      : "brew-hot";
    const zoneLabel = {
      "brew-cool":   "Flame Low",
      "brew-jade":   "Jade Harmony",
      "brew-hot":    "Running Hot",
      "brew-danger": ruptured ? "Furnace Erupted" : "Volatile Surge",
    }[heatZone];
    const curGain = dist <= B.zone / 2 ? 2 : dist <= B.zone ? 1 : 0;
    const rem = B.done ? 0 : Math.max(0, B.rounds - B.round + 1);
    const projQ = B.done ? B.quality : B.quality + curGain * rem;
    const maxQ = B.rounds * 2;
    const flawlessAt = Math.ceil(maxQ * 0.8);
    const fineAt = Math.ceil(maxQ * 0.5);
    const grade = ruptured ? "Ruined" : projQ >= flawlessAt ? "Flawless" : projQ >= fineAt ? "Fine" : "Crude";
    const gradeCls = ruptured ? "grade-ruined" : `grade-${grade.toLowerCase()}`;

    const phasePips = Array.from({ length: B.rounds }, (_, i) => {
      const n = i + 1;
      const st = (B.done && !ruptured) || n < B.round ? "done" : n === B.round ? "cur" : "todo";
      return `<span class="brew-pip ${st}" title="Phase ${n}">${n}</span>`;
    }).join("");
    const instabPips = Array.from({ length: 5 }, (_, i) =>
      `<i class="brew-warn-pip${i < B.instability ? " lit" : ""}${B.instability >= 3 && i < B.instability ? " crit" : ""}"></i>`
    ).join("");

    const zoneLeft = clampPct(B.target - B.zone / 2, 100), zoneW = Math.min(100 - zoneLeft, (B.zone / 100) * 100);
    const cauldron = el("div", `brew-cauldron ${heatZone}`);
    cauldron.innerHTML = `<div class="brew-top">
        <div class="brew-recipe">
          <div class="brew-pill-ico">${itemIconHtml("pill", B.recipe[0], B.recipe[1])}</div>
          <div>
            <div class="brew-rname">${escapeHtml(B.recipe[1])}</div>
            <div class="brew-zstate">${escapeHtml(zoneLabel)} · Phase ${Math.min(B.round, B.rounds)}/${B.rounds}</div>
          </div>
        </div>
        <span class="brew-grade ${gradeCls}">${B.done ? "" : "Est. "}${escapeHtml(grade)}</span>
      </div>
      <div class="brew-stage">
        <div class="brew-flame-aura" aria-hidden="true"></div>
        <svg class="brew-vessel" viewBox="0 0 120 76" aria-hidden="true">
          <ellipse cx="60" cy="64" rx="34" ry="8" class="bv-glow"/>
          <path d="M40 62 35 72M80 62 85 72M60 63v10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
          <path d="M30 30c-7 0-11 4-11 9s4 8 10 8M90 30c7 0 11 4 11 9s-4 8-10 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M32 26h56c2 22-8 38-28 38S30 48 32 26Z" class="bv-body"/>
          <rect x="28" y="21" width="64" height="6" rx="2" class="bv-rim"/>
          <path d="M42 21c2-7 9-11 18-11s16 4 18 11" class="bv-lid"/>
          <circle cx="60" cy="8" r="3" class="bv-knob"/>
          <path d="M43 40h34M46 47h28" stroke="currentColor" stroke-width="1.2" opacity=".45"/>
          <path d="M51 67c1-6 5-9 9-14 4 5 8 8 9 14-3 3-15 3-18 0Z" class="bv-flame"/>
        </svg>
      </div>
      <div class="brew-pips-row">
        <div class="brew-phases"><span class="bp-lbl">Phases</span><div class="bp-list">${phasePips}</div></div>
        <div class="brew-instab"><span class="bp-lbl">Instability</span><div class="bp-warns" aria-label="Instability ${B.instability} of 5">${instabPips}</div></div>
      </div>
      <div class="brew">
        <div class="brew-gauge"><div class="brew-band" style="left:${zoneLeft}%;width:${zoneW}%"></div><div class="brew-needle" style="left:${clampPct(B.heat, 100)}%"></div></div>
        <div class="brew-stats"><span>🔥 Heat ${Math.round(B.heat)}</span><span>✦ Quality ${B.quality}/${B.rounds * 2}</span><span>⚠ Instability ${B.instability}/5</span></div>
      </div>`;
    body.appendChild(cauldron);
    body.appendChild(el("div", "line " + (B.msg.startsWith("✦") ? "epic" : B.msg.startsWith("⚠") || B.msg.startsWith("💥") ? "bad" : "sub"), escapeHtml(B.msg)));
    if (B.done) {
      const cont = el("button", "mbtn full primary");
      cont.innerHTML = B.ancientFormulaKey
        ? "Condense Ancient Elixir 丹成出炉<small>finalize refinement with your furnace mastery bonus</small>"
        : "Withdraw the Pill<small>see the result</small>";
      cont.onclick = applyBrew; body.appendChild(cont);
    } else {
      const grid = el("div", "menu-grid");
      const mk = (l, s, d) => { const b = el("button", "mbtn"); b.innerHTML = `${l}<small>${s}</small>`; b.onclick = () => brewAct(d); grid.appendChild(b); };
      mk("Lower Flame", "−heat", -14); mk("Hold Steady", "±0", 0); mk("Raise Flame", "+heat", 14);
      const stoke = el("button", "mbtn full"); stoke.innerHTML = "Bellows Surge<small>+big heat</small>"; stoke.onclick = () => brewAct(26); grid.appendChild(stoke);
      body.appendChild(grid);
      if (B.ancientFormulaKey) {
        const qr = el("button", "mbtn full");
        qr.innerHTML = "Quick Refine<small>resolve ancient formula at baseline cauldron odds</small>";
        qr.onclick = () => {
          if (!state.brew || state.brew !== B) return;
          const fk = B.ancientFormulaKey; state.brew = null; closeOverlay();
          const res = E.refineAncientPill(state.c, fk, state.rng);
          logMessages(res); toast(res); renderProfile(); save(); openAlchemy();
        };
        body.appendChild(qr);
        if (B.round === 1) sheetBack(() => { state.brew = null; openAlchemy(); });
      }
    }
  }, !!(B.ancientFormulaKey && B.round === 1));
}
function brewAct(delta) {
  const B = state.brew, rng = state.rng;
  B.heat = Math.max(0, Math.min(100, B.heat + delta + rng.uniform(-3, 3)));
  const dist = Math.abs(B.heat - B.target);
  if (dist <= B.zone / 2) { B.quality += 2; B.msg = "✦ Perfect balance — the pill's essence purifies."; }
  else if (dist <= B.zone) { B.quality += 1; B.msg = "The furnace holds steady; the pill takes shape."; }
  else { const inc = dist > B.zone * 2 ? 2 : 1; B.instability += inc; B.msg = "⚠ The flame lurches wildly — instability rises!"; }
  if (B.instability >= 5 || B.round >= B.rounds) B.done = true;
  else { B.round++; B.target = Math.max(15, Math.min(85, B.target + rng.uniform(-15, 15))); }
  renderBrew();
}
function startAncientBrew(formulaKey) {
  const c = state.c, fm = D.ANCIENT_FORMULA_BY_KEY[formulaKey];
  if (!fm) return;
  const rng = state.rng;
  state.brew = {
    recipe: ["breakthrough", `${fm.name} (${fm.cn})`, fm.herbs, 0.5, fm.blurb],
    ancientFormulaKey: formulaKey,
    heat: 50, target: rng.randint(36, 64), zone: Math.max(16, brewZone(c) - 3),
    rounds: 5, round: 1, quality: 0, instability: 0,
    msg: `Channel immortal pill-fire for ${fm.name}. High quality boosts success & Heaven-Patterned (2×) potency!`,
  };
  renderBrew();
}
function applyBrew() {
  const c = state.c, B = state.brew, rng = state.rng;
  if (!B) return;
  if (B.ancientFormulaKey) {
    const fk = B.ancientFormulaKey;
    const maxQ = B.rounds * 2;
    const ruptured = B.instability >= 5;
    const ratio = ruptured ? 0 : B.quality / maxQ;
    const bonusChance = ruptured ? 0 : ratio >= 0.8 ? 0.22 : ratio >= 0.5 ? 0.10 : 0;
    const bonusPattern = ruptured ? 0 : ratio >= 0.8 ? 0.25 : ratio >= 0.5 ? 0.12 : 0;
    state.brew = null; closeOverlay();
    const res = E.refineAncientPill(c, fk, rng, { bonusChance, bonusPattern, forceFail: ruptured });
    logMessages(res); toast(res); renderProfile(); save(); openAlchemy();
    return;
  }
  c.alchemySkill += 1;
  let msgs;
  if (B.instability >= 5) {
    const salv = Math.floor(B.recipe[2] / 3); c.herbs += salv;
    msgs = [`💥 The furnace erupts! The ${B.recipe[1]} is lost. (salvaged ${salv} herbs)`];
  } else {
    const q = B.quality; let grade, mult;
    if (q >= 7) { grade = "Flawless"; mult = 2.2; award("alchemist"); } else if (q >= 4) { grade = "Fine"; mult = 1.4; } else { grade = "Crude"; mult = 0.8; }
    msgs = [`You withdraw a ${grade} ${B.recipe[1]} (quality ${q}/${B.rounds * 2}).`].concat(E.grantPill(c, B.recipe[0], rng, mult));
    // A Flawless pill from a skilled hand can draw the notice of an old pill-sage's
    // legacy — arming the Grandmaster's Cauldron alchemy arc.
    if (grade === "Flawless" && c.realm >= 2 && E.armArc(c, "alchemy", rng, 0.35)) msgs.push("As the flawless pill settles, cool in your palm, you catch the faint scent of a furnace that has not been lit in a thousand years...");
  }
  state.brew = null; closeOverlay(); logMessages(msgs); endActivityYear();
}

/* ===================== INTERACTIVE MINI-GAMES SUITE ===================== */
/* 1. Heavenly Tribulation 3-Wave Counter-Stance Trial (天劫渡劫) */
function startTribulationTrial() {
  const c = state.c;
  state.tribTrial = MG.createTribulationTrial(c, state.rng);
  renderTribulationTrial();
}
function finishTribulationTrial(skipped = false) {
  const c = state.c, T = state.tribTrial;
  if (!T) return;
  state.tribTrial = null;
  const sum = skipped
    ? { rating: "Direct", score: 0, maxScore: 6, foePowerMult: 1, openingShieldPct: 0, bonusInsight: 0, bonusBody: 0, hpPenaltyFrac: 0 }
    : MG.tribulationSummary(T);
  if (!skipped) {
    if (sum.bonusInsight > 0) c.daoInsight = (c.daoInsight || 0) + sum.bonusInsight;
    if (sum.bonusBody > 0) c.constitution = Math.min(160, (c.constitution || 30) + sum.bonusBody);
    logMessages([`⚡ Tribulation Trial (${sum.rating} · ${sum.score}/${sum.maxScore}): Tribulation power ×${sum.foePowerMult.toFixed(2)}${sum.openingShieldPct ? `, +${Math.round(sum.openingShieldPct * 100)}% opening Aegis` : ""}${sum.bonusInsight ? `, +${sum.bonusInsight} Dao Insight` : ""}${sum.bonusBody ? `, +${sum.bonusBody} Constitution` : ""}.`]);
  }
  const trib = C.makeTribulation(c, state.rng);
  trib.power = Math.max(1, Math.round(trib.power * sum.foePowerMult));
  const curFrac = Math.max(0.15, Math.min(1, (c.hp ?? c.maxHp) / Math.max(1, c.maxHp)));
  const startHpFrac = sum.hpPenaltyFrac > 0 ? Math.min(curFrac, Math.max(0.15, curFrac - sum.hpPenaltyFrac)) : undefined;
  startBattle(trib, { title: "Heavenly Tribulation ⚡", startShieldPct: sum.openingShieldPct, startHpFrac }, () => afterBreakthrough());
}
function renderTribulationTrial() {
  const T = state.tribTrial;
  if (!T) return;
  const bolt = T.waves[Math.min(T.waveIdx, T.waves.length - 1)];
  const sum = MG.tribulationSummary(T);
  const pct = Math.round((T.integrity / T.maxIntegrity) * 100);
  openOverlay("Heavenly Tribulation Trial 天劫渡劫", body => {
    const card = el("div", "mg-card mg-trib");
    const boltColor = { azure_sky: "#74d4ff", yang_thunder: "#ffd966", heart_lightning: "#ff6b8b", void_bolt: "#c292ff" }[bolt.key] || "#74d4ff";
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">${T.done ? `Trial Complete · ${escapeHtml(sum.rating)}` : `Wave ${T.waveIdx + 1}/${T.waves.length} · ${escapeHtml(bolt.name)}`}</div>
        <div class="mg-sub">${T.done ? `Score ${T.score}/6 · Tribulation ×${sum.foePowerMult.toFixed(2)}` : `${escapeHtml(bolt.cn)} · Ward Integrity ${T.integrity}/${T.maxIntegrity}`}</div></div>
        <span class="mg-badge">${T.score}/6 ✦</span>
      </div>
      <div class="mg-stage">
        <svg class="mg-svg" viewBox="0 0 220 96" aria-hidden="true">
          <ellipse cx="110" cy="20" rx="76" ry="14" fill="rgba(40,48,78,.85)" stroke="${boltColor}" stroke-width="1.2"/>
          <path d="M110 24 L98 46 L112 48 L96 76" fill="none" stroke="${boltColor}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" class="mg-bolt-arc"/>
          <circle cx="110" cy="80" r="11" fill="rgba(22,30,48,.9)" stroke="#e4c77b" stroke-width="2"/>
          <circle cx="110" cy="80" r="19" fill="none" stroke="#74dcb4" stroke-width="1.4" stroke-dasharray="4 3" opacity="${Math.max(0.25, pct / 100)}"/>
        </svg>
      </div>
      <div class="mg-meter"><div class="mg-meter-fill" style="width:${pct}%"></div></div>
      <p class="mg-telegraph">${escapeHtml(T.done ? T.msg : bolt.telegraph)}</p>`;
    body.appendChild(card);
    if (!T.done) {
      body.appendChild(el("div", "line " + (T.msg.startsWith("✦") ? "epic" : T.msg.startsWith("⚠") ? "bad" : "sub"), escapeHtml(T.msg)));
      const grid = el("div", "menu-grid");
      for (const act of MG.TRIBULATION_ACTIONS) {
        const b = el("button", "mbtn");
        b.innerHTML = `${escapeHtml(act.name)} ${escapeHtml(act.cn)}<small>${escapeHtml(act.hint)}</small>`;
        b.onclick = () => { MG.resolveTribulationWave(T, act.key); renderTribulationTrial(); };
        grid.appendChild(b);
      }
      body.appendChild(grid);
      const skip = el("button", "mbtn full");
      skip.innerHTML = "Face Tribulation Avatar Directly<small>skip sky-bolt trial (standard Tribulation strength)</small>";
      skip.onclick = () => finishTribulationTrial(true);
      body.appendChild(skip);
    } else {
      const go = el("button", "mbtn full primary");
      go.innerHTML = `Confront the Tribulation Avatar ⚡<small>${escapeHtml(sum.rating)} · Foe ×${sum.foePowerMult.toFixed(2)}${sum.openingShieldPct ? ` · +${Math.round(sum.openingShieldPct * 100)}% Aegis` : ""}</small>`;
      go.onclick = () => finishTribulationTrial(false);
      body.appendChild(go);
    }
  }, false);
}

/* 2. Artifact Forging & Refinement Anvil (炼器锤炼) */
function startForgeMini(opts) {
  const c = state.c;
  state.forgeMini = { trial: MG.createForgeTrial(c, state.rng, { mode: opts.mode, label: opts.label }), onFinish: opts.onFinish, onCancel: opts.onCancel };
  renderForgeMini();
}
function renderForgeMini() {
  const F = state.forgeMini;
  if (!F) return;
  const T = F.trial;
  const sum = MG.forgeSummary(T);
  const zoneLeft = clampPct(T.target - T.zone / 2, 100);
  const zoneW = Math.min(100 - zoneLeft, T.zone);
  openOverlay(T.mode === "refine" ? "Refining Anvil 祭炼器炉" : "Artifact Forging Anvil 炼器锤炼", body => {
    const card = el("div", "mg-card mg-forge");
    const pips = Array.from({ length: T.maxStrikes }, (_, i) => {
      const st = T.strikes[i];
      const cls = st ? `mg-pip-${st.grade}` : (i === T.strikes.length && T.phase === "strike" ? "cur" : "todo");
      return `<span class="brew-pip ${cls}">${st ? (st.grade === "perfect" ? "✦" : st.grade === "good" ? "●" : "×") : i + 1}</span>`;
    }).join("");
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">${escapeHtml(T.label)}</div>
        <div class="mg-sub">${T.done ? `${escapeHtml(sum.grade)} · Quality ${T.quality}/${sum.maxQuality}` : T.phase === "quench" ? "Final Phase · Quench the Treasure" : `Strike ${T.strikes.length + 1}/${T.maxStrikes} · Sweet Spot ${T.zone}%`}</div></div>
        <span class="mg-badge">${escapeHtml(sum.grade)}</span>
      </div>
      <div class="mg-stage">
        <svg class="mg-svg" viewBox="0 0 220 82" aria-hidden="true">
          <ellipse cx="110" cy="68" rx="64" ry="8" fill="rgba(242,140,66,.22)"/>
          <path d="M58 46 H162 L148 64 H72 Z" fill="#2c3347" stroke="#d8b26e" stroke-width="1.6"/>
          <rect x="86" y="34" width="48" height="11" rx="3" fill="#ff9d52" stroke="#ffe1a8" stroke-width="1.4"/>
          <path d="M130 14 L158 24 L151 34 L123 24 Z" fill="#9da9c4" stroke="#eef2fb" stroke-width="1.2"/>
          <line x1="94" y1="26" x2="128" y2="21" stroke="#c8925a" stroke-width="3.5" stroke-linecap="round"/>
        </svg>
      </div>
      <div class="mg-pips-row"><span>Hammer Strikes</span><div class="bp-list">${pips}</div></div>
      <div class="brew-gauge mg-anvil-gauge"><div class="brew-band" style="left:${zoneLeft}%;width:${zoneW}%"></div><div class="brew-needle mg-spark-needle" id="mg-forge-needle" style="left:${clampPct(T.cursor, 100)}%"></div></div>`;
    body.appendChild(card);
    body.appendChild(el("div", "line " + (T.msg.startsWith("✦") ? "epic" : T.msg.startsWith("⚠") ? "bad" : "sub"), escapeHtml(T.msg)));
    if (T.phase === "strike") {
      const hitBtn = el("button", "mbtn full primary");
      hitBtn.innerHTML = `🔨 Strike the Anvil 落锤 (${T.strikes.length + 1}/${T.maxStrikes})<small>tap when the ember enters the glowing band</small>`;
      hitBtn.onclick = () => {
        if (state.mgCleanup) { state.mgCleanup(); state.mgCleanup = null; }
        MG.strikeForgeAnvil(T, T.cursor, state.rng);
        renderForgeMini();
      };
      body.appendChild(hitBtn);
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Resolve<small>resolve immediately at standard baseline odds</small>";
      quick.onclick = () => { if (!state.forgeMini || state.forgeMini !== F) return; const fn = F.onFinish; state.forgeMini = null; closeOverlay(); fn({ bonusElev: 0, bonusRefine: 0, refineChanceBonus: 0, bloodCost: 0 }); };
      body.appendChild(quick);
      // Smooth oscillating cursor via rAF (auto-cleaned on close/re-render)
      if (typeof requestAnimationFrame === "function") {
        let rafId = 0, lastTs = 0;
        const step = ts => {
          if (!state.forgeMini || state.forgeMini.trial !== T || T.phase !== "strike") return;
          const dt = lastTs ? Math.min(48, ts - lastTs) : 16;
          lastTs = ts;
          T.cursor += T.dir * T.speed * (dt / 16);
          if (T.cursor >= 96) { T.cursor = 96; T.dir = -1; }
          if (T.cursor <= 4) { T.cursor = 4; T.dir = 1; }
          const nd = document.getElementById("mg-forge-needle");
          if (nd) nd.style.left = `${clampPct(T.cursor, 100)}%`;
          rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
        state.mgCleanup = () => { if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId); };
      }
    } else if (T.phase === "quench") {
      const g = el("div", "menu-grid");
      for (const q of MG.FORGE_QUENCHES) {
        const b = el("button", "mbtn full");
        b.innerHTML = `${escapeHtml(q.name)} (${escapeHtml(q.cn)})<small>${escapeHtml(q.desc)}</small>`;
        b.onclick = () => { MG.quenchForge(T, q.key); renderForgeMini(); };
        g.appendChild(b);
      }
      body.appendChild(g);
    } else {
      const doneBtn = el("button", "mbtn full primary");
      doneBtn.innerHTML = T.mode === "refine"
        ? `Complete Refinement 祭炼完成<small>${escapeHtml(sum.grade)} · +${Math.round(sum.refineChanceBonus * 100)}% success bonus</small>`
        : `Claim Forged Treasure 启炉收宝<small>${escapeHtml(sum.grade)} · +${Math.round(sum.bonusElev * 100)}% grade elevation${sum.bonusRefine ? " · +1 refinement!" : ""}</small>`;
      doneBtn.onclick = () => { if (!state.forgeMini || state.forgeMini !== F) return; const fn = F.onFinish; state.forgeMini = null; closeOverlay(); fn(sum); };
      body.appendChild(doneBtn);
    }
    if (F.onCancel && T.strikes.length === 0) sheetBack(() => { const fn = F.onCancel; state.forgeMini = null; fn(); });
  }, T.strikes.length === 0);
}

/* 3. Talisman Brushwork Trace (画符勾勒) */
function startTalismanMini(key, immortal = false) {
  const c = state.c;
  if (!immortal && deedsLeft("act") <= 0) {
    toast(["You have no Pursuit deeds left this year — Age Up to refresh them."]);
    return;
  }
  const spec = immortal ? D.IMMORTAL_TALISMAN_BY_KEY[key] : D.TALISMANS[key];
  if (!spec) return;
  state.talMini = { key, immortal, trial: MG.createTalismanTrial(c, spec, state.rng, immortal) };
  renderTalismanMini();
}
function finishTalismanMini(opts = {}) {
  const M = state.talMini, c = state.c;
  if (!M) return;
  state.talMini = null;
  closeOverlay();
  if (M.immortal) {
    const res = E.engraveImmortalTalisman(c, M.key, state.rng, opts);
    logMessages(res); toast(res); renderProfile(); save(); openTalismans("Talismans");
  } else {
    runTimed(() => E.inscribeTalisman(c, M.key, state.rng, opts), "act", { stay: () => openTalismans("Talismans") });
  }
}
function renderTalismanMini() {
  const M = state.talMini;
  if (!M) return;
  const T = M.trial;
  const sum = MG.talismanSummary(T);
  openOverlay(M.immortal ? "Immortal Scroll Brushwork 神符勾勒" : "Talisman Brushwork 画符勾勒", body => {
    const card = el("div", "mg-card mg-talisman");
    const coords = idx => [(idx % 3) * 60 + 30, Math.floor(idx / 3) * 60 + 30];
    const guidePts = T.pattern.map(i => coords(i).join(",")).join(" ");
    const tracedPts = T.traced.map(i => coords(i).join(",")).join(" ");
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">${escapeHtml(T.specName)}</div>
        <div class="mg-sub">Stroke ${T.step}/${T.pattern.length} · Smudges ${T.smudges}/${T.maxSmudges}</div></div>
        <span class="mg-badge">${T.done ? escapeHtml(sum.rating) : "朱砂符"}</span>
      </div>`;
    const board = el("div", "mg-tal-board");
    board.innerHTML = `<svg class="mg-tal-svg" viewBox="0 0 180 180" aria-hidden="true">
        <polyline points="${guidePts}" fill="none" stroke="rgba(235,190,104,.28)" stroke-width="4" stroke-dasharray="5 4" stroke-linecap="round" stroke-linejoin="round"/>
        ${T.traced.length > 1 ? `<polyline points="${tracedPts}" fill="none" stroke="#ff5e4d" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      </svg>`;
    const grid = el("div", "mg-tal-grid");
    for (let i = 0; i < 9; i++) {
      const seqPos = T.pattern.indexOf(i);
      const isDone = T.traced.includes(i);
      const isNext = !T.done && T.pattern[T.step] === i;
      const cell = el("button", "mg-tal-cell" + (isDone ? " traced" : isNext ? " next" : seqPos >= 0 ? " guide" : ""));
      cell.type = "button";
      cell.textContent = isDone ? "✦" : seqPos >= 0 ? String(seqPos + 1) : "·";
      cell.disabled = T.done || isDone;
      cell.onclick = () => { MG.tapTalismanNode(T, i); renderTalismanMini(); };
      grid.appendChild(cell);
    }
    board.appendChild(grid);
    card.appendChild(board);
    body.appendChild(card);
    body.appendChild(el("div", "line " + (T.msg.startsWith("✦") ? "epic" : T.msg.startsWith("⚠") ? "bad" : "sub"), escapeHtml(T.msg)));
    if (T.done) {
      const fin = el("button", "mbtn full primary");
      fin.innerHTML = `Seal the Talisman 落印成符<small>${escapeHtml(sum.rating)}${sum.bonusChance > 0 ? ` · +${Math.round(sum.bonusChance * 100)}% success` : ""}${sum.bonusYield ? " · +1 bonus talisman!" : ""}</small>`;
      fin.onclick = () => finishTalismanMini({ bonusChance: sum.bonusChance, bonusYield: sum.bonusYield, bonusSkill: sum.bonusSkill });
      body.appendChild(fin);
    } else {
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Inscribe<small>resolve immediately at standard odds</small>";
      quick.onclick = () => finishTalismanMini({});
      body.appendChild(quick);
      if (T.step === 0 && T.smudges === 0) sheetBack(() => { state.talMini = null; openTalismans("Talismans"); });
    }
  }, T.step === 0 && T.smudges === 0);
}

/* 4. Five-Elements Formation Circuit (布阵连脉) */
function startArrayMini(mode, arrKey = null) {
  const c = state.c;
  if (mode === "train" && deedsLeft("act") <= 0) {
    toast(["You have no Pursuit deeds left this year — Age Up to refresh them."]);
    return;
  }
  state.arrMini = { mode, arrKey, trial: MG.createArrayTrial(c, mode, state.rng) };
  renderArrayMini();
}
function finishArrayMini(opts = {}) {
  const M = state.arrMini, c = state.c;
  if (!M) return;
  state.arrMini = null;
  closeOverlay();
  if (M.mode === "train") {
    runTimed(() => E.trainArray(c, state.rng, opts), "act", { stay: () => openTalismans("Arrays") });
  } else {
    const res = E.craftBattleArray(c, M.arrKey, opts);
    logMessages(res); toast(res); renderProfile(); save(); openTalismans("Arrays");
  }
}
function renderArrayMini() {
  const M = state.arrMini;
  if (!M) return;
  const T = M.trial;
  const sum = MG.arraySummary(T);
  const elMeta = Object.fromEntries(MG.FIVE_ELEMENTS_CYCLE.map(e => [e.key, e]));
  openOverlay(M.mode === "craft" ? "Formation Array Weaving 织阵立旗" : "Five-Elements Formation Study 参悟五行阵", body => {
    const card = el("div", "mg-card mg-bagua");
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">Five-Elements Cycle 五行相生</div>
        <div class="mg-sub">Align clockwise: 木 → 火 → 土 → 金 → 水 · Swaps left: ${T.movesLeft}</div></div>
        <span class="mg-badge">${T.solved ? "✦ LOCKED" : `${T.movesLeft} left`}</span>
      </div>`;
    const ring = el("div", "mg-bagua-ring");
    // Pentagram positions on 200x200 box
    const pts = Array.from({ length: 5 }, (_, i) => {
      const ang = (-90 + i * 72) * Math.PI / 180;
      return [100 + Math.cos(ang) * 72, 100 + Math.sin(ang) * 72];
    });
    const poly = pts.map(p => p.map(n => n.toFixed(1)).join(",")).join(" ");
    ring.innerHTML = `<svg class="mg-bagua-svg" viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="72" fill="none" stroke="rgba(218,184,116,.28)" stroke-width="1.5" stroke-dasharray="4 3"/>
        <polygon points="${poly}" fill="none" stroke="${T.solved ? "#74dcb4" : "rgba(218,184,116,.45)"}" stroke-width="2"/>
        <text x="100" y="106" text-anchor="middle" fill="rgba(235,210,152,.7)" font-size="22">☯</text>
      </svg>`;
    T.nodes.forEach((k, idx) => {
      const info = elMeta[k];
      const [px, py] = pts[idx];
      const btn = el("button", "mg-bagua-node" + (T.selected === idx ? " sel" : "") + (T.solved ? " locked" : ""));
      btn.type = "button";
      btn.style.left = `${(px / 200) * 100}%`;
      btn.style.top = `${(py / 200) * 100}%`;
      btn.style.borderColor = info.color;
      btn.innerHTML = `<span style="color:${info.color}">${info.cn}</span><small>${info.key}</small>`;
      btn.disabled = T.done;
      btn.onclick = () => {
        if (T.selected === null) { T.selected = idx; renderArrayMini(); }
        else if (T.selected === idx) { T.selected = null; renderArrayMini(); }
        else { MG.swapArrayNodes(T, T.selected, idx); renderArrayMini(); }
      };
      ring.appendChild(btn);
    });
    card.appendChild(ring);
    body.appendChild(card);
    body.appendChild(el("div", "line " + (T.solved ? "epic" : "sub"), escapeHtml(T.msg)));
    if (T.done) {
      const fin = el("button", "mbtn full primary");
      fin.innerHTML = M.mode === "train"
        ? `Complete Study 参悟完毕<small>${escapeHtml(sum.rating)}${sum.bonusSkill ? ` · +${sum.bonusSkill} bonus Array Mastery` : ""}</small>`
        : `Inscribe Battle Array 成阵落旗<small>${escapeHtml(sum.rating)}${sum.discount ? " · 25% material refund" : ""}${sum.bonusYield ? " · +1 extra array flag!" : ""}</small>`;
      fin.onclick = () => finishArrayMini(M.mode === "train" ? { bonusSkill: sum.bonusSkill } : { discount: sum.discount, bonusYield: sum.bonusYield });
      body.appendChild(fin);
    } else {
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Resolve<small>complete immediately at standard cost &amp; yield</small>";
      quick.onclick = () => finishArrayMini({});
      body.appendChild(quick);
      if (T.movesLeft === T.maxMoves) sheetBack(() => { state.arrMini = null; openTalismans("Arrays"); });
    }
  }, T.movesLeft === T.maxMoves);
}

/* 5. Celestial Star-Chart Astrolabe (观星定盘) */
function startStarChartMini() {
  const c = state.c;
  if (c.lastDivinationAge === c.age) return;
  const hasAcademy = W.currentLoc(c)?.landmark?.key === "dao_academy";
  state.starMini = MG.createStarChartTrial(c, state.rng, { hasAcademy });
  renderStarChartMini();
}
function finishStarChartMini(chosenOmen = null, opts = {}) {
  const c = state.c;
  state.starMini = null;
  closeOverlay();
  const res = E.divineStarChart(c, state.rng, chosenOmen, opts);
  logMessages(res); toast(res); renderProfile(); save(); openAnnals("Heavens & Era");
}
function renderStarChartMini() {
  const T = state.starMini;
  if (!T) return;
  const sum = MG.starChartSummary(T);
  const ringRadii = [74, 52, 30];
  const ringNames = ["Outer Heaven 天盘", "Middle Earth 地盘 (linked)", "Inner Mortal 人盘"];
  openOverlay("Celestial Astrolabe 观星定盘", body => {
    const card = el("div", "mg-card mg-astrolabe");
    const starDot = (rIdx) => {
      const rad = ringRadii[rIdx];
      const ang = (-90 + T.rings[rIdx] * 60) * Math.PI / 180;
      const x = 100 + Math.cos(ang) * rad, y = 100 + Math.sin(ang) * rad;
      const aligned = T.rings[rIdx] === 0;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${aligned ? "#74dcb4" : "#f6cc70"}" stroke="#101522" stroke-width="1.5"/>`;
    };
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">Star-Chart Astrolabe 星象命盘</div>
        <div class="mg-sub">Align all 3 stars on the North Meridian (↑) · Turns left: ${T.movesLeft}</div></div>
        <span class="mg-badge">${T.aligned ? "✦ ALIGNED" : `${T.rings.filter(r => r === 0).length}/3`}</span>
      </div>
      <div class="mg-stage">
        <svg class="mg-svg mg-astro-svg" viewBox="0 0 200 200" aria-hidden="true">
          <line x1="100" y1="8" x2="100" y2="100" stroke="${T.aligned ? "#74dcb4" : "rgba(246,204,112,.55)"}" stroke-width="2" stroke-dasharray="3 3"/>
          <polygon points="100,4 95,14 105,14" fill="#f6cc70"/>
          <circle cx="100" cy="100" r="74" fill="none" stroke="rgba(164,192,255,.36)" stroke-width="2"/>
          <circle cx="100" cy="100" r="52" fill="none" stroke="rgba(242,196,112,.4)" stroke-width="2"/>
          <circle cx="100" cy="100" r="30" fill="none" stroke="rgba(116,220,180,.42)" stroke-width="2"/>
          ${starDot(0)}${starDot(1)}${starDot(2)}
        </svg>
      </div>`;
    body.appendChild(card);
    body.appendChild(el("div", "line " + (T.aligned ? "epic" : "sub"), escapeHtml(T.msg)));
    if (!T.done) {
      for (let i = 0; i < 3; i++) {
        const row = el("div", "mg-astro-ctrl");
        row.innerHTML = `<span>${ringNames[i]}${T.rings[i] === 0 ? " ✦" : ""}</span>`;
        const bL = el("button", "pill-btn", "⟲ −60°");
        const bR = el("button", "pill-btn", "⟳ +60°");
        bL.onclick = () => { MG.rotateStarRing(T, i, -1); renderStarChartMini(); };
        bR.onclick = () => { MG.rotateStarRing(T, i, 1); renderStarChartMini(); };
        row.appendChild(bL); row.appendChild(bR);
        body.appendChild(row);
      }
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Divine<small>draw a random Omen Seal immediately</small>";
      quick.onclick = () => finishStarChartMini(null, {});
      body.appendChild(quick);
      if (T.movesLeft === T.maxMoves) sheetBack(() => { state.starMini = null; openAnnals("Heavens & Era"); });
    } else if (sum.canPickOmen) {
      body.appendChild(el("div", "section-h", "Choose Your Celestial Omen Seal 择取天兆"));
      for (const om of D.OMEN_SEALS) {
        const b = el("button", "mbtn full primary");
        b.innerHTML = `✦ ${escapeHtml(om.name)} (${escapeHtml(om.cn)})<small>${escapeHtml(om.blurb)} · +${sum.bonusInsight} Dao Insight</small>`;
        b.onclick = () => finishStarChartMini(om.key, { bonusClarity: sum.bonusClarity, bonusInsight: sum.bonusInsight });
        body.appendChild(b);
      }
    } else {
      const fin = el("button", "mbtn full primary");
      fin.innerHTML = `Seal the Reading 落盘观星<small>draw Omen Seal · +${sum.bonusInsight} Dao Insight</small>`;
      fin.onclick = () => finishStarChartMini(null, { bonusClarity: sum.bonusClarity, bonusInsight: sum.bonusInsight });
      body.appendChild(fin);
    }
  }, T.movesLeft === T.maxMoves);
}

/* 6. Mystery Relic Spirit-Sense Probe (神识鉴宝) */
function startAppraisalMini(relicKey) {
  const c = state.c;
  const rel = D.MYSTERY_RELIC_BY_KEY[relicKey];
  if (!rel || c.spiritStones < rel.cost) return;
  state.appMini = MG.createAppraisalTrial(c, relicKey, state.rng);
  renderAppraisalMini();
}
function finishAppraisalMini(bonusScore = 0) {
  const T = state.appMini, c = state.c;
  if (!T) return;
  const relicKey = T.relicKey;
  state.appMini = null;
  closeOverlay();
  marketDo(() => E.appraiseMysteryRelic(c, relicKey, state.rng, { bonusScore }), () => openMarket("Trade & Relics"));
}
function renderAppraisalMini() {
  const T = state.appMini;
  if (!T) return;
  const sum = MG.appraisalSummary(T);
  openOverlay("Spirit-Sense Relic Appraisal 神识鉴宝", body => {
    const card = el("div", "mg-card mg-relic");
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">${escapeHtml(T.relicName)} (${escapeHtml(T.relicCn)})</div>
        <div class="mg-sub">Probe the stone crust for the Spirit-Core · Probes left: ${T.probesLeft}/${T.maxProbes}</div></div>
        <span class="mg-badge">${T.done ? escapeHtml(sum.rating) : `${T.probesLeft} pulse${T.probesLeft === 1 ? "" : "s"}`}</span>
      </div>`;
    const grid = el("div", "mg-relic-grid");
    for (let i = 0; i < 9; i++) {
      const p = T.probed[i];
      const revealCore = T.done && i === T.coreIdx;
      const cls = p ? `probed heat-${p.heat}` : revealCore ? "probed heat-core" : "";
      const cell = el("button", `mg-relic-cell ${cls}`);
      cell.type = "button";
      cell.innerHTML = p
        ? (p.heat === "core" ? "★<small>Core!</small>" : p.heat === "blazing" ? "🔥<small>Blazing</small>" : p.heat === "warm" ? "✦<small>Warm</small>" : "❄️<small>Cold</small>")
        : revealCore ? "★<small>Core</small>" : "?<small>Probe</small>";
      cell.disabled = T.done || !!p;
      cell.onclick = () => { MG.probeRelicCell(T, i); renderAppraisalMini(); };
      grid.appendChild(cell);
    }
    card.appendChild(grid);
    body.appendChild(card);
    body.appendChild(el("div", "line " + (T.found ? "epic" : "sub"), escapeHtml(T.msg)));
    if (T.done) {
      const cut = el("button", "mbtn full primary");
      cut.innerHTML = `Crack Open the Relic 切石启宝<small>${escapeHtml(sum.rating)}${sum.bonusScore ? ` · +${sum.bonusScore} appraisal score!` : ""}</small>`;
      cut.onclick = () => finishAppraisalMini(sum.bonusScore);
      body.appendChild(cut);
    } else {
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Cut<small>crack open immediately without probing</small>";
      quick.onclick = () => finishAppraisalMini(0);
      body.appendChild(quick);
      if (T.probesLeft === T.maxProbes) sheetBack(() => { state.appMini = null; openMarket("Trade & Relics"); });
    }
  }, T.probesLeft === T.maxProbes);
}

/* 7. Heavenly Flame Subjugation (炼化异火) */
function startFlameMini(flameKey) {
  const c = state.c;
  state.flameMini = MG.createFlameTrial(c, flameKey, state.rng);
  renderFlameMini();
}
function finishFlameMini(bonusChance = 0) {
  const T = state.flameMini, c = state.c;
  if (!T) return;
  const fk = T.flameKey;
  state.flameMini = null;
  closeOverlay();
  const res = E.tameFlame(c, fk, state.rng, { bonusChance });
  logMessages(res); toast(res); renderProfile(); save(); openAlchemy();
}
function renderFlameMini() {
  const T = state.flameMini;
  if (!T) return;
  const sum = MG.flameSummary(T);
  openOverlay("Heavenly Flame Subjugation 炼化异火", body => {
    const card = el("div", "mg-card mg-flame");
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">🔥 ${escapeHtml(T.flameName)} (${escapeHtml(T.flameCn)})</div>
        <div class="mg-sub">${T.done ? escapeHtml(sum.rating) : `Round ${T.round}/${T.maxRounds} · Intent: ${escapeHtml(T.intent.name)} (${escapeHtml(T.intent.cn)})`}</div></div>
        <span class="mg-badge">${T.control}% Will</span>
      </div>
      <div class="mg-flame-bars">
        <div class="mg-bar-lbl"><span>Soul Control 神识压制</span><span>${T.control}%</span></div>
        <div class="mg-meter"><div class="mg-meter-fill" style="width:${T.control}%"></div></div>
        <div class="mg-bar-lbl"><span>Flame Wildness 狂暴度</span><span>${T.wildness}%</span></div>
        <div class="mg-meter"><div class="mg-meter-fill mg-meter-red" style="width:${T.wildness}%"></div></div>
      </div>
      <p class="mg-telegraph">${escapeHtml(T.done ? T.msg : T.intent.hint)}</p>`;
    body.appendChild(card);
    if (!T.done) {
      const g = el("div", "menu-grid");
      for (const act of MG.FLAME_ACTIONS) {
        const b = el("button", "mbtn full");
        b.innerHTML = `${escapeHtml(act.name)} (${escapeHtml(act.cn)})<small>${escapeHtml(act.desc)}</small>`;
        b.onclick = () => { MG.actFlameTrial(T, act.key, state.rng); renderFlameMini(); };
        g.appendChild(b);
      }
      body.appendChild(g);
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Subdue<small>attempt direct subjugation at baseline odds</small>";
      quick.onclick = () => finishFlameMini(0);
      body.appendChild(quick);
      if (T.round === 1) sheetBack(() => { state.flameMini = null; openAlchemy(); });
    } else {
      const fin = el("button", "mbtn full primary");
      fin.innerHTML = `Bind the Heavenly Flame 收火归丹<small>${escapeHtml(sum.rating)} · ${sum.bonusChance >= 0 ? "+" : ""}${Math.round(sum.bonusChance * 100)}% subjugation chance</small>`;
      fin.onclick = () => finishFlameMini(sum.bonusChance);
      body.appendChild(fin);
    }
  }, T.round === 1);
}

/* 9. Nobility & the Imperial Court (爵位朝堂) — peerage, fief levies, decrees, Dragon Throne */
function sittingSovereignLabel(sovereign) {
  if (!sovereign) return "Dragon Throne vacant";
  const badge = sovereign.isPlayer ? " (You — On the Dragon Throne)"
    : sovereign.kin ? ` (${sovereign.kin})` : "";
  return sovereign.person.name + badge;
}

/* A deed-costing action that only spends the deed when the engine accepts it;
 * the sheet stays open (re-rendered by `stay`) with the outcome as a toast. */
function deedResult(cat, fn, stay) {
  if (!state.c?.alive) return;
  if (!state.deeds) state.deeds = defaultDeeds();
  if (deedsLeft(cat) <= 0) { toast(`No ${DEED_LABEL[cat]} deeds left this year — Age Up refreshes them.`); return; }
  const r = preserveAge(fn);
  if (r?.ok) state.deeds[cat] = deedsLeft(cat) - 1;
  logMessages(r); renderProfile(); save();
  if (!state.c.alive) { closeOverlay(); checkDeath(); return; }
  stay(); toast(r);
}
// Imperial Court → Pavilion (供奉殿): Commissions, Dragon-Vein Pool, Academy & Armory.
function renderImperialPavilion(body, c, nob, deedAct, act) {
  const capital = E.getImperialCapital(c);
  const site = E.imperialCultivationSite(c);
  body.appendChild(infoRows([
    ["Standing", nob.rank >= 1 ? `${E.nobilityRankName(c)} · peer of the realm` : nob.imperialBlood ? "Imperial Blood · scion of the dynasty" : nob.courtService ? "Imperial Retainer 朝廷供奉" : "Outsider — enter Imperial Service to serve"],
    ["Court Favour", `${nob.courtFavor} favour · ${nob.mandate}/100 mandate`],
    ["Cultivation Site", site === "capital" ? `${capital?.name || "Imperial Capital"} · Dragon-Vein Pool` : site === "citadel" ? "Immortal Dynasty Citadel · ancestral dragon vein" : `away — travel to ${capital?.name || "the Imperial Capital"}`],
  ]));
  deedMeter(body, ["cult", "act"]);
  body.appendChild(el("div", "section-h", "Imperial Commissions 朝廷差事"));
  for (const m of D.IMPERIAL_COMMISSIONS) {
    const st = E.imperialCommissionStatus(c, m.key);
    const r = el("div", "listrow" + (st.ok ? "" : " disabled"));
    r.innerHTML = `<div class="lr-ava tint-gold">${icon("scroll", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(m.name)} (${escapeHtml(m.cn)})</div><div class="lr-sub">${st.ok ? `${deedTag("act")} · +${m.favor}+ favour, +${m.mandate} mandate, +${m.stones}+ 💎 — ${escapeHtml(m.blurb)}` : `🔒 ${escapeHtml(st.reason)}`}</div></div>`;
    if (st.ok) { r.tabIndex = 0; r.setAttribute("role", "button"); r.onclick = () => deedAct("act", () => E.doImperialCommission(c, m.key, state.rng), "Pavilion"); }
    body.appendChild(r);
  }
  body.appendChild(el("div", "section-h", "Dragon-Vein Pool & Imperial Academy 龙池 · 国子监"));
  const g = leafGrid(body);
  const pool = E.imperialCultivateStatus(c, "dragon_pool");
  g.mk("Dragon-Vein Pool Meditation 龙池修炼", pool.ok ? `×${E.dragonPoolMultiplier(c).toFixed(2)} Qi · +3 Dao Heart` : `🔒 ${pool.reason}`,
    () => deedAct("cult", () => E.imperialCultivate(c, "dragon_pool", state.rng), "Pavilion"), { primary: pool.ok, disabled: !pool.ok, deed: "cult", splash: "deed_cultivate" });
  const acad = E.imperialCultivateStatus(c, "academy");
  g.mk("Imperial Academy Lecture 国子监听讲", acad.ok ? `${nob.imperialBlood ? "free" : `${D.IMPERIAL_ACADEMY_COST} favour`} · +Comprehension, +15 Insight, court art` : `🔒 ${acad.reason}`,
    () => deedAct("act", () => E.imperialCultivate(c, "academy", state.rng), "Pavilion"), { disabled: !acad.ok, deed: "act", splash: "deed_nobility" });
  body.appendChild(el("div", "section-h", "Imperial Armory 御库"));
  const ag = leafGrid(body);
  for (const s of D.IMPERIAL_SUPPLIES) {
    const st = E.imperialSupplyStatus(c, s.key);
    ag.mk(`${s.name} ${s.cn}`, st.ok ? `${s.cost} favour · ${s.blurb}${st.remote ? " · by courier" : ""}` : `🔒 ${st.reason}`,
      () => act(() => E.claimImperialSupply(c, s.key, state.rng), "Pavilion"), { disabled: !st.ok });
  }
  body.appendChild(el("p", "note", "Commissions and the Academy each cost a Pursuit deed; the Dragon-Vein Pool costs a Cultivation deed. Spend the favour you earn here, or petition the throne for a peerage from the Court tab."));
}

// Imperial Court → Offices: officers of state, the royal household and the line of
// succession. A reigning Sovereign appoints, replaces and dismisses from here.
function imperialSeatRow(body, c, title, person, sub, inspect) {
  const row = el(person ? "button" : "div", "listrow imperial-office");
  if (person) {
    const portrait = person === c ? describePlayerPortrait(c) : describePortrait(person);
    row.innerHTML = renderDynamicPortrait(portrait, person.name, "imperial-office-portrait", { compact: true });
    row.onclick = person === c ? () => openSheet(() => openNobilityCourt("Offices")) : () => inspect(person);
  }
  row.insertAdjacentHTML("beforeend", `<div class="lr-main"><div class="lr-title">${escapeHtml(title)}</div><div class="lr-sub">${escapeHtml(person ? (person === c ? `${c.name} (You)` : person.name) : "Vacant")}${sub ? ` · ${escapeHtml(sub)}` : ""}</div></div>`);
  body.appendChild(row);
  return row;
}
const courtFactionName = key => E.COURT_FACTIONS[key]?.name || "Unaligned";
const seatLabel = pos => pos.title.includes(pos.cn) ? pos.title : `${pos.title} ${pos.cn}`;
function renderImperialOffices(body, c, empire, inspect, act) {
  const reigning = E.ensureNobility(c).rank === 7;
  body.appendChild(el("div", "section-h", "Officers of State 朝廷百官"));
  if (reigning) body.appendChild(el("p", "note", "As Sovereign you appoint, replace and dismiss the officers of state — each office once a year. The Heir must come from the reigning house. Controversial moves cost stability, mandate and the goodwill of the dismissed and their faction; empty seats weigh on the realm every year."));
  for (const [office, title] of Object.entries(E.COURT_OFFICES)) {
    const person = E.imperialPersonByKey(c, empire?.offices[office]);
    const info = E.COURT_OFFICE_INFO[office];
    const sub = person && person !== c && office !== "sovereign"
      ? `loyalty ${E.courtLoyalty(c, person)} · ${office === "heir" ? courtFactionName(E.courtFaction(c, person)) : `competence ${E.officeCompetence(c, office, person)} · ${courtFactionName(E.courtFaction(c, person))}`}`
      : office === "heir" && !person ? "no eligible member of the house" : "";
    imperialSeatRow(body, c, `${title} ${info.cn}`, person, sub, inspect);
    if (!reigning || office === "sovereign") continue;
    const g = leafGrid(body);
    const used = empire.lastAppointment?.[office] === c.age;
    g.mk(person ? (office === "heir" ? "Designate Another Heir" : "Replace") : (office === "heir" ? "Designate Heir" : "Appoint"),
      used ? "already reshaped this year" : office === "heir" ? "from the line of succession" : "choose from qualified candidates",
      () => openCourtAppointments(office), { disabled: used });
    if (person) g.mk(office === "heir" ? "Leave Succession Open" : "Dismiss", used ? "already reshaped this year" : `${E.appointmentConsequences(c, office, null).stability} stability`,
      () => act(() => E.dismissCourtOffice(c, office), "Offices"), { disabled: used });
  }
  const hh = empire?.household || {};
  const household = [
    ...(hh.consort != null ? [hh.consort] : []), ...(hh.dowagers || []), ...(hh.retired || []), ...(hh.children || []),
  ].map(id => E.imperialPersonByKey(c, id)).filter((p, i, a) => p && a.indexOf(p) === i);
  body.appendChild(el("div", "section-h", "Royal Household 皇室"));
  if (!household.length) body.appendChild(el("p", "note", "The palace holds no consort, dowager or prince of the blood."));
  for (const p of household) {
    const pos = E.imperialPosition(c, p);
    if (pos) imperialSeatRow(body, c, seatLabel(pos), p, p.kin ? `your ${p.kin}` : "", inspect);
  }
  const line = E.imperialHeirCandidates(c).slice(0, 6);
  body.appendChild(el("div", "section-h", "Line of Succession 继承序列"));
  if (!line.length) body.appendChild(el("p", "note", "No member of the reigning house stands in line — a succession crisis looms if the throne falls empty."));
  line.forEach((x, i) => body.appendChild(el("p", "note", `${i + 1}. <b>${escapeHtml(x.person === c ? `${c.name} (You)` : x.person.name)}</b> · ${escapeHtml(x.relation)}${x.person.kin && x.person !== c ? ` · your ${escapeHtml(x.person.kin)}` : ""}`)));
  if (empire) body.appendChild(infoRows(Object.entries(E.COURT_FACTIONS).map(([key, f]) =>
    [`${f.name} ${f.cn}`, `${empire.factions?.[key] ?? 50}/100${(empire.factions?.[key] ?? 50) < 25 ? " · angry" : ""}`])));
}
// Edicts of Suppression (剿灭令): the throne names a sect within the realm for
// suppression. Against a devil-path sect it rallies the court and the orthodox
// sects to the Banners; against an orthodox sect the court and factions recoil.
function renderSuppressionEdicts(body, c, act) {
  body.appendChild(el("div", "section-h", "Edicts of Suppression 剿灭令"));
  const sup = E.activeSuppression(c);
  if (sup) {
    const ss = D.SECT_BY_KEY[sup.key];
    body.appendChild(el("p", "note", `In force: the <b>${escapeHtml(ss[1].split(" (")[0])}</b> is proscribed (issued by ${escapeHtml(sup.issuer || "the throne")}; ${Math.max(0, E.SECT_SUPPRESSION_YEARS - ((c.world.year || 0) - (sup.year || 0)))} yr left).${ss[2] === "demonic" ? " The orthodox sects answer the summons, and imperial patrols ease the dread in its lands." : ""}`));
    leafGrid(body).mk(`Campaign against the ${escapeHtml(ss[1].split(" (")[0])}`, "odds, allies & the Banners", () => openSectCampaign(sup.key, { banners: true }, () => openNobilityCourt("Decrees")), { full: true, primary: true, splash: "deed_sect_war" });
  }
  if (c.nobility?.rank !== 7) {
    if (!sup) body.appendChild(el("p", "note", "Only the reigning Sovereign may proscribe a sect."));
    return;
  }
  if (sup) return;
  body.appendChild(el("p", "note", "Name a sect within the realm for suppression. A devil-path sect: +stability, the Martial faction cheers, orthodox sects join the Banners, its lands calm. An orthodox sect: −stability, −mandate, the Scholar-Officials and Old Nobility are outraged (−Karma)."));
  for (const s of E.activeSects(c)) {
    if (s[0] === c.sectKey) continue;
    const demonic = s[2] === "demonic";
    const r = el("div", "listrow");
    r.innerHTML = `<div class="lr-ava ${demonic ? "tint-jade" : ""}">${icon("scroll", { size: 16 })}</div><div class="lr-main"><div class="lr-title">Proscribe the ${escapeHtml(s[1].split(" (")[0])}</div><div class="lr-sub">${escapeHtml(SECT_ALIGN_LABEL[s[2]] || s[2])} · ${demonic ? "+3 stability · +mandate · +Karma" : s[2] === "righteous" ? "−10 stability · −mandate · −Karma · factions outraged" : "−5 stability · −mandate · factions uneasy"}</div></div>`;
    r.onclick = () => openOverlay("Confirm Edict 剿灭令", b2 => {
      b2.appendChild(el("p", "note", `Seal an Edict of Suppression against the ${escapeHtml(s[1].split(" (")[0])}? It stands for ${E.SECT_SUPPRESSION_YEARS} years, or until the sect falls.`));
      const g = leafGrid(b2);
      g.mk("Seal the Edict", demonic ? "the realm rallies" : "the court will remember", () => act(() => E.issueSuppressionEdict(c, s[0]), "Decrees"), { full: true, primary: true });
      g.mk("Back", "reconsider", () => openNobilityCourt("Decrees"), { full: true });
      sheetBack(() => openNobilityCourt("Decrees"));
    });
    body.appendChild(r);
  }
}
function openCourtAppointments(office) {
  const c = state.c;
  const title = E.COURT_OFFICES[office];
  const back = () => openNobilityCourt("Offices");
  openOverlay(`${title} · Appointment`, body => {
    const info = E.COURT_OFFICE_INFO[office];
    body.appendChild(el("p", "note", `${escapeHtml(info.blurb)}${info.stat ? ` Weighs <b>${escapeHtml(info.stat)}</b>.` : ""}`));
    if (office === "heir") {
      const g = leafGrid(body);
      g.mk("Restore Customary Succession", "the first in line becomes Heir", () => {
        const r = E.restoreNaturalSuccession(c); logMessages(r); toast(r); save(); back();
      }, { full: true });
    }
    const rows = E.courtOfficeCandidates(c, office, { limit: 12 });
    const holder = E.imperialPersonByKey(c, c.world?.empire?.offices[office]);
    if (holder) {
      const removal = E.appointmentConsequences(c, office, null);
      body.appendChild(el("p", "note", `${escapeHtml(removal.notes[0] || "")} — ${removal.stability} stability before the newcomer's own effect.`));
    }
    if (!rows.length) body.appendChild(el("p", "note", office === "heir" ? "No member of the reigning house is eligible." : "No candidate answers the summons."));
    for (const x of rows) {
      const cons = x.eligible && !x.current ? E.appointmentConsequences(c, office, x.person) : null;
      const row = el("div", "listrow" + (x.eligible && !x.current ? "" : " disabled"));
      const quals = office === "heir"
        ? `${x.relation}${x.natural ? " · first in line" : ""} · loyalty ${x.loyalty} · ${D.REALMS[x.realm]?.[0] || "Mortal"} · age ${x.age}`
        : `competence ${x.competence} · loyalty ${x.loyalty} · ${courtFactionName(x.faction)} · ${D.REALMS[x.realm]?.[0] || "Mortal"} · power ${x.power}`;
      const status = x.current ? "holds this office" : !x.eligible ? `🔒 ${x.reason}` : x.holds ? `currently ${E.COURT_OFFICES[x.holds]}` : "";
      const effect = cons ? `${cons.stability ? `${cons.stability} stability` : "no unrest"}${cons.mandate ? ` · ${cons.mandate} mandate` : ""}` : "";
      row.innerHTML = `<div class="lr-ava">${portraitForNpc(x.person, x.name, "", { compact: true })}</div><div class="lr-main">
        <div class="lr-title">${escapeHtml(x.name)}${x.person.kin ? ` <span class="lr-sub" style="display:inline">· ${escapeHtml(x.person.kin)}</span>` : ""}</div>
        <div class="lr-sub">${escapeHtml(quals)}</div>
        ${status || effect ? `<div class="lr-sub">${escapeHtml([status, effect].filter(Boolean).join(" · "))}</div>` : ""}
        ${cons?.personNotes.length ? `<div class="lr-sub">${escapeHtml(cons.personNotes.join("; "))}</div>` : ""}</div>`;
      if (x.eligible && !x.current) row.onclick = () => {
        const r = E.appointCourtOffice(c, office, x.person); logMessages(r); toast(r); renderProfile(); save(); back();
      };
      body.appendChild(row);
    }
    sheetBack(back);
  });
}

function confirmThroneWar() {
  const c = state.c;
  const defenders = E.throneDefenders(c);
  openOverlay("War for the Dragon Throne", body => {
    body.appendChild(el("p", "note", "A defeat here can end your life. Retreat or defeat costs 20 mandate. Victory founds your dynasty, costs 20 stability and adds 15 unrest in the capital."));
    body.appendChild(infoRows(defenders.map(n => [E.resolveTitle(c, n), n.name + " · Power " + Math.round(n.power || E.npcPower(n))])));
    leafGrid(body).mk("March on the palace", "1 Pursuit deed · once per year", () => {
      if (!E.dragonThroneStatus(c).canInvade || !E.atImperialCapital(c) || !useAction("act")) return;
      const result = E.beginThroneWar(c);
      logMessages(result.messages);
      if (!result.ok) return;
      const enemies = result.defenders.map(n => C.makeEnemyFromNpc(c, n, state.rng, { boss: true, reward: 0 }));
      closeOverlay();
      startBattle(enemies[0], { enemies, title: "War for the Dragon Throne", map: "battlefield" }, outcome => {
        logMessages(E.concludeThroneWar(c, result.war, outcome).messages);
        endActivityYear();
      });
    }, { full: true });
    sheetBack(() => openNobilityCourt());
  });
}

function openNobilityCourt(tab = "Court") {
  if (typeof tab !== "string") tab = "Court";
  const c = state.c;
  const nob = E.ensureNobility(c);
  const row = D.NOBILITY_RANKS[nob.rank];
  const fief = nob.fiefLocId != null ? W.locById(c, nob.fiefLocId) : null;
  const acc = E.courtAccess(c);
  const dq = E.nobilityDragonQiBonus(c);
  const empire = E.ensureEmpire(c);
  const capital = E.getImperialCapital(c);
  const atCapital = E.atImperialCapital(c);
  const inspectPeer = (peer, back = () => openNobilityCourt(tab)) => c.relationships.includes(peer)
    ? openPerson(peer, back) : openDenizen(peer, back);
  const act = (fn, back = tab) => { const r = fn(); logMessages(r); toast(r); renderProfile(); save(); openNobilityCourt(back); };
  const deedAct = (cat, fn, back = tab) => deedResult(cat, fn, () => openNobilityCourt(back));
  openOverlay("Imperial Court 朝堂", body => {
    segments(body, "Imperial Court", ["Court", "Pavilion", "Offices", "Fief", "Decrees", "Chronicle"], tab, openNobilityCourt);
    if (empire) body.appendChild(infoRows([
      ["Reign Year", empire.offices.sovereign != null ? empire.reignYears + 1 : "Vacant"],
      ["Stability", `${empire.stability}/100`],
      ["Imperial treasury", empire.treasury.toLocaleString() + " 💎"],
      ["Sustainable reserves", E.imperialReserveTarget(c).toLocaleString() + " 💎"],
      ["Last annual balance", (empire.lastBalance || 0).toLocaleString() + " 💎"],
      ["Sovereign #", empire.sovereignCount],
    ]));
    if (!atCapital && capital) {
      const hops = W.path(c, c.location, capital.id)?.length - 1;
      const callout = el("div", "imperial-journey");
      callout.appendChild(el("p", "note", `Palace audiences take place at <b>${escapeHtml(capital.name)}</b>${hops > 0 ? ` · ${hops} road hop${hops === 1 ? "" : "s"} away` : ""}.`));
      const travel = leafGrid(callout);
      travel.mk("Journey to Imperial Capital 前往帝都", c.age < AGE_MIN.travel ? `from age ${AGE_MIN.travel}` : `${c.world.atlas ? E.plannedTravelDeeds(c, capital.id, { mode: Hx.travelMode(c) }) : E.travelDeeds(c, capital.id)} action deeds`,
        () => travelTo(capital.id), { full: true, disabled: c.age < AGE_MIN.travel || !(hops > 0) });
      body.appendChild(callout);
    }
    if (tab === "Offices") {
      renderImperialOffices(body, c, empire, inspectPeer, act);
      sheetBack(() => openNobilityCourt());
      return;
    }
    if (tab === "Chronicle") {
      body.appendChild(el("div", "section-h", "Past Sovereigns 历代帝王"));
      const reigns = (empire?.pastSovereigns || []).slice().reverse();
      for (const reign of reigns) body.appendChild(el("p", "note",
        `<b>${escapeHtml(reign.name)}</b> · ${escapeHtml(reign.title)} · ${reign.years} yr · ${escapeHtml(reign.fate)} (age ${reign.endAge})`));
      if (!reigns.length) body.appendChild(el("p", "note", "No completed reigns recorded."));
      body.appendChild(el("div", "section-h", "Edicts 诏书录"));
      const edicts = (empire?.edicts || []).slice().reverse();
      for (const edict of edicts) body.appendChild(el("p", "note",
        `<b>${escapeHtml(edict.name)} (${escapeHtml(edict.cn)})</b> · ${escapeHtml(edict.issuer)}, age ${edict.age}<br>${escapeHtml(edict.note)}`));
      if (!edicts.length) body.appendChild(el("p", "note", "No edicts recorded."));
      sheetBack(() => openNobilityCourt());
      return;
    }
    if (tab === "Court") body.insertAdjacentHTML("beforeend", eventSplashHtml("ev_imperial_court", `${row.name} (${row.cn})`, "ev-splash"));
    body.appendChild(infoRows([
      ["Peerage", peerageLabel(row.rank, nob.imperialBlood, nob.formerNoble, true), "nobility"],
      ["Court Favour · Mandate", `${nob.courtFavor} favour · ${nob.mandate}/100 mandate`],
      ["Dragon Qi 龙气", dq.cult > 0 ? `+${Math.round(dq.cult * 100)}% cultivation · +${(dq.breakthrough * 100).toFixed(1)}% breakthrough` : "none — the dynasty does not know your name"],
    ]));
    if (!acc.ok) body.appendChild(el("p", "note", `🔒 The palace gates are shut to you: ${escapeHtml(acc.reason)}.`));
    // Imperial Court Service (朝廷供奉): eligible non-imperial talents may enter.
    const svc = E.imperialServiceStatus(c);
    if (!svc.member && (tab === "Court" || tab === "Pavilion")) {
      leafGrid(body).mk("Enter Imperial Service 入仕朝堂",
        svc.ok ? `become an Imperial Retainer · +${D.IMPERIAL_SERVICE_JOIN.favor} favour, +${D.IMPERIAL_SERVICE_JOIN.mandate} mandate · Pavilion opens` : `🔒 ${svc.reason}`,
        () => act(() => E.joinImperialCourt(c), "Pavilion"), { full: true, primary: svc.ok, disabled: !svc.ok, splash: "deed_nobility" });
    }
    if (tab === "Pavilion") {
      renderImperialPavilion(body, c, nob, deedAct, act);
      sheetBack(() => openNobilityCourt("Court"));
      return;
    }
    if (tab === "Fief") {
      if (nob.rank < 1) { body.appendChild(el("p", "note", "Only a titled peer holds a fief. Earn court favour and petition for a barony.")); sheetBack(() => openNobilityCourt("Court")); return; }
      body.appendChild(infoRows([
        ["Fief", fief ? `${fief.name} · prosperity ${Math.round(fief.prosperity ?? 50)} · unrest ${Math.round(fief.unrest || 0)}` : "unassigned"],
        ["Base Levy", `${row.stipend} 💎/yr · ${D.FIEF_TAX_MODES[nob.taxMode].name}`],
      ]));
      const pills = el("div", "w3-pills");
      for (const m of Object.values(D.FIEF_TAX_MODES)) {
        const b = el("button", "pill-btn" + (nob.taxMode === m.key ? " active" : ""), `${m.name} ${m.cn} ×${m.mult}`);
        b.onclick = () => act(() => E.setFiefTaxMode(c, m.key), "Fief");
        pills.appendChild(b);
      }
      body.appendChild(pills);
      const g = leafGrid(body);
      if (fief) g.mk("Inspect Fief Location", fief.name, () => openLocationCard(fief.id));
      g.mk("Collect the Levy 征税", nob.lastTaxAge === c.age ? "already gathered this year" : `${D.FIEF_TAX_MODES[nob.taxMode].name} · mandate ${D.FIEF_TAX_MODES[nob.taxMode].mandate >= 0 ? "+" : ""}${D.FIEF_TAX_MODES[nob.taxMode].mandate}`,
        () => act(() => E.collectFiefTax(c), "Fief"), { full: true, primary: true, disabled: nob.lastTaxAge === c.age || c.age < D.COURT_MIN_AGE });
      body.appendChild(el("p", "note", "Uncollected levies are gathered automatically at year's end by your stewards."));
      sheetBack(() => openNobilityCourt("Court"));
      return;
    }
    if (tab === "Decrees") {
      const cd = (nob.lastDecreeAge ?? -99);
      for (const dec of D.IMPERIAL_DECREES) {
        const wait = dec.cooldown - (c.age - cd);
        const reason = nob.rank < dec.minRank ? `needs ${D.NOBILITY_RANKS[dec.minRank].name}` : c.age < D.COURT_MIN_AGE ? "too young" : wait > 0 ? `chancery ready in ${wait} yr` : (dec.stones < 0 && c.spiritStones < -dec.stones) ? `needs ${-dec.stones} 💎` : "";
        const r = el("div", "listrow" + (reason ? " disabled" : ""));
        r.innerHTML = `<div class="lr-ava tint-gold">${icon("scroll", { size: 16 })}</div><div class="lr-main"><div class="lr-title">${escapeHtml(dec.name)} (${escapeHtml(dec.cn)})</div><div class="lr-sub">${reason ? `🔒 ${escapeHtml(reason)}` : escapeHtml(dec.blurb)}</div></div>`;
        if (!reason) r.onclick = () => act(() => E.issueImperialDecree(c, dec.key), "Decrees");
        body.appendChild(r);
      }
      renderSuppressionEdicts(body, c, act);
      sheetBack(() => openNobilityCourt("Court"));
      return;
    }
    const sovereign = E.getSittingSovereign(c);
    body.appendChild(infoRows([
      ["Dynasty", E.imperialDynastyName(c)],
      ["State Preceptor", empire?.offices.preceptor === "player" ? c.name : E.npcByNid(c, empire?.offices.preceptor)?.name || "Vacant"],
    ]));
    const court = leafGrid(body);
    if (capital) court.mk("Imperial Capital 帝都", capital.name, () => openLocationCard(capital.id));
    const showKin = (button, kin) => {
      if (kin) button.querySelector("small").appendChild(el("span", "kind-badge cultivator", ` (${escapeHtml(kin)})`));
    };
    if (sovereign && !sovereign.isPlayer) {
      showKin(court.mk("Sitting Sovereign", sovereign.person.name, () => inspectPeer(sovereign.person)), sovereign.kin);
    } else {
      body.appendChild(infoRows([["Sitting Sovereign", sittingSovereignLabel(sovereign)]]));
    }
    for (const key of ["consort", "heir"]) {
      const id = key === "consort" ? empire?.household?.consort : empire?.offices.heir;
      const who = E.imperialPersonByKey(c, id);
      if (!who && key === "consort") continue;
      const label = who ? E.imperialPosition(c, who)?.title || E.COURT_OFFICES.heir : E.COURT_OFFICES.heir;
      if (who && who !== c) showKin(court.mk(label, who.name, () => inspectPeer(who)), who.kin);
      else body.appendChild(infoRows([[label, who === c ? `${c.name} (You)` : "Vacant — no member of the house stands in line"]]));
    }

    showMarriageProposal(body, () => openNobilityCourt(tab));
    if (nob.rank === 7 && L.livingSpouses(c).length > 1) {
      body.appendChild(el("div", "section-h", "Imperial consorts"));
      const consorts = leafGrid(body);
      for (const spouse of L.livingSpouses(c)) {
        const primary = E.officeOf(c, spouse) === "consort";
        consorts.mk(escapeHtml(spouse.name), primary ? "Primary · " + E.resolveTitle(c, spouse) : "Name primary consort",
          () => act(() => E.designateConsort(c, spouse)), { disabled: primary || !atCapital });
      }
    }
    const peers = E.imperialPeers(c);
    if (peers.length) {
      body.appendChild(el("div", "section-h", "Peers of the Realm"));
      const roster = leafGrid(body);
      for (const peer of peers) {
        const rank = D.NOBILITY_RANKS[peer.nobilityRank];
        const title = E.resolveTitle(c, peer) || rank?.name || "Imperial Blood";
        showKin(roster.mk(escapeHtml(peer.name), title, () => inspectPeer(peer)), peer.kin);
      }
    }
    const g = leafGrid(body);
    const reigning = nob.rank === 7;
    if (reigning && empire) {
      g.mk("Draw Imperial Stipend", "120 spirit stones per year", () => act(() => E.imperialTreasuryAction(c, "stipend")),
        { disabled: !atCapital || empire.treasury < 120 || nob.lastImperialStipendAge === c.age });
      g.mk("Stabilize the Realm", E.RELIEF_COST + " treasury · +12 stability · −10 capital unrest", () => act(() => E.imperialTreasuryAction(c, "stabilize")),
        { disabled: !atCapital || empire.treasury < E.RELIEF_COST });
    }
    g.mk(reigning ? "Hold Imperial Court 临朝听政" : "Attend Court 上朝",
      nob.lastCourtAge === c.age ? "already held this year" : reigning ? "+mandate, stones & clan standing" : "+court favour & mandate",
      () => act(() => E.attendImperialCourt(c, state.rng)),
      { primary: atCapital && acc.ok && nob.lastCourtAge !== c.age, disabled: !atCapital || !acc.ok || nob.lastCourtAge === c.age, splash: "deed_nobility" });
    const next = D.NOBILITY_RANKS[nob.rank + 1];
    if (next && next.rank < 7) {
      const cost = Math.round(next.favorCost / (nob.imperialBlood ? 1.15 : 1));
      const ready = atCapital && acc.ok && nob.courtFavor >= cost && c.realm >= next.minRealm && c.age >= next.minAge;
      g.mk(`Petition: ${E.peerName(next.rank, c)} ${next.cn}`, `${cost} favour · ${D.REALMS[next.minRealm][0]} · age ${next.minAge}`, () => act(() => E.petitionPeerage(c)), { disabled: !ready, splash: "deed_nobility" });
    }
    // Imperial Court → Cultivation Methods: the dynasty's dragon canon, for favour.
    const ims = E.imperialMethodStatus(c);
    if (ims.method) {
      const syn = ims.compat.imperialSynergy ? " · 🐉 Imperial Blood resonance" : "";
      g.mk(`Claim the ${ims.method.name} ${ims.method.cn}`, ims.owned ? "✓ already in your meridians" : ims.ok ? `${ims.cost} favour · ${D.METHOD_TIERS[ims.method.tier].name} canon · ${ims.compat.label}${syn}` : `🔒 ${ims.reason}`,
        () => act(() => E.claimImperialMethod(c)), { full: true, primary: atCapital && ims.ok, disabled: !atCapital || !ims.ok, splash: "deed_breathing_art" });
    }
    if (nob.rank === 6 || (nob.rank < 7 && c.world.throneVacant && (["imperial_heir", "royal"].includes(c.backgroundKey) || empire?.offices.heir === "player"))) {
      const ts = E.dragonThroneStatus(c);
      if (ts.conquest) {
        g.mk("War for the Dragon Throne", ts.canInvade ? "Review the defenders · 1 Pursuit deed" : "Needs " + ts.reqs.filter(x => !x.ok).map(x => x.label).join(", "),
          confirmThroneWar, { full: true, disabled: !atCapital || !ts.canInvade });
      } else g.mk("Claim the Dragon Throne 登基", ts.ready ? "ascend as Imperial Sovereign" : `needs ${ts.reqs.filter(x => !x.ok).map(x => x.label).join(", ")}`, () => act(() => E.claimDragonThrone(c)), { full: true, primary: atCapital && ts.ready, disabled: !atCapital || !ts.ready });
    }
    body.appendChild(el("div", "section-h", "Ranks of the Peerage 爵位"));
    for (const r of D.NOBILITY_RANKS) {
      const p = el("p", "note" + (r.rank === nob.rank ? " current-rank" : ""), `${r.rank === nob.rank ? "▶ " : ""}<b>${escapeHtml(E.peerName(r.rank, c))}</b> (${escapeHtml(r.cn)}) — ${escapeHtml(r.blurb)}`);
      body.appendChild(p);
    }
    sheetBack(() => openPeople("Family"));
  });
}

/* 8. Ancestral Clan Hall (世家宗祠 · 4-Tab Generational Hub) & Resonance Ritual */
function openClanHall(tab = "Overview") {
  if (typeof tab !== "string") tab = "Overview";
  const c = state.c;
  const clan = E.ensureClan(c);
  const tier = D.clanTierOf(clan.standing);
  const hall = D.CLAN_HALL_BY_TIER[clan.hallTier] || D.CLAN_HALLS[0];
  const nextHall = D.CLAN_HALL_BY_TIER[(clan.hallTier || 0) + 1] || null;
  const seat = W.locById(c, clan.seatLoc);
  // Clan rank gating: each action names the rank it needs; locked ones say why.
  const lock = action => E.clanActionLockReason(c, action);
  const myRank = E.clanRankOf(c);
  const standing = E.clanStanding(c);
  const head = E.clanPatriarch(c);
  const headRow = () => {
    if (!head || head.isPlayer) return null;
    const p = head.person;
    const row = el("div", "listrow");
    row.innerHTML = `<div class="lr-ava tint-gold">${icon("people", { size: 16 })}</div>
      <div class="lr-main"><div class="lr-title">${escapeHtml(head.name)} · ${escapeHtml(D.clanRankName(4, p.sex))} (${escapeHtml(D.CLAN_RANKS[4].cn)})</div>
      <div class="lr-sub">Head of the house${head.kin ? ` · your ${escapeHtml(head.kin)}` : ""}${head.sovereign ? ` · ${escapeHtml(E.resolveTitle(c, p) || "Imperial Sovereign")} — the headship passes with the throne` : ""}</div></div>`;
    row.onclick = () => openPerson(p);
    return row;
  };
  openOverlay(`${clan.name} · Ancestral Hall 世家`, body => {
    segments(body, "Ancestral Clan Hall", ["Overview", "Kinsmen & Hall", "Vault & Manuals", "Noble Houses"], tab, openClanHall);
    if (tab === "Overview") body.insertAdjacentHTML("beforeend", eventSplashHtml("ev_clan_council", `${clan.name} · 世家宗祠`, "ev-splash"));
    body.appendChild(el("p", "note clan-rank-strip", `<span class="clan-rank-badge r${myRank}${standing.crownHeir ? " crown-heir" : ""}">${escapeHtml(standing.name)} · ${escapeHtml(standing.cn)}</span>${standing.crownHeir ? ` ${escapeHtml(standing.note)} ·` : ""} ${clan.contribution || 0} contribution`));
    familyTreeButton(body, () => openClanHall(tab));

    if (tab === "Kinsmen & Hall") {
      body.appendChild(infoRows([
        ["Ancestral Compound", `${hall.name} (${hall.cn}) · Tier ${hall.tier}/4`],
        ["Hall Benefits", `Vault ${hall.vaultCap} · Kinsmen cap ${hall.maxKinsmen} · +${Math.round(hall.bloodlineBonus * 100)}% bloodline temper · +${hall.standingYr} standing/yr`],
        ["Combined Funds", `${clan.wealth} 💎 Clan Treasury + ${c.spiritStones} 💎 personal`],
      ]));
      if (nextHall) {
        const afford = (clan.wealth + c.spiritStones) >= nextHall.cost;
        const hallLock = lock("upgradeClanHall") || (nextHall.tier >= 3 ? lock("hallTier3") : "");
        const ub = el("button", "mbtn full" + (afford && !hallLock ? " primary" : ""));
        ub.innerHTML = `Upgrade to ${escapeHtml(nextHall.name)} (${escapeHtml(nextHall.cn)})<small>${hallLock ? `🔒 ${escapeHtml(hallLock)}` : `${nextHall.cost} 💎 (uses Clan Treasury first) · ${escapeHtml(nextHall.blurb)}`}</small>`;
        ub.disabled = !afford || !!hallLock;
        ub.onclick = () => { const r = E.upgradeClanHall(c); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Kinsmen & Hall"); };
        body.appendChild(ub);
      } else {
        body.appendChild(el("p", "note", "✦ Your house stands as an Immortal Dynasty Citadel — the zenith of ancestral architecture."));
      }

      body.appendChild(el("div", "section-h", `Living Clan Roster 族中英杰 (${clan.kinsmen.filter(k => k.alive).length}/${hall.maxKinsmen} retainers)`));
      const headEntry = headRow();
      const household = E.householdMembers(c);
      if (headEntry && !head.kinsman && !household.includes(head.person)) body.appendChild(headEntry);
      if (household.length) {
        body.appendChild(el("div", "section-h", "Household · " + household.length));
        for (const n of household) {
          const row = personRow(n);
          row.onclick = () => openPerson(n, () => openClanHall("Kinsmen & Hall"));
          body.appendChild(row);
        }
      }
      body.appendChild(el("div", "section-h", "Retainers"));
      for (const k of clan.kinsmen.filter(x => x.alive)) {
        const rm = D.CLAN_ROLE_BY_KEY[k.clanRole || k.role] || D.CLAN_ROLES[0];
        const cost = 40 + k.realm * 25;
        const nurtureLock = lock("nurtureKinsman");
        const canNurture = !nurtureLock && k.lastNurturedAge !== c.age && (clan.wealth + c.spiritStones) >= cost;
        const row = el("div", "listrow");
        row.innerHTML = `<div class="lr-ava tint-gold">${icon(k.role === "captain" ? "blade" : k.role === "prodigy" ? "lotus" : "people", { size: 16 })}</div>
          <div class="lr-main"><div class="lr-title">${escapeHtml(k.name)}${k.bloodKin ? " · "+escapeHtml(k.bloodKin) : ""} · ${escapeHtml(rm.name)} (${escapeHtml(rm.cn)})</div>
          <div class="lr-sub">${D.REALMS[k.realm]?.[0] || "Mortal"} · ${escapeHtml(D.clanRankName(k.clanRank, k.sex))} · ${k.clanContrib || 0} contribution · Talent ${k.talent} · Loyalty ${k.loyalty} · ${k.qiExp >= 100 ? "Ready at realm limit" : "Progress " + (k.qiExp || 0) + "%"}${k.courtOffice ? " · " + E.COURT_OFFICES[k.courtOffice] : ""}${k.recruited && c.relationships.includes(k) && E.effectiveRole(k) === "disciple" ? " · Direct Disciple" : ""}</div></div>`;
        row.onclick = () => openPerson(k);
        body.appendChild(row);
        const actions = el("div", "w3-pills");
        const nb = el("button", "pill-btn" + (canNurture ? " active" : ""), nurtureLock ? `🔒 ${nurtureLock}` : k.lastNurturedAge === c.age ? "Nurtured this yr" : `Nurture (${cost} 💎)`);
        nb.disabled = !canNurture;
        nb.onclick = () => { const r = E.nurtureKinsman(c, k.id, state.rng); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Kinsmen & Hall"); };
        actions.appendChild(nb);
        if ((k.clanRole || k.role) === "prodigy" && !k.recruited) {
          const recLock = lock("recruitClanProdigy");
          const canRec = !recLock && k.realm >= 2 && (c.relationships || []).filter(n => n.alive && n.role === "disciple").length < 3;
          const rb = el("button", "pill-btn" + (canRec ? " active" : ""), recLock ? `🔒 ${recLock}` : k.realm < 2 ? "Needs Foundation" : "Recruit as Disciple");
          rb.disabled = !canRec;
          rb.onclick = () => { const r = E.recruitClanProdigy(c, k.id); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Kinsmen & Hall"); };
          actions.appendChild(rb);
        }
        body.appendChild(actions);
      }
      sheetBack(() => openPeople("Family"));
      return;
    }

    if (tab === "Vault & Manuals") {
      body.appendChild(el("div", "section-h", `Clan Heirloom Vault 世家宝库 (${clan.vault.length}/${hall.vaultCap})`));
      body.appendChild(el("p", "note", "Heirlooms stored here strengthen your clan's martial power and pass safely to future heirs on succession, refinement intact."));
      if (!clan.vault.length) body.appendChild(el("p", "note", "No heirlooms currently enshrined in the Clan Vault."));
      const vaultLock = lock("vault");
      if (vaultLock) body.appendChild(el("p", "note", `🔒 Vault access ${escapeHtml(vaultLock)} — earn contribution and seek promotion.`));
      for (const item of clan.vault) {
        const r = el("div", "listrow bound" + (vaultLock ? " disabled" : ""));
        r.innerHTML = `<div class="lr-ava tint-gold">${itemIconHtml("artifact", item.key)}</div><div class="lr-main"><div class="lr-title">${escapeHtml(item.label)}${item.refinement ? ` +${item.refinement}` : ""} (${escapeHtml(item.grade || "Spirit")})</div><div class="lr-sub">${vaultLock ? "Locked by clan rank" : "Tap to withdraw into your inventory"}</div></div>`;
        if (!vaultLock) r.onclick = () => { const res = E.claimClanHeirloom(c, item.id); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Vault & Manuals"); };
        body.appendChild(r);
      }
      const spares = (c.artifacts || []).filter(k => !E.isEquipped(c, k) && !E.isNatalTreasure(c, k));
      if (spares.length && clan.vault.length < hall.vaultCap && !vaultLock) {
        body.appendChild(el("div", "section-h", "Enshrine Spare Treasure 存宝入库"));
        for (const ak of spares.slice(0, 6)) {
          const am = E.artifactMeta(c, ak);
          if (!am) continue;
          const lv = E.refineLevel(c, ak);
          const r = el("div", "listrow");
          r.innerHTML = `<div class="lr-ava">${itemIconHtml("artifact", ak)}</div><div class="lr-main"><div class="lr-title">Store ${escapeHtml(am[1])}${lv ? ` +${lv}` : ""} (${am[3]})</div><div class="lr-sub">+10 clan standing · inherited by future heirs</div></div>`;
          r.onclick = () => { const res = E.storeClanHeirloom(c, ak); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Vault & Manuals"); };
          body.appendChild(r);
        }
      }

      body.appendChild(el("div", "section-h", `Clan Scripture Pavilion 藏经阁 (${clan.manuals.length})`));
      body.appendChild(el("p", "note", "Scriptures bestowed to your clan accelerate kinsmen breakthroughs and are automatically taught to your heirs (up to 2 on succession)."));
      if (clan.manuals.length) {
        body.appendChild(el("p", "note", "<b>Enshrined Manuals:</b> " + clan.manuals.map(k => escapeHtml(E.techName(c, k))).join(", ")));
      }
      const unbestowed = (c.techniques || []).filter(t => t !== "basic_breathing" && !clan.manuals.includes(t));
      const aided = clan.lastAided === c.age || !!lock("bestow_manual");
      if (lock("bestow_manual")) body.appendChild(el("p", "note", `🔒 Bestowing scriptures ${escapeHtml(lock("bestow_manual"))}.`));
      if (!unbestowed.length) {
        body.appendChild(el("p", "note", "You have already bestowed all your learned techniques to the clan."));
      } else {
        for (const tk of unbestowed.slice(0, 8)) {
          const r = el("div", "listrow" + (aided ? " disabled" : ""));
          r.innerHTML = `<div class="lr-ava">${itemIconHtml("manual", tk)}</div><div class="lr-main"><div class="lr-title">Bestow ${escapeHtml(E.techName(c, tk))}</div><div class="lr-sub">${aided ? "already aided clan this year" : `+${12 + E.techTier(c, tk) * 4} standing · boosts kinsmen cultivation`}</div></div>`;
          if (!aided) r.onclick = () => { const res = E.clanAction(c, "bestow_manual", tk); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Vault & Manuals"); };
          body.appendChild(r);
        }
      }

      // Ancestral breathing methods (功法): claim the clan's method, study enshrined ones, enshrine your own.
      body.appendChild(el("div", "section-h", `Ancestral Breathing Methods 家传功法 (${1 + clan.methods.length})`));
      const known = new Set(c.cultivationMethods || []);
      const clanMethodRow = (key, ancestral) => {
        const m = E.methodOf(key); if (!m) return;
        const comp = E.methodCompatibility(c, key), action = ancestral ? "claim_method" : "claim_enshrined_method";
        const lk = lock(action), have = known.has(key), can = !have && !lk;
        const r = el("div", "listrow" + (have ? " bound" : can ? "" : " disabled"));
        r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">${ancestral ? "Ancestral · " : "Enshrined · "}${escapeHtml(m.name)} (${escapeHtml(m.cn)}) ${methodTierHtml(m)}</div><div class="lr-sub">${have ? "✓ known" : lk ? `🔒 ${escapeHtml(lk)}` : "Tap to study"} · ${escapeHtml(methodAffinityText(m))} · ${methodGradeHtml(comp, E.methodEffectiveMult(c, key))}</div></div>`;
        if (can) r.onclick = () => { const res = E.claimClanMethod(c, key); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Vault & Manuals"); };
        body.appendChild(r);
      };
      clanMethodRow(clan.ancestralMethod, true);
      for (const k of clan.methods) clanMethodRow(k, false);
      const enshrinable = (c.cultivationMethods || []).filter(k => k !== clan.ancestralMethod && !clan.methods.includes(k));
      if (enshrinable.length) {
        const elk = lock("enshrine_method");
        if (elk) body.appendChild(el("p", "note", `🔒 Enshrining methods ${escapeHtml(elk)}.`));
        for (const k of enshrinable.slice(0, 6)) {
          const m = E.methodOf(k);
          const r = el("div", "listrow" + (elk ? " disabled" : ""));
          r.innerHTML = `<div class="lr-ava">${icon("scroll", { size: 15 })}</div><div class="lr-main"><div class="lr-title">Enshrine ${escapeHtml(m.name)} ${methodTierHtml(m)}</div><div class="lr-sub">+${3 * m.tier} standing · inner clansmen and your heirs may study it</div></div>`;
          if (!elk) r.onclick = () => { const res = E.enshrineClanMethod(c, k); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Vault & Manuals"); };
          body.appendChild(r);
        }
      }
      sheetBack(() => openPeople("Family"));
      return;
    }

    if (tab === "Noble Houses") {
      showMarriageProposal(body, () => openClanHall("Noble Houses"));
      body.appendChild(el("p", "note", "Arrange a pact between households (this does not marry your character) for yearly trade income (+15 💎/yr) and a −5% market discount across their home biome, or challenge their champions in tactical duels."));
      for (const h of D.RIVAL_CLANS) {
        if (h.key === clan.houseKey) continue;
        const st = clan.rivalClans[h.key] || { rel: 0, status: "neutral" };
        const tag = st.status === "marriage_pact" ? "✦ MARRIAGE ALLIANCE 联姻" : st.status === "feud" ? "⚔ FEUD" : `Relation ${st.rel >= 0 ? "+" : ""}${st.rel}`;
        const row = el("div", "listrow" + (st.status === "marriage_pact" ? " bound" : ""));
        row.innerHTML = `<div class="lr-ava tint-gold">${icon("sect", { size: 16 })}</div>
          <div class="lr-main"><div class="lr-title">${escapeHtml(h.name)} (${escapeHtml(h.cn)}) · ${tag}</div>
          <div class="lr-sub">${escapeHtml(h.element)} · ${escapeHtml(h.blurb)}</div></div>`;
        body.appendChild(row);
        const pills = el("div", "w3-pills");
        const members = E.houseMembers(c, h.key);
        const heirs = members.filter(E.isHouseHeir);
        row.querySelector(".lr-main").appendChild(el("div", "lr-sub", !members.length ? "No living members" :
          heirs.length ? heirs.length + (heirs.length === 1 ? " living heir" : " living heirs") :
          "Seeking an heir · " + Math.round(D.NPC_FAMILY.heirlessBirth * 100) + "% yearly birth chance per eligible couple"));
        if (members.length) {
          const view = el("button", "pill-btn", "Members (" + members.length + ")");
          view.onclick = () => openOverlay(h.name, panel => {
            panel.appendChild(el("p", "note", heirs.length
              ? "Living heirs include descendants born into this house, except the current head."
              : "The elders are arranging introductions. Married couples have a higher chance of a child until the house has an heir."));
            for (const n of members) {
              const member = denizenRow(n);
              member.onclick = () => c.relationships.includes(n) ? openPerson(n, view.onclick) : openDenizen(n, view.onclick);
              panel.appendChild(member);
            }
            sheetBack(() => openClanHall("Noble Houses"));
          });
          pills.appendChild(view);
        }
        const dipLock = lock("clanDiplomacy");
        const canGift = !dipLock && (clan.wealth + c.spiritStones) >= 70;
        const gb = el("button", "pill-btn", dipLock ? `🔒 ${dipLock}` : "Send Gifts (70 💎 · +20 rel)");
        gb.disabled = !canGift;
        gb.onclick = () => { const res = E.clanDiplomacy(c, h.key, "gift", state.rng); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Noble Houses"); };
        pills.appendChild(gb);
        if (st.status !== "marriage_pact") {
          const marLock = dipLock || lock("marriage_pact");
          const canMarry = !marLock && st.rel >= 20 && (clan.wealth + c.spiritStones) >= 120;
          const mb = el("button", "pill-btn" + (canMarry ? " active" : ""), marLock ? `🔒 Marriage ${marLock}` : st.rel < 20 ? `Marriage (needs +20 rel)` : "Household Pact (120 💎)");
          mb.disabled = !canMarry;
          mb.onclick = () => { const res = E.clanDiplomacy(c, h.key, "marriage", state.rng); logMessages(res); toast(res); renderProfile(); save(); openClanHall("Noble Houses"); };
          pills.appendChild(mb);
        }
        const duelLock = lock("resolveClanDuel");
        const canDuel = !duelLock && c.realm >= 2 && clan.lastDuelAge !== c.age;
        const db = el("button", "pill-btn", duelLock ? `🔒 ${duelLock}` : clan.lastDuelAge === c.age ? "Dueled this yr" : "Challenge Champion 演武");
        db.disabled = !canDuel;
        db.onclick = () => {
          closeOverlay();
          const champ = C.makeRivalHouseChampion(c, h.key, state.rng);
          let settled = false;
          startBattle(champ, { title: `Clan Duel · ${h.name}`, nonLethal: true, noSpoils: true }, outcome => {
            if (settled) return;
            settled = true;
            const res = E.resolveClanDuel(c, h.key, outcome === "win");
            logMessages(res); toast(res); renderProfile(); save();
          });
        };
        pills.appendChild(db);
        body.appendChild(pills);
      }
      sheetBack(() => openPeople("Family"));
      return;
    }

    // Overview Tab
    if (E.ensureNobility(c).imperialBlood && (c.surname || c.name.split(/\s+/)[0]) === c.world.imperialSurname) {
      const capital = E.getImperialCapital(c);
      leafGrid(body).mk("Imperial Dynasty",
        [E.imperialDynastyName(c), capital?.name, sittingSovereignLabel(E.getSittingSovereign(c))].filter(Boolean).join(" · "),
        () => openNobilityCourt());
    }
    if (clan.crisis) {
      const sp = D.CLAN_CRISIS_BY_KEY[clan.crisis.key] || D.CLAN_CRISES[0];
      body.appendChild(el("div", "w3-callout danger", `<strong>⚠ Active Clan Crisis · ${escapeHtml(sp.name)} (${escapeHtml(sp.cn)})</strong><p>${escapeHtml(sp.blurb)}</p>`));
      const cg = leafGrid(body);
      cg.mk("Lead Defense Personally 亲征护族", `tactical grid battle · +${sp.standing} standing, +${sp.rewardStones} 💎`, () => {
        const ck = clan.crisis.key;
        closeOverlay();
        const foe = C.makeClanRaiderEnemy(c, ck, state.rng);
        startBattle(foe, { title: `Clan Defense · ${sp.name}` }, outcome => {
          const res = E.resolveClanCrisis(c, "personal", outcome === "win", state.rng);
          logMessages(res); toast(res); renderProfile(); save();
        });
      }, { primary: true });
      cg.mk("Dispatch Clan Retainers 族兵退敌", lock("crisis_retainers") ? `🔒 ${lock("crisis_retainers")}` : `Clan Martial Power ${E.clanMartialPower(c)}`, () => {
        const res = E.resolveClanCrisis(c, "retainers", null, state.rng);
        logMessages(res); toast(res); renderProfile(); save(); openClanHall("Overview");
      }, { disabled: !!lock("crisis_retainers") });
    }

    const pacts = Object.values(clan.rivalClans || {}).filter(r => r.status === "marriage_pact").length;
    body.appendChild(infoRows([
      ["Clan Standing", `${tier[1]} (${tier[2]}) · ${clan.standing}`],
      ["Your Clan Rank", `${standing.name} (${standing.cn})${standing.crownHeir ? ` · ${standing.note}` : ""} · ${clan.contribution || 0} contribution`, "clanRank"],
      ...(head && !head.isPlayer ? [["Head of House", `${head.name} · ${D.clanRankName(4, head.person.sex)}${head.kin ? ` (your ${head.kin})` : ""}${head.sovereign ? " · Imperial Sovereign" : ""}`]]
        : !head && E.isImperialHouse(c) && c.world?.throneVacant ? [["Head of House", "Vacant — the headship passes with the Dragon Throne"]] : []),
      ["Compound & Seat", `${hall.name} · ${seat ? seat.name : "Home Village"}`],
      ["Clan Treasury & Power", `${clan.wealth} 💎 treasury · Martial Power ${E.clanMartialPower(c)}`],
      ...(c.clan?.territory?.length ? [["Estate income", "+" + houseRevenue(c) + " 💎 to treasury per year"]] : []),
      ["Yearly Tribute", `+${tier[4]} 💎  +${tier[5]} 🌿${pacts ? ` (+${pacts * 15} 💎 alliances)` : ""}${c.statePreceptor ? " (+20 💎 国师)" : ""}`],
      ["Kinsmen / Vault / Manuals", `${clan.kinsmen.filter(k => k.alive).length} kin · ${clan.vault.length}/${hall.vaultCap} heirlooms · ${clan.manuals.length} scriptures`],
      ["Ancestral Spirit-Array 宗祠灵阵", clan.hallTier >= 1 ? `+${Math.round(E.clanSpeedBonus(c) * 100)}% cultivation · +${(E.clanBreakBonus(c) * 100).toFixed(1)}% breakthrough` : "dormant — raise a Timber Lineage Hall"],
    ]));

    const arr = E.clanArrayStatus(c);
    const ag = leafGrid(body);
    ag.mk("Cultivate in Ancestral Array 宗祠灵阵修行", arr.ok ? `×${arr.mult.toFixed(2)} Focused Cultivation Qi (includes talent) · +2 Dao Heart · +4 contribution` : `🔒 ${arr.reason}`,
      () => deedResult("cult", () => E.clanArrayCultivate(c, state.rng), () => openClanHall("Overview")),
      { full: true, primary: arr.ok, disabled: !arr.ok, deed: "cult", splash: "deed_clan" });

    const g = leafGrid(body);
    const promo = E.clanPromotionStatus(c);
    if (promo.next) {
      const missing = promo.reqs.filter(r => !r.ok).map(r => r.label).join(", ");
      g.mk(`Seek Promotion 晋升 → ${D.clanRankName(promo.next.rank, c.sex)}`, promo.ready ? `${promo.next.cn} · ${promo.next.blurb}` : `needs ${missing}`,
        () => { const r = E.promoteClanRank(c); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Overview"); },
        { full: true, primary: promo.ready, disabled: !promo.ready });
    }
    const canWorship = clan.lastWorshipAge !== c.age && !lock("worship");
    g.mk("Ancestral Shrine Worship 祭祖祈福", canWorship ? "interactive ritual · +standing, +Dao Heart & bloodline" : "already worshipped this year", () => startClanRitualMini("worship"), { primary: canWorship, disabled: !canWorship });
    const awakeCd = 5 - (c.age - (clan.lastAwakeningAge ?? -99));
    const awakeLock = lock("hostClanAwakening");
    const canAwake = !awakeLock && awakeCd <= 0 && (clan.wealth + c.spiritStones) >= 80;
    g.mk("Coming-of-Age Trial 开灵大典", awakeLock ? `🔒 ${awakeLock}` : awakeCd > 0 ? `opens in ${awakeCd} yr` : "80 💎 · interactive ceremony · discover Clan Prodigy", () => startClanRitualMini("awakening"), { disabled: !canAwake });

    const aided = clan.lastAided === c.age;
    g.mk("Remit Stones 资助", aided ? "already aided this year" : "60 stones · +16 standing & contribution", () => { const r = E.clanAction(c, "remit"); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Overview"); }, { disabled: aided || c.spiritStones < 60, splash: "deed_clan" });
    const rebuildLock = lock("rebuild");
    g.mk("Rebuild House 重振", rebuildLock ? `🔒 ${rebuildLock}` : aided ? "already aided this year" : "150 stones · +30 standing & +prosperity", () => { const r = E.clanAction(c, "rebuild"); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Overview"); }, { disabled: aided || !!rebuildLock || c.spiritStones < 150, splash: "deed_clan" });

    const drawLock = lock("drawClanTreasury");
    const canDraw = !drawLock && clan.lastDrawAge !== c.age && (clan.wealth || 0) >= 40;
    g.mk("Draw Treasury Stipend 支取族库", drawLock ? `🔒 ${drawLock}` : clan.lastDrawAge === c.age ? "already drew this year" : `take 30% (${Math.max(20, Math.floor((clan.wealth || 0) * 0.3))} 💎) · −6 standing`, () => { const r = E.drawClanTreasury(c); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Overview"); }, { disabled: !canDraw });
    g.mk("Patrol Ancestral Borders 巡护族地", c.realm < 2 ? "needs Realm 2+" : aided ? "already aided this year" : "+22 standing & contribution · +5 karma", () => { const r = E.clanAction(c, "patrol"); logMessages(r); toast(r); renderProfile(); save(); openClanHall("Overview"); }, { disabled: aided || c.realm < 2 });
    g.mk("Imperial Court 朝堂", `${E.nobilityRankName(c)} · peerage, fief & decrees`, () => openNobilityCourt("Court"), { full: true, splash: "deed_nobility" });

    if (clan.ancestralTablets.length) {
      body.appendChild(el("div", "section-h", `Ancestral Tablets 祖宗牌位 (${clan.ancestralTablets.length})`));
      for (const tb of clan.ancestralTablets.slice(-5).reverse()) {
        body.appendChild(el("p", "note", `✦ <b>${escapeHtml(tb.name)}</b> — ${escapeHtml(tb.title)} (${D.REALMS[tb.realm]?.[0] || "Mortal"} · Gen ${tb.generation})`));
      }
    }
    sheetBack(() => openPeople("Family"));
  });
}

function startClanRitualMini(mode = "worship") {
  const c = state.c;
  state.clanMini = MG.createClanRitualTrial(c, state.rng, mode);
  renderClanRitualMini();
}
function finishClanRitualMini(expectedTrial, useSummary = true) {
  const T = state.clanMini, c = state.c;
  if (!T || T !== expectedTrial) return;
  const mode = T.mode;
  const sum = useSummary ? MG.clanRitualSummary(T) : {};
  state.clanMini = null;
  closeOverlay();
  const res = mode === "awakening"
    ? E.hostClanAwakening(c, state.rng, sum)
    : E.ancestralWorship(c, state.rng, sum);
  logMessages(res); toast(res); renderProfile(); save(); openClanHall("Overview");
}
function renderClanRitualMini() {
  const T = state.clanMini;
  if (!T) return;
  const sum = MG.clanRitualSummary(T);
  const aura = T.auras[Math.min(T.step, T.auras.length - 1)];
  openOverlay(T.mode === "awakening" ? "Clan Awakening Ceremony 开灵大典" : "Ancestral Shrine Ritual 祭祖共鸣", body => {
    const card = el("div", "mg-card mg-relic");
    const glow = { still: "#a8d8ff", crimson: "#ff7e8d", jade: "#74dcb4" }[aura.key] || "#f6cc70";
    card.innerHTML = `<div class="mg-head">
        <div><div class="mg-title">${T.done ? `Ceremony Complete · ${escapeHtml(sum.rating)}` : `Incense ${T.step + 1}/3 · ${escapeHtml(aura.name)}`}</div>
        <div class="mg-sub">${T.done ? `Resonance ${T.score}/6 ✦` : `${escapeHtml(aura.cn)} · Hall Tier ${T.hallTier}`}</div></div>
        <span class="mg-badge">${T.score}/6 ✦</span>
      </div>
      <div class="mg-stage">
        <svg class="mg-svg" viewBox="0 0 220 84" aria-hidden="true">
          <rect x="86" y="14" width="48" height="54" rx="4" fill="#1d1822" stroke="${glow}" stroke-width="2"/>
          <text x="110" y="47" text-anchor="middle" fill="${glow}" font-size="18">祖</text>
          <rect x="64" y="68" width="92" height="8" rx="2" fill="#2c2432" stroke="#d8b26e" stroke-width="1.2"/>
          <path d="M96 68 Q94 48 100 34 M110 68 Q112 44 108 26 M124 68 Q126 50 120 36" fill="none" stroke="${glow}" stroke-width="1.4" opacity=".6"/>
        </svg>
      </div>
      <p class="mg-telegraph">${escapeHtml(T.done ? T.msg : aura.hint)}</p>`;
    body.appendChild(card);
    if (!T.done) {
      const g = el("div", "menu-grid");
      for (const off of MG.CLAN_RITUAL_OFFERINGS) {
        const b = el("button", "mbtn full");
        b.innerHTML = `${escapeHtml(off.name)} (${escapeHtml(off.cn)})<small>${escapeHtml(off.desc)}</small>`;
        b.onclick = () => { MG.actClanRitual(T, off.key); renderClanRitualMini(); };
        g.appendChild(b);
      }
      body.appendChild(g);
      const quick = el("button", "mbtn full");
      quick.innerHTML = "Quick Ceremony<small>complete immediately at standard blessing</small>";
      quick.onclick = () => finishClanRitualMini(T, false);
      body.appendChild(quick);
      if (T.step === 0) sheetBack(() => { state.clanMini = null; openClanHall("Overview"); });
    } else {
      const fin = el("button", "mbtn full primary");
      fin.innerHTML = T.mode === "awakening"
        ? `Test the Clan Youths 开灵启赋<small>${escapeHtml(sum.rating)} · +${12 + sum.bonusStanding} standing · +${Math.round(sum.prodigyBonus * 100)}% prodigy discovery</small>`
        : `Receive Ancestral Blessing 承接祖荫<small>${escapeHtml(sum.rating)} · +${sum.bonusStanding} standing · +${sum.bonusHeart} Dao Heart${sum.bonusPurity ? ` · +${sum.bonusPurity}% bloodline` : ""}</small>`;
      fin.onclick = () => finishClanRitualMini(T, true);
      body.appendChild(fin);
    }
  }, T.step === 0);
}

/* --- Secret Realm: a themed, multi-stage delve with carried wounds, signature
 *     hazards and a named guardian at its heart (see D.SECRET_REALMS). --- */
function doSecretRealm() {
  if (!ageAllows("secret") || !useAction()) return;
  const c = state.c; closeOverlay();
  const depth = 3 + Math.floor(state.rng.random() * 3); // 3-5 stages incl. guardian
  const omen = c.intel?.realmOmen;
  const theme = (omen && D.SECRET_REALM_BY_KEY[omen.theme]) || state.rng.choice(D.SECRET_REALMS);
  if (omen && c.intel) c.intel.realmOmen = null;
  const rivals = E.centennialDelveRivals(c);
  state.realmRun = { theme: theme.key, depth, idx: 0, hpFrac: 1, element: theme.element, omened: !!omen, centennialRivals: rivals.map(r => r.nid) };
  logMessages([
    `You step through a shimmering rift into the ${C.elementIcon(theme.element)} ${theme.name} (${theme.cn}) — ${theme.blurb} The qi here is thick as honey, and the danger thicker still.`,
    ...(omen ? [`✦ The Heavenly Secrets Pavilion's omen rings true — you walk prepared for ${theme.guardian}'s ${theme.element} wards.`] : []),
    ...(rivals.length ? [`✦ Centennial Secret Realm Opening (古秘境开启): ${rivals.length} rival prodigies from across the realm have entered alongside you!`] : []),
  ]);
  realmStage();
}
const realmTheme = () => D.SECRET_REALM_BY_KEY[state.realmRun && state.realmRun.theme] || D.SECRET_REALMS[0];
function realmStage() {
  const c = state.c, R = state.realmRun, theme = realmTheme();
  if (R.idx >= R.depth) { realmComplete(); return; }
  const stageNo = R.idx + 1, last = R.idx === R.depth - 1;
  if (last) {
    const guardian = C.makeBoss(c, state.rng, { name: theme.guardian, factor: 1.4 + state.rng.random() * 0.2, element: theme.element, factorMult: worldDanger(c) });
    logMessages([`Stage ${stageNo}/${R.depth} — ${guardian.name} bars the inner sanctum!`]);
    startBattle(guardian, { title: `${theme.name} · Guardian`, map: "realm", element: theme.element, startHpFrac: R.hpFrac }, o => realmAfterBattle(o));
    return;
  }
  const roll = state.rng.random();
  // During a Centennial Secret Realm Opening, encounter a named rival cultivator inside the ruins!
  if (R.centennialRivals?.length && roll < 0.30) {
    const nid = R.centennialRivals.shift();
    const rival = E.npcByNid(c, nid);
    if (rival && rival.alive) {
      const enemy = C.makeEnemyFromNpc(c, rival, state.rng, { reward: (c.realm + 1) * 10 });
      logMessages([`Stage ${stageNo}/${R.depth} — Amid the broken pillars you cross paths with ${rival.name} (${E.npcRealmName(rival)}), vying for the same heritage!`]);
      startBattle(enemy, { title: `${theme.name} · Rival Clash`, map: "realm", element: rival.element || theme.element, startHpFrac: R.hpFrac }, o => realmAfterBattle(o));
      return;
    }
  }
  if (roll < 0.55) {
    const enemy = C.makeEnemy(c, state.rng, { kind: theme.kind || undefined, name: state.rng.choice(theme.foes), element: theme.element, factor: 0.8 + R.idx * 0.15, factorMult: worldDanger(c) });
    logMessages([`Stage ${stageNo}/${R.depth} — ${D.withIndef(enemy.name)} lurks in the mist.`]);
    startBattle(enemy, { title: `${theme.name} · Stage ${stageNo}`, map: "realm", element: theme.element, startHpFrac: R.hpFrac }, o => realmAfterBattle(o));
  } else if (roll < 0.80) {
    logMessages([`Stage ${stageNo}/${R.depth} —`].concat(realmFortune(c)));
    R.idx++;
    realmPrompt();
  } else {
    logMessages([`Stage ${stageNo}/${R.depth} —`].concat(realmHazard(c)));
    R.idx++;
    if (!c.alive) { state.realmRun = null; renderProfile(); checkDeath(); return; }
    realmPrompt();
  }
}
function realmAfterBattle(outcome) {
  const c = state.c, R = state.realmRun;
  if (!c.alive) { state.realmRun = null; renderProfile(); checkDeath(); return; }
  if (outcome !== "win") { logMessages(["You withdraw from the realm with the spoils you have."]); realmEnd(); return; }
  // A brief breather between stages, but wounds still carry forward.
  R.hpFrac = Math.min(1, Math.max(0.12, c.hp / c.maxHp) + 0.25);
  R.idx++;
  if (R.idx >= R.depth) realmComplete();
  else realmPrompt();
}
// Fortune-rooms, biased toward whatever bounty this realm is known for.
function realmFortune(c) {
  const rng = state.rng, theme = realmTheme(), R = state.realmRun;
  const w = { treasure: 3, herb: 2.5, pill: 2, spring: 2, insight: 2 };
  if (theme.fortune && w[theme.fortune] != null) w[theme.fortune] *= 2.4;
  const keys = Object.keys(w);
  const pick = rng.choices(keys, keys.map(k => w[k]));
  if (pick === "treasure") return E.acquireArtifact(c, E.randomArtifact(c, rng, null, { element: theme.element || null, slot: theme.rewardSlot || null }));
  if (pick === "herb") { const h = rng.randint(5, 12) + c.realm; c.herbs += h; return [`a grove of spirit herbs — you harvest ${h}.`]; }
  if (pick === "pill") { c.pills += rng.randint(1, 3); return ["a dusty pill cache, still potent."]; }
  if (pick === "spring") { c.hp = c.maxHp; if (R) R.hpFrac = 1; return ["a tranquil spirit spring — you bathe and recover fully."]; }
  c.qi += E.qiToNext(c) * 0.5; return ["an ancient dao inscription — insight floods you and your qi surges."];
}
// A signature peril between stages: it wounds (carrying into later fights) but
// never kills outright — you can always withdraw. Some hazards hide a boon.
function realmHazard(c) {
  const rng = state.rng, theme = realmTheme(), R = state.realmRun;
  if ((c.arraySkill || 0) >= 10 && E.disarmRuinHazard(c, rng, 25)) {
    const herbs = rng.randint(2, 5);
    c.herbs += herbs;
    c.qi += E.qiToNext(c) * 0.14;
    return [`✦ Your Formation Mastery (阵道 ${Math.round(c.arraySkill)}) reads the ancient ward-lines — you invert the ${theme.hazard} trap, siphoning its qi and claiming ${herbs} untouched spirit herbs!`];
  }
  const ph = D.physEffect(c);
  const wound = frac => { R.hpFrac = Math.max(0.08, (R.hpFrac || 1) - frac); c.hp = Math.max(1, Math.round(c.maxHp * R.hpFrac)); };
  const dodged = rng.random() < clampN(0.25 + c.luck / 360 + c.soul / 500, 0, 0.85);
  switch (theme.hazard) {
    case "blades":
      if (dodged) return ["a corridor of flying swords — you weave through the steel rain untouched."];
      wound(rng.uniform(0.12, 0.20)); return ["a corridor of flying swords scythes from the walls — they score you bloody before you break clear."];
    case "flood":
      if (rng.random() < 0.4) { c.qi += E.qiToNext(c) * 0.3; return ["the halls flood with living water — you ride the surge to a hidden chamber, qi roaring."]; }
      wound(rng.uniform(0.10, 0.16)); return ["a wall of black water crashes down the corridor and batters you against the stone."];
    case "miasma": {
      const cursed = (c.karma || 0) < -20;
      if (!cursed && dodged) return ["devil-whispers claw at your dao heart — but your will holds, and the miasma parts before you."];
      wound(rng.uniform(0.10, cursed ? 0.22 : 0.16)); return [`a tide of soul-rending miasma washes over you${cursed ? "; your sin-heavy karma draws it like a wound" : ""} — your meridians sear.`];
    }
    case "frost":
      if (D.physiqueElements(c).includes("Fire") || dodged) return ["a killing cold floods the cavern — your qi burns warm against it, and you press on unbowed."];
      wound(rng.uniform(0.10, 0.16)); return ["a glacial wind howls through the cave; frost gnaws into your bones before you warm your meridians."];
    case "flame":
      if (ph.burnImmune || dodged) return ["a gout of furnace-fire roars across the hall — it breaks harmlessly around you."];
      wound(rng.uniform(0.12, 0.18)); return ["the furnaces flare without warning; spirit-flame washes over you and blackens your robes."];
    case "thunder":
      c.qi += E.qiToNext(c) * 0.25;
      if (dodged) return ["heaven's lightning judges the tier — you bear it, and the searing insight quickens your qi."];
      wound(rng.uniform(0.10, 0.15)); return ["a lattice of lightning arcs down the pagoda — it scorches you, yet the heaven-fire leaves hard-won insight in its wake."];
    case "pollen":
      if (rng.random() < 0.55) { const h = rng.randint(4, 9) + c.realm; c.herbs += h; return [`a drift of luminous spirit-pollen — you gather ${h} rare herbs from the bloom.`]; }
      wound(rng.uniform(0.08, 0.14)); return ["a cloud of narcotic pollen bursts from a flower-demon's bloom; you reel, poisoned, before holding your breath."];
    case "quake":
      if (rng.random() < 0.35) return E.acquireArtifact(c, E.randomArtifact(c, rng, null, { element: theme.element, slot: theme.rewardSlot || null }));
      wound(rng.uniform(0.10, 0.18)); return ["the treasury heaves and collapses; falling jade and stone hammer down before you steady the ground."];
    default:
      wound(rng.uniform(0.08, 0.14)); return ["a sudden peril of the realm tests you, and you stagger through it."];
  }
}
function realmPrompt() {
  const R = state.realmRun;
  openOverlay("Secret Realm", body => {
    body.appendChild(el("p", "note", `You have cleared ${R.idx} of ${R.depth} stages. Press deeper for richer spoils — or withdraw now and keep what you hold.`));
    const deeper = el("button", "mbtn full primary"); deeper.innerHTML = "Press Deeper<small>greater danger, greater reward</small>";
    deeper.onclick = () => { closeOverlay(); realmStage(); };
    body.appendChild(deeper);
    const out = el("button", "mbtn full"); out.innerHTML = "Withdraw with Your Spoils<small>end the delve safely</small>";
    out.onclick = () => { closeOverlay(); logMessages(["You retrace your steps and leave the realm, spoils in hand."]); realmEnd(); };
    body.appendChild(out);
  }, false);
}
function realmComplete() {
  const c = state.c, R = state.realmRun, theme = realmTheme();
  const stones = (c.realm + 2) * state.rng.randint(15, 30);
  c.spiritStones += stones; c.reputation += 5;
  const lines = [`✦ You conquer the ${theme.name} (${theme.cn}) to its very heart! (+${stones} spirit stones, +5 reputation)`];
  if (c.sectKey) { c.contribution += 80; lines.push("  Your charted findings earn +80 sect contribution."); }
  // The guardian hoarded the realm's own treasure — a guaranteed themed relic,
  // its grade rising with how deep the delve ran.
  const grade = R.depth >= 5 ? "Heaven" : R.depth >= 4 ? "Earth" : null;
  lines.push("  From the guardian's hoard:");
  for (const m of E.acquireArtifact(c, E.randomArtifact(c, state.rng, grade, { element: theme.element, slot: theme.rewardSlot || null }))) lines.push(m);
  if (state.rng.random() < 0.5) for (const m of realmFortune(c)) lines.push("  " + m);
  const title = "Secret Realm Delver";
  if (!c.titles.includes(title)) { c.titles.push(title); c.log.push([c.age, `Conquered the ${theme.name}.`]); lines.push(`  ✦ You earn the title: ${title}!`); }
  // Plumbing the heart of an ancient realm can lodge a dead power's memory-shard
  // in your sea of consciousness — arming a years-long Sealed Will arc.
  if (c.realm >= 3 && E.armArc(c, "sealedwill", state.rng, 0.22)) lines.push("  ✦ Something in the inner sanctum looked back at you. A cold, watchful something has followed you out...");
  lines.push(...E.recordRealmClear(c, theme.key, state.rng));   // may surface a lost breathing scripture (Tier 2-5)
  logMessages(lines);
  realmEnd();
}
function realmEnd() { state.realmRun = null; endActivityYear(); }
function doTournament() {
  const c = state.c; if (!c.alive || !c.sectKey) return;
  if (!ageAllows("tournament") || !useAction()) return;
  closeOverlay();
  state.tourney = { round: 1, max: 4, won: 0 };
  logMessages([`⚑ The ${E.sectName(c)} grand tournament begins — 16 disciples enter the ring.`]);
  tourneyRound();
}
function tourneyRound() {
  const c = state.c, t = state.tourney;
  const remaining = 16 / Math.pow(2, t.round - 1);
  const label = ({ 16: "Round of 16", 8: "Quarter-final", 4: "Semi-final", 2: "Final" })[remaining] || `Round ${t.round}`;
  const factor = 0.85 + t.round * 0.10;
  const enemy = remaining === 2
    ? C.makeBoss(c, state.rng, { name: "the Reigning Champion", factor: Math.max(1.2, factor + 0.25) })
    : C.makeEnemy(c, state.rng, { kind: "rogue", name: `${E.npcName(state.rng)} (rival disciple)`, factor });
  logMessages([`${label}: you step up against ${enemy.name}.`]);
  startBattle(enemy, { title: `Tournament · ${label}`, nonLethal: true, noSpoils: true }, (outcome) => {
    if (!state.c.alive) { renderProfile(); checkDeath(); return; }
    if (outcome === "win") {
      t.won++; t.round++;
      if (t.round > t.max) tourneyEnd(1, t.won);
      else { renderProfile(); save(); tourneyRound(); }
    } else tourneyEnd(remaining, t.won);
  });
}
function tourneyEnd(placement, won) {
  const c = state.c, rng = state.rng;
  const contribution = won * 40 + (placement === 1 ? 120 : 0);
  const rep = E.gainFame(c, won * 3 + (placement === 1 ? 20 : 0));   // glory before the sect, spread by your presence
  const stones = won * 15;
  c.contribution += contribution; c.spiritStones += stones;
  let title = null;
  for (const [cut, name] of D.TOURNAMENT_TITLES) if (placement <= cut) { title = name; break; }
  const lines = [`The tournament ends — you place in the top ${Math.max(1, placement)}.`,
    `Rewards: +${contribution} contribution, +${rep} reputation, +${stones} spirit stones.`];
  if (placement === 1) {
    c.pills += 3; c.breakthroughPills += 1; lines.push("As Champion you are awarded a Foundation Breakthrough Pill and 3 Qi-Gathering Pills!");
    // Crowned champion, you taste how sweet victory is — and how much sweeter
    // forbidden power would be. Arms the Demon-Path arc (the lure of the shortcut).
    if (c.realm >= 3 && E.armArc(c, "demonpath", rng, 0.18))
      lines.push("Flush with triumph, an ugly little thought takes root: that there are faster roads to power than this, for those willing to walk them.");
  }
  if (title) {
    const h = `Tournament ${title}`;
    if (!c.titles.includes(h)) c.titles.push(h);
    c.log.push([c.age, `Placed as ${title} in the ${E.sectName(c)} tournament.`]);
    lines.push(`✦ You earn the title: ${title}!`);
    if (placement === 1) lines.push(...E.maybeAwardEpithet(c, rng, { base: 0.4 }));
    if (placement <= 2 && !c.relationships.some(n => E.isCompanion(n) && n.alive) && rng.random() < 0.3 + c.charm / 400) {
      const npc = { name: E.freshNpcName(c, rng), sex: E.preferredPartnerSex(c, rng), role: "companion", affinity: 35, power: E.power(c) * rng.uniform(0.7, 1.3), alive: true };
      E.ensureNpcProfile(npc, rng);
      c.relationships.push(npc); lines.push(`Your brilliance in the arena catches the eye of ${npc.name}, who seeks you out afterward...`);
    }
  }
  logMessages(lines);
  state.tourney = null;
  endActivityYear();
}
/* ----------------------- tactical grid combat (战阵) --------------------- */
const GRID_INTRO = {
  ring: n => `The ring is drawn. ${n > 1 ? `${n} opponents face you` : "Your opponent faces you"} across the dueling ground — no terrain, no allies, only skill.`,
  arena: n => `You step into the arena. ${n > 1 ? `${n} foes` : "Your foe"} await amid the pillars.`,
  tribulation: () => `⚡ The Heavenly Tribulation descends upon the storm-blasted peak! Endure the lightning and disperse the cloud — there is no fleeing, and you stand alone.`,
  lair: n => `You breach the lair, black flame guttering in the dark. ${n > 1 ? `${n} horrors stir` : "The horror stirs"}.`,
  battlefield: n => `The lines clash across broken siege-ground — ${n > 1 ? `${n} foes` : "a champion"} before you.`,
  realm: n => `The secret realm warps to meet you — ${n > 1 ? `${n} guardians` : "a guardian"} bar the way.`,
  wilds: n => `⚔ ${n > 1 ? `A band of ${n} foes closes` : "A foe closes"} across the wilds. Place your steps, and let your arts find them.`,
};
const GC_MAPS = new Set(["ring", "arena", "tribulation", "lair", "battlefield", "realm", "wilds"]);
const GC_STATUS_META = {
  burn:    { label: "Burn",    tone: "bad" },
  bleed:   { label: "Bleed",   tone: "bad" },
  stun:    { label: "Stun",    tone: "warn" },
  weaken:  { label: "Weaken",  tone: "bad" },
  empower: { label: "Empower", tone: "good" },
  sunder:  { label: "Sunder",  tone: "warn" },
  counter: { label: "Counter", tone: "buff" },
  regen:   { label: "Regen",   tone: "good" },
};
const TERRAIN_SVG = {
  wall: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M3 30 9 11l6 4 6-9 7 8 5 16Z" fill="#2c3345" stroke="#535f7a" stroke-width="1.4" stroke-linejoin="round"/><path d="M9 11l4 19M21 6l-2 24M14 19l5-3" stroke="#6d7b99" stroke-width="1" opacity=".6"/><path d="M4 30h28" stroke="#181d2a" stroke-width="2"/></svg>`,
  rubble: `<svg viewBox="0 0 36 36" aria-hidden="true"><polygon points="6,26 12,17 19,22 15,29" fill="#323746" stroke="#5a6277" stroke-width="1.2"/><polygon points="18,27 23,19 30,24 27,30" fill="#292e3c" stroke="#525a6e" stroke-width="1.2"/><polygon points="13,15 18,10 24,14 20,19" fill="#3a4052" stroke="#66708a" stroke-width="1.1"/><circle cx="9" cy="14" r="1.4" fill="#5a6277"/><circle cx="28" cy="16" r="1.3" fill="#5a6277"/></svg>`,
  flame: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M18 5c5 6 9 10.5 9 16.2a9 9 0 1 1-18 0C9 15.8 13.5 11.4 15.2 9c.3 2.7 1.7 4 1.7 4C16.2 9.8 18 5 18 5Z" fill="rgba(224,116,108,.48)" stroke="#f09a7a" stroke-width="1.2" stroke-linejoin="round"/><path d="M18 15c2.6 3 4.2 5.2 4.2 8a4.2 4.2 0 1 1-8.4 0c0-2.8 1.6-5 4.2-8Z" fill="rgba(245,204,122,.72)"/></svg>`,
  chasm: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M4 11 12 9 19 14 28 8 33 12 29 26 21 23 14 29 6 24Z" fill="#04060b" stroke="#39445e" stroke-width="1.2" stroke-linejoin="round"/><path d="M9 14 15 18 24 14M12 22 19 19 26 22" stroke="#1e273c" stroke-width="1.1" fill="none"/></svg>`,
  thicket: `<svg viewBox="0 0 36 36" aria-hidden="true"><path d="M18 30V11M12 29c0-7 2-12 6-16M24 29c0-7-2-12-6-16" stroke="#4da380" stroke-width="1.5" fill="none" stroke-linecap="round"/><path d="M18 11c-5 0-9-3-10-6 4 0 8 2 10 6Zm0 0c5 0 9-3 10-6-4 0-8 2-10 6Zm-1 8c-5-.5-8.5-3-10-5.5 4.2.3 8 2.2 10 5.5Zm2 0c5-.5 8.5-3 10-5.5-4.2.3-8 2.2-10 5.5Z" fill="rgba(116,220,180,.36)" stroke="#74dcb4" stroke-width="1"/></svg>`,
  spring: `<svg viewBox="0 0 36 36" aria-hidden="true"><ellipse cx="18" cy="22" rx="12" ry="6.5" fill="rgba(127,182,232,.22)" stroke="#7fb6e8" stroke-width="1.3"/><ellipse cx="18" cy="22" rx="6.8" ry="3.4" fill="rgba(154,218,248,.22)" stroke="#b3dcfa" stroke-width="1"/><path d="M13 13c0-2 1.2-3.5 1.2-5M18 12c0-2.5 1.4-4 1.4-6M23 14c0-1.8 1-3 1-4.5" stroke="#a6d6fa" stroke-width="1.2" stroke-linecap="round" opacity=".8"/></svg>`,
};
function startGridBattle(spec, onDone) {
  const B = GC.createGridBattle(state.c, spec, state.rng);
  const intro = spec.intro || (GRID_INTRO[spec.map || "wilds"] || GRID_INTRO.wilds)(spec.enemies.length);
  B.feed.push(intro);
  const allNpcs = [...(state.c.relationships || []), ...(state.c.world?.npcs || [])];
  B.ui = {
    phase: "choose", skill: null, talisman: null,
    portraits: new Map(B.units.map(u => {
      if (u.side === "player") return [u, describePlayerPortrait(state.c)];
      if (u.kind === "beast" || u.kind === "tribulation" || u.kind === "puppet") return [u, null];
      if (u.side === "ally") {
        const npc = (state.c.relationships || []).find(n => n.name === u.name);
        return [u, describePortrait(npc || { name: u.name, role: "companion" })];
      }
      const def = spec.enemies.find(enemy => enemy.name === u.name);
      const npc = allNpcs.find(n => n.name === u.name);
      return [u, describePortrait({ ...def, ...npc, demonic: npc?.demonic || u.element === "Dark" })];
    })),
  };
  GC.advance(B);          // run any faster foes/allies until your turn (or a swift end)
  renderGridBattle(B, onDone);
}
function unitFallbackSvg(u) {
  if (u.kind === "tribulation") {
    return `<svg class="gc-fb-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2.5 6.5 13h5l-1 8.5L17.5 11h-5l1-8.5Z" fill="currentColor"/></svg>`;
  }
  if (u.kind === "beast") {
    return `<svg class="gc-fb-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9 7.5 4l3 3.2h3L16.5 4 19 9c1.2 2 1.2 5-.3 7.2L15 20h-6l-3.7-3.8C3.8 14 3.8 11 5 9Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="9.2" cy="11.5" r="1.2" fill="currentColor"/><circle cx="14.8" cy="11.5" r="1.2" fill="currentColor"/><path d="M9.5 15.6 12 17l2.5-1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  }
  return u.element ? `<span class="gc-fb-el">${C.elementIcon(u.element)}</span>` : icon(u.side === "player" ? "lotus" : "blade", { size: 18 });
}
function unitAvatarHtml(B, u, cls = "") {
  if (u.kind === "puppet") {
    return `<span class="gc-ava-puppet ${cls}">${itemIconHtml("puppet", "puppet_core", u.name, "gc-puppet-img")}</span>`;
  }
  const baseDesc = B.ui.portraits.get(u);
  if (baseDesc) {
    const hpRatio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    const liveDesc = {
      ...baseDesc,
      wounded: baseDesc.wounded || (u.hp > 0 && hpRatio <= 0.35),
      deceased: u.hp <= 0,
    };
    return renderDynamicPortrait(liveDesc, u.name, cls, { compact: true, noTitle: true });
  }
  return `<span class="gc-ava-fallback side-${u.side} kind-${u.kind || "unit"} ${cls}" aria-hidden="true">${unitFallbackSvg(u)}</span>`;
}
function groupedStatuses(u) {
  const byType = new Map();
  for (const s of u.statuses || []) {
    if (!GC_STATUS_META[s.type]) continue;
    const prev = byType.get(s.type) || 0;
    if ((s.turns || 0) > prev) byType.set(s.type, s.turns || 0);
  }
  return [...byType.entries()];
}
function statusPillsHtml(u) {
  const list = groupedStatuses(u);
  if (!list.length) return "";
  return `<div class="gc-pills">${list.map(([type, turns]) => {
    const m = GC_STATUS_META[type];
    const t = turns >= 50 ? "∞" : turns > 0 ? String(turns) : "";
    return `<span class="gc-pill st-${type} tone-${m.tone}" title="${m.label}${t ? ` (${t})` : ""}">${m.label}${t ? `<em>${t}</em>` : ""}</span>`;
  }).join("")}</div>`;
}
function statusPipsHtml(u) {
  const list = groupedStatuses(u);
  if (!list.length) return "";
  return `<div class="gc-tpips">${list.slice(0, 4).map(([type]) => `<i class="gc-tpip st-${type}" title="${GC_STATUS_META[type].label}"></i>`).join("")}</div>`;
}
function elementBadgeHtml(elName) {
  if (!elName) return "";
  return `<span class="gc-el-badge el-${escapeHtml(elName.toLowerCase())}">${C.elementIcon(elName)} ${escapeHtml(elName)}</span>`;
}
function buildRosterCard(B, u, kindCls) {
  const hpPct = u.alive ? Math.max(0, Math.min(100, Math.round(u.hp / u.maxHp * 100))) : 0;
  const shPct = u.alive && u.shield > 0 ? Math.max(5, Math.min(100, Math.round(u.shield / u.maxHp * 100))) : 0;
  const chip = el("div", `gc-unit-card ${kindCls}${u.alive ? "" : " dead"}${u === B.cur ? " cur-turn" : ""}${u.boss ? " is-boss" : ""}`);
  const shTxt = u.alive && u.shield > 0 ? `<span class="gc-sh-num">+${Math.round(u.shield)}</span>` : "";
  chip.innerHTML = `<div class="gc-uhead">
      ${unitAvatarHtml(B, u, "gc-roster-art")}
      <div class="gc-umeta">
        <div class="gc-uname-row"><span class="gc-uname">${escapeHtml(u.name)}</span>${elementBadgeHtml(u.element)}</div>
        <div class="gc-hp-wrap">
          <div class="gc-hp"><div class="gc-hp-fill" style="width:${hpPct}%"></div>${shPct > 0 ? `<div class="gc-shield-fill" style="width:${shPct}%"></div>` : ""}</div>
          <span class="gc-hp-num">${u.alive ? Math.max(0, Math.round(u.hp)) : 0}/${Math.round(u.maxHp)}${shTxt}</span>
        </div>
      </div>
    </div>${u.alive ? statusPillsHtml(u) : ""}`;
  return chip;
}
function renderGridBattle(B, onDone) {
  const c = state.c;
  const mapKey = GC_MAPS.has(B.opts.map) ? B.opts.map : "wilds";
  openOverlay(B.opts.title || "战阵 · Tactical Battle", body => {
    const allies = B.units.filter(u => u.side === "ally");
    const foes = B.units.filter(u => u.side === "enemy");

    // --- round & initiative order ribbon ---
    const turnbar = el("div", "gc-turnbar");
    const initList = (B.order && B.order.length ? B.order : B.units).filter(u => u.alive);
    const pipsHtml = initList.map(u => {
      const short = u.side === "player" ? "You" : u.name.replace(/^the /i, "").split(/\s+/)[0].slice(0, 8);
      return `<span class="gc-init-pip side-${u.side}${u === B.cur ? " active" : ""}" title="${escapeHtml(u.name)}">${unitAvatarHtml(B, u, "gc-init-art")}<em>${escapeHtml(short)}</em></span>`;
    }).join("");
    turnbar.innerHTML = `<span class="gc-round">Round <b>${B.round}</b></span><div class="gc-init-list" aria-label="Initiative order">${pipsHtml}</div>`;
    body.appendChild(turnbar);

    // --- allies & enemy roster strips ---
    const rosters = el("div", "gc-rosters" + (allies.length ? " has-allies" : ""));
    if (allies.length) {
      const allyWrap = el("div", "gc-roster gc-allies");
      allyWrap.appendChild(el("div", "gc-roster-tag", "Allies"));
      const allyCards = el("div", "gc-roster-cards");
      allies.forEach(a => allyCards.appendChild(buildRosterCard(B, a, "gc-ally")));
      allyWrap.appendChild(allyCards);
      rosters.appendChild(allyWrap);
    }
    const enemyWrap = el("div", "gc-roster gc-enemies");
    if (allies.length) enemyWrap.appendChild(el("div", "gc-roster-tag", "Foes"));
    const enemyCards = el("div", "gc-roster-cards");
    foes.forEach(f => enemyCards.appendChild(buildRosterCard(B, f, "gc-foe")));
    enemyWrap.appendChild(enemyCards);
    rosters.appendChild(enemyWrap);
    body.appendChild(rosters);

    for (const boss of foes.filter(f => f.alive && f.boss && (f.phase === 2 || f._charging))) {
      const warning = boss._charging ? `Boss Phase 2 · Charging Ultimate: ${boss.ultName}` : "Boss Phase 2";
      const banner = el("div", "gc-warning", `<strong>${escapeHtml(warning)}</strong><span>${escapeHtml(boss.name)}</span>`);
      banner.setAttribute("role", "status");
      body.appendChild(banner);
    }

    if (B.domain) {
      const domBanner = el("div", `gc-domain-banner domain-${escapeHtml(B.domain.key)}`, `<strong>道域 · ${escapeHtml(B.domain.name)} (${escapeHtml(B.domain.cn)})</strong><span>${B.domain.turns} round${B.domain.turns === 1 ? "" : "s"} left</span>`);
      domBanner.setAttribute("role", "status");
      body.appendChild(domBanner);
    }

    // --- the grid ---
    const reach = (!B.over && B.cur && B.cur.side === "player" && B.ui.phase === "choose" && !B.cur.moved) ? GC.reachable(B) : new Map();
    const targets = new Set(selectedGridTargets(B));
    const activeSkill = (B.ui.phase === "target" && B.ui.skill && !B.ui.talisman && !B.ui.array) ? B.ui.skill : null;
    const activeArray = (B.ui.phase === "target" && B.ui.array) ? B.ui.array : null;
    const grid = el("div", `gc-grid gc-map-${mapKey}${B.domain ? ` has-domain domain-${escapeHtml(B.domain.key)}` : ""}`);
    grid.style.gridTemplateColumns = `repeat(${GC.GW}, 1fr)`;
    const cellMap = new Map();
    const previewBar = (activeSkill || activeArray) ? el("div", "gc-preview-bar hidden") : null;
    let previewed = [];
    const clearAoePreview = () => {
      for (const node of previewed) node.classList.remove("aoe-preview", "push-preview", "push-hazard");
      previewed = [];
      if (previewBar) { previewBar.textContent = ""; previewBar.classList.add("hidden"); }
    };
    const showAoePreview = (tx, ty) => {
      clearAoePreview();
      if (!B.cur) return;
      if (activeArray) {
        const pv = GC.previewArray(B, activeArray, tx, ty);
        for (const [cx, cy] of pv.cells || []) {
          const node = cellMap.get(cx + "," + cy);
          if (node) { node.classList.add("aoe-preview"); previewed.push(node); }
        }
        const spec = D.BATTLE_ARRAY_BY_KEY[activeArray];
        if (previewBar && spec) {
          const names = (pv.targets || []).map(u => u.name);
          previewBar.textContent = `Array Preview · ${spec.name} (${spec.cn})${names.length ? `: covers ${names.join(", ")}` : ": 3×3 field"}`;
          previewBar.classList.remove("hidden");
        }
        return;
      }
      if (!activeSkill) return;
      const pv = GC.previewSkill(B, activeSkill, tx, ty);
      for (const [cx, cy] of pv.cells) {
        const node = cellMap.get(cx + "," + cy);
        if (node) { node.classList.add("aoe-preview"); previewed.push(node); }
      }
      const notes = [];
      for (const t of pv.targets) {
        const tags = [];
        if (t.flank) tags.push("Flanked +20%");
        if (t.elementMult > 1.05) tags.push(`×${t.elementMult.toFixed(2)}`);
        else if (t.elementMult < 0.95) tags.push("Resisted");
        if (t.pushTo) {
          const hits = Array.isArray(t.pushHits) && t.pushHits.length ? t.pushHits : (t.pushHit ? [t.pushHit] : []);
          const pnode = cellMap.get(t.pushTo.x + "," + t.pushTo.y);
          if (pnode) {
            pnode.classList.add("push-preview");
            if (hits.length) pnode.classList.add("push-hazard");
            previewed.push(pnode);
          }
          const hitNames = hits.map(h => h === "slam" ? "Wall Slam" : h === "flame" ? "Flame Scorch" : h === "chasm" ? "Chasm Brink" : h);
          tags.push(hitNames.length ? `Push → ${hitNames.join(" + ")}` : "Knockback");
        }
        notes.push(`${t.unit.name}${tags.length ? ` (${tags.join(" · ")})` : ""}`);
      }
      if (previewBar && notes.length) {
        previewBar.textContent = `Preview: ${notes.join(" · ")}`;
        previewBar.classList.remove("hidden");
      }
    };
    const turnEvents = Array.isArray(B.ui.turnEvents) ? B.ui.turnEvents : [];
    B.ui.turnEvents = [];
    const fxByCell = new Map();
    for (const ev of turnEvents) {
      if (ev.x == null || ev.y == null) continue;
      const k = ev.x + "," + ev.y;
      let text = null, cls = "fx-hit";
      if (ev.type === "hit" && ev.amount > 0) { text = `-${ev.amount}`; cls = "fx-hit"; }
      else if (ev.type === "slam" || ev.type === "scorch" || ev.type === "brink") { text = `${ev.type === "slam" ? "SLAM" : ev.type === "scorch" ? "BURN" : "BRINK"} -${ev.amount}`; cls = "fx-hazard"; }
      else if (ev.type === "dodge") { text = "EVADE"; cls = "fx-dodge"; }
      else if (ev.type === "heal" && ev.amount > 0) { text = `+${ev.amount}`; cls = "fx-heal"; }
      else if (ev.type === "shield" && ev.amount > 0) { text = `🛡+${ev.amount}`; cls = "fx-shield"; }
      else if (ev.kind === "bloodline_burst") { text = `✦ ${ev.label || "BURST"}`; cls = "fx-burst"; }
      else if (ev.kind === "swarm_strike") { text = `🪲 ${ev.label || "SWARM"}`; cls = "fx-swarm"; }
      if (text) fxByCell.set(k, { text, cls });
    }
    for (let y = 0; y < GC.GH; y++) for (let x = 0; x < GC.GW; x++) {
      const t = GC.terrainAt(B, x, y), u = GC.unitAtCell(B, x, y), k = x + "," + y;
      const arrHere = GC.arrayAtCell(B, x, y);
      const isReach = reach.has(k), isTarget = targets.has(k);
      const arrCls = arrHere ? ` has-array array-${(arrHere.kind || "trap")}` : "";
      const cell = el("div", "gc-cell t-" + t + arrCls + (isReach ? " reach" : "") + (isTarget ? " target" : ""));
      cellMap.set(k, cell);
      if (TERRAIN_SVG[t]) cell.appendChild(el("span", "gc-terr", TERRAIN_SVG[t]));
      if (arrHere) cell.appendChild(el("span", "gc-arr-rune", `${escapeHtml(arrHere.cn?.[0] || "阵")}`));
      if (u) {
        const hpPct = Math.max(0, Math.min(100, Math.round(u.hp / u.maxHp * 100)));
        const shPct = u.shield > 0 ? Math.max(6, Math.min(100, Math.round(u.shield / u.maxHp * 100))) : 0;
        const tok = el("div", "gc-token side-" + u.side + (u === B.cur ? " active" : "") + (u.boss ? " boss" : ""));
        tok.title = `${u.name} (${Math.max(0, Math.round(u.hp))}/${Math.round(u.maxHp)} HP${u.shield > 0 ? `, +${Math.round(u.shield)} Shield` : ""})`;
        tok.innerHTML = `<span class="gc-tok-inner">${unitAvatarHtml(B, u, "gc-tok-art")}</span>${statusPipsHtml(u)}`
          + `<div class="gc-thp"><i class="gc-thp-fill" style="width:${hpPct}%"></i>${shPct > 0 ? `<i class="gc-tshield-fill" style="width:${shPct}%"></i>` : ""}</div>`;
        cell.appendChild(tok);
      }
      if (fxByCell.has(k)) {
        const fx = fxByCell.get(k);
        cell.appendChild(el("span", `gc-fx ${fx.cls}`, escapeHtml(fx.text)));
      }
      if (isReach || isTarget) {
        cell.tabIndex = 0;
        cell.setAttribute("role", "button");
        cell.setAttribute("aria-label", isTarget ? `Target cell ${x + 1}, ${y + 1}${u ? ` (${u.name})` : ""}` : `Move to ${x + 1}, ${y + 1}`);
        cell.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCellTap(B, x, y, onDone); } };
      }
      if (isTarget && (activeSkill || activeArray)) {
        cell.addEventListener("mouseenter", () => showAoePreview(x, y));
        cell.addEventListener("focus", () => showAoePreview(x, y));
        cell.addEventListener("mouseleave", clearAoePreview);
        cell.addEventListener("blur", clearAoePreview);
      }
      cell.onclick = () => onCellTap(B, x, y, onDone);
      grid.appendChild(cell);
    }
    grid.addEventListener("mouseleave", clearAoePreview);
    body.appendChild(grid);
    if (previewBar) body.appendChild(previewBar);
    const terrain = { wall: "wall", rubble: "slow", flame: "burns", chasm: "impassable", thicket: "cover", spring: "restores Qi" };
    const present = [...new Set(B.cells)];
    const legendItems = present.filter(key => TERRAIN_SVG[key]).map(key => `<span class="gc-leg-item"><span class="gc-leg-ico">${TERRAIN_SVG[key]}</span>${terrain[key]}</span>`);
    if (legendItems.length) body.appendChild(el("div", "gc-legend", legendItems.join("")));

    // --- your status line ---
    const P = B.player;
    const pHpPct = Math.max(0, Math.min(100, Math.round(P.hp / P.maxHp * 100)));
    const pShPct = P.shield > 0 ? Math.max(4, Math.min(100, Math.round(P.shield / P.maxHp * 100))) : 0;
    const status = el("div", "gc-status");
    status.innerHTML = `<div class="gc-st-top">
        <div class="gc-st-id">${unitAvatarHtml(B, P, "gc-st-art")}<span class="gc-st-name">${escapeHtml(P.name)}</span>${elementBadgeHtml(P.element)}</div>
        <div class="gc-st-bars">
          <div class="gc-bar hp"><i style="width:${pHpPct}%"></i>${pShPct > 0 ? `<i class="gc-bar-shield" style="width:${pShPct}%"></i>` : ""}<b>${Math.max(0, Math.round(P.hp))}/${Math.round(P.maxHp)}${P.shield > 0 ? ` +${Math.round(P.shield)}` : ""}</b></div>
          <div class="gc-bar qi"><i style="width:${Math.round((P.qi || 0) / (P.maxQi || 1) * 100)}%"></i><b>⊙${Math.round(P.qi || 0)}</b></div>
        </div>
      </div>${statusPillsHtml(P)}`;
    body.appendChild(status);

    // --- feed ---
    const feed = el("div", "cbt-feed gc-feed");
    (B.feed || []).slice(-7).forEach(l => feed.appendChild(el("div", "line " + classify(l), escapeHtml(l))));
    body.appendChild(feed);

    // --- controls ---
    if (B.over) {
      const cont = el("button", "mbtn full primary");
      cont.innerHTML = `Continue<small>${B.outcome === "win" ? "victory!" : B.outcome === "lose" ? "defeat..." : B.outcome === "yield" ? "you yield" : "you withdraw"}</small>`;
      cont.onclick = () => { const sum = GC.finishGridBattle(B); closeOverlay(); logMessages(sum); if (B.outcome === "win") award("first_blood"); if (onDone) onDone(B.outcome); };
      body.appendChild(cont);
    } else if (B.cur && B.cur.side === "player") {
      if (B.ui.phase === "target") {
        const name = B.ui.talisman ? D.TALISMANS[B.ui.talisman].name : B.ui.immortalTalisman ? D.IMMORTAL_TALISMAN_BY_KEY[B.ui.immortalTalisman]?.name : B.ui.forbiddenArt ? D.FORBIDDEN_ART_BY_KEY[B.ui.forbiddenArt]?.name : B.ui.array ? D.BATTLE_ARRAY_BY_KEY[B.ui.array]?.name : B.ui.skill.name;
        const hint = activeArray ? `Choose a highlighted tile to anchor ${name} (3×3 field).` : B.ui.immortalTalisman ? `Choose a highlighted cell to loose ${name}.` : B.ui.forbiddenArt ? `Choose a highlighted foe for ${name} (cancelling spends no lifespan).` : activeSkill ? `Choose a highlighted square for ${name} — hover a tile to preview impact, flank, and knockback.` : `Choose a highlighted square for ${name}.`;
        body.appendChild(el("p", "note", escapeHtml(hint)));
        const cancel = el("button", "mbtn full"); cancel.innerHTML = "← Cancel"; cancel.onclick = () => { clearGridTarget(B); renderGridBattle(B, onDone); };
        body.appendChild(cancel);
      } else {
        body.appendChild(el("p", "note gc-hint", B.cur.moved ? "Choose an art (and its target), or end your turn." : "Tap a glowing square to move. Your movement art sets the range."));
        const livingFoes = foes.filter(f => f.alive);
        const foeElements = [...new Set(livingFoes.map(f => f.element).filter(Boolean))];
        const clearFoeEl = foeElements.length === 1 ? foeElements[0] : null;
        const acts = el("div", "cbt-actions gc-acts");
        for (const s of GC.playerSkills(c)) {
          const weaponLock = C.skillWeaponBlocked(c, s) ? C.weaponReqLabel(s) : "";
          const sh = GC.shapeOf(s), disabled = B.cur.acted || (B.player.qi || 0) < (s.qi || 0) || !!weaponLock;
          const baseTag = sh.self ? "self" : sh.shape === "blast" ? `blast r${sh.range}` : sh.shape === "line" ? `line ${sh.range}` : sh.range > 1 ? `ranged ${sh.range}` : "melee";
          const tag = sh.push ? `${baseTag} · push ${sh.push}` : baseTag;
          let matchup = "";
          if (clearFoeEl && (s.dmg || 0) > 0 && !sh.self) {
            const skEls = Array.isArray(s.elements) && s.elements.length ? s.elements : [s.element || B.player.element].filter(Boolean);
            const mult = skEls.length ? skEls.reduce((acc, el) => acc + C.elementMult(el, clearFoeEl), 0) / skEls.length : 1;
            if (mult > 1.05) matchup = `<span class="cs-matchup adv">▲ Advantage</span>`;
            else if (mult < 0.95) matchup = `<span class="cs-matchup res">▼ Resisted</span>`;
          }
          const b = el("button", "cbt-skill" + (disabled ? " off" : "") + (weaponLock ? " weapon-locked" : ""));
          b.disabled = disabled;
          if (weaponLock) b.title = `${weaponLock} equipped to use this art`;
          b.innerHTML = `<span class="cs-name">${techIconHtml(s)}${escapeHtml(s.name)}</span><span class="cs-desc">${escapeHtml(s.desc || "")}</span><span class="cs-foot"><span class="cs-cost">${s.qi ? "⊙" + s.qi : "free"} · ${tag}</span>${weaponLock ? `<span class="cs-weapon-lock">⚔ ${escapeHtml(weaponLock)}</span>` : matchup}</span>`;
          if (!disabled) b.onclick = () => onSkillPick(B, s, onDone);
          acts.appendChild(b);
        }
        body.appendChild(acts);
        const row = el("div", "gc-btnrow");
        const arcaneRow = el("div", "gc-btnrow gc-arcane-row");
        for (const key of D.TALISMAN_ORDER) {
          const count = c.talismans?.[key];
          if (!count) continue;
          const t = D.TALISMANS[key], targets = GC.talismanTargets(B, key);
          const b = el("button", "mbtn gc-item", `${itemIconHtml("talisman", key)}${escapeHtml(t.name)} ×${count}`);
          b.disabled = !targets.length;
          b.onclick = () => {
            if (t.kind === "attack" || t.kind === "bind") {
              B.ui.phase = "target";
              B.ui.talisman = key;
              renderGridBattle(B, onDone);
              return;
            }
            GC.playerTalisman(B, key);
            afterPlayer(B, onDone);
          };
          row.appendChild(b);
        }
        if ((c.healingPills || 0) > 0 && !B.cur.acted) { const pb = el("button", "mbtn"); pb.classList.add("gc-item"); pb.innerHTML = `${itemIconHtml("pill", "heal")} Healing pill ×${c.healingPills}`; pb.onclick = () => { GC.playerPill(B); afterPlayer(B, onDone); }; row.appendChild(pb); }
        for (const it of GC.availableImmortalTalismans(c)) {
          const targets = GC.immortalTalismanTargets(B, it.key);
          const cnt = c.immortalTalismans?.[it.key] || 0;
          const tb = el("button", "mbtn gc-item gc-domain-btn", `神符 · ${escapeHtml(it.name)} ×${cnt}`);
          tb.title = it.blurb;
          tb.disabled = B.cur.acted || !targets.length;
          tb.onclick = () => {
            if (it.kind === "aegis") {
              GC.playerImmortalTalisman(B, it.key);
              afterPlayer(B, onDone);
            } else {
              B.ui.phase = "target";
              B.ui.immortalTalisman = it.key;
              B.ui.skill = null; B.ui.talisman = null; B.ui.array = null;
              renderGridBattle(B, onDone);
            }
          };
          row.appendChild(tb);
        }
        for (const arr of GC.availableBattleArrays(c)) {
          const targets = GC.arrayTargets(B, arr.key);
          const count = c.battleArrays?.[arr.key] || 0;
          const ab = el("button", "mbtn gc-item", `${itemIconHtml("array", arr.key)} ${escapeHtml(arr.name)}${count > 0 ? ` ×${count}` : " (Qi)"}`);
          ab.disabled = B.cur.acted || !targets.length || (B.player.qi || 0) < (arr.qiCost || 0);
          ab.onclick = () => {
            B.ui.phase = "target";
            B.ui.array = arr.key;
            B.ui.skill = null;
            B.ui.talisman = null;
            renderGridBattle(B, onDone);
          };
          arcaneRow.appendChild(ab);
        }
        if (!B.domainUsed) {
          for (const dom of GC.availableDaoDomains(c)) {
            const db = el("button", "mbtn gc-item gc-domain-btn", `道域 · ${escapeHtml(dom.name)} (⊙${dom.qiCost})`);
            db.title = dom.desc;
            db.disabled = B.cur.acted || (B.player.qi || 0) < dom.qiCost;
            db.onclick = () => {
              GC.playerDomain(B, dom.key);
              B.ui.turnEvents = Array.isArray(B.lastEvents) ? B.lastEvents.slice() : [];
              clearGridTarget(B);
              renderGridBattle(B, onDone);
            };
            arcaneRow.appendChild(db);
          }
        }
        if (GC.canBloodlineBurst(B)) {
          const bl = D.BLOODLINE_BY_KEY[c.bloodline.key];
          const bb = el("button", "mbtn gc-item gc-burst-btn", `血脉 · ${escapeHtml(bl.burstName)}`);
          bb.title = `${bl.burstCn}: +${Math.round(bl.burstAtk * 100)}% atk, +${Math.round(bl.burstShield * 100)}% shield, +${bl.burstSpeed} move for 2 rounds`;
          bb.onclick = () => {
            GC.playerBloodlineBurst(B);
            B.ui.turnEvents = Array.isArray(B.lastEvents) ? B.lastEvents.slice() : [];
            renderGridBattle(B, onDone);
          };
          arcaneRow.appendChild(bb);
        }
        if (GC.canSwarmStrike(B)) {
          const ins = C.activeSpiritInsect(c);
          const sb = el("button", "mbtn gc-item gc-swarm-btn", `灵虫 · ${escapeHtml(ins?.spec?.name || "Swarm Strike")}`);
          sb.title = ins?.spec?.passiveDesc || "Unleash your Spirit-Insect Swarm (once per battle)";
          sb.onclick = () => {
            GC.playerSwarmStrike(B);
            B.ui.turnEvents = Array.isArray(B.lastEvents) ? B.lastEvents.slice() : [];
            renderGridBattle(B, onDone);
          };
          arcaneRow.appendChild(sb);
        }
        for (const fa of GC.availableForbiddenArts(B)) {
          const needsTarget = fa.kind === "drain" || fa.kind === "nuke";
          const fTargets = needsTarget ? GC.forbiddenArtTargets(B, fa.key) : [true];
          const fb = el("button", "mbtn gc-item gc-forbid-btn", `禁忌 · ${escapeHtml(fa.name)}`);
          fb.title = `${fa.cn}: −${fa.lifeCost} yr lifespan, +${fa.hazeCost} Haze — ${fa.blurb}`;
          fb.disabled = B.cur.acted || !fTargets.length;
          fb.onclick = () => {
            if (needsTarget) {
              B.ui.phase = "target";
              B.ui.forbiddenArt = fa.key;
              B.ui.skill = null; B.ui.talisman = null; B.ui.immortalTalisman = null; B.ui.array = null;
              renderGridBattle(B, onDone);
              return;
            }
            GC.playerForbiddenArt(B, fa.key);
            if (B.over) { B.ui.turnEvents = Array.isArray(B.lastEvents) ? B.lastEvents.slice() : []; renderGridBattle(B, onDone); }
            else afterPlayer(B, onDone);
          };
          arcaneRow.appendChild(fb);
        }
        if (B.canFlee) { const wb = el("button", "mbtn"); wb.innerHTML = "Withdraw"; wb.onclick = () => { const r = GC.playerWithdraw(B); if (r.fled) renderGridBattle(B, onDone); else afterPlayer(B, onDone); }; row.appendChild(wb); }
        const eb = el("button", "mbtn primary"); eb.innerHTML = "End Turn"; eb.onclick = () => afterPlayer(B, onDone, false); row.appendChild(eb);
        body.appendChild(row);
        if (arcaneRow.children.length) {
          const aw = el("div", "gc-arcane-wrap");
          aw.appendChild(el("div", "gc-arcane-label", "Arcane Powers 秘法"));
          aw.appendChild(arcaneRow);
          body.appendChild(aw);
        }
      }
    }
    feed.scrollTop = feed.scrollHeight;
  }, false);
}
function selectedGridTargets(B) {
  if (B.over || B.cur?.side !== "player" || B.ui.phase !== "target") return [];
  if (B.ui.talisman) return GC.talismanTargets(B, B.ui.talisman);
  if (B.ui.immortalTalisman) return GC.immortalTalismanTargets(B, B.ui.immortalTalisman);
  if (B.ui.forbiddenArt) return GC.forbiddenArtTargets(B, B.ui.forbiddenArt);
  if (B.ui.array) return GC.arrayTargets(B, B.ui.array);
  return B.ui.skill ? GC.skillTargets(B, B.ui.skill) : [];
}
function clearGridTarget(B) {
  B.ui.phase = "choose";
  B.ui.skill = null;
  B.ui.talisman = null;
  B.ui.immortalTalisman = null;
  B.ui.forbiddenArt = null;
  B.ui.array = null;
}
function onCellTap(B, x, y, onDone) {
  if (B.over || !B.cur || B.cur.side !== "player") return;
  if (B.ui.phase === "choose" && !B.cur.moved) {
    if (GC.reachable(B).has(x + "," + y)) { GC.playerMove(B, x, y); renderGridBattle(B, onDone); }
  } else if (selectedGridTargets(B).includes(x + "," + y)) {
    if (B.ui.array) {
      GC.playerArray(B, B.ui.array, x, y);
      // playerArray advances initiative itself and populates B.lastEvents.
      B.ui.turnEvents = Array.isArray(B.lastEvents) ? B.lastEvents.slice() : [];
      clearGridTarget(B);
      renderGridBattle(B, onDone);
      return;
    }
    if (B.ui.talisman) GC.playerTalisman(B, B.ui.talisman, x, y);
    else if (B.ui.immortalTalisman) GC.playerImmortalTalisman(B, B.ui.immortalTalisman, x, y);
    else if (B.ui.forbiddenArt) GC.playerForbiddenArt(B, B.ui.forbiddenArt, x, y);
    else GC.playerAct(B, B.ui.skill, x, y);
    afterPlayer(B, onDone);
  }
}
function onSkillPick(B, skill, onDone) {
  const sh = GC.shapeOf(skill);
  if (sh.self) { GC.playerAct(B, skill); afterPlayer(B, onDone); }
  else { B.ui.phase = "target"; B.ui.skill = skill; renderGridBattle(B, onDone); }
}
// After the player has acted (or ended their turn), run the AI to the next turn.
function afterPlayer(B, onDone, hadAction = true) {
  const playerEvents = hadAction && Array.isArray(B.lastEvents) ? B.lastEvents.slice() : [];
  if (!B.over) GC.endPlayerTurn(B);
  B.ui.turnEvents = playerEvents.concat(Array.isArray(B.lastEvents) ? B.lastEvents : []);
  clearGridTarget(B);
  renderGridBattle(B, onDone);
}

/* entry points that spend a year, then resolve old-age before continuing */
function endActivityYear() {   // an action concluded -- no time passes
  renderProfile(); save(); checkDeath();
}
function doWander() {
  if (!ageAllows("wander") || !useAction()) return;
  const c = state.c; closeOverlay();
  if (isCultivator(c) && state.rng.random() < 0.58) {
    const enemy = C.makeEnemy(c, state.rng, { factorMult: worldDanger(c) });
    logMessages([`You roam the wild reaches and are set upon by a ${enemy.name}!`]);
    startBattle(enemy, { title: "Wild Encounter" }, () => endActivityYear());
  } else {
    logMessages(wanderFortune(c)); endActivityYear();
  }
}
function doHunt() {
  if (!ageAllows("hunt") || !useAction()) return;
  const c = state.c; closeOverlay();
  // Sometimes you corner a lone beast (a classic duel); sometimes a whole pack,
  // fought across the field on the tactical grid.
  if (state.rng.random() < 0.5) {
    const n = 2 + state.rng.randint(0, 1), enemies = [];
    for (let i = 0; i < n; i++) enemies.push(C.makeEnemy(c, state.rng, { kind: "beast", factor: state.rng.uniform(0.5, 0.8), factorMult: worldDanger(c) }));
    startGridBattle({ enemies, danger: biomeIdx(c.region), title: "兽群 · Beast Pack",
      intro: `You track a pack of ${n} spirit-beasts into the wilds, and they wheel to fight.` }, () => endActivityYear());
    return;
  }
  const enemy = C.makeEnemy(c, state.rng, { kind: "beast", factor: state.rng.choices([0.7, 1.0, 1.3], [40, 40, 20]), factorMult: worldDanger(c) });
  logMessages([`You track a ${enemy.name} through the spirit-wilds and corner it.`]);
  startBattle(enemy, { title: "Beast Hunt" }, () => endActivityYear());
}
// A pitched, multi-foe battle on the tactical grid — the flagship of grid combat.
function doSkirmish() {
  if (!ageAllows("hunt") || !useAction()) return;
  const c = state.c; closeOverlay();
  const dgr = worldDanger(c), n = 2 + state.rng.randint(0, 2), enemies = [];
  for (let i = 0; i < n; i++) {
    const beast = state.rng.random() < 0.5;
    enemies.push(C.makeEnemy(c, state.rng, { kind: beast ? "beast" : "rogue", factor: state.rng.uniform(0.4, 0.6), factorMult: dgr }));
  }
  startGridBattle({ enemies, danger: biomeIdx(c.region), title: "群战 · Skirmish",
    intro: `⚔ A band of ${n} foes closes across the broken ground. Hold the line — place your steps, and let your arts find them.` },
    () => endActivityYear());
}
function doArena() {
  if (!ageAllows("arena") || !useAction()) return;
  const c = state.c, inSect = c.sectKey || c.ownSect; closeOverlay();
  const enemy = C.makeEnemy(c, state.rng, { kind: "rogue", name: "Sparring Partner", factor: state.rng.uniform(0.8, 1.1), element: null });
  logMessages([inSect ? "You step into your sect’s sparring ring." : "You step into the town’s public sparring ring."]);
  startBattle(enemy, { title: "Arena Spar", nonLethal: true }, (outcome) => {
    if (state.c.alive) {
      c.happiness = Math.min(100, c.happiness + 4);
      if (outcome === "win") logMessages([inSect ? "A clean victory in the ring earns your sect’s notice." : "The watching cultivators murmur in approval of your clean victory."]);
      logMessages(E.sparReward(c, state.rng, outcome, { scale: 1.5, skipWeaponIntent: outcome === "win" }));
    }
    endActivityYear();
  });
}
function wanderFortune(c) {
  const rng = state.rng, r = rng.random();
  if (r < 0.3) { const g = rng.randint(5, 20) * (c.realm + 1); c.spiritStones += g; return [`You find a lost coin-pouch of ${g} spirit stones.`]; }
  if (r < 0.55) { const h = rng.randint(3, 8) + c.realm; c.herbs += h; return [`You harvest ${h} spirit herbs from a hidden vale.`]; }
  if (r < 0.7 && c.awakened) { c.qi += E.qiToNext(c) * 0.4; return ["By a roaring waterfall you grasp a sliver of the dao; your qi surges."]; }
  if (r < 0.82) return E.acquireArtifact(c, E.randomArtifact(c, rng, null, { element: E.regionElement(c) }));
  return ["You wander quiet mountains and trade rumours at a roadside inn. An uneventful excursion."];
}

/* ----------------------------- wiring ------------------------------------ */
// Paint the static chrome glyphs (tabs + header/overlay buttons) from one icon set.
document.querySelectorAll("[data-ico]").forEach(n => { n.innerHTML = icon(n.dataset.ico, { size: 26 }); });
$("pf-more").innerHTML = icon("sheet", { size: 22 });
$("overlay-close").innerHTML = icon("close", { size: 18 });
$("overlay-back").innerHTML = icon("back", { size: 20 });
$("pf-avatar").innerHTML = icon("avChild", { size: 30, cls: "av" });

const TABS = { cultivate: openCultivate, people: openPeople, activities: openActivities, sect: openSect, age: doAgeUp };
document.querySelectorAll("#tabbar .tab").forEach(btn => btn.addEventListener("click", () => { const t = btn.dataset.tab; if (TABS[t]) TABS[t](); }));
$("pf-more").addEventListener("click", () => { if (state.c) openSheet(); });
$("pf-avatar").addEventListener("click", () => { if (state.c) openSheet(); });
$("pf-name").addEventListener("click", () => { if (state.c) openSheet(); });
$("pf-bars").addEventListener("click", e => { const n = e.target.closest ? e.target.closest("[data-tip]") : null; if (n && n.dataset) showTip(n.dataset.tip); });
$("overlay-close").addEventListener("click", () => { if (state.overlayClosable) closeOverlay(); });
$("overlay-back").addEventListener("click", () => { if (state.overlayBack) state.overlayBack(); });
$("overlay").addEventListener("click", e => { if (e.target === $("overlay") && state.overlayClosable) closeOverlay(); });
// The sheet's drag handle is real: pull the header down to dismiss (or step back).
{
  const card = $("overlay-card");
  let y0 = null, dy = 0, dragging = false;
  card.addEventListener("touchstart", e => {
    if (!state.overlayClosable && !state.overlayBack) return;
    if (e.touches[0].clientY - card.getBoundingClientRect().top > 64) return;  // handle + header only
    y0 = e.touches[0].clientY; dy = 0; dragging = true;
    card.style.transition = "none";
  }, { passive: true });
  card.addEventListener("touchmove", e => {
    if (!dragging) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    card.style.transform = dy ? `translateY(${dy}px)` : "";
  }, { passive: true });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false; card.style.transition = ""; card.style.transform = "";
    if (dy > 90) { if (state.overlayBack) state.overlayBack(); else closeOverlay(); }
  };
  card.addEventListener("touchend", endDrag);
  card.addEventListener("touchcancel", endDrag);
}
// Keyboard polish: Escape closes/steps back on closable sheets; Space/Enter strikes the active Forge Anvil when not activating another button.
window.addEventListener("keydown", e => {
  const tag = e.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const ov = $("overlay");
  if (!ov || ov.classList.contains("hidden")) return;
  if (e.key === "Escape") {
    if (e.repeat) return;
    if (state.overlayBack) { e.preventDefault(); state.overlayBack(); }
    else if (state.overlayClosable) { e.preventDefault(); closeOverlay(); }
  } else if ((e.key === " " || e.key === "Enter") && state.forgeMini?.trial?.phase === "strike" && document.getElementById("mg-forge-needle")) {
    if (tag === "BUTTON" || tag === "A" || e.target?.closest?.("button, a, [role='button']")) return;
    e.preventDefault();
    if (e.repeat) return;
    const T = state.forgeMini.trial;
    if (state.mgCleanup) { state.mgCleanup(); state.mgCleanup = null; }
    MG.strikeForgeAnvil(T, T.cursor, state.rng);
    renderForgeMini();
  }
});
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));

startScreen();
