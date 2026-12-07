/* Pure deterministic state machines for all interactive mini-games in
 * The Nine Heavens (九重天). Zero DOM dependencies so every mechanic can be
 * tested headlessly in Node and rendered cleanly with inline SVG in ui.js. */

import * as D from "./data.js";
import { birthModifiers } from "./engine.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* =========================================================================
 * 1. HEAVENLY TRIBULATION TRIAL (天劫渡劫)
 *    3-wave telegraph & counter-stance trial preceding the Tribulation avatar.
 * ========================================================================= */
export const TRIBULATION_BOLTS = [
  {
    key: "azure_sky", name: "Azure Sky-Crushing Bolt", cn: "青霄压顶雷",
    telegraph: "Dense cyan lightning gathers straight overhead like a falling mountain.",
    best: "aegis", good: "sever",
  },
  {
    key: "yang_thunder", name: "Pure-Yang Tempering Bolt", cn: "纯阳淬体雷",
    telegraph: "Golden-white arcs crackle with vital yang qi, begging to be drawn into the flesh.",
    best: "siphon", good: "aegis",
  },
  {
    key: "heart_lightning", name: "Crimson Heart-Demon Bolt", cn: "赤煞心魔雷",
    telegraph: "Blood-red forks whisper through your spirit sea, probing for cracks in your Dao Heart.",
    best: "focus", good: "aegis",
  },
  {
    key: "void_bolt", name: "Violet Void-Cleaving Bolt", cn: "紫虚裂空雷",
    telegraph: "Razor-thin violet lightning slices straight through shields — it must be met edge-to-edge.",
    best: "sever", good: "focus",
  },
];

export const TRIBULATION_ACTIONS = [
  { key: "aegis",  name: "Aegis Barrier",     cn: "护体灵盾", hint: "Halves crushing sky-bolts & builds opening shield" },
  { key: "siphon", name: "Lightning-Siphon",  cn: "引雷淬体", hint: "Absorbs pure-yang bolts to temper body & qi" },
  { key: "sever",  name: "Sword-Sever",       cn: "斩雷逆天", hint: "Cleaves void bolts & weakens the Tribulation avatar" },
  { key: "focus",  name: "Dao-Heart Focus",   cn: "静心定魂", hint: "Deflects heart-lightning & stills inner haze" },
];

export function createTribulationTrial(c, rng) {
  const pool = TRIBULATION_BOLTS.slice();
  const waves = [];
  for (let i = 0; i < 3; i++) {
    const idx = Math.floor(rng.random() * pool.length);
    waves.push(pool.splice(idx, 1)[0]);
  }
  const stanceBonus = c?.tribulationStance === "ward" ? 10 : 0;
  const heartBonus = Math.floor((c?.daoHeart || 0) / 15);
  const birthBonus = Math.round((birthModifiers(c).tribSoften || 0) * 40);
  const startInt = clamp(100 + stanceBonus + heartBonus + birthBonus, 75, 130);
  return {
    kind: "tribulation",
    waves,
    waveIdx: 0,
    integrity: startInt,
    maxIntegrity: startInt,
    score: 0,
    shieldBonus: 0,
    foeWeaken: 0,
    insightGain: 0,
    bodyGain: 0,
    history: [],
    done: false,
    msg: "Thunderclouds coil above your dantian. Read each heavenly bolt and answer its nature.",
  };
}

