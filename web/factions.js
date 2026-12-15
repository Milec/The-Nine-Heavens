/* The Nine Heavens — Phase 3: Factions.
 *
 * Gives the Dragon Throne a genealogy and an apparatus of rule, gives noble
 * houses blood, treasures and grudges, distinguishes the sects by their
 * lineages and fortunes, preserves fallen and dispossessed houses, and seats
 * guilds, assassins, cults, beast kingdoms, recluses, rebels and alliances on
 * the map.
 *
 * Everything draws from its own stream seeded by the atlas, never from the
 * caller's RNG, so Phase 1/2 sites, residents and history keep their values and
 * a legacy atlas backfills to the same result each time it is loaded. The only
 * changes to existing tiles are `seatOf` on the newly seated factions' tiles,
 * the dry ground and roads those seats need, and nothing else. */
import * as D from "./data.js";
import * as P from "./world-prose.js";
import { settleDryGround } from "./continent.js";

export const FACTIONS_VERSION = 1;
export const GUILD_KINDS = ["Merchant guild", "Alchemy guild", "Refining guild"];
export const MINOR_KINDS = ["Assassin order", "Demonic cult", "Independent alliance", "Beast kingdom", "Reclusive clan", "Rebel"];
// Factions seated in Phase 3 whose residents are retainers (localFaction), not a descent line.
export const RETAINER_KINDS = new Set([...GUILD_KINDS, ...MINOR_KINDS]);
export const DISPOSSESSED_KIND = "Dispossessed house";
export const isRetainerFaction = f => !!f && RETAINER_KINDS.has(f.kind);
export const isHouse = f => !!f && ["Great house", "Lesser house", DISPOSSESSED_KIND].includes(f.kind);
export const isSect = f => !!f && ["Great sect", "Lesser sect"].includes(f.kind);

const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const hexDist = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const SETTLED = new Set(["city", "town", "village", "hamlet", "academy", "sect", "sanctum", "garrison", "stronghold", "frontier"]);
const shortName = s => String(s).split(" (")[0];

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// The engine's generator (mulberry32), without importing the engine.
function stream(seed) {
  let s = seed >>> 0;
  const random = () => {
    s |= 0; s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randint = (a, b) => a + Math.floor(random() * (b - a + 1));
  return {
    random, randint,
    choice: arr => arr[Math.floor(random() * arr.length)],
    sample(arr, k) { const pool = arr.slice(), out = []; for (let i = 0; i < k && pool.length; i++) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]); return out; },
  };
}
export function factionStream(atlas, key, stage) {
  return stream(hashString([atlas.seed, atlas.size, atlas.years, key, stage].join("|")));
}

/* ------------------------------- lexicons ------------------------------- */
const BANNERS = [
  ["Azure Dragon Banner", "青龙旗"], ["White Tiger Banner", "白虎旗"], ["Vermilion Bird Banner", "朱雀旗"],
  ["Black Tortoise Banner", "玄武旗"], ["Golden Qilin Banner", "金麟旗"], ["Yellow Dragon Banner", "黄龙旗"],
];
const SECT_SPECIALTY = {
  cloudmist: "Cloud-sea breathing and gentle foundation arts",
  fiveelem: "Five-phase circulation and elemental formations",
  spiritbeast: "Beast taming, mount bonds and spirit-beast husbandry",
  azure: "Azure formations and protective array-craft",
  heavensword: "Flying-sword arts and spirit-steel forging",
  bloodcult: "Blood refinement and forbidden vitality arts",
  pillpavilion: "Pill refining, herb gardens and cauldron flames",
  frostpalace: "Frost-path cultivation and yin-spring retreats",
  starforge: "Astral forging and star-chart divination",
  stonebell: "Body tempering and resonant bell formations",
  tidecourt: "Tidal arts, water arrays and river commerce",
  stormspire: "Thunder cultivation and tribulation lore",
};
const LESSER_SPECIALTIES = ["Herb terraces and minor pills", "Talisman copying", "Spirit-rice fields", "Escort contracts", "Minor sword forms", "Healing chants"];
const RECRUITMENT = [
  "Open trials at the mountain gate every ten years",
  "Root-testing of village children by wandering elders",
  "Sponsored entry for the sons and daughters of allied houses",
  "A trial ladder of nine thousand steps climbed in a single night",
  "Invitation only, after an elder has watched a candidate in secret",
  "Recruits drawn from orphans raised in the outer halls",
];
const LESSER_TRADITIONS = ["Open Gates", "Inner Lineage", "Council of Elders", "Hermit Masters", "Family Lineage"];
const MASTER_FATES = ["ascended", "passed into seclusion", "fell in tribulation", "died in battle", "abdicated to a disciple", "vanished into a secret realm"];
const HALL_WORDS = ["Outer Hall", "Lesser Pavilion", "Branch Court", "Southern Lodge", "Teaching Hall", "Herb Hall"];
const CLAIMS = [
  "Holds the ancestral register and swears the seat was taken by a forged charter.",
  "Claims the vein beneath the old seat by right of the founder's blood oath.",
  "Petitions the court every generation for the return of the stolen lands.",
  "Keeps the house heirloom hidden and waits for the usurper's line to falter.",
];
const BRANCH_DIRS = ["Eastern", "Western", "Southern", "Northern", "River", "Mountain"];
const BLOODLINE_BY_ELEMENT = { Metal: "sword_bone", Water: "nine_yin", Ice: "nine_yin", Fire: "vermilion_phoenix", Light: "chaos_gourd", Wood: "azure_dragon", Void: "void_star" };
const PHYSIQUE_BY_ELEMENT = { Metal: "swordheart", Water: "yin", Ice: "yin", Fire: "yang", Light: "dao", Wood: "spirit", Void: "spirit" };
const MINOR_KEY = {
  "Assassin order": "assassin", "Demonic cult": "cult", "Beast kingdom": "beast", "Reclusive clan": "recluse",
  "Rebel": "rebel", "Independent alliance": "alliance",
};
const RETAINER_TITLES = {
  "Merchant guild": ["Guildmaster", "Factor"], "Alchemy guild": ["Grand Alchemist", "Apothecary"],
  "Refining guild": ["Forge Master", "Artificer"], "Assassin order": ["Pavilion Master", "Blade"],
  "Demonic cult": ["Cult Patriarch", "Zealot"], "Independent alliance": ["Compact Speaker", "Warden"],
  "Beast kingdom": ["Beast Sovereign", "Beast General"], "Reclusive clan": ["Clan Elder", "Kin"],
  "Rebel": ["Rebel Marshal", "Insurgent"],
};
export const retainerTitle = (f, head) => {
  const [lead, member] = RETAINER_TITLES[f.kind] || ["Head", "Retainer"];
  return head ? lead + " of " + f.name : f.name + " · " + member;
};

