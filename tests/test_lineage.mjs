import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import { houseRevenue } from "../web/lineage.js";

const born = (houseKey, backgroundKey = "noble", extra = {}) =>
  L.bornCharacter(new E.RNG(210), "Lin Yun", "male", {
    backgroundKey, houseKey, worldConfig: { size:"small", years:1000, seed:789 }, ...extra,
  });
const parentOf = (c, kin) => c.relationships.find(n => n.kin === kin);
const parents = c => ["Father","Mother"].map(kin => parentOf(c,kin));
const reload = c => E.migrateSave(JSON.parse(JSON.stringify(c)), new E.RNG(160));

test("a birth is reproducible from two parental genomes, including outside titled houses", () => {
  for (const bg of ["noble","peasant","imperial_heir","royal","nomad","fallen","martial"]) {
    const c = born(undefined,bg);
    const [father,mother] = parents(c);
    const genes = E.inheritGenome(father.geno,mother.geno,new E.RNG(c.inheritanceSeed));
    assert.deepEqual(c.birthGenome,genes,bg);
    assert.equal(c.root.key,genes.rootKey);
    assert.equal(c.appearanceKey,genes.appearanceKey);
    assert.equal(c.physiqueKey,genes.physiqueKey);
    assert.equal(c.geneticPotential,genes.potential);
  }
});

test("rerolling the child and overriding a trait leave the seeded parents intact", () => {
  const first = born("house_bai");
  const other = born("house_bai","noble",{fateSeed:477});
  const custom = born("house_bai","noble",{rootKey:"heavenly",physiqueKey:"dragon"});
  assert.equal(first.name,"Bai Yun");
  assert.notDeepEqual(other.birthGenome,first.birthGenome);
  assert.deepEqual(custom.birthGenome,first.birthGenome);
  assert.equal(custom.root.key,"heavenly");
  assert.equal(custom.physiqueKey,"dragon");
  for (const c of [other,custom]) {
    assert.deepEqual(parents(c).map(n=>n.geno), parents(first).map(n=>n.geno));
    assert.deepEqual(c.origin,first.origin);
  }
});

test("the selected house shares a census with the family and survives serialization", () => {
  const start = born("house_bai");
  for (const c of [start,reload(start)]) {
    const pop = c.world.npcs;
    assert.equal(new Set(pop.map(n=>n.nid)).size,pop.length);
    assert.deepEqual(c.parentNids,parents(c).map(n=>n.nid));
    for (const n of parents(c)) {
      assert.equal(pop.find(p=>p.nid===n.nid),n);
      assert.equal(pop.filter(p=>p.name===n.name).length,1);
    }
    assert.equal(E.clanPatriarch(c).person,parents(c)[0]);
    assert.equal(c.clan.houseKey,"house_bai");
    assert.equal(c.clan.rivalClans.house_bai,undefined);
    assert.equal(E.clanDiplomacy(c,"house_bai","gift").ok,false);
    assert.equal(c.birthLocId,c.world.atlas.factions.house_bai.seat);
    assert.equal(c.clan.seatLoc,c.birthLocId);
    assert.equal(c.nobility.fiefLocId,c.birthLocId);
  }
});

test("other houses have real married parents and inherited siblings before play", () => {
  const player = born("house_bai");
  const observer = born("estate0");
  const world = observer.world;
  const pop = world.npcs;
  const family = pop.filter(n=>n.clanKey==="house_bai");
  assert.deepEqual(family.map(n=>[n.name,n.geno]),player.relationships.filter(n=>n.clanKey==="house_bai").map(n=>[n.name,n.geno]));
  for (const f of Object.values(world.atlas.factions).filter(f => f.surname || f.key==="throne")) {
    const head = pop.find(n => n.lineageKey === f.key && n.sex === "male");
    const spouse = pop.find(n => n.lineageKey === f.key && n.sex === "female");
    assert.ok(head.bonds.some(b=>b.kind==="spouse" && b.nid===spouse.nid));
    assert.ok(head.ancestorIds.every(id=>f.lineage.some(a=>a.id===id)));
    const children = pop.filter(n=>n.parentNids?.includes(head.nid));
    assert.ok(children.length);
    for (const child of children) {
      assert.ok(Math.min(head.age,spouse.age) >= child.age+18);
      assert.deepEqual(child.parentNids,[head.nid,spouse.nid]);
      const genes = E.inheritGenome(head.geno,spouse.geno,new E.RNG(child.inheritanceSeed));
      // Destiny can awaken independently after inheritance.
      for (const k of ["constitution","comprehension","soul","potential","rootKey","appearanceKey","physiqueKey"])
        assert.equal(child.geno[k],genes[k],child.name+" "+k);
    }
  }
});

