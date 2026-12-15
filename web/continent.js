/* The continental atlas uses axial hexes. Each tile is a real location, so
 * travel, settlement actions, residents, roads and sect campaigns share IDs. */
import * as D from "./data.js";
import * as P from "./world-prose.js";
import { enrichFactions } from "./factions.js";
import { simulateHistory } from "./history-sim.js";

export const SIZES = { small: 7, standard: 9, vast: 12 };
export const AGES = [1000, 5000, 10000];
// Phase 7 world setting: how many lesser houses and lesser sects share the land.
// "standard" (one of each per ring of the continent) keeps the founding stream intact.
export const FACTION_COUNT_DELTA = { few: -3, standard: 0, crowded: 4 };
const DIRECTIONS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const distance = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
export const hexDistance = (a, b) => distance(a.q - b.q, a.r - b.r);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const personalName = rng => rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND);
const regalia = D.ARTIFACTS.filter(a => a[3] === "Earth" && a[2] !== "weapon");
const traditions = ["Open Gates", "Inner Lineage", "Council of Elders"];
const placeWords = ["Reed", "Ash", "Silk", "Lotus", "Cypress", "Orchid", "Snow", "Ivory", "Bronze", "Onyx", "Rain", "Plum", "Hawk", "Pine", "Amber", "Rose", "Copper", "Moss", "Apricot", "White", "Indigo", "Flame", "Grey", "Peach", "Red", "Gilt", "Black", "Winter", "Summer", "Autumn", "Spring", "River"];
const shortName = s => s.split(" (")[0];

export function continent(rng, config, makePlace, seatBiomes, seatTypes, mandatory) {
  const size = Object.hasOwn(SIZES, config.size) ? config.size : "standard";
  const radius = SIZES[size], years = AGES.includes(config.years) ? config.years : 5000;
  const seed = rng.s >>> 0;
  const cells = [], xy = new Map(), rotation = rng.uniform(0, 2 * Math.PI);
  // Carve bays along the last ring only. Every coastal tile has an inland neighbour.
  for (let ring = 0; ring <= radius; ring++) {
    for (let q = -ring; q <= ring; q++) for (let r = -ring; r <= ring; r++) {
      if (distance(q, r) !== ring) continue;
      const u = q + r / 2, v = r * Math.sqrt(3) / 2;
      const angle = Math.atan2(v, u) + rotation;
      if (ring === radius && rng.random() < 0.38 + 0.3 * Math.cos(5 * angle)) continue;
      const d = ring / radius;
      const band = d <= 0.30 ? 0 : d <= 0.52 ? 1 : d <= 0.68 ? 2 : d <= 0.82 ? 3 : 4;
      const ridge = Math.sin(u * 0.74 + rotation) + Math.cos(v * 0.81 - rotation) + rng.uniform(-0.4, 0.4);
      const terrain = ridge > 1 ? "peaks" : ridge < -1 ? "wetlands" :
        band === 3 ? "badlands" : ridge > 0 ? "forest" : "plains";
      const vein = clamp(Math.round(2 + Math.abs(ridge) + rng.uniform(-1, 1)), 1, 5);
      xy.set(q + "," + r, cells.length);
      cells.push({ q, r, x: 50 + u * 46 / radius, y: 50 + v * 46 / radius, ring, band, terrain, vein });
    }
  }
  for (const cell of cells) {
    cell.neighbors = DIRECTIONS.map(([a,b]) => xy.get((cell.q+a) + "," + (cell.r+b))).filter(id => id != null);
  }
  // Rivers run from high country to the coast along the lowest outward path.
  const sources = cells.filter(c => c.terrain === "peaks" && c.ring && c.ring <= radius / 2);
  for (const source of rng.sample(sources, Math.min(3,sources.length))) {
    let node = source;
    while (node && !node.river) {
      node.river = true;
      node = node.neighbors.map(i => cells[i]).filter(n => n.ring > node.ring)
        .sort((a,b) => Number(a.terrain === "peaks") - Number(b.terrain === "peaks"))[0];
    }
  }
  cells[0].type = "city";
  const unused = D.REGIONS.map((_, band) => cells.filter(c => c.band === band && !c.type));
  function reserve(band, type, sectKey = null) {
    const pool = unused[band];
    const spiritual = sectKey || type === "sanctum";
    const scores = pool.map(t => (spiritual ? t.vein : t.river ? 3 : t.terrain === "plains" ? 2 : 1) + rng.uniform(0, 2));
    const site = pool.splice(scores.indexOf(Math.max(...scores)), 1)[0];
    Object.assign(site, { type, sectKey });
    return site;
  }
  for (const [key] of D.SECTS) reserve(seatBiomes[key], seatTypes[key] || "sect", key);
  mandatory.forEach((types, b) => types.forEach(t => reserve(b, t)));
  const locations = cells.map((tile, id) => {
    const { q,r,x,y,ring,terrain,river,band,neighbors,sectKey } = tile;
    const type = tile.type || (rng.random() < 0.08 ? rng.choice(["village","town","sanctum","ruin"]) : "wild");
    const loc = makePlace({ type, sectKey }, { q,r,x,y,terrain,ring }, band);
    loc.links = neighbors.slice();
    if (river) { loc.river = true; loc.prosperity += 8; }
    if (!tile.type && type === "wild") {
      loc.backcountry = true;
      loc.trait = tile.vein === 5 ? "spirit_vein" : rng.choice(["beast_nest", "forbidden_mist", "ancient_battlefield"]);
    }
    loc.vein = sectKey || type === "sanctum" ? Math.max(3, tile.vein) : tile.vein;
    return loc;
  });
  const atlas = { seed, size, radius, years, factions: {}, events: [] };
  const world = { locations, start: 0, atlas };
  const reserved = new Set();
  function add(key, kind, name, seat, strength, surname = null) {
    const founder = (surname || rng.choice(D.SURNAMES)) + " " + personalName(rng);
    const f = { key, kind, name, founder, seat: seat.id, strength, founded: rng.randint(1, Math.floor(years * 0.24)) };
    if (surname) f.surname = surname;
    atlas.factions[key] = f;
    seat.seatOf = key;
    reserved.add(seat.id);
    return f;
  }
  const crown = add("throne", "Imperial court", "Dragon Throne", locations[0], 100);
  crown.founder = personalName(rng); // surname comes from the dynasty chosen at birth
  for (const [key,name,,,tier] of D.SECTS) {
    const seat = locations.find(l => l.sectKey === key);
    const f = add(key, "Great sect", shortName(name), seat, 35 + tier * 7 + seat.vein * 3);
    f.tradition = rng.choice(traditions);
  }
  function estate(biome, fringe = false) {
    const available = locations.filter(l => !reserved.has(l.id) && !l.sectKey && l.type !== "ruin" &&
      (!biome || l.biome === biome) && (fringe ? l.ring >= radius-1 : l.ring < radius));
    const candidates = available.filter(l => ["town","city","village","academy","sanctum"].includes(l.type));
    const site = rng.choice(candidates.length ? candidates : available);
    if (site.backcountry || ["wild","frontier"].includes(site.type)) {
      site.type = fringe ? "frontier" : "village";
      site.trait = fringe ? "forbidden_mist" : "trade_crossroads";
      delete site.backcountry;
    }
    return site;
  }
  for (const h of D.RIVAL_CLANS) {
    const seat = estate(h.biome);
    add(h.key, "Great house", h.name, seat, 40 + Math.round(h.power/10), h.name.split(" ")[1]);
  }
  const lesser = Math.max(2, radius + (FACTION_COUNT_DELTA[config.factionCounts] || 0));
  const surnames = rng.sample(D.SURNAMES.filter(n => !D.RIVAL_CLANS.some(h => h.name.split(" ")[1] === n)), lesser);
  const words = rng.sample(placeWords, lesser + 8);
  for (let i = 0; i < lesser; i++) {
    const house = add("estate"+i, "Lesser house", "House "+surnames[i], estate(), rng.randint(18,41), surnames[i]);
    const school = add("school"+i, "Lesser sect", words[i]+" "+rng.choice(["Crane Hall","Bell Sect","Mist Society","Flower Abbey"]), estate(), rng.randint(20,45));
    for (const f of [house,school]) {
      const seat = locations[f.seat];
      const kind = f === house ? "Great house" : "Great sect";
      const patrons = Object.values(atlas.factions).filter(g => g.kind === kind);
      f.patron = patrons.sort((a,b) => hexDistance(seat,locations[a.seat]) - hexDistance(seat,locations[b.seat]))[0].key;
    }
  }
  for (let i = 0; i < 4; i++) add("free"+i, "Independent", words[lesser+i]+" "+["Coast League","Mountain Court","Tide Brotherhood","Exiles"][i], estate(null,true), rng.randint(35,60));
  const orders = [];
  for (let i = 0; i < 4; i++) {
    const seat = rng.choice(locations.filter(l => l.backcountry && !l.seatOf));
    orders.push(add("ancient"+i, "Ancient order", words[lesser+4+i]+" "+rng.choice(["Lantern Palace","Cloud Temple","Mirror Court"]), seat, rng.randint(22,49)));
  }
  simulateFounding(world, rng, orders);
  settleDryGround(world);
  return world;
}

