import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/data.js";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as P from "../web/world-prose.js";
import * as F from "../web/factions.js";
import * as H from "../web/history-sim.js";

const CONFIGS = [["small", 1000], ["standard", 5000], ["vast", 10000]];
const SEEDS = [1, 2, 345];
const cache = new Map();
const world = (size, years, seed = 345, history = true) => {
  const key = [size, years, seed, history].join("|");
  if (!cache.has(key)) cache.set(key, W.generateWorld(new E.RNG(seed), { size, years, history }));
  return cache.get(key);
};
const clone = x => JSON.parse(JSON.stringify(x));
const figureMap = a => new Map(a.historicalFigures.map(p => [p.id, p]));
const heir = (backgroundKey = "imperial_heir", houseKey, worldConfig = { size: "small", years: 1000, seed: 789 }) =>
  L.bornCharacter(new E.RNG(210), "Lin Yun", "male", { backgroundKey, houseKey, worldConfig });

function checkDrySites({ locations, atlas }) {
  const reachable = new Set([atlas.factions.throne.seat]);
  for (const id of reachable) {
    const tile = locations[id];
    assert.notEqual(tile.terrain, "wetlands");
    for (const i of tile.links) if (locations[i].terrain !== "wetlands" && W.hexDistance(tile, locations[i]) === 1) reachable.add(i);
  }
  for (const tile of locations)
    if (tile.type !== "wild" || tile.seatOf || tile.sectKey) assert.ok(reachable.has(tile.id), tile.name + " lacks a dry route");
}

test("Phase 4 history is deterministic, differs by seed and is the last, idempotent stage of generation", () => {
  for (const [size, years] of CONFIGS) {
    const a = W.generateWorld(new E.RNG(77), { size, years });
    const b = W.generateWorld(new E.RNG(77), { size, years });
    assert.deepEqual(a, b);
    assert.equal(a.atlas.historyVersion, H.HISTORY_VERSION);
    assert.equal(a.atlas.historyLegacy, false);
    assert.notDeepEqual(a.atlas.historicalFigures, W.generateWorld(new E.RNG(78), { size, years }).atlas.historicalFigures);
    // Running the simulation on the pre-history world reproduces the full generation exactly.
    const base = W.generateWorld(new E.RNG(77), { size, years, history: false });
    assert.equal(base.atlas.historyVersion, undefined);
    assert.deepEqual(clone(H.simulateHistory(clone(base))), clone(a));
    // A second pass changes nothing.
    const snapshot = JSON.stringify(a);
    H.simulateHistory(a);
    assert.equal(JSON.stringify(a), snapshot);
  }
});

test("Phase 1-3 invariants survive the historical simulation", () => {
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const w = world(size, years, seed);
    const { atlas, locations } = w;
    const all = Object.values(atlas.factions);
    const count = kind => all.filter(f => f.kind === kind).length;
    assert.equal(count("Great sect"), 12);
    assert.equal(count("Great house"), 5);
    assert.equal(count("Independent"), 4);
    assert.equal(count("Overseas realm"), 4);
    assert.equal(count("Ancient order"), 4);
    const relics = locations.filter(l => l.relic);
    assert.equal(new Set(relics.map(l => l.relic.key)).size, 4);
    for (const l of relics) {
      assert.equal(l.type, "ruin");
      assert.equal(atlas.factions[l.relic.owner].fell, l.relic.buried);
    }
    for (const f of all) assert.equal(locations[f.seat].seatOf, f.key, f.name);
    for (const l of locations) {
      assert.ok(atlas.factions[l.domain] && !atlas.factions[l.domain].fell, l.name);
      assert.ok(Number.isInteger(l.population.mortal) && l.population.mortal >= 0);
      assert.ok(l.prosperity >= 0 && l.prosperity <= 100 && l.unrest >= 0 && l.unrest <= 100);
      assert.equal(l.veinDepletion, 0);
    }
    for (const f of all.filter(F.isHouse)) {
      assert.ok(f.lands.includes(f.seat));
      for (const id of f.lands) if (id !== f.seat && !locations[id].strongholdOf) assert.equal(locations[id].domain, f.key, f.name);
      for (const t of f.feuds) {
        const o = atlas.factions[t.house];
        assert.ok(o.feuds.some(x => x.house === f.key && x.since === t.since && x.cause === t.cause), "symmetric feud");
        assert.ok(f.patron !== o.key && o.patron !== f.key, "no patron-vassal feud");
        assert.ok(!f.marriageTies.some(x => x.house === o.key), "no tie is also a feud");
      }
    }
    checkDrySites(w);
    let year = 0;
    for (const e of atlas.events) {
      assert.ok(e.year >= year && e.year >= 0 && e.year <= atlas.years);
      assert.ok(locations[e.site] && atlas.factions[e.key]);
      if (e.other) assert.ok(atlas.factions[e.other]);
      year = e.year;
    }
  }
  // Every living faction still has residents once a life is born into the world.
  const c = heir();
  for (const f of Object.values(c.world.atlas.factions)) {
    if (f.fell || f.key === "throne") continue;
    assert.ok(c.world.npcs.some(n => n.alive && [n.clanKey, n.localFaction, n.sectKey].includes(f.key)), f.name);
  }
});

