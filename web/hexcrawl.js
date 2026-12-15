/* The Nine Heavens — Phase 6 hexcrawl (行旅·探索).
 *
 * Travel priced by terrain, roads, waterways, sea straits and movement art;
 * multi-deed route plans with flight, teleport arrays, sea lanes, travelling
 * companions and caravan escorts; danger estimates and route encounters.
 *
 * Fog of war: the hexes a soul knows (background knowledge, bought maps,
 * rumors, the roads actually walked). Exploring a hex uncovers caves, tombs
 * and hidden sites; gathering and hunting are scaled by terrain, vein,
 * climate and beast migrations. Discoveries persist on the character in
 * `c.worldDiscoveries` and surface in the Codex.
 *
 * Nothing here replaces W.path / W.travelDistances / E.journeyLeg /
 * E.travelDeeds: those stay the plain hop-count road graph.
 */
import * as D from "./data.js";
import * as W from "./world.js";
import * as E from "./engine.js";
import { ROUTE_ENCOUNTER_TEMPLATES, HIDDEN_SITE_NAMES, DISCOVERY_PROSE, formatProse } from "./world-prose.js";

export const HEXCRAWL_VERSION = 1;
export const TRAVEL_MODES = ["walk", "flight", "sea", "teleport", "caravan"];
export const MODE_LABELS = {
  walk: "On foot", flight: "Flight", sea: "Boat & sea lane", teleport: "Teleport arrays", caravan: "Caravan escort", auto: "Best route",
};

/* ------------------------------- pricing --------------------------------- */
// Cost (in hex-equivalents) to enter a tile of this terrain on foot.
export const TERRAIN_COST = { plains: 1, forest: 1.5, wetlands: 2, peaks: 2.5, badlands: 1.75, island: 1.25 };
export const FORBIDDEN_COST = 1.5;              // added on entering forbidden wilderness
export const ROAD_MULT = 0.6;                   // a paved road eases any terrain
export const WATERWAY_MULT = 0.7;               // poling a barge downriver, on foot or boat
export const SEA_WATERWAY_MULT = 0.45;          // in sea/boat mode, waterways are swift
export const STRAIT_COST = { walk: 3, sea: 1.2, flight: 1.4, caravan: 2.5 };   // crossing to an isle
export const TELEPORT_COST = 0.5;               // one array jump, any distance
export const FLIGHT_TERRAIN_COST = 0.8;         // the sky has no mountains
// Movement arts that let their adept leave the ground (cloud-soaring, void shifting).
export const FLIGHT_ARTS = new Set(["cloudstride", "void_rift"]);
export const FLIGHT_MIN_REALM = 4;              // Golden Core

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const round2 = x => Math.round(x * 100) / 100;
const terrainOf = l => (l?.terrain && TERRAIN_COST[l.terrain] != null ? l.terrain : "plains");
const bandOf = l => Math.max(0, D.REGIONS.findIndex(r => r[0] === (l?.biome || "azuredomain")));
const locs = c => c?.world?.locations || [];

