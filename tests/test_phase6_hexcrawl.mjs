import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../web/data.js";
import * as E from "../web/engine.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as Hx from "../web/hexcrawl.js";
import * as LW from "../web/living-world.js";
import * as Codex from "../web/codex.js";
import { ROUTE_ENCOUNTER_TEMPLATES, HIDDEN_SITE_NAMES } from "../web/world-prose.js";

const born = (backgroundKey = "peasant", seed = 789) => L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
  backgroundKey, worldConfig: { size: "small", years: 1000, seed },
});
const shared = born();
const locsOf = c => c.world.locations;
// A fresh deep copy of the shared character, so tests never leak state.
const fresh = () => E.migrateSave(JSON.parse(JSON.stringify(shared)), new E.RNG(3));
const farthest = (c, from = c.location) => locsOf(c).reduce((best, l) =>
  (W.path(c, from, l.id)?.length || 0) > (W.path(c, from, best.id)?.length || 0) ? l : best);
const tile = (id, extra = {}) => ({ id, links: [], roadLinks: [], waterwayLinks: [], biome: "azuredomain", ...extra });

test("edges are priced by terrain, roads, waterways, straits, flight and teleport", () => {
  const c = { realm: 0, bodyRealm: 0, movementArts: [] };
  const a = tile(0);
  const cost = (terrain, extra = {}, mode = "walk", opts = {}) => Hx.edgeCost(c, a, tile(1, { terrain, ...extra }), mode, opts);
  assert.equal(cost("plains"), 1);
  assert.ok(cost("forest") > cost("plains"));
  assert.ok(cost("wetlands") > cost("forest"));
  assert.ok(cost("peaks") > cost("wetlands"));
  assert.ok(cost("badlands") > cost("forest") && cost("badlands") < cost("peaks"));
  assert.ok(cost("island") > cost("plains"));
  assert.equal(cost("plains", { forbiddenZone: "fz0" }), 1 + Hx.FORBIDDEN_COST);
  // Roads and waterways ease the same ground.
  const road = Hx.edgeCost(c, tile(0, { roadLinks: [1] }), tile(1, { terrain: "peaks" }), "walk");
  const river = Hx.edgeCost(c, tile(0, { waterwayLinks: [1] }), tile(1, { terrain: "peaks" }), "walk");
  const boat = Hx.edgeCost(c, tile(0, { waterwayLinks: [1] }), tile(1, { terrain: "peaks" }), "sea");
  assert.ok(road < cost("peaks") && river < cost("peaks") && boat < river);
  // Straits: crossing to an isle is dear on foot, cheap by sea lane.
  const strait = mode => Hx.edgeCost(c, tile(0, { terrain: "plains" }), tile(1, { terrain: "island", isIsland: true, island: "is0" }), mode);
  assert.equal(Hx.edgeKind(tile(0), tile(1, { isIsland: true })), "sea");
  assert.ok(strait("sea") < strait("walk"));
  // Flight flattens rough ground; teleport arrays jump cheaply.
  assert.ok(cost("peaks", {}, "flight") < cost("peaks") && cost("peaks", {}, "flight") === cost("plains", {}, "flight"));
  assert.equal(cost("peaks", {}, "walk", { teleport: true }), Hx.TELEPORT_COST);
  // Movement art and body tempering ease rough off-road terrain.
  const nimble = { realm: 0, bodyRealm: 4, movementArts: ["shrink_inch"] };
  assert.ok(Hx.edgeCost(nimble, a, tile(1, { terrain: "peaks" })) < cost("peaks"));
  assert.equal(Hx.edgeCost(nimble, a, tile(1, { terrain: "plains" })), cost("plains"));
});

test("flight needs Golden Core or an adept flight art", () => {
  assert.equal(Hx.canFly({ realm: 3, movementArts: [] }), false);
  assert.equal(Hx.canFly({ realm: 4, movementArts: [] }), true);
  assert.equal(Hx.canFly({ realm: 1, movementArts: ["cloudstride"], moveMastery: { cloudstride: 0 } }), false);
  assert.equal(Hx.canFly({ realm: 1, movementArts: ["cloudstride"], moveMastery: { cloudstride: E.MOVE_FULL } }), true);
});

test("legacy travel helpers stay hop-based and backward-compatible", () => {
  const c = fresh(), dest = farthest(c);
  const route = W.path(c, c.location, dest.id);
  assert.equal(W.travelHops(c, dest.id), route.length - 1);
  assert.equal(E.travelDeeds(c, dest.id), Math.max(1, Math.ceil((route.length - 1) / E.hopsPerDeed(c))));
  const leg = E.journeyLeg(c, dest.id, 3);
  assert.deepEqual(Object.keys(leg).sort(), ["arriveId", "deeds", "hops", "left"]);
  assert.equal(leg.arriveId, route[leg.hops]);
  assert.equal(W.travelDistances(c)[dest.id], route.length - 1);
  // The planned leg has the same shape plus the plan, and always progresses.
  const planned = E.plannedJourneyLeg(c, dest.id, 3, { mode: "walk" });
  for (const k of ["arriveId", "deeds", "hops", "left"]) assert.ok(k in planned, k);
  assert.ok(planned.deeds >= 1 && planned.deeds <= 3 && planned.hops >= 1);
  assert.equal(planned.arriveId, planned.plan.path[planned.hops]);
});

