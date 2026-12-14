import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/data.js";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import { locationOrigin } from "../web/atlas-ui.js";

const heir = () => L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
  backgroundKey: "imperial_heir", worldConfig: { size: "small", years: 1000, seed: 789 },
});

test("seeded continents have connected hexes and persistent historical sites", () => {
  for (const [i, size] of Object.keys(W.SIZES).entries()) {
    const config = { size, years: W.AGES[i] };
    const world = W.generateWorld(new E.RNG(345), config);
    assert.deepEqual(world, W.generateWorld(new E.RNG(345), config));
    assert.notDeepEqual(world.locations, W.generateWorld(new E.RNG(346), config).locations);
    const { locations, atlas } = world;
    assert.equal(atlas.years, config.years);
    assert.equal(atlas.radius, W.SIZES[size]);
    assert.equal(new Set(locations.map(l => l.q + "," + l.r)).size, locations.length);
    assert.ok(locations.filter(l => !l.independent).length > locations.length * 0.65);
    const seen = new Set([0]);
    for (const id of seen) {
      const l = locations[id];
      assert.ok(l.vein >= 1 && l.vein <= 5 && l.terrain && atlas.factions[l.domain]);
      assert.ok(!atlas.factions[l.domain].fell);
      assert.ok(l.links.length <= 6);
      for (const next of l.links) {
        assert.equal(W.hexDistance(l,locations[next]), 1);
        assert.ok(locations[next].links.includes(id));
        seen.add(next);
      }
    }
    assert.equal(seen.size, locations.length);
    let year = 0;
    for (const e of atlas.events) {
      assert.ok(e.year >= year && e.year <= atlas.years);
      assert.ok(locations[e.site] && atlas.factions[e.key]);
      if (e.other) assert.ok(atlas.factions[e.other]);
      year = e.year;
    }
    const ruins = locations.filter(l => l.relic);
    assert.equal(new Set(ruins.map(l => l.relic.key)).size, 4);
    for (const site of ruins) {
      assert.equal(site.type,"ruin");
      assert.equal(atlas.factions[site.relic.owner].fell,site.relic.buried);
      assert.ok(D.ARTIFACT_BY_KEY[site.relic.key]);
    }
  }
});

test("founding factions have real seats, residents and cultivator lineages", () => {
  const c = heir(), { locations, atlas, npcs } = c.world;
  E.ensureEmpire(c);
  assert.equal(atlas.seed, 789);
  assert.equal(atlas.foundingSurname, "Lin");
  assert.equal(E.getImperialCapital(c).id, atlas.factions.throne.seat);
  const factions = Object.values(atlas.factions);
  assert.equal(factions.filter(f => f.kind === "Great sect").length, 12);
  assert.equal(factions.filter(f => f.kind === "Great house").length, 5);
  assert.equal(factions.filter(f => f.kind === "Independent").length, 4);
  for (const f of factions) {
    const seat = locations[f.seat];
    assert.equal(seat.seatOf, f.key);
    if (f.fell || f.key === "throne") continue;
    assert.ok(npcs.some(n => [n.clanKey,n.localFaction,n.sectKey].includes(f.key)),f.name);
    if (f.patron) assert.ok(atlas.factions[f.patron]);
    if (f.kind === "Lesser house") assert.ok(E.houseMembers(c,f.key).some(n => n.clanRank === 4));
    if (f.kind !== "Great sect") continue;
    assert.equal(seat.sectKey, f.key);
    assert.ok(f.tradition);
    for (const [art] of D.SECT_ARTS[f.key]) assert.ok(D.TECHNIQUES[art], art);
    const m = D.SECT_METHODS[f.key];
    for (const method of [m.starter,...m.scriptures.map(row => row[0])])
      assert.ok(D.CULTIVATION_METHOD_BY_KEY[method],method);
  }
});

test("mastered movement changes the distance covered per deed and the trip quote", () => {
  const c = heir();
  Object.assign(c,{ location: 0, realm: 0, bodyRealm: 0, movementArts: [] });
  const end = c.world.locations.at(-1).id;
  const route = W.path(c,0,end), slow = E.journeyLeg(c,end,1);
  assert.equal(slow.arriveId,route[slow.hops]);
  assert.equal(E.journeyLeg(c,end,0),null);
  c.movementArts = ["void_rift"];
  c.moveMastery = { void_rift: E.MOVE_FULL };
  const fast = E.journeyLeg(c,end,1);
  assert.ok(fast.hops > slow.hops);
  assert.equal(fast.arriveId,route[fast.hops]);
  assert.equal(fast.left,route.length-1-fast.hops);
  const full = E.journeyLeg(c,end,99);
  assert.equal(full.deeds,E.travelDeeds(c,end));
  assert.equal(full.arriveId,end);
  assert.equal(full.left,0);
});