test("recorded lives pass through childhood, cultivation, marriage, parenthood, death and ascension", () => {
  let ascended = 0, married = 0, children = 0, living = 0;
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const { atlas, locations } = world(size, years, seed);
    const byId = figureMap(atlas);
    assert.ok(atlas.historicalFigures.length >= 100);
    assert.equal(new Set(atlas.historicalFigures.map(p => p.id)).size, atlas.historicalFigures.length);
    for (const p of atlas.historicalFigures) {
      assert.ok(p.name && p.role && Number.isInteger(p.born), p.id);
      assert.ok(p.faction === null || atlas.factions[p.faction], p.id + " faction");
      assert.ok(locations[p.home], p.id + " home");
      assert.ok(p.awakened >= p.born, p.id + " awakens after birth");
      if (p.died != null) {
        assert.ok(p.died <= years && p.died >= p.born + 16, p.id + " died " + p.died);
        assert.ok(p.fate && p.fate !== "living");
      } else {
        living++;
        assert.ok(["living", "in seclusion"].includes(p.fate));
      }
      // Realm progression: one realm at a time, in order, before death.
      let prev = [p.awakened, 0];
      for (const b of p.breakthroughs) {
        assert.ok(b[0] >= prev[0] && b[1] === prev[1] + 1, p.id + " breakthroughs");
        assert.ok(b[0] <= (p.died ?? years), p.id + " breaks through before death");
        prev = b;
      }
      assert.equal(p.realm, prev[1]);
      assert.equal(p.realmName, D.REALMS[p.realm][0]);
      if (p.fate === "ascended") { ascended++; assert.equal(p.realm, 9); assert.equal(p.ascended ?? p.died, p.died); }
      for (const id of p.spouseIds) { assert.ok(byId.get(id).spouseIds.includes(p.id), "symmetric marriage"); married++; }
      if (p.spouseIds.length) assert.ok(Number.isInteger(p.married));
      for (const id of p.rivalIds || []) assert.ok(byId.get(id).rivalIds.includes(p.id), "symmetric rivalry");
      if (p.mentorId) assert.ok(byId.get(p.mentorId).born < p.born, "a mentor is older than the disciple");
      for (const id of p.childIds) { assert.ok(byId.get(id).parentIds.includes(p.id), "bidirectional parent link"); children++; }
    }
  }
  assert.ok(ascended > 0 && married > 0 && children > 0 && living > 0);
});

test("descendants are born of living parents and inherit surname, bloodline, faction and generation", () => {
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const { atlas } = world(size, years, seed);
    const byId = figureMap(atlas);
    for (const p of atlas.historicalFigures.filter(p => p.parentIds.length)) {
      const [father, mother] = p.parentIds.map(id => byId.get(id));
      for (const parent of [father, mother].filter(Boolean)) {
        assert.ok(parent.born + 18 <= p.born, p.id + " parent old enough");
        assert.ok(parent.died == null || parent.died >= p.born, p.id + " parent alive at birth");
        assert.ok(parent.childIds.includes(p.id));
      }
      assert.ok(father && mother && father.spouseIds.includes(mother.id), p.id + " parents are married");
      assert.equal(p.surname, father.surname, p.id + " surname");
      assert.equal(p.faction, father.faction, p.id + " faction");
      if (father.bloodline) assert.equal(p.bloodline, father.bloodline, p.id + " bloodline");
      else if (mother.bloodline) assert.equal(p.bloodline, mother.bloodline);
      assert.equal(p.generation, father.generation + 1);
    }
  }
});