test("planRoute walks, flies, sails, teleports, rides caravans and picks the best", () => {
  const c = fresh(), dest = farthest(c);
  const walk = Hx.planRoute(c, c.location, dest.id, { mode: "walk" });
  assert.equal(walk.path[0], c.location);
  assert.equal(walk.path.at(-1), dest.id);
  assert.equal(walk.legs.length, walk.hops);
  assert.equal(walk.cost, Math.round(walk.legs.reduce((s, l) => s + l.cost, 0) * 100) / 100);
  assert.equal(walk.deeds, Math.max(1, Math.ceil(walk.cost / walk.pace - 1e-9)));
  assert.equal(walk.stops.length, walk.deeds);
  assert.equal(walk.stops.at(-1), dest.id);
  assert.ok(walk.danger >= 0 && walk.danger <= 100);
  // Flight: unavailable to a mortal (falls back), cheaper once Golden Core.
  const grounded = Hx.planRoute(c, c.location, dest.id, { mode: "flight" });
  assert.equal(grounded.mode, "walk");
  assert.ok(grounded.fallback);
  c.realm = 4;
  const fly = Hx.planRoute(c, c.location, dest.id, { mode: "flight", pace: walk.pace });
  assert.equal(fly.mode, "flight");
  assert.ok(fly.cost < walk.cost, `flight ${fly.cost} < walk ${walk.cost}`);
  assert.ok(fly.danger <= walk.danger);
  c.realm = 0;
  // Teleport arrays at both ends: one cheap jump.
  const start = W.locById(c, c.location);
  start.landmark = { key: "teleport_array" };
  dest.landmark = { key: "teleport_array" };
  const tp = Hx.planRoute(c, c.location, dest.id, { mode: "teleport" });
  assert.equal(tp.mode, "teleport");
  assert.equal(tp.teleports, 1);
  assert.ok(tp.cost <= Hx.TELEPORT_COST + 1e-9 && tp.deeds === 1);
  assert.equal(tp.legs[0].kind, "teleport");
  const auto = Hx.planRoute(c, c.location, dest.id, { mode: "auto" });
  assert.equal(auto.mode, "teleport");
  assert.ok(auto.auto);
  start.landmark = null; dest.landmark = null;
  // Sea: an isle is reached across a strait, cheaper by sea lane than on foot.
  const isle = locsOf(c).find(l => l.isIsland);
  if (isle) {
    const onFoot = Hx.planRoute(c, c.location, isle.id, { mode: "walk" });
    const bySea = Hx.planRoute(c, c.location, isle.id, { mode: "sea" });
    assert.ok(onFoot.seaCrossings >= 1 && bySea.seaCrossings >= 1);
    assert.ok(bySea.cost < onFoot.cost);
    assert.ok(onFoot.legs.some(l => l.kind === "sea"));
  }
  // Auto never does worse than walking.
  const best = Hx.planRoute(c, c.location, dest.id, { mode: "auto" });
  assert.ok(best.deeds <= walk.deeds);
  // Same place: an empty plan.
  assert.equal(Hx.planRoute(c, c.location, c.location).deeds, 0);
  assert.equal(Hx.planRoute(c, c.location, 99999), null);
});

test("companions and caravan escorts lower route danger", () => {
  const c = fresh();
  const routes = c.world.atlas.routes.tradeRoutes.filter(r => r.kind === "caravan" && r.path.length >= 3);
  const caravans = c.world.livingWorld.economy.caravans;
  const cv = caravans.find(x => routes.some(r => r.id === x.routeId));
  assert.ok(cv, "a living caravan runs a trade road");
  cv.disrupted = false;
  const [from, to] = [cv.path[0], cv.path.at(-1)];
  const alone = Hx.planRoute(c, from, to, { mode: "walk", companions: 0 });
  const party = Hx.planRoute(c, from, to, { mode: "walk", companions: 3 });
  assert.equal(party.companions.length, 3);
  assert.ok(party.danger <= alone.danger && party.legs.every((l, i) => l.danger <= alone.legs[i].danger));
  if (alone.danger > 5) assert.ok(party.danger < alone.danger);
  const ride = Hx.planRoute(c, from, to, { mode: "caravan", companions: 0 });
  assert.ok(ride.escort, "caravan detected on the shared trade road");
  assert.equal(ride.escort.id, Hx.caravanEscortFor(c, ride.path).id);
  assert.ok(ride.escort.sharedSteps >= 1 && ride.escort.coverage > 0);
  const rideAlone = Hx.planRoute(c, from, to, { mode: "walk", companions: 0 });
  assert.ok(ride.danger <= rideAlone.danger);
  // Real relationships: a living Dao companion travels with you.
  c.relationships = [{ name: "Su Mei", alive: true, realm: 2, role: "companion", affinity: 80 }, { name: "Dead Friend", alive: false, realm: 3, sworn: true }];
  assert.deepEqual(Hx.travellingCompanions(c).map(n => n.name), ["Su Mei"]);
  assert.deepEqual(Hx.planRoute(c, from, to, { mode: "walk" }).companions, ["Su Mei"]);
  // Disrupted caravans do not escort.
  for (const x of caravans) x.disrupted = true;
  assert.equal(Hx.caravanEscortFor(c, ride.path), null);
});

