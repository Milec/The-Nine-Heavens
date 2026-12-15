import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/data.js";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as P from "../web/world-prose.js";
import * as F from "../web/factions.js";

const CONFIGS = [["small", 1000], ["standard", 5000], ["vast", 10000]];
const worlds = new Map();
const world = (size, years, seed = 345) => {
  const key = [size, years, seed].join("|");
  if (!worlds.has(key)) worlds.set(key, W.generateWorld(new E.RNG(seed), { size, years }));
  return worlds.get(key);
};
const born = (backgroundKey = "noble", houseKey, worldConfig = { size: "small", years: 1000, seed: 789 }) =>
  L.bornCharacter(new E.RNG(210), "Lin Yun", "male", { backgroundKey, houseKey, worldConfig });
const methodKey = k => !!D.CULTIVATION_METHOD_BY_KEY[k];
const PHASE3_KINDS = [...F.GUILD_KINDS, ...F.MINOR_KINDS, F.DISPOSSESSED_KIND];

test("Phase 3 factions are deterministic, differ by seed and leave Phase 1 counts intact", () => {
  for (const [size, years] of CONFIGS) {
    const a = W.generateWorld(new E.RNG(77), { size, years });
    const b = W.generateWorld(new E.RNG(77), { size, years });
    assert.deepEqual(a.atlas.dynasty, b.atlas.dynasty);
    assert.deepEqual(a.atlas.factions, b.atlas.factions);
    assert.notDeepEqual(a.atlas.factions, W.generateWorld(new E.RNG(78), { size, years }).atlas.factions);
    assert.equal(a.atlas.factionsVersion, F.FACTIONS_VERSION);
    const all = Object.values(a.atlas.factions);
    const count = kind => all.filter(f => f.kind === kind).length;
    assert.equal(count("Great sect"), 12);
    assert.equal(count("Great house"), 5);
    assert.equal(count("Independent"), 4);
    assert.equal(count("Overseas realm"), 4);
    assert.equal(count("Ancient order"), 4);
    assert.equal(new Set(a.locations.filter(l => l.relic).map(l => l.relic.key)).size, 4);
  }
});

test("the dynasty's reigns follow the chronicled coronations and its apparatus is mapped to the land", () => {
  let disputes = 0;
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const d = atlas.dynasty;
    const crowns = atlas.events.filter(e => e.crowned);
    assert.equal(d.reigns.length, crowns.length + 1);
    assert.equal(d.reigns[0].name, atlas.factions.throne.founder);
    assert.equal(d.reigns[0].parentIndex, null);
    crowns.forEach((e, i) => {
      const r = d.reigns[i + 1];
      assert.equal(r.name, e.crowned);
      assert.equal(r.startYear, e.year);
      assert.equal(r.parentIndex, i);
      assert.equal(d.reigns[i].endYear, e.year);
      assert.ok(d.reigns[i].fate);
    });
    assert.equal(d.reigns.at(-1).endYear, null);
    assert.equal(new Set(d.reigns.map(r => r.eraName)).size, d.reigns.length);
    for (const r of d.reigns) assert.ok(P.REIGN_ERA_PREFIXES.some(p => r.eraName.startsWith(p)));
    for (const x of d.disputes) {
      const e = crowns.find(c => c.year === x.year);
      assert.ok(e, "a dispute attends a coronation");
      assert.ok(x.claimants.includes(e.crowned) && x.claimants.length >= 2 && x.outcome);
    }
    disputes += d.disputes.length;
    if (crowns.length) assert.ok(d.disputes.length >= 1);
    assert.ok(d.cadetBranches.length >= 2);
    for (const b of d.cadetBranches) {
      const prov = atlas.provinces[b.fief];
      assert.ok(prov && b.fief !== 0);
      assert.equal(b.seat, prov.seat);
    }
    const governed = atlas.provinces.filter(p => p.seat != null);
    assert.deepEqual(d.governors.map(g => g.province), governed.map(p => p.id));
    for (const g of d.governors) {
      assert.equal(g.seat, atlas.provinces[g.province].seat);
      if (g.house) assert.ok(atlas.factions[g.house] || d.cadetBranches.some(b => b.key === g.house));
    }
    assert.equal(d.armies[0].station, atlas.factions.throne.seat);
    for (const b of d.armies) {
      const post = locations[b.station];
      assert.ok(post.id === atlas.factions.throne.seat || post.garrisonOf === "throne", b.name);
      assert.ok(b.troops > 0 && b.commander);
    }
    assert.ok(d.tributaries.length && d.protectorates.length);
    for (const t of d.tributaries) assert.equal(atlas.factions[t.key].tributaryOf, "throne");
    for (const p of d.protectorates) assert.equal(atlas.factions[p.key].protectorateOf, "throne");
    assert.ok(d.inheritedArts.some(x => x.type === "method") && d.inheritedArts.some(x => x.type === "technique"));
    for (const x of d.inheritedArts) assert.ok(x.type === "method" ? methodKey(x.key) : D.TECHNIQUES[x.key], x.key);
    assert.deepEqual(atlas.factions.throne.inheritedArts, d.inheritedArts.map(x => x.key));
  }
  assert.ok(disputes > 0);
});

