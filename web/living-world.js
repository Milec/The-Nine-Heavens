/* The Nine Heavens — Phase 5: Living World Simulation.
 *
 * Cheap O(locations + factions) background simulation for large populations,
 * interconnected regional economies (production, mines, supply/demand, markets,
 * caravans, taxes, estates, sect consumption, war damage, wealth disparities),
 * and dynamic politics (diplomacy, marriage pacts, alliances, expansion,
 * rebellions, imperial recognition, faction replacement, and NPC throne challenges).
 */
import * as D from "./data.js";
import * as P from "./world-prose.js";

export const LIVING_WORLD_VERSION = 1;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round2 = v => Math.round(v * 100) / 100;

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    random: next,
    uniform: (a, b) => a + (b - a) * next(),
    randint: (a, b) => a + Math.floor(next() * (b - a + 1)),
    choice: arr => arr[Math.floor(next() * arr.length)],
  };
}

const MINE_SPECS = [
  { key: "spirit_stone", label: "Spirit-Stone Vein Mine", good: "spiritStones", terrain: ["peaks", "badlands"] },
  { key: "spirit_iron", label: "Spirit-Iron Ore Mine", good: "ore", terrain: ["peaks", "badlands", "forest"] },
  { key: "cinnabar_pit", label: "Cinnabar & Herb Pit", good: "herbs", terrain: ["peaks", "wetlands", "forest"] },
  { key: "jade_quarry", label: "Marrow-Jade Quarry", good: "spiritStones", terrain: ["peaks", "plains"] },
];

const GOODS = ["grain", "herbs", "ore", "spiritStones", "pills", "tools"];

const SETTLED_TYPES = new Set(["city", "town", "village", "hamlet", "academy", "sanctum", "sect", "garrison", "stronghold"]);

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function currentWorldYear(world) {
  return (world?.atlas?.years || 0) + (world?.year || 0);
}

function recordAtlasEvent(world, year, key, site, text, other = null, kind = "living") {
  const atlas = world?.atlas;
  if (!atlas || !Array.isArray(atlas.events)) return;
  if (site == null || !world.locations?.[site] || !atlas.factions?.[key]) return;
  atlas.events.push({ year, key, site, text, other, kind, living: true });
}

function careerBreakdown(loc, mortal, cultivator) {
  const total = Math.max(1, mortal + cultivator);
  const type = loc.type || "wild";
  const isUrban = type === "city" || type === "town";
  const isAcademy = type === "academy";
  const isGarrison = type === "garrison" || type === "stronghold";
  const isSect = type === "sect" || !!loc.sectKey;
  const hasMine = !!loc.mine;
  const w = {
    farmers: type === "village" || type === "hamlet" ? 52 : isUrban ? 16 : isSect ? 14 : 28,
    artisans: isUrban ? 24 : hasMine ? 26 : 12,
    merchants: isUrban || loc.trait === "trade_crossroads" ? 22 : loc.waterwayLinks?.length ? 14 : 7,
    guards: isGarrison ? 38 : isUrban ? 14 : 10,
    scholars: isAcademy || loc.trait === "scholar_haven" ? 28 : isUrban ? 10 : 4,
    alchemists: loc.trait === "pill_hub" ? 18 : isSect ? 10 : 3,
  };
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  const careers = {};
  let assigned = 0;
  const keys = Object.keys(w);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const n = i === keys.length - 1 ? Math.max(0, mortal - assigned) : Math.round((mortal * w[k]) / sum);
    careers[k] = n;
    assigned += n;
  }
  careers.cultivators = cultivator;
  careers.total = total;
  return careers;
}

function initialTileMine(loc, rng) {
  if (loc.mine) return loc.mine;
  const vein = loc.vein || 2;
  const candidate = loc.terrain === "peaks" || loc.terrain === "badlands" || vein >= 4;
  if (!candidate) return null;
  const chance = loc.terrain === "peaks" ? 0.34 : loc.terrain === "badlands" ? 0.28 : 0.16;
  if (rng.random() >= chance) return null;
  const pool = MINE_SPECS.filter(m => m.terrain.includes(loc.terrain));
  const spec = rng.choice(pool.length ? pool : MINE_SPECS);
  const richness = clamp(Math.round(vein * 18 + rng.randint(5, 20)), 15, 100);
  return {
    key: spec.key,
    label: spec.label,
    good: spec.good,
    richness,
    reserves: clamp(Math.round(richness * 12 + rng.randint(100, 400)), 120, 1600),
    output: Math.max(2, Math.round(richness * 0.35)),
  };
}

function computeTileProduction(loc) {
  const pop = loc.population || { mortal: 40, cultivator: 4 };
  const dev = loc.development != null ? loc.development : 35;
  const vein = loc.vein || 2;
  const warMult = 1 - clamp(loc.economy?.warDamage || 0, 0, 85) / 110;
  const labor = Math.max(0.25, Math.sqrt(Math.max(10, pop.mortal) / 120));
  const cultLabor = Math.max(0.2, Math.sqrt(Math.max(1, pop.cultivator) / 18));
  const riverBoost = loc.river ? 1.25 : 1.0;
  const rainBoost = loc.rainfall != null ? 0.75 + clamp(loc.rainfall, 0, 100) / 180 : 1.0;
  const grain = round2(((loc.terrain === "plains" ? 18 : loc.terrain === "forest" ? 10 : 6) * riverBoost * rainBoost * labor) * warMult);
  const mineOut = loc.mine && loc.mine.reserves > 0 ? Math.min(loc.mine.reserves, loc.mine.output) : 0;
  const herbs = round2((((loc.terrain === "forest" || loc.terrain === "wetlands" ? 12 : 6) * (0.7 + vein * 0.22) * (loc.blessedLand ? 1.5 : 1) * cultLabor) + (loc.mine?.good === "herbs" ? mineOut : 0)) * warMult);
  const ore = round2(((loc.terrain === "peaks" || loc.terrain === "badlands" ? 8 : 2) + (loc.mine?.good === "ore" ? mineOut : 0)) * warMult);
  const spiritStones = round2((vein * 2.5 * (1 - (loc.veinDepletion || 0) / 140) + (loc.mine?.good === "spiritStones" ? mineOut : 0)) * warMult);
  const pills = round2(((loc.trait === "pill_hub" ? 10 : loc.type === "sect" || loc.type === "city" ? 5 : 1.5) * (0.6 + dev / 100) * cultLabor) * warMult);
  const tools = round2(((loc.trait === "sword_forge" ? 10 : loc.type === "city" || loc.type === "town" ? 5 : 1.5) * (0.6 + dev / 100) * labor) * warMult);
  return { grain, herbs, ore, spiritStones, pills, tools };
}

