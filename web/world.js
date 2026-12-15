/* The Nine Heavens — seeded hex continents and legacy road maps.
 * Each location's biome determines danger and yields. Its type controls
 * available activities. Both map formats share the same travel graph.
 */
import * as D from "./data.js";
import { continent, settleDryGround, shapeGeography, ensureGeoFields } from "./continent.js";
import { SIZES, AGES } from "./continent.js";
export { SIZES, AGES, hexDistance, CLIMATES, VEIN_ELEMENTS, SETTLEMENT_TYPES, isSettlement } from "./continent.js";
import * as Meta from "./meta.js";
import { enrichFactions } from "./factions.js";
import { simulateHistory } from "./history-sim.js";
import { ensureLivingWorldState } from "./living-world.js";
import { applyReusableWorld } from "./world-codex.js";

// Location types. `market` allows commerce; `settle` allows an abode/sect seat;
// `hunt`/`delve` flag the wilds and ruins; `npc` is rough social density.
export const LOC_TYPES = {
  city:     { label: "City",        icon: "city",   market: true,  settle: true,  npc: 3, hunt: 0,   delve: 0, blurb: "A great walled city of cultivators — markets, sects, and a thousand schemes." },
  town:     { label: "Town",        icon: "town",   market: true,  settle: true,  npc: 2, hunt: 0,   delve: 0, blurb: "A bustling market town where rogue cultivators trade and gossip." },
  village:  { label: "Village",     icon: "town",   market: true,  settle: true,  npc: 1, hunt: 0.1, delve: 0, blurb: "A modest spirit-farming village clinging to the foot of the mountains." },
  academy:  { label: "Dao Academy", icon: "scroll", market: true, settle: true, npc: 3, hunt: 0, delve: 0, blurb: "Open lecture halls where scholars copy manuals and debate the Dao." },
  sanctum:  { label: "Spirit Sanctum", icon: "wild", market: false, settle: true, npc: 1, hunt: 0.2, delve: 0.5, blurb: "A retreat built around a spirit spring, where pilgrims leave offerings at sealed grottoes." },
  sect:     { label: "Sect Seat",   icon: "sect",   market: true,  settle: true,  npc: 2, hunt: 0,   delve: 0, blurb: "The mountain seat of a cultivation sect, its halls heavy with incense and ambition." },
  wild:     { label: "Wilds",       icon: "wild",   market: false, settle: false, npc: 0, hunt: 0.3, delve: 0, blurb: "Trackless wilderness thick with spirit-beasts and untouched herbs." },
  ruin:     { label: "Ruins",       icon: "ruin",   market: false, settle: false, npc: 0, hunt: 0.1, delve: 1, blurb: "The bones of a fallen immortal domain, its sealed depths heavy with peril and fortune." },
  frontier: { label: "Frontier",    icon: "region", market: false, settle: false, npc: 1, hunt: 0.2, delve: 0.5, blurb: "A lawless edge of the map where the strong take all and the weak feed the earth." },
  hamlet:   { label: "Hamlet",      icon: "town",   market: false, settle: true,  npc: 1, hunt: 0.15, delve: 0, blurb: "A cluster of spirit-farming households, a well, and a shrine to the local earth god." },
  garrison: { label: "Garrison",    icon: "blade",  market: false, settle: false, npc: 1, hunt: 0.1, delve: 0, blurb: "An imperial fort of banner-soldiers and signal fires watching the edge of the Dragon Throne's writ." },
  stronghold: { label: "Noble Stronghold", icon: "crown", market: true, settle: true, npc: 2, hunt: 0, delve: 0, blurb: "A walled family keep where a noble house stores its grain, its heirlooms, and its grudges." },
};

export const LOC_TRAITS = {
  pill_hub: { label: "Pill Hub", blurb: "Refiners fill the lanes with the scent of medicinal smoke." },
  sword_forge: { label: "Sword Forge", blurb: "Swordsmiths quench spirit steel in mountain springs." },
  spirit_vein: { label: "Spirit Vein", blurb: "A vein of qi wells up through cracks in the bedrock." },
  ancient_battlefield: { label: "Ancient Battlefield", blurb: "Broken banners and burial mounds mark an ancient war." },
  trade_crossroads: { label: "Trade Crossroads", blurb: "Competing caravans keep market prices low.", priceMult: 0.94 },
  beast_nest: { label: "Beast Nest", blurb: "Spirit beasts return here each season to rear their young." },
  scholar_haven: { label: "Scholar Haven", blurb: "Traveling scholars gather to compare jade slips and teach their findings." },
  forbidden_mist: { label: "Forbidden Mist", blurb: "The mist swallows familiar landmarks within a few steps." },
};

