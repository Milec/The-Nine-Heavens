/* The Nine Heavens — Phase 4: Historical simulation.
 *
 * Turns the founding records of Phases 1-3 into recorded lives: sovereigns,
 * house founders and their descendants, sect masters and their disciples,
 * heroes, traitors and rebels. Each life passes through childhood, awakening,
 * cultivation breakthroughs, marriage, parenthood and death or ascension.
 *
 * Wars, coups, rebellions, lost sects, beast tides, disasters, migrations,
 * golden ages, decline and betrayals then reshape the present: contested
 * border tiles change hands, factions gain and lose strength, traditions,
 * feuds and alliances, and settlements carry the scars in their prosperity,
 * unrest and population. Monuments, tombs, ruins, lost treasures, heirlooms
 * and manuals are traced back to the figures who made, owned and lost them.
 *
 * Everything draws from its own stream seeded by the atlas, never from the
 * caller's RNG, so earlier phases keep their values. A legacy atlas
 * ({ legacy: true }) is backfilled with people, trees, monuments, tombs and
 * provenance only: no site moves, no domain or faction changes, no new
 * chronicle entries. `atlas.historyVersion` makes the pass idempotent. */
import * as D from "./data.js";
import * as P from "./world-prose.js";
import { ensureLivingWorldState } from "./living-world.js";

export const HISTORY_VERSION = 1;
export const HISTORY_EVENT_KINDS = ["war", "coup", "rebellion", "sect_founding", "sect_destruction", "beast_tide", "disaster",
  "migration", "golden_age", "decline", "betrayal"];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const hexDist = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
const HOUSE_KINDS = new Set(["Great house", "Lesser house", "Dispossessed house"]);
const SECT_KINDS = new Set(["Great sect", "Lesser sect"]);
// Factions that may hold present-day jurisdiction won in a historical war.
const DOMAIN_KINDS = new Set(["Imperial court", "Great house", "Lesser house", "Great sect", "Lesser sect", "Independent"]);
const SETTLED = new Set(["city", "town", "village", "hamlet", "academy", "sect", "sanctum", "garrison", "stronghold", "frontier"]);
const isHouse = f => !!f && HOUSE_KINDS.has(f.kind);
const isSect = f => !!f && SECT_KINDS.has(f.kind);
// Natural span (years) and typical breakthrough time per realm. Cultivation buys years.
const SPAN = [70, 110, 160, 260, 420, 700, 1000, 1500, 2200, 3000];
const STEP = [0, 8, 14, 30, 60, 110, 190, 320, 500, 800];
const TRADITIONS = ["Open Gates", "Inner Lineage", "Council of Elders", "Hermit Masters", "Family Lineage", "Iron Discipline", "Sworn Brotherhood"];
const LOST_SECT_WORDS = ["Sword Sect", "Cloud Pavilion", "Lotus Hall", "Thunder Gate", "Moon Abbey", "Jade Society", "Ember Court", "Mist Valley Sect"];
const LOST_SECT_PREFIX = ["Falling", "Silent", "Crimson", "Hollow", "Ninefold", "Withered", "Drifting", "Broken", "Ashen", "Pale"];
const MASTER_FATE = {
  "ascended": ["ascended", 0], "passed into seclusion": ["passed in seclusion", 1], "fell in tribulation": ["fell in tribulation", 0],
  "died in battle": ["fell in battle", 0], "abdicated to a disciple": ["died after abdicating", 1], "vanished into a secret realm": ["vanished into a secret realm", 0],
};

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
    weighted(pairs) {
      const total = pairs.reduce((s, p) => s + p[1], 0);
      let roll = random() * total;
      for (const [v, w] of pairs) { roll -= w; if (roll < 0) return v; }
      return pairs.at(-1)[0];
    },
  };
}