/* ------------------------------ entry point ----------------------------- */
// Idempotent: an atlas already carrying Phase 3 factions is left untouched.
export function enrichFactions(world, { legacy = false } = {}) {
  const a = world?.atlas;
  if (!a || !Array.isArray(world.locations) || !a.factions?.throne) return world;
  if (a.factionsVersion) return world;
  const land = world.locations;
  const R = a.radius;
  const rng = factionStream(a, "factions", "phase3");
  const name = () => rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND);
  const fullName = (surname = null) => (surname || rng.choice(D.SURNAMES)) + " " + name();
  const events = [];
  const record = (year, key, site, text, other = null, extra = {}) => {
    if (legacy) return;
    events.push({ year: clamp(Math.round(year), 1, a.years), key, site, text, other, ...extra });
  };
  const unity = a.unification || Math.floor(a.years * 0.4);
  const factions = () => Object.values(a.factions);
  const kinds = k => factions().filter(f => f.kind === k);
  const relicKeys = new Set(land.filter(l => l.relic).map(l => l.relic.key));
  const usedArtifacts = new Set(relicKeys);
  const capital = land[a.factions.throne.seat];
  const provinces = Array.isArray(a.provinces) ? a.provinces : [];
  const settlement = l => SETTLED.has(l.type) || !!l.seatOf || !!l.sectKey;

  /* ---- New seats on open, unoccupied ground ---- */
  const newSeats = [];
  const takenBranch = new Set(); // sect sub-halls stay out of other factions' seats
  const open = l => l && !l.seatOf && !takenBranch.has(l.id) && !l.sectKey && !l.isIsland && !l.relic && !l.districts && !l.strongholdOf &&
    !l.sectSettlement && !l.garrisonOf && l.id !== capital.id && !l.overseasCiv;
  const seatFor = (score, spacing = 2) => {
    let best = null, top = -Infinity;
    for (const l of land) {
      if (!open(l) || newSeats.some(s => hexDist(s, l) < spacing)) continue;
      const s = score(l) + rng.random() * 2;
      if (s > top) { top = s; best = l; }
    }
    return best || land.find(open);
  };
  const seat = (f, l) => {
    f.seat = l.id;
    l.seatOf = f.key;
    a.factions[f.key] = f;
    newSeats.push(l);
    return f;
  };
  const band = l => Math.max(0, D.REGIONS.findIndex(r => r[0] === l.biome));
  const wetNeighbors = l => (l.links || []).filter(i => land[i]?.terrain === "wetlands").length;

  /* ======================= Imperial dynasty ======================= */
  const throne = a.factions.throne;
  const coronations = a.events.filter(e => e.crowned).sort((x, y) => x.year - y.year);
  const fateOf = e => (["ascended beyond the clouds", "abdicated to enter seclusion", "fell during a tribulation"]
    .find(t => e.text.includes(t)) || "passed from the throne");
  const eras = rng.sample(P.REIGN_ERA_PREFIXES.flatMap(p => P.REIGN_ERA_SUFFIXES.map(s => p + s)), coronations.length + 1);
  const reigns = [{ name: throne.founder, eraName: eras[0], startYear: throne.founded, endYear: coronations[0]?.year ?? null,
    fate: coronations[0] ? fateOf(coronations[0]) : null, parentIndex: null, title: "God Emperor", founder: true }];
  coronations.forEach((e, i) => {
    const next = coronations[i + 1];
    reigns.push({ name: e.crowned, eraName: eras[i + 1], startYear: e.year, endYear: next?.year ?? null,
      fate: next ? fateOf(next) : null, parentIndex: i, title: "Sovereign", crowned: e.year });
  });
  const disputes = [];
  const cadetBranches = [];
  const fiefs = provinces.filter(p => p.id && p.seat != null).map(p => p.id);
  const fiefPool = rng.sample(fiefs, fiefs.length);
  coronations.forEach((e, i) => {
    if (rng.random() > 0.45 && !(i === coronations.length - 1 && !disputes.length)) return;
    const rival = name();
    const kin = rng.choice(["elder brother", "younger brother", "uncle", "cousin", "half-sister"]);
    const victor = e.crowned;
    const won = rng.random() < 0.8;
    const outcome = won
      ? "The court confirmed " + victor + "; the " + kin + " " + rival + " was granted a distant fief"
      : rival + " was proclaimed by rebel ministers but yielded to " + victor + " after a winter siege";
    disputes.push({ year: e.year, claimants: [victor, rival], rival, relation: kin, victor, outcome });
    if (cadetBranches.length < 3 && fiefPool.length) {
      const prov = provinces[fiefPool.shift()];
      cadetBranches.push({ key: "cadet" + cadetBranches.length, name: "Princely Line of " + prov.name.replace(/ Province$/, ""),
        founder: rival, founded: e.year, fief: prov.id, provinceName: prov.name, seat: prov.seat, origin: "succession dispute" });
    }
  });
  while (cadetBranches.length < Math.min(2, fiefs.length) && fiefPool.length) {
    const r = reigns[rng.randint(0, reigns.length - 1)];
    const prov = provinces[fiefPool.shift()];
    cadetBranches.push({ key: "cadet" + cadetBranches.length, name: "Princely Line of " + prov.name.replace(/ Province$/, ""),
      founder: name(), founded: clamp((r.startYear || throne.founded) + rng.randint(20, 120), 1, a.years), fief: prov.id,
      provinceName: prov.name, seat: prov.seat, origin: "younger son of " + r.name });
  }
  const greatHouses = kinds("Great house");
  const governors = provinces.filter(p => p.seat != null).map(p => {
    const cadet = cadetBranches.find(b => b.fief === p.id);
    const local = p.id ? greatHouses.slice().sort((x, y) => hexDist(land[x.seat], land[p.seat]) - hexDist(land[y.seat], land[p.seat]))[0] : null;
    const fromHouse = !cadet && local && rng.random() < 0.4;
    return {
      province: p.id, provinceName: p.name, seat: p.seat,
      name: cadet ? "Prince " + name() : fromHouse ? fullName(local.surname) : fullName(),
      title: p.id === 0 ? "Metropolitan Prefect" : "Governor of " + p.name,
      house: cadet ? cadet.key : fromHouse ? local.key : null,
      appointed: clamp(a.years - rng.randint(5, 60), 1, a.years),
    };
  });
  const garrisons = land.filter(l => l.garrisonOf === "throne");
  const armies = BANNERS.slice(0, clamp(2 + Math.ceil(garrisons.length / 2), 3, BANNERS.length)).map(([bn, cn], i) => {
    const post = i === 0 || !garrisons.length ? capital : garrisons[(i - 1) % garrisons.length];
    return { key: "banner" + i, name: bn, cn, station: post.id, stationName: post.name,
      troops: (i === 0 ? 30000 : 8000) + rng.randint(0, 40) * 250, commander: "General " + fullName(),
      role: i === 0 ? "Palace guard of the capital" : "Border watch" };
  });
  const independents = kinds("Independent").filter(f => !f.fell).sort((x, y) => x.strength - y.strength || (x.key < y.key ? -1 : 1));
  const overseas = kinds("Overseas realm").sort((x, y) => x.strength - y.strength || (x.key < y.key ? -1 : 1));
  const tributaries = [...independents.slice(0, 2), ...overseas.slice(2)].map(f => {
    const since = clamp(unity + rng.randint(20, 400), 1, a.years);
    f.tributaryOf = "throne";
    return { key: f.key, name: f.name, since, tribute: rng.choice(["spirit stones", "sea pearls", "warhorses", "spirit herbs", "rare ores", "hostage scions"]) };
  });
  const protectorates = overseas.slice(0, 2).map(f => {
    const since = clamp(unity + rng.randint(40, 600), 1, a.years);
    f.protectorateOf = "throne";
    return { key: f.key, name: f.name, since, garrison: f.port ?? f.seat };
  });
  const sectArtKeys = new Set(Object.values(D.SECT_ARTS).flat().map(r => r[0]));
  const freeArts = Object.keys(D.TECHNIQUES).filter(k => !sectArtKeys.has(k) && k !== "basic_breathing");
  const imperialMethods = D.CULTIVATION_METHODS.filter(m => !m.sectKey && m.tier >= 3).map(m => m.key);
  const inheritedArts = [
    ...(D.CULTIVATION_METHOD_BY_KEY.imperial_dragon_canon ? ["imperial_dragon_canon"] : []),
    ...rng.sample(imperialMethods.filter(k => k !== "imperial_dragon_canon"), 1),
  ].map(key => ({ key, type: "method", name: D.CULTIVATION_METHOD_BY_KEY[key].name }))
    .concat(rng.sample(freeArts, 3).map(key => ({ key, type: "technique", name: D.TECHNIQUES[key][0] })));
  a.dynasty = { reigns, disputes, cadetBranches, governors, armies, tributaries, protectorates, inheritedArts };
  Object.assign(throne, {
    reigns: reigns.length, inheritedArts: inheritedArts.map(x => x.key),
    cadetBranches: cadetBranches.map(b => b.key), tributaries: tributaries.map(t => t.key),
    protectorates: protectorates.map(p => p.key), banners: armies.map(b => b.key),
  });
  for (const d of disputes) record(d.year, "throne", capital.id, "A succession dispute shook the court: " + d.outcome + ".");

  /* ======================= Noble houses ======================= */
  // Dispossessed houses: driven from their seats after the unification, seated now in exile.
  const takenSurnames = new Set(factions().map(f => f.surname).filter(Boolean));
  const dispCount = a.size === "small" ? 1 : 2;
  const holds = land.filter(l => l.strongholdOf && a.factions[l.strongholdOf] && !a.factions[l.strongholdOf].fell);
  const houseSeats = factions().filter(f => (f.kind === "Great house" || f.kind === "Lesser house") && !f.fell);
  for (let i = 0; i < dispCount; i++) {
    const surname = rng.choice(D.SURNAMES.filter(s => !takenSurnames.has(s)));
    if (!surname) break;
    takenSurnames.add(surname);
    const former = holds.length ? holds.splice(rng.randint(0, holds.length - 1), 1)[0] : land[rng.choice(houseSeats).seat];
    const usurper = a.factions[former.strongholdOf] || a.factions[former.seatOf] || a.factions[former.domain];
    const exile = seatFor(l => (band(l) >= 3 ? 4 : band(l) >= 2 ? 2 : 0) + (["frontier", "village", "hamlet"].includes(l.type) ? 3 : 0) +
      (l.terrain === "wetlands" ? -2 : 0) - hexDist(l, former) * 0.1, 3);
    const founded = rng.randint(1, Math.max(2, Math.floor(unity * 0.8)));
    const year = clamp(rng.randint(unity + 30, Math.max(unity + 31, a.years - 40)), founded + 1, a.years);
    const heirloom = pickArtifact(rng, ["Earth", "Heaven"], usedArtifacts);
    const f = seat({
      key: "exile" + i, kind: DISPOSSESSED_KIND, name: "House " + surname, surname,
      founder: surname + " " + name(), founded, strength: rng.randint(14, 28),
      dispossessed: true, dispossessedYear: year, formerSeat: former.id, formerSeatName: former.name,
      usurper: usurper?.key || null, exileSite: exile.id, heirloom, claim: rng.choice(CLAIMS),
    }, exile);
    record(f.founded, f.key, former.id, f.founder + " founded " + f.name + " at " + former.name + ".");
    record(year, f.key, former.id, (usurper ? usurper.name : "Rival lords") + " drove " + f.name + " from " + former.name +
      "; the survivors fled to " + exile.name + " with the " + D.ARTIFACT_BY_KEY[heirloom][1] + ".", usurper?.key || null);
  }

  const houses = factions().filter(isHouse).sort((x, y) => (x.key < y.key ? -1 : 1));
  const methodsFor = element => {
    const own = D.CULTIVATION_METHODS.filter(m => !m.sectKey && m.key !== "imperial_dragon_canon" && m.tier <= 4 &&
      (m.affinities.includes(element) || m.affinities.includes("Any") || m.affinities.includes("Balanced")));
    return own.length ? own : D.CULTIVATION_METHODS.filter(m => !m.sectKey && m.tier <= 2);
  };
  for (const f of houses) {
    const great = f.kind === "Great house";
    const rival = D.RIVAL_CLAN_BY_KEY?.[f.key] || D.RIVAL_CLANS.find(h => h.key === f.key);
    const element = rival?.element || rng.choice(["Metal", "Wood", "Water", "Fire", "Earth"]);
    const home = land[f.seat];
    f.element = element;
    f.bloodline = great ? (BLOODLINE_BY_ELEMENT[element] || null) : rng.random() < 0.3 ? rng.choice(D.BLOODLINES).key : null;
    if (f.bloodline && !D.BLOODLINES.some(b => b.key === f.bloodline)) f.bloodline = null;
    f.physique = great ? (PHYSIQUE_BY_ELEMENT[element] || "spirit") : rng.random() < 0.35 ? rng.choice(["sturdy", "spirit", "yang", "yin", "gale"]) : null;
    if (f.physique && !D.PHYSIQUES.some(p => p[0] === f.physique)) f.physique = null;
    f.manuals = rng.sample(methodsFor(element).map(m => m.key), great ? 2 : 1);
    f.manualTitles = f.manuals.map(() => rng.choice(P.MANUAL_TITLES));
    if (!f.dispossessed) f.heirlooms = Array.from({ length: great ? 2 : 1 }, () => pickArtifact(rng, great ? ["Earth", "Heaven"] : ["Spirit", "Earth"], usedArtifacts)).filter(Boolean);
    else f.heirlooms = [f.heirloom];
    f.specialty = rng.choice(P.HOUSE_SPECIALTIES);
    f.ambition = f.dispossessed ? "Reclaim the ancestral seat at " + f.formerSeatName : rng.choice(P.HOUSE_AMBITIONS);
    f.lands = land.filter(l => l.domain === f.key || l.strongholdOf === f.key || l.id === f.seat).map(l => l.id).sort((x, y) => x - y);
    f.collateralBranches = Array.from({ length: great ? rng.randint(1, 3) : rng.randint(0, 1) }, (_, i) => {
      const near = (home.links || []).map(id => land[id]).filter(l => l && !l.isIsland);
      const site = near.length ? rng.choice(near) : home;
      return { name: BRANCH_DIRS[(i + rng.randint(0, 5)) % BRANCH_DIRS.length] + " Branch of " + f.name,
        founder: f.surname + " " + name(), founded: clamp(f.founded + rng.randint(60, 600), f.founded + 1, a.years), site: site.id,
        status: rng.choice(["loyal", "loyal", "estranged", "rising"]) };
    }).filter((b, i, all) => all.findIndex(o => o.name === b.name) === i);
    f.vassals = great
      ? factions().filter(g => g.patron === f.key).map(g => ({ key: g.key, name: g.name, site: g.seat }))
      : Array.from({ length: rng.randint(0, 2) }, () => {
        const site = rng.choice(f.lands.length ? f.lands : [f.seat]);
        return { key: null, name: "Retainer clan " + rng.choice(D.SURNAMES), site };
      });
    f.secludedAncestors = Array.from({ length: great ? rng.randint(1, 2) : f.dispossessed ? 0 : rng.randint(0, 1) }, () => ({
      name: f.surname + " " + name(), realm: great ? rng.randint(7, 9) : rng.randint(5, 7),
      secludedSince: clamp(a.years - rng.randint(30, 400), 1, a.years), site: f.seat,
    }));
    f.marriageTies = [];
    f.feuds = [];
  }
  // Symmetric ties and feuds. Recorded vein seizures between houses become feuds.
  const pairKey = (x, y) => x < y ? x + "|" + y : y + "|" + x;
  const feuded = new Set(), tied = new Set();
  // A sworn vassal never starts in a feud with its own patron house.
  const sworn = (x, y) => x.patron === y.key || y.patron === x.key;
  const addFeud = (x, y, since, cause) => {
    const k = pairKey(x.key, y.key);
    if (x === y || feuded.has(k) || tied.has(k) || sworn(x, y)) return;
    feuded.add(k);
    x.feuds.push({ house: y.key, since, cause });
    y.feuds.push({ house: x.key, since, cause });
  };
  const addTie = (x, y, since) => {
    const k = pairKey(x.key, y.key);
    if (x === y || feuded.has(k) || tied.has(k)) return;
    tied.add(k);
    x.marriageTies.push({ house: y.key, since });
    y.marriageTies.push({ house: x.key, since });
  };
  for (const e of a.events) {
    const x = a.factions[e.key], y = a.factions[e.other];
    if (isHouse(x) && isHouse(y) && e.text.includes("seized the vein")) addFeud(x, y, e.year, P.FEUD_CAUSES[0]);
  }
  for (const f of houses) if (f.dispossessed && a.factions[f.usurper] && isHouse(a.factions[f.usurper]))
    addFeud(f, a.factions[f.usurper], f.dispossessedYear, "the seizure of the ancestral seat at " + f.formerSeatName);
  for (let i = 0; i < houses.length; i++) for (let j = i + 1; j < houses.length; j++) {
    const x = houses[i], y = houses[j], roll = rng.random();
    const since = clamp(Math.max(x.founded, y.founded) + rng.randint(20, 800), 1, a.years);
    if (roll < 0.1) addFeud(x, y, since, rng.choice(P.FEUD_CAUSES.slice(1)));
    else if (roll < 0.24 && !x.dispossessed && !y.dispossessed) addTie(x, y, since);
  }
  // Every great house keeps at least one marriage ally and one rival.
  for (const f of houses.filter(h => h.kind === "Great house")) {
    const others = houses.filter(h => h !== f && !h.dispossessed);
    if (!f.marriageTies.length) for (const o of rng.sample(others, others.length)) { addTie(f, o, clamp(unity + rng.randint(10, 300), 1, a.years)); if (f.marriageTies.length) break; }
    if (!f.feuds.length) for (const o of rng.sample(others, others.length)) { addFeud(f, o, clamp(unity + rng.randint(10, 300), 1, a.years), rng.choice(P.FEUD_CAUSES)); if (f.feuds.length) break; }
  }

  /* ======================= Fallen orders ======================= */
  for (const f of kinds("Ancient order")) {
    const ruin = land.find(l => l.relic?.owner === f.key);
    f.heirloom = ruin?.relic.key || null;
    f.ruinSite = ruin?.id ?? f.seat;
    f.claim = "Scattered keepers still whisper the order's name at the ruin of " + (ruin?.name || land[f.seat].name) + ".";
  }
  a.fallenHouses = factions().filter(f => f.fell || f.dispossessed).map(f => ({
    key: f.key, name: f.name, kind: f.kind, fell: f.fell ?? null, dispossessedYear: f.dispossessedYear ?? null,
    site: f.dispossessed ? f.exileSite : (f.ruinSite ?? f.seat), formerSeat: f.formerSeat ?? f.seat,
    heirloom: f.heirloom ?? null, claim: f.claim,
  }));

  /* ======================= Sects ======================= */
  const sects = factions().filter(isSect).sort((x, y) => (x.key < y.key ? -1 : 1));
  const lesserSects = sects.filter(f => f.kind === "Lesser sect");
  for (const f of sects) {
    const great = f.kind === "Great sect";
    const row = D.SECT_BY_KEY[f.key];
    const tier = row?.[4] || 1;
    const home = land[f.seat];
    f.tradition ??= rng.choice(LESSER_TRADITIONS);
    f.founders = [{ name: f.founder, role: "Founding Patriarch", year: f.founded }];
    if (great) f.founders.push({ name: fullName(), role: rng.choice(["Co-founder", "First Grand Elder", "Sworn sister of the founder"]), year: f.founded });
    const span = a.years - f.founded;
    const step = Math.max(great ? 160 : 70, Math.ceil(span / 18));
    f.leadershipHistory = [];
    for (let y = f.founded, i = 0; y < a.years; i++) {
      const to = Math.min(a.years, y + rng.randint(Math.floor(step * 0.6), Math.ceil(step * 1.4)));
      f.leadershipHistory.push({ name: i ? fullName() : f.founder, title: great ? "Sect Master" : "Hall Master",
        from: y, to: to >= a.years ? null : to, fate: to >= a.years ? null : rng.choice(MASTER_FATES) });
      y = to;
    }
    if (great && D.SECT_METHODS[f.key]) {
      const m = D.SECT_METHODS[f.key];
      const arts = (D.SECT_ARTS[f.key] || []).map(r => r[0]);
      const methods = [m.starter, ...m.scriptures.map(s => s[0])].filter(k => D.CULTIVATION_METHOD_BY_KEY[k]);
      f.teachingLineages = [
        { name: "Outer Canon", method: methods[0], arts: arts.slice(0, 2), founder: f.founder },
        { name: "Inner Canon", method: methods.at(-1), arts: arts.slice(2), founder: f.leadershipHistory[Math.min(1, f.leadershipHistory.length - 1)].name },
      ];
    } else {
      const pool = D.CULTIVATION_METHODS.filter(x => !x.sectKey && x.tier <= 3 && x.key !== "imperial_dragon_canon");
      f.teachingLineages = [{ name: "Founding Canon", method: rng.choice(pool).key, arts: rng.sample(freeArts, 1), founder: f.founder }];
    }
    f.recruitment = great && tier >= 3 ? rng.choice(RECRUITMENT.slice(2)) : rng.choice(RECRUITMENT);
    const core = great ? 6 + tier * 4 + Math.round(f.strength / 10) : 2 + Math.round(f.strength / 15);
    f.disciples = { core, inner: core * (great ? 9 : 5) + rng.randint(0, 20), outer: core * (great ? 45 : 18) + rng.randint(0, 200) };
    f.hiddenElders = Array.from({ length: great ? rng.randint(1, 3) : rng.randint(0, 1) }, () => ({
      name: fullName(), realm: great ? clamp(5 + tier + rng.randint(0, 2), 5, 9) : rng.randint(4, 6),
      secludedSince: clamp(a.years - rng.randint(20, 600), f.founded, a.years) }));
    const veins = land.filter(l => (l.controlSect === f.key || l.id === f.seat) && (l.vein || 0) >= 3);
    f.resources = {
      spiritVeins: veins.length, veinSites: veins.map(l => l.id),
      treasury: Math.round((f.strength * (great ? 1200 : 300) + veins.length * 2500 + (home.prosperity || 0) * 40) / 10) * 10,
      specialty: SECT_SPECIALTY[f.key] || rng.choice(LESSER_SPECIALTIES),
    };
    const branchSites = land.filter(l => !l.isIsland && l.id !== f.seat && !l.seatOf &&
      ["city", "town", "village", "hamlet", "academy"].includes(l.type) && !l.districts)
      .sort((x, y) => (Number(y.controlSect === f.key) - Number(x.controlSect === f.key)) || hexDist(home, x) - hexDist(home, y) || x.id - y.id);
    f.branches = branchSites.slice(0, great ? clamp(1 + Math.floor(tier / 2), 1, 3) : rng.randint(0, 1)).map(l => {
      takenBranch.add(l.id);
      return { name: shortName(f.name) + " " + rng.choice(HALL_WORDS), site: l.id, siteName: l.name,
        founded: clamp(f.founded + rng.randint(50, 900), f.founded + 1, a.years) };
    });
    f.schisms = [];
  }
  for (const f of sects.filter(s => s.kind === "Great sect")) {
    if (rng.random() > 0.42) continue;
    const offshoot = lesserSects.find(s => s.patron === f.key && s.founded > f.founded + 20 && !s.splinterOf);
    const year = offshoot ? offshoot.founded : clamp(f.founded + rng.randint(100, Math.max(101, a.years - f.founded - 20)), f.founded + 1, a.years);
    const cause = rng.choice(P.SECT_SCHISM_CAUSES);
    const splinter = offshoot
      ? { key: offshoot.key, name: offshoot.name, fate: "endures as a lesser sect" }
      : { key: null, name: rng.choice(D.GIVEN_FIRST) + " " + rng.choice(["Remnant Hall", "Breakaway Pavilion", "Exiled Lineage"]),
        fate: rng.choice(["absorbed back into the mother sect", "dispersed into rogue cultivators", "fled overseas"]) };
    if (offshoot) offshoot.splinterOf = f.key;
    f.schisms.push({ year, cause, splinter });
    record(year, f.key, f.seat, "A schism split " + f.name + " over " + cause + "; " + splinter.name + " " + splinter.fate + ".", splinter.key);
  }

  /* ======================= Guilds & additional factions ======================= */
  for (const [i, t] of P.GUILD_TEMPLATES.entries()) {
    const kindScore = {
      "Merchant guild": l => ({ city: 8, town: 8, village: 3 }[l.type] || 0) + (l.tradeRoutes?.length || 0) * 1.5 + (l.river ? 2 : 0) + (l.prosperity || 0) / 20,
      "Alchemy guild": l => ({ city: 5, town: 5, village: 3, academy: 6 }[l.type] || 0) + (l.trait === "pill_hub" ? 6 : 0) + (["Wood", "Fire"].includes(l.veinElement) ? 2 : 0),
      "Refining guild": l => ({ city: 5, town: 5, village: 3, stronghold: 0 }[l.type] || 0) + (l.trait === "sword_forge" ? 6 : 0) + (["Metal", "Fire"].includes(l.veinElement) ? 3 : 0) + (l.terrain === "peaks" ? 1 : 0),
    }[t.kind];
    const site = seatFor(l => kindScore(l) - band(l) - (l.terrain === "wetlands" ? 3 : 0), 3);
    const f = seat({
      key: "guild" + i, kind: t.kind, name: t.prefix + " " + t.suffix, cn: t.cn, specialty: t.specialty,
      founder: fullName(), founded: clamp(unity + rng.randint(-200, 600), 1, a.years - 10), strength: rng.randint(30, 55),
      ethos: "A " + t.kind.toLowerCase() + " whose seals are honored in every market of the realm.",
    }, site);
    const halls = land.filter(l => !l.isIsland && l.id !== site.id && ["city", "town"].includes(l.type))
      .sort((x, y) => (y.tradeRoutes?.length || 0) - (x.tradeRoutes?.length || 0) || hexDist(site, x) - hexDist(site, y) || x.id - y.id);
    f.halls = halls.slice(0, 2).map(l => l.id);
    record(f.founded, f.key, site.id, f.founder + " chartered the " + f.name + " at " + site.name + ".");
  }
  const counters = {};
  for (const t of P.MINOR_FACTION_TEMPLATES) {
    const prefix = MINOR_KEY[t.kind] || "minor";
    const n = counters[prefix] = (counters[prefix] ?? -1) + 1;
    const marsh = t.name.includes("Mire") || t.name.includes("Dragon Dominion");
    const kindScore = {
      "Assassin order": l => ({ town: 4, village: 4, hamlet: 3, city: 3, wild: 1 }[l.type] || 0) + (l.unrest || 0) / 20 + (band(l) >= 1 && band(l) <= 3 ? 2 : 0),
      "Demonic cult": l => (band(l) >= 3 ? 4 : 0) + (l.type === "ruin" ? 5 : 0) + (l.terrain === "badlands" ? 2 : 0) + (l.forbiddenZone ? 2 : 0) + (l.unrest || 0) / 20,
      "Beast kingdom": l => (l.type === "wild" ? 6 : 0) + (l.trait === "beast_nest" ? 4 : 0) + (band(l) >= 2 ? 2 : 0) +
        (marsh ? wetNeighbors(l) * 1.5 + (l.terrain === "wetlands" ? 2 : 0) : (["forest", "peaks"].includes(l.terrain) ? 2 : 0)),
      "Reclusive clan": l => (l.valleyId ? 6 : 0) + (l.terrain === "forest" ? 2 : 0) + (["wild", "hamlet", "village"].includes(l.type) ? 2 : 0) - (l.roadLinks?.length || 0) * 0.5,
      "Rebel": l => ({ frontier: 4, hamlet: 4, village: 3 }[l.type] || 0) + (l.unrest || 0) / 10 + (band(l) >= 3 ? 3 : 0) + (l.independent ? -4 : 2),
      "Independent alliance": l => (l.independent ? 6 : 0) + ({ town: 4, frontier: 4, village: 3 }[l.type] || 0) + (l.ring >= R - 1 ? 2 : 0),
    }[t.kind] || (() => 0);
    const site = seatFor(l => kindScore(l) - (l.terrain === "wetlands" && !marsh ? 3 : 0), 3);
    const f = seat({
      key: prefix + n, kind: t.kind, name: t.name, cn: t.cn, ethos: t.ethos,
      founder: t.kind === "Beast kingdom" ? "Sovereign " + rng.choice(["Yaksha", "Black Scale", "Ninefold Fang", "Cloud Roc"]) : fullName(),
      founded: clamp(t.kind === "Rebel" ? a.years - rng.randint(10, 80) : rng.randint(1, a.years - 50), 1, a.years),
      strength: t.kind === "Beast kingdom" ? rng.randint(40, 62) : rng.randint(20, 45),
    }, site);
    if (t.kind === "Beast kingdom") f.territory = [site.id, ...(site.links || []).filter(id => land[id] && !land[id].isIsland && land[id].type === "wild")].sort((x, y) => x - y);
    if (t.kind === "Demonic cult") f.hidden = true;
    if (t.kind === "Reclusive clan") { f.sealedValley = site.valleyId || null; f.specialty = "Old-blood arts kept from every imperial register"; }
    if (t.kind === "Rebel") {
      const gov = governors.find(g => g.province === site.provinceId);
      f.target = "throne";
      f.grievance = gov ? "the levies of " + gov.name + ", " + gov.title : "the provincial tax collectors";
    }
    if (t.kind === "Independent alliance") {
      f.members = independents.map(x => x.key);
      f.towns = land.filter(l => l.independent && !l.isIsland && ["town", "village", "frontier"].includes(l.type)).map(l => l.id).slice(0, 4);
    }
    if (t.kind === "Assassin order") f.clients = rng.sample(houses.filter(h => h.feuds.length).map(h => h.key), 2);
    record(f.founded, f.key, site.id, t.kind === "Beast kingdom"
      ? f.founder + " proclaimed the " + f.name + " over " + site.name + "."
      : f.founder + " raised the " + f.name + " at " + site.name + ".");
  }

  /* ---- Seats need dry ground and a road out of the capital ---- */
  settleDryGround(world);
  for (const l of newSeats) connectRoad(world, l);

  if (events.length) {
    a.events.push(...events);
    a.events.sort((x, y) => x.year - y.year);
  }
  a.factionsVersion = FACTIONS_VERSION;
  a.factionsLegacy = !!legacy;
  return world;
}

