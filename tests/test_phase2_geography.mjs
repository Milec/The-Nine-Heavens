import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/data.js";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as P from "../web/world-prose.js";
import { geographyLines } from "../web/atlas-ui.js";

const CONFIGS = [["small", 1000], ["standard", 5000], ["vast", 10000]];
const worlds = new Map();
const world = (size, years, seed = 345) => {
  const key = [size, years, seed].join("|");
  if (!worlds.has(key)) worlds.set(key, W.generateWorld(new E.RNG(seed), { size, years }));
  return worlds.get(key);
};
const hexNeighbors = (locations, l) => locations.filter(n => !n.isIsland && !l.isIsland && W.hexDistance(l, n) === 1);

test("Phase 2 worlds are deterministic for every size and differ by seed", () => {
  for (const [size, years] of CONFIGS) {
    const a = W.generateWorld(new E.RNG(77), { size, years });
    assert.deepEqual(a, W.generateWorld(new E.RNG(77), { size, years }));
    assert.notDeepEqual(a.atlas.regions, W.generateWorld(new E.RNG(78), { size, years }).atlas.regions);
    assert.equal(a.atlas.geography.version, 1);
  }
});

test("vast ten-thousand-year continents still generate quickly", () => {
  W.generateWorld(new E.RNG(1), { size: "vast", years: 10000 });
  // Best of five per seed filters out scheduling stalls on a busy shared machine;
  // uncontended, a vast ten-thousand-year world takes roughly 50-150ms. The ceiling leaves
  // headroom for a busy shared two-core CI runner under concurrent load.
  let worst = 0;
  for (const seed of [11, 12, 13, 14, 15]) {
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      W.generateWorld(new E.RNG(seed), { size: "vast", years: 10000 });
      best = Math.min(best, performance.now() - start);
    }
    worst = Math.max(worst, best);
  }
  assert.ok(worst < 1500, "generation took " + worst.toFixed(1) + "ms");
});

test("provinces, regions, ranges, valleys, climate and natural borders cover the mainland", () => {
  for (const [size, years] of CONFIGS) {
    const { locations, atlas } = world(size, years);
    assert.equal(atlas.provinces.length, P.PROVINCE_TITLES.length);
    assert.equal(atlas.provinces[0].seat, atlas.factions.throne.seat);
    assert.ok(atlas.provinces.every(p => p.tiles > 0 && p.regions.length));
    assert.equal(new Set(atlas.regions.map(r => r.name)).size, atlas.regions.length);
    for (const l of locations) {
      assert.ok(W.CLIMATES.includes(l.climate), l.name);
      assert.ok(Number.isInteger(l.rainfall) && l.rainfall >= 0 && l.rainfall <= 100);
      assert.equal(l.regionName, atlas.regions[l.regionId].name);
      if (l.isIsland) assert.equal(l.provinceId, null);
      else assert.ok(atlas.provinces[l.provinceId].regions.includes(l.regionId));
      if (l.terrain === "peaks") assert.equal(l.climate, "alpine");
    }
    assert.ok(new Set(locations.map(l => l.climate)).size >= 4);
    assert.ok(atlas.mountainRanges.length >= 1);
    for (const range of atlas.mountainRanges) {
      assert.ok(range.tiles.every(id => locations[id].terrain === "peaks" && locations[id].rangeId === range.id));
      assert.ok(range.tiles.includes(range.summit));
    }
    assert.ok(atlas.valleys.length >= 1);
    for (const valley of atlas.valleys) for (const id of valley.tiles) {
      const v = locations[id];
      assert.ok(["plains", "forest"].includes(v.terrain) && v.valleyId === valley.id);
      assert.ok(hexNeighbors(locations, v).filter(n => n.terrain === "peaks").length >= 2);
    }
    const kinds = new Set(atlas.naturalBorders.map(b => b.kind));
    assert.ok(kinds.has("mountain") && kinds.has("strait"));
    for (const b of atlas.naturalBorders) {
      assert.notEqual(b.regions[0], b.regions[1]);
      if (b.kind === "mountain") assert.ok(b.tiles.some(id => locations[id].terrain === "peaks"));
      if (b.kind === "river") assert.ok(b.tiles.some(id => locations[id].river));
    }
  }
});