// Stable string hash so a hex hides the same things every time it is searched.
export function hexHash(...parts) {
  let h = 2166136261 >>> 0;
  for (const ch of parts.join("|")) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
const unit = (...parts) => hexHash(...parts) / 4294967296;
const worldSeed = c => c?.world?.atlas?.seed ?? c?.world?.seed ?? 0;
const rand = rng => (rng && typeof rng.random === "function" ? rng.random() : Math.random());
const pick = (rng, arr) => arr[Math.floor(rand(rng) * arr.length) % arr.length];

/* Can this cultivator take to the sky? Golden Core qi-flight, or an adept's
 * grasp of a cloud-soaring / void-shifting movement art. */
export function canFly(c) {
  if ((c?.realm || 0) >= FLIGHT_MIN_REALM) return true;
  return (c?.movementArts || []).some(k => FLIGHT_ARTS.has(k) && E.moveFraction(c, k) >= 0.33);
}
export const hasTeleportArray = l => W.hasTeleportArray(l);
const isStrait = (a, b) => !!a && !!b && (!!a.isIsland !== !!b.isIsland || (a.isIsland && b.isIsland && a.island !== b.island));

// Classify one hop for pricing: teleport | sea | waterway | road | terrain.
export function edgeKind(a, b, teleport = false) {
  if (teleport) return "teleport";
  if (isStrait(a, b)) return "sea";
  if ((a.waterwayLinks || []).includes(b.id)) return "waterway";
  if ((a.roadLinks || []).includes(b.id)) return "road";
  return "terrain";
}

/* Price entering `b` from `a` in a mode. Movement art and realm change the
 * price of rough ground (flight flattens it); speed itself is spent per deed. */
export function edgeCost(c, a, b, mode = "walk", { teleport = false } = {}) {
  const kind = edgeKind(a, b, teleport);
  if (kind === "teleport") return TELEPORT_COST;
  const terrain = terrainOf(b);
  const forbidden = b.forbiddenZone ? FORBIDDEN_COST : 0;
  if (mode === "flight") {
    if (kind === "sea") return STRAIT_COST.flight;
    return round2(FLIGHT_TERRAIN_COST + forbidden * 0.5);
  }
  if (kind === "sea") return STRAIT_COST[mode] ?? STRAIT_COST.walk;
  const base = TERRAIN_COST[terrain] + forbidden;
  if (kind === "waterway") return round2(base * (mode === "sea" ? SEA_WATERWAY_MULT : WATERWAY_MULT));
  if (kind === "road") return round2(base * ROAD_MULT * (mode === "caravan" ? 1.15 : 1));
  // Off-road: a strong body or a ground-folding art eases rough terrain a little.
  const rough = terrain === "peaks" || terrain === "badlands" || terrain === "wetlands" || terrain === "forest";
  const ease = rough ? clamp(((c?.bodyRealm || 0) >= 4 ? 0.15 : 0) + ((c?.movementArts || []).includes("shrink_inch") ? 0.1 : 0), 0, 0.25) : 0;
  return round2(base * (1 - ease) * (mode === "caravan" ? 1.25 : 1));
}

/* ------------------------------- danger ---------------------------------- */
const TERRAIN_DANGER = { plains: 8, forest: 16, wetlands: 20, peaks: 24, badlands: 22, island: 14 };

// Which herds pass through a tile (Phase 2 beast migrations).
export function migrationsAt(c, locId) {
  return (c?.world?.atlas?.beastMigrations || []).filter(m => (m.route || []).includes(locId));
}

// Raw environmental danger of a hex (0–100) before mode/company adjustments.
export function hexDanger(c, loc) {
  if (!loc) return 0;
  let d = TERRAIN_DANGER[terrainOf(loc)] + bandOf(loc) * 6 + (loc.unrest || 0) * 0.25;
  if (loc.forbiddenZone) d += 30;
  d += (loc.economy?.warDamage || 0) * 0.2;
  if (migrationsAt(c, loc.id).length) d += 12;
  if (loc.type === "city" || loc.isCapital) d -= 8;
  else if (W.isSettlement?.(loc)) d -= 4;
  if (c && E.calamityAtLoc?.(c, loc.id)) d += 15;
  return clamp(Math.round(d), 0, 100);
}

/* Who walks with you: Dao companions, sworn kin and disciples who are alive,
 * cultivating and on good terms. `opts.companions` (number or list) overrides. */
export function travellingCompanions(c, override = undefined) {
  if (Array.isArray(override)) return override.filter(Boolean);
  if (Number.isFinite(override)) return Array.from({ length: Math.max(0, override) }, (_, i) => ({ name: "Companion " + (i + 1) }));
  return (c?.relationships || []).filter(n => n && n.alive && !n.awayTravelling && (n.realm || 0) >= 1 &&
    (E.isCompanion(n) || n.sworn || E.effectiveRole(n) === "disciple") && (n.affinity ?? 50) >= 30);
}
export const companionDangerMult = n => 1 - clamp(n * 0.1, 0, 0.35);

/* An active living-world caravan whose trade route overlaps the plan's path
 * (at least two consecutive shared hexes) — riding with it lowers danger. */
export function caravanEscortFor(c, path) {
  const caravans = c?.world?.livingWorld?.economy?.caravans || [];
  if (!path || path.length < 2) return null;
  const edges = new Set();
  for (let i = 1; i < path.length; i++) edges.add(Math.min(path[i - 1], path[i]) + "," + Math.max(path[i - 1], path[i]));
  let best = null;
  for (const cv of caravans) {
    if (cv.disrupted || !Array.isArray(cv.path) || cv.path.length < 2) continue;
    let shared = 0;
    for (let i = 1; i < cv.path.length; i++)
      if (edges.has(Math.min(cv.path[i - 1], cv.path[i]) + "," + Math.max(cv.path[i - 1], cv.path[i]))) shared++;
    if (shared && (!best || shared > best.shared)) best = { caravan: cv, shared };
  }
  if (!best) return null;
  const route = (c.world.atlas?.routes?.tradeRoutes || []).find(r => r.id === best.caravan.routeId);
  const cvEdges = new Set();
  for (let i = 1; i < best.caravan.path.length; i++) cvEdges.add(Math.min(best.caravan.path[i - 1], best.caravan.path[i]) + "," + Math.max(best.caravan.path[i - 1], best.caravan.path[i]));
  return { id: best.caravan.id, routeId: best.caravan.routeId, name: route?.name || "merchant", good: best.caravan.good,
    sharedSteps: best.shared, coverage: round2(best.shared / (path.length - 1)), edges: [...edges].filter(e => cvEdges.has(e)) };
}

function legDanger(c, a, b, kind, mode) {
  let d = hexDanger(c, b);
  if (kind === "teleport") return 2;
  if (kind === "road") d -= 6;
  if (kind === "waterway") d -= 4;
  if (kind === "sea") d += 6;
  if (mode === "flight") d = b.forbiddenZone ? d * 0.85 : d * 0.55;
  return clamp(Math.round(d), 0, 100);
}

/* ----------------------------- route planning ---------------------------- */
function shortest(c, fromId, toId, mode) {
  const L = locs(c), n = L.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), viaTp = new Array(n).fill(false), done = new Array(n).fill(false);
  const arrays = mode === "teleport" ? L.filter(hasTeleportArray).map(l => l.id) : [];
  dist[fromId] = 0;
  for (;;) {
    let u = -1, best = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
    if (u < 0 || u === toId) break;
    done[u] = true;
    const a = L[u];
    const step = (v, tp) => {
      const b = L[v];
      if (!b || done[v]) return;
      const cost = edgeCost(c, a, b, mode === "teleport" ? (canFly(c) ? "flight" : "walk") : mode, { teleport: tp });
      if (dist[u] + cost < dist[v] - 1e-9) { dist[v] = dist[u] + cost; prev[v] = u; viaTp[v] = tp; }
    };
    for (const v of a.links || []) step(v, false);
    // Any two arrays link — adjacent ones too, whenever the jump beats the surface road.
    if (arrays.length && hasTeleportArray(a)) for (const v of arrays) if (v !== u) step(v, true);
  }
  if (!Number.isFinite(dist[toId])) return null;
  const path = [], tps = [];
  for (let id = toId; id !== -1; id = prev[id]) { path.push(id); tps.push(viaTp[id]); }
  return { path: path.reverse(), teleports: tps.reverse(), cost: dist[toId] };
}

function modeAvailable(c, mode) {
  if (mode === "flight") return canFly(c);
  if (mode === "teleport") return locs(c).filter(hasTeleportArray).length >= 2;
  return TRAVEL_MODES.includes(mode);
}