test("family trees follow houses and the dynasty from their founders through every recorded head", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const byId = figureMap(atlas);
    const houses = Object.values(atlas.factions).filter(F.isHouse);
    for (const key of ["throne", ...houses.map(f => f.key)]) {
      const tree = atlas.familyTrees.find(t => t.faction === key);
      assert.ok(tree, key + " has a family tree");
      const f = atlas.factions[key];
      const founder = byId.get(tree.founder);
      assert.equal(founder.name, f.founder);
      assert.ok(tree.heads.length >= (key === "throne" ? Math.min(2, atlas.dynasty.reigns.length) : 2) && tree.generations >= 2);
      for (let i = 1; i < tree.heads.length; i++) assert.ok(byId.get(tree.heads[i]).parentIds.includes(tree.heads[i - 1]), "each head is the child of the last");
      for (const id of tree.members) assert.ok(byId.has(id));
      for (const id of tree.heads) assert.ok(tree.members.includes(id));
      if (f.surname) for (const id of tree.heads) assert.equal(byId.get(id).surname, f.surname);
    }
    // Sovereigns are the chronicled reigns, father to son.
    const sovereigns = atlas.historicalFigures.filter(p => p.imperial && p.reign);
    assert.deepEqual(sovereigns.map(p => p.name), atlas.dynasty.reigns.map(r => r.name));
    for (const r of atlas.dynasty.reigns.slice(1)) assert.ok(sovereigns.some(p => p.crowned === r.crowned));
    // Secluded ancestors and branch founders of the registers are recorded lives of their house.
    for (const f of houses) for (const s of f.secludedAncestors) {
      const p = atlas.historicalFigures.find(q => q.faction === f.key && q.name === s.name && q.role === "Secluded ancestor");
      assert.ok(p && p.died == null && p.realm >= s.realm, s.name);
    }
    // Sect registers: each recorded master has a life, and founders open the line.
    for (const f of Object.values(atlas.factions).filter(F.isSect)) {
      const masters = atlas.historicalFigures.filter(p => p.faction === f.key && p.office);
      assert.equal(masters[0].name, f.founder);
      for (const m of masters) assert.ok(f.leadershipHistory.some(h => h.name === m.name && h.from === m.office.from), m.name);
    }
    for (const f of Object.values(atlas.factions)) for (const id of f.historicalFigures || []) assert.equal(byId.get(id).faction, f.key);
    assert.ok(locations.length);
  }
});

test("wars, coups, rebellions, lost sects, beast tides, disasters, migrations, golden ages, decline and betrayals are chronicled", () => {
  const kinds = new Set();
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const { atlas, locations } = world(size, years, seed);
    const byId = figureMap(atlas);
    const history = atlas.events.filter(e => e.history);
    assert.ok(history.length >= 12);
    for (const e of history) {
      kinds.add(e.kind);
      assert.ok(e.year >= 0 && e.year <= atlas.years && locations[e.site] && atlas.factions[e.key]);
      if (e.other) assert.ok(atlas.factions[e.other]);
      for (const id of e.figures || []) assert.ok(byId.has(id));
      assert.ok(!e.crowned && !e.text.includes("seized the vein"));
    }
  }
  for (const k of [...H.HISTORY_EVENT_KINDS, "ascension", "creation"]) assert.ok(kinds.has(k), k);
});