test("forbidden wilderness lies in the dangerous outer wilds", () => {
  for (const [size, years] of CONFIGS) {
    const { locations, atlas } = world(size, years);
    assert.ok(atlas.forbiddenZones.length >= 2);
    for (const zone of atlas.forbiddenZones) {
      assert.ok(zone.tiles.length >= 2 && zone.tiles.length <= 6 && zone.blurb);
      for (const id of zone.tiles) {
        const t = locations[id];
        assert.equal(t.forbiddenZone, zone.id);
        assert.equal(t.type, "wild");
        assert.ok(D.REGIONS.findIndex(r => r[0] === t.biome) >= 3);
      }
      // Each zone is one contiguous stretch of wilderness.
      const seen = new Set([zone.tiles[0]]);
      for (const id of seen) for (const n of zone.tiles) if (W.hexDistance(locations[id], locations[n]) === 1) seen.add(n);
      assert.equal(seen.size, zone.tiles.length);
    }
  }
});

test("islands and overseas realms link to dry mainland ports by single sea crossings", () => {
  for (const [size, years] of CONFIGS) {
    const { locations, atlas } = world(size, years);
    const realms = Object.values(atlas.factions).filter(f => f.kind === "Overseas realm");
    assert.equal(realms.length, P.OVERSEAS_CIV_TEMPLATES.length);
    assert.equal(atlas.overseas.length, realms.length);
    assert.ok(atlas.islands.length > realms.length);
    for (const isle of atlas.islands) {
      const port = locations[isle.port];
      assert.ok(!port.isIsland && port.ring === atlas.radius);
      assert.notEqual(port.terrain, "wetlands");
      assert.ok(port.links.includes(isle.tiles[0]));
      for (const id of isle.tiles) {
        const t = locations[id];
        assert.ok(t.isIsland && t.terrain === "island" && t.island === isle.id && t.independent);
        assert.ok(t.ring > atlas.radius);
        assert.equal(t.overseasCiv, isle.civ);
        assert.ok(atlas.factions[t.domain] && !atlas.factions[t.domain].fell);
        for (const n of t.links) {
          assert.equal(W.hexDistance(t, locations[n]), 1);
          assert.ok(locations[n].links.includes(id));
          assert.notEqual(locations[n].terrain, "wetlands");
        }
      }
    }
    for (const f of realms) {
      const seat = locations[f.seat];
      assert.equal(seat.seatOf, f.key);
      assert.equal(seat.overseasCiv, f.key);
      assert.ok(atlas.events.some(e => e.key === f.key && e.site === f.seat));
      assert.ok(atlas.routes.seaRoutes.some(r => r.civ === f.key && r.to === f.seat));
    }
  }
});

test("connected vein lines, elements and placed wonders follow the veins", () => {
  for (const [size, years] of CONFIGS) {
    const { locations, atlas } = world(size, years);
    for (const l of locations) {
      assert.ok(Number.isInteger(l.vein) && l.vein >= 1 && l.vein <= 5);
      assert.ok(W.VEIN_ELEMENTS.includes(l.veinElement));
      assert.equal(l.veinDepletion, 0);
    }
    assert.ok(atlas.veinNetwork.length >= 3);
    for (const line of atlas.veinNetwork) {
      assert.ok(W.VEIN_ELEMENTS.includes(line.element) && line.grade >= 1 && line.grade <= 5);
      assert.ok(line.nodes.length >= 3);
      for (const [i, id] of line.nodes.entries()) {
        assert.equal(locations[id].veinLineId, line.id);
        assert.equal(locations[id].veinElement, line.element);
        if (i) assert.ok(locations[line.nodes[i - 1]].links.includes(id), "vein line is connected");
      }
    }
    assert.ok(atlas.blessedLands.length >= 3);
    for (const b of atlas.blessedLands) {
      const site = locations[b.site];
      assert.equal(site.blessedLand, b.id);
      assert.ok(site.vein >= 4 && !site.forbiddenZone);
    }
    assert.ok(atlas.secretRealms.length >= 3);
    for (const r of atlas.secretRealms) {
      const site = locations[r.site];
      assert.equal(site.secretRealm, r.id);
      assert.ok(site.type === "ruin" || site.forbiddenZone || site.vein >= 4);
    }
    const hoards = locations.filter(l => l.treasure);
    assert.ok(hoards.length >= atlas.radius);
    for (const l of hoards) {
      assert.ok(D.ARTIFACT_BY_KEY[l.treasure.key] && l.vein >= 3 && !l.relic);
      assert.equal(l.treasure.element, l.veinElement);
    }
    // Treasures never replace the four founding-order relics.
    assert.equal(locations.filter(l => l.relic).length, 4);
    assert.ok(atlas.beastMigrations.length >= 4);
    for (const herd of atlas.beastMigrations) {
      assert.equal(herd.route[0], herd.from);
      assert.equal(herd.route.at(-1), herd.to);
      for (let i = 1; i < herd.route.length; i++) assert.ok(locations[herd.route[i - 1]].links.includes(herd.route[i]));
      assert.ok(W.hexDistance(locations[herd.from], locations[herd.to]) >= 3);
    }
  }
});