const edgeKey = (x, y) => Math.min(x, y) + "," + Math.max(x, y);

/* Progress already paid toward the next hop of an unfinished journey
 * (`c.journeyProgress`). It counts only while the journey keeps its target,
 * its resting place, its travel mode and its next hop. */
export function journeyPaid(c, fromId, toId, mode, nextId) {
  const p = c?.journeyProgress;
  if (!p || typeof p !== "object" || c.journeyTo !== toId || p.to !== toId || p.at !== fromId || p.mode !== mode || p.next !== nextId) return 0;
  return Number.isFinite(p.paid) && p.paid > 0 ? p.paid : 0;
}

function planOne(c, fromId, toId, mode, opts) {
  const L = locs(c);
  const found = shortest(c, fromId, toId, mode);
  if (!found) return null;
  const { path, teleports } = found;
  // A caravan prices (and guards) only the steps it actually rides with you.
  const escort = mode === "caravan" || mode === "walk" || mode === "auto" ? caravanEscortFor(c, path) : null;
  const ridden = mode === "caravan" && escort ? new Set(escort.edges) : null;
  const baseMode = mode === "teleport" ? (canFly(c) ? "flight" : "walk") : mode === "caravan" ? "walk" : mode;
  const legs = [];
  for (let i = 1; i < path.length; i++) {
    const a = L[path[i - 1]], b = L[path[i]];
    const escorted = !!ridden && !teleports[i] && ridden.has(edgeKey(a.id, b.id));
    const movingMode = escorted ? "caravan" : baseMode;
    const kind = edgeKind(a, b, teleports[i]);
    const cost = edgeCost(c, a, b, movingMode, { teleport: teleports[i] });
    legs.push({ from: a.id, to: b.id, toName: b.name, kind, terrain: terrainOf(b), forbidden: b.forbiddenZone || null,
      cost, danger: legDanger(c, a, b, kind, movingMode), migration: migrationsAt(c, b.id)[0]?.name || null, escorted });
  }
  const companions = travellingCompanions(c, opts.companions);
  const companionMult = companionDangerMult(companions.length);
  for (const leg of legs) leg.danger = clamp(Math.round(leg.danger * companionMult * (leg.escorted ? 0.5 : 1)), 0, 100);
  const cost = round2(legs.reduce((s, l) => s + l.cost, 0));
  const pace = Math.max(1, opts.pace ?? E.hopsPerDeed(c));
  // Progress carried from earlier deeds toward the first hop (never a whole hop).
  const paid = legs.length ? round2(Math.min(journeyPaid(c, fromId, toId, mode, legs[0].to), Math.max(0, legs[0].cost - 0.01))) : 0;
  const deeds = path.length < 2 ? 0 : Math.max(1, Math.ceil((cost - paid) / pace - 1e-9));
  // Where you stand at the end of each deed: spend `pace` cost per deed.
  const stops = [];
  let spent = 0;
  for (const leg of legs) {
    spent += leg.cost;
    leg.deed = Math.max(1, Math.ceil((spent - paid) / pace - 1e-9));
  }
  for (let k = 1; k <= deeds; k++) {
    const last = legs.filter(l => l.deed <= k).at(-1);
    stops.push(last ? last.to : fromId);
  }
  const maxD = legs.reduce((m, l) => Math.max(m, l.danger), 0);
  const avgD = legs.length ? legs.reduce((s, l) => s + l.danger, 0) / legs.length : 0;
  return {
    mode, fromId, toId, path, legs, cost, deeds, pace, stops, paid,
    hops: path.length - 1,
    danger: clamp(Math.round(maxD * 0.6 + avgD * 0.4), 0, 100),
    companions: companions.map(n => n.name || "Companion"),
    escort: mode === "caravan" ? escort : null,
    escortAvailable: escort,
    teleports: legs.filter(l => l.kind === "teleport").length,
    seaCrossings: legs.filter(l => l.kind === "sea").length,
  };
}

/* Plan a multi-deed route. opts: { mode: 'walk'|'flight'|'sea'|'teleport'|'caravan'|'auto',
 * companions, pace }. An unavailable mode falls back to walking (`fallback` notes why). */
export function planRoute(c, fromId, toId, opts = {}) {
  const L = locs(c);
  if (!L[fromId] || !L[toId]) return null;
  const want = opts.mode || "auto";
  if (fromId === toId) return { mode: want === "auto" ? "walk" : want, fromId, toId, path: [fromId], legs: [], cost: 0, deeds: 0, hops: 0, danger: 0,
    pace: Math.max(1, opts.pace ?? E.hopsPerDeed(c)), stops: [], companions: [], escort: null, escortAvailable: null, teleports: 0, seaCrossings: 0 };
  if (want === "auto") {
    let best = null;
    for (const mode of TRAVEL_MODES) {
      if (!modeAvailable(c, mode)) continue;
      const p = planOne(c, fromId, toId, mode, opts);
      if (mode === "caravan" && !p?.escort) continue;
      if (p && (!best || p.deeds < best.deeds || (p.deeds === best.deeds && (p.danger < best.danger || (p.danger === best.danger && p.cost < best.cost))))) best = p;
    }
    if (best) best.auto = true;
    return best;
  }
  if (!modeAvailable(c, want)) {
    const p = planOne(c, fromId, toId, "walk", opts);
    if (p) p.fallback = want === "flight" ? "You cannot yet fly (Golden Core or an adept flight art)." : want === "teleport" ? "Too few teleport arrays stand in the realm." : "Unknown mode.";
    return p;
  }
  const p = planOne(c, fromId, toId, want, opts);
  if (p && want === "caravan" && !p.escort) {
    // No caravan rides this road: walk it, at walking prices and walking perils.
    const w = planOne(c, fromId, toId, "walk", opts);
    if (w) { w.requested = "caravan"; w.fallback = "No caravan rides this road; you walk beside the ruts alone."; }
    return w;
  }
  return p;
}