// Finalize lowland terrain after all seats and ruins are known. Keeping the
// seeded site IDs and random stream intact also lets us repair saves in place.
export function settleDryGround(world) {
  if (!world.atlas) return;
  const land = world.locations;
  const sites = land.filter(l => l.type !== "wild" || l.seatOf || l.sectKey);
  for (const site of sites) {
    if (site.terrain === "wetlands") site.terrain = "plains";
  }

  // Flood from the capital in layers of marsh crossings. Exhaust dry ground
  // in each layer first, then raise only the paths needed by isolated sites.
  const capital = world.atlas.factions.throne.seat;
  const parent = new Map([[capital, null]]);
  let layer = [capital];
  while (layer.length) {
    const next = [];
    for (const id of layer) {
      for (const neighbor of land[id].links) {
        if (parent.has(neighbor) || hexDistance(land[id], land[neighbor]) !== 1) continue;
        parent.set(neighbor, id);
        if (land[neighbor].terrain === "wetlands") next.push(neighbor);
        else layer.push(neighbor);
      }
    }
    layer = next;
  }
  const connected = new Set([capital]);
  for (const site of sites) {
    for (let id = site.id; id != null && !connected.has(id); id = parent.get(id)) {
      if (land[id].terrain === "wetlands") land[id].terrain = "plains";
      connected.add(id);
    }
  }
}