test("settlement hierarchy, capital districts and tracked population", () => {
  for (const [size, years] of CONFIGS) {
    const { locations, atlas } = world(size, years);
    const capital = locations[0];
    assert.equal(capital.districts.length, P.CAPITAL_DISTRICT_NAMES.length);
    assert.deepEqual(atlas.capitalDistricts.map(d => d.key), capital.districts.map(d => d.key));
    for (const type of ["hamlet", "garrison", "stronghold"]) {
      assert.ok(W.LOC_TYPES[type]);
      assert.ok(locations.some(l => l.type === type), type);
    }
    for (const l of locations.filter(l => l.type === "stronghold")) {
      const house = atlas.factions[l.strongholdOf];
      assert.ok(["Great house", "Lesser house"].includes(house.kind));
      assert.ok(locations[house.seat].links.includes(l.id));
    }
    const sectTowns = locations.filter(l => l.sectSettlement);
    assert.ok(sectTowns.length >= 6);
    for (const l of sectTowns) assert.ok(locations[atlas.factions[l.sectSettlement].seat].links.includes(l.id));
    for (const l of locations.filter(l => l.type === "garrison")) assert.equal(l.garrisonOf, "throne");
    for (const l of locations) {
      assert.ok(Number.isInteger(l.population.mortal) && Number.isInteger(l.population.cultivator));
      assert.ok(l.population.mortal >= 0 && l.population.cultivator >= 0);
      assert.ok(l.development >= 0 && l.development <= 100);
      assert.ok(l.prosperity >= 0 && l.prosperity <= 100);
    }
    const town = locations.find(l => l.type === "town" && !l.isIsland);
    const hamlet = locations.find(l => l.type === "hamlet" && !l.isIsland);
    assert.ok(capital.population.mortal > town.population.mortal);
    assert.ok(town.population.mortal > hamlet.population.mortal);
    assert.ok(capital.development > hamlet.development);
    assert.equal(new Set(locations.map(l => l.name)).size, locations.length);
  }
});

test("roads, waterways and trade corridors keep to dry, adjacent ground", () => {
  for (const [size, years] of CONFIGS) {
    for (const seed of [1, 2, 345]) {
      const { locations, atlas } = world(size, years, seed);
      const { roads, waterways, seaRoutes, tradeRoutes } = atlas.routes;
      const linked = (x, y) => locations[x].links.includes(y) && locations[y].links.includes(x) && W.hexDistance(locations[x], locations[y]) === 1;
      for (const [x, y] of roads) {
        assert.ok(linked(x, y));
        assert.notEqual(locations[x].terrain, "wetlands");
        assert.notEqual(locations[y].terrain, "wetlands");
        assert.ok(locations[x].roadLinks.includes(y) && locations[y].roadLinks.includes(x));
      }
      for (const [x, y] of waterways) {
        assert.ok(linked(x, y));
        assert.ok(locations[x].waterwayLinks.includes(y) && locations[y].waterwayLinks.includes(x));
      }
      // Every mainland settlement is on the road network out of the capital.
      const reach = new Set([0]);
      for (const id of reach) for (const n of locations[id].roadLinks) if (!locations[n].isIsland) reach.add(n);
      for (const l of locations) if (W.isSettlement(l) && !l.isIsland) assert.ok(reach.has(l.id), l.name + " has no road");
      for (const r of seaRoutes) assert.ok(waterways.some(([x, y]) => (x === r.from && y === r.to) || (x === r.to && y === r.from)));
      assert.ok(tradeRoutes.some(r => r.kind === "caravan") && tradeRoutes.some(r => r.kind === "maritime"));
      for (const r of tradeRoutes) {
        assert.equal(r.path[0], 0);
        assert.equal(r.path.at(-1), r.to);
        for (let i = 1; i < r.path.length; i++) {
          assert.ok(linked(r.path[i - 1], r.path[i]));
          assert.notEqual(locations[r.path[i]].terrain, "wetlands");
        }
      }
    }
  }
});

