/* The same seed and house produce the same family whether a child of that
 * house is the player or a resident. Only the child's own fate is rerolled. */
import * as E from "./engine.js";
import * as D from "./data.js";
import * as W from "./world.js";
import { figureFor } from "./history-sim.js";

const styles = {
  noble: ["Great house", "Lesser house"],
  imperial_heir: ["Imperial court"], royal: ["Imperial court"],
  fallen: ["Ancient order", "Dispossessed house"], martial: ["Independent"],
  nomad: ["Independent"], corsair: ["Independent"],
};
export function birthHouses(world, background) {
  const kinds = styles[background];
  return Object.values(world?.atlas?.factions || {}).filter(f => kinds?.includes(f.kind));
}

function stream(world, key, stage) {
  const { seed, size, years } = world.atlas;
  return new E.RNG(E.hashStr([seed,size,years,key,stage].join("|")));
}

export function houseSurname(world, f) {
  if (f.key === "throne") return world.imperialSurname;
  return f.surname || f.founder.split(" ")[0];
}

function yieldOf(l) {
  return Math.round(l.prosperity * (100-l.unrest)/100) + 3*l.vein;
}

export function houseRevenue(c) {
  const clan = c.clan;
  if (!clan?.territory?.length) return 0;
  return Math.floor(clan.territory.reduce((sum, id) => {
    const l = c.world.locations[id];
    return l?.domain === clan.houseKey ? sum + yieldOf(l) : sum;
  }, 0) / 10);
}

// The ancestral seat of an extinguished order is a ruin, so descendants
// begin in exile at the nearest settlement outside the sects.
export function estate(world, f) {
  const lands = world.locations.filter(l => l.domain === f.key);
  const seat = world.locations[f.seat];
  const home = !f.fell ? seat : world.locations.filter(l => W.LOC_TYPES[l.type].settle && !l.sectKey)
    .sort((a,b) => W.hexDistance(a,seat) - W.hexDistance(b,seat))[0];
  const income = lands.reduce((sum,l) => sum + yieldOf(l),0);
  const score = Math.round(f.strength * 0.5 + home.prosperity * 0.35 - home.unrest * 0.25 +
    Math.min(25, income / 20) + (f.charter === "Founding ally" ? 8 : 0));
  const out = { home: home.id, seat: seat.id, lands: lands.map(l => l.id), income, score,
    condition: f.fell ? "In exile" : f.dispossessed ? "Dispossessed" : score < 40 ? "Declining" : score < 65 ? "Established" : "Flourishing" };
  // Phase 4: the estate remembers the recorded lives of its house.
  const founder = figureFor(world.atlas, f.key, { name: f.founder, founder: true });
  if (founder) out.founderFigure = founder.id;
  if (f.historicalFigures?.length) out.figures = f.historicalFigures.slice(0, 8);
  return out;
}

// Only founding adults and incoming spouses draw an independent genome.
// A historic office passes to a cultivating child of the preceding couple.
// A normal birth (including the player) always takes a single unfiltered draw.
function partner(rng, imperial, elite) {
  const geno = E.rollGenome(rng);
  if (elite) geno.rootKey = rng.choice(["heavenly","variant","thunderroot","iceroot","voidroot"]);
  if (imperial) {
    geno.imperialBlood = true;
    geno.bloodlineKey = "azure_dragon";
    geno.bloodlinePurity = 85;
    geno.physiqueKey = rng.choice(["titan","dragon","yang","phoenix"]);
  }
  return geno;
}

function inheritor(rng, pair, minRealm) {
  let best, cap = -1;
  for (let i = 0; i < 24; i++) {
    const geno = E.inheritGenome(pair[0].geno, pair[1].geno, rng);
    // Selecting a successor for aptitude must not multiply mythic birth odds.
    if (i > 0 && D.ROOT_TIER[geno.rootKey] === 6) continue;
    const reach = E.npcRealmCap({ geno });
    if (reach > cap) { best = geno; cap = reach; }
    if (cap >= minRealm) break;
  }
  return best;
}

