/* The Nine Heavens — tactical GRID combat (战阵).
 *
 * A TTRPG-style battle on a square grid: you, your spirit beast and a bonded
 * companion stand against a band of foes across terrain that matters — rock
 * walls that block sight and step, broken ground that slows, spirit-flame that
 * burns, thickets that shelter, and spirit-springs that restore qi. Each unit
 * takes a turn in initiative order to MOVE (range set by your 轻功 movement art)
 * and ACT, and your learned techniques reach across the field: some strike a
 * single square, some a whole blast, some a piercing line.
 *
 * It reuses the existing combat vocabulary wholesale — the SKILLS table, Wu-Xing
 * element math, mastery, statuses, the Dao battle-manifestations, your physique,
 * gear, beast and companion — so everything you have built still bites here.
 */
import * as E from "./engine.js";
import * as D from "./data.js";
import * as C from "./combat.js";
import * as Meta from "./meta.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const GW = 7, GH = 6;                 // grid width / height
const inb = (x, y) => x >= 0 && x < GW && y >= 0 && y < GH;
const key = (x, y) => x + "," + y;
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/* ------------------------------- terrain --------------------------------- */
// pass: can a unit stand here · cost: movement cost to enter · los: does it let
// sight (and ranged arts) through · hazard/cover/qi: the feature's battle effect.
export const TERRAIN = {
  floor:  { pass: true, cost: 1, los: true },
  wall:   { name: "Rock Wall", pass: false, cost: 99, los: false },
  rubble: { name: "Broken Ground", pass: true, cost: 2, los: true },
  flame:  { name: "Spirit-Flame", pass: true, cost: 1, los: true, hazard: 0.06 },
  chasm:  { name: "Chasm", pass: false, cost: 99, los: true },   // impassable, but sight crosses it
  thicket:{ name: "Spirit Thicket", pass: true, cost: 2, los: false, cover: 0.18 },
  spring: { name: "Spirit Spring", pass: true, cost: 1, los: true, qi: 0.18 },
};
const terr = (B, x, y) => TERRAIN[B.cells[y * GW + x]] || TERRAIN.floor;
const passable = (B, x, y) => inb(x, y) && terr(B, x, y).pass;
const unitAt = (B, x, y) => B.units.find(u => u.alive && u.x === x && u.y === y) || null;

// Each kind of fight has its own field. A duel or tournament is a clean ring; a
// boss waits in a pillared arena; the Heavenly Tribulation strikes a storm-blasted
// peak; a demon lairs amid black flame; sect wars are fought over broken siege
// ground; a secret realm twists to its own element; the wilds are the wilds.
function genMap(rng, spec) {
  const map = spec.map || "wilds";
  if (map === "wilds") return genTerrain(rng, spec.danger || 0);
  const cells = new Array(GW * GH).fill("floor");
  const free = (x, y) => y >= 2 && y <= GH - 3;
  const put = (t, n) => { let p = 0; for (let i = 0; i < n * 5 && p < n; i++) { const x = rng.randint(1, GW - 2), y = rng.randint(2, GH - 3); if (free(x, y) && cells[y * GW + x] === "floor") { cells[y * GW + x] = t; p++; } } };
  const d = clampN(spec.danger || 0, 0, 4);
  switch (map) {
    case "ring": break;                                       // a clean duelling ring — pure skill, no terrain
    case "arena": put("wall", 2 + rng.randint(0, 1)); break;  // pillars to circle
    case "tribulation": put("flame", 2 + rng.randint(0, 1)); break;   // lightning-scorched ground
    case "lair": put("wall", 2); put("flame", 1 + rng.randint(0, 1)); break;
    case "battlefield": put("rubble", 3); put("wall", 1 + rng.randint(0, 1)); break;
    case "realm":
      put("wall", 2);
      put(spec.element === "Fire" || spec.element === "Lightning" ? "flame" : spec.element === "Wood" || spec.element === "Earth" ? "thicket" : "flame", 1 + (d > 2 ? 1 : 0));
      if (rng.random() < 0.5) put("spring", 1);
      break;
    default: return genTerrain(rng, d);
  }
  return cells;
}
// Generate a battlefield, its feature density rising with the land's danger.
function genTerrain(rng, danger) {
  const cells = new Array(GW * GH).fill("floor");
  const set = (x, y, t) => { if (inb(x, y)) cells[y * GW + x] = t; };
  const free = (x, y) => y >= 2 && y <= GH - 3;     // keep the spawn rows (top/bottom) clear
  const d = clampN(danger, 0, 4);
  // A scatter of rock walls and broken ground through the middle of the field.
  const features = 3 + Math.round(d * 0.8) + rng.randint(0, 2);
  for (let i = 0; i < features; i++) {
    const x = rng.randint(1, GW - 2), y = rng.randint(2, GH - 3);
    if (!free(x, y)) continue;
    const r = rng.random();
    set(x, y, r < 0.42 ? "wall" : r < 0.72 ? "rubble" : "thicket");
  }
  // Hazards and chasms grow with the danger of the land.
  if (d >= 1 && rng.random() < 0.5 + d * 0.12) { const x = rng.randint(1, GW - 2), y = rng.randint(2, GH - 3); if (free(x, y)) set(x, y, "flame"); }
  if (d >= 2 && rng.random() < 0.4) { const x = rng.randint(1, GW - 2), y = rng.randint(2, GH - 3); if (free(x, y)) set(x, y, rng.random() < 0.5 ? "flame" : "chasm"); }
  // A boon: a spirit spring (and, in the wilds, a sheltering thicket).
  if (rng.random() < 0.5) { const x = rng.randint(1, GW - 2), y = rng.randint(2, GH - 3); if (free(x, y)) set(x, y, "spring"); }
  return cells;
}

/* ------------------------------- units ----------------------------------- */
const statusAtkMult = u => { let m = 1; for (const s of u.statuses) { if (s.type === "empower") m += s.value; if (s.type === "weaken") m -= s.value; } return Math.max(0.4, m); };
const hasStatus = (u, t) => u.statuses.some(s => s.type === t);
const sunderAmt = u => u.statuses.reduce((a, s) => a + (s.type === "sunder" ? s.value : 0), 0);
function addStatus(u, type, turns, value) { u.statuses.push({ type, turns, value }); }

// The player avatar as a grid unit — every existing system (power, physique,
// gear, root attunement, Dao manifestations, 轻功, Dao Heart) folded in via the
// shared stat derivation in combat.playerCombatStats.
function buildPlayerUnit(c, S, startHpFrac) {
  const u = {
    side: "player", name: c.name, ref: c, alive: true, statuses: [], shield: 0,
    hp: S.maxHp * (clampN(startHpFrac ?? clampN((c.hp ?? c.maxHp) / c.maxHp, 0.25, 1), 0.1, 1)), maxHp: S.maxHp,
    qi: S.maxQi, maxQi: S.maxQi,
    atk: S.atk, mitig: S.mitig, crit: S.crit, dodge: S.dodge,
    element: S.element, rootElements: S.rootElements, attune: S.attune, lightAttunement: S.lightAttunement,
    equipLifesteal: S.equipLifesteal, daoPierce: S.daoPierce, weaponExecBonus: S.weaponExecBonus,
    healBonus: S.healBonus, vsDemon: S.vsDemon, burnImmune: S.burnImmune,
    mentalResist: S.mentalResist, daoMods: S.daoMods,
    move: clampN(3 + (E.hopsPerDeed(c) - 1) + Math.round(E.movementDodge(c) * 3), 3, 7) + S.daoMods.moveBonus,
  };
  if (S.daoShieldFrac) u.shield += u.maxHp * S.daoShieldFrac;
  if (S.daoRegen) u.statuses.push({ type: "regen", turns: 99, value: S.daoRegen });
  return u;
}
// Birth command presence (allyBonus) — one multiplier per ally unit, never stacked twice.
const allyCmd = c => (E.allyCommandMult ? E.allyCommandMult(c) : 1);
// The player's spirit beast as a true ally on the field.
function buildBeastUnit(c) {
  if (!(c.beast && c.beast.alive)) return null;
  const bp = E.beastPower(c) || E.basePower(c) * 0.3, bond = c.beast.bond != null ? c.beast.bond : 50;
  const rank = c.beast.rank || 1;
  const bite = rank >= 3 && C.BEAST_BITE[c.beast.element];
  const target = bite ? { type: bite[0], turns: bite[1], value: bite[2], chance: 0.25 } : null;
  const element = c.beast.element;
  return {
    side: "ally", name: c.beast.name, kind: "beast", alive: true, statuses: [], shield: 0,
    hp: bp * 2.2, maxHp: bp * 2.2, qi: 0, maxQi: 0,
    atk: bp * (0.7 + bond / 100 * 0.6) * (E.beastTraitOf(c.beast) === "ferocious" ? 1.3 : 1) * allyCmd(c),
    mitig: 0.1, crit: 0.12, dodge: E.beastTraitOf(c.beast) === "nimble" ? 0.12 : 0.07,
    element: c.beast.element || null, rootElements: c.beast.element ? [c.beast.element] : [], attune: 0.1,
    move: 4, ai: "beast",
    trait: E.beastTraitOf(c.beast),
    kit: {
      basic: { name: "Maul", dmg: 0.5, element, target },
      moves: rank >= 4 && bond >= 70 ? [{ w: 1, m: { name: "Savaging", dmg: 0.9, element, target } }] : [],
    },
  };
}
function buildPuppetUnit(c, player) {
  const puppet = c.puppet;
  if (!puppet || puppet.damaged || (puppet.hp != null && !(puppet.hp > 0))) return null;
  const tier = D.puppetTierAt(puppet.tier) || D.PUPPET_TIERS[0];
  const baseMax = puppet.maxHp > 0 ? puppet.maxHp : Math.max(1, player.maxHp * tier.hpMult);
  const maxHp = Math.max(baseMax, Math.round(player.maxHp * tier.hpMult));
  const frac = puppet.maxHp > 0 ? clampN((puppet.hp ?? puppet.maxHp) / puppet.maxHp, 0, 1) : 1;
  return {
    side: "ally", kind: "puppet", name: puppet.name || tier.name, alive: true, statuses: [], shield: 0,
    hp: Math.max(1, Math.round(maxHp * frac)), maxHp, qi: 0, maxQi: 0,
    atk: (puppet.power ?? player.atk * tier.powerMult) * allyCmd(c), mitig: 0.1, crit: 0.1, dodge: 0.05,
    move: 2, element: "Metal",
    kit: { basic: { name: "Puppet Strike", dmg: 0.55, element: "Metal" } },
  };
}