test("every trade corridor travels on published roads or waterways", () => {
  const hasEdge = (locations, x, y) => {
    const u = locations[x], v = locations[y];
    return (u.roadLinks.includes(y) && v.roadLinks.includes(x)) || (u.waterwayLinks.includes(y) && v.waterwayLinks.includes(x));
  };
  for (const [size, years] of CONFIGS) {
    for (const seed of [1, 2, 3, 4, 5, 345]) {
      const { locations, atlas } = world(size, years, seed);
      const { roads, waterways, tradeRoutes } = atlas.routes;
      const published = new Set([...roads, ...waterways].map(([x, y]) => x + "," + y));
      for (const r of tradeRoutes)
        for (let i = 1; i < r.path.length; i++) {
          const [x, y] = [r.path[i - 1], r.path[i]];
          const label = size + "/" + years + " seed " + seed + " " + r.id + ": " + x + "->" + y;
          assert.ok(hasEdge(locations, x, y), label + " is in neither roadLinks nor waterwayLinks");
          assert.ok(published.has(Math.min(x, y) + "," + Math.max(x, y)), label + " is not a published route edge");
        }
    }
  }
});

test("migrating a populated Phase 1 save seeds overseas households once", () => {
  const c = L.bornCharacter(new E.RNG(211), "Wei Lan", "female", {
    backgroundKey: "peasant", worldConfig: { size: "small", years: 1000, seed: 790 },
  });
  const realmKeys = Object.values(c.world.atlas.factions).filter(f => f.kind === "Overseas realm").map(f => f.key);
  assert.ok(realmKeys.length);
  // Strip back to a Phase 1 save whose society was already seeded.
  const save = JSON.parse(JSON.stringify(c));
  const isle = new Set(save.world.locations.filter(l => l.isIsland).map(l => l.id));
  save.world.locations = save.world.locations.filter(l => !isle.has(l.id));
  for (const l of save.world.locations) {
    l.links = l.links.filter(id => !isle.has(id));
    for (const key of ["climate", "regionName", "regionId", "provinceId", "roadLinks", "waterwayLinks", "population", "tradeRoutes", "port"]) delete l[key];
  }
  for (const key of ["geography", "provinces", "regions", "islands", "overseas", "routes", "veinNetwork"]) delete save.world.atlas[key];
  for (const k of realmKeys) delete save.world.atlas.factions[k];
  save.world.npcs = save.world.npcs.filter(n => !realmKeys.includes(n.localFaction));
  delete save.world.overseasSeeded;
  save.world.npcHousesSeeded = true;
  assert.ok(save.world.npcs.length > 0);
  const before = save.world.npcs.map(n => n.nid + "|" + n.name);
  const pristine = JSON.stringify(save);

  E.migrateSave(save, new E.RNG(1));
  const npcs = save.world.npcs;
  const realms = Object.values(save.world.atlas.factions).filter(f => f.kind === "Overseas realm");
  assert.equal(realms.length, realmKeys.length, "the island realms are restored");
  for (const f of realms) assert.ok(npcs.some(n => n.alive && n.localFaction === f.key), f.name + " has residents");
  // Existing residents are untouched and keep their IDs.
  const byNid = new Map(npcs.map(n => [n.nid, n]));
  for (const key of before) {
    const [nid, name] = [Number(key.split("|")[0]), key.slice(key.indexOf("|") + 1)];
    assert.equal(byNid.get(nid)?.name, name);
  }
  assert.equal(new Set(npcs.map(n => n.nid)).size, npcs.length, "resident IDs are unique");
  const seeded = npcs.filter(n => realmKeys.includes(n.localFaction)).map(n => n.nid + "|" + n.name);

  // Repeated migrations add no one.
  E.migrateSave(save, new E.RNG(2));
  E.migrateSave(save, new E.RNG(3));
  assert.deepEqual(save.world.npcs.filter(n => realmKeys.includes(n.localFaction)).map(n => n.nid + "|" + n.name), seeded);
  // And the same Phase 1 save migrates to the same households every time.
  const again = JSON.parse(pristine);
  E.migrateSave(again, new E.RNG(99));
  assert.deepEqual(again.world.npcs.filter(n => realmKeys.includes(n.localFaction)).map(n => n.nid + "|" + n.name), seeded);
});

