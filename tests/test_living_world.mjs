import assert from "node:assert/strict";
import test from "node:test";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as C from "../web/combat.js";
import { codexPlayerBadges, getCodexEntry, validateCodexLinks } from "../web/codex.js";
import { EVENTS, eventEligible } from "../web/events.js";
import { describePlayerPortrait } from "../web/assets.js";

const rng = () => new E.RNG(87531);
function heir() {
  const c = L.bornCharacter(rng(), "Lin Crown", "male", {
    backgroundKey: "imperial_heir", rootKey: "heavenly_jade", physiqueKey: "jade_dragon", weaponStyle: "fist",
  });
  Object.assign(c, { age: 30, realm: 6, awakened: true, location: E.getImperialCapital(c).id });
  Object.assign(c.nobility, { courtFavor: 200, mandate: 100 });
  E.ensureEmpire(c);
  return c;
}
const reload = c => E.migrateSave(JSON.parse(JSON.stringify(c)), rng());
const event = id => EVENTS.find(e => e.id === id);

test("an imperial heir can serve as preceptor without losing succession", () => {
  let c = heir();
  assert.ok(c.movementArts.includes("cloudstride"));
  assert.equal(E.equippedWeaponType(c), "fist");
  assert.equal(c.weaponIntent.style, "fist");
  assert.ok(!C.skillWeaponBlocked(c, C.SKILLS.vajra_fist));
  assert.ok(!event("youth_chores").cond(c));
  E.acceptStatePreceptor(c);
  c = reload(c);
  assert.equal(c.world.empire.offices.heir, "player");
  assert.equal(c.world.empire.offices.preceptor, "player");
  assert.equal(E.resolveTitle(c, c), "Imperial Heir");
  const censor = E.imperialPersonByKey(c, c.world.empire.offices.censor);
  L.acquaintDenizen(c, censor, { random: () => 0.999 });
  assert.ok(c.relationships.includes(censor));
  assert.equal(E.effectiveRole(censor), "friend");
  assert.equal(censor.courtOffice, "censor");
  assert.ok(E.claimDragonThrone(c).ok);
  assert.ok(!event("dlg_noble_grand_chancellor").cond(c));
  assert.notEqual(describePlayerPortrait({ ...c, age: 40, maxAge: 1000 }).face, "sectmaster");
});

test("marriage uses one world identity, teaches the house method and distinguishes ascension", () => {
  let c = heir();
  assert.ok(E.claimDragonThrone(c).ok);
  const kinCount = c.clan.kinsmen.length;
  const spouses = c.world.npcs.filter(n => n.role === "rogue" && n.alive && n.realm >= 2).slice(0, 2);
  assert.equal(spouses.length, 2);
  for (const n of spouses) {
    Object.assign(n, { role: "companion", sex: "female", affinity: 90, methodKey: "mortal_breathing" });
    c.relationships.push(n);
    L.marry(c, n, rng());
    assert.notEqual(n.methodKey, "mortal_breathing");
  }
  c = reload(c);
  assert.equal(c.clan.kinsmen.length, kinCount);
  const [first, second] = L.livingSpouses(c);
  assert.equal(E.resolveTitle(c, first), "Empress Consort");
  assert.equal(E.resolveTitle(c, second), "Imperial Consort");
  assert.equal(second.home, E.getImperialCapital(c).id);
  assert.equal(second.clanName, c.clan.name);
  assert.equal(E.householdMembers(c).filter(n => n === second).length, 1);
  assert.ok(!event("companion_peril").cond(c));
  assert.equal(E.npcByNid(c, second.nid), second);
  E.ascendNpc(c, first, rng());
  c = reload(c);
  assert.equal(E.lifeStatus(c.relationships.find(n => n.nid === first.nid)), "Ascended");
  assert.equal(E.lifeStatus(c.familyTree.nodes.find(n => n.id === first.familyId)), "Ascended");
  assert.equal(E.resolveTitle(c, L.livingSpouses(c)[0]), "Empress Consort");
});

