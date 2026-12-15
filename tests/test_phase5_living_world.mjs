import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as F from "../web/factions.js";
import * as LW from "../web/living-world.js";

const makeChar = (bg = "noble", seed = 789, size = "small", years = 1000) =>
  L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
    backgroundKey: bg,
    worldConfig: { size, years, seed },
  });

test("living world initializes deterministically across all sizes and is idempotent", () => {
  for (const size of Object.keys(W.SIZES)) {
    const a = W.generateWorld(new E.RNG(101), { size, years: 1000 });
    const b = W.generateWorld(new E.RNG(101), { size, years: 1000 });
    assert.deepEqual(a.livingWorld, b.livingWorld);
    assert.equal(a.livingWorld.version, LW.LIVING_WORLD_VERSION);
    assert.ok(a.livingWorld.demographics.totalMortal > 0);
    assert.ok(a.livingWorld.demographics.totalCultivator > 0);
    assert.ok(Object.keys(a.livingWorld.economy.regionalMarkets).length > 0);
    assert.ok(a.livingWorld.economy.caravans.length > 0);
    const snap = JSON.stringify(a.livingWorld);
    LW.ensureLivingWorldState(a);
    assert.equal(JSON.stringify(a.livingWorld), snap);
  }
});

test("demographics simulate births, marriages, careers, travel, migration, depopulation and recovery", () => {
  const c = makeChar("noble", 42, "small", 1000);
  const locs = c.world.locations;
  const rng = new E.RNG(77);

  // Create a high-stress settlement next to a peaceful one to trigger migration
  const stressed = locs.find(l => l.type === "town" && !l.isIsland && l.links?.some(id => !locs[id].isIsland && locs[id].terrain !== "wetlands"));
  assert.ok(stressed);
  stressed.population.mortal = 400;
  stressed.unrest = 85;
  stressed.economy.warDamage = 65;
  for (const nbId of stressed.links) {
    if (!locs[nbId].isIsland) { locs[nbId].unrest = 10; locs[nbId].prosperity = 80; }
  }

  // Create a near-extinct settlement in peacetime to test recovery
  const recovering = locs.find(l => l !== stressed && l.type === "village" && !l.isIsland);
  assert.ok(recovering);
  recovering.population.mortal = 10;
  recovering.population.cultivator = 1;
  recovering.demographics.status = "depopulated";
  recovering.unrest = 10;
  recovering.prosperity = 70;
  recovering.economy.warDamage = 0;

  LW.tickDemographics(c, rng);
  const d = c.world.livingWorld.demographics;
  assert.ok(d.yearlyBirths > 0, "yearly births recorded");
  assert.ok(d.yearlyMarriages > 0, "yearly marriages recorded");
  assert.ok(d.yearlyMigrations > 0, "migration triggered from stressed tile");
  assert.ok(stressed.demographics.netMigration < 0, "stressed tile lost migrants");
  assert.ok(recovering.population.mortal > 10, "depopulated settlement recovered in peacetime");
  assert.equal(recovering.demographics.status, "recovering");
  assert.equal(
    Object.entries(stressed.demographics.careers).filter(([k]) => k !== "total").reduce((s, [, v]) => s + v, 0),
    stressed.demographics.careers.total,
    "career breakdown sums to total population"
  );
});