function buildAvatarUnit(c, player) {
  const avatar = c.soulAvatar;
  if (avatar?.post !== "guard" || (avatar.dormantUntil || 0) > (c.age || 0)
      || !Object.hasOwn(D.AVATAR_BY_KEY, avatar.key)) return null;
  const arch = D.AVATAR_BY_KEY[avatar.key];
  const scale = 1 + ((avatar.tier || 1) - 1) * 0.18;
  const maxHp = player.maxHp * arch.hpMult * scale;
  return {
    side: "ally", kind: "avatar", name: arch.name, element: arch.element, alive: true,
    hp: maxHp, maxHp, atk: player.atk * arch.atkMult * scale * allyCmd(c), shield: 0, statuses: [],
    mitig: 0.1, crit: 0.1, dodge: 0.05, move: 3,
    kit: { basic: { name: "Avatar Strike", dmg: 0.55, element: arch.element } },
  };
}
// A bonded companion / disciple who fights at your side.
function buildCompanionUnit(c, enemyDef) {
  if (enemyDef && enemyDef.tribulation) return null;
  const cand = (c.relationships || []).filter(n => n.alive && n.resides && (n.role === "companion" || n.role === "disciple") && (n.affinity || 0) >= 20)
    .sort((a, b) => (b.affinity || 0) - (a.affinity || 0));
  if (!cand.length) return null;
  const a = cand[0], aff = a.affinity || 50;
  // Charm rallies the companion; birth command (allyBonus) is applied once via allyCommandMult.
  const morale = (1 + (c.charm || 0) / 300) * allyCmd(c);
  const base = E.power(c) * (0.32 + aff / 100 * 0.18) * morale;
  return {
    side: "ally", name: a.name, kind: "companion", alive: true, statuses: [], shield: 0,
    hp: base * 2.4, maxHp: base * 2.4, qi: 30, maxQi: 30,
    atk: base, mitig: 0.1, crit: 0.12, dodge: 0.08,
    element: a.element || null, rootElements: a.element ? [a.element] : [], attune: 0.12,
    move: 4, ai: "companion",
    kit: { support: { name: "Spirit Ward", range: 3, qi: 12, heal: 0.12, shield: 0.10 },
      basic: { name: "Strike", dmg: 0.46, element: a.element }, moves: [{ w: 2, m: { name: "Flurry", dmg: 0.28, hits: 2, element: a.element } }] },
  };
}
// One enemy stat-block (from combat.makeEnemy / makeEnemyFromNpc) → a grid unit.
// Grid encounters may field several foes, so ordinary enemies have less HP
// than their classic duel counterparts.
const GRID_ENEMY_HP_MULT = 2.0;
function buildEnemyUnit(def, daoMods, tribulation) {
  const hp = def.power * (def.hpMult || GRID_ENEMY_HP_MULT);
  const u = {
    side: "enemy", name: def.name, kind: def.kind, alive: true, statuses: [], shield: 0,
    hp, maxHp: hp, qi: 30, maxQi: 30, spiritOwner: def.spiritOwner, daoMods: def.daoMods,
    atk: def.power, mitig: 0.08 + (def.kind === "rogue" ? 0.04 : 0), crit: 0.15, dodge: def.tribulation ? 0 : (def.dodge ?? 0.06),
    element: def.element || null, rootElements: def.element ? [def.element] : [], attune: 0.08,
    move: def.kind === "beast" ? 4 : 3, ai: "enemy", boss: !!def.boss, reward: def.reward || 0,
    kit: C.weaponReadyKit(def.kit || { basic: { name: "Strike", dmg: 0.44 }, moves: [] },
      def.weaponType || D.weaponTypeOf(def.weaponKey) || (def.spiritOwner && E.equippedWeaponType(def.spiritOwner))),
    demonic: def.demonic, aggression: def.aggression, karmic: def.karmic,
    ranged: def.ranged || 0, burnImmune: !!def.burnImmune, phase: 1, ultName: def.ultName, ultElement: def.ultElement, _charging: false,
  };
  if (daoMods.enemyWeaken) addStatus(u, "weaken", 99, clampN(daoMods.enemyWeaken, 0, 0.4));
  if (daoMods.enemyCritDown) u.crit = clampN(u.crit - daoMods.enemyCritDown, 0, 1);
  if (daoMods.enemyBleed && !tribulation) addStatus(u, "bleed", 4, daoMods.enemyBleed);
  return u;
}

/* --------------------------- skill grid-shapes --------------------------- */
// How an art projects onto the grid. Most are derived from the skill's own
// shape (defend/heal = self, multi-hit = a blast, piercing = a line); a handful
// of signature arts get a hand-tuned reach and footprint.
export const GRID_META = {
  talisman: { range: 3, shape: "single" },
  guard: { range: 0, shape: "self" }, vajra_body: { range: 0, shape: "self" }, cloudmist_veil: { range: 0, shape: "self" },
  mirror_parry: { range: 0, shape: "self" }, moon_mirror: { range: 0, shape: "self" },
  strike: { range: 1, shape: "single" }, five_beasts: { push: 1, range: 1, shape: "single" }, frost_lotus: { range: 1, shape: "single" },
  azure_cloud: { range: 2, shape: "single" }, blood_refine: { range: 2, shape: "single" }, tide_palm: { push: 1, range: 2, shape: "single" },
  vajra_fist: { range: 1, shape: "single" }, heaven_palm: { range: 2, shape: "single" },
  samsara_palm: { range: 2, shape: "single" }, flowing_light: { range: 2, shape: "single" }, fiveelem_cycle: { range: 2, shape: "single" },
  spirit_bind: { range: 3, shape: "single" }, soul_reap: { range: 1, shape: "single" }, spiritbeast_primal: { range: 1, shape: "single" },
  sword_rain: { range: 4, shape: "blast", radius: 1 }, azure_formation: { range: 4, shape: "blast", radius: 1 },
  mountain_seal: { push: 2, range: 2, shape: "blast", radius: 1 }, mountain_render: { push: 1, range: 1, shape: "blast", radius: 1 },
  bloodcult_sea: { range: 3, shape: "blast", radius: 1 }, heavensword_myriad: { range: 5, shape: "blast", radius: 2 },
  great_void: { range: 5, shape: "line" }, nine_yang: { range: 3, shape: "line" }, heaven_slash: { push: 2, range: 1, shape: "line", len: 3 },
  thunder_step: { range: 3, shape: "single", dash: true },
};
export function shapeOf(skill) {
  const meta = { ...GRID_META[skill.id], ...GRID_META[skill.tech] };
  const support = ["defend", "heal", "buff"].includes(skill.type);
  const shape = skill.shape ?? meta.shape ?? (support ? "self" : skill.hits > 1 ? "blast" : skill.pierce ? "line" : "single");
  const self = shape === "self";
  const range = skill.range ?? meta.range ?? (self ? 0 : skill.hits > 1 ? 3 : skill.pierce ? 2 : 1);
  const radius = skill.radius ?? meta.radius ?? (shape === "blast" ? 1 : 0);
  const len = skill.len ?? meta.len ?? range;
  return { range, shape, radius, len, dash: !!(skill.dash ?? meta.dash), push: skill.push ?? meta.push ?? 0, self };
}

// Bresenham-ish line of cells from a→b (exclusive of a), stopping at a wall.
function lineCells(B, ax, ay, bx, by, len) {
  const out = []; let x = ax, y = ay;
  if (ax === bx && ay === by) return out;
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay), sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let err = dx - dy, steps = 0;
  while (steps++ < len) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (!inb(x, y)) break;
    out.push([x, y]);
    if (!terr(B, x, y).los) break;        // a wall stops the line
  }
  return out;
}
// Has the caster clear sight to (tx,ty)? Walls and thickets block; chasms don't.
function hasLoS(B, ax, ay, bx, by) {
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay), sx = ax < bx ? 1 : -1, sy = ay < by ? 1 : -1;
  let err = dx - dy, x = ax, y = ay, guard = 0;
  while (guard++ < 40) {
    if (x === bx && y === by) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === bx && y === by) return true;
    if (!inb(x, y) || !terr(B, x, y).los) return false;
  }
  return false;
}
// The cells an art covers, fired from caster at target (tx,ty).
export function targetCells(B, caster, skill, tx, ty) {
  const sh = shapeOf(skill);
  if (sh.shape === "self") return [[caster.x, caster.y]];
  if (sh.shape === "single") return [[tx, ty]];
  if (sh.shape === "blast") { const out = []; for (let dy = -sh.radius; dy <= sh.radius; dy++) for (let dx = -sh.radius; dx <= sh.radius; dx++) { const x = tx + dx, y = ty + dy; if (inb(x, y)) out.push([x, y]); } return out; }
  if (sh.shape === "line") {
    const extendsPastAim = skill.len != null || GRID_META[skill.tech]?.len != null || GRID_META[skill.id]?.len != null;
    const len = extendsPastAim ? sh.len : Math.min(sh.len + (caster.daoMods?.rangeBonus || 0), cheb(caster, { x: tx, y: ty }));
    return lineCells(B, caster.x, caster.y, tx, ty, len);
  }
  return [[tx, ty]];
}

/* --------------------------- movement & reach ---------------------------- */
const hostile = (a, b) => (a.side === "enemy") !== (b.side === "enemy");
// Cells a unit can reach this turn (Dijkstra over terrain cost; blocked by walls,
// chasms and other units). Returns Map "x,y" → cost.
function reachCells(B, u, range, { avoidFlame = false, predecessors } = {}) {
  const domain = B.domain?.key;
  if (u.side === "enemy" && domain === "space") range--;
  if (u.side !== "enemy" && domain === "time") range++;
  if (hasStatus(u, "arraySlow")) range--;
  const dist = new Map(); dist.set(key(u.x, u.y), 0);
  const q = [{ x: u.x, y: u.y, c: 0 }];
  while (q.length) {
    q.sort((a, b) => a.c - b.c);
    const cur = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!passable(B, nx, ny)) continue;
      if (avoidFlame && !u.burnImmune && terr(B, nx, ny).hazard) continue;
      if (unitAt(B, nx, ny)) continue;            // cannot move through the occupied
      const nc = cur.c + terr(B, nx, ny).cost;
      if (nc > range) continue;
      if (dist.has(key(nx, ny)) && dist.get(key(nx, ny)) <= nc) continue;
      dist.set(key(nx, ny), nc); q.push({ x: nx, y: ny, c: nc });
      predecessors?.set(key(nx, ny), cur);
    }
  }
  dist.delete(key(u.x, u.y));
  return dist;
}
export function reachable(B) { const u = B.cur; return u && u.side === "player" ? reachCells(B, u, u.move) : new Map(); }
const artRange = (u, sh) => sh.range + (u.daoMods?.rangeBonus || 0);
function aimOrigin(B, u, sh, x, y) {
  if (!inb(x, y)) return null;
  if (sh.self) return u;
  if (cheb(u, { x, y }) > artRange(u, sh) || !hasLoS(B, u.x, u.y, x, y)) return null;
  return sh.dash ? dashLanding(B, u, x, y, artRange(u, sh)) : u;
}

