/* The Nine Heavens — BitLife-style life layer: birth into a family, the
 * year-by-year "age up" loop with narrative events, the spiritual-root
 * awakening, vitals (health & happiness), activities and relationships. */

import * as E from "./engine.js";
import * as D from "./data.js";
import * as World from "./world.js";
import { rollYearEvents } from "./events.js";
import * as Meta from "./meta.js";
import * as WC from "./world-codex.js";

const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const cap = (c, k, v) => { c[k] = Math.min(160, c[k] + v); };
function note(c, t) { c.log.push([c.age, t]); }

export const DEEDS_PER_CATEGORY = 3;
const needsAge = key => c => c.age < D.ageMin(key) ? `requires age ${D.ageMin(key)}` : "";
const needsAwakening = c => c.awakened ? "" : "requires the Awakening Ceremony";
const needsQi = c => needsAwakening(c) || E.canCultivateQi(c).reason;

// Each entry is an existing, non-interactive deed. The schedule checks its
// prerequisites again at execution so a saved plan can span many life stages.
export const YEARLY_TASKS = {
  cult: {
    train: { name: "Train the Body", run: trainBody, lock: needsAge("train") },
    soul: { name: "Temper the Soul", run: temperSoul, lock: needsAge("study") },
    cultivate: { name: "Focused Cultivation", run: (c, rng) => E.gainQi(c, rng, 0.15), lock: needsQi },
    pill: { name: "Use a Qi Pill", run: (c, rng) => E.gainQi(c, rng, 0.15, true),
      lock: c => needsQi(c) || (!(c.pills > 0) ? "no Qi pills left" : "") },
    temper: { name: "Temper the Body", run: (c, rng) => E.temperBody(c, rng, 1.5), lock: needsAwakening },
    heart: { name: "Still the Heart", run: E.stillHeart, lock: needsAwakening },
    dao: { name: "Comprehend the Dao", run: (c, rng) => E.meditate(c, rng, 1),
      lock: c => needsAwakening(c) || (E.canMeditate(c) ? "" : "no Dao available to comprehend") },
  },
  act: {
    study: { name: "Study Scriptures", run: studyScriptures, lock: needsAge("study") },
    rest: { name: "Rest & Recover", run: restAndRecover },
    jobs: { name: "Take Odd Jobs", run: oddJobs, lock: needsAge("oddjobs") },
    footwork: { name: "Practice Footwork", run: practiceMovement, lock: c => E.bestMovementArt(c) ? "" : "requires a movement art" },
  },
  social: {
    presence: { name: "Refine your Presence", run: refinePresence, lock: needsAge("mingle") },
    mingle: { name: "Go Out & Mingle", run: mingle, lock: needsAge("mingle") },
  },
};

export function yearlySchedule(c) {
  return Object.fromEntries(Object.entries(YEARLY_TASKS).map(([category, tasks]) => {
    const saved = c.yearlySchedule?.[category];
    const slots = Array.from({ length: DEEDS_PER_CATEGORY }, (_, i) => {
      const id = Array.isArray(saved) ? saved[i] : "";
      return typeof id === "string" && Object.hasOwn(tasks, id) ? id : "";
    });
    return [category, slots];
  }));
}

export function runYearlySchedule(c, rng, deeds) {
  const messages = [];
  if (!c.alive || c.yearlySchedulePaused) return messages;
  for (const [category, slots] of Object.entries(yearlySchedule(c))) {
    for (const id of slots) {
      if (!c.alive) return messages;
      if (!id) continue;
      const task = YEARLY_TASKS[category][id];
      const reason = deeds[category] > 0 ? task.lock?.(c) : "no deeds left in this category";
      if (reason) {
        messages.push(`  Skipped ${task.name} · ${reason}`);
        continue;
      }
      deeds[category] -= 1;
      messages.push(task.name, ...task.run(c, rng));
    }
  }
  return messages;
}

// Karma slowly becomes Fortune: deep merit draws the heavens' favour over
// the years; a black tide of evil karma sours it. Returns a feed line or null.
function karmaFortune(c, rng) {
  const k = c.karma || 0;
  E.meritTier(c);
  if (k >= 30 && (c.luck || 0) < 160 && rng.random() < Math.min(0.5, 0.05 + k / 700)) {
    cap(c, "luck", 1); note(c, "Accumulated merit ripened into fortune.");
    return "☯ The merit you have gathered ripens into fortune — the heavens look kindlier on you.";
  }
  if (k <= -30 && (c.luck || 0) > 1 && rng.random() < Math.min(0.5, 0.05 + (-k) / 700)) {
    c.luck = Math.max(1, (c.luck || 1) - 1); note(c, "Ill karma soured your fortune.");
    return "☯ The weight of your ill karma sours your fortune; luck turns its face from you.";
  }
  return null;
}

/* ----------------------------- birth ------------------------------------- */
function augment(c, rng, sex, inherit = false) {
  c.sex = sex || (rng.random() < 0.5 ? "female" : "male");
  c.happiness = clampN(55 + rng.randint(-10, 15), 0, 100);
  c.health = clampN(60 + Math.floor(c.constitution / 4) + rng.randint(-5, 10), 0, 100);
  c.awakened = false;
  c.firedEvents = [];
  c.mastery = c.mastery || {};
  if (!inherit) World.ensureWorld(c, rng);
  if (!c.movementArts) c.movementArts = [];
  if (!c.moveMastery) c.moveMastery = {};
  if (c.abode == null) c.abode = 0;
  if (c.abodeLocation == null) c.abodeLocation = null;
  if (c.abodeRegion == null) c.abodeRegion = null;
  if (c.ownSect === undefined) c.ownSect = null;
  if (c.legacySect === undefined) c.legacySect = null;
  if (c.generation == null) c.generation = 1;
  if (c.era == null) { c.era = D.ERAS[Math.floor(rng.random() * D.ERAS.length)][0]; c.eraYears = 20 + Math.floor(rng.random() * 35); }
  if (!inherit) E.ensurePopulation(c, rng);
  if (c.talismans == null) c.talismans = {};
  if (c.bodyRealm == null) c.bodyRealm = 0;
  if (c.temper == null) c.temper = 0;
  if (c.longevityBonus == null) c.longevityBonus = 0;
  if (!inherit) generateFamily(c, rng);
  return c;
}

export const getNemesis = c => c.relationships.find(n => n.role === "nemesis" && n.alive) || null;
function makeNemesis(c, rng, grudge) {
  if (getNemesis(c)) return getNemesis(c);
  const n = mkNpc("nemesis", E.freshNpcName(c, rng), -45);
  n.kin = "Nemesis"; n.grudge = grudge || "an old slight you barely remember";
  n.element = rng.choice([...D.ELEMENTS, "Dark", "Lightning"]);
  n.encounters = 0;
  // A nemesis is a true peer who shadows your strength.
  E.ensureNpcProfile(n, rng, { realm: c.realm, power: E.basePower(c) * rng.uniform(1.05, 1.25) + 2 });
  c.relationships.push(n);
  E.linkWorldNpc(c, n);
  note(c, `${n.name} becomes your sworn nemesis.`);
  return n;
}

// Phase 7: resolve a saved world to reuse and the expanded world settings
// (a starting era from the world config seeds the birth era).
function resolveWorldOpts(opts = {}) {
  const out = { ...(opts || {}) };
  // The start screen carries the choice inside its world config.
  out.reuseWorld ??= out.worldConfig?.reuseWorld || null;
  out.advanceYears ??= out.worldConfig?.advanceYears || 0;
  const entry = typeof out.reuseWorld === "string" ? Meta.getReusableWorld(out.reuseWorld)
    : out.reuseWorld && typeof out.reuseWorld === "object" ? out.reuseWorld : null;
  if (entry?.config) out.worldConfig = { ...entry.config, reuse: entry };
  if (out.worldConfig) {
    const cfg = World.normalizeWorldConfig(out.worldConfig);
    if (cfg.startingEra && !out.eraKey) out.eraKey = cfg.startingEra;
  }
  return { opts: out, entry };
}

export function bornCharacter(rng, name, sex, rawOpts) {
  const { opts, entry } = resolveWorldOpts(rawOpts);
  const c = augment(E.generateCharacter(rng, name, { ...opts, newLife:true }), rng, sex);
  WC.ensurePhase7State(c);
  World.seedWorldLegacy(c, rng);
  // Birth previews keep the realm population lazy until the court is read or saved.
  Object.defineProperty(c.world, "empire", {
    configurable: true,
    enumerable: true,
    get() {
      delete c.world.empire;
      return E.ensureEmpire(c);
    },
    set(empire) {
      Object.defineProperty(c.world, "empire", { value: empire, configurable: true, enumerable: true, writable: true });
    },
  });
  // A reused world may let decades pass before this birth (living-world ticks, then quiet years).
  if (entry && opts.advanceYears > 0) advanceReusableWorld(c, opts.advanceYears);
  return c;
}

// Let years pass in a reused world before (or between) lives; see world-codex.js.
export function advanceReusableWorld(c, years, rng = null) {
  return WC.advanceReusableWorld(c, years, rng);
}
// Keep this life's world for future lives: its seed, settings and everything written into it.
export function saveWorldForReuse(c, { name = null } = {}) {
  const entry = WC.snapshotReusableWorld(c, { name });
  return entry ? Meta.saveReusableWorld(entry) : null;
}

export function reincarnateLife(old, rng, name) {
  E.recordLifeEcho(old);
  const c = E.reincarnate(old, rng, name);
  augment(c, rng);
  WC.ensurePhase7State(c);
  // The arts you passed to students and kin echo across the wheel of rebirth.
  const inherited = (old.relationships || []).reduce((a, n) => a + ((n.learned && n.learned.length) || 0), 0);
  if (inherited) {
    c.comprehension = Math.min(160, c.comprehension + Math.min(20, inherited * 2));
    note(c, `${inherited === 1 ? "An art you passed down in a former life sharpens" : `The ${inherited} arts you passed down in a former life sharpen`} your innate insight.`);
  }
  if (old.weaponSpirit) {
    c.weaponSpirit = { ...old.weaponSpirit };
    const key = old.natalTreasure, art = E.artifactMeta(old, key);
    if (art) {
      if (!D.ARTIFACT_BY_KEY[key]) {
        const [key, name, slot, grade, effects, desc, element] = art;
        c.customArtifacts.push({ key, name, slot, grade, effects: { ...effects }, desc, element });
      }
      if (!c.artifacts.includes(key)) E.acquireArtifact(c, key);
      c.natalTreasure = key;
    }
  }
  E.seedWorldEchoes(c);
  carryLegacySect(c, old, rng);
  c.era = old.era; c.eraYears = old.eraYears;   // the world keeps turning across rebirth
  // A soul you were bound to most fiercely may be reborn into this turning of the
  // wheel too — a lost dao companion or a sworn nemesis. Seeds the Reborn Bond arc.
  const lostLove = (old.relationships || []).filter(n => E.isCompanion(n) && (n.affinity || 0) >= 70)
    .sort((a, b) => (b.affinity || 0) - (a.affinity || 0))[0];
  const oldNemesis = (old.relationships || []).filter(n => n.role === "nemesis").sort((a, b) => (b.power || 0) - (a.power || 0))[0];
  if (lostLove && rng.random() < 0.5) {
    c.rebornBond = { name: lostLove.name, kind: "love" };
    if (lostLove.sex && E.matchesOrientation(c, lostLove)) c.rebornBond.sex = lostLove.sex;   // else they return as one you can love
  }
  else if (oldNemesis && rng.random() < 0.5) c.rebornBond = { name: oldNemesis.name, kind: "foe", element: oldNemesis.element };
  return c;
}

const LEGACY_SECT_FADE = 20;   // below this prestige a leaderless sect finally crumbles
// A sect you founded outlives you: it limps on, leaderless or under a steward
// disciple, and awaits the return of its founder's reincarnated soul.
function carryLegacySect(c, old, rng) {
  let legacy = null;
  if (old.ownSect && old.ownSect.prestige >= 40) {
    const s = old.ownSect;
    // a strong heir-disciple steadies the sect; otherwise it fades faster.
    const heir = old.relationships
      .filter(n => n.role === "disciple" && (n.power || 0) > 0)
      .sort((a, b) => (b.power || 0) - (a.power || 0))[0];
    const decay = heir ? 0.7 : 0.5;
    legacy = {
      name: s.name, alignment: s.alignment,
      prestige: Math.floor(s.prestige * decay),
      members: Math.floor(s.members * decay),
      steward: heir ? heir.name : null,
      generations: 1,
      library: s.library || [],   // the sect's enshrined arts endure across rebirth
    };
    note(c, heir
      ? `Your sect, the ${s.name}, endures under your disciple ${heir.name}'s stewardship, awaiting your return.`
      : `Your leaderless sect, the ${s.name}, clings on across the years, its disciples praying for the founder's return.`);
  } else if (old.legacySect) {
    // An unreclaimed legacy fades further with each generation it waits.
    const o = old.legacySect;
    const prestige = Math.floor(o.prestige * 0.7);
    if (prestige >= LEGACY_SECT_FADE) {
      legacy = { name: o.name, alignment: o.alignment, prestige, members: Math.floor(o.members * 0.7), steward: o.steward || null, generations: (o.generations || 1) + 1 };
      note(c, `The ${o.name}, founded ${legacy.generations} lives ago, still waits — fewer disciples now, but the founder's banner yet stands.`);
    } else {
      note(c, `The ${o.name}, leaderless too long, has finally crumbled to ruin and memory.`);
    }
  }
  if (legacy) {
    c.legacySect = legacy;
    // the renown of a past founder precedes the reincarnated soul.
    const tierIdx = D.SECT_TIERS.indexOf(D.sectTier(legacy.prestige));
    c.reputation += 3 + Math.max(0, tierIdx) * 2;
  }
}

// Free social action (no year cost): go out and meet someone new.
export function mingle(c, rng) {
  E.satisfyEnlightenment(c, 4);
  const pull = c.charm + (["striking", "peerless", "immortal"].includes(c.appearanceKey) ? 20 : 0);
  const roll = rng.random();
  const bm = E.birthModifiers(c);
  const socialMult = Math.max(0.5, 1 + (bm.socialBonus || 0));
  // Romance blooms once you've come of age; you may gather more than one love.
  if (c.age >= D.ageMin("romance") && roll < 0.22 + pull / 500 && livingLovers(c).length < D.HAREM_CAP) {
    const n = meetPerson(c, rng, "companion", { affinity: Math.round((18 + Math.floor(pull / 7)) * socialMult) });
    c.happiness = clampN(c.happiness + 6, 0, 100);
    return [`✦ ${rng.choice(MINGLE_ROMANCE)(n.name)} A new romance — court them, and a dao companion they may become.`];
  }
  if (roll < 0.65) {
    const n = meetPerson(c, rng, "friend", { affinity: Math.round((14 + Math.floor(c.charm / 9)) * socialMult) });
    c.happiness = clampN(c.happiness + 4, 0, 100);
    return [rng.choice(MINGLE_FRIEND)(n.name)];
  }
  const n = meetPerson(c, rng, "enemy", { affinity: -28 });
  return [rng.choice(MINGLE_ENEMY)(n.name)];
}
// Varied prose for the people you meet while out and about.
const MINGLE_ROMANCE = [
  nm => `You cross paths with ${nm}, and a spark kindles.`,
  nm => `Sheltering from a sudden shower beneath the same eave, you and ${nm} talk until long after the rain has stopped.`,
  nm => `At a lantern festival, ${nm} reaches for the same riddle-lantern as you. Neither of you lets go first.`,
  nm => `${nm} beats you at weiqi in a teahouse, then pays for your tea, then asks to play again tomorrow.`,
  nm => `Your sleeves brush on a crowded bridge; you turn, and ${nm} is already turning too.`,
];
const MINGLE_FRIEND = [
  nm => `You fall into easy conversation with ${nm}; a friendship forms.`,
  nm => `You and ${nm} split the last bowl of noodles at a crowded stall and end up laughing until the cook throws you out. A friendship forms.`,
  nm => `${nm} helps you haggle a merchant down to half price, then refuses any share. You buy them wine instead; a friendship forms.`,
  nm => `A shared grumble about the weather with ${nm} turns into an afternoon of stories. You part promising to meet again — and mean it.`,
  nm => `You catch ${nm} reading the same obscure sutra you love. By nightfall you have argued over every line and become fast friends.`,
  nm => `${nm} pulls you out of the path of a runaway cart, and you insist on buying them dinner. It becomes a habit.`,
];
const MINGLE_ENEMY = [
  nm => `A careless word earns you the lasting enmity of ${nm}.`,
  nm => `You laugh at the wrong moment, and ${nm} hears it. They will not forget.`,
  nm => `You win a wager against ${nm} a little too gracefully. They smile thinly and remember your face.`,
  nm => `You bump ${nm}'s elbow in a crowded wine-hall and spill their cup. They take it as a mortal insult.`,
  nm => `You correct ${nm}'s recitation of a classic in front of their friends. You are right. That only makes it worse.`,
];

function mkNpc(role, name, affinity) {
  return { name, role, affinity, power: 0, alive: true };
}

function generateFamily(c, rng) {
  // Biological relatives were generated before the player. Only
  // non-biological guardians and companions are added here.
  if (c.backgroundKey === "beggar") {
    // An orphan of the gutter — no known parents, but a fellow stray.
    c.relationships.push(Object.assign(E.ensureNpcProfile(mkNpc("friend", `${E.givenName(rng)}`, 30), rng, { realm: 0 }), { kin: "Fellow Orphan" }));
  } else if (c.backgroundKey === "temple") {
    const abbot = E.ensureNpcProfile(mkNpc("friend", E.freshNpcName(c, rng), 65), rng, { realm: 1 });
    c.relationships.push(Object.assign(abbot, { kin: "Abbot-Guardian", occupation: "a mountain temple monk" }));
  } else if (c.backgroundKey === "corsair") {
    const deckmate = E.ensureNpcProfile(mkNpc("friend", E.freshNpcName(c, rng), 35), rng, { realm: 0 });
    c.relationships.push(Object.assign(deckmate, { kin: "Deckmate" }));
  }
  E.syncFamilyTree(c);
}

/* ------------------------- vitals & helpers ------------------------------ */
function clampVitals(c) {
  c.happiness = clampN(c.happiness, 0, 100);
  c.health = clampN(c.health, 0, 100);
}
function advanceStages(c) {
  while (c.qi >= E.qiToNext(c) && c.stage < E.realmStages(c) - 1) {
    c.qi -= E.qiToNext(c); c.stage += 1; E.recomputeMaxHp(c);
  }
}
function learnRandomTech(c, rng) {
  const unknown = Object.keys(D.TECHNIQUES).filter(k => !c.techniques.includes(k));
  if (!unknown.length) return null;
  const t = rng.choice(unknown); c.techniques.push(t); return D.TECHNIQUES[t][0];
}
function meetPerson(c, rng, role, opts = {}) {
  const surname = c.name.split(" ")[0];
  const child = opts.kin && ["Son", "Daughter"].includes(opts.kin);
  const name = child ? E.freshKinName(c, rng, surname) : E.freshNpcName(c, rng);
  const n = mkNpc(role, name, opts.affinity != null ? opts.affinity : 20);
  if (opts.kin) n.kin = opts.kin;
  if (opts.born != null) n.born = opts.born;
  if (opts.parent) n.parent = opts.parent;
  if (child && opts.coParent) {
    const other = opts.coParent;
    if (!other.familyId) E.syncFamilyTree(c, other);
    other.geno ??= E.rollGenome(rng);
    n.parent = other.name;
    n.coParentFamilyId = other.familyId;
    n.inheritanceSeed = rng.s >>> 0;
    n.geno = E.inheritGenome(E.playerGenome(c), other.geno, rng);
    if (isKinUnionKin(other)) kinUnionGenome(c, other, n.geno, rng);
  }
  // Romantic partners always honour the character's chosen romance preference.
  if (role === "companion") n.sex = opts.sex || E.preferredPartnerSex(c, rng);
  else if (role === "friend" || role === "rival") n.sex = opts.sex || rng.choice(["female", "male"]);
  if (child) { n.sex = opts.kin === "Son" ? "male" : "female"; n.power = 1; }   // a babe; its genome is set by its parents
  else {
    // Every cultivator you meet has their own root, physique, realm and arts —
    // their realm scaled to their standing relative to you.
    const r = c.realm || 0, top = D.REALMS.length - 1;
    const hint = role === "master" ? Math.min(top, r + rng.randint(1, 2))
      : role === "disciple" ? Math.max(0, r - rng.randint(2, 4))
      : Math.max(0, Math.min(top, r + rng.randint(-1, 1)));
    // A child's new friends and rivals are other children, not grown strangers.
    let age = opts.age;
    if (age == null && (role === "friend" || role === "rival") && (c.age || 0) < D.COMING_OF_AGE)
      age = clampN((c.age || 0) + rng.randint(-2, 2), D.AWAKENING_AGE - 1, D.COMING_OF_AGE - 1);
    E.ensureNpcProfile(n, rng, { realm: opts.realm != null ? opts.realm : hint, power: opts.power, age });
  }
  // Everyone you meet hails from somewhere — kin share your home; others, the
  // place you met them. Lets the world feel peopled by locals.
  n.home = opts.home != null ? opts.home : (c.location || 0);
  c.relationships.push(n);
  if (child) recordChild(c, n);
  return n;
}

/* ----------------------------- romance & kin ----------------------------- */
export const livingLovers = c => c.relationships.filter(n => E.isCompanion(n) && n.alive);
// Set the personal bond of an NPC. A Court Officeholder keeps their public "court"
// role and courtOffice — only the bond they return to after office changes.
export function setBondRole(npc, role) {
  if (npc.beforeCourt) npc.beforeCourt.role = role;
  if (!npc.courtOffice || npc.role !== "court") npc.role = role;
}
const BLOOD_KIN = D.KIN_UNION_KIN;
export const nobleHouse = c => D.KIN_UNION_BACKGROUNDS.includes(c.backgroundKey) || (c.nobility?.rank || 0) >= 1;
export const bloodKinOf = n => BLOOD_KIN.test(E.familyRelation(n) || "") ? E.familyRelation(n) : null;
export const isKinUnionKin = n => !!bloodKinOf(n);
export const childAge = (c, k) => k.born != null ? c.age - k.born : k.age ?? 0;
export const kinUnionAllowed = (c, n) => !!(c.alive && n?.alive && n !== c &&
  (!c.familyId || c.familyId !== n.familyId) && isKinUnionKin(n) &&
  c.age >= D.PARENTHOOD_AGE && childAge(c, n) >= D.PARENTHOOD_AGE);
export const kinUnionRisk = (c, n) => E.kinRisk(c, n, D.CLOSE_KIN.test(bloodKinOf(n)));
function kinAgeBlock(c, n) {
  return isKinUnionKin(n) && !kinUnionAllowed(c, n) ? "A family union requires two living adults of known age, both at least 18." : "";
}
export function courtshipBlock(c, npc) {
  const role = E.effectiveRole(npc);
  if (!npc.alive) return `${npc.name} has passed beyond the reach of any confession.`;
  const kin = isKinUnionKin(npc);
  if (!c.alive || c === npc || npc.kin === "Self" || (role === "family" && !kin)) return "This bond is unavailable.";
  if (kinAgeBlock(c, npc)) return kinAgeBlock(c, npc);
  if (npc.married || npc.bonds?.some(b => b.kind === "spouse" && E.npcByNid(c, b.nid)?.alive)) return `${npc.name} is already wed.`;
  if (kin ? (npc.affinity || 0) < 50 : role !== "friend" && !(role === "rival" && (npc.affinity || 0) >= 25))
    return `There is not enough warmth between you and ${npc.name} to confess.`;
  // Kin are never assumed grown: their age must be known (or derivable from their birth).
  const theirAge = kin ? childAge(c, npc) : npc.age ?? 18;
  if (theirAge < D.ageMin("romance")) return `${npc.name} is too young for matters of the heart.`;
  if ((c.age || 0) < D.ageMin("romance")) return "You are too young yet for matters of the heart.";
  if (!E.matchesOrientation(c, npc)) return `${npc.name} does not stir your heart that way (Romance Preference).`;
  if (livingLovers(c).length >= D.HAREM_CAP) return "Your heart already holds as many dao companions as it can.";
  return "";
}
// House elders recommend a match. The player still has to court the person.
export function houseRecommendation(c) {
  if (c.age < D.PARENTHOOD_AGE || !nobleHouse(c)) return null;
  const rate = E.hasDragonConcord(c) ? D.HOUSE_MATCH_CHANCE.imperial : D.HOUSE_MATCH_CHANCE.noble;
  // Stable through save/load and opening a menu never consumes gameplay RNG.
  const year = new E.RNG(E.hashStr("match|" + c.name + "|" + c.age));
  if (year.random() >= rate) return null;
  const eligible = c.relationships.filter(n => E.effectiveRole(n) === "family" && kinUnionAllowed(c, n) && !courtshipBlock(c, n));
  return eligible.length ? year.choice(eligible) : null;
}
export function kinUnionGenome(c, npc, geno, rng) {
  const other = { ...npc.geno, imperialBlood: E.hasDragonConcord(npc) };
  return E.applyKinInheritance(E.playerGenome(c), other, geno, D.CLOSE_KIN.test(bloodKinOf(npc)), rng);
}
export const livingSpouses = c => c.relationships.filter(n => E.isCompanion(n) && n.married && n.alive);
export const childrenOf = c => c.relationships.filter(n => E.isChildOfPlayer(n) && n.alive);