const NAME_PRE = ["Azure", "Cloudreach", "Jade", "Thunderfall", "Crimson", "Frostfall", "Golden", "Misty", "Ninefold", "Silent", "Verdant", "Scarlet", "Profound", "Heavenspan", "Cangling", "Vast", "Stonewind", "Moonset", "Sunfall", "Greywild", "Ironvein", "Whisperwood", "Brightpeak", "Hollowmere", "Duskwater", "Highcloud", "Inkstone", "Winterbell", "Silverreed", "Redwillow", "Falling Lantern", "Broken Spear", "White Heron", "Hidden Crane", "Starlit", "Black Salt", "Emberwake", "Pineveil"];
const NAME_SUF = {
  city: ["City", "Capital", "Citadel", "Prefecture"],
  town: ["Town", "Market", "Crossing", "Haven", "Hold", "Landing"],
  village: ["Village", "Hamlet", "Rest", "Terraces"],
  academy: ["Academy", "Athenaeum", "Archive", "Seminary"],
  sanctum: ["Sanctum", "Retreat", "Grotto", "Shrine"],
  sect: ["Peak", "Palace", "Court", "Pavilion", "Monastery", "Spire"],
  wild: ["Wilds", "Forest", "Marsh", "Steppe", "Moor", "Thicket", "Pass", "Gorge", "Hollow", "Basin", "Heights", "Canyon", "Bluffs", "Glen", "Ridge", "Dale"],
  ruin: ["Ruins", "Tombs", "Remnant", "Barrows", "Wreck", "Necropolis"],
  frontier: ["Frontier", "Reach", "Verge", "Wastes", "Edge", "Borderlands"],
  hamlet: ["Hamlet", "Steading", "Cottages", "Well", "Fields", "Croft"],
  garrison: ["Garrison", "Fort", "Watch", "Bastion", "Beacon", "Barracks"],
  stronghold: ["Stronghold", "Keep", "Manor", "Fastness", "Bastion Hall", "Estate"],
};
const CN_PRE = ["青", "云", "玄", "雷", "赤", "寒", "金", "幽", "九", "寂", "苍", "朱", "天", "石", "月", "日", "灵", "碧", "紫", "玉", "墨", "霜", "鹤", "松", "烛", "镜", "星", "雪", "银", "竹", "渊", "霞"];
const CN_SUF = {
  city: ["城", "都", "府"], town: ["镇", "坊", "市", "渡"], village: ["村", "乡", "庄"],
  academy: ["书院", "学宫", "藏经楼"], sanctum: ["灵境", "洞府", "幽谷"],
  sect: ["峰", "宫", "殿", "阁", "观"], wild: ["林", "泽", "原", "野", "岭", "谷", "川", "坡", "岗", "林海", "山", "原野", "峡", "涧", "湾", "滩"],
  ruin: ["墟", "陵", "冢", "遗址"], frontier: ["关", "界", "荒", "塞"],
  hamlet: ["屯", "寨", "里", "舍"], garrison: ["营", "戍", "堡", "哨"], stronghold: ["坞", "庄园", "府邸", "山庄"],
};

// Biomes grow more dangerous with distance from the central city.
const biomeIndex = key => Math.max(0, D.REGIONS.findIndex(r => r[0] === key));


// A seated academy and sanctum serve two roles, as does Starfall's wild frontier.
const SECT_BIOME = { cloudmist: 0, fiveelem: 1, spiritbeast: 2, azure: 0, heavensword: 2, bloodcult: 3, pillpavilion: 1, frostpalace: 2, starforge: 4, stonebell: 2, tidecourt: 1, stormspire: 3 };
const SEAT_TYPES = { pillpavilion: "academy", frostpalace: "sanctum" };
const PLACE_TYPES = [
  ["town", "village", "academy"],
  ["city", "town", "village", "wild"],
  ["city", "town", "village", "wild", "ruin"],
  ["town", "wild", "wild", "ruin", "frontier"],
  ["frontier", "ruin", "sanctum"],
];
const SEAT_TRAITS = { pillpavilion: "pill_hub", heavensword: "sword_forge", frostpalace: "spirit_vein", starforge: "scholar_haven" };
const TYPE_TRAITS = {
  city: "trade_crossroads", town: "trade_crossroads", wild: "beast_nest", ruin: "ancient_battlefield",
  frontier: "forbidden_mist", village: "spirit_vein", academy: "scholar_haven", sanctum: "spirit_vein",
  hamlet: "spirit_vein", garrison: "ancient_battlefield", stronghold: "sword_forge",
};

function uniqueName(rng, prefixes, suffixes, separator, used) {
  const size = prefixes.length * suffixes.length;
  const start = rng.randint(0, size - 1);
  for (let offset = 0; offset < size; offset++) {
    const i = (start + offset) % size;
    const name = prefixes[Math.floor(i / suffixes.length)] + separator + suffixes[i % suffixes.length];
    if (!used.has(name)) { used.add(name); return name; }
  }
  throw new Error("Location name pool exhausted");
}

/* ---------------- Phase 7: expanded world settings ----------------
 * Every setting has a "standard" value that reproduces the Phase 1-6 world
 * exactly (same random streams, same output). Any other value reshapes the
 * world deterministically from the seed and the chosen settings. */
export const WORLD_SETTINGS = {
  population: ["sparse", "standard", "dense"],
  factionCounts: ["few", "standard", "crowded"],
  stability: ["turbulent", "standard", "stable"],
  qiAbundance: ["scarce", "standard", "abundant"],
  conflict: ["peaceful", "standard", "warring"],
};
export const SETTING_KEYS = Object.keys(WORLD_SETTINGS);
const POPULATION_SCALE = { sparse: 0.55, dense: 1.7 };
const VEIN_SHIFT = { scarce: -1, abundant: 1 };
const STABILITY_SHIFT = { turbulent: { unrest: 16, prosperity: -7 }, stable: { unrest: -11, prosperity: 7 } };