// Valid target cells for a skill from the player's position (range + sight).
export function skillTargets(B, skill) {
  const u = B.cur, sh = shapeOf(skill), out = [];
  if (!u || u.side !== "player" || B.over) return [];
  if (sh.self) return [key(u.x, u.y)];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (aimOrigin(B, u, sh, x, y)) out.push(key(x, y));
  }
  return out;
}

function dashLanding(B, u, tx, ty, range) {
  if (cheb(u, { x: tx, y: ty }) === 1) return u;
  let closest = null, cost = Infinity;
  for (const [cell, distance] of reachCells(B, u, range)) {
    const [x, y] = cell.split(",").map(Number);
    if (cheb({ x, y }, { x: tx, y: ty }) === 1 && distance < cost) {
      closest = { x, y };
      cost = distance;
    }
  }
  return closest;
}

/* --------------------------- resolving an art ---------------------------- */
const coverDodge = (B, u) => terr(B, u.x, u.y).cover || 0;
const demonFoe = u => u.element === "Dark" || /demon|corpse|blood|ghost|devil|fiend|abyss|wraith/i.test(u.name || "");
const sentenceName = u => u.name.replace(/^the /i, "The ");
function battleEvent(B, type, unit, { fromX = unit.x, fromY = unit.y, amount = 0, element = null, label = "" } = {}) {
  (B.lastEvents ||= []).push({ type, x: unit.x, y: unit.y, fromX, fromY, amount, element, label });
}

function reposition(B, unit, x, y, type, label, lines, path = [{ x, y }]) {
  if (x === unit.x && y === unit.y) return;
  const { x: fromX, y: fromY } = unit;
  let spent = 0;
  for (const cell of path) {
    spent += terr(B, cell.x, cell.y).cost;
    if (type === "move" && hasStatus(unit, "arraySlow") && spent > Math.max(0, unit.move - 1)) break;
    const previous = { x: unit.x, y: unit.y };
    unit.x = cell.x;
    unit.y = cell.y;
    triggerArrays(B, unit, "entry", lines, previous);
    if (unit.hp <= 0 || (type !== "push" && hasStatus(unit, "arrayStun"))) break;
  }
  battleEvent(B, type, unit, { fromX, fromY, label });
}

function isFlanked(B, att, def, actor = att) {
  return cheb(att, def) === 1 && B.units.some(u =>
    u !== actor && u.alive && u.hp > 0 && !hostile(att, u) && cheb(u, def) === 1);
}

function elementalEffect(B, att, def, element) {
  const terrain = B.cells[att.y * GW + att.x];
  const burning = hasStatus(def, "burn");
  const fanned = element === "Fire" && burning;
  const conduit = ["Lightning", "Thunder"].includes(element) && (def.element === "Water" || hasStatus(def, "weaken"));
  const springFed = ["Water", "Ice"].includes(element) && terrain === "spring";
  const rooted = ["Wood", "Earth"].includes(element) && terrain === "thicket";
  const vsBurn = burning ? att.daoMods?.vsBurn || 0 : 0;
  const matchup = C.elementMult(element, def.element);
  const mult = matchup * (1 + vsBurn) * (fanned || conduit || springFed ? 1.15 : rooted ? 1.12 : 1);
  const terrainLabel = conduit ? " (conduit)" : springFed ? " (spring-fed)" : rooted ? " (rooted)" : "";
  const label = (fanned || vsBurn ? " (fanned)" : "") + terrainLabel;
  return { matchup, mult, label };
}

// Trace a push before applying any damage. A flame crossed en route scorches
// once, even if the defender is pushed out of it by the same attack.
function pushPath(B, att, def, steps, occupant = (x, y) => B.units.find(u => u.alive && u.hp > 0 && u.x === x && u.y === y)) {
  let { x, y } = def;
  const dx = Math.sign(x - att.x), dy = Math.sign(y - att.y);
  let collision = null, flame = null;
  const path = [];
  for (let i = 0; i < steps && (dx || dy); i++) {
    const nx = x + dx, ny = y + dy;
    if (!inb(nx, ny) || occupant(nx, ny) || !passable(B, nx, ny)) {
      collision = inb(nx, ny) && B.cells[ny * GW + nx] === "chasm" ? "chasm" : "slam";
      break;
    }
    x = nx;
    y = ny;
    path.push({ x, y });
    if (!def.burnImmune && terr(B, x, y).hazard) flame ||= { x, y };
  }
  return { x, y, collision, flame, path };
}

function applyPush(B, att, def, skill, steps, lines) {
  const { x, y, collision, flame, path } = pushPath(B, att, def, steps);
  reposition(B, def, x, y, "push", skill.name, lines, path);
  if (def.hp <= 0) return;
  const impact = (type, damage, phrase, cell = def, element = skill.element || att.element) => {
    const amount = Math.round(damage);
    def.hp -= amount;
    if (def === B.player && def.hp <= 0) B.fatalBoss = !!att.boss;
    battleEvent(B, type, cell, { fromX: att.x, fromY: att.y, amount, element, label: phrase });
    lines.push(`   ${def.name} ${phrase} for ${amount} damage!`);
  };
  if (flame) {
    impact("scorch", def.maxHp * terr(B, flame.x, flame.y).hazard, "is scorched by spirit-flame", flame, "Fire");
    if (def.hp > 0) addStatus(def, "burn", 3, 0.04);
  }
  if (collision === "slam") {
    impact("slam", att.atk * 0.12, "slams into an obstacle");
    if (def.hp > 0) addStatus(def, "sunder", 2, 0.10);
  } else if (collision === "chasm" && !B.tribulation) {
    impact("brink", att.atk * 0.18, "takes brink-fall damage at the chasm edge");
  }
}

function skillElementEffect(B, att, def, skill) {
  const skEls = Array.isArray(skill?.elements) && skill.elements.length
    ? skill.elements
    : (skill?.element || att.element ? [skill.element || att.element] : []);
  if (skEls.length > 1) {
    const res = skEls.map(e => elementalEffect(B, att, def, e));
    return {
      skEls,
      skEl: skEls[0],
      matchup: res.reduce((s, r) => s + r.matchup, 0) / res.length,
      mult: res.reduce((s, r) => s + r.mult, 0) / res.length,
      label: res.find(r => r.label)?.label || "",
    };
  }
  const skEl = skEls[0] || null;
  return { skEls, skEl, ...elementalEffect(B, att, def, skEl) };
}

// Predict the footprint and positional effects of a landed art without rolling
// damage, changing the board, or consuming qi.
export function previewSkill(B, skill, tx, ty) {
  const actor = B.cur;
  const sh = shapeOf(skill), result = { cells: [], targets: [], self: sh.self };
  if (!actor || B.over) return result;
  const origin = aimOrigin(B, actor, sh, tx, ty);
  if (!sh.self && !origin) return result;
  const att = origin === actor || !origin ? actor : { ...actor, ...origin };
  result.cells = targetCells(B, att, skill, tx, ty);
  if (sh.self) return result;
  const positions = new Map();
  const occupant = (x, y) => B.units.find(u => {
    const at = positions.get(u) || (u === actor ? att : u);
    return u.alive && u.hp > 0 && at.x === x && at.y === y;
  });
  const targets = result.cells.map(([x, y]) => occupant(x, y)).filter(u => u && hostile(att, u));
  for (const unit of targets) {
    const push = sh.push ? pushPath(B, att, unit, sh.push, occupant) : null;
    if (push) positions.set(unit, push);
    const pushHits = [push?.flame ? "flame" : null, push?.collision].filter(Boolean);
    result.targets.push({
      unit, flank: isFlanked(B, att, unit, actor),
      elementMult: skillElementEffect(B, att, unit, skill).mult,
      pushTo: push ? { x: push.x, y: push.y } : null,
      pushHit: push?.collision || (push?.flame ? "flame" : null),
      pushHits,
    });
  }
  return result;
}