test("danger estimates weigh terrain, region, unrest, forbidden zones, war damage and herds", () => {
  const c = fresh();
  const base = tile(5, { terrain: "plains", unrest: 0, type: "wild" });
  const d0 = Hx.hexDanger(c, base);
  assert.ok(Hx.hexDanger(c, { ...base, terrain: "peaks" }) > d0);
  assert.ok(Hx.hexDanger(c, { ...base, biome: "demonwastes" }) > d0);
  assert.ok(Hx.hexDanger(c, { ...base, unrest: 80 }) > d0);
  assert.ok(Hx.hexDanger(c, { ...base, forbiddenZone: "fz0" }) >= d0 + 25);
  assert.ok(Hx.hexDanger(c, { ...base, economy: { warDamage: 80 } }) > d0);
  const herdTile = (c.world.atlas.beastMigrations || [])[0]?.route?.[1];
  if (herdTile != null) {
    const l = W.locById(c, herdTile);
    const withHerd = Hx.hexDanger(c, l);
    const saved = c.world.atlas.beastMigrations;
    c.world.atlas.beastMigrations = [];
    assert.ok(withHerd > Hx.hexDanger(c, l));
    c.world.atlas.beastMigrations = saved;
  }
  for (const l of locsOf(c)) { const d = Hx.hexDanger(c, l); assert.ok(d >= 0 && d <= 100); }
  assert.equal(Hx.hexDanger(c, { ...base, terrain: "peaks", forbiddenZone: "x", unrest: 100, biome: "demonwastes", economy: { warDamage: 100 } }), 100);
});

test("route encounters draw from the matching prose and are deterministic", () => {
  const c = fresh(), dest = farthest(c);
  const plan = Hx.planRoute(c, c.location, dest.id, { mode: "walk" });
  const leg = plan.legs[0];
  const a = Hx.rollRouteEncounter(c, leg, new E.RNG(42), { force: true });
  const b = Hx.rollRouteEncounter(c, leg, new E.RNG(42), { force: true });
  assert.deepEqual(a, b);
  const site = W.locById(c, leg.to).name;
  assert.ok(a.text.includes(site), a.text);
  assert.ok(ROUTE_ENCOUNTER_TEMPLATES[a.kind]);
  const tp = Hx.rollRouteEncounter(c, { ...leg, kind: "teleport", danger: 2 }, new E.RNG(1), { force: true });
  assert.equal(tp.kind, "teleport");
  assert.equal(tp.hostile, false);
  const sky = Hx.rollRouteEncounter(c, { ...leg, migration: null }, new E.RNG(1), { force: true, mode: "flight" });
  assert.equal(sky.kind, "flight");
  const escort = Hx.rollRouteEncounter(c, { ...leg, escorted: true }, new E.RNG(1), { force: true, escort: { name: "Jade Caravan Road" } });
  assert.equal(escort.kind, "caravan");
  assert.ok(escort.text.includes("Jade Caravan Road"));
  const herd = Hx.rollRouteEncounter(c, { ...leg, kind: "terrain", migration: "Stone-Back Earth Wyrms" }, new E.RNG(1), { force: true });
  assert.equal(herd.kind, "beast_migration");
  assert.ok(herd.text.includes("Stone-Back Earth Wyrms"));
  assert.equal(Hx.rollRouteEncounter(c, { ...leg, kind: "terrain", terrain: "peaks", migration: null, forbidden: null }, new E.RNG(1), { force: true }).kind, "peaks");
  assert.equal(Hx.rollRouteEncounter(c, { ...leg, kind: "sea", migration: null, forbidden: null }, new E.RNG(1), { force: true }).kind, "sea");
  assert.equal(Hx.rollRouteEncounter(c, { ...leg, forbidden: "fz0", migration: null }, new E.RNG(1), { force: true }).kind, "forbidden");
  // A quiet road sometimes stays quiet; danger makes encounters likelier.
  const rng = new E.RNG(7);
  let calm = 0, wild = 0;
  for (let i = 0; i < 400; i++) {
    if (Hx.rollRouteEncounter(c, { ...leg, danger: 0 }, rng)) calm++;
    if (Hx.rollRouteEncounter(c, { ...leg, danger: 100 }, rng)) wild++;
  }
  assert.ok(calm < wild && calm < 400);
  // Hostile roads wound but never kill.
  c.hp = 2;
  Hx.applyRouteEncounter(c, { text: "x", effect: { hp: -50 } });
  assert.equal(c.hp, 1);
});

test("background knowledge reveals capital, birthplace, home province, clan lands and taught seats", () => {
  const c = fresh();
  delete c.exploredHexes;
  Hx.ensureExploration(c);
  const capital = E.getImperialCapital(c);
  const birth = W.locById(c, c.birthLocId);
  assert.ok(Hx.isExplored(c, capital.id));
  assert.ok(Hx.isExplored(c, birth.id));
  if (birth.provinceId != null && !birth.isIsland) for (const id of Hx.provinceHexes(c, birth.provinceId)) assert.ok(Hx.isExplored(c, id));
  if (c.clan?.seatLoc != null) assert.ok(Hx.isExplored(c, c.clan.seatLoc));
  assert.ok(Hx.explorationStats(c).known < locsOf(c).length, "some of the world stays under fog");
  // A noble upbringing teaches the Great Sect seats; a peasant's does not.
  const greatSeats = Object.values(c.world.atlas.factions).filter(f => f.kind === "Great sect" && !f.fell).map(f => f.seat);
  const noble = { ...c, backgroundKey: "noble" };
  const peasant = { ...c, backgroundKey: "peasant" };
  const nobleKnows = new Set(Hx.backgroundKnowledge(noble)), peasantKnows = new Set(Hx.backgroundKnowledge(peasant));
  for (const s of greatSeats) assert.ok(nobleKnows.has(s));
  assert.ok(greatSeats.some(s => !peasantKnows.has(s)));
  assert.ok(nobleKnows.size > peasantKnows.size);
  // Idempotent.
  const before = c.exploredHexes.slice();
  Hx.ensureExploration(c);
  assert.deepEqual(c.exploredHexes, before);
});

