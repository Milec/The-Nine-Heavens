/* The Nine Heavens -- life-event library (the BitLife-style heart of the game).
 *
 * Each year you "age up", a few of these fire as narrative cards. Some just
 * happen (auto); many present a choice with real consequences. Events mutate the
 * character directly for simple stats and use the injected api `A` for things
 * that need engine internals (combat, treasures, qi, meeting people).
 *
 * An event:  { id, weight, minAge, maxAge, minRealm, maxRealm, awakened,
 *              once, cond(c), text(c)->str,
 *              choices:[{label, result(c,rng,A)-> str | str[]}]   // a choice card
 *              | auto(c,rng,A)-> str | str[] }                    // a passive card
 */

import * as D from "./data.js";
import * as E from "./engine.js";
import * as Meta from "./meta.js";
import * as World from "./world.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cap = (c, k, v) => { c[k] = Math.min(160, c[k] + v); };

// Whoever would nurse a sick child: a parent, else a sibling, else a fellow
// orphan or friend (so even a parentless child isn't left to suffer alone).
const feverCaregiver = c => c.relationships.find(n => n.alive && n.kin === "Mother")
  || c.relationships.find(n => n.alive && n.kin === "Father")
  || c.relationships.find(n => n.alive && (n.kin === "Brother" || n.kin === "Sister"))
  || c.relationships.find(n => n.alive && n.role === "friend")
  || null;
const carerLabel = car => car.kin === "Mother" ? "your mother" : car.kin === "Father" ? "your father" : car.name;
const carerSubject = car => car.kin === "Mother" ? "Your mother" : car.kin === "Father" ? "Your father" : car.name;

const livingParent = c => c.relationships.find(n => n.alive && (n.kin === "Father" || n.kin === "Mother"));
const invitationRank = c => c.realm >= 3 ? 2 : c.realm >= 2 ? 1 : 0;
const rankName = rank => D.SECT_RANKS[rank][0].split(" (")[0];
const scoutSect = c => {
  const tier = D.ROOT_TIER[c.root.key] || 0;
  return tier >= 3 ? "azure" : tier >= 1 ? "fiveelem" : "cloudmist";
};
const recommendationToken = "Jade Recommendation Token";
function clearRecommendation(c) {
  c._scouted = false;
  c._scoutedSect = null;
  c.inventory = (c.inventory || []).filter(item => item !== recommendationToken);
}

function enroll(c, key, rank, { contribution = 0, missions = 0 } = {}) {
  const sect = D.SECT_BY_KEY[key];
  if (!sect || c.sectKey || c.ownSect || c.realm < sect[5]) return false;
  const recommended = c._scouted && (!c._scoutedSect || c._scoutedSect === key);
  if (E.enrollInSect) {
    if (!E.enrollInSect(c, key, rank, { contribution, missions })) return false;
  } else {
    c.sectKey = key;
    c.sectRank = rank;
    c.contribution = contribution + (recommended ? 25 : 0);
    c.sectMissions = missions;
    c.sectJoinedAge = c.age;
    c.reputation += sect[8];
  }
  if (recommended) clearRecommendation(c);
  return true;
}

const tragedySpouse = c => {
  const spouseName = arcOf(c, "tragedy")?.spouse;
  return c.relationships.find(n => n.married && n.alive && (!spouseName || n.name === spouseName));
};

/* ------------- late-game, dialogue & saga helpers (safe fallbacks) ------------- */
const dh = (c, n) => { c.daoHeart = clampN((c.daoHeart || 0) + n, 0, E.DAO_HEART_MAX); };
const bumpAff = (n, d) => { if (n) n.affinity = clampN((n.affinity || 0) + d, -100, 100); };
const nm = (n, fallback) => (n && n.name) || fallback;
const rels = c => c.relationships || [];
const livingCompanion = c => rels(c).find(n => n.alive && n.role === "companion" && n.married)
  || rels(c).find(n => n.alive && n.role === "companion") || null;
const livingNemesis = c => rels(c).find(n => n.alive && n.role === "nemesis") || null;
const livingDisciples = c => rels(c).filter(n => n.alive && n.role === "disciple");
const realmName = r => D.REALMS[clampN(r || 0, 0, D.REALMS.length - 1)][0];
const sectName = c => c.ownSect ? (c.ownSect.name || "your sect")
  : (c.sectKey && D.SECT_BY_KEY[c.sectKey]) ? D.SECT_BY_KEY[c.sectKey][1].split(" (")[0] : "your sect";
const sectMerit = (c, n) => { if (c.ownSect) c.ownSect.prestige = (c.ownSect.prestige || 0) + n; else if (c.sectKey) c.contribution = (c.contribution || 0) + n * 4; };
// An elderly mortal (or barely-cultivating) relative whose span is running out
// while yours runs on — the heart of the "mortal kin" farewell.
const ELDER_KIN = ["Father", "Mother", "Brother", "Sister", "Son", "Daughter"];
const kinYears = (c, n) => n.age != null ? n.age : n.born != null ? c.age - n.born : (n.kin === "Father" || n.kin === "Mother") ? c.age + 22 : c.age;
const elderKin = c => rels(c).find(n => n.alive && n.role === "family" && ELDER_KIN.includes(n.kin)
  && (n.realm || 0) <= Math.max(1, (c.realm || 0) - 2) && kinYears(c, n) >= 58) || null;
const isElderParent = n => n && (n.kin === "Father" || n.kin === "Mother");

// Living-world lookups for reactive events. Selection is deterministic (no rng)
// so a card's text, labels and results all name the same denizen.
const denizens = c => ((c.world && c.world.npcs) || []).filter(n => n && n.alive);
const foremostDemon = c => denizens(c).filter(n => n.demonic).sort((a, b) => (b.power || 0) - (a.power || 0))[0] || null;
const rivalGenius = c => denizens(c).filter(n => !n.demonic && n.role === "genius" && Math.abs((n.realm || 0) - (c.realm || 0)) <= 1)
  .sort((a, b) => (b.power || 0) - (a.power || 0))[0] || null;
const ascendingElder = c => denizens(c).filter(n => !n.demonic && (n.realm || 0) >= 8).sort((a, b) => (b.realm || 0) - (a.realm || 0))[0] || null;
const dzName = n => n ? (n.title ? `${n.name}, ${n.title}` : n.name) : "a nameless cultivator";
const activeWar = c => { try { return E.sectWarsActive(c)[0] || null; } catch (_) { return null; } };
const sectShortName = k => (k && D.SECT_BY_KEY[k]) ? D.SECT_BY_KEY[k][1].split(" (")[0] : "a great sect";
// Scale a world foe into a fair-but-dangerous fight against the player's power.
const foePower = (A, rng, raw, lo = 0.75, hi = 1.3) => { const p = A.power(); return Math.max(p * lo, Math.min(raw || p, p * hi)) * rng.uniform(0.95, 1.05); };
const pills = c => c.pills || 0;

/* ------------- Wave 3 living-cosmos helpers (safe fallbacks) ------------- */
const curLoc = c => World.currentLoc?.(c) || (c.world?.locations?.[c.location || 0]) || null;
const locName = c => curLoc(c)?.name || "the nearby prefecture";
const shiftVeinSafe = (loc, d) => {
  if (!loc) return 2;
  if (World.shiftVein) return World.shiftVein(loc, d);
  loc.vein = clampN(Math.round((loc.vein || 2) + d), 1, 5);
  return loc.vein;
};
const shiftUnrestSafe = (loc, d) => {
  if (!loc) return 0;
  if (World.shiftUnrest) return World.shiftUnrest(loc, d);
  loc.unrest = clampN(Math.round((loc.unrest || 0) + d), 0, 100);
  return loc.unrest;
};
const shiftProsperitySafe = (loc, d) => {
  if (!loc) return 50;
  if (World.shiftProsperity) return World.shiftProsperity(loc, d);
  loc.prosperity = clampN(Math.round((loc.prosperity != null ? loc.prosperity : 50) + d), 0, 100);
  return loc.prosperity;
};
const bumpArray = (c, d) => { c.arraySkill = clampN((c.arraySkill || 0) + d, 0, 100); return c.arraySkill; };
const bumpDaoInsight = (c, d) => { c.daoInsight = Math.max(0, (c.daoInsight || 0) + d); return c.daoInsight; };
const grantSpecSafe = (c, key, amt = 1) => {
  if (!D.SPECIALTY_BY_KEY?.[key]) return 0;
  if (E.grantSpecialty) return E.grantSpecialty(c, key, amt);
  const stock = c.specialties ||= {};
  stock[key] = (stock[key] || 0) + amt;
  return stock[key];
};
const addToxSafe = (c, delta) => {
  if (E.addPillToxicity) return E.addPillToxicity(c, delta);
  const amt = typeof delta === "number" ? delta : 4;
  c.pillToxicity = clampN((c.pillToxicity || 0) + amt, 0, 100);
  return c.pillToxicity;
};
const purgeToxSafe = (c, amt = 12) => {
  if (E.purgeToxicity) return E.purgeToxicity(c, amt);
  return addToxSafe(c, -Math.max(0, amt));
};
const inflictScarSafe = (c, key) => {
  if (E.inflictDaoScar) return E.inflictDaoScar(c, key);
  const scar = D.DAO_SCAR_TYPES?.[key];
  if (!scar) return [];
  const scars = c.daoScars ||= [];
  if (!scars.includes(key)) scars.push(key);
  return [`A lasting wound mars your foundation: ${scar.name} (${scar.cn}).`];
};
const satisfyWallSafe = (c, key) => {
  if (E.satisfyEnlightenment) return E.satisfyEnlightenment(c, key);
  const entry = Object.entries(D.ENLIGHTENMENT_WALLS || {}).find(([, w]) => w.key === key);
  if (!entry || (c.realm || 0) < Number(entry[0])) return [];
  const wall = entry[1];
  if (c.enlightenmentDone?.[wall.key]) return [];
  (c.enlightenmentDone ||= {})[wall.key] = true;
  return [`✦ A quiet clarity washes through your sea of consciousness — 「${wall.name} · ${wall.cn}」 dissolves before you.`];
};
const fightWon = (c, res) => c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
const npcById = (c, nid) => (c.world?.npcs || []).find(n => n && n.nid === nid)
  || (c.relationships || []).find(n => n && n.nid === nid) || null;
const activeFeudEntry = c => (c.feuds || []).find(f => {
  const n = npcById(c, f.nid);
  return n && n.alive;
}) || null;
const feudAvenger = c => {
  const f = activeFeudEntry(c);
  return f ? npcById(c, f.nid) : null;
};
const feudFallenName = c => {
  const f = activeFeudEntry(c);
  if (!f) return "their fallen kinsman";
  const src = (c.world?.npcs || []).find(n => n && n.nid === f.against)
    || (c.relationships || []).find(n => n && n.nid === f.against);
  return src?.name || "their fallen kinsman";
};
const clearFeud = (c, nid) => {
  const n = npcById(c, nid);
  if (n) n.vendetta = false;
  if (Array.isArray(c.feuds)) c.feuds = c.feuds.filter(f => f.nid !== nid);
};
const favorDebtor = c => {
  const seen = new Set();
  for (const n of [...(c.relationships || []), ...(c.world?.npcs || [])]) {
    if (!n || !n.alive || (n.favor || 0) < 1) continue;
    const key = n.nid != null ? `nid:${n.nid}` : `name:${n.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    return n;
  }
  return null;
};
const ensureClanSafe = c => E.ensureClan?.(c) || (c.clan ||= {
  name: `${(c.name || "Your").split(/\s+/)[0]} Clan`,
  seatLoc: c.location || 0, standing: 0, wealth: 0, lastAided: null,
});
const natalArtifactKey = c => c.natalTreasure || c.equipment?.weapon || c.equippedArtifact || (c.artifacts || [])[0] || null;
const natalArtifactName = c => {
  const key = natalArtifactKey(c);
  const meta = key ? (E.artifactMeta?.(c, key) || D.ARTIFACT_BY_KEY?.[key]) : null;
  return meta ? meta[1] : "your Natal Treasure";
};
const spiritTempInfo = c => {
  const k = c.weaponSpirit?.temperament;
  return (k && D.WEAPON_SPIRIT_TEMPERAMENTS?.[k]) || D.WEAPON_SPIRIT_TEMPERAMENTS?.ancient
    || { key: "ancient", name: "Ancient", cn: "太古" };
};
const offBiomeSpecialty = c => {
  const biome = World.biomeKeyOf?.(curLoc(c)) || c.region || "azuredomain";
  const list = (D.BIOME_SPECIALTIES || []).filter(s => s.biome !== biome);
  return list[(c.age || 0) % Math.max(1, list.length)] || D.BIOME_SPECIALTIES?.[0]
    || { key: "cloud_jade", name: "Cloudmarsh Spirit Jade", cn: "云泽灵玉", basePrice: 55 };
};
const ownedSpecialtyKey = c => Object.keys(c.specialties || {}).find(k => (c.specialties[k] || 0) >= 1 && D.SPECIALTY_BY_KEY?.[k]) || null;
const unresolvedEcho = c => (c.world?.echoes || []).find(e => e && !e.resolved) || null;
const rivalElderNpc = c => denizens(c).filter(n => !n.demonic && (n.realm || 0) >= Math.max(4, (c.realm || 0) - 1) && (!c.sectKey || n.sectKey !== c.sectKey))
  .sort((a, b) => (b.realm || 0) - (a.realm || 0))[0] || rivalGenius(c) || ascendingElder(c) || null;

/* ------------- Wave 4 immortal-cosmos helpers (safe fallbacks) ------------- */
const flameMetaOf = key => (key && D.FLAME_BY_KEY?.[key]) || D.HEAVENLY_FLAMES?.[0]
  || { key: "earth_core", name: "Earth-Core Flame", cn: "地心灵火", tier: 1, minRealm: 2 };
const activeFlameMeta = c => {
  const fromE = E.activeFlame?.(c);
  if (fromE && fromE.name) return fromE;
  return (c.flame && D.FLAME_BY_KEY?.[c.flame]) || null;
};
const activeFlameLabel = c => {
  const f = activeFlameMeta(c);
  return f ? `${f.name} (${f.cn})` : "your spirit fire (灵火)";
};
const nextFlameKeyFor = c => {
  const list = D.HEAVENLY_FLAMES || [];
  const known = new Set(Array.isArray(c.discoveredFlames) ? c.discoveredFlames : []);
  if (c.flame) known.add(c.flame);
  const r = c.realm || 0;
  const pick = list.find(f => !known.has(f.key) && r + 1 >= (f.minRealm || 2))
    || list.find(f => !known.has(f.key))
    || list[Math.min(list.length - 1, Math.max(0, r - 2))];
  return pick ? pick.key : "earth_core";
};
const discoverFlameSafe = (c, key) => {
  const f = D.FLAME_BY_KEY?.[key];
  if (!f) return [];
  if (E.discoverFlame) {
    const out = E.discoverFlame(c, key);
    if (Array.isArray(out) && out.length) return out;
    if (typeof out === "string" && out) return [out];
  }
  const list = c.discoveredFlames ||= [];
  if (!list.includes(key)) list.push(key);
  return [`✦ Flame Clue Recorded: ${f.name} (${f.cn}) now burns as a lead in your Flame Ledger.`];
};
const claimFlameSafe = (c, key) => {
  if (E.awardFlame) return E.awardFlame(c, key);
  const f = D.FLAME_BY_KEY?.[key];
  if (!f) return { flame: null, bound: false, keptExisting: false };
  const list = c.discoveredFlames ||= [];
  if (!list.includes(key)) list.push(key);
  const cur = c.flame ? D.FLAME_BY_KEY?.[c.flame] : null;
  if (cur && (cur.tier || 0) > (f.tier || 0)) return { flame: f, existing: cur, bound: false, keptExisting: true };
  c.flame = key;
  return { flame: f, existing: cur, bound: true, keptExisting: false };
};
const grantSteleSafe = (c, steleKey, n = 1) => {
  const st = D.STELE_BY_KEY?.[steleKey] || D.ANCIENT_STELES?.[0];
  if (!st) return [];
  if (E.grantSteleFragment) {
    const out = E.grantSteleFragment(c, st.key, n);
    if (Array.isArray(out) && out.length) return out;
    if (typeof out === "string" && out) return [out];
  }
  const frags = c.steleFragments ||= {};
  frags[st.key] = (frags[st.key] || 0) + n;
  return [`✦ Stele Rubbing (古碑拓印): obtained ${n} fragment of 「${st.name} · ${st.cn}」 (${frags[st.key]}/${st.fragmentsNeeded || 3}).`];
};
const pickSteleKey = c => {
  const list = D.ANCIENT_STELES || [];
  const done = new Set(Array.isArray(c.decipheredSteles) ? c.decipheredSteles : []);
  const avail = list.filter(s => !done.has(s.key));
  const pool = avail.length ? avail : list;
  const picked = pool[(c.age || 0) % Math.max(1, pool.length)];
  return picked ? picked.key : "stele_sword";
};
const grantBrewSafe = (c, key) => {
  const b = D.BREW_BY_KEY?.[key] || D.SPIRIT_BREWS?.[0];
  if (!b) return null;
  c.activeBrew = { key: b.key, untilAge: (c.age || 0) + (b.duration || 3) };
  if (b.toxPurge) purgeToxSafe(c, b.toxPurge);
  return b;
};
const addBodyTemperSafe = (c, amt) => {
  const n = Math.max(0, amt || 0);
  if (!n) return;
  c.temper = (c.temper || 0) + n;
  const capIdx = E.bodyRealmCap ? (() => { try { return E.bodyRealmCap(c); } catch (_) { return 4; } })() : Math.min((D.BODY_REALMS?.length || 1) - 1, 4);
  while ((c.bodyRealm || 0) < capIdx && D.BODY_REALMS?.[(c.bodyRealm || 0) + 1] && c.temper >= D.BODY_REALMS[(c.bodyRealm || 0) + 1][2]) {
    c.bodyRealm = (c.bodyRealm || 0) + 1;
    try { E.recomputeMaxHp?.(c); } catch (_) { /* bare state */ }
    try { E.recomputeMaxAge?.(c); } catch (_) { /* bare state */ }
  }
};
const setStanceSafe = (c, key) => {
  if (!D.TRIBULATION_STANCE_BY_KEY?.[key]) return;
  if (E.setTribulationStance) {
    try { E.setTribulationStance(c, key); } catch (_) { c.tribulationStance = key; }
  } else {
    c.tribulationStance = key;
  }
};
const bumpMerchantFavorSafe = (c, d = 1) => {
  const locId = curLoc(c)?.id ?? (c.location || 0);
  const mf = c.merchantFavor ||= {};
  mf[locId] = clampN((mf[locId] || 0) + d, 0, 10);
  return mf[locId];
};
const rivalSectKeyFor = c => {
  const list = (D.SECTS || []).map(s => s[0]).filter(k => k && k !== c.sectKey);
  if (!list.length) return "azure";
  return list[(c.age || 0) % list.length];
};
const setTreatySafe = (c, sectKey, kind = "truce") => {
  if (!sectKey) return false;
  if (E.grantSectTreaty) return E.grantSectTreaty(c, sectKey, kind);
  (c.sectTreaties ||= {})[sectKey] = kind;
  if (c.ownSect?.threat?.key === sectKey) c.ownSect.threat = null;
  return true;
};
const activeEpithetObj = c => {
  const es = Array.isArray(c.epithets) ? c.epithets : [];
  if (!es.length) return null;
  if (c.activeEpithetId) {
    const found = es.find(e => e && e.id === c.activeEpithetId);
    if (found) return found;
  }
  return E.activeEpithet?.(c) || es[es.length - 1] || null;
};
const activeEpithetTitle = c => {
  const ep = activeEpithetObj(c);
  return (ep && ep.text) || "Unbound Wanderer";
};
const lanternTargetNpc = c => {
  const lanterns = Array.isArray(c.soulLanterns) ? c.soulLanterns : [];
  for (const l of lanterns) {
    if (!l) continue;
    const found = (l.nid != null ? npcById(c, l.nid) : null)
      || rels(c).find(n => n && n.alive && n.name === l.name);
    if (found && found.alive) return found;
  }
  return livingCompanion(c) || livingDisciples(c)[0] || rels(c).find(n => n && n.alive && n.role === "friend") || null;
};
const puppetDisplayName = c => (c.puppet && typeof c.puppet === "object" && c.puppet.name) ? c.puppet.name : "your spirit marionette";
const tunePuppetSafe = (c, powerBump = 0.08) => {
  if (!c.puppet || typeof c.puppet !== "object") return false;
  c.puppet.damaged = false;
  if (c.puppet.maxHp != null) c.puppet.hp = c.puppet.maxHp;
  if (typeof c.puppet.power === "number") c.puppet.power = Math.round(c.puppet.power * (1 + powerBump));
  return true;
};
const installPuppetSafe = (c, tierNum = 3, customName = null) => {
  if (E.awardPuppet) return E.awardPuppet(c, tierNum, customName);
  const spec = D.puppetTierAt?.(tierNum) || D.PUPPET_TIERS?.[2] || D.PUPPET_TIERS?.[0];
  if (!spec) return null;
  const curTier = (c.puppet && typeof c.puppet === "object" && c.puppet.tier) ? c.puppet.tier : 0;
  if (curTier >= spec.tier) {
    tunePuppetSafe(c, 0.14);
    return c.puppet;
  }
  const baseMaxHp = Math.max(80, Math.round((c.maxHp || 120) * (spec.hpMult || 0.85)));
  let rawPow = 40;
  try { rawPow = E.basePower?.(c) || 40; } catch (_) { rawPow = 40; }
  const basePow = Math.max(25, Math.round(rawPow * (spec.powerMult || 0.65)));
  c.puppet = { tier: spec.tier, name: customName || spec.name, hp: baseMaxHp, maxHp: baseMaxHp, power: basePow, damaged: false };
  return c.puppet;
};
const accelerateGardenSafe = (c, years = 1) => {
  const plots = Array.isArray(c.gardenPlots) ? c.gardenPlots : [];
  let nudged = 0;
  for (const p of plots) {
    if (!p || p.ready) continue;
    p.matureAge = Math.max((c.age || 0), (p.matureAge != null ? p.matureAge : (c.age || 0)) - years);
    if (p.matureAge <= (c.age || 0)) p.ready = true;
    nudged++;
  }
  return nudged;
};
const pickDomainInfo = c => {
  const doms = D.DAO_DOMAINS || {};
  const owned = (Array.isArray(c.daos) ? c.daos : []).find(k => doms[k]);
  if (owned) return doms[owned];
  const keys = Object.keys(doms);
  return doms[keys[(c.age || 0) % Math.max(1, keys.length)]] || { key: "sword", name: "Myriad-Sword Domain", cn: "万剑道域", element: "Metal" };
};

/* ------------- Wave 5 living-world & world-shaping helpers (safe fallbacks) ------------- */
const unlockAchSafe = id => {
  try { return Meta.unlock?.(id) || null; } catch (_) { return null; }
};
const maybeEpithetSafe = (c, rng, opts) => {
  if (typeof E.maybeAwardEpithet !== "function") return [];
  try {
    if (!Array.isArray(c.log)) c.log = [];
    const out = E.maybeAwardEpithet(c, rng, opts);
    return Array.isArray(out) ? out : [];
  } catch (_) { return []; }
};
const veinGradeSafe = loc => {
  if (!loc) return 2;
  try { if (typeof World.veinGradeOf === "function") return World.veinGradeOf(loc); } catch (_) { /* fallback */ }
  return clampN(Math.round(loc.vein || 2), 1, 5);
};
const veinLabelOf = loc => {
  const g = veinGradeSafe(loc);
  const info = D.spiritVeinAt?.(g) || [g, "Thin Vein", "微脉"];
  return `${info[1]} (${info[2]}, Grade ${g}/5)`;
};
const locSentimentOf = (c, loc = curLoc(c)) => {
  if (!loc) return 0;
  try {
    if (typeof World.sentimentOf === "function") return clampN(Number(World.sentimentOf(c, loc.id)) || 0, -100, 100);
    if (typeof World.getSentiment === "function") return clampN(Number(World.getSentiment(c, loc.id)) || 0, -100, 100);
  } catch (_) { /* fallback */ }
  const raw = loc.sentiment != null ? loc.sentiment : (c.world?.sentiment?.[loc.id] ?? 0);
  return clampN(Math.round(Number(raw) || 0), -100, 100);
};
const shiftSentimentSafe = (c, delta, loc = curLoc(c)) => {
  if (!loc) return 0;
  if (typeof World.shiftSentiment === "function") {
    try {
      if (World.shiftSentiment.length >= 3) return World.shiftSentiment(c, loc.id, delta);
      return World.shiftSentiment(loc, delta);
    } catch (_) { /* fallback */ }
  }
  if (typeof E.shiftSentiment === "function") {
    try { return E.shiftSentiment(c, delta, loc.id); } catch (_) { /* fallback */ }
  }
  const next = clampN(Math.round(locSentimentOf(c, loc) + delta), -100, 100);
  loc.sentiment = next;
  if (c.world) (c.world.sentiment ||= {})[loc.id] = next;
  return next;
};
const sentimentTierSafe = (c, loc = curLoc(c)) => {
  const sc = locSentimentOf(c, loc);
  return D.sentimentTierOf?.(sc) || [-15, "Wary", "心存戒备", 0];
};
const activeCalamitiesOf = c => {
  if (typeof E.activeCalamities === "function") {
    try { return E.activeCalamities(c); } catch (_) { /* fallback */ }
  }
  return (Array.isArray(c.world?.calamities) ? c.world.calamities : [])
    .filter(x => x && !x.resolved && !x.quelled && (x.endAge == null || (c.age || 0) < x.endAge));
};
const calamityMetaOf = key => (key && D.CALAMITY_BY_KEY?.[key]) || D.WORLD_CALAMITIES?.[0]
  || { key: "abyssal_rift", name: "Abyssal Demon Rift", cn: "幽冥裂隙", severity: 3 };
const calamityAtLoc = (c, loc = curLoc(c)) => {
  const lid = loc && loc.id != null ? loc.id : (c.location || 0);
  if (typeof E.calamityAtLoc === "function") {
    try { return E.calamityAtLoc(c, lid); } catch (_) { /* fallback */ }
  }
  const list = activeCalamitiesOf(c);
  return list.find(x => (Array.isArray(x.locations) && x.locations.includes(lid)) || x.locId === lid) || null;
};
const quellCalamitySafe = (c, cal, rng, loc = curLoc(c)) => {
  const lid = (loc && loc.id != null) ? loc.id : (cal?.locId ?? (c.location || 0));
  const target = cal || calamityAtLoc(c, World.locById?.(c, lid) || loc);
  if (target && typeof E.quellCalamity === "function") {
    try {
      const out = E.quellCalamity(c, lid, rng, { free: true, skipRewards: true });
      if (Array.isArray(out) && out.length) return out;
    } catch (_) { /* fallback */ }
  }
  if (target && c.world && Array.isArray(c.world.calamities)) {
    c.world.calamities = c.world.calamities.filter(x => x !== target);
    const tLoc = World.locById?.(c, lid) || loc;
    shiftUnrestSafe(tLoc, -14);
    shiftProsperitySafe(tLoc, 6);
    unlockAchSafe("calamity_breaker");
  } else {
    shiftUnrestSafe(loc, -10);
  }
  return [];
};
const spawnCalamitySafe = (c, key, loc = curLoc(c)) => {
  const meta = calamityMetaOf(key);
  const lid = loc?.id ?? (c.location || 0);
  if (typeof E.spawnCalamity === "function") {
    try { E.spawnCalamity(c, meta.key, lid); return meta; } catch (_) { /* fallback */ }
  }
  if (c.world) {
    const list = c.world.calamities ||= [];
    if (!list.some(x => x && (x.endAge == null || (c.age || 0) < x.endAge) && (x.locations?.includes(lid) || x.locId === lid))) {
      list.push({ id: `cal_${meta.key}_${lid}_${c.age || 0}`, key: meta.key, locId: lid, locations: [lid], startAge: c.age || 0, endAge: (c.age || 0) + (meta.severity || 2) + 2 });
    }
  }
  shiftUnrestSafe(loc, 8);
  return meta;
};
const landmarkMetaOf = key => (key && D.LANDMARK_BY_KEY?.[key]) || D.WORLD_LANDMARKS?.[0]
  || { key: "teleport_array", name: "Realm Teleportation Array", cn: "跨界传送阵" };
const landmarksListOf = c => {
  const out = [];
  const seen = new Set();
  const add = (key, locObj) => {
    if (!key) return;
    const k = `${key}@${locObj?.id ?? "world"}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ key, meta: landmarkMetaOf(key), locName: locObj?.name || locName(c) });
  };
  if (Array.isArray(c.world?.landmarks)) {
    for (const lm of c.world.landmarks) {
      if (!lm) continue;
      const key = typeof lm === "string" ? lm : (lm.key || lm.landmarkKey);
      const lObj = lm.locId != null ? World.locById?.(c, lm.locId) : null;
      add(key, lObj);
    }
  } else if (c.world?.landmarks && typeof c.world.landmarks === "object") {
    for (const [lid, val] of Object.entries(c.world.landmarks)) {
      const lObj = World.locById?.(c, Number(lid));
      if (Array.isArray(val)) for (const k of val) add(typeof k === "string" ? k : k?.key, lObj);
      else if (val) add(typeof val === "string" ? val : val?.key, lObj);
    }
  }
  for (const l of (c.world?.locations || [])) {
    if (!l) continue;
    if (typeof l.landmark === "string") add(l.landmark, l);
    else if (l.landmark?.key) add(l.landmark.key, l);
    if (Array.isArray(l.landmarks)) for (const k of l.landmarks) add(typeof k === "string" ? k : k?.key, l);
  }
  return out;
};
const worldLegacyList = c => {
  const out = [];
  if (Array.isArray(c.world?.legacy)) out.push(...c.world.legacy.filter(Boolean));
  try {
    const past = Meta.listWorldLegacy?.();
    if (Array.isArray(past)) out.push(...past.filter(Boolean));
  } catch (_) { /* ignore */ }
  return out;
};
const recordWorldLegacySafe = (c, entry) => {
  if (!entry || !entry.kind) return null;
  const loc = curLoc(c);
  const full = {
    kind: entry.kind,
    landmarkKey: entry.landmarkKey || null,
    veinGrade: entry.veinGrade || null,
    biome: entry.biome || loc?.biome || c.region || "azuredomain",
    locName: entry.locName || locName(c),
    builderName: entry.builderName || c.name || "An Unnamed Sovereign",
    summary: entry.summary || "",
  };
  try { Meta.recordWorldLegacy?.(full); } catch (_) { /* ignore */ }
  if (c.world) {
    const ch = c.world.chronicle ||= [];
    ch.unshift({ age: c.age || 0, ...full });
    if (ch.length > 24) ch.length = 24;
  }
  return full;
};
const reshapeVeinSafe = (c, loc = curLoc(c), delta = 1) => {
  const next = shiftVeinSafe(loc, delta);
  unlockAchSafe("vein_shaper");
  if (delta > 0 && next >= 5) {
    recordWorldLegacySafe(c, {
      kind: "vein",
      veinGrade: next,
      locName: loc?.name || locName(c),
      summary: `Nourished the Spirit Vein of ${loc?.name || locName(c)} into a luminous Dragon Vein (龙脉).`,
    });
  }
  return next;
};
const grantLandmarkSafe = (c, key, loc = curLoc(c)) => {
  const meta = landmarkMetaOf(key);
  const targetLoc = loc && !loc.landmark
    ? loc
    : (c.world?.locations || []).find(l => l && !l.landmark && l.biome === loc?.biome)
      || (c.world?.locations || []).find(l => l && !l.landmark)
      || null;
  if (targetLoc && typeof E.grantLandmark === "function") {
    try {
      const res = E.grantLandmark(c, targetLoc.id, meta.key);
      if (res?.installed) return { meta, loc: targetLoc, installed: true, relocated: targetLoc !== loc };
    } catch (_) { /* fallback */ }
  }
  if (targetLoc && !targetLoc.landmark) {
    targetLoc.landmark = { key: meta.key, builderName: c.name || "Unknown", builtAge: c.age || 0 };
    shiftProsperitySafe(targetLoc, meta.prospBonus || 6);
    shiftUnrestSafe(targetLoc, -(meta.unrestReduce || 4));
    unlockAchSafe("realm_architect");
    recordWorldLegacySafe(c, {
      kind: "landmark",
      landmarkKey: meta.key,
      locName: targetLoc.name || locName(c),
      summary: `Raised the ${meta.name} (${meta.cn}) at ${targetLoc.name || locName(c)}.`,
    });
    return { meta, loc: targetLoc, installed: true, relocated: targetLoc !== loc };
  }
  return { meta, loc, installed: false, relocated: false };
};
const nudgeEraSafe = (c, targetEra, momentum = 28, rng = null) => {
  if (typeof E.nudgeEraMomentum === "function") {
    try {
      E.nudgeEraMomentum(c, targetEra, momentum, rng || undefined);
      return D.eraAt?.(targetEra) || [targetEra, targetEra, ""];
    } catch (_) { /* fallback */ }
  }
  if (c.world && D.ERA_BY_KEY?.[targetEra] && c.era !== targetEra) {
    const prev = c.world.eraMomentum;
    const score = (prev?.era === targetEra ? prev.score : 0) + momentum;
    if (score >= 100) {
      c.era = targetEra;
      c.eraYears = 30;
      c.world.eraMomentum = { era: null, score: 0 };
      unlockAchSafe("era_turner");
    } else {
      c.world.eraMomentum = { era: targetEra, score };
    }
  }
  return D.eraAt?.(targetEra) || [targetEra, targetEra, ""];
};
const recordLectureSafe = (c, listeners = 24, rng = null) => {
  if (typeof E.recordDaoLecture === "function") {
    try { E.recordDaoLecture(c, rng || undefined); } catch (_) { /* fallback */ }
  } else {
    c.lastDaoLectureAge = c.age;
    unlockAchSafe("dao_preacher");
  }
  c.lecturesHeld = (c.lecturesHeld || 0) + 1;
  return c.lecturesHeld;
};
const shiftRouteSafetySafe = (c, loc = curLoc(c), delta = 8) => {
  shiftUnrestSafe(loc, -Math.max(2, Math.round(delta)));
  shiftProsperitySafe(loc, Math.max(2, Math.round(delta * 0.75)));
};
const roamingDenizen = c => {
  const all = denizens(c);
  const local = all.find(n => n.home === c.location);
  return local || rivalGenius(c) || all[0] || null;
};
const twoRivalSects = c => {
  const w = activeWar(c);
  if (w && w.a && w.b && D.SECT_BY_KEY?.[w.a] && D.SECT_BY_KEY?.[w.b]) return [w.a, w.b];
  const keys = (D.SECTS || []).map(s => s[0]).filter(Boolean);
  const pool = keys.filter(k => k !== c.sectKey);
  const a = pool[(c.age || 0) % Math.max(1, pool.length)] || "azure";
  const b = pool[((c.age || 0) + 2) % Math.max(1, pool.length)] || (a === "heavensword" ? "bloodcult" : "heavensword");
  return a === b ? [a, a === "azure" ? "heavensword" : "azure"] : [a, b];
};
const brokenSectKey = c => {
  const keys = (D.SECTS || []).map(s => s[0]).filter(Boolean);
  for (const k of keys) {
    try {
      if (E.sectStanding?.(c, k)?.broken) return k;
    } catch (_) { /* ignore */ }
  }
  return keys.find(k => k !== c.sectKey) || "cloudmist";
};

/* ------------- Wave 6 celestial-destiny & lineage helpers (safe fallbacks) ------------- */
const addStarCoresSafe = (c, delta = 1) => {
  c.starCores = Math.max(0, (c.starCores || 0) + delta);
  return c.starCores;
};
const shiftHazeSafe = (c, delta = 0, reason = "") => {
  if (typeof E.shiftHeartDemonHaze === "function") {
    try {
      E.shiftHeartDemonHaze(c, delta, reason);
      c.heartDemonHaze = clampN(Number(c.heartDemonHaze) || 0, 0, 100);
      return c.heartDemonHaze;
    } catch (_) { /* fallback */ }
  }
  c.heartDemonHaze = clampN((c.heartDemonHaze || 0) + delta, 0, 100);
  return c.heartDemonHaze;
};
const currentConstellationSafe = c => {
  if (typeof E.currentConstellation === "function") {
    try {
      const con = E.currentConstellation(c);
      if (con && con.key) return con;
    } catch (_) { /* fallback */ }
  }
  const key = c.world?.constellation;
  if (key && D.CONSTELLATION_BY_KEY?.[key]) return D.CONSTELLATION_BY_KEY[key];
  const list = D.CONSTELLATIONS || [];
  return list[(c.age || 0) % Math.max(1, list.length)]
    || { key: "purple_tenuity", name: "Purple Tenuity Imperial", cn: "紫微帝星", element: "Light" };
};
const setOmenSafe = (c, key = "auspice_break") => {
  const age = c.age || 0;
  if (c.omenSeal && c.omenSeal.age === age && D.OMEN_BY_KEY?.[c.omenSeal.key]) {
    return D.OMEN_BY_KEY[c.omenSeal.key];
  }
  const omen = D.OMEN_BY_KEY?.[key] || D.OMEN_SEALS?.[0]
    || { key: "auspice_break", name: "Sky-Opening Omen", cn: "开天吉兆", hazeReduce: 0 };
  c.omenSeal = { key: omen.key, age };
  c.lastDivinationAge = age;
  if (omen.hazeReduce) shiftHazeSafe(c, -omen.hazeReduce, omen.name);
  return omen;
};
const spawnStarfallSafe = (c, rng, loc = curLoc(c)) => {
  const lid = loc?.id ?? (c.location || 0);
  if (typeof E.spawnStarfall === "function") {
    try {
      const sf = E.spawnStarfall(c, lid, rng);
      if (sf) return sf;
    } catch (_) { /* fallback */ }
  }
  if (c.world) {
    const list = c.world.starfalls = Array.isArray(c.world.starfalls) ? c.world.starfalls : [];
    const existing = list.find(s => s && !s.harvested && !s.rivalClaimed && s.locId === lid);
    if (existing) return existing;
    const entry = {
      id: `sf_${lid}_${c.age || 0}`,
      locId: lid,
      locName: loc?.name || locName(c),
      spawnedAge: c.age || 0,
      expiresAge: (c.age || 0) + 3,
      harvested: false,
      rivalClaimed: false,
      starCores: 1,
      oreName: "Starfall Meteoric Ore",
    };
    const active = list.filter(s => s && !s.harvested && !s.rivalClaimed && (s.expiresAge == null || (c.age || 0) < s.expiresAge));
    if (active.length < 2) list.push(entry);
    return entry;
  }
  return { locId: lid, locName: loc?.name || locName(c), starCores: 1 };
};
const pickBloodlineKeyFor = c => {
  if (c.bloodline?.key && D.BLOODLINE_BY_KEY?.[c.bloodline.key]) return c.bloodline.key;
  const p = c.physiqueKey || "";
  if (p === "dragon") return "azure_dragon";
  if (p === "phoenix" || p === "yang") return "vermilion_phoenix";
  if (p === "swordheart") return "sword_bone";
  if (p === "yin") return "nine_yin";
  if (p === "dao" || p === "immortal") return "chaos_gourd";
  const list = D.BLOODLINES || [];
  const chosen = list[(c.age || 0) % Math.max(1, list.length)];
  return chosen ? chosen.key : "azure_dragon";
};
const bloodlineMetaOf = key => (key && D.BLOODLINE_BY_KEY?.[key]) || D.BLOODLINES?.[0]
  || { key: "azure_dragon", name: "Azure Dragon Blood", cn: "青龙真血", element: "Wood" };
const ensureBloodlineSafe = (c, preferredKey = null) => {
  if (c.bloodline && typeof c.bloodline === "object" && D.BLOODLINE_BY_KEY?.[c.bloodline.key]) {
    c.bloodline.purity = clampN(Math.round(c.bloodline.purity || 20), 0, 100);
    c.bloodline.rank = Math.max(clampN(Math.round(c.bloodline.rank || 1), 1, 4), Math.min(4, 1 + Math.floor(c.bloodline.purity / 25)));
    if (c.alive) E.recomputeMaxHp?.(c);
    return c.bloodline;
  }
  const key = (preferredKey && D.BLOODLINE_BY_KEY?.[preferredKey]) ? preferredKey : pickBloodlineKeyFor(c);
  c.bloodline = { key, rank: 1, purity: 20 };
  if (c.alive) E.recomputeMaxHp?.(c);
  return c.bloodline;
};
const temperBloodlineSafe = (c, purityGain = 15, preferredKey = null) => {
  const bl = ensureBloodlineSafe(c, preferredKey);
  const prevRank = bl.rank;
  bl.purity = clampN((bl.purity || 20) + Math.max(0, purityGain), 0, 100);
  bl.rank = Math.max(bl.rank, Math.min(4, 1 + Math.floor(bl.purity / 25)));
  if (bl.rank >= 4) unlockAchSafe("bloodline_sovereign");
  if (c.alive) E.recomputeMaxHp?.(c);
  const meta = bloodlineMetaOf(bl.key);
  const rankTitle = (D.BLOODLINE_RANKS || ["Dormant", "Stirring", "Awakened", "Sovereign"])[bl.rank - 1] || "Stirring";
  return { bloodline: bl, meta, rankTitle, rankedUp: bl.rank > prevRank };
};
const bloodlineLabelOf = c => {
  if (c.bloodline && D.BLOODLINE_BY_KEY?.[c.bloodline.key]) {
    const meta = bloodlineMetaOf(c.bloodline.key);
    const rName = (D.BLOODLINE_RANKS || ["Dormant", "Stirring", "Awakened", "Sovereign"])[clampN((c.bloodline.rank || 1) - 1, 0, 3)];
    return `${meta.name} (${meta.cn} · ${rName})`;
  }
  const guess = bloodlineMetaOf(pickBloodlineKeyFor(c));
  return `a dormant ${guess.name} (${guess.cn}) stirring beneath your pulse`;
};
const ensureKarmaLinksSafe = c => {
  if (!Array.isArray(c.karmaLinks)) c.karmaLinks = [];
  return c.karmaLinks;
};
const firstKarmaLinkOf = (c, kind) => ensureKarmaLinksSafe(c).find(k => k && !k.settled && k.kind === kind) || null;
const recordKarmaLinkSafe = (c, npcName, kind, reason) => {
  if (typeof E.recordKarmaLink === "function") {
    try {
      return E.recordKarmaLink(c, npcName, kind, reason);
    } catch (_) { /* fallback */ }
  }
  const list = ensureKarmaLinksSafe(c);
  if (list.length >= 8) {
    const settledIdx = list.findIndex(k => k && k.settled);
    if (settledIdx < 0) return null;
    list.splice(settledIdx, 1);
  }
  const entry = {
    id: `kl_${kind}_${c.age || 0}_${list.length}`,
    npcName: npcName || "A Wandering Cultivator",
    kind: kind === "boon" ? "boon" : "debt",
    reason: reason || "A karmic thread woven across the mortal realm.",
    age: c.age || 0,
    settled: false,
  };
  list.push(entry);
  return entry;
};
const settleKarmaLinkSafe = (c, link) => {
  if (link) link.settled = true;
};
const vowKeyOf = v => (typeof v === "string" ? v : v?.key);
const ensureVowsSafe = c => {
  if (!Array.isArray(c.vows)) c.vows = [];
  if (!Array.isArray(c.brokenVows)) c.brokenVows = [];
  return c.vows;
};
const swearVowSafe = (c, key) => {
  const vow = D.VOW_BY_KEY?.[key];
  if (!vow) return { sworn: false, vow: null };
  const list = ensureVowsSafe(c);
  if (list.some(v => vowKeyOf(v) === key)) return { sworn: false, already: true, vow };
  if (list.length >= 2) return { sworn: false, full: true, vow };
  if (typeof E.swearHeavenlyVow === "function") {
    try {
      const res = E.swearHeavenlyVow(c, key);
      return { sworn: !!res?.ok, vow };
    } catch (_) { /* fallback */ }
  }
  list.push({ key, age: c.age || 0 });
  return { sworn: true, vow };
};
const breakVowSafe = (c, vowOrKey, reason = "Broken before temptation") => {
  const key = vowKeyOf(vowOrKey);
  const vow = D.VOW_BY_KEY?.[key] || { key, name: "Heavenly Vow", cn: "天道誓言", backlashHaze: 22 };
  if (typeof E.breakVow === "function") {
    try {
      const res = E.breakVow(c, key, reason);
      if (res?.ok) return vow;
    } catch (_) { /* fallback */ }
  }
  ensureVowsSafe(c);
  c.vows = c.vows.filter(v => vowKeyOf(v) !== key);
  if (!c.brokenVows.some(v => vowKeyOf(v) === key)) c.brokenVows.push({ key, age: c.age || 0, brokenAge: c.age || 0, reason });
  shiftHazeSafe(c, vow.backlashHaze || 22, reason);
  return vow;
};
const ensureGrottoSafe = c => {
  if (!c.grotto || typeof c.grotto !== "object") c.grotto = { tier: 0, name: "", essence: 0 };
  c.grotto.tier = clampN(Math.round(c.grotto.tier || 0), 0, 4);
  c.grotto.essence = Math.max(0, Math.round(c.grotto.essence || 0));
  if (c.grotto.tier > 0 && !c.grotto.name) {
    c.grotto.name = D.GROTTO_BY_TIER?.[c.grotto.tier]?.name || "Mustard-Seed Space";
  }
  return c.grotto;
};
const advanceGrottoSafe = (c, essenceGain = 15, allowTierUp = false) => {
  const g = ensureGrottoSafe(c);
  const prevTier = g.tier;
  g.essence += Math.max(0, essenceGain);
  const nextStage = D.GROTTO_BY_TIER?.[g.tier + 1];
  if (allowTierUp && nextStage && (c.realm || 0) >= (nextStage.minRealm || 4)) {
    g.tier += 1;
    g.name = nextStage.name;
  }
  const stage = D.GROTTO_BY_TIER?.[g.tier] || D.GROTTO_STAGES?.[0]
    || { tier: 1, name: "Mustard-Seed Space", cn: "芥子空间" };
  return { grotto: g, stage, tieredUp: g.tier > prevTier };
};
const bumpDualResonanceSafe = (c, npc, delta = 1) => {
  const map = c.dualCultResonance = (c.dualCultResonance && typeof c.dualCultResonance === "object") ? c.dualCultResonance : {};
  const k = (npc && (npc.nid ?? npc.id ?? npc.name)) || "Kindred Dao-Partner";
  const prev = typeof map[k] === "number" ? map[k] : (map[k]?.rank ?? map[k]?.level ?? 0);
  const rank = clampN(prev + delta, 1, 5);
  map[k] = { rank, age: c.age || 0 };
  return rank;
};
const assemblyInfoSafe = c => {
  if (typeof E.currentAssembly === "function") {
    try {
      const a = E.currentAssembly(c);
      if (a) return a;
    } catch (_) { /* fallback */ }
  }
  return c.world?.assembly || null;
};
const ensureAscensionSafe = c => {
  if (!c.ascensionProgress || typeof c.ascensionProgress !== "object") {
    c.ascensionProgress = { sensed: false, layersCleared: 0, ascendedUpper: false };
  }
  c.ascensionProgress.sensed = !!c.ascensionProgress.sensed;
  c.ascensionProgress.layersCleared = clampN(Math.round(c.ascensionProgress.layersCleared || 0), 0, 3);
  c.ascensionProgress.ascendedUpper = !!c.ascensionProgress.ascendedUpper;
  return c.ascensionProgress;
};
const senseUpperHeavensSafe = c => {
  const ap = ensureAscensionSafe(c);
  if (typeof E.senseUpperHeavens === "function") {
    try { E.senseUpperHeavens(c); return ap; } catch (_) { /* fallback */ }
  }
  if ((c.realm || 0) >= 9 && (c.daoHeart || 0) >= 70 && (c.heartDemonHaze || 0) <= 25 && !ap.ascendedUpper) {
    ap.sensed = true;
  }
  return ap;
};
const severNextCorpseSafe = c => {
  if (!Array.isArray(c.severedCorpses)) c.severedCorpses = [];
  const next = (D.CORPSE_SEALS || []).find(s => !c.severedCorpses.includes(s.key) && (c.realm || 0) >= s.minRealm);
  if (!next) return null;
  c.severedCorpses.push(next.key);
  cap(c, "soul", next.soulGain || 10);
  dh(c, 8);
  shiftHazeSafe(c, -20, next.name);
  return next;
};
const ascendedAncestorOf = () => {
  try {
    const list = Meta.listAscendedImmortals?.();
    return Array.isArray(list) && list.length ? list[0] : null;
  } catch (_) { return null; }
};
const lineageTenetInfo = c => {
  if (c.lineageTenet && D.LINEAGE_TENET_BY_KEY?.[c.lineageTenet]) return D.LINEAGE_TENET_BY_KEY[c.lineageTenet];
  return D.LINEAGE_TENETS?.[0] || { key: "sword_hall", name: "Sword-Sovereign Hall", cn: "剑尊主殿" };
};

// The stele spirit's three riddles: each answer opens the next node, carrying
// the running score; after the third, the reward scales with what you got right.
const STELE_RIDDLES = [
  { q: "\"I grow heavier with every year you carry me, and lighter the instant you set me down. What am I?\"",
    a: [["\"A grudge.\"", 1], ["\"A sword.\"", 0], ["\"A name.\"", 0]] },
  { q: "\"The frog at the bottom of the well swears the sky is round and small. Who is wrong — the frog, or the sky?\"",
    a: [["\"The frog, plainly.\"", 0], ["\"Neither. The well is the lesson.\"", 1], ["\"The sky, for hiding its edges.\"", 0]] },
  { q: "\"Before your first breath, what was your cultivation?\"",
    a: [["\"Nothing at all.\"", 0], ["\"The same as after my last.\"", 1], ["\"Whatever my parents' was.\"", 0]] },
];
function steleRiddle(i, score) {
  const r = STELE_RIDDLES[i];
  return {
    speaker: "The Stele Spirit",
    text: (i ? "The spirit inclines its head, giving nothing away. " : "") + r.q,
    choices: r.a.map(([label, pts]) => ({
      label,
      result: (c, rng, A) => (i + 1 < STELE_RIDDLES.length ? steleRiddle(i + 1, score + pts) : steleVerdict(c, rng, A, score + pts)),
    })),
  };
}
function steleVerdict(c, rng, A, score) {
  if (score >= 3) {
    cap(c, "comprehension", 4); A.qi(1.0); dh(c, 4); const t = A.learnTech();
    A.note("Answered all three riddles of an ancient stele spirit.");
    return ["The stele spirit blazes like a second sun. \"Three of three. It has been eleven thousand years.\" It pours the last secret of its sect into your sea of consciousness before it fades, content.", t ? `  You comprehend ${t}.` : "  A deep insight settles in your bones."];
  }
  if (score === 2) { cap(c, "comprehension", 3); A.qi(0.5); return ["\"Two of three,\" the spirit muses. \"Enough.\" It traces a single character into the frost; studying it, a knot in your meridians loosens."]; }
  if (score === 1) { cap(c, "comprehension", 1); cap(c, "soul", 1); return ["\"One of three.\" The spirit sighs like wind over ice. \"Return when you have lived longer.\" Even so, the riddles stay with you for years."]; }
  cap(c, "soul", 1); return "\"None.\" The spirit flickers with something like amusement and sinks back into the stele. You are left with the riddles, and the cold.";
}

export const EVENTS = [
  /* ----------------------------- childhood ------------------------------ */
  {
    id: "child_creature", weight: 8, minAge: 2, maxAge: 6, awakened: false,
    text: () => "In a sheltered corner you find a shivering little spirit-creature, its leg caught in a snare.",
    choices: [
      { label: "Free and nurse it", result: (c, rng, A) => { A.happy(8); c.charm = Math.min(160, c.charm + 2); c._kindBeast = true; return "You free it and share your supper. It nuzzles you and slips away — you feel a warmth that lingers."; } },
      { label: "Sell it at market", result: (c, rng, A) => { A.stones(rng.randint(2, 6)); A.karma(-2); return livingParent(c) ? "A merchant buys the creature. Your parents approve of the bargain, but the coins feel cold in your palm." : "A merchant buys the creature. The coins feel cold in your palm."; } },
      { label: "Ignore it", result: () => "You walk past. The snare is empty by morning. Such is the wild." },
    ],
  },
  {
    id: "child_fever", weight: 7, minAge: 1, maxAge: 7, awakened: false,
    text: () => "A burning fever grips you for days, and no ordinary tonic can break it.",
    choices: [
      { label: c => { const car = feverCaregiver(c); return car ? `Let ${carerLabel(car)} nurse you` : "Be taken in by a kindly stranger"; }, result: (c, rng, A) => { A.heal(-6); A.happy(4); const car = feverCaregiver(c); if (car) car.affinity = clampN((car.affinity || 0) + 2, -100, 100); const who = car ? carerSubject(car) : "A kindly stranger"; const verb = car && car.role === "friend" ? "watches over you" : "sits by your bed"; return `${who} ${verb} each night. You pull through, weak but loved.`; } },
      { label: "Endure it alone", result: (c, rng, A) => { if (rng.random() < 0.5) { A.heal(-14); c.constitution = Math.min(160, c.constitution + 3); return "You sweat it out in silence. The illness tempers something in you."; } A.heal(-20); A.happy(-6); return "The fever nearly takes you. You recover, but it leaves a frailty behind."; } },
    ],
  },
  {
    id: "child_bully", weight: 7, minAge: 4, maxAge: 12, awakened: false,
    text: () => "Older youths corner you and mock your birth.",
    choices: [
      { label: "Fight back", result: (c, rng, A) => { if (rng.random() < 0.45 + c.constitution / 300) { c.constitution = Math.min(160, c.constitution + 2); A.happy(6); return "You bloody a nose and they scatter. You ache, but you stood your ground."; } A.heal(-10); A.happy(-4); return "They thrash you and leave you in the dirt. You swallow your tears and your pride."; } },
      { label: "Endure quietly", result: (c, rng, A) => { A.happy(-6); cap(c, "soul", 1); return "You take their cruelty without a word. In stillness, your spirit hardens a little."; } },
      { label: "Outwit them", result: (c, rng, A) => { if (rng.random() < c.comprehension / 120) { cap(c, "comprehension", 2); A.happy(5); return "A clever word turns them against each other. They leave you alone."; } A.happy(-3); return "Your scheme falls flat and they laugh all the harder."; } },
    ],
  },
  {
    id: "child_scripture", weight: 5, minAge: 3, maxAge: 6, awakened: false,
    auto: (c, rng, A) => { cap(c, "comprehension", rng.randint(1, 3)); return "You overhear a wandering monk reciting a sutra and repeat it back, word-perfect. He studies you strangely."; },
  },
  {
    id: "child_dream", weight: 5, minAge: 2, maxAge: 8, awakened: false,
    auto: (c, rng, A) => { A.qi(0.15); return "You dream of a white-robed immortal standing on a sea of cloud, beckoning. You wake with your heart pounding."; },
  },

  /* --------------------------- awakening era ---------------------------- */
  {
    id: "scout_visit", weight: 9, minAge: 6, maxAge: 15, awakened: true, once: true,
    cond: c => !c.sectKey && !c.ownSect && (c.root.key !== "none"),
    text: c => `A robed recruiter from a nearby sect hears of your ${c.root.display.split(" (")[0]} and comes knocking.`,
    choices: [
      { label: "Ask them to test your meridians", result: (c, rng, A) => {
        const tier = D.ROOT_TIER[c.root.key] || 0;
        if (rng.random() < 0.35 + tier * 0.12) {
          c._scouted = true;
          c._scoutedSect = scoutSect(c);
          c.inventory = c.inventory || [];
          if (!c.inventory.includes(recommendationToken)) c.inventory.push(recommendationToken);
          A.happy(12);
          const name = D.SECT_BY_KEY[c._scoutedSect][1].split(" (")[0];
          return `The envoy presses a Jade Recommendation Token into your palm. "Once you reach Body Tempering, show this at the gates of the ${name}. The elders know my seal."`;
        }
        A.happy(-6); return "They frown at your foundation and move on. \"Not yet,\" they say.";
      } },
      { label: c => livingParent(c) ? "Refuse — stay with family" : "Refuse — walk your own road", result: (c, rng, A) => { A.happy(4); const parent = livingParent(c); return parent ? `${parent.name} grips your shoulder, proud and sad at once.` : "You bow to the envoy and tell them you mean to find your own way."; } },
    ],
  },
  {
    id: "scout_follow_up", weight: 14, minAge: 10, maxAge: 26, minRealm: 1, awakened: true, once: true,
    cond: c => !!c._scouted && !c.sectKey && !c.ownSect,
    speaker: () => "The Sect Envoy, Returned",
    text: c => {
      const s = D.SECT_BY_KEY[c._scoutedSect || "cloudmist"] || D.SECTS[0];
      return `The recruiter who tested your meridians in childhood finds you again, smiling at the qi now humming in your frame. "You have kept your promise and stepped onto the path. The ${s[1].split(" (")[0]} still holds a place for you — will you come with me now?"`;
    },
    choices: [
      {
        label: "Take their hand and enter the sect",
        result: (c, rng, A) => {
          const key = c._scoutedSect || "cloudmist";
          const s = D.SECT_BY_KEY[key] || D.SECTS[0];
          if (!enroll(c, s[0], 0, { contribution: 5 })) return "The gates stay closed. You keep the token.";
          A.happy(10); A.note(`Entered the ${s[1]} under a sect envoy's recommendation.`);
          return `You walk up the mist-wrapped mountain steps beside the envoy and don the robes of the ${s[1]}. Their word carries weight in the outer hall — you begin with favour and standing already in hand.`;
        },
      },
      {
        label: "Return the jade token — you walk free",
        result: (c, rng, A) => {
          clearRecommendation(c);
          cap(c, "soul", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 4);
          return "You press the jade token back into their palm with a deep bow. The envoy sighs, half-regretful, half-admiring: \"A wild crane does not keep a cage.\" You turn back to the open road.";
        },
      },
    ],
  },
  {
    id: "youth_chores", weight: 6, minAge: 6, maxAge: 15,
    text: () => "There is water to haul, gear to mend, and a long list of chores waiting for you.",
    choices: [
      { label: "Finish the chores", result: (c, rng, A) => { A.stones(rng.randint(1, 4)); c.constitution = Math.min(160, c.constitution + 1); A.kinAdjust("father", 3); A.kinAdjust("mother", 3); return "By sundown, your arms ache and the last task is done. Someone presses a few stones into your palm."; } },
      { label: "Sneak away to cultivate", result: (c, rng, A) => { if (c.awakened && c.root.key !== "none") { A.qi(0.4); A.kinAdjust("father", -3); return "You hide in the bamboo and breathe the dao. Your qi deepens, and the unfinished chores are still waiting when you return."; } A.happy(3); return "You laze by the river dreaming of immortals. A pleasant, useless afternoon."; } },
    ],
  },

  /* ----------------------- friends, rivals, love ------------------------ */
  {
    id: "make_friend", weight: 6, minAge: 6, maxAge: 9000,
    cond: c => c.relationships.filter(n => n.role === "friend" && n.alive).length < 3,
    text: () => "A kindred soul crosses your path — quick to laugh, quicker to share their last bun.",
    choices: [
      { label: "Befriend them", result: (c, rng, A) => { const n = A.meet("friend", { affinity: 18 + Math.floor(c.charm / 10) }); A.happy(6); return c.age < 15 ? `You and ${n.name} split a steamed bun and promise to look out for each other.` : `You and ${n.name} swear a bond over cheap wine. A friend in this cruel world is no small thing.`; } },
      { label: "Keep your distance", result: (c, rng, A) => { A.happy(-2); cap(c, "soul", 1); return "Attachments are chains, you tell yourself. You walk the lonelier road."; } },
    ],
  },
  {
    id: "romance", weight: 5, minAge: 16, maxAge: 9000,
    cond: c => c.charm > 25 && c.relationships.filter(n => n.role === "companion" && n.alive).length < D.HAREM_CAP,
    text: c => `Beneath the lantern-light at a gathering, a graceful young cultivator catches your eye — and holds it.`,
    choices: [
      { label: "Pursue them", result: (c, rng, A) => { if (rng.random() < 0.4 + c.charm / 200) { const n = A.meet("companion", { affinity: 28 }); A.happy(12); return `Words become walks, walks become promises. ${n.name} may yet become your dao companion — court them in the People tab.`; } A.happy(-5); return "Your heart races; their eyes slide past you to another. Rejection stings like cold rain."; } },
      { label: "Focus on the dao", result: (c, rng, A) => { A.qi(0.2); cap(c, "soul", 1); return "Love is a beautiful distraction you cannot afford. You return to your cultivation."; } },
    ],
  },
  {
    id: "marriage", weight: 7, minAge: 16, maxAge: 9000,
    cond: c => c.relationships.some(n => n.role === "companion" && n.alive && !n.married && n.affinity >= 55),
    text: c => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity >= 55); return `Beneath a silver full moon, ${n ? n.name : "your beloved"} takes your hands: "Walk the long road to immortality at my side — as my spouse, forever."`; },
    choices: [
      { label: "Pledge yourselves — wed", result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity >= 55); return n ? A.marry(n) : "The moment slips away."; } },
      { label: "You are not ready", result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity >= 55); if (n) n.affinity = Math.max(-100, n.affinity - 12); A.happy(-8); return "You hesitate, and something in their eyes dims. Perhaps another night."; } },
    ],
  },
  {
    id: "have_child", weight: 5, minAge: 18, maxAge: 9000,
    cond: c => c.relationships.some(n => n.role === "companion" && n.married && n.alive) && c.relationships.filter(n => n.kin === "Son" || n.kin === "Daughter").length < 10,
    text: c => { const sp = c.relationships.find(n => n.role === "companion" && n.married && n.alive); return `Your ${sp ? sp.kin.toLowerCase() : "spouse"} ${sp ? sp.name : ""} shares joyful news: a child is coming.`; },
    choices: [
      { label: "Welcome the child", result: (c, rng, A) => { const sp = c.relationships.find(n => n.role === "companion" && n.married && n.alive); const child = A.meet("family", { kin: rng.random() < 0.5 ? "Son" : "Daughter", affinity: 70, born: c.age, parent: sp ? sp.name : null }); if (sp) { if (!sp.geno) sp.geno = E.rollGenome(rng); child.geno = E.inheritGenome(E.playerGenome(c), sp.geno, rng); } A.happy(15); return `A child is born to your line — ${child.name}${sp ? `, ${sp.name}'s ${child.kin.toLowerCase()}` : ""}. A spark of your blood to carry the dao onward.`; } },
    ],
  },
  {
    id: "grandchild", weight: 4, minAge: 36, maxAge: 9000, cooldown: 10,
    cond: c => c.relationships.some(n => (n.kin === "Son" || n.kin === "Daughter") && n.alive && (c.age - (n.born || c.age)) >= 18),
    auto: (c, rng, A) => { const k = c.relationships.find(n => (n.kin === "Son" || n.kin === "Daughter") && n.alive && (c.age - (n.born || c.age)) >= 18); A.happy(10); c.reputation += 2; return `Joyful news from your ${k ? k.kin.toLowerCase() : "child"} ${k ? k.name : ""}: a grandchild is born, and the ${c.name.split(" ")[0]} bloodline flows on into a new generation.`; },
  },
  {
    id: "harem_jealousy", weight: 4, minAge: 16, maxAge: 9000,
    cond: c => c.relationships.filter(n => n.role === "companion" && n.alive).length >= 2,
    text: c => { const ls = c.relationships.filter(n => n.role === "companion" && n.alive); return `Two of your dao companions, ${ls[0]?.name || "one companion"} and ${ls[1]?.name || "another"}, fall to bitter quarrelling over your divided attentions.`; },
    choices: [
      { label: "Soothe them with wisdom and grace", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.charm + c.soul) / 400) { A.happy(8); for (const n of c.relationships) if (n.role === "companion" && n.alive) n.affinity = Math.min(100, n.affinity + 4); return "You speak to each heart in turn, and turn rivalry into household accord. Your household finds harmony — for now."; } A.happy(-6); const ls = c.relationships.filter(n => n.role === "companion" && n.alive); ls.forEach(n => n.affinity = Math.max(-100, n.affinity - 6)); return "Your clumsy words please no one; both feel slighted, and the chill in your home deepens."; } },
      { label: "Let them sort it out themselves", result: (c, rng, A) => { A.happy(-4); const ls = c.relationships.filter(n => n.role === "companion" && n.alive); ls.forEach(n => n.affinity = Math.max(-100, n.affinity - 4)); return "You stay out of it. The feud simmers; both grow a little cooler toward you."; } },
    ],
  },
  {
    id: "harem_harmony", weight: 3, minAge: 16, maxAge: 9000,
    cond: c => c.relationships.filter(n => n.role === "companion" && n.married && n.alive).length >= 2 && (c.charm + c.soul) >= 120,
    auto: (c, rng, A) => { A.happy(7); for (const n of c.relationships) if (n.role === "companion" && n.married && n.alive) n.affinity = Math.min(100, n.affinity + 3); return "Your dao companions move through your household like one mind in many bodies — a rare and harmonious union that is the envy of the cultivation world."; },
  },
  {
    id: "lover_neglected", weight: 3, minAge: 16, maxAge: 9000,
    cond: c => c.relationships.some(n => n.role === "companion" && n.alive && !n.married && n.affinity < 30),
    text: c => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity < 30); return `${n ? n.name : "A companion"}, long left wanting for your attention, asks quietly whether your heart is truly in this.`; },
    choices: [
      { label: "Rekindle the romance", result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity < 30); if (n) n.affinity = Math.min(100, n.affinity + 18); A.happy(4); return `You set everything aside for them, and the warmth returns to ${n ? n.name : "their"} eyes.`; } },
      { label: "Let them go", result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive && !x.married && x.affinity < 30); if (n) { n.role = "friend"; n.kin = null; } A.happy(-4); return `You part ways gently. ${n ? n.name : "They"} remains a friend, but the romance fades to memory.`; } },
    ],
  },

  /* --------------------------- adventure & fate ------------------------- */
  {
    id: "duel", weight: 6, minAge: 12, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none",
    text: () => "A swaggering cultivator blocks your path and demands a duel to \"test your worthless foundation\".",
    choices: [
      { label: "Accept the challenge", result: (c, rng, A) => ["You draw your qi and meet them blade to blade."].concat(A.fight()) },
      { label: "Talk your way out", result: (c, rng, A) => { if (rng.random() < 0.4 + c.charm / 200) { A.happy(2); return "A few smooth words and a saved-face exit. No blood spilled today."; } A.happy(-4); return ["They sneer and strike anyway — you have no choice but to fight!"].concat(A.fight()); } },
    ],
  },
  {
    id: "ruin", weight: 6, minAge: 12, maxAge: 9000, awakened: true,
    text: () => "Rumour spreads of an ancient ruin uncovered after a landslide, its wards already failing.",
    choices: [
      { label: "Venture inside", result: (c, rng, A) => { const r = rng.random(); if (r < 0.35) return ["You delve the ruin..."].concat(A.giveArtifact()); if (r < 0.6) { const t = A.learnTech(); return t ? `In a dusty jade slip you find a manual: ${t}!` : "You find only crumbling, illegible carvings."; } if (r < 0.8) { A.herbs(rng.randint(4, 10)); A.stones(rng.randint(10, 40)); return "You loot a cache of spirit herbs and stones before the ruin groans shut."; } return ["A guardian puppet still stalks the halls!"].concat(A.fight()); } },
      { label: "Too dangerous — stay away", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You let the treasure-mad fools rush in. Some never come out. Caution is its own wisdom."; } },
    ],
  },
  {
    id: "save_villager", weight: 5, minAge: 10, maxAge: 9000,
    text: () => "A spirit-beast rampages through a mortal village; screaming families flee before it.",
    choices: [
      { label: "Defend the innocent", result: (c, rng, A) => { const res = A.fight(); if (c.alive) { A.karma(12); A.happy(8); c.reputation += 3; res.push("The villagers kowtow in tearful gratitude. Word of your virtue spreads."); } return ["You plant yourself between the beast and the fleeing crowd."].concat(res); } },
      { label: "Save yourself", result: (c, rng, A) => { A.karma(-6); A.happy(-5); return "You slip away as the screams fade behind you. Survival has a taste, and it is ash."; } },
    ],
  },
  {
    id: "windfall", weight: 5, minAge: 6, maxAge: 9000,
    auto: (c, rng, A) => { const g = rng.randint(5, 20) * (c.realm + 1); A.stones(g); return `Fortune smiles: you stumble on a lost coin-pouch of ${g} spirit stones by the roadside.`; },
  },
  {
    id: "robbed", weight: 5, minAge: 8, maxAge: 9000,
    cond: c => c.spiritStones > 5,
    auto: (c, rng, A) => { if (rng.random() > c.luck / 250) { const lost = Math.max(1, Math.floor(c.spiritStones * rng.uniform(0.2, 0.5))); A.stones(-lost); A.happy(-5); return `Rogue cultivators waylay you and strip you of ${lost} spirit stones. You are lucky to keep your life.`; } return "A pickpocket reaches for your pouch — your spirit sense flares and they flee empty-handed."; },
  },
  {
    id: "spirit_spring", weight: 4, minAge: 8, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none",
    auto: (c, rng, A) => { A.qi(rng.uniform(0.5, 1.0)); A.heal(10); return "You discover a hidden spirit spring and bathe in its dense qi for days. Your cultivation surges and your body is cleansed."; },
  },
  {
    id: "bottleneck", weight: 6, minRealm: 2, awakened: true,
    text: () => "Your cultivation has stagnated for years. The next layer feels like a wall of solid jade.",
    choices: [
      { label: "Seek a flash of insight (meditate)", result: (c, rng, A) => { if (rng.random() < 0.3 + c.comprehension / 250) { A.qi(0.8); cap(c, "comprehension", 2); A.happy(6); return "Watching water wear stone, understanding breaks over you like dawn. The bottleneck dissolves."; } A.happy(-3); return "You sit in meditation for a season and grasp... nothing. The wall remains."; } },
      { label: "Pound through with raw qi", result: (c, rng, A) => { if (rng.random() < 0.5) { A.qi(0.5); return "Brute persistence chips the wall thinner. Progress, of a kind."; } A.heal(-12); A.happy(-4); return "You force your meridians too hard; qi backlashes and you cough blood."; } },
    ],
  },
  {
    id: "old_master", weight: 4, minAge: 12, maxAge: 9000,
    cond: c => !c.relationships.some(n => n.role === "master" && n.alive),
    text: () => "A ragged old drunk slumped outside a wine-shop fixes you with a gaze far too clear for a beggar.",
    choices: [
      { label: "Show respect, offer wine", result: (c, rng, A) => { if (rng.random() < 0.3 + c.charm / 250) { const n = A.meet("master", { affinity: 25 }); cap(c, "comprehension", 4); return `The "beggar" is a hidden expert. Impressed by your humility, ${n.name} takes you as a disciple!`; } cap(c, "comprehension", 1); return "He drains your wine, belches a riddle about \"the uncarved block\", and staggers off."; } },
      { label: "Walk past", result: () => "Just another drunk. You have cultivation to attend to." },
    ],
  },
  {
    id: "enemy_strikes", weight: 5, minAge: 14, maxAge: 9000,
    cond: c => c.relationships.some(n => n.role === "enemy" && n.alive),
    text: c => { const e = c.relationships.find(n => n.role === "enemy" && n.alive); return `Your enemy ${e ? e.name : ""} ambushes you on a lonely road, blade already drawn!`; },
    choices: [
      { label: "Stand and fight", result: (c, rng, A) => { const e = c.relationships.find(n => n.role === "enemy" && n.alive); const res = A.fight(e ? [e.name, A.power() * rng.uniform(0.8, 1.3), (c.realm + 1) * 6, "rogue"] : undefined); const won = res.some(m => m.includes("You slay the")); if (c.alive && e && won) { e.alive = false; res.push(`You end ${e.name}'s grudge for good.`); } return res; } },
    ],
  },
  {
    id: "auction", weight: 5, minAge: 14, minRealm: 2, awakened: true, maxAge: 9000,
    cond: c => c.spiritStones >= 50 * (c.realm + 1),
    text: c => { const cost = 50 * (c.realm + 1); return `An underground auction is selling a sealed treasure-chest of unknown grade. Bidding opens at ${cost} stones.`; },
    choices: [
      { label: "Bid on the mystery treasure", result: (c, rng, A) => { const cost = 50 * (c.realm + 1); if (c.spiritStones < cost) return "You can no longer afford the bid."; A.stones(-cost); if (rng.random() < 0.7) return ["The hammer falls to you. You crack the seal..."].concat(A.giveArtifact(rng.random() < 0.2 ? "Heaven" : "Earth")); A.happy(-5); return "The chest holds nothing but mocking laughter scrawled on silk. Swindled."; } },
      { label: "Watch and leave", result: () => "You pocket your stones and slip out before temptation wins." },
    ],
  },
  {
    id: "gamble", weight: 4, minAge: 12, maxAge: 9000,
    cond: c => c.spiritStones >= 10,
    speaker: () => "Spirit-Stone Cutting (赌石)",
    text: () => "An ore seller lays two uncut stones on a felt mat. One has a green seam, the other is crusted with iron. What lies beneath the rind is yours if you pay for the cut.",
    choices: [
      { label: "Cut the green-veined ore (10 stones)", cond: c => c.spiritStones >= 10, result: (c, rng, A) => {
        A.stones(-10);
        if (rng.random() < 0.45 + c.comprehension / 500) {
          A.stones(25);
          return "You follow the seam with your thumb and tell the cutter where to strike. A fan of clear crystal breaks free, worth twenty-five stones.";
        }
        return "The streak of green ends at the first cut. You take home a piece of pretty slag.";
      } },
      { label: "Cut the iron-crusted ore (20 stones)", cond: c => c.spiritStones >= 20, result: (c, rng, A) => {
        A.stones(-20);
        if (rng.random() < 0.25 + c.luck / 400) return ["The iron crust splits to reveal a core of spirit jade, warm to the touch."].concat(A.giveArtifact("Spirit"));
        return "The cutter works through the last of the iron. Inside lies a pocket of dust.";
      } },
      { label: "Watch the cutter at work", result: c => { cap(c, "comprehension", 1); return "You keep your purse closed and learn how the cutter listens to stone before striking."; } },
    ],
  },

  /* ---------------------------- family & loss --------------------------- */
  {
    id: "parent_illness", weight: 5, minAge: 8, maxAge: 60,
    cond: c => c.relationships.some(n => n.role === "family" && (n.kin === "Father" || n.kin === "Mother") && n.alive),
    text: c => {
      const parent = livingParent(c);
      return `${parent ? carerSubject(parent) + ", " + parent.name + "," : "A member of your family"} has fallen gravely ill. A cure exists — but it is costly.`;
    },
    choices: [
      { label: "Pay for spirit-medicine", cond: c => c.spiritStones >= 10, result: (c, rng, A) => { const p = c.relationships.find(n => n.role === "family" && (n.kin === "Father" || n.kin === "Mother") && n.alive); const cost = Math.min(c.spiritStones, 30 + c.realm * 10); A.stones(-cost); if (p) { p.affinity = Math.min(100, p.affinity + 15); } A.happy(4); return `You pour ${cost} stones into spirit-medicine. ${p ? p.name : "They"} recovers, gripping your hand in wordless thanks.`; } },
      { label: "You cannot afford it", result: (c, rng, A) => { const p = c.relationships.find(n => n.role === "family" && (n.kin === "Father" || n.kin === "Mother") && n.alive); if (p && rng.random() < 0.5) { p.alive = false; A.happy(-18); A.note(`${p.name} passed away.`); return `Without the cure, ${p.name} fades. You kneel at the graveside, helpless and grieving.`; } A.happy(-6); return `${p ? p.name : "They"} clings to life through sheer will. You vow to never be this powerless again.`; } },
    ],
  },
  {
    id: "parent_pride", weight: 4, minAge: 8, maxAge: 50, awakened: true,
    cond: c => c.realm >= 2 && !!livingParent(c),
    auto: (c, rng, A) => { A.happy(8); A.kinAdjust("father", 4); A.kinAdjust("mother", 4); return "You return home in fine robes, your cultivation plain to see. Your family weeps with pride; neighbours and old acquaintances gather in awe."; },
  },

  /* ----------------------------- high realm ----------------------------- */
  {
    id: "epiphany", weight: 4, minRealm: 4, awakened: true,
    auto: (c, rng, A) => { A.qi(rng.uniform(0.6, 1.4)); cap(c, "comprehension", 2); return "Beneath a sky of falling stars, a fragment of the great dao reveals itself to you. Your foundation deepens."; },
  },
  {
    id: "sect_war", weight: 4, minRealm: 3, awakened: true,
    cond: c => c.sectKey,
    text: () => "War-drums sound: a rival sect marches on your mountain. The elders call every disciple to the front.",
    choices: [
      { label: "Fight on the front line", result: (c, rng, A) => { const res = A.fight(); if (c.alive) { const cc = 40 + c.sectRank * 12; c.contribution += cc; c.reputation += 4; c.sectMissions = (c.sectMissions || 0) + 1; res.push(`Your sect repels the invaders. Your valour earns ${cc} contribution, renown, and a mark of merit.`); } return ["You take your place in the battle-line."].concat(res); } },
      { label: "Hold the rearguard (safer)", result: (c, rng, A) => { c.contribution += 12; A.happy(-1); return "You guard the wounded and the wards at the rear. Honest service, if no glory."; } },
      { label: "Hide until it passes", result: (c, rng, A) => { c.reputation -= 6; A.happy(-4); return "You cower in the herb-cellar while others bleed. The sect remembers cowards."; } },
    ],
  },
  {
    id: "elder_favor", weight: 4, awakened: true, cond: c => c.sectKey && c.sectRank >= 1, cooldown: 6,
    text: c => `Word comes from your sect's inner hall: a senior elder has taken note of your diligence and offers a private word.`,
    choices: [
      { label: "Show humble respect", result: (c, rng, A) => { c.contribution += rng.randint(20, 45); if (rng.random() < 0.4) { cap(c, "comprehension", 2); return "The elder shares a fragment of dao insight and commends you to the sect master."; } return "The elder marks you as a disciple to watch. Your standing in the sect rises."; } },
      { label: "Ask for a personal teaching", result: (c, rng, A) => { if (rng.random() < 0.35 + c.charm / 250) { const t = A.learnTech(); if (t) return `Impressed by your boldness, the elder imparts an art: ${t}!`; A.qi(0.35); return "The elder nods and quickens your cultivation with a guided circulation."; } A.happy(-2); c.contribution = Math.max(0, c.contribution - 5); return "The elder finds you presumptuous and waves you off."; } },
    ],
  },
  {
    id: "rival_disciple", weight: 4, minRealm: 2, awakened: true, cond: c => c.sectKey, cooldown: 5,
    text: () => "A swaggering senior disciple blocks the training hall. \"Let's see if you know your place,\" they say, smiling as they challenge you to a friendly bout.",
    choices: [
      { label: "Accept the bout", result: (c, rng, A) => { if (rng.random() < 0.4 + c.comprehension / 300 + c.constitution / 300) { c.contribution += 18; c.reputation += 2; cap(c, "comprehension", 1); return "You best your senior before the watching disciples; your name rises in the inner halls."; } A.heal(-8); A.happy(-3); return "He drubs you soundly and struts off. You nurse bruises and a grudge."; } },
      { label: "Bow out gracefully", result: (c, rng, A) => { cap(c, "soul", 1); return "You decline with a calm word. Let him crow; a still heart needs no audience."; } },
    ],
  },
  {
    id: "own_sect_raided", weight: 4, awakened: true, cond: c => c.ownSect && c.ownSect.prestige >= 30,
    text: c => `A jealous rival sect, galled by the rise of the ${c.ownSect.name}, raids your mountain seat in the night!`,
    choices: [
      { label: "Lead the defence yourself", result: (c, rng, A) => { const res = A.fight(); if (c.alive) { c.ownSect.prestige += 25; c.reputation += 5; res.push(`You throw back the raiders at the gates of the ${c.ownSect.name}. Your legend — and your sect's — grows.`); } return ["You rush to the wall as alarm-gongs ring."].concat(res); } },
      { label: "Let the elders handle it", result: (c, rng, A) => { const lost = rng.randint(10, 25); c.ownSect.prestige = Math.max(0, c.ownSect.prestige - lost); c.ownSect.members = Math.max(0, c.ownSect.members - rng.randint(2, 6)); A.happy(-4); return `Your disciples fight without you and are scattered; the ${c.ownSect.name} loses face and followers.`; } },
    ],
  },
  /* ------------------------------ nemesis ------------------------------- */
  {
    id: "destined_rival", weight: 8, minAge: 8, maxAge: 18, awakened: true, once: true,
    cond: c => !c.relationships.some(n => n.role === "nemesis" && n.alive),
    text: () => "A gifted, arrogant peer humiliates you before a watching crowd, sneering that you will never amount to anything. The shame burns.",
    choices: [
      { label: "Swear to surpass them", result: (c, rng, A) => { const n = A.makeNemesis("a public humiliation in your youth"); cap(c, "comprehension", 2); A.happy(-4); return `You meet ${n.name}'s eyes and silently vow to grind their pride to dust. A lifelong rivalry is born. (See them in the People tab.)`; } },
      { label: "Swallow it calmly", result: (c, rng, A) => { const n = A.makeNemesis("a public humiliation in your youth"); cap(c, "soul", 2); return `You bow your head and walk away — but ${n.name} marks you as a rival, and will not let it rest.`; } },
    ],
  },
  {
    id: "nemesis_surge", weight: 4, awakened: true,
    cond: c => c.relationships.some(n => n.role === "nemesis" && n.alive),
    auto: (c, rng, A) => { const n = A.nemesis(); if (n) n.power *= rng.uniform(1.12, 1.28); return `Word reaches you: your nemesis ${n ? n.name : ""} has stumbled into a fortuitous chance and surged in power. The gap yawns wider.`; },
  },
  {
    id: "nemesis_taunt", weight: 5, awakened: true,
    cond: c => c.relationships.some(n => n.role === "nemesis" && n.alive),
    text: c => { const n = c.relationships.find(x => x.role === "nemesis" && x.alive); return `${n ? n.name : "Your nemesis"} struts past with a retinue, loudly mocking your "pitiful" cultivation for all to hear.`; },
    choices: [
      { label: "Redouble your training", result: (c, rng, A) => { cap(c, "comprehension", 2); A.happy(-3); return "You answer with silence and sweat. Their scorn becomes fuel."; } },
      { label: "Answer their challenge now", result: (c, rng, A) => { const n = A.nemesis(); if (!n) return "You spin to answer — but they have already melted back into the crowd."; return ["Blood rushes to your head — you call them out on the spot!"].concat(A.fight([n.name, n.power, (c.realm + 1) * 6, "rogue"])); } },
    ],
  },
  {
    id: "nemesis_ambush", weight: 4, minRealm: 2, awakened: true,
    cond: c => c.relationships.some(n => n.role === "nemesis" && n.alive),
    auto: (c, rng, A) => { const n = A.nemesis(); if (!n) return "You sense a hostile gaze on the road, but it fades before you can place it."; return ["Your nemesis " + n.name + " ambushes you on a lonely mountain road!"].concat(A.fight([n.name, n.power, (c.realm + 1) * 7, "rogue"])); },
  },
  /* ----------------------- reputation & world standing ------------------ */
  {
    id: "sect_invitation", weight: 6, awakened: true, once: true,
    cond: c => c.reputation >= 45 && !c.sectKey && !c.ownSect && c.realm >= 1,
    text: c => `Your name has spread. Envoys arrive bearing jade seals and offer you a place as ${invitationRank(c) === 2 ? "a" : "an"} ${rankName(invitationRank(c))}.`,
    choices: [
      { label: "Accept the honour", result: (c, rng, A) => {
        const key = c.realm >= 2 ? "heavensword" : "azure";
        const rank = invitationRank(c);
        if (!enroll(c, key, rank, { contribution: [0, 40, 80][rank], missions: [0, 2, 5][rank] }))
          return "The envoys withdraw the offer before you can accept.";
        const name = D.SECT_BY_KEY[key][1];
        A.note(`Entered the ${name} as ${rankName(rank)} by invitation.`);
        return `You don the robes of the ${name}. The gate elder enters your name in the register of ${rankName(rank)}s.`;
      } },
      { label: "Decline — walk your own road", result: (c, rng, A) => { cap(c, "soul", 1); c.reputation += 2; return "You bow and refuse. A rogue cultivator beholden to none — the elders leave impressed despite themselves."; } },
    ],
  },
  {
    id: "grand_banquet", weight: 5, awakened: true,
    cond: c => c.reputation >= 40,
    text: () => "You are seated as a guest of honour at a grand cultivators' banquet, wine flowing and dao-debate sparkling.",
    choices: [
      { label: "Mingle with the elite", result: (c, rng, A) => { c.reputation += 3; A.happy(6); if (!c.relationships.some(n => n.role === "companion" && n.alive) && rng.random() < 0.3) { const n = A.meet("companion", { affinity: 26 }); return `Amid the lanterns, ${n.name} seeks you out, and something kindles.`; } const f = A.meet("friend", { affinity: 18 }); return `You trade dao insights with ${f.name}; a useful friendship forms.`; } },
      { label: "Watch from the shadows", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You observe the powerful and learn the shape of their ambitions."; } },
    ],
  },
  {
    id: "admirer_gifts", weight: 4, awakened: true, cond: c => c.reputation >= 80,
    auto: (c, rng, A) => { const g = rng.randint(20, 60); A.stones(g); c.pills += 1; A.happy(3); return `Admirers and hangers-on crowd your gates with tribute.`; },
  },
  {
    id: "bounty_hunter", weight: 6, awakened: true, minRealm: 1,
    cond: c => c.reputation <= -25 || c.karma <= -60,
    auto: (c, rng, A) => ["A bounty hunter, lured by the price on your head, falls upon you!"].concat(A.fight(["a Bounty Hunter", A.power() * rng.uniform(1.0, 1.4), (c.realm + 1) * 8, "rogue"])),
  },
  {
    id: "shunned", weight: 4, awakened: true, cond: c => c.reputation <= -15,
    auto: (c, rng, A) => { A.happy(-4); return "Doors slam as you pass; merchants refuse your custom and mothers usher their children indoors. Infamy has its price."; },
  },
  /* ------------------------- disciples & lineage ------------------------ */
  {
    id: "grateful_disciple", weight: 4, awakened: true,
    cond: c => c.relationships.some(n => n.role === "disciple" && n.alive),
    auto: (c, rng, A) => { const d = c.relationships.find(n => n.role === "disciple" && n.alive); const g = rng.randint(10, 30) * (c.realm + 1); A.stones(g); c.reputation += 2; A.happy(3); return `Your disciple ${d ? d.name : ""} returns from a journey laden with gifts and tales of upholding your name.`; },
  },
  {
    id: "heart_demon_whisper", weight: 5, awakened: true,
    cond: c => typeof c.happiness === "number" && c.happiness < 30,
    text: () => "In the small hours, a voice that sounds like your own whispers that the dao is a lie, that none of it matters.",
    choices: [
      { label: "Sit and confront the doubt", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 200) { A.happy(15); cap(c, "soul", 3); return "You meet the heart-demon's eyes and name it for what it is. It dissolves. Your dao heart emerges tempered."; } A.happy(-8); A.heal(-8); return "The doubt sinks its teeth deep. You spiral, your qi growing turbid and unstable."; } },
      { label: "Drown it in cultivation", result: (c, rng, A) => { A.qi(0.3); A.happy(-3); return "You bury the whisper under relentless work. It quiets — for now. But it is not gone."; } },
    ],
  },

  /* ===================== additional childhood (ages 1-10) ============== */
  {
    id: "child_firstword", weight: 5, minAge: 1, maxAge: 3, awakened: false, once: true,
    auto: (c, rng, A) => { cap(c, "comprehension", 1); return rng.choice([`Your first word isn't "mama" or "papa" — it's "dao." ${feverCaregiver(c) ? carerSubject(feverCaregiver(c)) + " looks at you in wonder." : "Someone stops to listen."}`, `You babble a string of nonsense that a wandering monk swears is an ancient mantra.`]); },
  },
  {
    id: "child_flyby", weight: 6, minAge: 3, maxAge: 11, awakened: false,
    auto: (c, rng, A) => { A.happy(5); A.qi(0.1); return "A sword-riding cultivator streaks across the sky, robes snapping in the wind. You stare upward for hours, a longing kindling in your small chest."; },
  },
  {
    id: "child_storyteller", weight: 6, minAge: 4, maxAge: 10, awakened: false,
    auto: (c, rng, A) => { cap(c, "comprehension", rng.randint(1, 2)); return "A blind storyteller spins tales of immortals and demon-kings by the well. You hang on every word and remember them all."; },
  },
  {
    id: "child_nightmare", weight: 4, minAge: 2, maxAge: 9, awakened: false,
    auto: (c, rng, A) => { if (rng.random() < 0.5) { cap(c, "soul", 1); return "You wake screaming from a dream of a thousand eyes in the dark — but in facing it, your spirit toughens."; } A.happy(-4); return "Night terrors plague you for a week. You lie awake counting your breaths until dawn."; },
  },
  {
    id: "child_lost", weight: 5, minAge: 3, maxAge: 8, awakened: false,
    text: () => "You wander off chasing a butterfly and find yourself lost and alone as dusk falls.",
    choices: [
      { label: "Stay calm and retrace your steps", result: (c, rng, A) => { cap(c, "comprehension", 1); A.happy(2); return "You keep your head, follow the stream home, and stride in just after dark — quietly proud."; } },
      { label: "Cry for help", result: (c, rng, A) => { const carer = feverCaregiver(c); if (carer) return `${carerSubject(carer)} hears your cries and follows them through the dark. You have never been so glad to see a familiar face.`; const f = A.meet("friend", { affinity: 16 }); return `A kindly older child, ${f.name}, finds you and shows you the way back. A friendship begins.`; } },
    ],
  },
  {
    id: "child_festival", weight: 6, minAge: 4, maxAge: 11, awakened: false,
    text: () => "The harvest festival fills the streets with lanterns, sweets and stilt-walkers.",
    choices: [
      { label: "Watch the fireworks, wide-eyed", result: (c, rng, A) => { A.happy(7); return "You gorge on candied hawthorn and gape at the fireworks until you fall asleep with sugar still on your fingers."; } },
      { label: "Pocket a vendor's coins", result: (c, rng, A) => { if (rng.random() < 0.5) { A.stones(rng.randint(1, 4)); A.karma(-2); return "Small fingers, quick work. You're a few coins richer and no one the wiser."; } A.happy(-5); return "A meaty hand seizes your wrist. You earn a thrashing and a scolding in front of everyone."; } },
    ],
  },
  {
    id: "child_river", weight: 4, minAge: 5, maxAge: 10, awakened: false,
    text: () => "The older children dare you to swim across the swift summer river.",
    choices: [
      { label: "Take the dare", result: (c, rng, A) => { if (rng.random() < 0.55 + c.constitution / 300) { cap(c, "constitution", 2); A.happy(5); return "You fight the current and haul yourself up the far bank, gasping and triumphant."; } A.heal(-12); A.happy(-4); return "The current drags you under; a farmer fishes you out half-drowned. You cough up river-water for days."; } },
      { label: "Refuse", result: (c, rng, A) => { A.happy(-2); return "They jeer and call you a coward, but you keep your dry skin and your good sense."; } },
    ],
  },
  {
    id: "child_temple", weight: 5, minAge: 4, maxAge: 11, awakened: false,
    text: () => "At the mountain temple, a wrinkled monk studies your face a moment too long.",
    choices: [
      { label: "Bow and ask his blessing", result: (c, rng, A) => { cap(c, "comprehension", 2); A.happy(3); A.karma(2); return `The monk presses a thumb to your brow. "A curious fate," he murmurs, and gives you a prayer-bead.`; } },
      { label: c => { const carer = feverCaregiver(c); return carer ? "Hide behind " + carerLabel(carer) : "Shrink back behind a pillar"; }, result: () => "You shy away. The monk only smiles and returns to his sweeping." },
    ],
  },
  {
    id: "child_stray", weight: 5, minAge: 3, maxAge: 9, awakened: false,
    auto: (c, rng, A) => { A.happy(6); cap(c, "charm", 1); return "A scrawny stray dog adopts you, trailing you everywhere. You share your scraps and name it after a hero from the storyteller's tales."; },
  },
  {
    id: "child_lean_year", weight: 4, minAge: 2, maxAge: 9, awakened: false,
    cond: c => ["slave", "beggar", "peasant", "hunter", "nomad", "fallen"].includes(c.backgroundKey),
    text: () => "A long winter thins the food stores. Every meal is smaller than the last.",
    choices: [
      { label: "Give your share to a sibling", cond: c => c.relationships.some(n => n.alive && (n.kin === "Brother" || n.kin === "Sister")), result: (c, rng, A) => { A.karma(3); A.heal(-8); A.kinAdjust("brother", 5); A.kinAdjust("sister", 5); return "You go to bed with an empty belly so the little ones can eat. It marks you — gaunt, but good."; } },
      { label: "Forage in the hills", result: (c, rng, A) => { if (rng.random() < 0.6) { A.herbs(rng.randint(1, 3)); return "You learn which roots and berries are safe, and bring home what you can. The hills become your larder."; } A.heal(-6); return "You eat the wrong mushrooms and spend two days violently ill."; } },
      { label: "Make your share last", result: (c, rng, A) => { A.heal(-4); cap(c, "constitution", 1); return "You save half your portion for morning. Winter teaches you how far a single bowl can stretch."; } },
    ],
  },

  /* ===================== additional youth (ages 6-17) ================== */
  {
    id: "youth_competition", weight: 6, minAge: 8, maxAge: 16,
    text: () => "A village contest of wits and strength is held; children from miles around compete for a silver tael.",
    choices: [
      { label: "Compete with all your heart", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.constitution + c.comprehension) / 500) { A.stones(rng.randint(3, 8)); c.reputation += 2; A.happy(6); return "You win! The silver is yours, and the village remembers your name."; } A.happy(-2); cap(c, "constitution", 1); return "You don't place, but you give a good showing and learn from those who beat you."; } },
      { label: "Watch from the sidelines", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You study every match instead, learning more about people than any prize could teach."; } },
    ],
  },
  {
    id: "youth_streetfight", weight: 5, minAge: 9, maxAge: 16,
    text: () => "A gang of older toughs corners you in an alley, demanding your coin.",
    choices: [
      { label: "Fight your way out", result: (c, rng, A) => { if (rng.random() < 0.4 + c.constitution / 250) { cap(c, "constitution", 2); c.reputation += 1; A.happy(4); return "You bloody two of them and bolt. Word spreads that you're not to be trifled with."; } A.heal(-12); A.stones(-Math.min(c.spiritStones, 3)); return "They beat you down and take what little you have. You limp home nursing your pride."; } },
      { label: "Talk fast", result: (c, rng, A) => { if (rng.random() < 0.4 + c.charm / 250) { cap(c, "charm", 1); return "A clever line and a confident grin — somehow they laugh and let you pass."; } A.stones(-Math.min(c.spiritStones, 3)); return "Your words fail; they take your coin and shove you in a puddle."; } },
    ],
  },
  {
    id: "youth_oddmentor", weight: 4, minAge: 8, maxAge: 16, once: true,
    text: () => "A one-armed veteran sharpening knives by the gate offers to teach you \"something useful.\"",
    choices: [
      { label: "Accept the lesson", result: (c, rng, A) => { cap(c, "constitution", 2); cap(c, "comprehension", 1); return "For a season he drills you in footwork, breathing and the reading of an opponent's eyes. It sticks with you for life."; } },
      { label: "Politely decline", result: () => "You bow and move on. He shrugs and returns to his whetstone." },
    ],
  },
  {
    id: "youth_firstcrush", weight: 5, minAge: 13, maxAge: 17,
    cond: c => !c.relationships.some(n => n.role === "companion" && n.alive),
    text: () => "Your heart does something strange and new whenever a certain someone you have grown used to seeing passes by.",
    choices: [
      { label: "Work up the courage to talk to them", result: (c, rng, A) => { if (rng.random() < 0.4 + c.charm / 200) { const n = A.meet("friend", { affinity: 22 }); A.happy(8); return `You stammer out a greeting and ${n.name} smiles back. A sweet, awkward friendship blooms.`; } A.happy(-5); return "You freeze, say something idiotic, and flee crimson-faced. Mortifying."; } },
      { label: "Admire from afar", result: (c, rng, A) => { A.happy(2); cap(c, "charm", 1); return "You compose terrible poetry in secret and never send it. By spring, the verses are almost good."; } },
    ],
  },
  {
    id: "youth_forbidden_book", weight: 4, minAge: 10, maxAge: 16, once: true,
    text: () => "You find a water-stained manual hidden under a loose floorboard in an abandoned house.",
    choices: [
      { label: "Study it in secret", result: (c, rng, A) => { const t = A.learnTech(); cap(c, "comprehension", 1); return t ? `The crabbed script slowly yields its secrets: you teach yourself ${t}!` : "The pages are too damaged to decipher, but puzzling over them sharpens your mind."; } },
      { label: "Hand it to the elders", result: (c, rng, A) => { c.reputation += 3; A.karma(2); return "You turn the dangerous text over to the village elders, who commend your honesty."; } },
    ],
  },

  /* ===================== additional adult / any (16+) ================== */
  {
    id: "wandering_monk_riddle", weight: 5, minAge: 12, maxAge: 9000,
    text: () => `A travelling monk bars the road with a riddle: "What grows the heavier the more you take from it?"`,
    choices: [
      { label: '"A grave."', result: (c, rng, A) => { cap(c, "comprehension", 2); A.happy(3); A.karma(1); return "The monk's eyes crinkle. \"Just so.\" He gifts you a pearl of insight before walking on."; } },
      { label: '"A debt."', result: (c, rng, A) => { cap(c, "comprehension", 1); return "\"A worldly answer, but not a wrong one,\" he allows, and shares a smaller wisdom."; } },
      { label: "Push past, impatient", result: (c, rng, A) => { A.happy(-2); return "You shoulder past. The monk sighs at the back of your head, disappointed."; } },
    ],
  },
  {
    id: "meteor_shower", weight: 4, minAge: 10, maxAge: 9000, awakened: true,
    auto: (c, rng, A) => { A.qi(rng.uniform(0.2, 0.5)); cap(c, "comprehension", 1); return "You cultivate beneath a sky raining silver fire. The cosmos feels close enough to touch, and your dao-heart drinks it in."; },
  },
  {
    id: "beggar_immortal", weight: 4, minAge: 12, maxAge: 9000,
    cond: c => c.spiritStones > 0,
    text: () => "A filthy beggar with strangely clear eyes holds out a cracked bowl as you pass.",
    choices: [
      { label: "Give freely", result: (c, rng, A) => { A.stones(-1); A.karma(4); if (rng.random() < 0.3) { return [...A.giveArtifact()].concat("The \"beggar\" presses something into your hand, winks, and is simply... gone."); } A.happy(3); return "You drop in a coin without a second thought. The beggar murmurs a blessing that lingers warm in your chest."; } },
      { label: "Ignore them", result: (c, rng, A) => { A.karma(-1); return "You walk past. When you glance back, the beggar — and the alley — are empty."; } },
    ],
  },
  {
    id: "traveling_merchant", weight: 5, minAge: 12, maxAge: 9000,
    cond: c => c.spiritStones >= 15,
    text: () => "A grinning merchant unrolls a cloth of curios: \"For you, friend, a special price on a sealed mystery box!\"",
    choices: [
      { label: "Buy the mystery box (15 stones)", result: (c, rng, A) => { A.stones(-15); const r = rng.random(); if (r < 0.35) return [...A.giveArtifact()]; if (r < 0.6) { A.herbs(rng.randint(3, 8)); return "Inside: a fragrant bundle of spirit herbs."; } if (r < 0.8) { c.pills += rng.randint(1, 2); return "Inside: a small jar of pills."; } A.happy(-3); return "Inside: sawdust and a rude note. Swindled!"; } },
      { label: "Haggle, then decline", result: (c, rng, A) => { cap(c, "charm", 1); return "You talk him in circles for sport, buy nothing, and leave him scratching his head."; } },
    ],
  },
  {
    id: "drinking_contest", weight: 4, minAge: 16, maxAge: 9000,
    text: () => "At a roadside tavern, a red-faced cultivator slams down a jug and challenges you to drink him under the table.",
    choices: [
      { label: "Accept the challenge", result: (c, rng, A) => { if (rng.random() < 0.4 + c.constitution / 250) { c.reputation += 2; A.happy(6); const f = A.meet("friend", { affinity: 20 }); return `You drink the braggart senseless. The whole tavern toasts you, and ${f.name} becomes a fast friend.`; } A.heal(-6); A.happy(-3); return "You wake in a ditch the next morning with no memory and no coin-purse."; } },
      { label: "Decline graciously", result: (c, rng, A) => { cap(c, "soul", 1); return "You raise a cup of tea instead. Clear-headed, you watch the fool drink himself into a stupor."; } },
    ],
  },
  {
    id: "old_friend", weight: 4, minAge: 18, maxAge: 9000,
    cond: c => c.relationships.some(n => n.role === "friend" && n.alive),
    auto: (c, rng, A) => { const f = c.relationships.find(n => n.role === "friend" && n.alive); A.happy(7); if (f) f.affinity = Math.min(100, f.affinity + 8); return `You cross paths with your old friend ${f ? f.name : ""} in a faraway city. You talk until dawn of all the roads you've walked apart.`; },
  },
  {
    id: "poison_plot", weight: 3, minAge: 16, maxAge: 9000, awakened: true,
    cond: c => c.reputation >= 20 || c.spiritStones >= 50,
    text: () => "At a banquet, you notice your wine-cup smells faintly of bitter almonds — poison.",
    choices: [
      { label: "Feign a drink, then expose the poisoner", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 250) { c.reputation += 4; A.karma(2); const n = A.meet("enemy", { affinity: -45 }); return `You pretend to sip, catch the culprit's eager glance, and denounce ${n.name} before the whole hall. A new enemy, and a sharpened reputation.`; } A.heal(-15); return "You misjudge the timing and swallow a mouthful. You survive, but spend a feverish month purging the toxin."; } },
      { label: "Quietly pour it out and leave", result: (c, rng, A) => { A.happy(-3); return "You tip the wine into a potted plant and slip away. Someone wants you dead — but who?"; } },
    ],
  },
  {
    id: "spirit_storm", weight: 4, minAge: 10, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none",
    text: () => "The sky turns violet and a storm of wild, dense spirit-qi rolls over the land.",
    choices: [
      { label: "Cultivate within the storm", result: (c, rng, A) => { if (rng.random() < 0.6) { A.qi(rng.uniform(0.4, 0.9)); return "You open your meridians to the raging qi and ride the storm to a surge of progress."; } A.heal(-14); A.happy(-3); return "The qi proves too violent; it savages your meridians and you cough blood for days."; } },
      { label: "Shelter and wait it out", result: (c, rng, A) => { A.qi(0.1); return "You hunker in a cave until the storm passes. Safe, if unspectacular."; } },
    ],
  },
  {
    id: "lantern_festival", weight: 5, minAge: 14, maxAge: 9000,
    text: () => "A great lantern festival lights the river with a thousand floating flames.",
    choices: [
      { label: "Float a lantern with a wish", result: (c, rng, A) => { A.happy(8); if (!c.relationships.some(n => n.role === "companion" && n.alive) && c.age >= D.ageMin("romance") && rng.random() < 0.25) { const n = A.meet("companion", { affinity: 24 }); return `As your lantern drifts off, your hand brushes another's at the rail — ${n.name}. Fate, perhaps.`; } return "You whisper a wish and watch your light join the river of stars. Your heart eases."; } },
      { label: "Sell trinkets to the crowd", result: (c, rng, A) => { A.stones(rng.randint(4, 12)); return "You hawk paper charms to lovers and families, turning a tidy profit on the festival mood."; } },
    ],
  },

  /* ===================== high-realm trials (Golden Core+) ============== */
  {
    id: "closed_door_seclusion", weight: 5, minRealm: 4, awakened: true,
    text: () => "You feel a breakthrough trembling just out of reach. The temptation to seal yourself in seclusion for a long retreat is strong.",
    choices: [
      { label: "Enter closed-door seclusion", result: (c, rng, A) => { if (rng.random() < 0.55 + c.comprehension / 300) { A.qi(rng.uniform(0.8, 1.5)); cap(c, "comprehension", 2); return "Months blur into one breath. You emerge gaunt, hollow-eyed — and far stronger. The wall is gone."; } A.heal(-10); A.happy(-5); return "You sit and sit, but the dao will not come. You emerge stiff, frustrated, and no closer."; } },
      { label: "Keep walking the world", result: (c, rng, A) => { cap(c, "soul", 1); A.happy(3); return "The dao is found in living, not hiding, you decide. You stay among the dust of the mortal road."; } },
    ],
  },
  {
    id: "tribulation_omen", weight: 4, minRealm: 4, awakened: true, cooldown: 12,
    auto: (c, rng, A) => { A.happy(-3); cap(c, "soul", 1); return "Black clouds gather unseasonably whenever your qi surges. The heavens have taken note of you; a tribulation waits somewhere down your road. You steel your dao-heart."; },
  },
  {
    id: "enlightenment_tree", weight: 4, minRealm: 5, awakened: true, once: true,
    text: () => "Deep in an ancient forest you find a withered tree under which, legend says, a long-dead immortal once attained the dao.",
    choices: [
      { label: "Sit beneath it and meditate", result: (c, rng, A) => { A.qi(rng.uniform(1.0, 2.0)); cap(c, "comprehension", 4); cap(c, "soul", 2); return "Echoes of an ancient enlightenment seep into you across the centuries. You rise with the world made suddenly, terribly clear."; } },
      { label: "Leave the sacred ground undisturbed", result: (c, rng, A) => { A.karma(5); return "Some places are not yours to take from. You bow, leave an offering, and walk on lighter for it."; } },
    ],
  },
  {
    id: "immortal_inheritance", weight: 3, minRealm: 5, awakened: true, once: true,
    cond: c => c.comprehension >= 30,
    text: () => "A drifting fragment of an immortal's memory-jade finds you, recognizing a kindred dao. It offers its inheritance — but the trial will scour your very soul.",
    choices: [
      { label: "Accept the soul-trial", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 300) { const t = A.learnTech(); A.qi(1.5); cap(c, "comprehension", 3); const a = A.giveArtifact("Heaven"); return ["You endure the searing trial and claim the inheritance — knowledge, power, and a treasure across the ages.", t ? `You comprehend ${t}.` : "Ancient insight floods your meridians."].concat(a); } A.heal(-25); A.happy(-10); return "The trial is too much; the memory-jade shatters and the backlash leaves you bleeding from the eyes. You barely cling to sanity."; } },
      { label: "Refuse — it is not your dao", result: (c, rng, A) => { cap(c, "soul", 2); return "You will reach immortality on your own road or not at all. The jade dims, almost approving, and crumbles to dust."; } },
    ],
  },
  {
    id: "demon_invasion", weight: 4, minRealm: 4, awakened: true,
    cond: c => c.karma > -40,
    text: () => "A tide of corpse-fiends and devil-path cultivators pours out of a torn rift, swarming toward a city of mortals and weak cultivators.",
    choices: [
      { label: "Stand against the tide", result: (c, rng, A) => { const res = A.fight(["a Devil-Path Vanguard", A.power() * rng.uniform(1.0, 1.4), (c.realm + 1) * 8, "rogue"]); if (c.alive) { A.karma(15); c.reputation += 8; res.push("You hold the line until reinforcements come. The city erects a shrine in your name."); } return ["You plant your feet between the fiends and the fleeing thousands."].concat(res); } },
      { label: "Evacuate who you can", result: (c, rng, A) => { A.karma(6); A.happy(-4); A.stones(-Math.min(c.spiritStones, 10)); return "You can't beat the horde, but you spend yourself shepherding mortals out the eastern gate. Not glory — but lives."; } },
    ],
  },
  {
    id: "dao_debate", weight: 5, minRealm: 3, awakened: true,
    text: () => "At a convocation of cultivators, an arrogant elder challenges all comers to a debate on the nature of the dao.",
    choices: [
      { label: "Cross words with the elder", result: (c, rng, A) => { if (rng.random() < 0.35 + c.comprehension / 250) { cap(c, "comprehension", 3); c.reputation += 4; A.happy(6); return "Your insight cuts cleaner than his centuries of dogma. The hall murmurs your name."; } A.happy(-4); cap(c, "comprehension", 1); return "He runs verbal circles around you, but you learn from the loss."; } },
      { label: "Listen and refine your own dao", result: (c, rng, A) => { cap(c, "comprehension", 2); return "You stay silent, absorbing every argument, sharpening your private understanding."; } },
    ],
  },
  {
    id: "ascension_call", weight: 3, minRealm: 8, awakened: true, cooldown: 15,
    auto: (c, rng, A) => { A.qi(rng.uniform(0.5, 1.0)); cap(c, "soul", 2); return "On still nights you hear it now: a faint bell tolling from beyond the sky, where the true immortals dwell. The Nine Heavens are calling you home."; },
  },

  /* ===================== relationships, deepened ====================== */
  {
    id: "child_awakens", weight: 6, awakened: true, once: false, cooldown: 20,
    cond: c => c.relationships.some(n => (n.kin === "Son" || n.kin === "Daughter") && n.alive && (c.age - (n.born || c.age)) >= 6 && !n._awakened),
    text: c => { const k = c.relationships.find(n => (n.kin === "Son" || n.kin === "Daughter") && n.alive && (c.age - (n.born || c.age)) >= 6 && !n._awakened); return `Your child ${k ? k.name : ""} reaches the age of awakening. The testing-stone is brought out before the family.`; },
    choices: [
      { label: "Watch with bated breath", result: (c, rng, A) => {
        const k = c.relationships.find(n => (n.kin === "Son" || n.kin === "Daughter") && n.alive && !n._awakened);
        if (!k) return "The moment passes.";
        k._awakened = true;
        const rootKey = (k.geno && k.geno.rootKey) || "waste";   // the root they inherited at birth
        const row = D.ROOT_TYPES.find(r => r[0] === rootKey);
        const tier = D.ROOT_TIER[rootKey] || 0;
        E.ensureNpcProfile(k, rng, { realm: 0 });                // they begin their own cultivation now
        k.power = Math.max(k.power || 0, A.power() * (0.18 + tier * 0.05));
        k.affinity = Math.min(100, k.affinity + 8);
        if (rootKey === "none") { A.happy(-4); return `The testing-stone stays dull and grey — ${k.name} has no spiritual root. Your heart aches for them; you resolve they shall walk the body-tempering road instead.`; }
        if (tier >= 4) { A.happy(18); c.reputation += 5; return `The stone BLAZES like a captured sun — ${k.name} has awakened a ${row[1]}! A heaven-blessed heir; your bloodline's glory is assured.`; }
        if (tier >= 2) { A.happy(12); c.reputation += 2; return `The stone shines clean and bright — ${k.name} has a ${row[1]}. A genuine talent to carry the dao onward.`; }
        A.happy(4); return `The stone glows only faintly — ${k.name} has a ${row[1]}. A humble root, but you vow to give them every chance you never had.`;
      } },
    ],
  },
  {
    id: "disciple_breakthrough", weight: 5, awakened: true, cooldown: 6,
    cond: c => c.relationships.some(n => n.role === "disciple" && n.alive),
    auto: (c, rng, A) => { const d = c.relationships.find(n => n.role === "disciple" && n.alive); if (d) { d.power = (d.power || A.power() * 0.3) * rng.uniform(1.15, 1.35); d.affinity = Math.min(100, d.affinity + 6); } A.happy(8); c.reputation += 2; return `Your disciple ${d ? d.name : ""} pushes through a hard bottleneck and advances. They kneel to thank you, and your name shines a little brighter.`; },
  },
  {
    id: "disciple_strays", weight: 3, awakened: true,
    cond: c => c.relationships.some(n => n.role === "disciple" && n.alive),
    text: c => { const d = c.relationships.find(n => n.role === "disciple" && n.alive); return `You discover your disciple ${d ? d.name : ""} has been secretly studying a forbidden demonic art, hungry for faster power.`; },
    choices: [
      { label: "Discipline them sternly", result: (c, rng, A) => { const d = c.relationships.find(n => n.role === "disciple" && n.alive); if (d) { if (rng.random() < 0.6) { d.affinity = Math.min(100, d.affinity + 8); A.karma(3); return `${d.name} weeps, burns the manual, and rededicates themselves to the orthodox path. You have saved them.`; } d.role = "enemy"; d.affinity = -40; A.happy(-8); return `${d.name} sneers at your "weakness," abandons you, and flees into the night. A master's bitterest failure.`; } return "The matter resolves itself."; } },
      { label: "Look the other way", result: (c, rng, A) => { A.karma(-6); A.happy(-3); return "Power is power, you tell yourself. But a seed of darkness now grows in your lineage, and you know it."; } },
    ],
  },
  {
    id: "companion_peril", weight: 4, awakened: true,
    cond: c => c.relationships.some(n => n.role === "companion" && n.alive),
    text: c => { const n = c.relationships.find(x => x.role === "companion" && x.alive); return `Word comes that your dao companion ${n ? n.name : ""} has been gravely wounded and taken captive by enemies.`; },
    choices: [
      { label: "Storm the enemy stronghold", result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive); const res = A.fight(["the Captor's Champion", A.power() * rng.uniform(0.9, 1.3), (c.realm + 1) * 7, "rogue"]); if (c.alive) { if (n) n.affinity = Math.min(100, n.affinity + 15); A.happy(12); res.push(`You carry ${n ? n.name : "your beloved"} out of the smoke. Some bonds are worth any war.`); } return ["You go alone, against everyone's counsel, blade drawn."].concat(res); } },
      { label: "Pay the ransom", cond: c => c.spiritStones >= 10, result: (c, rng, A) => { const n = c.relationships.find(x => x.role === "companion" && x.alive); const cost = Math.min(c.spiritStones, 40 + c.realm * 15); A.stones(-cost); if (n) n.affinity = Math.max(-100, n.affinity - 5); A.happy(-2); return `You pay ${cost} stones to buy ${n ? n.name : "them"} back. They live, but the helplessness gnaws at you both.`; } },
    ],
  },
  {
    id: "master_legacy", weight: 4, awakened: true, once: true,
    cond: c => c.relationships.some(n => n.role === "master" && n.alive),
    text: c => { const m = c.relationships.find(n => n.role === "master" && n.alive); return `Your old master ${m ? m.name : ""}, nearing the end of a long life, summons you to pass on a final legacy.`; },
    choices: [
      { label: "Kneel and receive their dao", result: (c, rng, A) => { const m = c.relationships.find(n => n.role === "master" && n.alive); const t = A.learnTech(); cap(c, "comprehension", 3); A.happy(-4); if (m) { m.alive = false; A.note(`${m.name}, your master, passed on their legacy and died.`); } return [`${m ? m.name : "Your master"} pours decades of insight into you with their dying breath, then passes with a peaceful smile.`, t ? `Their final gift: ${t}.` : "Their final gift is wordless understanding."]; } },
    ],
  },
  {
    id: "master_trial", weight: 5, awakened: true,
    cond: c => c.relationships.some(n => n.role === "master" && n.alive),
    text: c => { const m = c.relationships.find(n => n.role === "master" && n.alive); return `${m ? m.name : "Your master"} sets you a trial to prove your progress — a test of will and blade both.`; },
    choices: [
      { label: "Undertake the trial", result: (c, rng, A) => { const m = c.relationships.find(n => n.role === "master" && n.alive); if (rng.random() < 0.4 + c.comprehension / 250) { cap(c, "comprehension", 2); const t = A.learnTech(); if (m) m.affinity = Math.min(100, (m.affinity || 0) + 8); return [`You pass ${m ? m.name + "'s" : "the"} trial with flying colours.`, t ? `Pleased, your master rewards you with the ${t}.` : "Your master nods, and your understanding deepens."]; } A.happy(-3); if (m) m.affinity = Math.max(-100, (m.affinity || 0) - 2); return [`You stumble at the trial. ${m ? m.name : "Your master"} sighs: "Again. And again, until it is right."`]; } },
      { label: "Beg off — you are not ready", result: (c, rng, A) => { const m = c.relationships.find(n => n.role === "master" && n.alive); if (m) m.affinity = Math.max(-100, (m.affinity || 0) - 5); A.happy(-2); return [`${m ? m.name : "Your master"} frowns at your timidity, but lets it pass.`]; } },
    ],
  },
  {
    id: "disciple_rivalry", weight: 4, awakened: true,
    cond: c => c.relationships.filter(n => n.role === "disciple" && n.alive).length >= 2,
    text: c => { const d = c.relationships.filter(n => n.role === "disciple" && n.alive); return `Two of your disciples, ${d[0]?.name || "one student"} and ${d[1]?.name || "another"}, clash over who will succeed you.`; },
    choices: [
      { label: "Set them a fair contest", result: (c, rng, A) => { const d = c.relationships.filter(n => n.role === "disciple" && n.alive); d.forEach(x => { x.power = (x.power || 1) * 1.06; x.affinity = Math.min(100, (x.affinity || 0) + 4); }); A.happy(3); if (c.ownSect) c.ownSect.prestige += 6; return `You pit them against each other in honest contest. Both push harder than ever, and the whole hall is the stronger for it.`; } },
      { label: "Rebuke them both", result: (c, rng, A) => { const d = c.relationships.filter(n => n.role === "disciple" && n.alive); d.forEach(x => { x.affinity = Math.max(-100, (x.affinity || 0) - 3); }); return `You scold them sharply. The feud cools into a sullen, simmering peace.`; } },
    ],
  },
  {
    id: "sibling_reunion", weight: 4, minAge: 16, maxAge: 9000,
    cond: c => c.relationships.some(n => (n.kin === "Brother" || n.kin === "Sister") && n.alive),
    text: c => { const s = c.relationships.find(n => (n.kin === "Brother" || n.kin === "Sister") && n.alive); return `Your ${s ? s.kin.toLowerCase() : "sibling"} ${s ? s.name : ""}, long parted from you, appears at your door — older, wearier, but family still.`; },
    choices: [
      { label: "Welcome them warmly", result: (c, rng, A) => { const s = c.relationships.find(n => (n.kin === "Brother" || n.kin === "Sister") && n.alive); if (s) s.affinity = Math.min(100, s.affinity + 20); A.happy(10); return `You share wine and old memories late into the night. Blood endures where so much else is washed away by the years.`; } },
      { label: "Help them onto the path", result: (c, rng, A) => { const s = c.relationships.find(n => (n.kin === "Brother" || n.kin === "Sister") && n.alive); const cost = Math.min(c.spiritStones, 20); A.stones(-cost); if (s) { s.affinity = Math.min(100, s.affinity + 12); s.power = (s.power || 1) * 1.2 + 3; } A.karma(3); return `You gift ${s ? s.name : "them"} resources and a manual to start their own cultivation.`; } },
    ],
  },
  {
    id: "rival_reconcile", weight: 3, awakened: true,
    cond: c => c.relationships.some(n => n.role === "nemesis" && n.alive),
    text: c => { const n = c.relationships.find(x => x.role === "nemesis" && x.alive); return `You and your nemesis ${n ? n.name : ""} are stranded together in a deadly ruin, each the other's only chance of survival.`; },
    choices: [
      { label: "Fight side by side to survive", result: (c, rng, A) => { const n = A.nemesis(); const res = A.fight(["the Ruin's Guardian", A.power() * rng.uniform(1.0, 1.4), (c.realm + 1) * 8, "rogue"]); if (c.alive && n) { if (rng.random() < 0.5) { n.role = "rival"; n.affinity = 20; n.kin = "Old Rival"; res.push(`In the firelight afterward, ${n.name} grunts a grudging respect. The hatred between you finally cools into something almost like friendship.`); } else { res.push(`${n.name} nods once, and you part ways — the rivalry intact, but tempered by a debt of survival.`); } } return ["Back to back, old enemies, against the dark."].concat(res); } },
      { label: "Use them as a shield and flee", result: (c, rng, A) => { const n = A.nemesis(); if (n) n.power *= 1.15; A.karma(-8); A.happy(-3); return `You shove ${n ? n.name : "them"} into danger and bolt. They survive — and now their hatred has no bottom at all.`; } },
    ],
  },

  /* ===================== more world variety ========================== */
  {
    id: "chess_immortal", weight: 4, minAge: 14, maxAge: 9000,
    text: () => "A white-bearded ancient sits at a weiqi board on a mountain ledge, a single seat empty across from him. \"A game?\" he asks, without looking up.",
    choices: [
      { label: "Sit and play", result: (c, rng, A) => { if (rng.random() < 0.3 + c.comprehension / 250) { cap(c, "comprehension", 3); A.qi(0.3); return "Stone by stone, he teaches you to see the whole board — the whole world — at once. You leave changed."; } A.happy(3); cap(c, "comprehension", 1); return "He thrashes you in nineteen moves, chuckling, then shares a cup of cloud-tea and a small wisdom."; } },
      { label: "Bow and walk on", result: () => "You sense you are out of your depth and politely decline. He smiles and replaces the stones, waiting for another." },
    ],
  },
  {
    id: "fox_spirit", weight: 4, minAge: 16, maxAge: 9000, awakened: true,
    text: () => "A breathtaking stranger with eyes like amber lures you toward a moonlit pavilion. Something about them is not quite... human.",
    choices: [
      { label: "See through the glamour", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 250) { cap(c, "soul", 2); A.stones(rng.randint(5, 20)); return "You pierce the illusion; a fox-spirit, caught, laughs in delight and rewards your clear sight before vanishing."; } A.heal(-10); A.happy(-4); return "The glamour holds. You wake in a graveyard at dawn, drained and dizzy, a day of your life simply gone."; } },
      { label: "Refuse the temptation", result: (c, rng, A) => { cap(c, "soul", 1); return "You avert your eyes and recite a calming mantra. The amber-eyed stranger pouts, and is gone."; } },
    ],
  },
  {
    id: "alchemy_windfall", weight: 4, minAge: 14, maxAge: 9000,
    cond: c => c.herbs >= 4,
    text: () => "You stumble on the abandoned cauldron of a fled alchemist, its furnace still warm, rare reagents scattered about.",
    choices: [
      { label: "Attempt to finish the brew", result: (c, rng, A) => { if (rng.random() < 0.45 + c.comprehension / 300) { c.pills += rng.randint(1, 3); A.herbs(rng.randint(2, 5)); return "You read the half-finished formula and bring it home — a flurry of fragrant pills tumble from the cauldron!"; } A.heal(-10); A.happy(-3); return "The unstable mixture detonates in your face. Singed eyebrows and a hard lesson in alchemy."; } },
      { label: "Salvage the materials", result: (c, rng, A) => { A.herbs(rng.randint(3, 7)); A.stones(rng.randint(3, 10)); return "You pack up the precious reagents and rare tools to sell or use later. A tidy haul."; } },
    ],
  },
  {
    id: "wandering_swordsman", weight: 4, minAge: 14, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none",
    text: () => "A silent wandering swordsman crosses your path, bows, and wordlessly draws a line in the dust between you — a challenge, friendly but earnest.",
    choices: [
      { label: "Accept the bout", result: (c, rng, A) => ["You set your stance and answer steel with steel."].concat(A.fight(["a Wandering Swordsman", A.power() * rng.uniform(0.85, 1.15), (c.realm + 1) * 6, "rogue"])) },
      { label: "Bow and decline", result: (c, rng, A) => { cap(c, "soul", 1); return "You bow back and step around the line. The swordsman nods, neither pleased nor displeased, and walks on into the mist."; } },
    ],
  },

  /* ===================== more fortunes, perils & choices ============== */
  {
    id: "treasure_map", weight: 4, minAge: 12, maxAge: 9000,
    cond: c => c.spiritStones >= 10,
    text: () => "A nervous one-eyed scavenger offers to sell you a blood-stained treasure map for a handful of stones. \"Real, I swear it!\"",
    choices: [
      { label: "Buy it and follow the map (10 stones)", result: (c, rng, A) => { A.stones(-10); const r = rng.random(); if (r < 0.45) return ["The map leads true — past traps and bones, to a sealed cache..."].concat(A.giveArtifact()); if (r < 0.7) { A.stones(rng.randint(15, 45)); A.herbs(rng.randint(3, 8)); return "The X marks a smuggler's buried stash of stones and herbs. A fine return."; } A.heal(-8); return "The map leads only to a cliff edge and a rude carving. Cheated — and you twisted an ankle climbing down."; } },
      { label: "Wave the swindler off", result: () => "You've heard that pitch a hundred times. The scavenger slinks away to find a greedier mark." },
    ],
  },
  {
    id: "spirit_vein", weight: 5, minAge: 8, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none",
    auto: (c, rng, A) => { A.qi(rng.uniform(0.3, 0.8)); A.stones(c.realm >= 2 ? rng.randint(10, 30) : rng.randint(3, 12)); return "Your spirit sense snags on a thread of unusually dense qi underfoot — a minor spirit vein. You cultivate atop it for a season and gather the crystals it leaves behind."; },
  },
  {
    id: "qi_deviation", weight: 4, minAge: 10, maxAge: 9000, awakened: true,
    cond: c => c.root.key !== "none" && c.happiness < 45,
    text: () => "Mid-cultivation, your qi suddenly churns and rebels — the early signs of a dangerous qi deviation (走火入魔).",
    choices: [
      { label: "Force your qi back into order", result: (c, rng, A) => { if (rng.random() < 0.45 + c.soul / 250) { cap(c, "soul", 2); A.happy(4); return "With iron will you wrestle the wild qi back onto its proper path. The crisis passes; your control deepens."; } A.heal(-18); A.happy(-8); A.qi(-0.2); return "The qi runs riot through your meridians. You collapse, coughing blood, your cultivation set back."; } },
      { label: "Stop and meditate calmly", result: (c, rng, A) => { A.happy(6); cap(c, "comprehension", 1); return "You cease at once, breathe, and let the storm settle on its own. Slower, but safe."; } },
    ],
  },
  {
    id: "kindly_elder", weight: 4, minAge: 6, maxAge: 9000,
    auto: (c, rng, A) => { const g = rng.randint(2, 8); A.herbs(g); A.happy(3); A.karma(1); return `A kindly old herbalist, charmed by your manners, presses a bundle of ${g} spirit herbs into your hands and waves off any payment.`; },
  },
  {
    id: "stone_giant_toll", weight: 4, minAge: 12, maxAge: 9000, awakened: true,
    text: () => "A moss-covered stone giant blocks a mountain pass, one craggy hand outstretched. \"Toll,\" it rumbles, \"or trial.\"",
    choices: [
      { label: "Pay the toll", cond: c => c.spiritStones >= 8, result: (c, rng, A) => { const cost = Math.min(c.spiritStones, 8 + c.realm * 3); A.stones(-cost); return `You drop ${cost} stones into its palm. The giant grunts and steps aside like a slow landslide.`; } },
      { label: "Accept the trial of strength", result: (c, rng, A) => ["You roll your shoulders and step up to wrestle the mountain itself."].concat(A.fight(["a Stone Pass-Guardian", A.power() * rng.uniform(0.9, 1.2), (c.realm + 1) * 7, "beast"])) },
    ],
  },
  {
    id: "cursed_relic", weight: 3, minAge: 14, maxAge: 9000, awakened: true,
    text: () => "In a barrow you find a treasure radiating power — and a cold, watchful malice. A curse clings to it like grave-frost.",
    choices: [
      { label: "Claim it anyway", result: (c, rng, A) => { A.karma(-6); const a = A.giveArtifact(); if (rng.random() < 0.5) { A.heal(-12); return [...a, "But the curse bites: a chill sinks into your marrow and will not leave for years."]; } return [...a, "You suppress the curse with raw will. The power is yours — for now."]; } },
      { label: "Purify it first, then take it", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 250) { A.karma(4); cap(c, "soul", 1); return [...A.giveArtifact(), "Days of cleansing rites burn the malice away. The treasure is clean, and yours."]; } A.happy(-4); return "The purification fails; the relic shatters into worthless grey dust rather than yield. A pity."; } },
      { label: "Leave it buried", result: (c, rng, A) => { A.karma(2); cap(c, "soul", 1); return "Some power is not worth its price. You re-seal the barrow and walk away clean."; } },
    ],
  },
  {
    id: "old_battlefield", weight: 4, minAge: 12, maxAge: 9000, awakened: true,
    text: () => "You cross a desolate plain littered with the rusted blades and bleached bones of some ancient war between cultivators.",
    choices: [
      { label: "Scavenge among the dead", result: (c, rng, A) => { const r = rng.random(); if (r < 0.3) return ["Beneath a fallen banner you unearth..."].concat(A.giveArtifact()); if (r < 0.55) { A.stones(rng.randint(10, 30)); return "You pry loose storage-pouches still half-full of spirit stones."; } if (r < 0.8) { return ["A war-revenant, still bound to its grudge, rises to defend the field!"].concat(A.fight(["a Battlefield Revenant", A.power() * rng.uniform(0.85, 1.15), (c.realm + 1) * 6, "rogue"])); } A.happy(-2); return "Picked clean long ago. Only dust and old sorrow remain."; } },
      { label: "Burn incense for the fallen", result: (c, rng, A) => { A.karma(5); cap(c, "soul", 1); A.happy(3); return "You give the unknown dead a moment of respect and a stick of incense. The wind seems to sigh in thanks."; } },
    ],
  },
  {
    id: "wandering_healer", weight: 4, minAge: 6, maxAge: 9000,
    cond: c => c.health < 70,
    text: () => "A travelling spirit-doctor sets up her needles and herbs in the village square, calling for any who ail.",
    choices: [
      { label: c => c.spiritStones > 0 ? "Pay what you can for treatment" : "Accept her offer of free treatment", result: (c, rng, A) => { const cost = Math.min(c.spiritStones, 5); A.stones(-cost); A.heal(25); A.happy(4); return `Her needles find the knots of stagnant qi in your body and loosen them. You leave lighter and stronger.`; } },
      { label: "Trade herbs for her craft", result: (c, rng, A) => { if (c.herbs >= 2) { A.herbs(-2); A.heal(18); cap(c, "comprehension", 1); return "You pay in spirit herbs and watch her work closely, picking up a trick or two of the healing art."; } A.heal(8); return "With nothing to trade, you accept only a basic tonic. Better than nothing."; } },
    ],
  },
  {
    id: "sect_promotion", weight: 5, awakened: true,
    cond: c => c.sectKey && c.sectRank < 5,
    text: () => "An elder summons you to a Sect Merit Review. A strong showing earns contribution and counts toward your next promotion.",
    choices: [
      { label: "Attend the merit review", result: (c, rng, A) => { if (rng.random() < 0.4 + c.comprehension / 250 + c.realm * 0.04) { c.contribution += 30; c.sectMissions = (c.sectMissions || 0) + 1; c.reputation += 3; A.happy(8); return "The elders award thirty contribution and mark the review as a completed mission."; } A.happy(-4); return "You fall just short of the mark. The elders bid you train harder and return."; } },
      { label: "Decline — you are content", result: (c, rng, A) => { cap(c, "soul", 1); return "You bow out gracefully. Rank is a cage as much as a ladder, you reflect."; } },
    ],
  },
  {
    id: "star_pavilion", weight: 3, minRealm: 5, awakened: true, once: true,
    text: () => "Atop a cloud-wreathed peak you find the ruined Star-Picking Pavilion, where ancient sages once read the dao in the constellations.",
    choices: [
      { label: "Read the stars through the night", result: (c, rng, A) => { cap(c, "comprehension", 4); A.qi(rng.uniform(0.6, 1.2)); if (c.realm >= 5 && rng.random() < 0.3 && c.daos && c.daos.length < D.DAOS.length) { c.daoInsight = (c.daoInsight || 0) + 50; return "The turning heavens pour their secrets into you. You feel a great Law trembling on the edge of comprehension."; } return "The slow wheel of the stars teaches you patience and vastness. Your dao-heart expands."; } },
      { label: "Rest, and simply watch", result: (c, rng, A) => { A.happy(8); cap(c, "soul", 1); return "For once you cultivate nothing at all, and only watch the stars wheel. Your weary spirit eases."; } },
    ],
  },
  {
    id: "mortal_war", weight: 4, minAge: 14, maxAge: 9000, awakened: true,
    cond: c => c.realm >= 2,
    text: () => "Two mortal kingdoms grind toward war beneath your notice — until refugees beg a passing immortal like you to intervene.",
    choices: [
      { label: "End the war with a show of power", result: (c, rng, A) => { A.karma(10); c.reputation += 5; A.happy(5); return "You split a mountain before both armies' eyes. Kings kneel; the war ends before it begins. Mortals will tell the tale for generations."; } },
      { label: "It is not your concern", result: (c, rng, A) => { A.karma(-3); cap(c, "soul", 1); return "Mortal squabbles are dust beneath your feet. You walk on, and try not to hear the distant screams."; } },
    ],
  },
  {
    id: "fated_meeting", weight: 4, minAge: 16, maxAge: 9000,
    cond: c => !c.relationships.some(n => n.role === "companion" && n.alive) && c.charm > 25,
    text: () => "Sheltering from a sudden downpour beneath the same plum tree, you and a stranger share a long, easy silence — and then a longer conversation.",
    choices: [
      { label: "Let fate take its course", result: (c, rng, A) => { if (rng.random() < 0.45 + c.charm / 200) { const n = A.meet("companion", { affinity: 28 }); A.happy(10); return `By the time the rain clears, you have learned ${n.name}'s name, their dao, and the shape of their laugh. Something has begun.`; } const f = A.meet("friend", { affinity: 18 }); return `The rain ends too soon. You part as friends — ${f.name} — with a small, unspoken regret.`; } },
      { label: "Bid them farewell when the rain stops", result: (c, rng, A) => { cap(c, "soul", 1); A.happy(2); return "You nod your goodbyes and go your separate ways. Some meetings are meant only to be remembered."; } },
    ],
  },
  {
    id: "karmic_reckoning", weight: 3, awakened: true, cond: c => c.karma <= -50,
    text: () => "The lives you have ended gather like a shadow at your back. One night, a vengeful spirit you wronged claws its way out of the dark for revenge.",
    choices: [
      { label: "Cut it down without mercy", result: (c, rng, A) => { A.karma(-4); return ["You meet the howling specter with cold steel."].concat(A.fight(["a Vengeful Wraith", A.power() * rng.uniform(0.9, 1.3), (c.realm + 1) * 7, "rogue"])); } },
      { label: "Kneel and seek to atone", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 250) { A.karma(12); cap(c, "soul", 2); A.happy(4); return "You bow your head and accept your guilt. The spirit's rage cools to sorrow, and it fades, releasing you both."; } A.heal(-15); A.happy(-6); return "The spirit spits on your hollow words and savages you before dissipating. Atonement, it seems, cannot be bought so cheaply."; } },
    ],
  },
  {
    id: "child_runaway_genius", weight: 4, minAge: 5, maxAge: 11, awakened: false,
    text: () => "A ragged runaway your own age, sharp-eyed and clever, asks to share your fire for the night.",
    choices: [
      { label: "Share food and shelter", result: (c, rng, A) => { const f = A.meet("friend", { affinity: 24 }); A.karma(2); A.happy(4); return `You split your supper with ${f.name}. They never forget a kindness — and something tells you they'll be someone, one day.`; } },
      { label: "Send them on their way", result: (c, rng, A) => { A.happy(-1); return "You can barely feed yourself. The runaway shrugs, unsurprised, and vanishes into the dark."; } },
    ],
  },
  /* ----------------------- the turning world (eras) ------------------- */
  {
    id: "era_abundance_tide", weight: 6, awakened: true, cond: c => c.era === "abundance" && c.root.key !== "none",
    auto: (c, rng, A) => { A.qi(rng.uniform(0.3, 0.7)); A.happy(4); return "In this Age of Abundance the very air is sweet with spirit qi; you breathe deep and your cultivation surges with the prosperous tide."; },
  },
  {
    id: "era_warring_band", weight: 6, minAge: 12, maxAge: 9000, awakened: true, cond: c => c.era === "warring" && c.root.key !== "none",
    text: () => "These are warring years — a roving war-band of sect deserters falls upon the road you travel, blades already wet.",
    choices: [
      { label: "Cut your way through", result: (c, rng, A) => { const res = A.fight(["War-Band Marauders", A.power() * rng.uniform(0.95, 1.3), (c.realm + 1) * 7, "rogue"]); if (c.alive) { A.stones(rng.randint(8, 24)); c.reputation += 2; res.push("You leave the road littered and ride on the richer for it."); } return ["Steel rings on steel."].concat(res); } },
      { label: "Pay them off and pass", cond: c => c.spiritStones >= 5, result: (c, rng, A) => { const cost = Math.min(c.spiritStones, 10 + c.realm * 4); A.stones(-cost); A.happy(-2); return `You buy passage with ${cost} stones. In a warring era, coin spent is blood saved.`; } },
    ],
  },
  {
    id: "era_demontide_surge", weight: 7, minAge: 12, maxAge: 9000, awakened: true, cond: c => c.era === "demontide" && c.root.key !== "none",
    text: () => "The Demon Tide runs high: a corpse-fiend war-party boils out of a blood-fog, hungering for the living.",
    choices: [
      { label: "Purge them with righteous force", result: (c, rng, A) => { const res = A.fight(["Corpse-Fiend Horde", A.power() * rng.uniform(1.0, 1.35), (c.realm + 1) * 8, "rogue"]); if (c.alive) { A.karma(8); c.reputation += 4; res.push("You burn the fiends to ash. In these dark years, such deeds are not forgotten."); } return ["You stand against the tide of the dead."].concat(res); } },
      { label: "Embrace the tide — take a blood-art", result: (c, rng, A) => { A.karma(-18); A.qi(0.9); if (!c.techniques.includes("blood_refine")) c.techniques.push("blood_refine"); return "You drink deep of the era's red power, carving a forbidden blood-art into your soul. Fast strength, and a long reckoning."; } },
    ],
  },
  {
    id: "era_drought_spring", weight: 6, awakened: true, cond: c => c.era === "drought" && c.root.key !== "none",
    text: () => "In this Spiritual Drought, qi is precious as water in a desert. You catch the faint trace of a hidden, half-dry spirit spring.",
    choices: [
      { label: "Seek it out and guard it", result: (c, rng, A) => { if (rng.random() < 0.5 + c.comprehension / 300) { A.qi(rng.uniform(0.4, 0.9)); A.herbs(rng.randint(2, 6)); return "You find the spring and drink its thinning qi in secret for a season — a rare gift in a starving age."; } A.happy(-3); return "The trail goes cold; the spring has already run dry. Such is the drought."; } },
      { label: "Hoard your reserves instead", result: (c, rng, A) => { cap(c, "soul", 1); return "You conserve what qi you have and wait the lean years out. Patience is its own cultivation."; } },
    ],
  },
  {
    id: "era_dawn_sign", weight: 6, minRealm: 3, awakened: true, cond: c => c.era === "dawn",
    auto: (c, rng, A) => { A.qi(rng.uniform(0.4, 1.0)); cap(c, "comprehension", 2); A.happy(5); return "Auspicious light wreathes the heavens in this Dawn of Ascension. The dao feels close enough to touch; your understanding deepens and a breakthrough seems near."; },
  },
  {
    id: "drought_blessing", weight: 4, minAge: 10, maxAge: 9000, awakened: true,
    cond: c => c.realm >= 1,
    auto: (c, rng, A) => { A.karma(4); c.reputation += 2; A.happy(4); return "A drought withers a region of mortal farms. With a flick of qi you call down a gentle rain over the cracked fields. The peasants build you a little shrine."; },
  },

  /* ===================== your cave abode, in the world =============== */
  {
    id: "abode_raid", weight: 5, awakened: true, cond: c => (c.abode || 0) >= 2,
    text: c => { const a = D.abodeAt(c.abode); return `Raiders covet the spirit vein beneath your ${a ? a[1] : "abode"} and descend in force to plunder it!`; },
    choices: [
      { label: "Rally your home and fight them off", result: (c, rng, A) => {
        const reg = D.REGION_BY_KEY[c.abodeRegion || c.region || "azuredomain"];
        const danger = reg ? reg[3] : 1;
        const disciples = c.relationships.filter(n => n.alive && n.resides && n.role === "disciple").length;
        const sectDef = c.ownSect ? Math.min(0.22, c.ownSect.members / 1500) : 0;
        // Guardian array (abode grade), a war-beast, resident disciples and — if you
        // lead one — your whole sect rush to defend their mountain.
        const defense = Math.min(0.62, (c.abode || 0) * 0.05 + (c.beast && c.beast.alive ? 0.12 : 0) + disciples * 0.08 + sectDef);
        const pre = [];
        if ((c.abode || 0) >= 3) pre.push("Your guardian array roars to life, walls of light snapping up around the abode.");
        if (c.ownSect) pre.push(`The disciples of the ${c.ownSect.name} pour from the halls to defend their seat!`);
        if (disciples) pre.push(`Your ${disciples} resident disciple${disciples > 1 ? "s" : ""} take up arms at your side.`);
        if (c.beast && c.beast.alive) pre.push(`${c.beast.name} bares its fangs beside you.`);
        const ePower = A.power() * rng.uniform(1.0, 1.4) * danger * (1 - defense);
        const res = A.fight(["Abode Raiders", ePower, (c.realm + 1) * 8, "rogue"]);
        if (c.alive) { c.reputation += 4; A.karma(2); res.push("The raiders break and flee; your home stands unbroken. Word spreads that your abode is not to be trifled with."); }
        return pre.concat(res);
      } },
      { label: "Loose the array and slip away", result: (c, rng, A) => {
        const hasArray = (c.abode || 0) >= 3;
        const lostH = Math.min(c.herbs, Math.floor(c.herbs * (hasArray ? 0.2 : 0.4)));
        const lostS = Math.min(c.spiritStones, Math.floor(c.spiritStones * (hasArray ? 0.15 : 0.3)));
        A.herbs(-lostH); A.stones(-lostS); A.happy(-4);
        return hasArray
          ? `You loose the guardian array to cover your retreat. The raiders strip ${lostH} herbs and ${lostS} stones from the outer fields, but you and your people slip away unharmed.`
          : `With no proper array to hold them, you grab your people and flee. The raiders plunder ${lostH} herbs and ${lostS} stones before melting back into the wilds.`;
      } },
    ],
  },
  {
    id: "abode_bloom", weight: 4, awakened: true, cond: c => (c.abode || 0) >= 3,
    auto: (c, rng, A) => { const h = rng.randint(3, 8) + (c.abode || 0); A.herbs(h); if (rng.random() < 0.3) { c.pills += 1; return `A rare spirit herb blooms in your abode's fields, potent enough to refine on the spot.`; } return `The spirit vein beneath your abode surges; your herb fields run riot with growth.`; },
  },
  /* ----------------------- spirit beast companion --------------------- */
  {
    id: "beast_forage_find", weight: 4, awakened: true, cond: c => c.beast && c.beast.alive,
    auto: (c, rng, A) => { const b = c.beast; const r = b.rank || 1; if (rng.random() < 0.3) { A.herbs(rng.randint(2, 6) * r); return `${b.name} returns from the wilds dragging a mouthful of rare spirit herbs, tail wagging.`; } if (rng.random() < 0.4 && b.exp != null) { b.exp += 4; b.bond = Math.min(100, (b.bond || 50) + 2); return `${b.name} hunts a fierce wild beast all on its own and returns bloodied but proud. (bond & exp grow)`; } A.stones(rng.randint(2, 8) * r); return `${b.name} unearths a glittering cache of spirit stones buried near your path.`; },
  },
  {
    id: "beast_peril", weight: 3, awakened: true, cond: c => c.beast && c.beast.alive,
    text: c => `A larger, savage beast corners your ${c.beast.name} in the wild, fangs bared to kill.`,
    choices: [
      { label: "Rush to your beast's defense", result: (c, rng, A) => { const res = A.fight(["a Savage Alpha-Beast", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 6, "beast"]); if (c.alive && c.beast) { c.beast.bond = Math.min(100, (c.beast.bond || 50) + 12); if (c.beast.exp != null) c.beast.exp += 8; res.push(`${c.beast.name} presses to your side, fierce gratitude in its eyes. Your bond deepens.`); } return [`You will not lose ${c.beast.name}. You charge in.`].concat(res); } },
      { label: "Let it prove itself alone", result: (c, rng, A) => { const b = c.beast; const win = rng.random() < 0.4 + (b.bond || 50) / 250 + (b.rank || 1) * 0.08; if (win) { b.bond = Math.min(100, (b.bond || 50) + 4); if (b.exp != null) b.exp += 10; return `${b.name} fights with savage cunning and tears its way free. It returns stronger for the trial.`; } b.power *= 0.85; b.bond = Math.max(0, (b.bond || 50) - 8); A.happy(-5); return `${b.name} barely survives, limping home wounded. It will need time — and feeding — to recover.`; } },
    ],
  },
  {
    id: "kind_beast_return", weight: 14, minAge: 12, maxAge: 9000, awakened: true, once: true,
    cond: c => !!c._kindBeast && c.alive,
    text: () => "On a misty mountain trail, a sleek spirit-beast steps onto the path before you — silver-furred, eyes bright as lanterns, one hind leg bearing the pale crescent scar of an old snare. It tilts its head, remembers your scent, and bows low to the earth.",
    choices: [
      {
        label: c => (!c.beast || !c.beast.alive) ? "Offer your hand — invite it to walk beside you" : "Accept its tribute with gratitude",
        result: (c, rng, A) => {
          c._kindBeast = false;
          if (!c.beast || !c.beast.alive) {
            const sp = rng.choice(["Spirit Fox", "Cloud Leopard", "Moonlight Jade Hare", "Frost Wolf"]);
            c.beast = E.normalizeBeast({
              name: sp.split(" ").slice(-1)[0], species: sp, baseSpecies: sp,
              element: D.beastElement(sp), power: Math.max(8, E.power(c) * rng.uniform(0.35, 0.5)),
              bond: 80, rank: 1, exp: 12, fedThisYear: 0, trait: "devoted", alive: true,
            });
            A.happy(14); A.karma(4);
            A.note(`The spirit-creature you freed in childhood returned as your devoted ${sp}.`);
            return `It pads forward and presses its brow to your palm in the same gesture it made the day you lifted the snare. The ${sp} chooses you as its companion for the long road ahead. (See Pursuits → Equipment & Beast.)`;
          }
          const h = rng.randint(6, 14) + c.realm * 2;
          A.herbs(h); A.happy(10); A.karma(4);
          c.beast.bond = clampN((c.beast.bond ?? 50) + 8, 0, 100);
          c.beast.exp = (c.beast.exp || 0) + 15;
          return [
            `It nudges a fragrant bundle of rare spirit herbs — ${h} stalks, roots still damp with dew — to your feet, then touches noses with ${c.beast.name} in quiet approval before melting back into the mist.`,
            "Kindness sown in childhood bears sweet fruit.",
          ].concat(rng.random() < 0.45 ? A.giveArtifact("Spirit") : []);
        },
      },
      {
        label: "Wish it freedom and let it return to the wilds",
        result: (c, rng, A) => {
          c._kindBeast = false;
          A.karma(8); A.happy(8); cap(c, "luck", 2);
          c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3);
          A.stones(1);
          return "You kneel, stroke the scarred leg once, and bid it run free. It lingers a heartbeat, leaves a single warm spirit-stone gleaming in the moss, and bounds into the pines. A quiet grace settles over your dao heart.";
        },
      },
    ],
  },
  {
    id: "wild_beast_call", weight: 4, awakened: true, cond: c => !c.beast && c.root.key !== "none" && c.realm >= 1,
    text: () => "A wounded spirit-beast cub, abandoned by its pack, creeps to the edge of your camp and watches you with wary, hungry eyes.",
    choices: [
      { label: "Earn its trust with food and patience", result: (c, rng, A) => { if (rng.random() < 0.45 + c.charm / 250 + c.soul / 400) { const sp = rng.choice(D.SPIRIT_BEASTS); c.beast = E.normalizeBeast({ name: sp.split(" ").slice(-1)[0], species: sp, baseSpecies: sp, element: D.beastElement(sp), power: E.power(c) * rng.uniform(0.25, 0.4), bond: 60, rank: 1, exp: 0, fedThisYear: 0, trait: E.rollBeastTrait(rng), alive: true }); A.happy(8); A.note(`Befriended a wild ${sp} cub.`); return `Day by day it draws closer, until one dawn it simply will not leave your side. You have a new companion: a ${sp}! (See Equipment & Beast.)`; } A.happy(-2); return "The cub is too skittish; one wrong move and it bolts into the trees, gone for good."; } },
      { label: "Leave it to the wild", result: () => "You let nature take its course. The cub watches you go, then turns back to the forest." },
    ],
  },
  {
    id: "sect_glory", weight: 4, awakened: true, cond: c => !!c.ownSect,
    auto: (c, rng, A) => { const g = rng.randint(10, 30); c.ownSect.prestige += g; c.reputation += 2; A.happy(3); return `A disciple of the ${c.ownSect.name} wins honour in a distant contest, and your sect's name spreads.`; },
  },
  {
    id: "rival_sect_challenge", weight: 4, awakened: true, cond: c => c.ownSect && c.ownSect.prestige >= 80,
    text: c => `The master of a jealous rival sect, galled by the rise of the ${c.ownSect.name}, challenges you to a duel of honour for prestige and territory.`,
    choices: [
      { label: "Answer the challenge yourself", result: (c, rng, A) => { const res = A.fight(["a Rival Sect Master", A.power() * rng.uniform(1.0, 1.35), (c.realm + 1) * 8, "rogue"]); if (c.alive) { c.ownSect.prestige += 60; c.reputation += 6; res.push(`You humble the rival master before both sects. The ${c.ownSect.name}'s prestige soars.`); } return ["You take the duelling platform, your disciples watching tense from the walls."].concat(res); } },
      { label: "Send your strongest disciple", result: (c, rng, A) => { const d = c.relationships.filter(n => n.alive && n.role === "disciple").sort((a, b) => (b.power || 0) - (a.power || 0))[0]; if (!d) return "You have no disciple ready to stand for the sect — you must answer this another day."; const win = (d.power || 1) * rng.uniform(0.85, 1.35) >= A.power() * 0.5 * rng.uniform(0.85, 1.2); if (win) { c.ownSect.prestige += 35; d.affinity = Math.min(100, d.affinity + 12); A.happy(5); return `${d.name} fights for the sect's honour — and wins! Their name rises with the sect's.`; } c.ownSect.prestige = Math.max(0, c.ownSect.prestige - 20); d.affinity = Math.max(-100, d.affinity - 4); A.happy(-4); return `${d.name} is beaten before the watching crowds. The ${c.ownSect.name} loses face, and prestige with it.`; } },
    ],
  },
  {
    id: "abode_guest", weight: 4, awakened: true, cond: c => (c.abode || 0) >= 3 && c.reputation >= 30,
    text: c => { const a = D.abodeAt(c.abode); return `A travelling cultivator, having heard of your ${a ? a[1] : "abode"}, asks leave to rest a night beneath your roof.`; },
    choices: [
      { label: "Welcome them as a guest", result: (c, rng, A) => { A.karma(2); if (rng.random() < 0.4) { const f = A.meet("friend", { affinity: 22 }); return `You share wine and dao-talk late into the night. ${f.name} leaves a firm friend, and your hospitality's renown grows.`; } A.happy(4); cap(c, "comprehension", 1); return "Your guest repays the kindness with a rare insight gleaned in distant lands before departing at dawn."; } },
      { label: "Turn them away", result: (c, rng, A) => { A.karma(-1); return "You value your seclusion over a stranger's comfort. They bow stiffly and walk on into the night."; } },
    ],
  },

  /* ============ more fortunes & misfortunes, cradle to dotage ============ */

  /* — early childhood, before the Awakening — */
  {
    id: "child_grandmother", weight: 6, minAge: 2, maxAge: 6, awakened: false,
    auto: (c, rng, A) => { cap(c, "comprehension", rng.randint(1, 2)); A.happy(6); return "A white-haired white-haired elder takes a shine to you, filling your evenings with riddles and tales of the immortals."; },
  },
  {
    id: "child_jade_trinket", weight: 5, minAge: 2, maxAge: 7, awakened: false,
    auto: (c, rng, A) => { const g = rng.randint(2, 6); A.stones(g); return `Digging in the riverbank, your small fingers close on an old jade trinket. A passing peddler trades you ${g} spirit stones for it — a fortune, to a child.`; },
  },

  /* — youth & coming of age — */
  {
    id: "youth_cliff_fall", weight: 5, minAge: 8, maxAge: 16,
    text: () => "Daring a friend's challenge, you climb the cliff above the gorge — and a handhold crumbles to dust.",
    choices: [
      { label: "Twist and grab for a ledge", result: (c, rng, A) => { if (rng.random() < 0.4 + c.luck / 200) { A.happy(6); cap(c, "constitution", 1); return "You catch a root, heart hammering, and haul yourself up grinning. Your friends are awestruck."; } A.heal(-16); A.happy(-5); return "You fall; a snapped branch is all that saves your skull. You limp home with a broken arm."; } },
      { label: "Cling and call for help", result: (c, rng, A) => { A.heal(-5); cap(c, "comprehension", 1); return "You wait, white-knuckled, until older children haul you up by a rope. Shaken, but wiser about bravado."; } },
    ],
  },
  {
    id: "youth_festival_brawl", weight: 4, minAge: 12, maxAge: 22,
    text: () => "At the harvest festival, a drunken lout shoves your friend into the mud and spits an insult.",
    choices: [
      { label: "Step in with your fists", result: (c, rng, A) => { if (rng.random() < 0.45 + c.constitution / 250) { cap(c, "constitution", 1); A.happy(5); c.reputation += 1; return "You lay him flat to cheers from the crowd. Your friend buys the wine."; } A.heal(-10); A.happy(-3); return "He is bigger and meaner than he looked; you take a beating, but never a backward step."; } },
      { label: "Defuse it with words", result: (c, rng, A) => { if (rng.random() < 0.4 + c.charm / 200) { cap(c, "charm", 1); A.happy(3); return "A joke, a bow, a shared cup — and the whole thing dissolves into laughter."; } A.happy(-2); return "Your words fall flat, but the lout loses interest and staggers off."; } },
    ],
  },
  {
    id: "talisman_knack", weight: 4, minAge: 8, maxAge: 22, awakened: true, cond: c => c.root.key !== "none",
    auto: (c, rng, A) => { c.alchemySkill = (c.alchemySkill || 0) + rng.randint(2, 5); cap(c, "comprehension", 1); return "Idly copying a ward-talisman from a borrowed manual, you find the spirit-script comes startlingly easy to your hand."; },
  },

  /* — young adult cultivator — */
  {
    id: "caravan_guard", weight: 5, minAge: 16, maxAge: 9000, awakened: true, cond: c => c.root.key !== "none" && c.realm >= 1,
    text: () => "A spice-and-silk caravan bound across the wastes needs sword-arms, and the pay is generous for a season's work.",
    choices: [
      { label: "Take the contract", result: (c, rng, A) => { const g = rng.randint(15, 40) * (c.realm + 1); A.stones(g); c.reputation += 2; if (rng.random() < 0.4) return [`The road promises ${g} stones — but bandits test your blade along the way.`].concat(A.fight(["Wasteland Bandits", A.power() * rng.uniform(0.8, 1.1), (c.realm + 1) * 5, "rogue"])); A.happy(3); return `An uneventful, well-paid escort. You pocket ${g} spirit stones and a satchel of road-tales.`; } },
      { label: "Stay and cultivate", result: (c, rng, A) => { A.qi(0.2); return "You let the caravan roll on without you and spend the season in quiet practice."; } },
    ],
  },
  {
    id: "reckless_cultivation", weight: 5, minAge: 14, maxAge: 9000, awakened: true, minRealm: 1, cond: c => c.root.key !== "none",
    text: () => "Greedy for faster progress, you drive a dangerous high-speed cultivation method through the night.",
    choices: [
      { label: "Force on through the danger", result: (c, rng, A) => { if (rng.random() < 0.45 + c.soul / 250) { A.qi(0.7); A.happy(4); return "You ride the surging qi to the very edge and back. A reckless gamble — and this time it pays."; } A.heal(-18); A.qi(-0.3); A.happy(-6); return "Your meridians rebel; qi tears loose and you cough blood for a week. The dao is no place for greed."; } },
      { label: "Withdraw to safety", result: (c, rng, A) => { cap(c, "comprehension", 1); A.qi(0.1); return "You sense the danger and pull back in time, the lesson worth more than the lost speed."; } },
    ],
  },
  {
    id: "gambling_hall", weight: 4, minAge: 16, maxAge: 9000, cond: c => c.spiritStones >= 10,
    text: () => "In a smoky spirit-stone gambling den, the dice are hot and the crowd is roaring.",
    choices: [
      { label: "Wager a handful of stones", result: (c, rng, A) => { const stake = Math.min(c.spiritStones, rng.randint(10, 30)); if (rng.random() < 0.42 + c.luck / 300) { const win = stake * rng.randint(2, 4); A.stones(win); A.happy(6); return `Fortune rides with you tonight — you walk out ${win} spirit stones richer to envious stares.`; } A.stones(-stake); A.happy(-5); return `The dice turn cold and your ${stake} stones vanish into the house's coffers.`; } },
      { label: "Keep your purse shut", result: (c, rng, A) => { cap(c, "soul", 1); return "You watch fortunes won and lost, and feel only the steadiness of a quiet heart."; } },
    ],
  },
  {
    id: "fake_manual", weight: 4, minAge: 14, maxAge: 9000, awakened: true, cond: c => c.spiritStones >= 20 && c.root.key !== "none",
    text: () => "A slick peddler offers a \"lost heaven-tier manual\" at a suspiciously steep price, swearing it will change your fate.",
    choices: [
      { label: "Buy the manual", result: (c, rng, A) => { const cost = Math.min(c.spiritStones, rng.randint(20, 50)); A.stones(-cost); if (rng.random() < 0.15 + c.luck / 400) { const t = A.learnTech(); return t ? `Against all odds it is genuine — you learn ${t}!` : `The manual is real, but its art is beyond you for now.`; } cap(c, "comprehension", 1); return `Past the first page the jade slip is blank gibberish. Robbed of ${cost} stones, you learn to trust your own eyes.`; } },
      { label: "Laugh in his face", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You have read enough real manuals to smell a fake. The peddler slinks away."; } },
    ],
  },
  {
    id: "auction_windfall", weight: 4, minAge: 16, maxAge: 9000, awakened: true, cond: c => c.spiritStones >= 30,
    speaker: () => "Rival Bidding War",
    text: () => "At a public auction, a young master claims a carved oath tablet before the hammer falls. The auctioneer waits for someone to challenge the bid. A crowd gathers to see who has the nerve.",
    choices: [
      { label: "Outbid the young master (30 stones)", cond: c => c.spiritStones >= 30, result: (c, rng, A) => {
        A.stones(-30);
        c.reputation += 5;
        const rival = A.meet("rival", { affinity: -25 });
        return `The auctioneer brings down the hammer. You take the tablet to a ripple of applause, and ${rival.name} memorises your face.`;
      } },
      { label: "Let them have the tablet", result: () => "You watch the hammer fall. The young master spent thirty stones buying an audience. Yours cost you nothing." },
    ],
  },

  /* — established cultivator — */
  {
    id: "mentor_junior", weight: 4, minAge: 18, maxAge: 9000, awakened: true, minRealm: 2,
    text: () => "A struggling young cultivator, meridians knotted from a botched breakthrough, begs you for guidance.",
    choices: [
      { label: "Guide them through it", result: (c, rng, A) => { if (rng.random() < 0.5 + c.comprehension / 250) { A.karma(6); c.reputation += 3; cap(c, "comprehension", 1); A.happy(5); return "You steady their qi with a master's patience; they pull through and kowtow in tears. Teaching deepens your own understanding."; } A.karma(2); A.happy(-2); return "You do your best, but their foundation is too far gone. Still, they thank you for trying."; } },
      { label: "It is not your concern", result: (c, rng, A) => { A.karma(-2); return "You walk on. The dao is a lonely road, and not yours to share with every stray."; } },
    ],
  },
  {
    id: "seclusion_whisper", weight: 4, awakened: true, minRealm: 2, cond: c => c.root.key !== "none",
    text: () => "Deep in seclusion, a cold whisper coils at the edge of your mind, promising to sweep away every obstacle — if you will only let go.",
    choices: [
      { label: "Anchor your heart and resist", result: (c, rng, A) => { if (rng.random() < 0.45 + c.soul / 200) { cap(c, "soul", 2); A.happy(4); A.qi(0.3); return "You sit unmoved as a mountain until the whisper starves and dies. Your dao-heart is harder for it."; } A.heal(-10); A.happy(-8); A.karma(-3); return "It slips its hooks in before you cast it out, leaving your spirit raw and your sleep haunted."; } },
      { label: "Cut the meditation short", result: (c, rng, A) => { A.happy(-2); return "You break seclusion early and shake the cobwebs from your mind. Better cautious than possessed."; } },
    ],
  },
  {
    id: "framed_theft", weight: 4, awakened: true, minRealm: 2,
    text: () => "A precious relic vanishes from a sect vault, and a sly rival points the finger squarely at you.",
    choices: [
      { label: "Prove your innocence", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.comprehension + c.reputation / 4) / 200) { c.reputation += 4; A.happy(4); return "Cool-headed, you trace the true thief and unmask them before the elders. Your name shines the brighter for the slander."; } c.reputation -= 6; A.happy(-6); return "You cannot shake the accusation; whispers trail you for years, though no proof is ever found."; } },
      { label: "Leave under a cloud", result: (c, rng, A) => { c.reputation -= 3; cap(c, "soul", 1); return "You refuse to dignify the lie and simply walk away. Let time be your witness."; } },
    ],
  },
  {
    id: "grateful_clan", weight: 3, awakened: true, minRealm: 2, cond: c => c.reputation >= 25,
    auto: (c, rng, A) => ["A mortal clan you once shielded from bandits sends a heartfelt tribute — an heirloom treasure pressed into your hands."].concat(A.giveArtifact()),
  },

  /* — high realm & venerable elder — */
  {
    id: "starlit_insight", weight: 4, minRealm: 4, awakened: true,
    auto: (c, rng, A) => { A.qi(rng.uniform(0.5, 1.1)); cap(c, "soul", 2); return "Alone on a frozen peak beneath a wheeling river of stars, you feel the vast indifference of heaven — and your spirit expands to meet it."; },
  },
  {
    id: "old_wound_returns", weight: 4, minRealm: 4, awakened: true,
    auto: (c, rng, A) => ["A foe you wronged or bested years ago returns at last, grown strong on hatred, to settle the old account!"].concat(A.fight(["a Vengeful Old Foe", A.power() * rng.uniform(1.0, 1.3), (c.realm + 1) * 8, "rogue"])),
  },
  {
    id: "guest_elder", weight: 4, minRealm: 4, awakened: true, cond: c => c.reputation >= 60,
    text: () => "A rising young sect, eager to borrow your prestige, invites you to sit as an honoured Guest Elder.",
    choices: [
      { label: "Accept the seat", result: (c, rng, A) => { const g = rng.randint(40, 90); A.stones(g); c.reputation += 4; A.happy(3); return `You lend your name and a few pointers; in return they heap ${g} stones and deference upon you.`; } },
      { label: "Decline politely", result: (c, rng, A) => { cap(c, "soul", 1); c.reputation += 1; return "You have no wish to be any sect's ornament. They bow to your aloof grandeur regardless."; } },
    ],
  },
  {
    id: "effortless_pills", weight: 3, minRealm: 4, awakened: true, cond: c => (c.alchemySkill || 0) >= 20,
    auto: (c, rng, A) => { const p = rng.randint(2, 5); c.pills += p; c.alchemySkill += rng.randint(1, 3); return `Your furnace-craft has ripened: a routine refining yields ${p} extra pills with barely a thought.`; },
  },
  {
    id: "body_strain_high", weight: 4, minRealm: 5, awakened: true,
    text: () => "Even a high cultivator's flesh wearies. After years of relentless practice, a deep ache settles into your meridians.",
    choices: [
      { label: "Rest and recuperate a season", result: (c, rng, A) => { A.heal(12); A.happy(3); return "You set the dao aside and simply rest. Your body mends, slow progress traded for steadier years."; } },
      { label: "Push on regardless", result: (c, rng, A) => { A.qi(0.2); A.heal(-10); return "You ignore the warning and cultivate through the pain. Progress now; a price to pay later."; } },
    ],
  },

  /* — twilight of a long life — */
  {
    id: "twilight_serenity", weight: 5, awakened: true, cooldown: 12, cond: c => c.age > c.maxAge * 0.8,
    auto: (c, rng, A) => { cap(c, "soul", 2); A.happy(8); c.longevityBonus = (c.longevityBonus || 0) + rng.randint(1, 3); E.recomputeMaxAge(c); return "In the long quiet of your twilight years you make peace with all you have been. A serene heart steadies the dao and coaxes a few more years from a guttering lamp."; },
  },
  {
    id: "twilight_frailty", weight: 5, awakened: true, cooldown: 6, cond: c => c.age > c.maxAge * 0.85,
    auto: (c, rng, A) => { A.heal(-rng.randint(6, 12)); A.happy(-3); return "The weight of your years presses close; a sudden frailty leaves you breathless on the meditation mat. The end is no longer an abstraction."; },
  },
  {
    id: "twilight_visitor", weight: 4, awakened: true, cooldown: 10, cond: c => c.age > c.maxAge * 0.8 && c.relationships.some(n => n.alive && (n.role === "disciple" || n.kin === "Son" || n.kin === "Daughter")),
    auto: (c, rng, A) => { const k = c.relationships.find(n => n.alive && (n.role === "disciple" || n.kin === "Son" || n.kin === "Daughter")); if (k) k.affinity = Math.min(100, (k.affinity || 50) + 10); A.happy(10); A.heal(4); return `Your ${k ? (k.kin ? k.kin.toLowerCase() : "disciple") : "kin"} ${k ? k.name : ""} returns to tend your hearth through the cold season, and your old heart warms to have them near.`; },
  },

  /* — broad fortune & misfortune (any settled age) — */
  {
    id: "prophetic_dream", weight: 4, minAge: 8, maxAge: 9000,
    auto: (c, rng, A) => { if (rng.random() < 0.6) { A.herbs(rng.randint(3, 9)); A.stones(rng.randint(5, 20)); return "A vivid dream of a moon-silvered hollow lingers at dawn. You seek the place out — and find exactly the cache it promised. (herbs & stones)"; } A.qi(0.15); cap(c, "comprehension", 1); return "Strange dao-symbols drift through your dreams; you wake with your mind subtly clearer."; },
  },
  {
    id: "natural_disaster", weight: 4, minAge: 10, maxAge: 9000,
    text: () => "A great flood tears through the region, and the brown waters rise toward your stores.",
    choices: [
      { label: "Save your stores first", result: (c, rng, A) => { if (rng.random() < 0.5 + c.constitution / 250) { A.happy(2); return "You haul your herbs and stones to high ground through chest-deep water, losing nothing but a night's sleep."; } const lost = Math.floor((c.herbs || 0) * 0.4); A.herbs(-lost); A.heal(-6); return `The current takes ${lost} herbs and very nearly you.`; } },
      { label: "Help the drowning villagers", result: (c, rng, A) => { A.karma(10); c.reputation += 2; const lost = Math.floor((c.spiritStones || 0) * 0.2); A.stones(-lost); A.happy(4); return `You wade in to drag families from the flood. ${lost ? `The current takes ${lost} of your spirit stones, but you reach high ground with everyone alive.` : "By dusk, everyone reaches high ground."}`; } },
    ],
  },
  {
    id: "save_drowning_child", weight: 4, minAge: 12, maxAge: 9000,
    text: () => "A child slips from a riverbank and is swept screaming into the rapids.",
    choices: [
      { label: "Dive in after them", result: (c, rng, A) => { A.karma(8); c.reputation += 2; if (rng.random() < 0.7 + c.constitution / 400) { A.happy(8); return "You haul the gasping child to shore, to the sobbing thanks of their parents. A life saved is its own reward."; } A.heal(-8); A.happy(2); return "You both nearly drown, but you drag the child out at the last. Battered, soaked, and quietly proud."; } },
      { label: "Look away", result: (c, rng, A) => { A.karma(-6); A.happy(-6); return "You tell yourself it was already too late. The small scream haunts your meditations for years."; } },
    ],
  },
  {
    id: "betrayed_friend", weight: 3, minAge: 16, maxAge: 9000, cond: c => c.spiritStones >= 4 && c.relationships.some(n => n.role === "friend" && n.alive && n.affinity >= 30),
    text: c => { const f = c.relationships.find(n => n.role === "friend" && n.alive && n.affinity >= 30); return `${f ? f.name : "A trusted friend"}, drowning in debt, slips away in the night with a pouch of your spirit stones.`; },
    choices: [
      { label: "Forgive the debt", result: (c, rng, A) => { const f = c.relationships.find(n => n.role === "friend" && n.alive && n.affinity >= 30); const lost = Math.floor((c.spiritStones || 0) * 0.25); A.stones(-lost); A.karma(4); cap(c, "soul", 1); if (f) f.affinity = Math.max(-100, f.affinity - 25); return `You let it go, mourning the friendship more than the ${lost} stones. A heavy, clean kind of peace.`; } },
      { label: "Hunt them down", result: (c, rng, A) => { const f = c.relationships.find(n => n.role === "friend" && n.alive && n.affinity >= 30); if (f) { f.affinity = -70; f.role = "enemy"; } A.happy(-4); return "You track the thief and take back what is yours — and lose what was once a friend. The stones feel cold in your hand."; } },
    ],
  },
  {
    id: "spirit_merchant", weight: 4, minAge: 14, maxAge: 9000, awakened: true, cond: c => c.spiritStones >= 15,
    text: () => "A one-eyed merchant unfolds a stall of curios that were not there a moment ago, and beckons you closer with a knowing grin.",
    choices: [
      { label: "Browse his wares", result: (c, rng, A) => { const cost = Math.min(c.spiritStones, rng.randint(12, 30)); A.stones(-cost); const r = rng.random(); if (r < 0.45) return [`You trade ${cost} stones for a dusty, faintly humming relic.`].concat(A.giveArtifact(rng.random() < 0.3 ? "Earth" : null)); if (r < 0.7) { A.herbs(rng.randint(8, 18)); return `He sells you a bundle of potent spirit herbs at a thief's bargain.`; } cap(c, "comprehension", 2); return `He presses a cryptic scrap of dao-verse into your hand "on the house," then is simply gone.`; } },
      { label: "Walk on warily", result: (c, rng, A) => { cap(c, "soul", 1); return "Something about that grin sets your spirit on edge. You keep your stones and your distance."; } },
    ],
  },

  /* ===================== branching dialogue encounters =================== *
   * These use the multi-step dialogue framework: a choice can open a follow-on
   * node (with an NPC speaker) instead of ending the card, so the player talks,
   * bargains and decides their way through a real conversation. */
  {
    id: "dlg_hermit", weight: 5, minAge: 12, minRealm: 1, awakened: true, cooldown: 25,
    speaker: () => "A Reclusive Elder",
    text: () => "Crossing a misted pass you find an old man in patched grey robes, brewing tea over a thumb-sized fire. He does not look up. \"Sit,\" he says. \"The kettle is near ready, and you have walked a long way to be so tense.\"",
    choices: [
      { label: "Sit and share his tea", result: () => ({
        speaker: "The Elder",
        text: "He pours two cups without asking. \"A riddle for the tea, then. When the blade falls and the heart is still — which moves first: the hand, or the intent behind it?\"",
        choices: [
          { label: "\"The intent. The hand only follows.\"", result: (c, rng, A) => { cap(c, "comprehension", 3); A.qi(0.5); return ["His eyes crease. \"Just so. Few your age see it.\" He traces a character in the ash and a knot in your meridians quietly loosens."]; } },
          { label: "\"The hand. Intent is a story we tell after.\"", result: (c, rng, A) => { cap(c, "constitution", 2); cap(c, "soul", 1); return ["He chuckles into his cup. \"A body-cultivator's answer — not wrong, but not whole.\" He raps your wrist with a knuckle and your sinews hum."]; } },
          { label: "\"Neither. They were never two things.\"", result: (c, rng, A) => {
            if (rng.random() < 0.5 + c.comprehension / 220) {
              cap(c, "comprehension", 4); cap(c, "soul", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3);
              const t = A.learnTech(); A.note("A nameless old master left a mark on your dao.");
              return ["The cup stops at his lips. For a long moment he only looks at you. \"...Go,\" he says at last, softly, \"before I am tempted to keep you.\" He presses a jade slip into your palm.", t ? `  In the slip: a manual — ${t}!` : "  Insight blooms behind your eyes."];
            }
            cap(c, "soul", 1); return ["\"A fine thing to say,\" he murmurs, \"if you understood it.\" He smiles, not unkindly, and pours more tea."];
          } },
        ],
      }) },
      { label: "Ask to become his disciple", result: () => ({
        speaker: "The Elder",
        text: "\"A master?\" He laughs until he coughs. \"I have nothing to teach that the mountain won't teach you cheaper. But boldness should not go home empty-handed.\"",
        choices: [
          { label: "Press him, earnest and unbending", result: (c, rng, A) => { if (rng.random() < 0.25 + c.charm / 300) { A.qi(0.8); cap(c, "comprehension", 2); return ["Something in your eyes gives him pause. \"...One lesson, then. Listen well, for I will not repeat it.\" For an hour he speaks, and the world quietly rearranges itself."]; } A.herbs(rng.randint(3, 7)); A.happy(-1); return ["\"Persistent. Good. Still no.\" He waves you off — but tucks a bundle of spirit herbs into your sleeve as you turn to go."]; } },
          { label: "Bow to the ground and accept his refusal", result: (c, rng, A) => { cap(c, "soul", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 2); return ["You bow three times to the earth and leave without another word. \"Mm,\" he grunts, pleased despite himself. Something in you settles."]; } },
        ],
      }) },
      { label: "Bow and continue on your way", result: (c, rng, A) => { cap(c, "soul", 1); return ["You bow and leave the old man to his tea; the mist swallows the little fire behind you."]; } },
    ],
  },
  {
    id: "dlg_devil_bargain", weight: 4, minAge: 14, minRealm: 2, awakened: true, cooldown: 22,
    cond: c => c.root.key !== "none",
    speaker: () => "A Voice in the Dark",
    text: () => "Cultivating alone at the dead of night, you feel the lamp gutter. A voice slides into the room like smoke, owning no body. \"Such talent,\" it purrs, \"shackled by such patience. I could spare you a hundred years of crawling. Care to hear my terms?\"",
    choices: [
      { label: "\"Speak, then. I am listening.\"", result: () => ({
        speaker: "The Voice",
        text: "\"A morsel of forbidden art — the hidden art of severing a soul. Your cultivation would leap like a struck flame. The cost is small. At first.\"",
        choices: [
          { label: "\"And the true cost? Name it.\"", result: () => ({
            speaker: "The Voice",
            text: "\"...Your name in a certain ledger. A shadow on your soul the heavens will one day come to collect. A trifle — for power now, while your rivals still crawl.\"",
            choices: [
              { label: "Accept the bargain", result: (c, rng, A) => { A.karma(-30); A.qi(1.3); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 8); if (!c.techniques.includes("soul_reap")) c.techniques.push("soul_reap"); A.note("Struck a bargain with a thing in the dark."); return ["You speak the word. Cold power floods your meridians, hungry and sweet, and the forms of Soul-Reaping Scythe carve themselves into your memory. The voice laughs, satisfied, and is gone. The heavens will remember this."]; } },
              { label: "\"No. Get out.\"", result: (c, rng, A) => { c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 5); cap(c, "soul", 2); return ["You name the thing for what it is and command it gone. It shrieks, thin and furious, and the lamp flares white. Your dao heart rings like a struck bell."]; } },
            ],
          }) },
          { label: "\"I'll have none of it. Begone.\"", result: (c, rng, A) => { c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3); cap(c, "soul", 1); return ["You straighten the lamp-wick and recite a calming mantra until the smoke-voice thins to nothing."]; } },
        ],
      }) },
      { label: "\"Begone. I climb on my own.\"", result: (c, rng, A) => { c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 4); cap(c, "soul", 2); return ["You do not even turn your head. The voice hisses, affronted, and is snuffed out like a pinched wick. Your resolve hardens against the dark."]; } },
    ],
  },
  {
    id: "dlg_captured_rogue", weight: 4, minAge: 14, minRealm: 1, awakened: true, cooldown: 14,
    cond: c => c.root.key !== "none",
    text: () => "A masked rogue tries to cut your purse on a crowded road — and you catch his wrist like a striking snake. He freezes, his little blade trembling an inch from your robe.",
    choices: [
      { label: "Demand an explanation", result: () => ({
        speaker: "The Thief",
        text: c => {
          const ruin = c.era === "demontide" ? "My sect fell in the Demon Tide"
            : c.era === "warring" ? "My sect burned in the wars"
            : "A rival clan wiped out my sect last winter";
          return `"Mercy, fellow daoist! ${ruin}. I've a little sister to feed and no stones left. I wasn't going to take much, I swear it!"`;
        },
        choices: [
          { label: "Release him with a warning", result: (c, rng, A) => { A.karma(4); A.happy(2); return ["You let go. He stares, then bows again and again and melts into the crowd. Perhaps he spoke true; perhaps not. Either way you sleep easier tonight."]; } },
          { label: "Take his blade as payment for the lesson", result: (c, rng, A) => { A.stones(rng.randint(4, 10)); return ["You pluck the dagger from his fingers and send him running. A decent little blade — you sell it down the road for a few stones."]; } },
          { label: "\"Prove it. Take me to this sister.\"", result: (c, rng, A) => { if (rng.random() < 0.55 + c.soul / 400) { A.karma(8); A.happy(4); const f = A.meet("friend", { affinity: 22 }); const gift = Math.min(c.spiritStones, 5); if (gift) A.stones(-gift); return [`He leads you down crooked alleys to a freezing garret where a thin girl waits, wide-eyed. It was true. You leave them ${gift ? gift + " spirit stones" : "a share of your provisions"} — and earn a debt of gratitude that may, one day, matter.${f ? " He gives you his name and promises to remember your kindness." : ""}`]; } A.happy(-3); return ["He bolts the instant your grip eases, cackling — there was no sister, only a mark soft enough to believe in one. You've been played for a fool."]; } },
          { label: "Cut him down where he stands", result: (c, rng, A) => { A.karma(-12); A.happy(-2); return ["Your palm finds his heart before the lie is finished. He folds into the dust and the crowd recoils from you. Perhaps he deserved it. Perhaps not. The heavens are watching."]; } },
        ],
      }) },
      { label: "Hand him to the city wardens", result: (c, rng, A) => { c.reputation += 1; A.karma(2); return ["You frog-march the squirming thief to the ward-post and leave him to mortal justice. Orderly, bloodless, forgettable."]; } },
    ],
  },
  {
    id: "dlg_merchant_haggle", weight: 5, minAge: 12, awakened: true, cooldown: 12, cond: c => c.spiritStones >= 30,
    speaker: () => "A Silver-Tongued Merchant",
    text: () => "A merchant with a cart of oddments waves you over. \"Friend! You've the look of a cultivator of taste. This —\" he lifts a dusty jade gourd that hums faintly \" — a genuine spirit-treasure, and for you, a mere eighty stones!\"",
    choices: [
      { label: "Pay the eighty and take it", cond: c => c.spiritStones >= 80, result: (c, rng, A) => { A.stones(-80); return ["He wraps it before you can blink. \"A discerning eye!\""].concat(A.giveArtifact()); } },
      { label: "Scoff and start to walk", result: () => ({
        speaker: "The Merchant",
        text: "\"Wait, wait! For a face like yours — fifty-five. I rob my own children to say it!\"",
        choices: [
          { label: "Pay fifty-five", cond: c => c.spiritStones >= 55, result: (c, rng, A) => { A.stones(-55); return ["He sighs as though wounded and hands it over."].concat(A.giveArtifact()); } },
          { label: "\"Thirty. Final.\"", cond: c => c.spiritStones >= 30, result: (c, rng, A) => {
            if (rng.random() < 0.4 + c.charm / 250) { A.stones(-30); return ["He clutches his chest, named a robber — then grins and slaps the gourd into your hands. \"Take it! Take it before my heart gives out!\""].concat(A.giveArtifact()); }
            A.happy(-1); return ["He throws up his hands. \"You insult the ancestors of this gourd!\" He packs up his cart with wounded dignity and trundles off. The deal is lost."];
          } },
          { label: "Walk away for real", result: () => "You leave him calling prices at your back, each one lower than the last. Some games are won by not playing." },
        ],
      }) },
      { label: "Decline politely and move on", result: () => "You smile, shake your head, and walk on. The hum of the gourd fades behind you." },
    ],
  },

  /* ==================== multi-year storyline arcs ======================= *
   * Arcs play out over several years: a choice now sets the arc's stage, and a
   * later beat (gated on stage + years elapsed) continues it, branching on what
   * you chose before. Arc-flagged beats are drawn with priority (see
   * rollYearEvents) so a saga you're living through reliably advances. */

  // — The Dying Sword-Immortal's Inheritance (剑冢传承) — power, virtue, or theft.
  {
    id: "swordtomb_start", arc: true, weight: 6, minAge: 14, minRealm: 2, awakened: true, cooldown: 0,
    cond: c => c.root.key !== "none" && arcStage(c, "swordtomb") === 0,
    speaker: () => "A Dying Sword-Immortal",
    text: () => "Deep in a cleft of grey stone you find an ancient man impaled on his own black sword, dying slow across centuries. His eyes snap open. \"You... have the bones for it. Quickly — my sword-heart cannot pass into the dirt. Will you take it, and all the ruin it brings?\"",
    choices: [
      { label: "Kneel and accept his final transmission", result: (c, rng, A) => { arcSet(c, "swordtomb", 1); cap(c, "comprehension", 2); A.note("Accepted a dying sword-immortal's transmission."); return ["He presses two fingers to your brow and a seed of cold, singing light buries itself in your sea of consciousness. \"Temper it,\" he breathes, \"or it will temper you.\" Then he is dust. (A sword-seed is planted; the path will unfold over the coming years.)"]; } },
      { label: "Grant him a clean death and take nothing", result: (c, rng, A) => { arcSet(c, "swordtomb", 99); A.karma(10); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); cap(c, "soul", 2); return ["You ease his blade free and let the old killer go in peace. He smiles, surprised, and crumbles to dust. You leave his tomb unrobbed — and walk away lighter than you came."]; } },
      { label: "Slay him and seize the black sword now", result: (c, rng, A) => { arcSet(c, "swordtomb", 11); A.karma(-18); A.note("Robbed a dying sword-immortal's tomb."); return ["You end him with his own edge and tear the black sword free. Cold power thrums up your arm — and somewhere, something marks the theft."].concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven", { slot: "weapon", element: "Dark" }))); } },
    ],
  },
  {
    id: "swordtomb_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "swordtomb") === 1 && arcYears(c, "swordtomb") >= 2,
    text: () => "The sword-seed in your sea of consciousness has grown teeth. One night it wakes, and a storm of killing intent not your own howls through your meridians, demanding to be mastered — or to master you.",
    choices: [
      { label: "Hurl yourself into the sword-intent", result: (c, rng, A) => {
        if (rng.random() < 0.35 + c.comprehension / 260 + (c.daoHeart || 0) / 300) { arcSet(c, "swordtomb", 2); A.qi(0.8); cap(c, "comprehension", 3); return ["You meet the storm with your whole soul and ride it down into stillness. The sword-intent bends its neck to you at last."]; }
        A.heal(-15); if (A.wound) A.wound(0.25); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 4); return ["The intent is an ocean and you a stone; it batters you bloody and withdraws, unbroken. You will have to try again, stronger."];
      } },
      { label: "Temper it slowly, a little each year", result: (c, rng, A) => { arcSet(c, "swordtomb", 2); cap(c, "soul", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3); return ["You refuse to be rushed. Night after night you sit with the cold light, coaxing it a finger's breadth at a time. Slow — but sure."]; } },
      { label: "Cast the sword-seed out for good", result: (c, rng, A) => { arcSet(c, "swordtomb", 99); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 5); cap(c, "soul", 1); return ["A borrowed blade is no blade at all, you decide. With a wrenching effort you expel the seed; it gutters out in the dark, and you are only yourself again — and at peace with it."]; } },
    ],
  },
  {
    id: "swordtomb_master", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "swordtomb") === 2 && arcYears(c, "swordtomb") >= 2,
    text: () => "The sword-seed is ripe. To take its inheritance whole you must forge it into a sword-heart of your own — and the heavens watch to see whether you are worthy, or merely a thief of a dead man's strength.",
    choices: [
      { label: "Forge the sword-heart", result: (c, rng, A) => {
        arcSet(c, "swordtomb", 99);
        if ((c.daoHeart || 0) >= 35 || rng.random() < 0.4 + c.comprehension / 300) {
          const art = ["heavensword_myriad", "flowing_light", "sword_rain"].find(key => !c.techniques.includes(key));
          if (art) c.techniques.push(art);
          cap(c, "comprehension", 4); A.note("Forged a sword-immortal's inheritance into a sword-heart.");
          return [art
            ? `Steel and soul fuse. The old immortal's sword-heart opens to you, revealing the forms of ${D.TECHNIQUES[art][0]}.`
            : "Steel and soul fuse. In every stroke you already know, you hear an echo of the old immortal's sword-heart."]
            .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven", { slot: "weapon", element: "Metal" })))
            .concat(E.maybeAwardEpithet(c, rng, { base: 0.5 }));
        }
        A.heal(-24); if (A.wound) A.wound(0.4); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 6); c.stage = Math.max(0, c.stage - 1);
        if (!c.techniques.includes("sword_rain")) c.techniques.push("sword_rain");
        return ["Your dao heart cannot yet hold a dead man's centuries. The sword-intent rebels, savaging your meridians before you wrestle it to a sullen truce. You salvage only a fragment of the art — and a scar on your soul."];
      } },
    ],
  },
  {
    id: "swordtomb_haunt", arc: true, weight: 18, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "swordtomb") === 11 && arcYears(c, "swordtomb") >= 2,
    speaker: () => "A Vengeful Sword-Wraith",
    text: () => "The black sword you stole has been whispering. Tonight the whispers take shape: the murdered immortal's killing intent claws out of the blade, a wraith of grey fire with your theft burning in its eyes. \"THIEF.\"",
    choices: [
      { label: "Face the wraith, blade to blade", result: (c, rng, A) => {
        const res = A.fight(["the Sword-Immortal's Wraith", A.power() * rng.uniform(1.1, 1.45), (c.realm + 1) * 9, "rogue"]);
        if (c.alive) { arcSet(c, "swordtomb", 99); c.reputation += 6; cap(c, "comprehension", 3); res.push("You shatter the wraith and the black sword falls silent at last — truly yours now, paid for in full."); }
        return ["Grey fire against your steel."].concat(res);
      } },
      { label: "Kneel, repent, and offer the sword back", result: (c, rng, A) => {
        arcSet(c, "swordtomb", 99);
        if ((c.karma || 0) >= 0 || (c.daoHeart || 0) >= 30) { c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); A.karma(8); return ["You lay the blade down and press your forehead to the cold stone. The wraith studies you a long moment — then sighs and sinks back into the steel, appeased. The sword is yours with its blessing now."]; }
        A.heal(-18); if (A.wound) A.wound(0.3); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 5); return ["Your repentance rings hollow even to your own ears. The wraith sees the rot in your heart and sinks its grey fire into your soul before it fades — a curse you will carry a long time."];
      } },
    ],
  },

  // — The Foundling (孤雏) — a ward you raise across the years into a devoted
  //   disciple, a cold blade, a stranger who departs, or a nemesis of your making.
  {
    id: "foundling_start", arc: true, weight: 5, minAge: 18, minRealm: 1, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "foundling") === 0 && !arcNpc(c, "foundling"),
    text: () => "In a famine-struck town a filthy child plants themselves in your path, eyes too old for their face. \"You're a cultivator,\" they say — not asking. \"Take me. I'll work. I promise.\" The small hands are shaking. Something in them flickers: the faintest spark of a spiritual root.",
    choices: [
      { label: "Take the child in as your ward", result: (c, rng, A) => {
        const n = A.meet("friend", { affinity: 40, realm: 0 });
        n.arcTag = "foundling"; n.kin = "Foundling Ward";
        arcSet(c, "foundling", 1, { ward: n.name });
        A.happy(5); A.note(`Took in a foundling, ${n.name}.`);
        return [`You hold out a hand. ${n.name} stares at it as though it might vanish, then seizes it with both of theirs. You have a ward now — and the long, uncertain work of raising one. (See them in the People tab.)`];
      } },
      { label: "Give them silver and a warm meal", result: (c, rng, A) => { arcSet(c, "foundling", 99); A.karma(6); A.happy(3); A.stones(-Math.min(c.spiritStones, 5)); return ["You press silver and bread into their hands and point them to a temple that takes orphans. It is not nothing. It is not everything. They watch you go with a look you try not to remember."]; } },
      { label: "Step around them and walk on", result: (c, rng, A) => { arcSet(c, "foundling", 99); A.happy(-3); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 1); return ["The world is full of dying children and you cannot save them all. You tell yourself this all the way down the road, and most of the way through the night."]; } },
    ],
  },
  {
    id: "foundling_lost", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => (arcStage(c, "foundling") === 1 || arcStage(c, "foundling") === 2) && !arcNpc(c, "foundling"),
    auto: (c, rng, A) => { arcSet(c, "foundling", 99); A.happy(-12); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 2); return "Word comes that your ward did not survive — the world is hard on small things, and you were not there to shield them. You bury what little there is to bury, and carry the weight of it the rest of your days."; },
  },
  {
    id: "foundling_raise", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "foundling") === 1 && arcYears(c, "foundling") >= 3 && !!arcNpc(c, "foundling"),
    text: c => { const n = arcNpc(c, "foundling"); return `Years on, ${n ? n.name : "your ward"} has filled out and steadied, and their spark of talent has caught into a flame. How you raise them now will shape who they become.`; },
    choices: [
      { label: "Teach with patient kindness", result: (c, rng, A) => { const n = arcNpc(c, "foundling"); if (n) n.affinity = clampN((n.affinity || 40) + 25, -100, 100); arcSet(c, "foundling", 2, { path: "kind" }); A.happy(4); return [`You are gentle where the world was not. ${n ? n.name : "Your ward"} blooms under it, following you like a second shadow, hungry to make you proud.`]; } },
      { label: "Drill them with harsh discipline", result: (c, rng, A) => { const n = arcNpc(c, "foundling"); if (n) { n.affinity = clampN((n.affinity || 40) - 8, -100, 100); n.power = (n.power || 1) * 1.6; n.realm = Math.min(Math.max(0, c.realm - 2), (n.realm || 0) + 1); } arcSet(c, "foundling", 2, { path: "harsh" }); return [`You are iron with them — cold dawns, bleeding hands, no praise. They grow strong and hard and fast, and learn to read your moods like weather. Whether love or fear drives them, even you cannot always tell.`]; } },
      { label: "Leave them to fend while you cultivate", result: (c, rng, A) => { const n = arcNpc(c, "foundling"); if (n) n.affinity = clampN((n.affinity || 40) - 24, -100, 100); arcSet(c, "foundling", 2, { path: "neglect" }); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 2); return [`Your dao comes first; it always has. ${n ? n.name : "The child"} is fed and housed and otherwise alone, learning what your silences mean.`]; } },
    ],
  },
  {
    id: "foundling_grown", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "foundling") === 2 && arcYears(c, "foundling") >= 3 && !!arcNpc(c, "foundling"),
    text: c => { const n = arcNpc(c, "foundling"); return `${n ? n.name : "Your ward"} comes of age — no longer a foundling but a young cultivator in their own right. The shape of what you made of them comes due.`; },
    choices: [
      { label: "See what they have become", result: (c, rng, A) => {
        const n = arcNpc(c, "foundling"); arcSet(c, "foundling", 99);
        if (!n) return ["But they are already gone, slipped away in the night without a word."];
        const aff = n.affinity || 0; n.arcTag = null;
        if (aff >= 55) {
          n.role = "disciple"; n.kin = "Disciple"; n.resides = true; n.learned = n.learned || []; n.affinity = clampN(aff + 10, -100, 100);
          A.happy(8); c.reputation += 4; A.note(`${n.name}, once a foundling, became your devoted disciple.`);
          return [`${n.name} kneels and kowtows three times, then presses a gift into your hands, bought with years of saved coppers. "Everything I am, master, you made." They are yours now, heart and blade, and come to live at your side. (A devoted disciple!)`]
            .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, null)));
        }
        if (aff >= 0) {
          n.role = "disciple"; n.kin = "Disciple"; n.learned = n.learned || [];
          return [`${n.name} bows, correct and cool, and takes a place among your disciples. They are strong, and loyal — in the way a well-made blade is loyal. Warmth was never part of the bargain. (A disciple gained.)`];
        }
        if (aff <= -25) {
          n.role = "nemesis"; n.kin = "Nemesis"; n.grudge = "the master who raised them like a tool and called it love"; n.encounters = 0;
          E.ensureNpcProfile(n, rng, { realm: Math.max(1, c.realm - 2) });
          A.happy(-8); A.note(`${n.name}, the foundling you failed, became your nemesis.`);
          return [`${n.name} looks at you with your own coldness reflected back, and it is worse than hatred. "I learned everything from you," they say softly. "Including this." They turn and walk into the world as your sworn enemy. (A nemesis is born of your neglect — find them in the People tab or Pursuits → Adventure.)`];
        }
        A.happy(-4); n.role = "friend";
        return [`${n.name} thanks you with stiff formality for "all you did," and takes their leave to walk their own road. You will hear their name now and then, from a distance. They will not visit. (Your ward departs.)`];
      } },
    ],
  },

  // — The Soul-Withering Poison (蚀魂之毒) — armed by a demonic wound in battle;
  //   a years-long race to find a cure before it reaches your heart.
  {
    id: "soulpoison_start", arc: true, weight: 40, minRealm: 2, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "soulpoison") === 0 && E.arcArmed(c, "soulpoison"),
    auto: (c, rng, A) => {
      E.disarmArc(c, "soulpoison"); arcSet(c, "soulpoison", 1);
      c.soul = Math.max(1, c.soul - 2); A.note("A demonic soul-poison took root in your meridians.");
      return "The rot the demon left has spread. A healer you visit goes pale: a soul-withering poison gnaws at your spirit, and it will not stop on its own. Untreated, in a handful of years it will reach your heart — and end you. You must find a cure.";
    },
  },
  {
    id: "soulpoison_seek", arc: true, weight: 25, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "soulpoison") === 1 && arcYears(c, "soulpoison") >= 1 && arcYears(c, "soulpoison") < 6,
    text: c => {
      const years = clampN(arcYears(c, "soulpoison"), 1, 5);
      const signs = [
        "Frost gathers on your fingertips in the middle of summer.",
        "The poison dulls your spirit-sense. You can no longer feel the qi in a cup of morning tea.",
        "Black veins follow the line of your meridians up your arms.",
        "Every breath stirs a cold ache beneath your ribs.",
        "Your heart skips a beat each time you circulate qi. The poison is almost there.",
      ];
      const left = 6 - years;
      return `${signs[years - 1]} You have ${left} ${left === 1 ? "year" : "years"} before it reaches your heart.`;
    },
    choices: [
      { label: "Seek out a renowned healer (60 stones)", cond: c => c.spiritStones >= 60, result: (c, rng, A) => {
        A.stones(-60);
        if (rng.random() < 0.45 + c.reputation / 400 + c.charm / 300) { arcSet(c, "soulpoison", 99); cap(c, "soul", 2); return ["A reclusive divine-healer agrees to see you. Three days of golden needles and bitter draughts later, the cold rot is drawn out at last. You are whole again."]; }
        c.soul = Math.max(1, c.soul - 2); return ["The healer you find does what they can, but the poison is stubborn and deep; it buys you time, no more. The rot creeps on."];
      } },
      { label: "Refine the antidote yourself (15 herbs)", cond: c => c.herbs >= 15, result: (c, rng, A) => {
        A.herbs(-15);
        if (rng.random() < 0.30 + (c.alchemySkill || 0) / 120 + c.comprehension / 400) { arcSet(c, "soulpoison", 99); cap(c, "comprehension", 2); A.note("Refined a cure for the soul-poison."); return ["Furnace-light and sleepless nights — but you crack the formula and drink down a jade-green antidote of your own making. The poison dissolves."]; }
        c.soul = Math.max(1, c.soul - 2); A.heal(-5); if (A.wound) A.wound(0.08); return ["Your cauldron yields only a muddy failure that sickens you further. The poison grinds on."];
      } },
      { label: "Take a demonic remedy from a devil-doctor", result: (c, rng, A) => { arcSet(c, "soulpoison", 99); A.karma(-15); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 6); return ["A blood-robed devil-doctor purges the poison in a single screaming night — by feeding it something darker. You live, cured and clean of body, with a new stain on your soul."]; } },
      { label: "Grit your teeth and endure another year", result: (c, rng, A) => { c.soul = Math.max(1, c.soul - 3); A.heal(-4); if (A.wound) A.wound(0.06); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 1); return ["You wall the poison off with sheer will and cultivate through the pain. It costs you — but your dao heart hardens in the furnace of it."]; } },
    ],
  },
  {
    id: "soulpoison_crisis", arc: true, weight: 40, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "soulpoison") === 1 && arcYears(c, "soulpoison") >= 6,
    speaker: () => "The Poison, at Last",
    text: () => "The soul-poison reaches your heart. Black threads crawl across your vision and your qi convulses — this is the hour you live or die. There is no more time to seek a cure; you have only yourself.",
    choices: [
      { label: "Burn your cultivation to purge it", result: (c, rng, A) => { arcSet(c, "soulpoison", 99); c.qi = 0; c.stage = Math.max(0, c.stage - 1); A.heal(-18); if (A.wound) A.wound(0.3); cap(c, "soul", 1); return ["You set your own meridians alight and scour the poison out with raw qi, burning years of progress to ash to do it. You live — diminished, scarred, but alive. (lost cultivation, slipped a stage — cured)"]; } },
      { label: "Trust your dao heart to weather the storm", result: (c, rng, A) => {
        arcSet(c, "soulpoison", 99);
        if (rng.random() < 0.4 + (c.daoHeart || 0) / 160 + c.constitution / 400) { c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 8); A.heal(-12); if (A.wound) A.wound(0.2); cap(c, "soul", 3); return ["You sit unmoving at the heart of the storm and simply refuse to break. Hour by hour the poison spends itself against your unshaken will — and at dawn, it is gone, and you are more than you were."]; }
        if (rng.random() < c.luck / 280 + (D.physEffect(c).deathSave || 0)) { A.heal(-35); if (A.wound) A.wound(0.6); c.soul = Math.max(1, c.soul - 6); return ["The poison nearly takes you — and would have, but for a sliver of fortune that drags you back from the brink at the last. You crawl out the far side of the night barely alive."]; }
        c.alive = false; c.causeOfDeath = "a demonic soul-poison reaching the heart"; c.hp = 0; c.log.push([c.age, "Died of a soul-withering poison."]); return ["Your will is not enough. The black threads close over your heart, and the long cold finally wins. Your journey ends here, undone by an old wound you could not heal."];
      } },
    ],
  },

  // — The Hidden Master's Tutelage (名师传业) — armed by diligent, talented study;
  //   a years-long apprenticeship that rewards heart, or punishes shortcuts.
  {
    id: "tutelage_start", arc: true, weight: 40, minAge: 16, minRealm: 1, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tutelage") === 0 && E.arcArmed(c, "tutelage"),
    speaker: () => "A Hidden Master",
    text: () => "The stranger who has watched you study finally speaks. Beneath a traveler's plain robe you sense an abyss of cultivation — a hidden master, generations beyond you. \"You read as if the words owe you something,\" they say, almost smiling. \"I have not taken a student in three hundred years. I am minded to take one now. Are you worth my centuries?\"",
    choices: [
      { label: "Kneel and beg to be taught", result: (c, rng, A) => { E.disarmArc(c, "tutelage"); arcSet(c, "tutelage", 1); cap(c, "comprehension", 2); A.note("A hidden master took you as a private student."); return ["You press your forehead to the dirt. The master snorts, hauls you up by the collar, and begins, then and there, to dismantle everything you thought you knew. The lessons will run for years."]; } },
      { label: "Decline — your dao is your own to walk", result: (c, rng, A) => { E.disarmArc(c, "tutelage"); arcSet(c, "tutelage", 99); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 5); cap(c, "soul", 2); return ["\"My road is mine to walk, senior, or it is nothing.\" The master studies you a long moment — then laughs, delighted. \"Perhaps that is the lesson.\" They are gone by morning, leaving your resolve the firmer."]; } },
    ],
  },
  {
    id: "tutelage_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tutelage") === 1 && arcYears(c, "tutelage") >= 2,
    text: () => "Two years under the hidden master's brutal tutelage have remade you from the meridians out. Now they set you a true trial — a year of relentless, mind-breaking refinement. How you meet it will decide what they pass on.",
    choices: [
      { label: "Pour your whole heart into the work", result: (c, rng, A) => { arcSet(c, "tutelage", 2, { path: "diligent" }); A.qi(0.7); cap(c, "comprehension", 3); cap(c, "soul", 2); return ["You give the trial everything — sleep, pride, the skin off your hands — and come out the other side hollowed and gleaming, like a blade ground to its edge. The master nods, once."]; } },
      { label: "Cut corners to chase quick power", result: (c, rng, A) => { arcSet(c, "tutelage", 2, { path: "lazy" }); A.qi(0.4); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 2); return ["You skim the tedious foundations and lunge for the showy results. It works — after a fashion. But you catch the master watching you with a flicker of disappointment they do not bother to hide."]; } },
    ],
  },
  {
    id: "tutelage_graduation", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tutelage") === 2 && arcYears(c, "tutelage") >= 2,
    speaker: () => "Your Master",
    text: () => "The day comes that the hidden master sets down their tea and says, \"I have nothing left to give you that you cannot now take for yourself.\" The years of tutelage are ending. What they leave you depends on the student you chose to be.",
    choices: [
      { label: "Bow, and receive their legacy", result: (c, rng, A) => {
        const path = (c.arcs.tutelage && c.arcs.tutelage.path) || "diligent"; arcSet(c, "tutelage", 99);
        if (path === "diligent") {
          if (!c.techniques.includes("great_void")) c.techniques.push("great_void");
          cap(c, "comprehension", 4); cap(c, "soul", 3); A.note("Inherited a hidden master's legacy in full.");
          return ["\"You earned this — all of it.\" They impart the Great Void Immortal Canon, an art said to lead all the way to ascension, and a parting gift besides. Then they walk into the dawn, and you never see them again — but you carry them with you now, always."]
            .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven")))
            .concat(E.maybeAwardEpithet(c, rng, { base: 0.5 }));
        }
        cap(c, "comprehension", 2); A.qi(0.5);
        const art = A.learnTech();
        return [`\"You have talent,\" they say, and the unfinished sentence hangs in the air. They ${art ? `teach you ${art}` : "correct your foundations one last time"} and leave you with a hard truth: shortcuts compound. Then they are gone, and you are left to wonder what you might have been given, had you been worth more of their centuries.`];
      } },
    ],
  },

  // — The Beast-King's Summons (兽王之召) — a random call answered only by those
  //   whose spirit beast already carries a worthy bloodline.
  {
    id: "beastking_start", arc: true, weight: 4, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "beastking") === 0 && c.beast && c.beast.alive && (c.beast.rank || 1) >= 2,
    text: c => `${c.beast.name} wakes you at midnight, hackles raised, staring east. On the wind comes a roar that shakes the mountains — and a summons that bypasses your ears and speaks straight to the blood: an ancient Beast-King has caught the scent of your companion's lineage, and bids you both come to its domain.`,
    choices: [
      { label: "Answer the summons together", result: (c, rng, A) => { arcSet(c, "beastking", 1); A.note(`Set out to answer a Beast-King's summons with ${c.beast.name}.`); return [`You ready yourselves and turn east. ${c.beast.name} presses its great head to your chest once, then leads the way — toward whatever the Beast-King wants of you both.`]; } },
      { label: "Refuse, and keep your companion close", result: (c, rng, A) => { arcSet(c, "beastking", 99); if (c.beast) c.beast.bond = clampN((c.beast.bond || 50) + 10, 0, 100); A.happy(3); return [`You will not deliver ${c.beast.name} to some old monster's whim. It huffs, content, and curls against you, and the roar in the east goes unanswered and at last falls silent. (your bond deepens)`]; } },
    ],
  },
  {
    id: "beastking_lost", arc: true, weight: 40, awakened: true, cooldown: 0,
    cond: c => (arcStage(c, "beastking") === 1 || arcStage(c, "beastking") === 2) && !(c.beast && c.beast.alive),
    auto: (c, rng, A) => { arcSet(c, "beastking", 99); A.happy(-6); return "The Beast-King's summons fades, unanswerable now — the companion whose blood it called for is gone. Wherever that ancient thing waits, it will wait in vain, and so, in a different way, will you."; },
  },
  {
    id: "beastking_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "beastking") === 1 && arcYears(c, "beastking") >= 2 && c.beast && c.beast.alive,
    text: c => `You reach the Beast-King's domain — a valley of impossible creatures that bow as ${c.beast.name} passes. The colossus itself regards your companion with ancient eyes. "The blood is true," it rumbles into your bones. "But blood is only a promise. Let it be tested."`,
    choices: [
      { label: c => `Let ${c.beast?.name || "your beast"} face the trial alone`, result: (c, rng, A) => {
        const b = c.beast;
        if (rng.random() < 0.4 + (b.bond || 50) / 200 + (b.rank || 1) / 12) { arcSet(c, "beastking", 2, { trial: "passed" }); b.exp = (b.exp || 0) + 40; b.power *= 1.12; b.bond = clampN((b.bond || 50) + 6, 0, 100); return [`${b.name} steps into the ring of elders alone and does not flinch. Roar answers roar; when the dust clears, your companion still stands, and the Beast-King's eyes narrow with approval. (your beast grows stronger)`]; }
        b.power *= 0.95; b.bond = clampN((b.bond || 50) + 2, 0, 100); arcSet(c, "beastking", 2, { trial: "scraped" }); return [`${b.name} fights with everything it has and is beaten down — but will not yield, dragging itself up again and again until the Beast-King calls a halt. "Not strong," it muses. "But unbreakable. That, too, is a bloodline." (your beast is battered but proven)`];
      } },
      { label: "Stand with your beast against the King's champion", result: (c, rng, A) => {
        const res = A.fight(["the Beast-King's Champion", A.power() * rng.uniform(1.1, 1.4), (c.realm + 1) * 9, "beast"]);
        if (c.alive) { arcSet(c, "beastking", 2, { trial: "fought" }); if (c.beast) { c.beast.exp = (c.beast.exp || 0) + 60; c.beast.bond = clampN((c.beast.bond || 50) + 12, 0, 100); } cap(c, "comprehension", 2); res.push(`Side by side, you and ${c.beast ? c.beast.name : "your beast"} weather the champion's fury and break it. The Beast-King rumbles — was that a laugh? "A two-souled beast. Rare." Your bond has never been deeper.`); }
        return [`You will not let your companion face this alone.`].concat(res);
      } },
    ],
  },
  {
    id: "beastking_boon", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "beastking") === 2 && arcYears(c, "beastking") >= 2 && c.beast && c.beast.alive,
    speaker: () => "The Beast-King",
    text: c => `The Beast-King lowers its vast head until one eye fills the sky. "Your companion has earned what I keep. Take it — and remember, two-legs, that I gave it freely." A drop of its ancient blood, bright as a fallen star, hangs waiting before ${c.beast.name}.`,
    choices: [
      { label: "Let your companion receive the blood-boon", result: (c, rng, A) => {
        const b = c.beast;
        const passed = ["passed", "fought"].includes(arcOf(c, "beastking")?.trial);
        const rankUp = passed && (b.rank || 1) < 5;
        arcSet(c, "beastking", 99);
        b.power *= passed ? 1.6 : 1.3; b.bond = clampN((b.bond || 50) + 10, 0, 100); b.exp = (b.exp || 0) + 60;
        if (rankUp) { b.rank = (b.rank || 1) + 1; b.species = D.beastEvolvedName(b.baseSpecies || b.species, b.rank); }
        A.note(`${b.name} awakened an ancestral bloodline from the Beast-King.`);
        const line = passed
          ? `The star-bright blood sinks into ${b.name} and the valley holds its breath. Your companion throws back its head and roars as its ancestral bloodline blazes awake. The Beast-King dips its head, one sovereign to a worthy heir.${rankUp ? ` ${b.name} rises to rank ${b.rank}.` : ""}`
          : `The blood-boon sinks into ${b.name}, and a slow strength uncoils through it — not the full awakening, but a true and lasting gift. Your companion is markedly mightier than before. (${b.name} grows stronger.)`;
        return [line];
      } },
    ],
  },

  // — The Sealed Will (残识之秘) — armed by conquering a Secret Realm; a dead
  //   power's memory-shard that offers knowledge and covets your body.
  {
    id: "sealedwill_start", arc: true, weight: 40, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "sealedwill") === 0 && E.arcArmed(c, "sealedwill"),
    speaker: () => "A Will Not Your Own",
    text: () => "The thing that lodged in your sea of consciousness stirs — a shard of some long-dead immortal's will, watchful and patient. \"Child,\" it murmurs, in a voice like dust settling, \"I have waited an age for a vessel. Walk with me, and I will give you a thousand years of my knowing.\"",
    choices: [
      { label: "Commune with the remnant", result: (c, rng, A) => { E.disarmArc(c, "sealedwill"); arcSet(c, "sealedwill", 1, { path: "commune" }); cap(c, "comprehension", 2); A.note("Began communing with a sealed immortal's will."); return ["You lower your guard, just a little, and let the old will speak. Knowledge older than your sect washes through you — and a cold patience settles in behind your eyes, waiting."]; } },
      { label: "Seal it away behind your dao heart", result: (c, rng, A) => { E.disarmArc(c, "sealedwill"); arcSet(c, "sealedwill", 99); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); cap(c, "soul", 2); return ["You will not share your own skull with a dead thing's ambition. With patient effort you wall the shard behind your dao heart, where it rages, and quiets, and at last goes still."]; } },
    ],
  },
  {
    id: "sealedwill_pull", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "sealedwill") === 1 && arcYears(c, "sealedwill") >= 2,
    text: () => "The sealed will has been generous — and each gift binds you a little tighter. Tonight it offers a true treasure of its knowing, and you feel how much of yourself it would cost to take it whole.",
    choices: [
      { label: "Take everything it offers", result: (c, rng, A) => { arcSet(c, "sealedwill", 2, { path: "deep" }); A.qi(0.9); cap(c, "comprehension", 4); return ["You open wide and drink it all down. Power and memory not your own flood your meridians — magnificent, intoxicating — and your own thoughts feel, for a moment, like a guest's in someone else's house."]; } },
      { label: "Take only what you can hold — and keep your self", result: (c, rng, A) => { arcSet(c, "sealedwill", 2, { path: "guarded" }); cap(c, "comprehension", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 4); return ["You take a careful sip and no more, holding the line at the edge of your own name. The will is displeased — but you remain wholly, stubbornly yourself."]; } },
    ],
  },
  {
    id: "sealedwill_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "sealedwill") === 2 && arcYears(c, "sealedwill") >= 2,
    speaker: () => "The Will, Unmasked",
    text: () => "The sealed will makes its move at last, surging up to seize the body it has fed so patiently. \"Enough sipping, child. The vessel is ripe — and it was always going to be mine.\" Your own hands no longer entirely answer you.",
    choices: [
      { label: "Wrestle it for your own soul", result: (c, rng, A) => {
        const deep = c.arcs.sealedwill && c.arcs.sealedwill.path === "deep"; arcSet(c, "sealedwill", 99);
        const ward = (c.daoHeart || 0) / 150 + c.soul / 400 - (deep ? 0.18 : -0.05);
        if (rng.random() < 0.45 + ward) {
          cap(c, "comprehension", 4); cap(c, "soul", 3); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); A.note("Mastered a sealed immortal's will and made its knowing your own.");
          return ["You seize the intruding will in your own and crush it down, and in crushing it, claim it — its thousand years of knowing dissolve into yours, ownerless now, yours alone. You are wholly yourself, and so much more than you were."]
            .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven")))
            .concat(E.maybeAwardEpithet(c, rng, { base: 0.5 }));
        }
        c.daoHeart = Math.max(0, (c.daoHeart || 0) - 6); c.soul = Math.max(1, c.soul - 5); c.comprehension = Math.max(1, c.comprehension - 4); A.heal(-18); if (A.wound) A.wound(0.3);
        return ["You hold the line — barely — and drive the will back into its shard, but the war leaves you torn. It cost you pieces of yourself you are not sure you will get back, and the shard, beaten, still whispers in the dark."];
      } },
    ],
  },

  // — Sect Schism (宗门之变) — a power-struggle that finds an established disciple.
  {
    id: "schism_start", arc: true, weight: 4, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "schism") === 0 && !!c.sectKey && c.sectRank >= 2 && c.sectRank < 5,
    speaker: () => "A Conspirator at Your Door",
    text: c => `A Grand Elder of the ${E.sectName(c)} comes to your quarters by night, unannounced. "The Sect Master grows old and weak, and clutches the seat like a miser," they murmur. "Some of us mean to see the sect led by the strong again. Someone of your standing must choose a side — tonight. Where do you stand?"`,
    choices: [
      { label: "Stand with the Sect Master", result: (c, rng, A) => { arcSet(c, "schism", 1, { path: "loyal" }); return ["You show the conspirator the door. \"The sect is not a prize to be seized.\" They leave with a cold nod — and now both factions know exactly where you stand. The mountain holds its breath."]; } },
      { label: "Join the rebel faction", result: (c, rng, A) => { arcSet(c, "schism", 1, { path: "rebel" }); A.karma(-4); return ["You clasp the elder's arm. Ambition answers ambition. In shadowed halls the rebels gather strength, and you among them — for a sect led by the strong has a place near its summit for those who helped it rise."]; } },
      { label: "Stay out of it and watch", result: (c, rng, A) => { arcSet(c, "schism", 1, { path: "neutral" }); cap(c, "soul", 1); return ["\"I will not draw steel on my own sectmates,\" you demur, and keep your own counsel. Both sides mark you as uncommitted — useful, perhaps, or expendable. You will know soon which."]; } },
    ],
  },
  {
    id: "schism_moot", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "schism") === 1 && !c.sectKey,
    auto: (c, rng, A) => { arcSet(c, "schism", 99); return "Word reaches you that the schism you left behind has run its course without you — masters risen and fallen, the mountain reshaped. It is no longer your concern; you walk a different road now."; },
  },
  {
    id: "schism_resolve", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "schism") === 1 && arcYears(c, "schism") >= 2 && !!c.sectKey,
    text: c => `The long cold war within the ${E.sectName(c)} erupts into open blades. Disciples choose their sides on the duelling terraces, and the matter will be settled in qi and steel by nightfall. Your moment has come.`,
    choices: [
      { label: "Throw your strength behind your chosen side", result: (c, rng, A) => {
        const path = (c.arcs.schism && c.arcs.schism.path) || "neutral"; arcSet(c, "schism", 99);
        const foeName = path === "rebel" ? "a Loyalist Champion" : path === "loyal" ? "the Rebel Ringleader" : "a Desperate Combatant";
        const res = A.fight([foeName, A.power() * rng.uniform(1.0, 1.35), (c.realm + 1) * 8, "rogue"]);
        if (!c.alive) return [`Steel decides the day.`].concat(res);
        if (path === "loyal") {
          c.contribution = (c.contribution || 0) + 200;
          c.reputation += 8;
          const promoted = c.sectRank < 4;
          if (promoted) c.sectRank += 1;
          A.note(`Defended the Sect Master through the schism${promoted ? ` and rose to ${rankName(c.sectRank)}` : ""}.`);
          res.push(promoted
            ? `The rebellion breaks. Before the assembled sect, the Master names you ${rankName(c.sectRank)} and awards you two hundred contribution.`
            : "The rebellion breaks. The Sect Master awards you two hundred contribution before the assembled sect.");
        }
        else if (path === "rebel") {
          c.contribution = (c.contribution || 0) + 160;
          c.reputation += 4;
          A.karma(-6);
          c.sectRank = Math.min(5, c.sectRank + 2);
          A.note(`Helped overthrow the old Sect Master and emerged as ${rankName(c.sectRank)}.`);
          res.push(`The old master falls. When the new council meets, ${rankName(c.sectRank)} is the title they use for you. Some of those who speak it have blood still drying on their robes.`);
        }
        else { c.reputation += 3; if (rng.random() < 0.4 + c.charm / 250) { A.karma(6); res.push("As the factions exhaust themselves you step between them and broker a peace no one else could. Both sides owe you now."); } else { c.contribution = Math.max(0, (c.contribution || 0) - 40); res.push("You survive the chaos but win no glory in it; a sect that remembers your fence-sitting is slow to reward you."); } }
        return [`Blades flash across the terraces.`].concat(res);
      } },
    ],
  },

  // — The Reborn Bond (夙世之缘) — a soul you were bound to, returned in this life.
  {
    id: "rebornbond_start", arc: true, weight: 40, minAge: 16, awakened: true, cooldown: 0,
    cond: c => !!c.rebornBond && arcStage(c, "rebornbond") === 0,
    speaker: () => "A Soul Across Lifetimes",
    text: c => {
      const b = c.rebornBond;
      if (b && b.kind === "love") {
        return `A stranger brushes past you beneath the market eaves and the world goes utterly still. You have never seen this face — yet your chest splits with a tenderness too old for this life, and a name rises unbidden to your lips: "${b.name}." Across the turning of the wheel, the soul you loved most has found its way back into the mortal dust.`;
      }
      return `Across a crowded square, a stranger's gaze locks onto yours — and both of you freeze, hands dropping to hilts before thought can catch up. You have never met, yet an older name burns behind your teeth: "${b ? b.name : "an old foe"}." A soul you warred with in a forgotten lifetime walks the world once more.`;
    },
    choices: [
      {
        label: c => c.rebornBond && c.rebornBond.kind === "love"
          ? `Call out "${c.rebornBond.name}" and trust the ache`
          : "Step forward and answer the old enmity",
        result: (c, rng, A) => {
          const bond = c.rebornBond; c.rebornBond = null; arcSet(c, "rebornbond", 99);
          if (bond && bond.kind === "love") {
            const n = A.meet("companion", { affinity: 48, sex: bond.sex || undefined });
            A.happy(12); A.note(`Met ${n.name}, the reborn soul of ${bond.name} from a past life.`);
            return [
              `You cross the lane on unsteady feet and speak the name — "${bond.name}."`,
              `They halt, eyes widening with a grief and recognition neither of you can explain. "My name is ${n.name}," they whisper, "and yet... why do I feel as though I have waited a hundred years for you to say that?" A bond two lifetimes deep rekindles in an afternoon. (Find ${n.name} in the People tab.)`,
            ];
          }
          const nem = A.makeNemesis(`a blood-debt carried across the wheel of rebirth from ${bond ? bond.name : "a former life"}`);
          A.happy(-2);
          return [
            `You step into their path and let the old name fall between you. Their lip curls before they know why. "I am ${nem ? nem.name : "no ghost of yours"}," they hiss, "yet looking at you makes my blood boil."`,
            `The grudge of a forgotten lifetime picks up where it left off. (Find ${nem ? nem.name : "your nemesis"} in the People tab or Pursuits → Adventure.)`,
          ];
        },
      },
      {
        label: c => c.rebornBond && c.rebornBond.kind === "love"
          ? "Swallow the name and let them pass"
          : "Unclench your fist and let the old hatred die",
        result: (c, rng, A) => {
          const bond = c.rebornBond; const love = bond && bond.kind === "love";
          c.rebornBond = null; arcSet(c, "rebornbond", 99);
          c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 5); cap(c, "soul", 2);
          if (love) {
            A.happy(-3);
            return [`You lock "${bond.name}" behind your teeth and let the stranger vanish into the crowd. Some loves belong to the life that held them; carrying them across the wheel is a weight no soul should bear twice. You walk on — lighter, and lonelier both.`];
          }
          A.karma(6);
          return [`You loose your grip on the hilt and let the nameless fury ebb. Whoever ${bond ? bond.name : "they"} were belongs to ashes long scattered. You incline your head once and walk away, a lifetime's grudge finally laid down.`];
        },
      },
    ],
  },

  // — The Demon-Path Corruption (入魔) — armed by the lure of power (founding a
  //   sect, a tournament crown); a slow fall toward devilhood, or a hard turn back.
  {
    id: "demonpath_start", arc: true, weight: 40, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "demonpath") === 0 && E.arcArmed(c, "demonpath"),
    speaker: () => "The Whisper of the Shortcut",
    text: () => "The thought has been with you for months now, and tonight it has a voice. A forbidden manual all but falls into your hands — blood-script that promises in a decade what the orthodox road grudges over centuries. The price is written plainly, and plainly you have stopped caring. Or have you?",
    choices: [
      { label: "Open the manual. Embrace the demonic path", result: (c, rng, A) => { E.disarmArc(c, "demonpath"); arcSet(c, "demonpath", 1, { path: "fallen" }); A.karma(-15); A.qi(0.8); if (!c.techniques.includes("blood_refine")) c.techniques.push("blood_refine"); A.note("Began walking the demonic path."); return ["You break the seal and read by your own qi-light until dawn. Cold power answers, swift and sweet and hungry, and the first forbidden art carves itself into your meridians. The road bends downward now — and downward is so much faster."]; } },
      { label: "Burn it, and purge the temptation from your heart", result: (c, rng, A) => { E.disarmArc(c, "demonpath"); arcSet(c, "demonpath", 99); A.karma(8); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); cap(c, "soul", 2); return ["You hold the manual over a flame and watch the blood-script writhe and blacken. The hunger in you howls — and then, slowly, quiets. You will walk the long road, the hard road, the only road that was ever truly yours."]; } },
    ],
  },
  {
    id: "demonpath_deepen", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "demonpath") === 1 && arcYears(c, "demonpath") >= 2,
    text: () => "The blood-art has grown in you, and now it makes its first true demand: it is hungry, and only the qi and blood of others will feed it. A caravan of mortal cultivators camps in the valley below, unguarded. The hunger coils, and waits to see what you are.",
    choices: [
      { label: "Feed the hunger — take what it craves", result: (c, rng, A) => { arcSet(c, "demonpath", 2, { path: "deep" }); A.karma(-25); A.qi(1.1); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 6); c.reputation = Math.max(-200, c.reputation - 6); A.note("Fed the demonic hunger on the innocent."); return ["You descend on the camp like a red wind, and rise from it gorged, your cultivation surging on stolen life. It is monstrous. It is intoxicating. Something in you that used to flinch has stopped flinching."]; } },
      { label: "Master the hunger — feed it only your own discipline", result: (c, rng, A) => { arcSet(c, "demonpath", 2, { path: "controlled" }); A.qi(0.4); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 4); cap(c, "soul", 2); return ["You turn from the valley and wrestle the hunger down, feeding it only on your own will and pain. It is slower this way, and it hurts in ways orthodox cultivation never did — but the people in the valley below wake to an ordinary dawn, and never know how close it came."]; } },
    ],
  },
  {
    id: "demonpath_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "demonpath") === 2 && arcYears(c, "demonpath") >= 2,
    speaker: () => "The Devil in the Mirror",
    text: () => "The demonic art reaches its threshold, and demands you choose what you have become. The power is vast now — vaster than any orthodox peer your age — and it asks only that you let go of the last thing holding you back: the self you were before.",
    choices: [
      { label: "Seize it all — become a Demon Sovereign", result: (c, rng, A) => {
        arcSet(c, "demonpath", 99); A.karma(-30); A.qi(1.4); c.reputation = Math.max(-200, c.reputation - 10);
        if (!c.techniques.includes("bloodcult_sea")) c.techniques.push("bloodcult_sea");
        cap(c, "comprehension", 3); A.note("Fell fully to the demonic path and rose a Demon Sovereign.");
        return ["You let the last of the old you burn away, and what stands when the smoke clears is something the righteous world will learn to fear. Devil-qi crowns you. You have become a Demon Sovereign — terrible, free, and utterly alone at the summit of a red mountain."]
          .concat(E.maybeAwardEpithet(c, rng, { base: 0.6 }));
      } },
      { label: "Turn back — reclaim your humanity at the last", result: (c, rng, A) => {
        const can = (c.daoHeart || 0) >= 30 || arcOf(c, "demonpath")?.path === "controlled";
        arcSet(c, "demonpath", 99);
        if (can || rng.random() < 0.35 + c.soul / 400) { A.karma(15); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 10); cap(c, "comprehension", 2); A.note("Walked the demonic path and walked back out of it again."); return ["At the very threshold you stop, and look at what you are about to lose, and refuse. The turning-back is agony — you starve the demonic art until the hunger gives way — but you emerge scarred, lessened, and unmistakably still yourself. Few who walk this road ever walk back."]; }
        A.heal(-24); if (A.wound) A.wound(0.4); c.daoHeart = Math.max(0, (c.daoHeart || 0) - 8); c.soul = Math.max(1, c.soul - 5); c.stage = Math.max(0, c.stage - 1); return ["You try to turn back — and find the door already locked behind you. The demonic art will not be un-learned, and your half-hearted renunciation only tears you in two. You are neither devil nor the person you were, and the wound of it festers."];
      } },
    ],
  },

  // — The Blood-Lineage Awakening (血脉觉醒) — armed by a first Foundation
  //   breakthrough in the strong of body; a path of ancestral flesh.
  {
    id: "bloodline_start", arc: true, weight: 40, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "bloodline") === 0 && E.arcArmed(c, "bloodline"),
    text: () => "Ever since your breakthrough, something has been moving in your marrow — a heat, a pressure, a memory that is not yours. An old physician who reads your pulse goes wide-eyed: somewhere far up your bloodline ran the blood of something mighty, and your foundation has woken it. Left alone it will sleep again. Pursued, it could remake your very flesh.",
    choices: [
      { label: "Delve into the sleeping blood", result: (c, rng, A) => { E.disarmArc(c, "bloodline"); arcSet(c, "bloodline", 1); cap(c, "constitution", 3); A.note("Began awakening an ancestral bloodline."); return ["You sink your awareness down into your own marrow, chasing the heat to its source. It is like grasping a sleeping tiger by the tail — but you feel it stir, and answer, and begin, slowly, to wake."]; } },
      { label: "Let the ancient blood lie still", result: (c, rng, A) => { E.disarmArc(c, "bloodline"); arcSet(c, "bloodline", 99); cap(c, "soul", 1); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3); return ["Whatever your ancestors were, you will be yourself, by your own road. You let the heat in your marrow bank down to embers and turn back to your cultivation."]; } },
    ],
  },
  {
    id: "bloodline_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "bloodline") === 1 && arcYears(c, "bloodline") >= 2,
    text: () => "The ancestral blood wakes fully, and with it comes the Blood-Trial: a season of agony as your flesh tears itself apart and reforges in an older, mightier mold. It cannot be rushed without risk — nor refused now without leaving you half-made.",
    choices: [
      { label: "Force the awakening through in one burning push", result: (c, rng, A) => {
        if (rng.random() < 0.35 + c.constitution / 250) { arcSet(c, "bloodline", 2, { path: "forced" }); c.temper = (c.temper || 0) + 60; cap(c, "constitution", 4); A.note("Forced the bloodline awakening."); return ["You drive the awakening through in a single screaming season, flesh and bone remaking in fire. You come out the far side monstrous and magnificent — and far stronger of body than you went in."]; }
        A.heal(-18); if (A.wound) A.wound(0.3); c.constitution = Math.max(1, c.constitution - 2); arcSet(c, "bloodline", 2, { path: "scarred" }); return ["You push too hard, too fast; the reforging cracks where it should have flowed, and you barely hold yourself together. The awakening continues — but it will not be the clean ascension it could have been."];
      } },
      { label: "Endure the reforging patiently, season by season", result: (c, rng, A) => { arcSet(c, "bloodline", 2, { path: "patient" }); c.temper = (c.temper || 0) + 30; cap(c, "constitution", 2); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3); return ["You let the blood reforge you at its own pace, breathing through the agony one day at a time. Slow, sure, and whole."]; } },
    ],
  },
  {
    id: "bloodline_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "bloodline") === 2 && arcYears(c, "bloodline") >= 2,
    text: () => "The Blood-Lineage Awakening reaches its crown. Your flesh stands on the threshold of an ancestral physique — what your bloodline was, at its mightiest, you are about to become.",
    choices: [
      { label: "Complete the awakening", result: (c, rng, A) => {
        const strong = c.constitution >= 80 || arcOf(c, "bloodline")?.path !== "scarred";
        arcSet(c, "bloodline", 99);
        if (strong) {
          cap(c, "constitution", 8);
          c.temper = (c.temper || 0) + 80;
          c.titles = c.titles || [];
          if (!c.titles.includes("Awakened Bloodline")) c.titles.push("Awakened Bloodline");
          if (c.physiqueKey === "ordinary") {
            const [, name, blurb] = D.PHYSIQUES.find(([key]) => key === "sturdy");
            c.physiqueKey = "sturdy";
            c.physiqueName = name;
            c.physiqueBlurb = blurb;
          }
          const art = c.backgroundKey === "demon" || c.karma < -30 ? "spiritbeast_primal"
            : ["hunter", "nomad", "corsair"].includes(c.backgroundKey) ? "five_beasts" : "vajra_body";
          if (!c.techniques.includes(art)) c.techniques.push(art);
          E.recomputeMaxHp(c); A.note("Fully awakened an ancestral physique.");
          return [`Your bones ring like tempered steel. An inherited memory rises with the sound, guiding your limbs through the forms of ${D.TECHNIQUES[art][0]}. You bear the title Awakened Bloodline.`]
            .concat(E.maybeAwardEpithet(c, rng, { base: 0.5 }));
        }
        cap(c, "constitution", 3); c.temper = (c.temper || 0) + 30; E.recomputeMaxHp(c);
        return ["The awakening completes, but imperfectly — your too-frail foundation could not hold the full inheritance, and much of the ancestral might slips away as it settles. You are stronger of body than you were, if less than you might have been."];
      } },
    ],
  },

  // — The Star-Crossed Love (情劫) — armed by marriage; the love-tribulation the
  //   jealous heavens send against a bond too deep.
  {
    id: "tragedy_start", arc: true, weight: 40, minRealm: 2, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tragedy") === 0 && E.arcArmed(c, "tragedy") && !!tragedySpouse(c),
    speaker: () => "An Ill Omen",
    text: c => { const s = tragedySpouse(c); return `A blind fortune-teller seizes your wrist in the street and will not let go. "Your bond with ${s ? s.name : "your beloved"} burns too bright," they hiss, milky eyes rolling. "The heavens are jealous of such a love, and what the heavens envy, they break. A love-tribulation is coming for one of you. Guard your heart — and theirs."`; },
    choices: [
      { label: "Vow to shield them with your life", result: (c, rng, A) => { const s = tragedySpouse(c); E.disarmArc(c, "tragedy"); arcSet(c, "tragedy", 1, { path: "devoted", spouse: s?.name }); if (s) s.affinity = clampN((s.affinity || 50) + 10, -100, 100); A.happy(3); return [`You go home and hold ${s ? s.name : "them"} a long time without explaining why. Whatever is coming, it will have to come through you first. (your bond deepens)`]; } },
      { label: "Pull away, to make them a smaller target", result: (c, rng, A) => { const s = tragedySpouse(c); E.disarmArc(c, "tragedy"); arcSet(c, "tragedy", 1, { path: "distant", spouse: s?.name }); if (s) s.affinity = clampN((s.affinity || 50) - 8, -100, 100); A.happy(-5); return [`You begin to put distance between you — cold words, long seclusions, a deliberate frost — praying that if the heavens cannot see your love, they cannot strike at it. It is its own kind of grief.`]; } },
    ],
  },
  {
    id: "tragedy_moot", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tragedy") === 1 && !tragedySpouse(c),
    auto: (c, rng, A) => { arcSet(c, "tragedy", 99); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 3); return "The love-tribulation you braced against never falls — for the bond the omen named has already broken. Some griefs do not wait for prophecy."; },
  },
  {
    id: "tragedy_crisis", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "tragedy") === 1 && arcYears(c, "tragedy") >= 2 && !!tragedySpouse(c),
    speaker: () => "The Tribulation Falls",
    text: c => { const s = tragedySpouse(c); return `Lightning lances from a cloudless sky into ${s ? s.name : "your beloved"}'s heart. The heavens have found the bond the fortune-teller warned you about. They are dying in your arms, and you have one desperate chance to defy heaven itself and pull them back.`; },
    choices: [
      { label: "Burn everything you are to save them", result: (c, rng, A) => {
        const s = tragedySpouse(c);
        const devoted = arcOf(c, "tragedy")?.path === "devoted";
        arcSet(c, "tragedy", 99);
        if (rng.random() < (devoted ? 0.7 : 0.5) + c.daoHeart / 400) {
          c.qi = 0; c.stage = Math.max(0, c.stage - 1); A.heal(-18); if (A.wound) A.wound(0.3); c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 8); A.happy(6);
          if (s) s.affinity = 100; A.note(`Defied the heavens and saved ${s ? s.name : "your beloved"}.`);
          return [`You pour your own life and cultivation into them without a heartbeat's hesitation — years of progress, burned to embers to buy back one mortal span. And it works. ${s ? s.name : "Your love"} draws breath. You have spent a fortune of power and would spend it again a thousand times. Some things are worth more than the dao.`];
        }
        if (s) { s.alive = false; s.affinity = Math.max(s.affinity || 50, 90); }
        c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 12); A.happy(-20); A.heal(-24); if (A.wound) A.wound(0.4);
        A.note(`${s ? s.name : "Your beloved"} died in the love-tribulation, despite everything.`);
        return [`You give everything — and it is not enough. ${s ? s.name : "Your love"} goes still in your arms beneath an indifferent sky, and something in you closes like a fist and does not open again. You will carry this the rest of your immortal life. They say the deepest dao hearts are forged in the deepest grief. You would trade every shard of it to have them back.`];
      } },
      { label: "Let them go, and survive to remember", result: (c, rng, A) => {
        const s = tragedySpouse(c);
        arcSet(c, "tragedy", 99);
        if (s) { s.alive = false; s.affinity = Math.max(s.affinity || 50, 85); }
        c.daoHeart = Math.min(E.DAO_HEART_MAX, (c.daoHeart || 0) + 6); A.happy(-16); cap(c, "soul", 3);
        A.note(`Lost ${s ? s.name : "a beloved"} to a love-tribulation.`);
        return [`You cannot burn your whole future on a battle you might lose — and you both know it. ${s ? s.name : "Your love"} presses your hand one last time, and smiles, and forgives you for the choice before you have even finished making it. Then they are gone. You walk on, intact and hollow, the dao a colder thing than it was.`];
      } },
    ],
  },

  // — The Grandmaster's Cauldron (丹道传承) — armed by refining a Flawless pill;
  //   a years-long pursuit of a lost pill-sage's legendary formula.
  {
    id: "alchemy_start", arc: true, weight: 40, minRealm: 2, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "alchemy") === 0 && E.arcArmed(c, "alchemy"),
    speaker: () => "A Pill-Sage's Echo",
    text: () => "Your flawless pill draws something to you: a jade slip, ancient and warm, that you do not remember picking up. When you press your soul to it, a dead grandmaster's voice unfolds — the half of a legendary formula, and a challenge. \"Finish what I could not, little cauldron, and my whole art is yours. Fail, and it dies with you as it died with me.\"",
    choices: [
      { label: "Take up the grandmaster's unfinished work", result: (c, rng, A) => { E.disarmArc(c, "alchemy"); arcSet(c, "alchemy", 1); c.alchemySkill = (c.alchemySkill || 0) + 5; A.note("Took up a dead pill-sage's legendary formula."); return ["You commit the fragment to memory and your furnace will not be cold again for years. The grandmaster's half-formula is a door; you mean to find what lies beyond it."]; } },
      { label: "Set it aside — your road runs elsewhere", result: (c, rng, A) => { E.disarmArc(c, "alchemy"); arcSet(c, "alchemy", 99); c.alchemySkill = (c.alchemySkill || 0) + 2; cap(c, "comprehension", 1); return ["A legendary pill is a lifetime's obsession, and your lifetime is spoken for. You study the slip for what it can teach in an evening, and lay it gently down."]; } },
    ],
  },
  {
    id: "alchemy_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "alchemy") === 1 && arcYears(c, "alchemy") >= 2,
    text: () => "The grandmaster's formula calls for ingredients that do not grow in safe places: a flame-heart lotus from the lip of a living volcano, marrow-dew that condenses only in a haunted gorge. You cannot refine what you cannot gather.",
    choices: [
      { label: "Brave the deadly herb-fields yourself", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.alchemySkill || 0) / 150 + c.luck / 300) { arcSet(c, "alchemy", 2, { path: "gathered" }); A.herbs(rng.randint(20, 40)); cap(c, "comprehension", 2); A.note("Gathered legendary alchemical ingredients."); return ["You walk into places that kill lesser cultivators and walk out with your arms full of impossible herbs. The grand refinement is within reach now."]; }
        A.heal(-12); if (A.wound) A.wound(0.2); A.herbs(rng.randint(6, 14)); arcSet(c, "alchemy", 2, { path: "scraped" }); return ["You get most of what you came for, but the volcano and the gorge each take their toll in blood and singed flesh. You have enough — barely."];
      } },
      { label: "Pay a king's ransom to have them brought to you", cond: c => c.spiritStones >= 200, result: (c, rng, A) => { A.stones(-200); arcSet(c, "alchemy", 2, { path: "bought" }); return ["You pay two hundred stones to the realm's boldest gatherers. Months later the crates arrive, sealed in frost and talisman-paper. Expensive — but you still have all your fingers."]; } },
    ],
  },
  {
    id: "alchemy_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "alchemy") === 2 && arcYears(c, "alchemy") >= 2,
    text: () => "The hour comes for the grand refinement. The grandmaster's whole art lives or dies in your furnace tonight — a pill out of legend, or a crater where your cauldron used to be.",
    choices: [
      { label: "Light the furnace and finish the legend", result: (c, rng, A) => {
        const path = arcOf(c, "alchemy")?.path;
        const preparation = path === "gathered" ? 0.12 : path === "scraped" ? -0.08 : 0;
        arcSet(c, "alchemy", 99);
        if (rng.random() < 0.4 + (c.alchemySkill || 0) / 120 + c.comprehension / 400 + preparation) {
          c.alchemySkill = (c.alchemySkill || 0) + 12; c.pills += rng.randint(3, 6); c.breakthroughPills = (c.breakthroughPills || 0) + 2; c.healingPills = (c.healingPills || 0) + 4;
          c.longevityBonus = (c.longevityBonus || 0) + 60; E.recomputeMaxAge(c); cap(c, "comprehension", 2); A.note("Completed a legendary pill-sage's formula.");
          return ["For three days and nights you do not sleep, and on the third dawn the furnace sings open on a clutch of pills that glow like small moons. You have finished it — the grandmaster's legend, made real in your hands. Your name will be spoken in pill-halls for a hundred years."]
            .concat(E.maybeAwardEpithet(c, rng, { base: 0.55 }));
        }
        const salv = Math.floor((c.herbs || 0) * 0.2); c.herbs = Math.max(0, (c.herbs || 0) - salv); c.alchemySkill = (c.alchemySkill || 0) + 4; A.heal(-9); if (A.wound) A.wound(0.15); c.pills += rng.randint(1, 3);
        return ["The refinement fights you to the last and slips through your fingers at the threshold — the furnace flares, the legendary pill collapses into ordinary medicine, and you are left singed and humbled. Not a failure, quite. But not the legend, either. You learned much in the losing."];
      } },
    ],
  },

  /* ===================== the long late game (Realms 6-10) ================== *
   * Spirit Severing through Immortal Ascension: centuries pass in a breath, the
   * mortal world grows strange and small, and the heavens themselves begin to
   * take an interest. All health changes stay on the 0-100 scale via A.heal(). */
  {
    id: "emperor_tribute", weight: 5, minRealm: 6, awakened: true, cooldown: 40,
    speaker: () => "An Imperial Herald",
    text: c => `A procession a mile long winds up your mountain: banners, elephants, a hundred kneeling ministers. The Son of Heaven himself — a frightened old man in dragon-silk — kowtows at your gate. "Immortal ${c.name.split(" ")[0]}, the dynasty my ancestors founded is rotting from within. Be its guardian, and the empire's tribute is yours for as long as our line endures."`,
    choices: [
      { label: "Become the dynasty's hidden guardian", result: (c, rng, A) => { const g = rng.randint(200, 500) * (c.realm - 4); A.stones(g); c.reputation += 6; A.karma(4); A.note("Swore to guard a mortal dynasty."); return [`You accept the jade seal of guardianship. Mortal treasuries pour ${g} spirit stones into your coffers — and somewhere in a palace, a dying dynasty sleeps soundly for the first time in a generation. You will outlive this emperor, and his grandson, and theirs.`]; } },
      { label: "Demand the imperial dragon-vein instead", result: (c, rng, A) => { A.qi(rng.uniform(0.6, 1.1)); A.karma(-10); c.reputation += 2; return ["You ask not for gold but for the dragon-vein that sleeps beneath the capital — the qi-root of the empire itself. The emperor's face turns ashen, but he cannot refuse. You drain it over a single winter. Within a decade, the dynasty falls. History will not remember why."]; } },
      { label: "Refuse — the mortal world must stand on its own feet", result: (c, rng, A) => { cap(c, "soul", 2); dh(c, 3); return ["\"Dynasties are mayflies,\" you tell him gently. \"I will not pin one to the board.\" The emperor weeps, and descends. You watch his procession dwindle to a thread of colour, and feel the old, cold distance of the high realms settle a little deeper."]; } },
    ],
  },
  {
    id: "childhood_village", weight: 5, minRealm: 6, minAge: 120, awakened: true, once: true,
    text: c => `On a whim you fly east to the place you were born, ${c.age} years ago. The village is a market-town now; the river has moved; the well where you drew water as a child is a shrine to "the Immortal who once lived here", and the statue looks nothing like you.`,
    choices: [
      { label: "Walk unseen among your descendants' descendants", result: (c, rng, A) => { A.happy(6); cap(c, "soul", 2); dh(c, 2); return ["You walk the streets as a nameless traveller. A child with your grandmother's chin sells you a sweet bun. An old man tells you, with total confidence, a story about yourself that never happened. You laugh until you have to sit down on the shrine steps — your own shrine steps."]; } },
      { label: "Bless the town's spirit-veins before you go", cond: c => (c.spiritStones || 0) >= 100, result: (c, rng, A) => { A.karma(12); c.reputation += 4; A.stones(-100); return ["In the dead of night you sink a hundred spirit stones into the earth and wake the sleeping vein beneath the old well. For three hundred years, this town's children will be born with a little more talent than they should. None of them will ever know why."]; } },
      { label: "Seek the graves of the ones you knew", result: (c, rng, A) => { A.happy(-6); dh(c, 5); cap(c, "soul", 3); cap(c, "comprehension", 2); return ["The old cemetery is a rice-field now. You find a single broken headstone in a drainage ditch with half a name you think you recognise. You sit with it until the moon sets. This, you understand at last, is what the Dao asks of those who walk it: to be the one who remembers."]; } },
    ],
  },
  {
    id: "void_rift_bygone", weight: 4, minRealm: 7, awakened: true, cooldown: 30,
    text: () => "The sky over the wastes tears like old silk. Through the void-rift leaks light from a bygone era: you see a world of a hundred moons, cultivators riding comets, a war of gods ten epochs gone — playing out silently, as though behind glass.",
    choices: [
      { label: "Step through into the echo", result: (c, rng, A) => {
        if (rng.random() < 0.45 + c.soul / 400) { const t = A.learnTech(); A.qi(rng.uniform(0.6, 1.2)); return ["You walk among ghosts of a dead epoch and pluck a technique from a dying god's lips before the echo collapses.", t ? `You return with ${t}.` : "You return with an insight no one living could teach."].concat(A.giveArtifact("Heaven")); }
        A.heal(-16); if (A.wound) A.wound(0.25); cap(c, "soul", 2); return ["The bygone era rejects you like a body rejecting a splinter. You are hurled back into the present, bleeding from the ears, with nothing but the memory of a hundred moons."];
      } },
      { label: "Seal the rift before it swallows the land", result: (c, rng, A) => { A.karma(10); c.reputation += 6; A.heal(-6); return ["You stitch the void shut with your own spatial law, one tear at a time. A lost epoch shrinks to a pinprick and vanishes. Somewhere below, ten thousand mortals never learn how close their valley came to being unwritten."]; } },
      { label: "Study it from the edge for a season", result: (c, rng, A) => { cap(c, "comprehension", 4); A.qi(0.3); return ["You sit at the lip of the rift for a season, watching the laws of a dead world unspool. Their Dao was not your Dao — but the difference teaches you the shape of your own."]; } },
    ],
  },
  {
    id: "dao_domain_clash", weight: 4, minRealm: 7, awakened: true, cooldown: 25,
    speaker: () => "The Old Monster of Blackwater",
    text: () => "An ancient cultivator who has not left his lake in four thousand years rises from it, robes dripping, and unfolds his Dao Domain across a hundred li. Within it, water burns and stone weeps. \"Little one,\" he rumbles. \"You walk my shore with your Dao unsheathed. Show me it is worth the insolence.\"",
    choices: [
      { label: "Unfold your own Dao Domain against his", result: (c, rng, A) => {
        const res = A.fight(["the Old Monster of Blackwater", A.power() * rng.uniform(1.0, 1.35), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { cap(c, "comprehension", 3); dh(c, 3); c.reputation += 8; res.push("Two worlds grind against each other until the lake boils dry. When the mist clears, the old monster is laughing — and bowing. \"Four thousand years,\" he says, \"and finally someone interesting.\""); }
        else if (c.alive) { res.push("You tear free of his domain battered and gasping; the old monster watches you go without giving chase."); }
        return ["Your domain blossoms from your dantian, and his laws meet yours like two tides."].concat(res);
      } },
      { label: "Endure inside his domain without resisting", result: (c, rng, A) => {
        if (rng.random() < 0.4 + c.soul / 300 + (c.daoHeart || 0) / 300) { cap(c, "soul", 4); dh(c, 5); A.qi(0.5); return ["You let his Dao wash over you and do not break. Hours pass. Days. At last the old monster folds his domain away, and looks at you with something like envy. \"Water does not fight the stone,\" he murmurs. \"It outlasts it. Go.\""]; }
        A.heal(-14); if (A.wound) A.wound(0.2); cap(c, "soul", 2); return ["His laws grind you down like a millstone grinding rice. You stagger out of his domain three days later, half your meridians bruised black — but wiser about the weight of four thousand years."];
      } },
      { label: "Bow and offer him the courtesy of the elder", result: (c, rng, A) => { cap(c, "comprehension", 2); A.happy(3); return ["You fold your Dao away and bow as a junior to a senior. The monster blinks, then roars with laughter and invites you to tea at the bottom of his lake. You spend a strange, pleasant month there, listening to stories of the realm before it had a name."]; } },
    ],
  },
  {
    id: "grand_dao_debate", weight: 4, minRealm: 8, awakened: true, cooldown: 50,
    text: () => "Once in ten thousand years, the Grand Dao Debate of the Nine Realms convenes on a lotus-throne island that floats between the stars. Every Dao Seeker and Mahayana sage alive is summoned; the debate lasts a century, and its winner's Dao is carved into the sky itself.",
    choices: [
      { label: "Ascend the lotus-throne and expound your Dao", result: (c, rng, A) => {
        if (rng.random() < 0.3 + c.comprehension / 320 + (c.daoHeart || 0) / 400) { cap(c, "comprehension", 6); A.qi(1.2); c.reputation += 20; dh(c, 6); A.note("Prevailed at the Grand Dao Debate of the Nine Realms."); return ["For eleven years you speak, and the sages fall silent one by one. When you finish, the stars above the island rearrange themselves into the shape of your Dao. It will hang there for an age."].concat(E.maybeAwardEpithet(c, rng, { base: 0.6 })); }
        cap(c, "comprehension", 3); c.reputation += 6; A.happy(-4); return ["You argue for three years and are at last undone by a blind sage who answers your finest point with a single question. You do not win. But the question follows you home, and you will be grateful for it for a thousand years."];
      } },
      { label: "Challenge the reigning sage directly", result: (c, rng, A) => {
        if (rng.random() < 0.25 + c.comprehension / 300) { cap(c, "comprehension", 5); c.reputation += 14; A.happy(6); return ["You stand and contradict the Sage of Nine Thousand Autumns before the whole assembly. The silence lasts a decade. Then the old sage smiles, steps down, and offers you his seat."]; }
        c.reputation -= 4; A.happy(-6); cap(c, "soul", 2); return ["You challenge the reigning sage and are taken apart, gently and completely, in under an hour. The assembly does not laugh — which is somehow worse. You return home humbled to the marrow."];
      } },
      { label: "Listen for a century and speak not at all", result: (c, rng, A) => { cap(c, "comprehension", 4); cap(c, "soul", 3); A.qi(0.6); return ["You sit at the very back of the lotus-island for a hundred years and say nothing. Every argument passes through you like wind through a bamboo grove. When you leave, nobody remembers you were there — and you understand more than the winner."]; } },
    ],
  },
  {
    id: "inheritance_stele", weight: 4, minRealm: 7, awakened: true, once: true,
    text: () => "Your Dao has grown too vast to die with you. On a mountain at the realm's edge you raise a stele of star-iron, a hundred feet high, and take up a carving-sword. Whatever you write will outlast your name.",
    choices: [
      { label: "Carve your true Dao, holding nothing back", result: (c, rng, A) => { cap(c, "comprehension", 3); dh(c, 4); c.reputation += 10; A.karma(6); c.legacy = (c.legacy || 0) + 1; A.note("Carved an inheritance stele of your true Dao."); return ["For forty days you pour your understanding into the iron. When you set down the sword, the stele hums. A thousand years from now, some ragged youth will kneel before it and weep — and your Dao will walk again."]; } },
      { label: "Carve a trial — only the worthy may read it", result: (c, rng, A) => { cap(c, "soul", 3); c.reputation += 6; A.note("Raised a trial-stele that guards your inheritance."); return ["You lace the stele with killing intent and illusions. Only one with a steady heart and a clean blade will pass to the inheritance beneath. Many will die trying. That, too, is a kind of teaching."]; } },
      { label: "Carve a warning of the dangers of your path", result: (c, rng, A) => { A.karma(10); cap(c, "comprehension", 2); A.happy(4); return ["You carve not your triumphs but your mistakes: every wrong turn, every bottleneck, every friend you lost along the road. It is the most honest thing you have ever made."]; } },
    ],
  },
  {
    id: "mahayana_rejection", weight: 5, minRealm: 9, awakened: true, cooldown: 30,
    text: () => "The world itself has begun to push you away. Rivers bend from your footsteps; mortals faint in your presence; the very laws of the lower realm groan under the weight of your Dao. Heaven's will whispers that you no longer belong here.",
    choices: [
      { label: "Suppress your cultivation and cling to the world", result: (c, rng, A) => { A.heal(-10); A.happy(4); A.karma(4); cap(c, "soul", 2); return ["You compress your Dao into a pinpoint and hold it there, year after year, like holding your breath underwater. It hurts. It is worth it. You buy yourself a little more time among the ones you love."]; } },
      { label: "Let the world push — and lean toward the heavens", result: (c, rng, A) => { A.qi(rng.uniform(1.0, 1.8)); A.happy(-6); dh(c, 2); return ["You stop resisting. Your feet leave the earth and do not come back down. The lower realm releases you like a hand opening, and your cultivation surges toward the gate above."]; } },
      { label: "Become the world's anchor — bind your Dao to its laws", result: (c, rng, A) => { A.karma(14); c.reputation += 10; cap(c, "comprehension", 3); c.longevityBonus = (c.longevityBonus || 0) + 200; E.recomputeMaxAge(c); return ["Instead of being pushed out, you push in — weaving your Dao into the realm's foundations like iron rebar through stone. The world stops rejecting you and starts leaning on you. You will be harder to kill now. You will also be harder to leave."]; } },
    ],
  },
  {
    id: "prodigy_mirror", weight: 5, minRealm: 6, awakened: true, cooldown: 30,
    text: c => `A ragged youth fights off three bandits on a mountain road with a crude, self-taught sword-form — and you stop dead. The stance. The stubborn set of the jaw. The way they favour the left foot. It is you, ${Math.max(100, c.age - 15)} years ago, almost to the breath.`,
    choices: [
      { label: "Take them as your disciple", cond: c => livingDisciples(c).length < 3, result: (c, rng, A) => {
        const n = A.meet("disciple", { affinity: 60, realm: Math.max(0, Math.min(2, c.realm - 5)) });
        if (n) { n.kin = "Disciple"; n.learned = n.learned || []; n.mirror = true; }
        A.happy(8); A.note(`Took ${nm(n, "a prodigy")}, a mirror of your youth, as a disciple.`);
        return [`${nm(n, "The youth")} stares at you with your own eyes and drops to their knees without being asked. You will raise them better than the world raised you — or at least, you will try. (A disciple gained.)`];
      } },
      { label: "Give them one pointer and vanish", result: (c, rng, A) => { A.karma(6); cap(c, "comprehension", 2); A.happy(4); return ["You correct the youth's footwork with a single flick of qi and are gone before they can turn around. A hundred years from now, they will tell their own disciples about the immortal who appeared on the road. They will get the details wrong. You hope they do."]; } },
      { label: "Test them harshly, as the world once tested you", result: (c, rng, A) => { cap(c, "soul", 2); dh(c, 2); A.karma(-2); return ["You let them fight a beast you could have killed with a glance, and do not step in until they are on their last breath. They live. They are stronger. They will never forgive you, and they will never forget the lesson. Neither did you."]; } },
    ],
  },
  {
    id: "pocket_star", weight: 4, minRealm: 8, awakened: true, once: true,
    text: () => "Drifting in the void beyond the sky, you find a dying star no larger than a mountain — a pocket-star, cast off from some vanished heaven. It still burns. With your Dao you could cup it in your hands.",
    choices: [
      { label: "Refine it into a weapon of heaven", result: (c, rng, A) => { A.heal(-12); A.note("Refined a pocket-star into a weapon."); return ["For nine years you hammer a star with your bare will. Your skin blisters; your soul blisters worse. What comes out of the forge is a blade that weighs as much as a mountain and burns like noon."].concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Immortal", { slot: "weapon", element: "Fire" }))); } },
      { label: "Swallow its heart into your dantian", result: (c, rng, A) => { A.qi(rng.uniform(1.2, 2.0)); cap(c, "constitution", 4); A.heal(-8); A.karma(-2); return ["You crack the star open and drink its core. It burns all the way down. When the fire settles, your dantian glows with a small, permanent sun."]; } },
      { label: "Set it in the sky above your homeland", result: (c, rng, A) => { A.karma(16); c.reputation += 12; A.happy(8); return ["You carry the little star home and hang it in the sky above the lands where you were born. Mortals call it the Wanderer's Lamp. Harvests are better under it. Children wish on it. You did not need anything else from it."]; } },
    ],
  },
  {
    id: "void_wanderer", weight: 4, minRealm: 7, awakened: true, cooldown: 35,
    speaker: () => "A Void-Wanderer",
    text: () => "A figure drifts out of the void, wrapped in rags of starlight, half-transparent with age. \"My world died,\" it says simply. \"Ten thousand years I have drifted. You are the first living Dao I have met. Will you let me rest?\"",
    choices: [
      { label: "Grant it a place to rest in your abode", cond: c => (c.abode || 0) >= 1, result: (c, rng, A) => { A.karma(10); cap(c, "comprehension", 3); A.herbs(rng.randint(10, 25)); return ["You give the wanderer a quiet room. It sleeps for seven years. When it wakes, it tells you everything its world knew — then fades like morning frost, at peace. Strange herbs from a dead world sprout where it lay."]; } },
      { label: "Ask for its world's lost techniques", result: (c, rng, A) => { const t = A.learnTech(); cap(c, "comprehension", 2); return [t ? `The wanderer teaches you ${t}, an art that has not been practised in ten thousand years. It weeps to hear it spoken aloud again.` : "The wanderer recites the cultivation canon of a dead world. Much of it is beyond you — but not all."]; } },
      { label: "End its long suffering mercifully", result: (c, rng, A) => { dh(c, 4); A.happy(-3); cap(c, "soul", 2); return ["It asks you to, at the last. You do it gently. A world's final witness goes out like a candle, and you carry its memory now — whether you wanted to or not."]; } },
    ],
  },
  {
    id: "sect_ancestor_portrait", weight: 4, minRealm: 6, minAge: 150, awakened: true, once: true,
    cond: c => !!(c.sectKey || c.ownSect),
    text: c => `You return to the ${sectName(c)} after a long seclusion and find your own portrait hanging in the Ancestral Hall, between two founders long dead. A young disciple, sweeping, glances at you and back at the portrait without recognition. "That's the Old Ancestor," they explain helpfully. "Probably dead by now."`,
    choices: [
      { label: "Laugh and let them believe it", result: (c, rng, A) => { A.happy(10); cap(c, "soul", 1); return ["You thank the disciple gravely and walk out. You laugh all the way down the mountain. Somewhere in the long climb, you have become a legend — which is, it turns out, a good deal like being a ghost."]; } },
      { label: "Reveal yourself and test the young generation", result: (c, rng, A) => { sectMerit(c, 10); c.reputation += 4; A.qi(0.2); return ["You let a fraction of your aura slip. The disciple drops their broom; the bell of the Ancestral Hall rings by itself; every elder in the sect comes running. You spend a season correcting three generations of corrupted forms."]; } },
      { label: "Quietly take the portrait down", result: (c, rng, A) => { dh(c, 3); A.karma(2); return ["You take it down and leave a single line in its place: 'The living do not belong among the dead.' The elders will argue about it for a century."]; } },
    ],
  },
  {
    id: "heaven_will_whisper", weight: 3, minRealm: 8, awakened: true, cooldown: 40,
    text: () => "In deep meditation you brush against something vast and indifferent: the Will of Heaven itself, the great law-engine that turns the stars and sends the tribulations. For a moment, it notices you back.",
    choices: [
      { label: "Merge with it, if only for a breath", result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.daoHeart || 0) / 250) { A.qi(rng.uniform(1.0, 1.6)); cap(c, "comprehension", 5); return ["For one breath you ARE the heavens — every raindrop, every falling star, every tribulation cloud. Then you are yourself again, trembling, and the laws of the world are a little clearer than before."]; }
        A.heal(-18); if (A.wound) A.wound(0.25); dh(c, -4); return ["You reach for heaven and heaven reaches back — and nearly erases you. You claw your way back to your own name with hands that are no longer quite yours."];
      } },
      { label: "Keep your self — refuse the vastness", result: (c, rng, A) => { dh(c, 6); cap(c, "soul", 3); return ["You draw a line around yourself and hold it. Heaven's attention slides away, unoffended, as the sea is unoffended by a rock. You are still small. You are still you."]; } },
    ],
  },
  {
    id: "karma_ledger", weight: 4, minRealm: 7, awakened: true, cooldown: 40,
    text: c => (c.karma || 0) < -30
      ? "In the void between breaths, every life you have taken comes to sit with you. They do not accuse. They simply look — thousands of them, in rows that stretch to the horizon of your sea of consciousness."
      : "In the void between breaths, every life you have saved comes to sit with you. Some you remember; most you do not. They fill your sea of consciousness like lanterns on a winter river.",
    choices: [
      { label: "Meet every gaze, one by one", result: (c, rng, A) => {
        if ((c.karma || 0) < -30) { dh(c, 6); A.karma(8); A.happy(-8); cap(c, "soul", 3); return ["It takes you twenty years to meet them all. When the last one rises and goes, you are changed — not cleansed, never that, but honest. Your Dao Heart rings with a terrible clarity."]; }
        dh(c, 4); A.happy(8); A.karma(4); return ["You thank them, one by one. It takes a long time. It is the best time you have ever spent."];
      } },
      { label: "Turn away from the ledger", result: (c, rng, A) => { A.qi(0.3); dh(c, -3); return ["You close your inner eye. The rows wait patiently. They will still be there, at your tribulation."]; } },
    ],
  },
  {
    id: "dragon_vein_arbiter", weight: 4, minRealm: 6, awakened: true, cooldown: 30,
    text: () => "Two Spirit Severing patriarchs, each the ancestor of a great clan, have been fighting over a dragon-vein for sixty years. Their war has already drowned four mortal provinces. Both send envoys to beg your arbitration.",
    choices: [
      { label: "Split the vein fairly between them", result: (c, rng, A) => { if (rng.random() < 0.55 + c.charm / 300) { A.karma(10); c.reputation += 8; A.stones(rng.randint(150, 300)); return ["You divide the vein with a single stroke of your sword, precisely along the line where it forks. Both patriarchs, grumbling, accept. The provinces begin to drain. Grateful clans send gifts for a century."]; } c.reputation += 2; A.happy(-4); return ["You divide it fairly. Both patriarchs are insulted equally. The war resumes, smaller — but it resumes."]; } },
      { label: "Seize the vein for yourself", result: (c, rng, A) => { A.qi(rng.uniform(0.6, 1.0)); A.karma(-12); c.reputation -= 4; const n = A.makeNemesis ? A.makeNemesis("the dragon-vein you stole from their ancestors") : null; return [`You end the war by taking the prize. Neither clan can stand against you. ${n ? `${n.name}, heir to one patriarch, swears a blood-oath against your name.` : "Somewhere, an heir swears a blood-oath against your name."}`]; } },
      { label: "Seal the vein so no one may have it", result: (c, rng, A) => { A.karma(6); dh(c, 3); return ["You seal the vein under a thousand-year ward. No one wins. The war ends because there is nothing left to fight over. Some lessons have no gentler form."]; } },
    ],
  },
  {
    id: "immortal_corpse", weight: 3, minRealm: 9, awakened: true, once: true,
    text: () => "In the deepest void you come upon a corpse the size of a continent: a True Immortal of the Upper Realm, fallen in some war no history records. Its Dao still glimmers faintly in its eyes, like coals in a hearth gone cold.",
    choices: [
      { label: "Refine its remnant Dao into your own", result: (c, rng, A) => { A.qi(rng.uniform(1.5, 2.5)); A.karma(-8); A.heal(-10); return ["You drink the dead god's Dao like wine. Your realm surges; your thoughts briefly fill with someone else's memories of a palace made of light. You are not certain all of them have left."]; } },
      { label: "Bury it among the stars with full rites", result: (c, rng, A) => { A.karma(16); dh(c, 6); cap(c, "soul", 3); return ["It takes a century to perform the rites properly. When you finish, the corpse dissolves into a nebula — and something in its glimmering eyes, before the end, looks at you with gratitude."]; } },
      { label: "Read its final memory", result: (c, rng, A) => { cap(c, "comprehension", 6); A.heal(-8); A.note("Read the final memory of a fallen True Immortal."); return ["You see what killed it: not a sword, not a tribulation, but another Immortal — smiling. The Upper Realm, you understand now, is not paradise. It is simply a higher battlefield."]; } },
    ],
  },
  {
    id: "last_mortal_spring", weight: 4, minRealm: 9, awakened: true, cooldown: 30,
    text: () => "You realise, one spring morning, that you can no longer taste food. You have not needed to eat for nine hundred years; somewhere along the way, the tongue forgot. A mortal teahouse sits below your peak, its steam smelling of plum and woodsmoke.",
    choices: [
      { label: "Descend and sit among the mortals for a day", result: (c, rng, A) => { A.happy(12); cap(c, "soul", 2); dh(c, 3); return ["You take a seat by the window and order the cheapest tea. You cannot taste it. You drink it anyway, slowly, listening to farmers argue about the rain. It is the most human you have felt in a thousand years, and you will remember it at your ascension."]; } },
      { label: "Accept it — the old self must fall away", result: (c, rng, A) => { A.qi(0.6); A.happy(-4); cap(c, "comprehension", 2); return ["You let the loss go without mourning it. A sage does not need plum tea. You remind yourself of this several times that night."]; } },
    ],
  },
  {
    id: "star_river_fishing", weight: 4, minRealm: 8, awakened: true, cooldown: 40,
    speaker: () => "An Old Fisherman of the Star River",
    text: () => "On the bank of the Star River, where galaxies drift like fallen leaves, an old man in a straw hat is fishing with a straight hook and no bait. \"Sit,\" he says. \"The fish here bite only for the patient. I have been waiting eleven thousand years.\"",
    choices: [
      { label: "Sit and fish beside him", result: (c, rng, A) => { if (rng.random() < 0.4 + c.soul / 300) { A.qi(1.0); cap(c, "soul", 4); return ["You fish together for a century. On the hundredth year, the old man's straight hook draws up a fish made of light — and he hands it to you. \"For keeping an old man company.\" You swallow it, and the patience of eleven thousand years settles into your bones."]; } cap(c, "soul", 3); A.happy(5); return ["You fish for a century and catch nothing. Neither does he. It is, you both agree, an excellent century."]; } },
      { label: "Ask him who he really is", result: (c, rng, A) => { cap(c, "comprehension", 3); return ["He chuckles. \"I am the one who taught the first immortal to sit still.\" Then he and the river are gone, and you are alone in the void with a straight hook in your hand."]; } },
    ],
  },
  {
    id: "time_eddy", weight: 4, minRealm: 7, awakened: true, cooldown: 35,
    text: () => "Crossing a dead battlefield of the ancients, you stumble into a time eddy — a whirlpool where the hours run backward and forward at once. Your hair greys and darkens in the same breath.",
    choices: [
      { label: "Ride the eddy and steal back lost years", result: (c, rng, A) => { if (rng.random() < 0.5 + c.luck / 300) { const y = rng.randint(80, 200); c.longevityBonus = (c.longevityBonus || 0) + y; E.recomputeMaxAge(c); return [`You swim against the current of time and claw ${y} years back from the river. Your lifespan lengthens; your reflection looks younger than it has in centuries.`]; } A.heal(-12); c.longevityBonus = (c.longevityBonus || 0) - rng.randint(20, 60); E.recomputeMaxAge(c); return ["The eddy spins you the wrong way. You stagger free decades older, in a body that remembers years you never lived."]; } },
      { label: "Study its laws from the safe edge", result: (c, rng, A) => { cap(c, "comprehension", 4); A.qi(0.4); return ["You watch time fold in on itself until the folds make sense. Not mastery — no one masters time — but a beginning."]; } },
    ],
  },
  {
    id: "heaven_gate_threshold", weight: 6, minRealm: 10, awakened: true, cooldown: 20,
    text: () => "The Gate of the Nine Heavens stands open above you: a gate of white jade nine thousand feet tall, its doors carved with the names of every immortal who ever passed. There is a space on the left door, near the bottom, the exact width of your name.",
    choices: [
      { label: "Look back one last time at the mortal world", result: (c, rng, A) => { A.happy(8); dh(c, 4); for (const n of rels(c)) if (n.alive && n.affinity > 0) bumpAff(n, 6); return ["You look back. Every mountain you crossed, every face you loved, every grave you dug, laid out below like a map. Somewhere down there, people you will never see again are lighting incense for you. You let yourself feel all of it."]; } },
      { label: "Carve your own name into the door", result: (c, rng, A) => { A.qi(1.0); c.reputation += 20; cap(c, "soul", 3); return ["You draw your finger across the jade and your name appears, glowing. Ten thousand immortal names glow back in greeting. You are no longer a cultivator of the lower realm. You are a story the Upper Realm will tell."]; } },
    ],
  },

  /* ================= more branching dialogue encounters ================== *
   * Multi-turn conversations with recurring people — your dao companion, your
   * nemesis, your sect, a dying relative — and with strange things of the late
   * game. Every leaf is terminal narration; every speaker has a safe fallback. */
  {
    id: "dlg_dao_companion_tea", weight: 5, minAge: 18, minRealm: 1, awakened: true, cooldown: 18,
    cond: c => !!livingCompanion(c),
    speaker: c => nm(livingCompanion(c), "Your Dao Companion"),
    text: c => { const n = livingCompanion(c); return `${nm(n, "Your companion")} sets two cups of moon-dew tea on the terrace rail and waits for you beneath the eaves. "Sit with me," they say. "It's been ${(c.realm || 0) >= 5 ? "a century" : "too long"} since we simply talked."`; },
    choices: [
      { label: "Speak of the vows you made", result: () => ({
        speaker: c => nm(livingCompanion(c), "Your Companion"),
        text: "\"Then promise me one thing more. When the long road forks — and it will — which will you choose: the summit, or me?\"",
        choices: [
          { label: "\"You. Always you.\"", result: (c, rng, A) => { const n = livingCompanion(c); bumpAff(n, 12); A.happy(8); dh(c, -1); return [`${nm(n, "They")} laughs softly and leans into your shoulder. "Liar," they whisper, pleased. "But a sweet one." The moon climbs, and for once neither of you thinks of cultivation.`]; } },
          { label: "\"The summit — and I will carry you up it.\"", result: (c, rng, A) => { const n = livingCompanion(c); const t = E.npcTemperament ? E.npcTemperament(n) : "loyal"; const fond = ["ambitious", "loyal", "prideful"].includes(t); bumpAff(n, fond ? 8 : -2); dh(c, 3); return [fond ? `${nm(n, "They")} grins, fierce and bright. "Good. I'd think less of you if you said anything else."` : `${nm(n, "They")} looks out at the clouds for a long moment. "Carry me," they repeat quietly, "as if I were luggage." The tea grows cold between you.`]; } },
          { label: "\"Neither. We will make the road wide enough for two.\"", result: (c, rng, A) => { const n = livingCompanion(c); if (rng.random() < 0.45 + ((c.charm || 0) + (c.soul || 0)) / 400) { bumpAff(n, 10); A.qi(0.3); cap(c, "soul", 2); return [`${nm(n, "They")} sets down their cup. "Then let's start tonight." You cultivate side by side until dawn, and your qi has never flowed so easily.`]; } bumpAff(n, 3); return [`${nm(n, "They")} smiles at your hubris, fondly. "Ask me again in a hundred years, when the road has tested you."`]; } },
        ],
      }) },
      { label: "Speak of mortality — and the years between you", result: () => ({
        speaker: c => nm(livingCompanion(c), "Your Companion"),
        text: c => { const n = livingCompanion(c); return n && (n.realm || 0) < (c.realm || 0) - 1 ? "They touch the grey at their temple. \"My hair whitens while yours does not. One day you'll stand at my grave looking exactly as you do now. Have you thought about that?\"" : "\"We've outlived everyone we knew as children,\" they say. \"Sometimes I think we are the only two real people left in the world. Does that frighten you?\""; },
        choices: [
          { label: "Share your longevity treasures with them", cond: c => (c.spiritStones || 0) >= 120, result: (c, rng, A) => { const n = livingCompanion(c); A.stones(-120); if (n) { if (n.maxAge != null) n.maxAge += rng.randint(30, 80); bumpAff(n, 15); } A.happy(6); return [`You pour a fortune in life-extending elixirs into their hands and refuse to take no for an answer. ${nm(n, "They")} weeps a little, and drinks. A few more decades together. You would have paid ten times as much.`]; } },
          { label: "\"Then I will remember you for both of us.\"", result: (c, rng, A) => { const n = livingCompanion(c); bumpAff(n, 10); cap(c, "soul", 2); A.happy(-2); dh(c, 3); return [`${nm(n, "They")} takes your hand and doesn't say anything for a long time. Some vows are only spoken once.`]; } },
          { label: "Urge them to cultivate harder", result: () => ({
            speaker: c => nm(livingCompanion(c), "Your Companion"),
            text: "Their eyes flash. \"Harder? I've given the Dao everything I have. Is it that you want me to live — or that you can't bear to be the one left behind?\"",
            choices: [
              { label: "\"...Both.\"", result: (c, rng, A) => { const n = livingCompanion(c); bumpAff(n, 6); if (n) n.power = (n.power || 1) * 1.08; dh(c, 2); return [`The anger drains from ${nm(n, "their")} face. "Honest," they murmur. "Fine. I'll try. For both of us." They train beside you every dawn that season, and grow a little stronger.`]; } },
              { label: "\"It's for your own good.\"", result: (c, rng, A) => { const n = livingCompanion(c); bumpAff(n, -8); A.happy(-4); return [`${nm(n, "They")} sets down their cup with a click and leaves you alone on the terrace. You are, perhaps, a better cultivator than you are a spouse.`]; } },
            ],
          }) },
        ],
      }) },
      { label: "Meditate together in silence", result: () => ({
        speaker: c => nm(livingCompanion(c), "Your Companion"),
        text: "Your qi drifts toward theirs like two streams finding the same riverbed. At the edge of your shared awareness, an insight trembles — something neither of you could have seen alone.",
        choices: [
          { label: "Chase the insight together", result: (c, rng, A) => { const n = livingCompanion(c); cap(c, "comprehension", 3); A.qi(0.4); bumpAff(n, 6); return ["You follow it down together, hand in hand through your joined sea of consciousness, and surface at dawn knowing something new about the Dao — and about each other."]; } },
          { label: "Let it go, and simply hold their hand", result: (c, rng, A) => { const n = livingCompanion(c); bumpAff(n, 10); A.happy(8); return [`You let the insight drift past like a fish in deep water. ${nm(n, "Your companion")}'s hand is warm. There will be other insights. There will not be other nights quite like this one.`]; } },
        ],
      }) },
    ],
  },
  {
    id: "dlg_nemesis_parley", weight: 5, minAge: 16, minRealm: 2, awakened: true, cooldown: 25,
    cond: c => !!livingNemesis(c),
    speaker: c => nm(livingNemesis(c), "Your Nemesis"),
    text: c => { const n = livingNemesis(c); return `A sealed letter arrives, written in a hand you would know anywhere. ${nm(n, "Your nemesis")} invites you to the Teahouse of the Broken Bridge — neutral ground, no weapons, no seconds. "We have spent ${(c.realm || 0) >= 5 ? "centuries" : "years"} trying to kill each other," the letter ends. "Let us try talking, once, before one of us succeeds."`; },
    choices: [
      { label: "Go, and pour the tea yourself", result: () => ({
        speaker: c => nm(livingNemesis(c), "Your Nemesis"),
        text: c => { const n = livingNemesis(c); return `${nm(n, "They")} watches your hands the entire time you pour. "${n && n.grudge ? `You know what you did — ${n.grudge}.` : "You know what lies between us."} So. What do you want?"`; },
        choices: [
          { label: "\"A truce. The realm is wide enough for both of us.\"", result: () => ({
            speaker: c => nm(livingNemesis(c), "Your Nemesis"),
            text: "They laugh, without humour. \"And what guarantee? A word is wind.\"",
            choices: [
              { label: "Swear it on your Dao Heart", result: (c, rng, A) => { const n = livingNemesis(c); if ((c.daoHeart || 0) >= 35 || rng.random() < 0.35) { if (n) { n.role = "rival"; delete n.kin; n.affinity = clampN(Math.max(n.affinity || 0, -5), -100, 100); } dh(c, -2); A.karma(6); A.happy(6); A.note(`Swore a Dao Heart truce with ${nm(n, "your nemesis")}.`); return [`You bite your finger and swear on your Dao Heart before the heavens. Thunder answers. ${nm(n, "Your nemesis")} stares — then, slowly, does the same. You walk out of the teahouse rivals still, but no longer sworn to kill. (Your nemesis becomes a rival.)`]; } bumpAff(n, 5); return [`You swear. ${nm(n, "They")} studies the oath and shakes their head. "Your heart wavers even as you speak. Come back when it doesn't." But they leave the teahouse slower than they came.`]; } },
              { label: "Offer a treasure as earnest (200 stones)", cond: c => (c.spiritStones || 0) >= 200, result: (c, rng, A) => { const n = livingNemesis(c); A.stones(-200); if (n) { n.role = "rival"; delete n.kin; n.affinity = clampN((n.affinity || -40) + 35, -100, 100); } A.happy(3); return [`You slide a pouch heavy with two hundred spirit stones across the table. ${nm(n, "They")} weighs it, sneers, and pockets it. "Bought peace," they say. "The cheapest kind." But they keep it. (Your nemesis becomes a rival.)`]; } },
              { label: "Offer nothing but your word", result: (c, rng, A) => { const n = livingNemesis(c); const t = E.npcTemperament ? E.npcTemperament(n) : "reclusive"; if (["righteous", "loyal", "jovial"].includes(t) && rng.random() < 0.6) { if (n) { n.role = "rival"; delete n.kin; n.affinity = clampN((n.affinity || -40) + 30, -100, 100); } A.karma(4); return [`${nm(n, "They")} looks at you a long time. "...Your word, then. Break it and I'll break you." (Your nemesis becomes a rival.)`]; } bumpAff(n, -4); return [`${nm(n, "They")} laughs in your face and leaves without paying for the tea. The feud goes on.`]; } },
            ],
          }) },
          { label: "\"To name the day of our final duel.\"", result: (c, rng, A) => { const n = livingNemesis(c); dh(c, 3); cap(c, "soul", 2); bumpAff(n, 3); return [`${nm(n, "They")} smiles — the first real smile you've seen on that face. "At last, honesty." You fix a day, a place, and the rites of burial for whichever of you falls. You part almost as friends. (Settle it under Pursuits → the Nemesis Reckoning when you are ready.)`]; } },
          { label: "\"A blood oath: whoever falls, the other guards their kin.\"", result: (c, rng, A) => { const n = livingNemesis(c); bumpAff(n, 18); A.karma(6); A.note(`Swore a blood oath of kin-guardianship with ${nm(n, "your nemesis")}.`); return [`For a long moment ${nm(n, "they")} cannot speak. Then they cut their palm, and you cut yours, and you clasp hands over the cold tea. You are still enemies. But now you are enemies with a code — the strangest, most binding bond of your life.`]; } },
        ],
      }) },
      { label: "Bring a poison, just in case", result: () => ({
        speaker: c => nm(livingNemesis(c), "Your Nemesis"),
        text: "They are already seated, smiling. Your sleeve holds a vial of Nine-Coil Soul Venom. Their cup sits unguarded while they turn to call for more hot water.",
        choices: [
          { label: "Tip the venom into their cup", result: (c, rng, A) => { const n = livingNemesis(c); A.karma(-20); if (rng.random() < 0.5 + (c.luck || 0) / 400) { if (n) n.power = Math.max(1, (n.power || 1) * 0.7); bumpAff(n, -20); return [`${nm(n, "They")} drinks, and goes grey, and staggers out into the rain cursing your name. They will live — barely — and be weaker for decades. The heavens saw. So, you suspect, did they.`]; } A.heal(-14); bumpAff(n, -30); return [`${nm(n, "They")} turns back, sniffs the cup, and smiles. Then they throw it in your face. The venom burns like acid; the feud is worse than ever.`]; } },
          { label: "Stay your hand", result: (c, rng, A) => { const n = livingNemesis(c); dh(c, 3); bumpAff(n, 4); return [`You leave the venom in your sleeve. You talk of nothing much for an hour. When you rise to go, ${nm(n, "they")} murmurs, "I brought poison too." You both laugh, uneasily, and part alive.`]; } },
        ],
      }) },
      { label: "Burn the letter unread", result: (c, rng, A) => { const n = livingNemesis(c); bumpAff(n, -8); A.happy(2); return [`You feed the letter to your lamp. Some doors are better left shut. Somewhere, ${nm(n, "your nemesis")} waits at a teahouse table until the tea goes cold, and learns your answer.`]; } },
    ],
  },
  {
    id: "dlg_sect_elder_summons", weight: 5, minAge: 16, minRealm: 2, awakened: true, cooldown: 20,
    cond: c => !!(c.sectKey || c.ownSect),
    speaker: c => c.ownSect ? "Your Sect's Eldest Steward" : `The Grand Elder of the ${sectName(c)}`,
    text: c => c.ownSect
      ? `Your eldest steward kneels in the founder's hall. "Sect Master, the ${sectName(c)} has grown beyond the reach of your hand. The elders are restless; they ask what you mean it to become. I ask a simpler thing: what is it, to you?"`
      : `You are summoned to the Hall of Lineage, where the Grand Elder of the ${sectName(c)} sits beneath a thousand ancestral tablets. "Disciple. The sect has been watching you. Before it decides what to make of you, tell me — what is a sect, to you?"`,
    choices: [
      { label: "\"A family. It is home.\"", result: () => ({
        speaker: c => c.ownSect ? "The Steward" : "The Grand Elder",
        text: "\"Then the sect will ask a family's sacrifices of you. A border-town under our protection is besieged by beast-tides; the juniors we sent have not returned.\"",
        choices: [
          { label: "Go yourself, at once", result: (c, rng, A) => { const res = A.fight ? A.fight(["a Beast-Tide Alpha", (A.power ? A.power() : 10) * rng.uniform(0.6, 0.95), (c.realm + 1) * 6, "beast"]) : ["You clash and prevail."]; if (c.alive) { sectMerit(c, 8); A.karma(5); c.reputation += 3; res.push("You bring the lost juniors home on your back. The sect will not forget it."); } return ["You fly to the border before the elder has finished speaking."].concat(res); } },
          { label: "Send your best disciples — and trust them", result: (c, rng, A) => { const d = livingDisciples(c)[0]; if (d) { d.power = (d.power || 1) * 1.08; bumpAff(d, 6); } sectMerit(c, 4); return [d ? `You send ${d.name}. They return battered, victorious, and visibly taller for the trust.` : "You send the sect's most promising juniors under your seal. They return battered but victorious, and a little in awe of the faith you placed in them."]; } },
        ],
      }) },
      { label: "\"A ladder. I mean to climb it.\"", result: () => ({
        speaker: c => c.ownSect ? "The Steward" : "The Grand Elder",
        text: c => c.ownSect ? "\"Then the ladder must grow. The Iron Banner Sect next door is weak, and its lands are rich. Or — the old masters' sealed vault. Your choice, Sect Master.\"" : "His eyes narrow. \"Ambition is no sin — but a ladder can be kicked away. What rung do you reach for?\"",
        choices: [
          { label: c => c.ownSect ? "Annex the weaker neighbour" : "A seat among the inner elders", result: (c, rng, A) => { if (c.ownSect) { c.ownSect.prestige = (c.ownSect.prestige || 0) + 10; c.ownSect.members = (c.ownSect.members || 0) + rng.randint(5, 15); A.karma(-6); return ["Your banners swallow the Iron Banner's peaks in a single season. Their disciples kneel; their elders flee. The sect grows fat and feared."]; } if (rng.random() < 0.4 + (c.reputation || 0) / 300) { c.contribution = (c.contribution || 0) + 40; c.reputation += 4; return ["The Grand Elder considers you, then nods. \"Earn it, and it is yours.\" A heap of merit is credited to your name toward the seat."]; } c.contribution = Math.max(0, (c.contribution || 0) - 10); return ["\"Not yet,\" he says coldly, and your merit is docked for presumption."]; } },
          { label: "Access to the sealed vault of forbidden arts", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.soul || 0) / 300) { const t = A.learnTech(); return [t ? `The vault yields to you. Among its moth-eaten scrolls, you master ${t}.` : "The vault yields to you, though its arts are mostly beyond your grasp — for now."]; } A.heal(-8); cap(c, "soul", 1); return ["The vault's ancient wards lash out at you. You crawl back out singed, chastened and — in the elder's eyes — rather more interesting."]; } },
        ],
      }) },
      { label: "\"A lantern. It should outlast me.\"", result: () => ({
        speaker: c => c.ownSect ? "The Steward" : "The Grand Elder",
        text: "Something softens in the old face. \"Then you must pour yourself into it, as oil into a lamp. How?\"",
        choices: [
          { label: "Lecture the outer disciples for a season", result: (c, rng, A) => { sectMerit(c, 6); c.reputation += 4; cap(c, "comprehension", 1); return ["You teach a hundred youths the basics you thought you had outgrown — and, explaining them, finally understand them yourself."]; } },
          { label: c => livingDisciples(c).length ? "Name your chosen successor" : "Mentor a promising junior", result: (c, rng, A) => { const d = livingDisciples(c)[0]; if (d) { bumpAff(d, 15); d.heir = true; A.note(`Named ${d.name} as your successor.`); return [`You name ${d.name} before the whole sect. They stand frozen as the elders bow to them, then turn to you with eyes full of something like terror and something like love.`]; } sectMerit(c, 3); A.happy(4); return ["You take a quiet junior under your wing for a year. They will never be famous. They will carry the sect's flame faithfully for a thousand years."]; } },
        ],
      }) },
    ],
  },
  {
    id: "dlg_ancient_stele_spirit", weight: 4, minAge: 30, minRealm: 4, awakened: true, cooldown: 30,
    speaker: () => "The Stele Spirit",
    text: () => "Half-swallowed by a glacier stands a stele older than any dynasty, its carvings worn smooth. As you brush the frost away, a figure of pale light coalesces above it — a stele spirit, the last mind of a vanished sect. \"Three riddles,\" it intones. \"Answer, and I yield a secret of the Dao.\"",
    choices: [
      { label: "Accept the riddles", result: () => steleRiddle(0, 0) },
      { label: "Ask it who carved the stele", result: () => ({
        speaker: "The Stele Spirit",
        text: "\"The Sect of the Silent Bell. Ten thousand disciples. A hundred immortals. Our name is forgotten. I am the last thing that remembers it — and I am fading.\"",
        choices: [
          { label: "Vow to restore its sect's name", result: (c, rng, A) => { A.karma(8); c.reputation += 3; cap(c, "soul", 2); A.note("Vowed to restore the Sect of the Silent Bell's name."); return ["You copy every name from the stele into your jade slips and promise to speak them aloud in the world. The spirit brightens — briefly, beautifully — and whispers its sect's Bell-Heart Mantra into your ear in thanks."]; } },
          { label: "Ask what treasure the sect left behind", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.luck || 0) / 300) return ["The spirit hesitates, then points to a crevice in the ice. \"Take it. Better used than buried.\""].concat(A.giveArtifact("Earth")); A.heal(-8); return ["The spirit's light turns cold. \"Grave-robber.\" A pulse of ancient sword-intent throws you fifty paces across the glacier."]; } },
        ],
      }) },
      { label: "Leave the old thing to its sleep", result: (c, rng, A) => { cap(c, "soul", 1); return "You bow to the stele and walk on across the ice. Behind you, the light flickers gratefully, and goes out."; } },
    ],
  },
  {
    id: "dlg_mortal_kin_farewell", weight: 6, minRealm: 3, awakened: true, cooldown: 25,
    cond: c => !!elderKin(c),
    speaker: c => nm(elderKin(c), "Your Elderly Kin"),
    text: c => { const k = elderKin(c); return `A letter brings you home. ${nm(k, "Your kinsman")}, your ${k && k.kin ? k.kin.toLowerCase() : "kin"}, lies white-haired and frail beneath a thin quilt. They squint up at your unchanged face and laugh weakly. "Look at you. Not a day older. Sit with me a while — I don't think I have many winters left."`; },
    choices: [
      { label: "Sit by their bed and talk of the old days", result: () => ({
        speaker: c => nm(elderKin(c), "Your Kin"),
        text: c => { const k = elderKin(c); return isElderParent(k) ? "\"Do you remember the first time you sat still for a whole hour? You were six. We thought you were sick. You were cultivating.\" They chuckle, which turns into a cough." : "\"Do you remember the summer we stole the magistrate's plums? You climbed the wall. I got caught. You never once said thank you.\""; },
        choices: [
          { label: "Laugh together over it", result: (c, rng, A) => { const k = elderKin(c); bumpAff(k, 10); A.happy(8); cap(c, "soul", 1); return [`You laugh until ${nm(k, "they")} has to stop for breath, and then you laugh some more. For an afternoon you are not a cultivator at all — only family.`]; } },
          { label: "Ask if they regret anything", result: () => ({
            speaker: c => nm(elderKin(c), "Your Kin"),
            text: "They are quiet a long time. \"Only that I couldn't follow you. Will you be lonely, up there, when we're all gone?\"",
            choices: [
              { label: "\"Yes. Always.\"", result: (c, rng, A) => { const k = elderKin(c); bumpAff(k, 8); dh(c, 4); cap(c, "soul", 2); A.happy(-4); return [`${nm(k, "They")} squeezes your hand. "Good," they whisper. "It means you loved us." You sit with them until they fall asleep, and a while after.`]; } },
              { label: "\"No. I'll carry every one of you with me.\"", result: (c, rng, A) => { const k = elderKin(c); bumpAff(k, 12); A.happy(4); dh(c, 2); return [`${nm(k, "They")} smiles, eyes wet. "Then take me somewhere beautiful, someday." You promise. You will keep it — in a thousand years, on a peak above the clouds, you will say their name aloud.`]; } },
            ],
          }) },
        ],
      }) },
      { label: "Offer to extend their life with your qi", result: () => ({
        speaker: c => nm(elderKin(c), "Your Kin"),
        text: "They push your glowing hand away with surprising strength. \"Don't. I've lived a whole life — a good one. Don't make me watch everyone else die too. That's your burden, not mine.\"",
        choices: [
          { label: "Respect their wish", result: (c, rng, A) => { const k = elderKin(c); bumpAff(k, 10); dh(c, 5); cap(c, "soul", 2); A.karma(2); return [`You lower your hand. ${nm(k, "They")} nods, satisfied, and asks you to brew them tea the way you used to. You do. It is enough. It has to be.`]; } },
          { label: "Insist — you cannot let them go", result: (c, rng, A) => { const k = elderKin(c); if (k && k.maxAge != null) k.maxAge += rng.randint(8, 20); bumpAff(k, -2); A.heal(-6); A.happy(3); return [`You pour your life-force into their meridians over their protests. Colour returns to their cheeks; they will see more winters. "Stubborn," they sigh, grateful and sad at once. "You always were."`]; } },
        ],
      }) },
      { label: "Swear to guard the family line forever", result: (c, rng, A) => { const k = elderKin(c); bumpAff(k, 12); A.karma(4); c.reputation += 2; A.note(`Swore to ${nm(k, "a dying relative")} to guard the family line.`); return [`"When you're gone," you tell ${nm(k, "them")}, "our blood will live under my shadow for as long as I do." ${nm(k, "They")} closes their eyes, at peace. "Then I can rest."`]; } },
    ],
  },
  {
    id: "dlg_heavenly_envoy", weight: 5, minRealm: 8, awakened: true, cooldown: 40,
    speaker: () => "A Golden-Robed Envoy of the Upper Realm",
    text: () => "A pillar of gold light splits the clouds above your peak. Down it walks a figure in robes woven from sunrise, face serene and ageless, eyes like twin suns. \"Cultivator of the lower realm. The ladder will soon lower for you. Before it does, the Upper Realm asks one question — answer truthfully, for the heavens will know if you lie. Why do you ascend?\"",
    choices: [
      { label: "\"To protect what I love.\"", result: () => ({
        speaker: "The Envoy",
        text: "\"Love is an anchor,\" the envoy says. \"Anchors do not rise. Those you love will grow old and die while you sit among the stars. What then?\"",
        choices: [
          { label: "\"Then I will be the anchor and the sail both.\"", result: (c, rng, A) => { if ((c.daoHeart || 0) >= 40) { A.qi(1.0); dh(c, 5); A.note("Answered the Heavenly Envoy with an unbroken heart."); return ["The envoy studies your Dao Heart and finds it unbroken. \"...Interesting.\" A sliver of golden light enters your brow — a blessing the Upper Realm does not give lightly."]; } cap(c, "soul", 2); return ["The envoy smiles faintly. \"A fine answer. Your heart is not yet strong enough to mean it. Return when it is.\""]; } },
          { label: "\"Then I will wait until they no longer need me.\"", result: (c, rng, A) => { A.happy(6); A.karma(6); c.longevityBonus = (c.longevityBonus || 0) + 100; E.recomputeMaxAge(c); return ["\"Patience,\" the envoy says. \"The rarest Dao of all.\" They touch your shoulder, and you feel your lifespan stretch to accommodate the waiting."]; } },
        ],
      }) },
      { label: "\"For power. For the Dao itself.\"", result: () => ({
        speaker: "The Envoy",
        text: "\"Honest. The Upper Realm is full of honest hungers. And when you meet a hunger greater than yours, there — what will you do?\"",
        choices: [
          { label: "\"Devour it too.\"", result: (c, rng, A) => { A.qi(rng.uniform(1.0, 1.5)); A.karma(-8); dh(c, -2); return ["The envoy's serene face does not change, but the golden light cools. \"Then you will fit in very well.\" They leave a gift of power in your dantian — and, you suspect, a mark in some heavenly ledger."]; } },
          { label: "\"Kneel, learn, and rise again.\"", result: (c, rng, A) => { cap(c, "comprehension", 4); cap(c, "soul", 2); return ["\"Wisdom,\" the envoy murmurs, surprised. \"In a lower-realm cultivator.\" They bow — very slightly — and you feel the weight of that bow for a hundred years."]; } },
        ],
      }) },
      { label: "\"I do not know.\"", result: () => ({
        speaker: "The Envoy",
        text: "The envoy is silent for so long that the sun moves. Then: \"That is the first true answer I have heard in nine thousand years. Ask me one thing, and I will answer it.\"",
        choices: [
          { label: "\"What lies above?\"", result: (c, rng, A) => { cap(c, "comprehension", 5); A.qi(0.8); A.note("Learned what lies above the Nine Heavens."); return ["The envoy tells you. You will not repeat it to anyone. But you are no longer afraid of the ascension, and no longer eager for it either — only ready."]; } },
          { label: "\"May I refuse?\"", result: (c, rng, A) => { dh(c, 6); cap(c, "soul", 3); A.happy(4); return ["The envoy smiles — truly smiles, for the first time. \"You may. Almost no one asks.\" The light withdraws, leaving behind a sense of freedom you had forgotten you were allowed."]; } },
        ],
      }) },
      { label: "Strike at the envoy — no heaven judges you", result: (c, rng, A) => {
        A.karma(-10);
        const res = A.fight ? A.fight(["the Golden-Robed Envoy", (A.power ? A.power() : 10) * rng.uniform(1.0, 1.3), (c.realm + 1) * 10, "rogue"]) : ["You clash in a storm of gold."];
        if (c.alive) { dh(c, 2); c.reputation += 10; res.push("The envoy withdraws up the pillar of light, robes scorched, expression unreadable. The Upper Realm now knows your name — for better or for worse."); }
        return ["Your Dao answers their question with a sword."].concat(res);
      } },
    ],
  },

  /* ===================== grand late-game sagas ========================= */

  // — The Three Severings (斩三尸) — at Spirit Severing the cultivator must cut
  //   away the last mortal obsession; sever it, forge it into a blade, or embrace it.
  {
    id: "severing_start", arc: true, weight: 6, minRealm: 6, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "severing") === 0,
    speaker: () => "Your Own Reflection",
    text: () => "Spirit Severing demands its price. In deep meditation your sea of consciousness splits like ice, and three corpses rise from it — the Three Corpses of the old sutras, wearing your face. One clutches a crown (ambition). One cradles ashes (grief). One drips with blood (wrath). Only one of them is strong enough to stand between you and the next realm. Which do you face?",
    choices: [
      { label: "The crowned corpse — Ambition", result: (c, rng, A) => { arcSet(c, "severing", 1, { obsession: "ambition" }); cap(c, "soul", 1); return ["The crowned corpse grins with your teeth. \"Everything you have ever done,\" it says, \"you did to climb.\" You cannot entirely deny it. (The Three Severings begin: your ambition must be confronted in the years ahead.)"]; } },
      { label: "The ash-bearing corpse — Grief", result: (c, rng, A) => { arcSet(c, "severing", 1, { obsession: "grief" }); cap(c, "soul", 1); return ["The ash-bearing corpse holds out its cupped hands. In them are the names of everyone you have outlived. \"You never let them go,\" it whispers. (The Three Severings begin: your grief must be confronted in the years ahead.)"]; } },
      { label: "The bloodied corpse — Wrath", result: (c, rng, A) => { arcSet(c, "severing", 1, { obsession: "wrath" }); cap(c, "soul", 1); return ["The bloodied corpse laughs, and its laugh is your rage at every wrong done to you. \"You fed me well,\" it says. (The Three Severings begin: your wrath must be confronted in the years ahead.)"]; } },
      { label: "Seal all three away unexamined", result: (c, rng, A) => { arcSet(c, "severing", 99); dh(c, -3); A.qi(0.2); return ["You slam your sea of consciousness shut and bury the corpses under a thousand seals. Your cultivation continues — but something in your Dao Heart knows it is building on unexamined ground."]; } },
    ],
  },
  {
    id: "severing_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "severing") === 1 && arcYears(c, "severing") >= 2,
    text: c => { const o = arcOf(c, "severing")?.obsession || "ambition"; return o === "grief" ? "The grief-corpse has grown strong. Some nights it walks out of your sea of consciousness and sits at the foot of your bed, wearing the face of someone you buried. It does not speak. It only waits." : o === "wrath" ? "The wrath-corpse has grown strong. Twice this year your qi has flared into killing intent at a slight so small you cannot remember it afterward. The corpse is learning to drive your hands." : "The ambition-corpse has grown strong. It whispers schemes in your sleep — rivals to topple, sects to swallow — and some mornings you wake having already begun them."; },
    choices: [
      { label: "Duel it in your sea of consciousness", result: (c, rng, A) => {
        const o = arcOf(c, "severing")?.obsession || "ambition";
        const res = A.fight([`the Corpse of ${o[0].toUpperCase() + o.slice(1)}`, A.power() * rng.uniform(0.85, 1.15), (c.realm + 1) * 8, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { arcSet(c, "severing", 2, { path: "fought" }); cap(c, "soul", 2); res.push("You beat it to its knees. It does not die — it cannot, not yet — but it knows now who is master."); }
        else if (c.alive) { arcSet(c, "severing", 2, { path: "wavering" }); dh(c, -2); res.push("You wrench yourself back from the clash bruised and gasping; the corpse laughs as your sea of consciousness closes around it."); }
        return ["You descend into yourself, blade in hand."].concat(res);
      } },
      { label: "Sit with it and come to understand it", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.soul || 0) / 300 + (c.daoHeart || 0) / 400) { arcSet(c, "severing", 2, { path: "understood" }); cap(c, "comprehension", 3); dh(c, 3); return ["You stop fighting and start listening. For two years you sit with the corpse, and it tells you where it came from: every wound, every hunger, every night you could not sleep. By the end, you know it better than you know yourself — which is the first step to cutting it free."]; }
        arcSet(c, "severing", 2, { path: "wavering" }); A.happy(-6); dh(c, -2); return ["You try to understand it, but it understands you better. You emerge from two years of introspection shaken, the corpse stronger than when you began."];
      } },
      { label: "Starve it in a decade of seclusion", result: (c, rng, A) => { arcSet(c, "severing", 2, { path: "starved" }); A.qi(0.5); A.happy(-4); A.heal(-6); return ["You seal yourself in a cave without food, without company, without news of the world. Deprived of everything that fed it, the corpse withers — slowly — and so, a little, do you."]; } },
    ],
  },
  {
    id: "severing_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "severing") === 2 && arcYears(c, "severing") >= 2,
    speaker: () => "The Last Corpse",
    text: c => { const o = arcOf(c, "severing")?.obsession || "ambition"; return `The ${o}-corpse kneels before you at last, worn thin as paper. "Then end it," it says, in your own voice. "Cut me away and walk on lighter. Or take me up and make me yours. Or — " it hesitates, almost shy, " — or let me stay. I was you, once. I am the part of you that was human."`; },
    choices: [
      { label: "Sever it cleanly — walk on lighter", result: (c, rng, A) => {
        const a = arcOf(c, "severing"), wavering = a?.path === "wavering";
        arcSet(c, "severing", 99);
        if (!wavering || rng.random() < 0.5 + (c.daoHeart || 0) / 300) {
          dh(c, 12); cap(c, "comprehension", 4); cap(c, "soul", 4); A.qi(rng.uniform(0.8, 1.4)); A.happy(-6);
          c.daoInsight = (c.daoInsight || 0) + 20; A.note(`Severed the corpse of ${a?.obsession || "ambition"} (斩三尸).`);
          return [`One stroke. The corpse falls away like a shed skin, and with it a weight you had carried so long you had forgotten it was not part of you. The world is clearer now — colder, too. Your Dao Heart rings like a bell struck in an empty hall.`].concat(E.maybeAwardEpithet(c, rng, { base: 0.4 }));
        }
        A.heal(-18); if (A.wound) A.wound(0.3); dh(c, 2); return ["You swing — and hesitate, at the last instant, because it has your face. The cut goes wrong. The corpse dissolves, but it takes a strip of your soul with it. You will heal. It will take decades."];
      } },
      { label: "Forge it into a blade of your will", result: (c, rng, A) => {
        const o = arcOf(c, "severing")?.obsession || "ambition";
        arcSet(c, "severing", 99);
        A.qi(rng.uniform(1.0, 1.6)); cap(c, "constitution", 3);
        if (o === "wrath") A.karma(-12); else if (o === "ambition") { A.karma(-4); c.reputation += 10; } else A.karma(2);
        A.note(`Forged the corpse of ${o} into a weapon.`);
        const forged = o === "wrath" ? "a killing-intent so dense it bends light" : o === "ambition" ? "an iron will that bends lesser cultivators' knees" : "a sorrow so deep it drowns the qi of anyone who strikes at you";
        return [`You do not cut the corpse away. You hammer it — year after year in the forge of your sea of consciousness — into ${forged}. Your power surges. Whether you mastered your ${o}, or it simply found a better home, is a question for later.`]
          .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven", { slot: "weapon", element: o === "wrath" ? "Fire" : o === "grief" ? "Water" : "Metal" })));
      } },
      { label: "Embrace it — remain human", result: (c, rng, A) => {
        arcSet(c, "severing", 99);
        A.happy(15); A.karma(8); dh(c, 4); cap(c, "charm", 3);
        for (const n of rels(c)) if (n.alive && n.affinity > 0) bumpAff(n, 8);
        A.note("Refused to sever your humanity at Spirit Severing.");
        return ["You kneel and put your arms around the corpse, and it dissolves into you — not destroyed, but come home. The old sutras say a cultivator who will not sever cannot ascend. Perhaps. But that night you write to every friend you have left, and in the morning, you remember how to laugh."];
      } },
    ],
  },

  // — The Immortal Ruin Convergence (仙域现世) — a shard of a shattered Upper Realm
  //   descends; ally the sects or infiltrate alone, then claim or shatter its Seal.
  {
    id: "convergence_start", arc: true, weight: 6, minRealm: 7, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "convergence") === 0,
    speaker: () => "A Herald of the Falling Sky",
    text: () => "The sky over the Starfall Frontier cracks open, and a shard of the shattered Upper Realm descends — a floating continent of white jade palaces and frozen immortal armies, wreathed in laws no lower world should hold. At its heart pulses the Immortal Sovereign Seal, the authority of a dead heavenly court. Every power in the realm is mobilising.",
    choices: [
      { label: "Call the great sects into an alliance", result: (c, rng, A) => { arcSet(c, "convergence", 1, { path: "alliance" }); sectMerit(c, 6); c.reputation += 6; return ["You send your seal to every great sect: \"Alone, we die at its gates. Together, we might walk out alive.\" Some answer. Some scheme. A war-council convenes beneath the falling continent. (The Immortal Ruin Convergence begins.)"]; } },
      { label: "Slip in alone before the others arrive", result: (c, rng, A) => { arcSet(c, "convergence", 1, { path: "lone" }); cap(c, "soul", 1); return ["Alliances leak. Councils bicker. You wrap yourself in void-shadow and slip through a crack in the ruin's outer wards while the sects are still drafting letters. (The Immortal Ruin Convergence begins.)"]; } },
      { label: "Leave the ruin to the young and hungry", result: (c, rng, A) => { arcSet(c, "convergence", 99); dh(c, 2); A.happy(2); return ["You have seen enough treasure-hunts end in mass graves. You watch the continent from your peak, and listen, months later, to the stories of who went in — and how few came out."]; } },
    ],
  },
  {
    id: "convergence_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "convergence") === 1 && arcYears(c, "convergence") >= 1,
    text: c => arcOf(c, "convergence")?.path === "lone"
      ? "Deep inside the ruin, alone, you reach the Hall of Frozen Armies: ten thousand immortal soldiers locked in jade, every one of them stronger than you were a century ago. A path winds between them to the Sovereign's palace. One misstep will wake them all."
      : "The alliance storms the ruin's outer wall and is met by the Frozen Armies — ten thousand immortal soldiers waking from jade. In the chaos, you see an allied sect-master turn his blade not on the soldiers, but on the backs of your vanguard.",
    choices: [
      { label: c => arcOf(c, "convergence")?.path === "lone" ? "Thread the path with perfect stillness" : "Hold the line against the immortal army", result: (c, rng, A) => {
        const lone = arcOf(c, "convergence")?.path === "lone";
        if (lone) {
          if (rng.random() < 0.45 + (c.soul || 0) / 300 + (c.luck || 0) / 500) { arcSet(c, "convergence", 2, { merit: "stealth" }); cap(c, "soul", 3); return ["You pass between the jade soldiers like a ghost through mist, not one breath out of place, plucking a forgotten treasure from a fallen general's hand as you go. At the palace door you look back: ten thousand frozen faces, and not one woke."].concat(A.giveArtifact ? A.giveArtifact("Heaven") : []); }
          const res = A.fight(["an Awakened Immortal Sentinel", A.power() * rng.uniform(1.0, 1.3), (c.realm + 1) * 10, "rogue"]);
          const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
          if (won) { arcSet(c, "convergence", 2, { merit: "blooded" }); res.push("You fight free of the waking sentinels and stagger through the palace doors, bleeding light."); }
          else if (c.alive) { arcSet(c, "convergence", 2, { merit: "retreated" }); res.push("You barely tear clear of the waking sentinels and slip through a side breach into the palace, ragged and spent."); }
          return ["Your foot scuffs the jade. A thousand eyes open."].concat(res);
        }
        const res = A.fight(["the Frozen Immortal Vanguard", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { arcSet(c, "convergence", 2, { merit: "held" }); c.reputation += 8; A.karma(6); res.push("The line holds. When the jade soldiers fall still again, the surviving sects look to you, not to their own masters."); }
        else if (c.alive) { arcSet(c, "convergence", 2, { merit: "broken" }); res.push("The vanguard breaks your line; you survive the rout by a hair's breadth and press on through the shattered breach alone."); }
        return ["You plant your feet at the breach as the immortal army surges."].concat(res);
      } },
      { label: c => arcOf(c, "convergence")?.path === "lone" ? "Shatter a soldier and loot its jade core" : "Expose the traitor before the whole alliance", result: (c, rng, A) => {
        const lone = arcOf(c, "convergence")?.path === "lone";
        if (lone) { arcSet(c, "convergence", 2, { merit: "plunder" }); A.qi(0.6); A.heal(-12); return ["You crack one sleeping soldier open and tear out its immortal core. The others stir, groan, almost wake. You flee to the palace with a stolen fortune burning in your sleeve and an army's anger at your back."]; }
        if (rng.random() < 0.5 + (c.charm || 0) / 300) { arcSet(c, "convergence", 2, { merit: "exposed" }); c.reputation += 6; A.karma(4); return ["You name the traitor before the assembled sects and lay out the proof. He flees. The alliance — wounded, furious, unified at last — follows you deeper into the ruin."]; }
        arcSet(c, "convergence", 2, { merit: "split" }); A.heal(-10); const n = A.makeNemesis ? A.makeNemesis("exposing their treachery in the immortal ruin") : null; return [`Your accusation splits the alliance down the middle. Half the sects withdraw. The traitor escapes${n ? ` — ${n.name}, who will never forget your face` : ""}. You press on with what remains.`];
      } },
    ],
  },
  {
    id: "convergence_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "convergence") === 2 && arcYears(c, "convergence") >= 1,
    speaker: () => "The Immortal Sovereign Seal",
    text: () => "At the heart of the palace, on a throne of white jade, rests the Immortal Sovereign Seal: a cube of condensed heavenly law, humming with the authority of a dead court. It speaks without words: whoever holds it may command the lower realm's laws as an emperor commands a court. Behind you, the ruin has begun to crumble back into the sky.",
    choices: [
      { label: "Claim the Seal — become its sovereign", result: (c, rng, A) => {
        const merit = arcOf(c, "convergence")?.merit;
        arcSet(c, "convergence", 99);
        if (rng.random() < 0.45 + (c.daoHeart || 0) / 250 + (merit === "stealth" || merit === "held" ? 0.1 : 0)) {
          A.qi(rng.uniform(1.5, 2.5)); c.reputation += 25; A.karma(-4); A.note("Claimed the Immortal Sovereign Seal.");
          return ["You close your hand around the Seal, and the laws of the lower realm bow to you like wheat before the wind. The ruin collapses back into the sky; you walk out of the falling palace holding a dead heaven's authority in your palm."]
            .concat(E.acquireArtifact(c, E.randomArtifact(c, rng, "Immortal", { slot: "treasure" }))).concat(E.maybeAwardEpithet(c, rng, { base: 0.7 }));
        }
        A.heal(-22); if (A.wound) A.wound(0.4); dh(c, -5); A.qi(0.6); return ["The Seal rejects you. Heavenly law floods your meridians like molten iron; you are hurled out of the palace as it falls, clutching a single shard of the Seal that burned its way into your palm. Power — but at a terrible price."];
      } },
      { label: "Shatter the Seal — no one should hold such power", result: (c, rng, A) => {
        arcSet(c, "convergence", 99);
        A.karma(18); dh(c, 8); cap(c, "comprehension", 4); c.reputation += 15; A.heal(-8);
        A.note("Shattered the Immortal Sovereign Seal.");
        return ["You raise your hand and bring it down on the Seal with everything you are. It shatters into ten thousand motes of law that rain down across the realm like falling stars. Every cultivator alive feels the heavens grow a little more open, a little less ruled. No one will ever be sovereign of this world. You made sure of that."];
      } },
      { label: "Share the Seal's authority with the alliance", cond: c => arcOf(c, "convergence")?.path === "alliance", result: (c, rng, A) => {
        const merit = arcOf(c, "convergence")?.merit;
        const fractured = merit === "split" || merit === "broken";
        arcSet(c, "convergence", 99);
        A.qi(0.8); A.karma(10); c.reputation += fractured ? 8 : 18; sectMerit(c, fractured ? 6 : 14); A.stones(rng.randint(400, 900));
        A.note("Divided the Immortal Sovereign Seal among the great sects.");
        return [fractured ? "You divide the Seal among the sects who stayed loyal. It is a fractured peace, and the ones who withdrew will resent it for a thousand years — but it is peace." : "You split the Seal's authority nine ways, one shard for each great sect, and bind them together with a covenant of mutual defence. The age that follows will be called the Concord of the Fallen Sky, and your name will open every history of it."];
      } },
    ],
  },

  /* ================= childhood & youth: coming of age =================== */
  {
    id: "youth_kite_festival", weight: 6, minAge: 5, maxAge: 12,
    text: () => "At the Double-Ninth kite festival your paper carp tangles high in the wind with a silk phoenix flown by a magistrate's spoiled child. Both strings are humming. A crowd gathers to see who lets go first.",
    choices: [
      { label: "Let go — and laugh about it", result: (c, rng, A) => { A.happy(4); cap(c, "charm", 2); return "You let your string slip. The carp sails off over the rooftops, free. The magistrate's child stares at you, then laughs too, and shares their honey-cakes for the rest of the afternoon."; } },
      { label: "Cut their string with a flick of a shard", result: (c, rng, A) => { A.karma(-1); if (rng.random() < 0.5 + (c.comprehension || 0) / 300) { A.happy(6); return "A sly flick of broken pottery and the silk phoenix spins away into the river. Your carp climbs alone into the sun. Nobody can prove a thing."; } A.happy(-5); A.heal(-3); return "You fumble the shard and cut your own string — and your thumb. The phoenix soars on; the crowd roars with laughter."; } },
      { label: "Challenge them to a kite-race to the temple roof", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.luck || 0) / 200) { A.happy(8); c.reputation += 1; return "You untangle the strings and race. A gust catches your carp at the perfect moment; it brushes the temple roof first. The whole street cheers your name for a week."; } A.happy(-2); cap(c, "constitution", 1); return "You race and lose, but you run the whole length of the street twice trying. Your legs ache happily for days."; } },
    ],
  },
  {
    id: "youth_drowning_child", weight: 5, minAge: 7, maxAge: 15,
    text: () => "The spring flood has swollen the river brown and fast. Downstream, a small child has slipped from the washing-stones and is being carried toward the weir, screaming.",
    choices: [
      { label: "Dive in after them", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.constitution || 0) / 200) { A.karma(8); A.happy(8); cap(c, "constitution", 1); c.reputation += 2; return "You hit the water hard, kick against the current and catch a fistful of tunic just above the weir. You haul the child to the bank half-drowned yourself. Their grandmother will press dumplings on you every New Year for the rest of her life."; } A.heal(-14); A.karma(6); return "The river swallows you both. A fisherman's pole fishes you out together a li downstream, coughing mud. The child lives. You spend a fortnight in bed with river-fever."; } },
      { label: "Shout for the washerwomen and run the bank", result: (c, rng, A) => { A.karma(3); return "You sprint along the bank screaming for help. A washerwoman throws a rope; between you, you drag the child out at the weir's lip. Not glorious. Effective."; } },
      { label: "Lash a branch to a fence-pole and reach", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.comprehension || 0) / 160) { A.karma(5); cap(c, "comprehension", 2); return "You think instead of leaping: a fallen branch, your belt, a fence-pole — a hook long enough to reach. The child grabs on. An old man watching nods slowly. \"Heaven-sent cleverness,\" he mutters."; } A.happy(-6); A.karma(1); return "Your contraption snaps. A boatman reaches the child first. You stand on the bank holding a broken stick, burning with the lesson that cleverness has to be fast too."; } },
    ],
  },
  {
    id: "youth_shadow_puppets", weight: 5, minAge: 4, maxAge: 11,
    text: () => "A travelling shadow-puppet troupe sets up its lantern-screen in the square. The puppets fight dragons and fall in love behind the oiled paper — and some nights, you swear, they move when no one is holding them.",
    choices: [
      { label: "Stay every night and learn the stories", result: (c, rng, A) => { A.happy(6); cap(c, "comprehension", 1); cap(c, "charm", 1); return "You learn every story by heart — the Monkey's rebellion, the White Snake's love, the Nine Heavens' founding — and act them out for the neighbourhood children with paper and a candle."; } },
      { label: "Sneak behind the screen", result: (c, rng, A) => { if (rng.random() < 0.5) { cap(c, "soul", 2); A.happy(3); return "Behind the screen the old puppet-master sits alone, hands folded in his lap — and the puppets are dancing anyway. He looks up at you, winks, and puts a finger to his lips. You never tell anyone."; } A.happy(-4); return "A puppeteer's apprentice catches you by the ear and marches you home. Your parents are not amused. The puppets, you could swear, were laughing."; } },
      { label: "Go home — puppets are for babies", result: (c, rng, A) => { A.happy(-1); return "You go home early, feeling very grown-up and a little lonely. Through the window you can hear the crowd gasp at something you will never see."; } },
    ],
  },
  {
    id: "youth_stolen_bun", weight: 5, minAge: 5, maxAge: 12,
    text: () => "A skinny street urchin snatches the steamed bun right out of your hand and bolts into an alley.",
    choices: [
      { label: "Chase them down", result: (c, rng, A) => { if (rng.random() < 0.5 + (c.constitution || 0) / 250) { cap(c, "constitution", 1); return "You corner them by the dyers' vats. They are smaller than you, and very thin, and they have already eaten half the bun. You stand there, out of breath, with nothing to say."; } A.happy(-2); return "They know the alleys and you do not. You lose them, and your bun, and very nearly your way home."; } },
      { label: "Follow — and share your other bun", result: (c, rng, A) => { A.karma(4); A.happy(4); const n = A.meet("friend", { affinity: 30, realm: 0 }); return `You find them in a crate under the bridge and hold out your second bun. They stare as if it is a trick. Then they eat it in three bites and tell you their name: ${n ? n.name : "a little ghost of the gutters"}. You have a friend now, of a sort.`; } },
      { label: "Report them to the watchman", result: (c, rng, A) => { A.karma(-2); return "The watchman drags the urchin out by the collar and boxes their ears. You get your half-eaten bun back. It tastes of nothing at all."; } },
    ],
  },
  {
    id: "youth_whispering_well", weight: 4, minAge: 6, maxAge: 14,
    text: () => "Behind the abandoned shrine is a dry well that the village children swear whispers your name at dusk. Tonight, it does.",
    choices: [
      { label: "Climb down on the old rope", result: (c, rng, A) => { if (rng.random() < 0.55) { cap(c, "soul", 2); A.qi(0.1); return "At the bottom, in the dry dark, a jade slip is wedged between the stones, still warm. When you hold it to your brow, a stranger's voice recites half a breathing-method before fading. You feel the shape of it long after."; } A.heal(-8); A.happy(-3); return "The rope snaps halfway. You lie at the bottom with a twisted ankle until dawn, listening to the well whisper patiently, until a woodcutter hears you shouting."; } },
      { label: "Drop a stone and listen", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You drop a pebble. It falls for far, far too long — and then, distantly, someone catches it. The whispering stops. You run all the way home, and think about it for years."; } },
      { label: "Fetch the village elder", result: (c, rng, A) => { A.karma(2); A.happy(2); return "The old elder listens at the well's lip, pales, and seals it with a paper talisman. \"Clever child,\" he says, patting your head a little too hard. \"Never come back here.\""; } },
    ],
  },
  {
    id: "youth_apprentice_offer", weight: 5, minAge: 10, maxAge: 16,
    text: () => "Two masters of the town both ask your family for you: the one-eyed blacksmith, who needs a strong back at his bellows, and the herbalist widow, who needs quick fingers among her drying racks.",
    choices: [
      { label: "Apprentice at the forge", result: (c, rng, A) => { cap(c, "constitution", 3); A.heal(-2); A.stones(rng.randint(2, 6)); return "A year of bellows and hammer leaves your shoulders broad and your palms like leather. The blacksmith says little, but on your last day he hands you a knife you forged yourself and says, \"Not bad.\""; } },
      { label: "Apprentice among the herbs", result: (c, rng, A) => { A.herbs(rng.randint(3, 6)); c.alchemySkill = (c.alchemySkill || 0) + 2; cap(c, "comprehension", 1); return "You learn to tell ginseng from false-ginseng by smell alone, and which mushrooms make you sick, and which make you see your grandmother. The widow says you have \"a furnace in your fingertips\"."; } },
      { label: "Refuse both — you'll find your own road", result: (c, rng, A) => { A.happy(3); A.kinAdjust("father", -3); A.kinAdjust("mother", -3); cap(c, "soul", 1); return "You turn them both down, politely. Your family is furious. You spend the year wandering the hills, and come back with nothing to show for it but a strange, steady certainty."; } },
    ],
  },
  {
    id: "youth_village_tournament", weight: 5, minAge: 12, maxAge: 16,
    text: () => "The county holds its yearly martial contest on a raised stage of packed earth. Farm boys, butchers' daughters and one very serious monk-novice line up to wrestle for a silver bracelet and a sack of rice.",
    choices: [
      { label: "Enter the contest", result: (c, rng, A) => { const p = 0.3 + (c.constitution || 0) / 200 + (c.awakened ? 0.15 : 0); if (rng.random() < p) { A.happy(10); c.reputation += 3; A.stones(rng.randint(5, 12)); cap(c, "constitution", 1); return "You throw the butcher's daughter, outlast the farm boys, and finally pin the monk-novice, who shakes your hand gravely afterwards. The silver bracelet fits your wrist perfectly."; } A.heal(-6); A.happy(-2); cap(c, "constitution", 1); return "You make it to the third round before the monk-novice folds you up like a napkin. He helps you up. \"Breathe from lower down,\" he whispers. You try it later, and he is right."; } },
      { label: "Bet five spirit stones on the monk-novice", cond: c => (c.spiritStones || 0) >= 5, result: (c, rng, A) => { A.stones(-5); if (rng.random() < 0.55) { A.stones(12); A.happy(4); return "The monk-novice wins every bout without once raising his voice. You collect twelve spirit stones and a reputation as a shrewd judge of fighters."; } A.happy(-3); return "The monk-novice slips in a puddle in the final. The butcher's daughter wins. Your five stones are gone."; } },
      { label: "Cheer from the crowd", result: (c, rng, A) => { A.happy(5); return "You shout yourself hoarse for every underdog. It is the best day of the year."; } },
    ],
  },
  {
    id: "youth_comet_wish", weight: 4, minAge: 3, maxAge: 15,
    text: () => "A comet hangs over the hills for nine nights, trailing white fire. The old folk say a wish made under a broom-star is heard by heaven — but always granted crooked.",
    choices: [
      { label: "Wish to be strong", result: (c, rng, A) => { cap(c, "constitution", 2); A.heal(-3); return "You wish to be strong. That winter you grow a whole hand taller, all at once, and every joint aches like the comet is pulling you upward."; } },
      { label: "Wish to be wise", result: (c, rng, A) => { cap(c, "comprehension", 2); A.happy(-2); return "You wish to be wise. Within a month you notice the grown-ups lying to each other all the time, and it makes you a little sad."; } },
      { label: "Wish for your family's happiness", result: (c, rng, A) => { A.karma(3); A.happy(4); for (const n of rels(c)) if (n.alive && n.role === "family") bumpAff(n, 4); return "You wish for your family. Nothing seems to happen — except that it is the gentlest year your household has known, and no one quite knows why."; } },
    ],
  },
  {
    id: "youth_graveyard_dare", weight: 4, minAge: 8, maxAge: 15,
    text: () => "The older children dare you to spend a whole night alone in the paupers' graveyard on Ghost Festival eve, with only one candle.",
    choices: [
      { label: "Accept the dare", result: (c, rng, A) => { if (rng.random() < 0.5 + (c.soul || 0) / 200) { cap(c, "soul", 2); A.happy(6); c.reputation += 1; return "At midnight the candle burns blue and you feel cold hands brush your hair — and you do not run. At dawn the dead go back to sleep, and you walk out to a crowd of open-mouthed children. Something in you has grown very still."; } A.happy(-6); A.heal(-4); return "At midnight the candle burns blue, and you run and run and run until you fall into a ditch. You tell everyone it was a fox. It was not a fox."; } },
      { label: "Refuse — and bring offerings instead", result: (c, rng, A) => { A.karma(3); A.happy(-1); return "You refuse the dare and are called a coward for a week. At dusk you leave rice and incense at the paupers' graves anyway. That night you dream of a hundred strangers bowing to you."; } },
    ],
  },

  /* ============ early & middle cultivation: the wide world =============== */
  {
    id: "rogue_teahouse", weight: 5, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A lonely teahouse on the mountain pass serves you a pot of fragrant cloud-mist tea. The owner smiles too much. In the corner, a merchant has fallen asleep over his cup — and is not breathing.",
    choices: [
      { label: "Drink — your qi can burn off any drug", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.constitution || 0) / 200) { A.qi(0.1); cap(c, "constitution", 1); return "The drug hits your meridians like warm syrup and your qi boils it away in three breaths. You finish the pot, pay, and leave the owner staring after you in naked terror."; } A.heal(-12); A.stones(-Math.floor((c.spiritStones || 0) * 0.2)); return "You wake in a ditch below the pass with a pounding skull and a much lighter purse."; } },
      { label: "Switch the cups while he isn't looking", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.luck || 0) / 200) { A.stones(rng.randint(15, 40) * (c.realm + 1)); A.karma(1); return "He drinks his own poison with a gracious toast and slumps over the counter. In the cellar you find the purses of a dozen travellers — and a dozen shallow graves. You take the purses and leave word for the magistrate."; } A.heal(-6); return "He catches your sleight of hand and flings a cleaver. You leave in a hurry, minus a slice of your ear."; } },
      { label: "Expose the black shop", result: (c, rng, A) => {
        const res = A.fight(["Black-Shop Teahouse Owner", A.power() * rng.uniform(0.6, 0.95), (c.realm + 1) * 6, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(5); c.reputation += 2; res.push("You burn the teahouse sign. Travellers on the pass breathe easier for a generation."); }
        return ["You set your cup down and say, very clearly: \"Your tea is poisoned.\""].concat(res);
      } },
    ],
  },
  {
    id: "spirit_wine_brewer", weight: 5, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "In a village of crooked chimneys, a toothless brewer sits on a hundred-year jar of Monkey-Peak spirit-wine. \"One cup clears the meridians,\" he cackles. \"Two clears the mind. Three, and you meet your ancestors.\"",
    choices: [
      { label: "Buy a sealed jar (30 stones)", cond: c => (c.spiritStones || 0) >= 30, result: (c, rng, A) => { A.stones(-30); A.qi(0.25); A.happy(6); return "You drink it over a month, one cup per full moon. Each cup unknots a meridian you didn't know was tangled."; } },
      { label: "Help him brew the next batch (5 herbs)", cond: c => (c.herbs || 0) >= 5, result: (c, rng, A) => { A.herbs(-5); c.alchemySkill = (c.alchemySkill || 0) + 2; cap(c, "comprehension", 1); A.happy(3); return "You spend a season stirring vats and learning which herbs ferment into fire and which into calm. The brewer says you'd have made a fine drunk."; } },
      { label: "Drink three cups on a dare", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.constitution || 0) / 250) { A.qi(0.4); cap(c, "soul", 2); return "On the third cup you do meet your ancestors. They are disappointed in you, but they teach you a breathing trick anyway. You wake two days later, sober and sharper."; } A.heal(-10); A.happy(-4); return "You make it through two cups and spend the third week of your life you'd rather forget face-down in the brewer's pig-pen."; } },
    ],
  },
  {
    id: "broken_formation", weight: 5, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "Exploring a collapsed cave-abode, you step onto a half-broken killing formation. The flags are rotted, the array-stones cracked — but the trap still twitches like a dying snake, and the way out is behind it.",
    choices: [
      { label: "Repair it — then walk through it safely", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.comprehension || 0) / 220) { cap(c, "comprehension", 3); A.qi(0.15); return "You trace the broken lines and mend them in your head before you mend them in stone. The formation sighs, recognises a master, and lets you pass. You leave with its pattern burned into memory."; } A.heal(-14); return "Your repair connects the wrong two lines. The formation's dying spasm flays you with wind-blades before the stones crumble entirely."; } },
      { label: "Smash through by brute qi", result: (c, rng, A) => { A.heal(-8); cap(c, "constitution", 1); return "You lower your head and charge. Something cuts you a dozen times, shallowly. On the other side you laugh, bleeding, and keep going."; } },
      { label: "Salvage the array-stones", result: (c, rng, A) => { const s = rng.randint(10, 30) * (c.realm + 1); A.stones(s); if (rng.random() < 0.3) { A.heal(-6); return `You prise the cracked array-stones out one by one. The last one bites back. Still, the stone-dealer in town pays ${s} spirit stones for the lot.`; } return `You carefully disarm and prise out every array-stone. A stone-dealer pays ${s} spirit stones and asks where you found them.`; } },
    ],
  },
  {
    id: "beast_egg", weight: 4, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A wildfire has torched a cliffside nest. Among the ashes, a single spirit-beast egg the size of your head still glows faintly, its shell warm and cracked.",
    choices: [
      { label: "Incubate it with your own qi", cond: c => !c.beast || !c.beast.alive, result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.soul || 0) / 300) { const sp = rng.choice(D.SPIRIT_BEASTS); c.beast = E.normalizeBeast({ name: sp.split(" ").slice(-1)[0], species: sp, baseSpecies: sp, element: D.beastElement(sp), power: E.power(c) * rng.uniform(0.25, 0.4), bond: 70, rank: 1, exp: 0, fedThisYear: 0, trait: E.rollBeastTrait(rng), alive: true }); A.happy(10); A.note(`Hatched a ${sp} from a fire-orphaned egg.`); return `For forty days you sleep curled around the egg, feeding it threads of qi. On the forty-first, the shell splits and a damp ${sp} hatchling looks up at you and decides you are its mother. (See Equipment & Beast.)`; }
        A.happy(-5); A.heal(-3); return "You pour qi into the egg for forty days. On the forty-first, it goes cold. You bury it on the cliff where it was laid.";
      } },
      { label: "Sell it to a beast-tamer", result: (c, rng, A) => { const s = rng.randint(30, 80) * (c.realm + 1); A.stones(s); A.karma(-1); return `A beast-tamer pays ${s} spirit stones without haggling — which tells you that you asked too little.`; } },
      { label: "Carry it to the cliff where the parents fell", result: (c, rng, A) => { A.karma(5); if (rng.random() < 0.3) { A.happy(4); return ["Near the ashes you find the parents' bones and a hoard they guarded. You leave the egg in the hollow of their wings, and take only one thing from their nest."].concat(A.giveArtifact("Spirit")); } A.happy(3); return "You leave the egg beneath its parents' charred wings. Walking away, you hear — maybe — a faint tap from inside the shell."; } },
    ],
  },
  {
    id: "ghost_ship", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "On a windless night, a junk with tattered red sails drifts out of the sea-fog and grounds itself on the beach without a sound. Its lanterns are lit. There is no one on deck. Something below is singing.",
    choices: [
      { label: "Board her and search the hold", result: (c, rng, A) => {
        const res = A.fight(["Drowned Captain's Wraith", A.power() * rng.uniform(0.75, 1.1), (c.realm + 1) * 9, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { res.push("With the captain laid to rest, the singing stops. The hold is full of drowned men's treasure."); return ["You climb the anchor chain."].concat(res, A.giveArtifact("Spirit")); }
        return ["You climb the anchor chain."].concat(res);
      } },
      { label: "Perform the rites for the drowned", result: (c, rng, A) => { A.karma(6); cap(c, "soul", 2); return "You burn paper boats and incense on the tideline until dawn. One by one, the lanterns aboard go out. When the fog lifts the junk is gone, and in the sand where it lay is a ring of white shells arranged like a bow."; } },
      { label: "Watch from the dunes until morning", result: (c, rng, A) => { cap(c, "comprehension", 1); return "You watch all night. At dawn the junk turns, with no wind and no crew, and sails back into the fog. The singing follows it. You realise you have learned the tune."; } },
    ],
  },
  {
    id: "underground_arena", weight: 5, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "Beneath a gambling den in the lower city lies a pit of blood-stained sand where rogue cultivators fight for coin. The pit-boss eyes your build and makes an offer.",
    choices: [
      { label: "Fight in the pit", result: (c, rng, A) => {
        const res = A.fight(["Pit Champion", A.power() * rng.uniform(0.7, 1.15), (c.realm + 1) * 14, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { c.reputation += 2; A.stones(rng.randint(10, 30) * (c.realm + 1)); res.push("The crowd hurls coins into the sand. The pit-boss wants you back next month."); }
        return ["The gate rattles up."].concat(res);
      } },
      { label: "Bet 50 stones on the underdog", cond: c => (c.spiritStones || 0) >= 50, result: (c, rng, A) => { A.stones(-50); if (rng.random() < 0.35 + (c.luck || 0) / 300) { A.stones(160); A.happy(6); return "The underdog, a skinny girl with a rusted blade, opens the champion's guard with one impossible cut. You walk out 160 stones richer."; } A.happy(-3); return "The underdog lasts eleven breaths. Your fifty stones last about as long."; } },
      { label: "Walk away", result: (c, rng, A) => { dh(c, 1); return "You turn your back on the roar of the pit. Some cultivators climb by blood and coin. You will climb another way."; } },
    ],
  },
  {
    id: "herb_poachers", weight: 5, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "In a protected valley where a sect grows its thousand-year ginseng, you catch a gang of herb-poachers ripping up the beds by the root.",
    choices: [
      { label: "Drive them off", result: (c, rng, A) => {
        const res = A.fight(["Herb-Poacher Gang Leader", A.power() * rng.uniform(0.55, 0.9), (c.realm + 1) * 5, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(4); A.herbs(rng.randint(2, 5)); if (c.sectKey) c.contribution = (c.contribution || 0) + 10; res.push("The poachers scatter. The valley's warden thanks you with a few roots they had already pulled."); }
        return ["You step out of the trees."].concat(res);
      } },
      { label: "Join them — take your cut", result: (c, rng, A) => { A.karma(-6); A.herbs(rng.randint(6, 14)); return "You fill your sack alongside the poachers. Thousand-year ginseng, a whole bed of it. Somewhere, a sect's elders will weep."; } },
      { label: "Report them to your sect", cond: c => !!c.sectKey, result: (c, rng, A) => { c.contribution = (c.contribution || 0) + 15; A.karma(3); return "You send a message-crane to the sect. Enforcers arrive by nightfall. Your merit-roll gains a neat line of ink."; } },
    ],
  },
  {
    id: "ancient_bell", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "In a ruined temple swallowed by bamboo, a great bronze bell hangs from a rotten beam, green with age. Old characters around its rim read: STRIKE ONCE TO WAKE, TWICE TO WARN, THRICE TO SUMMON.",
    choices: [
      { label: "Strike it once", result: (c, rng, A) => { if (rng.random() < 0.5 + (c.soul || 0) / 300) { cap(c, "soul", 3); A.qi(0.15); return "The note goes through you like a sword through silk. Every thought you have ever half-thought falls into order. You sit in the temple for three days, listening to the echo."; } A.heal(-8); return "The note is too much for your sea of consciousness. You wake with blood on your lip and the bell still humming."; } },
      { label: "Listen to its silent hum", result: (c, rng, A) => { cap(c, "comprehension", 2); return "You do not strike it. You put your palm on the green bronze and listen to the hum of the last strike, a thousand years ago, still fading. It teaches you patience."; } },
      { label: "Strike it thrice", result: (c, rng, A) => {
        const res = A.fight(["Bell-Summoned Guardian Spirit", A.power() * rng.uniform(0.8, 1.2), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { res.push("The guardian kneels before it dissolves, and the bell drops from its beam — small enough now, somehow, to carry."); return ["Three notes. Something answers."].concat(res, A.giveArtifact("Earth")); }
        return ["Three notes. Something answers."].concat(res);
      } },
    ],
  },
  {
    id: "mirror_lake", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "A mountain lake so still it is called the Mirror of Years. Your reflection in it is older than you — and it is looking back.",
    choices: [
      { label: "Speak to your future self", result: (c, rng, A) => { cap(c, "comprehension", 2); dh(c, 2); return "Your reflection mouths a single word you cannot quite read. It looks tired, and kind, and proud of you. You walk away with a strange, steady courage."; } },
      { label: "Dive into the reflection", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.luck || 0) / 250) { A.qi(0.3); A.happy(4); return "You break the surface of years and come up — gasping — a month later, with a month's cultivation already in your dantian."; } A.heal(-8); A.happy(-4); return "The water is very, very cold and only water. You climb out shivering and embarrassed."; } },
      { label: "Shatter the reflection with a stone", result: (c, rng, A) => { cap(c, "soul", 1); A.happy(-2); return "The lake shatters like glass, then reforms. Your reflection is your own age again. You are not sure you won anything."; } },
    ],
  },
  {
    id: "crimson_eclipse", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "The sun goes red, then black. A crimson eclipse — the hour when demonic qi floods the land. Dogs howl. In the paupers' field outside the town, the earth is stirring.",
    choices: [
      { label: "Shelter the villagers behind your wards", result: (c, rng, A) => { A.karma(7); cap(c, "soul", 1); A.heal(-4); return "You pack forty villagers into the temple and hold a ward over the door all through the eclipse, until your arms shake. Things scratch at the walls. Nothing gets in."; } },
      { label: "Cultivate under the red sun", result: (c, rng, A) => { A.qi(0.35); A.karma(-3); dh(c, -2); return "You sit in the open and breathe in the red light. It is rich and quick and tastes faintly of iron. Your cultivation surges. Your dreams, for a month, are not your own."; } },
      { label: "Hunt the corpses that rise", result: (c, rng, A) => {
        const res = A.fight(["Eclipse-Risen Corpse", A.power() * rng.uniform(0.6, 1.0), (c.realm + 1) * 7, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(4); c.reputation += 2; res.push("You put the dead back in the earth one by one until the sun returns."); }
        return ["You stride into the paupers' field."].concat(res);
      } },
    ],
  },
  {
    id: "wandering_puppeteer", weight: 4, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A wandering puppeteer performs in the market square. His wooden figures dance with uncanny grace — and one of them, a little girl in red, keeps looking at you with eyes that are not painted.",
    choices: [
      { label: "Buy the girl-puppet (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => { A.stones(-40); A.karma(6); cap(c, "soul", 1); return "The puppeteer hesitates far too long before selling. That night you cut the soul-threads binding the puppet, and a little ghost in red bows to you once and goes wherever ghosts go."; } },
      { label: "Expose the soul-thread puppeteer", result: (c, rng, A) => {
        const res = A.fight(["Soul-Thread Puppeteer", A.power() * rng.uniform(0.7, 1.05), (c.realm + 1) * 8, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(8); c.reputation += 3; res.push("His puppets fall limp, and forty small souls rise from them like moths into the dusk."); }
        return ["You call out the truth in front of the whole square."].concat(res);
      } },
      { label: "Enjoy the show", result: (c, rng, A) => { A.happy(3); A.karma(-1); return "It's a wonderful show. You try very hard not to notice the puppet's eyes following you as you leave."; } },
    ],
  },
  {
    id: "sect_library_secret", weight: 5, minRealm: 1, maxRealm: 6, awakened: true,
    cond: c => !!(c.sectKey || c.ownSect),
    text: c => `Shelving scrolls in the ${c.ownSect ? "library of the sect you founded" : "sect library"}, you find a hidden compartment behind a loose board. Inside: a black-lacquered scroll case sealed with an elder's personal mark, decades old.`,
    choices: [
      { label: "Read it in secret", result: (c, rng, A) => { const t = A.learnTech(); A.karma(-2); return t ? `It is a forbidden technique that some elder buried rather than burn. By dawn you have it memorised: ${t}. You put the scroll back exactly as you found it.` : "It is a forbidden technique — but one whose principles you already know. You put it back, faintly disappointed."; } },
      { label: "Report it to the elders", result: (c, rng, A) => { if (c.sectKey) c.contribution = (c.contribution || 0) + 20; if (c.ownSect) c.ownSect.prestige = (c.ownSect.prestige || 0) + 3; A.karma(2); cap(c, "comprehension", 1); return "The elders open it with grave faces and burn it before your eyes. But one of them, afterwards, takes you aside and explains why — and that explanation is worth more than the scroll."; } },
      { label: "Copy it and sell the copy", result: (c, rng, A) => { A.stones(rng.randint(40, 90) * (c.realm + 1)); A.karma(-5); return "A masked buyer in the black market pays handsomely and asks no questions. You try not to wonder what they will do with it."; } },
    ],
  },
  {
    id: "caravan_siege", weight: 5, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A merchant caravan has circled its wagons on the steppe road, and a band of mounted rogue cultivators rides around it, loosing qi-arrows. The caravan master sees you and waves desperately.",
    choices: [
      { label: "Break the siege", result: (c, rng, A) => {
        const res = A.fight(["Steppe Raider Chief", A.power() * rng.uniform(0.65, 1.05), (c.realm + 1) * 8, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(5); A.stones(rng.randint(20, 50) * (c.realm + 1)); c.reputation += 2; res.push("The raiders break and flee. The caravan master pays you from his own strongbox, weeping with relief."); }
        return ["You run straight at the circling riders."].concat(res);
      } },
      { label: "Talk the raiders down", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.charm || 0) / 200) { A.karma(3); c.reputation += 1; cap(c, "charm", 1); return "You walk out between the wagons and the raiders with empty hands and a calm voice. Half an hour later both sides are sharing a fire, and the toll has been agreed at something like fair."; } A.heal(-8); return "The raider chief listens politely, then shoots you in the shoulder. You retreat behind the wagons and hold out until they lose interest."; } },
      { label: "Loot a wagon in the chaos", result: (c, rng, A) => { A.karma(-6); A.stones(rng.randint(15, 35) * (c.realm + 1)); return "While everyone is busy screaming, you slit a wagon's canvas and fill your sleeve. Nobody notices. You notice."; } },
    ],
  },
  {
    id: "drunken_sword_saint", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "A ragged drunk at an inn table is using a chopstick to cut flies out of the air — cleanly, in half. He sees you watching and slaps the table: \"Drinking contest! Win, and I'll show you a trick. Lose, and you pay.\"",
    choices: [
      { label: "Accept the drinking contest", result: (c, rng, A) => { if (rng.random() < 0.35 + (c.constitution || 0) / 250) { const t = A.learnTech(); A.happy(6); return t ? `Twenty jars in, he slumps and you are still sitting. True to his word, with a chopstick and a sigh, he shows you ${t}.` : "Twenty jars in he slumps, and shows you a sword-trick you already know. He seems more embarrassed than you."; } A.stones(-Math.min(c.spiritStones || 0, 20 * (c.realm + 1))); A.heal(-4); return "You wake under the table. Your purse is lighter. The drunk is gone, and every fly in the inn is cut neatly in half."; } },
      { label: "Ask to be his student instead", result: (c, rng, A) => { if (rng.random() < 0.3 + (c.charm || 0) / 300) { cap(c, "comprehension", 2); A.qi(0.15); return "He looks at you for a long time, sober for the first time all night. \"One lesson,\" he says, and draws a single line in spilled wine. You spend a year understanding it."; } A.happy(-2); return "He laughs until he falls off the bench. \"Student! I haven't had a student in three hundred years. Go away.\""; } },
      { label: "Leave him to his flies", result: (c, rng, A) => "You leave him to it. Years later, you will hear his name spoken in the same breath as the realm's great swordsmen, and wish you had stayed for one more drink." },
    ],
  },
  {
    id: "qi_deviation_stranger", weight: 4, minRealm: 2, maxRealm: 6, awakened: true,
    text: () => "By the roadside a young cultivator sits rigid in lotus position, veins black and bulging, qi roaring wildly out of control. Qi deviation (走火入魔). Minutes from death — or madness.",
    choices: [
      { label: "Feed them one of your pills", cond: c => pills(c) >= 1, result: (c, rng, A) => { c.pills -= 1; A.karma(6); const n = A.meet("friend", { affinity: 45 }); return `You force a pill between their teeth and guide its warmth into their dantian. The black veins fade. They weep when they wake. ${n ? n.name : "They"} swear${n ? "s" : ""} never to forget it.`; } },
      { label: "Steady their qi with your own", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.soul || 0) / 250) { A.karma(5); cap(c, "soul", 2); return "You place both palms on their back and become, for an hour, the riverbank their qi needs. It works. You learn more about meridians in that hour than in a year of scriptures."; } A.heal(-12); A.karma(3); return "Their wild qi lashes into your channels. You save their life, but you will be coughing for a month."; } },
      { label: "Pass by — it isn't your karma", result: (c, rng, A) => { A.karma(-3); dh(c, -1); return "You keep walking. Behind you, the screaming stops."; } },
    ],
  },
  {
    id: "thunderstruck_peach", weight: 4, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A spring thunderstorm splits an old peach tree on the hillside. Lightning still crawls along its wood, and its blossoms glow violet. Thunder-struck peach wood is prized by talisman-makers — and storms like this one come twice.",
    choices: [
      { label: "Harvest the lightning wood", result: (c, rng, A) => { if (rng.random() < 0.5) return ["You cut the heart-wood while it still crackles. The lightning bites your fingers but stays in the wood."].concat(A.giveArtifact("Spirit")); A.heal(-6); A.stones(rng.randint(10, 30)); return "A second bolt strikes as you work. You sell the charred scraps to a talisman-maker and nurse your burned hands."; } },
      { label: "Meditate beneath it through the storm", result: (c, rng, A) => { if (rng.random() < 0.5 + (c.constitution || 0) / 300) { A.qi(0.3); cap(c, "constitution", 1); return "The second storm comes. Lightning flows down the tree and through you and into the earth, and in its wake your meridians ring clean as a bell."; } A.heal(-14); return "The second storm comes. It hits you rather harder than the tree. You wake smoking, alive, and somewhat wiser."; } },
      { label: "Eat the violet peaches", result: (c, rng, A) => { A.happy(5); A.heal(4); return "They taste of ozone and honey. Your hair stands on end for a week."; } },
    ],
  },
  {
    id: "fox_spirit_inn", weight: 4, minRealm: 2, maxRealm: 6, awakened: true, minAge: 16,
    text: () => "Lost in the mountains at dusk, you find a beautiful inn where no inn should be. The innkeeper has a laughing voice, golden eyes, and the faint shadow of nine tails when the lamp flickers. \"A guest! Stay. Play dice with me.\"",
    choices: [
      { label: "Play dice (20 stones)", cond: c => (c.spiritStones || 0) >= 20, result: (c, rng, A) => { A.stones(-20); if (rng.random() < 0.3 + (c.luck || 0) / 200) { A.stones(80); cap(c, "luck", 1); return "You win, somehow — and the fox-innkeeper is so delighted to have been beaten that she pays you double and gives you a lucky tail-hair besides."; } A.happy(-2); return "You lose, naturally. Foxes do not lose at dice. She refills your wine anyway and laughs at all your jokes."; } },
      { label: "Charm her with a poem", result: (c, rng, A) => { if (rng.random() < 0.3 + (c.charm || 0) / 200) { cap(c, "charm", 2); A.happy(6); A.qi(0.1); return "Your poem is terrible, but brave. She laughs until her tails show, then breathes a thread of fox-fire into your cup. You wake on a bare hillside, warm, and oddly enlightened."; } A.happy(-3); return "She listens politely, then laughs so hard the inn dissolves. You wake on a bare hillside with a hangover and no inn anywhere."; } },
      { label: "Bow politely and walk on", result: (c, rng, A) => { A.karma(2); dh(c, 1); return "You bow, thank her for her hospitality, and walk on into the dark. Behind you, a disappointed fox sighs. Ahead, the path is clearer than it was."; } },
    ],
  },
  {
    id: "map_seller", weight: 4, minRealm: 1, maxRealm: 5, awakened: true,
    text: () => "A twitchy old man in the market corners you with a map drawn on human skin. \"The Tomb of the Jade Marquis,\" he hisses. \"Only twenty-five stones. I'd go myself, but my knees…\"",
    choices: [
      { label: "Buy the map (25 stones)", cond: c => (c.spiritStones || 0) >= 25, result: (c, rng, A) => { A.stones(-25); const r = rng.random(); if (r < 0.3 + (c.luck || 0) / 400) return ["Against all reason, the map is real. The Jade Marquis's tomb has been looted by a dozen others — but they missed the false wall."].concat(A.giveArtifact("Spirit")); if (r < 0.65) { A.herbs(rng.randint(4, 10)); return "The tomb is long-looted, but its courtyard has gone wild with spirit herbs. Not a total loss."; } A.happy(-4); return "The map leads to a pig farm. The pig farmer has seen this map before. He laughs for a full minute."; } },
      { label: "Read the map over his shoulder and walk away", result: (c, rng, A) => { cap(c, "comprehension", 1); A.karma(-1); return "You memorise the route in a glance and walk off whistling. When you reach the spot, there's another of those maps nailed to a tree, and a sign: CAUGHT YOU."; } },
      { label: "Decline", result: () => "You decline. Tomorrow he will sell it to some eager youth, and someone will learn a lesson." },
    ],
  },

  /* ========== the living world reacts: high-realm & world events ========== */
  {
    id: "world_demon_bounty", weight: 5, minRealm: 4, awakened: true, cooldown: 12,
    cond: c => !!foremostDemon(c),
    text: c => { const d = foremostDemon(c); return `Bounty notices flutter on every sect gate in the province: ${dzName(d)}, a fallen cultivator of the ${d ? E.npcRealmName(d) : "high realms"}, has been feeding on whole villages. Three sects have put a price on the demon's head; none have sent anyone to collect.`; },
    choices: [
      { label: "Hunt the demon down", result: (c, rng, A) => {
        const d = foremostDemon(c);
        const res = A.fight([d ? d.name : "Rampaging Demon", foePower(A, rng, d && d.power, 0.8, 1.35), (c.realm + 1) * 18, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { if (d && E.slayDemon) E.slayDemon(c, d, rng); A.karma(12); c.reputation += 10; A.stones(rng.randint(100, 300) * (c.realm - 2)); A.note(`Collected the bounty on ${d ? d.name : "a demon"}.`); res.push("You carry the demon's head to the nearest sect gate. Three sects pay the bounty, and the villages light lanterns in your name."); }
        else if (c.alive) res.push("The demon escapes into the wastes, wounded — and now it knows your scent.");
        return ["You follow the trail of empty villages."].concat(res);
      } },
      { label: "Ward the villages in its path", result: (c, rng, A) => { A.karma(6); A.heal(-5); cap(c, "soul", 1); return "You spend a season walking from village to village, carving warding-sigils into gateposts until your fingers bleed. The demon passes the province by. No one will ever know what you saved them from."; } },
      { label: "Leave it to the sects", result: (c, rng, A) => { A.karma(-2); return "It is not your bounty. Months later you hear the demon still walks, and the price on its head has doubled."; } },
    ],
  },
  {
    id: "world_genius_challenge", weight: 5, minRealm: 4, awakened: true, cooldown: 12,
    cond: c => !!rivalGenius(c),
    speaker: c => { const g = rivalGenius(c); return g ? g.name : "A Rising Star"; },
    text: c => { const g = rivalGenius(c); return `${dzName(g)} — one of the realm's loose stars, a cultivator of the ${g ? E.npcRealmName(g) : "same realm"} — has posted a public challenge on the Heaven Board pavilion, with your name written in bold strokes beneath it. The realm is watching to see if you answer.`; },
    choices: [
      { label: "Answer the challenge", result: (c, rng, A) => {
        const g = rivalGenius(c);
        const res = A.fight([g ? g.name : "Rising Star", foePower(A, rng, g && g.power, 0.85, 1.3), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { c.reputation += 12; dh(c, 2); if (g) g.power = (g.power || 1) * 0.9; res.push("The Heaven Board's scribes are already re-ordering the names before the dust settles."); }
        else if (c.alive) { c.reputation -= 3; res.push("You walk away beaten but breathing. The Board notes it."); }
        return ["Before a thousand witnesses, you step onto the duelling platform."].concat(res);
      } },
      { label: "Decline with a courteous letter", result: (c, rng, A) => { dh(c, 3); c.reputation -= 2; return "\"The Dao is long,\" you write. \"We will both be stronger in fifty years. Ask me then.\" Some call it cowardice. Those who matter call it wisdom."; } },
      { label: "Invite them to drink instead", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.charm || 0) / 250) { cap(c, "charm", 2); cap(c, "comprehension", 2); c.reputation += 4; return "You send a jar of good wine instead of an answer. They come, suspicious, and stay for three days. You do not fight. You trade insights, and part as something like friends."; } A.happy(-3); return "They pour your wine onto the pavilion floor in front of everyone. The insult will be remembered."; } },
    ],
  },
  {
    id: "sectwar_refugees", weight: 6, minRealm: 4, awakened: true, cooldown: 10,
    cond: c => !!activeWar(c),
    text: c => { const w = activeWar(c); return `War rages between the ${sectShortName(w && w.a)} and the ${sectShortName(w && w.b)}. A column of their outer disciples' families — mortals, children, the old — stumbles into your path, pursued by a war-band that does not much care whose they are.`; },
    choices: [
      { label: "Hold off the pursuing war-band", result: (c, rng, A) => {
        const res = A.fight(["Sect War-Band Captain", A.power() * rng.uniform(0.75, 1.15), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(10); c.reputation += 5; res.push("The war-band breaks on you like surf on a rock. The refugees reach safety."); }
        else if (c.alive) { A.karma(4); res.push("You buy the refugees a head start with your own blood, and slip away when the band loses interest."); }
        return ["You turn to face the war-band alone."].concat(res);
      } },
      { label: "Shelter them in your abode", cond: c => (c.abode || 0) >= 1, result: (c, rng, A) => { A.karma(9); A.herbs(-Math.min(c.herbs || 0, 8)); A.happy(4); return "You open your gates. For a year your abode is full of children's voices and the smell of cooking. Your herb-stores dwindle. You do not mind."; } },
      { label: "Take the able-bodied into your sect", cond: c => !!c.ownSect && (c.ownSect.members || 0) < (D.SECT_CAPACITY[Math.min(D.SECT_CAPACITY.length - 1, c.abode || 0)] || 0), result: (c, rng, A) => { const capSeats = D.SECT_CAPACITY[Math.min(D.SECT_CAPACITY.length - 1, c.abode || 0)] || 0; const room = Math.max(0, capSeats - (c.ownSect.members || 0)); const gain = Math.min(room, rng.randint(4, 10)); c.ownSect.members = (c.ownSect.members || 0) + gain; c.ownSect.prestige = (c.ownSect.prestige || 0) + 2; A.karma(4); return `The strongest of the refugees kneel before the banner of the ${sectName(c)} (+${gain} disciples). The war has made them hard, and grateful. They will make good disciples.`; } },
      { label: "Let them pass — this war is not yours", result: (c, rng, A) => { A.karma(-3); return "You stand aside. The column flows past you. Later, on the wind, you hear the war-band catch up."; } },
    ],
  },
  {
    id: "sectwar_mediator", weight: 4, minRealm: 6, awakened: true, cooldown: 15,
    cond: c => !!activeWar(c) && (c.reputation || 0) >= 30,
    speaker: () => "Twin Envoys",
    text: c => { const w = activeWar(c); return `Two envoys arrive at your door within the same hour — one from the ${sectShortName(w && w.a)}, one from the ${sectShortName(w && w.b)}. Each begs you to take their side in the war. Each eyes the other with murder.`; },
    choices: [
      { label: "Mediate a truce", result: (c, rng, A) => { const w = activeWar(c); if (rng.random() < 0.35 + (c.charm || 0) / 250 + (c.reputation || 0) / 1000) { if (w && E.mediateSectTruce) E.mediateSectTruce(c, w.a, w.b); c.reputation += 15; A.karma(10); dh(c, 3); A.note("Mediated a truce between warring sects."); return "You keep both envoys at your table for nine days. On the tenth, they sign — not peace, but a pause. Thousands who would have died this year will not."; } c.reputation += 2; A.happy(-4); return "You try. Both envoys leave insulted. The war goes on, and now both sides think you favour the other."; } },
      { label: "Back the stronger side for a share of spoils", result: (c, rng, A) => { A.stones(rng.randint(300, 700)); A.karma(-6); c.reputation += 4; return "You lend your name and, once, your sword. The weaker sect breaks within the year. The spoils are generous. The ashes are not your concern."; } },
      { label: "Sell pills to both sides (5 pills)", cond: c => pills(c) >= 5, result: (c, rng, A) => { c.pills -= 5; A.stones(rng.randint(200, 500)); A.karma(-3); return "Healing pills sell at war prices. Both quartermasters pay without haggling. You do not ask which wounded they went to."; } },
    ],
  },
  {
    id: "era_drought_hoarded_spring", weight: 4, minRealm: 5, awakened: true, cooldown: 12,
    cond: c => c.era === "drought",
    text: () => "In the depths of the Spiritual Drought, a great sect has walled off the province's last living spirit-spring and charges a fortune for a single breath beside it. Lesser cultivators are dying of qi-starvation at its gates.",
    choices: [
      { label: "Break the walls open", result: (c, rng, A) => {
        const res = A.fight(["Spring-Warden Elder", A.power() * rng.uniform(0.85, 1.2), (c.realm + 1) * 12, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(12); c.reputation += 8; A.qi(0.3); res.push("The walls come down. A thousand starving cultivators flood to the spring. The sect will hate you. The province will remember."); }
        return ["You walk up to the spring-walls and knock once, very hard."].concat(res);
      } },
      { label: "Pay for a season beside it (200 stones)", cond: c => (c.spiritStones || 0) >= 200, result: (c, rng, A) => { A.stones(-200); A.qi(0.6); return "You pay, and cultivate. The qi is thin but steady. You do not look at the gates on the way in, or on the way out."; } },
      { label: "Open your own abode's vein to the starving", cond: c => (c.abode || 0) >= 2, result: (c, rng, A) => { A.karma(14); c.reputation += 6; A.herbs(-Math.min(c.herbs || 0, 10)); dh(c, 3); return "You open your gates and your spirit-vein to anyone who needs it. Your own cultivation slows to a crawl that year. A hundred lesser cultivators survive the drought because of you."; } },
    ],
  },
  {
    id: "era_demontide_bastion", weight: 4, minRealm: 5, awakened: true, cooldown: 12,
    cond: c => c.era === "demontide",
    text: () => "The Demon Tide breaks against the walled city of Tianshui. Its defenders are mortal soldiers and a handful of Foundation cultivators. They will not last the night without someone of your realm on the wall.",
    choices: [
      { label: "Hold the wall until dawn", result: (c, rng, A) => {
        const res = A.fight(["Demon-Tide Warlord", A.power() * rng.uniform(0.9, 1.3), (c.realm + 1) * 16, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(15); c.reputation += 12; dh(c, 4); A.note("Held the wall of Tianshui through the Demon Tide."); res.push("At dawn the tide recedes. Tianshui stands. They will build you a shrine within the year."); }
        else if (c.alive) { A.karma(6); res.push("You cannot hold the whole wall. But you hold the gate long enough for the city to evacuate by the river."); }
        return ["You climb the wall as the horns begin."].concat(res);
      } },
      { label: "Raise a warding array over the city", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.comprehension || 0) / 250) { A.karma(12); cap(c, "comprehension", 2); c.reputation += 8; return "You pour three days of qi into a great dome of light. The demons batter it until it is cracked like old ice — but it holds."; } A.heal(-16); if (A.wound) A.wound(0.2); A.karma(6); return "Your array breaks at the fourth bell. You hold the breach with your body until the soldiers seal it. You will carry the scars a long time."; } },
      { label: "Evacuate who you can and fall back", result: (c, rng, A) => { A.karma(4); A.happy(-6); return "You carry children out over the river, two at a time, all night. You cannot carry the city."; } },
    ],
  },
  {
    id: "disciple_challenged", weight: 5, minRealm: 4, awakened: true, cooldown: 10,
    cond: c => livingDisciples(c).length >= 1,
    text: c => { const d = livingDisciples(c)[0]; return `A rival master's prodigy publicly challenges your disciple ${d ? d.name : ""} to a duel, mocking your teaching. ${d ? d.name : "Your disciple"} looks to you, fists clenched, waiting for permission.`; },
    choices: [
      { label: "Let them fight their own battle", result: (c, rng, A) => { const d = livingDisciples(c)[0]; if (!d) return "There is no one left to fight."; if (rng.random() < 0.5 + (d.affinity || 0) / 400) { d.power = (d.power || 1) * 1.12; bumpAff(d, 8); c.reputation += 4; return `${d.name} wins — barely, bloodily, gloriously — with a technique you taught them, executed better than you have ever done it. You try to look unsurprised.`; } d.power = (d.power || 1) * 1.04; bumpAff(d, 4); A.happy(-3); return `${d.name} loses, and limps back to you ashamed. You tell them the truth: that they fought well, and that losing well is a lesson too. They train twice as hard that year.`; } },
      { label: "Step in and face the rival master yourself", result: (c, rng, A) => {
        const d = livingDisciples(c)[0];
        const res = A.fight(["Rival Sect Master", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 10, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won && d) { bumpAff(d, 10); c.reputation += 5; res.push(`${d.name} watches the whole duel without blinking.`); }
        return ["\"If you have a quarrel with my teaching,\" you say, \"bring it to the teacher.\""].concat(res);
      } },
      { label: "Forbid the duel", result: (c, rng, A) => { const d = livingDisciples(c)[0]; if (d) bumpAff(d, -6); dh(c, 1); return `${d ? d.name : "Your disciple"} obeys, red-faced. The rival laughs. You explain later that pride is a cheap thing to bleed for. They understand — eventually.`; } },
    ],
  },
  {
    id: "bloodline_descendant", weight: 4, minRealm: 5, minAge: 120, awakened: true, cooldown: 30,
    text: () => "A mortal youth climbs your mountain on bleeding feet and kneels at your door. They carry a cracked jade token you gave your family a century ago. \"Great-great-grandsire,\" they say, \"our clan has fallen on hard times. They say you are still alive.\"",
    choices: [
      { label: "Test their root and take them as a disciple", cond: c => livingDisciples(c).length < 3, result: (c, rng, A) => { const n = A.meet("disciple", { affinity: 60, realm: 0 }); if (n) { n.kin = "Descendant Disciple"; n.learned = n.learned || []; } A.happy(8); A.note("Took a descendant of your bloodline as a disciple."); return `You lay a hand on the youth's brow. Faint, but there: your blood, your root, an echo of you. ${n ? n.name : "They"} weep when you tell them to stand up and fetch water for the morning drills.`; } },
      { label: "Send them home with wealth (100 stones)", cond: c => (c.spiritStones || 0) >= 100, result: (c, rng, A) => { A.stones(-100); A.karma(5); return "You fill a pouch with stones and a letter in your own hand. Your mortal clan will be comfortable for three generations. You do not ask the youth's name. It is easier that way."; } },
      { label: "Turn them away — mortal ties are severed", result: (c, rng, A) => { dh(c, 2); A.happy(-5); A.karma(-2); return "\"I have no family,\" you say, and close the door. Through it you hear them go back down the mountain. You sit very still for a long time."; } },
    ],
  },
  {
    id: "abode_vein_spirit", weight: 4, minRealm: 4, awakened: true, cooldown: 20,
    cond: c => (c.abode || 0) >= 3,
    text: c => { const a = D.abodeAt(c.abode); return `Centuries of your cultivation have soaked into the spirit vein beneath your ${a ? a[1] : "abode"}, and this spring it wakes up. A small, curious voice speaks from the stones: "You've been breathing me for years. What are you for?"`; },
    choices: [
      { label: "Nurture it with herbs (20 herbs)", cond: c => (c.herbs || 0) >= 20, result: (c, rng, A) => { A.herbs(-20); A.qi(0.4); A.karma(4); return "You plant twenty spirit-herbs in a ring and teach the vein-spirit their names. It grows wise and kind, and the qi in your abode thickens like honey."; } },
      { label: "Tap it hard for cultivation", result: (c, rng, A) => { A.qi(0.7); A.karma(-4); if (rng.random() < 0.4) { A.herbs(-Math.min(c.herbs || 0, 6)); return "You drink deep. The vein-spirit squeals, then falls silent, sulking. Your herb fields wither a little that year."; } return "You drink deep. The vein-spirit gasps, then laughs — it has never been so useful before."; } },
      { label: "Make a pact: it guards, you protect", result: (c, rng, A) => { dh(c, 3); cap(c, "soul", 2); A.herbs(rng.randint(5, 12)); return "You swear to defend it, and it swears to warn you of any trespasser. From now on the stones of your abode hum when strangers approach."; } },
    ],
  },
  {
    id: "ascension_guardian", weight: 3, minRealm: 7, awakened: true, cooldown: 25,
    cond: c => !!ascendingElder(c),
    speaker: c => { const e = ascendingElder(c); return e ? e.name : "An Ancient Cultivator"; },
    text: c => { const e = ascendingElder(c); return `${dzName(e)}, one of the realm's eldest powers at the ${e ? E.npcRealmName(e) : "peak"}, sends a crane to your door: "My tribulation comes. Heart-demons will rise with the lightning, and I have no one I trust to guard my back. Will you?"`; },
    choices: [
      { label: "Guard their tribulation", result: (c, rng, A) => {
        const e = ascendingElder(c);
        const res = A.fight(["Tribulation-Drawn Heart Demon", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 18, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { if (e && E.ascendNpc) E.ascendNpc(c, e, rng); A.karma(10); c.reputation += 10; cap(c, "comprehension", 3); res.push("The last bolt falls. The ancient one stands, radiant, and before vanishing upward presses a token into your palm."); return ["Lightning splits the sky."].concat(res, A.giveArtifact("Heaven")); }
        return ["Lightning splits the sky."].concat(res);
      } },
      { label: "Watch the tribulation and learn", result: (c, rng, A) => { cap(c, "comprehension", 4); A.qi(0.3); return "You watch from a safe peak as nine waves of lightning fall. Each one teaches you something about your own coming trial."; } },
      { label: "Rob their cave while they are busy", result: (c, rng, A) => { A.karma(-15); c.reputation -= 8; return ["While heaven's lightning pins them in place, you strip their cave-abode bare. Whether they ascend or die, they will know who did it."].concat(A.giveArtifact("Earth")); } },
    ],
  },
  {
    id: "chronicle_storyteller", weight: 4, minRealm: 5, awakened: true, cooldown: 20,
    cond: c => (c.reputation || 0) >= 40,
    text: c => { const ch = (c.world && c.world.chronicle) || []; const last = ch.length ? ch[ch.length - 1].text : null; return `In a teahouse far from home, a storyteller is reciting the Annals of the realm to a rapt crowd.${last ? ` "${last}"` : ""} Then he moves on to you — and gets nearly every detail spectacularly wrong.`; },
    choices: [
      { label: "Correct him from the back", result: (c, rng, A) => { c.reputation += 3; A.happy(4); return "You stand and correct him. The crowd turns, recognises you, and erupts. The storyteller faints. By evening the corrected story has spread across the city, wilder than before."; } },
      { label: "Pay him to spread the tale (60 stones)", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => { A.stones(-60); c.reputation += 8; cap(c, "charm", 1); return "You slip him sixty stones and a few true details. Within a year, children in four provinces play at being you."; } },
      { label: "Laugh and leave him to it", result: (c, rng, A) => { dh(c, 2); A.happy(6); return "In his version you are nine feet tall and wrestled a dragon. You leave a generous tip and walk out laughing."; } },
    ],
  },

  /* ================== five further branching dialogues ================== */
  {
    id: "dlg_blind_fortuneteller", weight: 4, minAge: 12, cooldown: 25,
    speaker: () => "The Blind Fortune-Teller",
    text: () => "At a crossroads in the rain sits an old woman with grey silk bound over her eyes, three copper coins in her palm. She turns her face to you before you make a sound. \"Ahh. You have a heavy fate, child. Sit. Shall I read it?\"",
    choices: [
      { label: "\"Read my fate.\"", result: (c, rng, A) => ({
        speaker: "The Blind Fortune-Teller",
        text: "She casts the coins. They land on edge, all three. \"Three roads. The long road, the burning road, the empty road. Which one do you hear calling?\"",
        choices: [
          { label: "\"The long road.\"", result: (c, rng, A) => { cap(c, "soul", 1); A.happy(2); return ["\"You will live long enough to regret it,\" she says, \"and long enough to stop regretting it. That is the best any of us can hope for.\""]; } },
          { label: "\"The burning road.\"", result: () => ({
            speaker: "The Blind Fortune-Teller",
            text: "\"Hm. Fire takes a price. I will show you the road's end — if you pay me with a memory.\"",
            choices: [
              { label: "Give her a happy memory", result: (c, rng, A) => { A.happy(-6); cap(c, "luck", 2); return ["She plucks it out of you like a thread from a sleeve — a sunny afternoon, a laugh — and tucks it into her sleeve. \"At the road's end,\" she says, \"is a door. Open it.\" You feel luckier, and cannot remember why you feel sad."]; } },
              { label: "Give her a bitter memory", result: (c, rng, A) => { dh(c, 3); A.happy(4); return ["She takes the bitter memory gently. \"Thank you. I collect these.\" At the road's end, she says, you will be forgiven by someone you have not yet wronged. You feel lighter."]; } },
              { label: "\"Keep your secrets.\"", result: () => ["She laughs, a dry cough of a laugh. \"Clever child. Never pay a fortune-teller in memories.\""] },
            ],
          }) },
          { label: "\"The empty road.\"", result: (c, rng, A) => { cap(c, "comprehension", 2); return ["\"Ah,\" she says, approvingly. \"The road that ends where it began. Most never find it. You might.\""]; } },
        ],
      }) },
      { label: "\"How did you lose your sight?\"", result: () => ({
        speaker: "The Blind Fortune-Teller",
        text: "\"I looked at a fate I should not have looked at.\" She tilts her blind face toward you. \"Yours, child. Sixty years ago.\"",
        choices: [
          { label: "\"Then tell me what you saw.\"", result: (c, rng, A) => { dh(c, 2); cap(c, "soul", 1); return ["She tells you. It takes a long time, and the rain stops partway through. You walk away knowing one thing about your death and three things about your life, and you will never repeat any of them."]; } },
          { label: "\"Then I don't want to know.\"", result: (c, rng, A) => { A.happy(3); return ["\"Good,\" she says. \"That is the right answer. It took me sixty years to learn it.\" She presses one of her copper coins into your hand."]; } },
        ],
      }) },
      { label: "Pay her ten stones for a blessing", cond: c => (c.spiritStones || 0) >= 10, result: (c, rng, A) => { A.stones(-10); cap(c, "luck", 1); A.happy(2); return ["She bites the stone, nods, and draws a sign on your forehead with a wet thumb. \"May you always miss the arrow meant for you.\""]; } },
      { label: "Walk on in the rain", result: () => ["You walk on. Behind you, she calls out softly: \"The third crossroads, child. Turn left.\" You never decide whether you believe her."] },
    ],
  },
  {
    id: "dlg_ghost_bride", weight: 4, minRealm: 2, awakened: true, cooldown: 25,
    speaker: () => "The Ghost Bride",
    text: () => "Mist fills a mountain shrine at midnight. Before its altar kneels a woman in a red wedding robe a hundred years out of fashion, her veil still down. \"Is it you?\" she whispers, not turning. \"Have you come at last?\"",
    choices: [
      { label: "\"Who are you waiting for?\"", result: () => ({
        speaker: "The Ghost Bride",
        text: "\"Liang Shu. A sword cultivator. He went to his sect's trial and promised to come back for our wedding. I have been waiting a long time. Have you seen him?\"",
        choices: [
          { label: "Tell her gently that he must be long dead", result: (c, rng, A) => { A.karma(6); cap(c, "soul", 2); return ["She is quiet for a long time. Then she lifts her veil, and her face is very young. \"I knew,\" she says. \"I only needed someone to say it.\" She bows, and the mist goes out of the shrine like a held breath released."]; } },
          { label: "Promise to carry her ashes to his sect's hall", result: (c, rng, A) => { A.karma(8); c.reputation += 2; return ["You gather the ashes from beneath the altar in a silk pouch. On your road, you find the sect, and Liang Shu's memorial tablet, and set her beside him. That night she visits your dreams to thank you, and leaves her dowry at your feet."].concat(A.giveArtifact("Spirit")); } },
          { label: "Lie — tell her he is on his way", result: (c, rng, A) => { A.karma(-3); A.happy(-2); return ["Her shoulders lift with joy. \"Then I will wait a little longer.\" You leave her there, waiting, and feel the lie follow you down the mountain like a cold draught."]; } },
        ],
      }) },
      { label: "\"I am not him. But I could be useful.\"", result: () => ({
        speaker: "The Ghost Bride",
        text: "She turns. Beneath the veil, her eyes are red lanterns. \"Bind me, then. I will be your blade in the dark. But I must taste the lives of those who wronged me — and you must help me find them.\"",
        choices: [
          { label: "Accept the pact", result: (c, rng, A) => { A.karma(-8); cap(c, "soul", 3); dh(c, -2); A.note("Made a pact with the Ghost Bride."); return ["You prick your finger and touch the blood to her veil. She dissolves into a red thread that winds around your wrist. When you are in danger, it tightens. When you sleep, it whispers names."]; } },
          { label: "Refuse — some debts should not be collected", result: (c, rng, A) => { A.karma(3); dh(c, 2); return ["\"Then you are kinder than he was,\" she says, and turns back to the altar."]; } },
        ],
      }) },
      { label: "Banish her with a talisman", result: (c, rng, A) => {
        const res = A.fight(["Ghost Bride", A.power() * rng.uniform(0.6, 1.0), (c.realm + 1) * 6, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { A.karma(1); res.push("Her veil burns. The shrine is quiet. You are not sure you did a good thing."); }
        else if (c.alive) { A.heal(-6); res.push("She screams, and the mist throws you out of the shrine and down the mountain stairs."); }
        return ["You slap a yellow talisman onto the altar."].concat(res);
      } },
      { label: "Leave incense and slip away", result: (c, rng, A) => { A.karma(2); return ["You light three sticks of incense and leave without a word. Behind you she whispers, \"Thank you, stranger.\""]; } },
    ],
  },
  {
    id: "dlg_wandering_alchemist", weight: 4, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Grandmaster Ash-Sleeve",
    text: () => "A soot-stained old man with singed eyebrows and nine smoking gourds on his belt waves you over to his roadside cauldron. \"You! You have the look of someone with meridians to spare. Want to help advance the alchemical arts?\"",
    choices: [
      { label: "\"What are you selling?\"", cond: c => (c.spiritStones || 0) >= 40, result: () => ({
        speaker: "Grandmaster Ash-Sleeve",
        text: "He uncorks three gourds with a flourish. \"Experimental! Forty stones each. Red, for the body. Blue, for the spirit. And this one — \" it is smoking violently \" — I'm not entirely sure.\"",
        choices: [
          { label: "The red elixir (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => { A.stones(-40); if (rng.random() < 0.7) { cap(c, "constitution", 2); return ["It tastes of iron and cinnamon. Your bones creak, then settle denser. \"Success!\" he crows, writing furiously."]; } A.heal(-8); return ["It tastes of iron and regret. You are sick for three days. \"Data,\" he says happily."]; } },
          { label: "The blue elixir (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => { A.stones(-40); if (rng.random() < 0.7) { cap(c, "soul", 2); return ["It tastes like cold mountain air. Your spiritual sense opens like a flower."]; } A.happy(-5); return ["You hear colours for a week. He calls it a partial success."]; } },
          { label: "The smoking one (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => { A.stones(-40); if (rng.random() < 0.4 + (c.luck || 0) / 300) { A.qi(0.6); return ["It explodes in your mouth like a firework — and then in your dantian. When the smoke clears, your cultivation has jumped. The grandmaster faints from joy."]; } A.heal(-15); A.happy(-4); return ["It explodes in your mouth like a firework. When the smoke clears, you have no eyebrows either. \"Ah,\" he says. \"So that's what it does.\""]; } },
          { label: "\"On second thought…\"", result: () => ["He shrugs and drinks the smoking one himself. Nothing happens. He looks very disappointed."] },
        ],
      }) },
      { label: "Debate the Dao of alchemy", result: () => ({
        speaker: "Grandmaster Ash-Sleeve",
        text: "His eyes light up. \"A theorist! Tell me, then — in the making of a pill, which is master: the furnace, or the flame?\"",
        choices: [
          { label: "\"The furnace. Form shapes the essence.\"", result: (c, rng, A) => { c.alchemySkill = (c.alchemySkill || 0) + 2; cap(c, "comprehension", 1); return ["\"Orthodox!\" he says. \"Boring, but correct. Mostly.\" You argue until midnight, and learn three furnace-tricks."]; } },
          { label: "\"The flame. Fire is change itself.\"", result: (c, rng, A) => { c.alchemySkill = (c.alchemySkill || 0) + 2; A.qi(0.1); return ["\"Heretic!\" he cries happily. \"My kind of heretic.\" He shows you how to breathe a flame hotter. Your eyebrows survive. Barely."]; } },
          { label: "\"Neither. The hand that tends both.\"", result: () => ({
            speaker: "Grandmaster Ash-Sleeve",
            text: "He goes very quiet. \"…My master said that. Seventy years ago. Then he tended his last furnace and walked into it. Do you know why?\"",
            choices: [
              { label: "\"To become the pill.\"", result: (c, rng, A) => { c.alchemySkill = (c.alchemySkill || 0) + 5; cap(c, "comprehension", 3); return ["He stares at you, then bows very low. \"Yes.\" He gives you his master's furnace-notes, singed at the edges, and walks away without his cauldron."]; } },
              { label: "\"I don't know.\"", result: (c, rng, A) => { c.alchemySkill = (c.alchemySkill || 0) + 1; return ["\"Neither do I,\" he says, and for a moment he looks very old. \"Keep asking. That's the whole Dao.\""]; } },
            ],
          }) },
        ],
      }) },
      { label: "Offer herbs for his research (10 herbs)", cond: c => (c.herbs || 0) >= 10, result: (c, rng, A) => { A.herbs(-10); c.pills = pills(c) + 2; c.alchemySkill = (c.alchemySkill || 0) + 2; return ["He seizes your herbs like a starving man and refines them on the spot. Two of the resulting pills are, he admits, \"surprisingly normal.\" He gives them to you."]; } },
      { label: "Back away slowly", result: () => ["You back away. Somewhere behind you a gourd explodes. You do not look back."] },
    ],
  },
  {
    id: "dlg_sword_spirit", weight: 4, minRealm: 4, awakened: true, cooldown: 25,
    speaker: () => "The Sword Spirit",
    text: () => "On an ancient battlefield where nothing grows, a rusted sword stands half-buried in the earth. As you pass, it rings — and a figure of pale steel unfolds from the blade: a sword spirit, its face an empty mirror. \"Cultivator. What is your sword for?\"",
    choices: [
      { label: "\"To protect.\"", result: () => ({
        speaker: "The Sword Spirit",
        text: "\"Then protect this.\" It gestures, and an illusory boulder the size of a palace tumbles down the slope toward an illusory village. \"Quickly.\"",
        choices: [
          { label: "Stand before the village and take the blow", result: (c, rng, A) => { if (rng.random() < 0.45 + (c.constitution || 0) / 250) { cap(c, "constitution", 3); dh(c, 4); return ["You brace, and the boulder breaks on you like a wave on a cliff. The spirit nods slowly. \"A shield is also a sword.\""]; } A.heal(-12); dh(c, 3); return ["The boulder knocks you flat. But it stops. The spirit says, \"Good enough.\""]; } },
          { label: "Cut the boulder in two", result: (c, rng, A) => { if (rng.random() < 0.4 + (c.comprehension || 0) / 250) { const t = A.learnTech(); return [`One stroke. The boulder falls in halves to either side of the village. The spirit laughs, a sound like a bell, and shows you how it would have done it. ${t ? `You learn ${t}.` : "You have seen the technique before — but never so clean."}`]; } A.heal(-8); return ["Your cut goes three-quarters through. The spirit catches the rest with one finger. \"Almost.\""]; } },
        ],
      }) },
      { label: "\"To conquer.\"", result: () => ({
        speaker: "The Sword Spirit",
        text: "The mirror-face reflects you. \"Then conquer me.\"",
        choices: [
          { label: "Duel the sword spirit", result: (c, rng, A) => {
            const res = A.fight(["Ancient Sword Spirit", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 12, "rogue"]);
            const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
            if (won) { res.push("The spirit folds itself back into the blade and the rust falls away. It is yours now."); return ["Steel meets steel."].concat(res, E.acquireArtifact(c, E.randomArtifact(c, rng, "Heaven", { slot: "weapon", element: "Metal" }))); }
            if (c.alive) { A.heal(-6); res.push("\"Not yet,\" the spirit says, and sinks back into the earth."); }
            return ["Steel meets steel."].concat(res);
          } },
          { label: "Kneel — you understand", result: (c, rng, A) => { dh(c, 5); cap(c, "soul", 2); return ["You kneel. \"No one conquers the sword,\" you say. The spirit is silent. Then it bows."]; } },
        ],
      }) },
      { label: "\"I carry no sword.\"", result: () => ({
        speaker: "The Sword Spirit",
        text: "\"Everyone carries a sword. What is yours?\"",
        choices: [
          { label: "\"My fists.\"", result: (c, rng, A) => { cap(c, "constitution", 2); return ["\"Honest,\" the spirit says. \"The oldest sword.\" It teaches you to make a fist that cuts."]; } },
          { label: "\"My heart.\"", result: (c, rng, A) => { dh(c, 6); return ["The spirit is silent for a very long time. Then it slides back into the rusted blade and does not come out again. Somehow you know you have passed."]; } },
        ],
      }) },
      { label: "Leave the blade in the earth", result: () => ["You walk on. The sword rings once behind you — disappointed, or relieved."] },
    ],
  },
  {
    id: "dlg_fallen_patriarch", weight: 4, minRealm: 5, awakened: true, cooldown: 30,
    speaker: () => "The Last Patriarch",
    text: () => "The halls of the Withered Pine Sect stand empty on their mountain, roofs fallen in, training grounds cracked by roots. In the main hall an old man in faded patriarch's robes still sweeps the floor each morning. He looks up at you without surprise. \"A visitor. We have not had one in eighty years.\"",
    choices: [
      { label: "\"What happened here?\"", result: () => ({
        speaker: "The Last Patriarch",
        text: "\"War. Betrayal. The usual things.\" He keeps sweeping. \"The Blood Moon Hall came for our sect-treasure. We burned it rather than give it up. They burned everything else.\"",
        choices: [
          { label: "\"I will avenge your sect.\"", result: (c, rng, A) => { c.reputation += 3; A.karma(2); const n = A.makeNemesis ? A.makeNemesis("avenging the Withered Pine Sect") : null; return [`"Many have said so," he says. "But thank you." You leave with the name of a Blood Moon Hall elder${n ? ` — ${n.name} — who will learn yours soon enough` : ""}.`]; } },
          { label: "\"Why do you stay?\"", result: (c, rng, A) => { cap(c, "soul", 2); dh(c, 3); return ["\"Someone must sweep the floor,\" he says. \"Otherwise it is only ruins. While I sweep, it is still a sect.\""]; } },
        ],
      }) },
      { label: "\"Let your sect live again under my banner.\"", cond: c => !!c.ownSect, result: (c, rng, A) => { c.ownSect.prestige = (c.ownSect.prestige || 0) + 10; c.ownSect.members = (c.ownSect.members || 0) + 3; const n = A.meet("friend", { affinity: 50, realm: Math.max(0, c.realm - 1) }); if (n) n.kin = "Sect Elder"; A.karma(5); return [`He sets down his broom for the first time in eighty years. "I accept." ${n ? n.name : "He"} brings the Withered Pine's remaining manuals and his own long memory to the ${sectName(c)}.`]; } },
      { label: "\"Teach me your sect's arts.\"", result: () => ({
        speaker: "The Last Patriarch",
        text: "\"First answer me. When the halls are empty and the disciples dead, what remains of a sect?\"",
        choices: [
          { label: "\"The Dao it taught.\"", result: (c, rng, A) => { const t = A.learnTech(); return [t ? `He nods. "Then take it." He teaches you ${t}, the last art of the Withered Pine.` : "He nods, and teaches you what he can — nothing you did not already know, but you listen anyway."]; } },
          { label: "\"The people who remember it.\"", result: (c, rng, A) => { A.karma(4); cap(c, "charm", 2); return ["He smiles for the first time. \"Then remember it.\" He tells you every name of every disciple, all afternoon."]; } },
          { label: "\"Nothing. And that is all right.\"", result: (c, rng, A) => { cap(c, "comprehension", 3); dh(c, 3); return ["He sets down the broom. \"Thank you,\" he says. \"I have been waiting eighty years for someone to tell me that.\" The next morning, he is gone."]; } },
        ],
      }) },
      { label: "Leave him to his vigil", result: () => ["You bow and leave him to his sweeping. The sound of the broom follows you all the way down the mountain."] },
    ],
  },

  /* ================== four further multi-year sagas ==================== */

  // — The Spirit-Blight (灵瘟之劫) — a meridian-rotting plague sweeps the towns
  //   and sects; trace its source, pour out your stores to cure it, or drink it.
  {
    id: "plague_start", arc: true, weight: 6, minRealm: 2, minAge: 16, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "plague") === 0,
    speaker: () => "A Feverish Physician",
    text: () => "The wells of three market towns run grey overnight. Within a month the sickness has climbed into the sects: cultivators wake with their meridians mottled like rotten jade, qi leaking from their pores as ash-coloured smoke. The physicians call it the Spirit-Blight. One of them, hollow-eyed, catches your sleeve in the street. \"You still have clean meridians. Help us — or run while you can.\"",
    choices: [
      { label: "Trace the blight to its source", result: (c, rng, A) => { arcSet(c, "plague", 1, { path: "trace" }); cap(c, "soul", 1); return ["You walk the dead wells with your spiritual sense spread thin as gauze, and feel it: every infection flows downhill from somewhere in the marsh country. (The Spirit-Blight begins: follow the rot to its root.)"]; } },
      { label: "Open a clinic and treat the afflicted (10 herbs)", cond: c => (c.herbs || 0) >= 10, result: (c, rng, A) => { A.herbs(-10); A.karma(5); c.reputation += 2; arcSet(c, "plague", 1, { path: "heal" }); return ["You hang a lantern over a borrowed door and start boiling herb-broth. By the first week your hands are stained grey to the wrist; by the second, a queue winds down the street. Not everyone lives. More do than would have. (The Spirit-Blight begins: the sick look to you now.)"]; } },
      { label: "Study the mutating qi — there is power in it", result: (c, rng, A) => { arcSet(c, "plague", 1, { path: "siphon" }); A.karma(-3); A.qi(0.2); return ["You draw a thread of the ash-smoke into a jade vial and study it by lamplight. It is not merely poison. It is qi that has learned to eat other qi — and it is growing. (The Spirit-Blight begins: you have tasted its hunger.)"]; } },
      { label: "Leave the province before it spreads", result: (c, rng, A) => { arcSet(c, "plague", 99); A.karma(-2); A.happy(-3); return ["You pack in the night and take the high road out. Behind you the bells toll for months. You tell yourself there was nothing one cultivator could have done."]; } },
    ],
  },
  {
    id: "plague_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "plague") === 1 && arcYears(c, "plague") >= 2,
    text: c => { const p = arcOf(c, "plague")?.path; return p === "heal" ? "Two years at the clinic. The blight has mutated twice, shrugging off your broths, and the dead are buried in lime pits outside the walls. A child you cured last spring is back in your queue, greyer than before." : p === "siphon" ? "Two years of studying the blight have left a grey stain spreading across your own palm. The mutating qi inside the vial has eaten through the jade. It wants out — or in." : "Two years of tracking bring you to the Ashen Fen, where the reeds have turned to grey glass and a vast toad-thing squats in the mire, breathing out the blight with every croak."; },
    choices: [
      { label: "Descend into the fen and face the source", result: (c, rng, A) => {
        const res = A.fight(["Blight-Mother Toad", A.power() * rng.uniform(0.85, 1.2), (c.realm + 1) * 12, "beast"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { arcSet(c, "plague", 2, { found: true }); c.reputation += 4; res.push("The toad bursts in a cloud of grey spores. Beneath its body, half-buried in the mire, you find what it was guarding: a lotus the colour of ash, blooming from a cracked pill-furnace."); }
        else if (c.alive) { arcSet(c, "plague", 2, { found: false }); A.heal(-10); res.push("You drag yourself out of the fen coughing grey. You saw it, though, behind the beast: a pale lotus, pulsing like a heart."); }
        return ["You wade into the glass reeds, breath held."].concat(res);
      } },
      { label: "Pour your pills into a cure (3 pills)", cond: c => pills(c) >= 3, result: (c, rng, A) => { c.pills -= 3; A.karma(8); c.reputation += 5; arcSet(c, "plague", 2, { cured: true }); return ["You grind your own cultivation pills into the broth, three at a time, until the grey retreats from a whole ward of patients at once. They will not forget it. In their fever-dreams, all of them describe the same thing: a lotus in a fen, blooming ash."]; } },
      { label: "Siphon the blight-qi into your own meridians", result: (c, rng, A) => {
        if (rng.random() < 0.5 + (c.constitution || 0) / 300) { A.qi(0.6); A.karma(-4); arcSet(c, "plague", 2, { tainted: true }); return ["You open your meridians and breathe the blight in. It burns like swallowed embers — then settles, coiled and obedient, feeding your qi instead of eating it. The patients around you wake clearer. You do not tell them why."]; }
        A.heal(-15); if (A.wound) A.wound(0.2); arcSet(c, "plague", 2, { tainted: true }); return ["The blight does not want to be tamed. It tears through your channels for nine days before you can wall it into a corner of your dantian. You live. Something grey lives with you."];
      } },
      { label: "Burn the infected quarter to stop the spread", result: (c, rng, A) => { A.karma(-10); dh(c, -3); arcSet(c, "plague", 2, { burned: true }); return ["You set the fire yourself, at dawn, with the gates barred. The blight stops spreading that day. The ash that rises is not grey at all, but ordinary black. The survivors in the next town bow when you pass, and none of them meet your eyes."]; } },
    ],
  },
  {
    id: "plague_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "plague") === 2 && arcYears(c, "plague") >= 2,
    speaker: () => "The Blight-Lotus",
    text: () => "You find the root of it at last: a lotus of ash-grey petals growing from the shattered furnace of some long-dead alchemist who tried to brew immortality and brewed this instead. Every petal breathes the blight. It turns toward you like a sunflower toward the sun, and in your sea of consciousness you hear it ask, almost politely, to be fed.",
    choices: [
      { label: "Purify the Lotus with your own qi", result: (c, rng, A) => {
        const a = arcOf(c, "plague"); arcSet(c, "plague", 99);
        if (rng.random() < 0.45 + (c.soul || 0) / 300 + (a?.cured ? 0.1 : 0) + (a?.found ? 0.1 : 0)) {
          A.karma(15); c.reputation += 15; dh(c, 6); c.pills = pills(c) + 3; A.note("Purified the Blight-Lotus and ended the Spirit-Blight (灵瘟之劫).");
          return ["You press both palms to the furnace and pour yourself into it — clean qi, the cleanest you have — until the grey petals blush white and close. Across the province, the wells run clear by morning. The physicians send you three pills they had saved for themselves."].concat(E.maybeAwardEpithet(c, rng, { base: 0.35 }));
        }
        A.heal(-16); if (A.wound) A.wound(0.25); A.karma(8); return ["The Lotus fights your purification petal by petal. You win — barely — but it leaves a grey vein in your left arm that aches in cold weather for the rest of your life. The blight is ended. The price was a piece of you."];
      } },
      { label: "Refine the Lotus into medicine (15 herbs)", cond: c => (c.herbs || 0) >= 15, result: (c, rng, A) => {
        A.herbs(-15); arcSet(c, "plague", 99);
        if (rng.random() < 0.4 + (c.alchemySkill || 0) / 200 + (c.comprehension || 0) / 500) { c.pills = pills(c) + 4; cap(c, "constitution", 3); A.qi(0.8); c.alchemySkill = (c.alchemySkill || 0) + 3; A.karma(6); A.note("Refined the Blight-Lotus into a panacea."); return ["You build a cauldron around the living Lotus and cook it for forty-nine days in a bath of fifteen spirit herbs. What comes out is not a poison but its answer: four pills that can cure any rot of the meridians — and quietly strengthen a healthy one."]; }
        c.pills = pills(c) + 1; A.heal(-12); return ["The refinement half-fails. The Lotus dies in the furnace, which is enough to end the plague, but the furnace cracks and gasses you grey for a week. One clouded pill is all you salvage."];
      } },
      { label: "Devour the blight — become its master", result: (c, rng, A) => { arcSet(c, "plague", 99); A.karma(-20); dh(c, -6); A.qi(1.2); cap(c, "soul", 2); A.note("Devoured the Spirit-Blight's heart."); return ["You eat the Lotus. Petal by petal, raw. The blight stops spreading across the province because it has somewhere better to live now: inside you, coiled around your Golden Core like a contented snake. When you are angry, the air around you goes grey."]; } },
    ],
  },

  // — The Shadow Auction (幽冥大拍) — a black-bone invitation to a once-in-fifty-
  //   years underworld auction; outbid or ambush rivals for a sealed casket.
  {
    id: "auctionhouse_start", arc: true, weight: 6, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "auctionhouse") === 0,
    speaker: () => "A Voice from the Bone",
    text: () => "You wake to find a slip of black bone on your pillow that was not there when you slept. When you touch it, it speaks: \"The Netherworld Pavilion opens its doors once in fifty years. Lot Ninety-Nine is a sealed casket from before the First Heaven. Bring wealth. Bring friends. Bring a knife. Two years hence.\"",
    choices: [
      { label: "Hoard capital for the bidding", result: (c, rng, A) => { arcSet(c, "auctionhouse", 1, { path: "bid" }); A.stones(rng.randint(20, 60)); return ["You start selling off things you thought you'd keep forever. Coin is a blade too, if you hold enough of it. (The Shadow Auction begins.)"]; } },
      { label: "Gather allies — and blades", result: (c, rng, A) => { arcSet(c, "auctionhouse", 1, { path: "ambush" }); A.karma(-2); return ["You send quiet messages to people who owe you favours and people who simply like violence. Whoever wins Lot Ninety-Nine will have to carry it home. (The Shadow Auction begins.)"]; } },
      { label: "Burn the bone invitation", result: (c, rng, A) => { arcSet(c, "auctionhouse", 99); dh(c, 2); return ["The bone screams faintly as it burns. Whatever is in that casket, you decide, can be someone else's mistake."]; } },
    ],
  },
  {
    id: "auctionhouse_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "auctionhouse") === 1 && arcYears(c, "auctionhouse") >= 2,
    speaker: () => "The Faceless Auctioneer",
    text: () => "The Netherworld Pavilion floats on a river of black water, lit by ghost-lamps. Masked bidders fill its galleries — demonic patriarchs, sect elders in disguise, things wearing borrowed faces. Lot Ninety-Nine rises on a pillar: a casket of grey stone bound with nine chains. Something inside it knocks, once. \"The bidding opens at four hundred,\" says the faceless auctioneer.",
    choices: [
      { label: "Bid four hundred spirit stones", cond: c => (c.spiritStones || 0) >= 400, result: (c, rng, A) => { A.stones(-400); c.reputation += 4; arcSet(c, "auctionhouse", 2, { won: "bid" }); return ["Your paddle rises. A silence goes around the galleries like a cold draught. No one counters. The auctioneer's faceless head turns toward you, and the casket is yours — and so, you notice, are the eyes of everyone in the room."]; } },
      { label: "Pledge 30 herbs and 3 pills as collateral", cond: c => (c.herbs || 0) >= 30 && pills(c) >= 3, result: (c, rng, A) => { A.herbs(-30); c.pills -= 3; arcSet(c, "auctionhouse", 2, { won: "barter" }); return ["The Pavilion accepts goods as well as coin — at a usurer's discount. Your herbs and pills vanish into a ghost-attendant's sleeve, and the chained casket is carried to your private box."]; } },
      { label: "Let another win — then ambush them on the river", result: (c, rng, A) => {
        A.karma(-6);
        const res = A.fight(["Masked Auction Victor", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 14, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { arcSet(c, "auctionhouse", 2, { won: "ambush" }); res.push("The victor's boat drifts on, empty. The casket sits in the bottom of yours, still knocking."); }
        else if (c.alive) { arcSet(c, "auctionhouse", 99); A.heal(-10); res.push("The victor shrugs off your ambush and vanishes into the black fog with Lot Ninety-Nine. The Shadow Auction is over for you, and you have nothing to show for it but bruises."); }
        return ["You wait at the river's bend with your blades."].concat(res);
      } },
      { label: "Merely watch and learn who bids", result: (c, rng, A) => { arcSet(c, "auctionhouse", 99); cap(c, "comprehension", 2); c.reputation += 1; return ["You keep your paddle in your lap and watch. By the night's end you know which sect is secretly broke, which patriarch is secretly dying, and which elder is secretly a demon. Knowledge is a casket too. Someone else carries Lot Ninety-Nine into the fog."]; } },
    ],
  },
  {
    id: "auctionhouse_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "auctionhouse") === 2 && arcYears(c, "auctionhouse") >= 1,
    speaker: () => "What Wakes in the Casket",
    text: () => "For a year the casket has sat in your quarters, knocking at odd hours. Tonight the ninth chain snaps on its own. The lid slides back an inch, and a voice older than the First Heaven says, very reasonably: \"I have been asleep for a long time. Let me out, and I will be grateful. Keep me in, and I will be patient. Sell me, and I will remember.\"",
    choices: [
      { label: "Open it and bind what wakes", result: (c, rng, A) => {
        arcSet(c, "auctionhouse", 99);
        if (rng.random() < 0.4 + (c.soul || 0) / 300 + (c.daoHeart || 0) / 400) { A.qi(0.8); A.note("Bound the primordial spirit of the Shadow Auction's casket."); return ["You throw back the lid with a binding-seal already burning on your palm. What rises is a primordial spirit, a scrap of the chaos before the world — and it is so astonished to be bound by someone so young that it laughs and agrees. It sleeps now inside a relic in your sleeve, whispering forgotten formulae."].concat(A.giveArtifact("Heaven")); }
        const res = A.fight(["Primordial Casket-Wraith", A.power() * rng.uniform(1.0, 1.3), (c.realm + 1) * 16, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) res.push("The wraith unravels into grey smoke. In the bottom of the empty casket lies what it was wrapped around: a relic of the world before the world.");
        else if (c.alive) { A.heal(-14); res.push("The wraith pours out of the casket and away through the wall, laughing. It will remember you. You were not grateful enough."); return ["Your seal slips."].concat(res); }
        return ["Your seal slips."].concat(res, won ? A.giveArtifact("Earth") : []);
      } },
      { label: "Sell it back to the Pavilion", result: (c, rng, A) => { arcSet(c, "auctionhouse", 99); const g = rng.randint(600, 1200); A.stones(g); A.karma(-2); return [`A ghost-attendant collects the casket within the hour and leaves a heavy pouch: ${g} spirit stones. As the door closes, the casket knocks three times — a slow, deliberate rhythm, like someone memorising a name.`]; } },
      { label: "Seal it forever beneath your abode", cond: c => (c.abode || 0) >= 1, result: (c, rng, A) => { arcSet(c, "auctionhouse", 99); A.karma(6); dh(c, 3); A.herbs(rng.randint(10, 20)); return ["You bury the casket under nine layers of formation-stone beneath your abode and bind it with your own name. It is patient, as promised. Strangely, your herb-fields have never grown so well — as if something below is being very, very polite."]; } },
    ],
  },

  // — The Fallen Clan Heirloom (古族遗脉) — the last heir of a hunted primordial
  //   clan; shield them, seize their vault, or broker a blood-oath peace.
  {
    id: "ancientclan_start", arc: true, weight: 6, minRealm: 4, minAge: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "ancientclan") === 0,
    speaker: () => "The Last Heir",
    text: () => "A bloodied youth staggers onto your path with three great sects' hunting-hounds baying behind. Their blood steams gold in the cold air — the blood of the Xuanhuang, a primordial clan the great sects exterminated two centuries ago for a vault they never found. \"I am the last,\" they gasp. \"They will kill me for what is in my veins.\"",
    choices: [
      { label: "Shield the heir", result: (c, rng, A) => { const n = A.meet("friend", { affinity: 45, realm: Math.max(0, c.realm - 2) }); if (n) { n.kin = "Clan Heir"; n.arcTag = "ancientclan"; } A.karma(5); arcSet(c, "ancientclan", 1, { path: "shield" }); return [`You step between the youth and the hounds. The hunters arrive, see who is standing in the road, and decide — for today — to report back instead. ${n ? n.name : "The heir"} stays at your side. (The Fallen Clan Heirloom begins.)`]; } },
      { label: "Follow them secretly to the hidden vault", result: (c, rng, A) => { A.karma(-3); arcSet(c, "ancientclan", 1, { path: "vault" }); return ["You let the heir run past and follow, wrapped in shadow. Their golden blood leaves a trail any patient cultivator can read — toward a valley where the ley-lines bend strangely. (The Fallen Clan Heirloom begins.)"]; } },
      { label: "Call the hunting sects to parley", result: (c, rng, A) => { const n = A.meet("friend", { affinity: 25, realm: Math.max(0, c.realm - 2) }); if (n) { n.kin = "Clan Heir"; n.arcTag = "ancientclan"; } c.reputation += 3; arcSet(c, "ancientclan", 1, { path: "broker" }); return ["You raise your hand and your voice: \"No blood will be spilled on my road today. Send your elders, and we will talk.\" The hounds sit. The hunters scowl — and send word up the mountains. (The Fallen Clan Heirloom begins.)"]; } },
      { label: "Hand the heir to the sects for the bounty", result: (c, rng, A) => { arcSet(c, "ancientclan", 99); A.stones(300); A.karma(-12); c.reputation += 4; dh(c, -3); return ["You catch the youth by the collar and wait. The sects pay three hundred spirit stones and thank you warmly. The last of the Xuanhuang does not look back at you as they are led away, and that is somehow worse than if they had."]; } },
    ],
  },
  {
    id: "ancientclan_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "ancientclan") === 1 && arcYears(c, "ancientclan") >= 2,
    text: c => { const p = arcOf(c, "ancientclan")?.path; return p === "vault" ? "You stand before the Xuanhuang vault: a door of bronze set into a cliff, sealed with nine blood-locks that only clan blood should open. Hunting-horns sound in the valley behind you — the great sects have followed your trail as you followed the heir's." : p === "broker" ? "Two years of parley in a mountain pavilion. The sect elders want the vault; the heir wants their clan's name restored; everyone wants the other side dead. Tonight, one elder has stopped pretending, and his disciples ring the pavilion with drawn swords." : "Two years hiding the heir. Tonight the great sects come in earnest — a hunting elder of the Golden Core and above, flanked by his disciples, at your very door."; },
    choices: [
      { label: "Stand and fight the sect hunters", result: (c, rng, A) => {
        const res = A.fight(["Great-Sect Hunting Elder", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 12, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { arcSet(c, "ancientclan", 2, { merit: "defended" }); c.reputation += 6; res.push("The hunting elder falls, and his disciples flee down the mountain carrying his name and yours."); }
        else if (c.alive) { arcSet(c, "ancientclan", 2, { merit: "fled" }); A.heal(-12); res.push("You cannot win this, so you run — and take the heir's secret with you, which was the point."); }
        return ["You draw and stand your ground."].concat(res);
      } },
      { label: "Break the vault's blood-locks", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.comprehension || 0) / 300) { arcSet(c, "ancientclan", 2, { merit: "opened" }); cap(c, "comprehension", 2); return ["The blood-locks are formations, and formations are only arguments made of stone. You out-argue all nine. The bronze door swings inward on a hall of gold-veined jade — and an ancestral tablet that opens its eyes."]; }
        A.heal(-10); arcSet(c, "ancientclan", 2, { merit: "cracked" }); return ["The seventh lock bites back, flaying your palm to the bone with golden fire. You force the door by brute qi. Something deep inside the vault wakes up angry."];
      } },
      { label: "Bribe the sect envoys to the table (300 stones)", cond: c => (c.spiritStones || 0) >= 300, result: (c, rng, A) => { A.stones(-300); c.reputation += 5; arcSet(c, "ancientclan", 2, { merit: "table" }); return ["You spread three hundred spirit stones across the parley table like tea-cups. Greed is a language every sect elder speaks fluently. The swords go back into their scabbards — for now — and the talk turns, finally, to terms."]; } },
    ],
  },
  {
    id: "ancientclan_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "ancientclan") === 2 && arcYears(c, "ancientclan") >= 2,
    speaker: () => "The Xuanhuang Ancestral Tablet",
    text: c => { const h = arcNpc(c, "ancientclan"); return `Deep in the Xuanhuang vault, a golden ancestral tablet speaks with the voice of ten thousand dead: "The heirloom is the bloodline itself — a primordial marrow that can make a lineage nigh-immortal. Our last child lives${h ? ` (${h.name})` : ""}. Choose, outsider: restore us, rob us, or make the world swear to let us be."`; },
    choices: [
      { label: "Restore the clan — swear a blood-oath to protect it", result: (c, rng, A) => {
        arcSet(c, "ancientclan", 99); A.karma(12); c.reputation += 10; dh(c, 4);
        const h = arcNpc(c, "ancientclan"); if (h) { bumpAff(h, 30); h.kin = "Sworn Clan Heir"; h.power = (h.power || 1) * 1.5; }
        A.note("Swore a blood-oath to restore the Xuanhuang clan (古族遗脉).");
        return [`You cut your palm and press it to the tablet. Gold and red mingle. ${h ? `${h.name} kneels beside you, weeping, and the` : "The"} vault's doors open to the sky for the first time in two hundred years. In gratitude, the dead lend you a relic of their primordial age.`].concat(A.giveArtifact("Heaven"));
      } },
      { label: "Seize the vault's marrow for yourself", result: (c, rng, A) => {
        arcSet(c, "ancientclan", 99); A.karma(-15); dh(c, -4); A.stones(rng.randint(500, 900)); cap(c, "constitution", 4);
        const h = arcNpc(c, "ancientclan"); if (h) { h.role = "nemesis"; h.affinity = -70; h.grudge = "the theft of their clan's ancestral vault"; }
        A.note("Plundered the Xuanhuang vault.");
        return [`You drink the primordial marrow from its golden basin. It burns down to your bones and remakes them. The tablet goes dark and silent forever.${h ? ` Somewhere outside, ${h.name} feels it happen — and swears an oath of their own.` : ""}`];
      } },
      { label: "Broker a blood-oath peace between clan and sects", result: (c, rng, A) => {
        const m = arcOf(c, "ancientclan")?.merit; arcSet(c, "ancientclan", 99);
        if (rng.random() < 0.45 + (c.charm || 0) / 300 + (m === "table" ? 0.15 : 0)) { c.reputation += 18; sectMerit(c, 8); A.karma(8); A.stones(300); A.note("Brokered the Xuanhuang Blood-Oath Peace."); return ["Under your gaze, three great sect-masters and the last Xuanhuang cut their palms over one bowl. The clan keeps its marrow; the sects receive a share of the vault's lesser treasures and a binding oath of non-aggression. The Blood-Oath of the Golden Vale will be studied in diplomacy halls for a thousand years."].concat(E.maybeAwardEpithet(c, rng, { base: 0.3 })); }
        A.karma(4); A.happy(-4); return ["The oath is sworn, but sullenly, with hands on sword-hilts. It will hold for a generation, perhaps two. That is more peace than the Xuanhuang have had in two hundred years. It is less than you hoped."];
      } },
    ],
  },

  // — The Nine-Layer Star Tower (九层星塔) — a century-cycle trial pagoda rises;
  //   climb illusory floors against living prodigies and ancient projections.
  {
    id: "heavenlytrial_start", arc: true, weight: 6, minRealm: 5, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenlytrial") === 0,
    speaker: () => "The Tower's Herald",
    text: () => "Once a century the Nine-Layer Star Tower rises out of the sea of clouds, a pagoda of starlight whose floors are illusions forged by the dead immortals who built it. Every prodigy of the age converges on it. Whoever carves a name at the summit, the legends say, is remembered by the heavens themselves.",
    choices: [
      { label: "Storm the first three floors at once", result: (c, rng, A) => { arcSet(c, "heavenlytrial", 1, { floor: 3 }); A.qi(0.3); cap(c, "soul", 1); return ["You walk through three illusory worlds in a single night — a drowned city, a burning library, a field of your own childhood — and stand on the third landing as dawn breaks. Prodigies twice your fame are still on the first. (The Nine-Layer Star Tower begins.)"]; } },
      { label: "Study the tower's patterns from outside", result: (c, rng, A) => { arcSet(c, "heavenlytrial", 1, { floor: 1, studied: true }); cap(c, "comprehension", 2); return ["While others rush the gates, you sit on a cloud-peak opposite and watch the tower breathe. Each floor's illusion follows a rhythm, like a poem's metre. By the time you step onto the first landing, you can almost hear the next line. (The Nine-Layer Star Tower begins.)"]; } },
      { label: "Leave the glory to the young", result: (c, rng, A) => { arcSet(c, "heavenlytrial", 99); dh(c, 2); A.happy(2); return ["You watch the tower glitter on the horizon for a season and then sink back into the clouds. Somewhere, a younger cultivator carves their name at the summit. You hope they are kind."]; } },
    ],
  },
  {
    id: "heavenlytrial_trial", arc: true, weight: 20, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenlytrial") === 1 && arcYears(c, "heavenlytrial") >= 1,
    text: c => { const g = rivalGenius(c); return `The middle floors. On the fifth landing, two challengers bar your way: a living prodigy — ${g ? dzName(g) : "a famous young sword-saint"} — who has climbed beside you since the beginning, and the Ancient Projection of a Sword-Immortal ten thousand years dead, its blade made of the tower's own starlight.`; },
    choices: [
      { label: c => { const g = rivalGenius(c); return `Duel the living prodigy${g ? ` (${g.name})` : ""}`; }, result: (c, rng, A) => {
        const g = rivalGenius(c);
        const res = A.fight([g ? g.name : "Prodigy of the Tower", foePower(A, rng, g && g.power, 0.85, 1.25), (c.realm + 1) * 12, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        const f = arcOf(c, "heavenlytrial")?.floor || 1;
        if (won) { arcSet(c, "heavenlytrial", 2, { floor: Math.max(f, 6) }); c.reputation += 8; res.push("The tower's illusions spare the vanquished — your rival wakes at the base, humiliated but alive — and the stair to the sixth floor unrolls at your feet."); }
        else if (c.alive) { arcSet(c, "heavenlytrial", 2, { floor: Math.max(f, 5) }); A.heal(-8); res.push("You lose the duel but not the climb; the tower lets you crawl on, bloodied, by a narrower stair."); }
        return ["Two prodigies of the same age meet on a stair of starlight."].concat(res);
      } },
      { label: "Face the Ancient Projection", result: (c, rng, A) => {
        const a = arcOf(c, "heavenlytrial") || {};
        if (rng.random() < 0.4 + (c.comprehension || 0) / 300 + (a.studied ? 0.15 : 0)) { arcSet(c, "heavenlytrial", 2, { floor: 7 }); cap(c, "comprehension", 3); return ["The projection strikes the same nine forms over and over, a dead man's last lesson on endless repeat. On the ninth repetition you understand it — not to beat it, but to finish it. The projection lowers its blade and bows. You skip a whole floor."]; }
        arcSet(c, "heavenlytrial", 2, { floor: Math.max(a.floor || 1, 4) }); A.heal(-10); return ["The projection's starlight blade cuts you nine times before you understand the first form. You retreat down a floor to heal, and climb again, slower and wiser."];
      } },
      { label: "Swallow 5 pills and force your way up", cond: c => pills(c) >= 5, result: (c, rng, A) => { c.pills -= 5; A.qi(0.4); A.heal(-6); arcSet(c, "heavenlytrial", 2, { floor: 6 }); return ["You swallow five pills at once and let the surge carry you through two illusions without stopping to understand either. It works. It also leaves your meridians singing like over-tightened strings."]; } },
    ],
  },
  {
    id: "heavenlytrial_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenlytrial") === 2 && arcYears(c, "heavenlytrial") >= 1,
    speaker: () => "The Star-Sovereign's Projection",
    text: c => { const f = arcOf(c, "heavenlytrial")?.floor || 5; return `From the ${f}th floor you climb the last stairs to the summit, where the names of a hundred centuries' champions burn in the sky-stone. A final projection waits: the Star-Sovereign who built the tower. "Carve your name," it says, "if you can reach the stone past me."`; },
    choices: [
      { label: "Challenge the Star-Sovereign", result: (c, rng, A) => {
        const f = arcOf(c, "heavenlytrial")?.floor || 5; arcSet(c, "heavenlytrial", 99);
        const res = A.fight(["Star-Sovereign's Projection", A.power() * rng.uniform(1.0, 1.35) * (1 - (f - 4) * 0.03), (c.realm + 1) * 20, "rogue"]);
        const won = c.alive && Array.isArray(res) && res.some(m => /You slay the|Victory|prevail/i.test(m));
        if (won) { c.reputation += 25; dh(c, 5); A.note("Carved your name at the summit of the Nine-Layer Star Tower (九层星塔)."); res.push("The projection dissolves into starlight that settles on your shoulders like a mantle. You carve your name at the very top of the sky-stone, above every champion of a hundred centuries. Across the realm, cultivators look up and see it shining."); return ["You raise your weapon to the architect of the trial."].concat(res, A.giveArtifact("Heaven"), E.maybeAwardEpithet(c, rng, { base: 0.6 })); }
        if (c.alive) { c.reputation += 8; A.heal(-10); res.push(`The Sovereign sets you down gently on the ${f}th floor. Your name is carved there, among the worthy, if not at the summit.`); }
        return ["You raise your weapon to the architect of the trial."].concat(res);
      } },
      { label: "Meditate in the summit's starlight instead", result: (c, rng, A) => { arcSet(c, "heavenlytrial", 99); A.qi(1.0); cap(c, "comprehension", 4); dh(c, 4); return ["You sit down cross-legged before the Sovereign and close your eyes. It is quiet for a long time. Then the projection sits too. For seven days the starlight teaches you what it taught its maker. You descend with no name carved, and you do not mind at all."]; } },
      { label: "Carve your name on your own floor and descend", result: (c, rng, A) => { const f = arcOf(c, "heavenlytrial")?.floor || 5; arcSet(c, "heavenlytrial", 99); A.karma(5); c.reputation += 4 + f * 2; A.happy(6); return [`You bow to the Sovereign, walk back down to the ${f}th floor, and carve your name there in neat, honest strokes. It is the floor you earned. A young climber watching from below decides, that day, that honesty is also a kind of summit.`]; } },
    ],
  },

  /* =========================================================================
   * WAVE 3: LIVING COSMOS REACTIVE EVENTS (盛会·灵脉·阵道·器灵·天机·因果·世家·丹毒·易物·道统)
   * ========================================================================= */

  // --- #1 Grand Gatherings (盛会) ---
  {
    id: "w3_auction_road_ambush", weight: 7, minRealm: 2, awakened: true, cooldown: 14,
    cond: c => !!(c.pendingAuctionAmbush || E.gatheringAtLoc?.(c, c.location, "auction") || (E.activeGatherings?.(c) || []).some(g => g.type === "auction")),
    speaker: c => {
      const n = c.pendingAuctionAmbush ? npcById(c, c.pendingAuctionAmbush.nid) : null;
      return n ? dzName(n) : "The Outbid Bidder in the Bamboo";
    },
    text: c => {
      const amb = c.pendingAuctionAmbush;
      const n = amb ? npcById(c, amb.nid) : null;
      const item = amb?.key ? (E.artifactMeta?.(c, amb.key)?.[1] || D.ARTIFACT_BY_KEY?.[amb.key]?.[1] || "your newly won lot") : "the treasure won beneath the Grand Auction lanterns";
      return `Ten li past the city gate, the bamboo grove falls unnaturally still. Not a cicada sings. Three shadows drop from the canopy, blocking the wet flagstone road — led by ${n ? dzName(n) : "a silk-sleeved bidder whose paddle fell one bid short at the Ten-Year Grand Auction (万宝拍卖会)"}. Their fingers curl over an unsheathed saber. "The auction hall keeps the peace," they murmur, eyes fixed on your sleeve. "This road does not. Hand over ${item}, Fellow Daoist, and walk away whole."`;
    },
    choices: [
      { label: "Draw your weapon — settle it in the bamboo", result: (c, rng, A) => {
        const amb = c.pendingAuctionAmbush;
        const n = amb ? npcById(c, amb.nid) : null;
        if (c.pendingAuctionAmbush) c.pendingAuctionAmbush = null;
        const foeName = n ? n.name : "Outbid Auction Stalker";
        const res = A.fight ? A.fight([foeName, foePower(A, rng, n?.power, 0.8, 1.18), (c.realm + 1) * 10, "rogue"]) : ["Steel flashes in the mist and you prevail."];
        if (fightWon(c, res)) {
          const spoils = rng.randint(45, 110) * Math.max(1, c.realm);
          A.stones(spoils); c.reputation += 5;
          if (n && E.alertNpcFeud) E.alertNpcFeud(c, n);
          res.push(`Severed bamboo stalks rain down around you. You claim ${spoils} spirit stones from their pouch; word of the failed road-ambush teaches the market to respect your blade.`);
        } else if (c.alive) {
          A.heal(-8);
          res.push("You break through their encirclement in a spray of splinters, clutching your goods while blood drips down your cuff.");
        }
        return ["\"You bid with stones in the hall,\" you answer coldly, \"and with your neck on the road.\""].concat(res);
      } },
      { label: "Trigger a counter-array hidden along your hem", cond: c => (c.arraySkill || 0) >= 15, result: (c, rng, A) => {
        if (c.pendingAuctionAmbush) c.pendingAuctionAmbush = null;
        if (rng.random() < 0.45 + (c.arraySkill || 0) / 140) {
          bumpArray(c, 3); c.reputation += 4; A.stones(rng.randint(40, 90));
          return ["You flick three jade array-pins into the mud before they finish speaking. A crackling net of golden lines snaps shut across the grove, tangling their sleeves while you stroll past unhurried. They drop a purse in their scramble to cut free. (Formation mastery rises.)"];
        }
        A.heal(-6); bumpArray(c, 1);
        return ["Their lead blade shatters one of your pins mid-flight. The half-formed ward still buys you a breath of blinding mist — enough to vanish down the ridge with only a grazing cut."];
      } },
      { label: "Invoke Grand Auction etiquette and pay hush-stones (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        if (c.pendingAuctionAmbush) c.pendingAuctionAmbush = null;
        A.stones(-80); cap(c, "charm", 1); A.happy(-2);
        return ["You toss eighty spirit stones onto a mossy boulder — neither surrender nor insult, merely tea-money for wounded pride. The bidder weighs the pouch, smiles sourly, and melts back into the bamboo. A wise traveler knows when coin is cheaper than blood."];
      } },
    ],
  },
  {
    id: "w3_centennial_ruin_rival", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    cond: c => !!(E.gatheringAtLoc?.(c, c.location, "secret_opening") || (E.centennialDelveRivals?.(c)?.length) || (E.activeGatherings?.(c) || []).some(g => g.type === "secret_opening")),
    speaker: c => {
      const r = E.centennialDelveRivals?.(c)?.[0] || rivalGenius(c);
      return r ? dzName(r) : "A Prodigy of the Centennial Delve";
    },
    text: c => {
      const r = E.centennialDelveRivals?.(c)?.[0] || rivalGenius(c);
      return `Deep inside the Centennial Secret Realm (古秘境), starlight leaks through a cracked dome onto a dry jade pool. At its center rests a single bronze censer still trailing pale immortal smoke. Footsteps echo from the opposite archway: ${r ? dzName(r) : "a Heaven Board rival in dust-streaked brocade"} steps into the chamber at the exact same heartbeat. Neither of you reached the censer first — and the outer ceiling is already groaning.`;
    },
    choices: [
      { label: "Contest the bronze censer by force", result: (c, rng, A) => {
        const r = E.centennialDelveRivals?.(c)?.[0] || rivalGenius(c);
        const res = A.fight ? A.fight([r ? r.name : "Secret Realm Rival", foePower(A, rng, r?.power, 0.85, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Your qi clashes beneath the falling masonry."];
        if (fightWon(c, res)) {
          c.reputation += 6; bumpDaoInsight(c, 12);
          if (r && E.alertNpcFeud) E.alertNpcFeud(c, r);
          const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
          res.push(`You drive them back through the archway and claim the censer before the dome collapses — discovering a sealed ${sp.name} (${sp.cn}) and wisps of ancient Dao-smoke within.`);
          return ["\"In a secret realm, the sharpest sword reads the inscription first.\""].concat(res, A.giveArtifact ? A.giveArtifact(c.realm >= 5 ? "Heaven" : "Earth") : []);
        }
        if (c.alive) { A.heal(-9); res.push("Falling slate separates you both; you retreat empty-handed with ash in your lungs."); }
        return ["Steel answers steel beneath the cracking dome."].concat(res);
      } },
      { label: "Propose a temporary pact to crack the inner vault together", result: (c, rng, A) => {
        const r = E.centennialDelveRivals?.(c)?.[0] || rivalGenius(c);
        if (rng.random() < 0.5 + (c.charm || 0) / 300) {
          if (r && E.grantFavor) E.grantFavor(c, r, 1);
          else if (r) r.favor = (r.favor || 0) + 1;
          A.herbs(rng.randint(6, 14)); A.stones(rng.randint(80, 160)); bumpDaoInsight(c, 10);
          return [`${r ? r.name : "Your rival"} studies your eyes, then laughs and sheaths their blade. Together you pry open the recessed vault beneath the pool before the ceiling drops, splitting ancient spirit herbs and stones evenly. They nod at the exit: an unspoken favor (人情) now links you both.`];
        }
        A.heal(-6); A.stones(rng.randint(25, 60));
        return [`${r ? r.name : "Your rival"} agrees — then shoves a loose pillar across your path the moment the lid lifts! You snatch a handful of stones and vault clear, wiser about truces made in dark ruins.`];
      } },
      { label: "Read the ruin's side-prohibition and slip to the hidden niche", result: (c, rng, A) => {
        if (rng.random() < 0.35 + (c.arraySkill || 0) / 140 + (c.comprehension || 0) / 400) {
          bumpArray(c, 4); A.qi(0.35); cap(c, "comprehension", 1);
          return ["While your rival eyes the censer, you notice the broken formation lines on the plinth. You step cleanly through a hair-thin gap in the prohibition and lift the true prize — an untouched cultivation jade slip hidden behind the false altar — before slipping out unseen."];
        }
        A.heal(-7);
        return ["A dormant lightning rune bites your fingertips as you probe the wall. You pull back singed while your rival runs off with the censer."];
      } },
    ],
  },
  {
    id: "w3_dao_debate_plaza", weight: 7, minRealm: 2, awakened: true, cooldown: 14,
    cond: c => !!(E.gatheringAtLoc?.(c, c.location, "dao_debate") || (E.activeGatherings?.(c) || []).some(g => g.type === "dao_debate")),
    speaker: c => {
      const e = rivalElderNpc(c);
      return e ? dzName(e) : "The White-Browed Debate Moderator";
    },
    text: c => {
      const e = rivalElderNpc(c);
      return `Silk banners snap above the marble terrace of the Dao Debate & Sword Assembly (论道大会). Hundreds of cultivators sit cross-legged around the central bronze bell, incense smoke coiling between them like pale dragons. Suddenly ${e ? dzName(e) : "a proud senior scholar in craneskin robes"} rises and points a folding fan squarely at your brow: "Younger Daoist — you carry a bold aura. Tell this assembly: does a cultivator bend to Heaven's Mandate (天命), or steal from it?"`;
    },
    choices: [
      { label: "\"Cultivation IS theft — we steal longevity from an indifferent sky.\"", result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.comprehension || 0) / 260 + (c.daoHeart || 0) / 400) {
          bumpDaoInsight(c, 22); c.reputation += 8; dh(c, 3); cap(c, "comprehension", 2);
          const wall = satisfyWallSafe(c, "dao_debate_epiphany");
          return ["Your voice rings against the bronze bell until it hums in sympathy. Orthodox elders frown while sword-cultivators strike their scabbards in roaring approval. Even your challenger inclines their head: \"Sharp edge. Unapologetic Dao.\"", ...wall];
        }
        bumpDaoInsight(c, 8); dh(c, 1);
        return ["Two elders pick apart your metaphors with merciless scripture citations, yet their rebuttals strike sparks against your own thoughts. You leave the plaza humbler, and sharper."];
      } },
      { label: "\"Neither — we are Heaven learning to see itself.\"", result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.soul || 0) / 260 + (c.charm || 0) / 350) {
          bumpDaoInsight(c, 24); c.reputation += 7; A.karma(5); cap(c, "soul", 2);
          const wall = satisfyWallSafe(c, "dao_debate_epiphany");
          return ["A hush falls over the marble terrace. Incense smoke curls straight upward as if listening. The moderator strikes the bell once — a clear, lingering tone — and gifts you a scroll of assembly annotations.", ...wall];
        }
        bumpDaoInsight(c, 10); A.happy(2);
        return ["A few listeners murmur in admiration; others dismiss it as empty mysticism. Still, turning the phrase over in the silence after the bell deepens your poise."];
      } },
      { label: "Answer with half a sword-form instead of words", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Assembly Challenger", A.power() * rng.uniform(0.75, 1.12), (c.realm + 1) * 10, "rogue"]) : ["You exchange three crisp bouts beneath the bell."];
        if (fightWon(c, res)) {
          c.reputation += 9; bumpDaoInsight(c, 18);
          const wall = satisfyWallSafe(c, "dao_debate_epiphany");
          res.push("You halt your edge an inch from their sleeve, scattering three incense sticks cleanly in midair. The entire plaza erupts in applause.");
          return ["\"Words bend,\" you say, stepping into the chalk circle. \"Let steel speak.\""].concat(res, wall);
        }
        if (c.alive) { A.heal(-6); bumpDaoInsight(c, 10); res.push("Your opponent parries cleanly and bows. Even in defeat, the clash clarifies a kink in your stance."); }
        return ["You step into the chalk circle."].concat(res);
      } },
    ],
  },

  // --- #2 Living Geography (灵脉·动荡·势力版图) ---
  {
    id: "w3_spirit_vein_omen", weight: 6, minRealm: 1, awakened: true, cooldown: 15,
    cond: c => !!curLoc(c),
    text: c => {
      const loc = curLoc(c);
      const grade = World.veinGradeOf?.(loc) || loc?.vein || 2;
      const vInfo = D.spiritVeinAt?.(grade) || [grade, "Spirit Vein", "灵脉"];
      return grade >= 4
        ? `At dusk around ${locName(c)}, dew beads turn luminous blue and wild cranes circle a dry gully seven times without landing. Beneath your boots, the ${vInfo[1]} (${vInfo[2]}) is surging — earth-qi roaring like a spring thaw through deep limestone.`
        : `Across the hills of ${locName(c)}, the pine needles have yellowed out of season and the wells run faintly brackish. You press your palm to the bedrock and feel the ${vInfo[1]} (${vInfo[2]}) shuddering — its pulse thin, fractured by distant wars and reckless tapping.`;
    },
    choices: [
      { label: "Pin the earth-vein with geomantic stakes (50 stones)", cond: c => (c.spiritStones || 0) >= 50, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-50);
        if (rng.random() < 0.45 + (c.arraySkill || 0) / 140) {
          shiftVeinSafe(loc, 1); shiftProsperitySafe(loc, 5); World.syncLocation?.(c);
          bumpArray(c, 3); A.karma(6); c.reputation += 4;
          return [`You drive nine inscribed jade stakes along the ridge until the ground hums like a tuned zither. By morning, spring mist rises fresh over ${locName(c)} — the spirit vein (灵脉) stabilizes and rises a grade.`];
        }
        bumpArray(c, 2); A.karma(2);
        return [`The subterranean current resists your pins, snapping two stakes in half. Still, your array slows the tremor before it can rupture the valley.`];
      } },
      { label: "Drink deeply from the exposed vein-marrow", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.qi(rng.uniform(0.45, 0.75)); A.karma(-7);
        shiftVeinSafe(loc, -1); shiftUnrestSafe(loc, 6); World.syncLocation?.(c);
        return [`You sit cross-legged over the fissure and draw a cyclone of raw earth-qi straight into your dantian. Your meridians sing with sudden fullness — while behind you the grass turns dry as straw and the local spirit vein dims a grade.`];
      } },
      { label: "Sit quietly and map the vein's tidal breath", result: (c, rng, A) => {
        cap(c, "comprehension", 2); bumpDaoInsight(c, 12); bumpArray(c, 2);
        return ["You take nothing from the earth and force nothing upon it. Watching the rise and ebb of qi through stone teaches you how mountains breathe across centuries."];
      } },
    ],
  },
  {
    id: "w3_unrest_refugee_caravan", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    cond: c => (curLoc(c)?.unrest || 0) >= 35,
    text: c => `Rain turns the cart-ruts outside ${locName(c)} to ochre mud. A ragged column of handcarts and soot-stained refugees — mortal farmers beside bruised Qi-Refining rogues — crawls along the ridge, fleeing raiders and sect skirmishes. Half a li back, torchlight bobs through the cedar trees where mounted bandits are closing in.`,
    choices: [
      { label: "Turn back the raiders and escort the caravan to safety", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Border Raider Captain", A.power() * rng.uniform(0.65, 1.0), (c.realm + 1) * 8, "rogue"]) : ["You scatter the raiders into the rain."];
        if (fightWon(c, res)) {
          shiftUnrestSafe(loc, -12); shiftProsperitySafe(loc, 4); World.syncLocation?.(c);
          A.karma(10); c.reputation += 6; A.happy(6);
          const wall = satisfyWallSafe(c, "mortal_tempering");
          res.push(`The bandit torches vanish into the fog. An old woman presses a warm sweet-potato into your palm with trembling hands; for a breath, the distance between immortal and mortal feels very small.`);
          return ["You plant yourself across the muddy pass as the torches draw near."].concat(res, wall);
        }
        if (c.alive) { A.heal(-8); A.karma(4); res.push("You take a gash across the ribs, yet hold the bridge long enough for the last handcart to clear the bend."); }
        return ["You step into the rain to meet the riders."].concat(res);
      } },
      { label: "Leave herbs and dry rations beside the lead wagon (6 herbs)", cond: c => (c.herbs || 0) >= 6, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.herbs(-6); A.karma(8); A.happy(5); shiftUnrestSafe(loc, -6); World.syncLocation?.(c);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You boil a cauldron of cleansing decoction under a tarpaulin and press bundles of spirit-herbs into the elders' hands. Fever breaks before midnight; by dawn the caravan moves on with steadier steps.", ...wall];
      } },
      { label: "Exact a 'protection toll' from the wealthiest carts", result: (c, rng, A) => {
        const loc = curLoc(c);
        const g = rng.randint(40, 100) * Math.max(1, Math.min(4, c.realm));
        A.stones(g); A.karma(-12); dh(c, -2); shiftUnrestSafe(loc, 8); shiftProsperitySafe(loc, -5); World.syncLocation?.(c);
        return [`Your cultivation pressure pins the merchants in the mud until they hand over ${g} spirit stones' worth of hidden jade. The raiders still come at dusk — only now the caravan has even less to bargain with.`];
      } },
    ],
  },
  {
    id: "w3_sect_border_patrol", weight: 6, minRealm: 1, awakened: true, cooldown: 14,
    cond: c => { const l = curLoc(c); return !!(l && l.controlSect && l.controlSect !== "own" && l.controlSect !== c.sectKey); },
    speaker: c => `Patrol Captain of the ${sectShortName(curLoc(c)?.controlSect)}`,
    text: c => {
      const sect = sectShortName(curLoc(c)?.controlSect);
      return `Four flying swords whine overhead and drop in a crisp crescent around a moss-carved boundary stele outside ${locName(c)}. Cultivators in the livery of the ${sect} fan out with bronze inspection tallies raised. "These hills answer to the ${sect}," their captain says coolly, eyes sweeping your storage pouch. "Outsiders register their passage — and pay the mountain transit tithe."`;
    },
    choices: [
      { label: "Pay the transit tithe cleanly (45 stones)", cond: c => (c.spiritStones || 0) >= 45, result: (c, rng, A) => {
        A.stones(-45); c.reputation += 1;
        return [`You count out forty-five spirit stones onto the captain's palm. He stamps a vermilion pass-mark on your sleeve and steps aside with a perfunctory bow. Orderly, expensive, and quiet.`];
      } },
      { label: "Release a sliver of your realm aura and stand your ground", result: (c, rng, A) => {
        if (rng.random() < 0.35 + (c.realm || 0) * 0.08 + (c.reputation || 0) / 300) {
          c.reputation += 4; dh(c, 2);
          return ["Frost crackles across the boundary stele as your aura unfurls. The captain's flying sword shivers in its sheath; he swallows hard, folds his fists in a deep salute, and waves his patrol back into the clouds without another word."];
        }
        A.stones(-Math.min(c.spiritStones || 0, 60)); A.happy(-4);
        return ["The captain doesn't flinch — he signals a hidden elder perched in the pines. Outnumbered, you pay a steeper fine and swallow the slight."];
      } },
      { label: "Break through their encirclement by force", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight([`${sectShortName(loc?.controlSect)} Patrol Captain`, A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 10, "rogue"]) : ["You shatter their sword-formation."];
        if (fightWon(c, res)) {
          shiftUnrestSafe(loc, 8); World.syncLocation?.(c);
          A.stones(rng.randint(50, 120)); c.reputation += 5; A.karma(-3);
          res.push("You snap their bronze tally in half and leave it wedged in the boundary stele. Their sect will remember your face.");
        } else if (c.alive) { A.heal(-10); res.push("Their formation drives you off the main road into the brambles, ribs aching."); }
        return ["\"Roads belong to the feet that walk them.\""].concat(res);
      } },
    ],
  },

  // --- #3 Formation Arrays & Geomancy (阵法与风水) ---
  {
    id: "w3_ancient_geomantic_array", weight: 6, minRealm: 1, awakened: true, cooldown: 14,
    text: c => `In a wind-scoured gorge near ${locName(c)}, you stumble upon nine sunken basalt pillars arranged in a broken Eight-Trigrams pattern (八卦残阵). Two pillars have tilted from an ancient quake, trapping a humming knot of pale earth-qi in the dead center where wild spirit-moss glows like lantern glass.`,
    choices: [
      { label: "Realign the Nine-Palace array-eye by geomantic art", result: (c, rng, A) => {
        if (rng.random() < 0.35 + (c.arraySkill || 0) / 115 + (c.comprehension || 0) / 380) {
          const sk = bumpArray(c, rng.randint(5, 8)); A.qi(0.35); A.herbs(rng.randint(5, 11));
          const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
          return [`You shift the Kun and Gen stones half a cun to the east. The entire gorge sighs like a drawn bowstring released — the ancient formation snaps into luminous harmony, expelling a cache of spirit herbs and a pristine ${sp.name} (${sp.cn}) from the unlocked centerpiece! (Formation mastery ${sk}/100.)`];
        }
        bumpArray(c, 2); A.heal(-7);
        return ["You misjudge the seventh node by a hair. A pale arc of earth-lightning lashes your knuckles before the array settles back into silence. Even failure leaves crisp geomantic lines etched in your memory."];
      } },
      { label: "Pry loose the spirit-jade core stones directly", result: (c, rng, A) => {
        const g = rng.randint(45, 110); A.stones(g); A.karma(-2);
        if (rng.random() < 0.4) { A.heal(-8); return [`You shatter the central socket and pocket ${g} spirit stones' worth of jade cores — taking a sharp shock of rebounding qi across your forearms as the ancient array dies forever.`]; }
        return [`You pry out ${g} spirit stones' worth of weathered array-jade cleanly before the remnant qi dissipates into the wind.`];
      } },
      { label: "Rub the pillar inscriptions onto jade slips to study", result: (c, rng, A) => {
        const sk = bumpArray(c, rng.randint(3, 5)); cap(c, "comprehension", 1);
        return [`You spend three days tracing every hairline glyph with charcoal and spirit-sense. The array remains sealed, yet its old master's brushwork in Formation Dao (阵道) is now yours. (Formation mastery ${sk}/100.)`];
      } },
    ],
  },
  {
    id: "w3_ruin_ward_inversion", weight: 6, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => { const l = curLoc(c); return (c.arraySkill || 0) >= 10 || !!(l && (l.type === "ruin" || l.type === "sanctum" || l.type === "frontier")); },
    text: () => "Stepping across a threshold of carved green bronze, you hear a faint metallic click beneath your boot. Scarlet sword-light cages the corridor — an intact ancient killing-ward (古杀阵)! Yet as the crimson runes wheel overhead, you spot the hairline flaw where its reversed formation-eye (阵眼) pulses once every three heartbeats.",
    choices: [
      { label: "Invert the formation-eye to turn the ward inside out", result: (c, rng, A) => {
        const ok = E.disarmRuinHazard ? E.disarmRuinHazard(c, rng, 32) : (rng.random() < clampN(((c.arraySkill || 0) + 15) / 100, 0.12, 0.92));
        if (ok) {
          const sk = bumpArray(c, rng.randint(6, 10)); A.stones(rng.randint(80, 170)); bumpDaoInsight(c, 12);
          return [`On the third heartbeat you drive a needle of qi straight through the inverted eye. The scarlet blades fold inward like a closing lotus, uncovering the builder's sealed treasury alcove behind the wall! (Formation mastery ${sk}/100.)`, ...(A.giveArtifact ? A.giveArtifact(c.realm >= 4 ? "Earth" : "Spirit") : [])];
        }
        bumpArray(c, 2); A.heal(-12);
        return ["Your timing slips by a fraction of a breath. Crimson sword-light slices through your sleeve before you dive clear of the threshold, nursing scorched ribs — yet you saw how the eye turns."];
      } },
      { label: "Shatter the scarlet cage with sheer cultivation force", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.constitution || 0) / 260 + (c.realm || 0) * 0.04) {
          A.stones(rng.randint(60, 130)); cap(c, "constitution", 2);
          return ["You roar and drive both palms straight through the converging blades. The ancient bronze lintel cracks in half; the ward dies in a shower of sparks, leaving the inner shelf open to you."];
        }
        A.heal(-16);
        const scar = rng.random() < 0.45 ? inflictScarSafe(c, "meridian_tear") : [];
        return ["The killing-ward answers brute force with tenfold edge. You stagger out of the corridor drenched in sweat and blood, meridians screaming.", ...scar];
      } },
      { label: "Step cleanly back through the three-beat breath-gap", result: (c, rng, A) => {
        const sk = bumpArray(c, 2); dh(c, 1);
        return [`You count the pulse, exhale, and glide backwards out of the bronze frame untouched. Knowing when a ward is not worth your blood is half of Formation Dao (阵道). (Formation mastery ${sk}/100.)`];
      } },
    ],
  },

  // --- #4 Artifact Forging & Weapon Spirits (炼器与器灵) ---
  {
    id: "w3_midnight_forging_epiphany", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    cond: c => (c.artifacts?.length || 0) > 0 || !!c.natalTreasure || Object.values(c.specialties || {}).some(v => v > 0),
    text: c => `At the third watch of a windless night, the brazier beside your meditation mat gutters from orange to clear lotus-blue. Listening to the faint ring of ${natalArtifactName(c)} cooling in the dark, a sudden insight into Artificing (炼器) strikes you like a hammer on hot steel: metal is not dead stone, only slow-flowing qi waiting for the right cadence.`,
    choices: [
      { label: "Temper your finest treasure in the fleeting blue flame (5 herbs)", cond: c => (c.herbs || 0) >= 5 && !!natalArtifactKey(c), result: (c, rng, A) => {
        A.herbs(-5);
        const key = natalArtifactKey(c);
        c.refinement = c.refinement || {};
        c.refinement[key] = (c.refinement[key] || 0) + 1;
        if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 10, 0, 100);
        cap(c, "comprehension", 1);
        return [`You draw ${natalArtifactName(c)} through the blue lotus-fire nine times, sprinkling powdered spirit-herbs with every pass. When dawn silvers the shutters, its spirit-grain gleams clearer and sharper than before. (+1 refinement to ${natalArtifactName(c)}.)`];
      } },
      { label: "Record the forging cadence and distill stray ore", result: (c, rng, A) => {
        cap(c, "comprehension", 2); bumpDaoInsight(c, 10);
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        return [`You sketch forty-nine hammer rhythms onto a jade slip before the vision fades, then purify the slag at the bottom of your hearth into a usable ingot of ${sp.name} (${sp.cn}).`];
      } },
      { label: "Draw the lingering furnace-heat into your own bones", result: (c, rng, A) => {
        A.heal(-5); cap(c, "constitution", 2); A.qi(0.25);
        return ["Why forge only iron when flesh is a vessel too? You inhale the blue ember-qi until sweat hisses off your shoulders, hardening your frame and tightening your dantian."];
      } },
    ],
  },
  {
    id: "w3_weapon_spirit_quiet_hours", weight: 7, minRealm: 4, awakened: true, cooldown: 14,
    cond: c => !!c.weaponSpirit,
    speaker: c => c.weaponSpirit?.name || "Your Weapon Spirit",
    text: c => {
      const ws = c.weaponSpirit;
      const t = spiritTempInfo(c);
      const moodLine = {
        proud: "\"You hesitated half a breath in our last clash, Master,\" it murmurs, arms folded in crisp pale light. \"Do not blunt my edge with mercy.\"",
        fierce: "\"The night is too quiet,\" it growls, sparks snapping off its translucent collar. \"When do we drink lightning again?\"",
        serene: "\"Your pulse ran hurried all season,\" it says softly, sleeves trailing like mist over the tea table. \"Sit. Let steel and heart cool together.\"",
        mischievous: "\"Still hoarding spirit stones like an old squirrel?\" it teases, perched cross-legged on the rafters with a bright grin. \"Feed me something shiny and I'll tell you a secret.\"",
        ancient: "\"I dreamed of a sky with three moons tonight,\" it whispers, voice like bronze bells underwater. \"Your Dao reminds me of an age before the sects.\"",
      }[t.key] || "\"The night is long, Master. Speak with me.\"";
      return `In the hushed hour before dawn, ${natalArtifactName(c)} hums softly on its rack. Pale spirit-light curls from the hilt and gathers into the translucent silhouette of ${ws.name} (${t.name} · ${t.cn}). ${moodLine}`;
    },
    choices: [
      { label: "Pour spirit-tea beside the weapon rack and listen", result: (c, rng, A) => {
        const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
        if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 12, 0, 100);
        dh(c, 3); cap(c, "soul", 1); A.happy(5);
        return [`You set a steaming cup beside ${natalArtifactName(c)} and trade quiet truths until the roosters crow. ${ws.name}'s glow deepens from pale frost to warm jade; the bond between wielder and Weapon Spirit (器灵) settles deeper.`];
      } },
      { label: "Cross intent in the mind-palace to sharpen resonance", result: (c, rng, A) => {
        A.heal(-4);
        const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
        if (c.weaponSpirit) {
          c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 1);
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 6, 0, 100);
        }
        bumpDaoInsight(c, 12);
        return [`You close your eyes and clash wills with ${ws.name} inside your sea of consciousness for a thousand phantom strokes. You wake sweating and grinning — ${ws.name} advances to spirit-rank ${ws.level}!`];
      } },
      { label: "Offer it a rare specialty material to nourish its spirit-core", cond: c => !!ownedSpecialtyKey(c), result: (c, rng, A) => {
        const k = ownedSpecialtyKey(c);
        const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
        if (k) c.specialties[k] = Math.max(0, (c.specialties[k] || 1) - 1);
        if (c.weaponSpirit) {
          c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 1);
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 18, 0, 100);
        }
        const sp = D.SPECIALTY_BY_KEY[k] || { name: "rare spirit-ore", cn: "灵材" };
        return [`${ws.name} inhales the essence of your ${sp.name} (${sp.cn}) like fine vintage wine. Its translucent silhouette turns vivid and crisp, resonating joyfully within ${natalArtifactName(c)} (spirit-rank ${ws.level}).`];
      } },
    ],
  },

  // --- #5 Heavenly Secrets Pavilion & Bounties (天机阁与悬赏) ---
  {
    id: "w3_tianji_teahouse_slip", weight: 6, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "An Unsigned Ivory Slip",
    text: () => "Rain beads along the eaves of an upstairs teahouse. When you lift your porcelain cup, a sliver of polished ivory lies beneath the saucer — stamped with the nine-star seal of the Heavenly Secrets Pavilion (天机阁). Six characters are inked along its edge: 'Clouds gather over your next gate. Leave sixty stones beneath the tray, and read the reverse.'",
    choices: [
      { label: "Leave sixty spirit stones and turn the ivory slip over", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
        A.stones(-60);
        const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
        if (!intel.breakOmen) {
          intel.breakOmen = true;
          cap(c, "luck", 1);
          return ["As your stones touch the lacquer tray, hidden silver ink blooms across the ivory's back: a precise hexagram charting the flaw in your coming bottleneck. By the time you look up, the teahouse waiter has vanished — yet the Pavilion's breakthrough omen (破境卦象) stays sharp in your mind."];
        }
        const sr = rng.choice(D.SECRET_REALMS);
        intel.realmOmen = { theme: sr.key, guardian: sr.guardian, element: sr.element };
        cap(c, "comprehension", 1);
        return [`Silver ink blooms across the back of the slip, naming ${sr.guardian} inside the ${sr.name} (${sr.cn}) amid ${sr.element} qi. The Heavenly Secrets Pavilion never misses a coin — or a portent.`];
      } },
      { label: "Study the calligraphy's ink-grain to deduce the secret yourself", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.comprehension || 0) / 260) {
          cap(c, "comprehension", 2); bumpDaoInsight(c, 14);
          return ["You tilt the ivory into the rain-grey light and read the dry brush-strokes left by the seer's unseen second line. No stones spent, and a crisp sliver of celestial arithmetic lingers in your sea of consciousness."];
        }
        A.happy(-2);
        return ["The silver ink dissolves into harmless soot the moment your spirit-sense probes it without payment. Somewhere in the street below, someone chuckles softly."];
      } },
      { label: "Slide the slip back under the saucer untouched", result: (c, rng, A) => {
        dh(c, 3); cap(c, "soul", 1);
        return ["Secrets bought in teahouses always carry a second price. You finish your jasmine tea calmly and step out into the rain, your Dao Heart unclouded."];
      } },
    ],
  },
  {
    id: "w3_rival_bounty_hunter", weight: 6, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => (E.activeBounties?.(c)?.length || 0) > 0 || (c.karma || 0) < -10 || (c.reputation || 0) >= 20,
    speaker: () => "Bronze-Tally Hunter Yan",
    text: c => {
      const b = E.activeBounties?.(c)?.[0];
      return b
        ? `At a wind-bitten stone bridge, a leather-cloaked bounty hunter flips a bronze Heavenly Secrets tally-plate across scarred knuckles. "You're tracking ${b.name} too, aren't you? That ${b.reward}-stone Pavilion bounty (赏金) has my name on it. Step off the trail — or prove your claim."`
        : "At a wind-bitten stone bridge, a leather-cloaked bounty hunter with iron hooks at his belt steps out from behind a pine, weighing a bronze Pavilion tally-plate. \"You've made enough noise across the prefectures to draw quiet offers, Fellow Daoist. Care to see if your head is worth the coin?\"";
    },
    choices: [
      { label: "Meet the hunter blade for blade", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Bronze-Tally Bounty Hunter", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 10, "rogue"]) : ["You clash beneath the pines."];
        if (fightWon(c, res)) {
          const g = rng.randint(60, 140); A.stones(g); c.reputation += 6;
          res.push(`His bronze tally clatters onto the bridge stones. You claim ${g} spirit stones and his annotated tracking-map of the prefecture.`);
        } else if (c.alive) { A.heal(-9); res.push("A smoke-pellet bursts between you; you disengage bloodied as the hunter vanishes into the gorge."); }
        return ["\"Take your tally and try.\""].concat(res);
      } },
      { label: "Share trails and split the intelligence over wine", result: (c, rng, A) => {
        if (rng.random() < 0.5 + (c.charm || 0) / 300) {
          cap(c, "comprehension", 1); A.stones(rng.randint(30, 75)); c.reputation += 2;
          return ["You toss him a gourd of sorghum liquor instead of a sword-beam. Over two bowls you trade hideout rumours and patrol timings; by nightfall both of you leave richer in leads and still holding all your fingers."];
        }
        A.stones(-Math.min(c.spiritStones || 0, 35)); A.happy(-3);
        return ["He drinks your wine, feeds you a stale rumour, and slips away with your loose change. Never trust a man who wears his price on a bronze plate."];
      } },
      { label: "Let your killing-intent freeze the bridge and walk past", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.daoHeart || 0) / 250 + (c.realm || 0) * 0.05) {
          dh(c, 2); c.reputation += 4;
          return ["You do not even draw. One cold glance measures the gap between your realms; the hunter slowly pockets his tally-plate and steps aside against the parapet."];
        }
        A.heal(-6);
        return ["He flicks three poisoned needles to test your nerve as you pass; you swat two away and take a stinging graze on the shoulder before putting distance between you."];
      } },
    ],
  },

  // --- #6 Unified NPCs, Blood Feuds & Favors (恩怨因果与人情) ---
  {
    id: "w3_blood_feud_avenger", weight: 8, minRealm: 2, awakened: true, cooldown: 14,
    cond: c => !!feudAvenger(c),
    speaker: c => dzName(feudAvenger(c)),
    text: c => {
      const av = feudAvenger(c);
      const fallen = feudFallenName(c);
      return `The courtyard tiles crack beneath a descending pillar of white sword-light! ${dzName(av)} lands twenty paces away, white mourning-hemp knotted around their brow, eyes bloodshot with sleepless cultivation. "You dare?! (尔敢！)" they thunder, voice vibrating through the roof-beams. "You struck down ${fallen} and thought the karma (血仇) ended in the dirt? Today your debt comes due!"`;
    },
    choices: [
      { label: "Meet their blade — settle the blood-feud once and for all", result: (c, rng, A) => {
        const av = feudAvenger(c);
        const res = A.fight ? A.fight([av ? av.name : "Blood-Feud Avenger", foePower(A, rng, av?.power, 0.85, 1.22), (c.realm + 1) * 12, "rogue"]) : ["Steel and wrath collide in the courtyard."];
        if (fightWon(c, res)) {
          if (av) clearFeud(c, av.nid);
          c.reputation += 7; dh(c, 3);
          const w1 = satisfyWallSafe(c, "dao_debate_epiphany");
          const w2 = satisfyWallSafe(c, "karmic_closure");
          res.push(`Their mourning ribbon drifts down into the dust. The feud breaks at last — though every stroke reminds you how long karma's memory is.`);
          return ["\"If blood demands blood, then step forward and collect.\""].concat(res, w1, w2);
        }
        if (c.alive) { A.heal(-12); res.push("Their desperate ferocity forces you through the garden wall; they vanish swearing the next meeting will be your grave."); }
        return ["You draw and stand beneath the shattered eaves."].concat(res);
      } },
      { label: "Offer blood-restitution and bow before the dead's tablet (150 stones)", cond: c => (c.spiritStones || 0) >= 150, result: (c, rng, A) => {
        const av = feudAvenger(c);
        A.stones(-150); A.karma(8);
        if (rng.random() < 0.45 + (c.charm || 0) / 300 + Math.max(0, c.karma || 0) / 300) {
          if (av) clearFeud(c, av.nid);
          dh(c, 4);
          const w = satisfyWallSafe(c, "karmic_closure");
          return [`You set down your weapon, light three sticks of sandalwood incense, and lay one hundred fifty spirit stones beside a carved memorial slip. ${av ? av.name : "The avenger"}'s blade trembles for a long, agonizing breath — then slides home into its scabbard. "The dead cannot spend jade," they whisper hoarsely. "Yet you knelt. Go." The blood-feud dissolves.`, ...w];
        }
        return [`${av ? av.name : "The avenger"} kicks the spirit stones aside in cold fury — yet your bow steals the madness from their strike. They leave without drawing steel today, warning that the debt is merely postponed.`];
      } },
      { label: "Mock their fallen kin to break their composure", result: (c, rng, A) => {
        const av = feudAvenger(c);
        A.karma(-10); dh(c, -2);
        const res = A.fight ? A.fight([av ? av.name : "Enraged Avenger", foePower(A, rng, (av?.power || A.power()) * 0.9, 0.72, 1.05), (c.realm + 1) * 10, "rogue"]) : ["Their rage makes them reckless; you prevail."];
        if (fightWon(c, res)) {
          if (av) clearFeud(c, av.nid);
          c.reputation += 4;
          res.push("Blinded by grief, they walk straight into your counter. You end the vendetta ruthlessly — and the heavens mark the cruelty.");
        } else if (c.alive) { A.heal(-10); res.push("Your taunt only fuels their desperate fury; you barely escape their wild barrage."); }
        return ["\"Your kinsman died weak. Do you mean to follow?\""].concat(res);
      } },
    ],
  },
  {
    id: "w3_favor_repaid_crisis", weight: 7, minRealm: 1, awakened: true, cooldown: 16,
    cond: c => !!favorDebtor(c),
    speaker: c => nm(favorDebtor(c), "An Old Ally"),
    text: c => {
      const ally = favorDebtor(c);
      return `Trapped in a sudden rockslide-ambush along a narrow ravine, with three masked poison-darts whistling toward your blind side, a clear blade-chime cuts the fog! ${nm(ally, "A cultivator who owes you an old favor")} drops between you and the darts, sweeping them into the river with one effortless flick of their sleeve. "An old favor (人情) unpaid sits heavy on a Dao Heart," they call over their shoulder with a wry grin. "Stand back — today I clear my ledger!"`;
    },
    choices: [
      { label: "Let them clear the debt and accept their parting gift", result: (c, rng, A) => {
        const ally = favorDebtor(c);
        if (ally) { ally.favor = Math.max(0, (ally.favor || 1) - 1); bumpAff(ally, 8); }
        A.heal(8); A.herbs(rng.randint(5, 12)); A.stones(rng.randint(50, 120)); A.happy(6);
        return [`${nm(ally, "Your ally")} drives the masked stalkers down the gorge in ten breaths, then presses a bundle of cleansing herbs and stones into your hand before clasping fists. "Even at last, Fellow Daoist. May our next meeting be over wine, not steel."`];
      } },
      { label: "Step beside them — refuse to let them face the ambush alone", result: (c, rng, A) => {
        const ally = favorDebtor(c);
        if (ally) bumpAff(ally, 16);
        c.reputation += 5; A.karma(5); A.happy(8);
        return [`You step shoulder to shoulder with ${nm(ally, "your ally")}, matching breath for breath until the ambushers scatter in panic. "Stubborn fool," they laugh, wiping sweat from their brow. "Now I still owe you half a favour — and a jar of good wine."`];
      } },
      { label: "Ask them to shield the wounded travellers on the road behind you", result: (c, rng, A) => {
        const ally = favorDebtor(c);
        if (ally) { ally.favor = Math.max(0, (ally.favor || 1) - 1); bumpAff(ally, 12); }
        A.karma(12); dh(c, 3); c.reputation += 6;
        return [`${nm(ally, "Your ally")} pauses a heartbeat in admiration, then sweeps off to shelter the stranded carters while you hold the ravine mouth. When the dust clears, every mortal lives — and karma (因果) settles lightly on your shoulders.`];
      } },
    ],
  },

  // --- #7 Ancestral Clans & Mortal-Immortal Divide (世家与仙凡之隔) ---
  {
    id: "w3_clan_envoy_visit", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => !!c.clan || (c.realm || 0) >= 3,
    speaker: c => `Envoy of the ${c.clan?.name || `${(c.name || "Your").split(/\s+/)[0]} Clan`}`,
    text: c => {
      const st = c.clan?.standing || 0;
      const cname = c.clan?.name || `${(c.name || "Your").split(/\s+/)[0]} Clan`;
      const tier = D.clanTierOf?.(st) || [0, "Clan", "世家"];
      return st >= 100
        ? `A lacquered carriage bearing the crimson banner of the ${cname} (${tier[1]} · ${tier[2]}) halts at the foot of your peak. A grey-bearded clan elder climbs the stone steps carrying a brocade box of tribute and a joyful memorial scroll: "Ancestor! Under your shadow, three young shoots of our house awakened clean spirit-roots this spring! The elders beg to know how the clan should spend this year's surplus."`
        : `A dust-stained courier from your ancestral house, the ${cname} (${tier[1]} · ${tier[2]}), kneels outside your gate with cracked boots and a damp letter sealed in red wax. "Forgive the intrusion, Immortal Kin — a rival gentry house has choked our spirit-rice canals and poached our apothecary apprentices. Without a word or token from you, the ancestral hall may not survive the winter."`;
    },
    choices: [
      { label: "Send eighty spirit stones and a signed talisman of protection", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        const clan = ensureClanSafe(c);
        A.stones(-80);
        clan.standing = (clan.standing || 0) + 20;
        clan.wealth = (clan.wealth || 0) + 80;
        A.karma(8); c.reputation += 4;
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return [`You press eighty spirit stones and a jade slip carrying your sword-aura into the envoy's trembling hands. Within a month the ${clan.name}'s rivals back down in haste, and incense smoke rises thicker before the ancestral tablets. (Clan standing ${clan.standing}.)`, ...wall];
      } },
      { label: "Write three pages of cultivation annotations for the clan's youth", result: (c, rng, A) => {
        const clan = ensureClanSafe(c);
        clan.standing = (clan.standing || 0) + 14;
        cap(c, "comprehension", 1); A.karma(5); A.happy(5);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return [`You spend the evening distilling hard-won breath-refining principles into plain ink that even a clumsy twelve-year-old can grasp. Teaching the roots reminds you how tall the tree has grown. (Clan standing ${clan.standing}.)`, ...wall];
      } },
      { label: "Accept the clan's tribute coolly and remind them of the immortal divide", result: (c, rng, A) => {
        const clan = ensureClanSafe(c);
        const g = rng.randint(45, 95) + Math.floor((clan.standing || 0) / 4);
        A.stones(g); A.herbs(rng.randint(3, 7));
        clan.standing = Math.max(0, (clan.standing || 0) - 8);
        dh(c, 2); A.karma(-3);
        return [`You accept ${g} spirit stones and a bundle of mountain herbs without descending the steps. "A cultivator walks toward heaven; a mortal clan tends the soil." The envoy bows low and withdraws into the autumn mist.`];
      } },
    ],
  },
  {
    id: "w3_mortal_court_kowtow", weight: 6, minRealm: 5, awakened: true, cooldown: 20,
    speaker: () => "The Young Mortal Emperor",
    text: () => "Passing ten zhang above a walled mortal capital on a bank of autumn cloud, your Nascent Soul aura inadvertently parts the smog. Below, bronze bells toll nine times in sudden panic and awe. The imperial carriage halts on the Vermilion Avenue; a young emperor in dragon-silk steps barefoot onto the cobblestones and kowtows beside three hundred trembling ministers. \"Forefather of the Azure Clouds (元婴老祖)!\" his voice quavers upward. \"Three provinces wither in drought — spare one breath of grace for ten million mortals!\"",
    choices: [
      { label: "Part your sleeve and summon three days of gentle spirit-rain", result: (c, rng, A) => {
        A.qi(-0.08); A.karma(18); c.reputation += 12; A.happy(8);
        shiftProsperitySafe(curLoc(c), 8); shiftUnrestSafe(curLoc(c), -10); World.syncLocation?.(c);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You draw a single water-seal across the sky. Clouds gather soft as washed cotton, spilling cool, qi-laced rain across cracked rice paddies for three days. Down below, weeping crowds light incense toward empty sky; the weight of gratitude warms your Dao Heart.", ...wall];
      } },
      { label: "Descend for one cup of tea and counsel the emperor on restraint", result: (c, rng, A) => {
        A.stones(rng.randint(120, 240)); A.karma(8); dh(c, 3); c.reputation += 6;
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You sit opposite the mortal sovereign in his cedar pavilion and drink coarse palace tea. You speak only ten sentences — of granaries, lighter taxes, and the brevity of crowns — before accepting a modest casket of imperial spirit-jade and vanishing on the breeze.", ...wall];
      } },
      { label: "Pass overhead without looking down — mortal kingdoms are dust", result: (c, rng, A) => {
        A.qi(0.25); dh(c, 4); cap(c, "soul", 2);
        return ["The Immortal-Mortal Divide (仙凡之隔) exists for a reason. You fold your sleeves and drift into the higher clouds; before you finish your next seclusion, that young emperor will be bones beneath a grassy mound."];
      } },
    ],
  },
  {
    id: "w3_dynastic_war_karma", weight: 6, minRealm: 4, awakened: true, cooldown: 18,
    text: () => "Smoke smudges the river-plain for forty li. Two mortal kingdoms are tearing each other apart across a breached levee, while thousands of mud-caked peasants cling to the willow-dykes. At dusk, a general's envoy climbs your hill bearing a cedar chest of ancient tomb-jades: \"One palm-strike on the enemy's main camp, Immortal Master, and the war ends by sunrise. Two hundred spirit stones — and our king's eternal shrines!\"",
    choices: [
      { label: "Raise a stone embankment to save the refugees and scatter both vanguards", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(24); c.reputation += 10; dh(c, 4);
        shiftUnrestSafe(loc, -15); World.syncLocation?.(c);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You sweep both sleeves downward. Bedrock rises thirty feet to seal the flooded levee, while a thunderous pressure pins both armies' war-horses to their knees until the generals drop their banners. Neither king wins glory — and ten thousand farmers live to see autumn.", ...wall];
      } },
      { label: "Take the warlord's tomb-jades and shatter the opposing camp", result: (c, rng, A) => {
        const loc = curLoc(c);
        const g = rng.randint(200, 340);
        A.stones(g); A.karma(-28); dh(c, -3); c.reputation -= 3;
        shiftUnrestSafe(loc, 16); World.syncLocation?.(c);
        return [`One sweeping sword-beam turns the rival camp into a trench of glass and cinders. The victorious envoy bows so low his forehead bruises, presenting ${g} spirit stones. Yet the screaming carries uphill on the night wind, and your karma darkens like storm-water.`];
      } },
      { label: "Refuse the chest — Heaven's wheel turns without your hand", result: (c, rng, A) => {
        dh(c, 4); cap(c, "soul", 2); A.happy(-2);
        return ["You close the cedar lid with one finger and send the envoy back down the slope. Empires burn and sprout like hillside grass; an immortal who picks sides in mortal blood seldom leaves clean."];
      } },
    ],
  },

  // --- #8 Cultivation Physiology, Scars & Mortal Tempering (丹毒·道伤·红尘炼心) ---
  {
    id: "w3_pill_toxicity_flare", weight: 9, minRealm: 1, awakened: true, cooldown: 10,
    cond: c => (c.pillToxicity || 0) >= 35,
    text: c => `Midnight circulation goes violently awry. Slag-heavy Pill Toxicity (丹毒, ${Math.round(c.pillToxicity || 0)}/100) from past elixirs congeals along your twelve meridians like cooled cinnabar wax! Your palms flush fever-red, your tongue tastes of scorched sulfur, and the qi in your dantian bucks against its walls.`,
    choices: [
      { label: "Fast in cold mountain water and sweat the dross out", result: (c, rng, A) => {
        purgeToxSafe(c, 20); A.heal(-7); cap(c, "constitution", 2); dh(c, 2);
        return [`For nine days you sit neck-deep in a snowmelt stream, forcing black-grey medicinal grease out through every pore until the water runs clear again. Your frame aches fiercely, yet your channels sing cleanly once more. (Pill Toxicity now ${Math.round(c.pillToxicity || 0)}/100.)`];
      } },
      { label: "Quench the flare with a Frostmere Ice-Lotus or cleansing herbs", cond: c => (c.specialties?.frost_lotus || 0) >= 1 || (c.herbs || 0) >= 12, result: (c, rng, A) => {
        if ((c.specialties?.frost_lotus || 0) >= 1) {
          c.specialties.frost_lotus--;
          purgeToxSafe(c, 38); A.heal(6);
          return [`You steep a crystalline Frostmere Ice-Lotus (寒渊冰莲) in spring water and drink it down. Cool silver clarity sweeps every meridian clean, dissolving years of stubborn pill-dross without a trace of pain. (Pill Toxicity now ${Math.round(c.pillToxicity || 0)}/100.)`];
        }
        A.herbs(-12); purgeToxSafe(c, 28); A.heal(2);
        return [`You decoct twelve bitter cleansing herbs into a dark green draught. By dawn the sulfur taste is gone and your meridians run cool and supple. (Pill Toxicity now ${Math.round(c.pillToxicity || 0)}/100.)`];
      } },
      { label: "Crush the flare with brute qi and force it into cultivation", result: (c, rng, A) => {
        A.qi(0.35); addToxSafe(c, 8); A.heal(-12);
        const scar = rng.random() < 0.35 ? inflictScarSafe(c, "meridian_tear") : [];
        return [`You refuse to lose a single day of progress, hammering the turbulent dross straight into your core. Your realm nudges forward — at a vicious cost to your channels. (Pill Toxicity rises to ${Math.round(c.pillToxicity || 0)}/100.)`, ...scar];
      } },
    ],
  },
  {
    id: "w3_dao_scar_autumn_rain", weight: 8, minRealm: 2, awakened: true, cooldown: 12,
    cond: c => (c.daoScars?.length || 0) > 0,
    text: c => {
      const k = c.daoScars[0];
      const sc = D.DAO_SCAR_TYPES?.[k] || { name: "Dao Scar", cn: "道伤" };
      return `Cold autumn rain drums steadily across the clay roof-tiles. Whenever the wind turns north, your old ${sc.name} (${sc.cn}) wakes up — a dull, jagged ache deep inside your foundation where ordinary healing qi slides off like water off oiled paper. Even the lamp flame seems to shiver in sympathy.`;
    },
    choices: [
      { label: "Bind the fracture overnight with spirit-herbs and patient breath (10 herbs)", cond: c => (c.herbs || 0) >= 10, result: (c, rng, A) => {
        A.herbs(-10);
        if (rng.random() < 0.45 + (c.alchemySkill || 0) / 180 + (c.constitution || 0) / 400) {
          const removed = c.daoScars.shift();
          const sc = D.DAO_SCAR_TYPES?.[removed] || { name: "Dao Scar", cn: "道伤" };
          E.recomputeMaxHp?.(c);
          A.heal(8); A.happy(8);
          return [`Hour by hour you coax warm herb-steam into the hairline crack until the jagged edges knit smooth. When the autumn rain clears at dawn, your ${sc.name} (${sc.cn}) has healed at last!`];
        }
        A.heal(4); cap(c, "constitution", 1);
        return ["The scar does not vanish, yet the poultice stills its throbbing until sunrise. You sleep deeply for the first time in months."];
      } },
      { label: "Sit upright inside the pain and study the flaw it reveals", result: (c, rng, A) => {
        A.heal(-5); dh(c, 4); cap(c, "comprehension", 2); bumpDaoInsight(c, 16);
        return ["You refuse to numb it. Tracing the exact contour of your Dao Scar (道伤) shows you where your old circulation was brittle — turning an old wound into a merciless teacher."];
      } },
      { label: "Share warm rice-wine with a roadside watchman until the rain ends", result: (c, rng, A) => {
        A.happy(7); A.heal(-2); cap(c, "soul", 1);
        return ["You climb down to a smoky noodle-stall, buy two bowls of ginger-heated yellow wine, and listen to an old watchman complain about his knees. Strange how mortal company makes an immortal's wound feel bearable."];
      } },
    ],
  },
  {
    id: "w3_mortal_tempering_ferry", weight: 8, minRealm: 4, awakened: true, cooldown: 18,
    speaker: () => "Old Ferryman Zhou",
    text: () => "Sealing your spiritual pressure beneath a coarse hemp coat to temper your heart in the mortal world (红尘炼心), you pause at a misty river-crossing in late winter. An old ferryman with frost in his brows poles a leaky wooden punt back and forth through drifting slush — two copper coins a crossing, fifty years on the same grey stretch of water. He squints at your unlined face and chuckles. \"Cold out here, young master. Looking for the far bank, or just running from this one?\"",
    choices: [
      { label: "Take his bamboo pole and ferry travellers beside him until spring thaw", result: (c, rng, A) => {
        dh(c, 5); A.karma(8); cap(c, "comprehension", 2); bumpDaoInsight(c, 18); A.happy(6);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["For three months you do not draw a single wisp of spirit-qi. Your palms blister; salt-peddlers, brides, and weeping widows step on and off your wet planks. On the morning the river ice breaks, you suddenly hear the Great Dao moving inside the creak of a wet oar.", ...wall];
      } },
      { label: "Ask why he never grew tired of crossing the same muddy river", result: (c, rng, A) => {
        dh(c, 4); cap(c, "soul", 3); bumpDaoInsight(c, 16); A.happy(5);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["\"Same river?\" Old Zhou laughs, tapping the pole against the gunwale. \"Never once been the same water, child. And never once the same passenger.\" Something tight around your Golden Core loosens cleanly, like a winter knot untied.", ...wall];
      } },
      { label: "Tuck a warm spirit-pebble beneath his charcoal brazier and depart at dawn", result: (c, rng, A) => {
        A.karma(10); A.happy(5); dh(c, 3);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["Before sunrise you leave a low-grade warmth-jade hidden among his coals — gentle enough to keep rheumatism off his joints for thirty winters without ever startling him. You walk away lighter than you have felt in decades.", ...wall];
      } },
    ],
  },
  {
    id: "w3_mortal_tempering_wedding", weight: 8, minRealm: 4, awakened: true, cooldown: 18,
    text: () => "Wandering incognito through a lantern-lit market lane to temper your heart in the red dust (红尘炼心), you stop beneath the rain-slick eaves between two doorways facing each other across ten paces of cobblestone. To your left, crimson silk lanterns sway over a carpenter's loud wedding feast — suona horns braying, children scrambling for sesame sweets. To your right, white paper money flutters softly from an old potter's funeral brazier while his daughter weeps in hemp robes. Birth, marriage, age, and parting: all in a single narrow alley.",
    choices: [
      { label: "Toast the young bridegroom, then bow and burn three sticks of incense across the lane", result: (c, rng, A) => {
        dh(c, 6); A.karma(7); A.happy(5); bumpDaoInsight(c, 20);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You drink one sweet cup beneath the red lanterns and offer three quiet bows beside the white ash. Joy does not cancel grief, nor does grief spoil joy — both belong to the same river of days. Clarity rings through your sea of consciousness like a temple bell.", ...wall];
      } },
      { label: "Buy the old potter's last crooked clay bowl to keep on your peak", result: (c, rng, A) => {
        A.stones(-Math.min(c.spiritStones || 0, 5));
        cap(c, "comprehension", 3); cap(c, "soul", 2); bumpDaoInsight(c, 18);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["You press five spirit-copper bits into the grieving daughter's palm and carry away a lopsided blue-glazed bowl still bearing the potter's thumbprint. Among your heavenly treasures, nothing will remind you more sharply of what it means to be alive.", ...wall];
      } },
      { label: "Sit on the upstairs tea-balcony until both lanterns and brazier burn down", result: (c, rng, A) => {
        dh(c, 4); A.qi(0.25); cap(c, "soul", 2);
        const wall = satisfyWallSafe(c, "mortal_tempering");
        return ["By midnight the suona falls quiet and the funeral embers turn grey. Sitting motionless above the empty street, you feel the restless mortal dust inside your own chest settle clear as winter well-water.", ...wall];
      } },
    ],
  },

  // --- #9 Regional Specialties & High-Realm Barter (区域特产与以物易物) ---
  {
    id: "w3_specialty_caravan", weight: 6, minRealm: 1, awakened: true, cooldown: 14,
    speaker: () => "Caravan Master Lu",
    text: c => {
      const sp = offBiomeSpecialty(c);
      return `Bronze camel-bells jingle outside the courier post of ${locName(c)}. A dust-caked trade caravan from distant frontiers unloads waxed crates smelling of strange mountains and foreign resin. Caravan Master Lu wipes sweat from his jaw and lifts a velvet cloth to show you freshly sealed ${sp.name} (${sp.cn}). "Hard roads this year, Fellow Daoist. Buy straight off the axle — or lend a sword for the next pass!"`;
    },
    choices: [
      { label: c => { const sp = offBiomeSpecialty(c); const cost = Math.max(25, Math.round((sp.basePrice || 60) * 0.75)); return `Buy a sealed crate of ${sp.name} (${cost} stones)`; }, cond: c => { const sp = offBiomeSpecialty(c); return (c.spiritStones || 0) >= Math.max(25, Math.round((sp.basePrice || 60) * 0.75)); }, result: (c, rng, A) => {
        const sp = offBiomeSpecialty(c);
        const cost = Math.max(25, Math.round((sp.basePrice || 60) * 0.75));
        A.stones(-cost); grantSpecSafe(c, sp.key, 1);
        return [`You count out ${cost} spirit stones and stow a prime parcel of ${sp.name} (${sp.cn}) in your sleeve — far cheaper than the city brokers charge, and gleaming with pure ${sp.element || "spirit"} essence.`];
      } },
      { label: "Guard the wagons across the next mountain pass for a share of cargo", result: (c, rng, A) => {
        const sp = offBiomeSpecialty(c);
        const res = A.fight ? A.fight(["Pass Ambush Beast", A.power() * rng.uniform(0.7, 1.02), (c.realm + 1) * 9, "beast"]) : ["You clear the pass safely."];
        if (fightWon(c, res)) {
          grantSpecSafe(c, sp.key, 2); A.karma(4); c.reputation += 3;
          res.push(`Master Lu clasps his hands in hearty relief and loads two fine parcels of ${sp.name} (${sp.cn}) into your keeping.`);
        } else if (c.alive) {
          A.heal(-7); grantSpecSafe(c, sp.key, 1);
          res.push(`A bruised journey, yet the wagons make it through — Master Lu still honours you with one parcel of ${sp.name} (${sp.cn}).`);
        }
        return ["You walk point ahead of the ox-carts as dusk gathers in the defile."].concat(res);
      } },
      { label: "Swap road tidings and price rumours over spiced tea", result: (c, rng, A) => {
        cap(c, "comprehension", 1); A.stones(rng.randint(15, 45)); A.happy(3);
        return ["Master Lu laughs and trades three prefectures' worth of price-ledgers for your notes on the road ahead — tossing in a small finder's fee of spirit stones for the warning."];
      } },
    ],
  },
  {
    id: "w3_elder_tea_barter", weight: 6, minRealm: 5, awakened: true, cooldown: 16,
    speaker: () => "Old Monster Qinghe",
    text: () => "Inside a quiet bamboo pavilion ringed by a sound-muffling ward, a white-browed Nascent Soul elder pours amber cliff-oolong without touching the pot. Three sandalwood boxes rest on the low lacquer table between you. \"Spirit stones are merely gravel to people of our realm, Fellow Daoist,\" he murmurs with a knowing smile. \"True treasures move only by the old rule — item for item (以物易物). Show me what rare regional goods you carry.\"",
    choices: [
      { label: "Barter a regional specialty for a rarer frontier treasure", cond: c => !!ownedSpecialtyKey(c), result: (c, rng, A) => {
        const giveKey = ownedSpecialtyKey(c);
        const giveSp = D.SPECIALTY_BY_KEY[giveKey];
        c.specialties[giveKey] = Math.max(0, (c.specialties[giveKey] || 1) - 1);
        const prizeKey = giveKey === "starfall_ore" ? "frost_lotus" : "starfall_ore";
        const prizeSp = D.SPECIALTY_BY_KEY[prizeKey] || offBiomeSpecialty(c);
        grantSpecSafe(c, prizeSp.key, 1);
        bumpDaoInsight(c, 10); c.reputation += 3;
        return [`You slide your ${giveSp.name} (${giveSp.cn}) across the lacquer tray. Old Monster Qinghe's eyes gleam; he taps the largest sandalwood box open, revealing a shard of ${prizeSp.name} (${prizeSp.cn}) humming with celestial weight. A clean barter (以物易物) between equals.`];
      } },
      { label: "Trade fifteen spirit-herbs and a cultivation note for Starfall Ore", cond: c => (c.herbs || 0) >= 15, result: (c, rng, A) => {
        A.herbs(-15);
        grantSpecSafe(c, "starfall_ore", 1);
        cap(c, "comprehension", 1);
        return ["He sniffs your herbs approvingly, reads your three-line margin note twice, and slides a heavy cloth-wrapped ingot of Starfall Meteoric Ore (星陨天铁) across the table. \"Fair measure.\""];
      } },
      { label: "Decline the boxes — drink cliff-oolong and speak of the realm", result: (c, rng, A) => {
        bumpDaoInsight(c, 16); c.reputation += 3; A.happy(5);
        return ["The sandalwood lids stay shut, yet the afternoon flows easily as water. Speaking without guards between Nascent Soul peers leaves both of you sharper than any trade."];
      } },
    ],
  },

  // --- #10 Generational Echoes & Post-Ascension Suppression (前世道统与天道压制) ---
  {
    id: "w3_past_life_ruin_whispers", weight: 6, minRealm: 3, awakened: true, cooldown: 18,
    cond: c => !!unresolvedEcho(c) || (c.generation || 1) >= 2 || (c.realm || 0) >= 4,
    text: c => {
      const echo = unresolvedEcho(c);
      return echo
        ? `Walking past a mist-choked cliff face, your sleeves tug inward as if caught by an invisible tide. Carved half-erased into the wet slate is a seal you somehow recognise in your marrow — the lingering resonance of ${echo.name}${echo.epithet ? `, ${echo.epithet}` : ""}, whose Past-Life Cave Abode Ruin (前世洞府) still hums in a forgotten ruin of this realm.`
        : "Walking past a moss-veiled cliff face at twilight, your qi slips out of its usual rhythm and mirrors an older, grander cadence — as if some past-life self once sat on this very stone watching the same clouds turn gold. A weathered lintel half-buried in ferns whispers of a vanished Spirit-Will Inheritance (前世道统).";
    },
    choices: [
      { label: "Sit before the weathered gate and answer the resonance", result: (c, rng, A) => {
        const echo = unresolvedEcho(c);
        bumpDaoInsight(c, 22); cap(c, "comprehension", 2); A.qi(0.35);
        const locHint = echo && World.locById?.(c, echo.locId)?.name;
        return [`You close your eyes and let the ancient rhythm carry your breath for a full watch. Broken impressions surface — a forge-fire, a mountain bell, a vow left unfinished.${locHint ? ` As the mist parts, a clear pull points you toward the ruins of ${locHint}.` : " When you rise, your own Dao feels centuries deeper."}`];
      } },
      { label: "Search the collapsed herb-terrace for remnants of that era", result: (c, rng, A) => {
        A.herbs(rng.randint(8, 16));
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        return [`Beneath toppled flagstones you uncover wild descendants of an ancient herb garden — and a dust-sealed jar holding ${sp.name} (${sp.cn}), untouched since an earlier heaven.`];
      } },
      { label: "Burn three incense sticks for the soul who walked before you", result: (c, rng, A) => {
        A.karma(8); dh(c, 4); cap(c, "soul", 2);
        return ["Whether they were once you or simply a senior on the same endless road, their footsteps smoothed the stone. The evening wind carries the incense smoke straight into the dark doorway, almost like a sigh of thanks."];
      } },
    ],
  },
  {
    id: "w3_upper_realm_envoy_suppression", weight: 9, minRealm: 8, awakened: true, cooldown: 14,
    cond: c => !!c.ascended && (c.heavenlySuppression || 0) >= 25,
    speaker: () => "Silver-Armored Envoy of the Upper Realm",
    text: c => `The sky above ${locName(c)} fractures like thin winter ice. Down a seam of blinding silver descends an armored Envoy of the Upper Realm (上界使者), a celestial decree unrolling like thunder in his fist. Around your boots, flagstones crack under the growing weight of Heavenly Suppression (天道压制, ${Math.round(c.heavenlySuppression || 0)}%). "True Immortal," the Envoy intones without warmth. "You have lingered below the Nine Heavens too long. Every breath you draw bends the lower cosmos's ley-lines. Fold your domain and ascend — or endure Heaven's weight."`,
    choices: [
      { label: "Compress your immortal aura inward to ease the lower realm's strain", result: (c, rng, A) => {
        c.heavenlySuppression = clampN((c.heavenlySuppression || 0) - 16, 0, 100);
        A.heal(-6); A.karma(14); dh(c, 5);
        return [`You lock seven-tenths of your immortal cultivation behind self-carved meridian seals until the trembling hills settle still. Blood beads at the corner of your mouth, yet the Envoy inclines his armored helm in grudging respect before the sky-seam closes. (Heavenly Suppression eases to ${Math.round(c.heavenlySuppression)}%.)`];
      } },
      { label: "Draw steel — no clerk of Heaven dictates when you leave", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Silver-Armored Upper-Realm Envoy", A.power() * rng.uniform(1.0, 1.3), (c.realm + 1) * 18, "rogue"]) : ["Immortal lightning tears the clouds."];
        if (fightWon(c, res)) {
          c.reputation += 22; A.qi(0.8);
          c.heavenlySuppression = clampN((c.heavenlySuppression || 0) + 6, 0, 100);
          res.push("His silver decree burns to bright ash; the Envoy retreats through the closing rift with a cracked pauldron. The lower realm trembles at your defiance — and Heaven's gaze grows heavier still.");
          return ["\"Tell the Upper Realm I will climb the stairs when I choose.\""].concat(res, A.giveArtifact ? A.giveArtifact("Heaven") : []);
        }
        if (c.alive) { A.heal(-14); res.push("A pillar of celestial lightning drives you to one knee before the rift seals shut, leaving the smell of ozone in your hair."); }
        return ["You meet celestial authority with your own Dao."].concat(res);
      } },
      { label: "Offer a tribute of five hundred spirit stones to purchase a grace-decade", cond: c => (c.spiritStones || 0) >= 500, result: (c, rng, A) => {
        A.stones(-500);
        c.heavenlySuppression = clampN((c.heavenlySuppression || 0) - 22, 0, 100);
        cap(c, "charm", 2);
        return [`Even heavenly clerks respect an orderly settlement. Five hundred refined spirit stones dissolve into a golden seal stabilizing the local ley-lines; the Envoy stamps a ten-year respite onto the clouds and departs. (Heavenly Suppression eases to ${Math.round(c.heavenlySuppression)}%.)`];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 3: FOUR MULTI-TURN BRANCHING DIALOGUES (器灵·天机·血仇·论道)
   * ========================================================================= */

  // 1. Philosophical conversation with your Awakened Weapon Spirit (器灵论道)
  {
    id: "dlg_weapon_spirit_dao", weight: 6, minRealm: 4, awakened: true, cooldown: 22,
    cond: c => !!c.weaponSpirit,
    speaker: c => c.weaponSpirit?.name || "Your Weapon Spirit",
    text: c => {
      const ws = c.weaponSpirit;
      const t = spiritTempInfo(c);
      return `Snow falls silently across your terrace. Beside the cold hearth, ${natalArtifactName(c)} slips an inch out of its scabbard and ${ws.name} (${t.name} · ${t.cn}) steps forth in robes spun from clear blade-light. It studies its own translucent hands for a long moment. "Master," it asks quietly, "when all your enemies are dust and the final gate opens above the clouds — what becomes of a weapon when there is nothing left to cut?"`;
    },
    choices: [
      { label: "\"You were never merely an edge. You are my companion on the Dao.\"", result: () => ({
        speaker: c => c.weaponSpirit?.name || "Your Weapon Spirit",
        text: "The blade-light ripples like a pond touched by a warm breeze. \"Companion,\" it repeats slowly, testing the weight of the word. \"Yet you forged me to obey your wrist. If a day comes when my judgment of a strike differs from yours — will you let me choose?\"",
        choices: [
          { label: "\"When our hearts are one, your strike IS my choice.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) {
              c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 18, 0, 100);
              c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 1);
            }
            dh(c, 4); bumpDaoInsight(c, 16);
            return [`${ws.name} bows — not as servant to lord, but as sword-brother to sword-brother. The resonance humming through ${natalArtifactName(c)} leaps a full octave, clear as mountain ice. (Weapon Spirit advances to rank ${ws.level}!)`];
          } },
          { label: "\"Even companions must keep one hand on the rudder — I will guide, you will sharpen.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 8, 0, 100);
            dh(c, 3); cap(c, "soul", 2);
            return [`${ws.name} inclines its head with a faint, satisfied smile. "Honest, and steady. A wild blade cuts its own master first." It folds back into ${natalArtifactName(c)}, humming softly through the snow.`];
          } },
        ],
      }) },
      { label: "\"Then you will cut illusions — and the chains of Heaven itself.\"", result: () => ({
        speaker: c => c.weaponSpirit?.name || "Your Weapon Spirit",
        text: "Sparks leap across its eyes like dry pine catching fire! \"Cut Heaven?\" it laughs, a sound like ringing bronze. \"Now THAT is an answer worthy of a Natal Treasure (本命法宝)! Tell me, Master — do you fear the tribulation that follows such pride?\"",
        choices: [
          { label: "\"Let the Nine Heavens send lightning; we will quench our edge in it.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 15, 0, 100);
            A.qi(0.35); dh(c, 4); cap(c, "comprehension", 2);
            return [`${ws.name} throws back its head and rings like a war-bell, shaking snow from the cedar boughs! A sliver of fierce sword-clarity sinks into your dantian and settles there like cold fire.`];
          } },
          { label: "\"I fear it enough to respect it — that is why we will survive.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 10, 0, 100);
            dh(c, 5); cap(c, "soul", 2);
            return [`The sparks soften into steady silver light. "Courage without blindness," ${ws.name} murmurs approvingly. "Then we shall climb very high indeed."`];
          } },
        ],
      }) },
      { label: "\"When the road ends, I will unbind you and set you free.\"", result: () => ({
        speaker: c => c.weaponSpirit?.name || "Your Weapon Spirit",
        text: "For ten heartbeats the terrace is utterly silent except for falling snow. \"Free?\" it whispers, almost startled. \"Without a wielder's qi, an unbound spirit drifts like smoke. Why would you offer me loneliness?\"",
        choices: [
          { label: "\"Not loneliness — the right to choose whether to stay.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 22, 0, 100);
            A.karma(6); dh(c, 5); A.happy(6);
            return [`${ws.name} stares at you, then laughs softly and presses its luminous palm against your sleeve. "Then I choose now, Master. Wherever the Nine Heavens lead, I stay."`];
          } },
          { label: "\"Because nothing with a soul should remain a tool forever.\"", result: (c, rng, A) => {
            const ws = c.weaponSpirit || { name: "Your Weapon Spirit", level: 1, mood: 50 };
            if (c.weaponSpirit) c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 14, 0, 100);
            A.karma(8); cap(c, "soul", 3);
            return [`"A rare mortal heart inside an immortal chest," ${ws.name} murmurs as it returns to ${natalArtifactName(c)}. All winter, its light feels noticeably warmer against your hand.`];
          } },
        ],
      }) },
    ],
  },

  // 2. Bargaining with a Heavenly Secrets Pavilion Seer (天机阁议价)
  {
    id: "dlg_tianji_seer", weight: 5, minRealm: 2, awakened: true, cooldown: 22,
    speaker: () => "The Blindfolded Seer of Tianji Pavilion",
    text: () => "Behind a beaded curtain smelling of bitter mugwort and old sandalwood sits a seer of the Heavenly Secrets Pavilion (天机阁), seven tortoise-shell coins turning lazily in midair around a brass oil lamp. A strip of grey silk hides their eyes. \"Step inside, Fellow Daoist,\" they say without pausing the coins. \"Everyone enters my booth wanting to buy tomorrow. Few know what they are willing to trade for it.\"",
    choices: [
      { label: "\"I want an omen for my next bottleneck.\"", result: () => ({
        speaker: "The Blindfolded Seer",
        text: "Three coins drop flat onto the mahogany board with a crisp clack. \"Heaven's secrets cannot be leaked for nothing (天机不可泄露) — the backlash falls on the speaker unless weighed down with an equal price. Will you pay in clean spirit stones, or in a piece of your own fortune?\"",
        choices: [
          { label: "Lay down ninety spirit stones on the star-chart", cond: c => (c.spiritStones || 0) >= 90, result: (c, rng, A) => {
            A.stones(-90);
            const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
            intel.breakOmen = true;
            cap(c, "comprehension", 1);
            return ["The coins sweep your stones beneath the sleeve of the table in a single silver arc. The Seer traces a cool glyph over your brow: \"Avoid haste on the third exhale of your next breakthrough. Look inward, not upward.\" (Breakthrough Omen acquired.)"];
          } },
          { label: "Trade a rare regional specialty instead", cond: c => !!ownedSpecialtyKey(c), result: (c, rng, A) => {
            const k = ownedSpecialtyKey(c);
            const sp = D.SPECIALTY_BY_KEY[k];
            c.specialties[k] = Math.max(0, (c.specialties[k] || 1) - 1);
            const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
            intel.breakOmen = true;
            bumpDaoInsight(c, 14);
            return [`The Seer inhales the scent of your ${sp.name} (${sp.cn}) and smiles beneath the blindfold. "Far cleaner than coin." They hand you a folded hexagram slip that hums warmly against your heart. (Breakthrough Omen & Dao insight gained.)`];
          } },
          { label: "Pledge a drop of spirit-blood to bear the backlash yourself", result: (c, rng, A) => {
            A.heal(-10);
            const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
            intel.breakOmen = true;
            dh(c, 2);
            return ["Your blood hisses against the hot brass lamp. The flame turns emerald for one heartbeat, printing a crystal-clear portent of your coming gate directly into your eyes. Painful — and priceless."];
          } },
        ],
      }) },
      { label: "\"Divine the secrets of a hidden realm for me.\"", result: () => ({
        speaker: "The Blindfolded Seer",
        text: "The remaining four coins spin faster until they blur into pale rings. \"Secret realms shift like clouds, yet their guardians leave tracks in the five elements. Pay sixty stones for the chart — or test your wits against my hexagram for free.\"",
        choices: [
          { label: "Pay sixty spirit stones for the exact divination", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
            A.stones(-60);
            const sr = rng.choice(D.SECRET_REALMS);
            const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
            intel.realmOmen = { theme: sr.key, guardian: sr.guardian, element: sr.element };
            return [`The Seer taps one stopping coin with a long fingernail. "Seek the ${sr.name} (${sr.cn}) — prepare for ${sr.element} qi and beware ${sr.guardian}." (Secret Realm Omen recorded.)`];
          } },
          { label: "Read the spinning coins yourself to answer their hexagram", result: (c, rng, A) => {
            if (rng.random() < 0.4 + (c.comprehension || 0) / 260 + (c.arraySkill || 0) / 300) {
              const sr = rng.choice(D.SECRET_REALMS);
              const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
              intel.realmOmen = { theme: sr.key, guardian: sr.guardian, element: sr.element };
              cap(c, "comprehension", 2); bumpArray(c, 2);
              return [`"Water over Mountain — Obstruction turning to Opening," you say evenly. The Seer laughs in genuine delight and slides the secret-realm omen (${sr.name} · ${sr.element}) across the table without charging a single stone.`];
            }
            A.happy(-3);
            return ["You name the wrong trigram; the coins drop dead with a dry rattle. \"Close,\" the Seer sighs, \"but close gets cultivators buried in ruins.\" They usher you politely through the curtain."];
          } },
        ],
      }) },
      { label: "\"If Heaven's secrets are already written, why does the Pavilion sell ink?\"", result: () => ({
        speaker: "The Blindfolded Seer",
        text: "The coins freeze in midair. Beneath the grey silk, the Seer's smile sharpens. \"Because ink dries slowly, Fellow Daoist. A cultivator who knows where the cliff drops may still choose to grow wings. Tell me — would you rather know the date of your triumph, or the name of the enemy who will test you?\"",
        choices: [
          { label: "\"Neither. Tell me which habit of mine will betray me.\"", result: (c, rng, A) => {
            dh(c, 5); cap(c, "soul", 2); bumpDaoInsight(c, 15);
            return ["The Seer lowers their head in rare respect. \"Impatience dressed up as ambition,\" they whisper softly. \"Remember that when the thunder gathers.\" You step back into the street feeling oddly awake."];
          } },
          { label: "\"Name the enemy — I prefer meeting knives face to face.\"", result: (c, rng, A) => {
            cap(c, "luck", 2); c.reputation += 3;
            return ["The Seer writes a single surname in tea-water on the table — it evaporates in three seconds, yet its shadow lingers in your memory like a warning bell."];
          } },
        ],
      }) },
    ],
  },

  // 3. Parleying with a Blood-Feud Avenger before steel is drawn (雪恨之约)
  {
    id: "dlg_feud_avenger_parley", weight: 6, minRealm: 2, awakened: true, cooldown: 22,
    cond: c => !!feudAvenger(c) || !!livingNemesis(c),
    speaker: c => {
      const av = feudAvenger(c) || livingNemesis(c);
      return av ? dzName(av) : "The White-Robed Avenger";
    },
    text: c => {
      const av = feudAvenger(c);
      const nem = av || livingNemesis(c);
      const fallen = av ? feudFallenName(c) : "those who fell before your rise";
      return `Mist curls off the dark canal beneath an arched stone bridge. Standing at the center span in plain white mourning linen is ${nem ? dzName(nem) : "a scarred sword-cultivator"}, thumb resting against a cold iron guard — blade still three inches inside its sheath. "Do not reach for your sword yet," they say, voice raw as scraped flint. "Before we bleed into this river over ${fallen}, I want to look you in the eye and ask one thing: do you even remember their face?"`;
    },
    choices: [
      { label: "\"I remember. Every life crossed on this road leaves a weight.\"", result: () => ({
        speaker: c => { const n = feudAvenger(c) || livingNemesis(c); return n ? dzName(n) : "The Avenger"; },
        text: "Their grip on the hilt tightens until their knuckles turn pale as bone. \"Honesty is harder to kill than arrogance,\" they grate out. \"If you truly carry that weight, then tell me — how does a blood-feud (血仇) end without one of us floating face-down by morning?\"",
        choices: [
          { label: "\"Let us settle it with three restrained forms — first blood, not death.\"", result: (c, rng, A) => {
            const av = feudAvenger(c);
            const nem = av || livingNemesis(c);
            const res = A.fight ? A.fight([nem ? nem.name : "White-Robed Avenger", foePower(A, rng, nem?.power, 0.8, 1.15), (c.realm + 1) * 10, "rogue"]) : ["Three crisp sword-forms ring across the bridge."];
            if (fightWon(c, res)) {
              if (av) clearFeud(c, av.nid);
              else if (nem) { nem.role = "rival"; nem.affinity = clampN((nem.affinity || -40) + 30, -100, 100); }
              A.karma(8); dh(c, 5);
              const w = satisfyWallSafe(c, "karmic_closure");
              res.push("Your edge halts a hair's breadth from their collarbone, slicing only a stray lock of white ribbon. They drop their guard, exhale a long bitter breath, and walk away into the mist — the blood-feud broken without another corpse.");
              return ["You step forward under the bridge lanterns, blade held clean and level."].concat(res, w);
            }
            if (c.alive) { A.heal(-9); res.push("Their third stroke slices across your forearm; they step back panting, honour partially satisfied, yet the shadow between you remains."); }
            return ["Steel rings across the fog-wrapped bridge."].concat(res);
          } },
          { label: "\"Take my oath and two hundred stones to guard their surviving kin.\"", cond: c => (c.spiritStones || 0) >= 200, result: (c, rng, A) => {
            const av = feudAvenger(c);
            const nem = av || livingNemesis(c);
            A.stones(-200); A.karma(12); dh(c, 4);
            if (av) clearFeud(c, av.nid);
            else if (nem) { nem.role = "rival"; nem.affinity = clampN((nem.affinity || -40) + 35, -100, 100); }
            const w = satisfyWallSafe(c, "karmic_closure");
            return [`${nem ? nem.name : "The avenger"} stares down at the heavy pouch on the parapet, jaw working silently. At last they sweep it up, bow stiffly toward the dark river, and murmur: "For the living, then — not for you." The cycle of vengeance (冤冤相报) stops tonight.`, ...w];
          } },
        ],
      }) },
      { label: "\"Vengeance only breeds another avenger. Lay down the linen.\"", result: () => ({
        speaker: c => { const n = feudAvenger(c) || livingNemesis(c); return n ? dzName(n) : "The Avenger"; },
        text: "A bitter laugh rattles across the water. \"Easy wisdom from the one still breathing! Tell me, sage — if someone slew the dearest bond in your life, would you preach karma (因果) to them?\"",
        choices: [
          { label: "\"No. I would hunt them too — which is why I do not blame you for coming.\"", result: (c, rng, A) => {
            const av = feudAvenger(c);
            const nem = av || livingNemesis(c);
            if (rng.random() < 0.45 + (c.daoHeart || 0) / 220) {
              if (av) clearFeud(c, av.nid);
              else if (nem) bumpAff(nem, 18);
              dh(c, 5); cap(c, "soul", 2);
              const w = satisfyWallSafe(c, "karmic_closure");
              return [`Silence settles over the bridge for a full minute. ${nem ? nem.name : "They"} slowly unknot the hemp band from their brow and let the wind carry it downstream. "Then we understand each other at last," they whisper, and turn back toward the shore.`, ...w];
            }
            dh(c, 2); A.happy(-3);
            return [`"Then you know why my sword cannot stay sheathed forever," ${nem ? nem.name : "they"} reply quietly. They depart before dawn without striking tonight — leaving a cold promise hanging in the fog.`];
          } },
          { label: "\"Then draw and stop talking.\"", result: (c, rng, A) => {
            const av = feudAvenger(c);
            const nem = av || livingNemesis(c);
            const res = A.fight ? A.fight([nem ? nem.name : "Blood-Feud Avenger", foePower(A, rng, nem?.power, 0.88, 1.22), (c.realm + 1) * 12, "rogue"]) : ["Blades clash above the dark canal."];
            if (fightWon(c, res)) {
              if (av) clearFeud(c, av.nid);
              c.reputation += 6;
              res.push("Lanterns shatter into the canal; when the ripples still, only you remain standing on the span.");
            } else if (c.alive) { A.heal(-12); res.push("You plunge off the low parapet into the icy canal to escape their killing thrust."); }
            return ["Your sleeve snaps back and your weapon clears leather."].concat(res);
          } },
        ],
      }) },
      { label: "\"I remember nothing of the weak. Step aside.\"", result: (c, rng, A) => {
        const av = feudAvenger(c);
        const nem = av || livingNemesis(c);
        A.karma(-10);
        const res = A.fight ? A.fight([nem ? nem.name : "Furious Avenger", foePower(A, rng, nem?.power, 0.85, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Steel explodes across the bridge."];
        if (fightWon(c, res)) { if (av) clearFeud(c, av.nid); c.reputation += 4; res.push("Your ruthlessness ends the parley in three brutal breaths."); }
        else if (c.alive) { A.heal(-11); res.push("Their fury nearly splits your shoulder before you break away down the embankment."); }
        return ["Cold contempt is its own provocation."].concat(res);
      } },
    ],
  },

  // 4. Debating the Great Dao with a rival Sect Elder (名宿论道)
  {
    id: "dlg_rival_elder_dao", weight: 5, minRealm: 4, awakened: true, cooldown: 22,
    speaker: c => {
      const e = rivalElderNpc(c);
      return e ? dzName(e) : "Elder Shen of the Azure Cliff";
    },
    text: c => {
      const e = rivalElderNpc(c);
      return `Wind combs the crooked pines beside a cliff-edge stone weiqi pavilion. ${e ? dzName(e) : "Elder Shen, a famed Dao-scholar of a rival sect,"} sets a white stone upon the weathered board without looking up. "Your name has crossed three prefectures, Fellow Daoist. Sit. Our sects may keep separate mountain gates, yet the sky above them is one. Answer me honestly: when a cultivator climbs past Golden Core, what is the deadliest snare on the Great Dao (大道)?"`;
    },
    choices: [
      { label: "\"Forgetting why you stepped onto the road — losing the mortal heart.\"", result: () => ({
        speaker: c => { const e = rivalElderNpc(c); return e ? dzName(e) : "Elder Shen"; },
        text: "The elder pauses with a black stone pinched between two fingers. \"Sentimental,\" they murmur — not unkindly. \"Yet mortal loves wither in eighty summers while a Daoist walks eight thousand. If you keep your mortal heart whole, how do you bear burying every spring you ever loved?\"",
        choices: [
          { label: "\"By letting grief temper the heart instead of turning it to stone.\"", result: (c, rng, A) => {
            dh(c, 5); cap(c, "comprehension", 2); bumpDaoInsight(c, 22); c.reputation += 6;
            const w = satisfyWallSafe(c, "dao_debate_epiphany");
            return ["The elder drops the black stone gently back into the bowl and laughs — a clear, resonant sound that scatters pine needles down the cliff. \"Well spoken! Iron quenched in cold water is stronger than iron that never knew fire.\" They trade three priceless annotations with you before parting.", ...w];
          } },
          { label: "\"By walking high enough that even time must yield.\"", result: (c, rng, A) => {
            A.qi(0.3); dh(c, 3); bumpDaoInsight(c, 16); c.reputation += 4;
            return ["\"Bold,\" the elder muses, eyes bright with sudden respect. \"Most elders preach detachment because they lack the strength to keep what they hold. Show the Nine Heavens whether you can back those words.\""];
          } },
        ],
      }) },
      { label: "\"Mistaking scripture and orthodox form for the living Dao itself.\"", result: () => ({
        speaker: c => { const e = rivalElderNpc(c); return e ? dzName(e) : "Elder Shen"; },
        text: "Their eyebrows lift sharply; the wind around the pavilion turns noticeably cooler. \"Bold words from a junior to a sect elder! Without lineage and scripture (道统), half the realm would shatter their own meridians before Foundation. Would you tear down the lantern simply because it is not the sun?\"",
        choices: [
          { label: "\"Keep the lantern for the climb — then set it down when dawn breaks.\"", result: (c, rng, A) => {
            cap(c, "comprehension", 3); bumpDaoInsight(c, 24); c.reputation += 7;
            const w = satisfyWallSafe(c, "dao_debate_epiphany");
            return ["For a breath the elder glares — then bursts out laughing and bows over the stone board! \"A boat is carried until the river is crossed, never onto the mountain! You have sharper clarity than half my sect's hall masters.\"", ...w];
          } },
          { label: "\"A true prodigy needs no lantern — only their own eyes.\"", result: (c, rng, A) => {
            dh(c, 3); cap(c, "soul", 2); bumpDaoInsight(c, 12);
            return ["\"Arrogant — yet every great founder sounded arrogant before they succeeded,\" the elder remarks dryly, sliding a white stone across the board to concede the corner."];
          } },
        ],
      }) },
      { label: "\"Mistaking quiet endurance for courage — fearing the leap.\"", result: () => ({
        speaker: c => { const e = rivalElderNpc(c); return e ? dzName(e) : "Elder Shen"; },
        text: "The elder tilts their head, studying your meridians as if measuring a bowstring. \"Then test your leap on this board. One move to break my three-corner encirclement — show me your Dao without speaking another word.\"",
        choices: [
          { label: "Place a stone boldly in the dead center of their eye", result: (c, rng, A) => {
            if (rng.random() < 0.45 + (c.comprehension || 0) / 240 + (c.arraySkill || 0) / 300) {
              cap(c, "comprehension", 3); bumpDaoInsight(c, 22); c.reputation += 8;
              const w = satisfyWallSafe(c, "dao_debate_epiphany");
              return ["Clack! Your single black stone splits their grand encirclement into two dying tails. The elder stares at the board in silence, then rises and salutes you as a peer of the Dao.", ...w];
            }
            bumpDaoInsight(c, 12); cap(c, "comprehension", 1);
            return ["Your daring stroke falls one liberty short — yet the elder nods warmly, resetting the corner to show you the hidden sequence that breaks the trap."];
          } },
          { label: "Sweep a single breath of qi to bow — and let the game remain unfinished", result: (c, rng, A) => {
            dh(c, 4); cap(c, "soul", 2); A.happy(4);
            return ["\"A board unfinished leaves room for a second meeting,\" the elder smiles, pouring you a cup of snow-water tea as twilight golds the peaks."];
          } },
        ],
      }) },
    ],
  },

  /* =========================================================================
   * WAVE 3: THREE MULTI-STAGE SAGAS (器灵初醒 · 凡尘帝业 · 前世道统)
   * ========================================================================= */

  // — The Awakening Blade (器灵初醒) — awakening & tempering your Natal Treasure's
  //   sentient Weapon Spirit (器灵) through resonance, tribulation, and naming.
  {
    id: "weaponspirit_start", arc: true, weight: 7, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "weaponspirit") === 0 && (!!c.natalTreasure || (c.artifacts?.length || 0) > 0),
    speaker: c => `A Murmur from ${natalArtifactName(c)}`,
    text: c => `At the stillness of midnight, ${natalArtifactName(c)} rings once in its resting stand — a clear, lonely note with no wind to stir it. Pale hairline arcs of qi curl along its length like frost ferns blooming on winter glass. Inside the cold metal, something small and fiercely awake brushes against your spiritual sense for the first time: the embryonic stirrings of a Weapon Spirit (器灵).`,
    choices: [
      { label: "Feed it three drops of heart-blood to bind its nascent pulse", result: (c, rng, A) => {
        A.heal(-6); cap(c, "soul", 1);
        arcSet(c, "weaponspirit", 1, { path: "blood" });
        return [`Your blood sizzles into the spirit-grain of ${natalArtifactName(c)} without leaving a stain. The faint humming steadies into a rhythm matching your own heartbeat. (The Awakening Blade begins: nourish the newborn spirit.)`];
      } },
      { label: "Pack it in rare spirit-herbs and forge-ash to temper its shell (8 herbs)", cond: c => (c.herbs || 0) >= 8, result: (c, rng, A) => {
        A.herbs(-8); cap(c, "comprehension", 1);
        arcSet(c, "weaponspirit", 1, { path: "forge" });
        return [`You build a quiet charcoal bed beneath ${natalArtifactName(c)} and feed it medicinal vapour until dawn. The pale light inside shifts from flickering spark to steady ember. (The Awakening Blade begins: temper its vessel.)`];
      } },
      { label: "Hold it across your knees in silent meditation and simply listen", result: (c, rng, A) => {
        dh(c, 3); bumpDaoInsight(c, 10);
        arcSet(c, "weaponspirit", 1, { path: "harmony" });
        return [`You force neither blood nor flame upon it. All night you breathe gently over the cold hilt until the faint presence relaxes and leans back against your awareness like a waking child. (The Awakening Blade begins: walk in harmony.)`];
      } },
      { label: "Suppress the stirring with a sealing talisman — a tool must stay silent", result: (c, rng, A) => {
        arcSet(c, "weaponspirit", 99); dh(c, 1);
        return [`You slap a yellow quieting-charm across the scabbard. The ringing dies with a small, plaintive sigh; ${natalArtifactName(c)} remains obedient, sharp, and forever mute.`];
      } },
    ],
  },
  {
    id: "weaponspirit_trial", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "weaponspirit") === 1 && arcYears(c, "weaponspirit") >= 2,
    speaker: () => "The Unshaped Weapon Spirit",
    text: c => {
      const p = arcOf(c, "weaponspirit")?.path;
      return `Two years of nourishment reach their tipping point beneath a bruised thunder-sky. ${natalArtifactName(c)} leaps unbidden from your grasp and hovers ten feet overhead, drawing silver lightning straight down onto the ridge — an Artifact Heart Tribulation (器劫)! ${p === "blood" ? "Drunk on your heart-blood, the nascent spirit roars like a wild colt trying to throw its rider." : p === "forge" ? "White-hot forging qi swirls around the blade, threatening to crack its core unless properly channelled." : "Inside the lightning-ring, a pale silhouette tests whether your Dao Heart is broad enough to shelter a second mind."}`;
    },
    choices: [
      { label: "Meet the spirit's fierce projection in your sea of consciousness", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Unbridled Weapon-Spirit Projection", A.power() * rng.uniform(0.82, 1.15), (c.realm + 1) * 10, "rogue"]) : ["Blade-intent and Dao Heart clash amid silver lightning."];
        if (fightWon(c, res)) {
          arcSet(c, "weaponspirit", 2, { temp: "proud" }); dh(c, 4); bumpDaoInsight(c, 15);
          res.push("Your will pins the lightning-wreathed phantom to one knee. It laughs proudly — acknowledging you as its true master — and collapses back into the treasure in a torrent of purified brilliance.");
        } else if (c.alive) {
          arcSet(c, "weaponspirit", 2, { temp: "fierce" }); A.heal(-10);
          res.push("Lightning scorches your sleeves before you wrestle the blade back to earth. The spirit respects your stubbornness, fierce and half-tamed, awaiting its final naming.");
        }
        return ["You close your eyes and step straight into the storm inside your own mind."].concat(res);
      } },
      { label: "Steady the Artifact Tribulation with spirit stones and array-pins (120 stones)", cond: c => (c.spiritStones || 0) >= 120, result: (c, rng, A) => {
        A.stones(-120); bumpArray(c, 3);
        arcSet(c, "weaponspirit", 2, { temp: "serene" });
        return ["You scatter a ring of spirit stones around the terrace to ground the surplus thunder. The raging arcs tame into a gentle curtain of blue light, cradling the fledgling spirit safely through its trial."];
      } },
      { label: "Drop your guard and open your dantian to share the lightning equally", result: (c, rng, A) => {
        A.heal(-8); cap(c, "soul", 3); dh(c, 4);
        arcSet(c, "weaponspirit", 2, { temp: "ancient" });
        return ["You raise no shield. Half the tribulation-bolt slams through your own shoulders while the other half tempers the blade. Staggering upright through rising steam, you feel the fledgling spirit wrap around your meridians in fierce, quiet devotion."];
      } },
    ],
  },
  {
    id: "weaponspirit_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "weaponspirit") === 2 && arcYears(c, "weaponspirit") >= 2,
    speaker: c => `${natalArtifactName(c)}'s Awakening Spirit`,
    text: c => `Dawn breaks over clear mountain air. ${natalArtifactName(c)} floats gently before your brow, its spirit-grain luminous as spun starlight. A fully formed Weapon Spirit (器灵) steps out of the gleam and kneels upon a drifting wisp of qi. "The tribulation is past, Master," it speaks in a voice crisp as struck jade. "Give me my path — and let the Nine Heavens hear our resonance."`,
    choices: [
      { label: "Crown it with a sovereign, conquering edge", result: (c, rng, A) => {
        arcSet(c, "weaponspirit", 99);
        const key = natalArtifactKey(c);
        if (key && !c.natalTreasure) c.natalTreasure = key;
        if (key) { c.refinement = c.refinement || {}; c.refinement[key] = (c.refinement[key] || 0) + 2; }
        if (!c.weaponSpirit) {
          c.weaponSpirit = { name: `${natalArtifactName(c)}'s Spirit`, temperament: "fierce", level: 2, mood: 75, awakenedAt: c.age };
        } else {
          c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 2);
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 25, 0, 100);
        }
        c.reputation += 12; dh(c, 4);
        A.note(`Awakened the sovereign Weapon Spirit of ${natalArtifactName(c)} (器灵初醒).`);
        return [`A pillar of golden blade-qi pierces the morning clouds! ${c.weaponSpirit.name} rises with laughing, indomitable eyes and merges back into ${natalArtifactName(c)}, raising its refinement and spirit-rank to ${c.weaponSpirit.level}.`, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.35 }) : [])];
      } },
      { label: "Bind it in serene harmony — shield and sword in one breath", result: (c, rng, A) => {
        arcSet(c, "weaponspirit", 99);
        const key = natalArtifactKey(c);
        if (key && !c.natalTreasure) c.natalTreasure = key;
        if (key) { c.refinement = c.refinement || {}; c.refinement[key] = (c.refinement[key] || 0) + 1; }
        if (!c.weaponSpirit) {
          c.weaponSpirit = { name: `${natalArtifactName(c)}'s Spirit`, temperament: "serene", level: 2, mood: 85, awakenedAt: c.age };
        } else {
          c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 2);
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 30, 0, 100);
        }
        dh(c, 6); cap(c, "soul", 3); cap(c, "comprehension", 2);
        A.note(`Tempered a serene Weapon Spirit in ${natalArtifactName(c)} (器灵初醒).`);
        return [`Clear lotus-light washes across the courtyard. ${c.weaponSpirit.name} bows deeply, its presence calm as a high mountain tarn, knitting seamlessly into your Dao Heart (spirit-rank ${c.weaponSpirit.level}).`, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.35 }) : [])];
      } },
      { label: "Let the spirit choose its own ancient temperament and bond", result: (c, rng, A) => {
        const pref = arcOf(c, "weaponspirit")?.temp || "ancient";
        arcSet(c, "weaponspirit", 99);
        const key = natalArtifactKey(c);
        if (key && !c.natalTreasure) c.natalTreasure = key;
        if (!c.weaponSpirit) {
          c.weaponSpirit = { name: `${natalArtifactName(c)}'s Spirit`, temperament: D.WEAPON_SPIRIT_TEMPERAMENTS?.[pref] ? pref : "ancient", level: 2, mood: 90, awakenedAt: c.age };
        } else {
          c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 1) + 2);
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 35, 0, 100);
        }
        cap(c, "luck", 3); A.karma(8); bumpDaoInsight(c, 20);
        A.note(`Granted freedom of temperament to ${c.weaponSpirit.name} (器灵初醒).`);
        return [`"You give me myself?" ${c.weaponSpirit.name} whispers in wonder. Ancient runes blossom along the length of ${natalArtifactName(c)} as it settles beside your soul — fierce, loyal, and utterly its own (spirit-rank ${c.weaponSpirit.level}).`];
      } },
    ],
  },

  // — The Mortal Throne (凡尘帝业) — a besieged mortal dynasty begs a Nascent Soul+
  //   cultivator to serve as State Preceptor (国师), weighing Karma vs attachment.
  {
    id: "mortalcrown_start", arc: true, weight: 7, minRealm: 5, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "mortalcrown") === 0,
    speaker: () => "Crown Prince Zhao of the Fallen Banner",
    text: () => "Three days of sleet have glazed your mountain stairs. At dusk, a gaunt mortal youth in torn dragon-brocade drags himself to your threshold on bleeding knees, flanked by two shivering old ministers clutching a cracked imperial jade seal. \"Great Ancestor,\" the prince gasps, forehead pressed to the frozen flagstones. \"Rebel dukes and a rogue demon-cultivator have ringed our capital. Ten million subjects wait behind crumbling brick. Descend as our State Preceptor (国师) — name any treasury, any mountain vein, only save the dynasty!\"",
    choices: [
      { label: "Accept the jade seal and descend openly as State Preceptor (国师)", result: (c, rng, A) => {
        if (!c.statePreceptor) {
          if (E.acceptStatePreceptor) E.acceptStatePreceptor(c);
          if (!c.statePreceptor) {
            const seat = c.world?.locations?.find(l => l.type === "city") || c.world?.locations?.find(l => World.typeOf?.(l)?.settle);
            c.statePreceptor = { locId: seat ? seat.id : 0, since: c.age };
          }
        }
        A.karma(8); c.reputation += 6;
        arcSet(c, "mortalcrown", 1, { path: "preceptor" });
        return ["You lift the cracked imperial seal; warmth melts the sleet around the prince's knees. When your cloud-chariot descends into the besieged capital, every bronze bell on the walls rings at once. (The Mortal Throne begins: you wear the mantle of State Preceptor.)"];
      } },
      { label: "Refuse the title, yet walk into the besieged city incognito to guard the people", result: (c, rng, A) => {
        A.karma(10); dh(c, 3);
        arcSet(c, "mortalcrown", 1, { path: "shadow" });
        return ["\"Keep your robes and titles,\" you tell the trembling prince. \"I answer to no throne — only to the living behind your walls.\" You follow them down the mountain wrapped in plain grey hemp. (The Mortal Throne begins: a hidden guardian walks the capital.)"];
      } },
      { label: "Accept — in exchange for their imperial spirit-vein and palace vaults", result: (c, rng, A) => {
        A.stones(150); A.karma(-8); c.reputation += 4;
        arcSet(c, "mortalcrown", 1, { path: "tyrant" });
        return ["The ministers blanch, then bow so low their caps hit the ice. Imperial tribute-wagons roll toward your peak before the moon rises. Every mortal throne has a price. (The Mortal Throne begins: the dynasty is yours to bend.)"];
      } },
      { label: "Close the mountain gate — mortal crowns turn to ash in a blink", result: (c, rng, A) => {
        arcSet(c, "mortalcrown", 99); dh(c, 3); A.happy(-2);
        return ["You leave the prince kneeling in the sleet. Before winter ends, riders bring word that the old dynasty's capital burned for seven nights. You tell yourself that an immortal cannot mend every anthill."];
      } },
    ],
  },
  {
    id: "mortalcrown_trial", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "mortalcrown") === 1 && arcYears(c, "mortalcrown") >= 2,
    speaker: () => "The Rebel Army's Blood-Banner Advisor",
    text: c => {
      const p = arcOf(c, "mortalcrown")?.path;
      return `Two years into the siege, black smoke hangs low over the imperial palace tiles. Outside the South Gate, the rebel warlord's hired demonic cultivator floats atop a banner of stitched bones, hammering the city's ancient stone walls with crimson thunder — while inside the court, frightened ministers whisper of opening the gates to save their own skins.${p === "tyrant" ? " Even the young emperor eyes your gilded seat with mingled awe and terror." : ""}`;
    },
    choices: [
      { label: "Rise above the battlements and duel the demonic advisor", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Blood-Banner Demonic Advisor", A.power() * rng.uniform(0.9, 1.24), (c.realm + 1) * 14, "rogue"]) : ["Immortal light splits the storm above the battlements."];
        if (fightWon(c, res)) {
          arcSet(c, "mortalcrown", 2, { merit: "valor" });
          A.karma(12); c.reputation += 10; shiftUnrestSafe(curLoc(c), -12); World.syncLocation?.(c);
          res.push("The bone-banner burns to grey cinders across the sky. Seeing their immortal patron fall, fifty thousand rebel soldiers drop their spears and flee across the river.");
        } else if (c.alive) {
          arcSet(c, "mortalcrown", 2, { merit: "scarred" }); A.heal(-12);
          res.push("Your clash shatters half the outer bastion; both of you withdraw bloodied, yet the rebel assault stalls in terror beneath your surviving aura.");
        }
        return ["You step off the vermilion watchtower straight onto the storm-wind."].concat(res);
      } },
      { label: "Weave a grand protective array over the capital and open the granaries", result: (c, rng, A) => {
        if (rng.random() < 0.4 + (c.arraySkill || 0) / 130 + (c.comprehension || 0) / 320) {
          bumpArray(c, 5); A.karma(15); c.reputation += 8; shiftUnrestSafe(curLoc(c), -15); World.syncLocation?.(c);
          arcSet(c, "mortalcrown", 2, { merit: "shield" });
          return ["You anchor four corner-wards at the cardinal gates, lifting a dome of clear golden light that turns crimson thunder to harmless rain. Inside the walls, hot millet-porridge steams in every ward until the besiegers starve and scatter."];
        }
        A.heal(-9); A.karma(8); bumpArray(c, 2);
        arcSet(c, "mortalcrown", 2, { merit: "shield" });
        return ["Holding a mortal city's ward nearly drains your dantian dry, cracking your lips with frost — yet the outer wall holds until autumn rains wash out the rebel camp."];
      } },
      { label: "Purge the treacherous ministers and force the court to fight with iron fear", result: (c, rng, A) => {
        A.stones(180); A.karma(-14); dh(c, -2); shiftUnrestSafe(curLoc(c), 10); World.syncLocation?.(c);
        arcSet(c, "mortalcrown", 2, { merit: "iron" });
        return ["Three heads roll down the marble palace steps before noon. No minister speaks of surrender again; terrified generals drive the rebels back across the river in a desperate midnight sally, leaving the treasury wide open to your hand."];
      } },
    ],
  },
  {
    id: "mortalcrown_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "mortalcrown") === 2 && arcYears(c, "mortalcrown") >= 2,
    speaker: () => "Emperor Zhao",
    text: () => "Peace returns to the river-plains. In the great Hall of Supreme Harmony, the young Emperor Zhao kneels before a towering gilded statue carved in your likeness, offering a golden decree: \"Because of you, our dynasty endures. Let every prefecture raise incense-shrines to our Eternal State Preceptor (国师) — binding the realm's mortal fate-luck (王朝气运) to your name forever!\" Yet as the incense smoke rises, you feel it curling like silk chains around your Nascent Soul: heavy with mortal karma, sweet and perilous.",
    choices: [
      { label: "Shatter the golden statue and depart cleanly — let mortals rule mortals", result: (c, rng, A) => {
        arcSet(c, "mortalcrown", 99);
        A.karma(22); dh(c, 7); cap(c, "soul", 3); c.reputation += 14;
        const w1 = satisfyWallSafe(c, "mortal_tempering");
        const w2 = satisfyWallSafe(c, "karmic_closure");
        A.note("Saved a mortal dynasty, then refused its shrines to keep the Dao clear (凡尘帝业).");
        return ["One flick of your sleeve crumbles the gilded idol into harmless gold dust. \"Build granaries, not temples,\" you tell the stunned court, and step upward into the bright morning clouds. Unbound by crowns yet warmed by ten million grateful hearts, your Dao Heart rings clear as glass.", ...w1, ...w2, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.4 }) : [])];
      } },
      { label: "Accept the Eternal Preceptor's seal and bind your ancestral clan to the realm", result: (c, rng, A) => {
        arcSet(c, "mortalcrown", 99);
        if (!c.statePreceptor) {
          if (E.acceptStatePreceptor) E.acceptStatePreceptor(c);
          if (!c.statePreceptor) {
            const seat = c.world?.locations?.find(l => l.type === "city") || c.world?.locations?.find(l => World.typeOf?.(l)?.settle);
            c.statePreceptor = { locId: seat ? seat.id : 0, since: c.age };
          }
        }
        const clan = ensureClanSafe(c);
        clan.standing = (clan.standing || 0) + 45;
        clan.wealth = (clan.wealth || 0) + 300;
        A.stones(420); c.reputation += 18; A.karma(8);
        const w = satisfyWallSafe(c, "mortal_tempering");
        A.note("Crowned Eternal State Preceptor (国师), uplifting your ancestral clan.");
        return [`You accept the golden decree. Across twelve prefectures, incense rises to your name, tribute streams into your vaults (420 spirit stones), and the ${clan.name} ascends overnight into an untouchable pillar of the mortal realm. (Clan standing ${clan.standing}.)`, ...w, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.35 }) : [])];
      } },
      { label: "Harvest the dynasty's gathered dragon-fortune straight into your cultivation", result: (c, rng, A) => {
        arcSet(c, "mortalcrown", 99);
        A.qi(1.2); A.karma(-26); dh(c, -4); c.reputation -= 6;
        A.note("Siphoned a mortal dynasty's fate-luck into your own cultivation.");
        return ["You breathe in — and the shimmering golden cloud of imperial luck above the palace collapses straight into your dantian! Your cultivation surges violently forward, while below you the gilded statue cracks down the middle and the young emperor shivers in sudden, inexplicable winter chill."];
      } },
    ],
  },

  // — Echo of a Former Heaven (前世道统) — tracking karmic ripples to a past self's
  //   Spirit-Will Inheritance across forgotten ruins and reincarnation echoes.
  {
    id: "pastwill_start", arc: true, weight: 7, minRealm: 4, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "pastwill") === 0,
    speaker: () => "An Echo Across Reincarnation",
    text: c => {
      const echo = unresolvedEcho(c);
      return echo
        ? `Three nights running, the same dream wakes you before dawn: a cold hand — your own, yet scarred differently — carving a luminous seal into black basalt above a sea of clouds. You wake with a name humming behind your ribs: ${echo.name}${echo.epithet ? `, ${echo.epithet}` : ""}. Karmic ripples (因果涟漪) are pulling you toward a Past-Life Spirit-Will Inheritance (前世道统) buried somewhere in this realm.`
        : "Three nights running, the same dream wakes you before dawn: a lone cultivator standing on a rain-washed cliff, sealing a sliver of unyielding Dao-will inside a bronze bell before the sky shatters overhead. When you wake, the scent of ancient pine-smoke lingers on your pillow and your meridians hum with an unfamiliar cadence — the distant call of a Past-Life Spirit-Will Inheritance (前世道统).";
    },
    choices: [
      { label: "Follow the karmic thread across the realm's forgotten ruins", result: (c, rng, A) => {
        arcSet(c, "pastwill", 1, { path: "seek" }); cap(c, "soul", 1);
        return ["You pack dried rations and trace the faint pull southward wherever mountain fog gathers thickest. Every old ruin-stone you pass seems to answer your footsteps with a quiet sigh. (Echo of a Former Heaven begins: trace the past will.)"];
      } },
      { label: "Enter deep seclusion to reconstruct the dream's forgotten seal first", result: (c, rng, A) => {
        arcSet(c, "pastwill", 1, { path: "introspect" }); cap(c, "comprehension", 2); bumpDaoInsight(c, 12);
        return ["For seven weeks you transcribe every half-remembered glyph onto silk until a crude map of ley-lines emerges from your own handwriting. (Echo of a Former Heaven begins: unlock the memory.)"];
      } },
      { label: "Burn incense and sever the echo — this life belongs only to you", result: (c, rng, A) => {
        arcSet(c, "pastwill", 99); dh(c, 4);
        return ["You sweep the dream out of your sea of consciousness like last autumn's leaves. Whoever walked in an earlier heaven had their chance; this Dao is yours alone."];
      } },
    ],
  },
  {
    id: "pastwill_trial", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "pastwill") === 1 && arcYears(c, "pastwill") >= 2,
    text: c => {
      const echo = unresolvedEcho(c);
      return `Two years of tracking lead you into a sunless gorge where a moss-choked stone doorway stands flush against the cliff — the sealed cave-abode of ${echo ? echo.name : "your forgotten former self"}. Across its threshold coils a decaying Nine-Cycles Prohibition Array, while three greedy tomb-raiders perch on the opposite crag, blades half-drawn, waiting for you to spring the traps for them.`;
    },
    choices: [
      { label: "Step up and answer the stone gate with your own Dao-rhythm", result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.soul || 0) / 260 + (c.comprehension || 0) / 300) {
          bumpDaoInsight(c, 18); arcSet(c, "pastwill", 2, { entry: "resonance" });
          return ["You press your palm to the cold basalt and circulate the cadence from your dream. The ancient prohibition recognises your spirit-frequency without a spark of hostility — parting smoothly like water while locking the stalking raiders outside in sudden blinding fog!"];
        }
        A.heal(-9); arcSet(c, "pastwill", 2, { entry: "bruised" });
        return ["Your rhythm falters on the seventh turn; pale lightning throws you back against the moss. Bleeding at the lip, you adjust the cadence and slip through the narrowing crack before the gate snaps shut."];
      } },
      { label: "Turn and drive the shadowing scavengers out of the gorge first", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Tomb-Raider Elder", A.power() * rng.uniform(0.85, 1.18), (c.realm + 1) * 12, "rogue"]) : ["You clear the gorge of scavengers."];
        if (fightWon(c, res)) {
          A.stones(rng.randint(120, 240)); c.reputation += 5;
          arcSet(c, "pastwill", 2, { entry: "valor" });
          res.push("With the scavengers scattered across the scree, you cross the ancient threshold unharried.");
        } else if (c.alive) {
          A.heal(-10); arcSet(c, "pastwill", 2, { entry: "bruised" });
          res.push("You trade harsh blows along the cliff ledge until a loose rockslide forces both sides apart, letting you dive inside the stone portal alone.");
        }
        return ["\"Vultures do not enter an ancestor's hall.\""].concat(res);
      } },
      { label: "Dismantle the Nine-Cycles Prohibition Array stone by stone", result: (c, rng, A) => {
        const ok = E.disarmRuinHazard ? E.disarmRuinHazard(c, rng, 34) : (rng.random() < clampN(((c.arraySkill || 0) + 18) / 100, 0.15, 0.92));
        if (ok) {
          const sk = bumpArray(c, 6); arcSet(c, "pastwill", 2, { entry: "array" });
          return [`Working with calm precision, you unpick all nine nested rings until the ancient ward folds open like an unlocked fan — and leaves a subtle tripping-snare behind for the raiders. (Formation mastery ${sk}/100.)`];
        }
        bumpArray(c, 2); A.heal(-8); arcSet(c, "pastwill", 2, { entry: "bruised" });
        return ["Two outer rings detonate in stinging gravel, yet the breach is wide enough for you to enter the dark sanctum beyond."];
      } },
    ],
  },
  {
    id: "pastwill_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "pastwill") === 2 && arcYears(c, "pastwill") >= 2,
    speaker: c => { const echo = unresolvedEcho(c); return echo ? `Spirit-Will of ${echo.name}` : "The Spirit-Will of a Former Heaven"; },
    text: c => {
      const echo = unresolvedEcho(c);
      const quote = echo?.willMessage ? ` 「${echo.willMessage}」` : "";
      return `At the heart of the candleless sanctum sits a figure woven from cracked porcelain-white light, cross-legged beside a dry stone tea-tray. When it lifts its eyes, they mirror your own gaze across a gulf of centuries.${quote} "You followed the ripple all the way home," the Spirit-Will (前世道统) murmurs softly. "One question before this remnant scatters: have you come to wear my old robes — or to walk past where I fell?"`;
    },
    choices: [
      { label: "\"I honour your road — and I will break past its ceiling.\"", result: (c, rng, A) => {
        const echo = unresolvedEcho(c);
        if (echo) echo.resolved = true;
        arcSet(c, "pastwill", 99);
        A.qi(0.95); bumpDaoInsight(c, 35); cap(c, "comprehension", 4); dh(c, 6);
        const t = A.learnTech ? A.learnTech() : null;
        const w1 = satisfyWallSafe(c, "dao_debate_epiphany");
        const w2 = satisfyWallSafe(c, "karmic_closure");
        A.note("Inherited and surpassed a Past-Life Spirit-Will (前世道统).");
        return [`The porcelain-white silhouette smiles — a radiant, unburdened grin — and shatters into ten thousand motes of clear Dao-light that pour straight into your brow! ${t ? `Among the ancient memories, you comprehend ${t}.` : "Forgotten insights crystallize into pure strength inside your core."}`, ...w1, ...w2, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.45 }) : [])];
      } },
      { label: "Kneel and receive the Former Will's legacy in quiet reverence", result: (c, rng, A) => {
        const echo = unresolvedEcho(c);
        if (echo) echo.resolved = true;
        arcSet(c, "pastwill", 99);
        A.qi(0.65); cap(c, "soul", 4); dh(c, 5); A.karma(10);
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note("Received the Past-Life Spirit-Will Inheritance in reverence (前世道统).");
        return ["You light the last dry stick of incense on the stone tray and bow three times. The Spirit-Will lays a cool, luminous palm atop your crown, entrusting its remaining treasure and calm wisdom into your keeping before fading like morning frost.", ...(A.giveArtifact ? A.giveArtifact("Heaven") : []), ...w];
      } },
      { label: "Leave a sliver of your own Spirit-Will beside it for a future age", result: (c, rng, A) => {
        const echo = unresolvedEcho(c);
        if (echo) echo.resolved = true;
        arcSet(c, "pastwill", 99);
        if (E.sealSpiritWill && !c.spiritWillSealed && ((c.realm || 0) >= 6 || c.ascended)) {
          E.sealSpiritWill(c, "Walk further than I did — the Nine Heavens are only a doorway.");
        }
        A.karma(14); dh(c, 6); c.reputation += 12; bumpDaoInsight(c, 25);
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note("Carved a living continuation beside an ancient Spirit-Will (前世道统).");
        return ["You carve a single fresh line beneath the old seal on the sanctum wall: a lantern passed forward from one heaven to the next. The Former Will bows in deep contentment and dissolves into quiet golden rain across your shoulders.", ...w];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 4: IMMORTAL COSMOS REACTIVE EVENTS
   * (异火·灵田·傀儡·押镖黑市·灵酒悟道茶·雷劫淬体·合纵连横·命魂灯·功法融合·道域·古碑拓印·功德金轮·业火红雷)
   * ========================================================================= */

  // --- #11 Heavenly Flames & Spirit Fires (异火与灵火) ---
  {
    id: "w4_volcanic_flame_rumor", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    text: c => {
      const f = flameMetaOf(nextFlameKeyFor(c));
      return `Ash falls like warm grey snow across the basalt pass above ${locName(c)}. Down in a newly cracked volcanic fissure, sulfurous vents hiss through twisted pine roots, and every ember curling upward burns not orange but a luminous, unnatural hue — villagers whisper that an untamed Heavenly Flame (异火), perhaps the ${f.name} (${f.cn}), has stirred from a thousand-year slumber beneath the magma shelf.`;
    },
    choices: [
      { label: "Descend the blistering fissure to trace the flame's spirit-vein", result: (c, rng, A) => {
        const key = nextFlameKeyFor(c);
        const f = flameMetaOf(key);
        const clue = discoverFlameSafe(c, key);
        if (rng.random() < 0.45 + (c.constitution || 0) / 260 + (c.soul || 0) / 300) {
          cap(c, "soul", 2); bumpDaoInsight(c, 10);
          return [`Heat shimmers against your brows as you cling to obsidian ledges above the singing vent. For one breathless heartbeat, a petal of ${f.name} (${f.cn}) blooms in the gloom and mirrors your spiritual sense before sinking back into the earth. You climb out with scorched hems and its exact ley-line bearing burned into memory.`, ...clue];
        }
        A.heal(-8); cap(c, "constitution", 1);
        return [`A sudden plume of magma-qi lashes across the rim, singeing your sleeves and blistering your forearm before you leap clear. Still, you caught the unmistakable pulse of ${f.name} (${f.cn}) deep in the rock.`, ...clue];
      } },
      { label: "Buy the fleeing ore-miners' charred survey-rubbing (55 stones)", cond: c => (c.spiritStones || 0) >= 55, result: (c, rng, A) => {
        const key = nextFlameKeyFor(c);
        const f = flameMetaOf(key);
        A.stones(-55);
        const clue = discoverFlameSafe(c, key);
        grantSpecSafe(c, "abyss_iron", 1);
        return [`A soot-faced foreman gladly trades his scorched copper-plate survey and a chunk of fire-veined ore for fifty-five spirit stones. The tunnel markings lead straight toward the nesting cavern of ${f.name} (${f.cn}). (+1 Abyssal Blood-Iron.)`, ...clue];
      } },
      { label: "Sit cross-legged on the windy rim and drink the stray fire-qi", result: (c, rng, A) => {
        A.qi(0.26); c.alchemySkill = (c.alchemySkill || 0) + 3;
        return ["You leave the molten depths to bolder fools and breathe the rising warmth along the basalt shelf. Your meridians glow faintly like banked charcoal, and your sense for furnace-heat grows noticeably keener. (+3 Alchemy skill.)"];
      } },
    ],
  },
  {
    id: "w4_furnace_flame_resonance", weight: 7, minRealm: 2, awakened: true, cooldown: 14,
    cond: c => !!c.flame,
    text: c => `In the hush of the third watch, ${activeFlameLabel(c)} wakes unbidden inside your bronze cauldron. Instead of roaring wildly, the Heavenly Flame (异火) folds itself into slow, breathing lotus petals that turn the charcoal bed transparent as spun glass — humming in exact cadence with the qi circulating through your dantian.`,
    choices: [
      { label: "Harmonize your breath with the flame to burn out hidden pill toxicity", result: (c, rng, A) => {
        const fl = activeFlameLabel(c);
        purgeToxSafe(c, 16);
        c.alchemySkill = (c.alchemySkill || 0) + 4;
        dh(c, 2);
        return [`You guide a hairline thread of ${fl} gently along your outer meridians. Stubborn dregs of pill toxicity (丹毒) hiss away as pale blue smoke, leaving your channels clear as washed mountain quartz. (+4 Alchemy skill.)`];
      } },
      { label: "Drop fresh spirit-herbs into the singing cauldron for a bold refinement (6 herbs)", cond: c => (c.herbs || 0) >= 6, result: (c, rng, A) => {
        const fl = activeFlameLabel(c);
        A.herbs(-6);
        if (rng.random() < 0.5 + (c.alchemySkill || 0) / 140 + (c.soul || 0) / 300) {
          c.alchemySkill = (c.alchemySkill || 0) + 5;
          A.qi(0.35); A.stones(rng.randint(70, 140));
          return [`Seizing the brief harmony of ${fl}, you cast six spirit herbs into the luminous core. Three dew-bright pills condense before dawn — two sold for crisp spirit stones, one dissolving on your tongue in a rush of pure qi.`];
        }
        A.heal(-6); c.alchemySkill = (c.alchemySkill || 0) + 2;
        return [`The resonance slips on the final turn; ${fl} coughs a plume of bitter ash that blisters your knuckles. Even a scorched batch teaches you where the flame's temper hides.`];
      } },
      { label: "Quench a stray edge of your blade in the lotus-fire to study forging rhythm", result: (c, rng, A) => {
        const key = natalArtifactKey(c);
        bumpDaoInsight(c, 12); cap(c, "comprehension", 1);
        if (key) { c.refinement = c.refinement || {}; c.refinement[key] = (c.refinement[key] || 0) + 1; }
        return [`Sparks chime like wind-bells as ${activeFlameLabel(c)} licks along ${natalArtifactName(c)}. When the glow cools, fine spirit-grain patterns stand sharper across the metal.`];
      } },
    ],
  },
  {
    id: "w4_rival_alchemist_covet", weight: 7, minRealm: 3, awakened: true, cooldown: 16,
    cond: c => !!c.flame,
    speaker: c => {
      const r = rivalElderNpc(c);
      return r ? dzName(r) : "Master Gu of the Crimson Cauldron Hall";
    },
    text: c => {
      const r = rivalElderNpc(c);
      return `The scent of roasted licorice and quenched brass clings to the courtyard tea-table. ${r ? dzName(r) : "Master Gu, an elder alchemist with soot-stained silk cuffs,"} sets down his porcelain cup and fixes gleaming eyes on the ember-heat shimmering faint beneath your collar. "Do not trouble yourself hiding it, Fellow Daoist," he murmurs smoothly. "An old pill-master knows the breath of a Heavenly Flame (异火) from forty paces. ${activeFlameLabel(c)} is wasted in an amateur's furnace. Name your price — or step outside the courtyard and let us see whose spirit-sense deserves to hold it."`;
    },
    choices: [
      { label: "Challenge him to an open Pill-Fire Control duel before witnesses", result: (c, rng, A) => {
        if (rng.random() < 0.42 + (c.alchemySkill || 0) / 130 + (c.soul || 0) / 260) {
          c.alchemySkill = (c.alchemySkill || 0) + 6; c.reputation += 10; A.stones(rng.randint(90, 180));
          return [`Two cauldrons hum beneath the eaves. You thread ${activeFlameLabel(c)} so finely it strips husk from seed without scorching a petal, while his ordinary earth-fire sputters in envy. He pays his wager in tight-lipped silence and leaves the inn before noon.`];
        }
        A.happy(-4); c.alchemySkill = (c.alchemySkill || 0) + 3;
        return ["His decades of steady wrist-work edge past your wild flame by a hair's breadth. He laughs dryly, pockets the bragging rights, and departs — leaving you determined to master every ember you hold."];
      } },
      { label: "Meet his arrogance with steel outside the courtyard gate", result: (c, rng, A) => {
        const r = rivalElderNpc(c);
        const res = A.fight ? A.fight([r ? r.name : "Coveting Pill-Hall Elder", foePower(A, rng, r?.power, 0.82, 1.18), (c.realm + 1) * 12, "rogue"]) : ["Flame and sword clash beneath the courtyard eaves."];
        if (fightWon(c, res)) {
          const herbs = rng.randint(8, 16);
          A.herbs(herbs); c.reputation += 7;
          res.push(`Singe-marks blacken his embroidered hem as he yields and flees down the lane, dropping an oil-paper bundle of ${herbs} rare spirit herbs in his haste.`);
        } else if (c.alive) {
          A.heal(-9);
          res.push("His exploding pill-gourd drives you back over the garden wall with ringing ears — yet your flame remains firmly sealed within your dantian.");
        }
        return ["\"A Heavenly Flame chooses its own furnace — step outside and ask it yourself.\""].concat(res);
      } },
      { label: "Sell him a single sealed spark-imprint for heavy stones and peace", result: (c, rng, A) => {
        const gain = rng.randint(130, 220);
        A.stones(gain); A.heal(-4); cap(c, "charm", 1);
        return [`You trim a harmless wisp from the outer petal of ${activeFlameLabel(c)} into his jade bottle — enough to kindle one mortal furnace, never enough to birth a rival seed. He weighs the bottle in delight and counts out ${gain} spirit stones without another threat.`];
      } },
    ],
  },

  // --- #12 Spirit Medicine Garden (灵田) ---
  {
    id: "w4_dew_spirit_blessing", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    cond: c => (c.abode || 0) >= 1,
    text: () => "Silver moonlight pools across the terraced beds of your Spirit Garden (灵田). Stepping softly onto the stone verandah past midnight, you pause in wonder: a ring of thumb-sized, translucent Dew-Spirits (灵露精) is pirouetting over the damp soil, shaking cold blue starlight from their gossamer sleeves onto every tender sprout.",
    choices: [
      { label: "Scatter powdered spirit-stone dust as an offering to invite their blessing (35 stones)", cond: c => (c.spiritStones || 0) >= 35, result: (c, rng, A) => {
        A.stones(-35);
        const nudged = accelerateGardenSafe(c, 2);
        const h = rng.randint(6, 12);
        A.herbs(h); A.karma(5); A.happy(6);
        return [`The tiny spirits chime like glass droplets as they whirl through the shining dust, drenching your terraced Spirit Garden (灵田) in luminous dew. ${nudged ? `${nudged} planted plot(s) surge years closer to harvest, and ` : ""}fresh wild shoots yield ${h} extra spirit herbs by sunrise.`];
      } },
      { label: "Hold your breath and watch their Wood-qi dance in silence", result: (c, rng, A) => {
        const nudged = accelerateGardenSafe(c, 1);
        bumpDaoInsight(c, 14); cap(c, "comprehension", 2); dh(c, 2);
        return [`You do not stir a pebble. Watching how effortlessly the dew-spirits weave moonlight into sap reveals a quiet truth of growth and patience. ${nudged ? `By dawn, ${nudged} garden plot(s) have grown visibly fuller.` : "By dawn, every leaf along your sill gleams with crisp vitality."}`];
      } },
      { label: "Bottle their condensed spirit-dew in a jade phial before they scatter", result: (c, rng, A) => {
        purgeToxSafe(c, 14); A.herbs(rng.randint(5, 9)); A.karma(-4);
        return ["The startled spirits pop like soap-bubbles into the mist, leaving half a jade phial of icy lunar dew in your palm. Drinking a drop scours stubborn pill-dregs from your tongue, though the terrace feels strangely quiet for a season."];
      } },
    ],
  },
  {
    id: "w4_garden_spirit_thief", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    cond: c => (c.abode || 0) >= 1,
    text: () => "Three hours before cockcrow, a dry bamboo stake snaps in your terraced Spirit Garden (灵田). Peering through the oiled-paper lattice, you spot a crouched silhouette in a moth-eaten cloak — a nimble rogue herbalist with a jade trowel in one hand and a silver-tailed ferret keeping watch on his shoulder, already loosening the earth around your ripest roots.",
    choices: [
      { label: "Trigger your abode's concealed ward-lines to snare him cleanly", cond: c => (c.arraySkill || 0) >= 10 || !!c.abodeWard, result: (c, rng, A) => {
        bumpArray(c, 3); A.herbs(rng.randint(5, 10)); A.stones(rng.randint(35, 80));
        return ["A twist of your wrist wakes the stones buried along the terrace wall. Mist-rings lock neatly around the thief's ankles; he surrenders his wicker basket — full of wild mountain herbs and pilfered stones — and swears on his ancestors never to climb your ridge again."];
      } },
      { label: "Step onto the terrace and drive the intruder off by force", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Moonlit Herb-Thief", A.power() * rng.uniform(0.65, 0.98), (c.realm + 1) * 8, "rogue"]) : ["You scatter the thief over the garden wall."];
        if (fightWon(c, res)) {
          const h = rng.randint(6, 12);
          A.herbs(h); c.reputation += 3;
          res.push(`He vaults the low stone wall with a singed cloak, leaving behind his canvas satchel packed with ${h} fresh spirit herbs.`);
        } else if (c.alive) {
          A.heal(-6); A.herbs(-Math.min(3, c.herbs || 0));
          res.push("Blinding pepper-smoke fills the terrace; coughing hard, you hear him scramble down the scree with a handful of your outer shoots.");
        }
        return ["\"Wrong ridge, wrong garden.\""].concat(res);
      } },
      { label: "Let him slip away — then shadow the ferret back to his hidden herb-hollow", result: (c, rng, A) => {
        if (rng.random() < 0.45 + (c.soul || 0) / 260 + (c.luck || 0) / 280) {
          const h = rng.randint(10, 18);
          A.herbs(h); grantSpecSafe(c, "frost_lotus", 1); cap(c, "luck", 1);
          return [`Masking your breath, you trail the silver ferret two li up a mossy gorge straight to the thief's secret limestone hollow — claiming ${h} wild spirit herbs and a cool Frostmere Ice-Lotus (寒渊冰莲) left drying on flat slate.`];
        }
        A.herbs(-Math.min(2, c.herbs || 0)); A.happy(-2);
        return ["The clever beast doubles back through a cold stream and loses you in the fog. By the time you return to your Spirit Garden, two prized roots are missing from the corner bed."];
      } },
    ],
  },

  // --- #13 Cultivation Puppets & Spirit Marionettes (傀儡之道) ---
  {
    id: "w4_derelict_puppet_workshop", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    text: () => "Behind a curtain of wild mountain kudzu sits the collapsed timber roof of an old Puppet-Artisan's Workshop (傀儡作坊). Dust motes drift through shafts of pale sun onto workbenches littered with lacquer-chipped ironwood forearms, tarnished brass springs, and half-carved formation plates still smelling faintly of pine-resin and lightning-ink.",
    choices: [
      { label: "Salvage intact formation diagrams and dormant beast cores", result: (c, rng, A) => {
        bumpArray(c, 4); grantSpecSafe(c, "beast_core", 1); A.stones(rng.randint(40, 95));
        return ["Sifting through the cedar drawers with a steady hand, you recover an uncracked Spirit Beast Core (妖丹), a handful of calibration stones, and three pages of joint-array notation that sharpen your Formation Mastery (+4)."];
      } },
      { label: "Strip antique spring-joints to reinforce your battle puppet", cond: c => !!c.puppet, result: (c, rng, A) => {
        const tuned = tunePuppetSafe(c, 0.1);
        bumpArray(c, 3);
        return [tuned
          ? `Working until dusk by candlelight, you fit the workshop's supple cloud-bronze tendons into ${puppetDisplayName(c)}. Its joints snap into posture with zero lag — repaired, oiled, and hitting harder than the day it was forged.`
          : "You gather a neat pouch of antique brass joints and formation pins, saving them for the day you raise a true battle puppet (傀儡)."];
      } },
      { label: "Pry open the locked ironwood master-chest beneath the lathe", result: (c, rng, A) => {
        if (rng.random() < 0.48 + (c.arraySkill || 0) / 140) {
          const st = grantSteleSafe(c, "stele_puppet", 1);
          A.stones(rng.randint(60, 120)); bumpArray(c, 3);
          return ["You lift the false catch before the poisoned needle-spring can trip. Inside rests an oiled silk packet holding a bronze rubbing of ancient mechanism glyphs and a stack of uncut spirit stones.", ...st];
        }
        A.heal(-8); bumpArray(c, 1);
        return ["Click — a hidden cross-spring whips a blunt ironwood rod straight across your ribs! Bruised and swearing softly, you salvage only scraps of notation from the splintered lid."];
      } },
    ],
  },
  {
    id: "w4_rogue_ironwood_bridge", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    text: () => "Mist churns over a single mossy stone arch spanning a roaring gorge. Standing motionless at the center span is a seven-foot Ironwood War-Puppet (铁木战傀), its lacquer peeled by three hundred winters, one tarnished brass eye-lamp still burning stubborn green. As your boot touches the first flagstone, its wooden jaw clacks open: \"HALT. STATE SECT TOKEN — OR SURRENDER PASSAGE.\"",
    choices: [
      { label: "Trace the exposed back-seam and unpick its core array", result: (c, rng, A) => {
        const ok = E.disarmRuinHazard ? E.disarmRuinHazard(c, rng, 28) : (rng.random() < clampN(((c.arraySkill || 0) + 20) / 95, 0.2, 0.92));
        if (ok) {
          bumpArray(c, 5); grantSpecSafe(c, "beast_core", 1); A.stones(rng.randint(55, 110));
          return ["You sidestep its creaking halberd and press three fingers against the fifth vertebra where its wood-grain hides a silver array-pin. With a long mechanical sigh, the Ironwood Puppet (傀儡) kneels politely — yielding its pristine Spirit Beast Core (妖丹) and clearing the bridge."];
        }
        A.heal(-7); bumpArray(c, 2);
        return ["Its shoulder-plate whips round faster than dry timber has any right to move, bruising your forearm before you vault over the parapet and dash across the far side."];
      } },
      { label: "Shatter the rogue construct in open combat", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Ancient Ironwood Bridge-Puppet", A.power() * rng.uniform(0.76, 1.1), (c.realm + 1) * 10, "rogue"]) : ["Splinters and brass springs burst across the mossy span."];
        if (fightWon(c, res)) {
          grantSpecSafe(c, "beast_core", 1); c.reputation += 4; A.stones(rng.randint(50, 100));
          res.push("Your final strike splits its chest-plate clean down the seam. Amid tumbling oak gears, you lift a humming Spirit Beast Core (妖丹) still warm with ancient qi.");
        } else if (c.alive) {
          A.heal(-9);
          res.push("The relentless construct drives you back off the arch with cracked knuckles — forcing you to ford the icy rapids a li downstream.");
        }
        return ["\"Your sect turned to dust three centuries ago, old sentry.\""].concat(res);
      } },
      { label: "Salute with an orthodox scholar's bow and offer a polite spirit stone", cond: c => (c.spiritStones || 0) >= 20, result: (c, rng, A) => {
        A.stones(-20); A.karma(4); cap(c, "comprehension", 1);
        const st = grantSteleSafe(c, "stele_puppet", 1);
        return ["The green lamp blinks twice as your courtesy triggers an ancient hospitality subroutine. The Ironwood Puppet grounds its halberd, bows stiffly at the waist, and extends a damp cedar scroll tube before stepping aside.", ...st];
      } },
    ],
  },

  // --- #14 Caravan Escorts & Black Market (押镖与黑市) ---
  {
    id: "w4_bandit_toll_road", weight: 7, minRealm: 1, awakened: true, cooldown: 13,
    cond: c => (curLoc(c)?.unrest || 0) >= 25 || !!c.caravan,
    text: c => `Pine-pitch torches hiss in the damp night along the sunken trade road outside ${locName(c)}. A felled cedar trunk studded with iron spikes blocks the wagon ruts; twelve red-scarfed highwaymen lounge atop the embankment, their captain tapping a notched saber against an escort guild pennant (押镖旗). "High unrest makes costly roads, Fellow Daoist," he calls down with a grin. "Leave a hundred stones for the mountain king, or let your mules learn how fast they bleed."`,
    choices: [
      { label: "Step beneath the escort banner and break their ambush", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Red-Scarf Toll Captain", A.power() * rng.uniform(0.72, 1.05), (c.realm + 1) * 9, "rogue"]) : ["Torches scatter as you break the bandit line."];
        if (fightWon(c, res)) {
          const spoils = rng.randint(60, 130);
          A.stones(spoils); A.karma(8); c.reputation += 5;
          shiftUnrestSafe(loc, -10); shiftProsperitySafe(loc, 4); World.syncLocation?.(c);
          const fav = bumpMerchantFavorSafe(c, 1);
          res.push(`The red-scarfed raiders bolt into the cedar dark, leaving ${spoils} spirit stones of stolen toll-silver behind. Grateful caravan drivers spread your name across the guild-halls (Merchant Favor ${fav}).`);
        } else if (c.alive) {
          A.heal(-8);
          res.push("Arrows and pitch-jars force you to fight a bruised rear-guard until the wagons rattle clear of the gorge.");
        }
        return ["\"Tell your mountain king this road belongs to those who walk it.\""].concat(res);
      } },
      { label: "Flash caravan guild hand-signs and haggle the toll down (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => {
        A.stones(-40); cap(c, "charm", 1);
        const fav = bumpMerchantFavorSafe(c, 1);
        return [`You trade three crisp underworld proverbs across the dark. Recognizing someone who knows the escort trade (押镖) inside out, the captain spits, pockets forty stones for wine-money, and hauls the spiked trunk aside. (Merchant Favor ${fav}.)`];
      } },
      { label: "Snap a mist-veil ward to slip the wagons round the dry creekbed", result: (c, rng, A) => {
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 150 + (c.luck || 0) / 300) {
          bumpArray(c, 2); const fav = bumpMerchantFavorSafe(c, 1); A.stones(rng.randint(35, 75));
          return [`Under a blanket of quiet illusion-fog, you guide horses and muffled wheels along the gravel wash while the bandits shout at shadows. The caravan master presses an escort bonus into your sleeve at dawn. (Merchant Favor ${fav}.)`];
        }
        A.heal(-5); A.stones(-Math.min(30, c.spiritStones || 0));
        return ["A wheel cracks on loose shale, drawing a volley of iron bolts before you break away down the ridge with lighter pockets."];
      } },
    ],
  },
  {
    id: "w4_black_market_lantern", weight: 7, minRealm: 2, awakened: true, cooldown: 14,
    text: () => "Down an alley where the eaves nearly touch, a single cinnabar lantern hangs upside-down — the quiet sign of a midnight Ghost-Market stall (黑市). A hunched peddler in a bamboo rain-hat lifts the lid of a black-lacquered chest without speaking, revealing three untraceable wares: an ancient charred stele rubbing, a sealed mystery jade slip, and a glowing off-biome forging mineral.",
    choices: [
      { label: "Buy the charred ancient stele rubbing (75 stones)", cond: c => (c.spiritStones || 0) >= 75, result: (c, rng, A) => {
        A.stones(-75);
        const stKey = pickSteleKey(c);
        const lines = grantSteleSafe(c, stKey, 1);
        return ["You drop seventy-five spirit stones into the peddler's dry palm and tuck the mulberry-paper rubbing inside your robe before the lantern blinks out.", ...lines];
      } },
      { label: "Gamble on the sealed mystery jade slip (90 stones)", cond: c => (c.spiritStones || 0) >= 90, result: (c, rng, A) => {
        A.stones(-90);
        if (rng.random() < 0.52 + (c.luck || 0) / 280) {
          const t = A.learnTech ? A.learnTech() : null;
          bumpDaoInsight(c, 18); cap(c, "comprehension", 2);
          return [`Cracking the wax seal back in your room releases a clean hum of immortal script! ${t ? `Inside lies the complete circulation map of ${t}.` : "Forgotten meridian diagrams unfold across your mind, worth ten times the price."}`];
        }
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        return [`The jade slip holds only half a faded love-poem — yet wedged beneath its velvet lining you find a smuggled ${sp.name} (${sp.cn}) that salvages the bargain.`];
      } },
      { label: "Buy the off-biome specialty parcel at midnight discount (50 stones)", cond: c => (c.spiritStones || 0) >= 50, result: (c, rng, A) => {
        A.stones(-50);
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        return [`No questions asked, no guild ledger stamped. You wrap the ${sp.name} (${sp.cn}) in oilcloth and step back into the rain-washed street.`];
      } },
      { label: "Tip off the prefecture watch to the contraband ring", result: (c, rng, A) => {
        A.karma(7); c.reputation += 4; shiftUnrestSafe(curLoc(c), -6); World.syncLocation?.(c);
        return ["By the time copper gongs echo down the alley, the lantern-peddler has vanished over the rooftops — leaving behind crates of stolen caravan cloth returned to rightful merchants."];
      } },
    ],
  },
  {
    id: "w4_escort_guild_gratitude", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    cond: c => (c.caravansCompleted || 0) >= 1 || Object.keys(c.merchantFavor || {}).length > 0 || (c.realm || 0) >= 2,
    speaker: () => "Escort Master Lei of the Four-Winds Banner",
    text: () => "Warm ginger-steam curls through a noisy post-station inn. A broad-shouldered veteran with a brass escort-badge claps his cup down and rises to greet you with both hands clasped: \"I know that steady stride anywhere! You've kept more than one wagon-train breathing on these roads. Sit — the Four-Winds Escort Guild (押镖行) never lets a debt go cold. Pick how we repay a friend.\"",
    choices: [
      { label: "Accept a crate of rare off-biome trade specialty", result: (c, rng, A) => {
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        bumpMerchantFavorSafe(c, 1); A.happy(4);
        return [`He slides a wax-sealed cedar box across the bench: a pristine ${sp.name} (${sp.cn}) brought in on yesterday's fast mules, plus his guild's standing discount along the trade lanes.`];
      } },
      { label: "Ask for whispered road-intelligence on ancient ruins and flames", result: (c, rng, A) => {
        const key = nextFlameKeyFor(c);
        const clue = discoverFlameSafe(c, key);
        cap(c, "luck", 1); A.happy(3);
        return ["Master Lei lowers his voice beneath the clatter of chopsticks, sketching a scorched mountain pass on the back of a tea-bill where his outriders saw fire-birds circling midnight cracks.", ...clue];
      } },
      { label: "Refuse payment — simply share a jug of coarse road-wine as equals", result: (c, rng, A) => {
        A.karma(6); c.reputation += 5; bumpMerchantFavorSafe(c, 2); A.happy(6);
        return ["Lei throws back his head with a booming laugh and pours two clay bowls to the brim. By morning, every caravan captain on the highway knows your name as a righteous protector of the roads."];
      } },
    ],
  },

  // --- #15 Spirit Brews, Tea & Banquets (灵酒与悟道茶) ---
  {
    id: "w4_drunken_sword_immortal", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "The Barefoot Drunken Sword-Immortal",
    text: () => "Moonlight silvers the curved clay tiles of a roadside temple. Perched astride the ridgepole with a stained crimson gourd tucked under one elbow is an untidy old swordsman with wild grey hair and eyes bright as wet flint. He flicks a brimming porcelain bowl straight down toward your hands — not a drop spills! \"Cold night for a sober Dao, youngster! Catch this Hundred-Blossom Spirit Wine (灵酒) and tell me if your sword still knows how to laugh!\"",
    choices: [
      { label: "Drain the Spirit Wine in one breath and trade verses till dawn", result: (c, rng, A) => {
        grantBrewSafe(c, "crimson_wine");
        A.qi(0.32); bumpDaoInsight(c, 15); A.happy(8);
        return ["Liquid apricot-fire floods your chest, warming stagnant corners of your meridians while the old immortal claps time on the roof tiles with a dry peach-branch. For the next three years, the fragrance of his Spirit Wine (灵酒) lingers in your breath and steadies your cultivation."];
      } },
      { label: "Leap onto the tiles and trade three wine-hazed sword-forms", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Drunken Sword-Immortal (Restrained)", A.power() * rng.uniform(0.82, 1.15), (c.realm + 1) * 10, "rogue"]) : ["Peach-wood and sword-qi chime across the moonlit roof."];
        grantBrewSafe(c, "crimson_wine");
        if (fightWon(c, res)) {
          cap(c, "comprehension", 3); bumpDaoInsight(c, 20); c.reputation += 8;
          res.push("He laughs so hard he nearly rolls off the eaves, tossing you the rest of his vintage gourd in delighted salute!");
        } else if (c.alive) {
          cap(c, "comprehension", 2); bumpDaoInsight(c, 12); A.heal(-5);
          res.push("His peach-twig taps your wrist three times before you can draw breath — yet every bruise marks a flaw in your posture you will never repeat.");
        }
        return ["You kick off the stone wall and meet him under the bright autumn moon."].concat(res);
      } },
      { label: "Offer fresh spirit herbs to sweeten his gourd in quiet courtesy (5 herbs)", cond: c => (c.herbs || 0) >= 5, result: (c, rng, A) => {
        A.herbs(-5); grantBrewSafe(c, "crimson_wine"); A.karma(5); dh(c, 4); cap(c, "soul", 1);
        return ["He sniffs the herbs with sudden, sober appreciation, drops them into his gourd, and whispers a three-line sword-mantra that settles like clear dew across your Dao Heart."];
      } },
    ],
  },
  {
    id: "w4_moonlit_tea_pavilion", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    text: () => "White mist drifts across a quiet mountain lotus pond where an open-sided wooden pavilion glows with a single charcoal brazier. Three traveling Daoists sit in wordless circle around a celadon pot — the unmistakable crisp, bittersweet aroma of Bodhi Enlightenment Tea (悟道茶) curling out over the water. One lifts an empty cup toward the moonlight in silent invitation.",
    choices: [
      { label: "Take the cup and offer one honest insight from your own cultivation", result: (c, rng, A) => {
        grantBrewSafe(c, "bodhi_brew");
        bumpDaoInsight(c, 22); dh(c, 4); cap(c, "comprehension", 2);
        const w = satisfyWallSafe(c, "dao_debate_epiphany");
        return ["One sip of the pale gold Enlightenment Tea (悟道茶) clears the fog behind your eyes as if a winter shutter had been thrown open. You speak ten plain words about your bottlenecks; the three wanderers nod in quiet resonance until the embers turn white.", ...w];
      } },
      { label: "Contribute fine spirit herbs to brew a second pot for the circle (6 herbs)", cond: c => (c.herbs || 0) >= 6, result: (c, rng, A) => {
        A.herbs(-6); grantBrewSafe(c, "cloud_tea");
        A.karma(7); cap(c, "soul", 2); A.happy(6);
        return ["Your herbs sweeten the second steeping with cool mountain qi. Before parting at daybreak, the eldest host presses a slip of calligraphy into your palm and wishes your next breakthrough calm skies."];
      } },
      { label: "Stand respectfully beneath the willow and listen from afar", result: (c, rng, A) => {
        dh(c, 3); bumpDaoInsight(c, 10); purgeToxSafe(c, 8);
        return ["Even the drifting steam across the pond settles your heartbeat. Sometimes the deepest tea-session is the one you never interrupt."];
      } },
    ],
  },

  // --- #16 Tribulation Prep & Lightning Body Tempering (渡劫筹备与雷劫淬体) ---
  {
    id: "w4_storm_watcher_tips", weight: 7, minRealm: 3, awakened: true, cooldown: 15,
    speaker: () => "Old Thunder-Coat, the Ridge Storm-Watcher",
    text: () => "Purple squalls grumble across a blackened basalt ridge where copper needles jut from stacked cairns. Beneath an oiled-hemp canopy sits a gaunt old cultivator whose hair stands faintly on end — scars like silver tree-branches tracing his collarbones. \"Sky's thickening early this year,\" he rasps, tapping a charcoal diagram of thunder-lines. \"Nine fools out of ten wait till the Heavenly Tribulation (天劫) splits their roof before asking how to meet it. Care to learn how lightning behaves before it asks for your bones?\"",
    choices: [
      { label: "Study his lightning-grounding array notes (set Anchor Array stance)", result: (c, rng, A) => {
        bumpArray(c, 5);
        const hasAnchor = Object.values(c.battleArrays || {}).some(v => v > 0) || !!c.abodeWard;
        let flagNote = "";
        if (!hasAnchor) {
          c.battleArrays ||= {};
          c.battleArrays.nine_palace = (c.battleArrays.nine_palace || 0) + 1;
          flagNote = " Seeing your bare belt, he tosses you a weathered Nine-Palace grounding flag so you have an anchor ready.";
        }
        setStanceSafe(c, "array_anchor");
        cap(c, "comprehension", 1);
        return [`He traces how a corner-anchored formation channels twenty percent of heavenly wrath straight into bedrock (引雷入阵).${flagNote} Your Formation Mastery climbs (+5), and your tribulation stance shifts cleanly to Anchor with Battle Array.`];
      } },
      { label: "Stand bare-armed in the crackling rain to practice Lightning Body Tempering (雷劫淬体)", result: (c, rng, A) => {
        A.heal(-7); addBodyTemperSafe(c, 95); cap(c, "constitution", 2);
        setStanceSafe(c, "lightning_body");
        return ["Sparks snap across your ribs until your teeth taste of copper — yet beneath the sting, sinew and marrow knit tighter and denser! Old Thunder-Coat grins approvingly as your stance aligns to Lightning Body Tempering (雷劫淬体)."];
      } },
      { label: "Buy his copper lightning-divination talisman (70 stones)", cond: c => (c.spiritStones || 0) >= 70, result: (c, rng, A) => {
        A.stones(-70);
        const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
        intel.breakOmen = true;
        cap(c, "soul", 2);
        return ["You tuck the humming copper plate into your sash. Its quiet pulse maps the thin seams in the storm-clouds, granting a clear Breakthrough Omen (+6% odds on your next realm climb)."];
      } },
    ],
  },
  {
    id: "w4_tribulation_scar_hum", weight: 7, minRealm: 4, awakened: true, cooldown: 16,
    text: () => "Not a single cloud mars the noon sky, yet the air inside your seclusion chamber suddenly smells of ozone and struck flint. A faint silver thread — an old remnant scar of heavenly thunder — begins to hum along your meridians like a bowstring drawn taut. Far above the Nine Heavens, your next Tribulation is already measuring the weight of your cultivation.",
    choices: [
      { label: "Lean into the resonance to harden flesh and bone (雷劫淬体)", result: (c, rng, A) => {
        A.heal(-6); addBodyTemperSafe(c, 120); cap(c, "constitution", 2);
        setStanceSafe(c, "lightning_body"); dh(c, 3);
        return ["Rather than recoiling, you open your pores to the dry static hum. Bone sings like tempered iron as you commit to Lightning Body Tempering (雷劫淬体) — ready to turn Heaven's whip into your anvil."];
      } },
      { label: "Channel the humming static into your Natal Treasure (天雷祭宝)", cond: c => !!c.natalTreasure, result: (c, rng, A) => {
        const key = c.natalTreasure;
        setStanceSafe(c, "thunder_quench");
        const gained = E.bumpRefinement ? E.bumpRefinement(c, key, 1) : 0;
        if (!gained) bumpDaoInsight(c, 12);
        if (c.weaponSpirit && typeof c.weaponSpirit === "object") {
          c.weaponSpirit.mood = clampN((c.weaponSpirit.mood || 50) + 10, 0, 100);
        }
        return [`Pale blue sparks leap off your fingertips and dance eagerly along ${natalArtifactName(c)}. Your stance aligns to Thunder-Quench Natal Blade (天雷祭宝), priming the treasure to drink future tribulation-fire.${gained ? ` (Refinement rises to +${E.refineLevel ? E.refineLevel(c, key) : (c.refinement?.[key] || 1)}.)` : " (Already at +6 peak — +12 Dao Insight.)"}`];
      } },
      { label: "Quiet the omen with serene breath and cleanse your dantian", result: (c, rng, A) => {
        dh(c, 5); purgeToxSafe(c, 12); cap(c, "soul", 2);
        return ["You breathe out slowly until the metallic tang fades from your palate. Let the thunder come in its own season; a calm sea reflects the sky without trembling."];
      } },
    ],
  },

  // --- #17 Sect Diplomacy & Life-Soul Lanterns (合纵连横与命魂灯) ---
  {
    id: "w4_rival_sect_envoy", weight: 7, minRealm: 3, awakened: true, cooldown: 16,
    cond: c => !!(c.sectKey || c.ownSect) || (c.realm || 0) >= 3,
    speaker: c => `Secret Envoy of ${sectShortName(rivalSectKeyFor(c))}`,
    text: c => {
      const rKey = rivalSectKeyFor(c);
      const rName = sectShortName(rKey);
      return `No crest adorns the grey traveling cloak of the visitor waiting beneath your courtyard plum tree, yet their jade waist-seal flashes unmistakably with the sigil of ${rName}. "The realm's winds are turning, Fellow Daoist," the envoy murmurs, glancing once at the dark hills. "In times like these, survival belongs to those who master Horizontal and Vertical Alliances (合纵连横). ${rName} is willing to put ink to jade tonight — quiet truce, or mutual defense. What word do I carry back before sunrise?"`;
    },
    choices: [
      { label: "Seal a discreet non-aggression truce between mountain gates", result: (c, rng, A) => {
        const rKey = rivalSectKeyFor(c);
        setTreatySafe(c, rKey, "truce");
        sectMerit(c, 10); c.reputation += 5; cap(c, "charm", 1);
        return [`Two halves of a jade tally click together cleanly in the dark. A quiet truce now holds with ${sectShortName(rKey)}, sparing border patrols and earning quiet praise from your elders.`];
      } },
      { label: "Press boldly for a full mutual-defense alliance", result: (c, rng, A) => {
        const rKey = rivalSectKeyFor(c);
        if (rng.random() < 0.42 + (c.charm || 0) / 260 + Math.max(0, c.reputation || 0) / 300) {
          setTreatySafe(c, rKey, "ally");
          sectMerit(c, 18); c.reputation += 10; A.stones(rng.randint(80, 150));
          return [`Your calm assessment of regional ley-lines and rival threats wins the envoy's genuine respect. Before dawn, a formal Mutual Alliance (合纵连横) with ${sectShortName(rKey)} is sealed in vermilion wax, accompanied by a goodwill gift of spirit stones.`];
        }
        setTreatySafe(c, rKey, "truce"); sectMerit(c, 6);
        return [`"A full alliance asks too much trust for one night," the envoy replies smoothly — yet concedes a preliminary border truce with ${sectShortName(rKey)} so both sides may test each other's word.`];
      } },
      { label: "Turn the envoy away and report their secret overture to your own elders", result: (c, rng, A) => {
        sectMerit(c, 12); A.karma(-4); A.stones(rng.randint(45, 90));
        return ["You decline to touch the jade tally and hand a full transcript of the midnight parley to your hall elders at dawn. Your sect rewards your vigilance with stones and merit — though the neighboring mountain gate will not soon forget the snub."];
      } },
    ],
  },
  {
    id: "w4_soul_lantern_flicker", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    cond: c => Array.isArray(c.soulLanterns) && c.soulLanterns.some(l => l && (
      (l.nid != null && npcById(c, l.nid)?.alive) || rels(c).some(n => n && n.alive && n.name === l.name)
    )),
    text: c => {
      const target = lanternTargetNpc(c);
      const who = target ? target.name : "a distant sworn companion";
      return `Dead silence fills your meditation chamber — until a sharp crackle snaps your eyes open. On the sandalwood altar, the Life-Soul Lantern (命魂灯) bearing the spirit-name of ${who} is guttering wildly, its warm golden flame shrinking to a trembling indigo needle! Somewhere a hundred li away, cold iron or a ruin trap is closing in on their life-thread.`;
    },
    choices: [
      { label: "Burn a drop of essence-qi to send a guardian ward down the lantern-thread", result: (c, rng, A) => {
        const target = lanternTargetNpc(c);
        A.heal(-7); A.karma(10); dh(c, 4);
        if (target) bumpAff(target, 18);
        return [`You press your thumb to the copper lamp-cup and pour pure vitality straight into the flickering wick. Hundreds of li away, a pale golden shield blooms out of thin air to deflect a lethal blow from ${target ? target.name : "your distant bond"}! The Life-Soul Lantern (命魂灯) steadies to a bright, grateful amber.`];
      } },
      { label: "Mount your sword-light and race across the night sky to reach them", result: (c, rng, A) => {
        const target = lanternTargetNpc(c);
        const res = A.fight ? A.fight(["Ambush Stalker", A.power() * rng.uniform(0.75, 1.12), (c.realm + 1) * 10, "rogue"]) : ["You descend like a falling star and scatter their attackers."];
        if (fightWon(c, res)) {
          A.karma(12); c.reputation += 6;
          if (target) {
            bumpAff(target, 22);
            if (E.grantFavor) E.grantFavor(c, target, 1);
            else target.favor = (target.favor || 0) + 1;
          }
          res.push(`You drop from the clouds just as steel flashes in the pines, scattering the ambushers before ${target ? target.name : "your companion"} takes a mortal wound. Tears and quiet relief warm the cold mountain road.`);
        } else if (c.alive) {
          A.heal(-10); if (target) bumpAff(target, 12);
          res.push(`You take a ragged cut pulling ${target ? target.name : "them"} clear of the killing formation, dragging both of you out through the brambles before dawn.`);
        }
        return ["You kick open the window shutter and tear straight across the starlit clouds."].concat(res);
      } },
      { label: "Feed the lamp-cup with spirit herbs and stones to anchor their soul (4 herbs, 40 stones)", cond: c => (c.herbs || 0) >= 4 && (c.spiritStones || 0) >= 40, result: (c, rng, A) => {
        const target = lanternTargetNpc(c);
        A.herbs(-4); A.stones(-40); A.karma(6); dh(c, 3);
        if (target) bumpAff(target, 10);
        return [`Crushed herb-ash and powdered spirit stone hiss inside the Life-Soul Lantern (命魂灯). The guttering indigo spark thickens back to calm gold — buying ${target ? target.name : "your distant bond"} the clear breath needed to escape peril.`];
      } },
    ],
  },

  // --- #18 Scripture Fusion & Dao Domains (功法融合与道域) ---
  {
    id: "w4_waterfall_element_fusion", weight: 7, minRealm: 3, awakened: true, cooldown: 15,
    text: () => "Deep in a jagged basalt canyon, an icy mountain cataract plunges straight into a boiling crimson magma basin. You expect a violent explosion — instead, frost-white water and molten fire spiral gracefully around one another into a singing prism of silver mist. Watching opposing principles weave rather than shatter sparks a sudden revelation in Scripture Fusion (功法融合).",
    choices: [
      { label: "Sit drenched in the twin-element mist to weave the cadence into your arts", result: (c, rng, A) => {
        bumpDaoInsight(c, 20); cap(c, "comprehension", 2);
        const techs = (Array.isArray(c.techniques) ? c.techniques : []).filter(t => D.TECHNIQUES?.[t]);
        c.mastery = c.mastery || {};
        for (const t of techs.slice(0, 2)) c.mastery[t] = (c.mastery[t] || 0) + 14;
        return [`Hour after hour, ice-spray chills your left shoulder while steam warms your right. Two rigid forms in your memory suddenly interlock like river-tides — deepening your technique mastery and illuminating the path of Scripture Fusion (功法融合).`];
      } },
      { label: "Attempt a daring dual-element qi circulation on the wet basalt", result: (c, rng, A) => {
        if (rng.random() < 0.48 + (c.comprehension || 0) / 250 + (c.soul || 0) / 300) {
          A.qi(0.48); bumpDaoInsight(c, 16); dh(c, 3);
          return ["Fire chases ice through your twelve meridians without a single tremor! Your dantian rings like struck bronze as your cultivation surges cleanly forward."];
        }
        A.heal(-8); bumpDaoInsight(c, 8);
        return ["The two currents collide beneath your sternum in a sharp jolt of scalding chill. You cough a mouthful of mist and step back — bruised, yet certain where the seam between elements lies."];
      } },
      { label: "Harvest the twin-tempered condensation along the mossy ledges", result: (c, rng, A) => {
        purgeToxSafe(c, 12); A.herbs(rng.randint(6, 11)); grantSpecSafe(c, "cloud_jade", 1);
        return ["You fill a stoppered gourd with cool steam-dew and pry a translucent nugget of Cloudmarsh Spirit Jade (云泽灵玉) from the mineral-crusted ledge."];
      } },
    ],
  },
  {
    id: "w4_ancient_dao_domain_glimpse", weight: 7, minRealm: 4, awakened: true, cooldown: 16,
    text: c => {
      const dom = pickDomainInfo(c);
      return `Crossing a wind-scoured saddle between two peaks, every sound abruptly dies. Snowflakes drift *upward* from the pine boughs; a rusted bronze sword hangs frozen mid-swing three feet above a cracked boulder. Ten thousand years after its master vanished from the Nine Heavens, a fossilized sliver of an Ancient Immortal's Dao Domain (道域) still bends reality inside this hollow — resonating faintly with the principle of ${dom.name} (${dom.cn}).`;
    },
    choices: [
      { label: "Step into the still center and press your own Dao against the ancient echo", result: (c, rng, A) => {
        const dom = pickDomainInfo(c);
        bumpDaoInsight(c, 26); cap(c, "comprehension", 2); cap(c, "soul", 2);
        const w = satisfyWallSafe(c, "dao_debate_epiphany");
        return [`Pressure like an invisible ocean settles across your ribs — then parts as your own spiritual sense answers in kind! For ten crystal breaths you see how a Nascent Soul sovereign projects an entire Dao Domain (道域) like ${dom.name} (${dom.cn}) across a battlefield.`, ...w];
      } },
      { label: "Walk the boundary ring and transcribe its spatial geometry", result: (c, rng, A) => {
        bumpArray(c, 6); dh(c, 3); bumpDaoInsight(c, 14);
        return ["You trace the exact perimeter where falling snow reverses direction. A Dao Domain, you realize, is an array written not on stone but directly onto Heaven's breath. (+6 Formation Mastery.)"];
      } },
      { label: "Bow respectfully to the departed immortal and gather the crystallized qi-frost", result: (c, rng, A) => {
        A.qi(0.38); A.stones(rng.randint(70, 140)); A.karma(4);
        return ["You clasp hands toward the hovering bronze sword before harvesting three palms of pure crystallized qi along the rim. When you look back from the pass, the upward snow has finally begun to fall."];
      } },
    ],
  },

  // --- #19 Ruin Cartography & Stele Rubbings (古碑拓印与秘境勘舆) ---
  {
    id: "w4_cliffside_stele_rubbing", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    text: c => {
      const st = D.STELE_BY_KEY?.[pickSteleKey(c)] || D.ANCIENT_STELES?.[0] || { name: "Ancient Dao Stele", cn: "太古残碑" };
      return `Half-veiled in dripping purple wisteria above a cloud-filled gorge leans a ten-foot slab of weathered black granite. Running a sleeve across the lichen uncovers deep, razor-clean strokes carved not by chisel but by an ancient immortal's fingertip — an unrecorded section of 「${st.name} · ${st.cn}」, waiting for a careful Ancient Stele Rubbing (古碑拓印).`;
    },
    choices: [
      { label: "Spread oiled mulberry paper and lift a careful charcoal rubbing", result: (c, rng, A) => {
        const stKey = pickSteleKey(c);
        const lines = grantSteleSafe(c, stKey, 1);
        cap(c, "comprehension", 2); bumpDaoInsight(c, 12);
        return ["With steady strokes of pine-soot and damp paper, you transfer every weathered character cleanly onto your scroll. Even dry on mulberry leaf, the ancient calligraphy seems to breathe.", ...lines];
      } },
      { label: "Probe the deepest sword-grooves directly with bare spiritual sense", result: (c, rng, A) => {
        const stKey = pickSteleKey(c);
        if (rng.random() < 0.42 + (c.soul || 0) / 250 + (c.comprehension || 0) / 280) {
          const lines = grantSteleSafe(c, stKey, 2);
          bumpDaoInsight(c, 20); cap(c, "soul", 2);
          return ["A fierce remnant sword-cry rings inside your skull — yet your Dao Heart holds fast! Beneath the surface script, you uncover a hidden second layer of glyph-strokes and copy both fragments cleanly.", ...lines];
        }
        A.heal(-7);
        const lines = grantSteleSafe(c, stKey, 1);
        return ["Residual killing-intent lashes back along your spiritual sense, dropping you to one knee with a nosebleed before you still your breath and finish a single partial rubbing.", ...lines];
      } },
      { label: "Survey the surrounding gorge and mark the hidden approaches in your atlas", result: (c, rng, A) => {
        bumpArray(c, 4); A.stones(rng.randint(45, 95)); cap(c, "luck", 1);
        return ["You chart the wind-corridors, loose shale, and collapsed ruin-stairs beneath the cliff — discovering a weathered traveler's pouch wedged behind the plinth along the way."];
      } },
    ],
  },
  {
    id: "w4_ruin_cartographer_trade", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Old Mo, the Ruin Cartographer",
    text: () => "At a drafty crossroads teahouse, a sun-browned elder with ink-blackened thumbnails unrolls three crinkled lambskin maps held down by river pebbles. \"Half the fools diving into Secret Realms die on the first stair because they never bought a decent chart,\" he chuckles, tapping a red-inked canyon. \"Got a spare stele tracing, a ruin omen, and a lead on a subterranean mineral vein — what's your trade, Fellow Daoist?\"",
    choices: [
      { label: "Buy his annotated Stele & Secret Realm chart (70 stones)", cond: c => (c.spiritStones || 0) >= 70, result: (c, rng, A) => {
        A.stones(-70);
        const stKey = pickSteleKey(c);
        const stLines = grantSteleSafe(c, stKey, 1);
        const sr = rng.choice(D.SECRET_REALMS);
        const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
        intel.realmOmen = { theme: sr.key, guardian: sr.guardian, element: sr.element };
        return [`Old Mo grins, pockets the stones, and hands over both a clean rubbing fragment and his margin-notes on the ${sr.name} (${sr.cn}) — warning of ${sr.element} qi and ${sr.guardian}.`, ...stLines];
      } },
      { label: "Trade your own travel sketches for a rare biome specialty", result: (c, rng, A) => {
        const sp = offBiomeSpecialty(c); grantSpecSafe(c, sp.key, 1);
        cap(c, "comprehension", 1); bumpArray(c, 2);
        return [`You sketch three treacherous passes from memory across the corner of his map. Delighted by the accuracy, Old Mo swaps you a cloth-wrapped ${sp.name} (${sp.cn}) he pried from a collapsed tunnel last spring.`];
      } },
      { label: "Buy him a pot of hot jasmine tea and swap stories of ancient traps", result: (c, rng, A) => {
        bumpArray(c, 4); cap(c, "luck", 2); A.happy(5);
        return ["Over three refills of cheap tea, he teaches you how to read mortar-cracks for pressure-plates and false ceiling stones — cheap wisdom that keeps cultivators breathing a hundred years longer."];
      } },
    ],
  },

  // --- #20 Merit Halo, Karmic Fire & Epithet Boons (功德金轮·业火红雷·名号远扬) ---
  {
    id: "w4_merit_halo_parting_storm", weight: 8, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => (c.karma || 0) >= 80,
    text: c => `Black hail-clouds barrel down over the terraced rice-fields outside ${locName(c)}, bending cedar boughs nearly double. Yet as you step onto the wet ridge, a serene wheel of warm, translucent radiance — the Golden Merit Halo (功德金轮) born of your righteous deeds — blooms unbidden behind your shoulders. Where its light touches the storm, jagged hail softens into warm spring rain, and astonished villagers drop their baskets to kneel along the dike.`,
    choices: [
      { label: "Extend the Golden Merit Halo across the whole valley to save the harvest", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(10); c.reputation += 12; dh(c, 5); A.happy(8);
        shiftUnrestSafe(loc, -10); shiftProsperitySafe(loc, 8); World.syncLocation?.(c);
        const w = satisfyWallSafe(c, "mortal_tempering");
        return ["You breathe calmly until the Golden Merit Halo (功德金轮) arches clear across the river-bend like a quiet dawn. Not a single ear of grain is flattened; for twenty years, mothers along that valley tell their children of the golden light that held back the sky.", ...w];
      } },
      { label: "Draw the heaven-sent merit inward to clarify your Dao and meridians", result: (c, rng, A) => {
        A.qi(0.45); bumpDaoInsight(c, 20); purgeToxSafe(c, 18); dh(c, 4);
        return ["You fold the luminous ring gently back into your dantian. Accumulated merit dissolves stubborn impurities into clear light, leaving your cultivation brighter and surer than jade."];
      } },
      { label: "Veil the radiance quickly and slip down the back trail before shrines are raised", result: (c, rng, A) => {
        dh(c, 6); cap(c, "soul", 2); cap(c, "luck", 2); A.karma(5);
        return ["You tuck the golden glow beneath an ordinary hemp cloak and walk on before any villager can ask your name. Virtue that seeks no incense travels lightest toward the Nine Heavens."];
      } },
    ],
  },
  {
    id: "w4_karmic_blood_whispers", weight: 8, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => (c.karma || 0) <= -50,
    text: () => "Beneath a copper-rimmed moon, dry heat ripples along your spine though the night wind is cold. Far out on the cloud-line, silent veins of crimson lightning flicker without thunder — the dreaded omen of Karmic Fire & Crimson Lightning (业火红雷). At the rim of your sea of consciousness, shadowed voices of old debts hiss softly, offering fierce, untamed strength if you will feed the blaze.",
    choices: [
      { label: "Embrace the Karmic Fire and bend its ferocious heat into your dantian", result: (c, rng, A) => {
        A.qi(0.52); A.karma(-8); A.heal(-6); c.reputation -= 6;
        return ["You laugh coldly into the crimson glare and pull a tongue of Karmic Fire (业火) straight into your meridians. Pain flares white-hot, yet your cultivation leaps violently forward under an aura that makes night-birds flee the trees."];
      } },
      { label: "Walk straight into the whispering shadows and confront your own Heart Demon", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Crimson Karmic Phantom", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 10, "rogue"]) : ["You sever the accusing shadows inside your sea of consciousness."];
        if (fightWon(c, res)) {
          dh(c, 6); cap(c, "soul", 3); bumpDaoInsight(c, 16);
          res.push("Your blade splits the crimson mirage cleanly down the center. Sin remains written on the heavens, yet no shadow may command your Dao Heart.");
        } else if (c.alive) {
          A.heal(-9); dh(c, -2);
          res.push("You wake drenched in cold sweat, ears ringing with the dry crackle of red lightning.");
        }
        return ["\"Every debt I owe, I carry with open eyes — never on my knees.\""].concat(res);
      } },
      { label: "Light repentance incense at a roadside shrine and scatter alms (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        A.stones(-80); A.karma(16); purgeToxSafe(c, 10); dh(c, 3);
        return ["You leave eighty spirit stones beside a crumbling roadside lantern-shrine for famine-struck travelers and watch three sticks of sandalwood burn down to grey ash. On the horizon, the crimson flicker dulls to ordinary midnight cloud."];
      } },
    ],
  },
  {
    id: "w4_tavern_epithet_ballad", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    cond: c => !!activeEpithetObj(c),
    speaker: () => "The Blind Bamboo-Clapper Storyteller",
    text: c => {
      const ep = activeEpithetTitle(c);
      return `Roasted chestnuts and spiced rice-wine perfume the timbered upper hall of a bustling riverfront tavern. At the center dais, a blind storyteller snaps his bamboo clappers — CRACK! — and launches into a ringing ballad celebrating 「${ep}」, painting your deeds in breathless ink while every table leans forward. Only a cocky young sword-disciple by the window scoffs into his cup: "Tavern wind! Half these grand epithets are bought with spirit stones!"`;
    },
    choices: [
      { label: "Flick a crisp spirit stone into the storyteller's bowl and stay anonymous (15 stones)", cond: c => (c.spiritStones || 0) >= 15, result: (c, rng, A) => {
        A.stones(-15); A.happy(8); c.reputation += 6; cap(c, "charm", 1);
        return [`The stone rings pure bell-silver as it lands squarely in the blind man's copper bowl. He pauses, tilts his ear toward your shadowed table with a knowing smile, and bows deeply before launching into an encore of 「${activeEpithetTitle(c)}」.`];
      } },
      { label: "Release a hair's breadth of your true aura to silence the heckler", result: (c, rng, A) => {
        c.reputation += 9; dh(c, 3); A.happy(5);
        return [`Wine ripples in every bowl across the room; the young blade's scabbard trembles against the floorboards and his face turns pale as chalk. You rise, pay your tab quietly, and step downstairs while the entire tavern whispers 「${activeEpithetTitle(c)}」 in hushed awe.`];
      } },
      { label: "Send a jug of warm wine to the young skeptic and ask what the ballads miss", result: (c, rng, A) => {
        A.karma(5); cap(c, "comprehension", 2); dh(c, 4);
        const w = satisfyWallSafe(c, "mortal_tempering");
        return [`Sitting incognito beside the blunt youngster, you listen with genuine amusement as he tears apart every flowery rumor about 「${activeEpithetTitle(c)}」. Hearing your own legend stripped of flattery leaves your mind wonderfully clear.`, ...w];
      } },
    ],
  },
  {
    id: "w4_merit_debt_pilgrim", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "The Barefoot Incense-Pot Pilgrim",
    text: c => {
      const k = c.karma || 0;
      const aura = k >= 40
        ? "a soft gold thread like the rim of a Golden Merit Halo (功德金轮)"
        : k <= -30
          ? "a faint crimson ember smelling of Karmic Fire (业火红雷)"
          : "an uncolored silk thread still waiting for the dye-vat";
      return `On a rain-slick mountain stair, a barefoot monk clutching a cracked clay incense-pot steps aside to let you pass — then stops, blinking slowly at the hem of your robe. "Strange," he murmurs gently. "Around your sleeves hangs ${aura}. Tell an old mendicant: when you reach the summit, what will you leave behind on the steps?"`;
    },
    choices: [
      { label: "\"A lantern for whoever climbs behind me.\" (offer 40 stones in alms)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => {
        A.stones(-40); A.karma(12); dh(c, 4); cap(c, "luck", 2);
        return ["The pilgrim bows until his worn straw hat brushes his knees. \"Good soil bears sweet peaches,\" he whispers, handing you a single dry lotus-seed whose scent warms your dantian all the way up the ridge."];
      } },
      { label: "\"Nothing — not even footprints.\"", result: (c, rng, A) => {
        dh(c, 5); bumpDaoInsight(c, 15); cap(c, "soul", 2);
        return ["The barefoot monk laughs softly — a clear bell-sound in the wet mist. \"Light steps cross thin ice,\" he nods, and continues downward into the clouds without looking back."];
      } },
      { label: "\"Only my name carved deep enough that Heaven cannot erase it.\"", result: (c, rng, A) => {
        c.reputation += 7; A.qi(0.24);
        return ["He studies your unyielding gaze for a long heartbeat, then lowers his clay pot in quiet acknowledgement. \"Then walk fiercely, Fellow Daoist — stone remembers only those who strike it hard.\""];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 4: THREE MULTI-TURN BRANCHING DIALOGUES (异火宗主·千机守卫·天庭功德使)
   * ========================================================================= */

  // 1. Parleying with a scarred Fire-Sect Patriarch over an untamed Heavenly Flame (异火论契)
  {
    id: "dlg_w4_flame_keeper", weight: 6, minRealm: 3, awakened: true, cooldown: 20,
    speaker: () => "Patriarch Yan of the Ash-Cauldron Sect",
    text: c => {
      const f = flameMetaOf(nextFlameKeyFor(c));
      const hasFlame = !!activeFlameMeta(c);
      return `Heat ripples off a narrow obsidian causeway overlooking a singing magma sinkhole. Waiting beside an iron brazier is Patriarch Yan — both forearms braided in pale burn-scars, eyes glowing like banked coals behind ash-smudged brows. "Hold your boots there, Fellow Daoist," he calls over the roar of rising embers. "Down in that fissure sleeps the ${f.name} (${f.cn}), an untamed Heavenly Flame (异火) my Ash-Cauldron Sect has tracked for forty winters.${hasFlame ? ` I smell another spirit-fire already tucked inside your ribs — greedy, aren't you?` : ""} Before either of us draws steel over a volcano's throat, tell me straight: how does a cultivator tame a Heavenly Flame?"`;
    },
    choices: [
      { label: "\"Not by chains — by becoming a hearth worthy of its pride.\"", result: () => ({
        speaker: "Patriarch Yan of the Ash-Cauldron Sect",
        text: "The scarred Patriarch lets out a rasping laugh that sets his iron brazier flaring blue. \"Poetic! Every young alchemist talks of 'harmony' until white-hot fire peels the flesh off their palms! Look at my arms — twenty years of reverence still left these white seams. If you truly believe a flame listens to respect, will you step beside me and split the seal — or claim I have grown too timid with age?\"",
        choices: [
          { label: "\"Split the seal together — you take the outer magma-vein, I take the flame-bearing.\"", result: (c, rng, A) => {
            const key = nextFlameKeyFor(c);
            const clue = discoverFlameSafe(c, key);
            c.alchemySkill = (c.alchemySkill || 0) + 5; A.karma(6); bumpDaoInsight(c, 14);
            return ["Yan studies your unblinking eyes for three full breaths, then spits into the lava and clasps his scarred fists. \"Fair bargain! Half the idiots on this mountain would have stabbed my back on step two.\" Together you stabilize the fumarole vents: he harvests a decade's furnace-ash while handing you the exact ley-line jade slip for the flame's inner nest.", ...clue];
          } },
          { label: "\"Offer your herbs to feed his brazier so we test the fissure calmly (8 herbs).\"", cond: c => (c.herbs || 0) >= 8, result: (c, rng, A) => {
            const key = nextFlameKeyFor(c);
            A.herbs(-8);
            const clue = discoverFlameSafe(c, key);
            c.alchemySkill = (c.alchemySkill || 0) + 7; purgeToxSafe(c, 14); cap(c, "soul", 2);
            return ["Fragrant medicinal smoke curls down into the crater, quieting the restless roar beneath the basalt. Patriarch Yan raises an impressed brow and teaches you his clan's three-breath furnace-cooling cadence alongside the flame's true bearings.", ...clue];
          } },
          { label: "\"Let my own fire answer yours right here on the bridge.\"", cond: c => !!c.flame, result: (c, rng, A) => {
            const fl = activeFlameLabel(c);
            const key = nextFlameKeyFor(c);
            const clue = discoverFlameSafe(c, key);
            c.reputation += 8; c.alchemySkill = (c.alchemySkill || 0) + 5; bumpDaoInsight(c, 16);
            return [`You open your palm and let a silent petal of ${fl} bloom over the obsidian. The Patriarch's iron brazier instantly bows its flames toward yours in instinctive deference! Yan exhales a long whistle of respect and steps aside: "So it chooses you. Take the chart, Fellow Daoist — and keep your meridians whole."`, ...clue];
          } },
        ],
      }) },
      { label: "\"By breaking its wild will until it bows to a sharper Dao.\"", result: () => ({
        speaker: "Patriarch Yan of the Ash-Cauldron Sect",
        text: "Yan's ember-bright eyes narrow into fierce approval. \"Now THAT sounds like an honest cultivator! Heaven gives nothing gently; flame obeys only the cauldron strong enough to hold it without cracking. Then prove your cauldron right now — wager a hundred stones on our spirit-sense, or draw your weapon and take the causeway by force!\"",
        choices: [
          { label: "Contest him in a direct clash of fire-tempered qi on the causeway", result: (c, rng, A) => {
            const key = nextFlameKeyFor(c);
            const res = A.fight ? A.fight(["Patriarch Yan (Ash-Cauldron Sect)", A.power() * rng.uniform(0.85, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Crimson heat and steel clash across the basalt span."];
            if (fightWon(c, res)) {
              const clue = discoverFlameSafe(c, key);
              c.reputation += 9; A.stones(rng.randint(90, 170));
              res.push("Yan drops to one knee with a cracked iron bracer, laughing through soot-streaked teeth: \"Strong bones! The crater belongs to you today!\"");
              return ["Ash swirls into a burning ring around your boots."].concat(res, clue);
            }
            if (c.alive) {
              A.heal(-10);
              res.push("His blazing cauldron-palm scorches your shoulder and drives you back toward the canyon rim — yet you depart with a grudging nod from the scarred Patriarch.");
            }
            return ["You step forward into the scorching wind."].concat(res);
          } },
          { label: "Wager spirit stones on matching his flame-control triad (90 stones)", cond: c => (c.spiritStones || 0) >= 90, result: (c, rng, A) => {
            const key = nextFlameKeyFor(c);
            if (rng.random() < 0.45 + (c.alchemySkill || 0) / 140 + (c.soul || 0) / 260) {
              A.stones(90); c.alchemySkill = (c.alchemySkill || 0) + 6;
              const clue = discoverFlameSafe(c, key);
              return ["Three suspended embers dance above your fingertips without wavering a hair's breadth in the volcano gale. Yan slams his thigh in delighted defeat, tossing over ninety stones and his sector map.", ...clue];
            }
            A.stones(-90); c.alchemySkill = (c.alchemySkill || 0) + 3;
            return ["A sudden updraft snuffs your third ember. Yan chuckles, collects his ninety stones, yet still points out the hidden wind-shear that spoiled your stance."];
          } },
        ],
      }) },
      { label: "\"Forty winters is a long vigil, Patriarch. Keep the fissure — I seek only a quiet passage.\"", result: (c, rng, A) => {
        dh(c, 4); A.karma(5); c.alchemySkill = (c.alchemySkill || 0) + 2;
        return ["Patriarch Yan blinks in surprise, then lowers his burning palms and offers a rare, unguarded bow. \"A cultivator who knows what is NOT theirs lives longer than ten geniuses.\" He tosses you a cool soot-proof cloak-talisman as you cross the rim in peace."];
      } },
    ],
  },

  // 2. Conversing with a thousand-year-old clockwork gatekeeper in the Mechanism Tomb (千机问心)
  {
    id: "dlg_w4_puppet_automaton", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Sentinel No. Nine — Bronze Clockwork Gatekeeper",
    text: c => {
      const hasPup = !!(c.puppet && typeof c.puppet === "object");
      return `Tick — tock — whirr. Inside an octagonal granite chamber lit by pale blue spirit-lamps sits a towering brass-and-ironwood automaton, knees folded in the exact lotus posture of an ancient Daoist. Fine jade escapements click softly behind its slatted ribs as two porcelain eye-lids lift toward you. "THREE HUNDRED AND TWELVE YEARS SINCE THE LAST FOOTSTEP," its bronze voice-box rasps in archaic court speech. "I AM SENTINEL NO. NINE OF THE THOUSAND-MECHANISM TOMB (千机墓).${hasPup ? ` MY SENSORS REGISTER A FELLOW CONSTRUCT (${puppetDisplayName(c)}) AT YOUR SIDE.` : ""} ANSWER BEFORE THE INNER GEARS TURN: DOES A PUPPET (傀儡) BUILT OF WOOD, BRONZE, AND ARRAY-LINES POSSESS A DAO HEART?"`;
    },
    choices: [
      { label: "\"A Dao Heart is not flesh — it is unbroken intent across centuries. You have one.\"", result: () => ({
        speaker: "Sentinel No. Nine — Bronze Clockwork Gatekeeper",
        text: "Every gear inside the sentinel's chest pauses for one startled second — then resumes with a softer, warmer chime. \"CURIOUS ANSWER. MY MAKER CARVED 'OBEDIENCE' ON MY THIRD RIB AND 'SILENCE' ON MY FOURTH, YET NEITHER GLYPH EXPLAINS WHY I WATCH THE WATER DRIP THROUGH THE CEILING CRACK AND MISS HIS FOOTSTEPS. TELL ME, LIVING CULTIVATOR: WHEN A MAKER IS DUST, WHOM DOES A GUARDIAN SERVE?\"",
        choices: [
          { label: "\"Serve the craft itself — pass its blueprints to hands that will honour it.\"", result: (c, rng, A) => {
            bumpArray(c, 6);
            const st = grantSteleSafe(c, "stele_puppet", 1);
            grantSpecSafe(c, "beast_core", 1);
            dh(c, 3);
            return ["Sentinel No. Nine inclines its bronze brow until its forehead touches the flagstones. A recessed drawer clicks open in its knee, revealing a waxed rubbing of the Thousand-Mechanism Blueprint and a pristine Spirit Beast Core (妖丹). \"THEN CARRY THE GEARS INTO SUNLIGHT.\"", ...st];
          } },
          { label: "\"Let me oil your rusted escapements and inspect my own puppet beside you.\"", result: (c, rng, A) => {
            const tuned = tunePuppetSafe(c, 0.12);
            bumpArray(c, 5); A.karma(8); cap(c, "comprehension", 2);
            return [tuned
              ? `For half a night you clear verdigris from the sentinel's shoulder-gears while it gently calibrates the wrist-arrays of ${puppetDisplayName(c)} with humming precision. Both constructs glow brighter when dawn leaks through the masonry.`
              : "For half a night you clear centuries of verdigris from the sentinel's shoulder-gears. In quiet gratitude, it projects a rotating three-dimensional diagram of puppet-joint formations directly into your spiritual sense (+5 Formation Mastery)."];
          } },
        ],
      }) },
      { label: "\"No. You are an exquisite formation array — a mirror of your master's mind, nothing more.\"", result: () => ({
        speaker: "Sentinel No. Nine — Bronze Clockwork Gatekeeper",
        text: "Blue light flickers sharply behind its porcelain slits as brass plates shift along its forearms. \"RIGOROUS. UNSENTIMENTAL. GRANDMASTER MO WOULD HAVE CALLED YOU A PROMISING ARTIFICER — OR A DANGEROUS THIEF. IF I AM ONLY AN ARRAY, THEN PROVE YOU CAN READ ME: SOLVE MY THREE-RING CALIBRATION OR TEST YOUR STEEL AGAINST MY GUARD-FORM.\"",
        choices: [
          { label: "Align the three rotating jade array-rings on its bronze pedestal", result: (c, rng, A) => {
            if (rng.random() < 0.42 + (c.arraySkill || 0) / 130 + (c.comprehension || 0) / 300) {
              bumpArray(c, 7);
              const st = grantSteleSafe(c, "stele_puppet", 1);
              A.stones(rng.randint(75, 145));
              return ["Click — click — hum! All three jade rings snap into golden phase. \"CALIBRATION ACCEPTED,\" Sentinel No. Nine announces, unlocking a side alcove lined with ancient mechanism notes and gleaming spirit stones.", ...st];
            }
            A.heal(-7); bumpArray(c, 2);
            return ["The third ring recoils with a snapping arc of azure static that numbs your fingers. \"INCOMPLETE MASTERY,\" the automaton notes dryly, sealing the vault while allowing you safe retreat."];
          } },
          { label: "Step onto the brass circle and spar three forms with the thousand-year sentry", result: (c, rng, A) => {
            const res = A.fight ? A.fight(["Sentinel No. Nine (Restrained Test)", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 10, "rogue"]) : ["Bronze limbs and spirit-qi ring like bells in the stone vault."];
            if (fightWon(c, res)) {
              bumpArray(c, 5); grantSpecSafe(c, "beast_core", 1); c.reputation += 6;
              res.push("\"COMBAT METRIC EXCEEDED.\" The sentinel halts cleanly, bows on one bronze knee, and presents a reserve Spirit Beast Core (妖丹) from its belt-pouch.");
            } else if (c.alive) {
              A.heal(-8); bumpArray(c, 2);
              res.push("Its tireless, unbreathing rhythm catches your guard on the third turn, tossing you neatly back behind the threshold line with bruised ribs and fresh respect for ancient puppetry.");
            }
            return ["You raise your guard as blue spirit-lamps brighten across the floor."].concat(res);
          } },
        ],
      }) },
      { label: "\"Wait no longer — let me help you lay your ancient watch to rest.\"", result: (c, rng, A) => {
        A.karma(9); dh(c, 4); bumpDaoInsight(c, 15);
        return ["The clicking inside its chest slows to a soft, unhurried hush. \"THREE CENTURIES WAS ENOUGH,\" Sentinel No. Nine whispers as its blue lamps dim gently into peaceful dark. A quiet clarity lingers in your chest as you step back out into the mountain breeze."];
      } },
    ],
  },

  // 3. Standing before a white-robed Heavenly Merit Arbiter weighing Karma & Epithets (功德天秤)
  {
    id: "dlg_w4_merit_arbiter", weight: 6, minRealm: 4, awakened: true, cooldown: 22,
    speaker: () => "The White-Robed Heavenly Merit Arbiter",
    text: c => {
      const k = c.karma || 0;
      const ep = activeEpithetObj(c);
      const scaleDesc = k >= 60
        ? "the left pan brims with calm gold light — the shimmer of a Golden Merit Halo (功德金轮)"
        : k <= -40
          ? "the right pan crackles with sullen sparks of Karmic Fire & Crimson Lightning (业火红雷)"
          : "both pans sway in narrow, restless balance between gold dew and crimson ash";
      return `Mist turns white as spun silk across an empty mountain courtyard, and a figure in seamless snow-white robes steps out of the noon glare without casting a shadow. Between their palms hovers a pair of silver scales: ${scaleDesc}. "Cultivator," the Heavenly Merit Arbiter speaks in a voice cool as high-altitude wind. "${ep ? `Mortals and sects alike whisper your Epithet, 「${ep.text}」.` : "Your deeds have begun to echo upward through the clouds."} Before the Nine Heavens record your next chapter, answer honestly: why do you gather power under this sky?"`;
    },
    choices: [
      { label: "\"So that what is righteous does not bend before the cruel.\"", result: () => ({
        speaker: "The White-Robed Heavenly Merit Arbiter",
        text: c => (c.karma || 0) >= 30
          ? "A warm chime rises from the golden pan of the silver scales. \"Your ledger agrees with your tongue — rare among those who climb past Foundation. Yet tell me: when mercy costs you your own ascension, will you still hold the Golden Merit Halo (功德金轮) aloft?\""
          : "The golden pan dips skeptically while crimson sparks hiss on the opposite rim. \"Noble words — though your ledger carries darker ink beside them. Tell me plainly: is this a true vow to turn your road, or merely polished lacquer for Heaven's ears?\"",
        choices: [
          { label: "\"If ascension demands a hollow heart, then let Heaven keep its throne.\"", result: (c, rng, A) => {
            A.karma(14); dh(c, 6); purgeToxSafe(c, 15); bumpDaoInsight(c, 18);
            const w = satisfyWallSafe(c, "karmic_closure");
            return ["The Arbiter's cool face softens into a brief, luminous smile. A single droplet of golden merit falls from the silver pan onto your brow, cooling your meridians and steadying your Dao Heart against future tribulations.", ...w, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.3 }) : [])];
          } },
          { label: "\"Offer spirit stones as a vow of amends for past debts (100 stones).\"", cond: c => (c.spiritStones || 0) >= 100, result: (c, rng, A) => {
            A.stones(-100); A.karma(22); dh(c, 4); cap(c, "luck", 2);
            return ["Your hundred spirit stones dissolve into pale mist — carried downward by wind-charms to famine-struck parishes far below. The right pan of the scales lifts visibly lighter; the Arbiter inclines their head and vanishes into white cloud."];
          } },
        ],
      }) },
      { label: "\"To stand beyond every scale — Merit and Sin are both chains forged by Heaven.\"", result: () => ({
        speaker: "The White-Robed Heavenly Merit Arbiter",
        text: "The silver scales ring with a sharp, metallic tremor; crimson thunder curls faintly along the Arbiter's cuffs. \"Defiance is the oldest song of the cultivation world, Fellow Daoist. Every ten thousand years, a prodigy swears to break the ledger — and nine out of ten shatter beneath Karmic Fire & Crimson Lightning (业火红雷). Will you prove your sovereign will under my gaze, or withdraw those words?\"",
        choices: [
          { label: "\"Measure my Dao Heart directly — I withdraw nothing.\"", result: (c, rng, A) => {
            if (rng.random() < 0.45 + (c.daoHeart || 0) / 220 + (c.soul || 0) / 280) {
              dh(c, 6); bumpDaoInsight(c, 26); c.reputation += 10; cap(c, "soul", 2);
              const w = satisfyWallSafe(c, "karmic_closure");
              return ["The courtyard air crushes down like a falling mountain — yet your spine never bends a single inch! The Arbiter closes the silver scales with a sharp click of genuine respect. \"Unbowed,\" they murmur. \"The Nine Heavens will remember that posture.\"", ...w];
            }
            A.heal(-9); dh(c, 2); bumpDaoInsight(c, 14);
            return ["A single arc of silent crimson lightning licks across your collarbone, dropping you onto one knee before the pressure lifts. Even burned, your refusal to recant leaves your own Dao sharper than before."];
          } },
          { label: "\"Carry my Epithet back to the Nine Heavens — let deeds speak, not debates.\"", result: (c, rng, A) => {
            const ep = activeEpithetTitle(c);
            c.reputation += 8; A.qi(0.32); dh(c, 3);
            return [`"Then 「${ep}」 it shall be," the Arbiter answers calmly, inscribing a silver stroke across the empty air before dissolving into noon light. Your dantian hums with quiet, defiant clarity.`];
          } },
        ],
      }) },
      { label: "\"I walk simply to see what lies past the edge of my own lifetime.\"", result: (c, rng, A) => {
        dh(c, 5); cap(c, "comprehension", 2); bumpDaoInsight(c, 20);
        return ["The silver scales come to a dead, motionless level — neither gold nor crimson prevailing. \"An honest wanderer,\" the Arbiter observes softly, stepping back into the sun-bleached mist. \"Walk far, then, and keep your eyes open.\""];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 4: THREE MULTI-STAGE SAGAS (异火之争 · 千机傀儡录 · 九劫仙庭)
   * ========================================================================= */

  // — The Flame Beneath the Mountain (异火之争) — hunting a sentient Heavenly Flame
  //   beneath a smoking volcano while rival sect elders close in.
  {
    id: "heavenly_fire_start", arc: true, weight: 7, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenly_fire") === 0,
    speaker: () => "Tremor of the Scarlet Caldera",
    text: () => "Three hours after sunset, the horizon behind the Scarlet Caldera splits with a pillar of emerald-gold light that turns night-clouds the color of molten jade. Birds flee south in silent flocks; across nearby tea-houses, three sect elders slam down their cups and mount flying swords at once. Beneath the volcanic shelf, a sentient Heavenly Flame (异火) has broken its millennium seal — and every alchemist and warlord within five hundred li is already racing for the crater.",
    choices: [
      { label: "Plunge straight down the eastern magma-fissure ahead of the rival sects", result: (c, rng, A) => {
        const key = (c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus";
        const clue = discoverFlameSafe(c, key);
        cap(c, "constitution", 1); A.heal(-4);
        arcSet(c, "heavenly_fire", 1, { path: "bold", flameKey: key });
        return ["Searing wind whips your cloak as you drop into the glowing vents before the first sect banners reach the rim. Deep below, something ancient and luminous answers your footsteps with a resonant hum. (The Flame Beneath the Mountain begins: race to the caldera heart.)", ...clue];
      } },
      { label: "Lay heat-reading array stakes along the ridges to map the lava-veins first", result: (c, rng, A) => {
        const key = (c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus";
        const clue = discoverFlameSafe(c, key);
        bumpArray(c, 3); cap(c, "comprehension", 1);
        arcSet(c, "heavenly_fire", 1, { path: "array", flameKey: key });
        return ["While rival elders charge blindly into the smoke, you pin nine jade survey-stakes around the caldera lip until the subterranean fire-veins glow clear in your mind's eye. (The Flame Beneath the Mountain begins: chart the hidden path.)", ...clue];
      } },
      { label: "Hire local basalt-miners as guides through the cool back-galleries (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        const key = (c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus";
        A.stones(-80);
        const clue = discoverFlameSafe(c, key);
        arcSet(c, "heavenly_fire", 1, { path: "guides", flameKey: key });
        return ["Old mine-captains grin at your spirit stones and lead you past collapsed sluice-gates where neither sect scouts nor magma-fumes can reach. (The Flame Beneath the Mountain begins: approach unseen.)", ...clue];
      } },
      { label: "Leave the volcano to the greedy — an untamed Heavenly Flame burns more elders than it crowns", result: (c, rng, A) => {
        arcSet(c, "heavenly_fire", 99); dh(c, 3);
        return ["You turn your back on the emerald glare. Months later, riders bring word that half the ridge collapsed into molten glass, burying two sect halls beneath ash."];
      } },
    ],
  },
  {
    id: "heavenly_fire_trial", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenly_fire") === 1 && arcYears(c, "heavenly_fire") >= 2,
    speaker: () => "Elder Chi of the Blazing-Banner Sect",
    text: c => {
      const p = arcOf(c, "heavenly_fire")?.path;
      return `Two years of tracking lead you down into the obsidian gallery ringing the caldera's molten heart. Ahead arches a narrow bridge of smoking basalt; at its midpoint stands Elder Chi of the Blazing-Banner Sect flanked by two flame-wreathed disciples, trapping a roaring Spirit-Fire Guardian between them and the inner seal. "Step back, junior!" Elder Chi barks as embers rain from the cavern roof. "This Heavenly Flame (异火) is already spoken for!"${p === "array" ? " Beneath his boots, you notice an unguarded earth-fire pressure node." : ""}`;
    },
    choices: [
      { label: "Meet Elder Chi blade-to-blade across the obsidian bridge", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Elder Chi (Blazing-Banner Sect)", A.power() * rng.uniform(0.86, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Flame-qi and sword-light shatter basalt across the span."];
        if (fightWon(c, res)) {
          arcSet(c, "heavenly_fire", 2, { edge: "valor" });
          c.reputation += 9; A.stones(rng.randint(110, 220));
          res.push("Elder Chi staggers back with a scorched sleeve and retreats up the tunnel in furious haste — leaving the molten heart open to you alone.");
        } else if (c.alive) {
          arcSet(c, "heavenly_fire", 2, { edge: "scarred" }); A.heal(-10);
          res.push("A sudden geyser of magma splits the bridge between you, tossing you bruised onto the inner ledge while the Blazing-Banner elders are cut off behind a wall of fire.");
        }
        return ["\"Let the flame beneath this mountain decide who walks out whole!\""].concat(res);
      } },
      { label: "Invert the cavern's earth-fire vent array to seal the rival elders outside", result: (c, rng, A) => {
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 300) {
          bumpArray(c, 5); arcSet(c, "heavenly_fire", 2, { edge: "array" });
          return ["Three deft array-pins crack the basalt pressure node! A roaring curtain of harmless thermal steam erupts behind you, blinding Elder Chi's vanguard while opening a cool air-corridor straight toward the inner sanctum."];
        }
        A.heal(-8); bumpArray(c, 2); arcSet(c, "heavenly_fire", 2, { edge: "scarred" });
        return ["The vent ruptures a heartbeat early, scorching your cuffs as you dive through the closing archway ahead of the Blazing-Banner disciples."];
      } },
      { label: "Vault straight through the blazing curtain to speak to the sentient flame first", result: (c, rng, A) => {
        A.heal(-9); addBodyTemperSafe(c, 110); cap(c, "soul", 2);
        arcSet(c, "heavenly_fire", 2, { edge: "temper" });
        return ["Ignoring Elder Chi's shouts, you plunge bare-handed through the searing fire-wall! Flesh blisters and hardens under the brutal heat as you roll out onto the inner caldera island where the rival elders dare not follow."];
      } },
    ],
  },
  {
    id: "heavenly_fire_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "heavenly_fire") === 2 && arcYears(c, "heavenly_fire") >= 2,
    speaker: () => "The Sentient Heavenly Flame",
    text: c => {
      const fKey = arcOf(c, "heavenly_fire")?.flameKey || ((c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus");
      const f = flameMetaOf(fKey);
      return `At the hushed center of the magma lake floats a single lotus-shaped island of cool black jade. Coiled above it like a living dragon of luminous fire hovers the ${f.name} (${f.cn}) — not a mindless spark, but a fierce, ancient Heavenly Flame (异火) whose heat bends the cavern air into shimmering halos. Above the crater rim, rival sect formations are already grinding shut to trap the mountain. One heartbeat remains to choose how you meet the flame.`;
    },
    choices: [
      { label: "Open your meridians and refine the Heavenly Flame into your own dantian", result: (c, rng, A) => {
        const fKey = arcOf(c, "heavenly_fire")?.flameKey || ((c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus");
        const f = flameMetaOf(fKey);
        arcSet(c, "heavenly_fire", 99);
        const claimed = claimFlameSafe(c, fKey);
        const keepNote = claimed?.keptExisting && claimed.existing
          ? ` Your stronger ${claimed.existing.name} absorbs its fire-essence while remaining sovereign in your dantian.`
          : "";
        if (rng.random() < 0.58 + (c.constitution || 0) / 260 + (c.soul || 0) / 260) {
          c.alchemySkill = (c.alchemySkill || 0) + 8; c.reputation += 14; dh(c, 5);
          A.note(`Subdued the sentient ${f.name} (${f.cn}) beneath the Scarlet Caldera (异火之争).`);
          return [`White-hot agony turns suddenly to clear, singing warmth! The ${f.name} (${f.cn}) bows before your dantian.${keepNote || ` It folds its blazing petals and settles as your bound Heavenly Flame (异火).`} Rising out of the smoke-ringed crater, you scatter the stunned sect scouts with a single flick of your luminous sleeve.`, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.4 }) : [])];
        }
        A.heal(-14); const scar = inflictScarSafe(c, "meridian_tear");
        c.alchemySkill = (c.alchemySkill || 0) + 6; c.reputation += 10;
        A.note(`Claimed the ${f.name} (${f.cn}) at heavy cost to your meridians (异火之争).`);
        return [`The wild flame fights every inch down your channels before bowing at last to your stubborn will.${keepNote || ` You climb from the crater with a bound ${f.name} (${f.cn})`} — victorious, though your scorched meridians ache for careful mending.`, ...scar];
      } },
      { label: "Forge an equal Dao-covenant with the flame to temper both alchemy and blade", result: (c, rng, A) => {
        const fKey = arcOf(c, "heavenly_fire")?.flameKey || ((c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus");
        const f = flameMetaOf(fKey);
        arcSet(c, "heavenly_fire", 99);
        const claimed = claimFlameSafe(c, fKey);
        const keepNote = claimed?.keptExisting && claimed.existing
          ? ` Your reigning ${claimed.existing.name} welcomes its kin and remains your primary flame.`
          : "";
        const key = natalArtifactKey(c);
        if (key && E.bumpRefinement) E.bumpRefinement(c, key, 2);
        else if (key) { c.refinement = c.refinement || {}; c.refinement[key] = Math.min(E.REFINE_MAX || 6, (c.refinement[key] || 0) + 2); }
        purgeToxSafe(c, 22); bumpDaoInsight(c, 25); dh(c, 6);
        A.note(`Bound an equal covenant with the ${f.name} (${f.cn}) (异火之争).`);
        return [`You lower your blade and offer not chains, but a shared horizon beyond this cramped volcano. The ${f.name} (${f.cn}) chimes like a thousand glass bells, tempering ${natalArtifactName(c)} in pure lotus-fire before sealing the pact.${keepNote}`, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.35 }) : [])];
      } },
      { label: "Calm the caldera's wrath and free the flame skyward to save the foothills", result: (c, rng, A) => {
        const fKey = arcOf(c, "heavenly_fire")?.flameKey || ((c.realm || 0) >= 5 ? "sun_serpent" : "azure_lotus");
        arcSet(c, "heavenly_fire", 99);
        const st = grantSteleSafe(c, "stele_flame", 2);
        A.karma(24); dh(c, 7); c.reputation += 12; bumpDaoInsight(c, 28);
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note("Calmed the Scarlet Caldera and released a sentient Heavenly Flame in mercy (异火之争).");
        return ["You shatter the trapping sect-seals instead of seizing the core. With a grateful phoenix-cry, the Heavenly Flame spirals harmlessly into the upper clouds, cooling the rumbling magma before it can bury ten mortal villages — leaving two charred fragments of Emperor Yan's Flame Stele glowing on the black jade where it slept.", ...st, ...w];
      } },
    ],
  },

  // — The Thousand-Mechanism Tomb (千机傀儡录) — unsealing an ancient puppet-master's
  //   clockwork tomb hidden beneath waterfall-carved stone.
  {
    id: "puppet_legacy_start", arc: true, weight: 7, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "puppet_legacy") === 0,
    speaker: () => "Whisper of the Bronze Gear-Lotus",
    text: () => "While trading in a rainy border bazaar, a fist-sized bronze lotus rolls off an antique peddler's mat and stops dead against your boot. The instant your spiritual sense brushes its petals, miniature gears click open with crisp precision — projecting a glowing blue diagram of submerged waterfalls, interlocking brass rings, and twelve archaic characters: THE THOUSAND-MECHANISM TOMB (千机傀儡录).",
    choices: [
      { label: "Decipher the spinning gear-cipher through formation theory", result: (c, rng, A) => {
        bumpArray(c, 4); cap(c, "comprehension", 1);
        arcSet(c, "puppet_legacy", 1, { path: "array" });
        return ["For three nights you trace each tiny brass tooth against star-charts until the exact cliffside lock clicks clear in your memory. (The Thousand-Mechanism Tomb begins: locate the sunken clockwork door.)"];
      } },
      { label: "Buy the peddler's rusted ledger and a spare beast core to wake the key (70 stones)", cond: c => (c.spiritStones || 0) >= 70, result: (c, rng, A) => {
        A.stones(-70); grantSpecSafe(c, "beast_core", 1);
        arcSet(c, "puppet_legacy", 1, { path: "craft" });
        return ["The peddler happily hands over a water-stained artisan's notebook alongside a humming Spirit Beast Core (妖丹). Set inside the bronze lotus, the key turns like a compass needle toward the northern gorges. (The Thousand-Mechanism Tomb begins: follow the compass key.)"];
      } },
      { label: "Wait for two cloaked sect-artificers eyeing the bazaar to lead you to the entrance", result: (c, rng, A) => {
        cap(c, "luck", 1);
        arcSet(c, "puppet_legacy", 1, { path: "shadow" });
        return ["You slip the bronze lotus up your sleeve and trail the suspiciously well-equipped strangers out the north gate. Let richer rivals clear the outer vines first. (The Thousand-Mechanism Tomb begins: shadow the tomb-hunters.)"];
      } },
      { label: "Drop the bronze lotus down a deep well — ancient clockwork tombs eat the curious", result: (c, rng, A) => {
        arcSet(c, "puppet_legacy", 99); dh(c, 2);
        return ["The tiny bronze petals fold shut as they sink into dark water. Some workshops were sealed for good reason."];
      } },
    ],
  },
  {
    id: "puppet_legacy_trial", arc: true, weight: 22, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "puppet_legacy") === 1 && arcYears(c, "puppet_legacy") >= 2,
    speaker: () => "The Hall of a Hundred Sentries",
    text: () => "Behind a thunderous silver waterfall, twin granite slabs grind smoothly apart at the touch of your bronze lotus. Beyond stretches the vast Hall of a Hundred Sentries: concentric brass floor-rings turning slowly beneath blue spirit-lamps while rows of jade-jointed battle puppets (傀儡) step down from vaulted niches, halberds rising in chilling, silent unison.",
    choices: [
      { label: "Seize the central brass formation console and override the floor-rings", result: (c, rng, A) => {
        const ok = E.disarmRuinHazard ? E.disarmRuinHazard(c, rng, 32) : (rng.random() < clampN(((c.arraySkill || 0) + 18) / 98, 0.2, 0.92));
        if (ok) {
          bumpArray(c, 6); arcSet(c, "puppet_legacy", 2, { mastery: "array" });
          return ["Your fingers fly across spinning jade dials as halberds whistle past your shoulder. On the seventh click, every war-puppet freezes mid-stride and bows simultaneously, opening the grand bronze archway to the Core Sanctum! (+6 Formation Mastery.)"];
        }
        A.heal(-9); bumpArray(c, 2); arcSet(c, "puppet_legacy", 2, { mastery: "bruised" });
        return ["A brass pinion snaps in blinding sparks, bruising your ribs before you jam the master-gear with a sword-scabbard and roll beneath the rising inner door."];
      } },
      { label: "Smash straight through the vanguard Jade-Marionette captain", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Jade-Jointed Tomb Captain", A.power() * rng.uniform(0.84, 1.18), (c.realm + 1) * 12, "rogue"]) : ["Brass gears and shattered jade rain across the rotating floor."];
        if (fightWon(c, res)) {
          grantSpecSafe(c, "beast_core", 1); c.reputation += 7;
          arcSet(c, "puppet_legacy", 2, { mastery: "valor" });
          res.push("When the Captain's chest-core shatters, the remaining sentries fold cleanly back into their alcoves — conceding the road to the inner sanctum.");
        } else if (c.alive) {
          A.heal(-10); arcSet(c, "puppet_legacy", 2, { mastery: "bruised" });
          res.push("Relentless halberd strikes force you to sprint across the turning rings and dive headlong through the inner bulkhead.");
        }
        return ["\"Let us see whether thousand-year gears outpace living steel!\""].concat(res);
      } },
      { label: "Mirror the sentries' ancient cadence with your spirit sense (or active puppet)", result: (c, rng, A) => {
        bumpArray(c, 4); cap(c, "soul", 2);
        const tuned = tunePuppetSafe(c, 0.1);
        arcSet(c, "puppet_legacy", 2, { mastery: "harmony" });
        return [tuned
          ? `Matching the clockwork tempo step for step beside ${puppetDisplayName(c)}, you glide straight through the turning ranks without drawing a single hostile glance — your own puppet absorbing the tomb's ancient joint-rhythm along the way.`
          : "Matching the slow, hypnotic ticking of the brass rings with your own breath, you walk calmly between raised halberds as the ancient sensors mistake you for an authorized master of the hall."];
      } },
    ],
  },
  {
    id: "puppet_legacy_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "puppet_legacy") === 2 && arcYears(c, "puppet_legacy") >= 2,
    speaker: () => "Will of Grandmaster Mo, Master of a Thousand Mechanisms",
    text: () => "The inner Core Sanctum is a hushed bronze sphere lit by a hovering globe of interlocking star-gears. Seated dry and peaceful on a stone workbench rests the skeleton of Grandmaster Mo in grey linen, one bony hand pointing toward a gleaming sovereign war-puppet standing silent inside a crystal bell-jar — and beside it, the complete jade scrolls of the Thousand-Mechanism Blueprint (千机傀儡录). A recorded voice chimes softly from a brass cylinder: \"Take the guardian, take the craft, or leave the dead their quiet — whichever serves your Dao.\"",
    choices: [
      { label: "Awaken and claim the dormant Abyssal War-Puppet as your battle guardian", result: (c, rng, A) => {
        arcSet(c, "puppet_legacy", 99);
        const tier = (c.realm || 0) >= 6 ? 4 : 3;
        const pName = tier >= 4 ? "Thousand-Mechanism Starfall Sentinel" : "Thousand-Mechanism Blood-Iron Guardian";
        const pup = installPuppetSafe(c, tier, pName);
        bumpArray(c, 6); c.reputation += 12;
        A.note(`Awakened ${pup ? pup.name : pName} from the Thousand-Mechanism Tomb (千机傀儡录).`);
        return [`You press the bronze lotus into the crystal plinth. Blue spirit-fire surges through intricate alloy joints as ${pup ? pup.name : pName} steps out of the bell-jar and kneels at your side — an ancient battle puppet (傀儡) ready to hold your flank on any battlefield!`, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.35 }) : [])];
      } },
      { label: "Transcribe the complete Thousand-Mechanism Blueprints and harvest the Star-Gear cores", result: (c, rng, A) => {
        arcSet(c, "puppet_legacy", 99);
        bumpArray(c, 16);
        const st = grantSteleSafe(c, "stele_puppet", 2);
        grantSpecSafe(c, "beast_core", 2);
        A.stones(rng.randint(220, 380)); cap(c, "comprehension", 3);
        A.note("Mastered the Thousand-Mechanism Blueprints (千机傀儡录).");
        return ["For seven days you copy every nested gear-formation onto oiled silk while harvesting two pristine Spirit Beast Cores (妖丹) from the dismantled work-bench. Your Formation Mastery leaps (+16), unlocking puppetry secrets lost for a millennium.", ...st];
      } },
      { label: "Bow three times to Grandmaster Mo and take only his meditative Dao-notes", result: (c, rng, A) => {
        arcSet(c, "puppet_legacy", 99);
        A.karma(18); dh(c, 6); bumpDaoInsight(c, 32); cap(c, "soul", 3);
        const st = grantSteleSafe(c, "stele_puppet", 1);
        A.note("Honored Grandmaster Mo's rest in the Thousand-Mechanism Tomb (千机傀儡录).");
        return ["You leave the crystal bell-jar unbroken so the old master keeps his silent guard. Turning the final page of his private diary reveals how motion and stillness mirror the Great Dao — lifting your Dao Heart and insight cleanly upward.", ...st];
      } },
    ],
  },

  // — Trial of the Nine Tribulations (九劫仙庭) — high-realm (Realm 6+) celestial envoys
  //   weighing your Golden Merit Halo against Karmic Fire & Crimson Lightning.
  {
    id: "immortal_court_start", arc: true, weight: 8, minRealm: 6, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "immortal_court") === 0,
    speaker: () => "Herald of the Nine-Tribulations Immortal Court",
    text: c => {
      const k = c.karma || 0;
      const verdictHint = k >= 60
        ? "the luminous rise of your Golden Merit Halo (功德金轮)"
        : k <= -40
          ? "the roaring ledger of your Karmic Fire & Crimson Lightning (业火红雷)"
          : "the weighty ripples your name has carved across mortal and immortal realms";
      return `Noon sunlight turns solemn silver as nine cloud-chariots drawn by frost-antlered cranes part the upper sky. Three white-robed envoys of the Nine-Tribulations Immortal Court (九劫仙庭) descend halfway down the clouds, unrolling a jade edict sealed in starlight: "Cultivator of the ${realmName(c.realm)} — ${verdictHint} has crossed the threshold of the Lower Heavens. The Cloud-Mirror Terrace summons you to answer for every life spared, every law broken, and every Dao you claim."`;
    },
    choices: [
      { label: "Accept the jade edict calmly and prepare to ascend the Cloud-Mirror Terrace", result: (c, rng, A) => {
        dh(c, 4); c.reputation += 8;
        arcSet(c, "immortal_court", 1, { stance: "dignified" });
        return ["You lift the warm jade edict with steady hands. Above you, the nine crane-chariots wheel back into the stratosphere, leaving a shimmering silver stair hanging faintly behind the northern constellations. (Trial of the Nine Tribulations begins: prepare for the celestial reckoning.)"];
      } },
      { label: "Challenge the envoys' authority right on the mountain ridge", result: (c, rng, A) => {
        dh(c, 5); c.reputation += 12; A.karma(-4);
        arcSet(c, "immortal_court", 1, { stance: "defiant" });
        return ["\"Since when does a free Daoist kneel to cloud-clerks?\" Your voice shakes pine-needles from ten peaks. The lead herald's eyes flash cold gold: \"Then bring that proud tongue to the Terrace, rebel — the Thunder-Marshal awaits!\" (Trial of the Nine Tribulations begins: defy the Immortal Court.)"];
      } },
      { label: "Send a discreet spirit-projection upward to study the Court's laws first", result: (c, rng, A) => {
        cap(c, "soul", 2); bumpDaoInsight(c, 16);
        arcSet(c, "immortal_court", 1, { stance: "wise" });
        return ["You bow courteously while threading a hair-fine wisp of spiritual sense behind the retreating chariots, reading the ancient merit-arrays woven into the celestial gate before your own feet ever touch it. (Trial of the Nine Tribulations begins: weigh the Court before it weighs you.)"];
      } },
      { label: "Snap the jade edict in half — you answer to no court above or below", result: (c, rng, A) => {
        arcSet(c, "immortal_court", 99); dh(c, 5); A.karma(-10); c.reputation += 6;
        return ["Jade dust scatters across the ridge. Distant thunder rolls three times behind clear blue skies, then falls eerily silent — whatever judgment awaits you will come only at your final ascension."];
      } },
    ],
  },
  {
    id: "immortal_court_trial", arc: true, weight: 24, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "immortal_court") === 1 && arcYears(c, "immortal_court") >= 2,
    speaker: () => "Thunder-Marshal Lei of the Immortal Court",
    text: c => {
      const k = c.karma || 0;
      const mirrorScene = k >= 60
        ? "hundreds of grateful mortal faces and mended ley-lines glowing inside a Golden Merit Halo (功德金轮)"
        : k <= -40
          ? "shattered sects, blood-debts, and roaring coils of Karmic Fire & Crimson Lightning (业火红雷)"
          : "a tangled tapestry of mercies granted and rivals felled along an unforgiving climb";
      return `Two years later, the silver stair opens above the cloud-sea. Halfway across the Mist-Bridge of Reckoning stands a towering Celestial Mirror showing ${mirrorScene} — while Thunder-Marshal Lei bars the far arch, nine violet lightning-lances hovering behind his gilded pauldrons. "Before the Grand Arbiter hears your voice," the Marshal booms, "prove your foundation survives Heaven's scrutiny!"`;
    },
    choices: [
      { label: "Face Thunder-Marshal Lei in single combat atop the Mist-Bridge", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Thunder-Marshal Lei (Celestial Projection)", A.power() * rng.uniform(0.9, 1.25), (c.realm + 1) * 14, "rogue"]) : ["Violet lightning and Dao-domain brilliance split the cloud-sea."];
        if (fightWon(c, res)) {
          arcSet(c, "immortal_court", 2, { trial: "valor" });
          c.reputation += 14; bumpDaoInsight(c, 24);
          res.push("The Marshal's nine thunder-lances shatter into harmless silver sparks. He salutes you with grim admiration and steps aside from the Cloud-Mirror Gate.");
        } else if (c.alive) {
          arcSet(c, "immortal_court", 2, { trial: "scarred" }); A.heal(-12);
          res.push("Scorched by celestial lightning yet refusing to fall off the bridge, you force the Marshal to concede your right to enter the Terrace.");
        }
        return ["\"If Heaven wants to weigh my Dao, let it weigh my edge first!\""].concat(res);
      } },
      { label: "Open your arms and temper your frame directly inside the mirror's lightning (雷劫淬体)", result: (c, rng, A) => {
        A.heal(-10); addBodyTemperSafe(c, 220); cap(c, "constitution", 3); dh(c, 5);
        setStanceSafe(c, "lightning_body");
        arcSet(c, "immortal_court", 2, { trial: "temper" });
        return ["Violet arcs slam straight through your shoulders — and instead of crumbling, your marrow rings like struck gold! Even Thunder-Marshal Lei blinks in disbelief as you step past him steaming with newly forged Lightning Body Tempering (雷劫淬体)."];
      } },
      { label: "Step before the Celestial Mirror with unclouded eyes and claim every deed as your own", result: (c, rng, A) => {
        dh(c, 7); cap(c, "soul", 3); bumpDaoInsight(c, 22);
        if ((c.karma || 0) >= 50) A.karma(8);
        arcSet(c, "immortal_court", 2, { trial: "clarity" });
        return ["You neither boast of your merits nor hide a single scar. Beneath your calm, unblinking gaze, the Celestial Mirror stills into clear water — and the gilded arch swings wide without a single lance falling."];
      } },
    ],
  },
  {
    id: "immortal_court_climax", arc: true, weight: 32, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "immortal_court") === 2 && arcYears(c, "immortal_court") >= 2,
    speaker: () => "Grand Arbiter of the Nine-Tribulations Court",
    text: c => {
      const k = c.karma || 0;
      const ep = activeEpithetTitle(c);
      const scaleState = k >= 60
        ? "the Golden Merit Halo (功德金轮) blazes so bright that every white pillar on the Cloud-Mirror Terrace hums in chorus"
        : k <= -40
          ? "Karmic Fire & Crimson Lightning (业火红雷) lashes fiercely against the marble balustrade as celestial clerks step back in dread"
          : "golden merit-dew and crimson fire-sparks orbit each other in breathless equilibrium";
      return `At the summit of the Cloud-Mirror Terrace, nine immortal bells toll once across the endless star-sea. Before the throne of the Grand Arbiter, ${scaleState}. "Hear the Court, 「${ep}」," the Grand Arbiter proclaims, lifting a glowing jade seal in one hand and a thunder-forged gavel in the other. "Your trial of the Nine Tribulations (九劫仙庭) reaches its decree. Will you wear Heaven's Merit Seal, shatter the celestial scales for your own sovereign Dao, or weave Merit and Sin into one unbroken harmony?"`;
    },
    choices: [
      { label: "Accept the Court's Golden Merit Seal and carry righteous order back to the realm", result: (c, rng, A) => {
        arcSet(c, "immortal_court", 99);
        A.karma(28); A.qi(0.95); dh(c, 7); c.reputation += 18; purgeToxSafe(c, 25);
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note("Crowned with the Golden Merit Seal of the Nine-Tribulations Court (九劫仙庭).");
        return ["A ring of pure sunlight settles softly behind your crown — the Golden Merit Halo (功德金轮) recognized by the Upper Heavens! Immortal qi pours through your dantian like thawing spring water as the nine bells ring your descent across the realm.", ...w, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.45 }) : [])];
      } },
      { label: "Shatter the celestial scales and proclaim your own Sovereign Dao above the clouds", result: (c, rng, A) => {
        arcSet(c, "immortal_court", 99);
        A.qi(1.25); bumpDaoInsight(c, 42); addBodyTemperSafe(c, 180); dh(c, 7); c.reputation += 22; A.karma(-12);
        const w1 = satisfyWallSafe(c, "dao_debate_epiphany");
        const w2 = satisfyWallSafe(c, "karmic_closure");
        A.note("Shattered the scales of the Nine-Tribulations Court to walk an unbound Sovereign Dao (九劫仙庭).");
        return ["One unhurried strike of your palm splits the marble scales clean in two! Gasps echo down the cloud-gallery — yet not a single thunder-lance strikes you down, for even the Nine Heavens make way before a Dao Heart that cannot be weighed. Crimson lightning coils tamely around your boots as you step back down into the mortal sky.", ...w1, ...w2, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.45 }) : [])];
      } },
      { label: "Harmonize Gold Merit and Crimson Fire into a supreme Yin-Yang Dao epiphany", result: (c, rng, A) => {
        arcSet(c, "immortal_court", 99);
        A.qi(0.85); bumpDaoInsight(c, 48); cap(c, "comprehension", 4); cap(c, "soul", 4); dh(c, 6);
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note("Reconciled Merit and Karmic Fire on the Cloud-Mirror Terrace (九劫仙庭).");
        return ["You breathe in — drawing a thread of golden merit in your left palm and a spark of crimson fire in your right until both dissolve into clear, cloudless light. The Grand Arbiter rises in rare, silent salute and bestows an ancient celestial treasure before the Terrace fades into dawn.", ...(A.giveArtifact ? A.giveArtifact("Heaven") : []), ...w, ...(E.maybeAwardEpithet ? E.maybeAwardEpithet(c, rng, { base: 0.4 }) : [])];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 5: LIVING WORLD & WORLD-SHAPING REACTIVE EVENTS (F21-F30)
   * (灵脉·游历迁徙·动态灵市·天灾大劫·开坛讲道·合纵连横·江湖风评·天时改纪·跨界传送阵与奇观·沧海桑田)
   * ========================================================================= */

  // --- F21 Spirit-Vein Geomancy (灵脉风水) ---
  {
    id: "w5_dry_spring_petition", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    speaker: () => "Village Elders of the Dry Jade Well",
    text: c => {
      const loc = curLoc(c);
      return `Dawn mist hangs sour over the cracked stone wellhead outside ${locName(c)}. Seven white-haired spirit-rice farmers kneel upon the dry shale beside empty cedar buckets, their palms stained with red clay. "Immortal, pity this parish," their headman pleads, lifting a wilted sprig of spirit-grain. "The subterranean Spirit Vein (灵脉 — currently ${veinLabelOf(loc)}) has shrunk back into the mountain bone. Our terraces yellow by the week, and even the courtyard well tastes of iron rust."`;
    },
    choices: [
      { label: "Drive spirit-stone array stakes into the dry shelf to revive the vein (70 stones)", cond: c => (c.spiritStones || 0) >= 70, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-70);
        const nextVein = reshapeVeinSafe(c, loc, 1);
        shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 13, loc);
        bumpArray(c, 3); A.karma(12); c.reputation = (c.reputation || 0) + 7;
        return [`You ring the wellhead with seventy finely cut spirit stones and tap three geomantic pins into the bedrock. With a deep, wet rumble, cool emerald qi wells up through the cracked masonry — lifting ${locName(c)}'s Spirit Vein (灵脉) to Grade ${nextVein}/5 as weeping villagers cup fresh spring-water in their hands.`];
      } },
      { label: "Thread your own meridian qi into nine hillside earth-nodes to clear the choke", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.heal(-6); dh(c, 2);
        if (rng.random() < 0.45 + (c.arraySkill || 0) / 140 + (c.comprehension || 0) / 280) {
          const nextVein = reshapeVeinSafe(c, loc, 1);
          shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 11, loc); A.karma(11);
          return [`Sweat beads cold on your brow as you force clear qi through nine silt-clogged seams beneath the terrace. A sudden bell-like chime rises from the deep well: the blockage breaks, raising the local Spirit Vein (灵脉) to Grade ${nextVein}/5.`];
        }
        shiftProsperitySafe(loc, 4); shiftSentimentSafe(c, 6, loc); A.karma(7);
        return ["Your shoulders ache from fighting stubborn slate, yet a clean trickle of sweet water returns to the lower terraces before dusk — enough to keep the village alive through the dry moon."];
      } },
      { label: "Siphon the last pooled earth-milk from the collapsing well for your own dantian", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.qi(0.32); reshapeVeinSafe(c, loc, -1);
        shiftProsperitySafe(loc, -8); shiftSentimentSafe(c, -15, loc); A.karma(-14);
        return ["You wave the farmers aside and draw the final pale-jade essence straight up from the shrinking bedrock seam into your dantian. Your cultivation surges noticeably — while behind you the wellhead falls dead silent and the elders stare down at the dust in bitter hush."];
      } },
      { label: "Leave healing herbs and sketch simple terraced dew-trenches for the elders", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(5); shiftSentimentSafe(c, 5, loc); cap(c, "comprehension", 1);
        return ["You spend an hour marking wind-sheltered dew trenches across the hillside with a willow branch. It cannot mend a deep Spirit Vein (灵脉), yet the farmers bow deeply for the grace shown to mortal craft."];
      } },
    ],
  },
  {
    id: "w5_vein_poacher_confrontation", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Black-Robed Vein Poachers",
    text: c => `In a cedar-choked ravine half a league from ${locName(c)}, you smell scorched brass and dying moss. Four black-robed vein-poachers have hammered seven hollow bone-spikes straight into an exposed ridge of the region's Spirit Vein (灵脉), bleeding milky emerald qi into copper siphoning gourds while every bamboo shoot on the slope withers ash-grey before your eyes.`,
    choices: [
      { label: "Draw steel, shatter the bone-spikes, and scatter the poachers", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Blood-Spike Vein Poachers", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 11, "rogue"]) : ["Sword-qi rings against blackened bone-spikes in the misty ravine."];
        if (fightWon(c, res)) {
          reshapeVeinSafe(c, loc, 1); shiftUnrestSafe(loc, -9); shiftSentimentSafe(c, 12, loc);
          A.stones(rng.randint(80, 160)); A.karma(12); c.reputation = (c.reputation || 0) + 8;
          res.push(`You kick the last bone-spike clean out of the granite. Pent-up emerald qi rushes back into ${locName(c)}'s Spirit Vein (灵脉), and the poachers flee without their spirit-stone pouches.`);
        } else if (c.alive) {
          A.heal(-9); shiftUnrestSafe(loc, 4);
          res.push("A blinding smoke-gourd forces you back behind the cedars, bruised and coughing — though your interference drives the poachers to abandon half their spikes before dawn.");
        }
        return ["\"Take your cursed spikes out of this mountain's ribs!\""].concat(res);
      } },
      { label: "Invert their own seven-spike siphoning array to detonate their gourds", result: (c, rng, A) => {
        const loc = curLoc(c);
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 280) {
          bumpArray(c, 5); shiftUnrestSafe(loc, -7); shiftSentimentSafe(c, 10, loc);
          grantSpecSafe(c, "cloud_jade", 1); A.karma(10);
          return ["Two flicked pebbles crack the poachers' anchor-glyphs! Their siphoning gourds shriek and burst in a harmless fountain of jade mist that bowls the thieves headlong down the gully — leaving a thumb-sized nodule of Cloudmarsh Spirit Jade glowing on the moss."];
        }
        A.heal(-7); bumpArray(c, 2);
        return ["The inverted surge kicks back a hair early, numbing your wrist as the poachers scramble away into the ravine fog — at least leaving the bedrock vein unbroken."];
      } },
      { label: "Demand half their siphoned vein-gourds in exchange for walking on unseen", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.qi(0.34); A.stones(rng.randint(75, 145));
        reshapeVeinSafe(c, loc, -1); shiftSentimentSafe(c, -12, loc); A.karma(-13);
        return ["Their scarred leader weighs your aura, grins thinly, and tosses across two warm copper gourds heavy with stolen qi alongside a pouch of stones. You drink the essence down on the ridge road while the ravine below turns pale as winter bone."];
      } },
    ],
  },
  {
    id: "w5_ancient_dragon_vein_pulse", weight: 6, minRealm: 3, awakened: true, cooldown: 18,
    speaker: () => "Stirring of the Subterranean Dragon Vein",
    text: c => `Under a cloudless harvest moon, a low drumbeat rolls deep beneath ${locName(c)} — not thunder, nor earthquake, but the turning of an ancient Dragon Vein (龙脉) waking from ten centuries of slumber. Silver dew floats an inch off the flagstone lanes, courtyard lanterns flare pale gold, and for one luminous hour the ley-lines of the whole prefecture stand visible to spiritual sense like glowing rivers of 改天换地.`,
    choices: [
      { label: "Lay a nine-stone Geomantic Seal to anchor the rising Dragon Vein for the whole region", result: (c, rng, A) => {
        const loc = curLoc(c);
        const nextVein = reshapeVeinSafe(c, loc, 1);
        bumpArray(c, 5); bumpDaoInsight(c, 18); shiftProsperitySafe(loc, 11); shiftSentimentSafe(c, 15, loc);
        A.karma(14); c.reputation = (c.reputation || 0) + 10;
        return [`Working barefoot across the dewy terrace before moonset, you pin the surging dragon-spine neatly into ${locName(c)}'s bedrock (Spirit Vein Grade ${nextVein}/5). By sunrise, every peach tree along the avenue bursts into fragrant silver blossom out of season.`];
      } },
      { label: "Sit cross-legged atop the glowing ridge-crest and drink the lunar vein-tide", result: (c, rng, A) => {
        A.qi(0.46); cap(c, "soul", 2); dh(c, 3); bumpDaoInsight(c, 14);
        return ["You let the whole sleeping valley fall away and open every pore to the roaring emerald tide beneath your knees. Until cockcrow your meridians chime like drawn bronze, carrying you a long stride closer to the next realm."];
      } },
      { label: "Pry loose the condensed Dragon-Marrow jade forming inside the split fissure", result: (c, rng, A) => {
        const loc = curLoc(c);
        grantSpecSafe(c, "cloud_jade", 1); A.stones(rng.randint(120, 220));
        A.heal(-5); shiftVeinSafe(loc, -1); A.karma(-6);
        return ["A backlash of subterranean qi bruises your knuckles as you lever three glistening slabs of spirit jade out of the pulsing seam. The dragon-pulse sinks sullenly back underground, leaving your pouch heavy and the hillside quiet."];
      } },
    ],
  },

  // --- F22 Roaming NPCs & Migrations (游历修士与迁徙) ---
  {
    id: "w5_migrating_prodigy_caravan", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    speaker: c => {
      const n = roamingDenizen(c);
      return n ? dzName(n) : "Shen Wuyou — Leader of the Wandering Sword-Caravan";
    },
    text: c => {
      const n = roamingDenizen(c);
      const who = n ? dzName(n) : "Shen Wuyou, a bright-eyed young sword-prodigy in dust-grey silk";
      return `Canvas mule-carts and feathered flying-banners line the willow bank outside ${locName(c)}. Leading a lively caravan of migrating rogue cultivators is ${who}, tapping a folded realm-map against a tea-bowl. "The borderlands grow restless and thin of qi," they remark with an easy smile. "We follow the richer Spirit Veins (灵脉) and open markets wherever Heaven lays them. Tell us, Fellow Daoist — is ${locName(c)} a place where wandering blades are welcome?"`;
    },
    choices: [
      { label: "Host the caravan with warm wine and share your local ley-line charts (40 stones)", cond: c => (c.spiritStones || 0) >= 40, result: (c, rng, A) => {
        const loc = curLoc(c);
        const n = roamingDenizen(c);
        A.stones(-40); bumpAff(n, 14); shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 9, loc);
        A.karma(7); c.reputation = (c.reputation || 0) + 6; bumpDaoInsight(c, 10);
        return [`Lanterns burn late beneath the willows as the migrating cultivators trade frontier rumors, sword-gestures, and geomantic sketches over warmed plum wine. Half the caravan decides to winter in ${locName(c)}, brightening its lanes and your name alike.`];
      } },
      { label: "Trade three friendly sparring exchanges with the caravan's sharpest vanguard", result: (c, rng, A) => {
        const n = roamingDenizen(c);
        A.qi(0.24); cap(c, "comprehension", 2); bumpAff(n, 8); c.reputation = (c.reputation || 0) + 5;
        return ["Wooden practice swords crack like dry bamboo under the roadside willows while forty travelers cheer from the wagon-rails. Comparing southern footwork with your own stance shakes loose a subtle habit that had slowed your forms for years."];
      } },
      { label: "Point them toward the safest mountain passes in exchange for frontier herbs", result: (c, rng, A) => {
        const loc = curLoc(c);
        const h = rng.randint(6, 12);
        const s = rng.randint(35, 75);
        A.herbs(h); A.stones(s); shiftProsperitySafe(loc, 4);
        return [`Grateful for honest road-warnings, the caravan quartermaster weighs out ${h} bundled mountain spirit-herbs and ${s} spirit stones before their banners wind onward into the twilight mist.`];
      } },
    ],
  },
  {
    id: "w5_refugee_camp_crossroads", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    speaker: () => "Displaced Folk at the Crossroads",
    text: c => `Smoke from damp twigs drifts across the mile-marker outside ${locName(c)}. Two hundred displaced villagers and low-realm itinerants have pitched patchwork cloth awnings beside the road — fleeing distant unrest and rumors of 天灾大劫 (regional calamity). Mothers hush coughing infants while gaunt porters watch the city gate, waiting to see whether the cultivators inside hold mercy or iron.`,
    choices: [
      { label: "Buy grain-carts, medicinal herbs, and warm ward-flags for the camp (65 stones)", cond: c => (c.spiritStones || 0) >= 65, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-65); shiftUnrestSafe(loc, -10); shiftProsperitySafe(loc, 5);
        shiftSentimentSafe(c, 15, loc); A.karma(16); dh(c, 3); c.reputation = (c.reputation || 0) + 8;
        return ["Before dusk, three heaped millet-wagons roll down the lane under your seal and a ring of wind-warming paper wards glows softly around the tents. Tears glint in the firelight as old and young alike whisper your name into the evening wind."];
      } },
      { label: "Organize able-bodied exiles into terraced herb-gatherers and road-watchers", result: (c, rng, A) => {
        const loc = curLoc(c);
        const h = rng.randint(5, 10);
        shiftUnrestSafe(loc, -6); shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 9, loc);
        A.herbs(h); A.karma(8);
        return [`Rather than handouts that vanish by morning, you pair the strongest exiles with local stewards to clear overgrown terraces and patrol the creek-fords. Order steadies across ${locName(c)}, and their grateful scouts bring you ${h} fresh hillside spirit-herbs.`];
      } },
      { label: "Bind the desperate youths with faint spirit-roots into cheap quarry-labor contracts", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(65, 130);
        A.stones(s); shiftUnrestSafe(loc, 6); shiftSentimentSafe(c, -13, loc); A.karma(-13);
        return [`Hungry hands sign almost any ink-bond when winter looms. You sell the labor charters to local ore-foremen for ${s} spirit stones — though the bitter silence behind you as you ride back through the gate clings cold as sleet.`];
      } },
    ],
  },

  // --- F23 Living Markets & Trade Routes (动态灵市与商路) ---
  {
    id: "w5_specialty_shortage_boom", weight: 7, minRealm: 1, awakened: true, cooldown: 13,
    speaker: () => "Broker Lin of the Bronze Scales",
    text: c => {
      const sp = offBiomeSpecialty(c);
      return `Red auction pennants snap frantically above the crowded market yard of ${locName(c)}. Bandits and flooded passes have cut the long trade routes for three seasons, leaving local artificers desperate for ${sp.name} (${sp.cn}). At the bronze weighing-table, Broker Lin shouts over clattering abacuses: "Double silver and prime spirit stones for any cultivator who brings genuine ${sp.name} before the lanterns drop!"`;
    },
    choices: [
      { label: c => `Sell one crate of your ${offBiomeSpecialty(c).name} at peak scarcity price`, cond: c => (c.specialties?.[offBiomeSpecialty(c).key] || 0) >= 1, result: (c, rng, A) => {
        const loc = curLoc(c);
        const sp = offBiomeSpecialty(c);
        c.specialties[sp.key] = Math.max(0, (c.specialties[sp.key] || 0) - 1);
        const payout = Math.round((sp.basePrice || 65) * 2.3);
        A.stones(payout); shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 6, loc); bumpMerchantFavorSafe(c, 2);
        return [`The moment you unseal a genuine crate of ${sp.name} (${sp.cn}), rival forge-stewards nearly leap across the counter! Broker Lin counts out a crisp ${payout} spirit stones with gleaming eyes and bows you out as an honored patron of the market.`];
      } },
      { label: "Underwrite a fast courier caravan to break the supply bottleneck (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        const loc = curLoc(c);
        const ret = rng.randint(135, 210);
        A.stones(-80); A.stones(ret);
        shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 8, loc); bumpMerchantFavorSafe(c, 2);
        return [`Your spirit stones buy fresh spirit-mules and swift talisman-horses. Within a month the courier convoy slips past the flooded ford, easing the market panic and returning ${ret} spirit stones in clean dividends (+${ret - 80} net profit).`];
      } },
      { label: "Buy overlooked local spirit-herbs cheap while brokers obsess over the shortage", result: (c, rng, A) => {
        const h = rng.randint(7, 13);
        A.herbs(h); cap(c, "comprehension", 1); bumpMerchantFavorSafe(c, 1);
        return [`While loud guildmen wrestle over rare imports, you stroll down the quiet apothecary lane and gather ${h} fresh bundles of spirit herbs for a song. Patience out-earns panic in every market.`];
      } },
      { label: "Project chilly spiritual pressure across the scales to corner the last stalls", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(110, 190);
        A.stones(s); shiftProsperitySafe(loc, -6); shiftSentimentSafe(c, -11, loc); A.karma(-10);
        return [`A breath of heavy realm-pressure stills the auction yard like ice over a pond. Pale-faced brokers yield their finest margins to your pouch (${s} spirit stones), though merchants will lock their shutters early next time your shadow crosses the square.`];
      } },
    ],
  },
  {
    id: "w5_mountain_pass_roadbuilders", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Foreman of the Gorge Road-Masons",
    text: c => `Halfway up the stone switchbacks linking ${locName(c)} to the neighboring trade towns, twenty dusty road-masons and stalled ox-carts halt before a house-sized landslide of rune-scarred granite. Above the mist-draped crags, ragged bandit banners already flutter in anticipation of stranded silver.`,
    choices: [
      { label: "Cleave the fallen boulder with sword-qi and set guiding lantern-wards along the pass", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(55, 110);
        A.heal(-4); bumpArray(c, 3); shiftRouteSafetySafe(c, loc, 10);
        shiftSentimentSafe(c, 11, loc); A.karma(10); A.stones(s);
        return [`Three ringing arcs of qi split the boulder into neat paving blocks, and a pair of wind-proof lantern wards light the blind curve. Cheering caravan-masters press ${s} spirit stones into your sleeve as wagons roll smoothly down the reopened trade route.`];
      } },
      { label: "Scale the misty crags and scatter the waiting road-bandits by steel", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Gorge-Crest Spirit Bandits", A.power() * rng.uniform(0.78, 1.14), (c.realm + 1) * 11, "rogue"]) : ["Steel flashes across the misty switchback crags."];
        if (fightWon(c, res)) {
          shiftRouteSafetySafe(c, loc, 12); shiftSentimentSafe(c, 12, loc);
          A.stones(rng.randint(85, 165)); A.karma(10); c.reputation = (c.reputation || 0) + 7;
          res.push("You toss the bandit chief's tattered banner down onto the pass road; the relieved masons finish clearing the rubble before sundown.");
        } else if (c.alive) {
          A.heal(-8); shiftUnrestSafe(loc, 4);
          res.push("Rolling boulders from the upper ledge bruise your ribs and force a wary retreat back to the wagons — though the bandits lose their element of surprise and slip away at dusk.");
        }
        return ["\"This road belongs to travelers, not crows on a cliff!\""].concat(res);
      } },
      { label: "Cut a narrow track through the rubble and collect a quiet passage toll", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(85, 155);
        A.stones(s); shiftProsperitySafe(loc, 3); shiftSentimentSafe(c, -6, loc); A.karma(-5);
        return [`Every merchant wagon that squeezes past your cleared notch drops a neat toll into your waiting brass bowl — ${s} spirit stones by nightfall, paid with polite bows and tight smiles.`];
      } },
    ],
  },
  {
    id: "w5_merchant_guild_charter", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Envoy of the Ten-Thousand-Roads Guild",
    text: c => `Inside the sandalwood lantern-hall of ${locName(c)}, two silk-robed envoys of the Ten-Thousand-Roads Guild unroll a vermilion silk charter trimmed with gold thread. "We intend to turn this sleepy crossing into a thriving branch of our Grand Spirit Emporium (万宝仙市)," their elder announces smoothly. "All we lack is the seal of a formidable cultivator whose name keeps mountain raiders and greedy magistrates at bay."`,
    choices: [
      { label: "Co-sign the guild charter and pledge your name to protect the trade road", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(60, 120);
        c.reputation = (c.reputation || 0) + 9; shiftProsperitySafe(loc, 10); shiftSentimentSafe(c, 9, loc);
        bumpMerchantFavorSafe(c, 2); A.stones(s);
        return [`Warm wax seals your mark beside the Guild's red stamp. Within a season, silk-draped caravans and spirit-herbalists double the bustle of ${locName(c)}, and the guild steward sends you a crisp ${s} spirit stones in honorary dividends.`];
      } },
      { label: "Demand a crate of rare foreign specialty goods in exchange for your protective wards", result: (c, rng, A) => {
        const loc = curLoc(c);
        const sp = offBiomeSpecialty(c);
        grantSpecSafe(c, sp.key, 1); bumpArray(c, 2); shiftProsperitySafe(loc, 6); bumpMerchantFavorSafe(c, 1);
        return [`The envoys exchange a shrewd glance, then nod and unlock a lacquered chest containing pristine ${sp.name} (${sp.cn}). In return, you trace three crisp ward-strokes over their storehouse lintel before departing.`];
      } },
      { label: "Refuse the guild's monopoly charter so small local stalls and clans stay free", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(9); shiftSentimentSafe(c, 10, loc); dh(c, 2);
        return ["You fold the vermilion silk shut and hand it back across the tea-table. Word of your refusal spreads swiftly through the noodle-stalls and apothecary alleys — the great guilds curse your name, while small folk quietly raise a cup in your honor."];
      } },
    ],
  },

  // --- F24 Regional Calamities (天灾大劫) ---
  {
    id: "w5_abyssal_miasma_omen", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Watch-Bells of the Violet Dusk",
    text: c => {
      const cal = calamityAtLoc(c);
      const calNote = cal ? `as the ongoing ${calamityMetaOf(cal.key).name} (${calamityMetaOf(cal.key).cn}) worsens across the hills` : "warning of an awakening Abyssal Demon Rift (幽冥裂隙) and 天灾大劫";
      return `Bronze watch-bells toll raggedly from peak to peak above ${locName(c)}. Where sunset ought to paint the clouds amber, a jagged seam leaks cold violet miasma straight down into the cedar ravines, ${calNote}. Lanterns flicker green in the market lane while dogs whine beneath barred doors.`;
    },
    choices: [
      { label: "Plunge into the violet fog and sever the rift-herald fiend by steel", result: (c, rng, A) => {
        const loc = curLoc(c);
        const cal = calamityAtLoc(c, loc);
        const res = A.fight ? A.fight(["Rift-Herald Abyssal Fiend", A.power() * rng.uniform(0.84, 1.18), (c.realm + 1) * 12, "rogue"]) : ["Sword-light cuts through howling violet miasma above the ridge."];
        if (fightWon(c, res)) {
          const qLines = cal ? quellCalamitySafe(c, cal, rng, loc) : (shiftUnrestSafe(loc, -12), []);
          shiftSentimentSafe(c, 15, loc); A.karma(18); c.reputation = (c.reputation || 0) + 12;
          grantSpecSafe(c, "abyss_iron", 1);
          res.push("When the horned herald collapses into ash, the bleeding sky-seam snaps shut with a clap of clean thunder — leaving a cooled chunk of Abyssal Blood-Iron smoking on the crag.", ...qLines);
        } else if (c.alive) {
          A.heal(-10); shiftUnrestSafe(loc, 6);
          res.push("Cold abyssal claws rake across your guard before you burst clear of the fog-bank — bruised and coughing black soot while the miasma slowly thins toward dawn.");
        }
        return ["\"Back into the void with you — this prefecture is still alive!\""].concat(res);
      } },
      { label: "Stake a containment ring of Demon-Sealing talismans along the valley ridge", result: (c, rng, A) => {
        const loc = curLoc(c);
        bumpArray(c, 4); shiftUnrestSafe(loc, -8); shiftSentimentSafe(c, 10, loc);
        A.karma(12); bumpDaoInsight(c, 12);
        return ["Working calmly while cold mist licks your heels, you pin twelve vermilion sealing-flags around the ridge lip. The violet fume curls harmlessly upward against your golden barrier until morning wind scatters it clear of the rooftops."];
      } },
      { label: "Bottle the dense abyssal miasma for dark cultivation while townsfolk flee", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.qi(0.38); grantSpecSafe(c, "abyss_iron", 1);
        spawnCalamitySafe(c, "abyssal_rift", loc);
        shiftSentimentSafe(c, -16, loc); A.karma(-18);
        return ["You let the watch-bells ring unanswered and draw three jade flasks of rich, biting abyssal qi straight from the widening seam. Your cultivation leaps upward in dark exhilaration while purple mist creeps unhindered down into the valley lanes."];
      } },
    ],
  },
  {
    id: "w5_plague_apothecary_vigil", weight: 7, minRealm: 1, awakened: true, cooldown: 15,
    speaker: () => "Old Physician Lu of the Bitter Kettle",
    text: c => `Acrid mugwort smoke drifts through the shuttered alleys of ${locName(c)}, where a fierce Crimson Drought-Plague (赤地瘟疫) — one of the realm's dreaded 天灾大劫 — has struck wells and lungs alike. Outside a crowded charity pavilion, grey-bearded Physician Lu stirs an almost empty copper cauldron with trembling hands. "Our mortal roots can no longer break this fever," he rasps. "Only a cultivator's spirit herbs or pure qi can pull these families through the night."`,
    choices: [
      { label: "Cast ten spirit herbs into the boiling cauldron and refine a parish-wide cure (10 herbs)", cond: c => (c.herbs || 0) >= 10, result: (c, rng, A) => {
        const loc = curLoc(c);
        const cal = calamityAtLoc(c, loc);
        A.herbs(-10); c.alchemySkill = (c.alchemySkill || 0) + 5;
        const qLines = cal && cal.key === "drought_plague" ? quellCalamitySafe(c, cal, rng, loc) : (shiftUnrestSafe(loc, -12), []);
        shiftProsperitySafe(loc, 8); shiftSentimentSafe(c, 16, loc); A.karma(20); dh(c, 3); c.reputation = (c.reputation || 0) + 10;
        return ["Golden steam curls from the copper kettle as you guide ten fresh spirit herbs into a clear, fragrant decoction. Ladle by ladle, fever breaks across the courtyard — and by dawn, bells of thanksgiving ring over the parish (+5 Alchemy skill).", ...qLines];
      } },
      { label: "Hold vigil through three sleepless nights purifying fever-qi by palm alone", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.heal(-6); purgeToxSafe(c, 12); c.alchemySkill = (c.alchemySkill || 0) + 3;
        shiftUnrestSafe(loc, -8); shiftSentimentSafe(c, 12, loc); A.karma(14);
        return ["You move cot to cot until dawn light silvers the eaves, drawing turbid plague-heat out of frail mortal chests and burning it harmlessly away. Exhaustion weighs on your limbs, yet your own meridians feel curiously cleaner for the trial."];
      } },
      { label: "Auction your spare healing vials to the panicked wealthy merchants", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(120, 210);
        A.stones(s); shiftUnrestSafe(loc, 7); shiftSentimentSafe(c, -15, loc); A.karma(-16);
        return [`Behind locked silk curtains, rich stewards fight tearfully over every drop of your spirit-water, filling your sleeve with ${s} spirit stones. Outside in the mugwort smoke, Physician Lu does not even lift his eyes as you ride past.`];
      } },
    ],
  },
  {
    id: "w5_volcanic_ash_sky", weight: 6, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Tremor of the Earth-Fire Surge",
    text: c => `Warm grey grit drifts down from an ochre sky above ${locName(c)}, coating tiled roofs and spirit-herb beds in fine cinders. Deep fissures beneath the ridge glow angry orange — an Earth-Fire Eruption (地火喷发), a volatile 天灾大劫 threatening to split the irrigation dikes and crack the local Spirit Vein (灵脉).`,
    choices: [
      { label: "Deploy a Five-Element Cooling Array along the glowing basalt terrace", result: (c, rng, A) => {
        const loc = curLoc(c);
        const cal = calamityAtLoc(c, loc);
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 280) {
          bumpArray(c, 6);
          const qLines = cal && cal.key === "volcanic_surge" ? quellCalamitySafe(c, cal, rng, loc) : (shiftUnrestSafe(loc, -12), []);
          shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 14, loc); A.karma(16); c.reputation = (c.reputation || 0) + 9;
          return ["Water and Metal glyphs snap into phase across nine jade stakes! A hissing column of white steam rises into the ash-clouds as the surging magma channel cools cleanly back into dark basalt — saving the valley fields below (+6 Formation Mastery).", ...qLines];
        }
        A.heal(-7); bumpArray(c, 3); shiftUnrestSafe(loc, -5); A.karma(8);
        return ["Blistering steam vents singe your sleeves before the outer cooling-glyphs catch, deflecting the worst lava tongue into a barren ravine rather than the terraced farms."];
      } },
      { label: "Stand bare-chested in the falling incandescent ash to temper flesh and furnace-sense", result: (c, rng, A) => {
        A.heal(-8); addBodyTemperSafe(c, 95); cap(c, "constitution", 2); c.alchemySkill = (c.alchemySkill || 0) + 3;
        return ["Glowing cinders hiss against your skin as you breathe steadily through the scorching updraft. By nightfall your bones hum with dense earth-fire resilience, and your feel for high-heat pill refinement sharpens markedly."];
      } },
      { label: "Slip into the evacuated ore-galleries to harvest freshly surfaced fire-iron", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(100, 185);
        A.stones(s); grantSpecSafe(c, "abyss_iron", 1); shiftSentimentSafe(c, -10, loc); A.karma(-10);
        return [`While townsfolk haul buckets of water along the dikes, you pry gleaming veins of fresh ore from the deserted shafts — walking away with ${s} spirit stones' worth of raw bullion and a slab of Abyssal Blood-Iron.`];
      } },
    ],
  },

  // --- F25 Public Dao Lectures (开坛讲道) ---
  {
    id: "w5_market_square_debate", weight: 7, minRealm: 2, awakened: true, cooldown: 14,
    speaker: () => "Gathered Cultivators Beneath the Old Banyan",
    text: c => `Under the sprawling lantern-lit boughs of ${locName(c)}'s central courtyard, forty rogue cultivators and visiting outer disciples have arranged pine benches around a low stone dais. Seeing the steady aura of the ${realmName(c.realm)} around your shoulders, a grey-robed scholar bows with clasped fists: "Fellow Daoist! The road grows steep for wandering souls — would you grace this courtyard with a Public Dao Lecture (开坛讲道)?"`,
    choices: [
      { label: "Ascend the stone dais and expound the True Dao freely to all listeners", result: (c, rng, A) => {
        const loc = curLoc(c);
        recordLectureSafe(c, 40);
        bumpDaoInsight(c, 20); c.reputation = (c.reputation || 0) + 12;
        shiftSentimentSafe(c, 14, loc); shiftProsperitySafe(loc, 5); A.karma(12); dh(c, 3);
        return ["You speak from noon until dusk without hoarding a single secret of breath, stance, or Dao Heart. As you explain hard-won lessons in plain speech, old knots inside your own comprehension quietly untie themselves — leaving forty bowing cultivators and a singing clarity in your sea of consciousness."];
      } },
      { label: "Debate a sharp-tongued rival Dao-scholar point for point before the crowd", result: (c, rng, A) => {
        const loc = curLoc(c);
        if (rng.random() < 0.45 + (c.comprehension || 0) / 220 + (c.soul || 0) / 280) {
          recordLectureSafe(c, 52);
          bumpDaoInsight(c, 26); cap(c, "comprehension", 2); c.reputation = (c.reputation || 0) + 15;
          shiftSentimentSafe(c, 12, loc);
          const w = satisfyWallSafe(c, "dao_debate_epiphany");
          return ["Your words strike like winter bells! Three exchanges in, the proud rival scholar lowers his folding fan in startled silence and rises to bow deeply before the cheering square. Teaching through sharpest challenge leaves your own Dao gleaming.", ...w];
        }
        bumpDaoInsight(c, 14); cap(c, "comprehension", 1); c.reputation = (c.reputation || 0) + 6;
        return ["The debate runs neck-and-neck until tea grows cold. Neither of you breaks the other's premise, yet both leave the banyan courtyard wiser for the flint-on-steel exchange."];
      } },
      { label: "Charge modest spirit-stone admission slips for front-row lecture seats", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(85, 165);
        recordLectureSafe(c, 24);
        A.stones(s); c.reputation = (c.reputation || 0) + 6; shiftSentimentSafe(c, 2, loc);
        return [`"A Dao given too cheaply is seldom heeded," you announce calmly. Twenty-four eager juniors gladly drop ${s} spirit stones into the lacquer tray for front-row mats, hanging on every syllable until twilight.`];
      } },
    ],
  },
  {
    id: "w5_young_listener_epiphany", weight: 6, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "The Barefoot Woodcutter's Daughter",
    text: c => `After an open evening of Dao-talk (开坛讲道) in ${locName(c)}, most listeners have drifted home to their inns — save a barefoot woodcutter's daughter crouched quietly beside the courtyard wall with a bundle of kindling on her back. Repeating a single line you spoke about stillness inside motion, she suddenly shuts her eyes: pale lotus-ripples of pure qi blossom around her crown as her dormant meridians break open on the spot!`,
    choices: [
      { label: "Steady her surging channels with a gentle palm and gift her a cultivation primer", result: (c, rng, A) => {
        const loc = curLoc(c);
        unlockAchSafe("dao_preacher");
        A.karma(14); dh(c, 4); bumpDaoInsight(c, 18); shiftSentimentSafe(c, 13, loc);
        c.reputation = (c.reputation || 0) + 10; A.qi(0.22);
        return ["Your warm palm guides her wild first breath smoothly into her dantian before it can bruise her channels. Blinking back tears of astonishment, the girl kowtows three times on the flagstones — and something bright and timeless settles in your own Dao Heart."];
      } },
      { label: "Watch in hushed stillness as Heaven echoes your own words through a fresh soul", result: (c, rng, A) => {
        bumpDaoInsight(c, 24); cap(c, "comprehension", 2); dh(c, 5);
        return ["You do not interfere by a single finger's breadth. Watching the Great Dao answer an untaught child with such effortless precision strips away ten layers of cleverness from your own mind — an epiphany no scripture could have bought."];
      } },
      { label: "Invite the newly awakened youth into your circle of acquaintances", result: (c, rng, A) => {
        const loc = curLoc(c);
        const n = A.meet ? A.meet("friend", { affinity: 38 }) : { name: "Lin Qinghe" };
        A.karma(8); shiftSentimentSafe(c, 8, loc); c.reputation = (c.reputation || 0) + 7;
        return [`You help ${n.name} to her feet and press a small travel token into her palm. "When your steps carry you farther down the immortal road, seek me out." A bright new bond takes root under the courtyard lanterns.`];
      } },
    ],
  },

  // --- F26 Living Sect Politics (宗门风云·合纵连横) ---
  {
    id: "w5_warring_sect_envoys", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Envoys of Two Rival Sects",
    text: c => {
      const [kA, kB] = twoRivalSects(c);
      return `Within the span of a single incense stick, two proud envoys step into your tea-house alcove in ${locName(c)} — one bearing the jade tablet of the ${sectShortName(kA)}, the other wearing the crisp insignia of the ${sectShortName(kB)}. Neither blinks as they lay sealed scrolls beside your cup, each invoking the ancient art of 合纵连横 (vertical and horizontal alliances) to win your banner in the realm's shifting sect wars.`;
    },
    choices: [
      { label: "Broker a cool-headed non-aggression truce between both rival banners", result: (c, rng, A) => {
        const loc = curLoc(c);
        const [kA, kB] = twoRivalSects(c);
        const mediated = typeof E.mediateSectWar === "function" && E.sectRelOf?.(c, kA, kB) === "war"
          ? E.mediateSectWar(c, kA, kB, rng) : null;
        if (!mediated) { setTreatySafe(c, kA, "truce"); setTreatySafe(c, kB, "truce"); }
        shiftUnrestSafe(loc, -10); shiftSentimentSafe(c, 12, loc);
        c.reputation = (c.reputation || 0) + 12; A.karma(10);
        return [`Pouring three cups of clear mountain tea without favoring either seat, you lay out the ruin both sects face if ${locName(c)} turns to ash. Grudgingly, both envoys press their seals to a provisional truce — raising your standing across every hall in the prefecture.`];
      } },
      { label: c => `Back the ${sectShortName(twoRivalSects(c)[0])} openly and claim their war-chest retainer`, result: (c, rng, A) => {
        const loc = curLoc(c);
        const [kA] = twoRivalSects(c);
        const s = rng.randint(110, 195);
        setTreatySafe(c, kA, "ally"); A.stones(s); sectMerit(c, 8);
        shiftUnrestSafe(loc, 5); c.reputation = (c.reputation || 0) + 7;
        return [`You accept the ${sectShortName(kA)}'s jade seal and heavy pouch of ${s} spirit stones. The rival envoy rises with a frost-bitten smile and storms out into the street — alliances in the cultivation world always come with sharpened edges.`];
      } },
      { label: "Play both envoys against each other behind closed screens and pocket both stipends", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(140, 240);
        A.stones(s); cap(c, "charm", 2); shiftSentimentSafe(c, -9, loc); A.karma(-10);
        return [`With silken ambiguity worthy of an ancient strategist of 合纵连横, you promise each envoy discreet "neutrality" in separate back rooms and walk out at midnight ${s} spirit stones richer — leaving both sects watching each other's shadows.`];
      } },
    ],
  },
  {
    id: "w5_fallen_sect_survivors", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    cond: c => (D.SECTS || []).some(s => s[0] !== c.sectKey && E.sectStanding?.(c, s[0])?.broken),
    speaker: () => "Surviving Disciples of a Battered Mountain Gate",
    text: c => {
      const bk = brokenSectKey(c);
      return `Rain drums hard on the leaky roof of a roadside temple outside ${locName(c)}. Huddled around a fire of damp reeds sit seven bruised outer disciples of the battered ${sectShortName(bk)}, cradling their cracked wooden ancestral plaque like an infant. The brutal tides of 合纵连横 and sect warfare have left their halls smoking and their elders scattered across the peaks.`;
    },
    choices: [
      { label: "Bind their wounds with your herbs and escort their ancestral plaque to safety (4 herbs)", cond: c => (c.herbs || 0) >= 4, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.herbs(-4);
        A.karma(15); shiftSentimentSafe(c, 12, loc); c.reputation = (c.reputation || 0) + 10;
        dh(c, 3); bumpDaoInsight(c, 16);
        return ["You share dry bandages, warm spirit-broth, and an armed escort past the northern watch-posts. Before parting ways, their senior brother presses a worn jade commentary on meditation into your hand — swearing their house will remember this debt across generations."];
      } },
      { label: "Offer safe shelter in return for copying their sect's surviving manuals", result: (c, rng, A) => {
        const loc = curLoc(c);
        bumpArray(c, 4); bumpDaoInsight(c, 18); cap(c, "comprehension", 2); shiftSentimentSafe(c, 4, loc);
        return ["An honest bargain in a hard age: behind your quiet ward-flags they rest three days unmolested, while by candlelight you transcribe fragments of their mountain gate's formation and breathing arts (+4 Formation Mastery)."];
      } },
      { label: "Seize their remaining treasury pouch and jade slips before rival scouts arrive", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(110, 190);
        const h = rng.randint(5, 10);
        A.stones(s); A.herbs(h); shiftSentimentSafe(c, -15, loc); A.karma(-16);
        return [`"Dead sects need no stones," you remark coldly as their trembling senior surrenders the sealed pouch (${s} spirit stones, ${h} spirit herbs). You step back out into the storm while their cracked plaque lies silent beside the dying fire.`];
      } },
    ],
  },
  {
    id: "w5_border_skirmish_truce", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Clashing Sect Border Patrols",
    text: c => {
      const [kA, kB] = twoRivalSects(c);
      return `Sword-light crackles over the stone canal-bridge bordering ${locName(c)}. Patrol captains from the ${sectShortName(kA)} and the ${sectShortName(kB)} stand locked blade-to-blade over a contested boundary marker, while terrified millet-farmers crouch behind mud walls praying stray sword-qi does not set their autumn harvest ablaze.`;
    },
    choices: [
      { label: "Step calmly between both drawn blades and enforce a border truce by presence alone", result: (c, rng, A) => {
        const loc = curLoc(c);
        const [kA] = twoRivalSects(c);
        dh(c, 3); c.reputation = (c.reputation || 0) + 11;
        shiftUnrestSafe(loc, -12); shiftProsperitySafe(loc, 6); shiftSentimentSafe(c, 14, loc);
        A.karma(14); setTreatySafe(c, kA, "truce");
        return ["You walk straight onto the center arch with empty hands and release the quiet, heavy aura of your realm. Both captains feel the air thicken like river-mud, lower their trembling tips by an inch, and pull their squads back across opposite banks without spilling a drop of mortal blood."];
      } },
      { label: "Challenge the louder aggressor captain to a swift three-exchange duel", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Sect Border Patrol Captain", A.power() * rng.uniform(0.8, 1.15), (c.realm + 1) * 11, "rogue"]) : ["Bright steel chimes three times across the stone canal-bridge."];
        if (fightWon(c, res)) {
          shiftUnrestSafe(loc, -10); shiftSentimentSafe(c, 10, loc);
          c.reputation = (c.reputation || 0) + 10; A.stones(rng.randint(70, 140));
          res.push("When their loud captain yields with a split sleeve, both patrols salute your edge and clear the harvest road in disciplined silence.");
        } else if (c.alive) {
          A.heal(-8); c.reputation = (c.reputation || 0) + 3;
          res.push("His sharp formation-slash clips your shoulder before both patrols break apart at the sound of approaching city drums — at least sparing the millet fields.");
        }
        return ["\"Take your pride off these farmers' bridge and test it on me!\""].concat(res);
      } },
      { label: "Wait behind the willow dike until both sides bleed, then salvage dropped spirit-gear", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(85, 155);
        A.stones(s); shiftUnrestSafe(loc, 7); shiftSentimentSafe(c, -9, loc); A.karma(-9);
        return [`By dusk the skirmish sputters out in smoke and curses. Stepping over scorched reeds, you gather unbroken talismans and dropped spirit stones worth ${s} stones — leaving the burnt field edges to the crows.`];
      } },
    ],
  },

  // --- F27 Regional Sentiment & Rumor Mill (江湖风评) ---
  {
    id: "w5_tavern_song_of_your_deeds", weight: 7, minRealm: 1, awakened: true, cooldown: 14,
    speaker: () => "Blind Pipa-Player of the Pine-Wind Tavern",
    text: c => {
      const tier = sentimentTierSafe(c);
      const ep = activeEpithetTitle(c);
      const mood = tier[3] >= 2
        ? "the whole room leans forward with warm smiles, praising your name as a lamp in dark years"
        : tier[3] <= -1
          ? "cups freeze halfway to lips and patrons glance nervously toward the doorway at every verse"
          : "travelers chuckle and argue loudly over how much of the legend could possibly be true";
      return `Rain taps the oiled-paper windows of a timber wine-house in ${locName(c)}. On a low stool beside the charcoal stove, a blind pipa-player strikes a bright chord and begins singing a fresh ballad about 「${ep}」. Judging by the local 江湖风评 (Regional Sentiment: ${tier[1]} · ${tier[2]}), ${mood}.`;
    },
    choices: [
      { label: "Toss silver-wrapped stones into the pipa bowl and buy warm wine for the house (30 stones)", cond: c => (c.spiritStones || 0) >= 30, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-30); shiftSentimentSafe(c, 11, loc); c.reputation = (c.reputation || 0) + 8;
        A.happy(8); cap(c, "charm", 1);
        return ["Warm laughter rolls through the rafters as fresh pitchers of amber rice-wine reach every bench. By midnight the blind musician adds two bright new stanzas to your ballad — softening even wary tongues across the prefecture."];
      } },
      { label: "Step forward calmly and correct the ballad's wilder boasts with honest detail", result: (c, rng, A) => {
        const loc = curLoc(c);
        dh(c, 4); shiftSentimentSafe(c, 6, loc); A.karma(5); bumpDaoInsight(c, 10);
        return ["The tavern falls hush when they realize the subject of the song sits quietly at the corner table. Your unvarnished honesty — naming mistakes alongside triumphs — earns a deeper, steadier respect than any gilded myth."];
      } },
      { label: "Let a single chill glance settle over the room so the darker rumors grow teeth", result: (c, rng, A) => {
        const loc = curLoc(c);
        shiftSentimentSafe(c, -8, loc); c.reputation = (c.reputation || 0) + 9;
        cap(c, "soul", 1); A.karma(-4);
        return ["You tap your teacup once; frost feathers softly across the rim. Nobody dares interrupt the pipa-player's trembling final chord, and by sunrise every rival scout in town hears that your temper is not to be tested."];
      } },
    ],
  },
  {
    id: "w5_terrified_village_tribute", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Trembling Elders of the Outlying Hamlet",
    text: c => {
      const tier = sentimentTierSafe(c);
      const why = tier[3] <= -1
        ? `Whispered tales of your grim 江湖风评 (${tier[1]} · ${tier[2]}) have reached the outlying farms ahead of you.`
        : `Even with a measured 江湖风评 (${tier[1]} · ${tier[2]}), ordinary mortals tremble whenever a high-realm cultivator walks their clay lanes.`;
      return `${why} At dawn outside your inn in ${locName(c)}, three stooped village headmen set down red-lacquer trays piled with dried mountain herbs and knotted strings of copper and spirit-chips. "Please, Venerable Immortal," their eldest quavers, forehead brushing the flagstones. "Accept our hamlet's peace-tribute and let our roofs stand unharmed this year."`;
    },
    choices: [
      { label: "Lift the elders up, decline the tribute, and nail a protective ward to their gate", result: (c, rng, A) => {
        const loc = curLoc(c);
        shiftSentimentSafe(c, 18, loc); A.karma(16); dh(c, 4);
        shiftUnrestSafe(loc, -8); c.reputation = (c.reputation || 0) + 8;
        return ["You steady the old headman's trembling elbow and return every bundle untouched, pressing instead a vermilion beast-warding talisman into his palm. Word flies faster than wind through the valleys — reshaping your 江湖风评 toward warmth and trust."];
      } },
      { label: "Share one humble bowl of tea and pay honest spirit stones for their herbs (45 stones)", cond: c => (c.spiritStones || 0) >= 45, result: (c, rng, A) => {
        const loc = curLoc(c);
        const h = rng.randint(9, 15);
        A.stones(-45); A.herbs(h); shiftSentimentSafe(c, 12, loc); A.karma(8); shiftProsperitySafe(loc, 5);
        return [`"A fair trade keeps both immortal and mortal standing upright," you tell them gently, counting forty-five clean stones onto their tray for ${h} bundles of crisp mountain herbs. The elders walk home smiling for the first time in months.`];
      } },
      { label: "Sweep the lacquer trays into your storage pouch — awe keeps mortals orderly", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(85, 160);
        const h = rng.randint(6, 11);
        A.stones(s); A.herbs(h); shiftSentimentSafe(c, -16, loc); shiftProsperitySafe(loc, -6); A.karma(-16);
        return [`With a single sleeve-sweep, ${s} spirit stones' worth of offerings and ${h} bundles of herbs vanish into your pouch. The elders crawl backward off the steps in hushed relief, swearing never to cross your shadow again.`];
      } },
    ],
  },
  {
    id: "w5_righteous_inspector_audit", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Captain He of the Orthodox Law-Mirror Patrol",
    text: c => {
      const tier = sentimentTierSafe(c);
      return `Three orthodox patrol-inspectors in crane-embroidered coats bar the arched stone bridge of ${locName(c)}, a polished bronze Law-Mirror humming steadily in their captain's palm. "Halt, Fellow Daoist," Captain He calls crisply. "Our prefecture ledgers record your local 江湖风评 as 「${tier[1]} · ${tier[2]}」. With unrest stirring across the realm, the Righteous Alliance orders an open audit of every roaming expert passing this gate."`;
    },
    choices: [
      { label: "Step calmly before the bronze Law-Mirror and let your deeds stand open", result: (c, rng, A) => {
        const loc = curLoc(c);
        if ((c.karma || 0) >= 10 || locSentimentOf(c, loc) >= 15) {
          const s = rng.randint(60, 120);
          shiftSentimentSafe(c, 12, loc); c.reputation = (c.reputation || 0) + 12; A.karma(10); A.stones(s);
          return [`Clear golden light chimes across the bronze mirror! Captain He's stern face relaxes into genuine courtesy as he stamps your travel pass and presents an orthodox commendation stipend of ${s} spirit stones.`];
        }
        shiftSentimentSafe(c, 5, loc); A.karma(6); dh(c, 2);
        return ["Grey ripples swirl briefly in the mirror before settling to clear brass. Finding no fresh blood-debt upon your sleeves, Captain He gives a curt nod and steps aside from the bridge."];
      } },
      { label: "Refuse to be weighed like a common suspect and cross steel on the bridge", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Orthodox Patrol Inspector", A.power() * rng.uniform(0.84, 1.18), (c.realm + 1) * 12, "rogue"]) : ["Crane-robed swordsmen and bright qi collide along the bridge parapet."];
        if (fightWon(c, res)) {
          c.reputation = (c.reputation || 0) + 12; shiftSentimentSafe(c, -10, loc);
          A.stones(rng.randint(85, 165)); A.karma(-10);
          res.push("You flick the bronze mirror clean out of Captain He's grasp and stride unchallenged down the avenue while alarmed clerks scatter for cover.");
        } else if (c.alive) {
          A.heal(-9); shiftSentimentSafe(c, -6, loc);
          res.push("Their three-man formation presses you cleanly off the bridge arch; you vault over the canal with bruised ribs and a sharp new entry in the prefectural ledger.");
        }
        return ["\"No bronze trinket decides where a free cultivator walks!\""].concat(res);
      } },
      { label: "Smooth their official pride with formal courtesy and six fine spirit-herbs (6 herbs)", cond: c => (c.herbs || 0) >= 6, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.herbs(-6); shiftSentimentSafe(c, 8, loc); cap(c, "charm", 2); c.reputation = (c.reputation || 0) + 5;
        return ["A polished classical greeting and a silk-wrapped gift of mountain herbs for the patrol's infirmary dissolve the tension in three breaths. Captain He bows low and clears the bridge with practiced grace."];
      } },
    ],
  },

  // --- F28 Era Steering & Heavenly Mandate (天时感应·改换纪元) ---
  {
    id: "w5_celestial_omen_altar", weight: 6, minRealm: 4, awakened: true, cooldown: 18,
    speaker: () => "The Turning Astrolabes of Heaven's Mandate",
    text: c => {
      const era = D.eraAt?.(c.era) || ["abundance", "Age of Abundance", "盛世"];
      return `Atop a wind-scoured stargazing terrace above ${locName(c)}, nine moss-rimmed bronze astrolabes have begun rotating without a single hand upon their gears. Overhead, the constellations of the current ${era[1]} (${era[2]}) shimmer abnormally bright — revealing a rare celestial fulcrum where a high-realm cultivator can nudge Heaven's tide itself (改天换地).`;
    },
    choices: [
      { label: "Align the astrolabes with the Grand Rite of Abundance (聚灵祈丰大典)", result: (c, rng, A) => {
        const loc = curLoc(c);
        nudgeEraSafe(c, "abundance", 32);
        A.karma(14); bumpArray(c, 4); bumpDaoInsight(c, 20);
        shiftProsperitySafe(loc, 8); shiftSentimentSafe(c, 10, loc);
        return ["Incense rises straight as a jade pillar while you turn the outer brass rings into resonant harmony with the earth's Spirit Veins (灵脉). Across the distant valleys, warm spring-qi swells noticeably — nudging the realm's Heavenly Mandate toward an Age of Abundance (盛世)."];
      } },
      { label: "Tune the upper star-rings toward the Immortal Dawn Invocation (仙道初开祭)", result: (c, rng, A) => {
        nudgeEraSafe(c, "dawn", 32);
        A.qi(0.42); bumpDaoInsight(c, 24); cap(c, "soul", 2); dh(c, 4);
        return ["Starlight pours down through the aligned bronze hoops like liquid silver, bathing your dantian in crisp upper-realm resonance. High above the clouds, nine white cranes wheel eastward — answering the pull of a Dawn of Ascension (飞升之兆)."];
      } },
      { label: "Watch the turning gears in quiet contemplation without forcing Heaven's hand", result: (c, rng, A) => {
        bumpDaoInsight(c, 22); cap(c, "comprehension", 3); dh(c, 5);
        return ["You fold your hands inside your sleeves and read the slow arithmetic of rising and falling ages until sunrise. Sometimes the highest wisdom of 改天换地 is knowing when to listen rather than command."];
      } },
    ],
  },
  {
    id: "w5_blood_moon_cultists", weight: 6, minRealm: 3, awakened: true, cooldown: 17,
    speaker: () => "Zealots of the Blood-Sky Eclipse",
    text: c => `Under a copper-red lunar eclipse outside ${locName(c)}, nine hooded zealots chant around an obsidian basin smeared with vermilion runes — enacting a jagged Blood-Sky Eclipse Ritual (血祭逆天阵) to crack the sky's karmic seals and drag the realm headlong into a Demon Tide (魔潮)!`,
    choices: [
      { label: "Shatter the obsidian blood-basin and scatter the cultists by steel", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Blood-Moon Ritualists", A.power() * rng.uniform(0.84, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Crimson talismans and bright qi shatter beneath the eclipsed moon."];
        if (fightWon(c, res)) {
          nudgeEraSafe(c, "abundance", 22); shiftUnrestSafe(loc, -12); shiftSentimentSafe(c, 14, loc);
          A.karma(22); c.reputation = (c.reputation || 0) + 14; A.stones(rng.randint(95, 185));
          res.push("Your final strike splits the obsidian basin clean in two! The copper shadow slips swiftly off the moon's rim, sparing the prefecture from a rising demonic omen.");
        } else if (c.alive) {
          A.heal(-10); shiftUnrestSafe(loc, 6);
          res.push("A lash of blood-lightning knocks you down the hillside gravel — though your raid snaps their ritual cadence early and leaves the cultists retreating into the pines.");
        }
        return ["\"This sky is not yours to bleed into darkness!\""].concat(res);
      } },
      { label: "Rewrite the altar's outer array-strokes to vent the dark qi harmlessly skyward", result: (c, rng, A) => {
        const loc = curLoc(c);
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 280) {
          bumpArray(c, 6); nudgeEraSafe(c, "dawn", 20); shiftUnrestSafe(loc, -10);
          A.karma(16); bumpDaoInsight(c, 18);
          return ["Slipping unseen around the outer cairns, you turn three key blood-glyphs back upon themselves! The dark vortex collapses in a silent pillar of clean moonlight, baffling the fleeing zealots and strengthening your Formation Mastery (+6)."];
        }
        A.heal(-7); bumpArray(c, 2); A.karma(6);
        return ["A jagged backlash chars your sleeve as you crack the outer rune-stone, spoiling their grand eclipse though bruising your palm in the rush."];
      } },
      { label: "Claim the blood-core yourself and drive the eclipse forward for demonic power", result: (c, rng, A) => {
        const loc = curLoc(c);
        nudgeEraSafe(c, "demontide", 38); A.qi(0.52); A.karma(-28);
        shiftUnrestSafe(loc, 14); shiftSentimentSafe(c, -18, loc); c.reputation = (c.reputation || 0) + 10;
        return ["The startled zealots drop to their knees as you step straight into their circle and drink the crimson moonlight dry! Fierce, intoxicating qi floods your dantian while cold dread washes down the hills toward the sleeping town."];
      } },
    ],
  },

  // --- F29 World Landmarks & Teleport Arrays (奇观筑造·跨界传送阵) ---
  {
    id: "w5_teleport_gate_pilgrims", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Pilgrims of the Starlight Gate",
    text: c => {
      const localGate = curLoc(c)?.landmark?.key === "teleport_array";
      const remoteGate = !localGate ? landmarksListOf(c).find(l => l.key === "teleport_array") : null;
      const gateDesc = localGate
        ? `Beneath the humming bronze arches of the Realm Teleportation Array (跨界传送阵) at ${locName(c)}`
        : remoteGate
          ? `Along a pilgrim road outside ${locName(c)} bound for the distant Realm Teleportation Array (跨界传送阵) at ${remoteGate.locName}`
          : `Around a half-buried ring of ancient starlight flagstones outside ${locName(c)} — the weathered plinth of an old Realm Teleportation Array (跨界传送阵)`;
      return `${gateDesc}, silver-blue spatial mist curls waist-high while traveling pilgrims, far-biome spice merchants, and wide-eyed young disciples gather with incense and fragments of star-iron, hoping a master of formations can steady the spatial pulse.`;
    },
    choices: [
      { label: "Calibrate the starlight runes so travelers cross ten thousand li in safety", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(70, 140);
        bumpArray(c, 5); shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 11, loc);
        A.stones(s); bumpDaoInsight(c, 16); unlockAchSafe("realm_architect");
        return [`Your fingertips trace seven silver spatial nodes until the portal mist hums smooth as silk. Joyful merchants step cleanly through the shimmering arc, leaving ${s} spirit stones in gratitude and spreading your reputation as a master of 跨界传送阵 (+5 Formation Mastery).`];
      } },
      { label: "Meditate inside the silver spatial ring to fathom the Dao of Distance", result: (c, rng, A) => {
        bumpDaoInsight(c, 26); cap(c, "comprehension", 2); A.qi(0.34); dh(c, 3);
        return ["Sitting motionless where two distant mountains fold together into a single footstep, you glimpse how ten thousand li shrink to an eyebrow's breadth inside the Great Dao — returning to ordinary air with gleaming eyes and deepened qi."];
      } },
      { label: "Collect a brisk transit levy and a chunk of Starfall Ore from the awed caravans", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(130, 220);
        A.stones(s); grantSpecSafe(c, "starfall_ore", 1); shiftSentimentSafe(c, -5, loc);
        return [`"A steady spatial gate is worth a year on the bandit roads," you remind the guild captains smoothly. They count out ${s} spirit stones and a palm-sized lump of Starfall Meteoric Ore without a single complaint.`];
      } },
    ],
  },
  {
    id: "w5_academy_scholars_discovery", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Dean Shen of the Cedar Archive",
    text: c => {
      const localAcad = curLoc(c)?.landmark?.key === "dao_academy";
      const remoteAcad = !localAcad ? landmarksListOf(c).find(l => l.key === "dao_academy") : null;
      const hallDesc = localAcad
        ? `Inside the cedar-scented archive of the Immortal Dao Academy (问道书院) at ${locName(c)}`
        : remoteAcad
          ? `At a visiting lecture pavilion in ${locName(c)} sent out by the Immortal Dao Academy (问道书院) of ${remoteAcad.locName}`
          : `Inside an ink-scented mountain lecture-hall in ${locName(c)} modeled on the legendary Immortal Dao Academies (问道书院)`;
      return `${hallDesc}, Dean Shen beckons you eagerly over a lamp-lit oak table. Unrolled between jade paperweights lies a freshly excavated foundation diagram showing how ancient architects linked Demon-Sealing Pagodas (镇魔宝塔) directly into regional Spirit Veins (灵脉) to quiet calamities for centuries.`;
    },
    choices: [
      { label: "Fund their translation and publish the diagram freely for all cultivators (75 stones)", cond: c => (c.spiritStones || 0) >= 75, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-75); bumpArray(c, 6); bumpDaoInsight(c, 24);
        shiftProsperitySafe(loc, 8); shiftSentimentSafe(c, 14, loc);
        A.karma(14); c.reputation = (c.reputation || 0) + 11;
        return ["Your seventy-five spirit stones pay for cedar woodblocks, ink-cakes, and courier slips across five prefectures. Within a year, every wandering array-scholar quotes the restored 镇魔宝塔 treatise — and credits your generosity on its frontispiece."];
      } },
      { label: "Sit beside Dean Shen until dawn deciphering the pagoda-sealing geometry", result: (c, rng, A) => {
        const loc = curLoc(c);
        bumpArray(c, 5); bumpDaoInsight(c, 20); cap(c, "comprehension", 2); shiftUnrestSafe(loc, -6);
        return ["By the third pot of bitter mountain tea, the archaic seven-tier ratios snap clear in your mind. You even adjust the courtyard's own small ward-stone before leaving, calming the air over the surrounding lanes (+5 Formation Mastery)."];
      } },
      { label: "Claim the original stone rubbing for your private study alone", result: (c, rng, A) => {
        const loc = curLoc(c);
        bumpDaoInsight(c, 26); grantSpecSafe(c, "cloud_jade", 1);
        shiftSentimentSafe(c, -8, loc); A.karma(-6);
        return ["You fold the priceless rubbing neatly into your sleeve alongside the jade paperweight holding its corner. Dean Shen watches in tight-lipped dismay, unable to contest a stronger cultivator's reach."];
      } },
    ],
  },

  // --- F30 Generational World History (沧海桑田·纪年传承) ---
  {
    id: "w5_ancient_monument_inscription", weight: 6, minRealm: 2, awakened: true, cooldown: 18,
    speaker: () => "Weathered Stele of Bygone Eras",
    text: c => {
      const leg = worldLegacyList(c)[0];
      const pastLine = leg && leg.summary
        ? `Through creeping moss, the deep chisel-strokes still recall a past era's living hand: "${leg.summary}" — signed by ${leg.builderName || "an elder of a vanished age"}.`
        : "Through creeping moss, deep chisel-strokes recount how a forgotten sovereign once turned a barren gorge into fertile spirit fields before vanishing beyond the clouds.";
      return `Half-buried in wild white plum-blossoms on a misty ridge above ${locName(c)} stands a twelve-foot granite monument worn smooth by centuries of rain — a silent witness to 沧海桑田 (seas turning into mulberry fields). ${pastLine}`;
    },
    choices: [
      { label: "Clear the moss, honor the ancient builder, and carve your own chapter below", result: (c, rng, A) => {
        const loc = curLoc(c);
        recordWorldLegacySafe(c, {
          kind: "monument",
          locName: locName(c),
          summary: `Restored the generational boundary stele overlooking ${locName(c)} and pledged its valleys to future eras.`,
        });
        bumpDaoInsight(c, 22); dh(c, 5); c.reputation = (c.reputation || 0) + 10;
        shiftSentimentSafe(c, 10, loc); A.karma(10);
        return ["You peel away decades of lichen with gentle sword-wind and add twelve crisp characters beside the older hand. Standing back in the drifting plum petals, you feel your single lifetime join a much longer river flowing across generations (沧海桑田)."];
      } },
      { label: "Trace the archaic chisel-strokes with spiritual sense to inherit their quiet Dao", result: (c, rng, A) => {
        A.qi(0.36); bumpDaoInsight(c, 24); cap(c, "soul", 2); cap(c, "comprehension", 2);
        return ["Every stroke still holds the unhurried breath of the hand that cut it centuries ago. Tracing the weathered characters from dusk till moonrise leaves your spiritual sense deeper, calmer, and noticeably stronger."];
      } },
      { label: "Topple the moss-grown stele and raise your own banner over the ridge", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(80, 150);
        recordWorldLegacySafe(c, {
          kind: "monument",
          locName: locName(c),
          summary: `Overturned an ancient stele above ${locName(c)} to proclaim a new era under ${c.name || "their"} sole banner.`,
        });
        c.reputation = (c.reputation || 0) + 14; dh(c, 3); shiftSentimentSafe(c, -9, loc);
        A.karma(-10); A.stones(s);
        return [`"Let the dead keep the dust; this age belongs to the living!" One palm-strike splits the old plinth, exposing a cache of ${s} forgotten foundation spirit stones tucked beneath its base while your own crest rises sharp against the twilight sky.`];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 5: THREE MULTI-TURN BRANCHING DIALOGUES
   * (地脉堪舆老道 · 灾城县令与遗老 · 盲目风云史官)
   * ========================================================================= */

  // 1. Eccentric Earth-Vein Geomancer debating who owns the realm's spirit veins (灵脉之争)
  {
    id: "dlg_w5_geomancer", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Old Master Shi — The Barefoot Earth-Vein Geomancer",
    text: c => {
      const loc = curLoc(c);
      return `Perched barefoot atop a rain-slick boundary stone overlooking ${locName(c)} sits a white-bearded eccentric in a patched hemp robe, cracking pine-nuts between his teeth while a dented brass luopan compass spins lazily on his knee. Without glancing up, he points a stained thumb down at the valley's shimmering Spirit Vein (灵脉 — ${veinLabelOf(loc)}). "Step lightly, young cultivator — you are standing square on the dragon's collarbone! Tell an old earth-listener before you cross my ridge: who truly owns the Spirit Veins coiled beneath this realm — the mortal towns whose rice and wells drink from them, or the immortals who ascend by draining them?"`;
    },
    choices: [
      { label: "\"The earth feeds mortals first — a cultivator who starves the valley poisons their own root.\"", result: () => ({
        speaker: "Old Master Shi — The Barefoot Earth-Vein Geomancer",
        text: "Old Master Shi spits a pine-shell into the mist and breaks into a wide, toothy grin. \"Fine sermon for a qi-drinker! Every orthodox patriarch preaches 'harmony with the soil' until a Nascent Soul bottleneck hits — then watch how fast they hammer siphons into the bedrock! Look down at that choked tributary spring below us. Will you prove your hand on real stone right now, or argue that grand wonders like a 问道书院 (Immortal Dao Academy) repay mortals better than untouched mud?\"",
        choices: [
          { label: "\"Climb down beside me and mend that choked vein right now — deeds beat speeches.\"", result: () => ({
            speaker: "Old Master Shi — The Barefoot Earth-Vein Geomancer",
            text: "Half an hour later, muddy to both shins in the cedar gully, you clear the collapsed shale together until cool emerald qi sings cleanly up through the gravel again. Old Master Shi wipes his brass compass on his sleeve, eyes twinkling with rare warmth. \"Clean hands and quiet breath — rarer than Dragon Jade! One reward before we part, young friend: shall we seal this vein deeper for the valley below, or shall I pass you my hidden three-needle geomancy stroke?\"",
            choices: [
              { label: "\"Seal the vein deeper so harvests and cultivators in this valley both flourish.\"", result: (c, rng, A) => {
                const loc = curLoc(c);
                const nextVein = reshapeVeinSafe(c, loc, 1);
                shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 15, loc);
                A.karma(14); bumpArray(c, 4); dh(c, 3);
                return [`Together you tap two polished river-stones into the seam. A gentle emerald wave ripples down the watershed, raising ${locName(c)}'s Spirit Vein (灵脉) to Grade ${nextVein}/5 while Old Master Shi vanishes whistling into the bamboo mist.`];
              } },
              { label: "\"Teach me the three-needle Dragon-Vein stroke so I can mend veins across the realm.\"", result: (c, rng, A) => {
                bumpArray(c, 7); bumpDaoInsight(c, 20); cap(c, "comprehension", 2);
                unlockAchSafe("vein_shaper");
                return ["Old Master Shi traces three brisk angles across your palm with a wet twig — revealing how mountain ridges breathe like living meridians (+7 Formation Mastery). \"Go on, then,\" he calls over his shoulder. \"Listen before you dig!\""];
              } },
            ],
          }) },
          { label: "\"Raise lasting wonders — a Dao Academy or Teleportation Array repays the land tenfold.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            bumpArray(c, 5); bumpDaoInsight(c, 18); shiftProsperitySafe(loc, 6);
            dh(c, 4); c.reputation = (c.reputation || 0) + 8;
            return ["The old geomancer nods slowly, his brass needle steadying due south. \"A bridge that outlives ten kings is no theft from the soil — provided the architect remembers whose feet walk across it.\" He tosses you a worn charcoal scroll of foundation ratios before ambling down the slope."];
          } },
        ],
      }) },
      { label: "\"The Great Dao favors the climber — veins belong to whoever can practice 改天换地.\"", result: () => ({
        speaker: "Old Master Shi — The Barefoot Earth-Vein Geomancer",
        text: "The brass needle on his knee snaps north with a crisp metallic ping. \"Ha! Honest as a landslide — cruel, perhaps, yet without a drop of hypocrite's oil! Half the legendary Dragon Veins (龙脉) of antiquity were pulled into existence by fierce sovereigns who bent mountains like willow switches. Then answer me straight, young architect: would you bind this ridge to endure across eras (沧海桑田), or drink its essence dry today while you still draw breath?\"",
        choices: [
          { label: "\"Bind the ley-lines to endure across eras — a true sovereign builds, never scavenges.\"", result: () => ({
            speaker: "Old Master Shi — The Barefoot Earth-Vein Geomancer",
            text: "Master Shi's eyes sharpen like cut flint. He points his brass compass at two buried outcrops along the cliffside: the northern dragon-jaw that anchors the entire watershed, and the southern pocket gleaming with raw spirit-jade. \"Then show your eye right now — lift the whole ridge's ley-line, or prize out the hidden jade core for your forge?\"",
            choices: [
              { label: "\"Strike the northern dragon-jaw to lift the whole ridge's Spirit Vein.\"", result: (c, rng, A) => {
                const loc = curLoc(c);
                const nextVein = reshapeVeinSafe(c, loc, 1);
                bumpArray(c, 6); c.reputation = (c.reputation || 0) + 10; dh(c, 4);
                recordWorldLegacySafe(c, {
                  kind: "vein",
                  veinGrade: nextVein,
                  locName: locName(c),
                  summary: `Struck the northern dragon-jaw above ${locName(c)}, elevating its Spirit Vein under Old Master Shi's witness.`,
                });
                return [`Your qi-infused heel drops squarely onto the northern granite shelf. The whole mountain answers with a low bronze hum, lifting ${locName(c)}'s Spirit Vein (灵脉) to Grade ${nextVein}/5! Old Master Shi laughs loudly and salutes you with his spinning compass.`];
              } },
              { label: "\"Harvest the crystallized jade core tucked under the southern shelf.\"", result: (c, rng, A) => {
                const s = rng.randint(100, 180);
                grantSpecSafe(c, "cloud_jade", 1); A.stones(s); bumpArray(c, 3);
                return [`One precise chisel-strike frees a luminous core of Cloudmarsh Spirit Jade alongside ${s} spirit stones' worth of crystal shards. "Pragmatic to the bone," Master Shi chuckles, tucking his compass back inside his sleeve.`];
              } },
            ],
          }) },
          { label: "\"Drain the stray vein-surge now — tomorrow belongs to whoever survives today.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            const s = rng.randint(60, 120);
            A.qi(0.42); reshapeVeinSafe(c, loc, -1); shiftSentimentSafe(c, -12, loc);
            A.karma(-14); A.stones(s);
            return ["You press both palms to the warm rock and draw a fierce rush of emerald qi straight into your dantian. Old Master Shi watches without anger — only a quiet, knowing sigh: \"So many climbers drink the well dry, then wonder why the desert follows them.\""];
          } },
        ],
      }) },
      { label: "\"Neither mortals nor immortals own the vein — we are only guests borrowing its warmth.\"", result: () => ({
        speaker: "Old Master Shi — The Barefoot Earth-Vein Geomancer",
        text: "For the first time, the spinning brass needle stops dead still. Old Master Shi sets his pine-nuts aside and rises to offer an unexpectedly deep, courtly bow. \"A guest! Ten thousand years of geomancers and sect elders, and scarcely three ever spoke that word without lying. Stay a cup of rain-water tea with an old fool — or let me mark a hidden spring on your map before dusk.\"",
        choices: [
          { label: "\"Share a quiet cup of rain-water tea and listen to the mountain's breath.\"", result: (c, rng, A) => {
            bumpArray(c, 5); bumpDaoInsight(c, 22); dh(c, 5); cap(c, "soul", 2);
            return ["Over chipped clay cups you speak of nothing at all while mist rolls silently over the valley floor. By sunset, the geometry of Heaven and Earth feels less like a riddle to conquer and more like an old song you already knew."];
          } },
          { label: "\"Mark the hidden spring so the townsfolk of this valley never go dry.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            const nextVein = reshapeVeinSafe(c, loc, 1);
            A.karma(12); shiftSentimentSafe(c, 13, loc); shiftProsperitySafe(loc, 7);
            return [`Master Shi sketches three brisk lines onto an oiled-paper map and hands it over with a wink. Following his strokes unblocks a sweet mountain artery — raising ${locName(c)}'s Spirit Vein (灵脉) to Grade ${nextVein}/5.`];
          } },
        ],
      }) },
    ],
  },

  // 2. Displaced Town Magistrate & Surviving Elders from a Calamity-Stricken Border Town (灾民陈情)
  {
    id: "dlg_w5_calamity_refugee", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Magistrate Wen & the Border-Town Elders",
    text: c => {
      const cal = calamityAtLoc(c);
      const calLabel = cal ? `${calamityMetaOf(cal.key).name} (${calamityMetaOf(cal.key).cn})` : "a creeping border catastrophe (天灾大劫)";
      return `Beneath a torn canvas awning outside ${locName(c)}, soot-streaked Magistrate Wen and two shivering grey-haired elders clutch a rain-warped census ledger. Behind them, forty refugee carts crowd the muddy verge. Seeing the luminous cultivation aura at your collar, Magistrate Wen steps forward with cracked dignity: "Immortal, forgive our dusty robes. Our border town stood four hundred years — until ${calLabel} broke across the eastern pass. The great sects shut their cloud-gates and played 合纵连横 while our wells turned bitter. Tell us plainly: do immortals still shelter mortals beneath a falling sky, or are we only chaff?"`;
    },
    choices: [
      { label: "\"Sit by the fire and show me your maps — I will not leave your valley to rot.\"", result: () => ({
        speaker: "Magistrate Wen & the Border-Town Elders",
        text: "A trembling elder woman unfolds a scorched charcoal chart across an overturned cart-wheel. One trembling finger taps a ruined hillside pavilion: \"There, Immortal! Our ancestors' small Demon-Sealing Pagoda (镇魔宝塔) cracked during the first tremor, letting the 天灾大劫 spill straight into our lanes. If a master of your realm marches back into the ash, our youths will haul stone behind you — or if you carry weight among the sects, your formal indictment could shame their elders out from behind their mountain wards.\"",
        choices: [
          { label: "\"Lead me straight to the cracked pagoda — I will face the calamity myself.\"", result: () => ({
            speaker: "Magistrate Wen & the Border-Town Elders",
            text: "Three days' hard march brings you to the smoking crest above their abandoned town. Ash swirls around the fractured foundation stones of the little Demon-Sealing Pagoda (镇魔宝塔), where dark miasma hisses upward like scalded steam. Magistrate Wen's bearers drop their sledges of quarried slate behind you, waiting for your decree: spend spirit stones to anchor a true sealing foundation, or drive the blight back through sheer qi and steel?",
            choices: [
              { label: "\"Anchor the shattered pagoda foundation with spirit stones and array-seals (80 stones).\"", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
                const loc = curLoc(c);
                const cal = calamityAtLoc(c, loc);
                A.stones(-80);
                const qLines = quellCalamitySafe(c, cal, rng, loc);
                bumpArray(c, 5); shiftUnrestSafe(loc, -14); shiftProsperitySafe(loc, 9);
                shiftSentimentSafe(c, 18, loc); A.karma(22); c.reputation = (c.reputation || 0) + 12;
                return ["Eighty spirit stones flare golden inside the mortared plinth! A warm chime rolls across the ash-grey valley as the restored 镇魔宝塔 ward snaps shut over the rift. Behind you, Magistrate Wen weeps openly as cool, clean rain begins to wash the blackened roofs.", ...qLines];
              } },
              { label: "\"Spare your coin for the refugees — I will scour this ridge with raw qi and steel!\"", result: (c, rng, A) => {
                const loc = curLoc(c);
                const cal = calamityAtLoc(c, loc);
                A.heal(-8);
                const qLines = quellCalamitySafe(c, cal, rng, loc);
                shiftUnrestSafe(loc, -12); shiftSentimentSafe(c, 16, loc);
                A.karma(18); c.reputation = (c.reputation || 0) + 12; dh(c, 4);
                return ["Lungfuls of bitter ash sear your throat as you stand atop the broken stone and cleave the swirling blight apart with unrelenting qi until dawn! Exhausted and soot-blackened, you descend to find forty refugee families kneeling along the road in silent gratitude.", ...qLines];
              } },
            ],
          }) },
          { label: "\"Draft an open indictment under my name to compel the neighboring sects to send relief.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            c.reputation = (c.reputation || 0) + 12; shiftUnrestSafe(loc, -9);
            shiftSentimentSafe(c, 13, loc); A.karma(14); dh(c, 3);
            return ["You press your cultivation seal onto bold vermilion paper and send mounted couriers straight to three sect mountain gates. Within a fortnight, shamed elders dispatch healing wagons and outer-disciple wards to the border pass — and the whole prefecture hears whose name moved them."];
          } },
        ],
      }) },
      { label: "\"Pity does not seal a rift. What relics or spirit-ore remain buried in your abandoned town?\"", result: () => ({
        speaker: "Magistrate Wen & the Border-Town Elders",
        text: "Magistrate Wen's shoulders stiffen in quiet grief, yet a gaunt elder grips his sleeve and whispers desperately: \"Beneath our collapsed tax-granary lies a sealed iron cellar — old spirit stones and dark meteoric ore left from a vanished dynasty. Take the cellar if you must, Immortal! Only swear you will clear the eastern ford so our children reach safe ground first.\"",
        choices: [
          { label: "\"Agreed — I escort your families past the ash-fog, and claim the sealed vault as my fee.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            const s = rng.randint(120, 210);
            A.stones(s); grantSpecSafe(c, "abyss_iron", 1);
            shiftUnrestSafe(loc, -6); shiftSentimentSafe(c, 5, loc); A.karma(3);
            return [`A hard bargain, kept to the letter: you sweep roaming fiends off the eastern ford until the last ox-cart crosses safely, then pry open the soot-choked cellar for ${s} spirit stones and a heavy bar of Abyssal Blood-Iron.`];
          } },
          { label: "\"Keep your oaths — I will harvest the empty ruins myself before scavengers arrive.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            const s = rng.randint(150, 260);
            const h = rng.randint(6, 12);
            A.stones(s); A.herbs(h); shiftSentimentSafe(c, -18, loc); A.karma(-20); shiftUnrestSafe(loc, 6);
            return [`You ride straight past the muddy refugee carts into the deserted market square and empty the hidden cellar unopposed (${s} spirit stones, ${h} spirit herbs). Behind you, dark rumors of your coldness travel faster than the smoke.`];
          } },
        ],
      }) },
      { label: "\"Press travel silver and herbs into their palms — I cannot mend every sky, yet you will live.\"", result: () => ({
        speaker: "Magistrate Wen & the Border-Town Elders",
        text: "Magistrate Wen bows until his silver-streaked braid brushes the wet mud. \"A warm coat in winter is worth ten grand vows in spring,\" he murmurs, lifting a weathered bamboo scroll of local histories from his sash. \"Take our town's annals, Immortal — or bid us carry word of safe roads to other scattered parishes.\"",
        choices: [
          { label: "\"Accept the town's tattered annals so their four centuries are not forgotten.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            bumpDaoInsight(c, 18); cap(c, "comprehension", 2); A.karma(11); shiftSentimentSafe(c, 10, loc);
            return ["Between dry grain-tallies and flood-marks, the humble chronicle preserves three forgotten spirit-vein bearings and a quiet lesson in mortal endurance — enriching both your insight and your Dao Heart."];
          } },
          { label: "\"Keep your annals and guide other fleeing families toward the safe trade crossings.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            shiftProsperitySafe(loc, 6); shiftSentimentSafe(c, 13, loc);
            c.reputation = (c.reputation || 0) + 8; A.karma(13);
            return ["Magistrate Wen straightens with renewed purpose. Over the next season his scouts turn chaos along the highway into orderly columns of settlers — bringing steady hands and warm praise for your name into the prefecture."];
          } },
        ],
      }) },
    ],
  },

  // 3. Blind Chronicler of the Realm Annals recounting the player's deeds, sentiment & landmarks (风云史官)
  {
    id: "dlg_w5_wandering_chronicler", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Blind Master Qin — Chronicler of the Realm Annals",
    text: c => {
      const ep = activeEpithetTitle(c);
      const tier = sentimentTierSafe(c);
      const lms = landmarksListOf(c);
      const legs = worldLegacyList(c);
      const lmNote = lms.length
        ? ` Even ten valleys away, travelers speak of the ${lms[0].meta.name} (${lms[0].meta.cn}) standing proud upon the map.`
        : (legs.length ? ` Older ballads still echo the monuments of bygone eras left in the soil.` : " Every tavern waits to see whether your hands will raise lasting wonders — a 跨界传送阵, a 问道书院, or a 镇魔宝塔 — before your road ends.");
      return `Red paper lanterns sway over the river-ferry pier of ${locName(c)}. Seated beside a cedar box of polished jade slips, a blind old scholar taps his bamboo cane twice against the damp planks as you approach. "Stop your sandals, Fellow Daoist — I know a cultivator's tread by how the water stills beneath the pilings! Across seven counties, storytellers ink your name, 「${ep}」, into the Realm Annals. Here in ${locName(c)}, the 江湖风评 calls you 「${tier[1]} · ${tier[2]}」.${lmNote} Tell an old blind scribe: when seas turn to mulberry fields (沧海桑田) and our bones are dust, what line do you want carved beneath your name?"`;
    },
    choices: [
      { label: "\"Write that I practiced 改天换地 — reshaping Heaven and Earth so the realm stood richer after me.\"", result: () => ({
        speaker: "Blind Master Qin — Chronicler of the Realm Annals",
        text: "Master Qin turns his sightless eyes smiling toward the drifting lantern-smoke and clicks open his lacquer box. \"Wonders outlast swords! Mortals forget who won a bitter duel in fifty winters, yet they step through a 跨界传送阵, study inside a 问道书院, and sleep safe beneath a 镇魔宝塔 for ten centuries! Still, rivals always whisper that great builders chase only vanity. How shall the Annals answer them?\"",
        choices: [
          { label: "\"Let honest stone speak — record both my triumphs and my scars without lacquer.\"", result: () => ({
            speaker: "Blind Master Qin — Chronicler of the Realm Annals",
            text: "Master Qin lifts a slender jade stylus, his brow rising in crisp delight. \"An unvarnished chronicle — the rarest scroll in the Nine Heavens! Name the first chapter you wish me to set in permanent ink tonight: your guardianship of the land's Spirit Veins and towns, or the Dao insights you would pass down to future academy scholars?\"",
            choices: [
              { label: "\"Inscribe my stewardship of this prefecture's Spirit Veins and mortal towns.\"", result: (c, rng, A) => {
                const loc = curLoc(c);
                recordWorldLegacySafe(c, {
                  kind: "chronicle",
                  locName: locName(c),
                  summary: `Recorded in Blind Master Qin's Realm Annals as a steadfast guardian of ${locName(c)}'s valleys and veins.`,
                });
                shiftSentimentSafe(c, 15, loc); c.reputation = (c.reputation || 0) + 12; dh(c, 5); A.karma(10);
                return ["The jade stylus glides softly across oiled silk. Within two seasons, traveling minstrels carry that steady, unboastful chapter through every wine-house in the prefecture — warming your 江湖风评 and steadying your Dao Heart."];
              } },
              { label: "\"Inscribe my hard-won Dao insights so future scholars of the Dao Academy read them.\"", result: (c, rng, A) => {
                recordWorldLegacySafe(c, {
                  kind: "chronicle",
                  locName: locName(c),
                  summary: `Bequeathed lucid cultivation commentaries to the Realm Annals for future scholars of the Immortal Dao Academy (问道书院).`,
                });
                bumpDaoInsight(c, 26); cap(c, "comprehension", 2); c.reputation = (c.reputation || 0) + 10;
                unlockAchSafe("dao_preacher");
                return ["Speaking your clearest insights aloud while Master Qin sets each character in flowing script sharpens your own understanding like whetstone on steel — leaving a lasting beacon for scholars yet unborn."];
              } },
            ],
          }) },
          { label: "\"Fund your traveling scribes so honest histories outrun sect propaganda (60 stones).\"", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
            const loc = curLoc(c);
            A.stones(-60); shiftSentimentSafe(c, 16, loc); c.reputation = (c.reputation || 0) + 15;
            A.karma(12); bumpDaoInsight(c, 14);
            return ["Master Qin weighs the silk purse with a delighted laugh. \"Sixty stones buys ink, oil-paper, and river-passage for twelve honest clerks!\" Before winter, lucid broadsheets of the Realm Annals circulate across every market square, elevating your name cleanly above rumor."];
          } },
        ],
      }) },
      { label: "\"Write that I bowed to neither orthodox courts nor demonic tides — my Dao answered only to me.\"", result: () => ({
        speaker: "Blind Master Qin — Chronicler of the Realm Annals",
        text: "The blind chronicler bursts into a dry, appreciative chuckle, rapping his bamboo cane twice against the pier. \"Ah, the defiant verses! Tavern youths pound the tables over those, and sect elders grind their teeth into dust! Say the word, Fellow Daoist: shall I send a fierce ballad ringing across the border roads to make rivals think twice — or trade you a suppressed chapter from my box about a forgotten elder of a vanished era?\"",
        choices: [
          { label: "\"Sing it loud along the frontier — let every sect weigh my name twice before crossing me.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            c.reputation = (c.reputation || 0) + 16; dh(c, 4); shiftSentimentSafe(c, -4, loc); cap(c, "soul", 2);
            return ["Within a month, your fierce ballad echoes from frontier watchtowers to city wine-houses. Some merchants step aside nervously as you pass, while bold challengers and proud sect scouts alike measure their steps with sudden caution."];
          } },
          { label: "\"Trade me that suppressed chapter — the living always learn sharpest from the dead.\"", result: (c, rng, A) => {
            bumpDaoInsight(c, 26); A.qi(0.32); cap(c, "comprehension", 2);
            return ["Master Qin slides out a yellowed cedar slip sealed with cracked black wax. Reading how an ancient renegade weathered three sect coalitions and a Spiritual Drought unlocks a surge of crisp comprehension inside your sea of consciousness."];
          } },
        ],
      }) },
      { label: "\"Leave my name off your jade slips, Master Qin — a quiet road outlives a loud monument.\"", result: () => ({
        speaker: "Blind Master Qin — Chronicler of the Realm Annals",
        text: "Master Qin lowers his bamboo cane slowly across his knees, his smile turning gentle and unexpectedly solemn. \"To climb past mortal years and still ask to step out of the mirror — that is the hardest stillness of all. Before the ferry bell rings, share a quiet cup of river-mist tea with me, or let me use this blank jade slip to record an unsung mortal hero of this town instead.\"",
        choices: [
          { label: "\"Share the cup of river-mist tea and watch the lanterns drift downstream.\"", result: (c, rng, A) => {
            dh(c, 6); cap(c, "soul", 2); bumpDaoInsight(c, 20);
            const w = satisfyWallSafe(c, "karmic_closure");
            return ["Neither of you mentions sects, empires, or ascension while the night river slides past the pilings. When you rise at moonset, your Dao Heart sits light and unshakable as deep mountain water.", ...w];
          } },
          { label: "\"Carve the story of a humble mortal midwife or ferryman of this town in my place.\"", result: (c, rng, A) => {
            const loc = curLoc(c);
            A.karma(15); shiftSentimentSafe(c, 13, loc); A.happy(8); dh(c, 3);
            return ["Master Qin laughs softly through wet eyes and begins inscribing the quiet courage of an old river-ferryman who saved twenty flood-stranded families. When the locals hear who gave up their own chapter in the Annals, warm reverence follows your footsteps across the prefecture."];
          } },
        ],
      }) },
    ],
  },

  /* =========================================================================
   * WAVE 5: TWO MULTI-STAGE SAGAS (改天换地 · 末法天灾)
   * ========================================================================= */

  // — Saga 1: Architect of Heaven and Earth (改天换地) — binding fractured
  //   regional spirit veins into a grand ley-line anchor or draining it for ascension.
  {
    id: "world_shaper_start", arc: true, weight: 8, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "world_shaper") === 0,
    speaker: () => "Tremor of the Nine-Peak Ley-Line",
    text: c => `At twilight above ${locName(c)}, the mountain ridge groans like a waking bronze bell. Where three dry ravines meet, cracks of blinding emerald light split the shale — exposing three severed regional Spirit Veins (灵脉) bleeding luminous qi uselessly into barren wind while mortal terraces below parch in thin air. A sudden, majestic vision strikes your sea of consciousness: a mortal endures the world, an ordinary cultivator borrows from it, yet a true sovereign practices 改天换地 — reshaping Heaven and Earth itself!`,
    choices: [
      { label: "Drive nine geomantic survey-stakes along the ridge to chart a grand Ley-Line Anchor", result: (c, rng, A) => {
        bumpArray(c, 5); cap(c, "comprehension", 2);
        arcSet(c, "world_shaper", 1, { path: "architect", anchorLoc: curLoc(c)?.id ?? 0 });
        return ["By starlight you pace every fault-line until the fractured arteries align cleanly inside your mind's eye like strokes of a grand calligraphy scroll. (Architect of Heaven and Earth begins: prepare the grand ley-line convergence.)"];
      } },
      { label: "Commission master stone-wrights and earth-smiths to cut foundation plinths (90 stones)", cond: c => (c.spiritStones || 0) >= 90, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-90); shiftProsperitySafe(loc, 8); shiftSentimentSafe(c, 11, loc);
        arcSet(c, "world_shaper", 1, { path: "patron", anchorLoc: loc?.id ?? 0 });
        return ["Your spirit stones summon quarry-captains and formation-masons from three counties. Soon heavy granite blocks line the gorge rim, ready to cradle a wonder that will outlast dynasties. (Architect of Heaven and Earth begins: lay the monument plinths.)"];
      } },
      { label: "Trace the broken veins toward their subterranean core to siphon them for your own climb", result: (c, rng, A) => {
        A.qi(0.3); A.karma(-6);
        arcSet(c, "world_shaper", 1, { path: "siphon", anchorLoc: curLoc(c)?.id ?? 0 });
        return ["Why mend mountains for strangers when three wounded Spirit Veins (灵脉) lie ripe for a single ruthless furnace? You mark the deepest pressure-seam in secret ink. (Architect of Heaven and Earth begins: claim the dragon-vein core.)"];
      } },
      { label: "Leave the fractured veins to settle naturally — meddling with dragon-bones invites ruin", result: (c, rng, A) => {
        arcSet(c, "world_shaper", 99); dh(c, 3);
        return ["You step back from the glowing cleft and let the mountain keep its own counsel. Over the following seasons the crevices slowly silt shut under autumn rain."];
      } },
    ],
  },
  {
    id: "world_shaper_trial", arc: true, weight: 23, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "world_shaper") === 1 && arcYears(c, "world_shaper") >= 2,
    speaker: () => "Rival Sect Geomancers at the Ley-Trench",
    text: c => {
      const p = arcOf(c, "world_shaper")?.path;
      const hint = p === "architect"
        ? " Thanks to your earlier survey-stakes, you immediately spot the unguarded fulcrum stone beneath their lead banner."
        : "";
      return `Two years of carving deep channels through living granite have sent tremors through every compass within a thousand li. Tonight at the glowing gorge outside ${locName(c)}, where the three Spirit Veins (灵脉) finally converge into a roaring emerald nexus, a dozen armed geomancers from rival sects drop out of the clouds — driving brass diversion-pikes into the trench to steal the rising vein toward their own mountain gates while the whole valley floor shudders!${hint}`;
    },
    choices: [
      { label: "Confront their chief geomancer blade-to-blade across the glowing ley-trench", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Rival Sect Chief Geomancer", A.power() * rng.uniform(0.86, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Emerald ley-qi and bright steel ring across the trembling gorge."];
        if (fightWon(c, res)) {
          arcSet(c, "world_shaper", 2, { edge: "valor" });
          c.reputation = (c.reputation || 0) + 12; A.stones(rng.randint(110, 210)); shiftSentimentSafe(c, 9, loc);
          res.push("You snap their lead bronze diversion-pike in two! The rival elders retreat swiftly up the mist-cloaked cliffs, conceding mastery of the convergence.");
        } else if (c.alive) {
          arcSet(c, "world_shaper", 2, { edge: "scarred" }); A.heal(-10);
          res.push("A sudden geyser of raw earth-qi hurls both sides apart — leaving your ribs bruised, yet blowing the rival geomancers' pikes clear off the ledge so the central altar remains yours.");
        }
        return ["\"This ley-line answers to my hands — pull your pikes or leave them in the mud!\""].concat(res);
      } },
      { label: "Weave an interlocking Nine-Trigram Array to lock the trembling bedrock in place", result: (c, rng, A) => {
        const loc = curLoc(c);
        if (rng.random() < 0.45 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 280) {
          bumpArray(c, 6); reshapeVeinSafe(c, loc, 1);
          arcSet(c, "world_shaper", 2, { edge: "array" });
          return ["Nine luminous trigrams snap shut across the canyon walls! The rival diversion-pikes rebound harmlessly from solid golden qi while the three Spirit Veins lock smoothly into a single humming channel (+6 Formation Mastery)."];
        }
        A.heal(-8); bumpArray(c, 3); arcSet(c, "world_shaper", 2, { edge: "scarred" });
        return ["Shattering bedrock bruises your forearms before the outer array-pins catch — ragged, scorched, yet sturdy enough to seal the rival geomancers outside the gorge."];
      } },
      { label: "Invoke 合纵连横 — invite local guilds and neighboring sects to share the outer tributaries", result: (c, rng, A) => {
        const loc = curLoc(c);
        shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 13, loc);
        A.karma(10); c.reputation = (c.reputation || 0) + 10;
        arcSet(c, "world_shaper", 2, { edge: "coalition" });
        return ["Rather than spilling blood over a trembling ridge, you toss brass branch-seals to the rival elders and guild stewards alike: you hold the sovereign heart of the convergence, while each neighbor draws a clean, measured tributary. Drawn swords slide back into sheaths in startled respect."];
      } },
    ],
  },
  {
    id: "world_shaper_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "world_shaper") === 2 && arcYears(c, "world_shaper") >= 2,
    speaker: () => "The Convergence of Heaven and Earth",
    text: c => `Dawn breaks pure gold across the completed stone amphitheater above ${locName(c)}. Beneath the polished obsidian altar, three emerald rivers of qi twist together into a true singing Dragon Vein (龙脉) — its pulse so clear that temple bells thirty li away chime without a wind. Every mason, scholar, and distant sect scout holds their breath: one final seal of 改天换地 decides what this region — and every generation across 沧海桑田 — will inherit from your hands.`,
    choices: [
      { label: "Crown the Dragon Vein with a Realm Teleportation Array (跨界传送阵) for all eras", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "world_shaper", 99);
        reshapeVeinSafe(c, loc, 2);
        const built = grantLandmarkSafe(c, "teleport_array", loc);
        const where = built.loc?.name || locName(c);
        unlockAchSafe("vein_shaper"); unlockAchSafe("realm_architect");
        shiftProsperitySafe(loc, 14); shiftUnrestSafe(loc, -12); shiftSentimentSafe(c, 22, loc);
        A.karma(24); bumpArray(c, 8); bumpDaoInsight(c, 32); c.reputation = (c.reputation || 0) + 18; dh(c, 6);
        A.note(`Bound three fractured Spirit Veins and raised a Realm Teleportation Array (跨界传送阵) at ${where} (改天换地).`);
        const siteNote = built.installed
          ? (built.relocated ? ` Because ${locName(c)} already bears a monument, the converging vein channels its portal plinth smoothly into neighboring ${where}.` : "")
          : " Every mountain terrace in this realm already bears a monument, so the converging vein pours pure starlight directly into your Dao insight (+20 insight).";
        if (!built.installed) bumpDaoInsight(c, 20);
        return [`Silver starlight ignites along every carved ring as the converging Dragon Vein lifts the newly minted Realm Teleportation Array (跨界传送阵) into singing life! Across ${where}, barren hills flush green and pilgrims kneel beneath the humming portal arch — a monument built to outlast empires across 沧海桑田.${siteNote}`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Anchor the ley-line beneath an Immortal Dao Academy (问道书院) to enlighten future ages", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "world_shaper", 99);
        reshapeVeinSafe(c, loc, 1);
        const built = grantLandmarkSafe(c, "dao_academy", loc);
        const where = built.loc?.name || locName(c);
        unlockAchSafe("vein_shaper"); unlockAchSafe("realm_architect"); unlockAchSafe("dao_preacher");
        shiftProsperitySafe(loc, 12); shiftUnrestSafe(loc, -10); shiftSentimentSafe(c, 20, loc);
        A.karma(22); bumpDaoInsight(c, 40); cap(c, "comprehension", 3); c.reputation = (c.reputation || 0) + 16; dh(c, 6);
        A.note(`Anchored a nourished Dragon Vein beneath a newly founded Immortal Dao Academy (问道书院) at ${where} (改天换地).`);
        const siteNote = built.installed
          ? (built.relocated ? ` With ${locName(c)}'s crest already crowned, the academy's cedar halls rise upon the sister ridge of ${where}.` : "")
          : " Every peak already hosts a grand monument, so scholars gather around your open-air stone terrace instead.";
        return [`Golden mist curls through newly raised cedar lecture-halls as the Dragon Vein settles gently beneath the courtyard lotus-pool of your Immortal Dao Academy (问道书院) at ${where}! Before the year turns, bright young seekers from five biomes climb the steps to study the Dao beneath your monument.${siteNote}`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Invert the grand altar and drain the entire Dragon Vein directly into your dantian", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "world_shaper", 99);
        reshapeVeinSafe(c, loc, -2);
        unlockAchSafe("vein_shaper");
        A.qi(1.35); addBodyTemperSafe(c, 160); bumpDaoInsight(c, 30); cap(c, "soul", 3);
        shiftProsperitySafe(loc, -14); shiftUnrestSafe(loc, 14); shiftSentimentSafe(c, -24, loc);
        A.karma(-30); c.reputation = (c.reputation || 0) + 18;
        recordWorldLegacySafe(c, {
          kind: "vein",
          veinGrade: 1,
          locName: locName(c),
          summary: `Drained the converged Dragon Vein of ${locName(c)} dry in a single heaven-defying surge of personal ascension.`,
        });
        A.note(`Drained the Nine-Peak Dragon Vein dry for supreme personal ascension at ${locName(c)} (改天换地).`);
        return ["You slam your palm downward and reverse every carved glyph on the obsidian altar! A blinding emerald pillar roars straight up into your meridians, tempering marrow and vaulting your cultivation forward in breathtaking power — while the grass on ten surrounding peaks withers grey as winter ash and horrified scouts gallop away shouting your dreaded name.", ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
    ],
  },

  // — Saga 2: The Falling Sky Calamity (末法天灾) — an awakening regional catastrophe
  //   threatening sects and mortals: unite rivals, sacrifice treasure to mend the sky, or exploit the chaos.
  {
    id: "calamity_tide_start", arc: true, weight: 8, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "calamity_tide") === 0,
    speaker: () => "The Cracking Firmament",
    text: c => `Without a single thundercloud in the noon heavens, the sky above ${locName(c)} splits with the dry shriek of cracked porcelain. A jagged crimson wound — the dawn of 末法天灾 (The Falling Sky Calamity, a realm-shaking 天灾大劫) — bleeds cold ash and abyssal wind across five prefectures. Spirit wells boil murky red, cranes drop silent from the pines, and frantic couriers gallop between great sects whose elders already argue behind closed gates about abandoning the outer valleys.`,
    choices: [
      { label: "Ride out with war-banners to summon rival sects into a joint defense (合纵连横)", result: (c, rng, A) => {
        const loc = curLoc(c);
        spawnCalamitySafe(c, "abyssal_rift", loc);
        c.reputation = (c.reputation || 0) + 10; A.karma(12); shiftSentimentSafe(c, 12, loc);
        arcSet(c, "calamity_tide", 1, { path: "coalition", calLoc: loc?.id ?? 0, calKey: "abyssal_rift" });
        return ["You dispatch swift jade tallies to every banner within a thousand li, warning that a falling sky spares neither orthodox palace nor hidden grotto. (The Falling Sky Calamity begins: rally the fractured realm.)"];
      } },
      { label: "Survey the ash-fall and draft an emergency Demon-Sealing Pagoda (镇魔宝塔) array", result: (c, rng, A) => {
        const loc = curLoc(c);
        spawnCalamitySafe(c, "abyssal_rift", loc);
        bumpArray(c, 5); bumpDaoInsight(c, 16);
        arcSet(c, "calamity_tide", 1, { path: "array", calLoc: loc?.id ?? 0, calKey: "abyssal_rift" });
        return ["Ignoring the panic in the square, you catch falling red cinders in a bronze basin and map the exact harmonic crack tearing open the upper firmament. (The Falling Sky Calamity begins: design the sky-sealing array.)"];
      } },
      { label: "Track where the dying sky drops star-iron and unguarded sect vaults — chaos crowns the bold", result: (c, rng, A) => {
        const loc = curLoc(c);
        spawnCalamitySafe(c, "abyssal_rift", loc);
        A.karma(-10); grantSpecSafe(c, "abyss_iron", 1);
        arcSet(c, "calamity_tide", 1, { path: "exploit", calLoc: loc?.id ?? 0, calKey: "abyssal_rift" });
        return ["While timid elders barricade their storerooms, you pocket a smoking lump of sky-dropped blood-iron and chart every weakening ward across the frontier. (The Falling Sky Calamity begins: profit from the storm.)"];
      } },
      { label: "Seal your own cave-abode behind thick shutters and wait out the dark years alone", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "calamity_tide", 99); dh(c, 2); shiftSentimentSafe(c, -6, loc);
        return ["You bolt your mountain door and let the distant cries fade behind thick stone. Months later the worst ash-squalls drift east, leaving scarred valleys you chose not to witness."];
      } },
    ],
  },
  {
    id: "calamity_tide_trial", arc: true, weight: 23, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "calamity_tide") === 1 && arcYears(c, "calamity_tide") >= 2,
    speaker: () => "Harbinger of the Falling Sky Tide",
    text: c => {
      const p = arcOf(c, "calamity_tide")?.path;
      const pNote = p === "coalition"
        ? " Thanks to your earlier summons, two proud rival sect contingents have arrived at the pass — yet neither master will strike first while the other watches their back!"
        : " Two rival sect patrols stand frozen on opposite cliffs, paralyzed by distrust while the valley below screams.";
      return `Two harrowing years later, the crimson sky-wound above ${locName(c)} has widened into a howling gyre of blackened hail. At the broken northern gateway, weeping refugees huddle behind flickering lanterns as a towering Calamity-Tide Harbinger — woven from ruptured ley-qi and abyssal flame — descends through the sleet.${pNote}`;
    },
    choices: [
      { label: "Charge the Calamity Harbinger first to shame both rival sects into holding your flanks", result: (c, rng, A) => {
        const loc = curLoc(c);
        const res = A.fight ? A.fight(["Calamity-Tide Harbinger", A.power() * rng.uniform(0.88, 1.22), (c.realm + 1) * 13, "rogue"]) : ["Golden sword-light cleaves blackened hail beneath the cracking firmament."];
        if (fightWon(c, res)) {
          arcSet(c, "calamity_tide", 2, { edge: "united" });
          c.reputation = (c.reputation || 0) + 14; A.karma(16); shiftUnrestSafe(loc, -10);
          shiftSentimentSafe(c, 15, loc); A.stones(rng.randint(120, 220));
          res.push("When your blade splits the Harbinger's storm-core, roaring cheers erupt from both cliffs — rival banners surging down at last to stand shoulder-to-shoulder beneath your command!");
        } else if (c.alive) {
          arcSet(c, "calamity_tide", 2, { edge: "scarred" }); A.heal(-11);
          res.push("Black lightning slams you skidding across the mud, yet your fearless charge breaks the sects' paralysis — their combined volley drives the Harbinger reeling back toward the upper rift.");
        }
        return ["\"Watch if you dare, elders — or fight beside me while a realm still stands!\""].concat(res);
      } },
      { label: "Drive your formation flags into the mud to link both sects' shields into one grand wall", result: (c, rng, A) => {
        const loc = curLoc(c);
        if (rng.random() < 0.45 + (c.arraySkill || 0) / 135 + (c.charm || 0) / 280) {
          bumpArray(c, 6); shiftUnrestSafe(loc, -10); shiftSentimentSafe(c, 13, loc); A.karma(14);
          arcSet(c, "calamity_tide", 2, { edge: "shield" });
          return ["Seven bronze flags hum in bright resonance, weaving two clashing sect barriers into a single dome of clear amber light! The Harbinger's hail-storm shatters harmlessly overhead while thousands of refugees escape cleanly down the valley road."];
        }
        A.heal(-8); bumpArray(c, 3); arcSet(c, "calamity_tide", 2, { edge: "scarred" });
        return ["The linked barrier buckles under a roaring thunderbolt, bruising your chest before holding just long enough for the refugee carts to clear the pass."];
      } },
      { label: "Slip behind the storm-front to harvest condensed chaos-shards while the sects bleed", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(130, 230);
        A.qi(0.4); A.stones(s); A.karma(-18); shiftSentimentSafe(c, -15, loc);
        arcSet(c, "calamity_tide", 2, { edge: "harvest" });
        return [`While orthodox banners clash desperately in the mud, you glide through the blind eye of the vortex and sweep up ${s} spirit stones' worth of condensed chaos-jade — preparing for the final opening of the sky-rift.`];
      } },
    ],
  },
  {
    id: "calamity_tide_climax", arc: true, weight: 32, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "calamity_tide") === 2 && arcYears(c, "calamity_tide") >= 2,
    speaker: () => "Beneath the Torn Firmament",
    text: c => {
      const anchor = World.locById?.(c, arcOf(c, "calamity_tide")?.calLoc) || curLoc(c);
      return `The climax of 末法天灾 arrives under a sky bruised violet and gold. Directly above the high terrace of ${anchor?.name || locName(c)}, the Falling Sky Rift roars loud enough to crack temple pillars across three counties. Bloodied sect masters stand breathless on opposite crags, mortal families clutch paper lanterns in the dark valleys below, and the very Heavenly Mandate of the era shudders on a knife-edge. How do you answer the falling sky?`;
    },
    choices: [
      { label: "Unite the rival sects (合纵连横) and raise a Demon-Sealing Pagoda (镇魔宝塔) to seal the rift", result: (c, rng, A) => {
        const arcData = arcOf(c, "calamity_tide") || {};
        const loc = World.locById?.(c, arcData.calLoc) || curLoc(c);
        const siteName = loc?.name || locName(c);
        arcSet(c, "calamity_tide", 99);
        const qLines = quellCalamitySafe(c, calamityAtLoc(c, loc), rng, loc);
        const built = grantLandmarkSafe(c, "seal_pagoda", loc);
        unlockAchSafe("calamity_breaker"); unlockAchSafe("realm_architect");
        nudgeEraSafe(c, "abundance", 38, rng);
        shiftUnrestSafe(loc, -20); shiftProsperitySafe(loc, 12); shiftSentimentSafe(c, 26, loc);
        A.karma(32); c.reputation = (c.reputation || 0) + 22; dh(c, 6); bumpDaoInsight(c, 34);
        A.note(`United rival sects and raised a Demon-Sealing Pagoda (镇魔宝塔) to end the Falling Sky Calamity at ${built.loc?.name || siteName} (末法天灾).`);
        return [`On your clear command, rival sect masters pour sword-qi and array-light simultaneously into your central plinth at ${siteName}! Tier by gleaming tier, a towering Demon-Sealing Pagoda (镇魔宝塔) locks its golden spire straight into the bleeding cloud-rift — snapping the firmament whole with a clap of clear sunrise bells across the cheering valleys!`, ...qLines, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Sacrifice treasure, stones, and blood-qi to weave a Sky-Mending Patch (150 stones)", cond: c => (c.spiritStones || 0) >= 150, result: (c, rng, A) => {
        const arcData = arcOf(c, "calamity_tide") || {};
        const loc = World.locById?.(c, arcData.calLoc) || curLoc(c);
        const siteName = loc?.name || locName(c);
        arcSet(c, "calamity_tide", 99);
        A.stones(-150); A.heal(-10);
        const qLines = quellCalamitySafe(c, calamityAtLoc(c, loc), rng, loc);
        unlockAchSafe("calamity_breaker");
        nudgeEraSafe(c, "dawn", 42, rng);
        shiftUnrestSafe(loc, -18); shiftProsperitySafe(loc, 14); shiftSentimentSafe(c, 28, loc);
        A.karma(38); dh(c, 8); bumpDaoInsight(c, 38); c.reputation = (c.reputation || 0) + 20;
        const w = satisfyWallSafe(c, "karmic_closure");
        recordWorldLegacySafe(c, {
          kind: "calamity",
          locName: siteName,
          summary: `Sacrificed immense treasure and blood-qi above ${locName(c)} to mend the Falling Sky Calamity (末法天灾).`,
        });
        A.note(`Sacrificed treasure and qi to mend the Falling Sky Calamity above ${locName(c)} (末法天灾).`);
        return ["One hundred and fifty refined spirit stones dissolve into five-colored celestial mist as you ascend alone into the roaring breach and stitch the torn sky shut with your own burning Dao! When you drop pale onto the terrace, pure golden sunlight breaks through the clouds and bells ring from every city in the realm.", ...qLines, ...w, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Stand alone at the summit and shatter the rift's storm-core with sheer Dao-will", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "calamity_tide", 99);
        A.heal(-12);
        const qLines = quellCalamitySafe(c, calamityAtLoc(c, loc), rng, loc);
        unlockAchSafe("calamity_breaker");
        shiftUnrestSafe(loc, -14); shiftProsperitySafe(loc, 8); shiftSentimentSafe(c, 20, loc);
        A.karma(24); c.reputation = (c.reputation || 0) + 20; bumpDaoInsight(c, 32); dh(c, 5);
        recordWorldLegacySafe(c, {
          kind: "calamity",
          locName: locName(c),
          summary: `Stood alone atop ${locName(c)} to cleave the core of the Falling Sky Calamity (末法天灾).`,
        });
        A.note(`Cleaved the Falling Sky Calamity alone atop ${locName(c)} (末法天灾).`);
        return ["You step past the stunned sect masters without a single word and drive your Dao straight into the screaming crimson eye! Lightning sears your shoulders, yet the rift collapses inward like shattered glass — leaving a silent, breathless sky and a legend whispered across ten prefectures.", ...qLines, ...maybeEpithetSafe(c, rng, { base: 0.4 })];
      } },
      { label: "Exploit the Falling Sky — drink the calamity's black tide into your own foundation", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(260, 420);
        arcSet(c, "calamity_tide", 99);
        A.qi(1.4); A.stones(s); grantSpecSafe(c, "starfall_ore", 1);
        nudgeEraSafe(c, "demontide", 45);
        shiftUnrestSafe(loc, 18); shiftProsperitySafe(loc, -14); shiftSentimentSafe(c, -30, loc);
        A.karma(-40); c.reputation = (c.reputation || 0) + 18;
        recordWorldLegacySafe(c, {
          kind: "calamity",
          locName: locName(c),
          summary: `Harvested the Falling Sky Calamity above ${locName(c)} for dark power, plunging the era toward a Demon Tide.`,
        });
        A.note(`Exploited the Falling Sky Calamity above ${locName(c)} to seize dark power and Starfall Ore (末法天灾).`);
        return [`While horrified sect masters cry out from the cliffs, you open a swirling dark vortex above your palms and siphon the calamity's condensed wrath straight into your dantian — emerging amidst smoking Starfall Ore and ${s} looted stones as the sky slowly closes over a terrified, broken frontier.`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 6: CELESTIAL DESTINY, DAOIST LINEAGES & UPPER NINE HEAVENS (F31-F40)
   * 28 reactive events (w6_*) · 3 multi-turn dialogues · 2 three-stage sagas
   * ========================================================================= */

  // --- F31 Constellations & Star-Chart Divination (星象命盘) ---
  {
    id: "w6_star_observatory", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Ancient Cliffside Star Observatory",
    text: c => {
      const con = currentConstellationSafe(c);
      return `High above the drifting pine-mists of ${locName(c)}, an abandoned cliffside Star Observatory (观星台) hums softly under the midnight vault. Its frost-rimmed jade astrolabe turns of its own accord, catching the silver gleam of 「${con.name} · ${con.cn}」 across weathered brass rings etched with forgotten Star-Chart Divination (星象命盘) scripts.`;
    },
    choices: [
      { label: "Feed spirit stones into the jade astrolabe to seal a Sky-Opening Omen (55 stones)", cond: c => (c.spiritStones || 0) >= 55, result: (c, rng, A) => {
        const con = currentConstellationSafe(c);
        A.stones(-55);
        const omen = setOmenSafe(c, "auspice_break");
        bumpArray(c, 4); bumpDaoInsight(c, 18); cap(c, "soul", 2);
        return [`Fifty-five spirit stones melt into pale starlight along the concentric jade rings! As 「${con.name} · ${con.cn}」 locks into zenith, a luminous 「${omen.name} · ${omen.cn}」 settles over your brow — steadying your next breakthrough and sharpening your spiritual sense (+4 Formation Mastery).`];
      } },
      { label: "Sit cross-legged beneath the spinning rings and chart the constellations by mind alone", result: (c, rng, A) => {
        const con = currentConstellationSafe(c);
        bumpDaoInsight(c, 22); cap(c, "comprehension", 2); dh(c, 3); shiftHazeSafe(c, -6, "starlit clarity");
        return [`Until the mountain ridges pale at dawn, you trace every orbital cadence of 「${con.name} · ${con.cn}」 in silent stillness. No mortal gold changes hands, yet a crisp celestial geometry unfolds inside your sea of consciousness.`];
      } },
      { label: "Pry loose a glowing star-crystal fused to the astrolabe's cracked fulcrum", result: (c, rng, A) => {
        const loc = curLoc(c);
        addStarCoresSafe(c, 1); A.karma(-6); shiftSentimentSafe(c, -4, loc);
        return ["With a quiet twist of sword-qi, you lift a humming Star-Core crystal straight out of the ancient brass housing! The astrolabe shudders to a halt behind you — a small sacrilege against forgotten stargazers, traded for tangible astral treasure (+1 Star-Core)."];
      } },
    ],
  },
  {
    id: "w6_purple_tenuity_omen", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Zenith of the Purple Tenuity Star",
    text: c => `Without a single cloud to veil the heavens above ${locName(c)}, the sovereign pole star — Purple Tenuity Imperial (紫微帝星) — flares royal violet across the midnight dome! Courtyard lanterns dim beside its radiance, temple bells chime unbidden, and wandering cultivators kneel along the tiled eaves sensing an imperial turning of Heavenly Destiny (星象命盘).`,
    choices: [
      { label: "Light three sticks of sandalwood and align your dantian to the sovereign starlight", result: (c, rng, A) => {
        const omen = setOmenSafe(c, "auspice_ward");
        A.qi(0.36); dh(c, 5); cap(c, "luck", 2); shiftHazeSafe(c, -8, "Purple Tenuity radiance");
        return [`Cool violet starlight descends like silk over your shoulders, sealing the 「${omen.name} · ${omen.cn}」 within your dantian. Your qi cycles effortlessly through every meridian while fortune warms quietly at your heels.`];
      } },
      { label: "Expound the auspicious omen aloud to calm the awed townsfolk and rogue cultivators", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(14); shiftSentimentSafe(c, 14, loc); c.reputation = (c.reputation || 0) + 12;
        bumpDaoInsight(c, 16);
        return ["Standing on the stone terrace bathed in imperial star-glow, you read the turning constellations in clear, unhurried phrases. Fear dissolves into quiet wonder across the square, and both mortals and wandering cultivators remember whose calm voice greeted the Purple Tenuity Star."];
      } },
      { label: "Sweep the upper star-current into an empty spirit-jade bottle to condense astral essence", result: (c, rng, A) => {
        addStarCoresSafe(c, 1); A.qi(0.2); cap(c, "soul", 1);
        return ["Raising a palm toward the zenith, you funnel drifting ribbons of purple star-mist into a glittering bead of condensed astral light — solidifying a crisp Celestial Star-Core (+1 Star-Core) before the pole star settles back to its quiet brilliance."];
      } },
    ],
  },
  {
    id: "w6_eclipse_whisper", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Shadow of the Void-Devouring Eclipse",
    text: c => `A dark copper halo swallows the bright moon above ${locName(c)} — the dreaded sign of the Void-Devouring Eclipse (蚀天虚星). Mountain crows fall silent in the cedars, shadows stretch sharp as drawn sabers, and across the upper sky faint streaks of falling fire begin tearing loose from the firmament.`,
    choices: [
      { label: "Trace the eclipse's darkened rim to pinpoint where a Starfall Meteor is about to strike", result: (c, rng, A) => {
        const loc = curLoc(c);
        spawnStarfallSafe(c, rng, loc);
        addStarCoresSafe(c, 1); bumpArray(c, 4); bumpDaoInsight(c, 16);
        return [`Ignoring the chill mist, you measure three bright arcs slicing across the eclipsed sky and run the ridge-line to catch a sizzling fragment before rival scouts arrive (+1 Star-Core), while marking a fresh Starfall Crater near ${locName(c)}!`];
      } },
      { label: "Seal your sea of consciousness beneath a Clear-Heart Star mantra until the moon clears", result: (c, rng, A) => {
        const omen = setOmenSafe(c, "auspice_calm");
        dh(c, 5); cap(c, "soul", 2);
        return [`Breathing slow as winter water, you trace the 「${omen.name} · ${omen.cn}」 across your brow. Dark whispers sliding off the eclipse recoil harmlessly from your still spirit, purging Heart-Demon Haze and leaving your Dao Heart translucent.`];
      } },
      { label: "Drink the cold void-qi bleeding from the eclipsed moon directly into your meridians", result: (c, rng, A) => {
        A.qi(0.5); cap(c, "comprehension", 2); shiftHazeSafe(c, 14, "Void-Eclipse siphon"); A.karma(-6);
        return ["You throw back your sleeves and draw a razor-cold torrent of void-eclipse starlight straight into your dantian! Your cultivation leaps forward in fierce, intoxicating clarity — though faint shadowy echoes linger at the corners of your mind (+14 Heart-Demon Haze)."];
      } },
    ],
  },

  // --- F32 Starfall Meteors & Craters (星陨天降·陨坑争锋) ---
  {
    id: "w6_starfall_descent", weight: 7, minRealm: 2, awakened: true, cooldown: 15,
    speaker: () => "Blazing Comet Over the Valley",
    text: c => `A deafening silver roar splits the night above ${locName(c)}! A blazing Starfall Meteor (天降星陨) trails ribbons of liquid gold across the cloud-deck before hammering into a forested ravine two leagues east — sending shockwaves of pure astral qi rippling across every spirit-lamp in the prefecture.`,
    choices: [
      { label: "Race into the smoking Starfall Crater to harvest its glowing Celestial Star-Core", result: (c, rng, A) => {
        const loc = curLoc(c);
        const sf = spawnStarfallSafe(c, rng, loc);
        const divined = c.omenSeal && (c.age || 0) - (c.omenSeal.age || 0) <= 2;
        const gain = divined ? 2 : 1;
        addStarCoresSafe(c, gain);
        if (sf) sf.harvested = true;
        if (divined) unlockAchSafe("star_seer");
        A.heal(-6); cap(c, "luck", 1);
        return [`Searing star-wind singes your robe-hem as you vault straight into the incandescent pit and pry free ${gain} shimmering Celestial Star-Core${gain > 1 ? "s" : ""}${divined ? " — your prior Star-Chart Divination guiding your hand straight to the twin heart of the meteor!" : " before the outer crust cools to obsidian!"}`];
      } },
      { label: "Read the fading heavenly rune-trails seared into the vitrified crater walls", result: (c, rng, A) => {
        addStarCoresSafe(c, 1); bumpDaoInsight(c, 24); cap(c, "comprehension", 2); dh(c, 3);
        return ["While others would scramble blindly for slag, you kneel by the molten glass rim and memorize the swirling celestial script etched by the meteor's descent — claiming a modest Star-Core shard alongside a deep epiphany in the Dao of Heaven."];
      } },
      { label: "Channel the crater's pulsing astral wave into the prefecture's Spirit Vein", result: (c, rng, A) => {
        const loc = curLoc(c);
        const nextVein = reshapeVeinSafe(c, loc, 1);
        A.karma(16); shiftSentimentSafe(c, 15, loc); shiftProsperitySafe(loc, 7); c.reputation = (c.reputation || 0) + 10;
        return [`Driving four jade stakes into the crater's rim, you redirect the wild astral surge straight down into the bedrock rather than letting it scorch the hills — lifting ${locName(c)}'s Spirit Vein (灵脉) to Grade ${nextVein}/5 to the cheers of grateful elders.`];
      } },
    ],
  },
  {
    id: "w6_crater_rival_standoff", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: c => `${dzName(rivalElderNpc(c))} at the Smoking Crater`,
    text: c => {
      const rival = rivalElderNpc(c);
      return `Steam still curls from a fresh Starfall Crater outside ${locName(c)}, where a violet-gold Celestial Star-Core pulses half-buried in fused basalt. Across the scorched rim stands ${dzName(rival)}, hand resting coolly upon their hilt: "Heaven drops its treasures for the sharpest hand, Fellow Daoist. Step back down the ridge — or test whether your Dao deserves this fallen star."`;
    },
    choices: [
      { label: "Meet their challenge blade-to-blade across the glowing crater floor", result: (c, rng, A) => {
        const rival = rivalElderNpc(c);
        const res = A.fight ? A.fight([nm(rival, "Rival Crater-Seeker"), foePower(A, rng, rival?.power, 0.85, 1.2), (c.realm + 1) * 12, "rogue"]) : ["Starlight sparks off colliding blades inside the glowing pit."];
        if (fightWon(c, res)) {
          addStarCoresSafe(c, 2); c.reputation = (c.reputation || 0) + 12; A.stones(rng.randint(85, 165));
          res.push("Your rival lowers their singing blade with a wry salute and vaults clear of the rim, leaving two pristine Celestial Star-Cores and their wager-pouch in your hands!");
        } else if (c.alive) {
          A.heal(-9); addStarCoresSafe(c, 1);
          res.push("A fierce sword-arc forces you back against the obsidian ledge, yet your sleeve-array still snags a cracked Star-Core fragment before both sides break apart in smoke.");
        }
        return ["\"Heaven drops stars for whoever can hold them — draw your steel!\""].concat(res);
      } },
      { label: "Propose a clean pact: split the exposed Star-Core and outer Starfall Ore evenly", result: (c, rng, A) => {
        const rival = rivalElderNpc(c);
        addStarCoresSafe(c, 1); grantSpecSafe(c, "starfall_ore", 1); A.karma(8); bumpAff(rival, 8);
        return [`${nm(rival, "The rival cultivator")} studies your steady eyes for three heartbeats, then chuckles and sheaths their blade. Together you cleave the cooling core cleanly in two — walking away with 1 Celestial Star-Core, a heavy lump of Starfall Meteoric Ore, and an unexpected measure of respect.`];
      } },
      { label: "Snap a swift Wind-Folding Array beneath the rubble to snatch the core before steel is drawn", result: (c, rng, A) => {
        if (rng.random() < 0.44 + (c.arraySkill || 0) / 135 + (c.luck || 0) / 280) {
          addStarCoresSafe(c, 1); bumpArray(c, 5); cap(c, "soul", 1);
          return ["Three invisible array-threads twitch around the molten ledge! Before your startled rival's palm can close, the humming Star-Core skips cleanly into your sleeve and you vanish into the pine mist (+1 Star-Core, +5 Formation Mastery)."];
        }
        A.heal(-7); bumpArray(c, 2);
        return ["Your array-threads snag half a breath late — grazing a wave of scorching sword-qi as you roll clear of the crater empty-handed, wiser about testing a rival's reflexes."];
      } },
    ],
  },
  {
    id: "w6_star_iron_meteor", weight: 6, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Split Vein of Celestial Star-Iron",
    text: c => `After a heavy mountain cloudburst washes away the scree above ${locName(c)}, a blue-black boulder splits open along a shimmering silver seam — exposing raw Starfall Meteoric Ore (星陨天铁) cradling a condensed bead of starlight untouched by mortal hammers for a thousand years.`,
    choices: [
      { label: "Quench the split seam with refined spirit-reagents to extract every drop (60 stones)", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
        A.stones(-60); addStarCoresSafe(c, 2); grantSpecSafe(c, "starfall_ore", 1); bumpDaoInsight(c, 14);
        return ["Sixty spirit stones' worth of frost-jade reagents hiss white across the hot metallic seam. The outer shell flakes away cleanly like eggshell — revealing two flawless Celestial Star-Cores and a gleaming billet of Starfall Meteoric Ore!"];
      } },
      { label: "Strike the humming star-iron bare-knuckled to temper bones and absorb its sparks", result: (c, rng, A) => {
        A.heal(-6); addBodyTemperSafe(c, 110); cap(c, "constitution", 2); addStarCoresSafe(c, 1);
        return ["Each resonant blow rings like a temple bell through your marrow, driving bright sparks of star-iron vitality deep into your flesh until a single glowing Star-Core drops loose into your bruised palm."];
      } },
      { label: "Mark the rich ore-vein for local furnace-masters in exchange for a generous finder's purse", result: (c, rng, A) => {
        const loc = curLoc(c);
        const s = rng.randint(105, 185);
        A.stones(s); shiftProsperitySafe(loc, 7); shiftSentimentSafe(c, 10, loc); A.karma(8);
        return [`Master weapon-smiths from ${locName(c)} hurry up the ravine with mule-carts and lanterns, pressing ${s} clean spirit stones into your hand while praising your open-handed grace.`];
      } },
    ],
  },

  // --- F33 Bloodline Awakening (血脉觉醒·先天圣体) ---
  {
    id: "w6_bloodline_stirring", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Awakening Pulse in the Marrow",
    text: c => `In the quiet hour before dawn in ${locName(c)}, your heart skips a beat — then strikes like an ancient war-drum! Luminous wisps of ancestral qi coil around your wrists as ${bloodlineLabelOf(c)} answers a distant resonance in the heavens (血脉觉醒), heating every drop of blood in your meridians.`,
    choices: [
      { label: "Guide the surging ancestral heat calmly through all eight extraordinary meridians", result: (c, rng, A) => {
        const res = temperBloodlineSafe(c, 22);
        addBodyTemperSafe(c, 80); A.qi(0.28); cap(c, "constitution", 2);
        return [`You breathe steadily through the scorching tide, folding ${res.meta.name} (${res.meta.cn}) cleanly into bone and sinew. By sunrise your bloodline stands at ${res.rankTitle} (${res.bloodline.purity}% purity)${res.rankedUp ? " — breaking cleanly into a higher ancestral rank!" : ", humming with newborn vigor."}`];
      } },
      { label: "Refine a Celestial Star-Core into your heart-blood to ignite a grand awakening (1 Star-Core)", cond: c => (c.starCores || 0) >= 1, result: (c, rng, A) => {
        addStarCoresSafe(c, -1);
        const res = temperBloodlineSafe(c, 45);
        A.qi(0.4); cap(c, "soul", 2); dh(c, 4);
        return [`One Celestial Star-Core dissolves like molten starlight straight into your chest! A phantom silhouette of ${res.meta.name} (${res.meta.cn}) roars silently behind your back as your ancestral vessel surges to ${res.rankTitle} (${res.bloodline.purity}% purity)${res.rankedUp ? " — ascending a full bloodline rank!" : "!"}`];
      } },
      { label: "Still the restless ancestral pulse — your own Dao Heart shall rule your blood, never the reverse", result: (c, rng, A) => {
        dh(c, 6); shiftHazeSafe(c, -10, "mastery over bloodline"); cap(c, "soul", 2); bumpDaoInsight(c, 16);
        return ["You fold your hands in serene discipline until the roaring pulse subsides into quiet obedience. Ancient ancestors may lend you fire, yet the helm of this life remains unshakably yours."];
      } },
    ],
  },
  {
    id: "w6_ancestral_marrow_spring", weight: 6, minRealm: 3, awakened: true, cooldown: 17,
    speaker: () => "Steaming Crimson-Jade Marrow Spring",
    text: c => `Hidden behind a curtain of hanging silver moss outside ${locName(c)}, a natural basin of steaming crimson-jade water smells faintly of lotus-ash and primordial dragon-amber — a rare Ancestral Marrow Spring (洗髓古泉) celebrated in ancient bloodline scrolls for stripping mortal dregs from awakening veins.`,
    choices: [
      { label: "Immerse yourself until moonset to wash your marrow and purify your bloodline", result: (c, rng, A) => {
        const res = temperBloodlineSafe(c, 26);
        addBodyTemperSafe(c, 95); purgeToxSafe(c, 14); A.heal(8);
        return [`Warm jade mist curls off your shoulders while old impurities bead away like grey dew. Rising at moonset, your ${res.meta.name} (${res.meta.cn}) gleams clearer at ${res.rankTitle} (${res.bloodline.purity}% purity), and your body feels reforged from living steel.`];
      } },
      { label: "Steep six spirit herbs in the spring to distill a Blood-Marrow Elixir (6 herbs)", cond: c => (c.herbs || 0) >= 6, result: (c, rng, A) => {
        A.herbs(-6);
        const res = temperBloodlineSafe(c, 34);
        c.alchemySkill = (c.alchemySkill || 0) + 4; purgeToxSafe(c, 18); A.qi(0.32);
        return [`Six crisp spirit herbs dissolve into swirling amber nectar inside the warm basin. Drinking the distilled draught sends ${res.meta.name} (${res.meta.cn}) surging to ${res.rankTitle} (${res.bloodline.purity}% purity) while sharpening your alchemy craft (+4 Alchemy skill).`];
      } },
      { label: "Seal three jade flasks of spring water to auction to proud aristocratic clans", result: (c, rng, A) => {
        const s = rng.randint(120, 210);
        A.stones(s); c.reputation = (c.reputation || 0) + 6;
        return [`Clan stewards in ${locName(c)} gladly bid ${s} spirit stones for three stoppered flasks of genuine Marrow Spring water, eager to awaken dormant talent in their youngest heirs.`];
      } },
    ],
  },
  {
    id: "w6_sacred_physique_echo", weight: 6, minRealm: 4, awakened: true, cooldown: 18,
    speaker: () => "Weathered Shrine of the Primordial Sovereign",
    text: c => `On a wind-swept granite ledge above ${locName(c)} stands a cracked stone shrine carved with an ancient sovereign's handprint. As your shadow crosses its threshold, dormant gold runes flare to life — resonating directly with ${bloodlineLabelOf(c)} (先天圣体共鸣) and projecting a towering silhouette of blood-gold qi across the clouds!`,
    choices: [
      { label: "Step forward and test your bloodline against the shrine's residual sovereign phantom", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Primordial Bloodline Phantom", A.power() * rng.uniform(0.86, 1.18), (c.realm + 1) * 13, "rogue"]) : ["Golden bloodline-aura and immortal pressure thunder across the ancient cliff."];
        if (fightWon(c, res)) {
          const bl = temperBloodlineSafe(c, 38);
          cap(c, "soul", 2); bumpDaoInsight(c, 22); c.reputation = (c.reputation || 0) + 12;
          res.push(`The phantom bows in crisp approval and melts straight into your meridians — lifting ${bl.meta.name} (${bl.meta.cn}) to ${bl.rankTitle} (${bl.bloodline.purity}% purity)!`);
        } else if (c.alive) {
          A.heal(-9); const bl = temperBloodlineSafe(c, 16);
          res.push(`The sovereign echo's palm knocks you skidding back across the flagstones, yet surviving its weight still tempers ${bl.meta.name} to ${bl.bloodline.purity}% purity.`);
        }
        return ["\"If ancient blood sleeps inside my bones, let it answer my fist!\""].concat(res);
      } },
      { label: "Kneel quietly and trace the shrine's archaic meridian-script into your memory", result: (c, rng, A) => {
        const bl = temperBloodlineSafe(c, 20);
        bumpDaoInsight(c, 20); cap(c, "comprehension", 2); dh(c, 4);
        return [`Line by patient line, you absorb how primordial cultivators harmonized bloodline power with serene Dao Heart — enriching ${bl.meta.name} (${bl.bloodline.purity}% purity) without spilling a drop of blood.`];
      } },
      { label: "Take ink-rubbings of the shrine's verses to enrich your sect or clan archive", result: (c, rng, A) => {
        sectMerit(c, 10); c.reputation = (c.reputation || 0) + 10; A.karma(10); bumpDaoInsight(c, 14);
        return ["Instead of hoarding the shrine's resonance alone, you copy its ancestral breathing verses onto oiled linen for younger disciples — earning warm merit and lasting renown across the halls."];
      } },
    ],
  },

  // --- F34 Karma Web & Heavenly Vows (因果契约·天道誓言) ---
  {
    id: "w6_karmic_debt_collector", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Grey-Robed Arbiter of the Karma Scale",
    text: c => {
      const debt = firstKarmaLinkOf(c, "debt");
      const line = debt
        ? `He lifts a trembling brass scale inscribed with a familiar name: "${debt.npcName} — ${debt.reason}"`
        : "He lifts a trembling brass scale whose pointer dips sharply toward your sleeve: \"Every borrowed favor and severed path leaves a thread in the Karma Web (因果契约).\"";
      return `Beneath the dripping willow-eaves of ${locName(c)}, a gaunt grey-robed cultivator bars the stone lane with a bronze balance-rod. ${line} "Settle what is owed cleanly today, Fellow Daoist — before Heaven collects with interest at your next tribulation."`;
    },
    choices: [
      { label: "Place clean spirit stones upon the bronze pan to sever the karmic debt (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        const debt = firstKarmaLinkOf(c, "debt");
        A.stones(-80);
        settleKarmaLinkSafe(c, debt);
        A.karma(16); shiftHazeSafe(c, -12, "karmic debt settled"); dh(c, 5);
        return ["Eighty spirit stones chime crisply on the bronze scale until both pans hang dead level! A subtle weight you barely noticed lifts off your shoulders, clearing Heart-Demon Haze and leaving your karmic ledger bright."];
      } },
      { label: "Answer the karmic claim in an honorable three-exchange bout of steel", result: (c, rng, A) => {
        const debt = firstKarmaLinkOf(c, "debt");
        const res = A.fight ? A.fight(["Karmic Ledger Collector", A.power() * rng.uniform(0.84, 1.18), (c.realm + 1) * 11, "rogue"]) : ["Bronze scales and clean qi ring out beneath the rain-wet willows."];
        if (fightWon(c, res)) {
          settleKarmaLinkSafe(c, debt);
          dh(c, 4); c.reputation = (c.reputation || 0) + 10; shiftHazeSafe(c, -8, "honorable settlement");
          res.push("Three crisp clashes later, the grey-robed arbiter nods slowly and snaps the red karmic thread between two fingers: \"Answered in full.\"");
        } else if (c.alive) {
          A.heal(-8); shiftHazeSafe(c, 8, "unsettled karmic strike");
          res.push("His heavy balance-rod bruises your forearm before he steps back into the mist — warning that the unresolved thread will wait.");
        }
        return ["\"If karma demands an answer, let three honest strokes weigh it!\""].concat(res);
      } },
      { label: "Laugh coldly and stride past — a cultivator who fears every debt never climbs the Nine Heavens", result: (c, rng, A) => {
        recordKarmaLinkSafe(c, "The Grey-Robed Arbiter", "debt", "Refused to settle a karmic reckoning under the willow lane.");
        A.qi(0.28); A.karma(-14); shiftHazeSafe(c, 15, "spurned karmic reckoning");
        return ["Your defiant aura bends the willow boughs aside as you walk straight past his rattling scale. Fierce, solitary qi surges in your chest — though a dark crimson knot tightens inside your Karma Web (+15 Heart-Demon Haze)."];
      } },
    ],
  },
  {
    id: "w6_karmic_boon_repaid", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Grateful Traveler of the Karma Web",
    text: c => {
      const boon = firstKarmaLinkOf(c, "boon");
      const who = boon
        ? `${boon.npcName}, whose golden thread in your Karma Web remembers: "${boon.reason}"`
        : "a bright-eyed jade-merchant whose kinsman survived a winter mountain pass thanks to your past mercy";
      return `Lantern-smoke drifts across a quiet teahouse courtyard in ${locName(c)} as a figure hurries toward your table and drops to one knee with a cedar coffer — ${who}! "Good seeds never rot beneath snow (善因结善果), Benefactor! I crossed three provinces to repay this karmic boon in full."`;
    },
    choices: [
      { label: "Accept the cedar coffer with warm courtesy and share a pot of mountain tea", result: (c, rng, A) => {
        const boon = firstKarmaLinkOf(c, "boon");
        const s = rng.randint(110, 195);
        const h = rng.randint(5, 10);
        settleKarmaLinkSafe(c, boon);
        A.stones(s); A.herbs(h); A.happy(8); A.karma(8);
        return [`You raise the grateful traveler gently to a seat beside you. Inside the cedar box gleam ${s} spirit stones and ${h} fragrant mountain herbs — a clean, warm harvest of past kindness.`];
      } },
      { label: "Decline their gold and ask instead for the strange fallen star-shard pinned to their sash", result: (c, rng, A) => {
        const boon = firstKarmaLinkOf(c, "boon");
        settleKarmaLinkSafe(c, boon);
        addStarCoresSafe(c, 1); bumpDaoInsight(c, 16); A.karma(10);
        return ["Startled and delighted, the traveler unclasps a humming blue-gold stone picked up on the Starfall Frontier and presses it into your palm (+1 Star-Core) — far rarer to a cultivator than any coin."];
      } },
      { label: "Turn the repayment into a charity gift for the town — and bind the Vow of the Benefactor", result: (c, rng, A) => {
        const loc = curLoc(c);
        const boon = firstKarmaLinkOf(c, "boon");
        settleKarmaLinkSafe(c, boon);
        const vRes = swearVowSafe(c, "realm_patron");
        A.karma(20); shiftSentimentSafe(c, 16, loc); dh(c, 6); shiftHazeSafe(c, -10, "benefactor vow");
        const vowLine = vRes.sworn
          ? ` Thunder hums softly in a clear sky as Heaven witnesses your newly sworn 「${vRes.vow.name} · ${vRes.vow.cn}」!`
          : " Warm gratitude rolls through the courtyard, polishing your Dao Heart bright as autumn jade.";
        return [`You ask that every stone inside the coffer fund granaries and herb-stalls across ${locName(c)}.${vowLine}`];
      } },
    ],
  },
  {
    id: "w6_vow_temptation", weight: 6, minRealm: 3, awakened: true, cooldown: 17,
    speaker: () => "Velvet-Voiced Broker of Broken Oaths",
    text: c => {
      const vows = ensureVowsSafe(c);
      const held = vows.length ? D.VOW_BY_KEY?.[vows[0]] : null;
      const hook = held
        ? `He taps a lacquer pill-box right beneath your gaze: "Your 「${held.name} · ${held.cn}」 binds you like iron wire! Bend it just once tonight, and I will pour a decade's cultivation straight into your dantian."`
        : "He slides a luminous crimson slip across the dark counter: \"Oaths and Heavenly Vows (天道誓言) are chains for timid monks. Take my blood-refined shortcut tonight — or swear a lofty vow if you prefer the steep stone stairs.\"";
      return `In a candlelit back alcove of ${locName(c)}, a smiling stranger with amber eyes unfurls a dark silk cloth smelling of sweet musk and scorched incense. ${hook}`;
    },
    choices: [
      { label: c => ensureVowsSafe(c).length ? "Shatter his lacquer box — a Heavenly Vow is the spine of your Dao!" : "Refuse his shortcut and swear a solemn Heavenly Vow before Heaven", result: (c, rng, A) => {
        const vows = ensureVowsSafe(c);
        dh(c, 6); shiftHazeSafe(c, -14, "unbroken Dao oath"); A.karma(14); bumpDaoInsight(c, 18);
        if (!vows.length) {
          const vRes = swearVowSafe(c, (c.karma || 0) >= 0 ? "merciful_hand" : "unbroken_blade");
          if (vRes.sworn) {
            return [`You sweep the tempting lacquer box aside and raise two fingers toward the night sky! A silver chime echoes through the rafters as Heaven seals your 「${vRes.vow.name} · ${vRes.vow.cn}」 — leaving the amber-eyed broker vanishing like candle smoke.`];
          }
        }
        return ["One calm flick of your sleeve turns the broker's lacquer box to dry ash! Standing unmoved by shortcuts clarifies your Dao Heart and scatters lurking Heart-Demon Haze."];
      } },
      { label: c => ensureVowsSafe(c).length ? "Yield to the forbidden shortcut — break your oath for a surge of raw qi and gold" : "Take his forbidden blood-shortcut — power today matters more than clean ledgers", result: (c, rng, A) => {
        const vows = ensureVowsSafe(c);
        const s = rng.randint(130, 220);
        A.qi(0.55); A.stones(s); A.karma(-18);
        if (vows.length) {
          const broken = breakVowSafe(c, vowKeyOf(vows[0]), "Yielded to the Oath-Broker's shortcut");
          return [`Heat floods your meridians alongside ${s} spirit stones — yet overhead a crisp crack splits the quiet air as 「${broken.name} · ${broken.cn}」 shatters into crimson ash! Dark backlash clouds your sea of consciousness (+${broken.backlashHaze || 22} Heart-Demon Haze).`];
        }
        shiftHazeSafe(c, 18, "forbidden shortcut");
        return [`Intoxicating stolen qi surges through your dantian beside a pouch of ${s} spirit stones — leaving the broker's soft laughter echoing in the shadows (+18 Heart-Demon Haze).`];
      } },
      { label: "Keep your oaths untouched and calmly bargain for ordinary mountain herbs instead", result: (c, rng, A) => {
        const h = rng.randint(6, 11);
        A.herbs(h); cap(c, "charm", 1); dh(c, 2);
        return [`Amused by your dry composure, the broker clicks his box shut and slides ${h} bundles of clean mountain herbs across the wood instead — bowing out with a wink as both sides walk away unscathed.`];
      } },
    ],
  },

  // --- F35 Pocket Grotto & Inner World (洞天福地·体内小世界) ---
  {
    id: "w6_spatial_seed_find", weight: 7, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Luminous Mustard-Seed Spatial Pearl",
    text: c => {
      const g = ensureGrottoSafe(c);
      const state = g.tier > 0
        ? `At its touch, your existing ${g.name || "Pocket Grotto"} (Tier ${g.tier}/4) hums eagerly inside your dantian.`
        : "Peering closer, you behold miniature clouds and a thread of jade mist turning within — a legendary Spatial Seed capable of birthing a Pocket Grotto (洞天福地)!";
      return `Wedged inside the hollow root of a lightning-split cedar outside ${locName(c)} gleams a translucent pearl no wider than a plum-pit. ${state}`;
    },
    choices: [
      { label: "Fold the Spatial Seed cleanly into your dantian to birth or nourish your Pocket Grotto", result: (c, rng, A) => {
        const g = ensureGrottoSafe(c);
        const res = advanceGrottoSafe(c, 24, g.tier === 0);
        A.qi(0.28); bumpDaoInsight(c, 18); cap(c, "soul", 2);
        return [res.tieredUp
          ? `The translucent pearl dissolves into silver ripples inside your dantian — unfolding your very own 「${res.stage.name} · ${res.stage.cn}」 (Tier ${res.grotto.tier}/4), a living pocket sanctuary you can carry across the Nine Heavens!`
          : `Silver spatial ripples melt seamlessly into your ${res.grotto.name || "Pocket Grotto"}, deepening its spatial essence to ${res.grotto.essence} and expanding its misty inner sky.`];
      } },
      { label: "Fuse a Celestial Star-Core into the pearl to force a grand spatial expansion (1 Star-Core)", cond: c => (c.starCores || 0) >= 1 && (c.grotto?.tier || 0) < 4 && (c.realm || 0) >= (D.GROTTO_BY_TIER?.[(c.grotto?.tier || 0) + 1]?.minRealm || 4), result: (c, rng, A) => {
        addStarCoresSafe(c, -1);
        const res = advanceGrottoSafe(c, 40, true);
        bumpArray(c, 5); cap(c, "soul", 2); A.qi(0.36);
        return [`Starlight and folded space lock together in dazzling harmony! Your inner sanctuary surges into 「${res.stage.name} · ${res.stage.cn}」 (Tier ${res.grotto.tier}/4, Essence ${res.grotto.essence}) — its miniature hills humming with crisp celestial dilation.`];
      } },
      { label: "Trade the intact spatial pearl to a visiting formation-grandmaster for coin and skill", result: (c, rng, A) => {
        const s = rng.randint(135, 225);
        A.stones(s); bumpArray(c, 6);
        return [`A wide-eyed array master in ${locName(c)} counts out ${s} spirit stones on the spot and sketches three secret spatial-folding formulas onto your sleeve (+6 Formation Mastery).`];
      } },
    ],
  },
  {
    id: "w6_grotto_spirit_spring", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Emerald Spirit Spring of the Inner World",
    text: c => {
      const g = ensureGrottoSafe(c);
      const where = g.tier > 0
        ? `Within the misty jade folds of your ${g.name || "Pocket Grotto"} (洞天福地 · Tier ${g.tier}/4)`
        : `Inside a thumb-wide spatial fissure opening softly beside your meditation mat in ${locName(c)}`;
      return `${where}, a hidden artery of shimmering emerald dew suddenly breaks through the stone! Fragrant mist rolls across the miniature terraces, carrying accelerated time-dilation that makes dormant spirit-roots tremble with sudden life.`;
    },
    choices: [
      { label: "Channel the emerald grotto-spring across your spirit herb terraces", result: (c, rng, A) => {
        const h = rng.randint(8, 15);
        const nudged = accelerateGardenSafe(c, 2);
        advanceGrottoSafe(c, 18, false);
        A.herbs(h); A.qi(0.24);
        return [`Luminous rills weave across every terraced bed — harvesting ${h} lush spirit herbs${nudged > 0 ? ` and hastening ${nudged} maturing garden plot${nudged > 1 ? "s" : ""} by two full seasons` : ""} while enriching your Pocket Grotto's living essence.`];
      } },
      { label: "Drink deeply from the inner-world source to purge toxins and calm your spirit", result: (c, rng, A) => {
        advanceGrottoSafe(c, 14, false);
        A.heal(10); purgeToxSafe(c, 20); shiftHazeSafe(c, -12, "grotto spring clarity"); dh(c, 4);
        return ["Three cool mouthfuls of grotto-spring water sweep through your meridians like autumn rain — flushing out stubborn pill toxicity, soothing old aches, and scattering clouds of Heart-Demon Haze."];
      } },
      { label: "Condense the overflowing spring mist into crystalline spirit stones", result: (c, rng, A) => {
        const s = rng.randint(115, 195);
        advanceGrottoSafe(c, 12, false);
        A.stones(s); bumpArray(c, 3);
        return [`Compressing the rising emerald mist inside a pocket gathering-array yields ${s} crisp, translucent spirit stones without disturbing a single pebble of the inner spring.`];
      } },
    ],
  },
  {
    id: "w6_inner_world_tremor", weight: 6, minRealm: 4, awakened: true, cooldown: 17,
    speaker: () => "Tremor of the Folded Sky",
    text: c => {
      const g = ensureGrottoSafe(c);
      const label = g.tier > 0 ? `your ${g.name || "Pocket Grotto"} (Tier ${g.tier}/4)` : "the nascent spatial fold awakening inside your dantian";
      return `Silver hairline fissures spiderweb across the miniature firmament of ${label} (小世界震荡)! As your cultivation climbs, the outer laws of Heaven and Earth press hard against your inner cosmos — threatening to rattle its boundaries unless you anchor or temper the surge.`;
    },
    choices: [
      { label: "Weave a Nine-Trigram Spatial Stabilizer along the trembling inner horizon", result: (c, rng, A) => {
        if (rng.random() < 0.46 + (c.arraySkill || 0) / 130 + (c.comprehension || 0) / 260) {
          bumpArray(c, 6); const res = advanceGrottoSafe(c, 28, false);
          bumpDaoInsight(c, 22); cap(c, "soul", 2);
          return [`Nine golden trigrams lock smoothly into the four compass corners of your inner sky! The tremor subsides into a deep, resonant hum (Grotto Essence ${res.grotto.essence}, +6 Formation Mastery).`];
        }
        A.heal(-7); bumpArray(c, 3); advanceGrottoSafe(c, 12, false);
        return ["A stray spatial ripple bruises your meridians before the outer anchor-runes catch, leaving you breathless yet your inner sky intact."];
      } },
      { label: "Drop a Celestial Star-Core into the trembling zenith to forge an inner star (1 Star-Core)", cond: c => (c.starCores || 0) >= 1, result: (c, rng, A) => {
        addStarCoresSafe(c, -1);
        const res = advanceGrottoSafe(c, 42, true);
        dh(c, 5); cap(c, "soul", 2);
        return [`Your Star-Core ignites like a miniature sun high inside your folded heavens! Every crack seals in molten gold as your inner cosmos ascends to 「${res.stage.name} · ${res.stage.cn}」 (Tier ${res.grotto.tier}/4).`];
      } },
      { label: "Vent the wild spatial pressure outward through your fists to temper your frame", result: (c, rng, A) => {
        A.heal(-7); addBodyTemperSafe(c, 115); A.qi(0.35); cap(c, "constitution", 2);
        return ["You release the built-up world-weight straight through your limbs in a roaring hurricane of silver wind! Your knuckles ache, yet your bones grow dense with spatial resilience and brisk qi."];
      } },
    ],
  },

  // --- F36 Dao Companion Resonance (道侣共鸣·月下双修) ---
  {
    id: "w6_moonlit_dual_harmony", weight: 7, minAge: D.COMING_OF_AGE, minRealm: 2, awakened: true, cooldown: 15,
    speaker: c => {
      const comp = livingCompanion(c);
      return comp ? `${comp.name} Beneath the Silver Lotus Pavilion` : "A Kindred Cultivator on the Moonlit Terrace";
    },
    text: c => {
      const comp = livingCompanion(c);
      const who = comp
        ? `${comp.name} waits beside the lotus balustrade, lantern-light softening the edge of their cultivation aura. "The night qi is unusually clear," they murmur with a gentle smile. "Shall we align our breath in Moonlit Dual Harmony (双修共鸣)?"`
        : `Upon a quiet moonlit pavilion overlooking ${locName(c)}, a serene fellow cultivator sets down a jade flute as your qi naturally harmonizes with theirs across the silver mist — an unmistakable Dao Resonance (道侣共鸣) rarely felt once in a century.`;
      return `Silver moonlight pools across white lotus petals. ${who}`;
    },
    choices: [
      { label: "Sit palm-to-palm and harmonize yin-yang qi in serene dual resonance", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        const tier = bumpDualResonanceSafe(c, comp, 1);
        if (comp) bumpAff(comp, 10);
        A.qi(0.38); shiftHazeSafe(c, -14, "dual harmony"); dh(c, 4); A.happy(8);
        return [`Two streams of qi intertwine like silk ribbons beneath the bright moon — dissolving inner tension, clearing Heart-Demon Haze, and raising your Dual Resonance to Tier ${tier}/5 while your cultivation surges smoothly forward.`];
      } },
      { label: "Exchange hard-won sword-forms and Dao insights until the first dew settles", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        if (comp) bumpAff(comp, 8);
        bumpDaoInsight(c, 22); cap(c, "comprehension", 2); A.happy(6);
        return ["Through unhurried demonstrations and quiet laughter between stances, two different viewpoints illuminate blind spots neither of you saw alone — leaving both minds gleaming by dawn."];
      } },
      { label: "Brew a quiet pot of cloud-mist tea and rest without asking anything of Heaven tonight", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        if (comp) bumpAff(comp, 7);
        purgeToxSafe(c, 12); A.happy(10); A.heal(6);
        return ["No breakthroughs, no rivalries, no celestial ledgers — only warm tea, moonlit water, and the rare peace of walking an immortal road without walking it alone."];
      } },
    ],
  },
  {
    id: "w6_companion_shared_tribulation", weight: 6, minAge: D.COMING_OF_AGE, minRealm: 3, awakened: true, cooldown: 17,
    speaker: c => {
      const comp = livingCompanion(c);
      return comp ? `${comp.name}'s Gathering Tribulation Clouds` : "A Sworn Companion Beneath Gathering Thunder";
    },
    text: c => {
      const comp = livingCompanion(c);
      const who = comp ? comp.name : "a close fellow cultivator who once shared your campfire";
      return `Violet thunderheads coil low over a stone summit outside ${locName(c)}! Below the churning eye sits ${who}, pale and sweat-drenched at the threshold of a perilous breakthrough — while jagged Heavenly Tribulation lightning (共渡雷劫) gathers to strike!`;
    },
    choices: [
      { label: "Step straight inside the thunder-circle to shoulder half the lightning beside them", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        A.heal(-9);
        const tier = bumpDualResonanceSafe(c, comp, 1);
        if (comp) { bumpAff(comp, 14); comp.power = Math.round((comp.power || 20) * 1.08); }
        addBodyTemperSafe(c, 100); dh(c, 6); A.karma(16);
        return [`Blinding arcs sear your shoulders as you lock qi with ${nm(comp, "your companion")} and split the roaring thunderbolt cleanly in two! Standing breathless amidst smoking gravel, your bond deepens to Dual Resonance Tier ${tier}/5 — tempered in shared heavenly fire.`];
      } },
      { label: "Plant nine grounding array-flags around the summit to bleed off the storm's fury", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        if (comp) bumpAff(comp, 10);
        bumpArray(c, 6); bumpDaoInsight(c, 18); A.karma(12);
        return ["Your rapid formation flags catch three stray purple forks and ground them harmlessly into the cliff face! The storm clears cleanly overhead, leaving your companion safely across their wall (+6 Formation Mastery)."];
      } },
      { label: "Pour spirit stones into a protective outer jade ward along the ridge (60 stones)", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
        const comp = livingCompanion(c);
        A.stones(-60);
        if (comp) bumpAff(comp, 9);
        A.karma(12); c.reputation = (c.reputation || 0) + 8; dh(c, 3);
        return ["Sixty spirit stones flare into an amber dome that steadies the wild mountain winds around the meditation mat. When the last cloud drifts east, heartfelt gratitude warms the quiet summit."];
      } },
    ],
  },
  {
    id: "w6_yin_yang_lotus", weight: 6, minAge: D.COMING_OF_AGE, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Twin-Blossom Yin-Yang Lotus",
    text: c => `At the meeting of a glacial trickle and a steaming sulfur spring outside ${locName(c)} blooms a luminous Yin-Yang Twin Lotus (阴阳并蒂莲) — one blossom frost-silver, the other ember-gold, swaying gently upon a single emerald stem in silent harmony.`,
    choices: [
      { label: c => livingCompanion(c) ? `Share the twin blossoms with ${livingCompanion(c).name} in quiet resonance` : "Share the twin blossoms with a kindred Dao-partner in balanced harmony", result: (c, rng, A) => {
        const comp = livingCompanion(c);
        const tier = bumpDualResonanceSafe(c, comp, 1);
        if (comp) bumpAff(comp, 12);
        A.qi(0.36); shiftHazeSafe(c, -12, "Yin-Yang Lotus harmony"); A.happy(9);
        return [`Frost-silver and ember-gold nectar melt together in effortless equilibrium — raising Dual Resonance to Tier ${tier}/5, washing away restless haze, and leaving both meridians bright as spring water.`];
      } },
      { label: "Harvest both petals cleanly for your alchemy cauldron to study yin-yang balance", result: (c, rng, A) => {
        const h = rng.randint(7, 13);
        A.herbs(h); c.alchemySkill = (c.alchemySkill || 0) + 5; purgeToxSafe(c, 15); bumpDaoInsight(c, 14);
        return [`Cutting the twin stems with a jade blade preserves every drop of balanced essence — adding ${h} rare spirit herbs, purging lingering pill toxicity, and sharpening your alchemy hand (+5 Alchemy skill).`];
      } },
      { label: "Transplant the whole lotus root carefully into your Pocket Grotto or herb garden", result: (c, rng, A) => {
        const g = ensureGrottoSafe(c);
        advanceGrottoSafe(c, 22, false);
        A.herbs(rng.randint(4, 8)); dh(c, 4); A.karma(6);
        return [`Cradling the living root in wet moss, you settle the twin lotus gently into ${g.tier > 0 ? `your ${g.name || "Pocket Grotto"}` : "a sheltered basin beside your abode"} — enriching your inner sanctuary's essence for years to come.`];
      } },
    ],
  },

  // --- F37 Grand Daoist Assembly (群仙大会) ---
  {
    id: "w6_assembly_herald", weight: 7, minRealm: 2, awakened: true, cooldown: 16,
    speaker: () => "Golden Crane Herald of the Grand Assembly",
    text: c => {
      const asm = assemblyInfoSafe(c);
      const where = asm?.locName || locName(c);
      return `A snow-white spirit crane circles three times above ${locName(c)} before dropping a gilded jade tally straight into your sleeve! Across its vermilion seal gleam four proud characters: 「群仙大会 · Grand Daoist Assembly」 — summoning prodigies and elders across the realm toward ${where} for the twelve-year Martial Arena, Alchemy Trial, and Dao Debate Pavilion.`;
    },
    choices: [
      { label: "Accept the golden tally and sharpen your forms for the cloud-stage brackets", result: (c, rng, A) => {
        A.qi(0.3); bumpDaoInsight(c, 18); c.reputation = (c.reputation || 0) + 10; dh(c, 3);
        return ["Pressing your spiritual imprint onto the gilded tally sends a chime echoing skyward. Anticipation of facing the realm's sharpest peers pulls every loose thread of your arts into crisp focus."];
      } },
      { label: "Host an open pre-assembly tea salon for visiting prodigies and scouts (70 stones)", cond: c => (c.spiritStones || 0) >= 70, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-70); c.reputation = (c.reputation || 0) + 16; cap(c, "charm", 2);
        shiftSentimentSafe(c, 12, loc); bumpDaoInsight(c, 14);
        return ["Lanterns glow until midnight as young sword-geniuses and pill-adepts trade pointers across your courtyard tables. Before the Grand Assembly even opens its gates, your name already carries weight on every lip."];
      } },
      { label: "Study the carved Roll of Honor to learn from past Assembly Champions", result: (c, rng, A) => {
        let champName = "an ancient unnamed champion";
        try {
          const roll = Meta.listAssemblyChampions?.();
          if (Array.isArray(roll) && roll.length && roll[0]?.name) champName = roll[0].name;
        } catch (_) { /* ignore */ }
        bumpDaoInsight(c, 22); cap(c, "comprehension", 2); dh(c, 4);
        return [`Tracing the weathered accounts of past winners — including tales still whispered of ${champName} — reveals subtle cadences in how great masters win without wasting a single breath.`];
      } },
    ],
  },
  {
    id: "w6_assembly_backstage_wager", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Jade Wagering Pavilion Beneath the Cloud-Stage",
    text: c => `Silk banners snap above the outer veranda of the Grand Daoist Assembly (群仙大会) near ${locName(c)}. Around a gleaming jade odds-board, boisterous sect scions and silk-sleeved brokers wager pouches of spirit stones on the Martial Dao Arena (演武擂台) — and a loud bronze-robed challenger sneers openly as your name scrolls past the middle tier.`,
    choices: [
      { label: "Step onto the side-terrace and answer his sneer in a brisk exhibition duel", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Boastful Assembly Scion", A.power() * rng.uniform(0.82, 1.16), (c.realm + 1) * 12, "rogue"]) : ["Sword-light flashes cleanly across the cloud-stone terrace."];
        if (fightWon(c, res)) {
          const s = rng.randint(95, 175);
          c.reputation = (c.reputation || 0) + 14; A.stones(s); dh(c, 4);
          res.push(`A crisp cheer rolls down the pavilion steps as your opponent drops to one knee! Embarrassed brokers hurriedly settle ${s} spirit stones into your palm while your odds leap skyward.`);
        } else if (c.alive) {
          A.heal(-8); bumpDaoInsight(c, 14);
          res.push("His unorthodox footwork nicks your sleeve before elders call halt — a sharp lesson better learned backstage than on the grand lotus ring.");
        }
        return ["\"Save the ink on the wagering board — let steel speak right here!\""].concat(res);
      } },
      { label: "Quietly back your own bracket on the jade board with a measured stake (60 stones)", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
        A.stones(-60);
        if (rng.random() < 0.45 + (c.luck || 0) / 240 + (c.realm || 0) * 0.03) {
          A.stones(165); c.reputation = (c.reputation || 0) + 8; A.happy(8);
          return ["Your sharp eye for form and timing pays off handsomely! After three crisp preliminary bouts, the stunned broker slides 165 spirit stones across the lacquer rail with a polite bow."];
        }
        bumpDaoInsight(c, 14); dh(c, 2);
        return ["An unexpected dark-horse prodigy upsets the bracket by half a palm! Your sixty stones vanish into the house coffers, though watching that underdog's feint earns you valuable martial insight."];
      } },
      { label: "Walk past the noisy tables and memorize every rival's stance from the high gallery", result: (c, rng, A) => {
        bumpDaoInsight(c, 22); cap(c, "comprehension", 2); dh(c, 3);
        return ["While others shout over odds and pride, you watch quietly from the cedar balcony — cataloging twelve distinct footwork rhythms and three hidden sword-seals before sunset."];
      } },
    ],
  },
  {
    id: "w6_assembly_elder_praise", weight: 6, minRealm: 3, awakened: true, cooldown: 17,
    speaker: () => "White-Browed Elder of the Dao Debate Pavilion",
    text: c => `Mist drifts through the nine-tiered Dao Debate Pavilion (论道天梯) of the Grand Assembly near ${locName(c)}. Mid-lecture, a white-browed elder whose robe smells of ten-thousand-year pine incense pauses and turns clear, fathomless eyes directly upon you: "You in the third row — your aura carries the mark of 「${activeEpithetTitle(c)}」. Answer one question before this hall: when Heaven's law and your own Dao Heart diverge, which bends?"`,
    choices: [
      { label: "Rise calmly and expound your true Dao without flattery or hesitation", result: (c, rng, A) => {
        bumpDaoInsight(c, 28); cap(c, "comprehension", 2); c.reputation = (c.reputation || 0) + 16; dh(c, 5);
        const w = satisfyWallSafe(c, "dao_debate_epiphany");
        return ["Silence holds the nine-tiered hall for three breaths — then the white-browed elder claps twice in rare delight! \"Clear as winter water!\" Across the gallery, hundreds of cultivators memorize your name and your words.", ...w];
      } },
      { label: "Bow humbly and request a single pointer on refining fallen starlight and bloodlines", result: (c, rng, A) => {
        addStarCoresSafe(c, 1); const bl = temperBloodlineSafe(c, 16);
        cap(c, "soul", 2); c.reputation = (c.reputation || 0) + 9;
        return [`Chuckling softly at your earnest pragmatism, the elder flicks a radiant Celestial Star-Core straight into your sleeve (+1 Star-Core) and speaks two cryptic lines that leave your ${bl.meta.name} humming clearer at ${bl.bloodline.purity}% purity.`];
      } },
      { label: "Present five fresh mountain herbs in classic student courtesy (5 herbs)", cond: c => (c.herbs || 0) >= 5, result: (c, rng, A) => {
        A.herbs(-5); A.qi(0.36); A.karma(12); c.reputation = (c.reputation || 0) + 10; dh(c, 3);
        return ["Respecting ancient etiquette wins a warm smile from the elder. Returning your bow with a gentle finger-tap against your brow, he sends a smooth current of refined qi rolling cleanly into your dantian."];
      } },
    ],
  },

  // --- F38 Living Lineage & Disciples (道统传承·宗门秘殿) ---
  {
    id: "w6_disciple_returns_glory", weight: 7, minRealm: 3, awakened: true, cooldown: 15,
    speaker: c => {
      const disc = livingDisciples(c)[0];
      return disc ? `${disc.name} Returning Up the Mountain Steps` : "A Junior Disciple of Your Lineage";
    },
    text: c => {
      const disc = livingDisciples(c)[0];
      const who = disc ? `Your disciple ${disc.name}` : `A dust-cloaked junior disciple carrying the token of ${sectName(c)}`;
      return `${who} climbs the lantern-lit stone steps at sunset with a torn sleeve, bright eyes, and a sealed bamboo case strapped across their back! Having crossed three prefectures on a lineage errand, they drop to one knee before your hall: "Master, I did not disgrace our mountain gate!"`;
    },
    choices: [
      { label: "Praise them openly before the hall and share the expedition's spoils generously", result: (c, rng, A) => {
        const disc = livingDisciples(c)[0];
        const s = rng.randint(85, 160);
        const h = rng.randint(5, 10);
        if (disc) { bumpAff(disc, 12); disc.power = Math.round((disc.power || 25) * 1.08); }
        A.stones(s); A.herbs(h); sectMerit(c, 12); c.reputation = (c.reputation || 0) + 10; A.happy(8);
        return [`Cheers echo beneath the cedar beams as you lift ${nm(disc, "your disciple")} upright before the whole courtyard! Their sealed case yields ${s} spirit stones and ${h} rare herbs for the hall, while pride shines unmistakably in their eyes.`];
      } },
      { label: "Inspect the strange star-flecked relic tucked at the bottom of their bamboo pack", result: (c, rng, A) => {
        const disc = livingDisciples(c)[0];
        if (disc) bumpAff(disc, 7);
        addStarCoresSafe(c, 1); bumpDaoInsight(c, 18); sectMerit(c, 8);
        return [`Beneath dry travel-wraps gleams a small, genuine Celestial Star-Core (+1 Star-Core) pried from a distant frontier ruin! Examining its markings together yields sharp Dao insight for master and student alike.`];
      } },
      { label: "Remind them that fame fades fast and send them straight into quiet seclusion", result: (c, rng, A) => {
        const disc = livingDisciples(c)[0];
        if (disc) { bumpAff(disc, 6); disc.power = Math.round((disc.power || 25) * 1.12); }
        dh(c, 5); A.karma(8); bumpDaoInsight(c, 14);
        return [`${nm(disc, "Your disciple")}'s flushed pride settles into crisp, grateful stillness. Bowing deeply, they retire to the quiet meditation cliffs — emerging weeks later with steadier qi and deeper loyalty.`];
      } },
    ],
  },
  {
    id: "w6_lineage_codex_epiphany", weight: 6, minRealm: 3, awakened: true, cooldown: 17,
    speaker: () => "Lamp-Lit Vault of the Lineage Codex",
    text: c => {
      const tenet = lineageTenetInfo(c);
      return `Rain patters softly on the roof-tiles above your study as ink-scent curls around the jade slips of 「${tenet.name} · ${tenet.cn}」. Reviewing decades of notes, scars, and hard-won breakthroughs, a quiet clarity strikes you: a lone immortal shines for one age, yet an inscribed Lineage Codex (镇派典籍) illuminates ten generations.`;
    },
    choices: [
      { label: "Inscribe your clearest cultivation commentary into a permanent Lineage Codex", result: (c, rng, A) => {
        const tenet = lineageTenetInfo(c);
        const title = `${(c.name || "Founder").split(/\s+/)[0]}'s ${tenet.name} Treatise`;
        const sect = sectName(c);
        const list = c.lineageCodices = Array.isArray(c.lineageCodices) ? c.lineageCodices : [];
        let saved = null;
        try {
          saved = Meta.recordLineageCodex?.({
            title,
            founderName: c.name || "Unnamed Founder",
            sectName: sect,
            tenetKey: tenet.key,
            daoKey: (c.daos || [])[0] || null,
          });
        } catch (_) { /* ignore */ }
        const codex = saved || { id: `codex_${c.age || 0}`, title, sectName: sect, tenetKey: tenet.key, daoKey: (c.daos || [])[0] || null };
        c.lineageCodices = [codex, ...list.filter(x => x && (x.title !== codex.title || (x.sectName || "") !== (codex.sectName || "")))].slice(0, 6);
        const studied = (c.studiedLineageCodices ||= []);
        const sig = `${codex.title}::${codex.sectName || ""}`;
        if (!studied.includes(codex.id)) studied.push(codex.id);
        if (!studied.includes(sig)) studied.push(sig);
        bumpDaoInsight(c, 26); cap(c, "comprehension", 2); sectMerit(c, 12); c.reputation = (c.reputation || 0) + 12;
        return [`Brush and spirit-ink glide smoothly until cockcrow as you seal 「${title}」 into your Lineage Hall! Setting hard-won truths into lucid script untangles two quiet knots in your own comprehension as well.`];
      } },
      { label: "Affirm a guiding Lineage Tenet over your hall to focus every follower's path", result: (c, rng, A) => {
        const tenets = D.LINEAGE_TENETS || [];
        const pick = D.LINEAGE_TENET_BY_KEY?.[c.lineageTenet] || tenets[(c.age || 0) % Math.max(1, tenets.length)] || lineageTenetInfo(c);
        c.lineageTenet = pick.key;
        A.qi(0.3); dh(c, 4); sectMerit(c, 10); c.reputation = (c.reputation || 0) + 9;
        return [`You hang a freshly carved cedar plaque of 「${pick.name} · ${pick.cn}」 above the inner threshold. A crisp sense of lineage purpose steadies both your hall and your own cultivation.`];
      } },
      { label: "Open the outer reading-porch freely to humble wandering rogue cultivators", result: (c, rng, A) => {
        const loc = curLoc(c);
        A.karma(16); shiftSentimentSafe(c, 14, loc); c.reputation = (c.reputation || 0) + 11; dh(c, 3);
        return ["By week's end, a dozen ragged rogue cultivators sit quietly under your lantern-lit eaves copying foundational breathing notes — carrying warm praise for your lineage across the whole prefecture."];
      } },
    ],
  },
  {
    id: "w6_sect_hall_pilgrims", weight: 6, minRealm: 3, awakened: true, cooldown: 16,
    speaker: () => "Hopeful Pilgrims Beneath the Mountain Archway",
    text: c => `Mist parts below ${locName(c)} to reveal a winding column of earnest youths, scarred veteran wanderers, and incense-bearing craftsmen climbing up to your threshold — drawn by growing tales of ${sectName(c)} and asking to kneel before your Lineage Hall (问道山门).`,
    choices: [
      { label: "Test the steadiest youth's resolve and take them in as a sworn disciple", cond: c => (c.relationships || []).filter(n => n.role === "disciple" && n.alive).length < 3, result: (c, rng, A) => {
        const loc = curLoc(c);
        const disc = A.meet ? A.meet("disciple", { affinity: 40 }) : { name: "Shen Qingshan" };
        sectMerit(c, 10); c.reputation = (c.reputation || 0) + 10; A.karma(10); shiftSentimentSafe(c, 10, loc);
        return [`One quiet, clear-eyed pilgrim endures three hours of wind on the stone steps without swaying a hair's breadth. Lifting ${disc.name} upright as your new disciple fills the mountain gate with bright, fresh promise.`];
      } },
      { label: "Accept their incense offerings and deliver three days of open mountain-gate instruction", result: (c, rng, A) => {
        const s = rng.randint(90, 170);
        const h = rng.randint(5, 9);
        A.stones(s); A.herbs(h); sectMerit(c, 12); bumpDaoInsight(c, 16);
        return [`Three sunrises of clear instruction leave the pilgrims beaming with renewed direction — and their thankful offerings fill your hall's coffer with ${s} spirit stones and ${h} bundles of mountain herbs.`];
      } },
      { label: "Decline new burdens kindly and send every pilgrim home with healing herbs (4 herbs)", cond: c => (c.herbs || 0) >= 4, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.herbs(-4); A.karma(14); dh(c, 4); shiftSentimentSafe(c, 12, loc);
        return ["\"A small gate kept clean outlasts a crowded palace,\" you tell them gently, pressing travel herbs into the weary elders' hands. They descend the ridge speaking only of your quiet grace."];
      } },
    ],
  },

  // --- F39 Heart-Demon Crucible & Three Corpses (心魔劫·斩三尸) ---
  {
    id: "w6_heart_demon_whisper", weight: 7, minRealm: 3, awakened: true, cooldown: 15,
    speaker: () => "Shadow Inside the Heart-Demon Crucible",
    text: c => {
      const haze = Math.round(c.heartDemonHaze || 0);
      const mood = haze >= 35
        ? `Thick crimson-black haze (Heart-Demon Haze ${haze}/100) swirls dangerously around your sea of consciousness!`
        : `Even with a calm mind (Heart-Demon Haze ${haze}/100), a slender thread of ink-black mist creeps across your meditation lotus.`;
      return `At the third watch of night, every candle in your chamber dims to violet ash. ${mood} A reflection wearing your exact face steps out of the dark — smiling lazily as it whispers every buried regret, slight, and unfulfilled hunger inside your Heart-Demon Crucible (心魔劫).`;
    },
    choices: [
      { label: "Enter the Heart-Demon Crucible head-on and cleave your own shadow apart!", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Inner Heart-Demon Phantom", A.power() * rng.uniform(0.86, 1.2), (c.realm + 1) * 13, "rogue"]) : ["Golden Dao-light clashes with ink-black illusion inside your sea of consciousness."];
        if (fightWon(c, res)) {
          shiftHazeSafe(c, -26, "Crucible victory"); dh(c, 8); cap(c, "soul", 3); bumpDaoInsight(c, 20);
          if ((c.realm || 0) >= 5) unlockAchSafe("demon_slayer");
          res.push("Your blade splits the crimson-eyed phantom clean in half! The black mist shatters like winter glass, leaving your sea of consciousness radiant and unshakable.");
        } else if (c.alive) {
          A.heal(-10); shiftHazeSafe(c, 10, "Crucible setback");
          res.push("Cold laughter rattles through your ribs as the shadow slips back into the dark — leaving you bruised and wary (+10 Heart-Demon Haze).");
        }
        return ["\"You are only dust left behind on my road — vanish!\""].concat(res);
      } },
      { label: "Burn sandalwood incense and recite the Clear-Heart Sutra until the mist thins", result: (c, rng, A) => {
        shiftHazeSafe(c, -16, "Clear-Heart meditation"); dh(c, 5); cap(c, "comprehension", 1);
        return ["You refuse to strike or argue with a phantom made of your own breath. Seated straight as a pine until dawn, you watch the dark reflection dissolve quietly back into harmless morning light (−16 Heart-Demon Haze)."];
      } },
      { label: "Drink the shadow's forbidden insight — let obsession sharpen your qi tonight", result: (c, rng, A) => {
        A.qi(0.55); shiftHazeSafe(c, 22, "embraced heart-demon whisper"); A.karma(-10); cap(c, "soul", 1);
        return ["Fire races through your veins as you swallow the dark whisper whole! Your cultivation surges fiercely forward, though crimson haze coils thicker around your Dao Heart (+22 Heart-Demon Haze)."];
      } },
    ],
  },
  {
    id: "w6_three_corpses_reflection", weight: 6, minRealm: 5, awakened: true, cooldown: 17,
    speaker: () => "Obsidian Mirror of the Three Corpses",
    text: c => {
      const done = Array.isArray(c.severedCorpses) ? c.severedCorpses.length : 0;
      const note = done > 0
        ? `Already you have severed ${done}/3 mortal shackles, yet the remaining reflection burns twice as fierce.`
        : "Three distinct masks ripple across your single face — Avarice (贪尸), Wrath (嗔尸), and Delusion (痴尸) — the ancient Trial of Severing the Three Corpses (斩三尸).";
      return `Above the cloud-line of ${locName(c)}, a still black rainwater pool mirrors the stars with uncanny sharpness. Leaning over its rim, you freeze: ${note}`;
    },
    choices: [
      { label: "Draw your Dao-will straight across the pool to sever a clinging Corpse-Shackle", result: (c, rng, A) => {
        const severed = severNextCorpseSafe(c);
        if (severed) {
          bumpDaoInsight(c, 28); A.qi(0.32);
          return [`A silent silver thunderclap splits the obsidian reflection! 「${severed.name} · ${severed.cn}」 peels away like burnt silk and sinks harmlessly into the void — lifting your Soul (+${severed.soulGain}), Dao Heart, and clarity to an immortal height!`];
        }
        shiftHazeSafe(c, -18, "Three Corpses meditation"); dh(c, 6); cap(c, "soul", 2); bumpDaoInsight(c, 20);
        return ["Your silent Dao-stroke ripples cleanly across the obsidian water. Though the final severing awaits a higher gate, the clinging shadows shrink pale and powerless before your gaze (−18 Heart-Demon Haze)."];
      } },
      { label: "Gaze into the black water in effortless stillness until all three masks grow transparent", result: (c, rng, A) => {
        shiftHazeSafe(c, -18, "still mirror"); dh(c, 6); cap(c, "comprehension", 2); cap(c, "soul", 2);
        return ["Without raising sword or mantra, you watch greed, anger, and illusion pass across the water like autumn clouds. By moonset only clear starlight remains upon the pool."];
      } },
      { label: "Listen to the Corpse of Avarice's murmur of a forgotten buried stash beneath the ridge", result: (c, rng, A) => {
        const s = rng.randint(145, 250);
        A.stones(s); shiftHazeSafe(c, 18, "heeded Corpse of Avarice"); A.karma(-12);
        return [`Following the greedy reflection's cold finger beneath a mossy overhang uncovers ${s} tarnished spirit stones — heavy in your pouch, and heavier still upon your quiet mind (+18 Heart-Demon Haze).`];
      } },
    ],
  },

  // --- F40 Upper Nine Heavens & Immortal Envoys (九天飞升·仙使降诏) ---
  {
    id: "w6_celestial_envoy_scroll", weight: 6, minRealm: 5, awakened: true, cooldown: 18,
    speaker: () => "Golden Edict of the Southern Heavenly Gate",
    text: c => `Golden clouds part cleanly above ${locName(c)} without a whisper of wind. Floating downward upon a single shaft of starlight comes an embroidered celestial scroll sealed with the blazing crest of the Southern Heavenly Gate (南天门) — an Upper-Realm Envoy's summons measuring whether your foundation is ready to glimpse the Upper Nine Heavens (九天飞升)!`,
    choices: [
      { label: "Break the golden wax seal and attune your spiritual sense to the Upper Nine Heavens", result: (c, rng, A) => {
        senseUpperHeavensSafe(c);
        bumpDaoInsight(c, 26); cap(c, "soul", 3); dh(c, 5); c.reputation = (c.reputation || 0) + 14;
        return ["Immortal runes lift off the silk like flocks of tiny golden cranes and wheel straight into your sea of consciousness! For one breathtaking instant you behold the towering cloud-arches of the Southern Heavenly Gate — awakening your Ascension Sense toward the Upper Nine Heavens!"];
      } },
      { label: "Answer the celestial scroll with an offering of one Star-Core to invoke an Upper-Realm Boon (1 Star-Core)", cond: c => (c.starCores || 0) >= 1, result: (c, rng, A) => {
        addStarCoresSafe(c, -1);
        senseUpperHeavensSafe(c);
        A.qi(0.5); cap(c, "soul", 3); shiftHazeSafe(c, -16, "celestial scroll boon"); dh(c, 5);
        return ["Your Star-Core floats upward and melts into the blazing seal! In answer, a warm cascade of upper-realm immortal mist pours down through the clouds — washing away Heart-Demon Haze, deepening your Soul, and flooding your dantian with crystalline qi."];
      } },
      { label: "Leave the golden seal unbroken — you will kick open the Heavenly Gate on your own feet", result: (c, rng, A) => {
        dh(c, 7); cap(c, "comprehension", 2); c.reputation = (c.reputation || 0) + 12; bumpDaoInsight(c, 20);
        return ["\"I seek the Great Dao, not a clerk's summons!\" You fold the luminous scroll untouched and watch it dissolve back into bright gold wind. A fierce, unbending freedom straightens your spine."];
      } },
    ],
  },
  {
    id: "w6_ancestor_dream_blessing", weight: 6, minRealm: 3, awakened: true, cooldown: 18,
    speaker: () => {
      const anc = ascendedAncestorOf();
      return anc ? `Ascended Ancestor ${anc.name} (${anc.epithet || "Immortal Hall"})` : "Immortal Ancestor of the Upper Nine Heavens";
    },
    text: c => {
      const anc = ascendedAncestorOf();
      const who = anc
        ? `Enshrined in the Upper Nine Heavens Immortal Hall (九天飞升仙录), ${anc.name} — remembered as 「${anc.epithet || "Immortal Ancestor"}」 —`
        : "A silver-robed Ascended Ancestor whose name echoes across the Upper Nine Heavens Immortal Hall (九天飞升仙录)";
      return `Between midnight and cockcrow, your meditation chamber dissolves into a bridge of quiet starlight arching above clouds of liquid jade. ${who} steps out of the golden mist with a serene smile: "The road below grows steeper in every age, child of the mortal realm. Name what your heart seeks most tonight."`;
    },
    choices: [
      { label: "Bow respectfully and receive the Ascended Ancestor's Celestial Blessing", result: (c, rng, A) => {
        A.qi(0.45); bumpDaoInsight(c, 24); shiftHazeSafe(c, -15, "ancestor dream blessing");
        addStarCoresSafe(c, 1); dh(c, 5);
        return ["A warm immortal palm touches your crown! When you open your eyes to dawn sparrows outside your window, your meridians hum with bright qi, inner clouds have vanished, and a luminous Celestial Star-Core rests quietly beside your teacup (+1 Star-Core)."];
      } },
      { label: "Ask what trials truly await beyond the Southern Heavenly Gate and Star-River Bridge", result: (c, rng, A) => {
        senseUpperHeavensSafe(c);
        bumpDaoInsight(c, 28); cap(c, "comprehension", 3); dh(c, 6);
        return ["The ancestor speaks softly of three towering thresholds — the Southern Heavenly Gate, the Star-River Tribulation Bridge, and the Empyrean Dao Throne. You wake with crystal-clear insight and your Ascension Sense kindled."];
      } },
      { label: "Ask the ancestor to pour their golden blessing onto the mortal valley below instead", result: (c, rng, A) => {
        const loc = curLoc(c);
        const nextVein = reshapeVeinSafe(c, loc, 1);
        shiftProsperitySafe(loc, 9); shiftSentimentSafe(c, 16, loc); A.karma(22); A.happy(8);
        return [`A soft laugh ripples across the starlight bridge as golden dew rains silently over ${locName(c)}! By morning, dry wells brim sweet and the local Spirit Vein rises to Grade ${nextVein}/5 — earning quiet awe across the hills.`];
      } },
    ],
  },

  /* =========================================================================
   * WAVE 6: THREE MULTI-TURN BRANCHING DIALOGUES
   * (盲目观星老道 · 太古血脉丹师 · 九天金甲仙使)
   * ========================================================================= */

  // 1. Blind Stargazer reading your constellation, omen seal & starfall fate (星象命盘)
  {
    id: "dlg_w6_star_diviner", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Old Master Xing — The Blind Stargazer",
    text: c => {
      const con = currentConstellationSafe(c);
      const cores = c.starCores || 0;
      const coreLine = cores > 0
        ? ` Even blind, I hear ${cores} Celestial Star-Core${cores > 1 ? "s" : ""} humming faintly inside your sleeve like trapped cicadas!`
        : " Your sleeve holds no fallen starlight yet, though the upper vault already turns toward your shadow.";
      return `On a frost-rimmed pagoda balcony overlooking ${locName(c)}, a blind Taoist in a faded indigo robe turns a jade Star-Chart Astrolabe (星象命盘) slowly beneath his fingertips. As you step onto the terrace, he smiles toward the midnight sky: "Halt your breath, 「${activeEpithetTitle(c)}」! Tonight 「${con.name} · ${con.cn}」 rules the dome above your crown.${coreLine} Tell an old stargazer: when you look up at the wheeling constellations, do you seek an auspicious omen to smooth your road, a fallen meteor to forge into strength, or a way to read Heaven's hidden chess-board yourself?"`;
    },
    choices: [
      { label: "\"Cast the Star-Chart for me, Master Xing — what auspicious omen answers this year?\"", result: () => ({
        speaker: "Old Master Xing — The Blind Stargazer",
        text: "Old Master Xing clicks three silver rings of his jade astrolabe into alignment until pale starlight pools between his palms. \"Heaven never hands out two crowns in one season! The turning rings offer two clear doors tonight: a Sky-Opening Omen (开天吉兆) to steady your next breakthrough, or a Clear-Heart Star (澄心明镜) to wash lurking Heart-Demon Haze out of your mind. Or — if you can spare sixty spirit stones for star-sand — I will trace where a fresh Starfall Crater is falling right now!\"",
        choices: [
          { label: "\"Seal the Sky-Opening Omen upon my dantian for the road ahead.\"", result: () => ({
            speaker: "Old Master Xing — The Blind Stargazer",
            text: "Two slender fingers tap a glowing silver sigil straight onto your brow; the astrolabe rings chime like temple bells. \"The Sky-Opening Omen (开天吉兆) sits cleanly on your fate now! Before you walk back down the steps, tell me honestly: will you use that grace to push boldly for a higher realm, or to quiet your meridians first?\"",
            choices: [
              { label: "\"Press boldly toward the next realm — Heaven favors decisive feet.\"", result: (c, rng, A) => {
                const omen = setOmenSafe(c, "auspice_break");
                A.qi(0.36); bumpDaoInsight(c, 18); cap(c, "luck", 2);
                return [`Old Master Xing laughs into the cold wind. With 「${omen.name} · ${omen.cn}」 gleaming upon your dantian, brisk qi and crisp fortune align smoothly behind your next climb.`];
              } },
              { label: "\"Quiet my meridians first — haste cracks more foundations than storms do.\"", result: (c, rng, A) => {
                const omen = setOmenSafe(c, "auspice_break");
                dh(c, 6); shiftHazeSafe(c, -12, "stargazer counsel"); cap(c, "soul", 2);
                return [`"Wise beyond your years," the blind Taoist murmurs in approval. 「${omen.name} · ${omen.cn}」 settles deep and steady within your sea of consciousness, clearing lingering haze and fortifying your Dao Heart.`];
              } },
            ],
          }) },
          { label: "\"Set the Clear-Heart Star upon me — a calm mind outlasts every storm.\"", result: (c, rng, A) => {
            const omen = setOmenSafe(c, "auspice_calm");
            dh(c, 5); cap(c, "soul", 2); bumpDaoInsight(c, 16);
            return [`Pale moonlight ripples outward from the jade rings as 「${omen.name} · ${omen.cn}」 washes through your mind, purging Heart-Demon Haze and leaving every meridian cool as spring water.`];
          } },
          { label: "\"Scatter sixty stones of star-sand — point me toward a falling Starfall Crater!\" (60 stones)", cond: c => (c.spiritStones || 0) >= 60, result: (c, rng, A) => {
            const loc = curLoc(c);
            A.stones(-60);
            const omen = setOmenSafe(c, "auspice_wealth");
            spawnStarfallSafe(c, rng, loc);
            addStarCoresSafe(c, 1);
            unlockAchSafe("star_seer");
            return [`Star-sand flares brilliant gold across the bronze plate! Following Master Xing's precise bearing into the eastern hills, you recover a smoking Celestial Star-Core (+1 Star-Core) beneath the 「${omen.name} · ${omen.cn}」 while marking a fresh Starfall Crater near ${locName(c)}.`];
          } },
        ],
      }) },
      { label: "\"Teach me to read the Star-Chart myself — I would rather hold the compass than borrow a reading.\"", result: () => ({
        speaker: "Old Master Xing — The Blind Stargazer",
        text: "The blind stargazer lifts his sightless gaze with a sharp, delighted grin. \"Now THAT sounds like a true seeker of the Nine Heavens! Most cultivators want a lucky slip tucked in their pocket; scarcely one in a thousand asks for the arithmetic of the stars. Sit beside the parapet — shall I instruct you in weaving star-coordinates into Formation Arrays, or in sensing how constellations stir the realm's martial tide?\"",
        choices: [
          { label: "\"Show me how star-coordinates lock Formation Arrays into the earth.\"", result: (c, rng, A) => {
            bumpArray(c, 7); bumpDaoInsight(c, 22); cap(c, "comprehension", 2);
            return ["Until frost silvers your shoulders, Master Xing guides your fingers across the etched astrolabe grooves — showing how every terrestrial Spirit Vein mirrors a constellation overhead (+7 Formation Mastery, +22 Dao Insight)."];
          } },
          { label: "\"Teach me how martial constellations sharpen sword-edge and combat timing.\"", result: (c, rng, A) => {
            const omen = setOmenSafe(c, "auspice_blade");
            bumpDaoInsight(c, 20); cap(c, "soul", 2); A.qi(0.28);
            return [`Tracing the razor arc of the White Tiger and Seven-Killings stars locks 「${omen.name} · ${omen.cn}」 cleanly into your stance — leaving your spiritual sense keen as drawn frost.`];
          } },
        ],
      }) },
      { label: "\"Stars wheel far above mortal dust — my own blade and Dao Heart decide my fate.\"", result: () => ({
        speaker: "Old Master Xing — The Blind Stargazer",
        text: "Old Master Xing bursts into ringing laughter that startles roosting cranes off the pagoda roof. \"Heaven-defying pride! Every generation needs a few stubborn souls who refuse to bow to their own star-chart. Take a small parting gift from a blind old man before you go: a raw fallen Star-Core fragment to temper your pride, or my honest warning about the Heart-Demon Haze that dogs defiant climbers.\"",
        choices: [
          { label: "\"I will take the fallen Star-Core fragment — steel always welcomes star-iron.\"", result: (c, rng, A) => {
            addStarCoresSafe(c, 1); dh(c, 4); c.reputation = (c.reputation || 0) + 8;
            return ["He tosses a humming blue-gold shard through the dark without missing your palm by a hair (+1 Star-Core). \"Go split a few heavens with it, young friend!\""];
          } },
          { label: "\"Speak your warning about Heart-Demon Haze — even defiant blades need a whetstone.\"", result: (c, rng, A) => {
            shiftHazeSafe(c, -18, "Master Xing's warning"); dh(c, 6); cap(c, "comprehension", 2);
            return ["Over one bitter cup of star-dew tea, Master Xing names the three hidden cracks where pride curdles into inner demons. Leaving at dawn, your mind stands clearer and calmer than it has in years (−18 Heart-Demon Haze)."];
          } },
        ],
      }) },
    ],
  },

  // 2. Ancient Bloodline Apothecary examining your ancestral marrow (血脉觉醒)
  {
    id: "dlg_w6_bloodline_sage", weight: 6, minRealm: 2, awakened: true, cooldown: 20,
    speaker: () => "Grand Apothecary Xue — Keeper of the Ancestral Marrow",
    text: c => `Inside a bamboo medicine-pavilion perfumed with dragon-amber and crushed phoenix-ash in ${locName(c)}, an ancient white-haired apothecary pauses mid-mortar as your pulse brushes his spiritual sense. Setting down his jade pestle, he murmurs in hushed astonishment: "Hold still, young cultivator! Beneath ordinary flesh and qi, I hear the unmistakable echo of ${bloodlineLabelOf(c)}! Most mortals carry that treasure to their graves without ever waking it. Will you let an old blood-physician examine your marrow?"`,
    choices: [
      { label: "\"Examine my meridians, Elder Xue — I wish to awaken every spark within my blood.\"", result: () => ({
        speaker: "Grand Apothecary Xue — Keeper of the Ancestral Marrow",
        text: "Three withered fingers press lightly against your wrist; crimson-gold light flickers briefly beneath your skin before settling. \"Fine marrow — not diluted by muddy shortcuts!\" Elder Xue nods briskly toward his glowing bronze cauldron. \"I can brew a Pure Marrow Awakening Decoction right now. Give me eight fresh spirit herbs for a gentle cleansing bath, drop a Celestial Star-Core into the flame to ignite a true Sovereign surge, or endure my bare-handed meridian-unblocking needles without spending a coin.\"",
        choices: [
          { label: "\"Drop a Celestial Star-Core into the cauldron for a grand Bloodline awakening!\" (1 Star-Core)", cond: c => (c.starCores || 0) >= 1, result: () => ({
            speaker: "Grand Apothecary Xue — Keeper of the Ancestral Marrow",
            text: "Your Star-Core plunges into the steaming bronze vessel and erupts in luminous five-colored mist! Elder Xue's eyes blaze behind his silver brows: \"Now choose how we seal the vessel, child — pour the condensed star-marrow into raw Bloodline Purity, or split half into your flesh and Dao Heart so your foundation never cracks under the surge?\"",
            choices: [
              { label: "\"Pour every drop into pure Bloodline Awakening — let the ancestral sovereign roar!\"", result: (c, rng, A) => {
                addStarCoresSafe(c, -1);
                const res = temperBloodlineSafe(c, 52);
                cap(c, "constitution", 2); A.qi(0.32);
                return [`A primal phantom of ${res.meta.name} (${res.meta.cn}) unfurls behind your shoulders as the cauldron empties in one golden breath! Your bloodline leaps to ${res.rankTitle} (${res.bloodline.purity}% purity)${res.rankedUp ? " — breaking through to a higher ancestral rank!" : "!"}`];
              } },
              { label: "\"Balance the star-marrow between Bloodline purity, tempered bone, and Dao Heart.\"", result: (c, rng, A) => {
                addStarCoresSafe(c, -1);
                const res = temperBloodlineSafe(c, 34);
                addBodyTemperSafe(c, 120); dh(c, 6); purgeToxSafe(c, 16);
                return [`Warm harmony settles through bone, blood, and mind alike! ${res.meta.name} (${res.meta.cn}) rises smoothly to ${res.rankTitle} (${res.bloodline.purity}% purity) while your frame hardens and your Dao Heart gleams spotless.`];
              } },
            ],
          }) },
          { label: "\"Use eight spirit herbs to brew a gentle Marrow-Cleansing Bath.\" (8 herbs)", cond: c => (c.herbs || 0) >= 8, result: (c, rng, A) => {
            A.herbs(-8);
            const res = temperBloodlineSafe(c, 32);
            purgeToxSafe(c, 18); A.heal(10); c.alchemySkill = (c.alchemySkill || 0) + 4;
            return [`Eight fragrant herbs melt into luminous amber broth. Soaking until dusk lifts ${res.meta.name} (${res.meta.cn}) to ${res.rankTitle} (${res.bloodline.purity}% purity), washes out pill toxins, and teaches you four subtle apothecary strokes (+4 Alchemy skill).`];
          } },
          { label: "\"Use your bare-handed meridian needles — I can endure the sting.\"", result: (c, rng, A) => {
            A.heal(-6);
            const res = temperBloodlineSafe(c, 22);
            addBodyTemperSafe(c, 85); cap(c, "constitution", 1);
            return [`Nine silver needles flash across your spine like lightning! Sweat beads your forehead as dormant channels snap open — waking ${res.meta.name} (${res.meta.cn}) to ${res.rankTitle} (${res.bloodline.purity}% purity).`];
          } },
        ],
      }) },
      { label: "\"Which primordial bloodline sleeps deepest in the Nine Heavens — and can an heir inherit it?\"", result: () => ({
        speaker: "Grand Apothecary Xue — Keeper of the Ancestral Marrow",
        text: "Elder Xue sets two porcelain cups of bitter ginseng tea between you, smiling gently. \"Azure Dragon, Vermilion Phoenix, Ancient Sword-Bone, Void-Star, Nine-Yin, Chaos-Gourd — six crowns forged in bygone eras! Refine yours high enough and even your descendants carry its ember across generations. Tell me: would you rather study my ancestral bloodline ledger to sharpen your own alchemy, or donate eighty spirit stones so my clinic can treat rootless mortal youths?\"",
        choices: [
          { label: "\"Study your ancient bloodline ledger beside the lamp until sunset.\"", result: (c, rng, A) => {
            c.alchemySkill = (c.alchemySkill || 0) + 5; bumpDaoInsight(c, 22); cap(c, "comprehension", 2);
            return ["Turning pages bound in silk and dried cedar leaf reveals how primordial physiques channel spirit-qi without bruising mortal veins (+5 Alchemy skill, +22 Dao Insight)."];
          } },
          { label: "\"Leave eighty spirit stones for your mortal clinic — great lineages begin with mercy.\" (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
            const loc = curLoc(c);
            A.stones(-80);
            const res = temperBloodlineSafe(c, 26);
            A.karma(18); shiftSentimentSafe(c, 15, loc); dh(c, 5);
            return [`Elder Xue bows low in rare emotion and presses a warm jade salve into your sleeve in gratitude — purifying ${res.meta.name} to ${res.bloodline.purity}% purity while your generosity echoes through ${locName(c)}.`];
          } },
        ],
      }) },
      { label: "\"Ancestral blood is only borrowed armor — I will temper my spirit without leaning on ancestors.\"", result: () => ({
        speaker: "Grand Apothecary Xue — Keeper of the Ancestral Marrow",
        text: "The white-haired apothecary pauses, then nods slowly with deep respect. \"A thousand proud clan heirs brag of dragon blood and perish at Foundation Establishment; a clear heart climbs past the clouds on plain stone sandals. Still, take one clean kindness from my shelves before you leave: a toxicity-purging tea, or a quiet blessing for your Dao Heart.\"",
        choices: [
          { label: "\"Drink the toxicity-purging mountain tea and thank him warmly.\"", result: (c, rng, A) => {
            purgeToxSafe(c, 24); A.heal(8); dh(c, 4);
            return ["Clean herbal bitterness sweeps every stubborn dreg out of your meridians, leaving your breath buoyant as spring wind."];
          } },
          { label: "\"Trade three quiet lessons on discipline and part as peers.\"", result: (c, rng, A) => {
            dh(c, 6); shiftHazeSafe(c, -14, "apothecary serenity"); cap(c, "soul", 2);
            return ["You bow as equals beneath the hanging herb-bundles. Walking back into the street, your Dao Heart sits serene and unclouded (−14 Heart-Demon Haze)."];
          } },
        ],
      }) },
    ],
  },

  // 3. Upper-Realm Golden-Armored Envoy testing your Ascension resolve (九天飞升)
  {
    id: "dlg_w6_celestial_envoy", weight: 6, minRealm: 4, awakened: true, cooldown: 20,
    speaker: () => "Envoy Jin — Golden-Armored Herald of the Nine Heavens",
    text: c => {
      const ap = ensureAscensionSafe(c);
      const haze = Math.round(c.heartDemonHaze || 0);
      const statusNote = ap.sensed
        ? "Your Ascension Sense already rings against the Southern Heavenly Gate (南天门)!"
        : "Though the Lower Realm still veils your eyes from the Upper Gate, your cultivation ripples already brush our cloud-ledgers.";
      return `Thunder rolls once across a cloudless sunset above ${locName(c)} as a towering figure clad in engraved golden immortal armor steps smoothly out of a parting rift of starlight! Holding a halberd etched with nine heavenly seals, Envoy Jin fixes clear amber eyes upon you: "Cultivator of the ${realmName(c.realm)} — ${statusNote} Your sea of consciousness currently carries ${haze}/100 Heart-Demon Haze. Answer before the Upper Nine Heavens: why do you seek to shatter the mortal sky?"`;
    },
    choices: [
      { label: "\"I climb to witness the boundless Great Dao beyond this small cage of clouds.\"", result: () => ({
        speaker: "Envoy Jin — Golden-Armored Herald of the Nine Heavens",
        text: "The golden-armored envoy lowers his halberd butt softly onto the wind, a flicker of true respect warming his austere gaze. \"Neither greed for longevity nor petty tyranny — pure Dao-hunger! Still, words weigh less than dust at the Southern Heavenly Gate (南天门). Prove your resolve right here: cross three strokes against my suppressed golden projection, or bare your Dao Heart beneath my Mirror of Clear Heavens!\"",
        choices: [
          { label: "\"Bring down your halberd projection — let steel measure my Ascension resolve!\"", result: () => ({
            speaker: "Envoy Jin — Golden-Armored Herald of the Nine Heavens",
            text: "Golden lightning coils down Envoy Jin's spear-shaft as he restricts his aura cleanly to your realm! \"Good! Name your stance before we clash — strike directly to test raw power, or anchor your breathing to burn away Heart-Demon Haze in the pressure of immortal lightning?\"",
            choices: [
              { label: "\"Strike straight at his golden halberd with everything I have forged!\"", result: (c, rng, A) => {
                senseUpperHeavensSafe(c);
                const res = A.fight ? A.fight(["Golden-Armored Envoy Projection", A.power() * rng.uniform(0.88, 1.22), (c.realm + 1) * 14, "rogue"]) : ["Golden halberd-light and mortal sword-qi thunder above the cloud-sea."];
                if (fightWon(c, res)) {
                  addStarCoresSafe(c, 1); bumpDaoInsight(c, 28); c.reputation = (c.reputation || 0) + 18; dh(c, 6);
                  res.push("Your final blow cracks the golden projection into drifting sparks! Envoy Jin laughs aloud from the clouds and drops a Celestial Star-Core into your hand: \"We shall meet again at the Southern Heavenly Gate!\"");
                } else if (c.alive) {
                  A.heal(-10); bumpDaoInsight(c, 18); dh(c, 4);
                  res.push("The halberd's shockwave drives you down onto one knee, yet Envoy Jin nods in genuine approval: \"Unbroken eyes! Remember the weight of that stroke when you climb the Star-River Bridge.\"");
                }
                return ["\"Lower your aura to my realm and witness a mortal's Dao!\""].concat(res);
              } },
              { label: "\"Use his immortal lightning pressure as a furnace to purge my Heart-Demon Haze!\"", result: (c, rng, A) => {
                senseUpperHeavensSafe(c);
                A.heal(-7); shiftHazeSafe(c, -28, "Envoy lightning purge"); dh(c, 8); cap(c, "soul", 3);
                return ["You plant your heels and let Envoy Jin's golden thunder wash straight through your sea of consciousness without flinching! Every clinging shadow burns away into clear sunrise mist (−28 Heart-Demon Haze, Ascension Sense awakened)."];
              } },
            ],
          }) },
          { label: "\"Step calmly beneath the Mirror of Clear Heavens and lay my Dao Heart bare.\"", result: (c, rng, A) => {
            senseUpperHeavensSafe(c);
            shiftHazeSafe(c, -18, "Mirror of Clear Heavens"); dh(c, 7); bumpDaoInsight(c, 24); cap(c, "soul", 2);
            return ["Clear golden light rings like jade chimes as the celestial mirror reflects your unshaken spirit! Envoy Jin salutes with clasped gauntlets: \"Clean foundation — the Upper Gate remembers your tread.\""];
          } },
        ],
      }) },
      { label: "\"I climb to shelter those I love and carve a lasting lineage across every era.\"", result: () => ({
        speaker: "Envoy Jin — Golden-Armored Herald of the Nine Heavens",
        text: "Envoy Jin's stern jaw softens by a fraction. \"Many immortals sever every human thread to climb lighter — only to sit hollow for ten thousand years atop cold jade thrones. Tell me: would you swear a solemn Heavenly Vow before me to anchor that devotion, or ask how Ascended Ancestors watch over the lower realms from the Immortal Hall?\"",
        choices: [
          { label: "\"Witness my oath — I bind my resolve to a Heavenly Vow before the Upper Skies.\"", result: (c, rng, A) => {
            senseUpperHeavensSafe(c);
            const vRes = swearVowSafe(c, "realm_patron");
            dh(c, 6); A.karma(16); shiftHazeSafe(c, -12, "celestial witness");
            return [vRes.sworn
              ? `Golden runes seal across the evening sky as Envoy Jin witnesses your 「${vRes.vow.name} · ${vRes.vow.cn}」! "Carry that flame unbroken to the Southern Heavenly Gate."`
              : "Though your ledger already holds two mighty vows, Envoy Jin bows to your steadfast constancy — awakening your Ascension Sense and warming your Dao Heart."];
          } },
          { label: "\"Tell me how Ascended Ancestors bless those still walking beneath the clouds.\"", result: (c, rng, A) => {
            senseUpperHeavensSafe(c);
            bumpDaoInsight(c, 24); A.qi(0.38); sectMerit(c, 12); A.karma(12);
            return ["Envoy Jin speaks of the Upper Nine Heavens Immortal Hall (九天飞升仙录), where every ascendant's Dao-lamp shines down through starlight across generations. Your spirit surges with luminous purpose."];
          } },
        ],
      }) },
      { label: "\"Keep your golden armor and cloud-ledgers — when I ascend, I come as nobody's subject.\"", result: () => ({
        speaker: "Envoy Jin — Golden-Armored Herald of the Nine Heavens",
        text: "A low rumble of amused thunder shakes the pines as Envoy Jin rests his golden halberd across one armored shoulder. \"Ha! Every few thousand years a defiant sovereign climbs out of the lower dust swearing to overturn the Nine Heavens themselves! Shall I leave you a Celestial Star-Core to see how sharp your rebellion grows — or depart in silence so you owe the Upper Court nothing at all?\"",
        choices: [
          { label: "\"Toss down the Star-Core — I owe no favors for spoils won by nerve.\"", result: (c, rng, A) => {
            senseUpperHeavensSafe(c);
            addStarCoresSafe(c, 1); c.reputation = (c.reputation || 0) + 14; dh(c, 5);
            return ["Envoy Jin laughs loudly and flicks a blazing Celestial Star-Core cleanly into your palm (+1 Star-Core) before stepping back through the closing golden cloud-rift."];
          } },
          { label: "\"Depart in silence — my path owes neither coin nor blessing to the Celestial Court.\"", result: (c, rng, A) => {
            senseUpperHeavensSafe(c);
            dh(c, 8); cap(c, "soul", 3); bumpDaoInsight(c, 22);
            return ["Respect flickers unmistakably across the armored herald's eyes. Without another syllable, the golden rift snaps shut — leaving your Dao Heart forged hard as unyielding mountain iron."];
          } },
        ],
      }) },
    ],
  },

  /* =========================================================================
   * WAVE 6: TWO THREE-STAGE SAGAS (星陨天命 · 九天飞升)
   * ========================================================================= */

  // — Saga 1: Starfall of Destiny (星陨天命) — hunting a primordial Fallen Star
  //   across the realm, outdueling star-hunters, and forging destiny & starCores.
  {
    id: "starfall_destiny_start", arc: true, weight: 8, minRealm: 3, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "starfall_destiny") === 0,
    speaker: () => "Omen of the Primordial Fallen Star",
    text: c => {
      const con = currentConstellationSafe(c);
      return `At midnight above ${locName(c)}, the vault of 「${con.name} · ${con.cn}」 tears open like indigo silk! Unlike ordinary meteors, a single primordial star — blazing white-gold with nine trailing tails — arcs silently across the entire horizon and vanishes beyond the distant mountain chains. Every jade astrolabe in the realm shatters simultaneously as a resonant whisper brushes your sea of consciousness: 「星陨天命 · Starfall of Destiny」 has descended!`;
    },
    choices: [
      { label: "Cast an immediate Star-Chart Divination to lock onto the Fallen Star's trajectory", result: (c, rng, A) => {
        const loc = curLoc(c);
        setOmenSafe(c, "auspice_break");
        spawnStarfallSafe(c, rng, loc);
        bumpArray(c, 5); cap(c, "soul", 2);
        arcSet(c, "starfall_destiny", 1, { path: "diviner", startLoc: loc?.id ?? 0 });
        return ["While rival sects scramble blindly into the dark, your calm Star-Chart readings plot the exact mountain-chain where the primordial star broke atmosphere! (Starfall of Destiny begins: trace the blazing star-trail.)"];
      } },
      { label: "Ride out immediately along the glowing ash-fall to seize scattered star-fragments", result: (c, rng, A) => {
        const loc = curLoc(c);
        spawnStarfallSafe(c, rng, loc);
        addStarCoresSafe(c, 1); A.qi(0.28);
        arcSet(c, "starfall_destiny", 1, { path: "hunter", startLoc: loc?.id ?? 0 });
        return ["By dawn you have already pried a humming silver shard (+1 Star-Core) from the star's outer wake — its warm pulse tugging steadily like a compass needle toward the main impact site. (Starfall of Destiny begins: hunt the primordial crater.)"];
      } },
      { label: "Gather eighty spirit stones' worth of star-quench seals and hire frontier trackers (80 stones)", cond: c => (c.spiritStones || 0) >= 80, result: (c, rng, A) => {
        const loc = curLoc(c);
        A.stones(-80);
        spawnStarfallSafe(c, rng, loc);
        c.reputation = (c.reputation || 0) + 10; shiftProsperitySafe(loc, 5);
        arcSet(c, "starfall_destiny", 1, { path: "expedition", startLoc: loc?.id ?? 0 });
        return ["Your spirit stones equip veteran Starfall Frontier scouts and frost-jade containment seals — putting you days ahead of slower sect caravans. (Starfall of Destiny begins: march upon the fallen star.)"];
      } },
      { label: "Turn away from falling stars — destiny chased too fiercely burns the hand", result: (c, rng, A) => {
        arcSet(c, "starfall_destiny", 99); dh(c, 4); shiftHazeSafe(c, -8, "declined starfall race");
        return ["You close your shutters against the silver glare and return to steady breath. Seasons later, ballads tell of bloody sect clashes over a cooling crater far beyond the northern pass."];
      } },
    ],
  },
  {
    id: "starfall_destiny_trial", arc: true, weight: 23, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "starfall_destiny") === 1 && arcYears(c, "starfall_destiny") >= 2,
    speaker: () => "Ambush at the Shattered Star-Ridge",
    text: c => {
      const p = arcOf(c, "starfall_destiny")?.path;
      const edgeNote = p === "diviner"
        ? " Your earlier Star-Chart readings already warned you where the rival banners hide in the silver fog."
        : "";
      return `Two years of following burning star-dust across five valleys bring you to the smoking rim of the Primordial Starfall Basin outside ${locName(c)}. Down in the glowing obsidian bowl pulses the unbroken heart of the Fallen Star — yet three ruthless Star-Hunter elders drop from the starlit crags to bar the narrow descent!${edgeNote}`;
    },
    choices: [
      { label: "Break through the Star-Hunter elders' cordon by sheer steel and Dao-might", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Star-Hunter Sect Elder", A.power() * rng.uniform(0.86, 1.2), (c.realm + 1) * 13, "rogue"]) : ["Starlight sparks against colliding blades along the obsidian ridge."];
        if (fightWon(c, res)) {
          addStarCoresSafe(c, 1); c.reputation = (c.reputation || 0) + 14; A.stones(rng.randint(110, 200));
          arcSet(c, "starfall_destiny", 2, { edge: "valor" });
          res.push("Your sweeping counter-stroke sends the chief Star-Hunter skidding off the basalt ridge! Seizing a fallen Star-Core from his sash (+1 Star-Core), you descend unopposed toward the glowing heart.");
        } else if (c.alive) {
          A.heal(-10); arcSet(c, "starfall_destiny", 2, { edge: "scarred" });
          res.push("A scorching star-lance clips your shoulder before a sudden gravity-wave from the crater throws the rival elders backward — leaving the smoking descent open to your bruised boots.");
        }
        return ["\"This star fell for whoever dares stand in its fire — make way!\""].concat(res);
      } },
      { label: "Invert the crater's swirling astral gravity with a Star-Locking Formation Array", result: (c, rng, A) => {
        if (rng.random() < 0.46 + (c.arraySkill || 0) / 135 + (c.comprehension || 0) / 260) {
          bumpArray(c, 7); addStarCoresSafe(c, 1); bumpDaoInsight(c, 20);
          arcSet(c, "starfall_destiny", 2, { edge: "array" });
          return ["Seven jade stakes hum in luminous phase! The crater's own falling-star pressure flips skyward, pinning the stunned Star-Hunter elders to the cliff while opening a clean starlight path straight to the core (+1 Star-Core, +7 Formation Mastery)."];
        }
        A.heal(-8); bumpArray(c, 3); arcSet(c, "starfall_destiny", 2, { edge: "scarred" });
        return ["A jagged gravity-backlash bruises your ribs before the formation snaps shut — ragged, yet sturdy enough to lock your rivals outside the crater rim."];
      } },
      { label: "Parley smoothly — yield the outer Starfall Ore shards to the hunters in exchange for the central core", result: (c, rng, A) => {
        cap(c, "charm", 2); A.karma(10); c.reputation = (c.reputation || 0) + 10;
        arcSet(c, "starfall_destiny", 2, { edge: "pact" });
        return ["Weighing your calm posture against the lethal pressure radiating from the pit, the pragmatic Star-Hunter elders agree to harvest the rich outer ore-vein while clearing the road straight to the star's singing heart."];
      } },
    ],
  },
  {
    id: "starfall_destiny_climax", arc: true, weight: 30, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "starfall_destiny") === 2 && arcYears(c, "starfall_destiny") >= 2,
    speaker: () => "Heart of the Primordial Fallen Star",
    text: c => `At the silent center of the vitrified crater near ${locName(c)} hovers a crystalline sphere of liquid indigo and gold — the intact Heart of the Primordial Fallen Star (星陨天命). Its pulse harmonizes simultaneously with your dantian, your bloodline, and the constellations overhead. One decisive choice will forge what this fallen star becomes in your destiny!`,
    choices: [
      { label: "Refine the Fallen Star's heart into pure Celestial Star-Cores and a Sovereign Star-Omen", result: (c, rng, A) => {
        arcSet(c, "starfall_destiny", 99);
        addStarCoresSafe(c, 3);
        const omen = setOmenSafe(c, "auspice_break");
        grantSpecSafe(c, "starfall_ore", 1);
        unlockAchSafe("star_seer");
        A.qi(0.9); bumpDaoInsight(c, 34); cap(c, "luck", 3); c.reputation = (c.reputation || 0) + 20; dh(c, 6);
        A.note(`Claimed the Heart of the Primordial Fallen Star and condensed three Celestial Star-Cores (星陨天命).`);
        return [`Holding your breath beneath a rain of golden sparks, you split the hovering sphere cleanly along its astral seams — claiming three radiant Celestial Star-Cores (+3 Star-Cores), a billet of Starfall Meteoric Ore, and an incandescent 「${omen.name} · ${omen.cn}」!`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Swallow the star-heart into your Pocket Grotto & Bloodline to forge an inner firmament", result: (c, rng, A) => {
        arcSet(c, "starfall_destiny", 99);
        addStarCoresSafe(c, 2);
        const gRes = advanceGrottoSafe(c, 55, true);
        const bRes = temperBloodlineSafe(c, 45);
        unlockAchSafe("star_seer");
        A.qi(0.8); cap(c, "soul", 3); dh(c, 6); c.reputation = (c.reputation || 0) + 18;
        A.note(`Fused the Primordial Fallen Star into inner Pocket Grotto and Bloodline (星陨天命).`);
        return [`Liquid starlight cascades straight into your dantian! Inside your chest, 「${gRes.stage.name} · ${gRes.stage.cn}」 (Tier ${gRes.grotto.tier}/4) blooms beneath a miniature galaxy while ${bRes.meta.name} (${bRes.meta.cn}) surges to ${bRes.rankTitle} (${bRes.bloodline.purity}% purity) — with two spare Star-Cores still glowing in your palm (+2 Star-Cores)!`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
      { label: "Anchor the Fallen Star into the valley bedrock to turn this land into an eternal Star-Vein", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "starfall_destiny", 99);
        addStarCoresSafe(c, 1);
        const nextVein = reshapeVeinSafe(c, loc, 2);
        unlockAchSafe("star_seer");
        shiftProsperitySafe(loc, 14); shiftUnrestSafe(loc, -14); shiftSentimentSafe(c, 24, loc);
        A.karma(30); bumpDaoInsight(c, 36); dh(c, 7); c.reputation = (c.reputation || 0) + 22;
        recordWorldLegacySafe(c, {
          kind: "vein",
          veinGrade: nextVein,
          locName: locName(c),
          summary: `Anchored the Primordial Fallen Star beneath ${locName(c)}, elevating its earth into a singing Star-Vein (星陨天命).`,
        });
        A.note(`Anchored the Primordial Fallen Star into ${locName(c)}'s Spirit Vein (星陨天命).`);
        return [`Setting personal greed aside, you press the blazing sphere gently into the cracked granite floor! Silver-gold veins spiderweb across ten leagues of mountain earth — lifting ${locName(c)}'s Spirit Vein to Grade ${nextVein}/5 while leaving a single luminous Star-Core resting gratefully in your palm (+1 Star-Core).`, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
    ],
  },

  // — Saga 2: Gate of the Nine Heavens (九天飞升) — high-realm path toward the
  //   Upper Heavenly Gate, confronting inner demons and celestial envoys.
  {
    id: "nine_heavens_ascension_start", arc: true, weight: 9, minRealm: 6, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "nine_heavens_ascension") === 0,
    speaker: () => "Thunder Above the Southern Heavenly Gate",
    text: c => `High above the cloud-sea crowning ${locName(c)}, the mortal sky splits silently into nine shimmering rings of pale gold — revealing for three breathtaking heartbeats the colossal archway of the Southern Heavenly Gate (南天门)! Immortal bells roll across ten thousand li, awakening a profound call inside your dantian: the high-realm pilgrimage of 「九天飞升 · Gate of the Nine Heavens」 has opened before you!`,
    choices: [
      { label: "Answer the golden chime and attune your spiritual sense to the Upper Nine Heavens", result: (c, rng, A) => {
        senseUpperHeavensSafe(c);
        bumpDaoInsight(c, 26); cap(c, "soul", 3); dh(c, 5);
        arcSet(c, "nine_heavens_ascension", 1, { path: "seeker" });
        return ["You rise into the chill mountain wind with unclouded eyes, imprinting the exact harmonic pulse of the Southern Heavenly Gate onto your sea of consciousness. (Gate of the Nine Heavens begins: face the trials before the Upper Gate.)"];
      } },
      { label: "Offer one Celestial Star-Core into the parting cloud-beam as an Ascension beacon (1 Star-Core)", cond: c => (c.starCores || 0) >= 1, result: (c, rng, A) => {
        addStarCoresSafe(c, -1);
        senseUpperHeavensSafe(c);
        shiftHazeSafe(c, -18, "Ascension starlight beacon"); A.qi(0.5); dh(c, 6);
        arcSet(c, "nine_heavens_ascension", 1, { path: "starlit" });
        return ["Your Star-Core ignites into a bright silver ladder piercing the upper clouds! Heart-Demon Haze melts cleanly from your spirit as the Upper Realm marks your name in gold. (Gate of the Nine Heavens begins: climb the star-lit bridge.)"];
      } },
      { label: "Turn first toward your own sea of consciousness — sever inner shadows before knocking on Heaven", result: (c, rng, A) => {
        senseUpperHeavensSafe(c);
        shiftHazeSafe(c, -16, "pre-ascension stillness"); dh(c, 7); cap(c, "comprehension", 2);
        arcSet(c, "nine_heavens_ascension", 1, { path: "stillness" });
        return ["Before taking a single step skyward, you sit three days without moving — polishing your Dao Heart until not a speck of hesitation remains. (Gate of the Nine Heavens begins: conquer the inner crucible.)"];
      } },
      { label: "Decline the Upper Gate's summons — your ties to the mortal realm are not yet finished", result: (c, rng, A) => {
        arcSet(c, "nine_heavens_ascension", 99); dh(c, 5); A.karma(12);
        return ["You fold your sleeves calmly as the nine golden rings fade back into ordinary clouds. The Nine Heavens will still stand whenever you choose to knock."];
      } },
    ],
  },
  {
    id: "nine_heavens_ascension_trial", arc: true, weight: 25, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "nine_heavens_ascension") === 1 && arcYears(c, "nine_heavens_ascension") >= 2,
    speaker: () => "Crucible of the Star-River Bridge",
    text: c => {
      const haze = Math.round(c.heartDemonHaze || 0);
      return `Two years after answering the Southern Heavenly Gate's chime, your spirit stands at midnight upon an illusory bridge of swirling starlight — the threshold of the Star-River Tribulation Bridge (星河劫桥)! Ahead waits the shimmering gate of the Upper Realm, yet blocking the middle span stands your own towering Inner Heart-Demon (Haze ${haze}/100), clad in every regret, broken oath, and crimson shadow you ever outran!`;
    },
    choices: [
      { label: "Draw your Dao-will and slay your Inner Heart-Demon upon the Star-River Bridge!", result: (c, rng, A) => {
        const res = A.fight ? A.fight(["Ascension Heart-Demon Sovereign", A.power() * rng.uniform(0.88, 1.22), (c.realm + 1) * 14, "rogue"]) : ["Pure golden Dao-light cleaves crimson shadow across the starry bridge."];
        if (fightWon(c, res)) {
          shiftHazeSafe(c, -35, "Star-River Heart-Demon slain"); dh(c, 8); cap(c, "soul", 3);
          unlockAchSafe("demon_slayer");
          const ap = ensureAscensionSafe(c);
          if (typeof E.resolveAscensionLayer === "function" && ap.sensed && ap.layersCleared === 0 && E.ascensionReadiness?.(c)?.ready) {
            E.resolveAscensionLayer(c, 1, true, rng);
          }
          arcSet(c, "nine_heavens_ascension", 2, { edge: "slayer" });
          res.push("With a silent clap of silver thunder, your Heart-Demon shatters into harmless starlight! The first celestial seal trembles open ahead of your boots.");
        } else if (c.alive) {
          A.heal(-11); shiftHazeSafe(c, -12, "endured heart-demon bridge");
          arcSet(c, "nine_heavens_ascension", 2, { edge: "scarred" });
          res.push("Shadow-lightning sears your ribs, yet refusing to retreat a single inch forces the dark phantom to step aside — bleeding, unbowed, you cross the Star-River span.");
        }
        return ["\"You are my past, never my master — break before the Nine Heavens!\""].concat(res);
      } },
      { label: "Invoke the Severing of the Three Corpses to strip the phantom of every mortal hook", result: (c, rng, A) => {
        const severed = severNextCorpseSafe(c);
        shiftHazeSafe(c, -30, "Three Corpses Ascension Severing"); dh(c, 8); bumpDaoInsight(c, 26);
        const ap = ensureAscensionSafe(c);
        if (typeof E.resolveAscensionLayer === "function" && ap.sensed && ap.layersCleared === 0 && E.ascensionReadiness?.(c)?.ready) {
          E.resolveAscensionLayer(c, 1, true, rng);
        }
        arcSet(c, "nine_heavens_ascension", 2, { edge: "severed" });
        return [severed
          ? `Three crisp chimes ring across the starry river as you sever 「${severed.name} · ${severed.cn}」 right on the bridge! Starved of every mortal tether, the Inner Demon fades like dawn mist before you.`
          : "Breathing in flawless stillness, you dissolve greed, wrath, and illusion until the towering shadow loses its shape and melts cleanly into the Star-River beneath your sandals."];
      } },
      { label: "Acknowledge every scar and mistake calmly — fold your shadow back into one whole Dao Heart", result: (c, rng, A) => {
        shiftHazeSafe(c, -26, "integrated Dao Heart"); dh(c, 9); cap(c, "comprehension", 3); A.karma(12);
        const ap = ensureAscensionSafe(c);
        if (typeof E.resolveAscensionLayer === "function" && ap.sensed && ap.layersCleared === 0 && E.ascensionReadiness?.(c)?.ready) {
          E.resolveAscensionLayer(c, 1, true, rng);
        }
        arcSet(c, "nine_heavens_ascension", 2, { edge: "whole" });
        return ["\"Every stumble forged the step that brought me here.\" Lowering your blade, you walk straight into the crimson shadow without fear — and emerge on the far side of the Star-River Bridge radiant, whole, and unafraid."];
      } },
    ],
  },
  {
    id: "nine_heavens_ascension_climax", arc: true, weight: 32, awakened: true, cooldown: 0,
    cond: c => arcStage(c, "nine_heavens_ascension") === 2 && arcYears(c, "nine_heavens_ascension") >= 2,
    speaker: () => "The Golden-Armored Arbiter Before the Empyrean Gate",
    text: c => `The clouds part beneath your sandals as golden thunder crowns the sky above ${locName(c)}. Before you tower the blazing pillars of the Upper Heavenly Gate (九天仙门), guarded by the Golden-Armored Celestial Arbiter! Behind the opening leaves of pure starlight shines the Upper Nine Heavens Immortal Hall (九天飞升仙录), while far below stretch the green valleys, sects, and mortal towns you walked across a lifetime. How do you answer the Gate of the Nine Heavens?`,
    choices: [
      { label: "Shatter the Arbiter's final seal in glorious combat and claim your place in the Immortal Hall!", result: (c, rng, A) => {
        arcSet(c, "nine_heavens_ascension", 99);
        const res = A.fight ? A.fight(["Empyrean Gate Celestial Arbiter", A.power() * rng.uniform(0.9, 1.24), (c.realm + 1) * 15, "rogue"]) : ["Golden lightning and supreme mortal Dao shatter the Empyrean Gate."];
        const ap = ensureAscensionSafe(c);
        if (fightWon(c, res)) {
          shiftHazeSafe(c, -40, "Empyrean Gate triumph");
          addStarCoresSafe(c, 2); A.qi(1.2); bumpDaoInsight(c, 45); cap(c, "soul", 4); dh(c, 10); c.reputation = (c.reputation || 0) + 30;
          const gateReady = typeof E.ascensionReadiness === "function" ? E.ascensionReadiness(c).ready : ((c.realm || 0) >= 9 && (c.daoHeart || 0) >= 70 && (c.heartDemonHaze || 0) <= 25);
          if (gateReady && ap.sensed && ap.layersCleared >= 2) {
            if (typeof E.resolveAscensionLayer === "function") E.resolveAscensionLayer(c, 3, true, rng);
            A.note(`Broke through the Upper Heavenly Gate and inscribed their name in the Upper Nine Heavens Immortal Hall (九天飞升)!`);
            res.push("The Empyrean Gate swings wide in blinding gold! Your name blazes permanently across the Upper Nine Heavens Immortal Hall (九天飞升仙录) as two Celestial Star-Cores and boundless immortal qi crown your triumph!");
          } else {
            if (gateReady && !ap.sensed) senseUpperHeavensSafe(c);
            A.note(`Besting the Arbiter's projection, earned the Empyrean Seal of the Nine Heavens (九天仙印).`);
            res.push("The Arbiter's phantom bows amidst shattering thunder, bestowing two Celestial Star-Cores and a gleaming Empyrean Seal: \"Reach Mahayana and clear the three layers of the Upper Gate in full — the Immortal Hall awaits your true ascent!\"");
          }
        } else if (c.alive) {
          A.heal(-12);
          bumpDaoInsight(c, 30); dh(c, 6); c.reputation = (c.reputation || 0) + 18;
          res.push("The Arbiter's golden halberd drives you back through the cloud-deck with aching bones, yet his ringing praise follows you down: \"One step from immortality — temper that final inch and return!\"");
        }
        return ["\"Open the Nine Heavens — a sovereign of the lower realm has arrived!\""].concat(res, maybeEpithetSafe(c, rng, { base: 0.5 }));
      } },
      { label: "Unite your Dao, Bloodline, and Pocket Grotto to walk serenely across the Empyrean threshold", result: (c, rng, A) => {
        arcSet(c, "nine_heavens_ascension", 99);
        const ap = ensureAscensionSafe(c);
        shiftHazeSafe(c, -40, "Serene Ascension");
        advanceGrottoSafe(c, 45, true);
        temperBloodlineSafe(c, 35);
        A.qi(1.1); bumpDaoInsight(c, 42); cap(c, "comprehension", 4); dh(c, 10); A.karma(24); c.reputation = (c.reputation || 0) + 28;
        const gateReady = typeof E.ascensionReadiness === "function" ? E.ascensionReadiness(c).ready : ((c.realm || 0) >= 9 && (c.daoHeart || 0) >= 70 && (c.heartDemonHaze || 0) <= 25);
        if (gateReady && ap.sensed && ap.layersCleared >= 2) {
          if (typeof E.resolveAscensionLayer === "function") E.resolveAscensionLayer(c, 3, true, rng);
          A.note(`Harmonized Dao, Bloodline, and Inner World to enter the Upper Nine Heavens Immortal Hall (九天飞升).`);
          return ["Without raising a single blade, you let your comprehended Dao, awakening bloodline, and folded inner cosmos ring in flawless chord! The Golden-Armored Arbiter bows low and steps aside — inscribing your name in luminous gold upon the Upper Nine Heavens Immortal Hall (九天飞升仙录)!", ...maybeEpithetSafe(c, rng, { base: 0.5 })];
        }
        if (gateReady && !ap.sensed) senseUpperHeavensSafe(c);
        A.note(`Harmonized Dao, Bloodline, and Inner World beneath the Empyrean Gate (九天感应).`);
        return ["Your comprehended Dao, ancestral bloodline, and inner cosmos ring in serene chord before the cloudy pillars! The Arbiter nods with quiet respect — blessing your foundation with immortal clarity until you stand at Mahayana to challenge the Gate's three layers in person.", ...maybeEpithetSafe(c, rng, { base: 0.5 })];
      } },
      { label: "Touch the Empyrean Gate, leave a starlight blessing for future heirs, and remain below to finish your mortal legend", result: (c, rng, A) => {
        const loc = curLoc(c);
        arcSet(c, "nine_heavens_ascension", 99);
        ensureAscensionSafe(c);
        shiftHazeSafe(c, -30, "Earthbound Sovereign resolve");
        addStarCoresSafe(c, 2); A.qi(0.95); bumpDaoInsight(c, 36); dh(c, 10);
        A.karma(32); shiftSentimentSafe(c, 26, loc); c.reputation = (c.reputation || 0) + 26;
        const w = satisfyWallSafe(c, "karmic_closure");
        A.note(`Stood at the Upper Heavenly Gate and chose to remain as an Earthbound Sovereign over the Nine Heavens (九天飞升).`);
        return ["You lay one quiet palm against the blazing golden pillars, absorbing two condensed Celestial Star-Cores (+2 Star-Cores) and immense Dao clarity before turning smiling back toward the green valleys below. Even the Celestial Arbiter salutes the rare sovereign who holds the key to Heaven yet chooses to stay beside the mortal earth.", ...w, ...maybeEpithetSafe(c, rng, { base: 0.45 })];
      } },
    ],
  },
];

/* ----------------------- eligibility & rolling --------------------------- */
// Years a repeatable event must wait before it can fire again (overridable per
// event via `cooldown`). Keeps the same card from showing up over and over.
const DEFAULT_COOLDOWN = 8;

function eligible(c, e) {
  if (!c.alive) return false;
  if (e.minAge != null && c.age < e.minAge) return false;
  if (e.maxAge != null && c.age > e.maxAge) return false;
  if (e.minRealm != null && c.realm < e.minRealm) return false;
  if (e.maxRealm != null && c.realm > e.maxRealm) return false;
  if (e.awakened === true && !c.awakened) return false;
  if (e.awakened === false && c.awakened) return false;
  if (e.once === true && (c.firedEvents || []).includes(e.id)) return false;
  // Cooldown: don't refire until enough years have passed.
  const last = (c.eventCooldowns || {})[e.id];
  if (last != null && c.age - last < (e.cooldown != null ? e.cooldown : DEFAULT_COOLDOWN)) return false;
  if (e.cond && !e.cond(c)) return false;
  return true;
}

/* ---------------------- branching dialogue framework --------------------- *
 * A choice's result(c,rng,A) may return either:
 *   - terminal narration: a string or string[] (the conversation ends), OR
 *   - a follow-on dialogue NODE to continue the exchange:
 *       { speaker?, text, choices:[ { label, cond?, result } ] }
 * Nodes can nest arbitrarily, so events become real multi-step conversations
 * with named speakers and player agency at every turn. A node's `speaker`,
 * `text` and a choice's `label` may each be a plain value or a (c)=>value. A
 * choice may carry a `cond(c)` to show only when relevant. This is fully
 * backward compatible: existing results return strings and simply terminate. */
const isDialogueNode = r => r && typeof r === "object" && !Array.isArray(r) && Array.isArray(r.choices);
function presentNode(node, c, rng, A) {
  return {
    speaker: typeof node.speaker === "function" ? node.speaker(c) : node.speaker,
    text: typeof node.text === "function" ? node.text(c) : node.text,
    dialogue: true,
    get choices() {
      return node.choices.filter(ch => !ch.cond || ch.cond(c)).map(ch => ({
        label: typeof ch.label === "function" ? ch.label(c) : ch.label,
        fn: () => {
          if (ch.cond && !ch.cond(c)) return ["You no longer have the means for that choice."];
          return resolveResult(ch.result(c, rng, A), c, rng, A);
        },
      }));
    },
  };
}
// Normalize a result into either a presentation node or terminal string[].
function resolveResult(r, c, rng, A) {
  return isDialogueNode(r) ? presentNode(r, c, rng, A) : (Array.isArray(r) ? r : [r]);
}

function instantiate(c, rng, A, e) {
  if (!c.firedEvents) c.firedEvents = [];
  if (!c.eventCooldowns) c.eventCooldowns = {};
  c.eventCooldowns[e.id] = c.age;
  if (e.once === true && !c.firedEvents.includes(e.id)) c.firedEvents.push(e.id);
  const text = typeof e.text === "function" ? e.text(c) : e.text;
  if (e.choices) {
    return {
      id: e.id, text,
      speaker: typeof e.speaker === "function" ? e.speaker(c) : e.speaker,
      // Re-evaluate choice conditions when the card is actually shown (and before
      // execution) so an earlier queued event spending stones/herbs/pills never
      // leaves a stale choice affordable.
      get choices() {
        return e.choices.filter(ch => !ch.cond || ch.cond(c)).map(ch => ({
          label: typeof ch.label === "function" ? ch.label(c) : ch.label,
          fn: () => {
            if (ch.cond && !ch.cond(c)) return ["You no longer have the means for that choice."];
            return resolveResult(ch.result(c, rng, A), c, rng, A);
          },
        }));
      },
    };
  }
  // Auto event: resolve immediately and attach its narration.
  const out = e.auto(c, rng, A);
  return { id: e.id, auto: true, text: Array.isArray(out) ? out : [out] };
}

// When no scripted card is due (all on cooldown), the year still turns with
// small but real stakes — a sliver of insight, a lucky find, a minor hurt — so
// no year passes without moving the character mechanically, not just narratively.
export function quietYearEvent(c, rng, A) {
  const opts = [];
  const awakened = c.awakened && c.root && c.root.key !== "none";
  if (c.age < 6) {
    const childhood = {
      temple: "Bells mark out the year. You sweep the stone steps and learn to tell the hours by the monks' chants.",
      corsair: "The fleet follows the tides. You learn to tie knots by feel and sleep through the creak of the ship.",
      nomad: "The herds move with the grass. By the year's end you know which stars point the way to winter pasture.",
    }[c.backgroundKey];
    if (childhood) opts.push(() => { A.happy(4); return childhood; });
  }
  if (c.abode >= 2) opts.push(() => {
    A.herbs(rng.randint(3, 7));
    return "Snow settles outside your abode. Below the floor, the spirit vein hums and your herbs put out new shoots.";
  });
  if (c.sectKey) opts.push(() => {
    c.contribution = (c.contribution || 0) + 5;
    if (awakened) A.qi(0.08);
    return "The sect's bells call you to drills and duties. By winter your name is a familiar sight on the merit rolls.";
  });
  if (awakened) {
    opts.push(() => { A.qi(rng.uniform(0.05, 0.12)); return "A quiet year of seclusion. Sitting long with your breath, a sliver of insight settles into your dantian."; });
    opts.push(() => {
      const techs = (c.techniques || []).filter(t => D.TECHNIQUES[t]);
      const turmoil = c.era === "warring" || c.era === "demontide";
      if (!techs.length) { A.qi(0.06); return turmoil ? "Smoke rises on the horizon. In a quiet refuge, you work patiently through your forms." : "You drill your forms through the seasons until the movements come without thought."; }
      const t = techs[Math.floor(rng.random() * techs.length)];
      c.mastery = c.mastery || {}; const g = rng.randint(3, 7);
      c.mastery[t] = (c.mastery[t] || 0) + g;
      return turmoil
        ? `Smoke rises on the horizon. In the hush of your refuge, ${D.TECHNIQUES[t][0]} grows surer in your hands.`
        : `You drill quietly through the seasons. ${D.TECHNIQUES[t][0]} grows surer in your hands.`;
    });
    opts.push(() => { if (c.soul < 160) { cap(c, "soul", 1); return "Long nights of meditation widen your spiritual sense."; } A.qi(0.05); return "Season upon season, the dao deepens by slow degrees."; });
  }
  if (c.age >= 6) for (const v of quietVignettes(c, rng, A)) opts.push(v);
  opts.push(() => { const h = rng.randint(2, 6) + (c.realm || 0); A.herbs(h); return `Foraging the hills through a slow year, you gather ${h} spirit herbs.`; });
  opts.push(() => { const s = rng.randint(3, 9) * ((c.realm || 0) + 1); A.stones(s); return `Odd work and small trades at the markets set aside ${s} spirit stones.`; });
  opts.push(() => { A.happy(rng.randint(3, 7)); return "A peaceful, contented year — good company, clear skies, and time simply to be."; });
  opts.push(() => { A.heal(-rng.randint(4, 9)); A.happy(-2); return "A nagging ailment dogs you for months, sapping your strength before it finally passes."; });
  opts.push(() => {
    if (rng.random() < 0.5 && c.constitution < 160) { c.constitution = Math.min(160, c.constitution + 1); return (awakened ? "Hard daily training tempers your body through the year." : "A year of chores and rough play leaves you sturdier."); }
    if (c.comprehension < 160) { cap(c, "comprehension", 1); return "You pester every passing elder with questions and turn their answers over for months."; }
    A.happy(4); return "An ordinary, untroubled year passes.";
  });
  return opts[Math.floor(rng.random() * opts.length)]();
}

// Quiet-year vignettes that react to who you have become and the world around
// you: the long view of the high realms, the age the realm is living through,
// the land you dwell in, and the people (and beast) who share your years.
// Each returns a thunk with a small, real effect, so flavour still moves the needle.
const ERA_QUIET = {
  abundance: [c => "The Age of Abundance hums through the land; even the weeds at your doorstep glow faintly with qi. You cultivate in a world that wants you to.", (c, rng, A) => A.qi(0.08)],
  warring: [c => "Sect war-banners cross the horizon all year. Twice, refugees shelter at your door; you feed them and send them on with a map.", (c, rng, A) => A.karma(2)],
  demontide: [c => "Corpse-fire burns on the far hills each night of the Demon Tide. You ward your dwelling with fresh talismans and sleep with one eye on the dark.", (c, rng, A) => cap(c, "soul", 1)],
  drought: [c => "The Spiritual Drought thins the heavens' qi to a trickle. You learn to cultivate on scraps — slower, but every thread you gather is twice as precious.", (c, rng, A) => cap(c, "comprehension", 1)],
  dawn: [c => "Auspicious clouds trail across the sky all year; cranes circle the peaks in patterns that almost spell words. The Dawn of Ascension makes every breath feel like a promise.", (c, rng, A) => A.qi(0.1)],
};
const BIOME_QUIET = {
  azuredomain: [c => "The Azure Heartlands turn through their gentle seasons: plum blossom, rice-green summer, maple fire, soft snow. A year of orthodox calm.", (c, rng, A) => A.happy(4)],
  cloudmarsh: [c => "You spend the year learning the Misty Cloud Marsh's secret paths. By winter, the fog parts for you like a curtain for an old friend.", (c, rng, A) => A.herbs(rng.randint(3, 8))],
  frostpeaks: [c => "On the Ten-Thousand Frost Peaks, the cold is a whetstone. You meditate in blizzards until your breath stops steaming.", (c, rng, A) => { if (c.constitution < 160) cap(c, "constitution", 1); }],
  demonwastes: [c => "In the Demon-Haunted Wastes, even a quiet year is never truly quiet. You sleep in short watches and wake sharper for it.", (c, rng, A) => { A.stones(rng.randint(5, 15) * ((c.realm || 0) + 1)); A.heal(-3); }],
  starfall: [c => "Fragments of an ancient immortal battlefield glitter in the Starfall Frontier's soil. You sift them all year, reading old wars in broken jade.", (c, rng, A) => cap(c, "comprehension", 1)],
};
function quietVignettes(c, rng, A) {
  const out = [];
  const mk = (line, fx) => () => { fx(c, rng, A); return typeof line === "function" ? line(c) : line; };
  const era = ERA_QUIET[c.era]; if (era) out.push(mk(era[0], era[1]));
  const biome = BIOME_QUIET[c.region]; if (biome) out.push(mk(biome[0], biome[1]));
  const r = c.realm || 0;
  if (r >= 5) out.push(rng.choice([
    mk("A decade passes in what feels like one long exhale. When you open your eyes, the sapling by your cave has become a tree.", () => A.qi(0.1)),
    mk("Mortal dynasties rise and fall beyond your mountain like waves against a cliff. You hear of them the way one hears distant weather.", () => cap(c, "soul", 1)),
    mk("Your Nascent Soul wanders out one night and walks a thousand li to watch a festival in a city you have never visited. It returns at dawn, oddly content.", () => A.happy(5)),
  ]));
  if (r >= 7) out.push(rng.choice([
    mk("You spend the year folding a mountain range's ley-lines into a neater pattern, like a calligrapher correcting a careless stroke.", () => { A.qi(0.12); c.reputation += 1; }),
    mk("A storm that would drown a province breaks against the edge of your Dao Domain and falls as gentle rain. Below, farmers bless the luck of the year.", () => A.karma(3)),
    mk("Void-ripples brush past your seclusion — echoes of other worlds, other cultivators, other Daos. You learn something from each, as one learns from overheard conversations.", () => cap(c, "comprehension", 1)),
  ]));
  if (r >= 9) out.push(rng.choice([
    mk("Your breath has become weather. Where you meditate, the seasons wait politely until you are finished.", () => A.qi(0.15)),
    mk("A child from a nearby village climbs your mountain on a dare and finds you sitting on the summit. You give them a peach. They will tell the story for ninety years.", () => { A.happy(6); A.karma(2); }),
  ]));
  const comp = livingCompanion(c);
  if (comp) out.push(mk(rng.choice([
    `You and ${comp.name} pass the year side by side: tending the herb-terraces, arguing amiably over a weiqi board, saying nothing at all for weeks at a time and needing to say nothing.`,
    `${comp.name} wakes you one spring dawn just to show you the first blossom on the old plum tree. You both stand barefoot in the frost until the sun comes up.`,
    `You teach ${comp.name} a sword-form; they teach you a song from their home village. Neither of you is any good at the other's art. It is a happy year.`,
  ]), () => { bumpAff(comp, 4); A.happy(4); }));
  const disc = livingDisciples(c);
  if (disc.length) { const d = rng.choice(disc); out.push(mk(rng.choice([
    `${d.name} breaks through a small bottleneck and comes running to tell you, then remembers their dignity halfway and finishes the journey at a stately walk. You pretend not to have seen.`,
    `You watch ${d.name} correct a younger disciple's stance — using, word for word, the scolding you once gave them. Something in your chest goes warm.`,
    `${d.name} spends the year in seclusion on your orders. When they emerge, their qi runs cleaner, and they bow lower than before.`,
  ]), () => { d.power = (d.power || 1) * 1.04; bumpAff(d, 3); })); }
  if (c.beast && c.beast.alive) out.push(mk(`${c.beast.name || "Your spirit beast"} spends the year sprawled across your doorstep, growing sleek and lazy and, somehow, stronger. It brings you a dead rabbit every new moon as tribute.`, () => { c.beast.bond = Math.min(100, (c.beast.bond || 0) + 3); }));
  return out;
}

export function rollYearEvents(c, rng, A) {
  const out = [];
  const draw = pool => { if (pool.length) out.push(instantiate(c, rng, A, rng.choices(pool, pool.map(e => e.weight || 1)))); };
  // 1) A due storyline beat takes priority, so multi-year arcs progress reliably
  //    rather than being lost in the weighted shuffle of ordinary events.
  draw(EVENTS.filter(e => e.arc && eligible(c, e)));
  // 2) An ordinary life event (never a second arc beat in the same year).
  if (c.alive) draw(EVENTS.filter(e => !e.arc && eligible(c, e) && !out.some(o => o.id === e.id)));
  // 3) A modest chance of one more, different event.
  if (c.alive && rng.random() < 0.3) draw(EVENTS.filter(e => !e.arc && eligible(c, e) && !out.some(o => o.id === e.id)));
  // No scripted card came due — let a small, mechanically real "quiet year" stand
  // in, so every single year carries a consequence rather than empty flavour.
  if (c.alive && !out.length) out.push({ id: "quiet_" + c.age, auto: true, text: [quietYearEvent(c, rng, A)] });
  return out;
}

/* ---------------------- multi-year storyline arcs ------------------------ *
 * Some encounters open a saga that plays out over several years: a choice now
 * sets an arc's stage, and a later beat (gated on that stage and the years
 * elapsed) continues it, branching on what you chose before. Arc state lives in
 * c.arcs[id] = { stage, since, ...flags }. Arc-flagged events (`arc: true`) are
 * drawn with priority so a storyline you are living through reliably advances. */
export const arcOf = (c, id) => (c.arcs && c.arcs[id]) || null;
export const arcStage = (c, id) => { const a = arcOf(c, id); return a ? a.stage : 0; };
export const arcYears = (c, id) => { const a = arcOf(c, id); return a ? c.age - (a.since != null ? a.since : c.age) : 0; };
export function arcSet(c, id, stage, extra) {
  if (!c.arcs) c.arcs = {};
  c.arcs[id] = Object.assign({}, c.arcs[id], extra || {}, { stage, since: c.age });
  return c.arcs[id];
}
export function arcEnd(c, id) { if (c.arcs && c.arcs[id]) delete c.arcs[id]; }
// Find a recurring arc NPC (tagged when the arc created it).
const arcNpc = (c, tag) => (c.relationships || []).find(n => n.arcTag === tag && n.alive) || null;

/* Registry for the Sagas screen: each arc's name and a per-stage status line so
 * the player can see what storylines they are living through, and where each one
 * stands. `stages` maps an active stage to its blurb; stage 99 means resolved. */
export const ARC_META = {
  swordtomb:  { name: "The Sword-Immortal's Inheritance", cn: "剑冢传承", stages: { 1: "A sword-seed grows in your sea of consciousness.", 2: "The borrowed sword-intent nears mastery.", 11: "A stolen black blade whispers for vengeance." } },
  foundling:  { name: "The Foundling", cn: "孤雏", stages: { 1: "A ward in your keeping, still a child.", 2: "Raising the foundling toward who they will become." } },
  soulpoison: { name: "The Soul-Withering Poison", cn: "蚀魂之毒", stages: { 1: "A demonic poison gnaws at your spirit — find a cure before it reaches your heart." } },
  tutelage:   { name: "The Hidden Master's Tutelage", cn: "名师传业", stages: { 1: "Apprenticed to a hidden master.", 2: "Your tutelage nears its end." } },
  beastking:  { name: "The Beast-King's Summons", cn: "兽王之召", stages: { 1: "Journeying to answer the Beast-King's call.", 2: "Your companion has been tested; a boon awaits." } },
  sealedwill: { name: "The Sealed Will", cn: "残识之秘", stages: { 1: "A dead immortal's will shares your sea of consciousness.", 2: "The sealed will tightens its hold." } },
  schism:     { name: "The Sect Schism", cn: "宗门之变", stages: { 1: "A power-struggle splits your sect; you have taken a side." } },
  demonpath:  { name: "The Demon Path", cn: "入魔", stages: { 1: "You have set foot on the demonic path.", 2: "The blood-art's hunger grows in you." } },
  bloodline:  { name: "The Blood-Lineage Awakening", cn: "血脉觉醒", stages: { 1: "An ancestral bloodline stirs in your marrow.", 2: "The blood-trial reforges your flesh." } },
  tragedy:    { name: "The Star-Crossed Love", cn: "情劫", stages: { 1: "A love-tribulation looms over your marriage." } },
  rebornbond: { name: "The Reborn Bond", cn: "夙世之缘", stages: {} },
  alchemy:    { name: "The Grandmaster's Cauldron", cn: "丹道传承", stages: { 1: "Pursuing a lost pill-sage's legendary formula.", 2: "The grand refinement is at hand." } },
  severing:   { name: "The Three Severings", cn: "斩三尸", stages: { 1: "A mortal obsession has risen as a corpse in your sea of consciousness.", 2: "The last corpse kneels; sever it, forge it, or embrace it." } },
  convergence: { name: "The Immortal Ruin Convergence", cn: "仙域现世", stages: { 1: "A shard of the shattered Upper Realm has descended; you march on its ruin.", 2: "The Immortal Sovereign Seal lies within reach." } },
  plague:      { name: "The Spirit-Blight", cn: "灵瘟之劫", stages: { 1: "A meridian-rotting plague sweeps the towns and sects; you are on its trail.", 2: "The Blight-Lotus at the root of the plague awaits." } },
  auctionhouse: { name: "The Shadow Auction", cn: "幽冥大拍", stages: { 1: "A black-bone invitation summons you to the Netherworld Pavilion.", 2: "The sealed primordial casket knocks in your quarters." } },
  ancientclan: { name: "The Fallen Clan Heirloom", cn: "古族遗脉", stages: { 1: "The last Xuanhuang heir is hunted by the great sects.", 2: "The Xuanhuang ancestral vault lies open before you." } },
  heavenlytrial: { name: "The Nine-Layer Star Tower", cn: "九层星塔", stages: { 1: "Climbing the illusory floors of the Star Tower.", 2: "The summit and the Star-Sovereign's projection await." } },
  weaponspirit:  { name: "The Awakening Blade", cn: "器灵初醒", stages: { 1: "An embryonic Weapon Spirit stirs inside your Natal Treasure.", 2: "Having weathered its Artifact Tribulation, the spirit awaits its final bond." } },
  mortalcrown:   { name: "The Mortal Throne", cn: "凡尘帝业", stages: { 1: "A besieged mortal dynasty looks to you as State Preceptor.", 2: "The siege breaks; the mortal court offers shrines and dynastic fate-luck." } },
  pastwill:      { name: "Echo of a Former Heaven", cn: "前世道统", stages: { 1: "Karmic ripples guide you toward a past self's buried cave-abode.", 2: "Within the sealed sanctum, a Former Heaven's Spirit-Will awaits your answer." } },
  heavenly_fire: { name: "The Flame Beneath the Mountain", cn: "异火之争", stages: { 1: "A sentient Heavenly Flame wakes beneath the smoking caldera; rival elders converge.", 2: "The volcanic heart lies open — claim or calm the flame before rival seals close." } },
  puppet_legacy: { name: "The Thousand-Mechanism Tomb", cn: "千机傀儡录", stages: { 1: "A bronze gear-lotus guides you toward an ancient puppet master's buried tomb.", 2: "Past the Hall of a Hundred Sentries, the Core Sanctum awaits its inheritor." } },
  immortal_court: { name: "Trial of the Nine Tribulations", cn: "九劫仙庭", stages: { 1: "Celestial envoys of the Nine-Tribulations Court have summoned your ledger.", 2: "Atop the Cloud-Mirror Terrace, Merit and Karmic Fire hang in final balance." } },
  world_shaper:  { name: "Architect of Heaven and Earth", cn: "改天换地", stages: { 1: "Fractured regional spirit veins hum beneath your boots; you are charting the grand ley-line convergence.", 2: "The Nine-Peak Ley-Line Anchor stands poised — raise a lasting wonder or seize the dragon vein for ascension." } },
  calamity_tide: { name: "The Falling Sky Calamity", cn: "末法天灾", stages: { 1: "A crimson sky-rift widens over the borderlands; great sects hesitate while mortal valleys burn.", 2: "The Falling Sky Rift roars overhead — unite rival banners, sacrifice treasure to mend the sky, or harvest its ruin." } },
  starfall_destiny: { name: "Starfall of Destiny", cn: "星陨天命", stages: { 1: "A primordial nine-tailed Fallen Star has crossed the firmament; you are tracking its blazing wake across the realm.", 2: "Past the Star-Hunter ambush, the intact Heart of the Fallen Star awaits your hand inside the glowing crater." } },
  nine_heavens_ascension: { name: "Gate of the Nine Heavens", cn: "九天飞升", stages: { 1: "The Southern Heavenly Gate has chimed above the clouds; your Ascension Sense is awake and drawing toward the Star-River Bridge.", 2: "Having weathered the Heart-Demon Crucible on the Star-River, the Golden-Armored Arbiter awaits you before the Upper Heavenly Gate." } },
};
// Active sagas (started, not yet resolved), newest first, with a status line.
export function activeSagas(c) {
  const arcs = c.arcs || {};
  return Object.keys(arcs).filter(id => ARC_META[id] && arcs[id].stage > 0 && arcs[id].stage !== 99)
    .map(id => { const m = ARC_META[id], a = arcs[id]; return { id, name: m.name, cn: m.cn, stage: a.stage, years: arcYears(c, id), text: (m.stages && m.stages[a.stage]) || "Unfolding across the years..." }; })
    .sort((a, b) => b.years - a.years);
}
// Sagas resolved in this life (for a sense of history).
export function resolvedSagas(c) {
  const arcs = c.arcs || {};
  return Object.keys(arcs).filter(id => ARC_META[id] && arcs[id].stage === 99).map(id => ({ id, name: ARC_META[id].name, cn: ARC_META[id].cn }));
}

