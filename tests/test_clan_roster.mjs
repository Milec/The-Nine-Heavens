import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";

const born = (backgroundKey = "imperial_heir", rootKey = "heavenly_jade", seed = 789) =>
  L.bornCharacter(new E.RNG(seed), "Silver Ansh", "male", {
    rootKey, backgroundKey, worldConfig: {size:"small", years:1000, seed},
  });
const reload = c => E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(160));
const roots = c => c.clan.kinsmen.map(k => k.geno.rootKey);

function checkRoster(c) {
  const population = c.world.npcs;
  const peers = E.imperialPeers(c);
  const tree = E.syncFamilyTree(c);
  for (const k of c.clan.kinsmen.filter(k => k.alive)) {
    for (const list of [population, c.relationships, ...(E.hasDragonConcord(k) ? [peers] : [])]) {
      const matches = list.filter(n => n.nid === k.nid);
      assert.equal(matches.length, 1, k.name);
      assert.equal(matches[0], k);
    }
    assert.equal(tree.nodes.filter(n => n.id === k.familyId).length, 1);
    assert.ok(!E.householdMembers(c).includes(k));
    assert.ok(Number.isFinite(k.affinity));
    assert.ok(D.DESTINY_BY_KEY[k.geno.destinyKey]);
    assert.ok(D.CONSTELLATION_BY_KEY[k.natalConstellation]);
  }
}

test("changing the player root leaves ordinary and dynastic clan rolls alone", () => {
  for (const bg of ["imperial_heir","noble","martial","peasant"]) {
    for (const seed of [789,234,817,42,99]) {
      const a = born(bg,"heavenly_jade",seed);
      const b = born(bg,"triple",seed);
      assert.deepEqual(roots(a),roots(b));
      assert.ok(!roots(a).includes("heavenly_jade"));
    }
  }
});

test("a relative can train, hold an office and reload as one person", () => {
  const c = born();
  checkRoster(c);
  const [uncle, aunt, cousin] = c.clan.kinsmen;
  assert.deepEqual(cousin.parentNids, [uncle.nid,aunt.nid]);
  assert.equal(E.npcByNid(c,cousin.parentNids[0]),uncle);
  const age = uncle.age;
  L.ageUp(c,new E.RNG(100));
  assert.equal(uncle.age,age+1);
  Object.assign(c,{age:30,realm:6,awakened:true,location:E.getImperialCapital(c).id});
  Object.assign(c.nobility,{courtFavor:200,mandate:100});
  assert.ok(E.claimDragonThrone(c).ok);
  assert.ok(E.appointCourtOffice(c,"censor",uncle).ok);
  uncle.affinity = 81;
  const loaded = reload(c);
  checkRoster(loaded);
  const holder = E.imperialPersonByKey(loaded,loaded.world.empire.offices.censor);
  assert.equal(holder,loaded.clan.kinsmen[0]);
  assert.equal(holder.affinity,81);
  assert.equal(holder.clanRole,"elder");
  assert.equal(holder.bloodKin,"Uncle");
});

test("old copied Jade roots are repaired once without erasing individual progress or genuine traits", () => {
  const c = born();
  c.world.npcs = c.world.npcs.filter(n=>!n.clanRole);
  c.relationships = c.relationships.filter(n=>!n.clanRole);
  c.familyTree.nodes = c.familyTree.nodes.filter(n=>!n.id.startsWith("branch-"));
  const rng = new E.RNG(609);
  // Match the pre-lineage roster, including stale cached elemental affinities.
  c.clan.kinsmen = c.clan.kinsmen.map(({id,name,realm,role,talent,loyalty,clanRank},i) => ({
    id,name,realm,role,talent,loyalty,clanRank,age:30+i,qiExp:30+i,alive:true,
    geno:{...E.rollGenome(rng),rootKey:"heavenly_jade"},
    rootElements:D.HEAVENLY_JADE_ELEMENTS.slice(),
  }));
  const genuine = c.clan.kinsmen.at(-1);
  genuine.geno.potential=93;
  genuine.affinity=0;
  const progress = x => x.clan.kinsmen.map(k=>[k.name,k.age,k.realm,k.qiExp,k.geno.physiqueKey]);
  const first=reload(c), again=reload(first);
  checkRoster(first);
  checkRoster(again);
  assert.deepEqual(progress(c),progress(again));
  assert.deepEqual(roots(first),roots(reload(c)));
  assert.deepEqual(roots(first),roots(again));
  assert.deepEqual(roots(first).filter(k=>k==="heavenly_jade"),["heavenly_jade"]);
  assert.equal(again.clan.kinsmen.at(-1).affinity,0);
  assert.equal(again.clan.kinsmen.at(-1).geno.rootKey,"heavenly_jade");
  assert.ok(again.clan.kinsmen.slice(0,-1).every(k=>k.rootElements.length<D.HEAVENLY_JADE_ELEMENTS.length));
});

test("a prince in the census is reunited by parent IDs, never by surname", () => {
  const c=born();
  const sibling = c.relationships.find(n=>["Brother","Sister"].includes(n.kin));
  c.world.npcs = c.world.npcs.filter(n=>n!==sibling);
  delete sibling.nid;
  delete sibling.parentNids;
  const pop=c.world.npcs;
  const prince = {name:"Silver Zhu", sex:"male", alive:true, age:8, realm:0, role:"heir",
    nid:c.world._nid++, imperialBlood:true, parentNids:c.parentNids.slice(), geno:E.rollGenome(new E.RNG(10))};
  pop.push(prince,{...prince,name:"Silver He",nid:c.world._nid++,parentNids:[]});
  const next=reload(reload(c));
  const restored = next.relationships.find(n=>n.familyId===sibling.familyId);
  assert.equal(E.npcByNid(next,restored.nid),restored);
  assert.deepEqual(restored.parentNids,next.parentNids);
  const brother=E.npcByNid(next,prince.nid);
  assert.equal(E.familyRelation(brother),"Brother");
  assert.ok(E.householdMembers(next).includes(brother));
  assert.ok(E.imperialPeers(next).includes(brother));
  assert.equal(next.relationships.filter(n=>n.nid===brother.nid).length,1);
  assert.ok(!next.relationships.some(n=>n.name==="Silver He"));
  const node=next.familyTree.nodes.find(n=>n.id===brother.familyId);
  assert.equal(node.fatherId,"birth-father");
  assert.equal(node.motherId,"birth-mother");
});