test("noble houses carry blood, treasures, lands and symmetric ties and feuds", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const houses = Object.values(atlas.factions).filter(F.isHouse);
    const byKey = k => atlas.factions[k];
    for (const f of houses) {
      assert.ok(f.bloodline === null || D.BLOODLINES.some(b => b.key === f.bloodline), f.name);
      assert.ok(f.physique === null || D.PHYSIQUES.some(p => p[0] === f.physique), f.name);
      assert.ok(f.manuals.length && f.manuals.every(methodKey));
      assert.ok(f.heirlooms.length && f.heirlooms.every(k => D.ARTIFACT_BY_KEY[k]));
      assert.ok(P.HOUSE_SPECIALTIES.includes(f.specialty));
      assert.ok(typeof f.ambition === "string" && f.ambition);
      assert.ok(f.lands.includes(f.seat) && f.lands.every(id => locations[id]));
      for (const id of f.lands) if (id !== f.seat && !locations[id].strongholdOf) assert.equal(locations[id].domain, f.key);
      for (const b of f.collateralBranches) assert.ok(locations[b.site] && b.founded > f.founded);
      for (const v of f.vassals) assert.ok(locations[v.site] && (!v.key || byKey(v.key).patron === f.key));
      for (const s of f.secludedAncestors) assert.ok(s.realm >= 5 && s.secludedSince <= atlas.years);
      for (const t of f.marriageTies) {
        assert.ok(byKey(t.house).marriageTies.some(o => o.house === f.key && o.since === t.since), "symmetric tie");
        assert.ok(!f.feuds.some(o => o.house === t.house), "no tie is also a feud");
      }
      for (const t of f.feuds) {
        const other = byKey(t.house).feuds.find(o => o.house === f.key);
        assert.ok(other && other.since === t.since && other.cause === t.cause && t.cause, "symmetric feud");
      }
      if (f.kind === "Great house") {
        assert.ok(f.bloodline && f.physique);
        assert.ok(f.marriageTies.length && f.feuds.length && f.secludedAncestors.length);
        assert.equal(f.heirlooms.length, 2);
      }
    }
    // Recorded vein seizures between houses become standing feuds, save between a
    // sworn vassal and its patron, whose oath outlasts the quarrel.
    for (const e of atlas.events.filter(e => e.text.includes("seized the vein"))) {
      const x = byKey(e.key), y = byKey(e.other);
      if (!F.isHouse(x) || !F.isHouse(y)) continue;
      const sworn = x.patron === y.key || y.patron === x.key;
      assert.equal(x.feuds.some(t => t.house === y.key), !sworn);
    }
  }
});