function dealHit(B, att, def, skill, lines, spirit) {
  const rng = B.rng;
  const domain = B.domain?.key;
  const ally = att.side !== "enemy";
  const karmicFoe = !ally && (att.demonic || demonFoe(att) || att.aggression >= 0.7);
  let domainAtk = 1;
  if (ally && domain === "sword") domainAtk = 1.22;
  if (!ally && (domain === "dream" || (domain === "karma" && karmicFoe))) domainAtk = 0.82;
  const resonance = skill.karma < 0 ? (att.ref?.karmicAttackResonance || 0) : 0;
  const mm = att.ref ? C.masteryMultiplier(att.ref, skill) : 1;
  const effRes = skillElementEffect(B, att, def, skill);
  const { skEls, skEl, matchup, mult, label } = effRes;
  const { attuned, multiplier: affinityMult } = C.attackAttunement(att, skEls);
  const demonBonus = (att.vsDemon && att.side !== "enemy" && demonFoe(def)) ? (1 + att.vsDemon) : 1;
  let base = att.atk * (skill.dmg || 0) * statusAtkMult(att) * mm * demonBonus * domainAtk * (1 + resonance) * affinityMult;
  const executes = skill.execute && def.hp <= def.maxHp * 0.30;
  if (executes) base *= skill.execute;
  const finishingEdge = att === B.player && def.side === "enemy" && def.hp < def.maxHp * 0.35 && att.weaponExecBonus > 0;
  if (finishingEdge) base *= 1 + att.weaponExecBonus;
  const flank = isFlanked(B, att, def);
  base *= spirit?.multiplier || 1;
  const critBonus = ally && domain === "slaughter" ? 0.18 : 0;
  const dodgeBonus = !ally && domain === "void" ? 0.15 : 0;
  const crit = rng.random() < Math.min(1, (att.crit || 0) + (spirit?.crit || 0) + critBonus);
  base *= mult * (flank ? 1.20 : 1) * (crit ? 2 + (att.daoMods?.critDmg || 0) : 1) * rng.uniform(0.9, 1.1);
  if (rng.random() < clampN((def.dodge || 0) + coverDodge(B, def) + dodgeBonus, 0, 0.85)) {
    lines.push(`${sentenceName(def)} slips aside, evading ${att.name}'s ${skill.name}!`);
    battleEvent(B, "dodge", def, { fromX: att.x, fromY: att.y, element: skEl, label: skill.name });
    C.dreamCounter(def, att, lines);
    return false;
  }
  const effMitig = Math.max(0, (def.mitig || 0) - sunderAmt(def));
  let dmg = base * (1 - effMitig * (1 - clampN((skill.pierce || 0) + (att.daoPierce || 0), 0, 0.9)));
  if (skEls.length && def.rootElements && skEls.some(e => def.rootElements.includes(e))) dmg *= (1 - (def.attune || 0) * 0.5);
  if (ally && domain === "void" && def.shield > 0) {
    const shred = Math.min(def.shield, Math.round(dmg * 0.35));
    def.shield -= shred;
    if (shred) lines.push(`   The Shattered Void shreds ${Math.round(shred)} of ${def.name}'s shield.`);
  }
  if (def.shield > 0) { const a = Math.min(def.shield, dmg); def.shield -= a; dmg -= a; }
  dmg = Math.max(0, Math.round(dmg)); if (!isFinite(dmg)) dmg = 0;    // never let a bad stat make a foe immortal
  def.hp -= dmg;
  if (def === B.player && def.hp <= 0) B.fatalBoss = !!att.boss;
  battleEvent(B, "hit", def, { fromX: att.x, fromY: att.y, amount: dmg, element: skEl, label: skill.name });
  lines.push(`${sentenceName(att)}'s ${skill.name} hits ${def.name} — ${dmg}${crit ? " CRIT" : ""}${attuned ? " (attuned)" : ""}${executes ? " (execute)" : ""}${matchup > 1.05 ? " (advantage)" : matchup < 0.95 ? " (resisted)" : ""}${flank ? " (flanked)" : ""}${label}.`);
  if (finishingEdge) lines.push("   Weapon Intent lends your strike a finishing edge.");
  const domainDrain = ally && ((domain === "slaughter" && hasStatus(def, "bleed")) ? 0.15 : domain === "devour" ? 0.10 : 0);
  const lifeFrac = (skill.lifesteal || 0) + (att.equipLifesteal || 0) + domainDrain;
  if (lifeFrac && dmg > 0) { att.hp = Math.min(att.maxHp, att.hp + dmg * lifeFrac); }
  const cs = def.statuses.find(s => s.type === "counter");
  if (cs && dmg > 0) {
    const refl = Math.round(dmg * cs.value);
    att.hp -= refl;
    if (att === B.player && att.hp <= 0) B.fatalBoss = !!def.boss;
    def.statuses = def.statuses.filter(s => s !== cs);
    lines.push(`   ${def.name} reflects ${refl} back!`);
  }
  if (!ally && domain === "karma" && dmg > 0) {
    domainHit(B, def, att, dmg * 0.12, lines);
  }
  return true;
}
function applyStatusTo(B, att, def, t, lines) {
  if (!t || def.hp <= 0 || (t.type === "burn" && def.burnImmune)) return;
  if (t.chance != null && B.rng.random() >= t.chance) return;
  if (def.side === "player" && (t.type === "stun" || t.type === "weaken") && B.rng.random() < (def.mentalResist || 0)) { lines.push(`   ${def.name}'s dao heart holds — shrugs off the ${t.type}!`); return; }
  addStatus(def, t.type, t.turns + 1, t.value);
  battleEvent(B, "status", def, { fromX: att.x, fromY: att.y, amount: t.value, label: t.type });
  lines.push(`   ${def.name} is afflicted: ${t.type}!`);
}
// Resolve an art used by `att` against the cell (tx,ty).
function resolveArt(B, att, skill, tx, ty, lines) {
  if (skill.qiRestore && att.maxQi) att.qi = Math.min(att.maxQi, att.qi + att.maxQi * skill.qiRestore);
  if (skill.type === "defend") { grantShield(B, att, att.maxHp * skill.shield * (att.ref ? C.masteryMultiplier(att.ref, skill) : 1), skill.name); if (skill.counter) addStatus(att, "counter", 2, skill.counter); if (skill.self) addStatus(att, skill.self.type, skill.self.turns + 1, skill.self.value); lines.push(`${att.name} — ${skill.name}.`); return; }
  if (skill.type === "heal") { const mm = att.ref ? C.masteryMultiplier(att.ref, skill) : 1; const heal = (att.maxHp * skill.heal + (att.ref ? att.ref.soul * 0.6 : 0)) * mm * (1 + (att.healBonus || 0)); restoreHp(B, att, heal, skill.name); if (skill.cleanse) att.statuses = att.statuses.filter(s => !["burn", "bleed", "weaken"].includes(s.type)); lines.push(`${att.name} — ${skill.name}: +${Math.round(heal)} HP.`); return; }
  if (skill.type === "buff") { if (skill.self) addStatus(att, skill.self.type, skill.self.turns + 1, skill.self.value); lines.push(`${att.name} — ${skill.name}.`); return; }
  if (skill.self) addStatus(att, skill.self.type, skill.self.turns + 1, skill.self.value);
  if (skill.karma && att.ref) att.ref.karma = (att.ref.karma ?? 0) + skill.karma;
  const cells = targetCells(B, att, skill, tx, ty);
  const targets = cells.map(([x, y]) => unitAt(B, x, y)).filter(u => u && hostile(att, u));
  const hits = skill.hits || 1, { push } = shapeOf(skill);
  for (const def of targets) {
    let landed = false;
    const owner = att.spiritOwner || att.ref;
    const spirit = C.natalSpiritProc(owner, att, def, "attack", B.rng, lines);
    for (let h = 0; h < hits && def.hp > 0 && att.hp > 0; h++) {
      if (dealHit(B, att, def, skill, lines, spirit)) landed = true;
    }
    applyStatusTo(B, att, def, skill.target, lines);
    applyStatusTo(B, att, def, skill.target2, lines);
    if (landed) {
      C.applyDaoProcs(att, t => applyStatusTo(B, att, def, t, lines));
      if (att.side !== "enemy" && B.domain?.key === "sword" && att.hp > 0 && def.hp > 0) {
        domainHit(B, att, def, att.atk * 0.12, lines);
      }
      const flame = C.flameCombatProc(att.ref, att, def, B.rng, lines);
      if (flame) {
        const { amount, element, label, burn } = flame;
        const from = { fromX: att.x, fromY: att.y, element, label };
        battleEvent(B, "scorch", def, { ...from, amount });
        if (burn) battleEvent(B, "status", def, { ...from, amount: burn });
      }
      if (spirit) {
        lines.push(`✦ ${spirit.label} guides the strike.`);
        battleEvent(B, "status", att, { label: spirit.label });
      }
      const burst = def.hp > 0 && C.natalSpiritProc(owner, att, def, "hit", B.rng, lines);
      if (burst && def === B.player && def.hp <= 0) B.fatalBoss = !!att.boss;
      if (burst) battleEvent(B, burst.type, def,
        { fromX: att.x, fromY: att.y, amount: burst.amount, element: burst.element, label: burst.label });
    }
    if (landed && push && def.hp > 0) applyPush(B, att, def, skill, push, lines);
    if (skill.sunder && def.hp > 0) { addStatus(def, "sunder", skill.sunder.turns + 1, skill.sunder.value); lines.push(`   ${def.name}'s guard is sundered!`); }
  }
  if (!targets.length) lines.push(`${att.name}'s ${skill.name} strikes only empty ground.`);
}

/* ------------------------------ unit turns ------------------------------- */
function tickStart(B, u, lines) {
  const ward = C.natalSpiritProc(u.spiritOwner || u.ref, u, null, "turn", B.rng, lines);
  if (ward) battleEvent(B, ward.type, u, { amount: ward.amount, label: ward.label });
  triggerArrays(B, u, "start", lines);
  if (u.hp <= 0) return false;
  for (const s of u.statuses) {
    if (s.type === "burn" && u.burnImmune) continue;
    if (s.type === "burn" || s.type === "bleed") {
      const amount = Math.round(u.maxHp * s.value);
      u.hp -= amount;
      battleEvent(B, s.type, u, { amount, element: s.element || (s.type === "burn" ? "Fire" : null), label: s.type });
      lines.push(`${u.name} suffers ${amount} ${s.type} damage.`);
    }
    if (s.type === "regen") u.hp = Math.min(u.maxHp, u.hp + u.maxHp * s.value);
  }
  const stunned = u.statuses.some(s => (s.type === "stun" && s.turns > 1) || s.type === "arrayStun");
  for (const s of u.statuses) s.turns--;
  u.statuses = u.statuses.filter(s => s.turns > 0);
  // Standing terrain bites or blesses.
  const t = terr(B, u.x, u.y);
  if (t.hazard && !u.burnImmune) {
    const amount = Math.round(u.maxHp * t.hazard);
    u.hp -= amount;
    battleEvent(B, "scorch", u, { amount, element: "Fire", label: "Spirit-Flame" });
    lines.push(`${u.name} is scorched by spirit-flame for ${amount} damage.`);
  }
  if (t.qi && u.maxQi) { u.qi = Math.min(u.maxQi, u.qi + u.maxQi * t.qi); }
  if (u.maxQi && u.side !== "enemy") u.qi = Math.min(u.maxQi, u.qi + u.maxQi * (0.08 + (u.daoMods?.qiRegen || 0)) + (u.ref ? u.ref.soul * 0.04 : 2));
  return stunned;
}

// ---- enemy / ally AI ----
// Prefer catching several targets and, among equivalent aims, a flank.
function bestAimCell(B, u, skill, foes, actor = u) {
  const sh = shapeOf(skill);
  let best = null;
  for (const f of foes) {
    const origin = aimOrigin(B, u, sh, f.x, f.y);
    if (!origin) continue;
    const cells = targetCells(B, origin, skill, f.x, f.y);
    const targets = cells.map(([x, y]) => unitAt(B, x, y)).filter(t => t && hostile(u, t));
    if (!targets.length) continue;
    const flanks = targets.filter(t => isFlanked(B, origin, t, actor)).length;
    const score = targets.length * 100 + flanks * 20;
    if (!best || score > best.score) best = { x: f.x, y: f.y, origin, score, flanks };
  }
  return best;
}

function positionForAttack(B, u, foes, kit, options) {
  const attacks = kit.map(({ m }) => m).filter(m => !shapeOf(m).self);
  const ranged = attacks.filter(m => shapeOf(m).range > 1 && !shapeOf(m).dash);
  if (options.some(p => !shapeOf(p.m).self) && !ranged.length && u.side !== "ally") return false;
  // Ranged units stay back if they can still land a shot. Melee allies seek a
  // square next to a foe already engaged by someone on their side.
  const score = pos => {
    const distance = Math.min(...foes.map(f => cheb(pos, f)));
    const aimedRanged = ranged.some(m => bestAimCell(B, pos, m, foes, u));
    const flank = u.side === "ally" && foes.some(f => isFlanked(B, pos, f, u));
    const attack = aimedRanged || attacks.some(m => bestAimCell(B, pos, m, foes, u));
    const hazardPen = (!u.burnImmune && terr(B, pos.x, pos.y).hazard) ? 8 : 0;
    if (aimedRanged) return 120 + Math.min(distance, 4) * 4 + coverDodge(B, pos) * 150 - hazardPen;
    if (attack) return 100 + (flank ? 20 : 0) - hazardPen;
    return -Math.min(...foes.map(f => Math.abs(pos.x - f.x) + Math.abs(pos.y - f.y))) - hazardPen;
  };
  const pickBest = cells => {
    let best = u, bestScore = score(u);
    for (const [cell, cost] of cells) {
      const [x, y] = cell.split(",").map(Number);
      const pos = { ...u, x, y };
      const value = score(pos) - cost * 0.1;
      if (value > bestScore) { best = pos; bestScore = value; }
    }
    return best;
  };
  const predecessors = new Map();
  let best = pickBest(reachCells(B, u, u.move, { avoidFlame: !u.burnImmune, predecessors }));
  if (best === u && !u.burnImmune) {
    // If spirit-flame chokes off every safe step, allow crossing it rather than stalling.
    predecessors.clear();
    best = pickBest(reachCells(B, u, u.move, { predecessors }));
  }
  if (best === u) return false;
  const path = [];
  for (let cell = best; cell.x !== u.x || cell.y !== u.y; cell = predecessors.get(key(cell.x, cell.y))) path.push(cell);
  reposition(B, u, best.x, best.y, "move", u.name, B.feed, path.reverse());
  return true;
}

