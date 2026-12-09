/* A house teaches its own children (家传功法): an awakened child with a spiritual
 * root is given the best compatible method the household can offer — the
 * parent's arts, clan scriptures, the other parent's art, the Imperial canon for
 * imperial blood, open primers to the house's standing — and better ones as they
 * grow. Sect-guarded and devil-path arts follow the shared rules.
 *
 * Run with:  node tests/test_house_teaching.mjs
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
function parent(bg, seed = 1) {
  const c = L.bornCharacter(new E.RNG(seed), "Silver Tester", "male", { backgroundKey: bg });
  Object.assign(c, { age: 40, alive: true, awakened: true, realm: 5 });
  return c;
}
function kid(c, rootKey = "triple", extra = {}) {
  const k = { name: `Child ${Math.random().toString(36).slice(2, 6)}`, role: "family", kin: "Daughter", sex: "female", born: c.age - 12, alive: true, affinity: 70, ...extra };
  k.geno = { ...E.rollGenome(new E.RNG(5)), rootKey, ...(extra.geno || {}) };
  k._awakened = true;
  E.ensureNpcProfile(k, new E.RNG(9), { realm: extra.realm ?? 0, age: 12 });
  k.methodKey = null;
  c.relationships.push(k);
  return k;
}

console.log("House teaching\n");

test("an awakened child with a root is taught a method; a rootless child is not", () => {
  for (const bg of ["imperial_heir", "noble", "peasant"]) {
    const c = parent(bg);
    const k = kid(c);
    assert(E.teachHouseMethod(c, k), `${bg}: a method is taught`);
    assert(E.npcMethodSpeedMult(k) > 0, `${bg}: the child can now cultivate`);
    const none = kid(c, "none");
    assert(!E.teachHouseMethod(c, none) && !none.methodKey, `${bg}: no root, no qi method`);
  }
});

test("awakening a child of your house starts their instruction", () => {
  const c = parent("imperial_heir", 3);
  const k = { name: "Silver Hanqiu", role: "family", kin: "Daughter", sex: "female", born: c.age - 6, alive: true, affinity: 70 };
  k.geno = { ...E.rollGenome(new E.RNG(11)), rootKey: "dual", imperialBlood: true };
  c.relationships.push(k);
  const lines = L.awakenChild(c, k, new E.RNG(4));
  assert(k.methodKey, "taught at awakening");
  assert(lines.some(l => /begins .*instruction/.test(l)), "the awakening says so");
});

test("imperial blood takes up the Imperial canon once of its realm; a commoner's child never does", () => {
  const c = parent("imperial_heir", 2);
  const k = kid(c, "dual", { geno: { imperialBlood: true } });
  E.teachHouseMethod(c, k);
  assert(k.methodKey !== D.IMPERIAL_METHOD_KEY, "below its minimum realm the canon waits");
  k.realm = E.methodOf(D.IMPERIAL_METHOD_KEY).minRealm;
  E.teachHouseMethod(c, k);
  assert(k.methodKey === D.IMPERIAL_METHOD_KEY, `at its realm the house canon is taught (got ${k.methodKey})`);
  const p = parent("peasant", 2);
  const k2 = kid(p, "dual", { realm: 4 });
  E.teachHouseMethod(p, k2);
  assert(k2.methodKey && !E.methodOf(k2.methodKey).imperial, "no imperial canon outside the blood");
});

test("a house's standing bounds the open methods it can afford", () => {
  const tierOf = bg => { const c = parent(bg, 6); c.cultivationMethods = []; c.clan = null; const k = kid(c, "single", { realm: 6 }); E.teachHouseMethod(c, k); return E.methodOf(k.methodKey)?.tier || 0; };
  assert(E.houseMethodTier(parent("peasant"), {}) < E.houseMethodTier(parent("noble"), {}), "nobles reach higher shelves");
  assert(tierOf("peasant") <= E.HOUSE_METHOD_TIER.cultivator, "a commoner house is bounded");
  assert(tierOf("noble") <= E.HOUSE_METHOD_TIER.noble, "a noble house is bounded");
});

test("sect-guarded and devil-path arts are not handed to the house's children", () => {
  const c = parent("noble", 8);
  const sectArt = D.CULTIVATION_METHODS.find(m => m.sectKey && !m.devil);
  const devil = D.CULTIVATION_METHODS.find(m => m.devil);
  c.cultivationMethods = [sectArt.key, devil.key];
  for (let i = 0; i < 20; i++) {
    const k = kid(c, "single", { realm: 4 });
    E.teachHouseMethod(c, k);
    assert(k.methodKey !== sectArt.key, "a sect's guarded art stays with the sect");
    assert(k.methodKey !== devil.key, "a righteous house does not teach a devil art");
  }
});

test("teaching only ever improves a child's method, and runs on yearly for legacy children", () => {
  const c = parent("imperial_heir", 12);
  const k = kid(c, "triple", { realm: 3 });
  E.teachHouseMethod(c, k);
  const pace = E.npcMethodSpeedMult(k);
  assert(E.teachHouseMethod(c, k) === null && E.npcMethodSpeedMult(k) === pace, "no churn once the best is held");
  // a legacy child, awakened on an older build without a method, is taught in the next year
  const legacy = kid(c, "dual", { realm: 1 });
  c.age += 0; L.ageUp(c, new E.RNG(21));
  assert(legacy.methodKey, "the yearly tick teaches a method-less child of the house");
});

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