test("fallen orders and dispossessed houses are preserved with heirlooms and claims", () => {
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const exiles = Object.values(atlas.factions).filter(f => f.kind === F.DISPOSSESSED_KIND);
    assert.equal(exiles.length, size === "small" ? 1 : 2);
    for (const f of exiles) {
      assert.ok(f.dispossessed && f.dispossessedYear > f.founded && f.dispossessedYear <= atlas.years);
      assert.equal(f.exileSite, f.seat);
      assert.notEqual(f.formerSeat, f.seat);
      assert.equal(locations[f.formerSeat].name, f.formerSeatName);
      assert.ok(D.ARTIFACT_BY_KEY[f.heirloom] && f.claim);
      assert.ok(!f.fell);
      assert.ok(atlas.events.some(e => e.key === f.key && e.year === f.dispossessedYear && e.site === f.formerSeat));
      if (atlas.factions[f.usurper] && F.isHouse(atlas.factions[f.usurper]))
        assert.ok(f.feuds.some(t => t.house === f.usurper));
    }
    const orders = Object.values(atlas.factions).filter(f => f.kind === "Ancient order");
    for (const f of orders) {
      assert.ok(f.fell);
      assert.equal(locations[f.ruinSite].relic.owner, f.key);
      assert.equal(f.heirloom, locations[f.ruinSite].relic.key);
    }
    assert.deepEqual(atlas.fallenHouses.map(h => h.key).sort(), [...orders, ...exiles].map(f => f.key).sort());
  }
});

test("great and lesser sects have founders, lineages, disciples, resources, branches and schisms", () => {
  let schisms = 0;
  for (const [size, years] of CONFIGS) {
    const { atlas, locations } = world(size, years);
    const sects = Object.values(atlas.factions).filter(F.isSect);
    assert.equal(sects.filter(f => f.kind === "Great sect").length, 12);
    assert.ok(sects.some(f => f.kind === "Lesser sect"));
    for (const f of sects) {
      const great = f.kind === "Great sect";
      assert.equal(f.founders[0].name, f.founder);
      assert.ok(great ? f.founders.length === 2 : f.founders.length === 1);
      assert.ok(f.tradition && f.recruitment);
      const lh = f.leadershipHistory;
      assert.equal(lh[0].from, f.founded);
      assert.equal(lh.at(-1).to, null);
      for (let i = 1; i < lh.length; i++) assert.equal(lh[i].from, lh[i - 1].to);
      for (const t of f.teachingLineages) {
        assert.ok(methodKey(t.method), t.method);
        assert.ok(t.arts.every(k => D.TECHNIQUES[k]), t.arts.join());
      }
      if (great) assert.equal(f.teachingLineages[0].method, D.SECT_METHODS[f.key].starter);
      const { core, inner, outer } = f.disciples;
      assert.ok(core > 0 && inner > core && outer > inner);
      if (great) assert.ok(f.hiddenElders.length >= 1);
      assert.ok(f.resources.spiritVeins === f.resources.veinSites.length && f.resources.treasury > 0 && f.resources.specialty);
      for (const id of f.resources.veinSites) assert.ok(locations[id].vein >= 3);
      for (const b of f.branches) {
        const l = locations[b.site];
        assert.ok(b.site !== f.seat && W.isSettlement(l) && !l.seatOf);
      }
      if (great) assert.ok(f.branches.length >= 1);
      for (const s of f.schisms) {
        schisms++;
        assert.ok(s.year > f.founded && s.year <= atlas.years);
        assert.ok(P.SECT_SCHISM_CAUSES.includes(s.cause));
        assert.ok(s.splinter.name);
        if (s.splinter.key) assert.equal(atlas.factions[s.splinter.key].splinterOf, f.key);
        assert.ok(atlas.events.some(e => e.key === f.key && e.year === s.year && e.text.includes("schism")));
      }
    }
  }
  assert.ok(schisms > 0);
});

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