function profile(rng, person, realm, age, elite = false) {
  E.rollNpcBirthTraits(person, rng);
  if (elite && person.geno.rootKey !== "none" && realm > E.npcRealmCap(person))
    E.grantNpcCeilingException(person,realm-E.npcRealmCap(person),"Ancestral tutelage");
  E.ensureNpcProfile(person,rng,{ realm: Math.min(realm,E.npcRealmCap(person)), age });
  if (elite && person.geno.imperialBlood) person.reforgedBodyCap = 6;
  if (elite) E.trainFoundingLeader(person, !!person.geno.imperialBlood);
  person.age = Math.min(person.age, person.maxAge-1);
  return person;
}

// Phase 3: a house founder carries the house's bloodline and physique, so the
// line's descendants inherit them through the ordinary genome rules.
function foundingBlood(geno, f) {
  if (!f || f.key === "throne") return geno;
  if (f.bloodline && D.BLOODLINES.some(b => b.key === f.bloodline)) {
    geno.bloodlineKey = f.bloodline;
    geno.bloodlinePurity = f.kind === "Great house" ? 70 : 45;
  }
  if (f.physique && D.PHYSIQUES.some(p => p[0] === f.physique)) geno.physiqueKey = f.physique;
  return geno;
}

function ancestor(id, name, sex, geno, year, parents, realm) {
  return { id, name, sex, geno, birthYear: year, realm, alive:false,
    fatherId: parents?.[0].id || null, motherId: parents?.[1].id || null };
}

// Keep the direct line and the spouses needed to follow it. Other historic
// branches do not need a complete NPC profile or a place in the living census.
function forebears(world, f, surname, age, royal) {
  const rng = stream(world,f.key,"ancestors");
  const court = f.key === "throne", elite = court || f.kind === "Great house";
  if (royal) age = stream(world,f.key,"household").randint(240,420);
  const first = f.founded - 30, last = world.atlas.years - age;
  // Give the named sovereigns of the chronicle their own place in the line.
  // Read backwards so two coronations never select the same ancestor.
  const reigns = court ? world.atlas.events.filter(e => e.crowned) : [];
  const count = Math.max(2, reigns.length + 1, Math.ceil((last-first)/(court ? 240 : elite ? 150 : 55)));
  const born = i => Math.floor(first + (last-first)*i/count);
  const crowns = new Map();
  let slot = count-1;
  for (let i = reigns.length-1; i >= 0; i--) {
    while (slot > i+1 && born(slot) > reigns[i].year-18) slot--;
    crowns.set(slot--, reigns[i]);
  }
  const ledger = [];
  let pair;
  for (let i=0; i<count; i++) {
    const year = born(i);
    const id = f.key+"-"+i;
    const father = ancestor(id+"a", i ? surname+" "+E.givenName(rng) :
      court ? surname+" "+f.founder : f.founder, "male",
      pair ? inheritor(rng,pair,elite ? 4 : 0) : foundingBlood(partner(rng,court,elite),f),year,pair,0);
    const coronation = crowns.get(i);
    if (coronation) {
      father.name = surname+" "+coronation.crowned;
      father.crowned = coronation.year;
    }
    const mother = ancestor(id+"b",rng.choice(D.SURNAMES)+" "+E.givenName(rng),"female",
      partner(rng,court,elite),year+2,null,0);
    for (const p of [father,mother]) p.realm = Math.min(E.npcRealmCap(p),elite ? 8 : 3);
    pair = [father,mother];
    ledger.push(...pair);
  }
  const rngChild = stream(world,f.key,royal ? "cadet" : "head");
  return { ledger, pair, genome:inheritor(rngChild,pair,elite ? 8 : 4) };
}