function pickArtifact(rng, grades, used) {
  const pool = D.ARTIFACTS.filter(x => grades.includes(x[3]) && !used.has(x[0]));
  const art = rng.choice(pool.length ? pool : D.ARTIFACTS.filter(x => grades.includes(x[3])));
  if (!art) return null;
  used.add(art[0]);
  return art[0];
}

// Join a newly seated tile to the published road network along dry, hex-adjacent ground.
function connectRoad(world, site) {
  const land = world.locations, routes = world.atlas.routes;
  if (!routes || site.isIsland) return;
  const capital = world.atlas.factions.throne.seat;
  const reach = new Set([capital]);
  for (const id of reach) for (const n of land[id].roadLinks || []) if (!land[n].isIsland) reach.add(n);
  if (reach.has(site.id)) return;
  const prev = new Map([[site.id, null]]), queue = [site.id];
  let hit = null;
  for (let i = 0; i < queue.length && hit == null; i++) {
    const cur = land[queue[i]];
    for (const n of cur.links || []) {
      const t = land[n];
      if (prev.has(n) || !t || t.isIsland || t.terrain === "wetlands" || hexDist(cur, t) !== 1) continue;
      prev.set(n, cur.id);
      if (reach.has(n)) { hit = n; break; }
      queue.push(n);
    }
  }
  if (hit == null) return;
  const add = (x, y) => {
    (land[x].roadLinks ||= []).includes(y) || land[x].roadLinks.push(y);
    (land[y].roadLinks ||= []).includes(x) || land[y].roadLinks.push(x);
    const edge = x < y ? [x, y] : [y, x];
    if (!routes.roads.some(([p, q]) => p === edge[0] && q === edge[1])) routes.roads.push(edge);
  };
  for (let id = hit; prev.get(id) != null; id = prev.get(id)) add(id, prev.get(id));
  routes.roads.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  for (const l of land) l.roadLinks?.sort((x, y) => x - y);
}