test("economy connects mines, supply/demand, regional markets, caravans, taxes, sect consumption and market prices", () => {
  const c = makeChar("noble", 88, "standard", 1000);
  E.ensureEmpire(c);
  const locs = c.world.locations;
  const mines = locs.filter(l => l.mine);
  assert.ok(mines.length > 0, "mines placed on terrain/vein tiles");
  const firstMine = mines[0];
  const initialReserves = firstMine.mine.reserves;
  const initialTreasury = c.world.empire.treasury;

  const caravans = c.world.livingWorld.economy.caravans;
  const startSteps = caravans.map(cv => cv.step);

  // Scar one tile with war damage and verify disparity/price respond
  const warTile = locs.find(l => l.type === "town" && !l.isIsland);
  warTile.unrest = 75;
  warTile.economy.warDamage = 60;

  LW.tickEconomy(c, new E.RNG(99));

  assert.ok(firstMine.mine.reserves < initialReserves, "mine reserves extracted");
  assert.ok(caravans.some((cv, i) => cv.step !== startSteps[i]), "caravans advanced along trade routes");
  assert.ok(c.world.livingWorld.economy.imperialTaxTotal > 0, "imperial tax collected");
  assert.ok(c.world.empire.treasury >= initialTreasury, "imperial treasury received tax inflow");

  const sectEcon = Object.entries(c.world.livingWorld.economy.factions)
    .filter(([k]) => c.world.atlas.factions[k]?.kind === "Great sect");
  assert.ok(sectEcon.every(([, fe]) => fe.sectConsumption > 0), "great sects consume resources");
  assert.ok(warTile.economy.priceIndex > 1.0, "war-damaged tile sees higher price index");
  assert.ok(warTile.economy.wealthDisparity > 25, "wealth disparity tracked");

  // World.locPriceMult reflects living economy priceIndex
  c.location = warTile.id;
  const highPrice = W.locPriceMult(c);
  warTile.economy.priceIndex = 0.85;
  const lowPrice = W.locPriceMult(c);
  assert.ok(highPrice > lowPrice, "market price multiplier responds to local economy priceIndex");
});

test("politics drives alliances, marriage pacts, border shifts, rebellions, recognition, replacement and throne challenges", () => {
  const c = makeChar("noble", 123, "standard", 5000);
  E.ensureEmpire(c);
  const atlas = c.world.atlas;
  const locs = c.world.locations;
  const rng = new E.RNG(404);

  // 1. Diplomacy (alliance / marriage pact)
  LW.tickPolitics(c, rng, { forceDiplomacy: true });
  const pol = c.world.livingWorld.politics;
  assert.ok(pol.alliances.length + pol.marriagePacts.length >= 1, "diplomatic pact formed");

  // 2. Border shift
  for (const f of Object.values(atlas.factions)) if (f.kind === "Great house") f.strength = 75;
  LW.tickPolitics(c, rng, { forceExpansion: true });
  assert.ok(pol.borderShifts.length >= 1, "border shift occurred");
  const shift = pol.borderShifts[0];
  assert.equal(locs[shift.site].domain, shift.to);
  assert.ok(!locs[shift.site].seatOf, "border shift never overwrites a faction seat");

  // 3. Rebellion
  const targetTile = locs.find(l => !l.isCapital && !l.isIsland && !l.seatOf);
  targetTile.unrest = 80;
  LW.tickPolitics(c, rng, { forceRebellion: true });
  assert.ok(pol.rebellions.length >= 1, "rebellion sparked");

  // 4. Imperial recognition
  const rising = Object.values(atlas.factions).find(f => f.kind === "Lesser house" && !f.fell);
  rising.strength = 60;
  LW.tickPolitics(c, rng, { forceRecognition: true });
  assert.ok(pol.recognitions.length >= 1, "imperial recognition granted");

  // 5. Faction extinction & replacement
  const doomed = Object.values(atlas.factions).find(f => f.kind === "Lesser house" && !f.fell && f !== rising);
  doomed.strength = 10;
  LW.tickPolitics(c, rng, { forceReplacement: true });
  assert.ok(pol.replacedFactions.length >= 1, "collapsed faction replaced");
  const rep = pol.replacedFactions[0];
  assert.ok(atlas.factions[rep.fallen].fell != null);
  assert.ok(atlas.factions[rep.successor] && !atlas.factions[rep.successor].fell);
  assert.equal(locs[rep.site].seatOf, rep.successor);
  assert.ok(locs.every(l => !atlas.factions[l.domain]?.fell), "no tile domain points to a fallen faction");

  // 6. NPC throne challenge & usurpation
  c.world.empire.stability = 20;
  const reignsBefore = atlas.dynasty.reigns.length;
  LW.tickPolitics(c, rng, { forceChallenge: true, forceUsurp: true });
  assert.ok(pol.throneChallenges.length >= 1 && pol.throneChallenges.at(-1).succeeded, "NPC throne usurpation succeeded");
  assert.equal(atlas.dynasty.reigns.length, reignsBefore + 1, "new reign appended to dynasty");
  assert.ok(atlas.dynasty.reigns.at(-1).usurper);

  // Player sovereign is never silently usurped by background NPC throne challenges
  c.nobility = { ...(c.nobility || {}), rank: 7 };
  const challengesBefore = pol.throneChallenges.length;
  LW.tickPolitics(c, rng, { forceChallenge: true, forceUsurp: true });
  assert.equal(pol.throneChallenges.length, challengesBefore, "player sovereign protected from silent background usurpation");
});

