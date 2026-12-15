import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as E from "../web/engine.js";
import * as D from "../web/data.js";
import * as W from "../web/world.js";
import * as L from "../web/life.js";
import * as Ev from "../web/events.js";
import * as Meta from "../web/meta.js";
import * as Hx from "../web/hexcrawl.js";
import * as WC from "../web/world-codex.js";
import * as P from "../web/world-prose.js";
import { validateCodexLinks, listCodexCategories } from "../web/codex.js";

const makeChar = (bg = "noble", seed = 42, size = "small", years = 1000, extra = {}) =>
  L.bornCharacter(new E.RNG(210), "Lin Yun", "male", { backgroundKey: bg, worldConfig: { size, years, seed, ...extra } });
// An awakened adult cultivator, so world-aware cards for grown cultivators apply.
function adult(c, realm = 3) {
  c.awakened = true; c.age = 24; c.realm = realm; c.stage = 1;
  return c;
}
const gen = (cfg = {}) => W.generateWorld(new E.RNG(7), { size: "small", years: 1000, ...cfg });
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / Math.max(1, xs.length);
const rivalries = w => Object.values(w.livingWorld.politics.diplomacy).filter(s => s === "rival").length;

/* ------------------------------ settings ------------------------------ */

test("normalizeWorldConfig fills every setting and rejects unknown values", () => {
  const n = W.normalizeWorldConfig({ size: "gigantic", years: 7, population: "teeming", seed: "123", era: "warring" });
  assert.equal(n.size, "standard");
  assert.equal(n.years, 5000);
  for (const k of W.SETTING_KEYS) assert.equal(n[k], "standard", k);
  assert.equal(n.startingEra, "warring");
  assert.equal(n.seed, 123);
  const m = W.normalizeWorldConfig({ era: 10000, startingEra: "dawn", qiAbundance: "abundant", conflict: "warring" });
  assert.equal(m.years, 10000);
  assert.equal(m.startingEra, "dawn");
  assert.equal(m.qiAbundance, "abundant");
  assert.equal(m.conflict, "warring");
  assert.equal(W.normalizeWorldConfig({ startingEra: "not-an-era" }).startingEra, null);
  for (const [k, vals] of Object.entries(W.WORLD_SETTINGS)) {
    assert.deepEqual(vals.length, 3, k);
    for (const v of vals) assert.ok(P.WORLD_SETTING_PRESETS[k][v], `${k}.${v} has preset prose`);
  }
});

test("omitted or 'standard' settings generate the identical Phase 1-6 world", () => {
  const plain = gen();
  const standard = gen({ population: "standard", factionCounts: "standard", stability: "standard", qiAbundance: "standard", conflict: "standard" });
  assert.equal(JSON.stringify(plain), JSON.stringify(standard));
  assert.equal(plain.atlas.settings, undefined, "standard worlds carry no settings record");
  assert.deepEqual(W.worldSettingsOf(plain), { population: "standard", factionCounts: "standard", stability: "standard", qiAbundance: "standard", conflict: "standard", startingEra: null });
});

