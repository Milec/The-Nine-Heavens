/* Regression tests for Workstream A — character generation & NPC realm ceilings.
 *
 *   node tests/test_ws_a.mjs
 *
 * Covers: physique distributions (Jade Dragon vs Undying Golden Body, seeded),
 * creator selection changes never re-rolling unrelated attributes, how roots and
 * physiques apply (and the recorded breakdown), NPC ceiling enforcement at
 * generation and over simulated years, lifespan consistency, and save-load
 * normalization of out-of-ceiling NPCs.
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import { simulatePhysiques } from "../tools/sim_physiques.mjs";
import { simulateNpcRealms, auditNpc } from "../tools/sim_npc_realms.mjs";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log("  ✓ " + name); }
  catch (e) { failed++; console.log("  ✗ " + name + "\n    " + (e.stack || e)); }
}
const ATTRS = E.BIRTH_ATTRS;

console.log("Workstream A — generation & ceilings\n");

test("Jade Dragon vs Golden Body: each leads in its specialty, no cap pinning (seeded)", () => {
  const r = simulatePhysiques(1500, 3, ["ordinary", "dragon", "jade_dragon", "immortal", "titan", "sturdy"]);
  const jade = r.jade_dragon, gold = r.immortal, dragon = r.dragon, ord = r.ordinary;
  // Golden Body is the (rarer) body specialist; Jade Dragon the qi / soul / all-element one.
  assert(gold.constitution.mean > jade.constitution.mean, "Golden Body leads on Constitution");
  assert(gold.constitution.mean - jade.constitution.mean < 7, `the body gap is moderate (${gold.constitution.mean.toFixed(1)} vs ${jade.constitution.mean.toFixed(1)})`);
  assert(jade.qiMult > gold.qiMult && jade.soul.mean > gold.soul.mean + 2, "Jade Dragon leads on qi and soul");
  assert(jade.qiMult > dragon.qiMult && jade.soul.mean > dragon.soul.mean + 2 &&
    Math.abs(jade.constitution.mean - dragon.constitution.mean) < 1, "Jade Dragon is a True Dragon body plus a stronger qi/soul gift");
  for (const k of ["dragon", "jade_dragon", "immortal", "titan", "sturdy"]) {
    assert(r[k].constitution.mean > ord.constitution.mean + 10, `${k} clearly strengthens the body`);
    assert(r[k].constitution.atCap < 0.02, `${k} births are not pinned at the birth cap (${(r[k].constitution.atCap * 100).toFixed(1)}%)`);
    assert(r[k].constitution.max <= E.BIRTH_ATTR_CAP, `${k} stays within the birth cap`);
  }
  // Specialty strength is monotone in the physique's multiplier.
  const order = ["sturdy", "dragon", "titan", "immortal"];   // body ×1.35, ×1.7, ×1.9, ×2.2
  for (let i = 1; i < order.length; i++)
    assert(r[order[i]].constitution.mean > r[order[i - 1]].constitution.mean, `${order[i]} out-bodies ${order[i - 1]}`);
  // Rarity tiers read sensibly from the data.
  assert(D.physiqueProfile("immortal").rarity === "Mythic" && D.physiqueProfile("jade_dragon").rarity === "Legendary" &&
    D.physiqueProfile("ordinary").rarity === "Common", "physique rarity tiers");
  assert(D.physiqueProfile("jade_dragon").focus.includes("Qi") && D.physiqueProfile("immortal").focus === "Body", "physique specialties");
});

test("physique application: post-curve, monotone, never erased by the cap", () => {
  for (let base = 1; base <= E.BIRTH_ATTR_CAP; base++) {
    let prev = base;
    for (const m of [1, 1.2, 1.5, 1.9, 2.2, 3]) {
      const v = E.physiqueBirthValue(base, m);
      assert(v >= prev && v <= E.BIRTH_ATTR_CAP, `monotone in multiplier at base ${base}`);
      if (base < E.BIRTH_ATTR_CAP - 4 && m > 1) assert(v > base, `a special physique always helps (base ${base}, ×${m})`);
      prev = v;
    }
  }
});

test("creator: changing one selection never re-rolls unrelated attributes", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const fateSeed = seed * 104729;
    const born = (o = {}) => L.bornCharacter(new E.RNG(fateSeed), "Same Soul", "female", { fateSeed, ...o });
    const base = born();
    // Physique changes touch only body / soul / fortune.
    let prevPhys = null;
    for (const pk of ["ordinary", "jade_dragon", "immortal", "spirit", "jade_dragon"]) {
      const c = born({ physiqueKey: pk });
      for (const a of ["comprehension", "charm"]) assert(c[a] === base[a], `physique ${pk} leaves ${a} alone`);
      assert(c.root.key === base.root.key && c.root.baseMultiplier === base.root.baseMultiplier && c.appearanceKey === base.appearanceKey &&
        c.omenIndex === base.omenIndex && c.backgroundKey === base.backgroundKey, "physique leaves the other facets alone");
      for (const a of ATTRS) assert(c.birthAttrs[a].rawRoll === base.birthAttrs[a].rawRoll, "base rolls are fixed by the fate seed");
      if (pk === "jade_dragon" && prevPhys) for (const a of ATTRS) assert(c[a] === prevPhys[a], "re-selecting a physique restores identical stats");
      if (pk === "jade_dragon") prevPhys = c;
    }
    // Root changes touch only comprehension (and cultivation speed / affinities).
    for (const rk of ["none", "waste", "triple", "heavenly", "chaos"]) {
      const c = born({ rootKey: rk, physiqueKey: "dragon" });
      const ref = born({ physiqueKey: "dragon" });
      for (const a of ["constitution", "soul", "luck", "charm"]) assert(c[a] === ref[a], `root ${rk} leaves ${a} alone`);
      const comp = D.ROOT_TYPES.find(r => r[0] === rk)[3];
      assert(c.birthAttrs.comprehension.root === c.comprehension - (c.birthAttrs.comprehension.total - c.birthAttrs.comprehension.root), "root part recorded");
      if (comp > 0) assert(c.birthAttrs.comprehension.root >= 0, "a positive root bonus never lowers comprehension");
    }
    const lo = born({ rootKey: "none" }), hi = born({ rootKey: "chaos" });
    assert(hi.comprehension >= lo.comprehension && hi.root.multiplier > lo.root.multiplier &&
      hi.constitution === lo.constitution, "a better root raises comprehension and speed, never Constitution");
  }
});

test("root and physique modifiers apply where designed, breakdown sums exactly", () => {
  for (let seed = 0; seed < 60; seed++) {
    const c = E.generateCharacter(new E.RNG(seed), "B" + seed);
    for (const a of ATTRS) {
      const r = c.birthAttrs[a];
      const sum = r.roll + r.omen + r.root + r.appearance + r.upbringing + r.physique;
      assert(sum === r.total && r.total === c[a], `${a} breakdown sums to the applied value`);
      if (a !== "comprehension") assert(r.root === 0, "roots never add to body/soul/fortune/charm");
    }
    const q = E.physiqueQiMult(c);
    assert(Math.abs(c.root.multiplier - Math.round(c.root.baseMultiplier * q * 1000) / 1000) < 1e-9, "physique qi applies on the root's own speed");
  }
  // The physique's qi affinity survives the True Five Root reforging.
  const t = L.bornCharacter(new E.RNG(9), "T", null, { rootKey: "none", physiqueKey: "titan" });
  t.awakened = true; t.bodyRealm = D.BODY_REALMS.length - 1;
  E.awakenTrueFiveRoot(t);
  assert(t.root.key === "true_five" && t.root.multiplier === Math.round(D.TRUE_FIVE_ROOT[2] * 0.9 * 1000) / 1000, "True Five keeps the physique affinity");
  // Legacy saves gain baseMultiplier without disturbing the applied speed.
  const old = L.bornCharacter(new E.RNG(10), "Old", null, { physiqueKey: "yang", rootKey: "dual" });
  const mult = old.root.multiplier; delete old.root.baseMultiplier; delete old.birthAttrs;
  E.migrateSave(old, new E.RNG(1));
  assert(old.root.multiplier === mult && Math.abs(old.root.baseMultiplier * 1.4 - mult) < 0.002, "legacy root speed is split, not changed");
});

test("NPC ceilings hold at generation (and family relatives have real roots)", () => {
  for (let seed = 1; seed <= 3; seed++) {
    const c = L.bornCharacter(new E.RNG(seed * 31), "Gen " + seed, null, { backgroundKey: ["noble", "sect", "royal"][seed - 1] });
    for (const n of [...c.world.npcs, ...c.relationships]) {
      assert(!auditNpc(n).length, `${n.name}: ${auditNpc(n).join("; ")}`);
      if (n.alive && n.realm > 0 && !E.isMortalNpc(n)) assert(n.geno.rootKey !== "none" && n.methodKey, `${n.kin || n.role} cultivating at realm ${n.realm} has a root and a method`);
    }
    for (const n of c.world.npcs.filter(n => n.alive && n.role === "sectmaster"))
      assert(n.realm >= 7 && n.realm <= E.npcRealmCap(n), "sect masters are strong AND within their talent");
  }
  // An NPC invented at a realm gets a root that reaches it; a known genome is clamped.
  const fresh = E.ensureNpcProfile({ name: "Fresh", role: "friend", alive: true }, new E.RNG(5), { realm: 6 });
  assert(fresh.realm === 6 && E.npcRealmCap(fresh) >= 6, "a fresh NPC is fitted to their realm");
  const known = E.ensureNpcProfile({ name: "Known", role: "friend", alive: true, geno: { ...E.rollGenome(new E.RNG(6)), rootKey: "waste" } }, new E.RNG(6), { realm: 8 });
  assert(known.realm === 3 && known.maxAge === D.REALMS[3][3], "a known waste root is held at Foundation, with Foundation's lifespan");
});

test("NPC ceilings and lifespans hold over simulated years", () => {
  const r = simulateNpcRealms({ worlds: 2, years: 150, seed: 11, auditEvery: 15 });
  assert(r.violations.length === 0, `no impossible NPCs (${r.violations.slice(0, 3).join(" | ")})`);
  for (const w of r.worlds) assert(w.atEnd.overCeiling === 0 && w.atBirth.immortalAscension === 0, "no Immortal Ascension is invented at world birth");
});

test("raised realms: exceptions are recorded, unrecorded raises settle back", () => {
  const rng = new E.RNG(77);
  const n = E.ensureNpcProfile({ name: "Raised", role: "friend", alive: true, geno: { ...E.rollGenome(rng), rootKey: "quad", bloodlineKey: null, destinyKey: null, potential: 20 } }, rng, { realm: 4 });
  n.realm = 9;                                   // e.g. an event bumped them with no reason
  E.advanceNpc(n, rng);
  assert(n.realm === 4 && n.maxAge <= D.REALMS[4][3] + D.bodyRealmAt(n.bodyRealm)[5], "an unexplained raise settles back to the ceiling");
  E.raiseNpcRealm(n, 6, E.NEMESIS_CEILING_REASON);
  assert(n.realm === 6 && E.npcRealmCap(n) === 6 && n.ceilingReasons[0].steps === 2 && n.maxAge === D.REALMS[6][3], "a named raise records its reason and lifespan");
  E.advanceNpc(n, rng);
  assert(n.realm === 6, "a recorded exception is honoured");
  const info = E.npcCeilingInfo(n);
  assert(info.base === 4 && info.exceptions.some(x => x.reason === E.NEMESIS_CEILING_REASON), "ceiling info itemises root reach and exceptions");
  // Player guidance records its reason too.
  const c = L.bornCharacter(new E.RNG(78), "Guide", null);
  c.realm = 8; c.age = 40; c.spiritStones = 10000;
  const pupil = E.ensureNpcProfile({ name: "Pupil", role: "disciple", alive: true, geno: { ...E.rollGenome(rng), rootKey: "waste", bloodlineKey: null, destinyKey: null, potential: 10 } }, rng, { realm: 3 });
  E.guideNpcBeyondCeiling(c, pupil, rng);
  assert(E.npcRealmCap(pupil) === 4 && pupil.ceilingReasons?.length === 1, "guidance is a recorded exception");
});

test("save-load reconciles impossible NPCs once (root re-fitted, realm kept); lifespan follows the realm", () => {
  const c = L.bornCharacter(new E.RNG(4242), "Loader", null);
  const pop = c.world.npcs;
  const bad = pop.find(n => n.alive && !E.isMortalNpc(n) && n.role !== "sectmaster");
  // The reported shape: False Five Root, realm Immortal Ascension, a billion-year lifespan.
  Object.assign(bad, { realm: 10, stage: 0, age: 285, maxAge: 1e9, power: 45810, ceilingBonus: 0, ceilingReasons: undefined });
  bad.geno.rootKey = "waste"; bad.geno.bloodlineKey = null; bad.geno.destinyKey = null; bad.geno.potential = 12;
  const nem = L.bornCharacter(new E.RNG(4243), "Foe", null);
  const save = JSON.parse(JSON.stringify(c));
  // A legacy rootless relative seated at a qi realm.
  const fam = save.relationships.find(n => n.kin === "Father" || n.kin === "Mother");
  if (fam) { fam.realm = 3; fam.geno.rootKey = "none"; fam.methodKey = null; fam.isMortal = false; }
  E.migrateSave(save, new E.RNG(1));
  const loaded = save.world.npcs.find(n => n.nid === bad.nid);
  // A person the player has lived alongside keeps the realm; their impossible root is re-drawn to hold it.
  assert(loaded.realm === 10 && E.npcRealmCap(loaded) >= 10 && loaded.geno.rootKey !== "waste", `root re-fitted to hold the realm (realm ${loaded.realm}, root ${loaded.geno.rootKey})`);
  assert(loaded.maxAge === E.npcLifespan(loaded), `lifespan derives from the realm held (${loaded.maxAge})`);
  assert(save.npcRootsRefit === 1, "the reconciliation is recorded so it runs once");
  if (fam) assert(fam.realm === 3 && fam.geno.rootKey !== "none" && E.npcRealmCap(fam) >= 3, "a legacy rootless relative receives a root that admits their realm");
  for (const n of [...save.world.npcs, ...save.relationships]) assert(!auditNpc(n).length, `${n.name} normalised: ${auditNpc(n).join("; ")}`);
  // A nemesis past their ceiling keeps the realm with the nemesis reason recorded.
  nem.realm = 6;
  const foe = { name: "Old Foe", role: "nemesis", alive: true, realm: 9, stage: 0, age: 60, maxAge: 30000, power: 1e6,
    geno: { ...E.rollGenome(new E.RNG(3)), rootKey: "triple", bloodlineKey: null, destinyKey: null, potential: 20 } };
  nem.relationships.push(foe);
  E.migrateSave(nem, new E.RNG(2));
  assert(foe.realm === 9 && foe.ceilingReasons?.[0]?.reason === E.NEMESIS_CEILING_REASON, "the nemesis mechanic is a recorded exception");
});

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