function simulateFounding(world, rng, orders) {
  const { locations: land, atlas: a } = world;
  const factions = Object.values(a.factions);
  const { years, events } = a;
  const record = (year, key, site, text, other = null, details) =>
    events.push({ year, key, site, text, other, ...details });
  const unity = a.unification = rng.randint(Math.floor(years * 0.36), Math.floor(years * 0.52));
  for (const f of factions) {
    const seat = land[f.seat];
    if (f.key === "throne") {
      record(f.founded, f.key, seat.id, "The future God Emperor established a court at " + seat.name + ".");
      record(unity, f.key, seat.id, "The God Emperor united the interior. The coastal leagues kept their independence.");
    } else {
      record(f.founded, f.key, seat.id, f.founder+" founded "+f.name+" at "+seat.name+".");
      if (f.patron) {
        const patron = a.factions[f.patron];
        record(unity + rng.randint(1,50), f.key, seat.id, f.name+" swore service to "+patron.name+".", f.patron);
      }
    }
    seat.domain = f.key;
  }
  // Competition for the same ground shapes each institution's opening fortunes.
  // Every home survives except the old orders defeated in the unification wars.
  const relics = rng.sample(regalia, orders.length);
  for (let year = unity + rng.randint(250,600); year < years-150; year += rng.randint(200,550)) {
    const heir = personalName(rng);
    const fate = rng.choice(["ascended beyond the clouds", "abdicated to enter seclusion", "fell during a tribulation"]);
    record(year,"throne",0,"The sovereign " + fate + ". The court crowned " + heir + " in the ancestral hall.", null, { crowned: heir });
  }
  let unified = false;
  for (let year = 25; year <= years; year += 25) {
    if (year >= unity && !unified) {
      unified = true;
      for (const f of factions) if (f.kind === "Great house" || f.kind === "Great sect") {
        f.charter = f.strength >= 55 ? "Founding ally" : "Sworn vassal";
        record(unity, f.key, f.seat, f.name + (f.strength >= 55 ? " carried the imperial banner in the unification." : " submitted to the Dragon Throne."), "throne");
      }
    }
    if (year >= unity && orders.length) {
      const fallen = orders.sort((a,b) => b.strength-a.strength).pop();
      const ruin = land[fallen.seat];
      const winner = factions.filter(f => ["Great house","Great sect"].includes(f.kind))
        .sort((a,b) => (b.strength - 9*hexDistance(ruin,land[b.seat])) - (a.strength - 9*hexDistance(ruin,land[a.seat])))[0];
      fallen.fell = year;
      winner.strength += 5;
      ruin.type = "ruin";
      ruin.trait = "ancient_battlefield";
      ruin.name = fallen.name + " Ruins";
      delete ruin.backcountry;
      const relic = relics.pop();
      ruin.relic = { key: relic[0], owner: fallen.key, buried: year };
      for (const t of land) if (t.domain === fallen.key) t.domain = winner.key;
      record(year, fallen.key, ruin.id, winner.name+" overran "+fallen.name+". The last keeper sealed the "+relic[1]+" beneath the broken hall.", winner.key);
    }
    for (const f of factions) {
      if (f.fell || f.founded > year) continue;
      const seat = land[f.seat];
      f.strength = clamp(f.strength + rng.randint(-4,3) + (seat.vein >= 4 ? 1 : 0), 12, 95);
      // Expand along a connected route from the holdfast to a contested border.
      let edge = seat;
      for (let step = 0; step < 5; step++) {
        edge = land[rng.choice(edge.links)];
        if (edge.domain !== f.key) break;
      }
      if (edge.seatOf || edge.domain === f.key) continue;
      if (f.kind === "Independent" && edge.ring < a.radius - 1) continue;
      const prior = a.factions[edge.domain];
      if (prior && prior.strength + rng.randint(-20,30) > f.strength) continue;
      edge.domain = f.key;
      if (!prior) continue;
      edge.unrest = clamp(edge.unrest + 12,0,100);
      edge.prosperity = clamp(edge.prosperity - 6,0,100);
      if (edge.vein >= 4 && !edge.disputed) {
        edge.disputed = true;
        record(year, f.key, edge.id, f.name+" seized the vein at "+edge.name+" from "+prior.name+".", prior.key);
      }
    }
  }
  // Settle unclaimed land according to proximity. Imperial jurisdiction is
  // distinct from the sect whose disciples cultivate a spiritual vein.
  const active = factions.filter(f => !f.fell);
  for (const l of land) {
    let best = -Infinity;
    if (!l.domain) for (const f of active) {
      const score = f.strength/24 - hexDistance(l,land[f.seat]);
      if (score > best) { best = score; l.domain = f.key; }
    }
    const owner = a.factions[l.domain];
    l.independent = owner.kind === "Independent" || (!l.seatOf && l.ring === a.radius);
    if (l.independent && owner.kind !== "Independent") {
      const free = active.filter(f => f.kind === "Independent");
      l.domain = free.sort((a,b) => hexDistance(l,land[a.seat])-hexDistance(l,land[b.seat]))[0].key;
    }
    const patron = a.factions[l.domain].patron || l.domain;
    if (D.SECT_BY_KEY[patron]) l.controlSect = patron;
    l.prosperity = clamp(l.prosperity + Math.round((a.factions[l.domain].strength - 50)/5), 0, 100);
  }
  events.sort((a,b) => a.year-b.year);
}

/* ======================= Phase 2 — geography & civilization =======================
 * Provinces, regions, ranges, valleys, climate, natural borders, forbidden
 * wilderness, overseas isles, connected spirit veins, blessed lands, secret
 * realms, migrating beasts, settlement tiers and the road/waterway network.
 *
 * Everything here draws from its own stream seeded by the atlas, never from
 * the caller's RNG, so Phase 1 sites, residents and history are unchanged and
 * a legacy atlas can be backfilled to the same result it would have had. */
export const CLIMATES = ["temperate", "monsoon", "arid", "alpine", "coastal"];
export const VEIN_ELEMENTS = ["Metal", "Wood", "Water", "Fire", "Earth", "Lightning", "Ice", "Void"];
export const SETTLEMENT_TYPES = ["city", "town", "village", "hamlet", "academy", "sect", "sanctum", "garrison", "stronghold", "frontier"];
const SETTLED = new Set(SETTLEMENT_TYPES);
export const isSettlement = l => !!l && (SETTLED.has(l.type) || !!l.seatOf || !!l.sectKey);
const TIER_RANK = { city: 9, town: 7, stronghold: 6, academy: 6, sect: 6, village: 5, garrison: 4, hamlet: 3, sanctum: 3, frontier: 2, ruin: 1, wild: 0 };
const PROVINCE_BY_SECTOR = [1, 7, 2, 6, 3, 8, 4, 5]; // E, SE, S, SW, W, NW, N, NE (screen y points south)
const REGION_INNER = ["Basin", "Lowlands", "Prefecture", "Commandery", "Vale", "Reach"];
const REGION_OUTER = ["Marches", "Highlands", "Steppe", "Expanse", "Dominion", "Reach"];
const CONVERTED_TRAIT = { hamlet: "spirit_vein", garrison: "ancient_battlefield", stronghold: "sword_forge" };
const DISTRICT_KEYS = ["inner", "market", "scholars", "garrison", "commons"];
const BASE_RAIN = { wetlands: 84, forest: 64, plains: 48, peaks: 40, badlands: 16, island: 70 };
const ROAD_COST = { plains: 1, forest: 2, badlands: 2, peaks: 4, island: 1 };
const POPULATION = { city: 120000, town: 18000, village: 1600, hamlet: 320, academy: 3200, sect: 5200, sanctum: 240, garrison: 1400, stronghold: 2600, frontier: 500, ruin: 0, wild: 40 };
const CULTIVATOR_SHARE = { city: 0.03, town: 0.02, village: 0.01, hamlet: 0.01, academy: 0.18, sect: 0.4, sanctum: 0.3, garrison: 0.05, stronghold: 0.08, frontier: 0.04, ruin: 0, wild: 0.25 };
const DEVELOPMENT = { city: 82, town: 62, academy: 58, sect: 56, stronghold: 54, garrison: 44, village: 36, hamlet: 22, sanctum: 24, frontier: 16, ruin: 8, wild: 4 };

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// The same generator as engine.js's RNG, without importing the engine.
function geoStream(seed) {
  let s = seed >>> 0;
  const random = () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random,
    randint: (a, b) => a + Math.floor(random() * (b - a + 1)),
    choice: arr => arr[Math.floor(random() * arr.length)],
    sample(arr, k) { const pool = arr.slice(), out = []; for (let i = 0; i < k && pool.length; i++) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]); return out; },
  };
}
const bandOf = l => Math.max(0, D.REGIONS.findIndex(r => r[0] === l.biome));
const angleOf = l => (Math.atan2(l.y - 50, l.x - 50) + 2 * Math.PI) % (2 * Math.PI);
const edgeKey = (a, b) => a < b ? a + "," + b : b + "," + a;