test("maps, rumors, scouting and travel chart the fog", () => {
  const c = fresh();
  c.exploredHexes = [c.location];
  // Maps reveal a whole province.
  const prov = c.world.atlas.provinces.find(p => Hx.provinceHexes(c, p.id).some(id => !Hx.isExplored(c, id)));
  const r = Hx.revealProvinceMap(c, prov.id);
  assert.ok(r.count > 0 && r.text.includes(prov.name) && r.text.includes(String(r.count)));
  for (const id of Hx.provinceHexes(c, prov.id)) assert.ok(Hx.isExplored(c, id));
  assert.equal(Hx.revealProvinceMap(c, prov.id).count, 0);
  // Buying a chart: needs a market and stones.
  const market = locsOf(c).find(l => W.locMarket(l));
  c.location = market.id; W.syncLocation(c);
  const other = c.world.atlas.provinces.find(p => Hx.provinceHexes(c, p.id).some(id => !Hx.isExplored(c, id)));
  c.spiritStones = 0;
  assert.match(Hx.buyProvinceMap(c, other.id)[0], /costs \d+ stones/);
  c.spiritStones = 10000;
  const price = Hx.mapPrice(c, other.id);
  const msgs = Hx.buyProvinceMap(c, other.id);
  assert.equal(c.spiritStones, 10000 - price);
  assert.ok(msgs[0].includes(other.name));
  assert.ok(c.hexcrawl.maps.includes(other.id));
  // Island charts.
  const isle = c.world.atlas.islands?.[0];
  if (isle) { Hx.revealProvinceMap(c, isle.id); for (const id of isle.tiles) assert.ok(Hx.isExplored(c, id)); }
  // Rumors: teahouse talk, calamities and caravans.
  c.exploredHexes = [c.location];
  const target = farthest(c);
  E.recordRumor(c, "A sword-light was seen in the far hills.", "world", target.id);
  c.world.calamities.push({ key: "x", locations: [locsOf(c).at(-1).id], endAge: c.age + 5 });
  const sites = Hx.rumoredSites(c);
  assert.ok(sites.some(s => s.locId === target.id && s.kind === "rumor"));
  assert.ok(sites.some(s => s.kind === "calamity"));
  assert.ok(sites.some(s => s.kind === "caravan"));
  const rumor = Hx.revealFromRumor(c, target.id);
  assert.ok(Hx.isExplored(c, target.id) && rumor.text.includes(target.name));
  assert.ok(Hx.gatherRumors(c, 10).length >= 1);
  assert.ok(Hx.isExplored(c, locsOf(c).at(-1).id));
  // Scouting and travel reveal rings of hexes.
  c.exploredHexes = [];
  const n1 = Hx.revealAround(c, c.location, 1);
  assert.equal(n1, 1 + W.locById(c, c.location).links.length);
  assert.ok(Hx.scoutAround(c)[0].includes("chart"));
  c.exploredHexes = [c.location];
  const leg = E.plannedJourneyLeg(c, target.id, 3, { mode: "walk" });
  Hx.revealPath(c, [c.location, ...leg.legs.map(l => l.to)], 1);
  for (const l of leg.legs) assert.ok(Hx.isExplored(c, l.to));
  assert.deepEqual(c.exploredHexes, [...new Set(c.exploredHexes)].sort((a, b) => a - b));
});

test("exploring uncovers caves, tombs of recorded figures and hidden vein sites, once each", () => {
  const c = fresh();
  const all = locsOf(c).flatMap(l => Hx.hiddenSitesAt(c, l));
  // Deterministic for a seed.
  assert.deepEqual(all, locsOf(c).flatMap(l => Hx.hiddenSitesAt(c, l)));
  for (const kind of ["cave", "tomb", "hidden"]) assert.ok(all.some(s => s.kind === kind), kind);
  for (const s of all) assert.ok(HIDDEN_SITE_NAMES[s.kind].some(([n]) => s.name.startsWith(n)));
  // Phase 4 tombs carry their figure.
  const tombLoc = locsOf(c).find(l => l.tomb);
  assert.ok(tombLoc, "Phase 4 placed a tomb");
  const tombSite = Hx.hiddenSitesAt(c, tombLoc).find(s => s.kind === "tomb");
  const record = c.world.atlas.tombs.find(t => t.id === tombLoc.tomb);
  assert.equal(tombSite.tombId, record.id);
  assert.equal(tombSite.figureId, record.figure);
  // Blessed lands and secret realms hook hidden sites.
  const blessed = locsOf(c).find(l => l.blessedLand);
  if (blessed) assert.ok(Hx.hiddenSitesAt(c, blessed).find(s => s.kind === "hidden")?.blessedLand === blessed.blessedLand);
  // Explore the tomb hex until everything is found; nothing is recorded twice.
  c.location = tombLoc.id; W.syncLocation(c);
  const expected = Hx.hiddenSitesAt(c, tombLoc).length;
  const rng = new E.RNG(9);
  const stones = c.spiritStones;
  let found = 0;
  for (let i = 0; i < 12; i++) if (Hx.exploreHex(c, rng).found) found++;
  assert.equal(found, expected);
  const here = Hx.discoveriesAt(c, tombLoc.id);
  assert.equal(here.length, expected);
  const tomb = here.find(d => d.kind === "tomb");
  assert.equal(tomb.figureId, record.figure);
  assert.ok(tomb.text.includes(tombLoc.name));
  assert.ok(c.spiritStones > stones);
  assert.equal(record.discoveredBy, c.name);
  assert.match(Hx.exploreHex(c, rng).messages[0], /nothing more/);
  assert.equal(new Set(c.worldDiscoveries.map(d => d.id)).size, c.worldDiscoveries.length);
  // A cave elsewhere.
  const caveLoc = locsOf(c).find(l => Hx.hiddenSitesAt(c, l).some(s => s.kind === "cave"));
  for (let i = 0; i < 8; i++) Hx.exploreHex(c, rng, caveLoc.id);
  assert.ok(Hx.discoveriesAt(c, caveLoc.id).some(d => d.kind === "cave" && d.text.includes(caveLoc.name)));
});