/* How far one year's `available` deeds carry you along a plan. Same shape as
 * E.journeyLeg ({ deeds, hops, arriveId, left }) plus the legs walked, the
 * cost paid toward the next unfinished hop (`progress`) and that hop's id.
 * Deed k ends exactly at plan.stops[k-1]: a hop dearer than a deed's pace
 * takes several deeds (`hops` may be 0), its partial cost carried forward. */
export function advanceAlongPlan(plan, available) {
  const n = Math.floor(available);
  if (!plan || plan.path.length < 2 || !(n >= 1)) return null;
  const deeds = Math.min(n, Math.max(1, plan.deeds));
  const budget = (plan.paid || 0) + deeds * plan.pace;
  let spent = 0, i = 0;
  while (i < plan.legs.length && spent + plan.legs[i].cost <= budget + 1e-9) { spent += plan.legs[i].cost; i++; }
  const arrived = i >= plan.legs.length;
  return { deeds, hops: i, arriveId: plan.path[i], left: plan.path.length - 1 - i, legs: plan.legs.slice(0, i),
    progress: arrived ? 0 : round2(budget - spent), nextId: arrived ? null : plan.path[i + 1] };
}

/* Remember (or clear) the partial hop after a leg is walked, so the next deed,
 * year or saved session resumes it. Call after moving to `leg.arriveId`. */
export function recordJourneyProgress(c, plan, leg) {
  if (!c) return null;
  c.journeyProgress = plan && leg && leg.left > 0 && leg.progress > 1e-9
    ? { to: plan.toId, at: leg.arriveId, next: leg.nextId, mode: plan.mode, paid: leg.progress }
    : null;
  return c.journeyProgress;
}

/* ---------------------------- route encounters --------------------------- */
function encounterKind(c, leg, opts) {
  if (leg.kind === "teleport") return "teleport";
  // Only a caravan that really rides this leg makes it a caravan tale.
  if (opts.escort && (leg.escorted ?? true)) return "caravan";
  if (opts.mode === "flight") return "flight";
  if (leg.migration) return "beast_migration";
  if (leg.forbidden) return "forbidden";
  if (leg.kind === "sea") return "sea";
  if (leg.kind === "waterway") return "waterway";
  if (leg.kind === "road") return "road";
  const t = leg.terrain;
  return t === "island" ? "sea" : ROUTE_ENCOUNTER_TEMPLATES[t] ? t : "road";
}

/* Roll the encounter (if any) on one leg. Chance rises with the leg's danger;
 * pass { force: true } to always meet something. Returns null if the road is quiet. */
export function rollRouteEncounter(c, leg, rng, opts = {}) {
  if (!leg) return null;
  const danger = clamp(leg.danger || 0, 0, 100);
  const chance = clamp(0.15 + danger / 160, 0.1, 0.8);
  if (!opts.force && rand(rng) > chance) return null;
  const kind = encounterKind(c, leg, opts);
  const pool = ROUTE_ENCOUNTER_TEMPLATES[kind] || ROUTE_ENCOUNTER_TEMPLATES.road;
  const site = W.locById(c, leg.to);
  const herd = leg.migration || migrationsAt(c, leg.to)[0]?.name || "spirit-beast herd";
  const text = formatProse(pick(rng, pool), { site: site?.name || "the road", caravan: opts.escort?.name || "merchant", herd });
  const hostile = kind !== "teleport" && rand(rng) < danger / 110;
  const effect = hostile
    ? { hp: -Math.max(1, Math.round((c?.maxHp || 50) * (0.03 + danger / 900))) }
    : { stones: 2 + Math.floor(rand(rng) * (4 + danger / 10)) };
  return { kind, text, hostile, danger, locId: leg.to, effect };
}

// Apply an encounter's small effect. Hostile roads wound, never kill.
export function applyRouteEncounter(c, enc) {
  if (!enc || !c) return [];
  if (enc.effect?.hp) c.hp = Math.max(1, (c.hp || 1) + enc.effect.hp);
  if (enc.effect?.stones) c.spiritStones = (c.spiritStones || 0) + enc.effect.stones;
  const tail = enc.effect?.hp ? ` (${enc.effect.hp} HP)` : enc.effect?.stones ? ` (+${enc.effect.stones} stones)` : "";
  return [enc.text + tail];
}

/* ------------------------------ fog of war ------------------------------- */
const sortedUnique = arr => [...new Set(arr.filter(Number.isInteger))].sort((a, b) => a - b);

function knownSet(c) {
  const cache = c.__exploredSet;
  if (cache && cache.src === c.exploredHexes && cache.len === c.exploredHexes.length) return cache.set;
  const set = new Set(c.exploredHexes);
  Object.defineProperty(c, "__exploredSet", { value: { src: c.exploredHexes, len: c.exploredHexes.length, set }, configurable: true, enumerable: false, writable: true });
  return set;
}
export const isExplored = (c, locId) => !!c && Array.isArray(c.exploredHexes) && knownSet(c).has(locId);
export const isRevealed = isExplored;

// Reveal ids; returns the number newly revealed. Keeps the list sorted and unique.
export function revealHexes(c, ids) {
  if (!c) return 0;
  if (!Array.isArray(c.exploredHexes)) ensureExploration(c);
  const L = locs(c), set = knownSet(c);
  const fresh = [];
  for (const id of ids) if (Number.isInteger(id) && L[id] && !set.has(id)) { set.add(id); fresh.push(id); }
  if (fresh.length) { c.exploredHexes = sortedUnique([...c.exploredHexes, ...fresh]); knownSet(c); }
  return fresh.length;
}