test("non-standard settings measurably and deterministically reshape the world", () => {
  const base = gen();
  const total = w => w.locations.reduce((s, l) => s + l.population.mortal + l.population.cultivator, 0);
  const lesser = w => Object.values(w.atlas.factions).filter(f => f.kind === "Lesser house" || f.kind === "Lesser sect").length;
  const vein = w => mean(w.locations.map(l => l.vein));
  const unrest = w => mean(w.locations.map(l => l.unrest));
  const war = w => mean(w.locations.map(l => l.economy.warDamage));

  const dense = gen({ population: "dense" }), sparse = gen({ population: "sparse" });
  assert.ok(total(dense) > total(base) * 1.4, "dense population");
  assert.ok(total(sparse) < total(base) * 0.7, "sparse population");
  assert.equal(dense.livingWorld.demographics.totalMortal, dense.locations.reduce((s, l) => s + l.population.mortal, 0));

  const crowded = gen({ factionCounts: "crowded" }), few = gen({ factionCounts: "few" });
  assert.ok(lesser(crowded) > lesser(base), "crowded factions");
  assert.ok(lesser(few) < lesser(base), "few factions");

  const rich = gen({ qiAbundance: "abundant" }), poor = gen({ qiAbundance: "scarce" });
  assert.ok(vein(rich) > vein(base) + 0.3, "abundant qi");
  assert.ok(vein(poor) < vein(base) - 0.3, "scarce qi");

  const turbulent = gen({ stability: "turbulent" }), stable = gen({ stability: "stable" });
  assert.ok(unrest(turbulent) > unrest(base) + 5, "turbulent realm");
  assert.ok(unrest(stable) < unrest(base) - 3, "stable realm");

  const warring = gen({ conflict: "warring" }), peaceful = gen({ conflict: "peaceful" });
  assert.ok(rivalries(warring) > rivalries(base), "warring rivalries");
  assert.ok(war(warring) > war(base), "warring war damage");
  assert.ok(rivalries(peaceful) < rivalries(base), "peaceful rivalries");

  assert.equal(JSON.stringify(gen({ qiAbundance: "abundant", conflict: "warring" })), JSON.stringify(gen({ qiAbundance: "abundant", conflict: "warring" })), "deterministic");
  assert.equal(warring.atlas.settings.conflict, "warring");
  // Geography is shared: only the settings layer differs.
  assert.deepEqual(rich.locations.map(l => l.name), base.locations.map(l => l.name));
});

test("crowded and few factions generate cleanly at every continent size", () => {
  for (const size of Object.keys(W.SIZES)) for (const factionCounts of ["few", "crowded"]) {
    const w = W.generateWorld(new E.RNG(31), { size, years: 1000, factionCounts });
    assert.ok(w.atlas.historyVersion, `${size}/${factionCounts} simulated history`);
    assert.ok(w.livingWorld, `${size}/${factionCounts} living world`);
  }
});

test("a starting era from the world config sets the birth era", () => {
  const c = makeChar("noble", 42, "small", 1000, { startingEra: "demontide" });
  assert.equal(c.era, "demontide");
});

/* ------------------------------ preview ------------------------------- */

test("previewWorld returns a deterministic structured preview matching the generated world", () => {
  const cfg = { size: "small", years: 1000, seed: 99, qiAbundance: "abundant", startingEra: "dawn" };
  const p = WC.previewWorld(cfg);
  assert.deepEqual(WC.previewWorld(cfg), p);
  assert.equal(p.seed, 99);
  assert.equal(p.size, "small");
  assert.equal(p.era.key, "dawn");
  assert.equal(p.settings.qiAbundance, "abundant");
  for (const k of ["provinces", "factions", "veins", "highlights", "population", "politics"]) assert.ok(p[k], k);
  assert.ok(p.provinces.length > 0 && p.factions.total > 0 && p.highlights.length > 0);
  assert.equal(p.veins.byGrade.reduce((s, n) => s + n, 0), p.tiles);
  const w = W.generateWorld(new E.RNG(99), cfg);
  assert.equal(p.tiles, w.locations.length);
  assert.deepEqual(p.provinces.map(x => x.name), w.atlas.provinces.map(x => x.name));
  assert.ok(p.highlights.some(h => h === P.WORLD_SETTING_PRESETS.qiAbundance.abundant));
  const plain = WC.previewWorld({ size: "small", years: 1000, seed: 99 });
  assert.ok(p.veins.meanGrade > plain.veins.meanGrade);
  const fast = WC.previewWorld({ size: "small", years: 1000, seed: 99 }, { history: false });
  assert.equal(fast.tiles, plain.tiles);
});

/* ---------------------------- eligibility ------------------------------ */