test("gathering and hunting scale with terrain, vein, climate and migrating herds", () => {
  const c = fresh();
  const lush = tile(1, { terrain: "forest", vein: 5, climate: "monsoon", rainfall: 90 });
  const barren = tile(2, { terrain: "badlands", vein: 1, climate: "arid", rainfall: 10 });
  assert.ok(Hx.gatherYield(c, lush) > Hx.gatherYield(c, barren) * 3);
  assert.ok(Hx.gatherYield(c, { ...lush, veinDepletion: 100 }) < Hx.gatherYield(c, lush));
  assert.ok(Hx.huntYield(c, tile(3, { terrain: "peaks", type: "wild", biome: "starfall" })) > Hx.huntYield(c, tile(4, { terrain: "plains", type: "city" })));
  const herd = c.world.atlas.beastMigrations[0];
  const herdLoc = W.locById(c, herd.route[0]);
  c.age = ["spring", "summer", "autumn", "winter"].indexOf(herd.season);
  const withHerd = Hx.huntYield(c, herdLoc);
  assert.ok(Hx.migrationsPassing(c, herdLoc.id).length >= 1);
  c.age += 1;
  assert.ok(Hx.huntYield(c, herdLoc) < withHerd);
  c.age -= 1;
  // Actions pay out, use the prose, and log the grounds once.
  c.location = herdLoc.id; W.syncLocation(c);
  const herbs = c.herbs || 0, stones = c.spiritStones || 0;
  const g = Hx.gatherAtHex(c, new E.RNG(4));
  assert.equal(c.herbs, herbs + g.yield);
  assert.ok(g.messages[0].includes(herdLoc.name) && g.messages[0].includes(String(g.yield)));
  const h = Hx.huntAtHex(c, new E.RNG(4));
  assert.equal(h.herd, herd.name);
  assert.ok(c.spiritStones === stones + h.yield);
  assert.ok(h.messages.some(m => m.includes(herd.name)));
  Hx.gatherAtHex(c, new E.RNG(5));
  const grounds = c.worldDiscoveries.filter(d => d.id === `gather:${herdLoc.id}`);
  assert.equal(grounds.length, 1);
  assert.equal(grounds[0].times, 2);
  assert.ok(herdLoc.veinDepletion > 0);
});

test("discoveries surface in the Codex with search and badges", () => {
  const c = fresh();
  const caveLoc = locsOf(c).find(l => Hx.hiddenSitesAt(c, l).some(s => s.kind === "cave"));
  const rng = new E.RNG(2);
  for (let i = 0; i < 8; i++) Hx.exploreHex(c, rng, caveLoc.id);
  const cave = c.worldDiscoveries.find(d => d.kind === "cave");
  const entries = Codex.discoveryCodexEntries(c);
  assert.equal(entries.length, c.worldDiscoveries.length);
  const entry = entries.find(e => e.discovery.id === cave.id);
  const got = Codex.getCodexEntry(entry.id, c);
  assert.equal(got.title, cave.name);
  assert.equal(got.kindLabel, "Expedition Discovery");
  assert.ok(got.badges.some(b => b.label === "Discovered"));
  assert.equal(Codex.getCodexEntry(entry.id), null, "discoveries are per character");
  const word = cave.name.split(" ")[0].toLowerCase();
  assert.ok(Codex.searchCodex(word, 60, c).some(e => e.id === entry.id));
  assert.ok(!Codex.searchCodex(word, 60).some(e => e.id === entry.id));
  assert.ok(Codex.entriesInCategory("world", c).some(e => e.id === entry.id));
  const guide = Codex.getCodexEntry("guide_expeditions", c);
  assert.ok(guide.related.includes(entry.id));
  assert.ok(guide.badges.some(b => /hexes charted/.test(b.label)));
  assert.ok(guide.badges.some(b => /discover/.test(b.label)));
  const world = Codex.listCodexCategories(c).find(x => x.id === "world");
  assert.equal(world.count, Codex.entriesInCategory("world", c).length);
  assert.deepEqual(Codex.validateCodexLinks(), []);
});