// Ring of tiles within `radius` road/hex links of a place.
export function hexesAround(c, locId, radius = 1) {
  const L = locs(c);
  if (!L[locId]) return [];
  const seen = new Map([[locId, 0]]), queue = [locId];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i], d = seen.get(id);
    if (d >= radius) continue;
    for (const n of L[id].links || []) if (!seen.has(n) && L[n]) { seen.set(n, d + 1); queue.push(n); }
  }
  return [...seen.keys()];
}
export const revealAround = (c, locId, radius = 1) => revealHexes(c, hexesAround(c, locId, radius));
// Walking a path charts the road and the hexes either side of it.
export function revealPath(c, path, radius = 1) {
  let n = 0;
  for (const id of path || []) n += revealAround(c, id, radius);
  return n;
}

// Tiles of a province (number) or an isle ("is0" island id).
export function provinceHexes(c, provinceId) {
  return locs(c).filter(l => typeof provinceId === "string" ? l.island === provinceId : l.provinceId === provinceId && !l.isIsland).map(l => l.id);
}
export function provinceName(c, provinceId) {
  const a = c?.world?.atlas;
  if (typeof provinceId === "string") return a?.islands?.find(i => i.id === provinceId)?.name || "the isle";
  return a?.provinces?.[provinceId]?.name || "the province";
}

/* What a newborn already knows: the capital, birthplace and its province,
 * clan lands, patron seats, and what their upbringing taught them. */
export function backgroundKnowledge(c) {
  const L = locs(c), a = c?.world?.atlas;
  if (!L.length) return [];
  const ids = [];
  const capital = L.find(l => l.id === c.world.capitalLocId) || L.find(l => l.isCapital) || L[c.world.start ?? 0];
  if (capital) ids.push(...hexesAround(c, capital.id, 1));
  const birth = L[c.birthLocId ?? c.location] || L[c.location];
  if (birth) {
    ids.push(...hexesAround(c, birth.id, 2));
    if (birth.provinceId != null && !birth.isIsland) ids.push(...provinceHexes(c, birth.provinceId));
    if (birth.island) ids.push(...provinceHexes(c, birth.island));
  }
  if (L[c.location]) ids.push(...hexesAround(c, c.location, 1));
  if (c.abodeLocation != null && L[c.abodeLocation]) ids.push(...hexesAround(c, c.abodeLocation, 1));
  // Clan lands: the clan seat, and the seat and holdings of the house it belongs to.
  if (c.clan?.seatLoc != null && L[c.clan.seatLoc]) ids.push(...hexesAround(c, c.clan.seatLoc, 1));
  const house = c.clan?.houseKey && a?.factions?.[c.clan.houseKey];
  if (house?.seat != null && L[house.seat]) ids.push(...hexesAround(c, house.seat, 1));
  if (house) ids.push(...L.filter(l => l.domain === house.key && l.seatOf === house.key).map(l => l.id));
  // Patron: the sect a soul belongs to, and the patron of their house.
  if (c.sectKey) { const s = W.sectSeat(c, c.sectKey); if (s) ids.push(...hexesAround(c, s.id, 1)); }
  if (house?.patron && a.factions[house.patron]?.seat != null) ids.push(a.factions[house.patron].seat);
  const bg = c.backgroundKey;
  const greatSects = a ? Object.values(a.factions || {}).filter(f => f.kind === "Great sect" && !f.fell && f.seat != null).map(f => f.seat) : L.filter(l => l.sectKey).map(l => l.id);
  const provinceSeats = (a?.provinces || []).map(p => p.seat).filter(Number.isInteger);
  if (["noble", "royal", "imperial_heir", "scholar"].includes(bg)) ids.push(...greatSects, ...provinceSeats);
  else if (["sect", "temple", "demon", "martial"].includes(bg)) ids.push(...greatSects);
  if (bg === "merchant" || bg === "corsair") for (const r of a?.routes?.tradeRoutes || []) if (bg === "merchant" ? r.kind === "caravan" : r.kind === "maritime") ids.push(...r.path);
  if (bg === "hunter" || bg === "nomad") for (const m of a?.beastMigrations || []) if ((m.route || []).some(id => ids.includes(id))) ids.push(...m.route);
  return sortedUnique(ids.filter(id => L[id]));
}

/* Create or repair exploration state. Idempotent: a legacy save gains its
 * background knowledge once; an existing record is only deduplicated. */
export function ensureExploration(c) {
  if (!c) return c;
  const L = locs(c);
  if (!Array.isArray(c.exploredHexes)) {
    c.exploredHexes = L.length ? backgroundKnowledge(c) : [];
  } else {
    const clean = sortedUnique(c.exploredHexes).filter(id => !L.length || L[id]);
    if (clean.length !== c.exploredHexes.length || clean.some((v, i) => v !== c.exploredHexes[i])) c.exploredHexes = clean;
    if (L.length && L[c.location] && !c.exploredHexes.includes(c.location)) revealAround(c, c.location, 1);
  }
  if (!Array.isArray(c.worldDiscoveries)) c.worldDiscoveries = [];
  const seen = new Set();
  c.worldDiscoveries = c.worldDiscoveries.filter(d => d && typeof d.id === "string" && !seen.has(d.id) && seen.add(d.id));
  const hx = c.hexcrawl && typeof c.hexcrawl === "object" ? c.hexcrawl : {};
  c.hexcrawl = {
    version: HEXCRAWL_VERSION,
    searches: hx.searches && typeof hx.searches === "object" ? hx.searches : {},
    maps: Array.isArray(hx.maps) ? [...new Set(hx.maps)] : [],
    rumors: Array.isArray(hx.rumors) ? [...new Set(hx.rumors)] : [],
    mode: [...TRAVEL_MODES, "auto"].includes(hx.mode) ? hx.mode : "auto",   // preferred travel mode
  };
  // A partial hop survives saves; a malformed or orphaned one is dropped.
  const jp = c.journeyProgress;
  if (jp != null && !(jp && typeof jp === "object" && c.journeyTo != null && jp.to === c.journeyTo && jp.at === c.location &&
      Number.isInteger(jp.next) && Number.isFinite(jp.paid) && jp.paid > 0 && TRAVEL_MODES.includes(jp.mode))) c.journeyProgress = null;
  return c;
}
export const travelMode = c => (c?.hexcrawl?.mode && [...TRAVEL_MODES, "auto"].includes(c.hexcrawl.mode) ? c.hexcrawl.mode : "auto");
export function setTravelMode(c, mode) {
  ensureExploration(c);
  c.hexcrawl.mode = [...TRAVEL_MODES, "auto"].includes(mode) ? mode : "auto";
  return c.hexcrawl.mode;
}

