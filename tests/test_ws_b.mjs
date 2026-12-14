/* Regression tests for Workstream B — events & relationships.
 *   3.1  inherited cultivation methods respect family / clan alignment
 *   4.1  age-appropriate event choices are decided before presentation
 *   5.1  friendship never auto-creates a formal master; discipleship is offered
 *        and accepted or declined explicitly
 *
 * Run with:  node tests/test_ws_b.mjs
 */

import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as Ev from "../web/events.js";
const { EVENTS } = Ev;

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error("Assertion failed: " + (msg || ""));
}
function test(name, fn) {
  fn();
  passed += 1;
  console.log("  ✓ " + name);
}
const ev = id => EVENTS.find(e => e.id === id);
const labelOf = (c, ch) => typeof ch.label === "function" ? ch.label(c) : ch.label;
const ALWAYS = { random: () => 0, randint: a => a, uniform: a => a, choice: arr => arr[0], choices: arr => arr[0], sample: (arr, n) => arr.slice(0, n) };
const NEVER = { random: () => 0.999999, randint: (a, b) => b, uniform: (a, b) => b, choice: arr => arr[arr.length - 1], sample: (arr, n) => arr.slice(-n) };

function kid(seed, bg, age) {
  const c = L.bornCharacter(new E.RNG(seed), "Test Child", "female", { backgroundKey: bg });
  c.age = age; c.awakened = true; c.alive = true;
  return c;
}

/* ------------------------- 3.1 method alignment ------------------------- */
function testMethodAlignment() {
  // The devil-path flag follows the sect's alignment.
  assert(D.methodIsDevilPath("blood_sea") && D.methodIsDevilPath("shadow_devour"), "Blood Demon Cult canons are devil-path");
  assert(!D.methodIsDevilPath("azure_wood") && !D.methodIsDevilPath(D.IMPERIAL_METHOD_KEY), "orthodox and imperial canons are not");
  // The reported case: a Dark-rooted imperial heir used to be taught the Blood Sea Devouring Art.
  const heir = L.bornCharacter(new E.RNG(6), "Heir", "male", { backgroundKey: "imperial_heir", rootKey: "variant" });
  assert(heir.root.elements?.includes("Dark"), "fixture is a Dark-rooted imperial heir");
  assert(E.methodEffectiveMult(heir, "blood_sea") > E.methodEffectiveMult(heir, E.backgroundStarterMethod(heir)), "blood_sea would have been the fastest raw pick");
  assert(!D.methodIsDevilPath(E.backgroundStarterMethod(heir)), "the dynasty never teaches its heir a devil-path canon");
  assert(!heir.cultivationMethods.some(D.methodIsDevilPath), "the heir knows no devil-path art");
  E.ensureClan(heir);
  assert(!heir.clan.methods.some(D.methodIsDevilPath), "the dynasty's clan hall enshrines no devil-path art");
  // Seeded sweep across births and backgrounds.
  let orthodox = 0, demon = 0;
  for (const bg of D.BACKGROUNDS.map(b => b[0])) {
    for (let s = 0; s < 160; s++) {
      const c = L.bornCharacter(new E.RNG(9000 + s * 13), "Sweep", s % 2 ? "male" : "female", { backgroundKey: bg });
      E.ensureCultivationMethods(c);
      if (bg === "demon") { assert(c.cultivationMethods.some(D.methodIsDevilPath), "a devil-path house keeps its blood art"); demon++; continue; }
      assert(!c.cultivationMethods.some(D.methodIsDevilPath), `${bg} birth (seed ${s}) must not inherit a devil-path method`);
      if (c.methodOrigins && c.cultivationMethods.length) assert(c.cultivationMethods.every(k => E.methodOrigin(c, k)?.kind === "inherited"), "birth methods read as inherited canon");
      orthodox++;
    }
  }
  assert(orthodox > 2000 && demon === 160, "the sweep covered every background");
  // The shared rule, and family consistency.
  const saint = { backgroundKey: "noble", karma: 30 };
  assert(!E.methodAlignmentOk(saint, "blood_sea"), "an orthodox child is not handed a devil art");
  assert(E.methodAlignmentOk(saint, "azure_wood"), "orthodox arts pass freely");
  assert(E.methodAlignmentOk(saint, "blood_sea", [{ sectKey: "bloodcult" }]), "a devil-path parent keeps the family tradition");
  assert(E.methodAlignmentOk({ karma: D.DEVIL_PATH_KARMA - 1 }, "blood_sea"), "deep negative karma is devil-aligned");
  assert(E.methodAlignmentOk({ demonic: true }, "shadow_devour"), "a fallen demon NPC is devil-aligned");
  // Heir inheritance: an orthodox forebear who merely owned a looted devil art does not pass it on.
  const forebear = { backgroundKey: "noble", karma: 10, activeMethod: "five_phase_circulation", cultivationMethods: ["five_phase_circulation", "blood_sea"] };
  const heir2 = kid(77, "noble", 16);
  E.inheritCultivationMethods(heir2, forebear.cultivationMethods, forebear.activeMethod, [forebear]);
  assert(!heir2.cultivationMethods.includes("blood_sea"), "an orthodox forebear's stray devil art is not inherited");
  assert(E.methodOrigin(heir2, "five_phase_circulation")?.kind === "inherited", "inherited canon is labelled as such");
  const devilSire = { backgroundKey: "demon", karma: -50, activeMethod: "blood_sea", cultivationMethods: ["blood_sea"] };
  const heir3 = kid(78, "demon", 16);
  heir3.root = { ...heir3.root, key: "variant", elements: ["Dark"] };
  E.inheritCultivationMethods(heir3, devilSire.cultivationMethods, "blood_sea", [devilSire]);
  assert(heir3.cultivationMethods.includes("blood_sea"), "a devil-path line keeps its canon");
  // NPC world simulation obeys the same rule: anyone circulating a devil art belongs to a devil line.
  const rng = new E.RNG(4242);
  const c = L.bornCharacter(rng, "World Walker", "male", { backgroundKey: "noble" });
  for (let y = 0; y < 60 && c.alive; y++) L.ageUp(c, rng);
  const devilUsers = (c.world.npcs || []).filter(n => D.methodIsDevilPath(n.methodKey));
  for (const n of devilUsers)
    assert(n.demonic || n.devilLineage || D.SECT_BY_KEY[n.sectKey]?.[2] === "demonic" || (n.karma ?? 0) <= D.DEVIL_PATH_KARMA,
      `NPC ${n.name} circulates ${n.methodKey} without belonging to a devil-path line`);
}

