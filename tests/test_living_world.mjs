import assert from "node:assert/strict";
import test from "node:test";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as C from "../web/combat.js";
import { EVENTS } from "../web/events.js";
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
