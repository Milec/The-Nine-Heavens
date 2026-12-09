/* Kin unions (近亲联姻) — permitted only to noble and imperial houses, only
 * between adults, never with a parent, child or lineal ancestor/descendant.
 *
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

test("noble, royal and imperial houses may court siblings and collateral kin; commoners may not", () => {
  for (const bg of D.KIN_UNION_BACKGROUNDS) {
    const c = house(bg);
    for (const kin of ["Sister", "Relative"]) assert(canCourt(c, kinsman(c, kin)), `${bg} may court a ${kin}`);
  }
  for (const bg of ["peasant", "merchant", "martial"]) {
    const c = house(bg);
    const sis = kinsman(c, "Sister");
    assert(!canCourt(c, sis) && /Only noble and imperial houses/.test(L.courtshipBlock(c, sis)), `${bg} may not`);
  }
  const raised = house("peasant", 3); raised.nobility.rank = 1;
  assert(canCourt(raised, kinsman(raised, "Sister")), "a commoner raised to the peerage founds a noble house");
});

test("never a parent, child or lineal ancestor/descendant — whatever the house", () => {
  const c = house("imperial_heir");
  for (const kin of ["Mother", "Father", "Son", "Daughter", "Grandson", "Granddaughter", "Ancestor", "Honoured Ancestor"]) {
    const n = kinsman(c, kin);
    assert(!canCourt(c, n) && /no house permits/.test(L.courtshipBlock(c, n)), `${kin} is never courted`);
  }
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
  assert(rate > 0.15 && rate < 0.35, `siblings: defect rate near 25% (${(rate * 100).toFixed(1)}%)`);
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

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