test("checkEventEligibility verifies location, status, family, alliances, history and factions", () => {
  const c = adult(makeChar());
  const loc = W.locById(c, c.location);
  const prov = c.world.atlas.provinces.find(p => p.id === loc.provinceId);
  assert.ok(WC.checkEventEligibility(c, {}));
  assert.ok(WC.checkEventEligibility(c, { location: { terrain: loc.terrain, type: loc.type, province: prov.name, island: !!loc.isIsland, forbidden: !!loc.forbiddenZone, minVein: 1 } }));
  assert.ok(!WC.checkEventEligibility(c, { location: { terrain: "no-such-terrain" } }));
  assert.ok(!WC.checkEventEligibility(c, { location: { island: !loc.isIsland } }));
  assert.ok(!WC.checkEventEligibility(c, { location: { minVein: 9 } }));

  assert.ok(WC.checkEventEligibility(c, { status: { nobility: true, imperialBlood: false, minRealm: 3, sect: false } }));
  assert.ok(!WC.checkEventEligibility(c, { status: { imperialBlood: true } }));
  assert.ok(!WC.checkEventEligibility(c, { status: { minSectRank: 1 } }));
  c.sectKey = "cloudmist"; c.sectRank = 2;
  assert.ok(WC.checkEventEligibility(c, { status: { minSectRank: 2, sect: "cloudmist" } }));
  c.sectKey = null; c.sectRank = 0;
  assert.ok(!WC.checkEventEligibility(c, { status: { dispossessed: true } }));

  assert.ok(WC.checkEventEligibility(c, { family: { livingKin: 2, clan: true, house: true } }));
  const kin = c.relationships.filter(n => n.kin || n.role === "family");
  for (const n of kin) n.alive = false;
  assert.ok(!WC.checkEventEligibility(c, { family: { livingKin: true } }));
  for (const n of kin) n.alive = true;

  const house = c.world.atlas.factions[WC.playerHouseKey(c)];
  assert.ok(house, "noble birth belongs to a recorded house");
  const report = WC.eligibilityReport(c, { alliances: { marriageTies: true, feuds: true } });
  const hasTies = (house.marriageTies || []).length > 0, hasFeuds = (house.feuds || []).length > 0;
  assert.equal(report.ok, hasTies && hasFeuds);
  house.marriageTies = [{ house: "house_bai", since: 1 }];
  house.feuds = [{ house: "house_han", since: 2, cause: "a test grievance" }];
  assert.ok(WC.checkEventEligibility(c, { alliances: { marriageTies: true, feuds: true } }));

  assert.ok(WC.checkEventEligibility(c, { history: { figures: true } }), "a house with recorded figures");
  const report2 = WC.eligibilityReport(c, { history: { fallenOrders: true } });
  assert.ok(report2.ok, "ancient orders fell during the founding");
});

test("surviving-faction checks never treat fallen or eradicated factions as active", () => {
  const c = adult(makeChar());
  const house = c.world.atlas.factions[WC.playerHouseKey(c)];
  house.feuds = [{ house: "house_han", since: 2, cause: "a test grievance" }];
  assert.equal(WC.factionStatus(c, "house_han"), "active");
  assert.ok(WC.checkEventEligibility(c, { factions: { surviving: "house_han", rival: true }, alliances: { feuds: true } }));
  c.world.atlas.factions.house_han.fell = 1000;
  assert.equal(WC.factionStatus(c, "house_han"), "fallen");
  assert.ok(!WC.checkEventEligibility(c, { factions: { surviving: "house_han" } }));
  assert.ok(!WC.checkEventEligibility(c, { factions: { rival: true } }), "a fallen feud foe is no active rival");
  assert.ok(!WC.checkEventEligibility(c, { alliances: { feuds: true } }));
  assert.ok(!WC.survivingFactions(c).some(f => f.key === "house_han"));
  for (const f of Object.values(c.world.atlas.factions)) if (f.fell != null) assert.ok(!WC.isSurvivingFaction(c, f.key), f.key);
  // An eradicated sect is gone from the rankings and from eligibility.
  c.sectWorld = { cloudmist: { destroyed: true } };
  assert.equal(WC.factionStatus(c, "cloudmist"), "eradicated");
  assert.ok(!WC.checkEventEligibility(c, { factions: { surviving: "cloudmist" } }));
  assert.ok(!WC.worldRankings(c, { limit: Infinity }).overall.some(r => r.faction === "cloudmist"));
  // The feud card closes once the house's only feud foe has fallen.
  assert.ok(!Ev.eligibleWorldEvents(c).some(e => e.id === "world_house_feud"));
  // A dispossessed house is not active either.
  c.world.atlas.factions.house_su.dispossessed = true;
  assert.equal(WC.factionStatus(c, "house_su"), "dispossessed");
});