export function resolveTribulationWave(trial, actionKey) {
  if (!trial || trial.done) return trial;
  const bolt = trial.waves[trial.waveIdx];
  const act = TRIBULATION_ACTIONS.find(a => a.key === actionKey);
  if (!bolt || !act) return trial;
  let grade, dmg, line;
  if (actionKey === bolt.best) {
    grade = "perfect";
    dmg = 6;
    trial.score += 2;
    if (actionKey === "aegis") trial.shieldBonus += 0.14;
    if (actionKey === "siphon") trial.bodyGain += 2;
    if (actionKey === "sever") trial.foeWeaken += 0.10;
    if (actionKey === "focus") trial.insightGain += 4;
    line = `✦ Perfect Counter! Your ${act.name} turns the ${bolt.name} to your own advantage.`;
  } else if (actionKey === bolt.good) {
    grade = "good";
    dmg = 14;
    trial.score += 1;
    trial.shieldBonus += 0.05;
    trial.foeWeaken += 0.04;
    line = `You brace with ${act.name} and weather the ${bolt.name} with light burns.`;
  } else {
    grade = "miss";
    dmg = 34;
    line = `⚠ ${act.name} clashes poorly against the ${bolt.name} — thunder shakes your meridians!`;
  }
  trial.integrity = Math.max(0, trial.integrity - dmg);
  trial.history.push({ wave: trial.waveIdx + 1, bolt: bolt.key, action: actionKey, grade, dmg });
  trial.msg = line;
  trial.waveIdx++;
  if (trial.waveIdx >= trial.waves.length || trial.integrity <= 0) trial.done = true;
  return trial;
}

export function tribulationSummary(trial) {
  const s = trial?.score || 0;
  const intact = (trial?.integrity || 0) > 0;
  const rating = !intact ? "Scorched"
    : s >= 6 ? "Heaven-Defying"
    : s >= 4 ? "Steadfast"
    : s >= 2 ? "Weathered"
    : "Shaken";
  const foePowerMult = !intact ? 1.05
    : clamp(1 - (trial.foeWeaken || 0) - s * 0.025, 0.74, 1.02);
  const openingShieldPct = !intact ? 0 : clamp((trial.shieldBonus || 0) + (s >= 5 ? 0.10 : 0), 0, 0.36);
  const hpPenaltyFrac = !intact ? 0.18 : trial.integrity < 55 ? 0.08 : 0;
  return {
    rating,
    score: s,
    maxScore: 6,
    foePowerMult: +foePowerMult.toFixed(3),
    openingShieldPct: +openingShieldPct.toFixed(3),
    bonusInsight: (trial?.insightGain || 0) + (s >= 5 ? 4 : 0),
    bonusBody: (trial?.bodyGain || 0) + (s >= 6 ? 2 : 0),
    hpPenaltyFrac,
  };
}

/* =========================================================================
 * 2. ARTIFACT FORGING & REFINEMENT ANVIL (炼器锤炼)
 *    3 oscillating hammer strikes + quench choice (forge) or 3 temper strikes (refine).
 * ========================================================================= */
export const FORGE_QUENCHES = [
  { key: "spring",    name: "Jade Spirit-Spring", cn: "灵泉淬火", desc: "Steady cooling — guaranteed +1 temper quality." },
  { key: "starlight", name: "Starlight Quench",   cn: "星辉淬火", desc: "High-skill temper — +2 quality if strikes ≥ 4, else +0." },
  { key: "blood",     name: "Heart-Blood Quench", cn: "心血祭炼", desc: "Infuse essence — +2 quality at the price of 5 Health." },
];

export function createForgeTrial(c, rng, opts = {}) {
  const mode = opts.mode === "refine" ? "refine" : "forge";
  const flame = Object.hasOwn(D.FLAME_BY_KEY, c?.flame) ? D.FLAME_BY_KEY[c.flame] : null;
  const conKey = c?.world?.constellation;
  const conBonus = (conKey === "white_tiger" || conKey === "purple_tenuity") ? 6 : 0;
  const birthForge = Math.round((birthModifiers(c).forgeBonus || 0) * 35);
  const zone = Math.round(clamp(18 + (c?.constitution || 30) / 10 + (c?.soul || 30) / 14 + (flame ? flame.forgeBonus * 30 : 0) + conBonus + birthForge, 18, 44));
  return {
    kind: "forge",
    mode,
    label: opts.label || (mode === "refine" ? "Artifact Refinement" : "Artifact Forging"),
    target: rng.randint(32, 68),
    zone,
    cursor: 12,
    dir: 1,
    speed: mode === "refine" ? 1.55 : 1.35,
    strikes: [],
    maxStrikes: 3,
    quality: 0,
    phase: "strike", // "strike" | "quench" | "done"
    quench: null,
    bloodCost: 0,
    done: false,
    msg: "Wait for the glowing ember to sweep into the white-hot zone, then strike the anvil!",
  };
}