/* ----------------------- 4.1 age-appropriate events ---------------------- */
const ADULT_RX = /\b(potential partner|romance|flirt\w*|seduc\w*|brothel|court (them|her|him)|propose marriage|wine|liquor|drinking contest|drink(ing)? (three cups|deeply from the jar))\b/i;
function testAgeAppropriateEvents() {
  // A six-year-old of a great house at the grand banquet.
  const child = kid(31, "imperial_heir", 6);
  child.reputation = 0;
  const banquet = ev("grand_banquet");
  assert(Ev.eventEligible(child, banquet), "a child of an imperial house may attend the grand banquet");
  const shown = Ev.visibleChoices(child, banquet);
  const labels = shown.map(ch => labelOf(child, ch));
  assert(!labels.includes("Mingle with the elite"), "no 'Mingle with the elite' for a six-year-old");
  assert(labels.some(l => /children/.test(l)) && labels.some(l => /elders/.test(l)) && labels.some(l => /demonstrations/.test(l)), "children get age-appropriate alternatives");
  for (const ch of shown) for (const o of ch.result.odds?.(child) || []) assert(!/partner/i.test(o.label) && o.chance > 0, "no zero / romance roll is shown to a child");
  assert(!/wine/i.test(banquet.text(child)), "the child's banquet is not described with flowing wine");
  const adult = kid(32, "imperial_heir", 24);
  adult.reputation = 60;
  const aLabels = Ev.visibleChoices(adult, banquet).map(ch => labelOf(adult, ch));
  assert(aLabels.includes("Mingle with the elite") && !aLabels.some(l => /children/.test(l)), "adults see the adult options");
  const elite = Ev.visibleChoices(adult, banquet).find(ch => labelOf(adult, ch) === "Mingle with the elite");
  assert(elite.result.odds(adult).every(o => o.chance > 0), "an adult's partner roll is a real chance");
  // A youth (12-15) mingles with young talents, without courtship rolls.
  const youth = kid(33, "noble", 13);
  const yLabels = Ev.visibleChoices(youth, banquet).map(ch => labelOf(youth, ch));
  assert(yLabels.includes("Mingle with the young talents") && !yLabels.includes("Mingle with the elite"), "a youth mingles with peers");
  // Systematic sweep: across child ages, nothing visible is romance/alcohol themed,
  // and no visible roll is zeroed out merely by age (compare with an adult clone).
  let checked = 0;
  for (const age of [6, 8, 10, 12, 14, 15]) {
    for (const bg of ["imperial_heir", "peasant", "demon"]) {
      const c = kid(100 + age, bg, age);
      c.reputation = 60; c.realm = Math.min(3, Math.floor(age / 5)); c.charm = 40;
      const grown = structuredClone(c); grown.age = 30;
      for (const e of EVENTS) {
        if (!e.choices || e.awakened === false || !Ev.ageFits(c, e.minAge, e.maxAge)) continue;
        for (const ch of Ev.visibleChoices(c, e)) {
          let label = "";
          try { label = labelOf(c, ch); } catch { continue; }
          assert(!ADULT_RX.test(label), `${e.id}: child (age ${age}) is shown adult choice "${label}"`);
          let kidOdds = [], adultOdds = [];
          try { kidOdds = ch.result.odds?.(c) || []; adultOdds = ch.result.odds?.(grown) || []; } catch { continue; }
          kidOdds.forEach((o, i) => {
            assert(!/if old enough/i.test(o.label), `${e.id}: "${o.label}" roll shown`);
            if (o.chance === 0 && (adultOdds[i]?.chance || 0) > 0) throw new Error(`${e.id}: "${o.label}" is 0% for a ${age}-year-old only because of age`);
          });
          checked++;
        }
      }
    }
  }
  assert(checked > 500, `the sweep inspected many child-visible choices (${checked})`);
  // Option-level eligibility uses the canonical D.AGE_MIN table.
  assert(Ev.ageFits({ age: 15 }, "romance") === false && Ev.ageFits({ age: 16 }, "romance") === true, "string age keys resolve through D.ageMin");
  assert(Ev.choiceEligible({ age: 10 }, { minAge: "carouse", label: "x" }) === false, "a carouse choice is hidden from a child");
  // An event whose every choice is hidden does not fire.
  assert(!Ev.eventEligible(kid(40, "peasant", 10), { id: "t", choices: [{ minAge: "romance", label: "x", result: () => "" }] }), "an event with no visible choice is ineligible");
  // A full simulated childhood never presents an adult choice.
  const life = L.bornCharacter(new E.RNG(808), "Little One", "male", { backgroundKey: "royal" });
  const lr = new E.RNG(808);
  for (let y = 0; y < 15 && life.alive; y++) {
    const out = L.ageUp(life, lr);
    for (const card of out.events || []) {
      if (!card || card.auto || !card.choices || life.age >= 16) continue;
      for (const ch of card.choices) assert(!ADULT_RX.test(ch.label || ""), `age ${life.age}: card ${card.id} offers "${ch.label}"`);
    }
  }
}