// Take a courted companion as your wedded dao companion. Harems welcome.
export function marry(c, npc, rng) {
  if (kinAgeBlock(c, npc)) return [kinAgeBlock(c, npc)];
  if (isKinUnionKin(npc) && !E.isCompanion(npc)) return ["Begin a courtship before proposing marriage."];
  if (npc.married) return [`You and ${npc.name} are already wed.`];
  if (isKinUnionKin(npc)) npc.bloodKin = bloodKinOf(npc);
  E.linkWorldNpc(c, npc);
  npc.married = true;
  npc.kin = D.spouseLabel(npc);
  E.syncHousehold(c);
  if (c.nobility?.rank === 7 || npc.bloodKin) E.ensureEmpire(c);
  E.syncFamilyTree(c);
  npc.affinity = clampN(npc.affinity + 15, -100, 100);
  c.happiness = clampN(c.happiness + 18, 0, 100);
  c.karma += 1; c.reputation += 3;
  if (!c.titles.includes("Wed")) c.titles.push("Wed");
  const n = livingSpouses(c).length;
  if (n >= 3) { c.titles = c.titles.filter(t => !/^Harem of/.test(t)); c.titles.push(`Harem of ${n}`); }
  note(c, `Wed ${npc.name}${n > 1 ? ` (now ${n} dao companions)` : ""}.`);
  const others = n > 1 ? ` Your other ${n - 1} dao companion${n - 1 > 1 ? "s" : ""} look on — some glowing with joy, some with a flicker of jealousy.` : "";
  const out = [`✦ Beneath a silver full moon, you and ${npc.name} pledge to walk the long road to immortality together — bound as Dao Companions.${others}`];
  out.push(...E.checkVowIntegrity(c, "marry"));
  // The heavens are jealous of a love too deep; a great bond can invite a love
  // tribulation. Arms the Star-Crossed Love arc (only from Foundation up).
  if (c.realm >= 2 && E.armArc(c, "tragedy", rng, 0.25))
    out.push("As you pledge your hearts, a chill crosses the moon, and for an instant the whole world seems to hold its breath — as though something vast had taken notice of your happiness.");
  return out;
}

// Political proposals name a real adult from a friendly house. The invitation
// stores their stable ID, and is checked again when the player answers.
function canReceiveProposal(c) {
  return c.alive && c.age >= 18 && (c.nobility?.rank === 7 || E.isImperialHouse(c))
    && livingLovers(c).length < D.HAREM_CAP;
}
function eligibleMatch(c, n) {
  if (n?.clanKey && n.clanKey === c.clan?.houseKey) return false;
  const ties = c.clan?.rivalClans?.[n?.clanKey];
  if (!ties || ties.status === "feud" || ties.status === "marriage_pact" || ties.rel < 0 ||
      !n.alive || !(n.age >= 18) || n.demonic || n.married || n.courtOffice || n.familyId ||
      n.bloodKin || n.kin || n.imperialBlood || n.geno?.imperialBlood || !n.sex ||
      !["clan", "friend"].includes(E.effectiveRole(n)) || (n.affinity || 0) < 0) return false;
  if (n.bonds?.some(b => ["spouse", "lover"].includes(b.kind) && E.npcByNid(c, b.nid))) return false;
  return E.matchesOrientation(c, n);
}
export function pendingProposal(c) {
  const offer = c.marriageProposal;
  if (!offer || !canReceiveProposal(c) || c.age >= offer.expires) return null;
  const person = E.npcByNid(c, offer.nid);
  if (person?.clanKey !== offer.house || !eligibleMatch(c, person)) return null;
  return { person, house: D.RIVAL_CLAN_BY_KEY[offer.house], expires: offer.expires };
}
export function tickProposals(c, rng) {
  if (pendingProposal(c)) return [];
  if (c.marriageProposal) {
    delete c.marriageProposal;
    return ["The noble house has withdrawn its marriage proposal."];
  }
  if (!canReceiveProposal(c) || c.age < (c.nextProposalAge || 0)) return [];
  const pool = c.world.npcs.filter(n => eligibleMatch(c, n));
  if (!pool.length) return [];
  const n = rng.choice(pool);
  c.marriageProposal = { nid: n.nid, house: n.clanKey, expires: c.age + 3 };
  c.nextProposalAge = c.age + 5;
  return [D.RIVAL_CLAN_BY_KEY[n.clanKey].name + " proposes marriage to " + n.name +
    ". Review the proposal in People or Noble Houses before age " + c.marriageProposal.expires + "."];
}
export function answerProposal(c, nid, accept, rng) {
  const offer = pendingProposal(c);
  if (!offer || offer.person.nid !== nid) return ["This proposal is no longer open."];
  const { person, house } = offer;
  delete c.marriageProposal;
  if (!accept) return ["You respectfully decline the proposal from " + house.name + "."];
  const ties = c.clan.rivalClans[house.key];
  setBondRole(person, "companion");
  person.affinity = Math.max(55, person.affinity || 0);
  person.met = true;
  if (!c.relationships.includes(person)) c.relationships.push(person);
  const lines = marry(c, person, rng);
  ties.status = "marriage_pact";
  ties.spouseNid = person.nid;
  ties.rel = Math.min(100, ties.rel + 15);
  c.clan.standing += 18;
  const text = c.name + " wed " + person.name + ", sealing an alliance with " + house.name + ".";
  E.appendAnnal(c, { y: c.age, kind: "bond", glyph: "heart", text });
  return [...lines, text + " (+18 standing, +15 stones a year)"];
}

// Grown children who could carry on the bloodline if you die.
export const eligibleHeirs = c => c.relationships.filter(n => E.isChildOfPlayer(n) && n.alive && childAge(c, n) >= 16);

// Continue your bloodline: play on as a grown child, inheriting the family's
// estate, fortune and the sect your forebear founded. Distinct from rebirth —
// this is the next generation, not the same soul reborn.
function inheritRealm(c, old, child) {
  E.ensureEmpire(old);
  c.world = structuredClone(old.world);
  c.sectWorld = structuredClone(old.sectWorld || {});
  c.location = child.home ?? old.clan?.seatLoc ?? old.location;
  c.birthLocId = c.location;
  c.birthplace = World.currentLoc(c)?.name || old.birthplace;
  World.syncLocation(c);
  const w = c.world;
  // Historical entries keep their original dates. Timers that use the
  // playable character's age retain the same number of years remaining.
  const offset = c.age - old.age;
  for (const item of [...(w.gatherings || []), ...(w.bounties || []), ...(w.calamities || []), ...(w.starfalls || [])]) {
    for (const key of ["announceAge", "spawnedAge", "startAge", "endAge", "expiresAge", "lastHarvestAge"])
      if (Number.isFinite(item[key])) item[key] += offset;
  }
  if (w.assembly) {
    w.assembly.nextYear += offset;
    if (w.assembly.attendedYear != null) w.assembly.attendedYear += offset;
    w.assembly.pendingBracket = null;
  }
  if (child.nid != null) {
    w.npcs = w.npcs.filter(n => n.nid !== child.nid);
    for (const n of w.npcs) if (n.bonds) n.bonds = n.bonds.filter(b => b.nid !== child.nid);
  }
  // The previous player cannot continue to occupy a ministry as the new one.
  for (const [seat, id] of Object.entries(w.empire.offices))
    if (id === "player" || id === child.nid || (child.familyId && id === `fam:${child.familyId}`)) w.empire.offices[seat] = null;
}

export function succeedAsHeir(old, child, rng) {
  const surname = old.name.split(" ")[0];
  // The heir embodies their inherited genome (root, physique, looks); if an older
  // save lacks one, derive it now from the parent's bloodline.
  const geno = child.geno || E.inheritGenome(E.playerGenome(old), E.rollGenome(rng), rng);
  const opts = { rootKey: geno.rootKey, physiqueKey: geno.physiqueKey, appearanceKey: geno.appearanceKey };
  if (geno.destinyKey) opts.destinyKey = geno.destinyKey;
  opts.orientation = E.normalizeOrientation(old.orientation);   // the player's chosen preference carries on
  // An heir grew up in this household. A fresh background roll can give a
  // royal child a stranger's origin and trigger unrelated childhood events.
  opts.backgroundKey = old.nobility?.rank === 7 ? "imperial_heir"
    : old.nobility?.imperialBlood || geno.imperialBlood ? "royal"
    : old.nobility?.rank > 0 ? "noble" : old.ownSect ? "sect" : old.backgroundKey;
  const c = E.generateCharacter(rng, child.name, opts);
  c.birthGenome = structuredClone(geno);
  augment(c, rng, child.sex, true);
  c.age = Math.max(16, childAge(old, child));
  inheritRealm(c, old, child);
  // Layer the inherited attributes over the generated base (kept the higher of the two).
  for (const k of ["comprehension", "constitution", "soul", "luck", "charm"])
    c[k] = Math.min(160, Math.max(c[k], geno[k] || 0));
  // Genetic Potential lifts the heir's gifts a little further (up to +8 comprehension/soul).
  const potential = Number.isFinite(geno.potential) ? geno.potential : E.genomeQuality(geno);
  c.geneticPotential = potential;
  const potLift = Math.max(0, Math.round((potential - 40) / 7.5));
  if (potLift) { c.comprehension = Math.min(160, c.comprehension + potLift); c.soul = Math.min(160, c.soul + Math.round(potLift / 2)); }
  if (geno.inbred) {   // the cost of a kin union is borne by the heir as well
    c.inbred = true;
    for (const k of ["constitution", "soul"]) c[k] = Math.max(1, Math.round(c[k] * D.KIN_UNION_DEFECT_MULT));
  }
  c.awakened = true;                                   // a grown heir is long past the Awakening
  c.generation = (old.generation || 1) + 1;
  if (old.bloodline && Object.hasOwn(D.BLOODLINE_BY_KEY, old.bloodline.key) && (!geno.bloodlineKey || geno.bloodlineKey === old.bloodline.key)) {
    const purity = clampN(Math.floor((old.bloodline.purity || 0) * (geno.consanguine ? D.KIN_UNION_PURITY_KEEP : 0.6)), 0, 100);
    c.bloodline = { key: old.bloodline.key, rank: 1 + Math.floor(purity / 25), purity };
  } else if (geno.bloodlineKey && Object.hasOwn(D.BLOODLINE_BY_KEY, geno.bloodlineKey)) {
    // The bloodline the child inherited at conception (perhaps from the other parent).
    const purity = clampN(15 + Math.round(potential / 5), 0, 100);
    c.bloodline = { key: geno.bloodlineKey, rank: 1 + Math.floor(purity / 25), purity };
  }
  // Nobility passes down the line: the peerage, imperial blood and a share of favour.
  {
    const on = old.nobility ? E.ensureNobility(old) : null;
    const nb = E.ensureNobility(c);
    if (on) {
      nb.rank = on.rank;
      nb.imperialBlood = !!(on.imperialBlood || geno.imperialBlood);
      nb.formerNoble = !!on.formerNoble || (on.rank === 0 && !!on.formerNoble);
      nb.courtFavor = Math.round((on.courtFavor || 0) * 0.6);
      nb.mandate = Math.round((on.mandate || 0) * 0.7);
      nb.taxMode = on.taxMode || "standard";
      nb.fiefLocId = null;
    } else if (geno.imperialBlood) nb.imperialBlood = true;
    E.ensureNobility(c);
  }
  c.birthSynergies = D.evaluateBirthSynergies(c);
  c.birthGrade = D.computeBirthGrade(c).key;
  c.era = old.era; c.eraYears = old.eraYears;          // the same world the forebear knew
  // Inherit the estate in place, along with a share of the fortune.
  c.abode = old.abode || 0;
  if (c.abode > 0) { c.abodeLocation = old.abodeLocation ?? c.location; c.abodeRegion = old.abodeRegion ?? c.region; } else { c.abodeLocation = null; c.abodeRegion = null; }
  if (old.ownSect) {
    c.ownSect = structuredClone(old.ownSect);
    c.sectTreaties = { ...old.sectTreaties };
    c.lineageTenet = old.lineageTenet ?? null;
    if (Number.isFinite(c.ownSect.threat?.since)) c.ownSect.threat.since += c.age - old.age;
    c.ownSect.founded = c.age - (old.age - (old.ownSect.founded ?? old.age));
    World.setControlSect(World.locById(c, c.abodeLocation ?? c.location), "own");
  }
  if (old.clan) {
    const oc = E.ensureClan(old);
    const seat = World.locById(c, oc.seatLoc) || World.currentLoc(c);
    const tablets = (oc.ancestralTablets || []).slice(-7);
    tablets.push({ name: old.name, title: old.titles?.[0] || E.realmLabel(old), realm: old.realm || 0, generation: old.generation || 1 });
    if (old.origin) c.origin = { ...structuredClone(old.origin), generation:old.origin.generation+1 };
    c.clan = {
      name: oc.name, houseKey:oc.houseKey, territory:oc.territory?.slice(),
      seatLoc: seat?.id ?? c.location,
      standing: Math.round((oc.standing || 0) * 0.85),
      wealth: Math.round((oc.wealth || 0) * 0.70),
      hallTier: oc.hallTier || 0,
      manuals: (oc.manuals || []).slice(),
      methods: (oc.methods || []).slice(), ancestralMethod: oc.ancestralMethod,
      vaultSeq: oc.vaultSeq,
      vault: structuredClone(oc.vault || []),
      ancestralTablets: tablets,
      kinsmen: structuredClone(oc.kinsmen || []).filter(k => k.alive).map(k => ({ ...k, lastNurturedAge: -99 })),
      rivalClans: structuredClone(oc.rivalClans || {}),
      crisis: oc.crisis ? { ...oc.crisis, spawnedAge: c.age } : null,
      lastAided: null,
      lastWorshipAge: -99,
      lastAwakeningAge: -99,
      lastDrawAge: -99,
      lastDuelAge: -99,
      memberRank: 4,                                     // the heir takes up the headship
      contribution: Math.max(Math.round((oc.contribution || 0) * 0.5), D.CLAN_RANKS[4].minContrib),
    };
    E.ensureClan(c);
    // Heir learns up to 2 clan manuals enshrined in the ancestral scripture pavilion
    let learned = 0;
    for (const tk of c.clan.manuals) {
      if (learned >= 2) break;
      if (D.TECHNIQUES[tk] && !c.techniques.includes(tk)) { c.techniques.push(tk); learned++; }
    }
  }
  c.spiritStones += Math.floor((old.spiritStones || 0) * 0.6);
  c.herbs += Math.floor((old.herbs || 0) * 0.5);
  c.pills += old.pills || 0;
  // The heir inherits the parent's equipped loadout, refinement and custom artifact definitions intact.
  E.ensureEquipment(old); E.ensureEquipment(c);
  for (const key of E.equippedKeys(old)) {
    const customRec = (old.customArtifacts || []).find(a => (a?.key ?? a?.[0]) === key);
    if (customRec && !(c.customArtifacts || []).some(a => (a?.key ?? a?.[0]) === key)) {
      (c.customArtifacts ||= []).push(structuredClone(customRec));
    }
    if (!c.artifacts.includes(key)) c.artifacts.push(key);
    const meta = E.artifactMeta(c, key);
    const slot = meta ? meta[2] : D.artifactSlot(key);
    if (slot) c.equipment[slot] = key;
    if (old.refinement && old.refinement[key]) c.refinement[key] = old.refinement[key];
  }
  E.ensureEquipment(c);
  c.reputation += Math.floor((old.reputation || 0) * 0.3) + 5;
  c.comprehension = Math.min(160, c.comprehension + Math.min(20, old.realm * 2));   // inherited insight
  // The family's breathing methods (功法) pass down the line: the forebear's own
  // scriptures and the clan's ancestral method. Inherited before the heir's youth
  // is simulated, so the heir has truly been circulating them since childhood.
  {
    const famMethods = [...(old.cultivationMethods || []), ...(old.clan ? [old.clan.ancestralMethod, ...(old.clan.methods || [])] : []), child?.methodKey].filter(Boolean);
    E.inheritCultivationMethods(c, famMethods, child?.methodKey || old.activeMethod, [old, child].filter(Boolean));   // the method you imparted to them is the one they breathe
  }
  // An awakened child already lived those years. Only legacy records without
  // a cultivation history need an estimate of their progress.
  if (child._awakened && Number.isInteger(child.realm)) {
    c.realm = child.realm;
    c.stage = child.stage || 0;
    c.qi = Math.min(0.99, child.cultProgress || 0) * E.qiToNext(c);
    c.bodyRealm = child.bodyRealm || 0;
    c.temper = Math.max(child.bodyExp || 0, D.bodyRealmAt(c.bodyRealm)[2]);
    c.techniques = [...new Set([...c.techniques, ...(child.techniques || [])])];
  }
  const years = child._awakened && Number.isInteger(child.realm) ? 0 : Math.min(Math.max(0, c.age - 6), 200);
  for (let y = 0; y < years; y++) {
    c.qi += E.cultivationSpeed(c) * rng.uniform(0.85, 1.15);
    while (c.qi >= E.qiToNext(c)) {
      if (c.stage < E.realmStages(c) - 1) { c.qi -= E.qiToNext(c); c.stage += 1; }
      else if (c.realm < D.REALMS.length - 1) { c.qi -= E.qiToNext(c); c.realm += 1; c.stage = 0; }
      else { c.qi = E.qiToNext(c) * 0.5; break; }
    }
    E.temperBody(c, rng, 0.5);
  }
  // Keep the old pedigree and move the point of view to the heir.
  // Older callers can supply an heir record independently of the relationship list.
  const heirRecord = E.isChildOfPlayer(child)
    ? child : { ...child, kin: child.sex === "female" ? "Daughter" : "Son" };
  const tree = E.syncFamilyTree(old, heirRecord);
  const heirNode = tree.nodes.find(n => n.id === heirRecord.familyId);
  c.familyTree = structuredClone(tree);
  c.familyId = heirNode.id;
  for (const node of c.familyTree.nodes) {
    node.generation -= heirNode.generation;
    node.isPlayer = false;
    if (node.id === old.familyId) {
      node.alive = false;
      node.kin = "Honoured Ancestor";
    }
  }
  const bornOffset = old.age - c.age;
  const parentIds = [heirNode.fatherId, heirNode.motherId];
  c.relationships = old.relationships.filter(n => n !== child && n.familyId).map(n => {
    const kin = structuredClone(n);
    if (kin.clanRole && !kin.married) {
      kin.lastNurturedAge = -99;
      if (kin.bloodKin) {
        kin.bloodKin = kin.kin = ({ "Uncle":"Great-uncle", "Aunt by marriage":"Great-aunt by marriage", "Cousin":"First cousin once removed" })[kin.bloodKin] || "Extended family";
      }
      return kin;
    }
    kin.married = false;
    delete kin.bloodKin;
    delete kin.householdOrigin;
    if (kin.beforeCourt) kin.beforeCourt.role = "family";
    else kin.role = "family";
    const node = c.familyTree.nodes.find(entry => entry.id === n.familyId);
    if (kin.familySpouseId === heirNode.id) {
      delete kin.familySpouseId;
      setBondRole(kin, "companion");
      kin.married = true;
      kin.kin = D.spouseLabel(kin);
    } else if (parentIds.includes(kin.familyId)) kin.kin = kin.sex === "female" ? "Mother" : "Father";
    else if (heirNode.childIds.includes(kin.familyId)) kin.kin = kin.sex === "female" ? "Daughter" : "Son";
    else if ([node.fatherId, node.motherId].includes(old.familyId)) kin.kin = kin.sex === "female" ? "Sister" : "Brother";
    else if ([node.fatherId, node.motherId].some(id => heirNode.childIds.includes(id))) kin.kin = kin.sex === "female" ? "Granddaughter" : "Grandson";
    else kin.kin = node.generation <= -2 ? "Ancestor" : "Relative";
    if (kin.born != null) kin.born -= bornOffset;
    return kin;
  });
  c.relationships.push({
    familyId: old.familyId, name: old.name, sex: old.sex, role: "family",
    kin: "Honoured Ancestor", affinity: 85, alive: false, ascended: !!old.ascended, power: 0, realm: old.realm,
    bodyRealm: old.bodyRealm, nobilityRank: old.nobility?.rank, imperialBlood: old.nobility?.imperialBlood,
    clanRank: old.clan?.memberRank, title: old.titles?.[0],
  });
  E.syncUnifiedNpcs(c);
  const empire = old.world.empire;
  if (empire) {
    if (c.world.empire.sitting?.id === "player")
      E.endImperialReign(old, c.world.empire, old.ascended ? "ascension" : old.alive ? "abdication" : "death");
    // The household is keyed to the old line's records: rebuild it for the heir.
    // A widowed consort of the departed Sovereign is the heir's parent, now Dowager.
    const oldHousehold = empire.household || {};
    const household = c.world.empire.household = { consort: null, dowagers: [], retired: [], children: [], parentsOfThrone: [] };
    delete c.world.empire.heirDesignation;
    // Living retirees and dowagers who carry into the heir's family keep their standing.
    const carry = (keys, into) => {
      for (const key of keys || []) {
        const person = E.imperialPersonByKey(old, key);
        const kin = person?.familyId && c.relationships.find(n => n.alive && n.familyId === person.familyId);
        if (kin) into.push(`fam:${kin.familyId}`);
      }
    };
    carry(oldHousehold.retired, household.retired);
    carry(oldHousehold.dowagers, household.dowagers);
    if (old.nobility?.rank === 7) {
      const widow = c.relationships.find(n => n.alive && ["Mother", "Father"].includes(n.kin) && n.familyId !== old.familyId);
      const key = widow && E.imperialKey(c, widow);
      if (key != null) c.world.empire.household.dowagers.push(key);
    }
    E.ensureEmpire(c);
  }
  E.syncFamilyTree(c);
  E.recomputeMaxAge(c); E.recomputeMaxHp(c);
  note(c, `Took up the legacy of ${old.name} as the ${ordinal(c.generation)} generation of the ${surname} line.`);
  if (c.ownSect) note(c, `Inherited leadership of the ${c.ownSect.name}.`);
  return c;
}
const ordinal = n => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// Try for a child with a wedded spouse; bears them into your line.
export function tryForChild(c, npc, rng) {
  if (kinAgeBlock(c, npc)) return [kinAgeBlock(c, npc)];
  if (isKinUnionKin(npc) && !npc.married) return ["This requires a marriage."];
  if (childrenOf(c).length >= 10) return ["Your line is already vast — ten children is legacy enough for any cultivator."];
  if (c.age < D.ageMin("child")) return ["You are not yet of an age to raise children."];
  if (rng.random() < 0.55 + c.luck / 400) {
    const son = rng.random() < 0.5;
    const child = meetPerson(c, rng, "family", { kin: son ? "Son" : "Daughter", affinity: 70, born: c.age, coParent: npc });
    npc.affinity = clampN(npc.affinity + 6, -100, 100);
    c.happiness = clampN(c.happiness + 12, 0, 100);
    const birth = `You and ${npc.name} welcome a ${son ? "son" : "daughter"} — ${child.name}.`;
    note(c, birth);
    return [`✦ ${birth} A new spark of your bloodline enters the world.`];
  }
  c.happiness = clampN(c.happiness + 3, 0, 100);
  return [`A tender season with ${npc.name}, though no child comes of it just yet.`];
}

function recordChild(c, child) {
  if (child.geno?.imperialBlood) E.setNpcSurname(child, c.world?.imperialSurname || c.name.split(" ")[0]);
  E.syncFamilyTree(c);
}

function recordGrandchild(c, rng) {
  const parent = childrenOf(c).find(n => n.alive && childAge(c, n) >= 18);
  if (!parent) return;
  E.syncFamilyTree(c);
  let co = c.relationships.find(n=>n.alive && n.familySpouseId===parent.familyId);
  if (!co) {
    co = mkNpc("family", E.freshNpcName(c,rng), 45);
    Object.assign(co,{sex:parent.sex === "female" ? "male" : "female",familySpouseId:parent.familyId,
      kin:parent.sex === "female" ? "Son-in-law" : "Daughter-in-law", home:parent.home ?? c.location});
    E.ensureNpcProfile(co,rng,{realm:0,age:Math.max(18,childAge(c,parent)+rng.randint(-3,3))});
    c.relationships.push(co);
    E.syncFamilyTree(c);
  }
  parent.geno ??= E.rollGenome(rng);
  const sex = rng.random() < 0.5 ? "female" : "male";
  const n = mkNpc("family", E.freshKinName(c, rng, parent.name.split(" ")[0]), 65);
  Object.assign(n, {
    kin: sex === "female" ? "Granddaughter" : "Grandson", sex, born: c.age,
    familyParentId: parent.familyId, coParentFamilyId:co.familyId, parent: parent.name,
    inheritanceSeed: rng.s >>> 0, geno: E.inheritGenome(parent.geno, co.geno, rng),
  });
  c.relationships.push(n);
  recordChild(c, n);
}

