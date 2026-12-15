import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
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