export function strikeForgeAnvil(trial, cursorPos, rng) {
  if (!trial || trial.done || trial.phase !== "strike") return trial;
  const pos = clamp(Number(cursorPos) || 0, 0, 100);
  const dist = Math.abs(pos - trial.target);
  let grade, gain, line;
  if (dist <= trial.zone / 2) {
    grade = "perfect"; gain = 2;
    line = "✦ CLANG! White-hot sparks shower the forge — flawless strike!";
  } else if (dist <= trial.zone) {
    grade = "good"; gain = 1;
    line = "A solid hammer blow drives impurities from the core.";
  } else {
    grade = "miss"; gain = 0;
    line = "⚠ The strike glances off-center — the ingot shudders.";
  }
  trial.quality += gain;
  trial.strikes.push({ pos: Math.round(pos), target: trial.target, grade, gain });
  trial.msg = line;
  if (trial.strikes.length >= trial.maxStrikes) {
    if (trial.mode === "refine") {
      trial.phase = "done";
      trial.done = true;
    } else {
      trial.phase = "quench";
      trial.msg = "The blank glows white-hot. Choose how to quench the treasure!";
    }
  } else {
    trial.target = rng.randint(24, 76);
  }
  return trial;
}

export function quenchForge(trial, quenchKey) {
  if (!trial || trial.done || trial.phase !== "quench") return trial;
  const q = FORGE_QUENCHES.find(x => x.key === quenchKey);
  if (!q) return trial;
  trial.quench = quenchKey;
  if (quenchKey === "spring") {
    trial.quality += 1;
    trial.msg = "✦ Steam hisses from the Jade Spirit-Spring — the treasure sets true (+1 quality).";
  } else if (quenchKey === "starlight") {
    if (trial.quality >= 4) {
      trial.quality += 2;
      trial.msg = "✦ Celestial radiance locks into the blade's grain (+2 quality)!";
    } else {
      trial.msg = "The rough metal barely holds the starlight — no extra resonance (+0 quality).";
    }
  } else if (quenchKey === "blood") {
    trial.quality += 2;
    trial.bloodCost = 5;
    trial.msg = "✦ Your heart-blood hisses into the runes, forging a fierce spirit bond (+2 quality, −5 Health)!";
  }
  trial.phase = "done";
  trial.done = true;
  return trial;
}

export function forgeSummary(trial) {
  const maxQ = trial?.mode === "refine" ? 6 : 8;
  const q = trial?.quality || 0;
  const ratio = q / maxQ;
  const grade = ratio >= 0.85 ? "Masterwork" : ratio >= 0.55 ? "Tempered" : ratio >= 0.25 ? "Ordinary" : "Rough";
  return {
    grade,
    quality: q,
    maxQuality: maxQ,
    bonusElev: ratio >= 0.85 ? 0.35 : ratio >= 0.55 ? 0.18 : 0,
    bonusRefine: trial?.mode === "forge" && q >= 7 ? 1 : 0,
    refineChanceBonus: ratio >= 0.80 ? 0.22 : ratio >= 0.50 ? 0.12 : 0,
    bloodCost: trial?.bloodCost || 0,
  };
}

/* =========================================================================
 * 3. TALISMAN BRUSHWORK TRACE (画符勾勒)
 *    Continuous 3×3 cinnabar stroke path for standard & Immortal talismans.
 * ========================================================================= */
function gridNeighbors(idx) {
  const r = Math.floor(idx / 3), col = idx % 3, out = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = col + dc;
      if (nr >= 0 && nr < 3 && nc >= 0 && nc < 3) out.push(nr * 3 + nc);
    }
  }
  return out;
}