// Short readable lines describing a plan (shared by the atlas and location card).
export function routeSummaryLines(c, plan) {
  if (!plan) return ["No route reaches that place."];
  if (!plan.hops) return ["You are here."];
  const tier = plan.danger >= 70 ? "deadly" : plan.danger >= 45 ? "perilous" : plan.danger >= 25 ? "guarded" : "safe";
  const kinds = {};
  for (const l of plan.legs) kinds[l.kind] = (kinds[l.kind] || 0) + 1;
  const ways = Object.entries(kinds).map(([k, n]) => `${n} ${k === "terrain" ? "off-road" : k}`).join(" · ");
  const lines = [
    `${MODE_LABELS[plan.mode] || plan.mode}${plan.auto ? " (best)" : ""} · ${plan.hops} hex${plan.hops === 1 ? "" : "es"} · cost ${plan.cost} · ${plan.deeds} deed${plan.deeds === 1 ? "" : "s"} at ${plan.pace}/deed`,
    `Danger ${plan.danger}/100 (${tier}) · ${ways}`,
  ];
  if (plan.escort) lines.push(`Escort: ${plan.escort.name} caravan (${plan.escort.sharedSteps} shared step${plan.escort.sharedSteps === 1 ? "" : "s"})`);
  else if (plan.escortAvailable && plan.mode !== "caravan") lines.push(`A caravan (${plan.escortAvailable.name}) shares part of this road`);
  if (plan.companions.length) lines.push(`Travelling with ${plan.companions.slice(0, 3).join(", ")}${plan.companions.length > 3 ? " and others" : ""}`);
  if (plan.fallback) lines.push(plan.fallback);
  const unknown = plan.path.filter(id => !isExplored(c, id)).length;
  if (unknown) lines.push(`${unknown} uncharted hex${unknown === 1 ? "" : "es"} on the way`);
  return lines;
}

export const explorationStats = c => {
  const total = locs(c).length;
  const known = Array.isArray(c?.exploredHexes) ? c.exploredHexes.length : 0;
  return { known, total, pct: total ? Math.round(known / total * 100) : 0, discoveries: (c?.worldDiscoveries || []).length };
};

export function mapPrice(c, provinceId) {
  const tiles = provinceHexes(c, provinceId).length;
  return Math.round((30 + tiles * 1.5) * (c?.priceMult || 1));
}

// Reveal a whole province (or isle) from a chart. No cost: see buyProvinceMap.
export function revealProvinceMap(c, provinceId) {
  ensureExploration(c);
  const ids = provinceHexes(c, provinceId);
  const count = revealHexes(c, ids);
  if (!c.hexcrawl.maps.includes(provinceId)) c.hexcrawl.maps.push(provinceId);
  return { count, total: ids.length, text: formatProse(DISCOVERY_PROSE.map_reveal, { count, region: provinceName(c, provinceId) }) };
}

// Buy a provincial chart at a market. Returns log lines.
export function buyProvinceMap(c, provinceId) {
  ensureExploration(c);
  if (!W.hasMarket(c)) return ["There is no chart-seller here; find a market."];
  const ids = provinceHexes(c, provinceId);
  if (!ids.length) return ["No such province is charted."];
  if (ids.every(id => isExplored(c, id))) return [`You already know every hex of ${provinceName(c, provinceId)}.`];
  const price = mapPrice(c, provinceId);
  if ((c.spiritStones || 0) < price) return [`The chart of ${provinceName(c, provinceId)} costs ${price} stones.`];
  c.spiritStones -= price;
  return [revealProvinceMap(c, provinceId).text + ` (−${price} stones)`];
}

/* Rumored places: teahouse rumors, active calamities and caravan positions. */
export function rumoredSites(c) {
  const out = new Map();
  for (const r of c?.world?.rumors || []) if (Number.isInteger(r.locId)) out.set(r.locId, out.get(r.locId) || "rumor");
  for (const cal of E.activeCalamities?.(c) || []) for (const id of cal.locations || []) out.set(id, "calamity");
  for (const cv of c?.world?.livingWorld?.economy?.caravans || []) { const id = cv.path?.[cv.step]; if (Number.isInteger(id)) out.set(id, out.get(id) || "caravan"); }
  return [...out].filter(([id]) => locs(c)[id]).map(([locId, kind]) => ({ locId, kind }));
}

// Reveal a single rumored site and the hexes beside it.
export function revealFromRumor(c, locId) {
  ensureExploration(c);
  const site = W.locById(c, locId);
  if (!site) return { count: 0, text: "" };
  const count = revealAround(c, locId, 1);
  if (!c.hexcrawl.rumors.includes(locId)) c.hexcrawl.rumors.push(locId);
  return { count, text: formatProse(DISCOVERY_PROSE.rumor_reveal, { site: site.name }) };
}
// Listen in the teahouses: reveal every rumored site not yet on your map.
export function gatherRumors(c, limit = 4) {
  ensureExploration(c);
  const fresh = rumoredSites(c).filter(s => !isExplored(c, s.locId)).slice(0, limit);
  if (!fresh.length) return ["The teahouse talk holds nothing your map does not already show."];
  return fresh.map(s => revealFromRumor(c, s.locId).text);
}