test("historical events change present borders, traditions, relations and settlements", () => {
  let moved = 0, traditions = 0, feuds = 0, alliances = 0, enmities = 0, settled = 0, strength = 0;
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const base = world(size, years, seed, false), full = world(size, years, seed);
    const { atlas, locations } = full;
    // Borders: every changed jurisdiction is a contested war tile, never a seat, never a fallen faction.
    for (const l of locations) {
      const before = base.locations[l.id];
      if (before.domain === l.domain) continue;
      moved++;
      assert.ok(!l.seatOf && !l.strongholdOf && l.disputed && l.contestedBy === l.borderHistory.at(-1).from, l.name);
      assert.equal(l.borderHistory.at(-1).to, l.domain);
      assert.equal(l.borderHistory[0].from, before.domain);
      assert.ok(!atlas.factions[l.domain].fell);
      assert.ok(atlas.events.some(e => e.kind === "war" && e.site === l.id && e.key === l.domain));
      assert.ok(l.unrest > before.unrest || l.unrest === 100);
    }
    for (const e of atlas.events.filter(e => e.kind === "war")) {
      const l = locations[e.site];
      assert.ok(l.borderHistory.some(b => b.year === e.year && b.to === e.key && b.from === e.other));
    }
    // Traditions follow coups.
    for (const f of Object.values(atlas.factions)) {
      const old = base.atlas.factions[f.key];
      if (f.traditionHistory) {
        traditions++;
        assert.equal(f.tradition, f.traditionHistory.at(-1).to);
        assert.equal(f.traditionHistory[0].from ?? undefined, old.tradition ?? undefined);
        assert.ok(atlas.events.some(e => e.kind === "coup" && e.key === f.key));
      }
      if (f.strength !== old.strength) strength++;
      feuds += f.feuds?.length > (old.feuds?.length || 0) ? 1 : 0;
      for (const t of f.alliances || []) {
        alliances++;
        assert.ok(atlas.factions[t.key].alliances.some(x => x.key === f.key && x.since === t.since));
        assert.ok(!(f.enmities || []).some(x => x.key === t.key), "no ally is also an enemy");
      }
      for (const t of f.enmities || []) {
        enmities++;
        assert.ok(atlas.factions[t.key].enmities.some(x => x.key === f.key));
        assert.ok(f.patron !== t.key && atlas.factions[t.key].patron !== f.key);
      }
    }
    // Settlements carry the scars and the gains.
    for (const e of atlas.events.filter(e => ["disaster", "beast_tide", "rebellion", "golden_age", "migration"].includes(e.kind))) {
      const now = locations[e.site], then = base.locations[e.site];
      if (now.prosperity !== then.prosperity || now.unrest !== then.unrest || now.population.mortal !== then.population.mortal) settled++;
    }
    for (const l of locations.filter(l => l.disasters)) assert.ok(atlas.events.some(e => e.kind === "disaster" && e.site === l.id));
    for (const l of locations.filter(l => l.migrants)) for (const m of l.migrants) assert.ok(locations[m.from] && m.count >= 0);
  }
  assert.ok(moved > 0, "borders moved");
  assert.ok(traditions > 0 && feuds > 0 && alliances > 0 && enmities > 0 && settled > 0 && strength > 0);
});

test("lost sects rise and fall on real ground while the twelve great sects endure", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const byId = figureMap(atlas);
    assert.ok(atlas.lostSects.length >= 1);
    for (const s of atlas.lostSects) {
      assert.ok(F.isSect(atlas.factions[s.mother]) && atlas.factions[s.destroyer]);
      assert.ok(s.founded < s.destroyed && s.destroyed <= atlas.years);
      assert.equal(locations[s.site].lostSect, s.id);
      assert.ok(P.MANUAL_TITLES.includes(s.manual));
      const founder = byId.get(s.founder), last = byId.get(s.lastMaster);
      assert.equal(last.died, s.destroyed);
      assert.equal(last.mentorId, founder.id);
      assert.ok(atlas.events.some(e => e.kind === "sect_founding" && e.site === s.site && e.year === s.founded));
      assert.ok(atlas.events.some(e => e.kind === "sect_destruction" && e.site === s.site && e.year === s.destroyed && e.key === s.destroyer));
      assert.ok(!atlas.factions[s.id]);
    }
    assert.equal(Object.values(atlas.factions).filter(f => f.kind === "Great sect").length, 12);
  }
});

test("monuments and tombs belong to recorded lives and sit on the map", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const byId = figureMap(atlas);
    assert.ok(atlas.monuments.length >= 3 && atlas.tombs.length >= 4);
    for (const m of atlas.monuments) {
      const p = byId.get(m.figure);
      assert.ok(p && p.monuments.includes(m.id));
      assert.ok(locations[m.site].monuments.includes(m.id));
      assert.ok(P.MONUMENT_NAMES.some(n => m.name.startsWith(n)), m.name);
      assert.ok(m.year >= 1 && m.year <= atlas.years);
      assert.ok(m.text.includes(m.name) && m.text.includes(p.name));
    }
    assert.equal(new Set(atlas.monuments.map(m => m.name)).size, atlas.monuments.length);
    for (const l of locations) for (const id of l.monuments || []) assert.ok(atlas.monuments.some(m => m.id === id && m.site === l.id));
    for (const t of atlas.tombs) {
      const p = byId.get(t.figure);
      assert.equal(p.tomb, t.id);
      assert.equal(t.year, p.died);
      assert.notEqual(p.fate, "ascended");
      assert.equal(locations[t.site].tomb, t.id);
      // Graves lie outside living halls; only a ruin (a fallen order's, or one a cult has made its lair) is both seat and grave.
      assert.ok(!locations[t.site].seatOf || locations[t.site].type === "ruin");
    }
    for (const l of locations.filter(l => l.tomb)) assert.ok(atlas.tombs.some(t => t.id === l.tomb && t.site === l.id));
  }
});