export function createTalismanTrial(c, spec, rng, immortal = false) {
  const len = immortal ? 5 : 4;
  let pattern = [];
  for (let attempt = 0; attempt < 20 && pattern.length < len; attempt++) {
    const start = rng.randint(0, 8);
    const seq = [start];
    while (seq.length < len) {
      const nexts = gridNeighbors(seq[seq.length - 1]).filter(n => !seq.includes(n));
      if (!nexts.length) break;
      seq.push(nexts[rng.randint(0, nexts.length - 1)]);
    }
    if (seq.length === len) pattern = seq;
  }
  if (pattern.length < len) pattern = immortal ? [0, 1, 4, 7, 8] : [0, 4, 5, 8];
  const maxSmudges = 2 + ((c?.talismanSkill || 0) >= 40 ? 1 : 0);
  return {
    kind: "talisman",
    immortal: !!immortal,
    specName: spec?.name || "Spirit Talisman",
    pattern,
    step: 0,
    traced: [],
    smudges: 0,
    maxSmudges,
    done: false,
    failed: false,
    msg: `Trace the ${len} sacred cinnabar strokes in order (1 → ${len}) without breaking Qi flow.`,
  };
}

export function tapTalismanNode(trial, cellIdx) {
  if (!trial || trial.done) return trial;
  const expected = trial.pattern[trial.step];
  if (cellIdx === expected) {
    trial.traced.push(cellIdx);
    trial.step++;
    if (trial.step >= trial.pattern.length) {
      trial.done = true;
      trial.msg = trial.smudges === 0
        ? "✦ One unbroken stroke! Cinnabar script blazes with golden Qi!"
        : "The seal closes cleanly despite faint ink-tremors.";
    } else {
      trial.msg = `✦ Stroke ${trial.step}/${trial.pattern.length} flows smoothly — guide the brush to node ${trial.step + 1}.`;
    }
  } else {
    trial.smudges++;
    if (trial.smudges >= trial.maxSmudges) {
      trial.done = true;
      trial.failed = true;
      trial.msg = "⚠ The brush slips and ink blots the talisman slip!";
    } else {
      trial.msg = `⚠ Ink smudge (${trial.smudges}/${trial.maxSmudges}) — steady your breath and tap node ${trial.step + 1}.`;
    }
  }
  return trial;
}

export function talismanSummary(trial) {
  if (!trial || trial.failed || !trial.done) {
    return { rating: "Blotted", smudges: trial?.smudges || 0, bonusChance: -0.05, bonusYield: 0, bonusSkill: 0 };
  }
  if (trial.smudges === 0) {
    return { rating: "Divine Script", smudges: 0, bonusChance: 0.25, bonusYield: 1, bonusSkill: 2 };
  }
  return { rating: "Clean Seal", smudges: trial.smudges, bonusChance: 0.12, bonusYield: 0, bonusSkill: 1 };
}

/* =========================================================================
 * 4. FIVE-ELEMENTS FORMATION CIRCUIT (布阵连脉)
 *    Swap nodes on the 5-point Bagua pentagram to restore the generating cycle:
 *    Wood (木) → Fire (火) → Earth (土) → Metal (金) → Water (水)
 * ========================================================================= */
export const FIVE_ELEMENTS_CYCLE = [
  { key: "Wood",  cn: "木", color: "#6fd6a0" },
  { key: "Fire",  cn: "火", color: "#ef7b5c" },
  { key: "Earth", cn: "土", color: "#dfb462" },
  { key: "Metal", cn: "金", color: "#d6dce8" },
  { key: "Water", cn: "水", color: "#68b0ee" },
];

export function isCycleAligned(nodes) {
  if (!Array.isArray(nodes) || nodes.length !== 5) return false;
  const start = nodes.indexOf("Wood");
  if (start < 0) return false;
  const canon = FIVE_ELEMENTS_CYCLE.map(e => e.key);
  for (let i = 0; i < 5; i++) {
    if (nodes[(start + i) % 5] !== canon[i]) return false;
  }
  return true;
}