test("guilds and additional factions are seated on their own dry, road-linked tiles", () => {
  for (const [size, years] of CONFIGS) {
    for (const seed of [1, 2, 345]) {
      const w = world(size, years, seed);
      const { atlas, locations } = w;
      const all = Object.values(atlas.factions);
      for (const kind of [...F.GUILD_KINDS, ...F.MINOR_KINDS]) assert.ok(all.some(f => f.kind === kind), kind);
      assert.equal(all.filter(f => F.GUILD_KINDS.includes(f.kind)).length, P.GUILD_TEMPLATES.length);
      assert.equal(all.filter(f => F.MINOR_KINDS.includes(f.kind)).length, P.MINOR_FACTION_TEMPLATES.length);
      const seats = new Set();
      for (const f of all) {
        assert.equal(locations[f.seat].seatOf, f.key, f.name);
        assert.ok(!seats.has(f.seat), f.name + " shares a seat");
        seats.add(f.seat);
      }
      for (const f of all.filter(f => PHASE3_KINDS.includes(f.kind))) {
        const l = locations[f.seat];
        assert.ok(!l.isIsland && !l.relic && !l.sectKey);
        assert.notEqual(l.terrain, "wetlands");
        assert.ok(f.founder && f.founded >= 1 && f.founded <= atlas.years && f.strength > 0);
      }
      for (const t of P.GUILD_TEMPLATES) assert.ok(all.some(f => f.cn === t.cn && f.kind === t.kind && f.specialty === t.specialty));
      for (const t of P.MINOR_FACTION_TEMPLATES) assert.ok(all.some(f => f.name === t.name && f.kind === t.kind && f.ethos === t.ethos));
      checkDrySites(w);
      // Every mainland settlement, the new seats included, is on the capital's road network.
      const reach = new Set([0]);
      for (const id of reach) for (const n of locations[id].roadLinks) if (!locations[n].isIsland) reach.add(n);
      for (const l of locations) if (W.isSettlement(l) && !l.isIsland) assert.ok(reach.has(l.id), l.name + " has no road");
      for (const [x, y] of atlas.routes.roads) {
        assert.equal(W.hexDistance(locations[x], locations[y]), 1);
        assert.ok(locations[x].roadLinks.includes(y) && locations[y].roadLinks.includes(x));
        assert.ok(locations[x].terrain !== "wetlands" && locations[y].terrain !== "wetlands");
      }
      let year = 0;
      for (const e of atlas.events) {
        assert.ok(e.year >= year && e.year <= atlas.years && atlas.factions[e.key] && locations[e.site]);
        if (e.other) assert.ok(atlas.factions[e.other]);
        year = e.year;
      }
    }
  }
});

test("every living faction has residents, retainers carry faction titles and the court sees the dynasty", () => {
  const c = born("imperial_heir");
  const { atlas, npcs } = c.world;
  for (const f of Object.values(atlas.factions)) {
    if (f.fell || f.key === "throne") continue;
    assert.ok(npcs.some(n => n.alive && [n.clanKey, n.localFaction, n.sectKey].includes(f.key)), f.name);
  }
  for (const f of Object.values(atlas.factions).filter(F.isRetainerFaction)) {
    const members = npcs.filter(n => n.localFaction === f.key);
    assert.equal(members.length, 2 + Math.floor(f.strength / 30));
    assert.equal(members[0].title, F.retainerTitle(f, true));
    assert.ok(members.every(n => n.home === f.seat));
    assert.ok(c.world.factionsSeeded.includes(f.key));
  }
  for (const f of Object.values(atlas.factions).filter(f => f.kind === F.DISPOSSESSED_KIND))
    assert.ok(npcs.some(n => n.clanKey === f.key && n.clanRank === 4), f.name);
  assert.equal(new Set(npcs.map(n => n.nid)).size, npcs.length);
  // Residents are drawn from each faction's own stream: the same world seeds the same people.
  const again = born("imperial_heir");
  for (const f of Object.values(atlas.factions).filter(F.isRetainerFaction))
    assert.deepEqual(again.world.npcs.filter(n => n.localFaction === f.key).map(n => n.name), npcs.filter(n => n.localFaction === f.key).map(n => n.name));
  const empire = E.ensureEmpire(c);
  assert.equal(empire.chronicle.reigns, atlas.dynasty.reigns.length);
  assert.deepEqual(empire.chronicle.inheritedArts, atlas.dynasty.inheritedArts.map(x => x.key));
  assert.equal(empire.chronicle.banners.length, atlas.dynasty.armies.length);
  assert.equal(empire.chronicle.governors.length, atlas.dynasty.governors.length);
  const sects = E.ensureSectWorld(c);
  for (const [key] of D.SECTS) {
    assert.deepEqual(sects[key].resources, atlas.factions[key].resources);
    assert.equal(sects[key].schisms.length, atlas.factions[key].schisms.length);
    assert.equal(sects[key].hiddenElders, atlas.factions[key].hiddenElders.length);
  }
});