test("every ruin, the four founding-order ruins included, is tied to actual historical figures", () => {
  for (const [size, years] of CONFIGS) for (const seed of SEEDS) {
    const { atlas, locations } = world(size, years, seed);
    const byId = figureMap(atlas);
    for (const l of locations.filter(l => l.type === "ruin")) {
      assert.ok(l.historicalFigures?.length, l.name + " remembers no one");
      for (const id of l.historicalFigures) assert.ok(byId.has(id));
    }
    for (const l of locations.filter(l => l.relic)) {
      const order = atlas.factions[l.relic.owner];
      const founder = byId.get(l.historicalFigures[0]);
      assert.equal(founder.faction, order.key);
      assert.equal(founder.name, order.founder);
      const keeper = byId.get(l.relic.keeper);
      assert.equal(keeper.faction, order.key);
      assert.equal(keeper.died, l.relic.buried);
      assert.ok(l.historicalFigures.includes(keeper.id));
      assert.equal(byId.get(atlas.tombs.find(t => t.site === l.id).figure), keeper);
    }
  }
});

test("artifacts, heirlooms and lost treasures trace to their creators and an ordered chain of owners", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const byId = figureMap(atlas);
    const relics = atlas.artifactProvenance.filter(p => p.kind === "relic");
    assert.equal(relics.length, 4);
    for (const rec of atlas.artifactProvenance) {
      assert.ok(D.ARTIFACT_BY_KEY[rec.key] && rec.name === D.ARTIFACT_BY_KEY[rec.key][1]);
      const creator = byId.get(rec.creator);
      assert.ok(creator, rec.id + " creator");
      assert.ok(rec.created >= 1 && rec.created <= atlas.years);
      assert.equal(rec.owners[0].figure, creator.id);
      for (let i = 1; i < rec.owners.length; i++) assert.ok(rec.owners[i].from >= rec.owners[i - 1].from, rec.id + " ordered owners");
      for (const o of rec.owners) if (o.figure) assert.ok(byId.has(o.figure));
      assert.ok(P.ARTIFACT_PROVENANCE_NOTES.some(t => rec.note.startsWith(t.split("{creator}")[0])) && rec.note.includes(creator.name));
      if (rec.faction) assert.ok(atlas.factions[rec.faction]);
    }
    for (const l of locations.filter(l => l.relic)) {
      const rec = atlas.artifactProvenance.find(p => p.id === l.relic.provenance);
      assert.equal(rec.kind, "relic");
      assert.equal(rec.key, l.relic.key);
      assert.equal(rec.site, l.id);
      assert.equal(byId.get(rec.creator).faction, l.relic.owner);
      assert.equal(rec.owners.at(-1).how, "buried");
      assert.equal(rec.owners.at(-1).from, l.relic.buried);
      assert.equal(rec.status, "buried");
    }
    for (const f of Object.values(atlas.factions).filter(F.isHouse)) for (const key of f.heirlooms) {
      const rec = atlas.artifactProvenance.find(p => p.kind === "heirloom" && p.house === f.key && p.key === key);
      assert.ok(rec, f.name + " heirloom " + key);
      assert.equal(byId.get(rec.creator).faction, f.key);
    }
    for (const l of locations.filter(l => l.treasure)) {
      const rec = atlas.artifactProvenance.find(p => p.id === l.treasure.provenance);
      assert.ok(rec && rec.kind === "treasure" && rec.key === l.treasure.key && rec.site === l.id, l.name);
      assert.equal(rec.creator, l.treasure.creator);
      assert.ok(byId.get(l.treasure.lostBy).died != null);
      assert.ok(l.historicalFigures.includes(l.treasure.lostBy));
      assert.equal(rec.owners.at(-1).how, "lost");
    }
  }
});