function makeApi(c, rng) {
  return {
    happy: n => { c.happiness = clampN((c.happiness || 0) + n, 0, 100); },
    heal: n => { c.health = clampN((c.health || 0) + n, 0, 100); },
    wound: frac => { c.hp = Math.max(1, c.hp - c.maxHp * clampN(frac, 0, 1)); },
    stones: n => { c.spiritStones = Math.max(0, c.spiritStones + n); },
    herbs: n => { c.herbs = Math.max(0, c.herbs + n); },
    karma: n => { c.karma += n; E.meritTier(c); },
    qi: frac => { if (!E.canCultivateQi(c).ok) return; c.qi += E.qiToNext(c) * frac; advanceStages(c); },   // no breathing method, no qi
    note: t => note(c, t),
    power: () => E.power(c),
    fight: (enemy, opponent) => {
      const msgs = E.fight(c, rng, enemy, opponent);
      // Every event battle is kept in the player's battle records (World Codex · 战纪).
      const foe = enemy?.[0] || /A (.+?) bars your path/.exec(msgs[0] || "")?.[1] || "a foe";
      WC.recordBattle(c, { opponent: foe, outcome: WC.battleOutcomeOf(msgs), kind: "encounter", realm: opponent?.realm ?? null, nid: opponent?.nid ?? null });
      return msgs;
    },
    giveArtifact: grade => E.acquireArtifact(c, E.randomArtifact(c, rng, grade)),
    learnTech: () => learnRandomTech(c, rng),
    meet: (role, opts) => meetPerson(c, rng, role, opts),
    // Kin lookups are case-insensitive: kin labels are stored capitalized
    // ("Father"), while event code naturally writes kinAdjust("father", …).
    kin: label => { const l = String(label).toLowerCase(); return c.relationships.find(n => n.kin && n.kin.toLowerCase() === l && n.alive) || null; },
    kinAdjust: (label, d) => { const l = String(label).toLowerCase(); const n = c.relationships.find(x => x.kin && x.kin.toLowerCase() === l && x.alive); if (n) n.affinity = clampN(n.affinity + d, -100, 100); },
    makeNemesis: grudge => makeNemesis(c, rng, grudge),
    nemesis: () => getNemesis(c),
    marry: npc => marry(c, npc, rng),
    spouses: () => livingSpouses(c),
    lovers: () => livingLovers(c),
  };
}

/* --------------------------- the awakening ------------------------------- */
const AWAKEN_SETTING = {
  imperial_heir: "Within the Immortal Dynasty Citadel, the Grand Preceptor rests a dragon-carved testing-jade on your palm before the ancestral tablets.",
  beggar:    "At the city's public testing-pillar, a bored sect clerk presses a cold jade stone to your grubby palm.",
  temple:    "Before the monastery's bronze incense-burner, the old abbot lays a cool jade testing-stone against your palm.",
  slave:     "In your master's outer courtyard, the steward tests the household's bond-children one by one with a cold jade stone.",
  royal:     "In the Imperial Ancestral Hall, the Grand Preceptor sets a dragon-carved testing-jade upon your palm before the assembled court.",
  noble:     "Beneath the clan's ancestral tablets, the First Elder presses a luminous testing-stone to your palm while your kinsmen hold their breath.",
  sect:      "At the sect's Spirit-Testing Terrace, a grey-robed elder lays the cold jade stone against your palm.",
  demon:     "In a torchlit crimson hall, a dark-robed elder cuts a drop of blood onto the obsidian testing-stone and watches what answers.",
  hermit:    "On a cloud-wrapped ledge, your silent guardian places a weathered river-jade against your wrist and listens to your meridians.",
  fallen:    "In the crumbling ancestral hall of your diminished house, your elders bring out the clan's last cracked testing-jade.",
  corsair:   "On the rolling deck of the flagship, a one-eyed sea-cultivator presses a salt-crusted spirit jade to your palm.",
  nomad:     "Beneath the wide steppe sky, a visiting shaman lifts a sky-blue testing-stone against your brow while the horse-clans gather.",
  physician: "In the herb-scented courtyard, a travelling Daoist checks your meridians with a clear jade testing-stone.",
};

// Awakening narration and the world's reaction scale with the root's *actual*
// birth rarity (D.rootRarity, from the generator's weights) — a one-in-half-a-
// million root must not be greeted like a one-in-ten-thousand one.
//   happy / fame / kin (parents' affinity) / family (all living kin) / clan
//   standing; `recruit` sends a sect envoy with a Jade Recommendation Token
//   (the existing scout pipeline); `court` adds Imperial Court favour to a
//   character already in the peerage.
export const AWAKEN_BY_BAND = {
  prodigy: {
    glow: d => `The stone flares with a single, flawless colour: ${d}! A pure root — perhaps one child in a few hundred is born with one. The elders lean forward; here is a clan's pride.`,
    happy: 14, fame: 8, kin: 8, family: 0, clan: 4, recruit: false, court: 0,
    after: "Your family will speak of this day for years.",
  },
  generation: {
    glow: d => `The stone BLAZES like a captured sun: ${d}!! Gasps ripple through the crowd. A child of destiny, born once in a generation.`,
    happy: 20, fame: 15, kin: 10, family: 4, clan: 8, recruit: true, court: 0,
    after: "Word of this day will travel far — sect recruiters will not wait for you to come to them.",
  },
  era: {
    glow: d => `The testing-jade goes utterly silent — then the air around it folds inward like a held breath: ${d}!!! The examining elder's hands shake. Such a root is seen perhaps once in a century; there are sects that have never recorded one.`,
    happy: 24, fame: 25, kin: 14, family: 8, clan: 14, recruit: true, court: 5,
    after: "Before the month is out, envoys from several great sects are climbing the road to your door.",
  },
  myth: {
    glow: d => `The testing-jade CRACKS from end to end, and the heavens answer: ${d}!!! This is no talent of a generation or a century — it is a root of myth, recorded perhaps once in ten thousand years. The elder who held the stone kneels without knowing why.`,
    happy: 28, fame: 40, kin: 18, family: 12, clan: 24, recruit: true, court: 12,
    after: "The tale outruns every horse: great sects dispatch their elders in person, rival clans recount the annals, and the Imperial Court's star-readers enter your name in the dynastic records.",
  },
};
// A line of root-specific portent on top of the band's narration.
const AWAKEN_ROOT_SIGN = {
  heavenly_jade: "Every colour of the elements wheels through the cracked jade, crowned by a pure white radiance — the Light that answers only a Heavenly Jade Root.",
  chaos: "The colours of the five elements bleed into one another and vanish into a grey, devouring swirl — Chaos, which swallows all things.",
  voidroot: "For a heartbeat the stone seems to weigh nothing at all, as if it rests on the emptiness beneath the world.",
  thunderroot: "Thunder rolls out of a cloudless sky, and the stone crackles with violet arcs.",
  iceroot: "Frost blooms across the jade and the onlookers' breath turns to mist.",
  swordroot: "A thin, keening ring rises from the stone, like a blade drawn slowly from its sheath.",
  variant: "The glow takes a colour that belongs to none of the five elements.",
};
// The great sect most eager for this root: matching element first, then prestige.
// Only sects whose gates open at Body Tempering, so the envoy's follow-up can enrol you.
function recruitingSect(c) {
  const els = c.root?.elements || [];
  const pool = E.activeSects(c).filter(s => s[2] !== "demonic" && s[5] <= 1);
  return pool.slice().sort((a, b) => (els.includes(b[3]) - els.includes(a[3])) || (b[6] - a[6]) || (b[4] - a[4]))[0];
}

function awakeningInstance(c, A) {
  c.awakened = true;
  if (!c.firedEvents.includes("awakening")) c.firedEvents.push("awakening");
  const tier = D.ROOT_TIER[c.root.key] || 0;
  const lines = [
    `The Spiritual Root Awakening (测灵根), age ${c.age}.`,
    AWAKEN_SETTING[c.backgroundKey] || "An elder presses a cold jade testing-stone to your palm.",
  ];
  if (c.root.key === "none") {
    lines.push(`The stone stays dull and grey. You have no spiritual root — the gate of qi is shut to you.`);
    A.happy(-20); A.kinAdjust("father", -6); A.kinAdjust("mother", -4);
    if ((c.birthSynergies || []).includes("body_sovereign")) {
      lines.push("Yet as the stone chills, your bones hum like tempered bronze — an elder gasps in awe: a Heaven-Defying Body Sovereign!");
      A.happy(12); c.reputation += 6;
    } else {
      lines.push("The road of the body still lies open. Temper your mortal flesh until iron yields and immortals take notice. (Open the Cultivate tab.)");
    }
  } else if (tier <= 1) {
    lines.push(`A faint, muddy glow: ${c.root.display}. A humble root, with a narrow door onto the endless road.`);
    A.happy(-4);
  } else if (tier <= 3) {
    lines.push(`The stone shines clean and bright: ${c.root.display}! A genuine talent. Murmurs ripple through the onlookers.`);
    A.happy(10); c.reputation += 4; A.kinAdjust("father", 6); A.kinAdjust("mother", 6);
  } else {
    const rarity = D.rootRarity(c.root.key);
    const band = AWAKEN_BY_BAND[rarity.band?.key] || AWAKEN_BY_BAND.generation;
    lines.push(band.glow(c.root.display));
    if (AWAKEN_ROOT_SIGN[c.root.key]) lines.push(AWAKEN_ROOT_SIGN[c.root.key]);
    A.happy(band.happy); c.reputation += band.fame; A.kinAdjust("father", band.kin); A.kinAdjust("mother", band.kin);
    if (band.family) {
      for (const n of c.relationships || []) {
        if (n.alive && n.role === "family" && n.kin !== "Father" && n.kin !== "Mother") n.affinity = clampN((n.affinity || 0) + band.family, -100, 100);
      }
    }
    if (band.clan) {
      const clan = E.ensureClan(c);
      if (clan) {
        clan.standing = (clan.standing || 0) + band.clan;
        lines.push(`The ${clan.name} elders enter your name in the clan register with honour (+${band.clan} clan standing).`);
      }
    }
    lines.push(band.after);
    const sect = band.recruit && !c.sectKey && !c.ownSect ? recruitingSect(c) : null;
    if (sect) {
      c._scouted = true;
      c._scoutedSect = sect[0];
      c.inventory = c.inventory || [];
      if (!c.inventory.includes("Jade Recommendation Token")) c.inventory.push("Jade Recommendation Token");
      if (!c.firedEvents.includes("scout_visit")) c.firedEvents.push("scout_visit");   // the recruiter has already come
      lines.push(`An envoy of the ${sect[1].split(" (")[0]} arrives before the incense burns down and presses a Jade Recommendation Token into your hand: "When you reach ${D.REALMS[Math.max(1, sect[5])][0]}, our gates are open to you."`);
    }
    if (band.court && c.nobility && (c.nobility.rank || 0) >= 1) {
      c.nobility.courtFavor = clampN((c.nobility.courtFavor || 0) + band.court, 0, 200);
      lines.push(`The Imperial Court marks the omen: +${band.court} court favour.`);
    }
  }
  // A root draws no qi without a breathing method (功法).
  if (c.root.key !== "none") {
    E.ensureCultivationMethods(c);
    const gate = E.canCultivateQi(c), am = E.methodOf(c.activeMethod);
    if (gate.ok && am) lines.push(`📜 The breathing method your elders drilled into you — the ${am.name} (${am.cn}) — finally comes alive: ${gate.compat.label} with your root.`);
    else lines.push("📜 But a root alone draws no qi: you know no breathing method (功法). Seek one — join a sect, buy a manual at a market, ask a master, or plunder a ruin. Until then only body cultivation will advance you.");
  }
  const natal = D.CONSTELLATION_BY_KEY?.[c.natalConstellation];
  if (natal) lines.push(`Overhead, your natal star — ${natal.name} (${natal.cn}) — glimmers faintly through the daylight clouds.`);
  const topDest = (c.destinies || []).map(k => D.DESTINY_BY_KEY[k]).filter(Boolean)
    .sort((a, b) => (D.DESTINY_TIERS[b.tier]?.score || 0) - (D.DESTINY_TIERS[a.tier]?.score || 0))[0];
  if (topDest) lines.push(`✦ Your innate destiny stirs: ${topDest.name} (${topDest.cn}) — ${topDest.blurb}`);
  if (!c.bloodline && c.latentBloodline && Object.hasOwn(D.BLOODLINE_BY_KEY, c.latentBloodline)) {
    c.bloodline = { key: c.latentBloodline, rank: 1, purity: 20 };
    c.birthSynergies = D.evaluateBirthSynergies(c);
    c.birthGrade = D.computeBirthGrade(c).key;
    E.recomputeMaxHp(c);
  }
  if (c.bloodline && D.BLOODLINE_BY_KEY[c.bloodline.key]) {
    const bl = D.BLOODLINE_BY_KEY[c.bloodline.key];
    lines.push(`✦ Ancient blood answers the testing jade — ${bl.name} (${bl.cn}) pulses awake in your marrow!`);
  }
  if ((c.birthSynergies || []).length) {
    const synNames = c.birthSynergies.map(k => D.BIRTH_SYNERGY_BY_KEY[k]).filter(Boolean).map(s => `${s.name} (${s.cn})`).join(" · ");
    if (synNames) lines.push(`✦ Birth Resonance awakened: ${synNames}!`);
  }
  return { id: "awakening", auto: true, text: lines, milestone: true };
}

/* -------------------- a child's own Awakening (age 6) --------------------- */
// Your child sits the testing-stone: their inherited root, physique, Genetic
// Potential and bloodline traits are revealed, and their own cultivation begins.
export function awakenChild(c, k, rng) {
  if (!k || !k.alive || k._awakened) return [];
  if (!k.geno) k.geno = E.inheritGenome(E.playerGenome(c), E.rollGenome(rng), rng);
  const g = k.geno;
  if (!Number.isFinite(g.potential)) g.potential = E.genomeQuality(g);
  k._awakened = true;
  k.physiqueKey = g.physiqueKey || "ordinary";
  k.methodKey ??= null;
  E.rollNpcBirthTraits(k, rng);
  E.ensureNpcProfile(k, rng, { realm: 0, stage: 0, age: childAge(c, k) });
  const coParent = c.relationships.find(p => p?.familyId && p.familyId === k.coParentFamilyId) || null;
  const taught = E.teachHouseMethod(c, k, coParent);
  k.power = Math.max(k.power || 0, E.npcPower(k));
  const root = D.ROOT_TYPES.find(r => r[0] === g.rootKey);
  const tier = D.ROOT_TIER[g.rootKey] || 0;
  const phys = D.PHYSIQUES.find(p => p[0] === g.physiqueKey);
  const traits = E.inheritedTraits(g).filter(t => t !== root?.[1] && t !== phys?.[1]);
  const lines = [`✦ ${k.name}'s Awakening (测灵根), age ${childAge(c, k)}: the family gathers as the testing-stone is pressed to a small palm.`];
  if (g.rootKey === "none") {
    lines.push(D.BODY_PHYSIQUES.includes(g.physiqueKey)
      ? `The stone stays grey — no spiritual root — yet ${k.name}'s bones ring like bronze: a ${phys?.[1] || "tempered"} body. The road of the flesh lies open.`
      : `The stone stays dull and grey: ${k.name} has no spiritual root. You resolve to love them no less.`);
    c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) - 3));
  } else {
    const band = D.rootRarity(g.rootKey).band;
    const rare = band && band.key !== "common" && band.key !== "prodigy";
    lines.push(`${tier >= 4 ? "The stone BLAZES" : tier >= 2 ? "The stone shines clean and bright" : "A faint glow answers"}: ${root ? root[1] : "a spiritual root"}${rare ? ` — ${band.phrase}!` : "."}`);
    c.happiness = Math.max(0, Math.min(100, (c.happiness || 50) + (tier >= 4 ? 15 : tier >= 2 ? 8 : 2)));
    if (tier >= 4) c.reputation += ({ myth: 20, era: 12, generation: 8 })[band?.key] || 4;
  }
  if (phys && g.physiqueKey !== "ordinary" && g.rootKey !== "none") lines.push(`Physique: ${phys[1]}.`);
  lines.push(`Genetic Potential: ${g.potential}/100 — ${D.geneticPotentialLabel(g.potential)}.`);
  if (taught) { const m = E.methodOf(taught); lines.push(`The house begins ${k.name}'s instruction in the ${m.name} (${m.cn}).`); }
  if (traits.length) lines.push(`Inherited from your line: ${traits.join(", ")}.`);
  k.affinity = Math.min(100, (k.affinity || 0) + 6);
  note(c, `${k.name} awakened: ${root ? root[1] : "no root"}, potential ${g.potential}.`);
  return lines;
}

/* ------------------------------ age up ----------------------------------- */
export function ageUp(c, rng) {
  if (!c.alive) return { events: [] };
  WC.ensurePhase7State(c);
  const A = makeApi(c, rng);
  c.age += 1;
  const events = [];
  const worldEvent = (id, lines) => {
    if (lines.length) events.push({ id: id + "_" + c.age, auto: true, text: lines });
  };
  E.syncUnifiedNpcs(c);
  E.tickEmpire(c);
  if (c.ascended) c.heavenlySuppression = clampN((c.heavenlySuppression || 0) + 2, 0, 100);
  E.tickGeography(c, rng);
  const clanLines = E.tickClan(c, rng);
  if (clanLines?.length) events.push({ id: "clan_tick_" + c.age, auto: true, text: clanLines });
  worldEvent("fief", E.tickNobility(c));
  worldEvent("celestial", E.tickCelestialYear(c, rng));
  if (c.age > 0 && E.isNatalStarActive(c)) {
    const natal = D.CONSTELLATION_BY_KEY[c.natalConstellation];
    if (natal) {
      events.push({
        id: "natal_resonance_" + c.age, auto: true, milestone: true,
        text: [`✦ Natal Star Resonance (本命星辉)! ${natal.name} (${natal.cn}) reigns in the firmament this year — your cultivation, breakthroughs, Dao insight, crafting, and combat surge under your birth star!`],
      });
    }
  }
  worldEvent("soul_avatar", E.tickSoulAvatar(c, rng).messages);
  worldEvent("territory", E.tickTerritoryTribute(c).messages);

  // The world turns: an era runs its course and gives way to the next.
  c.eraYears = (c.eraYears == null ? 30 : c.eraYears) - 1;
  if (c.eraYears <= 0) {
    const opts = D.ERAS.filter(e => e[0] !== c.era);
    const next = opts[Math.floor(rng.random() * opts.length)];
    c.era = next[0]; c.eraYears = 25 + Math.floor(rng.random() * 30);
    events.push({ id: "era_" + c.era, auto: true, milestone: true, text: [`☷ The age turns: the realm enters the ${next[1]} (${next[2]}). ${next[3]}`] });
  }

  // A full natural year of background cultivation, once your root has awakened.
  // This (scaled by your spiritual root) is the main driver of progress, so
  // lifespan stays the binding constraint and talent decides how far you climb.
  if (c.awakened && c.root) {
    const gain = E.cultivationSpeed(c) * rng.uniform(0.85, 1.15);
    c.qi += gain;
    advanceStages(c);
    if (c.sectKey) c.spiritStones += D.SECT_RANKS[c.sectRank][4];
    if (c.hp < c.maxHp) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.5);
  }

  // Your cave abode yields herbs and stones — scaled by its region's wildness,
  // its resident disciples (who tend the fields) and a foraging spirit beast.
  abodeYearly(c, rng, events);
  worldEvent("spirit_insects", E.tickSpiritInsects(c, rng).messages);
  worldEvent("garden", E.tickGarden(c));
  if (c.activeBrew && c.age >= c.activeBrew.untilAge) c.activeBrew = null;

  // A sect you founded gathers members and prestige, spreads your name, and pays
  // you a stipend from its treasury (its seat is your abode).
  sectYearly(c, rng, events);
  // Parents of means pay a minor's allowance and cultivation stipend, and a great
  // house keeps tutors for its children.
  worldEvent("family_stipend", familyYearly(c));

  // A body tempers slowly just by living a hard cultivator's life — and for the
  // rootless, this quiet hardening is the whole of their climb.
  if (c.alive) for (const m of E.temperBody(c, rng, 0.5)) if (m[0] === "⛰") events.push({ id: "bodyup", auto: true, milestone: true, text: [m] });

  // The world lives, climbs and dies alongside you: friends, rivals, spouses,
  // masters, disciples and your own children each advance their own cultivation
  // (capped by their talent) and age toward their own lifespan.
  let worldUp = null;
  for (const npc of c.relationships) {
    if (!npc.alive || npc.role === "nemesis") continue;
    if (!npc.recruited && c.clan?.kinsmen.includes(npc)) continue; // already aged and trained by tickClan
    const isKid = (npc.born != null && npc.role === "family") || ["Son", "Daughter", "Grandson", "Granddaughter"].includes(E.familyRelation(npc));
    if (!isKid && npc._awakened === false && (npc.parentNids?.length || ["Brother","Sister"].includes(E.familyRelation(npc)))) {
      npc.age=(npc.age||0)+1;
      if (npc.age>=D.AWAKENING_AGE) E.awakenWorldNpc(c, npc, rng);
      continue;
    }
    if (isKid && !npc._awakened) {
      if (childAge(c, npc) >= D.AWAKENING_AGE) {
        const lines = awakenChild(c, npc, rng);
        if (lines.length) events.push({ id: `child_awaken_${npc.name}_${c.age}`, auto: true, milestone: (npc.geno?.potential || 0) >= 65, text: lines });
      }
      continue;
    }
    if (npc.realm == null) { if (isKid) E.ensureNpcProfile(npc, rng, { realm: 0 }); else continue; }
    // The house keeps teaching its children: a first method, and better ones as
    // they grow into them (the Imperial canon from its own realm, a clan scripture).
    if (isKid && npc._awakened) {
      const before = npc.methodKey;
      const taught = E.teachHouseMethod(c, npc, c.relationships.find(p => p?.familyId && p.familyId === npc.coParentFamilyId) || null);
      if (taught && before) note(c, `${npc.name} took up the ${E.methodOf(taught).name}.`);
    }
    const step = E.advanceNpc(npc, rng, c.world);
    if (step === "realm" && !worldUp && (E.isCompanion(npc) || ["master", "disciple"].includes(E.effectiveRole(npc)) || isKid || (npc.affinity || 0) >= 60))
      worldUp = npc;
    if (npc.age != null) { npc.age += 1; if (npc.age > npc.maxAge) npcDies(c, npc, events, rng); }
  }
  if (worldUp) events.push({ id: "world_advance", auto: true, text: [`Word reaches you: ${worldUp.name} has broken through to ${E.npcRealmName(worldUp)} (${D.REALMS[worldUp.realm][1]}). The world does not stand still while you cultivate.`] });
  const tidings = E.agePopulation(c, rng);   // the realm's cultivators climb (and fall) on their own roads
  if (tidings.length && rng.random() < 0.45)
    events.push({ id: "realm_tidings_" + c.age, auto: true, text: [`☷ Tidings from the wider realm: ${tidings[rng.randint(0, tidings.length - 1)]}`] });

  // The living society turns: rivalries, oaths, duels, betrayals, demonic falls
  // and heroes' risings thread through the realm — recorded in the Annals (风云录),
  // and the most striking carried to your ears as word from afar.
  const present = c.relationships.filter(n => n.alive);
  const annals = E.simulateSociety(c, rng);
  for (const n of present) {
    if (n.alive) continue;
    const line = n.ascended ? n.name + " has ascended to the Nine Heavens." : n.name + " has died. The Annals record this year's events.";
    note(c, line);
    events.push({ id: "farewell_" + n.nid + "_" + c.age, auto: true, milestone: true, text: [line] });
  }
  worldEvent("gatherings", E.tickGatherings(c, rng));
  if (c.awakened) E.ensureBounties(c, rng);
  worldEvent("vendetta", E.tickFeuds(c, rng));
  worldEvent("soul_lanterns", E.checkSoulLanterns(c));
  if (annals.length) {
    const loud = annals.find(a => a.kind === "demon" || a.kind === "hero") || annals[rng.randint(0, annals.length - 1)];
    if (loud && (loud.kind === "demon" || loud.kind === "hero" || rng.random() < 0.5))
      events.push({ id: "annal_" + c.age, auto: true, milestone: loud.kind === "demon", text: [`☷ Word from the realm: ${loud.text}`] });
  }

  // Your own banner is drawn into the realm's wars. If the sect you serve goes to
  // war, word reaches you to ride to the front; if it is shattered, you feel it.
  if (c.sectKey) {
    c._warNoted = c._warNoted || {};
    for (const foe of E.playerSectWarFoes(c)) {
      if (!c._warNoted[foe]) {
        c._warNoted[foe] = c.age;
        const fs = D.SECT_BY_KEY[foe];
        events.push({ id: `sectwar_${foe}_${c.age}`, auto: true, text: [`⚔ War! Your sect, the ${E.sectName(c)}, has taken up arms against the ${fs ? fs[1] : "a rival sect"}. Answer the call to arms in the Sect hall (出征) and win glory at the front.`] });
      }
    }
    for (const k of Object.keys(c._warNoted)) if (!E.playerSectWarFoes(c).includes(k)) delete c._warNoted[k];   // war ended; allow future notice
    const st = E.sectStanding(c, c.sectKey);
    if (st.broken && !c._sectFallNoted) { c._sectFallNoted = true; events.push({ id: "sectfall_" + c.age, auto: true, milestone: true, text: [`☷ Calamity: the ${E.sectName(c)}, the sect you serve, has been shattered in war and lies in ruins. Its survivors scatter; its halls fall silent.`] }); }
    else if (!st.broken && c._sectFallNoted) c._sectFallNoted = false;   // rebuilt
  }

  // Merit ripens into fortune: a deep well of good karma slowly draws the heavens'
  // favour to you over the years, while a black tide of evil karma bleeds it away.
  // (Body and Soul you temper by hand; Fortune you earn by how you live.)
  const km = karmaFortune(c, rng);
  if (km) events.push({ id: "karma_fortune_" + c.age, auto: true, text: [km] });

  // Your spirit beast grows over the year (and its yearly feeding refreshes).
  if (c.beast && c.beast.alive) E.beastGrow(c, rng);

  // Your nemesis cultivates too, always shadowing your strength.
  const nem = getNemesis(c);
  if (nem) { nem.power = Math.max(nem.power * 1.03, E.basePower(c) * rng.uniform(1.0, 1.18)); if ((nem.realm || 0) < c.realm) E.raiseNpcRealm(nem, c.realm, E.NEMESIS_CEILING_REASON); }

  // Vitals drift gently; old age erodes health.
  c.happiness = clampN(c.happiness + rng.randint(-2, 2), 0, 100);
  if (c.age > c.maxAge * 0.85) c.health = clampN(c.health - rng.randint(0, 3), 0, 100);
  else c.health = clampN(c.health + rng.randint(-1, 2), 0, 100);

  // Milestone: the spiritual-root awakening.
  if (!c.awakened && c.age >= D.AWAKENING_AGE) events.push(awakeningInstance(c, A));

  // A senior who knows you well may offer formal discipleship (answered on a choice card).
  E.tickDiscipleOffers(c, rng);
  // Random life events.
  for (const ev of rollYearEvents(c, rng, A)) {
    if (ev.id === "grandchild") recordGrandchild(c, rng);
    events.push(ev);
  }

  // The world may settle a new moniker on you as your fame and deeds grow.
  if (c.alive && c.awakened) {
    const named = E.maybeAwardEpithet(c, rng);
    if (named.length) events.push({ id: "epithet_" + c.age, auto: true, milestone: true, text: named });
  }

  // Death checks.
  if (c.alive) {
    if (c.health <= 0) {
      c.alive = false; c.causeOfDeath = "failing health"; note(c, "Died of failing health.");
    } else if (c.age > c.maxAge && rng.random() > (c.luck + c.soul) / 400.0) {
      c.alive = false; c.causeOfDeath = "old age, lifespan exhausted"; note(c, "Died of old age.");
    }
  }
  worldEvent("landmark", E.tickLandmarks(c));
  worldEvent("calamity", E.tickCalamities(c, rng));
  E.tickMarketDemand(c, rng);
  E.tickRoamingNpcs(c, rng);
  E.syncHousehold(c);
  E.ensureEmpire(c);
  if (c.alive) worldEvent("marriage_proposal", tickProposals(c, rng));
  clampVitals(c);
  E.syncFamilyTree(c);
  return { events };
}