function computeTileDemand(loc) {
  const pop = loc.population || { mortal: 40, cultivator: 4 };
  const isUrban = loc.type === "city" || loc.type === "town";
  const isGarrison = loc.type === "garrison" || loc.type === "stronghold";
  const isSect = loc.type === "sect" || !!loc.sectKey;
  const mFactor = Math.max(0.2, Math.sqrt(Math.max(10, pop.mortal) / 110));
  const cFactor = Math.max(0.2, Math.sqrt(Math.max(1, pop.cultivator) / 14));
  return {
    grain: round2((isUrban ? 14 : 9) * mFactor),
    herbs: round2((isSect || loc.trait === "pill_hub" ? 10 : 4.5) * cFactor),
    ore: round2((isGarrison || loc.trait === "sword_forge" ? 9 : 4) * mFactor),
    spiritStones: round2((isSect ? 14 : 5) * cFactor),
    pills: round2((isSect || isGarrison ? 9 : 3.5) * cFactor),
    tools: round2((isGarrison || isUrban ? 8 : 3.5) * mFactor),
  };
}

function buildInitialCaravans(world, rng) {
  const locs = world.locations || [];
  const tradeRoutes = world.atlas?.routes?.tradeRoutes || [];
  const caravans = [];
  const maxCaravans = Math.min(10, Math.max(3, Math.floor(locs.length / 22)));
  for (let i = 0; i < tradeRoutes.length && caravans.length < maxCaravans; i++) {
    const tr = tradeRoutes[i];
    const path = Array.isArray(tr.path) ? tr.path : Array.isArray(tr.nodes) ? tr.nodes : [];
    if (path.length < 2) continue;
    const good = GOODS[i % GOODS.length];
    caravans.push({
      id: "caravan_" + caravans.length,
      routeId: tr.id || ("tr" + i),
      path: path.slice(),
      step: rng.randint(0, path.length - 1),
      dir: 1,
      good,
      cargo: rng.randint(18, 45),
      wealth: rng.randint(40, 120),
      disrupted: false,
    });
  }
  // Fallback for road-map saves without atlas.routes.tradeRoutes
  if (!caravans.length && locs.length >= 2) {
    const markets = locs.filter(l => l.type === "city" || l.type === "town");
    for (let i = 0; i < Math.min(3, markets.length); i++) {
      const a = markets[i];
      const next = (a.links || [])[0];
      if (next == null || !locs[next]) continue;
      caravans.push({
        id: "caravan_" + i,
        routeId: "local_" + i,
        path: [a.id, next],
        step: 0,
        dir: 1,
        good: GOODS[i % GOODS.length],
        cargo: 24,
        wealth: 60,
        disrupted: false,
      });
    }
  }
  return caravans;
}

function initialDiplomacy(world) {
  const factions = world.atlas?.factions || {};
  const diplo = {};
  const list = Object.values(factions);
  for (const f of list) {
    for (const tie of f.marriageTies || []) {
      const other = typeof tie === "string" ? tie : tie.house;
      if (other && factions[other]) diplo[pairKey(f.key, other)] = "marriage_pact";
    }
    for (const feud of f.feuds || []) {
      const other = typeof feud === "string" ? feud : feud.house;
      if (other && factions[other]) diplo[pairKey(f.key, other)] = "rival";
    }
    if (f.patron && factions[f.patron]) {
      const pk = pairKey(f.key, f.patron);
      if (!diplo[pk]) diplo[pk] = "allied";
    }
  }
  return diplo;
}

/**
 * Idempotently initialize Phase 5 living-world state on a fresh or legacy world.
 * Never mutates existing locations' coordinates, IDs, domains, events, or empire treasury.
 */
export function ensureLivingWorldState(world, rng = null) {
  if (!world || !Array.isArray(world.locations)) return null;
  const alreadyInit = world.livingWorld?.version === LIVING_WORLD_VERSION;
  const locs = world.locations;
  const needsTileRepair = locs.some(l => !l.demographics || !l.economy || !Number.isFinite(l.population?.mortal) || !Number.isFinite(l.population?.cultivator));
  if (alreadyInit && !needsTileRepair) return world.livingWorld;

  const seed = hashStr("living|" + (world.atlas?.seed ?? 1) + "|" + (world.atlas?.size ?? "legacy") + "|" + (world.atlas?.years ?? 0));
  const stream = makeRng(seed);
  const factions = world.atlas?.factions || {};

  let totalMortal = 0;
  let totalCultivator = 0;

  for (const loc of locs) {
    const baseM = loc.type === "city" ? 950 : loc.type === "town" ? 420 : loc.type === "village" ? 180 : loc.type === "hamlet" ? 75 : loc.type === "sect" ? 160 : loc.type === "garrison" || loc.type === "stronghold" ? 210 : 30;
    const baseC = loc.type === "sect" ? 95 : loc.type === "city" ? 85 : loc.type === "academy" || loc.type === "sanctum" ? 45 : loc.type === "town" ? 36 : loc.type === "stronghold" ? 32 : 8;
    if (!loc.population || typeof loc.population !== "object") loc.population = { mortal: baseM, cultivator: baseC };
    const mortal = Math.max(0, Math.round(Number.isFinite(loc.population.mortal) ? loc.population.mortal : baseM));
    const cultivator = Math.max(0, Math.round(Number.isFinite(loc.population.cultivator) ? loc.population.cultivator : baseC));
    loc.population.mortal = mortal;
    loc.population.cultivator = cultivator;
    totalMortal += mortal;
    totalCultivator += cultivator;

    if (!loc.mine) {
      const mine = initialTileMine(loc, stream);
      if (mine) loc.mine = mine;
    }

    if (!loc.demographics) {
      const unrest = loc.unrest || 0;
      loc.demographics = {
        mortal,
        cultivator,
        births: 0,
        deaths: 0,
        marriages: 0,
        netMigration: 0,
        travelers: 0,
        status: mortal + cultivator < 15 ? "depopulated" : unrest >= 65 ? "declining" : (loc.prosperity || 50) >= 65 ? "thriving" : "stable",
        careers: careerBreakdown(loc, mortal, cultivator),
      };
    }

    if (!loc.economy) {
      const supply = computeTileProduction(loc);
      const demand = computeTileDemand(loc);
      const warDamage = loc.disputed || loc.type === "ruin" ? clamp(Math.round((loc.unrest || 0) * 0.4), 0, 55) : 0;
      const wealthDisparity = clamp(Math.round(28 + (loc.type === "city" ? 18 : 6) + (loc.unrest || 0) * 0.25 - (loc.prosperity || 50) * 0.15), 10, 90);
      loc.economy = {
        supply,
        demand,
        priceIndex: 1.0,
        taxRevenue: Math.max(1, Math.round(((loc.prosperity || 50) * 0.4 + mortal * 0.03 + cultivator * 0.25) * (1 - warDamage / 120))),
        warDamage,
        wealthDisparity,
        caravanVisits: 0,
      };
    }
  }

  if (alreadyInit) {
    world.livingWorld.demographics.totalMortal = totalMortal;
    world.livingWorld.demographics.totalCultivator = totalCultivator;
    for (const loc of locs) {
      const pid = loc.provinceId != null ? String(loc.provinceId) : (loc.biome || "realm");
      if (!world.livingWorld.economy.regionalMarkets[pid]) {
        const prov = (world.atlas?.provinces || []).find(p => p.id === loc.provinceId);
        world.livingWorld.economy.regionalMarkets[pid] = {
          id: pid,
          name: prov?.name || loc.regionName || pid,
          supply: Object.fromEntries(GOODS.map(g => [g, 0])),
          demand: Object.fromEntries(GOODS.map(g => [g, 0])),
          priceIndex: 1.0,
          surplus: [],
          shortage: [],
        };
      }
    }
    return world.livingWorld;
  }

  const regionalMarkets = {};
  for (const loc of locs) {
    const pid = loc.provinceId != null ? String(loc.provinceId) : (loc.biome || "realm");
    if (!regionalMarkets[pid]) {
      const prov = (world.atlas?.provinces || []).find(p => p.id === loc.provinceId);
      regionalMarkets[pid] = {
        id: pid,
        name: prov?.name || loc.regionName || pid,
        supply: Object.fromEntries(GOODS.map(g => [g, 0])),
        demand: Object.fromEntries(GOODS.map(g => [g, 0])),
        priceIndex: 1.0,
        surplus: [],
        shortage: [],
      };
    }
    const rm = regionalMarkets[pid];
    for (const g of GOODS) {
      rm.supply[g] = round2(rm.supply[g] + (loc.economy.supply[g] || 0));
      rm.demand[g] = round2(rm.demand[g] + (loc.economy.demand[g] || 0));
    }
  }

  const factionEcon = {};
  for (const f of Object.values(factions)) {
    const disciples = f.disciples ? (f.disciples.inner || 0) + (f.disciples.outer || 0) + (f.disciples.core || 0) : 0;
    const sectConsumption = f.kind === "Great sect" || f.kind === "Lesser sect"
      ? Math.max(8, Math.round(disciples * 0.6 + (f.hiddenElders?.length || 0) * 6))
      : 0;
    factionEcon[f.key] = {
      treasury: Math.max(20, Math.round((f.resources?.treasury || f.strength * 4 || 120))),
      taxIncome: 0,
      estateIncome: 0,
      sectConsumption,
      netBalance: 0,
      warDamage: 0,
    };
  }

  world.livingWorld = {
    version: LIVING_WORLD_VERSION,
    lastTickYear: world.year || 0,
    demographics: {
      totalMortal,
      totalCultivator,
      yearlyBirths: 0,
      yearlyDeaths: 0,
      yearlyMarriages: 0,
      yearlyMigrations: 0,
      extinctSettlements: 0,
      recoveringSettlements: 0,
      migratingBands: [],
    },
    economy: {
      regionalMarkets,
      caravans: buildInitialCaravans(world, stream),
      factions: factionEcon,
      imperialTaxTotal: 0,
      avgPriceIndex: 1.0,
      avgWealthDisparity: 35,
    },
    politics: {
      diplomacy: initialDiplomacy(world),
      alliances: [],
      marriagePacts: [],
      rebellions: [],
      recognitions: [],
      throneChallenges: [],
      replacedFactions: [],
      borderShifts: [],
    },
    chronicle: [],
  };

  return world.livingWorld;
}

