/* The continental atlas uses axial hexes. Each tile is a real location, so
 * travel, settlement actions, residents, roads and sect campaigns share IDs. */
import * as D from "./data.js";

export const SIZES = { small: 7, standard: 9, vast: 12 };
export const AGES = [1000, 5000, 10000];
const DIRECTIONS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const distance = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
export const hexDistance = (a, b) => distance(a.q - b.q, a.r - b.r);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const personalName = rng => rng.choice(D.GIVEN_FIRST) + rng.choice(D.GIVEN_SECOND);
const regalia = D.ARTIFACTS.filter(a => a[3] === "Earth" && a[2] !== "weapon");
const traditions = ["Open Gates", "Inner Lineage", "Council of Elders"];
const placeWords = ["Reed", "Ash", "Silk", "Lotus", "Cypress", "Orchid", "Snow", "Ivory", "Bronze", "Onyx", "Rain", "Plum", "Hawk", "Pine", "Amber", "Rose", "Copper", "Moss", "Apricot", "White", "Indigo", "Flame", "Grey", "Peach", "Red", "Gilt", "Black", "Winter", "Summer", "Autumn", "Spring", "River"];
const shortName = s => s.split(" (")[0];

export function continent(rng, config, makePlace, seatBiomes, seatTypes, mandatory) {
  const size = Object.hasOwn(SIZES, config.size) ? config.size : "standard";
  const radius = SIZES[size], years = AGES.includes(config.years) ? config.years : 5000;
  const seed = rng.s >>> 0;
  const cells = [], xy = new Map(), rotation = rng.uniform(0, 2 * Math.PI);
  // Carve bays along the last ring only. Every coastal tile has an inland neighbour.
  for (let ring = 0; ring <= radius; ring++) {
    for (let q = -ring; q <= ring; q++) for (let r = -ring; r <= ring; r++) {
      if (distance(q, r) !== ring) continue;
      const u = q + r / 2, v = r * Math.sqrt(3) / 2;
      const angle = Math.atan2(v, u) + rotation;
      if (ring === radius && rng.random() < 0.38 + 0.3 * Math.cos(5 * angle)) continue;
      const d = ring / radius;
      const band = d <= 0.30 ? 0 : d <= 0.52 ? 1 : d <= 0.68 ? 2 : d <= 0.82 ? 3 : 4;
      const ridge = Math.sin(u * 0.74 + rotation) + Math.cos(v * 0.81 - rotation) + rng.uniform(-0.4, 0.4);
      const terrain = ridge > 1 ? "peaks" : ridge < -1 ? "wetlands" :
        band === 3 ? "badlands" : ridge > 0 ? "forest" : "plains";
      const vein = clamp(Math.round(2 + Math.abs(ridge) + rng.uniform(-1, 1)), 1, 5);
      xy.set(q + "," + r, cells.length);
      cells.push({ q, r, x: 50 + u * 46 / radius, y: 50 + v * 46 / radius, ring, band, terrain, vein });
    }
  }
  for (const cell of cells) {
    cell.neighbors = DIRECTIONS.map(([a,b]) => xy.get((cell.q+a) + "," + (cell.r+b))).filter(id => id != null);
  }
  // Rivers run from high country to the coast along the lowest outward path.
  const sources = cells.filter(c => c.terrain === "peaks" && c.ring && c.ring <= radius / 2);
  for (const source of rng.sample(sources, Math.min(3,sources.length))) {
    let node = source;
    while (node && !node.river) {
      node.river = true;
      node = node.neighbors.map(i => cells[i]).filter(n => n.ring > node.ring)
        .sort((a,b) => Number(a.terrain === "peaks") - Number(b.terrain === "peaks"))[0];
    }
  }
  cells[0].type = "city";
  const unused = D.REGIONS.map((_, band) => cells.filter(c => c.band === band && !c.type));
  function reserve(band, type, sectKey = null) {
    const pool = unused[band];
    const spiritual = sectKey || type === "sanctum";
    const scores = pool.map(t => (spiritual ? t.vein : t.river ? 3 : t.terrain === "plains" ? 2 : 1) + rng.uniform(0, 2));
    const site = pool.splice(scores.indexOf(Math.max(...scores)), 1)[0];
    Object.assign(site, { type, sectKey });
    return site;
  }
  for (const [key] of D.SECTS) reserve(seatBiomes[key], seatTypes[key] || "sect", key);
  mandatory.forEach((types, b) => types.forEach(t => reserve(b, t)));
  const locations = cells.map((tile, id) => {
    const { q,r,x,y,ring,terrain,river,band,neighbors,sectKey } = tile;
    const type = tile.type || (rng.random() < 0.08 ? rng.choice(["village","town","sanctum","ruin"]) : "wild");
    const loc = makePlace({ type, sectKey }, { q,r,x,y,terrain,ring }, band);
    loc.links = neighbors.slice();
    if (river) { loc.river = true; loc.prosperity += 8; }
    if (!tile.type && type === "wild") {
      loc.backcountry = true;
      loc.trait = tile.vein === 5 ? "spirit_vein" : rng.choice(["beast_nest", "forbidden_mist", "ancient_battlefield"]);
    }
    loc.vein = sectKey || type === "sanctum" ? Math.max(3, tile.vein) : tile.vein;
    return loc;
  });
  const atlas = { seed, size, radius, years, factions: {}, events: [] };
  const world = { locations, start: 0, atlas };
  const reserved = new Set();
  function add(key, kind, name, seat, strength, surname = null) {
    const founder = (surname || rng.choice(D.SURNAMES)) + " " + personalName(rng);
    const f = { key, kind, name, founder, seat: seat.id, strength, founded: rng.randint(1, Math.floor(years * 0.24)) };
    if (surname) f.surname = surname;
    atlas.factions[key] = f;
    seat.seatOf = key;
    reserved.add(seat.id);
    return f;
  }
  const crown = add("throne", "Imperial court", "Dragon Throne", locations[0], 100);
  crown.founder = personalName(rng); // surname comes from the dynasty chosen at birth
  for (const [key,name,,,tier] of D.SECTS) {
    const seat = locations.find(l => l.sectKey === key);
    const f = add(key, "Great sect", shortName(name), seat, 35 + tier * 7 + seat.vein * 3);
    f.tradition = rng.choice(traditions);
  }
  function estate(biome, fringe = false) {
    const available = locations.filter(l => !reserved.has(l.id) && !l.sectKey && l.type !== "ruin" &&
      (!biome || l.biome === biome) && (fringe ? l.ring >= radius-1 : l.ring < radius));
    const candidates = available.filter(l => ["town","city","village","academy","sanctum"].includes(l.type));
    const site = rng.choice(candidates.length ? candidates : available);
    if (site.backcountry || ["wild","frontier"].includes(site.type)) {
      site.type = fringe ? "frontier" : "village";
      site.trait = fringe ? "forbidden_mist" : "trade_crossroads";
      delete site.backcountry;
    }
    return site;
  }
  for (const h of D.RIVAL_CLANS) {
    const seat = estate(h.biome);
    add(h.key, "Great house", h.name, seat, 40 + Math.round(h.power/10), h.name.split(" ")[1]);
  }
  const surnames = rng.sample(D.SURNAMES.filter(n => !D.RIVAL_CLANS.some(h => h.name.split(" ")[1] === n)), radius);
  const words = rng.sample(placeWords, radius + 8);
  for (let i = 0; i < radius; i++) {
    const house = add("estate"+i, "Lesser house", "House "+surnames[i], estate(), rng.randint(18,41), surnames[i]);
    const school = add("school"+i, "Lesser sect", words[i]+" "+rng.choice(["Crane Hall","Bell Sect","Mist Society","Flower Abbey"]), estate(), rng.randint(20,45));
    for (const f of [house,school]) {
      const seat = locations[f.seat];
      const kind = f === house ? "Great house" : "Great sect";
      const patrons = Object.values(atlas.factions).filter(g => g.kind === kind);
      f.patron = patrons.sort((a,b) => hexDistance(seat,locations[a.seat]) - hexDistance(seat,locations[b.seat]))[0].key;
    }
  }
  for (let i = 0; i < 4; i++) add("free"+i, "Independent", words[radius+i]+" "+["Coast League","Mountain Court","Tide Brotherhood","Exiles"][i], estate(null,true), rng.randint(35,60));
  const orders = [];
  for (let i = 0; i < 4; i++) {
    const seat = rng.choice(locations.filter(l => l.backcountry && !l.seatOf));
    orders.push(add("ancient"+i, "Ancient order", words[radius+4+i]+" "+rng.choice(["Lantern Palace","Cloud Temple","Mirror Court"]), seat, rng.randint(22,49)));
  }
  simulateFounding(world, rng, orders);
  settleDryGround(world);
  return world;
}

