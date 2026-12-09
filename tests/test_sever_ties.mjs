/* Every bond not of blood can be ended: a master taken leave of, a friendship,
 * mentorship or sworn oath severed, a marriage dissolved.
 *
 * Playtest: "He can't leave his master even after leaving the sect."
 *
 * Run with:  node tests/test_sever_ties.mjs
 */
import { readFileSync } from "node:fs";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message}\n${e.stack.split("\n").slice(1, 3).join("\n")}`); }
}
const stub = v => ({ random: () => v, randint: a => a, uniform: a => a, choice: arr => arr[0], choices: arr => arr[0], sample: (arr, n) => arr.slice(0, n) });
function withBond(seed, bond) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Bond Breaker", "male", { backgroundKey: "peasant" });
  Object.assign(c, { age: 30, realm: 3, awakened: true, alive: true });
  const npc = { name: `Bond ${seed}`, sex: "female", alive: true, age: 80, affinity: 50, ...bond };
  E.ensureNpcProfile(npc, rng, { realm: bond.realmHint ?? 5 });
  c.relationships.push(npc);
  return { c, npc };
}
const has = (c, npc, id) => L.relationActions(c, npc).some(a => a.id === id);

console.log("Severing ties\n");

test("a disciple can take leave of their master, inside or outside the sect", () => {
  for (const sectKey of ["azure", null]) {
    const { c, npc } = withBond(1, { role: "master", formalMaster: true, sectKey: "azure" });
    c.sectKey = sectKey; c.sectRank = 0;
    assert(has(c, npc, "leavemaster"), `leave offered (sect ${sectKey})`);
    const sv = L.severance(c, npc);
    assert(sv.lines.join(" ").includes("%"), "the confirmation shows the odds");
  }
});

test("a gracious parting leaves a friend (and mentor); a bitter one costs renown and may make an enemy", () => {
  const good = withBond(2, { role: "master", formalMaster: true, sectKey: "azure", affinity: 60 });
  L.doRelationAction(good.c, good.npc, "leavemaster", stub(0));
  assert(good.npc.role === "friend" && good.npc.mentor && !E.hasFormalMaster(good.c), "parted as friend and mentor");
  const bad = withBond(3, { role: "master", formalMaster: true, sectKey: "azure", affinity: -5 });
  const fame = bad.c.reputation;
  const msg = L.doRelationAction(bad.c, bad.npc, "leavemaster", stub(0.999)).join(" ");
  assert(!E.hasFormalMaster(bad.c) && bad.c.reputation === Math.max(-50, fame - 4), `renown falls: ${msg}`);
  assert(["enemy", "friend"].includes(bad.npc.role) && bad.npc.role !== "master", "no longer your master");
  assert(bad.npc.role === "enemy", "a master already cold to you becomes an enemy");
});

test("leaving the sect and having surpassed the master make a graceful parting likelier", () => {
  const p = (inSect, realm) => {
    const { c, npc } = withBond(4, { role: "master", formalMaster: true, sectKey: "azure", affinity: 20 });
    c.sectKey = inSect ? "azure" : null; c.realm = realm;
    return Number(L.severance(c, npc).lines[1].match(/(\d+)%/)[1]);
  };
  assert(p(false, 3) > p(true, 3), "having left the sect helps");
  assert(p(false, 9) > p(false, 3), "having surpassed them helps");
});

test("friendships, mentorships and sworn oaths can be severed; blood kin cannot", () => {
  const f = withBond(5, { role: "friend" });
  assert(has(f.c, f.npc, "sever"), "sever offered to a friend");
  L.doRelationAction(f.c, f.npc, "sever", stub(0.999));
  assert(!f.c.relationships.includes(f.npc) && f.c.world.npcs.some(n => n.nid === f.npc.nid), "the friend leaves your bonds but lives on in the world");
  const s = withBond(6, { role: "friend", sworn: true, affinity: 80 });
  assert(L.relationActions(s.c, s.npc).find(a => a.id === "sever").label.includes("割袍断义"), "sworn oath dissolution");
  const rep = s.c.reputation;
  L.doRelationAction(s.c, s.npc, "sever", stub(0.999));
  assert(s.c.reputation === rep - 3 && !s.npc.sworn, "breaking an oath costs renown");
  const kin = withBond(7, { role: "family", kin: "Mother" });
  assert(!L.severance(kin.c, kin.npc), "blood ties are not severed this way");
});

test("a marriage can be dissolved; the consort seat follows it", () => {
  const { c, npc } = withBond(8, { role: "companion", married: true, affinity: 70 });
  assert(has(c, npc, "divorce"), "divorce offered");
  L.doRelationAction(c, npc, "divorce", stub(0));
  assert(!npc.married && npc.role === "friend" && !L.livingSpouses(c).includes(npc), "a gentle parting leaves a friend");
  const crowned = L.bornCharacter(new E.RNG(9), "Sovereign", "male", { backgroundKey: "imperial_heir" });
  Object.assign(crowned, { age: 25, realm: 6, awakened: true, location: E.getImperialCapital(crowned).id });
  Object.assign(crowned.nobility, { courtFavor: 200, mandate: 100 });
  E.claimDragonThrone(crowned);
  const wife = { name: "Consort Lin", sex: "female", role: "companion", married: true, age: 24, alive: true, affinity: 60 };
  crowned.relationships.push(wife); E.syncFamilyTree(crowned); E.ensureEmpire(crowned);
  assert(E.resolveTitle(crowned, wife) === "Empress Consort", "wed: Empress Consort");
  L.doRelationAction(crowned, wife, "divorce", stub(0));
  assert(E.resolveTitle(crowned, wife) !== "Empress Consort", "divorced: no longer consort");
});

test("severing is confirmed in the interface, and survives save/load", () => {
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(/const sv = L\.severance\(c, n\);[\s\S]{0,120}confirmStep\(/.test(ui), "the relationship screen confirms before severing");
  const { c, npc } = withBond(10, { role: "master", formalMaster: true, sectKey: "azure", affinity: 60 });
  L.doRelationAction(c, npc, "leavemaster", stub(0));
  const back = JSON.parse(JSON.stringify(c)); E.migrateSave(back, new E.RNG(1));
  assert(!E.hasFormalMaster(back), "the parting persists");
});

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
