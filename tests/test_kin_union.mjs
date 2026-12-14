/* Adult family unions, lineage and dynastic matchmaking.
 * Run with:  node tests/test_kin_union.mjs
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message}\n${e.stack.split("\n").slice(1, 3).join("\n")}`); }
}
const stub = v => ({ random: () => v, randint: a => a, uniform: a => a, choice: arr => arr[0], choices: arr => arr[0], sample: (arr, n) => arr.slice(0, n) });
function house(bg, seed = 1, sex = "male") {
  const c = L.bornCharacter(new E.RNG(seed), "Kin Tester", sex, { backgroundKey: bg });
  Object.assign(c, { age: 25, alive: true, awakened: true });
  return c;
}
const kinsman = (c, kin, extra = {}) => {
  const n = { name: `${kin} ${Math.random().toString(36).slice(2, 6)}`, role: "family", kin, sex: c.sex === "male" ? "female" : "male", age: 24, alive: true, affinity: 80, ...extra };
  E.ensureNpcProfile(n, new E.RNG(7), { realm: 1 });
  c.relationships.push(n);
  return n;
};
const canCourt = (c, n) => L.relationActions(c, n).some(a => a.id === "court");

console.log("Kin unions\n");

test("all houses permit adult relatives, including direct and extended family", () => {
  for (const bg of [...D.KIN_UNION_BACKGROUNDS, "peasant", "merchant", "martial"]) {
    const c = house(bg);
    for (const kin of ["Mother", "Father", "Son", "Daughter", "Grandson", "Granddaughter", "Ancestor",
      "Honoured Ancestor", "Sister", "Half-Brother", "Great-Grandmother", "Relative", "Cousin", "Aunt", "Uncle", "Nephew", "Niece"])
      assert(canCourt(c, kinsman(c, kin)), bg + " may court a grown " + kin);
    assert(!canCourt(c, kinsman(c, "Self")), "no self match");
    assert(!canCourt(c, kinsman(c, "Father", { alive: false })), "no deceased match");
    assert(!canCourt(c, kinsman(c, "Brother", { affinity: 49 })), "affinity still required");
  }
});

test("the age check holds at the action and marriage boundaries", () => {
  const c = house("peasant");
  for (const n of [kinsman(c, "Daughter", { born: c.age - 17, age: 30 }), kinsman(c, "Relative", {age: 17})]) {
    assert(!canCourt(c, n), "both must have reached 18");
    L.doRelationAction(c, n, "court", stub(0));
    L.doRelationAction(c, n, "propose", stub(0));
    L.marry(c, n, stub(0));
    assert(!n.married && !E.isCompanion(n), "direct calls respect the age gate");
  }
  c.age = 17;
  assert(!canCourt(c, kinsman(c, "Mother")), "player must be at least 18");
});

test("both must be adults; a kinsman of unknown age is never assumed grown; preference still applies", () => {
  const c = house("noble");
  assert(!canCourt(c, kinsman(c, "Sister", { age: 15 })), "an underage sibling is refused");
  const unknown = kinsman(c, "Relative"); delete unknown.age; delete unknown.born;
  assert(!canCourt(c, unknown), "unknown age is refused");
  const youngKin = kinsman(c, "Relative"); delete youngKin.age; youngKin.born = 12;   // born when you were 12: now 13
  assert(!canCourt(c, youngKin), "an age derived from birth is honoured");
  const grownKin = kinsman(c, "Relative"); delete grownKin.age; grownKin.born = 2;     // now 23
  assert(canCourt(c, grownKin), "a grown kinsman whose age is derived from birth may be courted");
  const young = house("noble"); young.age = 15;
  assert(!canCourt(young, kinsman(young, "Sister")), "an underage player cannot");
  const same = house("noble"); same.orientation = "opposite";
  assert(!canCourt(same, kinsman(same, "Brother", { sex: "male" })), "romance preference applies to kin too");
});

test("a union keeps the blood relation; parting returns them to the family", () => {
  const c = house("royal");
  const sis = kinsman(c, "Sister");
  L.doRelationAction(c, sis, "court", stub(0));
  assert(sis.role === "companion" && sis.bloodKin === "Sister", "now a dao companion, still a sister by blood");
  L.marry(c, sis, stub(0));
  assert(sis.married && L.bloodKinOf(sis) === "Sister", "marriage relabels, blood remembered");
  const back = JSON.parse(JSON.stringify(c)); E.migrateSave(back, new E.RNG(1));
  assert(back.relationships.find(n => n.name === sis.name).bloodKin === "Sister", "persists through save/load");
  L.doRelationAction(c, sis, "divorce", stub(0));
  assert(sis.role === "family" && sis.kin === "Sister" && !sis.married, "after parting, a sister again");
});

test("children: purer bloodline and imperial blood kept — at a real, compounding risk", () => {
  let inbred = 0, total = 0, blood = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const c = house("imperial_heir", seed);
    c.bloodline = { key: Object.keys(D.BLOODLINE_BY_KEY)[0], rank: 1, purity: 60 };
    const sis = kinsman(c, "Sister");
    const g = E.inheritGenome(E.playerGenome(c), sis.geno, new E.RNG(seed));
    L.kinUnionGenome(c, sis, g, new E.RNG(seed * 3));
    total++; if (g.inbred) inbred++; if (g.bloodlineKey === c.bloodline.key) blood++;
    assert(g.consanguine && g.imperialBlood, "marked, and imperial blood kept");
    assert(E.inheritedTraits(g).some(t => /Inbred|Pure-Blooded/.test(t)), "the trait is shown");
  }
  const rate = inbred / total;
  assert(rate > 0.02 && rate < 0.09, `Concord: defect rate near 5% (${(rate * 100).toFixed(1)}%)`);
  assert(blood / total > 0.9, `the house bloodline runs true (${blood}/${total})`);
  // compounding: a parent who was themselves inbred raises the odds
  let inbred2 = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const c = house("imperial_heir", seed); c.inbred = true;
    const sis = kinsman(c, "Sister");
    const g = E.inheritGenome(E.playerGenome(c), sis.geno, new E.RNG(seed));
    L.kinUnionGenome(c, sis, g, new E.RNG(seed * 3));
    if (g.inbred) inbred2++;
  }
  assert(inbred2 > inbred, `the cost compounds over generations (${inbred} → ${inbred2})`);
});

test("an heir of a kin union keeps more of the bloodline's purity and bears any defect", () => {
  const c = house("imperial_heir", 11);
  c.bloodline = { key: Object.keys(D.BLOODLINE_BY_KEY)[0], rank: 3, purity: 80 };
  const child = kinsman(c, "Son", { age: 20, born: 5 });
  child.geno = { ...E.rollGenome(new E.RNG(2)), bloodlineKey: c.bloodline.key, consanguine: true, inbred: true };
  const heir = L.succeedAsHeir(c, child, new E.RNG(3));
  assert(heir.bloodline?.purity === Math.floor(80 * D.KIN_UNION_PURITY_KEEP), `purity concentrated: ${heir.bloodline?.purity}`);
  assert(heir.inbred, "the defect carries into the heir");
});

test("Concord works from either parent, applies only once and leaves ordinary risk unchanged", () => {
  const royal = { imperialBlood: true }, ordinary = {};
  const percent = (a, b, close) => Math.round(E.kinRisk(a, b, close) * 100);
  assert(percent(ordinary, ordinary, true) === 25 && percent(ordinary, ordinary, false) === 10, "ordinary risk");
  assert(percent(royal, ordinary, true) === 5 && percent(ordinary, royal, true) === 5, "either parent");
  assert(percent(royal, royal, false) === 2 && percent(royal, {inbred:true}, true) === 8, "no double reduction");
  const child = E.inheritGenome(E.rollGenome(new E.RNG(3)), E.playerGenome(house("royal")), new E.RNG(2));
  assert(E.inheritedTraits(child).includes(D.DYNASTIC_TRAIT.name), "trait inherited outside a kin match");
});

test("a married adult descendant remains a child and heir, without a self-parent link", () => {
  let c = house("peasant");
  c.age = 51;
  let d = kinsman(c, "Daughter", { born: 25, age: 26, _awakened: true });
  L.doRelationAction(c, d, "court", stub(0));
  L.doRelationAction(c, d, "propose", stub(0));
  assert(d.married && L.eligibleHeirs(c).includes(d), "heir after marriage");
  L.tryForChild(c, d, stub(0));
  c = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(3));
  d = L.livingSpouses(c)[0];
  const tree = E.syncFamilyTree(c);
  const self = tree.nodes.find(n => n.isPlayer), daughter = tree.nodes.find(n => n.id === d.familyId);
  assert(daughter.fatherId === self.id && !daughter.motherId && daughter.kin === "Daughter", "original parentage");
  const baby = L.childrenOf(c).find(n => n !== d);
  assert(baby.geno.consanguine && baby.coParentFamilyId === daughter.id, "both parents recorded");
  const next = L.succeedAsHeir(c, d, new E.RNG(7));
  assert(next.relationships.find(n => n.familyId === baby.familyId)?.kin === "Son", "new perspective after succession");
  L.severTies(c, d, "divorce", stub(0));
  assert(!self.spouseIds.includes(d.familyId) && daughter.fatherId === self.id && L.childrenOf(c).includes(d), "divorce removes only the spouse link");
});

test("imperial and noble recommendations are optional, reproducible and weighted", () => {
  const counts = [];
  for (const bg of ["imperial_heir", "noble", "peasant"]) {
    const c = house(bg);
    c.relationships = [];
    const n = kinsman(c, "Cousin");
    let matches = 0;
    for (c.age = 18; c.age < 518; c.age++) {
      if (L.houseRecommendation(c)) matches++;
    }
    assert(!n.married && !E.isCompanion(n), "the player decides");
    counts.push(matches);
  }
  assert(counts[0] > counts[1] * 2 && counts[1] > 30 && counts[2] === 0, "relative house priorities");
  const people = [1,2,3,4,5].map(nid => ({ name: "Qi " + nid, nid, age: nid === 5 ? 17 : 30, alive: true,
    imperialBlood: nid <= 2, clanKey: nid > 2 ? "x" : null }));
  assert(E.preferredHousePair(people, stub(0.2)).every(n => n.imperialBlood), "imperial preference");
  assert(E.preferredHousePair(people, stub(0.5)).every(n => n.clanKey === "x" && n.age >= 18), "noble preference");
  assert(!E.preferredHousePair(people, stub(0.8)), "normal matchmaking still available");
  people[3].parentNids = [3];
  assert(E.npcKinDegree(people[2], people[3], new Map()) === "close", "direct NPC parentage");
  people[0].married = true;
  assert(!E.preferredHousePair(people, stub(0.1)), "existing marriages protected");
});

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