// An NPC's lifespan runs out. Close bonds grieve; the world feels their passing.
function npcDies(c, n, events, rng) {
  n.alive = false;
  const succession = E.resolveImperialSuccession(c, n, rng);
  if (succession) events.push({ id: "imperial_succession", auto: true, milestone: true, text: [succession] });
  const role = E.isCompanion(n) ? "companion" : E.effectiveRole(n);
  const who = n.kin && role === "family" ? `your ${n.kin.toLowerCase()}` : (D.ROLE_LABEL[role] || role).toLowerCase();
  const close = role === "companion" || role === "master" || n.kin === "Son" || n.kin === "Daughter"
    || role === "family" || (n.affinity || 0) >= 60;
  note(c, `${n.name} (${who}) died of old age at ${n.age}.`);
  if (close) {
    c.happiness = clampN(c.happiness - (role === "companion" || n.kin === "Son" || n.kin === "Daughter" ? 18 : 12), 0, 100);
    const line = role === "companion"
      ? `${n.name}, your ${(n.kin || "dao companion").toLowerCase()}, has passed away at ${n.age} — their mortal span spent while yours runs on. You grieve the cruelest price of the long road.`
      : `Word reaches you: ${n.name}, ${who}, has died of old age at ${n.age}. You burn incense for a candle gone out.`;
    events.push({ id: "npc_death_" + n.name + c.age, auto: true, milestone: role === "companion", text: [line] });
  }
}

/* ---------------------------- activities --------------------------------- */
// Activities cost a year and shift vitals; they are the BitLife "do something".

// Prose pools so the same deed reads freshly across a long life.
const TRAIN_BODY_LINES = [
  "You drill your body to exhaustion — stances, breathwork, iron-shirt conditioning.",
  "You run the ridge-paths at dawn with stones lashed to your ankles until your lungs burn.",
  "You stand beneath a freezing waterfall for hours, holding horse-stance as the torrent pounds your shoulders.",
  "You punch a pine-trunk ten thousand times. By the end of the season, the pine has a hollow and your knuckles do not.",
  "You carry buckets of river-stones up a thousand temple steps, and back down, and up again.",
  "You spar with your own shadow at noon and again by moonlight, until your body moves before your mind does.",
];
const STUDY_LINES = {
  founder: [
    "You annotate Dao classics in your sect’s halls.",
    "You lecture your sect's disciples on a difficult sutra — and learn more from their questions than they do from your answers.",
    "You spend the season revising your sect's founding manuals in your own hand.",
  ],
  sect: [
    "You bury yourself in the sect library, parsing dense Dao theory.",
    "You bribe the library's dozing custodian with buns for access to the upper shelves.",
    "You sit through an elder's lecture on the Five Phases twice, the second time taking notes.",
    "You copy a faded scripture by lamplight in the library's back stacks until the oil runs out.",
  ],
  rogue: [
    "You pore over borrowed scrolls and weathered classics, parsing dense dao theory.",
    "You trade a jar of wine to an old scholar for a week's loan of his annotated sutras.",
    "You read scripture fragments carved on a crumbling temple wall, tracing the characters with your finger.",
    "You argue Dao theory with a wandering monk at a roadside shrine until both of you are hoarse.",
  ],
};
const TEMPER_SOUL_LINES = [
  "You sink into deep spiritual meditation, circulating qi through your sea of consciousness to hone your divine sense.",
  "You sit in a lightless cave for forty days, listening to the silence until it begins to speak.",
  "You meditate atop a windswept peak, letting your divine sense drift out over a hundred li of valleys.",
  "You burn a single stick of incense and watch its smoke, unblinking, until you can follow each curl with your mind alone.",
  "You walk the labyrinth of your own memories, setting each one in its proper place like books on a shelf.",
];
const PRESENCE_LINES = [
  "You move through cultivator society — banquets and dao-debates, poetry duels and quiet courtesies — honing your bearing and your name.",
  "You attend a sect-master's birthday banquet and spend the evening trading careful compliments with rivals.",
  "You enter a poetry duel at a famous pavilion, and the crowd stays to hear your last couplet.",
  "You host a tea gathering for travelling cultivators beneath the plum blossoms, and listen more than you speak.",
  "You judge a calligraphy contest at a county festival with gravity and grace.",
  "You debate the nature of the Dao in a crowded teahouse and leave your opponents bowing — and smiling.",
];
const DISCIPLE_LINES = [
  nm => `You take ${nm} under your wing as a disciple. They kowtow three times, eyes brimming.`,
  nm => `${nm} has knelt at your gate in the snow for three days. On the fourth, you open it. They are too frozen to bow, so they weep instead.`,
  nm => `You find ${nm} copying your techniques from behind a rock. Rather than drive them off, you correct their stance. They are your disciple now.`,
  nm => `${nm} offers you a cup of tea with both hands, as tradition demands. You drink it — the oldest vow of master and disciple.`,
  nm => `You test ${nm}'s root with a fingertip to the brow and nod once. They fall to their knees so fast they bruise them.`,
];

export function trainBody(c, rng) {
  if (!c.alive) return ["You are dead."];
  const msgs = [rng.choice(TRAIN_BODY_LINES)];
  if (rng.random() < 0.6) { cap(c, "constitution", rng.randint(1, 3)); E.recomputeMaxHp(c); msgs.push(rng.choice(["Your physique hardens.", "Your muscles knit back denser than before.", "Your bones ring a little more like iron when struck.", "Each breath reaches deeper; your body has grown sturdier."])); }
  // A bout of hard conditioning meaningfully tempers the body.
  for (const m of E.temperBody(c, rng, 3.0)) if (m[0] === "⛰") msgs.push(m);
  c.health = clampN(c.health + 4, 0, 100); c.happiness = clampN(c.happiness - 2, 0, 100);
  checkDeedHealth(c, msgs);
  return msgs;
}
export function studyScriptures(c, rng) {
  if (!c.alive) return ["You are dead."];
  const msgs = [rng.choice(c.ownSect ? STUDY_LINES.founder : c.sectKey ? STUDY_LINES.sect : STUDY_LINES.rogue)];
  if (rng.random() < 0.6) { cap(c, "comprehension", rng.randint(1, 3)); msgs.push(rng.choice(["Insight blooms.", "A passage that baffled you for months suddenly reads like plain speech.", "Two sutras you had thought contradictory click together in your mind.", "You fill a whole notebook with questions — and, by the end, a few answers."])); }
  // Diligent, talented study can draw a hidden master's eye — arming a years-long
  // tutelage arc (certain once your comprehension is truly exceptional).
  if (c.age >= D.COMING_OF_AGE && c.realm >= 1 && c.root && c.root.key !== "none"
      && E.armArc(c, "tutelage", rng, c.comprehension >= 130 ? 1 : 0.04 + c.comprehension / 1600))
    msgs.push("A stranger has been watching you read, three days running now, and saying nothing.");
  checkDeedHealth(c, msgs);
  return msgs;
}
// Temper the SPIRIT, the counterpart to tempering the body: a session of deep
// meditation in your sea of consciousness sharpens the soul.
export function temperSoul(c, rng) {
  if (!c.alive) return ["You are dead."];
  const msgs = [rng.choice(TEMPER_SOUL_LINES)];
  if (rng.random() < 0.6) { cap(c, "soul", rng.randint(1, 3)); msgs.push(rng.choice(["Your spiritual sense sharpens, your mind a stiller pool.", "Your divine sense now reaches a few paces further than it did.", "The chatter of your thoughts falls quiet; what remains is clear as cold water.", "You can feel the heartbeat of a sparrow on the roof without opening your eyes."])); }
  if (E.canCultivateQi(c).ok) { c.qi += E.qiToNext(c) * rng.uniform(0.05, 0.15); advanceStages(c); }
  c.happiness = clampN(c.happiness + 1, 0, 100);
  checkDeedHealth(c, msgs);
  return msgs;
}
// Refine your PRESENCE: time spent in cultivator society, sharpening bearing,
// wit and renown.
export function refinePresence(c, rng) {
  if (!c.alive) return ["You are dead."];
  const msgs = [rng.choice(PRESENCE_LINES)];
  if (rng.random() < 0.6) { cap(c, "charm", rng.randint(1, 3)); msgs.push(rng.choice(["Your presence grows more compelling; eyes linger when you speak.", "Conversations drift toward you without your trying.", "You learn when to speak and, harder, when not to.", "A sect-elder's daughter quotes one of your quips back to you, not knowing it was yours."])); }
  if (rng.random() < 0.5) { const r = E.gainFame(c, rng.randint(1, 2)); if (r) msgs.push(rng.choice(["Tongues wag of you in the right halls.", "Your name is dropped, approvingly, at a banquet you did not attend.", "A minor poet writes a couplet about you. It is not very good. It spreads anyway."])); }
  c.happiness = clampN(c.happiness + 3, 0, 100);
  checkDeedHealth(c, msgs);
  return msgs;
}
export function restAndRecover(c, rng) {
  if (!c.alive) return ["You are dead."];
  c.health = clampN(c.health + 14, 0, 100); c.happiness = clampN(c.happiness + 10, 0, 100);
  if (c.hp < c.maxHp) c.hp = c.maxHp;
  E.purgeToxicity(c, 8);
  const msgs = ["You rest in hot springs and take warm food. Body and spirit mend."];
  checkDeedHealth(c, msgs);
  return msgs;
}
export function oddJobs(c, rng) {
  if (!c.alive) return ["You are dead."];
  const earn = rng.randint(3, 10) * (c.realm + 1);
  c.spiritStones += earn; c.happiness = clampN(c.happiness - 2, 0, 100);
  const jobs = c.realm >= 5 ? ODD_JOBS.high : c.realm >= 2 ? ODD_JOBS.mid : ODD_JOBS.low;
  const msgs = [`${rng.choice(jobs)} — earning ${earn} spirit stones.`];
  checkDeedHealth(c, msgs);
  return msgs;
}
const ODD_JOBS = {
  low: [
    "You take mortal commissions and odd errands",
    "You haul water for a teahouse and chop firewood for a widow",
    "You hire on as a caravan guard for a week of dusty, uneventful road",
    "You copy letters for illiterate dock-workers at a coin a page",
    "You chase a fox out of a farmer's henhouse three nights running",
    "You carry sedan-chairs up the temple stairs for pilgrims too grand to walk",
  ],
  mid: [
    "You take mortal commissions and odd errands",
    "You exorcise a minor ghost from a merchant's warehouse",
    "You escort a salt-merchant's barge through bandit country",
    "You hunt down a man-eating boar for a frightened village",
    "You recharge the warding talismans of a county magistrate's mansion",
    "You brew fever-tonics for a town's apothecary through the rainy season",
  ],
  high: [
    "You accept a discreet commission from a mortal emperor's court",
    "You settle a feud between two minor sects with a single look",
    "You bless a new dynasty's foundation stones for a princely fee",
    "You divert a flooding river for a grateful province",
    "You appraise ancient relics for a great sect's treasury",
    "You hunt a rogue spirit-beast that three lesser cultivators failed to kill",
  ],
};
// Drill your movement art for a season, sharpening its proficiency (a deed).
export function practiceMovement(c, rng) {
  if (!c.alive) return ["You are dead."];
  const key = E.bestMovementArt(c);
  if (!key) return ["You know no movement art to drill. Seek a movement art (轻功) manual at a market."];
  const m = D.MOVEMENT_BY_KEY[key];
  const gain = rng.randint(20, 36) + Math.floor((c.soul || 0) / 12) + Math.floor((c.comprehension || 0) / 15);
  const before = E.moveRankName(E.moveFraction(c, key));
  E.trainMovement(c, key, gain);
  const after = E.moveRankName(E.moveFraction(c, key));
  c.happiness = clampN(c.happiness - 1, 0, 100);
  const msgs = [`You drill the ${m[1]} (${m[2]}) across crag and gorge for a season. (+${gain} proficiency)`];
  if (after !== before) msgs.push(`  ✦ Your ${m[1]} ripens to ${after} — you cover ground faster now.`);
  return msgs;
}
export function trainTechnique(c, rng, techKey) {
  if (!c.alive) return ["You are dead."];
  if (!c.mastery) c.mastery = {};
  const gain = rng.randint(6, 12) + Math.floor(c.comprehension / 12);
  const before = D.masteryRank(c.mastery[techKey] || 0)[0];
  c.mastery[techKey] = (c.mastery[techKey] || 0) + gain;
  c.happiness = clampN(c.happiness - 2, 0, 100);
  const name = E.techName(c, techKey);   // standard or self-forged
  const rank = D.masteryRank(c.mastery[techKey]);
  const msgs = [`You drill ${name} until the forms bite deeper. (+${gain} mastery)`];
  if (rank[0] !== before) msgs.push(`  ✦ ${name} advances to ${rank[0]} (+${Math.round(rank[2] * 100)}% effect)!`);
  if (typeof E.gainWeaponIntent === "function") {
    const inferred = E.equippedWeaponType(c) === "fist" ? "fist" : (c.weaponIntent?.exp || 0) === 0
      ? (/sabre|saber|blade/i.test(name) ? "sabre" : /spear|halberd|staff/i.test(name) ? "spear" : /palm|fist|body/i.test(name) ? "fist" : "sword")
      : null;
    const wi = E.gainWeaponIntent(c, rng.randint(4, 7), inferred);
    if (wi.messages?.length) msgs.push(...wi.messages.map(m => `  ✦ ${m}`));
  }
  checkDeedHealth(c, msgs);
  return msgs;
}

function checkDeedHealth(c, msgs) {
  if (c.health <= 0 && c.alive) { c.alive = false; c.causeOfDeath = "failing health"; msgs.push("☠ Your health gives out entirely. You die."); note(c, "Died of failing health."); return; }
}

/* --------------------- free relationship interactions -------------------- */
// These do NOT cost a year (BitLife-style); they shift affinity and mood.

const teachableTechs = c => c.techniques.filter(t => t !== "basic_breathing");
// The arts a master could still pass to you: only those they themselves know and
// you do not. A finite well — once drawn dry, there is nothing left to teach.
const masterTeachable = (c, npc) => (npc.techniques || []).filter(t => t !== "basic_breathing" && !c.techniques.includes(t));
// The breathing method a master would impart: their sect's entry style if it
// suits you, else the best-suited open method of a tier their realm can teach.
export function masterMethodFor(c, npc) {
  const owned = new Set(c.cultivationMethods || []);
  const maxTier = Math.max(1, Math.min(4, 1 + Math.floor((npc.realm || 0) / 2)));
  const pool = D.CULTIVATION_METHODS.filter(m => !owned.has(m.key) && m.tier <= maxTier && (c.realm || 0) >= m.minRealm
    && (!m.sectKey || m.sectKey === npc.sectKey) && E.methodAlignmentOk(c, m.key, [npc]) && E.methodCompatibility(c, m.key).usable);
  if (!pool.length) return null;
  return pool.sort((a, b) => E.methodEffectiveMult(c, b.key) - E.methodEffectiveMult(c, a.key))[0].key;
}
// What a teacher can hand you: their own breathing method first (if your root
// can use it, your alignment allows it, and it is theirs to share — a sect's guarded
// art only within that sect), otherwise the best public method within their reach.
export function bondMethodFor(c, npc) {
  const own = E.methodOf(npc?.methodKey);
  if (own && !(c.cultivationMethods || []).includes(own.key) && (c.realm || 0) >= own.minRealm
    && (!own.sectKey || own.sectKey === npc.sectKey) && E.methodAlignmentOk(c, own.key, [npc]) && E.methodCompatibility(c, own.key).usable)
    return own.key;
  return masterMethodFor(c, npc);
}
// Imparting your active Cultivation Method (功法) to a rooted, awakened child
// (age 6+) or a disciple: they circulate it from then on (npc.methodKey), which
// quickens their own climb (E.npcMethodSpeedMult) and deepens the bond.
export const TEACH_METHOD_CHILD_MIN_AGE = 6;
export function methodTeachTarget(c, npc) {
  if (!npc || !npc.alive) return { ok: false, reason: "They are beyond any teaching now." };
  const isChild = E.isChildOfPlayer(npc);
  if (!isChild && npc.role !== "disciple") return { ok: false, reason: "Only your own children and disciples receive your breathing method." };
  const gate = E.canCultivateQi(c);
  if (!gate.ok) return { ok: false, reason: "You circulate no usable breathing method to impart." };
  if (isChild) {
    if (childAge(c, npc) < TEACH_METHOD_CHILD_MIN_AGE || !npc._awakened) return { ok: false, reason: `${npc.name} has not yet sat their Awakening (age ${TEACH_METHOD_CHILD_MIN_AGE}).` };
  }
  if (!npc.geno || E.isMortalNpc(npc) || npc.geno.rootKey === "none") return { ok: false, reason: `${npc.name} has no spiritual root to draw qi through.` };
  if (npc.methodKey === gate.method.key) return { ok: false, reason: `${npc.name} already circulates the ${gate.method.name}.` };
  return { ok: true, reason: "", method: gate.method };
}

/* ------------- family support: requests, allowances & tutelage ------------- */
// A household's means decide what a child may ask of it. The base is what one
// parent of each birth standing can spare in a single request; the clan's
// treasury, a relative's own peerage and the Imperial Treasury raise (and bound)
// it, while kinship, succession, talent, temperament and affection shape it.
export const FAMILY_SUPPORT_BASE = {
  slave: 0, beggar: 0, temple: 2, peasant: 3, nomad: 4, hunter: 4, corsair: 8, fallen: 8,
  scholar: 10, physician: 10, martial: 14, hermit: 18, sect: 20, merchant: 22, demon: 24,
  noble: 45, royal: 90, imperial_heir: 150,
};
// How freely each temperament opens its purse, and how well it teaches.
export const FAMILY_GENEROSITY = { jovial: 1.25, loyal: 1.2, ambitious: 1.1, righteous: 1, eccentric: 1, cunning: 0.9, prideful: 0.85, vengeful: 0.85, reclusive: 0.8, ruthless: 0.7 };
export const FAMILY_TEACHING = { loyal: 1.15, righteous: 1.1, ruthless: 1.1, ambitious: 1.05, jovial: 1, eccentric: 1, cunning: 0.95, prideful: 0.9, vengeful: 0.9, reclusive: 0.85 };
// Temperaments that refuse outright to keep funding a grown child (heirs excepted).
const SELF_RELIANCE_TEMPERS = new Set(["ruthless", "prideful", "reclusive"]);
const KIN_CLASS = { Father: "parent", Mother: "parent", Ancestor: "elder", "Honoured Ancestor": "elder", Brother: "sibling", Sister: "sibling", Relative: "relative" };
const KIN_SUPPORT = { parent: 1, elder: 0.85, sibling: 0.4, relative: 0.3 };
// Requests the whole household will grant you in one year, across all relatives.
export const FAMILY_AID_PER_YEAR = 2;
// The share of a shared treasury (imperial or clan) one request or stipend may draw.
const PURSE_SHARE = 0.3;
const PILL_VALUE = 30;   // what a Qi pill costs the house that hands it over

// "parent" | "elder" | "sibling" | "relative" for your living birth family; null otherwise.
export const familyKinClass = npc => (npc && E.effectiveRole(npc) === "family" && KIN_CLASS[npc.kin]) || null;
// Who may instruct you directly: your birth family, and the bonds as close as
// blood — a dao companion or spouse, and a sworn sibling. (A formal master has
// their own lessons; a mentor their own guidance.)
export const tutorBond = npc => !npc?.alive ? null : familyKinClass(npc) ? "family"
  : E.isCompanion(npc) && (npc.affinity || 0) >= 20 ? "companion" : npc.sworn && (npc.affinity || 0) >= 20 ? "sworn" : null;
const TUTOR_LABEL = { family: "Train under their instruction 家传指点", companion: "Cultivate under their guidance 道侣指点", sworn: "Train with your sworn kin 义亲指点" };
const isSovereignNpc = n => !!n && n.alive && (n.nobilityRank === 7 || n.courtOffice === "sovereign");
// The sitting Sovereign, or the parent wed to them: their gifts come from the Imperial Treasury.
function isImperialHousehold(c, npc) {
  const seat = E.officeOf(c, npc);   // the court's own record of the throne and consort seats
  if (seat === "sovereign" || seat === "consort") return true;
  if (c.world?.empire?.household) return false;
  if (isSovereignNpc(npc)) return true;
  if (familyKinClass(npc) !== "parent") return false;
  return c.relationships.some(p => p !== npc && familyKinClass(p) === "parent" && isSovereignNpc(p));
}
const herOf = npc => npc.sex === "female" ? "her" : npc.sex === "male" ? "his" : "their";
const sheOf = npc => npc.sex === "female" ? "she" : npc.sex === "male" ? "he" : "they";
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
// "the Empress Consort", "a weaver", or "" — who this relative is in the world.
function familyRoleLabel(c, npc) {
  const title = E.resolveTitle(c, npc);   // one authoritative title, never a stale cached string
  if (title) return `the ${title}`;
  if (isImperialHousehold(c, npc)) return "the Imperial Consort";
  return E.displayOccupation(c, npc) || "";
}
// "your mother Wei Lan (the Empress Consort)" — names the relative and their station.
const BOND_WORD = npc => E.isCompanion(npc)
  ? (npc.married ? (npc.sex === "female" ? "wife" : npc.sex === "male" ? "husband" : "spouse") : "dao companion")
  : npc.sworn ? (npc.sex === "female" ? "sworn sister" : npc.sex === "male" ? "sworn brother" : "sworn sibling") : null;