test("recovering a fallen order's treasure writes a single durable history entry", () => {
  const c = heir(), site = c.world.locations.find(l => l.relic && !c.artifacts.includes(l.relic.key));
  c.location = site.id;
  E.recoverRelic(c);
  assert.ok(!site.relic.foundBy);
  Object.assign(c,{ age: 30, realm: 3, awakened: true });
  E.recoverRelic(c);
  assert.ok(c.artifacts.includes(site.relic.key));
  const saved = JSON.parse(JSON.stringify(c));
  E.migrateSave(saved,new E.RNG(911));
  assert.equal(W.currentLoc(saved).relic.foundBy,c.name);
  E.recoverRelic(saved);
  assert.equal(saved.world.atlas.events.filter(e => e.site === site.id && e.text.includes(" recovered ")).length,1);
});

test("a sect rout changes control and records the contested ground", () => {
  const c = heir(), politics = E.ensureSectWorld(c);
  const a = politics.azure, b = politics.cloudmist;
  a.strength = 300;
  b.strength = 20;
  a.rel.cloudmist = b.rel.azure = "war";
  const start = c.world.atlas.events.length;
  E.tickSectPolitics(c, new E.RNG(777), () => {});
  assert.ok(b.broken);
  const e = c.world.atlas.events.slice(start).find(e => e.key === "azure" && e.other === "cloudmist");
  assert.ok(e);
  const site = c.world.locations[e.site];
  assert.equal(site.controlSect,"azure");
  assert.ok(locationOrigin(c,site).includes(c.world.atlas.factions.azure.name));
});

test("the full map and trip planner agree on teleport shortcuts and road distances", () => {
  const c = heir();
  c.location = 0;
  const sites = c.world.locations, end = sites.at(-1);
  sites[0].landmark = end.landmark = { key: "teleport_array" };
  assert.ok(W.path(c,0,end.id,{ roadsOnly: true }).length > 2);
  const quotes = W.travelDistances(c);
  assert.equal(quotes[end.id],1);
  for (const l of sites) assert.equal(quotes[l.id], W.path(c,0,l.id).length-1);
});

function checkDrySites({ locations, atlas }) {
  const reachable = new Set([atlas.factions.throne.seat]);
  for (const id of reachable) {
    const tile = locations[id];
    assert.notEqual(tile.terrain, "wetlands");
    for (const i of tile.links) {
      if (locations[i].terrain !== "wetlands" && W.hexDistance(tile, locations[i]) === 1) reachable.add(i);
    }
  }
  for (const tile of locations) {
    if (tile.type !== "wild" || tile.seatOf || tile.sectKey)
      assert.ok(reachable.has(tile.id), tile.name + " lacks a dry route to the capital");
  }
}

test("settlements, faction seats and ruins have dry routes across all map sizes", () => {
  for (const size of Object.keys(W.SIZES)) {
    for (const seed of [1, 2, 3, 4, 789]) {
      const world = W.generateWorld(new E.RNG(seed), { size, years: 1000 });
      checkDrySites(world);
      assert.ok(world.locations.some(l => l.terrain === "wetlands"));
    }
  }
});

test("loading a flooded atlas preserves sites, rivers and history and repairs isolated ground once", () => {
  const c = heir();
  const { locations, atlas } = c.world;
  for (const tile of locations) tile.terrain = "wetlands";
  const snapshot = () => JSON.stringify([atlas, locations.map(({ terrain, ...rest }) => rest)]);
  const before = snapshot();
  W.ensureWorld(c, new E.RNG(1));
  checkDrySites(c.world);
  assert.equal(snapshot(), before);
  const repaired = locations.map(l => l.terrain);
  assert.ok(repaired.includes("wetlands"));
  W.ensureWorld(c, new E.RNG(2));
  assert.deepEqual(locations.map(l => l.terrain), repaired);
});