function family(world, f, surname, bg, rng) {
  const court = f?.key === "throne", royal = bg === "royal", great = f?.kind === "Great house";
  const prof = D.PARENT_PROFILE[bg] || ["a house elder","a house elder",3];
  const rank = court ? (royal ? 5 : 8) : great ? 8 : f?.fell ? 2 : f ? 4 : prof[2];
  const years = court ? rng.randint(240,420) : great ? rng.randint(200,360) : rng.randint(34,52);
  const ancestry = f && forebears(world,f,surname,years,royal);
  const home = f ? estate(world,f).home : null;
  const parents = ["male","female"].map((sex,i) => {
    const geno = !i && ancestry ? ancestry.genome : partner(rng,court,!!f && !f.fell);
    const n = { name:E.kinName(rng,surname), surname, sex, role:"family", alive:true, geno, home,
      kin:i ? "Mother" : "Father", affinity:rng.randint(60,83), occupation:prof[i],
      familyId:"birth-"+(i ? "mother" : "father") };
    if (!i && ancestry) n.ancestorIds = ancestry.pair.map(p=>p.id);
    if (i) n.maidenSurname = rng.choice(D.SURNAMES.filter(s=>s!==surname));
    if (f && !f.fell) {
      world._nid ??= 0;
      n.nid=world._nid++;
      n.lineageKey = f.key;
      if (f.surname) {
        n.clanKey = f.key; n.clanName = f.name;
        n.clanRank = i ? 3 : 4;
        n.clanContrib = D.CLAN_RANKS[n.clanRank].minContrib;
        n.nobilityRank = great ? (i ? 3 : 4) : 1;
      } else if (f.kind === "Independent") n.localFaction = f.key;
    }
    if (!f && rank > i && E.npcRealmCap(n)<rank-i) geno.rootKey = "dual";
    return profile(rng,n,Math.max(0,rank-i),years-i*rng.randint(1,5),great || (court && !royal));
  });
  if (parents[0].nid != null) {
    for (const [i,p] of parents.entries()) p.bonds=[{nid:parents[1-i].nid,kind:"spouse",since:0}];
  }
  return { parents, ancestry, surname, home, f };
}

function sibling(rng, family, i, realm, age) {
  const { parents, surname, home, f } = family;
  const inheritanceSeed = rng.s >>> 0;
  const geno = E.inheritGenome(parents[0].geno,parents[1].geno,rng);
  const sex = rng.choice(["male","female"]);
  const n = { name:E.kinName(rng,surname), surname, sex, geno, role:"family", alive:true,
    kin:sex === "male" ? "Brother" : "Sister", affinity:rng.randint(40,70),
    inheritanceSeed, familyId:"birth-sibling-"+i, home, _awakened:age >= D.AWAKENING_AGE,
    inheritedMethods:parents.map(p=>p.methodKey).filter(Boolean) };
  if (parents[0].nid != null) n.parentNids=parents.map(p=>p.nid);
  if (f?.surname) Object.assign(n,{ clanKey:f.key,clanName:f.name,clanRank:0,clanContrib:0 });
  if (f?.kind === "Independent") n.localFaction=f.key;
  return profile(rng,n,age < D.AWAKENING_AGE ? 0 : realm,age);
}

function residents(world,f,surname,bg,rng) {
  const line = family(world,f,surname,bg,rng);
  const great = f?.kind === "Great house";
  const count = f?.key==="throne" ? 1 : great ? 2+Math.floor(f.strength/25) : f?.surname ? 1+Math.floor(f.strength/50) :
    rng.random() < 0.45 ? 1 : 0;
  const oldest = Math.min(...line.parents.map(p => p.age)) - D.socialAgeMin("trychild");
  line.siblings = Array.from({length:count}, (_,i) => {
    const age = great ? 31-i*4 : f?.key==="throne" ? 24 : rng.randint(3,15);
    return sibling(rng, line, i, Math.max(0,3-i), Math.min(age,oldest));
  });
  return line;
}