test("a retainer who dies of old age is replaced from the same faction", () => {
  const c = born("peasant");
  const f = Object.values(c.world.atlas.factions).find(F.isRetainerFaction);
  const count = () => c.world.npcs.filter(n => n.alive && n.localFaction === f.key).length;
  const before = count();
  const victim = c.world.npcs.find(n => n.alive && n.localFaction === f.key && n.title === F.retainerTitle(f, true));
  victim.age = victim.maxAge + 1;
  E.agePopulation(c, new E.RNG(5));
  assert.equal(victim.alive, false);
  assert.equal(count(), before);
  assert.ok(c.world.npcs.some(n => n.alive && n.localFaction === f.key && n.title === F.retainerTitle(f, true)));
});

test("houses pass bloodline, heirlooms, ties and dispossession into a life born of them", () => {
  const c = born("noble", "house_bai");
  const f = c.world.atlas.factions.house_bai;
  assert.equal(c.origin.bloodline, f.bloodline);
  assert.equal(c.origin.physique, f.physique);
  assert.deepEqual(c.clan.heirlooms, f.heirlooms);
  const founder = f.lineage[0];
  assert.ok(founder);
  for (const t of f.feuds) if (c.clan.rivalClans[t.house] && t.house !== c.origin.patron)
    assert.equal(c.clan.rivalClans[t.house].status, "feud");
  for (const t of f.marriageTies) {
    const h = c.clan.rivalClans[t.house];
    if (h && !f.feuds.some(x => x.house === t.house)) assert.equal(h.status, "allied");
  }
  const exile = Object.values(c.world.atlas.factions).find(f => f.kind === F.DISPOSSESSED_KIND);
  const heir = born("fallen", exile.key);
  assert.equal(heir.origin.key, exile.key);
  assert.equal(heir.origin.condition, "Dispossessed");
  assert.equal(heir.location, exile.seat);
  assert.equal(heir.origin.formerSeat, exile.formerSeat);
  assert.deepEqual(heir.clan.heirlooms, [exile.heirloom]);
  assert.equal(heir.clan.claim.seat, exile.formerSeat);
  assert.ok(heir.clan.wealth < c.clan.wealth);
});

test("dossiers describe the dynasty, houses, sects and minor factions", () => {
  const w = world("standard", 5000);
  const rows = f => F.factionDossier(w, f).map(r => r[0]);
  assert.ok(rows(w.atlas.factions.throne).includes("Reigns"));
  assert.ok(rows(w.atlas.factions.throne).includes("Imperial Banners"));
  assert.ok(rows(w.atlas.factions.house_bai).includes("Bloodline"));
  assert.ok(rows(w.atlas.factions.azure).includes("Disciples"));
  const exile = Object.values(w.atlas.factions).find(f => f.dispossessed);
  assert.ok(rows(exile).includes("Dispossessed"));
  const beast = Object.values(w.atlas.factions).find(f => f.kind === "Beast kingdom");
  assert.ok(rows(beast).includes("Territory"));
  const order = Object.values(w.atlas.factions).find(f => f.kind === "Ancient order");
  assert.ok(rows(order).includes("Lost relic"));
});