test("exploration and discoveries survive save/load and migrate legacy saves idempotently", () => {
  const c = fresh();
  const tombLoc = locsOf(c).find(l => l.tomb);
  for (let i = 0; i < 10; i++) Hx.exploreHex(c, new E.RNG(i), tombLoc.id);
  Hx.revealProvinceMap(c, c.world.atlas.provinces[1].id);
  Hx.setTravelMode(c, "sea");
  const known = c.exploredHexes.slice(), finds = JSON.parse(JSON.stringify(c.worldDiscoveries));
  assert.ok(finds.length >= 1);
  const loaded = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(8));
  assert.deepEqual(loaded.exploredHexes, known);
  assert.deepEqual(loaded.worldDiscoveries, finds);
  assert.equal(Hx.travelMode(loaded), "sea");
  // Duplicates from a corrupted save are cleaned.
  const dup = JSON.parse(JSON.stringify(c));
  dup.worldDiscoveries.push({ ...dup.worldDiscoveries[0] });
  dup.exploredHexes.push(dup.exploredHexes[0], -4, 1e9);
  const cleaned = E.migrateSave(dup, new E.RNG(8));
  assert.equal(cleaned.worldDiscoveries.length, finds.length);
  assert.deepEqual(cleaned.exploredHexes, known);
  // A legacy save without Phase 6 fields gains background knowledge once.
  const legacy = JSON.parse(JSON.stringify(shared));
  delete legacy.exploredHexes; delete legacy.worldDiscoveries; delete legacy.hexcrawl;
  const once = E.migrateSave(legacy, new E.RNG(8));
  assert.ok(Array.isArray(once.exploredHexes) && once.exploredHexes.length > 0);
  assert.deepEqual(once.worldDiscoveries, []);
  assert.equal(once.hexcrawl.mode, "auto");
  const twice = E.migrateSave(JSON.parse(JSON.stringify(once)), new E.RNG(9));
  assert.deepEqual(twice.exploredHexes, once.exploredHexes);
  assert.deepEqual(twice.hexcrawl, once.hexcrawl);
  // A save from before the atlas (no world at all) still initializes cleanly.
  const bare = { name: "Old Soul", age: 20, saveVersion: 1 };
  const migrated = E.migrateSave(bare, new E.RNG(5));
  assert.ok(Array.isArray(migrated.exploredHexes) && migrated.exploredHexes.includes(migrated.location));
  assert.ok(Array.isArray(migrated.worldDiscoveries));
  assert.ok(Hx.planRoute(migrated, migrated.location, migrated.world.locations.at(-1).id, { mode: "auto" }).deeds >= 1);
});

/* ---------------- Codex Phase 6 review: regression tests ---------------- */
import { readFileSync } from "node:fs";
const uiSource = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
const fnBody = (src, name) => {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name);
  const next = src.indexOf("\nfunction ", start + 10);
  return src.slice(start, next < 0 ? undefined : next);
};
// Flatten the realm into roadless peaks so one neighbouring hop costs exactly 2.5.
function peaksWorld(c) {
  for (const l of locsOf(c)) { l.terrain = "peaks"; l.roadLinks = []; l.waterwayLinks = []; l.forbiddenZone = null; l.landmark = null; }
  c.movementArts = []; c.bodyRealm = 0; c.realm = 0;
  const start = W.locById(c, c.location);
  const next = locsOf(c).find(l => start.links.includes(l.id) && !!l.isIsland === !!start.isIsland && l.island === start.island);
  assert.ok(next, "a same-shore neighbour");
  return { start, next };
}

test("review #1: a 2.5-cost peak at pace 1 takes 3 deeds, carrying progress across deeds, years and saves", () => {
  let c = fresh();
  const { start, next } = peaksWorld(c);
  const opts = { mode: "walk", pace: 1 };
  const plan = Hx.planRoute(c, start.id, next.id, opts);
  assert.equal(plan.hops, 1);
  assert.equal(plan.cost, 2.5);
  assert.equal(plan.deeds, 3);
  assert.deepEqual(plan.stops, [start.id, start.id, next.id]);
  assert.equal(E.plannedTravelDeeds(c, next.id, opts), 3);
  // One deed per "year", saving and reloading between them, exactly as travelTo commits it.
  const seen = [], quotes = [];
  let spent = 0;
  for (let k = 1; k <= 3; k++) {
    quotes.push(E.plannedTravelDeeds(c, next.id, opts));
    const leg = E.plannedJourneyLeg(c, next.id, 1, opts);
    assert.equal(leg.deeds, 1);
    spent += leg.deeds;
    c.location = leg.arriveId;
    c.journeyTo = leg.arriveId === next.id ? null : next.id;
    Hx.recordJourneyProgress(c, leg.plan, leg);
    seen.push(leg.arriveId);
    if (k < 3) {
      assert.equal(leg.hops, 0, `deed ${k} does not yet cross the peak`);
      assert.equal(c.journeyProgress.paid, k);
      assert.equal(c.journeyProgress.next, next.id);
    } else assert.equal(c.journeyProgress, null, "arrival clears the carried progress");
    c = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(10 + k));   // a save between years
  }
  assert.deepEqual(seen, plan.stops, "executed stops match the preview");
  assert.equal(spent, plan.deeds);
  assert.deepEqual(quotes, [3, 2, 1]);
  assert.equal(c.location, next.id);
  // Multi-deed parity on a long route: one year of 3 deeds or three of 1 land on the same stops.
  const d = fresh(); peaksWorld(d);
  const far = farthest(d);
  const long = Hx.planRoute(d, d.location, far.id, opts);
  const year = E.plannedJourneyLeg(d, far.id, 3, opts);
  assert.equal(year.arriveId, long.stops[Math.min(3, long.deeds) - 1]);
  let total = 0;
  for (let k = 0; k < long.deeds; k++) {
    const leg = E.plannedJourneyLeg(d, far.id, 1, opts);
    assert.equal(leg.arriveId, long.stops[k], `stop ${k + 1}`);
    total += leg.deeds;
    d.location = leg.arriveId; d.journeyTo = leg.left ? far.id : null;
    Hx.recordJourneyProgress(d, leg.plan, leg);
  }
  assert.equal(total, long.deeds);
  assert.equal(d.location, far.id);
  // Changing the target (or the mode) drops the carried progress.
  const e = fresh(); const pe = peaksWorld(e);
  const first = E.plannedJourneyLeg(e, pe.next.id, 1, opts);
  e.journeyTo = pe.next.id; Hx.recordJourneyProgress(e, first.plan, first);
  assert.equal(Hx.planRoute(e, e.location, pe.next.id, opts).deeds, 2);
  assert.equal(Hx.planRoute(e, e.location, pe.next.id, { ...opts, mode: "sea" }).paid, 0);
  e.journeyTo = farthest(e).id;
  assert.equal(Hx.planRoute(e, e.location, pe.next.id, opts).deeds, 3);
  assert.equal(E.migrateSave(JSON.parse(JSON.stringify(e)), new E.RNG(4)).journeyProgress, null);
});