function restoreHp(B, unit, value, label, source = unit) {
  const amount = Math.min(value, unit.maxHp - unit.hp);
  unit.hp += amount;
  battleEvent(B, "heal", unit, { fromX: source.x, fromY: source.y, amount, label });
  return amount;
}

function grantShield(B, unit, amount, label, source = unit) {
  unit.shield += amount;
  battleEvent(B, "shield", unit, { fromX: source.x, fromY: source.y, amount, label });
}

function bossMove(B, u, lines) {
  if (!u.boss || B.tribulation) return null;
  const fraction = u.hp / u.maxHp;
  if (fraction < 0.50 && u.phase === 1) {
    u.phase = 2;
    grantShield(B, u, u.maxHp * 0.22, "Second phase");
    addStatus(u, "empower", 99, 0.18);
    lines.push(`✦ ${sentenceName(u)} sheds all restraint and enters its second phase!`);
  }
  if (u._charging) {
    u._charging = false;
    lines.push(`⚡ ${sentenceName(u)} unleashes ${u.ultName}!`);
    return C.bossUltimate(u);
  }
  if (fraction < 0.30 && !u._enraged) {
    u._enraged = true;
    addStatus(u, "empower", 99, 0.30);
    lines.push(`🔥 ${sentenceName(u)} ENRAGES — its aura erupts!`);
    return false;
  }
  if (u.phase === 2 && u.ultName && B.rng.random() < 0.30) {
    u._charging = true;
    lines.push(`⚡ ${sentenceName(u)} gathers a devastating ${u.ultName} — brace yourself!`);
    return false;
  }
  return null;
}

function aiTurn(B, u, lines) {
  const special = bossMove(B, u, lines);
  if (special === false) return;
  const foes = B.units.filter(t => t.alive && hostile(u, t)).sort((a, b) => cheb(u, a) - cheb(u, b));
  if (!foes.length) return;
  const player = B.player;
  if (u.trait === "vigilant" && player.hp < player.maxHp * 0.60 && B.rng.random() < 0.30) {
    const shield = Math.round(player.maxHp * 0.10);
    grantShield(B, player, shield, "Vigilant guard", u);
    lines.push(`🛡 ${u.name} wheels to guard you (+${shield} shield).`);
  }
  const { basic, moves = [], support } = u.kit;
  if (support && player.hp < player.maxHp * 0.55 && u.qi >= support.qi
    && cheb(u, player) <= support.range && hasLoS(B, u.x, u.y, player.x, player.y)) {
    u.qi -= support.qi;
    const heal = restoreHp(B, player, player.maxHp * support.heal, support.name, u);
    grantShield(B, player, player.maxHp * support.shield, support.name, u);
    lines.push(`${u.name} casts ${support.name} on you (+${Math.round(heal)} HP and +${Math.round(player.maxHp * support.shield)} shield).`);
    return;
  }
  const kit = special ? [{ m: special, w: 1 }] : [
    { m: basic, w: moves.reduce((sum, move) => sum + move.w, 0) || 1 },
    ...moves,
  ];
  const plans = () => kit.flatMap(({ m, w }) => {
    const aim = shapeOf(m).self ? u : bestAimCell(B, u, m, foes);
    const prefersRange = !shapeOf(m).self && !shapeOf(m).dash && cheb(u, aim || u) > 1;
    return aim ? [{ m, w: w * (prefersRange || aim.flanks ? 2 : 1), aim }] : [];
  });
  let options = plans();
  if (positionForAttack(B, u, foes, kit, options)) options = plans();
  if (u.hp <= 0 || hasStatus(u, "arrayStun")) return;
  if (options.length) {
    const { m, aim } = B.rng.choices(options, options.map(p => p.w));
    if (shapeOf(m).dash) reposition(B, u, aim.origin.x, aim.origin.y, "dash", m.name, lines);
    if (u.hp <= 0 || hasStatus(u, "arrayStun")) return;
    resolveArt(B, u, m, aim.x, aim.y, lines);
  } else if (special) {
    lines.push("You slip beyond the ultimate's reach.");
  } else {
    lines.push(u.kind === "tribulation"
      ? "⚡ The tribulation clouds churn closer, crackling with violet fire."
      : `${sentenceName(u)} advances.`);
  }
}

/* ------------------------------- the battle ------------------------------ */
// spec: { enemies:[enemyDef...], danger, title, nonLethal, tribulation }
export function createGridBattle(c, spec, rng) {
  const cells = genMap(rng, spec);
  const B = { cells, rng, units: [], arrays: [], domain: null, domainUsed: false, round: 1, over: false, outcome: null, feed: [], lastEvents: [], opts: spec, ref: c, c, def: spec,
    bloodlineBurstUsed: false, bloodlineBurstTurns: 0,
    swarmUsed: false, forbiddenUsed: false,
    tribulation: !!spec.tribulation, nonLethal: !!spec.nonLethal, noSpoils: !!spec.noSpoils,
    canFlee: !spec.tribulation && spec.canFlee !== false };
  const stats = C.playerCombatStats(c);
  const player = buildPlayerUnit(c, stats, spec.startHpFrac); B.units.push(player); B.player = player;
  const shieldPct = Number.isFinite(spec.startShieldPct) ? clampN(spec.startShieldPct, 0, 1) : 0;
  if (shieldPct > 0) player.shield += player.maxHp * shieldPct;
  // Honour duels, tournaments and the lone Tribulation are fought without allies.
  if (!spec.noAllies && !spec.tribulation) {
    const puppet = buildPuppetUnit(c, player);
    if (puppet) B.units.push(puppet);
    const beast = buildBeastUnit(c);
    if (beast) {
      B.units.push(beast);
      if (beast.trait === "nimble") player.dodge += 0.05;
    }
    const comp = buildCompanionUnit(c, spec); if (comp) B.units.push(comp);
    const avatar = !spec.solo && buildAvatarUnit(c, player);
    if (avatar) B.units.push(avatar);
  }
  const grotto = D.GROTTO_BY_TIER[c.grotto?.tier];
  for (const def of spec.enemies) {
    const enemy = buildEnemyUnit(def, stats.daoMods, B.tribulation);
    if (grotto) enemy.atk *= Math.max(0.65, 1 - grotto.suppressPct);
    B.units.push(enemy);
  }
  if (grotto) {
    B.grottoSuppressed = grotto.suppressPct;
    B.feed.push(`The weight of your ${grotto.name} suppresses enemy attack by ${Math.round(grotto.suppressPct * 100)}%.`);
  }
  let companion, resonance = 0;
  for (const npc of c.relationships ?? []) {
    if (!npc.alive || !(npc.married || npc.role === "companion")) continue;
    const record = c.dualCultResonance?.[npc.nid ?? npc.id ?? npc.name];
    const level = typeof record === "number" ? record : (record?.rank ?? record?.level ?? 0);
    if (level >= 3 && level > resonance) {
      companion = npc;
      resonance = level;
    }
  }
  if (companion) {
    const shield = Math.round(player.maxHp * clampN(0.08 + (resonance - 3) * 0.035, 0.08, 0.15));
    player.shield += shield;
    // The player starts at full Qi, so the resonance also expands the battle pool.
    player.maxQi += 15;
    player.qi += 15;
    B.feed.push(`Your Dao Companion Resonance with ${companion.name} grants ${shield} shield and 15 Qi.`);
  }
  // Place allies along the bottom edge, foes along the top, on open ground.
  const placeRow = (list, ys) => {
    let i = 0;
    const xs = []; for (let x = 0; x < GW; x++) xs.push(x);
    // spread out across the row, centred
    const order = xs.sort((a, b) => Math.abs(a - (GW - 1) / 2) - Math.abs(b - (GW - 1) / 2));
    for (const u of list) {
      let placed = false;
      for (const y of ys) { for (const x of order) { if (passable(B, x, y) && !unitAt(B, x, y)) { u.x = x; u.y = y; placed = true; break; } } if (placed) break; }
      if (!placed) { u.x = i % GW; u.y = ys[0]; }
      i++;
    }
  };
  placeRow(B.units.filter(u => u.side !== "enemy"), [GH - 1, GH - 2]);
  placeRow(B.units.filter(u => u.side === "enemy"), [0, 1]);
  // Initiative: 轻功/realm/luck quicken you; fixed for the battle.
  const speed = u => (u.side === "player" ? (c.realm * 2 + (c.luck || 0) / 10 + u.move * 3 + (u.daoMods?.initBonus || 0)) : (u.move * 3 + (u.boss ? 4 : 0)));
  B.units.sort((a, b) => speed(b) - speed(a) || Number(b === player) - Number(a === player));
  B.order = B.units.slice();
  B.idx = -1;
  B.cur = null;
  return B;
}
function livingEnemies(B) { return B.units.filter(u => u.alive && u.hp > 0 && u.side === "enemy"); }
function checkOver(B) {
  if (B.player.hp <= 0) {
    if (B.nonLethal) { B.player.hp = 1; B.player.alive = true; B.over = true; B.outcome = "yield"; }   // a spar/trial ends in a yield, not a death
    else { B.player.alive = false; B.over = true; B.outcome = "lose"; }
  } else if (!livingEnemies(B).length) { B.over = true; B.outcome = "win"; }
  return B.over;
}
// Advance the initiative queue, auto-running AI turns, until it is the player's
// turn (returns {await:true}) or the battle ends (returns {over:true}).
export function advance(B) {
  if (B.over) return { over: true };
  let guard = 0;
  while (guard++ < 400) {
    B.idx++;
    if (B.idx >= B.order.length) {
      B.arrays = (B.arrays || []).filter(array => --array.turns > 0);
      if (B.bloodlineBurstTurns > 0 && --B.bloodlineBurstTurns === 0) {
        const burst = B.player.statuses.find(status => status.bloodlineBurst);
        if (burst) {
          B.player.move -= burst.speed;
          B.player.statuses = B.player.statuses.filter(status => status !== burst);
        }
      }
      B.idx = -1; B.round++;
      if (B.domain) {
        if (B.domain.skipNextRoundPulse) {
          B.domain.skipNextRoundPulse = false;
        } else {
          if (--B.domain.turns <= 0) {
            B.feed.push(`The ${B.domain.name} fades.`);
            B.domain = null;
          }
          if (B.domain && B.round <= 30) {
            pulseDomain(B, B.feed);
            markFallen(B, B.feed);
            if (checkOver(B)) return { over: true };
          }
        }
      }
      B.order = B.units.filter(u => u.alive);
      if (B.tribulation) for (const u of B.units) if (u.alive && u.side === "enemy") addStatus(u, "empower", 99, 0.06);   // the heavens' wrath mounts
      if (B.round > 30) {   // a battle cannot drag forever — terrain stalemates end in a withdrawal
        B.over = true;
        B.outcome = B.player.hp <= 0 ? "lose" : B.tribulation ? "win" : "flee";
        B.feed.push(B.tribulation
          ? "⚡ You endure the last bolt. The tribulation clouds tear open and scatter into clear sky!"
          : "The battle grinds to a stalemate across the broken ground. You disengage from the field.");
        return { over: true };
      }
      continue;
    }
    const u = B.order[B.idx];
    if (!u || !u.alive) continue;
    B.cur = u;
    const stunned = tickStart(B, u, B.feed);
    markFallen(B, B.feed);
    if (checkOver(B)) return { over: true };
    if (!u.alive) continue;
    if (stunned) {
      u.acted = true;
      B.feed.push(`${sentenceName(u)} is held fast and cannot act.`);
      finishUnitTurn(B, u);
      if (B.over) return { over: true };
      continue;
    }
    if (u.side === "player") {
      u.moved = false;
      u.acted = false;
      return { await: true, unit: u };
    }
    aiTurn(B, u, B.feed);
    finishUnitTurn(B, u);
    if (B.over) return { over: true };
  }
  return { over: B.over };
}
function finishUnitTurn(B, unit) {
  if (unit.hp > 0) triggerArrays(B, unit, "end", B.feed);
  // An entry stun stops this action immediately. An end-of-turn stun survives
  // until the target's next start, where normal upkeep consumes it.
  for (const status of unit.statuses) {
    if (status.type === "arrayStun" && status.source === "entry") status.turns = 0;
  }
  unit.statuses = unit.statuses.filter(status => status.turns > 0);
  markFallen(B, B.feed);
  checkOver(B);
}