test("household resolves threats, retainer office survives reload and champion comes from the roster", () => {
  let c = heir();
  assert.ok(E.claimDragonThrone(c).ok);
  c.clan.crisis = { key: "rival_vendetta", spawnedAge: 29 };
  c.clan.kinsmen[0].qiExp = 5300;
  assert.match(E.tickClan(c, rng()).join(), /stand down/);
  assert.equal(c.clan.crisis, null);
  assert.ok(c.clan.kinsmen.every(k => k.qiExp <= 100));
  const k = c.clan.kinsmen[0];
  const result = E.appointCourtOffice(c, "censor", k);
  assert.ok(result.ok, result.messages.join());
  c = reload(c);
  assert.equal(E.imperialPersonByKey(c, c.world.empire.offices.censor), c.clan.kinsmen[0]);
  const house = D.RIVAL_CLANS[0].key;
  const champion = E.houseMembers(c, house)[0];
  assert.equal(C.makeRivalHouseChampion(c, house, rng()).name, champion.name);
});

test("manuals and body limits survive reload, Dao focus is independent of passive power", () => {
  let c = heir();
  c.physiqueKey = "ordinary";
  c.spiritStones = 20000;
  E.advanceBodyTempering(c, 30000);
  assert.equal(c.bodyRealm, 4);
  assert.equal(c.temper, D.BODY_REALMS[4][2]);
  E.studyBody(c);
  assert.equal(E.bodyRealmCap(c), 5);
  const speed = E.bodyTemperingSpeed(c);
  E.studyBody(c);
  c = reload(c);
  assert.equal(E.bodyRealmCap(c), 5);
  assert.ok(E.bodyTemperingSpeed(c) > speed);
  const untempered = { ...c, bodyRealm: 0 };
  const hpPerPower = actor => C.playerCombatStats(actor).maxHp / E.power(actor, false);
  assert.ok(hpPerPower(c) > hpPerPower(untempered));
  const before = E.power(c);
  c.daos = ["body"];
  c.daoLevels = { body: 3 };
  assert.ok(E.power(c) > before && E.daoBattleMods(c).hp > 0);
  assert.equal(D.DAO_BY_KEY.body[3], 0);
  const after = E.power(c);
  c.daoFocus = "body";
  assert.equal(E.power(c), after);
});

test("a recruited prodigy never has a second independent life", () => {
  let c = heir();
  assert.ok(E.claimDragonThrone(c).ok);
  const prodigy = c.clan.kinsmen.find(k => k.role === "prodigy" && k.realm >= 2);
  const { disciple } = E.recruitClanProdigy(c, prodigy.id);
  assert.equal(disciple, prodigy);
  c = reload(c);
  const k = c.clan.kinsmen.find(n => n.id === prodigy.id);
  assert.equal(k, E.npcByNid(c, k.nid));
  assert.ok(c.relationships.includes(k));
  const age = k.age;
  E.tickClan(c, rng());
  assert.equal(k.age, age);
  E.ascendNpc(c, k, rng());
  assert.equal(reload(c).clan.kinsmen.find(n => n.id === k.id).alive, false);
});

test("heir keeps the same world, sect outcome, people, timers and personal training", () => {
  const c = heir();
  c.age = 55;
  c.world.year = 216;
  c.ownSect = { name: "Lin Sect", prestige: 30, members: 12, founded: 32, threat: { key: "azure", since: 54 } };
  c.sectTreaties = { fiveelem: "ally" };
  c.world.locations[0].prosperity = 83;
  c.world.starfalls = [{ locId: 0, spawnedAge: 54, expiresAge: 57 }];
  E.ensureSectWorld(c).bloodcult.destroyed = { age: 40, year: 201, by: c.name };
  const child = { name: "Lin Xin", sex: "female", role: "family", kin: "Daughter", born: 34,
    age: 21, realm: 3, stage: 2, bodyRealm: 2, bodyExp: 244, alive: true, _awakened: true,
    geno: { ...E.rollGenome(rng()), rootKey: "heavenly", physiqueKey: "ordinary" } };
  c.relationships.push(child);
  E.linkWorldNpc(c, child);
  const { nid } = c.world.npcs.find(n => n.role === "rogue" && n.alive);
  const next = reload(L.succeedAsHeir(c, child, rng()));
  assert.equal(next.backgroundKey, "royal");
  assert.equal(next.world.year, 216);
  assert.equal(next.ownSect.threat.since, next.age - 1);
  assert.equal(next.sectTreaties.fiveelem, "ally");
  assert.equal(next.world.locations[0].prosperity, 83);
  assert.equal(next.world.starfalls[0].expiresAge - next.age, 2);
  assert.equal(E.sectActive(next, "bloodcult"), false);
  assert.equal(E.npcByNid(next, nid).name, E.npcByNid(c, nid).name);
  assert.ok(!next.world.npcs.some(n => n.nid === child.nid || n.name === child.name));
  assert.deepEqual([next.realm, next.stage, next.bodyRealm, next.temper], [3, 2, 2, 244]);
  next.world.locations[0].prosperity = 2;
  assert.equal(c.world.locations[0].prosperity, 83);
  assert.equal(c.world.starfalls[0].expiresAge, 57);
});