// Phase 4: an ancestral record names the recorded life it matches (the founder,
// a crowned sovereign, or an ancestor whose name & era the chronicle preserves).
function ancestorFigure(world, f, p, i) {
  if (i === 0) {
    return figureFor(world.atlas, f.key, { founder: true }) ||
      (f.key === "throne" ? figureFor(world.atlas, "throne", { founder: true }) : null) || null;
  }
  if (p.crowned != null) {
    return figureFor(world.atlas, f.key, { crowned: p.crowned }) ||
      (f.key === "throne" ? figureFor(world.atlas, "throne", { crowned: p.crowned }) : null) || null;
  }
  const byName = figureFor(world.atlas, f.key, { name: p.name });
  if (byName && Math.abs(byName.born - p.birthYear) <= 120) return byName;
  return null;
}

function recordLineage(f, line, world = null) {
  const ledger = line.ancestry.ledger;
  const byId = new Map();
  f.lineage = ledger.map((entry, i) => {
    const { id, name, fatherId, motherId, geno, crowned } = entry;
    const parentBorn = Math.max(
      fatherId && byId.has(fatherId) ? byId.get(fatherId).birthYear : -Infinity,
      motherId && byId.has(motherId) ? byId.get(motherId).birthYear : -Infinity
    );
    const nextGen = ledger[i - (i % 2) + 2];
    const fig = world ? ancestorFigure(world, f, { name, crowned, birthYear: entry.birthYear }, i) : null;
    let linked = null;
    if (fig) {
      const bornOk = fig.born == null || (
        (parentBorn === -Infinity || fig.born >= parentBorn + 14) &&
        (!nextGen || fig.born <= Math.max(nextGen.birthYear, entry.birthYear) + 60)
      );
      if (bornOk) {
        linked = fig;
        if (fig.born != null) entry.birthYear = fig.born;
      }
    }
    if (parentBorn !== -Infinity && entry.birthYear < parentBorn + 14) {
      entry.birthYear = parentBorn + 18;
    }
    const row = { id, name, birthYear: entry.birthYear, fatherId, motherId, rootKey: geno.rootKey, crowned };
    if (linked) row.figureId = linked.id;
    byId.set(id, row);
    return row;
  });
}

export function npcHouse(world,f) {
  const imperial=f.key==="throne";
  const line = residents(world,f,houseSurname(world,f),imperial ? "imperial_heir" : "noble",stream(world,f.key,"household"));
  recordLineage(f,line,world);
  const members = [...line.parents,...line.siblings];
  for (const [i,n] of members.entries()) {
    if (imperial) {
      E.applyImperialBirthKin({world,backgroundKey:"imperial_heir"},n);
      if (i===2) { n.nobilityRank=6; n.title="Imperial Heir"; }
    }
    delete n.familyId; delete n.kin; n.role = imperial ? "court" : f.surname ? "clan" : "world"; n.affinity = 0;
    if (f.kind==="Independent") n.title=i===0 ? "Head of "+f.name : f.name+" · Kin";
  }
  return members;
}