/* ========================== 1. DEMOGRAPHICS TICK ========================== */

export function tickDemographics(c, rng, opts = {}) {
  const world = c?.world;
  if (!world?.locations?.length) return [];
  const lw = ensureLivingWorldState(world, rng);
  const locs = world.locations;
  const year = currentWorldYear(world);
  const notes = [];
  const pushNote = (kind, text) => {
    notes.push(text);
    lw.chronicle.push({ year, kind, text });
    if (lw.chronicle.length > 80) lw.chronicle.shift();
    if (opts.record) opts.record("world", text, "scroll");
  };

  let totalMortal = 0, totalCultivator = 0;
  let yearlyBirths = 0, yearlyDeaths = 0, yearlyMarriages = 0, yearlyMigrations = 0;
  let extinctSettlements = 0, recoveringSettlements = 0;
  const migratingBands = [];
  const transfers = [];
  const prevTotals = new Map();
  const recoveredSet = new Set();

  // Pass 1: births, deaths, marriages, recovery, and compute migration transfers without in-place mutation of destinations.
  for (const loc of locs) {
    const demo = loc.demographics;
    const econ = loc.economy;
    const pop = loc.population;
    const settled = SETTLED_TYPES.has(loc.type);
    const unrest = loc.unrest || 0;
    const prosp = loc.prosperity != null ? loc.prosperity : 50;
    const warDmg = econ?.warDamage || 0;
    const vein = loc.vein || 2;

    const prevM = pop.mortal;
    const prevC = pop.cultivator;
    prevTotals.set(loc.id, prevM + prevC);

    // Cheap aggregate cohort rates (births, marriages, mortality)
    const growthMod = (prosp - 45) / 2400 - (unrest / 2600) - (warDmg / 1800);
    const birthRate = clamp(0.026 + growthMod, 0.004, 0.048);
    const deathRate = clamp(0.020 + (unrest / 2200) + (warDmg / 1400) - (prosp / 6000), 0.010, 0.095);
    const marriageRate = clamp(0.012 + (prosp - unrest) / 9000, 0.003, 0.025);

    const mBirths = Math.round(prevM * birthRate);
    const mDeaths = Math.round(prevM * deathRate);
    const cBirths = Math.max(0, Math.round(prevC * (birthRate * 0.45) + (prevM * 0.0008 * (0.6 + vein * 0.2))));
    const cDeaths = Math.round(prevC * clamp(deathRate * 0.65, 0.005, 0.07));
    const marriages = Math.round((prevM + prevC) * marriageRate);

    pop.mortal = Math.max(0, prevM + mBirths - mDeaths);
    pop.cultivator = Math.max(0, prevC + cBirths - cDeaths);

    // Recovery of depopulated or war-scarred settlements in peacetime
    if (settled && pop.mortal < 25 && unrest < 35 && warDmg < 25) {
      const settlers = Math.max(4, Math.round(6 + prosp * 0.12));
      pop.mortal += settlers;
      if (pop.cultivator < 2) pop.cultivator += 1;
      recoveredSet.add(loc.id);
    }

    demo.births = mBirths + cBirths;
    demo.deaths = mDeaths + cDeaths;
    demo.marriages = marriages;
    demo.netMigration = 0;
    demo.travelers = Math.round((loc.roadLinks?.length || 0) * 3 + (loc.waterwayLinks?.length || 0) * 4 + (econ?.caravanVisits || 0) * 5);

    yearlyBirths += demo.births;
    yearlyDeaths += demo.deaths;
    yearlyMarriages += demo.marriages;

    // Queue migration transfers along connected roads/waterways
    const stress = unrest * 0.6 + warDmg * 0.8 + (econ?.priceIndex > 1.25 ? 18 : 0) - prosp * 0.45;
    if (stress > 22 && pop.mortal > 25 && loc.links?.length) {
      const neighbors = (loc.roadLinks?.length ? loc.roadLinks : loc.links)
        .map(id => locs[id])
        .filter(n => n && !n.isIsland && n.terrain !== "wetlands" && (n.unrest || 0) < unrest);
      const dest = neighbors.sort((a, b) => ((b.prosperity || 50) - (b.unrest || 0)) - ((a.prosperity || 50) - (a.unrest || 0)))[0];
      if (dest) {
        const movers = Math.max(2, Math.min(Math.floor(pop.mortal * 0.12), Math.round(stress * 0.6)));
        const cultMovers = Math.min(Math.floor(pop.cultivator * 0.1), Math.max(0, Math.floor(movers / 12)));
        transfers.push({ from: loc, to: dest, movers, cultMovers });
      }
    }
  }

  // Pass 2: apply queued migration transfers atomically before finalizing statuses & totals.
  for (const { from, to, movers, cultMovers } of transfers) {
    const m = Math.min(movers, from.population.mortal);
    const cv = Math.min(cultMovers, from.population.cultivator);
    if (m + cv <= 0) continue;
    from.population.mortal -= m;
    from.population.cultivator -= cv;
    to.population.mortal += m;
    to.population.cultivator += cv;
    from.demographics.netMigration -= (m + cv);
    to.demographics.netMigration += (m + cv);
    yearlyMigrations += m + cv;
    migratingBands.push({ from: from.id, to: to.id, count: m + cv });
    if (m >= 20 && migratingBands.length <= 2) {
      pushNote("migration", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.migration, { count: m + cv, from: from.name, to: to.name }));
    }
  }

  // Pass 3: finalize tile statuses, career breakdowns, and exact realm totals.
  for (const loc of locs) {
    const demo = loc.demographics;
    const econ = loc.economy;
    const pop = loc.population;
    const settled = SETTLED_TYPES.has(loc.type);
    const unrest = loc.unrest || 0;
    const prosp = loc.prosperity != null ? loc.prosperity : 50;
    const warDmg = econ?.warDamage || 0;
    const prevTotal = prevTotals.get(loc.id) || 0;
    const nowTotal = pop.mortal + pop.cultivator;

    if (settled && nowTotal < 15) {
      demo.status = "depopulated";
      extinctSettlements++;
    } else if (recoveredSet.has(loc.id) || (demo.status === "depopulated" && nowTotal >= 15)) {
      demo.status = "recovering";
      recoveringSettlements++;
      if (prevTotal < 15 && nowTotal >= 15 && notes.length < 3) {
        pushNote("recovery", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.recovery, { site: loc.name }));
      }
    } else if (nowTotal < prevTotal * 0.97 || unrest >= 60 || warDmg >= 45) {
      demo.status = "declining";
    } else if (prosp >= 65 && unrest <= 25 && nowTotal >= prevTotal) {
      demo.status = "thriving";
    } else {
      demo.status = "stable";
    }

    demo.mortal = pop.mortal;
    demo.cultivator = pop.cultivator;
    demo.careers = careerBreakdown(loc, pop.mortal, pop.cultivator);

    totalMortal += pop.mortal;
    totalCultivator += pop.cultivator;
  }

  Object.assign(lw.demographics, {
    totalMortal,
    totalCultivator,
    yearlyBirths,
    yearlyDeaths,
    yearlyMarriages,
    yearlyMigrations,
    extinctSettlements,
    recoveringSettlements,
    migratingBands: migratingBands.slice(0, 12),
  });

  return notes;
}