test("manuals and scriptures trace to their creators and successive holders", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas } = world(size, years);
    const byId = figureMap(atlas);
    for (const rec of atlas.manualProvenance) {
      assert.ok(rec.title && byId.has(rec.creator));
      assert.equal(rec.owners[0].figure, rec.creator);
      if (rec.key) assert.ok(D.CULTIVATION_METHOD_BY_KEY[rec.key], rec.key);
      for (let i = 1; i < rec.owners.length; i++) assert.ok(rec.owners[i].from >= rec.owners[i - 1].from);
    }
    for (const f of Object.values(atlas.factions).filter(F.isHouse)) f.manuals.forEach((k, i) => {
      const rec = atlas.manualProvenance.find(m => m.faction === f.key && m.key === k);
      assert.ok(rec, f.name + " manual");
      assert.equal(rec.title, f.manualTitles[i]);
      assert.equal(byId.get(rec.creator).name, f.founder);
    });
    for (const f of Object.values(atlas.factions).filter(F.isSect)) for (const t of f.teachingLineages) {
      const rec = atlas.manualProvenance.find(m => m.faction === f.key && m.key === t.method && m.title.startsWith(t.name));
      assert.ok(rec, f.name + " " + t.name);
      assert.equal(byId.get(rec.creator).name, t.founder);
    }
    for (const s of atlas.lostSects) assert.ok(atlas.manualProvenance.some(m => m.title === s.manual && m.creator === s.founder));
    assert.ok(atlas.manualProvenance.some(m => m.faction === "throne"));
  }
});

test("recovering a sealed relic adds the finder to its provenance once", () => {
  const c = heir(), site = c.world.locations.find(l => l.relic && !c.artifacts.includes(l.relic.key));
  const rec = () => c.world.atlas.artifactProvenance.find(p => p.id === site.relic.provenance);
  const before = rec().owners.length;
  c.location = site.id;
  E.recoverRelic(c);
  assert.equal(rec().owners.length, before, "a sealed vault records nothing");
  Object.assign(c, { age: 30, realm: 3, awakened: true });
  E.recoverRelic(c);
  const owners = rec().owners;
  assert.equal(owners.length, before + 1);
  assert.deepEqual({ ...owners.at(-1) }, { figure: null, name: c.name, from: c.world.atlas.years + (c.world.year || 0), to: null, how: "recovered", player: true });
  assert.equal(owners.at(-2).how, "buried");
  assert.equal(owners.at(-2).to, owners.at(-1).from);
  assert.equal(rec().status, "recovered");
  const saved = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(911));
  E.recoverRelic(saved);
  const again = saved.world.atlas.artifactProvenance.find(p => p.id === site.relic.provenance);
  assert.equal(again.owners.filter(o => o.player).length, 1);
});

test("houses and the dynasty link their ancestral records, estates and tablets to recorded lives", () => {
  const c = heir("noble", "house_bai");
  const a = c.world.atlas, f = a.factions.house_bai;
  const byId = figureMap(a);
  const founder = byId.get(f.lineage[0].figureId);
  assert.ok(founder && founder.name === f.founder && founder.faction === f.key);
  assert.equal(c.origin.founderFigure, founder.id);
  assert.ok(c.origin.figures.length && c.origin.figures.every(id => byId.get(id).faction === f.key));
  assert.equal(c.clan.ancestralTablets[0].figureId, founder.id);
  assert.equal(c.familyTree.nodes.find(n => n.id === f.lineage[0].id).figureId, founder.id);
  for (const row of f.lineage.filter(r => r.figureId)) assert.equal(byId.get(row.figureId).faction, f.key);
  const royal = heir("imperial_heir", undefined, { size: "small", years: 5000, seed: 789 });
  const throne = royal.world.atlas.factions.throne;
  const figs = figureMap(royal.world.atlas);
  assert.equal(figs.get(throne.lineage[0].figureId).role, "God Emperor");
  const crowned = throne.lineage.filter(r => r.crowned);
  assert.ok(crowned.length > 1);
  for (const r of crowned) assert.equal(figs.get(r.figureId).crowned, r.crowned);
});