test("multi-year simulateSociety runs living world quickly and preserves invariants", () => {
  const c = makeChar("noble", 789, "small", 1000);
  E.ensureEmpire(c);
  E.ensurePopulation(c, new E.RNG(11));
  const t0 = performance.now();
  const rng = new E.RNG(555);
  for (let y = 0; y < 10; y++) {
    E.simulateSociety(c, rng);
  }
  const elapsed = performance.now() - t0;
  assert.equal(c.world.livingWorld.lastTickYear, 10);
  assert.ok(elapsed < 5000, `10 years of simulateSociety took ${elapsed.toFixed(0)}ms`);
  // UI helpers produce non-empty summaries
  assert.ok(LW.livingWorldSummary(c.world).length >= 4);
  assert.ok(LW.locationLivingRows(c.world.locations[0]).length >= 2);
});

test("legacy saves backfill living world deterministically and sw.js precaches all world-gen modules", () => {
  const c = makeChar("noble", 789, "small", 1000);
  const raw = JSON.parse(JSON.stringify(c));
  delete raw.world.livingWorld;
  for (const l of raw.world.locations) { delete l.demographics; delete l.economy; delete l.mine; }
  const a = E.migrateSave(JSON.parse(JSON.stringify(raw)), new E.RNG(1));
  const b = E.migrateSave(JSON.parse(JSON.stringify(raw)), new E.RNG(99));
  assert.deepEqual(a.world.livingWorld, b.world.livingWorld);
  assert.equal(a.world.livingWorld.version, LW.LIVING_WORLD_VERSION);

  const sw = fs.readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  for (const mod of ["./world-prose.js", "./factions.js", "./history-sim.js", "./living-world.js"]) {
    assert.ok(sw.includes(mod), `web/sw.js missing ${mod}`);
  }
});

test("pre-geography legacy save backfills all appended islands and partial population without NaN", () => {
  const c = makeChar("noble", 2024, "small", 1000);
  const raw = JSON.parse(JSON.stringify(c));
  // Simulate a Phase 1 save before Phase 2 geography / islands / Phase 5 state existed
  raw.world.locations = raw.world.locations.filter(l => !l.isIsland);
  const keepCount = raw.world.locations.length;
  for (const l of raw.world.locations) {
    l.links = (l.links || []).filter(id => id < keepCount);
    delete l.roadLinks; delete l.waterwayLinks;
    delete l.demographics; delete l.economy; delete l.mine;
  }
  for (const [k, f] of Object.entries(raw.world.atlas.factions)) {
    if (f.seat >= keepCount) delete raw.world.atlas.factions[k];
  }
  delete raw.world.atlas.geography;
  delete raw.world.atlas.islands;
  delete raw.world.atlas.overseas;
  delete raw.world.atlas.factionsVersion;
  delete raw.world.atlas.historyVersion;
  delete raw.world.livingWorld;
  raw.world.locations[0].population = { mortal: 50 }; // partial population without cultivator

  const migrated = E.migrateSave(raw, new E.RNG(11));
  assert.ok(migrated.world.locations.some(l => l.isIsland), "islands appended during migration");
  for (const l of migrated.world.locations) {
    assert.ok(l.demographics && l.economy, `tile ${l.id} missing living-world fields`);
    assert.ok(Number.isFinite(l.population.mortal) && Number.isFinite(l.population.cultivator));
    assert.ok(Number.isFinite(l.economy.demand.grain) && Number.isFinite(l.economy.priceIndex));
  }
  LW.tickLivingWorld(migrated, new E.RNG(12));
  assert.ok(Number.isFinite(migrated.world.livingWorld.demographics.totalMortal));
});