/* ============================ 2. ECONOMY TICK ============================ */

export function tickEconomy(c, rng, opts = {}) {
  const world = c?.world;
  if (!world?.locations?.length) return [];
  const lw = ensureLivingWorldState(world, rng);
  const locs = world.locations;
  const factions = world.atlas?.factions || {};
  const year = currentWorldYear(world);
  const notes = [];
  const pushNote = (kind, text) => {
    notes.push(text);
    lw.chronicle.push({ year, kind, text });
    if (lw.chronicle.length > 80) lw.chronicle.shift();
    if (opts.record) opts.record("world", text, "scroll");
  };

  // Reset regional market accumulators
  const regionalMarkets = lw.economy.regionalMarkets;
  for (const rm of Object.values(regionalMarkets)) {
    for (const g of GOODS) { rm.supply[g] = 0; rm.demand[g] = 0; }
    rm.surplus = [];
    rm.shortage = [];
  }

  // Step 1: Tile production (computed before final reserve depletion), mine extraction, war damage decay
  for (const loc of locs) {
    const econ = loc.economy;
    const unrest = loc.unrest || 0;
    // War damage increases under high unrest/dispute, heals in peace
    if (unrest >= 55) econ.warDamage = clamp(econ.warDamage + Math.round((unrest - 45) / 8), 0, 100);
    else if (econ.warDamage > 0) econ.warDamage = Math.max(0, econ.warDamage - (unrest <= 25 ? 4 : 2));

    econ.supply = computeTileProduction(loc);
    econ.demand = computeTileDemand(loc);
    econ.caravanVisits = 0;

    if (loc.mine && loc.mine.reserves > 0) {
      const drawn = Math.min(loc.mine.reserves, Math.max(1, Math.round(loc.mine.output * (1 - econ.warDamage / 140))));
      loc.mine.reserves = Math.max(0, loc.mine.reserves - drawn);
    }
  }

  // Step 2: Advance trade caravans along trade routes BEFORE regional market aggregation so cargo affects regional prices
  for (const caravan of lw.economy.caravans) {
    if (!caravan.path?.length) continue;
    const nextStep = caravan.step + caravan.dir;
    if (nextStep >= caravan.path.length || nextStep < 0) {
      caravan.dir *= -1;
      caravan.step = clamp(caravan.step + caravan.dir, 0, caravan.path.length - 1);
    } else {
      caravan.step = nextStep;
    }
    const loc = locs[caravan.path[caravan.step]];
    if (!loc || !loc.economy) continue;
    if ((loc.unrest || 0) >= 75 || loc.economy.warDamage >= 70) {
      caravan.disrupted = true;
      caravan.cargo = Math.max(6, Math.round(caravan.cargo * 0.75));
      continue;
    }
    caravan.disrupted = false;
    loc.economy.caravanVisits = (loc.economy.caravanVisits || 0) + 1;
    loc.economy.supply[caravan.good] = round2((loc.economy.supply[caravan.good] || 0) + caravan.cargo * 0.35);
    caravan.wealth = clamp(Math.round(caravan.wealth + 4), 20, 500);
    if (loc.prosperity != null && loc.prosperity < 95) loc.prosperity = clamp(loc.prosperity + 1, 0, 100);
  }

  // Aggregate regional markets after caravan deliveries
  for (const loc of locs) {
    const pid = loc.provinceId != null ? String(loc.provinceId) : (loc.biome || "realm");
    const rm = regionalMarkets[pid];
    if (rm) {
      for (const g of GOODS) {
        rm.supply[g] = round2(rm.supply[g] + (loc.economy.supply[g] || 0));
        rm.demand[g] = round2(rm.demand[g] + (loc.economy.demand[g] || 0));
      }
    }
  }

  // Step 3: Regional market prices, local priceIndex, wealth disparity & tax revenue
  let priceSum = 0, dispSum = 0;
  for (const rm of Object.values(regionalMarkets)) {
    let ratioSum = 0;
    for (const g of GOODS) {
      const s = Math.max(1, rm.supply[g]);
      const d = Math.max(1, rm.demand[g]);
      const ratio = d / s;
      ratioSum += clamp(ratio, 0.6, 1.8);
      if (ratio <= 0.85) rm.surplus.push(g);
      else if (ratio >= 1.2) rm.shortage.push(g);
    }
    rm.priceIndex = round2(clamp(ratioSum / GOODS.length, 0.75, 1.45));
  }

  // Reset faction economic ledgers
  for (const fe of Object.values(lw.economy.factions)) {
    fe.taxIncome = 0;
    fe.estateIncome = 0;
    fe.warDamage = 0;
  }

  let imperialTaxTotal = 0;
  for (const loc of locs) {
    const econ = loc.economy;
    const pid = loc.provinceId != null ? String(loc.provinceId) : (loc.biome || "realm");
    const rm = regionalMarkets[pid];
    const localSupply = GOODS.reduce((a, g) => a + (econ.supply[g] || 0), 0);
    const localDemand = GOODS.reduce((a, g) => a + (econ.demand[g] || 0), 0);
    const localRatio = clamp(localDemand / Math.max(1, localSupply), 0.75, 1.5);
    econ.priceIndex = round2(clamp(((rm?.priceIndex || 1.0) * 0.6 + localRatio * 0.4) * (1 + econ.warDamage / 250), 0.75, 1.6));

    // Wealth disparity rises with war damage, high prices, and large elite/urban concentration
    const dispTarget = clamp(Math.round(
      25 + (loc.type === "city" ? 16 : 5) + econ.warDamage * 0.35 + Math.max(0, (econ.priceIndex - 1) * 35) - (loc.prosperity || 50) * 0.15
    ), 10, 95);
    econ.wealthDisparity = clamp(Math.round(econ.wealthDisparity + Math.sign(dispTarget - econ.wealthDisparity) * Math.min(3, Math.abs(dispTarget - econ.wealthDisparity))), 10, 95);

    const tax = Math.max(1, Math.round(
      ((loc.prosperity || 50) * 0.35 + (loc.population?.mortal || 0) * 0.025 + (loc.population?.cultivator || 0) * 0.2 + (loc.mine?.reserves > 0 ? 6 : 0))
      * (1 - econ.warDamage / 120)
    ));
    econ.taxRevenue = tax;

    // Development drifts with prosperity, caravans, and war damage
    if (loc.development != null) {
      if (econ.warDamage >= 50) loc.development = clamp(loc.development - 1, 0, 100);
      else if ((loc.prosperity || 50) >= 68 && econ.caravanVisits > 0 && loc.development < 95) loc.development = clamp(loc.development + 1, 0, 100);
    }

    // Route taxes to domain holder and Imperial Crown
    const holder = loc.domain && lw.economy.factions[loc.domain];
    if (holder) {
      holder.taxIncome += tax;
      if (loc.type === "stronghold" || loc.type === "city" || loc.type === "town" || loc.mine) {
        holder.estateIncome += Math.round(tax * 0.35);
      }
      holder.warDamage = Math.max(holder.warDamage, econ.warDamage);
    }
    if (!loc.independent && !loc.isIsland) {
      imperialTaxTotal += Math.max(1, Math.round(tax * 0.15));
    }

    priceSum += econ.priceIndex;
    dispSum += econ.wealthDisparity;
  }

  // Step 4: Settle faction treasuries & sect consumption
  for (const [key, fe] of Object.entries(lw.economy.factions)) {
    const f = factions[key];
    if (!f || f.fell) continue;
    const isSect = f.kind === "Great sect" || f.kind === "Lesser sect";
    const disciples = f.disciples ? (f.disciples.inner || 0) + (f.disciples.outer || 0) + (f.disciples.core || 0) : 0;
    fe.sectConsumption = isSect ? Math.max(8, Math.round(disciples * 0.55 + (f.hiddenElders?.length || 0) * 5)) : 0;
    const upkeep = Math.round((f.strength || 30) * 0.35);
    fe.netBalance = fe.taxIncome + fe.estateIncome - fe.sectConsumption - upkeep;
    fe.treasury = clamp(fe.treasury + fe.netBalance, 0, Math.max(10000000, fe.treasury + Math.max(0, fe.netBalance)));
    if (f.resources) f.resources.treasury = fe.treasury;
    if (fe.treasury === 0 && fe.netBalance < -10) {
      f.strength = clamp((f.strength || 30) - 1, 10, 100);
    } else if (fe.netBalance > 25 && (f.strength || 30) < 95) {
      f.strength = clamp((f.strength || 30) + 1, 10, 100);
    }
  }

  lw.economy.imperialTaxTotal = imperialTaxTotal;
  lw.economy.avgPriceIndex = round2(priceSum / locs.length);
  lw.economy.avgWealthDisparity = Math.round(dispSum / locs.length);

  // Feed a bounded living-economy tax contribution into the Imperial Treasury
  if (world.empire && typeof world.empire.treasury === "number" && imperialTaxTotal > 0) {
    world.empire.treasury = Math.max(0, Math.round(world.empire.treasury + Math.min(40, Math.round(imperialTaxTotal / 25))));
  }

  // Chronicle notable booms or famines
  const boom = locs.find(l => l.economy.caravanVisits > 0 && l.economy.priceIndex <= 0.9 && (l.prosperity || 50) >= 78);
  if (boom && rng.random() < 0.08) {
    pushNote("boom", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.boom, { site: boom.name }));
  }
  const famine = locs.find(l => l.economy.warDamage >= 55 && l.economy.priceIndex >= 1.25);
  if (famine && rng.random() < 0.12) {
    pushNote("famine", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.famine, { site: famine.name }));
  }

  return notes;
}