// Finalize lowland terrain after all seats and ruins are known. Keeping the
// seeded site IDs and random stream intact also lets us repair saves in place.
export function settleDryGround(world) {
  if (!world.atlas) return;
  const land = world.locations;
  const sites = land.filter(l => l.type !== "wild" || l.seatOf || l.sectKey);
  for (const site of sites) {
    if (site.terrain === "wetlands") site.terrain = "plains";
  }

  // Flood from the capital in layers of marsh crossings. Exhaust dry ground
  // in each layer first, then raise only the paths needed by isolated sites.
  const capital = world.atlas.factions.throne.seat;
  const parent = new Map([[capital, null]]);
  let layer = [capital];
  while (layer.length) {
    const next = [];
    for (const id of layer) {
      for (const neighbor of land[id].links) {
        if (parent.has(neighbor) || hexDistance(land[id], land[neighbor]) !== 1) continue;
        parent.set(neighbor, id);
        if (land[neighbor].terrain === "wetlands") next.push(neighbor);
        else layer.push(neighbor);
      }
    }
    layer = next;
  }
  const connected = new Set([capital]);
  for (const site of sites) {
    for (let id = site.id; id != null && !connected.has(id); id = parent.get(id)) {
      if (land[id].terrain === "wetlands") land[id].terrain = "plains";
      connected.add(id);
    }
  }
}

