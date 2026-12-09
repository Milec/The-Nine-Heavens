/* Imperial politics regression tests (Workstream D): succession, the royal
 * household, the single title resolver, appointments and save repair.
 *
 * Run with:  node tests/test_ws_d.mjs
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${e.message}\n${e.stack.split("\n").slice(1, 4).join("\n")}`); }
}
const stub = (value = 0.001) => ({ random: () => value, randint: a => a, uniform: a => a, choice: arr => arr[0], sample: (arr, n) => arr.slice(0, n) });
const fatherOf = c => c.relationships.find(n => n.kin === "Father");
const motherOf = c => c.relationships.find(n => n.kin === "Mother");
const livingSovereigns = c => E.uniquePeople([...c.relationships, ...c.world.npcs]).filter(n => n.alive && n.nobilityRank === 7);
const holder = (c, office) => E.imperialPersonByKey(c, c.world.empire.offices[office]);
// An heir is valid only if they are in the dynastic line of the sitting Sovereign.
const heirIsValid = c => {
  const heir = holder(c, "heir");
  return !heir || E.imperialHeirCandidates(c).some(x => x.person === heir || (heir !== c && x.person !== c && E.sameNpc(x.person, heir)));
};
function crownedHeir(seed = 777, sex = "male") {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Yin Ming", sex, { backgroundKey: "imperial_heir" });
  Object.assign(c, { age: 25, realm: 6, awakened: true, location: E.getImperialCapital(c).id });
  Object.assign(c.nobility, { courtFavor: 200, mandate: 100 });
  assert(E.claimDragonThrone(c).ok, "the heir claims the throne");
  return { c, rng };
}

console.log("Workstream D — imperial politics\n");

test("retirement: the abdicating father is Grand Retired Sovereign everywhere; the consort becomes Empress Dowager", () => {
  const rng = new E.RNG(777);
  const c = L.bornCharacter(rng, "Yin Ming", "male", { backgroundKey: "imperial_heir" });
  const father = fatherOf(c), mother = motherOf(c);
  E.ensureEmpire(c);
  assert(E.imperialPosition(c, mother)?.key === "consort" && E.resolveTitle(c, mother) === "Empress Consort" && mother.title === "Empress Consort",
    "the Sovereign's wife is the Empress Consort in the court hierarchy");
  assert(c.world.empire.offices.heir === "player" && E.resolveTitle(c, c) === "Imperial Heir", "the heir-born player is Imperial Heir");
  Object.assign(c, { age: 25, realm: 6, awakened: true, location: E.getImperialCapital(c).id });
  Object.assign(c.nobility, { courtFavor: 200, mandate: 100 });
  assert(E.claimDragonThrone(c).ok, "claim");
  const empire = c.world.empire;
  assert(empire.pastSovereigns.at(-1).fate === "abdication" && empire.household.retired.includes(father.nid), "the father's reign closes as an abdication and he retires");
  for (const read of [E.resolveTitle(c, father), E.imperialPosition(c, father).title, father.title])
    assert(read === E.RETIRED_SOVEREIGN_TITLE, `every reading of the father agrees: ${read}`);
  const peerRow = E.imperialPeers(c).find(n => E.sameNpc(n, father));
  assert(!peerRow || E.resolveTitle(c, peerRow) === E.RETIRED_SOVEREIGN_TITLE, "the Court peer roster reads the same title");
  assert(E.displayOccupation(c, father) === null && E.displayOccupation(c, mother) === null, "stale birth occupations ('the Imperial Sovereign') are hidden");
  assert(E.resolveTitle(c, mother) === "Empress Dowager" && E.imperialPosition(c, mother).key === "dowager", "the former consort is Empress Dowager, mother of the throne");
  assert(E.resolveTitle(c, c) === "Imperial Sovereign" && E.clanPatriarch(c).isPlayer, "the player is Sovereign and head of the house");
  assert(livingSovereigns(c).length === 0 && E.getSittingSovereign(c).isPlayer, "no NPC still holds rank 7");
  const heir = holder(c, "heir");
  assert(heir && heir.kin === "Sister" && heirIsValid(c), "the heir is the player's sibling, not a court official");
  assert(!["chancellor", "marshal", "preceptor", "censor"].some(o => holder(c, o) === heir), "the heir holds no ministry");
});

test("consort transitions: marriage crowns a consort; abdication makes the consort Dowager and the son Sovereign", () => {
  const { c } = crownedHeir(4242);
  const wife = { name: "Lin Mei", sex: "female", role: "companion", married: true, age: 24, alive: true, affinity: 60 };
  const son = { name: "Yin Rui", sex: "male", role: "family", kin: "Son", born: 5, age: 20, alive: true, affinity: 60 };
  c.relationships.push(wife, son);
  E.syncFamilyTree(c);
  E.ensureEmpire(c);
  assert(E.resolveTitle(c, wife) === "Empress Consort" && c.world.empire.household.consort != null, "the Sovereign's spouse becomes Empress Consort on marriage");
  assert(holder(c, "heir") === son && E.resolveTitle(c, son) === "Imperial Heir", "a child outranks a sibling in the line");
  const sister = c.relationships.find(n => n.kin === "Sister");
  assert(!sister || E.resolveTitle(c, sister) !== "Imperial Heir", "the sister no longer reads as Heir");
  const r = E.abdicateThrone(c);
  assert(r.ok && c.nobility.rank === 6 && son.nobilityRank === 7, "abdication passes the throne to the Heir");
  assert(E.resolveTitle(c, c) === E.RETIRED_SOVEREIGN_TITLE && c.world.empire.pastSovereigns.at(-1).fate === "abdication", "the player retires");
  assert(E.resolveTitle(c, wife) === "Empress Dowager", "the consort of the retired Sovereign, mother of the new one, is Empress Dowager");
  assert(E.getSittingSovereign(c).person === son && livingSovereigns(c).length === 1, "exactly one Sovereign");
  assert(!E.dragonThroneStatus(c).ready && !E.claimDragonThrone(c).ok, "an abdicated Sovereign cannot simply reclaim the throne");
  assert(E.clanPatriarch(c).person === son, "the headship of the house moves with the crown");
});

test("death (NPC sovereign): a child of the blood succeeds, never an official; the widow is Empress Dowager", () => {
  const rng = new E.RNG(31337);
  const c = L.bornCharacter(rng, "Qian Lu", "female", { backgroundKey: "scholar" });
  const empire = E.ensureEmpire(c, rng);
  const ruler = E.getSittingSovereign(c).person;
  const world = c.world;
  const queen = E.uniquePeople(world.npcs).find(n => n.alive && n !== ruler && !n.courtOffice && n.sex === "female" && !n.sectKey && (n.age || 0) > 20);
  queen.bonds = [...(queen.bonds || []), { nid: ruler.nid, kind: "spouse" }];
  ruler.bonds = [...(ruler.bonds || []), { nid: queen.nid, kind: "spouse" }];
  const prince = { nid: world._nid++, name: "Wei Changle", sex: "male", alive: true, age: 18, realm: 2, role: "heir", parentNids: [ruler.nid, queen.nid], imperialBlood: true, nobilityRank: 0 };
  E.setNpcSurname(prince, world.imperialSurname);
  world.npcs.push(prince);
  E.ensureEmpire(c, rng);
  assert(E.resolveTitle(c, queen) === "Empress Consort", "a world spouse bond seats the NPC Sovereign's consort");
  assert(holder(c, "heir") === prince && heirIsValid(c), "the Sovereign's son is Imperial Heir");
  const official = holder(c, "chancellor");
  ruler.alive = false;
  const text = E.resolveImperialSuccession(c, ruler, rng);
  assert(text.includes(prince.name) && E.getSittingSovereign(c).person === prince && livingSovereigns(c).length === 1, "the son succeeds his father");
  assert(empire.pastSovereigns.at(-1).fate === "death" && E.resolveTitle(c, queen) === "Empress Dowager", "the reign closes and the widow is Empress Dowager");
  assert(holder(c, "chancellor") === official, "ministers keep their seats through the succession");
});

test("no descendants: the heir seat stays vacant and a crisis founds a new dynasty — never an unrelated official as heir", () => {
  const rng = new E.RNG(99);
  const c = L.bornCharacter(rng, "Qian Lu", "female", { backgroundKey: "scholar" });
  E.ensureEmpire(c, rng);
  const ruler = E.getSittingSovereign(c).person;
  for (const n of c.world.npcs) if (n !== ruler && (n.imperialBlood || n.geno?.imperialBlood)) { n.imperialBlood = false; if (n.geno) n.geno.imperialBlood = false; }
  E.ensureEmpire(c, rng);
  assert(c.world.empire.offices.heir === null && E.imperialHeirCandidates(c).length === 0, "with no one of the house, the Heir seat is vacant");
  const officials = ["chancellor", "marshal", "preceptor", "censor"].map(o => holder(c, o));
  assert(officials.every(Boolean) && !officials.some(o => E.resolveTitle(c, o) === "Imperial Heir"), "court officials are not drafted into the succession");
  ruler.alive = false;
  const text = E.resolveImperialSuccession(c, ruler, rng);
  const founder = E.getSittingSovereign(c).person;
  assert(/succession crisis/.test(text) && founder && livingSovereigns(c).length === 1, "a succession crisis resolves to exactly one ruler");
  assert(/founds the Imperial House of/.test(text) && c.world.imperialSurname === founder.surname && c.world.dynastyName === `Imperial House of ${founder.surname}`,
    "the usurper founds a new dynasty under their own name");
});

test("appointment, replacement, dismissal and designation carry political consequences", () => {
  const { c } = crownedHeir(2024);
  const empire = c.world.empire;
  const old = holder(c, "chancellor");
  const pick = E.courtOfficeCandidates(c, "chancellor", { limit: 12 }).find(x => x.eligible && !x.current && !x.holds);
  assert(pick && pick.competence >= 0 && pick.loyalty >= 0 && pick.faction, "candidates list qualifications");
  const stability = empire.stability, oldLoyalty = E.courtLoyalty(c, old), mood = empire.factions[E.courtFaction(c, old)];
  const r = E.appointCourtOffice(c, "chancellor", pick.person);
  assert(r.ok && holder(c, "chancellor") === pick.person && E.resolveTitle(c, pick.person) === "Grand Chancellor", "the Sovereign replaces the Chancellor");
  assert(empire.stability < stability && E.courtLoyalty(c, old) < oldLoyalty && empire.factions[E.courtFaction(c, old)] < mood + 5, "the dismissal costs stability and the dismissed's loyalty");
  assert(E.resolveTitle(c, old) !== "Grand Chancellor" && !old.courtOffice, "the dismissed official loses the title");
  assert(!E.appointCourtOffice(c, "chancellor", old).ok, "an office can be reshaped only once a year");
  assert(E.dismissCourtOffice(c, "marshal").ok && empire.offices.marshal === null, "dismissal leaves a vacancy");
  E.ensureEmpire(c);
  const before = empire.stability;
  E.tickEmpire(c, stub(0.99));
  assert(empire.offices.marshal === null && empire.stability <= before + 1, "a player's vacancy persists and weighs on stability");
  const outsider = c.world.npcs.find(n => n.alive && n.role === "court" && !n.imperialBlood && !n.courtOffice);
  assert(!E.appointCourtOffice(c, "heir", outsider).ok, "an unrelated courtier cannot be named Heir");
  const kid = { name: "Yin Bao", sex: "male", role: "family", kin: "Son", born: 20, age: 5, alive: true, affinity: 50 };
  c.relationships.push(kid);
  E.syncFamilyTree(c);
  E.ensureEmpire(c);
  const natural = holder(c, "heir");
  const sister = c.relationships.find(n => n.kin === "Sister" && n.alive);
  assert(natural === kid, "a newborn child becomes Heir by custom");
  if (sister) {
    const s0 = empire.stability, kidLoyalty = E.courtLoyalty(c, kid);
    const d = E.appointCourtOffice(c, "heir", sister);
    assert(d.ok && holder(c, "heir") === sister && empire.stability < s0 && E.courtLoyalty(c, kid) < kidLoyalty, "passing over the natural heir is controversial");
    E.ensureEmpire(c);
    assert(holder(c, "heir") === sister, "a designation sticks while the designee remains eligible");
    assert(E.restoreNaturalSuccession(c).ok && holder(c, "heir") === kid, "custom can be restored");
  }
});

test("NPC sovereigns follow the same rules: disloyal ministers are replaced and an aged ruler may abdicate", () => {
  const rng = new E.RNG(5150);
  const c = L.bornCharacter(rng, "Qian Lu", "female", { backgroundKey: "scholar" });
  E.ensureEmpire(c, rng);
  const ruler = E.getSittingSovereign(c).person;
  const censor = holder(c, "censor");
  censor.courtLoyalty = 0;
  E.tickEmpire(c, stub(0.001));
  assert(holder(c, "censor") !== censor && E.resolveTitle(c, censor) !== "Imperial Censor", "the NPC Sovereign dismisses a disloyal Censor");
  assert(!E.appointCourtOffice(c, "chancellor", censor).ok, "the player cannot appoint while not Sovereign");
  const heir = holder(c, "heir");
  assert(heir && heirIsValid(c), "the NPC court names a dynastic heir");
  const text = E.npcSovereignAbdicates(c);
  assert(text && E.getSittingSovereign(c).person === heir && E.resolveTitle(c, ruler) === E.RETIRED_SOVEREIGN_TITLE && livingSovereigns(c).length === 1,
    "abdication crowns the heir and retires the old ruler");
});

test("player sovereign's death: the heir inherits the throne and the widow becomes Empress Dowager", () => {
  const { c, rng } = crownedHeir(1888);
  const wife = { name: "Su Wan", sex: "female", role: "companion", married: true, age: 24, alive: true, affinity: 70 };
  c.relationships.push(wife);
  E.syncFamilyTree(c);
  const son = { name: "Yin Tian", sex: "male", role: "family", kin: "Son", parent: "Su Wan", born: 1, alive: true, affinity: 70 };
  c.relationships.push(son);
  E.syncFamilyTree(c);
  E.ensureEmpire(c);
  const grandfather = fatherOf(c);
  c.alive = false;
  const heir = L.succeedAsHeir(c, son, rng);
  const empire = heir.world.empire;
  assert(E.ensureNobility(heir).rank === 7 && E.getSittingSovereign(heir).isPlayer, "the heir succeeds as Sovereign");
  assert(empire.pastSovereigns.at(-1).fate === "death" && !empire.household.retired.includes("player"), "the reign closes by death, not abdication");
  const mother = heir.relationships.find(n => n.kin === "Mother" && n.alive);
  assert(mother && E.resolveTitle(heir, mother) === "Empress Dowager", "the widow is Empress Dowager");
  const elder = heir.relationships.find(n => n.familyId === grandfather.familyId);
  assert(elder && E.resolveTitle(heir, elder) === E.RETIRED_SOVEREIGN_TITLE && E.officeOf(heir, elder) === "retired" && heirIsValid(heir),
    "a living Grand Retired Sovereign keeps that standing and never becomes the new Heir");
});

test("exactly one sitting sovereign and a valid heir across many seeded years", () => {
  for (const [seed, bg] of [[11, "imperial_heir"], [12, "royal"], [13, "scholar"], [14, "noble"]]) {
    const rng = new E.RNG(seed);
    const c = L.bornCharacter(rng, "Test Soul", seed % 2 ? "male" : "female", { backgroundKey: bg });
    for (let year = 0; year < 45 && c.alive; year++) {
      L.ageUp(c, rng);
      if (!c.alive) break;
      E.ensureEmpire(c, rng);
      const npcRulers = livingSovereigns(c);
      assert(npcRulers.length <= (c.nobility.rank === 7 ? 0 : 1), `seed ${seed} year ${year}: ${npcRulers.length} NPC sovereigns`);
      assert(heirIsValid(c), `seed ${seed} year ${year}: the heir is of the house`);
      const seats = Object.entries(c.world.empire.offices).filter(([k, v]) => v != null && k !== "sovereign").map(([, v]) => v);
      assert(new Set(seats).size === seats.length, `seed ${seed} year ${year}: nobody holds two offices`);
      for (const p of E.uniquePeople([...c.relationships, ...c.world.npcs])) {
        if (!p.alive || !p.courtOffice) continue;
        assert(E.officeOf(c, p) === p.courtOffice, `seed ${seed} year ${year}: ${p.name}'s cached office matches the resolver`);
      }
    }
  }
});

test("save/load: the household persists and legacy bad state is repaired on load", () => {
  const { c, rng } = crownedHeir(606);
  const round = JSON.parse(JSON.stringify(c));
  E.migrateSave(round, rng);
  assert(JSON.stringify(round.world.empire.household) === JSON.stringify(c.world.empire.household) &&
    JSON.stringify(round.world.empire.offices) === JSON.stringify(c.world.empire.offices), "a clean save round-trips");
  // A pre-fix save: stale titles, no household, a courtier as heir, a second sovereign.
  const legacy = JSON.parse(JSON.stringify(c));
  const empire = legacy.world.empire;
  delete empire.household;
  const lf = fatherOf(legacy), lm = motherOf(legacy);
  lf.title = E.RETIRED_SOVEREIGN_TITLE;
  lm.title = "Empress Consort";
  const courtier = legacy.world.npcs.find(n => n.alive && n.role === "court" && !n.imperialBlood && !n.courtOffice);
  empire.offices.heir = courtier.nid;
  courtier.courtOffice = "heir"; courtier.title = "Imperial Heir";
  const pretender = { ...legacy.world.npcs.find(n => n.alive && n.nobilityRank >= 4), nid: legacy.world._nid++, name: "Rival Pretender", nobilityRank: 7, title: "Imperial Sovereign", alive: true };
  legacy.world.npcs.push(pretender);
  E.migrateSave(legacy, rng);
  const nf = fatherOf(legacy), nm = motherOf(legacy);
  assert(E.getSittingSovereign(legacy).isPlayer && livingSovereigns(legacy).length === 0, "duplicate sovereigns are demoted on load");
  assert(E.resolveTitle(legacy, nf) === E.RETIRED_SOVEREIGN_TITLE && nf.title === E.RETIRED_SOVEREIGN_TITLE, "the retired father is recovered");
  assert(E.resolveTitle(legacy, nm) === "Empress Dowager" && nm.title === "Empress Dowager", "the stale Empress Consort becomes Empress Dowager");
  const fixed = legacy.world.npcs.find(n => n.nid === courtier.nid);
  assert(heirIsValid(legacy) && legacy.world.empire.offices.heir !== courtier.nid && fixed.title !== "Imperial Heir" && !fixed.courtOffice, "the invalid heir is replaced");
});

test("exports for other workstreams (Codex) describe the court", () => {
  for (const key of Object.keys(E.COURT_OFFICES)) assert(E.COURT_OFFICE_INFO[key]?.cn, `office info for ${key}`);
  for (const key of ["consort", "dowager", "dowagerConsort", "retired", "prince"]) assert(E.ROYAL_HOUSEHOLD[key]?.cn, `household info for ${key}`);
  assert(Object.keys(E.COURT_FACTIONS).length === 4 && typeof E.resolveTitle === "function" && typeof E.officeOf === "function", "resolver exported");
});

console.log(failed ? `\n${failed} failed, ${passed} passed.` : `\nAll ${passed} Workstream D tests passed.`);
if (failed) process.exit(1);
