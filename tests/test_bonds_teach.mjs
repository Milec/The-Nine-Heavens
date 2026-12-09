/* A dao companion, spouse or sworn sibling who has walked further teaches you;
 * and NPCs generated above their root's ceiling are reconciled on load by
 * re-fitting the root, not by cutting down the person.
 *
 * Playtest: "my wife is Immortal Ascension — she should literally teach me and
 * give me methods, but there is no option for it."
 *
 * Run with:  node tests/test_bonds_teach.mjs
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
const ALWAYS = { random: () => 0, randint: a => a, uniform: a => a, choice: arr => arr[0], choices: arr => arr[0], sample: (arr, n) => arr.slice(0, n) };
function married(seed, wifeRealm, opts = {}) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Bond Tester", "male", { backgroundKey: "noble", rootKey: "triple" });
  Object.assign(c, { age: 40, realm: 3, stage: 0, awakened: true, alive: true });
  E.ensureCultivationMethods(c);
  const wife = { name: `Wife ${seed}`, sex: "female", role: "companion", married: true, age: 60, alive: true, affinity: 90 };
  E.ensureNpcProfile(wife, rng, { realm: wifeRealm });
  if (opts.techniques) wife.techniques = opts.techniques;
  c.relationships.push(wife);
  return { c, wife, rng };
}
const ids = (c, n) => L.relationActions(c, n).map(a => a.id);

console.log("Learning from close bonds & legacy root refit\n");

test("a stronger wife offers guidance, arts and her breathing method; a weaker one only her company", () => {
  const strongTech = Object.keys(D.TECHNIQUES).filter(k => k !== "basic_breathing").slice(0, 3);
  const { c, wife } = married(7, 8, { techniques: strongTech });
  const a = ids(c, wife);
  assert(a.includes("guidance"), `guidance offered: ${a}`);
  assert(a.includes("seekteaching"), "she can teach an art");
  assert(L.relationActions(c, wife).find(x => x.id === "guidance").label.includes("道侣"), "labelled as a dao companion's guidance");
  const weak = married(8, 1).c, weakWife = weak.relationships.at(-1);
  const w = ids(weak, weakWife);
  assert(!w.includes("seekteaching") && !w.includes("seekmethod") && !w.includes("guidance"), `a weaker spouse has nothing to teach: ${w}`);
});

test("guidance from a dao companion advances cultivation, names her as your wife, and is once a year", () => {
  const { c, wife, rng } = married(11, 8);
  const before = c.qi + E.qiToNext(c) * c.stage;
  const msg = L.doRelationAction(c, wife, "guidance", rng).join(" ");
  assert(/your wife/i.test(msg), `names the bond: ${msg}`);
  assert(c.qi + E.qiToNext(c) * c.stage > before || c.realm > 3, "qi guidance lands");
  assert(L.relationActionBlock(c, wife, "guidance"), "a second lesson the same year is refused");
});

test("her own breathing method is handed down when it suits you; devil-path arts respect alignment", () => {
  let handed = 0, checked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { c, wife } = married(100 + seed, 7);
    const key = L.bondMethodFor(c, wife);
    if (!key) continue;
    checked++;
    if (key === wife.methodKey) handed++;
    const m = E.methodOf(key);
    assert(!m.sectKey || m.sectKey === wife.sectKey, "a sect's guarded art is shared only by its own member");
    assert(E.methodAlignmentOk(c, key, [wife]), "alignment honoured");
    const msgs = L.doRelationAction(c, wife, "seekmethod", ALWAYS).join(" ");
    assert(c.cultivationMethods.includes(key), `learned: ${msgs}`);
  }
  assert(checked > 10 && handed > 0, `wives share methods (checked ${checked}, own method ${handed})`);
});

test("sworn siblings teach too; ordinary friends do not", () => {
  const { c, rng } = married(21, 1);
  const sib = { name: "Sworn Kin", sex: "male", role: "friend", sworn: true, age: 50, alive: true, affinity: 80 };
  E.ensureNpcProfile(sib, rng, { realm: 6 });
  const friend = { ...sib, name: "Plain Friend", sworn: false };
  c.relationships.push(sib, friend);
  assert(ids(c, sib).includes("guidance"), "sworn sibling guides");
  assert(!ids(c, friend).includes("guidance"), "a friend is not a tutor");
});

test("legacy NPCs above their root's ceiling keep their realm; the root is re-fitted once, consistently", () => {
  const rng = new E.RNG(5);
  const c = L.bornCharacter(rng, "Legacy", "male", { backgroundKey: "noble" });
  for (let i = 0; i < 3; i++) L.ageUp(c, rng);
  const wife = { name: "Legacy Wife", sex: "female", role: "companion", married: true, age: 285, alive: true, affinity: 100 };
  E.ensureNpcProfile(wife, rng, { realm: 3 });
  wife.geno.rootKey = "waste"; wife.realm = 10; wife.maxAge = 1e9;   // the pre-fix generation bug
  c.relationships.push(wife);
  delete c.npcRootsRefit;
  const saved = JSON.parse(JSON.stringify(c));
  E.migrateSave(saved, new E.RNG(1));
  const back = saved.relationships.find(n => n.name === "Legacy Wife");
  assert(back.realm === 10, `the wife keeps Immortal Ascension (got ${back.realm})`);
  assert(E.npcRealmCap(back) >= back.realm && back.geno.rootKey !== "waste", `root re-fitted to hold it: ${back.geno.rootKey}, cap ${E.npcRealmCap(back)}`);
  assert(back.maxAge === E.npcLifespan(back), "lifespan derives from the realm");
  assert(saved.npcRootsRefit === 1, "the refit runs once");
  // After the one-time refit, the ordinary ceiling rule governs again.
  back.realm = 10; back.geno.rootKey = "waste";
  E.migrateSave(saved, new E.RNG(2));
  assert(back.realm <= E.npcRealmCap(back), "later violations are clamped, not refitted");
});

test("sect leaders and prodigies are drawn with headroom above their realm", () => {
  let leaders = 0, roomy = 0;
  for (const seed of [1, 2, 3]) {
    const c = L.bornCharacter(new E.RNG(seed), "Headroom", "male", { backgroundKey: "peasant" });
    E.ensurePopulation(c, new E.RNG(seed));
    for (const n of c.world.npcs) {
      if (!n.alive || !["sectmaster", "genius"].includes(n.role)) continue;
      leaders++;
      assert(n.realm <= E.npcRealmCap(n), `${n.name} inside ceiling`);
      if (E.npcRealmCap(n) > n.realm || n.realm >= 9) roomy++;
    }
  }
  assert(leaders > 5 && roomy / leaders >= 0.8, `most leaders can still climb (${roomy}/${leaders})`);
});

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