/* ------------------------------ entry point ----------------------------- */
export function simulateHistory(world, { legacy = false } = {}) {
  const a = world?.atlas;
  if (!a || !Array.isArray(world.locations) || !a.factions?.throne) return world;
  if (a.historyVersion) return world;
  const land = world.locations, Y = a.years;
  const rng = stream(hashString([a.seed, a.size, a.years, "history", "phase4"].join("|")));
  const mutate = !legacy;
  const F = a.factions;
  const factionList = Object.values(F);
  const unity = a.unification || Math.floor(Y * 0.4);
  const capitalId = F.throne.seat;
  const given = () => rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND);
  const splitName = full => {
    const parts = String(full || "").trim().split(/\s+/);
    return parts.length > 1 && D.SURNAMES.includes(parts[0]) ? [parts[0], parts.slice(1).join(" ")] : [null, parts.join(" ")];
  };

  /* ======================= Recorded lives ======================= */
  const figures = [], byFaction = new Map();
  const registered = new Map(); // figure -> realm named in a Phase 3 register (secluded elders)
  const deed = (fig, text) => { if (fig && (fig.deeds ||= []).length < 4) fig.deeds.push(text); };
  function cultivate(fig, cap, talent) {
    let realm = 0, year = fig.born + rng.randint(6, 14);
    fig.awakened = year;
    let died = fig.born + Math.round(SPAN[0] * (0.75 + rng.random() * 0.3));
    const br = [];
    while (realm < cap) {
      const next = year + Math.max(1, Math.round(STEP[realm + 1] * (1.5 - talent) * (0.7 + rng.random() * 0.6)));
      if (next >= died) break;
      realm++; year = next; br.push([year, realm]);
      died = Math.max(died, fig.born + Math.round(SPAN[realm] * (0.7 + rng.random() * 0.3)));
    }
    fig.realm = realm;
    fig.breakthroughs = br;
    fig.died = died;
  }
  // Raise a recorded life to a known realm (an elder's register, a sovereign's ascension).
  function forceRealm(fig, realm, by = null) {
    if (fig.realm >= realm) return;
    const last = fig.breakthroughs.at(-1)?.[0] ?? fig.awakened;
    const limit = Math.max(last, by ?? Math.min(fig.died ?? Y, Y));
    const n = realm - fig.realm;
    for (let r = fig.realm + 1, i = 1; r <= realm; r++, i++)
      fig.breakthroughs.push([last + Math.round((limit - last) * i / (n + 1)), r]);
    fig.realm = realm;
  }
  // A life cut short keeps only the breakthroughs reached before its end.
  function endLife(fig, year, fate = null) {
    fig.died = Math.round(year);
    if (fate) fig.fate = fate;
    fig.breakthroughs = fig.breakthroughs.filter(b => b[0] <= fig.died);
    fig.realm = fig.breakthroughs.at(-1)?.[1] ?? 0;
    if (fig.awakened > fig.died) fig.awakened = fig.died;
  }
  // A parent must outlive the birth of each child.
  function keepAlive(fig, year) {
    if (fig && fig.died != null && fig.died < year) {
      fig.died = year + rng.randint(1, 40);
      while (fig.realm < 9 && SPAN[fig.realm] < fig.died - fig.born) forceRealm(fig, fig.realm + 1, Math.min(year, fig.died - 1));
    }
  }
  function person({ name, surname = null, sex = null, faction = null, role, born, cap = 3, talent = rng.random(), home = null,
    bloodline = null, parents = null, generation = 0, title = null, species = null }) {
    if (!name) name = surname ? surname + " " + given() : given();
    const fig = {
      id: "hf" + figures.length, name, surname, sex: sex || (rng.random() < 0.5 ? "male" : "female"), faction, role,
      born: Math.round(born), died: null, fate: null, realm: 0, awakened: null, breakthroughs: [],
      parentIds: [], childIds: [], spouseIds: [], married: null, mentorId: null, rivalIds: [],
      home: home ?? (faction && F[faction] ? F[faction].seat : capitalId), bloodline, generation,
    };
    if (title) fig.title = title;
    if (species) fig.species = species;
    cultivate(fig, cap, talent);
    if (parents) {
      const [father, mother] = parents;
      fig.parentIds = parents.filter(Boolean).map(p => p.id);
      for (const p of parents) if (p) { p.childIds.push(fig.id); keepAlive(p, fig.born); }
      fig.generation = (father?.generation ?? mother?.generation ?? -1) + 1;
      fig.bloodline ??= father?.bloodline || mother?.bloodline || null;
    }
    figures.push(fig);
    if (faction) (byFaction.get(faction) || byFaction.set(faction, []).get(faction)).push(fig);
    return fig;
  }
  const fig = id => figures[Number(String(id).slice(2))];
  const wed = (x, y, year) => {
    if (!x || !y || x.spouseIds.includes(y.id)) return;
    x.spouseIds.push(y.id); y.spouseIds.push(x.id);
    x.married ??= year; y.married ??= year;
  };
  const rivals = (x, y) => {
    if (!x || !y || x === y || x.rivalIds.includes(y.id)) return;
    x.rivalIds.push(y.id); y.rivalIds.push(x.id);
  };
  const livesAt = (p, year) => !!p && (p.died == null || p.died >= year);
  const alive = (f, year) => f.born + 16 <= year && (f.died == null || f.died >= year);
  // Notable figure of a faction alive in `year`, else a new one raised for the occasion.
  function actorOf(key, year, role, opts = {}) {
    const pool = (byFaction.get(key) || []).filter(f => alive(f, year) && !f.species);
    if (pool.length && !opts.fresh) return pool.sort((x, y) => y.realm - x.realm || (x.id < y.id ? -1 : 1))[0];
    return spawn(key, year, role, opts);
  }
  const mainLines = new Map(); // faction key -> heads in order, for descent of later figures
  function spawn(key, year, role, { dies = null, cap = rng.randint(3, 7), sex = null, outsider = false } = {}) {
    const f = key && !outsider ? F[key] : null;
    let born = year - rng.randint(24, 140);
    let parents = null;
    const heads = f ? mainLines.get(key) : null;
    if (heads?.length) {
      const fit = heads.filter(h => h.born + 20 <= born && h.spouseIds.length && livesAt(h, born) && livesAt(fig(h.spouseIds[0]), born) &&
        fig(h.spouseIds[0]).born + 18 <= born).at(-1);
      if (fit) parents = [fit, fig(fit.spouseIds[0])];
      else born = Math.max(born, heads[0].born + 20);
    }
    // Children carry their father's surname; the dynasty's own surname is chosen at a birth.
    const imperial = key === "throne" && !outsider;
    const surname = parents ? parents[0].surname : imperial ? null : f?.surname || rng.choice(D.SURNAMES);
    const p = person({
      surname, sex, faction: f ? key : null, role, born,
      cap, home: f?.seat ?? null, bloodline: parents ? null : f?.bloodline || null, parents,
    });
    if (imperial) p.imperial = true;
    if (f && isSect(f)) {
      const master = (byFaction.get(key) || []).filter(m => m.office && m !== p && m.born + 30 <= p.born + 15 && alive(m, p.born + 15)).at(-1);
      if (master) p.mentorId = master.id;
    }
    keepAlive(p, year);
    if (dies != null) endLife(p, Math.max(year, p.born + 16), dies);
    return p;
  }

  /* ---- The dynasty: every chronicled reign is a recorded life ---- */
  const reigns = a.dynasty?.reigns?.length ? a.dynasty.reigns
    : [{ name: F.throne.founder, startYear: F.throne.founded, endYear: null, fate: null, founder: true }];
  const sovereigns = [];
  let prevPair = null;
  for (const [i, r] of reigns.entries()) {
    const parent = prevPair?.[0];
    const born = parent ? clamp(r.startYear - rng.randint(40, 180), Math.max(parent.born, prevPair[1].born) + 20, r.startYear - 16) : r.startYear - rng.randint(30, 90);
    const s = person({ name: r.name, sex: "male", faction: "throne", role: i ? "Sovereign" : "God Emperor", born,
      cap: rng.randint(6, 9), talent: 0.7 + rng.random() * 0.3, parents: prevPair, title: i ? "Sovereign" : "God Emperor" });
    s.imperial = true;
    s.reign = { from: r.startYear, to: r.endYear ?? null, era: r.eraName || null };
    if (r.crowned != null) s.crowned = r.crowned;
    keepAlive(s, r.endYear ?? Y + 1);
    if (r.endYear != null) {
      if (/ascended/.test(r.fate || "")) { endLife(s, r.endYear, "ascended"); forceRealm(s, 9, r.endYear); }
      else if (/tribulation/.test(r.fate || "")) endLife(s, r.endYear, "fell in tribulation");
      else { s.died = Math.max(s.died, r.endYear + rng.randint(5, 200)); s.fate = "died in seclusion"; }
    }
    const consortHouse = factionList.filter(f => f.kind === "Great house" && f.charter === "Founding ally" && f.founded < s.born + 40);
    const ch = consortHouse.length && rng.random() < 0.5 ? rng.choice(consortHouse) : null;
    const consort = person({ surname: ch?.surname || rng.choice(D.SURNAMES), sex: "female", faction: ch ? ch.key : "throne", role: "Imperial Consort",
      born: s.born + rng.randint(-5, 30), cap: rng.randint(3, 7), home: capitalId, bloodline: ch?.bloodline || null });
    wed(s, consort, Math.max(s.born, consort.born) + rng.randint(18, 40));
    sovereigns.push(s);
    prevPair = [s, consort];
  }
  mainLines.set("throne", sovereigns);
  for (const b of a.dynasty?.cadetBranches || []) {
    const idx = Math.max(0, sovereigns.findIndex(s => s.reign.from > b.founded) - 1);
    const parent = sovereigns[Math.max(0, (sovereigns[idx]?.reign.from ?? 0) >= b.founded ? idx - 1 : idx)] || sovereigns[0];
    const born = clamp(b.founded - rng.randint(20, 80), parent.born + 18, b.founded - 10);
    const mother = fig(parent.spouseIds[0]);
    const linked = born >= Math.max(parent.born, mother.born) + 18 && born <= b.founded - 10 && livesAt(parent, born) && livesAt(mother, born);
    const prince = person({ name: b.founder, sex: "male", faction: "throne", role: "Prince of a cadet line", born, cap: rng.randint(4, 7),
      parents: linked ? [parent, fig(parent.spouseIds[0])] : null, title: b.name, home: b.seat ?? capitalId });
    prince.imperial = true;
    keepAlive(prince, b.founded);
    deed(prince, "Founded the " + b.name + " in Year " + b.founded + ".");
  }

  /* ---- Noble houses: founders, heads, heirs, spouses and kin ---- */
  const brides = new Map(); // house key -> unmarried daughters who may wed into allied houses
  const houses = factionList.filter(isHouse).sort((x, y) => (x.key < y.key ? -1 : 1));
  for (const f of houses) {
    const great = f.kind === "Great house";
    const [, founderGiven] = splitName(f.founder);
    const founder = person({ name: f.founder, surname: f.surname || splitName(f.founder)[0], sex: "male", faction: f.key, role: "Founder",
      born: f.founded - rng.randint(20, 60), cap: great ? rng.randint(6, 9) : rng.randint(4, 7), talent: 0.6 + rng.random() * 0.4,
      bloodline: f.bloodline || null, title: "Founder of " + f.name });
    founder.given = founderGiven;
    keepAlive(founder, f.founded + 10);
    const heads = [founder];
    const gens = clamp(Math.round((Y - f.founded) / (great ? 300 : 220)), 2, great ? 8 : 5);
    const gap = Math.max(22, Math.floor((Y - 30 - founder.born) / (gens + 1)));
    let head = founder;
    for (let g = 1; g <= gens; g++) {
      const heirBorn = clamp(head.born + gap + rng.randint(-Math.floor(gap / 6), Math.floor(gap / 6)), head.born + 18, Y - 8);
      if (heirBorn <= head.born + 17) break;
      const tied = (f.marriageTies || []).map(t => brides.get(t.house) || []).flat()
        .find(b => !b.spouseIds.length && Math.abs(b.born - head.born) <= 80 && b.born + 18 <= heirBorn);
      const spouse = tied || person({ surname: rng.choice(D.SURNAMES.filter(s => s !== f.surname)), sex: "female", faction: f.key,
        role: "Spouse", born: Math.min(head.born + rng.randint(-8, 20), heirBorn - 18), cap: rng.randint(2, 6), home: f.seat });
      if (tied) { brides.get(tied.faction).splice(brides.get(tied.faction).indexOf(tied), 1); deed(tied, "Married into " + f.name + "."); }
      wed(head, spouse, clamp(Math.max(head.born, spouse.born) + rng.randint(18, 50), 0, heirBorn - 1));
      const heir = person({ surname: head.surname, sex: "male", faction: f.key, role: "Head of " + f.name, born: heirBorn,
        cap: great ? rng.randint(5, 9) : rng.randint(3, 7), talent: 0.4 + rng.random() * 0.6, parents: [head, spouse] });
      if (rng.random() < (great ? 0.75 : 0.45)) {
        const sex = rng.random() < 0.5 ? "female" : "male";
        const sib = person({ surname: head.surname, sex, faction: f.key, role: sex === "female" ? "Daughter of the house" : "Elder of the house",
          born: clamp(heirBorn + rng.randint(-15, 30), Math.max(head.born, spouse.born) + 18, Y - 5), cap: rng.randint(2, 7), parents: [head, spouse] });
        if (sex === "female") (brides.get(f.key) || brides.set(f.key, []).get(f.key)).push(sib);
      }
      heads.push(heir);
      head = heir;
    }
    mainLines.set(f.key, heads);
    // Registered elders and branch founders descend from the head of their day.
    const descend = (name, born, role, realm = null) => {
      born = Math.max(born, founder.born + 18);
      const parent = heads.filter(h => h.born + 18 <= born && h.spouseIds.length && livesAt(h, born) && fig(h.spouseIds[0]).born + 18 <= born).at(-1);
      const p = person({ name, surname: f.surname, sex: "male", faction: f.key, role, born,
        cap: realm ?? rng.randint(3, 7), parents: parent ? [parent, fig(parent.spouseIds[0])] : null });
      if (realm != null) forceRealm(p, realm);
      return p;
    };
    for (const s of f.secludedAncestors || []) {
      const born = Math.max(founder.born + 18, s.secludedSince - rng.randint(80, 400));
      const elder = descend(s.name, born, "Secluded ancestor", s.realm);
      elder.died = null; elder.fate = "in seclusion"; elder.secludedSince = s.secludedSince;
      registered.set(elder, s.realm);
      forceRealm(elder, s.realm);
    }
    for (const b of f.collateralBranches || []) {
      const p = descend(b.founder, b.founded - rng.randint(20, 90), "Founder of the " + b.name);
      keepAlive(p, b.founded);
      p.home = b.site;
      deed(p, "Founded the " + b.name + " in Year " + b.founded + ".");
    }
    if (f.dispossessed) deed(heads.filter(h => alive(h, f.dispossessedYear)).at(-1) || head,
      "Led " + f.name + " into exile from " + f.formerSeatName + " in Year " + f.dispossessedYear + ".");
  }

  /* ---- Sects: founders, masters, disciples and hidden elders ---- */
  const sects = factionList.filter(isSect).sort((x, y) => (x.key < y.key ? -1 : 1));
  for (const f of sects) {
    const great = f.kind === "Great sect";
    const history = f.leadershipHistory?.length ? f.leadershipHistory : [{ name: f.founder, title: "Sect Master", from: f.founded, to: null, fate: null }];
    let mentor = null, mentorIndex = -1;
    const masters = [];
    for (const [i, m] of history.entries()) {
      // A lesser sect's register keeps its founder and its most recent masters.
      if (!great && i > 0 && i < history.length - 3) continue;
      const [surname] = splitName(m.name);
      const lo = mentor ? mentor.born + 15 : -Infinity;
      const taught = lo <= m.from - 20;
      const born = Math.round(taught ? clamp(m.from - rng.randint(50, 220), lo, m.from - 20) : m.from - 20);
      const master = person({ name: m.name, surname, faction: f.key, role: i ? m.title : "Founding Patriarch", born,
        cap: great ? rng.randint(6, 9) : rng.randint(4, 7), talent: 0.55 + rng.random() * 0.45, title: m.title + " of " + f.name });
      master.office = { title: m.title, from: m.from, to: m.to ?? null };
      if (mentor && taught && mentorIndex === i - 1) master.mentorId = mentor.id;
      keepAlive(master, (m.to ?? Y) + 1);
      const [fate, later] = MASTER_FATE[m.fate] || [null, 0];
      if (m.to != null && fate) {
        master.fate = fate;
        if (fate === "ascended") { endLife(master, m.to); forceRealm(master, 9, m.to); }
        else if (later) master.died = Math.max(master.died, m.to + rng.randint(5, 250));
        else endLife(master, m.to);
      }
      if (m.to == null) master.died = Math.max(master.died, Y + 1);
      masters.push(master);
      mentor = master;
      mentorIndex = i;
    }
    mainLines.set(f.key, []);
    for (const c of (f.founders || []).slice(1)) {
      const p = person({ name: c.name, surname: splitName(c.name)[0], faction: f.key, role: c.role, born: masters[0].born + rng.randint(-10, 20),
        cap: rng.randint(5, 8), title: c.role + " of " + f.name });
      keepAlive(p, f.founded + 20);
      deed(p, "Co-founded " + f.name + " beside " + masters[0].name + ".");
    }
    for (const e of f.hiddenElders || []) {
      const p = person({ name: e.name, surname: splitName(e.name)[0], faction: f.key, role: "Hidden elder",
        born: Math.max(masters[0].born + 15, e.secludedSince - rng.randint(60, 500)), cap: e.realm });
      const teacher = masters.filter(m => m.born + 25 <= p.born && alive(m, p.born + 15)).at(-1);
      if (teacher) p.mentorId = teacher.id;
      forceRealm(p, e.realm);
      p.died = null; p.fate = "in seclusion"; p.secludedSince = e.secludedSince;
      registered.set(p, e.realm);
    }
  }
  // A younger child of a house may be sent to the nearest great sect to learn.
  for (const f of houses) for (const sib of (byFaction.get(f.key) || []).filter(p => p.role === "Elder of the house")) {
    const seat = land[f.seat];
    const sect = sects.filter(s => s.kind === "Great sect").sort((x, y) => hexDist(seat, land[x.seat]) - hexDist(seat, land[y.seat]) || (x.key < y.key ? -1 : 1))[0];
    const teacher = sect && (byFaction.get(sect.key) || []).find(m => m.office && alive(m, sib.born + 12) && m.born + 30 <= sib.born);
    if (teacher) { sib.mentorId = teacher.id; sib.studiedAt = sect.key; }
  }

  /* ---- Founders of every other institution ---- */
  for (const f of factionList) {
    if (f.key === "throne" || isHouse(f) || isSect(f)) continue;
    const beast = f.kind === "Beast kingdom";
    const [surname] = splitName(f.founder);
    const founder = person({ name: f.founder, surname, faction: f.key, role: "Founder",
      born: f.founded - rng.randint(beast ? 100 : 25, beast ? 600 : 80), cap: beast ? rng.randint(6, 8) : rng.randint(4, 8),
      title: (beast ? "Sovereign of " : "Founder of ") + f.name, species: beast ? "beast" : null });
    keepAlive(founder, f.founded + 5);
    const line = [founder];
    if (!beast) {
      // One or two successors carry the institution forward.
      let prev = founder;
      for (let i = 0; i < rng.randint(1, 2); i++) {
        const born = clamp(prev.born + rng.randint(40, 300), prev.born + 20, Y - 20);
        if (born >= Y - 20 || (f.fell && born > f.fell - 60)) break;
        const kin = f.kind === "Independent" || f.kind === "Overseas realm" || f.kind === "Reclusive clan";
        const succ = person({ surname: kin ? surname : rng.choice(D.SURNAMES), faction: f.key, role: i ? "Successor" : "First successor",
          born, cap: rng.randint(3, 7) });
        succ.mentorId = prev.id;
        line.push(succ);
        prev = succ;
      }
    }
    if (f.fell) {
      // The last keeper of a fallen order sealed its relic and died with it.
      const keeper = person({ faction: f.key, role: "Last keeper", born: f.fell - rng.randint(60, 300), cap: rng.randint(5, 8),
        surname: rng.choice(D.SURNAMES), title: "Last keeper of " + f.name });
      keeper.mentorId = line.filter(p => p.born + 20 <= keeper.born).at(-1)?.id || founder.id;
      keepAlive(keeper, f.fell);
      endLife(keeper, f.fell, "fell defending the order");
      deed(keeper, "Sealed the order's relic beneath " + (land[f.ruinSite ?? f.seat]?.name || "the broken hall") + " in Year " + f.fell + ".");
      line.push(keeper);
      for (const p of line) if (p.died == null || p.died > f.fell) endLife(p, Math.max(p.born + 16, f.fell), p.fate || "fell with the order");
    }
    mainLines.set(f.key, []);
  }

  /* ======================= Events that changed the present ======================= */
  const events = [];
  const record = (kind, year, key, site, text, other = null, figs = []) => {
    year = clamp(Math.round(year), 1, Y);
    for (const id of figs) deed(fig(id), "Year " + year + ": " + text);
    if (!mutate || !F[key] || !land[site]) return null;
    const e = { year, key, site, text, other: other && F[other] ? other : null, kind, history: true };
    if (figs.length) e.figures = figs.slice();
    events.push(e);
    return e;
  };
  const tpl = (kind, vars) => P.formatProse(rng.choice(P.HISTORICAL_EVENT_TEMPLATES[kind]), vars);
  const shift = (l, key, d) => { if (mutate) l[key] = clamp(Math.round((l[key] ?? (key === "prosperity" ? 50 : 0)) + d), 0, 100); };
  const scalePopulation = (l, factor) => {
    if (!mutate || !l.population) return;
    l.population = { ...l.population, mortal: Math.max(0, Math.round(l.population.mortal * factor)),
      cultivator: Math.max(l.population.cultivator ? 1 : 0, Math.round(l.population.cultivator * factor)) };
  };
  const strengthen = (f, d) => { if (mutate && f) f.strength = clamp(f.strength + d, 12, f.key === "throne" ? 100 : 95); };
  const sworn = (x, y) => x.patron === y.key || y.patron === x.key;
  const tied = (x, y) => (x.marriageTies || []).some(t => t.house === y.key);
  const feuding = (x, y) => (x.feuds || []).some(t => t.house === y.key);
  const hostile = (x, y) => (x.enmities || []).some(t => t.key === y.key);
  const allied = (x, y) => (x.alliances || []).some(t => t.key === y.key);
  // Pairs whose oath or marriage forbids a recorded clash (keeps Phase 3 standings coherent).
  const bound = (x, y) => x === y || sworn(x, y) || tied(x, y);
  function enmity(x, y, since, cause) {
    if (!mutate || bound(x, y)) return;
    if (allied(x, y)) { x.alliances = x.alliances.filter(t => t.key !== y.key); y.alliances = y.alliances.filter(t => t.key !== x.key); }
    if (!hostile(x, y)) { (x.enmities ||= []).push({ key: y.key, since, cause }); (y.enmities ||= []).push({ key: x.key, since, cause }); }
    if (isHouse(x) && isHouse(y) && !feuding(x, y)) {
      (x.feuds ||= []).push({ house: y.key, since, cause });
      (y.feuds ||= []).push({ house: x.key, since, cause });
    }
  }
  function alliance(x, y, since, cause) {
    if (!mutate || x === y || hostile(x, y) || feuding(x, y) || allied(x, y)) return false;
    (x.alliances ||= []).push({ key: y.key, since, cause });
    (y.alliances ||= []).push({ key: x.key, since, cause });
    return true;
  }
  const active = (f, year) => f && !f.fell && (f.founded ?? 0) + 5 <= year;
  const yearFor = (lo, hi = Y - 3) => (lo > hi ? null : rng.randint(Math.max(1, Math.ceil(lo)), Math.floor(hi)));
  const settlementOf = l => SETTLED.has(l.type) || !!l.seatOf;
  const contestable = l => !l.seatOf && !l.strongholdOf && !l.sectSettlement && !l.sectKey && !l.isIsland && !l.districts &&
    l.id !== capitalId && !l.relic && !l.garrisonOf && F[l.domain];
  const monuments = [], tombs = [], lostSects = [];
  const usedMonumentNames = new Set();
  function monument(person, site, year, kind = null) {
    const l = land[site];
    if (!person || !l) return null;
    let name = P.MONUMENT_NAMES[kind ?? rng.randint(0, P.MONUMENT_NAMES.length - 1)];
    if (usedMonumentNames.has(name)) name += " of " + (person.surname || person.name.split(" ").at(-1));
    if (usedMonumentNames.has(name)) name += " (" + l.name + ")";
    usedMonumentNames.add(name);
    const m = { id: "mn" + monuments.length, name, site: l.id, year: clamp(Math.round(year), 1, Y), figure: person.id,
      faction: person.faction && F[person.faction] ? person.faction : (F[l.domain] ? l.domain : null),
      text: P.formatProse(P.HISTORICAL_EVENT_TEMPLATES.monument[0], { monument: name, site: l.name, actor: person.name }) };
    monuments.push(m);
    (l.monuments ||= []).push(m.id);
    (person.monuments ||= []).push(m.id);
    return m;
  }
  const lifeKey = p => (p.faction && F[p.faction] ? p.faction : null);

  const counts = Object.fromEntries(HISTORY_EVENT_KINDS.map(k => [k, 0]));
  const total = clamp(Math.round(Y / 180), 12, 40);

  // Border tiles never change their static eligibility, and oaths and marriages hold
  // throughout the simulation, so both are worked out once.
  const boundCache = new Map();
  const boundPair = (x, y) => {
    const k = x.key < y.key ? x.key + "|" + y.key : y.key + "|" + x.key;
    let v = boundCache.get(k);
    if (v === undefined) boundCache.set(k, v = bound(x, y));
    return v;
  };
  // Border pairs are listed once; a drawn pair is checked against today's domains
  // and discarded when a past war has already changed either side.
  let warPairs = null;
  const pairValid = (t, nb) => {
    if (t.domain === nb.domain) return null;
    const loser = F[t.domain], w = F[nb.domain];
    if (!loser || !w || w.fell || !DOMAIN_KINDS.has(loser.kind) || !DOMAIN_KINDS.has(w.kind) || boundPair(w, loser)) return null;
    if (!!t.independent !== (w.kind === "Independent")) return null;
    return [t, w, loser];
  };
  function war() {
    if (!warPairs) {
      warPairs = [];
      for (const t of land) if (contestable(t)) for (const n of t.links) if (!land[n].isIsland && pairValid(t, land[n])) warPairs.push([t, land[n]]);
    }
    let pick = null;
    while (warPairs.length && !pick) {
      const i = rng.randint(0, warPairs.length - 1);
      pick = pairValid(warPairs[i][0], warPairs[i][1]);
      if (!pick) warPairs[i] = warPairs[warPairs.length - 1], warPairs.pop();
    }
    if (!pick) return false;
    const [t, w, loser] = pick;
    const lastBorderYear = t.borderHistory?.length ? t.borderHistory[t.borderHistory.length - 1].year : 0;
    const year = yearFor(Math.max(w.founded + 10, loser.founded + 10, lastBorderYear + 1));
    if (year == null) return false;
    const general = actorOf(w.key, year, "General");
    const defender = actorOf(loser.key, year, "General");
    const fallen = spawn(loser.key, year, "Fallen champion", { dies: "fell in battle" });
    rivals(general, defender);
    record("war", year, w.key, t.id, tpl("war", { a: w.name, b: loser.name, site: t.name }), loser.key, [general.id, defender.id, fallen.id]);
    if (mutate) {
      t.domain = w.key;
      t.disputed = true;
      t.contestedBy = loser.key;
      (t.borderHistory ||= []).push({ year, from: loser.key, to: w.key });
      const patron = w.patron || w.key;
      if (D.SECT_BY_KEY[patron]) t.controlSect = patron;
      shift(t, "unrest", 12); shift(t, "prosperity", -8);
      scalePopulation(t, 0.9);
      if (Array.isArray(loser.lands)) loser.lands = loser.lands.filter(id => id !== t.id);
      if (Array.isArray(w.lands) && !w.lands.includes(t.id)) w.lands = [...w.lands, t.id].sort((x, y) => x - y);
      strengthen(w, 3); strengthen(loser, -3);
      enmity(w, loser, year, "the war over " + t.name);
      // Old victims of the same conqueror close ranks.
      const fellow = factionList.find(z => z !== loser && z !== w && !z.fell && hostile(z, w) && !bound(z, loser) && active(z, year));
      if (fellow) alliance(loser, fellow, year, "common grievance against " + w.name);
    }
    if (rng.random() < 0.6) monument(fallen, t.id, year + rng.randint(1, 30), 3);
    return true;
  }

  function coup() {
    const pool = factionList.filter(f => f.key !== "throne" && !f.fell && f.kind !== "Beast kingdom" && f.kind !== "Overseas realm");
    const f = rng.choice(pool);
    let year, usurper, deposed;
    if (isSect(f) && f.leadershipHistory?.length > 1) {
      const i = rng.randint(1, f.leadershipHistory.length - 1);
      const m = f.leadershipHistory[i], prev = f.leadershipHistory[i - 1];
      year = m.from;
      usurper = (byFaction.get(f.key) || []).find(p => p.office && p.office.from === m.from);
      deposed = (byFaction.get(f.key) || []).find(p => p.office && p.office.from === prev.from);
      if (!usurper || !deposed || deposed.fate === "deposed in a coup") return false;
      if (mutate) prev.fate = "deposed in a coup";
      endLife(deposed, Math.max(year, deposed.born + 16), "deposed in a coup");
    } else {
      year = yearFor(f.founded + 40);
      if (year == null) return false;
      deposed = actorOf(f.key, year, "Elder");
      usurper = spawn(f.key, year, "Usurper", { cap: rng.randint(4, 8) });
    }
    if (!usurper || year == null) return false;
    rivals(usurper, deposed);
    const site = f.seat;
    record("coup", year, f.key, site, tpl("coup", { a: f.name, actor: usurper.name, site: land[site].name }), null, [usurper.id, ...(deposed ? [deposed.id] : [])]);
    if (mutate) {
      const from = f.tradition || null, to = rng.choice(TRADITIONS.filter(t => t !== from));
      f.tradition = to;
      (f.traditionHistory ||= []).push({ year, from, to, cause: "coup of " + usurper.name });
      strengthen(f, -2);
      shift(land[site], "unrest", 6);
    }
    return true;
  }

  let riseGround = null;
  function rebellion() {
    riseGround ||= land.filter(l => contestable(l) && settlementOf(l) && !l.independent);
    const sites = riseGround.filter(l => F[l.domain] && (l.domain === "throne" || isHouse(F[l.domain])));
    if (!sites.length) return false;
    const t = rng.choice(sites), f = F[t.domain];
    const year = yearFor(Math.max(f.founded, unity - 300) + 20);
    if (year == null) return false;
    const rebelFaction = factionList.find(r => r.kind === "Rebel" && r.founded <= year && r.founded + 200 >= year);
    const leader = spawn(rebelFaction?.key || null, year, "Rebel leader", { outsider: !rebelFaction, dies: rng.random() < 0.6 ? "executed after the rising" : null });
    record("rebellion", year, f.key, t.id, tpl("rebellion", { a: f.name, actor: leader.name, site: t.name }), rebelFaction?.key || null, [leader.id]);
    if (mutate) {
      shift(t, "unrest", 15); shift(t, "prosperity", -6);
      t.rebellions = (t.rebellions || 0) + 1;
      strengthen(f, -2);
    }
    if (leader.died != null && leader.died <= Y && rng.random() < 0.4) monument(leader, t.id, year + rng.randint(5, 120), 6);
    return true;
  }

  const usedLostSites = new Set();
  function lostSect() {
    const site = land.filter(l => l.type === "ruin" && !l.relic && !l.seatOf && !usedLostSites.has(l.id) && !l.isIsland)[0] ||
      land.filter(l => l.type === "wild" && l.backcountry && !l.seatOf && !usedLostSites.has(l.id) && !l.isIsland)
        .sort((x, y) => y.vein - x.vein || x.id - y.id)[rng.randint(0, 5)];
    if (!site) return false;
    const mother = rng.choice(sects.filter(s => s.founded + 60 < Y - 250));
    if (!mother) return false;
    const founded = yearFor(mother.founded + 50, Y - 200);
    if (founded == null) return false;
    const destroyedAt = yearFor(founded + 60, Y - 10);
    const destroyer = rng.choice(factionList.filter(f => active(f, destroyedAt) && !bound(f, mother) && f !== mother &&
      (isSect(f) || isHouse(f) || f.kind === "Beast kingdom" || f.kind === "Demonic cult")));
    if (!destroyer || destroyedAt == null) return false;
    usedLostSites.add(site.id);
    const name = rng.choice(LOST_SECT_PREFIX) + " " + rng.choice(LOST_SECT_WORDS);
    const founderBorn = founded - rng.randint(60, 200);
    const teacher = (byFaction.get(mother.key) || []).filter(m => m.office && m.born + 20 <= founderBorn && alive(m, founderBorn + 16)).at(-1);
    const founder = person({ surname: rng.choice(D.SURNAMES), faction: null, role: "Founder of the " + name, born: founderBorn,
      cap: rng.randint(5, 8), home: site.id, title: "Founder of the " + name });
    if (teacher) founder.mentorId = teacher.id;
    keepAlive(founder, founded + 10);
    const last = person({ surname: rng.choice(D.SURNAMES), faction: null, role: "Last master of the " + name,
      born: clamp(destroyedAt - rng.randint(60, 220), founder.born + 20, destroyedAt - 20), cap: rng.randint(4, 7), home: site.id });
    last.mentorId = founder.id;
    keepAlive(last, destroyedAt);
    endLife(last, destroyedAt, "fell when the sect was destroyed");
    if (founder.died == null || founder.died > destroyedAt) endLife(founder, destroyedAt, "fell when the sect was destroyed");
    const attacker = actorOf(destroyer.key, destroyedAt, "Warlord");
    rivals(attacker, last);
    const ls = { id: "ls" + lostSects.length, name, mother: mother.key, founder: founder.id, lastMaster: last.id, founded, destroyed: destroyedAt,
      destroyer: destroyer.key, site: site.id, manual: rng.choice(P.MANUAL_TITLES) };
    lostSects.push(ls);
    site.lostSect = ls.id;
    record("sect_founding", founded, mother.key, site.id, tpl("sect_founding", { actor: founder.name, a: "the " + name, site: site.name }), null, [founder.id]);
    record("sect_destruction", destroyedAt, destroyer.key, site.id, tpl("sect_destruction", { a: "the " + name, b: destroyer.name, site: site.name }), mother.key, [attacker.id, last.id]);
    counts.sect_founding++;
    if (mutate) { strengthen(destroyer, 2); enmity(destroyer, mother, destroyedAt, "the destruction of the " + name); shift(site, "unrest", 5); }
    return true;
  }

  let tideGround = null;
  function beastTide() {
    // Ground on a migration route or beside a forbidden zone or nest never changes during the pass.
    if (!tideGround) {
      const routes = new Set((a.beastMigrations || []).flatMap(b => b.route));
      tideGround = land.filter(l => settlementOf(l) && !l.isIsland && l.id !== capitalId && !l.districts &&
        (routes.has(l.id) || l.links.some(i => land[i].forbiddenZone || land[i].trait === "beast_nest")));
    }
    const sites = tideGround.filter(l => F[l.domain]);
    if (!sites.length) return false;
    const t = rng.choice(sites), owner = F[t.domain];
    const year = yearFor(Math.max(owner.founded, 1) + 10);
    if (year == null) return false;
    const beasts = factionList.find(f => f.kind === "Beast kingdom" && active(f, year) && hexDist(land[f.seat], t) <= 8);
    const hero = spawn(owner.key, year, "Defender of " + t.name, { dies: rng.random() < 0.5 ? "fell holding the walls" : null });
    record("beast_tide", year, beasts ? beasts.key : owner.key, t.id, tpl("beast_tide", { site: t.name }), beasts ? owner.key : null, [hero.id]);
    if (mutate) {
      shift(t, "prosperity", -10); shift(t, "unrest", 10); scalePopulation(t, 0.85);
      t.beastTides = (t.beastTides || 0) + 1;
      if (beasts) { strengthen(beasts, 2); strengthen(owner, -1); }
    }
    monument(hero, t.id, (hero.died ?? year) + rng.randint(1, 20), 0);
    return true;
  }

  let lastDisaster = null;
  // Settled mainland outside the capital: the ground of disasters and migrations.
  const settledGround = land.filter(l => settlementOf(l) && !l.isIsland && l.id !== capitalId);
  function disaster() {
    const sites = settledGround.filter(l => !l.districts && F[l.domain] && l.population);
    if (!sites.length) return false;
    const t = rng.choice(sites), owner = F[t.domain];
    const year = yearFor(10);
    if (year == null) return false;
    record("disaster", year, owner.key, t.id, tpl("disaster", { site: t.name }));
    if (mutate) {
      shift(t, "prosperity", -12); shift(t, "unrest", 6); scalePopulation(t, 0.8);
      t.development = clamp((t.development ?? 30) - 4, 0, 100);
      (t.disasters ||= []).push(year);
    }
    lastDisaster = { site: t, year };
    return true;
  }

  function migration() {
    const from = lastDisaster?.site || rng.choice(settledGround.filter(l => l.population));
    if (!from) return false;
    const year = clamp((lastDisaster?.year ?? yearFor(20) ?? 20) + rng.randint(1, 15), 1, Y);
    lastDisaster = null;
    const dests = settledGround.filter(l => l !== from && F[l.domain] && l.population &&
      hexDist(l, from) >= 3 && hexDist(l, from) <= 8 && l.regionId !== from.regionId);
    const dest = dests.length ? rng.choice(dests) : null;
    if (!dest) return false;
    record("migration", year, dest.domain, from.id, tpl("migration", { site: from.name, dest: dest.name }));
    if (mutate && from.population && dest.population) {
      const moved = Math.min(Math.round(from.population.mortal * 0.1), Math.round(dest.population.mortal * 0.5) + 50);
      from.population = { ...from.population, mortal: from.population.mortal - moved };
      dest.population = { ...dest.population, mortal: dest.population.mortal + moved };
      shift(dest, "prosperity", 4);
      (dest.migrants ||= []).push({ from: from.id, year, count: moved });
    }
    return true;
  }

  function goldenAge() {
    const pool = factionList.filter(f => !f.fell && f.kind !== "Beast kingdom");
    const f = rng.choice(pool);
    const year = yearFor(f.founded + 30, Y - 20);
    if (year == null) return false;
    const steward = actorOf(f.key, year, "Steward");
    const seat = land[f.seat];
    record("golden_age", year, f.key, seat.id, tpl("golden_age", { a: f.name, site: seat.name }), null, [steward.id]);
    if (mutate) {
      strengthen(f, 5);
      shift(seat, "prosperity", 8); scalePopulation(seat, 1.1);
      seat.development = clamp((seat.development ?? 30) + 3, 0, 100);
      (f.goldenAges ||= []).push({ from: year, to: Math.min(Y, year + rng.randint(60, 300)), steward: steward.id });
      const partner = factionList.filter(o => o !== f && !o.fell && active(o, year) && o.kind !== "Beast kingdom" && !bound(o, f))
        .sort((x, y) => hexDist(seat, land[x.seat]) - hexDist(seat, land[y.seat]) || (x.key < y.key ? -1 : 1))
        .find(o => !hostile(o, f) && !feuding(o, f) && !allied(o, f));
      if (partner) alliance(f, partner, year, "trade pact of " + f.name + "'s golden age");
    }
    if (rng.random() < 0.5) monument(steward, seat.id, year + rng.randint(10, 80), 2);
    return true;
  }

  function decline() {
    const pool = factionList.filter(f => !f.fell && f.key !== "throne" && f.kind !== "Beast kingdom");
    const f = rng.choice(pool);
    const year = yearFor(f.founded + 60);
    if (year == null) return false;
    const seat = land[f.seat];
    record("decline", year, f.key, seat.id, tpl("decline", { a: f.name, site: seat.name }));
    if (mutate) {
      strengthen(f, -5);
      shift(seat, "prosperity", -6); shift(seat, "unrest", 5);
      (f.declines ||= []).push(year);
    }
    return true;
  }

  function betrayal() {
    const pool = factionList.filter(f => !f.fell && f.key !== "throne" && f.kind !== "Beast kingdom" && f.kind !== "Overseas realm");
    let a1 = pool.find(f => (f.alliances || []).length && rng.random() < 0.6), b1 = null;
    if (a1) b1 = F[rng.choice(a1.alliances).key];
    if (!b1 || bound(a1, b1)) {
      a1 = rng.choice(pool);
      const seat = land[a1.seat];
      b1 = pool.filter(o => o !== a1 && !bound(a1, o)).sort((x, y) => hexDist(seat, land[x.seat]) - hexDist(seat, land[y.seat]) || (x.key < y.key ? -1 : 1))[0];
    }
    if (!a1 || !b1) return false;
    const year = yearFor(Math.max(a1.founded, b1.founded) + 30);
    if (year == null) return false;
    const traitor = spawn(a1.key, year, "Traitor", { cap: rng.randint(4, 7) });
    traitor.betrayed = a1.key;
    const victim = actorOf(a1.key, year, "Elder");
    rivals(traitor, victim);
    const seat = land[a1.seat];
    record("betrayal", year, a1.key, seat.id, tpl("betrayal", { actor: traitor.name, site: seat.name, a: a1.name, b: b1.name }), b1.key, [traitor.id]);
    if (mutate) {
      enmity(a1, b1, year, "the betrayal of " + traitor.name);
      strengthen(a1, -3); strengthen(b1, 2);
      shift(seat, "unrest", 6);
    }
    return true;
  }

  const runners = { war, coup, rebellion, sect_founding: lostSect, sect_destruction: lostSect, beast_tide: beastTide, disaster, migration,
    golden_age: goldenAge, decline, betrayal };
  const weights = [["war", 5], ["coup", 2], ["rebellion", 2], ["sect_founding", 1.2], ["beast_tide", 2], ["disaster", 2],
    ["migration", 1.2], ["golden_age", 1.5], ["decline", 1.5], ["betrayal", 1.2]];
  const order = ["war", "coup", "rebellion", "sect_founding", "beast_tide", "disaster", "migration", "golden_age", "decline", "betrayal", "war"];
  const lostTarget = 1 + Math.floor(Y / 2500);
  for (let i = 0, tries = 0; i < total && tries < total * 4; tries++) {
    let kind = i < order.length ? order[i] : rng.weighted(weights);
    if (kind === "sect_founding" && lostSects.length >= lostTarget && i >= order.length) kind = "war";
    if (kind === "disaster" && i >= order.length && rng.random() < 0.5) { if (disaster()) { counts.disaster++; i++; if (migration()) counts.migration++; } continue; }
    const ok = runners[kind]();
    if (ok) { if (kind !== "sect_founding") counts[kind]++; i++; }
    else if (i < order.length) i++; // a world without the ground for this event skips it
  }
  while (lostSects.length < lostTarget && lostSect()) {}
  counts.sect_destruction = lostSects.length;

  /* ======================= Deaths, ascensions and the living ======================= */
  for (const p of figures) {
    if (p.died != null && p.died > Y) { p.died = null; }
    if (p.died == null) {
      // The living have reached only what the present year allows.
      p.breakthroughs = p.breakthroughs.filter(b => b[0] <= Y);
      p.realm = p.breakthroughs.at(-1)?.[1] ?? 0;
      if (registered.has(p)) forceRealm(p, registered.get(p), Y);
      p.fate = p.fate === "in seclusion" ? p.fate : "living";
      continue;
    }
    if (!p.fate) {
      const last = Math.max(p.born, ...p.childIds.map(id => fig(id).born));
      if (p.realm >= 9 && p.died > last + 10 && rng.random() < 0.7) p.fate = "ascended";
      else p.fate = p.realm >= 6 && rng.random() < 0.3 ? "fell in tribulation" : "died of age";
    }
    if (p.fate === "ascended") p.ascended = p.died;
  }
  const ascents = figures.filter(p => p.fate === "ascended" && lifeKey(p)).sort((x, y) => x.died - y.died || (x.id < y.id ? -1 : 1));
  for (const p of ascents.slice(0, 8)) {
    const site = land[p.home] ? p.home : F[p.faction].seat;
    record("ascension", p.died, p.faction, site, tpl("ascension", { site: land[site].name, actor: p.name }), null, [p.id]);
    monument(p, site, p.died, 1);
  }
  // Founders of the great sects are remembered at their gates.
  for (const f of sects.filter(s => s.kind === "Great sect")) {
    const founder = (byFaction.get(f.key) || []).find(p => p.office?.from === f.founded);
    if (founder && rng.random() < 0.5 && !(founder.monuments || []).length) monument(founder, f.seat, Math.min(Y, (founder.died ?? f.founded + 100) + rng.randint(1, 50)), 2);
  }

  /* ======================= Tombs and ruins ======================= */
  const tombAt = new Map();
  function tomb(p, site) {
    const l = land[site];
    if (!p || !l || tombAt.has(l.id) || p.tomb || p.died == null || p.fate === "ascended" || p.fate === "vanished into a secret realm") return null;
    const t = { id: "tb" + tombs.length, name: "Tomb of " + p.name, figure: p.id, site: l.id, year: p.died, faction: lifeKey(p), sealed: true,
      text: P.formatProse(P.HISTORICAL_EVENT_TEMPLATES.tomb[0], { actor: p.name, site: l.name }) };
    tombs.push(t);
    tombAt.set(l.id, t);
    l.tomb = t.id;
    p.tomb = t.id;
    return t;
  }
  // Nearest life among `pool` to a tile (then highest realm, then earliest record): one linear
  // pass. A pool is filtered once, its homes resolved once (figure objects vary in shape,
  // so re-reading them per tile is slow).
  function candidates(test) {
    const list = figures.filter(test);
    return { list, home: list.map(q => land[q.home] || land[capitalId]) };
  }
  function nearestFigure(l, pool, skip = null) {
    let best = null, bd = Infinity;
    const { list, home } = pool;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (skip && skip(q)) continue;
      const d = hexDist(home[i], l);
      if (d < bd || (d === bd && (q.realm > best.realm || (q.realm === best.realm && q.id < best.id)))) { best = q; bd = d; }
    }
    return best;
  }
  const linkRuin = (l, ...ps) => { for (const p of ps) if (p && !(l.historicalFigures ||= []).includes(p.id)) l.historicalFigures.push(p.id); };
  // The four founding-order ruins hold their founder's memory and their last keeper's bones.
  for (const l of land.filter(l => l.relic)) {
    const order = F[l.relic.owner];
    const line = byFaction.get(order?.key) || [];
    const keeper = line.find(p => p.role === "Last keeper") || line.at(-1);
    linkRuin(l, line[0], keeper);
    tomb(keeper, l.id);
  }
  for (const ls of lostSects) {
    const l = land[ls.site];
    linkRuin(l, fig(ls.founder), fig(ls.lastMaster));
    tomb(fig(ls.lastMaster), l.id);
  }
  const resting = l => l && !l.seatOf && l.id !== capitalId && !l.districts && !tombAt.has(l.id) && !l.isIsland;
  const notable = figures.filter(p => p.died != null && !p.tomb && p.fate !== "ascended" && !p.species &&
    (p.role === "Founder" || p.role === "Founding Patriarch" || p.role === "God Emperor" || p.role === "Sovereign" || p.fate === "fell in battle" || p.realm >= 6));
  const tombCap = Math.ceil(a.radius * 1.6);
  for (const p of notable) {
    if (tombs.length >= tombCap) break;
    const home = land[p.home] || land[capitalId];
    const site = (home.links || []).map(i => land[i]).filter(resting)
      .sort((x, y) => Number(y.type === "ruin") - Number(x.type === "ruin") || Number(y.type === "wild") - Number(x.type === "wild") || x.id - y.id)[0];
    if (site) tomb(p, site.id);
  }
  // Every ruin answers to someone who lived. (Lives raised in this loop are entombed at once,
  // so the pool filtered before it stays complete; tombs taken meanwhile are skipped.)
  const unburied = candidates(q => q.died != null && !q.tomb && q.fate !== "ascended" && q.fate !== "vanished into a secret realm" && !q.species);
  for (const l of land.filter(l => l.type === "ruin")) {
    if (l.historicalFigures?.length) continue;
    let p = tombAt.has(l.id) ? fig(tombAt.get(l.id).figure) : null;
    if (!p) {
      p = nearestFigure(l, unburied, q => q.tomb);
      if (!p || hexDist(land[p.home] || land[capitalId], l) > 3) {
        p = person({ surname: rng.choice(D.SURNAMES), faction: null, role: "Forgotten cultivator", born: rng.randint(1, Math.max(2, Y - 300)), cap: rng.randint(4, 7), home: l.id });
        endLife(p, Math.max(p.born + 16, Math.min(p.died ?? Y, Y - rng.randint(5, 150))), "perished in the ruins");
      }
      tomb(p, l.id);
    }
    linkRuin(l, p);
  }

  /* ======================= Provenance ======================= */
  const artifactProvenance = [], manualProvenance = [];
  const ownerOf = (p, from, to, how) => ({ figure: p ? p.id : null, name: p ? p.name : "Unknown", from: Math.round(from), to: to == null ? null : Math.round(to), how });
  const artName = k => D.ARTIFACT_BY_KEY[k]?.[1] || k;
  const note = (creator, year, faction, site) => P.formatProse(rng.choice(P.ARTIFACT_PROVENANCE_NOTES),
    { creator: creator.name, year, faction: faction?.name || "a forgotten lineage", site: land[site]?.name || "the wilds" });
  // Successive holders: each from the later of their adulthood and the previous holder's end,
  // skipping any candidate who had already died before the transfer year.
  function chain(holders, from, end, firstHow, nextHow) {
    const owners = [];
    let at = from;
    for (const [i, p] of holders.entries()) {
      if (at > end) break;
      const start = Math.max(at, i ? p.born + 16 : at);
      if (start > end) break;
      if (p.died != null && start > p.died) continue;
      const isLast = i === holders.length - 1;
      const stop = isLast ? (p.died != null && p.died < end ? p.died : null) : Math.min(end, Math.max(start, p.died ?? end));
      owners.push(ownerOf(p, start, stop, owners.length ? nextHow : firstHow));
      if (stop == null) break;
      at = stop;
    }
    return owners;
  }
  const sample = (list, n) => list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.round(i * (list.length - 1) / (n - 1))]);
  function provenance(kind, key, creator, created, faction, site, holders, end, status) {
    created = clamp(Math.round(created), 1, Y);
    const owners = chain([creator, ...holders.filter(h => h !== creator)], created, end, "forged", kind === "heirloom" ? "inherited" : "passed down");
    const p = { id: "ap" + artifactProvenance.length, kind, key, name: artName(key), creator: creator.id, created,
      faction: faction?.key || null, site, owners, status, note: note(creator, Math.round(created), faction, site) };
    artifactProvenance.push(p);
    return p;
  }
  // Relics sealed by the fallen orders.
  for (const l of land.filter(l => l.relic)) {
    const order = F[l.relic.owner];
    const line = byFaction.get(order?.key) || [];
    const creator = line[0];
    if (!creator) continue;
    const keeper = line.find(p => p.role === "Last keeper") || line.at(-1);
    const created = clamp(Math.max(order.founded, creator.awakened ?? creator.born + 20) + rng.randint(5, 80), creator.born + 16, l.relic.buried - 1);
    const holders = [...line.filter(p => p !== keeper && p !== creator), keeper].filter(Boolean);
    const p = provenance("relic", l.relic.key, creator, created, order, l.id, holders, l.relic.buried, l.relic.foundBy ? "recovered" : "buried");
    const lastOwner = p.owners.at(-1);
    if (lastOwner && lastOwner.to == null) lastOwner.to = l.relic.buried;
    const buriedEntry = { figure: null, name: "Sealed beneath " + l.name, from: l.relic.buried, to: null, how: "buried" };
    p.owners.push(buriedEntry);
    if (l.relic.foundBy) {
      const recEvent = a.events.find(e => e.site === l.id && typeof e.text === "string" && e.text.includes(" recovered "));
      const recYear = Math.max(l.relic.buried, l.relic.foundYear ?? recEvent?.year ?? Y);
      buriedEntry.to = recYear;
      p.owners.push({ figure: null, name: l.relic.foundBy, from: recYear, to: null, how: "recovered", player: true });
    }
    Object.assign(l.relic, { provenance: p.id, creator: creator.id, keeper: keeper?.id ?? null });
    if (mutate) record("creation", created, order.key, l.id, tpl("creation", { actor: creator.name, site: l.name, item: artName(l.relic.key) }), null, [creator.id]);
  }
  // House heirlooms pass from head to head.
  for (const f of houses) {
    const heads = mainLines.get(f.key) || [];
    const keys = f.heirlooms?.length ? f.heirlooms : f.heirloom ? [f.heirloom] : [];
    for (const [i, key] of keys.entries()) {
      if (!D.ARTIFACT_BY_KEY[key] || !heads.length) continue;
      const creator = heads[Math.min(i, heads.length - 1)];
      const created = clamp((creator.awakened ?? creator.born) + rng.randint(20, 120), creator.born + 16, Y - 1);
      const p = provenance("heirloom", key, creator, created, f, f.seat, heads.slice(heads.indexOf(creator) + 1), Y, f.dispossessed ? "carried into exile" : "heirloom");
      p.house = f.key;
      if (mutate && i === 0 && f.kind === "Great house")
        record("creation", created, f.key, f.seat, tpl("creation", { actor: creator.name, site: land[f.seat].name, item: artName(key) }), null, [creator.id]);
    }
  }
  // Lost treasures: made by someone, carried a while, lost where they lie.
  const departed = candidates(q => q.died != null && q.died <= Y && !q.species && q.fate !== "ascended");
  for (const l of land.filter(l => l.treasure)) {
    const buried = tombAt.has(l.id) ? fig(tombAt.get(l.id).figure) : null;
    const lost = buried || (l.historicalFigures?.length ? fig(l.historicalFigures.at(-1)) : null) ||
      nearestFigure(l, departed);
    if (!lost) continue;
    const maker = lost.mentorId ? fig(lost.mentorId) : lost.parentIds.length ? fig(lost.parentIds[0]) : lost;
    const created = clamp((maker.awakened ?? maker.born) + rng.randint(15, 150), maker.born + 16, (lost.died ?? Y) - 1);
    const holders = maker === lost ? [] : [lost];
    const lostYear = lost.died ?? Y;
    const p = provenance("treasure", l.treasure.key, maker, created, F[lifeKey(maker) || lifeKey(lost)] || null, l.id, holders, lostYear, "hidden");
    const prevOwner = p.owners.at(-1);
    if (prevOwner && prevOwner.to == null) prevOwner.to = Math.max(prevOwner.from, lostYear);
    p.owners.push({ figure: null, name: "Lost at " + l.name, from: lostYear, to: null, how: "lost" });
    Object.assign(l.treasure, { provenance: p.id, creator: maker.id, lostBy: lost.id });
    linkRuin(l, lost);
  }
  // Manuals and scriptures: house manuals, sect canons, the dynasty's arts and lost sect scrolls.
  const methodName = k => D.CULTIVATION_METHOD_BY_KEY[k]?.name || D.TECHNIQUES[k]?.[0] || k;
  function manual(key, title, creator, created, faction, holders, status, site) {
    created = clamp(Math.round(created), 1, Y);
    const owners = chain([creator, ...holders.filter(h => h !== creator)], created, Y, "composed", "taught to");
    manualProvenance.push({ id: "mp" + manualProvenance.length, key, title: title || rng.choice(P.MANUAL_TITLES), method: key ? methodName(key) : null,
      creator: creator.id, created: Math.round(created), faction: faction?.key || null, owners, status, site: site ?? null });
  }
  for (const f of houses) {
    const heads = mainLines.get(f.key) || [];
    if (!heads.length) continue;
    (f.manuals || []).forEach((k, i) => manual(k, f.manualTitles?.[i], heads[0], clamp((heads[0].awakened ?? heads[0].born) + rng.randint(20, 90), heads[0].born + 16, Y - 1),
      f, sample(heads.slice(1), 6), "house library", f.seat));
  }
  for (const f of sects) {
    const masters = (byFaction.get(f.key) || []).filter(p => p.office);
    for (const t of f.teachingLineages || []) {
      const creator = masters.find(m => m.name === t.founder) || masters[0];
      if (!creator) continue;
      const from = Math.max(creator.office?.from ?? f.founded, creator.born + 16);
      manual(t.method, t.name + " · " + rng.choice(P.MANUAL_TITLES), creator, Math.min(Y - 1, from + rng.randint(0, 40)), f,
        sample(masters.slice(masters.indexOf(creator) + 1), 6), "sect canon", f.seat);
    }
  }
  if (a.dynasty?.inheritedArts?.length && sovereigns.length) {
    for (const art of a.dynasty.inheritedArts.filter(x => x.type === "method"))
      manual(art.key, "Imperial " + rng.choice(P.MANUAL_TITLES), sovereigns[0], Math.min(Y - 1, F.throne.founded + rng.randint(0, 60)), F.throne,
        sample(sovereigns.slice(1), 6), "imperial archive", capitalId);
  }
  for (const ls of lostSects) {
    const founder = fig(ls.founder), last = fig(ls.lastMaster);
    manual(null, ls.manual, founder, clamp(ls.founded + rng.randint(0, 30), founder.born + 16, ls.destroyed - 1), null, [last], "lost in the ruins", ls.site);
  }

  /* ======================= Family trees ======================= */
  const familyTrees = [];
  for (const [key, heads] of mainLines) {
    if (!heads.length) continue;
    const members = new Set();
    const queue = [heads[0]];
    for (const p of queue) {
      if (members.has(p.id)) continue;
      members.add(p.id);
      for (const id of [...p.childIds, ...p.spouseIds]) {
        const q = fig(id);
        if (!members.has(id) && (q.faction === key || p.childIds.includes(id) || p.faction === key)) queue.push(q);
      }
    }
    const ids = [...members].sort((x, y) => Number(x.slice(2)) - Number(y.slice(2)));
    familyTrees.push({ id: "ft" + familyTrees.length, faction: key, surname: F[key].surname || null, founder: heads[0].id,
      members: ids, generations: Math.max(...ids.map(id => fig(id).generation)) + 1, heads: heads.map(h => h.id) });
    for (const id of ids) fig(id).tree ??= "ft" + (familyTrees.length - 1);
  }

  /* ======================= Commit ======================= */
  for (const p of figures) {
    p.realmName = D.REALMS[p.realm]?.[0] || "Mortal";
  }
  for (const f of factionList) {
    const own = byFaction.get(f.key);
    if (own?.length) f.historicalFigures = own.filter(p => p.office || p.role === "Founder" || p.role === "Founding Patriarch" || p.role?.startsWith("Head of") ||
      p.imperial && p.reign).slice(0, 24).map(p => p.id);
  }
  Object.assign(a, {
    historicalFigures: figures, familyTrees, monuments, tombs, lostSects, artifactProvenance, manualProvenance,
    historyStats: { figures: figures.length, events: { ...counts }, monuments: monuments.length, tombs: tombs.length },
    historyVersion: HISTORY_VERSION, historyLegacy: !!legacy,
  });
  if (mutate && events.length) {
    a.events.push(...events);
    a.events.sort((x, y) => x.year - y.year);
  }
  if (!legacy) ensureLivingWorldState(world);
  return world;
}