export function prepare(c, opts, fate, named) {
  const bg=c.backgroundKey, world=c.world;
  const houses=birthHouses(world,bg);
  const f = houses.find(h=>h.key===opts.houseKey) ||
    (houses.length && bg!=="martial" ? fate.choice(houses) : null);
  const imperial = f?.key==="throne";
  const taken = new Set(Object.values(world.atlas.factions).map(h => h.surname));
  const parts = c.name.trim().split(/\s+/);
  world.imperialSurname = imperial && named ? parts[0]
    : stream(world,"throne","surname").choice(D.SURNAMES.filter(s => !taken.has(s)));
  const surname = f ? houseSurname(world,f) : parts[0];
  if (f && !(imperial && named))
    c.name = surname+" "+(parts.length>1 ? parts.slice(1).join(" ") : parts[0]);
  const rng = f ? stream(world,f.key,bg==="royal" ? "branch" : "household") : fate;
  const line=E.withNameGuard(c,()=>residents(world,f,surname,bg,rng));
  if (f) {
    const status=estate(world,f);
    c.location=c.birthLocId=status.home;
    c.birthplace=world.locations[status.home].name;
    W.syncLocation(c);
    c.origin={ ...status,key:f.key, name:imperial ? "Imperial House of "+surname : f.name,
      kind:f.kind, founder:line.ancestry.ledger[0].name, founded:f.founded, patron:f.patron, fell:f.fell,
      charter:f.charter, generation:line.ancestry.ledger.length/2+1, ...houseLegacy(f) };
  }
  const [father,mother]=line.parents;
  if (father.nid != null && bg!=="corsair") c.parentNids=[father.nid,mother.nid];
  for (const p of [...line.parents,...line.siblings]) {
    p.home=c.location;
    if (imperial) E.applyImperialBirthKin(c,p);
  }
  if (!["beggar","temple"].includes(bg)) {
    const known=bg==="slave" ? [mother] : bg==="corsair" ? [rng.choice(line.parents)] : line.parents;
    if (known.length===1) {
      delete known[0].bonds;
      for (const s of line.siblings) delete s.parentNids;
    }
    c.relationships.push(...known,...line.siblings);
  }
  if (f) {
    // Save the ancestry needed to identify an NPC's grandparents even
    // when the chosen life belongs to another family.
    recordLineage(f,line,world);
  }
  const draw=fate.randint(0,0xffffffff);
  const genome=E.inheritGenome(father.geno,mother.geno,new E.RNG(draw));
  c.birthGenome=genome;
  c.geneticPotential=genome.potential;
  c.inheritanceSeed=draw;
  return line;
}

// Phase 3 house legacy carried into a life born of that house.
function houseLegacy(f) {
  const out = {};
  if (f.bloodline) out.bloodline = f.bloodline;
  if (f.physique) out.physique = f.physique;
  if (f.heirlooms?.length) out.heirlooms = f.heirlooms.slice();
  else if (f.fell && f.heirloom) out.heirlooms = [f.heirloom];
  if (f.dispossessed) Object.assign(out, { dispossessed: f.dispossessedYear, formerSeat: f.formerSeat, usurper: f.usurper, claim: f.claim });
  return out;
}