export function familyWho(c, npc) {
  const kin = familyKinClass(npc) ? (/Ancestor/.test(npc.kin || "") ? "ancestor" : String(npc.kin || "relative").toLowerCase())
    : BOND_WORD(npc) || String(npc.kin || "relative").toLowerCase();
  const role = familyRoleLabel(c, npc);
  return `your ${kin} ${npc.name}${role ? ` (${role})` : ""}`;
}
const WhoOf = (c, npc) => capFirst(familyWho(c, npc));
// Your place in the line of succession, which weighs on how freely you are supported.
export function successionStanding(c) {
  if (c.nobility?.rank === 7) return null;
  if (c.backgroundKey === "imperial_heir" || c.nobility?.rank === 6 || c.world?.empire?.offices?.heir === "player")
    return { key: "crown", mult: 1.5, label: "Crown Heir" };
  if (c.backgroundKey === "royal") return { key: "royal", mult: 1.2, label: "imperial scion" };
  if (c.clan && D.CLAN_BORN_INNER.includes(c.backgroundKey)) return { key: "clan", mult: 1.1, label: "direct-line scion" };
  return null;
}
// Where a relative's gift comes from, and how much is actually there.
export function familyPurse(c, npc) {
  if (isImperialHousehold(c, npc)) {
    const empire = c.world?.empire || E.ensureEmpire(c);
    if (empire) return { kind: "imperial", name: "the Imperial Treasury", available: () => Math.max(0, empire.treasury || 0), take: n => { empire.treasury -= n; } };
  }
  if (c.clan && D.CLAN_BORN_INNER.includes(c.backgroundKey))
    return { kind: "clan", name: `the ${c.clan.name} treasury`, available: () => Math.max(0, c.clan.wealth || 0), take: n => { c.clan.wealth -= n; } };
  return { kind: "private", name: `${herOf(npc)} own purse`, available: () => Infinity, take: () => {} };
}
// The household's means behind one relative's gift, before the purse's own limits.
function householdBase(c, npc) {
  let base = FAMILY_SUPPORT_BASE[c.backgroundKey] ?? 5;
  if (c.clan && D.CLAN_BORN_INNER.includes(c.backgroundKey))
    base = Math.max(base, Math.round(D.clanTierOf(c.clan.standing)[4] * 0.4 + (c.clan.hallTier || 0) * 8));
  const rank = npc.nobilityRank || 0;
  if (rank > 0 && D.NOBILITY_RANKS[rank]) base = Math.max(base, Math.round(D.NOBILITY_RANKS[rank].stipend * 0.6));
  return base;
}
// A house invests more in a child whose root promises more.
const talentMult = c => c.awakened && c.root ? 0.85 + 0.1 * (D.ROOT_TIER[c.root.key] || 0) : 1;
// What one relative would give on a single request (deterministic; the request rolls variance).
export function familySupportOffer(c, npc) {
  const cls = familyKinClass(npc);
  if (!cls) return { stones: 0, pills: 0, base: 0, kinClass: null };
  const base = householdBase(c, npc), heir = successionStanding(c), temper = E.npcTemperament(npc);
  const age = c.age || 0;
  const kinMult = KIN_SUPPORT[cls];
  const ageMult = age < D.COMING_OF_AGE ? 1 : age < 30 ? 0.6 : 0.3;
  const aff = clampN(0.5 + (npc.affinity || 0) / 100, 0.3, 1.5);
  const stones = Math.round(base * kinMult * (heir?.mult || 1) * talentMult(c) * (FAMILY_GENEROSITY[temper] ?? 1) * aff * ageMult);
  const pills = base >= 40 && c.awakened && kinMult >= 0.85 && age < 30 ? (base >= 120 || heir?.key === "crown" ? 2 : 1) : 0;
  return { stones, pills, base, kinClass: cls, heir, temper, purse: familyPurse(c, npc) };
}
function familyAidLedger(c) {
  if (!c.familyAid || typeof c.familyAid !== "object") c.familyAid = { age: -99, count: 0 };
  if (c.familyAid.age !== c.age) { c.familyAid.age = c.age; c.familyAid.count = 0; }
  return c.familyAid;
}
// Why a relative will not be asked (or cannot give) right now — "" when they might.
export function familySupportBlock(c, npc) {
  const cls = familyKinClass(npc);
  if (!npc?.alive || !cls) return "Only your living parents, elders and siblings can be asked to support you.";
  const ageBlock = socialAgeBlock(c, "askhelp");
  if (ageBlock) return ageBlock;
  const W = WhoOf(c, npc);
  if (npc.lastAidAge === c.age) return `You already asked ${familyWho(c, npc)} this year. ${capFirst(sheOf(npc))} expects the last gift to be put to use first.`;
  if (familyAidLedger(c).count >= FAMILY_AID_PER_YEAR)
    return `Your household has already opened its purse for you ${FAMILY_AID_PER_YEAR} times this year — ${familyWho(c, npc)} will not be asked again until the new year.`;
  if ((npc.affinity || 0) < -10) return `${W} is too estranged from you to open ${herOf(npc)} purse.`;
  if (cls === "sibling" && (npc.age ?? 99) < D.COMING_OF_AGE) return `${npc.name} is still a child, with no purse of ${herOf(npc)} own to share.`;
  const offer = familySupportOffer(c, npc);
  if (offer.base <= 0) return `${W} owns nothing — not a single spirit stone. ${capFirst(sheOf(npc))} squeezes your hand instead, ashamed.`;
  if ((c.age || 0) >= D.COMING_OF_AGE && SELF_RELIANCE_TEMPERS.has(offer.temper) && !offer.heir)
    return `${W} folds ${herOf(npc)} arms. "You are grown now. Stand on your own feet."`;
  // A fifth request in as many years wears thin all but the most open-handed; a year's rest restores patience.
  if (npc.lastAidAge === c.age - 1 && (npc.aidStreak || 0) >= 3 && (FAMILY_GENEROSITY[offer.temper] ?? 1) < 1.2)
    return `${W} sighs. "Every year, the same open hand. Show me what you built with the last ${npc.aidStreak + 1} gifts."`;
  const avail = offer.purse.available();
  if (avail * PURSE_SHARE < Math.max(10, offer.stones * 0.2)) {
    const left = Math.floor(avail);
    return offer.purse.kind === "imperial"
      ? `${W} spreads empty hands: ${offer.purse.name} holds only ${left} spirit stones, and the realm's needs come before a child's.`
      : `${W} shakes ${herOf(npc)} head: ${offer.purse.name} holds only ${left} spirit stones — the house cannot spare more this year.`;
  }
  return "";
}
// A temperament's own way of saying no.
const REFUSE_LINES = {
  ruthless: (W) => `${W} regards you coldly. "Weakness that must be fed is weakness still. Earn it."`,
  prideful: (W, p) => `${W} does not lower ${p} gaze. "A child of this house does not hold out a begging bowl."`,
  reclusive: (W) => `${W} never looks up from meditation. The silence is your answer.`,
  cunning: (W) => `${W} smiles thinly. "And what will you give me in return? Come back when you have an answer."`,
  vengeful: (W) => `${W} has not forgotten your last slight, and lets you leave empty-handed.`,
  eccentric: (W) => `${W} hands you a single pebble with great ceremony. It is, as far as you can tell, only a pebble.`,
};
// The request itself: a temperament- and affection-weighted chance, then the gift.
export function askFamilySupport(c, npc, rng, adj = () => {}) {
  const block = familySupportBlock(c, npc);
  if (block) return [block];
  const offer = familySupportOffer(c, npc), W = WhoOf(c, npc), led = familyAidLedger(c);
  npc.aidStreak = npc.lastAidAge === c.age - 1 ? (npc.aidStreak || 0) + 1 : 0;
  npc.lastAidAge = c.age;
  led.count += 1;
  const chance = clampN(0.6 + (npc.affinity || 0) / 200 + (offer.heir ? 0.15 : 0)
    + ((FAMILY_GENEROSITY[offer.temper] ?? 1) - 1) * 0.5 - (npc.aidStreak || 0) * 0.05, 0.15, 0.97);
  if (rng.random() >= chance) {
    adj(-1);
    const line = REFUSE_LINES[offer.temper];
    return [line ? line(W, herOf(npc)) : `"Not this time," says ${familyWho(c, npc)}. "Show me what you did with the last."`];
  }
  const purse = offer.purse;
  let stones = Math.max(1, Math.round(offer.stones * Math.pow(0.8, npc.aidStreak || 0) * rng.uniform(0.85, 1.15)));
  let pills = offer.pills;
  if (purse.kind !== "private") {
    const room = Math.floor(purse.available() * PURSE_SHARE);
    stones = Math.min(stones, room);
    pills = Math.min(pills, Math.floor(Math.max(0, room - stones) / PILL_VALUE));
    purse.take(stones + pills * PILL_VALUE);
  }
  c.spiritStones += stones; c.pills = (c.pills || 0) + pills;
  adj((c.age || 0) < D.COMING_OF_AGE ? 1 : -1);
  const gift = `${stones} spirit stone${stones === 1 ? "" : "s"}${pills ? ` and ${pills} Qi pill${pills === 1 ? "" : "s"}` : ""}`;
  const from = purse.kind === "private" ? "" : ` from ${purse.name}`;
  const why = offer.heir?.key === "crown" ? ` "The ${offer.heir.label} will want for nothing that makes ${c.sex === "female" ? "her" : "him"} strong."`
    : offer.heir ? ` "Remember whose blood you carry — the house invests in its own."`
    : offer.base < 10 ? " It is more than the family can easily spare."
    : (c.age || 0) >= D.COMING_OF_AGE ? ` "Spend it on your cultivation — and stand on your own feet soon."` : ` "Spend it on your cultivation, not sweets."`;
  return [`${W} grants you ${gift}${from}.${why}`];
}