test("sect hunters are living elders and a vanished hunting party cannot collect a bribe", () => {
  const c = heir();
  c.spiritStones = 500;
  const start = event("ancientclan_start"), trial = event("ancientclan_trial");
  assert.ok(start.cond(c));
  const elder = c.world.npcs.find(n => n.sectKey === "bloodcult" && n.sectRank === 4);
  for (const n of c.world.npcs) {
    if (n.sectKey && D.SECT_BY_KEY[n.sectKey]?.[2] === "demonic" && n !== elder && n.sectRank < 5)
      n.alive = false;
  }
  elder.power = 100;
  trial.choices[0].result(c, rng(), {
    fight: (enemy, opponent) => {
      assert.equal(opponent, elder);
      assert.equal(enemy[1], elder.power);
      return E.fight(c, rng(), enemy, opponent);
    },
  });
  assert.equal(elder.alive, false);
  const saved = reload(c);
  assert.equal(E.npcByNid(saved, elder.nid), null);
  for (const key of E.activeSectKeys(saved)) if (D.SECT_BY_KEY[key][2] === "demonic")
    E.ensureSectWorld(saved)[key].destroyed = { by: saved.name, age: saved.age };
  assert.equal(trial.choices[2].cond(saved), false);
  assert.match(trial.choices[0].result(saved, rng(), {}).join(), /safely past/);
});

test("the treasury migrates once, responds to unrest and charges the quoted market price", () => {
  let c = heir();
  delete c.world.empire.fiscalVersion;
  c.world.empire.treasury = 14000;
  c = reload(c);
  assert.ok(c.world.empire.treasury > 400000);
  c.world.empire.treasury = 0;
  c = reload(c);
  assert.equal(c.world.empire.treasury, 0);
  for (const loc of c.world.locations) Object.assign(loc, { prosperity: 100, unrest: 0 });
  assert.equal(E.imperialReserveTarget(c, 100), 1000000);
  for (const loc of c.world.locations) loc.unrest = 80;
  assert.ok(E.imperialReserveTarget(c, 100) < 500000);
  E.tickEmpire(c, rng());
  assert.equal(c.world.empire.treasury, Math.round(E.imperialReserveTarget(c) / 10));
  const price = E.pricePill(c, "qi");
  assert.ok(price > E.pricePill({ ...c, realm: 0 }, "qi"));
  assert.equal(E.pillPriceFactor({ realm: 10 }), 3);
  c.spiritStones = price;
  E.buyPill(c, "qi", rng());
  assert.equal(c.spiritStones, 0);
  assert.match(codexPlayerBadges("pill:qi", c)[0].label, new RegExp(String(price)));
  assert.equal(codexPlayerBadges("guide_treasury", c).length, 2);
});