export function createArrayTrial(c, mode, rng) {
  const canon = FIVE_ELEMENTS_CYCLE.map(e => e.key);
  const nodes = canon.slice();
  const swaps = mode === "craft" ? 3 : 2;
  for (let s = 0; s < swaps || isCycleAligned(nodes); s++) {
    const a = rng.randint(0, 4);
    let b = rng.randint(0, 4);
    if (b === a) b = (a + 1) % 5;
    [nodes[a], nodes[b]] = [nodes[b], nodes[a]];
    if (s > 12) break;
  }
  if (isCycleAligned(nodes)) [nodes[0], nodes[2]] = [nodes[2], nodes[0]];
  const birthMove = (birthModifiers(c).arrayBonus || 0) >= 0.12 ? 1 : 0;
  const movesLeft = 4 + Math.floor((c?.arraySkill || 0) / 35) + ((c?.comprehension || 0) >= 70 ? 1 : 0) + birthMove;
  return {
    kind: "array",
    mode: mode || "train",
    nodes,
    selected: null,
    movesLeft,
    maxMoves: movesLeft,
    solved: false,
    done: false,
    msg: "Swap elemental nodes to restore the clockwise generating cycle: 木 → 火 → 土 → 金 → 水.",
  };
}

export function swapArrayNodes(trial, idxA, idxB) {
  if (!trial || trial.done || idxA === idxB || idxA < 0 || idxB < 0 || idxA > 4 || idxB > 4) return trial;
  [trial.nodes[idxA], trial.nodes[idxB]] = [trial.nodes[idxB], trial.nodes[idxA]];
  trial.selected = null;
  trial.movesLeft = Math.max(0, trial.movesLeft - 1);
  if (isCycleAligned(trial.nodes)) {
    trial.solved = true;
    trial.done = true;
    trial.msg = "✦ The Five Elements hum in unbroken harmony — the formation circuit ignites!";
  } else if (trial.movesLeft <= 0) {
    trial.done = true;
    trial.msg = "Your moves run out before the ley-lines fully lock, leaving a partial resonance.";
  } else {
    trial.msg = `Nodes shifted (${trial.movesLeft} swap${trial.movesLeft === 1 ? "" : "s"} remaining).`;
  }
  return trial;
}

export function arraySummary(trial) {
  const solved = !!trial?.solved;
  const perfect = solved && (trial.movesLeft || 0) >= 2;
  return {
    solved,
    movesLeft: trial?.movesLeft || 0,
    rating: perfect ? "Perfect Resonance" : solved ? "Aligned" : "Incomplete",
    bonusSkill: perfect ? 3 : solved ? 2 : 0,
    discount: solved ? 0.25 : 0,
    bonusYield: perfect ? 1 : 0,
  };
}

/* =========================================================================
 * 5. CELESTIAL STAR-CHART ASTROLABE (观星定盘)
 *    3 concentric rings (0..5). Align all 3 stars to meridian 0 (12 o'clock).
 *    Middle ring lightly couples to Inner ring (celestial gear).
 * ========================================================================= */
export function createStarChartTrial(c, rng, opts = {}) {
  const r0 = rng.randint(1, 5);
  const r1 = rng.randint(1, 5);
  const r2 = rng.randint(1, 5);
  const academy = opts.hasAcademy ? 2 : 0;
  const bm = birthModifiers(c);
  const birthStar = (bm.natalActive || (bm.appraisalBonus || 0) >= 0.12) ? 1 : 0;
  const movesLeft = 9 + ((c?.soul || 0) >= 70 ? 1 : 0) + ((c?.luck || 0) >= 70 ? 1 : 0) + academy + birthStar;
  return {
    kind: "starchart",
    rings: [r0, r1, r2], // [outer, middle, inner] each in 0..5; target is [0, 0, 0]
    movesLeft,
    maxMoves: movesLeft,
    aligned: false,
    done: false,
    chosenOmen: null,
    msg: "Rotate the 3 celestial rings to align every golden star along the North Meridian (↑). Turning the Middle ring also nudges the Inner ring!",
  };
}