function markFallen(B, lines) {
  for (const u of B.units) {
    if (!u.alive || u.hp > 0 || (u === B.player && B.nonLethal)) continue;
    u.alive = false;
    lines.push(u.kind === "tribulation" ? "⚡ The tribulation clouds tear open and scatter into clear sky!"
      : u.side === "enemy" ? `✦ ${sentenceName(u)} falls!` : `☠ ${u.name} is struck down!`);
  }
}

// ---- player actions ----
const activePlayer = B => !B.over && B.cur === B.player && B.player.alive
  && !B.player.acted && !hasStatus(B.player, "stun");
function arrayCharge(c, arrayKey) {
  return c.battleArrays?.[arrayKey] || 0;
}

export function availableBattleArrays(c) {
  return D.BATTLE_ARRAYS.filter(array =>
    arrayCharge(c, array.key) > 0 || (c.arraySkill || 0) >= array.minSkill + 20);
}

export function arrayTargets(B, arrayKey) {
  const array = availableBattleArrays(B.ref).find(a => a.key === arrayKey);
  if (!activePlayer(B) || !array || B.player.qi < array.qiCost) return [];
  const targets = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (passable(B, x, y) && cheb(B.player, { x, y }) <= array.range) targets.push(key(x, y));
  }
  return targets;
}

export function previewArray(B, arrayKey, tx, ty) {
  if (!Number.isInteger(tx) || !Number.isInteger(ty) || !arrayTargets(B, arrayKey).includes(key(tx, ty))) return { cells: [], targets: [] };
  const array = D.BATTLE_ARRAY_BY_KEY[arrayKey], cells = [];
  for (let y = Math.max(0, ty - array.radius); y <= Math.min(GH - 1, ty + array.radius); y++) {
    for (let x = Math.max(0, tx - array.radius); x <= Math.min(GW - 1, tx + array.radius); x++) cells.push([x, y]);
  }
  const targets = cells.map(([x, y]) => unitAt(B, x, y)).filter(u => u &&
    (array.kind === "sanctuary" ? !hostile(B.player, u) : hostile(B.player, u)));
  return { cells, targets };
}

const containsCell = (array, x, y) => array.cells.some(([ax, ay]) => ax === x && ay === y);

export function arrayAtCell(B, x, y) {
  return (B.arrays || []).find(array => containsCell(array, x, y)) || null;
}

export function playerArray(B, arrayKey, tx, ty) {
  const { cells } = previewArray(B, arrayKey, tx, ty);
  if (!cells.length) return { lines: ["You cannot deploy that array on this cell."] };
  B.lastEvents = [];
  const { name, cn, element, kind, duration, qiCost } = D.BATTLE_ARRAY_BY_KEY[arrayKey];
  const c = B.ref, u = B.player;
  if (arrayCharge(c, arrayKey) > 0) c.battleArrays[arrayKey]--;
  u.qi -= qiCost;
  const array = { id: `${B.round}:${arrayKey}`, key: arrayKey, name, cn, element, kind, side: u.side,
    cx: tx, cy: ty, cells, turns: duration, power: u.atk * (1 + (c.arraySkill || 0) / 100) };
  (B.arrays ||= []).push(array);
  battleEvent(B, "status", { x: tx, y: ty }, { fromX: u.x, fromY: u.y, element, label: name });
  return advanceAfterPlayerAction(B, [`✦ You deploy the ${name} (${cn}).`]);
}

function advanceAfterPlayerAction(B, lines) {
  const previousFeedLength = B.feed.length;
  completePlayerAction(B, lines);
  if (!B.over) finishUnitTurn(B, B.player);
  const result = advance(B);
  return { ...result, lines: B.feed.slice(previousFeedLength) };
}

export function availableDaoDomains(c) {
  if (!(c.realm >= 5)) return [];
  return (c.daos || []).map(dao => D.DAO_DOMAINS[dao])
    .filter(domain => domain?.qiCost && (E.daoTierOf?.(c, domain.key) ?? c.daoLevels?.[domain.key] ?? 1) >= 3);
}

export function playerDomain(B, daoKey) {
  const domain = availableDaoDomains(B.ref).find(entry => entry.key === daoKey);
  const player = B.player;
  if (!activePlayer(B) || B.domainUsed || !domain || player.qi < domain.qiCost) {
    return { lines: ["You cannot unleash that Dao Domain now."] };
  }
  const { key, name, cn, element, duration, qiCost } = domain;
  B.lastEvents = [];
  B.domain = { key, name, cn, element, side: player.side, turns: duration, ownerName: player.name, skipNextRoundPulse: true };
  B.domainUsed = true;
  player.qi -= qiCost;
  battleEvent(B, "status", player, { element, label: name });
  const lines = [`✦ Your Dao unfurls across the battlefield — ${name} (${cn}).`];
  const achievement = Meta.unlock?.("domain_lord");
  if (achievement) lines.push(`✦ Achievement unlocked — ${achievement[1]}.`);
  pulseDomain(B, lines);
  return { domain, ...advanceAfterPlayerAction(B, lines) };
}

function domainHit(B, source, target, damage, lines) {
  const { name, element } = B.domain;
  const amount = Math.max(1, Math.round(damage));
  target.hp -= amount;
  battleEvent(B, "hit", target, { fromX: source.x, fromY: source.y, amount, element, label: name });
  lines.push(`   The ${name} strikes ${target.name} for ${amount} damage.`);
}

function pulseDomain(B, lines) {
  const { key, name } = B.domain;
  const player = B.player;
  let devoured = 0;
  for (const unit of B.units) {
    if (!unit.alive || unit.hp <= 0) continue;
    if (unit.side === "enemy") {
      if (key === "flame" && !unit.burnImmune) domainHit(B, player, unit, player.atk * 0.12, lines);
      if (key === "thunder") {
        domainHit(B, player, unit, player.atk * 0.10, lines);
        applyStatusTo(B, player, unit, { type: "stun", turns: 1, value: 0, chance: 0.25 }, lines);
      }
      if (key === "devour") {
        const drain = Math.max(1, Math.round(player.atk * 0.08));
        domainHit(B, player, unit, drain, lines);
        devoured += drain;
      }
    } else if (key === "body" && unit === player) {
      if (unit.hp < unit.maxHp) restoreHp(B, unit, unit.maxHp * 0.05, name, player);
      const shield = unit.maxHp * 0.08 - unit.shield;
      if (shield > 0) grantShield(B, unit, shield, name, player);
    } else if (key === "vitality") {
      if (unit.hp < unit.maxHp) restoreHp(B, unit, unit.maxHp * 0.08, name, player);
      unit.statuses = unit.statuses.filter(status => status.type !== "burn" && status.type !== "bleed");
    } else if (key === "space") {
      const shield = unit.maxHp * 0.10 - unit.shield;
      if (shield > 0) grantShield(B, unit, shield, name, player);
    } else if (key === "time" || (key === "dream" && unit === player)) {
      if (unit.maxQi) unit.qi = Math.min(unit.maxQi, unit.qi + unit.maxQi * 0.08);
    }
  }
  if (key === "devour" && devoured > 0 && player.alive && player.hp > 0) {
    if (player.hp < player.maxHp) restoreHp(B, player, devoured * 0.4, name, player);
    if (player.maxQi) player.qi = Math.min(player.maxQi, player.qi + player.maxQi * 0.06);
  }
}

function triggerArrays(B, unit, phase, lines, previous) {
  for (const array of B.arrays || []) {
    if (unit.hp <= 0 || !containsCell(array, unit.x, unit.y)) continue;
    const enemy = hostile(array, unit);
    const source = { x: array.cx, y: array.cy };
    if (phase === "entry" && (!enemy || containsCell(array, previous.x, previous.y))) continue;
    if (phase !== "entry" && phase !== (array.kind === "damage" ? "end" : "start")) continue;
    if (array.kind === "sanctuary") {
      if (enemy) continue;
      const hp = restoreHp(B, unit, unit.maxHp * 0.10, array.name, source);
      const shield = unit.maxHp * 0.08;
      grantShield(B, unit, shield, array.name, source);
      lines.push(`✦ ${array.name} shelters ${unit.name} (+${Math.round(hp)} HP, +${Math.round(shield)} shield).`);
      continue;
    }
    if (!enemy) continue;
    const scale = array.kind === "damage" ? 0.22 : array.kind === "trap" ? 0.12 : 0.15;
    const raw = Math.max(1, Math.round(array.power * scale * C.elementMult(array.element, unit.element)
      * (1 - Math.max(0, unit.mitig - sunderAmt(unit)))));
    const absorbed = Math.min(unit.shield, raw);
    unit.shield -= absorbed;
    const amount = raw - absorbed;
    unit.hp -= amount;
    battleEvent(B, "hit", unit,
      { fromX: source.x, fromY: source.y, amount, element: array.element, label: array.name });
    lines.push(`✦ ${array.name} strikes ${unit.name} for ${amount} ${array.element} damage.`);
    if (unit.hp <= 0) continue;
    if (array.kind === "trap") {
      refreshArrayStatus(unit, array, "arraySlow", 2, 1);
      refreshArrayStatus(unit, array, "sunder", 2, 0.12);
    } else if (array.kind === "damage" && B.rng.random() < 0.30) {
      const status = refreshArrayStatus(unit, array, "arrayStun", 1, 0);
      status.source = phase;
      battleEvent(B, "status", unit, { fromX: source.x, fromY: source.y, label: "stun" });
      lines.push(`   ${unit.name} is stunned by the thunder net!`);
    } else if (array.kind === "drain") {
      refreshArrayStatus(unit, array, "bleed", 2, 0.04);
      refreshArrayStatus(unit, array, "weaken", 2, 0.12);
      const caster = B.player;
      const qi = Math.min(unit.qi || 0, caster.maxQi - caster.qi, 6);
      if (qi > 0 && caster.hp > 0) {
        unit.qi -= qi; caster.qi += qi;
        lines.push(`   The seal returns ${Math.round(qi)} qi to ${caster.name}.`);
      }
    }
  }
}