/* ============================ 3. POLITICS TICK ============================ */

const EXPANDABLE_KINDS = new Set(["Great house", "Lesser house", "Great sect", "Lesser sect", "Independent", "Rebel", "Independent alliance"]);
const REPLACEABLE_KINDS = new Set(["Lesser house", "Lesser sect", "Rebel", "Demonic cult", "Assassin order", "Independent alliance"]);

function syncFactionLands(world, factionKey) {
  const f = world.atlas?.factions?.[factionKey];
  if (!f || !Array.isArray(f.lands)) return;
  f.lands = world.locations
    .filter(l => l.domain === factionKey || l.strongholdOf === factionKey || (!f.fell && l.id === f.seat))
    .map(l => l.id)
    .sort((a, b) => a - b);
}

function reconcileCapturedStronghold(world, tile, newOwnerKey) {
  if (!tile?.strongholdOf || tile.strongholdOf === newOwnerKey) return;
  const oldHolder = tile.strongholdOf;
  tile.formerStrongholdOf = oldHolder;
  delete tile.strongholdOf;
  syncFactionLands(world, oldHolder);
}

export function tickPolitics(c, rng, opts = {}) {
  const world = c?.world;
  const atlas = world?.atlas;
  if (!world?.locations?.length || !atlas?.factions) return [];
  const lw = ensureLivingWorldState(world, rng);
  const locs = world.locations;
  const factions = atlas.factions;
  const pol = lw.politics;
  const year = currentWorldYear(world);
  const notes = [];

  const pushNote = (kind, text, factionKey, siteId, otherKey = null) => {
    notes.push(text);
    lw.chronicle.push({ year, kind, text });
    if (lw.chronicle.length > 80) lw.chronicle.shift();
    if (factionKey && siteId != null) recordAtlasEvent(world, year, factionKey, siteId, text, otherKey, kind);
    if (opts.record) opts.record("politics", text, "crown");
  };

  const active = Object.values(factions).filter(f => !f.fell);
  const houses = active.filter(f => f.kind === "Great house" || f.kind === "Lesser house");

  // 1. Diplomacy: Alliances & Marriage Pacts
  if (houses.length >= 2 && (opts.forceDiplomacy || rng.random() < 0.14)) {
    const a = rng.choice(houses);
    const candidates = houses.filter(b => b.key !== a.key && pol.diplomacy[pairKey(a.key, b.key)] !== "rival" && pol.diplomacy[pairKey(a.key, b.key)] !== "war" && pol.diplomacy[pairKey(a.key, b.key)] !== "marriage_pact");
    if (candidates.length) {
      const b = rng.choice(candidates);
      const pk = pairKey(a.key, b.key);
      const isMarriage = rng.random() < 0.55;
      pol.diplomacy[pk] = isMarriage ? "marriage_pact" : "allied";
      if (isMarriage) {
        pol.marriagePacts.push({ year, a: a.key, b: b.key });
        if (Array.isArray(a.marriageTies) && !a.marriageTies.some(t => (t.house || t) === b.key)) a.marriageTies.push({ house: b.key, year });
        if (Array.isArray(b.marriageTies) && !b.marriageTies.some(t => (t.house || t) === a.key)) b.marriageTies.push({ house: a.key, year });
        const seat = locs[a.seat] || locs[0];
        pushNote("marriage_pact", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.marriage_pact, { a: a.name, b: b.name, site: seat.name }), a.key, seat.id, b.key);
      } else {
        pol.alliances.push({ year, a: a.key, b: b.key });
        pushNote("alliance", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.alliance, { a: a.name, b: b.name }), a.key, a.seat, b.key);
      }
    }
  }

  // 2. Expansion & Border Shifts
  if (opts.forceExpansion || rng.random() < 0.16) {
    const attackers = active.filter(f => EXPANDABLE_KINDS.has(f.kind) && f.strength >= 42);
    if (attackers.length) {
      const attacker = rng.choice(attackers);
      const borderTiles = locs.filter(t =>
        !t.seatOf && !t.isIsland && t.domain && t.domain !== attacker.key &&
        factions[t.domain] && !factions[t.domain].fell &&
        (!!t.independent === (attacker.kind === "Independent")) &&
        pol.diplomacy[pairKey(attacker.key, t.domain)] !== "allied" &&
        pol.diplomacy[pairKey(attacker.key, t.domain)] !== "marriage_pact" &&
        attacker.patron !== t.domain && factions[t.domain].patron !== attacker.key &&
        t.links?.some(id => locs[id]?.domain === attacker.key)
      );
      if (borderTiles.length) {
        const tile = rng.choice(borderTiles);
        const defender = factions[tile.domain];
        if (attacker.strength + rng.randint(-10, 15) > (defender.strength || 30)) {
          const prevKey = defender.key;
          tile.domain = attacker.key;
          tile.disputed = true;
          tile.contestedBy = prevKey;
          reconcileCapturedStronghold(world, tile, attacker.key);
          (tile.borderHistory ||= []).push({ year, from: prevKey, to: attacker.key });
          tile.unrest = clamp((tile.unrest || 0) + 10, 0, 100);
          if (tile.economy) tile.economy.warDamage = clamp(tile.economy.warDamage + 14, 0, 100);
          if (D.SECT_BY_KEY[attacker.patron || attacker.key]) tile.controlSect = attacker.patron || attacker.key;
          syncFactionLands(world, prevKey);
          syncFactionLands(world, attacker.key);
          pol.diplomacy[pairKey(attacker.key, prevKey)] = "rival";
          pol.borderShifts.push({ year, site: tile.id, from: prevKey, to: attacker.key });
          attacker.strength = clamp(attacker.strength + 2, 10, 100);
          defender.strength = clamp(defender.strength - 2, 10, 100);
          pushNote("border_shift", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.border_shift, { a: attacker.name, b: defender.name, site: tile.name }), attacker.key, tile.id, prevKey);
        }
      }
    }
  }

  // 3. Rebellions in high-unrest / high-disparity provinces
  const rebelFaction = active.find(f => f.kind === "Rebel");
  const volatileTiles = locs.filter(t => !t.isCapital && !t.isIsland && !t.seatOf && ((t.unrest || 0) >= 65 || (t.economy?.wealthDisparity || 0) >= 75));
  if (rebelFaction && volatileTiles.length && (opts.forceRebellion || rng.random() < 0.12)) {
    const site = rng.choice(volatileTiles);
    const prevKey = site.domain;
    const target = factions[prevKey];
    if (target && target.key !== rebelFaction.key) {
      site.domain = rebelFaction.key;
      site.disputed = true;
      reconcileCapturedStronghold(world, site, rebelFaction.key);
      (site.borderHistory ||= []).push({ year, from: prevKey, to: rebelFaction.key });
      site.unrest = clamp((site.unrest || 0) + 12, 0, 100);
      if (site.economy) site.economy.warDamage = clamp(site.economy.warDamage + 12, 0, 100);
      syncFactionLands(world, prevKey);
      syncFactionLands(world, rebelFaction.key);
      rebelFaction.strength = clamp((rebelFaction.strength || 30) + 4, 10, 100);
      if (world.empire) world.empire.stability = clamp((world.empire.stability ?? 60) - 3, 0, 100);
      pol.rebellions.push({ year, site: site.id, rebel: rebelFaction.key, target: prevKey });
      pushNote("rebellion", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.rebellion, { site: site.name, rebel: rebelFaction.name, target: target.name }), rebelFaction.key, site.id, prevKey);
    }
  }

  // 4. Imperial Recognition of rising factions
  if (opts.forceRecognition || rng.random() < 0.10) {
    const rising = active.find(f =>
      !f.recognized &&
      f.key !== "throne" &&
      (f.kind === "Lesser house" || f.kind === "Merchant guild" || f.kind === "Alchemy guild" || f.kind === "Refining guild" || f.kind === "Independent alliance") &&
      f.strength >= 48
    );
    if (rising) {
      rising.recognized = true;
      rising.charter = "Imperial recognition";
      rising.strength = clamp(rising.strength + 4, 10, 100);
      pol.recognitions.push({ year, faction: rising.key });
      pushNote("imperial_recognition", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.imperial_recognition, { faction: rising.name }), rising.key, rising.seat, "throne");
    }
  }

  // 5. Faction Extinction & Replacement (for collapsed replaceable factions)
  const collapsing = active.find(f =>
    REPLACEABLE_KINDS.has(f.kind) &&
    (f.strength <= 14 || (lw.economy.factions[f.key]?.treasury === 0 && f.strength <= 20))
  );
  if (collapsing && (opts.forceReplacement || rng.random() < 0.25)) {
    const seat = locs[collapsing.seat];
    const replacement = active
      .filter(f => f.key !== collapsing.key && f.key !== "throne" && EXPANDABLE_KINDS.has(f.kind))
      .sort((a, b) => b.strength - a.strength)[0];
    if (seat && replacement) {
      collapsing.fell = year;
      // Create a successor local house/order taking the seat so seatOf stays valid and non-fallen
      const newKey = "dyn_" + collapsing.key + "_" + year;
      collapsing.replacedBy = newKey;
      const surname = rng.choice(D.SURNAMES);
      const newName = collapsing.kind === "Lesser sect" ? surname + " Mountain Hall" : "House " + surname;
      const successor = {
        key: newKey,
        kind: collapsing.kind === "Lesser sect" ? "Lesser sect" : "Lesser house",
        name: newName,
        founder: surname + " " + rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND),
        surname: collapsing.kind === "Lesser sect" ? undefined : surname,
        seat: seat.id,
        strength: clamp(Math.round(replacement.strength * 0.55), 24, 55),
        founded: year,
        patron: replacement.key,
        lands: [seat.id],
      };
      factions[newKey] = successor;
      seat.seatOf = newKey;
      for (const l of locs) {
        if (l.domain === collapsing.key) l.domain = newKey;
        if (l.strongholdOf === collapsing.key) l.strongholdOf = newKey;
      }
      syncFactionLands(world, collapsing.key);
      syncFactionLands(world, newKey);
      // Reconcile live patron/vassal/marriage references to the fallen faction
      for (const other of Object.values(factions)) {
        if (other.patron === collapsing.key) other.patron = newKey;
        if (Array.isArray(other.vassals)) other.vassals = other.vassals.filter(v => (typeof v === "string" ? v : v?.key) !== collapsing.key);
        if (Array.isArray(other.marriageTies)) other.marriageTies = other.marriageTies.filter(t => (t.house || t) !== collapsing.key);
        if (Array.isArray(other.feuds)) other.feuds = other.feuds.filter(t => (t.house || t) !== collapsing.key);
      }
      replacement.vassals ||= [];
      if (!replacement.vassals.some(v => (typeof v === "string" ? v : v?.key) === newKey)) {
        replacement.vassals.push({ key: successor.key, name: successor.name, kind: successor.kind });
      }
      lw.economy.factions[newKey] = { treasury: 120, taxIncome: 0, estateIncome: 0, sectConsumption: 0, netBalance: 0, warDamage: 0 };
      pol.replacedFactions.push({ year, fallen: collapsing.key, successor: newKey, patron: replacement.key, site: seat.id });
      pushNote("extinction", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.extinction, { faction: collapsing.name }), collapsing.key, seat.id, newKey);
    }
  }

  // 6. NPC Challenges to the Dragon Throne
  const empire = world.empire;
  const throne = factions.throne;
  const stability = empire?.stability ?? 65;
  const playerIsSovereign = c?.nobility?.rank === 7;
  if (throne && !world.throneVacant && !playerIsSovereign && (opts.forceChallenge || (stability <= 35 && rng.random() < 0.08))) {
    const sittingId = empire?.sitting?.id ?? null;
    const sittingFaction = atlas.dynasty?.reigns?.at(-1)?.fromFaction ?? null;
    const npcs = Array.isArray(world.npcs) ? world.npcs : null;
    const isIncumbent = n => !n || !n.alive || n.nobilityRank === 7 || (sittingId != null && n.nid === sittingId);
    const challengerFaction = active
      .filter(f => f.key !== "throne" && f.key !== sittingFaction && (f.kind === "Great house" || f.kind === "Rebel" || f.kind === "Great sect"))
      .sort((a, b) => b.strength - a.strength)[0];
    if (challengerFaction) {
      const challengerNpc = npcs?.filter(n => !isIncumbent(n) && (n.clanKey === challengerFaction.key || n.sectKey === challengerFaction.key || n.localFaction === challengerFaction.key))
        .sort((a, b) => (b.realm || 0) - (a.realm || 0) || (b.age || 0) - (a.age || 0))[0] || null;
      const challengerName = challengerNpc?.name || ((challengerFaction.surname || rng.choice(D.SURNAMES)) + " " + rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND));
      const powerRatio = challengerFaction.strength + (100 - stability) * 0.65;
      const crownPower = (throne.strength || 80) + stability * 0.5;
      const succeeded = opts.forceUsurp === true || (opts.forceUsurp !== false && powerRatio > crownPower);
      if (succeeded) {
        const oldSurname = world.imperialSurname || atlas.foundingSurname || "";
        // Synchronize live sitting sovereign in world.npcs so getSittingSovereign agrees with the dynasty reign
        const liveNpcs = world.npcs;
        let finalName = challengerName;
        let finalId = null;
        if (Array.isArray(liveNpcs)) {
          const seatedNpc = challengerNpc && liveNpcs.includes(challengerNpc) && !isIncumbent(challengerNpc) ? challengerNpc
            : liveNpcs.filter(n => !isIncumbent(n) && (n.clanKey === challengerFaction.key || n.sectKey === challengerFaction.key || n.localFaction === challengerFaction.key))
              .sort((a, b) => (b.realm || 0) - (a.realm || 0))[0] || null;
          if (seatedNpc && sittingId != null && seatedNpc.nid === sittingId) return notes;
          for (const n of liveNpcs) {
            if (n?.alive && n.nobilityRank === 7) {
              n.nobilityRank = 5;
              n.leader = false;
              n.title = "Deposed Sovereign";
              n.mandate = 0;
              if (n.courtOffice === "sovereign") n.courtOffice = null;
            }
          }
          if (seatedNpc) {
            seatedNpc.nobilityRank = 7;
            seatedNpc.leader = true;
            seatedNpc.role = "court";
            seatedNpc.title = "Imperial Sovereign";
            seatedNpc.imperialBlood = true;
            if (seatedNpc.geno) seatedNpc.geno.imperialBlood = true;
            seatedNpc.home = throne.seat;
            seatedNpc.mandate = 70;
            finalName = seatedNpc.name;
            finalId = seatedNpc.nid;
          } else {
            const nextNid = Math.max(world._nid || 0, ...liveNpcs.map(x => (x?.nid ?? -1) + 1));
            const newSov = {
              nid: nextNid,
              name: challengerName,
              surname: challengerName.split(/\s+/)[0],
              sex: "male",
              age: 48,
              maxAge: 420,
              alive: true,
              realm: 8,
              role: "court",
              leader: true,
              nobilityRank: 7,
              title: "Imperial Sovereign",
              imperialBlood: true,
              home: throne.seat,
              mandate: 70,
              geno: { rootKey: "heavenly", imperialBlood: true },
            };
            world._nid = newSov.nid + 1;
            liveNpcs.push(newSov);
            finalName = newSov.name;
            finalId = newSov.nid;
          }
        }
        pol.throneChallenges.push({ year, challenger: finalName, faction: challengerFaction.key, succeeded: true });
        const newSurname = finalName.split(/\s+/)[0] || challengerFaction.surname || oldSurname;
        if (atlas.dynasty && Array.isArray(atlas.dynasty.reigns)) {
          for (const r of atlas.dynasty.reigns) {
            if (!r.surname && !String(r.name || "").includes(" ") && oldSurname) r.surname = oldSurname;
            if (Object.hasOwn(r, "sitting")) delete r.sitting;
          }
          const prev = atlas.dynasty.reigns.at(-1);
          if (prev && prev.endYear == null) { prev.endYear = year; prev.fate = "deposed in a throne challenge"; }
          const era = rng.choice(P.REIGN_ERA_PREFIXES) + rng.choice(P.REIGN_ERA_SUFFIXES);
          atlas.dynasty.reigns.push({
            name: finalName,
            surname: newSurname,
            fullName: finalName,
            eraName: era,
            startYear: year,
            endYear: null,
            fate: "reigning",
            usurper: true,
            fromFaction: challengerFaction.key,
          });
        }
        if (newSurname) world.imperialSurname = newSurname;
        throne.strength = clamp(Math.round((throne.strength + challengerFaction.strength) / 2), 45, 95);
        // Synchronize live empire court state atomically (record usurpation, never abdication)
        if (empire) {
          empire.stability = clamp(stability + 15, 25, 80);
          empire.pastSovereigns ??= [];
          if (empire.sitting && empire.sitting.id !== finalId) {
            const { name, surname, title } = empire.sitting;
            empire.pastSovereigns.push({ name, surname, title, years: empire.reignYears || 0, fate: "usurpation", endAge: c?.age || 0 });
            if (empire.household) empire.household.consort = null;
            delete empire.heirDesignation;
          }
          empire.reignYears = 0;
          empire.sovereignCount = (empire.sovereignCount || 0) + 1;
          empire.sitting = { id: finalId, name: finalName, surname: newSurname, title: "Imperial Sovereign" };
          empire.offices ||= {};
          empire.offices.sovereign = finalId;
          if (empire.chronicle && atlas.dynasty?.reigns?.length) {
            empire.chronicle.reigns = atlas.dynasty.reigns.length;
            empire.chronicle.era = atlas.dynasty.reigns.at(-1).eraName || null;
            empire.chronicle.lastChronicledSovereign = finalName;
          }
        }
        pushNote("throne_usurped", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.throne_usurped, { challenger: finalName }), challengerFaction.key, throne.seat, "throne");
      } else {
        pol.throneChallenges.push({ year, challenger: challengerName, faction: challengerFaction.key, succeeded: false });
        if (empire) empire.stability = clamp(stability - 6, 0, 100);
        challengerFaction.strength = clamp(challengerFaction.strength - 8, 12, 100);
        pol.diplomacy[pairKey(challengerFaction.key, "throne")] = "rival";
        pushNote("throne_challenge", P.formatProse(P.LIVING_CHRONICLE_TEMPLATES.throne_challenge, { challenger: challengerName, faction: challengerFaction.name }), challengerFaction.key, throne.seat, "throne");
      }
    }
  }

  return notes;
}