/* --------------------------- ranked opponents --------------------------- */

test("worldRankings and matchRankedOpponent draw real living cultivators matched to the player", () => {
  const c = adult(makeChar(), 3);
  const R = WC.worldRankings(c);
  assert.ok(R.total > 50);
  for (let i = 1; i < R.overall.length; i++) assert.ok(R.overall[i - 1].power >= R.overall[i].power);
  assert.ok(R.byCategory.elder?.length && R.byCategory.leader?.length);
  for (const r of R.overall.slice(0, 20)) {
    const npc = c.world.npcs.find(n => n.nid === r.nid);
    assert.ok(npc && npc.alive && npc.name === r.name, "ranked entry is a living census NPC");
  }
  for (let s = 1; s <= 6; s++) {
    const m = WC.matchRankedOpponent(c, new E.RNG(s));
    assert.ok(m && Math.abs(m.realm - c.realm) <= 1, "matched to the player's realm");
    assert.ok(m.npc && m.npc.alive && m.npc.nid === m.nid);
    assert.ok(["peer", "superior", "junior"].includes(m.standing));
  }
  assert.deepEqual(WC.matchRankedOpponent(c, new E.RNG(5)).nid, WC.matchRankedOpponent(c, new E.RNG(5)).nid);
  const elder = WC.matchRankedOpponent(c, new E.RNG(3), { category: "elder" });
  assert.equal(elder.category, "elder");
  // A slain cultivator leaves the rankings.
  const top = R.overall[0];
  c.world.npcs.find(n => n.nid === top.nid).alive = false;
  assert.ok(!WC.worldRankings(c).overall.some(r => r.nid === top.nid));
});

/* --------------------------- follow-ups ------------------------------- */

test("consequences return as follow-up events and shift faction relations", () => {
  const c = adult(makeChar());
  const house = WC.playerHouseKey(c);
  const cases = [
    { kind: "spared_rival", actor: "Wen Rui", faction: "cloudmist" },
    { kind: "slain_rival", actor: "Gao Feng", faction: "azure" },
    { kind: "backed_house", faction: house },
    { kind: "defied_court" },
    { kind: "relic_fame", item: "Black-Tortoise Profound Robe" },
  ];
  for (const x of cases) assert.ok(WC.recordEventConsequence(c, x));
  assert.equal(c.eventConsequences.length, 5);
  assert.ok(c.factionRelations.cloudmist > 0 && c.factionRelations.azure < 0 && c.factionRelations[house] > 0 && c.factionRelations.throne < 0);
  assert.equal(WC.pendingFollowUpEvents(c).length, 0, "nothing returns the same year");
  assert.equal(WC.recordEventConsequence(c, { kind: "bogus" }), null);
  c.age += 5;
  assert.equal(WC.pendingFollowUpEvents(c).length, 5);
  const favor = c.nobility.courtFavor;
  const seen = new Set();
  let fu;
  while ((fu = WC.triggerFollowUpEvent(c, new E.RNG(9)))) {
    seen.add(fu.consequence.kind);
    assert.ok(fu.followUp && fu.auto && fu.text.length >= 2);
    const tpl = P.FOLLOWUP_CONSEQUENCE_PROSE[fu.consequence.kind];
    const head = tpl.split("{")[0];
    assert.ok(fu.text[0].startsWith(head), "narrated with FOLLOWUP_CONSEQUENCE_PROSE");
    assert.ok(!/\{\w+\}/.test(fu.text[0]), "all template slots filled");
    assert.ok(fu.consequence.resolved);
  }
  assert.deepEqual([...seen].sort(), cases.map(x => x.kind).sort());
  assert.ok(c.nobility.courtFavor < favor, "defying the court cost favor");
  assert.ok(c.eventConsequences.every(x => x.resolved));
});

test("a grievance dies with a fallen faction", () => {
  const c = adult(makeChar());
  WC.recordEventConsequence(c, { kind: "slain_rival", actor: "Gao Feng", faction: "azure", delay: 0 });
  c.world.atlas.factions.azure.fell = 1001;
  assert.equal(WC.pendingFollowUpEvents(c).length, 0);
});