function refreshArrayStatus(unit, array, type, turns, value) {
  let status = unit.statuses.find(s => s.type === type && s.arrayKey === array.key);
  if (status) status.turns = Math.max(status.turns, turns);
  else {
    status = { type, turns, value, arrayKey: array.key };
    unit.statuses.push(status);
  }
  return status;
}

export function playerMove(B, x, y) {
  const u = B.cur;
  if (!activePlayer(B) || u.moved || !reachCells(B, u, u.move).has(key(x, y))) return false;
  u.x = x; u.y = y; u.moved = true;
  return true;
}
export function playerSkills(c) { return C.playerSkills(c); }

export function canBloodlineBurst(B) {
  return !B.over && B.cur?.side === "player" && B.player?.hp > 1 && !B.bloodlineBurstUsed
    && (B.c?.bloodline?.rank ?? 0) >= 1
    && Object.hasOwn(D.BLOODLINE_BY_KEY, B.c?.bloodline?.key);
}

export function playerBloodlineBurst(B) {
  if (!canBloodlineBurst(B)) return { lines: [] };
  const u = B.player, bl = D.BLOODLINE_BY_KEY[B.c?.bloodline?.key];
  B.bloodlineBurstUsed = true;
  B.bloodlineBurstTurns = 2;
  u.hp -= Math.min(u.hp - 1, Math.max(1, Math.round(u.maxHp * bl.burstHpCost)));
  u.shield += Math.round(u.maxHp * bl.burstShield);
  u.move += bl.burstSpeed;
  u.statuses.push({ type: "empower", turns: 3, value: bl.burstAtk, bloodlineBurst: true, speed: bl.burstSpeed });
  const lines = [`Your ancestral blood sings through your meridians — ${bl.burstName}!`];
  B.feed.push(...lines);
  B.lastEvents = [{ kind: "bloodline_burst", x: u.x, y: u.y, element: bl.element, label: bl.burstName }];
  return { lines };
}

function completePlayerAction(B, lines) {
  B.player.acted = true;
  markFallen(B, lines);
  if (!B.over) checkOver(B);
  B.feed.push(...lines);
  return { lines };
}

function battleEnemyTarget(B, tx, ty) {
  const enemies = livingEnemies(B);
  if (tx != null && ty != null) return enemies.find(u => key(u.x, u.y) === key(tx, ty));
  return enemies.sort((a, b) => cheb(B.player, a) - cheb(B.player, b))[0];
}

export function canSwarmStrike(B) {
  return !B.over && B.cur?.side === "player" && !B.swarmUsed && !!C.activeSpiritInsect(B.c);
}

export function playerSwarmStrike(B, tx, ty) {
  B.lastEvents = [];
  if (!canSwarmStrike(B)) return { lines: [] };
  const target = battleEnemyTarget(B, tx, ty);
  if (!target) return { lines: [] };
  B.swarmUsed = true;
  const { spec: ins, rank } = C.activeSpiritInsect(B.c);
  const player = B.player;
  const lines = [];
  if (ins.shieldShred && target.shield > 0) {
    const shred = target.shield * ins.shieldShred;
    target.shield -= shred;
    lines.push(`   ${ins.name} shred ${Math.round(shred)} of ${target.name}'s shield.`);
  }
  const landed = dealHit(B, player, target, {
    name: ins.name, element: ins.element, dmg: ins.dmgMult * (1 + (rank - 1) * 0.22),
  }, lines);
  if (landed && ins.stunChance) {
    applyStatusTo(B, player, target, { type: "stun", turns: 1, value: 0, chance: ins.stunChance }, lines);
  }
  if (ins.role === "ward") grantShield(B, player, player.maxHp * 0.20, ins.name);
  B.lastEvents.push({ kind: "swarm_strike", x: target.x, y: target.y, label: ins.name });
  markFallen(B, lines);
  checkOver(B);
  B.feed.push(...lines);
  return { lines };
}

export function availableForbiddenArts(B) {
  if (B.over || B.cur?.side !== "player" || B.forbiddenUsed) return [];
  const c = B.c;
  const maxAge = c?.maxAge ?? c?.lifespan ?? 80;
  return D.FORBIDDEN_ARTS.filter(art => c?.forbiddenArts?.includes(art.key)
    && (art.kind !== "escape" || B.canFlee)
    && (art.lifeCost === 0 || maxAge - (c.age || 0) > art.lifeCost));
}

export function forbiddenArtTargets(B, artKey) {
  if (!activePlayer(B)) return [];
  const art = availableForbiddenArts(B).find(entry => entry.key === artKey);
  if (!art) return [];
  if (art.kind === "drain" || art.kind === "nuke") return livingEnemies(B).map(u => key(u.x, u.y));
  return [key(B.player.x, B.player.y)];
}

function cleanseDebuffs(unit) {
  const debuffs = ["burn", "bleed", "weaken", "sunder", "stun", "arraySlow", "arrayStun"];
  unit.statuses = unit.statuses.filter(status => !debuffs.includes(status.type));
}

export function playerForbiddenArt(B, artKey, tx, ty) {
  B.lastEvents = [];
  if (!activePlayer(B)) return { lines: [] };
  const art = availableForbiddenArts(B).find(entry => entry.key === artKey);
  if (!art) return { lines: [] };
  const needsTarget = art.kind === "drain" || art.kind === "nuke";
  const target = needsTarget ? battleEnemyTarget(B, tx, ty) : null;
  if (needsTarget && !target) return { lines: [] };

  B.forbiddenUsed = true;
  const c = B.c, player = B.player;
  if (E.applyForbiddenCost) E.applyForbiddenCost?.(c, artKey);
  else {
    c.lifespan = Math.max(c.age + 1, (c.lifespan || 80) - art.lifeCost);
    c.heartDemonHaze = Math.min(100, (c.heartDemonHaze || 0) + art.hazeCost);
  }
  const lines = [`You unleash ${art.name}!`];
  switch (art.kind) {
    case "escape": escapeField(B, lines); break;
    case "buff":
      addStatus(player, "empower", 4, art.dmgMult);
      grantShield(B, player, player.maxHp * 0.40, art.name);
      break;
    case "aegis":
      grantShield(B, player, player.maxHp * 0.70, art.name);
      cleanseDebuffs(player);
      break;
    case "drain":
      dealHit(B, player, target, { name: art.name, dmg: art.dmgMult, element: "Dark", lifesteal: 0.45 }, lines);
      break;
    case "nuke":
      dealHit(B, player, target, { name: art.name, dmg: art.dmgMult, element: "Void", pierce: 0.9 }, lines);
      break;
  }
  return completePlayerAction(B, lines);
}

export function availableImmortalTalismans(c) {
  return D.IMMORTAL_TALISMANS.filter(t => (c?.immortalTalismans?.[t.key] || 0) > 0);
}

export function immortalTalismanTargets(B, talismanKey) {
  if (!activePlayer(B)) return [];
  const talisman = availableImmortalTalismans(B.c).find(t => t.key === talismanKey);
  if (!talisman) return [];
  if (talisman.kind === "strike") return livingEnemies(B).map(u => key(u.x, u.y));
  if (talisman.kind === "aegis") return [key(B.player.x, B.player.y)];
  const targets = [];
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      if (talisman.kind === "aoe" || (passable(B, x, y) && !unitAt(B, x, y))) targets.push(key(x, y));
    }
  }
  return targets;
}

export function playerImmortalTalisman(B, talismanKey, tx, ty) {
  B.lastEvents = [];
  const targets = immortalTalismanTargets(B, talismanKey);
  if (!targets.length) return { lines: [] };
  const t = D.IMMORTAL_TALISMAN_BY_KEY[talismanKey], player = B.player;
  if (t.kind !== "aegis" && !targets.includes(key(tx, ty))) return { lines: [] };
  B.c.immortalTalismans[talismanKey]--;
  const lines = [`You loose the ${t.name}!`];
  const skill = { name: t.name, dmg: t.dmg, element: t.element };
  switch (t.kind) {
    case "aoe":
      for (const foe of livingEnemies(B).filter(u => cheb(u, { x: tx, y: ty }) <= 1)) {
        dealHit(B, player, foe, skill, lines);
      }
      break;
    case "teleport":
      reposition(B, player, Number(tx), Number(ty), "teleport", t.name, lines);
      player.moved = true;
      break;
    case "strike": {
      const foe = battleEnemyTarget(B, tx, ty);
      if (dealHit(B, player, foe, skill, lines)) {
        applyStatusTo(B, player, foe, { type: "stun", turns: t.stun, value: 0 }, lines);
      }
      break;
    }
    case "aegis":
      grantShield(B, player, player.maxHp * t.shield, t.name);
      cleanseDebuffs(player);
      break;
  }
  return completePlayerAction(B, lines);
}