/* ---------------------------- read helpers ----------------------------- */
export function historicalFigure(atlas, id) {
  const list = atlas?.historicalFigures;
  if (!list || id == null) return null;
  const i = Number(String(id).slice(2));
  return list[i]?.id === id ? list[i] : list.find(p => p.id === id) || null;
}
// The recorded life matching a faction's ancestral record (by crowning year or exact name).
const factionIndex = new WeakMap();
const figuresOf = (atlas, key) => {
  const list = atlas?.historicalFigures;
  if (!Array.isArray(list)) return [];
  let index = factionIndex.get(list);
  if (!index || index.size !== list.length) {
    const byKey = new Map();
    for (const p of list) if (p.faction) (byKey.get(p.faction) || byKey.set(p.faction, []).get(p.faction)).push(p);
    index = { size: list.length, byKey };
    factionIndex.set(list, index);
  }
  return index.byKey.get(key) || [];
};
export function factionFigures(atlas, key) { return figuresOf(atlas, key); }
export function figureFor(atlas, factionKey, { name = null, crowned = null, founder = false } = {}) {
  const own = figuresOf(atlas, factionKey);
  if (!own.length) return null;
  if (crowned != null) { const hit = own.find(p => p.crowned === crowned); if (hit) return hit; }
  if (name) { const hit = own.find(p => p.name === name); if (hit) return hit; }
  if (founder) return own.find(p => ["Founder", "Founding Patriarch", "God Emperor"].includes(p.role)) || null;
  return null;
}
export function figureLabel(atlas, p, imperialSurname = null) {
  if (!p) return "Unknown";
  const name = p.imperial && imperialSurname && !p.surname ? imperialSurname + " " + p.name : p.name;
  const span = (p.born < 0 ? "before the reckoning" : "Year " + p.born) + "–" + (p.died == null ? "present" : p.died);
  return name + " (" + span + " · " + (p.realmName || "Mortal") + (p.fate && p.fate !== "living" ? " · " + p.fate : "") + ")";
}
// Short readable lines for a figure (UI and tests).
export function figureLines(atlas, p, imperialSurname = null) {
  if (!p) return [];
  const who = id => { const q = historicalFigure(atlas, id); return q ? (q.imperial && imperialSurname && !q.surname ? imperialSurname + " " + q.name : q.name) : "?"; };
  const rows = [["Life", figureLabel(atlas, p, imperialSurname)]];
  if (p.title || p.role) rows.push(["Role", p.title || p.role]);
  if (p.faction && atlas.factions?.[p.faction]) rows.push(["Faction", atlas.factions[p.faction].name]);
  if (p.parentIds?.length) rows.push(["Parents", p.parentIds.map(who).join(" & ")]);
  if (p.spouseIds?.length) rows.push(["Spouse", p.spouseIds.map(who).join(" · ")]);
  if (p.childIds?.length) rows.push(["Children", p.childIds.map(who).join(" · ")]);
  if (p.mentorId) rows.push(["Mentor", who(p.mentorId)]);
  if (p.rivalIds?.length) rows.push(["Rivals", p.rivalIds.map(who).join(" · ")]);
  if (p.breakthroughs?.length) rows.push(["Cultivation", p.breakthroughs.slice(-3).map(([y, r]) => (D.REALMS[r]?.[0] || r) + " in Year " + y).join(" · ")]);
  for (const d of p.deeds || []) rows.push(["Deed", d]);
  return rows;
}
// Provenance lines for an artifact/manual record.
export function provenanceLine(atlas, rec) {
  if (!rec) return "";
  const chainText = (rec.owners || []).map(o => o.name + (o.from != null ? " (" + o.from + (o.to != null ? "–" + o.to : "") + ")" : "")).join(" → ");
  return (rec.name || rec.title) + ": " + chainText;
}