test("review #3: adjacent teleport arrays jump instead of walking", () => {
  const c = fresh();
  const { start, next } = peaksWorld(c);
  start.landmark = { key: "teleport_array" };
  next.landmark = { key: "teleport_array" };
  const tp = Hx.planRoute(c, start.id, next.id, { mode: "teleport", pace: 1 });
  assert.equal(tp.hops, 1);
  assert.equal(tp.legs[0].kind, "teleport");
  assert.equal(tp.cost, Hx.TELEPORT_COST);
  assert.equal(tp.deeds, 1);
  // Walking the same adjacent pair still pays the peak.
  assert.equal(Hx.planRoute(c, start.id, next.id, { mode: "walk", pace: 1 }).cost, 2.5);
});

test("review #4: mode 'caravan' with no escorting caravan prices and encounters as a walk", () => {
  const c = fresh(), dest = farthest(c);
  for (const cv of c.world.livingWorld.economy.caravans) cv.disrupted = true;
  const walk = Hx.planRoute(c, c.location, dest.id, { mode: "walk", companions: 0 });
  const ride = Hx.planRoute(c, c.location, dest.id, { mode: "caravan", companions: 0 });
  assert.equal(ride.escort, null);
  assert.equal(ride.mode, "walk");
  assert.equal(ride.requested, "caravan");
  assert.ok(ride.fallback);
  assert.equal(ride.cost, walk.cost);
  assert.deepEqual(ride.legs.map(l => l.cost), walk.legs.map(l => l.cost));
  assert.deepEqual(ride.legs.map(l => l.danger), walk.legs.map(l => l.danger));
  assert.ok(ride.legs.every(l => !l.escorted));
  for (const leg of ride.legs) {
    const enc = Hx.rollRouteEncounter(c, leg, new E.RNG(1), { force: true, mode: "caravan", escort: ride.escort });
    assert.notEqual(enc.kind, "caravan");
  }
  // A real escort: caravan pricing and caravan tales only on the legs it rides.
  const d = fresh();
  const routes = d.world.atlas.routes.tradeRoutes.filter(r => r.kind === "caravan" && r.path.length >= 3);
  const cv = d.world.livingWorld.economy.caravans.find(x => routes.some(r => r.id === x.routeId));
  cv.disrupted = false;
  const with_ = Hx.planRoute(d, cv.path[0], cv.path.at(-1), { mode: "caravan", companions: 0 });
  assert.ok(with_.escort && with_.legs.some(l => l.escorted));
  for (const leg of with_.legs) {
    const enc = Hx.rollRouteEncounter(d, leg, new E.RNG(1), { force: true, mode: with_.mode, escort: with_.escort });
    if (leg.escorted) assert.equal(enc.kind, "caravan");
    else assert.notEqual(enc.kind, "caravan");
  }
});

