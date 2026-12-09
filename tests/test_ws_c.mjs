/* Workstream C regression tests: family support (requests, allowances and
 * stipends) and training under parents and relatives.
 *
 * Run with:  node tests/test_ws_c.mjs   (needs Node 18+ for ES modules)
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error("Assertion failed: " + (msg || ""));
}
function test(name, fn) {
  fn();
  passed += 1;
  console.log("  ✓ " + name);
}

// Deterministic dice: `roll` decides every random() (low = success), uniform → midpoint.
const dice = (roll = 0.001) => ({
  random: () => roll, randint: (a) => a, uniform: (a, b) => (a + b) / 2,
  choice: arr => arr[0], sample: (arr, n) => arr.slice(0, n),
});
function withMethod(c) {
  E.ensureCultivationMethods(c);
  if (E.canCultivateQi(c).ok) return c;
  const k = D.CULTIVATION_METHODS.filter(m => m.tier === 1 && !m.sectKey && E.methodCompatibility(c, m.key).usable)[0]?.key;
  if (!k) return c;   // the rootless circulate nothing
  if (!c.cultivationMethods.includes(k)) c.cultivationMethods.push(k);
  c.activeMethod = k;
  return c;
}
// A child of the given birth, at a given age, with steady parents (fixed temperament & affection).
function child(bg, age = 10, opts = {}) {
  const c = L.bornCharacter(new E.RNG(opts.seed ?? 4242), "Zhao Ming", "male", { backgroundKey: bg, rootKey: opts.rootKey || "dual" });
  c.age = age;
  c.awakened = age >= D.AWAKENING_AGE;
  if (c.awakened) withMethod(c);
  for (const n of c.relationships) if (L.familyKinClass(n)) { n.tmpr = opts.tmpr || "righteous"; n.affinity = opts.affinity ?? 60; }
  return c;
}
const kin = (c, k) => c.relationships.find(n => n.kin === k);

function testImperialHeirAsksEachParent() {
  const c = child("imperial_heir", 10);
  const father = kin(c, "Father"), mother = kin(c, "Mother");
  assert(father.title === "Imperial Sovereign" && mother.title === "Empress Consort", "the heir's parents are the Sovereign and the Empress Consort");
  for (const p of [father, mother]) assert(L.relationActions(c, p).some(a => a.id === "askhelp"), `${p.kin} can be asked for resources`);
  const treasury0 = c.world.empire.treasury, stones0 = c.spiritStones;
  const a = L.doRelationAction(c, mother, "askhelp", dice()).join(" ");
  assert(!/coddle/.test(a), "no generic refusal for the heir");
  assert(a.includes(mother.name) && a.includes("Empress Consort") && a.includes("Imperial Treasury"), `mother's gift names her, her office and the treasury: ${a}`);
  const fromMother = c.spiritStones - stones0;
  assert(fromMother >= 50, `the Empress Consort supports the Crown Heir generously (${fromMother})`);
  const b = L.doRelationAction(c, father, "askhelp", dice()).join(" ");
  assert(b.includes(father.name) && b.includes("Imperial Sovereign") && /Crown Heir/.test(b), `father's gift is contextual: ${b}`);
  assert(c.spiritStones - stones0 > fromMother, "the Sovereign also gives");
  assert(c.world.empire.treasury < treasury0, "the gifts are drawn from the Imperial Treasury");
  assert(c.pills > 0, "an awakened heir also receives Qi pills");
}

function testHouseholdWealthScalesSupport() {
  const peasant = child("peasant", 10), noble = child("noble", 10), heir = child("imperial_heir", 10), slave = child("slave", 10);
  const offer = c => L.familySupportOffer(c, kin(c, "Father") || kin(c, "Mother")).stones;
  assert(offer(peasant) > 0 && offer(peasant) < 10, `a peasant family spares a few stones (${offer(peasant)})`);
  assert(offer(noble) >= 4 * offer(peasant), `a cultivation clan gives far more (${offer(noble)} vs ${offer(peasant)})`);
  assert(offer(heir) > offer(noble), "the Crown Heir is supported most of all");
  const s0 = peasant.spiritStones;
  const msg = L.doRelationAction(peasant, kin(peasant, "Father"), "askhelp", dice()).join(" ");
  assert(peasant.spiritStones - s0 > 0 && peasant.spiritStones - s0 < 10 && msg.includes(kin(peasant, "Father").name), `peasant father gives a little: ${msg}`);
  const n0 = noble.spiritStones;
  L.doRelationAction(noble, kin(noble, "Father"), "askhelp", dice());
  assert(noble.spiritStones - n0 > 4 * (peasant.spiritStones - s0), "a clan child receives several times a peasant child's gift");
  const sm = L.doRelationAction(slave, kin(slave, "Mother"), "askhelp", dice()).join(" ");
  assert(/owns nothing/.test(sm) && sm.includes(kin(slave, "Mother").name), "a bond-servant mother has nothing to give, and says so");
  // Talent: a house invests more in a better root; a sibling gives less than a parent.
  const weak = child("noble", 10, { rootKey: "quad" }), strong = child("noble", 10, { rootKey: "heavenly" });
  assert(offer(strong) > offer(weak), "a stronger root earns more support");
  // Temperament and affection shape the gift.
  const warm = child("merchant", 10, { tmpr: "jovial", affinity: 90 }), cold = child("merchant", 10, { tmpr: "ruthless", affinity: 10 });
  assert(offer(warm) > offer(cold), "a warm, generous parent gives more than a cold, ruthless one");
}

function testRequestFrequencyLimits() {
  const c = child("noble", 10);
  c.clan.wealth = 5000;   // a well-stocked house: only frequency limits apply here
  const father = kin(c, "Father"), mother = kin(c, "Mother");
  const sib = { name: "Zhao Elder", role: "family", kin: "Brother", sex: "male", age: 22, realm: 2, affinity: 60, alive: true, tmpr: "righteous", power: 5 };
  c.relationships.push(sib);
  L.doRelationAction(c, father, "askhelp", dice());
  const s1 = c.spiritStones;
  const again = L.doRelationAction(c, father, "askhelp", dice()).join(" ");
  assert(/already asked/.test(again) && again.includes(father.name) && c.spiritStones === s1, `asking the same parent twice a year is refused: ${again}`);
  assert(L.relationActionBlock(c, father, "askhelp") === again, "the interface sees the same refusal before spending a deed");
  L.doRelationAction(c, mother, "askhelp", dice());
  const third = L.doRelationAction(c, sib, "askhelp", dice()).join(" ");
  assert(/household has already opened its purse/.test(third) && third.includes(sib.name), `a third request in a year is refused: ${third}`);
  c.age += 1;
  assert(L.relationActionBlock(c, father, "askhelp") === "", "a new year opens the purse again");
  // Asking every year wears patience thin (and gifts shrink).
  const g = [];
  for (let y = 0; y < 3; y++) { const before = c.spiritStones; L.doRelationAction(c, father, "askhelp", dice()); g.push(c.spiritStones - before); c.age += 1; }
  assert(g[0] > g[1] && g[1] > g[2] && g[2] > 0, `consecutive yearly requests shrink (${g})`);
  const worn = L.relationActionBlock(c, father, "askhelp");
  assert(/Every year, the same open hand/.test(worn) && worn.includes(father.name), "a fifth straight year of asking is refused, with the reason");
  c.age += 1;
  assert(L.relationActionBlock(c, father, "askhelp") === "", "a year's rest restores a parent's patience: " + L.relationActionBlock(c, father, "askhelp"));
}

function testEmptyTreasuryAndContextualRefusals() {
  const c = child("imperial_heir", 10);
  const mother = kin(c, "Mother");
  c.world.empire.treasury = 0;
  const s0 = c.spiritStones;
  const msg = L.doRelationAction(c, mother, "askhelp", dice()).join(" ");
  assert(/Imperial Treasury holds only 0/.test(msg) && msg.includes(mother.name) && msg.includes("Empress Consort") && c.spiritStones === s0,
    `an empty treasury is named as the reason: ${msg}`);
  const n = child("noble", 10);
  n.clan.wealth = 5;
  const nm = L.doRelationAction(n, kin(n, "Father"), "askhelp", dice()).join(" ");
  assert(/treasury holds only 5/.test(nm) && nm.includes(n.clan.name), `an empty clan treasury is named: ${nm}`);
  // A grown child of an ordinary house, asking a ruthless parent.
  const adult = child("merchant", 20, { tmpr: "ruthless" });
  const am = L.doRelationAction(adult, kin(adult, "Father"), "askhelp", dice()).join(" ");
  assert(am.includes(kin(adult, "Father").name) && /grown now. Stand on your own feet/.test(am), `strict parents cut off grown children by name: ${am}`);
  // A failed roll speaks in the parent's own temperament.
  const sly = child("merchant", 10, { tmpr: "cunning" });
  const sm = L.doRelationAction(sly, kin(sly, "Father"), "askhelp", dice(0.999)).join(" ");
  assert(sm.includes(kin(sly, "Father").name) && /in return/.test(sm), `a cunning parent bargains: ${sm}`);
  // Too young to ask at all.
  const tot = child("noble", 7);
  assert(/too young/.test(L.doRelationAction(tot, kin(tot, "Father"), "askhelp", dice()).join(" ")), "askhelp keeps its age gate");
}

function testYearlyStipendScalesWithStatus() {
  const heir = child("imperial_heir", 10), noble = child("noble", 10), merchant = child("merchant", 10), peasant = child("peasant", 10);
  const t0 = heir.world.empire.treasury, p0 = heir.pills;
  const hl = L.familyYearly(heir).join(" ");
  assert(heir.pills - p0 === 3 && heir.world.empire.treasury < t0 && /Imperial Treasury/.test(hl) && /Crown Heir/.test(hl), `the Crown Heir's stipend comes from the treasury: ${hl}`);
  assert(/tutors/.test(hl), "a great house keeps tutors for its children");
  const np0 = noble.pills, w0 = noble.clan.wealth;
  L.familyYearly(noble);
  assert(noble.pills - np0 >= 1 && noble.pills - np0 < 3 && noble.clan.wealth < w0, "a clan child's stipend is smaller and drawn from the clan treasury");
  const m0 = merchant.spiritStones;
  const ml = L.familyYearly(merchant).join(" ");
  assert(merchant.spiritStones - m0 >= 5 && merchant.spiritStones - m0 < 30 && ml.includes(kin(merchant, "Father").name), `a merchant family pays a modest allowance: ${ml}`);
  assert(L.familyAllowanceOffer(peasant) === null && L.familyYearly(peasant).length === 0, "a peasant family has no allowance to pay");
  const grown = child("merchant", 16);
  assert(L.familyAllowanceOffer(grown) === null, "allowances end at coming of age");
  heir.world.empire.treasury = 0;
  const dry = L.familyYearly(heir).join(" ");
  assert(/too depleted/.test(dry), "an empty treasury pays no stipend, and says so");
  // Paid through the yearly tick.
  const tick = child("imperial_heir", 9);
  const before = tick.pills;
  const r = L.ageUp(tick, new E.RNG(7));
  assert(r.events.some(e => /^family_stipend/.test(e.id)) && tick.pills > before, "ageUp pays the family stipend");
}

function testTrainingWithRelatives() {
  // A qualified cultivator parent guides an awakened child's qi, scaled by their realm.
  const c = child("imperial_heir", 10, { tmpr: "reclusive", affinity: 0 });
  const father = kin(c, "Father");
  assert(L.relationActions(c, father).some(a => a.id === "guidance"), "an imperial child may train under the Sovereign");
  const gain = realm => {
    c.qi = 0; c.stage = 0; c.realm = 0; father.realm = realm; delete father.lastTrainAge;
    const msg = L.doRelationAction(c, father, "guidance", dice(0.999)).join(" ");
    return { qi: c.qi, msg };
  };
  const hi = gain(8), lo = gain(2);
  assert(hi.qi > 0 && lo.qi > 0 && hi.qi > lo.qi, `a higher-realm instructor teaches more (${hi.qi.toFixed(2)} vs ${lo.qi.toFixed(2)})`);
  assert(hi.msg.includes(father.name) && /guides your qi/.test(hi.msg), "the lesson names the instructor");
  // Sharing the same method deepens the lesson.
  c.qi = 0; delete father.lastTrainAge; father.realm = 2; father.methodKey = c.activeMethod;
  L.doRelationAction(c, father, "guidance", dice(0.999));
  assert(c.qi > lo.qi, "a shared breathing method makes guidance more effective");
  // Once a year per relative.
  const again = L.doRelationAction(c, father, "guidance", dice(0.999)).join(" ");
  assert(/already drilled you this year/.test(again) && L.relationActionBlock(c, father, "guidance") === again, "training is once a year per relative");

  // A mortal parent cannot guide qi, but still teaches what a mortal life can.
  const p = child("peasant", 10);
  const pf = kin(p, "Father");
  pf.realm = 0;
  p.qi = 0;
  const c0 = p.constitution, k0 = p.comprehension;
  const pm = L.doRelationAction(p, pf, "guidance", dice(0.999)).join(" ");
  assert(p.qi === 0 && /cannot guide yours/.test(pm), `a mortal father cannot give qi guidance: ${pm}`);
  assert(p.constitution + p.comprehension === c0 + k0 + 1, "but teaches labour or letters");

  // Age-appropriate: before the Awakening, foundations; before 5, nothing at all.
  const young = child("imperial_heir", 5);
  const yf = kin(young, "Father");
  const q0 = young.qi, comp0 = young.comprehension;
  const ym = L.doRelationAction(young, yf, "guidance", dice(0.999)).join(" ");
  assert(/foundations/.test(ym) && young.qi === q0 && young.comprehension > comp0, `a five-year-old learns foundations: ${ym}`);
  const tot = child("imperial_heir", 4);
  assert(!L.relationActions(tot, kin(tot, "Father")).some(a => a.id === "guidance") && /too young/.test(L.doRelationAction(tot, kin(tot, "Father"), "guidance", dice()).join(" ")), "a toddler is too young to train");
  // A rootless child is drilled in body arts instead.
  const rootless = child("noble", 10, { rootKey: "none" });
  const rc0 = rootless.constitution;
  const rm = L.doRelationAction(rootless, kin(rootless, "Father"), "guidance", dice(0.999)).join(" ");
  assert(rootless.constitution > rc0 && /stances of the flesh/.test(rm), `a rootless child trains the body: ${rm}`);
  // A grown cultivator gets nothing more from a mortal parent, nor from one far below them.
  const grown = child("peasant", 20);
  grown.realm = 2;
  kin(grown, "Father").realm = 0;
  assert(!L.relationActions(grown, kin(grown, "Father")).some(a => a.id === "guidance"), "a mortal parent has nothing left to teach a grown cultivator");
}

function testSaveLoadPersistence() {
  const c = child("imperial_heir", 10);
  const mother = kin(c, "Mother");
  L.doRelationAction(c, mother, "askhelp", dice());
  L.doRelationAction(c, mother, "guidance", dice(0.999));
  const loaded = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(3));
  const m2 = loaded.relationships.find(n => n.kin === "Mother");
  assert(loaded.familyAid.count === 1 && loaded.familyAid.age === 10, "the household ledger survives save/load");
  assert(m2.lastAidAge === 10 && m2.lastTrainAge === 10, "per-relative cooldowns survive save/load");
  assert(/already asked/.test(L.relationActionBlock(loaded, m2, "askhelp")) && /already drilled/.test(L.relationActionBlock(loaded, m2, "guidance")), "cooldowns still bind after reload");
  // An old save without the new fields loads and works.
  const legacy = JSON.parse(JSON.stringify(child("noble", 10)));
  delete legacy.familyAid;
  const old = E.migrateSave(legacy, new E.RNG(4));
  assert(old.familyAid && old.familyAid.count === 0, "legacy saves get an empty ledger");
  const s0 = old.spiritStones;
  L.doRelationAction(old, old.relationships.find(n => n.kin === "Father"), "askhelp", dice());
  assert(old.spiritStones > s0, "and can ask for support at once");
}

try {
  console.log("Workstream C — family support & training:");
  test("a 10-year-old Crown Heir asks each parent and is supported, with contextual messages", testImperialHeirAsksEachParent);
  test("support scales with household wealth, talent, temperament and kinship", testHouseholdWealthScalesSupport);
  test("requests are limited per relative, per household and by patience", testRequestFrequencyLimits);
  test("empty treasuries, strict parents and failed requests are refused in context", testEmptyTreasuryAndContextualRefusals);
  test("the yearly family stipend scales with status and draws on real treasuries", testYearlyStipendScalesWithStatus);
  test("training under relatives scales with realm and method, and respects age and mortality", testTrainingWithRelatives);
  test("family support and training state persist through save/load and legacy migration", testSaveLoadPersistence);
  console.log(`\nAll ${passed} workstream C tests passed.`);
} catch (err) {
  console.error("\n✗ " + err.message);
  console.error(err.stack);
  process.exit(1);
}