const yearText = y => (y == null ? "present" : y < 0 ? "before the reckoning" : "Year " + y);
const nameOf = (atlas, id, sur) => {
  const p = historicalFigure(atlas, id);
  return p ? (p.imperial && sur && !p.surname ? sur + " " + p.name : p.name) : "?";
};
// History rows for one tile: monuments, tomb, ruin lives, relic/treasure provenance, lost sects, borders.
export function locationHistoryRows(atlas, loc, imperialSurname = null) {
  if (!atlas?.historyVersion || !loc) return [];
  const rows = [];
  const who = id => nameOf(atlas, id, imperialSurname);
  for (const id of loc.monuments || []) {
    const m = (atlas.monuments || []).find(x => x.id === id);
    if (m) rows.push(["Monument", m.name + " (" + yearText(m.year) + ") — honours " + who(m.figure)]);
  }
  const tomb = loc.tomb && (atlas.tombs || []).find(t => t.id === loc.tomb);
  if (tomb) rows.push(["Tomb", tomb.name + " · sealed " + yearText(tomb.year)]);
  if (loc.historicalFigures?.length) rows.push([loc.type === "ruin" ? "Ruin of" : "Remembered here", loc.historicalFigures.map(who).join(" · ")]);
  const lost = loc.lostSect && (atlas.lostSects || []).find(x => x.id === loc.lostSect);
  if (lost) rows.push(["Lost sect", "The " + lost.name + " (" + lost.founded + "–" + lost.destroyed + "), founded by " + who(lost.founder) +
    ", destroyed by " + (atlas.factions[lost.destroyer]?.name || "rivals")]);
  for (const rec of (atlas.artifactProvenance || []).filter(p => p.site === loc.id && p.kind !== "heirloom"))
    rows.push([rec.kind === "relic" ? "Relic provenance" : "Treasure provenance", provenanceLine(atlas, rec)]);
  for (const b of loc.borderHistory || [])
    rows.push(["Border", yearText(b.year) + ": " + (atlas.factions[b.to]?.name || b.to) + " took it from " + (atlas.factions[b.from]?.name || b.from)]);
  return rows;
}
// History sections for a faction (null key: the whole continent).
export function factionHistorySections(atlas, key = null, imperialSurname = null) {
  if (!atlas?.historyVersion) return [];
  const label = p => figureLabel(atlas, p, imperialSurname);
  const who = id => nameOf(atlas, id, imperialSurname);
  const sections = [];
  const figs = key ? figuresOf(atlas, key) : (atlas.historicalFigures || []).filter(p => p.fate === "ascended" ||
    ["Founder", "Founding Patriarch", "God Emperor"].includes(p.role));
  if (figs.length) sections.push(["Recorded lives", figs.slice(0, 40).map(p => [p.title || p.role,
    label(p) + (p.parentIds?.length ? " · child of " + p.parentIds.map(who).join(" & ") : "") + (p.spouseIds?.length ? " · wed " + p.spouseIds.map(who).join(", ") : "") +
    (p.mentorId ? " · disciple of " + who(p.mentorId) : "")])]);
  const tree = key && (atlas.familyTrees || []).find(t => t.faction === key);
  if (tree) sections.push(["Family tree", [["Generations", String(tree.generations)], ["Members", String(tree.members.length)],
    ["Line of heads", tree.heads.map(who).join(" → ")]]]);
  const mine = x => !key || x.faction === key || x.house === key;
  const mons = (atlas.monuments || []).filter(mine);
  if (mons.length) sections.push(["Monuments", mons.map(m => [m.name, who(m.figure) + " · " + yearText(m.year)])]);
  const tombs = (atlas.tombs || []).filter(mine);
  if (tombs.length) sections.push(["Tombs", tombs.map(t => [t.name, "Sealed " + yearText(t.year)])]);
  const arts = (atlas.artifactProvenance || []).filter(mine);
  if (arts.length) sections.push(["Artifact provenance", arts.map(r => [r.name, (r.note ? r.note + " " : "") + provenanceLine(atlas, r).split(": ").slice(1).join(": ")])]);
  const mans = (atlas.manualProvenance || []).filter(mine);
  if (mans.length) sections.push(["Manual provenance", mans.map(r => [r.title, (r.method ? r.method + " · " : "") + "by " + who(r.creator) + " (" + yearText(r.created) + ") · " +
    r.owners.map(o => o.name).join(" → ")])]);
  const lost = (atlas.lostSects || []).filter(x => !key || x.mother === key || x.destroyer === key);
  if (lost.length) sections.push(["Lost sects", lost.map(x => ["The " + x.name, x.founded + "–" + x.destroyed + " · founded by " + who(x.founder) +
    " · destroyed by " + (atlas.factions[x.destroyer]?.name || "rivals")])]);
  const f = key && atlas.factions[key];
  if (f) {
    const rel = [];
    for (const t of f.traditionHistory || []) rel.push(["Tradition", yearText(t.year) + ": " + (t.from || "none") + " → " + t.to + " (" + t.cause + ")"]);
    for (const t of f.alliances || []) rel.push(["Alliance", (atlas.factions[t.key]?.name || t.key) + " since " + yearText(t.since) + " — " + t.cause]);
    for (const t of f.enmities || []) rel.push(["Enmity", (atlas.factions[t.key]?.name || t.key) + " since " + yearText(t.since) + " — " + t.cause]);
    for (const g of f.goldenAges || []) rel.push(["Golden age", g.from + "–" + g.to]);
    for (const y of f.declines || []) rel.push(["Decline", yearText(y)]);
    if (rel.length) sections.push(["Fortunes & relations", rel]);
  }
  return sections;
}