test("review #2: the location card hides uncharted biome, type, lore, garrisons, events and residents", () => {
  const c = fresh();
  c.age = 20;
  c.awakened = true;
  const hidden = locsOf(c).find(l => !Hx.isRevealed(c, l.id) && l.id !== c.location);
  assert.ok(hidden, "some hex is uncharted");
  assert.equal(Hx.isRevealed(c, c.location), true);
  // Seed sensitive local details on the uncharted hex to prove none leak before it is charted.
  hidden.ruinOf = "cloudmist";
  hidden.sectKey = "cloudmist";
  c.world.calamities = [{ key: Object.keys(D.CALAMITY_BY_KEY)[0], locations: [hidden.id], endAge: c.age + 3 }];
  c.world.gatherings = [{ name: "Secret Lotus Market", type: Object.keys(D.GATHERING_TYPES)[0], locId: hidden.id, active: true }];
  c.world.echoes = [{ name: "Ancient Echo Sage", locId: hidden.id, resolved: false, conquered: false }];
  c.world.starfalls = [{ locId: hidden.id, spawnedAge: c.age, expiresAge: c.age + 3, starCores: 2, harvested: false, rivalClaimed: false }];

  // Execute the actual openLocationCard body against a lightweight stub DOM.
  const cardSrc = fnBody(uiSource, "openLocationCard");
  const makeNode = (tag, cls = "", html = "") => {
    const node = { tag, className: cls, _html: html, textContent: "", children: [], disabled: false,
      appendChild(ch) { this.children.push(ch); return ch; },
      append(...chs) { this.children.push(...chs); },
      set innerHTML(v) { this._html = String(v); }, get innerHTML() { return this._html; },
    };
    return node;
  };
  const dumpText = n => [n._html, n.textContent, ...(n.children || []).map(dumpText)].filter(Boolean).join("\n");
  const renderCard = (locId) => {
    let rendered = null;
    const fn = new Function(
      "id", "back", "state", "W", "E", "D", "Hx", "H", "LW", "openOverlay", "el", "escapeHtml", "infoRows",
      "locationOrigin", "geographyLines", "sittingSovereignLabel", "leafGrid", "locTraitMeta", "icon",
      "DANGER_TIER", "fmtMight", "deedTag", "AGE_MIN", "DEEDS_PER_CAT", "deedsLeft", "applySplashBtn",
      "applySplashRow", "collapsibleSection", "pillBar", "searchBox", "denizenRow", "DENIZEN_ROLE_LABEL",
      "expeditionActions", "sheetBack", "openAtlasHistory", "openNobilityCourt", "openSectCampaign",
      "openMarket", "openSect", "openAbode", "openPerson", "travelTo", "save", "renderProfile",
      "logMessages", "runTimed", "startBattle", "checkDeath", "C", "openWorldMap", "document",
      cardSrc.slice(cardSrc.indexOf("{") + 1, cardSrc.lastIndexOf("}"))
    );
    const noop = () => {};
    fn(
      locId, noop, { c, rng: new E.RNG(1) }, W, E, D, Hx,
      { locationHistoryRows: () => [["Tomb", "Hidden Tomb"]] }, LW,
      (_title, build) => { rendered = makeNode("div", "overlay"); build(rendered); },
      (tag, cls, html) => makeNode(tag, cls, html || ""),
      s => String(s ?? ""),
      rows => makeNode("div", "rows", rows.map(r => r.join(": ")).join("\n")),
      () => "ORIGIN_LEAK", () => ["GEO_LEAK"], () => "Sov",
      () => ({ mk: () => {} }), () => ({ label: "Trait", icon: "wild", blurb: "TRAIT_LEAK" }), () => "",
      () => "safe", () => "100", () => "1 deed", { travel: 12 }, 3, () => 3, noop, noop,
      noop, () => ({ update: noop }), noop, () => makeNode("div"), {}, noop, noop,
      noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, noop, {}, noop,
      { createTextNode: t => makeNode("#text", "", t) }
    );
    return dumpText(rendered);
  };

  const unchartedOut = renderCard(hidden.id);
  const reg = D.REGION_BY_KEY[hidden.biome];
  assert.ok(unchartedOut.includes("uncharted ground"), "uncharted header shown");
  assert.ok(unchartedOut.includes("Set out for " + hidden.name), "travel button still shown");
  assert.ok(unchartedOut.includes("step"), "route planning still shown");
  assert.ok(!unchartedOut.includes(reg[1]), "biome name must not leak");
  assert.ok(!unchartedOut.includes(W.typeOf(hidden).blurb), "location blurb must not leak");
  assert.ok(!unchartedOut.includes("GEO_LEAK") && !unchartedOut.includes("ORIGIN_LEAK"), "geography and origin must not leak");
  assert.ok(!unchartedOut.includes("Ruins of the") && !unchartedOut.includes("Sect Campaign"), "ruins/garrison must not leak");
  assert.ok(!unchartedOut.includes("World Calamity") && !unchartedOut.includes("Secret Lotus Market") && !unchartedOut.includes("Ancient Echo Sage") && !unchartedOut.includes("Starfall Crater"), "local events must not leak");
  assert.ok(!unchartedOut.includes("Residents Here"), "residents must not leak");

  // Once revealed, the full card appears.
  Hx.revealAround(c, hidden.id, 0);
  const chartedOut = renderCard(hidden.id);
  assert.ok(chartedOut.includes(reg[1]) && chartedOut.includes("GEO_LEAK") && chartedOut.includes("World Calamity"));
});

test("review #5: the capital shortcut quotes the same planned deeds travelTo spends", () => {
  const c = fresh();
  const capital = E.getImperialCapital(c);
  assert.ok(capital);
  const src = uiSource.slice(uiSource.indexOf("Journey to Imperial Capital"), uiSource.indexOf("Journey to Imperial Capital") + 300);
  assert.match(src, /E\.plannedTravelDeeds\(c, capital\.id, \{ mode: Hx\.travelMode\(c\) \}\)/);
  assert.match(fnBody(uiSource, "travelTo"), /E\.plannedJourneyLeg\(c, id, .*\{ mode: Hx\.travelMode\(c\) \}\)/);
  // Executing the quote deed by deed spends exactly the quoted deeds, in every mode.
  for (const mode of ["walk", "sea", "auto", "caravan"]) {
    const d = fresh();
    const far = d.location === capital.id ? farthest(d) : capital;
    Hx.setTravelMode(d, mode);
    const quote = E.plannedTravelDeeds(d, far.id, { mode: Hx.travelMode(d) });
    let spent = 0;
    for (let guard = 0; d.location !== far.id && guard < 99; guard++) {
      const leg = E.plannedJourneyLeg(d, far.id, 1, { mode: Hx.travelMode(d) });
      spent += leg.deeds;
      d.location = leg.arriveId; d.journeyTo = leg.left ? far.id : null;
      Hx.recordJourneyProgress(d, leg.plan, leg);
    }
    assert.equal(spent, quote, mode);
  }
});