test("multi-year cultivation refills remote veins while drawing on the local one", () => {
  const c = L.bornCharacter(new E.RNG(53), "Shen Yu", "male", {
    backgroundKey: "peasant", rootKey: "triple", worldConfig: { size: "small", years: 1000, seed: 53 },
  });
  Object.assign(c, { awakened: true, alive: true, age: 30, realm: 2, stage: 0, maxAge: 500, cultivationMethods: null, activeMethod: undefined });
  E.ensureCultivationMethods(c);
  assert.ok(E.canCultivateQi(c).ok);
  const here = W.currentLoc(c);
  here.vein = 5;
  here.veinDepletion = 0;
  const remote = c.world.locations.find(l => l !== here && !l.isIsland && W.hexDistance(l, here) > 3);
  remote.veinDepletion = 60;
  const age = c.age;
  E.cultivate(c, new E.RNG(8), 5);
  assert.equal(c.age, age + 5);
  const perYear = 1.5 + W.veinGradeOf(remote) * 0.5;
  assert.ok(Math.abs(remote.veinDepletion - (60 - perYear * 5)) < 1e-9, "a remote vein refills once per elapsed year: " + remote.veinDepletion);
  assert.ok(here.veinDepletion > 0, "cultivating draws on the local vein");
});

test("vein depletion and elemental affinity shape cultivation", () => {
  const loc = { vein: 4, veinElement: "Fire", veinDepletion: 0 };
  const fire = { root: { elements: ["Fire"] } }, water = { root: { elements: ["Water"] } };
  assert.equal(W.veinAffinityBonus(loc, water), 0);
  assert.ok(W.veinAffinityBonus(loc, fire) > 0);
  assert.equal(W.veinAffinityBonus({ ...loc, veinElement: "Lightning" }, { root: { elements: ["Thunder"] } }), W.veinAffinityBonus(loc, fire));
  const full = W.effectiveVeinCultBonus(loc, water);
  assert.equal(full, W.veinCultBonus(loc));
  assert.ok(W.effectiveVeinCultBonus(loc, fire) > full);
  assert.equal(W.depleteVein(loc, 50), 50);
  assert.ok(W.effectiveVeinCultBonus(loc, water) < full);
  assert.equal(W.depleteVein(loc, 500), 100);
  assert.equal(W.recoverVein(loc, 30), 70);
  assert.equal(W.recoverVein(loc, 500), 0);
  assert.equal(W.effectiveVeinCultBonus(loc, water), full);

  const c = L.bornCharacter(new E.RNG(52), "Shen Mo", "male", {
    backgroundKey: "peasant", rootKey: "triple", worldConfig: { size: "small", years: 1000, seed: 52 },
  });
  Object.assign(c, { awakened: true, alive: true, age: 30, realm: 2, stage: 0, cultivationMethods: null, activeMethod: undefined });
  E.ensureCultivationMethods(c);
  assert.ok(E.canCultivateQi(c).ok, "the tester can draw qi");
  const here = W.currentLoc(c);
  const own = c.root.elements[0];
  assert.ok(W.VEIN_ELEMENTS.includes(own));
  here.vein = 5;
  here.veinElement = W.VEIN_ELEMENTS.find(e => !W.cultivatorElements(c).has(e));
  here.veinDepletion = 0;
  const fresh = E.cultivationSpeed(c);
  assert.ok(fresh > 0);
  here.veinDepletion = 100;
  assert.ok(E.cultivationSpeed(c) < fresh, "a drained vein slows cultivation");
  here.veinDepletion = 0;
  here.veinElement = own;
  assert.ok(E.cultivationSpeed(c) > fresh, "a vein of one's own element speeds cultivation");
  E.gainQi(c, new E.RNG(3), 1);
  assert.ok(here.veinDepletion > 0, "cultivating draws on the local vein");
  const drawn = here.veinDepletion;
  E.tickGeography(c, new E.RNG(4));
  assert.ok(here.veinDepletion < drawn, "veins recover over the year");
});

test("overseas realms have resident households", () => {
  const c = L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
    backgroundKey: "imperial_heir", worldConfig: { size: "small", years: 1000, seed: 789 },
  });
  const { atlas, npcs } = c.world;
  for (const f of Object.values(atlas.factions).filter(f => f.kind === "Overseas realm"))
    assert.ok(npcs.some(n => n.localFaction === f.key), f.name);
  const isle = c.world.locations.find(l => l.overseasCiv);
  const lines = geographyLines(c, isle).join("\n");
  assert.ok(lines.includes("Isle of") && lines.includes("climate"));
  const capitalLines = geographyLines(c, c.world.locations[0]).join("\n");
  assert.ok(capitalLines.includes("Districts:") && capitalLines.includes("Population"));
});