export function rotateStarRing(trial, ringIdx, dir = 1) {
  if (!trial || trial.done || ringIdx < 0 || ringIdx > 2) return trial;
  const step = dir >= 0 ? 1 : -1;
  const mod6 = n => ((n % 6) + 6) % 6;
  trial.rings[ringIdx] = mod6(trial.rings[ringIdx] + step);
  if (ringIdx === 1) trial.rings[2] = mod6(trial.rings[2] + step); // celestial gear coupling
  trial.movesLeft = Math.max(0, trial.movesLeft - 1);
  if (trial.rings[0] === 0 && trial.rings[1] === 0 && trial.rings[2] === 0) {
    trial.aligned = true;
    trial.done = true;
    trial.msg = "✦ Perfect Celestial Convergence! The heavens open — choose any Omen Seal you desire!";
  } else if (trial.movesLeft <= 0) {
    trial.done = true;
    trial.msg = "Starlight fades before full convergence — the heavens will bestow a random Omen Seal.";
  } else {
    const locked = trial.rings.filter(r => r === 0).length;
    trial.msg = `${locked}/3 rings aligned along the meridian (${trial.movesLeft} turn${trial.movesLeft === 1 ? "" : "s"} left).`;
  }
  return trial;
}

export function starChartSummary(trial) {
  const aligned = !!trial?.aligned;
  return {
    aligned,
    canPickOmen: aligned,
    bonusClarity: aligned ? 0.25 : 0,
    bonusInsight: aligned ? 8 : 2,
    rating: aligned ? "Celestial Convergence" : "Partial Reading",
  };
}

/* =========================================================================
 * 6. MYSTERY RELIC SPIRIT-SENSE PROBE (神识鉴宝)
 *    3×3 stone crust sonar — pinpoint the hidden Spirit-Core within probes.
 * ========================================================================= */
export function createAppraisalTrial(c, relicKey, rng) {
  const relic = D.MYSTERY_RELIC_BY_KEY[relicKey] || D.MYSTERY_RELICS[0];
  const hasMoth = !!c?.spiritInsects?.some(i => i.key === "void_moths");
  const birthProbe = (birthModifiers(c).appraisalBonus || 0) >= 0.12 ? 1 : 0;
  const probesLeft = 3 + (hasMoth ? 1 : 0) + ((c?.soul || 0) >= 80 ? 1 : 0) + birthProbe;
  return {
    kind: "appraisal",
    relicKey: relic.key,
    relicName: relic.name,
    relicCn: relic.cn,
    coreIdx: rng.randint(0, 8),
    probesLeft,
    maxProbes: probesLeft,
    probed: {},
    bestDist: 9,
    found: false,
    done: false,
    msg: "Send Spirit-Sense pulses into the relic crust to locate its hidden Spirit-Core before cutting it open.",
  };
}

export function probeRelicCell(trial, cellIdx) {
  if (!trial || trial.done || cellIdx < 0 || cellIdx > 8 || trial.probed[cellIdx]) return trial;
  const r1 = Math.floor(cellIdx / 3), c1 = cellIdx % 3;
  const r2 = Math.floor(trial.coreIdx / 3), c2 = trial.coreIdx % 3;
  const dist = Math.abs(r1 - r2) + Math.abs(c1 - c2);
  const heat = dist === 0 ? "core" : dist === 1 ? "blazing" : dist === 2 ? "warm" : "cold";
  trial.probed[cellIdx] = { dist, heat };
  if (dist < trial.bestDist) trial.bestDist = dist;
  trial.probesLeft = Math.max(0, trial.probesLeft - 1);
  if (dist === 0) {
    trial.found = true;
    trial.done = true;
    trial.msg = "✦ BULLSEYE! Your spirit-sense locks directly onto the radiant inner core!";
  } else if (trial.probesLeft <= 0) {
    trial.done = true;
    trial.msg = trial.bestDist === 1
      ? "Your probes are spent, but you grazed the core's blazing aura (+8 appraisal bonus)."
      : "Your spirit-sense fades — crack the relic open and see what fate yields.";
  } else {
    const cue = heat === "blazing" ? "🔥 Blazing resonance — the core is immediately adjacent!"
      : heat === "warm" ? "✦ Warm spirit ripples — the core lies 2 steps away."
      : "❄️ Cold inert stone — search farther away.";
    trial.msg = `${cue} (${trial.probesLeft} probe${trial.probesLeft === 1 ? "" : "s"} left)`;
  }
  return trial;
}