// Strip the Phase 3 layer from a populated save, as if it were written before Phase 3.
function phase2Save(c) {
  const save = JSON.parse(JSON.stringify(c));
  const a = save.world.atlas;
  const added = Object.values(a.factions).filter(f => PHASE3_KINDS.includes(f.kind)).map(f => f.key);
  for (const k of added) { save.world.locations[a.factions[k].seat].seatOf = undefined; delete a.factions[k]; }
  for (const l of save.world.locations) if (l.seatOf === undefined) delete l.seatOf;
  a.events = a.events.filter(e => a.factions[e.key] && (!e.other || a.factions[e.other]));
  for (const key of ["factionsVersion", "factionsLegacy", "dynasty", "fallenHouses"]) delete a[key];
  save.world.npcs = save.world.npcs.filter(n => !added.includes(n.localFaction) && !added.includes(n.clanKey));
  delete save.world.factionsSeeded;
  // A lazy birth serialized directly never records npcHousesSeeded: the flag is set
  // while its people are drawn, after JSON.stringify has listed the world's keys.
  assert.equal(save.world.npcHousesSeeded, undefined, "genuine lazy save lacks the seeded flag");
  return { save, added };
}

test("migrating a Phase 2 save seats and peoples the new factions once, deterministically", () => {
  const c = born("peasant", undefined, { size: "standard", years: 5000, seed: 790 });
  const { save, added } = phase2Save(c);
  const pristine = JSON.stringify(save);
  const before = save.world.npcs.map(n => n.nid + "|" + n.name);
  const history = save.world.atlas.events.map(e => e.year + "|" + e.text);
  E.migrateSave(save, new E.RNG(1));
  const a = save.world.atlas, npcs = save.world.npcs;
  assert.equal(a.factionsVersion, F.FACTIONS_VERSION);
  assert.ok(a.factionsLegacy);
  assert.ok(a.dynasty && a.fallenHouses.length);
  assert.deepEqual(a.events.map(e => e.year + "|" + e.text), history, "legacy backfill rewrites no history");
  const restored = Object.values(a.factions).filter(f => PHASE3_KINDS.includes(f.kind));
  assert.equal(restored.length, added.length);
  for (const f of Object.values(a.factions)) {
    assert.equal(save.world.locations[f.seat].seatOf, f.key);
    if (f.fell || f.key === "throne") continue;
    assert.ok(npcs.some(n => n.alive && [n.clanKey, n.localFaction, n.sectKey].includes(f.key)), f.name);
  }
  checkDrySites(save.world);
  const byNid = new Map(npcs.map(n => [n.nid, n]));
  for (const key of before) {
    const nid = Number(key.split("|")[0]);
    assert.equal(byNid.get(nid)?.name, key.slice(key.indexOf("|") + 1));
  }
  assert.equal(new Set(npcs.map(n => n.nid)).size, npcs.length);
  const seeded = () => save.world.npcs.filter(n => restored.some(f => [n.localFaction, n.clanKey].includes(f.key))).map(n => n.nid + "|" + n.name);
  const first = seeded();
  E.migrateSave(save, new E.RNG(2));
  E.migrateSave(save, new E.RNG(3));
  assert.deepEqual(seeded(), first, "repeated loads add no one");
  for (const kind of [...F.GUILD_KINDS, ...F.MINOR_KINDS]) for (const f of restored.filter(f => f.kind === kind))
    assert.ok(npcs.some(n => n.alive && n.localFaction === f.key), f.key + " gains residents");
  assert.ok(restored.some(f => F.GUILD_KINDS.includes(f.kind)) && restored.some(f => F.MINOR_KINDS.includes(f.kind)));
  assert.equal(new Set(save.world.npcs.map(n => n.nid)).size, save.world.npcs.length, "no duplicate nids after repeated loads");
  // A round trip through JSON between loads keeps the same people and IDs.
  const reloaded = JSON.parse(JSON.stringify(save));
  E.migrateSave(reloaded, new E.RNG(4));
  assert.deepEqual(reloaded.world.npcs.map(n => n.nid + "|" + n.name), save.world.npcs.map(n => n.nid + "|" + n.name));
  const again = JSON.parse(pristine);
  E.migrateSave(again, new E.RNG(99));
  assert.deepEqual(again.world.atlas.dynasty, a.dynasty);
  assert.deepEqual(Object.keys(again.world.atlas.factions), Object.keys(a.factions));
  assert.deepEqual(again.world.npcs.filter(n => restored.some(f => [n.localFaction, n.clanKey].includes(f.key))).map(n => n.nid + "|" + n.name), first);
});