test("location and faction history rows describe figures, monuments, tombs and provenance", () => {
  const { atlas, locations } = world("standard", 5000);
  const relic = locations.find(l => l.relic);
  const rows = H.locationHistoryRows(atlas, relic).map(r => r[0]);
  assert.ok(rows.includes("Ruin of") && rows.includes("Relic provenance") && rows.includes("Tomb"));
  const monument = locations.find(l => l.monuments?.length);
  assert.ok(H.locationHistoryRows(atlas, monument).some(r => r[0] === "Monument"));
  const war = locations.find(l => l.borderHistory);
  assert.ok(H.locationHistoryRows(atlas, war).some(r => r[0] === "Border"));
  const sections = new Map(H.factionHistorySections(atlas, "house_bai", "Lin"));
  for (const title of ["Recorded lives", "Family tree", "Artifact provenance", "Manual provenance"]) assert.ok(sections.has(title), title);
  const overview = new Map(H.factionHistorySections(atlas, null, "Lin"));
  for (const title of ["Recorded lives", "Monuments", "Tombs", "Artifact provenance", "Manual provenance", "Lost sects"]) assert.ok(overview.has(title), title);
  const sovereign = atlas.historicalFigures.find(p => p.role === "Sovereign");
  assert.ok(H.figureLabel(atlas, sovereign, "Lin").startsWith("Lin " + sovereign.name));
  assert.ok(H.figureLines(atlas, sovereign, "Lin").some(r => r[0] === "Parents"));
});

// Strip the Phase 4 layer, as if the atlas were saved before it existed.
function phase3Atlas(w) {
  const save = clone(w);
  const a = save.atlas;
  for (const key of ["historicalFigures", "familyTrees", "monuments", "tombs", "lostSects", "artifactProvenance", "manualProvenance", "historyStats", "historyVersion", "historyLegacy"]) delete a[key];
  a.events = a.events.filter(e => !e.history);
  for (const l of save.locations) {
    for (const key of ["monuments", "tomb", "historicalFigures", "lostSect"]) delete l[key];
    if (l.relic) for (const key of ["provenance", "creator", "keeper"]) delete l.relic[key];
    if (l.treasure) for (const key of ["provenance", "creator", "lostBy"]) delete l.treasure[key];
  }
  for (const f of Object.values(a.factions)) delete f.historicalFigures;
  return save;
}

test("a legacy atlas backfills lives, trees, monuments, tombs and provenance without moving sites or rewriting history", () => {
  for (const [size, years] of CONFIGS) {
    const legacy = phase3Atlas(world(size, years, 2024));
    const pristine = JSON.stringify(legacy);
    const before = legacy.locations.map(l => [l.id, l.name, l.type, l.domain, l.terrain, l.q, l.r, l.prosperity, l.unrest, l.seatOf ?? null].join("|"));
    const factions = JSON.stringify(Object.values(legacy.atlas.factions).map(f => [f.key, f.strength, f.tradition ?? null, f.feuds ?? null, f.alliances ?? null]));
    const history = JSON.stringify(legacy.atlas.events);
    const c = { name: "Old Soul", age: 40, location: 7, world: legacy };
    W.ensureWorld(c, new E.RNG(5));
    const a = c.world.atlas;
    assert.equal(c.location, 7);
    assert.deepEqual(c.world.locations.map(l => [l.id, l.name, l.type, l.domain, l.terrain, l.q, l.r, l.prosperity, l.unrest, l.seatOf ?? null].join("|")), before);
    assert.equal(JSON.stringify(Object.values(a.factions).map(f => [f.key, f.strength, f.tradition ?? null, f.feuds ?? null, f.alliances ?? null])), factions);
    assert.equal(JSON.stringify(a.events), history, "legacy backfill writes no chronicle entry");
    assert.equal(a.historyVersion, H.HISTORY_VERSION);
    assert.ok(a.historyLegacy);
    assert.ok(a.historicalFigures.length >= 100 && a.familyTrees.length && a.monuments.length && a.tombs.length);
    assert.ok(a.artifactProvenance.some(p => p.kind === "relic") && a.manualProvenance.length);
    for (const l of c.world.locations.filter(l => l.type === "ruin")) assert.ok(l.historicalFigures?.length, l.name);
    for (const l of c.world.locations.filter(l => l.relic)) assert.ok(a.artifactProvenance.some(p => p.id === l.relic.provenance));
    checkDrySites(c.world);
    // Idempotent, and the same save backfills to the same history every time.
    const snapshot = JSON.stringify(c.world);
    W.ensureWorld(c, new E.RNG(6));
    assert.equal(JSON.stringify(c.world), snapshot);
    const again = { name: "Old Soul", age: 40, location: 7, world: JSON.parse(pristine) };
    W.ensureWorld(again, new E.RNG(99));
    assert.equal(JSON.stringify(again.world), snapshot);
  }
  // A pre-history world in legacy mode keeps every border and strength it had.
  const base = world("standard", 5000, 1, false);
  const backfilled = H.simulateHistory(clone(base), { legacy: true });
  assert.deepEqual(backfilled.locations.map(l => l.domain), base.locations.map(l => l.domain));
  assert.deepEqual(backfilled.atlas.events, base.atlas.events);
  assert.deepEqual(Object.values(backfilled.atlas.factions).map(f => f.strength), Object.values(base.atlas.factions).map(f => f.strength));
});