// Fill every world setting with a valid value. `era` may name the years before
// birth (1000 | 5000 | 10000) or a starting era key from D.ERAS.
export function normalizeWorldConfig(config = {}) {
  const cfg = config && typeof config === "object" ? config : {};
  const out = {};
  out.size = Object.hasOwn(SIZES, cfg.size) ? cfg.size : "standard";
  const yearsIn = Number(cfg.years ?? (typeof cfg.era === "number" || /^\d+$/.test(String(cfg.era ?? "")) ? cfg.era : NaN));
  out.years = AGES.includes(yearsIn) ? yearsIn : 5000;
  for (const key of SETTING_KEYS) out[key] = WORLD_SETTINGS[key].includes(cfg[key]) ? cfg[key] : "standard";
  const eraKey = cfg.startingEra ?? (typeof cfg.era === "string" && !/^\d+$/.test(cfg.era) ? cfg.era : null);
  out.startingEra = eraKey && Object.hasOwn(D.ERA_BY_KEY, eraKey) ? eraKey : null;
  const seed = Number(cfg.seed);
  out.seed = cfg.seed != null && cfg.seed !== "" && Number.isFinite(seed) ? seed >>> 0 : null;
  return out;
}
// True when no setting departs from the Phase 1-6 defaults.
export const isStandardSettings = cfg => SETTING_KEYS.every(k => !cfg[k] || cfg[k] === "standard") && !cfg.startingEra;
export function worldSettingsOf(world) {
  const s = world?.atlas?.settings || {};
  return Object.fromEntries([...SETTING_KEYS.map(k => [k, s[k] || "standard"]), ["startingEra", s.startingEra || null]]);
}