test("a failed war costs mandate and an outsider can only take the throne by winning a new campaign", () => {
  let c = L.bornCharacter(rng(), "Sun Dawn", "female", { backgroundKey: "noble" });
  const capital = E.getImperialCapital(c);
  Object.assign(c, { age: 30, realm: 7, awakened: true, location: capital.id });
  Object.assign(c.nobility, { rank: 6, courtFavor: 120, mandate: 100 });
  const empire = E.ensureEmpire(c);
  assert.equal(E.peerName(6, c), "Grand Duchess");
  assert.ok(!E.claimDragonThrone(c).ok);
  const attempt = E.beginThroneWar(c);
  assert.equal(attempt.defenders[0].nid, empire.offices.sovereign);
  assert.ok(!E.concludeThroneWar(c, attempt.war, "retreat").ok);
  assert.equal(c.nobility.mandate, 80);
  c.nobility.mandate = 100;
  assert.ok(!E.beginThroneWar(c).ok);
  assert.ok(!E.concludeThroneWar(c, attempt.war, "win").ok);
  c.age++;
  const next = E.beginThroneWar(c);
  capital.unrest = 0;
  const stability = empire.stability;
  assert.ok(E.concludeThroneWar(c, next.war, "win").ok);
  assert.equal(empire.stability, stability - 20);
  assert.equal(capital.unrest, 15);
  c = reload(c);
  assert.equal(c.world.empire.pastSovereigns.at(-1).fate, "usurpation");
  assert.equal(c.world.empire.offices.sovereign, "player");
});

test("political offers persist, expire, and recheck the proposed spouse at acceptance", () => {
  let c = heir();
  c.orientation = "any";
  L.tickProposals(c, rng());
  c = reload(c);
  const { person, expires } = L.pendingProposal(c);
  assert.equal(expires, c.age + 3);
  assert.equal(person, E.npcByNid(c, person.nid));
  person.alive = false;
  assert.equal(L.pendingProposal(c), null);
  L.answerProposal(c, person.nid, true, rng());
  assert.equal(L.livingSpouses(c).length, 0);
  L.tickProposals(c, rng());
  c.age += 5;
  L.tickProposals(c, rng());
  c.age = L.pendingProposal(c).expires;
  assert.equal(L.pendingProposal(c), null);
  L.tickProposals(c, rng());
  c.age += 2;
  L.tickProposals(c, rng());
  const offer = L.pendingProposal(c);
  L.answerProposal(c, offer.person.nid, false, rng());
  assert.equal(L.pendingProposal(c), null);
  assert.equal(L.livingSpouses(c).length, 0);
});

test("two political marriages share household identities and changing the primary consort survives reload", () => {
  let c = heir();
  c.orientation = "any";
  assert.ok(E.claimDragonThrone(c).ok);
  for (let i = 0; i < 2; i++) {
    L.tickProposals(c, rng());
    const { person, house } = L.pendingProposal(c);
    L.answerProposal(c, person.nid, true, rng());
    assert.equal(c.clan.rivalClans[house.key].status, "marriage_pact");
    assert.equal(c.clan.rivalClans[house.key].spouseNid, person.nid);
    assert.ok(person.married && c.relationships.includes(person));
    c.age += 5;
  }
  const [first, second] = L.livingSpouses(c);
  assert.ok(E.designateConsort(c, second).ok);
  c = reload(c);
  assert.equal(c.world.empire.household.consort, second.nid);
  const principal = E.npcByNid(c, second.nid);
  assert.ok(L.livingSpouses(c).includes(principal));
  L.severTies(c, principal, "divorce", rng());
  assert.equal(c.clan.rivalClans[second.clanKey].status, "neutral");
  assert.equal(reload(c).world.empire.household.consort, first.nid);
});

test("both founding parents can rank and each appears once after loading", () => {
  const c = reload(heir());
  const board = E.rankboardStanding(c, 25).ranked;
  for (const kin of ["Father", "Mother"]) {
    const p = c.relationships.find(n => n.kin === kin);
    assert.ok(p.age >= 200 && p.bodyRealm >= 6);
    assert.equal(p, E.npcByNid(c, p.nid));
    assert.equal(board.filter(x => x.ref === p).length, 1);
  }
  assert.ok(board.some(x => x.ref?.clanKey) && board.some(x => x.ref?.sectRank === 5));
  assert.ok(board.every((x, i) => !i || board[i - 1].power >= x.power));
});