/* ---------------------- 5.1 discipleship is consensual -------------------- */
function senior(c, i, extra = {}) {
  const npc = { nid: 880000 + i, name: `Senior Wanderer ${i}`, role: "world", alive: true, home: c.location, realm: 6, age: 240, ...extra };
  E.ensureNpcProfile(npc, new E.RNG(i + 1));
  npc.realm = 6; npc.isMortal = false;
  if (npc.geno.rootKey === "none") npc.geno.rootKey = "dual";
  return npc;
}
function testNoInvoluntaryMaster() {
  // Befriending a far mightier cultivator: never an automatic master, many times over.
  let offers = 0;
  for (let i = 0; i < 300; i++) {
    const c = kid(500 + i, "peasant", 18);
    c.realm = 1; c.reputation = 80; c.charm = 90;
    const npc = senior(c, i);
    L.acquaintDenizen(c, npc, new E.RNG(i));
    const bond = c.relationships.find(n => n.nid === npc.nid);
    assert(!bond || E.effectiveRole(bond) !== "master", "acquaintance never creates a master");
    assert(!E.hasFormalMaster(c), "no formal master without consent");
    if (c.discipleOffer) { offers++; assert(E.pendingDiscipleOffer(c)?.npc === bond && bond.role === "friend", "an offer leaves them a friend until you answer"); }
  }
  assert(offers > 20, `seniors do sometimes offer discipleship (${offers})`);
  // Long friendships with high affinity, years of social actions and life events: still no master.
  const c = kid(901, "noble", 10);
  c.realm = 0; c.spiritStones = 99999;
  const friend = senior(c, 9001, { role: "friend", affinity: 95 });
  c.relationships.push(friend);
  const rng = new E.RNG(901);
  for (let y = 0; y < 40 && c.alive; y++) {
    for (const act of ["talk", "gift", "spar"]) L.doRelationAction(c, friend, act, rng);
    L.ageUp(c, rng);
    assert(!c.relationships.some(n => n.alive && n.role === "master"), `year ${y}: a master appeared without being accepted`);
    if (c.discipleOffer) delete c.discipleOffer;   // the player keeps ignoring the card
  }
  // Joining a sect only brings an elder's offer.
  const j = kid(902, "peasant", 16);
  j.realm = 1; j.root = { ...j.root, key: "heavenly" };
  for (let k = 0; k < 20 && !j.sectKey; k++) E.attemptJoin(j, ALWAYS, "cloudmist");
  assert(j.sectKey && !E.hasFormalMaster(j), "joining a sect does not bind a master");
  assert(E.pendingDiscipleOffer(j)?.source === "sect", "a sect elder offers instead");
}
function testAcceptDeclineAndPersistence() {
  const mk = seed => {
    const c = kid(seed, "noble", 14);
    c.realm = 1;
    const npc = senior(c, seed, { role: "friend", affinity: 60, tmpr: "righteous" });
    c.relationships.push(npc);
    return { c, npc };
  };
  // Accept through the event card.
  {
    const { c, npc } = mk(1001);
    assert(E.discipleshipFit(c, npc).ok, "a warm senior friend is a fitting master: " + E.discipleshipFit(c, npc).reason);
    assert(E.makeDiscipleOffer(c, npc, "bond"), "an offer is recorded");
    const card = ev("discipleship_offer");
    assert(Ev.eventEligible(c, card), "the offer card is due");
    const shown = Ev.visibleChoices(c, card).map(ch => labelOf(c, ch));
    assert(shown.length === 2 && /Accept/.test(shown[0]) && /Decline/.test(shown[1]), "Accept / Decline are presented");
    assert(/Your family/.test(card.text(c)), "a minor's family is acknowledged");
    // Save/load with the offer pending.
    const loaded = E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(1));
    assert(E.pendingDiscipleOffer(loaded), "a pending offer survives save/load");
    card.choices[0].result(loaded);
    const m = loaded.relationships.find(n => n.nid === npc.nid);
    assert(E.effectiveRole(m) === "master" && m.formalMaster && E.hasFormalMaster(loaded), "accepting makes them your formal master");
    assert(E.npcRoleLabel(m) === "Master" && !loaded.discipleOffer, "the People tab reads Master and the offer is cleared");
    assert(L.relationActions(loaded, m).some(a => a.id === "seekteaching" || a.id === "mguidance"), "a master offers master actions");
    const again = E.migrateSave(JSON.parse(JSON.stringify(loaded)), new E.RNG(2));
    assert(again.relationships.some(n => n.nid === npc.nid && n.role === "master"), "the master persists through save/load");
    assert(!E.discipleshipFit(again, senior(again, 4)).ok, "one master at a time");
  }
  // Decline.
  {
    const { c, npc } = mk(1002);
    E.makeDiscipleOffer(c, npc, "bond");
    ev("discipleship_offer").choices[1].result(c);
    assert(npc.role === "friend" && !E.hasFormalMaster(c) && !c.discipleOffer, "declining keeps them a friend");
    assert(npc.mentor && E.npcRoleLabel(npc) === "Mentor", "a gracious senior becomes an informal mentor");
    assert(L.relationActions(c, npc).some(a => a.id === "mguidance"), "a mentor still gives guidance");
    assert(!E.discipleshipFit(c, npc).ok, "they do not re-offer straight away");
    c.age += E.DISCIPLE_OFFER_COOLDOWN;
    assert(E.discipleshipFit(c, npc).ok, "after the cooldown they may ask again");
  }
  // The player asks.
  {
    const { c, npc } = mk(1003);
    assert(L.relationActions(c, npc).some(a => a.id === "askdisciple"), "you may ask a fitting senior to accept you");
    L.doRelationAction(c, npc, "askdisciple", ALWAYS);
    assert(E.effectiveRole(npc) === "master", "a successful request makes them your master");
    const { c: c2, npc: n2 } = mk(1004);
    L.doRelationAction(c2, n2, "askdisciple", NEVER);
    assert(n2.role === "friend" && n2.discipleDeclinedAge === c2.age, "a refused request leaves them a friend");
  }
  // Fit respects sect, alignment and realm.
  {
    const { c, npc } = mk(1005);
    c.sectKey = "azure"; npc.sectKey = "heavensword";
    assert(!E.discipleshipFit(c, npc).ok, "a senior of a rival sect does not take you");
    npc.sectKey = "bloodcult";
    assert(!E.discipleshipFit(c, npc).ok, "an orthodox youth never kneels to a devil-path cultivator");
    const { c: c3, npc: n3 } = mk(1006);
    n3.realm = c3.realm + 1;
    assert(!E.discipleshipFit(c3, n3).ok, "a near-peer is no master");
    const tot = kid(1007, "noble", 4); const n4 = senior(tot, 1007, { role: "friend", affinity: 90 });
    assert(!E.discipleshipFit(tot, n4).ok, "no formal discipleship before the Awakening");
  }
  // Sworn siblings and labels.
  {
    const { c, npc } = mk(1008);
    npc.affinity = 80;
    assert(E.npcRoleLabel(npc) === "Friend", "a friend reads Friend");
    assert(L.relationActions(c, npc).some(a => a.id === "swear"), "close friends may swear kinship");
    L.doRelationAction(c, npc, "swear", new E.RNG(3));
    assert(npc.sworn && E.npcRoleLabel(npc) === "Sworn Sibling" && npc.role === "friend", "a sworn sibling is not a master");
  }
  // Legacy saves keep the masters they already had.
  {
    const old = kid(1009, "peasant", 30);
    old.relationships.push({ name: "Elder Old Save", role: "master", affinity: 40, power: 9000, alive: true });
    const back = E.migrateSave(JSON.parse(JSON.stringify(old)), new E.RNG(9));
    assert(back.relationships.some(n => n.name === "Elder Old Save" && n.role === "master"), "existing masters are kept");
    assert(E.methodOrigin(back, "nonexistent") === null, "legacy saves without method origins load");
  }
}

console.log("The Nine Heavens — Workstream B tests\n");
try {
  test("3.1 cultivation methods respect family alignment (player, heirs, NPC world)", testMethodAlignment);
  test("4.1 age-appropriate event choices are filtered before presentation", testAgeAppropriateEvents);
  test("5.1 friendship never creates a master; seniors only offer", testNoInvoluntaryMaster);
  test("5.1 discipleship offers: accept, decline, request, fit rules, labels & save/load", testAcceptDeclineAndPersistence);
  console.log(`\nAll ${passed} Workstream B tests passed.`);
} catch (err) {
  console.error("\n✗ " + err.message);
  console.error(err.stack);
  process.exit(1);
}