function settingsStream(world, cfg) {
  const a = world.atlas || {};
  const text = ["settings", a.seed, a.size, a.years, ...SETTING_KEYS.map(k => cfg[k])].join("|");
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  return () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reshape a generated world for non-standard population, stability, Qi and
// conflict settings. (Faction counts are applied during the founding itself.)
export function applyWorldSettings(world, cfg) {
  if (!world?.atlas) return world;
  const a = world.atlas, random = settingsStream(world, cfg);
  a.settings = Object.fromEntries([...SETTING_KEYS.map(k => [k, cfg[k] || "standard"]), ["startingEra", cfg.startingEra || null]]);
  const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const locs = world.locations;
  const pop = POPULATION_SCALE[cfg.population];
  if (pop) for (const l of locs) {
    if (!l.population) continue;
    const jitter = 0.9 + random() * 0.2;
    l.population.mortal = Math.max(0, Math.round(l.population.mortal * pop * jitter));
    l.population.cultivator = Math.max(0, Math.round(l.population.cultivator * pop * jitter));
    if (l.demographics) { l.demographics.mortal = l.population.mortal; l.demographics.cultivator = l.population.cultivator; }
  }
  const vein = VEIN_SHIFT[cfg.qiAbundance];
  if (vein) {
    for (const l of locs) {
      // Sect seats keep a workable spring even in a drought of Qi.
      const floor = l.sectKey ? 2 : 1;
      if (vein < 0 ? random() < 0.85 : random() < 0.7) l.vein = clampTo(Math.round(l.vein ?? 2) + vein, floor, 5);
    }
    for (const line of a.veinNetwork || []) line.grade = clampTo((line.grade || 2) + vein, 1, 5);
    for (const b of a.blessedLands || []) b.grade = clampTo((b.grade || 3) + vein, 1, 5);
  }
  const shift = STABILITY_SHIFT[cfg.stability];
  if (shift) for (const l of locs) {
    l.unrest = clampTo(Math.round((l.unrest ?? 0) + shift.unrest * (0.6 + random() * 0.8)), 0, 100);
    l.prosperity = clampTo(Math.round((l.prosperity ?? 50) + shift.prosperity * (0.6 + random() * 0.8)), 0, 100);
  }
  const lw = world.livingWorld;
  if (cfg.conflict === "warring" || cfg.conflict === "peaceful") {
    const warring = cfg.conflict === "warring";
    const diplomacy = lw?.politics?.diplomacy;
    if (diplomacy) {
      if (warring) {
        for (const [pair, stance] of Object.entries(diplomacy)) if (stance === "allied" && random() < 0.35) diplomacy[pair] = "rival";
        const contenders = Object.values(a.factions).filter(f => !f.fell && f.key !== "throne" &&
          ["Great house", "Lesser house", "Great sect", "Lesser sect", "Independent"].includes(f.kind)).sort((x, y) => (x.key < y.key ? -1 : 1));
        for (let i = 0; i < contenders.length; i++) for (let j = i + 1; j < contenders.length; j++) {
          const pair = [contenders[i].key, contenders[j].key].sort().join("|");
          if (!diplomacy[pair] && random() < 0.06) diplomacy[pair] = "rival";
        }
      } else {
        for (const [pair, stance] of Object.entries(diplomacy)) if (stance === "rival" && random() < 0.6) delete diplomacy[pair];
      }
    }
    for (const l of locs) {
      if (!l.economy) continue;
      if (warring && (l.disputed || l.type === "ruin" || (l.unrest || 0) >= 30 || random() < 0.12))
        l.economy.warDamage = clampTo((l.economy.warDamage || 0) + 8 + Math.round(random() * 22), 0, 90);
      else if (!warring) l.economy.warDamage = Math.round((l.economy.warDamage || 0) * 0.3);
    }
  }
  if (lw?.demographics) {
    lw.demographics.totalMortal = locs.reduce((s, l) => s + (l.population?.mortal || 0), 0);
    lw.demographics.totalCultivator = locs.reduce((s, l) => s + (l.population?.cultivator || 0), 0);
  }
  return world;
}

export function generateWorld(rng, config = {}) {
  const cfg = normalizeWorldConfig(config);
  config = { ...config, size: cfg.size, years: cfg.years, factionCounts: cfg.factionCounts };
  let id = 0;
  const names = new Set(), cnNames = new Set();
  const addPlace = ({ type, sectKey = null }, point, band) => {
    const wildFrontier = type === "frontier" && band === 4;
    const trait = SEAT_TRAITS[sectKey] || TYPE_TRAITS[type] || "spirit_vein";
    return {
      id: id++, ...point, biome: D.REGIONS[band][0], type, sectKey, trait,
      ...(wildFrontier ? { secondaryType: "wild" } : {}),
      name: uniqueName(rng, NAME_PRE, NAME_SUF[type], " ", names),
      cn: uniqueName(rng, CN_PRE, CN_SUF[type], "", cnNames),
      vein: initialVeinGrade(type, trait, band, rng),
      prosperity: initialProsperity(type, band, rng),
      unrest: initialUnrest(type, band, rng),
      controlSect: sectKey || null, landmark: null, sentiment: 0, invested: 0,
    };
  };
  const world = continent(rng, config, addPlace, SECT_BIOME, SEAT_TYPES, PLACE_TYPES);
  // `history: false` stops before the Phase 4 simulation (used to compare a world with its own past).
  shapeGeography(world, { namer: placeNamer(world, names, cnNames), history: config.history !== false });
  if (!isStandardSettings(cfg)) applyWorldSettings(world, cfg);
  ensureLivingWorld(world, config.history !== false);
  // Phase 7: a world reused across lives regenerates from its seed, then takes
  // back the history its earlier lives wrote into it.
  if (config.reuse && config.history !== false) applyReusableWorld(world, config.reuse);
  return world;
}

// Names for settlements raised on open ground after the founding map exists.
function placeNamer(world, names = null, cnNames = null) {
  names ??= new Set(world.locations.map(l => l.name));
  cnNames ??= new Set(world.locations.map(l => l.cn));
  return (type, rng) => ({
    name: uniqueName(rng, NAME_PRE, NAME_SUF[type] || NAME_SUF.village, " ", names),
    cn: uniqueName(rng, CN_PRE, CN_SUF[type] || CN_SUF.village, "", cnNames),
  });
}

// The settled order a place drifts back toward once nothing presses on it
// (its founding unrest and prosperity, without the dice). A razed sect seat
// settles as the ruin it has become.
export function orderBaseline(loc) {
  const band = biomeIndex(loc && loc.biome);
  return { unrest: initialUnrest(loc?.type || "town", band, null), prosperity: initialProsperity(loc?.formerType || loc?.type || "town", band, null) };
}
function initialVeinGrade(type, trait, band, rng) {
  let g = 2;
  if (trait === "spirit_vein" || type === "sanctum" || type === "sect") g = 4;
  else if (type === "city" || type === "academy" || type === "ruin") g = 3;
  else if (type === "frontier") g = band >= 4 ? 4 : 2;
  if (rng && rng.random() < 0.2) g += rng.random() < 0.5 ? 1 : -1;
  return Math.max(1, Math.min(5, g));
}
function initialProsperity(type, band, rng) {
  const base = type === "city" ? 72 : type === "town" ? 58 : type === "academy" || type === "sect" ? 64 : type === "village" ? 44 : 25;
  const jitter = rng ? rng.randint(-8, 8) : 0;
  return Math.max(10, Math.min(95, base - band * 5 + jitter));
}
function initialUnrest(type, band, rng) {
  const base = type === "frontier" ? 38 : type === "ruin" ? 32 : type === "wild" ? 26 : type === "city" ? 10 : 14;
  const jitter = rng ? rng.randint(-5, 6) : 0;
  return Math.max(0, Math.min(90, base + band * 6 + jitter));
}
export function seedSpheresOfInfluence(locs) {
  if (!Array.isArray(locs)) return;
  for (const l of locs) if (l.sectKey && l.controlSect === undefined) l.controlSect = l.sectKey;
  for (const seat of locs.filter(l => l.sectKey)) {
    for (const nid of seat.links || []) {
      const nb = locs[nid];
      if (nb && !nb.sectKey && !nb.controlSect) nb.controlSect = seat.sectKey;
    }
  }
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// Lay the roads: every place links to its three nearest neighbours (symmetric),
// then a union-find pass joins any stragglers so the whole realm is reachable.
// Used to backfill legacy road maps. New continents have axial neighbours.
export function buildLinks(locs) {
  for (const a of locs) {
    const nearest = [], distances = [];
    for (const b of locs) {
      if (a.id === b.id) continue;
      const distance = dist2(a, b);
      let index = distances.length;
      while (index > 0 && distance < distances[index - 1]) index--;
      if (index >= 3) continue;
      nearest.splice(index, 0, b.id);
      distances.splice(index, 0, distance);
      if (nearest.length > 3) { nearest.pop(); distances.pop(); }
    }
    a.links = nearest;
  }
  for (const a of locs) for (const bid of a.links) { const b = locs[bid]; if (b && !b.links.includes(a.id)) b.links.push(a.id); }
  const parent = locs.map(l => l.id);
  const find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const uni = (x, y) => { parent[find(x)] = find(y); };
  for (const a of locs) for (const bid of a.links) uni(a.id, bid);
  const comps = () => { const m = {}; for (const l of locs) (m[find(l.id)] = m[find(l.id)] || []).push(l.id); return Object.values(m); };
  let guard = 0, cs = comps();
  while (cs.length > 1 && guard++ < 60) {
    const A = cs[0]; let best = null;
    for (const aid of A) for (const l of locs) { if (find(l.id) === find(aid)) continue; const d = dist2(locs[aid], l); if (!best || d < best.d) best = { a: aid, b: l.id, d }; }
    if (!best) break;
    locs[best.a].links.push(best.b); locs[best.b].links.push(best.a); uni(best.a, best.b);
    cs = comps();
  }
}

// Build one shortest-path tree for all the map quotes. A single itinerary
// can stop early. Both use the same roads and linked teleport arrays.
function routes(locs, fromId, target, roadsOnly) {
  const prev = [], steps = [], queue = [fromId];
  prev[fromId] = -1;
  steps[fromId] = 0;
  let arrays = roadsOnly ? [] : locs.filter(hasTeleportArray).map(l => l.id);
  for (let i = 0; i < queue.length && steps[target] === undefined; i++) {
    const cur = queue[i];
    let neighbors = locs[cur]?.links || [];
    if (arrays.length && hasTeleportArray(locs[cur])) {
      neighbors = neighbors.concat(arrays);
      arrays = [];
    }
    for (const nb of neighbors) {
      if (steps[nb] !== undefined) continue;
      prev[nb] = cur;
      steps[nb] = steps[cur] + 1;
      queue.push(nb);
    }
  }
  return { prev, steps };
}
export function travelDistances(c) {
  return routes(c.world.locations, c.location, null, false).steps;
}
export function path(c, fromId, toId, { roadsOnly = false } = {}) {
  const locs = c.world?.locations;
  if (!locs?.[fromId] || !locs[toId]) return null;
  if (fromId === toId) return [fromId];
  const { prev } = routes(locs, fromId, toId, roadsOnly);
  if (prev[toId] === undefined) return null;
  const itinerary = [];
  for (let id = toId; id !== -1; id = prev[id]) itinerary.push(id);
  return itinerary.reverse();
}
// Raw road distance (hops) of a journey to `toId` from where you stand now.
// How many travel *deeds* that costs depends on your speed (see engine).
export function travelHops(c, toId) { const p = path(c, c.location, toId); return p ? Math.max(1, p.length - 1) : 99; }

/* ----------------------------- helpers ---------------------------------- */
export const locById = (c, id) => (c.world && c.world.locations[id]) || null;
export const currentLoc = c => locById(c, c.location || 0);
export function typeOf(loc) {
  const type = LOC_TYPES[loc?.type] || LOC_TYPES.town;
  const secondary = LOC_TYPES[loc?.secondaryType];
  const trait = LOC_TRAITS[loc?.trait];
  if (!secondary && !trait) return type;
  const label = [type.label, secondary?.label, loc.sectKey && !loc.ruinOf && loc.type !== "sect" ? LOC_TYPES.sect.label : null].filter(Boolean).join(" · ");
  const blurb = trait ? `${type.blurb} ${trait.blurb}` : type.blurb;
  return { ...type, label, blurb, hunt: Math.max(type.hunt, secondary?.hunt || 0) };
}
export const biomeKeyOf = loc => (loc && loc.biome) || "azuredomain";
export const locMarket = l => !!l && (typeOf(l).market || l.landmark?.key === "spirit_market");
export const hasMarket = c => locMarket(currentLoc(c));
export const hasTeleportArray = l => l?.landmark?.key === "teleport_array";
export function isProtectedByPagoda(c, locId) {
  const loc = locById(c, locId);
  return !!loc && [locId, ...(loc.links || [])].some(id =>
    !!D.LANDMARK_BY_KEY[locById(c, id)?.landmark?.key]?.blocksCalamity);
}
export const canDelveHere = c => { const l = currentLoc(c); return !!(l && typeOf(l).delve > 0); };
export const sectSeat = (c, key) => c.world ? c.world.locations.find(l => l.sectKey === key) : null;
// A market in a richer, safer place trades a touch cheaper than a far-flung one;
// Living Geography (unrest spikes prices; prosperity eases them; friendly sect control trims tariffs).
const priceAt = (l, c = null) => {
  const base = [0.9, 1.0, 1.12, 1.28, 1.45][biomeIndex(l.biome)] * (LOC_TRAITS[l.trait]?.priceMult || 1);
  const unrestMult = 1 + Math.max(0, ((l.unrest || 0) - 20) / 220);
  const prospMult = 1 - Math.max(-0.08, Math.min(0.10, ((l.prosperity != null ? l.prosperity : 50) - 50) / 500));
  let sectMult = 1;
  if (c && l.controlSect) {
    if (l.controlSect === "own" || (c.sectKey && l.controlSect === c.sectKey)) sectMult = 0.92;
  }
  const sentimentMult = 1 - Math.max(-100, Math.min(100, l.sentiment || 0)) * 0.0008;
  const investmentMult = 1 - Math.max(0, Math.min(100, l.invested || 0)) * 0.0004;
  const marketMult = l.economy?.priceIndex ? Math.max(0.85, Math.min(1.3, l.economy.priceIndex)) : 1;
  return +(base * unrestMult * prospMult * sectMult * sentimentMult * investmentMult * marketMult).toFixed(3);
};
export const locPriceMult = c => { const l = currentLoc(c); return l ? priceAt(l, c) : 1; };

/* Living Geography helpers (灵脉·繁荣·动荡·势力版图) */
export const veinGradeOf = l => Math.max(1, Math.min(5, Math.round((l && l.vein) || 2)));
export const veinInfoOf = l => D.spiritVeinAt(veinGradeOf(l));
export const veinCultBonus = l => (veinInfoOf(l) ? veinInfoOf(l)[3] : 0);
export const veinYieldMult = l => (veinInfoOf(l) ? veinInfoOf(l)[4] : 1);
/* Phase 2 — local Qi. A drawn-down vein gives less; a vein of the cultivator's
 * own element gives more. Depletion recovers with time (see tickGeography). */
const THUNDER = new Set(["Lightning", "Thunder"]);
export function cultivatorElements(c) {
  const out = new Set([...(c?.root?.elements || []), ...(c?.element ? [c.element] : [])]);
  for (const el of out) if (THUNDER.has(el)) { out.add("Lightning"); out.add("Thunder"); }
  return out;
}
export function veinAffinityBonus(l, c) {
  const element = l?.veinElement;
  if (!element || !cultivatorElements(c).has(element)) return 0;
  const depletion = Math.max(0, Math.min(100, l.veinDepletion || 0));
  return +(0.015 * veinGradeOf(l) * (1 - depletion / 200)).toFixed(4);
}
export function effectiveVeinCultBonus(l, c = null) {
  const base = veinCultBonus(l);
  const depletion = Math.max(0, Math.min(100, l?.veinDepletion || 0)) / 100;
  const local = base > 0 ? base * (1 - 0.8 * depletion) : base - 0.04 * depletion;
  return +(local + veinAffinityBonus(l, c)).toFixed(4);
}
export function depleteVein(l, amount = 1) {
  if (!l) return 0;
  l.veinDepletion = Math.max(0, Math.min(100, Math.round(((l.veinDepletion || 0) + Math.max(0, amount)) * 10) / 10));
  return l.veinDepletion;
}
export function recoverVein(l, amount = 1) {
  if (!l) return 0;
  l.veinDepletion = Math.max(0, Math.min(100, Math.round(((l.veinDepletion || 0) - Math.max(0, amount)) * 10) / 10));
  return l.veinDepletion;
}
export function shiftVein(l, delta) {
  if (!l) return 2;
  l.vein = Math.max(1, Math.min(5, Math.round((l.vein || 2) + delta)));
  return l.vein;
}
export function shiftSentiment(l, delta) {
  if (!l) return 0;
  l.sentiment = Math.max(-100, Math.min(100, (l.sentiment || 0) + delta));
  return l.sentiment;
}
export function shiftUnrest(l, delta) {
  if (!l) return 0;
  l.unrest = Math.max(0, Math.min(100, Math.round((l.unrest || 0) + delta)));
  return l.unrest;
}
export function shiftProsperity(l, delta) {
  if (!l) return 50;
  l.prosperity = Math.max(0, Math.min(100, Math.round((l.prosperity != null ? l.prosperity : 50) + delta)));
  return l.prosperity;
}
export function setControlSect(l, sectKey) {
  if (!l) return null;
  l.controlSect = sectKey || null;
  return l.controlSect;
}
export function sectTerritory(c, sectKey) {
  if (!c || !c.world || !Array.isArray(c.world.locations) || !sectKey) return [];
  return c.world.locations.filter(l => l.controlSect === sectKey);
}
// Tribute follows owned roads from the sect's abode, without crossing rival land.
export function connectedSectTerritory(c) {
  const seat = locById(c, c.abodeLocation ?? c.location);
  if (!seat) return [];
  const seen = new Set([seat.id]);
  const queue = [seat];
  for (const loc of queue) {
    for (const id of loc.links || []) {
      const neighbor = locById(c, id);
      if (neighbor?.controlSect !== "own" || seen.has(id)) continue;
      seen.add(id);
      queue.push(neighbor);
    }
  }
  return queue.filter(loc => loc.controlSect === "own");
}
// Straight-line distance, in (rough) years of travel: near is 1, the far edge ~3.
export function travelYears(c, toId) {
  const a = currentLoc(c), b = locById(c, toId);
  if (!a || !b) return 1;
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  return Math.max(1, Math.min(3, Math.round(d / 28)));
}

// Keep the old single-key world model (`c.region`, market pricing) in lockstep
// with the player's current location, so every legacy system needs no changes.
export function syncLocation(c) {
  const l = currentLoc(c);
  if (l) { c.region = l.biome; c.priceMult = locPriceMult(c); }
}

export function getImperialCapital(c) {
  const world = c.world;
  const locations = world?.locations;
  if (!locations?.length) return null;
  const capital = locations.find(l => l.id === world.capitalLocId)
    || locations.find(l => l.id === world.empire?.capitalLocId)
    || locations.find(l => l.id === world.start && l.type === "city")
    || locations.find(l => l.type === "city")
    || locations.find(l => typeOf(l)?.settle);
  if (!capital) return null;
  world.capitalLocId = capital.id;
  for (const loc of locations) {
    if (loc === capital) loc.isCapital = true;
    else if (loc.isCapital) delete loc.isCapital;
  }
  return capital;
}

// Pick a fitting birthplace on the map matching the soul's background biome & type.
export function pickBirthLocation(world, backgroundKey, rng) {
  const locs = world?.locations || [];
  if (!locs.length) return null;
  const prof = D.BACKGROUND_PROFILES?.[backgroundKey];
  if (!prof) return locs.find(l => l.id === world.start) || locs[0];
  const types = prof.locTypes || [];
  const exact = locs.filter(l => l.biome === prof.biome && (!types.length || types.includes(l.type)));
  if (exact.length) return rng ? rng.choice(exact) : exact[0];
  const sameBiome = locs.filter(l => l.biome === prof.biome);
  if (sameBiome.length) return rng ? rng.choice(sameBiome) : sameBiome[0];
  const sameType = types.length ? locs.filter(l => types.includes(l.type)) : [];
  if (sameType.length) return rng ? rng.choice(sameType) : sameType[0];
  return locs.find(l => l.id === world.start) || locs[0];
}

export function placeAtBirthplace(c, rng) {
  if (!c?.world?.locations?.length) return null;
  const loc = (c.backgroundKey === "imperial_heir" && getImperialCapital(c))
    || pickBirthLocation(c.world, c.backgroundKey, rng);
  if (loc) {
    c.location = loc.id;
    c.birthLocId = loc.id;
    c.birthplace = loc.name;
    syncLocation(c);
  }
  return loc;
}

// Set the known starting location immediately and draw the map on its first
// read. Creating a lineage profile alone does not need to allocate roads.
export function seedWorld(c, rng, config) {
  const prof = D.BACKGROUND_PROFILES?.[c.backgroundKey];
  const startBiome = prof?.biome || D.REGIONS[0][0];
  const start = { biome: startBiome, trait: TYPE_TRAITS.city };
  c.location = 0;
  c.journeyTo = null;
  c.region = start.biome;
  c.priceMult = priceAt(start);
  const setWorld = world => {
    Object.defineProperty(c, "world", { value: world, configurable: true, enumerable: true, writable: true });
  };
  Object.defineProperty(c, "world", {
    configurable: true, enumerable: true,
    get() {
      const world = ensureCelestialWorld(generateWorld(rng, config), c.age);
      setWorld(world);
      if (c.birthLocId == null && c.age === 0) placeAtBirthplace(c, rng);
      return world;
    },
    set: setWorld,
  });
}

function ensureCelestialWorld(world, age = 0) {
  if (!Object.hasOwn(D.CONSTELLATION_BY_KEY, world.constellation)) {
    world.constellation = D.CONSTELLATIONS[age % D.CONSTELLATIONS.length].key;
  }
  if (!Array.isArray(world.starfalls)) world.starfalls = [];
  const defaults = {
    nextYear: (Math.floor(age / 12) + 1) * 12, locId: null, locName: null,
    active: false, attendedYear: null, championName: null,
  };
  world.assembly ??= {};
  for (const [key, value] of Object.entries(defaults))
    if (world.assembly[key] === undefined) world.assembly[key] = value;
  return world;
}

export function starfallAt(c, locId) {
  return (c.world?.starfalls || []).find(site => site.locId === locId &&
    site.spawnedAge <= c.age && site.expiresAge > c.age && !site.harvested && !site.rivalClaimed) || null;
}

export function assemblyAt(c, locId) {
  const assembly = c.world?.assembly;
  return assembly?.active && assembly.nextYear === c.age && assembly.locId === locId ? assembly : null;
}

function ensureLivingWorld(world, withLivingState = true) {
  world.calamities ??= [];
  world.rumors ??= [];
  world.marketDemand ??= {};
  world.eraMomentum ??= { era: null, score: 0 };
  world.eraHistory ??= [];
  if (withLivingState) ensureLivingWorldState(world);
  return world;
}

// Historic sites take root in the same biome on a newly drawn map.
export function seedWorldLegacy(c, rng) {
  const entries = Meta.listWorldLegacy();
  if (!entries.length || c.world.legacySeeded) return;
  const sites = new Map(), used = new Set();
  for (const entry of entries) {
    const landmark = entry.kind === "landmark" && Object.hasOwn(D.LANDMARK_BY_KEY, entry.landmarkKey);
    const vein = entry.kind === "vein" && Number.isFinite(entry.veinGrade);
    if (!landmark && !vein) continue;
    const key = JSON.stringify([entry.biome, entry.locName]);
    const candidates = c.world.locations.filter(l => l.biome === entry.biome && !used.has(l.id) && !l.landmark);
    const site = sites.get(key) || candidates.find(l => l.name === entry.locName) || rng.choice(candidates);
    if (!site) continue;
    sites.set(key, site);
    used.add(site.id);
    if (landmark && !site.landmark) site.landmark = { key: entry.landmarkKey, builderName: entry.builderName, legacy: true };
    if (vein) site.vein = Math.min(5, Math.max(veinGradeOf(site), Math.round(entry.veinGrade)));
  }
  c.world.legacySeeded = true;
  syncLocation(c);
}

// Drop a freshly born / loaded / reincarnated soul into a world, generating one
// if they have none. Idempotent unless `fresh` forces a brand-new realm.
export function ensureWorld(c, rng, fresh = false) {
  if (fresh || !c.world || !Array.isArray(c.world.locations) || !c.world.locations.length) {
    c.world = generateWorld(rng);
    c.location = c.world.start;
    c.journeyTo = null;
  }
  ensureLivingWorld(c.world, false);
  ensureCelestialWorld(c.world, c.age);
  if (c.location == null || !locById(c, c.location)) c.location = c.world.start;
  if (!c.birthplace) {
    const bl = locById(c, c.birthLocId ?? c.location) || locById(c, c.world.start);
    if (bl) { c.birthplace = bl.name; if (c.birthLocId == null) c.birthLocId = bl.id; }
  }
  // Backfill roads for any world saved before the network existed.
  if (c.world.locations[0] && !c.world.locations[0].links) buildLinks(c.world.locations);
  // Seat any newly added sects onto an existing legacy map without disturbing
  // location IDs, coordinates, or the player's current location/abode.
  const locs = c.world.locations;
  const hadControl = locs.some(l => l.controlSect !== undefined);
  const seated = new Set(locs.filter(l => l.sectKey).map(l => l.sectKey));
  for (const s of D.SECTS) {
    const key = s[0];
    if (seated.has(key)) continue;
    const wantBi = SECT_BIOME[key] != null ? SECT_BIOME[key] : 0;
    const avail = locs.filter(l => !l.sectKey && l.id !== c.world.start);
    const pick = avail.find(l => biomeIndex(l.biome) === wantBi && l.id !== c.abodeLocation)
      || avail.find(l => Math.abs(biomeIndex(l.biome) - wantBi) <= 1 && l.id !== c.abodeLocation)
      || avail.find(l => l.id !== c.abodeLocation)
      || avail[0];
    if (pick) {
      pick.sectKey = key;
      if (!pick.controlSect) pick.controlSect = key;
      if (SEAT_TRAITS[key] && !pick.trait) pick.trait = SEAT_TRAITS[key];
      seated.add(key);
    }
  }
  settleDryGround(c.world);
  // Phase 2 geography on an atlas saved before it existed: new isles are
  // appended, existing tiles keep their IDs, types, names and coordinates.
  if (c.world.atlas && !c.world.atlas.geography) shapeGeography(c.world, { legacy: true, namer: placeNamer(c.world) });
  // Phase 3 factions on an atlas saved before they existed (seats, roads and dossiers only).
  if (c.world.atlas && !c.world.atlas.factionsVersion) enrichFactions(c.world, { legacy: true });
  // Phase 4 recorded lives, monuments, tombs and provenance on an atlas saved before them.
  // Legacy backfill moves no site, changes no domain and writes no chronicle entry.
  if (c.world.atlas && !c.world.atlas.historyVersion) simulateHistory(c.world, { legacy: true });
  // Backfill Living Geography fields on legacy worlds
  for (const l of locs) {
    const band = biomeIndex(l.biome);
    if (l.vein == null) l.vein = initialVeinGrade(l.type, l.trait, band, rng);
    if (l.prosperity == null) l.prosperity = initialProsperity(l.type, band, rng);
    if (l.unrest == null) l.unrest = initialUnrest(l.type, band, rng);
    if (typeof l.landmark === "string") {
      l.landmark = Object.hasOwn(D.LANDMARK_BY_KEY, l.landmark)
        ? { key: l.landmark, builderName: c.name || "Unknown", builtAge: c.age || 0 }
        : null;
    } else {
      l.landmark ??= null;
    }
    l.sentiment ??= 0;
    l.invested ??= 0;
    if (l.controlSect === undefined) l.controlSect = l.sectKey || null;
  }
  if (!hadControl && c.ownSect && c.abodeLocation != null) {
    const ownSeat = locById(c, c.abodeLocation);
    if (ownSeat && !ownSeat.sectKey) ownSeat.controlSect = "own";
  }
  if (!hadControl || !locs.some(l => l.controlSect && !l.sectKey)) seedSpheresOfInfluence(locs);
  ensureGeoFields(c.world);
  ensureLivingWorldState(c.world);
  // Migrate an old save's free-floating region onto a fitting map location.
  syncLocation(c);
  return c.world;
}