test("Sovereign Flesh and derived martial stats match the live Codex and combat", () => {
  let c = heir();
  assert.equal(D.physiqueProfile(c.physiqueKey).rarity, "Mythic");
  assert.equal(E.bodyRealmCap(c), 8);
  E.advanceBodyTempering(c, 20000);
  const hp = C.playerCombatStats(c).maxHp, power = E.power(c);
  const before = E.martialStats(c);
  E.advanceBodyTempering(c, 20000);
  c = reload(c);
  const stats = E.martialStats(c);
  assert.equal(c.bodyRealm, 8);
  assert.equal(stats.strength, before.strength + 6);
  assert.equal(stats.agility, before.agility + 2);
  assert.equal(stats.endurance, before.endurance + 10);
  assert.ok(E.power(c) > power && C.playerCombatStats(c).maxHp > hp);
  assert.equal(codexPlayerBadges("guide_martial", c)[0].label, "Strength " + stats.strength);
  assert.equal(getCodexEntry("bodyrealm:8").title, D.bodyRealmName(8));
  assert.deepEqual(validateCodexLinks(), []);
});

test("old trial stages still work and ascended players can ease suppression without an envoy", () => {
  const c = heir();
  Object.assign(c, { realm: 10, age: 90, ascended: true, heavenlySuppression: 50, spiritStones: 600 });
  for (const id of ["dlg_heavenly_envoy", "dlg_w4_merit_arbiter", "w6_celestial_envoy_scroll", "dlg_w6_celestial_envoy"])
    assert.ok(!eventEligible(c, event(id)));
  const strain = event("w3_upper_realm_envoy_suppression");
  assert.ok(eventEligible(c, strain));
  strain.choices[2].result(c, rng(), { stones: x => c.spiritStones += x });
  assert.equal(c.spiritStones, 100);
  assert.equal(c.heavenlySuppression, 28);
  assert.doesNotMatch(strain.text(c), /envoy/i);
  c.arcs = { immortal_court: { stage: 2, since: c.age - 2 } };
  assert.ok(eventEligible(reload(c), event("immortal_court_climax")));
  assert.ok(event("immortal_court_climax").choices.every(ch => ch.label.includes("+")));
});

test("pre-martial saves keep proportional injuries, NPC gains and peerages across repeated loads", () => {
  const c = heir();
  delete c.martialVersion;
  Object.assign(c, { hp: 25, maxHp: 100 });
  const peer = c.world.npcs.find(p => p.alive && p.role === "rogue" && p.realm > 0 && !p.courtOffice);
  Object.assign(peer, { sex: "female", title: "Prince-Regent", nobilityRank: 6, bodyRealm: 4, techniques: [] });
  const rf = peer.realm * 10 + peer.stage + 1;
  peer.power = 2 * Math.round(rf ** 2.1 * (1 + E.npcAttr(peer, "constitution") * 0.008 +
    E.npcAttr(peer, "soul") * 0.005) + E.bodyMartialBase(peer));
  const saved = reload(reload(c));
  const restored = E.npcByNid(saved, peer.nid);
  assert.equal(restored.title, "Grand Duchess");
  assert.equal(saved.hp / saved.maxHp, 0.25);
  assert.equal(restored.power, 2 * E.npcPower(restored));
});

// A roll of 0.20 succeeds only for the extra match and the heirless birth rate.
function societyYear(c, roll = 0.20) {
  const r = rng();
  r.random = () => roll;
  return E.simulateSociety(c, r);
}
function nobleFamily(count = 2) {
  const c = heir();
  c.world.npcs = c.world.npcs.filter(n => n.clanKey === D.RIVAL_CLANS[0].key).slice(0, count);
  assert.equal(c.world.npcs.length, count);
  // The generated house now contains children and titled parents. These
  // fixtures exercise four independent adults with no existing heirs.
  for (const n of c.world.npcs) Object.assign(n, { age: 30, bonds: [], clanRank: 1, clanContrib: 0, parentNids: [], nobilityRank: 0 });
  return c;
}
function pair(a, b) {
  a.bonds = [{ kind: "spouse", nid: b.nid }];
  b.bonds = [{ kind: "spouse", nid: a.nid }];
}