/* ---------------------------- read helpers ----------------------------- */
// Compact dossier lines for any faction (used by the atlas history and tests).
export function factionDossier(world, f) {
  const a = world?.atlas, land = world?.locations || [];
  if (!a || !f) return [];
  const loc = id => land[id]?.name || "?";
  const fac = k => a.factions[k]?.name || k;
  const rows = [];
  const art = k => D.ARTIFACT_BY_KEY[k]?.[1] || k;
  const method = k => D.CULTIVATION_METHOD_BY_KEY[k]?.name || D.TECHNIQUES[k]?.[0] || k;
  if (f.key === "throne" && a.dynasty) {
    const d = a.dynasty;
    const baseSur = a.foundingSurname || world.imperialSurname || "";
    const reignName = r => r.fullName || (String(r.name || "").includes(" ") ? r.name : ((r.surname || baseSur) + " " + r.name).trim());
    rows.push(["Reigns", d.reigns.map(r => reignName(r) + " (" + r.eraName + ", " + r.startYear + "–" + (r.endYear ?? "present") + ")").join(" · ")]);
    if (d.disputes.length) rows.push(["Succession disputes", d.disputes.map(x => "Year " + x.year + ": " + x.claimants.join(" vs ") + " — " + x.outcome).join(" · ")]);
    if (d.cadetBranches.length) rows.push(["Cadet branches", d.cadetBranches.map(b => b.name + " (" + loc(b.seat) + ")").join(" · ")]);
    rows.push(["Governors", d.governors.map(g => g.title + ": " + g.name).join(" · ")]);
    rows.push(["Imperial Banners", d.armies.map(b => b.name + " at " + loc(b.station) + " (" + b.troops + ")").join(" · ")]);
    if (d.tributaries.length) rows.push(["Tributaries", d.tributaries.map(t => t.name + " (" + t.tribute + ")").join(" · ")]);
    if (d.protectorates.length) rows.push(["Protectorates", d.protectorates.map(p => p.name).join(" · ")]);
    rows.push(["Inherited arts", d.inheritedArts.map(x => x.name).join(" · ")]);
    return rows;
  }
  if (isHouse(f)) {
    if (f.dispossessed) rows.push(["Dispossessed", "Year " + f.dispossessedYear + " from " + f.formerSeatName + (f.usurper ? " by " + fac(f.usurper) : "")], ["Claim", f.claim]);
    rows.push(["Bloodline", f.bloodline ? D.BLOODLINES.find(b => b.key === f.bloodline)?.name : "None"],
      ["Physique", f.physique ? shortName(D.PHYSIQUES.find(p => p[0] === f.physique)?.[1] || f.physique) : "Common"],
      ["Specialty", f.specialty], ["Ambition", f.ambition]);
    if (f.manuals?.length) rows.push(["Manuals", f.manuals.map(method).join(" · ")]);
    if (f.heirlooms?.length) rows.push(["Heirlooms", f.heirlooms.map(art).join(" · ")]);
    if (f.marriageTies?.length) rows.push(["Marriage ties", f.marriageTies.map(t => fac(t.house)).join(" · ")]);
    if (f.feuds?.length) rows.push(["Feuds", f.feuds.map(t => fac(t.house) + " (" + t.cause + ")").join(" · ")]);
    if (f.collateralBranches?.length) rows.push(["Collateral branches", f.collateralBranches.map(b => b.name).join(" · ")]);
    if (f.vassals?.length) rows.push(["Vassals", f.vassals.map(v => v.name).join(" · ")]);
    if (f.secludedAncestors?.length) rows.push(["Secluded ancestors", f.secludedAncestors.map(s => s.name + " (since Year " + s.secludedSince + ")").join(" · ")]);
    if (f.lands?.length) rows.push(["Lands", f.lands.length + " hexes"]);
    return rows;
  }
  if (isSect(f) && f.resources) {
    rows.push(["Founders", f.founders.map(x => x.name + " (" + x.role + ")").join(" · ")],
      ["Recruitment", f.recruitment],
      ["Disciples", f.disciples.core + " core · " + f.disciples.inner + " inner · " + f.disciples.outer + " outer"],
      ["Resources", f.resources.spiritVeins + " spirit veins · " + f.resources.treasury.toLocaleString() + " stones · " + f.resources.specialty],
      ["Teaching lineages", f.teachingLineages.map(t => t.name + ": " + method(t.method)).join(" · ")],
      ["Leadership", f.leadershipHistory.slice(-4).map(m => m.name + " (" + m.from + "–" + (m.to ?? "present") + ")").join(" · ")]);
    if (f.hiddenElders.length) rows.push(["Hidden elders", f.hiddenElders.length + " in seclusion"]);
    if (f.branches.length) rows.push(["Branches", f.branches.map(b => b.name + " at " + loc(b.site)).join(" · ")]);
    if (f.schisms.length) rows.push(["Schisms", f.schisms.map(s => "Year " + s.year + ": " + s.splinter.name + " — " + s.cause).join(" · ")]);
    return rows;
  }
  if (f.fell) {
    if (f.heirloom) rows.push(["Lost relic", art(f.heirloom)]);
    if (f.claim) rows.push(["Remnant", f.claim]);
    return rows;
  }
  if (f.ethos) rows.push(["Ethos", f.ethos]);
  if (f.specialty) rows.push(["Specialty", f.specialty]);
  if (f.halls?.length) rows.push(["Halls", f.halls.map(loc).join(" · ")]);
  if (f.territory?.length) rows.push(["Territory", f.territory.length + " wild hexes"]);
  if (f.grievance) rows.push(["Grievance", f.grievance]);
  if (f.members?.length) rows.push(["Members", f.members.map(fac).join(" · ")]);
  if (f.clients?.length) rows.push(["Known clients", f.clients.map(fac).join(" · ")]);
  if (f.tributaryOf) rows.push(["Tributary of", fac(f.tributaryOf)]);
  if (f.protectorateOf) rows.push(["Protectorate of", fac(f.protectorateOf)]);
  return rows;
}