export function appraisalSummary(trial) {
  const found = !!trial?.found;
  const near = !found && (trial?.bestDist ?? 9) === 1;
  return {
    found,
    bestDist: trial?.bestDist ?? 9,
    bonusScore: found ? 18 : near ? 8 : 0,
    rating: found ? "True Core Pinpointed" : near ? "Near Resonance" : "Blind Cut",
  };
}

/* =========================================================================
 * 7. HEAVENLY FLAME SUBJUGATION (炼化异火)
 *    4-round Soul-Suppression tug-of-war reading the Flame's surging intent.
 * ========================================================================= */
const FLAME_INTENTS = [
  { key: "coil",  name: "Coiling Core",  cn: "凝火盘踞", hint: "The flame condenses inward — crush its will with Soul-Press!", best: "suppress" },
  { key: "flare", name: "Raging Flare",  cn: "烈焰暴走", hint: "Blistering heat spikes outward — dampen it with Frost-Veil!", best: "quell" },
  { key: "surge", name: "Qi Tide Surge", cn: "灵火奔涌", hint: "Pure fire qi floods your meridians — guide it with Dantian-Draw!", best: "channel" },
];

export const FLAME_ACTIONS = [
  { key: "suppress", name: "Soul-Press",   cn: "神识镇压", desc: "Counters Coiling Core (+24 control)" },
  { key: "quell",    name: "Frost-Veil",   cn: "寒息镇火", desc: "Counters Raging Flare (−22 wildness, +14 control)" },
  { key: "channel",  name: "Dantian-Draw", cn: "引火归丹", desc: "Counters Qi Tide Surge (+26 control, −12 wildness)" },
];

export function createFlameTrial(c, flameKey, rng) {
  const flame = D.FLAME_BY_KEY[flameKey] || D.HEAVENLY_FLAMES[0];
  const tier = flame?.tier || 1;
  const birthFlame = Math.round((birthModifiers(c).flameBonus || 0) * 60);
  return {
    kind: "flame",
    flameKey: flame.key,
    flameName: flame.name,
    flameCn: flame.cn,
    control: clamp(35 + Math.floor((c?.soul || 30) / 10) + birthFlame, 30, 62),
    wildness: clamp(42 + tier * 6, 40, 78),
    round: 1,
    maxRounds: 4,
    intent: FLAME_INTENTS[rng.randint(0, FLAME_INTENTS.length - 1)],
    done: false,
    msg: `The ${flame.name} roars inside your meridian sea. Read its shifting intent to bend it into a spirit lotus!`,
  };
}

export function actFlameTrial(trial, actionKey, rng) {
  if (!trial || trial.done) return trial;
  const hit = actionKey === trial.intent?.best;
  if (hit) {
    if (actionKey === "suppress") { trial.control = clamp(trial.control + 24, 0, 100); trial.wildness = clamp(trial.wildness - 8, 0, 100); }
    else if (actionKey === "quell") { trial.control = clamp(trial.control + 14, 0, 100); trial.wildness = clamp(trial.wildness - 22, 0, 100); }
    else { trial.control = clamp(trial.control + 26, 0, 100); trial.wildness = clamp(trial.wildness - 12, 0, 100); }
    trial.msg = `✦ Perfect response! The ${trial.flameName} yields to your spirit sea.`;
  } else {
    trial.control = clamp(trial.control + 5, 0, 100);
    trial.wildness = clamp(trial.wildness + 16, 0, 100);
    trial.msg = `⚠ The ${trial.flameName} bucks wildly against your technique — heat surges!`;
  }
  if (trial.control >= 100 || trial.wildness >= 100 || trial.round >= trial.maxRounds) {
    trial.done = true;
  } else {
    trial.round++;
    trial.intent = FLAME_INTENTS[rng.randint(0, FLAME_INTENTS.length - 1)];
  }
  return trial;
}