function simulateFounding(world, rng, orders) {
  const { locations: land, atlas: a } = world;
  const factions = Object.values(a.factions);
  const { years, events } = a;
  const record = (year, key, site, text, other = null, details) =>
    events.push({ year, key, site, text, other, ...details });
  const unity = a.unification = rng.randint(Math.floor(years * 0.36), Math.floor(years * 0.52));
  for (const f of factions) {
    const seat = land[f.seat];
    if (f.key === "throne") {
      record(f.founded, f.key, seat.id, "The future God Emperor established a court at " + seat.name + ".");
      record(unity, f.key, seat.id, "The God Emperor united the interior. The coastal leagues kept their independence.");
    } else {
      record(f.founded, f.key, seat.id, f.founder+" founded "+f.name+" at "+seat.name+".");
      if (f.patron) {
        const patron = a.factions[f.patron];
        record(unity + rng.randint(1,50), f.key, seat.id, f.name+" swore service to "+patron.name+".", f.patron);
      }
    }
    seat.domain = f.key;
  }
  // Competition for the same ground shapes each institution's opening fortunes.
  // Every home survives except the old orders defeated in the unification wars.
  const relics = rng.sample(regalia, orders.length);
  for (let year = unity + rng.randint(250,600); year < years-150; year += rng.randint(200,550)) {
    const heir = personalName(rng);
    const fate = rng.choice(["ascended beyond the clouds", "abdicated to enter seclusion", "fell during a tribulation"]);
    record(year,"throne",0,"The sovereign " + fate + ". The court crowned " + heir + " in the ancestral hall.", null, { crowned: heir });
  }
  let unified = false;
  for (let year = 25; year <= years; year += 25) {
    if (year >= unity && !unified) {
      unified = true;
      for (const f of factions) if (f.kind === "Great house" || f.kind === "Great sect") {
        f.charter = f.strength >= 55 ? "Founding ally" : "Sworn vassal";
        record(unity, f.key, f.seat, f.name + (f.strength >= 55 ? " carried the imperial banner in the unification." : " submitted to the Dragon Throne."), "throne");
      }
    }
    if (year >= unity && orders.length) {
      const fallen = orders.sort((a,b) => b.strength-a.strength).pop();
      const ruin = land[fallen.seat];
      const winner = factions.filter(f => ["Great house","Great sect"].includes(f.kind))
        .sort((a,b) => (b.strength - 9*hexDistance(ruin,land[b.seat])) - (a.strength - 9*hexDistance(ruin,land[a.seat])))[0];
      fallen.fell = year;
      winner.strength += 5;
      ruin.type = "ruin";
      ruin.trait = "ancient_battlefield";
      ruin.name = fallen.name + " Ruins";
      delete ruin.backcountry;
      const relic = relics.pop();
      ruin.relic = { key: relic[0], owner: fallen.key, buried: year };
      for (const t of land) if (t.domain === fallen.key) t.domain = winner.key;
      record(year, fallen.key, ruin.id, winner.name+" overran "+fallen.name+". The last keeper sealed the "+relic[1]+" beneath the broken hall.", winner.key);
    }
    for (const f of factions) {
      if (f.fell || f.founded > year) continue;
      const seat = land[f.seat];
      f.strength = clamp(f.strength + rng.randint(-4,3) + (seat.vein >= 4 ? 1 : 0), 12, 95);
      // Expand along a connected route from the holdfast to a contested border.
      let edge = seat;
      for (let step = 0; step < 5; step++) {
        edge = land[rng.choice(edge.links)];
        if (edge.domain !== f.key) break;
      }
      if (edge.seatOf || edge.domain === f.key) continue;
      if (f.kind === "Independent" && edge.ring < a.radius - 1) continue;
      const prior = a.factions[edge.domain];
      if (prior && prior.strength + rng.randint(-20,30) > f.strength) continue;
      edge.domain = f.key;
      if (!prior) continue;
      edge.unrest = clamp(edge.unrest + 12,0,100);
      edge.prosperity = clamp(edge.prosperity - 6,0,100);
      if (edge.vein >= 4 && !edge.disputed) {
        edge.disputed = true;
        record(year, f.key, edge.id, f.name+" seized the vein at "+edge.name+" from "+prior.name+".", prior.key);
      }
    }
  }
  // Settle unclaimed land according to proximity. Imperial jurisdiction is
  // distinct from the sect whose disciples cultivate a spiritual vein.
  const active = factions.filter(f => !f.fell);
  for (const l of land) {
    let best = -Infinity;
    if (!l.domain) for (const f of active) {
      const score = f.strength/24 - hexDistance(l,land[f.seat]);
      if (score > best) { best = score; l.domain = f.key; }
    }
    const owner = a.factions[l.domain];
    l.independent = owner.kind === "Independent" || (!l.seatOf && l.ring === a.radius);
    if (l.independent && owner.kind !== "Independent") {
      const free = active.filter(f => f.kind === "Independent");
      l.domain = free.sort((a,b) => hexDistance(l,land[a.seat])-hexDistance(l,land[b.seat]))[0].key;
    }
    const patron = a.factions[l.domain].patron || l.domain;
    if (D.SECT_BY_KEY[patron]) l.controlSect = patron;
    l.prosperity = clamp(l.prosperity + Math.round((a.factions[l.domain].strength - 50)/5), 0, 100);
  }
  events.sort((a,b) => a.year-b.year);
}