function populationOf(l, noise) {
  const type = Object.hasOwn(POPULATION, l.type) ? l.type : "village";
  const scale = 0.55 + (l.prosperity ?? 50) / 100 + noise * 0.3;
  const mortal = Math.round(POPULATION[type] * scale * (l.isCapital || l.districts ? 2.5 : 1) / 10) * 10;
  const share = CULTIVATOR_SHARE[type] * (0.7 + veinOf(l) * 0.12);
  const cultivator = type === "wild" ? Math.round(veinOf(l) * 2 * scale) : Math.max(type === "ruin" ? 0 : 1, Math.round(mortal * share));
  return { mortal, cultivator };
}
const veinOf = l => Math.max(1, Math.min(5, Math.round(l.vein || 2)));
function developmentOf(l, noise) {
  const type = Object.hasOwn(DEVELOPMENT, l.type) ? l.type : "village";
  const roads = (l.roadLinks?.length ? 6 : 0) + (l.waterwayLinks?.length ? 4 : 0);
  return clamp(Math.round(DEVELOPMENT[type] + roads + (l.river ? 4 : 0) + veinOf(l) - bandOf(l) * 3 + (noise - 0.5) * 8 + (l.districts ? 10 : 0)), 0, 100);
}
function climateByBiome(l) {
  return ["temperate", "monsoon", "alpine", "arid", "arid"][bandOf(l)];
}
function elementByTerrain(l, noise) {
  if (l.forbiddenZone) return noise < 0.6 ? "Void" : "Lightning";
  switch (l.terrain) {
    case "peaks": return l.climate === "alpine" && noise < 0.45 ? (bandOf(l) >= 2 ? "Ice" : "Lightning") : noise < 0.8 ? "Metal" : "Lightning";
    case "forest": return noise < 0.85 ? "Wood" : "Earth";
    case "wetlands": case "island": return noise < 0.8 ? "Water" : "Wood";
    case "badlands": return noise < 0.55 ? "Fire" : "Earth";
    default: return l.river ? "Water" : noise < 0.65 ? "Earth" : noise < 0.85 ? "Wood" : "Fire";
  }
}

// Cheap per-tile defaults: used for road-map saves with no atlas and as a
// final safety net after a partial backfill. Never overwrites a stored field.
export function ensureGeoFields(world) {
  const land = world?.locations || [];
  const hex = !!world?.atlas;
  for (const l of land) {
    const noise = hashString("geo|" + l.id + "|" + (l.name || "")) % 1000 / 1000;
    l.climate ??= climateByBiome(l);
    l.rainfall ??= clamp(Math.round({ temperate: 52, monsoon: 76, alpine: 40, arid: 18, coastal: 66 }[l.climate] + (noise - 0.5) * 16), 0, 100);
    l.regionName ??= D.REGIONS[bandOf(l)][1];
    l.provinceId ??= null;
    l.veinElement ??= elementByTerrain(l, noise);
    l.veinDepletion ??= 0;
    l.veinLineId ??= null;
    l.roadLinks ??= hex ? [] : (l.links || []).slice();
    l.waterwayLinks ??= [];
    l.prosperity ??= 50;
    l.population ??= populationOf(l, noise);
    l.development ??= developmentOf(l, noise);
  }
  return world;
}

