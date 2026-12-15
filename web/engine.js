/* The Nine Heavens — game engine (JS port of the Python nine_heavens package).
 * Pure logic: every action takes the character + rng and returns an array of
 * message strings, mutating the character. The UI layer renders those messages. */

import * as D from "./data.js";
import * as Lineage from "./lineage.js";
import * as Meta from "./meta.js";
import * as World from "./world.js";
import * as Factions from "./factions.js";
import * as LivingWorld from "./living-world.js";
import { SKILLS } from "./combat.js";
import * as Hexcrawl from "./hexcrawl.js";
export { ensureLivingWorldState, tickLivingWorld, tickDemographics, tickEconomy, tickPolitics, livingWorldSummary, locationLivingRows } from "./living-world.js";

/* ----------------------------- RNG --------------------------------------- */
// Small seedable PRNG (mulberry32) so a saga can be reproduced from a seed.
export class RNG {
  constructor(seed) {
    if (seed === undefined || seed === null)
      seed = (Date.now() ^ (Math.random() * 0x100000000)) >>> 0;
    this.s = seed >>> 0;
  }
  random() {
    this.s |= 0; this.s = (this.s + 0x6D2B79F5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a, b) { return a + (b - a) * this.random(); }
  randint(a, b) { return a + Math.floor(this.random() * (b - a + 1)); }
  choice(arr) { return arr[Math.floor(this.random() * arr.length)]; }
  sample(arr, k) {
    const pool = arr.slice(); const out = [];
    for (let i = 0; i < k; i++) out.push(pool.splice(Math.floor(this.random() * pool.length), 1)[0]);
    return out;
  }
  choices(arr, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.random() * total;
    for (let i = 0; i < arr.length; i++) { r -= weights[i]; if (r <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
}

function weightedChoice(rng, table, wi) {
  return rng.choices(table, table.map(row => row[wi]));
}
function rollAttribute(rng, low = 1, high = 100) {
  const r = (rng.random() + rng.random() + rng.random()) / 3.0;
  return low + Math.round(r * (high - low));
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Birth lands a soul in the lower reaches of the eight-tier attribute ladder. The
// raw rolled spread (root, omen, physique, upbringing) is preserved in its shape
// but bent through a curve so that an ordinary soul is born at tier 1, a strong
// birth (the sort that runs in cultivation/sect families) at tier 2, and only an
// anomalous prodigy at tier 3 — never the summit. (See generateCharacter.)
const BIRTH_TIER_CAP = D.ATTR_TIER_CUTS[2] - 1;   // 44 = the top of tier 3 (band 2 of 0..7)
const BIRTH_PRE_MAX = 124;   // the practical ceiling of the raw roll + birth bonuses
const BIRTH_GAMMA = 2.1;     // >1 curves most souls down to tier 1; only the gifted climb to 2..3
const BIRTH_FLOOR = 3;       // even an ordinary soul isn't scraping the very bottom of the ladder
// Bend a raw birth attribute onto the low tiers (1..3) with the curve above.
const birthTierValue = raw => clamp(BIRTH_FLOOR + Math.round((BIRTH_TIER_CAP - BIRTH_FLOOR) * Math.pow(Math.min(1, Math.max(0, raw) / BIRTH_PRE_MAX), BIRTH_GAMMA)), 1, BIRTH_TIER_CAP);
export const BIRTH_ATTR_CAP = BIRTH_TIER_CAP;
export const BIRTH_ATTRS = ["comprehension", "constitution", "soul", "luck", "charm"];

// A special physique strengthens its attributes *on the birth ladder itself*: a
// multiplier m closes a share (1 − m^−1.5) of the gap between the curved value and
// the birth cap. Applied after the curve (not to the raw roll before it), a rarer,
// stronger physique is always better in its specialty, the base roll still
// matters, and the cap can never swallow the bonus — a multiplier on the raw roll
// fed through the convex curve used to pin ~37% of Golden-Body births at exactly
// the cap while hiding the qi/soul gifts of other physiques.
const BIRTH_PHYSIQUE_POWER = 1.5;
export function physiqueBirthValue(base, mult) {
  if (!(mult > 0) || mult === 1) return base;
  if (mult < 1) return clamp(Math.round(base * mult), 1, BIRTH_TIER_CAP);
  return clamp(Math.round(BIRTH_TIER_CAP - (BIRTH_TIER_CAP - base) * Math.pow(mult, -BIRTH_PHYSIQUE_POWER)), 1, BIRTH_TIER_CAP);
}
// Upbringing: what a childhood in each birth standing trains into a soul.
export const BIRTH_NURTURE = {
  scholar: ["comprehension", 8], noble: ["comprehension", 6], royal: ["luck", 10],
  martial: ["constitution", 10], hermit: ["comprehension", 12], demon: ["soul", 8],
  slave: ["constitution", -6], beggar: ["luck", -4],
  temple: ["comprehension", 8], corsair: ["constitution", 6], nomad: ["constitution", 8],
  physician: ["comprehension", 4], fallen: ["charm", 4],
};
// The single recipe for birth attributes (used by generateCharacter and shown in
// the creator). `rolls` holds the five raw 1..100 rolls. Every source adds to a
// raw score in order — base roll, omen, root (comprehension only), upbringing,
// physique fortune — which is bent onto the birth ladder; the physique's body /
// soul multipliers are then applied on the ladder (physiqueBirthValue). Each
// step's contribution is recorded as the change it made to the final value, so
// the parts always sum to the total. Roots shape comprehension, cultivation speed
// and affinities; physiques shape the body (constitution) and soul — by design.
export function birthAttributes(c, rolls) {
  const phys = D.PHYSIQUES.find(p => p[0] === c.physiqueKey) || D.PHYSIQUES[0];
  const [, , , bodyM, , soulM, luckB] = phys;
  const omen = D.BIRTH_OMENS[c.omenIndex ?? 6] || D.BIRTH_OMENS[6];
  const appearance = D.APPEARANCES.find(a => a[0] === c.appearanceKey);
  const nurture = BIRTH_NURTURE[c.backgroundKey];
  const out = {};
  for (const a of BIRTH_ATTRS) {
    const adds = [
      ["roll", rolls[a]],
      ["omen", { comprehension: omen[1], constitution: omen[2], soul: omen[3], luck: omen[4], charm: 0 }[a]],
      ["root", a === "comprehension" ? (c.root?.comprehensionBonus || 0) : 0],
      ["appearance", a === "charm" ? (appearance?.[2] || 0) : 0],
      ["upbringing", nurture && nurture[0] === a ? nurture[1] : 0],
      ["physique", a === "luck" ? luckB : 0],
    ];
    const row = { roll: 0, omen: 0, root: 0, appearance: 0, upbringing: 0, physique: 0 };
    let raw = 0, prev = 0;
    for (const [k, v] of adds) {
      raw += v || 0;
      const cur = birthTierValue(raw);
      row[k] += cur - prev;
      prev = cur;
    }
    const mult = a === "constitution" ? bodyM : a === "soul" ? soulM : 1;
    const fin = physiqueBirthValue(prev, mult);
    row.physique += fin - prev;
    row.total = fin;
    row.rawRoll = rolls[a];
    out[a] = row;
  }
  return out;
}
// The physique's qi multiplier on cultivation (folded into c.root.multiplier at birth).
export const physiqueQiMult = c => (D.PHYSIQUES.find(p => p[0] === c?.physiqueKey) || [])[4] ?? 1;

/* ------------------------- derived stats --------------------------------- */
export const realmName = c => D.REALMS[c.realm][0];
export const realmCn = c => D.REALMS[c.realm][1];
export const realmStages = c => D.REALMS[c.realm][2];
export function realmLabel(c) {
  const s = D.stageLabel(c.stage, realmStages(c));
  return s ? `${realmName(c)} – ${s}` : realmName(c);
}
export const qiToNext = c => D.REALMS[c.realm][4] * (1 + c.stage * 0.55);
const techQiBonus = c => c.techniques.reduce((a, t) => a + (D.TECHNIQUES[t] ? D.TECHNIQUES[t][2] : 0), 0) + (c.customTechs || []).reduce((a, ct) => a + (ct.qiBonus || 0), 0);
const techAtkBonus = c => c.techniques.reduce((a, t) => a + (D.TECHNIQUES[t] ? D.TECHNIQUES[t][3] : 0), 0) + (c.customTechs || []).reduce((a, ct) => a + (ct.atkPct || 0), 0);
export const sectOf = c => c.sectKey ? D.SECT_BY_KEY[c.sectKey] : null;
export const sectName = c => sectOf(c) ? sectOf(c)[1] : "Rogue Cultivator (散修)";
export const rankName = c => sectOf(c) ? D.SECT_RANKS[c.sectRank][0] : "";
export const sectSpeedBonus = c => sectOf(c) ? sectOf(c)[7] + D.SECT_RANKS[c.sectRank][3] : 0;
// Clan Ancestral Spirit-Array (宗祠灵阵): the house's hall tier feeds cultivation.
const clanHallTierOf = c => Math.max(0, Math.min(D.CLAN_HALL_SPEED.length - 1, Math.trunc(c?.clan?.hallTier) || 0));
export const clanSpeedBonus = c => D.CLAN_HALL_SPEED[clanHallTierOf(c)] || 0;
export const clanBreakBonus = c => D.CLAN_HALL_BREAK[clanHallTierOf(c)] || 0;
// Sect and clan support are single-stacked: the stronger counts in full, the
// weaker adds only 35% — a Sovereign Dynasty Clan surpasses an ordinary sect
// without a runaway double stack for a clan child who also joins a sect.
export function lineageSpeedBonus(c) {
  const s = sectSpeedBonus(c), k = clanSpeedBonus(c);
  return Math.max(s, k) + 0.35 * Math.min(s, k);
}
// Equipment: a cultivator binds one treasure per slot (c.equipment[slot]).
// `c.artifacts` is the full inventory of owned treasures; equipment references
// keys within it. equipmentEffects sums the bonuses of everything equipped.
export function ensureEquipment(c) {
  if (!c.equipment || typeof c.equipment !== "object") c.equipment = {};
  if (!c.refinement || typeof c.refinement !== "object") c.refinement = {};
  // Migrate legacy single-slot saves: bind the old signature treasure to its slot.
  if (c.equippedArtifact && !Object.values(c.equipment).includes(c.equippedArtifact)) {
    const slot = artifactMeta(c, c.equippedArtifact)?.[2];
    if (slot && !c.equipment[slot]) c.equipment[slot] = c.equippedArtifact;
  }
  // Drop dangling references (e.g. items removed from data) and ones not owned.
  for (const slot of Object.keys(c.equipment)) {
    const key = c.equipment[slot];
    if (!key || !artifactMeta(c, key) || !(c.artifacts || []).includes(key)) delete c.equipment[slot];
  }
  syncEquippedArtifact(c);
  return c.equipment;
}
// Keep the legacy `equippedArtifact` field pointing at the strongest weapon/treasure
// so older code paths and saves stay coherent.
function syncEquippedArtifact(c) {
  const eq = c.equipment || {};
  c.equippedArtifact = eq.weapon || eq.treasure || Object.values(eq)[0] || null;
}
export const equippedKeys = c => Object.values(c.equipment || {}).filter(Boolean);
// The family (sword/saber/spear/whip/axe/scythe) of your equipped weapon, or null bare-handed.
export function equippedWeaponType(c) {
  const key = c?.equipment?.weapon;
  if (!key || !(c.artifacts || []).includes(key)) return null;
  return D.weaponTypeOf(key, artifactMeta(c, key));
}
// Distinct elements granted by equipped treasures — these attune you in battle.
export function equipmentElements(c) {
  const out = [];
  for (const key of equippedKeys(c)) {
    const el = D.artifactElement(key) || artifactMeta(c, key)?.[6];
    if (el && !out.includes(el)) out.push(el);
  }
  return out;
}

// ── Refinement (祭炼) ──────────────────────────────────────────────────────
// A cultivator may temper an owned treasure, raising every one of its effects.
// Refinement is tracked per treasure key in c.refinement (you own at most one of
// each). Each level adds REFINE_PER_LEVEL of the treasure's *base* effects.
export const REFINE_MAX = 6;
export const REFINE_PER_LEVEL = 0.12;
export const refineLevel = (c, key) => (c.refinement && c.refinement[key]) || 0;
// A treasure's effects after refinement — what actually feeds combat & display.
export function effectiveEffects(c, key) {
  const base = artifactMeta(c, key)?.[4] || {}, out = {};
  let mult = 1 + refineLevel(c, key) * REFINE_PER_LEVEL;
  if (isNatalTreasure(c, key)) {
    mult += c.realm * 0.035 + (c.daos || []).reduce((sum, dao) => sum + daoTierOf(c, dao) * 0.025, 0);
    mult += (c.weaponSpirit?.level || 0) * 0.06;
  }
  for (const k in base) out[k] = base[k] * mult;
  return out;
}
// Which equipment sets are active and at what tier, given what's equipped.
// Returns [{ set, have, tier }] where tier is the highest bonus threshold met.
export function activeSets(c) {
  const counts = {};
  for (const key of equippedKeys(c)) {
    const sk = D.SET_OF_ARTIFACT[key];
    if (sk) counts[sk] = (counts[sk] || 0) + 1;
  }
  const out = [];
  for (const sk in counts) {
    const set = D.SET_BY_KEY[sk], have = counts[sk];
    const tier = Math.max(0, ...Object.keys(set.bonuses).map(Number).filter(n => n <= have));
    if (tier > 0) out.push({ set, have, tier });
  }
  return out;
}
// Summed set bonuses (the highest tier reached for each active set).
export function setBonusEffects(c) {
  const sum = { atk: 0, qi: 0, def: 0, hp: 0, dodge: 0, crit: 0, life: 0, qiMax: 0 };
  for (const { set, tier } of activeSets(c)) {
    const b = set.bonuses[tier] || {};
    for (const k in sum) sum[k] += b[k] || 0;
  }
  return sum;
}
export function equipmentEffects(c) {
  const sum = { atk: 0, qi: 0, def: 0, hp: 0, dodge: 0, crit: 0, life: 0, qiMax: 0 };
  for (const key of equippedKeys(c)) {
    const e = effectiveEffects(c, key);
    for (const k in sum) sum[k] += e[k] || 0;
  }
  const sb = setBonusEffects(c);
  for (const k in sum) sum[k] += sb[k] || 0;
  return sum;
}
// Cost in spirit stones to attempt the next refinement (climbs steeply by level).
const REFINE_BASE_COST = { Mortal: 30, Spirit: 120, Earth: 500, Heaven: 2400, Immortal: 12000 };
export function refineCost(c, key) {
  const lvl = refineLevel(c, key);
  return Math.round((REFINE_BASE_COST[artifactMeta(c, key)?.[3]] || 50) * (1 + lvl * 0.8));
}
// Success chance: high at first, falling as the treasure resists further tempering;
// a steady soul, fortune and alchemical skill all help hold the fire.
export function refineChance(c, key) {
  const lvl = refineLevel(c, key);
  const skill = c.soul / 500 + c.luck / 700 + (c.alchemySkill || 0) / 200 + (birthModifiers(c).forgeBonus || 0) * 0.6;
  return clamp(0.92 - lvl * 0.12 + skill, 0.2, 0.95);
}
export const canRefine = (c, key) => c.artifacts.includes(key) && refineLevel(c, key) < REFINE_MAX;
export function refineTreasure(c, key, rng, opts = {}) {
  if (!artifactMeta(c, key) || !c.artifacts.includes(key)) return ["You do not possess that treasure."];
  if (refineLevel(c, key) >= REFINE_MAX) return ["This treasure is refined to its limit — its spirit can bear no more."];
  const cost = refineCost(c, key);
  if (c.spiritStones < cost) return [`Refining the ${artifactMeta(c, key)[1]} costs ${cost} stones — you cannot afford it.`];
  c.spiritStones -= cost;
  if (!c.refinement) c.refinement = {};
  const name = artifactMeta(c, key)[1];
  const bonus = Number.isFinite(opts.bonusChance) ? clamp(opts.bonusChance, -0.25, 0.35) : 0;
  const chance = clamp(refineChance(c, key) + bonus, 0.1, bonus > 0 ? 0.98 : 0.95);
  if (rng.random() < chance) {
    c.refinement[key] = refineLevel(c, key) + 1;
    note(c, `Refined the ${name} to +${c.refinement[key]} (祭炼).`);
    return [`✦ You feed spirit stones into the ${name}'s spirit-fire. The treasure hums and brightens — refined to +${c.refinement[key]}!`];
  }
  return [`The ${name} bucks against the refining flame; the qi disperses and ${cost} stones are spent in vain. (Refinement holds at +${refineLevel(c, key)}.)`];
}
export function bumpRefinement(c, key, delta = 1) {
  if (!key || !Number.isFinite(delta) || delta <= 0) return 0;
  c.refinement ||= {};
  const before = refineLevel(c, key);
  const after = Math.min(REFINE_MAX, before + Math.floor(delta));
  c.refinement[key] = after;
  return after - before;
}
export const artifactOf = c => c.equippedArtifact ? artifactMeta(c, c.equippedArtifact) : null;
const artifactAtkPct = c => equipmentEffects(c).atk;
const artifactQiBonus = c => equipmentEffects(c).qi;
// A held Dao's tier of comprehension (1..4); deeper tiers scale its bonuses.
export const daoTierOf = (c, k) => (c.daoLevels && c.daoLevels[k]) || 1;
export const daoPowerBonus = c => (c.daos || []).reduce((a, d) => a + (D.DAO_BY_KEY[d] ? D.DAO_BY_KEY[d][2] * D.daoTierFactor(daoTierOf(c, d)) : 0), 0);
export const daoBreakthroughBonus = c => (c.daos || []).reduce((a, d) => a + (D.DAO_BY_KEY[d] ? D.DAO_BY_KEY[d][3] * D.daoTierFactor(daoTierOf(c, d)) : 0), 0);
export const beastPower = c => (c.beast && c.beast.alive) ? c.beast.power * (1 + (activeEpithetBoon(c).beastPower || 0)) * (1 + (birthModifiers(c).beastPowerBonus || 0)) : 0;
export const abodeQiBonus = c => { const a = D.abodeAt(c.abode || 0); return a ? a[4] : 0; };
// Spirit-gathering arrays ease breakthroughs by 1.5 percentage points per tier above tier 2.
export const abodeBreakBonus = c => clamp((c.abode || 0) - 2, 0, 4) * 0.015 + abodeWardBonus(c, "breakBonus");
// A proper pill room appears at the Spirit-Gathering Abode (tier 3) and up,
// steadying the furnace — a small alchemy success/quality bonus.
export const abodeAlchemyBonus = c => Math.max(0, (c.abode || 0) - 2) * 0.04;
// Leading your own thriving sect quickens your dao (its formations and the
// devotion of your disciples), scaling with the sect's prestige tier.
export const ownSectSpeedBonus = c => c.ownSect ? D.sectTier(c.ownSect.prestige)[3] : 0;
// The world era's pull on cultivation (Abundance quickens, Drought stifles).
export const eraCultMult = c => D.eraAt(c.era)[4];
export const eraBreakBonus = c => D.eraAt(c.era)[6];

/* ---------------------- birth system modifiers --------------------------- */
export function isNatalStarActive(c) {
  return !!(c?.natalConstellation && c.world?.constellation === c.natalConstellation);
}

export function preferredBloodlineForBirth(c, rng) {
  const pk = c?.physiqueKey, rk = c?.root?.key, con = c?.natalConstellation, els = c?.root?.elements || [];
  if (pk === "dragon" || con === "azure_dragon" || els.includes("Wood") || els.includes("Water")) return "azure_dragon";
  if (pk === "phoenix" || pk === "yang" || con === "vermilion_phoenix" || els.includes("Fire")) return "vermilion_phoenix";
  if (pk === "swordheart" || rk === "swordroot" || con === "white_tiger" || els.includes("Metal")) return "sword_bone";
  if (rk === "voidroot" || con === "void_eclipse" || con === "lonely_heaven" || els.includes("Void")) return "void_star";
  if (pk === "yin" || rk === "iceroot" || con === "black_tortoise" || els.includes("Ice")) return "nine_yin";
  if (rk === "chaos" || pk === "dao" || con === "purple_tenuity") return "chaos_gourd";
  return rng ? rng.choice(D.BLOODLINES).key : D.BLOODLINES[0].key;
}

export function birthDaoBiasWeights(c) {
  const bias = {};
  const addBias = (list, mult) => {
    for (const d of list || []) bias[d] = (bias[d] || 1) * mult;
  };
  addBias(D.ROOT_EFFECTS?.[c?.root?.key]?.daoBias, 2.2);
  addBias(D.omenImprintAt(c?.omenIndex ?? 6)?.daoBias, 1.5);
  for (const dk of c?.destinies || []) addBias(D.DESTINY_BY_KEY?.[dk]?.daoBias, 1.8);
  const conEl = D.CONSTELLATION_BY_KEY?.[c?.natalConstellation]?.element;
  const elMap = { Metal: ["sword"], Fire: ["flame"], Void: ["void", "space"], Wood: ["vitality"], Dark: ["slaughter", "devour"], Light: ["karma", "time"], Water: ["dream"] };
  if (conEl && elMap[conEl]) addBias(elMap[conEl], 1.4);
  return bias;
}

export function birthModifiers(c) {
  const m = {
    cultBonus: 0, breakBonus: 0, atkBonus: 0, critBonus: 0, dodgeBonus: 0, mitigBonus: 0,
    hpBonus: 0, qiPoolBonus: 0, bodyTemperBonus: 0, daoInsightBonus: 0, alchemyBonus: 0,
    toxMult: 1, arrayBonus: 0, forgeBonus: 0, flameBonus: 0, marketDisc: 0, lootBonus: 0,
    fameBonus: 0, socialBonus: 0, sectJoinBonus: 0, sectContribBonus: 0, travelBonus: 0,
    beastTameBonus: 0, beastPowerBonus: 0, clanStandBonus: 0, bloodlineTemperBonus: 0,
    hazeMult: 1, tribSoften: 0, weaponIntentBonus: 0, appraisalBonus: 0, gardenBonus: 0,
    vowPotency: 0, grottoDisc: 0, abyssBonus: 0, insectBonus: 0, lifespanBonus: 0,
    deathSaveBonus: 0, vsDemon: 0, allyBonus: 0, solitaryCultBonus: 0, veinCultBonus: 0,
    natalAmp: 0, natalActive: false, activeSynergies: [],
  };
  if (!c) return m;
  const addEff = eff => {
    if (!eff) return;
    for (const [k, v] of Object.entries(eff)) {
      if (typeof v !== "number") continue;
      if (k === "toxMult" || k === "hazeMult") m[k] *= v;
      else if (k in m) m[k] += v;
    }
  };
  addEff(D.BACKGROUND_PROFILES?.[c.backgroundKey]?.passive);
  if (c.omenIndex != null || c.omenKey) {
    const imp = c.omenIndex != null
      ? D.omenImprintAt(c.omenIndex)
      : D.BIRTH_OMEN_IMPRINTS.find(x => x.key === c.omenKey);
    addEff(imp?.effects);
  }
  addEff(D.ROOT_EFFECTS?.[c.root?.key]);
  for (const dk of c.destinies || []) addEff(D.DESTINY_BY_KEY?.[dk]?.effects);
  const syns = D.evaluateBirthSynergies(c);
  m.activeSynergies = syns;
  for (const sk of syns) addEff(D.BIRTH_SYNERGY_BY_KEY?.[sk]?.effects);

  // Natal Constellation Resonance (本命星辉) — surges every 8 years when your birth star reigns!
  if (isNatalStarActive(c)) {
    m.natalActive = true;
    const amp = 1 + (m.natalAmp || 0);
    m.cultBonus += 0.12 * amp;
    m.breakBonus += 0.03 * amp;
    m.daoInsightBonus += 0.08 * amp;
    m.alchemyBonus += 0.06 * amp;
    m.forgeBonus += 0.06 * amp;
    m.atkBonus += 0.06 * amp;
  }

  // Clamp multiplicative & sensitive fields into safe gameplay bounds
  m.toxMult = clamp(m.toxMult, 0.40, 1.40);
  m.hazeMult = clamp(m.hazeMult, 0.35, 1.50);
  m.marketDisc = clamp(m.marketDisc, -0.10, 0.25);
  m.grottoDisc = clamp(m.grottoDisc, 0, 0.35);
  m.tribSoften = clamp(m.tribSoften, -0.25, 0.35);
  m.mitigBonus = clamp(m.mitigBonus, 0, 0.20);
  m.dodgeBonus = clamp(m.dodgeBonus, 0, 0.20);
  m.critBonus = clamp(m.critBonus, 0, 0.25);
  m.deathSaveBonus = clamp(m.deathSaveBonus, 0, 0.25);
  return m;
}

/* Single-source helpers so each birth field is applied exactly once per system. */
// Material discount on formation work (battle arrays, abode/sect wards) from a
// formation-gifted birth. Stacks additively with any minigame resonance discount,
// and the combined discount is capped by payFormation at 50%.
export const birthFormationDiscount = c => clamp((birthModifiers(c).arrayBonus || 0) * 0.5, 0, 0.15);
// Inscription edge for talismans (arrays of script) — array mastery leads, forge craft assists.
export const birthTalismanBonus = c => {
  const bm = birthModifiers(c);
  return clamp((bm.arrayBonus || 0) * 0.5 + (bm.forgeBonus || 0) * 0.25, 0, 0.15);
};
// Extra Starfall spawn chance when reading the stars under your own natal star
// or with a star-touched appraising eye.
export const birthStarfallBonus = c => {
  const bm = birthModifiers(c);
  return clamp((bm.natalActive ? 0.15 : 0) + (bm.appraisalBonus || 0) * 0.5, 0, 0.30);
};
// Command presence (Imperial Mandate & kin) — multiplies every ally unit ONCE.
export const allyCommandMult = c => 1 + clamp(birthModifiers(c).allyBonus || 0, 0, 0.5);

// Human-readable summary of every active birth modifier — the UI renders these
// strings verbatim so it never re-derives any birth math.
const BIRTH_MOD_LABELS = [
  ["cultBonus", "Cultivation"], ["breakBonus", "Breakthrough"], ["atkBonus", "Attack"],
  ["critBonus", "Crit"], ["dodgeBonus", "Dodge"], ["mitigBonus", "Mitigation"],
  ["hpBonus", "Max HP"], ["qiPoolBonus", "Qi Pool"], ["bodyTemperBonus", "Body Tempering"],
  ["daoInsightBonus", "Dao Insight"], ["alchemyBonus", "Alchemy"], ["arrayBonus", "Formations"],
  ["forgeBonus", "Forging"], ["flameBonus", "Flame Taming"], ["marketDisc", "Market Discount"],
  ["lootBonus", "Spoils"], ["fameBonus", "Fame"], ["socialBonus", "Social Bonds"],
  ["sectJoinBonus", "Sect Admission"], ["sectContribBonus", "Sect Merit"], ["travelBonus", "Travel"],
  ["beastTameBonus", "Beast Taming"], ["beastPowerBonus", "Beast Power"], ["clanStandBonus", "Clan Standing"],
  ["bloodlineTemperBonus", "Bloodline Tempering"], ["tribSoften", "Tribulation Softening"],
  ["weaponIntentBonus", "Weapon Intent"], ["appraisalBonus", "Appraisal"], ["gardenBonus", "Garden Yield"],
  ["vowPotency", "Vow Potency"], ["grottoDisc", "Grotto/Abode Discount"], ["abyssBonus", "Abyssal Spoils"],
  ["insectBonus", "Spirit Insects"], ["deathSaveBonus", "Death Save"], ["vsDemon", "vs Demons"],
  ["allyBonus", "Ally Might"], ["solitaryCultBonus", "Solitary Cultivation"], ["veinCultBonus", "Rich-Vein Cultivation"],
];
export function describeBirthModifiers(c, opts = {}) {
  if (!c) return [];
  // A veiled root (Wheel of Fate before Awakening) must not leak root-driven bonuses.
  const subject = opts.veilRoot ? { ...c, root: null } : c;
  const bm = birthModifiers(subject);
  const out = [];
  if (bm.natalActive) {
    const con = D.CONSTELLATION_BY_KEY?.[c.natalConstellation];
    out.push(`✦ Natal Star Resonance${con ? ` (${con.name})` : ""}: +${Math.round(12 * (1 + (bm.natalAmp || 0)))}% Cultivation, Alchemy, Forging & Attack surge`);
  }
  const sign = v => (v > 0 ? "+" : "−");
  for (const [k, label] of BIRTH_MOD_LABELS) {
    const v = bm[k] || 0;
    if (Math.abs(v) < 0.005) continue;
    out.push(`${sign(v)}${Math.round(Math.abs(v) * 100)}% ${label}`);
  }
  if (Math.abs(bm.toxMult - 1) >= 0.005) out.push(`${bm.toxMult < 1 ? "−" : "+"}${Math.round(Math.abs(1 - bm.toxMult) * 100)}% Pill Toxicity`);
  if (Math.abs(bm.hazeMult - 1) >= 0.005) out.push(`${bm.hazeMult < 1 ? "−" : "+"}${Math.round(Math.abs(1 - bm.hazeMult) * 100)}% Heart-Demon Haze`);
  if (bm.lifespanBonus) out.push(`${sign(bm.lifespanBonus)}${Math.abs(Math.round(bm.lifespanBonus))} yrs Lifespan`);
  for (const sk of bm.activeSynergies || []) {
    const s = D.BIRTH_SYNERGY_BY_KEY?.[sk];
    if (s) out.push(`☯ ${s.name}`);
  }
  return out;
}

// Notable mythic birth marks that colour the player's dynamic portrait (auras).
const PORTRAIT_DESTINY_AURAS = {
  imperial_mandate: ["Purple Mandate Aura", "violet"],
  bloodline_atavism: ["Ancestral Atavism", "crimson"],
  ancient_reincarnator: ["Old Monster's Gaze", "gold"],
  starfall_child: ["Starfall-Touched", "jade"],
  crimson_karma: ["Karmic Blood-Star", "crimson"],
  heaven_jealousy: ["Heaven-Defying Anomaly", "warn"],
  sword_embryo: ["Sword-Heart Embryo", "element"],
};
export function birthPortraitAuras(c) {
  if (!c) return [];
  const out = [];
  for (const dk of c.destinies || []) {
    const a = PORTRAIT_DESTINY_AURAS[dk];
    if (a) out.push({ key: dk, kind: "birth", label: a[0], tone: a[1] });
  }
  const grade = D.computeBirthGrade?.(c);
  if (grade && (grade.key === "immortal" || grade.key === "chaos"))
    out.push({ key: `grade_${grade.key}`, kind: "birth", label: grade.key === "chaos" ? "Chaos-Defying Fate" : "Immortal Sovereign Fate", tone: grade.key === "chaos" ? "violet" : "gold" });
  if (isNatalStarActive(c)) out.push({ key: "natal_star", kind: "birth", label: "Natal Star Resonance", tone: "gold" });
  return out;
}

export function cultivationSpeed(c, loc = World.currentLoc(c)) {
  const rootMult = c.root ? c.root.multiplier : 0.1;
  const comp = 0.55 + c.comprehension / 70.0;
  const realmFactor = Math.pow(D.REALMS[c.realm][4], 0.5);
  const timeDao = c.daos.includes("time") ? 0.25 * D.daoTierFactor(daoTierOf(c, "time")) : 0.0;
  const phys = D.physEffect(c).cultivate || 0;
  const bm = birthModifiers(c);
  const unmarried = !(c.relationships || []).some(n => isCompanion(n) && n.married && n.alive);
  const solitaryBonus = (bm.solitaryCultBonus && (unmarried || !c.sectKey)) ? bm.solitaryCultBonus : 0;
  const veinBonus = (bm.veinCultBonus && World.veinGradeOf(loc) >= 3) ? bm.veinCultBonus : 0;
  return rootMult * comp * (1 + techQiBonus(c)) * realmFactor * 1.8 *
    (1 + lineageSpeedBonus(c) + artifactQiBonus(c) + timeDao + phys + abodeQiBonus(c) + ownSectSpeedBonus(c)) *
    eraCultMult(c) * (1 + World.effectiveVeinCultBonus(loc, c) + abodeWardBonus(c)) *
    (1 + (activeBrewEffects(c).qiBonus || 0) + (activeEpithetBoon(c).cult || 0) + celestialModifier(c, "cultBonus") + bm.cultBonus + solitaryBonus + veinBonus + nobilityDragonQiBonus(c).cult) *
    Math.max(0.2, 1 - toxicityPenalty(c) - scarPenalty(c, "qiPen") - (c.heavenlySuppression || 0) / 250) *
    cultivationMethodSpeedMult(c);   // the active breathing method (功法), applied exactly once
}
/* ---------------- cultivation methods / breathing styles (功法·吐纳法) --------------- *
 * Qi cultivation needs an owned, active breathing method that your spiritual root
 * can circulate. Body cultivation never does. The method's speed (tier × root
 * compatibility) is applied ONCE, inside cultivationSpeed(). */
const mres = (ok, ...lines) => Object.assign(lines.flat().filter(Boolean), { ok });
export const methodOf = key => (key && Object.hasOwn(D.CULTIVATION_METHOD_BY_KEY, key)) ? D.CULTIVATION_METHOD_BY_KEY[key] : null;
export const METHOD_GRADES = {
  supreme:      { grade: "supreme",      label: "Supreme Resonance", cn: "天作之合", mult: 1.38 },
  harmonious:   { grade: "harmonious",   label: "Harmonious",        cn: "相生相合", mult: 1.18 },
  compatible:   { grade: "compatible",   label: "Compatible",        cn: "相容",     mult: 1.00 },
  strained:     { grade: "strained",     label: "Strained",          cn: "勉强",     mult: 0.60 },
  incompatible: { grade: "incompatible", label: "Incompatible",      cn: "相冲",     mult: 0.00 },
};
const METHOD_GRADE_ORDER = ["incompatible", "strained", "compatible", "harmonious", "supreme"];
const downgrade = g => METHOD_GRADE_ORDER[Math.max(1, METHOD_GRADE_ORDER.indexOf(g) - 1)];
const upgrade = g => METHOD_GRADE_ORDER[Math.min(METHOD_GRADE_ORDER.length - 1, METHOD_GRADE_ORDER.indexOf(g) + 1)];
// How well a method suits this character's spiritual root. Imperial Blood
// resonates with the dynasty's dragon canon: one grade higher (single-stacked).
export function methodCompatibility(c, methodKey) {
  const base = rootMethodCompatibility(c, methodKey);
  const m = methodOf(methodKey);
  if (!m?.imperial || !base.usable || !c?.nobility?.imperialBlood || base.grade === "supreme") return base;
  const g = upgrade(base.grade);
  return { ...METHOD_GRADES[g], usable: true, reason: `${base.reason} Your Imperial Blood answers the dragon canon (+1 resonance).`, imperialSynergy: true };
}
function rootMethodCompatibility(c, methodKey) {
  const m = methodOf(methodKey);
  const out = (g, reason) => ({ ...METHOD_GRADES[g], usable: g !== "incompatible", reason });
  if (!m) return out("incompatible", "No such cultivation method exists.");
  const root = c?.root;
  if (!root || root.key === "none") return out("incompatible", "Mortal veins hold no spiritual root — no breathing method can draw qi through them.");
  const els = Array.isArray(root.elements) ? root.elements : [];
  const aff = m.affinities || [];
  const isChaos = root.key === "chaos" || els.includes("Chaos");
  if (root.key === "heavenly_jade") return aff.includes("Chaos")
    ? out("supreme", "Primordial Jade Light can circulate the raw force of Chaos.")
    : out("harmonious", "Your Heavenly Jade Root harmonizes with every element.");
  if (aff.includes("Chaos")) {
    if (isChaos) return out("supreme", "Chaos answers Chaos — the primordial root drinks this art whole.");
    if (m.strict) return out("incompatible", "Only a Chaos root survives this art; any other root is torn apart on the first breath.");
    return out("strained", "Your root can only sip at the edges of primordial chaos.");
  }
  if (isChaos) return out("harmonious", "Your Chaos root devours every element — this method bends to it.");
  if (aff.includes("Any")) return out("compatible", "A universal method — it suits any spiritual root.");
  const five = els.filter(e => D.ELEMENTS.includes(e)).length;
  if (aff.includes("Balanced")) {
    if (five >= 3) return out("harmonious", "Your many-element root cycles through all five phases with ease.");
    if (five >= 1) return out("compatible", "Your root walks part of the five-phase cycle.");
    return out("strained", "A variant root finds little to cycle in the five phases.");
  }
  const direct = els.filter(e => aff.includes(e));
  const kin = els.filter(e => !direct.includes(e) && (D.ELEMENT_KIN[e] || []).some(k => aff.includes(k)));
  const clash = els.some(e => aff.some(a => (D.ELEMENT_CLASH[e] || []).includes(a)));
  let g, why;
  if (direct.length) {
    g = els.length === 1 ? "supreme" : els.length === 2 ? "harmonious" : "compatible";
    why = els.length === 1 ? `Your pure ${direct[0]} root is exactly what this method was written for.` : `Your ${direct.join("/")} element resonates with this method.`;
  } else if (kin.length) {
    g = els.length <= 2 ? "harmonious" : "compatible";
    why = `Your ${kin.join("/")} root is kindred to this method's ${aff.join("/")}.`;
  } else if (m.strict) {
    if (clash) return out("incompatible", `This strict ${aff.join("/")} method clashes violently with your ${els.join("/")} root — circulating it would rupture your meridians.`);
    return out("strained", `This strict ${aff.join("/")} method resists a root without its element.`);
  } else {
    g = clash ? "strained" : "compatible";
    why = clash ? `Your ${els.join("/")} root works against this method's ${aff.join("/")}.` : "Your root neither aids nor hinders this method.";
  }
  if (m.strict && clash && g !== "strained") { g = downgrade(g); why += " (its strictness chafes against your clashing elements)"; }
  return out(g, why);
}
const methodRawMult = (c, m) => m.speedMult * (1 + (m.rootBonus?.[c?.root?.key] || 0)) * methodCompatibility(c, m.key).mult;
const methodRealmTaper = (c, m) => { const over = (c.realm || 0) - (m.maxRealmHint ?? 10); return over > 0 ? Math.max(0.4, 1 - 0.15 * over) : 1; };
// Effective speed a method would give this character right now (0 when unusable).
export const methodEffectiveMult = (c, key) => { const m = methodOf(key); return m ? methodRawMult(c, m) * methodRealmTaper(c, m) : 0; };
// The best usable method for c among `keys` (optionally only those circulable at c's realm).
function bestMethodFor(c, keys, needRealm = true) {
  let best = null, bestV = 0;
  for (const k of keys) {
    const m = methodOf(k); if (!m) continue;
    if (needRealm && (c.realm || 0) < m.minRealm) continue;
    const v = methodEffectiveMult(c, k);
    if (v > bestV) { best = k; bestV = v; }
  }
  return best;
}
const openMethodPool = tier => D.CULTIVATION_METHODS.filter(m => m.tier === tier && !m.sectKey && !m.imperial).map(m => m.key);
/* --- method alignment ---
 * A devil-path canon (D.methodIsDevilPath) is only ever handed down inside a
 * devil-path house: a demon-born line, a demonic sect, a cultivator already
 * circulating such an art, an NPC fallen to the demon path, or one whose karma
 * has sunk past D.DEVIL_PATH_KARMA. Shared by the player's childhood/clan/heir
 * inheritance and by the NPC world simulation, so both obey one rule. */
export function isDevilAligned(s) {
  if (!s) return false;
  if (s.demonic || s.devilLineage) return true;
  if (D.DEVIL_PATH_BACKGROUNDS.includes(s.backgroundKey)) return true;
  if (s.sectKey && D.SECT_BY_KEY[s.sectKey]?.[2] === "demonic") return true;
  if (D.methodIsDevilPath(s.activeMethod) || D.methodIsDevilPath(s.methodKey)) return true;
  return Number.isFinite(s.karma) && s.karma <= D.DEVIL_PATH_KARMA;
}
// May `subject` be taught `key` by its family/lineage? `kin` are the teachers
// (parents, master, forebear): a devil-path teacher passing down their own art
// keeps a demonic family's tradition consistent.
export function methodAlignmentOk(subject, key, kin = []) {
  if (!D.methodIsDevilPath(key)) return true;
  return isDevilAligned(subject) || kin.some(isDevilAligned);
}
const alignedMethods = (subject, keys, kin = []) => keys.filter(k => methodAlignmentOk(subject, k, kin));
// The method a background starts with (lineage houses tailor it to the child's root).
export function backgroundStarterMethod(c) {
  const key = D.BACKGROUND_STARTER_METHOD[c.backgroundKey];
  if (!methodOf(key)) return null;
  if (!D.BACKGROUND_STARTER_ADAPTS.includes(c.backgroundKey) || !c.root || c.root.key === "none") return key;
  const tier = methodOf(key).tier;
  // The dynasty's tutors can teach the sect scriptures that suit their heir —
  // but an orthodox house never teaches its child a devil-path canon.
  const pool = c.backgroundKey === "imperial_heir"
    ? D.CULTIVATION_METHODS.filter(m => m.tier === tier && !m.imperial && m.minRealm === 0).map(m => m.key)
    : openMethodPool(tier);
  const best = bestMethodFor(c, [key, ...alignedMethods(c, pool)], false);
  return best && methodEffectiveMult(c, best) > methodEffectiveMult(c, key) ? best : key;
}
// Where each known method came from: "inherited" (family / clan canon handed
// down) or "learned" (sect, market, master, ruin…), with the specific source.
// The active method is separate (c.activeMethod). Legacy saves read as unknown.
function setMethodOrigin(c, key, kind, source = kind) {
  if (!c.methodOrigins || typeof c.methodOrigins !== "object") c.methodOrigins = {};
  if (!c.methodOrigins[key]) c.methodOrigins[key] = { kind, source };
}
const INHERITED_SOURCES = /clan|family|inherit|forebear|ancest/i;
export const methodOrigin = (c, key) => c?.methodOrigins?.[key] || null;
// Initialise on birth, and migrate legacy saves that were already cultivating.
export function ensureCultivationMethods(c) {
  if (!c) return c;
  const fresh = c.cultivationMethods == null;
  if (!Array.isArray(c.cultivationMethods)) c.cultivationMethods = [];
  c.cultivationMethods = [...new Set(c.cultivationMethods.filter(k => methodOf(k)))];
  if (c.activeMethod === undefined || (c.activeMethod != null && !c.cultivationMethods.includes(c.activeMethod))) c.activeMethod = null;
  if (fresh) {
    const starter = backgroundStarterMethod(c);
    if (starter) { c.cultivationMethods.push(starter); setMethodOrigin(c, starter, "inherited"); }
    if (c.backgroundKey === "imperial_heir") {
      c.cultivationMethods.push(D.IMPERIAL_METHOD_KEY);
      setMethodOrigin(c, D.IMPERIAL_METHOD_KEY, "inherited");
      c.activeMethod = starter;
    }
    // Legacy save already cultivating qi: grant a compatible starter so it isn't stranded.
    if (c.awakened && ((c.realm || 0) > 0 || (c.qi || 0) > 0) && c.root && c.root.key !== "none") {
      const usable = c.cultivationMethods.some(k => methodCompatibility(c, k).usable);
      if (!usable) {
        const pick = bestMethodFor(c, openMethodPool(1), false) || "mortal_breathing";
        if (!c.cultivationMethods.includes(pick)) c.cultivationMethods.push(pick);
        c._methodMigrated = pick;
      }
    }
    if (!c.activeMethod) c.activeMethod = bestMethodFor(c, c.cultivationMethods) || bestMethodFor(c, c.cultivationMethods, false) || c.cultivationMethods[0] || null;
  }
  return c;
}
export function canCultivateQi(c) {
  if (!c || !c.alive) return { ok: false, reason: "The dead do not cultivate." };
  if (!c.awakened) return { ok: false, reason: "Your spiritual root has not yet awakened." };
  if (!c.root || c.root.key === "none") return { ok: false, reason: "You have no spiritual root — the gate of qi is shut to you. Body cultivation remains open." };
  if (c.cultivationMethods == null) ensureCultivationMethods(c);
  const m = methodOf(c.activeMethod);
  if (!m || !c.cultivationMethods.includes(m.key))
    return { ok: false, reason: "You know no breathing method (功法) to draw heaven-and-earth qi. Join a sect, buy a manual at a market, ask a master, inherit your clan's scripture or plunder a ruin. (Body cultivation still works.)" };
  const comp = methodCompatibility(c, m.key);
  if (!comp.usable) return { ok: false, reason: `The ${m.name} is incompatible with your root: ${comp.reason} Switch to another method.` };
  return { ok: true, reason: "", method: m, compat: comp };
}
// The single multiplier the active method contributes to cultivationSpeed().
export function cultivationMethodSpeedMult(c) {
  const chk = canCultivateQi(c);
  if (!chk.ok) return 0;
  return methodRawMult(c, chk.method) * methodRealmTaper(c, chk.method);
}
export const qiLockReason = c => { const r = canCultivateQi(c); return r.ok ? "" : r.reason; };
export function learnCultivationMethod(c, key, source = "study") {
  const m = methodOf(key);
  if (!m) return mres(false, "No such cultivation method exists.");
  ensureCultivationMethods(c);
  if (c.cultivationMethods.includes(key)) return mres(false, `You already know the ${m.name} (${m.cn}).`);
  c.cultivationMethods.push(key);
  setMethodOrigin(c, key, INHERITED_SOURCES.test(source) ? "inherited" : "learned", source);
  const comp = methodCompatibility(c, key);
  note(c, `Obtained the cultivation method ${m.name} (${m.cn}) — ${source}.`);
  const lines = [`📜 You obtain the ${D.methodTierName(m.tier)} breathing method ${m.name} (${m.cn})! Root compatibility: ${comp.label} (${comp.cn}, ×${comp.mult.toFixed(2)}).`];
  const cur = methodOf(c.activeMethod);
  const curOk = cur && methodCompatibility(c, cur.key).usable;
  if (!curOk && comp.usable && (c.realm || 0) >= m.minRealm) {
    c.activeMethod = key;
    lines.push(`You begin circulating the ${m.name} at once — qi stirs in your meridians.`);
  } else if (curOk && comp.usable && (c.realm || 0) >= m.minRealm && methodEffectiveMult(c, key) > methodEffectiveMult(c, cur.key)) {
    lines.push(`It would carry you faster than the ${cur.name} — switch methods from Cultivate → Cultivation Method.`);
  } else if (!comp.usable) lines.push(`But it clashes with your root: ${comp.reason}`);
  else if ((c.realm || 0) < m.minRealm) lines.push(`Your foundation is too shallow to circulate it until ${D.REALMS[m.minRealm][0]}.`);
  return mres(true, lines);
}
export function setActiveMethod(c, key) {
  const m = methodOf(key);
  ensureCultivationMethods(c);
  if (!m || !c.cultivationMethods.includes(key)) return mres(false, "You do not know that cultivation method.");
  if (c.activeMethod === key) return mres(false, `You already circulate the ${m.name}.`);
  const comp = methodCompatibility(c, key);
  if (!comp.usable) return mres(false, `You cannot circulate the ${m.name}: ${comp.reason}`);
  if ((c.realm || 0) < m.minRealm) return mres(false, `The ${m.name} demands at least ${D.REALMS[m.minRealm][0]} to circulate safely.`);
  c.activeMethod = key;
  note(c, `Switched cultivation method to ${m.name}.`);
  return mres(true, `☯ You re-route your meridians to circulate the ${m.name} (${m.cn}) — ${comp.label}, ×${methodEffectiveMult(c, key).toFixed(2)} cultivation.`);
}
// Every method c owns, with live compatibility (for the switcher UI).
export function ownedMethods(c) {
  ensureCultivationMethods(c);
  return c.cultivationMethods.map(k => ({ key: k, method: methodOf(k), compat: methodCompatibility(c, k), mult: methodEffectiveMult(c, k), active: c.activeMethod === k, realmOk: (c.realm || 0) >= methodOf(k).minRealm, origin: methodOrigin(c, k) }));
}
const isRichMarket = loc => !!loc && (loc.type === "city" || (loc.prosperity ?? 50) >= 65);
export const priceMethod = (c, key) => { const m = methodOf(key); return m ? Math.max(1, Math.round(m.buyPrice * marketMult(c))) : 0; };
// The open market's manual stalls: Tier 1-2 everywhere, Tier 3 in rich towns.
export function marketMethods(c) {
  const rich = isRichMarket(World.currentLoc(c));
  ensureCultivationMethods(c);
  return D.CULTIVATION_METHODS.filter(m => !m.sectKey && !m.imperial && (m.tier <= 2 || (rich && m.tier === 3)))
    .map(m => ({ key: m.key, method: m, price: priceMethod(c, m.key), compat: methodCompatibility(c, m.key), mult: methodEffectiveMult(c, m.key), owned: c.cultivationMethods.includes(m.key) }));
}
export function buyCultivationMethod(c, key) {
  const offer = marketMethods(c).find(o => o.key === key);
  if (!offer) return mres(false, "No stall here sells that cultivation method.");
  if (offer.owned) return mres(false, `You already know the ${offer.method.name}.`);
  if (c.spiritStones < offer.price) return mres(false, `You cannot afford the ${offer.method.name} (${offer.price} stones).`);
  c.spiritStones -= offer.price;
  return mres(true, `You buy the ${offer.method.name} manual for ${offer.price} stones.`, learnCultivationMethod(c, key, "market"));
}
// The sect pavilion's breathing scriptures available to c (starter + rank-gated).
export function sectMethodOffers(c) {
  const sm = c.sectKey && D.SECT_METHODS[c.sectKey];
  if (!sm) return [];
  ensureCultivationMethods(c);
  return [[sm.starter, 0, 0], ...sm.scriptures].map(([key, minRank, cost]) => ({
    key, minRank, cost, method: methodOf(key), compat: methodCompatibility(c, key), mult: methodEffectiveMult(c, key),
    owned: c.cultivationMethods.includes(key), rankOk: (c.sectRank || 0) >= minRank,
  })).filter(o => o.method);
}
export function learnSectMethod(c, key) {
  if (!c.sectKey) return mres(false, "You belong to no sect.");
  const o = sectMethodOffers(c).find(x => x.key === key);
  if (!o) return mres(false, "Your sect's scripture pavilion holds no such method.");
  if (o.owned) return mres(false, `You already know the ${o.method.name}.`);
  if (!o.rankOk) return mres(false, `The ${o.method.name} is entrusted only to ${D.SECT_RANKS[o.minRank][0]} and above.`);
  if ((c.contribution || 0) < o.cost) return mres(false, `The ${o.method.name} costs ${o.cost} contribution; you have ${c.contribution || 0}.`);
  c.contribution -= o.cost;
  return mres(true, `☯ The Scripture Pavilion elder unseals the ${o.method.name} for you${o.cost ? ` (−${o.cost} contribution)` : ""}.`, learnCultivationMethod(c, key, "sect pavilion"));
}
// Random method from a ruin/realm/auction: tier scaled by realm and fortune.
export function rollMethodDrop(c, rng, minTier = 2, maxTier = 5, element = null) {
  ensureCultivationMethods(c);
  let tier = 2 + Math.floor((c.realm || 0) / 3) + (rng.random() < 0.15 + (c.luck || 0) / 600 ? 1 : 0);
  tier = clamp(tier, minTier, maxTier);
  for (let t = tier; t >= minTier; t--) {
    const pool = D.CULTIVATION_METHODS.filter(m => m.tier === t && !m.imperial && !c.cultivationMethods.includes(m.key));
    if (!pool.length) continue;
    const pref = pool.filter(m => (element && m.affinities.includes(element)) || methodCompatibility(c, m.key).mult >= 1);
    return rng.choice(pref.length && rng.random() < 0.7 ? pref : pool).key;
  }
  return null;
}
// Clan Hall scriptures: the ancestral (Tier 1) method + methods enshrined by elders.
export function claimClanMethod(c, key = null) {
  const clan = ensureClan(c);
  const target = key || clan.ancestralMethod;
  const m = methodOf(target);
  if (!m) return mres(false, "The clan's scripture shelf holds no such method.");
  ensureCultivationMethods(c);
  if (c.cultivationMethods.includes(target)) return mres(false, `You already know the ${m.name}.`);
  if (target === clan.ancestralMethod) {
    if (!canClanAction(c, "claim_method")) return mres(false, `Clan rank too low: ${clanActionLockReason(c, "claim_method")}.`);
  } else {
    if (!clan.methods.includes(target)) return mres(false, "That method has not been enshrined in the Clan Hall.");
    if (!canClanAction(c, "claim_enshrined_method")) return mres(false, `Clan rank too low to study enshrined scriptures: ${clanActionLockReason(c, "claim_enshrined_method")}.`);
  }
  return mres(true, `Before the ancestral tablets you are handed the clan's ${m.name} (${m.cn}).`, learnCultivationMethod(c, target, "clan hall"));
}
export function enshrineClanMethod(c, key) {
  const clan = ensureClan(c);
  const m = methodOf(key);
  ensureCultivationMethods(c);
  if (!m || !c.cultivationMethods.includes(key)) return mres(false, "You can only enshrine a method you know.");
  if (!canClanAction(c, "enshrine_method")) return mres(false, `Clan rank too low: ${clanActionLockReason(c, "enshrine_method")}.`);
  if (key === clan.ancestralMethod || clan.methods.includes(key)) return mres(false, `The ${m.name} is already kept in the Clan Hall.`);
  clan.methods.push(key);
  creditClan(clan, 3 * m.tier, 5 * m.tier);
  note(c, `Enshrined the ${m.name} in the Clan Hall.`);
  return mres(true, `✦ You copy the ${m.name} (${m.cn}) onto jade and enshrine it in the Clan Hall — inner clansmen may now study it. (+${3 * m.tier} clan standing)`);
}
// A grown heir / reborn soul carries methods forward (owned list + active).
// `kin` (the forebears handing them down) applies the family alignment rule; a
// reborn soul carrying its own arts passes none.
export function inheritCultivationMethods(c, keys, preferActive = null, kin = null) {
  ensureCultivationMethods(c);
  if (kin) {
    keys = alignedMethods(c, keys || [], kin);
    if (preferActive && !keys.includes(preferActive)) preferActive = null;
  }
  for (const k of keys || []) if (methodOf(k) && !c.cultivationMethods.includes(k)) { c.cultivationMethods.push(k); if (kin) setMethodOrigin(c, k, "inherited"); }
  const curOk = methodOf(c.activeMethod) && methodCompatibility(c, c.activeMethod).usable;
  if (preferActive && c.cultivationMethods.includes(preferActive) && methodCompatibility(c, preferActive).usable && (c.realm || 0) >= methodOf(preferActive).minRealm
      && (!curOk || methodEffectiveMult(c, preferActive) >= methodEffectiveMult(c, c.activeMethod))) c.activeMethod = preferActive;
  else if (!curOk) c.activeMethod = bestMethodFor(c, c.cultivationMethods) || c.activeMethod;
  return c;
}
// Martial might from body cultivation — its own power base, independent of qi
// realm, so a body cultivator (even rootless) can grow truly strong.
export const bodyMartialBase = c => D.bodyRealmAt(c.bodyRealm || 0)[3];

/* --- the lesser stats given clear identities (Presence / Fortune / Spirit) ---
 * Charm is your presence and renown: a charismatic cultivator's deeds spread
 * further, their banner draws followers, and their allies fight the harder for
 * them. Luck is your fortune: it sweetens what the heavens hand you — loot,
 * pills, treasures — and softens the bite of ill chance. (Soul, the spirit pillar
 * opposite Constitution's body, drives the qi pool, qi regen and mental ward in
 * combat — see combat.js — as well as alchemy, talismans and the forging of arts.) */
export const presenceMult = c => 1 + (c.charm || 0) / 160;   // 1.0 .. ~2.0
export const fortuneMult = c => 1 + (c.luck || 0) / 160;     // 1.0 .. ~2.0
// Award fame for a public deed, amplified by your presence & birth renown. Returns the gain.
export function gainFame(c, base) { const g = Math.max(0, Math.round(base * presenceMult(c) * (1 + (birthModifiers(c).fameBonus || 0)))); c.reputation += g; return g; }

// Derived on demand so training, inheritance and every kind of save agree.
export function martialStats(actor, npc = false) {
  const attr = key => npc ? npcAttr(actor, key) : actor[key] || 0;
  const body = actor.bodyRealm || 0;
  const con = attr("constitution"), soul = attr("soul"), luck = attr("luck");
  return {
    strength: Math.round(0.8 * con + 0.5 * soul + 6 * body),
    agility: Math.round(luck * 0.6 + soul * 0.4 + 2 * body),
    endurance: con + 10 * body,
  };
}
export function basePower(c, includeEpithet = true) {
  const rf = c.realm * 10 + c.stage + 1;
  const base = Math.pow(rf, 2.1) + bodyMartialBase(c);
  const might = base * (1 + martialStats(c).strength / 100) + techAtkBonus(c) * rf;
  return might * (1 + (includeEpithet ? (activeEpithetBoon(c).atk || 0) + celestialModifier(c, "atkBonus") + (birthModifiers(c).atkBonus || 0) : 0));
}
export function power(c, includeEpithet = true) {
  return basePower(c, includeEpithet) * (1 + artifactAtkPct(c) + daoPowerBonus(c)) + beastPower(c);
}

/* ---------------------------- body cultivation --------------------------- */
// Tempering speed is driven by constitution and physique — not your root — so it
// is open to everyone, and the only road left to the rootless.
export function bodyTemperingSpeed(c) {
  const phys = D.PHYSIQUES.find(p => p[0] === c.physiqueKey);
  const manual = D.BODY_MANUALS[(c.bodyManual || 0) - 1];
  const bodyMult = (phys ? phys[3] : 1) * (1 + (D.physEffect(c).temperSpeed || 0)) * (1 + (manual?.bonus || 0));
  const stageDrag = Math.pow(0.93, c.bodyRealm || 0);   // each tier is a little harder
  return bodyMult * (0.6 + c.constitution / 60) * (1 + c.comprehension / 400) * 2.4 * stageDrag * (1 + (birthModifiers(c).bodyTemperBonus || 0));
}
export const bodyRealmCap = c => { const v = D.PHYSIQUE_BODY_CAP[c.physiqueKey]; return Math.min(D.BODY_REALMS.length - 1, Math.max(v ?? 4, c.reforgedBodyCap || 0, c.bodyRealm || 0)); };
export function bodyStudyOffer(c) {
  const cap = bodyRealmCap(c);
  if ((c.bodyRealm || 0) >= cap) {
    if (cap >= D.BODY_REALMS.length - 1) return null;
    return { name: "Reforge your physique", cost: 200 * cap ** 2, cap: cap + 1,
      effect: "Raise your limit to " + D.bodyRealmName(cap + 1) };
  }
  const manual = D.BODY_MANUALS[c.bodyManual || 0];
  if (!manual || (c.bodyRealm || 0) < manual.realm) return null;
  return { ...manual, effect: "+" + Math.round(manual.bonus * 100) + "% tempering (replaces previous manual)" };
}
export function studyBody(c) {
  const offer = bodyStudyOffer(c);
  if (!c.alive || !offer || !(c.spiritStones >= offer.cost)) return ["You cannot afford or learn this teaching."];
  c.spiritStones -= offer.cost;
  if (offer.cap) c.reforgedBodyCap = offer.cap;
  else c.bodyManual = (c.bodyManual || 0) + 1;
  const msg = offer.name + " · " + offer.effect + " (−" + offer.cost + " stones).";
  note(c, msg);
  return [msg];
}
export const canTemperMore = c => (c.bodyRealm || 0) < bodyRealmCap(c);
// Temper the body, advancing through body realms as the threshold is crossed.
export function temperBody(c, rng, intensity = 1.0) {
  const msgs = [];
  if (!c.alive) return msgs;
  purgeToxicity(c, intensity * 3);
  pushAll(msgs, advanceBodyTempering(c, bodyTemperingSpeed(c) * intensity * rng.uniform(0.9, 1.15)));
  if (!msgs.length) {
    if (!canTemperMore(c)) msgs.push(`You temper your body, but it has reached the very limit your ${D.PHYSIQUES.find(p => p[0] === c.physiqueKey)[1]} can bear — the ${D.bodyRealmName(c.bodyRealm)}.`);
    else msgs.push(`You temper your body through pain and iron. (${Math.floor(c.temper)}/${Math.floor(D.BODY_REALMS[(c.bodyRealm || 0) + 1][2])})`);
  }
  return msgs;
}
export function advanceBodyTempering(c, amount) {
  const msgs = [];
  c.temper = Math.min(D.BODY_REALMS[bodyRealmCap(c)][2], (c.temper || 0) + amount);
  while (canTemperMore(c) && c.temper >= D.BODY_REALMS[(c.bodyRealm || 0) + 1][2]) {
    c.bodyRealm = (c.bodyRealm || 0) + 1;
    recomputeMaxHp(c); recomputeMaxAge(c); if (c.hp < c.maxHp) c.hp = c.maxHp;
    const br = D.BODY_REALMS[c.bodyRealm];
    note(c, `Body realm broke through to ${br[0]} (${br[1]}).`);
    msgs.push(`⛰ Your body breaks through to the ${br[0]} (${br[1]})! Flesh and bone reforged.`);
  }
  const rootMessage = awakenTrueFiveRoot(c);
  if (rootMessage) msgs.push(rootMessage);
  return msgs;
}
const earnedTrueFiveRoot = (key, realm) => key === "none" && realm >= 7; // God-Body remains the True Five milestone

export function awakenTrueFiveRoot(c) {
  if (!c.alive || !earnedTrueFiveRoot(c.root?.key, c.bodyRealm)) return "";
  const [key, display, multiplier, comprehensionBonus, , blurb] = D.TRUE_FIVE_ROOT;
  const gain = comprehensionBonus - (c.root.comprehensionBonus ?? -5);
  // The physique's qi affinity still flows through the reforged root.
  c.root = { key, display, baseMultiplier: multiplier, multiplier: Math.round(multiplier * physiqueQiMult(c) * 1000) / 1000,
    comprehensionBonus, elements: D.ELEMENTS.slice(), blurb };
  c.comprehension = Math.min(160, c.comprehension + gain);
  recomputeMaxAge(c);
  const message = "⛰ Your mortal veins open into a True Five Root. All five elements now answer your breath.";
  if (c.log) note(c, message);
  return message;
}
export const karmaLabelFor = c => D.karmaLabel(c.karma);

export function recomputeMaxHp(c) {
  const rf = c.realm * 10 + c.stage + 1;
  const br = D.bodyRealmAt(c.bodyRealm || 0);
  c.maxHp = ((40 + c.constitution * 1.5 + rf * 12) * (1 + br[4]) * (1 + martialStats(c).endurance / 1000) + bodyMartialBase(c) * 0.12) *
    (1 - scarPenalty(c, "hpPen")) * (1 + (D.BLOODLINE_BY_KEY[c.bloodline?.key]?.hpPerRank || 0) * (c.bloodline?.rank || 0));
  c.hp = c.hp > 0 ? Math.min(c.hp, c.maxHp) : c.maxHp;
}
// Lifespan = your qi realm's span, lengthened by a tempered body, birth omens/synergies, and longevity pills.
export function recomputeMaxAge(c) {
  c.maxAge = D.REALMS[c.realm][3] + D.bodyRealmAt(c.bodyRealm || 0)[5] + (c.longevityBonus || 0) + (birthModifiers(c).lifespanBonus || 0);
}
function note(c, text) { c.log.push([c.age, text]); }

export function beastTier(b) {
  const r = b.rank || (b.power < 200 ? 1 : b.power < 2000 ? 2 : b.power < 20000 ? 3 : b.power < 200000 ? 4 : 5);
  return D.beastRankName(r);
}
// Back-fill the progression fields on a beast (older saves / freshly-tamed).
export const rollBeastTrait = rng => weightedChoice(rng, D.BEAST_TRAITS, 4)[0];
export const beastTraitOf = b => (b && b.trait && D.BEAST_TRAIT_BY_KEY[b.trait]) ? b.trait : null;
export function normalizeBeast(b) {
  if (!b) return b;
  if (b.rank == null) b.rank = (b.power < 200 ? 1 : b.power < 2000 ? 2 : b.power < 20000 ? 3 : b.power < 200000 ? 4 : 5);
  if (b.bond == null) b.bond = b.loyalty != null ? b.loyalty : 50;
  if (b.baseSpecies == null) b.baseSpecies = b.species;
  if (b.element === undefined) b.element = D.beastElement(b.species);
  if (b.exp == null) b.exp = 0;
  if (b.fedThisYear == null) b.fedThisYear = 0;
  return b;
}

/* ------------------------- birth generation ------------------------------ */
function makeName(rng) {
  let given = rng.choice(D.GIVEN_FIRST);
  if (rng.random() < 0.6) given += rng.choice(D.GIVEN_SECOND);
  return `${rng.choice(D.SURNAMES)} ${given}`;
}
const rollBirthRoot = rng => weightedChoice(rng, D.ROOT_TYPES, 4);
// Each birth root's cultivation multiplier is its base value × a roll in this range.
export const ROOT_MULT_ROLL = [0.9, 1.12];
function rollRoot(rng, forcedKey) {
  const row = D.ROOT_CATALOG.find(r => r[0] === forcedKey) || rollBirthRoot(rng);
  const [key, display, mult0, comp, , blurb] = row;
  let elements = [];
  if (key === "waste" || key === D.TRUE_FIVE_ROOT[0]) elements = D.ELEMENTS.slice();
  else if (key === "quad") elements = rng.sample(D.ELEMENTS, 4);
  else if (key === "triple") elements = rng.sample(D.ELEMENTS, 3);
  else if (key === "dual") elements = rng.sample(D.ELEMENTS, 2);
  else if (key === "heavenly") elements = [rng.choice(D.ELEMENTS)];
  else if (key === "swordroot") elements = ["Metal"];
  else if (key === "thunderroot") elements = ["Lightning"];
  else if (key === "iceroot") elements = ["Ice"];
  else if (key === "voidroot") elements = ["Void"];
  else if (key === "variant") elements = [rng.choice(D.VARIANT_ELEMENTS)];
  else if (key === "chaos") elements = ["Chaos"];
  else if (key === "heavenly_jade") elements = D.HEAVENLY_JADE_ELEMENTS.slice();
  const mult = Math.round(mult0 * rng.uniform(ROOT_MULT_ROLL[0], ROOT_MULT_ROLL[1]) * 1000) / 1000;
  return { key, display, multiplier: mult, comprehensionBonus: comp, elements, blurb };
}

/* --------------------------- romance orientation --------------------------- */
export function normalizeOrientation(v) {
  return D.ORIENTATIONS.some(o => o.key === v) ? v : "opposite";
}
// The sex of a new suitor or dao companion, honouring the character's preference.
export function preferredPartnerSex(c, rng) {
  const own = c?.sex === "female" ? "female" : "male";
  const ori = normalizeOrientation(c?.orientation);
  if (ori === "same") return own;
  if (ori === "any") return (rng ? rng.random() : Math.random()) < 0.5 ? "female" : "male";
  return own === "female" ? "male" : "female";
}
export function matchesOrientation(c, npc) {
  const ori = normalizeOrientation(c?.orientation);
  if (!npc?.sex || ori === "any") return true;
  const own = c?.sex || "male";
  return ori === "same" ? npc.sex === own : npc.sex !== own;
}

function newCharacter() {
  return {
    saveVersion: 2, martialVersion: 1, name: "Nameless", age: 0, root: null, orientation: "opposite",
    physiqueKey: "ordinary", physiqueName: "", physiqueBlurb: "",
    backgroundKey: "peasant", backgroundName: "", backgroundBlurb: "",
    omen: "", omenIndex: 6, omenKey: "unnoticed",
    natalConstellation: null, destinies: [], birthSynergies: [], birthGrade: "mortal",
    birthplace: "", birthLocId: null,
    appearanceKey: "ordinary", appearanceName: "", appearanceBlurb: "",
    comprehension: 30, constitution: 30, soul: 30, luck: 30, charm: 30,
    realm: 0, stage: 0, qi: 0, maxAge: 80, bodyRealm: 0, temper: 0, longevityBonus: 0,
    spiritStones: 0, reputation: 0, techniques: ["basic_breathing"], inventory: [], pills: 0,
    sectKey: null, sectRank: 0, contribution: 0, sectMissions: 0, sectJoinedAge: null, titles: [], epithets: [], relationships: [],
    herbs: 0, healingPills: 0, breakthroughPills: 0, alchemySkill: 0, talismans: {},
    artifacts: [], equipment: {}, refinement: {}, equippedArtifact: null, beast: null, abode: 0, abodeRegion: null, ownSect: null, legacySect: null,
    daos: [], daoLevels: {}, daoFocus: null, daoInsight: 0, daoHeart: 10, karma: 0, reincarnationCount: 0, arcs: {}, arcTriggers: [], rebornBond: null,
    world: null, location: 0, abodeLocation: null, priceMult: 1, journeyTo: null,
    movementArts: [], moveMastery: {}, customTechs: [],
    mastery: {},
    nobility: defaultNobility(),
    ...cosmosDefaults(),
    ...celestialDefaults(),
    ...forbiddenArcanaDefaults(),
    hp: 50, maxHp: 50, alive: true, causeOfDeath: "", log: [],
  };
}

function cosmosDefaults() {
  return {
    arraySkill: 0, battleArrays: {}, abodeWard: null, sectWard: null,
    customArtifacts: [], natalTreasure: null, weaponSpirit: null,
    pendingAuctionAmbush: null, intel: { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null },
    feuds: [], favorAid: {}, clan: null, statePreceptor: null, mortalWarAge: null,
    pillToxicity: 0, pillGrades: {}, daoScars: [], enlightenmentDone: {},
    specialties: {}, spiritWillSealed: false, willMessage: "", heavenlySuppression: 0,
    flame: null, discoveredFlames: [], gardenPlots: [], puppet: null,
    caravan: null, caravansCompleted: 0, merchantFavor: {},
    activeBrew: null, lastBanquetAge: null, tribulationStance: "standard",
    sectTreaties: {}, soulLanterns: [], realmAtlas: {}, steleFragments: {},
    decipheredSteles: [], activeEpithetId: null, karmicAttackResonance: 0,
  };
}

export function migrateSave(c, rng = new RNG()) {
  const legacy = (c.saveVersion || 0) < 2;
  const migrateMartial = !c.martialVersion;
  // Minimal legacy records lack the inputs to recompute a meaningful max HP.
  const canRescaleHp = [c.realm, c.stage, c.constitution].every(Number.isFinite);
  const hpFraction = c.maxHp > 0 && Number.isFinite(c.hp) ? clamp(c.hp / c.maxHp, 0, 1) : 1;
  if (migrateMartial) migrateMartialStats(c);
  if (c.nobility) delete c.nobility.throneWar; // battles do not resume on load
  c.orientation = normalizeOrientation(c.orientation);
  if (legacy) {
    c.daoHeart ??= Math.round((c.soul || 30) * 0.25);
    const defaults = newCharacter();
    for (const [field, value] of Object.entries(defaults)) {
      if (field === "nobility") continue;          // derived from the background by ensureNobility below
      if (c[field] === undefined || (typeof value === "number" && !Number.isFinite(c[field]))) c[field] = value;
    }
    c.root ??= rollRoot(rng, "none");
    c.happiness ??= 55;
    c.health ??= 60;
    c.awakened ??= true;
    c.firedEvents ??= [];
    c.eventCooldowns ??= {};
    if (!Array.isArray(c.arcTriggers)) c.arcTriggers = [];
    if (!c.arcs || typeof c.arcs !== "object") c.arcs = {};
    c.talismans ??= {};
    c.generation ??= 1;
    c.sex ??= "male";
    if (c.sectKey && c.sectJoinedAge == null) c.sectJoinedAge = c.age;
    c.era ??= D.eraAt(c.era)[0];
    c.eraYears ??= 30;
    if (c.beast) {
      if (!Number.isFinite(c.beast.power)) c.beast.power = 1;
      if (c.beast.alive && !c.beast.trait) c.beast.trait = rollBeastTrait(rng);
      normalizeBeast(c.beast);
    }
    if (c.ownSect) c.ownSect.library ??= [];
    c.region ??= "azuredomain";
  }
  // Family support ledger (life.js askFamilySupport): requests granted this year.
  if (!c.familyAid || typeof c.familyAid !== "object" || !Number.isFinite(c.familyAid.count)) c.familyAid = { age: -99, count: 0 };
  const defaults = cosmosDefaults();
  for (const [key, value] of Object.entries(defaults)) c[key] ??= value;
  migrateCelestialState(c);
  migrateForbiddenArcana(c);
  // Backfill Birth Overhaul fields on legacy saves without disturbing stats
  if (!Number.isInteger(c.omenIndex) || !D.BIRTH_OMENS[c.omenIndex] || (c.omen && D.BIRTH_OMENS[c.omenIndex][0] !== c.omen)) {
    const foundIdx = D.BIRTH_OMENS.findIndex(o => o[0] === c.omen);
    c.omenIndex = foundIdx >= 0 ? foundIdx : 6;
  }
  c.omenKey = D.omenImprintAt(c.omenIndex).key;
  if (!c.natalConstellation || !Object.hasOwn(D.CONSTELLATION_BY_KEY, c.natalConstellation)) {
    let h = 0;
    for (const ch of String(c.name || "soul")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    c.natalConstellation = D.CONSTELLATIONS[h % D.CONSTELLATIONS.length].key;
  }
  if (!Array.isArray(c.destinies)) c.destinies = [];
  c.destinies = c.destinies.filter((k, i, a) => Object.hasOwn(D.DESTINY_BY_KEY, k) && a.indexOf(k) === i);
  c.birthSynergies = D.evaluateBirthSynergies(c);
  c.birthGrade = D.computeBirthGrade(c).key;
  c.birthplace ??= "";
  c.birthLocId ??= null;
  c.intel = { ...defaults.intel, ...c.intel };
  c.customArtifacts = c.customArtifacts.map(customArtifactRecord);
  for (const key of ["arraySkill", "pillToxicity", "heavenlySuppression"])
    c[key] = clamp(Number.isFinite(c[key]) ? c[key] : 0, 0, 100);
  ensureEquipment(c);
  ensureDaos(c);
  World.ensureWorld(c, rng);
  // Phase 6: fog of war and expedition discoveries (legacy saves gain background knowledge once).
  Hexcrawl.ensureExploration(c);
  // Phase 7: event consequences awaiting follow-up and the player's battle records (idempotent).
  if (!Array.isArray(c.eventConsequences)) c.eventConsequences = [];
  if (!Array.isArray(c.battleRecords)) c.battleRecords = [];
  if (!c.factionRelations || typeof c.factionRelations !== "object" || Array.isArray(c.factionRelations)) c.factionRelations = {};
  if (!Array.isArray(c.recoveredRelics)) c.recoveredRelics = [];
  // In older saves the population limit also marked an initialized society.
  if (c.world.npcPopulationCap != null) {
    c.world.npcHousesSeeded = true;
    delete c.world.npcPopulationCap;
  }
  ensureMarketDemand(c);
  ensureCosmos(c.world);
  const legacyCapital = c.world.capitalLocId == null;
  ensureClan(c);
  syncUnifiedNpcs(c);
  ensurePopulation(c, rng);
  seedOverseasHouseholds(c);
  seedFactionResidents(c);
  restoreFamilyBirths(c);
  migrateImperialBirth(c, legacyCapital);
  migrateRootMultiplier(c);
  awakenTrueFiveRoot(c);
  normalizePopulationCeilings(c);
  if (c.root?.key === "heavenly_jade") c.root.elements = D.HEAVENLY_JADE_ELEMENTS.slice();
  ensureCultivationMethods(c);   // legacy cultivators receive a compatible starter method
  ensureClan(c);
  ensureNobility(c);
  ensureEmpire(c, rng);
  syncHousehold(c);
  syncFamilyTree(c);
  seedWorldEchoes(c);
  if (migrateMartial && canRescaleHp) {
    recomputeMaxHp(c);
    c.hp = c.maxHp * hpFraction;
  }
  if (legacy) c.saveVersion = 2;
  return c;
}

// Older saves folded the physique's qi affinity into root.multiplier without
// recording the root's own share; and a True Five Root earned before this fix
// dropped the physique's affinity altogether. Record / restore both.
function migrateRootMultiplier(c) {
  const root = c.root;
  if (!root || Number.isFinite(root.baseMultiplier)) return;
  const q = physiqueQiMult(c);
  if (root.key === D.TRUE_FIVE_ROOT[0] && root.multiplier === D.TRUE_FIVE_ROOT[2]) {
    root.baseMultiplier = root.multiplier;
    root.multiplier = Math.round(root.multiplier * q * 1000) / 1000;
  } else root.baseMultiplier = Math.round(root.multiplier / q * 1000) / 1000;
}

// Roll 2-3 distinct Innate Destinies biased by origin, root, physique, favor & past life.
export function rollBirthDestinies(c, rng, opts = {}) {
  const chosen = [];
  const pushUnique = key => {
    if (key && Object.hasOwn(D.DESTINY_BY_KEY, key) && !chosen.includes(key)) chosen.push(key);
  };
  if (Array.isArray(opts.destinyKeys)) for (const k of opts.destinyKeys) pushUnique(k);
  if (opts.destinyKey) pushUnique(opts.destinyKey);

  const favor = Number.isFinite(opts.favor) ? Math.max(0, opts.favor) : 0;
  const past = opts.pastLife || null;
  const thirdChance = clamp(0.26 + favor * 0.01 + (past ? Math.min(0.25, (past.realm || 0) * 0.03) : 0), 0.20, 0.65);
  const targetCount = Math.max(chosen.length, rng.random() < thirdChance ? 3 : 2);

  const prof = D.BACKGROUND_PROFILES?.[c.backgroundKey];
  const biasTags = new Set(prof?.destinyBias || []);
  for (const el of c.root?.elements || []) biasTags.add(el.toLowerCase());
  if (c.root?.key === "swordroot" || c.physiqueKey === "swordheart") biasTags.add("blade");
  if (c.root?.key === "none" || ["sturdy", "titan", "dragon", "jade_dragon", "immortal"].includes(c.physiqueKey)) biasTags.add("body");
  if (past) {
    biasTags.add("reborn");
    if ((past.karma || 0) >= 60) biasTags.add("righteous");
    if ((past.karma || 0) <= -60) biasTags.add("demon");
  }

  while (chosen.length < targetCount) {
    const pool = D.BIRTH_DESTINIES.filter(d => !chosen.includes(d.key));
    if (!pool.length) break;
    const weights = pool.map(d => {
      let w = d.weight;
      if ((d.tags || []).some(t => biasTags.has(t))) w *= 1.85;
      if (favor > 0 && (d.tier === "earth" || d.tier === "heaven" || d.tier === "immortal")) {
        w *= 1 + Math.min(0.8, favor * (d.tier === "immortal" ? 0.03 : 0.02));
      }
      if (past && (past.realm || 0) >= 4) {
        if (d.key === "ancient_reincarnator") w *= 2.8;
        if ((d.daoBias || []).some(dk => (past.daos || []).includes(dk))) w *= 1.8;
      }
      if (past && (past.karma || 0) >= 60 && d.tier === "karmic" && d.key === "crimson_karma") w *= 0.4;
      if (past && (past.karma || 0) <= -60 && d.key === "crimson_karma") w *= 2.0;
      return Math.max(1, w);
    });
    const picked = rng.choices(pool, weights);
    if (picked) chosen.push(picked.key);
  }
  return chosen;
}

function rollNatalConstellation(c, rng, forcedKey) {
  if (forcedKey && Object.hasOwn(D.CONSTELLATION_BY_KEY, forcedKey)) return forcedKey;
  const rootEls = new Set(c.root?.elements || []);
  for (const element of D.physiqueElements(c)) rootEls.add(element);
  const weights = D.CONSTELLATIONS.map(con => {
    let w = 10;
    if (rootEls.has(con.element)) w += 10;
    if (con.key === "purple_tenuity") {
      if (c.backgroundKey === "imperial_heir") w += 22;
      else if (c.backgroundKey === "royal") w += 12;
    }
    if (c.backgroundKey === "demon" && con.key === "seven_killings") w += 10;
    if (c.backgroundKey === "hermit" && con.key === "lonely_heaven") w += 8;
    return w;
  });
  return rng.choices(D.CONSTELLATIONS, weights).key;
}

function applyBirthGrants(c, brng, fistHeir) {
  const prof = D.BACKGROUND_PROFILES?.[c.backgroundKey];
  if (prof) {
    if (prof.karma) c.karma += prof.karma;
    if (prof.daoHeart) c.daoHeart = clamp((c.daoHeart || 10) + prof.daoHeart, 0, DAO_HEART_MAX);
    if (prof.skills) {
      if (prof.skills.alchemySkill) c.alchemySkill = Math.max(c.alchemySkill || 0, prof.skills.alchemySkill);
      if (prof.skills.arraySkill) c.arraySkill = clamp((c.arraySkill || 0) + prof.skills.arraySkill, 0, 100);
      if (prof.skills.weaponIntent) {
        c.weaponIntent = { style: prof.skills.weaponStyle || "sword", exp: (c.weaponIntent?.exp || 0) + prof.skills.weaponIntent };
      }
    }
    const res = fistHeir ? { ...prof.resources, artifact: "jade_gauntlets", technique: "vajra_fist" } : prof.resources || {};
    if (fistHeir) c.weaponIntent.style = "fist";
    if (res.herbs) c.herbs += res.herbs;
    if (res.pills) c.pills += res.pills;
    if (res.healingPills) c.healingPills += res.healingPills;
    if (res.breakthroughPills) c.breakthroughPills += res.breakthroughPills;
    if (res.talismans) {
      for (const [tk, cnt] of Object.entries(res.talismans)) c.talismans[tk] = (c.talismans[tk] || 0) + cnt;
    }
    if (res.technique && D.TECHNIQUES[res.technique] && !c.techniques.includes(res.technique)) c.techniques.push(res.technique);
    if (res.movementArt && D.MOVEMENT_BY_KEY[res.movementArt] && !c.movementArts.includes(res.movementArt)) c.movementArts.push(res.movementArt);
    if (res.artifact && D.ARTIFACT_BY_KEY[res.artifact] && !c.artifacts.includes(res.artifact)) acquireArtifact(c, res.artifact);
    if (res.recommendToken) {
      c._scouted = true;
      if (!c.inventory.includes("Jade Recommendation Token")) c.inventory.push("Jade Recommendation Token");
    }
  }

  const imp = D.omenImprintAt(c.omenIndex);
  if (imp) {
    if (imp.startDaoHeart) c.daoHeart = clamp((c.daoHeart || 10) + imp.startDaoHeart, 0, DAO_HEART_MAX);
    if (imp.startKarma) c.karma += imp.startKarma;
    if (imp.startStones) c.spiritStones += imp.startStones;
  }

  if (c.root?.key === "iceroot") c.daoHeart = clamp((c.daoHeart || 10) + 8, 0, DAO_HEART_MAX);

  let clanStandingBonus = 0;
  for (const dk of c.destinies || []) {
    const g = D.DESTINY_BY_KEY[dk]?.startGrant;
    if (!g) continue;
    if (g.weaponIntent) {
      c.weaponIntent = { style: g.weaponStyle || c.weaponIntent?.style || "sword", exp: (c.weaponIntent?.exp || 0) + g.weaponIntent };
    }
    if (g.alchemySkill) c.alchemySkill = (c.alchemySkill || 0) + g.alchemySkill;
    if (g.arraySkill) c.arraySkill = clamp((c.arraySkill || 0) + g.arraySkill, 0, 100);
    if (g.herbs) c.herbs += g.herbs;
    if (g.stones) c.spiritStones += g.stones;
    if (g.pills) c.pills += g.pills;
    if (g.starCores) c.starCores = (c.starCores || 0) + g.starCores;
    if (g.karma) c.karma += g.karma;
    if (g.daoHeart) c.daoHeart = clamp((c.daoHeart || 10) + g.daoHeart, 0, DAO_HEART_MAX);
    if (g.reputation) c.reputation += g.reputation;
    if (g.clanStanding) clanStandingBonus += g.clanStanding;
    if (g.movementArt && D.MOVEMENT_BY_KEY[g.movementArt] && !c.movementArts.includes(g.movementArt)) c.movementArts.push(g.movementArt);
    if (g.discoverFlame && D.FLAME_BY_KEY[g.discoverFlame]) discoverFlame(c, g.discoverFlame);
    if (g.recommendToken) {
      c._scouted = true;
      if (!c.inventory.includes("Jade Recommendation Token")) c.inventory.push("Jade Recommendation Token");
    }
    if (g.awakenBloodline && !c.bloodline) {
      c.latentBloodline = preferredBloodlineForBirth(c, brng);
    }
  }
  return clanStandingBonus;
}

// `opts` may force any birth choice: { rootKey, physiqueKey, backgroundKey,
// appearanceKey, omenIndex, constellationKey, destinyKey, destinyKeys,
// eraKey, favor, pastLife }. Anything omitted is rolled at random.
// `opts.fateSeed` (a number) gives every birth facet its own independent stream,
// so the character creator can change one selection (say, the physique) without
// re-rolling unrelated ones (the base attribute rolls, the appearance, the omen…).
export function generateCharacter(rng, name, opts = {}) {
  const fateSeed = Number.isFinite(opts.fateSeed) ? opts.fateSeed >>> 0 : null;
  const stream = tag => fateSeed == null ? rng : new RNG(hashStr(`${fateSeed}|${tag}`));
  const pick = (table, wi, key, r) => key ? (table.find(row => row[0] === key) || weightedChoice(r, table, wi)) : weightedChoice(r, table, wi);
  const c = newCharacter();
  c.name = name || makeName(stream("name"));
  c.orientation = normalizeOrientation(opts.orientation ?? opts.pastLife?.orientation);
  const [bk, bdisp, bblurb, rep, stones, items] = pick(D.BACKGROUNDS, 6, opts.backgroundKey, stream("background"));
  c.backgroundKey = bk; c.backgroundName = bdisp; c.backgroundBlurb = bblurb;
  c.reputation = rep; c.spiritStones = stones; c.inventory = items.slice();

  // Life creation resolves the world and the parental pair before rolling
  // the child. Succession already has an heir and reuses the existing world.
  let line;
  if (opts.newLife || opts.worldConfig || opts.houseKey) {
    const seed = fateSeed ?? rng.s;
    World.seedWorld(c, new RNG(opts.worldConfig?.seed ?? hashStr("map|" + seed)), opts.worldConfig);
    line = Lineage.prepare(c, opts, new RNG(hashStr("birth|" + seed)), !!name);
  }
  const genes = c.birthGenome;
  c.root = rollRoot(stream("root"), opts.rootKey === D.TRUE_FIVE_ROOT[0] ? undefined : opts.rootKey || genes?.rootKey);
  const [pk, pdisp, pblurb, , qiM] = pick(D.PHYSIQUES, 7, opts.physiqueKey || genes?.physiqueKey, stream("physique"));
  c.physiqueKey = pk; c.physiqueName = pdisp; c.physiqueBlurb = pblurb;

  let omenRow, omenIdx;
  const omenRng = stream("omen");
  if (opts.omenIndex != null && D.BIRTH_OMENS[opts.omenIndex]) {
    omenIdx = opts.omenIndex;
    omenRow = D.BIRTH_OMENS[omenIdx];
  } else if (opts.pastLife && Math.abs(opts.pastLife.karma || 0) >= 60) {
    const karmicDir = (opts.pastLife.karma || 0) >= 60 ? 1 : -1;
    const weights = D.BIRTH_OMENS.map((o, i) => {
      const ausp = D.omenImprintAt(i).auspice || 0;
      let w = o[5];
      if (karmicDir > 0 && ausp > 0) w *= 1.6;
      if (karmicDir < 0 && ausp < 0) w *= 1.8;
      return w;
    });
    omenRow = omenRng.choices(D.BIRTH_OMENS, weights);
    omenIdx = D.BIRTH_OMENS.indexOf(omenRow);
  } else {
    omenRow = weightedChoice(omenRng, D.BIRTH_OMENS, 5);
    omenIdx = D.BIRTH_OMENS.indexOf(omenRow);
  }
  c.omen = omenRow[0];
  c.omenIndex = omenIdx >= 0 ? omenIdx : 6;
  c.omenKey = D.omenImprintAt(c.omenIndex).key;

  const [ak, adisp, , ablurb] = pick(D.APPEARANCES, 4, opts.appearanceKey || genes?.appearanceKey, stream("appearance"));
  c.appearanceKey = ak; c.appearanceName = adisp; c.appearanceBlurb = ablurb;

  // The five birth attributes, built from one shared recipe (see birthAttributes):
  // base roll → omen → root → upbringing on the birth curve, then the physique.
  const attrRng = stream("attributes");
  const rolls = Object.fromEntries(BIRTH_ATTRS.map(a => [a, rollAttribute(attrRng)]));
  if (genes) for (const a of BIRTH_ATTRS) {
    // Convert the inherited value back onto the raw birth curve, then
    // combine it with individual variance before upbringing and physique.
    const inherited = BIRTH_PRE_MAX * Math.pow(clamp((genes[a]-BIRTH_FLOOR)/(BIRTH_TIER_CAP-BIRTH_FLOOR),0,1),1/BIRTH_GAMMA);
    rolls[a] = clamp(Math.round((rolls[a]+inherited)/2),1,100);
  }
  const birth = birthAttributes(c, rolls);
  for (const a of BIRTH_ATTRS) c[a] = birth[a].total;
  c.birthAttrs = birth;
  // A physique's qi affinity speeds cultivation through the root; keep the root's
  // own multiplier alongside so the two can be shown (and re-applied) separately.
  c.root.baseMultiplier = c.root.multiplier;
  if (qiM !== 1.0) c.root.multiplier = Math.round(c.root.multiplier * qiM * 1000) / 1000;

  // Dedicated deterministic sub-RNG seeded from the birth roll so we never perturb downstream rng state
  const bSeedStr = fateSeed != null ? `fate|${fateSeed}|${c.name}` : `${c.name}|${c.root?.key}|${c.root?.multiplier}|${c.physiqueKey}|${c.backgroundKey}|${c.omenIndex}|${c.appearanceKey}|${c.comprehension},${c.constitution},${c.soul},${c.luck},${c.charm}`;
  let bHash = 2166136261 >>> 0;
  for (let i = 0; i < bSeedStr.length; i++) bHash = Math.imul(bHash ^ bSeedStr.charCodeAt(i), 16777619) >>> 0;
  const brng = new RNG(bHash);
  c.natalConstellation = rollNatalConstellation(c, brng, opts.constellationKey);
  if (bk === "imperial_heir") c.bloodline = { key: "azure_dragon", rank: 1, purity: 20 };
  else if (genes?.bloodlineKey) c.latentBloodline = genes.bloodlineKey;
  c.destinies = rollBirthDestinies(c, brng, !opts.destinyKey && genes?.destinyKey
    ? { ...opts, destinyKey:genes.destinyKey } : opts);
  const clanStandingBonus = applyBirthGrants(c, brng, bk === "imperial_heir" && opts.weaponStyle === "fist");
  const rootKarma = D.ROOT_EFFECTS[c.root.key]?.startKarma;
  if (rootKarma) c.karma = Math.max(rootKarma, (c.karma || 0) + rootKarma);
  if (opts.eraKey && D.ERA_BY_KEY[opts.eraKey]) {
    c.era = opts.eraKey;
    c.eraYears = 25 + brng.randint(0, 30);
  }
  c.birthSynergies = D.evaluateBirthSynergies(c);
  c.birthGrade = D.computeBirthGrade(c).key;

  recomputeMaxAge(c);
  recomputeMaxHp(c);
  // The map's sampling budget must not shift the player's later fate rolls.
  if (line) {
    ensureCosmos(c.world);
    seedWorldEchoes(c);
  } else {
    const worldSeed = rng.randint(0, 0xffffffff);
    World.seedWorld(c, new RNG(opts.worldConfig?.seed ?? worldSeed), opts.worldConfig);
    const seeded = Object.getOwnPropertyDescriptor(c, "world");
    Object.defineProperty(c, "world", {
      ...seeded,
      get() {
        const world = ensureCosmos(seeded.get());
        seedWorldEchoes(c);
        return world;
      },
    });
  }
  c.cultivationMethods = null; ensureCultivationMethods(c);   // background starter breathing method (or none)
  c.clan = null; ensureClan(c);
  if (line) {
    Lineage.settle(c,line);
    bindClanRoster(c);
    syncFamilyTree(c);
  }
  if (clanStandingBonus > 0 && c.clan) c.clan.standing += clanStandingBonus;
  c.nobility = birthNobility(c);
  const gradeObj = D.computeBirthGrade(c);
  const natalObj = D.CONSTELLATION_BY_KEY[c.natalConstellation];
  note(c, `Born as ${c.name}, ${c.backgroundName} (${gradeObj.name} · ${gradeObj.cn}).`);
  note(c, `Spiritual root: ${c.root.display}.`);
  if (natalObj) note(c, `Natal Star: ${natalObj.name} (${natalObj.cn}).`);
  if (c.destinies.length) note(c, `Innate Destinies: ${c.destinies.map(k => D.DESTINY_BY_KEY[k]?.name || k).join(", ")}.`);
  if (c.birthSynergies.length) note(c, `Birth Resonance: ${c.birthSynergies.map(k => D.BIRTH_SYNERGY_BY_KEY[k]?.name || k).join(", ")}.`);
  return c;
}

/* ------------------------------- genetics -------------------------------- */
// Children inherit a blend of BOTH parents: spiritual-root tier (with mutation),
// special physiques that can run in a bloodline, looks, and core attributes.
const GENO_SPECIALS = ["sturdy", "spirit", "yin", "yang", "dao", "phoenix", "gale", "swordheart", "titan", "dragon", "immortal"];
const apprIdx = key => { const i = D.APPEARANCES.findIndex(a => a[0] === key); return i < 0 ? 2 : i; };
const genomeShape = (rootKey, physiqueKey, appearanceKey, comp, con, soul, luck, charm, destinyKey = null) =>
  ({ rootKey, physiqueKey, appearanceKey, comprehension: comp, constitution: con, soul, luck, charm, destinyKey });

const heritablePhysique = key => key === "jade_dragon" || GENO_SPECIALS.includes(key);

const GENOME_ATTRIBUTE_VALUES = Array.from({ length: 101 }, (_, raw) => birthTierValue(raw));
const rollGenomeAttribute = rng => GENOME_ATTRIBUTE_VALUES[rollAttribute(rng)];
const GENOME_PHYSIQUE_WEIGHTS = D.PHYSIQUES.map(row => row[7]);
const GENOME_APPEARANCE_WEIGHTS = D.APPEARANCES.map(row => row[4]);

// A latent, unrevealed genome for an NPC (a spouse's heritable talent).
export function rollGenome(rng) {
  const [rootKey] = rollBirthRoot(rng);
  // The genome holds a soul's *birth* attributes — low on the ladder (tiers 1..3),
  // just like a freshly rolled player; a long cultivation life raises them (npcAttr).
  // A special physique strengthens body and soul exactly as it does a player's birth.
  const phys = rng.choices(D.PHYSIQUES, GENOME_PHYSIQUE_WEIGHTS);
  return genomeShape(rootKey, phys[0], rng.choices(D.APPEARANCES, GENOME_APPEARANCE_WEIGHTS)[0],
    rollGenomeAttribute(rng), physiqueBirthValue(rollGenomeAttribute(rng), phys[3]), physiqueBirthValue(rollGenomeAttribute(rng), phys[5]),
    rollGenomeAttribute(rng), rollGenomeAttribute(rng));
}
// The player's own heritable genome (including one heritable Innate Destiny, if any),
// their awakened bloodline and any imperial blood.
export const playerGenome = c => {
  const heritable = (c.destinies || []).find(k => D.DESTINY_BY_KEY[k]?.heritable) || null;
  const g = genomeShape(c.root ? c.root.key : "waste", c.physiqueKey || "ordinary",
    c.appearanceKey || "ordinary", c.comprehension, c.constitution, c.soul, c.luck, c.charm, heritable);
  g.bloodlineKey = c.bloodline && Object.hasOwn(D.BLOODLINE_BY_KEY, c.bloodline.key) ? c.bloodline.key
    : (c.latentBloodline && Object.hasOwn(D.BLOODLINE_BY_KEY, c.latentBloodline) ? c.latentBloodline : null);
  g.bloodlinePurity = c.bloodline?.purity || 0;
  g.imperialBlood = hasDragonConcord(c);
  if (c.inbred) g.inbred = true;
  g.potential = genomeQuality(g);
  return g;
};

// How fine a genome is, 0..100: root tier, a special physique, the five birth
// attributes, an awakened bloodline, a heritable destiny and imperial blood.
export function genomeQuality(g) {
  if (!g) return 0;
  if (Number.isFinite(g.potential)) return clamp(Math.round(g.potential), 0, 100);
  const rootT = g.rootKey === "none" ? -1 : (D.ROOT_TIER[g.rootKey] || 0);
  const attrs = ["comprehension", "constitution", "soul", "luck", "charm"].reduce((a, k) => a + (Number(g[k]) || 0), 0) / 5;
  let q = 12 + Math.max(0, rootT) * 8 + clamp((attrs - 20) * 0.45, 0, 24);
  if (rootT < 0) q -= 8;
  if (heritablePhysique(g.physiqueKey)) q += 10;
  if (g.bloodlineKey) q += 8 + Math.round((g.bloodlinePurity || 0) / 20);
  if (g.destinyKey) q += 6;
  if (g.imperialBlood) q += 4;
  return clamp(Math.round(q), 0, 100);
}

export function inheritGenome(ga, gb, rng) {
  // Lineage can improve ordinary spiritual roots. Mortal Veins and prodigy
  // roots keep their population-wide birth odds even in powerful families.
  const qa = genomeQuality(ga), qb = genomeQuality(gb);
  const parentQ = (qa + qb) / 2;
  const lift = clamp((parentQ - 35) / 100, -0.15, 0.45);           // -0.15 .. +0.45
  const ta = D.ROOT_TIER[ga.rootKey] || 0, tb = D.ROOT_TIER[gb.rootKey] || 0;
  let [rootKey] = rollBirthRoot(rng);
  const inheritedTier = Math.min(D.ROOT_TIER.dual, Math.round((ta + tb) / 2));
  if (rootKey !== "none" && D.ROOT_TIER[rootKey] < inheritedTier && rng.random() < Math.max(0, lift)) {
    rootKey = D.ROOT_BY_TIER[inheritedTier];
  }
  let physiqueKey = "ordinary";
  const physOdds = 0.45 + Math.max(0, lift) * 0.35;
  if (heritablePhysique(ga.physiqueKey) && rng.random() < physOdds) physiqueKey = ga.physiqueKey;
  else if (heritablePhysique(gb.physiqueKey) && rng.random() < physOdds) physiqueKey = gb.physiqueKey;
  else if (rng.random() < 0.03 + Math.max(0, lift) * 0.08) physiqueKey = rng.choice(GENO_SPECIALS);
  let ai = Math.round((apprIdx(ga.appearanceKey) + apprIdx(gb.appearanceKey)) / 2) + rng.choice([-1, 0, 0, 1]);
  ai = clamp(ai, 0, D.APPEARANCES.length - 1);
  let destinyKey = null;
  if (ga.destinyKey && D.DESTINY_BY_KEY[ga.destinyKey]?.heritable && rng.random() < 0.48) destinyKey = ga.destinyKey;
  else if (gb.destinyKey && D.DESTINY_BY_KEY[gb.destinyKey]?.heritable && rng.random() < 0.45) destinyKey = gb.destinyKey;
  const lo0 = 0.55 + Math.max(0, lift) * 0.25, hi0 = 0.85 + Math.max(0, lift) * 0.25;
  const blend = k => clamp(Math.round(((Number(ga[k]) || 18) + (Number(gb[k]) || 18)) / 2 * rng.uniform(lo0, hi0)) + rng.randint(0, 8), 6, 140);
  const child = genomeShape(rootKey, physiqueKey, D.APPEARANCES[ai][0],
    blend("comprehension"), blend("constitution"), blend("soul"), blend("luck"), blend("charm"), destinyKey);
  // A bloodline runs true more often when both parents carry it.
  const blA = ga.bloodlineKey && Object.hasOwn(D.BLOODLINE_BY_KEY, ga.bloodlineKey) ? ga.bloodlineKey : null;
  const blB = gb.bloodlineKey && Object.hasOwn(D.BLOODLINE_BY_KEY, gb.bloodlineKey) ? gb.bloodlineKey : null;
  child.bloodlineKey = null;
  if (blA && blA === blB) child.bloodlineKey = rng.random() < 0.85 ? blA : null;
  else if (blA && rng.random() < 0.55) child.bloodlineKey = blA;
  else if (blB && rng.random() < 0.45) child.bloodlineKey = blB;
  child.imperialBlood = !!(ga.imperialBlood || gb.imperialBlood);
  // Genetic Potential: the parents' mean quality plus the child's own draw.
  const own = genomeQuality({ ...child, potential: undefined });
  child.potential = clamp(Math.round(parentQ * 0.45 + own * 0.35 + rng.uniform(0, 22) + lift * 20), 0, 100);
  return child;
}
// Concord follows the existing Imperial Blood marker, including older saves.
export const hasDragonConcord = p => !!(p?.nobility?.imperialBlood || p?.imperialBlood || p?.geno?.imperialBlood);
export const familyRelation = n => n?.bloodKin || n?.kin;
export const isChildOfPlayer = n => ["Son", "Daughter"].includes(familyRelation(n));
export function kinRisk(a, b, close) {
  const affected = Number(!!(a.inbred || a.geno?.inbred)) + Number(!!(b.inbred || b.geno?.inbred));
  const risk = (close ? D.KIN_UNION_DEFECT.close : D.KIN_UNION_DEFECT.distant) + affected * D.KIN_UNION_DEFECT.compounding;
  return risk * (hasDragonConcord(a) || hasDragonConcord(b) ? 1 - D.DYNASTIC_TRAIT.protection : 1);
}
export function applyKinInheritance(a, b, child, close, rng) {
  child.consanguine = true;
  const line = a.bloodlineKey || b.bloodlineKey;
  if (line && Object.hasOwn(D.BLOODLINE_BY_KEY, line) && rng.random() < 0.95) child.bloodlineKey = line;
  if (hasDragonConcord(a) || hasDragonConcord(b)) child.imperialBlood = true;
  if (rng.random() < kinRisk(a, b, close)) {
    child.inbred = true;
    for (const key of ["constitution", "soul"]) child[key] = Math.max(6, Math.round((child[key] || 18) * D.KIN_UNION_DEFECT_MULT));
    child.potential = Math.max(0, (child.potential || 0) - 12);
  }
  return child;
}
// The heritable traits a child carries, as readable labels.
export function inheritedTraits(geno) {
  if (!geno) return [];
  const out = [];
  const root = D.ROOT_CATALOG.find(r => r[0] === geno.rootKey);
  if (root) out.push(root[1]);
  const phys = D.PHYSIQUES.find(p => p[0] === geno.physiqueKey);
  if (phys && geno.physiqueKey !== "ordinary") out.push(phys[1]);
  if (geno.bloodlineKey && D.BLOODLINE_BY_KEY[geno.bloodlineKey]) out.push(D.BLOODLINE_BY_KEY[geno.bloodlineKey].name);
  if (geno.destinyKey && D.DESTINY_BY_KEY[geno.destinyKey]) out.push(D.DESTINY_BY_KEY[geno.destinyKey].name);
  if (geno.imperialBlood) out.push("Imperial Blood", D.DYNASTIC_TRAIT.name);
  if (geno.inbred) out.push("Inbred (近亲之殇)");
  else if (geno.consanguine) out.push("Pure-Blooded (血统纯正)");
  return out;
}

/* --------------------------- NPC cultivator profiles --------------------- */
// Every named NPC is a cultivator in their own right: a spiritual root, physique,
// realm and techniques — from which their combat power derives (same maths as you).
const NPC_TECH_POOL = Object.keys(D.TECHNIQUES).filter(k => k !== "basic_breathing");
const NPC_PUBLIC_METHODS = D.CULTIVATION_METHODS.filter(m => !m.sectKey && !m.imperial);
const NPC_WEAPONS = D.ARTIFACTS.filter(a => a[2] === "weapon");

function npcSectMethods(npc) {
  const library = D.SECT_METHODS[npc.sectKey];
  return library ? [library.starter, ...library.scriptures.filter(([, rank]) => rank <= (npc.sectRank || 0)).map(([key]) => key)] : [];
}

// `kin`: whoever hands the methods down (parents, master, clan head) — a devil-path
// canon passes only within a devil-path line (methodAlignmentOk).
function selectNpcMethod(npc, keys, kin = []) {
  const pick = bestMethodFor(npcMethodUser(npc), alignedMethods(npc, keys.filter(Boolean), kin));
  // Taking up a devil art from one's devil-path elders binds one to that line.
  if (D.methodIsDevilPath(pick) && !isDevilAligned(npc)) npc.devilLineage = true;
  return pick;
}

// A house teaches its own children: the methods the parent knows, the clan's
// scriptures, the other parent's art, the Imperial canon for imperial blood, and
// open primers up to what the house's standing can buy. Sect-guarded arts stay
// with the sect; devil-path arts pass only inside a devil-path line (selectNpcMethod).
// Returns the key taught, or null. Upgrades only to a strictly better art.
export const HOUSE_METHOD_TIER = { commoner: 1, cultivator: 2, noble: 3, imperial: 4 };
export function houseMethodTier(c, kid) {
  if (kid?.geno?.imperialBlood || c.nobility?.imperialBlood || (c.nobility?.rank || 0) >= 7) return HOUSE_METHOD_TIER.imperial;
  if ((c.nobility?.rank || 0) >= 1 || ["noble", "royal"].includes(c.backgroundKey)) return HOUSE_METHOD_TIER.noble;
  return (c.realm || 0) >= 2 ? HOUSE_METHOD_TIER.cultivator : HOUSE_METHOD_TIER.commoner;
}
export function teachHouseMethod(c, kid, coParent = null) {
  if (!c || !kid?.geno || kid._awakened === false || kid.geno.rootKey === "none" || isMortalNpc(kid)) return null;
  const clan = c.clan;
  const keys = [
    ...(c.cultivationMethods || []),
    clan?.ancestralMethod, ...(clan?.methods || []),
    coParent?.methodKey, ...(kid.inheritedMethods || []),
    (kid.geno.imperialBlood || kid.imperialBlood) ? D.IMPERIAL_METHOD_KEY : null,
    ...npcPublicMethods(kid, houseMethodTier(c, kid)),
  ].filter(k => { const m = methodOf(k); return m && (!m.sectKey || m.sectKey === kid.sectKey) && (!m.imperial || kid.geno.imperialBlood || kid.imperialBlood); });
  const pick = selectNpcMethod(kid, [...new Set(keys)], [c, coParent].filter(Boolean));
  if (!pick || pick === kid.methodKey) return null;
  if (npcMethodSpeedMult({ ...kid, methodKey: pick }) <= npcMethodSpeedMult(kid)) return null;   // only a real improvement
  kid.methodKey = pick;
  kid.techniques ||= ["basic_breathing"];
  return pick;
}

function npcPublicMethods(npc, maxTier) {
  return NPC_PUBLIC_METHODS.filter(m => m.tier <= maxTier && m.minRealm <= npc.realm).map(m => m.key);
}

function equipNpcWeapon(npc) {
  const family = npc.geno.rootKey === "none" || isMortalNpc(npc) ? null
    : npc.weaponType || npc.techniques.map(D.techWeaponReq).find(Boolean);
  const tier = Math.min(4, Math.floor((npc.realm + 1) / 2));
  const weapon = family && NPC_WEAPONS.filter(a => D.weaponTypeOf(a[0]) === family && D.ARTIFACT_GRADE_RANK[a[3]] <= tier)
    .sort((a, b) => D.ARTIFACT_GRADE_RANK[b[3]] - D.ARTIFACT_GRADE_RANK[a[3]])[0];
  npc.weaponKey = weapon?.[0] ?? null;
  npc.weaponType = weapon ? family : null;
}
// An NPC's effective attributes: a tier-1..3 birth base (kept in the genome) raised
// by a lifetime of cultivation, so their stats climb with their realm just as yours
// climb with training. The cultivation pillars (comprehension/constitution/soul)
// climb fast; fortune and presence drift up only gently. The very top tiers (7–8)
// stay the preserve of a player who deliberately tempers them.
const NPC_ATTR_CLIMB = { comprehension: 9, constitution: 9, soul: 9, luck: 3, charm: 3 };
export function npcAttr(npc, key) {
  const base = (npc.geno && npc.geno[key] != null) ? npc.geno[key] : 18;
  return clamp(Math.round(base + (npc.realm || 0) * (NPC_ATTR_CLIMB[key] || 0)), 1, 160);
}
function npcArtBonus(npc) {
  return (npc.techniques || []).reduce((a, t) => {
    const req = D.techWeaponReq(t);
    return a + ((!req || req === npc.weaponType) ? (D.TECHNIQUES[t]?.[3] || 0) : 0);
  }, 0);
}
function migrateMartialStats(c) {
  // Keep current wounds and earned power changes (duel losses, inheritances,
  // etc.) in proportion to the new baseline. Never reroll an existing person.
  const population = Object.getOwnPropertyDescriptor(c.world || {}, "npcs")?.value || [];
  const people = new Set([...(c.relationships || []), ...population, ...(c.clan?.kinsmen || []), ...(c.familyTree?.nodes || [])]);
  for (const person of people) {
    for (const source of [person, person?.beforeCourt]) {
      if (!source) continue;
      for (const field of ["title", "beforeTitle", "imperialTitle"])
        if (source[field] === "Prince-Regent") source[field] = peerName(6, person);
    }
    if (!person?.alive || !person.geno || !person.power || person.realm == null || isMortalNpc(person)) continue;
    const rf = person.realm * 10 + (person.stage || 0) + 1;
    const factor = 1 + npcAttr(person, "constitution") * 0.008 + npcAttr(person, "soul") * 0.005;
    const oldPower = Math.max(2, Math.round(rf ** 2.1 * factor + npcArtBonus(person) * rf + bodyMartialBase(person)));
    person.power = Math.max(2, Math.round(person.power * npcPower(person) / oldPower));
  }
  c.martialVersion = 1;
}
export function npcPower(npc) {
  const rf = (npc.realm || 0) * 10 + (npc.stage || 0) + 1;
  const { strength } = martialStats(npc, true);
  const p = (Math.pow(rf, 2.1) + bodyMartialBase(npc)) * (1 + strength / 100) + npcArtBonus(npc) * rf;
  return Math.max(2, Math.round(p));
}
export const npcRealmName = npc => D.REALMS[npc.realm || 0][0];
export const npcRootName = npc => { const r = D.ROOT_CATALOG.find(x => x[0] === (npc.geno && npc.geno.rootKey)); return r ? r[1] : "Unknown"; };
// Fill in any missing cultivator fields (idempotent; back-derives realm from an
// existing power for older saves). opts: { realm, stage, power }.
export function ensureNpcProfile(npc, rng, opts = {}) {
  if (!npc) return npc;
  // Legacy social events created friends without a sex. Match their displayed portrait.
  if (!npc.sex && ["friend", "rival"].includes(effectiveRole(npc))) npc.sex = "male";
  const freshGeno = !npc.geno;
  if (freshGeno) npc.geno = rollGenome(rng);
  if (["genius", "rival", "nemesis"].includes(npc.role)) rollNpcBirthTraits(npc, rng);
  if (npc.physiqueKey == null) npc.physiqueKey = npc.geno.physiqueKey;
  if (npc.realm == null) {
    if (opts.realm != null) npc.realm = clamp(opts.realm, 0, D.REALMS.length - 1);
    else if (npc.power) npc.realm = clamp(Math.round((Math.pow(Math.max(1, npc.power), 1 / 2.1) - 1) / 10), 0, D.REALMS.length - 1);
    else npc.realm = 0;
    // A person invented at a given realm is given a talent that could carry them
    // there; a known genome is never rewritten (the realm is clamped below instead).
    if (freshGeno) npc.realm = fitNpcRootToRealm(npc, npc.realm, rng);
  }
  if (npc.stage == null) npc.stage = opts.stage != null ? opts.stage : (npc.realm > 0 ? rng.randint(0, Math.max(0, D.REALMS[npc.realm][2] - 1)) : 0);
  if (!npc.techniques) {
    const sectArts = (D.SECT_ARTS[npc.sectKey] || []).filter(([, rank]) => rank <= (npc.sectRank || 0));
    const techs = ["basic_breathing", ...sectArts.map(([key]) => key)];
    const avail = npc.sectKey ? [] : NPC_TECH_POOL.slice();
    const n = Math.min(avail.length, Math.floor(npc.realm / 2) + (rng.random() < 0.6 ? 1 : 0));
    for (let i = 0; i < n && avail.length; i++) techs.push(avail.splice(Math.floor(rng.random() * avail.length), 1)[0]);
    npc.techniques = techs;
  }
  const elements = npcRootElements(npc, rng);
  if (npc.element === undefined) npc.element = elements[0] ?? null;
  if (npc.methodKey === undefined) {
    npc.methodKey = isMortalNpc(npc) || npc._awakened === false || npc.geno.rootKey === "none" ? null
      : selectNpcMethod(npc, npcSectMethods(npc)) ||
        selectNpcMethod(npc, npcPublicMethods(npc, Math.min(4, 1 + Math.floor(npc.realm / 2))));
  }
  npc.bodyRealm ??= 0;
  if (npc.weaponKey === undefined) equipNpcWeapon(npc);
  else npc.weaponType ??= D.weaponTypeOf(npc.weaponKey);
  if (opts.power != null) npc.power = opts.power;
  else if (!npc.power) npc.power = npcPower(npc);
  // Their own age and lifespan — higher realms (and a tempered root) live far longer.
  if (npc.maxAge == null) npc.maxAge = D.REALMS[npc.realm][3];
  // The realm ceiling and the lifespan it implies hold for every NPC record.
  enforceNpcCeiling(npc);
  if (npc.age == null) {
    const base = { master: 60, disciple: 16, family: 28 }[npc.role] || 22;
    npc.age = opts.age != null ? opts.age : Math.min(npc.maxAge - 2, base + npc.realm * 8 + rng.randint(-5, 12));
  }
  return npc;
}

// How far an NPC can climb, by the talent of their spiritual root (their destiny,
// as yours is yours). The rootless cannot gather qi at all.
const NPC_REALM_CAP = { none: 0, waste: 3, quad: 4, triple: 5, dual: 6, heavenly: 8, true_five: 8, swordroot: 8, variant: 9, thunderroot: 9, iceroot: 9, voidroot: 9, chaos: 10, heavenly_jade: 10 };
export const isMortalNpc = npc => !!(npc && (npc.isMortal || npc.role === "mortal"));
// The qi-realm ceiling reflects the NPC's root, bloodline, destiny and potential.
// It is a HARD ceiling (unlike the player, whose root only slows the climb): an
// NPC may stand above their root's reach only through a recorded exception —
// guidance past the ceiling (guideNpcBeyondCeiling), a nemesis's fated rivalry, …
// — each kept in npc.ceilingBonus / npc.ceilingReasons and shown on their profile.
export function npcCeilingInfo(npc) {
  const top = D.REALMS.length - 1;
  const sources = [], exceptions = (npc?.ceilingReasons || []).map(r => ({ ...r }));
  if (!npc?.geno || isMortalNpc(npc)) return { cap: 0, base: 0, rootKey: npc?.geno?.rootKey ?? null, sources, exceptions, mortal: true };
  const g = npc.geno, rootKey = g.rootKey || "waste";
  const bonus = Number(npc.ceilingBonus) || 0;
  const base = rootKey === "none" ? 0 : (NPC_REALM_CAP[rootKey] ?? 4);
  if (rootKey !== "none") {
    if (g.bloodlineKey && Object.hasOwn(D.BLOODLINE_BY_KEY, g.bloodlineKey)) sources.push({ label: "bloodline", amount: 1 });
    const dest = g.destinyKey && D.DESTINY_BY_KEY[g.destinyKey];
    if (dest && (dest.tier === "heaven" || dest.tier === "immortal")) sources.push({ label: "destiny", amount: 1 });
    if (genomeQuality(g) >= 80) sources.push({ label: "potential", amount: 1 });
  }
  // Legacy guidance recorded only as a bare bonus still counts, with a generic reason.
  const explained = exceptions.reduce((a, r) => a + (r.steps || 0), 0);
  if (bonus > explained) exceptions.push({ reason: "Guided beyond their ceiling", steps: bonus - explained });
  const cap = clamp(base + sources.reduce((a, x) => a + x.amount, 0) + bonus, 0, top);
  return { cap, base, rootKey, sources, exceptions, mortal: false };
}
export const npcRealmCap = npc => npcCeilingInfo(npc).cap;

// An NPC's lifespan, derived from their actual realm state: the qi realm's span
// plus their tempered body's (plus any recorded longevity). A mortal-realm soul
// keeps its own shorter natural span.
export function npcLifespan(npc) {
  return D.REALMS[clamp(npc?.realm || 0, 0, D.REALMS.length - 1)][3] + D.bodyRealmAt(npc?.bodyRealm || 0)[5] + (Number(npc?.longevityBonus) || 0);
}
// (a mortal's natural span varies a little either side of the Mortal realm's 80 years)
const MORTAL_SPAN_SLACK = 5;
// `settle` re-derives the span outright (a breakthrough, a load); otherwise the
// span is only ever capped at what the realm grants — a lifespan beyond the realm
// actually held is impossible, while a shortened one (a wound, a curse) stands.
function syncNpcLifespan(npc, settle = false) {
  const span = npcLifespan(npc);
  const cur = Number.isFinite(npc.maxAge) ? npc.maxAge : span;
  if ((npc.realm || 0) === 0) npc.maxAge = Math.min(cur, span + MORTAL_SPAN_SLACK);
  else npc.maxAge = settle ? span : Math.min(cur, span);
}
// Record a legitimate reason an NPC may climb past their natural ceiling.
export function grantNpcCeilingException(npc, steps, reason) {
  if (!npc || !(steps > 0)) return;
  npc.ceilingBonus = (Number(npc.ceilingBonus) || 0) + steps;
  const list = (npc.ceilingReasons ||= []);
  const row = list.find(r => r.reason === reason);
  if (row) row.steps += steps; else list.push({ reason, steps });
}
// Raise an NPC to `realm` by a deliberate, named mechanic: anything past their
// ceiling is recorded as an exception (with `reason`); the lifespan follows.
export function raiseNpcRealm(npc, realm, reason) {
  if (!npc) return;
  const target = clamp(realm, 0, D.REALMS.length - 1);
  if (target <= (npc.realm || 0)) return;
  const cap = npcRealmCap(npc);
  if (target > cap) grantNpcCeilingException(npc, target - cap, reason);
  npc.realm = target; npc.stage = 0;
  syncNpcLifespan(npc, true);
}
// Give a freshly invented NPC a spiritual root able to carry them to `target`,
// drawn by birth weight from `pool` (or every cultivating root if the pool has
// none tall enough). Realms past Mahayana are never invented: only a root whose
// own ceiling reaches higher keeps such a target. Returns the realm they can hold.
const NPC_GEN_TOP = 9;
// `headroom` asks for a root that reaches that many realms past `target`: the
// realm's leaders and prodigies are those whose talent still has room to climb.
// `top` bounds what generation may ask for (Mahayana: no one is invented already
// ascending); the one-time legacy refit passes the full ladder.
function fitNpcRootToRealm(npc, target, rng, pool = null, headroom = 0, top = NPC_GEN_TOP) {
  if (!npc?.geno || isMortalNpc(npc)) return target;
  const floor = Math.min(target, top);
  const want = Math.max(floor, Math.min(target + headroom, top));   // leadership never asks for a mythic root
  if (want <= npcRealmCap(npc)) return Math.min(target, npcRealmCap(npc));
  const tallFor = need => rows => rows.filter(([key]) => (NPC_REALM_CAP[key] ?? 0) >= need);
  const pick = need => { const tall = tallFor(need); return pool && tall(pool).length ? tall(pool) : tall(CULTIVATOR_ROOTS); };
  let eligible = pick(want);
  if (!eligible.length) eligible = pick(floor);
  if (!eligible.length && npcRealmCap(npc) >= target) return target;
  if (eligible.length) {
    npc.geno.rootKey = weightedChoice(rng, eligible, 4)[0];
    delete npc.rootElements;
    if (Number.isFinite(npc.geno.potential)) npc.geno.potential = genomeQuality({ ...npc.geno, potential: undefined });
  }
  return Math.min(target, npcRealmCap(npc));
}
// The one shared ceiling rule, used at generation, every yearly advance and on
// save-load: an NPC above their ceiling (without a recorded exception) is set
// back to it — stage, pace and power with them — and every NPC's lifespan is
// re-derived from the realm they actually hold. Returns true if a realm changed.
export function enforceNpcCeiling(npc, settle = false) {
  if (!npc || npc.realm == null) return false;
  let changed = false;
  const cap = npcRealmCap(npc);
  if (npc.realm > cap) {
    const formerFormula = npcPower(npc);
    const edge = clamp((npc.power || formerFormula) / Math.max(1, formerFormula), 1, 1.5);
    npc.realm = cap;
    npc.stage = clamp(npc.stage || 0, 0, D.REALMS[cap][2] - 1);
    npc.cultProgress = Math.min(npc.cultProgress || 0, 0.5);
    if (npc.power != null) npc.power = Math.round(npcPower(npc) * edge);
    changed = true;
  }
  syncNpcLifespan(npc, settle);
  return changed;
}
export const NEMESIS_CEILING_REASON = "Fated nemesis — hatred drives them past their talent to shadow you";
// Save-load normalization for every NPC record of a character: the realm's
// population (if already materialized) and the character's own relationships.
export function normalizePopulationCeilings(c) {
  const world = c?.world;
  const lazy = world && Object.getOwnPropertyDescriptor(world, "npcs")?.get;
  const pop = !lazy && Array.isArray(world?.npcs) ? world.npcs : [];
  let clamped = 0;
  for (const npc of [...pop, ...(c?.relationships || [])]) {
    if (!npc || typeof npc !== "object") continue;
    // A nemesis shadowing you past their talent is the nemesis mechanic itself.
    if (npc.role === "nemesis" && npc.realm > npcRealmCap(npc))
      grantNpcCeilingException(npc, npc.realm - npcRealmCap(npc), NEMESIS_CEILING_REASON);
    // Older builds gave cultivating relatives (and other invented people) the
    // genome's default "no root" while seating them at a qi realm: a root-less,
    // method-less cultivator. Their realm is what the player has known, so the
    // missing root is supplied (stable per person) instead of the realm erased.
    if (npc.geno?.rootKey === "none" && (npc.realm || 0) > 0 && !(Number(npc.ceilingBonus) > 0) && !isMortalNpc(npc)) {
      fitNpcRootToRealm(npc, npc.realm, new RNG(hashStr(`legacy-root|${npc.name}|${npc.nid ?? ""}`)));
      if (!npc.methodKey && npc._awakened !== false)
        npc.methodKey = selectNpcMethod(npc, npcSectMethods(npc)) ||
          selectNpcMethod(npc, npcPublicMethods(npc, Math.min(4, 1 + Math.floor(npc.realm / 2))));
    }
    // Older builds also seated invented people at realms their rolled root could
    // never reach (a False Five Root at Immortal Ascension). The realm is what the
    // player has lived alongside — a wife, a sect master — so, once, the root is
    // re-drawn to one that holds it, rather than the person being cut down.
    if (!c.npcRootsRefit && npc.realm > npcRealmCap(npc) && !(npc.ceilingReasons || []).length && !isMortalNpc(npc))
      fitNpcRootToRealm(npc, npc.realm, new RNG(hashStr(`legacy-refit|${npc.name}|${npc.nid ?? ""}`)), null, 0, D.REALMS.length - 1);
    if (enforceNpcCeiling(npc, true)) clamped++;
  }
  if (c) c.npcRootsRefit = 1;   // people generated later are fitted at generation
  return clamped;
}

export function canGuidePastCeiling(c, npc) {
  const currentCap = npcRealmCap(npc);
  const nextCap = Math.min(currentCap + 1, D.REALMS.length - 1);
  const costStones = 40 * (nextCap + 1);
  const realm = npc?.realm || 0;
  const needsRoot = !npc?.geno || isMortalNpc(npc) || npc.geno.rootKey === "none";
  const bonded = npc?.role === "family" || npc?.married || npc?.role === "disciple";
  let reason = "";
  if (!c?.alive || !npc?.alive) reason = "Both cultivators must be alive.";
  else if ((c.age || 0) < D.socialAgeMin("breakceiling")) reason = "You can guide others from age 16.";
  else if (npc._awakened === false || (["Son", "Daughter", "Grandson", "Granddaughter"].includes(npc.kin) && !npc._awakened))
    reason = "They must reach their Spiritual Root Awakening first.";
  else if (c.realm <= Math.max(realm, currentCap) || currentCap === nextCap)
    reason = "Your realm must exceed both their realm and their ceiling.";
  else if (realm < Math.max(0, currentCap - 1)) reason = "They are still too far from their current ceiling.";
  else if (needsRoot && !npc.ceilingBonus && (c.realm < 4 || !bonded))
    reason = "Opening a rootless meridian requires a Golden Core mentor and a family, marriage, or disciple bond.";
  return { ok: !reason, reason, costStones, currentCap, nextCap };
}

export function guideNpcBeyondCeiling(c, npc, rng, opts = {}) {
  const check = canGuidePastCeiling(c, npc);
  if (!check.ok) return [check.reason];
  if (!opts.free && c.spiritStones < check.costStones) return [`Guidance costs ${check.costStones} spirit stones.`];
  if (!opts.free) c.spiritStones -= check.costStones;
  npc.geno ??= { ...rollGenome(rng), rootKey: "none" };
  grantNpcCeilingException(npc, 1, `Guided beyond their ceiling by ${c.name}`);
  if (isMortalNpc(npc)) {
    npc.isMortal = false;
    if (npc.role === "mortal") npc.role = "world";
  }
  npc.realm ??= 0;
  npc.stage ??= 0;
  npc.techniques ??= ["basic_breathing"];
  npc.methodKey ||= selectNpcMethod(npc, npcPublicMethods(npc, 1));
  npc.cultProgress = Math.max(npc.cultProgress || 0, 0.9);
  advanceNpc(npc, rng, c.world);
  npc.affinity = clamp((npc.affinity || 0) + 12, -100, 100);
  c.karma = (c.karma || 0) + 8;
  meritTier(c);
  c.daoInsight = (c.daoInsight || 0) + 5;
  const line = `You guide ${npc.name} beyond their realm ceiling. They can now reach ${D.REALMS[check.nextCap][0]}.`;
  (c.log ||= []).push([c.age, line]);
  return [line];
}

// Multiplier on an NPC's yearly cultivation from their inherited gifts (≈1 for
// an ordinary world denizen).
export function npcGeneticSpeed(npc) {
  const g = npc?.geno || {};
  const physKey = npc?.physiqueKey || g.physiqueKey;
  let m = 1 + clamp(((Number(g.comprehension) || 30) - 30) / 300, -0.1, 0.25);
  m += D.PHYSIQUE_EFFECTS?.[physKey]?.cultivate || 0;
  if (g.bloodlineKey && Object.hasOwn(D.BLOODLINE_BY_KEY, g.bloodlineKey)) m += 0.08;
  const dest = g.destinyKey && D.DESTINY_BY_KEY[g.destinyKey];
  if (dest) m += ({ mortal: 0.02, earth: 0.04, heaven: 0.07, immortal: 0.1 })[dest.tier] || 0.03;
  if (Number.isFinite(g.potential)) m += (g.potential - 50) / 250;
  m += dest?.effects?.cultBonus || 0;
  return Math.max(0.4, m);
}
export function npcRootElements(npc, rng = null) {
  if (!npc) return [];
  const rootKey = npc.geno?.rootKey || "waste";
  if (rootKey === "heavenly_jade" && npc.rootElements?.length !== D.HEAVENLY_JADE_ELEMENTS.length) {
    return (npc.rootElements = D.HEAVENLY_JADE_ELEMENTS.slice());
  }
  if (Array.isArray(npc.rootElements)) return npc.rootElements;
  if (rootKey === "none") return (npc.rootElements = []);
  if (!rng) return npc.element ? [npc.element] : [];
  const key = Object.hasOwn(D.ROOT_TIER, rootKey) ? rootKey : "waste";
  const els = rollRoot(rng, key).elements.slice();
  if (npc.element && els.length && !els.includes(npc.element)) els[0] = npc.element;
  return (npc.rootElements = els);
}
function npcMethodUser(npc, rng = null) {
  return {
    realm: npc?.realm || 0,
    physiqueKey: npc?.physiqueKey || npc?.geno?.physiqueKey,
    root: { key: npc?.geno?.rootKey === "none" && npc.ceilingBonus ? "waste" : (npc?.geno?.rootKey || "waste"), elements: npcRootElements(npc, rng) },
    nobility: { imperialBlood: !!(npc?.imperialBlood || npc?.geno?.imperialBlood) },
  };
}
export function npcMethodCompatibility(npc, key, rng = null) {
  return methodCompatibility(npcMethodUser(npc, rng), key);
}
export function npcMethodSpeedMult(npc) {
  if (!npc?.geno || npc._awakened === false || isMortalNpc(npc)) return 0;
  return methodEffectiveMult(npcMethodUser(npc), npc.methodKey);
}

function awakenNpcTrueFiveRoot(npc) {
  if (!earnedTrueFiveRoot(npc.geno.rootKey, npc.bodyRealm)) return;
  npc.geno.rootKey = D.TRUE_FIVE_ROOT[0];
  npc.geno.comprehension = Math.min(160, (npc.geno.comprehension || 30) + 15);
  npc.geno.potential = genomeQuality(npc.geno);
  npc.rootElements = D.ELEMENTS.slice();
  npc.element = npc.rootElements[0];
  npc.methodKey = selectNpcMethod(npc, npcSectMethods(npc)) ||
    selectNpcMethod(npc, npcPublicMethods(npc, Math.min(4, 1 + Math.floor(npc.realm / 2))));
}

// Returns the progression axis advanced this tick, or null.
export function advanceNpc(npc, rng, world = null) {
  if (!npc?.alive || npc.realm == null || !npc.geno || isMortalNpc(npc) || npc._awakened === false) return null;
  enforceNpcCeiling(npc);   // a realm raised past the ceiling elsewhere settles back before any climb
  awakenNpcTrueFiveRoot(npc);
  const rootKey = npc.geno.rootKey || "waste";
  const pace = npcMethodSpeedMult(npc);
  const physique = npc.physiqueKey || npc.geno.physiqueKey;
  // Natural body specialists also train between qi lessons, even at a qi ceiling.
  if (pace && D.BODY_PHYSIQUES.includes(physique) && (npc.bodyRealm || 0) < D.PHYSIQUE_BODY_CAP[physique]) {
    npc.bodyExp = (npc.bodyExp || 0) + 12 * npcGeneticSpeed(npc) * (1 + (D.physEffect(npc).temperSpeed || 0));
    if (npc.bodyExp >= D.bodyRealmAt((npc.bodyRealm || 0) + 1)[2]) {
      npc.bodyRealm = (npc.bodyRealm || 0) + 1;
      syncNpcLifespan(npc, true);
      npc.power = Math.max(npc.power || 0, npcPower(npc));
    }
  }
  if (!pace) {
    if (!D.BODY_PHYSIQUES.includes(physique) || (npc.bodyRealm || 0) >= D.PHYSIQUE_BODY_CAP[physique]) return null;
    npc.bodyExp = (npc.bodyExp || 0) + 22 * npcGeneticSpeed(npc) * rng.uniform(0.6, 1.25);
    if (npc.bodyExp < D.bodyRealmAt((npc.bodyRealm || 0) + 1)[2]) return null;
    const oldBodyRealm = npc.bodyRealm || 0;
    npc.bodyRealm = oldBodyRealm + 1;
    awakenNpcTrueFiveRoot(npc);
    npc.maxAge = (npc.maxAge ?? D.REALMS[npc.realm][3]) + D.bodyRealmAt(npc.bodyRealm)[5] - D.bodyRealmAt(oldBodyRealm)[5];
    syncNpcLifespan(npc);
    npc.power = Math.max(npc.power || 0, npcPower(npc));
    return "body";
  }
  const cap = npcRealmCap(npc);
  if (npc.realm >= cap) return null;
  const tier = D.ROOT_TIER[rootKey] || 0;
  const user = npcMethodUser(npc);
  const dragon = nobilityDragonQiBonus({ nobility: { ...user.nobility, rank: npc.nobilityRank, mandate: npc.mandate } });
  const birth = birthModifiers({ ...user, world, natalConstellation: npc.natalConstellation });
  const speed = (0.30 + tier * 0.22) * npcGeneticSpeed(npc) * pace * (1 + dragon.cult + birth.cultBonus) / Math.pow(1.5, npc.realm);
  npc.cultProgress = (npc.cultProgress || 0) + speed * rng.uniform(0.6, 1.25);
  if (npc.cultProgress < 1) return null;
  npc.cultProgress -= 1;
  let broke = false;
  if (npc.stage < D.REALMS[npc.realm][2] - 1) npc.stage += 1;
  else {
    // A realm wall: comprehension, bloodline, destiny and potential steady the assault.
    const g = npc.geno;
    const odds = clamp(0.62 + tier * 0.05 + ((Number(g.comprehension) || 30) - 30) / 250 + ((g.potential ?? 50) - 50) / 300
      + (g.bloodlineKey ? 0.05 : 0) + (D.DESTINY_BY_KEY[g.destinyKey]?.effects?.breakBonus || (g.destinyKey ? 0.04 : 0))
      + methodBreakthroughBonus({ ...user, alive: true, awakened: true, activeMethod: npc.methodKey, cultivationMethods: [npc.methodKey] })
      + dragon.breakthrough + birth.breakBonus - npc.realm * 0.02, 0.3, 0.97);
    if (rng.random() >= odds) { npc.cultProgress = Math.min(npc.cultProgress, 0.5); return null; }
    npc.realm += 1; npc.stage = 0; broke = true;
  }
  if (broke) {
    syncNpcLifespan(npc, true);
    if (rng.random() < 0.4) {                                          // and sometimes a new art
      const arts = npc.sectKey ? (D.SECT_ARTS[npc.sectKey] || [])
        .filter(([, rank]) => rank <= (npc.sectRank || 0)).map(([key]) => key) : NPC_TECH_POOL;
      const unknown = arts.filter(k => !(npc.techniques || []).includes(k));
      if (unknown.length) (npc.techniques = npc.techniques || ["basic_breathing"]).push(rng.choice(unknown));
    }
  }
  if (broke) equipNpcWeapon(npc);
  npc.power = Math.max(npc.power || 0, npcPower(npc));
  return broke ? "realm" : "stage";
}

/* --------------------- the realm's NPC population ------------------------ */
// The world is peopled by a population of NPC cultivators, generated once when
// the realm is born. They dwell in its settlements and wilds, fill the
// great sects from Sect Master down to outer disciple, and the strongest among
// them are crowned the era's geniuses on the Heaven Board (天骄榜). Each is a
// full cultivator (root, realm, techniques, power) with an age and a lifespan,
// and each climbs — and dies — on their own merits, whether or not you awaken.
const GENIUS_TITLES = ["the Sword Prodigy", "the Jade Phoenix", "the Young Patriarch", "the Frostfire Genius",
  "the Heaven's Pride", "the Demon-Slayer", "the Cloud Walker", "the Thunder Scion", "the Peerless Maiden",
  "the Dao Child", "the Blood Marquis", "the Azure Dragon", "the Starpicker", "the Undying Youth",
  "the Lantern Sage", "the Reed Flute", "the Bronze Phoenix", "the Moon Weaver", "the White Crane",
  "the Cinder Lotus", "the Jade Astronomer", "the Frost Heron", "the Storm Reader", "the Ink Immortal",
  "the Scarlet Comet", "the Winter Orchid", "the Quiet Blade", "the Jade Tortoise", "the River Seer",
  "the Ash Monk", "the Silver Pilgrim", "the Hollow Mountain", "the Mirror Adept", "the Cloud Falcon",
  "the Verdant Alchemist", "the North Star"];
const CULTIVATOR_ROOTS = D.ROOT_TYPES.filter(row => row[0] !== "none");
const SETTLEMENT_ROOTS = CULTIVATOR_ROOTS.filter(([key]) => D.ROOT_TIER[key] <= D.ROOT_TIER.dual);
const GENIUS_ROOTS = CULTIVATOR_ROOTS.filter(([key]) => D.ROOT_TIER[key] >= D.ROOT_TIER.triple);

// One realm denizen: a full cultivator with a home (a location id) and, often, a
// sect rank. opts may pin realm/power/age/sect/title/home/rootPool/role.
// Experienced leaders earn their place on the board through real stages and
// tempering. Apply once at generation, never on promotion or load.
export function trainFoundingLeader(npc, imperialParent = false) {
  const seed = hashStr(npc.name + "|" + npc.age);
  const stages = D.REALMS[npc.realm][2];
  npc.stage = Math.max(npc.stage || 0, Math.floor((stages - 1) * (0.65 + (seed % 36) / 100)));
  npc.bodyRealm = Math.min(bodyRealmCap(npc), imperialParent ? 6 + seed % 2 : 4 + seed % 3);
  npc.bodyExp = D.bodyRealmAt(npc.bodyRealm)[2];
  syncNpcLifespan(npc, true);
  npc.power = npcPower(npc);
  return npc;
}
function makeWorldNpc(rng, opts = {}) {
  const rootKey = opts.rootKey || weightedChoice(rng, opts.rootPool || CULTIVATOR_ROOTS, 4)[0];
  const npc = {
    name: npcName(rng), role: opts.role || "world", alive: true, affinity: 0,
    sex: opts.sex || (rng.random() < 0.5 ? "female" : "male"),
    geno: rollGenome(rng),
    home: opts.home != null ? opts.home : null,
  };
  npc.geno.rootKey = rootKey;
  if (opts.physiqueKey) npc.geno.physiqueKey = opts.physiqueKey;
  if (opts.sectKey) { npc.sectKey = opts.sectKey; npc.sectRank = opts.sectRank || 0; }
  if (opts.title) npc.title = opts.title;
  if (["clan", "court"].includes(npc.role)) rollNpcBirthTraits(npc, rng);
  if (!opts.sectKey && opts.realm === 0) npc.methodKey = null;
  // The realm a role calls for must be one their talent can hold: a forced root
  // keeps its own ceiling (the realm is clamped), a rolled one is drawn to fit.
  const realm = opts.realm == null ? undefined
    : opts.rootKey ? Math.min(opts.realm, npcRealmCap(npc)) : fitNpcRootToRealm(npc, opts.realm, rng, opts.rootPool || CULTIVATOR_ROOTS, NPC_ROLE_HEADROOM[opts.role] || 0);
  ensureNpcProfile(npc, rng, { realm, power: opts.power, age: opts.age });
  return opts.leader || opts.sectRank === 5 ? trainFoundingLeader(npc) : npc;
}
// Those who lead are those whose talent still had room to climb: a sect's master
// and elders, and the realm's famed prodigies, are drawn with roots that reach
// past the realm they hold today (a Sect Master's root clears their realm by two).
const NPC_ROLE_HEADROOM = { sectmaster: 2, elder: 1, genius: 2 };
// A mortal (凡人): no qi, no realm, an ordinary trade and an ordinary lifespan.
// Most of the realm's people are mortals; cultivators are the rare few.
const MORTAL_OCC_WEIGHTS = D.MORTAL_OCCUPATIONS.map(o => o.weight);
function makeMortalNpc(rng, home) {
  const occ = rng.choices(D.MORTAL_OCCUPATIONS, MORTAL_OCC_WEIGHTS);
  const npc = {
    name: npcName(rng), role: "mortal", isMortal: true, alive: true, affinity: 0,
    sex: rng.random() < 0.5 ? "female" : "male",
    geno: rollGenome(rng), home: home != null ? home : null,
    occupation: occ.name, occupationKey: occ.key, techniques: [],
  };
  // Most mortals have no spiritual root at all; a few carry a dormant, untested one.
  if (rng.random() < 0.8) npc.geno.rootKey = "none";
  else if ((D.ROOT_TIER[npc.geno.rootKey] || 0) > 1) npc.geno.rootKey = "waste";
  npc.maxAge = rng.randint(60, 85);
  ensureNpcProfile(npc, rng, { realm: 0, stage: 0, age: rng.randint(6, npc.maxAge - 4) });
  npc.maxAge = Math.min(npc.maxAge, 85);
  return npc;
}
// A rising wanderer whose title is awarded by the Heaven Board.
function makeGenius(rng, realm, home) {
  const r = realm != null ? realm : rng.choices([2, 3, 4, 5, 6, 7], [24, 28, 22, 14, 8, 4]);
  return makeWorldNpc(rng, { rootPool: GENIUS_ROOTS, realm: r, role: "genius", home });
}
// Title the strongest as-yet-untitled cultivators, so the Heaven Board always
// has named stars at its head however the population shifts over the years.
function crownGeniuses(pop) {
  const taken = new Set();
  for (const n of pop) if (n?.alive && n.title) taken.add(n.title);
  const free = GENIUS_TITLES.filter(t => !taken.has(t));
  if (!free.length) return;
  const rising = pop.filter(n => n?.alive && !n.title && !isMortalNpc(n)).sort((a, b) =>
    Number(b.role === "genius") - Number(a.role === "genius") || (b.power || 0) - (a.power || 0));
  for (let i = 0; i < rising.length && i < free.length; i++) rising[i].title = free[i];
}
// People a freshly generated world: fill its sects top to bottom, scatter rogue
// cultivators through its settlements (the deadlier the land, the stronger they
// run), and add a few unaffiliated wanderers. Returns a flat array of NPCs.
export function generatePopulation(rng, world = {}, character = null) {
  return withNameGuard(character || {}, () => generatePopulationUnguarded(rng, world, character));
}
function generatePopulationUnguarded(rng, world = {}, character = null) {
  const pop = [];
  world ??= {};
  // Reserve house names before filling towns and sects. A different life in
  // the same world must not rename an established family through a collision.
  const households = [];
  if (world.atlas) seedNpcHouses(households, world, new RNG(hashStr("houses|" + world.atlas.seed)), character);
  const locs = world.locations || [];
  const dangerIdx = loc => Math.max(0, D.REGIONS.findIndex(r => r[0] === (loc && loc.biome)));
  const seats = new Map(locs.filter(l => l.sectKey).map(l => [l.sectKey, l]));
  // Fill each seated sect from the top down.
  for (const sect of activeSects(character)) {
    const key = sect[0];
    const seat = seats.get(key);
    if (!seat) continue;
    const tier = sect[4] || 1;                                       // 1..4 — a sect's might
    const masterRealm = Math.min(D.REALMS.length - 1, 6 + tier);
    pop.push(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: 5, role: "sectmaster",
      title: "Sect Master", realm: masterRealm, age: rng.randint(260, 520) }));
    const history = world.atlas?.factions[key];
    const elders = 4 + (tier >= 3 ? 2 : 0) + (history?.tradition === "Council of Elders" ? 2 : 0);
    for (let i = 0; i < elders; i++)
      pop.push(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: i === 0 ? 4 : 3, role: "elder",
        title: i === 0 ? "Grand Elder" : "Elder", realm: Math.max(4, masterRealm - rng.randint(1, 3)) }));
    const disciples = [20 + tier * 4, 10 + tier * 3, 4 + tier];
    if (history) {
      disciples[0] += Math.floor(history.strength / 8) - 8 + (history.tradition === "Open Gates" ? 10 : 0);
      disciples[1] += Math.floor(seat.prosperity / 15) - 3;
      if (history.tradition === "Inner Lineage") disciples[2] += 4;
    }
    for (const [rank, count] of disciples.entries()) {
      for (let i = 0; i < count; i++)
        pop.push(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: rank, role: "disciple",
          realm: Math.max(1 + rank, masterRealm - rng.randint(5 - rank, 7 - rank)), age: rng.randint(16, 60) }));
    }
  }
  // Towns, cities, villages, academies and sanctums are home chiefly to MORTALS
  // (~75-85%); the cultivators among them are a rare minority. The wilds hold only
  // a scattering of recluses and rogues.
  for (const loc of locs) {
    const type = World.LOC_TYPES[loc.type];
    if (!type || loc.type === "sect" || (loc.backcountry && rng.random() < 0.92)) continue;
    const di = dangerIdx(loc);
    let cultivators, mortals = 0;
    if (type.settle) {
      const residents = (world.atlas ? 8 + type.npc * 9 : 12 + type.npc * 12) + rng.randint(0, 4);
      // Continental towns also house nobles and local retainers, seeded separately.
      const share = world.atlas ? rng.uniform(0.10, 0.17) : rng.uniform(0.15, 0.25);
      cultivators = Math.max(2, Math.round(residents * share));
      mortals = residents - cultivators;
    } else cultivators = rng.randint(2, 4);
    for (let i = 0; i < cultivators; i++) {
      const role = loc.type === "academy" && i % 3 !== 0 ? "scholar"
        : (loc.type === "sanctum" || !type.settle) && i % 2 === 0 ? "recluse" : "rogue";
      pop.push(makeWorldNpc(rng, { home: loc.id, role,
        realm: 1 + di + rng.randint(0, 2),
        rootPool: SETTLEMENT_ROOTS }));
    }
    for (let i = 0; i < mortals; i++) pop.push(makeMortalNpc(rng, loc.id));
  }
  // Unaffiliated wanderers of real strength — the era's loose stars (rare).
  const wanderers = 14 + rng.randint(0, 4);
  for (let i = 0; i < wanderers; i++) {
    const loc = locs.length ? rng.choice(locs) : null;
    pop.push(makeGenius(rng, null, loc?.id));
  }
  pop.push(makeWorldNpc(rng, { role: "recluse", rootKey: "none", physiqueKey: "titan", realm: 0, home: locs[0]?.id }));
  if (world.atlas) pop.push(...households);
  else seedNpcHouses(pop, world, rng, character);
  crownGeniuses(pop);
  return pop;
}

function surnameOf(person) {
  return person.surname || person.name.trim().split(/\s+/)[0];
}

export function ensureFamilyTree(c) {
  if (c.familyTree) return c.familyTree;
  const surname = surnameOf(c);
  const nodes = (c.clan?.ancestralTablets || []).map((tablet, index) => ({
    id: `tablet-${index}`, name: tablet.name, surname, sex: null, kin: "Ancestor", role: "family",
    generation: -2, fatherId: null, motherId: null, spouseIds: [], childIds: [], alive: false,
    realm: tablet.realm || 0, bodyRealm: 0, title: tablet.title, nobilityRank: 0,
    imperialBlood: !!c.nobility?.imperialBlood, clanRank: 0, isPlayer: false,
  }));
  return (c.familyTree = { surname, dynastyName: "", nodes, nextId: 1 });
}

export function syncFamilyTree(c, additionalRelative = null) {
  const tree = ensureFamilyTree(c);
  tree.dynastyName = (c.nobility?.imperialBlood || ["imperial_heir", "royal"].includes(c.backgroundKey))
    ? imperialDynastyName(c) || `Imperial House of ${tree.surname}` : `House of ${tree.surname}`;
  const nodes = new Map(tree.nodes.map(n => [n.id, n]));
  const upsert = (person, generation) => {
    person.familyId ??= `kin-${tree.nextId++}`;
    let node = nodes.get(person.familyId);
    if (!node) {
      node = { id: person.familyId, generation, fatherId: null, motherId: null, spouseIds: [], childIds: [] };
      tree.nodes.push(node);
      nodes.set(node.id, node);
    }
    const isPlayer = person === c;
    Object.assign(node, {
      name: person.name, surname: surnameOf(person), maidenSurname: person.maidenSurname,
      sex: person.sex ?? null, kin: isPlayer ? "You" : familyRelation(person) || "Family", role: isPlayer ? "player" : person.role,
      alive: !!person.alive, ascended: !!person.ascended, realm: person.realm || 0, bodyRealm: person.bodyRealm || 0,
      title: person.title || person.titles?.[0] || null,
      nobilityRank: person.nobility?.rank ?? person.nobilityRank ?? 0,
      imperialBlood: !!(person.nobility?.imperialBlood || person.imperialBlood || person.geno?.imperialBlood),
      clanRank: person.clan?.memberRank ?? person.clanRank ?? 0, isPlayer,
    });
    return node;
  };
  const player = upsert(c, 0);
  const family = (c.relationships || []).filter(n => effectiveRole(n) === "family" || n.bloodKin || n.married || n.clanRole);
  if (additionalRelative && !family.includes(additionalRelative)) family.push(additionalRelative);
  const parents = family.filter(n => ["Father", "Mother", "Honoured Ancestor"].includes(familyRelation(n)));
  const spouses = family.filter(n => n.married && isCompanion(n));
  const attachSpouses = (a, b) => {
    if (!a.spouseIds.includes(b.id)) a.spouseIds.push(b.id);
    if (!b.spouseIds.includes(a.id)) b.spouseIds.push(a.id);
  };
  const attachParent = (child, parent, slot) => {
    child[slot] ??= parent.id;
    if (child[slot] === parent.id && !parent.childIds.includes(child.id)) parent.childIds.push(child.id);
  };
  for (const relative of family) {
    const generation = parents.includes(relative) || ["Uncle","Aunt by marriage"].includes(relative.bloodKin) ? -1 : relative.familyParentId ? 2
      : isChildOfPlayer(relative) || relative.familySpouseId ? 1 : 0;
    upsert(relative, relative.branchGeneration ?? generation);
  }
  const branch = (c.clan?.kinsmen || []).filter(k => k.familyId?.startsWith("branch-"));
  for (const k of branch) upsert(k, k.bloodKin === "Cousin" ? 0 : -1);
  for (const p of new Set([...family, ...branch])) {
    if (!p.ancestorIds) continue;
    const [fa,mo] = p.ancestorIds.map(id=>nodes.get(id));
    const child = nodes.get(p.familyId);
    if (fa) attachParent(child, fa, "fatherId");
    if (mo) attachParent(child, mo, "motherId");
    if (fa && mo) attachSpouses(fa,mo);
  }
  const father = parents.find(n => familyRelation(n) === "Father" || (n.kin === "Honoured Ancestor" && n.sex !== "female"));
  const mother = parents.find(n => familyRelation(n) === "Mother" || (n.kin === "Honoured Ancestor" && n.sex === "female"));
  if (father) attachParent(player, nodes.get(father.familyId), "fatherId");
  if (mother) attachParent(player, nodes.get(mother.familyId), "motherId");
  if (father && mother) attachSpouses(nodes.get(father.familyId), nodes.get(mother.familyId));
  // Keep historical links to deceased spouses, remove dissolved unions.
  for (const relative of family) {
    if (relative.married || !relative.alive) continue;
    const node = nodes.get(relative.familyId);
    player.spouseIds = player.spouseIds.filter(id => id !== node.id);
    node.spouseIds = node.spouseIds.filter(id => id !== player.id);
  }
  for (const spouse of spouses) attachSpouses(player, nodes.get(spouse.familyId));
  for (const relative of family) {
    const node = nodes.get(relative.familyId);
    if (node.fatherId || node.motherId) continue;
    if (["Brother", "Sister"].includes(familyRelation(relative))) {
      const recorded = relative.parentNids;
      if (father && (!recorded?.length || recorded.includes(father.nid)))
        attachParent(node, nodes.get(father.familyId), "fatherId");
      if (mother && (!recorded?.length || recorded.includes(mother.nid)))
        attachParent(node, nodes.get(mother.familyId), "motherId");
    } else if (relative.familyParentId && nodes.has(relative.familyParentId)) {
      const parent = nodes.get(relative.familyParentId);
      attachParent(node, parent, parent.sex === "female" ? "motherId" : "fatherId");
      const co = nodes.get(relative.coParentFamilyId);
      if (co && co!==parent) {
        attachParent(node,co,parent.sex==="female" ? "fatherId" : "motherId");
        attachSpouses(parent,co);
      }
    } else if (isChildOfPlayer(relative)) {
      const co = nodes.get(relative.coParentFamilyId) ||
        nodes.get(spouses.find(n => n.name === relative.parent)?.familyId);
      const slot = c.sex === "female" ? "motherId" : "fatherId";
      attachParent(node, player, slot);
      if (co && co !== node) attachParent(node, co, slot === "fatherId" ? "motherId" : "fatherId");
    }
  }
  return tree;
}

export function setNpcSurname(npc, surname) {
  const parts = npc.name.trim().split(/\s+/);
  npc.surname = surname;
  let name = `${surname} ${(parts.length > 1 ? parts.slice(1) : parts).join(" ")}`;
  // Taking a house's surname must not make them a namesake of a living member.
  if (nameGuard && name !== npc.name && nameGuard.has(name)) {
    const h = hashStr(name), n1 = D.GIVEN_FIRST.length, n2 = D.GIVEN_SECOND.length;
    for (let i = 0; i < n1 * n2 && nameGuard.has(name); i++)
      name = `${surname} ${D.GIVEN_FIRST[(h + i) % n1]}${D.GIVEN_SECOND[(h + Math.floor(i / n1) * 7) % n2]}`;
  }
  nameGuard?.add(name);
  npc.name = name;
}

export const getImperialCapital = World.getImperialCapital;

function ensureImperialDynasty(world, rng, c) {
  world.imperialSurname ||= world.empire?.surname || (["imperial_heir", "royal"].includes(c?.backgroundKey)
    ? surnameOf(c) : rng.choice(D.SURNAMES));
  world.dynastyName = `Imperial House of ${world.imperialSurname}`;
  if (world.atlas) world.atlas.foundingSurname ??= world.imperialSurname;
}

export function imperialDynastyName(c) {
  if (!c.world) return null;
  ensureImperialDynasty(c.world, new RNG(hashStr(`imperial-dynasty|${c.name}`)), c);
  return c.world.dynastyName;
}

// One real person may be held by several records (relationship, world denizen,
// serialized copy). Stable identity is the object itself or its denizen ID — never
// the name, so unrelated namesakes stay distinct.
export const sameNpc = (a, b) => !!a && !!b && (a === b || (a.nid != null && a.nid === b.nid));
// Collapse a list to one entry per real person, keeping the first record seen.
export function uniquePeople(list) {
  const seen = new Set(), out = [];
  for (const n of list || []) {
    if (!n) continue;
    const id = n.nid ?? n;
    if (seen.has(id) || seen.has(n)) continue;
    seen.add(id); seen.add(n);
    out.push(n);
  }
  return out;
}
const isImperialKin = npc => npc.role === "family" || npc.married ||
  ["Father", "Mother", "Brother", "Sister", "Son", "Daughter", "Grandson", "Granddaughter", "Spouse"].includes(npc.kin);

export function imperialPeers(c) {
  const relations = c.relationships || [];
  const people = new Map();
  for (const npc of [...relations, ...(c.world?.npcs || [])]) {
    if (!npc) continue;
    const id = npc.nid ?? npc;
    if (!people.has(id)) people.set(id, npc);
  }
  return [...people.values()].filter(n => n.alive && (n.nobilityRank >= 4 || n.imperialBlood || n.geno?.imperialBlood))
    .sort((a, b) => (b.nobilityRank || 0) - (a.nobilityRank || 0));
}

function normalizeSovereign(c, population, throneVacant = false) {
  const relatives = (c.relationships || []).filter(n => n.alive && n.nobilityRank === 7);
  const peers = (population || []).filter(n => n?.alive && n.nobilityRank === 7);
  const sovereign = c.nobility?.rank === 7 || throneVacant ? null
    : relatives.find(isImperialKin) || relatives[0] || peers[0];
  for (const npc of new Set([...relatives, ...peers])) {
    if (sameNpc(npc, sovereign)) continue;
    npc.nobilityRank = 6;
    npc.title = peerName(6, npc);
    npc.mandate = 0;
  }
  if (sovereign && population) {
    for (let i = 0; i < population.length; i++) {
      if (sameNpc(population[i], sovereign)) population[i] = sovereign;
    }
  }
  return sovereign;
}

export function getSittingSovereign(c) {
  ensureNobility(c);
  if (c.nobility.rank === 7) return c.alive ? { isPlayer: true, person: c, kin: "Self" } : null;
  if (c.world?.throneVacant) return null;
  if (c.world && !Array.isArray(c.world.npcs)) ensurePopulation(c, new RNG(hashStr(c.name)));
  const person = normalizeSovereign(c, c.world?.npcs);
  const relation = person && c.relationships?.find(n => sameNpc(n, person));
  return person ? { isPlayer: false, person, kin: relation?.kin || null } : null;
}

export const COURT_OFFICES = {
  sovereign: "Imperial Sovereign",
  heir: "Imperial Heir",
  chancellor: "Grand Chancellor",
  marshal: "Imperial Marshal",
  preceptor: "State Preceptor",
  censor: "Imperial Censor",
};
// The appointed ministries. The Sovereign inherits and the Heir is dynastic: the
// Heir must come from the reigning house (blood or adoption), never the court at large.
export const MINISTRY_OFFICES = ["chancellor", "marshal", "preceptor", "censor"];
export const COURT_OFFICE_INFO = {
  sovereign:  { cn: "天子", kind: "throne", minRealm: 0, blurb: "Holds the Dragon Throne; the office passes only by succession." },
  heir:       { cn: "储君", kind: "dynastic", minRealm: 0, blurb: "The designated successor, drawn from the reigning house: children, then grandchildren, siblings, nephews and nieces, then other dynasts." },
  chancellor: { cn: "丞相", kind: "appointed", minRealm: 0, stat: "administration", blurb: "Heads the ministries and the treasury's ledgers." },
  marshal:    { cn: "大将军", kind: "appointed", minRealm: 2, stat: "martial prowess", blurb: "Commands the imperial armies; needs Foundation-level cultivation or better." },
  preceptor:  { cn: "国师", kind: "appointed", minRealm: 4, stat: "cultivation", blurb: "The court's cultivation authority; demands Golden Core or better." },
  censor:     { cn: "御史大夫", kind: "appointed", minRealm: 0, stat: "integrity", blurb: "Impeaches corrupt officials; an honest temperament serves best." },
};
// The royal household: positions held by marriage, birth or retirement, not appointment.
export const RETIRED_SOVEREIGN_TITLE = "Grand Retired Sovereign (太上皇)";
export const ROYAL_HOUSEHOLD = {
  consort:        { female: "Empress Consort", male: "Prince Consort", cn: "皇后", blurb: "Spouse of the reigning Sovereign." },
  dowager:        { female: "Empress Dowager", male: "Grand Prince Dowager", cn: "皇太后", blurb: "Widowed or retired consort and parent of the reigning Sovereign or Heir." },
  dowagerConsort: { female: "Dowager Consort", male: "Dowager Prince Consort", cn: "太妃", blurb: "Consort of a former Sovereign." },
  retired:        { female: RETIRED_SOVEREIGN_TITLE, male: RETIRED_SOVEREIGN_TITLE, cn: "太上皇", blurb: "A Sovereign who abdicated and lives on in retirement." },
  prince:         { female: "Imperial Princess", male: "Imperial Prince", cn: "皇子·公主", blurb: "Child of the reigning Sovereign." },
};
export const COURT_FACTIONS = {
  kin:      { name: "Imperial Kin", cn: "宗室" },
  nobility: { name: "Old Nobility", cn: "勋贵" },
  scholars: { name: "Scholar-Officials", cn: "文臣" },
  martial:  { name: "Martial Cultivators", cn: "武人" },
};
const HEIR_TIERS = ["Child", "Grandchild", "Sibling", "Nephew/Niece", "Dynastic kin"];
const householdTitle = (key, person) => ROYAL_HOUSEHOLD[key][person?.sex === "male" ? "male" : "female"];
const IMPERIAL_TITLES = new Set([
  ...Object.values(COURT_OFFICES), ...Object.values(ROYAL_HOUSEHOLD).flatMap(h => [h.female, h.male]),
  "Grand Duchess", ...D.NOBILITY_RANKS.slice(1).map(r => r.name), "Imperial Duke", "Imperial Consort",
]);
export const isImperialTitle = title => !!title && IMPERIAL_TITLES.has(title);

export const atImperialCapital = c => !c.world || c.location === getImperialCapital(c)?.id;
const palaceRefusal = c => celestialResult(false, `You must travel to ${getImperialCapital(c)?.name || "the Imperial Capital"} to take this action in person.`);

/* ---------- one identity for every imperial seat: "player" | nid | "fam:<familyId>" ---------- */
export function imperialKey(c, person) {
  if (!person) return null;
  if (person === c) return "player";
  if (person.id && c.clan?.kinsmen?.includes(person)) return "clan:" + person.id;
  if (person.nid != null) return person.nid;
  return person.familyId ? `fam:${person.familyId}` : null;
}
export function imperialPersonByKey(c, key) {
  if (key == null) return null;
  if (key === "player") return c;
  if (typeof key === "string" && key.startsWith("clan:")) return c.clan?.kinsmen?.find(k => k.id === key.slice(5)) || null;
  if (typeof key === "string" && key.startsWith("fam:")) {
    const id = key.slice(4);
    return (c.relationships || []).find(n => n?.familyId === id) || null;
  }
  return findPerson(c, key);
}
function keyIs(c, key, person) {
  if (key == null || !person) return false;
  if (person === c) return key === "player";
  if (key === "player") return false;
  if (typeof key === "string" && key.startsWith("clan:")) return imperialPersonByKey(c, key) === person;
  if (person.nid != null && key === person.nid) return true;
  if (person.familyId && key === `fam:${person.familyId}`) return true;
  if (typeof key === "number" && person.nid == null && person.familyId) return findPerson(c, key)?.familyId === person.familyId;
  return false;
}
const livingPerson = (c, p) => !!p && (p === c ? !!c.alive : !!p.alive);
const personAge = (c, p) => p === c ? (c.age || 0) : p.age ?? (p.born != null ? (c.age || 0) - p.born : 0);
const personRank = (c, p) => p === c ? (c.nobility?.rank || 0) : (p.nobilityRank || 0);
const personBlood = (c, p) => p === c ? !!c.nobility?.imperialBlood : !!(p.imperialBlood || p.geno?.imperialBlood);
const marriedIntoHouse = p => !!(p.marriedIn || p.maidenSurname || ["Empress Consort", "Imperial Consort"].includes(p.title));
function ensureHousehold(empire) {
  const hh = empire.household ||= {};
  hh.consort ??= null;
  if (!Array.isArray(hh.dowagers)) hh.dowagers = [];
  if (!Array.isArray(hh.retired)) hh.retired = [];
  if (!Array.isArray(hh.children)) hh.children = [];
  if (!Array.isArray(hh.parentsOfThrone)) hh.parentsOfThrone = [];
  return hh;
}

// Genealogy across the player's records (kin labels) and the world (parentNids).
function imperialKinGraph(c, extra = []) {
  const rel = (c.relationships || []).filter(Boolean);
  const world = Array.isArray(c.world?.npcs) ? c.world.npcs : [];
  const people = uniquePeople([...rel, ...world, ...extra.filter(p => p && p !== c)]);
  const relSet = new Set(rel);
  const byNid = new Map();
  for (const p of people) if (p.nid != null && !byNid.has(p.nid)) byNid.set(p.nid, p);
  const all = [c, ...people];
  const canon = p => {
    if (!p) return null;
    if (p === c) return c;
    return (p.nid != null && byNid.get(p.nid)) || (p.familyId && rel.find(n => n.familyId === p.familyId)) || p;
  };
  // Without parent records, the player and their siblings still share a household.
  const ownParents = rel.filter(n => ["Father", "Mother"].includes(familyRelation(n)));
  const household = ownParents.length ? ownParents : [{ hearth: true }];
  const unrecordedParents = rel.filter(n => n.married && isCompanion(n) && !n.bloodKin);
  const parents = new Map([[c, household]]);
  for (const p of people) {
    if (!p.parentNids?.length && !relSet.has(p)) continue;
    let ps = (p.parentNids || []).map(id => byNid.get(id)).filter(Boolean);
    if (relSet.has(p)) {
      const kin = familyRelation(p);
      if ((kin === "Brother" || kin === "Sister") && !p.parentNids?.length) ps = household;
      else if (isChildOfPlayer(p)) {
        // A later marriage must never make a child their own parent.
        const other = rel.find(n => n !== p && (p.coParentFamilyId ? n.familyId === p.coParentFamilyId : p.parent && n.name === p.parent));
        ps.push(c);
        if (other) ps.push(other);
        else if (!p.coParentFamilyId && !p.parent && unrecordedParents.length === 1)
          ps.push(unrecordedParents[0]); // legacy records with a single spouse
      } else if ((kin === "Grandson" || kin === "Granddaughter") && p.familyParentId) {
        const parent = rel.find(n => n.familyId === p.familyParentId);
        if (parent) ps = [...ps, parent];
      }
    }
    parents.set(p, [...new Set(ps.map(canon))]);
  }
  const kids = new Map();
  for (const p of all) for (const q of parents.get(p) || []) {
    if (!kids.has(q)) kids.set(q, []);
    kids.get(q).push(p);
  }
  const childrenOf = x => kids.get(canon(x)) || [];
  const parentsOf = x => (parents.get(canon(x)) || []).filter(q => !q.hearth);
  const siblingsOf = x => {
    const me = canon(x);
    return [...new Set((parents.get(me) || []).flatMap(q => kids.get(q) || []))].filter(p => p !== me);
  };
  return { all, canon, childrenOf, parentsOf, siblingsOf };
}

// Why a person may not stand as Heir to the given Sovereign ("" when eligible).
function heirBar(c, p, sovereign, empire) {
  if (!livingPerson(c, p)) return "deceased";
  if (p === sovereign || (p !== c && sovereign !== c && sameNpc(p, sovereign))) return "the Sovereign";
  const hh = empire?.household || {};
  if ((hh.retired || []).some(k => keyIs(c, k, p))) return "an abdicated Sovereign";
  if (p === c) {
    if ((c.nobility?.rank || 0) >= 7) return "the Sovereign";
    if (c.statePreceptor && c.backgroundKey !== "imperial_heir") return "serves as State Preceptor";
    if (!isDynast(c, c)) return "outside the reigning dynasty";
    return "";
  }
  if (marriedIntoHouse(p) || keyIs(c, hh.consort, p) || (hh.dowagers || []).some(k => keyIs(c, k, p))) return "married into the house";
  if (p.demonic) return "fallen to the demonic path";
  return "";
}
function isDynast(c, p) {
  const surname = c.world?.imperialSurname;
  if (!surname || !livingPerson(c, p) || !personBlood(c, p) || surnameOf(p) !== surname) return false;
  return p === c || (!marriedIntoHouse(p) && !(p.married && isCompanion(p)));
}
const hasPlayerClaim = c => isImperialHouse(c) && (c.nobility?.rank === 6 || ["imperial_heir", "royal"].includes(c.backgroundKey));

// The line of succession for a Sovereign (the sitting one by default): children,
// grandchildren, siblings, nephews/nieces, then other members of the house.
// Never an unrelated official. Each entry: { person, key, tier, relation }.
export function imperialHeirCandidates(c, sovereign = getSittingSovereign(c)?.person, opts = {}) {
  if (!c?.world) return [];
  const empire = c.world.empire || {};
  if (!sovereign) {
    // A claimant awaiting investiture is still the heir during an interregnum.
    return c.world.throneVacant && empire.offices?.heir === "player" && c.alive && hasSuccessionClaim(c)
      ? [{ person: c, key: "player", tier: 0, relation: "Claimant" }] : [];
  }
  const g = opts.graph || imperialKinGraph(c, [sovereign]);
  const S = g.canon(sovereign);
  const kids = g.childrenOf(S);
  const siblings = g.siblingsOf(S);
  const groups = [kids, kids.flatMap(g.childrenOf), siblings, siblings.flatMap(g.childrenOf),
    g.all.filter(p => isDynast(c, p))];
  const seen = new Set(), out = [];
  groups.forEach((group, tier) => {
    for (const p of group) {
      if (seen.has(p)) continue;
      seen.add(p);
      if (heirBar(c, p, S, empire)) continue;
      out.push({ person: p, key: imperialKey(c, p), tier, relation: HEIR_TIERS[tier] });
    }
  });
  // Older saves could promote a sibling solely because the heir accepted
  // the teaching seal. An explicit designation still wins in ensureEmpire.
  const restoreBirthright = c.backgroundKey === "imperial_heir" && c.statePreceptor && !empire.heirDesignation;
  const current = opts.natural || restoreBirthright ? null : empire.offices?.heir;
  const rank = x => [x.tier, keyIs(c, current, x.person) ? 0 : 1, x.person === c && hasPlayerClaim(c) ? 0 : 1,
    -personRank(c, x.person), -personAge(c, x.person)];
  const cmp = (a, b) => { const ra = rank(a), rb = rank(b); for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i]; return 0; };
  return out.sort(cmp);
}

// The consort of a Sovereign: your spouse when you reign, your other parent when
// a parent reigns, you when you are wed to the throne, else the world spouse bond.
function sovereignConsortOf(c, sovereign) {
  if (!sovereign) return null;
  const rel = c.relationships || [];
  if (sovereign === c) {
    const spouses = rel.filter(n => n.alive && n.married && isCompanion(n));
    const current = c.world.empire.household.consort;
    return spouses.find(n => keyIs(c, current, n)) || spouses[0] || null;
  }
  const relS = rel.find(n => n === sovereign || sameNpc(n, sovereign));
  if (relS) {
    if (relS.married && isCompanion(relS)) return c.alive ? c : null;
    if (familyRelation(relS) === "Father") return rel.find(n => familyRelation(n) === "Mother" && !n.married && n.alive) || null;
    if (familyRelation(relS) === "Mother") return rel.find(n => familyRelation(n) === "Father" && !n.married && n.alive) || null;
  }
  const spouse = anyBondKind(sovereign, "spouse")[0];
  return spouse ? npcByNid(c, spouse.nid) : null;
}

export function designateConsort(c, spouse) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  if (!c.alive || c.nobility?.rank !== 7 || !spouse?.alive || !spouse.married ||
      !isCompanion(spouse) || !c.relationships.includes(spouse))
    return celestialResult(false, "Only a living spouse of the reigning Sovereign may hold this seal.");
  const empire = ensureEmpire(c);
  if (keyIs(c, empire.household.consort, spouse)) return celestialResult(false, "They already hold the seal.");
  linkWorldNpc(c, spouse);
  empire.household.consort = imperialKey(c, spouse);
  ensureEmpire(c);
  const text = spouse.name + " receives the seal of " + resolveTitle(c, spouse) + ".";
  appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  return celestialResult(true, text);
}

// The single authority on a person's place in the empire: throne, household or office.
// Returns { key, kind, title, cn } or null. Reads the empire state only (cheap).
export function imperialPosition(c, person) {
  if (!c || !person || !livingPerson(c, person)) return null;
  if (personRank(c, person) === 7) return { key: "sovereign", kind: "throne", title: COURT_OFFICES.sovereign, cn: COURT_OFFICE_INFO.sovereign.cn };
  const empire = c.world?.empire;
  if (!empire) return null;
  const hh = empire.household || {};
  const is = key => keyIs(c, key, person);
  const house = key => ({ key, kind: "household", title: householdTitle(key, person), cn: ROYAL_HOUSEHOLD[key].cn });
  if ((hh.retired || []).some(is)) return house("retired");
  if (is(hh.consort)) return house("consort");
  if (c.nobility?.rank === 7 && person.married && isCompanion(person) && c.relationships?.includes(person))
    return { key: "imperialConsort", kind: "household", title: "Imperial Consort", cn: "皇妃" };
  if ((hh.dowagers || []).some(is)) return house((hh.parentsOfThrone || []).some(is) ? "dowager" : "dowagerConsort");
  for (const office of Object.keys(COURT_OFFICES)) {
    if (office !== "sovereign" && is(empire.offices?.[office]))
      return { key: office, kind: COURT_OFFICE_INFO[office].kind, title: COURT_OFFICES[office], cn: COURT_OFFICE_INFO[office].cn };
  }
  if ((hh.children || []).some(is)) return house("prince");
  return null;
}
export function peerName(rank, person) {
  return rank === 6 && person?.sex === "female" ? "Grand Duchess" : D.NOBILITY_RANKS[rank]?.name;
}
function peerageTitle(p) {
  const rank = p.nobilityRank || 0;
  if (!rank) return null;
  if (rank === 5 && (p.imperialBlood || p.geno?.imperialBlood)) return marriedIntoHouse(p) ? "Imperial Consort" : "Imperial Duke";
  return peerName(rank, p) || null;
}
// The one title resolver used by People, the Imperial Court, the Clan Hall, NPC
// profiles and event text: empire position first, then a personal title (sect,
// epithet), then peerage, then clan rank.
export function resolveTitle(c, person) {
  if (!person) return null;
  const pos = imperialPosition(c, person);
  if (pos) return pos.title;
  if (person === c) {
    const rank = c.nobility?.rank || 0;
    return rank ? peerName(rank, c) : null;
  }
  if (person.title && person.title !== person.imperialTitle && !isImperialTitle(person.title)) return person.title;
  return peerageTitle(person) || (person.clanKey && person.clanRank >= 3 ? D.clanRankName(person.clanRank, person.sex) : null);
}
export const officeOf = (c, person) => imperialPosition(c, person)?.key || null;
// Birth occupations such as "the Imperial Sovereign" describe a seat, not a trade:
// they are hidden once the resolver says otherwise (or shows the seat itself).
export function displayOccupation(c, person) {
  const occ = person?.occupation;
  if (!occ) return null;
  if (/^the imperial (sovereign|consort)$/i.test(occ)) return null;
  if (/\bimperial (sovereign|consort|prince|princess)\b/i.test(occ) && imperialPosition(c, person)) return null;
  return occ;
}

// Cached title strings stay strictly derived from the empire state.
function syncImperialPerson(c, p, capitalId) {
  const managed = p.nid != null || p.imperialTitle != null;
  const pos = imperialPosition(c, p);
  const office = pos && Object.hasOwn(COURT_OFFICES, pos.key) ? pos.key : null;
  if (pos) {
    if (p.title !== pos.title) {
      if (p.title && p.title !== p.imperialTitle && !isImperialTitle(p.title)) p.beforeTitle ??= p.title;
      p.title = pos.title;
    }
    p.imperialTitle = pos.title;
  } else if (managed && (p.imperialTitle != null || p.courtOffice)) {
    if (p.title === p.imperialTitle || isImperialTitle(p.title)) {
      const before = p.beforeTitle ?? (isImperialTitle(p.beforeCourt?.title) ? null : p.beforeCourt?.title);
      p.title = before || peerageTitle(p);
    }
    delete p.imperialTitle;
    delete p.beforeTitle;
  }
  if (office) {
    if (!p.courtOffice) p.beforeCourt = { role: p.role, title: p.beforeTitle ?? null };
    p.courtOffice = office;
    p.role = "court";
    if (capitalId != null) p.home = capitalId;
  } else if (p.courtOffice && managed) {
    delete p.courtOffice;
    if (p.beforeCourt) {
      if (p.role === "court") p.role = p.beforeCourt.role;
      delete p.beforeCourt;
    }
  }
}
function syncImperialTitles(c, empire, capitalId) {
  // Only people who hold, held or may hold a seat need their cached title checked.
  const hh = empire.household || {};
  const keys = new Set([...Object.values(empire.offices || {}), hh.consort, ...(hh.dowagers || []), ...(hh.retired || []), ...(hh.children || [])]
    .filter(k => k != null && k !== "player"));
  for (const k of [...keys]) if (typeof k === "number") { const p = findPerson(c, k); if (p?.familyId) keys.add(`fam:${p.familyId}`); }
  const relevant = p => p && (p.nid != null || p.familyId) && (p.married || p.courtOffice || p.imperialTitle != null || p.nobilityRank === 7 ||
    keys.has(p.nid) || (p.familyId && keys.has(`fam:${p.familyId}`)));
  const seen = new Set();
  for (const p of [...(c.relationships || []), ...(Array.isArray(c.world?.npcs) ? c.world.npcs : [])]) {
    if (seen.has(p) || !relevant(p)) continue;
    seen.add(p);
    syncImperialPerson(c, p, capitalId);
  }
  for (const k of c.clan?.kinsmen || []) {
    const pos = imperialPosition(c, k);
    if (pos && Object.hasOwn(COURT_OFFICES, pos.key)) k.courtOffice = pos.key;
    else delete k.courtOffice;
  }
  // The player's own office is recorded on the seat, never as a borrowed NPC role.
  const mine = Object.keys(COURT_OFFICES).find(o => o !== "sovereign" && empire.offices?.[o] === "player");
  if (mine) c.courtOffice = mine;
  else delete c.courtOffice;
  if (c.beforeCourt) {
    if (c.role === "court") c.role = c.beforeCourt.role;
    delete c.beforeCourt;
  }
  if (Object.values(COURT_OFFICES).includes(c.title)) delete c.title;
}

/* ---------------- ministers: loyalty, competence, faction ---------------- */
export function courtLoyalty(c, p) {
  if (!p || p === c) return 100;
  const relation = (c.relationships || []).find(n => n === p || sameNpc(n, p));
  const bond = relation && c.nobility?.rank === 7 ? (relation.affinity || 0) / 4 : 0;
  return clamp(Math.round((p.courtLoyalty ?? 50) + bond), 0, 100);
}
export function courtFaction(c, p) {
  if (!p) return null;
  if (isDynast(c, p) || (p !== c && isImperialKin(p) && personBlood(c, p))) return "kin";
  if (personRank(c, p) >= 1) return "nobility";
  if (p !== c && (["court", "scholar"].includes(effectiveRole(p)) || isMortalNpc(p))) return "scholars";
  return "martial";
}
export function officeCompetence(c, office, p) {
  const realm = p === c ? (c.realm || 0) : (p.realm || 0);
  const age = Math.min(90, personAge(c, p));
  const rank = personRank(c, p);
  const honor = p === c ? 0.5 : tmpr(p)?.honor ?? 0.5;
  const scholarly = p !== c && ["court", "scholar"].includes(effectiveRole(p)) ? 12 : 0;
  const wins = p === c ? 0 : Math.min(20, p.deeds?.wins || 0);
  const score = office === "chancellor" ? 15 + realm * 5 + age / 3 + rank * 3 + scholarly
    : office === "marshal" ? 10 + realm * 8 + wins + (p.weaponType ? 6 : 0)
    : office === "preceptor" ? realm * 10 + (p.methodKey ? 5 : 0)
    : office === "censor" ? 15 + realm * 4 + honor * 35 + scholarly / 2
    : 30 + realm * 5 + rank * 4;
  return clamp(Math.round(score), 0, 100);
}
function ministerBar(c, office, p, empire) {
  if (!livingPerson(c, p)) return "deceased";
  if (personRank(c, p) === 7) return "the Sovereign";
  const hh = empire?.household || {};
  if ((c.nobility?.rank === 7 && p.married && isCompanion(p)) || keyIs(c, hh.consort, p) || (hh.dowagers || []).some(k => keyIs(c, k, p))) return "a consort may not hold a ministry";
  if ((hh.retired || []).some(k => keyIs(c, k, p))) return "an abdicated Sovereign";
  if (personAge(c, p) < D.COURT_MIN_AGE) return `under ${D.COURT_MIN_AGE}`;
  const need = COURT_OFFICE_INFO[office]?.minRealm || 0;
  if ((p === c ? c.realm || 0 : p.realm || 0) < need) return `needs ${D.REALMS[need][0]} cultivation`;
  if (p === c) return office === "preceptor" ? "" : "you cannot appoint yourself";
  if (p.demonic) return "fallen to the demonic path";
  if (p.sectKey && (p.sectRank || 0) >= 3) return "bound to lead their sect";
  if (p.clanKey && p.clanRank === 4) return "heads a rival clan";
  return "";
}
// Bars that unseat a sitting minister (others only stop a new appointment).
const HARD_BARS = new Set(["deceased", "the Sovereign", "a consort may not hold a ministry", "an abdicated Sovereign"]);
function courtHolderOffice(c, empire, p) {
  return Object.keys(COURT_OFFICES).find(o => o !== "sovereign" && keyIs(c, empire.offices?.[o], p)) || null;
}
// Everyone who could be named to an office, with their qualifications.
// Heir: the dynastic line only. Ministries: court officials, peers, notable
// independent cultivators, and (for a reigning player) your own acquaintances.
export function courtOfficeCandidates(c, office, opts = {}) {
  if (!c?.world || !Object.hasOwn(COURT_OFFICES, office) || office === "sovereign") return [];
  const empire = c.world.empire || ensureEmpire(c);
  const sovereign = getSittingSovereign(c)?.person;
  const describe = (p, extra = {}) => ({
    person: p, key: imperialKey(c, p), name: p === c ? c.name : p.name,
    loyalty: courtLoyalty(c, p), competence: officeCompetence(c, office, p), faction: courtFaction(c, p),
    realm: p === c ? c.realm || 0 : p.realm || 0, power: Math.round(p === c ? 0 : p.power || npcPower(p)),
    age: personAge(c, p), holds: courtHolderOffice(c, empire, p), ...extra,
  });
  if (office === "heir") {
    const natural = imperialHeirCandidates(c, sovereign, { natural: true })[0]?.person;
    return imperialHeirCandidates(c, sovereign).map(x => describe(x.person, {
      eligible: true, reason: "", tier: x.tier, relation: x.relation, natural: x.person === natural, score: 100 - x.tier * 10,
      current: keyIs(c, empire.offices?.heir, x.person),
    }));
  }
  const world = Array.isArray(c.world.npcs) ? c.world.npcs : [];
  const reigning = c.nobility?.rank === 7;
  const pool = uniquePeople([
    ...(reigning ? (c.clan?.kinsmen || []).filter(k => k.alive && !k.recruited && k.age >= D.COURT_MIN_AGE) : []),
    ...(reigning || opts.all ? (c.relationships || []).filter(n => n?.alive && (n.age ?? personAge(c, n)) >= D.COURT_MIN_AGE) : []),
    ...world.filter(n => n?.alive && (n.role === "court" || (n.nobilityRank || 0) >= 1 ||
      ((n.realm || 0) >= 4 && ["rogue", "recluse", "scholar"].includes(n.role)))),
    ...(c.statePreceptor && office === "preceptor" ? [c] : []),
  ]);
  const current = imperialPersonByKey(c, empire.offices?.[office]);
  const rows = pool.map(p => {
    const reason = ministerBar(c, office, p, empire);
    const row = describe(p, { eligible: !reason, reason });
    row.score = Math.round(row.competence * 0.6 + row.loyalty * 0.4);
    row.current = !!current && (p === current || sameNpc(p, current));
    return row;
  });
  rows.sort((a, b) => (b.eligible - a.eligible) || (b.score - a.score));
  if (opts.limit == null) return rows;
  const top = rows.slice(0, opts.limit);
  // The shortlist must never hide the sovereign's own household or retainers.
  if (reigning) for (const row of rows) {
    if (!top.includes(row) && (c.clan?.kinsmen?.includes(row.person) || c.relationships?.includes(row.person))) top.push(row);
  }
  const held = rows.find(r => r.current);
  if (held && !top.includes(held)) top.push(held);
  return top;
}

function recordHistory(c, key, site, text, other = null) {
  const atlas = c.world?.atlas;
  if (atlas && site != null) atlas.events.push({ year: atlas.years + (c.world.year || 0), key, site, text, other });
}

export function endImperialReign(c, empire, fate) {
  const sitting = empire.sitting;
  if (!sitting) return;
  const { name, surname, title } = sitting;
  empire.pastSovereigns.push({ name, surname, title, years: empire.reignYears, fate, endAge: c.age });
  recordHistory(c, "throne", empire.capitalLocId, name + " left the throne after " + empire.reignYears + " years (" + fate + ").");
  // The reigning consort becomes a dowager; an abdicating Sovereign retires.
  const hh = ensureHousehold(empire);
  const consort = imperialPersonByKey(c, hh.consort);
  // (a usurper's victims keep no household standing)
  if (fate !== "usurpation" && consort && livingPerson(c, consort) && !hh.dowagers.some(k => keyIs(c, k, consort))) hh.dowagers.push(hh.consort);
  hh.consort = null;
  const former = imperialPersonByKey(c, sitting.id);
  if (fate === "abdication" && former && livingPerson(c, former) && !hh.retired.includes(sitting.id)) hh.retired.push(sitting.id);
  delete empire.heirDesignation;
  empire.sitting = null;
}

// Phase 3: the chronicled dynasty (reigns, cadet lines, governors, banners,
// tributaries, protectorates, inherited arts) as the living court sees it.
function syncDynastyChronicle(world, empire) {
  const d = world.atlas?.dynasty;
  if (!d) return;
  const last = d.reigns.at(-1);
  empire.chronicle = {
    reigns: d.reigns.length, era: last?.eraName || null, lastChronicledSovereign: last?.name || null,
    disputes: d.disputes.length,
    cadetBranches: d.cadetBranches.map(b => ({ key: b.key, name: b.name, seat: b.seat, fief: b.fief })),
    governors: d.governors.map(g => ({ province: g.province, name: g.name, title: g.title, seat: g.seat })),
    banners: d.armies.map(b => ({ key: b.key, name: b.name, station: b.station, troops: b.troops })),
    tributaries: d.tributaries.map(t => t.key), protectorates: d.protectorates.map(p => p.key),
    inheritedArts: d.inheritedArts.map(x => x.key),
  };
}
function syncSittingDynastyReign(world, ruler, empire) {
  const a = world?.atlas;
  const reigns = a?.dynasty?.reigns;
  if (!ruler || !Array.isArray(reigns) || !reigns.length) return;
  const baseSur = a.foundingSurname || world.imperialSurname || "";
  for (const r of reigns) {
    if (!r.surname && !String(r.name || "").includes(" ") && baseSur) r.surname = baseSur;
    if (Object.hasOwn(r, "sitting")) delete r.sitting;
  }
  const last = reigns.at(-1);
  const lastFull = last.fullName || (String(last.name || "").includes(" ") ? last.name : ((last.surname || baseSur) + " " + last.name).trim());
  if (last.endYear == null && lastFull !== ruler.name) {
    const year = (a.years || 0) + (world.year || 0);
    last.endYear = year;
    if (!last.fate || last.fate === "reigning") last.fate = "passed the throne";
    const matchFig = (a.historicalFigures || []).find(p => p.imperial && p.reign && p.reign.to == null && p.reign.from === last.startYear);
    if (matchFig) matchFig.reign.to = year;
    reigns.push({
      name: ruler.name,
      surname: surnameOf(ruler),
      fullName: ruler.name,
      eraName: last.eraName || "Present",
      startYear: year,
      endYear: null,
      fate: "reigning",
    });
  }
  syncDynastyChronicle(world, empire);
}
export function ensureEmpire(c, rng = new RNG(hashStr(`imperial-court|${c.name}`))) {
  return withNameGuard(c, () => ensureEmpireUnguarded(c, rng));
}
function ensureEmpireUnguarded(c, rng = new RNG(hashStr(`imperial-court|${c.name}`))) {
  const world = c.world;
  if (!world) return null;
  const empire = world.empire ||= {};
  ensureImperialDynasty(world, rng, c);
  const capital = getImperialCapital(c);
  empire.dynastyName = world.dynastyName;
  empire.surname = world.imperialSurname;
  empire.capitalLocId = capital?.id ?? null;
  syncDynastyChronicle(world, empire);
  empire.sovereignCount ??= 0;
  empire.reignYears ??= 0;
  empire.stability ??= 70;
  // Convert old denominations once. A depleted exchequer stays depleted.
  if (!empire.fiscalVersion) {
    const target = imperialReserveTarget(c, empire.stability);
    const old = empire.treasury;
    empire.treasury = old == null ? Math.round(target * 0.9)
      : Math.max(old, Math.min(Math.round(target * 0.9), old * 1000));
    empire.fiscalVersion = 1;
  }
  empire.pastSovereigns ??= [];
  empire.edicts ??= [];
  const offices = empire.offices ||= {};
  const legacyHousehold = !empire.household;
  const hh = ensureHousehold(empire);
  const factions = empire.factions ||= {};
  for (const key of Object.keys(COURT_FACTIONS)) factions[key] = clamp(Number.isFinite(factions[key]) ? factions[key] : 50, 0, 100);

  if (!Array.isArray(world.npcs)) ensurePopulation(c, rng);
  if (world._nid == null) ensureNids(world);
  const everyone = () => uniquePeople([...(c.relationships || []), ...world.npcs]);
  if (legacyHousehold) {
    // Saves from before the household: recover retirees from their recorded title.
    for (const p of everyone()) if (p?.alive && p.title === RETIRED_SOVEREIGN_TITLE && imperialKey(c, p) != null) hh.retired.push(imperialKey(c, p));
  }
  if (world._reusedEmpireState) {
    const rs = world._reusedEmpireState;
    delete world._reusedEmpireState;
    if (Number.isFinite(rs.stability)) empire.stability = rs.stability;
    if (Number.isFinite(rs.treasury)) empire.treasury = rs.treasury;
    if (Array.isArray(rs.pastSovereigns) && rs.pastSovereigns.length) empire.pastSovereigns = rs.pastSovereigns;
    if (Number.isFinite(rs.sovereignCount)) empire.sovereignCount = rs.sovereignCount;
    if (Number.isFinite(rs.reignYears)) empire.reignYears = rs.reignYears;
    if (rs.sitting?.name && c.nobility?.rank !== 7) {
      for (const n of world.npcs) {
        if (n?.alive && n.nobilityRank === 7 && n.name !== rs.sitting.name) {
          n.nobilityRank = 5; n.leader = false; n.title = "Former Sovereign"; n.mandate = 0;
        }
      }
      let match = world.npcs.find(n => n?.alive && n.name === rs.sitting.name);
      if (!match) {
        const nid = Math.max(world._nid || 0, ...world.npcs.map(x => (x?.nid ?? -1) + 1));
        match = {
          nid, name: rs.sitting.name, surname: rs.sitting.surname || rs.sitting.name.split(/\s+/)[0],
          sex: "male", age: 52, maxAge: 420, alive: true, realm: 8, role: "court", leader: true,
          nobilityRank: 7, title: COURT_OFFICES.sovereign, imperialBlood: true, home: empire.capitalLocId, mandate: 70,
          geno: { rootKey: "heavenly", imperialBlood: true },
        };
        world._nid = nid + 1;
        world.npcs.push(match);
      } else {
        match.nobilityRank = 7; match.leader = true; match.role = "court";
        match.title = COURT_OFFICES.sovereign; match.imperialBlood = true; match.home = empire.capitalLocId;
      }
      empire.sitting = { id: match.nid, name: match.name, surname: match.surname || surnameOf(match), title: COURT_OFFICES.sovereign };
      offices.sovereign = match.nid;
    }
  }
  const sovereign = getSittingSovereign(c);
  const ruler = sovereign?.person;
  if (ruler && !sovereign.isPlayer && !world.npcs.includes(ruler)) linkWorldNpc(c, ruler);
  const rulerId = ruler ? (sovereign.isPlayer ? "player" : ruler.nid) : null;
  if (empire.sitting && empire.sitting.id !== rulerId) {
    const previous = empire.sitting.id === "player" ? c
      : [...(c.relationships || []), ...world.npcs].find(n => n?.nid === empire.sitting.id);
    endImperialReign(c, empire, previous?.alive ? "abdication" : previous?.ascended ? "ascension" : "death");
    if (!ruler && previous && previous !== c && !previous.alive && resolveImperialSuccession(c, previous, rng)) {
      return empire;
    }
  }
  if (ruler && !empire.sitting) {
    if (empire.sovereignCount) empire.reignYears = 0;
    empire.sovereignCount++;
    recordHistory(c, "throne", empire.capitalLocId, ruler.name + (empire.sovereignCount === 1 ? " held the Dragon Throne at the opening of this life." : " took the Dragon Throne."));
    empire.sitting = { id: rulerId, name: ruler.name, surname: surnameOf(ruler), title: COURT_OFFICES.sovereign };
  }
  if (ruler) syncSittingDynastyReign(world, ruler, empire);
  offices.sovereign = rulerId;

  // ---- the royal household ----
  const consort = ruler ? sovereignConsortOf(c, ruler) : null;
  if (consort && consort !== c && !world.npcs.includes(consort)) linkWorldNpc(c, consort);
  hh.consort = consort ? imperialKey(c, consort) : null;
  if (legacyHousehold) {
    for (const p of everyone()) {
      if (!p?.alive || p === consort || !["Empress Consort", "Prince Consort"].includes(p.title)) continue;
      const key = imperialKey(c, p);
      if (key != null) hh.dowagers.push(key);
    }
  }
  const stillHere = key => { const p = imperialPersonByKey(c, key); return livingPerson(c, p) && !keyIs(c, rulerId, p); };
  hh.retired = [...new Set(hh.retired)].filter(stillHere);
  hh.dowagers = [...new Set(hh.dowagers)].filter(k => stillHere(k) && !keyIs(c, hh.consort, imperialPersonByKey(c, k)));

  // ---- the Heir: from the house only, by priority, or as the Sovereign designates ----
  let heir = null;
  const g = ruler ? imperialKinGraph(c, [ruler]) : null;
  if (ruler) {
    const line = imperialHeirCandidates(c, ruler, { graph: g });
    const designated = empire.heirDesignation;
    if (designated === "vacant") heir = null;
    else if (designated != null && line.some(x => keyIs(c, designated, x.person))) heir = line.find(x => keyIs(c, designated, x.person)).person;
    else {
      if (designated != null) delete empire.heirDesignation;
      heir = line[0]?.person || null;
    }
  } else if (c.alive && (c.nobility?.rank || 0) < 7 && (!c.statePreceptor || c.backgroundKey === "imperial_heir") && hasSuccessionClaim(c)) {
    heir = c;                                          // the claimant to a vacant throne
  }
  offices.heir = heir ? imperialKey(c, heir) : null;
  if (heir && offices.heir == null) { linkWorldNpc(c, heir); offices.heir = heir.nid; }
  hh.children = g ? g.childrenOf(ruler).filter(p => livingPerson(c, p)).map(p => imperialKey(c, p)).filter(k => k != null) : [];
  hh.parentsOfThrone = g ? [ruler, heir].filter(Boolean).flatMap(p => g.parentsOf(p)).map(p => imperialKey(c, p)).filter(k => k != null) : [];

  // ---- the ministries ----
  const taken = [ruler, heir].filter(Boolean);
  const isTaken = p => taken.some(t => t === p || (t !== c && p !== c && sameNpc(t, p)));
  for (const office of MINISTRY_OFFICES) {
    let holder = null;
    if (office === "preceptor" && c.alive && c.statePreceptor && (!isTaken(c) || heir === c)) holder = c;
    else {
      const current = imperialPersonByKey(c, offices[office]);
      if (current && current !== c && !isTaken(current) && !HARD_BARS.has(ministerBar(c, office, current, empire))) holder = current;
    }
    // A reigning player governs their own vacancies; NPC courts fill theirs at once.
    const fill = !holder && (!sovereign?.isPlayer || offices[office] === undefined);
    if (fill) {
      const best = courtOfficeCandidates(c, office).find(x => x.eligible && !isTaken(x.person) && x.person !== c &&
        (x.person.role === "court" || ((x.person.nobilityRank || 0) >= 4 && !isImperialKin(x.person))));
      holder = best?.person || null;
      if (!holder && capital) {
        holder = makeWorldNpc(rng, { role: "court", home: capital.id, realm: Math.max(3, COURT_OFFICE_INFO[office].minRealm), age: 30 });
        linkWorldNpc(c, holder);
      }
    }
    offices[office] = holder ? imperialKey(c, holder) : null;
    if (holder) taken.push(holder);
  }
  syncImperialTitles(c, empire, capital?.id ?? null);
  syncImperialClan(c, sovereign);
  return empire;
}

/* ------------------ appointment, dismissal, designation ------------------ */
function shiftFaction(empire, faction, amount) {
  if (!faction || !empire.factions) return;
  empire.factions[faction] = clamp((empire.factions[faction] ?? 50) + amount, 0, 100);
}
function sovereignMandate(c, actor, amount) {
  if (!amount) return;
  if (actor === c) c.nobility.mandate = clamp((c.nobility.mandate || 0) + amount, 0, 100);
  else if (actor) actor.mandate = clamp((actor.mandate || 0) + amount, 0, 100);
}
function bruise(c, p, loyalty, affinity) {
  if (!p || p === c) return;
  p.courtLoyalty = clamp((p.courtLoyalty ?? 50) + loyalty, 0, 100);
  const relation = (c.relationships || []).find(n => n === p || sameNpc(n, p));
  if (relation && affinity) relation.affinity = clamp((relation.affinity || 0) + affinity, -100, 100);
}
// What a change of officeholder will cost or win: { stability, mandate, notes, incumbent }.
export function appointmentConsequences(c, office, person) {
  const empire = c.world?.empire;
  const out = { stability: 0, mandate: 0, notes: [], personNotes: [], incumbent: null };
  if (!empire || !Object.hasOwn(COURT_OFFICES, office)) return out;
  const incumbent = imperialPersonByKey(c, empire.offices?.[office]);
  if (incumbent && livingPerson(c, incumbent) && !(person && (incumbent === person || (incumbent !== c && person !== c && sameNpc(incumbent, person))))) {
    out.incumbent = incumbent;
    const comp = office === "heir" ? 40 : officeCompetence(c, office, incumbent);
    out.stability -= 2 + Math.round(comp / 25);
    const f = courtFaction(c, incumbent);
    out.notes.push(`${incumbent.name} is removed (−loyalty, −affinity; the ${COURT_FACTIONS[f]?.name || "court"} faction is displeased)`);
    if (courtLoyalty(c, incumbent) >= 70) { out.mandate -= 3; out.notes.push("casting off a loyal servant costs mandate"); }
  }
  if (!person) {
    out.notes.push(`the seat of ${COURT_OFFICES[office]} stands vacant (−stability each year it stays empty)`);
    if (office === "heir") { out.stability -= 6; out.mandate -= 5; out.notes.push("leaving the succession open unsettles the realm"); }
    return out;
  }
  if (office === "heir") {
    const natural = imperialHeirCandidates(c, getSittingSovereign(c)?.person, { natural: true })[0]?.person;
    if (natural && natural !== person && !(natural !== c && person !== c && sameNpc(natural, person))) {
      out.stability -= 6; out.mandate -= 5;
      out.personNotes.push(`passing over ${natural === c ? "you" : natural.name}, first in the line of succession, angers the Imperial Kin`);
    }
  } else {
    const comp = officeCompetence(c, office, person);
    if (comp < 35) { out.stability -= 3; out.personNotes.push("an unqualified appointment draws murmurs at court"); }
    const holds = courtHolderOffice(c, empire, person);
    if (holds && holds !== office) out.personNotes.push(`${person.name} leaves the post of ${COURT_OFFICES[holds]}`);
  }
  out.personNotes.push(`${person === c ? "you" : person.name} gains loyalty; the ${COURT_FACTIONS[courtFaction(c, person)]?.name || "court"} faction is pleased`);
  out.notes.push(...out.personNotes);
  return out;
}
function applyCourtChange(c, empire, office, person, actor) {
  const cons = appointmentConsequences(c, office, person);
  if (cons.incumbent) {
    bruise(c, cons.incumbent, -30, -15);
    shiftFaction(empire, courtFaction(c, cons.incumbent), -10);
  }
  if (office === "heir" && person && cons.stability < -(cons.incumbent ? 2 : 0)) {
    const natural = imperialHeirCandidates(c, getSittingSovereign(c)?.person, { natural: true })[0]?.person;
    if (natural && natural !== person) bruise(c, natural, -25, -20);
    shiftFaction(empire, "kin", -10);
  }
  if (person) {
    bruise(c, person, 15, 8);
    shiftFaction(empire, courtFaction(c, person), 5);
  }
  empire.stability = clamp((empire.stability ?? 70) + cons.stability, 0, 100);
  sovereignMandate(c, actor, cons.mandate);
  return cons;
}
// Name someone to an office. The reigning player acts by default; an NPC Sovereign
// passes itself as opts.actor and follows the same eligibility rules.
export function appointCourtOffice(c, office, target, opts = {}) {
  return withNameGuard(c, () => appointCourtOfficeUnguarded(c, office, target, opts));
}
function appointCourtOfficeUnguarded(c, office, target, opts) {
  if (!Object.hasOwn(COURT_OFFICES, office) || office === "sovereign") return celestialResult(false, "That seat is not filled by appointment.");
  const actor = opts.actor || c;
  if (actor === c) {
    if (!c.alive || ensureNobility(c).rank !== 7) return celestialResult(false, "Only the sitting Sovereign may appoint the officers of state.");
    if ((c.age || 0) < D.COURT_MIN_AGE) return celestialResult(false, `Your regents govern appointments until you are ${D.COURT_MIN_AGE}.`);
  }
  const empire = ensureEmpire(c);
  if (!empire) return celestialResult(false, "There is no Imperial Court here.");
  empire.lastAppointment ||= {};
  if (actor === c && empire.lastAppointment[office] === c.age) return celestialResult(false, `You have already reshaped the office of ${COURT_OFFICES[office]} this year.`);
  const row = courtOfficeCandidates(c, office, { all: true })
    .find(x => x.person === target || (target && x.person !== c && target !== c && sameNpc(x.person, target)));
  if (!row) return celestialResult(false, office === "heir"
    ? `${target?.name || "They"} cannot be named Heir: only members of the reigning house are in the line of succession.`
    : `${target?.name || "They"} cannot serve as ${COURT_OFFICES[office]}.`);
  if (!row.eligible) return celestialResult(false, `${row.name} cannot serve as ${COURT_OFFICES[office]}: ${row.reason}.`);
  if (row.current || keyIs(c, empire.offices[office], row.person)) return celestialResult(false, `${row.name} already holds that office.`);
  const person = row.person;
  if (imperialKey(c, person) == null) linkWorldNpc(c, person);
  const cons = applyCourtChange(c, empire, office, person, actor);
  const vacated = courtHolderOffice(c, empire, person);
  if (vacated && vacated !== office) empire.offices[vacated] = null;
  empire.offices[office] = imperialKey(c, person);
  if (office === "heir") empire.heirDesignation = empire.offices.heir;
  if (actor === c) empire.lastAppointment[office] = c.age;
  ensureEmpire(c);
  const text = `${actor === c ? "By your seal" : `By ${actor.name}'s seal`}, ${row.name} is named ${COURT_OFFICES[office]} (${COURT_OFFICE_INFO[office].cn}).`;
  if (c.world) appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  const tail = [cons.stability ? `${cons.stability > 0 ? "+" : ""}${cons.stability} stability` : "", cons.mandate ? `${cons.mandate} mandate` : ""].filter(Boolean).join(", ");
  return celestialResult(true, `${text}${tail ? ` (${tail})` : ""}`, { office, stability: cons.stability, mandate: cons.mandate, notes: cons.notes });
}
export function dismissCourtOffice(c, office, opts = {}) {
  if (!Object.hasOwn(COURT_OFFICES, office) || office === "sovereign") return celestialResult(false, "That seat cannot be vacated by decree.");
  const actor = opts.actor || c;
  if (actor === c && (!c.alive || ensureNobility(c).rank !== 7)) return celestialResult(false, "Only the sitting Sovereign may dismiss the officers of state.");
  const empire = ensureEmpire(c);
  if (!empire) return celestialResult(false, "There is no Imperial Court here.");
  empire.lastAppointment ||= {};
  if (actor === c && empire.lastAppointment[office] === c.age) return celestialResult(false, `You have already reshaped the office of ${COURT_OFFICES[office]} this year.`);
  const holder = imperialPersonByKey(c, empire.offices[office]);
  if (!holder) return celestialResult(false, `The office of ${COURT_OFFICES[office]} is already vacant.`);
  const cons = applyCourtChange(c, empire, office, null, actor);
  empire.offices[office] = null;
  if (office === "heir") empire.heirDesignation = "vacant";
  if (actor === c) empire.lastAppointment[office] = c.age;
  ensureEmpire(c);
  const text = `${holder.name} is dismissed as ${COURT_OFFICES[office]}; the seat stands vacant.`;
  if (c.world) appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  return celestialResult(true, `${text} (${cons.stability} stability${cons.mandate ? `, ${cons.mandate} mandate` : ""})`, { office, stability: cons.stability, mandate: cons.mandate });
}
// Restore the customary line of succession after a designation or a vacancy.
export function restoreNaturalSuccession(c) {
  if (!c.alive || ensureNobility(c).rank !== 7) return celestialResult(false, "Only the sitting Sovereign may settle the succession.");
  const empire = ensureEmpire(c);
  delete empire.heirDesignation;
  ensureEmpire(c);
  const heir = imperialPersonByKey(c, empire.offices.heir);
  return celestialResult(true, heir ? `The succession returns to custom: ${heir.name} is Imperial Heir.` : "No member of the house stands in the line of succession.");
}

// Place a successor on the throne (the departed's reign must already be closed).
function crownSuccessor(c, person, capital) {
  if (person === c) return;
  if (person.nid == null) linkWorldNpc(c, person);
  Object.assign(person, { nobilityRank: 7, imperialBlood: true, home: capital?.id ?? person.home, mandate: Math.max(person.mandate || 0, 70) });
  if (person.geno) person.geno.imperialBlood = true;
  if (c.world.imperialSurname && surnameOf(person) !== c.world.imperialSurname) setNpcSurname(person, c.world.imperialSurname);
  c.world.throneVacant = false;
}
// The player hands the throne to the designated Heir and retires.
export function abdicateThrone(c) {
  return withNameGuard(c, () => {
    if (!c.alive || ensureNobility(c).rank !== 7) return celestialResult(false, "Only the sitting Sovereign may abdicate.");
    const empire = ensureEmpire(c);
    const heir = imperialPersonByKey(c, empire?.offices.heir);
    if (!heir || heir === c || !livingPerson(c, heir)) return celestialResult(false, "There is no Imperial Heir to receive the throne. Designate one first.");
    endImperialReign(c, empire, "abdication");
    c.nobility.rank = 6;
    crownSuccessor(c, heir, getImperialCapital(c));
    syncFamilyTree(c);
    ensureEmpire(c);
    const text = `${c.name} abdicates the Dragon Throne in favour of ${heir.name} and retires as ${RETIRED_SOVEREIGN_TITLE}.`;
    appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
    return celestialResult(true, `✦ ${text}`);
  });
}
// An aged NPC Sovereign may yield the throne to an NPC Heir and retire.
export function npcSovereignAbdicates(c) {
  return withNameGuard(c, () => {
    const sovereign = getSittingSovereign(c);
    if (!sovereign || sovereign.isPlayer) return null;
    const empire = ensureEmpire(c);
    const heir = imperialPersonByKey(c, empire.offices.heir);
    if (!heir || heir === c || !livingPerson(c, heir)) return null;
    const former = sovereign.person;
    endImperialReign(c, empire, "abdication");
    former.nobilityRank = 6;
    former.mandate = 0;
    crownSuccessor(c, heir, getImperialCapital(c));
    syncFamilyTree(c);
    ensureEmpire(c);
    const text = `${former.name} abdicates the Dragon Throne; ${heir.name} ascends and ${former.name} retires as ${RETIRED_SOVEREIGN_TITLE}.`;
    appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
    return text;
  });
}
// An NPC Sovereign governs by the same rules: disloyal ministers are replaced.
function tickNpcCourtAdministration(c, empire, rng) {
  const ruler = getSittingSovereign(c)?.person;
  if (!ruler) return;
  for (const office of MINISTRY_OFFICES) {
    const holder = imperialPersonByKey(c, empire.offices[office]);
    if (!holder || holder === c || courtLoyalty(c, holder) >= 20 || rng.random() >= 0.3) continue;
    const best = courtOfficeCandidates(c, office).find(x => x.eligible && !x.holds && x.person !== c);
    if (best) appointCourtOffice(c, office, best.person, { actor: ruler });
  }
  npcImperialSuppression(c, empire, rng);
  const heir = imperialPersonByKey(c, empire.offices.heir);
  if (heir && heir !== c && (heir.age || 0) >= 20 && ruler.maxAge && ruler.age >= ruler.maxAge * 0.85 && rng.random() < 0.12)
    npcSovereignAbdicates(c);
}

// Income from inhabited territory pays for the court, garrisons and relief.
export function imperialReserveTarget(c, stability = c.world?.empire?.stability ?? 70) {
  const towns = (c.world?.locations || []).filter(l => !l.independent && World.LOC_TYPES[l.type]?.settle);
  const output = towns.reduce((sum, l) => sum + (l.prosperity ?? 50) * (1 - (l.unrest || 0) / 100), 0);
  const prosperity = towns.length ? output / towns.length : 50;
  return Math.round(100000 + 6500 * prosperity + 2500 * stability);
}
export const RELIEF_COST = 12000;
export function tickEmpire(c, rng) {
  const empire = ensureEmpire(c, rng);
  const capital = getImperialCapital(c);
  if (!empire || !capital) return;
  if (empire.sitting) empire.reignYears++;
  const playerReigns = c.nobility?.rank === 7;
  // Empty seats and angry factions weigh on the realm.
  const vacancies = playerReigns ? MINISTRY_OFFICES.filter(o => empire.offices[o] == null).length + (empire.offices.heir == null ? 1 : 0) : 0;
  const angry = Object.values(empire.factions || {}).filter(v => v < 25).length;
  for (const key of Object.keys(empire.factions || {})) empire.factions[key] += Math.sign(50 - empire.factions[key]) * Math.min(2, Math.abs(50 - empire.factions[key]));
  for (const office of MINISTRY_OFFICES) {
    const holder = imperialPersonByKey(c, empire.offices[office]);
    if (holder && holder !== c && holder.courtLoyalty != null) holder.courtLoyalty += Math.sign(50 - holder.courtLoyalty);
  }
  const pressure = Math.floor((capital.unrest || 0) / 20)
    + sectWarsActive(c).length + activeCalamities(c).length + vacancies + angry;
  empire.stability = clamp(empire.stability + 2 - pressure, 0, 100);
  empire.lastBalance = Math.round((imperialReserveTarget(c, empire.stability) - empire.treasury) / 10);
  empire.treasury += empire.lastBalance;
  if (!playerReigns && empire.sitting) tickNpcCourtAdministration(c, empire, rng || new RNG(hashStr(`court-year|${c.name}|${c.age}`)));
}

export function imperialTreasuryAction(c, mode) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  if (!c.alive || ensureNobility(c).rank !== 7) return celestialResult(false, "Only the sitting Sovereign may draw on the Imperial Treasury.");
  const empire = ensureEmpire(c);
  const capital = getImperialCapital(c);
  if (!empire || !capital) return celestialResult(false, "There is no Imperial Treasury here.");
  if (mode === "stipend") {
    if (c.nobility.lastImperialStipendAge === c.age) return celestialResult(false, "You have already drawn your imperial stipend this year.");
    if (empire.treasury < 120) return celestialResult(false, "The Imperial Treasury needs 120 spirit stones.");
    empire.treasury -= 120;
    c.nobility.lastImperialStipendAge = c.age;
    c.spiritStones += 120;
    return celestialResult(true, "You draw your annual stipend of 120 spirit stones.");
  }
  if (mode !== "stabilize") return celestialResult(false, "Unknown treasury action.");
  if (empire.treasury < RELIEF_COST) return celestialResult(false, "The Imperial Treasury needs " + RELIEF_COST + " spirit stones.");
  empire.treasury -= RELIEF_COST;
  empire.stability = clamp(empire.stability + 12, 0, 100);
  World.shiftUnrest(capital, -10);
  return celestialResult(true, "You release " + RELIEF_COST + " spirit stones to stabilize the realm and ease unrest at the Capital.");
}

export function applyImperialBirthKin(c, npc) {
  if (!["imperial_heir", "royal"].includes(c.backgroundKey) ||
      !["Father", "Mother", "Brother", "Sister"].includes(npc.kin)) return;
  const heir = c.backgroundKey === "imperial_heir";
  npc.imperialBlood = true;
  if (npc.geno) npc.geno.imperialBlood = true;
  setNpcSurname(npc, c.world.imperialSurname);
  if (heir) npc.home = getImperialCapital(c)?.id ?? npc.home;
  if (npc.kin === "Father" && heir) {
    Object.assign(npc, { title: "Imperial Sovereign", nobilityRank: 7, courtFavor: 110, mandate: 70 });
  } else {
    if (heir && npc.kin === "Mother") npc.maidenSurname ||= D.SURNAMES.find(name => name !== c.world.imperialSurname);
    if (npc.kin === "Mother") npc.marriedIn = true;     // a consort of the house, not of its blood line
    npc.nobilityRank = heir && npc.kin === "Mother" ? 6 : 5;
    npc.title = npc.kin === "Mother" ? (heir ? "Empress Consort" : "Imperial Consort") : "Imperial Duke";
  }
}

function migrateImperialBirth(c, legacy) {
  if (!legacy) return;
  const capital = getImperialCapital(c);
  const isBirthHouse = (c.generation || 1) === 1 && surnameOf(c) === c.world.imperialSurname;
  if (!isBirthHouse || !["imperial_heir", "royal"].includes(c.backgroundKey)) return;
  for (const npc of c.relationships || []) {
    if (npc.kin === "Father" && c.backgroundKey === "imperial_heir" &&
        (c.nobility?.rank === 7 || c.world.throneVacant || !npc.alive)) continue;
    const rank = npc.nobilityRank || 0;
    if (rank === 7) {
      npc.home = capital?.id ?? npc.home;
      continue;
    }
    if (rank > (npc.kin === "Mother" && c.backgroundKey === "imperial_heir" ? 6 : 5)) continue;
    applyImperialBirthKin(c, npc);
  }
  if (c.backgroundKey !== "imperial_heir" || !capital) return;
  const sovereign = getSittingSovereign(c);
  if (sovereign?.kin === "Father") linkWorldNpc(c, sovereign.person);
  if (c.age === 0) World.placeAtBirthplace(c);
  c.birthLocId = capital.id;
  c.birthplace = capital.name;
  const clan = ensureClan(c);
  clan.seatLoc = capital.id;
  clan.name = c.world.dynastyName;
  if (c.nobility && c.nobility.rank < 7) c.nobility.fiefLocId = capital.id;
}

function localFactionMember(rng, f, head) {
  const n = makeWorldNpc(rng, { home: f.seat, role: "world",
    title: Factions.isRetainerFaction(f) ? Factions.retainerTitle(f, head) : head ? "Head of " + f.name : f.name + " · Retainer",
    realm: head ? 4 + Math.floor(f.strength / 30) : rng.randint(1,3) });
  n.localFaction = f.key;
  return n;
}

function seedNpcHouses(pop, world, rng, c) {
  world.npcHousesSeeded = true;
  const locs = world.locations || [];
  ensureImperialDynasty(world, rng, c);
  const sovereign = c && normalizeSovereign(c, pop, world.throneVacant);
  const court = getImperialCapital(c || { world });
  const dynasty=world.atlas?.factions.throne;
  if (dynasty && !world.throneVacant && !sovereign && c?.nobility?.rank!==7)
    pop.push(...Lineage.npcHouse(world,dynasty));
  if (dynasty && c?.parentNids && c.clan?.houseKey==="throne") {
    for (const n of c.relationships.filter(n=>n.lineageKey==="throne" || n.parentNids)) {
      if (!pop.includes(n)) pop.push(n);
    }
  }
  for (const row of D.NOBILITY_RANKS.slice(1)) {
    if (dynasty && row.rank>=6) continue;
    const peer = makeWorldNpc(rng, { role: "court", realm: row.rank === 7 ? 9 : row.minRealm, home: court?.id, leader: row.rank === 7, age: row.rank === 7 ? rng.randint(260, 500) : 30 + row.rank * 8 });
    if (row.rank >= 6 && row.rank === c?.nobility?.rank) continue;
    if (row.rank === 7 && world.throneVacant) continue;
    if (row.rank === 7 && sovereign) {
      if (!pop.includes(sovereign)) pop.push(sovereign);
      continue;
    }
    peer.nobilityRank = row.rank;
    if (row.rank >= 6) peer.title = peerName(row.rank, peer);
    peer.imperialBlood = peer.geno.imperialBlood = row.rank >= 6;
    if (peer.imperialBlood) setNpcSurname(peer, world.imperialSurname);
    peer.courtFavor = row.favorCost;
    peer.mandate = row.rank * 10;
    pop.push(peer);
  }
  for (const house of D.RIVAL_CLANS) {
    if (world.atlas?.factions[house.key]) continue; // Generated houses are populated by descent below.
    const home = locs.find(l => l.biome === house.biome && World.LOC_TYPES[l.type]?.settle);
    const ranks = D.CLAN_RANKS.slice(0, 4);
    for (const row of ranks) {
      const senior = row.rank === 3;
      const kin = makeWorldNpc(rng, { role: "clan", leader: senior, realm: senior ? rng.randint(8, 9) : Math.max(1, row.minRealm + 1),
        home: home?.id, age: senior ? rng.randint(200, 450) : 18 + row.rank * 9 });
      setNpcSurname(kin, house.name.split(" ")[1]);
      kin.clanKey = house.key;
      kin.clanRank = row.rank;
      kin.clanContrib = row.minContrib;
      pop.push(kin);
    }
  }
  for (const f of Object.values(world.atlas?.factions || {})) {
    // Saves migrated before their houses were drawn may already hold these residents.
    if (f.kind === "Overseas realm" && world.overseasSeeded?.includes(f.key)) continue;
    if (world.factionsSeeded?.includes(f.key)) continue;
    if (f.surname || f.kind==="Independent" || f.kind==="Overseas realm") {
      const members = c?.clan?.houseKey === f.key
        ? c.relationships.filter(n=>n.clanKey === f.key || n.localFaction===f.key)
        : Lineage.npcHouse(world,f);
      if (f.kind === "Overseas realm") markOverseasHousehold(world, f, members);
      if (f.kind === Factions.DISPOSSESSED_KIND) markFactionSeeded(world, f);
      for (const n of members) if (!pop.includes(n)) pop.push(n);
      continue;
    }
    if (Factions.isRetainerFaction(f)) {
      // Phase 3 guilds and minor factions draw on their own stream, so the shared
      // population stream (and every resident seeded after them) is unchanged.
      for (const n of factionRetainers(world, f)) pop.push(n);
      markFactionSeeded(world, f);
      continue;
    }
    if (!f.patron) continue;
    for (let i = 0; i < 2 + Math.floor(f.strength / 30); i++) {
      pop.push(localFactionMember(rng, f, i === 0));
    }
  }
}
// Households drawn on load take IDs from world._nid; never reuse a resident's ID.
function reserveNids(world, npcs) {
  const next = npcs.reduce((m, n) => Math.max(m, (n?.nid ?? -1) + 1), 0);
  if (!(world._nid >= next)) world._nid = next;
}
// Retainers of a Phase 3 guild, order, cult, beast court, clan, rebel band or alliance.
function factionRetainers(world, f) {
  const a = world.atlas;
  const rng = new RNG(hashStr([a.seed, a.size, a.years, f.key, "retainers"].join("|")));
  return Array.from({ length: 2 + Math.floor(f.strength / 30) }, (_, i) => localFactionMember(rng, f, i === 0));
}
function markFactionSeeded(world, f) {
  if (!world.factionsSeeded?.includes(f.key)) world.factionsSeeded = [...(world.factionsSeeded || []), f.key];
}
// Saves whose society predates Phase 3 gain residents for each new faction exactly
// once, from the faction's own deterministic stream, leaving everyone else in place.
export function seedFactionResidents(c) {
  const world = c.world;
  const npcs = Object.getOwnPropertyDescriptor(world || {}, "npcs")?.value;
  // A populated array marks an initialized society even without npcHousesSeeded:
  // a lazy birth serialized directly carries its people but not that flag.
  if (!world || !Array.isArray(npcs) || !npcs.length) return 0;
  let added = 0;
  reserveNids(world, npcs);
  for (const f of Object.values(world.atlas?.factions || {})) {
    const retainers = Factions.isRetainerFaction(f), exiles = f.kind === Factions.DISPOSSESSED_KIND;
    if ((!retainers && !exiles) || world.factionsSeeded?.includes(f.key)) continue;
    const present = npcs.some(n => n?.alive && [n.localFaction, n.clanKey].includes(f.key));
    const members = present ? [] : retainers ? factionRetainers(world, f) : Lineage.npcHouse(world, f);
    markFactionSeeded(world, f);
    for (const n of members) { npcs.push(n); added++; }
  }
  if (added) ensureNids(world);
  return added;
}
// Overseas realms are island households outside the continental houses.
function markOverseasHousehold(world, f, members) {
  for (const [i, n] of members.entries()) {
    n.localFaction = f.key;
    n.title = i === 0 ? "Head of " + f.name : f.name + " · Kin";
  }
  world.overseasSeeded = [...new Set([...(world.overseasSeeded || []), f.key])];
}
// Saves whose society was seeded before Phase 2 gain island realms on load
// (World.ensureWorld). People each new realm exactly once, from the realm's own
// deterministic household stream, without touching the residents already there.
export function seedOverseasHouseholds(c) {
  const world = c.world;
  const npcs = Object.getOwnPropertyDescriptor(world || {}, "npcs")?.value;
  // A populated array marks an initialized society even without npcHousesSeeded:
  // a lazy birth serialized directly carries its people but not that flag.
  if (!world || !Array.isArray(npcs) || !npcs.length) return 0;
  let added = 0;
  reserveNids(world, npcs);
  for (const f of Object.values(world.atlas?.factions || {})) {
    if (f.kind !== "Overseas realm" || world.overseasSeeded?.includes(f.key)) continue;
    const present = npcs.filter(n => n?.localFaction === f.key);
    const members = present.length ? [] : Lineage.npcHouse(world, f);
    markOverseasHousehold(world, f, members);
    for (const n of members) { npcs.push(n); added++; }
  }
  if (added) ensureNids(world);
  return added;
}
// Seed the population at birth, then materialize it when the world is first
// read or serialized. Births that never enter play avoid allocating a full realm.
export function ensurePopulation(c, rng) {
  const world = c.world;
  if (!world) return;
  const legacyDynasty = !world.imperialSurname;
  getImperialCapital(c);
  ensureImperialDynasty(world, new RNG(hashStr(`imperial-dynasty|${rng.s}`)), c);
  const population = Object.getOwnPropertyDescriptor(world, "npcs");
  if (population?.get) return;
  if (!Array.isArray(world.npcs) || !world.npcs.length) {
    const seed = rng.randint(0, 0xffffffff);
    const setPopulation = npcs => {
      Object.defineProperty(world, "npcs", { value: npcs, configurable: true, enumerable: true, writable: true });
    };
    Object.defineProperty(world, "npcs", {
      configurable: true, enumerable: true,
      get() {
        const npcs = generatePopulation(new RNG(seed), world, c);
        for (const k of c.clan?.kinsmen || []) if (k.alive && !npcs.includes(k)) npcs.push(k);
        setPopulation(npcs);
        ensureNids(world);
        normalizeSovereign(c, npcs, world.throneVacant);
        return npcs;
      },
      set: setPopulation,
    });
    delete c.rankboard; // Legacy field, now subsumed.
  } else {
    ensureNids(world); // Backfill stable IDs when loading a legacy population.
    if (legacyDynasty) {
      for (const npc of world.npcs) {
        if (npc.imperialBlood || npc.geno?.imperialBlood) setNpcSurname(npc, world.imperialSurname);
        else if (D.RIVAL_CLAN_BY_KEY[npc.clanKey]) setNpcSurname(npc, D.RIVAL_CLAN_BY_KEY[npc.clanKey].name.split(" ")[1]);
      }
    }
    const sovereign = normalizeSovereign(c, world.npcs, world.throneVacant);
    if (sovereign && !world.npcs.includes(sovereign)) linkWorldNpc(c, sovereign);
  }
}
// Succeed a fallen denizen: a sect figure is replaced within their own ranks; a
// free cultivator gives way to a rising young star.
function makeReplacement(rng, dead, c = null) {
  if (isMortalNpc(dead) || (dead.role === "heir" && dead.geno?.rootKey === "none")) return makeMortalNpc(rng, dead.home);
  // Keep local offices and cadet families at their seats. A small house
  // does not inherit the strength of a great house on the death of its head.
  const local = c?.world?.atlas?.factions[dead.clanKey || dead.localFaction];
  if (local?.surname) {
    if (dead.clanRank === 4) {
      const successor = c.world.npcs.filter(n=>n!==dead && n.alive && n.clanKey===dead.clanKey && n.age>=18)
        .sort((a,b)=>Number(!!b.parentNids?.includes(dead.nid))-Number(!!a.parentNids?.includes(dead.nid)) ||
          b.clanRank-a.clanRank || b.realm-a.realm)[0];
      if (successor) {
        successor.clanRank=4;
        recordHistory(c,local.key,local.seat,successor.name+" succeeded "+dead.name+" as head of "+local.name+".");
      }
    }
    // The vacant population slot may attract an outsider. A place in the
    // bloodline itself is only created by birth.
    return makeWorldNpc(rng,{role:"rogue",home:dead.home,realm:1});
  }
  if (local && (local.patron || local.kind === "Independent" || Factions.isRetainerFaction(local))) {
    const head = dead.clanRank === 4 || dead.title === "Head of " + local.name ||
      (Factions.isRetainerFaction(local) && dead.title === Factions.retainerTitle(local, true));
    return localFactionMember(rng, local, head);
  }
  if (dead.clanKey) {
    const senior = dead.clanRank >= 3;
    const successor = makeWorldNpc(rng, { role: "clan", home: dead.home, leader: senior,
      realm: senior ? rng.randint(8, 9) : Math.max(1, dead.realm - 1),
      age: senior ? rng.randint(200, 450) : undefined });
    setNpcSurname(successor, surnameOf(dead));
    successor.clanKey = dead.clanKey;
    successor.clanRank = senior ? 3 : 0;
    successor.clanContrib = D.CLAN_RANKS[successor.clanRank].minContrib;
    return successor;
  }
  // A sect that has been eradicated takes in no successors: the slot passes to a free cultivator.
  if (dead.sectKey && c && sectDestroyed(c, dead.sectKey))
    return makeWorldNpc(rng, { home: dead.home, role: "rogue", realm: Math.max(1, (dead.realm || 2) - 2) });
  if (dead.sectKey) {
    const tier = (D.SECT_BY_KEY[dead.sectKey] || [])[4] || 1;
    const realm = dead.sectRank >= 5 ? Math.min(D.REALMS.length - 1, 6 + tier)
      : Math.max(1, (dead.realm || 4) - rng.randint(0, 2));
    return makeWorldNpc(rng, { home: dead.home, sectKey: dead.sectKey, sectRank: dead.sectRank,
      role: dead.role, title: dead.sectRank >= 3 ? dead.title : null, realm,
      age: dead.sectRank === 5 ? rng.randint(260, 520) : dead.sectRank >= 4 ? rng.randint(110, 240) : rng.randint(16, 60) });
  }
  if (dead.role === "genius" || dead.home == null) return makeGenius(rng, rng.randint(2, 3), dead.home);
  return makeWorldNpc(rng, { home: dead.home, role: dead.role, realm: Math.max(1, (dead.realm || 1) - 2) });
}
// Advance the whole population a year: each cultivator climbs their own road, and
// any who die of old age are succeeded by a newcomer in their place. Returns a few
// notable "tidings" (a great breakthrough, the passing of a famed name) so the
// caller can let word of the wider realm reach the player.
const sectShort = key => key && D.SECT_BY_KEY[key] ? D.SECT_BY_KEY[key][1].split(" (")[0] : null;
export function agePopulation(c, rng) {
  return withNameGuard(c, () => agePopulationUnguarded(c, rng));
}
function agePopulationUnguarded(c, rng) {
  const pop = c.world && c.world.npcs;
  if (!Array.isArray(pop)) return [];
  ensureNids(c.world);
  const tidings = [];
  let departedSovereign;
  const linked = new Set((c.relationships || []).map(n => n.nid).filter(nid => nid != null));
  for (let i = 0; i < pop.length; i++) {
    const n = pop[i];
    if (!n || !n.alive || linked.has(n.nid)) continue;
    ensureNpcProfile(n, rng);
    const step = advanceNpc(n, rng, c.world);
    if (step === "realm" && n.realm >= 7 && tidings.length < 4) {
      const where = sectShort(n.sectKey);
      tidings.push(`${n.name}${where ? ` of the ${where}` : ""} has broken through to ${D.REALMS[n.realm][0]} (${D.REALMS[n.realm][1]}).`);
    }
    if (n.age != null) {
      n.age += 1;
      if (n._awakened === false && n.age >= D.AWAKENING_AGE) awakenWorldNpc(c, n, rng);
      if (n.age > n.maxAge) {
        if ((n.title || (n.realm || 0) >= 7) && tidings.length < 4)
          tidings.push(`${n.title ? `${n.name}, ${n.title},` : n.name} has passed from the world, a lifespan spent at ${D.REALMS[n.realm][0]}.`);
        n.alive = false;
        if (n.demonic) liftDemonUnrest(c.world.locations?.[n.home]);
        pop[i] = makeReplacement(rng, n, c);
        pop[i].nid = c.world._nid++;
        pop[i].favor = 0;
        if (n.nobilityRank === 7) departedSovereign = n;
      }
    }
  }
  const succession = resolveImperialSuccession(c, departedSovereign, rng);
  if (succession) tidings.push(succession);
  crownGeniuses(pop);
  return tidings;
}

/* ===================== the living society (风云录) ======================= *
 * Beyond merely climbing and dying, the realm's cultivators live AMONG one
 * another: they kindle rivalries, swear brotherhood, take lovers and disciples,
 * duel — sometimes to the death — betray, avenge, stumble onto fortunes, and
 * fall to the demon path. simulateSociety advances this web one year, recording
 * the notable turns into the world Chronicle (风云录) and returning fresh
 * entries so the caller can let word reach the player. It is deliberately kept
 * out of the lighter agePopulation tick so the population's structural tests
 * stay deterministic; the year-tick (life.ageUp) drives it during play.        */

// A stable per-NPC id, so bonds survive the array churn of death & succession.
function ensureNids(world) {
  if (!world || !Array.isArray(world.npcs)) return;
  if (world._nid == null) world._nid = world.npcs.reduce((next, n) => Math.max(next, (n?.nid ?? -1) + 1), 0);
  for (const n of world.npcs) {
    if (!n) continue;
    n.nid ??= world._nid++;
    n.favor ??= 0;
  }
}
export const npcByNid = (c, nid) => ((c.world && c.world.npcs) || []).find(n => n && n.alive && n.nid === nid) || null;
// Temperament is derived from a stable string hash (see hashStr below), so
// peopling the realm never touches the shared RNG stream — seed-for-seed.
export function npcTemperament(npc) {
  if (!npc) return "reclusive";
  if (!npc.tmpr) {
    const seed = (npc.name || "?") + "|" + ((npc.geno && npc.geno.rootKey) || "") + "|" + (npc.sex || "");
    npc.tmpr = D.TEMPERAMENT_KEYS[hashStr(seed) % D.TEMPERAMENT_KEYS.length];
  }
  return npc.tmpr;
}
const tmpr = npc => D.temperamentOf(npcTemperament(npc));
export const npcRenown = npc => Math.round((npc && npc.renown) || 0);
export const npcDeeds = npc => Object.assign({ kills: 0, wins: 0, losses: 0 }, (npc && npc.deeds) || {});
const bumpDeed = (npc, key, by = 1) => { npc.deeds = npc.deeds || {}; npc.deeds[key] = (npc.deeds[key] || 0) + by; };
const gainRenown = (npc, by) => { npc.renown = ((npc.renown) || 0) + by; };
// Bonds between NPCs: { nid, kind, since }. kind ∈ rival|sworn|lover|spouse|
// master|disciple|nemesis. Stored on each end as appropriate.
function addBond(a, b, kind, year) {
  if (!a || !b || a === b) return;
  a.bonds = a.bonds || [];
  if (!a.bonds.some(x => x.nid === b.nid && x.kind === kind)) a.bonds.push({ nid: b.nid, kind, since: year });
}
const hasBond = (a, b, kind) => !!(a.bonds && a.bonds.some(x => x.nid === b.nid && (!kind || x.kind === kind)));
const anyBondKind = (a, kind) => (a && a.bonds || []).filter(x => x.kind === kind);
function dropBond(a, b, kind) { if (a && a.bonds) a.bonds = a.bonds.filter(x => !(x.nid === b.nid && (!kind || x.kind === kind))); }
// Resolve an NPC's bonds to live partners for display: [{npc, kind, since}].
export function npcBonds(c, npc) {
  if (!npc || !npc.bonds) return [];
  const out = [];
  for (const x of npc.bonds) { const o = npcByNid(c, x.nid); if (o) out.push({ npc: o, kind: x.kind, since: x.since }); }
  return out;
}
// Word-of-the-realm reasons, for colour on rivalries and feuds.
const FEUD_REASONS = ["a contested fortune", "a slight at a grand banquet", "a stolen manual", "a disputed Dao", "an old debt of blood", "a humiliation before their peers", "the favour of a master", "a claim to the same throne"];
const DEMON_PREFIX = ["the Blood", "the Fallen", "the Devil", "the Shattered", "the Abyssal", "the Crimson"];
const DEMON_SUFFIX = ["Sovereign", "Fiend", "Heretic", "Reaver", "Ghost", "Tyrant"];

export function appendAnnal(c, entry) {
  const chronicle = c.world.chronicle ||= [];
  chronicle.push(entry);
  // The mortal chronicle keeps its original depth until the player awakens.
  const limit = c.awakened === false ? 80 : 120;
  if (chronicle.length > limit) chronicle.splice(0, chronicle.length - limit);
}

function liftDemonUnrest(loc) {
  if (loc) loc.unrest = Math.max(0, (loc.unrest || 0) - 2);
}

export function rollNpcBirthTraits(npc, rng) {
  npc.geno.destinyKey ||= rng.choices(D.BIRTH_DESTINIES, NPC_DESTINY_WEIGHTS).key;
  npc.natalConstellation ||= rng.choice(D.CONSTELLATIONS).key;
}
const NPC_DESTINY_WEIGHTS = D.BIRTH_DESTINIES.map(d => d.weight);

export function awakenWorldNpc(c, child, rng) {
  child._awakened = true;
  ensureNpcProfile(child, rng);
  const parents = (child.parentNids || []).map(id => npcByNid(c, id)).filter(Boolean);
  child.methodKey = selectNpcMethod(child, [...(child.inheritedMethods || []), ...parents.map(n => n.methodKey)], parents);
  if (child.geno.rootKey === "none") {
    child.isMortal = !D.BODY_PHYSIQUES.includes(child.physiqueKey);
    return;
  }
  child.techniques = ["basic_breathing"];
}

function tickNpcClanRank(npc, hasHead) {
  npc.clanRank ??= 0;
  npc.clanContrib ??= 0;
  if (npc.age < D.AWAKENING_AGE) return false;
  npc.clanContrib += 4 + npc.realm * 3;
  const next = D.CLAN_RANKS[npc.clanRank + 1];
  if (!next || (next.rank === 4 && hasHead) || npc.age < next.minAge ||
      npc.realm < next.minRealm || npc.clanContrib < next.minContrib) return false;
  npc.clanRank = next.rank;
  return true;
}

function tickNpcMethods(c, npc, byNid, rng) {
  if (npc._awakened === false || npc.age < D.AWAKENING_AGE) return;
  if (isMortalNpc(npc)) {
    if (!npc.geno?.rootKey || npc.geno.rootKey === "none" || rng.random() >= 0.003) return;
    npc.isMortal = false;
    npc.role = "rogue";
    npc.methodKey = null;
    npc.techniques = ["basic_breathing"];
  }
  if (npc.geno?.rootKey === "none") return;
  const current = methodOf(npc.methodKey);
  const known = current && npcMethodCompatibility(npc, current.key).usable;
  if (rng.random() >= (known ? 0.022 : 0.24)) return;
  const loc = c.world.locations?.[npc.home];
  const seatKey = loc?.sectKey || loc?.controlSect;
  const seat = sectActive(c, seatKey) ? seatKey : null;   // an eradicated sect recruits no one
  const roll = rng.random();
  let keys, teachers = [];
  // An honourable cultivator will not enlist with a devil-path cult just because it holds the town.
  if (!known && !npc.sectKey && D.SECT_METHODS[seat] && roll < 0.28 && !(D.SECT_BY_KEY[seat]?.[2] === "demonic" && !isDevilAligned(npc) && tmpr(npc).honor >= 0.6)) {
    npc.sectKey = seat;
    npc.sectRank = 0;
    keys = npcSectMethods(npc);
  } else if (npc.sectKey && roll < 0.5) {
    const rank = npc.sectRank || 0;
    const next = D.SECT_RANKS[rank + 1];
    if (npc.age >= 16 && next && rank < 4 && npc.realm >= next[1]) npc.sectRank = rank + 1;
    keys = npcSectMethods(npc);
  } else {
    const mentors = [...(npc.parentNids || []), ...anyBondKind(npc, "master").map(b => b.nid)];
    teachers = mentors.map(id => byNid.get(id)).filter(Boolean);
    const inherited = [...(npc.inheritedMethods || []), ...teachers.map(t => t.methodKey)];
    const market = World.LOC_TYPES[loc?.type]?.market;
    // Markets sell primers and auction higher canons. Elsewhere, cultivators uncover ruin slips.
    const tier = market && !known && roll < 0.55 ? 1 : Math.min(4, 2 + Math.floor(npc.realm / 3));
    keys = [...inherited, ...npcPublicMethods(npc, tier)];
  }
  const picked = selectNpcMethod(npc, known ? keys.filter(k => methodOf(k)?.tier > current.tier) : keys, teachers);
  if (picked) npc.methodKey = picked;
}

function tickNpcCourt(c, npc, throneOccupied, record) {
  const rank = npc.nobilityRank || 0;
  if (npc.age < D.COURT_MIN_AGE || (!rank && !npc.peerageClaim && !npc.imperialBlood && !npc.geno?.imperialBlood)) return false;
  npc.courtFavor = clamp((npc.courtFavor || 0) + 6 + rank, 0, 200);
  npc.mandate = clamp((npc.mandate || 0) + 3, 0, 100);
  const next = D.NOBILITY_RANKS[rank + 1];
  if (!next || npc.age < next.minAge || npc.realm < next.minRealm) return false;
  const inherited = next.rank <= (npc.peerageClaim || 0);
  if (!inherited && npc.courtFavor < next.favorCost) return false;
  if (next.rank === 7 && (throneOccupied || !isDynast(c, npc) || npc.courtFavor < 80 || npc.mandate < 70)) return false;
  npc.nobilityRank = next.rank;
  if (!inherited) npc.courtFavor -= next.rank === 7 ? 60 : next.favorCost;
  if (next.rank >= 6) {
    npc.title = peerName(next.rank, npc);
    // A Grand Duke's title confers no blood: only the throne itself (or birth)
    // joins someone to the reigning house and its line of succession.
    if (next.rank === 7) {
      npc.imperialBlood = true;
      if (npc.geno) npc.geno.imperialBlood = true;
      setNpcSurname(npc, c.world.imperialSurname);
    }
  }
  if (next.rank >= 5) record("court", `${npc.name} ascended to ${peerName(next.rank, npc)} (${next.rank === 7 ? "皇帝" : next.cn}).`, "nobility");
  return true;
}

// A surname on its own does not establish kinship. Founding houses have
// incomplete pedigrees, so use their recorded house as an extended line.
function sharedHouse(a, b) {
  if (hasDragonConcord(a) && hasDragonConcord(b) && surnameOf(a) === surnameOf(b)) return "imperial";
  if (a.clanKey && a.clanKey === b.clanKey) return "noble";
  return null;
}
export function npcKinDegree(a, b, byNid) {
  const parents = p => p?.parentNids || [];
  if (parents(a).includes(b.nid) || parents(b).includes(a.nid) ||
      parents(a).some(id => parents(b).includes(id))) return "close";
  const ancestors = p => {
    const ids = new Set([p.nid]);
    for (const id of ids) for (const next of parents(byNid.get(id))) ids.add(next);
    return ids;
  };
  if (sharedHouse(a, b)) return "extended";
  if (parents(a).length || parents(b).length) {
    const line = ancestors(a);
    for (const id of ancestors(b)) if (line.has(id)) return "extended";
  }
  return null;
}
const availableForMatch = n => n?.alive && n.age >= D.PARENTHOOD_AGE && !isCompanion(n) &&
  !anyBondKind(n, "spouse").length && !anyBondKind(n, "lover").length;

export function preferredHousePair(pool, rng) {
  const roll = rng.random();
  const kind = roll < D.HOUSE_MATCH_CHANCE.imperial ? "imperial"
    : roll < D.HOUSE_MATCH_CHANCE.imperial + D.HOUSE_MATCH_CHANCE.noble ? "noble" : null;
  if (!kind) return null;
  const members = pool.filter(n => (kind === "imperial" ? hasDragonConcord(n) : n.clanKey) && availableForMatch(n));
  if (members.length < 2) return null;
  // Draw uniformly in roster order without allocating every possible couple.
  // Count later partners by house, then skip pairs with an existing bond.
  const index = new Map(members.map((n, i) => [n.nid, i]));
  const counts = [], sizes = new Map(), blocked = new Map();
  const countLater = key => {
    const size = sizes.get(key) || 0;
    sizes.set(key, size + 1);
    return size;
  };
  for (let i = members.length - 1; i >= 0; i--) {
    const a = members[i];
    counts[i] = countLater(kind === "imperial" ? surnameOf(a) : a.clanKey);
    // Two dynasts with the same surname belong in the imperial draw only.
    if (kind === "noble" && hasDragonConcord(a)) counts[i] -= countLater(a.clanKey + ":" + surnameOf(a));
    for (const bond of a.bonds || []) {
      const j = index.get(bond.nid);
      if (j == null || j === i || sharedHouse(a, members[j]) !== kind) continue;
      const first = Math.min(i, j);
      if (!blocked.has(first)) blocked.set(first, new Set());
      blocked.get(first).add(Math.max(i, j));
    }
  }
  for (const [i, set] of blocked) counts[i] -= set.size;
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) return null;
  let pick = Math.floor(rng.random() * total);
  for (let i = 0; i < members.length; i++) {
    if (pick >= counts[i]) { pick -= counts[i]; continue; }
    for (let j = i + 1; j < members.length; j++) {
      if (blocked.get(i)?.has(j) || sharedHouse(members[i], members[j]) !== kind) continue;
      if (pick-- === 0) return [members[i], members[j]];
    }
  }
  return null;
}

// Count descendants by birth records, even if they later change roles.
// A house head cannot be their own successor.
export const isHouseHeir = n => !!(n.alive && n.clanKey && n.clanRank !== 4 && n.parentNids?.length);

function successionNeeds(living) {
  const housesWithHeirs = new Set();
  const parents = new Set();
  function register(child) {
    if (isHouseHeir(child)) housesWithHeirs.add(child.clanKey);
    for (const id of child.parentNids || []) parents.add(id);
  }
  living.forEach(register);
  function needsHeir(n) {
    if (n.clanKey) return !housesWithHeirs.has(n.clanKey);
    // Unaffiliated peers pass on a personal claim. The throne has its own line.
    return n.nobilityRank > 0 && n.nobilityRank < 7 && !hasDragonConcord(n) && !parents.has(n.nid);
  }
  return { needsHeir, register };
}

function tickWorldSociety(c, rng, record) {
  const world = c.world;
  if (!world.npcHousesSeeded && world.npcs.length >= 96) {
    if (!world.npcs.some(n => n?.role === "court" || n?.clanKey)) {
      seedNpcHouses(world.npcs, world, rng, c);
      ensureNids(world);
    }
    world.npcHousesSeeded = true;
  }
  const sovereign = normalizeSovereign(c, world.npcs, world.throneVacant);
  const living = world.npcs.filter(n => n?.alive);
  const byNid = new Map(living.map(n => [n.nid, n]));
  const heads = new Set(living.filter(n => n.clanKey && n.clanRank === 4).map(n => n.clanKey));
  let throneOccupied = !!world.throneVacant || !!sovereign || c.nobility?.rank === 7;
  ensureImperialDynasty(world, rng, c);
  for (const npc of living) {
    tickNpcMethods(c, npc, byNid, rng);
    if (npc.clanKey && tickNpcClanRank(npc, heads.has(npc.clanKey)) && npc.clanRank === 4) {
      heads.add(npc.clanKey);
      record("clan", `${npc.name} ascended as ${D.clanRankName(4, npc.sex)} of ${D.RIVAL_CLAN_BY_KEY[npc.clanKey]?.name || npc.clanName || "their clan"}.`, "clan");
    }
    if (tickNpcCourt(c, npc, throneOccupied, record)) {
      if (npc.nobilityRank === 7) {
        npc.home = getImperialCapital(c)?.id ?? npc.home;
        throneOccupied = true;
      }
    }
  }
  // Resolve promotions first so a newly seated head no longer counts as an heir.
  const birthAge = D.socialAgeMin("trychild");
  const succession = successionNeeds(living);
  for (const npc of living) {
    if (!(npc.age >= birthAge) || !npc.geno) continue;
    const spouse = anyBondKind(npc, "spouse").map(b => byNid.get(b.nid))
      .find(n => n?.geno && n.nid > npc.nid && n.age >= birthAge && hasBond(n, npc, "spouse"));
    if (!spouse || world.year - Math.max(npc.lastBirthYear ?? -99, spouse.lastBirthYear ?? -99) < D.NPC_FAMILY.birthInterval) continue;
    const seekingHouse = [npc, spouse].find(p => p.clanKey && succession.needsHeir(p));
    const seeking = seekingHouse || [npc, spouse].find(succession.needsHeir);
    if (rng.random() >= (seeking ? D.NPC_FAMILY.heirlessBirth : D.NPC_FAMILY.birth)) continue;
    // In a cross-house marriage the line without an heir gets first claim.
    const line = seekingHouse || (npc.clanKey ? npc : spouse.clanKey ? spouse : seeking || npc);
    const other = line === npc ? spouse : npc;
    const ga = { ...line.geno, imperialBlood: hasDragonConcord(line) };
    const gb = { ...other.geno, imperialBlood: hasDragonConcord(other) };
    const geno = inheritGenome(ga, gb, rng);
    const kin = npcKinDegree(npc, spouse, byNid);
    if (kin) applyKinInheritance(ga, gb, geno, kin === "close", rng);
    const child = {
      nid: world._nid++, name: npcName(rng), role: "heir", sex: rng.random() < 0.5 ? "female" : "male",
      alive: true, home: line.home, age: 0, realm: 0, stage: 0, geno, _awakened: false,
      methodKey: null, techniques: [], clanKey: line.clanKey, clanRank: 0, clanContrib: 0,
      nobilityRank: 0, imperialBlood: geno.imperialBlood,
      peerageClaim: Math.min(5, Math.max(npc.nobilityRank || 0, spouse.nobilityRank || 0)),
      courtFavor: Math.min(30, Math.max(npc.nobilityRank || 0, spouse.nobilityRank || 0) * 5),
      parentNids: [npc.nid, spouse.nid], inheritedMethods: [npc.methodKey, spouse.methodKey].filter(Boolean),
    };
    if (world.atlas?.factions[line.localFaction]?.kind === "Independent") child.localFaction = line.localFaction;
    if (world.atlas?.factions[line.clanKey]?.surname) child.clanName = world.atlas.factions[line.clanKey].name;
    if (isDevilAligned(npc) || isDevilAligned(spouse)) child.devilLineage = true;   // born into a devil-path house
    setNpcSurname(child, geno.imperialBlood ? world.imperialSurname : surnameOf(line));
    rollNpcBirthTraits(child, rng);
    ensureNpcProfile(child, rng);
    if (recognizeFamilyBirth(c, child, [npc,spouse])) {
      applyImperialBirthKin(c,child);
      syncFamilyTree(c);
    }
    world.npcs.push(child);
    npc.lastBirthYear = spouse.lastBirthYear = world.year;
    succession.register(child);
    const house = D.RIVAL_CLAN_BY_KEY[seeking?.clanKey]?.name || world.atlas?.factions[seeking?.clanKey]?.name;
    const news = seeking ? " " + (house || seeking.name) + " now has a living heir." : "";
    record("birth", `${npc.name} and ${spouse.name} welcomed ${child.name} into their family.` + news, "heart");
  }
  return succession.needsHeir;
}

// One year of the living world. Returns the fresh Chronicle entries.
export function simulateSociety(c, rng) {
  return withNameGuard(c, () => simulateSocietyUnguarded(c, rng));
}
function simulateSocietyUnguarded(c, rng) {
  const world = c.world;
  if (!world || !Array.isArray(world.npcs)) return [];
  world.year = (world.year || 0) + 1;
  const pop = world.npcs;
  const fresh = [];
  let departedSovereign;
  const record = (kind, text, glyph) => {
    const e = { y: c.age, kind, text, glyph: glyph || "scroll" };
    appendAnnal(c, e);
    fresh.push(e);
  };
  tickSectPolitics(c, rng, record);
  ensureNids(world);
  const needsHeir = tickWorldSociety(c, rng, record);
  LivingWorld.tickLivingWorld(c, rng, { record });
  if (!pop.length) return fresh;
  const pool = [], byNid = new Map(), slots = new Map(), popIndices = [], homes = {}, incoming = new Map(), bonded = new Set();
  for (let index = 0; index < pop.length; index++) {
    const n = pop[index];
    if (!n || !n.alive || isMortalNpc(n) || n.age < 16) continue;
    slots.set(n.nid, pool.length);
    popIndices.push(index);
    pool.push(n);
    byNid.set(n.nid, n);
    if (n.home != null) (homes[n.home] ||= []).push(n);
  }
  const indexBond = (n, target) => {
    if (!incoming.has(target)) incoming.set(target, new Set());
    incoming.get(target).add(n);
    bonded.add(n);
  };
  const bond = (a, b, kind, year) => {
    addBond(a, b, kind, year);
    indexBond(a, b.nid);
  };
  for (const n of pool) {
    if (!n.bonds?.length) continue;
    if (n.bonds.some(b => !byNid.has(b.nid))) n.bonds = n.bonds.filter(b => byNid.has(b.nid));
    for (const b of n.bonds) indexBond(n, b.nid);
  }
  const eligible = n => n.age >= D.PARENTHOOD_AGE && n.nid !== c.marriageProposal?.nid &&
    !isCompanion(n) && !anyBondKind(n, "spouse").length;
  function advanceMatch(a, b) {
    if (!eligible(a) || !eligible(b)) return false;
    const year = c.age;
    if (hasBond(a, b, "lover")) {
      dropBond(a, b, "lover"); dropBond(b, a, "lover");
      bond(a, b, "spouse", year); bond(b, a, "spouse", year);
      const house = sharedHouse(a, b);
      const blessing = house === "imperial" ? " The imperial family celebrates the union." :
        house === "noble" ? " Their house elders give their blessing." : "";
      record("love", a.name + " and " + b.name + " are wed." + blessing, "heart");
    } else {
      if (!availableForMatch(a) || !availableForMatch(b) || hasBond(a, b)) return false;
      bond(a, b, "lover", year); bond(b, a, "lover", year);
      record("love", `${a.name} and ${b.name} have become dao-companions, hearts turned to one another.`, "heart");
    }
    return true;
  }

  // Up to one extra introduction or wedding each year. Protect pending player
  // proposals and advance an existing courtship before looking for new suitors.
  const seeking = pool.filter(n => needsHeir(n) && eligible(n));
  if (seeking.length && rng.random() < D.NPC_FAMILY.extraMatch) {
    const a = rng.choice(seeking);
    const lover = anyBondKind(a, "lover").map(b => byNid.get(b.nid)).find(n => n && eligible(n));
    if (lover) advanceMatch(a, lover);
    else if (availableForMatch(a)) {
      const matches = pool.filter(n => n !== a && eligible(n) && availableForMatch(n) && !hasBond(a, n) && !hasBond(n, a));
      const local = matches.filter(n => n.home === a.home);
      const family = matches.filter(n => sharedHouse(a, n));
      const preferred = family.length && rng.random() < D.HOUSE_MATCH_CHANCE.noble ? family : local.length ? local : matches;
      if (preferred.length) advanceMatch(a, rng.choice(preferred));
    }
  }
  if (pool.length < 8) return fresh;
  const placeName = id => { const l = world.locations && world.locations[id]; return l ? l.name : "the wilds"; };
  const pickAt = () => {
    const ids = Object.keys(homes).filter(h => homes[h].length >= 2);
    if (!ids.length) return null;
    const h = ids[rng.randint(0, ids.length - 1)];
    return { home: +h, roster: homes[h] };
  };
  const two = roster => {
    if (!roster || roster.length < 2) return null;
    const a = roster[rng.randint(0, roster.length - 1)];
    let b = roster[rng.randint(0, roster.length - 1)], guard = 0;
    while (b === a && guard++ < 6) b = roster[rng.randint(0, roster.length - 1)];
    return b === a ? null : [a, b];
  };
  const winnerOf = (a, b) => {                  // power decides, but fate tips the scales
    const pa = (a.power || npcPower(a)) * rng.uniform(0.7, 1.3);
    const pb = (b.power || npcPower(b)) * rng.uniform(0.7, 1.3);
    return pa >= pb ? [a, b] : [b, a];
  };
  // Kill an NPC and seat their successor; the dead's sworn kin & lovers may vow
  // vengeance on the slayer, threading feuds across the years.
  const slay = (dead, killer, year) => {
    const deadNid = dead.nid;
    const slot = slots.get(deadNid);
    for (const n of incoming.get(deadNid) || []) {
      if (!n.alive || n === dead) continue;
      const tie = n.bonds?.some(b => b.nid === deadNid && ["sworn", "spouse", "lover", "master", "disciple"].includes(b.kind));
      dropBond(n, dead);
      if (tie && killer && killer.alive && rng.random() < 0.7) {
        bond(n, killer, "nemesis", year);
        record("feud", `${n.name} swears vengeance upon ${killer.name} for the death of ${dead.name}.`, "flame");
      }
    }
    dead.alive = false;
    byNid.delete(deadNid);
    slots.delete(deadNid);
    bonded.delete(dead);
    incoming.delete(deadNid);
    const roster = homes[dead.home];
    if (roster) roster.splice(roster.indexOf(dead), 1);
    if (dead.demonic) liftDemonUnrest(world.locations?.[dead.home]);
    const successor = makeReplacement(rng, dead, c);
    successor.nid = world._nid++;
    successor.favor = 0;
    pop[popIndices[slot]] = pool[slot] = successor;
    slots.set(successor.nid, slot);
    byNid.set(successor.nid, successor);
    if (successor.home != null) (homes[successor.home] ||= []).push(successor);
    if (dead.nobilityRank === 7) departedSovereign = dead;
  };
  // A duel between two cultivators. ferocity raises the odds it ends in blood.
  const duel = (a, b, year, ferocity, ctx) => {
    if (!a || !b || a === b || !a.alive || !b.alive) return false;
    const [win, lose] = winnerOf(a, b);
    bumpDeed(win, "wins"); bumpDeed(lose, "losses");
    gainRenown(win, 2 + (win.realm || 0));
    const lethal = ferocity + (1 - tmpr(win).honor) * 0.35 + (win.demonic ? 0.3 : 0);
    if (rng.random() < lethal) {
      bumpDeed(win, "kills"); gainRenown(win, 6 + (lose.realm || 0) * 2);
      record("duel", `${win.name} slew ${lose.name}${ctx ? ` ${ctx}` : ""} at ${placeName(win.home != null ? win.home : lose.home)}.`, "blade");
      slay(lose, win, year);
      return true;
    }
    lose.power = Math.max(2, Math.round((lose.power || npcPower(lose)) * rng.uniform(0.82, 0.93)));
    record("duel", `${win.name} bested ${lose.name}${ctx ? ` ${ctx}` : ""}, who withdrew to nurse the wound.`, "fist");
    return false;
  };

  for (const bounty of activeBounties(c).filter(b => b.posted)) {
    const target = byNid.get(bounty.nid);
    if (!target) { bounty.resolved = true; continue; }
    const hunters = (homes[target.home] || []).filter(n => n !== target && n.alive && !n.gatheringVisit &&
      (n.power || npcPower(n)) >= (target.power || npcPower(target)) * 0.75);
    const hunter = rng.choice(hunters);
    if (!hunter || rng.random() >= 0.45) continue;
    duel(hunter, target, c.age, 0.55, "while pursuing a posted bounty");
    if (!target.alive) {
      bounty.resolved = true;
      bumpDeed(hunter, "bounties");
      record("bounty", `${hunter.name} fulfilled the bounty on ${target.name}.`, "scroll");
    }
  }

  /* --- the weighted roster of what a year in the realm may bring --- */
  const locations = world.locations || [];
  const ruins = locations.filter(l => l.type === "ruin");
  const migrate = () => {
    const wanderers = pool.filter(n => !n.courtOffice && !n.gatheringVisit && locations[n.home]?.links?.length &&
      (n.demonic || ["world", "rogue", "genius", "scholar", "recluse"].includes(n.role)));
    if (!wanderers.length) return false;
    const n = rng.choice(wanderers), from = locations[n.home];
    const to = locations[rng.choice(from.links)];
    if (!to) return false;
    const roster = homes[from.id];
    roster.splice(roster.indexOf(n), 1);
    n.home = to.id;
    (homes[to.id] ||= []).push(n);
    if (n.demonic) {
      liftDemonUnrest(from);
      to.unrest = (to.unrest || 0) + 2;
      record("demon", `${n.title || n.name} has left ${from.name}; dread now gathers at ${to.name}.`, "flame");
    } else {
      const pilgrimage = to.type === "sanctum" || to.type === "academy";
      record("migration", `${n.name} left ${from.name} for ${to.name}${pilgrimage ? " on a Dao pilgrimage" : ""}.`, "region");
    }
    return true;
  };
  const events = [
    { w: 19, go: migrate },
    // Expeditions draw cultivators from the ruins and the roads leading there.
    { w: 13, go: () => {
      if (!ruins.length) return false;
      const ruin = rng.choice(ruins);
      const party = [ruin.id, ...(ruin.links || [])].flatMap(id => homes[id] || []).filter(n => n.realm >= 2);
      if (!party.length) return false;
      const n = rng.choice(party);
      const danger = Math.max(1, D.REGIONS.findIndex(r => r[0] === ruin.biome));
      if (rng.random() < clamp(0.25 + (danger - n.realm) * 0.06, 0.08, 0.50)) {
        record("expedition", `${n.name} entered the sealed vaults of ${ruin.name} and never returned.`, "ruin");
        slay(n, null, c.age);
      } else {
        n.relics = (n.relics || 0) + 1;
        n.power = Math.round((n.power || npcPower(n)) * 1.08);
        gainRenown(n, 5 + danger);
        record("expedition", `${n.name} returned from ${ruin.name} with an ancient relic and a name worth telling.`, "key");
      }
      return true;
    } },
    { w: 2, go: () => {
      const contenders = pool.filter(n => n.realm >= 9);
      if (!contenders.length) return false;
      const n = rng.choice(contenders);
      if (rng.random() < (n.realm >= 10 ? 0.7 : 0.25)) {
        record("ascension", `${n.name} survived the heavenly tribulation above ${placeName(n.home)} and ascended beyond the realm.`, "dao");
        n.ascended = true;
        slay(n, null, c.age);
      } else {
        n.power = Math.max(2, Math.round((n.power || npcPower(n)) * 0.9));
        record("ascension", `${n.name} challenged the heavenly tribulation above ${placeName(n.home)} and withdrew wounded.`, "dao");
      }
      return true;
    } },
    // Rivalry kindles between two co-located, contentious souls.
    { w: 14, go: () => {
      const at = pickAt(); if (!at) return false;
      const pr = two(at.roster); if (!pr) return false;
      const [a, b] = pr;
      if (hasBond(a, b) || hasBond(b, a)) return false;
      if ((tmpr(a).aggression + tmpr(a).ambition + tmpr(b).aggression) / 3 < 0.5) return false;
      const year = c.age;
      bond(a, b, "rival", year); bond(b, a, "rival", year);
      record("rivalry", `${a.name} and ${b.name} of ${placeName(at.home)} have fallen to bitter rivalry over ${rng.choice(FEUD_REASONS)}.`, "fist");
      return true;
    } },
    // Old rivals come at last to blows.
    { w: 16, go: () => {
      const haveRivals = [...bonded].filter(n => n.bonds.some(x => x.kind === "rival" && byNid.has(x.nid)));
      if (!haveRivals.length) return false;
      const a = rng.choice(haveRivals);
      const rb = anyBondKind(a, "rival").map(x => byNid.get(x.nid)).filter(Boolean);
      if (!rb.length) return false;
      const b = rng.choice(rb);
      return duel(a, b, c.age, 0.1, "in a long-awaited reckoning") || true;
    } },
    // A pursued blood-feud (nemesis) is finally answered.
    { w: 12, go: () => {
      const avengers = [...bonded].filter(n => n.bonds.some(x => x.kind === "nemesis" && byNid.has(x.nid)));
      if (!avengers.length) return false;
      const a = rng.choice(avengers);
      const targets = anyBondKind(a, "nemesis").map(x => byNid.get(x.nid)).filter(Boolean);
      if (!targets.length) return false;
      const b = rng.choice(targets);
      const slain = duel(a, b, c.age, 0.4, "to settle a blood-debt");
      if (slain) dropBond(a, b, "nemesis");
      return true;
    } },
    // Sworn brotherhood / sisterhood between two warm, steadfast souls.
    { w: 11, go: () => {
      const at = pickAt(); if (!at) return false;
      const pr = two(at.roster); if (!pr) return false;
      const [a, b] = pr;
      if (hasBond(a, b)) return false;
      if ((tmpr(a).sociability + tmpr(b).sociability) / 2 < 0.6) return false;
      const year = c.age;
      bond(a, b, "sworn", year); bond(b, a, "sworn", year);
      gainRenown(a, 1); gainRenown(b, 1);
      record("bond", `${a.name} and ${b.name} have sworn themselves brother-in-arms beneath the ${placeName(at.home)} sky.`, "couple");
      return true;
    } },
    // Lovers found, and in time wed.
    { w: 10, go: () => {
      // Revisit existing courtships so weddings do not depend on drawing the same pair twice.
      const courting = [...bonded].filter(n => n.alive && !anyBondKind(n, "spouse").length && anyBondKind(n, "lover").length);
      const lover = courting.length && rng.random() < 0.55 ? rng.choice(courting) : null;
      const partner = lover && anyBondKind(lover, "lover").map(b => byNid.get(b.nid))
        .find(n => n?.alive && !anyBondKind(n, "spouse").length);
      const pair = partner ? [lover, partner] : preferredHousePair(pool, rng) || two(pickAt()?.roster);
      if (!pair) return false;
      return advanceMatch(...pair);
    } },
    // A master takes a promising disciple under their wing.
    { w: 10, go: () => {
      const at = pickAt(); if (!at) return false;
      const masters = at.roster.filter(n => (n.realm || 0) >= 5 && tmpr(n).honor >= 0.5);
      const youths = at.roster.filter(n => (n.realm || 0) <= 3 && (n.age || 99) < 40);
      if (!masters.length || !youths.length) return false;
      const m = rng.choice(masters), d = rng.choice(youths);
      if (m === d || hasBond(m, d)) return false;
      const year = c.age;
      bond(m, d, "disciple", year); bond(d, m, "master", year);
      if (!npcMethodSpeedMult(d)) d.methodKey = selectNpcMethod(d, [m.methodKey], [m]) || d.methodKey;
      if (npcMethodSpeedMult(d)) d.cultProgress = (d.cultProgress || 0) + 0.6;
      record("bond", `${m.name} has taken ${d.name} as a personal disciple, and the realm watches a star rise.`, "lotus");
      return true;
    } },
    // A faithless schemer betrays a sworn ally for power.
    { w: 7, go: () => {
      const traitors = [...bonded].filter(n => n.bonds.some(x => x.kind === "sworn" && byNid.has(x.nid)) && tmpr(n).honor <= 0.25);
      if (!traitors.length) return false;
      const a = rng.choice(traitors);
      const allies = anyBondKind(a, "sworn").map(x => byNid.get(x.nid)).filter(Boolean);
      if (!allies.length) return false;
      const b = rng.choice(allies);
      const year = c.age;
      dropBond(a, b, "sworn"); dropBond(b, a, "sworn");
      bond(b, a, "nemesis", year);
      a.power = Math.round((a.power || npcPower(a)) * rng.uniform(1.05, 1.18));   // ill-gotten gain
      gainRenown(a, 3);
      record("feud", `${a.name} has betrayed sworn brother ${b.name}, seizing their fortune and leaving a blood-feud in the dust.`, "mask");
      return true;
    } },
    // Disciples of two warring sects clash on the field — the human cost of the
    // great-sect wars, fought blade to blade.
    { w: 10, go: () => {
      const wars = sectWarsActive(c);
      if (!wars.length) return false;
      const { a, b } = rng.choice(wars);
      const da = pool.filter(n => n.sectKey === a), db = pool.filter(n => n.sectKey === b);
      if (!da.length || !db.length) return false;
      const x = rng.choice(da), y = rng.choice(db);
      return duel(x, y, c.age, 0.25, `as the ${sectShort(a)} and ${sectShort(b)} clash`) || true;
    } },
    // An ambitious, merciless cultivator strays onto the demon path. Demons stay
    // rare and dreadful: no more than a handful may stalk the realm at once.
    { w: 5, go: () => {
      if (pool.filter(n => n.demonic).length >= Math.max(2, Math.round(pool.length / 60))) return false;
      const cand = pool.filter(n => !n.demonic && (n.realm || 0) >= 4 && tmpr(n).honor <= 0.3 && tmpr(n).ambition >= 0.6);
      if (!cand.length) return false;
      const n = rng.choice(cand);
      n.demonic = true;
      n.power = Math.round((n.power || npcPower(n)) * rng.uniform(1.3, 1.6));
      n.title = `${rng.choice(DEMON_PREFIX)} ${rng.choice(DEMON_SUFFIX)}`;
      gainRenown(n, 10);
      const loc = world.locations && world.locations[n.home];
      if (loc) loc.unrest = (loc.unrest || 0) + 2;             // their shadow falls on the land
      record("demon", `${n.name} has fallen to the demon path, reborn as ${n.title}. Dread spreads from ${placeName(n.home)}.`, "flame");
      return true;
    } },
    // A righteous hero rises to hunt a demon down.
    { w: 8, go: () => {
      const demons = pool.filter(n => n.demonic);
      if (!demons.length) return false;
      const d = rng.choice(demons);
      const heroes = pool.filter(n => !n.demonic && (n.realm || 0) >= (d.realm || 0) - 1 && tmpr(n).honor >= 0.6 && tmpr(n).aggression >= 0.4);
      if (!heroes.length) return false;
      const h = rng.choice(heroes);
      const [win, lose] = winnerOf(h, d);
      bumpDeed(win, "wins"); bumpDeed(lose, "losses");
      if (win === h) {                                          // the demon is purged
        bumpDeed(h, "kills"); gainRenown(h, 14);
        record("hero", `${h.name} has slain the demon ${d.title || d.name}, and ${placeName(d.home)} breathes again.`, "lotus");
        slay(d, h, c.age);
      } else {                                                  // the demon prevails, and worsens
        gainRenown(d, 8); d.power = Math.round((d.power || npcPower(d)) * rng.uniform(1.05, 1.15));
        record("demon", `${d.title || d.name} cut down the righteous ${h.name}; the demon's legend darkens.`, "flame");
        slay(h, d, c.age);
      }
      return true;
    } },
    // A cultivator stumbles upon a fortune and surges in power.
    { w: 9, go: () => {
      const n = rng.choice(pool);
      if ((n.realm || 0) >= npcRealmCap(n)) return false;
      const kind = rng.random();
      if (kind < 0.5) {                                         // an inheritance / sealed legacy
        n.power = Math.round((n.power || npcPower(n)) * rng.uniform(1.2, 1.45));
        gainRenown(n, 5);
        record("fortune", `${n.name} has won an immortal's inheritance in ${placeName(n.home)}, and their cultivation soars.`, "key");
      } else {                                                  // a clean breakthrough
        const before = n.realm;
        advanceNpc(n, rng, world); advanceNpc(n, rng, world);
        if ((n.realm || 0) > before) record("fortune", `${n.name} has broken through to ${D.REALMS[n.realm][0]} (${D.REALMS[n.realm][1]}) ahead of all expectation.`, "dao");
        else return false;
      }
      return true;
    } },
  ];
  const totalW = events.reduce((s, e) => s + e.w, 0);
  // Political turns and vengeance may add related entries around the main events.
  const rounds = rng.randint(3, 5);
  for (let r = 0; r < rounds; r++) {
    let happened = false;
    for (let attempt = 0; attempt < 5 && !happened; attempt++) {
      let roll = rng.random() * totalW, pick = events[0];
      for (const e of events) { if (roll < e.w) { pick = e; break; } roll -= e.w; }
      happened = pick.go();
    }
    if (!happened && !migrate()) {
      const n = rng.choice(pool);
      gainRenown(n, 1);
      record("fortune", `${n.name} earned a small name teaching their art in ${placeName(n.home)}.`, "scroll");
    }
  }
  crownGeniuses(pop);
  const succession = resolveImperialSuccession(c, departedSovereign, rng);
  if (succession) fresh.push(world.chronicle.at(-1));
  return fresh;
}
// The demonic menace (if any) lairing where the player now stands — the
// strongest demon whose home is the player's current location. This is what
// closes the society loop into player agency: the world breeds demons, and the
// player can become the hero who ends them.
export function demonAtLoc(c) {
  if (!c.world || c.location == null) return null;
  return ((c.world.npcs) || []).filter(n => n.alive && n.demonic && n.home === c.location)
    .sort((a, b) => (b.power || 0) - (a.power || 0))[0] || null;
}
// Resolve the player's slaying of a demon: strike them from the population, lift
// the land's unrest, and write the deed into the Annals with the player as hero.
export function slayDemon(c, demon, rng) {
  return withNameGuard(c, () => slayDemonUnguarded(c, demon, rng));
}
function slayDemonUnguarded(c, demon, rng) {
  const pop = (c.world && c.world.npcs) || [];
  const idx = pop.indexOf(demon);
  if (idx >= 0) ensureNids(c.world);
  const locId = demon && demon.home != null ? demon.home : c.location;
  const where = (c.world && c.world.locations && c.world.locations[locId]);
  alertNpcFeud(c, demon);
  demon.alive = false;
  if (idx >= 0) {
    const replacement = makeReplacement(rng, demon, c);
    replacement.nid = c.world._nid++;
    replacement.favor = 0;
    pop[idx] = replacement;
  }
  resolveImperialSuccession(c, demon, rng);
  if (where) where.unrest = Math.max(0, (where.unrest || 0) - 3);
  if (c.world) appendAnnal(c, { y: c.age, kind: "hero", glyph: "lotus",
    text: `${c.name} cut down the demon ${demon.title || demon.name}, and ${where ? where.name : "the realm"} breathes again.` });
}
// Ascend a high-realm NPC out of the living mortal roster, seating their
// successor and inscribing their departure into the Annals.
export function ascendNpc(c, npc, rng) {
  return withNameGuard(c, () => ascendNpcUnguarded(c, npc, rng));
}
function ascendNpcUnguarded(c, npc, rng) {
  if (!npc || !npc.alive) return;
  const pop = (c.world && c.world.npcs) || [];
  const idx = pop.indexOf(npc);
  npc.ascended = true;
  npc.alive = false;
  if (idx >= 0) {
    const successor = makeReplacement(rng, npc, c);
    if (c.world) {
      ensureNids(c.world);
      successor.nid = c.world._nid++;
    }
    pop[idx] = successor;
  }
  resolveImperialSuccession(c, npc, rng);
  if (c.world) appendAnnal(c, { y: c.age, kind: "ascension", glyph: "lotus",
    text: `${npc.name} shattered the mortal sky and ascended to the Nine Heavens.` });
}
// The Heaven Board: the realm's foremost living cultivators by raw power, plus
// you. Returns { ranked, rank, total } for the board, and { worldRank, worldTotal }
// for your true standing among every living cultivator of the realm.
export function rankboardStanding(c, size = 14) {
  // Resolve the lazy court before counting. Filling offices can add a denizen.
  if (c.world && !c.world.empire) ensureEmpire(c);
  const pop = ((c.world && c.world.npcs) || []).filter(n => n && n.alive && !isMortalNpc(n));
  const myPower = power(c);
  const board = pop.slice().sort((a, b) => (b.power || npcPower(b)) - (a.power || npcPower(a))).slice(0, size);
  const me = { name: c.name, you: true, power: myPower, realm: c.realm, title: "you" };
  const ranked = [...board.map(g => ({ name: g.name, power: g.power || npcPower(g), realm: g.realm, title: resolveTitle(c, g) || "a rising cultivator", age: g.age, ref: g })), me]
    .sort((a, b) => b.power - a.power);
  const stronger = pop.reduce((n, g) => n + ((g.power || npcPower(g)) > myPower ? 1 : 0), 0);
  return { ranked, rank: ranked.findIndex(x => x.you) + 1, total: ranked.length, worldRank: stronger + 1, worldTotal: pop.length + 1 };
}
export function reincarnate(old, rng, name) {
  const c = generateCharacter(rng, name, { newLife:true, pastLife: old, favor: Meta.favor() });
  c.reincarnationCount = old.reincarnationCount + 1;
  c.birthSynergies = D.evaluateBirthSynergies(c);
  c.birthGrade = D.computeBirthGrade(c).key;
  const legacy = old.realm * 3 + old.daos.length * 4;
  c.comprehension = Math.min(160, c.comprehension + Math.min(45, legacy));
  c.soul = Math.min(160, c.soul + Math.min(35, old.realm * 2 + old.daos.length * 2));
  c.luck = Math.min(160, c.luck + Math.min(20, old.realm));
  c.karma = Math.trunc(old.karma * 0.3) + (c.karma || 0);
  recomputeMaxAge(c);
  recomputeMaxHp(c);
  note(c, `A soul reborn (rebirth #${c.reincarnationCount}), dimly recalling a past life that reached ${realmName(old)}.`);
  // The reborn soul remembers the rhythm of its old breathing method; a sealed
  // spirit-will carries every scripture it ever circulated across the river.
  if (Array.isArray(old.cultivationMethods) && old.cultivationMethods.length) {
    const carriedMethods = old.spiritWillSealed ? old.cultivationMethods : [old.activeMethod].filter(Boolean);
    inheritCultivationMethods(c, carriedMethods, old.activeMethod);
    if (carriedMethods.length) note(c, `A past life's breathing rhythm still lingers: ${carriedMethods.map(k => methodOf(k)?.name).filter(Boolean).join(", ")}.`);
  }
  if (canCultivateQi(c).ok) c.qi += qiToNext(c) * 0.5;
  // A reborn soul may still grasp one signature treasure from a past life.
  ensureEquipment(old);
  const carried = D.ARTIFACT_BY_KEY[old.equippedArtifact] ? old.equippedArtifact : null;
  if (carried && old.realm >= 4 && rng.random() < 0.4) {
    c.artifacts.push(carried);
    c.equipment[D.artifactSlot(carried)] = carried;
    if (old.refinement && old.refinement[carried]) c.refinement[carried] = old.refinement[carried];
    syncEquippedArtifact(c);
    const art = D.ARTIFACT_BY_KEY[carried];
    note(c, `Across rebirth you still grasp the ${art[1]} (${D.artifactGrade(carried)} grade).`);
  }
  World.seedWorldLegacy(c, rng);
  return c;
}

/* --------------------------- cultivation --------------------------------- */
const atRealmWall = c => c.stage >= realmStages(c) - 1;
// Drawing qi thins the local vein a little; deeper realms draw harder.
export function veinDrawOf(c, intensity = 1) {
  return Math.round((0.4 + 0.15 * (c.realm || 0)) * Math.max(0, intensity) * 100) / 100;
}

// Ageless burst of cultivation (used by the web "deed" model): gain a fraction
// of a year's qi with no passage of time. `intensity` is in year-equivalents.
export function gainQi(c, rng, intensity = 0.5, usePill = false, loc = undefined) {
  const msgs = [];
  if (!c.alive) return msgs;
  const gate = canCultivateQi(c);
  if (!gate.ok) return [`⊘ ${gate.reason}`];
  let pillMult = 1.0;
  if (usePill && consumePill(c, "qi")) { pillMult = 2.5; msgs.push("You swallow a Qi-Gathering Pill; warmth floods your meridians."); }
  const epiphany = rng.random() < (c.luck / 1500.0 + c.comprehension / 4000.0);
  let gain = cultivationSpeed(c, loc) * intensity * pillMult * rng.uniform(0.85, 1.2);
  if (epiphany) { gain *= rng.uniform(2.5, 5.0); msgs.push("✦ A sudden epiphany! Heavenly insight pours into you."); }
  c.qi += gain;
  World.depleteVein(loc === undefined ? World.currentLoc(c) : loc, veinDrawOf(c, intensity));
  if (c.hp < c.maxHp) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.3);
  while (c.alive && c.qi >= qiToNext(c) && !atRealmWall(c)) {
    c.qi -= qiToNext(c); c.stage += 1; recomputeMaxHp(c);
    msgs.push(`⮝ Advanced to ${realmLabel(c)}.`);
  }
  if (!msgs.length) msgs.push(`You cultivate in seclusion. (Qi ${Math.floor(c.qi)}/${Math.floor(qiToNext(c))})`);
  return msgs;
}

export function cultivate(c, rng, years = 1, usePill = false) {
  const msgs = [];
  if (!c.alive) return ["You are dead. The dao is closed to you."];
  const gate = canCultivateQi(c);
  if (!gate.ok) return [`⊘ ${gate.reason}`];
  let pillMult = 1.0;
  if (usePill && consumePill(c, "qi")) { pillMult = 2.5; msgs.push("You swallow a Qi-Gathering Pill; warmth floods your meridians."); }
  for (let i = 0; i < years; i++) {
    if (!c.alive) break;
    const epiphany = rng.random() < (c.luck / 1500.0 + c.comprehension / 4000.0);
    let gain = cultivationSpeed(c) * pillMult * rng.uniform(0.85, 1.2);
    if (epiphany) { gain *= rng.uniform(2.5, 5.0); msgs.push("✦ A sudden epiphany! Heavenly insight pours into you."); }
    c.qi += gain;
    recoverVeins(c);   // a year passes everywhere, then this year's draw on the local vein
    World.depleteVein(World.currentLoc(c), veinDrawOf(c));
    if (c.hp < c.maxHp) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.55 + c.constitution * 0.5);
    if (c.sectKey) c.spiritStones += D.SECT_RANKS[c.sectRank][4];
    if (c.beast) beastGrow(c, rng);
    advanceAge(c, rng, msgs);
    while (c.alive && c.qi >= qiToNext(c) && !atRealmWall(c)) {
      c.qi -= qiToNext(c); c.stage += 1; recomputeMaxHp(c);
      msgs.push(`⮝ Advanced to ${realmLabel(c)}.`);
    }
  }
  return msgs;
}

function advanceAge(c, rng, msgs) {
  c.age += 1;
  if (c.age > c.maxAge) {
    if (rng.random() > (c.luck + c.soul) / 400.0) {
      c.alive = false; c.causeOfDeath = "old age, lifespan exhausted";
      msgs.push(`☠ At ${c.age}, your lifespan runs dry. You return to dust having reached ${realmLabel(c)}.`);
      note(c, "Died of old age.");
    }
  }
  if (c.alive) {
    msgs.push(...tickCelestialYear(c, rng));
    if (c.world?.locations?.length) {
      if (Array.isArray(c.world.npcs)) simulateSociety(c, rng);
      else {
        c.world.year = (c.world.year || 0) + 1;
        LivingWorld.tickLivingWorld(c, rng);
      }
    }
  }
}

export const BREAKTHROUGH_LORE = [null,
  "Your mortal frame cracks and knits anew; impure marrow is driven out in dark sweat, and for the first time your limbs hum with latent strength.",
  "Your meridians open like dry riverbeds meeting spring melt. Heaven-and-earth qi pours into your dantian — you have stepped at last across the threshold of the mortal world.",
  "Gaseous qi compresses into a shining liquid sea, setting an unshakable Dao Pillar in your dantian. Centuries unfold before you; you are a true cultivator now.",
  "The liquid sea spins into a blazing vortex and condenses into a single radiant sphere — a Golden Core! Its warmth anchors your flesh and soul alike, drawing the sky's jealous eye.",
  "With a thunderous crack, your Golden Core shatters — and from its light steps a miniature soul-infant wearing your own face. Even if your body falls, your spirit may yet endure; the Great Daos now lie open to your sight.",
  "You sever the last mortal fetters binding your divine sense. Your will reaches out and the heavens answer — mountains, winds, and ambient qi bend at a thought.",
  "Flesh, soul, and emptiness blur into one. You step half-outside the world's weight, drawing power directly from the silent Void between breaths.",
  "Your Nascent Soul and mortal frame fuse in seamless unity; the Laws you have walked cease to be borrowed tools and become the very grammar of your existence.",
  "Ten thousand streams return to the sea. You stand at the absolute summit of the mortal realm — one step from shattering the sky, and the Nine Heavens already murmur your name.",
  "The final shackle breaks. Mortal dust falls away like burned silk, and the endless firmament opens above you.",
];

export const canBreakthrough = c => atRealmWall(c) && c.realm < D.REALMS.length - 1 && c.qi >= qiToNext(c);

// Cultivation Method → breakthrough: Earth +2%, Heaven +5%, Immortal +9%, Supreme
// root resonance +3%; assaulting a realm past the method's ceiling drags −6%.
// Applied ONCE inside breakthroughChance(). Returns 0 with no usable method.
export function methodBreakthroughBonus(c) {
  return methodBreakthroughInfo(c).total;
}
export function methodBreakthroughInfo(c) {
  const out = { total: 0, tier: 0, supreme: 0, ceiling: 0, method: null };
  const chk = c ? canCultivateQi(c) : null;
  if (!chk?.ok) return out;
  const m = chk.method;
  out.method = m;
  out.tier = D.METHOD_BREAKTHROUGH_TIER_BONUS[m.tier] || 0;
  out.supreme = chk.compat?.grade === "supreme" ? D.METHOD_BREAKTHROUGH_SUPREME_BONUS : 0;
  // The realm being assaulted is c.realm + 1; past maxRealmHint the canon has no map.
  out.ceiling = ((c.realm || 0) + 1) > (m.maxRealmHint ?? 10) ? -D.METHOD_BREAKTHROUGH_CEILING_DRAG : 0;
  out.total = +clamp(out.tier + out.supreme + out.ceiling, -D.METHOD_BREAKTHROUGH_CEILING_DRAG, 0.12).toFixed(4);
  return out;
}
export function breakthroughChance(c) {
  const next = D.REALMS[c.realm + 1];
  if (!next) return 0;
  let chance = next[5] + c.comprehension / 200.0 + c.luck / 300.0 +
    c.soul / 400.0 + daoBreakthroughBonus(c) + abodeBreakBonus(c);
  if (c.qi > qiToNext(c) * 1.5) chance += 0.08;
  if (c.breakthroughPills > 0) chance += 0.15;
  // A serene dao heart (high happiness) steadies the assault; misery shakes it.
  if (typeof c.happiness === "number") chance += (c.happiness - 50) / 600.0;
  chance += D.physEffect(c).breakthrough || 0;   // Dao Embryo eases breakthroughs
  chance += eraBreakBonus(c);                     // a Dawn of Ascension eases the heavens
  chance += activeBrewEffects(c).breakBonus || 0;
  if (c.intel?.breakOmen) chance += 0.06;
  chance += c.ancientBreakthroughBonus || 0;
  chance += birthModifiers(c).breakBonus || 0;
  chance += nobilityDragonQiBonus(c).breakthrough;
  chance += clanBreakBonus(c);                    // the clan hall's ancestral spirit-array
  chance += methodBreakthroughBonus(c);           // the active breathing method, applied once
  if (checkEnlightenmentWall(c)) chance -= 0.20;
  return clamp(chance + celestialModifier(c, "breakBonus") - toxicityPenalty(c) - (c.heartDemonHaze || 0) / 500, 0.02, 0.97);
}

export function attemptBreakthrough(c, rng, opts = {}) {
  const msgs = [];
  c._tribulationPending = false;
  if (!canBreakthrough(c)) {
    if (!atRealmWall(c)) return ["You have not yet reached the peak of this realm."];
    if (c.qi < qiToNext(c)) return ["Your qi is not yet condensed enough to attempt a breakthrough."];
    return ["You stand at the very apex of cultivation. There is no higher heaven."];
  }
  const next = D.REALMS[c.realm + 1];
  const chance = breakthroughChance(c);
  const wall = checkEnlightenmentWall(c);
  if (wall) msgs.push(wall.hint);
  if (c.intel) c.intel.breakOmen = false;
  c.ancientBreakthroughBonus = 0;
  msgs.push(`You marshal your qi to break into ${next[0]} (${next[1]})... [${Math.floor(chance * 100)}% chance]`);
  if (c.breakthroughPills > 0) { c.breakthroughPills -= 1; consumePillGrade(c, "breakthrough"); msgs.push("  You swallow a Foundation Breakthrough Pill to steady the dao."); }
  c.qi -= qiToNext(c);
  if (rng.random() <= chance) {
    c.realm += 1; c.stage = 0; recomputeMaxAge(c); recomputeMaxHp(c); c.hp = c.maxHp;
    msgs.push(`☯ BREAKTHROUGH! You have ascended to ${realmLabel(c)}!`, BREAKTHROUGH_LORE[c.realm]);
    note(c, `Broke through to ${realmName(c)}.`);
    // Reaching Foundation can stir a latent ancestral bloodline in the strong of
    // body — arming the Blood-Lineage Awakening arc (likelier the sturdier you are).
    if (c.realm === 3 && armArc(c, "bloodline", rng, 0.18 + c.constitution / 400))
      msgs.push("  Something deep in your marrow answers the breakthrough — an old, sleeping blood, stirring.");
    pushAll(msgs, maybeAwardEpithet(c, rng, { base: 0.3 }));
    pushAll(msgs, heartDemon(c, rng));
    // From Golden Core up, the heavens send a Tribulation. The web UI can run
    // it as an interactive battle; otherwise resolve it automatically here.
    if (c.alive && c.realm >= 4) {
      ruptureVein(World.currentLoc(c));
      World.syncLocation(c);
      if (opts.deferTribulation) { c._tribulationPending = true; msgs.push("⚡ The sky darkens — a Heavenly Tribulation gathers above you!"); }
      else pushAll(msgs, tribulation(c, rng));
    }
  } else {
    shiftHeartDemonHaze(c, 4 + c.realm, "failed breakthrough");
    const backlash = (c.realm + 1) * 0.04;
    msgs.push("✗ The breakthrough fails; qi-deviation tears through your meridians.");
    if (rng.random() < backlash && rng.random() > (c.luck + c.soul) / 500.0) {
      c.alive = false; c.causeOfDeath = `qi deviation while assaulting ${next[0]}`;
      msgs.push("☠ The backlash is too violent. Your soul scatters. You die.");
      note(c, "Died from a failed breakthrough.");
    } else {
      c.hp = Math.max(1, c.hp - c.maxHp * rng.uniform(0.3, 0.7));
      c.stage = Math.max(0, c.stage - 1);
    shiftHeartDemonHaze(c, 6, "heart demon attack");
      if (c.realm >= 4 && rng.random() < backlash) pushAll(msgs, inflictDaoScar(c, "meridian_tear"));
      msgs.push("You survive, gravely wounded, and slip back a stage.");
    }
  }
  return msgs;
}

function heartDemon(c, rng) {
  if (c.karma >= -30 && (c.heartDemonHaze || 0) < 25) return [];
  const peril = Math.min(0.6, Math.max(0, -c.karma - 30) / 220 + (c.heartDemonHaze || 0) / 150);
  const ward = daoHeartWard(c);
  const msgs = ["", "👁 A heart demon rises from your karma to devour your dao heart..."];
  if (rng.random() < peril - ward) {
    c.hp = Math.max(1.0, c.hp - c.maxHp * rng.uniform(0.3, 0.6));
    c.stage = Math.max(0, c.stage - 1);
    c.daoHeart = Math.max(0, (c.daoHeart || 0) - rng.randint(2, 5));   // the demon scars your resolve
    msgs.push("   The inner demon savages your mind; you slip a stage, shaken, your dao heart cracked.");
  } else {
    c.daoHeart = clamp((c.daoHeart || 0) + rng.randint(2, 4), 0, 100);  // adversity tempers resolve
    msgs.push("   Your dao heart holds firm and the demon dissolves — your resolve hardens for the trial.");
  }
  return msgs;
}

/* Dao Heart (道心): a cultivator's resolve — the will that holds the soul whole
 * against heart demons, illusion and temptation. It is tempered by stilling the
 * heart in meditation and by surviving the demons it wards against. */
export const DAO_HEART_MAX = 100;
export function daoHeartLabel(v) {
  v = v || 0;
  if (v < 12) return "Unsteady";
  if (v < 28) return "Settling";
  if (v < 45) return "Steady";
  if (v < 64) return "Tempered";
  if (v < 82) return "Unshakable";
  return "Diamond Heart";
}
// Defense a heart demon (and like ordeals) must overcome.
export const daoHeartWard = c =>
  (c.daoHeart || 0) / 170.0 + c.soul / 320.0 + (c.daos || []).length * 0.035 + c.comprehension / 600.0;
// In battle, resolve lets you shrug off mind-afflictions (stun/weaken) — steadied
// by your dao heart and the strength of your spiritual sense (soul).
export const mentalResist = c => clamp((c.daoHeart || 0) / 240.0 + c.soul / 480.0, 0, 0.6);

// Temper the Dao Heart through stillness — diminishing returns as it deepens,
// quicker for the soul-keen and the serene.
export function stillHeart(c, rng) {
  if (!c.alive) return ["You are dead."];
  if (c.daoHeart == null) c.daoHeart = 10;
  const room = DAO_HEART_MAX - c.daoHeart;
  if (room <= 0) return ["Your dao heart is already a flawless diamond — nothing more can be added by stillness alone."];
  const gain = Math.max(1, Math.round((1.6 + c.soul / 50 + c.comprehension / 80) * (0.4 + room / DAO_HEART_MAX) * rng.uniform(0.8, 1.2)));
  c.daoHeart = clamp(c.daoHeart + gain, 0, DAO_HEART_MAX);
  if (typeof c.happiness === "number") c.happiness = clamp(c.happiness + 2, 0, 100);
  const flash = rng.random() < 0.12 + c.comprehension / 1200
    ? "  In the silence the world falls away, and for a heartbeat you simply are." : "";
  const lines = [`You sit in stillness and temper your dao heart. (+${gain} — ${daoHeartLabel(c.daoHeart)})`];
  if (flash) lines.push(flash);
  return lines;
}

function tribulation(c, rng) {
  const msgs = ["", "⚡ The sky darkens. Tribulation clouds gather above you. ⚡"];
  const waves = Math.min(9, c.realm);
  let survived = 0;
  const karmaFactor = 1.0 + clamp(c.karma / 400.0, -0.30, 0.30);
  const merit = meritTier(c);
  const bm = birthModifiers(c);
  const fury = tribulationStanceEffect(c).tribPowerMult * clamp(1 - (activeEpithetBoon(c).tribSoften || 0) - (activeOmen(c)?.tribSoften || 0) - (bm.tribSoften || 0), 0.5, 1.45) *
    (merit === "halo" ? 0.9 : merit === "karma_fire" ? 1.12 : 1);
  const defense = power(c) * (1 + c.constitution / 80.0 + c.soul / 110.0) * karmaFactor;
  for (let w = 1; w <= waves; w++) {
    const bolt = basePower(c) * rng.uniform(0.7, 1.35) * (1 + w * 0.10) * fury;
    if (bolt <= defense * rng.uniform(0.85, 1.3)) {
      survived++; msgs.push(`   Wave ${w}/${waves}: you endure the heavenly fire.`);
    } else {
      const dmg = c.maxHp * rng.uniform(0.18, 0.42);
      c.hp -= dmg;
      msgs.push(`   Wave ${w}/${waves}: lightning sears you (${Math.floor(dmg)} dmg).`);
      if (c.hp <= 0) {
        if (rng.random() < c.luck / 350.0 + (bm.deathSaveBonus || 0)) { c.hp = c.maxHp * 0.1; msgs.push("   ...a hidden reserve of fortune drags you back from death!"); }
        else {
          c.alive = false; c.causeOfDeath = `struck down by the ${realmName(c)} tribulation`;
          msgs.push("   ☠ The final bolt scatters your soul. The tribulation claims you.");
          note(c, "Died crossing the Heavenly Tribulation.");
          pushAll(msgs, consumeTribulationStance(c, false, rng));
          return msgs;
        }
      }
    }
  }
  c.hp = Math.max(c.hp, c.maxHp * 0.2);
  if (survived <= waves / 2) pushAll(msgs, inflictDaoScar(c, "dao_fissure"));
  pushAll(msgs, consumeTribulationStance(c, true, rng));
  if (merit === "karma_fire") c.karmicAttackResonance = 0.15;
  msgs.push(`⚡ You weathered ${survived}/${waves} waves. The clouds disperse. ⚡`, "");
  return msgs;
}

function pushAll(arr, more) { for (const m of more) arr.push(m); }

/* ------------------------------ combat ----------------------------------- */
const BEAST_FOES = ["Iron-Fang Wolf","Rock-Shell Tortoise","Cloud Leopard","Venom Spirit Serpent","Crimson Ape","Ghost-Faced Spider","Flame Mane Lion","Abyssal Eel","Thunder Roc","Nine-Tailed Fox Spirit"];
const ROGUE_FOES = ["Masked Rogue Cultivator","Demonic Sect Outrider","Bandit Qi-user","Rival Sect Disciple","Fallen Immortal's Puppet","Corpse Refiner"];

function enemyFor(c, rng) {
  const kind = rng.random() < 0.6 ? "beast" : "rogue";
  const name = rng.choice(kind === "beast" ? BEAST_FOES : ROGUE_FOES);
  const factor = rng.choices([0.5, 0.8, 1.0, 1.3, 1.8], [28, 34, 22, 11, 5]);
  const pw = Math.max(5.0, basePower(c) * factor * rng.uniform(0.85, 1.15));
  const reward = Math.floor((c.realm + 1) * factor * rng.randint(2, 8));
  return [name, pw, reward, kind];
}

export function fight(c, rng, enemy, opponent = null) {
  if (!enemy) enemy = enemyFor(c, rng);
  let [name, ePower, reward, kind] = enemy;
  if (kind === undefined) kind = "rogue";
  const msgs = [`⚔ A ${name} bars your path! (foe power ≈ ${Math.floor(ePower)}, you ≈ ${Math.floor(power(c))})`];
  if (beastPower(c) > 0) msgs.push(`  Your spirit beast ${c.beast.name} bares its fangs at your side.`);

  if (ePower > power(c) * 1.45) {
    const flee = 0.45 + c.luck / 250.0 + c.soul / 400.0;
    if (rng.random() < flee) {
      msgs.push("  Sensing a foe far beyond you, you wisely flee. (no spoils, but you live)", ...checkVowIntegrity(c, "flee"));
      return msgs;
    }
    msgs.push("  It is far stronger than you, and you cannot break away!");
  }

  // Fight from a battle pool that scales with your full power — exactly as the
  // interactive battles do — so a high-realm cultivator isn't one-shot by the
  // quick text exchange (persistent maxHp grows only linearly with realm while
  // foe power grows superlinearly). Wounds map back onto real HP at the end.
  const { endurance, agility } = martialStats(c);
  const hpMax = Math.max(c.maxHp, power(c) * 1.9 * (1 + D.bodyRealmAt(c.bodyRealm || 0)[4]) * (1 + endurance / 1000));
  let hp = hpMax * clamp(c.hp / Math.max(1, c.maxHp), 0.05, 1);
  const foe = opponent && martialStats(opponent, true);
  const foeStamina = foe ? (1 + foe.endurance / 1000) * (1 + D.bodyRealmAt(opponent.bodyRealm)[4]) : 1;
  let eHp = ePower * 1.2 * foeStamina, rounds = 0;
  while (hp > 0 && eHp > 0 && rounds < 30) {
    rounds++;
    const crit = rng.random() < (c.luck / 400.0 + 0.05);
    const atk = power(c) * rng.uniform(0.30, 0.46) * (crit ? 2.0 : 1.0);
    if (foe && rng.random() < foe.agility / 360) msgs.push(`  ${name} sidesteps your strike.`);
    else {
      eHp -= atk;
      if (crit) msgs.push(`  ✦ Critical! You hit for ${Math.floor(atk)}.`);
    }
    if (eHp <= 0) break;
    if (rng.random() < agility / 360) { msgs.push("  You flow aside, untouched."); continue; }
    hp -= ePower * rng.uniform(0.09, 0.17);
    if (hp > 0 && hp < hpMax * 0.25 && c.healingPills > 0) {
      c.healingPills -= 1; consumePillGrade(c, "heal"); hp = Math.min(hpMax, hp + hpMax * 0.5);
      msgs.push("  You gulp a Spirit Healing Pill mid-battle and rally.");
    }
  }

  if (hp > 0 && eHp <= 0) {
    if (opponent && c.world?.npcs?.includes(opponent)) slayWorldNpc(c, opponent, rng);
    c.spiritStones += reward; c.reputation += 1; c.hp = Math.max(1.0, c.maxHp * (hp / hpMax));
    msgs.push(`  You slay the ${name}! (+${reward} spirit stones)`);
    if (kind === "rogue" && (name.includes("Demonic") || name.includes("Corpse") || name.includes("Bandit") || rng.random() < 0.5)) c.karma += 2;
    // Fortune turns up spoils; spiritual sense (soul) sniffs out what's hidden.
    if (rng.random() < 0.14 + c.luck / 500.0 + c.soul / 900.0) pushAll(msgs, loot(c, rng));
    if (kind === "beast" && c.beast === null) pushAll(msgs, tryTame(c, name, ePower, rng));
  } else if (hp <= 0) {
    if (rng.random() < c.luck / 300.0) { c.hp = c.maxHp * 0.15; msgs.push("  At death's door, blind luck lets you escape with your life!"); }
    else {
      c.alive = false; c.causeOfDeath = `slain by a ${name}`; c.hp = 0;
      msgs.push(`  ☠ The ${name} strikes you down. Your journey ends here.`);
      note(c, `Killed by a ${name}.`);
    }
  } else {
    c.hp = Math.max(1.0, c.maxHp * (hp / hpMax));
    msgs.push("  Neither can fell the other; you disengage, breathing hard.");
  }
  recomputeMaxHp(c);
  return msgs;
}

function loot(c, rng) {
  // Fortune shifts the find toward the richer end of the table — a treasure where
  // a luckless cultivator would turn up only a herb or a pill.
  const roll = rng.random() - (c.luck || 0) / 700.0;
  if (roll < 0.22) return acquireArtifact(c, randomArtifact(c, rng));
  if (roll < 0.5) { const n = rng.randint(2, 5); c.herbs += n; return [`  You gather ${n} spirit herbs from the corpse's lair.`]; }
  if (roll < 0.75) { c.pills += 1; return ["  You loot a Qi-Gathering Pill."]; }
  c.inventory.push("Spirit Jade Shard"); return ["  You loot a shard of spirit jade."];
}

/* ---------------------------- adventures --------------------------------- */
function evSpiritHerb(c, rng) {
  if (rng.random() < 0.5 + c.luck / 400.0) {
    const herbs = rng.randint(2, 5) + c.realm, stones = rng.randint(1, 3) * (c.realm + 1);
    c.herbs += herbs; c.spiritStones += stones;
    return [`You find a patch of spirit herbs and harvest a full basket. (+${herbs} herbs, +${stones} stones)`];
  }
  return ["You spot a spirit herb, but a beast got there first. Nothing gained."];
}
function evRuin(c, rng) {
  const msgs = ["You stumble on the entrance to an ancient ruin, qi humming within."];
  const omen = c.intel?.realmOmen;
  if (omen) {
    c.intel.realmOmen = null;
    c.herbs += 3;
    const guardian = omen.guardian ? ` of ${omen.guardian}` : "";
    msgs.push(`The Pavilion's omen guides you past the wards${guardian} to a cache of herbs.`);
  }
  const ally = c.favorAid?.delve;
  if (ally) {
    delete c.favorAid.delve;
    msgs.push(`${ally.name} guides you through the ruin.`);
  }
  if (rng.random() < 0.45 + c.luck / 300.0 + (omen ? 0.15 : 0) + (ally ? 0.1 : 0) || disarmRuinHazard(c, rng)) {
    const roll = rng.random();
    const methodDrop = roll < 0.25 && rng.random() < 0.45 ? rollMethodDrop(c, rng, 2, 5, regionElement(c)) : null;
    if (methodDrop) {
      msgs.push("  Sealed in a jade coffer, a breathing scripture survives the ages:");
      pushAll(msgs, learnCultivationMethod(c, methodDrop, "ancient ruin"));
    } else if (roll < 0.25) {
      const unknown = Object.keys(D.TECHNIQUES).filter(k => !c.techniques.includes(k));
      if (unknown.length) {
        const tech = rng.choice(unknown);
        c.techniques.push(tech); msgs.push(`  In a jade slip you find: ${D.TECHNIQUES[tech][0]}! (${D.TECHNIQUES[tech][4]})`);
      } else {
        const gain = rng.randint(10, 30) * (c.realm + 1); c.spiritStones += gain;
        msgs.push(`  The jade slips hold only arts you have long mastered — but a cache of stones beside them is yours. (+${gain})`);
      }
    } else if (roll < 0.45) {
      pushAll(msgs, acquireArtifact(c, randomArtifact(c, rng, null, { element: regionElement(c) })));
    } else if (roll < 0.75) {
      const gain = rng.randint(10, 40) * (c.realm + 1); c.spiritStones += gain; msgs.push(`  A cache of spirit stones! (+${gain})`);
    } else {
      c.pills += rng.randint(1, 3); c.herbs += rng.randint(2, 6); msgs.push("  A dusty pill bottle and a bundle of dried herbs, still potent.");
    }
    pushAll(msgs, satisfyEnlightenment(c, 8));
  } else { msgs.push("  ...but it is a guardian's lair. "); pushAll(msgs, fight(c, rng)); }
  return msgs;
}
function evMaster(c, rng) {
  if (c.realm <= 2 && rng.random() < 0.4 + c.charm / 400.0) {
    const boost = rng.randint(4, 10); c.comprehension = Math.min(160, c.comprehension + boost); c.reputation += 5;
    return [`A wandering senior takes a liking to you and imparts pointers.`];
  }
  return ["A reclusive senior eyes you, then walks on without a word."];
}
function evRobbery(c, rng) {
  if (c.spiritStones > 0 && rng.random() > c.luck / 250.0) {
    const lost = Math.max(1, Math.floor(c.spiritStones * rng.uniform(0.2, 0.6))); c.spiritStones -= lost;
    return [`Bandits ambush you on the road and rob you of ${lost} spirit stones.`];
  }
  return ["Bandits move to ambush you — but think better of it and flee."];
}
function evAuction(c, rng) {
  const cost = 60 * (c.realm + 1);
  if (rng.random() < 0.3 && c.spiritStones >= cost) {
    c.spiritStones -= cost;
    return [`A treasure auction! You win the bidding for ${cost} stones.`].concat(acquireArtifact(c, randomArtifact(c, rng)));
  }
  if (c.spiritStones >= 20) {
    if (rng.random() < 0.5 + c.luck / 500.0) { c.spiritStones -= 20; c.pills += 2; c.herbs += rng.randint(1, 4); return ["At a night market you buy pills and herbs cheap. (-20 stones)"]; }
    return ["The night market's prices are robbery. You buy nothing."];
  }
  return ["You pass a bustling cultivator market but cannot afford a thing."];
}
function evInsight(c, rng) {
  if (rng.random() < 0.4 + c.comprehension / 400.0) {
    if (!canCultivateQi(c).ok) { c.comprehension = Math.min(160, c.comprehension + 1); return ["Watching a waterfall, you grasp a sliver of the dao — but with no breathing method to draw it in, it settles only as insight. (+1 Comprehension)"]; }
    c.qi += qiToNext(c) * rng.uniform(0.2, 0.6); return ["Watching a waterfall, you grasp a sliver of the dao. Your qi surges."];
  }
  return ["You meditate by a waterfall, but enlightenment does not come today."];
}
function evNothing(c, rng) {
  const flavour = rng.choice([
    "You travel for days through quiet mountains. Nothing of note occurs.",
    "Rain keeps you sheltered in a cave; you cultivate a little.",
    "You trade rumours with travellers at a roadside inn.",
    "A flock of spirit cranes passes overhead, and is gone.",
  ]);
  c.qi += cultivationSpeed(c) * 0.5; return [flavour];
}
const ADVENTURES = [[evSpiritHerb,18],[evRuin,12],[evMaster,8],[evRobbery,12],[evAuction,10],[evInsight,12],[(c,rng)=>["You are set upon in the wilds!"].concat(fight(c,rng)),16],[evNothing,12]];

export function adventure(c, rng) {
  if (!c.alive) return ["You are dead."];
  const ev = rng.choices(ADVENTURES.map(a => a[0]), ADVENTURES.map(a => a[1]));
  const msgs = ev(c, rng);
  return msgs;
}

/* ----------------------------- artifacts --------------------------------- */
function gradeForRealm(c, rng) {
  let base = Math.min(D.ARTIFACT_GRADES.length - 1, Math.floor(c.realm / 2));
  const roll = rng.random() + c.luck / 450.0;   // fortune meaningfully lifts a treasure's grade
  if (roll > 1.15) base += 2; else if (roll > 0.9) base += 1;
  return D.ARTIFACT_GRADES[Math.min(base, D.ARTIFACT_GRADES.length - 1)];
}
export const regionElement = c => D.REGION_ELEMENT[c.region] || null;
// The distinct elements that treasures actually carry — used to theme drops.
export const TREASURE_ELEMENTS = [...new Set(Object.values(D.ARTIFACT_ELEMENT))];
// Pick a treasure key. `opts` may theme the drop: { element, slot, set }.
// Grade-appropriateness wins over theme — we relax the theme at the target grade
// before ever dropping to a lower grade, so drops still scale with your realm.
export function randomArtifact(c, rng, grade, opts = {}) {
  grade = grade || gradeForRealm(c, rng);
  const { element = null, slot = null, set = null } = opts;
  const gi = D.ARTIFACT_GRADE_RANK[grade], nG = D.ARTIFACT_GRADES.length;
  const ok = (a, el, sl, st) =>
    (!st || D.SET_OF_ARTIFACT[a[0]] === st) &&
    (!sl || a[2] === sl) &&
    (!el || D.artifactElement(a[0]) === el);
  const at = (g, el, sl, st) => D.ARTIFACTS.filter(a => a[3] === D.ARTIFACT_GRADES[g] && ok(a, el, sl, st));
  // 1) Full theme at the target grade, relaxing set then slot (keep element).
  for (const t of [[element, slot, set], [element, slot, null], [element, null, null]]) {
    const pool = at(gi, t[0], t[1], t[2]); if (pool.length) return rng.choice(pool)[0];
  }
  // 2) The requested element matters most — find it at the nearest grade
  //    (search down from target first, so drops stay realm-appropriate, then up).
  if (element) {
    for (let g = gi - 1; g >= 0; g--) { const p = at(g, element, null, null); if (p.length) return rng.choice(p)[0]; }
    for (let g = gi + 1; g < nG; g++) { const p = at(g, element, null, null); if (p.length) return rng.choice(p)[0]; }
  }
  // 3) No themed match anywhere: grade ladder (honouring slot when given).
  for (let g = gi; g >= 0; g--) {
    let pool = slot ? at(g, null, slot, null) : [];
    if (!pool.length) pool = at(g, null, null, null);
    if (pool.length) return rng.choice(pool)[0];
  }
  return D.ARTIFACTS[0][0];
}
// A rough power score for a treasure's effects — used to break ties within a
// grade and to decide whether a new find beats what's already in its slot.
function scoreEffects(e) {
  return (e.atk || 0) * 1.0 + (e.def || 0) * 1.2 + (e.hp || 0) * 0.4 + (e.dodge || 0) * 1.5
    + (e.crit || 0) * 1.5 + (e.life || 0) * 1.0 + (e.qi || 0) * 0.6 + (e.qiMax || 0) * 0.3;
}
export const artifactScore = key => scoreEffects(D.artifactEffects(key));
// Score including a character's refinement on that treasure.
export const effectiveScore = (c, key) => scoreEffects(effectiveEffects(c, key));
function artifactBetter(c, a, b) {
  const ga = D.ARTIFACT_GRADE_RANK[D.artifactGrade(a)], gb = D.ARTIFACT_GRADE_RANK[D.artifactGrade(b)];
  if (ga !== gb) return ga > gb;
  // The item already in the slot keeps any refinement it has earned.
  return artifactScore(a) > effectiveScore(c, b);
}
export function acquireArtifact(c, key, autoEquip = true) {
  const art = artifactMeta(c, key); if (!art) return [];
  ensureEquipment(c);
  // You hold at most one of each treasure (refinement, equipping and selling all
  // assume it) — a duplicate find is traded away for spirit stones on the spot.
  if (c.artifacts.includes(key)) {
    const v = sellTreasureValue(c, key);
    c.spiritStones += v;
    return [`  You find another ${art[1]}, but one already serves you — you trade it away for ${v} stones.`];
  }
  c.artifacts.push(key);
  const slot = artifactMeta(c, key)?.[2], slotInfo = D.EQUIP_SLOT_BY_KEY[slot];
  const msgs = [`  You obtain a treasure: ${art[1]} (${artifactMeta(c, key)?.[3]} ${slotInfo ? slotInfo[1].toLowerCase() : "treasure"})!`];
  const current = c.equipment[slot];
  if (autoEquip && (!current || artifactBetter(c, key, current))) {
    c.equipment[slot] = key; syncEquippedArtifact(c);
    msgs.push(`  You equip the ${art[1]} in your ${slotInfo ? slotInfo[1] : "treasure"} slot.`);
    note(c, `Equipped the ${art[1]} (${artifactMeta(c, key)?.[3]} grade).`);
  }
  return msgs;
}
export function equipArtifact(c, key) {
  if (!artifactMeta(c, key) || !c.artifacts.includes(key)) return ["You do not possess that treasure."];
  ensureEquipment(c);
  const slot = artifactMeta(c, key)?.[2], slotInfo = D.EQUIP_SLOT_BY_KEY[slot];
  if (c.equipment[slot] === key) {     // tapping the equipped item unbinds it
    delete c.equipment[slot]; syncEquippedArtifact(c);
    return [`You unbind the ${artifactMeta(c, key)[1]}.`];
  }
  c.equipment[slot] = key; syncEquippedArtifact(c);
  return [`You equip the ${artifactMeta(c, key)[1]} (${artifactMeta(c, key)?.[3]}) in your ${slotInfo ? slotInfo[1] : "treasure"} slot.`];
}
export function unequipArtifact(c, slot) {
  ensureEquipment(c);
  if (!c.equipment[slot]) return [];
  const key = c.equipment[slot]; delete c.equipment[slot]; syncEquippedArtifact(c);
  return [`You unbind the ${artifactMeta(c, key)[1]}.`];
}
export const isEquipped = (c, key) => equippedKeys(c).includes(key);
// A short, human-readable list of a treasure's effects, e.g. "+30% power, +5% qi".
const EFFECT_LABELS = {
  atk: "% power", qi: "% qi", def: "% defense", hp: "% battle HP",
  dodge: "% dodge", crit: "% crit", life: "% lifesteal", qiMax: "% max qi",
};
// Render an effects object as "+30% power, +5% qi".
export function effectsText(e) {
  const parts = [];
  for (const k of ["atk", "def", "hp", "dodge", "crit", "life", "qi", "qiMax"]) {
    if (e[k]) parts.push(`+${Math.round(e[k] * 100)}${EFFECT_LABELS[k]}`);
  }
  return parts.join(", ") || "no bonuses";
}
// Effect text. Pass a character to fold in its refinement of the treasure;
// omit it (e.g. market preview of an unowned item) for base effects.
export function artifactEffectText(key, c = null) {
  return effectsText(c ? effectiveEffects(c, key) : D.artifactEffects(key));
}
// Active-set lines for display, e.g. "Samsara Immortal Dao (2/3): +10% qi, +8% max qi".
export function setBonusLines(c) {
  return activeSets(c).map(({ set, have, tier }) =>
    `${set.name} (${have}/${set.members.length}): ${effectsText(set.bonuses[tier])}`);
}
export function describeArtifact(key, c = null) {
  if (!artifactMeta(c, key)) return "Unknown treasure.";
  const slot = D.EQUIP_SLOT_BY_KEY[artifactMeta(c, key)?.[2]];
  return `${artifactMeta(c, key)[1]} (${artifactMeta(c, key)?.[3]} ${slot ? slot[1] : ""}) — ${artifactEffectText(key, c)}`;
}
// One-line loadout summary for the profile, e.g. "3/6 slots · Azure Flying Sword, …".
export function equipmentSummary(c) {
  ensureEquipment(c);
  const keys = D.EQUIP_SLOT_KEYS.map(s => c.equipment[s]).filter(Boolean);
  if (!keys.length) return "(none equipped)";
  return `${keys.length}/${D.EQUIP_SLOT_KEYS.length} slots · ` + keys.map(k => artifactMeta(c, k)[1]).join(", ");
}

/* ------------------------------ beasts ----------------------------------- */
function beastName(species, rng) {
  const p = ["Little","Old","Snowy","Ember","Shadow","Jade","Storm","Cloud","Ink","Gold"];
  return `${rng.choice(p)} ${species.split(" ").slice(-1)[0]}`;
}
function tameChance(c, beastPow, rng) {
  if (c.beast !== null) return 0.0;
  const ratio = power(c) / Math.max(1.0, beastPow);
  let base = 0.20 + c.soul / 400.0 + c.charm / 500.0 + Math.min(0.3, (ratio - 1) * 0.15) + (birthModifiers(c).beastTameBonus || 0);
  if (c.sectKey === "spiritbeast") base += 0.20;
  if (c._kindBeast) base += 0.20;
  return clamp(base, 0.02, 0.92);
}
export function tryTame(c, species, beastPow, rng) {
  if (c.beast !== null) return [];
  if (rng.random() < tameChance(c, beastPow, rng)) {
    c.beast = normalizeBeast({ name: beastName(species, rng), species, baseSpecies: species, element: D.beastElement(species), power: beastPow * rng.uniform(0.6, 0.9), bond: 50, rank: 1, exp: 0, fedThisYear: 0, trait: rollBeastTrait(rng), alive: true });
    const el = c.beast.element ? ` Its nature runs to ${c.beast.element}.` : "";
    note(c, `Tamed a ${species} as a spirit beast companion.`);
    return [`  ✦ You subdue the ${species} and bind it as a spirit beast companion! (${c.beast.name}, ${beastTier(c.beast)})${el}`];
  }
  return ["  The beast breaks free and flees before you can bind it."];
}
export function beastGrow(c, rng) {
  const b = c.beast; if (!b || !b.alive) return;
  normalizeBeast(b);
  b.fedThisYear = 0;
  const dilation = grottoBonus(c).dilation;
  b.power *= 1 + (rng.uniform(1.0, 1.03) - 1) * dilation;
  if ((c.grotto?.tier || 0) >= 1) b.bond = clamp((b.bond || 0) + Math.round(1.5 * c.grotto.tier), 0, 100);
  // higher-ranked beasts pace closer to their master's strength.
  const target = power(c) * (0.45 + 0.09 * (b.rank || 1));
  if (b.power < target) b.power += (target - b.power) * 0.06;
  // a year fighting and roaming at your side earns a little experience.
  b.exp = (b.exp || 0) + Math.floor(dilation * (1 + Math.floor((b.bond || 50) / 40)));
}

export const beastAdvanceReady = c => {
  const b = c.beast; if (!b || !b.alive) return false; normalizeBeast(b);
  return (b.rank || 1) < 5 && b.exp >= D.BEAST_EXP_REQ[b.rank || 1] && b.bond >= 55;
};

// Feed your beast (free care; capped per year). Herbs give steady growth; a pill
// gives a richer boost. Raises power, bond and experience toward its next rank.
export function feedBeast(c, rng, usePill = false) {
  const b = c.beast; if (!b || !b.alive) return ["You have no spirit beast to feed."];
  normalizeBeast(b);
  if (b.fedThisYear >= 3) return [`${b.name} is sated for now — it will take more food next year.`];
  const devoted = (beastTraitOf(b) === "devoted" ? 1.5 : 1) * (1 + (birthModifiers(c).beastTameBonus || 0));   // a devoted beast or beast-whisperer bonds faster
  if (usePill) {
    if (c.pills <= 0) return ["You have no pills to feed it."];
    c.pills -= 1; b.exp += 28; b.bond = clamp(b.bond + 12 * devoted, 0, 100); b.power *= 1.04; b.fedThisYear += 1;
    return [`You feed ${b.name} a spirit pill. Its eyes blaze; it grows visibly stronger and nuzzles you. (bond ${Math.round(b.bond)}/100)`];
  }
  if (c.herbs < 2) return ["You need at least 2 spirit herbs to feed your beast."];
  c.herbs -= 2; b.exp += 10; b.bond = clamp(b.bond + 5 * devoted, 0, 100); b.power += power(c) * 0.012; b.fedThisYear += 1;
  return [`You feed ${b.name} a bundle of spirit herbs. It chuffs contentedly. (bond ${Math.round(b.bond)}/100, exp ${b.exp}/${D.BEAST_EXP_REQ[b.rank] || "—"})`];
}

// Evolve the beast to its next rank — a dramatic surge in power and a new form.
export function advanceBeast(c, rng) {
  const b = c.beast; if (!b || !b.alive) return ["You have no spirit beast."];
  normalizeBeast(b);
  if ((b.rank || 1) >= 5) return [`${b.name} has reached the Mythic Beast pinnacle; it can rise no further.`];
  if (b.exp < D.BEAST_EXP_REQ[b.rank]) return [`${b.name} is not ready to evolve — keep feeding it and fighting at its side. (exp ${b.exp}/${D.BEAST_EXP_REQ[b.rank]})`];
  if (b.bond < 55) return [`Your bond with ${b.name} is too shallow for it to entrust you with its breakthrough. (bond ${Math.round(b.bond)}/100, need 55)`];
  b.exp -= D.BEAST_EXP_REQ[b.rank];
  b.rank += 1;
  b.species = D.beastEvolvedName(b.baseSpecies, b.rank);
  b.power *= 1.3 + 0.05 * b.rank;
  b.bond = clamp(b.bond - 10, 0, 100);
  note(c, `${b.name} evolved into ${b.species} (${D.beastRankName(b.rank)}).`);
  return [`✦ ${b.name} threshes in a cocoon of spirit-light and emerges transformed — now a ${b.species}, a ${D.beastRankName(b.rank)}! Its power surges.`];
}

/* ------------------------------ alchemy ---------------------------------- */
export function alchemySuccess(c, recipe) {
  return alchemyChance(c, recipe[3]);
}
export function alchemyAssistBonus(c, includeCauldronFull = false) {
  const cauldron = D.CAULDRON_BY_TIER[c.cauldronTier];
  const cauldronBonus = cauldron ? cauldron.alchBonus * (includeCauldronFull ? 1 : 0.5) : 0;
  const beeBonus = c.spiritInsects?.some(i => i.key === "jade_bees") ? 0.04 : 0;
  const av = activeSoulAvatar(c);
  const avatarAlchBonus = av?.key === "alchemy_vessel" ? 0.03 * av.tier : 0;
  return (activeFlame(c)?.alchemyBonus || 0) + (activeEpithetBoon(c).alchemy || 0)
    + celestialModifier(c, "alchemyBonus") + cauldronBonus + beeBonus + avatarAlchBonus + (birthModifiers(c).alchemyBonus || 0);
}
function alchemyChance(c, baseChance, includeCauldronFull = false) {
  return clamp(baseChance + (c.soul + c.comprehension) / 600.0 + c.alchemySkill * 0.006 + abodeAlchemyBonus(c)
    + alchemyAssistBonus(c, includeCauldronFull), 0.05, 0.97);
}
export function refine(c, rng, recipeKey) {
  const recipe = D.PILL_BY_KEY[recipeKey]; if (!recipe) return ["No such recipe."];
  const [key, name, cost] = recipe;
  if (c.herbs < cost) return [`You need ${cost} spirit herbs to attempt ${name}; you have ${c.herbs}.`];
  c.herbs -= cost;
  const chance = alchemySuccess(c, recipe);
  const msgs = [`You light the pill furnace and refine ${name}... [${Math.floor(chance * 100)}% success]`];
  if (rng.random() <= chance) { c.alchemySkill += 1; pushAll(msgs, applyPill(c, key, rng)); }
  else { const salvage = Math.floor(cost / 3); c.herbs += salvage; c.alchemySkill += 1; msgs.push(`  The furnace erupts and the batch is ruined. (salvaged ${salvage} herbs)`); }
  return msgs;
}
// Apply a pill's effect, scaled by a quality multiplier (1 = ordinary).
function consumePillGrade(c, key) {
  addPillToxicity(c, c.pillGrades?.[key]?.shift() || "normal");
}
const PILL_STOCK_FIELD = { qi: "pills", heal: "healingPills", breakthrough: "breakthroughPills" };
export function consumePill(c, key = "qi") {
  const field = PILL_STOCK_FIELD[key];
  if (!field || !((c?.[field] || 0) > 0)) return false;
  c[field] -= 1;
  consumePillGrade(c, key);
  return true;
}

export function grantPill(c, key, rng, mult = 1, source = "refine") {
  const quality = mult >= 2.2 ? "flawless" : mult >= 1.4 ? "fine" : mult < 1 ? "crude" : "normal";
  const stockField = { qi: "pills", heal: "healingPills", breakthrough: "breakthroughPills" }[key];
  if (!stockField || quality === "flawless") addPillToxicity(c, quality);
  if (stockField && quality !== "flawless") {
    const grades = (c.pillGrades ||= {})[key] ||= [];
    grades.length = Math.min(grades.length, c[stockField]);
    while (grades.length < c[stockField]) grades.push("normal");
  }
  const name = D.PILL_BY_KEY[key][1];
  const scale = n => Math.max(1, Math.round(n * mult));
  const stocked = n => {
    const grades = (c.pillGrades ||= {})[key] ||= [];
    while (grades.length < c[stockField] - n) grades.push("normal");
    for (let i = 0; i < n; i++) grades.push(quality === "flawless" ? "fine" : quality);
    return `  ${source === "buy" ? "Added" : "You refine"} ${n} ${name}${n === 1 ? "" : "s"}${source === "buy" ? " to your satchel" : ""}.`;
  };
  if (key === "qi") { const n = source === "buy" ? 1 : scale(rng.randint(1, 2)); c.pills += n; return [stocked(n)]; }
  if (key === "heal") { const n = source === "buy" ? 1 : scale(rng.randint(1, 2)); c.healingPills += n; return [stocked(n)]; }
  if (key === "breakthrough") { const n = scale(1); c.breakthroughPills += n; return [stocked(n), "Save it for a breakthrough."]; }
  if (key === "body") { const g = scale(rng.randint(1, 3)); c.constitution = Math.min(160, c.constitution + g); recomputeMaxHp(c); return [`  The ${name} tempers your body.`]; }
  if (key === "soul") { const g = scale(rng.randint(1, 3)); c.soul = Math.min(160, c.soul + g); return [`  The ${name} refines your spirit.`]; }
  if (key === "comprehension") { const g = scale(rng.randint(1, 3)); c.comprehension = Math.min(160, c.comprehension + g); return [`  The ${name} clears your mind.`]; }
  if (key === "charm") { const g = scale(rng.randint(1, 3)); c.charm = Math.min(160, c.charm + g); return [`  The ${name} refines your features.`]; }
  if (key === "fortune") { const g = scale(rng.randint(1, 2)); c.luck = Math.min(160, c.luck + g); return [`  The ${name} stirs the threads of fate.`]; }
  if (key === "daoheart") { const g = scale(rng.randint(2, 4)); c.daoHeart = clamp((c.daoHeart || 0) + g, 0, DAO_HEART_MAX); return [`  The ${name} stills your heart. (+${g} Dao Heart — ${daoHeartLabel(c.daoHeart)})`]; }
  if (key === "longevity") { const g = Math.round((Math.floor(c.maxAge * rng.uniform(0.05, 0.11)) + 20) * mult); c.longevityBonus = (c.longevityBonus || 0) + g; recomputeMaxAge(c); note(c, `${source === "buy" ? "Bought" : "Refined"} a ${name}, +${g} years of life.`); return [`  ✦ The ${name} adds ${g} years to your lifespan!`]; }
  return ["  Success!"];
}
function applyPill(c, key, rng) { return grantPill(c, key, rng, 1); }

/* ------------------------------ market (坊市) ---------------------------- */
// Prices float with the world era — dear in a Drought, cheap in an Age of Abundance.
export const eraPriceMult = c => D.eraAt(c.era)[7] || 1;
// Prices float with the era AND with where you trade — a remote frontier stall
// charges more than a prosperous heartland city (c.priceMult, set on arrival).
const marketMult = c => {
  const loc = World.currentLoc(c);
  const treaty = c.sectTreaties?.[loc?.controlSect || loc?.sectKey];
  const favor = c.merchantFavor?.[c.location] || 0;
  const sent = regionalSentiment(c).score;
  const sentAdj = sent >= 50 ? 0.06 : sent <= -45 ? -0.08 : 0;
  const biome = World.biomeKeyOf(loc);
  const clanAllianceDisc = D.RIVAL_CLANS.some(h => h.biome === biome && c.clan?.rivalClans?.[h.key]?.status === "marriage_pact") ? 0.05 : 0;
  const discount = clamp(Math.min(0.20, favor * 0.03) + (treaty === "ally" ? 0.08 : 0)
    + (activeEpithetBoon(c).marketDisc || 0) + (activeOmen(c)?.tradeDisc || 0) + sentAdj + clanAllianceDisc + (birthModifiers(c).marketDisc || 0), -0.15, 0.45);
  return (D.eraAt(c.era)[7] || 1) * (c.priceMult || 1) * (1 - discount);
};
const TREASURE_BASE = { Mortal: 25, Spirit: 130, Earth: 600, Heaven: 3000, Immortal: 16000 };
export const priceHerbs = (c, n = 5) => Math.max(2, Math.round((c.realm + 1) * 1.6 * n * marketMult(c)));
// Apothecaries charge a premium for the potency a higher realm requires.
export const pillPriceFactor = c => 1.5 + clamp(c.realm || 0, 0, 10) * 0.15;
export const pricePill = (c, key) => Math.round((D.PILL_BY_KEY[key][2] * 8 + 15) * pillPriceFactor(c) * marketMult(c));
export const priceTech = (c, tier) => Math.round([60, 130, 320, 900][tier] * marketMult(c));
export const priceTreasure = (c, key) => Math.round((TREASURE_BASE[artifactMeta(c, key)?.[3]] || 50) * marketMult(c));
// Selling fetches a fraction of the buy price.
export const sellHerbs = (c, n = 5) => Math.max(1, Math.round(priceHerbs(c, n) * 0.45));
// Selling fetches a fraction of the buy price, sweetened by any refinement work.
export const sellTreasureValue = (c, key) => Math.max(1, Math.round(priceTreasure(c, key) * 0.4 * (1 + refineLevel(c, key) * 0.3)));

export function buyPill(c, key, rng) {
  const p = pricePill(c, key);
  if (c.spiritStones < p) return [`You cannot afford the ${D.PILL_BY_KEY[key][1]} (${p} stones).`];
  c.spiritStones -= p;
  return [`You buy a ${D.PILL_BY_KEY[key][1]} for ${p} stones.`].concat(grantPill(c, key, rng, 1, "buy"));
}
export const priceTalisman = (c, key) => Math.round((D.TALISMANS[key].price || 30) * marketMult(c));
export const priceMovement = (c, key) => priceTech(c, D.MOVEMENT_BY_KEY[key][3]);

/* --------------------- movement arts & travel speed (轻功) --------------- *
 * A cultivator's footwork ripens with practice: more road-stages per travel
 * deed, until the strong can leap mountains and fold the road. */
export const MOVE_FULL = 600;   // proficiency points for full mastery of an art
export const moveFraction = (c, key) => Math.min(1, ((c.moveMastery && c.moveMastery[key]) || 0) / MOVE_FULL);
export const moveRankName = frac => frac >= 1 ? "Perfected" : frac >= 0.66 ? "Master" : frac >= 0.33 ? "Adept" : frac > 0 ? "Novice" : "Untrained";
// The road-stages you cover per travel deed (a float). Realm-borne flight and a
// tempered body lend innate swiftness; a mastered movement art does the rest.
export function travelSpeed(c) {
  const r = c.realm || 0, b = c.bodyRealm || 0;
  let s = 1;                                                   // a mortal's plod
  s += r >= 8 ? 3 : r >= 6 ? 2 : r >= 5 ? 1.5 : r >= 3 ? 1 : r >= 2 ? 0.5 : 0;   // qi-borne flight
  s += b >= 4 ? 1 : b >= 2 ? 0.5 : 0;                          // a swift, tempered body
  let art = 0;
  for (const k of (c.movementArts || [])) { const m = D.MOVEMENT_BY_KEY[k]; if (m) art = Math.max(art, m[4] * moveFraction(c, k)); }
  return (s + art) * (1 + (birthModifiers(c).travelBonus || 0));
}
export const hopsPerDeed = c => Math.max(1, Math.floor(travelSpeed(c)));

// Resolve a single leg against the very same route and mastery as the map.
export function journeyLeg(c, id, available) {
  const route = World.path(c, c.location, id);
  if (!route || route.length < 2 || available < 1) return null;
  const pace = hopsPerDeed(c);
  const deeds = Math.min(Math.floor(available), Math.ceil((route.length-1) / pace));
  const hops = Math.min(route.length-1, deeds * pace);
  return { deeds, hops, arriveId: route[hops], left: route.length-1-hops };
}
// Phase 6: the same leg priced by terrain, roads, waterways and movement mode
// (Hexcrawl.planRoute). Same shape as journeyLeg plus the plan and the legs walked.
export function plannedJourneyLeg(c, id, available, opts = {}) {
  const plan = Hexcrawl.planRoute(c, c.location, id, opts);
  const leg = Hexcrawl.advanceAlongPlan(plan, available);
  return leg ? { ...leg, plan } : null;
}
// Deeds a planned route costs from where you stand (falls back to travelDeeds).
export function plannedTravelDeeds(c, toId, opts = {}) {
  const plan = Hexcrawl.planRoute(c, c.location, toId, opts);
  return plan ? Math.max(1, plan.deeds) : travelDeeds(c, toId);
}

export function recoverRelic(c) {
  const site = World.currentLoc(c), relic = site?.relic;
  if (!c.alive || !relic || relic.foundBy || !c.awakened || Math.max(c.realm, c.bodyRealm || 0) < 3)
    return ["The seal remains closed. You need Foundation Establishment or Body Realm 3."];
  relic.foundBy = c.name;
  relic.foundYear = (c.world?.atlas?.years || 0) + (c.world?.year || 0);
  relic.foundLifeId = (c.inheritanceSeed ?? c.name) + "|" + c.name;
  appendRelicOwner(c, site, relic);
  const text = c.name + " recovered the " + D.ARTIFACT_BY_KEY[relic.key][1] + " from " + site.name + ".";
  recordHistory(c, relic.owner, site.id, text);
  appendAnnal(c, { y: c.age, kind: "fortune", text, glyph: "scroll" });
  return [text, ...acquireArtifact(c, relic.key)];
}
// Phase 4: the finder becomes the newest holder in the relic's recorded chain of owners.
function appendRelicOwner(c, site, relic) {
  const atlas = c.world?.atlas;
  const list = atlas?.artifactProvenance;
  if (!Array.isArray(list)) return null;
  const rec = list.find(p => p.id === relic.provenance) || list.find(p => p.kind === "relic" && p.site === site.id && p.key === relic.key);
  if (!rec) return null;
  rec.owners ||= [];
  if (rec.owners.some(o => o.player && o.name === c.name)) return rec;
  const year = (atlas.years || 0) + (c.world.year || 0);
  const last = rec.owners.at(-1);
  if (last && last.to == null) last.to = year;
  rec.owners.push({ figure: null, name: c.name, from: year, to: null, how: "recovered", player: true });
  rec.status = "recovered";
  return rec;
}
// Travel deeds (rounded up) to reach a place, given your speed.
export function travelDeeds(c, toId) { return Math.max(1, Math.ceil(World.travelHops(c, toId) / hopsPerDeed(c))); }
// The art you lean on most — the one giving the greatest effective speed now.
// A trained movement art (轻功) is not only for the road: its light-body skill
// lends real evasion in battle, scaling with the art's tier and your mastery.
export function movementDodge(c) {
  const k = bestMovementArt(c); if (!k) return 0;
  const m = D.MOVEMENT_BY_KEY[k]; if (!m) return 0;
  return clamp((0.02 + m[3] * 0.018) * (0.4 + 0.6 * moveFraction(c, k)), 0, 0.13);
}
export function bestMovementArt(c) {
  let best = null, bs = -1;
  for (const k of (c.movementArts || [])) { const m = D.MOVEMENT_BY_KEY[k]; if (!m) continue; const eff = m[4] * moveFraction(c, k); if (eff > bs) { bs = eff; best = k; } }
  return best;
}
export function buyMovementArt(c, key) {
  const m = D.MOVEMENT_BY_KEY[key]; if (!m) return ["No such art."];
  if ((c.movementArts || []).includes(key)) return [`You already know the ${m[1]}.`];
  const p = priceMovement(c, key);
  if (c.spiritStones < p) return [`You cannot afford the ${m[1]} manual (${p} stones).`];
  c.spiritStones -= p; (c.movementArts = c.movementArts || []).push(key);
  c.moveMastery = c.moveMastery || {};
  c.moveMastery[key] = Math.max(c.moveMastery[key] || 0, Math.round(MOVE_FULL * 0.15));   // a beginner's footing

  note(c, `Learned the ${m[1]} (${m[2]}).`);
  return [`You buy and begin to drill the ${m[1]} (${m[2]}) for ${p} stones. Your footwork quickens. (${m[5]})`];
}
export function trainMovement(c, key, pts) {
  if (!key) return; c.moveMastery = c.moveMastery || {};
  c.moveMastery[key] = Math.min(MOVE_FULL, (c.moveMastery[key] || 0) + Math.max(0, Math.round(pts)));
}
export function buyTalisman(c, key, rng) {
  const t = D.TALISMANS[key]; if (!t) return ["No such talisman."];
  const p = priceTalisman(c, key);
  if (c.spiritStones < p) return [`You cannot afford the ${t.name} (${p} stones).`];
  c.spiritStones -= p; if (!c.talismans) c.talismans = {}; c.talismans[key] = (c.talismans[key] || 0) + 1;
  return [`You buy a ${t.name} for ${p} stones.`];
}
// Inscribe a talisman yourself (a deed): costs herbs; soul & comprehension ease it.
export function inscribeTalisman(c, key, rng, opts = {}) {
  const t = D.TALISMANS[key]; if (!t) return ["No such talisman."];
  if (c.herbs < t.herbs) return [`You need ${t.herbs} spirit herbs to inscribe a ${t.name}; you have ${c.herbs}.`];
  if (!c.talismans) c.talismans = {};
  c.herbs -= t.herbs;
  const bonusC = Number.isFinite(opts.bonusChance) ? clamp(opts.bonusChance, -0.25, 0.35) : 0;
  const bonusS = Number.isFinite(opts.bonusSkill) ? Math.floor(clamp(opts.bonusSkill, 0, 10)) : 0;
  const bonusY = Number.isFinite(opts.bonusYield) ? Math.floor(clamp(opts.bonusYield, 0, 2)) : 0;
  const birthT = birthTalismanBonus(c);
  const chance = clamp(0.45 + c.soul / 200 + c.comprehension / 350 + (c.alchemySkill || 0) * 0.004 + (c.talismanSkill || 0) * 0.004 + bonusC + birthT, 0.1, bonusC > 0 ? 0.98 : 0.97);
  if (rng.random() <= chance) {
    c.talismanSkill = Math.min(100, (c.talismanSkill || 0) + rng.randint(2, 4) + bonusS + (birthT >= 0.05 ? 1 : 0));
    const n = 1 + (rng.random() < 0.30 ? 1 : 0) + bonusY;
    c.talismans[key] = (c.talismans[key] || 0) + n;
    return [`Brush dancing in cinnabar and qi, you inscribe ${n} ${t.name}${n > 1 ? "s" : ""}. (${Math.floor(chance * 100)}% success · Talisman ${c.talismanSkill}/100)`];
  }
  c.talismanSkill = Math.min(100, (c.talismanSkill || 0) + 1);
  return [`The spirit-script smears and the paper blackens — the inscription fails. (${Math.floor(chance * 100)}% success)`];
}

export function buyHerbs(c, n = 5) {
  const p = priceHerbs(c, n);
  if (c.spiritStones < p) return [`You cannot afford ${n} spirit herbs (${p} stones).`];
  c.spiritStones -= p; c.herbs += n;
  return [`You buy ${n} spirit herbs for ${p} stones.`];
}
export function buyTech(c, key, rng) {
  const t = D.TECHNIQUES[key]; if (!t) return ["No such manual."];
  const p = priceTech(c, t[1]);
  if (c.techniques.includes(key)) return [`You already know ${t[0]}.`];
  if (c.spiritStones < p) return [`You cannot afford the ${t[0]} manual (${p} stones).`];
  c.spiritStones -= p; c.techniques.push(key);
  note(c, `Bought the ${t[0]} manual.`);
  return [`You buy and study the ${t[0]} manual for ${p} stones. (${t[4]})`];
}
export function buyTreasure(c, key) {
  const a = D.ARTIFACT_BY_KEY[key]; if (!a) return ["No such treasure."];
  const p = priceTreasure(c, key);
  if (c.spiritStones < p) return [`You cannot afford the ${a[1]} (${p} stones).`];
  c.spiritStones -= p;
  return [`You buy the ${a[1]} for ${p} stones.`].concat(acquireArtifact(c, key));
}
export function sellTreasure(c, key) {
  if (!c.artifacts.includes(key)) return ["You do not own that treasure."];
  if (!artifactMeta(c, key)) return ["Unknown treasure."];
  if (isNatalTreasure(c, key)) return ["Your Natal Treasure is bound to your soul."];
  if (isEquipped(c, key)) return ["Unbind it before selling — you won't part with an equipped treasure."];
  const v = sellTreasureValue(c, key);
  removeArtifact(c, key);
  c.spiritStones += v;
  return [`You sell the ${artifactMeta(c, key)[1]} for ${v} stones.`];
}
function removeArtifact(c, key) {
  c.artifacts.splice(c.artifacts.indexOf(key), 1);
  if (c.refinement) delete c.refinement[key];
}
export function sellSpareHerbs(c, n = 5) {
  if (c.herbs < n) return [`You don't have ${n} spare herbs.`];
  const v = sellHerbs(c, n);
  c.herbs -= n; c.spiritStones += v;
  return [`You sell ${n} spirit herbs for ${v} stones.`];
}

/* -------------------------------- dao ------------------------------------ */
export const DAO_MIN_REALM = 5;
export const daoInsightThreshold = c => 100.0 * (1 + c.daos.length * 0.85);
// Deepening a Dao you already hold costs more the deeper it already runs.
export const daoDeepenThreshold = (c, k) => 90.0 * (1 + daoTierOf(c, k) * 1.15) * (1 + c.daos.length * 0.18);
export const canComprehend = c => c.realm >= DAO_MIN_REALM && (c.daos || []).length < D.DAOS.length;
export const canDeepen = (c, k) => c.realm >= DAO_MIN_REALM && (c.daos || []).includes(k) && daoTierOf(c, k) < D.DAO_MAX_TIER;
// You may meditate while any new Dao remains, or any held Dao is short of 圆满.
export const canMeditate = c => c.realm >= DAO_MIN_REALM && (canComprehend(c) || (c.daos || []).some(k => daoTierOf(c, k) < D.DAO_MAX_TIER));

// Backfill / repair the tiered-Dao fields on older saves and reincarnated souls.
export function ensureDaos(c) {
  if (!Array.isArray(c.daos)) c.daos = [];
  if (!c.daoLevels || typeof c.daoLevels !== "object") c.daoLevels = {};
  for (const k of c.daos) if (!(c.daoLevels[k] >= 1)) c.daoLevels[k] = 1;
  for (const k of Object.keys(c.daoLevels)) if (!c.daos.includes(k)) delete c.daoLevels[k];
  if (c.daoFocus && !c.daos.includes(c.daoFocus)) c.daoFocus = null;
  return c.daoLevels;
}

// What this year's meditation works toward: deepen a chosen/held Dao, or seek a
// new one. An explicit c.daoFocus wins; otherwise seek new, falling back to
// deepening the shallowest law once every Dao is known.
export function meditationTarget(c) {
  if (c.daoFocus && canDeepen(c, c.daoFocus)) return { mode: "deepen", key: c.daoFocus };
  if (canComprehend(c)) return { mode: "new" };
  const deepenable = (c.daos || []).filter(k => daoTierOf(c, k) < D.DAO_MAX_TIER)
    .sort((a, b) => daoTierOf(c, a) - daoTierOf(c, b));
  return deepenable.length ? { mode: "deepen", key: deepenable[0] } : null;
}
const meditationThreshold = (c, t) => t.mode === "deepen" ? daoDeepenThreshold(c, t.key) : daoInsightThreshold(c);

export function meditate(c, rng, sessions = 1) {
  if (!c.alive) return ["You are dead."];
  if (c.realm < DAO_MIN_REALM) return [`Your soul is too unrefined to perceive the Daos. (requires ${D.REALMS[DAO_MIN_REALM][0]})`];
  ensureDaos(c);
  if (!meditationTarget(c)) return ["You have mastered every Dao under heaven to consummation — there is nothing left to seek."];
  const msgs = [];
  for (let i = 0; i < sessions; i++) {
    if (!c.alive) break;
    const target = meditationTarget(c);
    if (!target) break;
    let gain = (c.comprehension + c.soul) / 18.0 * rng.uniform(0.7, 1.3) * (1 + c.luck / 300.0) * (1 + (D.physEffect(c).dao || 0) + (birthModifiers(c).daoInsightBonus || 0));
    gain *= 1 + (activeBrewEffects(c).daoMult || 0);
    if (c.daos.includes("karma")) gain *= 1.15;
    if (rng.random() < c.comprehension / 2500.0) { gain *= rng.uniform(2.0, 4.0); msgs.push("✦ The veil thins — a flash of profound enlightenment!"); }
    c.daoInsight += gain;
    if (c.daoInsight >= meditationThreshold(c, target))
      pushAll(msgs, target.mode === "deepen" ? deepenDao(c, target.key) : comprehendNewDao(c, rng));
  }
  if (msgs.length === 0) {
    const t = meditationTarget(c);
    const what = t && t.mode === "deepen" ? `deepening the ${D.DAO_BY_KEY[t.key][1]}` : "seeking a new Dao";
    msgs.push(`You meditate on the Dao — ${what}. (insight ${Math.floor(c.daoInsight)}/${Math.floor(meditationThreshold(c, t))})`);
  }
  return msgs;
}
function comprehendNewDao(c, rng) {
  c.daoInsight = 0.0;
  const unknown = D.DAOS.filter(d => !c.daos.includes(d[0]));
  if (unknown.length === 0) return [];
  const daoBias = birthDaoBiasWeights(c);
  const weights = unknown.map(d => {
    let w = daoBias[d[0]] || 1.0;
    if (d[0] === "slaughter" && c.karma < -30) w *= 3.0;
    if (d[0] === "karma" && c.karma > 60) w *= 2.5;
    return w;
  });
  const dao = rng.choices(unknown, weights);
  c.daos.push(dao[0]); c.daoLevels[dao[0]] = 1; note(c, `Comprehended the ${dao[1]}.`);
  return ["", `☯ You comprehend the ${dao[1]}! (${D.daoTierLabel(1)})`, `  ${dao[4]}`, ""];
}
function deepenDao(c, key) {
  c.daoInsight = 0.0;
  const lvl = Math.min(D.DAO_MAX_TIER, daoTierOf(c, key) + 1);
  c.daoLevels[key] = lvl;
  const dao = D.DAO_BY_KEY[key], label = D.daoTierLabel(lvl);
  note(c, `Deepened the ${dao[1]} to ${label}.`);
  const lines = ["", `☯ Your ${dao[1]} deepens to ${label}!`];
  if (lvl === 3 && D.DAO_MANIFEST[key]) lines.push(`  ✦ The law now manifests in battle — ${D.DAO_MANIFEST[key]}`);
  pushAll(lines, satisfyEnlightenment(c, 6));
  if (lvl >= D.DAO_MAX_TIER) {
    lines.push("  Consummation — your grasp of this law wants for nothing.");
    pushAll(lines, satisfyEnlightenment(c, 8));
  }
  lines.push("");
  return lines;
}

/* Battle manifestations of a deeply-comprehended Dao (Great Mastery, tier 3+).
 * Returns one aggregate of small modifiers combat reads when a fight opens, so
 * all Dao→combat scaling lives here. s = 1 at 大成, 2 at 圆满. */
export function daoBattleMods(c) {
  ensureDaos(c);
  const m = {
    crit: 0, critDmg: 0, dodge: 0, hp: 0, lifesteal: 0, pierce: 0, shield: 0, regen: 0,
    burnProc: 0, vsBurn: 0, sunderProc: 0, moveBonus: 0, rangeBonus: 0,
    mentalResist: 0, dreamCounter: 0, qiRegen: 0, initBonus: 0,
    enemyWeaken: 0, enemyCritDown: 0, enemyBleed: 0,
  };
  for (const k of (c.daos || [])) {
    const lvl = daoTierOf(c, k);
    if (lvl < 3) continue;                  // manifests only from Great Mastery up
    const s = lvl - 2;                       // 1 at 大成, 2 at 圆满
    switch (k) {
      case "body":      m.hp += 0.08 * s; m.pierce += 0.04 * s; break;
      case "sword":     m.crit += 0.06 * s; m.critDmg += 0.15 * s; break;
      case "flame":     m.burnProc += 0.20 * s; m.vsBurn += 0.12 * s; break;
      case "thunder":   m.crit += 0.03 * s; m.pierce += 0.06 * s; m.sunderProc += 0.15 * s; break;
      case "space":     m.dodge += 0.05 * s; m.moveBonus = 1; m.rangeBonus = s >= 2 ? 1 : 0; break;
      case "dream":     m.dodge += 0.04 * s; m.mentalResist += 0.12 * s; m.dreamCounter += 0.15 * s; break;
      case "time":      m.dodge += 0.03 * s; m.qiRegen += 0.06 * s; m.initBonus += 4 * s; break;
      case "vitality":  m.hp += 0.10 * s; m.regen = Math.max(m.regen, 0.03 * s); break;
      case "void":      m.pierce += 0.10 * s; break;
      case "devour":    m.lifesteal += 0.08 * s; break;
      case "karma":     m.shield += 0.08 * s; break;
      case "slaughter": m.enemyWeaken += 0.10 * s; m.enemyCritDown += 0.05 * s; m.enemyBleed = Math.max(m.enemyBleed, 0.03 * s); break;
    }
  }
  return m;
}

/* ---------------------- action-triggered story arcs ---------------------- *
 * Some multi-year arcs (events.js) don't start at random but are "armed" by a
 * fitting deed — a demonic wound, diligent study, a rare find — at a given
 * chance (1 = certain). The armed opener then fires, gated by age/realm, on the
 * next age-up (arc beats are drawn with priority). State is a plain list on the
 * character, so action code anywhere can arm an arc without importing events. */
export function armArc(c, id, rng, chance = 1) {
  if (!c.arcTriggers) c.arcTriggers = [];
  if (c.arcTriggers.includes(id)) return false;        // already armed
  if (c.arcs && c.arcs[id]) return false;              // already underway or done
  if ((rng ? rng.random() : Math.random()) < chance) { c.arcTriggers.push(id); return true; }
  return false;
}
export const arcArmed = (c, id) => (c.arcTriggers || []).includes(id);
export function disarmArc(c, id) { if (c.arcTriggers) c.arcTriggers = c.arcTriggers.filter(x => x !== id); }

/* ------------------------------- sect ------------------------------------ */
const talentTier = c => D.ROOT_TIER[c.root.key] || 0;
export function joinChance(c, sect) {
  const [, , , elem, , minRealm, joinTier] = sect;
  if (c.realm < minRealm) return 0.0;
  let base = 0.55 + (talentTier(c) - joinTier) * 0.22 + c.comprehension / 400.0 + c.reputation / 300.0 + (birthModifiers(c).sectJoinBonus || 0);
  if (elem && c.root.elements.includes(elem)) base += 0.15;
  if (hasRecommendation(c, sect[0])) base += 0.25;
  return clamp(base, 0.0, 0.97);
}
const hasRecommendation = (c, key) => c._scouted && (!c._scoutedSect || c._scoutedSect === key);

/* A sect seats an entrant by what they already are. Cultivation sets the rank on
 * the ordinary ladder (Outer → Inner → Core → Elder → Grand Elder); great worldly
 * standing — the Dragon Throne, a high peerage, legendary renown — may lift it one
 * step further. No one walks in as Sect Master: that seat is won from within. */
export const SECT_ENTRY_MAX_RANK = D.SECT_RANKS.length - 2;   // Grand Elder
export const SECT_SENIOR_ENTRY = 3;                            // Elder and above are received, not tested
const SECT_STATUS_FAME = 200;
export function sectEntryStanding(c) {
  const rank = c.nobility?.rank || 0;
  if (rank === 7) return "the Dragon Throne";
  if (rank >= 5) return `your rank as ${D.NOBILITY_RANKS[rank].name}`;
  if ((c.reputation || 0) >= SECT_STATUS_FAME) return "your renown across the realm";
  return null;
}
export function sectEntryRank(c, sect) {
  if (!sect || (c.realm || 0) < sect[5]) return { rank: 0, byRealm: 0, standing: null };
  let byRealm = 0;
  for (let r = 0; r <= SECT_ENTRY_MAX_RANK; r++) if ((c.realm || 0) >= D.SECT_RANKS[r][1]) byRealm = r;
  const standing = sectEntryStanding(c);
  // Standing lifts one step, and only for a cultivator within a realm of that rank's bar.
  const next = byRealm + 1;
  const lifted = standing && next <= SECT_ENTRY_MAX_RANK && (c.realm || 0) >= D.SECT_RANKS[next][1] - 1;
  return { rank: lifted ? next : byRealm, byRealm, standing: lifted ? standing : null };
}

export function enrollInSect(c, sectKey, rank = 0, opts = {}) {
  const sect = D.SECT_BY_KEY[sectKey], grade = D.SECT_RANKS[rank];
  if (!sect || !grade || c.sectKey || c.ownSect || c.realm < sect[5]) return false;
  const recommended = hasRecommendation(c, sectKey);
  c.sectKey = sectKey;
  c.sectRank = rank;
  c.contribution = (opts.contribution ?? grade[2]) + (recommended ? 25 : 0);
  c.sectMissions = opts.missions ?? grade[5];
  c.sectJoinedAge = c.age;
  c.reputation += sect[8];
  if (recommended) {
    c._scouted = false;
    delete c._scoutedSect;
    if (Array.isArray(c.inventory)) {
      const idx = c.inventory.indexOf("Jade Recommendation Token");
      if (idx >= 0) c.inventory.splice(idx, 1);
    }
  }
  note(c, `Joined the ${sect[1]} as ${D.withIndef(grade[0])}.`);
  // Every sect hands a new disciple its entry breathing style.
  const starter = D.SECT_METHODS[sectKey]?.starter;
  if (starter) { ensureCultivationMethods(c); if (!c.cultivationMethods.includes(starter)) learnCultivationMethod(c, starter, `${sect[1]} entry`); }
  return true;
}
export function attemptJoin(c, rng, sectKey) {
  const sect = D.SECT_BY_KEY[sectKey]; if (!sect) return ["No such sect."];
  if (!sectActive(c, sectKey)) return [`The ${sect[1]} has been destroyed; its gates are ash.`];
  if (c.sectKey) return [`You are already a disciple of ${sectName(c)}. Leave first.`];
  if (c.realm < sect[5]) return [`The ${sect[1]} will not even test a ${realmName(c)} cultivator. (requires ${D.REALMS[sect[5]][0]})`];
  if (c.ownSect) return ["You already lead a sect of your own."];
  const entry = sectEntryRank(c, sect), senior = entry.rank >= SECT_SENIOR_ENTRY;
  const grade = D.SECT_RANKS[entry.rank][0];
  // A senior cultivator is received as a guest of honour, not tested at the gate.
  const chance = senior ? 1 : joinChance(c, sect);
  const msgs = [senior
    ? `The ${sect[1]} opens its main gate and its elders come down the steps to receive you${entry.standing ? `, mindful of ${entry.standing}` : ""}.`
    : `You present yourself to the ${sect[1]} for assessment... [${Math.floor(chance * 100)}% chance]`];
  if (senior || rng.random() <= chance) {
    const recommended = hasRecommendation(c, sectKey);
    ensureCultivationMethods(c);
    const starter = D.SECT_METHODS[sectKey]?.starter, hadStarter = c.cultivationMethods.includes(starter);
    enrollInSect(c, sectKey, entry.rank);
    msgs.push(entry.rank > 0
      ? `☯ Accepted! The ${sect[1]} seats you as ${D.withIndef(grade)}${entry.standing ? ` — your cultivation and ${entry.standing} admit no lesser place` : " in recognition of your cultivation"}.`
      : `☯ Accepted! You don the robes of the ${sect[1]}.`);
    if (starter && !hadStarter && c.cultivationMethods.includes(starter)) {
      const sm = methodOf(starter), comp = methodCompatibility(c, starter);
      msgs.push(`📜 ${senior ? "The scripture hall is opened to you; among its scrolls is" : "The outer-court elder hands you"} the sect's entry breathing style: ${sm.name} (${sm.cn}) — ${comp.label}.${c.activeMethod === starter ? " You begin circulating it at once." : ""}`);
    }
    if (recommended) msgs.push("The gate elder honours your jade recommendation token and grants you 25 contribution.");
    if (sect[2] === "demonic") msgs.push("  The righteous world now eyes you with suspicion.");
    // Elders are not taken as anyone's disciple, nor sneered at by outer disciples.
    if (!senior) {
      pushAll(msgs, maybeTakeMaster(c, rng));
      if (rng.random() < 0.6) pushAll(msgs, introduceRival(c, rng));
    }
  } else { c.reputation = Math.max(-50, c.reputation - 2); msgs.push("✗ The elders find you wanting and turn you away."); }
  return msgs;
}
export function leaveSect(c) {
  if (!c.sectKey) return ["You belong to no sect."];
  const n = sectName(c); note(c, `Left the ${n}.`); c.sectKey = null; c.sectRank = 0; c.contribution = 0; c.sectMissions = 0; c.sectJoinedAge = null;
  return [`You sever ties with the ${n} and walk the lonely road of a rogue cultivator once more.`];
}
export function nextRankReq(c) {
  const nxt = c.sectRank + 1;
  if (!c.sectKey || nxt >= D.SECT_RANKS.length) return null;
  const [name, minRealm, minContrib, , , minMissions, minRep] = D.SECT_RANKS[nxt];
  return [name, minRealm, minContrib, minMissions || 0, minRep || 0];
}
// Every requirement still standing between you and your next rank (empty = ready).
export function promotionBlockers(c) {
  const r = nextRankReq(c); if (!r) return null;
  const [name, minRealm, minContrib, minMissions, minRep] = r;
  const out = [];
  if (c.realm < minRealm) out.push(`reach ${D.REALMS[minRealm][0]} (you are ${realmName(c)})`);
  if (c.contribution < minContrib) out.push(`${minContrib} contribution (have ${c.contribution})`);
  if ((c.sectMissions || 0) < minMissions) out.push(`${minMissions} sect missions run (done ${c.sectMissions || 0})`);
  if (minRep && c.reputation < minRep) out.push(`${minRep} fame (have ${c.reputation})`);
  return out;
}
export const canPromote = c => { const b = promotionBlockers(c); return !!b && b.length === 0; };
// Promotion into Core Disciple and above is earned in a trial-by-combat against
// a rank-guardian. Returns the foe spec, or null if this rank needs no trial.
export function promotionTrialFoe(c, rng) {
  const nxt = c.sectRank + 1;
  const factor = D.SECT_TRIAL_FACTOR[nxt] || 0;
  if (factor <= 0) return null;
  const nm = ["the Gate Warden", "an Enforcement Elder", "the Hall Guardian", "a Grand Elder's Shadow", "the Sect Protector"][Math.min(4, nxt - 1)];
  return [nm, power(c) * (0.6 + factor * 0.45) * rng.uniform(0.92, 1.06), (c.realm + 1) * 6, "rogue"];
}
// Apply a successful promotion (after any trial is passed).
export function completePromotion(c) {
  const r = nextRankReq(c); if (!r) return ["You already sit at the very summit of your sect."];
  c.contribution -= r[2]; c.sectRank += 1; c.reputation += 4 + c.sectRank * 3;
  note(c, `Promoted to ${r[0]}.`);
  return [`☯ The sect elevates you to ${r[0]}!`, "  Your standing rises and the sect's arrays and stipends open wider to you."];
}
// Legacy direct promotion (used where no interactive trial is run): checks reqs,
// then for trial ranks resolves the duel automatically by power.
export function attemptPromotion(c, rng) {
  if (!c.sectKey) return ["You belong to no sect."];
  const r = nextRankReq(c); if (!r) return ["You already sit at the very summit of your sect."];
  const b = promotionBlockers(c);
  if (b.length) return [`Promotion to ${r[0]} still needs: ${b.join("; ")}.`];
  const foe = promotionTrialFoe(c, rng);
  if (foe) {
    const chance = clamp(power(c) / (power(c) + foe[1]), 0.12, 0.95);
    const msgs = [`The elders set a promotion trial: best ${foe[0]} to earn ${r[0]}. [${Math.floor(chance * 100)}% chance]`];
    if (rng.random() > chance) { c.hp = Math.max(1, c.hp - c.maxHp * 0.18); msgs.push(`✗ ${foe[0]} bests you before the watching hall. The rank is not yet yours — grow stronger and try again.`); return msgs; }
    msgs.push(`✦ You overcome ${foe[0]} in the trial ring.`);
    pushAll(msgs, completePromotion(c));
    return msgs;
  }
  return completePromotion(c);
}
export const availableQuests = c => c.sectKey ? D.SECT_QUESTS.filter(q => q[1] <= c.sectRank) : [];
export function doQuest(c, rng, quest) {
  const [name, , contribution, stones, danger, blurb, reward] = quest;
  if (!c.sectKey) return ["You belong to no sect."];
  const msgs = [`Quest accepted: ${name}.`, `  ${blurb}`];
  if (rng.random() < danger) { msgs.push("  Trouble finds you on the way!"); pushAll(msgs, fight(c, rng)); if (!c.alive) return msgs; }
  const bonus = 1.0 + (rng.random() < c.luck / 250.0 ? 0.5 : 0.0);
  const bm = birthModifiers(c);
  const ec = Math.floor(contribution * bonus * (1 + (bm.sectContribBonus || 0))), es = Math.floor(stones * bonus * (1 + (bm.lootBonus || 0)));
  c.contribution += ec; c.spiritStones += es; c.reputation += 1; c.sectMissions = (c.sectMissions || 0) + 1;
  msgs.push(`  Quest complete! (+${ec} contribution, +${es} spirit stones)`);
  // A flavourful extra reward, by mission kind.
  if (reward === "herbs") { const h = rng.randint(3, 8) + c.realm; c.herbs += h; msgs.push(`  You bring back ${h} spirit herbs besides. (+herbs)`); }
  else if (reward === "pill") { const p = rng.randint(1, 3); c.pills += p; msgs.push(`  The elders share ${p} pill${p === 1 ? "" : "s"} from the furnace.`); }
  else if (reward === "rep") { const rp = rng.randint(3, 7); c.reputation += rp; msgs.push(`  Your name travels; the sect gains face through you.`); }
  else if (reward === "treasure") { pushAll(msgs, acquireArtifact(c, randomArtifact(c, rng, rng.random() < 0.3 ? "Earth" : null, { element: regionElement(c) }))); }
  if (bonus > 1.0) msgs.push("  Fortune smiled — the elders are especially pleased.");
  return msgs;
}
export function exchangeContribution(c, rng) {
  if (!c.sectKey) return ["You belong to no sect."];
  const cost = 25;
  if (c.contribution < cost) return [`The sect store needs ${cost} contribution; you have ${c.contribution}.`];
  c.contribution -= cost;
  const msgs = [`You spend ${cost} contribution at the sect store.`];
  if (rng.random() < 0.25) {
    const unknown = Object.keys(D.TECHNIQUES).filter(k => !c.techniques.includes(k));
    if (unknown.length) { const t = rng.choice(unknown); c.techniques.push(t); msgs.push(`  You requisition a technique manual: ${D.TECHNIQUES[t][0]}!`); return msgs; }
  }
  const g = rng.randint(2, 4); c.pills += g; msgs.push(`  You collect ${g} Qi-Gathering Pills.`);
  return msgs;
}

/* ----------------------- sect hierarchy & wars -------------------------- */
// A sect razed by a campaign of eradication (灭门) is gone from the living world:
// it recruits no one, wages no war and appears in no join list until refounded.
// Every system that walks the great sects for ACTIVE ones goes through these.
export const sectDestroyed = (c, key) => !!(c && c.sectWorld && c.sectWorld[key] && c.sectWorld[key].destroyed);
export const sectActive = (c, key) => !!key && Object.hasOwn(D.SECT_BY_KEY, key) && !sectDestroyed(c, key);
export const activeSects = c => D.SECTS.filter(s => !sectDestroyed(c, s[0]));
export const activeSectKeys = c => activeSects(c).map(s => s[0]);
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// The stable notable figures of a named world sect — its Sect Master and Elders —
// so a sect's leadership reads the same each time you look upon its hierarchy.
export function sectFigures(sectKey, c) {
  const sect = D.SECT_BY_KEY[sectKey]; if (!sect || sectDestroyed(c, sectKey)) return null;
  // Prefer the living members of the actual world population.
  const pop = c && c.world && Array.isArray(c.world.npcs) ? c.world.npcs : null;
  if (pop) {
    const members = pop.filter(n => n.alive && n.sectKey === sectKey)
      .sort((a, b) => (b.sectRank || 0) - (a.sectRank || 0) || (b.power || 0) - (a.power || 0));
    if (members.length) {
      const master = members[0];
      const elders = members.filter(n => n !== master && (n.sectRank || 0) >= 3).slice(0, 3)
        .map(e => ({ name: e.name, realm: e.realm, title: (e.sectRank || 0) >= 4 ? "Grand Elder" : "Elder" }));
      return { master: { name: master.name, realm: master.realm, title: "Sect Master" }, elders };
    }
  }
  const rng = new RNG(hashStr("figures:" + sectKey));
  const baseRealm = Math.min(D.REALMS.length - 1, 5 + (sect[4] || 1));
  const master = { name: npcName(rng), realm: baseRealm, title: "Sect Master" };
  const elders = [];
  const n = 2 + (sect[4] >= 3 ? 1 : 0);
  for (let i = 0; i < n; i++) elders.push({ name: npcName(rng), realm: Math.max(3, baseRealm - rng.randint(1, 3)), title: i === 0 ? "Grand Elder" : "Elder" });
  return { master, elders };
}
/* The realm's great sects are not static: their might drifts year by year, and a
 * sect you shatter rebuilds over a decade or so — so the war map keeps shifting. */
const sectBaseMight = s => (s[4] || 1) * 60 + 100;
const SECT_KEYS = D.SECTS.map(s => s[0]);
export function ensureSectWorld(c) {
  if (!c.sectWorld) c.sectWorld = {};
  const w = c.sectWorld;
  for (const s of D.SECTS) {
    if (!w[s[0]]) {
      const origin = c.world?.atlas?.factions[s[0]];
      const factor = origin ? 0.75 + origin.strength / 200 : 1;
      w[s[0]] = { strength: Math.round(sectBaseMight(s) * factor), broken: 0 };
    }
    const st = w[s[0]];
    st.rel ||= {};
    st.warYears ||= {};
    // Phase 3: chronicled wealth, hidden elders and schisms of the sect.
    const origin = c.world?.atlas?.factions[s[0]];
    if (origin?.resources && !st.resources) {
      st.resources = { ...origin.resources, veinSites: (origin.resources.veinSites || []).slice() };
      st.schisms = (origin.schisms || []).map(x => ({ year: x.year, cause: x.cause, splinter: x.splinter?.name || null, splinterKey: x.splinter?.key || null }));
      st.hiddenElders = (origin.hiddenElders || []).length;
      st.disciples = { ...origin.disciples };
    }
  }
  // Seed standing relations for any sect pair not yet initialized (both fresh
  // worlds and migrated saves gaining newly added sects).
  const seeded = new Set(Array.isArray(w._seededKeys) ? w._seededKeys : (w._seeded ? SECT_KEYS.filter(k => Object.keys(w[k].rel || {}).length > 0) : []));
  const needsSeed = !w._seeded || SECT_KEYS.some(k => !seeded.has(k));
  if (needsSeed) {
    const align = k => D.SECT_BY_KEY[k][2], keys = SECT_KEYS;
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i], b = keys[j];
      if (seeded.has(a) && seeded.has(b)) continue;
      if (w[a].rel[b] || w[b].rel[a]) continue;
      const aa = align(a), ab = align(b);
      let rel = null;
      if (aa === "righteous" && ab === "righteous") rel = "ally";
      else if ((aa === "demonic") !== (ab === "demonic")) rel = "rival";
      if (rel) { w[a].rel[b] = rel; w[b].rel[a] = rel; }
    }
    w._seeded = true;
    w._seededKeys = keys.slice();
  }
  return w;
}
// End an active sect war with a mediated truce (returns sects to wary rivalry).
export function mediateSectTruce(c, a, b) {
  const w = ensureSectWorld(c);
  if (!w[a] || !w[b] || sectRelOf(c, a, b) !== "war") return false;
  w[a].rel[b] = "rival"; w[b].rel[a] = "rival";
  delete w[a].warYears[b]; delete w[b].warYears[a];
  if (c.world) appendAnnal(c, { y: c.age, kind: "sect", glyph: "scroll",
    text: `${c.name} brokered a truce halting the war between the ${sectShort(a)} and the ${sectShort(b)}.` });
  return true;
}
export const sectRelOf = (c, a, b) => { const w = c.sectWorld; return (w && w[a] && w[a].rel && w[a].rel[b]) || "neutral"; };
// The sect wars currently raging in the realm, as unique {a, b} pairs.
export function sectWarsActive(c) {
  const w = c.sectWorld; if (!w) return [];
  const keys = activeSectKeys(c), out = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++)
    if (sectRelOf(c, keys[i], keys[j]) === "war") out.push({ a: keys[i], b: keys[j] });
  return out;
}
// A sect's standing, from its current might against its founding base.
export function sectStanding(c, key) {
  const w = ensureSectWorld(c), st = w[key], s = D.SECT_BY_KEY[key];
  if (!st || !s) return { label: "—", ratio: 1 };
  if (st.destroyed) return { label: "Eradicated", cn: "覆灭", ratio: -1, destroyed: st.destroyed };
  if (st.broken > 0) return { label: "Defeated · rebuilding", cn: "残破", ratio: 0, broken: st.broken };
  const ratio = st.strength / sectBaseMight(s);
  const L = ratio >= 1.8 ? ["Ascendant", "鼎盛"] : ratio >= 1.3 ? ["Flourishing", "兴盛"] : ratio >= 0.85 ? ["Steady", "平稳"] : ratio >= 0.5 ? ["Waning", "衰微"] : ["Faltering", "凋零"];
  return { label: L[0], cn: L[1], ratio };
}
// One year for the world's sects: the broken slowly rebuild, the rest rise and
// fall on their own fortunes. Called from the yearly tick when you lead a sect.
export function tickSectWorld(c, rng) {
  driftSectStrength(ensureSectWorld(c), rng);
}
function driftSectStrength(w, rng) {
  for (const s of D.SECTS) {
    const st = w[s[0]], base = sectBaseMight(s);
    if (st.destroyed) continue;                                                       // razed: nothing left to drift
    if (st.broken > 0) { st.broken -= 1; if (st.broken <= 0) st.strength = base * 0.7; }   // risen from the ashes
    // Floor sits below the shatter threshold so a losing war can grind a sect to ruin.
    else st.strength = clamp(st.strength * rng.uniform(0.95, 1.06), base * 0.22, base * 2.6);
  }
}
// The realm's sects are living institutions: their might drifts, alliances form
// and fracture, rivalries boil into multi-year WARS, and the loser is shattered
// and scattered for a decade. Driven every year by the society sim, independent
// of whether the player leads a sect. `record` writes the turns into the Annals.
export function tickSectPolitics(c, rng, record) {
  const w = ensureSectWorld(c);
  driftSectStrength(w, rng);
  const keys = activeSectKeys(c);
  const short = k => sectShort(k) || k;
  const align = k => (D.SECT_BY_KEY[k] || [])[2];
  const relSet = (a, b, kind) => { w[a].rel[b] = kind; w[b].rel[a] = kind; };
  // 1) Diplomacy drifts: alliances and rivalries form, and rivalries can boil over.
  if (keys.length >= 2 && rng.random() < 0.55) {
    const a = rng.choice(keys); let b = rng.choice(keys), g = 0;
    while (b === a && g++ < 5) b = rng.choice(keys);
    if (a !== b && !w[a].broken && !w[b].broken) {
      const cur = sectRelOf(c, a, b), same = align(a) === align(b), opposed = (align(a) === "demonic") !== (align(b) === "demonic");
      if (cur === "neutral") {
        if (same && rng.random() < 0.5) { relSet(a, b, "ally"); record("sect", `The ${short(a)} and the ${short(b)} have sworn an alliance.`, "sect"); }
        else if (rng.random() < (opposed ? 0.8 : 0.22)) { relSet(a, b, "rival"); record("sect", `Bad blood rises between the ${short(a)} and the ${short(b)} — now open rivals.`, "sect"); }
      } else if (cur === "rival" && rng.random() < (opposed ? 0.45 : 0.18)) {
        relSet(a, b, "war"); w[a].warYears[b] = 0; w[b].warYears[a] = 0;
        record("sectwar", `⚔ War erupts between the ${short(a)} and the ${short(b)}!`, "blade");
      } else if (cur === "rival" && !opposed && rng.random() < 0.16) {
        relSet(a, b, "neutral"); record("sect", `The ${short(a)} and the ${short(b)} have set aside their old rivalry.`, "scroll");
      } else if (cur === "ally" && rng.random() < 0.12) {
        relSet(a, b, "rival"); record("sect", `The alliance of the ${short(a)} and the ${short(b)} has fractured into rivalry.`, "mask");
      }
    }
  }
  // 2) Resolve each raging war: the stronger grinds the weaker down, until one is
  //    routed and shattered, or exhaustion brings a wary truce.
  for (const { a, b } of sectWarsActive(c)) {
    const sa = w[a], sb = w[b];
    sa.warYears[b] = (sa.warYears[b] || 0) + 1; sb.warYears[a] = sa.warYears[b];
    const strong = sa.strength >= sb.strength ? a : b, weak = strong === a ? b : a;
    w[weak].strength *= rng.uniform(0.86, 0.95);
    w[strong].strength = Math.min(sectBaseMight(D.SECT_BY_KEY[strong]) * 2.6, w[strong].strength * rng.uniform(1.0, 1.04));
    if (w[weak].strength < sectBaseMight(D.SECT_BY_KEY[weak]) * 0.32
      && weak !== c.sectKey && w[strong].strength >= sectBaseMight(D.SECT_BY_KEY[weak]) * 3 && rng.random() < 0.08) {
      // An overwhelming victor razes the vanquished to the ground (灭门).
      eradicateSect(c, weak, { by: `the ${short(strong)}`, victor: strong, rng, record });
      w[strong].strength *= 1.12;
    } else if (w[weak].strength < sectBaseMight(D.SECT_BY_KEY[weak]) * 0.32) {        // routed and shattered
      w[weak].broken = rng.randint(8, 15); w[weak].strength = sectBaseMight(D.SECT_BY_KEY[weak]) * 0.25;
      w[strong].strength *= 1.12;
      conquerTerritory(c, strong, weak, rng);
      relSet(a, b, "rival");
      record("sectwar", `The ${short(strong)} has shattered the ${short(weak)}, scattering its disciples to the winds.`, "blade");
    } else if (sa.warYears[b] >= rng.randint(4, 9)) {                          // exhaustion → truce
      relSet(a, b, "rival");
      record("sect", `A weary truce ends the long war between the ${short(a)} and the ${short(b)}.`, "scroll");
    }
  }
  // 3) Decades after a sect is razed, its scattered survivors may rekindle it.
  for (const s of D.SECTS) {
    const d = w[s[0]].destroyed;
    if (d && (c.world?.year || 0) - (d.year || 0) >= SECT_REFOUND_YEARS && rng.random() < 0.05) refoundSect(c, s[0], rng, record);
  }
}

/* ---------------- the player's stake in the living sect wars -------------- *
 * Your sect is not a bystander to all this: when the banner you serve goes to
 * war, you can ride to the front; and the sect you found can be marched upon by
 * a hostile rival, a raid you must answer or pay for.                          */

// The sects your JOINED sect is at war with right now (its foes are your foes).
export function playerSectWarFoes(c) {
  if (!c.sectKey) return [];
  return sectWarsActive(c).filter(wp => wp.a === c.sectKey || wp.b === c.sectKey)
    .map(wp => (wp.a === c.sectKey ? wp.b : wp.a))
    .filter(key => !c.sectTreaties?.[key]);
}
// Spoils for answering your sect's call to arms and felling an enemy champion:
// contribution and fame for you, and your valour tips the war your sect's way.
export function callToArmsSpoils(c, foeKey, rng) {
  const w = ensureSectWorld(c), mine = c.sectKey;
  const contrib = 8 + (c.realm || 0) * 2 + rng.randint(0, 6);
  c.contribution = (c.contribution || 0) + contrib;
  const fame = gainFame(c, 5 + (c.realm || 0));
  if (mine && w[mine]) w[mine].strength = Math.min(sectBaseMight(D.SECT_BY_KEY[mine]) * 2.6, w[mine].strength * (rng.uniform(1.04, 1.09) + treatyAid(c)));
  if (w[foeKey]) w[foeKey].strength *= rng.uniform(0.9, 0.96);
  note(c, `Won glory at the front for the ${sectShort(mine)}.`);
  return [`✦ Your blade turns the skirmish — the ${sectShort(mine)} presses its advantage on the front. (+${contrib} contribution)`];
}
export function callToArmsLoss(c) {
  c.reputation = Math.max(-200, (c.reputation || 0) - 2);
  return [`You are thrown back from the front, bloodied; the ${sectShort(c.sectKey)} gives ground. (−Reputation)`];
}

// A hostile rival may march on your FOUNDED sect. Sets a standing threat the
// player must answer, and returns the raider's sect key (or null).
export function maybeRaidOwnSect(c, rng) {
  const own = c.ownSect; if (!own || own.threat) return null;
  const rivals = sectWarRivals(c).filter(r => !r.broken && !c.sectTreaties?.[r.key] && (r.hostile || r.chance < 0.5));
  if (!rivals.length) return null;
  const r = rng.choice(rivals);
  if (rng.random() > Math.max(0.02, 0.14 + (1 - r.chance) * 0.22 - siegeWardBonus(c, "raidReduce") - treatyAid(c))) return null;      // the weaker you stand, the likelier the raid
  own.threat = { key: r.key, since: c.age };
  return r.key;
}
// Resolve a raid on your founded sect. won → repel it (prestige & fame, and a
// chance to shatter the raider); lost → they sack your halls. Clears the threat.
export function resolveOwnSectRaid(c, rng, won) {
  const own = c.ownSect; if (!own || !own.threat) return [];
  const key = own.threat.key, target = D.SECT_BY_KEY[key], short = key && sectShort(key), w = ensureSectWorld(c);
  own.threat = null;
  if (won) {
    const pres = rng.randint(20, 45), fame = gainFame(c, 8);
    own.prestige += pres; c.karma += 1;
    let extra = "";
    if (w[key] && rng.random() < 0.4) { w[key].broken = rng.randint(6, 12); w[key].strength = sectBaseMight(target) * 0.28; extra = ` The ${short} are routed and scattered!`; }
    conquerTerritory(c, "own", key, rng);
    note(c, `Repelled a raid by the ${target ? target[1] : "raiders"}.`);
    return [`✦ You and your disciples throw back the assault on your sect!${extra} (+${pres} prestige)`];
  }
  const defense = clamp(siegeWardBonus(c, "siegeWeaken") + treatyAid(c), 0, 0.75);
  const pres = Math.round(rng.randint(15, 35) * (1 - defense)), mem = Math.round(rng.randint(2, 7) * (1 - defense));
  ruptureVein(World.locById(c, c.abodeLocation));
  conquerTerritory(c, key, "own", rng);
  own.prestige = Math.max(0, own.prestige - pres); own.members = Math.max(0, own.members - mem);
  c.reputation = Math.max(-200, (c.reputation || 0) - 3);
  note(c, `The ${target ? target[1] : "raiders"} sacked your sect.`);
  return [`✗ The ${short || "raiders"} storm your sect's outer halls before you can muster. (−${pres} prestige, ${mem} disciples slain)`];
}
// A raid left unanswered too long is pressed home by the rival — to your cost.
export function lapseOwnSectThreat(c, rng) {
  const own = c.ownSect; if (!own || !own.threat) return null;
  if (c.sectTreaties?.[own.threat.key]) {
    const target = D.SECT_BY_KEY[own.threat.key];
    own.threat = null;
    return [`✦ Honoring your sworn treaty, the ${target ? target[1].split(" (")[0] : "rival"} host lowers its banners and withdraws from your mountain gates.`];
  }
  if (c.age - own.threat.since < 2) return null;
  return resolveOwnSectRaid(c, rng, false);
}
// The named sects your own founded sect may come to blows with, each with the
// odds your banner would prevail against theirs — and whether they lie broken.
export function sectWarRivals(c) {
  const own = c.ownSect; if (!own) return [];
  const w = ensureSectWorld(c), eraD = (D.eraAt(c.era)[5]) || 1;
  return activeSects(c).map(s => {
    const st = w[s[0]], theirs = st.strength * eraD;
    const mine = ((own.prestige || 0) + (own.members || 0) * 3 + power(c) / 40) * (1 + treatyAid(c) * 4);
    const chance = clamp(mine / (mine + theirs) + (c.intel?.exposedSect === s[0] ? 0.12 : 0), 0.06, 0.94);
    return { key: s[0], sect: s, strength: Math.round(theirs), chance, broken: st.broken > 0, brokenYears: st.broken, hostile: (own.alignment === "demonic") !== (s[2] === "demonic") };
  });
}
// March your sect to war against a rival sect (a deed). Win and you break them
// for years, absorbing disciples, prestige, fame and spoils; lose and you bleed.
export function wageSectWar(c, rng, key) {
  const own = c.ownSect; if (!own) return ["You lead no sect to send to war."];
  const target = D.SECT_BY_KEY[key]; if (!target || !sectActive(c, key)) return ["No such sect stands to be warred upon."];
  if (c.sectTreaties?.[key]) return ["A sworn treaty stays your banner from marching on this sect."];
  const w = ensureSectWorld(c), st = w[key];
  const r = sectWarRivals(c).find(x => x.key === key);
  const chance = r ? r.chance : 0.4;
  if (c.intel?.exposedSect === key) c.intel.exposedSect = null;
  const broken = st.broken > 0;   // a sect already in ruins yields little more
  const msgs = [`Your banner advances on the ${target[1]}${broken ? ", what remains of it" : ""}. The two sects clash upon the slopes! [${Math.floor(chance * 100)}% chance]`];
  if (rng.random() <= chance) {
    const mult = broken ? 0.3 : 1;
    const presGain = Math.round((rng.randint(25, 60) + (target[4] || 1) * 12) * mult);
    const memGain = Math.round(rng.randint(3, 10) * mult), spoils = Math.round(rng.randint(40, 120) * mult);
    own.prestige += presGain; own.members += memGain; c.spiritStones += spoils; c.reputation += broken ? 1 : 6;
    if (!broken) { st.broken = rng.randint(8, 15); st.strength = Math.max(sectBaseMight(target) * 0.25, st.strength * 0.3); }
    conquerTerritory(c, "own", key, rng);
    own.conquered = own.conquered || []; if (!own.conquered.includes(key)) own.conquered.push(key);
    c.karma += target[2] === "demonic" ? 2 : -2;
    msgs.push(`✦ Victory! The ${target[1]} is ${broken ? "scattered anew" : "broken; its survivors bow to your banner"}. (+${presGain} prestige, +${memGain} disciples, +${spoils} stones)`);
    if (!broken && rng.random() < 0.3) pushAll(msgs, acquireArtifact(c, randomArtifact(c, rng, rng.random() < 0.4 ? "Earth" : null, { element: target[2] === "demonic" ? "Dark" : regionElement(c) })));
    note(c, `Warred down the ${target[1]}.`);
  } else {
    const presLoss = rng.randint(15, 40), memLoss = rng.randint(2, 8);
    own.prestige = Math.max(0, own.prestige - presLoss); own.members = Math.max(0, own.members - memLoss);
    st.strength = clamp(st.strength * rng.uniform(1.05, 1.18), 0, sectBaseMight(target) * 3);   // a repelled foe grows bolder
    c.reputation -= 3; c.hp = Math.max(1, c.hp - c.maxHp * 0.25);
    msgs.push(`✗ The ${target[1]} throws back your assault with heavy losses. (−${presLoss} prestige, ${memLoss} disciples slain, and you are wounded)`);
    conquerTerritory(c, key, "own", rng);
    note(c, `Lost a war against the ${target[1]}.`);
  }
  return msgs;
}

/* ============ sect campaigns, imperial suppression & eradication ============ *
 * 征伐·剿灭·灭门. Any cultivator strong enough may march on a great sect — a
 * rogue alone at its gates, a sect member whose banner is at war, a founder
 * with their disciples, or the Dragon Throne with its Imperial Banners. Allies
 * add their might; the odds are shown before anyone commits. You personally
 * face the sect's guardians in battle; then the hosts clash at the shown odds.
 * A sect already broken, or one overwhelmed three to one, may be ERADICATED.  */
const sectPw = n => (n && (n.power || npcPower(n))) || 0;
const SECT_ALIGN_OF = key => (D.SECT_BY_KEY[key] || [])[2];
export const SECT_CAMPAIGN_MIN_REALM = 3;             // Foundation Establishment
export const SECT_SUPPRESSION_YEARS = 10;             // an edict of suppression stands this long
export const SECT_REFOUND_YEARS = 60;                 // survivors may rekindle a razed sect after this
// The living cultivators of a sect, its highest station first.
export function sectMembers(c, key) {
  return ((c.world && c.world.npcs) || []).filter(n => n && n.alive && n.sectKey === key && !isMortalNpc(n))
    .sort((a, b) => (b.sectRank || 0) - (a.sectRank || 0) || sectPw(b) - sectPw(a));
}
const memberWeight = n => (n.sectRank || 0) >= 5 ? 1 : (n.sectRank || 0) >= 3 ? 0.5 : 0.15;
function sectStrengthFactor(c, key) {
  const st = ensureSectWorld(c)[key], base = sectBaseMight(D.SECT_BY_KEY[key]);
  return st.broken > 0 ? 0.35 : clamp(st.strength / base, 0.3, 1.8);
}
function rawGarrison(c, key, exclude = []) {
  const ms = sectMembers(c, key);
  if (!ms.length) return exclude.length ? 0 : sectBaseMight(D.SECT_BY_KEY[key]) * 200;   // a thin, legacy world
  return ms.filter(n => !exclude.includes(n)).reduce((a, n) => a + sectPw(n) * memberWeight(n), 0);
}
// The might a sect can field in defence of its mountain gate, in the same units
// as a cultivator's power: its master in full, elders half, disciples a little,
// scaled by its standing (a broken sect fields barely a third).
export function sectGarrisonMight(c, key, exclude = []) {
  if (!sectActive(c, key)) return 0;
  return Math.round(rawGarrison(c, key, exclude) * sectStrengthFactor(c, key));
}
// Abstract sect strength (prestige, the sect-world `strength`) → field might.
function mightPerStrength(c) {
  const keys = activeSectKeys(c);
  if (!keys.length) return 400;
  return keys.reduce((a, k) => a + rawGarrison(c, k) / sectBaseMight(D.SECT_BY_KEY[k]), 0) / keys.length;
}
export function activeSuppression(c, key = null) {
  const sup = c.world?.empire?.suppression;
  if (!sup || !sectActive(c, sup.key)) return null;
  if ((c.world.year || 0) - (sup.year || 0) >= SECT_SUPPRESSION_YEARS) return null;
  return key && sup.key !== key ? null : sup;
}
const isSovereign = c => c.nobility?.rank === 7 && c.alive !== false;
const isMarshal = c => c.world?.empire?.offices?.marshal === "player";
export function imperialBannerCost(key) {
  const tier = (D.SECT_BY_KEY[key] || [])[4] || 1;
  return { treasury: 15000 + tier * 5000, stability: SECT_ALIGN_OF(key) === "demonic" ? 3 : 6 };
}
// The Imperial Banners' field might: a standing host scaled by the realm's
// stability and treasury, commanded by the Imperial Marshal.
export function imperialBannerMight(c) {
  const empire = c.world?.empire; if (!empire) return { might: 0, marshal: null };
  const marshal = imperialPersonByKey(c, empire.offices?.marshal);
  const host = 50000 * (0.4 + (empire.stability ?? 70) / 100) * (1 + Math.min(1000000, Math.max(0, empire.treasury || 0)) / 2000000);
  const lead = marshal ? (marshal === c ? power(c) : sectPw(marshal)) * 2 : 0;
  return { might: Math.round(host + lead), marshal };
}
// Can this campaign raise the Imperial Banners? Sovereign or Marshal, against a
// devil-path sect or one named in an edict of suppression, with the treasury to pay.
export function imperialBannerStatus(c, key) {
  const empire = c.world?.empire, cost = imperialBannerCost(key);
  let reason = "";
  if (!empire) reason = "There is no Imperial Court.";
  else if (!isSovereign(c) && !isMarshal(c)) reason = "Only the Sovereign or the Imperial Marshal may raise the Imperial Banners.";
  else if (SECT_ALIGN_OF(key) !== "demonic" && !activeSuppression(c, key)) reason = "The Banners march only on devil-path sects — or on a sect named in an Edict of Suppression.";
  else if ((empire.treasury || 0) < cost.treasury) reason = `The Imperial Treasury needs ${cost.treasury} 💎 to provision the host.`;
  const bm = imperialBannerMight(c);
  return { ok: !reason, reason, cost, might: bm.might, marshal: bm.marshal };
}
const seatNear = (c, seat) => !!seat && (c.location === seat.id || (seat.links || []).includes(c.location));
// Everyone who would march with you against `key`, with their field might.
export function sectCampaignAllies(c, key, opts = {}) {
  const out = [], target = D.SECT_BY_KEY[key]; if (!target) return out;
  const w = ensureSectWorld(c), align = target[2], counted = new Set([key]);
  const k = mightPerStrength(c);
  if (c.ownSect) out.push({ kind: "own", label: `${c.ownSect.name} (your sect)`, might: Math.round(((c.ownSect.prestige || 0) + (c.ownSect.members || 0) * 3) * k * 0.6) });
  if (c.sectKey && sectActive(c, c.sectKey) && sectRelOf(c, c.sectKey, key) === "war") {
    counted.add(c.sectKey);
    out.push({ kind: "sect", key: c.sectKey, label: `${sectShort(c.sectKey)} (your sect, at war)`, might: Math.round(sectGarrisonMight(c, c.sectKey) * 0.35) });
  }
  for (const [ak, kind] of Object.entries(c.sectTreaties || {})) {
    if (kind !== "ally" || counted.has(ak) || !sectActive(c, ak) || w[ak]?.broken > 0) continue;
    if (sectRelOf(c, ak, key) === "ally") continue;          // they will not march on their own sworn ally
    counted.add(ak);
    out.push({ kind: "treaty", key: ak, label: `${sectShort(ak)} (sworn alliance)`, might: Math.round(sectGarrisonMight(c, ak) * 0.25) });
  }
  if (align === "demonic" && activeSuppression(c, key)) {
    for (const s of activeSects(c)) {
      const sk = s[0];
      if (s[2] !== "righteous" || counted.has(sk) || w[sk]?.broken > 0) continue;
      counted.add(sk);
      out.push({ kind: "edict", key: sk, label: `${sectShort(sk)} (answers the imperial edict)`, might: Math.round(sectGarrisonMight(c, sk) * 0.15) });
    }
  }
  const friends = (c.relationships || []).filter(n => n && n.alive && !isMortalNpc(n) && n.sectKey !== key && (n.realm || 0) >= 2
    && (n.affinity || 0) >= 40 && (isCompanion(n) || effectiveRole(n) === "disciple" || n.sworn || (effectiveRole(n) === "friend" && (n.affinity || 0) >= 60)))
    .map(n => ({ n, p: sectPw(n) })).sort((a, b) => b.p - a.p).slice(0, 4);
  for (const { n, p } of friends)
    out.push({ kind: "companion", label: `${n.name} (${n.sworn ? "sworn kin" : n.married ? "spouse" : effectiveRole(n)})`, might: Math.round(p * 0.5), nid: n.nid });
  if (opts.banners) {
    const bs = imperialBannerStatus(c, key);
    if (bs.ok) out.push({ kind: "banners", label: `Imperial Banners${bs.marshal ? `, led by Marshal ${bs.marshal === c ? "you" : bs.marshal.name}` : ""}`, might: bs.might });
  }
  return out.filter(a => a.might > 0);
}
// The full picture of a campaign before anyone commits: gate, guardians you must
// personally defeat, allies, odds, costs and consequences. opts: { banners,
// dispatch (Sovereign sends the Banners without riding), eradicate }.
export function sectCampaignPlan(c, key, opts = {}) {
  const sect = D.SECT_BY_KEY[key];
  const plan = { key, sect, ok: false, reason: "", allies: [], guardians: [], consequences: [] };
  if (!sect) { plan.reason = "No such sect."; return plan; }
  if (c.world && !Array.isArray(c.world.npcs)) ensurePopulation(c, new RNG(hashStr(`campaign|${c.name}`)));
  const w = ensureSectWorld(c), st = w[key], seat = World.sectSeat(c, key), align = sect[2], tier = sect[4] || 1;
  const dispatch = !!opts.dispatch;
  const legitWar = !!(c.sectKey && sectRelOf(c, c.sectKey, key) === "war") || c.ownSect?.threat?.key === key;
  const sanctioned = !!activeSuppression(c, key) && (isSovereign(c) || isMarshal(c));
  Object.assign(plan, { seat, align, tier, dispatch, personal: !dispatch, broken: st.broken > 0, destroyed: !!st.destroyed,
    atSeat: !!seat && c.location === seat.id, nearSeat: seatNear(c, seat), legit: legitWar || sanctioned });
  const banners = imperialBannerStatus(c, key);
  plan.banners = { ...banners, used: !!(opts.banners || dispatch) && banners.ok };
  // ---- the gate ----
  let reason = "";
  if (st.destroyed) reason = `The ${sectShort(key)} is no more — its seat lies in ruins.`;
  else if (!c.alive) reason = "The dead lead no campaigns.";
  else if (!c.awakened) reason = "Only an awakened cultivator can assault a sect.";
  else if (key === c.sectKey) reason = "You cannot march on your own sect.";
  else if (c.sectTreaties?.[key]) reason = "A sworn treaty stays your hand from this sect.";
  else if (dispatch) {
    if (!isSovereign(c)) reason = "Only the Sovereign may dispatch the Imperial Banners from afar.";
    else if (!banners.ok) reason = banners.reason;
    else if (!banners.marshal || banners.marshal === c) reason = "No Imperial Marshal stands to lead the host — appoint one, or ride at its head yourself.";
  } else {
    if ((c.realm || 0) < SECT_CAMPAIGN_MIN_REALM) reason = `Only a ${D.REALMS[SECT_CAMPAIGN_MIN_REALM][0]} cultivator or stronger dares assault a sect.`;
    else if ((c.age || 0) < 16) reason = "You are too young to make war on a sect.";
    else if (!seat) reason = "The sect's mountain seat is unknown.";
    else if (!plan.nearSeat) reason = `Travel to ${seat.name} (or a place on its roads) to lay siege.`;
    else if (opts.banners && !banners.ok) reason = banners.reason;
  }
  // ---- the field ----
  plan.allies = sectCampaignAllies(c, key, { banners: plan.banners.used });
  plan.alliedMight = plan.allies.reduce((a, x) => a + x.might, 0);
  plan.myMight = dispatch ? 0 : Math.round(power(c));
  plan.garrison = sectGarrisonMight(c, key);
  // Who you face in person: alone, the Sect Master and their foremost elder; with
  // a real host behind you, your allies tie down the master and you take an elder.
  const ms = sectMembers(c, key), share = plan.garrison ? plan.alliedMight / plan.garrison : 0;
  const master = ms[0] || null, elders = ms.slice(1).filter(n => (n.sectRank || 0) >= 3);
  let guardians;
  if (dispatch) guardians = master ? [master] : [];                         // the Marshal duels the master
  else if (share >= 0.6 && !opts.eradicate) guardians = elders.length ? [elders[0]] : master ? [master] : [];
  else if (share >= 0.25) guardians = master ? [master] : [];
  else guardians = [master, elders[0]].filter(Boolean);
  plan.guardians = guardians;
  plan.guardianMight = guardians.reduce((a, n) => a + sectPw(n), 0);
  plan.duelist = dispatch ? banners.marshal : c;
  plan.mine = plan.myMight + plan.alliedMight;
  plan.theirs = Math.max(1, sectGarrisonMight(c, key, guardians));
  const r = plan.mine / plan.theirs, rp = Math.pow(r, 1.5);
  plan.ratio = r;
  const intel = c.intel?.exposedSect === key ? 0.1 : 0;
  plan.odds = clamp(rp / (1 + rp) + intel, 0.04, 0.96);
  // Should the duel be lost, the host still fights — but against the full garrison.
  const rf = Math.pow(plan.mine / Math.max(1, plan.garrison), 1.5);
  plan.oddsFull = clamp(rf / (1 + rf) + intel, 0.04, 0.96);
  plan.overwhelming = plan.mine >= plan.garrison * 3;
  plan.canEradicate = !st.destroyed && (plan.broken || plan.overwhelming);
  plan.eradicate = !!opts.eradicate && plan.canEradicate;
  if (dispatch && plan.duelist) {
    const pm = sectPw(plan.duelist) ** 2, pg = plan.guardianMight ** 2;
    plan.duelOdds = pg ? clamp(pm / (pm + pg), 0.05, 0.95) : 0.95;
  }
  // ---- consequences ----
  const C = plan.consequences;
  if (plan.banners.used) C.push(`Imperial Banners: −${banners.cost.treasury} 💎 treasury, −${banners.cost.stability} stability`);
  if (!dispatch) C.push("1 Pursuit deed · you fight the guardians yourself — defeat in battle can kill you");
  if (align === "demonic") C.push("Purging a devil-path sect is a righteous deed (+Karma, +fame)");
  else if (plan.legit) C.push(`A sanctioned war — ${align === "righteous" ? "the orthodox world still mutters (−Karma)" : "little stain on your name"}`);
  else C.push(align === "righteous" ? "Attacking an orthodox sect unprovoked is villainy (−Karma, −reputation; the righteous renounce their pacts with you)" : "An unprovoked assault on a neutral sect (−Karma, −reputation)");
  if ((plan.banners.used || isSovereign(c)) && align !== "demonic") C.push(`The court frets: −stability, the Scholar-Officials are ${align === "righteous" ? "outraged" : "uneasy"}`);
  if (plan.eradicate) C.push(`ERADICATION — irreversible: its leaders die, its disciples scatter, ${seat ? seat.name : "its seat"} becomes ruins${align === "righteous" ? " (a grave atrocity)" : ""}`);
  plan.reason = reason;
  plan.ok = !reason;
  return plan;
}
// Kill a world NPC and seat their successor (a free cultivator, if their sect is razed).
function slayWorldNpc(c, npc, rng) {
  if (!npc || !npc.alive) return;
  npc.alive = false;
  const pop = (c.world && c.world.npcs) || [], idx = pop.indexOf(npc);
  if (idx >= 0) {
    ensureNids(c.world);
    const successor = makeReplacement(rng, npc, c);
    successor.nid = c.world._nid++;
    successor.favor = 0;
    pop[idx] = successor;
  }
  if (npc.demonic) liftDemonUnrest(c.world?.locations?.[npc.home]);
  if (npc.nobilityRank === 7) resolveImperialSuccession(c, npc, rng);
}
// Ease a place's disorder (a purge lifts the dread; prosperity starts to return).
function calmLand(loc, unrest, prosperity = 0) {
  if (!loc) return;
  World.shiftUnrest(loc, -unrest);
  if (prosperity) World.shiftProsperity(loc, prosperity);
}
function purgeDemonicLands(c, key, seatAmt, nearAmt) {
  const seat = World.sectSeat(c, key); if (!seat) return;
  calmLand(seat, seatAmt, Math.round(seatAmt / 4));
  const near = new Set([...(seat.links || []), ...World.sectTerritory(c, key).map(l => l.id)]);
  for (const id of near) if (id !== seat.id) calmLand(World.locById(c, id), nearAmt, Math.round(nearAmt / 4));
}
// Wipe a sect from the living world. opts: { by (name of the destroyer), victor
// (a sect key or "own" that takes the land), rng, record(kind, text, glyph) }.
export function eradicateSect(c, key, opts = {}) {
  return withNameGuard(c, () => eradicateSectUnguarded(c, key, opts));
}
function eradicateSectUnguarded(c, key, opts) {
  const sect = D.SECT_BY_KEY[key]; if (!sect) return null;
  const w = ensureSectWorld(c), st = w[key];
  if (st.destroyed) return null;
  const rng = opts.rng || new RNG(hashStr(`raze|${key}|${c.age}`));
  const by = opts.by || c.name, victor = opts.victor && opts.victor !== key ? opts.victor : null;
  const seat = World.sectSeat(c, key);
  // Mark it razed first, so the fallen are succeeded by free cultivators, not new disciples.
  st.destroyed = { year: c.world?.year || 0, age: c.age, by, victor: victor || null, seat: seat ? seat.id : null };
  // Members: the leadership is put to the sword; disciples die or scatter as rogues.
  const linked = new Set((c.relationships || []).map(n => n.nid).filter(nid => nid != null));
  const scatterTo = seat && (seat.links || []).length ? seat.links : null;
  let slain = 0, scattered = 0;
  const scatter = n => {
    n.sectKey = null; n.sectRank = 0;
    if (["disciple", "elder", "sectmaster"].includes(n.role)) n.role = "rogue";
    if (["Sect Master", "Grand Elder", "Elder"].includes(n.title)) n.title = null;
    if (scatterTo && n.home === seat.id) n.home = rng.choice(scatterTo);
    scattered++;
  };
  for (const n of ((c.world && c.world.npcs) || []).filter(x => x && x.alive && x.sectKey === key)) {
    if (linked.has(n.nid) || n === c || isMortalNpc(n)) scatter(n);
    else if ((n.sectRank || 0) >= 3 || rng.random() < 0.55) { slayWorldNpc(c, n, rng); slain++; }
    else scatter(n);
  }
  for (const n of c.relationships || []) if (n && n.alive && n.sectKey === key) scatter(n);
  // The sect itself.
  st.broken = 0; st.strength = 0; st.rel = {}; st.warYears = {};
  for (const k of Object.keys(w)) { if (w[k] && w[k].rel) delete w[k].rel[key]; if (w[k] && w[k].warYears) delete w[k].warYears[key]; }
  // Its seat becomes ruins; its land passes to the victor or falls free.
  if (seat) {
    seat.ruinOf = key; seat.formerType ||= seat.type; seat.type = "ruin";
    World.shiftVein(seat, -1);
  }
  for (const l of World.sectTerritory(c, key)) World.setControlSect(l, victor === "own" ? (c.ownSect ? "own" : null) : victor);
  if (sect[2] === "demonic") {
    purgeDemonicLands(c, key, 40, 15);
    for (const l of (c.world?.locations || [])) if (seat && l.biome === seat.biome && l.id !== seat.id) calmLand(l, 6);
  } else if (seat) {
    World.shiftUnrest(seat, 15); World.shiftProsperity(seat, -15);
  }
  // The player's own threads to it are cut.
  if (c.sectTreaties) delete c.sectTreaties[key];
  if (c.intel?.exposedSect === key) c.intel.exposedSect = null;
  if (c.ownSect?.threat?.key === key) c.ownSect.threat = null;
  if (c._scoutedSect === key) c._scoutedSect = null;
  const sup = c.world?.empire?.suppression;
  if (sup && sup.key === key) { sup.fulfilled = c.world.year || 0; c.world.empire.suppression = null; }
  const text = `☠ The ${sect[1].split(" (")[0]} is no more. ${by} razed ${seat ? seat.name : "its mountain seat"}; ${slain} of its cultivators were slain and ${scattered} scattered to the winds.`;
  recordHistory(c, key, seat?.id, text, victor);
  if (opts.record) opts.record("sectwar", text, "blade");
  else if (c.world) appendAnnal(c, { y: c.age, kind: "sectwar", glyph: "blade", text });
  return { slain, scattered, seat, text };
}
// Survivors rekindle a razed sect at its old seat, decades later.
export function refoundSect(c, key, rng, record = null) {
  return withNameGuard(c, () => {
    const w = ensureSectWorld(c), st = w[key], sect = D.SECT_BY_KEY[key];
    if (!st || !st.destroyed || !sect) return false;
    const seat = World.sectSeat(c, key);
    delete st.destroyed;
    st.broken = 10; st.strength = sectBaseMight(sect) * 0.3; st.rel = {}; st.warYears = {};
    if (seat) {
      seat.type = seat.formerType || "sect"; delete seat.formerType; delete seat.ruinOf;
      recordHistory(c, key, seat.id, sectShort(key) + " reopened its gates at " + seat.name + ".");
      World.setControlSect(seat, key);
    }
    if (seat && c.world && Array.isArray(c.world.npcs)) {
      ensureNids(c.world);
      const tier = sect[4] || 1, masterRealm = Math.min(D.REALMS.length - 1, 4 + tier);
      const add = npc => { npc.nid = c.world._nid++; c.world.npcs.push(npc); };
      add(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: 5, role: "sectmaster", title: "Sect Master", realm: masterRealm, age: rng.randint(260, 520) }));
      for (let i = 0; i < 2; i++) add(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: i === 0 ? 4 : 3, role: "elder", title: i === 0 ? "Grand Elder" : "Elder", realm: Math.max(3, masterRealm - rng.randint(1, 2)) }));
      for (let i = 0; i < 8; i++) add(makeWorldNpc(rng, { home: seat.id, sectKey: key, sectRank: i < 2 ? 1 : 0, role: "disciple", realm: rng.randint(1, 3), age: rng.randint(16, 40) }));
    }
    const text = `From the ashes of ${seat ? seat.name : "its old seat"}, scattered survivors have rekindled the ${sect[1].split(" (")[0]}.`;
    if (record) record("sect", text, "lotus");
    else if (c.world) appendAnnal(c, { y: c.age, kind: "sect", glyph: "lotus", text });
    return true;
  });
}
// Launch a campaign: validate, pay the Banners' costs, remember the plan for the
// battle's resolution. Returns { ok, plan, messages }.
export function beginSectCampaign(c, key, opts = {}) {
  const plan = sectCampaignPlan(c, key, opts);
  if (!plan.ok) return { ok: false, plan, messages: [plan.reason] };
  const msgs = [];
  if (plan.banners.used) {
    const empire = c.world.empire, cost = plan.banners.cost;
    empire.treasury -= cost.treasury;
    empire.stability = clamp((empire.stability ?? 70) - cost.stability, 0, 100);
    msgs.push(`🐉 The Imperial Banners are raised against the ${sectShort(key)} (−${cost.treasury} 💎 treasury, −${cost.stability} stability).`);
  }
  c._campaign = { key, opts: { banners: !!opts.banners, dispatch: !!opts.dispatch, eradicate: !!opts.eradicate }, age: c.age,
    odds: plan.odds, oddsFull: plan.oddsFull, eradicate: plan.eradicate, guardians: plan.guardians.map(n => n.nid).filter(x => x != null), banners: plan.banners.used,
    legit: plan.legit, allies: plan.allies.map(a => a.kind) };
  const others = plan.allies.filter(a => !(plan.dispatch && a.kind === "banners")).length;
  msgs.unshift(`⚔ ${plan.dispatch ? "The Imperial Banners march" : "You march"} on the ${sect1(key)}${others ? ` with ${others} allied host${others > 1 ? "s" : ""}` : plan.dispatch ? "" : " alone"}. [field ${Math.round(plan.odds * 100)}%]`);
  return { ok: true, plan, messages: msgs };
}
const sect1 = key => D.SECT_BY_KEY[key][1].split(" (")[0];
// Apply the aftermath for the player. outcome: "win" (the guardians fell),
// "lose" / "flee" (the assault was thrown back). Returns messages.
export function concludeSectCampaign(c, rng, outcome) {
  const cam = c._campaign; delete c._campaign;
  if (!cam) return [];
  const key = cam.key, sect = D.SECT_BY_KEY[key], w = ensureSectWorld(c), st = w[key];
  if (!sect || st.destroyed) return [];
  const align = sect[2], tier = sect[4] || 1, empire = c.world?.empire, msgs = [];
  const guardians = cam.guardians.map(nid => npcByNid(c, nid)).filter(n => n && n.alive);
  const imperial = cam.banners || isSovereign(c);
  // "win": the guardians fell; "duel_lost": the host's champion fell but the host
  // still fights the full garrison; "lose"/"flee": the assault was thrown back.
  const won = outcome === "win" ? rng.random() < cam.odds
    : outcome === "duel_lost" ? rng.random() < (cam.oddsFull ?? 0) : false;
  if (outcome === "win") for (const g of guardians) slayWorldNpc(c, g, rng);
  const villain = align !== "demonic" && !cam.legit;
  if (!won) {
    const names = guardians.length ? guardians.map(g => g.name).join(" and ") : "their guardians";
    if (outcome === "win") msgs.push(`Your blade fells ${names}, but the ${sect1(key)}'s host holds the mountain gate and drives your banners back.`);
    else if (outcome === "duel_lost") msgs.push(`With ${names} still standing, the ${sect1(key)} holds the mountain gate and drives your banners back.`);
    else msgs.push(`✗ The ${sect1(key)} throws back your assault.`);
    if (c.alive && !cam.opts.dispatch) c.hp = Math.max(1, (c.hp || 1) - (c.maxHp || 1) * 0.25);
    c.reputation = Math.max(-200, (c.reputation || 0) - 4);
    if (villain) c.karma -= 3;
    st.strength = clamp(st.strength * rng.uniform(1.04, 1.12), 0, sectBaseMight(sect) * 2.6);
    if (c.ownSect && cam.allies.includes("own")) { c.ownSect.prestige = Math.max(0, c.ownSect.prestige - rng.randint(10, 25)); c.ownSect.members = Math.max(0, c.ownSect.members - rng.randint(1, 5)); }
    if (cam.banners && empire) empire.stability = clamp(empire.stability - 4, 0, 100);
    note(c, `Failed to take the ${sect[1]}.`);
    return msgs;
  }
  const wasBroken = st.broken > 0;
  const stones = Math.round((60 + tier * 45) * (wasBroken ? 0.4 : 1) * rng.uniform(0.8, 1.25));
  c.spiritStones = (c.spiritStones || 0) + stones;
  let fame = 0;
  if (cam.eradicate) {
    const res = eradicateSect(c, key, { by: c.name, victor: c.ownSect ? "own" : (c.sectKey && sectRelOf(c, c.sectKey, key) === "war" ? c.sectKey : null), rng });
    msgs.push(`☠ The ${sect1(key)} is ERADICATED. ${res ? `${res.slain} of its cultivators fall; ${res.scattered} flee as masterless rogues.` : ""} (+${stones} 💎 plundered)`);
    if (align === "demonic") { c.karma += 12; fame = gainFame(c, 20 + tier * 5); }
    else if (align === "righteous") { c.karma -= cam.legit ? 10 : 22; c.reputation -= cam.legit ? 8 : 25; }
    else { c.karma -= cam.legit ? 4 : 10; c.reputation -= cam.legit ? 3 : 10; }
    const art = randomArtifact(c, rng, null, { element: align === "demonic" ? "Dark" : regionElement(c) });
    if (art) pushAll(msgs, acquireArtifact(c, art));
    const scripture = (D.SECT_METHODS[key]?.scriptures || []).map(x => x[0]).filter(k => methodOf(k) && !(c.cultivationMethods || []).includes(k)).pop();
    if (scripture) { ensureCultivationMethods(c); pushAll(msgs, [`📜 From the burning Scripture Pavilion you carry off the ${methodOf(scripture).name}.`, ...(learnCultivationMethod(c, scripture, "plundered scripture pavilion") || [])]); }
    const art2 = (D.SECT_ARTS[key] || []).map(a => a[0]).find(t => D.TECHNIQUES[t] && !c.techniques.includes(t));
    if (art2) { c.techniques.push(art2); msgs.push(`☯ Among the spoils: the sect art ${D.TECHNIQUES[art2][0]}.`); }
    if (imperial && empire) {
      if (align === "demonic") { shiftFaction(empire, "martial", 6); empire.stability = clamp(empire.stability + 4, 0, 100); }
      else { empire.stability = clamp(empire.stability - (align === "righteous" ? 12 : 6), 0, 100); for (const f of Object.keys(COURT_FACTIONS)) shiftFaction(empire, f, -5); }
    }
    note(c, `Eradicated the ${sect[1]}.`);
  } else {
    if (wasBroken) st.broken += rng.randint(3, 6);
    else { st.broken = rng.randint(8, 15); st.strength = Math.max(sectBaseMight(sect) * 0.25, st.strength * 0.3); }
    if (c.ownSect) { conquerTerritory(c, "own", key, rng); (c.ownSect.conquered ||= []).includes(key) || c.ownSect.conquered.push(key); c.ownSect.prestige += Math.round((20 + tier * 10) * (wasBroken ? 0.3 : 1)); }
    else if (c.sectKey && sectRelOf(c, c.sectKey, key) === "war") { conquerTerritory(c, c.sectKey, key, rng); w[c.sectKey].rel[key] = w[key].rel[c.sectKey] = "rival"; c.contribution = (c.contribution || 0) + 20 + tier * 8; }
    if (align === "demonic") { c.karma += 5; fame = gainFame(c, 8 + tier * 3); purgeDemonicLands(c, key, 20, 6); }
    else if (cam.legit) { c.karma -= align === "righteous" ? 2 : 0; fame = gainFame(c, 4 + tier); }
    else if (align === "righteous") { c.karma -= 8; c.reputation -= 10; }
    else { c.karma -= 4; c.reputation -= 5; }
    if (imperial && empire) {
      if (align === "demonic") { shiftFaction(empire, "martial", 4); empire.stability = clamp(empire.stability + 2, 0, 100); }
      else { empire.stability = clamp(empire.stability - (align === "righteous" ? 6 : 3), 0, 100); shiftFaction(empire, "scholars", align === "righteous" ? -6 : -3); }
    }
    if (rng.random() < 0.3) { const art = randomArtifact(c, rng, null, { element: align === "demonic" ? "Dark" : regionElement(c) }); if (art) pushAll(msgs, acquireArtifact(c, art)); }
    msgs.unshift(`✦ Victory! The ${sect1(key)} is ${wasBroken ? "scattered anew" : "broken"}; its gates fall to your banners. (+${stones} 💎${fame ? `, +${fame} fame` : ""})`);
    if (c.world) appendAnnal(c, { y: c.age, kind: "sectwar", glyph: "blade", text: `${c.name} stormed the ${sect1(key)} and ${wasBroken ? "scattered its remnants" : "broke it"}${cam.banners ? " beneath the Imperial Banners" : ""}.` });
    note(c, `Stormed the ${sect[1]}.`);
  }
  // The orthodox world closes ranks against one who wars on its own.
  if (align === "righteous" && !cam.legit && c.sectTreaties) {
    const renounced = Object.keys(c.sectTreaties).filter(k => SECT_ALIGN_OF(k) === "righteous");
    for (const k of renounced) delete c.sectTreaties[k];
    if (renounced.length) msgs.push(`The orthodox sects renounce their pacts with you (${renounced.map(sectShort).join(", ")}).`);
  }
  return msgs;
}
// A campaign resolved without a battle screen: the Sovereign dispatching the
// Banners (the Marshal duels the Sect Master), or an NPC Sovereign's host.
export function dispatchImperialBanners(c, rng, key, opts = {}) {
  const begun = beginSectCampaign(c, key, { ...opts, dispatch: true, banners: true });
  if (!begun.ok) return begun.messages;
  const plan = begun.plan, marshal = plan.duelist;
  const duelWon = rng.random() < (plan.duelOdds ?? 0.5);
  const msgs = [...begun.messages];
  if (duelWon) msgs.push(`Marshal ${marshal.name} cuts down ${plan.guardians[0] ? plan.guardians[0].name : "the sect's champion"} before the mountain gate!`);
  else {
    msgs.push(`Marshal ${marshal.name} is bested by ${plan.guardians[0] ? plan.guardians[0].name : "the sect's champion"}.`);
    if (marshal !== c && rng.random() < 0.3) { slayWorldNpc(c, marshal, rng); msgs.push(`☠ Marshal ${marshal.name} falls on the field.`); }
  }
  return [...msgs, ...concludeSectCampaign(c, rng, duelWon ? "win" : "duel_lost")];
}
// The Sovereign names a sect for suppression (剿灭令). Against a devil-path sect it
// rallies the court and the orthodox sects; against an orthodox or neutral sect it
// bruises stability and the factions. NPC Sovereigns pass { actor }.
export function issueSuppressionEdict(c, key, opts = {}) {
  const actor = opts.actor || c;
  const sect = D.SECT_BY_KEY[key];
  if (!sect || !sectActive(c, key)) return celestialResult(false, "No such standing sect.");
  if (actor === c && !isSovereign(c)) return celestialResult(false, "Only the Sovereign may issue an Edict of Suppression.");
  if (actor === c && key === c.sectKey) return celestialResult(false, "You cannot proscribe your own sect.");
  const empire = ensureEmpire(c); if (!empire) return celestialResult(false, "There is no Imperial Court.");
  const cur = activeSuppression(c);
  if (cur) return celestialResult(false, `An Edict of Suppression against the ${sectShort(cur.key)} already stands.`);
  const align = sect[2], seat = World.sectSeat(c, key);
  empire.suppression = { key, year: c.world.year || 0, age: c.age, issuer: actor.name };
  if (align === "demonic") {
    shiftFaction(empire, "martial", 6); shiftFaction(empire, "scholars", 3);
    empire.stability = clamp(empire.stability + 3, 0, 100);
    if (actor === c) { c.karma += 3; c.nobility.mandate = clamp((c.nobility.mandate || 0) + 4, 0, 100); }
    if (seat) calmLand(seat, 8);
  } else {
    const hit = align === "righteous" ? 10 : 5;
    empire.stability = clamp(empire.stability - hit, 0, 100);
    shiftFaction(empire, "scholars", -hit); shiftFaction(empire, "nobility", -Math.round(hit / 2));
    if (actor === c) { c.karma -= align === "righteous" ? 6 : 2; c.nobility.mandate = clamp((c.nobility.mandate || 0) - Math.round(hit * 0.8), 0, 100); }
  }
  const text = `🐉 By imperial edict, the ${sect[1].split(" (")[0]} is proscribed — the realm's banners are summoned to suppress it (剿灭令).`;
  empire.edicts.push({ age: c.age, key: "suppression", name: `Edict of Suppression: ${sectShort(key)}`, cn: "剿灭令", issuer: actor.name, note: align === "demonic" ? "The devil-path sect is declared an enemy of the throne; the orthodox sects are summoned to the Banners." : "An orthodox heart recoils — the court murmurs against warring on a lawful sect." });
  appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  return celestialResult(true, text);
}
// NPC parity: a reigning NPC Sovereign may proscribe a devil-path sect and send the
// Banners against it — the very functions the player uses. Called from the court tick.
function npcImperialSuppression(c, empire, rng) {
  const sup = activeSuppression(c);
  if (sup) {
    if (sup.key === c.sectKey || rng.random() >= 0.15) return;
    const cost = imperialBannerCost(sup.key);
    if ((empire.treasury || 0) < cost.treasury * 2) return;
    const sect = D.SECT_BY_KEY[sup.key], w = ensureSectWorld(c), st = w[sup.key];
    const marshal = imperialPersonByKey(c, empire.offices?.marshal);
    const bm = imperialBannerMight(c).might, theirs = sectGarrisonMight(c, sup.key);
    const r = bm / Math.max(1, theirs), rp = Math.pow(r, 1.5), odds = clamp(rp / (1 + rp), 0.04, 0.9);
    empire.treasury -= cost.treasury;
    empire.stability = clamp(empire.stability - cost.stability, 0, 100);
    if (rng.random() < odds) {
      if (st.broken > 0 && odds >= 0.75 && rng.random() < 0.5) eradicateSect(c, sup.key, { by: `the Imperial Banners${marshal && marshal !== c ? ` under Marshal ${marshal.name}` : ""}`, rng });
      else {
        st.broken = Math.max(st.broken, rng.randint(8, 12)); st.strength = sectBaseMight(sect) * 0.25;
        if (sect[2] === "demonic") purgeDemonicLands(c, sup.key, 20, 6);
        appendAnnal(c, { y: c.age, kind: "sectwar", glyph: "blade", text: `The Imperial Banners storm the ${sectShort(sup.key)} and break it at its mountain gate.` });
      }
    } else appendAnnal(c, { y: c.age, kind: "sectwar", glyph: "blade", text: `The Imperial Banners are thrown back from the gates of the ${sectShort(sup.key)}.` });
    return;
  }
  if (rng.random() >= 0.01) return;
  const targets = activeSects(c).filter(s => s[2] === "demonic" && s[0] !== c.sectKey);
  if (!targets.length) return;
  issueSuppressionEdict(c, rng.choice(targets)[0], { actor: getSittingSovereign(c)?.person || { name: "The Sovereign" } });
}
// Where the land's unrest settles once nothing new presses on it — and what
// presses on it now: a devil-path sect's shadow, demons in residence, an edict.
export function regionalOrder(c, loc) {
  if (!loc) return { unrest: 0, prosperity: 50, factors: [] };
  const base = World.orderBaseline(loc), factors = [];
  let unrest = base.unrest;
  const ctl = loc.controlSect;
  if (ctl && ctl !== "own" && sectActive(c, ctl) && SECT_ALIGN_OF(ctl) === "demonic") {
    const broken = (c.sectWorld?.[ctl]?.broken || 0) > 0, suppressed = !!activeSuppression(c, ctl);
    const add = broken ? 6 : suppressed ? 12 : 22;
    unrest += add;
    factors.push(`${sectShort(ctl)} ${broken ? "(broken)" : suppressed ? "(under imperial suppression)" : "(devil-path sect)"} +${add}`);
  }
  const demons = ((c.world && c.world.npcs) || []).filter(n => n && n.alive && n.demonic && n.home === loc.id).length;
  if (demons) { unrest += demons * 8; factors.push(`${demons} demon${demons > 1 ? "s" : ""} in residence +${demons * 8}`); }
  unrest = clamp(unrest, 0, 95);
  const prosperity = clamp(base.prosperity - Math.max(0, unrest - 35) * 0.6, 5, 95);
  return { unrest: Math.round(unrest), prosperity: Math.round(prosperity), factors };
}
// The land heals: each year unrest eases toward its settled level and prosperity
// recovers toward what the order allows (never worsening a place on its own).
// Wars, demons and calamities still push it the other way.
function settleRegionalOrder(c) {
  for (const loc of (c.world?.locations || [])) {
    const o = regionalOrder(c, loc), u = loc.unrest || 0, p = loc.prosperity ?? 50;
    if (u > o.unrest) loc.unrest = Math.max(o.unrest, Math.round(u - Math.max(1, (u - o.unrest) * 0.08)));
    if (p < o.prosperity) loc.prosperity = Math.min(o.prosperity, Math.round(p + Math.max(1, (o.prosperity - p) * 0.08)));
  }
}

/* ----------------------- sect arts (传功) ------------------------------- */
export const sectArts = c => (c.sectKey && D.SECT_ARTS[c.sectKey]) || [];
// Learn one of your sect's arts: gated by your rank, paid in contribution.
export function learnSectArt(c, techKey) {
  if (!c.sectKey) return ["You belong to no sect."];
  const entry = (D.SECT_ARTS[c.sectKey] || []).find(a => a[0] === techKey);
  if (!entry) return ["Your sect does not teach that art."];
  const [key, minRank, cost] = entry;
  if (c.techniques.includes(key)) return [`You have already mastered the ${D.TECHNIQUES[key][0]}.`];
  if (c.sectRank < minRank) return [`The ${D.TECHNIQUES[key][0]} is taught only to ${D.SECT_RANKS[minRank][0]} and above.`];
  if (c.contribution < cost) return [`The ${D.TECHNIQUES[key][0]} costs ${cost} contribution; you have ${c.contribution}.`];
  c.contribution -= cost; c.techniques.push(key);
  note(c, `Learned the sect art ${D.TECHNIQUES[key][0]}.`);
  return [`☯ The sect imparts its art — you learn the ${D.TECHNIQUES[key][0]}! (${D.TECHNIQUES[key][4]})`];
}

/* --------------------- forging your own arts (创功) --------------------- *
 * The pinnacle of dao mastery: weave an original technique from your own
 * element and insight. Demanding in attributes and materials, and never sure. */
const round2 = v => Math.round(v * 100) / 100;
const forgeMag = c => clamp((c.comprehension + c.soul) / 200 + (c.realm || 0) * 0.04 + (c.daoInsight || 0) * 0.02, 0.5, 1.6);
export const forgeTechCap = c => Math.min(6, Math.floor((c.comprehension || 0) / 40) + Math.floor((c.realm || 0) / 2));
export const FORGE_STYLES = {
  strike:  { label: "Strike",  desc: "a clean elemental blow" },
  torrent: { label: "Torrent", desc: "a flurry of three quick strikes" },
  ruin:    { label: "Ruin",    desc: "one devastating, draining blow" },
  ward:    { label: "Ward",    desc: "a defensive art — shield & regeneration" },
  mend:    { label: "Mend",    desc: "a healing art that cleanses wounds" },
};
export function canForgeTech(c) {
  if (!c.awakened) return [false, "Your dao is not yet awakened."];
  if ((c.realm || 0) < 3) return [false, "Reach Foundation Establishment before you dare forge an original art."];
  if ((c.comprehension || 0) < 80) return [false, "Forging an art demands rare insight — at least 80 Comprehension."];
  if ((c.soul || 0) < 70) return [false, "Your spiritual sense is too dim to model a new art — at least 70 Soul Sense."];
  if ((c.customTechs || []).length >= forgeTechCap(c)) return [false, `Your mind can hold no more than ${forgeTechCap(c)} self-forged arts — deepen your Comprehension and realm.`];
  return [true, null];
}
const FORGED_FOOTPRINTS = {
  ruin: { shape: "line", range: 2, push: 1 },
  torrent: { shape: "blast", range: 3, radius: 1 },
  strike: { shape: "single", range: 2 },
  ward: { shape: "self", range: 0 },
  mend: { shape: "self", range: 0 },
};

// Older saves carry the skill's effects but did not record its style or footprint.
export function forgedSkill(skill) {
  if (skill.shape) return skill;
  const style = skill.type === "defend" ? "ward" : skill.type === "heal" ? "mend"
    : skill.pierce ? "ruin" : skill.hits > 1 ? "torrent" : "strike";
  return { ...FORGED_FOOTPRINTS[style], ...skill };
}

// A deterministic spec for the art your nature + choices would yield: its combat
// skill, passive bonuses, material cost, and odds of success.
export function forgeTechSpec(c, element, style, name) {
  const mag = forgeMag(c);
  const elem = element && element !== "none" ? element : null;
  const nm = (name && name.trim()) || "Nameless Art";
  let skill, tier, qi;
  if (style === "ruin") { skill = { dmg: round2(0.85 + mag * 0.28), pierce: 0.4, element: elem, self: { type: "weaken", turns: 1, value: 0.3 } }; qi = Math.round(28 + mag * 8); tier = 3; }
  else if (style === "torrent") { skill = { dmg: round2(0.20 + mag * 0.07), hits: 3, element: elem }; qi = Math.round(20 + mag * 5); tier = 2; }
  else if (style === "ward") { skill = { type: "defend", shield: round2(0.15 + mag * 0.06), self: { type: "regen", turns: 3, value: round2(0.03 + mag * 0.02) }, qiRestore: 0.1 }; qi = Math.round(12 + mag * 3); tier = 2; }
  else if (style === "mend") { skill = { type: "heal", heal: round2(0.18 + mag * 0.09), cleanse: true, qiRestore: 0.08 }; qi = Math.round(16 + mag * 5); tier = 2; }
  else { skill = { dmg: round2(0.42 + mag * 0.2), element: elem }; qi = Math.round(14 + mag * 6); tier = mag > 1.1 ? 3 : 2; }
  const key = "custom_" + Math.floor(Math.random() * 1e9).toString(36) + (c.customTechs || []).length;
  skill = forgedSkill(skill);
  skill.id = key; skill.tech = key; skill.name = nm; skill.qi = qi;
  skill.desc = `Your own forged art${elem ? ` of ${elem}` : ""} — ${FORGE_STYLES[style] ? FORGE_STYLES[style].desc : "a clean blow"}.`;
  const qiBonus = round2(0.04 + mag * 0.10), atkPct = Math.round(4 + mag * 9);
  const stones = Math.round(140 + tier * 180 + mag * 220), herbs = Math.round(15 + tier * 12);
  const attuned = elem && c.root && c.root.elements && c.root.elements.includes(elem);
  const chance = clamp(0.32 + c.comprehension / 300 + c.soul / 400 + (c.daoInsight || 0) * 0.04 + (attuned ? 0.1 : 0), 0.2, 0.95);
  return { key, name: nm, element: elem, tier, qiBonus, atkPct, blurb: skill.desc, skill, stones, herbs, chance };
}
export function forgeTech(c, rng, element, style, name) {
  const [ok, reason] = canForgeTech(c); if (!ok) return [reason];
  const spec = forgeTechSpec(c, element, style, name);
  if (c.spiritStones < spec.stones) return [`You lack the spirit stones to model the qi-formation: need ${spec.stones} (have ${c.spiritStones}).`];
  if (c.herbs < spec.herbs) return [`You lack the spirit herbs to brew the medium: need ${spec.herbs} (have ${c.herbs}).`];
  c.spiritStones -= spec.stones; c.herbs -= spec.herbs;
  const msgs = [`You seal yourself away to forge the ${spec.name}${spec.element ? ` of ${spec.element}` : ""}, weaving qi into a wholly new shape... [${Math.floor(spec.chance * 100)}%]`];
  if (rng.random() <= spec.chance) {
    c.customTechs = c.customTechs || [];
    c.customTechs.push({ key: spec.key, name: spec.name, element: spec.element, tier: spec.tier, qiBonus: spec.qiBonus, atkPct: spec.atkPct, blurb: spec.blurb, skill: spec.skill });
    note(c, `Forged an original art: ${spec.name}.`);
    msgs.push(`☯ Eureka — the formation holds! You forge the ${spec.name}, an art wholly your own, now yours to wield and to teach. (${spec.skill.desc})`);
  } else {
    const back = Math.round(spec.stones * 0.4); c.spiritStones += back;
    c.comprehension = Math.min(160, c.comprehension + 1);
    msgs.push(`✗ The qi-formation collapses before it sets. You salvage ${back} stones from the wreckage — and the failure sharpens your understanding.`);
  }
  return msgs;
}
// Look up any technique (standard or self-forged) by key.
export function techTier(c, key) { return D.TECHNIQUES[key] ? D.TECHNIQUES[key][1] : ((c.customTechs || []).find(ct => ct.key === key) || { tier: 1 }).tier; }
export function techName(c, key) { return D.TECHNIQUES[key] ? D.TECHNIQUES[key][0] : ((c.customTechs || []).find(ct => ct.key === key) || { name: "a lost art" }).name; }

/* ------------------ your sect's library (藏经阁) ----------------------- *
 * A founder enshrines arts they have mastered; each enriches the sect's
 * teachings, lifting its prestige and its standing in the world's wars. */
export function assignableSectTechs(c) {
  if (!c.ownSect) return [];
  const lib = (c.ownSect.library || []).map(e => e.key);
  const out = [];
  for (const t of c.techniques) if (D.TECHNIQUES[t] && t !== "basic_breathing" && !lib.includes(t)) out.push({ key: t, name: D.TECHNIQUES[t][0], tier: D.TECHNIQUES[t][1] });
  for (const ct of (c.customTechs || [])) if (!lib.includes(ct.key)) out.push({ key: ct.key, name: ct.name, tier: ct.tier, custom: true });
  return out;
}
export function assignSectTech(c, key) {
  if (!c.ownSect) return ["You lead no sect."];
  c.ownSect.library = c.ownSect.library || [];
  if (c.ownSect.library.some(e => e.key === key)) return ["That art already stands in the sect library."];
  const known = c.techniques.includes(key) || (c.customTechs || []).some(ct => ct.key === key);
  if (!known) return ["You can only enshrine arts you yourself have mastered."];
  const tier = techTier(c, key), nm = techName(c, key);
  c.ownSect.library.push({ key, name: nm, tier });
  const boost = tier * 6;
  c.ownSect.prestige += boost;
  note(c, `Enshrined ${nm} in the ${c.ownSect.name}'s library.`);
  return [`You enshrine the ${nm} in your sect's library; its disciples will train in it for generations. (+${boost} prestige)`];
}
export const sectLibrary = c => (c.ownSect && c.ownSect.library) || [];
export const sectLibraryBonus = s => (s && s.library) ? s.library.reduce((a, e) => a + (e.tier || 1), 0) : 0;
export function tournament(c, rng) {
  if (!c.sectKey) return ["Only sect disciples may enter the sect tournament."];
  const rounds = 4;
  const msgs = [`⚑ The ${sectName(c)} grand tournament begins! 16 contenders enter.`];
  let placement = 16, won = 0;
  for (let r = 1; r <= rounds; r++) {
    const remaining = 16 / Math.pow(2, r - 1);
    // Match the tactical bracket's rise from ordinary disciples to the champion.
    const factor = r === rounds ? 1.4 : 0.85 + r * 0.10;
    const opp = basePower(c) * rng.uniform(0.75, 1.05) * factor;
    const you = power(c) * rng.uniform(0.85, 1.25) * (1 + c.luck / 350);
    const label = { 16: "Round of 16", 8: "Quarter-final", 4: "Semi-final", 2: "Final" }[remaining] || `Round ${r}`;
    if (you >= opp) { won++; placement = remaining / 2; msgs.push(`  ${label}: victory! You advance.`); }
    else { msgs.push(`  ${label}: defeated. You take a beating but survive.`); c.hp = Math.max(1.0, c.hp - c.maxHp * rng.uniform(0.15, 0.35)); break; }
  }
  pushAll(msgs, tournamentRewards(c, rng, placement, won));
  return msgs;
}
function tournamentRewards(c, rng, placement, won) {
  let title = null;
  for (const [cut, name] of D.TOURNAMENT_TITLES) if (placement <= cut) { title = name; break; }
  const contribution = won * 40 + (placement === 1 ? 120 : 0);
  const rep = won * 3 + (placement === 1 ? 20 : 0);
  const stones = won * 15;
  c.contribution += contribution; c.reputation += rep; c.spiritStones += stones;
  const msgs = [`  Tournament over — you finish in the top ${Math.max(placement, 1)}.`,
    `  Rewards: +${contribution} contribution, +${stones} spirit stones.`];
  if (placement === 1) { c.pills += 3; c.breakthroughPills += 1; msgs.push("  As Champion you are awarded a Foundation Breakthrough Pill and 3 Qi-Gathering Pills!"); }
  if (title) {
    const honour = `Tournament ${title}`;
    if (!c.titles.includes(honour)) c.titles.push(honour);
    note(c, `Placed as ${title} in the ${sectName(c)} tournament.`);
    msgs.push(`  ✦ You earn the title: ${title}!`);
    if (placement <= 2 && findNpc(c, "companion") === null && rng.random() < 0.3 + c.charm / 400.0) {
      const npc = { name: freshNpcName(c, rng), role: "companion", affinity: 35, power: power(c) * rng.uniform(0.7, 1.3), alive: true };
      c.relationships.push(npc); msgs.push(`  Your brilliance catches the eye of ${npc.name}, who seeks you out afterward...`);
    }
  }
  return msgs;
}

/* ----------------------------- relationships ----------------------------- */
// Two different people never share a full name while both live: a namesake reads
// as the same person listed twice. While a name guard is active (the world's
// people, your bonds and your clan roster), every new name avoids those in use —
// after a few tries it takes a two-character given name, of which there are many.
let nameGuard = null;
export function namesInUse(c) {
  const taken = new Set();
  if (!c) return taken;
  if (c.name) taken.add(c.name);
  const pop = c.world && Object.getOwnPropertyDescriptor(c.world, "npcs")?.value;
  for (const list of [c.relationships, c.clan?.kinsmen, Array.isArray(pop) ? pop : null])
    for (const n of list || []) if (n?.alive && n.name) taken.add(n.name);
  return taken;
}
// Run fn with names guarded against everyone alive around c (reusing an outer guard).
export function withNameGuard(c, fn) {
  if (nameGuard) return fn();
  nameGuard = namesInUse(c);
  try { return fn(); } finally { nameGuard = null; }
}
const rollGiven = (rng, tries) => {
  let given = rng.choice(D.GIVEN_FIRST);
  if (rng.random() < 0.5 || tries >= 3) given += rng.choice(D.GIVEN_SECOND);
  return given;
};
export function npcName(rng) {
  for (let tries = 0; ; tries++) {
    const given = rollGiven(rng, tries);
    const name = `${rng.choice(D.SURNAMES)} ${given}`;
    if (!nameGuard?.has(name) || tries >= 40) { nameGuard?.add(name); return name; }
  }
}
export function givenName(rng) { return rollGiven(rng, 0); }
// A full name for someone of a known surname (a child, a kinsman), free of namesakes.
export function kinName(rng, surname) {
  for (let tries = 0; ; tries++) {
    // A collision with a name elsewhere must not reroll the rest of a family.
    const names = tries ? new RNG(hashStr(surname + "|" + rng.s + "|" + tries)) : rng;
    const name = `${surname} ${rollGiven(names, tries)}`;
    if (!nameGuard?.has(name) || tries >= 40) { nameGuard?.add(name); return name; }
  }
}
// Player-facing creations: a stranger's or a relative's name, unique among the living.
export const freshNpcName = (c, rng) => withNameGuard(c, () => npcName(rng));
export const freshKinName = (c, rng, surname) => withNameGuard(c, () => kinName(rng, surname));
export function findNpc(c, role) { return c.relationships.find(n => n.role === role && n.alive) || null; }
export const npcStatus = n => D.relationshipLabel(n.affinity);
// A Court Officeholder keeps their personal bond under beforeCourt.role while their
// public role reads "court" — these helpers see through the office to the bond.
export const effectiveRole = n => n?.beforeCourt?.role || n?.role || null;
export const isCompanion = n => !!(n && (effectiveRole(n) === "companion" || n.married));
function adjust(n, d) { n.affinity = clamp(n.affinity + d, -100, 100); }

// The People-tab label of a bond: friend / mentor (informal guidance) / sworn
// sibling / formal master are distinct relationships.
export function npcRoleLabel(n) {
  const role = effectiveRole(n);
  if (role === "friend" && n?.sworn) return D.ROLE_LABEL.sworn;
  if (role === "friend" && n?.mentor) return D.ROLE_LABEL.mentor;
  return D.ROLE_LABEL[n?.role] || n?.role;
}

/* ----------------------- formal discipleship (拜师) ------------------------
 * A master is never acquired by accident. Friendship, a kind word or a high
 * bond can at most move a senior cultivator to OFFER to take you as a personal
 * disciple; the offer then waits on c.discipleOffer for you to accept or decline
 * through the life-event choice card ("discipleship_offer"). You may also ask a
 * senior to accept you (requestDiscipleship). Who would offer weighs your talent,
 * the bond, an existing master, sect loyalty, family authority over a minor,
 * alignment, the realm gap, temperament and whether their method suits you. */
export const DISCIPLE_OFFER_COOLDOWN = 5;   // years before someone you refused asks again
export const hasFormalMaster = c => (c.relationships || []).some(n => n && n.alive && effectiveRole(n) === "master");
const BOND_BLOCKS_DISCIPLESHIP = new Set(["master", "disciple", "companion", "enemy", "nemesis", "family", "court"]);
// Is `npc` someone who could take c as a formal disciple? { ok, reason, score }.
export function discipleshipFit(c, npc) {
  const no = reason => ({ ok: false, reason, score: 0 });
  if (!c || !npc || !npc.alive) return no("They are beyond such bonds now.");
  if ((c.age || 0) < D.ageMin("apprentice")) return no(`No master takes a disciple before their Awakening (age ${D.ageMin("apprentice")}).`);
  if (hasFormalMaster(c)) return no("You already have a master; to seek another would betray them.");
  const role = effectiveRole(npc);
  if (BOND_BLOCKS_DISCIPLESHIP.has(role) || isCompanion(npc) || /^(Mother|Father|Son|Daughter|Brother|Sister)/.test(npc.kin || ""))
    return no(`${npc.name} is not someone who could be your master.`);
  if (isMortalNpc(npc) || npc.geno?.rootKey === "none" && !(npc.bodyRealm > 0)) return no(`${npc.name} walks no cultivation path to teach.`);
  const gap = (npc.realm || 0) - (c.realm || 0);
  if (gap < 2) return no(`${npc.name} stands too near your own realm to be your master.`);
  if ((npc.age ?? 30) < D.COMING_OF_AGE) return no(`${npc.name} is too young to take disciples.`);
  if (c.sectKey && npc.sectKey && npc.sectKey !== c.sectKey && npc.sectKey !== "own")
    return no(`${npc.name} is bound to another sect; your own would call it betrayal.`);
  if (isDevilAligned(npc) !== isDevilAligned(c))
    return no(isDevilAligned(npc) ? `${npc.name} walks the devil path — no orthodox disciple may kneel to them.` : `${npc.name} will not teach one steeped in the devil path.`);
  if (npc.discipleDeclinedAge != null && (c.age || 0) - npc.discipleDeclinedAge < DISCIPLE_OFFER_COOLDOWN)
    return no(`You refused ${npc.name} only recently.`);
  // A minor's family must not object (family authority).
  if ((c.age || 0) < D.COMING_OF_AGE) {
    const parents = (c.relationships || []).filter(n => n.alive && (n.kin === "Father" || n.kin === "Mother"));
    if (parents.length && parents.every(p => (p.affinity || 0) < -20)) return no("Your parents forbid you to kneel to a stranger.");
  }
  const t = tmpr(npc);
  const aff = npc.affinity || 0;
  const talent = talentTier(c);
  const methodFit = npc.methodKey && methodOf(npc.methodKey) ? methodCompatibility(c, npc.methodKey).mult : 1;
  const score = aff / 100 + talent * 0.08 + (c.comprehension || 0) / 600 + Math.min(4, gap) * 0.03
    + (methodFit >= 1 ? 0.06 : methodFit > 0 ? 0 : -0.15) + (t.honor - 0.5) * 0.2 - Math.max(0, t.ambition - 0.7) * 0.3
    + (npc.sectKey && npc.sectKey === c.sectKey ? 0.1 : 0);
  // Recognition: exceptional talent, or a bond already deep.
  if (aff < 25 && talent < 4) return { ok: false, reason: `${npc.name} does not yet know you well enough to take you in hand.`, score };
  return { ok: true, reason: "", score };
}
// Chance (0-1) that a fitting senior offers this year, unprompted.
export const discipleOfferChance = (c, npc) => { const f = discipleshipFit(c, npc); return f.ok ? clamp(0.02 + (f.score - 0.35) * 0.25, 0, 0.3) : 0; };
// The live offer, re-validated (a stale offer — master taken, NPC dead — lapses).
export function pendingDiscipleOffer(c) {
  const off = c?.discipleOffer;
  if (!off) return null;
  const npc = off.npc || (c.relationships || []).find(n => n && n.alive && (off.nid != null ? n.nid === off.nid : n.name === off.name));
  const ok = npc && (off.npc ? !hasFormalMaster(c) && (c.age || 0) >= D.ageMin("apprentice") : discipleshipFit(c, npc).ok);
  if (!ok || (c.age || 0) - (off.age ?? c.age) > 2) { delete c.discipleOffer; return null; }
  return { ...off, npc };
}
export function makeDiscipleOffer(c, npc, source = "bond") {
  if (!npc || hasFormalMaster(c)) return false;
  c.discipleOffer = npc.nid != null || c.relationships.includes(npc)
    ? { nid: npc.nid ?? null, name: npc.name, source, age: c.age || 0 }
    : { npc, name: npc.name, source, age: c.age || 0 };   // a newcomer (e.g. a sect elder) not yet among your bonds
  return true;
}
// Yearly: a senior who knows you well (or marks your talent) may make an offer.
export function tickDiscipleOffers(c, rng) {
  if (!c?.alive || c.discipleOffer || hasFormalMaster(c)) return null;
  for (const npc of c.relationships || []) {
    if (rng.random() < discipleOfferChance(c, npc)) { makeDiscipleOffer(c, npc, "bond"); return npc; }
  }
  return null;
}
function becomeMaster(c, npc) {
  if (npc.beforeCourt) npc.beforeCourt.role = "master";
  if (!npc.courtOffice || npc.role !== "court") npc.role = "master";
  npc.formalMaster = true; npc.mentor = false;
  npc.affinity = clamp((npc.affinity || 0) + 8, -100, 100);
  if (!c.relationships.includes(npc)) c.relationships.push(npc);
  note(c, `Kowtowed to ${npc.name} and became their personal disciple.`);
}
export function acceptDiscipleship(c) {
  const off = pendingDiscipleOffer(c);
  if (!off) return ["The offer has lapsed."];
  delete c.discipleOffer;
  becomeMaster(c, off.npc);
  return [`✦ You kneel, offer tea with both hands and kowtow three times. ${off.npc.name} accepts it — you are now their personal disciple, and they your Master.`];
}
export function declineDiscipleship(c) {
  const off = pendingDiscipleOffer(c);
  if (!off) return ["The offer has lapsed."];
  delete c.discipleOffer;
  const npc = off.npc;
  if (!c.relationships.includes(npc)) return [`You bow deeply and decline. ${npc.name} nods, unoffended, and returns to the elders' hall.`];
  npc.discipleDeclinedAge = c.age || 0;
  const proud = tmpr(npc).aggression >= 0.6 || tmpr(npc).ambition >= 0.8;
  npc.affinity = clamp((npc.affinity || 0) - (proud ? 8 : 2), -100, 100);
  if (!proud && (npc.affinity || 0) >= 30) npc.mentor = true;   // still glad to offer informal guidance
  return [proud
    ? `You decline. ${npc.name}'s face cools a shade; few refuse such an honour.`
    : `You decline with gratitude. ${npc.name} smiles: "Then I'll remain a friend — and point out your flaws for free."`];
}
// The player asks a senior to accept them (拜师) — explicit consent on your side.
export function requestDiscipleship(c, npc, rng) {
  const fit = discipleshipFit(c, npc);
  if (!fit.ok) return [fit.reason];
  const chance = clamp(0.15 + fit.score * 0.6, 0.05, 0.9);
  if (rng.random() < chance) { becomeMaster(c, npc); return [`✦ ${npc.name} studies you a long moment, then accepts your kowtow and tea. You are now their personal disciple.`]; }
  npc.discipleDeclinedAge = c.age || 0;
  return [`${npc.name} shakes their head. "Not yet. Show me more of what you are." (Deepen the bond and your talent, and ask again in a few years.)`];
}
// Joining a sect may draw an elder's eye — as an offer, never an automatic bond.
function maybeTakeMaster(c, rng) {
  if (hasFormalMaster(c) || !c.sectKey || c.discipleOffer) return [];
  const chance = 0.15 + talentTier(c) * 0.10 + c.comprehension / 400.0;
  if (rng.random() < chance) {
    const npc = { name: freshNpcName(c, rng), role: "master", affinity: 30, power: power(c) * rng.uniform(20, 60), alive: true, sectKey: c.sectKey, sectRank: 4 };
    ensureNpcProfile(npc, rng, { realm: Math.min(D.REALMS.length - 1, (c.realm || 0) + rng.randint(3, 5)) });
    makeDiscipleOffer(c, npc, "sect");
    return [`✦ Elder ${npc.name} marks your potential and lets it be known they would take you as a personal disciple, if you are willing.`];
  }
  return [];
}
function introduceRival(c, rng) {
  if (findNpc(c, "rival")) return [];
  const npc = { name: freshNpcName(c, rng), role: "rival", affinity: -10, power: power(c) * rng.uniform(0.8, 1.3), alive: true };
  ensureNpcProfile(npc, rng);
  c.relationships.push(npc); note(c, `Gained a rival in fellow disciple ${npc.name}.`);
  return [`Fellow disciple ${npc.name} sniffs at your talent. A rivalry is born.`];
}
function finishSocialYear(c, msgs) {
  if (c.age > c.maxAge && c.alive) { c.alive = false; c.causeOfDeath = "old age amid friends"; msgs.push(`☠ Your lifespan runs out at ${c.age}, surrounded by those you knew.`); }
  return msgs;
}
export function meetNew(c, rng) {
  if (!c.alive) return ["You are dead. The living no longer seek your company."];
  c.age += 1; return finishSocialYear(c, meetSomeone(c, rng));
}
export function interactWith(c, npc, rng) {
  if (!c.alive) return ["You are dead."];
  if (!npc.alive) return [`${npc.name} is no longer among the living.`];
  c.age += 1; return finishSocialYear(c, interactNpc(c, npc, rng));
}
function meetSomeone(c, rng) {
  const pull = c.charm + (["striking", "peerless", "immortal"].includes(c.appearanceKey) ? 20 : 0);
  const roll = rng.random();
  if (roll < 0.22 + pull / 500.0 && !findNpc(c, "companion") && D.oldEnoughFor(c, "romance")) {
    const npc = { name: freshNpcName(c, rng), role: "companion", affinity: 20 + Math.floor(pull / 6), power: power(c) * rng.uniform(0.6, 1.4), alive: true };
    c.relationships.push(npc); note(c, `Met ${npc.name}, a kindred spirit on the dao.`);
    return [`✦ You cross paths with ${npc.name}, and something kindles. A potential Dao Companion enters your life.`];
  }
  if (roll < 0.62) {
    const npc = { name: freshNpcName(c, rng), role: "friend", affinity: 15 + Math.floor(c.charm / 8), power: power(c) * rng.uniform(0.5, 1.5), alive: true };
    c.relationships.push(npc); note(c, `Befriended ${npc.name}.`);
    return [`You share ${D.oldEnoughFor(c, "carouse") ? "wine" : "tea"} and talk of the dao with ${npc.name}; a friendship forms.`];
  }
  const npc = { name: freshNpcName(c, rng), role: "enemy", affinity: -30, power: power(c) * rng.uniform(0.7, 1.6), alive: true };
  c.relationships.push(npc); note(c, `Made an enemy of ${npc.name}.`);
  return [`A careless word earns you the lasting enmity of ${npc.name}.`];
}
function interactNpc(c, npc, rng) {
  switch (npc.role) {
    case "master": return withMaster(c, npc, rng);
    case "rival": return withRival(c, npc, rng);
    case "companion": return withCompanion(c, npc, rng);
    case "enemy": return withEnemy(c, npc, rng);
    default: return withFriend(c, npc, rng);
  }
}
function withMaster(c, npc, rng) {
  ensureNpcProfile(npc, rng);   // the master teaches only from their own repertoire
  adjust(npc, rng.randint(2, 6));
  const msgs = [`You attend on your master, ${npc.name} (${npcStatus(npc)}).`];
  const teachable = (npc.techniques || []).filter(k => k !== "basic_breathing" && !c.techniques.includes(k));
  if (npc.affinity > 40 && rng.random() < 0.5) { const g = rng.randint(2, 7); c.comprehension = Math.min(160, c.comprehension + g); msgs.push(`  Their pointers sharpen your insight.`); }
  else if (teachable.length && rng.random() < 0.35) { const t = rng.choice(teachable); c.techniques.push(t); msgs.push(`  Master imparts one of their own arts: ${D.TECHNIQUES[t][0]}!`); }
  else if (canCultivateQi(c).ok) { c.qi += qiToNext(c) * rng.uniform(0.2, 0.5); msgs.push("  Guided meditation under their eye refines your qi."); }
  else if (c.awakened && c.root && c.root.key !== "none") {
    // A master will not leave a rooted disciple without a breathing method.
    const pick = D.CULTIVATION_METHODS.filter(m => m.tier <= 2 && (!m.sectKey || m.sectKey === npc.sectKey) && methodAlignmentOk(c, m.key, [npc]) && !(c.cultivationMethods || []).includes(m.key) && methodCompatibility(c, m.key).usable)
      .sort((a, b) => methodEffectiveMult(c, b.key) - methodEffectiveMult(c, a.key))[0];
    if (pick) { msgs.push("  Seeing you breathe like a mortal, your master imparts a breathing method:"); pushAll(msgs, learnCultivationMethod(c, pick.key, `taught by ${npc.name}`)); }
    else { c.comprehension = Math.min(160, c.comprehension + 1); msgs.push("  Your master drills your posture and breathing."); }
  } else { c.comprehension = Math.min(160, c.comprehension + 1); msgs.push("  Your master drills your posture and breathing."); }
  return msgs;
}
function withRival(c, npc, rng) {
  const msgs = [`You spar with your rival ${npc.name} (${npcStatus(npc)}).`];
  const you = power(c) * rng.uniform(0.85, 1.2) * (1 + c.luck / 400);
  const them = npc.power * rng.uniform(0.85, 1.2);
  if (you >= them) {
    adjust(npc, rng.randint(3, 8));
    if (canCultivateQi(c).ok) c.qi += qiToNext(c) * rng.uniform(0.1, 0.3);
    else { c.comprehension = Math.min(160, c.comprehension + 1); msgs.push("  With no breathing method to draw it in, the victory settles as insight. (+1 Comprehension)"); }
    msgs.push("  You best them. Their respect for you grows, however sourly.");
  }
  else { adjust(npc, rng.randint(-6, -1)); msgs.push("  They get the better of the exchange and smirk. Galling."); c.comprehension = Math.min(160, c.comprehension + 1); msgs.push("  Still, the defeat teaches you something."); }
  return msgs;
}
function withFriend(c, npc, rng) {
  adjust(npc, rng.randint(2, 7));
  const msgs = [`You spend the season with your friend ${npc.name} (${npcStatus(npc)}).`];
  if (npc.affinity > 35 && rng.random() < 0.5) {
    if (rng.random() < 0.4) { c.pills += 1; msgs.push("  They press a Qi-Gathering Pill into your hand. (+1 pill)"); }
    else { const g = rng.randint(3, 12) * (c.realm + 1); c.spiritStones += g; msgs.push(`  They gift you spirit stones. (+${g})`); }
  } else msgs.push("  Good company, and a few useful rumours of the wider world.");
  return msgs;
}
function withCompanion(c, npc, rng) {
  adjust(npc, rng.randint(3, 8));
  const msgs = [`You pass time with your dao companion ${npc.name} (${npcStatus(npc)}).`];
  if (canCultivateQi(c).ok) {
    c.qi += qiToNext(c) * rng.uniform(0.4, 0.9) * (1 + npc.affinity / 200);
    msgs.push("  In shared cultivation your qi surges in harmony.");
  } else {
    c.happiness = clamp((c.happiness ?? 50) + 3, 0, 100);
    c.daoHeart = Math.min(DAO_HEART_MAX, (c.daoHeart || 0) + 1);
    msgs.push("  Without a breathing method your qi cannot answer theirs — but their quiet company steadies your heart.");
  }
  if (npc.affinity >= 80 && !c.titles.includes("Dao Companion")) { c.titles.push("Dao Companion"); note(c, `Became dao companions with ${npc.name}.`); msgs.push(`  ✦ You and ${npc.name} pledge to walk the dao together for life.`); }
  return msgs;
}
function withEnemy(c, npc, rng) {
  const msgs = [`You cross paths with your enemy ${npc.name} (${npcStatus(npc)}).`];
  if (npc.affinity <= -55 && rng.random() < 0.5) {
    msgs.push("  Old hatred ignites — blades are drawn!");
    pushAll(msgs, fight(c, rng, [npc.name, npc.power, (c.realm + 1) * 6, "rogue"]));
    if (c.alive) { npc.alive = false; msgs.push(`  You settle the grudge with ${npc.name} for good.`); }
  } else { adjust(npc, rng.randint(-6, -2)); msgs.push("  Hard words are exchanged; the enmity festers deeper."); }
  return msgs;
}

/* ----------------------------- epitaph ----------------------------------- */
function cultivationEpitaph(c) {
  if (c.ascended)
    return "✦ A name carved into the firmament — whispered in awe across the Nine Heavens for ten thousand years.";
  if ((c.bodyRealm || 0) >= 6 && c.realm < 4)
    return c.root && c.root.key === "none"
      ? "✦ Born without a root, yet forged flesh that made immortals step aside. The heavens could not bar that will."
      : "✦ An adamantine body-sovereign whose fists shook mountains long after the spirit-veins ran dry.";
  if ((c.bodyRealm || 0) >= 5 && c.realm < 4)
    return "✦ Tempered mortal bone into golden metal — proof that the dao does not belong to qi alone.";
  if (c.realm >= 9)
    return "✦ A supreme monarch who stood at immortality's threshold; sects will date their chronicles from this life.";
  if (c.realm >= 6)
    return c.karma <= -60
      ? "✦ A dread sovereign whose name still hushes children at dusk — feared, cursed, and never forgotten."
      : c.karma >= 60
      ? "✦ A luminous sage whose mercy and might sheltered a whole age; shrines burn incense in their name."
      : "✦ A grand power of an age, remembered in a hundred sects' annals.";
  if (c.realm >= 4)
    return "✦ A true cultivator who forged a core and touched immortality's hem before the lamp ran dry.";
  if (c.realm >= 2)
    return "✦ A diligent seeker who broke free of the mortal dust and climbed further than most ever dare.";
  return "✦ A brief spark in the vast mortal sea — the wheel turns, and another dawn waits.";
}

export function epitaph(c) {
  const lines = [cultivationEpitaph(c)];
  if (c.ownSect) lines.push(`At ${c.ownSect.name}, the disciples keep the founder's lamp lit.`);
  const heirs = (c.relationships || []).filter(n => n.alive && isChildOfPlayer(n));
  if (heirs.length) lines.push(`${heirs[0].name} carries the family's inheritance into another generation.`);
  return lines.join(" ");
}

/* --------------------- world monikers (名号 / epithets) ------------------- *
 * Xianxia cultivators are known by names the world hangs on them — earned from
 * their dao, their deeds, their fame and their very nature. A soul collects
 * these across a life; the grandest becomes how the world speaks of them.
 * Each entry: { id, tier (1 lesser .. 5 legendary), when(c), text(c) }. The
 * tier both gates a name behind fame and decides which one the world favours. */
const epIsDemonic = c => (c.karma || 0) <= -45;
const epIsSaintly = c => (c.karma || 0) >= 60;
const epHasDao = (c, k) => (c.daos || []).includes(k);
const epHasElem = (c, e) => !!(c.root && c.root.elements && c.root.elements.includes(e));
const epFem = c => c.sex === "female";

export const EPITHETS = [
  // — dao of the sword / metal edge —
  { id: "sword_imm",   tier: 4, when: c => epHasDao(c, "sword") && !epIsDemonic(c), text: () => "Sword Immortal" },
  { id: "sword_fiend", tier: 4, when: c => epHasDao(c, "sword") && epIsDemonic(c), text: () => "Sword Fiend" },
  { id: "lone_blade",  tier: 2, when: c => epHasDao(c, "sword") || epHasElem(c, "Metal"), text: () => "Lone Blade" },
  { id: "gold_edict",  tier: 3, when: c => epHasElem(c, "Metal"), text: () => "Golden Edict" },
  // — elemental roots —
  { id: "flame_lord",  tier: 3, when: c => epHasDao(c, "flame") || epHasElem(c, "Fire"), text: c => epIsDemonic(c) ? "Calamity Flame" : "Vermilion Flame Lord" },
  { id: "tide_sov",    tier: 3, when: c => epHasElem(c, "Water"), text: () => "Tide Sovereign" },
  { id: "frostsoul",   tier: 3, when: c => epHasElem(c, "Ice"), text: () => "Frostsoul" },
  { id: "verdant",     tier: 3, when: c => epHasElem(c, "Wood"), text: () => "Verdant Sage" },
  { id: "mountain",    tier: 3, when: c => epHasElem(c, "Earth"), text: () => "Mountain-Root Sovereign" },
  { id: "thunderscourge", tier: 4, when: c => epHasDao(c, "thunder") || epHasElem(c, "Lightning") || epHasElem(c, "Thunder"), text: () => "Thunderscourge" },
  // — other daos —
  { id: "void_walker", tier: 4, when: c => epHasDao(c, "void") || epHasDao(c, "space"), text: () => "Voidwalker" },
  { id: "hourkeeper",  tier: 5, when: c => epHasDao(c, "time"), text: () => "Keeper of Hours" },
  { id: "dreamweaver", tier: 4, when: c => epHasDao(c, "dream"), text: () => "Dreamweaver" },
  { id: "karma_arbiter", tier: 4, when: c => epHasDao(c, "karma"), text: () => "Karma Arbiter" },
  { id: "evergreen",   tier: 4, when: c => epHasDao(c, "vitality"), text: () => "Evergreen Sage" },
  { id: "all_devourer", tier: 4, when: c => epHasDao(c, "devour"), text: () => "All-Devourer" },
  { id: "blood_asura", tier: 4, when: c => epHasDao(c, "slaughter"), text: () => "Blood Asura" },
  // — body cultivation —
  { id: "iron_bone",   tier: 2, when: c => (c.bodyRealm || 0) >= 3, text: () => "Iron-Bone" },
  { id: "vajra",       tier: 4, when: c => (c.bodyRealm || 0) >= 5, text: () => "Indestructible Vajra" },
  { id: "war_god",     tier: 5, when: c => (c.bodyRealm || 0) >= 6, text: () => "War-God Incarnate" },
  // — crafts & companions —
  { id: "pill_adept",  tier: 2, when: c => (c.alchemySkill || 0) >= 30, text: () => "Cauldron Adept" },
  { id: "pill_sage",   tier: 4, when: c => (c.alchemySkill || 0) >= 80, text: () => "Pill Sage" },
  { id: "beastmaster", tier: 3, when: c => !!(c.beast && c.beast.alive), text: () => "Beast Sovereign" },
  // — innate gifts —
  { id: "child_fortune", tier: 3, when: c => (c.luck || 0) >= 95, text: () => "Child of Fortune" },
  { id: "dao_born",    tier: 4, when: c => (c.comprehension || 0) >= 110, text: () => "Dao-Born Genius" },
  { id: "peerless_beauty", tier: 3, when: c => (c.charm || 0) >= 100, text: c => epFem(c) ? "Nation-Toppling Beauty" : "Jade-Faced Idol" },
  // — nature / karma —
  { id: "living_buddha", tier: 4, when: c => epIsSaintly(c), text: () => "Living Buddha" },
  { id: "merciful",    tier: 2, when: c => (c.karma || 0) >= 35, text: () => "Merciful Sword" },
  { id: "devil_sov",   tier: 4, when: c => epIsDemonic(c) && (c.reputation || 0) <= -40, text: () => "Devil Sovereign" },
  { id: "bloodhand",   tier: 3, when: c => epIsDemonic(c), text: () => "Blood-Handed" },
  // — fame —
  { id: "rising_star", tier: 2, when: c => (c.reputation || 0) >= 40, text: () => "Rising Star" },
  { id: "grand_sov",   tier: 4, when: c => (c.reputation || 0) >= 90, text: () => "Grand Sovereign" },
  { id: "living_legend", tier: 5, when: c => (c.reputation || 0) >= 180, text: () => "Living Legend" },
  { id: "infamous",    tier: 2, when: c => (c.reputation || 0) <= -40, text: () => "Infamous One" },
  // — realm grandeur & legend —
  { id: "old_monster", tier: 4, when: c => c.realm >= 6 && c.age >= 200, text: () => "Old Monster" },
  { id: "peerless_uh", tier: 5, when: c => c.realm >= 8, text: () => "Peerless Under Heaven" },
  { id: "soul_of_ages", tier: 3, when: c => (c.reincarnationCount || 0) >= 1, text: () => "Soul of Ages" },
  { id: "founder",     tier: 3, when: c => !!c.ownSect, text: c => epFem(c) ? "Founding Matriarch" : "Founding Patriarch" },
];

function epWhen(e, c) { try { return !!e.when(c); } catch { return false; } }

// Every moniker this soul qualifies for but has not yet been given.
export function eligibleEpithets(c) {
  const have = new Set((c.epithets || []).map(e => e.id));
  return EPITHETS.filter(e => !have.has(e.id) && epWhen(e, c));
}

// How the world speaks of you now: the grandest name you hold (latest on ties).
export function activeEpithet(c) {
  const es = c.epithets || [];
  if (!es.length) return null;
  return es.find(e => e.id === c.activeEpithetId) || es.reduce((best, e) => (e.tier >= best.tier ? e : best), es[0]);
}

// Roll to be given a new moniker. `opts.base` sets the trigger's base chance
// (a deed earns one more readily than a quiet year); `opts.mult` scales it.
// Fame both raises the odds and unlocks ever grander names. Returns log lines.
export function maybeAwardEpithet(c, rng, opts = {}) {
  if (!c.alive || !c.awakened) return [];
  c.epithets = c.epithets || [];
  const pool = eligibleEpithets(c);
  if (!pool.length) return [];
  const fame = Math.max(0, c.reputation || 0);
  let chance = (opts.base != null ? opts.base : 0.05) + Math.min(0.15, fame / 700);
  chance *= (opts.mult != null ? opts.mult : 1);
  if (rng.random() > Math.min(0.85, chance)) return [];
  const maxTier = fame >= 180 ? 5 : fame >= 90 ? 4 : fame >= 40 ? 3 : 2;
  let choices = pool.filter(e => e.tier <= maxTier);
  if (!choices.length) choices = pool.filter(e => e.tier <= 2);
  if (!choices.length) return [];
  // The world reaches for the grandest name you have earned, for drama.
  const top = Math.max(...choices.map(e => e.tier));
  const band = choices.filter(e => e.tier >= top - 1);
  const e = band[Math.floor(rng.random() * band.length)];
  const text = e.text(c);
  c.epithets.push({ id: e.id, text, tier: e.tier });
  note(c, `Became known across the world as 「${text}」.`);
  return [`✦ A new name spreads through the cultivation world — they have taken to calling you 「${text}」.`];
}

/* The reckoning: settle a lifelong rivalry. Called after winning a nemesis duel.
 * The fallen rival yields their signature treasure (themed to their element),
 * a slayer's title, renown — and the long grudge is finally laid to rest. */
export function defeatNemesis(c, nem, rng) {
  if (!nem) return [];
  alertNpcFeud(c, nem);
  nem.alive = false; nem.role = "nemesis";
  const lines = [`✦ ${nem.name} falls at last. The grudge of a lifetime — ${nem.grudge || "an old slight"} — is settled in blood and silence.`];
  c.reputation += 12;
  const title = `Nemesis Slain: ${nem.name}`;
  if (!c.titles.includes(title)) { c.titles.push(title); c.log.push([c.age, `Slew their sworn nemesis, ${nem.name}.`]); }
  // The fallen rival's own treasure, themed to the element they fought with.
  pushAll(lines, acquireArtifact(c, randomArtifact(c, rng, rng.random() < 0.45 ? "Heaven" : null, { element: nem.element || null })));
  c.spiritStones += (c.realm + 2) * rng.randint(12, 24);
  pushAll(lines, maybeAwardEpithet(c, rng, { base: 0.45 }));
  pushAll(lines, satisfyEnlightenment(c, 6));
  pushAll(lines, satisfyEnlightenment(c, 8));
  lines.push("  The weight you have carried for so long lifts. The road ahead is your own.");
  return lines;
}

/* ---------------------------- sparring reward ---------------------------- *
 * A friendly bout is real training: trading blows against a live opponent
 * deepens the art you lean on, polishes your dao, and now and then leaves a
 * lasting gain. A win teaches more than a loss — but a loss still teaches.
 * `opts.scale` weights the stakes (an arena bout matters more than a yard spar). */
export function sparReward(c, rng, outcome, opts = {}) {
  if (!c.alive) return [];
  const scale = opts.scale != null ? opts.scale : 1;
  const win = outcome === "win";
  const msgs = [];
  c.mastery = c.mastery || {};
  // Deepen the technique you rely on most (else your most advanced one).
  const techs = (c.techniques || []).filter(t => D.TECHNIQUES[t]);
  if (techs.length) {
    const tech = techs.reduce((best, t) => ((c.mastery[t] || 0) >= (c.mastery[best] || 0) ? t : best), techs[techs.length - 1]);
    const gain = Math.max(1, Math.round((win ? rng.randint(4, 8) : rng.randint(1, 3)) * scale));
    const before = D.masteryRank(c.mastery[tech] || 0)[0];
    c.mastery[tech] = (c.mastery[tech] || 0) + gain;
    const name = D.TECHNIQUES[tech][0];
    const rank = D.masteryRank(c.mastery[tech]);
    msgs.push(`  Crossing blows hones ${name}. (+${gain} mastery)`);
    if (rank[0] !== before) msgs.push(`  ✦ ${name} advances to ${rank[0]} (+${Math.round(rank[2] * 100)}% effect)!`);
  }
  if (!opts.skipWeaponIntent) {
    const wiRes = gainWeaponIntent(c, win ? rng.randint(4, 7) : rng.randint(2, 4));
    if (wiRes.messages?.length) msgs.push(...wiRes.messages.map(m => `  ✦ ${m}`));
  }
  // A hard exchange clarifies the dao: a little qi toward your next stage.
  if (canCultivateQi(c).ok) {
    const frac = (win ? rng.uniform(0.06, 0.12) : rng.uniform(0.02, 0.05)) * scale;
    c.qi += qiToNext(c) * frac;
    msgs.push("  Reading a real opponent sharpens your insight; your qi deepens.");
  } else if (c.awakened && c.root && c.root.key !== "none") {
    c.daoInsight = (c.daoInsight || 0) + (win ? 2 : 1);
    msgs.push("  Reading a real opponent sharpens your insight — with no breathing method, it settles as Dao Insight instead of qi.");
  }
  // Sometimes the lesson sticks for good.
  if (rng.random() < (win ? 0.3 : 0.15) * scale) {
    if (win && rng.random() < 0.5 && c.constitution < 160) {
      c.constitution = Math.min(160, c.constitution + 1); recomputeMaxHp(c);
      msgs.push("  Trading hits tempers your body.");
    } else if (c.comprehension < 160) {
      c.comprehension = Math.min(160, c.comprehension + 1);
      msgs.push(win ? "  Out-reading your foe sharpens your martial sense."
                    : "  Even beaten, you learn the shape of your mistakes.");
    }
  }
  return msgs;
}

/* ------------------------- Living cosmos ------------------------------- */

function ensureCosmos(world) {
  world.gatherings ??= [];
  world.bounties ??= [];
  world.secondHand ??= [];
  world.echoes ??= [];
  return world;
}

function worldNews(c, kind, text, glyph) {
  note(c, text);
  appendAnnal(c, { y: c.age, kind, text, glyph });
}

const GATHERING_PERIODS = { auction: 10, secret_opening: 100, dao_debate: 12, beast_tide: 16 };
export const activeGatherings = c => (c.world?.gatherings || []).filter(g => g.startAge <= c.age && c.age < g.endAge);
export const upcomingGatherings = c => (c.world?.gatherings || []).filter(g => g.announceAge <= c.age && c.age < g.startAge);
export const gatheringAtLoc = (c, locId = c.location, type = null) =>
  activeGatherings(c).find(g => g.locId === locId && (!type || g.type === type)) || null;

export function tickGatherings(c, rng) {
  const world = ensureCosmos(c.world);
  const messages = [];
  for (const g of world.gatherings) {
    if (c.age < g.endAge || g.closed) continue;
    for (const n of world.npcs || []) {
      if (n.gatheringVisit?.id !== g.id) continue;
      if (n.home === g.locId) n.home = n.gatheringVisit.home;
      delete n.gatheringVisit;
    }
    g.closed = true;
  }
  world.gatherings = world.gatherings.filter(g => c.age < g.endAge + 3);
  for (const type of Object.values(D.GATHERING_TYPES)) {
    const period = GATHERING_PERIODS[type.key];
    if ((c.age + type.leadYears) % period !== 0) continue;
    const startAge = c.age + type.leadYears, id = `${type.key}_${startAge}`;
    if (world.gatherings.some(g => g.id === id)) continue;
    const loc = rng.choice(world.locations.filter(l => type.locTypes.includes(l.type)));
    if (!loc) continue;
    const lots = type.key === "auction" ? [...new Set(Array.from({ length: 3 }, () =>
      randomArtifact(c, rng, c.realm >= 5 ? "Heaven" : "Earth")))].filter(Boolean).map(key => {
      const minimum = Math.round(priceTreasure(c, key) * 0.7);
      return { key, minimum, ceiling: Math.ceil(minimum * rng.uniform(1.05, 1.55)), attempts: 0, sold: false };
    }) : [];
    if (type.key === "auction") {
      const mk = rollMethodDrop(c, rng, 3, 5);
      if (mk) {
        const minimum = Math.round(D.CULTIVATION_METHOD_BY_KEY[mk].buyPrice * 0.8);
        lots.push({ key: mk, kind: "method", minimum, ceiling: Math.ceil(minimum * rng.uniform(1.05, 1.55)), attempts: 0, sold: false });
      }
    }
    world.gatherings.push({
      id, type: type.key, locId: loc.id, name: type.name, announceAge: c.age,
      startAge, endAge: startAge + type.duration, hostSect: loc.controlSect || loc.sectKey || null,
      lots, resolved: false, attendees: [],
    });
    const line = `✦ Word ripples across the realm: the ${type.name} (${type.cn}) will convene at ${loc.name} in ${type.leadYears} years.`;
    worldNews(c, "gathering", line, type.icon);
    messages.push(line);
  }
  for (const g of activeGatherings(c)) {
    if (g.attendees.length) continue;
    const candidates = (world.npcs || []).filter(n => n.alive && n.name && !n.courtOffice && !n.gatheringVisit && !n.resides && !isMortalNpc(n));
    const ranked = candidates.sort((a, b) => Number(!!b.title) - Number(!!a.title) || (b.power || 0) - (a.power || 0)).slice(0, 24);
    for (const n of rng.sample(ranked, Math.min(6, ranked.length))) {
      n.gatheringVisit = { id: g.id, home: n.home };
      n.home = g.locId;
      g.attendees.push(n.nid);
    }
  }
  return messages;
}

export function bidAtAuction(c, key, bid, rng) {
  const g = gatheringAtLoc(c, c.location, "auction");
  const lot = g?.lots.find(l => l.key === key);
  if (!lot || lot.sold) return ["That auction lot is unavailable."];
  if ((lot.attempts || 0) >= 2) {
    lot.sold = true;
    g.resolved = g.lots.every(l => l.sold);
    return ["The gavel falls before you can raise your paddle again — the lot goes to another jade box."];
  }
  if (!Number.isSafeInteger(bid) || bid < lot.minimum || bid > c.spiritStones)
    return [`The lot opens at ${lot.minimum} stones. Make an affordable bid.`];
  if (lot.ceiling == null)
    lot.ceiling = Math.max(lot.minimum, Math.ceil(lot.minimum * rng.uniform(1.05, 1.55) * (1 - (birthModifiers(c).marketDisc || 0) * 0.4)));
  lot.attempts = (lot.attempts || 0) + 1;
  if (bid < lot.ceiling) {
    lot.minimum = Math.min(lot.ceiling, Math.max(bid + 10, Math.ceil(lot.minimum * 1.15)));
    if (lot.attempts >= 2) {
      lot.sold = true;
      g.resolved = g.lots.every(l => l.sold);
      return [`A rival elder raises their paddle to ${lot.ceiling} stones and claims the lot as the gavel falls.`];
    }
    return [`A rival bidder counters your offer — the price climbs to ${lot.minimum} stones (one final bid remains).`];
  }
  c.spiritStones -= bid;
  lot.sold = true;
  g.resolved = g.lots.every(l => l.sold);
  const rival = centennialAttendees(c, g).find(n => n.realm >= c.realm - 1);
  if (rival && !c.pendingAuctionAmbush && rng.random() < 0.35)
    c.pendingAuctionAmbush = {
      nid: rival.nid, locId: g.locId, key, rivalName: rival.name, lotName: lot.kind === "method" ? methodOf(key)?.name : artifactMeta(c, key)?.[1],
    };
  satisfyEnlightenment(c, 4);
  if (lot.kind === "method") return [`The gavel falls — the scripture is yours for ${bid} stones.`, ...learnCultivationMethod(c, key, "auction")];
  return acquireArtifact(c, key);
}

export function joinDaoDebate(c) {
  const g = gatheringAtLoc(c, c.location, "dao_debate");
  if (!g || g.resolved) return ["There is no open Dao debate here."];
  g.resolved = true;
  c.daoInsight += 20;
  gainFame(c, 5);
  satisfyEnlightenment(c, 4);
  satisfyEnlightenment(c, 6);
  return [`✦ You exchange profound Dao insight beneath the assembly banners at the ${D.GATHERING_TYPES.dao_debate.cn}. (+20 Dao insight, renown rises)`];
}

export function defendBeastTide(c, rng) {
  const g = gatheringAtLoc(c, c.location, "beast_tide");
  if (!g || g.resolved || !c.alive) return ["There is no Beast Tide surging at this frontier."];
  const ward = c.abodeLocation === c.location ? abodeWardBonus(c, "raidReduce") : 0;
  if (rng.random() > clamp(0.46 + c.realm * 0.04 + ward, 0, 0.95)) {
    c.hp = Math.max(1, c.hp - c.maxHp * 0.25);
    return ["The howling Beast Tide (兽潮) breaks the outer line — you fall back bloodied but alive."];
  }
  g.resolved = true;
  grantSpecialty(c, "beast_core", rng.randint(1, 3));
  gainFame(c, 9);
  World.shiftUnrest(World.currentLoc(c), -8);
  satisfyEnlightenment(c, 4);
  return ["✦ You hold the rampart against the surging Beast Tide (兽潮)! Grateful defenders share fresh Spirit Beast Cores (妖丹) as peace returns to the border."];
}

function centennialAttendees(c, gathering) {
  return (gathering?.attendees || []).map(nid => npcByNid(c, nid)).filter(n => n && n.home === gathering.locId);
}

export function centennialDelveRivals(c) {
  return centennialAttendees(c, gatheringAtLoc(c, c.location, "secret_opening"));
}

function ruptureVein(loc) {
  World.shiftVein(loc, -1);
  World.shiftUnrest(loc, 12);
  World.shiftProsperity(loc, -5);
}

function conquerTerritory(c, victor, defeated, rng) {
  const seat = victor === "own" ? World.locById(c, c.abodeLocation) : World.sectSeat(c, victor);
  const territory = World.sectTerritory(c, victor);
  if (seat && !territory.includes(seat)) territory.push(seat);
  const borders = [...new Set(territory.flatMap(l => l.links || []))]
    .map(id => World.locById(c, id)).filter(l => l?.controlSect === defeated);
  const candidates = borders.length ? borders : World.sectTerritory(c, defeated)
    .sort((a, b) => seat ? Math.hypot(a.x - seat.x, a.y - seat.y) - Math.hypot(b.x - seat.x, b.y - seat.y) : a.id - b.id);
  for (const loc of candidates.slice(0, rng.randint(1, 2))) {
    World.setControlSect(loc, victor);
    if (D.SECT_BY_KEY[victor]) recordHistory(c, victor, loc.id,
      sectShort(victor) + " took " + loc.name + " from " + (sectShort(defeated) || "the local defenders") + ".", defeated);
    ruptureVein(loc);
  }
}

// Drawn-down veins refill each year; richer veins refill faster. Shared by every
// path that advances the calendar (life.ageUp via tickGeography, and cultivate).
export function recoverVeins(c) {
  for (const l of c.world?.locations || []) if (l.veinDepletion > 0) World.recoverVein(l, 1.5 + World.veinGradeOf(l) * 0.5);
}

export function tickGeography(c, rng) {
  recoverVeins(c);
  const home = c.abode && World.locById(c, c.abodeLocation ?? c.location);
  if (home && c.ownSect?.threat?.since === c.age - 1) ruptureVein(home);
  if (home && World.veinGradeOf(home) < 5) {
    const interval = c.abodeWard === "spirit_gather" ? 3 : 7;
    if (c.age % interval === 0) World.shiftVein(home, 1);
  }
  for (const { a, b } of sectWarsActive(c)) {
    const front = (c.world?.locations || []).filter(l =>
      (l.controlSect === a || l.controlSect === b) && l.links?.some(id =>
        World.locById(c, id)?.controlSect === (l.controlSect === a ? b : a)));
    ruptureVein(rng.choice(front) || World.sectSeat(c, rng.choice([a, b])));
  }
  settleRegionalOrder(c);
  World.syncLocation(c);
}

export function trainArray(c, rng, opts = {}) {
  if (!c.alive || c.arraySkill >= 100) return ["Your formation mastery cannot increase further."];
  const bonusS = Number.isFinite(opts.bonusSkill) ? Math.floor(clamp(opts.bonusSkill, 0, 10)) : 0;
  const gain = Math.max(1, Math.round((rng.randint(2, 5) + bonusS) * (1 + (birthModifiers(c).arrayBonus || 0))));
  c.arraySkill = clamp((c.arraySkill || 0) + gain, 0, 100);
  if (c.arraySkill >= 50) Meta.unlock("array_master");
  return [`You study the flow between formation nodes (+${gain}). (Formation mastery ${c.arraySkill}/100)`];
}

function payFormation(c, spec, discount = 0) {
  if (!Object.hasOwn(spec || {}, "minSkill")) return "Unknown formation.";
  if ((c.arraySkill || 0) < spec.minSkill) return `Requires formation mastery ${spec.minSkill}.`;
  const d = clamp((Number.isFinite(discount) ? clamp(discount, 0, 0.5) : 0) + birthFormationDiscount(c), 0, 0.5);
  const mult = clamp(1 - d, 0.5, 1);
  const stones = Math.max(0, Math.round(spec.stones * mult));
  const herbs = Math.max(0, Math.round(spec.herbs * mult));
  if (c.spiritStones < stones || c.herbs < herbs)
    return `Requires ${stones} stones and ${herbs} herbs.`;
  c.spiritStones -= stones;
  c.herbs -= herbs;
  return null;
}

export function craftBattleArray(c, key, opts = {}) {
  const d = Number.isFinite(opts.discount) ? clamp(opts.discount, 0, 0.5) : 0;
  const spec = D.BATTLE_ARRAY_BY_KEY[key], error = payFormation(c, spec, d);
  if (error) return [error];
  const stock = c.battleArrays ||= {};
  const bonusY = Number.isFinite(opts.bonusYield) ? Math.floor(clamp(opts.bonusYield, 0, 2)) : 0;
  const count = 1 + bonusY;
  stock[key] = (stock[key] || 0) + count;
  const birthD = birthFormationDiscount(c);
  return [`You inscribe ${count > 1 ? `${count}× ` : "a "}${spec.name} for battle${d > 0 ? " (resonance discount!)" : ""}${birthD > 0 ? ` (−${Math.round(birthD * 100)}% innate formation gift)` : ""}.`];
}

function installWard(c, field, key) {
  if (c[field] === key) return ["That formation is already installed."];
  const spec = D.ABODE_WARD_BY_KEY[key], error = payFormation(c, spec);
  if (error) return [error];
  c[field] = key;
  return [`You install the ${spec.name}.`];
}

export const setAbodeWard = (c, key) => c.abode ? installWard(c, "abodeWard", key) : ["Establish an abode first."];
export const setSectWard = (c, key) => c.ownSect ? installWard(c, "sectWard", key) : ["Found a sect first."];
export function abodeWardBonus(c, stat = "cultBonus") {
  if (!c.abode) return 0;
  const puppet = stat === "raidReduce" && puppetPower(c) > 0 ? D.puppetTierAt(c.puppet.tier)?.raidReduce || 0 : 0;
  return puppet + (D.ABODE_WARD_BY_KEY[c.abodeWard]?.[stat] || 0) * (1 + (c.arraySkill || 0) / 200);
}

function siegeWardBonus(c, stat) {
  const sect = c.ownSect ? (D.ABODE_WARD_BY_KEY[c.sectWard]?.[stat] || 0) * (1 + (c.arraySkill || 0) / 200) : 0;
  return abodeWardBonus(c, stat) + sect;
}

export function ruinDisarmChance(c, difficulty = 30) {
  const arrBonus = Math.round((birthModifiers(c).arrayBonus || 0) * 50);
  return (c.arraySkill || 0) > 0 ? clamp((c.arraySkill + arrBonus - difficulty + 35) / 100, 0.05, 0.95) : 0;
}

export function disarmRuinHazard(c, rng, difficulty = 30) {
  return (c.arraySkill || 0) > 0 && rng.random() < ruinDisarmChance(c, difficulty);
}

export function addPillToxicity(c, quality = "normal") {
  if (typeof quality === "number" && !Number.isFinite(quality)) return c.pillToxicity || 0;
  const amount = typeof quality === "number" ? quality : ({ crude: 8, normal: 4, fine: 0, flawless: -10 })[quality.toLowerCase()] ?? 4;
  const cauldronTox = D.CAULDRON_BY_TIER[c.cauldronTier]?.toxReduce || 0;
  const adjusted = amount > 0
    ? Math.max(0, amount * (1 - cauldronTox) - (activeFlame(c)?.toxReduce || 0)) * (activeEpithetBoon(c).toxMult ?? 1) * (birthModifiers(c).toxMult ?? 1)
    : amount;
  c.pillToxicity = clamp((c.pillToxicity || 0) + adjusted, 0, 100);
  checkVowIntegrity(c, "pillToxicity");
  return c.pillToxicity;
}

export const purgeToxicity = (c, amount = 8) => {
  const brew = (activeBrewEffects(c).toxPurge || 0) / 100;
  return addPillToxicity(c, -Math.max(0, amount) * (1 + brew));
};
const toxicityPenalty = c => Math.max(0, (c.pillToxicity || 0) - 25) / 250;
const scarPenalty = (c, stat) => (c.daoScars || []).reduce((sum, key) => sum + (D.DAO_SCAR_TYPES[key]?.[stat] || 0), 0);

export function inflictDaoScar(c, key) {
  const scars = c.daoScars ||= [];
  const scar = D.DAO_SCAR_TYPES[key];
  if (!scar || scars.includes(key)) return [];
  scars.push(key);
  if (c.alive) recomputeMaxHp(c);
  note(c, `Suffered a Dao scar: ${scar.name}.`);
  return [`A lasting wound mars your foundation: ${scar.name}.`];
}

export function healDaoScar(c, key) {
  const scar = D.DAO_SCAR_TYPES[key];
  if (!scar || !c.daoScars?.includes(key)) return ["You carry no such Dao scar."];
  if (c.herbs < scar.healHerb || c.spiritStones < scar.healStones)
    return [`Healing requires ${scar.healHerb} herbs and ${scar.healStones} stones.`];
  c.herbs -= scar.healHerb;
  c.spiritStones -= scar.healStones;
  return mendDaoScar(c, key);
}

function mendDaoScar(c, key) {
  const scar = D.DAO_SCAR_TYPES[key];
  c.daoScars = c.daoScars.filter(k => k !== key);
  if (c.alive) recomputeMaxHp(c);
  return [`You mend your ${scar.name}.`];
}

export function checkEnlightenmentWall(c) {
  const wall = D.ENLIGHTENMENT_WALLS[c.realm];
  return wall && !c.enlightenmentDone?.[wall.key] ? wall : null;
}

export function satisfyEnlightenment(c, realm = c.realm) {
  const byKey = Object.entries(D.ENLIGHTENMENT_WALLS).find(([, wall]) => wall.key === realm);
  const required = Number(byKey?.[0] ?? realm);
  const wall = D.ENLIGHTENMENT_WALLS[required];
  if (!wall || c.realm < required || c.enlightenmentDone?.[wall.key]) return [];
  (c.enlightenmentDone ||= {})[wall.key] = true;
  note(c, `Shattered the heart-state bottleneck: ${wall.name} (${wall.cn}).`);
  return [`✦ A quiet clarity washes through your sea of consciousness — the bottleneck 「${wall.name} · ${wall.cn}」 dissolves before you.`];
}

function customArtifactRecord(artifact) {
  if (!Array.isArray(artifact)) return artifact;
  const [key, name, slot, grade, effects, desc, element, weaponType] = artifact;
  const rec = { key, name, slot, grade, effects, desc, element };
  if (weaponType) rec.weaponType = weaponType;
  return rec;
}

export function artifactMeta(c, key) {
  if (Object.hasOwn(D.ARTIFACT_BY_KEY, key)) return D.ARTIFACT_BY_KEY[key];
  const art = c?.customArtifacts?.find(a => a?.key === key || (Array.isArray(a) && a[0] === key));
  if (!art) return null;
  const { name, slot, grade, effects, desc, element, weaponType } = customArtifactRecord(art);
  return [key, name, slot, grade, effects, desc, element, weaponType || null];
}

export function forgeArtifact(c, rng, material, slot = "weapon", name = "", opts = {}) {
  const spec = D.SPECIALTY_BY_KEY[material];
  if (!spec?.forForge || !(c.specialties?.[material] > 0)) return ["Forging requires a specialty material you possess."];
  if (!D.EQUIP_SLOT_KEYS.includes(slot)) return ["Choose a valid equipment slot."];
  let tier = Math.min(3, Math.floor(c.realm / 2), Math.floor(spec.basePrice / 45) + 1);
  const cost = 25 + spec.basePrice + tier * 40;
  if (c.spiritStones < cost || c.herbs < 3) return [`Forging requires ${cost} stones and 3 herbs.`];
  c.spiritStones -= cost;
  c.herbs -= 3;
  c.specialties[material]--;
  const bloodCost = Number.isFinite(opts.bloodCost) ? Math.floor(clamp(opts.bloodCost, 0, 20)) : 0;
  if (bloodCost > 0 && Number.isFinite(c.health)) {
    c.health = Math.max(1, c.health - bloodCost);
  }
  const flame = activeFlame(c);
  const conKey = currentConstellation(c)?.key;
  const bonusElev = Number.isFinite(opts.bonusElev) ? clamp(opts.bonusElev, 0, 0.5) : 0;
  const forgeElev = (flame?.forgeBonus || 0) + (birthModifiers(c).forgeBonus || 0) + (material === "starfall_ore" || conKey === "white_tiger" || conKey === "purple_tenuity" ? 0.20 : 0) + bonusElev;
  if (forgeElev > 0 && tier < 3 && rng.random() < Math.min(bonusElev > 0 ? 0.92 : 0.85, forgeElev)) tier++;
  const grade = ["Mortal", "Spirit", "Earth", "Heaven"][tier];
  const artifacts = c.customArtifacts ||= [];
  const suffix = rng.randint(0, 0xffffffff);
  let index = artifacts.length;
  let key = `forged_artifact_${suffix}_${index}`;
  while (artifactMeta(c, key)) key = `forged_artifact_${suffix}_${++index}`;
  const field = ({ weapon: "atk", treasure: "qiMax", robe: "def", headpiece: "crit", boots: "dodge", ring: "qi" })[slot] || "atk";
  const val = ({ def: 0.03 + tier * 0.025, dodge: 0.03 + tier * 0.025, crit: 0.03 + tier * 0.03 })[field] ?? (0.04 + tier * 0.045);
  const forgedName = name.trim() || `${spec.name} ${D.EQUIP_SLOT_BY_KEY[slot][1]}`;
  const forgedType = slot === "weapon"
    ? (D.WEAPON_TYPES[opts.weaponType] ? opts.weaponType : D.weaponTypeOf(null, [key, forgedName, "weapon"]))
    : null;
  artifacts.push(customArtifactRecord([key, forgedName, slot, grade,
    { [field]: +val.toFixed(3) }, flame ? `Forged from ${spec.name} in the ${flame.name}.` : `Forged from ${spec.name}.`,
    flame?.element || spec.element, forgedType]));
  const msgs = acquireArtifact(c, key);
  const bonusRef = Number.isFinite(opts.bonusRefine) ? Math.floor(clamp(opts.bonusRefine, 0, 2)) : 0;
  if (bonusRef > 0 && bumpRefinement(c, key, bonusRef) > 0) {
    msgs.push(`✦ Masterwork hammer-work tempers the new treasure straight to +${refineLevel(c, key)}!`);
  }
  return msgs;
}

export const isNatalTreasure = (c, key) => !!key && c.natalTreasure === key;
export function bindNatalTreasure(c, key) {
  const art = artifactMeta(c, key);
  if (!art || !c.artifacts.includes(key)) return ["You must possess a treasure to bind it."];
  if (c.natalTreasure) return ["Your soul is already bound to a Natal Treasure."];
  c.natalTreasure = key;
  return [`You bind the ${art[1]} to your soul as a Natal Treasure.`];
}

export function awakenWeaponSpirit(c, rng, name = "", temperament = null) {
  const art = artifactMeta(c, c.natalTreasure);
  if (!art || !c.artifacts.includes(c.natalTreasure)) return ["Bind a Natal Treasure first."];
  if (c.weaponSpirit) return ["Your Natal Treasure already has a weapon spirit."];
  if (temperament && !D.WEAPON_SPIRIT_KEYS.includes(temperament)) return ["Unknown weapon spirit temperament."];
  const cost = 200;
  if (c.realm < 4 || c.spiritStones < cost) return [`Awakening requires Golden Core and ${cost} stones.`];
  c.spiritStones -= cost;
  c.weaponSpirit = {
    name: name.trim() || `${art[1]}'s Spirit`, temperament: temperament || rng.choice(D.WEAPON_SPIRIT_KEYS),
    level: 1, mood: 50, awakenedAt: c.age,
  };
  Meta.unlock("weapon_spirit");
  const temp = D.WEAPON_SPIRIT_TEMPERAMENTS[c.weaponSpirit.temperament];
  return [`✦ Qi light coils around ${art[1]} as a sentient Weapon Spirit (器灵) awakens! 「${c.weaponSpirit.name}」 (${temp.name} · ${temp.cn}) answers your soul's call.`];
}

const bountyAliveOrClaimable = (c, b) => !!b && !b.resolved && c.age < b.expiresAge && (b.defeatedByPlayer || !!npcByNid(c, b.nid));
export const activeBounties = c => (c.world?.bounties || []).filter(b => bountyAliveOrClaimable(c, b));

export function ensureBounties(c, rng = new RNG()) {
  const world = ensureCosmos(c.world);
  world.bounties = world.bounties.filter(b => !b.resolved && c.age < b.expiresAge + 2 && (b.defeatedByPlayer || !!npcByNid(c, b.nid)));
  if (world.bounties.some(b => !b.posted && bountyAliveOrClaimable(c, b))) return world.bounties;
  const targets = (world.npcs || []).filter(n => n.alive && (n.demonic || (n.deeds?.kills || 0) >= 2));
  const target = rng.choice(targets);
  if (target) world.bounties.push({
    id: `pavilion_${c.age}_${target.nid}`, nid: target.nid, name: target.name,
    reward: 75 + (target.realm || 0) * 40, expiresAge: c.age + 8, posted: false, resolved: false,
  });
  return world.bounties;
}

export function postBounty(c, target, reward) {
  const npc = npcByNid(c, target?.nid ?? target);
  if (!npc) return ["Choose a living cultivator to place under bounty."];
  if (!Number.isSafeInteger(reward) || reward < 25 || reward > c.spiritStones)
    return ["A posted bounty requires an affordable reward of at least 25 stones."];
  if (activeBounties(c).some(b => b.posted && b.nid === npc.nid)) return ["You already posted a bounty on this cultivator."];
  c.spiritStones -= reward;
  ensureCosmos(c.world).bounties.push({
    id: `posted_${c.age}_${npc.nid}`, nid: npc.nid, name: npc.name,
    reward, expiresAge: c.age + 8, posted: true, resolved: false,
  });
  return [`You post a ${reward}-stone bounty on ${npc.name}.`];
}

function creditBountyVictory(c, npc) {
  for (const b of activeBounties(c)) if (!b.posted && b.nid === npc.nid) b.defeatedByPlayer = true;
}

export function claimBounty(c, id) {
  const bounty = activeBounties(c).find(b => b.id === (id?.id ?? id));
  if (!bounty || bounty.posted || !bounty.defeatedByPlayer) return ["You have no completed Pavilion bounty to claim."];
  bounty.resolved = true;
  c.spiritStones += bounty.reward;
  gainFame(c, 6);
  Meta.unlock("bounty_hunter");
  return [`The Pavilion pays ${bounty.reward} stones for defeating ${bounty.name}.`];
}

export function buyIntel(c, key, target = null, rng = new RNG()) {
  const offer = D.INTEL_BY_KEY[key];
  if (!offer?.cost) return ["Unknown intelligence offering."];
  if (c.spiritStones < offer.cost) return [`The Pavilion asks ${offer.cost} stones.`];
  const intel = c.intel ||= { realmOmen: null, breakOmen: false, exposedSect: null, trackedNid: null };
  let message;
  switch (key) {
    case "locate_npc": {
      const n = npcByNid(c, target?.nid ?? target) || c.world?.npcs?.find(n => n.alive && n.name === target);
      const loc = n && World.locById(c, n.home);
      if (!loc) return ["The Pavilion cannot trace that cultivator."];
      intel.trackedNid = n.nid;
      message = `${n.name} was last seen in ${loc.name}.`;
      break;
    }
    case "realm_omen": {
      const theme = rng.choice(D.SECRET_REALMS);
      intel.realmOmen = { theme: theme.key, guardian: theme.guardian, element: theme.element };
      message = `The Pavilion foresees ${theme.guardian} in ${theme.name}, amid ${theme.element} qi.`;
      break;
    }
    case "break_omen":
      intel.breakOmen = true;
      message = "The Pavilion divines an auspicious path for your next breakthrough.";
      break;
    case "sect_weakness":
      if (!Object.hasOwn(D.SECT_BY_KEY, target)) return ["Choose a sect for the Pavilion to investigate."];
      intel.exposedSect = target;
      message = `The Pavilion exposes a weakness in the ${D.SECT_BY_KEY[target][1]}.`;
      break;
  }
  c.spiritStones -= offer.cost;
  return [message];
}

// Fold a stale copy of the same person (same nid) into the record we keep: fill
// what the keeper lacks, union their bonds, and let a recorded death stand.
function mergeNpcRecord(keep, dup) {
  for (const [field, value] of Object.entries(dup)) {
    if (keep[field] === undefined && value !== undefined) keep[field] = value;
  }
  if (Array.isArray(dup.bonds)) {
    keep.bonds ||= [];
    for (const bond of dup.bonds) {
      if (!keep.bonds.some(b => b.nid === bond.nid && b.kind === bond.kind)) keep.bonds.push(bond);
    }
  }
  if (dup.alive === false) keep.alive = false;
}

// Older saves can hold the same person twice in one list (same nid). Collapse
// those by stable identity only, preferring the record that carries kinship.
function dedupeByNid(list, prefer = () => false) {
  if (!Array.isArray(list)) return list;
  const byNid = new Map();
  const out = [];
  let changed = false;
  for (const npc of list) {
    if (npc?.nid == null) { out.push(npc); continue; }
    const kept = byNid.get(npc.nid);
    if (!kept) { byNid.set(npc.nid, npc); out.push(npc); continue; }
    changed = true;
    if (kept === npc) continue;
    const [keep, dup] = prefer(npc) && !prefer(kept) ? [npc, kept] : [kept, npc];
    mergeNpcRecord(keep, dup);
    if (keep !== kept) { out[out.indexOf(kept)] = keep; byNid.set(npc.nid, keep); }
  }
  return changed ? out : list;
}

// A relative saved before the world was first read carries no nid, while the
// world's copy of the same object does — both keep the family-tree ID only a
// relative is ever given. Re-join them by that ID (never by name): adopt the
// world's nid, or fold an already-split clone back into the relative and point
// every reference to the clone at the relative.
function rejoinFamilyDenizens(c, pop) {
  const kin = new Map((c.relationships || []).filter(n => n?.familyId).map(n => [n.familyId, n]));
  if (!kin.size) return pop;
  const remap = new Map();
  let out = pop;
  for (const npc of pop) {
    const relation = npc?.familyId != null ? kin.get(npc.familyId) : null;
    if (!relation || relation === npc || npc.nid == null) continue;
    if (relation.nid == null) {
      relation.nid = npc.nid;                     // the slot merge below shares the record
      continue;
    }
    if (relation.nid === npc.nid) continue;
    mergeNpcRecord(relation, npc);
    remap.set(npc.nid, relation.nid);
    if (out === pop) out = pop.slice();
    out.splice(out.indexOf(npc), 1);
  }
  if (!remap.size) return out;
  const people = new Set([...out, ...c.relationships]);
  for (const [from, to] of remap) {
    for (const n of [c, ...people]) {
      for (const b of n.bonds || []) if (b.nid === from) b.nid = to;
      if (n.parentNids?.includes(from)) n.parentNids = n.parentNids.map(id => id === from ? to : id);
    }
    const empire = c.world.empire;
    if (empire?.offices) for (const k of Object.keys(empire.offices)) if (empire.offices[k] === from) empire.offices[k] = to;
    if (empire?.sitting?.id === from) empire.sitting.id = to;
    for (const f of c.feuds || []) { if (f.nid === from) f.nid = to; if (f.against === from) f.against = to; }
    if (c.intel?.trackedNid === from) c.intel.trackedNid = to;
  }
  return out;
}

// A retainer is one person with a clan job, a social record and a place in
// the census. Keep the clan ID for old court appointments and the nid for
// world references. Names are never keys.
function bindClanRoster(c) {
  const clan = c.clan, world = c.world;
  if (!clan?.kinsmen?.length || !world) return;
  const relations = c.relationships ||= [];
  const pop = Object.getOwnPropertyDescriptor(world, "npcs")?.value;
  const slots = new Map((pop || []).map(n => [n.nid, n]));
  const ids = new Set(), family = new Set();
  if (world._nid == null) world._nid = (pop || []).reduce((next,n) => Math.max(next,(n.nid ?? -1)+1),0);
  for (let i = 0; i < clan.kinsmen.length; i++) {
    let k = clan.kinsmen[i];
    // Some old saves have two roster slots with the same copied identifiers.
    if (ids.has(k.nid)) delete k.nid;
    if (family.has(k.familyId)) delete k.familyId;
    const existing = relations.find(n => n === k || (n.id === k.id && k.id &&
      (n.fromClan === clan.name || n.clanName === clan.name || n.nid === k.nid)));
    if (existing && existing !== k) {
      mergeNpcRecord(existing, k);
      k = clan.kinsmen[i] = existing;
    }
    const denizen = slots.get(k.nid);
    if (denizen && denizen !== k && denizen.id !== k.id) delete k.nid;
    if (k.nid == null) {
      while (slots.has(world._nid) || ids.has(world._nid) || relations.some(n => n.nid === world._nid)) world._nid++;
      k.nid = world._nid++;
    }
    ids.add(k.nid);
    k.familyId ??= "retainer-" + k.id;
    family.add(k.familyId);
    k.clanRole ??= k.recruited ? "prodigy" : effectiveRole(k);
    k.surname ??= surnameOf(k);
    k.home ??= clan.seatLoc;
    k.clanName ??= clan.name;
    k.favor ??= 0;
    k.kin ??= k.bloodKin || "Clan retainer";
    if (!Number.isFinite(k.affinity)) k.affinity = clamp(Math.round((k.loyalty ?? 50) / 2), 0, 50);
    const seed = [world.atlas?.seed ?? clan.name, clan.houseKey || c.backgroundKey, k.id].join("|");
    const rng = new RNG(hashStr(seed));
    k.tmpr ??= D.TEMPERAMENT_KEYS[hashStr("temperament|" + seed) % D.TEMPERAMENT_KEYS.length];
    k.sex ??= rng.choice(["male","female"]);
    // Old prepareKinsman copied the player's root onto a bare rollGenome
    // record. A real inherited genome carries potential or ancestry. Leave
    // those, independently rolled traits and every already repaired save alone.
    const copied = !k.clanProfile && k.geno?.rootKey === c.root?.key &&
      !k.ancestorIds && !k.parentNids && k.inheritanceSeed == null &&
      k.geno?.potential == null && !k.geno?.destinyKey && !k.natalConstellation;
    if (copied) {
      k.geno.rootKey = rollBirthRoot(rng)[0];
      delete k.rootElements;
      delete k.element;
      delete k.power;
    }
    if (k.geno?.imperialBlood || (c.backgroundKey === "imperial_heir" && k.id?.startsWith("k_dynasty_"))) {
      k.imperialBlood = true;
      if (k.geno) k.geno.imperialBlood = true;
      if (k.bloodKin === "Aunt by marriage") k.marriedIn = true;
    }
    if (!k.clanProfile || !k.geno) {
      prepareKinsman(c, clan, k, rng);
      k.clanProfile = true;
    }
    if (!existing) relations.push(k);
  }
  // Map the existing pedigree onto the same parent and marriage keys used by
  // the simulation. Do not infer kinship from surnames or shared membership.
  const branch = new Map(clan.kinsmen.map(k => [k.familyId,k]));
  for (const child of clan.kinsmen) {
    const pair = child.ancestorIds?.map(id => branch.get(id));
    if (pair?.length !== 2 || !pair.every(Boolean)) continue;
    child.parentNids ??= pair.map(p => p.nid);
    for (const [i,p] of pair.entries()) {
      const other = pair[1-i];
      if (!p.bonds?.some(b => b.kind === "spouse"))
        (p.bonds ||= []).push({nid: other.nid, kind:"spouse", since:0});
    }
  }
}

// Derive the relationship from a recorded parent. Neither a surname nor a
// court title proves that two people are related.
function recognizeFamilyBirth(c, child, parents) {
  if (!child.alive || child.familyId || !parents.length) return false;
  const female = child.sex === "female";
  const sibling = parents.some(p => c.parentNids?.includes(p.nid) && c.relationships.includes(p));
  let kin;
  if (sibling) kin = female ? "Sister" : "Brother";
  else {
    const relative = parents.find(p => p.familyId &&
      ["Brother","Sister","Uncle","Aunt by marriage","Cousin"].includes(familyRelation(p)));
    if (!relative) return false;
    const relation = familyRelation(relative);
    kin = ["Brother","Sister"].includes(relation) ? (female ? "Niece" : "Nephew")
      : relation === "Cousin" ? "First cousin once removed" : "Cousin";
    child.branchGeneration = kin === "Cousin" ? 0 : 1;
    child.ancestorIds = ["male","female"].map(sex => parents.find(p => p.sex === sex)?.familyId ?? null);
  }
  child.bloodKin = kin;
  if (!isCompanion(child)) {
    child.kin = kin;
    if (child.beforeCourt) child.beforeCourt.role = "family";
    else child.role = "family";
  }
  child.affinity ??= sibling ? 55 : 40;
  if (!c.relationships.includes(child)) c.relationships.push(child);
  return true;
}

function restoreFamilyBirths(c) {
  const parents = c.relationships.filter(n => ["Father","Mother"].includes(familyRelation(n)) && n.nid != null);
  if (!c.parentNids && parents.length) c.parentNids = parents.map(n => n.nid);
  // The old imperial background sometimes saved a sibling in People alone.
  // Reuse that exact record after family-ID reconciliation with the census.
  if (c.parentNids?.length && (c.generation || 1) === 1) {
    for (const n of c.relationships) {
      if (!n.alive || !["Brother","Sister"].includes(familyRelation(n))) continue;
      n.parentNids ??= c.parentNids.slice();
      if (n.nid == null) {
        n.nid = c.world._nid++;
        n.favor ??= 0;
        c.world.npcs.push(n);
      }
    }
  }
  const known = new Map(c.relationships.filter(n => n.nid != null).map(n => [n.nid,n]));
  for (const n of c.world.npcs) {
    if (n.parentNids?.length && !n.familyId)
      recognizeFamilyBirth(c, n, n.parentNids.map(id => known.get(id)).filter(Boolean));
  }
}

export function syncUnifiedNpcs(c) {
  if (c.clan?.kinsmen?.some(k => !k.clanProfile || !c.relationships?.includes(k))) bindClanRoster(c);
  const world = c.world;
  if (Array.isArray(c.relationships) && c.relationships.some(n => n?.nid != null)) {
    const deduped = dedupeByNid(c.relationships, n => !!(n.familyId || n.kin));
    if (deduped !== c.relationships) c.relationships = deduped;
  }
  const loaded = world && Object.getOwnPropertyDescriptor(world, "npcs")?.value;
  if (Array.isArray(loaded)) {
    let deduped = dedupeByNid(loaded, n => c.relationships?.includes(n));
    deduped = rejoinFamilyDenizens(c, deduped);
    if (deduped !== loaded) world.npcs = deduped;
  }
  if (!world || !c.relationships?.some(n => n.nid != null || (n.role === "nemesis" && n.alive))) return;
  ensureNids(world);
  const pop = world.npcs;
  if (!Array.isArray(pop)) return;
  const slots = new Map(pop.map((n, i) => [n.nid, i]));
  for (const relation of c.relationships) {
    if (relation.role === "nemesis" && relation.alive && relation.nid == null) {
      relation.home ??= c.location;
      relation.nid = world._nid++;
      relation.favor ??= 0;
    }
    if (relation.nid == null) continue;
    const slot = slots.get(relation.nid);
    const denizen = pop[slot];
    if (!denizen) {
      if (relation.alive) {
        slots.set(relation.nid, pop.length);
        world._nid = Math.max(world._nid, relation.nid + 1);
        pop.push(relation);
      }
      continue;
    }
    if (denizen === relation) continue;
    // Serialized saves duplicate shared objects. Keep world movement and bonds,
    // and restore player-side relationship fields onto the shared record.
    for (const field of ["home", "vendetta", "gatheringVisit", "favor"])
      if (denizen[field] !== undefined) relation[field] = denizen[field];
    mergeNpcRecord(relation, denizen);
    pop[slot] = relation;
  }
}

// Who lives where you stand, beyond the people you already know: a relative or
// bond who is also a world denizen is listed once, under the relationship.
export function peopleHere(c) {
  const known = (c.relationships || []).filter(n => n?.alive);
  const residents = (c.world?.npcs || []).filter(n => n?.alive && n.home === c.location && !known.some(r => sameNpc(r, n)));
  const cultivators = uniquePeople(residents.filter(n => !isMortalNpc(n))).sort((a, b) => (b.power || 0) - (a.power || 0));
  return { cultivators, mortals: uniquePeople(residents.filter(isMortalNpc)).length };
}

export function linkWorldNpc(c, npc) {
  if (!Array.isArray(c.world?.npcs)) ensurePopulation(c, new RNG(hashStr(c.name)));
  const world = c.world;
  ensureNids(world);
  npc.home ??= c.location;
  npc.nid ??= world._nid++;
  npc.favor ??= 0;
  if (!world.npcs.some(n => n.nid === npc.nid)) world.npcs.push(npc);
  syncUnifiedNpcs(c);
}

export function alertNpcFeud(c, defeated) {
  if (defeated.nid == null) return;
  const pop = c.world?.npcs || [];
  const source = pop.find(n => n.nid === defeated.nid) || defeated;
  creditBountyVictory(c, source);
  const feuds = c.feuds ||= [];
  const allies = new Set((source.bonds || []).filter(b => b.kind !== "nemesis" && b.kind !== "rival").map(b => b.nid));
  for (const n of pop) {
    if (!n.alive || n.nid === source.nid) continue;
    if (!allies.has(n.nid) && !n.bonds?.some(b => b.nid === source.nid && b.kind !== "nemesis" && b.kind !== "rival")) continue;
    n.vendetta = true;
    if (feuds.some(f => f.nid === n.nid && !f.resolved && !f.settled)) continue;
    feuds.push({ nid: n.nid, against: source.nid, avengerName: n.name, slainName: source.name, since: c.age });
    worldNews(c, "feud", `${n.name} swears vengeance over the defeat of ${source.name}.`, "flame");
  }
}

export function grantFavor(c, npc, amount = 1) {
  if (!npc?.alive || !Number.isFinite(amount) || amount <= 0) return 0;
  const bond = npc.nid == null ? npc : npcByNid(c, npc.nid) || npc;
  bond.favor = clamp((bond.favor || 0) + amount, 0, 100);
  return bond.favor;
}

export function callFavor(c, npc, purpose, rng) {
  const bond = npc?.nid == null ? npc : npcByNid(c, npc.nid);
  if (!bond?.alive || !(bond.favor >= 1)) return ["This cultivator owes you no favor."];
  if (!["defense", "delve", "mediate"].includes(purpose)) return ["Choose defense, a delve, or mediation."];
  const feud = purpose === "mediate" && c.feuds?.find(f => !f.resolved && !f.settled && npcByNid(c, f.nid)?.vendetta);
  if (purpose === "mediate" && !feud) return ["There is no feud to mediate."];
  const aid = c.favorAid ||= {};
  if (purpose !== "mediate" && aid[purpose]) return ["A cultivator has already promised aid for this purpose."];
  bond.favor--;
  if (feud) {
    const rival = npcByNid(c, feud.nid);
    if (rng.random() >= clamp(0.5 + (bond.affinity || bond.renown || 0) / 250, 0.15, 0.9))
      return [`${bond.name} seeks a truce, but ${rival.name} refuses.`];
    rival.vendetta = false;
    c.feuds = c.feuds.filter(f => f !== feud);
    return [`${bond.name} persuades ${rival.name} to put aside the feud.`, ...satisfyEnlightenment(c, 6), ...satisfyEnlightenment(c, 8)];
  }
  aid[purpose] = { name: bond.name, power: bond.power || npcPower(bond) };
  return [`${bond.name} agrees to aid your ${purpose}.`];
}

export function tickFeuds(c, rng) {
  const pending = c.pendingAuctionAmbush;
  const auctioneer = pending && npcByNid(c, pending.nid);
  if (pending && !auctioneer) c.pendingAuctionAmbush = null;
  const location = World.currentLoc(c);
  const ambush = auctioneer && (pending.locId === c.location || location?.links?.includes(pending.locId) || auctioneer.home === c.location);
  if (!ambush && !c.feuds?.length) return [];
  const open = (c.feuds || []).filter(f => !f.resolved && !f.settled);
  const rivals = open.map(f => npcByNid(c, f.nid)).filter(n => n?.vendetta);
  for (const f of c.feuds || []) {
    if ((!f.resolved && !f.settled) || open.some(other => other.nid === f.nid)) continue;
    const avenger = npcByNid(c, f.nid);
    if (avenger) avenger.vendetta = false;
  }
  c.feuds = (c.feuds || []).filter(f => rivals.some(n => n.nid === f.nid));
  const enemy = ambush ? auctioneer : rivals.find(n => n.home === c.location || location?.links?.includes(n.home));
  if (!enemy || rng.random() >= Math.max(0.05, 0.42 - (c.abodeLocation === c.location ? abodeWardBonus(c, "raidReduce") : 0))) return [];
  if (ambush) c.pendingAuctionAmbush = null;
  const ally = c.favorAid?.defense;
  if (ally) delete c.favorAid.defense;
  const pressure = enemy.power || npcPower(enemy);
  if ((power(c) + (ally?.power || 0)) * rng.uniform(0.8, 1.2) >= pressure) {
    enemy.vendetta = false;
    c.feuds = c.feuds.filter(f => f.nid !== enemy.nid);
    return [`${enemy.name} lays an ambush, but you drive them off.`, ...satisfyEnlightenment(c, 6), ...satisfyEnlightenment(c, 8)];
  }
  c.hp = Math.max(1, c.hp - c.maxHp * 0.3);
  return [`${enemy.name} catches you in an ambush. You escape wounded.`];
}

const CLAN_GIVEN_NAMES = ["Ming", "Shan", "Yue", "Feng", "Hao", "Ling", "Chen", "Qing", "Zhe", "Ruo", "Xuan", "Bo"];

// The first free "<surname> <given>" — the house's customary given names first,
// then two-character names — so no two living members of a house share a name.
function freeClanName(taken, surname, start = 0) {
  const len = CLAN_GIVEN_NAMES.length;
  for (let i = 0; i < len; i++) {
    const name = `${surname} ${CLAN_GIVEN_NAMES[(start + i) % len]}`;
    if (!taken.has(name)) return name;
  }
  for (const a of D.GIVEN_FIRST) for (const b of D.GIVEN_SECOND) {
    const name = `${surname} ${a}${b}`;
    if (!taken.has(name)) return name;
  }
  return `${surname} ${CLAN_GIVEN_NAMES[start % len]}`;
}
// Each living kinsman is their own person: none shares a name with you, a living
// relative or bond, or another kinsman (older saves and the fixed seed could).
function distinctKinsmenNames(c, clan) {
  const living = (clan.kinsmen || []).filter(k => k?.alive && k.name);
  if (!living.length) return;
  const taken = new Set([c.name, ...(c.relationships || []).filter(n => n?.alive && n.name && !living.includes(n)).map(n => n.name)]);
  for (const k of living) {

    if (taken.has(k.name)) {
      const [surname, ...given] = k.name.trim().split(/\s+/);
      k.name = freeClanName(taken, surname, CLAN_GIVEN_NAMES.indexOf(given.join(" ")) + 1);
    }
    taken.add(k.name);
  }
}
function seedClanKinsmen(surname, hallTier = 0) {
  const baseRealm = Math.min(3, Math.max(1, hallTier));
  return [
    { id: "k_elder_1",   name: `${surname} ${CLAN_GIVEN_NAMES[0]}`, role: "elder",   realm: Math.min(4, baseRealm + 1), talent: 55 + hallTier * 6, loyalty: 82, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
    { id: "k_captain_1", name: `${surname} ${CLAN_GIVEN_NAMES[1]}`, role: "captain", realm: baseRealm,                   talent: 52 + hallTier * 5, loyalty: 80, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
    { id: "k_steward_1", name: `${surname} ${CLAN_GIVEN_NAMES[2]}`, role: "steward", realm: Math.max(0, baseRealm - 1), talent: 48 + hallTier * 4, loyalty: 85, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99 },
  ];
}

function defaultRivalClans(bgKey) {
  const out = {};
  for (const h of D.RIVAL_CLANS) {
    out[h.key] = {
      rel: bgKey === "imperial_heir" ? 25 : bgKey === "royal" ? 15 : bgKey === "noble" ? 8 : bgKey === "fallen" ? -12 : 0,
      status: "neutral", // "neutral" | "allied" | "marriage_pact" | "feud"
    };
  }
  return out;
}

export function ensureClan(c) {
  const surname = (c.name || "Lin").split(/\s+/)[0];
  if (!c.clan) {
    const seatId = c.backgroundKey === "imperial_heir" ? getImperialCapital(c)?.id : c.birthLocId;
    const seat = (seatId != null ? World.locById(c, seatId) : null) || c.world?.locations.find(l => l.type === "village") || World.currentLoc(c);
    const start = D.CLAN_BG_STARTS[c.backgroundKey] || { standing: 0, wealth: 0, hallTier: 0 };
    c.clan = {
      name: c.backgroundKey === "imperial_heir" ? `Imperial House of ${surname}` : `${surname} Clan`,
      seatLoc: seat?.id ?? c.location,
      standing: start.standing,
      wealth: start.wealth,
      hallTier: start.hallTier,
      manuals: [],
      vault: [],
      ancestralTablets: start.hallTier > 0 ? [{ name: `First Ancestor ${surname}`, title: "House Founder", realm: start.hallTier + 2, generation: 0 }] : [],
      kinsmen: seedClanKinsmen(surname, start.hallTier),
      rivalClans: defaultRivalClans(c.backgroundKey),
      crisis: null,
      lastAided: null,
      lastWorshipAge: -99,
      lastAwakeningAge: -99,
      lastDrawAge: -99,
      lastDuelAge: -99,
      memberRank: D.CLAN_BORN_INNER.includes(c.backgroundKey) ? 1 : 0,
      contribution: 0,
    };
    if (c.backgroundKey === "imperial_heir") {
      const clan = c.clan;
      clan.memberRank = 2;
      clan.contribution = 160;
      clan.manuals = ["azure_cloud", "flowing_light"];
      clan.methods = [D.IMPERIAL_METHOD_KEY, backgroundStarterMethod(c)];
      clan.ancestralTablets = [
        { name: `${surname} Taizu`, title: "First Sovereign, Founder of the Citadel", realm: 8, generation: 0 },
        { name: `${surname} Jing`, title: "Keeper of the Nine Dragon Veins", realm: 6, generation: 1 },
        { name: `${surname} Zhao`, title: "Defender of the Celestial Gates", realm: 5, generation: 2 },
      ];
      clan.kinsmen = [
        ["elder", 6, 3], ["captain", 5, 3], ["steward", 4, 2],
        ["elder", 5, 3], ["captain", 4, 2], ["prodigy", 2, 1], ["prodigy", 1, 1],
      ].map(([role, realm, clanRank], i) => ({
        id: `k_dynasty_${i + 1}`, name: `${surname} ${CLAN_GIVEN_NAMES[i]}`, role, realm, clanRank,
        talent: 75 + realm * 2, loyalty: 88, qiExp: 0, recruited: false, alive: true, lastNurturedAge: -99,
      }));
      clan.vault = ["dragon_cauldron", "dragonscale_mail"].map((key, i) => {
        const [, label, , grade] = D.ARTIFACT_BY_KEY[key];
        return { id: `cv_${i + 1}_${key}`, key, label, grade, refinement: 0, customRecord: null };
      });
      clan.vaultSeq = clan.vault.length;
    }
  }
  const clan = c.clan;
  if (!Number.isFinite(clan.standing)) clan.standing = 0;
  if (!Number.isFinite(clan.wealth)) clan.wealth = 0;
  clan.hallTier = clamp(Math.trunc(clan.hallTier) || 0, 0, D.CLAN_HALLS.length - 1);
  if (!Array.isArray(clan.manuals)) clan.manuals = [];
  if (!Array.isArray(clan.vault)) clan.vault = [];
  if (!Array.isArray(clan.ancestralTablets)) clan.ancestralTablets = [];
  if (!Array.isArray(clan.kinsmen) || !clan.kinsmen.length) clan.kinsmen = seedClanKinsmen(surname, clan.hallTier);
  for (const kin of clan.kinsmen) {
    kin.qiExp = clamp(kin.qiExp || 0, 0, 100);
    kin.clanRank ??= 0;
    kin.clanContrib ??= 0;
    kin.clanName ??= clan.name;
  }
  distinctKinsmenNames(c, clan);
  if (!clan.rivalClans || typeof clan.rivalClans !== "object") clan.rivalClans = defaultRivalClans(c.backgroundKey);
  for (const h of D.RIVAL_CLANS) {
    if (h.key === clan.houseKey) continue;
    if (!clan.rivalClans[h.key]) clan.rivalClans[h.key] = { rel: 0, status: "neutral" };
  }
  if (clan.lastWorshipAge == null) clan.lastWorshipAge = -99;
  if (clan.lastAwakeningAge == null) clan.lastAwakeningAge = -99;
  if (clan.lastDrawAge == null) clan.lastDrawAge = -99;
  if (clan.lastDuelAge == null) clan.lastDuelAge = -99;
  if (!Number.isInteger(clan.memberRank)) {
    // Legacy saves: infer a fair rank from the house's standing and your realm.
    const born = D.CLAN_BORN_INNER.includes(c.backgroundKey) ? 1 : 0;
    let inferred = born;
    for (const r of D.CLAN_RANKS) if (r.rank > inferred && (c.realm || 0) >= r.minRealm && (clan.standing || 0) >= r.minStanding * 1.5) inferred = r.rank;
    clan.memberRank = Math.min(3, inferred);
  }
  clan.memberRank = clamp(clan.memberRank, 0, D.CLAN_RANKS.length - 1);
  if (!Number.isFinite(clan.contribution)) clan.contribution = 0;
  // Clan scriptures: a Tier-1 ancestral breathing method + methods enshrined by elders.
  if (!methodOf(clan.ancestralMethod)) {
    const lineage = D.CLAN_BORN_INNER.includes(c.backgroundKey);
    clan.ancestralMethod = lineage && c.root && c.root.key !== "none"
      ? (bestMethodFor(c, openMethodPool(1), false) || "five_phase_circulation") : lineage ? "five_phase_circulation" : "mortal_breathing";
  }
  if (!Array.isArray(clan.methods)) clan.methods = [];
  clan.methods = clan.methods.filter(k => methodOf(k));
  return clan;
}

/* --------------------------- clan rank gating ---------------------------- */
// The minimum clan rank each clan action demands (see D.CLAN_RANKS).
export const CLAN_ACTION_MIN_RANK = {
  remit: 0, worship: 0, patrol: 0, defend: 0, crisis_personal: 0,
  rebuild: 1, bestow_manual: 1, vault: 1, claim_method: 0, claim_enshrined_method: 1, enshrine_method: 3,
  nurtureKinsman: 2, drawClanTreasury: 2, hostClanAwakening: 2, crisis_retainers: 2,
  upgradeClanHall: 3, recruitClanProdigy: 3, clanDiplomacy: 3, resolveClanDuel: 3,
  marriage_pact: 4, hallTier3: 4,
};
// Clan leadership (Deacon and above) is no child's affair.
export const CLAN_LEADERSHIP_MIN_AGE = 16;
// Your effective clan rank: a held rank lapses to the highest your age permits.
export function clanRankOf(c) {
  const clan = ensureClan(c);
  let r = clan.memberRank || 0;
  while (r > 0 && (c.age || 0) < D.CLAN_RANKS[r].minAge) r--;
  // While a reigning relative heads the imperial house, the headship is theirs.
  if (clan.patriarchNid != null && clan.patriarchNid !== "player") r = Math.min(r, D.CLAN_RANKS.length - 2);
  return r;
}

/* ------------------- the imperial house: one head, one heir ------------------ */
// Your clan IS the reigning dynasty: same surname as the throne and imperial blood.
export function isImperialHouse(c) {
  const surname = c.world?.imperialSurname;
  return !!surname && !!c.clan && surnameOf(c) === surname &&
    !!(c.nobility?.imperialBlood || ["imperial_heir", "royal"].includes(c.backgroundKey));
}
// The person who heads the reigning house while they hold the throne: the
// player-Sovereign, or a blood relative (never a spouse) of the same surname.
function reigningHouseHead(c, sovereign) {
  if (!sovereign || !isImperialHouse(c)) return null;
  if (sovereign.isPlayer) return { id: "player", person: c };
  const person = sovereign.person;
  const relation = (c.relationships || []).find(n => sameNpc(n, person));
  if (!relation || relation.married || isCompanion(relation) || surnameOf(person) !== surnameOf(c)) return null;
  if (relation.role !== "family" && !isImperialKin(relation)) return null;
  if (person.nid == null) return null;
  return { id: person.nid, person };
}
const findPerson = (c, nid) => nid == null ? null
  : (c.relationships || []).find(n => n?.nid === nid) || (Array.isArray(c.world?.npcs) ? c.world.npcs.find(n => n?.nid === nid) : null);

// Reconcile the imperial house with the throne: the reigning relative is its
// Patriarch (shown on their own record, never as a second kinsman), seeded
// kinsmen never hold a rival headship, and the seat moves with the crown.
export function syncImperialClan(c, sovereign = getSittingSovereign(c)) {
  const clan = c.clan;
  if (!clan || !Array.isArray(clan.kinsmen)) return null;
  const head = reigningHouseHead(c, sovereign);
  const previous = clan.patriarchNid;
  if (previous != null && previous !== "player" && previous !== head?.id) {
    const former = findPerson(c, previous);
    if (former && former.clanName === clan.name && former.clanRank === 4) former.clanRank = former.alive ? 3 : 4;
  }
  if (!head) {
    // Checked: no reigning relative heads the house (the throne is vacant or
    // held outside it), so the headship rests with whoever has earned it.
    clan.patriarchNid = null;
    return null;
  }
  clan.patriarchNid = head.id;
  for (const k of clan.kinsmen) {
    if (!k.alive || (k.clanRank || 0) < 4) continue;
    k.clanRank = 3;                              // a Grand Elder, not a rival head
  }
  if (head.id === "player") {
    if ((c.age || 0) >= D.CLAN_RANKS[4].minAge) clan.memberRank = Math.max(clan.memberRank || 0, 4);
  } else {
    head.person.clanName = clan.name;
    head.person.clanRank = 4;
  }
  return head;
}

// Who heads your house right now: the reigning relative, you, or a kinsman.
export function clanPatriarch(c) {
  const clan = ensureClan(c);
  // A fresh birth defers its world; settle the headship on first read.
  if (clan.patriarchNid === undefined && c.world && isImperialHouse(c)) syncImperialClan(c);
  if (clan.patriarchNid === "player" || (clan.patriarchNid == null && clanRankOf(c) >= 4))
    return { isPlayer: true, person: c, name: c.name, kinsman: false };
  if (clan.patriarchNid != null) {
    const person = findPerson(c, clan.patriarchNid);
    if (person?.alive) {
      const relation = (c.relationships || []).find(n => sameNpc(n, person)) || person;
      return { isPlayer: false, person: relation, name: relation.name, kin: relation.kin || null, kinsman: false, sovereign: relation.nobilityRank === 7 };
    }
  }
  if (clan.houseKey) {
    const head = c.relationships.find(n=>n.alive && n.clanKey===clan.houseKey && n.clanRank===4);
    if (head) return {isPlayer:false,person:head,name:head.name,kin:head.kin,kinsman:false};
  }
  const kin = (clan.kinsmen || []).find(k => k.alive && k.clanRank >= 4);
  return kin ? { isPlayer: false, person: kin, name: kin.name, kinsman: true } : null;
}
export function isClanPatriarch(c, npc) {
  const head = c?.clan && clanPatriarch(c);
  return !!head && !head.isPlayer && sameNpc(head.person, npc);
}

// You are the named successor of the reigning house.
export function isCrownHeir(c) {
  if (!c?.alive || !c.clan || !isImperialHouse(c) || (c.nobility?.rank || 0) >= 7) return false;
  const offices = c.world?.empire?.offices;
  if (offices && Object.hasOwn(offices, "heir")) return offices.heir === "player";
  return hasSuccessionClaim(c);
}

// How your place in the house reads: a Crown Heir keeps that distinct standing
// at every age, while privileges still follow the age-gated held rank.
export function clanStanding(c) {
  const rank = clanRankOf(c);
  const rankName = D.clanRankName(rank, c.sex);
  if (!isCrownHeir(c)) return { key: D.CLAN_RANKS[rank].key, name: rankName, cn: D.CLAN_RANKS[rank].cn, rank, crownHeir: false, label: rankName, note: "" };
  const held = Math.min(c.clan.memberRank || 0, D.CLAN_RANKS.length - 2);
  const pending = held > rank ? D.CLAN_RANKS[held] : null;
  const note = `${rankName} privileges${pending ? ` · ${D.clanRankName(held, c.sex)} at ${pending.minAge}` : ""}`;
  const S = D.CROWN_HEIR_STANDING;
  return { key: S.key, name: S.name, cn: S.cn, rank, crownHeir: true, label: `${S.name} · ${rankName}`, note };
}
export function canClanAction(c, action) {
  const need = CLAN_ACTION_MIN_RANK[action] ?? 0;
  if (need >= 2 && (c.age || 0) < CLAN_LEADERSHIP_MIN_AGE) return false;
  return clanRankOf(c) >= need;
}
export function clanActionLockReason(c, action) {
  if (canClanAction(c, action)) return "";
  const need = CLAN_ACTION_MIN_RANK[action] ?? 0;
  if (need >= 2 && (c.age || 0) < CLAN_LEADERSHIP_MIN_AGE) return `too young — clan leadership opens at ${CLAN_LEADERSHIP_MIN_AGE}`;
  return `needs ${D.clanRankName(need, c.sex)} rank`;
}
function clanRankRefusal(c, action) {
  return celestialResult(false, `Clan rank too low: ${clanActionLockReason(c, action)} (you are ${D.clanRankName(clanRankOf(c), c.sex)}).`);
}
// Earn clan contribution from personal deeds for the house.
function creditClan(clan, standing, contrib = standing) {
  clan.standing += standing;
  clan.contribution = (clan.contribution || 0) + Math.max(0, Math.round(contrib));
}
// What the next clan rank demands, with a per-requirement ok flag.
export function clanPromotionStatus(c) {
  const clan = ensureClan(c);
  const cur = clan.memberRank || 0;
  const next = D.CLAN_RANKS[cur + 1];
  if (!next) return { next: null, ready: false, reqs: [] };
  const reqs = [
    { key: "realm", label: `Realm ${D.REALMS[next.minRealm][0]}`, ok: (c.realm || 0) >= next.minRealm },
    { key: "contribution", label: `${next.minContrib} contribution`, ok: (clan.contribution || 0) >= next.minContrib },
    { key: "standing", label: `${next.minStanding} clan standing`, ok: (clan.standing || 0) >= next.minStanding },
    { key: "age", label: `age ${next.minAge}`, ok: (c.age || 0) >= next.minAge },
  ];
  // The reigning Sovereign heads the imperial house; the headship passes with the throne.
  if (next.rank === 4 && clan.patriarchNid != null && clan.patriarchNid !== "player") {
    const head = clanPatriarch(c);
    reqs.push({ key: "headship", label: `the headship (held by the reigning ${head?.name || "Sovereign"})`, ok: false });
  }
  return { next, ready: reqs.every(r => r.ok), reqs };
}
export function promoteClanRank(c) {
  const clan = ensureClan(c);
  if (!c.alive) return celestialResult(false, "Cannot seek promotion.");
  const st = clanPromotionStatus(c);
  if (!st.next) return celestialResult(false, `You already lead the ${clan.name} as ${D.clanRankName(clan.memberRank, c.sex)}.`);
  if (!st.ready) return celestialResult(false, `Promotion to ${D.clanRankName(st.next.rank, c.sex)} requires ${st.reqs.filter(r => !r.ok).map(r => r.label).join(", ")}.`);
  clan.memberRank = st.next.rank;
  clan.standing += 4 * st.next.rank;
  return celestialResult(true, `✦ Before the ancestral tablets the elders confirm you as ${D.clanRankName(st.next.rank, c.sex)} (${st.next.cn}) of the ${clan.name}!`, { rank: st.next.rank });
}

/* ------------------------ nobility & the Imperial Court ------------------- */
function defaultNobility() {
  return { rank: 0, imperialBlood: false, formerNoble: false, courtService: false, fiefLocId: null, courtFavor: 0, mandate: 0,
    lastCourtAge: -99, lastAudienceAge: -99, lastTaxAge: -99, lastDecreeAge: -99, lastAcademyAge: -99, taxMode: "standard" };
}
function pickFiefLoc(c, prefer = null) {
  const locs = c.world?.locations || [];
  const pref = prefer != null ? World.locById(c, prefer) : null;
  if (pref && World.typeOf(pref)?.settle && pref.type !== "sect") return pref.id;
  const order = ["village", "town", "city"];
  for (const t of order) { const l = locs.find(x => x.type === t); if (l) return l.id; }
  return c.location ?? null;
}
const mandateMult = c => (c.destinies || []).includes("imperial_mandate") ? 1.25 : 1;
function birthNobility(c) {
  const n = defaultNobility();
  if (c.backgroundKey === "imperial_heir") {
    return { ...n, imperialBlood: true, rank: 6, courtFavor: 110, mandate: 55,
      fiefLocId: getImperialCapital(c)?.id ?? pickFiefLoc(c) };
  }
  if (c.backgroundKey === "royal") Object.assign(n, { imperialBlood: true, rank: 2, courtFavor: 35, mandate: 20 });
  else if (c.backgroundKey === "noble") Object.assign(n, { rank: 1, courtFavor: 15 });
  else if (c.backgroundKey === "fallen") n.formerNoble = true;
  if ((c.destinies || []).includes("imperial_mandate")) {
    n.courtFavor = Math.round(n.courtFavor * 1.25);
    n.mandate = Math.round(n.mandate * 1.25) + 5;
  }
  if (n.rank >= 1) n.fiefLocId = c.origin?.home ?? pickFiefLoc(c, c.birthLocId);
  return n;
}
export function ensureNobility(c) {
  if (!c.nobility || typeof c.nobility !== "object") c.nobility = birthNobility(c);
  const n = c.nobility, d = defaultNobility();
  for (const [k, v] of Object.entries(d)) if (n[k] === undefined || (typeof v === "number" && !Number.isFinite(n[k]))) n[k] = v;
  n.rank = clamp(Math.trunc(n.rank) || 0, 0, D.NOBILITY_RANKS.length - 1);
  n.courtFavor = clamp(n.courtFavor, 0, 200);
  n.mandate = clamp(n.mandate, 0, 100);
  n.imperialBlood = !!n.imperialBlood;
  n.formerNoble = !!n.formerNoble;
  n.courtService = n.courtService === true;
  if (!n.commissions || typeof n.commissions !== "object") n.commissions = {};
  if (!D.FIEF_TAX_MODES[n.taxMode]) n.taxMode = "standard";
  if (n.rank >= 1 && n.fiefLocId == null && c.world) n.fiefLocId = pickFiefLoc(c, c.birthLocId);
  if (c.statePreceptor) {
    if (n.rank === 7) c.statePreceptor = null;
    else {
      const capital = getImperialCapital(c);
      if (capital) c.statePreceptor.locId = capital.id;
    }
  }
  const world = Object.getOwnPropertyDescriptor(c, "world")?.value;
  normalizeSovereign(c, world && Object.getOwnPropertyDescriptor(world, "npcs")?.value, world?.throneVacant);
  return n;
}
export const nobilityRankName = c => peerName(ensureNobility(c).rank, c) || "Commoner";
// Dragon Qi (龙气): the dynasty's fortune, flowing to its peers by rank, mandate and
// imperial blood. Applied ONCE (single-stacked) to cultivation and breakthroughs.
export function nobilityDragonQiBonus(c) {
  const n = c?.nobility;
  if (!n || typeof n !== "object") return { cult: 0, breakthrough: 0 };
  const row = D.NOBILITY_RANKS[clamp(Math.trunc(n.rank) || 0, 0, D.NOBILITY_RANKS.length - 1)];
  let qi = (row?.dragonQi || 0) * (0.5 + clamp(n.mandate || 0, 0, 100) / 100);
  if (n.imperialBlood) qi += 0.02;
  qi = clamp(qi, 0, 0.3);
  return { cult: +qi.toFixed(4), breakthrough: +(qi / 4).toFixed(4) };
}
// Who may enter court: peers, imperial blood, Imperial Retainers (朝廷供奉),
// a State Preceptor, or a cultivator of Golden Core+.
export function courtAccess(c) {
  const n = ensureNobility(c);
  if (!c.alive) return { ok: false, reason: "The dead do not attend court." };
  if ((c.age || 0) < D.COURT_MIN_AGE) return { ok: false, reason: `too young — the court receives none under ${D.COURT_MIN_AGE}` };
  if (n.rank >= 1 || n.imperialBlood || n.courtService === true || c.statePreceptor || (c.realm || 0) >= 4 || n.formerNoble) return { ok: true, reason: "" };
  return { ok: false, reason: "commoners need a title, an Imperial Retainer's seal, a State Preceptor's seal, or Golden Core cultivation" };
}

/* ---------- Imperial Court Service (朝廷供奉) · the court's cultivation path ---------- *
 * A prodigy need not be born to the dynasty: the court recruits rising talents as
 * Imperial Retainers. Retainers, peers and Imperial Blood run Commissions for
 * favour, meditate in the Dragon-Vein Pool, attend the Imperial Academy and draw
 * on the Imperial Armory — then climb the peerage with the favour they earn. */
// Why a non-imperial cannot enter service yet ("" when they may).
export function imperialServiceStatus(c, opts = {}) {
  const n = ensureNobility(c);
  const J = D.IMPERIAL_SERVICE_JOIN;
  const member = n.courtService || n.rank >= 1 || n.imperialBlood;
  let reason = "";
  if (!c.alive) reason = "The dead serve no throne.";
  else if (member) reason = n.courtService ? "You already hold an Imperial Retainer's seal." : "You already stand among the dynasty's peers.";
  else if ((c.age || 0) < J.minAge) reason = `too young — the court recruits none under ${J.minAge}`;
  else if (!((c.realm || 0) >= 1 || (D.ROOT_TIER[c.root?.key] || 0) >= 3 || (c.reputation || 0) >= 20 || (c.charm || 0) >= 55 || opts.invited))
    reason = "the court recruits only proven talent — reach Qi Condensation, carry a Dual root or better, earn 20 reputation or 55 charm";
  else if (!opts.invited && !atImperialCapital(c)) reason = `present yourself at ${getImperialCapital(c)?.name || "the Imperial Capital"}`;
  return { ok: !reason, reason, member };
}
export function joinImperialCourt(c, opts = {}) {
  const st = imperialServiceStatus(c, opts);
  if (!st.ok) return celestialResult(false, `You cannot enter Imperial Service: ${st.reason}.`);
  const n = ensureNobility(c), J = D.IMPERIAL_SERVICE_JOIN;
  n.courtService = true;
  n.courtFavor = clamp(n.courtFavor + J.favor, 0, 200);
  n.mandate = clamp(n.mandate + J.mandate, 0, 100);
  c.reputation = (c.reputation || 0) + J.reputation;
  if (!c.titles) c.titles = [];
  if (!c.titles.includes("Imperial Retainer")) c.titles.push("Imperial Retainer");
  note(c, `Entered Imperial Service as a Retainer of the ${imperialDynastyName(c) || "dynasty"}.`);
  const text = `✦ You accept the Imperial Retainer's jade tally (入仕朝堂) of the ${imperialDynastyName(c) || "dynasty"} — the Dragon-Vein Pool, Imperial Academy and Armory open to you (+${J.favor} court favour, +${J.mandate} mandate, +${J.reputation} reputation).`;
  if (c.world) appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text: `${c.name} entered Imperial Service as a Retainer.` });
  return celestialResult(true, text, { favor: J.favor });
}
// Is the dynasty's cultivation open to c (service, peerage or blood) — and where?
function imperialMember(c) {
  const n = ensureNobility(c);
  return n.courtService || n.rank >= 1 || n.imperialBlood;
}
export function imperialCultivationSite(c) {
  if (atImperialCapital(c)) return "capital";
  const clan = c.clan;
  if ((clan?.hallTier || 0) >= 4 && clan.seatLoc != null && c.location === clan.seatLoc) return "citadel";
  return null;
}
export function imperialCommissionStatus(c, key) {
  const m = D.IMPERIAL_COMMISSION_BY_KEY[key];
  if (!m) return { ok: false, reason: "Unknown commission." };
  const n = ensureNobility(c);
  const acc = courtAccess(c);
  let reason = "";
  if (!acc.ok) reason = acc.reason;
  else if ((c.age || 0) < m.minAge) reason = `from age ${m.minAge}`;
  else if ((c.realm || 0) < m.minRealm && !(m.bloodOk && n.imperialBlood)) reason = `needs ${D.REALMS[m.minRealm][0]}${m.bloodOk ? " or Imperial Blood" : ""}`;
  else if (n.commissions[key] === c.age) reason = "already undertaken this year";
  return { ok: !reason, reason, commission: m };
}
export function doImperialCommission(c, key, rng = new RNG()) {
  const st = imperialCommissionStatus(c, key);
  if (!st.ok) return celestialResult(false, `The Ministry withholds that commission: ${st.reason}.`);
  const m = st.commission, n = ensureNobility(c), mm = mandateMult(c);
  n.commissions[key] = c.age;
  const favor = Math.round((m.favor + rng.randint(0, 4) + Math.floor((c.realm || 0) / 2)) * mm);
  const mandate = Math.round(m.mandate * mm);
  const stones = m.stones + (c.realm || 0) * 10;
  n.courtFavor = clamp(n.courtFavor + favor, 0, 200);
  n.mandate = clamp(n.mandate + mandate, 0, 100);
  c.spiritStones += stones;
  c.reputation = (c.reputation || 0) + (m.reputation || 0);
  const gains = [`+${favor} court favour`, `+${mandate} mandate`, `+${stones} 💎`];
  if (m.herbs) { c.herbs = (c.herbs || 0) + m.herbs; gains.push(`+${m.herbs} herbs`); }
  if (m.pills) { c.pills = (c.pills || 0) + m.pills; gains.push(`+${m.pills} Qi Pill${m.pills > 1 ? "s" : ""}`); }
  const lines = [];
  if (m.qi && canCultivateQi(c).ok) {
    const q = gainQi(c, rng, 0.15 * m.qi * 4);
    gains.push("+Qi");
    lines.push(...q.filter(x => /Advanced|epiphany/.test(x)));
  }
  const capital = getImperialCapital(c);
  if (capital && m.unrest) World.shiftUnrest(capital, m.unrest);
  if (c.world) { const emp = ensureEmpire(c); if (emp) emp.stability = clamp(emp.stability + 1, 0, 100); }
  return { ok: true, messages: [`⚔ ${m.name} (${m.cn}) — ${m.blurb} (${gains.join(", ")}${m.unrest ? `; capital unrest ${m.unrest}` : ""}).`, ...lines], favor, stones };
}
// Dragon-Vein Pool meditation (1 Cultivation deed) & Imperial Academy (1 Pursuit deed, once/yr).
export function imperialCultivateStatus(c, mode) {
  const n = ensureNobility(c);
  let reason = "";
  if (!c.alive) reason = "The dead do not cultivate.";
  else if (!imperialMember(c)) reason = "only Imperial Retainers, peers and those of Imperial Blood may enter";
  else if ((c.age || 0) < D.COURT_MIN_AGE) reason = `too young — from age ${D.COURT_MIN_AGE}`;
  else if (!imperialCultivationSite(c)) reason = `travel to ${getImperialCapital(c)?.name || "the Imperial Capital"}${(c.clan?.hallTier || 0) >= 4 ? " or your Dynasty Citadel" : ""}`;
  else if (mode === "dragon_pool") { const g = canCultivateQi(c); if (!g.ok) reason = g.reason; }
  else if (mode === "academy") {
    if (n.lastAcademyAge === c.age) reason = "already attended the Academy this year";
    else if (!n.imperialBlood && n.courtFavor < D.IMPERIAL_ACADEMY_COST) reason = `${D.IMPERIAL_ACADEMY_COST} court favour (you hold ${n.courtFavor})`;
  } else reason = "Unknown imperial cultivation.";
  return { ok: !reason, reason };
}
export const dragonPoolMultiplier = c => {
  const n = ensureNobility(c);
  const stab = c.world?.empire?.stability ?? 70;
  return +(1.75 + n.rank * 0.12 + stab * 0.003).toFixed(3);
};
const courtTechniquePool = c => {
  const signature = new Set(Object.values(D.SECT_ARTS).map(a => a[a.length - 1][0]));
  return Object.keys(D.TECHNIQUES).filter(k => [2, 3].includes(D.TECHNIQUES[k][1]) && !signature.has(k) && !(c.techniques || []).includes(k));
};
export function imperialCultivate(c, mode, rng = new RNG()) {
  const st = imperialCultivateStatus(c, mode);
  if (!st.ok) return celestialResult(false, `${mode === "academy" ? "The Imperial Academy" : "The Dragon-Vein Pool"} is closed to you: ${st.reason}.`);
  const n = ensureNobility(c);
  if (mode === "dragon_pool") {
    const mult = dragonPoolMultiplier(c);
    const q = gainQi(c, rng, 0.15 * mult);
    c.daoHeart = clamp((c.daoHeart ?? 10) + 3, 0, DAO_HEART_MAX);
    return { ok: true, messages: [`🐉 You sink into the Dragon-Vein Pool (龙脉灵池) beneath the palace; golden dragon-qi coils through your meridians (×${mult.toFixed(2)} Qi, +3 Dao Heart).`, ...q], mult };
  }
  n.lastAcademyAge = c.age;
  const cost = n.imperialBlood ? 0 : D.IMPERIAL_ACADEMY_COST;
  n.courtFavor -= cost;
  const comp = rng.randint(2, 3);
  c.comprehension = Math.min(160, (c.comprehension || 0) + comp);
  c.daoInsight = (c.daoInsight || 0) + 15;
  const lines = [`📚 The Hanlin scholars of the Imperial Academy (国子监) lecture on the Great Dao${cost ? ` (−${cost} court favour)` : " — your Imperial Blood seats you in the front row free"}: +${comp} Comprehension, +15 Dao Insight.`];
  const pool = courtTechniquePool(c);
  if (pool.length) {
    const t = rng.choice(pool);
    c.techniques.push(t);
    lines.push(`  A Hanlin academician entrusts you with a court art: ${D.TECHNIQUES[t][0]}!`);
  }
  return { ok: true, messages: lines, comprehension: comp };
}
// Imperial Armory (御库): spend court favour on supplies — in person at the
// capital, or by imperial courier for Viscounts+ and those of Imperial Blood.
export function imperialSupplyStatus(c, key) {
  const s = D.IMPERIAL_SUPPLY_BY_KEY[key];
  if (!s) return { ok: false, reason: "Unknown supply." };
  const n = ensureNobility(c);
  const acc = courtAccess(c);
  let reason = "";
  const remote = n.rank >= 2 || n.imperialBlood;
  if (!acc.ok) reason = acc.reason;
  else if (!imperialMember(c)) reason = "the Armory issues only to Retainers, peers and Imperial Blood";
  else if (!atImperialCapital(c) && !remote) reason = `collect it in person at ${getImperialCapital(c)?.name || "the Imperial Capital"}`;
  else if (n.courtFavor < s.cost) reason = `${s.cost} court favour (you hold ${n.courtFavor})`;
  else if (s.kind === "technique" && !Object.keys(D.TECHNIQUES).some(k => s.tiers.includes(D.TECHNIQUES[k][1]) && !(c.techniques || []).includes(k))) reason = "you already know every court manual";
  else if (s.kind === "method" && !retainerCanonFor(c)) reason = "no Profound canon in the Armory suits your root";
  return { ok: !reason, reason, supply: s, remote: !atImperialCapital(c) };
}
function retainerCanonFor(c) {
  ensureCultivationMethods(c);
  const keys = D.CULTIVATION_METHODS.filter(m => m.tier === 2 && !m.imperial && !c.cultivationMethods.includes(m.key)
    && methodCompatibility(c, m.key).usable && methodCompatibility(c, m.key).mult >= 1).map(m => m.key);
  return bestMethodFor(c, keys, false);
}
export function claimImperialSupply(c, key, rng = new RNG()) {
  const st = imperialSupplyStatus(c, key);
  if (!st.ok) return celestialResult(false, `The Imperial Armory refuses: ${st.reason}.`);
  const s = st.supply, n = ensureNobility(c);
  n.courtFavor -= s.cost;
  const lines = [`🏯 The Imperial Armory (御库) issues ${s.name} (${s.cn})${st.remote ? " by imperial courier" : ""} (−${s.cost} court favour).`];
  if (s.kind === "pills") lines.push(...grantPill(c, "qi", rng, 1, "buy"), ...grantPill(c, "qi", rng, 1, "buy"));
  else if (s.kind === "break") lines.push(...grantPill(c, "breakthrough", rng, 1, "buy"));
  else if (s.kind === "kit") { c.spiritStones += s.stones; c.herbs = (c.herbs || 0) + s.herbs; lines.push(`  +${s.stones} spirit stones, +${s.herbs} spirit herbs.`); }
  else if (s.kind === "technique") {
    const pool = Object.keys(D.TECHNIQUES).filter(k => s.tiers.includes(D.TECHNIQUES[k][1]) && !c.techniques.includes(k));
    const t = rng.choice(pool);
    c.techniques.push(t);
    lines.push(`  You study the court manual: ${D.TECHNIQUES[t][0]}! (${D.TECHNIQUES[t][4]})`);
  } else if (s.kind === "method") lines.push(...learnCultivationMethod(c, retainerCanonFor(c), "Imperial Armory"));
  return { ok: true, messages: lines, supply: key };
}

/* ---------- Clan Ancestral Spirit-Array (宗祠灵阵) cultivation ---------- */
export function clanArrayStatus(c) {
  const tier = c.clan?.hallTier || 0;
  let reason = "";
  if (!c.alive) reason = "The dead do not cultivate.";
  else if (!c.awakened) reason = "your root has not awakened";
  else if (tier < 1) reason = "the weathered shrine holds no spirit-array — raise a Timber Lineage Hall";
  else { const g = canCultivateQi(c); if (!g.ok) reason = g.reason; }
  return { ok: !reason, reason, mult: +(1.25 + tier * 0.22).toFixed(2) };
}
export function clanArrayCultivate(c, rng = new RNG()) {
  const st = clanArrayStatus(c);
  if (!st.ok) return celestialResult(false, `The Ancestral Spirit-Array lies dark: ${st.reason}.`);
  const clan = ensureClan(c);
  const q = gainQi(c, rng, 0.15 * st.mult);
  c.daoHeart = clamp((c.daoHeart ?? 10) + 2, 0, DAO_HEART_MAX);
  clan.contribution = (clan.contribution || 0) + 4;
  return { ok: true, messages: [`🏮 You sit at the heart of the ${clan.name}'s Ancestral Spirit-Array (宗祠灵阵); the tablets' resonance gathers qi around you (×${st.mult.toFixed(2)} Qi, +2 Dao Heart, +4 clan contribution).`, ...q], mult: st.mult };
}
export function attendImperialCourt(c, rng = new RNG()) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  const n = ensureNobility(c);
  const acc = courtAccess(c);
  if (!acc.ok) return celestialResult(false, `The palace gates stay shut: ${acc.reason}.`);
  if (n.lastCourtAge === c.age) return celestialResult(false, "You have already attended the Imperial Court this year.");
  n.lastCourtAge = c.age;
  const mm = mandateMult(c);
  if (n.rank === 7) {
    const mandate = Math.round(6 * mm), stones = 40;
    n.mandate = clamp(n.mandate + mandate, 0, 100);
    c.spiritStones += stones;
    creditClan(ensureClan(c), 5);
    return celestialResult(true, `You hold Imperial Court (临朝听政), hearing petitions from the Dragon Throne (+${mandate} mandate, +${stones} spirit stones, +5 clan standing).`, { mandate, stones });
  }
  const sovereign = getSittingSovereign(c);
  const kin = sovereign?.person && isImperialKin(sovereign.person);
  if (kin) adjustImperialAffinity(sovereign.person, 3);
  let favor = rng.randint(4, 9) + Math.floor((c.charm || 0) / 40) + n.rank + (n.imperialBlood ? 3 : 0) + (c.statePreceptor ? 4 : 0) + Math.floor((c.realm || 0) / 2);
  favor = Math.round(favor * mm);
  const mandate = Math.round((1 + Math.floor(n.rank / 2)) * mm);
  n.courtFavor = clamp(n.courtFavor + favor, 0, 200);
  n.mandate = clamp(n.mandate + mandate, 0, 100);
  const intrigue = rng.random() < 0.18;
  if (intrigue) n.courtFavor = clamp(n.courtFavor - 5, 0, 200);
  const greeting = sovereign ? "You bow before the Dragon Throne" : "You attend the court of the vacant Dragon Throne";
  return celestialResult(true, `${greeting} among the ${D.NOBILITY_RANKS[n.rank].name === "Commoner" ? "assembled officials" : "peers of the realm"} (+${favor} court favour, +${mandate} mandate${intrigue ? "; a rival minister's whispers cost you 5 favour" : ""}).${kin ? ` ${sovereign.person.name}, your ${sovereign.kin || "spouse"}, greets you warmly (+3 affinity).` : ""}`, { favor, mandate });
}

function adjustImperialAffinity(npc, amount) {
  npc.affinity = clamp((npc.affinity || 0) + amount, -100, 100);
}

export function canSeekImperialAudience(c, npc) {
  return !!(c.alive && npc?.alive && npc.nobilityRank === 7 && c.nobility?.rank !== 7 &&
    c.age >= D.COURT_MIN_AGE && c.nobility?.lastAudienceAge !== c.age &&
    sameNpc(getSittingSovereign(c)?.person, npc));
}

export function seekImperialAudience(c, npc) {
  if (!canSeekImperialAudience(c, npc))
    return celestialResult(false, "A private audience requires a living Sovereign, coming of court age, and an unused audience this year.");
  const n = ensureNobility(c);
  const sovereign = getSittingSovereign(c).person;
  n.lastAudienceAge = c.age;
  n.courtFavor = clamp(n.courtFavor + 8, 0, 200);
  n.mandate = clamp(n.mandate + 3, 0, 100);
  adjustImperialAffinity(sovereign, 5);
  return celestialResult(true, `${sovereign.name} receives you in private (+8 court favour, +3 mandate, +5 affinity).`);
}

export function canBestowPeerage(c, npc) {
  const age = npc?.born != null ? c.age - npc.born : npc?.age;
  return !!(c.alive && c.nobility?.rank === 7 && npc?.alive && age >= 16 &&
    (npc.nobilityRank || 0) < 6);
}

export function bestowPeerage(c, npc) {
  if (!canBestowPeerage(c, npc))
    return celestialResult(false, "Only the Sovereign may enfeoff a living adult below their peerage limit.");
  const n = ensureNobility(c);
  const rank = (npc.nobilityRank || 0) + 1;
  npc.nobilityRank = rank;
  npc.title = peerName(rank, npc);
  adjustImperialAffinity(npc, 8);
  n.mandate = clamp(n.mandate + 2, 0, 100);
  syncFamilyTree(c);
  return celestialResult(true, `You raise ${npc.name} to ${npc.title} (+8 affinity, +2 mandate).`, { rank });
}
export function petitionPeerage(c) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  const n = ensureNobility(c);
  const acc = courtAccess(c);
  if (!acc.ok) return celestialResult(false, `You cannot petition the throne: ${acc.reason}.`);
  const next = D.NOBILITY_RANKS[n.rank + 1];
  if (!next || next.rank >= 7) return celestialResult(false, n.rank >= 7 ? "You already sit upon the Dragon Throne." : "Only a claim upon the Dragon Throne itself lies above the grand ducal rank.");
  const cost = Math.round(next.favorCost / (n.imperialBlood ? 1.15 : 1));
  if ((c.realm || 0) < next.minRealm) return celestialResult(false, `The ${next.name} title demands ${D.REALMS[next.minRealm][0]} cultivation.`);
  if ((c.age || 0) < next.minAge) return celestialResult(false, `too young — the ${next.name} title is not granted before age ${next.minAge}.`);
  if (n.courtFavor < cost) return celestialResult(false, `Petitioning for ${next.name} costs ${cost} court favour (you hold ${n.courtFavor}).`);
  n.courtFavor -= cost;
  n.rank = next.rank;
  n.mandate = clamp(n.mandate + 5, 0, 100);
  if (n.fiefLocId == null) n.fiefLocId = pickFiefLoc(c, c.location);
  const fief = World.locById(c, n.fiefLocId);
  c.reputation += 4 * next.rank;
  return celestialResult(true, `✦ An imperial edict in vermilion ink: you are raised to ${next.name} (${next.cn})${fief ? `, holding the fief of ${fief.name}` : ""}!`, { rank: next.rank });
}
// Imperial Court → Cultivation Methods: a titled peer (Earl+), or one of Imperial
// Blood from Viscount up, may spend court favour to be granted the dynasty's canon.
export function imperialMethodStatus(c) {
  const n = ensureNobility(c);
  const key = D.IMPERIAL_METHOD_KEY, m = methodOf(key);
  ensureCultivationMethods(c);
  const owned = c.cultivationMethods.includes(key);
  const rankOk = n.rank >= D.IMPERIAL_METHOD_MIN_RANK || (n.imperialBlood && n.rank >= D.IMPERIAL_METHOD_BLOOD_MIN_RANK);
  const cost = D.IMPERIAL_METHOD_COST;
  const acc = courtAccess(c);
  let reason = "";
  if (owned) reason = `You already hold the ${m.name}.`;
  else if (!acc.ok) reason = `The palace gates stay shut: ${acc.reason}.`;
  else if (!rankOk) reason = `The Forbidden Archive opens only to an ${D.NOBILITY_RANKS[D.IMPERIAL_METHOD_MIN_RANK].name}+ (or a ${D.NOBILITY_RANKS[D.IMPERIAL_METHOD_BLOOD_MIN_RANK].name}+ of Imperial Blood).`;
  else if (n.courtFavor < cost) reason = `Claiming the ${m.name} costs ${cost} court favour (you hold ${n.courtFavor}).`;
  return { key, method: m, owned, rankOk, cost, ok: !reason, reason, compat: methodCompatibility(c, key) };
}
export function claimImperialMethod(c) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  const st = imperialMethodStatus(c);
  if (!st.method) return celestialResult(false, "The Forbidden Archive holds no such canon.");
  if (!st.ok) return celestialResult(false, st.reason);
  const n = ensureNobility(c);
  n.courtFavor -= st.cost;
  const learned = learnCultivationMethod(c, st.key, "Imperial Court");
  const lines = [`🐉 The Chamberlain of the Forbidden Archive unseals the ${st.method.name} (${st.method.cn}) for you (−${st.cost} court favour).`, ...learned];
  if (n.imperialBlood) lines.push("Your Imperial Blood stirs — the dragon canon recognises its own.");
  return { ok: true, messages: lines, method: st.key };
}
export function setFiefTaxMode(c, mode) {
  const n = ensureNobility(c);
  if (!D.FIEF_TAX_MODES[mode]) return celestialResult(false, "Unknown levy.");
  n.taxMode = mode;
  return celestialResult(true, `Your fief now pays the ${D.FIEF_TAX_MODES[mode].name} (${D.FIEF_TAX_MODES[mode].cn}).`);
}
export function collectFiefTax(c, mode = null) {
  const n = ensureNobility(c);
  if (!c.alive || n.rank < 1) return celestialResult(false, "Only a titled peer holds a fief to tax.");
  if ((c.age || 0) < D.COURT_MIN_AGE) return celestialResult(false, `too young — your stewards govern the fief until you are ${D.COURT_MIN_AGE}.`);
  if (n.lastTaxAge === c.age) return celestialResult(false, "Your fief's tax has already been gathered this year.");
  if (mode && D.FIEF_TAX_MODES[mode]) n.taxMode = mode;
  const tm = D.FIEF_TAX_MODES[n.taxMode] || D.FIEF_TAX_MODES.standard;
  const row = D.NOBILITY_RANKS[n.rank];
  const fief = World.locById(c, n.fiefLocId);
  const prosp = fief ? clamp(1 + ((fief.prosperity ?? 50) - 50) / 150, 0.6, 1.4) : 1;
  const stones = Math.max(1, Math.round(row.stipend * tm.mult * prosp));
  n.lastTaxAge = c.age;
  c.spiritStones += stones;
  n.mandate = clamp(n.mandate + tm.mandate, 0, 100);
  c.karma += tm.karma;
  if (fief && tm.unrest) World.shiftUnrest(fief, tm.unrest);
  return celestialResult(true, `Your stewards deliver the ${tm.name} from ${fief ? fief.name : "your fief"}: +${stones} spirit stones (mandate ${tm.mandate >= 0 ? "+" : ""}${tm.mandate}).`, { stones });
}
export function issueImperialDecree(c, key) {
  const n = ensureNobility(c);
  const dec = D.IMPERIAL_DECREE_BY_KEY[key];
  if (!dec) return celestialResult(false, "Unknown decree.");
  if (!c.alive || (c.age || 0) < D.COURT_MIN_AGE) return celestialResult(false, "You must be alive and of court age to put your seal to a decree.");
  if (n.rank < dec.minRank) return celestialResult(false, `${dec.name} requires the rank of ${D.NOBILITY_RANKS[dec.minRank].name}.`);
  if (c.age - (n.lastDecreeAge ?? -99) < dec.cooldown) return celestialResult(false, `Your chancery may issue another decree in ${dec.cooldown - (c.age - n.lastDecreeAge)} year(s).`);
  if (dec.stones < 0 && c.spiritStones < -dec.stones) return celestialResult(false, `${dec.name} costs ${-dec.stones} spirit stones.`);
  if (dec.mandate < 0 && n.mandate < -dec.mandate) return celestialResult(false, `${dec.name} would exhaust your mandate (needs ${-dec.mandate}).`);
  n.lastDecreeAge = c.age;
  c.spiritStones += dec.stones;
  n.mandate = clamp(n.mandate + Math.round(dec.mandate * (dec.mandate > 0 ? mandateMult(c) : 1)), 0, 100);
  n.courtFavor = clamp(n.courtFavor + dec.favor, 0, 200);
  c.karma += dec.karma || 0;
  if (dec.reputation) c.reputation += dec.reputation;
  if (dec.insight) c.daoInsight = (c.daoInsight || 0) + dec.insight;
  if (dec.clanStanding && c.clan) creditClan(ensureClan(c), dec.clanStanding);
  const fief = World.locById(c, n.fiefLocId);
  for (const loc of new Set([getImperialCapital(c), fief])) {
    if (!loc) continue;
    World.shiftUnrest(loc, dec.unrest);
    World.shiftProsperity(loc, -Math.round(dec.unrest / 2));
  }
  const text = `✦ By your seal, ${dec.name} (${dec.cn}) is proclaimed across the realm.`;
  if (c.world) {
    ensureEmpire(c).edicts.push({ age: c.age, key, name: dec.name, cn: dec.cn, issuer: c.name, note: dec.blurb });
    appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  }
  return celestialResult(true, text, { decree: dec.key });
}
function hasSuccessionClaim(c) {
  return hasPlayerClaim(c) || (isImperialHouse(c) && c.world?.empire?.offices?.heir === "player");
}

export function resolveImperialSuccession(c, departed, rng = new RNG()) {
  return withNameGuard(c, () => resolveImperialSuccessionUnguarded(c, departed, rng));
}
// A Sovereign has died: the designated Heir (else the first in the dynastic line,
// read against the departed) succeeds. With no one of the house left, the realm
// falls into a succession crisis: a claimant player is called, or the mightiest
// peer seizes the throne and founds a new dynasty. Never an unrelated official.
function resolveImperialSuccessionUnguarded(c, departed, rng = new RNG()) {
  if (departed?.alive || departed?.nobilityRank !== 7 || c.nobility?.rank === 7) return null;
  const world = c.world;
  if (!world || world.throneVacant || normalizeSovereign(c, Object.getOwnPropertyDescriptor(world, "npcs")?.value)) return null;
  const empire = world.empire;
  // Only an explicit designation overrides the customary line read against the departed.
  const designatedKey = empire?.heirDesignation != null && empire.heirDesignation !== "vacant" ? empire.heirDesignation : null;
  if (empire?.sitting && keyIs(c, empire.sitting.id, departed)) endImperialReign(c, empire, departed.ascended ? "ascension" : "death");
  // Reserve the seat before reading a lazily generated population.
  world.throneVacant = true;
  ensurePopulation(c, rng);
  const capital = getImperialCapital(c);
  const line = imperialHeirCandidates(c, departed, { natural: true });
  const designated = imperialPersonByKey(c, designatedKey);
  const heir = (designated && line.find(x => x.person === designated || (designated !== c && x.person !== c && sameNpc(x.person, designated)))?.person)
    || line[0]?.person || null;
  let text;
  if (heir === c) {
    text = `${departed.name} has left the Dragon Throne vacant. The Imperial Court calls you to claim the succession.`;
  } else if (heir) {
    crownSuccessor(c, heir, capital);
    syncFamilyTree(c);
    text = `${heir.name} succeeds ${departed.name} upon the Dragon Throne.`;
  } else if (c.alive && hasSuccessionClaim(c)) {
    text = `${departed.name} has left the Dragon Throne vacant with no heir of the blood. In the succession crisis, the Imperial Court calls you to claim the succession.`;
  } else {
    // Succession crisis: the house is extinct; the mightiest peer founds a new dynasty.
    const pop = world.npcs.filter(n => n?.alive && n !== departed && !isMortalNpc(n) && (n.nobilityRank || 0) >= 3 && !n.demonic);
    let founder = pop.sort((a, b) => (b.nobilityRank || 0) - (a.nobilityRank || 0) || (b.power || npcPower(b)) - (a.power || npcPower(a)))[0];
    if (!founder) {
      founder = makeWorldNpc(rng, { role: "court", realm: 6, home: capital?.id, age: 30 });
      linkWorldNpc(c, founder);
    }
    const surname = surnameOf(founder);
    founder.surname = surname;
    const fallen = world.dynastyName;
    world.imperialSurname = surname;
    world.dynastyName = `Imperial House of ${surname}`;
    crownSuccessor(c, founder, capital);
    syncFamilyTree(c);
    text = `${departed.name} leaves no heir of the blood, ending the ${fallen || "old dynasty"}. In the succession crisis ${founder.name} seizes the Dragon Throne and founds the ${world.dynastyName}.`;
  }
  ensureEmpire(c, rng);
  appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  return text;
}

export function dragonThroneStatus(c) {
  const n = ensureNobility(c);
  const succession = c.world?.throneVacant && hasSuccessionClaim(c);
  const realm = succession ? 2 : D.NOBILITY_RANKS[7].minRealm;
  const age = succession ? 16 : D.NOBILITY_RANKS[7].minAge;
  const favor = succession ? 40 : 80;
  const conquest = !isDynast(c, c);
  const mandate = succession ? 50 : conquest ? 95 : 70;
  const abdicated = (c.world?.empire?.household?.retired || []).includes("player");
  const reqs = [
    ...(abdicated ? [{ label: "an abdicated Sovereign may not reclaim the throne", ok: false }] : []),
    { label: succession ? "right of succession" : peerName(6, c) + " rank", ok: succession || n.rank >= 6 },
    { label: `${D.REALMS[realm][0]} cultivation`, ok: (c.realm || 0) >= realm },
    { label: `age ${age}`, ok: (c.age || 0) >= age },
    { label: `${favor} court favour`, ok: n.courtFavor >= favor },
    { label: `${mandate} mandate`, ok: n.mandate >= mandate },
  ];
  if (conquest) {
    reqs.push({ label: "a living ruler to challenge", ok: !!getSittingSovereign(c)?.person });
    reqs.push({ label: "another year to rally your forces", ok: n.lastThroneWar !== c.age });
  }
  const qualified = !!c.alive && n.rank < 7 && reqs.every(r => r.ok);
  return { ready: qualified && !conquest, canInvade: qualified && conquest, conquest, reqs };
}

// A foreign house has to defeat the reigning court in the capital. Keep the
// battle receipt local to the encounter, never a permanent claim on a later reign.
export function throneDefenders(c) {
  const empire = ensureEmpire(c);
  return [...new Set(["sovereign", "marshal", "preceptor"].map(k => imperialPersonByKey(c, empire.offices[k])))]
    .filter(p => p?.alive && p !== c && (p.nobilityRank === 7 || (!p.married && !isMortalNpc(p))));
}
export function beginThroneWar(c) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  if (!dragonThroneStatus(c).canInvade) return celestialResult(false, "You cannot raise a claim by conquest this year.");
  const defenders = throneDefenders(c);
  if (defenders[0]?.nobilityRank !== 7) return celestialResult(false, "The throne has no defender.");
  c.nobility.lastThroneWar = c.age;
  const war = { ruler: defenders[0].nid, age: c.age, reign: c.world.empire.sovereignCount };
  c.nobility.throneWar = war;
  return celestialResult(true, "Your banners appear at the gates of the Imperial Capital.", { defenders, war });
}
export function concludeThroneWar(c, war, outcome) {
  const n = ensureNobility(c);
  if (!war || n.throneWar !== war) return celestialResult(false, "There is no active war for the throne.");
  delete n.throneWar;
  if (!c.alive || war.age !== c.age || !atImperialCapital(c) || war.reign !== c.world.empire.sovereignCount ||
      getSittingSovereign(c)?.person.nid !== war.ruler) return celestialResult(false, "The claim has lapsed.");
  if (outcome !== "win") {
    n.mandate = Math.max(0, n.mandate - 20);
    const line = c.name + " failed to seize the capital and lost 20 mandate.";
    appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text: line });
    return celestialResult(false, line);
  }
  const empire = ensureEmpire(c);
  empire.stability = Math.max(0, empire.stability - 20);
  World.shiftUnrest(getImperialCapital(c), 15);
  return takeDragonThrone(c, n, true);
}
export function claimDragonThrone(c) {
  if (!atImperialCapital(c)) return palaceRefusal(c);
  const n = ensureNobility(c);
  if (n.rank >= 7) return celestialResult(false, "You already sit upon the Dragon Throne.");
  const st = dragonThroneStatus(c);
  if (st.conquest) return celestialResult(false, "Only victory over the ruling dynasty at the capital can found your dynasty.");
  if (!st.ready) return celestialResult(false, `The Dragon Throne is beyond your reach: needs ${st.reqs.filter(r => !r.ok).map(r => r.label).join(", ")}.`);
  return takeDragonThrone(c, n, false);
}
function takeDragonThrone(c, n, conquest) {
  const empire = ensureEmpire(c);
  const former = getSittingSovereign(c)?.person;
  const surname = surnameOf(c);
  if (former) {
    // The designated Heir or a kinsman of the house receives an abdication; anyone
    // else takes the throne by usurpation. The resolver retitles both.
    const abdicates = !conquest;
    if (empire) endImperialReign(c, empire, abdicates ? "abdication" : "usurpation");
    former.nobilityRank = 6;
    former.title = abdicates ? RETIRED_SOVEREIGN_TITLE : peerName(6, former);
    former.mandate = 0;
    appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text: conquest ? c.name + " defeated " + former.name + " and conquered the capital." : `${former.name} yielded the Dragon Throne to ${c.name}.` });
  }
  n.rank = 7;
  n.courtFavor = Math.max(0, n.courtFavor - 60);
  n.mandate = clamp(n.mandate + 10, 0, 100);
  c.reputation += 60;
  if (!n.imperialBlood) c.karma -= 10;
  n.imperialBlood = true;
  c.statePreceptor = null;
  if (c.world) {
    c.world.throneVacant = false;
    c.world.imperialSurname = surname;
    imperialDynastyName(c);
  }
  const clan = ensureClan(c);
  clan.name = `Imperial House of ${surname}`;
  syncHousehold(c);
  creditClan(clan, 100);
  if (c.age >= 16) clan.memberRank = Math.max(clan.memberRank, 4);
  for (const npc of c.relationships || []) {
    if (!npc.married && !isChildOfPlayer(npc)) continue;
    npc.imperialBlood = true;
    if (npc.geno) npc.geno.imperialBlood = true;
  }
  syncFamilyTree(c);
  if (!c.titles.includes("Imperial Sovereign")) c.titles.push("Imperial Sovereign");
  ensureEmpire(c);
  const text = "✦ The Nine Dragon Seal is pressed into your palm — you ascend the Dragon Throne as Imperial Sovereign (天子)! The dynasty's Dragon Qi roars through your meridians.";
  if (c.world) appendAnnal(c, { y: c.age, kind: "court", glyph: "nobility", text });
  return celestialResult(true, text, { rank: 7 });
}
// Yearly: the fief pays its levy automatically, favour fades a little without
// attendance, and a high mandate steadies the realm.
export function tickNobility(c) {
  if (!c?.alive || !c.nobility) return [];
  const n = ensureNobility(c);
  const msgs = [];
  if (n.rank >= 1 && n.lastTaxAge !== c.age && (c.age || 0) >= D.COURT_MIN_AGE) {
    const r = collectFiefTax(c);
    if (r.ok) msgs.push(`🏯 ${r.messages[0]}`);
  }
  if (n.lastCourtAge < c.age - 3 && n.courtFavor > 0) n.courtFavor = Math.max(0, n.courtFavor - 2);
  if (c.statePreceptor && n.courtFavor < 25) n.courtFavor = Math.min(25, n.courtFavor + 3);
  return msgs;
}

// Direct family live on their existing relationship records. They never consume
// retainer slots or receive a second yearly advancement from the clan loop.
export function householdMembers(c) {
  return uniquePeople((c.relationships || []).filter(n => n.alive &&
    !c.clan?.kinsmen?.includes(n) && (effectiveRole(n) === "family" || (n.married && isCompanion(n)))));
}
export function syncHousehold(c) {
  if (!c.clan) return;
  const seat = (c.nobility?.rank === 7 || isImperialHouse(c)) ? getImperialCapital(c)?.id : c.clan.seatLoc;
  for (const n of householdMembers(c)) {
    if (!n.married || !isCompanion(n)) continue;
    if (!n.householdOrigin) n.householdOrigin = { home: n.home ?? null, clanName: n.clanName ?? null, resides: !!n.resides };
    n.clanName = c.clan.name;
    if (!n.gatheringVisit && seat != null) n.home = n.resides && c.abodeLocation != null ? c.abodeLocation : seat;
    teachHouseMethod(c, n);
  }
}
export function leaveHousehold(n) {
  if (!n.householdOrigin) return;
  Object.assign(n, n.householdOrigin);
  delete n.householdOrigin;
}
export const lifeStatus = n => n.alive ? "Living" : n.ascended ? "Ascended" : "Deceased";

export function clanMartialPower(c) {
  const clan = ensureClan(c);
  const tier = D.clanTierOf(clan.standing)[0];
  const hall = clan.hallTier || 0;
  const kinsPower = (clan.kinsmen || []).filter(k => k.alive).reduce((acc, k) => acc + (k.realm + 1) * 22 + Math.round((k.talent || 50) * 0.4), 0);
  const pactBonus = Object.values(clan.rivalClans || {}).filter(r => r.status === "marriage_pact").length * 35;
  return tier * 25 + hall * 30 + clan.manuals.length * 14 + clan.vault.length * 18 + kinsPower + pactBonus +
    householdMembers(c).reduce((sum, n) => sum + (n.realm || 0) * 22, 0);
}

function spendClanOrPersonal(c, cost) {
  const clan = ensureClan(c);
  const total = (clan.wealth || 0) + (c.spiritStones || 0);
  if (total < cost) return null;
  const fromClan = Math.min(clan.wealth || 0, cost);
  const fromSelf = cost - fromClan;
  clan.wealth -= fromClan;
  c.spiritStones -= fromSelf;
  return { fromClan, fromSelf };
}

export function clanAction(c, action, manual = null) {
  const clan = ensureClan(c);
  if (clan.lastAided === c.age) return ["You already aided your clan this year."];
  if (Object.hasOwn(CLAN_ACTION_MIN_RANK, action) && !canClanAction(c, action))
    return [`Your clan rank is too low: ${clanActionLockReason(c, action)}.`];
  switch (action) {
    case "remit":
    case "rebuild": {
      const cost = action === "remit" ? 60 : 150;
      if (c.spiritStones < cost) return [`Your clan needs ${cost} stones.`];
      c.spiritStones -= cost;
      clan.wealth += cost;
      creditClan(clan, Math.round((action === "remit" ? 16 : 30) * (1 + (birthModifiers(c).clanStandBonus || 0))));
      if (action === "rebuild") World.shiftProsperity(World.locById(c, clan.seatLoc), 8);
      break;
    }
    case "bestow_manual":
      if (!manual || !c.techniques.includes(manual)) return ["Choose a manual you have learned."];
      if (clan.manuals.includes(manual)) return ["The clan already holds that manual."];
      clan.manuals.push(manual);
      creditClan(clan, 12 + techTier(c, manual) * 4);
      break;
    case "patrol":
    case "defend":
      if (!c.alive || c.realm < 2) return ["Reach realm 2 to defend your clan against cultivators."];
      creditClan(clan, 22);
      c.karma += 5;
      World.shiftUnrest(World.locById(c, clan.seatLoc), -10);
      break;
    default: return ["Choose a clan action."];
  }
  clan.lastAided = c.age;
  if (clan.standing >= 180) Meta.unlock("clan_patriarch");
  return [`You aid the ${clan.name}. (Standing ${clan.standing})`, ...satisfyEnlightenment(c, 4)];
}

export function upgradeClanHall(c) {
  const clan = ensureClan(c);
  const next = D.CLAN_HALL_BY_TIER[(clan.hallTier || 0) + 1];
  if (!c.alive || !next) return celestialResult(false, "Your Ancestral Clan Compound has reached the Immortal Dynasty Citadel peak.");
  if (!canClanAction(c, "upgradeClanHall")) return clanRankRefusal(c, "upgradeClanHall");
  if (next.tier >= 3 && !canClanAction(c, "hallTier3")) return clanRankRefusal(c, "hallTier3");
  const paid = spendClanOrPersonal(c, next.cost);
  if (!paid) return celestialResult(false, `Upgrading to ${next.name} requires ${next.cost} stones (combined Clan Treasury + personal stones).`);
  clan.hallTier = next.tier;
  clan.standing += 20 * next.tier;
  World.shiftProsperity(World.locById(c, clan.seatLoc), 6);
  if (clan.standing >= 180) Meta.unlock("clan_patriarch");
  return celestialResult(true, `✦ Banners rise over your new ${next.name} (${next.cn})! Vault cap ${next.vaultCap}, +${Math.round(next.bloodlineBonus * 100)}% bloodline tempering (${paid.fromClan} treasury + ${paid.fromSelf} personal stones).`, { hall: next });
}

export function drawClanTreasury(c) {
  const clan = ensureClan(c);
  if (!c.alive) return celestialResult(false, "Cannot draw from the clan treasury.");
  if (!canClanAction(c, "drawClanTreasury")) return clanRankRefusal(c, "drawClanTreasury");
  if (clan.lastDrawAge === c.age) return celestialResult(false, "You already drew a stipend from the Clan Treasury this year.");
  if ((clan.wealth || 0) < 40) return celestialResult(false, "The Clan Treasury holds fewer than 40 spirit stones.");
  const amount = Math.max(20, Math.floor(clan.wealth * 0.30));
  clan.wealth -= amount;
  c.spiritStones += amount;
  clan.standing = Math.max(0, clan.standing - 6);
  clan.lastDrawAge = c.age;
  return celestialResult(true, `You draw ${amount} spirit stones from the ${clan.name} treasury (−6 standing; ${clan.wealth} stones remain).`, { amount });
}

export function storeClanHeirloom(c, artKey) {
  const clan = ensureClan(c);
  const hall = D.CLAN_HALL_BY_TIER[clan.hallTier] || D.CLAN_HALLS[0];
  if (!c.alive) return celestialResult(false, "Cannot store an heirloom.");
  if (!canClanAction(c, "vault")) return clanRankRefusal(c, "vault");
  if (clan.vault.length >= hall.vaultCap)
    return celestialResult(false, `Clan Heirloom Vault is full (${clan.vault.length}/${hall.vaultCap}). Upgrade your Clan Hall or claim an heirloom first.`);
  if (clan.vault.some(v => v.key === artKey))
    return celestialResult(false, "The Clan Heirloom Vault already holds a copy of that treasure.");
  ensureEquipment(c);
  const art = artifactMeta(c, artKey);
  if (!art || !c.artifacts.includes(artKey) || isEquipped(c, artKey) || isNatalTreasure(c, artKey))
    return celestialResult(false, "Choose a spare, unequipped, non-Natal treasure to enshrine in the Clan Vault.");
  const customRecord = c.customArtifacts?.find(a => (a?.key ?? a?.[0]) === artKey);
  clan.vaultSeq = (clan.vaultSeq || 0) + 1;
  const item = {
    id: `cv_${clan.vaultSeq}_${artKey}`,
    key: artKey,
    label: art[1],
    grade: art[3],
    refinement: refineLevel(c, artKey),
    customRecord: customRecord ? structuredClone(customRecord) : null,
  };
  removeArtifact(c, artKey);
  if (c.refinement) delete c.refinement[artKey];
  clan.vault.push(item);
  creditClan(clan, 10);
  return celestialResult(true, `✦ You enshrine ${item.label}${item.refinement ? ` +${item.refinement}` : ""} in the ${clan.name} Heirloom Vault (+10 standing; inherited by future heirs).`, { item });
}

export function claimClanHeirloom(c, itemId) {
  const clan = ensureClan(c);
  if (!c.alive) return celestialResult(false, "Cannot claim an heirloom.");
  if (!canClanAction(c, "vault")) return clanRankRefusal(c, "vault");
  const idx = clan.vault.findIndex(v => v.id === itemId);
  if (idx < 0) return celestialResult(false, "Heirloom not found in the Clan Vault.");
  const item = clan.vault[idx];
  if (c.artifacts.includes(item.key)) return celestialResult(false, `You already carry ${item.label}.`);
  if (item.customRecord && !c.customArtifacts?.some(a => (a?.key ?? a?.[0]) === item.key)) {
    (c.customArtifacts ||= []).push(customArtifactRecord(structuredClone(item.customRecord)));
  }
  if (!artifactMeta(c, item.key)) return celestialResult(false, `Cannot restore metadata for ${item.label}.`);
  acquireArtifact(c, item.key);
  if (!c.artifacts.includes(item.key)) return celestialResult(false, `Failed to withdraw ${item.label} from the Clan Vault.`);
  clan.vault.splice(idx, 1);
  if (item.refinement > 0) bumpRefinement(c, item.key, item.refinement);
  return celestialResult(true, `You withdraw ${item.label}${item.refinement ? ` +${item.refinement}` : ""} from the ${clan.name} Heirloom Vault.`, { item });
}

function prepareKinsman(c, clan, kin, rng) {
  if (!kin.geno) kin.geno = rollGenome(rng);
  if (kin.imperialBlood) kin.geno.imperialBlood = true;
  rollNpcBirthTraits(kin, rng);
  if (!kin.clanProfile && !kin.ancestorIds && !kin.parentNids && kin.realm > npcRealmCap(kin)) {
    fitNpcRootToRealm(kin, kin.realm, rng, CULTIVATOR_ROOTS.filter(row => D.ROOT_TIER[row[0]] < 6));
    if (kin.realm > npcRealmCap(kin)) grantNpcCeilingException(kin, kin.realm - npcRealmCap(kin), "Prior clan training");
  }
  kin.methodKey ??= null;
  ensureNpcProfile(kin, rng, { age: kin.role === "prodigy" ? 12 : 25 });
  const method = selectNpcMethod(kin, [clan.ancestralMethod, ...clan.methods], [c]);
  if (method) kin.methodKey = method;
  kin.clanName = clan.name;
  kin.clanRank ??= 0;
  kin.clanContrib ??= 0;
  return npcMethodSpeedMult(kin);
}

export function nurtureKinsman(c, kinsmanId, rng = new RNG()) {
  const clan = ensureClan(c);
  const k = clan.kinsmen.find(x => x.id === kinsmanId && x.alive);
  if (!c.alive || !k) return celestialResult(false, "Choose a living clan kinsman to nurture.");
  if (!canClanAction(c, "nurtureKinsman")) return clanRankRefusal(c, "nurtureKinsman");
  if (k.lastNurturedAge === c.age) return celestialResult(false, `${k.name} has already received clan guidance this year.`);
  const cost = 40 + k.realm * 25;
  const paid = spendClanOrPersonal(c, cost);
  if (!paid) return celestialResult(false, `Nurturing ${k.name} requires ${cost} stones (treasury + personal).`);
  k.lastNurturedAge = c.age;
  k.loyalty = clamp((k.loyalty || 70) + 6, 0, 100);
  k.talent = clamp((k.talent || 50) + rng.randint(2, 5), 10, 100);
  // Shared blood answers a blood-gifted patriarch: bloodlineTemperBonus quickens kin, clanStandBonus lifts the house.
  const bm = birthModifiers(c);
  const pace = prepareKinsman(c, clan, k, rng);
  k.qiExp = (k.qiExp || 0) + Math.round((45 + clan.manuals.length * 6) * (1 + Math.max(0, bm.bloodlineTemperBonus || 0)) * pace);
  const standMult = 1 + (bm.clanStandBonus || 0);
  k.qiExp = Math.min(100, k.qiExp);
  let broke = false, sg;
  if (pace && k.qiExp >= 100 && k.realm < Math.min(7, c.realm + 1, npcRealmCap(k))) {
    k.qiExp -= 100;
    k.realm++;
    syncNpcLifespan(k, true);
    equipNpcWeapon(k);
    k.power = npcPower(k);
    sg = Math.round(12 * standMult);
    broke = true;
  } else {
    sg = Math.round(6 * standMult);
  }
  creditClan(clan, sg);
  return celestialResult(true, broke
    ? `✦ Under your personal tutelage, ${k.name} breaks through to ${D.REALMS[k.realm][0]}! (+${sg} clan standing)`
    : `You mentor ${k.name} with elixirs and scripture insights (Talent ${k.talent}, Progress ${k.qiExp}% · +${sg} standing).`, { kinsman: k, broke, standing: sg });
}

export function recruitClanProdigy(c, kinsmanId) {
  const clan = ensureClan(c);
  const k = clan.kinsmen.find(x => x.id === kinsmanId && x.alive && (x.clanRole || x.role) === "prodigy" && !x.recruited);
  if (!c.alive || !k) return celestialResult(false, "Choose an unrecruited Clan Prodigy.");
  if (!canClanAction(c, "recruitClanProdigy")) return clanRankRefusal(c, "recruitClanProdigy");
  if (k.realm < 2) return celestialResult(false, `${k.name} must reach at least ${D.REALMS[2][0]} before taking formal discipleship.`);
  const curDisciples = (c.relationships || []).filter(n => n.alive && n.role === "disciple").length;
  if (curDisciples >= 3) return celestialResult(false, "You already mentor 3 direct disciples (maximum cap).");
  prepareKinsman(c, clan, k, new RNG(hashStr(k.id + k.name)));
  const npc = Object.assign(k, {
    role: "disciple", recruited: true, affinity: 75, resides: !!c.abode,
    home: clan.seatLoc, fromClan: clan.name,
  });
  if (!c.relationships.includes(npc)) c.relationships.push(npc);
  linkWorldNpc(c, npc);
  clan.standing += 10;
  return celestialResult(true, `✦ ${k.name} bows three times before the ancestral tablets and enters your personal lineage as a Direct Disciple!`, { disciple: npc });
}

export function ancestralWorship(c, rng = new RNG(), opts = {}) {
  const clan = ensureClan(c);
  if (!c.alive) return celestialResult(false, "Cannot perform ancestral worship.");
  if (!canClanAction(c, "worship")) return clanRankRefusal(c, "worship");
  if (clan.lastWorshipAge === c.age) return celestialResult(false, "You have already offered incense at the Ancestral Shrine this year.");
  clan.lastWorshipAge = c.age;
  const bonusStanding = Number.isFinite(opts.bonusStanding) ? Math.floor(clamp(opts.bonusStanding, 0, 20)) : 6;
  const bonusHeart = Number.isFinite(opts.bonusHeart) ? Math.floor(clamp(opts.bonusHeart, 0, 12)) : 3;
  const bonusPurity = Number.isFinite(opts.bonusPurity) ? Math.floor(clamp(opts.bonusPurity, 0, 10)) : 0;
  const standGain = Math.round((bonusStanding + (clan.hallTier || 0) * 2) * (1 + (birthModifiers(c).clanStandBonus || 0)));
  creditClan(clan, standGain);
  c.daoHeart = clamp((c.daoHeart || 0) + bonusHeart, 0, DAO_HEART_MAX);
  let bloodMsg = "";
  if (c.bloodline && bonusPurity > 0 && c.bloodline.purity < 100) {
    c.bloodline.purity = Math.min(100, c.bloodline.purity + bonusPurity);
    c.bloodline.rank = Math.max(c.bloodline.rank, Math.min(4, 1 + Math.floor(c.bloodline.purity / 25)));
    recomputeMaxHp(c);
    bloodMsg = ` Ancestral Qi stirs your bloodline (+${bonusPurity}% purity)!`;
  }
  if (clan.standing >= 180) Meta.unlock("clan_patriarch");
  return celestialResult(true, `✦ Sandalwood smoke rises before the ${clan.name} tablets (+${standGain} standing, +${bonusHeart} Dao Heart).${bloodMsg}`, { standing: clan.standing });
}

export function hostClanAwakening(c, rng = new RNG(), opts = {}) {
  const clan = ensureClan(c);
  if (!c.alive) return celestialResult(false, "Cannot host a Coming-of-Age Awakening.");
  if (!canClanAction(c, "hostClanAwakening")) return clanRankRefusal(c, "hostClanAwakening");
  if (c.age - (clan.lastAwakeningAge ?? -99) < 5)
    return celestialResult(false, `The next Coming-of-Age Awakening Ceremony opens in ${5 - (c.age - clan.lastAwakeningAge)} year(s).`);
  const paid = spendClanOrPersonal(c, 80);
  if (!paid) return celestialResult(false, "Hosting the Coming-of-Age Awakening Ceremony costs 80 stones (treasury + personal).");
  clan.lastAwakeningAge = c.age;
  const bonusS = Number.isFinite(opts.bonusStanding) ? Math.floor(clamp(opts.bonusStanding, 0, 20)) : 8;
  const bm = birthModifiers(c);
  const sg = Math.round((12 + bonusS) * (1 + (bm.clanStandBonus || 0)));
  creditClan(clan, sg);
  World.shiftSentiment?.(World.locById(c, clan.seatLoc), 6);
  const hall = D.CLAN_HALL_BY_TIER[clan.hallTier] || D.CLAN_HALLS[0];
  const living = clan.kinsmen.filter(k => k.alive);
  const pBonus = Number.isFinite(opts.prodigyBonus) ? clamp(opts.prodigyBonus, 0, 0.5) : 0;
  // Potent ancestral blood stirs the young: bloodlineTemperBonus raises prodigy odds (capped).
  const bloodOdds = clamp((bm.bloodlineTemperBonus || 0) * 0.5, 0, 0.15);
  let prodigy = null;
  if (living.length < hall.maxKinsmen && rng.random() < 0.55 + clan.hallTier * 0.08 + pBonus + bloodOdds) {
    const surname = surnameOf(c);
    const name = freeClanName(namesInUse(c), surname, clan.kinsmen.length + rng.randint(0, 11));
    prodigy = {
      id: `k_prod_${c.age}_${clan.kinsmen.length}`,
      name,
      role: "prodigy",
      realm: 1,
      talent: clamp(68 + clan.hallTier * 5 + rng.randint(0, 18), 65, 99),
      loyalty: 85,
      qiExp: 20,
      recruited: false,
      alive: true,
      lastNurturedAge: -99,
    };
    Lineage.awakenCousin(c, prodigy, rng);
    clan.kinsmen.push(prodigy);
    syncUnifiedNpcs(c);
    syncFamilyTree(c);
  }
  return celestialResult(true, prodigy
    ? `✦ A spirit-testing jade flares blindingly at the ${clan.name} Awakening — young prodigy ${prodigy.name} (Talent ${prodigy.talent}) steps forth! (+${sg} standing)`
    : `You preside over the ${clan.name} Coming-of-Age Ceremony, steadying your house's mortal roots (+${sg} standing).`, { prodigy, standing: sg });
}

export function houseMembers(c, key) {
  return (c.world?.npcs || []).filter(n => n.alive && n.clanKey === key)
    .sort((a, b) => (b.power || npcPower(b)) - (a.power || npcPower(a)));
}

export function clanDiplomacy(c, houseKey, action, rng = new RNG()) {
  const clan = ensureClan(c);
  const house = D.RIVAL_CLAN_BY_KEY[houseKey];
  if (!c.alive || !house || houseKey === clan.houseKey) return celestialResult(false, "Choose another noble house.");
  if (!canClanAction(c, "clanDiplomacy")) return clanRankRefusal(c, "clanDiplomacy");
  const st = clan.rivalClans[houseKey] ||= { rel: 0, status: "neutral" };
  if (action === "gift") {
    const paid = spendClanOrPersonal(c, 70);
    if (!paid) return celestialResult(false, `Sending envoys to ${house.name} requires 70 stones (treasury + personal).`);
    st.rel = clamp(st.rel + 20, -100, 100);
    if (st.status === "feud" && st.rel >= -10) st.status = "neutral";
    clan.standing += 6;
    return celestialResult(true, `Your envoys deliver jade gifts to ${house.name} (Relation ${st.rel}, +6 standing).`, { house, rel: st.rel });
  }
  if (action === "marriage") {
    if (st.status === "marriage_pact") return celestialResult(false, `You already hold a Marriage Alliance with ${house.name}.`);
    if (!canClanAction(c, "marriage_pact")) return clanRankRefusal(c, "marriage_pact");
    if (st.rel < 20) return celestialResult(false, `${house.name} requires at least +20 relation before considering a Marriage Alliance (currently ${st.rel}).`);
    const paid = spendClanOrPersonal(c, 120);
    if (!paid) return celestialResult(false, `Betrothal gifts for ${house.name} require 120 stones (treasury + personal).`);
    st.status = "marriage_pact";
    st.rel = clamp(st.rel + 15, -100, 100);
    clan.standing += 18;
    return celestialResult(true, `✦ Red silk lanterns span the roads — ${clan.name} and ${house.name} seal a Marriage Alliance (+18 standing, +15 stones/yr trade, −5% market prices in their biome)!`, { house, status: st.status });
  }
  return celestialResult(false, "Choose a clan diplomacy action.");
}

export function resolveClanDuel(c, houseKey, won) {
  const clan = ensureClan(c);
  const house = D.RIVAL_CLAN_BY_KEY[houseKey];
  if (!house || houseKey === clan.houseKey) return celestialResult(false, "Choose another noble house.");
  if (!canClanAction(c, "resolveClanDuel")) return clanRankRefusal(c, "resolveClanDuel");
  if (clan.lastDuelAge === c.age) return celestialResult(false, "Your clan already dueled a noble house champion this year.");
  const st = clan.rivalClans[houseKey] ||= { rel: 0, status: "neutral" };
  clan.lastDuelAge = c.age;
  if (won) {
    const sg = Math.round(24 * (1 + (birthModifiers(c).clanStandBonus || 0)));
    creditClan(clan, sg);
    clan.wealth += 80;
    c.reputation += 12;
    st.rel = clamp(st.rel + (st.status === "feud" ? 10 : -5), -100, 100);
    if (clan.standing >= 180) Meta.unlock("clan_patriarch");
    return celestialResult(true, `✦ Your martial victory over ${house.name}'s champion echoes across the realm (+${sg} standing, +80 clan treasury, +12 reputation)!`, { won: true });
  }
  clan.standing = Math.max(0, clan.standing - 8);
  st.rel = clamp(st.rel - 8, -100, 100);
  return celestialResult(true, `${house.name}'s champion claims the ring — your clan bows and withdraws (−8 standing).`, { won: false });
}

export function resolveClanCrisis(c, mode = "retainers", won = null, rng = new RNG()) {
  const clan = ensureClan(c);
  if (!clan.crisis) return celestialResult(false, "No crisis currently threatens your ancestral clan.");
  if (mode === "retainers" && !canClanAction(c, "crisis_retainers")) return clanRankRefusal(c, "crisis_retainers");
  const sp = D.CLAN_CRISIS_BY_KEY[clan.crisis.key] || D.CLAN_CRISES[0];
  let victory = won;
  if (mode === "retainers") {
    const threat = Math.round(90 + D.clanTierOf(clan.standing)[0] * 45 * sp.threatMult);
    const mp = clanMartialPower(c);
    victory = mp >= threat || rng.random() < clamp(mp / Math.max(1, threat) * 0.75, 0.15, 0.92);
  }
  clan.crisis = null;
  if (victory) {
    const sg = Math.round(sp.standing * (1 + (birthModifiers(c).clanStandBonus || 0)));
    creditClan(clan, sg, mode === "personal" ? sg : Math.round(sg / 2));
    clan.wealth += sp.rewardStones;
    c.karma += 5;
    World.shiftUnrest(World.locById(c, clan.seatLoc), -12);
    if (clan.standing >= 180) Meta.unlock("clan_patriarch");
    return celestialResult(true, `✦ ${sp.name} repelled! The ${clan.name} stands unbroken (+${sg} standing, +${sp.rewardStones} clan treasury, −12 unrest).`, { won: true });
  }
  clan.standing = Math.max(0, clan.standing - 14);
  clan.wealth = Math.max(0, clan.wealth - Math.min(clan.wealth, 50));
  return celestialResult(true, `The ${sp.name} plundered the outer estates before withdrawing (−14 standing, −50 treasury).`, { won: false });
}

export function tickClan(c, rng = new RNG()) {
  if (!c.clan) return [];
  const clan = ensureClan(c), tier = D.clanTierOf(clan.standing);
  if (clan.lastIncome === c.age) return [];
  clan.lastIncome = c.age;
  const hasSteward = clan.kinsmen.some(k => k.alive && (k.clanRole || k.role) === "steward");
  const pactCount = Object.values(clan.rivalClans || {}).filter(r => r.status === "marriage_pact").length;
  const hall = D.CLAN_HALL_BY_TIER[clan.hallTier] || D.CLAN_HALLS[0];
  const baseStones = Math.round(tier[4] * (hasSteward ? 1.15 : 1)) + pactCount * 15;
  c.spiritStones += baseStones;
  c.herbs += tier[5];
  clan.wealth += baseStones + Lineage.houseRevenue(c);
  if (hall.standingYr > 0) clan.standing += hall.standingYr;
  if (clan.standing >= 180) Meta.unlock("clan_patriarch");
  if (c.statePreceptor) c.spiritStones += 20;
  // Living kinsmen cultivate each year powered by clan manuals & hall tier
  const msgs = [];
  const cultRate = 12 + clan.manuals.length * 4 + clan.hallTier * 4;
  for (const k of clan.kinsmen) {
    if (!k.alive || k.recruited) continue; // recruited disciples advance with the population or relationships
    const pace = prepareKinsman(c, clan, k, rng);
    k.age++;
    if (k.age > k.maxAge) {
      k.alive = false;
      msgs.push(k.name + " has died of old age at " + k.age + ".");
      if (k.nobilityRank === 7) resolveImperialSuccession(c, k, rng);
      continue;
    }
    tickNpcClanRank(k, false);
    if (!pace) advanceNpc(k, rng, c.world);
    k.qiExp = (k.qiExp || 0) + Math.round(cultRate * (0.6 + (k.talent || 50) / 100) * pace);
    k.qiExp = Math.min(100, k.qiExp);
    if (pace && k.qiExp >= 100 && k.realm < Math.min(7, Math.max(2, c.realm), npcRealmCap(k))) {
      k.qiExp -= 100;
      k.realm++;
      syncNpcLifespan(k, true);
      equipNpcWeapon(k);
      k.power = npcPower(k);
      clan.standing += 8;
      msgs.push(`✦ Clan ${D.CLAN_ROLE_BY_KEY[k.clanRole || k.role]?.name || "Kinsman"} ${k.name} broke through to ${D.REALMS[k.realm][0]}! (+8 clan standing)`);
    }
  }
  const foes = Object.keys(clan.rivalClans).filter(key => {
    const h = clan.rivalClans[key];
    return h.status === "feud" || (h.status === "neutral" && h.rel < 0);
  });
  if (clan.crisis) {
    const crisis = clan.crisis;
    if (crisis.key === "rival_vendetta" && !(crisis.houseKey ? foes.includes(crisis.houseKey) : foes.length)) {
      clan.crisis = null;
      msgs.push("The noble houses stand down. Diplomacy has ended the vendetta.");
    } else if (c.age > (crisis.spawnedAge ?? -1)) {
      const sp = D.CLAN_CRISIS_BY_KEY[crisis.key] || D.CLAN_CRISES[0];
      const defended = clanMartialPower(c) >= Math.round(90 + tier[0] * 45 * sp.threatMult);
      if (defended) {
        clan.crisis = null;
        msgs.push("Your household repelled the " + sp.name + " without your intervention.");
      } else msgs.push(...resolveClanCrisis(c, "unattended", false, rng).messages);
    }
    return msgs;
  }
  // Occasionally spawn a living Clan Crisis for Realm 2+ established houses
  if (!clan.crisis && c.realm >= 2 && clan.standing >= 20 && rng.random() < 0.16) {
    const candidates = D.CLAN_CRISES.filter(s => foes.length || s.key !== "rival_vendetta");
    const picked = rng.choice(candidates);
    clan.crisis = { key: picked.key, spawnedAge: c.age };
    if (picked.key === "rival_vendetta") clan.crisis.houseKey = rng.choice(foes);
    msgs.push(`⚠ Clan Crisis (${picked.cn}): ${picked.name} threatens the ${clan.name}! Visit People → Clan Hall to defend your house.`);
  }
  return msgs;
}

export function acceptStatePreceptor(c) {
  const nob = ensureNobility(c);
  if (nob.rank === 7) return ["The Imperial Sovereign cannot serve as State Preceptor."];
  if (c.statePreceptor) return ["You already serve as a State Preceptor."];
  if (c.realm < 4) return ["A mortal court seeks a Golden Core+ cultivator as State Preceptor (国师)."];
  const loc = getImperialCapital(c);
  if (!loc) return ["No mortal settlement stands ready to offer a State Preceptor's seal."];
  c.statePreceptor = { locId: loc.id, since: c.age };
  ensureClan(c);
  nob.courtFavor = clamp(nob.courtFavor + 20, 0, 200);
  const sovereign = getSittingSovereign(c);
  if (sovereign) adjustImperialAffinity(sovereign.person, 15);
  ensureEmpire(c);
  return [`✦ You accept the jade seal of State Preceptor (国师) in ${loc.name}.`, ...satisfyEnlightenment(c, 4)];
}

export function canInterveneMortalWar(c) {
  if (!c?.alive || c.realm < 4 || c.mortalWarAge === c.age) return false;
  const loc = World.locById(c, c.statePreceptor?.locId ?? c.location);
  if (!loc || !World.typeOf(loc).settle) return false;
  return (loc.unrest || 0) >= 25;
}

export function interveneMortalWar(c, choice = "protect") {
  if (!canInterveneMortalWar(c))
    return ["The mortal realm is at peace this year — there is no active dynastic conflict to intervene in."];
  const loc = World.locById(c, c.statePreceptor?.locId ?? c.location);
  if (choice !== "protect" && choice !== "exploit") return ["Choose whether to protect the mortals or exploit the war."];
  const protect = choice === "protect";
  c.mortalWarAge = c.age;
  c.karma += protect ? 35 : -35;
  World.shiftUnrest(loc, protect ? -20 : 20);
  if (!protect) c.spiritStones += 100;
  return [protect ? "You shield the mortal populace from the war. (+35 Karma)" :
    "You exploit the conflict to plunder the treasury. (−35 Karma)", ...satisfyEnlightenment(c, 4)];
}

export function specialtyPrice(c, key, selling = false) {
  const spec = D.SPECIALTY_BY_KEY[key];
  if (!spec?.basePrice) return 0;
  const local = spec.biome === World.biomeKeyOf(World.currentLoc(c));
  const mult = selling ? (local ? 0.55 : 1.25) * (1 + (birthModifiers(c).lootBonus || 0) * 0.5) : (local ? 0.8 : 1.65);
  return Math.max(1, Math.round(spec.basePrice * mult * marketMult(c) * marketDemandMult(c, key)));
}

export function grantSpecialty(c, key, amount = 1) {
  if (!Object.hasOwn(D.SPECIALTY_BY_KEY, key) || !Number.isSafeInteger(amount) || amount < 1) return 0;
  const stock = c.specialties ||= {};
  stock[key] = (stock[key] || 0) + amount;
  return stock[key];
}

export function buySpecialty(c, key, amount = 1) {
  const price = specialtyPrice(c, key) * amount;
  if (!World.hasMarket(c) || !Number.isSafeInteger(amount) || amount < 1 || !(price > 0)) return ["That specialty is unavailable here."];
  if (c.spiritStones < price) return [`You need ${price} stones.`];
  c.spiritStones -= price;
  grantSpecialty(c, key, amount);
  return [`You buy ${amount} × ${D.SPECIALTY_BY_KEY[key].name} for ${price} stones.`];
}

export function sellSpecialty(c, key, amount = 1) {
  const price = specialtyPrice(c, key, true) * amount;
  if (!World.hasMarket(c) || !Number.isSafeInteger(amount) || amount < 1 || !(price > 0) || !(c.specialties?.[key] >= amount))
    return ["You cannot sell that quantity here."];
  c.specialties[key] -= amount;
  c.spiritStones += price;
  return [`You sell ${amount} × ${D.SPECIALTY_BY_KEY[key].name} for ${price} stones.`];
}

export function ensureSecondHandStall(c, rng = new RNG()) {
  if (!World.hasMarket(c)) return [];
  const world = ensureCosmos(c.world), season = Math.floor(c.age / 3);
  world.secondHand = world.secondHand.filter(lot => lot.season === season);
  let lots = world.secondHand.filter(lot => lot.locId === c.location);
  if (lots.length) return lots;
  const keys = [...new Set(Array.from({ length: 3 }, () => randomArtifact(c, rng)))].filter(Boolean);
  lots = keys.map(key => ({
    key, locId: c.location, season, price: Math.max(1, Math.round(priceTreasure(c, key) * 0.65)),
    refinement: rng.randint(0, 2), sold: false,
  }));
  world.secondHand.push(...lots);
  return lots;
}

export function buySecondHand(c, key) {
  const season = Math.floor(c.age / 3);
  const lot = c.world?.secondHand?.find(l => l.locId === c.location && l.season === season && l.key === key && !l.sold);
  if (!lot || !World.hasMarket(c) || c.artifacts.includes(key)) return ["That second-hand treasure is unavailable."];
  if (c.spiritStones < lot.price) return [`The stall asks ${lot.price} stones.`];
  c.spiritStones -= lot.price;
  lot.sold = true;
  c.refinement[key] = lot.refinement;
  return acquireArtifact(c, key);
}

export function barterOffers(c) {
  if (c.realm < 5 || !World.hasMarket(c)) return [];
  const biome = World.biomeKeyOf(World.currentLoc(c));
  const local = D.specialtiesForBiome(biome);
  return local.flatMap(receive => D.BIOME_SPECIALTIES.filter(give => give.biome !== biome).map(give => ({
    id: `${give.key}:${receive.key}`, give: give.key, giveAmount: Math.max(1, Math.ceil(receive.basePrice / give.basePrice * (1 - (birthModifiers(c).marketDisc || 0)))),
    receive: receive.key, receiveAmount: 1,
  })));
}

export function executeBarter(c, id) {
  const offer = barterOffers(c).find(o => o.id === (id?.id ?? id));
  if (!offer || !(c.specialties?.[offer.give] >= offer.giveAmount)) return ["You lack the goods for this barter."];
  c.specialties[offer.give] -= offer.giveAmount;
  grantSpecialty(c, offer.receive, offer.receiveAmount);
  return [`You barter for ${D.SPECIALTY_BY_KEY[offer.receive].name}.`];
}

export function sealSpiritWill(c, message = "") {
  if (c.realm < 6 && !c.ascended) return ["Reach realm 6 to seal your spirit will."];
  if (c.spiritWillSealed) return ["Your spirit will is already sealed."];
  c.spiritWillSealed = true;
  c.willMessage = message.trim();
  const carried = (c.cultivationMethods || []).map(k => methodOf(k)?.name).filter(Boolean);
  return ["You seal a fragment of your spirit will for a future life.",
    ...(carried.length ? [`Your breathing methods (${carried.join(", ")}) are woven into the seal — your next life will remember them.`] : [])];
}

export function seedWorldEchoes(c) {
  const past = Meta.listEchoes();
  if (!past.length) return [];
  const world = ensureCosmos(c.world), ruins = world.locations.filter(l => l.type === "ruin");
  if (!ruins.length) return world.echoes;
  for (const echo of past) {
    if (world.echoes.some(e => e.id === echo.id)) continue;
    const loc = ruins[hashStr(echo.id) % ruins.length];
    world.echoes.push({ ...structuredClone(echo), locId: loc.id, resolved: false });
  }
  return world.echoes;
}

export function conquerPastEcho(c, id, rng) {
  const echo = c.world?.echoes?.find(e => e.id === (id?.id ?? id) && e.locId === c.location && !e.resolved && !e.conquered);
  if (!echo || !c.alive) return ["There is no unconquered past-life echo here."];
  const trial = clamp(0.5 + (c.realm - echo.realm) * 0.07 + c.soul / 500 + (echo.spiritWillSealed ? 0.12 : 0), 0.15, 0.95);
  if (rng.random() >= trial) {
    c.hp = Math.max(1, c.hp - c.maxHp * 0.2);
    return [`The will of ${echo.name} repels you.`];
  }
  echo.resolved = true;
  echo.conquered = true;
  echo.conqueredAge = c.age;
  c.daoInsight += 20 + echo.realm * 5;
  for (const art of echo.customTechs || []) {
    if (c.techniques.includes(art.key)) continue;
    c.customTechs.push(structuredClone(art));
    c.techniques.push(art.key);
  }
  Meta.unlock("past_will");
  const echoMethods = [];
  for (const k of echo.cultivationMethods || []) if (methodOf(k) && !(c.cultivationMethods || []).includes(k)) echoMethods.push(...learnCultivationMethod(c, k, `past-life echo of ${echo.name}`));
  return [`✦ Your Dao-heart stands firm and overcomes the ancient will of ${echo.name} (前世道统)!`, ...(echo.willMessage ? [`  「${echo.willMessage}」`] : []), ...echoMethods,
    ...satisfyEnlightenment(c, 6), ...satisfyEnlightenment(c, 8)];
}

export function recordLifeEcho(c) {
  if (c.realm < 6 && !c.ascended) return null;
  const { name, realm, age, ascended, abode, daos, customTechs, natalTreasure, spiritWillSealed, willMessage } = c;
  return Meta.recordEcho({
    name, realm, age, ascended, abode, daos, customTechs, natalTreasure, spiritWillSealed, willMessage,
    epithet: activeEpithet(c)?.text || "", abodeName: c.abode ? World.locById(c, c.abodeLocation)?.name : "",
    weaponSpirit: c.weaponSpirit ? { ...c.weaponSpirit } : null,
    cultivationMethods: (c.cultivationMethods || []).slice(), activeMethod: c.activeMethod || null,
  });
}

/* ------------------------ heavenly flames ------------------------------- */
export const activeFlame = c => Object.hasOwn(D.FLAME_BY_KEY, c.flame) ? D.FLAME_BY_KEY[c.flame] : null;

export function discoverFlame(c, key) {
  if (!Object.hasOwn(D.FLAME_BY_KEY, key)) return ["No chronicle speaks of such a Heavenly Flame."];
  const discoveries = c.discoveredFlames ||= [];
  if (discoveries.includes(key)) return [];
  discoveries.push(key);
  return [`✦ A whisper of primordial heat leads you to the trail of the ${D.FLAME_BY_KEY[key].name} (异火).`];
}

export function awardFlame(c, key) {
  if (!Object.hasOwn(D.FLAME_BY_KEY, key)) return { flame: null, bound: false, keptExisting: false };
  const flame = D.FLAME_BY_KEY[key];
  const discoveries = c.discoveredFlames ||= [];
  if (!discoveries.includes(key)) discoveries.push(key);
  const existing = activeFlame(c);
  if (existing && (existing.tier || 0) > (flame.tier || 0)) {
    Meta.unlock("flame_tamer");
    return { flame, existing, bound: false, keptExisting: true };
  }
  c.flame = key;
  Meta.unlock("flame_tamer");
  return { flame, existing, bound: true, keptExisting: false };
}

export function tameFlame(c, key, rng, opts = {}) {
  if (!c.alive || !c.discoveredFlames?.includes(key) || !Object.hasOwn(D.FLAME_BY_KEY, key))
    return ["Uncover a Heavenly Flame's trail before daring to subdue it."];
  const flame = D.FLAME_BY_KEY[key];
  if (c.flame === key) return [`The ${flame.name} already coils obediently within your dantian.`];
  if (c.realm < flame.minRealm) return [`Subduing the ${flame.name} demands at least ${D.REALMS[flame.minRealm][0]}.`];
  const strength = (c.soul + c.constitution) / 2 + c.realm * 5;
  const bonusC = (Number.isFinite(opts.bonusChance) ? clamp(opts.bonusChance, -0.25, 0.35) : 0) + (birthModifiers(c).flameBonus || 0);
  if (rng.random() >= clamp(0.5 + (strength - flame.difficulty) / 100 + bonusC, 0.08, bonusC > 0 ? 0.98 : 0.95)) {
    c.hp = Math.max(1, c.hp - Math.ceil(c.maxHp * 0.25));
    if (Number.isFinite(c.health)) c.health = Math.max(1, c.health - 12);
    return [`The ${flame.name} roars loose, searing your meridians before vanishing in a swirl of embers!`,
      ...(rng.random() < 0.35 ? inflictDaoScar(c, "meridian_tear") : [])];
  }
  c.flame = key;
  Meta.unlock("flame_tamer");
  return [`✦ You bend the ${flame.name} to your will — its undying fire settles like a lotus in your dantian!`];
}

/* ------------------------ spirit medicine garden ------------------------ */
export const gardenCapacity = c => Math.min(6, Math.max(0, c.abode || 0));

export function plantSeed(c, seedKey) {
  const seed = Object.hasOwn(D.SEED_BY_KEY, seedKey) && D.SEED_BY_KEY[seedKey];
  if (!seed) return ["No such spirit seed exists."];
  const plots = c.gardenPlots ||= [];
  if (plots.length >= gardenCapacity(c)) return ["Every spirit-earth bed in your garden is already sown."];
  if (c.spiritStones < seed.cost) return [`Sowing ${seed.name} requires ${seed.cost} spirit stones.`];
  c.spiritStones -= seed.cost;
  plots.push({ seedKey, plantedAge: c.age, matureAge: c.age + seed.years, ready: false });
  return [`You press ${seed.name} into the qi-rich loam of your Spirit Field (灵田).`];
}

export function tickGarden(c) {
  const lines = [];
  const loc = World.locById(c, c.abodeLocation);
  const fast = World.veinGradeOf(loc) >= 4 || c.abodeWard === "spirit_gather";
  const av = activeSoulAvatar(c);
  const avatarGarden = av && (av.post === "forage" || av.key === "alchemy_vessel") ? 1 : 0;
  const extraGrowth = Number(fast) + grottoBonus(c).gardenBonus + avatarGarden;
  for (const plot of c.gardenPlots || []) {
    if (plot.ready || plot.plantedAge >= c.age) continue;
    if (extraGrowth) plot.matureAge = Math.max(c.age, plot.matureAge - extraGrowth);
    if (c.age < plot.matureAge) continue;
    plot.ready = true;
    const seed = D.SEED_BY_KEY[plot.seedKey];
    if (seed) lines.push(`✦ Fragrance drifts from your Spirit Field — ${seed.name} is ripe for harvest!`);
  }
  return lines;
}

export function harvestPlot(c, idx) {
  const plot = Number.isInteger(idx) && c.gardenPlots?.[idx];
  const seed = plot && D.SEED_BY_KEY[plot.seedKey];
  if (!seed || !plot.ready) return ["That spirit bed has not yet reached maturity."];
  c.gardenPlots.splice(idx, 1);
  const herbYield = Math.max(1, Math.round(seed.yieldHerbs * (1 + (birthModifiers(c).gardenBonus || 0))));
  c.herbs += herbYield;
  if (seed.yieldSpecialty) grantSpecialty(c, seed.yieldSpecialty);
  if (seed.toxPurge) purgeToxicity(c, seed.toxPurge);
  c.daoInsight += seed.insight;
  if (seed.healBody) c.hp = Math.min(c.maxHp, c.hp + seed.healBody);
  const lines = [`You gather mature ${seed.name} from your Spirit Field (+${seed.yieldHerbs} herbs).`];
  if (seed.bodyTemper) lines.push(...advanceBodyTempering(c, seed.bodyTemper));
  if (seed.clearWall || plot.seedKey === "phoenix_bloom") lines.push(...satisfyEnlightenment(c));
  const scar = c.daoScars?.find(key => Object.hasOwn(D.DAO_SCAR_TYPES, key));
  if (plot.seedKey === "phoenix_bloom" && scar) lines.push(...mendDaoScar(c, scar));
  return lines;
}

/* ------------------------ cultivation puppets --------------------------- */
export const puppetPower = c => c.puppet && !c.puppet.damaged && c.puppet.hp > 0 ? c.puppet.power : 0;

export function awardPuppet(c, tier, customName = null) {
  const spec = D.puppetTierAt(tier);
  if (!spec) return null;
  if (c.puppet && c.puppet.tier >= spec.tier) {
    c.puppet.damaged = false;
    c.puppet.hp = c.puppet.maxHp;
    c.puppet.power = Math.round(c.puppet.power * 1.14);
    if (c.puppet.tier >= 3) Meta.unlock("puppet_master");
    return c.puppet;
  }
  const maxHp = Math.max(80, Math.round((c.maxHp || 120) * spec.hpMult));
  c.puppet = { tier: spec.tier, name: customName || spec.name, hp: maxHp, maxHp, power: Math.max(25, Math.round(basePower(c) * spec.powerMult)), damaged: false };
  if (spec.tier >= 3) Meta.unlock("puppet_master");
  return c.puppet;
}

export function craftPuppet(c, tier) {
  const spec = D.puppetTierAt(tier);
  if (!spec) return ["Unknown puppet blueprint."];
  if (c.puppet?.tier >= spec.tier) return ["Your current Battle Puppet already rivals or surpasses that tier."];
  const stock = c.specialties || {};
  if ((c.arraySkill || 0) < spec.minArray || c.spiritStones < spec.stones ||
      (stock.beast_core || 0) < spec.cores || !(stock[spec.specialty] > 0))
    return [`Refining ${spec.name} requires ${spec.minArray} Array Mastery, ${spec.stones} spirit stones, ${spec.cores} Beast Cores, and 1 ${D.SPECIALTY_BY_KEY[spec.specialty].name}.`];
  c.spiritStones -= spec.stones;
  stock.beast_core -= spec.cores;
  stock[spec.specialty]--;
  const maxHp = Math.max(1, Math.round(c.maxHp * spec.hpMult));
  c.puppet = { tier, name: spec.name, hp: maxHp, maxHp, power: Math.max(1, Math.round(basePower(c) * spec.powerMult)), damaged: false };
  if (tier >= 3) Meta.unlock("puppet_master");
  return [`✦ Runes flare across its joints as the ${spec.name} (战傀) awakens to guard your side.`];
}

export function repairPuppet(c) {
  const p = c.puppet;
  const spec = D.puppetTierAt(p?.tier);
  if (!spec) return ["You possess no Battle Puppet to mend."];
  if (!p.damaged && p.hp >= p.maxHp) return ["Your Battle Puppet's spirit-core hums unbroken."];
  if (c.spiritStones < spec.repairCost) return [`Mending the ${p.name} requires ${spec.repairCost} spirit stones.`];
  c.spiritStones -= spec.repairCost;
  p.damaged = false;
  p.hp = p.maxHp;
  return [`You re-inscribe the fractured runes and restore the ${p.name} to full combat readiness.`];
}

/* ------------------------ caravan escorts ------------------------------- */
export function caravanOffers(c, rng) {
  if (c.caravan || !World.hasMarket(c)) return [];
  const from = World.currentLoc(c);
  const nearby = c.world.locations.filter(loc => loc.id !== from.id && World.locMarket(loc))
    .map(loc => ({ loc, hops: World.path(c, from.id, loc.id, { roadsOnly: true })?.length - 1 }))
    .filter(({ hops }) => hops > 0)
    .sort((a, b) => a.hops - b.hops);
  return nearby.slice(0, 3).map(({ loc, hops }) => ({
    fromId: from.id, toId: loc.id, hopsLeft: hops, ambushed: false,
    reward: 30 + hops * 12 + rng.randint(0, 15),
    goods: rng.choice(["spirit herbs", "formation flags", "star-forged ores"]),
  }));
}

export function acceptCaravan(c, offer) {
  if (c.caravan) return ["You are already sworn to escort a merchant caravan."];
  const dest = World.locById(c, offer?.toId);
  const route = dest && World.path(c, c.location, dest.id, { roadsOnly: true });
  if (!offer || offer.fromId !== c.location || !World.hasMarket(c) || !route || route.length < 2 ||
      !World.locMarket(dest) || !Number.isSafeInteger(offer.reward) || offer.reward <= 0 || typeof offer.goods !== "string")
    return ["That escort contract is no longer posted at this market."];
  const hops = route.length - 1;
  const maxValidReward = 45 + hops * 12;
  const reward = Math.min(offer.reward, maxValidReward);
  c.caravan = { fromId: offer.fromId, toId: dest.id, reward, goods: offer.goods,
    hopsLeft: hops, ambushed: false };
  return [`You accept the escort banner (押镖) for a convoy of ${offer.goods} bound for ${dest.name}.`];
}

export function tickCaravanTravel(c, rng) {
  const contract = c.caravan;
  if (!contract || !c.alive) return [];
  const dest = World.locById(c, contract.toId);
  const route = dest && World.path(c, c.location, dest.id, { roadsOnly: true });
  if (!route) return [];
  const remaining = route.length - 1;
  if (remaining === contract.hopsLeft && remaining > 0) return [];
  const prevHops = contract.hopsLeft;
  contract.hopsLeft = remaining;
  const lines = [];
  const loc = World.currentLoc(c);
  // Teleportation Array jumps skip overland ridge ambushes; overland roads roll ambush risk.
  const viaPortal = remaining === 0 && prevHops > 1 && World.hasTeleportArray(loc) && World.hasTeleportArray(World.locById(c, contract.fromId));
  if (!viaPortal && !contract.ambushed && rng.random() < 0.08 + (loc.unrest || 0) / 250) {
    contract.ambushed = true;
    c.hp = Math.max(1, c.hp - Math.round(c.maxHp * 0.15));
    lines.push("Rogue cultivators descend from the ridge! You scatter the ambushers, taking minor wounds to keep the cargo intact.");
  }
  if (remaining > 0) return lines;
  const payout = Math.round(contract.reward * (1 + (birthModifiers(c).lootBonus || 0)));
  c.spiritStones += payout;
  c.caravansCompleted = (c.caravansCompleted || 0) + 1;
  const favor = c.merchantFavor ||= {};
  for (const id of [contract.fromId, contract.toId]) {
    const node = World.locById(c, id);
    World.shiftProsperity(node, 5);
    World.shiftUnrest(node, -4);
    favor[id] = Math.min(10, Math.max(favor[id] || 0, (favor[id] || 0) + 1));
  }
  c.caravan = null;
  World.syncLocation(c);
  if (c.caravansCompleted >= 3) Meta.unlock("caravan_lord");
  lines.push(`✦ Your caravan rolls safely into ${dest.name}! The guild pays ${payout} spirit stones and grants lasting Merchant Favor.`);
  return lines;
}

/* ------------------------ spirit brews and banquets --------------------- */
export function activeBrewEffects(c) {
  const active = c.activeBrew;
  return active && c.age < active.untilAge && Object.hasOwn(D.BREW_BY_KEY, active.key) ? D.BREW_BY_KEY[active.key] : {};
}

export function brewSpiritDrink(c, key) {
  const brew = Object.hasOwn(D.BREW_BY_KEY, key) && D.BREW_BY_KEY[key];
  if (!brew) return ["Unknown spirit brew."];
  if (c.herbs < brew.herbs || c.spiritStones < brew.stones)
    return [`Brewing ${brew.name} requires ${brew.herbs} herbs and ${brew.stones} spirit stones.`];
  c.herbs -= brew.herbs;
  c.spiritStones -= brew.stones;
  addPillToxicity(c, -brew.toxPurge);
  c.activeBrew = { key, untilAge: c.age + brew.duration };
  return [`You steep and savor ${brew.name} (灵酒) — warm spirit aroma lingers in your meridians for ${brew.duration} years.`];
}

export function hostAbodeBanquet(c, rng) {
  if (!c.abode || c.location !== c.abodeLocation) return ["Return to your Cave Abode to host a Dao Banquet."];
  if (c.lastBanquetAge === c.age) return ["You have already hosted a banquet this year."];
  const guests = (c.relationships || []).filter(n => n.alive &&
    (n.resides || n.home === c.location || (n.home == null && ["companion", "disciple"].includes(n.role))));
  if (!guests.length) return ["None of your companions, kin, or disciples are nearby to attend."];
  const cost = 35 + guests.length * 5;
  if (c.spiritStones < cost) return [`Preparing a spirit feast for ${guests.length} guest(s) requires ${cost} spirit stones.`];
  c.spiritStones -= cost;
  c.lastBanquetAge = c.age;
  const social = activeBrewEffects(c).socialBonus || 0;
  for (const guest of guests) {
    guest.affinity = clamp((guest.affinity || 0) + rng.randint(4, 8) + social, -100, 100);
    grantFavor(c, guest, 2 + Math.floor(social / 4));
  }
  return [`✦ Lanterns glow over your Cave Abode as you host a Dao Banquet (洞府雅集) for ${guests.map(guest => guest.name).join(", ")}. Warmth deepens every bond.`];
}

/* ------------------------ heavenly tribulation stances ------------------ */
function anchorArray(c) {
  return Object.keys(c.battleArrays || {}).find(key => c.battleArrays[key] > 0);
}

function stanceRequirement(c, stance) {
  if (stance.needsArray && !anchorArray(c) && !c.abodeWard) return "Grounding the storm requires a Battle Array in stock or an installed Abode Ward.";
  if (stance.needsNatal && !c.natalTreasure) return "Bind a Natal Treasure first before attempting a Thunder Quench.";
  return null;
}

export function setTribulationStance(c, key) {
  if (!Object.hasOwn(D.TRIBULATION_STANCE_BY_KEY, key)) return ["Unknown tribulation stance."];
  const stance = D.TRIBULATION_STANCE_BY_KEY[key];
  const requirement = stanceRequirement(c, stance);
  if (requirement) return [requirement];
  c.tribulationStance = key;
  return [`You steady your breath and adopt the 「${stance.name}」 tribulation stance.`];
}

export function tribulationStanceEffect(c) {
  const stances = D.TRIBULATION_STANCE_BY_KEY;
  const stance = Object.hasOwn(stances, c.tribulationStance) ? stances[c.tribulationStance] : stances.standard;
  return stanceRequirement(c, stance) ? stances.standard : stance;
}

export function reserveTribulationStance(c) {
  const stance = tribulationStanceEffect(c);
  let anchorExpended = false;
  if (stance.needsArray) {
    const key = anchorArray(c);
    if (key) { c.battleArrays[key]--; anchorExpended = true; }
    else if (c.abodeWard) { c.abodeWard = null; anchorExpended = true; }
  }
  c._tribStanceReserved = { key: stance.key, anchorExpended };
  return stance;
}

export function consumeTribulationStance(c, won, rng, recordedKey = null) {
  const reserved = c._tribStanceReserved || null;
  const key = recordedKey || reserved?.key || tribulationStanceEffect(c).key;
  const stance = D.TRIBULATION_STANCE_BY_KEY[key] || D.TRIBULATION_STANCE_BY_KEY.standard;
  c._tribStanceReserved = null;
  c.tribulationStance = "standard";
  if (stance.needsArray) {
    if (!reserved?.anchorExpended) {
      const ak = anchorArray(c);
      if (ak) c.battleArrays[ak]--;
      else if (c.abodeWard) c.abodeWard = null;
    }
    return ["Your anchoring formation shatters in white light as it channels the Heavenly Tribulation into the earth."];
  }
  if (!won) return [];
  if (stance.bodyGain) return [
    `✦ Skyfire scours your bones and rebirths your flesh! (+${stance.bodyGain} Body Tempering)`,
    ...advanceBodyTempering(c, stance.bodyGain),
  ];
  if (stance.refineSpirit && c.natalTreasure) {
    const out = [];
    const gained = bumpRefinement(c, c.natalTreasure, 1);
    if (gained > 0) out.push(`✦ Heavenly thunder quenches your Natal Treasure to +${refineLevel(c, c.natalTreasure)}!`);
    else { c.daoInsight += 15; out.push("✦ Your Natal Treasure already stands at peak +6 refinement — excess thunder crystallizes into +15 Dao Insight!"); }
    if (c.weaponSpirit) {
      if ((c.weaponSpirit.level || 0) < 10) {
        c.weaponSpirit.level = Math.min(10, (c.weaponSpirit.level || 0) + 1);
        out.push(`Its awakened Weapon Spirit drinks the lightning and rises to Level ${c.weaponSpirit.level}.`);
      } else {
        c.daoInsight += 10;
        out.push("Its Level-10 Weapon Spirit resonates at the zenith, sharing +10 Dao Insight.");
      }
    }
    return out;
  }
  return [];
}

/* ------------------------ sect treaties and soul lanterns --------------- */
function treatyAid(c) {
  return Math.min(0.20, Object.values(c.sectTreaties || {}).filter(kind => kind === "ally").length * 0.04);
}

export function grantSectTreaty(c, sectKey, kind = "truce") {
  if (!sectActive(c, sectKey) || sectKey === c.sectKey || !["ally", "truce"].includes(kind)) return false;
  const standing = sectStanding(c, sectKey);
  if (standing.broken) return false;
  (c.sectTreaties ||= {})[sectKey] = kind;
  if (c.ownSect?.threat?.key === sectKey) c.ownSect.threat = null;
  return true;
}

export function proposeSectTreaty(c, sectKey, kind, rng) {
  if (!sectActive(c, sectKey) || sectKey === c.sectKey || !["ally", "truce"].includes(kind))
    return ["Choose an outside sect and propose either a sworn alliance or a truce."];
  if (!c.sectKey && !c.ownSect) return ["Only a sect's envoy or founder may negotiate formal treaties."];
  const treaties = c.sectTreaties ||= {};
  if (treaties[sectKey] === kind) return ["That pact is already sealed in jade."];
  const standing = sectStanding(c, sectKey);
  if (standing.broken) return ["That sect lies shattered in ruin and cannot receive envoys."];
  const favor = (c.world?.npcs || []).reduce((best, n) =>
    n.alive && n.sectKey === sectKey ? Math.max(best, n.favor || 0) : best, 0);
  const chance = clamp((kind === "ally" ? 0.25 : 0.45) + (c.charm || 0) / 300 + favor / 200 +
    (c.intel?.exposedSect === sectKey ? 0.20 : 0), 0.08, 0.95);
  const name = D.SECT_BY_KEY[sectKey][1];
  if (rng.random() >= chance) return [`The elders of ${name} turn away your jade missive.`];
  grantSectTreaty(c, sectKey, kind);
  return [`✦ Seals are pressed in crimson wax — ${name} enters ${kind === "ally" ? "a sworn Alliance (盟约)" : "a Truce (停战)"} with your banner!`];
}

export function enshrineSoulLantern(c, npc) {
  if (!npc?.alive || !c.world || (!(c.relationships || []).includes(npc) && !c.world.npcs?.includes(npc)))
    return ["Select a living soul to bind to a Life-Soul Lantern."];
  linkWorldNpc(c, npc);
  const lanterns = c.soulLanterns ||= [];
  if (lanterns.some(lantern => lantern.nid === npc.nid)) return [`${npc.name}'s Life-Soul Lantern already burns on your shrine.`];
  lanterns.push({ nid: npc.nid, name: npc.name, role: npc.role, litAge: c.age });
  return [`You kindle a Life-Soul Lantern (命魂灯) in your abode, linking its pale flame to ${npc.name}.`];
}

export function checkSoulLanterns(c) {
  if (!c.soulLanterns?.length) return [];
  const living = new Set([...(c.relationships || []), ...(c.world?.npcs || [])]
    .filter(npc => npc.alive).map(npc => npc.nid));
  const extinguished = c.soulLanterns.filter(lantern => !living.has(lantern.nid));
  if (!extinguished.length) return [];
  c.soulLanterns = c.soulLanterns.filter(lantern => living.has(lantern.nid));
  c.daoInsight += extinguished.length * 12;
  return extinguished.map(lantern => c.relationships?.some(n => n.nid === lantern.nid && n.ascended)
    ? `🕯 The Life-Soul Lantern of ${lantern.name} rises in a column of light as they ascend (+12 Dao Insight).`
    : `🕯 The Life-Soul Lantern of ${lantern.name} shivers and goes dark. In silent grief over life's impermanence, you gain +12 Dao Insight.`);
}

/* ------------------------ scripture fusion ------------------------------ */
export function fuseTechniques(c, rng, techA, techB, customName) {
  if (c.realm < 4) return ["Reach Golden Core before attempting Scripture Fusion (功法融合)."];
  if (techA === techB) return ["Choose two distinct scriptures to weave together."];
  const customs = c.customTechs ||= [];
  const learned = key => customs.find(tech => tech.key === key) ||
    (c.techniques?.includes(key) && Object.hasOwn(D.TECHNIQUES, key) ? {
      name: D.TECHNIQUES[key][0], tier: D.TECHNIQUES[key][1], qiBonus: D.TECHNIQUES[key][2],
      atkPct: D.TECHNIQUES[key][3], skill: SKILLS[key],
    } : null);
  const a = learned(techA), b = learned(techB);
  if (!a || !b) return ["You may only fuse scriptures you have already mastered."];
  if (customs.length >= forgeTechCap(c)) return ["Your Sea of Consciousness cannot hold another self-created art yet."];
  const elements = [...new Set([a, b].flatMap(tech =>
    tech.skill?.elements || [tech.skill?.element || tech.element]).filter(Boolean))];
  const damage = tech => (tech.skill?.dmg || 0) * (tech.skill?.hits || 1);
  const suffix = rng.randint(0, 0xffffffff);
  let index = customs.length;
  let key = `custom_fusion_${suffix}_${index}`;
  while (customs.some(tech => tech.key === key)) key = `custom_fusion_${suffix}_${++index}`;
  const name = customName?.trim() || `${a.name} · ${b.name}`;
  const desc = `A composite Dao art forged by fusing ${a.name} with ${b.name}.`;
  const element = elements[0] || null;
  const skill = forgedSkill({ id: key, tech: key, name, desc, element, elements,
    qi: Math.max(a.skill?.qi || 14, b.skill?.qi || 14) + 4,
    dmg: round2(Math.max(0.4, damage(a), damage(b)) * 1.18) });
  customs.push({ key, name, tier: Math.min(3, Math.max(a.tier, b.tier) + 1), element, elements,
    qiBonus: round2(Math.max(a.qiBonus || 0, b.qiBonus || 0) * 1.1),
    atkPct: Math.max(a.atkPct || 0, b.atkPct || 0) + 2, blurb: desc, skill });
  return [`✦ Yin and Yang converge in your mind — you fuse two scriptures into 「${name}」!`];
}

/* ------------------------ realm atlas and ancient steles ---------------- */
export function recordRealmClear(c, themeKey, rng = null, methodChance = 0.4) {
  if (!Object.hasOwn(D.SECRET_REALM_BY_KEY, themeKey)) return [];
  const atlas = c.realmAtlas ||= {};
  atlas[themeKey] = (atlas[themeKey] || 0) + 1;
  const theme = D.SECRET_REALM_BY_KEY[themeKey];
  const stele = theme.element === "Fire" ? "stele_flame" : theme.element === "Metal" ? "stele_sword" : "stele_puppet";
  const out = [`You ink the ley-lines of ${theme.name} into your Ruin Atlas (秘境堪舆).`, ...grantSteleFragment(c, stele, 1)];
  // A realm's heart sometimes guards a lost breathing scripture (Tier 2-5).
  if (rng && rng.random() < methodChance) {
    const key = rollMethodDrop(c, rng, 2, 5, theme.element || null);
    if (key) out.push(`At the realm's heart, a scripture-stele glows with circulating runes.`, ...learnCultivationMethod(c, key, `secret realm: ${theme.name}`));
  }
  return out;
}

export function grantSteleFragment(c, steleKey, n = 1) {
  if (!Object.hasOwn(D.STELE_BY_KEY, steleKey) || !Number.isSafeInteger(n) || n <= 0) return [];
  const fragments = c.steleFragments ||= {};
  fragments[steleKey] = (fragments[steleKey] || 0) + n;
  return [`You recover ${n} weathered rubbing${n > 1 ? "s" : ""} of the ${D.STELE_BY_KEY[steleKey].name}.`];
}

export function decipherStele(c, steleKey) {
  if (!Object.hasOwn(D.STELE_BY_KEY, steleKey)) return ["No such ancient stele is recorded."];
  const stele = D.STELE_BY_KEY[steleKey];
  const deciphered = c.decipheredSteles ||= [];
  if (deciphered.includes(steleKey)) return ["You have already unraveled the secrets of this stele."];
  if ((c.steleFragments?.[steleKey] || 0) < stele.fragmentsNeeded)
    return [`Deciphering the ${stele.name} requires ${stele.fragmentsNeeded} stele rubbings.`];
  c.steleFragments[steleKey] -= stele.fragmentsNeeded;
  deciphered.push(steleKey);
  const lines = [`✦ Ancient script aligns in golden light — you decipher the ${stele.name} (古碑)!`];
  if (stele.rewardKind === "flame_clue") lines.push(...discoverFlame(c, stele.rewardKey));
  else if (stele.rewardKind === "array_boost") {
    c.arraySkill = Math.min(100, (c.arraySkill || 0) + stele.rewardVal);
    grantSpecialty(c, "beast_core", 3);
    lines.push(`Forgotten mechanism diagrams flood your mind (+${stele.rewardVal} Array Mastery, +3 Beast Cores).`);
  } else if (stele.rewardKind === "dao_insight") {
    c.daoInsight += stele.rewardVal;
    lines.push(`Sword-intent echoes across millennia (+${stele.rewardVal} Dao Insight).`);
  }
  return lines;
}

/* ------------------------ merit and active epithet boons ----------------- */
export function meritTier(c) {
  const karma = c.karma || 0;
  if (karma >= 90) {
    Meta.unlock("merit_halo");
    return "halo";
  }
  if (karma >= 30) return "righteous";
  if (karma <= -70) return "karma_fire";
  if (karma <= -30) return "sinful";
  return "balanced";
}

export function setActiveEpithet(c, id) {
  const epithet = c.epithets?.find(e => e.id === id);
  if (id != null && !epithet) return ["You have not yet earned that epithet."];
  c.activeEpithetId = epithet?.id ?? null;
  return [epithet ? `✦ You bear the title 「${epithet.text}」 across the Nine Heavens — its renown empowers your path.` : "Your highest-tier epithet now leads your name."];
}

export function activeEpithetBoon(c) {
  const epithet = activeEpithet(c);
  return epithet ? D.epithetBoonOf(epithet.id) : {};
}

/* -------------------------- Living world -------------------------------- */

export function recordRumor(c, text, kind = "world", locId = c.location) {
  if (!c.world || typeof text !== "string" || !text.trim()) return null;
  const rumor = { y: c.age, text, kind, locId };
  const rumors = c.world.rumors ??= [];
  rumors.unshift(rumor);
  if (rumors.length > 40) rumors.length = 40;
  return rumor;
}

function recordEraDeed(c, text, kind, locId = c.location) {
  const history = c.world.eraHistory ??= [];
  history.unshift({ y: c.age, era: c.era, text, kind, locId });
  if (history.length > 40) history.length = 40;
}

export function regionalSentiment(c, locId = c.location) {
  const score = World.locById(c, locId)?.sentiment ?? 0;
  const [, label, cn, tier] = D.sentimentTierOf(score);
  return { score, label, cn, tier };
}

function recordSiteLegacy(c, loc, kind, details, summary) {
  Meta.recordWorldLegacy({
    kind, biome: loc.biome, locName: loc.name, builderName: c.name, summary, ...details,
  });
}

export function nourishSpiritVein(c, locId, rng = new RNG()) {
  const loc = World.locById(c, locId);
  if (!c.alive || !loc || !(c.arraySkill >= 20)) return ["Nourishing a Spirit Vein demands a valid site and at least 20 Array Mastery."];
  const grade = World.veinGradeOf(loc);
  if (grade >= 5) return ["This Spirit Vein already gleams as a Grade-5 Immortal Vein."];
  const specialty = D.specialtiesForBiome(loc.biome).find(spec => spec.key !== "beast_core");
  const cost = 60 * grade;
  if (!specialty || !(c.spiritStones >= cost) || !(c.specialties?.[specialty.key] >= 1))
    return [`Channeling the ley-lines requires ${cost} spirit stones and 1 ${specialty ? specialty.name : "regional specialty"}.`];
  c.spiritStones -= cost;
  c.specialties[specialty.key]--;
  World.shiftVein(loc, 1);
  World.shiftProsperity(loc, rng.randint(5, 8));
  World.shiftSentiment(loc, 10);
  World.syncLocation(c);
  const text = `✦ Jade light surges beneath ${loc.name} — you nourish its Spirit Vein (灵脉) to Grade ${loc.vein}!`;
  Meta.unlock("vein_shaper");
  recordSiteLegacy(c, loc, "vein", { veinGrade: loc.vein }, text);
  return [text];
}

export function drainSpiritVein(c, locId) {
  const loc = World.locById(c, locId);
  const grade = World.veinGradeOf(loc);
  if (!c.alive || !loc || grade <= 1) return ["No surplus dragon-vein qi remains to siphon from this earth."];
  World.shiftVein(loc, -1);
  const veinQiOk = canCultivateQi(c).ok;
  if (veinQiOk) c.qi += qiToNext(c) * (0.25 + grade * 0.1);
  c.spiritStones += 35 * grade + (veinQiOk ? 0 : 15 * grade);   // sealed: the qi crystallises into stones instead
  c.karma -= 18;
  World.shiftUnrest(loc, 12);
  World.shiftProsperity(loc, -8);
  World.shiftSentiment(loc, -20);
  World.syncLocation(c);
  const text = `☠ You tear open the earth at ${loc.name} and siphon its Spirit Vein — surging with raw qi and ${35 * grade} spirit stones as the hills turn barren.`;
  recordRumor(c, `${c.name} ruthlessly drained the Spirit Vein at ${loc.name}.`, "vein", locId);
  return [text, ...checkVowIntegrity(c, "drainSpiritVein")];
}

export function relocateSpiritVein(c, fromLocId) {
  const from = World.locById(c, fromLocId);
  const to = World.locById(c, c.abodeLocation);
  if (!c.alive || !(c.realm >= 6) || !from || !to || from === to)
    return ["Relocating a Spirit Vein demands Spirit Severing (Realm 6+), a Cave Abode, and a distinct source site."];
  if (World.veinGradeOf(from) <= 1 || World.veinGradeOf(to) >= 5)
    return ["The source must hold Grade 2+ spirit veins and your Cave Abode must be below Grade 5."];
  World.shiftVein(from, -1);
  World.shiftVein(to, 1);
  const text = `✦ Dragon-lines roar across the clouds as you draw a vein grade from ${from.name} to anchor beneath ${to.name} (移脉定鼎)!`;
  recordSiteLegacy(c, to, "vein", { veinGrade: to.vein }, text);
  return [text];
}

const STATIONED_ROLES = new Set(["sectmaster", "elder", "master"]);
function wanderingNpcs(c) {
  return (c.world?.npcs || []).filter(n => n?.alive && !n.resides && !n.gatheringVisit && !isMortalNpc(n)
    && !n.courtOffice && !STATIONED_ROLES.has(n.role) && !/Sect Master|Grand Elder/i.test(n.title || ""));
}

export function tickRoamingNpcs(c, rng = new RNG()) {
  const world = c.world;
  if (!world || world.lastRoamingAge === c.age) return 0;
  world.lastRoamingAge = c.age;
  const gatherings = new Set(activeGatherings(c).map(g => g.locId));
  const afflicted = new Set(activeCalamities(c).flatMap(calamity => calamity.locations));
  const appeal = new Map(world.locations.map(loc => [loc.id, (loc.prosperity ?? 50) - (loc.unrest ?? 0)
    + (gatherings.has(loc.id) ? 35 : 0)
    + (loc.type === "academy" || loc.landmark?.key === "dao_academy" ? 22 : 0)
    - (afflicted.has(loc.id) ? 100 : 0)]));
  const moves = [];
  for (const npc of wanderingNpcs(c)) {
    const from = World.locById(c, npc.home);
    if (!from) continue;
    const destinations = [];
    let best = appeal.get(from.id);
    for (const id of from.links || []) {
      const score = appeal.get(id);
      if (score > best) {
        best = score;
        destinations.length = 0;
      }
      if (score === best && score > appeal.get(from.id)) destinations.push(World.locById(c, id));
    }
    if (destinations.length) moves.push({ npc, from, destinations });
  }
  for (const { npc, from, destinations } of rng.sample(moves, Math.min(14, moves.length))) {
    moveWanderingNpc(npc, from, rng.choice(destinations));
  }
  return Math.min(14, moves.length);
}

function moveWanderingNpc(npc, from, to) {
  npc.home = to.id;
  if (npc.demonic) {
    liftDemonUnrest(from);
    World.shiftUnrest(to, 2);
  }
}

export function sponsorSettlement(c, locId) {
  const loc = World.locById(c, locId);
  if (!c.alive || !loc || !World.typeOf(loc).settle) return ["Choose a settlement to sponsor."];
  const cost = 100;
  if (!(c.spiritStones >= cost)) return [`Sponsoring ${loc.name} requires ${cost} stones.`];
  c.spiritStones -= cost;
  loc.invested = Math.min(100, (loc.invested || 0) + 20);
  World.shiftProsperity(loc, 10);
  World.shiftUnrest(loc, -6);
  World.shiftSentiment(loc, 10);
  const newcomers = wanderingNpcs(c).filter(n => n.home !== locId && World.locById(c, n.home))
    .sort((a, b) => Number(loc.links?.includes(b.home)) - Number(loc.links?.includes(a.home))).slice(0, 2);
  for (const npc of newcomers) moveWanderingNpc(npc, World.locById(c, npc.home), loc);
  World.syncLocation(c);
  return [`✦ You patronize ${loc.name} with ${cost} spirit stones — lanterns brighten the avenues and ${newcomers.length} wandering cultivator${newcomers.length === 1 ? "" : "s"} settle in.`];
}

export function ensureMarketDemand(c) {
  if (!c.world) return {};
  const demand = c.world.marketDemand ??= {};
  for (const spec of D.BIOME_SPECIALTIES) {
    demand[spec.key] = Number.isFinite(demand[spec.key]) ? clamp(demand[spec.key], 0.72, 1.38) : 1;
  }
  return demand;
}

export function marketDemandMult(c, specKey) {
  if (!Object.hasOwn(D.SPECIALTY_BY_KEY, specKey)) return 1;
  const demand = c.world?.marketDemand?.[specKey];
  return Number.isFinite(demand) ? clamp(demand, 0.72, 1.38) : 1;
}

export function shiftMarketDemand(c, specKey, delta) {
  if (!c.world || !Object.hasOwn(D.SPECIALTY_BY_KEY, specKey) || !Number.isFinite(delta))
    return marketDemandMult(c, specKey);
  const demand = ensureMarketDemand(c);
  return demand[specKey] = clamp(demand[specKey] + delta, 0.72, 1.38);
}

export function tickMarketDemand(c, rng = new RNG()) {
  const world = c.world;
  if (!world || world.lastMarketDemandAge === c.age) return;
  world.lastMarketDemandAge = c.age;
  const demand = ensureMarketDemand(c);
  for (const spec of D.BIOME_SPECIALTIES) {
    const disruption = world.locations.some(l => l.biome === spec.biome && calamityAtLoc(c, l.id));
    demand[spec.key] = clamp(1 + (demand[spec.key] - 1) * 0.8
      + rng.uniform(-0.08, 0.08) + (disruption ? 0.08 : 0), 0.72, 1.38);
  }
}

export function openTradeRoute(c, fromId, toId) {
  const from = World.locById(c, fromId), to = World.locById(c, toId);
  if (!c.alive || !from || !to || from === to || from.links?.includes(toId) || to.links?.includes(fromId))
    return ["Choose two locations without a direct road."];
  const road = World.path(c, fromId, toId, { roadsOnly: true });
  if (!road || road.length < 3 || road.length > 4) return ["The sites must be two or three road hops apart."];
  const cost = 70 * (road.length - 1);
  if (!(c.spiritStones >= cost)) return [`Opening this road requires ${cost} stones.`];
  c.spiritStones -= cost;
  (from.links ??= []).push(toId);
  (to.links ??= []).push(fromId);
  World.shiftProsperity(from, 6);
  World.shiftProsperity(to, 6);
  World.syncLocation(c);
  return [`✦ Guild banners raise along newly cleared mountain passes — a direct trade road (商道通衢) now links ${from.name} and ${to.name}!`];
}

export function activeCalamities(c) {
  return (c.world?.calamities || []).filter(calamity => c.age < calamity.endAge);
}

export function calamityAtLoc(c, locId = c.location) {
  return activeCalamities(c).find(calamity => calamity.locations.includes(locId)) || null;
}

export function tickCalamities(c, rng = new RNG()) {
  const world = c.world;
  if (!world || world.lastCalamityAge === c.age) return [];
  world.lastCalamityAge = c.age;
  const active = world.calamities = activeCalamities(c);
  const lines = [];
  const affected = new Set(active.flatMap(calamity => calamity.locations));
  const sheltered = new Set(world.locations.filter(l => World.isProtectedByPagoda(c, l.id)).map(l => l.id));

  for (const calamity of active) {
    const spec = D.CALAMITY_BY_KEY[calamity.key];
    if (!spec) continue;
    const spread = new Set();
    for (const locId of calamity.locations) {
      const loc = World.locById(c, locId);
      if (!loc || sheltered.has(locId)) continue;
      World.shiftUnrest(loc, spec.unrestDelta);
      World.shiftProsperity(loc, spec.prospDelta);
      if (rng.random() < spec.veinRisk) World.shiftVein(loc, -1);
      for (const neighbor of loc.links || []) {
        if (!World.locById(c, neighbor) || affected.has(neighbor) || sheltered.has(neighbor) || spread.size >= spec.severity) continue;
        if (rng.random() < spec.spreadChance) {
          spread.add(neighbor);
          affected.add(neighbor);
        }
      }
    }
    calamity.locations.push(...spread);
  }
  if (active.length < 2 && rng.random() < 0.18) {
    const site = rng.choice(world.locations.filter(l => !affected.has(l.id) && !sheltered.has(l.id)));
    if (site) {
      const spec = rng.choice(D.WORLD_CALAMITIES);
      active.push({ key: spec.key, locId: site.id, locations: [site.id], startAge: c.age, endAge: c.age + spec.severity + 2 });
      const line = `☄ A World Calamity — ${spec.name} (${spec.cn}) — has erupted at ${site.name}!`;
      recordRumor(c, line, "calamity", site.id);
      lines.push(line);
    }
  }
  World.syncLocation(c);
  return lines;
}

export function spawnCalamity(c, key, locId = c.location) {
  const spec = Object.hasOwn(D.CALAMITY_BY_KEY, key) && D.CALAMITY_BY_KEY[key];
  const loc = World.locById(c, locId);
  if (!c.world || !spec || !loc) return null;
  const list = c.world.calamities = activeCalamities(c);
  const existing = list.find(cal => cal.locations.includes(loc.id));
  if (existing) return existing;
  const entry = {
    id: `cal_${spec.key}_${loc.id}_${c.age}`,
    key: spec.key,
    locId: loc.id,
    locations: [loc.id],
    startAge: c.age,
    endAge: c.age + spec.severity + 2,
  };
  list.push(entry);
  if (!World.isProtectedByPagoda(c, loc.id)) {
    World.shiftUnrest(loc, Math.round(spec.unrestDelta * 0.6));
  }
  recordRumor(c, `☄ A World Calamity — ${spec.name} (${spec.cn}) — has erupted at ${loc.name}!`, "calamity", loc.id);
  World.syncLocation(c);
  return entry;
}

export function quellCalamity(c, locId, rng = new RNG(), opts = {}) {
  const loc = World.locById(c, locId);
  const calamity = calamityAtLoc(c, locId);
  const spec = D.CALAMITY_BY_KEY[calamity?.key];
  if (!c.alive || !loc || !spec) return ["There is no active calamity to quell there."];
  const free = !!opts.free;
  const herbs = free ? 0 : (spec.quellHerbs || 0);
  const cost = free ? 0 : (spec.quellCost || 0);
  if (!free) {
    if (!(c.realm >= spec.minRealm) || !(c.spiritStones >= cost)
      || (herbs > 0 && !(c.herbs >= herbs))
      || (spec.quellKind === "array" && !(c.arraySkill >= spec.quellArray)))
      return [`Quelling ${spec.name} requires Realm ${spec.minRealm}, ${cost} stones, ${herbs} herbs${spec.quellArray ? `, and ${spec.quellArray} Array Mastery` : ""}.`];
    if (spec.quellKind === "combat" && c.realm === spec.minRealm && rng.random() < 0.25) {
      c.hp = Math.max(1, c.hp - Math.ceil(c.maxHp * 0.15));
      return [`You are wounded while trying to defeat ${spec.name}.`];
    }
    c.spiritStones -= cost;
    if (herbs) c.herbs -= herbs;
  }
  c.world.calamities = c.world.calamities.filter(event => event !== calamity);
  if (!opts.skipRewards) {
    c.karma += spec.karmaGain;
    c.reputation += Math.max(0, Math.round(spec.repGain * (1 + (birthModifiers(c).fameBonus || 0))));
  }
  for (const id of calamity.locations) {
    const site = World.locById(c, id);
    if (!site) continue;
    if (!World.isProtectedByPagoda(c, id)) {
      World.shiftUnrest(site, -spec.unrestDelta);
      World.shiftProsperity(site, -spec.prospDelta);
      World.shiftSentiment(site, 12);
    } else {
      // Pagoda-shielded sites suffered no calamity erosion; grant gratitude only.
      World.shiftSentiment(site, 6);
    }
  }
  if (!World.isProtectedByPagoda(c, locId)) World.shiftVein(loc, 1);
  World.syncLocation(c);
  const text = `✦ You quell the ${spec.name} (${spec.cn}) at ${loc.name} — skies clear across the border and grateful crowds hail your name!`;
  recordRumor(c, text, "calamity", locId);
  recordEraDeed(c, text, "calamity", locId);
  Meta.unlock("calamity_breaker");
  return [text];
}

export function exploitCalamity(c, locId, rng = new RNG()) {
  const loc = World.locById(c, locId);
  const calamity = calamityAtLoc(c, locId);
  const spec = D.CALAMITY_BY_KEY[calamity?.key];
  if (!c.alive || !loc || !spec || !(c.realm >= spec.minRealm))
    return ["You need an active calamity and sufficient cultivation to harvest its chaotic essence."];
  if (calamity.lastHarvestAge === c.age) return ["You have already plundered this calamity's chaos this year."];
  calamity.lastHarvestAge = c.age;
  c.spiritStones += spec.exploitGain;
  grantSpecialty(c, "beast_core", rng.randint(1, spec.severity));
  if (canCultivateQi(c).ok) c.qi += qiToNext(c) * 0.5;
  else c.spiritStones += Math.round(spec.exploitGain / 2);   // no breathing method: the chaos is sold, not breathed
  c.karma += spec.exploitKarma;
  World.shiftSentiment(loc, -18);
  World.shiftUnrest(loc, 5);
  World.syncLocation(c);
  const text = `☠ Amid smoke and wailing at ${loc.name}, you siphon the ${spec.name}'s chaos for ${spec.exploitGain} spirit stones, beast cores, and surging qi.`;
  recordRumor(c, `${c.name} plundered the ${spec.name} at ${loc.name} while mortals suffered.`, "calamity", locId);
  return [text, ...checkVowIntegrity(c, "exploitCalamity")];
}

function teachWorldNpc(npc, teacherRealm, rng) {
  if (npc.realm == null) return;
  if (npc.realm < teacherRealm && npcMethodSpeedMult(npc)) {
    npc.cultProgress = Math.max(npc.cultProgress || 0, 1);
    advanceNpc(npc, rng);
  }
  npc.power = Math.max(npc.power || 0, npcPower(npc)) + rng.randint(2, 5);
}

export function recordDaoLecture(c, rng = new RNG()) {
  const loc = World.currentLoc(c);
  if (!c.alive || !loc) return [];
  c.lastDaoLectureAge = c.age;
  syncUnifiedNpcs(c);
  const locals = new Set([...(c.world?.npcs || []), ...(c.relationships || [])]);
  for (const npc of locals) {
    if (!npc?.alive || (npc.home !== loc.id && !(npc.resides && c.abodeLocation === loc.id))) continue;
    teachWorldNpc(npc, c.realm, rng);
    npc.affinity = clamp((npc.affinity || 0) + 6, -100, 100);
    grantFavor(c, npc, 2);
  }
  World.shiftUnrest(loc, -12);
  World.shiftProsperity(loc, 8);
  World.shiftSentiment(loc, 15);
  World.syncLocation(c);
  Meta.unlock("dao_preacher");
  recordRumor(c, `${c.name} held a Public Dao Lecture at ${loc.name}.`, "lecture", loc.id);
  return [`✦ Golden lotus-light lingers as you hold a Public Dao Lecture (开坛讲道) in ${loc.name} — listeners bow in enlightenment and peace settles over the streets.`];
}

export function holdDaoLecture(c, rng = new RNG()) {
  const loc = World.currentLoc(c);
  if (!c.alive || !(c.realm >= 4) || !loc || !World.typeOf(loc).settle)
    return ["A Dao lecture requires Realm 4 and a settlement."];
  if (c.lastDaoLectureAge === c.age) return ["You have already delivered a Dao lecture this year."];
  if (!c.daos?.length && !c.techniques?.some(key => techTier(c, key) >= 2)
    && !c.customTechs?.some(tech => tech.tier >= 2)) return ["You must know a Dao or a Tier 2 technique to teach."];
  const bm = birthModifiers(c);
  c.reputation += Math.max(0, Math.round(10 * (1 + (bm.fameBonus || 0))));
  c.karma += 12;
  c.daoInsight += Math.max(1, Math.round(rng.randint(8, 12) * (1 + (bm.daoInsightBonus || 0))));
  return recordDaoLecture(c, rng);
}

export function mediateSectWar(c, sectA, sectB, rng = new RNG()) {
  if (!c.alive || sectA === sectB || !SECT_KEYS.includes(sectA) || !SECT_KEYS.includes(sectB)
    || !mediateSectTruce(c, sectA, sectB)) return ["Choose two sects currently at war to broker peace."];
  const locations = c.world?.locations || [];
  for (const loc of locations) {
    const opponent = loc.controlSect === sectA ? sectB : loc.controlSect === sectB ? sectA : null;
    if (opponent && loc.links?.some(id => World.locById(c, id)?.controlSect === opponent)) World.shiftUnrest(loc, -10);
  }
  for (const key of [sectA, sectB]) {
    const members = (c.world?.npcs || []).filter(n => n?.alive && n.sectKey === key);
    if (members.length) grantFavor(c, rng.choice(members), 4);
  }
  c.karma += 20;
  c.reputation += 15;
  World.syncLocation(c);
  return [`✦ Under your mediation (调停宗战), the ${sectShort(sectA)} and ${sectShort(sectB)} sheathe their swords and seal a border truce!`];
}

export function inciteSectWar(c, sectA, sectB, rng = new RNG()) {
  if (!c.alive || sectA === sectB || !sectActive(c, sectA) || !sectActive(c, sectB))
    return ["Choose two distinct sects."];
  const w = ensureSectWorld(c);
  if (w[sectA].broken || w[sectB].broken || ["ally", "war"].includes(sectRelOf(c, sectA, sectB)))
    return ["Only standing sects that are neither allied nor already at war may be incited."];
  const cost = 160;
  if (!(c.spiritStones >= cost) || ![sectA, sectB].includes(c.intel?.exposedSect))
    return [`Stoking a proxy war requires ${cost} spirit stones and Pavilion intelligence on one of the two sects.`];
  c.spiritStones -= cost;
  c.intel.exposedSect = null;
  w[sectA].rel[sectB] = w[sectB].rel[sectA] = "war";
  w[sectA].warYears[sectB] = w[sectB].warYears[sectA] = 0;
  c.karma -= rng.randint(16, 22);
  const text = `⚔ Whispered schemes bear bitter fruit — war erupts between ${sectShort(sectA)} and ${sectShort(sectB)}!`;
  recordRumor(c, text, "sectwar", World.sectSeat(c, sectA)?.id ?? c.location);
  return [text];
}

export function restoreFallenSect(c, sectKey) {
  if (!c.alive || !sectActive(c, sectKey) || sectKey === c.sectKey)
    return ["Choose an outside fallen sect to rebuild."];
  const sect = ensureSectWorld(c)[sectKey], seat = World.sectSeat(c, sectKey);
  const cost = 420, prestige = 60;
  if (!sect.broken || !seat) return ["Only a shattered sect with a known mountain seat may be restored."];
  if (!(c.spiritStones >= cost) || !(c.ownSect?.prestige >= prestige))
    return [`Rebuilding ${sectShort(sectKey)} requires ${cost} spirit stones and ${prestige} prestige from your founded sect.`];
  c.spiritStones -= cost;
  c.ownSect.prestige -= prestige;
  sect.broken = 0;
  sect.strength = sectBaseMight(D.SECT_BY_KEY[sectKey]) * 0.7;
  grantSectTreaty(c, sectKey, "ally");
  World.setControlSect(seat, sectKey);
  World.shiftUnrest(seat, -20);
  World.shiftProsperity(seat, 15);
  World.shiftSentiment(seat, 12);
  World.syncLocation(c);
  return [`✦ New bells ring atop ${seat.name} — you rebuild the ${sectShort(sectKey)} (重立山门) and bind them in sworn alliance!`];
}

export function collectDreadTribute(c, locId) {
  const loc = World.locById(c, locId);
  if (!c.alive || !loc || !(c.realm >= 4) || regionalSentiment(c, locId).score > -45)
    return ["Exacting Dread Tribute demands Golden Core (Realm 4+) and regional dread (−45 sentiment or lower)."];
  if (c.lastDreadTributeAge === c.age) return ["You have already exacted Dread Tribute this year."];
  c.lastDreadTributeAge = c.age;
  const stones = 40 + Math.floor((loc.prosperity ?? 50) / 2);
  c.spiritStones += stones;
  c.herbs += 5;
  c.karma -= 18;
  World.shiftUnrest(loc, 10);
  World.shiftSentiment(loc, -8);
  World.syncLocation(c);
  const text = `☠ Trembling elders lay ${stones} spirit stones and 5 spirit herbs before your cloak at ${loc.name} (索取供奉).`;
  recordRumor(c, `${c.name} exacted fearful tribute from ${loc.name}.`, "tribute", locId);
  return [text, ...checkVowIntegrity(c, "collectDreadTribute")];
}

export function nudgeEraMomentum(c, targetEra, delta = 25, rng = new RNG()) {
  if (!c.world || !D.ERA_BY_KEY?.[targetEra] || !Number.isFinite(delta) || delta <= 0) return null;
  if (c.era === targetEra) return { shifted: false, era: targetEra, score: 0 };
  const previous = c.world.eraMomentum;
  const score = (previous?.era === targetEra ? previous.score : 0) + delta;
  if (score < 100) {
    c.world.eraMomentum = { era: targetEra, score };
    return { shifted: false, era: targetEra, score };
  }
  c.era = targetEra;
  c.eraYears = rng.randint(25, 54);
  c.world.eraMomentum = { era: null, score: 0 };
  const text = `✦ Heaven's tide turns — a new era dawns: ${D.eraAt(c.era)[1]}!`;
  recordEraDeed(c, text, "era");
  Meta.unlock("era_turner");
  return { shifted: true, era: targetEra, score: 100, text };
}

export function performEraRitual(c, ritualKey, rng = new RNG()) {
  const ritual = Object.hasOwn(D.ERA_RITUAL_BY_KEY, ritualKey) && D.ERA_RITUAL_BY_KEY[ritualKey];
  if (!c.alive || !c.world || !ritual) return ["Choose a known celestial ritual."];
  if (c.era === ritual.targetEra) return ["Heaven's tide already flows in the era this rite invokes."];
  if (!(c.realm >= ritual.minRealm) || !(c.arraySkill >= ritual.minArray)
    || !(c.spiritStones >= ritual.stones) || !(c.herbs >= ritual.herbs)
    || !(c.karma >= ritual.karmaReq) || (ritual.maxKarma != null && c.karma > ritual.maxKarma))
    return [`You do not yet meet the realm, formation, material, or karmic threshold for ${ritual.name}.`];
  c.spiritStones -= ritual.stones;
  c.herbs -= ritual.herbs;
  c.karma += ritual.karmaDelta;
  const res = nudgeEraMomentum(c, ritual.targetEra, ritual.momentum, rng);
  if (!res?.shifted) {
    return [`✦ Celestial banners stir above the clouds as you conduct ${ritual.name} (${ritual.cn}) — Era Momentum climbs to ${res?.score || 0}/100.`];
  }
  return [`✦ The firmament answers ${ritual.name} (${ritual.cn}) — a new era dawns: ${D.eraAt(c.era)[1]}!`];
}

export function grantLandmark(c, locId, key) {
  const loc = World.locById(c, locId);
  const spec = Object.hasOwn(D.LANDMARK_BY_KEY, key) && D.LANDMARK_BY_KEY[key];
  if (!loc || !spec) return { installed: false, existing: null, loc, spec };
  if (loc.landmark) return { installed: false, existing: loc.landmark, loc, spec };
  loc.landmark = { key, builderName: c.name, builtAge: c.age };
  World.shiftProsperity(loc, spec.prospBonus);
  World.shiftUnrest(loc, -spec.unrestReduce);
  World.shiftSentiment(loc, 10);
  World.syncLocation(c);
  const text = `✦ Carved jade and formation stone rise above ${loc.name} — you raise the ${spec.name} (${spec.cn}) for ages to come!`;
  recordEraDeed(c, text, "landmark", loc.id);
  recordSiteLegacy(c, loc, "landmark", { landmarkKey: key }, text);
  Meta.unlock("realm_architect");
  return { installed: true, existing: null, loc, spec, text };
}

export function buildLandmark(c, locId, key) {
  const loc = World.locById(c, locId);
  const spec = Object.hasOwn(D.LANDMARK_BY_KEY, key) && D.LANDMARK_BY_KEY[key];
  if (!c.alive || !loc || !spec) return ["Choose a valid location and landmark blueprint."];
  if (loc.landmark) return ["A great monument already crowns this location."];
  if (!(c.realm >= spec.minRealm) || !(c.arraySkill >= spec.minArray)
    || !(c.spiritStones >= spec.stones) || !(c.herbs >= spec.herbs) || !(c.specialties?.[spec.specialty] >= 1))
    return [`Constructing ${spec.name} requires ${D.REALMS[spec.minRealm][0]}, ${spec.minArray} Array Mastery, ${spec.stones} stones, ${spec.herbs} herbs, and 1 ${D.SPECIALTY_BY_KEY[spec.specialty].name}.`];
  c.spiritStones -= spec.stones;
  c.herbs -= spec.herbs;
  c.specialties[spec.specialty]--;
  const res = grantLandmark(c, locId, key);
  return [res.text || `You build the ${spec.name} at ${loc.name}.`];
}

export function tickLandmarks(c) {
  const world = c.world;
  if (!world || world.lastLandmarksAge === c.age) return [];
  world.lastLandmarksAge = c.age;
  let stones = 0, insight = 0;
  for (const loc of world.locations) {
    const landmark = loc.landmark;
    if (!landmark || !Object.hasOwn(D.LANDMARK_BY_KEY, landmark.key)) continue;
    const spec = D.LANDMARK_BY_KEY[landmark.key];
    World.shiftProsperity(loc, spec.prospBonus);
    World.shiftUnrest(loc, -spec.unrestReduce);
    if (spec.blocksCalamity) {
      for (const id of loc.links || []) World.shiftUnrest(World.locById(c, id), -Math.ceil(spec.unrestReduce / 2));
    }
    if (landmark.key === "dao_academy") {
      for (const npc of world.npcs || []) {
        if (npc?.alive && npc.home === loc.id && npcMethodSpeedMult(npc))
          npc.cultProgress = (npc.cultProgress || 0) + 0.2;
      }
    }
    stones += spec.yearlyStones;
    insight += spec.yearlyInsight;
  }
  World.syncLocation(c);
  c.spiritStones += stones;
  c.daoInsight += insight;
  return stones || insight ? [`The realm’s landmarks yield ${stones} stones and ${insight} Dao Insight.`] : [];
}

/* -------------------- Celestial destiny and lineages --------------------- */

function celestialDefaults() {
  return {
    starCores: 0, omenSeal: null, lastDivinationAge: -99, bloodline: null,
    vows: [], brokenVows: [], karmaLinks: [], grotto: { tier: 0, name: null, essence: 0 },
    dualCultResonance: {}, lineageTenet: null, discipleDispatches: [], lineageCodices: [],
    heartDemonHaze: 0, severedCorpses: [],
    ascensionProgress: { sensed: false, layersCleared: 0, ascendedUpper: false },
    ancestorInvoked: false,
  };
}

function migrateCelestialState(c) {
  const defaults = celestialDefaults();
  for (const [key, value] of Object.entries(defaults)) {
    if (Array.isArray(value)) {
      if (!Array.isArray(c[key])) c[key] = value;
    } else if (value && typeof value === "object") {
      c[key] = { ...value, ...c[key] };
    } else if (c[key] == null) {
      c[key] = value;
    }
  }
  c.heartDemonHaze = clamp(Number.isFinite(c.heartDemonHaze) ? c.heartDemonHaze : 0, 0, 100);
  c.starCores = Number.isSafeInteger(c.starCores) ? Math.max(0, c.starCores) : 0;
  c.vows = c.vows
    .map(v => (typeof v === "string" ? { key: v, age: c.age || 0 } : v))
    .filter(vow => celestialEntry(D.VOW_BY_KEY, vow?.key))
    .slice(0, 2);
  c.karmaLinks = c.karmaLinks.slice(-8);
  if (c.bloodline && !celestialEntry(D.BLOODLINE_BY_KEY, c.bloodline.key)) c.bloodline = null;
  if (c.bloodline) {
    c.bloodline.rank = clamp(Math.trunc(c.bloodline.rank) || 1, 1, 4);
    c.bloodline.purity = clamp(Number(c.bloodline.purity) || 0, 0, 100);
    if (c.alive) recomputeMaxHp(c);
  }
}

const celestialResult = (ok, text, details = {}) => ({ ok, messages: [text], ...details });
const celestialEntry = (catalog, key) => Object.hasOwn(catalog, key) ? catalog[key] : null;

export function currentConstellation(c) {
  return celestialEntry(D.CONSTELLATION_BY_KEY, c.world?.constellation)
    || D.CONSTELLATIONS[(c.age || 0) % D.CONSTELLATIONS.length];
}

export function activeOmen(c) {
  return c.omenSeal?.age === c.age ? celestialEntry(D.OMEN_BY_KEY, c.omenSeal.key) : null;
}

export function divineStarChart(c, rng = new RNG(), chosenKey = null, opts = {}) {
  if (!c.alive || c.lastDivinationAge === c.age)
    return celestialResult(false, "You may read the Star Chart once each year.");
  const chosen = celestialEntry(D.OMEN_BY_KEY, chosenKey);
  if (chosenKey != null && !chosen) return celestialResult(false, "Unknown omen seal.");
  const loc = World.currentLoc(c);
  const academyBoost = loc?.landmark?.key === "dao_academy" ? 0.15 : 0;
  const bonusClarity = Number.isFinite(opts.bonusClarity) ? clamp(opts.bonusClarity, 0, 0.4) : 0;
  const bonusInsight = Number.isFinite(opts.bonusInsight) ? Math.floor(clamp(opts.bonusInsight, 0, 20)) : 0;
  const clarity = clamp((c.soul + c.luck) / 240 + academyBoost + bonusClarity, 0.15, 1);
  if (academyBoost > 0 || bonusInsight > 0) c.daoInsight = (c.daoInsight || 0) + (academyBoost > 0 ? 5 : 0) + bonusInsight;
  const omen = chosen ?? rng.choice(D.OMEN_SEALS);
  c.lastDivinationAge = c.age;
  c.omenSeal = { key: omen.key, age: c.age };
  if (omen.hazeReduce) shiftHeartDemonHaze(c, -omen.hazeReduce, omen.name);
  const starfall = activeStarfalls(c)[0] ||
    (rng.random() < currentConstellation(c).starfallChance + clarity / 4 + birthStarfallBonus(c) ? spawnStarfall(c, null, rng) : null);
  return celestialResult(true, starfall
    ? `✦ ${omen.name} (${omen.cn}) settles across your star-chart — and a blazing Starfall glimmers over ${starfall.locName}!`
    : `✦ ${omen.name} (${omen.cn}) settles across your star-chart, guiding your fate for the coming year.`, { omen, starfall });
}

export function activeStarfalls(c) {
  return (c.world?.starfalls || []).filter(site => World.starfallAt(c, site.locId) === site);
}

export function spawnStarfall(c, locId = null, rng = new RNG()) {
  if (!c.world) World.ensureWorld(c, rng);
  if (activeStarfalls(c).length >= 2) return null;
  const loc = locId == null
    ? rng.choice(c.world.locations.filter(site => !World.starfallAt(c, site.id)))
    : World.locById(c, locId);
  if (!loc || World.starfallAt(c, loc.id)) return null;
  const starfalls = c.world.starfalls ||= [];
  const site = {
    id: `starfall_${c.age}_${loc.id}_${starfalls.length}`, locId: loc.id, locName: loc.name,
    spawnedAge: c.age, expiresAge: c.age + 3, harvested: false, rivalClaimed: false,
    starCores: rng.randint(1, 3), oreName: D.SPECIALTY_BY_KEY.starfall_ore.name,
  };
  starfalls.push(site);
  return site;
}

export function harvestStarfall(c, locId, rng = new RNG(), mode = "core") {
  const site = World.starfallAt(c, locId);
  if (!c.alive || !site || c.location !== locId || !["core", "scripture", "vein"].includes(mode))
    return celestialResult(false, "Choose a harvest at an unclaimed Starfall at your location.");
  const bm = birthModifiers(c);
  if (mode === "core") {
    const extraCore = (bm.appraisalBonus || 0) > 0 && rng.random() < bm.appraisalBonus ? 1 : 0;
    c.starCores += site.starCores + extraCore;
    grantSpecialty(c, "starfall_ore");
  } else if (mode === "scripture") {
    c.daoInsight += Math.round(rng.randint(10, 20) * (1 + (bm.daoInsightBonus || 0) + (bm.appraisalBonus || 0)));
  } else {
    World.shiftVein(World.locById(c, locId), 1);
    if (canCultivateQi(c).ok) c.qi += qiToNext(c) / 2;
    else c.daoInsight += 6;   // sealed qi gate: the starlight settles as insight
    World.syncLocation(c);
  }
  site.harvested = true;
  if (c.lastDivinationAge > -99) Meta.unlock("star_seer");
  const modeMsg = mode === "core"
    ? `You pry luminous Star-Cores and Star-Iron ore from the cooling crater at ${site.locName}.`
    : mode === "scripture"
      ? `You trace fallen celestial runes etched into the scorched stone at ${site.locName}, gaining profound Dao Insight.`
      : `You channel the meteor's astral marrow straight into ${site.locName}'s spirit vein, surging both the land and your dantian.`;
  return celestialResult(true, `🌠 ${modeMsg}`, { site, mode });
}

export function tickStarfalls(c, rng = new RNG()) {
  if (!c.world) World.ensureWorld(c, rng);
  const world = c.world;
  if (world.lastStarfallTickAge === c.age) return [];
  world.lastStarfallTickAge = c.age;
  const lines = [];
  world.starfalls = (world.starfalls || []).filter(site => {
    if (site.expiresAge > c.age) return true;
    if (!site.harvested && !site.rivalClaimed) lines.push(`The Starfall at ${site.locName} fades.`);
    return false;
  });
  for (const site of activeStarfalls(c)) {
    if (site.spawnedAge < c.age && rng.random() < 0.22) {
      site.rivalClaimed = true;
      lines.push(`A rival claimed the Starfall at ${site.locName}.`);
    }
  }
  if (rng.random() < currentConstellation(c).starfallChance) {
    const site = spawnStarfall(c, null, rng);
    if (site) lines.push(`A Starfall Meteor strikes ${site.locName}.`);
  }
  return lines;
}

export function awakenBloodline(c, rng = new RNG(), key = null) {
  if (!c.alive || c.bloodline) return celestialResult(false, "You already carry an awakened bloodline or cannot awaken one.");
  const bloodline = key == null ? D.BLOODLINE_BY_KEY[c.latentBloodline || preferredBloodlineForBirth(c, rng)] || rng.choice(D.BLOODLINES) : celestialEntry(D.BLOODLINE_BY_KEY, key);
  if (!bloodline) return celestialResult(false, "Unknown ancestral bloodline.");
  c.bloodline = { key: bloodline.key, rank: 1, purity: rng.randint(10, 24) };
  recomputeMaxHp(c);
  return celestialResult(true, `✦ Ancient qi roars through your veins — ${bloodline.name} (${bloodline.cn}) awakens in your marrow!`, { bloodline: c.bloodline });
}

export function temperBloodline(c, rng = new RNG()) {
  const bloodline = c.bloodline;
  if (!c.alive || !bloodline || bloodline.purity >= 100)
    return celestialResult(false, "Your bloodline cannot be tempered further.");
  const stones = 75 * bloodline.rank;
  const stock = c.specialties ||= {};
  if (c.spiritStones < stones || (c.starCores < 1 && !(stock.beast_core > 0)))
    return celestialResult(false, `Tempering requires ${stones} stones and a Star-Core or Beast Core.`);
  c.spiritStones -= stones;
  const stellar = c.starCores > 0;
  if (stellar) c.starCores--;
  else stock.beast_core--;
  const clanHallBonus = Math.round((D.CLAN_HALL_BY_TIER[c.clan?.hallTier || 0]?.bloodlineBonus || 0) * 50);
  const baseGain = rng.randint(9, 15) + (stellar ? 8 : 0) + (c.lineageTenet === "bloodline_vault" ? 5 : 0) + clanHallBonus;
  const gain = Math.max(1, Math.round(baseGain * (1 + (birthModifiers(c).bloodlineTemperBonus || 0))));
  bloodline.purity = Math.min(100, bloodline.purity + gain);
  bloodline.rank = Math.max(bloodline.rank, Math.min(4, 1 + Math.floor(bloodline.purity / 25)));
  if (bloodline.rank === 4) Meta.unlock("bloodline_sovereign");
  recomputeMaxHp(c);
  return celestialResult(true, `✦ Refined essence courses through your bones — your ancestral bloodline reaches ${bloodline.purity}% purity (${D.BLOODLINE_RANKS[bloodline.rank - 1]})!`, { bloodline });
}

function vowViolation(c, key, trigger, opts) {
  switch (key) {
    case "unbroken_blade": return ["flee", "withdraw", "retreat"].includes(trigger);
    case "merciful_hand": return trigger === "exploitCalamity" || c.karma < -20;
    case "solitary_peak": return trigger === "marry" || c.relationships?.some(n => n.alive && n.married);
    case "iron_temperance": return c.pillToxicity > 25;
    case "blood_feud": return ["forgiveNemesis", "abandonFeud"].includes(trigger) && !opts.avenged;
    case "realm_patron": return ["drainSpiritVein", "collectDreadTribute"].includes(trigger);
    default: return false;
  }
}

const vowKeyOf = v => (typeof v === "string" ? v : v?.key);

export function swearHeavenlyVow(c, key) {
  const vow = celestialEntry(D.VOW_BY_KEY, key);
  c.vows ||= [];
  if (!c.alive || !vow || c.vows.length >= 2 || c.vows.some(entry => vowKeyOf(entry) === key) ||
      c.brokenVows?.some(entry => vowKeyOf(entry) === key) || vowViolation(c, key, "swear", {}))
    return celestialResult(false, "You cannot swear that Heavenly Vow.");
  c.vows.push({ key, age: c.age });
  return celestialResult(true, `You swear the ${vow.name}.`, { vow });
}

export function breakVow(c, key, reason) {
  const index = c.vows?.findIndex(vow => vowKeyOf(vow) === key) ?? -1;
  if (index < 0) return celestialResult(false, "That vow is inactive.");
  const [swornRaw] = c.vows.splice(index, 1);
  const sworn = typeof swornRaw === "string" ? { key: swornRaw, age: c.age } : swornRaw;
  const vow = D.VOW_BY_KEY[key];
  (c.brokenVows ||= []).push({ ...sworn, brokenAge: c.age, reason });
  shiftHeartDemonHaze(c, vow.backlashHaze, reason);
  return celestialResult(true, `Your ${vow.name} shatters. ${reason || ""}`.trim(), { vow });
}

export function checkVowIntegrity(c, trigger, opts = {}) {
  return (c.vows || []).slice().flatMap(v => {
    const key = vowKeyOf(v);
    return key && vowViolation(c, key, trigger, opts)
      ? breakVow(c, key, opts.reason || D.VOW_BY_KEY[key].rule).messages : [];
  });
}

export function recordKarmaLink(c, npcName, kind, reason) {
  if (!npcName || !["debt", "boon"].includes(kind)) return null;
  const links = c.karmaLinks ||= [];
  const existing = links.find(link => !link.settled && link.npcName === npcName &&
    link.kind === kind && link.reason === reason);
  if (existing) return existing;
  if (links.length >= 8) {
    const settled = links.findIndex(link => link.settled);
    if (settled < 0) return null;
    links.splice(settled, 1);
  }
  let sequence = 0;
  while (links.some(link => link.id === `karma_${c.age}_${sequence}`)) sequence++;
  const link = { id: `karma_${c.age}_${sequence}`, npcName, kind, reason, age: c.age, settled: false };
  links.push(link);
  return link;
}

export function settleKarmaLink(c, linkId, rng = new RNG()) {
  const link = c.karmaLinks?.find(entry => entry.id === linkId && !entry.settled);
  if (!c.alive || !link) return celestialResult(false, "No unsettled karmic link answers.");
  const stones = 25;
  if (link.kind === "debt") {
    if (c.spiritStones < stones) return celestialResult(false, `Settling this debt requires ${stones} stones.`);
    c.spiritStones -= stones;
  } else {
    c.spiritStones += stones;
  }
  link.settled = true;
  c.karma += rng.randint(3, 8);
  return celestialResult(true, `Your karmic ${link.kind} with ${link.npcName} is settled.`, { link });
}

const emptyGrottoBonus = Object.freeze({ tier: 0, dilation: 1, gardenBonus: 0, cultBonus: 0, suppressPct: 0 });
export const grottoBonus = c => celestialEntry(D.GROTTO_BY_TIER, c.grotto?.tier) || emptyGrottoBonus;

export function expandPocketGrotto(c, rng = new RNG()) {
  const stage = D.GROTTO_BY_TIER[(c.grotto?.tier || 0) + 1];
  const gDisc = birthModifiers(c).grottoDisc || 0;
  const stoneCost = stage ? Math.max(50, Math.round(stage.stones * (1 - gDisc))) : 0;
  if (!stage || !c.alive || c.realm < stage.minRealm || c.spiritStones < stoneCost || c.starCores < stage.starCores)
    return celestialResult(false, stage ? `${stage.name} requires realm ${stage.minRealm}, ${stoneCost} stones and ${stage.starCores} Star-Cores.`
      : "Your inner world is already complete.");
  c.spiritStones -= stoneCost;
  c.starCores -= stage.starCores;
  c.grotto = { tier: stage.tier, name: stage.name, essence: (c.grotto?.essence || 0) + rng.randint(8, 12) };
  return celestialResult(true, `✦ Spatial runes unfold within your dantian — your inner world expands into ${stage.name} (${stage.cn}, ×${stage.dilation} flow)!`, { grotto: c.grotto });
}

const celestialNpcId = npc => npc.nid ?? npc.id ?? npc.name;

export function companionResonanceOf(c, npc) {
  const key = npc && celestialNpcId(npc);
  return key != null && Object.hasOwn(c.dualCultResonance || {}, key) ? c.dualCultResonance[key].rank : 0;
}

export function dualCultivate(c, npc, rng = new RNG()) {
  if (!c.alive || !npc?.alive || !isCompanion(npc) ||
      !c.relationships?.includes(npc))
    return celestialResult(false, "Dual cultivation requires a living Dao companion.");
  { const gate = canCultivateQi(c); if (!gate.ok) return celestialResult(false, `Dual cultivation entwines qi — ${gate.reason}`); }
  if (c.lastDualCultivationAge === c.age)
    return celestialResult(false, "You may cultivate with a companion once each year.");
  const resonance = Math.min(5, companionResonanceOf(c, npc) + 1);
  const key = celestialNpcId(npc);
  c.dualCultResonance = { ...c.dualCultResonance, [key]: { rank: resonance, age: c.age } };
  c.lastDualCultivationAge = c.age;
  // cultBonus already flows through cultivationSpeed(c); socialBonus deepens the shared heart-bond.
  const gain = Math.max(1, Math.round((rng.randint(2, 4) + resonance) * Math.max(0.5, 1 + (birthModifiers(c).socialBonus || 0))));
  c.qi += cultivationSpeed(c) * (0.25 + resonance / 10);
  if (npcMethodSpeedMult(npc)) {
    npc.qi = (npc.qi || 0) + Math.max(1, (D.REALMS[npc.realm || 0][4] * resonance) / 10);
    npc.cultProgress = (npc.cultProgress || 0) + resonance / 5;
  }
  c.daoHeart = clamp(c.daoHeart + gain, 0, DAO_HEART_MAX);
  npc.daoHeart = clamp((npc.daoHeart || 0) + gain, 0, DAO_HEART_MAX);
  shiftHeartDemonHaze(c, -gain, "dual cultivation");
  return celestialResult(true, `✦ Yin and yang harmonize with ${npc.name} — shared breath washes away inner haze as your resonance rises to Rank ${resonance}/5.`, { resonance });
}

export const currentAssembly = c => c.world?.assembly || null;

export function tickAssembly(c, rng = new RNG()) {
  if (!currentAssembly(c)) World.ensureWorld(c, rng);
  const assembly = currentAssembly(c);
  if (c.age > assembly.nextYear) {
    const cycles = Math.ceil((c.age - assembly.nextYear) / 12);
    Object.assign(assembly, {
      nextYear: assembly.nextYear + 12 * cycles, locId: null, locName: null,
      active: false, championName: null, pendingBracket: null,
    });
  }
  if (c.age < assembly.nextYear - 1) return [];
  const lines = [];
  if (assembly.locId == null) {
    const venues = c.world.locations.filter(loc => loc.type === "city" || loc.type === "sect" || loc.sectKey);
    const host = rng.choice(venues) || World.locById(c, c.world.start);
    if (!host) return lines;
    assembly.locId = host.id;
    assembly.locName = host.name;
    if (c.age < assembly.nextYear) lines.push(`The Grand Daoist Assembly convenes next year at ${host.name}.`);
  }
  if (c.age === assembly.nextYear && !assembly.active) {
    assembly.active = true;
    lines.push(`The Grand Daoist Assembly opens at ${assembly.locName}.`);
  }
  return lines;
}

export function competeAssemblyBracket(c, bracketKey, rng = new RNG()) {
  const bracket = celestialEntry(D.ASSEMBLY_BRACKET_BY_KEY, bracketKey);
  const assembly = World.assemblyAt(c, c.location);
  if (!c.alive || !bracket || !assembly || assembly.attendedYear === c.age)
    return celestialResult(false, "You may enter one bracket at the open Grand Daoist Assembly.");
  assembly.attendedYear = c.age;
  assembly.pendingBracket = bracket.key;
  if (bracket.key === "martial")
    return celestialResult(true, "The Martial Dao Arena awaits.", { bracket: "martial", rounds: 3 });
  const score = bracket.key === "alchemy" ? c.alchemySkill * 2 + c.arraySkill + c.soul / 2
    : c.daoHeart + c.soul / 2 + c.daos.reduce((sum, key) => sum + 10 * daoTierOf(c, key), 0);
  const chance = clamp((score - c.realm * 6) / 150, 0.05, 0.95);
  if (rng.random() < chance) return resolveAssemblyVictory(c, bracket.key, rng);
  assembly.pendingBracket = null;
  return celestialResult(true, `The judges award ${bracket.name} to another cultivator.`, { bracket: bracket.key, won: false });
}

export function resolveAssemblyVictory(c, bracketKey, rng = new RNG()) {
  const assembly = World.assemblyAt(c, c.location);
  const bracket = celestialEntry(D.ASSEMBLY_BRACKET_BY_KEY, bracketKey);
  if (!c.alive || !bracket || !assembly || assembly.pendingBracket !== bracketKey || assembly.attendedYear !== c.age)
    return celestialResult(false, "There is no matching assembly entry to finish.");
  assembly.pendingBracket = null;
  assembly.championName = c.name;
  c.spiritStones += rng.randint(150, 250);
  gainFame(c, 25);
  const champion = Meta.recordAssemblyChampion({
    name: c.name, bracket: bracket.key, locName: assembly.locName, year: c.age, realm: c.realm,
  });
  Meta.unlock("assembly_champion");
  return celestialResult(true, `🏆 Ten thousand voices acclaim your name! You claim the ${bracket.name} crown at the Grand Daoist Assembly!`, { bracket: bracket.key, won: true, champion });
}

export function setLineageTenet(c, tenetKey) {
  const tenet = celestialEntry(D.LINEAGE_TENET_BY_KEY, tenetKey);
  if (!c.alive || !c.ownSect || !tenet) return celestialResult(false, "A founded sect and a valid tenet are required.");
  c.lineageTenet = tenet.key;
  return celestialResult(true, `Your sect adopts the ${tenet.name} tenet.`, { tenet });
}

const lineageTenetOf = c => c.ownSect ? celestialEntry(D.LINEAGE_TENET_BY_KEY, c.lineageTenet) : null;

export function inscribeLineageCodex(c, title, techKey, daoKey) {
  const tenet = lineageTenetOf(c);
  title = typeof title === "string" ? title.trim() : "";
  if (!c.alive || !tenet || !title || !c.techniques.includes(techKey) ||
      !c.daos.includes(daoKey) || !celestialEntry(D.DAO_BY_KEY, daoKey))
    return celestialResult(false, "Inscription requires a title, a lineage tenet, and a technique and Dao you know.");
  const codex = Meta.recordLineageCodex({
    title, techKey, daoKey, techName: techName(c, techKey), founderName: c.name,
    sectName: c.ownSect.name, tenetKey: tenet.key, element: c.root?.elements?.[0],
  });
  c.lineageCodices = [codex, ...c.lineageCodices.filter(entry =>
    entry.title !== codex.title || entry.sectName !== codex.sectName)].slice(0, 6);
  const studied = (c.studiedLineageCodices ||= []);
  const sig = `${codex.title}::${codex.sectName || ""}`;
  if (!studied.includes(codex.id)) studied.push(codex.id);
  if (!studied.includes(sig)) studied.push(sig);
  return celestialResult(true, `You enshrine ${title} in your lineage hall.`, { codex });
}

export function studyLineageCodex(c, codexId) {
  const codex = [...(c.lineageCodices || []), ...Meta.listLineageCodices()].find(entry => entry.id === codexId);
  const sig = codex ? `${codex.title}::${codex.sectName || ""}` : null;
  if (!c.alive || !codex || c.studiedLineageCodices?.includes(codexId) || (sig && c.studiedLineageCodices?.includes(sig)))
    return celestialResult(false, "That codex is unavailable or already studied.");
  if (celestialEntry(D.TECHNIQUES, codex.techKey) && !c.techniques.includes(codex.techKey))
    c.techniques.push(codex.techKey);
  if (celestialEntry(D.DAO_BY_KEY, codex.daoKey) && c.realm >= DAO_MIN_REALM && !c.daos.includes(codex.daoKey)) {
    c.daos.push(codex.daoKey);
    c.daoLevels[codex.daoKey] = 1;
  }
  c.daoInsight += 12;
  const studied = (c.studiedLineageCodices ||= []);
  if (!studied.includes(codexId)) studied.push(codexId);
  if (sig && !studied.includes(sig)) studied.push(sig);
  return celestialResult(true, `You study the teachings of ${codex.title}.`, { codex });
}

export function dispatchDisciple(c, discipleId, missionKey) {
  const disciple = c.relationships?.find(npc => celestialNpcId(npc) === discipleId && npc.role === "disciple" && npc.alive);
  const mission = celestialEntry(D.DISCIPLE_MISSION_BY_KEY, missionKey);
  if (!c.alive || !c.ownSect || !disciple || !mission ||
      c.discipleDispatches.some(entry => entry.discipleId === discipleId))
    return celestialResult(false, "Choose an available disciple and a known lineage mission.");
  const dispatch = {
    discipleId, discipleName: disciple.name, missionKey, startedAge: c.age, returnAge: c.age + 1,
    locId: c.abodeLocation ?? c.location,
  };
  c.discipleDispatches.push(dispatch);
  return celestialResult(true, `You send ${disciple.name} to ${mission.name.toLowerCase()}.`, { dispatch });
}

export function tickDiscipleDispatches(c, rng = new RNG()) {
  const lines = [];
  c.discipleDispatches = (c.discipleDispatches || []).filter(dispatch => {
    if (dispatch.returnAge > c.age) return true;
    const disciple = c.relationships?.find(npc => celestialNpcId(npc) === dispatch.discipleId);
    if (!disciple?.alive || disciple.role !== "disciple") {
      lines.push(`${dispatch.discipleName}'s mission ends without a report.`);
      return false;
    }
    const bonus = c.lineageTenet === "mercenary_banner" ? 1.5 : 1;
    switch (dispatch.missionKey) {
      case "ruin_scout":
        c.spiritStones += Math.round(rng.randint(45, 85) * bonus);
        c.daoInsight += 5;
        if (rng.random() < 0.3) c.starCores++;
        break;
      case "herb_gather":
        c.herbs += Math.round(rng.randint(8, 15) * bonus);
        grantSpecialty(c, "beast_core");
        break;
      case "border_patrol": {
        const loc = World.locById(c, dispatch.locId);
        if (loc) {
          World.shiftUnrest(loc, -Math.round(8 * bonus));
          World.shiftSentiment(loc, 6);
          World.syncLocation(c);
        }
        break;
      }
      case "intel_network": {
        c.daoInsight += Math.round(8 * bonus);
        const site = activeStarfalls(c)[0];
        if (site) lines.push(`${disciple.name} locates a Starfall at ${site.locName}.`);
        break;
      }
    }
    const mission = D.DISCIPLE_MISSION_BY_KEY[dispatch.missionKey];
    if (mission) lines.push(`${disciple.name} returns from the mission: ${mission.name}.`);
    return false;
  });
  return lines;
}

export function shiftHeartDemonHaze(c, delta, reason) {
  const previous = c.heartDemonHaze || 0;
  if (!Number.isFinite(delta)) return previous;
  if (delta > 0) {
    if (c.severedCorpses?.includes("delusion")) delta *= 0.5;
    delta *= birthModifiers(c).hazeMult ?? 1;
  }
  c.heartDemonHaze = clamp(previous + delta, 0, 100);
  if (reason && c.heartDemonHaze !== previous && c.log)
    note(c, `Heart-Demon Haze: ${Math.round(c.heartDemonHaze)} (${reason}).`);
  return c.heartDemonHaze;
}

export function prepareInnerDemonCrucible(c, rng = new RNG()) {
  if (!c.alive || (c.heartDemonHaze < 25 && !c.brokenVows?.length))
    return celestialResult(false, "The Inner Demon Crucible requires at least 25 haze or a broken vow.");
  const challenge = c.innerDemonCrucible ||= {
    haze: c.heartDemonHaze, powerMult: (1 + c.heartDemonHaze / 200) * rng.uniform(0.95, 1.05),
  };
  return celestialResult(true, "Your Heart Demon takes shape in the crucible.", { challenge, ...challenge });
}

export function resolveInnerDemonVictory(c, rng = new RNG()) {
  if (!c.alive || !c.innerDemonCrucible) return celestialResult(false, "No Inner Demon Crucible awaits resolution.");
  c.innerDemonCrucible = null;
  c.heartDemonHaze = 0;
  c.brokenVows = [];
  c.soul = Math.min(160, c.soul + rng.randint(5, 9));
  c.daoHeart = clamp(c.daoHeart + rng.randint(8, 14), 0, DAO_HEART_MAX);
  Meta.unlock("demon_slayer");
  return celestialResult(true, "✦ Golden lotus light breaks through the dark mist — you shatter your Inner Demon, purging all haze and broken-vow backlash!");
}

export function severCorpse(c, corpseKey, rng = new RNG()) {
  const corpse = celestialEntry(D.CORPSE_BY_KEY, corpseKey);
  if (!c.alive || !corpse || c.realm < corpse.minRealm || c.severedCorpses.includes(corpseKey))
    return celestialResult(false, "Your cultivation cannot sever that corpse.");
  c.severedCorpses.push(corpse.key);
  c.soul = Math.min(160, c.soul + corpse.soulGain);
  if (corpse.key === "wrath") c.daoHeart = clamp(c.daoHeart + 15, 0, DAO_HEART_MAX);
  shiftHeartDemonHaze(c, -rng.randint(8, 12), corpse.name);
  return celestialResult(true, `You sever the ${corpse.name}.`, { corpse });
}

export function ascensionReadiness(c) {
  const progress = c.ascensionProgress;
  const requirements = [];
  if (!c.alive) requirements.push("Be alive.");
  if (c.realm < 9) requirements.push("Reach Mahayana.");
  if (c.daoHeart < 70) requirements.push("Reach 70 Dao Heart.");
  if (c.heartDemonHaze > 25) requirements.push("Reduce Heart-Demon Haze to 25 or below.");
  if (progress?.ascendedUpper) requirements.push("The Upper Nine Heavens already recognize you.");
  const layer = D.ASCENSION_LAYERS[progress?.layersCleared || 0] || null;
  return { ready: requirements.length === 0 && !!layer, requirements, layer, sensed: !!progress?.sensed };
}

export function senseUpperHeavens(c) {
  const readiness = ascensionReadiness(c);
  if (!readiness.ready) return celestialResult(false, readiness.requirements.join(" "), readiness);
  c.ascensionProgress.sensed = true;
  return celestialResult(true, `You sense the ${readiness.layer.name} beyond the firmament.`, { ...readiness, sensed: true });
}

export function resolveAscensionLayer(c, layer, won, rng = new RNG()) {
  const progress = c.ascensionProgress;
  const readiness = ascensionReadiness(c);
  if (!progress?.sensed || !readiness.ready || readiness.layer.layer !== layer || typeof won !== "boolean")
    return celestialResult(false, "Only the next open Heavenly Gate layer can be resolved.");
  if (!won) {
    shiftHeartDemonHaze(c, rng.randint(5, 9), "the Heavenly Gate repelled you");
    return celestialResult(true, "The Heavenly Gate repels you.", { won, layer });
  }
  progress.layersCleared = layer;
  let immortal = null;
  if (layer === D.ASCENSION_LAYERS.length) {
    progress.ascendedUpper = true;
    immortal = Meta.recordAscendedImmortal({
      name: c.name, epithet: activeEpithet(c)?.text, daoKey: c.daoFocus || c.daos[0],
      bloodlineKey: c.bloodline?.key, element: c.root?.elements?.[0], realm: c.realm,
      age: c.age, grottoTier: c.grotto?.tier, sectName: c.ownSect?.name,
    });
    Meta.unlock("heaven_ascendant");
  }
  return celestialResult(true, `You clear the ${readiness.layer.name}.`, { won, layer, immortal });
}

export function invokeAscendedAncestor(c, immortalId, rng = new RNG()) {
  const ancestor = Meta.listAscendedImmortals().find(entry => entry.id === immortalId);
  if (!c.alive || !ancestor || c.ancestorInvoked) return celestialResult(false, "An immortal ancestor may bless you once per life.");
  c.ancestorInvoked = true;
  c.soul = Math.min(160, c.soul + rng.randint(3, 6));
  c.luck = Math.min(160, c.luck + rng.randint(3, 6));
  c.daoHeart = clamp(c.daoHeart + 8, 0, DAO_HEART_MAX);
  shiftHeartDemonHaze(c, -15, ancestor.name);
  return celestialResult(true, `✦ A beam of empyrean starlight descends from the Upper Nine Heavens — ${ancestor.name} answers your prayer with a celestial blessing!`, { ancestor });
}

function celestialModifier(c, stat) {
  let bonus = (currentConstellation(c)[stat] || 0) + (activeOmen(c)?.[stat] || 0) +
    (lineageTenetOf(c)?.[stat] || 0) + (grottoBonus(c)[stat] || 0);
  const vowMult = 1 + (birthModifiers(c).vowPotency || 0);
  for (const v of c.vows || []) bonus += (D.VOW_BY_KEY[vowKeyOf(v)]?.[stat] || 0) * vowMult;
  for (const key of c.severedCorpses || []) bonus += D.CORPSE_BY_KEY[key]?.[stat] || 0;
  const blood = celestialEntry(D.BLOODLINE_BY_KEY, c.bloodline?.key);
  if (stat === "cultBonus") {
    if (blood) bonus += blood.cultPerRank * c.bloodline.rank;
    const avatar = activeSoulAvatar(c);
    if (avatar?.post === "cultivate") bonus += D.AVATAR_BY_KEY[avatar.key].cultBonus * avatar.tier;
  }
  if (blood && stat === "atkBonus") bonus += blood.atkPerRank * c.bloodline.rank;
  return bonus;
}

// Cultivation Method ↔ Dao Heart: a calm orthodox canon eases Heart-Demon Haze
// (−2/yr); a Dark-affinity art feeds it (+2/yr) while karma is negative.
export function methodHazeDelta(c) {
  const chk = canCultivateQi(c);
  if (!chk.ok) return 0;
  const m = chk.method;
  if ((m.affinities || []).includes("Dark")) return (c.karma || 0) < 0 ? 2 : 0;
  return D.CALM_METHOD_KEYS.includes(m.key) ? -2 : 0;
}
export function tickMethodDaoHeart(c) {
  if (!c?.alive || c._methodHazeAge === c.age) return 0;
  c._methodHazeAge = c.age;
  const d = methodHazeDelta(c);
  if (d) shiftHeartDemonHaze(c, d, d < 0 ? `${methodOf(c.activeMethod).name} calms the heart` : `${methodOf(c.activeMethod).name} feeds the heart-demon`);
  return d;
}
export function tickCelestialYear(c, rng) {
  if (!c.world) World.ensureWorld(c, rng);
  const world = c.world;
  if (world.lastCelestialYear === c.age) return [];
  world.lastCelestialYear = c.age;
  const index = D.CONSTELLATIONS.indexOf(currentConstellation(c));
  world.constellation = D.CONSTELLATIONS[(index + 1) % D.CONSTELLATIONS.length].key;
  if (c.omenSeal?.age < c.age) c.omenSeal = null;
  const lines = checkVowIntegrity(c, "yearly");
  for (const v of c.vows || [])
    c.daoHeart = clamp(c.daoHeart + (D.VOW_BY_KEY[vowKeyOf(v)]?.daoHeartYear || 0), 0, DAO_HEART_MAX);
  const tenet = lineageTenetOf(c);
  if (tenet) {
    c.spiritStones += tenet.yearlyStones;
    c.herbs += tenet.yearlyHerbs;
    c.arraySkill = clamp(c.arraySkill + tenet.yearlyArray, 0, 100);
  }
  if (c.karma < -30) shiftHeartDemonHaze(c, Math.min(8, (-c.karma - 25) / 10));
  else if (c.daoHeart >= 45) shiftHeartDemonHaze(c, -2);
  tickMethodDaoHeart(c);
  return lines.concat(tickStarfalls(c, rng), tickAssembly(c, rng), tickDiscipleDispatches(c, rng));
}

/* -------------------------- Forbidden arcana ----------------------------- */

const WEAPON_INTENT_STYLES = ["sword", "sabre", "spear", "fist"];
const INSECT_RANK_EXP = [0, 20, 50, 100, 180];

function forbiddenArcanaDefaults() {
  return {
    netherEssence: 0, soulAvatar: null, spiritInsects: [], activeInsectKey: null,
    ancientFormulas: [], cauldronTier: 0, longevityPillsUsed: 0, ancientBreakthroughBonus: 0,
    weaponIntent: { style: "sword", exp: 0 }, forbiddenArts: [], abyssDepth: 0,
    talismanSkill: 0, immortalTalismans: Object.fromEntries(D.IMMORTAL_TALISMANS.map(t => [t.key, 0])),
    samsaraClaimed: false,
  };
}

function migrateForbiddenArcana(c) {
  const count = (value, max = Number.MAX_SAFE_INTEGER) =>
    Number.isFinite(value) ? clamp(Math.trunc(value), 0, max) : 0;
  const knownKeys = (keys, catalog) =>
    Array.isArray(keys) ? [...new Set(keys.filter(key => celestialEntry(catalog, key)))] : [];
  c.netherEssence = count(c.netherEssence);
  const avatar = c.soulAvatar;
  c.soulAvatar = celestialEntry(D.AVATAR_BY_KEY, avatar?.key) ? {
    key: avatar.key, tier: Math.max(1, count(avatar.tier, 4)),
    post: celestialEntry(D.AVATAR_POST_BY_KEY, avatar.post) ? avatar.post : "cultivate",
    dormantUntil: count(avatar.dormantUntil),
  } : null;
  const insects = new Map();
  for (const insect of Array.isArray(c.spiritInsects) ? c.spiritInsects : []) {
    if (celestialEntry(D.INSECT_BY_KEY, insect?.key) && !insects.has(insect.key)) {
      insects.set(insect.key, { key: insect.key, rank: Math.max(1, count(insect.rank, 5)), exp: count(insect.exp) });
    }
    if (insects.size === 3) break;
  }
  c.spiritInsects = [...insects.values()];
  if (!insects.has(c.activeInsectKey)) c.activeInsectKey = c.spiritInsects[0]?.key ?? null;
  c.ancientFormulas = knownKeys(c.ancientFormulas, D.ANCIENT_FORMULA_BY_KEY);
  c.cauldronTier = count(c.cauldronTier, 3);
  c.longevityPillsUsed = count(c.longevityPillsUsed, 3);
  if (![0.08, 0.16].includes(c.ancientBreakthroughBonus)) c.ancientBreakthroughBonus = 0;
  const intent = c.weaponIntent;
  c.weaponIntent = { style: WEAPON_INTENT_STYLES.includes(intent?.style) ? intent.style : "sword", exp: count(intent?.exp) };
  c.forbiddenArts = knownKeys(c.forbiddenArts, D.FORBIDDEN_ART_BY_KEY);
  c.abyssDepth = count(c.abyssDepth, 9);
  c.talismanSkill = count(c.talismanSkill, 100);
  c.immortalTalismans = Object.fromEntries(D.IMMORTAL_TALISMANS.map(t => [t.key, count(c.immortalTalismans?.[t.key])]));
  c.samsaraClaimed = c.samsaraClaimed === true;
}

const activeSoulAvatar = c => c.soulAvatar?.dormantUntil <= c.age &&
  celestialEntry(D.AVATAR_BY_KEY, c.soulAvatar.key) ? c.soulAvatar : null;

export function forgeSoulAvatar(c, archetypeKey) {
  const archetype = celestialEntry(D.AVATAR_BY_KEY, archetypeKey);
  const useStarCore = c.starCores >= 1;
  if (!c.alive || !archetype || c.soulAvatar || c.realm < 4 || c.spiritStones < 300 ||
      (!useStarCore && !(c.netherEssence >= 2)))
    return celestialResult(false, "Forging an avatar requires realm 4, 300 stones and a Star-Core or 2 Nether-Essence.");
  c.spiritStones -= 300;
  if (useStarCore) c.starCores--;
  else c.netherEssence -= 2;
  const avatar = c.soulAvatar = { key: archetype.key, tier: 1, post: "cultivate", dormantUntil: 0 };
  Meta.unlock("soul_avatar");
  return celestialResult(true, `✦ A silver wisp of your spirit splits cleanly from your sea of consciousness — the ${archetype.name} (${archetype.cn}) steps forth!`, { avatar });
}

export function upgradeSoulAvatar(c) {
  const avatar = c.soulAvatar;
  if (!c.alive || !avatar || avatar.tier >= 4) return celestialResult(false, "No avatar can be upgraded.");
  const stones = 300 * avatar.tier, nether = avatar.tier;
  if (c.spiritStones < stones || !(c.netherEssence >= nether))
    return celestialResult(false, `Upgrading requires ${stones} stones and ${nether} Nether-Essence.`);
  c.spiritStones -= stones;
  c.netherEssence -= nether;
  avatar.tier++;
  return celestialResult(true, `Your Soul Avatar reaches tier ${avatar.tier}.`, { avatar });
}

export function setAvatarPost(c, postKey) {
  const post = celestialEntry(D.AVATAR_POST_BY_KEY, postKey);
  if (!c.alive || !c.soulAvatar || !post) return celestialResult(false, "Choose a valid post for your Soul Avatar.");
  c.soulAvatar.post = post.key;
  return celestialResult(true, `Your Soul Avatar takes its post: ${post.name}.`, { avatar: c.soulAvatar });
}

export function repairSoulAvatar(c) {
  if (!c.alive || !c.soulAvatar || activeSoulAvatar(c))
    return celestialResult(false, "You have no dormant Soul Avatar to repair.");
  const costStones = 150;
  const hasNether = (c.netherEssence || 0) >= 1;
  const hasCore = (c.starCores || 0) >= 1;
  if (c.spiritStones < costStones || (!hasNether && !hasCore))
    return celestialResult(false, `Mending a dormant Soul Avatar early requires ${costStones} stones and 1 Nether-Essence or 1 Star-Core.`);
  c.spiritStones -= costStones;
  if (hasNether) c.netherEssence--;
  else c.starCores--;
  c.soulAvatar.dormantUntil = 0;
  return celestialResult(true, "✦ Pure essence knits the fractured spirit-thread — your Soul Avatar awakens ahead of time.", { avatar: c.soulAvatar });
}

export function tickSoulAvatar(c, rng = new RNG()) {
  const avatar = c.alive && activeSoulAvatar(c);
  if (!avatar) return { ok: true, messages: [] };
  const { tier, key, post } = avatar;
  const name = D.AVATAR_BY_KEY[key].name;
  if (post === "cultivate") {
    const qi = Math.round(cultivationSpeed(c) * 0.1 * tier);
    c.qi += qi;
    return celestialResult(true, `Your ${name} gathers ${qi} Qi.`, { qi });
  }
  if (post === "forage") {
    const herbs = 4 * tier, pills = tier;
    c.herbs += herbs;
    c.pills += pills;
    return celestialResult(true, `Your ${name} gathers ${herbs} herbs and refines ${pills} Qi pills.`, { herbs, pills });
  }
  if (post === "scout") {
    const stones = rng.randint(12, 20) * tier, insight = 2 * tier;
    const netherEssence = Number(rng.random() < 0.15 * tier);
    c.spiritStones += stones;
    c.daoInsight += insight;
    c.netherEssence += netherEssence;
    return celestialResult(true, `Your ${name} returns with ${stones} stones, ${insight} Dao Insight and ${netherEssence} Nether-Essence.`,
      { stones, insight, netherEssence });
  }
  const haze = c.heartDemonHaze || 0;
  const cleared = haze - shiftHeartDemonHaze(c, -2 * tier);
  return cleared ? celestialResult(true, `Your ${name} dispels ${cleared} Heart-Demon Haze.`, { cleared })
    : { ok: true, messages: [] };
}

export function captureSpiritInsect(c, key) {
  const species = celestialEntry(D.INSECT_BY_KEY, key);
  if (!c.alive || !species || (c.spiritInsects?.length || 0) >= 3 ||
      c.spiritInsects?.some(insect => insect.key === key))
    return celestialResult(false, "You can keep up to three distinct Spirit-Insect swarms.");
  const insect = { key, rank: 1, exp: 0 };
  (c.spiritInsects ||= []).push(insect);
  c.activeInsectKey ??= key;
  return celestialResult(true, `✦ Pale jade light cracks the egg-shell — a swarm of ${species.name} (${species.cn}) answers your blood-contract!`, { insect });
}

export function setActiveInsect(c, key) {
  const insect = c.spiritInsects?.find(entry => entry.key === key);
  if (!c.alive || !insect) return celestialResult(false, "Choose a Spirit-Insect swarm you keep.");
  c.activeInsectKey = key;
  return celestialResult(true, `${D.INSECT_BY_KEY[key].name} will accompany you in battle.`, { insect });
}

export function feedSpiritInsect(c, key, rng = new RNG()) {
  const insect = c.spiritInsects?.find(entry => entry.key === key);
  if (!c.alive || !insect || insect.rank >= 5) return celestialResult(false, "No eligible swarm can be fed.");
  const herbs = 3 * insect.rank, stones = 10 * insect.rank;
  const needsCore = insect.rank >= 2, needsNether = insect.rank >= 3;
  if (c.herbs < herbs || c.spiritStones < stones || (needsCore && !(c.specialties?.beast_core >= 1)) ||
      (needsNether && !(c.netherEssence >= 1)))
    return celestialResult(false, `Feeding requires ${herbs} herbs and ${stones} stones${needsCore ? ", a Beast Core" : ""}${needsNether ? ", and 1 Nether-Essence" : ""}.`);
  c.herbs -= herbs;
  c.spiritStones -= stones;
  if (needsCore) c.specialties.beast_core--;
  if (needsNether) c.netherEssence--;
  const exp = Math.max(1, Math.round(rng.randint(10, 16) * (1 + (birthModifiers(c).insectBonus || 0))));
  insect.exp += exp;
  const rank = insect.rank;
  while (insect.rank < 5 && insect.exp >= INSECT_RANK_EXP[insect.rank]) insect.rank++;
  if (insect.rank >= 4) Meta.unlock("insect_lord");
  const growth = insect.rank > rank ? ` It reaches ${D.INSECT_RANKS[insect.rank - 1]} rank.` : "";
  return celestialResult(true, `Your swarm gains ${exp} experience.${growth}`, { insect, exp });
}

export function tickSpiritInsects(c) {
  const bees = c.alive && c.spiritInsects?.find(insect => insect.key === "jade_bees");
  if (!bees) return { ok: true, messages: [] };
  const herbs = Math.max(1, Math.round(D.INSECT_BY_KEY[bees.key].yearlyHerbs * (1 + (birthModifiers(c).insectBonus || 0) + (birthModifiers(c).gardenBonus || 0))));
  c.herbs += herbs;
  for (const plot of c.gardenPlots || []) {
    if (!plot.ready && plot.plantedAge < c.age) plot.matureAge = Math.max(c.age, plot.matureAge - 1);
  }
  return celestialResult(true, `Your Jade-Cloud Spirit Bees pollinate the garden and yield ${herbs} herbs.`, { herbs });
}

export function learnAncientFormula(c, key) {
  const formula = celestialEntry(D.ANCIENT_FORMULA_BY_KEY, key);
  if (!c.alive || !formula || c.ancientFormulas?.includes(key))
    return celestialResult(false, "Choose an ancient formula you have yet to learn.");
  (c.ancientFormulas ||= []).push(key);
  return celestialResult(true, `You learn the formula for ${formula.name}.`, { formula });
}

export function upgradeCauldron(c) {
  const cauldron = D.CAULDRON_BY_TIER[(c.cauldronTier || 0) + 1];
  if (!c.alive || !cauldron) return celestialResult(false, "Your cauldron cannot be upgraded further.");
  if (c.spiritStones < cauldron.stones) return celestialResult(false, `The upgrade costs ${cauldron.stones} stones.`);
  c.spiritStones -= cauldron.stones;
  c.cauldronTier = cauldron.tier;
  return celestialResult(true, `You install the ${cauldron.name}.`, { cauldron });
}

function applyAncientPill(c, effect, potency, rng) {
  switch (effect) {
    case "soul_heal":
      c.hp = c.maxHp;
      if (typeof c.health === "number") c.health = 100;
      c.soul = Math.min(160, c.soul + 10 * potency);
      shiftHeartDemonHaze(c, -25 * potency);
      break;
    case "body_surge":
      c.constitution = Math.min(160, c.constitution + 12 * potency);
      recomputeMaxHp(c);
      return advanceBodyTempering(c, bodyTemperingSpeed(c) * 5 * potency);
    case "longevity":
      c.longevityPillsUsed++;
      c.longevityBonus = (c.longevityBonus || 0) + 14 * potency;
      recomputeMaxAge(c);
      break;
    case "clear_haze":
      shiftHeartDemonHaze(c, -40 * potency);
      purgeToxicity(c, 20 * potency);
      c.daoHeart = Math.min(DAO_HEART_MAX, c.daoHeart + 14 * potency);
      break;
    case "dao_surge":
      c.daoInsight += 35 * potency;
      c.ancientBreakthroughBonus = Math.max(c.ancientBreakthroughBonus || 0, 0.08 * potency);
      if (canCultivateQi(c).ok) c.qi += qiToNext(c) * 0.5 * potency;
      else c.comprehension = Math.min(160, c.comprehension + Math.round(3 * potency));
      break;
    case "bloodline": {
      const awakening = c.bloodline ? null : awakenBloodline(c, rng);
      const purity = c.bloodline.purity;
      c.bloodline.purity = Math.min(100, awakening ? purity * potency : purity + 22 * potency);
      c.bloodline.rank = Math.max(c.bloodline.rank, Math.min(4, 1 + Math.floor(c.bloodline.purity / 25)));
      if (c.bloodline.rank === 4) Meta.unlock("bloodline_sovereign");
      recomputeMaxHp(c);
      return awakening?.messages || [];
    }
  }
  return [];
}

export function refineAncientPill(c, formulaKey, rng = new RNG(), opts = {}) {
  const formula = celestialEntry(D.ANCIENT_FORMULA_BY_KEY, formulaKey);
  if (!c.alive || !formula || !c.ancientFormulas?.includes(formulaKey))
    return celestialResult(false, "Learn the ancient formula before refining it.");
  if (c.realm < formula.minRealm || c.alchemySkill < formula.minAlch ||
      c.herbs < formula.herbs || c.spiritStones < formula.stones || (c.netherEssence || 0) < formula.nether)
    return celestialResult(false, `${formula.name} requires realm ${formula.minRealm}, alchemy ${formula.minAlch}, ${formula.herbs} herbs, ${formula.stones} stones and ${formula.nether} Nether-Essence.`);
  if (formula.effect === "longevity" && c.longevityPillsUsed >= 3)
    return celestialResult(false, "You have already taken three Star-Marrow Longevity Pills in this life.");
  const cauldron = D.CAULDRON_BY_TIER[c.cauldronTier];
  const bonusC = Number.isFinite(opts.bonusChance) ? clamp(opts.bonusChance, -0.25, 0.35) : 0;
  const bonusP = Number.isFinite(opts.bonusPattern) ? clamp(opts.bonusPattern, 0, 0.35) : 0;
  const chance = clamp(alchemyChance(c, 0.15, true) + bonusC, 0.05, bonusC > 0 ? 0.98 : 0.97);
  c.herbs -= formula.herbs;
  c.spiritStones -= formula.stones;
  if (formula.nether) c.netherEssence -= formula.nether;
  if (opts.forceFail || rng.random() >= chance)
    return celestialResult(false, opts.forceFail ? `💥 The cauldron erupts! The batch of ${formula.name} is ruined.` : `The batch of ${formula.name} fails to condense.`, { formula, chance });
  const patterned = !!cauldron && rng.random() < Math.min(0.9, cauldron.patternChance + bonusP);
  const potency = patterned ? 2 : 1;
  addPillToxicity(c, formula.tox);
  const result = celestialResult(true, `✦ Spirit-fire stills within the cauldron — you condense and consume a ${patterned ? "Heaven-Patterned 丹纹 " : ""}${formula.name} (${formula.cn})!`,
    { formula, chance, patterned, potency });
  result.messages.push(...applyAncientPill(c, formula.effect, potency, rng));
  if (patterned) Meta.unlock("ancient_alchemist");
  return result;
}

export function weaponIntentInfo(c) {
  return { ...D.weaponIntentTierOf(c.weaponIntent?.exp), style: c.weaponIntent?.style || "sword" };
}

export function gainWeaponIntent(c, amount, style = null) {
  if (!c.alive || !Number.isSafeInteger(amount) || amount < 0 || (style !== null && !WEAPON_INTENT_STYLES.includes(style)))
    return celestialResult(false, "Weapon Intent requires a valid style and nonnegative experience.");
  const before = weaponIntentInfo(c);
  if (!style && equippedWeaponType(c) === "fist") style = "fist";
  const scaled = amount > 0 ? Math.max(1, Math.round(amount * (1 + (birthModifiers(c).weaponIntentBonus || 0)))) : 0;
  c.weaponIntent = { style: style ?? before.style, exp: Math.min(Number.MAX_SAFE_INTEGER, (c.weaponIntent?.exp || 0) + scaled) };
  const intent = weaponIntentInfo(c);
  return { ok: true, messages: intent.tier > before.tier ? [`Your Weapon Intent reaches ${intent.name}.`] : [],
    ...intent, exp: c.weaponIntent.exp };
}

function discoverArcana(c, kind, rng) {
  if (kind === "formula") {
    const unknown = D.ANCIENT_PILL_FORMULAS.filter(formula => !c.ancientFormulas?.includes(formula.key));
    if (unknown.length) return learnAncientFormula(c, rng.choice(unknown).key);
  }
  if (kind === "insect" && (c.spiritInsects?.length || 0) < 3) {
    const unknown = D.SPIRIT_INSECTS.filter(species => !c.spiritInsects?.some(insect => insect.key === species.key));
    if (unknown.length) return captureSpiritInsect(c, rng.choice(unknown).key);
  }
  return null;
}

export function appraiseMysteryRelic(c, relicKey, rng = new RNG(), opts = {}) {
  const relic = celestialEntry(D.MYSTERY_RELIC_BY_KEY, relicKey);
  if (!c.alive || !relic || c.spiritStones < relic.cost)
    return celestialResult(false, "Choose a mystery relic you can afford.");
  c.spiritStones -= relic.cost;
  const voidMoth = c.spiritInsects?.find(i => i.key === "void_moths");
  const mothBonus = voidMoth ? 6 + (voidMoth.rank || 1) * 2 : 0;
  const bonusScore = Number.isFinite(opts.bonusScore) ? clamp(opts.bonusScore, 0, 30) : 0;
  const birthAppraise = Math.round((birthModifiers(c).appraisalBonus || 0) * 45);
  const skill = (c.soul + c.luck + (c.arraySkill || 0)) / 15 + mothBonus + bonusScore + birthAppraise;
  const score = rng.randint(1, 100) + skill + (relic.tier - 1) * 8;
  if (score >= 100) {
    c.starCores = (c.starCores || 0) + 1;
    return celestialResult(true, "A Star-Core gleams inside the relic.", { reward: "starCore", amount: 1 });
  }
  if (score >= 65) {
    const kind = score >= 82 ? "formula" : "insect";
    const discovery = discoverArcana(c, kind, rng);
    if (discovery) return { ...discovery, reward: kind };
  }
  if (score >= 50) {
    c.netherEssence = (c.netherEssence || 0) + relic.tier;
    return celestialResult(true, `You distill ${relic.tier} Nether-Essence from the relic.`,
      { reward: "netherEssence", amount: relic.tier });
  }
  if (score >= 26) {
    const grade = D.ARTIFACT_GRADES[Math.min(D.ARTIFACT_GRADES.length - 1, relic.tier)] || "Spirit";
    const key = randomArtifact(c, rng, grade);
    return { ok: true, messages: acquireArtifact(c, key), reward: "artifact", key, grade };
  }
  return celestialResult(true, "The relic crumbles into worthless slag.", { reward: "slag" });
}

export function consignRelic(c, kind, key, rng = new RNG()) {
  if (!c.alive) return celestialResult(false, "You cannot consign a relic.");
  if (c.lastConsignAge === c.age)
    return celestialResult(false, "The Auction House accepts only one consignment each year.");
  let price, name, maxAllowed = Infinity, lootMult = 1;
  if (kind === "artifact") {
    ensureEquipment(c);
    const artifact = artifactMeta(c, key);
    if (!artifact || !c.artifacts.includes(key) || isEquipped(c, key) || isNatalTreasure(c, key))
      return celestialResult(false, "Choose a spare unequipped artifact.");
    name = artifact[1];
    price = sellTreasureValue(c, key);
    // specialtyPrice(selling) already folds lootBonus in — apply it here for artifacts only.
    lootMult = 1 + Math.max(0, birthModifiers(c).lootBonus || 0) * 0.5;
    removeArtifact(c, key);
  } else if (kind === "specialty") {
    const specialty = celestialEntry(D.SPECIALTY_BY_KEY, key);
    if (!specialty || !(c.specialties?.[key] > 0))
      return celestialResult(false, "Choose a specialty you have in stock.");
    name = specialty.name;
    price = specialtyPrice(c, key, true);
    // Never let same-market buy -> consign generate free stones; profit requires travel or loot.
    maxAllowed = Math.max(price, specialtyPrice(c, key, false) - 5);
    c.specialties[key]--;
  } else {
    return celestialResult(false, "Only artifacts and specialties can be consigned.");
  }
  c.lastConsignAge = c.age;
  const rawBid = Math.max(price + 1, Math.round(price * rng.uniform(1.25, 1.55) * lootMult));
  const stones = Math.min(rawBid, maxAllowed);
  c.spiritStones += stones;
  const fame = gainFame(c, 2);
  return celestialResult(true, `Your ${name} fetches ${stones} stones at auction (+${fame} fame).`, { stones, fame });
}

export function learnForbiddenArt(c, key) {
  const art = celestialEntry(D.FORBIDDEN_ART_BY_KEY, key);
  if (!c.alive || !art || c.realm < art.minRealm || c.forbiddenArts?.includes(key))
    return celestialResult(false, "Choose an unknown forbidden art within your realm.");
  (c.forbiddenArts ||= []).push(key);
  return celestialResult(true, `You learn the ${art.name}.`, { art });
}

export function applyForbiddenCost(c, artKey) {
  const art = celestialEntry(D.FORBIDDEN_ART_BY_KEY, artKey);
  if (!c.alive || !art || !c.forbiddenArts?.includes(artKey))
    return celestialResult(false, "You have yet to learn that forbidden art.");
  const maxAge = Math.max(c.age + 1, c.maxAge - art.lifeCost);
  const lifeCost = Math.max(0, c.maxAge - maxAge);
  // Keep the cost through later body and cultivation breakthroughs.
  c.longevityBonus = (c.longevityBonus || 0) - lifeCost;
  c.maxAge = maxAge;
  const haze = c.heartDemonHaze || 0;
  const hazeCost = shiftHeartDemonHaze(c, art.hazeCost, art.name) - haze;
  return celestialResult(true, `${art.name} burns ${lifeCost} years of your lifespan.`, { art, lifeCost, hazeCost });
}

export function nextAbyssFloor(c) {
  return D.ABYSSAL_FLOOR_BY_DEPTH[(c.abyssDepth || 0) + 1] || null;
}

export function canDelveAbyss(c) {
  const floor = nextAbyssFloor(c);
  return !!(c.alive && floor && c.realm >= floor.minRealm);
}

export function resolveAbyssFloor(c, depth, won, rng = new RNG()) {
  const floor = nextAbyssFloor(c);
  if (!canDelveAbyss(c) || floor.depth !== depth)
    return celestialResult(false, "Only the next accessible abyssal floor can be resolved.");
  if (!won) return celestialResult(true, `You retreat from ${floor.name}.`, { won: false, floor, depth });
  const abBonus = birthModifiers(c).abyssBonus || 0;
  const stones = Math.round(floor.stones * (1 + abBonus + (birthModifiers(c).lootBonus || 0)));
  const nether = floor.netherGain + (abBonus >= 0.18 && rng.random() < abBonus ? 1 : 0);
  c.abyssDepth = depth;
  c.netherEssence = (c.netherEssence || 0) + nether;
  c.spiritStones += stones;
  Meta.recordAbyssDepth(depth, c.name);
  if (depth === 9) Meta.unlock("abyss_conqueror");
  const result = celestialResult(true, `✦ Nether-mist parts before your blade! You conquer Floor ${depth} (${floor.name} · ${floor.cn}), claiming ${nether} Nether-Essence and ${stones} spirit stones.`,
    { won: true, floor, depth, netherEssence: nether, stones });
  const roll = rng.random();
  const kind = roll < 0.16 ? "formula" : roll < 0.32 ? "insect" : null;
  if (kind) {
    const discovery = discoverArcana(c, kind, rng);
    if (discovery) {
      result.messages.push(...discovery.messages);
      result.discovery = discovery;
    }
  }
  return result;
}

export function engraveImmortalTalisman(c, key, rng = new RNG(), opts = {}) {
  const talisman = celestialEntry(D.IMMORTAL_TALISMAN_BY_KEY, key);
  if (!c.alive || !talisman) return celestialResult(false, "Choose a known immortal talisman.");
  if (!(c.talismanSkill >= talisman.minSkill) || c.herbs < talisman.herbs || c.spiritStones < talisman.stones)
    return celestialResult(false, `${talisman.name} requires ${talisman.minSkill} skill, ${talisman.herbs} herbs and ${talisman.stones} stones.`);
  c.herbs -= talisman.herbs;
  c.spiritStones -= talisman.stones;
  const bonusS = Number.isFinite(opts.bonusSkill) ? Math.floor(clamp(opts.bonusSkill, 0, 10)) : 0;
  const bonusY = Number.isFinite(opts.bonusYield) ? Math.floor(clamp(opts.bonusYield, 0, 2)) : 0;
  c.talismanSkill = Math.min(100, c.talismanSkill + rng.randint(3, 6) + bonusS + Math.round(birthTalismanBonus(c) * 20));
  const stock = c.immortalTalismans ||= forbiddenArcanaDefaults().immortalTalismans;
  const count = 1 + bonusY;
  stock[key] += count;
  return celestialResult(true, `You engrave ${count > 1 ? `${count}× ` : "a "}${talisman.name}.`, { talisman, stock: stock[key], skill: c.talismanSkill });
}

function territoryClaimSite(c, locId) {
  const loc = World.locById(c, locId);
  if (!c.alive || !c.ownSect || !loc || loc.controlSect === "own") return null;
  return loc.links?.some(id => (c.abode > 0 && id === c.abodeLocation) ||
    World.locById(c, id)?.controlSect === "own") ? loc : null;
}

export function claimTerritoryNode(c, locId) {
  const loc = territoryClaimSite(c, locId);
  if (!loc) return celestialResult(false, "Choose an unowned site bordering your sect or abode.");
  const defender = loc.controlSect;
  if (defender)
    return celestialResult(true, `Your sect must defeat the defenders of ${loc.name}.`, { needsBattle: true, locId, defender });
  World.setControlSect(loc, "own");
  return celestialResult(true, `Your sect claims ${loc.name}.`, { needsBattle: false, locId });
}

export function resolveTerritoryClaim(c, locId, won) {
  const loc = territoryClaimSite(c, locId);
  if (!loc?.controlSect) return celestialResult(false, "There is no valid contested claim at that site.");
  if (!won) return celestialResult(true, `The defenders retain ${loc.name}.`, { won: false, locId });
  World.setControlSect(loc, "own");
  return celestialResult(true, `Your sect wins control of ${loc.name}.`, { won: true, locId });
}

export function tickTerritoryTribute(c) {
  const nodes = c.alive && c.ownSect ? World.connectedSectTerritory(c) : [];
  if (!nodes.length) return { ok: true, messages: [] };
  const stones = nodes.length * 12, herbs = nodes.length * 2;
  c.spiritStones += stones;
  c.herbs += herbs;
  return celestialResult(true, `Your sect's territory pays ${stones} stones and ${herbs} herbs in tribute.`, { stones, herbs, nodes });
}

export function storeInSamsaraVault(c, kind, key) {
  if (!c.alive) return celestialResult(false, "You cannot enshrine an heirloom.");
  const vault = Meta.listSamsaraVault();
  const updating = vault.some(entry => entry && entry.kind === kind && entry.key === key);
  if (!updating && vault.length >= 2)
    return celestialResult(false, "The Samsara Mirror Vault is full (2/2). Release a vaulted heirloom before enshrining another.");
  let label, artifactData = null, insectData = null;
  if (kind === "artifact") {
    const artifact = artifactMeta(c, key);
    if (artifact && c.artifacts.includes(key) && !isNatalTreasure(c, key)) {
      label = artifact[1];
      artifactData = { ...customArtifactRecord(artifact), effects: { ...artifact[4] }, refinement: refineLevel(c, key) };
    }
  } else if (kind === "formula" && c.ancientFormulas?.includes(key)) {
    label = celestialEntry(D.ANCIENT_FORMULA_BY_KEY, key)?.name;
  } else if (kind === "insect") {
    const swarm = c.spiritInsects?.find(insect => insect.key === key);
    if (swarm) {
      label = celestialEntry(D.INSECT_BY_KEY, key)?.name;
      insectData = { rank: clamp(Math.trunc(swarm.rank) || 1, 1, 5), exp: Math.max(0, Math.trunc(swarm.exp) || 0) };
    }
  }
  if (!label) return celestialResult(false, "Choose an artifact, formula or Spirit-Insect you can enshrine.");
  const item = Meta.storeSamsaraHeirloom({ kind, key, label, ownerName: c.name, artifactData, insectData });
  if (!item) return celestialResult(false, "The Samsara Mirror Vault is full (2/2) or rejected this heirloom.");
  if (kind === "artifact") {
    removeArtifact(c, key);
    c.customArtifacts = c.customArtifacts?.filter(record => customArtifactRecord(record)?.key !== key) || [];
    ensureEquipment(c);
  } else if (kind === "formula") {
    c.ancientFormulas.splice(c.ancientFormulas.indexOf(key), 1);
  } else {
    c.spiritInsects.splice(c.spiritInsects.findIndex(insect => insect.key === key), 1);
    if (c.activeInsectKey === key) c.activeInsectKey = c.spiritInsects[0]?.key ?? null;
  }
  Meta.unlock("samsara_keeper");
  return celestialResult(true, `✦ Silver ripples across the Samsara Mirror seal ${label} beyond the river of reincarnation for your future lives.`, { item });
}

export function claimSamsaraHeirloom(c, itemId) {
  if (!c.alive || c.realm < 3 || c.samsaraClaimed)
    return celestialResult(false, "You may claim one heirloom per life after reaching realm 3.");
  const item = Meta.listSamsaraVault().find(entry => entry?.id === itemId);
  if (!item) return celestialResult(false, "That heirloom is unavailable.");
  const { kind, key, artifactData, insectData } = item;
  let result;
  if (kind === "artifact" && !c.artifacts.includes(key)) {
    const record = artifactData && customArtifactRecord(artifactData);
    if (!artifactMeta(c, key) && record?.key === key && record.effects && Object.hasOwn(D.EQUIP_SLOT_BY_KEY, record.slot))
      (c.customArtifacts ||= []).push({ ...record, effects: { ...record.effects } });
    if (artifactMeta(c, key)) {
      const refinement = clamp(Math.trunc(artifactData?.refinement) || 0, 0, REFINE_MAX);
      if (refinement) (c.refinement ||= {})[key] = refinement;
      result = { ok: true, messages: acquireArtifact(c, key) };
    }
  } else if (kind === "formula") {
    result = learnAncientFormula(c, key);
  } else if (kind === "insect") {
    result = captureSpiritInsect(c, key);
    if (result?.ok && result.insect && insectData) {
      result.insect.rank = clamp(Math.trunc(insectData.rank) || 1, 1, 5);
      result.insect.exp = Math.max(0, Math.trunc(insectData.exp) || 0);
      if (result.insect.rank >= 4) Meta.unlock("insect_lord");
    }
  }
  if (!result?.ok) return celestialResult(false, "You cannot restore that heirloom to your current collection.");
  c.samsaraClaimed = true;
  return { ...result, item };
}