// The yearly allowance a minor of a moneyed house receives without asking. A clan
// house already shares its income with you each year (E.tickClan); on top of that
// it pays a cultivation stipend of Qi pills from its treasury and keeps tutors for
// its children. Families of private means pay a modest stone allowance instead.
export const FAMILY_ALLOWANCE_MIN_AGE = 4;
export function familyAllowanceOffer(c) {
  const age = c.age || 0;
  if (!c.alive || age < FAMILY_ALLOWANCE_MIN_AGE || age >= D.COMING_OF_AGE) return null;
  const elders = c.relationships.filter(n => n.alive && ["parent", "elder"].includes(familyKinClass(n)) && (n.affinity || 0) >= 0);
  if (!elders.length) return null;
  // The best-placed elder sets the household's standard.
  const { n: elder, base } = elders.map(n => ({ n, base: householdBase(c, n) })).sort((a, b) => b.base - a.base)[0];
  const heir = successionStanding(c), gen = FAMILY_GENEROSITY[E.npcTemperament(elder)] ?? 1;
  const clanHouse = !!(c.clan && D.CLAN_BORN_INNER.includes(c.backgroundKey));
  const stones = clanHouse ? 0 : Math.round(base * 0.5 * gen * talentMult(c));
  const pills = c.awakened && base >= 40 ? (heir?.key === "crown" ? 3 : base >= 90 ? 2 : 1) : 0;
  const tutelage = clanHouse ? (c.clan.hallTier >= 3 ? 2 : c.clan.hallTier >= 1 ? 1 : 0) : 0;
  if (stones < 5 && !pills && !tutelage) return null;
  return { elder, stones: stones >= 5 ? stones : 0, pills, tutelage, heir, purse: familyPurse(c, elder) };
}
// Paid once per year in ageUp; returns the year's log lines.
export function familyYearly(c) {
  const offer = familyAllowanceOffer(c);
  if (!offer) return [];
  const { elder, purse } = offer;
  let { stones, pills } = offer;
  const lines = [];
  if (purse.kind !== "private" && (stones || pills)) {
    const room = Math.floor(purse.available() * PURSE_SHARE);
    stones = Math.min(stones, room);
    pills = Math.min(pills, Math.floor(Math.max(0, room - stones) / PILL_VALUE));
    if (!stones && !pills) lines.push(`🏮 ${WhoOf(c, elder)} sends word that ${purse.name} is too depleted to pay your stipend this year.`);
    else purse.take(stones + pills * PILL_VALUE);
  }
  if (stones || pills) {
    c.spiritStones += stones; c.pills = (c.pills || 0) + pills;
    const gift = [stones ? `${stones} spirit stones` : "", pills ? `${pills} Qi pill${pills === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
    lines.push(`🏮 Family stipend: ${familyWho(c, elder)} sees that you receive ${gift}${purse.kind === "private" ? "" : ` from ${purse.name}`}${offer.heir ? `, as befits a ${offer.heir.label}` : ""}.`);
  }
  if (offer.tutelage) {
    // A great house's tutors: letters and dao-classics on even years, drills on odd.
    const key = c.age % 2 === 0 ? "comprehension" : "constitution";
    cap(c, key, offer.tutelage);
    if (key === "constitution") E.recomputeMaxHp(c);
    lines.push(`📜 The ${c.clan.name}'s tutors drill you in ${key === "comprehension" ? "the dao-classics" : "the clan's foundation stances"} (+${offer.tutelage} ${key}).`);
  }
  return lines;
}

// Training under a parent or qualified relative (家传指点). What they can teach
// depends on what they are — a mortal weaver teaches letters, not qi — and how
// well on their realm, arts, temperament, insight, affection and the method you share.
export function familyTutorQuality(c, npc) {
  const temper = E.npcTemperament(npc);
  // Qualification is the realm they actually reached: a mortal (realm 0) never drew qi.
  const mortal = E.isMortalNpc(npc) || (npc.realm || 0) < 1 || npc._awakened === false;
  const affinity = clampN(0.7 + Math.max(0, npc.affinity || 0) / 200, 0.7, 1.2);
  const teaching = (FAMILY_TEACHING[temper] ?? 1) * clampN(0.8 + (npc.geno?.comprehension ?? 40) / 200, 0.8, 1.4);
  const gate = E.canCultivateQi(c);
  let compat = 1, compatNote = "";
  if (gate.ok && !mortal && npc.methodKey) {
    if (npc.methodKey === gate.method.key) { compat = 1.3; compatNote = `the ${gate.method.name} you both circulate`; }
    else if (!E.npcMethodCompatibility(npc, gate.method.key).usable) { compat = 0.75; compatNote = `a method ${herOf(npc)} own root cannot feel`; }
  }
  const house = c.clan && D.CLAN_BORN_INNER.includes(c.backgroundKey) ? 1 + (c.clan.hallTier || 0) * 0.05 : 1;
  const gap = (npc.realm || 0) - (c.realm || 0) + ((npc.realm || 0) === (c.realm || 0) && (npc.stage || 0) > (c.stage || 0) ? 0.5 : 0);
  return { mortal, gap, temper, affinity, teaching, compat, compatNote, house, mult: affinity * teaching * compat * house };
}
export function familyTutelageBlock(c, npc) {
  if (!npc?.alive || !tutorBond(npc)) return "Only your family, a dao companion or sworn kin can instruct you this way.";
  const ageBlock = socialAgeBlock(c, "guidance");
  if (ageBlock) return ageBlock;
  if (npc.lastTrainAge === c.age) return `${WhoOf(c, npc)} has already drilled you this year. "Digest what you learned first."`;
  if ((npc.affinity || 0) < -20) return `${WhoOf(c, npc)} will not waste ${herOf(npc)} time teaching you.`;
  const q = familyTutorQuality(c, npc);
  if (q.mortal && (c.realm || 0) >= 1 && (c.age || 0) >= D.COMING_OF_AGE) return `${npc.name} has taught you all a mortal life can teach — you have nothing left to learn from ${herOf(npc)} lessons.`;
  if (!q.mortal && (q.gap <= -2 || (q.gap <= 0 && (npc.age ?? 0) <= (c.age || 0)))) return `${npc.name} has nothing left to teach you.`;
  return "";
}
const MORTAL_BODY_WORK = /farm|hunt|herd|martial|fleet|reaver|horse|smith|servant|maid|captain/i;
export function familyTutelage(c, npc, rng, adj = () => {}, bodyLesson = false) {
  const block = familyTutelageBlock(c, npc);
  if (block) return [block];
  E.ensureNpcProfile(npc, rng);
  const q = familyTutorQuality(c, npc), W = WhoOf(c, npc);
  npc.lastTrainAge = c.age;
  adj(rng.randint(2, 4)); c.happiness = clampN(c.happiness + 1, 0, 100);
  const pts = n => Math.max(1, Math.round(n * q.mult));
  const lines = [];
  // A mortal relative passes on what a mortal life taught them — never qi.
  if (q.mortal) {
    const body = MORTAL_BODY_WORK.test(npc.occupation || "");
    cap(c, body ? "constitution" : "comprehension", 1);
    if (body) E.recomputeMaxHp(c);
    lines.push(body ? `${W} works you through the day's labour beside ${herOf(npc)} own — your body grows a little sturdier (+1 constitution).`
      : `${W} teaches you letters and proverbs by lamplight (+1 comprehension).`);
    if (c.awakened && c.root && c.root.key !== "none") lines.push(`But ${sheOf(npc)} has never drawn qi, and cannot guide yours.`);
    return lines;
  }
  if (bodyLesson) return [W + " guides you through the family conditioning forms.", ...E.temperBody(c, rng, 3 * q.mult)];
  // Before the Awakening: foundations — posture, breath, letters and the body.
  if (!c.awakened || (c.age || 0) < D.AWAKENING_AGE) {
    const n = pts(1 + (q.gap >= 3 ? 1 : 0));
    cap(c, "comprehension", n); cap(c, "constitution", 1); E.recomputeMaxHp(c);
    lines.push(`${W} teaches you the foundations: how to sit, how to breathe, how to read the first dao-classic (+${n} comprehension, +1 constitution).`);
    return lines;
  }
  const gate = E.canCultivateQi(c);
  if (gate.ok && q.gap > 0) {
    const frac = Math.min(0.3, (0.05 + 0.035 * Math.min(q.gap, 5)) * q.mult);
    c.qi += E.qiToNext(c) * frac; advanceStages(c);
    lines.push(`${W} lays a palm on your back and guides your qi${q.compatNote ? ` through ${q.compatNote}` : ""} (+${Math.round(frac * 100)}% of a stage).`);
  } else if (!c.root || c.root.key === "none") {
    for (const m of E.temperBody(c, rng, 1 + q.mult)) if (m[0] === "⛰") lines.push(m);
    cap(c, "constitution", pts(1)); E.recomputeMaxHp(c);
    lines.push(`${W} drills you in the stances of the flesh, since qi will not answer you.`);
  } else {
    const n = pts(1);
    cap(c, "comprehension", n);
    lines.push(`${W} walks you through ${herOf(npc)} own insights into the dao (+${n} comprehension).${gate.ok ? "" : " Without a breathing method of your own, the qi lessons must wait."}`);
  }
  // Martial instruction: a relative may hand down one of their own arts.
  const arts = masterTeachable(c, npc);
  if (arts.length && rng.random() < clampN(0.12 + 0.08 * q.mult + (c.comprehension || 0) / 800, 0, 0.5)) {
    const t = rng.choice(arts); c.techniques.push(t);
    note(c, `${npc.name} taught you ${D.TECHNIQUES[t][0]}.`);
    lines.push(`Pleased with you, ${npc.name} hands down one of ${herOf(npc)} own arts: the ${D.TECHNIQUES[t][0]}.`);
  }
  return lines;
}
/* ------------------------------ severing ties ------------------------------
 * A bond not of blood can always be ended. How it ends depends on the other
 * person: a master you have outgrown, or whose sect you have already left, may
 * part as a friend; a proud one takes it as betrayal. `severance` describes the
 * step (for the menu and its confirmation); `severTies` carries it out. */
const PROUD_TEMPERS = new Set(["prideful", "ruthless"]);
function leaveMasterOdds(c, npc) {
  const temper = E.npcTemperament(npc);
  const leftSect = !!npc.sectKey && npc.sectKey !== c.sectKey;
  const surpassed = (c.realm || 0) >= (npc.realm || 0);
  const p = clampN(0.35 + (npc.affinity || 0) / 200 + (leftSect ? 0.25 : 0) + (surpassed ? 0.2 : 0) - (PROUD_TEMPERS.has(temper) ? 0.3 : 0), 0.05, 0.95);
  return { p, leftSect, surpassed, temper };
}
export function severance(c, npc) {
  if (!npc?.alive || familyKinClass(npc) || BLOOD_KIN.test(npc.kin || "")) return null;
  const role = E.effectiveRole(npc);
  if (role === "master") {
    const o = leaveMasterOdds(c, npc);
    return { id: "leavemaster", label: "Take leave of your master 辞别师门", lines: [
      `You will end your discipleship under ${npc.name}. ${o.leftSect ? `You have already left ${herOf(npc)} sect, ` : ""}${o.surpassed ? "your cultivation now matches or exceeds theirs, " : ""}and ${herOf(npc)} temperament is ${o.temper}.`,
      `Chance ${sheOf(npc)} lets you go with grace: ${Math.round(o.p * 100)}% — then ${sheOf(npc)} remains a friend${(npc.affinity || 0) >= 30 ? " and mentor" : ""}. Otherwise it is taken as betrayal: the bond sours, your renown suffers, and ${sheOf(npc)} may become your enemy.`] };
  }
  if (role === "companion" && npc.married) return { id: "divorce", label: "Dissolve the marriage 和离", lines: [
    `You will end your marriage to ${npc.name}. Your children remain your children.`,
    `How ${sheOf(npc)} takes it depends on your bond (${npc.affinity || 0}): a gentle parting may leave a friend; a bitter one an enemy. Any title held through the marriage passes with it.`] };
  if (role === "friend") {
    const what = npc.sworn ? "sworn oath" : npc.mentor ? "mentorship and friendship" : "friendship";
    return { id: "sever", label: npc.sworn ? "Dissolve your sworn oath 割袍断义" : "Sever ties 断绝往来", lines: [
      `You will end your ${what} with ${npc.name}. ${sheOf(npc).replace(/^./, x => x.toUpperCase())} will no longer appear among your bonds, though you may meet again as strangers.`,
      npc.sworn ? "Breaking an oath sworn before heaven and earth costs you renown, and a proud sibling may become your enemy." : "A friend you cut off may resent it."] };
  }
  return null;
}
function forgetBond(c, npc) {
  if (npc.nid == null && c.world) E.linkWorldNpc(c, npc);   // they live on in the world as a stranger
  c.relationships = c.relationships.filter(n => n !== npc && !(npc.nid != null && n.nid === npc.nid));
  if (npc.bonds) npc.bonds = npc.bonds.filter(b => b.nid !== "player");
  delete npc.kin; npc.resides = false; npc.mentor = false; npc.sworn = false; npc.formalMaster = false;
}
export function severTies(c, npc, action, rng) {
  const sv = severance(c, npc);
  if (!sv || sv.id !== action) return ["There is no such bond to sever."];
  const happy = n => { c.happiness = clampN(c.happiness + n, 0, 100); };
  const temper = E.npcTemperament(npc);
  if (action === "leavemaster") {
    const o = leaveMasterOdds(c, npc);
    npc.formalMaster = false;
    if (rng.random() < o.p) {
      setBondRole(npc, "friend"); delete npc.kin;
      npc.mentor = (npc.affinity || 0) >= 30;
      npc.affinity = clampN((npc.affinity || 0) - 5, -100, 100);
      note(c, `Took leave of ${npc.name}'s tutelage.`);
      return [`You kneel three times before ${npc.name} and ask leave to walk your own road. ${sheOf(npc).replace(/^./, x => x.toUpperCase())} is silent a long moment, then raises you up. "Go. Do not shame what I taught you."${npc.mentor ? " You part as master and student no longer — but as friends, and they will still offer guidance." : " You part as friends."}`];
    }
    npc.affinity = clampN((npc.affinity || 0) - rng.randint(20, 35), -100, 100);
    c.reputation = Math.max(-50, c.reputation - 4);
    happy(-4);
    note(c, `Broke from ${npc.name}'s tutelage in bitterness.`);
    if (npc.affinity < -10 || PROUD_TEMPERS.has(temper)) {
      setBondRole(npc, "enemy"); delete npc.kin; npc.mentor = false;
      return [`${npc.name} hears you out with a face like iron. "A disciple who abandons their master is worse than a stranger." Word spreads that you turned your back on your teacher (−4 fame). Your former master is now your enemy.`];
    }
    setBondRole(npc, "friend"); delete npc.kin; npc.mentor = false;
    return [`${npc.name} lets you go, but coldly. The jianghu murmurs that you abandoned your master (−4 fame); what remains between you is a strained acquaintance.`];
  }
  if (action === "divorce") {
    const alliance = c.clan?.rivalClans?.[npc.clanKey];
    if (npc.nid != null && alliance?.spouseNid === npc.nid) {
      delete alliance.spouseNid;
      if (alliance.status === "marriage_pact") alliance.status = "neutral";
      alliance.rel = Math.max(-100, alliance.rel - 15);
      E.appendAnnal(c, { y: c.age, kind: "bond", glyph: "heart", text: "Divorce ended the alliance with " + D.RIVAL_CLAN_BY_KEY[npc.clanKey].name + "." });
    }
    const gentle = rng.random() < clampN(0.3 + (npc.affinity || 0) / 200 - (PROUD_TEMPERS.has(temper) ? 0.2 : 0), 0.05, 0.85);
    npc.married = false; npc.resides = false; E.leaveHousehold(npc); delete npc.kin;
    npc.affinity = clampN((npc.affinity || 0) - rng.randint(20, 40), -100, 100);
    happy(-rng.randint(6, 12));
    note(c, `Dissolved the marriage with ${npc.name}.`);
    if (c.world?.empire) E.ensureEmpire(c);   // a consort's seat follows the marriage
    if (npc.bloodKin) { setBondRole(npc, "family"); npc.kin = npc.bloodKin; delete npc.bloodKin;
      E.syncFamilyTree(c);
      return [`You and ${npc.name} sign the letter of parting (和离书). The union is undone, but blood is blood: ${npc.name} is your ${npc.kin.toLowerCase()} once more${gentle ? "" : ", and a cold one"}.`]; }
    if (gentle) { setBondRole(npc, "friend"); return [`You and ${npc.name} sign the letter of parting (和离书) and divide the household without rancour. What was a marriage becomes a careful friendship.`]; }
    setBondRole(npc, "enemy");
    return [`The marriage ends in bitterness. ${npc.name} leaves your household vowing never to forgive you — a spouse becomes a foe.`];
  }
  // sever: a friendship, mentorship or sworn oath
  const sworn = !!npc.sworn;
  if (sworn) { c.reputation = Math.max(-50, c.reputation - 3); happy(-4); }
  if (sworn && (PROUD_TEMPERS.has(temper) || rng.random() < 0.3)) {
    npc.sworn = false; npc.mentor = false; npc.affinity = clampN((npc.affinity || 0) - 50, -100, 100);
    setBondRole(npc, "enemy");
    note(c, `Broke the sworn oath with ${npc.name}.`);
    return [`You cut the hem of your robe before ${npc.name}: the oath is dissolved (割袍断义, −3 fame). Your sworn kin does not forgive it — they are now your enemy.`];
  }
  forgetBond(c, npc);
  note(c, `Severed ties with ${npc.name}.`);
  return [sworn ? `You cut the hem of your robe before ${npc.name}: the oath is dissolved (割袍断义, −3 fame). You go your separate ways.`
    : `You let your friendship with ${npc.name} lapse. You are strangers now.`];
}
// The pre-flight refusal for a bond action that is on cooldown or otherwise
// impossible right now, so the interface can explain it without spending a deed.
export function relationActionBlock(c, npc, action) {
  if (action === "askhelp") return familySupportBlock(c, npc);
  if (["guidance", "bodylesson"].includes(action) && tutorBond(npc)) return familyTutelageBlock(c, npc);
  return "";
}
export const MAX_DISCIPLES = 3;
export const getDisciples = c => c.relationships.filter(n => n.role === "disciple" && n.alive);

// Every bond action carries a minimum age (D.SOCIAL_ACTION_AGE_MIN): a toddler can
// babble at their mother, but cannot rebuke a disciple, court, or duel.
export function relationActions(c, npc) {
  const actions = rawRelationActions(c, npc).filter(a => (c.age || 0) >= D.socialAgeMin(a.id) && (!ROMANCE_ACTIONS[a.id] || !kinAgeBlock(c, npc)));
  if (E.canSeekImperialAudience(c, npc)) actions.push({ id: "audience", label: "Seek Imperial Audience 面圣" });
  if (E.canBestowPeerage(c, npc)) actions.push({ id: "enfeoff", label: "Bestow Peerage 封爵" });
  const guidance = E.canGuidePastCeiling(c, npc);
  if (guidance.ok) actions.push({ id: "breakceiling", label: `Guide past realm ceiling (${guidance.costStones} stones)` });
  return actions;
}
// True (with a reason) when you are too young for a social action.
export function socialAgeBlock(c, action) {
  const min = D.socialAgeMin(action);
  return (c.age || 0) < min ? `You are too young for that yet — it must wait until you are ${min}.` : "";
}
function rawRelationActions(c, npc) {
  const role = E.isCompanion(npc) ? "companion" : E.effectiveRole(npc);
  if (role === "nemesis") {
    return [
      { id: "taunt", label: "Trade barbs" },
      { id: "duel", label: "Settle the rivalry (showdown)" },
    ];
  }
  if (role === "disciple") {
    const acts = [{ id: "talk", label: "Check on your disciple" }];
    if (teachableTechs(c).length) acts.push({ id: "teach", label: "Teach a technique" });
    if (methodTeachTarget(c, npc).ok) acts.push({ id: "teachmethod", label: "Impart your breathing method (功法)" });
    acts.push({ id: "guide", label: "Impart cultivation insight" });
    acts.push({ id: "mission", label: "Send on a trial mission" });
    if (c.artifacts && c.artifacts.some(k => !E.isEquipped(c, k))) acts.push({ id: "bestow", label: "Bestow a treasure" });
    acts.push({ id: "gift", label: "Give a gift (5 stones)" });
    acts.push({ id: "spar", label: "Spar" });
    if ((c.abode || 0) > 0) acts.push(npc.resides ? { id: "sendaway", label: "Have them leave your abode" } : { id: "invite", label: "Invite to live at your abode" });
    acts.push({ id: "harsh", label: "Rebuke harshly" });
    if (npc.affinity <= -25) acts.push({ id: "expel", label: c.ownSect ? "Expel from the sect" : "Cast out as disciple" });
    return acts;
  }
  const acts = [];
  acts.push({ id: "talk", label: role === "family" ? "Spend time together" : "Converse" });
  if ((role === "companion" || npc.kin === "Son" || npc.kin === "Daughter") && teachableTechs(c).length)
    acts.push({ id: "teach", label: "Teach a technique" });
  if ((npc.kin === "Son" || npc.kin === "Daughter") && methodTeachTarget(c, npc).ok)
    acts.push({ id: "teachmethod", label: "Impart your breathing method (功法)" });
  if (role !== "enemy") acts.push({ id: "gift", label: "Give a gift (5 stones)" });
  if (role === "master") {
    if (masterTeachable(c, npc).length) acts.push({ id: "seekteaching", label: "Ask to be taught an art" });
    if (c.awakened && c.root && c.root.key !== "none" && bondMethodFor(c, npc)) acts.push({ id: "seekmethod", label: "Ask for a breathing method (功法)" });
    acts.push({ id: "mguidance", label: "Seek their guidance" });
    acts.push({ id: "spar", label: "Spar (a lesson in arms)" });
    acts.push({ id: "askmaster", label: "Ask for cultivation supplies" });
  }
  // Parents, elders and older siblings teach and support you, each by their own means.
  if (tutorBond(npc) && !/nothing left to (teach|learn)/.test(familyTutelageBlock(c, npc)))
    acts.push({ id: "guidance", label: TUTOR_LABEL[tutorBond(npc)] });
  if (tutorBond(npc) && c.awakened && E.canTemperMore(c) && !familyTutorQuality(c, npc).mortal && !familyTutelageBlock(c, npc))
    acts.push({ id: "bodylesson", label: "Request body tempering instruction" });
  // A dao companion or sworn kin who has walked further shares their arts and
  // breathing method as freely as a master would — the bond itself is the lineage.
  if (["companion", "sworn"].includes(tutorBond(npc)) && (npc.realm || 0) > (c.realm || 0)) {
    if (masterTeachable(c, npc).length) acts.push({ id: "seekteaching", label: "Ask to be taught an art" });
    if (c.awakened && c.root && c.root.key !== "none" && bondMethodFor(c, npc)) acts.push({ id: "seekmethod", label: "Ask for their breathing method (功法)" });
  }
  if (familyKinClass(npc) && c.realm > npc.realm && npc.realm < E.npcRealmCap(npc) && npc.lastInsightAge !== c.age && E.npcMethodSpeedMult(npc))
    acts.push({ id: "guide", label: "Guide their cultivation (once per year)" });
  if (familyKinClass(npc)) acts.push({ id: "askhelp", label: "Ask for resources" });
  if (role === "rival" || role === "friend") acts.push({ id: "spar", label: "Spar" });
  // Friend, mentor, sworn sibling and formal master are distinct bonds.
  if (role === "friend" && npc.mentor) acts.push({ id: "mguidance", label: "Seek their guidance (mentor)" });
  if ((role === "friend" || role === "rival") && E.discipleshipFit(c, npc).ok) acts.push({ id: "askdisciple", label: "Ask to become their disciple 拜师" });
  if (role === "friend" && !npc.sworn && (npc.affinity || 0) >= 70 && !BLOOD_KIN.test(npc.kin || "")) acts.push({ id: "swear", label: "Swear brotherhood / sisterhood 结拜" });
  if ((role === "rival" || role === "friend") && !npc.sworn && !courtshipBlock(c, npc))
    acts.push({ id: "court", label: "Confess feelings & court 倾心相求" });
  else if (role === "family" && kinUnionAllowed(c, npc) && !courtshipBlock(c, npc))
    acts.push({ id: "court", label: "Propose a union within the house 近亲联姻" });
  if (role === "companion") {
    if (!npc.married) {
      acts.push({ id: "court", label: "Woo them with sweet words" });
      if (npc.affinity >= 55) acts.push({ id: "propose", label: "Propose marriage" });
    } else {
      acts.push({ id: "dual", label: "Dual cultivate" });
      if (c.age >= 18 && childrenOf(c).length < 10) acts.push({ id: "trychild", label: "Try for a child" });
    }
  }
  if ((role === "companion" || role === "disciple") && (c.abode || 0) > 0)
    acts.push(npc.resides ? { id: "sendaway", label: "Have them leave your abode" } : { id: "invite", label: "Invite to live at your abode" });
  // Every bond can be wounded as well as deepened. A sweetheart not yet wed can be
  // cast off entirely; a friend or rival driven low enough turns to open enmity.
  if (role !== "enemy") acts.push({ id: "harsh", label: role === "companion" && !npc.married ? "Quarrel bitterly" : "Speak harshly" });
  if (role === "companion" && !npc.married) acts.push({ id: "breakup", label: "Break it off" });
  // Every bond not of blood can be ended: a master taken leave of, a friendship,
  // mentorship or sworn oath severed, a marriage dissolved.
  { const sv = severance(c, npc); if (sv) acts.push({ id: sv.id, label: sv.label }); }
  if (role === "enemy") { acts.push({ id: "insult", label: "Threaten them" }); acts.push({ id: "reconcile", label: "Make peace" }); acts.push({ id: "duel", label: "Challenge to a duel" }); }
  return acts;
}

// Confessing to a friend (or a rival grown fond): success turns them into a dao
// companion while every other thread of who they are (office, rank, sect, clan) stays.
function confessToBond(c, npc, rng) {
  const block = courtshipBlock(c, npc);
  if (block) return [block];
  const appBonus = ["striking", "peerless", "immortal"].includes(c.appearanceKey) ? 0.08
    : c.appearanceKey === "hideous" ? -0.06 : 0;
  const chance = clampN(0.28 + Math.max(0, npc.affinity || 0) / 110 + (c.charm || 0) / 220 + appBonus, 0.15, 0.96);
  if (rng.random() < chance) {
    const was = E.effectiveRole(npc);
    if (isKinUnionKin(npc)) {
      npc.bloodKin = bloodKinOf(npc);   // the blood relation outlives any relabelling by marriage
      setBondRole(npc, "companion");
      npc.affinity = clampN((npc.affinity || 0) + 8, -100, 100);
      c.happiness = clampN(c.happiness + 6, 0, 100);
      note(c, `${npc.name}, your ${String(npc.bloodKin).toLowerCase()}, agreed to keep the blood of the house within the house.`);
      return [`In the ancestral hall, before the tablets of your forebears, you and ${npc.name} agree to bind the house's blood closer still. The elders of the house nod — great dynasties have done as much. ${npc.name} is now your dao companion.`];
    }
    setBondRole(npc, "companion");   // an officeholder keeps their seat; they return to you as a companion after office
    npc.affinity = clampN((npc.affinity || 0) + 12, -100, 100);
    c.happiness = clampN(c.happiness + 8, 0, 100);
    note(c, `${npc.name} answered your confession — your ${was === "rival" ? "rivalry" : "friendship"} blossomed into love.`);
    return [rng.choice([
      `Beneath a lantern-lit bridge you finally say it. ${npc.name} is silent a long moment — then laughs softly and takes your hand. "I wondered when you would." What was ${was === "rival" ? "rivalry" : "friendship"} becomes something warmer.`,
      `You confess on the mountain path as the plum petals fall. ${npc.name}'s answer is a quiet "yes", and the years you shared as ${was === "rival" ? "rivals" : "friends"} suddenly read like a long courtship.`,
      `Your words come out clumsy, but ${npc.name} hears what lies beneath them. They lean close: "Then let us walk the Dao together." You have a dao companion.`,
    ])];
  }
  const warm = (npc.affinity || 0) >= 20;
  npc.affinity = clampN((npc.affinity || 0) + (warm ? 2 : -2), -100, 100);
  c.happiness = clampN(c.happiness - 2, 0, 100);
  return [warm
    ? `${npc.name} hears you out with a gentle smile, then shakes their head. "I treasure what we have — let it stay as it is, for now." The friendship, at least, is unharmed.`
    : `${npc.name} looks startled and steps back. "I… did not see you that way." An awkwardness settles between you.`];
}

// Matters of the heart are gated to the coming-of-age, however they are reached
// (UI button, a stray event, or an inherited bond) — enforced here, not just in
// the interface, so the rule holds across every system.
const ROMANCE_ACTIONS = { court: 1, propose: 1, dual: 1, trychild: 1 };
function talkLines(npc) {
  const n = npc.name;
  switch (E.isCompanion(npc) ? "companion" : E.effectiveRole(npc)) {
    case "family":
      if (["Son", "Daughter"].includes(npc.kin)) return [
        `You watch ${n} practise stances in the courtyard and offer encouragement.`,
        `You spend an afternoon with ${n}, trading riddles and stories of distant peaks.`,
      ];
      return [
        `You share tea and quiet news with ${n}, letting the noise of the cultivation world fade.`,
        `You sit by ${n}'s hearth and listen as they recall the old household.`,
      ];
    case "companion": return [
      `You and ${n} linger beneath the eaves watching the clouds drift.`,
      `You share mountain tea with ${n} and talk about where to go next.`,
      `${n} leans close to trade quiet laughter and plans for the years ahead.`,
    ];
    case "disciple": return [
      `You inspect ${n}'s forms and ask after their meridians.`,
      `You walk the terrace with ${n}, answering their halting questions about the Dao.`,
    ];
    case "master": return [
      `You pour tea for ${n} and listen to stories of cultivators long turned to dust.`,
      `${n} remarks on a tiny flaw in your stance that you had never noticed.`,
    ];
    default: return [
      `You share a hot meal with ${n} and trade rumours from the road.`,
      `You pass a lively hour with ${n}, trading barbs and hard-won lessons.`,
      `${n} points out the safest route through a pass you both know.`,
    ];
  }
}

/* ------------------ character-aware relationship prose -------------------- *
 * The same deed lands differently on a jovial friend and a ruthless rival, on a
 * junior who stands three realms beneath you and an elder who watched empires
 * fall. Each action draws from a pool built from the NPC's temperament (性情),
 * the realm gap between you, your karma, and their role — so a long life of
 * small kindnesses and cruelties reads as a life, not a loop. `{n}` = their name. */
const TEMPER_LINES = {
  talk: {
    righteous: ["{n} speaks earnestly of a village they once shielded from bandits, then asks — quite seriously — what you would have done.", "{n} rails against a sect that sells its pills to warlords. By the third cup you are both planning, half in jest, how to stop them."],
    ambitious: ["{n} sketches the realm's power-map in spilled wine — who rises, who falls, and where the two of you might stand in a century.", "{n} asks pointed questions about your breakthroughs, filing each answer away like a merchant counting stock."],
    ruthless: ["{n} recounts a duel in flat, unhurried detail, down to the sound the loser made. They watch your face the whole time.", "{n} says little, but what they say is honest to the bone. In their way, that is a gift."],
    prideful: ["{n} speaks of their lineage at length and your own not at all — yet lingers long after the tea is cold.", "{n} corrects a phrase in your recitation, then — almost grudgingly — admits your sword-form has improved."],
    cunning: ["{n} trades you three rumours, at least one of which is a lie. Picking out which is half the pleasure.", "{n} laughs at all the right moments and remembers everything you say. You leave unsure who learned more."],
    loyal: ["{n} asks after everyone you have ever mentioned to them, by name, and listens to every answer.", "{n} tells you plainly that whatever comes, they will stand at your side. They say it like a fact about the weather."],
    jovial: ["{n} drags you to a riverside stall, orders far too much wine, and has three strangers singing before midnight.", "{n} tells a story so outrageous you are certain it is false — until they produce the dragon-scale to prove it."],
    reclusive: ["{n} barely speaks, but the silence you share on the cliff-edge is the most restful hour you have known in years.", "{n} shows you a hidden spring they have never shown anyone. They do not explain why you."],
    vengeful: ["{n} speaks of an old wrong done to them, voice low and steady. You recognise the shape of a grudge decades in the forging.", "{n} thanks you for a small kindness you had long forgotten. They have, apparently, forgotten nothing."],
    eccentric: ["{n} insists the moon owes them money and spends the evening drafting a formal grievance. You help with the calligraphy.", "{n} answers every question with a question, and somehow you come away understanding more than when you arrived."],
  },
  gift: {
    righteous: ["{n} accepts your stones only after promising to spend half on a village orphanage.", "{n} bows stiffly. \"I will repay this.\" You know they will, to the last copper."],
    ambitious: ["{n} weighs the pouch in one hand and smiles. \"An investment. Wise. I remember my investors.\"", "{n} pockets the stones with a quick, calculating nod — you have moved up a rung in their private ledger."],
    ruthless: ["{n} takes the gift without thanks — but you notice, later, that no one on the road troubles you this season.", "{n} looks at the stones, then at you. \"What do you want?\" When you say \"nothing\", they seem genuinely puzzled."],
    prideful: ["{n} protests that they need no charity — and tucks the pouch into their sleeve all the same.", "{n} accepts with a lofty nod, as though bestowing a favour by receiving one."],
    cunning: ["{n} accepts with honeyed thanks and, within the week, has somehow turned your five stones into fifteen.", "{n} turns the pouch over, looking for the hook. Finding none, they grin. \"I'll owe you, then. Dangerous thing, to be owed by me.\""],
    loyal: ["{n} holds the pouch as if it were a jade heirloom. You suspect they will never spend it.", "{n} presses a hand to their heart. \"You did not need to.\" You did not. That is the point."],
    jovial: ["{n} whoops, spends it all on a feast that very night, and insists you come eat your own gift.", "{n} claps you on the back hard enough to bruise. \"Next round's on me — with your money!\""],
    reclusive: ["{n} nods once and sets the pouch on a shelf. Months later you find they used it to plant you a spirit-herb bed.", "{n} receives the stones in silence, but a carved wooden crane appears on your doorstep the following spring."],
    vengeful: ["{n} accepts warmly. Of all things, they keep a ledger of kindnesses as carefully as of wrongs.", "{n} looks at you a long moment. \"I will remember this.\" From them, it is the warmest thing they could say."],
    eccentric: ["{n} plants the spirit stones in a flowerpot, convinced they will grow. Strangely, something does.", "{n} thanks you profusely, then gives you a live frog in return. It seems to be a great honour."],
  },
  court: {
    righteous: ["You and {n} spend the day mending a mortal ferryman's boat. Somewhere between the planks and the pitch, their hand finds yours.", "{n} speaks of the kind of world they want to build. You realise you would like to build it with them."],
    ambitious: ["You and {n} climb to the highest peak in the region just to see who reaches it first. At the summit, breathless, neither of you looks at the view.", "{n} speaks of a future in which you both stand at the realm's summit. In their mouth, it sounds like a love poem."],
    ruthless: ["{n} lets you see, for a single unguarded moment, the person beneath the blade. Then the mask returns — but they lean against your shoulder.", "You sit with {n} as they clean their sword. It is, you slowly realise, their way of saying they trust you."],
    prideful: ["{n} pretends not to have noticed the poem you left, but you catch them reciting it under their breath.", "{n} accepts your company as though it were their due — then shyly asks whether you will come again tomorrow."],
    cunning: ["{n} spins a hundred clever words around you, then — almost by accident — says one true one. They look as startled as you.", "You and {n} play weiqi by lamplight. They let you win. You let them see you know. Both of you laugh."],
    loyal: ["{n} has kept every token you ever gave them, in a little lacquer box. They show it to you without a word.", "{n} speaks of forever as though it were a modest, reasonable thing to promise."],
    jovial: ["{n} drags you into a lantern-festival dance, and you are both terrible at it, and it is perfect.", "{n} laughs until they weep at your terrible joke, then kisses your cheek. \"Tell it again.\""],
    reclusive: ["{n} lets you sit with them in their mountain retreat. No one else is ever permitted there. You understand what is being said.", "{n} says perhaps ten words all evening. Three of them are your name."],
    vengeful: ["{n} confides the oldest wound they carry. In laying it in your hands, they lay something else there too.", "{n} tells you, very quietly, that anyone who harms you will answer to them. It is the strangest love-vow you have ever heard."],
    eccentric: ["{n} composes you a song in a language they invented that morning. It rhymes, apparently.", "{n} takes you stargazing and renames a constellation after you. The astronomers' guild is furious."],
  },
  dual: {
    righteous: ["{n}'s qi is clean and straight as a bamboo spine; yours steadies against it, every impurity rinsed away.", "Breathing with {n}, you feel their unbending will wrap your meridians like a shield."],
    ambitious: ["{n} drives the cycle hard, pushing both your circulations to the edge — and over it. You emerge flushed and sharper.", "{n}'s qi climbs like a spiralling hawk, and drags yours up into the heights with it."],
    ruthless: ["{n}'s qi is a cold, keen edge; meeting it tempers your own like quench-water on hot steel.", "There is no softness in {n}'s qi, only precision — and in that precision, a strange intimacy."],
    prideful: ["{n} refuses to let their circulation lag behind yours, and so the two of you rise together, stubbornly in step.", "{n}'s qi is proud and bright; it does not yield, but it does, at last, entwine."],
    cunning: ["{n} weaves their qi through yours with intricate little feints, guiding it down channels you never knew you had.", "{n}'s qi slides through your meridians like a sly smile, loosening knots you had forgotten were there."],
    loyal: ["{n}'s qi waits for yours at every turning, patient as a lantern left burning in a window.", "Breathing with {n} is like coming home: their qi knows exactly where you are weakest, and shelters it."],
    jovial: ["{n}'s qi is warm and bubbling as spring-water; you both end the session laughing for no reason at all.", "{n} hums as you circulate, and somehow your qi falls into the rhythm of the tune."],
    reclusive: ["{n}'s qi is a deep, still pool. Sinking into it, you find a silence you did not know you lacked.", "Palm to palm with {n}, the world falls away entirely — there is only breath, and theirs, and yours."],
    vengeful: ["{n}'s qi burns hot and banked; in your embrace it softens to the glow of coals at dawn.", "Something fierce in {n}'s qi gentles against yours, and for an hour their old grudges are forgotten."],
    eccentric: ["{n}'s qi flows backward, sideways and occasionally in spirals. Bafflingly, your cultivation surges.", "{n} insists you dual-cultivate upside-down on a waterfall ledge. It works better than it has any right to."],
  },
  spar_win: {
    ruthless: ["You strike the blade from {n}'s hand. They regard you with something cold and new: respect.", "{n} tastes blood, wipes it away, and nods once. \"Good. You finally struck to kill.\""],
    prideful: ["{n} yields through clenched teeth. You suspect they will train twice as hard this year, just to wipe the memory away.", "{n} bows stiffly in defeat. You will hear about the rematch for a decade."],
    jovial: ["{n} flops onto the grass, laughing. \"Again! No — wine first, then again!\"", "{n} toasts your victory so loudly the whole valley hears of it."],
    vengeful: ["You best {n} cleanly. They smile — but you see them write something down afterward.", "{n} accepts the loss with grace, then asks, very precisely, how you did the third move."],
    eccentric: ["{n} declares your winning strike 'philosophically incorrect' and demands a recount.", "Defeated, {n} awards you a prize: a single, perfect pinecone. You are oddly touched."],
  },
  spar_lose: {
    righteous: ["{n} stops their palm a hair from your heart, then helps you up. \"Your footwork betrays you. I'll show you.\"", "{n} defeats you and spends the next hour patiently explaining exactly how."],
    ambitious: ["{n} wins and immediately asks for a rematch at double the stakes. They are already planning the next rung.", "{n} pins you, then whispers: \"In ten years, you'll beat me. Make sure I'm watching.\""],
    cunning: ["{n} beats you with a trick so shameless you can only laugh as you pick yourself out of the mud.", "{n} feints left, feints right, and you lose to a move that never actually happens."],
    loyal: ["{n} puts you down hard, then refuses to leave until your bruises are bound.", "{n} wins, but insists the fight was closer than it was. You love them a little for the lie."],
    reclusive: ["{n} ends the bout in one silent motion and returns to their meditation as though nothing occurred.", "{n} defeats you without seeming to move. Later, you realise they were teaching."],
  },
  taunt: {
    righteous: ["{n} names every life your feud has cost, one by one, and asks if you are proud. You have no clean answer.", "{n} declares before witnesses that your path is crooked and they will straighten it with their sword."],
    ambitious: ["{n} boasts of a breakthrough you have not yet matched. You counter with a treasure they have not yet found. The ledger grows.", "{n} sneers that you are a rung on their ladder — merely one they have not yet stepped on."],
    ruthless: ["{n} sends you a single severed lock of your own hair, taken while you slept. A promise, not a threat.", "{n} smiles thinly and lists the people you love, slowly, in alphabetical order."],
    prideful: ["{n} refuses even to look at you, addressing all their insults to a point a little above your head.", "{n} declares you unworthy of their blade — then spends an hour explaining exactly why, in exhaustive detail."],
    cunning: ["{n} spreads a rumour you once lost a duel to a goose. Half the market now believes it.", "You trade barbs with {n} by letter, each page an elegant little knife. Neither of you wins; both of you keep every one."],
    loyal: ["{n} swears again, before the ancestral tablets of the one you wronged, that this ends only in blood.", "{n} does not rage. They simply remind you of the name you took from them, and walk away."],
    jovial: ["{n} laughs in your face — a big, warm, terrible laugh — and toasts the day they bury you.", "{n} sends you a gift basket every new year. Each one contains something faintly insulting. You have come to look forward to them."],
    reclusive: ["{n} answers your provocation with three words carved into a mountainside where you are sure to see them.", "{n} replies to your barbs with silence so total it feels like a verdict."],
    vengeful: ["{n} recites the old grudge word for word, as fresh as the day it was born. The years have only sharpened it.", "{n} hisses that they have kept a lamp burning for every year you have lived since the wrong. It is a great many lamps."],
    eccentric: ["{n} challenges you to a poetry duel, loses deliberately, and declares that a moral victory. You are still not sure what happened.", "{n} has commissioned an opera about your feud. You are the villain. It is selling well."],
  },
  reconcile_ok: {
    righteous: ["{n} studies your face for a long time. \"A man can change. I will watch to see if you have.\" The feud ends — on probation.", "{n} accepts your apology formally, before witnesses, and the old enmity is buried with proper rites."],
    vengeful: ["{n}, of all people, sets the grudge down. Their hands shake as they do it. Neither of you speaks of it again.", "{n} burns the ledger in which they had written your name. The ash drifts between you like snow."],
    jovial: ["{n} hears you out, then bursts out laughing and pours two cups. \"Life's too long for this. Drink!\"", "{n} accepts with a bear-hug that cracks something in your back. Enemies to drinking-companions in an evening."],
    loyal: ["{n} accepts — not for your sake, but for those you both love. It will do.", "{n} clasps your forearm in the old soldiers' way. The feud ends there, and holds."],
    cunning: ["{n} accepts your olive branch with a smile you do not entirely trust. Still — peace is peace.", "{n} agrees to peace and names three favours you will owe them. Cheap, at the price."],
  },
  reconcile_fail: {
    ruthless: ["{n} does not even answer. They simply draw a line across their throat and leave.", "{n} lets the silence stretch until it becomes an answer."],
    prideful: ["{n} turns their back mid-sentence. You are not worth the dignity of a refusal.", "{n} laughs once, coldly. \"Peace? You have not yet earned the right to beg.\""],
    vengeful: ["{n} spits at your feet. \"When I have taken from you what you took from me, then we will speak of peace.\"", "{n} tears your letter in half without reading it, and sends back the pieces."],
    cunning: ["{n} pretends to consider your offer for a month, then reveals they used the time to turn two of your allies.", "{n} smiles, agrees, and is gone by morning — along with your best map."],
  },
};
const fillN = (s, npc) => s.replace(/\{n\}/g, npc.name);
function moodPool(c, npc, action) {
  const pool = ((TEMPER_LINES[action] || {})[E.npcTemperament(npc)] || []).slice();
  const gap = (c.realm || 0) - (npc.realm || 0), n = "{n}";
  if (action === "talk" || action === "gift") {
    if (gap >= 3) pool.push(`${n} can hardly meet your eyes — between your realms lies a gulf like the sky above a well, and even small talk feels like an audience.`, `${n} treasures every word you spare them. To a ${D.REALMS[npc.realm || 0][0]} cultivator, a ${D.REALMS[c.realm || 0][0]} sage's attention is weather that shapes a whole season.`);
    if (gap <= -3) pool.push(`${n} speaks with the patience of one who has watched many like you climb — and many fall.`, `${n} answers your questions as a mountain answers rain: unhurried, and only when it pleases.`);
    if ((c.karma || 0) <= -40) pool.push(`${n} laughs a little too quickly at your jests. Your reputation for cruelty sits at the table like a third guest.`);
    if ((c.karma || 0) >= 40) pool.push(`${n} confides in you easily — in the places they have travelled, your name is spoken kindly.`);
    if (npc.married) pool.push(`${n} rests their head on your shoulder and recounts, with fond exaggeration, the day the two of you were wed.`);
    if ((c.realm || 0) >= 6) pool.push(`Centuries of solitude have made such ordinary hours rare. With ${n}, you remember how to be merely a person for an afternoon.`);
  }
  if (action === "dual" && (c.realm || 0) >= 5) pool.push(`Your Nascent Soul and ${n}'s spirit meet in the space behind your eyes; for a moment you share a single, vast perception of the heavens.`);
  return pool.map(s => fillN(s, npc));
}
const voiced = (c, npc, action, rng, base) => rng.choice(base.concat(moodPool(c, npc, action)));

export function doRelationAction(c, npc, action, rng) {
  if (ROMANCE_ACTIONS[action] && kinAgeBlock(c, npc)) return [kinAgeBlock(c, npc)];
  if (ROMANCE_ACTIONS[action] && c.age < D.ageMin("romance"))
    return ["You are too young yet for matters of the heart — such bonds must wait until you come of age."];
  const ageBlock = socialAgeBlock(c, action);
  if (ageBlock) return [ageBlock];
  const socialMult = Math.max(0.5, 1 + (E.birthModifiers(c).socialBonus || 0));
  const adj = d => { const scaled = d > 0 ? Math.max(1, Math.round(d * socialMult)) : d; npc.affinity = clampN(npc.affinity + scaled, -100, 100); };
  const happy = n => { c.happiness = clampN(c.happiness + n, 0, 100); };
  switch (action) {
    case "audience": return E.seekImperialAudience(c, npc).messages;
    case "enfeoff": return E.bestowPeerage(c, npc).messages;
    case "breakceiling": return E.guideNpcBeyondCeiling(c, npc, rng);
    case "taunt": {
      adj(-rng.randint(2, 6)); happy(rng.random() < 0.5 ? 2 : -2);
      const grudge = npc.grudge || "the wrong neither of you will forget";
      return [voiced(c, npc, "taunt", rng, [
        `You and ${npc.name} trade venomous barbs over your old grudge (${grudge}). The rivalry sharpens.`,
        `You send ${npc.name} a letter that is courteous in every word and murderous in every line. Their reply, about ${grudge}, is worse.`,
        `Across a crowded auction hall you and ${npc.name} outbid each other for a trinket neither of you wants — purely out of spite.`,
      ])];
    }
    case "talk":
      adj(rng.randint(3, 8)); happy(2);
      if ((c.age || 0) < 4) return [rng.choice([
        `You babble happily at ${npc.name} and grab a fistful of their sleeve.`,
        `${npc.name} lifts you up; you squeal, then fall asleep against their shoulder.`,
        `You toddle after ${npc.name} on unsteady legs until they scoop you up, laughing.`,
      ])];
      return [voiced(c, npc, "talk", rng, talkLines(npc))];
    case "gift":
      if (c.spiritStones < 5) return ["You cannot spare even 5 spirit stones."];
      c.spiritStones -= 5; adj(rng.randint(6, 12)); happy(2);
      if (npc.nid != null) E.grantFavor(c, npc);
      return [voiced(c, npc, "gift", rng, [
        `You leave a pouch of spirit stones with ${npc.name}, who promises to put them to good use.`,
        `${npc.name} accepts your gift of spirit stones and bows warmly.`,
        `You press five spirit stones into ${npc.name}'s palm. Their surprised smile stays with you.`,
      ])];
    case "bodylesson":
      if (!c.awakened || !E.canTemperMore(c)) return ["You cannot temper further right now."];
      return familyTutelage(c, npc, rng, adj, true);
    case "guidance": {
      if (tutorBond(npc)) return familyTutelage(c, npc, rng, adj);
      adj(2);
      if (rng.random() < 0.5) { cap(c, "comprehension", 1); return [`${npc.name} shares hard-won cultivation wisdom.`]; }
      return [`${npc.name} tells old stories of the family's cultivators.`];
    }
    case "askdisciple": return E.requestDiscipleship(c, npc, rng);
    case "swear": {
      if (npc.sworn) return [`You and ${npc.name} are already sworn kin.`];
      npc.sworn = true; adj(10); happy(5);
      note(c, `Swore brotherhood with ${npc.name}.`);
      return [`Before heaven and earth you and ${npc.name} light incense and swear to be kin in all but blood. Your friend is now your Sworn Sibling.`];
    }
    // ---- with your master ----
    case "seekteaching": {
      E.ensureNpcProfile(npc, rng);   // a master must have their own repertoire to teach from
      const teachable = masterTeachable(c, npc);
      if (!teachable.length) { adj(1); cap(c, "comprehension", 1); return [`${npc.name} has passed on every art they know — there is nothing left to teach, though they offer a subtle pointer.`]; }
      if (rng.random() < 0.4 + npc.affinity / 250 + c.comprehension / 400) {
        const t = rng.choice(teachable); c.techniques.push(t); adj(3); happy(3);
        note(c, `${npc.name} taught you ${D.TECHNIQUES[t][0]}.`);
        const left = teachable.length - 1;
        return [`${npc.name} judges you ready and imparts one of their own arts, the ${D.TECHNIQUES[t][0]}. (${D.TECHNIQUES[t][4]})${left ? "" : " It is the last art they have to give."}`];
      }
      adj(1); return [`"Not yet," ${npc.name} says. "Temper your foundation, and ask again." (Raise your bond and comprehension.)`];
    }
    case "seekmethod": {
      const key = bondMethodFor(c, npc);
      if (!key) { adj(1); return [`${npc.name} has no breathing method left to give that would suit you.`]; }
      // A methodless disciple is taught out of duty; a better method must be earned.
      if (E.canCultivateQi(c).ok && rng.random() >= 0.35 + (npc.affinity || 0) / 250 + c.comprehension / 500) {
        adj(1); return [`"You have a method. Master it before you reach for another," ${npc.name} says. (Raise your bond and comprehension.)`];
      }
      adj(2);
      return [`${npc.name} sets a worn jade slip in your hands and corrects your breathing until it flows true.`, ...E.learnCultivationMethod(c, key, `taught by ${npc.name}`)];
    }
    case "mguidance": {
      adj(rng.randint(2, 4));
      // A disciple with a root but no breathing method: the master imparts one.
      if (c.awakened && c.root.key !== "none" && !E.canCultivateQi(c).ok) {
        const key = masterMethodFor(c, npc);
        if (key) return [`${npc.name} watches you flounder for breath, then sighs and recites a breathing method line by line until you have it by heart.`, ...E.learnCultivationMethod(c, key, `taught by ${npc.name}`)];
      }
      const t = E.npcTemperament(npc), surpassed = (c.realm || 0) >= (npc.realm || 0);
      if (rng.random() < 0.5) {
        cap(c, "comprehension", rng.randint(1, 2));
        return [rng.choice([
          `${npc.name} unravels a knot in your understanding of the dao.`,
          t === "eccentric" ? `${npc.name} answers your question by dropping a teacup. You stare at the shards for an hour — and then, suddenly, you understand.`
            : t === "ruthless" || t === "prideful" ? `${npc.name} dismantles your reasoning without mercy, piece by piece, until only the true part remains standing.`
            : `${npc.name} draws a single character in the sand and waits. When you see it, the knot in your understanding falls open.`,
          surpassed ? `Though your realm now matches or exceeds theirs, ${npc.name}'s centuries of experience find the flaw your power had papered over.`
            : `${npc.name} asks you three questions. The third one you cannot answer — and in failing, you learn.`,
        ])];
      }
      if (E.canCultivateQi(c).ok) {
        c.qi += E.qiToNext(c) * 0.15; advanceStages(c);
        return [rng.choice([
          `${npc.name} corrects your qi-circulation; your cultivation settles and deepens.`,
          `${npc.name} lays two fingers on your back and nudges a stray current of qi home. Your dantian hums with relief.`,
          t === "righteous" || t === "loyal" ? `${npc.name} sits with you through the night, breathing beside you until your rhythm matches theirs.` : `${npc.name} watches you circulate, then snorts and fixes three mistakes with three sharp taps.`,
        ])];
      }
      cap(c, "soul", 1);
      return [rng.choice([
        `${npc.name} speaks of their own master, long ago. The lineage's weight steadies your heart.`,
        `${npc.name} shows you the scar their master gave them, and tells you how they earned it. You understand that you are part of a chain.`,
      ])];
    }
    case "askmaster": {
      if (rng.random() < 0.4 + npc.affinity / 300) {
        const r = rng.random();
        if (r < 0.4) { const g = rng.randint(15, 50); c.spiritStones += g; adj(-2); return [`${npc.name} presses ${g} spirit stones into your hand. "Spend it on your cultivation, not wine."`]; }
        if (r < 0.7) { c.pills += rng.randint(1, 3); adj(-2); return [`${npc.name} gifts you a small jar of pills from their own stores.`]; }
        return [`${npc.name} bestows a treasure upon you.`].concat(E.acquireArtifact(c, E.randomArtifact(c, rng)));
      }
      adj(-2); return [`${npc.name} swats the back of your head. "A cultivator earns their own fortune."`];
    }
    case "teachmethod": {
      const tgt = methodTeachTarget(c, npc);
      if (!tgt.ok) return [tgt.reason];
      const m = tgt.method;
      const prev = E.methodOf(npc.methodKey);
      npc.methodKey = m.key;
      const comp = E.npcMethodCompatibility(npc, m.key, rng);
      adj(4 + m.tier * 2); happy(3);
      note(c, `Imparted the ${m.name} to ${npc.name}.`);
      const pace = E.npcMethodSpeedMult(npc);
      const lines = [`☯ Breath by breath, you walk ${npc.name} through the ${m.name} (${m.cn})${prev ? `, replacing their ${prev.name}` : ""}. Root resonance: ${comp.label} (${comp.cn}).`];
      lines.push(comp.usable ? `Their cultivation now runs ×${pace.toFixed(2)} as fast, and their gratitude runs deeper still.` : `But it fights their root — they keep the chant out of love, not progress.`);
      return lines;
    }
    // ---- with your disciple ----
    case "guide": {
      if (familyKinClass(npc)) {
        if (!npc.alive || c.realm <= npc.realm || npc.realm >= E.npcRealmCap(npc) || npc.lastInsightAge === c.age || !E.npcMethodSpeedMult(npc))
          return ["They cannot benefit from further instruction this year."];
        npc.lastInsightAge = c.age;
        npc.cultProgress = (npc.cultProgress || 0) + 1;
        const step = E.advanceNpc(npc, rng, c.world);
        adj(3);
        return [npc.name + (step === "realm" ? " breaks through to " + E.npcRealmName(npc) : " gains cultivation insight under your guidance") + "."];
      }
      npc.power = (npc.power || 1) * rng.uniform(1.05, 1.12); adj(rng.randint(3, 7)); happy(2);
      if (rng.random() < 0.3) { c.reputation += 1; if (c.ownSect) c.ownSect.prestige += 3; }
      const gap = (c.realm || 0) - (npc.realm || 0), t = E.npcTemperament(npc);
      const pool = [
        `You personally guide ${npc.name}'s cultivation; they grow stronger and more devoted to you.`,
        `You walk ${npc.name} through the same bottleneck that once cost you a decade. They clear it in a season, and bow until their forehead touches stone.`,
        `You set ${npc.name} to meditate beneath a waterfall and correct their posture with a pebble flicked from fifty paces. By dusk, their qi runs clean.`,
      ];
      if (gap >= 4) pool.push(`To ${npc.name}, a lesson from a ${D.REALMS[c.realm || 0][0]} master is like being handed a lamp in a cave they did not know was dark.`);
      if (t === "ambitious" || t === "prideful") pool.push(`${npc.name} drinks in your instruction greedily and demands more. You recognise that hunger — it was once yours.`);
      if (t === "reclusive" || t === "loyal") pool.push(`${npc.name} absorbs your teaching in perfect silence, then repeats it back flawlessly a month later, deepened by their own insight.`);
      if (t === "eccentric") pool.push(`${npc.name} misunderstands your lesson entirely — and invents something better. You pretend that was the plan.`);
      if ((c.karma || 0) <= -40) pool.push(`You teach ${npc.name} as you were taught: harshly, efficiently. They grow strong. You try not to notice how they flinch.`);
      return [`${rng.choice(pool)} (${E.npcStatus(npc)})`];
    }
    case "mission": {
      const r = rng.random();
      if (r < 0.55) { const g = rng.randint(8, 24) * (c.realm + 1); c.spiritStones += g; npc.power = (npc.power || 1) * 1.04; adj(3); if (c.ownSect) c.ownSect.prestige += 4; return [`${npc.name} returns from the trial victorious, laying ${g} spirit stones at your feet and the richer for the experience.`]; }
      if (r < 0.82) { const h = rng.randint(3, 8); c.herbs += h; adj(2); return [`${npc.name} returns from the trial with ${h} spirit herbs and a head full of road-tales.`]; }
      npc.power = Math.max(1, (npc.power || 1) * 0.85); adj(-2); happy(-3); return [`${npc.name} returns from the trial battered and humbled, having barely escaped with their life. You tend their wounds.`];
    }
    case "bestow": {
      const spare = c.artifacts.find(k => !E.isEquipped(c, k));
      if (!spare) return ["You have no spare treasure to bestow."];
      c.artifacts.splice(c.artifacts.indexOf(spare), 1);
      if (c.refinement) delete c.refinement[spare];
      npc.power = (npc.power || 1) * 1.25 + 10; adj(rng.randint(8, 15)); happy(4); c.karma += 2;
      note(c, `Bestowed the ${D.ARTIFACT_BY_KEY[spare][1]} upon ${npc.name}.`);
      return [`You bestow the ${D.ARTIFACT_BY_KEY[spare][1]} upon ${npc.name}. They kowtow, overcome, and grow markedly stronger.`];
    }
    case "askhelp": return askFamilySupport(c, npc, rng, adj);
    case "spar": {
      const win = E.power(c) * rng.uniform(0.85, 1.2) >= npc.power * rng.uniform(0.85, 1.2);
      adj(win ? rng.randint(2, 6) : rng.randint(-3, 2)); happy(1);
      const base = win
        ? [`You best ${npc.name} in a friendly bout; they respect you for it.`, `Your palm stops a finger's breadth from ${npc.name}'s throat. They grin and raise both hands.`]
        : [`${npc.name} gets the better of you. Humbling, but instructive.`, `${npc.name} sends you skidding across the training ground. You rise laughing, and a little wiser.`];
      if (npc.role === "master") base.push(win ? `For the first time, you land a clean blow on ${npc.name}. They look at the bruise with open pride.` : `${npc.name} disarms you with a twig and a sigh. "Again," they say, "and this time, think."`);
      return [voiced(c, npc, win ? "spar_win" : "spar_lose", rng, base)];
    }
    case "dual": {
      adj(rng.randint(3, 7)); happy(4);
      if (!E.canCultivateQi(c).ok) return [rng.choice(talkLines(npc))];
      c.qi += E.qiToNext(c) * 0.06;
      advanceStages(c);
      return [voiced(c, npc, "dual", rng, [
        `You and ${npc.name} sit palm to palm, breathing as one as qi coils through your meridians.`,
        `In quiet harmony, your qi and ${npc.name}'s answer each other like twin strings on a guqin.`,
        `Hours pass in shared meditation. When you open your eyes, ${npc.name} smiles.`,
      ])];
    }
    case "court": {
      if (!E.isCompanion(npc)) return confessToBond(c, npc, rng);
      const g = rng.randint(4, 9) + Math.floor(c.charm / 25); adj(g); happy(3);
      const lines = [voiced(c, npc, "court", rng, [
        `You walk beneath the plum blossoms with ${npc.name}, speaking softly of futures that might be shared.`,
        `You bring ${npc.name} a pressed mountain blossom and a verse you polished half the night.`,
        `You and ${npc.name} trade unguarded truths by lantern-light. Their gaze lingers as you part.`,
      ])];
      if (npc.affinity >= 55 && !npc.married) lines.push(`${npc.name}'s eyes shine when they meet yours — they would say yes, were you to ask.`);
      return lines;
    }
    case "propose":
      if (npc.married) return [`You and ${npc.name} are already wed.`];
      if (npc.affinity < 55) { adj(-4); happy(-4); return [`You drop to one knee too soon — ${npc.name} falters, then gently declines. You court them a while longer.`]; }
      return marry(c, npc, rng);
    case "trychild": return tryForChild(c, npc, rng);
    case "invite": npc.resides = true; E.syncHousehold(c); adj(rng.randint(4, 8)); happy(3); return [`${npc.name} moves into your cave abode. ${E.effectiveRole(npc) === "disciple" ? "They will tend its spirit fields and grow in its dense qi." : "It feels far more like a home now."}`];
    case "sendaway": npc.resides = false; E.syncHousehold(c); adj(-rng.randint(1, 3)); return [`${npc.name} packs their things and leaves your abode.`];
    case "insult": adj(-rng.randint(4, 10)); happy(1); return [`You hurl threats at ${npc.name}. The feud festers.`];
    case "harsh": {
      adj(-rng.randint(7, 15)); happy(-rng.randint(1, 3));
      const lines = [rng.choice([
        `Your words cut deep. ${npc.name} sets down their tea and goes still.`,
        `You rebuke ${npc.name} before they can explain. Their answer is a stiff bow.`,
        `${npc.name} stops arguing and turns away in cold silence.`,
      ])];
      // A light bond driven deep into resentment curdles into open enmity; blood,
      // marriage vows and a master's standing endure a sharp tongue without breaking.
      const bond = E.effectiveRole(npc);
      const canSour = bond === "friend" || bond === "rival" || (E.isCompanion(npc) && !npc.married);
      if (canSour && npc.affinity <= -45 && rng.random() < 0.6) {
        setBondRole(npc, "enemy"); delete npc.kin; npc.married = false; npc.resides = false; E.leaveHousehold(npc);
        lines.push(`Something breaks between you for good. ${npc.name} now numbers among your enemies.`);
      }
      return lines;
    }
    case "breakup": {
      if (npc.married) return [`You and ${npc.name} are wed — parting is no longer so simple a thing.`];
      happy(-rng.randint(2, 6));
      if (npc.bloodKin) { setBondRole(npc, "family"); npc.kin = npc.bloodKin; delete npc.bloodKin; adj(-rng.randint(5, 15));
        return [`You end the courtship with ${npc.name}. Between kin there is no walking away: ${npc.name} is simply your ${npc.kin.toLowerCase()} again.`]; }
      if (rng.random() < 0.45) { setBondRole(npc, "enemy"); delete npc.kin; npc.resides = false; adj(-rng.randint(20, 40)); return [`You break it off with ${npc.name}. They do not take it kindly — a sweetheart becomes a foe.`]; }
      setBondRole(npc, "friend"); npc.affinity = clampN(Math.min(npc.affinity, 20), -100, 100);
      return [`You gently end your courtship with ${npc.name}. The romance fades, though a wary friendship remains.`];
    }
    case "leavemaster": case "sever": case "divorce": return severTies(c, npc, action, rng);
    case "expel": {
      if (npc.role !== "disciple") return ["They are not your disciple to expel."];
      npc.role = "enemy"; npc.resides = false; delete npc.kin; adj(-rng.randint(15, 30)); happy(-2);
      note(c, `Severed master–disciple ties with ${npc.name}.`);
      return [`You strike ${npc.name}'s name from the rolls and cast them out. A disgraced disciple seldom forgives — you have made an enemy.`];
    }
    case "reconcile":
      if (rng.random() < 0.35 + c.charm / 300) {
        const line = voiced(c, npc, "reconcile_ok", rng, [`Against all odds, ${npc.name} accepts your olive branch. Enemy becomes friend.`, `You and ${npc.name} share a jar of bitter wine at the crossroads where it all began. By the bottom of it, the old feud is only a story.`]);
        setBondRole(npc, "friend"); npc.affinity = 15; return [line];
      }
      adj(-3);
      return [voiced(c, npc, "reconcile_fail", rng, [`${npc.name} spits at your feet. Some grudges do not heal.`, `${npc.name} hears you out in stony silence, then shuts the gate in your face.`])];
    case "duel": {
      const fightRes = E.fight(c, rng, [npc.name, npc.power, (c.realm + 1) * 6, "rogue"]);
      const res = ["You challenge " + npc.name + " to settle things with qi and steel!"].concat(fightRes);
      const won = fightRes.some(m => m.includes("You slay the"));   // only a true victory ends the feud
      if (c.alive && won) { npc.alive = false;
        res.push(`You defeat ${npc.name} and end the feud for good.`);
        const succession = E.resolveImperialSuccession(c, npc, rng);
        if (succession) res.push(succession); }
      return res;
    }
    default: return ["Nothing happens."];
  }
}

// Take a disciple to carry your arts onward (free; Golden Core and up).
export function takeDisciple(c, rng, denizen = null) {
  if (c.realm < 4) return ["You must reach the Golden Core before any youth will kneel to you as master."];
  if (getDisciples(c).length >= MAX_DISCIPLES) return ["You already shepherd three disciples — enough for any master."];
  if (denizen && (!atYourLocation(c, denizen) || denizen.realm >= c.realm || denizen.married))
    return ["Choose a local cultivator of a lower realm who can become your disciple."];
  const n = denizen || mkNpc("disciple", E.freshNpcName(c, rng), 55);
  n.role = "disciple";
  n.affinity = Math.max(55, n.affinity || 0);
  n.kin = "Disciple"; n.learned ||= [];
  E.ensureNpcProfile(n, rng, { realm: n.realm ?? Math.max(0, c.realm - rng.randint(2, 4)) });
  if (!c.relationships.includes(n)) c.relationships.push(n);
  E.linkWorldNpc(c, n);
  c.happiness = clampN(c.happiness + 4, 0, 100);
  note(c, `Took ${n.name} as a disciple.`);
  return [rng.choice(DISCIPLE_LINES)(n.name)];
}

/* ----------------- the wider realm: meeting its cultivators --------------- */
// The world population is not mere scenery: a cultivator dwelling where you stand
// can be sought out as a bond, recruited, or challenged. The same cultivator
// participates in the world simulation and in the player's relationships.
const atYourLocation = (c, npc) => !!(npc && npc.alive && npc.home != null && npc.home === c.location);
const hasBond = (c, npc) => c.relationships.some(n => n === npc || (npc.nid != null && n.nid === npc.nid));

// The interactions available with a world denizen (only where you both stand).
// A small child (under 6) does not strike up acquaintances with, or recruit, grown strangers.
export const DENIZEN_CHILD_MIN_AGE = 6;
export const DENIZEN_ADULT_AGE = 16;
export function denizenAgeBlock(c, npc) {
  if ((c.age || 0) >= DENIZEN_CHILD_MIN_AGE) return "";
  if ((npc?.age ?? DENIZEN_ADULT_AGE) < DENIZEN_ADULT_AGE) return "";
  return `You are too young to approach a grown stranger — wait until you are ${DENIZEN_CHILD_MIN_AGE}.`;
}
export function denizenActions(c, npc) {
  const acts = [];
  if (!atYourLocation(c, npc)) return acts;
  const tooYoung = !!denizenAgeBlock(c, npc);
  if (!hasBond(c, npc) && !tooYoung) acts.push({ id: "acquaint", label: "Seek their acquaintance" });
  if (c.ownSect && !npc.sectKey && !npc.married && !tooYoung) acts.push({ id: "recruit", label: "Recruit to your sect" });
  if (c.awakened && !E.isMortalNpc(npc) && c.age >= D.socialAgeMin("challenge") && c.age >= D.ageMin("duel") && (npc.power || 0) <= E.power(c) * 3.2)
    acts.push({ id: "challenge", label: "Challenge to a duel" });
  return acts;
}

// Try to win a denizen's acquaintance — charm, renown and a near-enough realm help.
// On success they join your bonds (a friend, a wary rival, or, if far mightier and
// taken with you, a Master); on failure they remain a stranger of the realm.
export function acquaintDenizen(c, npc, rng) {
  if (!atYourLocation(c, npc)) return [`${npc.name} is not here to be met.`];
  if (hasBond(c, npc)) return [`You already know ${npc.name}.`];
  { const young = denizenAgeBlock(c, npc); if (young) return [young]; }
  E.ensureNpcProfile(npc, rng);
  const pull = c.charm + (["striking", "peerless", "immortal"].includes(c.appearanceKey) ? 15 : 0);
  const gap = (npc.realm || 0) - (c.realm || 0);
  const chance = clampN(0.42 + pull / 220 + c.reputation / 600 + (npc.sectKey && npc.sectKey === c.sectKey ? 0.2 : 0) - Math.max(0, gap) * 0.07, 0.08, 0.95);
  const audience = !!((c.nobility?.rank >= 6 || E.isCrownHeir(c)) && E.imperialPosition(c, npc));
  if (!audience && rng.random() >= chance)
    return [`${npc.name} hears you out with cool courtesy, but no rapport takes. Raise your renown and seek them again another year.`];

  // An acquaintance is a friend (or a rival) — never a master by accident. A far
  // mightier senior taken with you may instead OFFER discipleship, which you
  // accept or decline on the coming year's choice card.
  let role = "friend", aff = 16 + Math.floor(pull / 8), line, offer = false;
  if (gap >= 3 && c.reputation >= 25 && !E.hasFormalMaster(c) && !c.discipleOffer && rng.random() < 0.55) {
    aff = 30; offer = true;
  } else if (!audience && (npc.sectKey === "bloodcult" || rng.random() < 0.12)) {
    role = "rival"; aff = -8;
    line = `You cross words with ${npc.name}; sparks fly, and a wary rivalry is born.`;
  }
  if (npc.beforeCourt) npc.beforeCourt.role = role;
  else npc.role = role;
  npc.affinity = clampN(aff, -100, 100); npc.met = true;
  if (!line) line = `You strike up an acquaintance with ${npc.name}. A new bond enters your life. (${E.npcStatus(npc)})`;
  c.relationships.push(npc);
  E.linkWorldNpc(c, npc);
  if (offer && E.discipleshipFit(c, npc).ok && E.makeDiscipleOffer(c, npc, "acquaint"))
    line = `✦ ${npc.name} sees rare promise in you, and before you part lets it be known they would take you as a personal disciple — if you will have them.`;
  c.happiness = clampN(c.happiness + 3, 0, 100);
  note(c, `Made the acquaintance of ${npc.name}.`);
  return [line];
}

// Draw an unaffiliated cultivator into a sect you lead — a named disciple, and a
// little more prestige and strength for your banner.
export function recruitDenizen(c, npc, rng) {
  if (!c.ownSect) return ["You lead no sect to recruit into."];
  if (!atYourLocation(c, npc)) return [`${npc.name} is not here.`];
  { const young = denizenAgeBlock(c, npc); if (young) return [young]; }
  if (npc.sectKey) return [`${npc.name} already wears a sect crest.`];
  if (npc.married) return [`${npc.name} is already your Dao companion.`];
  const cap = sectCapacity(c);
  if (c.ownSect.members >= cap) return [`Your halls are full (${c.ownSect.members}/${cap}). Expand your abode to make room for more.`];
  E.ensureNpcProfile(npc, rng);
  const chance = clampN(0.4 + c.charm / 250 + c.reputation / 500 + (E.power(c) > (npc.power || 0) ? 0.18 : -0.12), 0.1, 0.92);
  if (rng.random() >= chance)
    return [`${npc.name} declines to bend the knee to a fledgling banner. Win greater renown, and such talents will come of their own accord.`];
  npc.sectKey = "own";
  npc.role = "disciple"; npc.kin = "Disciple"; npc.learned = npc.learned || [];
  npc.affinity = clampN(42 + Math.floor(c.charm / 10), -100, 100); npc.resides = false;
  if (!hasBond(c, npc)) c.relationships.push(npc);
  E.linkWorldNpc(c, npc);
  c.ownSect.members += 1; c.ownSect.prestige += 2 + (npc.realm || 0);
  note(c, `Recruited ${npc.name} into the ${c.ownSect.name}.`);
  return [`✦ ${npc.name} pledges to your banner — a new disciple of the ${c.ownSect.name}. (+1 member, +prestige)`];
}

// Settle a won challenge. The humiliated cultivator survives and their
// allies may seek vengeance.
export function defeatDenizen(c, npc, rng) {
  E.alertNpcFeud(c, npc);
  const exits = World.currentLoc(c)?.links || [];
  if (exits.length) npc.home = rng.choice(exits);
  const fame = E.gainFame(c, 4 + (npc.realm || 0));   // a public victory; your presence spreads it
  c.happiness = clampN(c.happiness + 4, 0, 100);
  note(c, `Bested ${npc.name} in a duel.`);
  return [`✦ You best ${npc.name} before the watching realm; your name carries the further for it.`];
}

// Pass one of your techniques to a child / disciple / dao companion (free).
export function teachTo(c, npc, techKey) {
  npc.learned = npc.learned || [];
  const name = D.TECHNIQUES[techKey] ? D.TECHNIQUES[techKey][0] : techKey;
  if (npc.learned.includes(techKey)) return [`${npc.name} has already mastered ${name}.`];
  npc.learned.push(techKey);
  npc.power = (npc.power || E.power(c) * 0.4) * 1.15 + 5;
  npc.affinity = clampN(npc.affinity + 10, -100, 100);
  c.happiness = clampN(c.happiness + 5, 0, 100);
  c.karma += 1;
  note(c, `Taught ${name} to ${npc.name}.`);
  return [`You pass on ${name} to ${npc.name}. They train day and night to honour the gift.`];
}

/* ----------------------------- cave abode -------------------------------- */
// Who lives at your abode — a dao companion, taken-in disciples — found via the
// `resides` flag on a relationship, so it all lives inside c.relationships.
export const abodeResidents = c => c.relationships.filter(n => n.alive && n.resides);
// The abode's biome — from the map location it was staked on, with old saves
// falling back to the stored region key.
export const abodeRegionKey = c => {
  const loc = (c.abodeLocation != null && World.locById) ? World.locById(c, c.abodeLocation) : null;
  return (loc && loc.biome) || c.abodeRegion || c.region || "azuredomain";
};
export const abodeLocName = c => { const loc = (c.abodeLocation != null) ? World.locById(c, c.abodeLocation) : null; return loc ? loc.name : null; };

// The abode's yearly bounty, drawn from its grade, its region's wildness, the
// disciples who tend its fields and a foraging spirit beast.
function abodeYearly(c, rng, events) {
  const abode = D.abodeAt(c.abode || 0);
  if (!abode) return;
  const reg = D.REGION_BY_KEY[abodeRegionKey(c)];
  const danger = reg ? reg[3] : 1;                       // wilder veins yield more
  let herbs = abode[5], stones = abode[6];
  const residents = abodeResidents(c);
  const tenders = residents.filter(n => n.role === "disciple").length;
  if (tenders) herbs += tenders * Math.max(1, Math.round(abode[5] * 0.3));   // disciples tend the herb fields
  if (c.beast && c.beast.alive) {  // beast forages (better the higher its rank; an Auspicious beast richer still)
    const aus = E.beastTraitOf(c.beast) === "auspicious" ? 2 : 1;
    herbs += ((c.beast.rank || 1) + Math.floor((c.abode || 0) / 2)) * aus; stones += Math.floor(c.abode || 0) * aus;
  }
  const yieldMult = World.veinYieldMult(World.locById(c, c.abodeLocation ?? c.location));
  c.herbs += Math.round(herbs * danger * yieldMult);
  c.spiritStones += Math.round(stones * danger * yieldMult);
  // Living among your own spirit vein steadies the heart; resident disciples
  // grow stronger in the abode's dense qi.
  if (residents.some(n => E.isCompanion(n))) c.happiness = clampN(c.happiness + 1, 0, 100);
  for (const d of residents) if (d.role === "disciple") d.power = (d.power || 1) * 1.015;
}

export function abodeUpgradeCost(c) {
  const next = D.abodeNext(c.abode || 0);
  if (!next) return 0;
  const disc = E.birthModifiers(c).grottoDisc || 0;
  return Math.max(10, Math.round(next[3] * (1 - disc)));
}

// Establish a new abode or upgrade your existing one (administrative — no year,
// no deed; you simply spend the stones). Returns narration lines.
export function upgradeAbode(c, rng) {
  const next = D.abodeNext(c.abode || 0);
  if (!next) return ["Your abode is already a Cave Heaven — the very pinnacle. There is nothing higher to build."];
  if (!c.abode && !D.oldEnoughFor(c, "abode")) return [`You are too young to stake a claim on a spirit vein. Only at age ${D.ageMin("abode")} may one establish a cave dwelling.`];
  const cost = abodeUpgradeCost(c);
  if (c.spiritStones < cost) return [`You need ${cost} spirit stones to ${c.abode ? "expand your abode into" : "establish"} the ${next[1]}. (You have ${c.spiritStones}.)`];
  const was = c.abode || 0;
  c.spiritStones -= cost;
  c.abode = next[0];
  if (!was) { c.abodeLocation = c.location; c.abodeRegion = World.biomeKeyOf(World.currentLoc(c)) || c.region || "azuredomain"; }   // rooted where you raise it
  note(c, `${was ? "Upgraded your abode to" : "Established"} the ${next[1]} (${next[2]}).`);
  const reg = D.REGION_BY_KEY[abodeRegionKey(c)];
  const here = abodeLocName(c);
  const where = was ? "" : ` at ${here || (reg ? reg[1] : "the wilds")}`;
  const out = [`${was ? "You pour resources into the works, and your abode rises into" : "You stake your claim on a spirit vein" + where + " and raise"} the ${next[1]} (${next[2]})! Each year it now yields ${next[5]} spirit herbs and ${next[6]} stones${reg && reg[3] > 1 ? ` (×${reg[3]} for the wild region)` : ""}, and quickens your cultivation by +${Math.round(next[4] * 100)}%.`];
  // Hewing a top-tier abode deep into a spirit vein can unearth something old and
  // watchful sleeping in the stone — arming the Sealed Will arc.
  if ((c.abode || 0) >= 5 && c.realm >= 3 && E.armArc(c, "sealedwill", rng, 0.3))
    out.push("Deep in the new-hewn vault, where the spirit-vein runs richest, your workers strike something that should not be there — and that night, something cold and patient settles in behind your eyes.");
  return out;
}

// Seclude yourself in your abode for a stronger bout of cultivation (a deed; the
// burst is ageless, like Focused Cultivation, but its intensity scales with the
// abode's grade). A resident dao companion makes it dual cultivation. Uses a
// Qi-Gathering Pill if available and asked.
export function secludeInAbode(c, rng, usePill = false) {
  const abode = D.abodeAt(c.abode || 0);
  if (!abode) return ["You have no abode to seclude yourself in. Establish one first."];
  const gate = E.canCultivateQi(c);
  if (!gate.ok) return [`⊘ Seclusion is for drawing qi — ${gate.reason}`];
  const mate = abodeResidents(c).find(n => E.isCompanion(n));
  const grotto = E.grottoBonus ? E.grottoBonus(c) : { tier: 0, dilation: 1 };
  const grottoMult = 1 + Math.max(0, (grotto.dilation || 1) - 1) * 0.25;
  const intensity = abode[7] * (mate ? 1.15 : 1) * grottoMult;
  const msgs = [mate
    ? `You and ${mate.name} seal yourselves within your ${abode[1]}${grotto.tier ? ` (${grotto.name}, ×${grotto.dilation} flow)` : ""} and cultivate as one, qi entwined.`
    : `You seal the entrance of your ${abode[1]}${grotto.tier ? ` and step inside your ${grotto.name} (×${grotto.dilation} flow)` : ""} to sink into deep seclusion.`];
  if (mate) { c.happiness = clampN(c.happiness + 3, 0, 100); mate.affinity = clampN(mate.affinity + 2, -100, 100); }
  return msgs.concat(E.gainQi(c, rng, intensity, usePill, World.locById(c, c.abodeLocation ?? c.location)));
}

/* --------------------------- your own sect ------------------------------- */
export const FOUND_SECT_MIN_REALM = 5;     // Nascent Soul — a recognized power
export const FOUND_SECT_MIN_ABODE = 3;     // Spirit-Gathering Abode — a worthy seat
export const FOUND_SECT_COST = 500;        // founding rites, halls, jade tokens

export const sectCapacity = c => D.SECT_CAPACITY[Math.min(D.SECT_CAPACITY.length - 1, c.abode || 0)] || 0;
export function canFoundSect(c) {
  return c.alive && c.awakened && !c.sectKey && !c.ownSect &&
    c.realm >= FOUND_SECT_MIN_REALM && (c.abode || 0) >= FOUND_SECT_MIN_ABODE;
}
export function foundSectReason(c) {
  if (c.ownSect) return `You already lead the ${c.ownSect.name}.`;
  if (c.sectKey) return "Leave your current sect before raising your own banner.";
  if (c.realm < FOUND_SECT_MIN_REALM) return `The world heeds only the strong: reach the ${D.REALMS[FOUND_SECT_MIN_REALM][0]} realm first.`;
  if ((c.abode || 0) < FOUND_SECT_MIN_ABODE) return "Your sect needs a worthy seat — raise your cave abode to at least a Spirit-Gathering Abode (tier 3).";
  if (c.spiritStones < FOUND_SECT_COST) return `Founding costs ${FOUND_SECT_COST} spirit stones (halls, tokens, rites). You have ${c.spiritStones}.`;
  return null;
}
export function foundSect(c, rng, name) {
  const reason = foundSectReason(c);
  if (reason) return [reason];
  c.spiritStones -= FOUND_SECT_COST;
  const sectName = (name && name.trim()) || `${rng.choice(D.SECT_NAME_ADJ)} ${rng.choice(D.SECT_NAME_NOUN)}`;
  const alignment = c.karma <= -40 ? "demonic" : c.karma >= 40 ? "righteous" : "neutral";
  const core = c.relationships.filter(n => n.alive && n.role === "disciple").length;
  c.ownSect = { name: sectName, prestige: 0, members: 5 + core * 4, founded: c.age, alignment, _tier: null, library: [] };
  World.setControlSect(World.locById(c, c.abodeLocation ?? c.location), "own");
  // your resident disciples become the founding core — settle them at the seat
  for (const n of c.relationships) if (n.alive && n.role === "disciple") n.resides = true;
  c.reputation += 10;
  if (!c.titles.includes("Founder")) c.titles.push("Founder");
  note(c, `Founded the ${sectName} (${alignment}), seated at your abode.`);
  const out = [`✦ You raise your banner and found the ${sectName}! Your cave abode becomes its mountain seat. Disciples will gather to your name — the sect will rise, or fall, with you.`];
  // The weight of leading a power tempts even the upright toward forbidden
  // shortcuts — and a demonic banner all the more. Arms the Demon-Path arc.
  if (E.armArc(c, "demonpath", rng, alignment === "demonic" ? 0.6 : 0.12 - c.karma / 600))
    out.push("That first night beneath your own banner, a cold thought visits you unbidden: how much faster the sect would rise, if you were willing to pay in blood...");
  return out;
}

// The sect's quiet year: it recruits toward its seat's capacity, gains prestige
// from your strength and following, spreads your name, and pays a stipend.
function sectYearly(c, rng, events) {
  const s = c.ownSect; if (!s) return;
  // (The realm's sects rise, fall, ally and war every year via the society sim —
  //  engine.tickSectPolitics — so they evolve whether or not you lead one.)
  const cap = sectCapacity(c);
  const coreDisc = c.relationships.filter(n => n.alive && n.role === "disciple").length;
  if (s.members < cap) {
    // A charismatic founder draws recruits the faster (presence widens the appeal).
    const gain = Math.max(1, Math.round((cap - s.members) * (0.04 + c.reputation / 4000 + s.prestige / 9000) * E.presenceMult(c)));
    s.members = Math.min(cap, s.members + gain);
  } else if (s.members > cap) s.members = cap;
  s.prestige += (c.realm * 0.6 + Math.min(6, c.abode || 0) * 0.5 + s.members * 0.02 + coreDisc * 0.5 + Math.max(0, c.reputation) * 0.01 + E.sectLibraryBonus(s)) * E.presenceMult(c);
  const tier = D.sectTier(s.prestige);
  c.reputation += Math.round(tier[4] * E.presenceMult(c));   // your presence spreads the sect's name further
  c.spiritStones += Math.round(s.members * 0.4 * (1 + Math.min(6, c.abode || 0) * 0.2));
  if (s._tier !== tier[1]) {
    if (s._tier) events.push({ id: "sect_rise_" + c.age, auto: true, milestone: true, text: [`✦ Your sect, the ${s.name}, has risen to a ${tier[1]} (${tier[2]})! Its name now carries weight across the land.`] });
    s._tier = tier[1];
  }
  // A hostile rival may march on your sect — a raid you must answer in the Sect
  // hall (御敌), or it presses home to your cost if you leave it standing.
  if (s.threat) {
    const lapse = E.lapseOwnSectThreat(c, rng);
    if (lapse) events.push({ id: "raid_lapse_" + c.age, auto: true, milestone: true, text: lapse });
  } else {
    const raider = E.maybeRaidOwnSect(c, rng);
    if (raider) {
      const rs = D.SECT_BY_KEY[raider];
      events.push({ id: "raid_" + c.age, auto: true, milestone: true, text: [`⚔ The ${rs ? rs[1] : "a rival sect"} marches on the ${s.name}! Rally your disciples and meet them on the slopes — answer in the Sect hall (御敌) before they press the attack.`] });
    }
  }
}

// Throw open the gates and recruit (a deed). Draws followers up to the seat's
// capacity, and sometimes a true talent kneels as a personal disciple.
export function holdRecruitment(c, rng) {
  const s = c.ownSect; if (!s) return ["You lead no sect."];
  const cap = sectCapacity(c);
  const room = Math.max(0, cap - s.members);
  if (room <= 0) return [`The halls of the ${s.name} are already full to its seat's capacity (${s.members}/${cap}). Expand your abode to take in more.`];
  const abodeLoc = World.locById(c, c.abodeLocation ?? c.location);
  const sentBonus = (E.regionalSentiment?.(c, abodeLoc?.id)?.score || 0) >= 15 ? 4 : 0;
  const landmarkBonus = abodeLoc?.landmark?.key === "dao_academy" ? 5 : 0;
  const tenetBonus = c.lineageTenet ? 3 : 0;
  const drew = Math.min(room, rng.randint(5, 15) + Math.floor(Math.max(0, c.reputation) / 20) + sentBonus + landmarkBonus + tenetBonus);
  s.members += drew; s.prestige += 3 + drew * 0.2;
  const msgs = [`You throw open the gates of the ${s.name}. ${drew} hopefuls flock to your banner. (${s.members}/${cap} members)`];
  if (c.realm >= 4 && getDisciples(c).length < MAX_DISCIPLES && rng.random() < 0.45) {
    const n = mkNpc("disciple", E.freshNpcName(c, rng), 55);
    n.kin = "Disciple"; n.learned = []; n.resides = true;
    E.ensureNpcProfile(n, rng, { realm: Math.max(0, c.realm - rng.randint(2, 4)) });
    c.relationships.push(n);
    msgs.push(`Among them, a true talent — ${n.name} — kneels as your personal disciple and takes up residence at the seat.`);
  }
  return msgs;
}

export const RECLAIM_SECT_COST = 200;   // cheaper than founding — the sect already stands
export function canReclaimSect(c) {
  return c.alive && c.awakened && !c.sectKey && !c.ownSect && !!c.legacySect &&
    c.realm >= FOUND_SECT_MIN_REALM && (c.abode || 0) >= FOUND_SECT_MIN_ABODE && c.spiritStones >= RECLAIM_SECT_COST;
}
export function reclaimSectReason(c) {
  if (!c.legacySect) return null;
  if (c.realm < FOUND_SECT_MIN_REALM) return `Reach the ${D.REALMS[FOUND_SECT_MIN_REALM][0]} realm to be worthy of reclaiming it.`;
  if ((c.abode || 0) < FOUND_SECT_MIN_ABODE) return "Raise a cave abode to tier 3 to re-seat the sect.";
  if (c.spiritStones < RECLAIM_SECT_COST) return `Gather ${RECLAIM_SECT_COST} spirit stones to reclaim it (you have ${c.spiritStones}).`;
  return null;
}
// Return to the sect you founded in a past life. Its old disciples recognize the
// founder's reborn soul; you restore it with its (faded) prestige and members.
export function reclaimSect(c, rng) {
  if (!c.legacySect) return ["You have no past sect awaiting your return."];
  if (c.ownSect) return [`You already lead the ${c.ownSect.name}.`];
  if (c.sectKey) return ["Leave your current sect before reclaiming your old banner."];
  if (c.realm < FOUND_SECT_MIN_REALM) return [`Your old sect waits, but it will not bow to a weakling: reach the ${D.REALMS[FOUND_SECT_MIN_REALM][0]} realm first.`];
  if ((c.abode || 0) < FOUND_SECT_MIN_ABODE) return ["Your reborn sect needs a worthy seat — raise your cave abode to at least a Spirit-Gathering Abode (tier 3) first."];
  if (c.spiritStones < RECLAIM_SECT_COST) return [`Reclaiming the rites and re-seating the sect costs ${RECLAIM_SECT_COST} spirit stones. (You have ${c.spiritStones}.)`];
  const lg = c.legacySect;
  c.spiritStones -= RECLAIM_SECT_COST;
  c.ownSect = { name: lg.name, prestige: lg.prestige, members: Math.min(sectCapacity(c), lg.members), founded: c.age, alignment: lg.alignment, _tier: null, library: lg.library || [] };
  World.setControlSect(World.locById(c, c.abodeLocation ?? c.location), "own");
  c.legacySect = null;
  c.reputation += 8;
  if (!c.titles.includes("Founder")) c.titles.push("Founder");
  note(c, `Reclaimed the ${lg.name}, your sect from a past life.`);
  return [`✦ You walk through the old gates and the disciples of the ${lg.name} fall to their knees — the founder's soul has returned! You reclaim your sect, ${D.sectTier(lg.prestige)[1]} prestige and all, with a single life's work already behind it.`];
}

export function disbandSect(c) {
  if (!c.ownSect) return ["You lead no sect."];
  const nm = c.ownSect.name;
  c.ownSect = null;
  c.sectWard = null;
  for (const loc of World.sectTerritory(c, "own")) World.setControlSect(loc, loc.sectKey);
  for (const npc of c.world.npcs || []) if (npc.sectKey === "own") npc.sectKey = null;
  c.reputation = Math.max(-200, c.reputation - 8);
  note(c, `Disbanded the ${nm}.`);
  return [`You lower the banner of the ${nm} and disband it. Its disciples scatter to the four winds. (−Reputation)`];
}

/* ------------------------------ queries ---------------------------------- */
export const livingFamily = c => c.relationships.filter(n => E.effectiveRole(n) === "family" && n.alive);
export const livingBonds = c => c.relationships.filter(n => E.effectiveRole(n) !== "family" && n.alive);