/* =========================== UNIFIED YEARLY TICK =========================== */

export function tickLivingWorld(c, rng, opts = {}) {
  if (!c?.world?.locations?.length) return [];
  const lw = ensureLivingWorldState(c.world, rng);
  const stream = rng && typeof rng.random === "function" ? rng : makeRng(hashStr("lw-tick|" + (c.world.year || 0)));
  const dNotes = tickDemographics(c, stream, opts);
  const eNotes = tickEconomy(c, stream, opts);
  const pNotes = tickPolitics(c, stream, opts);
  lw.lastTickYear = c.world.year || 0;
  return [...dNotes, ...eNotes, ...pNotes];
}

/* =========================== UI / CODEX HELPERS =========================== */

export function livingWorldSummary(world) {
  const lw = world?.livingWorld;
  if (!lw) return [];
  return [
    ["Realm population", `${lw.demographics.totalMortal.toLocaleString("en-US")} mortals · ${lw.demographics.totalCultivator.toLocaleString("en-US")} cultivators`],
    ["Yearly vital flow", `+${lw.demographics.yearlyBirths} births · ${lw.demographics.yearlyMarriages} marriages · ${lw.demographics.yearlyMigrations} migrants`],
    ["Economy", `Price index ${lw.economy.avgPriceIndex}× · Disparity ${lw.economy.avgWealthDisparity}/100 · ${lw.economy.caravans.length} caravans`],
    ["Political shifts", `${lw.politics.borderShifts.length} border shifts · ${lw.politics.rebellions.length} rebellions · ${lw.politics.throneChallenges.length} throne challenges`],
  ];
}

export function locationLivingRows(loc) {
  if (!loc) return [];
  const rows = [];
  if (loc.demographics) {
    const d = loc.demographics;
    rows.push(["Demographics", `${d.mortal} mortals · ${d.cultivator} cultivators · ${d.status} (births +${d.births}, migration ${d.netMigration >= 0 ? "+" : ""}${d.netMigration})`]);
  }
  if (loc.mine) {
    rows.push(["Mine", `${loc.mine.label} · reserves ${loc.mine.reserves} (${loc.mine.output}/yr)`]);
  }
  if (loc.economy) {
    const e = loc.economy;
    rows.push(["Local economy", `Price ${e.priceIndex}× · Tax ${e.taxRevenue}/yr · War damage ${e.warDamage}% · Disparity ${e.wealthDisparity}/100`]);
  }
  return rows;
}