test("the direct line reaches the recorded founder and the cousins share grandparents", () => {
  const c = born("estate0","noble",{worldConfig:{seed:789,size:"small",years:10000}});
  const nodes = new Map(c.familyTree.nodes.map(n=>[n.id,n]));
  let node = nodes.get(c.familyId), count = 0;
  while (node.fatherId) {
    const father = nodes.get(node.fatherId), mother = nodes.get(node.motherId);
    assert.ok(father.childIds.includes(node.id) && mother.childIds.includes(node.id));
    if (node.birthYear != null) assert.ok(father.birthYear<node.birthYear && mother.birthYear<node.birthYear);
    node = father;
    assert.ok(++count <= nodes.size);
  }
  assert.equal(count,c.origin.generation);
  assert.equal(node.name,c.origin.founder);
  assert.equal(node.name,c.world.atlas.factions.estate0.founder);
  const cousin = nodes.get("branch-2");
  assert.equal(cousin.motherId,"branch-1");
  assert.equal(nodes.get(cousin.fatherId).fatherId,nodes.get("birth-father").fatherId);
  assert.equal(c.clan.rivalClans[c.origin.patron].status,"allied");
});

test("a ruined order starts in exile and an independent house draws income from held lands", () => {
  const exiled = born("ancient0","fallen");
  assert.equal(exiled.origin.condition,"In exile");
  assert.notEqual(exiled.location,exiled.origin.seat);
  assert.equal(houseRevenue(exiled),0);
  const c = born("free0","nomad");
  assert.equal(c.world.locations[c.location].seatOf,"free0");
  assert.ok(c.clan.wealth>exiled.clan.wealth);
  const income = houseRevenue(c);
  assert.ok(income>0);
  const before = c.clan.wealth, stones = c.spiritStones;
  E.tickClan(c,new E.RNG(2));
  assert.equal(c.clan.wealth-before,c.spiritStones-stones+income);
  for (const id of c.clan.territory) c.world.locations[id].unrest=100;
  assert.ok(houseRevenue(c)<income);
  for (const id of c.clan.territory) c.world.locations[id].domain="throne";
  assert.equal(houseRevenue(c),0);
});

test("each historical coronation identifies a member of the imperial line", () => {
  const c = born("throne","imperial_heir",{worldConfig:{seed:789,size:"small",years:5000}});
  const {factions, events} = c.world.atlas;
  const crowns = events.filter(e=>e.crowned);
  assert.ok(crowns.length>1);
  for (const e of crowns) {
    const ruler = factions.throne.lineage.find(p=>p.crowned===e.year);
    assert.equal(ruler.name,c.world.imperialSurname+" "+e.crowned);
    assert.ok(ruler.birthYear+18<=e.year);
    const historical = c.familyTree.nodes.find(n=>n.id===ruler.id);
    assert.equal(historical.name,ruler.name);
    assert.ok(historical.fatherId && historical.motherId);
  }
});

test("an heir keeps the same parental links, inherited genome and lands after succession", () => {
  const c = born("house_bai");
  const rng = new E.RNG(973);
  c.age=30;
  const spouse = E.ensureNpcProfile({name:"Wei Yue",role:"companion",sex:"female",alive:true,affinity:85},rng,{age:30});
  c.relationships.push(spouse);
  L.marry(c,spouse,rng);
  for (let i=0;i<10 && !L.childrenOf(c).length;i++) L.tryForChild(c,spouse,rng);
  const child = L.childrenOf(c)[0];
  assert.deepEqual(child.geno,E.inheritGenome(E.playerGenome(c),spouse.geno,new E.RNG(child.inheritanceSeed)));
  c.age+=20;
  c.alive=false;
  const heir=reload(L.succeedAsHeir(c,child,rng));
  const node=heir.familyTree.nodes.find(n=>n.isPlayer);
  assert.equal(node.fatherId,c.familyId);
  assert.equal(node.motherId,spouse.familyId);
  assert.deepEqual(heir.birthGenome,child.geno);
  assert.equal(heir.origin.generation,c.origin.generation+1);
  assert.equal(heir.origin.founder,c.origin.founder);
  assert.deepEqual(heir.clan.territory,c.clan.territory);
  assert.equal(heir.clan.houseKey,"house_bai");
  assert.equal(heir.clan.rivalClans.house_bai,undefined);
});