// `namer(type, rng)` returns a unique { name, cn } for a settlement converted
// from open wilderness. A legacy atlas keeps every existing tile's type.
export function shapeGeography(world, { legacy = false, namer = null, history = true } = {}) {
  const a = world?.atlas;
  if (!a || !Array.isArray(world.locations)) return ensureGeoFields(world || {});
  if (a.geography) return ensureGeoFields(world);
  const rng = geoStream(hashString([a.seed, a.size, a.years, "phase2"].join("|")));
  const land = world.locations;
  const R = a.radius;
  const salt = a.seed + "|";
  const tags = new Map();
  const noise = (id, tag) => {
    let h = tags.get(tag);
    if (h === undefined) tags.set(tag, h = hashString(salt + tag));
    h = Math.imul(h ^ (id + 0x9E3779B9), 0x85EBCA6B); h ^= h >>> 13;
    h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const mainland = new Map();
  for (const l of land) if (!l.isIsland) mainland.set(l.q + "," + l.r, l);
  const hexNeighbors = l => DIRECTIONS.map(([dq, dr]) => mainland.get((l.q + dq) + "," + (l.r + dr))).filter(Boolean);
  const coastal = l => DIRECTIONS.some(([dq, dr]) => !mainland.has((l.q + dq) + "," + (l.r + dr)));
  const relicKeys = new Set(land.filter(l => l.relic).map(l => l.relic.key));
  const eventSites = new Set(a.events.map(e => e.site));

  /* ---- Islands and independent overseas civilizations ---- */
  const islands = [], overseas = [];
  {
    const claimed = new Set(mainland.keys()), buffer = new Set();
    const coast = land.filter(l => l.ring === R && !l.isIsland);
    const templates = P.OVERSEAS_CIV_TEMPLATES;
    const isleNames = rng.sample(P.ISLAND_NAMES, P.ISLAND_NAMES.length);
    const total = templates.length + 2;
    const clusterSize = { small: 2, standard: 3, vast: 3 }[a.size] || 2;
    const offset = rng.random() * 2 * Math.PI;
    const independents = Object.values(a.factions).filter(f => f.kind === "Independent" && !f.fell);
    for (let k = 0; k < total; k++) {
      const civ = templates[k] || null;
      const aim = (offset + k * 2 * Math.PI / total) % (2 * Math.PI);
      const gap = l => { const d = Math.abs(angleOf(l) - aim); return Math.min(d, 2 * Math.PI - d); };
      const openings = l => DIRECTIONS.map(([dq, dr]) => [l.q + dq, l.r + dr])
        .filter(([q, r]) => distance(q, r) === R + 1 && !claimed.has(q + "," + r) && !buffer.has(q + "," + r));
      let port = null, best = Infinity;
      for (const l of coast) {
        const score = gap(l) + (l.terrain === "wetlands" ? 0.25 : 0) - (isSettlement(l) ? 0.15 : 0);
        if (score < best && openings(l).length) { best = score; port = l; }
      }
      if (!port) continue;
      const cells = [rng.choice(openings(port))];
      const size = civ ? clusterSize : 1;
      while (cells.length < size) {
        const options = [];
        for (const [q, r] of cells) for (const [dq, dr] of DIRECTIONS) {
          const p = [q + dq, r + dr], key = p.join(",");
          const ring = distance(p[0], p[1]);
          if (ring >= R + 1 && ring <= R + 2 && !claimed.has(key) && !buffer.has(key) &&
            !cells.some(c => c[0] === p[0] && c[1] === p[1]) && !options.some(o => o.join(",") === key)) options.push(p);
        }
        if (!options.length) break;
        cells.push(rng.choice(options));
      }
      for (const [q, r] of cells) {
        claimed.add(q + "," + r);
        for (const [dq, dr] of DIRECTIONS) buffer.add((q + dq) + "," + (r + dr));
      }
      const islandId = "is" + islands.length;
      const [isleName, isleCn] = isleNames[islands.length % isleNames.length];
      const owner = civ ? civ.key : independents.slice().sort((x, y) =>
        hexDistance(port, land[x.seat]) - hexDistance(port, land[y.seat]) || (x.key < y.key ? -1 : 1))[0]?.key || port.domain;
      const tiles = cells.map(([q, r], j) => {
        const type = civ ? ["town", "hamlet", "wild"][Math.min(j, 2)] : "wild";
        const u = q + r / 2, v = r * Math.sqrt(3) / 2, id = land.length;
        const tile = {
          id, q, r, x: 50 + u * 46 / R, y: 50 + v * 46 / R, terrain: "island", ring: distance(q, r),
          biome: port.biome, type, sectKey: null,
          trait: type === "town" ? "trade_crossroads" : type === "hamlet" ? "spirit_vein" : "beast_nest",
          name: j ? isleName + " " + ["Strand", "Reef", "Cove", "Spit"][j - 1] : isleName,
          cn: j ? isleCn + ["滩", "礁", "湾", "嘴"][j - 1] : isleCn,
          vein: clamp(2 + Math.floor(noise(id, "isle-vein") * 3) + (type === "wild" ? 1 : 0), 1, 5),
          prosperity: { town: 54, hamlet: 36, wild: 18 }[type] + Math.round((noise(id, "isle-prosper") - 0.5) * 12),
          unrest: { town: 16, hamlet: 20, wild: 30 }[type] + Math.round(noise(id, "isle-unrest") * 8),
          controlSect: null, landmark: null, sentiment: 0, invested: 0, links: [],
          isIsland: true, island: islandId, independent: true, domain: owner,
          overseasCiv: civ ? civ.key : null,
        };
        if (type === "wild") tile.backcountry = true;
        land.push(tile);
        return tile;
      });
      for (const t of tiles) for (const o of tiles) if (t !== o && hexDistance(t, o) === 1) t.links.push(o.id);
      tiles[0].links.push(port.id);
      port.links.push(tiles[0].id);
      port.port = islandId;
      islands.push({ id: islandId, name: isleName, cn: isleCn, tiles: tiles.map(t => t.id), port: port.id, civ: civ ? civ.key : null });
      if (!civ || a.factions[civ.key]) continue;
      const seat = tiles[0];
      const founder = rng.choice(D.SURNAMES) + " " + personalName(rng);
      const f = {
        key: civ.key, kind: "Overseas realm", name: civ.name, cn: civ.cn, founder, seat: seat.id,
        strength: rng.randint(30, 55), founded: rng.randint(1, Math.floor(a.years * 0.3)),
        ethos: civ.ethos, specialty: civ.specialty, island: islandId, port: port.id,
      };
      a.factions[civ.key] = f;
      seat.seatOf = civ.key;
      overseas.push({ key: civ.key, name: civ.name, cn: civ.cn, ethos: civ.ethos, specialty: civ.specialty, seat: seat.id, island: islandId, port: port.id });
      if (!legacy) a.events.push({ year: f.founded, key: civ.key, site: seat.id, other: null,
        text: founder + " raised the banners of the " + civ.name + " on " + isleName + ", beyond the reach of any continental throne." });
    }
    if (!legacy) a.events.sort((x, y) => x.year - y.year);
  }

  /* ---- Settlement tiers: noble strongholds, sect settlements, garrisons, hamlets ---- */
  if (!legacy && namer) {
    const open = l => l && l.type === "wild" && l.backcountry && !l.seatOf && !l.sectKey && !l.relic &&
      !l.isIsland && !l.disputed && l.terrain !== "wetlands" && l.ring < R && !eventSites.has(l.id);
    // A raised settlement takes settled-land fortunes, not the wilderness's.
    const SETTLED_BASE = { hamlet: [46, 16], garrison: [42, 12], stronghold: [62, 10] };
    const convert = (l, type, extra) => {
      const { name, cn } = namer(type, rng);
      const [prosper, unrest] = SETTLED_BASE[type], band = bandOf(l);
      Object.assign(l, { type, name, cn, trait: CONVERTED_TRAIT[type] }, extra);
      l.prosperity = clamp(Math.max(l.prosperity, prosper - band * 5 + rng.randint(-6, 6)), 0, 100);
      l.unrest = clamp(Math.min(l.unrest, unrest + band * 6 + rng.randint(-4, 4)), 0, 100);
      delete l.backcountry;
    };
    const pick = (list, score) => list.filter(open).sort((x, y) => score(y) - score(x) || x.id - y.id)[0];
    for (const f of Object.values(a.factions)) {
      if (f.fell || !["Great house", "Lesser house"].includes(f.kind)) continue;
      const seat = land[f.seat];
      const site = pick(seat.links.map(i => land[i]), l => l.vein + noise(l.id, "hold"));
      if (!site) continue;
      convert(site, "stronghold", { strongholdOf: f.key, domain: f.key, independent: false });
    }
    for (const f of Object.values(a.factions)) {
      if (f.kind !== "Great sect") continue;
      const seat = land[f.seat];
      const site = pick(seat.links.map(i => land[i]), l => -l.vein + noise(l.id, "sect-town"));
      if (!site || site.independent) continue;
      convert(site, "hamlet", { sectSettlement: f.key, controlSect: f.key });
      site.prosperity = clamp(site.prosperity + 6, 0, 100);
    }
    const garrisons = [];
    const borderland = land.filter(l => open(l) && !l.independent && l.links.some(i => land[i].independent))
      .sort((x, y) => noise(x.id, "garrison") - noise(y.id, "garrison"));
    for (const l of borderland) {
      if (garrisons.length >= Math.ceil(R / 2) + 1) break;
      if (garrisons.some(g => hexDistance(g, l) < 3)) continue;
      convert(l, "garrison", { garrisonOf: "throne" });
      garrisons.push(l);
    }
    let hamlets = 0;
    for (const l of land) {
      if (hamlets >= R || !open(l) || l.independent || bandOf(l) > 3) continue;
      if (!l.links.some(i => ["village", "town", "city"].includes(land[i].type)) || noise(l.id, "hamlet") > 0.4) continue;
      convert(l, "hamlet", {});
      hamlets++;
    }
  }
  settleDryGround(world);

  /* ---- Provinces and regions ---- */
  const provinceOf = l => l.isIsland ? null : l.ring <= R * 0.30 ? 0 : PROVINCE_BY_SECTOR[Math.round(angleOf(l) / (Math.PI / 4)) % 8];
  const prefixes = rng.sample(P.REGION_PREFIXES, P.REGION_PREFIXES.length);
  const provinces = P.PROVINCE_TITLES.map(([name, cn], id) => ({ id, name, cn, seat: null, regions: [], tiles: 0 }));
  const regions = [], regionKey = new Map();
  for (const l of land) {
    const p = provinceOf(l);
    const key = p == null ? "isle:" + l.island : p === 0 ? "0" : p + (bandOf(l) <= 2 ? ":inner" : ":outer");
    if (!regionKey.has(key)) {
      const id = regions.length;
      const isle = p == null ? islands.find(i => i.id === l.island) : null;
      const name = isle ? isle.name + " Waters" : p === 0 ? prefixes[0] + " Heartland" :
        prefixes[1 + (id % (prefixes.length - 1))] + " " + rng.choice(key.endsWith("inner") ? REGION_INNER : REGION_OUTER);
      regions.push({ id, name, provinceId: p, zone: p == null ? "overseas" : p === 0 ? "heartland" : key.split(":")[1], tiles: 0, island: isle?.id || null });
      regionKey.set(key, id);
      if (p != null) provinces[p].regions.push(id);
    }
    const region = regions[regionKey.get(key)];
    region.tiles++;
    l.regionId = region.id;
    l.regionName = region.name;
    l.provinceId = p;
    if (p != null) provinces[p].tiles++;
  }
  for (const prov of provinces) {
    const best = land.filter(l => l.provinceId === prov.id && isSettlement(l))
      .sort((x, y) => (TIER_RANK[y.type] ?? 0) - (TIER_RANK[x.type] ?? 0) || y.prosperity - x.prosperity || x.id - y.id)[0];
    prov.seat = prov.id === 0 ? a.factions.throne.seat : best ? best.id : null;
  }

  /* ---- Mountain ranges and valleys ---- */
  const clusters = test => {
    const seen = new Set(), out = [];
    for (const l of land) {
      if (l.isIsland || seen.has(l.id) || !test(l)) continue;
      const group = [l];
      seen.add(l.id);
      for (const t of group) for (const n of hexNeighbors(t)) if (!seen.has(n.id) && test(n)) { seen.add(n.id); group.push(n); }
      out.push(group);
    }
    return out.sort((x, y) => y.length - x.length || x[0].id - y[0].id);
  };
  const mountainRanges = clusters(l => l.terrain === "peaks").filter(g => g.length >= 2).slice(0, P.MOUNTAIN_RANGE_NAMES.length)
    .map((group, i) => {
      const [name, cn] = P.MOUNTAIN_RANGE_NAMES[i];
      const id = "mr" + i;
      for (const t of group) t.rangeId = id;
      const summit = group.slice().sort((x, y) => y.vein - x.vein || x.id - y.id)[0];
      return { id, name, cn, tiles: group.map(t => t.id), summit: summit.id };
    });
  const valleys = clusters(l => (l.terrain === "plains" || l.terrain === "forest") &&
    hexNeighbors(l).filter(n => n.terrain === "peaks").length >= 2).slice(0, P.VALLEY_NAMES.length)
    .map((group, i) => {
      const [name, cn] = P.VALLEY_NAMES[i];
      const id = "va" + i;
      for (const t of group) t.valleyId = id;
      return { id, name, cn, tiles: group.map(t => t.id), range: hexNeighbors(group[0]).find(n => n.rangeId)?.rangeId || null };
    });

  /* ---- Climate and rainfall ---- */
  for (const l of land) {
    const coast = l.isIsland || coastal(l);
    const south = Math.sin(angleOf(l)) * Math.min(1, l.ring / R);
    const rain = (BASE_RAIN[l.terrain] ?? 50) + (l.river ? 14 : 0) + (coast ? 8 : 0) + 12 * south +
      (noise(l.id, "rain") - 0.5) * 16 - (bandOf(l) === 3 ? 8 : 0);
    l.rainfall = clamp(Math.round(rain), 0, 100);
    l.climate = l.terrain === "peaks" ? "alpine" : coast ? "coastal" :
      l.terrain === "badlands" || l.rainfall < 30 ? "arid" : l.rainfall >= 66 ? "monsoon" : "temperate";
  }
  for (const region of regions) {
    const counts = {};
    for (const l of land) if (l.regionId === region.id) counts[l.climate] = (counts[l.climate] || 0) + 1;
    region.climate = CLIMATES.slice().sort((x, y) => (counts[y] || 0) - (counts[x] || 0))[0];
  }

  /* ---- Natural borders between regions and provinces ---- */
  const borders = new Map();
  const rank = { mountain: 3, river: 2, open: 1 };
  for (const l of land) {
    if (l.isIsland) continue;
    for (const n of hexNeighbors(l)) {
      if (n.id < l.id || n.regionId === l.regionId) continue;
      const kind = l.terrain === "peaks" || n.terrain === "peaks" ? "mountain" : l.river || n.river ? "river" : "open";
      const [ra, rb] = l.regionId < n.regionId ? [l.regionId, n.regionId] : [n.regionId, l.regionId];
      const key = ra + "|" + rb;
      const entry = borders.get(key) || { kind: "open", regions: [ra, rb], tiles: new Set(), counts: { mountain: 0, river: 0, open: 0 } };
      entry.counts[kind]++;
      entry.tiles.add(l.id); entry.tiles.add(n.id);
      borders.set(key, entry);
    }
  }
  const naturalBorders = [];
  for (const entry of [...borders.values()].sort((x, y) => x.regions[0] - y.regions[0] || x.regions[1] - y.regions[1])) {
    const kind = entry.counts.mountain ? "mountain" : entry.counts.river ? "river" : null;
    if (!kind) continue;
    const [ra, rb] = entry.regions;
    naturalBorders.push({ id: "nb" + naturalBorders.length, kind, regions: [ra, rb],
      between: [regions[ra].name, regions[rb].name], provinces: [regions[ra].provinceId, regions[rb].provinceId],
      interprovincial: regions[ra].provinceId !== regions[rb].provinceId,
      tiles: [...entry.tiles].sort((x, y) => x - y) });
  }
  for (const isle of islands) {
    const port = land[isle.port];
    naturalBorders.push({ id: "nb" + naturalBorders.length, kind: "strait", regions: [port.regionId, land[isle.tiles[0]].regionId],
      between: [port.regionName, isle.name], provinces: [port.provinceId, null], interprovincial: true,
      island: isle.id, tiles: [port.id, isle.tiles[0]] });
  }

  /* ---- Forbidden wilderness ---- */
  // Large wild expanses are carved into several contiguous zones of up to six tiles.
  const zoneCores = [];
  for (const group of clusters(l => l.type === "wild" && l.backcountry && bandOf(l) >= 3 && !l.seatOf)) {
    const left = new Set(group);
    while (left.size >= 2 && zoneCores.length < P.FORBIDDEN_ZONE_NAMES.length) {
      const seed = [...left].sort((x, y) => x.id - y.id)[0], core = [seed];
      left.delete(seed);
      for (let i = 0; i < core.length && core.length < 6; i++)
        for (const n of hexNeighbors(core[i])) if (left.has(n) && core.length < 6) { left.delete(n); core.push(n); }
      if (core.length >= 2) zoneCores.push(core);
    }
  }
  const forbiddenZones = zoneCores.map((core, i) => {
      const [name, cn, blurb] = P.FORBIDDEN_ZONE_NAMES[i];
      const id = "fz" + i;
      for (const t of core) { t.forbiddenZone = id; if (!legacy) t.unrest = clamp(t.unrest, 40, 100); }
      return { id, name, cn, blurb, tiles: core.map(t => t.id), danger: clamp(3 + Math.round(core.reduce((s, t) => s + bandOf(t), 0) / core.length), 1, 9) };
    });

  /* ---- Spirit vein elements and connected vein lines ---- */
  for (const l of land) { l.veinElement = elementByTerrain(l, noise(l.id, "element")); l.veinDepletion ??= 0; l.veinLineId = null; }
  const veinNetwork = [];
  const maxLen = Math.floor(R / 2) + 3;
  const sources = land.filter(l => veinOf(l) >= 4).sort((x, y) => veinOf(y) - veinOf(x) || x.id - y.id);
  for (const source of sources) {
    if (source.veinLineId || veinNetwork.length >= R * 2) continue;
    const nodes = [source];
    for (let cur = source; nodes.length < maxLen;) {
      const next = cur.links.map(i => land[i])
        .filter(n => !n.veinLineId && !nodes.includes(n) && veinOf(n) >= 2 && !!n.isIsland === !!cur.isIsland)
        .sort((x, y) => (veinOf(y) + (y.veinElement === source.veinElement ? 0.6 : 0) + noise(y.id, "flow")) -
          (veinOf(x) + (x.veinElement === source.veinElement ? 0.6 : 0) + noise(x.id, "flow")) || x.id - y.id)[0];
      if (!next) break;
      nodes.push(next);
      cur = next;
    }
    if (nodes.length < 3) continue;
    const id = "vl" + veinNetwork.length;
    for (const t of nodes) { t.veinLineId = id; t.veinElement = source.veinElement; }
    veinNetwork.push({ id, element: source.veinElement, nodes: nodes.map(t => t.id),
      grade: clamp(Math.round(nodes.reduce((s, t) => s + veinOf(t), 0) / nodes.length), 1, 5) });
  }

  /* ---- Blessed lands, secret realms, treasures, migrating beasts ---- */
  const spaced = (list, count, gap) => {
    const out = [];
    for (const l of list) { if (out.length >= count) break; if (!out.some(o => hexDistance(o, l) < gap)) out.push(l); }
    return out;
  };
  const blessedLands = spaced(land.filter(l => veinOf(l) >= 4 && !l.forbiddenZone && l.type !== "ruin")
    .sort((x, y) => (veinOf(y) * 10 + (y.veinLineId ? 5 : 0) + noise(y.id, "bless") * 6) - (veinOf(x) * 10 + (x.veinLineId ? 5 : 0) + noise(x.id, "bless") * 6) || x.id - y.id),
  P.BLESSED_LAND_NAMES.length, 3).map((l, i) => {
    const [name, cn] = P.BLESSED_LAND_NAMES[i];
    l.blessedLand = "bl" + i;
    return { id: l.blessedLand, name, cn, site: l.id, element: l.veinElement, grade: veinOf(l) };
  });
  const realmScore = l => (l.type === "ruin" ? (l.relic ? 2 : 4) : 0) + (l.forbiddenZone ? 3 : 0) + veinOf(l) + noise(l.id, "realm") * 2;
  const secretRealms = spaced(land.filter(l => !l.blessedLand && !l.isIsland && (l.type === "ruin" || l.forbiddenZone || (l.type === "wild" && veinOf(l) >= 4)))
    .sort((x, y) => realmScore(y) - realmScore(x) || x.id - y.id), P.SECRET_REALM_NAMES.length, 3).map((l, i) => {
    const [name, cn] = P.SECRET_REALM_NAMES[i];
    l.secretRealm = "sr" + i;
    return { id: l.secretRealm, name, cn, site: l.id, element: l.veinElement, minRealm: clamp(bandOf(l) + 1, 1, 6), forbidden: l.forbiddenZone || null };
  });
  const treasureScore = l => (l.forbiddenZone ? 3 : 0) + (l.secretRealm ? 3 : 0) + veinOf(l) + noise(l.id, "treasure") * 2;
  const hoards = land.filter(l => !l.relic && veinOf(l) >= 3 && (l.type === "wild" || l.type === "ruin" || l.secretRealm))
    .sort((x, y) => treasureScore(y) - treasureScore(x) || x.id - y.id).slice(0, Math.ceil(R * 1.2));
  for (const l of hoards) {
    const tier = D.ARTIFACT_GRADES[clamp(veinOf(l) - 1 + (l.forbiddenZone ? 1 : 0), 1, 4)];
    const pool = D.ARTIFACTS.filter(x => x[3] === tier && !relicKeys.has(x[0]));
    const art = rng.choice(pool);
    if (art) l.treasure = { key: art[0], tier, element: l.veinElement, hidden: true };
  }
  const roam = l => (l.type === "wild" || l.forbiddenZone) && !l.isIsland;
  const route = (from, to) => {
    const prev = new Map([[from.id, null]]), queue = [from.id];
    for (let i = 0; i < queue.length && !prev.has(to.id); i++)
      for (const n of land[queue[i]].links) if (!prev.has(n) && !land[n].isIsland) { prev.set(n, queue[i]); queue.push(n); }
    if (!prev.has(to.id)) return null;
    const path = [];
    for (let id = to.id; id != null; id = prev.get(id)) path.push(id);
    return path.reverse();
  };
  const seasons = ["spring", "summer", "autumn", "winter"];
  const beastMigrations = [];
  for (const [name, cn, element] of P.BEAST_MIGRATION_NAMES) {
    const habitat = land.filter(l => roam(l) && l.veinElement === element);
    const grounds = (habitat.length >= 2 ? habitat : land.filter(roam)).sort((x, y) => noise(x.id, name) - noise(y.id, name));
    const from = grounds[0];
    if (!from) continue;
    const to = grounds.find(l => { const d = hexDistance(from, l); return d >= 3 && d <= 8; }) ||
      land.filter(l => roam(l) && hexDistance(from, l) >= 3).sort((x, y) => hexDistance(from, x) - hexDistance(from, y) || x.id - y.id)[0];
    const path = to && route(from, to);
    if (!path) continue;
    beastMigrations.push({ id: "bm" + beastMigrations.length, name, cn, element, from: from.id, to: to.id, route: path,
      season: seasons[beastMigrations.length % 4], forbidden: from.forbiddenZone || to.forbiddenZone || null });
  }

  /* ---- Capital districts ---- */
  const capital = land[0];
  capital.districts = P.CAPITAL_DISTRICT_NAMES.map(([name, cn, blurb], i) => ({ key: DISTRICT_KEYS[i], name, cn, blurb }));

  /* ---- Roads, waterways, sea routes and trade corridors ---- */
  const roadCost = new Map([[capital.id, 0]]), parent = new Map([[capital.id, null]]);
  {
    const frontier = [capital.id];
    while (frontier.length) {
      let best = 0;
      for (let i = 1; i < frontier.length; i++) if (roadCost.get(frontier[i]) < roadCost.get(frontier[best])) best = i;
      const id = frontier.splice(best, 1)[0];
      for (const n of land[id].links) {
        const t = land[n];
        if (t.terrain === "wetlands" || t.isIsland || hexDistance(land[id], t) !== 1) continue;
        const cost = roadCost.get(id) + (ROAD_COST[t.terrain] ?? 2) - (t.river ? 0.5 : 0);
        if (roadCost.has(n) && roadCost.get(n) <= cost) continue;
        if (!roadCost.has(n)) frontier.push(n);
        roadCost.set(n, cost);
        parent.set(n, id);
      }
    }
  }
  const pathFromCapital = id => {
    if (!parent.has(id)) return null;
    const out = [];
    for (let at = id; at != null; at = parent.get(at)) out.push(at);
    return out.reverse();
  };
  const roadSet = new Set();
  for (const l of land) {
    if (!isSettlement(l)) continue;
    if (l.isIsland) {
      for (const n of l.links) if (land[n].isIsland && isSettlement(land[n])) roadSet.add(edgeKey(l.id, n));
      continue;
    }
    const path = pathFromCapital(l.id);
    if (path) for (let i = 1; i < path.length; i++) roadSet.add(edgeKey(path[i - 1], path[i]));
  }
  const waterSet = new Set();
  for (const l of land) if (l.river) for (const n of l.links) if (land[n].river && hexDistance(l, land[n]) === 1) waterSet.add(edgeKey(l.id, n));
  const seaRoutes = islands.map((isle, i) => {
    waterSet.add(edgeKey(isle.port, isle.tiles[0]));
    return { id: "sl" + i, island: isle.id, civ: isle.civ, from: isle.port, to: isle.tiles[0], path: [isle.port, isle.tiles[0]] };
  });
  const tradeRoutes = [];
  for (const prov of provinces) {
    if (!prov.id || prov.seat == null) continue;
    const path = pathFromCapital(prov.seat);
    if (!path || path.length < 2) continue;
    tradeRoutes.push({ id: "tr" + tradeRoutes.length, kind: "caravan", name: prov.name.replace(/ Province$/, "") + " Caravan Road",
      from: capital.id, to: prov.seat, province: prov.id, path });
  }
  for (const isle of islands) {
    if (!isle.civ) continue;
    const path = pathFromCapital(isle.port);
    if (!path) continue;
    tradeRoutes.push({ id: "tr" + tradeRoutes.length, kind: "maritime", name: isle.name + " Sea Lane",
      from: capital.id, to: isle.tiles[0], civ: isle.civ, path: [...path, isle.tiles[0]] });
  }
  // Every trade corridor must travel on published roads or waterways: caravan legs and the
  // overland approach to a port are roads (unless already a waterway); the crossing is a sea lane.
  for (const r of tradeRoutes)
    for (let k = 1; k < r.path.length; k++) {
      const key = edgeKey(r.path[k - 1], r.path[k]);
      if (!waterSet.has(key)) roadSet.add(key);
    }
  const asEdges = set => [...set].map(k => k.split(",").map(Number)).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const roads = asEdges(roadSet), waterways = asEdges(waterSet);
  for (const l of land) { l.roadLinks = []; l.waterwayLinks = []; }
  for (const [x, y] of roads) { land[x].roadLinks.push(y); land[y].roadLinks.push(x); }
  for (const [x, y] of waterways) { land[x].waterwayLinks.push(y); land[y].waterwayLinks.push(x); }
  for (const l of land) { l.roadLinks.sort((x, y) => x - y); l.waterwayLinks.sort((x, y) => x - y); }
  for (const r of tradeRoutes) for (const id of r.path) land[id].tradeRoutes = [...(land[id].tradeRoutes || []), r.id];

  /* ---- Population and development ---- */
  for (const l of land) {
    const n = noise(l.id, "people");
    l.population = populationOf(l, n);
    l.development = developmentOf(l, n);
  }

  Object.assign(a, {
    geography: { version: 1, legacy },
    provinces, regions, mountainRanges, valleys, naturalBorders, forbiddenZones, islands, overseas,
    veinNetwork, blessedLands, secretRealms, beastMigrations,
    capitalDistricts: capital.districts.map(d => ({ key: d.key, name: d.name, cn: d.cn, site: capital.id })),
    routes: { roads, waterways, seaRoutes, tradeRoutes },
  });
  ensureGeoFields(world);
  // Phase 3 factions settle on the finished geography (own stream; idempotent).
  enrichFactions(world, { legacy });
  // Phase 4 history runs last: generations of recorded lives and the events
  // that set today's borders (own stream; idempotent via atlas.historyVersion).
  if (history) simulateHistory(world, { legacy });
  return world;
}