/* ---------------------------- hidden sites ------------------------------- */
function discoveryYear(c) { return (c?.world?.atlas?.years || 0) + (c?.world?.year || 0); }

/* What a hex hides, decided by the world seed and its geography (so the
 * same tile always hides the same things). */
export function hiddenSitesAt(c, loc) {
  if (!loc) return [];
  const seed = worldSeed(c), a = c?.world?.atlas || {};
  const out = [];
  const terrain = terrainOf(loc), grade = W.veinGradeOf(loc);
  const roll = salt => unit(seed, loc.id, salt);
  const name = kind => HIDDEN_SITE_NAMES[kind][hexHash(seed, loc.id, kind) % HIDDEN_SITE_NAMES[kind].length];
  // Tombs: a Phase 4 tomb here, the dead remembered at a ruin, or an old barrow.
  const tomb = loc.tomb && (a.tombs || []).find(t => t.id === loc.tomb);
  const figId = tomb?.figure || (loc.historicalFigures?.length ? loc.historicalFigures.at(-1) : null);
  const figure = figId != null ? (a.historicalFigures || []).find(p => p.id === figId) : null;
  if (tomb || figure || (["ruin", "frontier"].includes(loc.type) && roll("tomb") < 0.4) || (terrain === "peaks" && roll("tomb") < 0.06)) {
    const [n, cn] = name("tomb");
    out.push({ kind: "tomb", name: tomb ? `${n} — ${tomb.name}` : n, cn, tombId: tomb?.id || null, figureId: figure?.id || null,
      figure: figure?.name || tomb?.name?.replace(/^Tomb of /, "") || "a forgotten patriarch" });
  }
  if (!W.isSettlement?.(loc) && (["peaks", "forest", "badlands"].includes(terrain) && roll("cave") < (terrain === "peaks" ? 0.4 : 0.2) ||
      (loc.type === "wild" && roll("cave") < 0.25))) {
    const [n, cn] = name("cave");
    out.push({ kind: "cave", name: n, cn });
  }
  if (loc.blessedLand || loc.secretRealm || loc.treasure?.hidden || (grade >= 4 && roll("hidden") < 0.15 + (grade - 4) * 0.15)) {
    const [n, cn] = name("hidden");
    const blessed = loc.blessedLand && (a.blessedLands || []).find(b => b.id === loc.blessedLand);
    const realm = loc.secretRealm && (a.secretRealms || []).find(r => r.id === loc.secretRealm);
    out.push({ kind: "hidden", name: n, cn, blessedLand: blessed?.id || null, blessedName: blessed?.name || null,
      secretRealm: realm?.id || null, secretRealmName: realm?.name || null, treasure: loc.treasure?.hidden ? loc.treasure.key : null });
  }
  return out.map(s => ({ ...s, id: `disc:${loc.id}:${s.kind}`, locId: loc.id, element: loc.veinElement || "Earth" }));
}

// Add (or update) one discovery record; false if it was already known.
export function recordDiscovery(c, rec) {
  ensureExploration(c);
  const old = c.worldDiscoveries.find(d => d.id === rec.id);
  if (old) { Object.assign(old, { times: (old.times || 1) + 1, lastAge: c.age }); return false; }
  c.worldDiscoveries.push({ times: 1, age: c.age ?? 0, year: discoveryYear(c), ...rec });
  return true;
}
export const discoveriesAt = (c, locId) => (c?.worldDiscoveries || []).filter(d => d.locId === locId);

function siteReward(c, site, rng) {
  const grade = W.veinGradeOf(W.locById(c, site.locId));
  if (site.kind === "cave") return { qi: 6 + grade * 4, insight: 2 + Math.floor(rand(rng) * 4) };
  if (site.kind === "tomb") return { stones: 15 + grade * 8 + Math.floor(rand(rng) * 20), insight: site.figureId ? 6 : 2 };
  return { herbs: 2 + grade, insight: 4 + grade + (site.blessedLand || site.secretRealm ? 6 : 0) };
}
function grant(c, r) {
  if (r.stones) c.spiritStones = (c.spiritStones || 0) + r.stones;
  if (r.herbs) c.herbs = (c.herbs || 0) + r.herbs;
  if (r.insight) c.daoInsight = (c.daoInsight || 0) + r.insight;
  if (r.qi) c.qi = (c.qi || 0) + r.qi;
}
const rewardText = r => [r.stones && `+${r.stones} stones`, r.herbs && `+${r.herbs} herbs`, r.insight && `+${r.insight} insight`, r.qi && `+${r.qi} qi`].filter(Boolean).join(", ");

/* Search the hex you stand on. Each search is likelier to find what is left;
 * a hex with nothing (left) to find says so. Returns { found, messages }. */
export function exploreHex(c, rng, locId = c?.location) {
  ensureExploration(c);
  const loc = W.locById(c, locId);
  if (!loc) return { found: null, messages: ["There is nothing here to explore."] };
  revealAround(c, loc.id, 1);
  const known = new Set(discoveriesAt(c, loc.id).map(d => d.id));
  const left = hiddenSitesAt(c, loc).filter(s => !known.has(s.id));
  const tries = c.hexcrawl.searches[loc.id] = (c.hexcrawl.searches[loc.id] || 0) + 1;
  if (!left.length) return { found: null, messages: [`You comb ${loc.name} and find nothing more than you already know.`] };
  const chance = clamp(0.55 + (tries - 1) * 0.2 + ((c.luck || 30) - 30) / 400, 0.4, 1);
  if (rand(rng) > chance) return { found: null, messages: [`You search ${loc.name} for a season; the land keeps its secrets for now.`] };
  const site = left[0];
  const vars = { site: loc.name, name: site.name, cn: site.cn, figure: site.figure, element: site.element };
  const text = formatProse(DISCOVERY_PROSE[site.kind], vars);
  const reward = siteReward(c, site, rng);
  grant(c, reward);
  const rec = { ...site, locName: loc.name, text, reward };
  if (site.tombId) { const t = (c.world.atlas?.tombs || []).find(x => x.id === site.tombId); if (t) t.discoveredBy ??= c.name; }
  recordDiscovery(c, rec);
  const hooks = [site.blessedName && `This is the blessed land ${site.blessedName}.`, site.secretRealmName && `The way into the secret realm ${site.secretRealmName} opens nearby.`].filter(Boolean);
  return { found: rec, messages: [text, ...hooks, rewardText(reward) ? `(${rewardText(reward)})` : ""].filter(Boolean) };
}