// Seed the living estate once. Save loading and succession keep the treasury,
// diplomacy and territories that the family subsequently earned or lost.
export function settle(c, line) {
  const { f, ancestry, parents } = line;
  if (!f) return;
  const clan=c.clan, a=c.world.atlas, o=c.origin;
  const court=f.key==="throne", heir=c.backgroundKey==="imperial_heir";
  const great=f.kind==="Great house", independent=f.kind==="Independent";
  const patron=a.factions[f.patron];
  const credit=Math.max(0,o.score + parents[0].realm + parents[1].realm);
  clan.houseKey=f.key;
  clan.name=court || f.surname ? o.name : line.surname+" Clan";
  clan.seatLoc=o.home;
  if (f.fell || f.dispossessed) {
    clan.wealth=(f.dispossessed ? 20 : 5)+Math.floor(credit/3);
    clan.standing=5+Math.floor(credit/4);
  } else {
    const base=heir ? 360 : court ? 90 : great ? 65 : independent ? 22 : 30;
    clan.standing=base+Math.round(credit*0.6);
    clan.wealth=(heir ? 2500 : court ? 250 : great ? 180 : 60) + credit*2 + o.income;
    clan.hallTier=heir ? 4 : court ? 2 : great ? (credit>=80 ? 3 : 2) : credit>=65 ? 2 : 1;
  }
  clan.territory=o.lands.slice();
  // A lost heirloom is a claim, not a possession; a living house keeps its own in the hall.
  if (o.heirlooms?.length) clan.heirlooms=o.heirlooms.slice();
  if (f.dispossessed) clan.claim={ seat:f.formerSeat, usurper:f.usurper, since:f.dispossessedYear, text:f.claim };
  for (const house of D.RIVAL_CLANS) {
    const h=clan.rivalClans[house.key];
    const other=a.factions[house.key];
    if (house.key===f.key) { delete clan.rivalClans[house.key]; continue; }
    const conflict=a.events.some(e => (e.key===f.key && e.other===house.key || e.key===house.key && e.other===f.key) && e.year>a.unification);
    // A recorded house feud outranks every default, the patron's alliance included.
    if (f.feuds?.some(x=>x.house===house.key)) Object.assign(h,{status:"feud",rel:-40});
    else if (house.key===patron?.key) Object.assign(h,{status:"allied",rel:55});
    else if (conflict) Object.assign(h,{status:"feud",rel:-40});
    else if (f.marriageTies?.some(x=>x.house===house.key)) Object.assign(h,{status:"allied",rel:45});
    else if (other.charter==="Founding ally" && (court || f.charter==="Founding ally"))
      Object.assign(h,{status:"allied",rel:40});
    else if (!court) h.rel+=Math.round((other.strength-50)/6);
  }
  const { ledger, pair }=ancestry;
  const figureOf = p => f.lineage?.find(r => r.id === p.id)?.figureId || null;
  clan.ancestralTablets=[ledger[0],...ledger.slice(-4).filter(p=>p.sex==="male" && p!==ledger[0])]
    .map((p,i)=>{
      const tablet={name:p.name,title:i ? "House Ancestor" : court ? "God Emperor" : "House Founder",realm:p.realm,generation:i};
      const figureId=figureOf(p);
      if (figureId) tablet.figureId=figureId;
      return tablet;
    });
  const tree=E.ensureFamilyTree(c);
  tree.nodes=ledger.map((p,i)=>({
    id:p.id,name:p.name,sex:p.sex,kin:i===0 ? "Founder" : "Ancestor",role:"family",
    surname:p.name.split(" ")[0],generation:Math.floor(i/2)-ledger.length/2-1,
    birthYear:p.birthYear,realm:p.realm,alive:false,fatherId:p.fatherId,motherId:p.motherId,
    spouseIds:[ledger[i^1].id],childIds:i+2<ledger.length ? [ledger[i-i%2+2].id] : [],
    title:i===0 ? clan.ancestralTablets[0].title : p.crowned ? "Sovereign · Crowned "+p.crowned : null,imperialBlood:court,
    ...(figureOf(p) ? { figureId:figureOf(p) } : {}),
  }));
  // A collateral branch shares the player's paternal grandparents. Its
  // children inherit from their own parents, never from the player's genome.
  const rng=stream(c.world,f.key,"collateral");
  const collateral=[];
  for (const [i,k] of clan.kinsmen.entries()) {
    const male=i===0 || (i>1 && rng.random()<0.5);
    const ancestors=i===0 ? pair : i===1 ? null : collateral;
    const geno=ancestors ? inheritor(rng,ancestors,k.realm) : partner(rng,court,true);
    const age=i<2 ? 50-i : 24-i;
    Object.assign(k,{geno,sex:male ? "male" : "female",familyId:"branch-"+i,home:o.home,
      bloodKin:i===0 ? "Uncle" : i===1 ? "Aunt by marriage" : "Cousin",
      ancestorIds:ancestors?.map(p=>p.familyId || p.id),clanName:clan.name});
    if (i<2) collateral.push(k);
    profile(rng,k,k.realm,age,true);
    k.talent=E.genomeQuality(k.geno);
  }
  E.syncFamilyTree(c);
}

// A prodigy at the family ceremony comes from the extant collateral line.
// Older saves and local clans without that line still recruit ordinary pupils.
export function awakenCousin(c, pupil, rng) {
  const pair = ["branch-0", "branch-1"].map(id => c.clan.kinsmen.find(k => k.familyId === id));
  if (!pair.every(n => n?.alive && n.geno)) return;
  const geno = inheritor(rng, pair, 1);
  Object.assign(pupil, {
    geno, sex:rng.choice(["male","female"]), familyId:"branch-"+pupil.id,
    ancestorIds:pair.map(n => n.familyId), bloodKin:"Cousin", home:c.clan.seatLoc,
    clanName:c.clan.name, talent:E.genomeQuality(geno),
  });
  profile(rng,pupil,1,12);
}