test("migration totals match exact tile sums regardless of tile order", () => {
  for (const reverse of [false, true]) {
    const world = {
      locations: [
        { id: 0, name: "Peace Haven", type: "town", terrain: "plains", biome: "azuredomain", provinceId: 0, vein: 3, prosperity: 80, unrest: 0, links: [1], roadLinks: [1], population: { mortal: 400, cultivator: 20 } },
        { id: 1, name: "War Town", type: "town", terrain: "plains", biome: "azuredomain", provinceId: 0, vein: 3, prosperity: 25, unrest: 95, links: [0], roadLinks: [0], population: { mortal: 400, cultivator: 20 } },
      ],
    };
    if (reverse) {
      world.locations.reverse();
      world.locations[0].id = 0; world.locations[0].links = [1]; world.locations[0].roadLinks = [1];
      world.locations[1].id = 1; world.locations[1].links = [0]; world.locations[1].roadLinks = [0];
    }
    LW.ensureLivingWorldState(world);
    LW.tickDemographics({ world }, new E.RNG(5));
    const sumM = world.locations.reduce((s, l) => s + l.population.mortal, 0);
    const sumC = world.locations.reduce((s, l) => s + l.population.cultivator, 0);
    assert.equal(world.livingWorld.demographics.totalMortal, sumM);
    assert.equal(world.livingWorld.demographics.totalCultivator, sumC);
    const netSum = world.locations.reduce((s, l) => s + l.demographics.netMigration, 0);
    assert.equal(netSum, 0, "net migration across closed system sums to zero");
    assert.ok(world.locations.some(l => l.demographics.netMigration > 0), "destination records positive net migration");
  }
});

test("herb mines add supply including final extraction, caravans feed regional markets, and rich treasuries are not capped down", () => {
  const c = makeChar("noble", 101, "small", 1000);
  const locs = c.world.locations;
  const tile = locs[1];
  tile.economy.warDamage = 0;
  tile.unrest = 0;
  delete tile.mine;
  LW.tickEconomy(c, new E.RNG(7));
  const baselineHerbs = tile.economy.supply.herbs;

  tile.mine = { key: "cinnabar_pit", label: "Cinnabar & Herb Pit", good: "herbs", richness: 60, reserves: 5, output: 12 };
  const cloudmist = c.world.livingWorld.economy.factions.cloudmist;
  cloudmist.treasury = 117840;

  LW.tickEconomy(c, new E.RNG(7));
  const herbDelta = Math.round((tile.economy.supply.herbs - baselineHerbs) * 100) / 100;
  assert.ok(herbDelta > 0 && herbDelta <= 5.05, `herb mine delta ${herbDelta} bounded by remaining 5 reserves`);
  assert.equal(tile.mine.reserves, 0);
  assert.ok(cloudmist.treasury >= 117840 + cloudmist.netBalance, "rich sect treasury not truncated to 50000");

  // Regional market supply equals exact sum of tile supplies (including caravan cargo)
  for (const [pid, rm] of Object.entries(c.world.livingWorld.economy.regionalMarkets)) {
    const memberTiles = locs.filter(l => (l.provinceId != null ? String(l.provinceId) : (l.biome || "realm")) === pid);
    const tileGrain = Math.round(memberTiles.reduce((s, l) => s + l.economy.supply.grain, 0) * 100) / 100;
    assert.ok(Math.abs(rm.supply.grain - tileGrain) < 0.05, `regional market ${pid} includes caravan deliveries`);
  }
});