test("legacy atlases gain Phase 2 geography without moving sites or rewriting history", () => {
  const generated = W.generateWorld(new E.RNG(2024), { size: "standard", years: 5000 });
  const phase2 = ["climate", "rainfall", "regionName", "regionId", "provinceId", "rangeId", "valleyId", "forbiddenZone", "veinElement",
    "veinDepletion", "veinLineId", "blessedLand", "secretRealm", "treasure", "districts", "roadLinks", "waterwayLinks", "population",
    "development", "tradeRoutes", "port"];
  // Strip the Phase 2 layer back to a Phase 1 save.
  const legacy = JSON.parse(JSON.stringify(generated));
  legacy.locations = legacy.locations.filter(l => !l.isIsland);
  const ids = new Set(legacy.locations.map(l => l.id));
  for (const l of legacy.locations) {
    for (const key of phase2) delete l[key];
    l.links = l.links.filter(id => ids.has(id));
  }
  for (const key of ["geography", "provinces", "regions", "mountainRanges", "valleys", "naturalBorders", "forbiddenZones", "islands",
    "overseas", "veinNetwork", "blessedLands", "secretRealms", "beastMigrations", "capitalDistricts", "routes"]) delete legacy.atlas[key];
  for (const f of Object.values(legacy.atlas.factions)) if (f.kind === "Overseas realm") delete legacy.atlas.factions[f.key];
  legacy.atlas.events = legacy.atlas.events.filter(e => legacy.atlas.factions[e.key]);

  const pristine = JSON.stringify(legacy);
  const c = { name: "Old Soul", age: 40, location: 7, world: legacy };
  const before = legacy.locations.map(l => ({ id: l.id, q: l.q, r: l.r, x: l.x, y: l.y, name: l.name, type: l.type, vein: l.vein, domain: l.domain }));
  const history = JSON.stringify(legacy.atlas.events);
  W.ensureWorld(c, new E.RNG(5));
  const after = c.world;
  assert.equal(c.location, 7);
  assert.deepEqual(after.locations.slice(0, before.length).map(l => ({ id: l.id, q: l.q, r: l.r, x: l.x, y: l.y, name: l.name, type: l.type, vein: l.vein, domain: l.domain })), before);
  assert.equal(JSON.stringify(after.atlas.events), history);
  assert.ok(after.atlas.geography.legacy);
  assert.ok(after.atlas.provinces.length && after.atlas.veinNetwork.length && after.atlas.routes.roads.length);
  assert.ok(after.locations.length > before.length && after.locations.slice(before.length).every(l => l.isIsland));
  for (const l of after.locations) {
    assert.ok(W.CLIMATES.includes(l.climate) && W.VEIN_ELEMENTS.includes(l.veinElement));
    assert.equal(l.veinDepletion, 0);
    assert.ok(l.population && l.development != null);
    for (const n of l.links) {
      assert.equal(W.hexDistance(l, after.locations[n]), 1);
      assert.ok(after.locations[n].links.includes(l.id));
    }
  }
  // Backfill is idempotent: a second load changes nothing.
  const snapshot = JSON.stringify(after);
  W.ensureWorld(c, new E.RNG(6));
  assert.equal(JSON.stringify(c.world), snapshot);
  // And the same legacy save backfills to the same geography every time.
  const again = { name: "Old Soul", age: 40, location: 7, world: JSON.parse(pristine) };
  W.ensureWorld(again, new E.RNG(99));
  assert.equal(JSON.stringify(again.world), snapshot);
});

test("road-map saves without an atlas get per-place geography defaults", () => {
  const locs = Array.from({ length: 6 }, (_, id) => ({ id, name: "Place " + id, type: id ? "village" : "city", biome: D.REGIONS[id % 5][0], x: id * 10, y: id * 7 }));
  const c = { name: "Ancient", age: 10, location: 0, world: { locations: locs, start: 0 } };
  W.ensureWorld(c, new E.RNG(9));
  for (const l of c.world.locations) {
    assert.ok(W.CLIMATES.includes(l.climate) && W.VEIN_ELEMENTS.includes(l.veinElement));
    assert.equal(l.veinDepletion, 0);
    assert.deepEqual(l.roadLinks, l.links);
    assert.ok(l.population.mortal > 0);
  }
});