test("a legacy atlas backfill is idempotent and keeps existing sites", () => {
  const generated = W.generateWorld(new E.RNG(2024), { size: "standard", years: 5000 });
  const legacy = JSON.parse(JSON.stringify(generated));
  const a = legacy.atlas;
  for (const f of Object.values(a.factions).filter(f => PHASE3_KINDS.includes(f.kind))) { delete legacy.locations[f.seat].seatOf; delete a.factions[f.key]; }
  a.events = a.events.filter(e => a.factions[e.key] && (!e.other || a.factions[e.other]));
  for (const key of ["factionsVersion", "factionsLegacy", "dynasty", "fallenHouses"]) delete a[key];
  const before = legacy.locations.map(l => [l.id, l.name, l.type, l.domain, l.seatOf ?? null].join("|"));
  const c = { name: "Old Soul", age: 40, location: 7, world: legacy };
  W.ensureWorld(c, new E.RNG(5));
  assert.equal(c.location, 7);
  for (const [i, row] of before.entries()) {
    const l = c.world.locations[i];
    const [id, name, type, domain, seatOf] = row.split("|");
    assert.deepEqual([String(l.id), l.name, l.type, l.domain], [id, name, type, domain]);
    if (seatOf) assert.equal(l.seatOf, seatOf);
  }
  assert.ok(c.world.atlas.dynasty);
  const snapshot = JSON.stringify(c.world);
  W.ensureWorld(c, new E.RNG(6));
  assert.equal(JSON.stringify(c.world), snapshot);
  checkDrySites(c.world);
});

test("no lesser house starts in a feud with its own patron", () => {
  for (const [size, years] of CONFIGS) for (const seed of [1, 2, 3, 77, 345, 790]) {
    const fs = W.generateWorld(new E.RNG(seed), { size, years }).atlas.factions;
    for (const f of Object.values(fs)) for (const x of f.feuds || []) {
      const o = fs[x.house];
      assert.ok(f.patron !== o.key && o.patron !== f.key, `${size}/${years} seed ${seed}: ${f.key} feuds with ${o.key}`);
    }
  }
});

test("lineage rival standings agree with house feuds and marriage ties", () => {
  for (const seed of [2, 789, 790]) {
    const w = { size: "small", years: 1000, seed };
    const fs = W.generateWorld(new E.RNG(seed), w).atlas.factions;
    for (const f of Object.values(fs).filter(f => f.surname && !f.fell && !f.dispossessed)) {
      const c = born("noble", f.key, w);
      if (c.clan.houseKey !== f.key) continue;
      const own = c.world.atlas.factions[f.key];
      for (const [key, h] of Object.entries(c.clan.rivalClans)) {
        if (own.feuds.some(x => x.house === key)) assert.equal(h.status, "feud", `${f.key} vs ${key}`);
        else if (own.patron === key || own.marriageTies.some(x => x.house === key))
          assert.equal(h.status, "allied", `${f.key} vs ${key}`);
      }
    }
  }
});