test("faction replacement reconciles replacedBy/lands and throne usurpation updates getSittingSovereign", () => {
  const c = makeChar("noble", 789, "standard", 5000);
  E.ensureEmpire(c);
  E.ensurePopulation(c, new E.RNG(11));
  const atlas = c.world.atlas;
  const rng = new E.RNG(99);

  // Replacement check
  const doomed = Object.values(atlas.factions).find(f => f.kind === "Lesser house" && !f.fell);
  doomed.strength = 10;
  LW.tickPolitics(c, rng, { forceReplacement: true });
  const rep = c.world.livingWorld.politics.replacedFactions.at(-1);
  assert.equal(atlas.factions[rep.fallen].replacedBy, rep.successor);
  assert.equal(atlas.factions[rep.fallen].lands.length, 0);
  for (const f of Object.values(atlas.factions)) {
    if (Array.isArray(f.vassals)) {
      assert.ok(!f.vassals.some(v => (typeof v === "string" ? v : v?.key) === rep.fallen), `${f.name} still lists fallen vassal`);
    }
  }
  const patron = atlas.factions[rep.patron];
  assert.ok(Array.isArray(patron?.vassals), "patron has vassals array");
  const entry = patron.vassals.find(v => v?.key === rep.successor);
  assert.deepEqual(entry, { key: rep.successor, name: atlas.factions[rep.successor].name, kind: atlas.factions[rep.successor].kind });

  // Throne usurpation check: live sitting sovereign, empire.sitting, pastSovereigns and dynasty dossier agree
  const priorSovereign = c.world.empire.sitting.name;
  const priorSurname = c.world.atlas.foundingSurname || c.world.imperialSurname;
  c.world.empire.stability = 15;
  LW.tickPolitics(c, rng, { forceChallenge: true, forceUsurp: true });
  const latestReign = atlas.dynasty.reigns.at(-1);
  const sitting = E.getSittingSovereign(c);
  assert.ok(sitting && !sitting.isPlayer);
  assert.equal(sitting.person.name, latestReign.name, "getSittingSovereign agrees with usurping reign");
  assert.equal(c.world.empire.sitting.name, latestReign.name, "empire.sitting updated atomically on usurpation");
  assert.equal(c.world.empire.pastSovereigns.at(-1).name, priorSovereign);
  assert.equal(c.world.empire.pastSovereigns.at(-1).fate, "usurpation", "usurpation recorded as usurpation, not abdication");
  // Re-running ensureEmpire must NOT record a second abdication or alter sitting
  const pastBefore = c.world.empire.pastSovereigns.length;
  E.ensureEmpire(c);
  assert.equal(c.world.empire.pastSovereigns.length, pastBefore);
  assert.equal(c.world.empire.sitting.name, latestReign.name);
  const dossier = F.factionDossier(c.world, atlas.factions.throne);
  const reignsRow = dossier.find(([k]) => k === "Reigns")[1];
  assert.ok(!reignsRow.includes(latestReign.surname + " " + latestReign.surname + " "), "no doubled surname in dynasty dossier");
  assert.ok(reignsRow.includes(priorSurname + " " + atlas.factions.throne.founder), "founding emperor retains founding surname after usurpation");

  // A second consecutive forced throne challenge cannot let the sitting sovereign usurp themselves
  const firstUsurperId = c.world.empire.sitting.id;
  c.world.empire.stability = 10;
  LW.tickPolitics(c, new E.RNG(9), { forceChallenge: true, forceUsurp: true });
  E.ensureEmpire(c);
  assert.notEqual(c.world.empire.sitting.id, firstUsurperId, "incumbent sovereign cannot usurp themselves");
  assert.equal(c.world.empire.sovereignCount, c.world.empire.pastSovereigns.length + 1, "sovereignCount equals pastSovereigns + 1");
  assert.equal(atlas.dynasty.reigns.filter(r => r.endYear == null).length, 1, "exactly one open reigning entry");
  assert.ok(atlas.dynasty.reigns.every(r => !r.sitting), "no stale sitting flag left on reigns");

  // Legacy path: ensureEmpire removes sitting (whether true or false) and closes an outdated open reign
  const legacyOpen = atlas.dynasty.reigns.at(-1);
  atlas.dynasty.reigns[0].sitting = false;
  legacyOpen.sitting = true;
  legacyOpen.fullName = "Legacy Prior Ruler";
  E.ensureEmpire(c);
  assert.notEqual(legacyOpen.endYear, null, "outdated open reign closed on ensureEmpire");
  assert.ok(atlas.dynasty.reigns.every(r => !Object.hasOwn(r, "sitting")), "ensureEmpire deletes legacy sitting property regardless of boolean value");
});