/* ------------------------- gathering & hunting -------------------------- */
const GATHER_BASE = { forest: 4, wetlands: 4, plains: 2.5, peaks: 3, badlands: 1.5, island: 3 };
const HUNT_BASE = { forest: 10, peaks: 13, badlands: 12, wetlands: 10, plains: 7, island: 9 };
const CLIMATE_GATHER = { monsoon: 1.25, temperate: 1, coastal: 1.05, alpine: 0.85, arid: 0.6 };
const SEASONS = ["spring", "summer", "autumn", "winter"];
// Herds whose migration crosses this hex and are passing this season.
export function migrationsPassing(c, locId) {
  const season = SEASONS[((c?.age || 0) % 4 + 4) % 4];
  return migrationsAt(c, locId).filter(m => !m.season || m.season === season);
}

export function gatherYield(c, loc) {
  const t = terrainOf(loc);
  const vein = 0.6 + W.veinGradeOf(loc) * 0.2;
  const climate = CLIMATE_GATHER[loc.climate] ?? 1;
  const rain = 0.85 + (loc.rainfall ?? 50) / 330;
  const drawn = 1 - clamp(loc.veinDepletion || 0, 0, 100) / 200;
  const herd = migrationsAt(c, loc.id).length ? 0.85 : 1;   // trampled meadows
  return GATHER_BASE[t] * vein * climate * rain * drawn * herd;
}
export function huntYield(c, loc) {
  const t = terrainOf(loc);
  const band = 1 + bandOf(loc) * 0.3;
  const herd = migrationsPassing(c, loc.id).length ? 1.8 : migrationsAt(c, loc.id).length ? 1.3 : 1;
  const nest = loc.trait === "beast_nest" || loc.type === "wild" ? 1.3 : W.isSettlement?.(loc) ? 0.6 : 1;
  return HUNT_BASE[t] * band * herd * nest * (loc.forbiddenZone ? 1.4 : 1);
}

export function gatherAtHex(c, rng, locId = c?.location) {
  ensureExploration(c);
  const loc = W.locById(c, locId);
  if (!loc) return { yield: 0, messages: [] };
  const amount = Math.max(1, Math.round(gatherYield(c, loc) * (0.8 + rand(rng) * 0.4)));
  c.herbs = (c.herbs || 0) + amount;
  W.depleteVein(loc, 0.5);
  const text = formatProse(DISCOVERY_PROSE.gather, { terrain: terrainOf(loc), site: loc.name, yield: amount, element: loc.veinElement || "Wood" });
  recordDiscovery(c, { id: `gather:${loc.id}`, kind: "gather", name: `Herb grounds of ${loc.name}`, cn: "药圃", locId: loc.id, locName: loc.name,
    element: loc.veinElement || "Wood", text, reward: { herbs: amount } });
  return { yield: amount, messages: [text] };
}

export function huntAtHex(c, rng, locId = c?.location) {
  ensureExploration(c);
  const loc = W.locById(c, locId);
  if (!loc) return { yield: 0, messages: [] };
  const herd = migrationsPassing(c, loc.id)[0] || null;
  const amount = Math.max(1, Math.round(huntYield(c, loc) * (0.8 + rand(rng) * 0.4)));
  c.spiritStones = (c.spiritStones || 0) + amount;
  const msgs = [formatProse(DISCOVERY_PROSE.hunt, { site: loc.name, yield: amount })];
  if (herd) msgs.push(formatProse(ROUTE_ENCOUNTER_TEMPLATES.beast_migration[0], { herd: herd.name, site: loc.name }));
  const danger = hexDanger(c, loc);
  if (rand(rng) < danger / 220) {
    const hurt = Math.max(1, Math.round((c.maxHp || 50) * 0.05));
    c.hp = Math.max(1, (c.hp || 1) - hurt);
    msgs.push(`The quarry fights back: −${hurt} HP.`);
  }
  recordDiscovery(c, { id: `hunt:${loc.id}`, kind: "hunt", name: `Hunting grounds of ${loc.name}`, cn: "猎场", locId: loc.id, locName: loc.name,
    element: loc.veinElement || "Earth", herd: herd?.name || null, text: msgs[0], reward: { stones: amount } });
  return { yield: amount, herd: herd?.name || null, messages: msgs };
}

// Scouting reveals two rings of hexes around where you stand.
export function scoutAround(c, locId = c?.location) {
  ensureExploration(c);
  const loc = W.locById(c, locId);
  const n = revealAround(c, locId, 2);
  return [n ? `From the heights of ${loc?.name || "the land"} you chart ${n} new hex${n === 1 ? "" : "es"}.` : "You scout the surroundings; nothing new lies within sight."];
}

/* --------------------------- Codex surfacing ----------------------------- */
export const DISCOVERY_KIND_LABEL = { cave: "Cave", tomb: "Tomb", hidden: "Hidden Site", gather: "Herb Grounds", hunt: "Hunting Grounds" };