test("a migrated save keeps its history and the relic chain through reloads", () => {
  const c = heir();
  const saved = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(3));
  assert.deepEqual(saved.world.atlas.historicalFigures, c.world.atlas.historicalFigures);
  assert.deepEqual(saved.world.atlas.events.filter(e => e.history), c.world.atlas.events.filter(e => e.history));
  assert.deepEqual(saved.world.atlas.artifactProvenance, c.world.atlas.artifactProvenance);
  assert.equal(saved.world.atlas.historyVersion, H.HISTORY_VERSION);
});

test("generation with history stays fast on a vast ten-thousand-year continent", () => {
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    W.generateWorld(new E.RNG(500 + i), { size: "vast", years: 10000 });
    best = Math.min(best, performance.now() - t);
  }
  assert.ok(best < 1500, "best of five took " + best.toFixed(0) + "ms");
});

test("border conquests apply chronologically and match each tile's final domain", () => {
  for (const [size, years] of [["small", 10000], ["standard", 5000]]) for (const seed of [1, 2, 3, 4]) {
    const { locations } = world(size, years, seed);
    for (const l of locations) {
      if (!l.borderHistory?.length) continue;
      for (let i = 1; i < l.borderHistory.length; i++) {
        assert.ok(l.borderHistory[i].year > l.borderHistory[i - 1].year, `${l.name} borderHistory out of order`);
        assert.equal(l.borderHistory[i].from, l.borderHistory[i - 1].to, `${l.name} discontinuous conquest`);
      }
      assert.equal(l.domain, l.borderHistory.at(-1).to, `${l.name} final domain mismatches latest conquest`);
    }
  }
});

test("artifact and manual provenance never transfer to a figure after death and close prior holders", () => {
  for (const [size, years] of [["small", 10000], ["standard", 5000]]) for (const seed of [1, 2, 4]) {
    const { atlas } = world(size, years, seed);
    const byId = figureMap(atlas);
    for (const rec of [...atlas.artifactProvenance, ...atlas.manualProvenance]) {
      for (let i = 0; i < rec.owners.length; i++) {
        const o = rec.owners[i];
        if (o.figure) {
          const p = byId.get(o.figure);
          assert.ok(p, `${rec.id} missing figure ${o.figure}`);
          if (p.died != null) assert.ok(o.from <= p.died, `${rec.id} posthumous transfer to ${p.name}: ${o.from} > ${p.died}`);
        }
        if (i + 1 < rec.owners.length) {
          assert.notEqual(o.to, null, `${rec.id} holder ${i} left open before next holder`);
        }
      }
    }
  }
});

test("legacy backfill closes buried relic entry at the recorded recovery year", () => {
  const c = heir("imperial_heir", undefined, { size: "small", years: 1000, seed: 789 });
  const site = c.world.locations.find(l => l.relic);
  const recYear = c.world.atlas.years + 42;
  site.relic.foundBy = c.name;
  site.relic.foundYear = recYear;
  delete c.world.atlas.historyVersion;
  delete c.world.atlas.artifactProvenance;
  delete c.world.atlas.historicalFigures;
  H.simulateHistory(c.world, { legacy: true });
  const rec = c.world.atlas.artifactProvenance.find(p => p.id === site.relic.provenance);
  const buried = rec.owners.find(o => o.how === "buried");
  const recovered = rec.owners.find(o => o.how === "recovered");
  assert.equal(buried.to, recYear);
  assert.equal(recovered.from, recYear);
});

test("linked lineage ancestors and family tree nodes match historical figure birth years", () => {
  const royal = heir("imperial_heir", undefined, { size: "small", years: 5000, seed: 789 });
  const throne = royal.world.atlas.factions.throne;
  const byId = figureMap(royal.world.atlas);
  for (const row of throne.lineage.filter(r => r.figureId)) {
    const fig = byId.get(row.figureId);
    assert.equal(row.birthYear, fig.born, `${row.id} (${row.figureId}) birthYear mismatch`);
    const node = royal.familyTree.nodes.find(n => n.id === row.id);
    if (node) assert.equal(node.birthYear, fig.born, `tree node ${node.id} birthYear mismatch`);
  }
});