test("holistic coherence: lineage chronology, stronghold capture reconciliation, and cultivate yearly progression", () => {
  // 1. Seed 789 small 1000 RNG 210: no parent-child birthYear inversion in any house lineage
  const heir = L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
    backgroundKey: "imperial_heir", worldConfig: { size: "small", years: 1000, seed: 789 },
  });
  E.ensureEmpire(heir);
  E.ensurePopulation(heir, new E.RNG(11));
  for (const f of Object.values(heir.world.atlas.factions)) {
    if (!f.lineage?.length) continue;
    const byId = new Map(f.lineage.map(r => [r.id, r]));
    for (const row of f.lineage) {
      if (row.fatherId && byId.has(row.fatherId)) {
        assert.ok(byId.get(row.fatherId).birthYear < row.birthYear, `${f.key} ${row.id} born before father`);
      }
      if (row.motherId && byId.has(row.motherId)) {
        assert.ok(byId.get(row.motherId).birthYear < row.birthYear, `${f.key} ${row.id} born before mother`);
      }
    }
  }
  // Live sitting sovereign aligns with dynasty's current reigning entry
  const sitting = E.getSittingSovereign(heir);
  const lastReign = heir.world.atlas.dynasty.reigns.at(-1);
  assert.equal(lastReign.endYear, null);
  assert.equal(lastReign.name, sitting.person.name, "current reign matches live sitting sovereign");

  // 2. Capturing a stronghold tile clears stale strongholdOf and reconciles lands
  const stronghold = heir.world.locations.find(l => l.strongholdOf && !l.isCapital && !l.isIsland && !l.seatOf);
  if (stronghold) {
    const oldHolder = stronghold.strongholdOf;
    for (const l of heir.world.locations) { l.unrest = 0; if (l.economy) l.economy.wealthDisparity = 20; }
    stronghold.unrest = 95;
    LW.tickPolitics(heir, new E.RNG(9), { forceRebellion: true });
    assert.equal(stronghold.domain, "rebel0");
    assert.equal(stronghold.strongholdOf, undefined, "captured stronghold clears stale strongholdOf");
    assert.equal(stronghold.formerStrongholdOf, oldHolder);
    assert.ok(!heir.world.atlas.factions[oldHolder].lands.includes(stronghold.id), "old holder lands updated");
  }

  // 3. Multi-year cultivate advances world.year in lockstep with c.age
  Object.assign(heir, { awakened: true, alive: true, realm: 2, stage: 0, maxAge: 500 });
  E.ensureCultivationMethods(heir);
  const ageBefore = heir.age;
  const yearBefore = heir.world.year || 0;
  E.cultivate(heir, new E.RNG(15), 3);
  assert.equal(heir.age, ageBefore + 3);
  assert.equal(heir.world.year, yearBefore + 3, "cultivate advances world.year in lockstep with age");
});
