import { existsSync, readFileSync } from "node:fs";
/* Smoke and invariant tests for the web (PWA) build of The Nine Heavens.
 *
 * The terminal/Python build has tests/test_game.py; this is its counterpart for
 * the JavaScript engine that powers the primary, mobile-first game. It plays
 * many randomised lives headlessly to guarantee the web build never crashes,
 * the systems interlock cleanly, and — crucially — that age-appropriate gating
 * holds at the model layer, not merely in the interface.
 *
 * Run with:  node tests/test_web.mjs   (needs Node 18+ for ES modules)
 */

import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as C from "../web/combat.js";
import * as G from "../web/gridcombat.js";
import * as MG from "../web/minigames.js";
import * as Ev from "../web/events.js";
import * as Assets from "../web/assets.js";
import * as W from "../web/world.js";
import * as Meta from "../web/meta.js";
import * as Codex from "../web/codex.js";
import { CODEX_ARTICLES, GLOSSARY_TO_CODEX } from "../web/codex_lore.js";
const { EVENTS } = Ev;

/* --------------------------- tiny test harness --------------------------- */
let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error("Assertion failed: " + (msg || ""));
}
// Weapon-gated arts need the matching weapon in hand: arm a test character.
function armWith(c, key) {
  if (!c.artifacts.includes(key)) c.artifacts.push(key);
  E.ensureEquipment(c);
  c.equipment.weapon = key;
  E.ensureEquipment(c);
  return c;
}

// Qi cultivation needs a breathing method (功法): give a test character a compatible one.
function withMethod(c, key = null) {
  E.ensureCultivationMethods(c);
  if (!key && E.canCultivateQi(c).ok) return c;
  const k = key || D.CULTIVATION_METHODS.filter(m => m.tier === 1 && !m.sectKey).map(m => m.key)
    .sort((a, b) => E.methodEffectiveMult(c, b) - E.methodEffectiveMult(c, a))[0];
  if (!c.cultivationMethods.includes(k)) c.cultivationMethods.push(k);
  c.activeMethod = k;
  return c;
}

// Cross-system integration polish: closed qi-method leaks, method ↔ breakthrough &
// Dao Heart, Imperial Court ↔ methods, teaching methods to kin/disciples, the
// denizen age gate, and creator / HUD / weapon-badge metadata.
function testCrossSystemIntegrationPolish() {
  const stub = { random: () => 0.001, randint: a => a, uniform: (a) => a, choice: arr => arr[0], sample: (arr, n) => arr.slice(0, n) };
  const mk = (seed, opts = {}) => {
    const c = L.bornCharacter(new E.RNG(seed), "Polish Tester", "male", { backgroundKey: opts.bg || "peasant", rootKey: opts.rootKey || "triple" });
    c.awakened = true; c.alive = true; c.age = opts.age ?? 30; c.realm = opts.realm ?? 2; c.stage = 0;
    E.ensureCultivationMethods(c);
    return c;
  };
  const seal = c => { c.cultivationMethods = []; c.activeMethod = null; assert(!E.canCultivateQi(c).ok, "sealed tester has no breathing method"); return c; };

  // ---- 1. The seven closed qi leaks ----
  for (const [label, run] of [
    ["rival spar", (c, rng) => { const npc = { name: "Rival Ko", role: "rival", affinity: 0, power: 1, alive: true }; c.relationships.push(npc); E.interactWith(c, npc, rng); }],
    ["dao companion", (c, rng) => { const npc = { name: "Mate Lan", role: "companion", affinity: 60, power: 1, alive: true }; c.relationships.push(npc); E.interactWith(c, npc, rng); }],
    ["duel insight", (c, rng) => { E.sparReward(c, rng, "win"); }],
  ]) {
    const sealed = seal(mk(501)); sealed.qi = 0;
    run(sealed, new E.RNG(7));
    assert(sealed.qi === 0, `${label}: no qi leaks to a methodless cultivator (got ${sealed.qi})`);
    const open = withMethod(mk(501)); open.qi = 0;
    run(open, new E.RNG(7));
    assert(open.qi > 0, `${label}: a cultivator with a breathing method still gains qi`);
  }
  {
    const sealed = seal(mk(502)); sealed.qi = 0; const ins = sealed.daoInsight || 0;
    E.sparReward(sealed, new E.RNG(3), "win");
    assert((sealed.daoInsight || 0) > ins, "duel insight falls back to Dao Insight when sealed");
  }
  // siphonVein (drainSpiritVein)
  for (const sealedRun of [true, false]) {
    const c = sealedRun ? seal(mk(503, { realm: 5 })) : withMethod(mk(503, { realm: 5 }));
    c.qi = 0; const loc = c.world.locations[0]; loc.vein = 3; const st = c.spiritStones;
    E.drainSpiritVein(c, loc.id);
    if (sealedRun) assert(c.qi === 0 && c.spiritStones > st + 35 * 3, "drainSpiritVein: sealed qi crystallises into extra stones, no qi");
    else assert(c.qi > 0, "drainSpiritVein: method-holder siphons qi");
  }
  // exploitCalamity
  for (const sealedRun of [true, false]) {
    const c = sealedRun ? seal(mk(504, { realm: 5 })) : withMethod(mk(504, { realm: 5 }));
    c.qi = 0; const node = c.world.locations[2]; const st = c.spiritStones;
    c.world.calamities = [{ key: "drought_plague", locId: node.id, locations: [node.id], startAge: c.age, endAge: c.age + 4 }];
    E.exploitCalamity(c, node.id, new E.RNG(5));
    const gain = D.CALAMITY_BY_KEY.drought_plague.exploitGain;
    if (sealedRun) assert(c.qi === 0 && c.spiritStones === st + gain + Math.round(gain / 2), "exploitCalamity: sealed chaos is sold for stones, not breathed");
    else assert(c.qi > 0 && c.spiritStones === st + gain, "exploitCalamity: method-holder breathes the chaos");
  }
  // nurtureVein (harvestStarfall 'vein')
  for (const sealedRun of [true, false]) {
    const c = sealedRun ? seal(mk(505, { realm: 5 })) : withMethod(mk(505, { realm: 5 }));
    c.qi = 0; const ins = c.daoInsight || 0; const rng = new E.RNG(9);
    const sf = E.spawnStarfall(c, c.location, rng);
    assert(sf, "starfall spawned for vein harvest");
    const r = E.harvestStarfall(c, c.location, rng, "vein");
    assert(r.ok, "starfall vein harvest succeeds");
    if (sealedRun) assert(c.qi === 0 && c.daoInsight === ins + 6, "harvestStarfall vein: sealed starlight settles as Dao Insight");
    else assert(c.qi > 0, "harvestStarfall vein: method-holder draws the starlight in as qi");
  }
  // ancient cauldron brew (dao_surge)
  for (const sealedRun of [true, false]) {
    const c = sealedRun ? seal(mk(506, { realm: 6 })) : withMethod(mk(506, { realm: 6 }));
    c.qi = 0; c.alchemySkill = 90; c.herbs = 100; c.spiritStones = 5000; c.netherEssence = 5; c.comprehension = 50;
    E.learnAncientFormula(c, "void_breaking_dao");
    const r = E.refineAncientPill(c, "void_breaking_dao", stub);
    assert(r.ok, "void-breaking dao pill refines");
    if (sealedRun) assert(c.qi === 0 && c.comprehension > 50, "ancient dao_surge: sealed → comprehension, no qi");
    else assert(c.qi > 0, "ancient dao_surge: method-holder surges qi");
  }
  // Source check: every direct qi grant in engine.js is gated or flows through cultivationSpeed.
  {
    const src = readFileSync(new URL("../web/engine.js", import.meta.url), "utf8");
    for (const frag of ["qiToNext(c) * rng.uniform(0.1, 0.3)", "qiToNext(c) * rng.uniform(0.4, 0.9)", "qiToNext(c) * frac", "qiToNext(c) * (0.25 + grade * 0.1)", "qiToNext(c) / 2", "qiToNext(c) * 0.5 * potency"]) {
      const line = src.split("\n").find(l => l.includes(`c.qi += ${frag}`));
      const idx = src.indexOf(`c.qi += ${frag}`);
      assert(line && /canCultivateQi\(c\)\.ok/.test(src.slice(Math.max(0, idx - 260), idx + 10)), `qi grant "${frag}" is behind canCultivateQi`);
    }
  }

  // ---- 2. Cultivation Method → breakthrough & Dao Heart ----
  {
    const base = mk(510, { realm: 2 });
    base.comprehension = 10; base.luck = 5; base.soul = 5; base.happiness = 50; base.heartDemonHaze = 0;
    const withM = key => { const c = mk(510, { realm: 2 }); Object.assign(c, { comprehension: 10, luck: 5, soul: 5, happiness: 50, heartDemonHaze: 0 }); return withMethod(c, key); };
    assert(E.methodBreakthroughBonus(seal(base)) === 0, "no method → no breakthrough modifier");
    const earth = withM("cloud_sea"), heaven = withM("dao_heart_canon"), imm = withM("immortal_canon");
    assert(Math.abs(E.methodBreakthroughBonus(earth) - 0.02) < 1e-9, "Earth canon +2% breakthrough");
    assert(Math.abs(E.methodBreakthroughBonus(heaven) - 0.05) < 1e-9, "Heaven canon +5% breakthrough");
    assert(Math.abs(E.methodBreakthroughBonus(imm) - 0.09) < 1e-9, "Immortal canon +9% breakthrough");
    const sealedChance = E.breakthroughChance(base);
    assert(Math.abs(E.breakthroughChance(heaven) - sealedChance - 0.05) < 1e-9, "methodBreakthroughBonus is applied exactly once in breakthroughChance");
    // Supreme: a pure Metal root on the strict Metal Heaven canon.
    const sup = mk(511, { realm: 3, rootKey: "swordroot" });
    withMethod(sup, "sword_immortal");
    assert(E.methodCompatibility(sup, "sword_immortal").grade === "supreme", "swordroot ↔ Sword Immortal canon is Supreme");
    assert(Math.abs(E.methodBreakthroughBonus(sup) - 0.08) < 1e-9, "Supreme resonance adds +3% on top of tier");
    // Ceiling drag: Mortal Primer (ceiling realm 3) assaulting realm 4.
    const low = withM("mortal_breathing"); low.realm = 3;
    const info = E.methodBreakthroughInfo(low);
    assert(info.ceiling === -0.06 && E.methodBreakthroughBonus(low) === -0.06, "breaking past the method's ceiling drags −6%");
    low.realm = 1;
    assert(E.methodBreakthroughBonus(low) === 0, "within the ceiling, a Mortal method neither helps nor drags");
    // Haze: calm orthodox canon eases; Dark art feeds it while karma < 0.
    const calm = withM("lotus_breath"); calm.heartDemonHaze = 20; calm.age = 77;
    E.tickMethodDaoHeart(calm);
    assert(calm.heartDemonHaze === 18, `calm orthodox method eases haze −2/yr (got ${calm.heartDemonHaze})`);
    E.tickMethodDaoHeart(calm);
    assert(calm.heartDemonHaze === 18, "the method haze tick runs once per year");
    const dark = mk(512, { realm: 2 }); dark.root = { ...dark.root, elements: ["Metal"] }; withMethod(dark, "blood_sea");
    assert(E.canCultivateQi(dark).ok, "dark method circulates");
    dark.heartDemonHaze = 10; dark.karma = -5; dark.age = 50;
    E.tickMethodDaoHeart(dark);
    assert(dark.heartDemonHaze > 10, "Dark-affinity method feeds haze while karma is negative");
    const darkGood = mk(512, { realm: 2 }); darkGood.root = { ...darkGood.root, elements: ["Metal"] }; withMethod(darkGood, "blood_sea");
    darkGood.heartDemonHaze = 10; darkGood.karma = 20; darkGood.age = 50;
    E.tickMethodDaoHeart(darkGood);
    assert(darkGood.heartDemonHaze === 10, "Dark method is quiet while karma is non-negative");
  }

  // ---- 3. Imperial Court ↔ Cultivation Methods ----
  {
    const key = D.IMPERIAL_METHOD_KEY, m = D.CULTIVATION_METHOD_BY_KEY[key];
    assert(m && m.imperial && m.tier >= 4, "the dynasty's Imperial Dragon canon is a Heaven+ tier method");
    const royal = mk(520, { bg: "royal", realm: 3, age: 20 });
    royal.location = E.getImperialCapital(royal).id;
    const nob = E.ensureNobility(royal);
    assert(nob.imperialBlood && nob.rank === 2, "royal birth: Viscount with Imperial Blood");
    assert(!E.marketMethods(royal).some(o => o.key === key), "the imperial canon is never sold on the open market");
    nob.courtFavor = 10;
    assert(!E.claimImperialMethod(royal).ok, "claiming the canon needs enough court favour");
    nob.courtFavor = 100;
    const res = E.claimImperialMethod(royal);
    assert(res.ok && royal.cultivationMethods.includes(key) && nob.courtFavor === 100 - D.IMPERIAL_METHOD_COST, "Imperial-Blood Viscount claims the canon for court favour");
    assert(!E.claimImperialMethod(royal).ok, "the canon cannot be claimed twice");
    const commoner = mk(521, { realm: 3, age: 20 }); const cn = E.ensureNobility(commoner); commoner.location = E.getImperialCapital(commoner).id; cn.rank = 2; cn.courtFavor = 100;
    assert(!E.claimImperialMethod(commoner).ok, "a Viscount without Imperial Blood is refused");
    cn.rank = 3;
    assert(E.claimImperialMethod(commoner).ok, "an Earl may claim the canon");
    // Imperial Blood synergy: exactly one grade higher, single-stacked.
    const plain = E.methodCompatibility(commoner, key), blood = E.methodCompatibility(royal, key);
    commoner.root = royal.root;
    const plainSame = E.methodCompatibility(commoner, key);
    const order = ["incompatible", "strained", "compatible", "harmonious", "supreme"];
    assert(blood.imperialSynergy && order.indexOf(blood.grade) === order.indexOf(plainSame.grade) + 1, "Imperial Blood lifts the dragon canon exactly one grade");
    assert(!plain.imperialSynergy && !E.methodCompatibility(royal, "cloud_sea").imperialSynergy, "the synergy applies only to imperial methods");
  }

  // ---- 4. Teaching a Cultivation Method to a child / disciple ----
  {
    assert(D.SOCIAL_ACTION_AGE_MIN.teachmethod === 16, "teachmethod is age-gated at 16");
    const rng = new E.RNG(530);
    const p = withMethod(mk(530, { realm: 3, age: 34 }));
    const geno = { ...E.rollGenome(rng), rootKey: "triple" };
    const kid = { name: "Little Bo", kin: "Son", role: "family", born: p.age - 8, alive: true, _awakened: true, geno, realm: 0, stage: 0, affinity: 10 };
    p.relationships.push(kid);
    assert(L.relationActions(p, kid).some(a => a.id === "teachmethod"), "an awakened rooted child of 8 can be taught your method");
    const babe = { ...kid, name: "Wee Mo", born: p.age - 4, _awakened: false };
    assert(!L.relationActions(p, babe).some(a => a.id === "teachmethod"), "a child under 6 cannot be taught a method");
    const aff0 = kid.affinity;
    const lines = L.doRelationAction(p, kid, "teachmethod", rng);
    assert(kid.methodKey === p.activeMethod && kid.affinity > aff0 && lines.length, "teachmethod sets npc.methodKey and deepens affinity");
    assert(E.npcMethodSpeedMult(kid) > 1, "an imparted method quickens the child's pace");
    const young = withMethod(mk(531, { realm: 3, age: 12 }));
    const kid2 = { ...kid, name: "Sis", born: young.age - 7, methodKey: undefined };
    young.relationships.push(kid2);
    assert(!L.relationActions(young, kid2).some(a => a.id === "teachmethod"), "a player under 16 cannot impart methods");
    assert(/too young/.test(L.doRelationAction(young, kid2, "teachmethod", rng)[0]), "doRelationAction enforces the teachmethod age gate");
    const disc = { name: "Disciple Wu", role: "disciple", alive: true, geno: { ...E.rollGenome(rng), rootKey: "dual" }, realm: 1, stage: 0, affinity: 20, power: 10 };
    p.relationships.push(disc);
    assert(L.relationActions(p, disc).some(a => a.id === "teachmethod"), "disciples can be taught your method");
    L.doRelationAction(p, disc, "teachmethod", rng);
    assert(disc.methodKey === p.activeMethod, "disciple receives your method");
    // advanceNpc boost: same seed, same NPC — with vs. without the method.
    const a = { ...disc, methodKey: null, cultProgress: 0, realm: 2, stage: 0, alive: true }, b = { ...disc, cultProgress: 0, realm: 2, stage: 0, alive: true };
    E.advanceNpc(a, new E.RNG(77)); E.advanceNpc(b, new E.RNG(77));
    assert(b.cultProgress > a.cultProgress, `advanceNpc climbs faster with an imparted method (${b.cultProgress} > ${a.cultProgress})`);
  }

  // ---- 5. Denizen age gate ----
  {
    const tot = mk(540, { age: 4 }); tot.awakened = false;
    const npc = (tot.world.npcs || []).find(n => n.alive && (n.age || 0) >= 16) || { name: "Stranger", alive: true, age: 30, realm: 1, power: 5 };
    npc.home = tot.location;
    const acts = L.denizenActions(tot, npc).map(a => a.id);
    assert(!acts.includes("acquaint") && !acts.includes("recruit"), "a child under 6 cannot acquaint or recruit a grown stranger");
    assert(/too young/.test(L.acquaintDenizen(tot, npc, new E.RNG(1))[0]), "acquaintDenizen enforces the age gate");
    tot.age = 10;
    assert(L.denizenActions(tot, npc).some(a => a.id === "acquaint"), "from age 6 a child may seek acquaintances");
  }

  // ---- 6. Creator / profile / weapon metadata ----
  {
    const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
    const css = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
    const sw = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
    for (const f of ["function profileSystemChips", "function creatorSystemRows", "function weaponFamilyBadge", "function techWeaponBadge", "E.claimImperialMethod(c)", "E.methodBreakthroughInfo(c)", "None — acquire after Awakening", "openCultivationMethods()", "openNobilityCourt(\"Court\")", "openClanHall(\"Overview\")"])
      assert(ui.includes(f), `ui.js wires ${f}`);
    assert(/creatorSystemRows\(c, veilRoot\)/.test(ui), "creatorPreviewCard shows starting method, peerage and clan rank");
    for (const cls of [".wpn-badge", ".hud-chip", ".cm-break", ".clan-rank-strip"]) assert(css.includes(cls), `style.css styles ${cls}`);
    assert(/@media \(max-width: 420px\)[\s\S]*\.cm-card[\s\S]*\.clan-rank-strip/.test(css), "390px mobile polish for chips, method card and clan strip");
    assert(!sw.includes('"nineheavens-v90"') && /nineheavens-v\d+/.test(sw), "sw.js cache version bumped");
    const fams = new Set(Object.values(D.ARTIFACT_WEAPON_TYPE));
    for (const f of ["sword", "saber", "spear", "whip", "axe", "scythe"]) assert(fams.has(f) && D.WEAPON_TYPES[f], `weapon family ${f} is represented`);
    for (const [tech, req] of Object.entries(D.TECH_WEAPON_REQ)) assert(D.TECHNIQUES[tech] && D.WEAPON_TYPES[req], `gated art ${tech} names a real weapon family`);
    // Starting metadata the creator card reads.
    const royal = L.bornCharacter(new E.RNG(550), "Prince", "male", { backgroundKey: "royal" });
    assert(E.methodOf(royal.activeMethod || royal.cultivationMethods[0]) && E.ensureNobility(royal).imperialBlood && E.clanRankOf(royal) >= 0, "royal birth has a starting method, Imperial Blood and a clan rank");
    const peasant = L.bornCharacter(new E.RNG(551), "Farmer", "male", { backgroundKey: "peasant" });
    assert(!peasant.cultivationMethods.length && E.ensureNobility(peasant).rank === 0, "peasant birth starts with no method and no peerage");
  }
}

function test(name, fn) {
  fn();
  passed += 1;
  console.log("  ✓ " + name);
}

// Play one life automatically and return the finished character. Each year the
// soul spends a few cultivation "deeds" (gainQi, which does not pass time) and
// breaks through when it stands at a realm wall, then ageUp passes the year and
// drives the whole life-sim loop (events, vitals, NPC ageing, the awakening…).
// This is exactly how a player advances, so it exercises both layers together.
function autoLife(seed, maxYears, { society = true } = {}) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Test " + seed, null);
  // Fast samples focus on the player's life. One full sample and the dedicated
  // society tests keep the populated world in the test suite.
  if (!society) c.world.npcs = [];
  let years = 0;
  while (c.alive && c.realm < D.REALMS.length - 1 && years < maxYears) {
    years += 1;
    if (c.awakened && c.root && c.root.key !== "none") {
      for (let d = 0; d < 3 && c.alive; d++) {
        if (E.canBreakthrough(c)) E.attemptBreakthrough(c, rng);
        else E.gainQi(c, rng, 1.0, c.pills > 0);
      }
    }
    if (c.alive) L.ageUp(c, rng);
  }
  return c;
}

/* ------------------------------- tests ----------------------------------- */
function testBirthWellFormed() {
  for (let seed = 0; seed < 32; seed++) {
    const c = L.bornCharacter(new E.RNG(seed), "Born " + seed, null);
    assert(c.root, "root must be set");
    for (const k of ["comprehension", "constitution", "soul", "luck", "charm"])
      assert(c[k] >= 1 && c[k] <= 160, `${k}=${c[k]} out of range`);
    assert(c.maxHp > 0 && c.hp > 0, "hp must be positive");
    assert(c.realm === 0 && c.stage === 0, "a fresh life starts at Mortal");
    assert(c.age === 0, "birth begins at age 0");
    assert(Array.isArray(c.relationships), "must have a family/relationship list");
  }
}

const sampledLives = [];
function testNoCrashesOverManyLives() {
  for (let seed = 0; seed < 40; seed++) {
    const c = autoLife(seed, seed === 0 ? 800 : 300, { society: seed === 0 });
    sampledLives.push(c);
    assert(c.age >= 0, "age must stay non-negative");
    assert(c.realm >= 0 && c.realm < D.REALMS.length, "realm must stay in range");
    if (!c.alive) assert(c.causeOfDeath, "a dead cultivator must carry a cause of death");
    for (const n of c.relationships)
      assert(n.affinity == null || (n.affinity >= -100 && n.affinity <= 100),
        "NPC affinity must stay within [-100, 100]");
  }
}

function testBirthRandomnessSpreads() {
  const roots = new Set();
  const finalRealms = new Set(sampledLives.map(c => c.realm));
  for (let seed = 0; seed < 100; seed++) {
    roots.add(E.generateCharacter(new E.RNG(seed), "R" + seed).root.key);
  }
  assert(roots.size >= 5, `expected a spread of spiritual roots, got ${roots.size}`);
  assert(finalRealms.size >= 3, `expected a spread of final realms, got ${finalRealms.size}`);
}

function testRootBirthRarities() {
  const weight = Object.fromEntries(D.ROOT_TYPES.map(row => [row[0], row[4]]));
  const total = Object.values(weight).reduce((a, b) => a + b, 0);
  assert(weight.none * 2 === total, "Mortal Veins are half of standard births");
  for (const [common, rare] of [["waste", "quad"], ["quad", "triple"], ["triple", "dual"], ["dual", "heavenly"],
    ["heavenly", "variant"], ["variant", "swordroot"], ["swordroot", "voidroot"], ["voidroot", "chaos"]]) {
    assert(weight[common] > weight[rare], `${common} is more common than ${rare}`);
  }
  assert(weight.swordroot === weight.thunderroot && weight.thunderroot === weight.iceroot, "generational roots have equal odds");
  assert(weight.heavenly_jade === weight.chaos, "both primordial roots are equally rare");
  const rng = new E.RNG(11068);
  const parents = { ...E.rollGenome(rng), rootKey: "chaos", comprehension: 150, constitution: 150, soul: 150 };
  let rootless = 0, inheritedRootless = 0;
  for (let i = 0; i < 10000; i++) {
    rootless += E.rollGenome(rng).rootKey === "none";
    inheritedRootless += E.inheritGenome(parents, parents, rng).rootKey === "none";
  }
  assert(Math.abs(rootless / 10000 - 0.5) < 0.02, "NPC birth rolls use the table directly");
  assert(Math.abs(inheritedRootless / 10000 - 0.5) < 0.02, "even prodigy lineages retain the Mortal Veins birth rate");
}

function testJadeDragonFoundation() {
  const make = (rootKey, physiqueKey) => L.bornCharacter(new E.RNG(704), "Jade", null, {
    rootKey, physiqueKey, backgroundKey: "peasant", omenIndex: 6,
    destinyKeys: ["insect_sage", "beast_whisperer", "pill_tongue"],
  });
  const root = make("heavenly_jade", "ordinary");
  const body = make("none", "jade_dragon");
  const both = make("heavenly_jade", "jade_dragon");
  const chaos = make("chaos", "ordinary");
  assert(root.root.multiplier === chaos.root.multiplier && root.root.elements[0] === "Light" &&
    D.ALL_ELEMENTS.every(element => root.root.elements.includes(element)),
    "Heavenly Jade matches Chaos power and has every affinity, with Light primary");
  root.awakened = true;
  const stats = C.playerCombatStats(root);
  const fire = C.attackAttunement(stats, ["Fire"]);
  const light = C.attackAttunement(stats, ["Light"]);
  const fused = C.attackAttunement(stats, ["Fire", "Light"]);
  assert(fire.attuned && light.attuned && Math.abs(light.multiplier - fire.multiplier - 0.15) < 1e-9,
    "Light attacks get 15 extra percentage points of attunement");
  assert(fused.multiplier === light.multiplier, "mixed Light arts get the bonus once");
  const rng = new E.RNG(705);
  const enemy = C.makeEnemy(root, rng, {});
  assert(C.createBattle(root, enemy, rng).player.lightAttunement === 0.15 &&
    G.createGridBattle(root, { enemies: [enemy] }, rng).player.lightAttunement === 0.15,
    "classic and grid battles both carry the Light bonus");
  root.root.elements = ["Light"];
  E.migrateSave(root, rng);
  assert(root.root.elements.length === D.ALL_ELEMENTS.length, "existing Heavenly Jade saves gain all affinities");
  const oldNpc = { geno: { rootKey: "heavenly_jade" }, rootElements: ["Light"] };
  assert(E.npcRootElements(oldNpc).length === D.ALL_ELEMENTS.length, "existing Jade NPCs gain all affinities");
  assert(root.karma >= 40 && root.karma - chaos.karma >= 40, "Heavenly Jade starts with righteous karma");
  assert(E.methodCompatibility(root, "chaos_genesis").grade === E.methodCompatibility(chaos, "chaos_genesis").grade,
    "both primordial roots can circulate equally demanding methods");
  assert(D.ALL_ELEMENTS.every(element => C.playerCombatStats(body).rootElements.includes(element)),
    "Jade Dragon Body alone has every battle affinity");
  assert(E.bodyRealmCap(body) === 8 && E.bodyRealmCap(make("none", "dragon")) === 7, "Jade Dragon reaches Sovereign Flesh naturally, True Dragon reaches God-Body");
  assert(!root.birthSynergies.includes("jade_dragon_foundation") && !body.birthSynergies.includes("jade_dragon_foundation")
    && both.birthSynergies.includes("jade_dragon_foundation"), "the resonance requires both traits");
  assert(E.birthModifiers(both).bodyTemperBonus - E.birthModifiers(root).bodyTemperBonus >= 0.29999,
    "the Jade Dragon Foundation applies its body-tempering bonus");
}

// The heart of this change: gating must be enforced by the model, however the
// action is reached — not just greyed out in the UI.
function testAgeGatingHolds() {
  // The shared table is the single source of truth, and the UI reads from it.
  assert(D.AGE_MIN && D.ageMin("romance") === D.COMING_OF_AGE, "romance gate is coming-of-age");
  assert(D.ageMin("child") === D.PARENTHOOD_AGE, "childrearing gate is parenthood-age");

  // (1) A child who goes out to mingle never stumbles into a romance.
  for (let seed = 0; seed < 16; seed++) {
    const rng = new E.RNG(seed);
    const c = L.bornCharacter(rng, "Kid " + seed, null);
    c.age = D.ageMin("romance") - 1;          // one year shy of coming-of-age
    for (let i = 0; i < 30; i++) L.mingle(c, rng);
    assert(!c.relationships.some(n => n.role === "companion" && n.alive),
      "a minor must never acquire a dao companion through mingling");
  }

  // (2) Romance-class relationship actions refuse outright below the gate.
  {
    const rng = new E.RNG(99);
    const c = L.bornCharacter(rng, "Youngling", null);
    c.age = D.ageMin("romance") - 1;
    const suitor = { name: "Bai Ling", role: "companion", affinity: 90, alive: true, power: 1 };
    c.relationships.push(suitor);
    for (const action of ["court", "propose", "dual", "trychild"]) {
      const before = L.childrenOf(c).length;
      const out = L.doRelationAction(c, suitor, action, rng).join(" ");
      assert(/too young/i.test(out), `'${action}' must be refused for a minor (got: ${out})`);
      assert(L.childrenOf(c).length === before, "no child may be born to a minor");
      assert(!suitor.married, "marriage must not proceed for a minor");
    }
  }

  // (3) Trying for a child is refused below parenthood age even once wed.
  {
    const rng = new E.RNG(7);
    const c = L.bornCharacter(rng, "Newlywed", null);
    c.age = D.ageMin("child") - 1;
    const spouse = { name: "Spouse", role: "companion", affinity: 90, alive: true, power: 1, married: true };
    c.relationships.push(spouse);
    const out = L.tryForChild(c, spouse, rng).join(" ");
    assert(/too young|of an age/i.test(out), `child-rearing must be refused under ${D.ageMin("child")} (got: ${out})`);
    assert(L.childrenOf(c).length === 0, "no child below parenthood age");
  }

  // (4) Run the yearly simulator across the entire underage window.
  for (let seed = 0; seed < 40; seed++) {
    const rng = new E.RNG(1000 + seed);
    const c = L.bornCharacter(rng, "Life " + seed, null);
    if (seed >= 3) c.world.npcs = [];
    while (c.alive && c.age + 1 < D.ageMin("romance")) {
      L.ageUp(c, rng);
      assert(!c.relationships.some(n => n.role === "companion" && n.alive),
        `seed ${seed}: a companion appeared at age ${c.age}, below the romance gate`);
    }
  }
}

// Exercise the larger systems directly (as the Python suite does) so combat,
// cultivation, alchemy, Dao and treasures all stay crash-free and interlock.
function testSystemsInterlock() {
  const rng = new E.RNG(42);
  const c = L.bornCharacter(rng, "Adept", null);
  // Promote to a realm where every system is unlocked.
  c.realm = 6; c.stage = 2;
  c.comprehension = c.soul = c.constitution = 150;
  c.root = { key: "heavenly", name: "Heavenly Root", multiplier: 2.6, purity: 1, elements: ["fire"] };
  E.recomputeMaxHp(c); E.recomputeMaxAge(c); c.hp = c.maxHp;
  c.herbs = 200; c.spiritStones = 5000;

  // Combat against scaled foes must resolve and never leave hp out of range.
  for (let i = 0; i < 30 && c.alive; i++) {
    c.hp = c.maxHp;
    E.fight(c, rng, ["Rogue Cultivator", E.power(c) * 0.5, (c.realm + 1) * 6, "rogue"]);
    assert(c.hp <= c.maxHp, "hp must never exceed maxHp");
  }
  // Wandering the world.
  for (let i = 0; i < 20 && c.alive; i++) { c.hp = c.maxHp; E.adventure(c, rng); }
  // Alchemy never drives herb stock negative.
  for (let i = 0; i < 30 && c.alive; i++) {
    E.refine(c, rng, D.PILL_RECIPES[i % D.PILL_RECIPES.length][0]);
    assert(c.herbs >= 0, "herb stock must never go negative");
  }
  // Dao meditation at high realm.
  for (let i = 0; i < 80 && (c.daos || []).length < 2; i++) E.meditate(c, rng, 1);
  for (const d of (c.daos || [])) assert(D.DAO_BY_KEY[d], "every comprehended Dao must be valid");
  assert(c.realm >= 0 && c.realm < D.REALMS.length, "realm stays in range after the gauntlet");
}

function testReincarnationCarriesLegacy() {
  const rng = new E.RNG(8);
  const old = L.bornCharacter(rng, "Forebear", null);
  old.realm = 7; old.daos = ["sword", "time"]; old.karma = 100;
  const next = L.reincarnateLife(old, rng, "Reborn");
  assert((next.reincarnationCount || next.rebirths || 0) >= 1 || next.realm === 0,
    "a reincarnated soul begins a fresh life");
  assert(next.realm === 0 && next.age === 0, "rebirth starts over at Mortal, age 0");
  assert(next.comprehension >= 1, "legacy never produces an invalid attribute");
}

// 道之境界: a comprehended Dao deepens through tiers, scaling its bonuses and —
// from Great Mastery — manifesting in battle. Legacy saves must migrate cleanly.
function testDaoTiers() {
  // (1) Legacy save (daos but no daoLevels) migrates to tier 1 each.
  const legacy = { daos: ["sword", "void"], daoFocus: "ghost" };
  E.ensureDaos(legacy);
  assert(E.daoTierOf(legacy, "sword") === 1 && E.daoTierOf(legacy, "void") === 1, "migrated Daos default to Glimpsed");
  assert(legacy.daoFocus === null, "a focus on an unheld Dao is cleared on migration");

  // (2) Deeper tiers scale a Dao's power bonus monotonically upward.
  const c = L.bornCharacter(new E.RNG(7), "Sage", null);
  c.realm = E.DAO_MIN_REALM; c.comprehension = c.soul = c.luck = 150;
  c.daos = ["sword"]; c.daoLevels = { sword: 1 }; c.daoFocus = "sword";
  const bonusAt = lvl => { c.daoLevels.sword = lvl; return E.daoPowerBonus(c); };
  assert(bonusAt(2) > bonusAt(1) && bonusAt(3) > bonusAt(2) && bonusAt(4) > bonusAt(3),
    "each Dao tier must raise the power bonus");

  // (3) Focused meditation actually deepens the focused Dao (and never past 圆满).
  c.daoLevels.sword = 1;
  const rng = new E.RNG(3);
  for (let i = 0; i < 400 && E.daoTierOf(c, "sword") < D.DAO_MAX_TIER && c.alive; i++) {
    c.age = 30; c.maxAge = 9999;     // keep the soul alive through the long meditation
    E.meditate(c, rng, 1);
  }
  assert(E.daoTierOf(c, "sword") === D.DAO_MAX_TIER, "focused meditation reaches Consummation");
  c.daoLevels.sword = D.DAO_MAX_TIER + 5;  // even a corrupt level is clamped in scoring
  assert(D.daoTierFactor(c.daoLevels.sword) === D.daoTierFactor(D.DAO_MAX_TIER), "tier factor clamps to the max tier");

  // (4) Battle manifestations only switch on at Great Mastery (tier 3+).
  const lo = (() => { const x = { daos: ["void", "slaughter"], daoLevels: { void: 2, slaughter: 2 } }; return E.daoBattleMods(x); })();
  const hi = (() => { const x = { daos: ["void", "slaughter"], daoLevels: { void: 4, slaughter: 4 } }; return E.daoBattleMods(x); })();
  assert(lo.pierce === 0 && lo.enemyWeaken === 0, "no battle manifestation below Great Mastery");
  assert(hi.pierce > 0 && hi.enemyWeaken > 0, "Great Mastery+ Daos manifest in battle");
}

// Themed Secret Realms (秘境): each archetype must be well-formed, and the
// engine pieces a delve leans on — themed foes, a named guardian and a themed
// treasure drop — must all resolve to valid, realm-attuned objects.
function testSecretRealmThemes() {
  assert(D.SECRET_REALMS.length >= 6, "expected a spread of themed realms");
  const rng = new E.RNG(99);
  const c = L.bornCharacter(rng, "Delver", null);
  c.realm = 5; c.stage = 2; c.comprehension = c.soul = c.constitution = 140; c.awakened = true;
  E.recomputeMaxHp(c); c.hp = c.maxHp;
  const seen = new Set();
  for (const t of D.SECRET_REALMS) {
    assert(t.key && t.name && t.cn && t.element, `theme well-formed: ${t.key}`);
    assert(!seen.has(t.key), `theme keys must be unique (${t.key})`); seen.add(t.key);
    assert(Array.isArray(t.foes) && t.foes.length >= 2, `theme lists foes: ${t.key}`);
    assert(D.SECRET_REALM_BY_KEY[t.key] === t, `theme index resolves: ${t.key}`);
    // A themed stage foe is well-formed and carries the realm's element.
    const foe = C.makeEnemy(c, rng, { kind: t.kind || undefined, name: rng.choice(t.foes), element: t.element, factor: 1.0 });
    assert(foe.power > 0 && foe.element === t.element && t.foes.includes(foe.name), `themed foe carries realm element: ${t.key}`);
    // The named guardian is a proper boss.
    const g = C.makeBoss(c, rng, { name: t.guardian, element: t.element, factor: 1.4 });
    assert(g.boss && g.power > 0 && g.name === t.guardian, `themed guardian resolves: ${t.key}`);
    // A themed drop always resolves to a real treasure (element/slot themed, with fallback).
    const art = E.randomArtifact(c, rng, null, { element: t.element, slot: t.rewardSlot || null });
    assert(D.ARTIFACT_BY_KEY[art], `themed drop is a real treasure: ${t.key}`);
  }
}

// Dao Heart (道心): resolve strengthens the heart-demon ward and battle
// mind-resistance, is tempered by stillness with diminishing returns, and caps.
function testDaoHeartResolve() {
  const rng = new E.RNG(4);
  const c = L.bornCharacter(rng, "Monk", null);
  c.soul = 80; c.comprehension = 80; c.daoHeart = 10;
  const w0 = E.daoHeartWard(c), r0 = E.mentalResist(c);
  c.daoHeart = 90;
  assert(E.daoHeartWard(c) > w0 && E.mentalResist(c) > r0, "Dao Heart strengthens ward and mental resist");
  assert(E.mentalResist(c) <= 0.6, "mental resist stays capped");
  // Stilling raises it toward the cap; a real gain at low resolve.
  c.daoHeart = 10; E.stillHeart(c, rng);
  assert(c.daoHeart - 10 >= 1, "stilling at low resolve yields a real gain");
  c.daoHeart = 95; const before = c.daoHeart; E.stillHeart(c, rng);
  assert(c.daoHeart > before && c.daoHeart <= E.DAO_HEART_MAX, "stilling raises Dao Heart but never past the max");
  c.daoHeart = E.DAO_HEART_MAX; E.stillHeart(c, rng);
  assert(c.daoHeart === E.DAO_HEART_MAX, "a flawless Dao Heart stays at the max");
}

// New alchemy pills permanently raise their attribute, within the usual caps.
function testAlchemyPills() {
  const rng = new E.RNG(6);
  const c = L.bornCharacter(rng, "Alchemist", null);
  c.comprehension = c.charm = c.luck = 50; c.daoHeart = 10;
  for (const key of ["comprehension", "charm", "fortune", "daoheart"]) {
    assert(D.PILL_BY_KEY[key], `new pill recipe exists: ${key}`);
    assert(E.pricePill(c, key) > 0, `pill carries a price: ${key}`);
  }
  const b = { comprehension: c.comprehension, charm: c.charm, luck: c.luck, daoHeart: c.daoHeart };
  E.grantPill(c, "comprehension", rng, 1); E.grantPill(c, "charm", rng, 1);
  E.grantPill(c, "fortune", rng, 1); E.grantPill(c, "daoheart", rng, 1);
  assert(c.comprehension > b.comprehension && c.charm > b.charm && c.luck > b.luck && c.daoHeart > b.daoHeart,
    "attribute pills raise their attribute");
  c.comprehension = 159; E.grantPill(c, "comprehension", rng, 4);
  assert(c.comprehension <= 160, "an attribute pill respects the cap");
}

// Spirit-beast traits: every tamed beast carries a valid innate trait, Devoted
// beasts bond faster, and a trait-bearing high-rank beast fights without error.
function testBeastTraits() {
  assert(D.BEAST_TRAITS.length >= 4, "expected several beast traits");
  const seen = new Set();
  for (let s = 0; s < 32; s++) {
    const r = new E.RNG(s);
    const c = L.bornCharacter(r, "Tamer" + s, null);
    c.beast = null; c.soul = c.charm = c.comprehension = 120;
    E.tryTame(c, "Iron-Fang Wolf", E.power(c) * 0.15, r);
    if (c.beast) { assert(D.BEAST_TRAIT_BY_KEY[c.beast.trait], "a tamed beast carries a valid trait"); seen.add(c.beast.trait); }
  }
  assert(seen.size >= 2, "innate traits vary across tames");
  const bondAfterFeed = trait => {
    const r = new E.RNG(9); const c = L.bornCharacter(r, "B", null); c.herbs = 100;
    c.beast = E.normalizeBeast({ name: "X", species: "Wolf", baseSpecies: "Wolf", element: "Metal", power: 50, bond: 50, rank: 1, exp: 0, fedThisYear: 0, trait, alive: true });
    E.feedBeast(c, r, false); return c.beast.bond;
  };
  assert(bondAfterFeed("devoted") > bondAfterFeed("ferocious"), "a Devoted beast gains more bond per feed");
  const r = new E.RNG(3); const c = L.bornCharacter(r, "Rider", null);
  c.realm = 6; c.stage = 2; c.comprehension = c.soul = c.constitution = 140; c.awakened = true;
  c.root = { key: "heavenly", name: "Heavenly Root", multiplier: 2.6, purity: 1, elements: ["Fire"] };
  E.recomputeMaxHp(c); c.hp = c.maxHp;
  c.beast = E.normalizeBeast({ name: "Bai", species: "Mythic Wolf", baseSpecies: "Wolf", element: "Metal", power: E.power(c) * 0.3, bond: 90, rank: 4, exp: 0, fedThisYear: 0, trait: "ferocious", alive: true });
  const B = C.createBattle(c, C.makeEnemy(c, r, {}), r, {});
  assert(B.player.beastTrait === "ferocious", "combat captures the beast trait");
  let guard = 0;
  while (!B.over && guard++ < 100) { const a = B.actions().find(x => !x.disabled && x.id !== "flee") || B.actions()[0]; B.act(a.id); }
  assert(B.over, "a trait-bearing beast-assisted battle resolves cleanly");
}

// New combat verbs (sunder armour-break, execute) and Movement Arts (轻功)
// manifesting as real battle evasion.
function testCombatVerbsAndMovement() {
  // The three new techniques exist as skills with their new verbs.
  const byTech = t => Object.values(C.SKILLS).find(x => x.tech === t);
  assert(byTech("mountain_render") && byTech("mountain_render").sunder, "Mountain-Splitting Sunder carries the sunder verb");
  assert(byTech("flowing_light") && byTech("flowing_light").sunder && byTech("flowing_light").hits === 2, "Flowing-Light is a multi-hit sunder");
  assert(byTech("soul_reap") && byTech("soul_reap").execute > 1, "Soul-Reaping Scythe carries the execute verb");
  for (const t of ["mountain_render", "flowing_light", "soul_reap"]) assert(D.TECHNIQUES[t], `technique is in the catalogue: ${t}`);

  // Movement dodge scales with tier and mastery, and stays capped.
  const c = L.bornCharacter(new E.RNG(1), "Runner", null);
  c.movementArts = [];
  assert(E.movementDodge(c) === 0, "no movement art means no battle dodge");
  c.movementArts = ["void_rift"]; c.moveMastery = { void_rift: 0 };
  const untrained = E.movementDodge(c);
  c.moveMastery = { void_rift: 99999 };
  const perfected = E.movementDodge(c);
  assert(perfected > untrained && perfected <= 0.13, "movement dodge rises with mastery and stays capped");

  // Execute lands catastrophically on a foe near death.
  const r = new E.RNG(2); const p = L.bornCharacter(r, "Reaper", null);
  p.realm = 6; p.stage = 2; p.comprehension = p.soul = p.constitution = 140; p.awakened = true;
  p.root = { key: "heavenly", name: "H", multiplier: 2.6, purity: 1, elements: ["Dark"] };
  p.techniques = ["basic_breathing", "soul_reap"]; armWith(p, "blood_scythe"); E.recomputeMaxHp(p); p.hp = p.maxHp;
  const B = C.createBattle(p, C.makeEnemy(p, r, { factor: 3.0 }), r, {});
  B.enemy.hp = B.enemy.maxHp * 0.25; B.enemy.dodge = 0;   // ensure the reaping blow lands
  const res = B.act("soul_reap");
  assert(res.lines.some(l => /EXECUTE/.test(l)), "execute fires against a foe below the HP threshold");

  // Sunder rends a foe's armour (a debuff appears on the enemy).
  const r2 = new E.RNG(5); const p2 = L.bornCharacter(r2, "Render", null);
  p2.realm = 6; p2.stage = 2; p2.comprehension = p2.soul = p2.constitution = 140; p2.awakened = true;
  p2.root = { key: "heavenly", name: "H", multiplier: 2.6, purity: 1, elements: ["Earth"] };
  p2.techniques = ["basic_breathing", "mountain_render"]; E.recomputeMaxHp(p2); p2.hp = p2.maxHp;
  const B2 = C.createBattle(p2, C.makeEnemy(p2, r2, { factor: 4.0 }), r2, {});
  B2.act("mountain_render");
  assert(B2.enemy.statuses.some(s => s.type === "sunder"), "sunder applies an armour-break debuff to the foe");
}

// The Nemesis Reckoning: a spawned nemesis is a fightable peer, and settling the
// grudge slays them, yields a slayer's title and spoils, and lays the rivalry down.
function testNemesisReckoning() {
  const rng = new E.RNG(11);
  const c = L.bornCharacter(rng, "Avenger", null);
  c.realm = 5; c.stage = 2; c.comprehension = c.soul = c.constitution = 130; c.awakened = true;
  c.root = { key: "heavenly", name: "Heavenly Root", multiplier: 2.6, purity: 1, elements: ["Fire"] };
  E.recomputeMaxHp(c); c.hp = c.maxHp;
  // A nemesis appears via the same path the events use.
  L.makeNemesis ? L.makeNemesis(c, rng, "a stolen inheritance") : null;
  let nem = L.getNemesis(c);
  if (!nem) {  // makeNemesis is module-private; spawn via the event API surface instead
    c.relationships.push({ name: "Gu Hanzhi", role: "nemesis", kin: "Nemesis", affinity: -45, alive: true, element: "Metal", grudge: "a stolen inheritance", encounters: 0, realm: 5 });
    nem = L.getNemesis(c);
  }
  assert(nem && nem.alive, "a nemesis exists and lives");
  // They build into a real boss-tier foe from their own profile.
  const foe = C.makeEnemyFromNpc(c, nem, rng, { boss: true });
  assert(foe.boss && foe.power > 0 && foe.name === nem.name, "the nemesis fights as a boss-tier peer");
  // Settling the score slays them and grants the slayer's title + spoils.
  const titlesBefore = c.titles.length, repBefore = c.reputation;
  const lines = E.defeatNemesis(c, nem, rng);
  assert(!nem.alive, "a defeated nemesis is slain");
  assert(c.titles.some(t => t.startsWith("Nemesis Slain")), "slaying a nemesis grants the slayer's title");
  assert(c.reputation > repBefore && lines.length > 0, "the reckoning yields renown and a narrative");
  assert(L.getNemesis(c) === null, "no living nemesis remains after the reckoning");
}

// Branching dialogue: the authored multi-step conversations must unfold into
// follow-on speaker nodes and resolve every branch to terminal narration —
// no dead ends, no crashes, however the player chooses.
function testDialogueTrees() {
  const isNode = r => r && typeof r === "object" && !Array.isArray(r) && Array.isArray(r.choices);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mockApi = c => ({
    qi: () => { c.qi = (c.qi || 0) + 1; }, happy: n => { c.happiness = clamp((c.happiness || 50) + n, 0, 100); },
    heal: n => { c.hp = Math.max(1, (c.hp || 1) + n); }, stones: n => { c.spiritStones = Math.max(0, (c.spiritStones || 0) + n); },
    herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); }, karma: n => { c.karma = (c.karma || 0) + n; },
    note: t => c.log.push([c.age, t]), learnTech: () => "Test Manual",
    meet: (role) => ({ name: "Stranger", role, alive: true }), giveArtifact: () => ["  You obtain a treasure: Test!"],
  });
  // Recursively drive every choice of a node (and its sub-nodes) to a terminal.
  const drive = (node, c, rng, A, depth) => {
    assert(depth < 12, "dialogue tree must terminate");
    assert(node.text != null && node.choices.length >= 1, "a node has text and at least one choice");
    for (const ch of node.choices) {
      if (ch.cond && !ch.cond(c)) continue;
      assert(ch.label != null, "every choice is labelled");
      const r = ch.result(c, rng, A);
      if (isNode(r)) drive(r, c, rng, A, depth + 1);
      else assert(typeof r === "string" || Array.isArray(r), "a leaf is terminal narration");
    }
  };
  const ids = ["dlg_hermit", "dlg_devil_bargain", "dlg_captured_rogue", "dlg_merchant_haggle"];
  for (const id of ids) {
    const e = EVENTS.find(x => x.id === id);
    assert(e && e.choices, `dialogue event exists: ${id}`);
    let sawNode = false;
    for (let seed = 0; seed < 8; seed++) {
      const rng = new E.RNG(seed * 17 + 3);
      const c = L.bornCharacter(rng, "Talker", null);
      c.realm = 3; c.awakened = true; c.spiritStones = 200; c.daoHeart = 20;
      const A = mockApi(c);
      for (const ch of e.choices) {
        if (ch.cond && !ch.cond(c)) continue;
        const r = ch.result(c, rng, A);
        if (isNode(r)) { sawNode = true; drive(r, c, rng, A, 1); }
        else assert(typeof r === "string" || Array.isArray(r), "top-level leaf is terminal");
      }
    }
    assert(sawNode, `${id} opens at least one follow-on dialogue node`);
  }
}

function testEventChoicePreviews() {
  const c = L.bornCharacter(new E.RNG(33), "Forecaster", null);
  const A = { heal() {}, happy() {}, note() {} };
  const pick = id => {
    const rng = new E.RNG(44);
    rng.choices = pool => pool.find(e => e.id === id) || { id: "other", auto: () => "" };
    const event = Ev.rollYearEvents(c, rng, A).find(e => e.id === id);
    assert(event, `${id} can be drawn`);
    return { event, rng };
  };
  const near = (a, b) => Math.abs(a - b) < 1e-9;

  c.age = 6; c.awakened = false; c.constitution = 30; c.comprehension = 160;
  const { event: bully, rng } = pick("child_bully");
  const before = c.constitution;
  const rngState = rng.s;
  const [fight, endure, outwit] = bully.choices;
  assert(near(fight.odds[0].chance, 0.55) && fight.odds[0].stats === "Constitution", "fight odds name Constitution");
  assert(endure.odds.length === 0, "deterministic choice has no stat odds");
  assert(outwit.odds[0].chance === 1 && outwit.odds[0].stats === "Comprehension", "odds clamp to 100%");
  assert(c.constitution === before && rng.s === rngState, "reading odds never resolves an event");
  c.constitution = 60;
  assert(near(bully.choices[0].odds[0].chance, 0.65), "queued choice odds use current stats");
  rng.random = () => 0.6;
  assert(/they scatter/.test(bully.choices[0].fn()[0]), "resolution uses the displayed threshold");
  const fever = pick("child_fever").event;
  assert(fever.choices[1].odds[0].chance === 0.5 && !fever.choices[1].odds[0].stats, "flat odds have no stat dependency");

  c.age = 25; c.awakened = true; c.realm = 3;
  const ruin = pick("ruin").event;
  const ruinOdds = ruin.choices[0].odds.map(o => o.chance);
  assert(ruinOdds.every((chance, i) => near(chance, [0.35, 0.25, 0.2, 0.2][i])), "multi-outcome odds show each interval");
  const hermit = pick("dlg_hermit").event;
  const followUp = hermit.choices[0].fn();
  assert(followUp.choices[2].odds[0].stats === "Comprehension", "follow-up dialogue previews its own checks");

  Ev.arcSet(c, "swordtomb", 2);
  c.age += 2; c.daoHeart = 35;
  const swordHeart = pick("swordtomb_master").event;
  assert(swordHeart.sagaName === Ev.ARC_META.swordtomb.name, "choice card carries the registered saga name");
  assert(swordHeart.choices[0].odds[0].chance === 1, "a guaranteed stat bypass displays 100%");
  Ev.arcSet(c, "foundling", 1);
  const passive = pick("foundling_lost").event;
  assert(passive.auto && passive.sagaName === Ev.ARC_META.foundling.name, "passive saga events carry their saga name");
  assert(EVENTS.filter(e => e.arc).every(e => Ev.ARC_META[e.saga]), "all saga beats declare a registered saga");
}

// Multi-year storyline arcs: a choice now sets an arc's stage; later beats gate
// on that stage and the years elapsed and branch on what came before, threading
// a coherent saga across a life — with genuinely divergent outcomes.
function testStoryArcs() {
  // Arc-state helpers.
  const h = L.bornCharacter(new E.RNG(1), "Arc", null);
  assert(Ev.arcStage(h, "x") === 0, "an unknown arc reads as stage 0");
  Ev.arcSet(h, "x", 1); assert(Ev.arcStage(h, "x") === 1, "arcSet records the stage");
  h.age += 4; assert(Ev.arcYears(h, "x") === 4, "arcYears tracks elapsed years");
  Ev.arcEnd(h, "x"); assert(Ev.arcStage(h, "x") === 0, "arcEnd clears the arc");

  const mkChar = seed => {
    const rng = new E.RNG(seed); const c = L.bornCharacter(rng, "Hero" + seed, null);
    c.realm = 4; c.stage = 2; c.awakened = true; c.comprehension = c.soul = 140; c.daoHeart = 60; c.age = 30; c.spiritStones = 100;
    if (c.root.key === "none") c.root = { key: "heavenly", name: "H", multiplier: 2.6, purity: 1, elements: ["Metal"], comprehensionBonus: 0, display: "H" };
    E.recomputeMaxHp(c); E.recomputeMaxAge(c); c.hp = c.maxHp; return { c, rng };
  };
  const api = (c, rng) => ({
    qi: () => { c.qi = (c.qi || 0) + 1; }, happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + n)); },
    heal: n => { c.hp = Math.max(1, (c.hp || 1) + n); }, stones: n => { c.spiritStones = Math.max(0, (c.spiritStones || 0) + n); },
    herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); }, karma: n => { c.karma = (c.karma || 0) + n; }, note: t => c.log.push([c.age, t]),
    learnTech: () => "Test Manual", giveArtifact: g => E.acquireArtifact(c, E.randomArtifact(c, rng, g)),
    power: () => E.power(c), fight: e => E.fight(c, rng, e),
    meet: (role, opts = {}) => { const n = { name: "NPC" + c.relationships.length, role, affinity: opts.affinity != null ? opts.affinity : 20, alive: true, power: 0 }; E.ensureNpcProfile(n, rng, { realm: opts.realm != null ? opts.realm : 0 }); c.relationships.push(n); return n; },
  });
  const ev = id => EVENTS.find(e => e.id === id);
  const choose = (c, rng, A, id, i) => { const e = ev(id); const ch = e.choices.filter(x => !x.cond || x.cond(c))[i]; return ch.result(c, rng, A); };

  // Sword-tomb arc, heir path: accept → temper → forge → mastery (a sword art).
  { const { c, rng } = mkChar(11); const A = api(c, rng);
    assert(ev("swordtomb_start").cond(c), "the sword-tomb opener is eligible");
    choose(c, rng, A, "swordtomb_start", 0); assert(Ev.arcStage(c, "swordtomb") === 1, "accepting the transmission advances to stage 1");
    c.age += 3; assert(ev("swordtomb_trial").cond(c), "the trial beat comes due after the years pass");
    choose(c, rng, A, "swordtomb_trial", 1); assert(Ev.arcStage(c, "swordtomb") === 2, "tempering advances to stage 2");
    c.age += 3; assert(ev("swordtomb_master").cond(c), "the mastery beat comes due");
    const before = c.techniques.length; choose(c, rng, A, "swordtomb_master", 0);
    assert(Ev.arcStage(c, "swordtomb") === 99, "the sword-tomb arc resolves");
    assert(c.techniques.length > before, "mastering the inheritance teaches a sword art");
  }
  // Virtuous fork ends the arc at once and differently (karma, not a technique).
  { const { c, rng } = mkChar(12); const A = api(c, rng); const k = c.karma;
    choose(c, rng, A, "swordtomb_start", 1);
    assert(Ev.arcStage(c, "swordtomb") === 99 && c.karma > k, "the clean-death fork ends the arc with merit");
  }
  // Foundling arc: take in → neglect → a bitter ward becomes a nemesis.
  { const { c, rng } = mkChar(13); const A = api(c, rng);
    choose(c, rng, A, "foundling_start", 0);
    assert(Ev.arcStage(c, "foundling") === 1, "taking in the ward advances to stage 1");
    const ward = c.relationships.find(n => n.arcTag === "foundling"); assert(ward, "the ward is created and tagged for later beats");
    c.age += 3; choose(c, rng, A, "foundling_raise", 2);
    assert(ward.affinity < 40, "neglect erodes the ward's affinity");
    ward.affinity = -40;
    c.age += 3; choose(c, rng, A, "foundling_grown", 0);
    assert(Ev.arcStage(c, "foundling") === 99 && ward.role === "nemesis", "a neglected ward can grow into a nemesis");
  }
  // Foundling arc, kind path: a treasured ward becomes a devoted disciple.
  { const { c, rng } = mkChar(14); const A = api(c, rng);
    choose(c, rng, A, "foundling_start", 0); const ward = c.relationships.find(n => n.arcTag === "foundling");
    c.age += 3; choose(c, rng, A, "foundling_raise", 0);
    c.age += 3; choose(c, rng, A, "foundling_grown", 0);
    assert(ward.role === "disciple", "a kindly-raised ward becomes a disciple");
  }
  // A due storyline beat is drawn with priority by the year-roller.
  { const { c, rng } = mkChar(15); const A = api(c, rng); Ev.arcSet(c, "swordtomb", 1); c.age += 3;
    const out = Ev.rollYearEvents(c, rng, A);
    assert(out.some(o => { const e = ev(o.id); return e && e.arc; }), "a due arc beat is prioritised in the yearly roll");
  }
}

// Action-triggered arcs: deeds arm an opener (at a chance, or with certainty),
// which then fires gated by age/realm — and each new arc threads to its end.
function testTriggeredArcs() {
  // Arm / disarm mechanics.
  const c = L.bornCharacter(new E.RNG(1), "A", null);
  assert(!E.arcArmed(c, "x"), "nothing is armed at first");
  assert(E.armArc(c, "x", new E.RNG(1), 1) === true && E.arcArmed(c, "x"), "armArc with certainty arms the opener");
  assert(E.armArc(c, "x", new E.RNG(1), 1) === false, "armArc will not double-arm");
  E.disarmArc(c, "x"); assert(!E.arcArmed(c, "x"), "disarmArc clears it");
  assert(E.armArc(c, "y", new E.RNG(1), 0) === false, "a zero chance never arms");
  Ev.arcSet(c, "z", 1); assert(E.armArc(c, "z", null, 1) === false, "an arc already underway cannot be re-armed");

  const mk = seed => {
    const rng = new E.RNG(seed); const cc = L.bornCharacter(rng, "H" + seed, null);
    cc.realm = 5; cc.stage = 2; cc.awakened = true; cc.comprehension = cc.soul = cc.constitution = 150; cc.daoHeart = 80; cc.age = 40; cc.spiritStones = 300; cc.herbs = 50; cc.alchemySkill = 60;
    if (cc.root.key === "none") cc.root = { key: "heavenly", name: "H", multiplier: 2.6, purity: 1, elements: ["Metal"], comprehensionBonus: 0, display: "H" };
    E.recomputeMaxHp(cc); E.recomputeMaxAge(cc); cc.hp = cc.maxHp; return { c: cc, rng };
  };
  const api = (c, rng) => ({ qi: () => {}, happy: () => {}, heal: n => { c.hp = Math.max(1, c.hp + n); }, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); }, herbs: n => { c.herbs = Math.max(0, c.herbs + n); }, karma: n => { c.karma = (c.karma || 0) + n; }, note: () => {}, learnTech: () => "M", giveArtifact: g => E.acquireArtifact(c, E.randomArtifact(c, rng, g)), power: () => E.power(c), fight: e => E.fight(c, rng, e),
    meet: (role, opts = {}) => { const n = { name: "NPC" + c.relationships.length, role, affinity: opts.affinity != null ? opts.affinity : 20, alive: true, power: 0 }; c.relationships.push(n); return n; },
    makeNemesis: g => { const n = { name: "Foe", role: "nemesis", kin: "Nemesis", grudge: g, affinity: -45, alive: true, power: 1, element: "Dark" }; c.relationships.push(n); return n; } });
  const ev = id => EVENTS.find(e => e.id === id);
  const choose = (c, rng, A, id, i) => { const e = ev(id); const ch = e.choices.filter(x => !x.cond || x.cond(c))[i]; return ch.result(c, rng, A); };

  // Soul-poison: arm → opener auto → demonic remedy ends it at a karmic cost.
  { const { c, rng } = mk(21); const A = api(c, rng); E.armArc(c, "soulpoison", rng, 1);
    assert(ev("soulpoison_start").cond(c), "an armed soul-poison opener is eligible");
    ev("soulpoison_start").auto(c, rng, A);
    assert(Ev.arcStage(c, "soulpoison") === 1 && !E.arcArmed(c, "soulpoison"), "the opener advances to stage 1 and disarms itself");
    c.age += 1; assert(ev("soulpoison_seek").cond(c), "the cure-seeking beat is due");
    const k = c.karma; choose(c, rng, A, "soulpoison_seek", 2);
    assert(Ev.arcStage(c, "soulpoison") === 99 && c.karma < k, "the demonic remedy cures the poison at a karmic cost");
  }
  // Soul-poison deadline: after six uncured years the lethal crisis beat is due.
  { const { c, rng } = mk(22); E.armArc(c, "soulpoison", rng, 1); ev("soulpoison_start").auto(c, rng, api(c, rng)); c.age += 6;
    assert(!ev("soulpoison_seek").cond(c) && ev("soulpoison_crisis").cond(c), "past the deadline the crisis supersedes the cure beats");
  }
  // Real combat trigger: fighting demonic foes can arm the soul-poison arc.
  { let armed = false;
    for (let s = 0; s < 40 && !armed; s++) {
      const { c, rng } = mk(100 + s);
      const foe = C.makeEnemy(c, rng, { kind: "rogue", name: "Corpse Refiner", element: "Dark", factor: 1.2 });
      const B = C.createBattle(c, foe, rng, {}); let g = 0;
      while (!B.over && g++ < 80) { const a = B.actions().find(x => !x.disabled && x.id !== "flee") || B.actions()[0]; B.act(a.id); }
      B.finish();
      if (E.arcArmed(c, "soulpoison") || (c.arcs && c.arcs.soulpoison)) armed = true;
    }
    assert(armed, "battling demonic foes can inflict the soul-poison");
  }

  // Master tutelage: arm → accept → diligent trial → graduation teaches Great Void.
  { const { c, rng } = mk(23); const A = api(c, rng); E.armArc(c, "tutelage", rng, 1);
    assert(ev("tutelage_start").cond(c), "an armed master opener is eligible");
    choose(c, rng, A, "tutelage_start", 0); assert(Ev.arcStage(c, "tutelage") === 1, "accepting begins the apprenticeship");
    c.age += 2; choose(c, rng, A, "tutelage_trial", 0); assert(Ev.arcStage(c, "tutelage") === 2, "the trial advances to stage 2");
    c.age += 2; choose(c, rng, A, "tutelage_graduation", 0);
    assert(Ev.arcStage(c, "tutelage") === 99 && c.techniques.includes("great_void"), "a diligent student inherits the Great Void Immortal Canon");
  }
  // Studying with exceptional comprehension certainly draws a hidden master.
  { const { c, rng } = mk(24); c.comprehension = 140;
    L.studyScriptures(c, rng);
    assert(E.arcArmed(c, "tutelage") || (c.arcs && c.arcs.tutelage), "diligent, gifted study arms the master arc");
  }
  // Beast-King: a worthy beast makes the opener eligible; the arc empowers it.
  { const { c, rng } = mk(25); const A = api(c, rng);
    c.beast = E.normalizeBeast({ name: "Bai", species: "Cloud Leopard", baseSpecies: "Cloud Leopard", element: "Wind", power: E.power(c) * 0.3, bond: 90, rank: 2, exp: 0, fedThisYear: 0, trait: "ferocious", alive: true });
    assert(ev("beastking_start").cond(c), "a worthy beast makes the Beast-King opener eligible");
    choose(c, rng, A, "beastking_start", 0); assert(Ev.arcStage(c, "beastking") === 1, "answering the summons begins the arc");
    c.age += 2; choose(c, rng, A, "beastking_trial", 0); assert(Ev.arcStage(c, "beastking") === 2, "the trial advances the arc");
    const before = c.beast.power; c.age += 2; choose(c, rng, A, "beastking_boon", 0);
    assert(Ev.arcStage(c, "beastking") === 99 && c.beast.power > before, "the Beast-King's boon empowers your companion");
  }

  // Sealed Will: realm-armed → commune → take all → climax resolves the arc.
  { const { c, rng } = mk(26); const A = api(c, rng); E.armArc(c, "sealedwill", rng, 1);
    assert(ev("sealedwill_start").cond(c), "an armed Sealed-Will opener is eligible");
    choose(c, rng, A, "sealedwill_start", 0); assert(Ev.arcStage(c, "sealedwill") === 1, "communing begins the arc");
    c.age += 2; choose(c, rng, A, "sealedwill_pull", 0); assert(Ev.arcStage(c, "sealedwill") === 2, "the pull deepens to stage 2");
    c.age += 2; choose(c, rng, A, "sealedwill_climax", 0); assert(Ev.arcStage(c, "sealedwill") === 99, "the Sealed-Will arc resolves at its climax");
  }
  // Sect Schism: a ranked disciple is drawn in; loyalty, fought through, rewarded.
  { const { c, rng } = mk(27); const A = api(c, rng); c.sectKey = "azure"; c.sectRank = 2;
    assert(ev("schism_start").cond(c), "a ranked disciple in a sect can be drawn into a schism");
    choose(c, rng, A, "schism_start", 0); assert(Ev.arcStage(c, "schism") === 1, "taking a side begins the schism arc");
    c.age += 2; const rankBefore = c.sectRank; choose(c, rng, A, "schism_resolve", 0);
    assert(Ev.arcStage(c, "schism") === 99, "the schism resolves");
    assert(c.alive ? (c.sectRank >= rankBefore) : true, "surviving a loyal stand does not cost you rank");
  }
  // Reborn Bond (love): a reincarnation seed surfaces a soul reborn from a past love.
  { const { c, rng } = mk(28); const A = api(c, rng); c.rebornBond = { name: "Yun'er", kind: "love", sex: "female" };
    assert(ev("rebornbond_start").cond(c), "a reincarnation bond makes the Reborn-Bond opener eligible");
    const before = c.relationships.length; choose(c, rng, A, "rebornbond_start", 0);
    assert(Ev.arcStage(c, "rebornbond") === 99 && !c.rebornBond, "the arc resolves and consumes the bond seed");
    assert(c.relationships.length > before && c.relationships.some(n => n.role === "companion"), "approaching a reborn love kindles a new companion");
  }
  // Reborn Bond (foe): approaching a reborn enemy rekindles a nemesis.
  { const { c, rng } = mk(29); const A = api(c, rng); c.rebornBond = { name: "Mo Han", kind: "foe", element: "Dark" };
    choose(c, rng, A, "rebornbond_start", 0);
    assert(c.relationships.some(n => n.role === "nemesis"), "approaching a reborn enemy rekindles a nemesis");
  }
  // Reincarnation seeds a reborn bond from a past life's deepest tie.
  { let seeded = false;
    for (let s = 0; s < 30 && !seeded; s++) {
      const rng = new E.RNG(700 + s);
      const old = L.bornCharacter(rng, "Past", null); old.realm = 6;
      old.relationships.push({ name: "Beloved", role: "companion", affinity: 95, alive: false, sex: "female", power: 0 });
      const next = L.reincarnateLife(old, rng, "Reborn");
      if (next.rebornBond) seeded = true;
    }
    assert(seeded, "a past life's deepest bond can be reborn into the next life");
  }

  // Demon-Path: armed by the lure of power → embrace → feed → become a Demon Sovereign.
  { const { c, rng } = mk(30); const A = api(c, rng); E.armArc(c, "demonpath", rng, 1); c.karma = -20;
    assert(ev("demonpath_start").cond(c), "an armed Demon-Path opener is eligible");
    choose(c, rng, A, "demonpath_start", 0); assert(Ev.arcStage(c, "demonpath") === 1, "embracing the demonic path begins the fall");
    c.age += 2; const k = c.karma; choose(c, rng, A, "demonpath_deepen", 0); assert(Ev.arcStage(c, "demonpath") === 2 && c.karma < k, "feeding the hunger deepens the corruption");
    c.age += 2; choose(c, rng, A, "demonpath_climax", 0);
    assert(Ev.arcStage(c, "demonpath") === 99 && c.techniques.includes("bloodcult_sea"), "a full fall makes you a Demon Sovereign");
  }
  // Blood-Lineage: armed by a first Foundation breakthrough → awaken an ancestral physique.
  { const { c, rng } = mk(31); const A = api(c, rng); c.constitution = 120; E.armArc(c, "bloodline", rng, 1);
    assert(ev("bloodline_start").cond(c), "an armed Blood-Lineage opener is eligible");
    choose(c, rng, A, "bloodline_start", 0); assert(Ev.arcStage(c, "bloodline") === 1, "delving the blood begins the awakening");
    c.age += 2; choose(c, rng, A, "bloodline_trial", 1); assert(Ev.arcStage(c, "bloodline") === 2, "the blood-trial advances the arc");
    const conBefore = c.constitution; c.age += 2; choose(c, rng, A, "bloodline_climax", 0);
    assert(Ev.arcStage(c, "bloodline") === 99 && c.constitution > conBefore, "the awakening reforges a mightier body");
  }
  // A first Foundation breakthrough can arm the Blood-Lineage arc.
  { let armed = false;
    for (let s = 0; s < 30 && !armed; s++) {
      const rng = new E.RNG(800 + s); const c = L.bornCharacter(rng, "B", null);
      c.realm = 2; c.stage = D.REALMS[2][2] - 1; c.awakened = true; c.constitution = 140;
      c.root = { key: "heavenly", name: "H", multiplier: 2.6, purity: 1, elements: ["Earth"], comprehensionBonus: 0, display: "H" };
      c.qi = E.qiToNext(c) * 2; E.attemptBreakthrough(c, rng, { deferTribulation: true });
      if (E.arcArmed(c, "bloodline") || (c.arcs && c.arcs.bloodline)) armed = true;
    }
    assert(armed, "a first Foundation breakthrough can stir an ancestral bloodline");
  }
  // Star-Crossed Love: armed by marriage → the love-tribulation can take a beloved.
  { const { c, rng } = mk(32); const A = api(c, rng);
    const spouse = { name: "Yun", role: "companion", kin: "Wife", married: true, affinity: 90, alive: true, sex: "female", power: 1 };
    c.relationships.push(spouse); E.armArc(c, "tragedy", rng, 1);
    assert(ev("tragedy_start").cond(c), "marriage + an armed omen makes the love-tribulation eligible");
    choose(c, rng, A, "tragedy_start", 0); assert(Ev.arcStage(c, "tragedy") === 1, "vowing to protect begins the arc");
    c.age += 2; assert(ev("tragedy_crisis").cond(c), "the crisis comes due while the spouse lives");
    choose(c, rng, A, "tragedy_crisis", 1);   // let them go
    assert(Ev.arcStage(c, "tragedy") === 99 && !spouse.alive, "letting go costs the beloved their life");
    // A lost, deeply-loved spouse can be reborn next life (arcs interlink).
    c.realm = 6; const next = L.reincarnateLife(c, rng, "Next");
    assert(next.rebornBond === null || next.rebornBond.kind === "love" || next.rebornBond.kind === "foe", "a tragic loss feeds the reborn-bond system cleanly");
  }
  // Marriage at Foundation+ can arm the love-tribulation.
  { let armed = false;
    for (let s = 0; s < 30 && !armed; s++) {
      const rng = new E.RNG(900 + s); const c = L.bornCharacter(rng, "M", null); c.realm = 3; c.awakened = true;
      const sp = { name: "Lei", role: "companion", affinity: 80, alive: true, sex: "male", power: 1 };
      c.relationships.push(sp); L.marry(c, sp, rng);
      if (E.arcArmed(c, "tragedy")) armed = true;
    }
    assert(armed, "a Foundation+ marriage can invite a love-tribulation");
  }

  // Grandmaster's Cauldron: armed by a flawless pill → pursue → gather → refine a legend.
  { const { c, rng } = mk(33); const A = api(c, rng); E.armArc(c, "alchemy", rng, 1);
    assert(ev("alchemy_start").cond(c), "an armed alchemy opener is eligible");
    choose(c, rng, A, "alchemy_start", 0); assert(Ev.arcStage(c, "alchemy") === 1, "taking up the formula begins the arc");
    c.age += 2; choose(c, rng, A, "alchemy_trial", 0); assert(Ev.arcStage(c, "alchemy") === 2, "gathering ingredients advances the arc");
    const skillBefore = c.alchemySkill || 0; c.age += 2; choose(c, rng, A, "alchemy_climax", 0);
    assert(Ev.arcStage(c, "alchemy") === 99 && (c.alchemySkill || 0) > skillBefore, "the grand refinement resolves and sharpens your craft");
  }

  // The Sagas registry & helpers reflect active and resolved storylines.
  { const c = L.bornCharacter(new E.RNG(40), "Saga", null);
    assert(Ev.activeSagas(c).length === 0 && Ev.resolvedSagas(c).length === 0, "a fresh life has no sagas");
    Ev.arcSet(c, "swordtomb", 1); Ev.arcSet(c, "alchemy", 99);
    const active = Ev.activeSagas(c), resolved = Ev.resolvedSagas(c);
    assert(active.length === 1 && active[0].id === "swordtomb" && active[0].name && active[0].text, "an in-progress arc shows as an active saga with a status line");
    assert(resolved.length === 1 && resolved[0].id === "alchemy", "a stage-99 arc shows as a resolved saga");
    // Every arc that can be active has registry metadata (a name and stage lines).
    for (const id of Object.keys(Ev.ARC_META)) { const m = Ev.ARC_META[id]; assert(m.name && m.cn && m.stages, `arc ${id} has saga metadata`); }
  }
}

// Birth options: every root, physique, background, appearance and omen must be
// well-formed and fully integrated — and hand-picking any of them at creation
// must produce a valid, matching soul.
function testBirthOptions() {
  assert(D.ROOT_TYPES.length >= 12 && D.PHYSIQUES.length >= 12, "the birth catalogue has grown");
  // Every root has a tier and (where it cultivates) a concrete element on roll.
  for (const r of D.ROOT_TYPES) {
    const key = r[0];
    assert(D.ROOT_TIER[key] != null, `root ${key} has a talent tier`);
    const c = L.bornCharacter(new E.RNG(5), "Root", null, { rootKey: key });
    assert(c.root.key === key, `create-soul honours the chosen root ${key}`);
    if (key !== "none") assert(c.root.elements.length >= 1, `cultivating root ${key} rolls a concrete element`);
  }
  // New specific-element roots attune correctly.
  for (const [key, el] of [["swordroot", "Metal"], ["thunderroot", "Lightning"], ["iceroot", "Ice"], ["voidroot", "Void"]]) {
    const c = L.bornCharacter(new E.RNG(6), "R", null, { rootKey: key });
    assert(c.root.elements.includes(el), `${key} attunes to ${el}`);
  }
  // Every physique has a lasting-effect entry and a valid hand-picked soul.
  for (const p of D.PHYSIQUES) {
    const key = p[0];
    assert(D.PHYSIQUE_EFFECTS[key] && D.PHYSIQUE_EFFECTS[key].desc, `physique ${key} has a lasting effect`);
    const c = L.bornCharacter(new E.RNG(7), "Phys", null, { physiqueKey: key });
    assert(c.physiqueKey === key && c.constitution >= 1 && c.constitution <= 160, `create-soul honours physique ${key} within caps`);
  }
  // Every background and appearance produces a valid, matching soul.
  for (const b of D.BACKGROUNDS) {
    const c = L.bornCharacter(new E.RNG(8), "Bg", null, { backgroundKey: b[0] });
    assert(c.backgroundKey === b[0] && c.spiritStones >= 0, `background ${b[0]} is well-formed`);
  }
  for (const a of D.APPEARANCES) {
    const c = L.bornCharacter(new E.RNG(9), "Ap", null, { appearanceKey: a[0] });
    assert(c.appearanceKey === a[0] && c.charm >= 1 && c.charm <= 160, `appearance ${a[0]} stays within caps`);
  }
  // A physician's child starts with a real head-start at the furnace.
  assert((L.bornCharacter(new E.RNG(10), "Doc", null, { backgroundKey: "physician" }).alchemySkill || 0) > 0, "a physician's child begins skilled at alchemy");
  // Every omen is well-formed (text + four numeric nudges) and pickable.
  for (let i = 0; i < D.BIRTH_OMENS.length; i++) {
    const o = D.BIRTH_OMENS[i];
    assert(typeof o[0] === "string" && o.length >= 6, `omen ${i} is well-formed`);
    const c = L.bornCharacter(new E.RNG(11), "Om", null, { omenIndex: i });
    assert(c.omen === o[0], `create-soul honours omen ${i}`);
  }
  // New special physiques can be inherited (are part of the genome's special set).
  { const c = L.bornCharacter(new E.RNG(12), "Drag", null, { physiqueKey: "dragon" });
    const g = E.playerGenome(c); assert(g && g.physiqueKey === "dragon", "a special physique enters the heritable genome"); }
}

// The realm is peopled by a living population that fills sects and locations, and
// whose cultivators you can seek out where you stand, recruit, or challenge.
function testWorldPopulationAndDenizens() {
  const rng = new E.RNG(31);
  const c = L.bornCharacter(rng, "Founder", null);
  const pop = c.world.npcs;
  assert(Array.isArray(pop) && pop.length >= 150, `the realm is densely peopled (got ${pop && pop.length})`);
  assert(pop.every(n => !n.alive || n.age != null), "every living denizen carries an age");
  for (const s of D.SECTS)
    assert(pop.some(n => n.alive && n.sectKey === s[0]), `sect ${s[0]} is populated`);

  // Every NPC has the five attributes, born low (tiers 1..3) and climbing with realm.
  for (const stat of ["comprehension", "constitution", "soul", "luck", "charm"]) {
    for (const n of pop) {
      assert(typeof E.npcAttr(n, stat) === "number" && E.npcAttr(n, stat) >= 1, `denizen has a ${stat} stat`);
      assert(n.geno && D.attrTierIndex(n.geno[stat]) <= 2, `denizen's birth ${stat} is tier 1..3`);
    }
  }
  // The cultivation pillars climb with realm: a high-realm master out-stats a novice.
  const low = { role: "world", alive: true }, high = { role: "world", alive: true };
  E.ensureNpcProfile(low, new E.RNG(1), { realm: 1 });
  E.ensureNpcProfile(high, new E.RNG(1), { realm: 9 });
  assert(E.npcAttr(high, "constitution") > E.npcAttr(low, "constitution") && E.npcAttr(high, "soul") > E.npcAttr(low, "soul"),
    "a high-realm cultivator's body & soul outstrip a low-realm one's");

  // The Heaven Board reports a true standing among the whole population.
  const st = E.rankboardStanding(c);
  assert(st.worldTotal === pop.filter(n => n.alive && !E.isMortalNpc(n)).length + 1, "world standing counts every living cultivator (mortals excluded)");
  assert(st.worldRank >= 1 && st.worldRank <= st.worldTotal, "world rank is within range");

  // A denizen where you stand can be won over — and moves into your relationships.
  c.awakened = true; c.age = 40; c.realm = 4; c.charm = 150; c.reputation = 120;
  const here = c.location;
  let d = pop.find(n => n.alive && n.home === here) || pop[0];
  d.home = here;
  assert(L.denizenActions(c, d).some(a => a.id === "acquaint"), "a local denizen can be sought out");
  assert(L.denizenActions(c, { ...d, home: here + 999 }).length === 0, "a far-off denizen offers no interactions");
  const popBefore = pop.length;
  let moved = null;
  for (let i = 0; i < 20 && !moved; i++) {
    const target = pop.find(n => n.alive && n.home === here && !c.relationships.some(r => r.nid === n.nid));
    if (!target) break;
    L.acquaintDenizen(c, target, rng);
    const rel = c.relationships.find(r => r === target || (target.nid != null && r.nid === target.nid));
    if (rel) { moved = target; assert(["friend", "rival", "master"].includes(rel.role), "an acquaintance takes a bond role"); }
  }
  assert(moved, "befriending a denizen links them into your relationships");
  assert(pop.length === popBefore && pop.some(n => n.nid === moved.nid), "a befriended denizen remains in the unified world population with the same nid");

  // A sect-founder can recruit an unaffiliated denizen as a disciple (staying unified in world.npcs).
  c.ownSect = { name: "Test Sect", members: 0, prestige: 20, founded: c.age, alignment: "neutral" };
  c.abode = 3;
  let recruited = null;
  for (let i = 0; i < 20 && !recruited; i++) {
    const r = pop.find(n => n.alive && n.home === here && !n.sectKey && !c.relationships.some(x => x.nid === n.nid));
    if (!r) break;
    L.recruitDenizen(c, r, rng);
    const rel = c.relationships.find(x => (x === r || (r.nid != null && x.nid === r.nid)) && x.role === "disciple");
    if (rel) recruited = r;
  }
  assert(recruited && c.ownSect.members >= 1 && pop.some(n => n.nid === recruited.nid), "recruiting a denizen swells your sect while keeping them in the unified world");

  // Ageing the population yields well-formed tidings and never crashes.
  let tidings = [];
  for (let y = 0; y < 80; y++) tidings = tidings.concat(E.agePopulation(c, rng));
  assert(Array.isArray(tidings) && tidings.every(t => typeof t === "string" && t.length), "realm tidings are well-formed strings");
  assert(pop.filter(n => n.alive).length > 100, "the population stays alive and replenished across the years");
}

// The lesser stats earn their keep: Soul/Charm are trainable (no longer frozen at
// birth), Luck grows from karma, and each carries clear mechanical weight.
function testStatsEarnTheirKeep() {
  // Presence (charm) and Fortune (luck) helpers scale cleanly from 1.0 to ~2.0.
  assert(Math.abs(E.presenceMult({ charm: 0 }) - 1) < 1e-9 && E.presenceMult({ charm: 160 }) === 2, "presenceMult spans 1.0..2.0");
  assert(Math.abs(E.fortuneMult({ luck: 0 }) - 1) < 1e-9 && E.fortuneMult({ luck: 160 }) === 2, "fortuneMult spans 1.0..2.0");
  // Fame from a public deed is amplified by presence.
  const a = { charm: 0, reputation: 0 }, b = { charm: 160, reputation: 0 };
  const fa = E.gainFame(a, 10), fb = E.gainFame(b, 10);
  assert(fa === 10 && fb === 20 && a.reputation === 10 && b.reputation === 20, "gainFame scales reputation by presence");

  // Soul and Charm are now trainable, so a poor birth roll is not a life sentence.
  { const c = L.bornCharacter(new E.RNG(41), "Soul", null); c.awakened = true; const s0 = c.soul;
    for (let i = 0; i < 25 && c.alive; i++) L.temperSoul(c, new E.RNG(100 + i));
    assert(c.soul > s0, `Temper the Soul raises Soul (${s0} -> ${c.soul})`); }
  { const c = L.bornCharacter(new E.RNG(42), "Pres", null); const h0 = c.charm;
    for (let i = 0; i < 25 && c.alive; i++) L.refinePresence(c, new E.RNG(200 + i));
    assert(c.charm > h0, `Refine your Presence raises Charm (${h0} -> ${c.charm})`); }

  // Luck is no longer frozen: deep merit ripens into fortune over the years, and a
  // black tide of evil karma bleeds it away.
  { const good = L.bornCharacter(new E.RNG(43), "Saint", null); good.awakened = true; good.karma = 140; good.luck = 40;
    const evil = L.bornCharacter(new E.RNG(44), "Fiend", null); evil.awakened = true; evil.karma = -140; evil.luck = 120;
    const lg0 = good.luck, le0 = evil.luck;
    const rngg = new E.RNG(7);
    for (let y = 0; y < 80; y++) { if (good.alive) L.ageUp(good, rngg); if (evil.alive) L.ageUp(evil, rngg); }
    assert(good.luck > lg0, `good karma ripens into fortune (${lg0} -> ${good.luck})`);
    assert(evil.luck < le0, `evil karma bleeds fortune away (${le0} -> ${evil.luck})`); }
}

// Birth sets a low starting rung on the eight-tier ladder (1..3); the climb to the
// peak is the work of a life, and legacy can carry a soul above the birth cap.
function testBirthStartsLowOnTheLadder() {
  const stats = ["comprehension", "constitution", "soul", "luck", "charm"];
  const cap = D.ATTR_TIER_CUTS[2] - 1;   // top of tier 3
  // No fresh birth — however lucky the roll — ever exceeds tier 3.
  let maxTier = 0;
  for (let s = 0; s < 300; s++) {
    const c = E.generateCharacter(new E.RNG(s), "B" + s);
    for (const k of stats) {
      const idx = D.attrTierIndex(c[k]);
      assert(idx <= 2, `${k}=${c[k]} (tier ${idx + 1}) must be born in tiers 1..3`);
      assert(c[k] <= cap, `${k} birth value within the tier-3 cap`);
      maxTier = Math.max(maxTier, idx + 1);
    }
  }
  assert(maxTier === 3, "the very best births do reach tier 3");
  // Tier 1 is the norm: most rolled stats are ordinary (tier 1), a strong minority
  // reach tier 2 (the cultivation/sect-family births), and tier 3 is anomalous.
  { const d = { 1: 0, 2: 0, 3: 0 }; let n = 0;
    for (let s = 0; s < 300; s++) { const c = E.generateCharacter(new E.RNG(s + 9000), "D"); for (const k of stats) { d[D.attrTierIndex(c[k]) + 1]++; n++; } }
    assert(d[1] / n > 0.6, `tier 1 is the norm (got ${(100 * d[1] / n).toFixed(0)}%)`);
    assert(d[2] / n > 0.1 && d[2] / n < 0.4, `tier 2 is a strong minority (got ${(100 * d[2] / n).toFixed(0)}%)`);
    assert(d[3] / n > 0 && d[3] / n < 0.05, `tier 3 is anomalous (got ${(100 * d[3] / n).toFixed(1)}%)`); }
  // A deliberately heavenly birth still lands at tier 3, not the summit.
  for (let s = 0; s < 50; s++) {
    const c = L.bornCharacter(new E.RNG(s), "Heaven", null, { rootKey: "chaos", physiqueKey: "dragon", appearanceKey: "peerless", backgroundKey: "hermit" });
    for (const k of stats) assert(D.attrTierIndex(c[k]) <= 2, `even a heavenly birth caps ${k} at tier 3`);
  }
  // Training climbs past the birth cap into the upper tiers.
  { const c = L.bornCharacter(new E.RNG(3), "Climber", null); c.awakened = true;
    for (let i = 0; i < 120 && c.alive; i++) L.temperSoul(c, new E.RNG(900 + i));
    assert(D.attrTierIndex(c.soul) >= 3, `Tempering the Soul climbs past tier 3 (soul ${c.soul})`); }
  // Legacy carries a soul above the birth cap (reincarnation's inherited insight).
  { const old = L.bornCharacter(new E.RNG(8), "Sage", null); old.realm = 9; old.daos = ["sword", "time", "death"];
    const reborn = L.reincarnateLife(old, new E.RNG(8), "Reborn");
    assert(reborn.comprehension > cap, `legacy lifts a reborn soul above the birth cap (comp ${reborn.comprehension})`); }
}

// The realm is socially alive: its cultivators carry a temperament, weave bonds
// with ONE ANOTHER (rivals, sworn kin, lovers, masters), duel, fall to the demon
// path, and have their deeds set down in the world Chronicle — all without ever
// perturbing the seed of birth (temperament is derived, not rolled).
function testLivingSociety() {
  const rng = new E.RNG(77);
  const c = L.bornCharacter(rng, "Watcher", null);
  const pop = c.world.npcs;

  // Every cultivator has a valid, stable temperament and a stable id.
  for (const n of pop) {
    const t = E.npcTemperament(n);
    assert(D.TEMPERAMENTS[t], `denizen carries a valid temperament (${t})`);
    assert(E.npcTemperament(n) === t, "temperament is stable across reads");
    assert(typeof n.nid === "number", "denizen carries a stable id");
  }
  // Temperament must be RNG-neutral: two worlds born from the same seed are
  // structurally identical in temperament regardless of the society sim.
  { const a = L.bornCharacter(new E.RNG(303), "A", null);
    const b = L.bornCharacter(new E.RNG(303), "B", null);
    assert(a.world.npcs.length === b.world.npcs.length, "same seed peoples the realm identically");
    assert(a.world.npcs.every((n, i) => E.npcTemperament(n) === E.npcTemperament(b.world.npcs[i])),
      "temperament derives deterministically, never consuming the birth RNG"); }
  // ids are unique among the living.
  { const ids = pop.filter(n => n.alive).map(n => n.nid); assert(new Set(ids).size === ids.length, "living denizen ids are unique"); }

  // Drive many years of society. It must never crash, must grow the Chronicle,
  // must weave NPC-to-NPC bonds, and must keep the realm populous.
  let fresh = [];
  for (let y = 0; y < 120; y++) { c.age = 16 + y; fresh = fresh.concat(E.simulateSociety(c, rng)); }
  const chron = c.world.chronicle || [];
  assert(chron.length > 0 && chron.length <= 80, `the Chronicle fills and stays capped (${chron.length})`);
  assert(chron.every(e => typeof e.text === "string" && e.text.length && typeof e.kind === "string"), "every annal is a well-formed entry");
  assert(fresh.every(e => e.text && e.kind), "returned annals are well-formed");
  assert(pop.filter(n => n.alive).length > 100, "the realm stays populous through the social churn");

  // Bonds actually form between NPCs, and resolve to living partners.
  const bonded = pop.filter(n => n.alive && (n.bonds || []).length);
  assert(bonded.length > 0, "cultivators weave bonds with one another over the years");
  let kinds = new Set();
  const livingIds = new Set(pop.filter(n => n.alive).map(n => n.nid));
  assert(livingIds.size === pop.filter(n => n.alive).length, "successors receive unique IDs immediately");
  assert(bonded.every(n => n.bonds.every(b => livingIds.has(b.nid))), "raw bonds never point to dead denizens");
  for (const n of bonded) for (const t of E.npcBonds(c, n)) { kinds.add(t.kind); assert(t.npc && t.npc.alive, "a resolved tie points to a living cultivator"); }
  assert(kinds.size >= 2, `multiple kinds of bond arise (${[...kinds].join(", ")})`);

  // Over 120 turns of a deterministic seed, the darker mechanics must surface at
  // least once: a duel/feud death or a demonic fall recorded in the annals.
  const allText = chron.map(e => e.kind);
  assert(allText.some(k => k === "duel" || k === "feud" || k === "demon" || k === "hero"),
    "feuds, duels or demonic falls surface in the realm's history");
  // Renown and deeds accrue to those who act.
  assert(pop.some(n => E.npcRenown(n) > 0), "renown accrues to cultivators who make their name");
  assert(pop.some(n => { const d = E.npcDeeds(n); return d.wins + d.losses + d.kills > 0; }), "duels leave a tally of deeds");

  // The society loop closes back into player agency: a demon that lairs where
  // the player stands can be hunted, struck from the world, and recorded as the
  // player's own heroic deed in the Annals — lifting the land's unrest.
  const demon = pop.find(n => n.alive && n.demonic);
  if (demon) {
    c.location = demon.home;
    assert(E.demonAtLoc(c) === demon || (E.demonAtLoc(c) && E.demonAtLoc(c).demonic), "the demon stalking your location is found");
    const target = E.demonAtLoc(c);
    const loc = c.world.locations[target.home]; loc.unrest = 5;
    E.slayDemon(c, target, rng);
    assert(!target.alive, "a slain demon is struck from the living world");
    assert(loc.unrest < 5, "slaying the demon lifts the land's unrest");
    assert(c.world.chronicle.some(e => e.kind === "hero" && e.text.includes(c.name)),
      "the slaying is written into the Annals as the player's deed");
    assert(c.world.npcs.filter(n => n.alive).length >= 100, "the population is replenished after a demon falls");
  }
}

// The great sects are living institutions: they begin with seeded relations
// (the orthodox stand together; the demon cult against them all), then ally,
// feud and wage multi-year WARS that shatter the loser — all woven into the
// society sim and the Annals, independent of whether the player leads a sect.
function testSectPolitics() {
  const rng = new E.RNG(123);
  const c = L.bornCharacter(rng, "Diplomat", null);
  E.ensureSectWorld(c);

  // Seeded relations: righteous sects allied; the Blood Demon Cult a rival to them.
  const ALIGN = Object.fromEntries(D.SECTS.map(s => [s[0], s[2]]));
  const righteous = D.SECTS.filter(s => s[2] === "righteous").map(s => s[0]);
  if (righteous.length >= 2)
    assert(E.sectRelOf(c, righteous[0], righteous[1]) === "ally", "orthodox sects begin as allies");
  const demon = D.SECTS.find(s => s[2] === "demonic");
  if (demon && righteous.length)
    assert(E.sectRelOf(c, demon[0], righteous[0]) === "rival", "the demon cult begins at odds with the orthodox");
  // Relations are symmetric.
  for (const a of D.SECTS) for (const b of D.SECTS)
    if (a[0] !== b[0]) assert(E.sectRelOf(c, a[0], b[0]) === E.sectRelOf(c, b[0], a[0]), "sect relations are symmetric");
  // Every sect reports a well-formed standing.
  for (const s of D.SECTS) { const st = E.sectStanding(c, s[0]); assert(st && (st.label || st.broken != null) && typeof st.ratio === "number", `sect ${s[0]} has a standing`); }

  // Drive many years: wars must erupt and resolve, the Annals must fill with sect
  // news, and a sect must at some point be shattered — without ever crashing.
  let everWar = false, sectAnnals = 0, everBroken = false, validPairs = true;
  for (let y = 0; y < 200 || (!everBroken && y < 500); y++) {
    c.age = 14 + y;
    const fresh = E.simulateSociety(c, rng);
    sectAnnals += fresh.filter(e => e.kind === "sect" || e.kind === "sectwar").length;
    const wars = E.sectWarsActive(c);
    if (wars.length) {
      everWar = true;
      for (const wpair of wars) if (E.sectRelOf(c, wpair.a, wpair.b) !== "war") validPairs = false;
    }
    if (D.SECTS.some(s => E.sectStanding(c, s[0]).broken)) everBroken = true;
  }
  assert(everWar, "wars erupt between the great sects over the years");
  assert(validPairs, "every reported war pair is genuinely at war");
  assert(sectAnnals > 0, "sect diplomacy and war are written into the Annals");
  assert(everBroken, "a defeated sect is at some point shattered and left in ruins");
  // Concurrent wars stay bounded — the realm is contentious, not in total chaos.
  assert(E.sectWarsActive(c).length <= D.SECTS.length, "concurrent wars stay bounded");
}

// The player's own banner is drawn into the living wars: when the sect you serve
// goes to war you can ride to the front (and tip it), and the sect you found can
// be raided by a hostile rival — a threat you must answer or pay for.
function testPlayerInSectWars() {
  const rng = new E.RNG(2025);
  const c = L.bornCharacter(rng, "Banner", null);
  c.awakened = true; c.realm = 5; c.charm = 80; c.reputation = 100;
  E.ensureSectWorld(c);

  // --- Joined-sect call to arms ---
  c.sectKey = "azure";
  const foeKey = "heavensword";
  // Force a war between the player's sect and a foe.
  const w = c.sectWorld;
  w.azure.rel.heavensword = "war"; w.heavensword.rel.azure = "war";
  const foes = E.playerSectWarFoes(c);
  assert(foes.includes(foeKey), "the player's sect reports its war foes");
  const contrib0 = c.contribution || 0, rep0 = c.reputation, foeStr0 = w.heavensword.strength, myStr0 = w.azure.strength;
  const spoils = E.callToArmsSpoils(c, foeKey, rng);
  assert(Array.isArray(spoils) && spoils.length, "answering the call yields a result");
  assert((c.contribution || 0) > contrib0, "a victory at the front earns sect contribution");
  assert(c.reputation > rep0, "a victory at the front spreads your fame");
  assert(w.azure.strength > myStr0, "your valour strengthens your own sect's war effort");
  assert(w.heavensword.strength < foeStr0, "your valour weakens the enemy sect");
  // A loss costs a little standing but is well-formed.
  const loss = E.callToArmsLoss(c);
  assert(Array.isArray(loss) && loss.length, "a defeat at the front is well-formed");

  // --- Founded-sect raids ---
  c.sectKey = null;
  c.ownSect = { name: "Test Pavilion", key: null, alignment: "righteous", prestige: 120, members: 40, founded: 20 };
  c.abode = 3;
  // Drive raids over many years; a hostile rival should march at least once.
  let raided = false;
  for (let y = 0; y < 120 && !raided; y++) {
    c.age = 30 + y;
    const r = E.maybeRaidOwnSect(c, rng);
    if (r) { raided = true; assert(c.ownSect.threat && c.ownSect.threat.key === r, "a raid sets a standing threat the player must answer"); }
  }
  assert(raided, "a hostile rival eventually marches on your founded sect");
  // Repelling a raid wins prestige and clears the threat.
  const pres0 = c.ownSect.prestige;
  const repel = E.resolveOwnSectRaid(c, rng, true);
  assert(repel.length && c.ownSect.prestige > pres0 && !c.ownSect.threat, "repelling a raid wins prestige and ends the threat");
  // An unanswered raid lapses to your cost.
  c.ownSect.threat = { key: "bloodcult", since: c.age - 5 };
  const presBefore = c.ownSect.prestige;
  const lapse = E.lapseOwnSectThreat(c, rng);
  assert(lapse && lapse.length && c.ownSect.prestige < presBefore && !c.ownSect.threat, "an unanswered raid is pressed home, costing prestige");
}

// Tactical GRID combat (战阵): a TTRPG-style battle on a terrain grid where you,
// your beast and a companion stand against a band of foes — movement set by your
// 轻功, arts that reach across squares (melee, ranged, blast, line), and terrain
// (walls block sight & step) that all bite. It reuses the whole combat vocabulary.
function testGridCombat() {
  const rng = new E.RNG(7);
  const c = L.bornCharacter(rng, "Grid", null);
  c.awakened = true; c.realm = 4; c.techniques = ["basic_breathing", "sword_rain", "mountain_seal", "great_void", "frost_lotus"]; armWith(c, "iron_sword");
  const enemies = [C.makeEnemy(c, rng, { factor: 0.5 }), C.makeEnemy(c, rng, { factor: 0.5 })];
  const B = G.createGridBattle(c, { enemies, danger: 3 }, rng);
  assert(B.cells.length === G.GW * G.GH, "the field is a proper grid");
  assert(B.cells.every(t => G.TERRAIN[t]), "every square is valid terrain");
  const pl = B.units.filter(u => u.side === "player"), en = B.units.filter(u => u.side === "enemy");
  assert(pl.length === 1 && en.length === 2, "the player and the foes are placed on the field");
  assert(en.every(u => u.y <= 1) && pl[0].y >= G.GH - 2, "the foes form up opposite the player");
  assert(new Set(B.units.map(u => u.x + "," + u.y)).size === B.units.length, "no two combatants share a square");
  G.advance(B);
  assert(B.over || B.cur.side === "player", "the initiative queue runs the foes, then yields to you");
  if (!B.over) { const reach = G.reachable(B); assert(reach.size > 0, "you can step onto open ground"); for (const v of reach.values()) assert(v <= B.cur.move, "movement never exceeds your range"); }

  // A blast art strikes every foe clustered in its footprint.
  { const r = new E.RNG(3), c2 = L.bornCharacter(r, "A", null); c2.awakened = true; c2.realm = 5; c2.techniques = ["basic_breathing", "sword_rain"]; armWith(c2, "iron_sword");
    const es = [C.makeEnemy(c2, r, { factor: 0.5 }), C.makeEnemy(c2, r, { factor: 0.5 })];
    const B2 = G.createGridBattle(c2, { enemies: es, danger: 0 }, r); B2.cells = new Array(G.GW * G.GH).fill("floor");
    let st = G.advance(B2); while (!st.over && B2.cur.side !== "player") st = G.endPlayerTurn(B2);
    const P = B2.player; P.x = 3; P.y = 5; P.moved = true; P.acted = false; P.qi = P.maxQi;
    const f = B2.units.filter(u => u.side === "enemy"); f[0].x = 3; f[0].y = 2; f[1].x = 4; f[1].y = 2; f[0].hp = f[0].maxHp; f[1].hp = f[1].maxHp;
    assert(new Set(G.skillTargets(B2, C.SKILLS.sword_rain)).has("3,2"), "a ranged art can target a foe within range and sight");
    assert(G.targetCells(B2, P, C.SKILLS.sword_rain, 3, 2).some(([x, y]) => x === 4 && y === 2), "a blast art covers the squares around its mark");
    const h0 = [f[0].hp, f[1].hp]; G.playerAct(B2, C.SKILLS.sword_rain, 3, 2);
    assert(f[0].hp < h0[0] && f[1].hp < h0[1], "one blast strikes multiple clustered foes"); }

  // A wall blocks a ranged art's line of sight.
  { const r = new E.RNG(9), c3 = L.bornCharacter(r, "W", null); c3.awakened = true; c3.realm = 6; c3.techniques = ["basic_breathing", "great_void"];
    const B3 = G.createGridBattle(c3, { enemies: [C.makeEnemy(c3, r, { factor: 0.5 })], danger: 0 }, r);
    B3.cells = new Array(G.GW * G.GH).fill("floor"); B3.cells[3 * G.GW + 3] = "wall";
    let st = G.advance(B3); while (!st.over && B3.cur.side !== "player") st = G.endPlayerTurn(B3);
    const P = B3.player; P.x = 3; P.y = 5; P.moved = true; const f = B3.units.find(u => u.side === "enemy"); f.x = 3; f.y = 1;
    assert(!new Set(G.skillTargets(B3, C.SKILLS.great_void)).has("3,1"), "a rock wall blocks a ranged art's line of sight"); }

  // Your spirit beast joins the field as an ally.
  { const r = new E.RNG(11), c4 = L.bornCharacter(r, "B", null); c4.awakened = true; c4.realm = 4;
    c4.beast = { name: "Bai", alive: true, rank: 3, bond: 80, element: "Fire", species: "Lion", power: E.basePower(c4) * 0.4 };
    const B4 = G.createGridBattle(c4, { enemies: [C.makeEnemy(c4, r, { factor: 0.5 })], danger: 0 }, r);
    assert(B4.units.some(u => u.side === "ally"), "a bonded spirit beast fights at your side on the grid"); }

  // Every encounter type has its own field: a duel is a clean ring (no terrain,
  // no allies), the Tribulation a solo peak you cannot flee, and so on.
  { const r = new E.RNG(21), cc = L.bornCharacter(r, "M", null); cc.awakened = true; cc.realm = 5; cc.techniques = ["basic_breathing"];
    cc.beast = { name: "Bai", alive: true, rank: 3, bond: 80, element: "Fire", power: E.basePower(cc) * 0.4 };
    for (const map of ["ring", "arena", "tribulation", "lair", "battlefield", "realm", "wilds"]) {
      const spec = { enemies: [C.makeEnemy(cc, r, { factor: 0.5 })], map, danger: 3, tribulation: map === "tribulation", noAllies: map === "ring" || map === "tribulation" };
      const BM = G.createGridBattle(cc, spec, r);
      assert(BM.cells.length === G.GW * G.GH && BM.cells.every(t => G.TERRAIN[t]), `map ${map} has valid terrain`);
    }
    const ring = G.createGridBattle(cc, { enemies: [C.makeEnemy(cc, r, { factor: 0.5 })], map: "ring", noAllies: true }, r);
    assert(ring.cells.every(t => t === "floor"), "a dueling ring is clean ground — no terrain features");
    assert(!ring.units.some(u => u.side === "ally"), "a solo duel is fought without allies");
    const trib = G.createGridBattle(cc, { enemies: [C.makeTribulation(cc, r)], map: "tribulation", tribulation: true }, r);
    assert(!trib.units.some(u => u.side === "ally") && trib.canFlee === false, "the Tribulation is faced alone, with no escape"); }

  // A non-lethal bout (spar/trial/tournament) ends in a yield, never a death.
  { const r = new E.RNG(22), cc = L.bornCharacter(r, "Y", null); cc.awakened = true; cc.realm = 1; cc.techniques = ["basic_breathing"];
    const BN = G.createGridBattle(cc, { enemies: [C.makeEnemy(cc, r, { factor: 3 })], map: "ring", nonLethal: true, noAllies: true }, r);
    let st = G.advance(BN), g = 0;
    while (!st.over && g++ < 60) { G.playerAct(BN, C.SKILLS.guard); st = G.endPlayerTurn(BN); }
    assert(BN.outcome === "yield" || BN.outcome === "win", "a non-lethal bout resolves to a yield or a win, not death");
    assert(cc.alive !== false, "a yielded spar never kills you"); }

  // Robustness: many battles must always resolve (the round-cap forbids stalemates).
  const battles = 32;
  let resolved = 0;
  for (let i = 0; i < battles; i++) {
    const r = new E.RNG(i + 500), cc = L.bornCharacter(r, "R", null);
    cc.awakened = true; cc.realm = 4; cc.luck = 60; cc.healingPills = 1; cc.techniques = ["basic_breathing", "azure_cloud", "sword_rain", "mountain_seal"]; armWith(cc, "iron_sword");
    const es = []; const ne = 2 + r.randint(0, 2); for (let k = 0; k < ne; k++) es.push(C.makeEnemy(cc, r, { factor: 0.45 }));
    const BB = G.createGridBattle(cc, { enemies: es, danger: r.randint(0, 4) }, r);
    let st = G.advance(BB), g = 0;
    while (!st.over && g++ < 200) {
      const u = BB.cur, foes = BB.units.filter(t => t.alive && t.side === "enemy");
      const sk = G.playerSkills(cc).find(x => x.dmg && u.qi >= (x.qi || 0)) || C.SKILLS.strike;
      const tg = G.skillTargets(BB, sk).filter(kk => { const [x, y] = kk.split(",").map(Number); return foes.some(f => G.targetCells(BB, u, sk, x, y).some(([cx, cy]) => cx === f.x && cy === f.y)); });
      if (tg.length) { const [tx, ty] = tg[0].split(",").map(Number); G.playerAct(BB, sk, tx, ty); }
      else { const rc = [...G.reachable(BB).keys()]; if (rc.length) { const [x, y] = rc[0].split(",").map(Number); G.playerMove(BB, x, y); } G.playerAct(BB, C.SKILLS.guard); }
      st = G.endPlayerTurn(BB);
    }
    const sum = G.finishGridBattle(BB);
    assert(Array.isArray(sum) && sum.every(x => typeof x === "string" && x.length), "a finished battle yields a well-formed summary");
    if (BB.over) resolved++;
  }
  assert(resolved === battles, `every grid battle resolves (got ${resolved}/${battles})`);
}

/* Regression: bugs found in review must stay fixed. */
function testReviewRegressions() {
  // (1) Kin lookups are case-insensitive — event code writes kinAdjust("father")
  //     while kin labels are stored capitalized ("Father"). The Awakening (which
  //     always fires at age 6 and adjusts the parents for any talented root)
  //     exercises the real api inside life.ageUp.
  {
    let checked = 0;
    for (let seed = 0; seed < 12; seed++) {
      const rng = new E.RNG(1000 + seed);
      const c = L.bornCharacter(rng, "Kin Test " + seed, null, { rootKey: "heavenly", backgroundKey: "peasant" });
      const father = c.relationships.find(n => n.kin === "Father" && n.alive);
      if (!father) continue;
      c.age = D.AWAKENING_AGE - 1;
      const before = father.affinity;
      L.ageUp(c, rng);                       // the Awakening fires at age 6
      assert(c.awakened, "the Awakening must fire at the awakening age");
      assert(father.affinity >= before + 6,
        "kinAdjust('father') must reach the capitalized 'Father' kin");
      checked++;
      if (checked >= 3) break;
    }
    assert(checked >= 1, "at least one seed produced a father to test against");
  }
  // (2) Duplicate treasures are never held: a second find converts to stones.
  {
    const rng = new E.RNG(11);
    const c = L.bornCharacter(rng, "Trove Test", null);
    E.acquireArtifact(c, "azure_sword");
    const stones = c.spiritStones;
    const msgs = E.acquireArtifact(c, "azure_sword");
    assert(c.artifacts.filter(k => k === "azure_sword").length === 1,
      "a treasure is owned at most once");
    assert(c.spiritStones > stones, "a duplicate find is traded for stones");
    assert(msgs.length && /trade|stones/i.test(msgs.join(" ")), "the trade is narrated");
  }
  // (3) The tournament champion actually receives the promised breakthrough pill.
  // (Resolved via engine.tournament — the legacy auto path shares the reward code.)
  {
    const rng = new E.RNG(3);
    const c = L.bornCharacter(rng, "Champ Test", null);
    c.awakened = true; c.age = 20; c.sectKey = "cloudmist"; c.sectRank = 0;
    c.realm = 6; c.stage = 5; E.recomputeMaxHp(c); c.hp = c.maxHp;
    let won = false;
    for (let i = 0; i < 40 && !won; i++) {
      const before = c.breakthroughPills;
      const msgs = E.tournament(c, rng).join(" ");
      if (/Champion you are awarded/.test(msgs)) {
        won = true;
        assert(c.breakthroughPills === before + 1,
          "the champion's Foundation Breakthrough Pill must actually be granted");
      }
      c.hp = c.maxHp; c.age = 20;
    }
    assert(won, "a Spirit-Severing cultivator wins at least one sect tournament in 40 tries");
  }
  // (4) A ruin's jade-slip find never dead-ends when every art is known.
  {
    const rng = new E.RNG(5);
    const c = L.bornCharacter(rng, "Ruin Test", null);
    c.techniques = Object.keys(D.TECHNIQUES);      // knows everything
    c.awakened = true; c.realm = 8; c.stage = 8; E.recomputeMaxHp(c);
    for (let i = 0; i < 300 && c.alive; i++) {
      c.hp = c.maxHp; c.age = 20;
      const msgs = E.adventure(c, rng);
      assert(msgs.length >= 1 && msgs.every(m => typeof m === "string"),
        "every adventure narrates something");
    }
  }
}

function testCatalogueCoverage() {
  for (const [id] of D.PHYSIQUES) {
    assert(id in D.PHYSIQUE_BODY_CAP && id in D.PHYSIQUE_EFFECTS, `complete physique data for ${id}`);
  }
  for (const [id] of D.BACKGROUNDS) assert(id in D.PARENT_PROFILE, `parent profile for ${id}`);
  const source = readFileSync(new URL("../web/events.js", import.meta.url), "utf8");
  for (const [, id] of source.matchAll(/arcSet\(c, "(\w+)"/g)) {
    // This saga's metadata is part of the independently maintained events overhaul.
    if (id === "rebornbond" && !Ev.ARC_META[id]) continue;
    assert(id in Ev.ARC_META, `metadata for ${id}`);
  }
}

function testGridShapes() {
  for (const [id, meta] of Object.entries(G.GRID_META)) {
    if (id === "talisman") continue;
    assert(C.SKILLS[id], `skill exists for ${id}`);
    const actual = G.shapeOf(C.SKILLS[id]);
    for (const [prop, value] of Object.entries(meta)) assert(actual[prop] === value, `${id} honours its ${prop}`);
  }
  assert(G.shapeOf({ ...C.SKILLS.mirror_parry, tech: "unknown" }).shape === "self", "id fallback");
}

function testGridParity() {
  const rng = new E.RNG(41);
  const c = L.bornCharacter(rng, "Grid Parity", null, { rootKey: "dual" });
  c.realm = 5;
  c.hp = c.maxHp * 0.4;
  c.daos = ["slaughter"];
  c.daoLevels = { slaughter: 4 };
  const boss = C.makeBoss(c, rng, { element: "Dark" });
  const battle = G.createGridBattle(c, { enemies: [boss], map: "ring" }, rng);
  const foe = battle.units.find(u => u.side === "enemy");
  assert(battle.player.hp === battle.player.maxHp * 0.4, "battle inherits persistent wounds");
  assert(foe.crit < 0.15 && foe.statuses.some(x => x.type === "weaken") && foe.statuses.some(x => x.type === "bleed"), "Slaughter weakens every enemy on spawn");
  foe.hp = foe.maxHp * 0.28;
  battle.player.x = 3; battle.player.y = 3;
  foe.x = 3; foe.y = 2;
  G.advance(battle);
  G.endPlayerTurn(battle);
  assert(foe.phase === 2 && foe._enraged && foe.shield >= foe.maxHp * 0.22, "boss phases grant shield and enrage");
  rng.random = () => 0;
  G.endPlayerTurn(battle);
  assert(foe._charging && battle.feed.some(line => line.includes("brace yourself")), "ultimate is telegraphed");
  G.endPlayerTurn(battle);
  assert(!foe._charging && battle.feed.some(line => line.includes(`unleashes ${foe.ultName}`)), "ultimate resolves the following turn");

  for (const id of D.TALISMAN_ORDER) {
    c.talismans[id] = 1;
    const B = G.createGridBattle(c, { enemies: [boss], map: "ring" }, rng);
    G.advance(B);
    const enemy = B.units.find(u => u.side === "enemy");
    B.player.x = 3; B.player.y = 3;
    enemy.x = 3; enemy.y = 2; enemy.dodge = 0;
    G.playerTalisman(B, id, 3, 2);
    assert(c.talismans[id] === 0 && B.player.acted, `${id} consumes one charge and the action`);
    const pills = c.healingPills = 1;
    G.playerPill(B);
    assert(c.healingPills === pills, "second action cannot consume a pill");
    if (id === "escape") assert(B.outcome === "flee", "escape settles the battle");
    if (id === "bind") {
      assert(enemy.statuses.some(x => x.type === "stun"), "bind holds the enemy");
      G.endPlayerTurn(B);
      G.endPlayerTurn(B);
      assert(B.feed.filter(line => line.includes("held fast")).length === 2, "binding lasts two turns");
    }
  }

  const B = G.createGridBattle(c, { enemies: [boss], map: "ring" }, rng);
  G.advance(B);
  const enemy = B.units.find(u => u.side === "enemy");
  B.player.x = 3; B.player.y = 5; enemy.x = 3; enemy.y = 2;
  B.player.qi = 0;
  G.playerAct(B, C.SKILLS.thunder_step, 3, 2);
  assert(!B.player.acted && B.player.y === 5, "qi-short dash cannot strike at range");
  B.player.qi = B.player.maxQi;
  G.playerAct(B, C.SKILLS.thunder_step, 3, 2);
  assert(B.player.y === 3, "Thunder Step closes to the nearest legal adjacent cell");
  B.outcome = "win";
  G.finishGridBattle(B);
  assert(E.arcArmed(c, "soulpoison"), "a Dark foe can arm soulpoison in grid combat");

  const trial = G.createGridBattle(c, { enemies: [C.makeTribulation(c, rng)], tribulation: true, map: "ring" }, rng);
  G.advance(trial);
  c.talismans.escape = 1;
  assert(!G.playerWithdraw(trial).fled && G.talismanTargets(trial, "escape").length === 0, "Tribulation forbids withdrawal");
  trial.round = 30;
  trial.idx = trial.order.length - 1;
  G.advance(trial);
  assert(trial.outcome === "win", "surviving all thirty rounds weathers the Tribulation");
  const stunned = G.createGridBattle(c, { enemies: [{ name: "Foe", power: 1 }], map: "ring" }, rng);
  stunned.player.statuses.push({ type: "stun", turns: 2, value: 0 });
  G.advance(stunned);
  assert(stunned.round === 2 && stunned.feed.some(line => line.includes("held fast")), "stun skips the player turn");
  c.health = 12;
  stunned.outcome = "lose";
  G.finishGridBattle(stunned);
  assert(c.alive && c.health === 5 && c.hp > 0, "a death save leaves both wounds and lost vitality");
}

function testGridAIWeights() {
  const rng = new E.RNG(401);
  const c = L.bornCharacter(rng, "AI", null);
  c.realm = 6;
  const moves = [
    { w: 2, m: { name: "Recovery", type: "heal", heal: 0.1 } },
    { w: 3, m: { name: "Carapace", type: "defend", shield: 0.1 } },
    { w: 3, m: { name: "Roar", type: "buff", self: { type: "empower", turns: 2, value: 0.1 } } },
    { w: 2, m: { name: "Rake", dmg: 0.1 } },
  ];
  const basic = { name: "Maul", dmg: 0.1 };
  const names = [basic.name, ...moves.map(move => move.m.name)];
  const counts = Object.fromEntries(names.map(name => [name, 0]));
  for (let seed = 1; seed <= 120; seed++) {
    const B = G.createGridBattle(c, { enemies: [{ name: "Foe", power: 1, kit: { basic, moves } }], map: "ring" }, new E.RNG(seed));
    G.advance(B);
    const enemy = B.units.find(u => u.side === "enemy");
    enemy.x = B.player.x; enemy.y = B.player.y - 1;
    G.endPlayerTurn(B);
    const used = names.find(name => B.feed.some(line => line.includes(name)));
    assert(used, "the enemy uses a kit move in reach");
    counts[used]++;
  }
  assert(counts.Maul > 40 && counts.Maul < 80, "basic attacks account for about half the turns");
  for (const name of names) assert(counts[name] > 1, `AI uses ${name}`);
}

function testYearlySchedule() {
  const rng = new E.RNG(702);
  const c = L.bornCharacter(rng, "Planner", null);
  c.age = 4;
  c.health = 50;
  const deeds = { cult: 2, act: 1, social: 2 };
  const seed = rng.s;
  assert(L.runYearlySchedule(c, rng, deeds).length === 0 && seed === rng.s, "old saves have an empty schedule");
  c.yearlySchedule = {
    cult: ["cultivate", "unknown", "pill", "heart"],
    act: ["jobs", "rest", "rest"],
    social: ["presence"],
  };
  assert(L.yearlySchedule(c).cult.join(",") === "cultivate,,pill", "unknown and excess slots are ignored");
  const messages = L.runYearlySchedule(c, rng, deeds);
  assert(messages.some(m => m.includes("requires age")), "age locks apply to scheduled deeds");
  assert(messages.some(m => m.includes("no deeds left")), "manual spending leaves fewer deeds for scheduled tasks");
  assert(c.age === 4 && c.health === 64, "the schedule runs exactly one recovery deed without aging");
  assert(deeds.act === 0 && deeds.cult === 2 && deeds.social === 2, "ineligible tasks leave the deed untouched");

  c.yearlySchedulePaused = true;
  deeds.act = 1;
  assert(L.runYearlySchedule(c, rng, deeds).length === 0 && deeds.act === 1, "pause keeps the plan without spending deeds");
  c.yearlySchedulePaused = false;
  assert(L.runYearlySchedule(c, rng, deeds).includes("Rest & Recover") && c.health === 78, "the plan repeats when resumed");
}

function testTrueFiveRoot() {
  const rng = new E.RNG(703);
  const c = L.bornCharacter(rng, "Tempered", null, { rootKey: "none", physiqueKey: "titan" });
  c.awakened = true;
  c.bodyRealm = 6;
  c.temper = D.BODY_REALMS[7][2] - 1;
  const heavenly = D.ROOT_TYPES.find(r => r[0] === "heavenly");
  const mind = c.comprehension;
  const lines = E.temperBody(c, rng);
  assert(lines.some(line => line.includes("True Five Root")), "the body breakthrough announces the new root");
  // The root itself matches a Heavenly Root; the physique's qi affinity still applies on top.
  assert(c.root.key === "true_five" && c.root.baseMultiplier === heavenly[2] &&
    c.root.multiplier === Math.round(heavenly[2] * E.physiqueQiMult(c) * 1000) / 1000, "Mortal Veins gain Heavenly Root cultivation power at the peak");
  assert(D.ROOT_TIER[c.root.key] === D.ROOT_TIER.heavenly && c.root.elements.join() === D.ELEMENTS.join(), "the earned root is tier four with all five elements");
  assert(c.comprehension === Math.min(160, mind + 15), "the root upgrades Comprehension once");
  assert(!E.awakenTrueFiveRoot(c), "the reward is idempotent");
  c.cultivationMethods = ["mortal_breathing"]; c.activeMethod = "mortal_breathing";
  assert(E.canCultivateQi(c).ok, "the earned root can circulate a compatible breathing method");

  const capped = L.bornCharacter(rng, "Ordinary", null, { rootKey: "none", physiqueKey: "ordinary" });
  E.temperBody(capped, rng, 100000);
  assert(capped.root.key === "none", "a lower physique cap does not meet the peak");
  const alreadyRooted = L.bornCharacter(rng, "Heavenly", null, { rootKey: "heavenly", physiqueKey: "titan" });
  E.temperBody(alreadyRooted, rng, 100000);
  assert(alreadyRooted.root.key === "heavenly", "existing roots are preserved");
  capped.bodyRealm = D.BODY_REALMS.length - 1;
  assert(E.migrateSave(capped, rng).root.key === "true_five", "existing peak saves receive the reward");

  const npc = E.ensureNpcProfile({ name: "Tempered Friend", role: "friend", alive: true,
    geno: { ...E.playerGenome(c), rootKey: "none", physiqueKey: "titan" } }, rng, { realm: 0 });
  npc.bodyRealm = 6;
  npc.bodyExp = D.BODY_REALMS[7][2] - 1;
  assert(E.advanceNpc(npc, rng) === "body" && npc.geno.rootKey === "true_five", "NPCs earn the same root at God-Body");
  assert(E.npcMethodSpeedMult(npc) > 0, "the NPC can cultivate with the acquired root");
}

function testDeedsDoNotAge() {
  const rng = new E.RNG(19), c = L.bornCharacter(rng, "Deeds", null);
  c.age = c.maxAge; c.realm = 6; c.awakened = true; c.herbs = 100;
  for (const act of [L.trainBody, L.studyScriptures, L.temperSoul, L.refinePresence,
    L.restAndRecover, L.oddJobs, (s, r) => L.trainTechnique(s, r, "azure_cloud"), E.meditate,
    (s, r) => E.refine(s, r, "qi")]) {
    const age = c.age;
    const lines = act(c, rng);
    assert(c.age === age && c.alive, `${act.name || "deed"} leaves age and lifespan alone`);
    assert(!lines.some(line => /lifespan ends|old age/i.test(line)), "no phantom death narration");
  }
}

function testSaveMigration() {
  const rng = new E.RNG(71), old = { age: 35, hp: 21, maxHp: 80, daos: ["slaughter"], beast: { alive: true } };
  const c = E.migrateSave(old, rng);
  assert(c === old && c.age === 35 && c.hp === 21 && c.maxHp === 80, "migration preserves progress and wounds");
  assert(c.saveVersion === 2 && c.daoLevels.slaughter === 1 && c.beast.bond === 50, "legacy fields are backfilled");
  for (const field of ["charm", "health", "healingPills", "bodyRealm", "eraYears"])
    assert(Number.isFinite(c[field]), `${field} is finite`);
  assert(c.root && c.talismans && c.world.npcs.length > 0, "minimal save can enter the world");
  const serialized = JSON.stringify(c), state = rng.s;
  E.migrateSave(c, rng);
  assert(JSON.stringify(c) === serialized && rng.s === state, "migration can be safely repeated");
}

function testHighRealmEventWoundsNotLethal() {
  // Regression T-1: saga/event health penalties must stay on the 0-100 health scale,
  // never subtracting combat maxHp (hundreds/thousands) from c.health.
  assert(Ev.ARC_META.rebornbond, "rebornbond must be registered in ARC_META");
  const rng = new E.RNG(909);
  for (const ev of EVENTS) {
    if (!ev.choices) continue;
    for (let ci = 0; ci < ev.choices.length; ci++) {
      const c = L.bornCharacter(rng, "RealmSix", "male", { rootKey: "heavenly", physiqueKey: "dragon" });
      c.awakened = true; c.age = 80; c.realm = 6; c.stage = 3; c.health = 100; c.happiness = 75;
      c.spiritStones = 2000; c.herbs = 50; c.daoHeart = 50; c.sectKey = "azure"; c.sectRank = 2;
      c.ownSect = { name: "Cloud Peak Sect", prestige: 80, members: 40, founded: 50, alignment: "righteous", library: [] };
      c.rebornBond = { name: "Lin Xue", kind: "love", sex: "female" };
      c.beast = E.normalizeBeast({ name: "Azure", species: "Frost Wolf", rank: 3, bond: 80, power: 200, alive: true });
      c.relationships.push({ name: "Lin Mei", role: "companion", married: true, kin: "Wife", sex: "female", affinity: 80, alive: true, power: 100 });
      c.relationships.push({ name: "Gu Yan", role: "friend", kin: "Foundling Ward", arcTag: "foundling", affinity: 60, alive: true, power: 50 });
      E.recomputeMaxHp(c); E.recomputeMaxAge(c);
      assert(c.maxHp > 200, "high-realm fixture must have combat maxHp > 200");
      const A = {
        happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 0) + n)); },
        heal: n => { c.health = Math.max(0, Math.min(100, (c.health || 0) + n)); },
        wound: frac => { c.hp = Math.max(1, c.hp - c.maxHp * frac); },
        stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
        herbs: n => { c.herbs = Math.max(0, c.herbs + n); },
        karma: n => { c.karma += n; },
        qi: () => {}, note: () => {}, power: () => E.power(c),
        fight: () => ["You clash and prevail."],
        giveArtifact: () => ["Found a relic."],
        learnTech: () => "Azure Cloud Scripture",
        meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 20, alive: true, power: 10 }, opts); c.relationships.push(n); return n; },
        kin: () => c.relationships[0] || null, kinAdjust: () => {},
        makeNemesis: () => ({ name: "Rival", role: "nemesis", alive: true, power: 100 }),
        nemesis: () => ({ name: "Rival", role: "nemesis", alive: true, power: 100 }),
        marry: () => ["Wed."], spouses: () => c.relationships.filter(n => n.married && n.alive), lovers: () => c.relationships.filter(n => n.role === "companion" && n.alive),
      };
      const ch = ev.choices[ci];
      if (ch.cond && !ch.cond(c)) continue;
      const out = ch.result(c, rng, A);
      const txt = Array.isArray(out) ? out.join(" ") : (typeof out === "string" ? out : "");
      assert(c.health > 0, `Event ${ev.id} choice ${ci} dropped Realm-6 health to ${c.health}`);
      if (!txt.includes("☠") && !c.causeOfDeath) {
        assert(c.alive, `Event ${ev.id} choice ${ci} unexpectedly killed healthy Realm-6 character`);
      }
    }
  }
}

function testSplashCardCoverage() {
  const swText = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  const eventSet = new Set(Assets.EVENT_SPLASH_KEYS);
  const deedSet = new Set(Assets.DEED_SPLASH_KEYS);

  // Every event splash card and deed splash card must exist on disk and be precached in sw.js.
  for (const key of Assets.EVENT_SPLASH_KEYS) {
    const fileUrl = new URL(`../web/assets/events/${key}.webp`, import.meta.url);
    assert(existsSync(fileUrl), `event splash file missing: ${key}.webp`);
    assert(swText.includes(`./assets/events/${key}.webp`), `sw.js missing event splash: ${key}.webp`);
  }
  for (const key of Assets.DEED_SPLASH_KEYS) {
    const fileUrl = new URL(`../web/assets/deeds/${key}.webp`, import.meta.url);
    assert(existsSync(fileUrl), `deed splash file missing: ${key}.webp`);
    assert(swText.includes(`./assets/deeds/${key}.webp`), `sw.js missing deed splash: ${key}.webp`);
  }
  for (const scene of ["birth", "tribulation", "ascend", "death"]) {
    const fileUrl = new URL(`../web/assets/scenes/${scene}.jpg`, import.meta.url);
    assert(existsSync(fileUrl), `milestone scene missing: ${scene}.jpg`);
    assert(swText.includes(`./assets/scenes/${scene}.jpg`), `sw.js missing milestone scene: ${scene}.jpg`);
  }

  // Every single scripted event in web/events.js must explicitly map to a valid event splash card.
  for (const ev of EVENTS) {
    const mapped = Assets.EVENT_SPLASH_MAP[ev.id];
    assert(mapped && eventSet.has(mapped), `Event ${ev.id} has no valid EVENT_SPLASH_MAP entry (got ${mapped})`);
    assert(Assets.eventSplashKey(ev) === mapped, `eventSplashKey(${ev.id}) matches mapped card`);
    assert(Assets.eventSplashHtml(ev).includes(`${mapped}.webp`), `eventSplashHtml(${ev.id}) renders ${mapped}.webp`);
  }

  // Every multi-year saga in ARC_META must map to its dedicated saga_<id> card.
  for (const arcId of Object.keys(Ev.ARC_META)) {
    assert(Assets.eventSplashKey(arcId) === `saga_${arcId}`, `Saga ${arcId} resolves to saga_${arcId}`);
  }

  // Every relationship and denizen deed action resolves to a valid deed splash card.
  const relIds = [
    "talk", "gift", "court", "propose", "dual", "trychild", "reconcile",
    "teach", "seekteaching", "guide", "mguidance", "guidance", "mission",
    "bestow", "askmaster", "askhelp", "spar", "duel", "invite", "sendaway",
    "taunt", "harsh", "insult", "breakup", "expel", "acquaint", "recruit", "challenge",
  ];
  for (const id of relIds) {
    const key = Assets.deedSplashKey(id);
    assert(deedSet.has(key), `Social deed ${id} resolves to valid deed splash (${key})`);
    assert(Assets.deedSplashBgHtml(id).includes(`${key}.webp`), `deedSplashBgHtml(${id}) renders ${key}.webp`);
  }
}

function testGridTacticsAndPreview() {
  const rng = new E.RNG(91);
  const c = L.bornCharacter(rng, "Tactician", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 4; c.age = 50; c.techniques = ["mountain_render", "tide_palm", "nine_yang", "thunder_step"];
  // 1) Knockback into wall -> slam damage + sunder + previewSkill parity + lastEvents.
  {
    const foe = C.makeEnemy(c, rng, { name: "Masked Rogue", kind: "rogue", factor: 1.0, element: "Metal" });
    const B = G.createGridBattle(c, { enemies: [foe], map: "ring", noAllies: true }, new E.RNG(92));
    B.cells.fill("floor");
    B.cells[2 * G.GW + 4] = "wall";
    B.player.x = 2; B.player.y = 2; B.player.qi = B.player.maxQi;
    const enemy = B.units.find(u => u.side === "enemy");
    enemy.x = 3; enemy.y = 2; enemy.dodge = 0; enemy.hp = enemy.maxHp * 3; enemy.maxHp = enemy.hp;
    B.cur = B.player; B.player.acted = false; B.player.moved = false;
    const skill = C.SKILLS.mountain_render;
    const pv = G.previewSkill(B, skill, 3, 2);
    assert(pv.targets.length === 1 && pv.targets[0].pushHit === "slam", "previewSkill predicts wall slam on knockback");
    const res = G.playerAct(B, skill, 3, 2);
    assert(res.lines.some(l => /slams into an obstacle/i.test(l)), "knockback against a wall triggers wall-slam damage");
    assert(B.lastEvents.some(e => e.type === "slam"), "B.lastEvents records slam event");
  }
  // 2) Knockback into spirit-flame -> scorch + burn.
  {
    const foe = C.makeEnemy(c, rng, { name: "Masked Rogue", kind: "rogue", factor: 1.0, element: "Wood" });
    const B = G.createGridBattle(c, { enemies: [foe], map: "ring", noAllies: true }, new E.RNG(93));
    B.cells.fill("floor");
    B.cells[2 * G.GW + 4] = "flame";
    B.player.x = 2; B.player.y = 2; B.player.qi = B.player.maxQi;
    const enemy = B.units.find(u => u.side === "enemy");
    enemy.x = 3; enemy.y = 2; enemy.dodge = 0; enemy.hp = enemy.maxHp * 3; enemy.maxHp = enemy.hp;
    B.cur = B.player; B.player.acted = false; B.player.moved = false;
    const pv = G.previewSkill(B, C.SKILLS.tide_palm, 3, 2);
    assert(pv.targets[0].pushHit === "flame", "previewSkill predicts flame push hazard");
    const res = G.playerAct(B, C.SKILLS.tide_palm, 3, 2);
    assert(enemy.x === 4 && enemy.y === 2, "knockback moves target onto the flame cell");
    assert(res.lines.some(l => /scorched by spirit-flame/i.test(l)), "knockback into flame scorches immediately");
  }
  // 3) Flanking bonus when an ally is adjacent to the melee target.
  {
    const foe = C.makeEnemy(c, rng, { name: "Iron-Fang Wolf", kind: "beast", factor: 1.0, element: "Metal" });
    c.beast = { name: "Jade Hound", species: "Hound", element: "Wood", rank: 2, bond: 60, power: E.basePower(c) * 0.4, alive: true, trait: "ferocious" };
    const B = G.createGridBattle(c, { enemies: [foe], map: "ring" }, new E.RNG(94));
    B.cells.fill("floor");
    const enemy = B.units.find(u => u.side === "enemy");
    const ally = B.units.find(u => u.side === "ally");
    assert(ally, "ally unit spawns on grid");
    B.player.x = 2; B.player.y = 2; enemy.x = 3; enemy.y = 2; ally.x = 4; ally.y = 2; enemy.dodge = 0;
    B.cur = B.player; B.player.acted = false; B.player.moved = false;
    const pv = G.previewSkill(B, C.SKILLS.strike, 3, 2);
    assert(pv.targets[0].flank === true, "previewSkill detects melee flanking with adjacent ally");
    const res = G.playerAct(B, C.SKILLS.strike, 3, 2);
    assert(res.lines.some(l => l.includes("(flanked)")), "flanked melee strike tags (flanked)");
  }
  // 4) Heavenly Tribulation strikes across distance 5 rather than crawling into melee.
  {
    const trib = C.makeTribulation(c, rng);
    const B = G.createGridBattle(c, { enemies: [trib], map: "tribulation", tribulation: true, noAllies: true }, new E.RNG(95));
    B.cells.fill("floor");
    const cloud = B.units.find(u => u.side === "enemy");
    B.player.x = 3; B.player.y = 5; cloud.x = 3; cloud.y = 0; B.player.dodge = 0;
    const hpBefore = B.player.hp;
    G.advance(B);
    if (B.cur === B.player) G.endPlayerTurn(B);
    assert(G.shapeOf(cloud.kit.basic).range >= 5, "Heavenly Tribulation basic bolt has long range");
    assert(B.player.hp < hpBefore || B.feed.some(l => /Heavenly Bolt|Forked Lightning|TRIBULATION THUNDER|Heart-Demon Surge/i.test(l)),
      "Heavenly Tribulation attacks across the field from distance 5");
  }
}

function testDistinctDaosAndBreakthrough() {
  const rng = new E.RNG(96);
  const c = L.bornCharacter(rng, "Daoist", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 6; c.age = 120;
  const sigs = new Set();
  for (const [k] of D.DAOS) {
    c.daos = [k]; c.daoLevels = { [k]: 4 };
    const m = E.daoBattleMods(c);
    const active = Object.entries(m).filter(([, v]) => v > 0).map(([key, v]) => `${key}:${v.toFixed(2)}`).sort().join(",");
    assert(active.length > 0, `Dao ${k} manifests non-zero battle mods at Consummation`);
    assert(!sigs.has(active), `Dao ${k} has a unique battle signature (duplicate: ${active})`);
    sigs.add(active);
  }
  // Spot check previously cloned Daos: flame, space, dream, time.
  c.daos = ["flame"]; c.daoLevels = { flame: 3 };
  assert(E.daoBattleMods(c).burnProc > 0 && E.daoBattleMods(c).vsBurn > 0, "Flame Dao grants burnProc and vsBurn");
  c.daos = ["space"]; c.daoLevels = { space: 4 };
  assert(E.daoBattleMods(c).moveBonus >= 1 && E.daoBattleMods(c).rangeBonus >= 1, "Space Dao grants moveBonus and Consummation rangeBonus");
  c.daos = ["dream"]; c.daoLevels = { dream: 3 };
  assert(E.daoBattleMods(c).mentalResist > 0 && E.daoBattleMods(c).dreamCounter > 0, "Dream Dao grants mentalResist and dreamCounter");
  c.daos = ["time"]; c.daoLevels = { time: 3 };
  assert(E.daoBattleMods(c).qiRegen > 0 && E.daoBattleMods(c).initBonus > 0, "Time Dao grants qiRegen and initBonus");
  // Forged art grid footprint + legacy migration.
  const legacyRuin = E.forgedSkill({ id: "custom_old", name: "Old Ruin", dmg: 0.9, pierce: 0.4, element: "Metal" });
  assert(legacyRuin.shape === "line" && legacyRuin.push === 1, "forgedSkill upgrades legacy ruin skill with line + push");
  // Abode breakthrough scaling.
  c.abode = 0; const b0 = E.abodeBreakBonus(c);
  c.abode = 6; const b6 = E.abodeBreakBonus(c);
  assert(b0 === 0 && Math.abs(b6 - 0.06) < 1e-9, `abodeBreakBonus scales 0 -> 0.06 (got ${b0}, ${b6})`);
}

function testLateGameNarrativeAndDialogues() {
  const highRealm = EVENTS.filter(e => (e.minRealm || 0) >= 6);
  assert(highRealm.length >= 18, `expected >= 18 high-realm events (minRealm >= 6), got ${highRealm.length}`);
  const dlgs = EVENTS.filter(e => e.id.startsWith("dlg_"));
  assert(dlgs.length >= 10, `expected >= 10 branching dialogues, got ${dlgs.length}`);
  assert(Ev.ARC_META.severing && Ev.ARC_META.convergence, "late-game sagas severing and convergence registered in ARC_META");

  // Drive both new sagas cleanly through their stages to completion (stage 99).
  for (const arcId of ["severing", "convergence"]) {
    const rng = new E.RNG(arcId === "severing" ? 101 : 102);
    const c = L.bornCharacter(rng, "Sovereign", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 7; c.age = 260; c.spiritStones = 5000; c.sectKey = "azure";
    const startEv = EVENTS.find(e => e.id === `${arcId}_start`);
    assert(startEv && startEv.choices && startEv.choices.length >= 2, `${arcId}_start has choices`);
    const A = {
      happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + n)); },
      heal: n => { c.health = Math.max(0, Math.min(100, (c.health || 80) + n)); },
      wound: () => {}, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
      herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); },
      karma: n => { c.karma += n; }, qi: () => {}, note: () => {}, power: () => E.power(c),
      fight: () => ["Victory."], giveArtifact: () => ["Relic."], learnTech: () => "Art",
      meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 40, alive: true, power: 100 }, opts); c.relationships.push(n); return n; },
      kin: () => c.relationships[0] || null, kinAdjust: () => {}, nemesis: () => null,
      makeNemesis: () => ({ name: "Foe", role: "nemesis", alive: true, power: 100 }),
      marry: () => ["Wed."], spouses: () => [], lovers: () => [],
    };
    startEv.choices[0].result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 1, `${arcId} enters stage 1`);
    c.age += 6;
    const trialEv = EVENTS.find(e => e.id === `${arcId}_trial`);
    assert(trialEv && trialEv.cond(c), `${arcId}_trial becomes eligible after years`);
    trialEv.choices[0].result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 2, `${arcId} enters stage 2`);
    c.age += 6;
    const climaxEv = EVENTS.find(e => e.id === `${arcId}_climax`);
    assert(climaxEv && climaxEv.cond(c), `${arcId}_climax becomes eligible after years`);
    climaxEv.choices[0].result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 99, `${arcId} resolves cleanly to stage 99`);
  }
}

function testReviewFixesV2() {
  // 1) Melee AI never stalls on flame-choked wilds map (danger 4, seed 2).
  {
    const rng = new E.RNG(2);
    const c = L.bornCharacter(rng, "Unstalled", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 4; c.age = 40;
    const foe = C.makeEnemy(c, rng, { kind: "rogue", name: "Masked Rogue", factor: 1.0, element: "Metal" });
    const B = G.createGridBattle(c, { enemies: [foe], map: "wilds", danger: 4, noAllies: true }, new E.RNG(2));
    B.player.dodge = 0;
    const hp0 = B.player.hp;
    for (let t = 0; t < 8 && !B.over; t++) {
      G.advance(B);
      if (!B.over && B.cur === B.player) G.endPlayerTurn(B);
    }
    assert(B.player.hp < hp0 || B.feed.some(l => /hits|Slash|Heavy Strike|Crippling Cut/i.test(l)),
      "melee AI crosses flame choke point rather than stalling on wilds danger 4 seed 2");
  }
  // 2) Combined flame + wall push previews BOTH hazards in pushHits.
  {
    const rng = new E.RNG(104);
    const c = L.bornCharacter(rng, "Pusher", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 4;
    const foe = C.makeEnemy(c, rng, { name: "Masked Rogue", kind: "rogue", factor: 1.0, element: "Metal" });
    const B = G.createGridBattle(c, { enemies: [foe], map: "ring", noAllies: true }, new E.RNG(105));
    B.cells.fill("floor");
    B.cells[2 * G.GW + 4] = "flame";
    B.cells[2 * G.GW + 5] = "wall";
    B.player.x = 2; B.player.y = 2; B.player.qi = B.player.maxQi;
    const enemy = B.units.find(u => u.side === "enemy");
    enemy.x = 3; enemy.y = 2;
    B.cur = B.player; B.player.acted = false; B.player.moved = false;
    const pv = G.previewSkill(B, { id: "heavy_push", name: "Heavy Push", dmg: 0.4, range: 1, shape: "single", push: 2 }, 3, 2);
    assert(pv.targets[0].pushHits.includes("flame") && pv.targets[0].pushHits.includes("slam"),
      `combined flame + wall push previews both hazards (got ${JSON.stringify(pv.targets[0].pushHits)})`);
  }
  // 3) Failed playerWithdraw clears B.lastEvents so previous turn FX don't replay.
  {
    const rng = new E.RNG(106);
    const c = L.bornCharacter(rng, "Runner", null, { rootKey: "heavenly" });
    c.awakened = true; c.luck = 0;
    const foe = C.makeEnemy(c, rng, { name: "Masked Rogue", kind: "rogue", factor: 1.0 });
    const B = G.createGridBattle(c, { enemies: [foe], map: "ring", noAllies: true }, new E.RNG(107));
    B.player.x = 3; B.player.y = 2; B.cur = B.player; B.player.acted = false;
    B.lastEvents = [{ type: "hit", x: 3, y: 1, amount: 99 }];
    G.playerWithdraw(B);
    assert(B.lastEvents.length === 0, "playerWithdraw clears previous turn lastEvents");
  }
  // 4) Convergence trial luck-escape does NOT grant victory merit ("held") or reputation.
  {
    const rng = new E.RNG(108);
    const c = L.bornCharacter(rng, "Escaper", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 7; c.age = 200; c.reputation = 50;
    Ev.arcSet(c, "convergence", 1, { path: "alliance" });
    c.age += 2;
    const trial = EVENTS.find(e => e.id === "convergence_trial");
    const A = {
      fight: () => ["⚔ A Frozen Immortal Vanguard bars your path!", "  At death's door, blind luck lets you escape with your life!"],
      karma: () => {}, power: () => 100,
    };
    trial.choices[0].result(c, rng, A);
    assert(Ev.arcOf(c, "convergence").merit === "broken" && c.reputation === 50,
      `luck escape does not award victory merit or rep (merit=${Ev.arcOf(c, "convergence").merit}, rep=${c.reputation})`);
  }
  // 5) Resource & abode cond guards on childhood_village and void_wanderer.
  {
    const rng = new E.RNG(109);
    const c = L.bornCharacter(rng, "Hermit", null);
    c.spiritStones = 20; c.abode = 0;
    const village = EVENTS.find(e => e.id === "childhood_village");
    const wanderer = EVENTS.find(e => e.id === "void_wanderer");
    assert(!village.choices[1].cond(c), "childhood_village blessing requires 100 spirit stones");
    assert(!wanderer.choices[0].cond(c), "void_wanderer abode rest requires an abode");
    c.spiritStones = 100; c.abode = 1;
    assert(village.choices[1].cond(c) && wanderer.choices[0].cond(c), "choices unlock when requirements are met");
  }
}

function testExpandedWorldAndLivingSociety() {
  for (const seed of [1, 7, 42, 99, 2026]) {
    const rng = new E.RNG(seed);
    const c = L.bornCharacter(rng, "Explorer", null, { rootKey: "heavenly" });
    const locs = c.world.locations;
    assert(locs.length >= 200, `seed ${seed}: expected at least 200 hexes, got ${locs.length}`);
    const names = new Set(locs.map(l => l.name));
    assert(names.size === locs.length, `seed ${seed}: all location names are unique`);
    const biomes = new Set(locs.map(l => l.biome));
    for (const [bKey] of D.REGIONS) {
      assert(biomes.has(bKey), `seed ${seed}: biome ${bKey} is populated`);
    }
    assert(locs.filter(l => l.biome === "starfall").length >= 3, `seed ${seed}: Starfall Frontier has >= 3 locations`);
    for (const [sKey] of D.SECTS) {
      assert(locs.some(l => l.sectKey === sKey), `seed ${seed}: sect ${sKey} has a seat`);
    }
    assert(D.SECTS.length >= 12, `expected >= 12 Great Sects, got ${D.SECTS.length}`);
    const living = c.world.npcs.filter(n => n && n.alive);
    assert(living.length >= 750, `seed ${seed}: expected >= 750 living NPCs, got ${living.length}`);
  }
  // New sect signature arts resolve cleanly on the tactical grid.
  for (const key of ["pillpavilion_flame", "frostpalace_domain", "starforge_descent"]) {
    assert(D.TECHNIQUES[key], `technique ${key} exists in D.TECHNIQUES`);
    assert(C.SKILLS[key], `skill ${key} exists in C.SKILLS`);
    const sh = G.shapeOf(C.SKILLS[key]);
    assert(sh.shape === "blast" && sh.range >= 3, `${key} has ranged blast shape on grid`);
  }
}

function testWave2SagasEventsAndDialogues() {
  assert(EVENTS.length >= 270, `expected >= 270 total events, got ${EVENTS.length}`);
  assert(Object.keys(Ev.ARC_META).length >= 18, `expected >= 18 sagas in ARC_META, got ${Object.keys(Ev.ARC_META).length}`);
  const dlgs = EVENTS.filter(e => e.id.startsWith("dlg_"));
  assert(dlgs.length >= 15, `expected >= 15 branching dialogues, got ${dlgs.length}`);
  for (const arcId of ["plague", "auctionhouse", "ancientclan", "heavenlytrial"]) {
    assert(Ev.ARC_META[arcId], `saga ${arcId} registered in ARC_META`);
    const rng = new E.RNG(arcId.length * 37);
    const c = L.bornCharacter(rng, "Hero", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 6; c.age = 140; c.spiritStones = 4000; c.herbs = 80; c.pills = 10; c.sectKey = "azure";
    const A = {
      happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + n)); },
      heal: n => { c.health = Math.max(0, Math.min(100, (c.health || 85) + n)); },
      wound: () => {}, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
      herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); },
      karma: n => { c.karma += n; }, qi: () => {}, note: () => {}, power: () => E.power(c),
      fight: () => ["You slay the foe!"], giveArtifact: () => ["Relic."], learnTech: () => "Art",
      meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 40, alive: true, power: 100 }, opts); c.relationships.push(n); return n; },
      kin: () => c.relationships[0] || null, kinAdjust: () => {}, nemesis: () => null,
      makeNemesis: () => ({ name: "Foe", role: "nemesis", alive: true, power: 100 }),
      marry: () => ["Wed."], spouses: () => [], lovers: () => [],
    };
    const startEv = EVENTS.find(e => e.id === `${arcId}_start`);
    const trialEv = EVENTS.find(e => e.id === `${arcId}_trial`);
    const climaxEv = EVENTS.find(e => e.id === `${arcId}_climax`);
    assert(startEv && trialEv && climaxEv, `saga ${arcId} has start, trial, and climax events`);
    const pick = ev => ev.choices.find(ch => !ch.cond || ch.cond(c));
    pick(startEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 1, `${arcId} advances to stage 1`);
    c.age += 6;
    assert(trialEv.cond(c), `${arcId}_trial eligible after years`);
    pick(trialEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 2, `${arcId} advances to stage 2`);
    c.age += 6;
    assert(climaxEv.cond(c), `${arcId}_climax eligible after years`);
    pick(climaxEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 99, `${arcId} resolves cleanly to stage 99`);
  }
}

function testWave2ReviewFixes() {
  // 1) Legacy 17-node save migration seats the 3 new sects & seeds their diplomacy.
  {
    const rng = new E.RNG(301);
    const locs = [];
    const oldSects = ["cloudmist", "fiveelem", "spiritbeast", "azure", "heavensword", "bloodcult"];
    for (let i = 0; i < 17; i++) {
      locs.push({
        id: i, x: 10 + (i % 5) * 20, y: 10 + Math.floor(i / 5) * 22,
        biome: D.REGIONS[Math.min(4, Math.floor(i / 4))][0],
        type: i === 0 ? "city" : i <= 6 ? "sect" : "town",
        name: `Legacy Place ${i}`, cn: "旧城",
        sectKey: i >= 1 && i <= 6 ? oldSects[i - 1] : null,
      });
    }
    const oldSectWorld = { _seeded: true };
    for (const k of oldSects) oldSectWorld[k] = { strength: 200, broken: 0, rel: {}, warYears: {} };
    oldSectWorld.azure.rel.bloodcult = "war"; oldSectWorld.bloodcult.rel.azure = "war";
    oldSectWorld.azure.warYears.bloodcult = 2; oldSectWorld.bloodcult.warYears.azure = 2;
    const legacy = {
      name: "Old Soul", age: 40, realm: 3, stage: 0, awakened: true, alive: true,
      location: 8, abodeLocation: 8, abode: 2,
      world: { locations: locs, start: 0, npcs: [] },
      sectWorld: oldSectWorld,
    };
    E.migrateSave(legacy, rng);
    E.ensureSectWorld(legacy);
    assert(legacy.location === 8 && legacy.abodeLocation === 8, "legacy player/abode IDs stay intact");
    for (const [key] of D.SECTS) {
      assert(legacy.world.locations.some(l => l.sectKey === key), `legacy save seats sect ${key}`);
    }
    assert(E.sectRelOf(legacy, "azure", "bloodcult") === "war", "existing war preserved on migration");
    assert(E.sectRelOf(legacy, "frostpalace", "azure") === "ally", "new righteous sect seeded as ally");
    assert(E.sectRelOf(legacy, "starforge", "bloodcult") === "rival", "new sect seeded as rival of bloodcult");
  }
  // 2) Queued choice affordability re-evaluates live after an earlier event spends stones.
  {
    const rng = new E.RNG(302);
    const c = L.bornCharacter(rng, "Bidder", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 4; c.age = 40; c.spiritStones = 400;
    const A = {
      happy: () => {}, heal: () => {}, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
      herbs: () => {}, karma: () => {}, qi: () => {}, note: () => {}, power: () => E.power(c),
      fight: () => ["Victory."], giveArtifact: () => ["Relic."], learnTech: () => "Art",
      meet: () => null, kin: () => null, kinAdjust: () => {}, nemesis: () => null, makeNemesis: () => null,
      marry: () => [], spouses: () => [], lovers: () => [],
    };
    const evs = Ev.rollYearEvents(c, rng, A);
    // Simulate spending all stones before inspecting a queued choice card with a stone cond.
    const mapEvDef = EVENTS.find(e => e.id === "map_seller");
    const origChoices = mapEvDef.choices;
    assert(origChoices.some(ch => ch.cond && ch.cond(c)), "map_seller has affordable choice at 400 stones");
    // Construct a fresh queued map_seller instance while c has 400 stones, then drain to 0.
    const saved = c.firedEvents; c.firedEvents = []; c.eventCooldowns = {};
    // Force rollYearEvents or direct check via live choices getter on map_seller:
    const rolled = [];
    for (let i = 0; i < 120 && !rolled.length; i++) {
      c.eventCooldowns = {}; c.firedEvents = [];
      for (const ev of Ev.rollYearEvents(c, new E.RNG(500 + i), A)) if (ev.id === "map_seller") rolled.push(ev);
    }
    c.firedEvents = saved;
    if (rolled.length) {
      const card = rolled[0];
      const beforeChoices = card.choices;
      const buyChoice = beforeChoices.find(ch => /stone/i.test(ch.label));
      assert(buyChoice, "buy choice is visible while affordable");
      c.spiritStones = 0;
      assert(!card.choices.some(ch => /stone/i.test(ch.label)), "stale buy choice disappears once stones are spent");
      const guardOut = buyChoice.fn();
      assert(guardOut.some(l => /no longer have the means/i.test(l)), "invoking a stale choice handle is blocked safely");
    }
    assert(Array.isArray(evs), "rollYearEvents returned event array");
  }
  // 3) slayDemon clears unrest at demon.home rather than player's c.location.
  {
    const rng = new E.RNG(303);
    const c = L.bornCharacter(rng, "Hunter", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 5; c.location = 0;
    const demon = c.world.npcs.find(n => n.alive && n.home != null && n.home !== 0);
    demon.demonic = true;
    c.world.locations[0].unrest = 3;
    c.world.locations[demon.home].unrest = 2;
    E.slayDemon(c, demon, rng);
    assert(c.world.locations[0].unrest === 3, "player location unrest unchanged for distant demon");
    assert(c.world.locations[demon.home].unrest === 0, "slain demon home unrest is cleared");
  }
  // 4) sectwar_mediator actually ends the active war on success.
  {
    const rng = new E.RNG(304);
    const c = L.bornCharacter(rng, "Peacemaker", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 6; c.charm = 160; c.reputation = 500;
    const sw = E.ensureSectWorld(c);
    sw.azure.rel.bloodcult = "war"; sw.bloodcult.rel.azure = "war";
    sw.azure.warYears.bloodcult = 1; sw.bloodcult.warYears.azure = 1;
    const med = EVENTS.find(e => e.id === "sectwar_mediator");
    const A = { karma: () => {}, happy: () => {}, note: () => {} };
    med.choices[0].result(c, new E.RNG(1), A);
    assert(E.sectRelOf(c, "azure", "bloodcult") !== "war", "successful mediation ends the active war");
  }
  // 5) ascension_guardian removes the ascended elder from the living roster.
  {
    const rng = new E.RNG(305);
    const c = L.bornCharacter(rng, "Guardian", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 7;
    let elder = c.world.npcs.filter(n => n.alive && !n.demonic && (n.realm || 0) >= 8)
      .sort((a, b) => (b.realm || 0) - (a.realm || 0))[0];
    if (!elder) { elder = c.world.npcs.find(n => n.alive && !n.demonic); elder.realm = 9; }
    const ascEv = EVENTS.find(e => e.id === "ascension_guardian");
    assert(ascEv.speaker(c) === elder.name, "ascension_guardian targets the named elder");
    const A = {
      fight: () => ["You slay the Tribulation-Drawn Heart Demon!"],
      karma: () => {}, power: () => E.power(c), giveArtifact: () => ["Heavenly Relic."],
    };
    ascEv.choices[0].result(c, rng, A);
    assert(elder.alive === false && !c.world.npcs.includes(elder), "ascended elder leaves the living mortal roster");
  }
  // 6) sectwar_refugees respects ownSect housing capacity.
  {
    const rng = new E.RNG(306);
    const c = L.bornCharacter(rng, "Patriarch", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 5; c.abode = 6;
    const capSeats = D.SECT_CAPACITY[6];
    c.ownSect = { name: "Peak Sect", members: capSeats - 2, prestige: 50, library: [] };
    const refEv = EVENTS.find(e => e.id === "sectwar_refugees");
    const recChoice = refEv.choices[2];
    assert(recChoice.cond(c), "refugee recruitment available when space remains");
    recChoice.result(c, rng, { karma: () => {} });
    assert(c.ownSect.members === capSeats, `refugee recruitment clamped to cap (${c.ownSect.members}/${capSeats})`);
    assert(!recChoice.cond(c), "refugee recruitment hidden once sect reaches housing cap");
  }
}

function testDynamicPortraits() {
  const rng = new E.RNG(909);
  const c = L.bornCharacter(rng, "Lin Yue", "female", { rootKey: "heavenly", appearanceKey: "ordinary" });

  // 1) Lifespan-aware aging & breakthrough rejuvenation
  c.age = 4; c.maxAge = 80; c.realm = 0; c.awakened = false;
  let d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "child" && d.face === "child", `age 4 child (${d.lifeStage}/${d.face})`);

  c.age = 14; c.awakened = true; c.realm = 1; c.maxAge = 180;
  d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "youth" && d.face === "youth", `age 14 youth (${d.lifeStage}/${d.face})`);

  // Age 65 mortal (65/80 = 81% span) is venerable/elder; age 65 Foundation (65/600 = 11% span) is youthful!
  c.age = 65; c.realm = 0; c.maxAge = 80;
  d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "venerable" && d.face === "elder", `mortal 65/80 should look venerable/elder (${d.lifeStage}/${d.face})`);

  c.age = 74; c.realm = 0; c.maxAge = 80;
  d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "twilight" && d.face === "twilight", `mortal 74/80 should look twilight (${d.lifeStage}/${d.face})`);

  c.age = 65; c.realm = 3; c.maxAge = 600;
  d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "young_adult" && d.face !== "elder" && d.face !== "twilight", `Foundation 65/600 should stay youthful (${d.lifeStage}/${d.face})`);

  // Breakthrough from Foundation (480/600 = 80%) to Nascent Soul (480/2000 = 24%) visually rejuvenates!
  c.age = 480; c.realm = 3; c.maxAge = 600;
  const beforeBt = Assets.describePlayerPortrait(c);
  assert(beforeBt.lifeStage === "venerable" && beforeBt.face === "elder", `480/600 Foundation should be venerable (${beforeBt.lifeStage})`);
  c.realm = 5; c.maxAge = 2000;
  const afterBt = Assets.describePlayerPortrait(c);
  assert(afterBt.lifeStage === "young_adult" && afterBt.face !== "elder", `480/2000 Nascent Soul should rejuvenate (${afterBt.lifeStage})`);

  // Ascended Immortal stays ageless even at 80,000 years and uses immortal face
  c.age = 80000; c.realm = 10; c.maxAge = 1000000000; c.ascended = true;
  d = Assets.describePlayerPortrait(c);
  assert(d.lifeStage === "immortal" && d.face === "immortal" && d.ascended && d.realmTier === 5, `ascended immortal stage (${d.lifeStage}/${d.face}/tier ${d.realmTier})`);
  c.ascended = false;

  // 2) Full 5-band alignment spectrum & distinct alignment faces
  c.age = 28; c.realm = 4; c.maxAge = 800; c.sectKey = null; c.ownSect = null; c.demonic = false;
  c.karma = 140;
  d = Assets.describePlayerPortrait(c);
  assert(d.alignment === "saintly" && d.face === "saint", `karma +140 -> saintly/saint (${d.alignment}/${d.face})`);
  c.karma = 60;
  assert(Assets.describePlayerPortrait(c).alignment === "righteous", "karma +60 -> righteous");
  c.karma = 0;
  assert(Assets.describePlayerPortrait(c).alignment === "neutral", "karma 0 -> neutral");
  c.karma = -65;
  d = Assets.describePlayerPortrait(c);
  assert(d.alignment === "sinister" && d.face === "sinister", `karma -65 -> sinister/sinister (${d.alignment}/${d.face})`);
  c.karma = -140;
  d = Assets.describePlayerPortrait(c);
  assert(d.alignment === "demonic" && d.face === "demon", `karma -140 -> demonic/demon (${d.alignment}/${d.face})`);
  c.karma = 0;

  // 3) Beauty / charm spectrum (innate appearanceKey + charm refinement -> dedicated base faces)
  c.techniques = ["basic_breathing"];
  c.root = { key: "triple", elements: ["Fire"] };
  c.backgroundKey = "peasant"; c.reputation = 0; c.alchemySkill = 0;
  c.appearanceKey = "hideous"; c.charm = 12;
  d = Assets.describePlayerPortrait(c);
  assert(d.beautyTier === "scarred" && d.face === "scarred", `hideous/12 -> scarred (${d.beautyTier}/${d.face})`);

  c.appearanceKey = "plain"; c.charm = 20;
  d = Assets.describePlayerPortrait(c);
  assert(d.beautyTier === "plain" && d.face === "plain", `plain/20 -> plain (${d.beautyTier}/${d.face})`);

  c.appearanceKey = "ordinary"; c.charm = 24;
  assert(Assets.describePlayerPortrait(c).beautyTier === "ordinary", "ordinary/24 -> ordinary");

  c.appearanceKey = "comely"; c.charm = 45;
  assert(Assets.describePlayerPortrait(c).beautyTier === "comely", "comely/45 -> comely");

  c.appearanceKey = "peerless"; c.charm = 60;
  d = Assets.describePlayerPortrait(c);
  assert(d.beautyTier === "radiant" && d.face === "peerless", `peerless/60 -> radiant/peerless (${d.beautyTier}/${d.face})`);

  c.appearanceKey = "ordinary"; c.charm = 125;
  d = Assets.describePlayerPortrait(c);
  assert(d.beautyTier === "immortal" && d.face === "peerless", `ordinary refined to charm 125 -> immortal/peerless (${d.beautyTier}/${d.face})`);

  // 4) Sect, element, path & background archetypes
  c.appearanceKey = "ordinary"; c.charm = 40;
  c.sectKey = "pillpavilion";
  assert(Assets.describePlayerPortrait(c).face === "alchemist", "pillpavilion -> alchemist face");
  c.sectKey = "frostpalace";
  assert(Assets.describePlayerPortrait(c).face === "frost", "frostpalace -> frost face");
  c.sectKey = "starforge";
  assert(Assets.describePlayerPortrait(c).face === "astral", "starforge -> astral face");
  c.sectKey = "heavensword";
  assert(Assets.describePlayerPortrait(c).face === "sword", "heavensword -> sword face");
  c.sectKey = null; c.backgroundKey = "royal";
  assert(["noble", "astral", "peerless", "companion"].includes(Assets.describePlayerPortrait(c).face), "royal background uses a formal court portrait");
  c.backgroundKey = "corsair";
  assert(Assets.describePlayerPortrait(c).face === "rogue", "corsair -> rogue face");
  c.backgroundKey = "peasant";

  // 5) Wounds, Heart-Demon unrest, deceased memorial & HTML escaping safety
  c.health = 22; c.daoHeart = 15; c.alive = true;
  d = Assets.describePlayerPortrait(c);
  assert(d.wounded && d.qiDeviation && !d.deceased, "low health + low daoHeart flags wounded & qiDeviation");
  assert(d.element === "Fire", `root element captured (${d.element})`);
  const html = Assets.portraitForPlayer(c, `Lin "Quotes" <script>`);
  assert(html.includes("dyn-portrait") && html.includes("pt-wounded") && html.includes("pt-qidev") && html.includes("<svg"), "dynamic portrait renders SVG & state classes");
  assert(!html.includes("<script>") && html.includes("&quot;Quotes&quot;"), "portrait title/alt safely escaped");

  c.alive = false;
  assert(Assets.describePlayerPortrait(c).deceased === true, "dead character gets deceased portrait state");

  // 6) All 40 portrait WebP files exist on disk and are precached in sw.js
  assert(Assets.PORTRAIT_FACES.length === 20, `expected 20 portrait archetypes, got ${Assets.PORTRAIT_FACES.length}`);
  const swText = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  for (const face of Assets.PORTRAIT_FACES) {
    for (const sex of ["f", "m"]) {
      const fileUrl = new URL(`../web/assets/portraits/${face}_${sex}.webp`, import.meta.url);
      assert(existsSync(fileUrl), `missing portrait asset: ${face}_${sex}.webp`);
      assert(swText.includes(`./assets/portraits/${face}_${sex}.webp`), `sw.js missing portrait: ${face}_${sex}.webp`);
    }
  }

  // 7) World NPCs produce rich deterministic portrait variety across the living population
  E.ensurePopulation(c, rng);
  const seenFaces = new Set();
  for (const n of c.world.npcs.slice(0, 200)) {
    const nd = Assets.describePortrait(n);
    assert(nd.url.endsWith(".webp") && nd.traits.length >= 3, `NPC ${n.name} portrait valid`);
    seenFaces.add(nd.face);
  }
  assert(seenFaces.size >= 10, `expected >=10 distinct NPC portrait faces across world, got ${seenFaces.size}: ${[...seenFaces].join(", ")}`);
}

/* --------------------------- Wave 3 living cosmos ------------------------- */
function testWave3LivingCosmosSystems() {
  const rng = new E.RNG(20261205);
  const c = L.bornCharacter(rng, "Lin Xuan", "male", { background: "noble", rootKey: "triple" });
  W.ensureWorld(c, rng, true);
  E.ensurePopulation(c, rng);
  c.awakened = true; c.age = 45; c.realm = 5; c.stage = 3;
  c.spiritStones = 12000; c.herbs = 80; c.soul = 90; c.comprehension = 90;
  c.daos = ["sword", "flame"]; c.daoLevels = { sword: 2, flame: 2 };

  // 1. Living Geography: veins, prosperity, unrest, controlSect & cultivationSpeed wiring
  withMethod(c, "mortal_breathing");
  const loc = W.currentLoc(c);
  assert(loc.vein >= 1 && loc.vein <= 5, "location has spirit vein grade 1..5");
  const spdBefore = E.cultivationSpeed(c);
  loc.vein = 5;
  const spdDragon = E.cultivationSpeed(c);
  loc.vein = 1;
  const spdWithered = E.cultivationSpeed(c);
  assert(spdDragon > spdWithered && spdBefore > 0, "spirit vein grade shifts cultivation speed");
  assert(c.world.locations.some(l => l.controlSect), "spheres of influence seeded on map");

  // 2. Grand Gatherings: telegraphing, auction, Dao debate, Beast Tide
  c.age = 8; // 8 + 2 = 10 -> triggers auction telegraph
  E.tickGatherings(c, rng);
  assert(E.upcomingGatherings(c).length >= 1, "gatherings announce 2-3 years ahead");
  const up = E.upcomingGatherings(c)[0];
  c.age = up.startAge;
  E.tickGatherings(c, rng);
  assert(E.activeGatherings(c).some(g => g.id === up.id), "telegraphed gathering activates at startAge");
  const actG = E.activeGatherings(c).find(g => g.id === up.id);
  assert(actG.attendees.length >= 1, "named world NPCs attend active gatherings");
  c.location = actG.locId;
  if (actG.type === "auction" && actG.lots.length) {
    const lot = actG.lots[0];
    E.bidAtAuction(c, lot.key, Math.ceil(lot.minimum * 1.7), rng);
    assert(lot.sold && c.artifacts.includes(lot.key), "winning an auction lot awards the treasure");
  }

  // 3. Formation Arrays & Wards + Tactical Grid Battle Arrays
  c.abode = 3; c.abodeLocation = c.location;
  for (let i = 0; i < 18; i++) E.trainArray(c, rng);
  assert(c.arraySkill >= 36, "trainArray increases formation mastery");
  const wardRes = E.setAbodeWard(c, "spirit_gather");
  assert(c.abodeWard === "spirit_gather" && wardRes.length > 0, "abode ward installs cleanly");
  assert(E.abodeWardBonus(c, "cultBonus") > 0, "abode ward grants cultivation bonus");
  E.craftBattleArray(c, "five_elem_lock");
  assert((c.battleArrays.five_elem_lock || 0) >= 1, "battle array crafted");
  const wave = C.makeBeastTideWave(c, rng);
  assert(wave.enemies.length === 4, "Beast Tide wave creates 3 beasts + Alpha Boss");
  const B = G.createGridBattle(c, { enemies: wave.enemies.slice(0, 2), danger: 2 }, rng);
  G.advance(B);
  const availArr = G.availableBattleArrays(c);
  assert(availArr.some(a => a.key === "five_elem_lock"), "crafted battle array is available on grid");
  const arrTargets = G.arrayTargets(B, "five_elem_lock");
  assert(arrTargets.length > 0, "battle array exposes valid target tiles");
  const [ax, ay] = arrTargets[0].split(",").map(Number);
  const pv = G.previewArray(B, "five_elem_lock", ax, ay);
  assert(pv.cells.length >= 4, "previewArray returns covered cells");
  G.playerArray(B, "five_elem_lock", ax, ay);
  assert(B.arrays.length === 1 && G.arrayAtCell(B, ax, ay)?.key === "five_elem_lock", "playerArray places active tile array on grid");

  // 4. Biome Specialties, Custom Artifact Forging, Natal Treasure & Weapon Spirit
  E.grantSpecialty(c, "starfall_ore", 2);
  E.grantSpecialty(c, "frost_lotus", 2);
  const forgeRes = E.forgeArtifact(c, rng, "starfall_ore", "weapon", "Starfall Dragon Sabre");
  const forgedKey = c.customArtifacts[0]?.key;
  assert(forgedKey && c.artifacts.includes(forgedKey) && forgeRes.length, "forgeArtifact creates custom artifact record");
  assert(E.artifactMeta(c, forgedKey)?.[1] === "Starfall Dragon Sabre", "artifactMeta resolves forged artifact");
  if (!E.isEquipped(c, forgedKey)) E.equipArtifact(c, forgedKey);
  assert(E.isEquipped(c, forgedKey), "forged artifact can be equipped");
  E.bindNatalTreasure(c, forgedKey);
  assert(E.isNatalTreasure(c, forgedKey), "forged artifact binds as Natal Treasure");
  const natalStats = C.playerCombatStats(c);
  assert(natalStats.atk > 0 && natalStats.rootElements.includes("Light"), "combat stats recognize custom forged Natal Treasure & element");
  E.awakenWeaponSpirit(c, rng, "Xinghun", "fierce");
  assert(c.weaponSpirit && c.weaponSpirit.temperament === "fierce", "Weapon Spirit awakens");
  const spiritLines = [];
  const proc = C.natalSpiritProc(c, { name: c.name, hp: 500, maxHp: 500, atk: 200, qi: 40, maxQi: 100 }, { name: "Foe", hp: 400, maxHp: 400, atk: 150, qi: 30, shield: 0, element: "Metal" }, "hit", rng, spiritLines);
  assert(proc && proc.type === "hit" && proc.amount > 0 && spiritLines.length > 0, "awakened fierce Weapon Spirit triggers combat proc");

  // 5. Heavenly Secrets Pavilion, Bounties & Intelligence
  E.ensureBounties(c, rng);
  const intelRes = E.buyIntel(c, "break_omen", null, rng);
  assert(c.intel.breakOmen === true && intelRes.length > 0, "buyIntel break_omen activates omen");
  c.realm = 7;
  const bChanceWithOmen = E.breakthroughChance(c);
  c.intel.breakOmen = false;
  assert(bChanceWithOmen > E.breakthroughChance(c), "breakthrough omen increases breakthrough odds");
  c.realm = 5;

  // 6. Unified NPC Society, Blood-Feud Chains & Favors
  const localNpc = c.world.npcs.find(n => n.alive && n.bonds?.some(b => b.kind !== "nemesis" && b.kind !== "rival"));
  if (localNpc) {
    E.alertNpcFeud(c, localNpc);
    assert(c.feuds.length > 0, "defeating bonded NPC triggers blood-feud avenger in c.feuds");
    const friend = c.world.npcs.find(n => n.alive && n.nid !== localNpc.nid && !n.vendetta);
    if (friend) {
      E.grantFavor(c, friend, 2);
      const favRes = E.callFavor(c, friend, "defense", rng);
      assert(c.favorAid?.defense?.name === friend.name && favRes.length > 0, "calling favor grants defense aid");
    }
  }

  // 7. Ancestral Clan & Mortal-Immortal Divide
  const clan = E.ensureClan(c);
  const stand0 = clan.standing;
  E.clanAction(c, "remit");
  assert(clan.standing > stand0, "clanAction remit raises ancestral clan standing");
  c.location = 0; // central city
  E.acceptStatePreceptor(c);
  assert(c.statePreceptor, "Nascent Soul+ cultivator can serve as State Preceptor");
  W.locById(c, c.statePreceptor.locId).unrest = 40;
  const k0 = c.karma;
  E.interveneMortalWar(c, "protect");
  assert(c.karma === k0 + 35, "mortal war intervention shifts karma heavily during active unrest");

  // 8. Cultivation Physiology: Pill Toxicity, Dao Scars & Enlightenment Walls
  E.addPillToxicity(c, 50);
  const spdToxic = E.cultivationSpeed(c);
  E.purgeToxicity(c, 50);
  assert(E.cultivationSpeed(c) > spdToxic, "high pill toxicity slows cultivation speed until purged");
  E.recomputeMaxHp(c);
  const hpBeforeScar = c.maxHp;
  E.inflictDaoScar(c, "meridian_tear");
  assert(c.daoScars.includes("meridian_tear") && c.maxHp < hpBeforeScar, "Dao scar reduces maxHp");
  E.healDaoScar(c, "meridian_tear");
  assert(!c.daoScars.includes("meridian_tear"), "healDaoScar mends Dao scar");
  c.realm = 4; c.enlightenmentDone = {};
  assert(E.checkEnlightenmentWall(c)?.key === "mortal_tempering", "Golden Core wall requires mortal tempering");
  const bcBlocked = E.breakthroughChance(c);
  E.satisfyEnlightenment(c, "mortal_tempering");
  assert(!E.checkEnlightenmentWall(c) && E.breakthroughChance(c) > bcBlocked, "clearing enlightenment wall lifts breakthrough penalty");

  // 9. Regional Specialties Arbitrage, Second-Hand Stall & High-Realm Barter
  c.realm = 5; c.location = 0;
  const localBuy = E.specialtyPrice(c, "azure_silk", false);
  const farSell = E.specialtyPrice(c, "starfall_ore", true);
  assert(localBuy > 0 && farSell > D.SPECIALTY_BY_KEY.starfall_ore.basePrice, "foreign specialties sell at an arbitrage premium");
  const sh = E.ensureSecondHandStall(c, rng);
  assert(sh.length > 0, "second-hand stall stocks discounted relics");
  assert(E.barterOffers(c).length > 0, "Nascent Soul+ sees high-realm elder barter offers");

  // 10. Karmic Imprints & Post-Ascension Echoes
  c.realm = 7; c.ascended = true;
  E.sealSpiritWill(c, "Remember the mountain rain.");
  const echo = E.recordLifeEcho(c);
  assert(echo && echo.spiritWillSealed, "recordLifeEcho persists Spirit-Will Inheritance into meta");
  const nextLife = L.reincarnateLife(c, rng, "Lin Xuan II");
  assert(nextLife.weaponSpirit && nextLife.natalTreasure === forgedKey, "reincarnation preserves awakened Weapon Spirit with Natal Treasure");
  E.seedWorldEchoes(nextLife);
  assert((nextLife.world.echoes || []).length >= 1, "new world spawns past-life echo ruin");
  const phantom = C.makePastSelfPhantom(nextLife, nextLife.world.echoes[0], rng);
  assert(phantom.boss && phantom.name.includes("Past-Self Phantom"), "makePastSelfPhantom builds Past-Self trial boss");
}

function testWave3NarrativeAndSagas() {
  const rng = new E.RNG(993311);
  assert(EVENTS.length >= 305, `expected >= 305 events, got ${EVENTS.length}`);
  assert(Object.keys(Ev.ARC_META).length >= 21, `expected >= 21 sagas, got ${Object.keys(Ev.ARC_META).length}`);
  for (const saga of ["weaponspirit", "mortalcrown", "pastwill"]) {
    assert(Ev.ARC_META[saga], `missing Wave 3 saga ARC_META: ${saga}`);
    assert(Assets.eventSplashKey(saga) === `saga_${saga}`, `Wave 3 saga ${saga} maps to bespoke splash`);
  }
  const w3Events = EVENTS.filter(e => /^(w3_|weaponspirit_|mortalcrown_|pastwill_|dlg_(weapon_spirit_dao|tianji_seer|feud_avenger_parley|rival_elder_dao))/.test(e.id));
  assert(w3Events.length >= 38, `expected >= 38 Wave 3 narrative entries, got ${w3Events.length}`);
  const base = L.bornCharacter(rng, "Shen Qinghe", "female");
  W.ensureWorld(base, rng, true);
  E.ensurePopulation(base, rng);
  base.awakened = true; base.age = 60; base.realm = 5; base.spiritStones = 1500; base.herbs = 40; base.health = 75; base.happiness = 65;
  base.natalTreasure = "iron_sword"; base.artifacts.push("iron_sword"); E.equipArtifact(base, "iron_sword");
  E.awakenWeaponSpirit(base, rng, "Qingfeng", "serene");
  E.ensureClan(base);
  E.grantSpecialty(base, "frost_lotus", 2);
  base.pillToxicity = 45;
  base.daoScars = ["meridian_tear"];
  base.feuds = [{ nid: base.world.npcs[0].nid, avengerName: base.world.npcs[0].name, slainName: "Old Foe", since: 55 }];
  const mkFresh = () => structuredClone(base);
  const mkApi = c => ({
    heal: n => { c.health = Math.max(0, Math.min(100, (c.health ?? 75) + n)); },
    happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness ?? 65) + n)); },
    qi: f => { c.qi += E.qiToNext(c) * f; },
    stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    karma: n => { c.karma += n; },
    herbs: n => { c.herbs = Math.max(0, c.herbs + n); },
    note: s => { c.log.push([c.age, s]); },
    power: () => E.power(c),
    fight: () => ["Victory!"],
    spar: () => ["Victory!"],
    gridFight: () => ["Victory!"],
  });
  let leavesRun = 0;
  const runChoices = (node, evId, depth = 0) => {
    assert(depth < 8, `dialogue recursion depth safe in ${evId}`);
    const probe = mkFresh();
    const ch = typeof node.choices === "function" ? node.choices(probe, rng) : node.choices;
    assert(Array.isArray(ch) && ch.length > 0, `Wave 3 event ${evId} has choices`);
    for (const opt of ch) {
      assert(typeof opt.result === "function", `Wave 3 choice in ${evId} has result handler`);
      const c = mkFresh();
      const res = opt.result(c, rng, mkApi(c));
      assert(c.health >= 0 && c.health <= 100, `health stayed on 0-100 scale after ${evId} (${c.health})`);
      if (res && !Array.isArray(res) && Array.isArray(res.choices)) {
        runChoices(res, evId, depth + 1);
      } else {
        assert(Array.isArray(res) && res.length > 0, `terminal result returns narrative lines in ${evId}`);
        leavesRun++;
      }
    }
  };
  for (const ev of w3Events) runChoices(ev, ev.id);
  assert(leavesRun >= 115, `expected >= 115 Wave 3 narrative leaf paths executed, ran ${leavesRun}`);
}

function testWave3ReviewFixes() {
  const rng = new E.RNG(778899);
  const c = L.bornCharacter(rng, "Gu Yan", "male", { rootKey:"heavenly",backgroundKey:"sect" });
  W.ensureWorld(c, rng, true);
  E.ensurePopulation(c, rng);
  c.awakened = true; c.age = 50; c.realm = 5; c.spiritStones = 4000; c.herbs = 50;

  // 1. Unified pill consumption across gridcombat, combat & cultivate (crude pill adds toxicity & drains queue)
  c.healingPills = 0; c.pillGrades = {}; c.pillToxicity = 0;
  E.grantPill(c, "heal", rng, 0.7);
  assert(c.healingPills === 1 && c.pillGrades.heal.length === 1, "crude healing pill queued grade");
  const B = G.createGridBattle(c, { enemies: [C.makeEnemy(c, rng)], danger: 1 }, rng);
  G.advance(B);
  B.player.hp = B.player.maxHp * 0.5;
  G.playerPill(B);
  assert(c.healingPills === 0 && c.pillGrades.heal.length === 0 && c.pillToxicity > 0, "grid playerPill consumes pill grade & adds toxicity");
  c.pills = 0; c.pillGrades.qi = []; c.pillToxicity = 0;
  E.grantPill(c, "qi", rng, 0.7);
  E.cultivate(c, rng, 1, true);
  assert(c.pills === 0 && c.pillGrades.qi.length === 0 && c.pillToxicity > 0, "cultivate consumes qi pill grade & adds toxicity");

  // 2. Migrated legacy ownSect seat keeps controlSect = 'own' (not overwritten by cloudmist)
  const leg = L.bornCharacter(rng, "Old Founder", "male");
  W.ensureWorld(leg, rng, true);
  for (const l of leg.world.locations) delete l.controlSect;
  const openNode = leg.world.locations.find(l => !l.sectKey && l.id !== 0);
  leg.abode = 3; leg.abodeLocation = openNode.id;
  leg.ownSect = { name: "Cloudstep Hall", members: 30, prestige: 50, founded: 30, alignment: "righteous" };
  E.migrateSave(leg, rng);
  assert(W.locById(leg, openNode.id).controlSect === "own", "legacy ownSect seat preserves own controlSect on migration");

  // 3. Peaceful settlement cannot farm mortal war karma; unrest >= 25 enables it
  c.location = 0;
  W.locById(c, 0).unrest = 0;
  E.acceptStatePreceptor(c);
  assert(!E.canInterveneMortalWar(c), "peaceful settlement blocks mortal war intervention");
  const kPeace = c.karma;
  E.interveneMortalWar(c, "protect");
  assert(c.karma === kPeace, "peaceful settlement yields zero mortal war karma");
  W.locById(c, 0).unrest = 30;
  assert(E.canInterveneMortalWar(c), "unrest >= 25 enables mortal war intervention");

  // 4. Dead unfulfilled public bounty target is pruned and replaced
  E.ensureBounties(c, rng);
  const firstB = E.activeBounties(c)[0];
  if (firstB) {
    const tgt = E.npcByNid(c, firstB.nid);
    if (tgt) tgt.alive = false;
    assert(!E.activeBounties(c).some(b => b.id === firstB.id), "dead unfulfilled public bounty expires immediately");
    E.ensureBounties(c, rng);
    assert(E.activeBounties(c).every(b => b.defeatedByPlayer || E.npcByNid(c, b.nid)?.alive), "replacement bounty targets a living NPC");
  }

  // 5. State Preceptor accepted at a ruin resolves to a valid settlement (not the ruin)
  const ruin = c.world.locations.find(l => l.type === "ruin");
  if (ruin) {
    c.statePreceptor = null;
    c.location = ruin.id;
    E.acceptStatePreceptor(c);
    assert(c.statePreceptor && W.typeOf(W.locById(c, c.statePreceptor.locId)).settle, "State Preceptor anchors to a valid settlement even when accepted at a ruin");
  }

  // 6. Personal nemeses are linked into world.npcs so Post Bounty works
  const nem = { name: "Duan Xie", role: "nemesis", kin: "Nemesis", alive: true, affinity: -50, realm: 4, age: 40, maxAge: 200 };
  c.relationships.push(nem);
  E.syncUnifiedNpcs(c);
  assert(nem.nid != null && E.npcByNid(c, nem.nid) === nem, "personal nemesis links into unified world with nid");
  const postRes = E.postBounty(c, nem, 80);
  assert(E.activeBounties(c).some(b => b.posted && b.nid === nem.nid) && postRes.length, "Post Bounty accepts linked personal nemesis");

  // 7. Forged robe & boots grant real def & dodge stats in both combat modes
  E.grantSpecialty(c, "azure_silk", 2);
  E.forgeArtifact(c, rng, "azure_silk", "robe", "Azure Cloud Robe");
  const robeKey = c.customArtifacts.find(a => a.slot === "robe")?.key;
  assert(robeKey && E.artifactMeta(c, robeKey)?.[4]?.def > 0, "forged robe grants defense (def)");
  E.forgeArtifact(c, rng, "azure_silk", "boots", "Azure Step Boots");
  const bootsKey = c.customArtifacts.find(a => a.slot === "boots")?.key;
  assert(bootsKey && E.artifactMeta(c, bootsKey)?.[4]?.dodge > 0, "forged boots grant evasion (dodge)");

  // 8. Auction lot persists ceiling & caps attempts (no infinite free reroll)
  c.world.gatherings = [{
    id: "auction_rev", type: "auction", locId: c.location, name: "Grand Auction",
    announceAge: c.age - 2, startAge: c.age, endAge: c.age + 2,
    lots: [{ key: "jade_pendant", minimum: 100, ceiling: 180, attempts: 0, sold: false }],
    resolved: false, attendees: [],
  }];
  E.bidAtAuction(c, "jade_pendant", 100, rng);
  assert(c.world.gatherings[0].lots[0].attempts === 1 && !c.world.gatherings[0].lots[0].sold, "first low bid uses attempt 1 and raises floor");
  E.bidAtAuction(c, "jade_pendant", 120, rng);
  assert(c.world.gatherings[0].lots[0].sold === true, "second failed bid closes the lot cleanly");
}

function testWave4ImmortalCosmosSystems() {
  const rng = new E.RNG(4040);
  const c = L.bornCharacter(rng, "Shen Yan", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 6; c.age = 120; c.spiritStones = 15000; c.herbs = 200;
  c.soul = 90; c.constitution = 90; c.charm = 85; c.arraySkill = 80; c.alchemySkill = 70;
  c.abode = 4; c.abodeLocation = c.location; c.maxHp = 2000; c.hp = 2000;
  E.recomputeMaxHp(c);

  // 11. Heavenly Flames (discovery, taming, alchemy/tox reduction, combat burn)
  const dMsgs = E.discoverFlame(c, "azure_lotus");
  assert(dMsgs.length > 0 && c.discoveredFlames.includes("azure_lotus"), "discoverFlame records clue");
  let tamed = false;
  for (let i = 0; i < 15 && !tamed; i++) {
    E.tameFlame(c, "azure_lotus", new E.RNG(4100 + i));
    if (c.flame === "azure_lotus") tamed = true;
  }
  assert(tamed && E.activeFlame(c)?.key === "azure_lotus", "tameFlame binds discovered Heavenly Flame");
  c.pillToxicity = 0;
  E.addPillToxicity(c, "normal");
  assert(c.pillToxicity < 4, "active Heavenly Flame lowers incoming pill toxicity");
  const dummyAtt = { atk: 200, hp: 500, maxHp: 500, element: "Fire", statuses: [] };
  const dummyDef = { name: "Foe", hp: 500, maxHp: 500, shield: 0, element: "Wood", statuses: [] };
  const burnLines = [];
  const proc = C.flameCombatProc(c, dummyAtt, dummyDef, rng, burnLines);
  assert(proc && dummyDef.hp < 500 && burnLines.length > 0, "flameCombatProc deals extra elemental burn damage");

  // 12. Spirit Medicine Garden (plant, tick, harvest + scar mend)
  assert(E.gardenCapacity(c) === 4, "gardenCapacity scales with abode tier up to 6");
  E.plantSeed(c, "phoenix_bloom");
  assert(c.gardenPlots.length === 1, "plantSeed occupies one garden plot");
  c.daoScars = ["meridian_tear"];
  for (let y = 0; y < 8; y++) { c.age++; E.tickGarden(c); }
  assert(c.gardenPlots[0].ready === true, "tickGarden matures planted spirit seed");
  const hBefore = c.herbs;
  E.harvestPlot(c, 0);
  assert(c.gardenPlots.length === 0 && c.herbs > hBefore && !c.daoScars.includes("meridian_tear"),
    "harvestPlot yields herbs and phoenix_bloom mends a Dao Scar");

  // 13. Cultivation Puppets (craft, grid deployment, battle persistence & repair)
  E.grantSpecialty(c, "beast_core", 10);
  E.grantSpecialty(c, "cloud_jade", 3);
  E.craftPuppet(c, 2);
  assert(c.puppet && c.puppet.tier === 2 && E.puppetPower(c) > 0, "craftPuppet builds active Battle Puppet");
  const foe = C.makeEnemy(c, rng, { name: "Ruin Sentinel", kind: "rogue", factor: 0.7 });
  const B = G.createGridBattle(c, { enemies: [foe], map: "wilds" }, new E.RNG(4200));
  const pupUnit = B.units.find(u => u.kind === "puppet" && u.side === "ally");
  assert(pupUnit && pupUnit.alive, "Battle Puppet deploys onto tactical grid in ally-enabled combat");
  pupUnit.hp = 0; pupUnit.alive = false;
  B.over = true; B.outcome = "win";
  G.finishGridBattle(B);
  assert(c.puppet.damaged === true && E.puppetPower(c) === 0, "destroyed grid puppet persists damaged state");
  E.repairPuppet(c);
  assert(!c.puppet.damaged && c.puppet.hp === c.puppet.maxHp && E.puppetPower(c) > 0, "repairPuppet restores puppet");

  // 14. Caravan Escort Contracts (offers, accept, travel completion & Merchant Favor)
  const marketLoc = c.world.locations.find(l => W.typeOf(l).market);
  c.location = marketLoc.id; W.syncLocation(c);
  const offers = E.caravanOffers(c, rng);
  assert(offers.length > 0, "caravanOffers generates contracts at market towns");
  const offer = offers[0];
  const stonesBeforeCaravan = c.spiritStones;
  E.acceptCaravan(c, offer);
  assert(c.caravan && c.caravan.toId === offer.toId, "acceptCaravan sets active escort contract");
  c.location = offer.toId; W.syncLocation(c);
  const carLines = E.tickCaravanTravel(c, rng);
  assert(c.caravan === null && c.spiritStones >= stonesBeforeCaravan + offer.reward && (c.merchantFavor?.[offer.toId] || 0) >= 1 && carLines.length > 0,
    "tickCaravanTravel completes delivery, pays reward, and grants Merchant Favor");

  // 15. Spirit Tea/Wine & Cave Abode Banquets
  c.pillToxicity = 40;
  E.brewSpiritDrink(c, "cloud_tea");
  assert(E.activeBrewEffects(c).key === "cloud_tea" && c.pillToxicity < 40, "brewSpiritDrink activates multi-year buff and purges toxicity");
  c.location = c.abodeLocation; W.syncLocation(c);
  const guest = { name: "Lin Qing", role: "companion", alive: true, affinity: 20, resides: true, age: 40, maxAge: 200 };
  c.relationships.push(guest);
  const bqLines = E.hostAbodeBanquet(c, rng);
  assert(guest.affinity > 20 && c.lastBanquetAge === c.age && bqLines.length > 0, "hostAbodeBanquet raises guest affinity and records banquet year");

  // 16. Heavenly Tribulation Stances & Merit Halo / Karmic Blood-Lightning
  c.battleArrays = { nine_palace: 1 };
  E.setTribulationStance(c, "array_anchor");
  assert(E.tribulationStanceEffect(c).key === "array_anchor", "setTribulationStance activates array_anchor stance");
  c.karma = 120;
  assert(E.meritTier(c) === "halo", "high karma unlocks Golden Merit Halo");
  const tribHalo = C.makeTribulation(c, rng);
  c.karma = -120;
  assert(E.meritTier(c) === "karma_fire", "deep negative karma invokes Karmic Blood-Lightning");
  const tribBlood = C.makeTribulation(c, rng);
  assert(tribBlood.karmic === true && tribBlood.power > tribHalo.power, "Karmic Blood-Lightning is stronger than Golden Merit Halo tribulation");
  E.consumeTribulationStance(c, false, rng);
  assert(c.battleArrays.nine_palace === 0 && c.tribulationStance === "standard", "anchor stance consumes battle array even on defeat");

  // 17. Sect Diplomacy Treaties & Life-Soul Lanterns
  c.ownSect = { name: "Cloud Apex Sect", founded: 100, prestige: 250, members: 25, alignment: "righteous", threat: { key: "azure", yearsLeft: 2 }, conquered: [] };
  let treatySigned = false;
  for (let i = 0; i < 20 && !treatySigned; i++) {
    E.proposeSectTreaty(c, "azure", "ally", new E.RNG(4300 + i));
    if (c.sectTreaties?.azure === "ally") treatySigned = true;
  }
  assert(treatySigned && c.ownSect.threat === null, "proposeSectTreaty signs alliance and clears rival threat");
  const warBlocked = E.wageSectWar(c, rng, "azure");
  assert(/treaty/i.test(warBlocked.join(" ")), "wageSectWar refuses to attack a treaty-protected sect");
  E.enshrineSoulLantern(c, guest);
  assert(c.soulLanterns.length === 1, "enshrineSoulLantern links a living bond");
  guest.alive = false;
  const insightBefore = c.daoInsight;
  const lanternLines = E.checkSoulLanterns(c);
  assert(lanternLines.length === 1 && c.soulLanterns.length === 0 && c.daoInsight === insightBefore + 12,
    "checkSoulLanterns dims lantern on NPC death and grants +12 Dao Insight");

  // 18. Scripture Fusion & All 12 Tactical Grid Dao Domains
  c.techniques = ["basic_breathing", "nine_yang", "sword_rain"];
  c.customTechs = [];
  const fuseMsgs = E.fuseTechniques(c, rng, "nine_yang", "sword_rain", "Blazing Sword Lotus");
  assert(fuseMsgs.length > 0 && c.customTechs.length === 1 && c.customTechs[0].name === "Blazing Sword Lotus",
    "fuseTechniques creates named composite art");
  assert(Array.isArray(c.customTechs[0].elements) && c.customTechs[0].elements.length === 2, "fused scripture retains both source elements");
  c.daos = D.DAOS.map(d => d[0]);
  c.daoLevels = Object.fromEntries(c.daos.map(k => [k, 3]));
  assert(G.availableDaoDomains(c).length === D.DAOS.length, "all 12 canonical Daos unlock Dao Domains at Realm 5+ with Dao tier 3+");
  for (const domKey of c.daos) {
    const db = G.createGridBattle(c, { enemies: [C.makeEnemy(c, rng, { name: "Test Foe", factor: 0.9 })], map: "ring", noAllies: true }, new E.RNG(4400));
    db.cur = db.player; db.player.acted = false; db.player.qi = db.player.maxQi;
    const res = G.playerDomain(db, domKey);
    assert(res.domain?.key === domKey && db.domainUsed === true, `Canonical Dao Domain ${domKey} activates cleanly on grid`);
  }

  // 19. Ruin Atlas & Ancient Steles
  const clearLines = E.recordRealmClear(c, "pillfurnace");
  assert(c.realmAtlas.pillfurnace === 1 && clearLines.length > 0, "recordRealmClear charts realm and awards stele rubbing");
  E.grantSteleFragment(c, "stele_puppet", 3);
  const arrBefore = c.arraySkill;
  const stLines = E.decipherStele(c, "stele_puppet");
  assert(c.decipheredSteles.includes("stele_puppet") && c.arraySkill >= arrBefore && stLines.length > 0,
    "decipherStele unlocks ancient stele reward");

  // 20. Active Epithet Boons (no double-counting in combat) & Save Migration Backfill
  c.epithets = [{ id: "war_god", text: "War God of the Nine Heavens", tier: 4 }, { id: "pill_sage", text: "Immortal Pill Sovereign", tier: 4 }];
  E.setActiveEpithet(c, "pill_sage");
  const statsPill = C.playerCombatStats(c);
  E.setActiveEpithet(c, "war_god");
  const statsWar = C.playerCombatStats(c);
  assert(E.activeEpithetBoon(c).atk > 0, "War God epithet grants combat atk boon");
  const ratio = statsWar.atk / statsPill.atk;
  assert(ratio > 1.05 && ratio < 1.13, `epithet attack boon applies once without double-stacking (ratio=${ratio.toFixed(3)})`);
  const legacy = { name: "Old", age: 20, maxAge: 80, realm: 1, stage: 0, qi: 0, hp: 50, maxHp: 50, health: 90, happiness: 70, spiritStones: 50, herbs: 5, pills: 0, artifacts: [], techniques: ["basic_breathing"], relationships: [], log: [] };
  E.migrateSave(legacy);
  assert(Array.isArray(legacy.discoveredFlames) && Array.isArray(legacy.gardenPlots) && Array.isArray(legacy.soulLanterns) &&
    legacy.tribulationStance === "standard" && legacy.realmAtlas && legacy.steleFragments,
    "migrateSave backfills all Wave 4 character fields safely");
}

function testWave4NarrativeAndSagas() {
  assert(EVENTS.length >= 346, `expected >= 346 total events, got ${EVENTS.length}`);
  assert(Object.keys(Ev.ARC_META).length >= 24, `expected >= 24 sagas in ARC_META, got ${Object.keys(Ev.ARC_META).length}`);

  const w4Ids = [
    "w4_volcanic_flame_rumor", "w4_furnace_flame_resonance", "w4_rival_alchemist_covet",
    "w4_dew_spirit_blessing", "w4_garden_spirit_thief", "w4_derelict_puppet_workshop",
    "w4_rogue_ironwood_bridge", "w4_bandit_toll_road", "w4_black_market_lantern",
    "w4_escort_guild_gratitude", "w4_drunken_sword_immortal", "w4_moonlit_tea_pavilion",
    "w4_storm_watcher_tips", "w4_tribulation_scar_hum", "w4_rival_sect_envoy",
    "w4_soul_lantern_flicker", "w4_waterfall_element_fusion", "w4_ancient_dao_domain_glimpse",
    "w4_cliffside_stele_rubbing", "w4_ruin_cartographer_trade", "w4_merit_halo_parting_storm",
    "w4_karmic_blood_whispers", "w4_tavern_epithet_ballad", "w4_merit_debt_pilgrim",
    "dlg_w4_flame_keeper", "dlg_w4_puppet_automaton", "dlg_w4_merit_arbiter",
    "heavenly_fire_start", "heavenly_fire_trial", "heavenly_fire_climax",
    "puppet_legacy_start", "puppet_legacy_trial", "puppet_legacy_climax",
    "immortal_court_start", "immortal_court_trial", "immortal_court_climax",
  ];
  const makeBaseChar = seed => {
    const rng = new E.RNG(seed);
    const c = L.bornCharacter(rng, "Cloud Walker", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 6; c.age = 130; c.spiritStones = 8000; c.herbs = 120;
    c.soul = 85; c.constitution = 85; c.charm = 80; c.arraySkill = 75; c.alchemySkill = 75;
    c.abode = 4; c.abodeLocation = c.location; c.karma = 100; c.sectKey = "azure";
    c.daos = ["sword", "flame"]; c.daoLevels = { sword: 3, flame: 3 };
    c.flame = "azure_lotus"; c.discoveredFlames = ["azure_lotus"];
    c.gardenPlots = [{ seedKey: "spirit_grass", plantedAge: 129, matureAge: 132, ready: false }];
    c.puppet = { tier: 2, name: "Ironwood Sentinel", hp: 500, maxHp: 500, power: 150, damaged: false };
    c.caravan = { fromId: c.location, toId: (c.location + 1) % c.world.locations.length, reward: 120, goods: "spirit herbs", hopsLeft: 2, ambushed: false };
    c.activeBrew = { key: "cloud_tea", untilAge: 135 };
    c.epithets = [{ id: "war_god", text: "War God", tier: 4 }];
    c.soulLanterns = [{ nid: 1, name: "Lin", role: "companion", litAge: 125 }];
    c.techniques = ["basic_breathing", "nine_yang", "sword_rain"];
    return { c, rng };
  };
  const makeAdap = c => ({
    happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + n)); },
    heal: n => { c.health = Math.max(0, Math.min(100, (c.health || 85) + n)); },
    wound: n => { c.health = Math.max(1, Math.min(100, (c.health || 85) - Math.abs(n))); },
    stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); },
    karma: n => { c.karma += n; }, qi: () => {}, note: () => {}, power: () => E.power(c),
    fight: () => ["You triumph over your opponent!"], giveArtifact: () => ["Relic."], learnTech: () => "Art",
    meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 40, alive: true, power: 100 }, opts); c.relationships.push(n); return n; },
    kin: () => c.relationships[0] || null, kinAdjust: () => {}, nemesis: () => null,
    makeNemesis: () => ({ name: "Foe", role: "nemesis", alive: true, power: 100 }),
    marry: () => ["Wed."], spouses: () => [], lovers: () => [],
  });
  const walkChoices = (choices, evId, seedBase) => {
    for (let i = 0; i < choices.length; i++) {
      const ch = choices[i];
      if (ch.next) {
        assert(typeof ch.next === "object" && Array.isArray(ch.next.choices), `${evId} branch ${i} has valid dialogue node`);
        walkChoices(ch.next.choices, `${evId}.${i}`, seedBase + i * 17);
      } else if (ch.result) {
        const { c, rng } = makeBaseChar(seedBase + i * 13);
        const out = ch.result(c, rng, makeAdap(c));
        if (out && !Array.isArray(out) && Array.isArray(out.choices)) {
          const text = typeof out.text === "function" ? out.text(c) : (out.text || out.body || out.prompt || "");
          assert(typeof text === "string" && text.length > 0, `${evId} dialogue turn ${i} has non-empty text`);
          walkChoices(out.choices, `${evId}.${i}`, seedBase + i * 29);
        } else {
          assert(Array.isArray(out) && out.length > 0, `${evId} choice ${i} returns non-empty narrative lines`);
        }
        assert(c.health >= 0 && c.health <= 100, `${evId} choice ${i} keeps health on 0-100 scale (got ${c.health})`);
      }
    }
  };
  for (let idx = 0; idx < w4Ids.length; idx++) {
    const id = w4Ids[idx];
    const ev = EVENTS.find(e => e.id === id);
    assert(ev, `Wave 4 event ${id} exists in EVENTS`);
    assert(Assets.EVENT_SPLASH_MAP[id], `Wave 4 event ${id} has explicit splash mapping`);
    walkChoices(ev.choices, id, 5000 + idx * 101);
  }

  // Verify all 3 Wave 4 sagas progress cleanly start -> trial -> climax -> stage 99
  for (const arcId of ["heavenly_fire", "puppet_legacy", "immortal_court"]) {
    assert(Ev.ARC_META[arcId], `Wave 4 saga ${arcId} registered in ARC_META`);
    const { c, rng } = makeBaseChar(6000 + arcId.length * 19);
    const A = makeAdap(c);
    const startEv = EVENTS.find(e => e.id === `${arcId}_start`);
    const trialEv = EVENTS.find(e => e.id === `${arcId}_trial`);
    const climaxEv = EVENTS.find(e => e.id === `${arcId}_climax`);
    const pick = ev => ev.choices.find(ch => !ch.cond || ch.cond(c));
    pick(startEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 1, `${arcId} advances to stage 1`);
    c.age += 6;
    assert(trialEv.cond(c), `${arcId}_trial eligible after years`);
    pick(trialEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 2, `${arcId} advances to stage 2`);
    c.age += 6;
    assert(climaxEv.cond(c), `${arcId}_climax eligible after years`);
    pick(climaxEv).result(c, rng, A);
    assert(Ev.arcStage(c, arcId) === 99, `${arcId} resolves to stage 99`);
  }

  // Verify all 19 new bespoke WebP artworks exist on disk and are precached in sw.js
  const swText = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  const newWebps = [
    "events/ev_beast_tide.webp", "events/ev_formation_array.webp", "events/ev_artifact_forge.webp",
    "events/ev_tianji_pavilion.webp", "events/ev_dao_debate.webp",
    "events/saga_heavenly_fire.webp", "events/saga_puppet_legacy.webp", "events/saga_immortal_court.webp",
    "deeds/deed_array.webp", "deeds/deed_forge_artifact.webp", "deeds/deed_clan.webp",
    "deeds/deed_spirit_field.webp", "deeds/deed_caravan.webp",
    "items/array_flag.webp", "items/beast_core.webp", "items/specialty_ore.webp",
    "items/spirit_wine.webp", "items/puppet_core.webp", "items/soul_lantern.webp",
  ];
  for (const rel of newWebps) {
    const fileUrl = new URL(`../web/assets/${rel}`, import.meta.url);
    assert(existsSync(fileUrl), `bespoke artwork exists: web/assets/${rel}`);
    assert(swText.includes(`./assets/${rel}`), `sw.js precaches ./assets/${rel}`);
  }
}

function testWave4ReviewFixes() {
  const rng = new E.RNG(7070);
  const c = L.bornCharacter(rng, "Verifier", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 6; c.age = 120; c.spiritStones = 10000; c.herbs = 150;
  c.soul = 90; c.constitution = 90; c.charm = 90; c.arraySkill = 80; c.abode = 4; c.abodeLocation = c.location;
  E.recomputeMaxHp(c);

  // 1. All 12 canonical D.DAOS keys map 1-to-1 into D.DAO_DOMAINS
  const canonDaos = D.DAOS.map(d => d[0]);
  assert(canonDaos.length === 12 && canonDaos.every(k => D.DAO_DOMAINS[k]?.key === k),
    "all 12 canonical Daos have matching DAO_DOMAINS entries");

  // 2. Rival envoy truce cancels active ownSect threat and lapseOwnSectThreat honors treaties
  c.ownSect = { name: "Jade Peak", founded: 100, prestige: 200, members: 20, alignment: "righteous", threat: { key: "azure", since: 115 }, conquered: [] };
  E.grantSectTreaty(c, "azure", "truce");
  assert(c.ownSect.threat === null && c.sectTreaties.azure === "truce", "grantSectTreaty cancels matching ownSect threat");
  c.ownSect.threat = { key: "azure", since: 115 };
  const lapse = E.lapseOwnSectThreat(c, rng);
  assert(c.ownSect.threat === null && c.ownSect.members === 20 && lapse?.length > 0, "lapseOwnSectThreat honors treaty instead of sacking halls");

  // 3. Anchor Battle Array is reserved immediately at makeTribulation (cannot double-spend inside fight)
  c.battleArrays = { nine_palace: 1 };
  E.setTribulationStance(c, "array_anchor");
  const trib = C.makeTribulation(c, rng);
  assert(c.battleArrays.nine_palace === 0 && trib.tribulationStance === "array_anchor",
    "makeTribulation consumes anchoring Battle Array immediately");
  const settleLines = C.resolveTribulationOutcome(c, "win", 0.7, rng, false, trib.tribulationStance);
  assert(c.tribulationStance === "standard" && settleLines.some(l => /anchoring formation/i.test(l)),
    "resolveTribulationOutcome settles recorded anchor stance cleanly without double-spending");

  // 4. Thunder Quench & scar event respect REFINE_MAX (+6) and Weapon Spirit Lv10 cap
  c.artifacts.push("jade_pendant");
  c.natalTreasure = "jade_pendant";
  c.refinement = { jade_pendant: E.REFINE_MAX };
  c.weaponSpirit = { name: "Qingfeng", temperament: "fierce", level: 10, mood: 80 };
  E.setTribulationStance(c, "thunder_quench");
  const qLines = E.consumeTribulationStance(c, true, rng, "thunder_quench");
  assert(E.refineLevel(c, "jade_pendant") === E.REFINE_MAX && c.weaponSpirit.level === 10 && qLines.length > 0,
    "Thunder Quench respects +6 refinement and Lv10 Weapon Spirit caps");
  const scarEv = EVENTS.find(e => e.id === "w4_tribulation_scar_hum");
  c.natalTreasure = null;
  assert(!scarEv.choices[1].cond(c), "w4_tribulation_scar_hum Thunder Quench choice requires a bound Natal Treasure");

  // 5. Fused multi-element previewSkill matches multi-element averaged multiplier
  const fused = { id: "fuse_test", name: "Frostfire", dmg: 0.9, qi: 10, element: "Fire", elements: ["Fire", "Ice"], range: 2 };
  const fireFoe = C.makeEnemy(c, rng, { name: "Wood Foe", element: "Wood", factor: 0.7 });
  const B = G.createGridBattle(c, { enemies: [fireFoe], map: "ring", noAllies: true }, new E.RNG(7100));
  const fUnit = B.units.find(u => u.side === "enemy");
  B.player.x = 2; B.player.y = 2; fUnit.x = 3; fUnit.y = 2; fUnit.element = "Wood";
  B.cur = B.player;
  const pv = G.previewSkill(B, fused, fUnit.x, fUnit.y);
  const expectedAvg = (C.elementMult("Fire", "Wood") + C.elementMult("Ice", "Wood")) / 2;
  assert(pv.targets.length === 1 && Math.abs(pv.targets[0].elementMult - expectedAvg) < 0.01,
    `fused previewSkill averages all elements (got ${pv.targets[0]?.elementMult?.toFixed(3)}, expected ${expectedAvg.toFixed(3)})`);

  // 6. Beast Sovereign boon boosts beastPower without inflating player's own atk
  c.beast = { name: "Azure Wolf", species: "Frost Wolf", alive: true, power: 100, rank: 2, bond: 60, exp: 0, element: "Ice" };
  c.epithets = [{ id: "beastmaster", text: "Beast Sovereign", tier: 4 }, { id: "pill_adept", text: "Pill Adept", tier: 2 }];
  E.setActiveEpithet(c, "pill_adept");
  const bpBase = E.beastPower(c), atkBase = C.playerCombatStats(c).atk;
  E.setActiveEpithet(c, "beastmaster");
  const bpBoost = E.beastPower(c), atkBoost = C.playerCombatStats(c).atk;
  assert(Math.abs(bpBoost - bpBase * 1.12) < 0.01 && Math.abs(atkBoost - atkBase) < 0.5,
    `beastmaster boon boosts beastPower (+12%) without inflating player atk (bp ${bpBase}->${bpBoost}, atk ${atkBase.toFixed(1)}->${atkBoost.toFixed(1)})`);

  // 7. Casting Dao Domain when caster is last in initiative order pulses ONCE (not twice!)
  c.daos = ["flame"]; c.daoLevels = { flame: 3 };
  const foe2 = C.makeEnemy(c, rng, { name: "Durable Foe", factor: 1.0, hpMult: 8 });
  const B2 = G.createGridBattle(c, { enemies: [foe2], map: "ring", noAllies: true }, new E.RNG(7200));
  const e2 = B2.units.find(u => u.side === "enemy");
  e2.hp = e2.maxHp = 100000;
  B2.order = [e2, B2.player]; B2.idx = 1; B2.cur = B2.player; B2.player.acted = false; B2.player.qi = B2.player.maxQi;
  const domRes = G.playerDomain(B2, "flame");
  const strikeLines = domRes.lines.filter(l => /Scorching Heaven Domain strikes/i.test(l));
  assert(strikeLines.length === 1, `last-in-order Dao Domain pulses once on cast, not twice (got ${strikeLines.length})`);

  // 8. P3 fixes: storm watcher anchor succeeds on bare state, soul lantern cond requires lit lantern,
  //    blood_ginseng grants tempering, caravan never lowers favor from 10->7, Battle Puppet gets combat-scale HP
  const bare = L.bornCharacter(new E.RNG(7300), "Bare", null, { rootKey: "heavenly" });
  bare.awakened = true; bare.realm = 4; bare.battleArrays = {}; bare.abodeWard = null;
  const stormEv = EVENTS.find(e => e.id === "w4_storm_watcher_tips");
  stormEv.choices[0].result(bare, new E.RNG(7301), { heal:()=>{}, karma:()=>{}, stones:()=>{} });
  assert(E.tribulationStanceEffect(bare).key === "array_anchor", "w4_storm_watcher_tips equips working array_anchor even without prior arrays");

  const lanternEv = EVENTS.find(e => e.id === "w4_soul_lantern_flicker");
  bare.soulLanterns = [];
  bare.relationships = [{ name: "Companion", role: "companion", alive: true, nid: 99 }];
  assert(!lanternEv.cond(bare), "w4_soul_lantern_flicker does not fire when no Life-Soul Lantern is lit");

  c.temper = 0; c.gardenPlots = [{ seedKey: "blood_ginseng", plantedAge: 110, matureAge: 115, ready: true }];
  E.harvestPlot(c, 0);
  assert(c.temper > 0, "harvesting Blood-Marrow Ginseng advances body tempering");

  const mktLocs = c.world.locations.filter(l => W.typeOf(l).market);
  if (mktLocs.length >= 2) {
    c.merchantFavor = { [mktLocs[0].id]: 10, [mktLocs[1].id]: 10 };
    c.location = mktLocs[1].id; W.syncLocation(c);
    c.caravan = { fromId: mktLocs[0].id, toId: mktLocs[1].id, reward: 50, goods: "spirit herbs", hopsLeft: 1, ambushed: false };
    E.tickCaravanTravel(c, rng);
    assert(c.merchantFavor[mktLocs[1].id] === 10, `caravan delivery preserves max favor 10 (got ${c.merchantFavor[mktLocs[1].id]})`);
  }

  E.grantSpecialty(c, "beast_core", 5); E.grantSpecialty(c, "cloud_jade", 2);
  c.puppet = null;
  E.craftPuppet(c, 2);
  const B3 = G.createGridBattle(c, { enemies: [C.makeEnemy(c, rng, { name: "Foe", factor: 0.8 })], map: "wilds" }, new E.RNG(7400));
  const pupU = B3.units.find(u => u.kind === "puppet");
  assert(pupU && pupU.maxHp >= B3.player.maxHp * 0.8, "Battle Puppet scales to combat-grade HP on tactical grid");
}

function testWave5LivingWorldSystems() {
  Meta.clearWorldLegacy();
  const rng = new E.RNG(5050);
  const c = L.bornCharacter(rng, "World Shaper", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 6; c.age = 140; c.spiritStones = 25000; c.herbs = 300;
  c.soul = 90; c.constitution = 90; c.charm = 90; c.arraySkill = 85; c.karma = 100;
  c.daos = ["sword", "flame"]; c.daoLevels = { sword: 3, flame: 3 };
  c.abode = 4;
  const locs = c.world.locations;
  const startLoc = locs[0];
  c.location = startLoc.id;
  c.abodeLocation = locs[1].id;
  W.syncLocation(c);

  // 21. Spirit-Vein Geomancy (nourish, relocate, drain)
  startLoc.vein = 2; locs[1].vein = 2;
  const spForBiome = D.specialtiesForBiome(startLoc.biome).find(s => s.key !== "beast_core");
  E.grantSpecialty(c, spForBiome.key, 3);
  E.nourishSpiritVein(c, startLoc.id, rng);
  assert(startLoc.vein === 3 && E.regionalSentiment(c, startLoc.id).score > 0, "nourishSpiritVein upgrades vein and raises regional sentiment");
  E.relocateSpiritVein(c, startLoc.id);
  assert(startLoc.vein === 2 && locs[1].vein === 3, "relocateSpiritVein transfers 1 vein grade to Cave Abode");
  withMethod(c);   // siphoned vein qi needs a breathing method (功法) to be drawn in
  const qiBeforeDrain = c.qi, karmaBeforeDrain = c.karma;
  E.drainSpiritVein(c, startLoc.id);
  assert(startLoc.vein === 1 && c.qi > qiBeforeDrain && c.karma < karmaBeforeDrain, "drainSpiritVein siphons qi at karmic and vein cost");

  // 22. Autonomous Roaming NPCs & Sponsor Settlement
  const settle = locs.find(l => W.typeOf(l).settle);
  const prospBefore = settle.prosperity ?? 50;
  const spMsgs = E.sponsorSettlement(c, settle.id);
  assert((settle.prosperity ?? 0) > prospBefore && spMsgs.length > 0, "sponsorSettlement boosts prosperity and draws wandering NPCs");
  c.age++;
  const moved = E.tickRoamingNpcs(c, rng);
  assert(typeof moved === "number" && moved >= 0, "tickRoamingNpcs runs cleanly per year");

  // 23. Living Market Supply/Demand & Direct Trade Route
  E.ensureMarketDemand(c);
  E.shiftMarketDemand(c, "cloud_jade", 0.25);
  assert(E.marketDemandMult(c, "cloud_jade") > 1.2, "shiftMarketDemand shifts specialty demand multiplier");
  const farNode = locs.find(l => l.id !== startLoc.id && !(startLoc.links || []).includes(l.id) &&
    (() => { const p = W.path(c, startLoc.id, l.id, { roadsOnly: true }); return p && p.length >= 3 && p.length <= 4; })());
  assert(farNode, "found an unconnected node 2-3 road hops away");
  E.openTradeRoute(c, startLoc.id, farNode.id);
  assert(startLoc.links.includes(farNode.id) && farNode.links.includes(startLoc.id), "openTradeRoute links two nodes bidirectionally");

  // 24. Regional Calamities (spawn, pagoda protection, quell, exploit)
  const calNode = locs[2], pagodaNode = locs[3];
  E.grantSpecialty(c, "abyss_iron", 2);
  E.buildLandmark(c, pagodaNode.id, "seal_pagoda");
  assert(W.isProtectedByPagoda(c, pagodaNode.id), "Demon-Sealing Pagoda shields its node and neighbors");
  c.world.calamities = [{ key: "drought_plague", locId: calNode.id, locations: [calNode.id], startAge: c.age, endAge: c.age + 4 }];
  assert(E.calamityAtLoc(c, calNode.id)?.key === "drought_plague", "calamityAtLoc detects active calamity");
  const exLines = E.exploitCalamity(c, calNode.id, rng);
  assert(exLines.length > 0 && E.calamityAtLoc(c, calNode.id), "exploitCalamity harvests chaos once per year");
  const qLines = E.quellCalamity(c, calNode.id, rng);
  assert(qLines.length > 0 && !E.calamityAtLoc(c, calNode.id), "quellCalamity clears active calamity and restores land");

  // 25. Public Dao Lecture
  c.location = settle.id; W.syncLocation(c);
  const insightBefore = c.daoInsight;
  const lecLines = E.holdDaoLecture(c, rng);
  assert(lecLines.length > 0 && c.daoInsight > insightBefore && c.lastDaoLectureAge === c.age, "holdDaoLecture enlightens locals and grants Dao Insight");

  // 26. Living Sect Politics (incite, mediate, restore fallen)
  c.ownSect = { name: "Heavenly Axis Sect", founded: 100, prestige: 300, members: 25, alignment: "righteous", threat: null, conquered: [] };
  const sw = E.ensureSectWorld(c);
  sw.azure.rel.cloudmist = sw.cloudmist.rel.azure = "neutral";
  sw.azure.broken = 0; sw.cloudmist.broken = 0;
  c.intel = { realmOmen: null, breakOmen: false, exposedSect: "azure", trackedNid: null };
  E.inciteSectWar(c, "azure", "cloudmist", rng);
  assert(E.sectRelOf(c, "azure", "cloudmist") === "war", "inciteSectWar sparks war using Pavilion intel");
  E.mediateSectWar(c, "azure", "cloudmist", rng);
  assert(E.sectRelOf(c, "azure", "cloudmist") !== "war", "mediateSectWar brokers truce and ends active war");
  sw.frostpalace.broken = 8;
  E.restoreFallenSect(c, "frostpalace");
  assert(sw.frostpalace.broken === 0 && c.sectTreaties.frostpalace === "ally", "restoreFallenSect rebuilds shattered sect as sworn ally");

  // 27. Regional Sentiment & Dread Tribute
  settle.sentiment = -60;
  const stBeforeTrib = c.spiritStones;
  E.collectDreadTribute(c, settle.id);
  assert(c.spiritStones > stBeforeTrib && c.lastDreadTributeAge === c.age, "collectDreadTribute extorts stones/herbs when feared");

  // 28. World Era Steering Ritual
  c.era = "drought"; c.karma = 120;
  E.performEraRitual(c, "abundance_rite", rng);
  E.performEraRitual(c, "abundance_rite", rng);
  E.performEraRitual(c, "abundance_rite", rng);
  assert(c.era === "abundance", `performEraRitual accumulates momentum and shifts World Era (era=${c.era})`);

  // 29. World Landmarks (Teleportation Array 1-hop pathing, Grand Spirit Emporium, yearly dividends)
  const tpA = locs[4], tpB = locs[locs.length - 1];
  tpA.landmark = null; tpB.landmark = null;
  E.grantSpecialty(c, "starfall_ore", 3);
  E.buildLandmark(c, tpA.id, "teleport_array");
  E.buildLandmark(c, tpB.id, "teleport_array");
  const tpPath = W.path(c, tpA.id, tpB.id);
  assert(tpPath && tpPath.length === 2, `Teleportation Arrays connect across the realm in 1 hop (got length ${tpPath?.length})`);
  const wildNode = locs.find(l => !W.locMarket(l) && !l.landmark);
  if (wildNode) {
    E.grantSpecialty(c, "azure_silk", 2);
    E.buildLandmark(c, wildNode.id, "spirit_market");
    assert(W.locMarket(wildNode) === true, "Grand Spirit Emporium upgrades non-market node into a live market hub");
  }
  c.age++;
  const lmTick = E.tickLandmarks(c);
  assert(lmTick.length > 0, "tickLandmarks yields yearly dividends");

  // 30. Generational World Persistence across new life + migrateSave backfill
  assert(Meta.listWorldLegacy().length > 0, "world-shaping landmarks/veins persist to Meta world legacy");
  const freshChar = L.bornCharacter(new E.RNG(5999), "Heir of Ages", null, { rootKey: "heavenly" });
  assert(freshChar.world.locations.some(l => l.landmark?.legacy), "fresh life inherits past-era landmarks via seedWorldLegacy");
  Meta.clearWorldLegacy();
  const legacy = { name: "Old", age: 20, maxAge: 80, realm: 1, stage: 0, qi: 0, hp: 50, maxHp: 50, health: 90, happiness: 70, spiritStones: 50, herbs: 5, pills: 0, artifacts: [], techniques: ["basic_breathing"], relationships: [], log: [] };
  E.migrateSave(legacy);
  assert(Array.isArray(legacy.world.calamities) && Array.isArray(legacy.world.rumors) && legacy.world.marketDemand && legacy.world.eraMomentum,
    "migrateSave backfills Wave 5 living world fields");
}

function testWave5NarrativeAndArt() {
  assert(EVENTS.length >= 379, `expected >= 379 total events, got ${EVENTS.length}`);
  assert(Object.keys(Ev.ARC_META).length >= 26, `expected >= 26 sagas in ARC_META, got ${Object.keys(Ev.ARC_META).length}`);

  const w5Ids = [
    "w5_dry_spring_petition", "w5_vein_poacher_confrontation", "w5_ancient_dragon_vein_pulse",
    "w5_migrating_prodigy_caravan", "w5_refugee_camp_crossroads", "w5_specialty_shortage_boom",
    "w5_mountain_pass_roadbuilders", "w5_merchant_guild_charter", "w5_abyssal_miasma_omen",
    "w5_plague_apothecary_vigil", "w5_volcanic_ash_sky", "w5_market_square_debate",
    "w5_young_listener_epiphany", "w5_warring_sect_envoys", "w5_fallen_sect_survivors",
    "w5_border_skirmish_truce", "w5_tavern_song_of_your_deeds", "w5_terrified_village_tribute",
    "w5_righteous_inspector_audit", "w5_celestial_omen_altar", "w5_blood_moon_cultists",
    "w5_teleport_gate_pilgrims", "w5_academy_scholars_discovery", "w5_ancient_monument_inscription",
    "dlg_w5_geomancer", "dlg_w5_calamity_refugee", "dlg_w5_wandering_chronicler",
    "world_shaper_start", "world_shaper_trial", "world_shaper_climax",
    "calamity_tide_start", "calamity_tide_trial", "calamity_tide_climax",
  ];
  const makeChar = seed => {
    const rng = new E.RNG(seed);
    const c = L.bornCharacter(rng, "Realm Shaper", null, { rootKey: "heavenly" });
    c.awakened = true; c.realm = 6; c.age = 135; c.spiritStones = 10000; c.herbs = 150;
    c.soul = 88; c.constitution = 88; c.charm = 85; c.arraySkill = 80; c.alchemySkill = 75;
    c.abode = 4; c.abodeLocation = c.location; c.karma = 60; c.sectKey = "azure";
    c.daos = ["sword", "flame"]; c.daoLevels = { sword: 3, flame: 3 };
    c.world.calamities = [{ key: "abyssal_rift", locId: c.location, locations: [c.location], startAge: 134, endAge: 140 }];
    c.world.locations[c.location].landmark = { key: "dao_academy", builderName: c.name, builtAge: 130 };
    c.world.locations[c.location].sentiment = 40;
    return { c, rng };
  };
  const makeAdap = c => ({
    happy: n => { c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + n)); },
    heal: n => { c.health = Math.max(0, Math.min(100, (c.health || 85) + n)); },
    wound: n => { c.health = Math.max(1, Math.min(100, (c.health || 85) - Math.abs(n))); },
    stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); },
    karma: n => { c.karma += n; }, qi: () => {}, note: () => {}, power: () => E.power(c),
    fight: () => ["You triumph over your opponent!"], giveArtifact: () => ["Relic."], learnTech: () => "Art",
    meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 40, alive: true, power: 100 }, opts); c.relationships.push(n); return n; },
    kin: () => c.relationships[0] || null, kinAdjust: () => {}, nemesis: () => null,
    makeNemesis: () => ({ name: "Foe", role: "nemesis", alive: true, power: 100 }),
    marry: () => ["Wed."], spouses: () => [], lovers: () => [],
  });
  const walk = (choices, evId, seedBase) => {
    for (let i = 0; i < choices.length; i++) {
      const ch = choices[i];
      if (ch.next) {
        walk(ch.next.choices, `${evId}.${i}`, seedBase + i * 17);
      } else if (ch.result) {
        const { c, rng } = makeChar(seedBase + i * 13);
        const out = ch.result(c, rng, makeAdap(c));
        if (out && !Array.isArray(out) && Array.isArray(out.choices)) {
          const text = typeof out.text === "function" ? out.text(c) : (out.text || out.body || out.prompt || "");
          assert(typeof text === "string" && text.length > 0, `${evId} dialogue turn ${i} has non-empty text`);
          walk(out.choices, `${evId}.${i}`, seedBase + i * 29);
        } else {
          assert(Array.isArray(out) && out.length > 0, `${evId} choice ${i} returns non-empty narrative lines`);
        }
        assert(c.health >= 0 && c.health <= 100, `${evId} choice ${i} keeps health on 0-100 scale (got ${c.health})`);
      }
    }
  };
  for (let idx = 0; idx < w5Ids.length; idx++) {
    const id = w5Ids[idx];
    const ev = EVENTS.find(e => e.id === id);
    assert(ev, `Wave 5 event ${id} exists in EVENTS`);
    assert(Assets.EVENT_SPLASH_MAP[id], `Wave 5 event ${id} has explicit splash mapping`);
    walk(ev.choices, id, 8000 + idx * 101);
  }
  for (const arcId of ["world_shaper", "calamity_tide"]) {
    assert(Ev.ARC_META[arcId], `Wave 5 saga ${arcId} registered in ARC_META`);
    const { c, rng } = makeChar(8800 + arcId.length * 19);
    const A = makeAdap(c);
    const s = EVENTS.find(e => e.id === `${arcId}_start`);
    const t = EVENTS.find(e => e.id === `${arcId}_trial`);
    const x = EVENTS.find(e => e.id === `${arcId}_climax`);
    const pick = ev => ev.choices.find(ch => !ch.cond || ch.cond(c));
    pick(s).result(c, rng, A); assert(Ev.arcStage(c, arcId) === 1, `${arcId} stage 1`);
    c.age += 6; assert(t.cond(c), `${arcId} trial eligible`);
    pick(t).result(c, rng, A); assert(Ev.arcStage(c, arcId) === 2, `${arcId} stage 2`);
    c.age += 6; assert(x.cond(c), `${arcId} climax eligible`);
    pick(x).result(c, rng, A); assert(Ev.arcStage(c, arcId) === 99, `${arcId} resolves to 99`);
  }
  const swText = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  for (const rel of [
    "events/ev_world_calamity.webp", "events/ev_dao_lecture.webp",
    "events/saga_world_shaper.webp", "events/saga_calamity_tide.webp",
    "deeds/deed_spirit_vein.webp", "deeds/deed_teleport_array.webp", "deeds/deed_world_monument.webp",
  ]) {
    assert(existsSync(new URL(`../web/assets/${rel}`, import.meta.url)), `Wave 5 artwork exists: ${rel}`);
    assert(swText.includes(`./assets/${rel}`), `sw.js precaches ./assets/${rel}`);
  }
}

function testWave5ReviewFixes() {
  Meta.clearWorldLegacy();
  const rng = new E.RNG(9090);
  const c = L.bornCharacter(rng, "Audit Sage", null, { rootKey: "heavenly" });
  c.awakened = true; c.realm = 6; c.age = 120; c.spiritStones = 15000; c.herbs = 50;
  c.soul = 88; c.constitution = 88; c.charm = 88; c.arraySkill = 80; c.karma = 80;
  const locs = c.world.locations;
  const A = {
    happy:()=>{}, heal:()=>{}, wound:()=>{}, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    herbs: n => { c.herbs = Math.max(0, c.herbs + n); }, karma: n => { c.karma += n; },
    qi:()=>{}, note:()=>{}, power: () => E.power(c), fight: () => ["You triumph!"],
    giveArtifact:()=>[], learnTech:()=>"", meet:()=>({ name: "X", alive: true }),
    kin:()=>null, kinAdjust:()=>{}, nemesis:()=>null, makeNemesis:()=>null, marry:()=>[], spouses:()=>[], lovers:()=>[],
  };

  // 1. P1: UI has only ONE World Sect Politics block (no undeclared `wars` in Rankboard/Sagas), plus Annals `y` & locMarket
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert((uiSrc.match(/World Sect Politics 宗门博弈/g) || []).length === 1, "World Sect Politics appears strictly once (in openSectsRealm)");
  assert(uiSrc.includes("W.locMarket(loc)") && uiSrc.includes("calamityLocs.has(loc.id)") && uiSrc.includes("rm.y ?? rm.age"),
    "UI fixes applied for locMarket shortcut, calamity Threats filter, and Annals recorded year");

  // 2. P1: Saga landmarks install canonical { key } object enabling 1-hop teleportation + string landmark migration
  const farPair = locs.find(l => l.id !== 0 && W.path(c, 0, l.id, { roadsOnly: true })?.length >= 3);
  locs[0].landmark = null; farPair.landmark = { key: "teleport_array", builderName: "Prior", builtAge: 10 };
  c.location = 0; W.syncLocation(c);
  Ev.arcSet(c, "world_shaper", 2); c.age += 3;
  EVENTS.find(e => e.id === "world_shaper_climax").choices[0].result(c, rng, A);
  assert(locs[0].landmark && typeof locs[0].landmark === "object" && locs[0].landmark.key === "teleport_array",
    "world_shaper_climax awards canonical { key: 'teleport_array' } landmark object");
  assert(W.path(c, 0, farPair.id).length === 2, "saga-awarded teleport_array enables 1-hop travel immediately");
  locs[2].landmark = "dao_academy";
  W.ensureWorld(c, rng);
  assert(locs[2].landmark && typeof locs[2].landmark === "object" && locs[2].landmark.key === "dao_academy",
    "ensureWorld migrates legacy string landmarks to canonical objects");

  // 3. P2: Calamity omen spawns real active calamity; plague vigil charges exactly 10 herbs & ignores remote plagues
  c.location = 4; W.syncLocation(c); c.world.calamities = [];
  EVENTS.find(e => e.id === "w5_abyssal_miasma_omen").choices[2].result(c, rng, A);
  assert(E.calamityAtLoc(c, 4)?.key === "abyssal_rift", "w5_abyssal_miasma_omen spawns canonical active calamity");
  c.world.calamities = [{ id: "remote_plague", key: "drought_plague", locId: 5, locations: [5], startAge: c.age, endAge: c.age + 5 }];
  c.location = 4; c.herbs = 10; c.spiritStones = 0;
  EVENTS.find(e => e.id === "w5_plague_apothecary_vigil").choices[0].result(c, rng, A);
  assert(c.herbs === 0 && E.calamityAtLoc(c, 5)?.key === "drought_plague",
    "plague vigil spends exact 10 herbs without double-charge and does not clear remote calamity");
  c.world.calamities = [{ id: "local_plague", key: "drought_plague", locId: 4, locations: [4], startAge: c.age, endAge: c.age + 5 }];
  c.herbs = 10; c.spiritStones = 0;
  EVENTS.find(e => e.id === "w5_plague_apothecary_vigil").choices[0].result(c, rng, A);
  assert(c.herbs === 0 && !E.calamityAtLoc(c, 4), "plague vigil quells local plague for exact advertised 10 herbs");

  // 4. P2: calamity_tide spawns active calamity and anchors finale pagoda to start site even after traveling
  c.world.calamities = []; locs[6].landmark = null; locs[7].landmark = null;
  c.location = 6; W.syncLocation(c);
  Ev.arcSet(c, "calamity_tide", 0);
  EVENTS.find(e => e.id === "calamity_tide_start").choices[0].result(c, rng, A);
  assert(E.calamityAtLoc(c, 6)?.key === "abyssal_rift", "calamity_tide_start spawns active calamity at anchor site");
  c.location = 7; W.syncLocation(c);
  Ev.arcSet(c, "calamity_tide", 2); c.age += 3;
  EVENTS.find(e => e.id === "calamity_tide_climax").choices[0].result(c, rng, A);
  assert(locs[6].landmark?.key === "seal_pagoda" && !E.calamityAtLoc(c, 6),
    "calamity_tide_climax quells and crowns original anchor site rather than drifting to current location");

  // 5. P2: Narrative era steering and Dao lectures write into canonical world.eraMomentum & lastDaoLectureAge
  c.era = "drought"; c.world.eraMomentum = { era: null, score: 0 };
  EVENTS.find(e => e.id === "w5_celestial_omen_altar").choices[0].result(c, rng, A);
  assert(c.world.eraMomentum.score > 0 || c.era !== "drought", "w5_celestial_omen_altar feeds canonical c.world.eraMomentum");
  c.lastDaoLectureAge = -1;
  EVENTS.find(e => e.id === "w5_market_square_debate").choices[0].result(c, rng, A);
  assert(c.lastDaoLectureAge === c.age, "w5_market_square_debate records lecture via canonical engine helper");

  // 6. P2: Warring sect envoy ends war & grants valid 'ally'; fallen sect survivors requires a fallen sect & 4 herbs
  const sw = E.ensureSectWorld(c);
  sw.azure.rel.cloudmist = sw.cloudmist.rel.azure = "war";
  sw.azure.broken = 0; sw.cloudmist.broken = 0;
  EVENTS.find(e => e.id === "w5_warring_sect_envoys").choices[0].result(c, rng, A);
  assert(E.sectRelOf(c, "azure", "cloudmist") !== "war", "w5_warring_sect_envoys truce ends active war");
  EVENTS.find(e => e.id === "w5_warring_sect_envoys").choices[1].result(c, rng, A);
  assert(Object.values(c.sectTreaties || {}).includes("ally"), "w5_warring_sect_envoys backing uses valid 'ally' treaty key");
  for (const s of D.SECTS) sw[s[0]].broken = 0;
  const fallenEv = EVENTS.find(e => e.id === "w5_fallen_sect_survivors");
  assert(!fallenEv.cond(c), "w5_fallen_sect_survivors does not fire when all sects stand unbroken");
  sw.frostpalace.broken = 5; c.herbs = 0;
  assert(fallenEv.cond(c) && !fallenEv.choices[0].cond(c), "fallen sect herb choice requires 4 herbs");

  // 7. P2: Sponsor settlement never relocates Sect Masters; caravan quotes use roadsOnly; legacy upserts without evicting landmarks
  const sectMaster = (c.world.npcs || []).find(n => n.alive && n.role === "sectmaster");
  const smHome = sectMaster?.home;
  const otherSettle = locs.find(l => l.id !== smHome && W.typeOf(l).settle);
  c.spiritStones = 5000;
  if (otherSettle) E.sponsorSettlement(c, otherSettle.id);
  assert(!sectMaster || sectMaster.home === smHome, "sponsorSettlement never relocates a seated Sect Master");

  // Protected pagoda site does not gain phantom prosperity when quelling
  const pagLoc = locs[8]; pagLoc.landmark = { key: "seal_pagoda", builderName: c.name, builtAge: c.age };
  pagLoc.prosperity = 60;
  c.world.calamities = [{ id: "pag_cal", key: "drought_plague", locId: pagLoc.id, locations: [pagLoc.id], startAge: c.age, endAge: c.age + 4 }];
  E.quellCalamity(c, pagLoc.id, rng, { free: true });
  assert(pagLoc.prosperity === 60, `Pagoda-protected site gains no phantom prosperity on quell (got ${pagLoc.prosperity})`);

  // Meta.recordWorldLegacy upserts repeated vein deeds at one site without evicting a Teleportation Array
  Meta.clearWorldLegacy();
  Meta.recordWorldLegacy({ kind: "landmark", landmarkKey: "teleport_array", biome: "azuredomain", locName: "Star Gate", builderName: "A" });
  for (let i = 0; i < 10; i++) {
    Meta.recordWorldLegacy({ kind: "vein", veinGrade: 4, biome: "azuredomain", locName: "Repeated Peak", builderName: "A" });
  }
  assert(Meta.listWorldLegacy().some(x => x.landmarkKey === "teleport_array"),
    "repeated vein deeds at one site never evict an unrelated Teleportation Array from worldLegacy");
  Meta.clearWorldLegacy();
}

function testWave6CelestialSystems() {
  Meta.clearAscendedImmortals();
  Meta.clearLineageCodices();
  Meta.clearAssemblyChampions();
  const rng = new E.RNG(66001);
  const c = L.bornCharacter(rng, "Starborn Lin", "male", { rootKey: "heavenly", physiqueKey: "astral", bgKey: "scholar" });
  c.awakened = true; c.age = 40; c.realm = 6; c.spiritStones = 6000; c.herbs = 120; c.soul = 95; c.luck = 90; c.daoHeart = 80;
  withMethod(c);
  c.daos = ["sword"]; c.daoLevels = { sword: 3 }; c.techniques = ["azure_sword"];
  c.specialties = { ...(c.specialties || {}), beast_core: 3 };
  W.ensureWorld(c, rng);

  // F31: Constellations & Star-Chart Divination
  const c0 = E.currentConstellation(c);
  assert(c0 && D.CONSTELLATION_BY_KEY[c0.key], "current constellation valid");
  const div = E.divineStarChart(c, rng, "auspice_blade");
  assert(div.ok && E.activeOmen(c)?.key === "auspice_blade", "divination seals active omen");
  assert(!E.divineStarChart(c, rng).ok, "divination limited to once per year");

  // F32: Starfall Crater spawn & harvest
  const sf = E.spawnStarfall(c, c.location, rng);
  assert(sf && W.starfallAt(c, c.location)?.id === sf.id, "starfall spawned at current node");
  const harv = E.harvestStarfall(c, c.location, rng, "core");
  assert(harv.ok && c.starCores >= 1, "harvesting starfall grants Star-Cores");

  // F33: Bloodline Awakening, Tempering & Tactical Bloodline Burst
  const aw = E.awakenBloodline(c, rng, "sword_bone");
  assert(aw.ok && c.bloodline?.key === "sword_bone" && c.bloodline.rank === 1, "bloodline awakened");
  c.starCores += 6;
  for (let i = 0; i < 6 && c.bloodline.purity < 100; i++) assert(E.temperBloodline(c, rng).ok, "bloodline tempers cleanly");
  assert(c.bloodline.rank >= 3, "bloodline rank rises through tempering");

  // F34: Heavenly Vows & Karma Links + Unbroken Blade grid withdrawal enforcement
  assert(E.swearHeavenlyVow(c, "unbroken_blade").ok, "swore Vow of the Unbroken Blade");
  assert(E.swearHeavenlyVow(c, "merciful_hand").ok, "swore second vow");
  assert(!E.swearHeavenlyVow(c, "solitary_peak").ok, "max 2 active vows enforced");
  const kl = E.recordKarmaLink(c, "Elder Mo", "boon", "Saved his disciple");
  assert(kl && E.settleKarmaLink(c, kl.id, rng).ok && kl.settled, "karmic boon settles cleanly");

  // F35: Pocket Grotto expansion + combat suppression
  c.starCores += 4;
  assert(E.expandPocketGrotto(c, rng).ok && c.grotto.tier === 1, "grotto formed tier 1");
  assert(E.grottoBonus(c).suppressPct > 0, "grotto combat suppression active");

  // F36: Dao Companion Dual Cultivation & Resonance Shield
  const mate = { nid: 99101, name: "Su Qingwan", role: "companion", married: true, alive: true, realm: 4, qi: 10, daoHeart: 40, affinity: 85, element: "Water" };
  c.relationships.push(mate);
  c.dualCultResonance[mate.nid] = { rank: 3, age: c.age - 1 };
  const dual = E.dualCultivate(c, mate, rng);
  assert(dual.ok && E.companionResonanceOf(c, mate) === 4, "dual cultivation raises resonance to 4");

  // Tactical Grid Combat integration (Bloodline Burst, Grotto Suppression, Companion Resonance, 4 enemy builders, Unbroken Blade)
  for (const enemy of [C.makeInnerDemonEnemy(c, rng), C.makeAssemblyRivalEnemy(c, 2, rng), C.makeStarfallRivalEnemy(c, rng), C.makeAscensionGuardianEnemy(c, 2, rng)]) {
    assert(enemy && enemy.name && enemy.power > 0, `Wave 6 enemy builder valid (${enemy?.name})`);
  }
  const B = G.createGridBattle(c, { enemies: [C.makeStarfallRivalEnemy(c, rng)], map: "peaks" }, rng);
  assert(B.grottoSuppressed > 0, "Pocket Grotto suppresses foes in grid combat");
  assert(B.player.shield > 0, "Dao Companion Resonance grants opening shield");
  G.advance(B);
  assert(G.canBloodlineBurst(B), "Bloodline Burst available on player turn");
  const hpBeforeBurst = B.player.hp;
  const burstRes = G.playerBloodlineBurst(B);
  assert(burstRes.lines.length > 0 && B.player.hp < hpBeforeBurst && !G.canBloodlineBurst(B), "Bloodline Burst spends HP and is once per battle");
  // Non-spar withdrawal shatters Vow of the Unbroken Blade via finishGridBattle
  G.playerWithdraw(B);
  B.over = true; B.outcome = "flee";
  G.finishGridBattle(B);
  assert(!c.vows.some(v => (typeof v === "string" ? v : v.key) === "unbroken_blade"), "withdrawing shatters Vow of the Unbroken Blade");
  assert(c.brokenVows.some(v => (typeof v === "string" ? v : v.key) === "unbroken_blade") && c.heartDemonHaze > 0, "broken vow adds Heart-Demon Haze");

  // F37: Grand Daoist Assembly
  c.world.assembly = { nextYear: c.age, locId: c.location, locName: W.currentLoc(c).name, active: true, attendedYear: null, championName: null };
  const asmRes = E.competeAssemblyBracket(c, "martial", rng);
  assert(asmRes.ok && asmRes.rounds === 3, "martial assembly bracket returns 3 rounds");
  const asmWin = E.resolveAssemblyVictory(c, "martial", rng);
  assert(asmWin.ok && Meta.listAssemblyChampions().length >= 1, "assembly victory recorded in Meta Roll of Honor");

  // F38: Living Lineage Hall, Codex & Disciple Dispatch
  c.ownSect = { name: "Starfall Pavilion", prestige: 200, members: 12, alignment: "righteous", founded: c.age - 2, library: [] };
  assert(E.setLineageTenet(c, "sword_hall").ok, "lineage tenet adopted");
  const codexRes = E.inscribeLineageCodex(c, "Starfall Sword Sutra", "azure_sword", "sword");
  assert(codexRes.ok && Meta.listLineageCodices().length >= 1, "lineage codex persisted in Meta");
  const disc = { nid: 99102, name: "Chen Fan", role: "disciple", alive: true, realm: 3, affinity: 70 };
  c.relationships.push(disc);
  assert(E.dispatchDisciple(c, disc.nid, "ruin_scout").ok && c.discipleDispatches.length === 1, "disciple dispatched");
  c.age += 1;
  const dispLines = E.tickDiscipleDispatches(c, rng);
  assert(dispLines.length >= 1 && c.discipleDispatches.length === 0, "disciple returns after 1 year");

  // F39: Heart-Demon Crucible & Severing the Three Corpses
  assert(E.prepareInnerDemonCrucible(c, rng).ok, "Inner Demon Crucible opens with broken vow/haze");
  assert(E.resolveInnerDemonVictory(c, rng).ok && c.heartDemonHaze === 0 && c.brokenVows.length === 0, "winning Crucible purges haze & broken vows");
  assert(E.severCorpse(c, "avarice", rng).ok && c.severedCorpses.includes("avarice"), "Corpse of Avarice severed at Realm 6+");

  // F40: Upper Nine Heavens Ascension Gate & Immortal Hall Ancestor Blessing
  c.realm = 9; c.daoHeart = 90; c.heartDemonHaze = 0;
  assert(E.senseUpperHeavens(c).ok, "Mahayana cultivator senses Upper Nine Heavens");
  for (let layer = 1; layer <= 3; layer++) assert(E.resolveAscensionLayer(c, layer, true, rng).ok, `cleared Ascension Layer ${layer}`);
  assert(c.ascensionProgress.ascendedUpper && Meta.listAscendedImmortals().length >= 1, "Ascended Immortal enshrined in Meta Hall");

  // Heir Bloodline inheritance & future-life Ancestor prayer
  const child = { nid: 99103, name: "Lin Xiao", kin: "Son", role: "family", alive: true, born: c.age - 18, geno: { rootKey: "heavenly", physiqueKey: "astral" } };
  c.relationships.push(child);
  const heir = L.succeedAsHeir(c, child, rng);
  assert(heir.bloodline?.key === "sword_bone" && heir.bloodline.rank >= 1, "heir inherits ancestral bloodline");
  const imm = Meta.listAscendedImmortals()[0];
  assert(E.invokeAscendedAncestor(heir, imm.id, rng).ok && heir.ancestorInvoked, "future life can invoke Ascended Ancestor once");
  assert(!E.invokeAscendedAncestor(heir, imm.id, rng).ok, "Ancestor prayer limited to once per life");
}

function testWave6NarrativeAndArt() {
  const w6Events = EVENTS.filter(e => e.id.startsWith("w6_"));
  const w6Dlgs = EVENTS.filter(e => e.id.startsWith("dlg_w6_"));
  assert(w6Events.length >= 28, `expected >= 28 Wave 6 events, got ${w6Events.length}`);
  assert(w6Dlgs.length >= 3, `expected >= 3 Wave 6 dialogues, got ${w6Dlgs.length}`);
  for (const arcKey of ["starfall_destiny", "nine_heavens_ascension"]) {
    assert(Ev.ARC_META[arcKey], `missing Wave 6 saga ARC_META: ${arcKey}`);
    const sp = Assets.eventSplashKey(arcKey);
    assert(sp.startsWith("saga_"), `Wave 6 saga ${arcKey} should map to saga_* splash, got ${sp}`);
  }
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  const newArts = [
    "events/ev_starfall_crater.webp",
    "events/ev_grand_assembly.webp",
    "events/saga_starfall_destiny.webp",
    "events/saga_nine_heavens_ascension.webp",
    "deeds/deed_star_divine.webp",
    "deeds/deed_bloodline_awaken.webp",
    "deeds/deed_pocket_grotto.webp",
    "items/star_core.webp",
  ];
  for (const rel of newArts) {
    const fileUrl = new URL(`../web/assets/${rel}`, import.meta.url);
    assert(existsSync(fileUrl), `missing Wave 6 artwork: ${rel}`);
    assert(swSrc.includes(`./assets/${rel}`), `sw.js missing precache entry for ${rel}`);
  }
}

function testWave6ReviewFixes() {
  Meta.clearAscendedImmortals();
  Meta.clearLineageCodices();
  const rng = new E.RNG(66099);

  // P1-1 & P1-2 & P3-1 & P3-2: ui.js Meta ref, empty Annals Star-Chart, event splash URLs, valid map keys
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(!/\bMeta\./.test(uiSrc), "web/ui.js must use lowercase meta.* (no undefined Meta.*)");
  assert(!/map:\s*["']peaks["']/.test(uiSrc), "web/ui.js must not pass unsupported map: 'peaks'");
  const annalsIdx = uiSrc.indexOf("function openAnnals(");
  const starIdx = uiSrc.indexOf("E.currentConstellation(c)", annalsIdx);
  const earlyRet = uiSrc.indexOf("sheetBack(actWorld); return;", annalsIdx);
  assert(starIdx > annalsIdx && (earlyRet < 0 || starIdx < earlyRet), "openAnnals renders Star-Chart even when chronicle is empty");
  assert(Assets.deedSplashUrl("ev_starfall_crater").includes("/events/ev_starfall_crater.webp"), "deedSplashUrl routes event splash keys to events/");
  assert(Assets.deedSplashUrl("saga_nine_heavens_ascension").includes("/events/saga_nine_heavens_ascension.webp"), "deedSplashUrl routes saga splash keys to events/");

  // P2-4 & P2-5: No double-stacking of celestial atk or Thunder-Shield tribulation softening
  const cAtk = L.bornCharacter(rng, "Probe Lin", "male", { rootKey: "heavenly" });
  cAtk.awakened = true; cAtk.age = 45; cAtk.realm = 5; cAtk.world.constellation = "black_tortoise"; // 0 atkBonus
  const baseStats = C.playerCombatStats(cAtk);
  cAtk.omenSeal = { key: "auspice_blade", age: cAtk.age };
  const bladeStats = C.playerCombatStats(cAtk);
  const atkRatio = bladeStats.atk / baseStats.atk;
  assert(atkRatio > 1.09 && atkRatio < 1.11, `auspice_blade (+10%) must apply once, got ratio ${atkRatio.toFixed(4)}`);
  cAtk.omenSeal = null;
  const baseTrib = C.makeTribulation(cAtk, new E.RNG(11));
  cAtk.omenSeal = { key: "auspice_ward", age: cAtk.age };
  const wardTrib = C.makeTribulation(cAtk, new E.RNG(11));
  const tribRatio = wardTrib.power / baseTrib.power;
  assert(tribRatio > 0.87 && tribRatio < 0.89, `auspice_ward (-12%) must apply once, got ratio ${tribRatio.toFixed(4)}`);

  // P2-3: Friendly spar flee must NOT shatter Vow of the Unbroken Blade
  assert(E.swearHeavenlyVow(cAtk, "unbroken_blade").ok, "swore unbroken_blade");
  E.sparReward(cAtk, rng, "flee");
  assert(cAtk.vows.some(v => v.key === "unbroken_blade") && cAtk.brokenVows.length === 0, "spar flee does not break Unbroken Blade");

  // P2-10: Lineage Codex re-inscription preserves ID and prevents infinite +12 study farming
  cAtk.ownSect = { name: "Jade Star Sect", prestige: 200, members: 10, alignment: "righteous", founded: 40, library: [] };
  cAtk.daos = ["sword"]; cAtk.daoLevels = { sword: 2 }; cAtk.techniques = ["azure_sword"];
  E.setLineageTenet(cAtk, "sword_hall");
  const ins1 = E.inscribeLineageCodex(cAtk, "Jade Sword Canon", "azure_sword", "sword");
  const ins2 = E.inscribeLineageCodex(cAtk, "Jade Sword Canon", "azure_sword", "sword");
  assert(ins1.codex.id === ins2.codex.id, "re-inscribing codex preserves canonical id");
  assert(!E.studyLineageCodex(cAtk, ins1.codex.id).ok, "author cannot repeatedly study own newly inscribed codex");

  // Shared event adapter
  const mkAdap = c => ({
    happy: () => {}, heal: () => {}, wound: () => {}, stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    herbs: n => { c.herbs = Math.max(0, (c.herbs || 0) + n); }, karma: n => { c.karma += n; },
    qi: () => {}, note: () => {}, power: () => E.power(c),
    fight: () => ["You triumph over your opponent!"], giveArtifact: () => [], learnTech: () => "Art",
    meet: (role, opts = {}) => { const n = Object.assign({ name: "Peer", role, affinity: 40, alive: true, power: 100 }, opts); c.relationships.push(n); return n; },
    kin: () => null, kinAdjust: () => {}, nemesis: () => null, makeNemesis: () => ({ name: "Foe", role: "nemesis", alive: true }),
    marry: () => [], spouses: () => [], lovers: () => [],
  });

  // P2-1: Oath-Broker shatters {key, age} vow & adds haze
  const evVow = EVENTS.find(e => e.id === "w6_vow_temptation");
  cAtk.heartDemonHaze = 0;
  evVow.choices[1].result(cAtk, rng, mkAdap(cAtk));
  assert(!cAtk.vows.some(v => v.key === "unbroken_blade") && cAtk.heartDemonHaze >= 20 * E.birthModifiers(cAtk).hazeMult, "w6_vow_temptation breaks vow object & adds haze");

  // P2-2: Dual-cultivation event writes nid-keyed {rank, age} object readable by engine
  const mate = { nid: 77701, name: "Lin Yue", role: "companion", married: true, alive: true, affinity: 80, realm: 4 };
  cAtk.relationships.push(mate);
  const evDual = EVENTS.find(e => e.id === "w6_moonlit_dual_harmony");
  evDual.choices[0].result(cAtk, rng, mkAdap(cAtk));
  assert(E.companionResonanceOf(cAtk, mate) >= 1, "w6_moonlit_dual_harmony updates engine-readable nid resonance");

  // P2-6: nine_heavens_ascension_climax must NOT put Realm 6 / low Dao Heart into Immortal Hall
  const lowC = L.bornCharacter(rng, "Unready Qi", "male", { rootKey: "heavenly" });
  lowC.awakened = true; lowC.age = 80; lowC.realm = 6; lowC.daoHeart = 34; lowC.heartDemonHaze = 10;
  const evAsc = EVENTS.find(e => e.id === "nine_heavens_ascension_climax");
  evAsc.choices[1].result(lowC, rng, mkAdap(lowC));
  assert(!lowC.ascensionProgress?.ascendedUpper && Meta.listAscendedImmortals().length === 0, "Realm 6 cannot bypass Mahayana Gate into Immortal Hall");

  // P2-7: Spatial seed respects grotto minRealm & Tier 4 cap
  const r3 = L.bornCharacter(rng, "Young Seed", "female", { rootKey: "heavenly" });
  r3.awakened = true; r3.age = 25; r3.realm = 3; r3.starCores = 2;
  const evSeed = EVENTS.find(e => e.id === "w6_spatial_seed_find");
  evSeed.choices[0].result(r3, rng, mkAdap(r3));
  assert((r3.grotto?.tier || 0) === 0, "Realm 3 cannot bypass minRealm 4 for Grotto Tier 1");
  r3.realm = 8; r3.grotto = { tier: 4, name: "Sovereign Inner World", essence: 100 };
  assert(!evSeed.choices[1].cond(r3), "Tier 4 grotto cannot be charged Star-Core in w6_spatial_seed_find");

  // P2-8: w6_starfall_descent marks spawned crater harvested so it cannot be double-harvested
  const sfC = L.bornCharacter(rng, "Crater Probe", "male", { rootKey: "heavenly" });
  sfC.awakened = true; sfC.age = 35; sfC.realm = 4; W.ensureWorld(sfC, rng);
  const evSf = EVENTS.find(e => e.id === "w6_starfall_descent");
  evSf.choices[0].result(sfC, rng, mkAdap(sfC));
  assert(W.starfallAt(sfC, sfC.location) === null, "harvesting in w6_starfall_descent marks crater harvested");

  // P2-9: Full 8-debt karma ledger does not evict unresolved debts
  sfC.karmaLinks = Array.from({ length: 8 }, (_, i) => ({ id: `d_${i}`, npcName: `Elder ${i}`, kind: "debt", reason: "owed", age: 30, settled: false }));
  const evDebt = EVENTS.find(e => e.id === "w6_karmic_debt_collector");
  evDebt.choices[1].result(sfC, rng, mkAdap(sfC));
  assert(sfC.karmaLinks.every(k => k.id.startsWith("d_")) && sfC.karmaLinks.length === 8, "full unresolved karma ledger never evicts existing debt");

  // P2-11: w6_sect_hall_pilgrims respects 3-disciple cap
  sfC.relationships = [
    { name: "D1", role: "disciple", alive: true },
    { name: "D2", role: "disciple", alive: true },
    { name: "D3", role: "disciple", alive: true },
  ];
  const evPilg = EVENTS.find(e => e.id === "w6_sect_hall_pilgrims");
  assert(!evPilg.choices[0].cond(sfC), "w6_sect_hall_pilgrims blocks taking a 4th disciple");

  // P2-12 & P2-13: Bloodline purity/rank & HP sync + same-age omen not overwritten
  const blC = L.bornCharacter(rng, "Blood Omen", "female", { rootKey: "heavenly" });
  blC.awakened = true; blC.age = 30; blC.realm = 4;
  E.divineStarChart(blC, rng, "auspice_ward");
  const evObs = EVENTS.find(e => e.id === "w6_star_observatory");
  evObs.choices[0].result(blC, rng, mkAdap(blC));
  assert(blC.omenSeal.key === "auspice_ward", "w6_star_observatory does not overwrite an existing same-age omen");
  const evBl = EVENTS.find(e => e.id === "w6_bloodline_stirring");
  const hpBefore = blC.maxHp;
  evBl.choices[0].result(blC, rng, mkAdap(blC));
  assert(blC.bloodline && blC.bloodline.rank === Math.min(4, 1 + Math.floor(blC.bloodline.purity / 25)), "bloodline rank matches canonical purity formula");
  assert(blC.maxHp >= hpBefore, "maxHp recomputed after bloodline event");
}

function testWave7ArcanaSystems() {
  Meta.clearSamsaraVault();
  Meta.clearAbyssRecord();
  const rng = new E.RNG(77001);
  const c = L.bornCharacter(rng, "Nether Yan", "male", { rootKey: "heavenly", physiqueKey: "swordheart" });
  c.awakened = true; c.age = 45; c.realm = 6; c.spiritStones = 8000; c.herbs = 150; c.soul = 95; c.luck = 90;
  c.alchemySkill = 75; c.arraySkill = 70; c.talismanSkill = 40; c.starCores = 3; c.netherEssence = 8;
  c.specialties = { ...(c.specialties || {}), beast_core: 4, starfall_ore: 2 };
  W.ensureWorld(c, rng);

  // F41: Soul Avatar forge, post, upgrade, yearly tick, guard deployment & dormancy
  assert(E.forgeSoulAvatar(c, "sword_shadow").ok && c.soulAvatar?.key === "sword_shadow", "forged Soul Avatar");
  assert(E.upgradeSoulAvatar(c).ok && c.soulAvatar.tier === 2, "upgraded Soul Avatar to tier 2");
  assert(E.setAvatarPost(c, "guard").ok && c.soulAvatar.post === "guard", "set Soul Avatar post to guard");
  assert(E.tickSoulAvatar(c, rng).ok, "tickSoulAvatar runs cleanly");

  // F42: Spirit-Insect Swarm capture, feed, jade bees tick & active insect
  assert(E.captureSpiritInsect(c, "gold_beetle").ok && c.activeInsectKey === "gold_beetle", "captured Gold-Devouring Beetles");
  assert(E.captureSpiritInsect(c, "jade_bees").ok, "captured Jade-Cloud Spirit Bees");
  assert(E.feedSpiritInsect(c, "gold_beetle", rng).ok && c.spiritInsects[0].exp > 0, "fed Spirit-Insect Swarm");
  const herbsBefore = c.herbs;
  assert(E.tickSpiritInsects(c).ok && c.herbs > herbsBefore, "Jade-Cloud Bees yield yearly herbs");

  // F43: Ancient Pill Formulas & Refining Cauldron
  assert(E.learnAncientFormula(c, "clear_sky_lotus").ok, "learned Clear-Sky Heart-Lotus formula");
  assert(E.upgradeCauldron(c).ok && c.cauldronTier === 1, "upgraded Cauldron to tier 1");
  c.heartDemonHaze = 50;
  const pillRes = E.refineAncientPill(c, "clear_sky_lotus", new E.RNG(12));
  assert(pillRes.messages.length >= 1, "refineAncientPill resolves cleanly");

  // F44: Weapon Intent scaling
  const wiBefore = C.playerCombatStats(c).crit;
  assert(E.gainWeaponIntent(c, 80, "sword").ok && E.weaponIntentInfo(c).tier >= 2, "Weapon Intent advances to Tier 2+");
  assert(C.playerCombatStats(c).crit > wiBefore && C.playerCombatStats(c).weaponExecBonus > 0, "Weapon Intent boosts combat crit & execute");

  // F45: Mystery Relic Appraisal & Consignment
  assert(E.appraiseMysteryRelic(c, "sealed_casket", rng).ok, "appraised Mystery Relic");
  assert(E.consignRelic(c, "specialty", "starfall_ore", rng).ok, "consigned specialty at auction markup");

  // F46: Forbidden Taboo Arts
  assert(E.learnForbiddenArt(c, "burn_lifespan").ok && c.forbiddenArts.includes("burn_lifespan"), "learned Forbidden Taboo Art");

  // F47: Abyssal Chasm 9-floor progression & enemy builder
  const abFloor = E.nextAbyssFloor(c);
  assert(abFloor?.depth === 1 && E.canDelveAbyss(c), "Abyssal Chasm floor 1 accessible");
  const abEnemy = C.makeAbyssalLordEnemy(c, 1, rng);
  assert(abEnemy && abEnemy.name && abEnemy.power > 0, "Abyssal Lord enemy builder valid");
  assert(E.resolveAbyssFloor(c, 1, true, rng).ok && c.abyssDepth === 1 && Meta.bestAbyssDepth().depth === 1, "Abyssal Chasm floor 1 cleared & recorded");

  // F48: Immortal Talisman Engraving
  assert(E.engraveImmortalTalisman(c, "golden_aegis", rng).ok && c.immortalTalismans.golden_aegis === 1, "engraved Golden-Body Aegis Talisman");
  assert(E.engraveImmortalTalisman(c, "spatial_blink", rng).ok && c.immortalTalismans.spatial_blink === 1, "engraved Spatial Blink Talisman");

  // Tactical Grid Combat integration: Avatar Ally, Swarm Strike, Forbidden Art, Immortal Talisman
  const B = G.createGridBattle(c, { enemies: [abEnemy], map: "lair" }, rng);
  assert(B.units.some(u => u.kind === "avatar" && u.side === "ally"), "Soul Avatar deploys as grid ally on guard post");
  G.advance(B);
  assert(G.canSwarmStrike(B), "Spirit-Insect Swarm Strike available");
  assert(G.playerSwarmStrike(B).lines.length > 0 && !G.canSwarmStrike(B), "Swarm Strike fires once per battle");
  assert(G.availableForbiddenArts(B).some(a => a.key === "burn_lifespan"), "Forbidden Art available using c.maxAge");
  const maxAgeBefore = c.maxAge;
  assert(G.playerForbiddenArt(B, "burn_lifespan").lines.length > 0 && c.maxAge < maxAgeBefore, "Forbidden Art burns lifespan & buffs player");
  // Next player turn test Immortal Talisman
  G.endPlayerTurn(B);
  if (!B.over) {
    assert(G.availableImmortalTalismans(c).some(t => t.key === "golden_aegis"), "Immortal Talisman available in battle");
    assert(G.playerImmortalTalisman(B, "golden_aegis").lines.length > 0 && c.immortalTalismans.golden_aegis === 0, "Golden-Body Aegis Talisman consumed & applied");
  }

  // F49: Spirit-Vein Territory Campaign & Tribute
  c.abode = 3; c.abodeLocation = c.location;
  c.ownSect = { name: "Nether Sword Hall", prestige: 200, members: 12, alignment: "neutral", founded: c.age - 1, library: [] };
  const adjId = W.currentLoc(c).links[0];
  const adjLoc = W.locById(c, adjId);
  const guardian = C.makeVeinGuardianEnemy(c, adjLoc, rng);
  assert(guardian && guardian.power > 0, "Vein Guardian enemy builder valid");
  adjLoc.controlSect = null;
  assert(E.claimTerritoryNode(c, adjId).ok && adjLoc.controlSect === "own", "claimed neutral adjacent territory node");
  assert(E.tickTerritoryTribute(c).ok, "territory tribute runs cleanly");

  // F50: Samsara Mirror Vault store & next-life reclaim
  assert(E.storeInSamsaraVault(c, "formula", "clear_sky_lotus").ok && Meta.listSamsaraVault().length === 1, "enshrined formula in Samsara Mirror Vault");
  const rebirth = L.reincarnateLife(c, rng, "Reborn Yan");
  rebirth.awakened = true; rebirth.realm = 3;
  const vaulted = Meta.listSamsaraVault()[0];
  assert(E.claimSamsaraHeirloom(rebirth, vaulted.id).ok && rebirth.ancientFormulas.includes("clear_sky_lotus") && rebirth.samsaraClaimed, "reincarnated soul reclaims vaulted heirloom once per life");
  assert(!E.claimSamsaraHeirloom(rebirth, vaulted.id).ok, "Samsara heirloom claim limited to once per life");
}

function testWave7NarrativeAndArt() {
  const w7Events = EVENTS.filter(e => e.id.startsWith("w7_"));
  const w7Dlgs = EVENTS.filter(e => e.id.startsWith("dlg_w7_"));
  assert(w7Events.length >= 26, `expected >= 26 Wave 7 events, got ${w7Events.length}`);
  assert(w7Dlgs.length >= 3, `expected >= 3 Wave 7 dialogues, got ${w7Dlgs.length}`);
  for (const arcKey of ["abyssal_descent", "avatar_dao"]) {
    assert(Ev.ARC_META[arcKey], `missing Wave 7 saga ARC_META: ${arcKey}`);
    const sp = Assets.eventSplashKey(arcKey);
    assert(sp === `saga_${arcKey}`, `Wave 7 saga ${arcKey} should map to saga_${arcKey}, got ${sp}`);
  }
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  const newArts = [
    "events/ev_soul_avatar.webp",
    "events/ev_spirit_swarm.webp",
    "events/ev_abyssal_chasm.webp",
    "events/ev_relic_appraisal.webp",
    "events/saga_abyssal_descent.webp",
    "events/saga_avatar_dao.webp",
    "deeds/deed_soul_avatar.webp",
    "deeds/deed_abyss_delve.webp",
    "items/spirit_insect.webp",
  ];
  for (const rel of newArts) {
    assert(existsSync(new URL(`../web/assets/${rel}`, import.meta.url)), `missing Wave 7 artwork: ${rel}`);
    assert(swSrc.includes(`./assets/${rel}`), `sw.js missing precache entry for ${rel}`);
  }
}

function testWave7ReviewFixes() {
  Meta.clearSamsaraVault();
  Meta.clearAbyssRecord();
  const rng = new E.RNG(77099);

  // P1 + P2(5): Full Samsara vault refuses 3rd store without destroying oldest; insect preserves rank & XP
  const c = L.bornCharacter(rng, "Vault Probe", "male", { rootKey: "heavenly" });
  c.awakened = true; c.age = 50; c.realm = 6; c.spiritStones = 3000; c.herbs = 80;
  c.ancientFormulas = ["nine_turn_soul", "dragon_tiger_bone", "clear_sky_lotus"];
  c.spiritInsects = [{ key: "gold_beetle", rank: 3, exp: 65 }];
  assert(E.storeInSamsaraVault(c, "formula", "nine_turn_soul").ok, "stored 1st heirloom");
  assert(E.storeInSamsaraVault(c, "insect", "gold_beetle").ok, "stored 2nd heirloom (rank 3 insect)");
  const third = E.storeInSamsaraVault(c, "formula", "clear_sky_lotus");
  assert(!third.ok && c.ancientFormulas.includes("clear_sky_lotus"), "full 2/2 vault refuses 3rd heirloom without removing from owner");
  assert(Meta.listSamsaraVault().some(v => v.key === "nine_turn_soul"), "oldest vaulted heirloom was NOT silently destroyed");
  const reborn = L.reincarnateLife(c, rng, "Reborn Probe");
  reborn.awakened = true; reborn.realm = 3;
  const insVault = Meta.listSamsaraVault().find(v => v.key === "gold_beetle");
  assert(E.claimSamsaraHeirloom(reborn, insVault.id).ok, "claimed vaulted insect");
  assert(reborn.spiritInsects[0].rank === 3 && reborn.spiritInsects[0].exp === 65, "claimed Spirit-Insect preserved exact rank 3 & 65 XP");

  // P2(2): Same-market buy -> consign specialty cannot generate infinite stones & is 1/yr
  W.ensureWorld(c, rng);
  const foreignSpec = D.BIOME_SPECIALTIES.find(sp => sp.biome !== W.biomeKeyOf(W.currentLoc(c)));
  if (foreignSpec) {
    const buyP = E.specialtyPrice(c, foreignSpec.key, false);
    c.specialties = { ...(c.specialties || {}), [foreignSpec.key]: 1 };
    const con1 = E.consignRelic(c, "specialty", foreignSpec.key, new E.RNG(1));
    assert(con1.ok && con1.stones < buyP, `same-market consignment (${con1.stones}) must stay below local buy (${buyP})`);
    c.specialties[foreignSpec.key] = 1;
    assert(!E.consignRelic(c, "specialty", foreignSpec.key, new E.RNG(2)).ok, "consignment limited to once per year");
  }

  // P2(3): Forbidden drain/nuke target helper & UI target phase
  c.forbiddenArts = ["soul_devour", "heaven_sever"];
  const B = G.createGridBattle(c, { enemies: [C.makeAbyssalLordEnemy(c, 1, rng), C.makeAbyssalLordEnemy(c, 1, rng)], map: "lair" }, rng);
  G.advance(B);
  const fTargets = G.forbiddenArtTargets(B, "soul_devour");
  assert(fTargets.length === 2, "forbiddenArtTargets lists both living enemies for targeted selection");
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(uiSrc.includes("B.ui.forbiddenArt = fa.key"), "UI enters target picker before casting drain/nuke Forbidden Arts");

  // P2(4): Abyssal saga climax does not overwrite c.abyssDepth / skip tactical floor 9
  const abC = L.bornCharacter(rng, "Abyss Saga Probe", "female", { rootKey: "heavenly" });
  abC.awakened = true; abC.age = 120; abC.realm = 8; abC.abyssDepth = 8; W.ensureWorld(abC, rng);
  const evAb = EVENTS.find(e => e.id === "abyssal_descent_climax");
  const adap = {
    happy: () => {}, heal: () => {}, stones: () => {}, herbs: () => {}, karma: () => {}, qi: () => {}, note: () => {},
    power: () => E.power(abC), fight: () => ["You triumph over your opponent!"],
  };
  evAb.choices[0].result(abC, new E.RNG(4), adap);
  assert(abC.abyssDepth === 8, "abyssal_descent_climax leaves tactical floor 9 unbeaten until resolved in Abyssal Chasm");

  // P2(6): Legacy map missing a sect seat & control fields restores founder's seat
  const legC = L.bornCharacter(rng, "Legacy Founder", "male", { rootKey: "heavenly" });
  legC.awakened = true; legC.age = 90; legC.realm = 6; legC.abode = 3;
  W.ensureWorld(legC, rng);
  const nonSect = legC.world.locations.find(l => !l.sectKey && l.id !== legC.world.start);
  legC.abodeLocation = nonSect.id;
  legC.ownSect = { name: "Old Gate", prestige: 200, members: 10, alignment: "righteous", founded: 70, library: [] };
  const dropSect = legC.world.locations.find(l => l.sectKey);
  delete dropSect.sectKey;
  for (const l of legC.world.locations) delete l.controlSect;
  W.ensureWorld(legC, rng);
  assert(W.locById(legC, legC.abodeLocation).controlSect === "own", "legacy migration restores founded sect seat even when a missing sect is re-seated");

  // P2(7): Event insect rank progression matches canonical [0, 20, 50, 100, 180] curve
  const insC = L.bornCharacter(rng, "Swarm Curve", "female", { rootKey: "heavenly" });
  insC.awakened = true; insC.age = 35; insC.realm = 4; insC.spiritInsects = [{ key: "gold_beetle", rank: 1, exp: 10 }];
  const evEgg = EVENTS.find(e => e.id === "w7_spirit_insect_egg");
  evEgg.choices[1].result(insC, rng, adap);
  assert(insC.spiritInsects[0].rank >= 2, `event insect exp ${insC.spiritInsects[0].exp} must reach rank 2+ on canonical curve`);

  // P2(8): Avatar dormancy repair requires stones & Nether-Essence / Star-Core (not free)
  c.soulAvatar = { key: "sword_shadow", tier: 1, post: "guard", dormantUntil: c.age + 2 };
  c.spiritStones = 0; c.netherEssence = 0; c.starCores = 0;
  assert(!E.repairSoulAvatar(c).ok && c.soulAvatar.dormantUntil > c.age, "dormant avatar cannot be repaired for free");
  c.spiritStones = 200; c.netherEssence = 1;
  assert(E.repairSoulAvatar(c).ok && c.soulAvatar.dormantUntil === 0 && c.spiritStones === 50 && c.netherEssence === 0, "repairing dormant avatar spends 150 stones & 1 Nether-Essence");

  // P2(9): Tribute festival counts only connected territory nodes
  const tribC = L.bornCharacter(rng, "Connected Probe", "male", { rootKey: "heavenly" });
  tribC.awakened = true; tribC.age = 70; tribC.realm = 5; tribC.abode = 3;
  W.ensureWorld(tribC, rng);
  tribC.abodeLocation = tribC.world.start;
  tribC.ownSect = { name: "Connected Hall", prestige: 200, members: 10, alignment: "righteous", founded: 60, library: [] };
  for (const l of tribC.world.locations) l.controlSect = null;
  W.locById(tribC, tribC.abodeLocation).controlSect = "own";
  const farNode = tribC.world.locations.find(l => l.id !== tribC.abodeLocation && !(W.locById(tribC, tribC.abodeLocation).links || []).includes(l.id));
  if (farNode) farNode.controlSect = "own";
  const evFest = EVENTS.find(e => e.id === "w7_territory_tribute_festival");
  assert(evFest.text(tribC).includes("1 connected Spirit-Vein territory node"), "tribute festival counts connected territory nodes only");

  // P3(1): Tier 3 Sunken Star-Iron Stele rolls Heaven-grade artifact in artifact branch
  const appC = L.bornCharacter(rng, "Appraisal Tier3", "male", { rootKey: "heavenly" });
  appC.awakened = true; appC.age = 40; appC.realm = 5; appC.spiritStones = 500; appC.soul = 0; appC.luck = 0; appC.arraySkill = 0;
  const fakeRng = { randint: () => 20, random: () => 0.5, choice: arr => arr[0] };
  const appRes = E.appraiseMysteryRelic(appC, "sunken_tablet", fakeRng);
  assert(appRes.ok && appRes.reward === "artifact" && appRes.grade === "Heaven", `Tier 3 relic artifact branch rolls Heaven grade, got ${appRes.grade}`);
}

function testConsolidationSynergiesAndNavigation() {
  const rng = new E.RNG(88001);
  const c = L.bornCharacter(rng, "Nexus Lin", "male", { rootKey: "heavenly", physiqueKey: "swordheart" });
  c.awakened = true; c.age = 42; c.realm = 6; c.spiritStones = 6000; c.herbs = 120; withMethod(c);
  c.soul = 70; c.comprehension = 70; c.luck = 60; c.alchemySkill = 30; c.arraySkill = 40;
  c.abode = 3; c.abodeLocation = c.location;
  W.ensureWorld(c, rng);

  // 1. Cauldron Tier, Jade-Cloud Bees & Alchemy-Vessel Avatar boost standard alchemyChance without double-stacking ancient tox
  const cAlch = structuredClone(c);
  cAlch.soul = 30; cAlch.comprehension = 30; cAlch.alchemySkill = 5; cAlch.abode = 0; cAlch.cauldronTier = 0; cAlch.spiritInsects = []; cAlch.soulAvatar = null;
  const recipe = D.PILL_RECIPES.find(r => r[3] <= 0.45) || D.PILL_RECIPES[D.PILL_RECIPES.length - 1];
  const baseAlch = E.alchemySuccess(cAlch, recipe);
  cAlch.cauldronTier = 2;
  const caulAlch = E.alchemySuccess(cAlch, recipe);
  assert(caulAlch > baseAlch + 0.07 && caulAlch < baseAlch + 0.09, `Tier 2 cauldron adds half bonus (+0.08) to standard alchemy (delta ${(caulAlch - baseAlch).toFixed(4)})`);
  E.captureSpiritInsect(cAlch, "jade_bees");
  const beeAlch = E.alchemySuccess(cAlch, recipe);
  assert(beeAlch > caulAlch + 0.035, `Jade-Cloud Spirit Bees add +0.04 to standard alchemy (delta ${(beeAlch - caulAlch).toFixed(4)})`);
  cAlch.soulAvatar = { key: "alchemy_vessel", tier: 2, post: "forage", dormantUntil: 0 };
  const avAlch = E.alchemySuccess(cAlch, recipe);
  assert(avAlch > beeAlch + 0.055, `Active Alchemy-Vessel Avatar adds +0.06 to alchemy (delta ${(avAlch - beeAlch).toFixed(4)})`);

  // Cauldron reduces pillToxicity ONCE with baseline layer order (cauldron before flat flame reduction)
  c.pillToxicity = 0; c.cauldronTier = 2; c.flame = null; // toxReduce = 0.25
  E.addPillToxicity(c, 8);
  assert(Math.abs(c.pillToxicity - 6) < 1e-6, `Tier 2 cauldron reduces 8 tox by 25% once to 6, got ${c.pillToxicity}`);
  c.pillToxicity = 0; c.flame = "earth_core"; // toxReduce: 2
  E.addPillToxicity(c, 8);
  assert(Math.abs(c.pillToxicity - 4) < 1e-6, `Tier 2 cauldron + Earth-Core Flame yields exact 4 tox (8*0.75-2), got ${c.pillToxicity}`);
  c.flame = null;
  // Soul Avatar cultivation bonus applies ONCE (only via celestialModifier on cultivate post, no double-stack)
  c.soulAvatar = { key: "sword_shadow", tier: 2, post: "guard", dormantUntil: 0 };
  const speedGuard = E.cultivationSpeed(c);
  c.soulAvatar.post = "cultivate";
  const speedCult = E.cultivationSpeed(c);
  const avCultRatio = speedCult / speedGuard;
  const expectedAv = 1 + D.AVATAR_BY_KEY.sword_shadow.cultBonus * 2;
  assert(Math.abs(avCultRatio - expectedAv) < 0.03, `Cultivate-post avatar applies once (ratio ${avCultRatio.toFixed(4)} vs ~${expectedAv.toFixed(4)})`);

  // 2. Active forage/alchemy_vessel avatar accelerates tickGarden & Pocket Grotto nurtures beast in beastGrow (single pass, fractional-safe)
  c.gardenPlots = [{ seedKey: D.SPIRIT_SEEDS[0].key, plantedAge: c.age - 1, matureAge: c.age + 4, ready: false }];
  c.grotto = { tier: 2, name: "Jade Grotto", essence: 40 };
  c.beast = { name: "Cloudpaw", species: "Spirit Fox", alive: true, bond: 40, power: 10.1 };
  c.soulAvatar = { key: "alchemy_vessel", tier: 1, post: "forage", dormantUntil: 0 };
  E.tickGarden(c);
  assert(c.gardenPlots[0].matureAge < c.age + 3, `Avatar + Grotto accelerate herb garden (matureAge=${c.gardenPlots[0].matureAge})`);
  assert(c.beast.power === 10.1, `tickGarden does not run a duplicate beast power phase (power=${c.beast.power})`);
  E.beastGrow(c, new E.RNG(12));
  assert(c.beast.bond === 43 && c.beast.power > 10.1, `beastGrow applies Tier 2 Grotto bond (+3) and strictly increases fractional power (bond=${c.beast.bond}, power=${c.beast.power})`);

  // 3. Regional Sentiment discounts/marks up market prices via marketMult
  const loc = W.currentLoc(c);
  loc.sentiment = 0;
  const basePrice = E.pricePill(c, recipe[0]);
  loc.sentiment = 60;
  const lovedPrice = E.pricePill(c, recipe[0]);
  loc.sentiment = -60;
  const hatedPrice = E.pricePill(c, recipe[0]);
  assert(lovedPrice < basePrice && hatedPrice > basePrice, `Regional sentiment shifts pill price (loved=${lovedPrice} < base=${basePrice} < hated=${hatedPrice})`);
  loc.sentiment = 0;

  // 4. Talisman Mastery feeds into and grows from standard inscribeTalisman
  c.talismanSkill = 0; c.herbs = 50;
  E.inscribeTalisman(c, D.TALISMAN_ORDER[0], new E.RNG(1));
  assert(c.talismanSkill >= 1, `Standard talisman inscription raises talismanSkill (got ${c.talismanSkill})`);

  // 5. Weapon Intent organically grows from trainTechnique, sparReward, and finishGridBattle win
  c.weaponIntent = { style: null, exp: 0 };
  L.trainTechnique(c, new E.RNG(2), c.techniques[0]);
  const expAfterTrain = c.weaponIntent.exp;
  assert(expAfterTrain >= 4 && c.weaponIntent.style, `trainTechnique grows Weapon Intent (exp=${expAfterTrain}, style=${c.weaponIntent.style})`);
  E.sparReward(c, new E.RNG(3), "win");
  assert(c.weaponIntent.exp > expAfterTrain, `sparReward grows Weapon Intent (${expAfterTrain} -> ${c.weaponIntent.exp})`);
  const expBeforeSkip = c.weaponIntent.exp;
  E.sparReward(c, new E.RNG(3), "win", { skipWeaponIntent: true });
  assert(c.weaponIntent.exp === expBeforeSkip, "sparReward skips Weapon Intent when skipWeaponIntent is set (no Arena double-award)");
  const expBeforeGrid = c.weaponIntent.exp;
  const B = G.createGridBattle(c, { enemies: [{ name: "Bandit", power: 10, hp: 10, maxHp: 10, atk: 5, def: 1, realm: 1 }], map: "ring" }, new E.RNG(4));
  const foe = B.units.find(u => u.side === "enemy");
  B.over = true; B.outcome = "win"; foe.alive = false; foe.hp = 0;
  G.finishGridBattle(B);
  assert(c.weaponIntent.exp >= expBeforeGrid + 5, `finishGridBattle win grows Weapon Intent (${expBeforeGrid} -> ${c.weaponIntent.exp})`);

  // 6. Pocket Grotto boosts secludeInAbode intensity
  const cNoGrotto = structuredClone(c); cNoGrotto.grotto = { tier: 0, name: null, essence: 0 }; cNoGrotto.qi = 0;
  const cWithGrotto = structuredClone(c); cWithGrotto.grotto = { tier: 3, name: "Starlight Cave-Heaven", essence: 60 }; cWithGrotto.qi = 0;
  L.secludeInAbode(cNoGrotto, new E.RNG(5));
  L.secludeInAbode(cWithGrotto, new E.RNG(5));
  assert(cWithGrotto.qi > cNoGrotto.qi * 1.15, `Pocket Grotto boosts secludeInAbode Qi (${cWithGrotto.qi.toFixed(1)} vs ${cNoGrotto.qi.toFixed(1)})`);

  // 7. Regional Sentiment + Dao Academy + Lineage Tenet boost holdRecruitment
  const cRecA = structuredClone(c);
  cRecA.ownSect = { name: "Test Sect", prestige: 100, members: 5, alignment: "righteous", founded: 30, library: [] };
  cRecA.lineageTenet = null;
  W.locById(cRecA, cRecA.abodeLocation).sentiment = 0;
  W.locById(cRecA, cRecA.abodeLocation).landmark = null;
  const cRecB = structuredClone(cRecA);
  cRecB.lineageTenet = "sword_hall";
  W.locById(cRecB, cRecB.abodeLocation).sentiment = 30;
  W.locById(cRecB, cRecB.abodeLocation).landmark = { key: "dao_academy", builderName: "Lin", builtAge: 35 };
  L.holdRecruitment(cRecA, new E.RNG(7));
  L.holdRecruitment(cRecB, new E.RNG(7));
  assert(cRecB.ownSect.members > cRecA.ownSect.members, `Sentiment + Dao Academy + Tenet boost recruitment (${cRecB.ownSect.members} vs ${cRecA.ownSect.members})`);

  // 8. Dao Academy landmark boosts divineStarChart Dao Insight
  c.lastDivinationAge = -1; c.daoInsight = 0;
  W.currentLoc(c).landmark = { key: "dao_academy", builderName: "Lin", builtAge: 35 };
  E.divineStarChart(c, new E.RNG(8), "auspice_blade");
  assert(c.daoInsight >= 5, `Dao Academy grants +5 Dao Insight on Star-Chart divination (got ${c.daoInsight})`);

  // 9. Void-Moth Swarm boosts appraiseMysteryRelic score
  let mothBetter = false;
  for (let s = 1; s <= 40; s++) {
    const a = structuredClone(c); a.spiritInsects = []; a.spiritStones = 1000;
    const b = structuredClone(c); b.spiritInsects = [{ key: "void_moths", rank: 4, exp: 120 }]; b.spiritStones = 1000;
    const ra = E.appraiseMysteryRelic(a, "cracked_embryo", new E.RNG(s));
    const rb = E.appraiseMysteryRelic(b, "cracked_embryo", new E.RNG(s));
    if (rb.reward !== ra.reward && (rb.reward === "star_core" || rb.reward === "formula" || rb.reward === "insect")) { mothBetter = true; break; }
  }
  assert(mothBetter, "Void-Moth Swarm elevates mystery relic appraisal tier outcomes");

  // 10. Starfall Ore / White Tiger constellation elevates forgeArtifact grade
  let elevated = false;
  for (let s = 1; s <= 30; s++) {
    const fa = structuredClone(c); fa.realm = 4; fa.activeFlame = null; fa.world.constellation = "black_tortoise"; fa.specialties = { ...(fa.specialties || {}), cloud_jade: 1 };
    const fb = structuredClone(c); fb.realm = 4; fb.activeFlame = null; fb.world.constellation = "white_tiger"; fb.specialties = { ...(fb.specialties || {}), starfall_ore: 1 };
    E.forgeArtifact(fa, new E.RNG(s), "cloud_jade", "weapon", "Plain");
    E.forgeArtifact(fb, new E.RNG(s), "starfall_ore", "weapon", "Star");
    const ga = fa.customArtifacts.at(-1).grade;
    const gb = fb.customArtifacts.at(-1).grade;
    if (ga !== gb && ["Mortal", "Spirit", "Earth", "Heaven"].indexOf(gb) > ["Mortal", "Spirit", "Earth", "Heaven"].indexOf(ga)) { elevated = true; break; }
  }
  assert(elevated, "White Tiger constellation / Starfall Ore elevates forged artifact grade");

  // 11. UI navigation consolidation invariants
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const idxHtml = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  assert((idxHtml.match(/data-tab="/g) || []).length === 5, "strictly 5 bottom tabs preserved");
  assert(uiSrc.includes('["Cultivate", "Arts & Forge", "Daos", "Ascend & Legacy"]'), "openCultivate consolidated into 4 clean tabs");
  assert(uiSrc.includes('["Chronicle", "Heavens & Era", "Threats & Rumors"]'), "openAnnals consolidated into 3 clean tabs");
  assert(uiSrc.includes('["Market", "Trade & Relics", "Secrets & Bounties"]'), "openMarket consolidated into 3 clean tabs");
  assert(uiSrc.includes("gc-arcane-row") && uiSrc.includes("Arcane Powers 秘法"), "grid combat groups arcane powers into dedicated row");
  assert(uiSrc.includes("E.alchemyAssistBonus(c)"), "interactive alchemy furnace brewZone reflects cauldron/bee/avatar assist bonuses");
  assert(uiSrc.includes("skipWeaponIntent: outcome === \"win\""), "doArena avoids double-awarding Weapon Intent on grid victory");
  assert(uiSrc.includes("c.ancientFormulas") && !uiSrc.includes("c.knownFormulas"), "openSheet reads canonical c.ancientFormulas");
  assert(uiSrc.includes("Array.isArray(msgs.messages)"), "toast safely unwraps { ok, messages } result objects from appraisal & consignment");
  assert(!/\bMeta\./.test(uiSrc), "web/ui.js keeps strictly lowercase meta.*");
}

function testInteractiveMinigames() {
  const rng = new E.RNG(99001);
  const c = L.bornCharacter(rng, "Artisan Shen", "female", { rootKey: "heavenly", physiqueKey: "swordheart" });
  c.awakened = true; c.age = 55; c.realm = 6; c.spiritStones = 8000; c.herbs = 200;
  c.soul = 85; c.constitution = 80; c.comprehension = 80; c.luck = 80;
  c.alchemySkill = 60; c.arraySkill = 50; c.talismanSkill = 45;
  c.specialties = { ...(c.specialties || {}), cloud_jade: 3, starfall_ore: 3 };
  c.netherEssence = 5;
  W.ensureWorld(c, rng);

  // 1. Heavenly Tribulation Trial + Grid Opening Shield carry-over
  const trib = MG.createTribulationTrial(c, new E.RNG(101));
  assert(trib.waves.length === 3 && !trib.done, "tribulation trial creates 3 sky-bolt waves");
  while (!trib.done) MG.resolveTribulationWave(trib, trib.waves[trib.waveIdx].best);
  const tSum = MG.tribulationSummary(trib);
  assert(tSum.rating === "Heaven-Defying" && tSum.score === 6 && tSum.foePowerMult < 0.85,
    `perfect tribulation trial weakens avatar (${tSum.rating}, mult=${tSum.foePowerMult})`);
  const tribBattle = G.createGridBattle(c, { enemies: [C.makeTribulation(c, new E.RNG(102))], tribulation: true, startShieldPct: 0.25 }, new E.RNG(103));
  assert(tribBattle.player.shield >= tribBattle.player.maxHp * 0.24, "startShieldPct carries Tribulation Aegis onto grid");

  // 2. Artifact Forging & Refinement Anvil
  const ft = MG.createForgeTrial(c, new E.RNG(104), { mode: "forge" });
  for (let i = 0; i < 3; i++) MG.strikeForgeAnvil(ft, ft.target, new E.RNG(105 + i));
  assert(ft.phase === "quench" && ft.quality === 6, "3 bullseye anvil strikes reach quench phase with quality 6");
  MG.quenchForge(ft, "starlight");
  const fSum = MG.forgeSummary(ft);
  assert(ft.done && fSum.grade === "Masterwork" && fSum.bonusRefine === 1 && fSum.bonusElev === 0.35,
    `Masterwork forge summary grants +1 refinement and +35% elevation (${fSum.grade})`);
  const prevArts = c.artifacts.length;
  E.forgeArtifact(c, new E.RNG(109), "cloud_jade", "weapon", "Masterwork Blade", { bonusElev: fSum.bonusElev, bonusRefine: fSum.bonusRefine });
  const newKey = c.artifacts[prevArts];
  assert(E.refineLevel(c, newKey) === 1, "Masterwork forged artifact starts pre-refined at +1");
  const rt = MG.createForgeTrial(c, new E.RNG(110), { mode: "refine" });
  for (let i = 0; i < 3; i++) MG.strikeForgeAnvil(rt, rt.target, new E.RNG(111 + i));
  assert(rt.done && MG.forgeSummary(rt).refineChanceBonus === 0.22, "perfect refine anvil trial grants +22% refine chance");

  // 3. Talisman Brushwork Trace (standard + Immortal)
  const talT = MG.createTalismanTrial(c, D.TALISMANS.thunder, new E.RNG(115), false);
  assert(talT.pattern.length === 4, "standard talisman has 4-stroke pattern");
  for (const cell of talT.pattern) MG.tapTalismanNode(talT, cell);
  const talSum = MG.talismanSummary(talT);
  assert(talT.done && !talT.failed && talSum.rating === "Divine Script" && talSum.bonusYield === 1 && talSum.bonusChance === 0.25,
    "clean brushwork yields Divine Script (+25% chance, +1 yield)");
  const immBefore = c.immortalTalismans?.sword_rain || 0;
  E.engraveImmortalTalisman(c, "sword_rain", new E.RNG(116), { bonusYield: talSum.bonusYield, bonusSkill: talSum.bonusSkill });
  assert((c.immortalTalismans.sword_rain - immBefore) === 2, "Divine Script brushwork yields 2x Immortal Talisman Scroll");
  const failTal = MG.createTalismanTrial(c, D.TALISMANS.thunder, new E.RNG(117), false);
  const wrongCell = [0,1,2,3,4,5,6,7,8].find(i => i !== failTal.pattern[0]);
  while (!failTal.done) MG.tapTalismanNode(failTal, wrongCell);
  assert(failTal.failed && MG.talismanSummary(failTal).rating === "Blotted", "exceeding maxSmudges fails brushwork cleanly");

  // 4. Five-Elements Formation Circuit (including cyclic rotational symmetry + craft discount)
  assert(MG.isCycleAligned(["Earth", "Metal", "Water", "Wood", "Fire"]), "cyclic rotation of Five Elements counts as aligned");
  const arrT = MG.createArrayTrial(c, "craft", new E.RNG(120));
  assert(!MG.isCycleAligned(arrT.nodes), "new formation puzzle starts scrambled");
  // Solve directly by placing each element into canonical slot
  const canon = MG.FIVE_ELEMENTS_CYCLE.map(e => e.key);
  for (let i = 0; i < 5 && !arrT.done; i++) {
    if (arrT.nodes[i] !== canon[i]) {
      const j = arrT.nodes.indexOf(canon[i]);
      MG.swapArrayNodes(arrT, i, j);
    }
  }
  const arrSum = MG.arraySummary(arrT);
  assert(arrT.solved && arrSum.discount === 0.25, "solving Five-Elements circuit unlocks 25% material discount");
  const stonesBefore = c.spiritStones;
  const specArr = D.BATTLE_ARRAYS[0];
  E.craftBattleArray(c, specArr.key, { discount: arrSum.discount, bonusYield: 1 });
  assert(stonesBefore - c.spiritStones === Math.round(specArr.stones * (1 - Math.min(0.5, 0.25 + E.birthFormationDiscount(c)))),
    "craftBattleArray honors 25% resonance discount (plus any innate formation gift, applied once)");

  // 5. Celestial Star-Chart Astrolabe (100% solvability across 50 random seeds + omen choice)
  for (let s = 1; s <= 50; s++) {
    const st = MG.createStarChartTrial(c, new E.RNG(200 + s));
    const solveRing = (idx) => {
      const v = st.rings[idx];
      if (v === 0) return;
      const steps = v <= 3 ? v : 6 - v;
      const dir = v <= 3 ? -1 : 1;
      for (let k = 0; k < steps && !st.done; k++) MG.rotateStarRing(st, idx, dir);
    };
    solveRing(0); solveRing(1); solveRing(2);
    assert(st.aligned && st.done, `Star-Chart Astrolabe seed ${s} is solvable within move budget`);
  }
  c.lastDivinationAge = -1; const insBefore = c.daoInsight || 0;
  const divRes = E.divineStarChart(c, new E.RNG(260), "auspice_blade", { bonusClarity: 0.25, bonusInsight: 8 });
  assert(divRes.ok && E.activeOmen(c)?.key === "auspice_blade" && c.daoInsight >= insBefore + 8,
    "aligned astrolabe grants chosen omen seal and +8 Dao Insight");

  // 6. Mystery Relic Spirit-Sense Probe
  E.captureSpiritInsect(c, "void_moths");
  const appT = MG.createAppraisalTrial(c, "sealed_casket", new E.RNG(300));
  assert(appT.probesLeft >= 4, "Void-Moths / high Soul grant bonus relic probes");
  MG.probeRelicCell(appT, appT.coreIdx);
  assert(appT.found && appT.done && MG.appraisalSummary(appT).bonusScore === 18, "pinpointing Spirit-Core grants +18 appraisal score");
  const appNear = MG.createAppraisalTrial(c, "cracked_embryo", new E.RNG(301));
  const cr = Math.floor(appNear.coreIdx / 3), cc = appNear.coreIdx % 3;
  const adjIdx = (cr > 0 ? (cr - 1) * 3 + cc : (cr + 1) * 3 + cc);
  MG.probeRelicCell(appNear, adjIdx);
  assert(appNear.probed[adjIdx].heat === "blazing" && MG.appraisalSummary(appNear).bonusScore === 8,
    "adjacent probe reports blazing heat and +8 near-resonance bonus");

  // 7. Heavenly Flame Subjugation
  const flT = MG.createFlameTrial(c, "earth_core", new E.RNG(310));
  while (!flT.done) MG.actFlameTrial(flT, flT.intent.best, new E.RNG(311 + flT.round));
  const flSum = MG.flameSummary(flT);
  assert(flSum.rating === "Lotus Subdued" && flSum.bonusChance === 0.25,
    `countering flame intents yields Lotus Subdued (+25% chance, got ${flSum.rating})`);

  // 8. Codex review regression assertions (Scorched reachability, tier-0 cauldron pattern guard, eruption forceFail, finite/bounded opts, UI Refine art[1] & idempotent handlers)
  const badTrib = MG.createTribulationTrial({ daoHeart: 0, tribulationStance: "steady" }, new E.RNG(140));
  while (!badTrib.done) {
    const b = badTrib.waves[badTrib.waveIdx];
    const missAct = MG.TRIBULATION_ACTIONS.find(a => a.key !== b.best && a.key !== b.good).key;
    MG.resolveTribulationWave(badTrib, missAct);
  }
  assert(MG.tribulationSummary(badTrib).rating === "Scorched", "3 mismatches on baseline ward reach Scorched rating");
  const cNoCaul = structuredClone(c); cNoCaul.cauldronTier = 0; cNoCaul.ancientFormulas = ["dragon_tiger_bone"];
  const patRes = E.refineAncientPill(cNoCaul, "dragon_tiger_bone", { random: () => 0.001, randint: (a) => a }, { bonusChance: 0.2, bonusPattern: 0.25 });
  assert(patRes.ok && !patRes.patterned, "Tier 0 cauldron never produces Heaven-Patterned pill even with bonusPattern");
  const erupRes = E.refineAncientPill(cNoCaul, "dragon_tiger_bone", { random: () => 0.001, randint: (a) => a }, { forceFail: true });
  assert(!erupRes.ok, "erupted ancient cauldron (forceFail) fails condensation even on low RNG roll");
  E.craftBattleArray(c, specArr.key, { discount: "bad", bonusYield: Infinity });
  assert(Number.isFinite(c.spiritStones) && Number.isFinite(c.herbs) && Number.isFinite(c.battleArrays[specArr.key]),
    "craftBattleArray sanitizes non-finite discount & bonusYield");
  const infShieldBattle = G.createGridBattle(c, { enemies: [C.makeTribulation(c, new E.RNG(141))], tribulation: true, startShieldPct: Infinity }, new E.RNG(142));
  assert(Number.isFinite(infShieldBattle.player.shield), "createGridBattle sanitizes non-finite startShieldPct");

  // 9. UI & Service Worker wiring checks
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  assert(swSrc.includes("./minigames.js"), "sw.js precaches ./minigames.js");
  for (const fn of ["startTribulationTrial", "startForgeMini", "startTalismanMini", "startArrayMini", "startStarChartMini", "startAppraisalMini", "startFlameMini", "startAncientBrew"]) {
    assert(uiSrc.includes(`function ${fn}(`), `web/ui.js defines ${fn}`);
  }
  assert(uiSrc.includes("label: `Refine ${art[1]} (+${lv + 1})`") && !uiSrc.includes("label: `Refine ${m[1]}"),
    "openTreasureCard Refine Anvil references art[1] (no ReferenceError on m)");
  assert(uiSrc.includes("Math.min(curFrac, Math.max(0.15, curFrac - sum.hpPenaltyFrac))"),
    "poor Tribulation Trial never heals player above current HP fraction");
  assert(uiSrc.includes("if (!state.forgeMini || state.forgeMini !== F) return;") && uiSrc.includes("if (!B) return;") && uiSrc.includes("if (!T) return;"),
    "mini-game settlement handlers are idempotent against repeated invocation");
  assert(uiSrc.includes("state.mgCleanup"), "web/ui.js cleans up mini-game animation loops on overlay close");
  assert(!/\bMeta\./.test(uiSrc), "web/ui.js still has zero uppercase Meta.* references");
}

function testAncestralClanSystem() {
  const rng = new E.RNG(108001);

  // 1. Background-aware clan starting origins
  const royal = L.bornCharacter(new E.RNG(108002), "Long Tian", "male", { backgroundKey: "royal", rootKey: "heavenly" });
  const rClan = E.ensureClan(royal);
  const royalFunds = rClan.wealth;
  assert(rClan.standing >= 90 && royalFunds >= 250 && rClan.hallTier === 2 && rClan.kinsmen.length === 3,
    `Imperial Bloodline starts with its generated estate and hallTier 2 (got ${rClan.standing}/${rClan.wealth}/${rClan.hallTier})`);
  const peasant = L.bornCharacter(new E.RNG(108003), "Han Li", "male", { backgroundKey: "peasant", rootKey: "heavenly" });
  const pClan = E.ensureClan(peasant);
  assert(pClan.standing === 0 && pClan.wealth === 0 && pClan.hallTier === 0, "Peasant starts at Ruined House tier 0");

  // 2. Hall upgrades (treasury-first spend) + Bloodline tempering bonus + Treasury Stipend
  royal.awakened = true; royal.age = 40; royal.realm = 5; royal.spiritStones = 2000; royal.herbs = 80;
  royal.specialties = { ...(royal.specialties || {}), cloud_jade: 2, beast_core: 3 };
  royal.techniques = ["basic_breathing", "azure_cloud", "frost_lotus"];
  // Clan rank gating: an Inner Clansman cannot raise the hall — earn contribution and rise to Patriarch first.
  assert(rClan.memberRank === 1 && E.clanRankOf(royal) === 1 && pClan.memberRank === 0, "royal starts Inner Clansman, peasant a plain Clansman");
  assert(!E.upgradeClanHall(royal).ok && rClan.hallTier === 2 && rClan.wealth === royalFunds, "an Inner Clansman cannot raise the Clan Hall");
  assert(!E.drawClanTreasury(royal).ok, "an Inner Clansman cannot draw the treasury stipend");
  rClan.contribution = 700;
  while (E.promoteClanRank(royal).ok) { /* climb rank by rank */ }
  assert(rClan.memberRank === 4 && E.canClanAction(royal, "marriage_pact"), `promoteClanRank climbs to Patriarch (rank ${rClan.memberRank})`);
  const stonesBeforeUp = royal.spiritStones;
  const upRes = E.upgradeClanHall(royal); // tier 2 -> 3 costs 950
  assert(upRes.ok && rClan.hallTier === 3 && rClan.wealth === Math.max(0,royalFunds-950) && stonesBeforeUp - royal.spiritStones === Math.max(0,950-royalFunds),
    `Hall upgrade spends Clan Treasury first then personal stones (tier=${rClan.hallTier}, wealth=${rClan.wealth}, spent=${stonesBeforeUp - royal.spiritStones})`);
  rClan.wealth = 200;
  const drawRes = E.drawClanTreasury(royal);
  assert(drawRes.ok && drawRes.amount === 60 && rClan.wealth === 140, "drawClanTreasury pays 30% stipend once per year");
  assert(!E.drawClanTreasury(royal).ok, "drawClanTreasury limited to once per year");

  // Bloodline tempering gets Ancestral Hall bonus
  E.awakenBloodline(royal, new E.RNG(108004), "sword_bone");
  const cHall0 = structuredClone(royal); cHall0.clan.hallTier = 0; cHall0.bloodline.purity = 10; cHall0.starCores = 2;
  const cHall3 = structuredClone(royal); cHall3.clan.hallTier = 3; cHall3.bloodline.purity = 10; cHall3.starCores = 2;
  E.temperBloodline(cHall0, new E.RNG(108005));
  E.temperBloodline(cHall3, new E.RNG(108005));
  assert(cHall3.bloodline.purity > cHall0.bloodline.purity,
    `Tier 3 Ancestral Hall accelerates Bloodline tempering (${cHall3.bloodline.purity} vs ${cHall0.bloodline.purity})`);

  // 3. Clan Heirloom Vault (refinement + custom artifact persistence, strict cap, refuses equipped)
  E.forgeArtifact(royal, new E.RNG(108006), "cloud_jade", "weapon", "Clan Ancestral Blade");
  const forgedKey = royal.artifacts[royal.artifacts.length - 1];
  E.bumpRefinement(royal, forgedKey, 2);
  if (E.isEquipped(royal, forgedKey)) {
    assert(!E.storeClanHeirloom(royal, forgedKey).ok, "storeClanHeirloom refuses currently equipped artifact");
    E.equipArtifact(royal, forgedKey); // unequip
  }
  const stRes = E.storeClanHeirloom(royal, forgedKey);
  assert(stRes.ok && !royal.artifacts.includes(forgedKey) && rClan.vault.length === 1 && rClan.vault[0].refinement === 2,
    "storeClanHeirloom preserves custom artifact and +2 refinement");
  const clRes = E.claimClanHeirloom(royal, rClan.vault[0].id);
  assert(clRes.ok && royal.artifacts.includes(forgedKey) && E.refineLevel(royal, forgedKey) === 2,
    "claimClanHeirloom restores exact custom artifact and +2 refinement");
  if (E.isEquipped(royal, forgedKey)) E.equipArtifact(royal, forgedKey);
  // Re-store it so heir succession inherits it!
  assert(E.storeClanHeirloom(royal, forgedKey).ok, "re-stored heirloom for heir inheritance");

  // 4. Clan Scripture Pavilion, Kinsmen Nurture, Awakening Ceremony & Prodigy Recruitment
  E.clanAction(royal, "bestow_manual", "azure_cloud");
  assert(rClan.manuals.includes("azure_cloud"), "bestow_manual records chosen manual in clan pavilion");
  const rit = MG.createClanRitualTrial(royal, new E.RNG(108007), "worship");
  while (!rit.done) MG.actClanRitual(rit, rit.auras[rit.step].best);
  const ritSum = MG.clanRitualSummary(rit);
  assert(ritSum.rating === "Ancestral Epiphany" && ritSum.bonusPurity === 6, "perfect Ancestral Shrine ritual yields Ancestral Epiphany");
  const purBefore = royal.bloodline.purity;
  const worRes = E.ancestralWorship(royal, new E.RNG(108008), ritSum);
  assert(worRes.ok && royal.bloodline.purity >= Math.min(100, purBefore + 6), "ancestralWorship applies ritual purity & standing bonus");

  // Awakening discovers prodigy, nurture raises realm, recruit respects 3-disciple cap
  let discovered = null;
  for (let s = 1; s <= 15 && !discovered; s++) {
    rClan.lastAwakeningAge = -99;
    const aw = E.hostClanAwakening(royal, new E.RNG(108010 + s), { bonusStanding: 14, prodigyBonus: 0.35 });
    if (aw.prodigy) discovered = aw.prodigy;
  }
  assert(discovered && discovered.role === "prodigy", "Coming-of-Age Awakening Ceremony discovers a Clan Prodigy");
  discovered.qiExp = 80;
  const nurt = E.nurtureKinsman(royal, discovered.id, new E.RNG(108030));
  assert(nurt.ok && discovered.realm >= 2, "nurtureKinsman pushes prodigy into Foundation Establishment");
  const rec = E.recruitClanProdigy(royal, discovered.id);
  assert(rec.ok && royal.relationships.some(n => n.name === discovered.name && n.role === "disciple"),
    "recruitClanProdigy recruits Foundation+ prodigy as direct disciple");

  // 5. Rival Noble Houses (Marriage Alliance biome discount + trade income + Duel + Crisis)
  const house = D.RIVAL_CLANS[0]; // azuredomain
  const azLoc = royal.world.locations.find(l => W.biomeKeyOf(l) === house.biome);
  if (azLoc) { royal.location = azLoc.id; W.syncLocation(royal); }
  const priceBefore = E.pricePill(royal, D.PILL_RECIPES[0][0]);
  rClan.rivalClans[house.key].rel = 25;
  const marRes = E.clanDiplomacy(royal, house.key, "marriage", new E.RNG(108040));
  assert(marRes.ok && rClan.rivalClans[house.key].status === "marriage_pact", "Marriage Alliance forged with rival noble house");
  if (azLoc) {
    const priceAfter = E.pricePill(royal, D.PILL_RECIPES[0][0]);
    assert(priceAfter < priceBefore, `Marriage Alliance grants -5% biome market discount (${priceAfter} < ${priceBefore})`);
  }
  assert(C.makeRivalHouseChampion(royal, house.key, new E.RNG(108041)).power > 0, "makeRivalHouseChampion builds valid enemy");
  assert(C.makeClanRaiderEnemy(royal, "bandit_raid", new E.RNG(108042)).power > 0, "makeClanRaiderEnemy builds valid enemy");
  const duelRes = E.resolveClanDuel(royal, house.key, true);
  assert(duelRes.ok && duelRes.won, "resolveClanDuel awards victory standing & treasury");
  rClan.crisis = { key: "vein_poachers", spawnedAge: royal.age };
  const defRes = E.resolveClanCrisis(royal, "personal", true, new E.RNG(108043));
  assert(defRes.ok && !rClan.crisis, "resolveClanCrisis clears active crisis");

  // 6. Multi-Generational Heir & Grandheir Succession (Vault custom record + equipped custom record + manuals + tablets)
  E.forgeArtifact(royal, new E.RNG(108048), "cloud_jade", "weapon", "Equipped Heir Blade");
  const eqForgedKey = royal.artifacts[royal.artifacts.length - 1];
  if (!E.isEquipped(royal, eqForgedKey)) E.equipArtifact(royal, eqForgedKey);
  const child = { nid: 99501, name: "Long Chen", kin: "Son", role: "family", alive: true, born: royal.age - 18, geno: { rootKey: "heavenly", physiqueKey: "swordheart" } };
  royal.relationships.push(child);
  const heir = L.succeedAsHeir(royal, child, new E.RNG(108050));
  assert(heir.clan && heir.clan.name === rClan.name && heir.clan.hallTier === 3, "heir inherits clan name and Hall Tier 3");
  assert(heir.clan.standing === Math.round(rClan.standing * 0.85), "heir inherits 85% of clan standing");
  assert(heir.clan.vault.length === 1 && heir.clan.vault[0].key === forgedKey && heir.clan.vault[0].refinement === 2 && heir.clan.vault[0].customRecord,
    "heir inherits Clan Heirloom Vault with +2 refinement & customRecord intact");
  assert(E.artifactMeta(heir, eqForgedKey) && E.isEquipped(heir, eqForgedKey),
    "heir inherits equipped forged custom artifact with full metadata");
  assert(heir.techniques.includes("azure_cloud"), "heir automatically learns enshrined clan manual on succession");
  assert(heir.clan.ancestralTablets.some(t => t.name === royal.name), "previous patriarch/matriarch enshrined on Ancestral Tablets");
  // Grandheir (gen 3) claims the vaulted forged artifact cleanly with full metadata & +2 refinement!
  const gChild = { nid: 99502, name: "Long Yu", kin: "Daughter", role: "family", alive: true, born: heir.age - 18, geno: { rootKey: "heavenly", physiqueKey: "swordheart" } };
  heir.relationships.push(gChild);
  const grandHeir = L.succeedAsHeir(heir, gChild, new E.RNG(108051));
  const ghClaim = E.claimClanHeirloom(grandHeir, grandHeir.clan.vault[0].id);
  assert(ghClaim.ok && grandHeir.artifacts.includes(forgedKey) && E.artifactMeta(grandHeir, forgedKey) && E.refineLevel(grandHeir, forgedKey) === 2,
    "grandheir claims stored forged Vault heirloom with full metadata and +2 refinement");
  assert(E.artifactMeta(grandHeir, eqForgedKey) && E.isEquipped(grandHeir, eqForgedKey),
    "grandheir retains equipped custom forged artifact across 2 generations");

  // 7. Codex Clan review regressions: distinct same-year recruit nids, duplicate vault guard, duel 1/yr guard, patrol preserves crisis, envoy house match
  const cRec = structuredClone(royal);
  // Clear the previously recruited disciple from every view of this fixture.
  cRec.relationships = [];
  cRec.world.npcs = cRec.world.npcs.filter(n => !n.recruited);
  cRec.clan.kinsmen = cRec.clan.kinsmen.filter(k => !k.recruited);
  cRec.clan.kinsmen.push(
    { id: "kp_a", name: "Long A", role: "prodigy", realm: 2, talent: 80, loyalty: 85, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
    { id: "kp_b", name: "Long B", role: "prodigy", realm: 2, talent: 80, loyalty: 85, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
    { id: "kp_c", name: "Long C", role: "prodigy", realm: 2, talent: 80, loyalty: 85, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
  );
  const ra = E.recruitClanProdigy(cRec, "kp_a"), rb = E.recruitClanProdigy(cRec, "kp_b"), rc = E.recruitClanProdigy(cRec, "kp_c");
  assert(ra.ok && rb.ok && rc.ok && new Set([ra.disciple.nid, rb.disciple.nid, rc.disciple.nid]).size === 3,
    "same-year clan prodigy recruits receive strictly distinct NPC IDs");
  assert(!E.resolveClanDuel(royal, house.key, true).ok, "resolveClanDuel rejects duplicate same-year settlement");
  const cPat = structuredClone(royal);
  cPat.clan.lastAided = -99;
  cPat.clan.crisis = { key: "bandit_raid", spawnedAge: cPat.age };
  E.clanAction(cPat, "defend");
  assert(cPat.clan.crisis && cPat.clan.crisis.key === "bandit_raid", "Patrol Ancestral Borders does not silently erase an active Clan Crisis");
  const envoyEv = EVENTS.find(e => e.id === "w8_clan_marriage_envoy");
  const cEnv = structuredClone(royal); cEnv.age = 41; cEnv.spiritStones = 200;
  const expectedHouse = D.RIVAL_CLANS[41 % D.RIVAL_CLANS.length];
  assert(envoyEv.text(cEnv).includes(expectedHouse.name), "w8_clan_marriage_envoy announces deterministic house");
  const relBeforeEnv = cEnv.clan.rivalClans[expectedHouse.key].rel;
  envoyEv.choices[0].result(cEnv, new E.RNG(108059), { stones: n => { cEnv.spiritStones += n; } });
  assert(cEnv.clan.rivalClans[expectedHouse.key].rel > relBeforeEnv, "w8_clan_marriage_envoy rewards the exact announced house");

  // 8. Save migration backfill + 6 reactive w8_clan_* events + UI navigation invariants
  const oldSave = { name: "Old Clan", age: 25, maxAge: 80, realm: 2, stage: 0, qi: 0, hp: 60, maxHp: 60, health: 90, happiness: 70, spiritStones: 50, herbs: 5, pills: 0, artifacts: [], techniques: ["basic_breathing"], relationships: [], log: [], clan: { name: "Old Clan", seatLoc: 0, standing: 55, wealth: 100, lastAided: null } };
  E.migrateSave(oldSave);
  assert(oldSave.clan.standing === 55 && Array.isArray(oldSave.clan.vault) && Array.isArray(oldSave.clan.kinsmen) && oldSave.clan.kinsmen.length === 3 && oldSave.clan.rivalClans.house_bai,
    "migrateSave backfills rich clan fields without losing legacy standing/wealth");
  assert(Number.isInteger(oldSave.clan.memberRank) && Number.isFinite(oldSave.clan.contribution) && oldSave.nobility && oldSave.nobility.rank === 0,
    "migrateSave backfills clan memberRank/contribution and a commoner's nobility");

  const w8Ids = ["w8_clan_prodigy_awakening", "w8_clan_marriage_envoy", "w8_clan_branch_schism", "w8_clan_ancestral_tablet_glow", "w8_clan_rival_encroachment", "w8_clan_heirloom_rediscovery"];
  for (const id of w8Ids) {
    const ev = EVENTS.find(e => e.id === id);
    assert(ev && Assets.EVENT_SPLASH_MAP[id], `Clan event ${id} exists and has explicit splash mapping`);
    for (const ch of ev.choices) {
      const tc = structuredClone(royal);
      const out = ch.result(tc, new E.RNG(108060), {
        happy: () => {}, heal: () => {}, wound: () => {}, stones: n => { tc.spiritStones = Math.max(0, tc.spiritStones + n); },
        herbs: n => { tc.herbs = Math.max(0, tc.herbs + n); }, karma: n => { tc.karma += n; },
        qi: () => {}, note: () => {}, power: () => E.power(tc), fight: () => ["Victory! You drive them back!"],
        giveArtifact: () => ["Heirloom."], learnTech: () => "Art",
      });
      assert(Array.isArray(out) && out.length > 0, `${id} choice returns narrative lines`);
    }
  }
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(uiSrc.includes("function openClanHall(") && uiSrc.includes('["Overview", "Kinsmen & Hall", "Vault & Manuals", "Noble Houses"]') && uiSrc.includes("function startClanRitualMini("),
    "openClanHall 4-tab hub and startClanRitualMini wired in web/ui.js");
}

function testWorldSystemsOverhaul() {
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");

  /* ---------- 1. Clan rank gating ---------- */
  assert(D.CLAN_RANKS.length === 5 && D.CLAN_RANKS.map(r => r.key).join() === "clansman,inner,deacon,elder,patriarch",
    "five clan ranks: Clansman → Inner Clansman → Deacon → Elder → Patriarch/Matriarch");
  for (const r of D.CLAN_RANKS) assert(["minRealm", "minContrib", "minStanding", "minAge"].every(k => Number.isFinite(r[k])), `clan rank ${r.key} carries its requirements`);
  assert(D.clanRankName(4, "female") === "Matriarch" && D.clanRankName(4, "male") === "Patriarch", "rank 4 is Patriarch/Matriarch by sex");
  const peasant = L.bornCharacter(new E.RNG(200001), "Han Shu", "male", { backgroundKey: "peasant" });
  const martial = L.bornCharacter(new E.RNG(200002), "Wu Lan", "female", { backgroundKey: "martial" });
  assert(E.ensureClan(peasant).memberRank === 0 && E.ensureClan(martial).memberRank === 1, "humble houses start rank 0; martial houses rank 1");
  assert(E.clanRankOf(martial) === 0, "a martial-born child is only a Clansman while under 14");
  martial.age = 14;
  assert(E.clanRankOf(martial) === 1, "the Inner Clansman rank takes hold at 14");
  // Rank 0 may remit, worship & patrol for contribution — but not touch the vault, treasury, hall or diplomacy.
  peasant.age = 20; peasant.realm = 2; peasant.awakened = true; peasant.spiritStones = 5000;
  const pc = E.ensureClan(peasant); pc.wealth = 500;
  for (const a of ["remit", "worship", "patrol"]) assert(E.canClanAction(peasant, a), `rank 0 may ${a}`);
  for (const a of ["vault", "nurtureKinsman", "drawClanTreasury", "hostClanAwakening", "upgradeClanHall", "recruitClanProdigy", "clanDiplomacy", "resolveClanDuel", "marriage_pact", "hallTier3"])
    assert(!E.canClanAction(peasant, a), `rank 0 may NOT ${a}`);
  assert(E.CLAN_ACTION_MIN_RANK.vault === 1 && E.CLAN_ACTION_MIN_RANK.drawClanTreasury === 2 && E.CLAN_ACTION_MIN_RANK.clanDiplomacy === 3 && E.CLAN_ACTION_MIN_RANK.marriage_pact === 4,
    "CLAN_ACTION_MIN_RANK encodes the vault/treasury/diplomacy/marriage tiers");
  assert(!E.upgradeClanHall(peasant).ok && !E.drawClanTreasury(peasant).ok && !E.hostClanAwakening(peasant, new E.RNG(1)).ok, "engine refuses gated clan actions at rank 0");
  assert(!E.clanDiplomacy(peasant, D.RIVAL_CLANS[0].key, "gift", new E.RNG(1)).ok && !E.resolveClanDuel(peasant, D.RIVAL_CLANS[0].key, true).ok, "engine refuses diplomacy & duels at rank 0");
  const c0 = pc.contribution;
  E.clanAction(peasant, "remit");
  assert(pc.contribution === c0 + 16, `remitting earns contribution (${c0} -> ${pc.contribution})`);
  pc.lastAided = null; E.clanAction(peasant, "patrol");
  assert(pc.contribution === c0 + 38, "patrolling the borders earns contribution");
  assert(E.ancestralWorship(peasant, new E.RNG(2)).ok && pc.contribution > c0 + 38, "worship earns contribution at rank 0");
  // Promotion needs contribution, realm, standing and age.
  pc.contribution = 0;
  assert(!E.promoteClanRank(peasant).ok, "promotion refused without contribution");
  pc.contribution = 130; pc.standing = 30;
  assert(E.promoteClanRank(peasant).ok && pc.memberRank === 1 && E.promoteClanRank(peasant).ok && pc.memberRank === 2, "contribution, realm & standing earn promotion to Deacon");
  assert(!E.promoteClanRank(peasant).ok && pc.memberRank === 2, "Elder needs realm 3 & 300 contribution");
  assert(E.canClanAction(peasant, "drawClanTreasury") && E.drawClanTreasury(peasant).ok, "a Deacon may draw the treasury stipend");
  assert(!E.upgradeClanHall(peasant).ok, "a Deacon may not raise the hall");
  // Clan leadership is age-gated: a held rank lapses for the young.
  const kid = structuredClone(peasant); kid.age = 12;
  assert(!E.canClanAction(kid, "drawClanTreasury") && /too young/.test(E.clanActionLockReason(kid, "drawClanTreasury")), "clan leadership is barred to a 12-year-old");
  // The heir takes up the headship.
  const heirSrc = L.bornCharacter(new E.RNG(200003), "Lin Feng", "male", { backgroundKey: "noble" });
  heirSrc.age = 50; heirSrc.realm = 4; heirSrc.awakened = true;
  E.ensureClan(heirSrc).contribution = 222;
  const heirKid = { nid: 99601, name: "Lin Yue", kin: "Daughter", sex: "female", role: "family", alive: true, born: 30,
    geno: { rootKey: "dual", physiqueKey: "ordinary", appearanceKey: "comely", comprehension: 30, constitution: 30, soul: 30, luck: 30, charm: 30, potential: 70, imperialBlood: false } };
  heirSrc.relationships.push(heirKid);
  const nh = E.ensureNobility(heirSrc); nh.rank = 3; nh.courtFavor = 50; nh.mandate = 40;
  const heir = L.succeedAsHeir(heirSrc, heirKid, new E.RNG(200004));
  assert(heir.clan.memberRank === 4 && E.clanRankOf(heir) === 4 && E.canClanAction(heir, "marriage_pact"), "succeedAsHeir seats the heir as Patriarch/Matriarch (rank 4)");
  assert(uiSrc.includes("Seek Promotion 晋升") && uiSrc.includes('lock("upgradeClanHall")') && uiSrc.includes("E.clanActionLockReason(c, action)"), "openClanHall shows rank locks and a Promote action");

  /* ---------- 2. Nobility & the Imperial Court ---------- */
  assert(D.NOBILITY_RANKS.length === 8 && D.NOBILITY_RANKS[0].name === "Commoner" && D.NOBILITY_RANKS[7].name === "Imperial Sovereign", "eight peerage ranks Commoner..Imperial Sovereign");
  assert(D.IMPERIAL_DECREES.length >= 5 && D.IMPERIAL_DECREES.every(d => d.key && d.minRank >= 1 && d.cooldown > 0), "imperial decrees are well-formed");
  const royal = L.bornCharacter(new E.RNG(200010), "Long Xuan", "male", { backgroundKey: "royal" });
  const noble = L.bornCharacter(new E.RNG(200011), "Su Ying", "female", { backgroundKey: "noble" });
  const fallen = L.bornCharacter(new E.RNG(200012), "Gu Chen", "male", { backgroundKey: "fallen" });
  const commoner = L.bornCharacter(new E.RNG(200013), "Zhang San", "male", { backgroundKey: "peasant" });
  const keys = ["rank", "imperialBlood", "formerNoble", "fiefLocId", "courtFavor", "mandate", "lastCourtAge", "lastTaxAge", "lastDecreeAge", "taxMode"];
  for (const ch of [royal, noble, fallen, commoner]) assert(keys.every(k => Object.hasOwn(ch.nobility, k)), `${ch.backgroundKey} carries the full nobility record`);
  assert(royal.nobility.imperialBlood && royal.nobility.rank === 2 && royal.nobility.courtFavor === 35 && royal.nobility.mandate === 20, "royal: imperial blood, Viscount, 35 favour, 20 mandate");
  assert(noble.nobility.rank === 1 && noble.nobility.courtFavor === 15 && noble.nobility.fiefLocId != null, "noble: Baron with a fief and 15 favour");
  assert(fallen.nobility.formerNoble && fallen.nobility.rank === 0, "fallen house: formerNoble commoner");
  assert(commoner.nobility.rank === 0 && !commoner.nobility.imperialBlood, "peasant: a plain commoner");
  const mandateRoyal = L.bornCharacter(new E.RNG(200010), "Long Xuan", "male", { backgroundKey: "royal", destinyKey: "imperial_mandate" });
  assert(mandateRoyal.nobility.courtFavor > royal.nobility.courtFavor && mandateRoyal.nobility.mandate > royal.nobility.mandate, "imperial_mandate lifts favour & mandate by 25%");
  royal.location = E.getImperialCapital(royal).id;
  commoner.location = E.getImperialCapital(commoner).id;
  // Court is age-gated.
  royal.age = 10;
  assert(!E.attendImperialCourt(royal, new E.RNG(3)).ok && !E.courtAccess(royal).ok, "the Imperial Court refuses a child under 14");
  royal.age = 20; royal.realm = 3; royal.awakened = true; royal.spiritStones = 2000;
  commoner.age = 20; commoner.realm = 1;
  assert(!E.attendImperialCourt(commoner, new E.RNG(3)).ok, "an untitled low-realm commoner cannot enter court");
  const favBefore = royal.nobility.courtFavor;
  assert(E.attendImperialCourt(royal, new E.RNG(4)).ok && royal.nobility.courtFavor > favBefore - 6, "attending court earns favour");
  assert(!E.attendImperialCourt(royal, new E.RNG(4)).ok, "court once per year");
  royal.nobility.courtFavor = 120;
  assert(E.petitionPeerage(royal).ok && royal.nobility.rank === 3, "petitionPeerage raises Viscount → Earl");
  assert(!E.petitionPeerage(royal).ok && royal.nobility.rank === 3, "Marquis demands Golden Core");
  const sBefore = royal.spiritStones;
  assert(E.collectFiefTax(royal, "heavy").ok && royal.spiritStones > sBefore && royal.nobility.taxMode === "heavy", "collectFiefTax pays the fief's levy");
  assert(!E.collectFiefTax(royal).ok, "the fief is taxed once a year");
  assert(E.issueImperialDecree(royal, "grain_relief").ok && !E.issueImperialDecree(royal, "grain_relief").ok, "decrees issue then cool down");
  assert(!E.issueImperialDecree(royal, "dragon_rite").ok, "a decree above your rank is refused");
  // Dragon Qi: single bonus on cultivation & breakthroughs.
  const dq = E.nobilityDragonQiBonus(royal);
  assert(dq.cult > 0 && dq.breakthrough > 0 && dq.breakthrough < dq.cult, "Dragon Qi grants a cultivation and a smaller breakthrough bonus");
  // (qi speed needs an awakened root + breathing method: compare on a rooted clone)
  const rootedRoyal = structuredClone(royal); rootedRoyal.awakened = true; rootedRoyal.root = { ...rootedRoyal.root, key: "dual", elements: ["Fire", "Wood"], multiplier: 1.55 }; withMethod(rootedRoyal);
  const plainTwin = structuredClone(rootedRoyal); plainTwin.nobility = { ...plainTwin.nobility, rank: 0, imperialBlood: false };
  assert(E.cultivationSpeed(rootedRoyal) > E.cultivationSpeed(plainTwin), "Dragon Qi quickens cultivationSpeed");
  assert(E.breakthroughChance(royal) >= E.breakthroughChance(plainTwin), "Dragon Qi steadies breakthroughChance");
  const ratio = E.cultivationSpeed(rootedRoyal) / E.cultivationSpeed(plainTwin);
  assert(Math.abs(ratio - 1) < E.nobilityDragonQiBonus(royal).cult + 0.001, `Dragon Qi is single-stacked (×${ratio.toFixed(3)})`);
  // Dragon Throne.
  assert(!E.claimDragonThrone(royal).ok, "the Dragon Throne is out of reach for an Earl");
  Object.assign(royal.nobility, { rank: 6, courtFavor: 150, mandate: 90 }); royal.realm = 6; royal.age = 40;
  assert(E.claimDragonThrone(royal).ok && royal.nobility.rank === 7 && royal.titles.includes("Imperial Sovereign"), "claimDragonThrone crowns an Imperial Sovereign");
  // Yearly fief tick through ageUp; State Preceptor link.
  const lord = L.bornCharacter(new E.RNG(200014), "Su Lord", "male", { backgroundKey: "noble" });
  lord.age = 30; lord.awakened = true; lord.world.npcs = [];
  const stLord = lord.spiritStones; L.ageUp(lord, new E.RNG(200015));
  assert(lord.nobility.lastTaxAge === lord.age && lord.spiritStones >= stLord, "the yearly tick gathers the fief levy");
  const sage = L.bornCharacter(new E.RNG(200016), "Bai Sage", "male", { backgroundKey: "peasant" });
  sage.realm = 4; sage.age = 60; sage.awakened = true;
  E.acceptStatePreceptor(sage);
  assert(sage.statePreceptor && sage.nobility.courtFavor >= 20 && E.courtAccess(sage).ok, "a State Preceptor gains court favour & access");
  assert(heir.nobility.rank === 3 && heir.nobility.courtFavor === 30 && heir.nobility.mandate === 28, "succeedAsHeir passes the peerage & a share of favour/mandate");
  const legacy = { name: "Old Noble", age: 30, maxAge: 80, realm: 2, stage: 0, qi: 0, hp: 60, maxHp: 60, health: 90, happiness: 70, spiritStones: 50, herbs: 5, pills: 0, artifacts: [], techniques: ["basic_breathing"], relationships: [], log: [], backgroundKey: "royal" };
  E.migrateSave(legacy);
  assert(legacy.nobility && legacy.nobility.imperialBlood && legacy.nobility.rank === 2, "migrateSave backfills nobility from the background");
  assert(uiSrc.includes("function openNobilityCourt(") && /\bnobility: \[/.test(uiSrc) && /\bclanRank: \[/.test(uiSrc), "openNobilityCourt UI and Glossary nobility/clanRank entries exist");
  assert(!swSrc.includes("nineheavens-v86"), "sw.js cache version bumped");

  /* ---------- 3. Child genetics ---------- */
  const great = { rootKey: "chaos", physiqueKey: "dragon", appearanceKey: "peerless", comprehension: 60, constitution: 60, soul: 60, luck: 55, charm: 55, destinyKey: "sword_embryo", bloodlineKey: D.BLOODLINES[0].key, bloodlinePurity: 80, imperialBlood: true };
  const poor = { rootKey: "waste", physiqueKey: "ordinary", appearanceKey: "plain", comprehension: 12, constitution: 12, soul: 12, luck: 12, charm: 12, destinyKey: null };
  let gp = 0, pp = 0, gt = 0, pt = 0, gPhys = 0, pPhys = 0, gComp = 0, pComp = 0, gBlood = 0;
  const N = 300;
  for (let i = 0; i < N; i++) {
    const a = E.inheritGenome(great, great, new E.RNG(201000 + i));
    const b = E.inheritGenome(poor, poor, new E.RNG(201000 + i));
    gp += a.potential; pp += b.potential; gt += D.ROOT_TIER[a.rootKey] || 0; pt += D.ROOT_TIER[b.rootKey] || 0;
    gPhys += a.physiqueKey !== "ordinary"; pPhys += b.physiqueKey !== "ordinary"; gComp += a.comprehension; pComp += b.comprehension;
    gBlood += !!a.bloodlineKey;
    assert(a.potential >= 0 && a.potential <= 100 && b.potential >= 0 && b.potential <= 100, "potential stays within 0..100");
    assert(a.imperialBlood === true && b.imperialBlood === false, "imperial blood passes down");
  }
  assert(gp / N > pp / N + 25, `fine parents lift Genetic Potential (${(gp / N).toFixed(1)} vs ${(pp / N).toFixed(1)})`);
  assert(gt / N > pt / N + 0.3, `fine parents improve ordinary root tiers (${(gt / N).toFixed(2)} vs ${(pt / N).toFixed(2)})`);
  assert(gPhys > pPhys * 3, `fine parents pass special physiques (${gPhys} vs ${pPhys})`);
  assert(gComp > pComp, "fine parents lift inherited attributes");
  assert(gBlood > N * 0.6, `a bloodline carried by both parents usually runs true (${gBlood}/${N})`);
  assert(typeof D.geneticPotentialLabel(90) === "string" && D.geneticPotentialLabel(90) !== D.geneticPotentialLabel(5), "geneticPotentialLabel distinguishes tiers");
  const pg = E.playerGenome(royal);
  assert(Number.isFinite(pg.potential) && pg.imperialBlood === true && "bloodlineKey" in pg, "playerGenome carries potential, bloodline & imperial blood");
  // advanceNpc reads the inherited genome.
  const mk = (geno, extra = {}) => Object.assign({ name: "K", role: "family", alive: true, realm: 0, stage: 0, age: 10, maxAge: 80, geno, ...extra });
  const rootlessPlain = mk({ ...poor, rootKey: "none", physiqueKey: "ordinary" });
  const rootlessTitan = mk({ ...poor, rootKey: "none", physiqueKey: "titan" }, { physiqueKey: "titan" });
  for (let y = 0; y < 400; y++) { E.advanceNpc(rootlessPlain, new E.RNG(202000 + y)); E.advanceNpc(rootlessTitan, new E.RNG(202000 + y)); }
  assert(rootlessPlain.realm === 0 && rootlessTitan.realm === 0 && rootlessTitan.bodyRealm >= 1, "a rootless child with a body physique climbs through body realms");
  const capBase = E.npcRealmCap(mk({ ...poor, rootKey: "triple" }));
  const capGifted = E.npcRealmCap(mk({ ...poor, rootKey: "triple", bloodlineKey: D.BLOODLINES[0].key, destinyKey: "sword_embryo", potential: 90 }));
  assert(capGifted > capBase, `bloodline, destiny & potential raise the realm ceiling (${capBase} → ${capGifted})`);
  assert(E.npcGeneticSpeed(mk({ ...great, potential: 90 })) > E.npcGeneticSpeed(mk({ ...poor, potential: 10 })), "inherited gifts quicken an NPC's cultivation");
  // A child auto-awakens at 6, revealing root, physique, potential & traits.
  const parent = L.bornCharacter(new E.RNG(203000), "Mu Qing", "female", { backgroundKey: "noble" });
  parent.age = 30; parent.awakened = true; parent.world.npcs = [];
  const babe = { name: "Mu Xiao", kin: "Son", sex: "male", role: "family", affinity: 70, alive: true, born: 25, power: 1,
    geno: E.inheritGenome(great, great, new E.RNG(203001)) };
  parent.relationships.push(babe);
  let awakenText = null;
  for (let y = 0; y < 3 && !babe._awakened; y++) {
    const { events } = L.ageUp(parent, new E.RNG(203010 + y));
    const ev = events.find(e => /^child_awaken_/.test(e.id));
    if (ev) awakenText = ev.text.join(" ");
  }
  assert(babe._awakened && L.childAge(parent, babe) === 6 && babe.realm === 0, "a child awakens automatically at age 6 and begins cultivating");
  assert(awakenText && /Genetic Potential/.test(awakenText) && awakenText.includes(String(babe.geno.potential)), "the awakening reveals the child's Genetic Potential");
  assert(uiSrc.includes('"Genetic Potential"') && uiSrc.includes("E.inheritedTraits(n.geno)"), "the child dossier shows genetics");
  assert(heir.geneticPotential === 70 && heir.comprehension >= 30, "succeedAsHeir carries the child's Genetic Potential");

  /* ---------- 4. Mortal-majority world ---------- */
  assert(D.MORTAL_OCCUPATIONS.length >= 10 && D.MORTAL_OCCUPATIONS.every(o => o.key && o.name && o.weight > 0), "mortal occupations are well-formed");
  const wc = L.bornCharacter(new E.RNG(204000), "Watcher", null);
  const pop = wc.world.npcs, locs = wc.world.locations;
  assert(locs.length >= 200 && pop.length >= 750, `${locs.length} hexes with a population of ${pop.length} (>= 750)`);
  const mortals = pop.filter(n => E.isMortalNpc(n));
  assert(mortals.every(n => n.role === "mortal" && n.isMortal && n.realm === 0 && n.maxAge >= 60 && n.maxAge <= 85 && n.occupation), "mortals: role mortal, realm 0, lifespan 60-85, an occupation");
  const settleIds = new Set(locs.filter(l => W.LOC_TYPES[l.type]?.settle && l.type !== "sect").map(l => l.id));
  const settlers = pop.filter(n => settleIds.has(n.home) && n.role !== "genius" && !n.sectKey);   // a sect's own disciples are not townsfolk
  const share = settlers.filter(n => E.isMortalNpc(n)).length / settlers.length;
  assert(share >= 0.72 && share <= 0.88, `non-sect settlements are ~75-85% mortal (got ${(share * 100).toFixed(1)}%)`);
  const wanderers = pop.filter(n => n.role === "genius").length;
  assert(wanderers >= 14 && wanderers <= 18, `only ~14-18 wandering geniuses (got ${wanderers})`);
  for (const sect of D.SECTS) {
    const seat = locs.find(l => l.sectKey === sect[0]);
    if (seat) assert(pop.filter(n => n.sectKey === sect[0] && !E.isMortalNpc(n)).length >= 40, `sect ${sect[0]} stays richly populated`);
  }
  const st = E.rankboardStanding(wc);
  assert(st.worldTotal === pop.filter(n => n.alive && !E.isMortalNpc(n)).length + 1 && st.ranked.every(r => r.you || !E.isMortalNpc(r.ref)), "mortals are excluded from the Heaven Board");
  wc.awakened = true; wc.age = 30; wc.realm = 3;
  const m0 = mortals[0]; wc.location = m0.home;
  assert(!L.denizenActions(wc, m0).some(a => a.id === "challenge"), "a mortal cannot be challenged to a cultivator's duel");
  assert(E.advanceNpc(m0, new E.RNG(5)) === null && m0.realm === 0, "mortals never cultivate");
  for (let y = 0; y < 30; y++) E.simulateSociety(wc, new E.RNG(204100 + y));
  assert(wc.world.npcs.filter(n => E.isMortalNpc(n)).every(n => !(n.bonds || []).length && !n.deeds && !n.demonic), "mortals stay out of the cultivators' feuds, duels and demonic falls");
  const mortalSlots = wc.world.npcs.flatMap((n, i) => n.alive && E.isMortalNpc(n) ? [[i, n.nid]] : []);
  for (let y = 0; y < 90; y++) E.agePopulation(wc, new E.RNG(204200 + y));
  assert(mortalSlots.every(([i]) => E.isMortalNpc(wc.world.npcs[i])) &&
    mortalSlots.some(([i, nid]) => wc.world.npcs[i].nid !== nid), "dead mortals are succeeded by mortals");
  assert(uiSrc.includes("kindBadgeHtml") && uiSrc.includes('label: "Mortals"') && uiSrc.includes('label: "Cultivators"'), "ui.js badges Mortals vs Cultivators");

  /* ---------- 5. Weapon-gated techniques ---------- */
  assert(Object.keys(D.WEAPON_TYPES).join() === "fist,sword,saber,spear,whip,axe,scythe", "seven weapon families");
  const exp = { jade_gauntlets: "fist", azure_sword: "sword", bronze_saber: "saber", green_spear: "spear", python_whip: "whip", mountain_axe: "axe", blood_scythe: "scythe", thunder_halberd: "spear" };
  for (const [k, t] of Object.entries(exp)) assert(D.weaponTypeOf(k) === t, `${k} is a ${t}`);
  for (const row of D.ARTIFACTS.filter(a => a[2] === "weapon")) assert(D.WEAPON_TYPES[D.weaponTypeOf(row[0])], `weapon ${row[0]} has a weapon family`);
  assert(D.weaponTypeOf("jade_pendant_x", ["x", "Moon Scythe", "weapon"]) === "scythe" && D.weaponTypeOf(null, ["x", "Frost Blade", "weapon"]) === "saber"
    && D.weaponTypeOf(null, ["x", "Ember Lance", "weapon"]) === "spear" && D.weaponTypeOf(null, ["x", "Odd Weapon", "weapon", "Mortal", {}, "", null, "whip"]) === "whip",
    "forged weapons infer their family from name or weaponType");
  assert(D.weaponTypeOf(null, ["x", "Robe", "robe"]) === null, "non-weapons have no weapon family");
  assert(D.TECH_WEAPON_REQ.sword_rain === "sword" && D.TECH_WEAPON_REQ.flowing_light === "sword" && D.TECH_WEAPON_REQ.azure_formation === "sword"
    && D.TECH_WEAPON_REQ.heavensword_myriad === "sword" && D.TECH_WEAPON_REQ.heaven_slash === "saber" && D.TECH_WEAPON_REQ.soul_reap === "scythe", "TECH_WEAPON_REQ maps the six weapon arts");
  assert(C.skillWeaponReq(C.SKILLS.palm || C.SKILLS.strike) === null && C.skillWeaponReq(C.SKILLS.sword_rain) === "sword" && C.skillWeaponReq(C.SKILLS.soul_reap) === "scythe", "spell/palm/body arts need no weapon");
  const sw = L.bornCharacter(new E.RNG(205000), "Jian", null);
  sw.awakened = true; sw.realm = 4; sw.techniques = ["basic_breathing", "sword_rain", "soul_reap", "heaven_slash"];
  const unarm = ch => { E.ensureEquipment(ch); delete ch.equipment.weapon; ch.equippedArtifact = null; E.ensureEquipment(ch); };
  unarm(sw);
  assert(E.equippedWeaponType(sw) === null && C.skillWeaponBlocked(sw, C.SKILLS.sword_rain), "bare-handed, a sword art is blocked");
  const B1 = C.createBattle(sw, C.makeEnemy(sw, new E.RNG(205001), { factor: 0.3 }), new E.RNG(205002), {});
  const swAct = B1.actions().find(a => a.id === C.SKILLS.sword_rain.id);
  assert(swAct.disabled && /Needs Sword/.test(swAct.needs), "battle menu disables a blocked art with 'Needs Sword'");
  const qi0 = B1.player.qi; const r1 = B1.act(C.SKILLS.sword_rain.id);
  assert(r1.lines.some(l => /Needs Sword/.test(l)) && B1.player.qi >= qi0 - 1, "a blocked art falls back on a basic strike without spending its qi");
  armWith(sw, "azure_sword");
  assert(E.equippedWeaponType(sw) === "sword" && !C.skillWeaponBlocked(sw, C.SKILLS.sword_rain) && C.skillWeaponBlocked(sw, C.SKILLS.soul_reap) && C.skillWeaponBlocked(sw, C.SKILLS.heaven_slash),
    "a sword unlocks sword arts but not saber/scythe arts");
  armWith(sw, "blood_scythe");
  assert(!C.skillWeaponBlocked(sw, C.SKILLS.soul_reap) && C.skillWeaponBlocked(sw, C.SKILLS.sword_rain), "a scythe unlocks Soul-Reaping");
  // Grid combat enforces it too.
  unarm(sw);
  const GB = G.createGridBattle(sw, { enemies: [C.makeEnemy(sw, new E.RNG(205003), { factor: 0.3 })], danger: 0 }, new E.RNG(205004));
  let gst = G.advance(GB); while (!gst.over && GB.cur.side !== "player") gst = G.endPlayerTurn(GB);
  if (!GB.over) {
    const foe = GB.units.find(u => u.side === "enemy" && u.alive);
    const res = G.playerAct(GB, C.SKILLS.sword_rain, foe.x, foe.y);
    assert(res.lines.some(l => /Needs Sword/.test(l)), "grid combat refuses a sword art bare-handed");
  }
  assert(uiSrc.includes("C.skillWeaponBlocked(c, s)") && uiSrc.includes("cs-weapon-lock"), "ui.js disables weapon-blocked skills with a 'Needs …' tag");
  const forger = L.bornCharacter(new E.RNG(205010), "Smith", null);
  forger.realm = 4; forger.spiritStones = 5000; forger.herbs = 20; forger.specialties = { cloud_jade: 2 };
  E.forgeArtifact(forger, new E.RNG(205011), "cloud_jade", "weapon", "Storm Scythe");
  const fk = forger.artifacts[forger.artifacts.length - 1];
  assert(D.weaponTypeOf(fk, E.artifactMeta(forger, fk)) === "scythe", "a forged 'Storm Scythe' is a scythe");

  /* ---------- 6. Social age gating ---------- */
  const SA = D.SOCIAL_ACTION_AGE_MIN;
  assert(SA.talk === 0 && SA.guidance === 5 && SA.spar === 6 && SA.gift === 8 && SA.harsh === 10 && SA.duel === 12 && SA.court === 16 && SA.teach === 16 && SA.trychild === 18, "SOCIAL_ACTION_AGE_MIN thresholds");
  const tot = L.bornCharacter(new E.RNG(206000), "Little Bao", null);
  const mom = tot.relationships.find(n => n.role === "family" && n.alive) || (tot.relationships.push({ name: "Mother", role: "family", kin: "Mother", affinity: 60, alive: true, realm: 2, power: 5 }), tot.relationships[tot.relationships.length - 1]);
  tot.age = 3;
  const acts3 = L.relationActions(tot, mom).map(a => a.id);
  assert(acts3.includes("talk") && !acts3.includes("gift") && !acts3.includes("harsh") && !acts3.includes("guidance"), `a toddler can only talk (${acts3})`);
  assert(/babble|toddle|squeal|sleep/.test(L.doRelationAction(tot, mom, "talk", new E.RNG(1)).join(" ")), "an infant's talk is infant prose");
  assert(/too young/i.test(L.doRelationAction(tot, mom, "gift", new E.RNG(1)).join(" ")), "doRelationAction refuses a gift from a 3-year-old");
  tot.age = 10;
  const acts10 = L.relationActions(tot, mom).map(a => a.id);
  assert(acts10.includes("gift") && acts10.includes("harsh"), "a 10-year-old may give gifts and speak harshly");
  const foe = { name: "Bully", role: "enemy", affinity: -50, alive: true, power: 3, realm: 0 };
  assert(!L.relationActions(tot, foe).some(a => a.id === "duel"), "a 10-year-old cannot duel");
  tot.age = 12;
  assert(L.relationActions(tot, foe).some(a => a.id === "duel"), "duels open at 12");
  const sweet = { name: "Lan", role: "companion", affinity: 70, alive: true, power: 2 };
  tot.age = 15;
  assert(!L.relationActions(tot, sweet).some(a => a.id === "court") && /too young/i.test(L.doRelationAction(tot, sweet, "court", new E.RNG(1)).join(" ")), "courting waits for 16");
}

function testUnifiedImperialSystem() {
  const rng = new E.RNG(8451);
  const born = backgroundKey => L.bornCharacter(rng, "Zhao Ming", "male", { backgroundKey });
  const c = born("imperial_heir");
  const capital = E.getImperialCapital(c);
  const village = { id: 0, type: "village" }, city = { id: 1, type: "city" };
  const fallback = { world: { start: 0, locations: [village, city] } };
  assert(E.getImperialCapital(fallback) === city && fallback.world.capitalLocId === 1, "the first city supersedes a non-city start");
  fallback.world.locations.pop();
  assert(E.getImperialCapital(fallback) === village && village.isCapital, "the first settlement replaces a missing capital");
  const father = c.relationships.find(n => n.kin === "Father");
  const mother = c.relationships.find(n => n.kin === "Mother");
  const livingRankSeven = soul => new Set([...soul.relationships, ...soul.world.npcs]
    .filter(n => n.alive && n.nobilityRank === 7));
  assert(capital.isCapital && c.world.capitalLocId === capital.id && E.getImperialCapital(c) === capital &&
    [c.location, c.birthLocId, c.clan.seatLoc, c.nobility.fiefLocId].every(id => id === capital.id),
  "the imperial heir is born, seated, and enfeoffed at the one capital");
  assert(E.imperialDynastyName(c) === c.clan.name && c.clan.name === "Imperial House of Zhao", "clan and world share their dynasty");
  assert(E.getSittingSovereign(c).person === father && E.getSittingSovereign(c).kin === "Father" &&
    livingRankSeven(c).size === 1, "the father is the sole Sovereign and is shared with the world roster");
  assert(mother.nobilityRank === 6 && mother.title === "Empress Consort" &&
    c.relationships.every(n => n.home === capital.id && n.imperialBlood) &&
    c.relationships.filter(n => ["Brother", "Sister"].includes(n.kin)).every(n => n.nobilityRank === 5),
  "birth family shares the capital and holds its proper peerage");

  const legacy = JSON.parse(JSON.stringify(c));
  const copy = legacy.world.npcs.find(n => n.nobilityRank === 7);
  legacy.world.npcs.push({ ...copy, nid: legacy.world._nid++, name: "Rival Pretender" });
  delete legacy.world.capitalLocId;
  legacy.world.dynastyName = "Stale Dynasty";
  E.migrateSave(legacy, rng);
  assert(livingRankSeven(legacy).size === 1 && E.getSittingSovereign(legacy).person === legacy.relationships.find(n => n.kin === "Father") &&
    E.imperialDynastyName(legacy) === c.clan.name, "save migration reconciles duplicate sovereigns and dynasty names");
  legacy.world.npcs.push({ ...copy, nid: legacy.world._nid++ });
  E.ensureNobility(legacy);
  assert(livingRankSeven(legacy).size === 1, "nobility repair keeps one Sovereign");
  const oldFather = E.getSittingSovereign(legacy).person;
  oldFather.maxAge = oldFather.age;
  const { events } = L.ageUp(legacy, rng);
  assert(!oldFather.alive && legacy.world.throneVacant && !E.getSittingSovereign(legacy) &&
    events.some(event => event.id === "imperial_succession"), "Father's natural death opens succession and alerts the heir");

  c.age = D.COURT_MIN_AGE - 1;
  assert(!E.seekImperialAudience(c, father).ok && !L.relationActions(c, father).some(a => a.id === "audience"),
    "private court audiences enforce the age gate through both entry points");
  c.age++;
  c.realm = 4;
  father.affinity = 30;
  assert(L.relationActions(c, father).some(a => a.id === "audience"), "Father offers a private audience");
  assert(L.doRelationAction(c, father, "audience", rng).join().includes("receives you") &&
    father.affinity === 35 && !E.seekImperialAudience(c, father).ok, "audience strengthens bonds once a year");
  assert(E.attendImperialCourt(c, rng).messages.join().includes("your Father") && father.affinity === 38,
    "court attendance recognizes the sovereign's kinship");
  E.acceptStatePreceptor(c);
  assert(c.statePreceptor?.locId === capital.id && father.affinity === 53, "the Preceptor serves at the capital with the Sovereign's support");

  Object.assign(c, { age: 20, realm: 6 });
  Object.assign(c.nobility, { courtFavor: 100, mandate: 70 });
  const spouse = { name: "Lin Mei", role: "companion", married: true, age: 20, alive: true, affinity: 50 };
  const child = { name: "Zhao Yue", role: "family", kin: "Daughter", born: 19, alive: true };
  c.relationships.push(spouse, child);
  const standing = c.clan.standing;
  assert(E.claimDragonThrone(c).ok && father.title === "Grand Retired Sovereign (太上皇)" && father.nobilityRank === 6 &&
    !c.statePreceptor && !c.world.throneVacant && E.getSittingSovereign(c).person === c &&
    livingRankSeven(c).size === 0 && c.clan.standing === standing + 100 && c.clan.memberRank >= 4 &&
    spouse.imperialBlood && child.imperialBlood, "enthronement retires the former Sovereign and elevates the clan and household");
  const courtFavor = c.nobility.courtFavor, stones = c.spiritStones, mandate = c.nobility.mandate;
  assert(E.attendImperialCourt(c, rng).messages.join().includes("hold Imperial Court") &&
    c.nobility.courtFavor === courtFavor && c.spiritStones > stones && c.nobility.mandate > mandate &&
    !E.attendImperialCourt(c, rng).ok, "the ruler holds court for rewards once a year");
  E.acceptStatePreceptor(c);
  assert(!c.statePreceptor && !E.bestowPeerage(c, child).ok, "a ruler cannot serve as Preceptor or enfeoff an infant");
  assert(L.relationActions(c, spouse).some(a => a.id === "enfeoff") &&
    L.doRelationAction(c, spouse, "enfeoff", rng).join().includes("Baron") &&
    c.familyTree.nodes.find(n => n.id === spouse.familyId)?.nobilityRank === 1,
  "the household can grant an adult a peerage and records it in the pedigree");

  c.spiritStones = 1000;
  const fief = c.world.locations.find(l => l.type === "town");
  c.nobility.fiefLocId = fief.id;
  for (const loc of [capital, fief]) Object.assign(loc, { prosperity: 50, unrest: 30 });
  assert(E.issueImperialDecree(c, "grain_relief").ok && [capital, fief].every(l => l.prosperity === 55 && l.unrest === 20) &&
    c.world.chronicle.at(-1).text.includes("Open the Granaries"),
  "decrees change both seats and enter the Annals");

  const royal = born("royal");
  const predecessor = E.getSittingSovereign(royal).person;
  assert(royal.relationships.filter(n => ["Father", "Mother"].includes(n.kin))
    .every(n => n.nobilityRank === 5 && n.imperialBlood && n.surname === royal.world.imperialSurname) &&
    predecessor.surname === royal.world.imperialSurname, "royal parents share the sitting dynasty and Duke peerage");
  // A cadet of the house can inherit once the sovereign's direct line is gone.
  const direct = royal.world.npcs.find(n => n.parentNids?.includes(predecessor.nid));
  assert(direct && E.imperialHeirCandidates(royal, predecessor, {natural:true})[0].person === direct,
    "a reigning sovereign's own child precedes a royal cousin");
  E.ascendNpc(royal, direct, rng);
  E.ascendNpc(royal, predecessor, rng);
  assert(royal.world.throneVacant && !E.getSittingSovereign(royal) &&
    royal.world.chronicle.some(a => a.text.includes("calls you to claim the succession")), "a royal heir receives the succession call");
  E.simulateSociety(royal, rng);
  assert(!E.getSittingSovereign(royal), "world promotions respect a reserved vacancy");
  Object.assign(royal, { age: 16, realm: 2, location: E.getImperialCapital(royal).id });
  Object.assign(royal.nobility, { courtFavor: 40, mandate: 50 });
  assert(E.dragonThroneStatus(royal).ready && E.claimDragonThrone(royal).ok &&
    royal.nobility.courtFavor === 0 && !royal.world.throneVacant, "a royal heir may claim the vacant throne at the eased thresholds");

  const commoner = born("scholar");
  const incumbent = E.getSittingSovereign(commoner).person;
  const successor = E.imperialPeers(commoner).find(n => n.parentNids?.includes(incumbent.nid));
  E.ascendNpc(commoner, incumbent, rng);
  assert(E.getSittingSovereign(commoner).person === successor &&
    successor.home === E.getImperialCapital(commoner).id && livingRankSeven(commoner).size === 1,
  "without a player claim the highest living dynast succeeds at the capital");
  for (const peer of E.imperialPeers(commoner)) {
    peer.imperialBlood = false;
    if (peer.geno) peer.geno.imperialBlood = false;
  }
  E.ascendNpc(commoner, successor, rng);
  const newDynast = E.getSittingSovereign(commoner).person;
  assert(newDynast !== successor && newDynast.surname === commoner.world.imperialSurname &&
    newDynast.home === E.getImperialCapital(commoner).id, "an extinct dynasty receives a successor at the capital");
  const newSurname = commoner.world.imperialSurname === "Han" ? "Chen" : "Han";
  commoner.name = `${newSurname} Ming`;
  commoner.surname = newSurname;
  Object.assign(commoner, { age: 25, realm: 6, location: E.getImperialCapital(commoner).id });
  Object.assign(commoner.nobility, { rank: 6, courtFavor: 100, mandate: 100 });
  assert(!E.claimDragonThrone(commoner).ok, "rank alone cannot replace the ruling dynasty");
  const campaign = E.beginThroneWar(commoner);
  assert(campaign.ok && E.concludeThroneWar(commoner, campaign.war, "win").ok && commoner.world.imperialSurname === newSurname &&
    E.imperialDynastyName(commoner) === `Imperial House of ${newSurname}`, "a new ruling surname founds a new dynasty");
}

function testPhysicalPersistentEmpireAndPortraits() {
  const rng = new E.RNG(26631);
  const c = L.bornCharacter(rng, "Zhao Liang", "male", { backgroundKey: "noble" });
  const capital = E.getImperialCapital(c);
  const empire = E.ensureEmpire(c, rng);
  const firstRuler = E.getSittingSovereign(c).person;
  const firstReign = empire.reignYears, initialTreasury = empire.treasury;
  assert(empire.capitalLocId === capital.id && empire.sovereignCount === 1 &&
    empire.offices.sovereign === firstRuler.nid, "the map capital and sitting emperor are bound to the empire");
  for (const [office, title] of Object.entries(E.COURT_OFFICES)) {
    const holder = E.npcByNid(c, empire.offices[office]);
    assert(holder?.courtOffice === office && holder.role === "court" && holder.title === title &&
      holder.home === capital.id, `${title} lives at the capital`);
  }

  const formerCensor = E.npcByNid(c, empire.offices.censor);
  formerCensor.alive = false;
  L.ageUp(c, rng);
  assert(empire.reignYears === firstReign + 1 && empire.treasury > initialTreasury &&
    E.npcByNid(c, empire.offices.censor) && empire.offices.censor !== formerCensor.nid,
    "the year advances the reign, collects taxes and fills a dead official's seat");

  Object.assign(c, { age: 31, realm: 6, awakened: true, spiritStones: 2000 });
  Object.assign(c.nobility, { rank: 6, mandate: 100, courtFavor: 200 });
  c.location = capital.links[0];
  for (const action of [E.attendImperialCourt, E.petitionPeerage, E.claimImperialMethod, E.claimDragonThrone,
    ch => E.imperialTreasuryAction(ch, "stipend")]) {
    const result = action(c);
    assert(!result.ok && result.messages.join().includes(capital.name), "Palace actions direct travelers to the Capital");
  }
  assert(E.collectFiefTax(c).ok && E.issueImperialDecree(c, "grain_relief").ok &&
    empire.edicts.at(-1).issuer === c.name, "stewards and couriers operate remotely and the edict enters the chronicle");

  const reload = JSON.parse(JSON.stringify(c));
  E.migrateSave(reload, rng);
  assert(JSON.stringify(reload.world.empire) === JSON.stringify(empire), "save migration preserves the empire");
  const heir = L.succeedAsHeir(c, { name: "Zhao He", sex: "male", born: 0 }, rng);
  const inherited = heir.world.empire;
  for (const key of ["dynastyName", "surname", "sovereignCount", "reignYears", "treasury", "stability"]) {
    assert(inherited[key] === empire[key], `${key} survives heir succession`);
  }
  assert(inherited.capitalLocId === E.getImperialCapital(heir).id &&
    E.getSittingSovereign(heir).person.name === firstRuler.name &&
    inherited.edicts[0].key === empire.edicts[0].key && inherited.edicts !== empire.edicts, "heir succession rebinds the capital and preserves court history");

  c.location = capital.id;
  c.nobility.mandate = 100;
  const invasion = E.beginThroneWar(c);
  assert(invasion.ok && E.concludeThroneWar(c, invasion.war, "win").ok && empire.offices.sovereign === "player" &&
    empire.pastSovereigns.at(-1).name === firstRuler.name && empire.pastSovereigns.at(-1).fate === "usurpation",
    "enthronement archives the former ruler and opens a new reign");
  const treasury = empire.treasury, stones = c.spiritStones;
  assert(E.imperialTreasuryAction(c, "stipend").ok && !E.imperialTreasuryAction(c, "stipend").ok &&
    c.spiritStones === stones + 120 && empire.treasury === treasury - 120, "the ruler receives one treasury stipend a year");
  empire.stability = 60;
  capital.unrest = 25;
  assert(E.imperialTreasuryAction(c, "stabilize").ok && empire.treasury === treasury - 120 - E.RELIEF_COST &&
    empire.stability === 72 && capital.unrest === 15, "treasury relief raises stability and cuts urban unrest");
  const regent = E.npcByNid(heir, inherited.offices.sovereign);
  E.ascendNpc(heir, regent, rng);
  assert(inherited.pastSovereigns.at(-1)?.fate === "ascension", "the chronicle distinguishes an ascended ruler from a death");

  const styles = ["noble", "sectmaster", "astral", "peerless", "companion"];
  for (const subject of [...c.world.npcs.filter(n => n.role === "court"),
    { nobilityRank: 1 }, { imperialBlood: true }, { backgroundKey: "royal" },
    { backgroundKey: "noble" }, { courtOffice: "censor" }, { title: "Imperial Consort" }]) {
    const desc = Assets.describePortrait({ ...subject, demonic: true, charm: 0, appearanceKey: "hideous" });
    assert(styles.includes(desc.face), `court portraits remain formal even for harsh looks: ${desc.face}`);
  }
  for (const subject of [{ nobility: { rank: 7 } }, { courtOffice: "sovereign" }, { title: "Empress" }]) {
    const desc = Assets.describePortrait({ ...subject, age: 10, demonic: true });
    // a youthful ruler wears the dragon crown (noble); a mature one the bearded regalia
    assert(["sectmaster", "noble"].includes(desc.face) && desc.imperial &&
      Assets.renderDynamicPortrait(desc).includes("pt-imperial"), "the Sovereign always has regalia and a gold rim");
    assert(Assets.describePortrait({ ...subject, ascended: true }).face === "immortal", "ascended rulers wear immortal regalia");
  }
}

function testFamilyTreeAndCeilingGuidance() {
  const rng = new E.RNG(8451);
  const c = L.bornCharacter(rng, "Zhao Ming", "male", { backgroundKey: "imperial_heir" });
  const father = c.relationships.find(n => n.kin === "Father");
  const mother = c.relationships.find(n => n.kin === "Mother");
  const royals = c.world.npcs.filter(n => n.imperialBlood || n.geno?.imperialBlood);
  assert(c.world.imperialSurname === "Zhao" && c.world.dynastyName === "Imperial House of Zhao", "the world takes its heir's surname");
  assert(royals.length && royals.every(n => n.surname === "Zhao"), "the Imperial Family shares the dynasty surname");
  assert(c.world.npcs.filter(n => n.nobilityRank === 7).length === 1 &&
    c.world.npcs.includes(father) && !c.world.npcs.some(n => n.nobilityRank === 6 && n !== mother) && E.ensureEmpire(c).offices.heir === "player", "the sovereign is the heir's father and the regency is occupied by the player");
  assert(mother.maidenSurname && mother.maidenSurname !== "Zhao" && mother.title === "Empress Consort", "the Consort retains her natal surname");
  for (const house of D.RIVAL_CLANS) {
    const members = c.world.npcs.filter(n => n.clanKey === house.key);
    assert(members.length && members.every(n => n.name.startsWith(house.name.split(" ")[1] + " ")), house.name);
  }
  const commoner = L.bornCharacter(new E.RNG(8452), "Common Ming", "male", { backgroundKey: "scholar" });
  const dynasty = commoner.world.imperialSurname;
  assert(D.SURNAMES.includes(dynasty) && commoner.world.npcs.filter(n => n.nobilityRank >= 6)
    .every(n => n.name.startsWith(dynasty + " ")), "non-imperial starts share a single rolled court surname");

  const couples = [true, false].flatMap((imperialBlood, i) => {
    const nid = 2 * i + 1;
    return [
      { name: "Bai Jian", nid, imperialBlood, sex: "male", clanKey: "house_bai" },
      { name: "Su Hua", nid: nid + 1, imperialBlood: false, sex: "female" },
    ].map((n, index) => E.ensureNpcProfile({
      ...n, alive: true, age: 30, realm: 1, role: "clan",
      bonds: [{ kind: "spouse", nid: nid + (1 - index) }],
    }, rng));
  });
  commoner.world.npcs = couples;
  const birthRng = new E.RNG(8455);
  birthRng.random = () => 0.1;
  E.simulateSociety(commoner, birthRng);
  const newborns = couples.filter(n => n.role === "heir");
  assert(newborns.length === 2 && newborns.find(n => n.imperialBlood)?.surname === dynasty &&
    newborns.find(n => !n.imperialBlood)?.surname === "Bai", "world births carry the imperial or clan surname");

  const lineageRng = new E.RNG(8453);
  const random = lineageRng.random.bind(lineageRng);
  let forcedEvent = "have_child";
  lineageRng.choices = function (pool, weights) {
    return pool.find(e => e.id === forcedEvent) || E.RNG.prototype.choices.call(this, pool, weights);
  };
  c.age = 25;
  c.awakened = true;
  const spouse = E.ensureNpcProfile({ name: "Bai Yun", sex: "female", role: "companion", alive: true, affinity: 80 }, rng);
  c.relationships.push(spouse);
  L.doRelationAction(c, spouse, "propose", rng);
  assert(c.familyTree.nodes.find(n => n.isPlayer).spouseIds.includes(spouse.familyId), "marriage stores a reciprocal link");
  lineageRng.random = () => 0.1;
  L.tryForChild(c, spouse, lineageRng);
  lineageRng.random = random;
  const child = L.childrenOf(c)[0];
  assert(child && c.familyTree.nodes.find(n => n.id === child.familyId).generation === 1, "the Try for a Child deed adds a child");
  const birthEvent = L.ageUp(c, lineageRng).events.find(e => e.id === "have_child");
  assert(birthEvent, "the scripted child birth can be drawn");
  birthEvent.choices[0].fn();
  assert(c.familyTree.nodes.filter(n => n.generation === 1).length === 2, "the scripted birth adds a second child");
  c.age = 48;
  forcedEvent = "grandchild";
  assert(L.ageUp(c, lineageRng).events.some(e => e.id === "grandchild"), "the grandchild event can be drawn");
  const grandchild = c.familyTree.nodes.find(n => n.generation === 2);
  const childNode = c.familyTree.nodes.find(n => n.id === child.familyId);
  assert(childNode.fatherId === c.familyId && childNode.motherId === spouse.familyId &&
    childNode.childIds.includes(grandchild?.id), "children and grandchildren point to their actual parents");
  c.alive = false;
  const heir = L.succeedAsHeir(c, child, rng);
  const loaded = E.migrateSave(JSON.parse(JSON.stringify(heir)), rng);
  const loadedNodes = new Map(loaded.familyTree.nodes.map(n => [n.id, n]));
  assert(loadedNodes.get(child.familyId).isPlayer && loadedNodes.get(child.familyId).generation === 0 &&
    !loadedNodes.get(c.familyId).alive && loadedNodes.get(c.familyId).generation === -1 &&
    loadedNodes.get(father.familyId).generation === -2 && loadedNodes.get(grandchild.id).generation === 1,
    "succession and load retain identities, living descendants and departed ancestors");
  const otherParent = [grandchild.fatherId, grandchild.motherId].find(id=>id!==child.familyId);
  assert(otherParent && L.livingSpouses(loaded).some(n=>n.familyId===otherParent) &&
    loadedNodes.get(otherParent).childIds.includes(grandchild.id), "the heir retains their spouse and shared child");
  assert(loaded.world.imperialSurname === "Zhao", "succession preserves the world dynasty");

  const mentor = { alive: true, age: 25, realm: 5, spiritStones: 1000, techniques: [] };
  const student = E.ensureNpcProfile({
    name: "Bai Xue", role: "disciple", alive: true, affinity: 10, realm: 3,
    geno: { rootKey: "waste", potential: 50 },
  }, rng);
  const poor = { ...mentor, spiritStones: 0 };
  E.guideNpcBeyondCeiling(poor, student, rng);
  assert(E.npcRealmCap(student) === 3 && poor.spiritStones === 0, "a failed payment changes neither character");
  const action = L.relationActions({ ...mentor, age: 16 }, student).find(a => a.id === "breakceiling");
  assert(action && !L.relationActions({ ...mentor, age: 15 }, student).some(a => a.id === "breakceiling"), "guidance opens at sixteen");
  L.doRelationAction(mentor, student, action.id, rng);
  assert(E.npcRealmCap(student) === 4 && student.affinity === 22 && mentor.spiritStones === 800 &&
    mentor.karma === 8 && mentor.daoInsight === 5 && mentor.log.length === 1, "a paid lesson raises the ceiling and grants the rewards");
  E.guideNpcBeyondCeiling(mentor, student, rng, { free: true });
  assert(E.npcRealmCap(student) === 5 && !E.canGuidePastCeiling(mentor, student).ok && mentor.spiritStones === 800,
    "a free lesson cannot lift their ceiling above the mentor's realm");
  const rootless = { name: "Ren Li", alive: true, role: "family", isMortal: true, realm: 0, geno: { rootKey: "none" } };
  assert(!E.canGuidePastCeiling({ ...mentor, realm: 3 }, rootless).ok &&
    !E.canGuidePastCeiling(mentor, { ...rootless, role: "friend" }).ok, "rootless guidance requires both Golden Core and a supported bond");
  E.guideNpcBeyondCeiling(mentor, rootless, rng, { free: true });
  assert(!E.isMortalNpc(rootless) && E.npcRealmCap(rootless) === 1 && E.npcMethodSpeedMult(rootless) > 0,
    "a guided rootless relative can now cultivate");
  assert(Codex.getCodexEntry("guide_family_tree") && Codex.validateCodexLinks().length === 0, "family guide and all Codex links resolve");
  assert(Assets.eventSplashKey("fam_dynasty_pedigree_scroll") === "ev_family_tree" &&
    Assets.eventSplashKey("mentor_shatter_ceiling_epiphany") === "ev_epiphany" &&
    Assets.deedSplashKey("breakceiling") === "deed_teach_art", "the two events and guidance deed use their splash art");
}

function testGrandCodexWiki() {
  const { getCodexEntry, listCodexCategories, entriesInCategory, searchCodex,
    codexBacklinks, codexIdForGlossary, parseCodexText, validateCodexLinks } = Codex;
  const broken = validateCodexLinks();
  assert(broken.length === 0, `unresolved Codex links: ${JSON.stringify(broken)}`);

  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const glossary = ui.match(/const GLOSSARY = \{([\s\S]*?)\n\};/)[1];
  const glossaryKeys = [...glossary.matchAll(/^  (\w+):/gm)].map(match => match[1]);
  assert(glossaryKeys.length === 42 && Object.keys(GLOSSARY_TO_CODEX).length === glossaryKeys.length,
    "the Codex maps every glossary hint");
  for (const key of glossaryKeys) {
    assert(getCodexEntry(codexIdForGlossary(key)), `glossary entry ${key} resolves`);
  }

  const categories = listCodexCategories();
  const entries = categories.flatMap(cat => {
    const list = entriesInCategory(cat.id);
    assert(cat.count === list.length, `${cat.name} count matches its entries`);
    return list;
  });
  assert(categories.length === 11 && new Set(entries.map(entry => entry.id)).size === entries.length &&
    entries.length >= 250, "the category browser covers a unique index of 250+ entries");
  for (const article of CODEX_ARTICLES) assert(getCodexEntry(article.id)?.kind === "guide", article.id);
  const rowKeys = rows => rows.map(row => row[0]);
  const keys = rows => rows.map(row => row.key);
  const indices = rows => rows.map((_, i) => i);
  const catalogs = {
    realm: indices(D.REALMS), bodyrealm: indices(D.BODY_REALMS),
    root: rowKeys(D.ROOT_TYPES), physique: rowKeys(D.PHYSIQUES), bg: rowKeys(D.BACKGROUNDS),
    destiny: keys(D.BIRTH_DESTINIES), omen: indices(D.BIRTH_OMENS), synergy: keys(D.BIRTH_SYNERGIES),
    star: Object.keys(D.CONSTELLATION_BY_KEY), grade: keys(D.BIRTH_GRADES),
    method: keys(D.CULTIVATION_METHODS), tech: Object.keys(D.TECHNIQUES), move: rowKeys(D.MOVEMENT_ARTS),
    artifact: rowKeys(D.ARTIFACTS), sect: rowKeys(D.SECTS), dao: rowKeys(D.DAOS),
    clanrank: indices(D.CLAN_RANKS), noble: indices(D.NOBILITY_RANKS), decree: keys(D.IMPERIAL_DECREES),
    house: keys(D.RIVAL_CLANS), mortal: keys(D.MORTAL_OCCUPATIONS), region: rowKeys(D.REGIONS), era: rowKeys(D.ERAS),
    bloodline: keys(D.BLOODLINES), beast: D.SPIRIT_BEASTS.map(name => name.toLowerCase().replace(/[^a-z0-9]+/g, "_")),
    flame: keys(D.HEAVENLY_FLAMES), insect: keys(D.SPIRIT_INSECTS), pill: rowKeys(D.PILL_RECIPES),
    talisman: Object.keys(D.TALISMANS), formation: keys([...D.BATTLE_ARRAYS, ...D.ABODE_WARDS]),
    landmark: keys(D.WORLD_LANDMARKS), saga: Object.keys(Ev.ARC_META),
  };
  for (const [kind, ids] of Object.entries(catalogs)) {
    for (const key of ids) {
      assert(getCodexEntry(`${kind}:${key}`)?.id === `${kind}:${key}`, `missing ${kind}:${key}`);
    }
  }

  const links = parseCodexText("[[guide_body]] or [[realm:0|Start here]]");
  assert(links[0].label === getCodexEntry("guide_body").title && links[2].label === "Start here", "both wiki syntaxes parse");
  assert(codexBacklinks("bodyrealm:8").some(entry => entry.id === "guide_body"), "lore links generate backlinks");
  assert(codexBacklinks("realm:0").some(entry => entry.id === "realm:1"), "fact and body links generate backlinks");
  for (const term of ["cloud mist sect", "云雾宗", "cultivation", "flicker of talent"]) {
    assert(searchCodex(term).some(entry => entry.id === (term === "cultivation" ? "guide_cultivation" : "sect:cloudmist")),
      `Codex search finds ${term}`);
  }
  assert(searchCodex("footwork").some(entry => entry.id === "move:windstep"), "search indexes movement tags");
  assert(codexBacklinks("bloodline:void_star").some(entry => entry.id === "synergy:star_sovereign"),
    "resonance links include bloodline components");
  const c = L.bornCharacter(new E.RNG(91), "Reader", null, { rootKey: "heavenly" });
  c.awakened = true;
  const method = D.CULTIVATION_METHODS[0].key;
  c.activeMethod = method;
  const badges = getCodexEntry(`method:${method}`, c).badges;
  assert(badges.some(badge => badge.label === "Active") &&
    badges.some(badge => badge.label.includes(E.methodCompatibility(c, method).label)), "method badges use live player compatibility");
}

function testPolishInvariants() {
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const iconsSrc = readFileSync(new URL("../web/icons.js", import.meta.url), "utf8");
  const cssSrc = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");

  // 1. Every icon("...") referenced in ui.js exists in icons.js
  const iconKeys = new Set([...iconsSrc.matchAll(/^\s{2}([A-Za-z0-9_]+)\s*:/gm)].map(m => m[1]));
  for (const m of uiSrc.matchAll(/\bicon\(\s*["']([A-Za-z0-9_]+)["']/g)) {
    assert(iconKeys.has(m[1]), `icon("${m[1]}") in web/ui.js must exist in web/icons.js`);
  }

  // 2. Every showTip("...") and Wave 6-8 Glossary entry exists in GLOSSARY
  const glossMatch = uiSrc.match(/const GLOSSARY = \{([\s\S]*?)\n\};/);
  const glossKeys = new Set([...(glossMatch?.[1] || "").matchAll(/^\s{2}([A-Za-z0-9_]+)\s*:/gm)].map(m => m[1]));
  for (const k of ["clan", "bloodline", "grotto", "avatar", "weaponIntent", "insects", "haze", "abyss"]) {
    assert(glossKeys.has(k), `GLOSSARY must document ${k}`);
  }
  for (const m of uiSrc.matchAll(/showTip\(\s*["']([A-Za-z0-9_]+)["']/g)) {
    assert(glossKeys.has(m[1]), `showTip("${m[1]}") must exist in GLOSSARY`);
  }

  // 3. Every sw.js precached asset exists on disk
  for (const m of swSrc.matchAll(/"(\.\/[^"]+)"/g)) {
    const rel = m[1];
    if (rel === "./") continue;
    assert(existsSync(new URL(`../web/${rel.slice(2)}`, import.meta.url)), `sw.js precached file must exist: ${rel}`);
  }

  // 4. Live HUD alert chips, keyboard Escape/Anvil handler, full closeOverlay cleanup, and mobile/a11y CSS
  assert(uiSrc.includes("⚠ Clan Crisis") && uiSrc.includes("🏮 Assembly") && uiSrc.includes("🌠 Starfall") && uiSrc.includes("☄ Calamity"),
    "HUD chips surface live Clan Crisis, Assembly, Starfall, and Calamity alerts");
  assert(uiSrc.includes('e.key === "Escape"') && uiSrc.includes('document.getElementById("mg-forge-needle")') && uiSrc.includes('tag === "BUTTON"'),
    "keyboard listener handles Escape back/close and safe non-button Space/Enter Forge Anvil strike");
  assert(uiSrc.includes('r.tabIndex = 0;') && uiSrc.includes('r.setAttribute("role", "button")'),
    "tappable Character Sheet infoRows are keyboard-accessible");
  assert(uiSrc.includes("Golden Core (Realm 4+)"), "Soul Avatar Glossary accurately cites Golden Core (Realm 4+)");
  assert(uiSrc.includes("state.forgeMini = null;") && uiSrc.includes("state.talMini = null;") && uiSrc.includes("state.clanMini = null;"),
    "closeOverlay sweeps all transient mini-game states");
  assert(cssSrc.includes(".kv.tappable:focus-visible") && cssSrc.includes("prefers-reduced-motion") && cssSrc.includes("grid-template-columns: repeat(2, 1fr)"),
    "style.css includes focus-visible, reduced-motion, and mobile 2-column .game-seg wrap polish");
}

// Cultivation Methods / Breathing Styles (功法·吐纳法): the qi gate, root
// compatibility, tier scaling, every acquisition path and legacy migration.
function testCultivationMethodsSystem() {
  // ---- 1. Data catalog ----
  assert(D.TECHNIQUES.basic_breathing && Object.keys(D.TECHNIQUES).length > 10, "combat TECHNIQUES remain intact");
  assert(D.CULTIVATION_METHODS.length >= 22, `expected >= 22 cultivation methods, got ${D.CULTIVATION_METHODS.length}`);
  for (let t = 1; t <= 5; t++) {
    assert(D.METHOD_TIERS[t]?.cn && D.CULTIVATION_METHODS.some(m => m.tier === t), `tier ${t} (${D.METHOD_TIERS[t]?.cn}) is defined and populated`);
  }
  assert(D.METHOD_TIERS[1].cn === "凡阶" && D.METHOD_TIERS[5].cn === "仙阶", "tier names run 凡阶 → 仙阶");
  for (const aff of ["Any", "Balanced", "Metal", "Wood", "Water", "Ice", "Fire", "Earth", "Lightning", "Wind", "Dark", "Void", "Chaos"])
    assert(D.CULTIVATION_METHODS.some(m => m.affinities.includes(aff)), `some method covers the ${aff} affinity`);
  for (const m of D.CULTIVATION_METHODS) {
    for (const f of ["key", "name", "cn", "tier", "speedMult", "affinities", "strict", "rootBonus", "sectKey", "buyPrice", "minRealm", "maxRealmHint", "perk", "blurb"])
      assert(m[f] !== undefined, `method ${m.key} has field ${f}`);
    assert(D.CULTIVATION_METHOD_BY_KEY[m.key] === m, `CULTIVATION_METHOD_BY_KEY indexes ${m.key}`);
  }
  for (const s of D.SECTS) {
    const sm = D.SECT_METHODS[s[0]];
    assert(sm && D.CULTIVATION_METHOD_BY_KEY[sm.starter] && D.CULTIVATION_METHOD_BY_KEY[sm.starter].tier <= 2, `sect ${s[0]} grants a Tier 1-2 starter`);
    assert(sm.scriptures.length >= 1 && sm.scriptures.every(([k, r, cost]) => D.CULTIVATION_METHOD_BY_KEY[k] && r >= 0 && cost >= 0), `sect ${s[0]} keeps higher scriptures`);
  }
  const LINEAGE = ["sect", "noble", "royal", "demon", "hermit", "temple", "scholar", "fallen", "physician"];
  const HUMBLE = ["peasant", "beggar", "slave", "hunter", "nomad", "corsair", "merchant", "martial"];
  for (const bg of LINEAGE) assert(D.CULTIVATION_METHOD_BY_KEY[D.BACKGROUND_STARTER_METHOD[bg]]?.tier <= 2, `${bg} background starts with a Tier 1-2 method`);
  for (const bg of HUMBLE) assert(D.BACKGROUND_STARTER_METHOD[bg] === null, `${bg} background starts with no qi method`);

  const born = (bg, rootKey, seed, elements = null) => {
    const c = L.bornCharacter(new E.RNG(seed), `Method ${bg}`, "male", { backgroundKey: bg, rootKey });
    c.awakened = true; c.age = 20; c.alive = true;
    if (elements) c.root = { ...c.root, elements };
    return c;
  };
  for (const bg of LINEAGE) {
    const c = born(bg, "triple", 700100 + LINEAGE.indexOf(bg));
    assert(c.cultivationMethods.length === 1 && c.activeMethod && D.CULTIVATION_METHOD_BY_KEY[c.activeMethod].tier <= 2, `${bg} birth owns & circulates a starter method`);
    assert(E.canCultivateQi(c).ok, `${bg} child can cultivate qi once awakened`);
  }

  // ---- 2. No-method block + body-cultivation fallback ----
  const peasant = born("peasant", "heavenly", 700201, ["Fire"]);
  assert(Array.isArray(peasant.cultivationMethods) && peasant.cultivationMethods.length === 0 && peasant.activeMethod === null, "peasant birth knows no qi method");
  const gate0 = E.canCultivateQi(peasant);
  assert(!gate0.ok && /breathing method/.test(gate0.reason), "canCultivateQi refuses a methodless cultivator with guidance");
  assert(E.cultivationMethodSpeedMult(peasant) === 0 && E.cultivationSpeed(peasant) === 0, "no method → zero qi speed");
  const q0 = peasant.qi, age0 = peasant.age;
  const gq = E.gainQi(peasant, new E.RNG(1), 1.0);
  assert(peasant.qi === q0 && gq.length === 1 && gq[0].startsWith("⊘"), "gainQi refuses cleanly without a method");
  const cv = E.cultivate(peasant, new E.RNG(2), 3);
  assert(peasant.qi === q0 && peasant.age === age0 && cv[0].startsWith("⊘"), "cultivate refuses (no qi, no years spent)");
  peasant.abode = 1; peasant.abodeLocation = peasant.location;
  const sec = L.secludeInAbode(peasant, new E.RNG(3));
  assert(peasant.qi === q0 && sec[0].startsWith("⊘"), "abode / grotto seclusion refuses without a method");
  const mate = { nid: 99701, name: "Yun Shu", role: "companion", married: true, alive: true, realm: 2, qi: 0, daoHeart: 20, affinity: 80 };
  peasant.relationships.push(mate);
  const dc = E.dualCultivate(peasant, mate, new E.RNG(4));
  assert(!dc.ok && peasant.qi === q0, "dual cultivation refuses without a method");
  const t0 = peasant.temper || 0;
  E.temperBody(peasant, new E.RNG(5), 1.5);
  assert((peasant.temper || 0) > t0 || peasant.bodyRealm > 0, "body cultivation (temperBody) still works without a qi method");
  const rootless = born("noble", "none", 700202);
  assert(!E.canCultivateQi(rootless).ok && !E.methodCompatibility(rootless, "mortal_breathing").usable, "rootless 'none' can never circulate a method");
  const rt0 = rootless.temper || 0; E.temperBody(rootless, new E.RNG(6), 1.5);
  assert((rootless.temper || 0) > rt0 || rootless.bodyRealm > 0, "rootless body cultivation still advances");

  // ---- 3. Compatibility grades ----
  const fire = born("peasant", "heavenly", 700301, ["Fire"]);
  const g = (c, k) => E.methodCompatibility(c, k);
  assert(g(fire, "ember_heart").grade === "supreme" && g(fire, "ember_heart").mult === 1.38, "pure Fire root + Fire method → supreme ×1.38");
  const dual = born("peasant", "dual", 700302, ["Fire", "Wood"]);
  assert(g(dual, "ember_heart").grade === "harmonious" && g(dual, "ember_heart").mult === 1.18, "dual root sharing the element → harmonious ×1.18");
  assert(g(fire, "mortal_breathing").grade === "compatible" && g(fire, "mortal_breathing").mult === 1.0, "universal method → compatible ×1.00");
  assert(g(fire, "still_water").grade === "strained" && g(fire, "still_water").mult === 0.6 && g(fire, "still_water").usable, "clashing non-strict method → strained ×0.60 (usable)");
  const ice = born("peasant", "iceroot", 700303);
  for (const [c, k, why] of [[ice, "golden_crow", "pure Ice vs strict Fire"], [fire, "frost_moon", "Fire vs strict Ice/Water"], [fire, "chaos_genesis", "non-Chaos vs strict Chaos"], [rootless, "five_phase_circulation", "rootless"]]) {
    const r = g(c, k);
    assert(r.grade === "incompatible" && r.mult === 0 && r.usable === false && r.reason, `${why} → incompatible (unusable)`);
  }
  const water = born("peasant", "heavenly", 700304, ["Water"]);
  assert(g(water, "golden_crow").grade === "incompatible", "pure Water vs strict Fire → incompatible");
  const chaos = born("peasant", "chaos", 700305);
  assert(g(chaos, "chaos_genesis").grade === "supreme" && g(chaos, "ember_heart").grade === "harmonious" && g(chaos, "golden_crow").grade === "harmonious", "Chaos root harmonizes broadly (supreme on strict Chaos)");
  const triple = born("peasant", "triple", 700306, ["Metal", "Wood", "Earth"]);
  assert(g(triple, "five_phase_circulation").grade === "harmonious", "many-element root harmonizes with Five-Element methods");
  // Incompatible active method blocks qi; setActiveMethod refuses it.
  ice.cultivationMethods.push("golden_crow"); ice.activeMethod = "golden_crow";
  assert(!E.canCultivateQi(ice).ok && E.cultivationSpeed(ice) === 0, "an incompatible active method blocks qi cultivation");
  const iq = ice.qi; E.gainQi(ice, new E.RNG(7), 1.0);
  assert(ice.qi === iq, "gainQi refuses with an incompatible method");
  ice.activeMethod = null; ice.cultivationMethods.push("still_water");
  assert(!E.setActiveMethod(ice, "golden_crow").ok && E.setActiveMethod(ice, "still_water").ok && E.canCultivateQi(ice).ok, "setActiveMethod refuses clashes, accepts a kindred method");

  // ---- 4. Tier scaling & single application in cultivationSpeed ----
  const tri = born("peasant", "triple", 700401, ["Metal", "Wood", "Water"]);
  tri.realm = 3; tri.stage = 0;   // within every ladder method's maxRealmHint
  const ladder = ["five_phase_circulation", "five_elements_cycle", "nine_revolutions", "primordial_five", "five_emperors"];
  tri.cultivationMethods.push(...ladder);
  let prevMult = 0, prevSpd = 0;
  for (const k of ladder) {
    tri.activeMethod = k;
    const mult = E.cultivationMethodSpeedMult(tri), spd = E.cultivationSpeed(tri);
    assert(mult > prevMult && spd > prevSpd, `tier ${D.CULTIVATION_METHOD_BY_KEY[k].tier} method out-paces the tier below`);
    assert(Math.abs(mult - D.CULTIVATION_METHOD_BY_KEY[k].speedMult * 1.18) < 1e-9, `method mult = speedMult × compat (${k})`);
    if (prevMult) assert(Math.abs(spd / prevSpd - mult / prevMult) < 1e-9, "method multiplier is applied exactly once in cultivationSpeed");
    prevMult = mult; prevSpd = spd;
  }
  tri.activeMethod = "five_phase_circulation"; tri.realm = 3;
  const atHint = E.cultivationMethodSpeedMult(tri); tri.realm = 8;
  assert(E.cultivationMethodSpeedMult(tri) < atHint && E.cultivationMethodSpeedMult(tri) > 0, "a low-tier method tapers gently far above its maxRealmHint");
  const sw = born("peasant", "swordroot", 700402);
  sw.cultivationMethods.push("sword_qi"); sw.activeMethod = "sword_qi";
  assert(Math.abs(E.cultivationMethodSpeedMult(sw) - 1.35 * 1.15 * 1.38) < 1e-9, "rootBonus rewards the root a method was written for");
  const qBefore = sw.qi; E.gainQi(sw, new E.RNG(8), 0.5);
  assert(sw.qi > qBefore || sw.stage > 0, "with a usable method gainQi works");

  // ---- 5. Acquisition: (a) sects ----
  const recruit = born("peasant", "heavenly", 700501, ["Metal"]);
  recruit.realm = 2;
  assert(E.enrollInSect(recruit, "heavensword"), "enrolled in Heavenly Sword Sect");
  assert(recruit.cultivationMethods.includes("iron_marrow") && recruit.activeMethod === "iron_marrow" && E.canCultivateQi(recruit).ok, "joining a sect grants and activates its starter method");
  const offers = E.sectMethodOffers(recruit);
  assert(offers.some(o => o.key === "sword_qi" && o.rankOk) && offers.some(o => o.key === "heaven_sword_heart" && !o.rankOk), "Sect Pavilion lists rank-gated scriptures");
  recruit.contribution = 1000;
  assert(!E.learnSectMethod(recruit, "heaven_sword_heart").ok, "higher scripture refused below its rank");
  const sc0 = recruit.contribution;
  assert(E.learnSectMethod(recruit, "sword_qi").ok && recruit.contribution === sc0 - 90 && recruit.cultivationMethods.includes("sword_qi"), "Sect Pavilion sells a scripture for contribution");
  recruit.sectRank = 2;
  assert(E.learnSectMethod(recruit, "heaven_sword_heart").ok, "rising in rank unlocks the sect's higher scriptures");
  assert(E.setActiveMethod(recruit, "heaven_sword_heart").ok && E.methodCompatibility(recruit, "heaven_sword_heart").grade === "supreme", "switch to the Earth-tier sword canon");
  const joiner = born("beggar", "dual", 700502, ["Wood", "Water"]); joiner.realm = 1;
  const jm = E.attemptJoin(joiner, new E.RNG(17), "cloudmist");
  if (joiner.sectKey) assert(joiner.cultivationMethods.includes("cloud_mist_breath") && jm.some(l => /breathing style/.test(l)), "attemptJoin narrates the entry breathing style");

  // (b) market: Tier 1-2 everywhere, Tier 3 only in rich towns; live compatibility & purchase
  const buyer = born("peasant", "heavenly", 700503, ["Water"]);
  const markets = buyer.world.locations.filter(l => W.locMarket(l));
  const poor = markets.find(l => l.type !== "city" && (l.prosperity ?? 50) < 65), rich = markets.find(l => l.type === "city");
  assert(poor && rich, "world has both a modest market and a rich city");
  buyer.location = poor.id;
  const poorStock = E.marketMethods(buyer);
  assert(poorStock.length >= 8 && poorStock.every(o => o.method.tier <= 2 && !o.method.sectKey && o.compat && o.price > 0), "modest market sells Tier 1-2 open methods with live compatibility");
  buyer.location = rich.id;
  assert(E.marketMethods(buyer).some(o => o.method.tier === 3), "rich city adds Tier 3 methods");
  buyer.spiritStones = 0;
  assert(!E.buyCultivationMethod(buyer, "still_water").ok, "cannot buy a method you cannot afford");
  buyer.spiritStones = 500;
  const price = E.marketMethods(buyer).find(o => o.key === "still_water").price;
  const br = E.buyCultivationMethod(buyer, "still_water");
  assert(br.ok && buyer.spiritStones === 500 - price && buyer.activeMethod === "still_water" && E.canCultivateQi(buyer).ok, "buying a method deducts stones and lets you cultivate");
  assert(!E.buyCultivationMethod(buyer, "still_water").ok, "cannot buy a method twice");
  assert(!E.buyCultivationMethod(buyer, "glacial_moon").ok, "sect-guarded methods are not sold at market");

  // auctions: Tier 3-5 method lots
  buyer.spiritStones = 20000;
  buyer.world.gatherings = [{
    id: "auction_cm", type: "auction", locId: buyer.location, name: "Grand Auction",
    announceAge: buyer.age - 2, startAge: buyer.age, endAge: buyer.age + 2,
    lots: [{ key: "abyssal_tide", kind: "method", minimum: 400, ceiling: 450, attempts: 0, sold: false }],
    resolved: false, attendees: [],
  }];
  const ab = E.bidAtAuction(buyer, "abyssal_tide", 500, new E.RNG(9));
  assert(buyer.cultivationMethods.includes("abyssal_tide") && ab.some(l => /Abyssal Tide/.test(l)), "winning an auction method lot teaches the scripture");
  const arng = new E.RNG(10);
  for (let i = 0; i < 20; i++) { const k = E.rollMethodDrop(buyer, arng, 3, 5); assert(k && D.CULTIVATION_METHOD_BY_KEY[k].tier >= 3, "auction-grade drops are Tier 3-5"); }

  // (c) ruins & Secret Realms: Tier 2-5 drops
  const delver = born("peasant", "heavenly", 700504, ["Earth"]);
  const drng = new E.RNG(11);
  for (let i = 0; i < 20; i++) { const k = E.rollMethodDrop(delver, drng, 2, 5); assert(k && D.CULTIVATION_METHOD_BY_KEY[k].tier >= 2 && D.CULTIVATION_METHOD_BY_KEY[k].tier <= 5, "ruin drops are Tier 2-5"); }
  delver.realm = 3;   // deep enough to circulate whatever tier the realm yields
  const rc = E.recordRealmClear(delver, "pillfurnace", new E.RNG(12), 1);
  assert(delver.cultivationMethods.length === 1 && rc.some(l => /breathing method/.test(l)) && E.canCultivateQi(delver).ok, "clearing a Secret Realm can surface a lost scripture");
  let ruinFound = false;
  const ruiner = born("peasant", "heavenly", 700505, ["Wood"]);
  for (let s = 0; s < 400 && !ruinFound; s++) { ruiner.hp = ruiner.maxHp; ruiner.alive = true; E.adventure(ruiner, new E.RNG(800000 + s)); ruinFound = ruiner.cultivationMethods.length > 0; }
  assert(ruinFound && ruiner.cultivationMethods.every(k => D.CULTIVATION_METHOD_BY_KEY[k].tier >= 2), "exploring ruins can turn up a Tier 2+ breathing scripture");

  // (d) clan hall: ancestral (rank 0+), enshrined (rank 1+), enshrine (Elder+)
  const scion = born("fallen", "dual", 700506, ["Earth", "Metal"]);
  const clan = E.ensureClan(scion);
  assert(D.CULTIVATION_METHOD_BY_KEY[clan.ancestralMethod]?.tier === 1 && Array.isArray(clan.methods), "clan keeps a Tier 1 ancestral method and an enshrined list");
  scion.cultivationMethods = []; scion.activeMethod = null; clan.memberRank = 0; scion.age = 12;
  assert(E.claimClanMethod(scion).ok && scion.cultivationMethods.includes(clan.ancestralMethod) && E.canCultivateQi(scion).ok, "a clansman (rank 0) claims the ancestral method");
  scion.cultivationMethods.push("great_earth");
  assert(!E.enshrineClanMethod(scion, "great_earth").ok, "enshrining needs Elder rank");
  scion.age = 30; scion.realm = 4; clan.memberRank = 3;
  const st0 = clan.standing;
  assert(E.enshrineClanMethod(scion, "great_earth").ok && clan.methods.includes("great_earth") && clan.standing > st0, "an Elder enshrines a method in the Clan Hall");
  const cousin = born("fallen", "dual", 700507, ["Earth", "Wood"]);
  cousin.clan = clan; clan.memberRank = 0; cousin.age = 12;
  assert(!E.claimClanMethod(cousin, "great_earth").ok, "enshrined methods need Inner Clansman rank");
  clan.memberRank = 1; cousin.age = 16; cousin.realm = 2;
  assert(E.claimClanMethod(cousin, "great_earth").ok && cousin.cultivationMethods.includes("great_earth"), "an Inner Clansman studies an enshrined method");

  // (e) master guidance / teaching imparts a method
  const disciple = born("peasant", "heavenly", 700508, ["Fire"]);
  const master = { nid: 99702, name: "Elder Qiu", role: "master", alive: true, affinity: 60, realm: 5, techniques: [] };
  disciple.relationships.push(master);
  assert(L.relationActions(disciple, master).some(a => a.id === "seekmethod"), "a master offers to teach a breathing method");
  const tm = L.doRelationAction(disciple, master, "seekmethod", new E.RNG(13));
  assert(disciple.cultivationMethods.length === 1 && E.canCultivateQi(disciple).ok && tm.some(l => /breathing method/.test(l)), "a master imparts a usable method to a methodless disciple");
  const disciple2 = born("peasant", "heavenly", 700509, ["Water"]);
  disciple2.relationships.push(master);
  L.doRelationAction(disciple2, master, "mguidance", new E.RNG(14));
  assert(disciple2.cultivationMethods.length === 1 && E.canCultivateQi(disciple2).ok, "master guidance never leaves a rooted disciple without a method");

  // (f) heir succession & reincarnation / sealed spirit-will inherit methods
  const elder = born("peasant", "heavenly", 700510, ["Metal"]);
  elder.age = 60; elder.realm = 5;
  elder.cultivationMethods.push("iron_marrow", "heaven_sword_heart"); elder.activeMethod = "heaven_sword_heart";
  const heirChild = { nid: 99703, name: "Han Rui", kin: "Son", role: "family", alive: true, born: elder.age - 18, geno: { rootKey: "heavenly", physiqueKey: "ordinary" } };
  elder.relationships.push(heirChild);
  const heir = L.succeedAsHeir(elder, heirChild, new E.RNG(15));
  assert(heir.cultivationMethods.includes("iron_marrow") && heir.cultivationMethods.includes("heaven_sword_heart"), "the heir inherits the family's breathing methods");
  assert(heir.cultivationMethods.includes(heir.clan?.ancestralMethod || heir.cultivationMethods[0]), "the heir also carries the clan's ancestral method");
  const reborn = E.reincarnate(elder, new E.RNG(16), "Reborn Han");
  assert(reborn.cultivationMethods.includes("heaven_sword_heart"), "a reborn soul remembers its active breathing method");
  elder.realm = 7; E.sealSpiritWill(elder, "Breathe as the sword breathes.");
  const reborn2 = E.reincarnate(elder, new E.RNG(18), "Reborn Han II");
  assert(reborn2.cultivationMethods.includes("iron_marrow") && reborn2.cultivationMethods.includes("heaven_sword_heart"), "a sealed spirit-will carries every method across rebirth");
  const echo = E.recordLifeEcho(elder);
  assert(echo && echo.cultivationMethods.includes("heaven_sword_heart") && echo.activeMethod === "heaven_sword_heart", "Meta echoes persist the past life's methods");

  // ---- 6. Legacy save migration ----
  const legacy = born("peasant", "dual", 700601, ["Wood", "Fire"]);
  delete legacy.cultivationMethods; delete legacy.activeMethod;
  legacy.realm = 3; legacy.qi = 40;
  E.migrateSave(legacy);
  assert(Array.isArray(legacy.cultivationMethods) && legacy.cultivationMethods.length >= 1 && E.canCultivateQi(legacy).ok, "legacy cultivator migrates with a compatible starter");
  assert(E.methodCompatibility(legacy, legacy.activeMethod).mult >= 1, "migrated starter is at least compatible with the root");
  const legacyKid = born("peasant", "dual", 700602, ["Wood", "Fire"]);
  delete legacyKid.cultivationMethods; delete legacyKid.activeMethod;
  legacyKid.awakened = false; legacyKid.realm = 0; legacyKid.qi = 0;
  E.ensureCultivationMethods(legacyKid);
  assert(legacyKid.cultivationMethods.length === 0 && legacyKid.activeMethod === null, "an unawakened humble legacy child is not handed a method");
  const v1 = born("peasant", "triple", 700603, ["Metal", "Water", "Earth"]);
  delete v1.cultivationMethods; delete v1.activeMethod; v1.saveVersion = 1; v1.realm = 2;
  E.migrateSave(v1);
  assert(E.canCultivateQi(v1).ok, "a pre-v2 save cultivating qi keeps cultivating after migration");

  // ---- 7. UI wiring ----
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  const swSrc = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  for (const needle of ["function openCultivationMethods", "methodCard(w, c, qiGate)", "E.buyCultivationMethod", "E.learnSectMethod", "E.claimClanMethod", "E.enshrineClanMethod", "\"Cultivation Method 功法\"", "cultivationMethod: [", "disabled: !qiGate.ok"])
    assert(uiSrc.includes(needle), `ui.js wires cultivation methods: ${needle}`);
  assert(!swSrc.includes('"nineheavens-v88"'), "sw.js CACHE bumped for the cultivation-method UI");
}

// Imperial Clan & Court as a sect-surpassing cultivation & political path:
// clan Spirit-Array, Court Service for non-imperial prodigies, Commissions,
// Dragon-Vein Pool, Imperial Academy, Imperial Armory and the road to peerage.
function testImperialCultivationAndProdigyService() {
  const mk = (seed, bg = "peasant", rootKey = "dual") => {
    const c = L.bornCharacter(new E.RNG(seed), "Court Tester", "male", { backgroundKey: bg, rootKey });
    c.awakened = true; c.alive = true; c.age = 18; c.realm = 1; c.stage = 0; c.qi = 0;
    return withMethod(c);
  };
  // ---- 1. Clan Spirit-Array: a Sovereign Dynasty Clan surpasses an ordinary sect ----
  assert(D.CLAN_HALL_SPEED.join() === "0,0.08,0.18,0.32,0.55" && D.CLAN_HALL_BREAK.join() === "0,0.005,0.012,0.024,0.04", "clan hall tiers carry the Spirit-Array table");
  const s = mk(9101);
  E.ensureClan(s).hallTier = 0;
  s.sectKey = "cloudmist"; s.sectRank = 0;
  const sectSpeed = E.cultivationSpeed(s), sectBonus = E.sectSpeedBonus(s);
  assert(sectBonus > 0 && E.lineageSpeedBonus(s) === sectBonus, "a sect alone stacks exactly once");
  s.sectKey = null;
  s.realm = 4; s.luck = s.comprehension = s.soul = 10; s.happiness = 50; s.breakthroughPills = 0;
  const bareBreakAt = () => E.breakthroughChance(s);
  const bareBreak = bareBreakAt();
  s.realm = 1;
  const bare = E.cultivationSpeed(s);
  s.clan.hallTier = 4;
  assert(E.clanSpeedBonus(s) === 0.55 && E.clanBreakBonus(s) === 0.04, "the Immortal Dynasty Citadel gives +55% speed, +4% breakthrough");
  const clanSpeed = E.cultivationSpeed(s);
  assert(clanSpeed > sectSpeed && clanSpeed > bare, `Sovereign Dynasty Clan (${clanSpeed.toFixed(3)}) out-cultivates an ordinary sect (${sectSpeed.toFixed(3)})`);
  s.realm = 4;
  assert(bareBreak > 0.02 && bareBreak < 0.9 && Math.abs(bareBreakAt() - bareBreak - 0.04) < 1e-9, `the Citadel adds its breakthrough bonus once (${bareBreak} → ${bareBreakAt()})`);
  s.realm = 1;
  s.sectKey = "heavensword"; s.sectRank = 4;
  const hs = E.sectSpeedBonus(s);
  assert(Math.abs(E.lineageSpeedBonus(s) - (Math.max(hs, 0.55) + 0.35 * Math.min(hs, 0.55))) < 1e-9 && E.lineageSpeedBonus(s) < hs + 0.55, "sect + clan single-stack: the weaker adds only 35%");
  s.sectKey = null;
  // Ancestral Array: 1 Cultivation deed, (1.25 + tier×0.22)× qi, +2 Dao Heart, +4 contribution.
  const n0 = mk(9102, "noble");
  const nc = E.ensureClan(n0);
  assert(nc.hallTier === 1 && E.clanArrayStatus(n0).ok && E.clanArrayStatus(n0).mult === 1.47, "a noble's Timber Hall powers a 1.47× array");
  const contrib = nc.contribution, heart = n0.daoHeart ?? 10;
  const arr = E.clanArrayCultivate(n0, new E.RNG(4));
  assert(arr.ok && n0.qi > 0 && nc.contribution === contrib + 4 && n0.daoHeart === heart + 2, "array cultivation grants qi, Dao Heart and contribution");
  nc.hallTier = 0;
  assert(!E.clanArrayCultivate(n0, new E.RNG(4)).ok, "a weathered shrine has no array");
  const sealed = mk(9103, "noble"); sealed.cultivationMethods = []; sealed.activeMethod = null;
  assert(!E.clanArrayStatus(sealed).ok, "the array still needs a breathing method");

  // ---- 2. Imperial Court Service for a non-imperial prodigy ----
  const p = mk(9104);
  const capital = E.getImperialCapital(p);
  const away = p.world.locations.find(l => l.id !== capital.id);
  p.location = away.id;
  const nob = E.ensureNobility(p);
  assert(nob.courtService === false && nob.rank === 0 && !nob.imperialBlood && !E.courtAccess(p).ok, "a commoner starts outside the court");
  assert(!E.joinImperialCourt(p).ok, "self-presentation requires the capital");
  const young = mk(9105); young.age = 12; young.location = capital.id;
  assert(!E.joinImperialCourt(young).ok, "the court recruits none under fourteen");
  const dull = mk(9106, "peasant", "quad"); dull.realm = 0; dull.reputation = 0; dull.charm = 10; dull.location = capital.id;
  assert(!E.imperialServiceStatus(dull).ok && E.imperialServiceStatus(dull, { invited: true }).ok, "unproven talents need an invitation");
  p.location = capital.id;
  const rep = p.reputation || 0;
  const join = E.joinImperialCourt(p);
  assert(join.ok && nob.courtService && nob.courtFavor === 25 && nob.mandate === 10 && p.reputation === rep + 8, "entering service grants the retainer's seal, favour, mandate and renown");
  assert(E.courtAccess(p).ok && !E.joinImperialCourt(p).ok, "a retainer has court access and cannot enlist twice");

  // Commissions (1 Pursuit deed each in UI).
  {
    const unrest0 = capital.unrest || 0, stones0 = p.spiritStones;
    const com = E.doImperialCommission(p, "patrol_wards", new E.RNG(5));
    assert(com.ok && nob.courtFavor > 25 && p.spiritStones > stones0 && (capital.unrest || 0) <= unrest0, "patrolling the wards earns favour and stones and calms the capital");
    assert(!E.doImperialCommission(p, "patrol_wards", new E.RNG(5)).ok, "each commission runs once a year");
    assert(E.doImperialCommission(p, "escort_tribute", new E.RNG(6)).ok, "a Realm-1 retainer can escort tribute");
    assert(!E.imperialCommissionStatus(p, "suppress_rebels").ok && !E.imperialCommissionStatus(p, "guard_dragon_vein").ok, "realm gates guard harder commissions");
    assert(D.IMPERIAL_COMMISSIONS.length === 4 && D.IMPERIAL_SUPPLIES.length === 5, "4 commissions and 5 armory supplies");
  }

  // Dragon-Vein Pool: (1.75 + rank×0.12 + stability×0.003)× normal qi + 3 Dao Heart.
  const mult = E.dragonPoolMultiplier(p);
  assert(Math.abs(mult - (1.75 + (p.world.empire?.stability ?? 70) * 0.003)) < 1e-3 && mult > E.clanArrayStatus(n0).mult, "a retainer's pool multiplier follows rank and stability");
  const twin = mk(9104); twin.location = capital.id; twin.qi = 0; p.qi = 0; twin.stage = p.stage = 0;
  E.gainQi(twin, new E.RNG(77), 0.15);
  const dh = p.daoHeart ?? 10;
  const pool = E.imperialCultivate(p, "dragon_pool", new E.RNG(77));
  assert(pool.ok && p.daoHeart === dh + 3, "Dragon-Vein Pool meditation succeeds with +3 Dao Heart");
  assert(twin.stage === 0 && p.stage === 0, "one deed stays within the stage"); assert(p.qi > twin.qi * 1.7, `the pool out-gathers ordinary meditation (${p.qi.toFixed(1)} vs ${twin.qi.toFixed(1)})`);
  p.location = away.id;
  assert(!E.imperialCultivate(p, "dragon_pool", new E.RNG(1)).ok, "the pool lies beneath the capital");
  p.location = capital.id;

  // Imperial Academy: once a year, 15 favour, +Comprehension, +15 Insight, a court art.
  const fav = nob.courtFavor, comp = p.comprehension, ins = p.daoInsight || 0, techs = p.techniques.length;
  const acad = E.imperialCultivate(p, "academy", new E.RNG(8));
  assert(acad.ok && nob.courtFavor === fav - 15 && p.comprehension - comp >= 2 && p.comprehension - comp <= 3 && p.daoInsight === ins + 15 && p.techniques.length === techs + 1, "the Academy teaches comprehension, insight and a court art");
  assert(!E.imperialCultivate(p, "academy", new E.RNG(8)).ok, "the Academy lectures once a year");

  // Imperial Armory.
  nob.courtFavor = 150;
  const pills = p.pills, bp = p.breakthroughPills;
  assert(E.claimImperialSupply(p, "qi_pills", new E.RNG(1)).ok && p.pills === pills + 2 && nob.courtFavor === 135, "qi pills cost 15 favour");
  assert(E.claimImperialSupply(p, "break_pill", new E.RNG(1)).ok && p.breakthroughPills === bp + 1, "the Armory issues breakthrough pills");
  const st0 = p.spiritStones, hb0 = p.herbs;
  assert(E.claimImperialSupply(p, "grant_kit").ok && p.spiritStones === st0 + 80 && p.herbs === hb0 + 5, "the provision grant pays stones and herbs");
  const tk = p.techniques.length;
  assert(E.claimImperialSupply(p, "court_manual", new E.RNG(2)).ok && p.techniques.length === tk + 1 && [2, 3].includes(D.TECHNIQUES[p.techniques.at(-1)][1]), "the court manual teaches a Tier 2-3 technique");
  const canon = E.claimImperialSupply(p, "retainer_canon");
  const learned = p.cultivationMethods.at(-1);
  assert(canon.ok && E.methodOf(learned).tier === 2 && E.methodCompatibility(p, learned).usable, "the retainer canon is a compatible Profound method");
  p.location = away.id;
  assert(!E.claimImperialSupply(p, "qi_pills").ok, "a mere retainer must collect supplies in person");
  p.location = capital.id;

  // Peerage: the favour earned buys a barony; the dynasty now knows the name.
  nob.courtFavor = Math.max(nob.courtFavor, 40);
  const peer = E.petitionPeerage(p);
  assert(peer.ok && nob.rank === 1 && E.nobilityDragonQiBonus(p).cult > 0, "a retainer petitions their way into the peerage and Dragon Qi");
  p.location = away.id;
  assert(!E.imperialSupplyStatus(p, "qi_pills").ok, "a Baron still collects in person");
  nob.rank = 2; nob.courtFavor = 40;
  assert(E.imperialSupplyStatus(p, "qi_pills").ok && E.imperialSupplyStatus(p, "qi_pills").remote, "Viscounts receive supplies by courier");

  // ---- 3. Imperial Heir: Dragon Pool at the Citadel, free Academy ----
  const h = L.bornCharacter(new E.RNG(87531), "Lin Crown", null, { backgroundKey: "imperial_heir", rootKey: "swordroot" });
  h.awakened = true; h.age = 16;
  E.ensureClan(h);
  assert(E.imperialCultivationSite(h) && E.imperialCultivate(h, "dragon_pool", new E.RNG(3)).ok, "the heir meditates in the Dragon-Vein Pool");
  const hf = h.nobility.courtFavor;
  assert(E.imperialCultivate(h, "academy", new E.RNG(3)).ok && h.nobility.courtFavor === hf, "Imperial Blood attends the Academy free");
  assert(E.dragonPoolMultiplier(h) > mult, "a Prince-Regent's pool runs deeper than a retainer's");
  assert(E.clanArrayStatus(h).mult === 2.13, "the Citadel's Ancestral Array runs at 2.13×");

  // ---- 4. Prodigy recruitment event, legacy saves & splash coverage ----
  const ev = Ev.EVENTS.find(e => e.id === "imperial_prodigy_recruitment");
  const r = mk(9107); r.location = away.id; r.fame = r.fame || 0;
  assert(ev.cond(r), "a rising prodigy draws the Imperial Censor");
  ev.choices[0].result(r, new E.RNG(1), { stones: n => { r.spiritStones += n; } });
  assert(r.nobility.courtService && E.courtAccess(r).ok && !ev.cond(r), "accepting the censor's seal enters Court Service from afar");
  const legacy = mk(9108); delete legacy.nobility.courtService; delete legacy.nobility.commissions;
  assert(E.ensureNobility(legacy).courtService === false && typeof legacy.nobility.commissions === "object", "legacy saves migrate the service fields");
  for (const id of ["imperial_prodigy_recruitment", "imperial_court_patronage_offer", "imperial_clan_dragon_pool_surge"])
    assert(Assets.EVENT_SPLASH_MAP[id], `${id} has a splash card`);
  assert(Assets.EVENT_SPLASH_MAP.imperial_prodigy_recruitment === "ev_imperial_court" && Assets.EVENT_SPLASH_MAP.imperial_clan_dragon_pool_surge === "ev_clan_council", "imperial events map to court & council art");

  // ---- 5. UI wiring ----
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  for (const needle of ["Enter Imperial Service 入仕朝堂", "\"Pavilion\"", "Dragon-Vein Pool Meditation", "Imperial Academy Lecture", "Imperial Armory 御库", "Cultivate in Ancestral Array 宗祠灵阵修行", "Imperial Retainer · ", "function affiliationLabel"])
    assert(ui.includes(needle), `ui.js wires ${needle}`);
}

function testImperialHeirStanding() {
  const backgroundKey = "imperial_heir";
  const royalIndex = D.BACKGROUNDS.findIndex(([key]) => key === "royal");
  const origin = D.BACKGROUNDS[royalIndex + 1];
  assert(origin[0] === backgroundKey && origin[6] === 4, "Imperial Heir follows royal with rare roll weight");

  const c = L.bornCharacter(new E.RNG(87531), "Lin Crown", null, { backgroundKey, rootKey: "swordroot" });
  const clan = E.ensureClan(c);
  assert(clan.standing >= 360 && D.clanTierOf(clan.standing)[0] === 5 &&
    clan.hallTier === 4 && clan.wealth >= 2500, "the heir starts with a funded Sovereign Dynasty Clan and Citadel");
  assert(clan.kinsmen.length === 7 && clan.kinsmen.every(kin => kin.clanRank > 0), "the Citadel has a full roster of ranked kin");
  assert(clan.ancestralTablets.length === 3 && clan.ancestralTablets[0].name === c.origin.founder && clan.ancestralTablets.every(t=>c.familyTree.nodes.some(n=>n.name===t.name && n.realm===t.realm)), "the Citadel honours three storied ancestors");
  assert(clan.vault.length === 2 && clan.vault.every(item => D.ARTIFACT_BY_KEY[item.key]?.[3] === "Heaven"), "the vault holds two Heaven-grade heirlooms");
  assert(clan.manuals.includes("azure_cloud") && clan.manuals.includes("flowing_light"), "the dynasty keeps both technique manuals");
  assert(Object.values(clan.rivalClans).every(rival => rival.rel >= 25), "rival clans respect the dynasty");
  assert(clan.memberRank === 2 && clan.contribution === 160 && E.clanRankOf(c) === 0, "Deacon privileges respect the clan age gate");

  const nobility = E.ensureNobility(c);
  assert(nobility.rank === 6 && nobility.imperialBlood && nobility.courtFavor === 110 && nobility.mandate === 55, "the heir holds the Prince-Regent title with imperial blood and mandate");
  assert(nobility.fiefLocId === c.world.start && W.locById(c, nobility.fiefLocId).type === "city", "the fief is the capital");
  assert(E.nobilityDragonQiBonus(c).cult > 0 && !E.courtAccess(c).ok, "Dragon Qi flows from birth while the court is age-gated");
  c.age = D.COURT_MIN_AGE;
  assert(E.courtAccess(c).ok && E.clanRankOf(c) === 1, "the heir can attend court at fourteen and still awaits Deacon privileges");
  c.age = E.CLAN_LEADERSHIP_MIN_AGE;
  assert(E.clanRankOf(c) === 2, "the heir assumes Deacon privileges at sixteen");

  const starter = E.methodOf(c.activeMethod);
  const canon = D.IMPERIAL_METHOD_KEY;
  assert(starter.tier === 2 && starter.minRealm === 0 && starter.key === "sword_qi" &&
    E.methodCompatibility(c, starter.key).usable, "the heir can use a root-adapted Profound starter at Realm 0");
  assert(clan.methods.includes(starter.key) && clan.methods.includes(canon) && c.cultivationMethods.includes(canon), "the starter and canon are enshrined and the canon is already known");
  assert(!E.setActiveMethod(c, canon).ok, "the inherited canon respects its realm gate");
  c.realm = 1;
  assert(!E.setActiveMethod(c, canon).ok, "the inherited canon remains gated at Realm 1");
  c.realm = 2;
  assert(E.setActiveMethod(c, canon).ok, "the heir can switch to the inherited canon at Realm 2");

  const father = c.relationships.find(npc => npc.kin === "Father");
  const mother = c.relationships.find(npc => npc.kin === "Mother");
  assert(father?.occupation === "the Imperial Sovereign" && father.realm === 8 && father.geno.imperialBlood, "the father is a sovereign with imperial genetics");
  assert(mother?.occupation === "the Imperial Consort" && mother.realm === 7 && mother.geno.imperialBlood, "the mother is a consort with imperial genetics");
  assert(c.bloodline?.key === "azure_dragon" && c.bloodline.rank === 1 && c.birthSynergies.includes("dragon_dynasty"), "the heir has awakened Tier-1 Azure Dragon Blood and the dynasty synergy");
  assert(["comprehension", "constitution", "soul", "luck", "charm"].every(attr => c[attr] <= 44), "all five birth attributes stay within the first three tiers");
  assert(Codex.getCodexEntry("bg:imperial_heir")?.cn === "皇储" && Codex.validateCodexLinks().length === 0, "Imperial Heir is indexed and all Codex links resolve");
}

function testImperialClanIdentity() {
  const rng = new E.RNG(87531);
  const fresh = () => L.bornCharacter(new E.RNG(87531), "Lin Crown", "male", { backgroundKey: "imperial_heir", rootKey: "swordroot" });
  const fatherOf = c => c.relationships.find(n => n.kin === "Father");
  const heads = c => c.clan.kinsmen.filter(k => k.alive && k.clanRank >= 4);

  // ---- fresh birth: one father, one head of house, a Crown Heir standing ----
  const c = fresh();
  const father = fatherOf(c);
  assert(c.location === father.home && c.world.npcs.includes(father), "the heir's father is a denizen of the heir's own capital");
  const here = E.peopleHere(c).cultivators;
  assert(!here.some(n => E.sameNpc(n, father)) && !here.some(n => n.name === father.name),
    "the Sovereign father is listed once in People, under Family, not again among local cultivators");
  assert(E.clanPatriarch(c).person === father && c.clan.patriarchNid === father.nid && E.isClanPatriarch(c, father) &&
    father.clanRank === 4 && father.clanName === c.clan.name, "the reigning father is the imperial clan's Patriarch on his own record");
  assert(!heads(c).length && c.clan.kinsmen.length === 7 && c.clan.kinsmen.every(k => k.clanRank > 0) &&
    !c.clan.kinsmen.some(k => k.name === father.name), "no seeded kinsman holds a rival headship or duplicates the father");
  const st = E.clanStanding(c);
  assert(st.crownHeir && st.name === "Crown Heir" && st.cn === D.CROWN_HEIR_STANDING.cn && st.rank === 0 &&
    /Clansman privileges/.test(st.note) && /Deacon at 16/.test(st.note), "a child heir reads as Crown Heir, not a bare Clansman");
  assert(c.clan.memberRank === 2 && E.clanRankOf(c) === 0 && !E.canClanAction(c, "nurtureKinsman"), "Crown Heir standing keeps the age gates");
  c.age = 16;
  assert(E.clanRankOf(c) === 2 && E.canClanAction(c, "nurtureKinsman") && E.clanStanding(c).label === "Crown Heir · Deacon",
    "the Crown Heir takes up Deacon privileges at sixteen");
  c.realm = 6; c.clan.contribution = 9999; c.clan.standing = 9999; c.clan.memberRank = 3;
  const promo = E.clanPromotionStatus(c);
  assert(!promo.ready && promo.reqs.some(r => r.key === "headship" && !r.ok) && !E.promoteClanRank(c).ok && c.clan.memberRank === 3,
    "the headship cannot be taken from the reigning Sovereign by promotion");
  c.clan.memberRank = 4;
  assert(E.clanRankOf(c) === 3 && E.clanPatriarch(c).person === father, "a stale held headship yields to the reigning head");
  c.clan.memberRank = 2;

  // ---- a save written straight after birth: the father had no nid yet ----
  const lazy = JSON.parse(JSON.stringify(fresh()));
  const lazyFather = fatherOf(lazy);
  delete lazyFather.nid; // Simulate a save from before family generation assigned parent IDs.
  assert(lazyFather.nid == null && lazy.world.npcs.some(n => n.familyId === lazyFather.familyId && n.nid != null),
    "a legacy save serializes the father before the world assigns his nid");
  E.migrateSave(lazy, rng);
  assert(lazy.world.npcs.filter(n => n.familyId === lazyFather.familyId).length === 1 &&
    lazy.world.npcs.includes(fatherOf(lazy)) && fatherOf(lazy).nobilityRank === 7 &&
    !lazy.world.npcs.some(n => n.name === lazyFather.name && n.nobilityRank === 6),
  "loading re-joins the father with his world record instead of splitting off a Prince-Regent clone");

  // ---- a serialized pre-fix save: duplicate records, a split clone, a rival patriarch, a namesake ----
  const played = fresh();
  E.ensureEmpire(played, rng);
  const legacy = JSON.parse(JSON.stringify(played));
  const lf = fatherOf(legacy);
  delete legacy.clan.patriarchNid;
  delete lf.clanRank; delete lf.clanName;
  legacy.clan.kinsmen[0].clanRank = 4;                           // the old seed's second Patriarch
  const worldCopy = legacy.world.npcs.find(n => n.nid === lf.nid);
  delete lf.courtFavor;
  worldCopy.courtFavor = 111;                                      // recorded only on the world copy
  legacy.world.npcs.push({ ...worldCopy, bonds: [{ kind: "friend", nid: 4242 }] });   // the same man twice in the world
  legacy.relationships.push({ nid: lf.nid, name: lf.name, alive: true, role: "court", affinity: 10, staleCopy: true });
  const clone = { ...worldCopy, nid: legacy.world._nid++, nobilityRank: 6, title: "Prince-Regent", mandate: 0,
    bonds: [{ kind: "friend", nid: 4243 }], cloneOnly: 7 };
  legacy.world.npcs.push(clone);                                   // the split a pre-fix load left behind
  const friend = legacy.world.npcs.find(n => n.alive && n.nid !== lf.nid && n.familyId == null && !n.courtOffice);
  (friend.bonds ||= []).push({ kind: "friend", nid: clone.nid });
  const namesake = { ...worldCopy, nid: legacy.world._nid++, nobilityRank: 0, title: null, courtOffice: undefined, bonds: [] };
  delete namesake.familyId; delete namesake.kin;
  namesake.role = "rogue";
  legacy.world.npcs.push(namesake);                                // an unrelated man who shares the name
  const affinity = lf.affinity;
  E.migrateSave(legacy, rng);
  const lf2 = fatherOf(legacy);
  const records = list => list.filter(n => n.nid === lf2.nid);
  assert(records(legacy.relationships).length === 1 && records(legacy.world.npcs).length === 1 &&
    legacy.world.npcs.includes(lf2), "migration folds duplicate records of the father into one shared person");
  assert(lf2.kin === "Father" && lf2.affinity === affinity && lf2.familyId && lf2.alive && lf2.nobilityRank === 7 &&
    lf2.courtOffice === "sovereign" && lf2.courtFavor === 111 && lf2.staleCopy && lf2.bonds.some(b => b.nid === 4242),
  "the merged father keeps kinship, affinity, family-tree link, office, life and bonds");
  assert(legacy.familyTree.nodes.filter(n => n.id === lf2.familyId).length === 1, "the family tree keeps a single node for the father");
  assert(!legacy.world.npcs.some(n => n.nid === clone.nid) && lf2.cloneOnly === 7 && lf2.nobilityRank === 7 &&
    lf2.bonds.some(b => b.kind === "friend" && b.nid === 4243) &&
    legacy.world.npcs.find(n => n.nid === friend.nid).bonds.some(b => b.kind === "friend" && b.nid === lf2.nid),
  "a split clone is folded back into the father and bonds to it follow him");
  const keptNamesake = legacy.world.npcs.find(n => n.nid === namesake.nid);
  assert(keptNamesake && keptNamesake !== lf2 && keptNamesake.name === lf2.name && keptNamesake.alive,
    "an unrelated namesake is never merged into the father");
  legacy.location = keptNamesake.home;
  assert(E.peopleHere(legacy).cultivators.includes(keptNamesake) && !E.peopleHere(legacy).cultivators.includes(lf2),
    "People still lists the namesake while the father appears only under Family");
  assert(legacy.clan.patriarchNid === lf2.nid && lf2.clanRank === 4 && !heads(legacy).length &&
    legacy.clan.kinsmen[0].clanRank === 3 && E.clanStanding(legacy).crownHeir, "migration seats the Sovereign as Patriarch and restores Crown Heir standing");
  const again = JSON.parse(JSON.stringify(legacy));
  E.migrateSave(again, rng);
  assert(fatherOf(again).clanRank === 4 && again.clan.patriarchNid === fatherOf(again).nid && !heads(again).length &&
    again.world.npcs.filter(n => n.name === lf2.name).length === 2, "a reconciled save round-trips unchanged");

  // ---- succession: the player inherits the headship with the throne ----
  const s = fresh();
  s.age = 30; s.realm = 6; s.awakened = true;
  const sf = fatherOf(s);
  sf.alive = false;
  E.resolveImperialSuccession(s, sf, rng);
  assert(s.world.throneVacant && s.clan.patriarchNid === null && !heads(s).length && E.clanPatriarch(s) === null &&
    !E.isClanPatriarch(s, sf), "a fallen Sovereign no longer heads the house; the headship waits on the throne");
  assert(E.clanStanding(s).crownHeir && E.clanStanding(s).name === "Crown Heir", "the claimant remains Crown Heir until crowned");
  s.location = E.getImperialCapital(s).id;
  Object.assign(s.nobility, { courtFavor: 100, mandate: 100 });
  assert(E.claimDragonThrone(s).ok, "the heir claims the vacant throne");
  assert(s.clan.patriarchNid === "player" && E.clanPatriarch(s).isPlayer && E.clanRankOf(s) === 4 && !heads(s).length &&
    !E.clanStanding(s).crownHeir && E.clanStanding(s).name === "Patriarch", "the new Sovereign heads the house as Patriarch");

  // ---- abdication: a living father yields both throne and headship ----
  const a = fresh();
  a.age = 30; a.realm = 6; a.awakened = true; a.location = E.getImperialCapital(a).id;
  Object.assign(a.nobility, { courtFavor: 200, mandate: 100 });
  const af = fatherOf(a);
  assert(E.claimDragonThrone(a).ok && a.clan.patriarchNid === "player" && af.alive && af.clanRank === 3 &&
    !E.isClanPatriarch(a, af), "an abdicating father sits among the elders, not as a second head");

  // ---- another eligible relative succeeds: the headship moves with the crown ----
  const r = fresh();
  r.age = 20;
  r.backgroundKey = "noble";                                     // no longer holds a claim of their own
  r.nobility.rank = 5;
  r.statePreceptor = { locId: E.getImperialCapital(r).id };     // a child of the throne stays in the line unless they serve as Preceptor
  const rf = fatherOf(r);
  rf.alive = false;
  E.resolveImperialSuccession(r, rf, rng);
  const ruler = E.getSittingSovereign(r)?.person;
  assert(ruler && r.relationships.includes(ruler) && ruler !== rf && ruler.nobilityRank === 7, "an imperial relative takes the throne");
  assert(r.clan.patriarchNid === ruler.nid && ruler.clanRank === 4 && E.isClanPatriarch(r, ruler) && !heads(r).length &&
    r.world.npcs.filter(n => n.nobilityRank === 7 && n.alive).length === 1, "the successor relative heads the house without a duplicate");
  assert(!E.clanStanding(r).crownHeir, "a cadet without a claim is not shown as Crown Heir");

  // ---- the UI reads the same model ----
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  for (const needle of ["E.peopleHere(c)", "E.uniquePeople(", "E.clanStanding(c)", "E.clanPatriarch(c)", "E.isClanPatriarch(state.c, n)", "Head of House"])
    assert(ui.includes(needle), `ui.js uses ${needle}`);
  assert(!/n\.alive && n\.home === c\.location\);/.test(ui), "People no longer lists local residents without excluding known relatives");
}

// Every NPC — bond, relative, spouse, disciple, clansman or stranger — is one
// record with one name: no copies after save/load or succession, and no living
// namesakes to read as the same person listed twice.
function testEveryNpcIsOnePerson() {
  const living = c => {
    const pop = Array.isArray(c.world?.npcs) ? c.world.npcs : [];
    return [...new Set([...c.relationships, ...pop, ...(c.clan?.kinsmen || [])])].filter(n => n?.alive);
  };
  const audit = (c, where) => {
    const byNid = new Map();
    for (const n of [...c.relationships, ...(c.world?.npcs || [])]) {
      if (n?.nid == null) continue;
      assert(!byNid.has(n.nid) || byNid.get(n.nid) === n, `${where}: ${n.name} (nid ${n.nid}) is held by two records`);
      byNid.set(n.nid, n);
    }
    const names = new Map();
    for (const n of living(c)) {
      assert(n.name !== c.name, `${where}: ${n.name} shares the player's name`);
      assert(!names.has(n.name), `${where}: two living people are both named ${n.name} (${names.get(n.name)?.role}/${n.role})`);
      names.set(n.name, n);
    }
    const here = E.peopleHere(c).cultivators;
    assert(!here.some(h => c.relationships.some(r => E.sameNpc(r, h))), `${where}: People lists a known bond again among locals`);
  };
  const bgs = D.BACKGROUNDS.map(b => b.key);
  for (let seed = 1; seed <= 8; seed++) {
    const rng = new E.RNG(seed * 7919);
    let c = L.bornCharacter(rng, `Unity ${seed}`, seed % 2 ? "male" : "female", { backgroundKey: bgs[(seed * 5) % bgs.length] });
    audit(c, `seed ${seed} birth`);
    for (let y = 0; y < 70 && c.alive; y++) {
      L.ageUp(c, rng);
      if (c.age >= 16) {
        const r = rng.random();
        if (r < 0.3) L.mingle(c, rng);
        else if (r < 0.5) { const loc = c.world.npcs.filter(n => n.alive && n.home === c.location); if (loc.length) L.acquaintDenizen(c, rng.choice(loc), rng); }
        else if (r < 0.6) { const f = c.relationships.find(n => n.alive && !L.courtshipBlock(c, n)); if (f) L.marry(c, f, rng); }
        else if (r < 0.75) { const sp = L.livingSpouses(c)[0]; if (sp) L.tryForChild(c, sp, rng); }
        else if (c.realm >= 4) L.takeDisciple(c, rng);
        else E.meetNew(c, rng);
      }
      audit(c, `seed ${seed} age ${c.age}`);
      if (y % 11 === 5) { c = JSON.parse(JSON.stringify(c)); E.migrateSave(c, rng); audit(c, `seed ${seed} reload at ${c.age}`); }
    }
    const heir = L.eligibleHeirs(c)[0];
    if (heir) { c = L.succeedAsHeir(c, heir, rng); audit(c, `seed ${seed} heir`); }
  }

  // ---- older saves: copies of non-family bonds fold back into one person ----
  const rng = new E.RNG(424242);
  const c = L.bornCharacter(rng, "Unity Legacy", "female", { backgroundKey: "martial" });
  c.age = 30; c.awakened = true; c.realm = 4;
  const locals = c.world.npcs.filter(n => n.alive && n.home === c.location && !c.relationships.includes(n));
  const friend = locals[0], pupil = locals.find(n => n !== friend && n.realm < c.realm) || locals[1];
  Object.assign(friend, { role: "friend", affinity: 40, met: true }); c.relationships.push(friend); E.linkWorldNpc(c, friend);
  L.takeDisciple(c, rng, pupil);
  const saved = JSON.parse(JSON.stringify(c));
  const fCopy = saved.world.npcs.find(n => n.nid === friend.nid);
  saved.world.npcs.push({ ...fCopy, bonds: [{ kind: "friend", nid: 9001 }] });            // the friend twice in the world
  saved.relationships.push({ nid: pupil.nid, name: pupil.name, alive: true, role: "disciple", affinity: 55, kin: "Disciple" });   // the pupil twice in bonds
  // a pre-fix house roster: a kinsman sharing a relative's name, and twin prodigies
  const relative = saved.relationships.find(n => n.role === "family" && n.alive);
  saved.clan.kinsmen[0].name = relative.name;
  saved.clan.kinsmen.push({ ...saved.clan.kinsmen[1], id: "k_prod_twin" });
  E.migrateSave(saved, rng);
  for (const who of [friend, pupil]) {
    assert(saved.relationships.filter(n => n.nid === who.nid).length === 1 && saved.world.npcs.filter(n => n.nid === who.nid).length === 1,
      `${who.role} ${who.name} is one record after loading`);
    assert(saved.world.npcs.includes(saved.relationships.find(n => n.nid === who.nid)), `${who.name}'s bond and world record are the same person`);
  }
  assert(saved.world.npcs.find(n => n.nid === friend.nid).bonds.some(b => b.nid === 9001), "a merged friend keeps the copy's bonds");
  audit(saved, "legacy load");
  assert(saved.clan.kinsmen[0].name !== relative.name && saved.clan.kinsmen.find(k => k.id === "k_prod_twin").name !== saved.clan.kinsmen[1].name,
    "namesake kinsmen are renamed so the roster lists distinct people");
  const again = JSON.parse(JSON.stringify(saved));
  E.migrateSave(again, rng);
  assert(again.clan.kinsmen.map(k => k.name).join() === saved.clan.kinsmen.map(k => k.name).join(), "kinsman names are stable once distinct");

  // ---- the name guard itself ----
  const taken = new Set();
  const g = new E.RNG(7);
  const before = E.npcName(new E.RNG(7));
  assert(E.npcName(g) === before, "without a guard, names roll exactly as before");
  const crowd = { name: "Crowd", relationships: Array.from({ length: 3000 }, (_, i) => ({ alive: true, name: E.npcName(new E.RNG(i)) })) };
  for (const n of crowd.relationships) taken.add(n.name);
  for (let i = 0; i < 200; i++) assert(!taken.has(E.freshNpcName(crowd, new E.RNG(10000 + i))), "a fresh name avoids every living name");
}

function testBirthSystemOverhaul() {
  // 1. Catalog completeness: 24 destinies, 18 backgrounds, 20 omen imprints, 12 roots, 10 synergies
  assert(D.BIRTH_DESTINIES.length >= 24, `expected >= 24 Innate Destinies, got ${D.BIRTH_DESTINIES.length}`);
  assert(D.BIRTH_OMEN_IMPRINTS.length === D.BIRTH_OMENS.length, "every birth omen has a lasting imprint");
  for (const bg of D.BACKGROUNDS) {
    assert(D.BACKGROUND_PROFILES[bg[0]]?.originSummary, `background ${bg[0]} has an origin profile`);
  }
  for (const r of D.ROOT_TYPES) {
    assert(D.ROOT_EFFECTS[r[0]] !== undefined, `root ${r[0]} has a ROOT_EFFECTS entry`);
  }
  for (const d of D.BIRTH_DESTINIES) {
    assert(D.DESTINY_TIERS[d.tier] && d.blurb && d.cn, `destiny ${d.key} is well-formed`);
    const c = L.bornCharacter(new E.RNG(110001), "DestTest", null, { destinyKey: d.key });
    assert(c.destinies.includes(d.key), `opts.destinyKey honors ${d.key}`);
  }

  // 2. Random birth spread: Natal Star, 2-3 Destinies, Birthplace matching biome, Fate Grade
  const seenDest = new Set(), seenNatal = new Set(), seenGrades = new Set();
  for (let s = 0; s < 80; s++) {
    const c = L.bornCharacter(new E.RNG(120000 + s), `Soul ${s}`, null);
    assert(c.destinies.length >= 2 && c.destinies.length <= 3, `birth rolls 2-3 destinies (got ${c.destinies.length})`);
    assert(D.CONSTELLATION_BY_KEY[c.natalConstellation], "birth rolls valid Natal Constellation");
    assert(c.birthplace && c.birthLocId != null, "birth places soul at a named birthplace");
    for (const dk of c.destinies) seenDest.add(dk);
    seenNatal.add(c.natalConstellation);
    seenGrades.add(D.computeBirthGrade(c).key);
  }
  assert(seenDest.size >= 15, `random births spread across destinies (got ${seenDest.size})`);
  assert(seenNatal.size >= 6, `random births spread across constellations (got ${seenNatal.size})`);
  assert(seenGrades.size >= 2, `random births span multiple Fate Grades (got ${seenGrades.size})`);

  // Background birthplace biome & starting kit wiring
  const demonC = L.bornCharacter(new E.RNG(121001), "Mo Yu", "male", { backgroundKey: "demon" });
  assert(demonC.region === "demonwastes" && demonC.techniques.includes("blood_refine") && demonC.karma < 0,
    "demon background starts in Demon Wastes with Blood Refining Manual and negative karma");
  const nomadC = L.bornCharacter(new E.RNG(121002), "Ba Tu", "male", { backgroundKey: "nomad" });
  assert(nomadC.region === "starfall" && nomadC.movementArts.includes("windstep"),
    "nomad background starts on Starfall Frontier with Wind-Treading Step");
  const sectC = L.bornCharacter(new E.RNG(121003), "Qing Yun", "female", { backgroundKey: "sect" });
  assert(sectC.pills >= 1 && sectC._scouted && sectC.inventory.includes("Jade Recommendation Token"),
    "sect background begins with Qi Pill and Jade Recommendation Token");

  // 3. Cross-system wiring & Natal Star Resonance (no double-stack!)
  const swordSoul = L.bornCharacter(new E.RNG(122001), "Jian Xin", "male", {
    rootKey: "swordroot", physiqueKey: "swordheart", backgroundKey: "martial",
    constellationKey: "white_tiger", destinyKey: "sword_embryo", omenIndex: 3,
  });
  swordSoul.awakened = true; swordSoul.realm = 4; swordSoul.age = 24; withMethod(swordSoul);
  assert(D.evaluateBirthSynergies(swordSoul).includes("peerless_sword"), "Peerless Sword Embryo synergy activates");
  const baseWiExp = swordSoul.weaponIntent?.exp || 0;
  E.gainWeaponIntent(swordSoul, 20, "sword");
  assert(swordSoul.weaponIntent.exp - baseWiExp > 20, "swordroot + sword_embryo + synergy accelerates Weapon Intent gain");

  // Natal Star Resonance toggles cleanly and does not double-stack atkBonus
  swordSoul.world.constellation = "void_eclipse"; // inactive (same 0.02 base cultBonus as white_tiger)
  const spdOff = E.cultivationSpeed(swordSoul);
  const atkOff = C.playerCombatStats(swordSoul).atk;
  const powOff = E.basePower(swordSoul, true);
  swordSoul.world.constellation = "white_tiger"; // matches natalConstellation!
  assert(E.isNatalStarActive(swordSoul), "Natal Star Resonance active when world constellation matches");
  const spdOn = E.cultivationSpeed(swordSoul);
  const atkOn = C.playerCombatStats(swordSoul).atk;
  const powOn = E.basePower(swordSoul, true);
  assert(spdOn > spdOff * 1.08, `Natal Star Resonance accelerates cultivation (${spdOff.toFixed(1)} -> ${spdOn.toFixed(1)})`);
  assert(atkOn > atkOff && powOn > powOff, "Natal Star Resonance boosts combat attack");
  const atkRatio = atkOn / atkOff;
  assert(atkRatio < 1.25, `combat atk does not double-stack Natal Star + birth atkBonus (ratio ${atkRatio.toFixed(3)})`);

  // Rootless Body Sovereign synergy + lifespan + tempering
  const bodyKing = L.bornCharacter(new E.RNG(122002), "Tie Gu", "male", {
    rootKey: "none", physiqueKey: "titan", backgroundKey: "slave", destinyKey: "iron_will", omenIndex: 9,
  });
  assert(D.evaluateBirthSynergies(bodyKing).includes("body_sovereign"), "Heaven-Defying Body Sovereign synergy triggers");
  assert(bodyKing.maxAge > D.REALMS[0][3] + 20, `omen + synergy lifespan bonus extends maxAge (${bodyKing.maxAge})`);

  // Alchemy, Toxicity, Market, Grotto/Abode discounts, Flames, Arrays, Appraisal, Abyss, Vows, Bloodline Atavism
  const pillSage = L.bornCharacter(new E.RNG(122003), "Dan Sheng", "female", {
    backgroundKey: "physician", destinyKey: "pill_tongue", constellationKey: "vermilion_phoenix", omenIndex: 10,
  });
  assert(D.evaluateBirthSynergies(pillSage).includes("born_pill_sage"), "Alchemical Grandmaster Born synergy activates");
  assert(E.alchemyAssistBonus(pillSage) > 0.20, "physician + pill_tongue + synergy raises alchemyAssistBonus");
  E.addPillToxicity(pillSage, "crude");
  assert(pillSage.pillToxicity < 6, `pill toxicity reduced by birth toxMult (${pillSage.pillToxicity})`);

  const grottoSoul = L.bornCharacter(new E.RNG(122004), "Dong Tian", "male", { rootKey: "voidroot", destinyKey: "grotto_embryo" });
  assert(L.abodeUpgradeCost(grottoSoul) < D.ABODES[0][3], "grotto_embryo + voidroot discounts Abode upgrade cost");

  const flameSoul = L.bornCharacter(new E.RNG(122005), "Yan Zi", "male", { destinyKey: "flame_kissed" });
  assert(flameSoul.discoveredFlames.includes("earth_core"), "flame_kissed starts with Earth-Core Flame trail");
  const flameTrial = MG.createFlameTrial(flameSoul, "earth_core", new E.RNG(122006));
  const plainSoul = L.bornCharacter(new E.RNG(122005), "Plain", "male", { backgroundKey: "peasant", destinyKey: "silver_tongue", omenIndex: 6 });
  const plainFlameTrial = MG.createFlameTrial(plainSoul, "earth_core", new E.RNG(122006));
  assert(flameTrial.control > plainFlameTrial.control, "flame_kissed starts with higher Flame Subjugation control");

  const starSoul = L.bornCharacter(new E.RNG(122007), "Xing Zi", "female", { destinyKey: "starfall_child" });
  assert(starSoul.starCores >= 1, "starfall_child starts with 1 Star-Core");
  assert(MG.createAppraisalTrial(starSoul, "cracked_embryo", new E.RNG(122008)).probesLeft >= 4, "starfall_child gains extra Appraisal probe");

  const bloodSoul = L.bornCharacter(new E.RNG(122009), "Long Xue", "male", { physiqueKey: "dragon", destinyKey: "bloodline_atavism" });
  assert(bloodSoul.latentBloodline === "azure_dragon" && !bloodSoul.bloodline, "bloodline_atavism seeds dormant matching bloodline before Age 6");
  bloodSoul.age = D.AWAKENING_AGE - 1;
  L.ageUp(bloodSoul, new E.RNG(122010));
  assert(bloodSoul.awakened && bloodSoul.bloodline?.key === "azure_dragon", "Age-6 Awakening awakens dormant bloodline_atavism bloodline");

  // Tribulation softening vs Heaven-Defying Anomaly
  const thunderC = L.bornCharacter(new E.RNG(122011), "Lei", "male", { rootKey: "thunderroot", omenIndex: 3, backgroundKey: "temple", destinyKey: "vow_keeper" });
  const jealousC = L.bornCharacter(new E.RNG(122011), "Ni Tian", "male", { rootKey: "quad", omenIndex: 5, backgroundKey: "demon", destinyKey: "heaven_jealousy" });
  thunderC.realm = 4; jealousC.realm = 4; thunderC.awakened = true; jealousC.awakened = true;
  assert(MG.createTribulationTrial(thunderC, new E.RNG(122012)).integrity > MG.createTribulationTrial(jealousC, new E.RNG(122012)).integrity,
    "thunderroot/temple softens Tribulation Trial while heaven_jealousy intensifies it");

  // 4. Heir Destiny Inheritance, Reincarnation Bias & Legacy Save Migration
  const parent = L.bornCharacter(new E.RNG(123001), "Lin Patriarch", "male", { destinyKey: "sword_embryo", backgroundKey: "noble" });
  assert(E.playerGenome(parent).destinyKey === "sword_embryo", "playerGenome carries heritable destiny");
  let inheritedDest = false;
  for (let i = 0; i < 12; i++) {
    const g = E.inheritGenome(E.playerGenome(parent), E.rollGenome(new E.RNG(123100 + i)), new E.RNG(123200 + i));
    if (g.destinyKey === "sword_embryo") { inheritedDest = true; break; }
  }
  assert(inheritedDest, "children can inherit a parent's heritable Innate Destiny");
  const child = { name: "Lin Heir", kin: "Son", sex: "male", alive: true, born: 0, geno: { rootKey: "dual", physiqueKey: "swordheart", appearanceKey: "comely", destinyKey: "sword_embryo" } };
  parent.age = 36;
  const heir = L.succeedAsHeir(parent, child, new E.RNG(123005));
  assert(heir.destinies.includes("sword_embryo"), "succeedAsHeir preserves child's inherited destiny");

  const oldSage = L.bornCharacter(new E.RNG(123010), "Old Sage", "female");
  oldSage.realm = 6; oldSage.karma = 120; oldSage.daos = ["sword", "karma"];
  const reborn = L.reincarnateLife(oldSage, new E.RNG(123011), "Reborn Sage");
  assert(reborn.destinies.length >= 2 && D.CONSTELLATION_BY_KEY[reborn.natalConstellation] && reborn.birthGrade,
    "reincarnated soul rolls full birth destinies, natal star & Fate Grade");

  const legacySave = { saveVersion: 1, name: "Ancient Save", age: 20, realm: 2, omen: D.BIRTH_OMENS[3][0] };
  E.migrateSave(legacySave, new E.RNG(123020));
  assert(legacySave.omenIndex === 3 && legacySave.omenKey === "clear_lightning" && D.CONSTELLATION_BY_KEY[legacySave.natalConstellation] && Array.isArray(legacySave.destinies),
    "migrateSave backfills omenIndex, omenKey, natalConstellation & destinies cleanly");

  // 5. New birth events resolve cleanly & UI/Glossary integrity
  const newEvIds = ["birth_natal_star_vigil", "birth_omen_echo", "birth_destiny_manifest", "birth_origin_calling"];
  for (const id of newEvIds) {
    const ev = EVENTS.find(e => e.id === id);
    assert(ev, `birth event ${id} registered in EVENTS`);
    assert(Assets.EVENT_SPLASH_MAP[id], `birth event ${id} mapped in EVENT_SPLASH_MAP`);
    for (const ch of ev.choices) {
      const tc = L.bornCharacter(new E.RNG(124001), "EvSoul", "female", { destinyKey: "sword_embryo", backgroundKey: "fallen", omenIndex: 14 });
      tc.awakened = true; tc.age = 16; tc.realm = 2;
      const out = ch.result(tc, new E.RNG(124002), {
        qi: () => {}, happy: () => {}, heal: () => {}, stones: n => { tc.spiritStones += n; },
        herbs: n => { tc.herbs += n; }, karma: n => { tc.karma += n; }, note: () => {},
      });
      assert(Array.isArray(out) && out.length > 0, `choice in ${id} resolves cleanly`);
    }
  }
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(uiSrc.includes("function openFateRoll") && uiSrc.includes("✦ Natal Star") && uiSrc.includes("Primary Destiny 主命格"),
    "ui.js exposes Wheel of Fate roll ceremony, HUD Natal Star chip, and creator destiny/constellation selectors");
  for (const gk of ["destinies", "natalStar", "omen", "birthGrade", "birthSynergy"]) {
    assert(uiSrc.includes(`${gk}: [`), `GLOSSARY documents ${gk}`);
  }

  testBirthDeepWiring(uiSrc);
}

// Deep cross-system wiring pass: every newly wired system responds to birth
// modifiers exactly once (no double-stacking), and the UI renders engine summaries.
function testBirthDeepWiring(uiSrc) {
  const base = L.bornCharacter(new E.RNG(125001), "Wiring Probe", "male", { rootKey: "heavenly" });
  base.awakened = true; base.age = 40; base.realm = 6; base.stage = 0; withMethod(base);
  base.spiritStones = 50000; base.herbs = 2000; base.soul = 20; base.comprehension = 20; base.luck = 20; base.charm = 30;
  base.alchemySkill = 0; base.talismanSkill = 60; base.arraySkill = 80; base.abode = 3; base.abodeLocation = base.location;
  base.daos = ["sword"]; base.daoLevels = { sword: 2 };
  W.ensureWorld(base, new E.RNG(125002));
  // A "plain" twin: identical except every birth source is stripped.
  const strip = c => Object.assign(c, { destinies: [], backgroundKey: "__plain__", omenIndex: null, omenKey: null,
    natalConstellation: "__none__", root: { ...c.root, key: "__plain__" }, latentBloodline: null });
  const twin = (destinies = [], extra = {}) => Object.assign(strip(structuredClone(base)), { destinies }, extra);
  const plain = twin();
  const pm = E.birthModifiers(plain);
  for (const [k, v] of Object.entries(pm)) {
    if (k === "activeSynergies") assert(v.length === 0, "stripped twin has no synergies");
    else if (k === "toxMult" || k === "hazeMult") assert(v === 1, `stripped twin ${k} is neutral`);
    else if (k !== "natalActive") assert(!v, `stripped twin ${k} is zero (got ${v})`);
  }
  assert(E.describeBirthModifiers(plain).length === 0, "describeBirthModifiers is empty for a stripped birth");

  // 1. Formations: payFormation (battle arrays, abode wards) — birth discount stacks once, capped at 50%.
  const arrayKid = twin(["array_eyes"]);
  const bd = E.birthFormationDiscount(arrayKid);
  assert(Math.abs(bd - 0.08) < 1e-9 && E.birthFormationDiscount(plain) === 0, `array_eyes grants 8% formation discount (${bd})`);
  const spec = D.BATTLE_ARRAYS[0];
  let before = arrayKid.spiritStones;
  E.craftBattleArray(arrayKid, spec.key);
  assert(before - arrayKid.spiritStones === Math.round(spec.stones * (1 - bd)), "craftBattleArray applies innate formation discount once");
  before = arrayKid.spiritStones;
  E.craftBattleArray(arrayKid, spec.key, { discount: 0.5 });
  assert(before - arrayKid.spiritStones === Math.round(spec.stones * 0.5), "resonance + innate formation discount is capped at 50% (no runaway stacking)");
  const ward = D.ABODE_WARDS ? D.ABODE_WARDS.find(w => w.stones > 0) : D.ABODE_WARD_BY_KEY.spirit_gather;
  const wPlain = twin(), wKid = twin(["array_eyes"]);
  const pb = wPlain.spiritStones, kb = wKid.spiritStones;
  E.setAbodeWard(wPlain, ward.key); E.setAbodeWard(wKid, ward.key);
  assert(wKid.abodeWard === ward.key && kb - wKid.spiritStones < pb - wPlain.spiritStones, "setAbodeWard costs less for a formation-gifted birth");

  // 2. Talismans: inscription chance & immortal engraving skill (yield untouched).
  const tKey = D.TALISMAN_ORDER[0];
  const pct = lines => Number(/\((\d+)% success/.exec(lines.join(" "))?.[1]);
  const tPlain = twin(), tKid = twin(["array_eyes", "starfall_child"]);
  assert(E.birthTalismanBonus(tKid) > 0 && E.birthTalismanBonus(plain) === 0, "birthTalismanBonus reads arrayBonus/forgeBonus");
  const cp = pct(E.inscribeTalisman(tPlain, tKey, new E.RNG(125010)));
  const ck = pct(E.inscribeTalisman(tKid, tKey, new E.RNG(125010)));
  assert(ck > cp && ck <= 97, `inscribeTalisman chance rises with innate formation/forge gifts (${cp}% -> ${ck}%)`);
  const imm = D.IMMORTAL_TALISMANS ? D.IMMORTAL_TALISMANS[0].key : "golden_aegis";
  const iPlain = twin(), iKid = twin(["array_eyes", "starfall_child"]);
  const sp0 = iPlain.talismanSkill, sk0 = iKid.talismanSkill;
  E.engraveImmortalTalisman(iPlain, imm, new E.RNG(125011)); E.engraveImmortalTalisman(iKid, imm, new E.RNG(125011));
  assert(iKid.talismanSkill - sk0 > iPlain.talismanSkill - sp0, "engraveImmortalTalisman grows talisman skill faster for gifted births");
  assert(iKid.immortalTalismans[imm] === iPlain.immortalTalismans[imm], "engraving yield is not inflated by birth (no double-stack with brushwork yield)");

  // 3. Divination: Natal Star Resonance / appraisal raise Starfall spawn odds.
  const star = twin(["starfall_child"]);
  star.natalConstellation = star.world.constellation;
  assert(E.isNatalStarActive(star) && E.birthStarfallBonus(star) > 0.15 && E.birthStarfallBonus(plain) === 0, "birthStarfallBonus active under Natal Star");
  let spPlain = 0, spStar = 0;
  for (let s = 0; s < 60; s++) {
    for (const [who, inc] of [[twin(), () => spPlain++], [star, () => spStar++]]) {
      who.world.starfalls = []; who.lastDivinationAge = -1;
      if (E.divineStarChart(who, new E.RNG(125100 + s), "auspice_blade").starfall) inc();
    }
  }
  assert(spStar > spPlain, `divineStarChart spawns more Starfalls under Natal Star Resonance (${spPlain} -> ${spStar})`);

  // 4. Market: auction ceiling, barter & consignment (ceiling invariant preserved).
  const mkLot = () => [{ id: "auc_birth", type: "auction", locId: base.location, name: "Grand Auction", announceAge: base.age - 1,
    startAge: base.age, endAge: base.age + 2, lots: [{ key: "jade_pendant", minimum: 100, attempts: 0, sold: false }], resolved: false, attendees: [] }];
  const aPlain = twin(), aKid = twin(["gilded_abacus"]);
  aPlain.world.gatherings = mkLot(); aKid.world.gatherings = mkLot();
  E.bidAtAuction(aPlain, "jade_pendant", 100, new E.RNG(125200)); E.bidAtAuction(aKid, "jade_pendant", 100, new E.RNG(125200));
  const cPlain = aPlain.world.gatherings[0].lots[0], cKid = aKid.world.gatherings[0].lots[0];
  if (!cPlain.sold && !cKid.sold) assert(cKid.ceiling <= cPlain.ceiling && cKid.ceiling >= 100, `marketDisc trims rival auction ceiling (${cPlain.ceiling} -> ${cKid.ceiling}) but never below the minimum`);
  const preset = twin(["gilded_abacus"]);
  preset.world.gatherings = mkLot(); preset.world.gatherings[0].lots[0].ceiling = 180;
  E.bidAtAuction(preset, "jade_pendant", 100, new E.RNG(125201));
  assert(preset.world.gatherings[0].lots[0].ceiling === 180, "a persisted auction ceiling is never re-rolled by birth discounts");
  const bPlain = twin(), bKid = twin(["gilded_abacus"]);
  const offP = E.barterOffers(bPlain), offK = E.barterOffers(bKid);
  if (offP.length) assert(offK.every((o, i) => o.giveAmount <= offP[i].giveAmount), "barterOffers ask no more goods of a shrewd-born trader");
  // Use an Earth-grade spare so the bonus survives rounding to whole stones.
  const artKey = D.ARTIFACTS.find(a => a[3] === "Earth" && !base.artifacts.includes(a[0]))[0];
  const consign = destinies => {
    const t = twin(destinies);
    t.artifacts.push(artKey);
    return E.consignRelic(t, "artifact", artKey, new E.RNG(125210)).stones;
  };
  assert(consign(["vagabond_steps"]) > consign([]), "consignRelic artifact bids rise with lootBonus");
  const sKid = twin(["vagabond_steps", "gilded_abacus"]);
  const foreign = D.BIOME_SPECIALTIES.find(sp => sp.biome !== W.biomeKeyOf(W.currentLoc(sKid)));
  if (foreign) {
    const buyP = E.specialtyPrice(sKid, foreign.key, false);
    sKid.specialties = { ...(sKid.specialties || {}), [foreign.key]: 1 };
    const con = E.consignRelic(sKid, "specialty", foreign.key, new E.RNG(125211));
    assert(con.ok && con.stones < buyP, `specialty consignment stays below local buy even with lootBonus (${con.stones} < ${buyP})`);
  }

  // 5. Dual cultivation: socialBonus deepens the bond; cultBonus flows only via cultivationSpeed.
  const dual = destinies => {
    const t = twin(destinies);
    const mate = { nid: 99551, name: "Bai Lian", role: "companion", married: true, alive: true, realm: 4, qi: 0, daoHeart: 20, affinity: 80 };
    t.relationships.push(mate); t.daoHeart = 10;
    const spd = E.cultivationSpeed(t), q0 = t.qi, h0 = t.daoHeart;
    const r = E.dualCultivate(t, mate, new E.RNG(125300));
    return { dq: t.qi - q0, dh: t.daoHeart - h0, expect: spd * (0.25 + r.resonance / 10), spd };
  };
  const dP = dual([]), dK = dual(["silver_tongue", "jade_meridians"]);
  assert(dK.dh > dP.dh, `dualCultivate Dao Heart gain grows with socialBonus (${dP.dh} -> ${dK.dh})`);
  assert(Math.abs(dK.dq - dK.expect) < 1e-6 && dK.spd > dP.spd, "dualCultivate qi uses cultivationSpeed once (cultBonus not double-applied)");

  // 6. Dao Lecture & Calamity: fameBonus / daoInsightBonus.
  const settle = base.world.locations.find(l => W.typeOf(l).settle);
  const lecture = (destinies, bg) => {
    const t = twin(destinies, bg ? { backgroundKey: bg } : {});
    t.location = settle.id; W.syncLocation(t);
    const r0 = t.reputation, i0 = t.daoInsight;
    E.holdDaoLecture(t, new E.RNG(125400));
    return { rep: t.reputation - r0, ins: t.daoInsight - i0 };
  };
  const lP = lecture([]), lK = lecture(["imperial_mandate"], "hermit");
  assert(lP.rep === 10 && lK.rep > lP.rep && lK.ins > lP.ins, `holdDaoLecture scales fame & Dao insight with birth (${JSON.stringify(lP)} -> ${JSON.stringify(lK)})`);
  const quell = destinies => {
    const t = twin(destinies);
    const node = t.world.locations.find(l => !W.isProtectedByPagoda(t, l.id));
    t.world.calamities = [{ key: "drought_plague", locId: node.id, locations: [node.id], startAge: t.age, endAge: t.age + 4 }];
    const r0 = t.reputation;
    E.quellCalamity(t, node.id, new E.RNG(125410), { free: true });
    return t.reputation - r0;
  };
  assert(quell(["imperial_mandate"]) > quell([]), "quellCalamity renown scales with fameBonus");

  // 7. Clan: Awakening & Nurture standing / bloodline-tempered kin growth.
  const clanRun = destinies => {
    const t = twin(destinies);
    const clan = E.ensureClan(t); clan.lastAwakeningAge = -99; clan.memberRank = 4;   // a house head may host & nurture
    const aw = E.hostClanAwakening(t, new E.RNG(125500), { bonusStanding: 8 });
    const kin = { id: "k_probe", name: "Probe Kin", role: "prodigy", realm: 1, talent: 70, loyalty: 80, qiExp: 0, alive: true, lastNurturedAge: -99 };
    clan.kinsmen.push(kin);
    const nu = E.nurtureKinsman(t, kin.id, new E.RNG(125501));
    return { aw: aw.standing, nu: nu.standing, exp: kin.qiExp };
  };
  const kP = clanRun([]), kK = clanRun(["imperial_mandate", "bloodline_atavism"]);
  assert(kP.aw === 20 && kK.aw === Math.round(20 * (1 + E.birthModifiers(twin(["imperial_mandate", "bloodline_atavism"])).clanStandBonus)),
    `hostClanAwakening standing scales once by clanStandBonus (${kP.aw} -> ${kK.aw})`);
  assert(kK.nu > kP.nu && kK.exp > kP.exp, "nurtureKinsman: clanStandBonus lifts standing, bloodlineTemperBonus quickens kin");

  // 8. Allies: Imperial Mandate command scales every ally unit exactly once.
  const allyRig = destinies => {
    const t = twin(destinies);
    t.beast = { name: "Probe Wolf", species: "wolf", alive: true, power: 400, bond: 50, rank: 1, element: "Metal" };
    t.relationships.push({ nid: 99661, name: "Shi Yu", role: "companion", alive: true, resides: true, affinity: 70, realm: 4 });
    const enemy = C.makeEnemy(t, new E.RNG(125600));
    const B = G.createGridBattle(t, { enemies: [enemy], map: "plain" }, new E.RNG(125601));
    const duel = C.createBattle(t, enemy, new E.RNG(125602));
    return { beast: B.units.find(u => u.kind === "beast"), comp: B.units.find(u => u.kind === "companion"), duelAlly: duel.player.ally };
  };
  const alP = allyRig([]), alK = allyRig(["imperial_mandate"]);
  const cmd = E.allyCommandMult(twin(["imperial_mandate"]));
  assert(Math.abs(cmd - 1.10) < 1e-9 && E.allyCommandMult(plain) === 1, "allyCommandMult reads imperial_mandate allyBonus");
  assert(alP.beast && Math.abs(alK.beast.atk / alP.beast.atk - cmd) < 1e-6, `grid beast ally atk scaled exactly once by command (${(alK.beast.atk / alP.beast.atk).toFixed(4)})`);
  assert(alP.comp && Math.abs(alK.comp.atk / alP.comp.atk - cmd) < 1e-6, `grid companion atk scaled exactly once by command (${(alK.comp.atk / alP.comp.atk).toFixed(4)})`);
  assert(alP.duelAlly?.command === 1 && Math.abs(alK.duelAlly.command - cmd) < 1e-9, "duel bonded ally carries a single command multiplier");

  // 9. describeBirthModifiers & portrait auras.
  const mandate = twin(["imperial_mandate", "starfall_child"]);
  mandate.natalConstellation = mandate.world.constellation;
  const lines = E.describeBirthModifiers(mandate);
  assert(lines[0].startsWith("✦ Natal Star Resonance") && lines.some(l => l.includes("Ally Might")) && lines.some(l => l.includes("Fame")),
    `describeBirthModifiers lists Natal Star Resonance and active bonuses (${lines.join(" | ")})`);
  mandate.world.constellation = D.CONSTELLATIONS.find(k => k.key !== mandate.natalConstellation).key;
  assert(!E.describeBirthModifiers(mandate).some(l => l.includes("Natal Star")), "Natal Star line disappears when the star is not reigning");
  const rooted = twin([], { root: { ...base.root, key: "swordroot" } });
  assert(E.describeBirthModifiers(rooted).length > 0 && E.describeBirthModifiers(rooted, { veilRoot: true }).length === 0,
    "veiled root hides root-born modifiers on the Wheel of Fate");
  const auras = E.birthPortraitAuras(twin(["imperial_mandate", "bloodline_atavism", "ancient_reincarnator", "starfall_child", "crimson_karma"]));
  for (const lbl of ["Purple Mandate Aura", "Ancestral Atavism", "Old Monster's Gaze", "Starfall-Touched", "Karmic Blood-Star"])
    assert(auras.some(a => a.label === lbl), `birthPortraitAuras surfaces ${lbl}`);
  assert(auras.some(a => a.key === "grade_immortal" || a.key === "grade_chaos"), "mythic Fate Grade appears as a portrait aura");
  assert(E.birthPortraitAuras(plain).length === 0, "a plain birth carries no portrait aura");
  const pd = Assets.describePlayerPortrait(mandate);
  assert(pd.traits.every(t => t.kind !== "birth"), "assets describePlayerPortrait stays untouched (auras layered in ui.js)");

  // 10. UI wiring: closeOverlay sweep, live summaries, wheel locks & turn counter, CSS.
  const closeBody = uiSrc.slice(uiSrc.indexOf("function closeOverlay()"), uiSrc.indexOf("function armHistory()"));
  assert(closeBody.includes("state.fateRoll = null;"), "closeOverlay sweeps state.fateRoll");
  assert(uiSrc.includes("E.describeBirthModifiers(c") && (uiSrc.match(/birthModsSummary\(c/g) || []).length >= 2,
    "Character Sheet & creator/Wheel preview render E.describeBirthModifiers");
  assert(uiSrc.includes("Turn #${fr.rolls}") && uiSrc.includes("lockName") && uiSrc.includes("lockSex") && uiSrc.includes('setAttribute("aria-pressed"'),
    "Wheel of Fate shows Turn #N and accessible Name/Sex locks");
  assert(uiSrc.includes("E.birthPortraitAuras(c)") && uiSrc.includes("describeBirthPortrait(adultPreview)"), "dynamic portraits layer birth auras");
  const cssSrc = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  assert(cssSrc.includes(".birth-mod-pill") && cssSrc.includes(".pt-birth-aura") && cssSrc.includes(".birth-mods-h:focus-visible"),
    "style.css styles birth modifier pills, focus ring and portrait auras");
}


function testSaintPortraitOrientationAndFriendCourtship() {
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  // 1) Young male Living Saints & young Sovereigns never wear the aged, bearded paintings.
  const rng = new E.RNG(2468);
  const saint = L.bornCharacter(rng, "Bai Chen", "male", { appearanceKey: "ordinary" });
  Object.assign(saint, { age: 24, realm: 3, maxAge: 600, awakened: true, karma: 150, sectKey: null, ownSect: null, demonic: false });
  let d = Assets.describePlayerPortrait(saint);
  assert(d.alignment === "saintly" && d.face !== "saint" && d.face !== "sectmaster" && d.face !== "elder",
    `24yo male Living Saint keeps a youthful face (${d.alignment}/${d.face})`);
  const html = Assets.renderDynamicPortrait(d, saint.name);
  assert(html.includes("pt-halo-snt") && html.includes("pt-mote"), "young Living Saint still radiates the golden halo & motes");
  assert(!html.includes("saint_m"), "young Living Saint never loads saint_m.webp");
  for (const age of [18, 30, 45]) {
    const f = Assets.describePortrait({ sex: "male", age, maxAge: 800, realm: 4, karma: 140, nid: age });
    assert(f.face !== "saint", `male saint aged ${age}/800 stays youthful (${f.face})`);
  }
  saint.age = 420; saint.maxAge = 600; saint.realm = 3;
  d = Assets.describePlayerPortrait(saint);
  assert(d.face === "saint", `venerable male saint keeps saint_m (${d.lifeStage}/${d.face})`);
  const fSaint = Assets.describePortrait({ sex: "female", age: 24, maxAge: 600, realm: 3, karma: 150 });
  assert(fSaint.face === "saint", `female Living Saint keeps saint_f (${fSaint.face})`);
  const youngSov = Assets.describePortrait({ sex: "male", age: 26, maxAge: 800, realm: 4, nobilityRank: 7, courtOffice: "sovereign", nid: 7 });
  assert(youngSov.face === "noble", `young male Sovereign wears the dragon crown (${youngSov.face})`);
  const oldSov = Assets.describePortrait({ sex: "male", age: 520, maxAge: 800, realm: 4, nobilityRank: 7, courtOffice: "sovereign", nid: 7 });
  assert(oldSov.face === "sectmaster", `mature Sovereign keeps sectmaster (${oldSov.face})`);
  const youngMaster = Assets.describePortrait({ sex: "male", age: 30, maxAge: 1200, realm: 5, role: "sectmaster", karma: 10, nid: 3 });
  assert(youngMaster.face === "noble", `young male Sect Master looks youthful (${youngMaster.face})`);
  const oldMaster = Assets.describePortrait({ sex: "male", age: 900, maxAge: 1200, realm: 5, role: "sectmaster", karma: 10, nid: 3 });
  assert(oldMaster.face === "sectmaster", `elderly Sect Master keeps sectmaster (${oldMaster.face})`);

  // 2) Romance orientation: data, helpers, birth, migration, heirs, rebirth.
  assert(D.ORIENTATIONS.map(o => o.key).join() === "opposite,same,any", "three orientations defined");
  assert(D.ORIENTATIONS.every(o => o.name && o.cn), "orientations carry English & Chinese labels");
  assert(E.normalizeOrientation("bogus") === "opposite" && E.normalizeOrientation("same") === "same", "normalizeOrientation defaults to opposite");
  const born = L.bornCharacter(new E.RNG(5), "Su Ling", "female", { orientation: "same" });
  assert(born.orientation === "same", "bornCharacter stores the chosen orientation");
  assert(L.bornCharacter(new E.RNG(6), "Wu Ji", "male").orientation === "opposite", "orientation defaults to opposite");
  const legacy = L.bornCharacter(new E.RNG(7), "Old Save", "male");
  delete legacy.orientation;
  E.migrateSave(legacy, new E.RNG(7));
  assert(legacy.orientation === "opposite", "migrateSave backfills orientation");
  const r = new E.RNG(99);
  for (let i = 0; i < 40; i++) {
    assert(E.preferredPartnerSex({ sex: "male", orientation: "opposite" }, r) === "female", "opposite for male -> female");
    assert(E.preferredPartnerSex({ sex: "female", orientation: "opposite" }, r) === "male", "opposite for female -> male");
    assert(E.preferredPartnerSex({ sex: "male", orientation: "same" }, r) === "male", "same for male -> male");
    assert(E.preferredPartnerSex({ sex: "female", orientation: "same" }, r) === "female", "same for female -> female");
  }
  const anySexes = new Set(Array.from({ length: 60 }, () => E.preferredPartnerSex({ sex: "male", orientation: "any" }, r)));
  assert(anySexes.size === 2, "any yields both sexes");
  assert(E.matchesOrientation({ sex: "male", orientation: "opposite" }, { sex: "female" }), "opposite match");
  assert(!E.matchesOrientation({ sex: "male", orientation: "opposite" }, { sex: "male" }), "opposite mismatch");
  assert(E.matchesOrientation({ sex: "female", orientation: "same" }, { sex: "female" }), "same match");
  assert(!E.matchesOrientation({ sex: "female", orientation: "same" }, { sex: "male" }), "same mismatch");
  assert(E.matchesOrientation({ sex: "male", orientation: "any" }, { sex: "male" }) && E.matchesOrientation({ sex: "male" }, {}), "any / unknown sex match");
  for (const [sex, orientation, want] of [["male", "same", "male"], ["female", "same", "female"], ["male", "opposite", "female"], ["female", "opposite", "male"]]) {
    const lover = L.bornCharacter(new E.RNG(31), "Heart Seeker", sex, { orientation });
    lover.age = 22;
    lover.charm = 200;
    for (let i = 0; i < 60; i++) { L.mingle(lover, new E.RNG(400 + i)); lover.relationships.forEach(n => { if (n.role === "companion") n.alive = false; }); }
    const sweethearts = lover.relationships.filter(n => n.role === "companion");
    assert(sweethearts.length >= 5, `mingling found romances (${sweethearts.length})`);
    assert(sweethearts.every(n => n.sex === want), `${sex}/${orientation} suitors are all ${want}`);
  }
  const heirParent = L.bornCharacter(new E.RNG(41), "Lineage Head", "male", { orientation: "any" });
  heirParent.age = 60;
  const child = { name: "Lineage Heir", sex: "female", kin: "Daughter", born: 20, alive: true, role: "family" };
  heirParent.relationships.push(child);
  const heir = L.succeedAsHeir(heirParent, child, new E.RNG(42));
  assert(heir.orientation === "any", "succeedAsHeir carries the player's romance preference");
  const past = L.bornCharacter(new E.RNG(51), "Past Life", "male", { orientation: "same" });
  past.relationships.push({ name: "Old Flame", role: "companion", sex: "female", affinity: 95, alive: false, power: 1 });
  let carried = 0;
  for (let i = 0; i < 12; i++) {
    const next = L.reincarnateLife(past, new E.RNG(600 + i), "Reborn Soul");
    assert(next.orientation === "same", "reincarnation keeps orientation");
    if (next.rebornBond?.kind === "love") { carried++; assert(next.rebornBond.sex == null || E.matchesOrientation(next, { sex: next.rebornBond.sex }), "reborn love bond obeys orientation"); }
  }

  // 3) Courting a friend into a dao companion.
  const wooer = L.bornCharacter(new E.RNG(77), "Qin Feng", "male", { orientation: "opposite" });
  wooer.age = 24; wooer.charm = 80;
  wooer.relationships = wooer.relationships.filter(n => n.role !== "companion");
  const friend = { name: "Lan Xue", role: "friend", sex: "female", age: 23, affinity: 60, alive: true, power: 5,
    courtOffice: "chancellor", nobilityRank: 4, title: "Grand Chancellor", sectKey: "frostpalace", clanKey: "x_clan",
    beforeCourt: { role: "friend", title: "Lady" } };
  friend.role = "court";
  wooer.relationships.push(friend);
  assert(L.relationActions(wooer, friend).some(a => a.id === "court"), "a warm friend can be courted");
  const sameFriend = { name: "Zhou Bo", role: "friend", sex: "male", age: 25, affinity: 60, alive: true, power: 5 };
  wooer.relationships.push(sameFriend);
  assert(!L.relationActions(wooer, sameFriend).some(a => a.id === "court"), "friends outside your orientation cannot be courted");
  assert(L.doRelationAction(wooer, sameFriend, "court", new E.RNG(1))[0].includes("Romance Preference"), "court on a mismatched friend is refused");
  const kid = { name: "Little Mei", role: "friend", sex: "female", age: 12, affinity: 80, alive: true, power: 1 };
  assert(!L.relationActions(wooer, kid).some(a => a.id === "court"), "under-age friends cannot be courted");
  const sister = { name: "Qin Yu", role: "family", kin: "Sister", sex: "female", age: 22, affinity: 90, alive: true };
  assert(L.relationActions(wooer, sister).some(a => a.id === "court" && a.label.includes("union")), "adult relatives have a distinct family courtship action");
  const coldRival = { name: "Han Shu", role: "rival", sex: "female", age: 24, affinity: 10, alive: true, power: 5 };
  const warmRival = { ...coldRival, name: "Han Lu", affinity: 30 };
  assert(!L.relationActions(wooer, coldRival).some(a => a.id === "court") && L.relationActions(wooer, warmRival).some(a => a.id === "court"), "only warmed-up rivals can be courted");
  let won = false;
  for (let i = 0; i < 30 && !won; i++) {
    const before = friend.affinity;
    const msg = L.doRelationAction(wooer, friend, "court", new E.RNG(1000 + i))[0];
    if ((friend.beforeCourt?.role || friend.role) === "companion") {
      won = true;
      assert(friend.affinity >= Math.min(100, before + 12) - 0, "accepted confession warms affinity by 12");
      assert(friend.courtOffice === "chancellor" && friend.nobilityRank === 4 && friend.title === "Grand Chancellor"
        && friend.sectKey === "frostpalace" && friend.clanKey === "x_clan", "court office, rank, title, sect & clan preserved");
      assert(/companion|together|warmer|courtship|yes/i.test(msg), "acceptance returns romantic prose");
    }
  }
  assert(won, "a warm friend eventually accepts the confession");
  assert(L.livingLovers(wooer).includes(friend), "the courted friend now counts as a dao companion");
  assert(L.relationActions(wooer, friend).some(a => a.id === "propose" || a.label === "Woo them with sweet words"), "new companion offers the companion actions");
  const shy = { name: "Ning Yao", role: "friend", sex: "female", age: 24, affinity: 0, alive: true, power: 5 };
  wooer.relationships.push(shy);
  let declined = false;
  for (let i = 0; i < 40 && !declined; i++) {
    const before = shy.affinity;
    L.doRelationAction(wooer, shy, "court", new E.RNG(2000 + i));
    if (shy.role === "friend") { declined = true; assert(shy.affinity === before - 2, "a cool friend's gentle refusal costs 2 affinity"); }
    else break;
  }
  assert(declined, "a cool friend can decline");
  const full = L.bornCharacter(new E.RNG(88), "Full Heart", "male");
  full.age = 30;
  for (let i = 0; i < D.HAREM_CAP; i++) full.relationships.push({ name: `Lover ${i}`, role: "companion", sex: "female", age: 30, affinity: 50, alive: true });
  const extra = { name: "One More", role: "friend", sex: "female", age: 25, affinity: 90, alive: true, power: 3 };
  assert(!L.relationActions(full, extra).some(a => a.label?.includes("Confess")), "harem cap blocks new confessions");

  // UI: creator pills & sheet toggle are wired.
  assert(/orientationPills\(E\.normalizeOrientation\(cr\.orientation\)/.test(uiSrc), "Character Creator offers Romance Preference pills");
  assert(/orientationPills\(E\.normalizeOrientation\(c\.orientation\)/.test(uiSrc), "Character Sheet offers an editable Romance Preference");
  assert(/o\.orientation = E\.normalizeOrientation\(cr\.orientation\)/.test(uiSrc), "creator passes orientation into birth");
}

function testNpcFullSystemsSimulation() {
  const rng = new E.RNG(9373);
  const c = L.bornCharacter(rng, "Court Witness", null, { backgroundKey: "royal" });
  const pop = c.world.npcs;
  const sovereign = pop.find(n => n.nobilityRank === 7);
  assert(sovereign?.imperialBlood && pop.filter(n => n.nobilityRank === 7).length === 1, "one Imperial Sovereign reigns at birth");
  assert([1, 2, 3, 4, 5, 6].every(rank => pop.some(n => n.nobilityRank === rank)), "all lower peerages are represented");
  assert(D.RIVAL_CLANS.every(house => pop.some(n => n.clanKey === house.key && n.clanRank === 3)), "rival clans have ranked members");
  assert(pop.filter(n => n.sectKey).every(n => {
    const sect = D.SECT_METHODS[n.sectKey];
    return [sect.starter, ...sect.scriptures.map(([key]) => key)].includes(n.methodKey)
      && E.npcMethodCompatibility(n, n.methodKey).usable;
  }), "sect members breathe compatible sect methods");
  assert(pop.filter(n => n.role === "genius").every(n => D.DESTINY_BY_KEY[n.geno.destinyKey] && D.CONSTELLATION_BY_KEY[n.natalConstellation]), "geniuses carry destinies and natal stars");

  const geno = { ...E.rollGenome(rng), rootKey: "heavenly", physiqueKey: "ordinary" };
  const npc = (extra = {}) => ({
    alive: true, name: "Test Cultivator", role: "rogue", geno: { ...geno }, age: 20, maxAge: 200,
    realm: 1, stage: 0, home: 0, rootElements: ["Water"], element: "Water",
    methodKey: "mortal_breathing", techniques: ["sword_rain"], cultProgress: 0, ...extra,
  });
  for (const methodKey of [null, "phoenix_nirvana"]) {
    const blocked = npc({ methodKey, cultProgress: 0.5 });
    assert(E.advanceNpc(blocked, rng) === null && blocked.cultProgress === 0.5, "absent and clashing methods cannot gather qi");
  }
  const base = npc(), noble = npc({ nobilityRank: 5, imperialBlood: true, mandate: 60 });
  const resonance = npc({ natalConstellation: D.CONSTELLATIONS[0].key });
  const ta = new E.RNG(82), tb = new E.RNG(82), tc = new E.RNG(82);
  ta.random = tb.random = tc.random = () => 0;
  E.advanceNpc(base, ta);
  E.advanceNpc(noble, tb);
  E.advanceNpc(resonance, tc, { constellation: resonance.natalConstellation });
  const dragon = E.nobilityDragonQiBonus({ nobility: { rank: 5, imperialBlood: true, mandate: 60 } });
  const birth = E.birthModifiers({ root: { key: "heavenly", elements: ["Water"] } });
  assert(Math.abs(noble.cultProgress / base.cultProgress - (1 + dragon.cult / (1 + birth.cultBonus))) < 1e-9, "Dragon Qi applies once");
  assert(resonance.cultProgress > base.cultProgress, "the active natal star speeds cultivation");
  const weak = npc({ realm: 8 });
  assert(E.npcMethodSpeedMult(weak) < E.npcMethodSpeedMult(base), "method ceilings taper pace");

  const wall = { realm: 4, stage: D.REALMS[4][2] - 1, cultProgress: 1, geno: { ...geno, comprehension: 30 } };
  const primer = npc(wall), canon = npc({ ...wall, methodKey: "dao_heart_canon" });
  const halfway = new E.RNG(89);
  halfway.random = () => 0.74 + birth.breakBonus;
  assert(E.advanceNpc(primer, halfway) === null && E.advanceNpc(canon, halfway) === "realm",
    "the same breakthrough roll fails past a primer's ceiling and succeeds with a higher canon");

  const body = npc({ realm: 0, geno: { ...geno, rootKey: "none", physiqueKey: "titan" }, methodKey: null, bodyExp: 49 });
  const bodyPower = E.npcPower(body);
  assert(E.advanceNpc(body, rng) === "body" && body.bodyRealm === 1 && body.realm === 0 && body.power > bodyPower,
    "a rootless physique advances body power with no qi realm");
  const sword = npc({ realm: 4, stage: D.REALMS[4][2] - 1, cultProgress: 1 });
  E.ensureNpcProfile(sword, rng);
  const weaponBefore = sword.weaponKey;
  const guaranteed = new E.RNG(90);
  guaranteed.random = () => 0;
  assert(E.advanceNpc(sword, guaranteed) === "realm" && sword.weaponType === "sword" && sword.weaponKey !== weaponBefore,
    "a breakthrough upgrades the art's weapon");
  const armed = C.makeEnemyFromNpc(c, sword, rng);
  const disarmed = C.makeEnemyFromNpc(c, { ...sword, weaponKey: null, weaponType: null }, rng);
  assert(armed.kit.moves.some(({ m }) => m.tech === "sword_rain") && !disarmed.kit.moves.some(({ m }) => m.tech === "sword_rain"),
    "NPC kits require the weapon in hand");
  const generic = { ...armed, weaponType: null, weaponKey: null };
  assert(!C.createBattle(c, generic, rng).enemy.kit.moves.some(({ m }) => m.tech === "sword_rain"), "classic enemy kits enforce weapon gates");
  assert(!G.createGridBattle(c, { enemies: [generic] }, rng).units.find(u => u.side === "enemy").kit.moves.some(({ m }) => m.tech === "sword_rain"),
    "grid enemy kits enforce weapon gates");

  c.age = 32;
  c.realm = 6;
  Object.assign(E.ensureNobility(c), { rank: 6, imperialBlood: true, mandate: 80, courtFavor: 100 });
  c.location = E.getImperialCapital(c).id;
  assert(E.claimDragonThrone(c).ok && sovereign.nobilityRank === 6 && !pop.some(n => n.nobilityRank === 7), "claiming the throne deposes the NPC sovereign");

  const parents = [
    npc({ nid: 1, sex: "female", imperialBlood: true, nobilityRank: 5, clanKey: "house_bai", bonds: [{ kind: "spouse", nid: 2 }] }),
    npc({ nid: 2, sex: "male", bonds: [{ kind: "spouse", nid: 1 }] }),
  ];
  const elder = npc({ nid: 3, realm: 5, clanKey: "house_bai", clanRank: 3, clanContrib: 600, nobilityRank: 4, courtFavor: 100 });
  const minor = npc({ nid: 4, age: 15, realm: 5, clanKey: "house_bai", clanRank: 1, clanContrib: 1000, nobilityRank: 1, courtFavor: 200 });
  const dormant = npc({ nid: 5, methodKey: null, role: "mortal", isMortal: true, realm: 0 });
  c.world.npcs = [...parents, elder, minor, dormant];
  c.world.npcPopulationCap = 5;
  const entries = E.simulateSociety(c, guaranteed);
  const child = c.world.npcs.find(n => n.role === "heir");
  assert(child?.geno.imperialBlood && child.age === 0 && !child._awakened && child.clanKey === "house_bai"
    && child.peerageClaim === 5 && child.parentNids.length === 2, "newborns inherit a genome, house and peerage claim");
  assert(elder.clanRank === 4 && elder.nobilityRank === 5 && entries.some(e => e.kind === "clan") && entries.some(e => e.kind === "court"),
    "major promotions enter the chronicle");
  assert(minor.clanRank === 1 && minor.nobilityRank === 1, "minors cannot take leadership or high peerage");
  assert(!E.isMortalNpc(dormant) && dormant.methodKey, "a dormant root can awaken and obtain a method");
  const ascending = npc({ nid: 6, methodKey: "mortal_breathing", realm: 6, sectKey: "cloudmist", sectRank: 2 });
  c.world.npcs[4] = ascending;
  E.simulateSociety(c, guaranteed);
  assert(E.methodOf(ascending.methodKey).tier > 1 && c.world.npcs.length === 6, "cultivators upgrade methods and births respect the four-year interval");
  child.geno.rootKey = "heavenly";
  child.rootElements = ["Water"];
  child.age = 5;
  E.agePopulation(c, rng);
  assert(child._awakened && child.age === 6 && child.methodKey && [...child.inheritedMethods, ...parents.map(n => n.methodKey)].includes(child.methodKey), "the child awakens and learns a parental method at six");

  const adults = Array.from({ length: 8 }, (_, id) => npc({ nid: 20 + id }));
  minor.age = 15;
  c.world.npcs = [...adults, minor];
  for (let year = 0; year < 40; year++) E.simulateSociety(c, rng);
  assert(!minor.deeds && !minor.bonds?.some(b => ["lover", "spouse"].includes(b.kind)),
    "a minor cannot enter world duels or courtship");

  const clan = E.ensureClan(c);
  clan.ancestralMethod = "mortal_breathing";
  const kin = npc({ role: "elder", clanRank: 1, clanContrib: 120, realm: 2, methodKey: null, qiExp: 99 });
  clan.kinsmen = [kin];
  E.tickClan(c, rng);
  assert(kin.methodKey === clan.ancestralMethod && kin.clanRank === 2 && kin.realm === 3, "kinsmen cultivate clan methods and earn age-gated rank");
  const reborn = E.reincarnate(c, rng, "Reborn Witness");
  assert(!E.canCultivateQi(reborn).ok && reborn.qi === 0, "unawakened rebirth seeds no qi");
}
function testPolishCrossIntegrationAndWiki() {
  // 1) Effective-role helpers see through a Court Office to the personal bond.
  assert(typeof E.isCompanion === "function" && typeof E.effectiveRole === "function", "engine exports isCompanion & effectiveRole");
  assert(E.effectiveRole(null) === null && E.isCompanion(null) === false && E.isCompanion(undefined) === false, "helpers are null-safe");
  const c = L.bornCharacter(new E.RNG(4343), "Wen Lan", "female", { orientation: "opposite", rootKey: "triple" });
  c.age = 30; c.awakened = true; c.realm = Math.max(c.realm || 0, 2);
  c.relationships = c.relationships.filter(n => !E.isCompanion(n));
  const officer = { name: "Lu Chen", role: "court", sex: "male", age: 32, affinity: 80, alive: true, power: 9, realm: 3,
    courtOffice: "chancellor", nobilityRank: 4, title: "Grand Chancellor", beforeCourt: { role: "companion", title: "Young Master" } };
  c.relationships.push(officer);
  assert(E.effectiveRole(officer) === "companion" && E.isCompanion(officer), "an officeholder sweetheart is a companion");
  assert(L.livingLovers(c).includes(officer) && !L.livingSpouses(c).includes(officer), "courted officeholder counts as a lover, not yet a spouse");

  // Solitary destiny: an unmarried cultivator in a sect keeps the bonus; a wed one loses it.
  withMethod(c, "mortal_breathing");
  c.destinies = ["solitary_star"]; c.sectKey = D.SECTS[0][0];
  L.marry(c, officer, new E.RNG(5));
  assert(officer.married && officer.courtOffice === "chancellor" && officer.role === "court" && officer.title === "Grand Chancellor"
    && officer.nobilityRank === 4, "marrying an officeholder keeps their seat, role & title");
  assert(L.livingSpouses(c).includes(officer) && E.isCompanion(officer), "the wed officeholder counts as a spouse");
  const wedSpeed = E.cultivationSpeed(c);
  officer.married = false;
  const soloSpeed = E.cultivationSpeed(c);
  officer.married = true;
  assert(wedSpeed < soloSpeed, "a wed officeholder ends the Lonely Heaven-Star's solitary bonus");
  const dual = L.relationActions(c, officer).map(a => a.id);
  assert(dual.includes("dual") && dual.includes("trychild"), "wed officeholder offers dual cultivation & children");

  // Abode residence: the officeholder spouse is the abode's mate.
  c.abode = Math.max(c.abode || 0, 1); officer.resides = true;
  assert(L.abodeResidents(c).includes(officer), "officeholder spouse resides at the abode");
  const sec = L.secludeInAbode(c, new E.RNG(7));
  assert(!E.canCultivateQi(c).ok || sec[0].includes(officer.name), "seclusion treats the officeholder spouse as your mate");

  // Breaking off / souring keeps the seat and rewrites only the hidden bond.
  const sweet = { name: "Su Ying", role: "court", sex: "male", age: 28, affinity: 40, alive: true, power: 4,
    courtOffice: "censor", title: "Imperial Censor", beforeCourt: { role: "companion", title: "" } };
  c.relationships.push(sweet);
  L.doRelationAction(c, sweet, "breakup", new E.RNG(3));
  assert(sweet.courtOffice === "censor" && sweet.role === "court" && ["friend", "enemy"].includes(sweet.beforeCourt.role)
    && !E.isCompanion(sweet), "breaking off with an officeholder preserves the office and sets beforeCourt.role");

  // Reincarnation remembers a beloved officeholder.
  officer.affinity = 95;
  let reborn = 0;
  for (let i = 0; i < 16; i++) {
    const next = L.reincarnateLife(c, new E.RNG(900 + i), "Reborn Wen");
    if (next.rebornBond?.kind === "love") { reborn++; assert(next.rebornBond.name === officer.name, "the reborn love is the officeholder spouse"); }
  }
  assert(reborn > 0, "a beloved officeholder can be reborn as your lost love");
  assert(officer.courtOffice === "chancellor", "reincarnation leaves the officeholder's seat intact");

  // 2) Grand Codex: PR #43 systems indexed under clans, 0 broken links, live badges.
  assert(Codex.validateCodexLinks().length === 0, "0 broken Grand Codex links");
  const ids = Codex.allCodexIds();
  for (const h of D.CLAN_HALLS) {
    const e = Codex.getCodexEntry(`clanhall:${h.tier}`);
    assert(e && e.category === "clans" && e.title === h.name && e.related.includes("guide_clans") && e.related.includes("guide_clan_ranks"), `clanhall:${h.tier} indexed`);
    const facts = Object.fromEntries(e.facts);
    assert(facts["Vault cap"] === h.vaultCap && facts["Kinsmen cap"] === h.maxKinsmen, `clanhall:${h.tier} shows vault & kinsmen caps`);
    assert(e.body.some(t => t.includes("Ancestral Spirit-Array")), `clanhall:${h.tier} explains the Spirit-Array`);
  }
  assert(Codex.getCodexEntry("clanhall:4").summary.includes(`${Math.round(D.CLAN_HALL_SPEED[4] * 100)}%`), "Citadel summary shows its Spirit-Array speed");
  for (const m of D.IMPERIAL_COMMISSIONS) {
    const e = Codex.getCodexEntry(`commission:${m.key}`);
    assert(e && e.category === "clans" && e.related.includes("guide_nobility") && Object.fromEntries(e.facts)["Court favour"] === `+${m.favor}`, `commission:${m.key} indexed`);
  }
  for (const sp of D.IMPERIAL_SUPPLIES) {
    const e = Codex.getCodexEntry(`supply:${sp.key}`);
    assert(e && e.category === "clans" && e.related.includes("guide_nobility") && Object.fromEntries(e.facts)["Favour cost"] === sp.cost
      && e.body.some(t => /courier/.test(t)), `supply:${sp.key} indexed with delivery note`);
  }
  for (const key of ["sovereign", "heir", "chancellor", "marshal", "preceptor", "censor"]) {
    const e = Codex.getCodexEntry(`office:${key}`);
    assert(e && e.category === "clans" && e.title === E.COURT_OFFICES[key] && Object.fromEntries(e.facts).Stationed === "Imperial Capital"
      && e.related.includes("guide_nobility"), `office:${key} indexed`);
  }
  assert(ids.includes("guide_romance"), "guide_romance indexed");
  const heirBg = Codex.getCodexEntry("bg:imperial_heir");
  for (const r of ["clanhall:4", "office:sovereign", "office:heir"]) assert(heirBg.related.includes(r), `bg:imperial_heir links ${r}`);
  assert(Codex.getCodexEntry("noble:2").related.some(r => r.startsWith("supply:")) && Codex.getCodexEntry("noble:0").related.some(r => r.startsWith("commission:")),
    "noble ranks cross-link commissions & supplies");
  assert(Codex.searchCodex("Grand Chancellor")[0]?.id === "office:chancellor", "search finds the Grand Chancellor office");
  assert(Codex.searchCodex("Immortal Dynasty Citadel")[0]?.id === "clanhall:4", "search finds the Citadel hall");
  assert(Codex.searchCodex("Imperial Commission").some(e => e.kind === "commission"), "search finds Imperial Commissions");
  assert(Codex.searchCodex("Romance")[0]?.id === "guide_romance", "search finds the Romance guide");

  const p = L.bornCharacter(new E.RNG(31), "Badge Bearer", "male", { backgroundKey: "noble", orientation: "any" });
  E.ensureClan(p); p.clan.hallTier = 2;
  const labels = id => Codex.getCodexEntry(id, p).badges.map(b => b.label);
  assert(labels("clanhall:2").includes("Current Hall") && !labels("clanhall:3").includes("Current Hall"), "Current Hall badge");
  p.courtOffice = "marshal";
  assert(labels("office:marshal").includes("Held by You") && !labels("office:censor").includes("Held by You"), "Held by You office badge");
  E.ensureNobility(p);
  assert(labels("guide_nobility").some(l => l.startsWith("Peerage")), "guide_nobility shows your peerage");
  p.nobility.rank = 7;
  assert(labels("guide_nobility").includes("Sitting Sovereign") && labels("office:sovereign").includes("Held by You"), "Sovereign badges");
  p.nobility.rank = 0; p.nobility.courtService = true;
  assert(labels("guide_nobility").includes("Imperial Retainer"), "Imperial Retainer badge");
  assert(labels("guide_romance").includes("Preference · Any"), "guide_romance shows current orientation");

  // 3) Opening screen: Romance Preference threads into the Wheel of Fate and Creator.
  const uiSrc = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(/let chosenOrientation = "opposite"/.test(uiSrc) && /orientationPills\(chosenOrientation/.test(uiSrc), "title card offers orientation pills");
  assert(uiSrc.indexOf("card.appendChild(seg);") < uiSrc.indexOf("card.appendChild(oriSlot);"), "orientation pills sit right below Gender");
  assert(uiSrc.includes("openFateRoll(input.value.trim(), chosenSex, chosenOrientation)") && uiSrc.includes("openCreator(input.value.trim(), chosenSex, chosenOrientation)"),
    "orientation passed into both Fate Roll & Creator");
  assert(/function openFateRoll\(name, sex, orientation\)/.test(uiSrc) && /orientation: fr\.orientation/.test(uiSrc), "Fate Roll births with the chosen orientation");
  const fated = L.bornCharacter(new E.RNG(12), null, null, { favor: 0, orientation: "same" });
  assert(fated.orientation === "same", "a fate-rolled soul keeps the chosen orientation");
  assert(!/n\.role === "companion"/.test(uiSrc), "ui.js has no raw companion role checks");
  const lifeSrc = readFileSync(new URL("../web/life.js", import.meta.url), "utf8");
  const engSrc = readFileSync(new URL("../web/engine.js", import.meta.url), "utf8");
  assert(!/(n|npc)\.role === "companion"/.test(lifeSrc) && !/(n|npc)\.role === "companion"/.test(engSrc), "engine/life have no raw companion role checks");

  // 4) 6-tab Imperial Court bar reflows on mobile; sw cache bumped & paths exist.
  const css = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  assert(/\.game-seg\[data-count="6"\][^{]*\{[^}]*repeat\(3/.test(css) && uiSrc.includes("group.dataset.count"), "6-tab segmented bars fold into 3 columns on mobile");
  const sw = readFileSync(new URL("../web/sw.js", import.meta.url), "utf8");
  assert(Number(sw.match(/nineheavens-v(\d+)/)[1]) >= 96, "sw.js cache bumped");
  for (const path of sw.match(/"\.\/[^"]+"/g).map(x => x.slice(3, -1))) assert(existsSync(new URL(`../web/${path}`, import.meta.url)), `cached path exists: ${path}`);
}
/* ------------------------------- runner ---------------------------------- */
console.log("The Nine Heavens — web build tests\n");
try {
  test("birth is well-formed", testBirthWellFormed);
  test("no crashes over many lives", testNoCrashesOverManyLives);
  test("birth randomness spreads fates", testBirthRandomnessSpreads);
  test("root births match the rarity ladder, including NPCs and heirs", testRootBirthRarities);
  test("Jade Dragon Body and Heavenly Jade Root awaken their shared birth resonance", testJadeDragonFoundation);
  test("age-appropriate gating holds at the model layer", testAgeGatingHolds);
  test("large systems interlock without crashing", testSystemsInterlock);
  test("reincarnation carries a legacy", testReincarnationCarriesLegacy);
  test("Daos deepen through tiers and manifest in battle", testDaoTiers);
  test("Secret Realms are themed and their pieces resolve", testSecretRealmThemes);
  test("Dao Heart tempers resolve, ward and battle nerve", testDaoHeartResolve);
  test("new alchemy pills raise their attributes within caps", testAlchemyPills);
  test("spirit beasts carry traits that shape feeding and battle", testBeastTraits);
  test("new combat verbs (sunder, execute) and movement-art evasion", testCombatVerbsAndMovement);
  test("the Nemesis Reckoning settles a rivalry with spoils", testNemesisReckoning);
  test("branching dialogue events resolve every path to a terminal", testDialogueTrees);
  test("event cards preview live odds, stat checks, and saga names", testEventChoicePreviews);
  test("multi-year storyline arcs thread and branch across the years", testStoryArcs);
  test("action-triggered arcs arm sensibly and thread to their ends", testTriggeredArcs);
  test("new birth options are well-formed and fully integrated", testBirthOptions);
  test("a living realm population fills sects and can be sought out, recruited & challenged", testWorldPopulationAndDenizens);
  test("the realm is socially alive: temperament, NPC-to-NPC bonds, feuds & a Chronicle", testLivingSociety);
  test("the great sects are living institutions: alliances, rivalries & shattering wars", testSectPolitics);
  test("the player's own banner is drawn into the sect wars: call to arms & raids", testPlayerInSectWars);
  test("tactical grid combat: terrain, movement, ranged & blast arts, allies, no stalemates", testGridCombat);
  test("the lesser stats (Soul/Luck/Charm) are trainable and carry mechanical weight", testStatsEarnTheirKeep);
  test("birth starts low on the eight-tier ladder; the climb is earned", testBirthStartsLowOnTheLadder);
  test("review regressions stay fixed: kin lookups, duplicate treasures, champion's pill, ruins", testReviewRegressions);
  test("catalogue tables cover playable options and sagas", testCatalogueCoverage);
  test("grid shapes honour their technique metadata", testGridShapes);
  test("grid combat carries over boss, talisman, Dao and wound mechanics", testGridParity);
  test("grid AI uses weighted basic, attack and support moves", testGridAIWeights);
  test("deeds do not age the character", testDeedsDoNotAge);
  test("peak body tempering awakens a Heavenly-tier True Five Root", testTrueFiveRoot);
  test("yearly schedules repeat eligible deeds within the current year's budget", testYearlySchedule);
  test("legacy saves migrate without losing state", testSaveMigration);
  test("high-realm event wounds stay on 0-100 health scale", testHighRealmEventWoundsNotLethal);
  test("every event, saga, and available deed maps to an illustrated splash card cached in sw.js", testSplashCardCoverage);
  test("grid tactics: knockback hazards, flanking, ranged tribulation, previewSkill and lastEvents", testGridTacticsAndPreview);
  test("all 12 Great Daos manifest distinct battle mods, forged footprints and abode breakthrough scaling", testDistinctDaosAndBreakthrough);
  test("late-game realms 6-10 events, 10+ branching dialogues, and severing/convergence sagas resolve cleanly", testLateGameNarrativeAndDialogues);
  test("review fixes: flame-choked AI unstalled, multi-hazard push preview, withdraw FX reset, escape vs victory, choice guards", testReviewFixesV2);
  test("expanded living world: 200+ unique hexes across 5 biomes, 12 sects with grid arts, and 750+ NPCs", testExpandedWorldAndLivingSociety);
  test("wave 2 narrative: 270+ events, 18 sagas, 15+ dialogues, and 4 new sagas resolve cleanly", testWave2SagasEventsAndDialogues);
  test("wave 2 review fixes: legacy 9-sect migration, live queued conds, demon home unrest, mediation truce, elder ascension, refugee cap", testWave2ReviewFixes);
  test("dynamic portraits respond to lifespan ratio, alignment, beauty/charm, realm, element, wounds, and NPC traits", testDynamicPortraits);
  test("wave 3 living cosmos: all 10 interconnected systems, battle arrays, weapon spirits, and past-life echoes", testWave3LivingCosmosSystems);
  test("wave 3 narrative: 38 Gemini events/dialogues/sagas resolve cleanly with bespoke splash cards", testWave3NarrativeAndSagas);
  test("wave 3 review fixes: unified pill grades, legacy ownSect seat, mortal war gate, dead bounties, ruin preceptor, nemesis nid, forged robe/boots, auction ceiling", testWave3ReviewFixes);
  test("wave 4 immortal cosmos: all 10 interconnected systems, battle puppets, all 12 Dao domains, flames, stances, fusion, steles & boons", testWave4ImmortalCosmosSystems);
  test("wave 4 narrative & art: 36 Gemini events/dialogues/sagas & all 19 bespoke WebP artworks verified", testWave4NarrativeAndSagas);
  test("wave 4 review fixes: 12 canonical Dao domains, treaty raids, anchor reserve, refine caps, fused preview, beast boon, domain pulse & puppet scale", testWave4ReviewFixes);
  test("cross-system integration polish: 7 closed qi leaks, method breakthrough & haze, imperial canon, teaching methods, denizen age gate, HUD/creator/weapon metadata", testCrossSystemIntegrationPolish);
  test("wave 5 living world & world-shaping: all 10 systems (veins, roaming, demand/roads, calamities, lectures, sect politics, sentiment, era, landmarks & legacy)", testWave5LivingWorldSystems);
  test("wave 5 narrative & art: 33 Gemini events/dialogues/sagas & 7 bespoke WebP artworks verified", testWave5NarrativeAndArt);
  test("wave 5 review fixes: UI ReferenceErrors, canonical saga landmarks, calamity tx, era/lecture sync, sect diplomacy, stationed NPCs & legacy upsert", testWave5ReviewFixes);
  test("wave 6 celestial destiny & lineages: all 10 systems, bloodline burst, grotto suppression, companion resonance, assembly & ascension gate", testWave6CelestialSystems);
  test("wave 6 narrative & art: 37 Gemini events/dialogues/sagas & 8 bespoke WebP artworks verified", testWave6NarrativeAndArt);
  test("wave 6 review fixes: lowercase meta, empty annals, single atk/ward stack, spar vow exemption, codex id, gate/grotto/crater/disciple/omen/bloodline invariants", testWave6ReviewFixes);
  test("wave 7 forbidden arcana & soul avatars: all 10 systems, avatar ally, swarm strike, weapon intent, forbidden arts, abyssal chasm, immortal talismans & samsara vault", testWave7ArcanaSystems);
  test("wave 7 narrative & art: 35 Gemini events/dialogues/sagas & 9 bespoke WebP artworks verified", testWave7NarrativeAndArt);
  test("wave 7 review fixes: vault eviction guard, insect rank/XP persistence, consign cap, forbidden targeting, abyss saga, legacy seat, repair cost, connected tribute & Heaven appraisal", testWave7ReviewFixes);
  test("consolidation pass: cross-system synergies (no double-stack) and streamlined 4/3/3 menu navigation", testConsolidationSynergiesAndNavigation);
  test("interactive mini-games: tribulation trial, forge/refine anvil, talisman trace, bagua array, astrolabe, relic probe, flame tame & ancient cauldron", testInteractiveMinigames);
  test("ancestral clans: background origins, hall upgrades, treasury, heirloom vault, kinsmen, noble houses, crises, shrine ritual & heir succession", testAncestralClanSystem);
  test("imperial surnames, persistent family trees and NPC ceiling guidance", testFamilyTreeAndCeilingGuidance);
  test("Grand Codex indexes the catalogs and guides with searchable links and live hints", testGrandCodexWiki);
  test("polish pass: icon/glossary/sw asset integrity, live HUD chips, keyboard accessibility, overlay cleanup & mobile responsive CSS", testPolishInvariants);
  test("Imperial dynasty, capital, court, reign and succession share state", testUnifiedImperialSystem);
  test("the physical Imperial Court persists and its officers wear regalia", testPhysicalPersistentEmpireAndPortraits);
  test("Imperial Heir inherits the Sovereign Dynasty kit with age and realm gates", testImperialHeirStanding);
  test("imperial family, clan and court share one identity: sole People entries, Crown Heir standing, Sovereign Patriarch & succession", testImperialClanIdentity);
  test("every NPC is one person: no duplicate records after save/load or succession, no living namesakes, distinct clan roster", testEveryNpcIsOnePerson);
  test("birth system overhaul: 24 destinies, 18 origin profiles, 20 omen imprints, natal star resonance, 10 synergies & full cross-system wiring", testBirthSystemOverhaul);
  test("world systems overhaul: clan rank gating, nobility & Imperial Court, child genetics, mortal-majority world, weapon-gated arts & social age gating", testWorldSystemsOverhaul);
  test("cultivation methods: qi gate, root compatibility grades, tier scaling, sect/market/auction/ruin/clan/master/heir acquisition & legacy migration", testCultivationMethodsSystem);
  test("NPCs share cultivation, court, clan, weapon and birth systems", testNpcFullSystemsSimulation);
  test("young Living Saint portraits, romance orientation & courting friends", testSaintPortraitOrientationAndFriendCourtship);
  test("Imperial Clan & Court: sect-surpassing Spirit-Array, Court Service prodigies, Commissions, Dragon Pool, Academy, Armory & peerage", testImperialCultivationAndProdigyService);
  test("polish: officeholder romance via E.isCompanion, Grand Codex halls/commissions/supplies/offices/romance & live badges, title orientation pills, 6-tab Court reflow", testPolishCrossIntegrationAndWiki);
  console.log(`\nAll ${passed} web tests passed.`);
} catch (err) {
  console.error("\n✗ " + err.message);
  console.error(err.stack);
  process.exit(1);
}