test("ageUp fires due follow-ups and world-aware events in play", () => {
  const c = adult(makeChar());
  WC.recordEventConsequence(c, { kind: "spared_rival", actor: "Wen Rui", faction: "cloudmist", delay: 0 });
  const rng = new E.RNG(4);
  const first = L.ageUp(c, rng).events;
  assert.ok(first.some(e => e.followUp && e.id.startsWith("followup_spared_rival")), "follow-up delivered through ageUp");
  const ids = new Set(WC.WORLD_EVENTS.map(e => e.id));
  let worldAware = null;
  for (let i = 0; i < 60 && c.alive && !worldAware; i++) {
    const { events } = L.ageUp(c, rng);
    worldAware = events.find(e => ids.has(e.id));
  }
  assert.ok(worldAware, "a world-aware encounter fired within 60 years");
});

test("a ranked duel records the battle and carries mercy into a follow-up", () => {
  const c = adult(makeChar(), 3);
  const rng = new E.RNG(12);
  const ev = Ev.instantiateWorldEvent(c, rng, { fight: () => [] }, "world_ranked_challenge");
  assert.ok(ev, "the ranked challenge is open to a realm-3 cultivator");
  assert.match(ev.text, /ranked \d+ among the realm's living cultivators/);
  c._rankedFoe.power = 1;   // a token opponent: the player wins
  const node = ev.choices[0].fn();
  assert.ok(node.choices, "victory leaves the rival's fate to you");
  const spare = node.choices.find(ch => ch.label === "Spare them");
  spare.fn();
  const rec = c.battleRecords.at(-1);
  assert.equal(rec.outcome, "victory");
  assert.equal(rec.fate, "spared");
  assert.equal(rec.kind, "ranked duel");
  assert.ok(rec.rank >= 1 && rec.nid != null);
  const cq = c.eventConsequences.at(-1);
  assert.equal(cq.kind, "spared_rival");
  assert.equal(cq.actorNid, rec.nid);
});

test("the buried-relic card recovers real provenance and spreads relic fame", () => {
  const c = adult(makeChar());
  const a = c.world.atlas;
  const buried = a.artifactProvenance.find(p => p.status === "buried");
  assert.ok(buried);
  c.location = buried.site;
  const ev = Ev.instantiateWorldEvent(c, new E.RNG(3), { stones: () => {} }, "world_buried_relic");
  assert.ok(ev, "a buried relic in the province opens the card");
  ev.choices[0].fn();
  assert.equal(buried.status, "recovered");
  assert.equal(buried.owners.at(-1).name, c.name);
  assert.equal(c.recoveredRelics.at(-1).id, buried.id);
  assert.equal(c.eventConsequences.at(-1).kind, "relic_fame");
});

/* ---------------------------- World Codex ----------------------------- */

test("the World Codex covers all nine sections from live world state", () => {
  const c = adult(makeChar());
  Hx.recordDiscovery(c, { id: "cave_test", kind: "cave", name: "Test Spirit Grotto", locId: c.location, text: "A quiet grotto." });
  WC.recordBattle(c, { opponent: "Gao Feng", faction: "azure", outcome: "victory", fate: "slain", kind: "ranked duel" });
  const codex = WC.buildWorldCodex(c);
  assert.deepEqual(codex.sections.map(s => s.key), P.WORLD_CODEX_SECTIONS.map(s => s.key));
  assert.equal(codex.sections.length, 9);
  for (const s of codex.sections) {
    assert.ok(s.entries.length > 0, `section ${s.key} has entries`);
    for (const e of s.entries.slice(0, 5)) {
      assert.equal(e.section, s.key);
      assert.ok(e.id.startsWith(s.key + ":") && e.title && Array.isArray(e.tags) && Array.isArray(e.facts));
    }
  }
  const counts = WC.worldCodexCounts(c, codex);
  assert.ok(counts.people >= c.world.atlas.historicalFigures.length);
  assert.equal(counts.trees, c.world.atlas.familyTrees.length + 1);
  assert.ok(codex.sections.find(s => s.key === "battles").entries.some(e => e.title === "Victory over Gao Feng"));
  assert.ok(codex.sections.find(s => s.key === "discoveries").entries.some(e => e.title === "Test Spirit Grotto"));
  const fallen = codex.sections.find(s => s.key === "factions").entries.filter(e => e.tags.includes("fallen"));
  assert.ok(fallen.length >= 1, "fallen orders are labelled");
});

test("searchWorldCodex supports substring, section and tag search", () => {
  const c = adult(makeChar());
  const fig = c.world.atlas.historicalFigures.find(p => p.deeds?.length && p.name.length > 4);
  const hits = WC.searchWorldCodex(c, fig.name.toLowerCase());
  assert.ok(hits.some(e => e.section === "people" && e.title.includes(fig.name)));
  const onlyPeople = WC.searchWorldCodex(c, fig.name, { section: "people" });
  assert.ok(onlyPeople.length && onlyPeople.every(e => e.section === "people"));
  assert.ok(WC.searchWorldCodex(c, "section:people " + fig.name).every(e => e.section === "people"));
  const tombs = WC.searchWorldCodex(c, "tag:tomb", { limit: 500 });
  assert.ok(tombs.length >= c.world.atlas.tombs.length);
  assert.ok(tombs.every(e => e.tags.some(t => String(t).toLowerCase().includes("tomb"))));
  for (const t of c.world.atlas.tombs) assert.ok(tombs.some(e => e.id === "regions:" + t.id), t.id);
  assert.ok(WC.searchWorldCodex(c, "#monument", { limit: 500 }).length >= c.world.atlas.monuments.length);
  assert.ok(WC.searchWorldCodex(c, "", { tags: ["great_house"], section: "factions", limit: 500 }).every(e => e.tags.includes("Great house")));
  const prov = c.world.atlas.provinces[0];
  assert.ok(WC.searchWorldCodex(c, prov.name, { section: "territories" }).some(e => e.title === prov.name));
  assert.deepEqual(WC.searchWorldCodex(c, "zzqx-no-such-record"), []);
  assert.ok(WC.searchWorldCodex(c, "", { limit: 7 }).length === 7);
});

test("the Grand Codex keeps its 11 static categories and valid links", () => {
  assert.deepEqual(validateCodexLinks(), []);
  assert.equal(listCodexCategories().length, 11);
});

/* ---------------------------- migration ------------------------------- */

test("migrateSave initializes Phase 7 state idempotently", () => {
  const c = adult(makeChar());
  delete c.eventConsequences; delete c.battleRecords; delete c.factionRelations; delete c.recoveredRelics;
  const save = JSON.parse(JSON.stringify(c));
  E.migrateSave(save, new E.RNG(1));
  assert.deepEqual(save.eventConsequences, []);
  assert.deepEqual(save.battleRecords, []);
  WC.recordEventConsequence(save, { kind: "defied_court" });
  WC.recordBattle(save, { opponent: "Test", outcome: "defeat" });
  E.migrateSave(save, new E.RNG(1));
  assert.equal(save.eventConsequences.length, 1);
  assert.equal(save.battleRecords.length, 1);
});

/* --------------------------- cross-life reuse --------------------------- */

test("Meta stores, lists, fetches and deletes reusable worlds", () => {
  for (const w of Meta.listReusableWorlds()) Meta.deleteReusableWorld(w.id);
  const entry = { id: "rw_test", name: "Test Realm", config: { size: "small", years: 1000, seed: 5 }, priorLives: [{ name: "A" }], elapsedYears: 12 };
  Meta.saveReusableWorld(entry);
  Meta.saveReusableWorld({ ...entry, name: "Test Realm II" });
  const list = Meta.listReusableWorlds();
  assert.equal(list.length, 1, "upserted by id");
  assert.equal(list[0].name, "Test Realm II");
  assert.equal(list[0].lives, 1);
  assert.equal(Meta.getReusableWorld("rw_test").elapsedYears, 12);
  assert.equal(Meta.getReusableWorld("nope"), null);
  assert.ok(Meta.deleteReusableWorld("rw_test"));
  assert.equal(Meta.listReusableWorlds().length, 0);
});

test("a new life is born into a saved world with its history continued", () => {
  const c = adult(makeChar("noble", 77, "small", 1000, { conflict: "warring" }));
  const a = c.world.atlas;
  c.world.year = 35;
  // Things this life wrote into the world: a recovered relic, a border, a monument, a chronicle line.
  const relic = a.artifactProvenance.find(p => p.status === "buried");
  relic.status = "recovered";
  c.recoveredRelics.push({ id: relic.id, key: relic.key, name: relic.name, year: a.years + 35, age: c.age, site: relic.site });
  const border = c.world.locations.find(l => l.domain && l.domain !== "throne" && !l.seatOf);
  border.domain = "throne";
  const site = c.world.locations.find(l => !l.landmark && l.type === "town");
  site.landmark = { key: D.LANDMARKS?.[0]?.key ?? Object.keys(D.LANDMARK_BY_KEY)[0], builderName: c.name, builtAge: c.age };
  a.events.push({ year: a.years + 30, key: "throne", site: border.id, text: "The Dragon Throne annexed a border town.", other: null });
  Hx.recordDiscovery(c, { id: "tomb_saved", kind: "tomb", name: "Saved Barrow", locId: c.location, text: "An old barrow." });
  c.alive = false; c.causeOfDeath = "a duel at dawn";

  const saved = L.saveWorldForReuse(c, { name: "Warring Realm" });
  assert.ok(saved && saved.config.seed === a.seed && saved.config.conflict === "warring");
  assert.equal(saved.elapsedYears, 35);
  assert.ok(Meta.listReusableWorlds().some(w => w.id === saved.id));

  const next = L.bornCharacter(new E.RNG(8), null, "female", { reuseWorld: saved.id });
  const w = next.world, b = w.atlas;
  assert.equal(b.seed, a.seed);
  assert.deepEqual(w.locations.map(l => l.name), c.world.locations.map(l => l.name), "same continent");
  assert.equal(w.year, 35, "elapsed years preserved");
  assert.equal(b.settings.conflict, "warring", "settings preserved");
  assert.equal(w.reuse.lives, 1);
  const prior = b.historicalFigures.find(p => p.priorLife);
  assert.equal(prior.name, c.name);
  assert.equal(prior.role, "Former incarnation");
  assert.ok(b.tombs.some(t => t.priorLife && t.name === "Tomb of " + c.name), "tomb of the prior life");
  assert.equal(b.artifactProvenance.find(p => p.id === relic.id).status, "recovered");
  assert.equal(w.locations[border.id].domain, "throne", "borders preserved");
  assert.equal(w.locations[site.id].landmark.key, site.landmark.key, "monuments preserved");
  assert.ok(b.events.some(e => e.text === "The Dragon Throne annexed a border town."));
  const codex = WC.buildWorldCodex(next);
  assert.ok(codex.sections.find(s => s.key === "people").entries.some(e => e.tags.includes("prior life")));
  assert.ok(codex.sections.find(s => s.key === "discoveries").entries.some(e => e.title === "Saved Barrow"));

  // Decades pass before the next birth, and a second life adds to the record.
  const later = L.bornCharacter(new E.RNG(9), null, "male", { reuseWorld: saved.id, advanceYears: 50 });
  assert.equal(later.world.year, 85);
  assert.ok(later.world.atlas.events.some(e => e.kind === "passage"));
  later.alive = false; later.causeOfDeath = "old age";
  const again = L.saveWorldForReuse(later);
  assert.equal(again.id, saved.id, "the same world keeps one record");
  assert.equal(again.priorLives.length, 2);
  assert.equal(again.elapsedYears, 85);
  const third = L.bornCharacter(new E.RNG(10), null, null, { reuseWorld: again });
  assert.equal(third.world.atlas.historicalFigures.filter(p => p.priorLife).length, 2);
  Meta.deleteReusableWorld(saved.id);
});

/* ----------------------------- offline -------------------------------- */

test("the service worker precaches world-codex.js under a bumped cache", () => {
  const sw = fs.readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  assert.ok(sw.includes('"./world-codex.js"'));
  assert.match(sw, /const CACHE = "nineheavens-v119";/);
});

test("review fixes: reuse preserves usurpations, successor seats, travel relics and same-name attribution; codex includes territorial map", () => {
  const c = L.bornCharacter(new E.RNG(210), "Yuan Yun", "male", {
    backgroundKey: "noble", worldConfig: { size: "standard", years: 5000, seed: 789 },
  });
  E.ensureEmpire(c);
  E.ensurePopulation(c, new E.RNG(11));
  // 1. Force faction replacement & throne usurpation
  const doomed = Object.values(c.world.atlas.factions).find(f => f.kind === "Lesser house" && !f.fell);
  doomed.strength = 10;
  E.tickPolitics(c, new E.RNG(99), { forceReplacement: true });
  const rep = c.world.livingWorld.politics.replacedFactions.at(-1);
  c.world.empire.stability = 10;
  E.tickPolitics(c, new E.RNG(99), { forceChallenge: true, forceUsurp: true });
  const usurperName = E.getSittingSovereign(c).person.name;

  // 2. Travel-only E.recoverRelic + event buried-relic recovery cannot double-recover
  const [siteA, siteB] = c.world.locations.filter(l => l.relic && !l.relic.foundBy);
  Object.assign(c, { age: 30, realm: 3, awakened: true, location: siteA.id });
  E.recoverRelic(c);
  assert.equal(siteA.relic.foundBy, c.name);
  const eventRelicEv = WC.WORLD_EVENTS.find(e => e.id === "world_buried_relic");
  c.location = siteB.id;
  eventRelicEv.choices[0].result(c, new E.RNG(1), { stones: () => {} });
  assert.equal(siteB.relic.foundBy, c.name, "event recovery marks site.relic.foundBy");
  const artCountBefore = c.artifacts.length;
  E.recoverRelic(c);
  assert.equal(c.artifacts.length, artCountBefore, "E.recoverRelic cannot double-recover an event-recovered relic");

  // 3. Snapshot and immediately reuse: successor seat, fallen lands, usurper ruler, and both relics preserved
  c.alive = false; c.causeOfDeath = "old age";
  const saved = L.saveWorldForReuse(c);
  const next = L.bornCharacter(new E.RNG(211), c.name, "male", { backgroundKey: "peasant", reuseWorld: saved });
  E.ensureEmpire(next);
  assert.equal(next.world.locations[rep.site].seatOf, rep.successor, "successor seat preserved across reuse");
  assert.equal(next.world.atlas.factions[rep.fallen].lands.length, 0, "fallen lands stay empty across reuse");
  assert.equal(E.getSittingSovereign(next).person.name, usurperName, "usurper remains sitting sovereign across reuse");
  assert.equal(next.world.locations[siteA.id].relic.foundBy, c.name, "travel-only relic stays recovered across reuse");
  const recA = next.world.atlas.artifactProvenance.find(p => p.id === siteA.relic.provenance);
  const firstFigId = recA.owners.at(-1).figure;
  assert.ok(firstFigId, "relic owner linked to first life's figure ID");

  // 4. Second same-name life does not steal attribution of first life's relic
  next.alive = false; next.causeOfDeath = "old age";
  const saved2 = L.saveWorldForReuse(next);
  const third = L.bornCharacter(new E.RNG(212), "Lin Fei", "female", { backgroundKey: "peasant", reuseWorld: saved2 });
  const recA3 = third.world.atlas.artifactProvenance.find(p => p.id === siteA.relic.provenance);
  assert.equal(recA3.owners.at(-1).figure, firstFigId, "same-name second life does not reassign first life's relic");

  // 5. Preview of saved reusable world reflects saved world's elapsed years & lives
  const preview = WC.previewReusableWorld(saved2, 20);
  assert.equal(preview.lives, 2);
  assert.ok(preview.elapsedYears >= 20);

  // 6. World Codex Territories section carries an inline SVG territorial map
  const codex = WC.buildWorldCodex(third);
  assert.ok(codex.territorialMap.startsWith("<svg") && codex.territorialMap.includes("</svg>"), "territorial map SVG generated");
  Meta.deleteReusableWorld(saved.id);
});