export function flameSummary(trial) {
  const c = trial?.control || 0, w = trial?.wildness || 0;
  const subdued = w < 100 && (c >= 90 || c - w >= 35);
  const tempered = w < 100 && !subdued && c >= 65;
  return {
    rating: subdued ? "Lotus Subdued" : tempered ? "Tempered" : "Scorched",
    bonusChance: subdued ? 0.25 : tempered ? 0.12 : w >= 100 ? -0.05 : 0,
    control: c,
    wildness: w,
  };
}

/* =========================================================================
 * 8. ANCESTRAL SHRINE RESONANCE RITUAL (祭祖共鸣)
 *    3-incense ceremony harmonizing Spirit Smoke, Bloodline Offering, and Dao Chant
 *    against the Ancestral Tablet's shifting aura.
 * ========================================================================= */
const CLAN_RITUAL_AURAS = [
  { key: "still",   name: "Serene Incense Aura",  cn: "静香凝神", hint: "Pale sandalwood smoke curls straight upward — answer with Spirit Incense!", best: "incense" },
  { key: "crimson", name: "Bloodline Pulse Aura", cn: "血脉悸动", hint: "The ancestral tablets hum with warm crimson light — offer Bloodline Resonance!", best: "blood" },
  { key: "jade",    name: "Dao-Echo Aura",        cn: "祖训道音", hint: "Ancient jade script glows along the rafters — intone the Ancestral Chant!", best: "chant" },
];

export const CLAN_RITUAL_OFFERINGS = [
  { key: "incense", name: "Spirit Incense",     cn: "灵香敬祖", desc: "Matches Serene Incense Aura (+2 resonance, +Dao Heart)" },
  { key: "blood",   name: "Bloodline Offering", cn: "血脉引灵", desc: "Matches Bloodline Pulse Aura (+2 resonance, +Bloodline Purity)" },
  { key: "chant",   name: "Ancestral Chant",    cn: "诵读祖训", desc: "Matches Dao-Echo Aura (+2 resonance, +Clan Standing & Qi)" },
];

export function createClanRitualTrial(c, rng, mode = "worship") {
  const auras = [];
  for (let i = 0; i < 3; i++) {
    auras.push(CLAN_RITUAL_AURAS[rng.randint(0, CLAN_RITUAL_AURAS.length - 1)]);
  }
  const hallTier = c?.clan?.hallTier || 0;
  return {
    kind: "clan_ritual",
    mode: mode === "awakening" ? "awakening" : "worship",
    auras,
    step: 0,
    score: 0,
    hallTier,
    done: false,
    msg: mode === "awakening"
      ? "The clan's youths kneel before the Ancestral Tablets. Harmonize all 3 incense phases to awaken hidden prodigies!"
      : "Light the three ritual incense sticks and answer each aura from your ancestors' tablets.",
  };
}

export function actClanRitual(trial, offeringKey) {
  if (!trial || trial.done) return trial;
  const aura = trial.auras[trial.step];
  const off = CLAN_RITUAL_OFFERINGS.find(o => o.key === offeringKey);
  if (!aura || !off) return trial;
  if (offeringKey === aura.best) {
    trial.score += 2;
    trial.msg = `✦ Golden radiance pours from the tablets — ${off.name} resonates in pure harmony!`;
  } else {
    trial.score += 1;
    trial.msg = `The incense smoke drifts gently; the ancestors accept your ${off.name} politely.`;
  }
  trial.step++;
  if (trial.step >= trial.auras.length) trial.done = true;
  return trial;
}

export function clanRitualSummary(trial) {
  const s = trial?.score || 0;
  const perfect = s >= 6;
  const strong = s >= 5;
  return {
    rating: perfect ? "Ancestral Epiphany" : strong ? "Auspicious Blessing" : "Humble Tribute",
    score: s,
    maxScore: 6,
    bonusStanding: perfect ? 14 : strong ? 8 : 3,
    bonusHeart: perfect ? 8 : strong ? 5 : 2,
    bonusPurity: perfect ? 6 : strong ? 3 : 0,
    prodigyBonus: perfect ? 0.35 : strong ? 0.15 : 0,
  };
}