test("heirless houses encourage courtship, protect proposals and resume seeking after loss", () => {
  const c = nobleFamily();
  const [a, b] = c.world.npcs;
  c.marriageProposal = { nid: a.nid };
  societyYear(c);
  assert.equal(a.bonds.length, 0);
  delete c.marriageProposal;
  b.age = 17;
  societyYear(c);
  assert.equal(a.bonds.length, 0);
  b.age = 18;
  societyYear(c);
  assert.equal(a.bonds[0].kind, "lover");
  societyYear(c);
  assert.equal(a.bonds[0].kind, "spouse");
  assert.ok(societyYear(c).some(e => e.kind === "birth" && e.text.includes("living heir")));
  const child = c.world.npcs[2];
  assert.ok(E.isHouseHeir(child));
  for (let i = 0; i < 3; i++) societyYear(c, 0);
  societyYear(c);
  assert.equal(c.world.npcs.length, 3);
  child.alive = false;
  societyYear(c);
  assert.equal(c.world.npcs.length, 4);
  assert.notEqual(c.world.npcs[3].nid, child.nid);
  assert.ok(getCodexEntry("guide_genetics").body.some(p => p.includes("36%")));
});

test("a birth ends the bonus immediately and a cross-house marriage can restore the other line", () => {
  const c = nobleFamily(4);
  const [a,b,d,e] = c.world.npcs;
  pair(a,b);
  pair(d,e);
  societyYear(c);
  assert.equal(c.world.npcs.length, 5);
  e.clanKey = D.RIVAL_CLANS[1].key;
  societyYear(c);
  assert.equal(c.world.npcs[5].clanKey, e.clanKey);
  Object.assign(c.world.npcs[4], { age: 40, clanRank: 4 });
  assert.equal(E.isHouseHeir(c.world.npcs[4]), false);
  for (let i = 0; i < 3; i++) societyYear(c);
  assert.equal(c.world.npcs[6].clanKey, a.clanKey);
});

test("ordinary families keep normal odds and a titled peer seeks a living child", () => {
  const c = nobleFamily();
  const [a,b] = c.world.npcs;
  delete a.clanKey;
  delete b.clanKey;
  pair(a,b);
  societyYear(c);
  assert.equal(c.world.npcs.length, 2);
  b.nobilityRank = 1;
  societyYear(c);
  assert.equal(c.world.npcs.length, 3);
  for (let i = 0; i < 4; i++) societyYear(c);
  assert.equal(c.world.npcs.length, 3);
  societyYear(c, 0.11);
  assert.equal(c.world.npcs.length, 4);
});

test("an exhausted legacy population can grow past 96 additional births and reload", () => {
  let c = nobleFamily();
  pair(...c.world.npcs);
  c.world.npcPopulationCap = c.world.npcs.length;
  delete c.world.npcHousesSeeded;
  c = reload(c);
  assert.equal(c.world.npcPopulationCap, undefined);
  assert.equal(c.world.npcHousesSeeded, true);
  const initial = c.world.npcs.length;
  // Reload also restores the imperial family and its existing marriages.
  for (const n of c.world.npcs.slice(2)) n.age=0;
  // Tick society in isolation to keep only the founding couple of age.
  for (let year = 0; year <= 400; year++) societyYear(c, 0.05);
  assert.equal(c.world.npcs.length, initial + 101);
  c = reload(c);
  assert.equal(c.world.npcs.length, initial + 101);
  assert.equal(new Set(c.world.npcs.map(n => n.nid)).size, c.world.npcs.length);
});

test("large-house matchmaking keeps pair order and excludes prior bonds and imperial overlaps", () => {
  const pool = Array.from({ length: 7 }, (_, nid) => ({
    nid, name: "Lin " + nid, age: 30, alive: true, clanKey: nid < 5 ? "house_a" : "house_b",
    imperialBlood: nid < 2 || nid === 5,
  }));
  pool[2].bonds = [{ nid: 0, kind: "rival" }, { nid: 3, kind: "master" }];
  pool[3].bonds = [{ nid: 2, kind: "disciple" }];
  const check = (roll, pairs) => pairs.forEach((pair, i) => {
    const rolls = [roll, (i + 0.5) / pairs.length];
    const result = E.preferredHousePair(pool, { random: () => rolls.shift() });
    assert.deepEqual(result.map(n => n.nid), pair);
  });
  check(0.50, [[0,3], [0,4], [1,2], [1,3], [1,4], [2,4], [3,4], [5,6]]);
  check(0.15, [[0,1], [0,5], [1,5]]);
});