// Use an art; tx,ty are ignored for self arts.
export function playerAct(B, skill, tx, ty) {
  B.lastEvents = [];
  if (!activePlayer(B) || !skill?.id) return { lines: [] };
  const u = B.player;
  if (B.c && C.skillWeaponBlocked(B.c, skill)) return { lines: [`${C.weaponReqLabel(skill)} to wield ${skill.name}.`] };
  if (!shapeOf(skill).self && !skillTargets(B, skill).includes(key(tx, ty))) return { lines: ["That cell is out of reach."] };
  const lines = [];
  if (u.qi < (skill.qi || 0)) {
    if (!skillTargets(B, C.SKILLS.strike).includes(key(tx, ty)) || !unitAt(B, tx, ty)
        || !hostile(u, unitAt(B, tx, ty))) return { lines: ["Not enough qi for that art."] };
    lines.push("Not enough qi — you fall back on a basic strike.");
    skill = C.SKILLS.strike;
  }
  const shape = shapeOf(skill);
  if (shape.dash) {
    const landing = aimOrigin(B, u, shape, tx, ty);
    if (!landing) return { lines: ["There is nowhere to land."] };
    reposition(B, u, landing.x, landing.y, "dash", skill.name, lines);
    u.moved = true;
  }
  u.qi -= skill.qi || 0;
  resolveArt(B, u, skill, tx, ty, lines);
  if (skill.tech) {
    const mastery = u.ref.mastery ||= {};
    const before = D.masteryRank(mastery[skill.tech] || 0)[0];
    mastery[skill.tech] = (mastery[skill.tech] || 0) + B.rng.randint(2, 4);
    const after = D.masteryRank(mastery[skill.tech])[0];
    if (after !== before) lines.push(`   ✦ Your ${skill.name} deepens to ${after}!`);
  }
  return completePlayerAction(B, lines);
}
export function playerPill(B) {
  B.lastEvents = [];
  if (!activePlayer(B)) return { lines: [] };
  const u = B.player, c = u.ref;
  if (!(E.consumePill ? E.consumePill(c, "heal") : (c.healingPills > 0 && (c.healingPills--, true)))) return { lines: ["No healing pills."] };
  restoreHp(B, u, u.maxHp * 0.4, "Spirit Healing Pill");
  return completePlayerAction(B, ["💊 You swallow a Spirit Healing Pill (+40% HP)."]);
}
export function talismanTargets(B, id) {
  const t = Object.hasOwn(D.TALISMANS, id) ? D.TALISMANS[id] : null;
  if (!activePlayer(B) || !t || !(B.ref.talismans?.[id] > 0) || (t.kind === "escape" && !B.canFlee)) return [];
  const u = B.player;
  if (t.kind !== "attack" && t.kind !== "bind") return [key(u.x, u.y)];
  const cells = new Set(skillTargets(B, { id: "talisman" }));
  return livingEnemies(B).map(foe => key(foe.x, foe.y)).filter(cell => cells.has(cell));
}
export function playerTalisman(B, id, tx, ty) {
  B.lastEvents = [];
  const targets = talismanTargets(B, id);
  if (!targets.length) return { lines: [] };
  const t = D.TALISMANS[id], u = B.player;
  if ((t.kind === "attack" || t.kind === "bind") && !targets.includes(key(tx, ty))) {
    return { lines: ["No foe is within reach of the talisman."] };
  }
  B.ref.talismans[id]--;
  const lines = [`🧧 You loose the ${t.name}!`];
  switch (t.kind) {
    case "attack":
      resolveArt(B, u, { id: "talisman", name: t.name, dmg: t.value, element: t.element,
        target: id === "frost" ? { type: "stun", turns: 1, value: 0, chance: 0.4 } : null }, tx, ty, lines);
      break;
    case "bind": {
      const target = unitAt(B, tx, ty);
      addStatus(target, "stun", t.value + 1, 0);
      battleEvent(B, "status", target, { fromX: u.x, fromY: u.y, label: "stun" });
      break;
    }
    case "shield": grantShield(B, u, u.maxHp * t.value, t.name); break;
    case "heal": restoreHp(B, u, u.maxHp * t.value, t.name); break;
    case "escape": escapeField(B, lines); break;
  }
  return completePlayerAction(B, lines);
}
function escapeField(B, lines) {
  B.over = true; B.outcome = "flee";
  if (!B.nonLethal && !B.vowBroken && B.c?.vows?.some(v => (typeof v === "string" ? v : v?.key) === "unbroken_blade")) {
    B.vowBroken = "unbroken_blade";
    lines.push("Fleeing the field shatters your Vow of the Unbroken Blade.");
  }
}
export function playerWithdraw(B) {
  B.lastEvents = [];
  if (!activePlayer(B) || !B.canFlee) return { fled: false };
  const u = B.player, c = u.ref;
  const lines = [];
  if (!B.nonLethal && !B.vowBroken && B.c?.vows?.some(v => (typeof v === "string" ? v : v?.key) === "unbroken_blade")) {
    B.vowBroken = "unbroken_blade";
    lines.push("Turning to retreat shatters your Vow of the Unbroken Blade.");
  }
  const edge = u.x === 0 || u.x === GW - 1 || u.y === GH - 1;
  const chance = clampN(0.35 + (c.luck || 0) / 250 + (edge ? 0.25 : 0), 0.1, 0.9);
  if (B.rng.random() < chance) {
    B.over = true; B.outcome = "flee";
    completePlayerAction(B, [...lines, "🏃 You break from the line and escape the field."]);
    return { fled: true };
  }
  completePlayerAction(B, [...lines, "🏃 You fail to slip away — the foe presses in!"]);
  return { fled: false };
}
// End the player's turn and run the queue until the next player turn or the end.
export function endPlayerTurn(B) {
  B.lastEvents = [];
  if (!B.over && B.cur === B.player) finishUnitTurn(B, B.player);
  return advance(B);
}

/* --------------------------- resolve the outcome ------------------------- */
export function finishGridBattle(B) {
  const c = B.ref, rng = B.rng, lines = [];
  const frac = clampN(B.player.hp / B.player.maxHp, 0, 1);
  const slain = B.units.filter(u => u.side === "enemy");
  const boss = slain.find(u => u.boss);
  const avatar = B.units.find(u => u.kind === "avatar" && u.side === "ally");
  if (c.soulAvatar?.key && avatar && (!avatar.alive || avatar.hp <= 0)) {
    c.soulAvatar.dormantUntil = (c.age || 0) + 2;
    lines.push(`☠ ${avatar.name} falls dormant for two years of soul-mending.`);
    c.log?.push([c.age, lines.at(-1)]);
  }
  const puppet = B.units.find(u => u.kind === "puppet" && u.side === "ally");
  if (puppet && c.puppet) {
    const pFrac = puppet.maxHp > 0 ? clampN(puppet.hp / puppet.maxHp, 0, 1) : 0;
    c.puppet.hp = Math.max(0, Math.round((c.puppet.maxHp || puppet.maxHp) * pFrac));
    if (!puppet.alive || puppet.hp <= 0) {
      c.puppet.hp = 0;
      c.puppet.damaged = true;
      lines.push(`☠ ${puppet.name} was destroyed on the field and needs repair.`);
      c.log?.push([c.age, lines.at(-1)]);
    }
  }
  if (!B.nonLethal && (B.vowBroken || B.outcome === "flee") && typeof E.checkVowIntegrity === "function") {
    lines.push(...E.checkVowIntegrity(c, "flee"));
  }
  if (!B.tribulation && !B.nonLethal && c.realm >= 2 && slain.some(demonFoe)
      && E.armArc(c, "soulpoison", rng, 0.12 + (1 - frac) * 0.10)) {
    lines.push("A cold rot lingers where the demon's qi touched you. Something is wrong in your meridians.");
  }
  // The Heavenly Tribulation is its own kind of trial — no spoils, only survival.
  if (B.tribulation) {
    const trib = slain.find(u => u.kind === "tribulation");
    const tribDef = (B.def?.enemies || []).find(e => e.tribulation);
    return C.resolveTribulationOutcome(c, B.outcome, frac, rng, trib?.karmic ?? tribDef?.karmic, tribDef?.tribulationStance);
  }
  // A non-lethal bout (spar, rank trial, tournament) leaves only bruises.
  if (B.outcome === "yield") { c.hp = Math.max(1, c.maxHp * 0.25); E.recomputeMaxHp(c); return [...lines, "The bout ends. You tend your bruises, a little wiser for it."]; }
  if (B.outcome === "win" && B.noSpoils) { c.hp = Math.max(1, c.maxHp * Math.max(0.2, frac)); E.recomputeMaxHp(c); return [...lines, "🏆 You win the bout!"]; }
  if (B.outcome === "win") {
    c.hp = Math.max(1, c.maxHp * Math.max(0.15, frac));
    const reward = slain.reduce((a, u) => a + (u.reward || 0), 0);
    c.spiritStones += reward; c.reputation += boss ? 8 : slain.length;
    lines.push(slain.length === 1
      ? `🏆 Victory — ${slain[0].name} is defeated! +${reward} spirit stones.`
      : `🏆 The field is yours — ${slain.length} foes felled! +${reward} spirit stones.`);
    if (slain.some(demonFoe)) c.karma += 2;
    if (typeof E.gainWeaponIntent === "function") {
      const wi = E.gainWeaponIntent(c, boss ? 12 : rng.randint(5, 9));
      if (wi.messages?.length) lines.push(...wi.messages.map(m => `✦ ${m}`));
    }
    if (boss) {
      lines.push(...E.acquireArtifact(c, E.randomArtifact(c, rng, rng.random() < 0.4 ? "Heaven" : null, { element: boss.element || null })));
      c.pills += rng.randint(1, 3); c.herbs += rng.randint(3, 8);
      const title = `Slayer of the ${D.stripThe(boss.name)}`;
      if (!c.titles.includes(title)) { c.titles.push(title); c.log.push([c.age, `Slew the ${D.stripThe(boss.name)}.`]); lines.push(`✦ You earn renown as the ${title}!`); }
      lines.push(...E.maybeAwardEpithet(c, rng, { base: 0.35 }));
    } else if (rng.random() < 0.20 + c.luck / 800) {
      const r = rng.random();
      if (r < 0.3) lines.push(...E.acquireArtifact(c, E.randomArtifact(c, rng, null, { element: slain[0] ? slain[0].element : null })));
      else if (r < 0.6) { const n = rng.randint(2, 6); c.herbs += n; lines.push(`You gather ${n} spirit herbs from the field.`); }
      else { c.pills += 1; lines.push("You loot a Qi-Gathering Pill."); }
    }
    const beastFoe = slain.find(u => u.kind === "beast");
    if (beastFoe && c.beast == null && !B.opts.nonLethal) lines.push(...E.tryTame(c, beastFoe.name, beastFoe.atk, rng));
  } else if (B.outcome === "flee") {
    c.hp = Math.max(1, c.maxHp * Math.max(0.2, frac));
    lines.push("You live to cultivate another day — but win no spoils from the field.");
  } else { // lose
    if (rng.random() < c.luck / 300 + (D.physEffect(c).deathSave || 0) + (E.birthModifiers ? E.birthModifiers(c).deathSaveBonus || 0 : 0)) { lines.push(C.recoverFromFatalBlow(c, 0.12, B.fatalBoss ? "dao_fissure" : null, rng)); }
    else { c.alive = false; c.causeOfDeath = `cut down on the field of battle`; c.hp = 0; c.log.push([c.age, "Killed in a pitched battle."]); lines.push("☠ You fall upon the field. Your journey ends here."); }
  }
  if (c.alive) E.recomputeMaxHp(c);
  return lines;
}

// ---- helpers for the UI ----
export const terrainAt = (B, x, y) => B.cells[y * GW + x];
export const unitAtCell = (B, x, y) => unitAt(B, x, y);
