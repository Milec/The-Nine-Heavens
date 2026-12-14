import * as D from "./data.js";
import { SKILLS } from "./combat.js";

const url = (folder, file) => new URL(`./assets/${folder}/${file}.webp`, import.meta.url).href;
const escape = value => String(value).replace(/[&<>"']/g, ch =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const image = (src, alt, cls, style = "") =>
  `<img class="game-art ${escape(cls)}" src="${escape(src)}" alt="${escape(alt)}" width="256" height="256" decoding="async"${style ? ` style="${escape(style)}"` : ""}>`;

export const PORTRAIT_FACES = [
  "child", "youth", "plain", "scarred", "rogue", "cultivator", "companion",
  "peerless", "noble", "sword", "alchemist", "frost", "astral", "saint",
  "sinister", "demon", "sectmaster", "elder", "twilight", "immortal",
];

function stableHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const APPEARANCE_BEAUTY_OFFSET = {
  hideous: -36, plain: -14, weathered: -10, ordinary: 0,
  comely: 16, roguish: 22, striking: 30, ethereal: 40, peerless: 46, immortal: 68,
};
const DAO_TO_ELEMENT = {
  fire: "Fire", ice: "Ice", lightning: "Lightning", sword: "Metal",
  void: "Void", slaughter: "Dark", karma: "Light", life: "Wood",
  space: "Void", time: "Light", chaos: "Chaos",
};
const ELEMENT_COLOR = {
  Fire: "#eb7c4c", Ice: "#7cd8f5", Water: "#5caae0", Metal: "#dbe2ef",
  Wood: "#6ed6a2", Earth: "#d3a86b", Lightning: "#b98fff", Thunder: "#b98fff",
  Wind: "#8ee6d2", Dark: "#d1476e", Light: "#f5dc8c", Void: "#a089fa", Chaos: "#e5a3ff",
};
const LIFE_STAGE_LABEL = {
  child: "Childhood",
  youth: "Youth",
  young_adult: "Youthful Prime",
  prime: "Full Prime",
  venerable: "Venerable",
  twilight: "Twilight Years",
  immortal: "Ageless Immortal",
};
const ALIGNMENT_LABEL = {
  saintly: "Living Saint",
  righteous: "Virtuous",
  neutral: "Unbound",
  sinister: "Blood-Soaked",
  demonic: "Demonic",
};
const BEAUTY_LABEL = {
  scarred: "Scarred & Harsh",
  plain: "Plain",
  ordinary: "Ordinary",
  comely: "Comely",
  radiant: "Peerless Radiance",
  immortal: "Immortal Grace",
};

function normalizePlayerSubject(c) {
  if (!c) return {};
  return {
    ...c,
    role: c.ownSect || (c.sectKey && c.sectRank === 5)
      ? "sectmaster"
      : (c.sectKey && c.sectRank >= 3 ? "elder" : (c.role || "")),
    demonic: c.demonic || (c.age >= 12 && (c.karma <= -110 || (c.karma <= -60 && (c.sectKey === "bloodcult" || c.ownSect?.alignment === "demonic")))),
  };
}

export function describePortrait(subject = {}) {
  const s = subject || {};
  const female = s.sex === "female" || (!s.sex && /^(Mother|Sister|Daughter)$/.test(s.kin || ""));
  const identity = `${s.title || ""} ${s.name || ""} ${s.kind || ""} ${s.sectKey || ""}`;
  const realm = clamp(Number(s.realm) || 0, 0, D.REALMS.length - 1);
  const awakened = s.awakened != null ? !!s.awakened : (realm > 0 || (s.age != null && Number(s.age) >= D.AWAKENING_AGE));
  const ascended = !!s.ascended || realm >= 10;
  const deceased = s.alive === false && !ascended;
  const age = s.age != null && Number.isFinite(Number(s.age)) ? Number(s.age) : null;
  const defaultSpan = D.REALMS[realm] ? D.REALMS[realm][3] : 80;
  const maxAge = s.maxAge != null && Number(s.maxAge) > 0 ? Number(s.maxAge) : defaultSpan;
  const lifeRatio = age != null && maxAge > 0 ? Math.max(0, age / maxAge) : null;

  // 1) Beauty / Presence tier (combines innate appearanceKey + live charm progression)
  const appearanceKey = s.appearanceKey || s.geno?.appearanceKey || null;
  const rawCharm = s.charm != null
    ? Number(s.charm)
    : (s.geno?.charm != null ? Number(s.geno.charm) + realm * 3 : null);
  let beautyScore = 48;
  let beautyTier = "ordinary";
  if (rawCharm != null || appearanceKey) {
    const ch = rawCharm != null ? rawCharm : 24;
    const offset = appearanceKey && APPEARANCE_BEAUTY_OFFSET[appearanceKey] != null
      ? APPEARANCE_BEAUTY_OFFSET[appearanceKey] : 0;
    beautyScore = Math.round(ch * 0.75 + 24 + offset);
    if (appearanceKey === "hideous" && ch < 55) beautyScore = Math.min(beautyScore, 10);
    if (beautyScore < 15) beautyTier = "scarred";
    else if (beautyScore < 35) beautyTier = "plain";
    else if (beautyScore < 62) beautyTier = "ordinary";
    else if (beautyScore < 88) beautyTier = "comely";
    else if (beautyScore < 118) beautyTier = "radiant";
    else beautyTier = "immortal";
  }

  // 2) Alignment spectrum (saintly | righteous | neutral | sinister | demonic)
  const sectMeta = s.sectKey && D.SECT_BY_KEY[s.sectKey];
  const sectAlign = s.ownSect?.alignment || (sectMeta ? sectMeta[2] : null);
  let alignment = "neutral";
  if (s.demonic || /demon|devil|bloodcult/i.test(identity)) {
    alignment = "demonic";
  } else if (s.karma != null && Number.isFinite(Number(s.karma))) {
    const k = Number(s.karma);
    if (k <= -110 || (k <= -60 && sectAlign === "demonic")) alignment = "demonic";
    else if (k <= -40 || sectAlign === "demonic") alignment = "sinister";
    else if (k >= 110) alignment = "saintly";
    else if (k >= 40 || (sectAlign === "righteous" && k >= 15)) alignment = "righteous";
    else alignment = "neutral";
  } else if (sectAlign === "demonic") {
    alignment = "demonic";
  } else if (sectAlign === "righteous") {
    alignment = (realm >= 7 || s.role === "sectmaster") ? "saintly" : "righteous";
  }
  if (age != null && age < 7 && alignment === "demonic") alignment = "sinister";

  // 3) Lifespan-aware apparent age (youth preservation scales with realm & grace;
  //    breaking through or taking longevity pills lowers age/maxAge and rejuvenates!)
  let lifeStage = "prime";
  let effectiveAgeRatio = lifeRatio;
  if (age != null && age < 7) {
    lifeStage = "child";
  } else if (age != null && age < 17) {
    lifeStage = "youth";
  } else if (ascended) {
    lifeStage = "immortal";
    effectiveAgeRatio = 0.18;
  } else if (lifeRatio != null) {
    const realmPreserve = Math.min(0.32, realm * 0.045);
    const beautyPreserve = beautyTier === "immortal" ? 0.08 : beautyTier === "radiant" ? 0.05 : 0;
    const preserve = Math.min(0.38, realmPreserve + beautyPreserve);
    effectiveAgeRatio = clamp(lifeRatio - preserve * Math.max(0, 1 - lifeRatio), 0, 1.25);
    if (effectiveAgeRatio >= 0.85) lifeStage = "twilight";
    else if (effectiveAgeRatio >= 0.65) lifeStage = "venerable";
    else if (effectiveAgeRatio >= 0.30) lifeStage = "prime";
    else lifeStage = "young_adult";
  } else {
    if (s.role === "elder" || s.role === "master" || /elder|abbot|ancient|patriarch/i.test(identity)) lifeStage = "venerable";
    else if (s.role === "disciple") lifeStage = "youth";
    else lifeStage = "prime";
  }

  // 4) Realm aura tier (0..5) & primary element
  const realmTier = ascended ? 5
    : (!awakened || realm === 0) ? 0
    : realm <= 2 ? 1
    : realm <= 4 ? 2
    : realm <= 6 ? 3
    : 4;
  const rootEl = awakened && s.root?.elements?.length ? s.root.elements[0] : null;
  const daoEl = s.daos?.length ? DAO_TO_ELEMENT[s.daos[0]] : null;
  const element = s.element || rootEl || (sectMeta && sectMeta[3]) || daoEl || null;
  const elementColor = (element && ELEMENT_COLOR[element]) || (alignment === "demonic" ? "#d1476e" : alignment === "saintly" ? "#f2d282" : "#6fd6b3");

  // 5) Conditions (default birth daoHeart is 10, so heart-demon unrest only appears
  //    once a cultivator has entered higher qi realms or carries demonic karma)
  const wounded = !deceased && s.health != null && Number(s.health) <= 35;
  const qiDeviation = !deceased && awakened && s.daoHeart != null && (
    (realm >= 2 && Number(s.daoHeart) < 18) || (Number(s.karma || 0) <= -30 && Number(s.daoHeart) < 25)
  );

  // 6) Base painted portrait selection across all 20 archetypes x 2 sexes (40 portraits)
  const rootKey = s.root?.key || s.geno?.rootKey || "";
  const bgKey = s.backgroundKey || "";
  const isAlchemist = s.sectKey === "pillpavilion" || bgKey === "physician"
    || (s.alchemySkill || 0) >= 35
    || /alchemist|pill|physician|apothecary|herbal|cauldron/i.test(identity);
  const isFrost = s.sectKey === "frostpalace" || rootKey === "iceroot"
    || element === "Ice" || /frost|glacial|winter|snow|moon palace/i.test(identity);
  const isAstral = s.sectKey === "starforge" || rootKey === "voidroot"
    || element === "Void" || bgKey === "scholar"
    || /star|astral|astronom|void|scholar|scribe|observatory/i.test(identity);
  const isSword = s.sectKey === "heavensword" || rootKey === "swordroot"
    || /sword|sabre|saber|blade/i.test(identity)
    || (Array.isArray(s.techniques) && s.techniques.some(key => /sword|flowing_light/.test(key)));
  const isNoble = bgKey === "royal" || bgKey === "imperial_heir" || bgKey === "noble"
    || (s.reputation || 0) >= 85
    || /imperial|royal|prince|princess|marquis|emperor|empress|noble/i.test(identity);
  const isRogueLike = appearanceKey === "roguish"
    || bgKey === "corsair" || bgKey === "nomad" || bgKey === "hunter"
    || s.role === "rogue" || /wander|rogue|vagabond|drifter|bandit|corsair/i.test(identity);
  const isHumbleMortal = !awakened && realm === 0 && (bgKey === "peasant" || bgKey === "beggar" || bgKey === "slave");

  const nobRank = s.nobility?.rank ?? s.nobilityRank ?? 0;
  const title = [s.title, ...(s.titles || [])].filter(Boolean).join(" ");
  const sovereign = nobRank >= 7 || s.courtOffice === "sovereign" || /\b(sovereign|emperor|empress)\b/i.test(title);
  const highKin = nobRank >= 6 || bgKey === "imperial_heir";
  const courtier = nobRank >= 1 || s.nobility?.imperialBlood || s.imperialBlood || s.geno?.imperialBlood
    || s.role === "court" || s.courtOffice || ["noble", "royal"].includes(bgKey)
    || /\b(imperial|royal|prince|princess|marquis|noble)\b/i.test(title);
  const imperial = !!(sovereign || nobRank >= 5 || s.courtOffice);
  const portraitSeed = stableHash(String(s.nid ?? s.name ?? ""));

  // saint_m / sectmaster are aged, bearded paintings: a young or prime man must
  // never wear them. Young male saints keep a youthful face (the golden saintly
  // halo still comes from the overlay), and young male rulers take "noble".
  const youngPrimeMale = !female && lifeStage !== "venerable" && lifeStage !== "twilight"
    && (lifeRatio == null || lifeRatio < 0.45);
  const youngMaleRuler = !female && (lifeStage === "young_adult" || (lifeRatio != null && lifeRatio < 0.35))
    && lifeStage !== "child" && lifeStage !== "youth";
  const rulerFace = youngMaleRuler ? "noble" : "sectmaster";
  const saintYouth = alignment === "saintly" && youngPrimeMale;

  let face = "cultivator";
  if (sovereign) {
    face = ascended ? "immortal" : rulerFace;
  } else if (highKin) {
    face = ["noble", rulerFace][portraitSeed % 2];
  } else if (courtier) {
    const pool = nobRank >= 4 || s.courtOffice
      ? ["noble", rulerFace, "astral", "peerless"]
      : ["noble", "astral", "peerless", "companion"];
    face = pool[portraitSeed % pool.length];
  } else if (lifeStage === "child") {
    face = "child";
  } else if (lifeStage === "youth") {
    face = (alignment === "demonic" && age != null && age >= 12) ? "demon" : "youth";
  } else if (ascended) {
    face = alignment === "demonic" ? "demon" : "immortal";
  } else if (lifeStage === "twilight") {
    face = "twilight";
  } else if (alignment === "demonic") {
    face = "demon";
  } else if (beautyTier === "scarred") {
    face = "scarred";
  } else if (s.role === "sectmaster" || /sect master|patriarch|matriarch/i.test(identity)) {
    face = alignment === "saintly" ? (saintYouth ? (youngMaleRuler ? "noble" : "immortal") : "saint")
      : alignment === "sinister" ? "sinister" : rulerFace;
  } else if (alignment === "saintly" && !saintYouth) {
    face = "saint";
  } else if (lifeStage === "venerable" || ((s.role === "elder" || s.role === "master" || /elder|abbot/i.test(identity)) && (lifeRatio == null || lifeRatio >= 0.45))) {
    face = "elder";
  } else if (alignment === "sinister") {
    face = "sinister";
  } else if (beautyTier === "immortal" || (beautyTier === "radiant" && (appearanceKey === "peerless" || appearanceKey === "ethereal" || appearanceKey === "immortal" || (rawCharm != null && rawCharm >= 90)))) {
    face = "peerless";
  } else if (isAlchemist) {
    face = "alchemist";
  } else if (isFrost) {
    face = "frost";
  } else if (isAstral) {
    face = "astral";
  } else if (isSword) {
    face = "sword";
  } else if (isNoble) {
    face = "noble";
  } else if (beautyTier === "plain" || isHumbleMortal) {
    face = "plain";
  } else if (beautyTier === "radiant" || s.role === "companion" || (lifeStage === "young_adult" && beautyTier === "comely")) {
    face = "companion";
  } else if (isRogueLike) {
    face = "rogue";
  } else if (lifeStage === "young_adult" && realm <= 1) {
    face = "youth";
  } else if (s.nid != null || s.role === "world" || s.role === "genius" || s.role === "disciple") {
    // Deterministic variety for living-world NPCs so crowds & boards look richly diverse
    const pool = realm >= 5
      ? ["cultivator", "noble", "astral", "alchemist", "companion"]
      : realm >= 2
        ? ["cultivator", "rogue", "companion", "alchemist", "frost", "astral"]
        : ["cultivator", "plain", "rogue", "youth"];
    const key = String(s.nid != null ? s.nid : (s.name || ""));
    face = pool[stableHash(key) % pool.length];
  }
  if (saintYouth && !sovereign && !highKin && !courtier && lifeStage !== "child" && lifeStage !== "youth"
      && !["peerless", "alchemist", "frost", "astral", "sword", "noble", "immortal"].includes(face)) {
    face = "immortal"; // radiant youthful immortal robes rather than the aged saint_m painting
  }

  const beautyLabel = beautyTier === "plain" && appearanceKey === "weathered"
    ? "Weathered"
    : beautyTier === "comely" && (appearanceKey === "striking" || beautyScore >= 76)
      ? "Striking"
      : beautyTier === "radiant" && appearanceKey === "ethereal"
        ? "Ethereal"
        : BEAUTY_LABEL[beautyTier];
  const pctSpan = lifeRatio != null && !ascended ? Math.min(100, Math.round(lifeRatio * 100)) : null;
  const traits = [
    { kind: "stage", tone: lifeStage === "twilight" ? "warn" : lifeStage === "immortal" ? "gold" : "jade",
      label: pctSpan != null && lifeStage !== "child" && lifeStage !== "youth"
        ? `${LIFE_STAGE_LABEL[lifeStage]} (${pctSpan}% span)`
        : LIFE_STAGE_LABEL[lifeStage] },
    { kind: "align", tone: alignment === "demonic" || alignment === "sinister" ? "crimson" : alignment === "saintly" || alignment === "righteous" ? "gold" : "muted",
      label: ALIGNMENT_LABEL[alignment] },
    { kind: "beauty", tone: beautyTier === "immortal" || beautyTier === "radiant" ? "rose" : beautyTier === "scarred" ? "muted" : "jade",
      label: rawCharm != null ? `${beautyLabel} · Charm ${Math.round(rawCharm)}` : beautyLabel },
  ];
  if (element && realmTier >= 1) traits.push({ kind: "element", tone: "element", label: `${element} Qi` });
  if (wounded) traits.push({ kind: "condition", tone: "crimson", label: "Wounded" });
  if (qiDeviation) traits.push({ kind: "condition", tone: "violet", label: "Heart-Demon Unrest" });
  if (deceased) traits.push({ kind: "condition", tone: "muted", label: "Departed" });

  const summary = `${LIFE_STAGE_LABEL[lifeStage]} · ${ALIGNMENT_LABEL[alignment]} · ${beautyLabel}`
    + (wounded ? " · Wounded" : "")
    + (qiDeviation ? " · Heart-Demon" : "");

  return {
    url: url("portraits", `${face}_${female ? "f" : "m"}`),
    face,
    sex: female ? "female" : "male",
    age,
    maxAge,
    lifeRatio,
    effectiveAgeRatio,
    lifeStage,
    alignment,
    beautyTier,
    beautyScore,
    beautyLabel,
    realm,
    realmTier,
    element,
    elementColor,
    wounded,
    qiDeviation,
    deceased,
    ascended,
    imperial,
    summary,
    traits,
  };
}

export function describePlayerPortrait(c) {
  return describePortrait(normalizePlayerSubject(c));
}

export function portraitUrlForNpc(npc = {}) {
  return describePortrait(npc).url;
}

export function portraitUrlForPlayer(c) {
  return describePlayerPortrait(c).url;
}

function portraitFilterCss(d) {
  if (d.deceased) return "grayscale(.82) sepia(.22) brightness(.86) contrast(1.06)";
  let b = 1, ct = 1, sat = 1, sep = 0;
  // Lifespan / apparent aging tone
  if (d.lifeStage === "twilight") { sat *= 0.72; b *= 0.94; ct *= 1.06; }
  else if (d.lifeStage === "venerable") { sat *= 0.88; ct *= 1.03; }
  else if (d.lifeStage === "immortal") { b *= 1.08; sat *= 1.08; ct *= 1.03; }
  // Beauty / presence grading
  if (d.beautyTier === "scarred") { sat *= 0.76; ct *= 1.16; b *= 0.90; sep += 0.08; }
  else if (d.beautyTier === "plain") { sat *= 0.85; b *= 0.95; }
  else if (d.beautyTier === "comely") { b *= 1.04; sat *= 1.06; }
  else if (d.beautyTier === "radiant") { b *= 1.07; sat *= 1.09; }
  else if (d.beautyTier === "immortal") { b *= 1.10; sat *= 1.12; }
  // Alignment mood
  if (d.alignment === "saintly") { b *= 1.04; sep += 0.05; }
  else if (d.alignment === "sinister") { ct *= 1.12; b *= 0.92; sat *= 0.92; }
  else if (d.alignment === "demonic") { ct *= 1.13; sat *= 1.08; }
  // Wounds & heart-demon pallor
  if (d.wounded) { sat *= 0.78; b *= 0.91; ct *= 1.06; }
  if (d.qiDeviation) { ct *= 1.08; b *= 0.94; }
  b = clamp(b, 0.76, 1.18);
  ct = clamp(ct, 0.85, 1.28);
  sat = clamp(sat, 0.55, 1.24);
  const parts = [];
  if (Math.abs(b - 1) > 0.01) parts.push(`brightness(${b.toFixed(2)})`);
  if (Math.abs(ct - 1) > 0.01) parts.push(`contrast(${ct.toFixed(2)})`);
  if (Math.abs(sat - 1) > 0.01) parts.push(`saturate(${sat.toFixed(2)})`);
  if (sep > 0.01) parts.push(`sepia(${sep.toFixed(2)})`);
  return parts.join(" ");
}

function portraitOverlaySvg(d, compact = false) {
  const defs = [];
  const layers = [];

  // Purely atmospheric soft-feathered glows & bokeh motes (no hard lines or geometric shapes)
  if (d.ascended || d.alignment === "saintly") {
    const gid = d.ascended ? "pt-halo-asc" : "pt-halo-snt";
    defs.push(`<radialGradient id="${gid}" cx="50%" cy="14%" r="62%"><stop offset="0%" stop-color="#fff0bc" stop-opacity="${d.ascended ? ".38" : ".28"}"/><stop offset="55%" stop-color="#f0c86e" stop-opacity=".09"/><stop offset="100%" stop-color="#f0c86e" stop-opacity="0"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#${gid})"/>`);
    if (!compact) {
      defs.push(`<radialGradient id="pt-mote"><stop offset="0%" stop-color="#fff6d6" stop-opacity=".72"/><stop offset="45%" stop-color="#f5d482" stop-opacity=".24"/><stop offset="100%" stop-color="#f5d482" stop-opacity="0"/></radialGradient>`);
      layers.push(`<circle cx="19" cy="18" r="4.8" fill="url(#pt-mote)"/><circle cx="82" cy="22" r="4" fill="url(#pt-mote)"/><circle cx="76" cy="12" r="2.8" fill="url(#pt-mote)"/>`);
    }
  } else if (d.alignment === "righteous" && !compact) {
    defs.push(`<radialGradient id="pt-jade" cx="50%" cy="6%" r="58%"><stop offset="0%" stop-color="#a8ebd4" stop-opacity=".20"/><stop offset="100%" stop-color="#6fd6b3" stop-opacity="0"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#pt-jade)"/>`);
  }

  if (d.alignment === "demonic" || d.alignment === "sinister") {
    const gid = d.alignment === "demonic" ? "pt-miasma-dem" : "pt-miasma-sin";
    const peak = d.alignment === "demonic" ? ".42" : ".26";
    defs.push(`<radialGradient id="${gid}" cx="50%" cy="100%" r="68%"><stop offset="0%" stop-color="#9e1436" stop-opacity="${peak}"/><stop offset="58%" stop-color="#4e0c22" stop-opacity=".12"/><stop offset="100%" stop-color="#200612" stop-opacity="0"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#${gid})"/>`);
    if (d.alignment === "demonic" && !compact) {
      defs.push(`<radialGradient id="pt-ember"><stop offset="0%" stop-color="#ff7a96" stop-opacity=".68"/><stop offset="50%" stop-color="#c92850" stop-opacity=".20"/><stop offset="100%" stop-color="#c92850" stop-opacity="0"/></radialGradient>`);
      layers.push(`<circle cx="16" cy="82" r="4.2" fill="url(#pt-ember)"/><circle cx="85" cy="76" r="3.8" fill="url(#pt-ember)"/><circle cx="24" cy="64" r="2.6" fill="url(#pt-ember)"/>`);
    }
  }

  if ((d.beautyTier === "radiant" || d.beautyTier === "immortal") && !compact) {
    const bid = d.beautyTier === "immortal" ? "pt-blush-imm" : "pt-blush-rad";
    const col = d.beautyTier === "immortal" ? "#fff0cc" : "#f9cedc";
    defs.push(`<radialGradient id="${bid}"><stop offset="0%" stop-color="${col}" stop-opacity=".64"/><stop offset="50%" stop-color="${col}" stop-opacity=".18"/><stop offset="100%" stop-color="${col}" stop-opacity="0"/></radialGradient>`);
    layers.push(`<circle cx="15" cy="24" r="5.2" fill="url(#${bid})"/><circle cx="85" cy="30" r="4.2" fill="url(#${bid})"/>`);
    if (d.beautyTier === "immortal") {
      layers.push(`<circle cx="80" cy="78" r="3.8" fill="url(#${bid})"/><circle cx="22" cy="76" r="3.2" fill="url(#${bid})"/>`);
    }
  }

  if (d.wounded) {
    defs.push(`<radialGradient id="pt-wound" cx="50%" cy="50%" r="68%"><stop offset="52%" stop-color="#8c101c" stop-opacity="0"/><stop offset="86%" stop-color="#9e1624" stop-opacity=".32"/><stop offset="100%" stop-color="#6b0a14" stop-opacity=".58"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#pt-wound)"/>`);
  }

  if (d.qiDeviation) {
    defs.push(`<radialGradient id="pt-qidev" cx="50%" cy="50%" r="66%"><stop offset="54%" stop-color="#3c1466" stop-opacity="0"/><stop offset="88%" stop-color="#6a2eb0" stop-opacity=".28"/><stop offset="100%" stop-color="#2c0b4e" stop-opacity=".52"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#pt-qidev)"/>`);
  }

  if (d.deceased) {
    defs.push(`<linearGradient id="pt-haze" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stop-color="#141822" stop-opacity=".46"/><stop offset="45%" stop-color="#c8c4b8" stop-opacity=".08"/><stop offset="100%" stop-color="#141822" stop-opacity="0"/></linearGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#pt-haze)"/>`);
  }

  if (!layers.length) return "";
  if (d.imperial) {
    defs.push(`<radialGradient id="pt-imperial-gold" cx="50%" cy="0%" r="80%"><stop offset="0%" stop-color="#ffe6a4" stop-opacity=".42"/><stop offset="100%" stop-color="#dba94b" stop-opacity="0"/></radialGradient>`);
    layers.push(`<rect width="100" height="100" fill="url(#pt-imperial-gold)"/>`);
  }
  return `<svg class="pt-fx" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${layers.join("")}</svg>`;
}

export function renderDynamicPortrait(desc, alt = "", cls = "", opts = {}) {
  const compact = !!opts.compact;
  const filter = portraitFilterCss(desc);
  const classes = [
    "dyn-portrait",
    `pt-align-${desc.alignment}`,
    `pt-beauty-${desc.beautyTier}`,
    `pt-stage-${desc.lifeStage}`,
    `pt-realm-${desc.realmTier}`,
    desc.wounded ? "pt-wounded" : "",
    desc.qiDeviation ? "pt-qidev" : "",
    desc.deceased ? "pt-deceased" : "",
    desc.ascended ? "pt-ascended" : "",
    desc.imperial ? "pt-imperial" : "",
    compact ? "pt-compact" : "",
    cls,
  ].filter(Boolean).join(" ");
  const titleAttr = opts.noTitle ? "" : ` title="${escape(alt ? `${alt} — ${desc.summary}` : desc.summary)}"`;
  const styleAttr = ` style="--pt-el:${escape(desc.elementColor)}"`;
  return `<span class="${escape(classes)}"${styleAttr}${titleAttr}>${image(desc.url, alt, "portrait-art", filter ? `filter:${filter}` : "")}${portraitOverlaySvg(desc, compact)}</span>`;
}

export function portraitForPlayer(c, alt = "", cls = "", opts = {}) {
  const desc = describePlayerPortrait(c);
  return renderDynamicPortrait(desc, alt || c?.name || "", cls, opts);
}

export function portraitForNpc(npc = {}, alt = "", cls = "", opts = {}) {
  const desc = describePortrait(npc);
  return renderDynamicPortrait(desc, alt || npc?.name || "", cls, opts);
}

export function portraitTraitsHtml(desc) {
  if (!desc || !desc.traits?.length) return "";
  return `<div class="pt-traits">${desc.traits.map(t =>
    `<span class="pt-trait tone-${escape(t.tone)}"${t.kind === "element" ? ` style="--pt-el:${escape(desc.elementColor)}"` : ""}>${escape(t.label)}</span>`
  ).join("")}</div>`;
}

export function portraitHtml(src, alt = "", cls = "") {
  if (src && typeof src === "object" && src.url) return renderDynamicPortrait(src, alt, cls);
  return image(src, alt, `portrait-art ${cls}`);
}

const slotIcons = {
  weapon: "weapon_sword", treasure: "treasure_gourd", robe: "robe_silk",
  headpiece: "headpiece_crown", boots: "boots_cloud", ring: "ring_jade",
};
const pillIcons = {
  qi: "pill_qi", heal: "pill_heal", body: "pill_heal", soul: "pill_qi",
  breakthrough: "pill_breakthrough", comprehension: "pill_qi", charm: "pill_heal",
  daoheart: "pill_qi", fortune: "pill_breakthrough", longevity: "pill_breakthrough",
};

function artifactIcon(key) {
  const art = D.ARTIFACT_BY_KEY[key];
  if (!art) return "treasure_gourd";
  const [, name, slot, grade] = art;
  if (slot === "weapon") {
    if (D.artifactElement(key) === "Dark" || /blood|demon|soul|devil/i.test(name)) return "weapon_demonic";
    if (!/sword|sabre|saber|blade/i.test(name)) return "weapon_heavy";
  }
  if (slot === "robe" && /armou?r|mail|plate|carapace/i.test(name)) return "robe_armor";
  if (slot === "treasure") {
    if (/mirror/i.test(name)) return "treasure_mirror";
    if (/pagoda|bell|seal|tower|crown/i.test(name) || D.ARTIFACT_GRADE_RANK[grade] >= 3) return "treasure_pagoda";
  }
  return slotIcons[slot];
}

function sundryIcon(key) {
  const name = key || "";
  if (/array|flag|banner/i.test(name)) return "array_flag";
  if (/puppet|automaton/i.test(name)) return "puppet_core";
  if (/lantern/i.test(name)) return "soul_lantern";
  if (/wine|tea|brew/i.test(name)) return "spirit_wine";
  if (/star.*core|starfall.*core|meteor/i.test(name)) return "star_core";
  if (/insect|beetle|centipede|silkworm|moth|bee/i.test(name)) return "spirit_insect";
  if (/beast.*core|neidan|core/i.test(name)) return "beast_core";
  if (/ore|iron|ingot|crystal|essence|specialty/i.test(name)) return "specialty_ore";
  if (/herb/i.test(name)) return "herb_spirit";
  if (/stone|shard/i.test(name)) return "stone_spirit";
  if (/charm|talisman/i.test(name)) return "talisman_charm";
  if (/foundation|breakthrough/i.test(name)) return "pill_breakthrough";
  if (/pill/i.test(name)) return "pill_qi";
  if (/lotion|salve/i.test(name)) return "pill_heal";
  if (/jade|pendant/i.test(name) && !/slip/i.test(name)) return "ring_jade";
  if (/sword|sabre|saber|blade/i.test(name)) return "weapon_sword";
  return "manual_scroll";
}

export function itemIconUrl(kind, key) {
  const icons = {
    talisman: "talisman_charm", herb: "herb_spirit", stone: "stone_spirit", manual: "manual_scroll",
    array: "array_flag", beast_core: "beast_core", star_core: "star_core", insect: "spirit_insect",
    specialty: "specialty_ore", ore: "specialty_ore",
    brew: "spirit_wine", wine: "spirit_wine", puppet: "puppet_core", lantern: "soul_lantern",
  };
  const file = kind === "artifact" ? artifactIcon(key)
    : kind === "slot" ? slotIcons[key]
    : kind === "pill" ? pillIcons[key] || "pill_qi"
    : kind === "specialty" && key === "star_core" ? "star_core"
    : kind === "sundry" ? sundryIcon(key) : icons[kind];
  return url("items", file || "treasure_gourd");
}

export function itemIconHtml(kind, key, alt = "", cls = "") {
  const grade = kind === "artifact" ? D.artifactGrade(key) : null;
  return image(itemIconUrl(kind, key), alt, `item-art ${grade ? "grade-" + grade.toLowerCase() : ""} ${cls}`);
}

const skillById = Object.fromEntries(Object.values(SKILLS).map(skill => [skill.id, skill]));
const techStyles = {
  basic_breathing: "guard", five_beasts: "beast", spiritbeast_primal: "beast", moon_mirror: "moon",
  great_void: "void", heaven_slash: "sabre", mirror_parry: "light", vajra_body: "earth",
  cloudmist_veil: "water", fiveelem_cycle: "light",
};
const elementIcons = {
  Metal: "sword", Wood: "wood", Water: "water", Fire: "fire", Earth: "earth", Ice: "ice",
  Lightning: "lightning", Thunder: "lightning", Dark: "dark", Light: "light", Wind: "movement",
  Void: "void", Chaos: "void",
};

export function techIconUrl(skillOrKey) {
  const key = typeof skillOrKey === "string" ? skillOrKey : skillOrKey?.tech || skillOrKey?.id;
  const skill = typeof skillOrKey === "object" ? skillOrKey : SKILLS[key] || skillById[key];
  const style = D.MOVEMENT_BY_KEY[key] ? "movement" : techStyles[skill?.tech || key]
    || elementIcons[skill?.element] || (skill?.type === "defend" ? "guard" : skill?.type === "heal" ? "moon" : "strike");
  return url("techniques", `tech_${style}`);
}

export function techIconHtml(skillOrKey, alt = "", cls = "") {
  return image(techIconUrl(skillOrKey), alt, `tech-art ${cls}`);
}

/* ============================ splash cards ============================ */
export const EVENT_SPLASH_KEYS = [
  "ev_abyssal_chasm", "ev_ambush", "ev_artifact_forge", "ev_auction", "ev_awakening", "ev_beast_tide",
  "ev_bottleneck", "ev_calamity", "ev_childhood", "ev_clan_council", "ev_cultivation_manual", "ev_dao_debate", "ev_dao_lecture",
  "ev_duel", "ev_epiphany", "ev_family_tree", "ev_festival", "ev_formation_array", "ev_grand_assembly", "ev_grand_codex",
  "ev_heart_demon", "ev_illness", "ev_imperial_court", "ev_marriage", "ev_mortal_town", "ev_relic_appraisal", "ev_romance", "ev_ruin", "ev_sect_hall",
  "ev_sect_war", "ev_soul_avatar", "ev_spirit_spring", "ev_spirit_swarm", "ev_starfall_crater", "ev_tianji_pavilion", "ev_twilight",
  "ev_wandering_sage", "ev_wheel_of_fate", "ev_wild_beast", "ev_world_calamity",
  "saga_abyssal_descent", "saga_alchemy", "saga_ancientclan", "saga_auctionhouse", "saga_avatar_dao",
  "saga_beastking", "saga_bloodline", "saga_calamity_tide", "saga_convergence", "saga_demonpath",
  "saga_foundling", "saga_heavenly_fire", "saga_heavenlytrial", "saga_immortal_court",
  "saga_mortalcrown", "saga_nine_heavens_ascension", "saga_pastwill", "saga_plague",
  "saga_puppet_legacy", "saga_rebornbond", "saga_schism", "saga_sealedwill", "saga_severing",
  "saga_soulpoison", "saga_starfall_destiny", "saga_swordtomb", "saga_tragedy", "saga_tutelage",
  "saga_weaponspirit", "saga_world_shaper",
];

export const DEED_SPLASH_KEYS = [
  "deed_abyss_delve", "deed_alchemy", "deed_arena", "deed_array", "deed_bloodline_awaken", "deed_boss_fight", "deed_breathing_art",
  "deed_call_to_arms", "deed_caravan", "deed_clan", "deed_codex", "deed_comprehend_dao", "deed_courtship",
  "deed_cultivate", "deed_defend_sect", "deed_drill_art", "deed_dual_cultivate", "deed_feud_duel",
  "deed_footwork", "deed_forge_art", "deed_forge_artifact", "deed_hunt_beast", "deed_mingle",
  "deed_nemesis", "deed_nobility", "deed_odd_jobs", "deed_pocket_grotto", "deed_qi_pill", "deed_rankboard",
  "deed_refine_presence", "deed_rest", "deed_seclusion", "deed_secret_realm", "deed_sect_mission",
  "deed_sect_recruit", "deed_sect_war", "deed_skirmish", "deed_slay_demon", "deed_social_bond",
  "deed_soul_avatar", "deed_spirit_field", "deed_spirit_vein", "deed_star_divine", "deed_still_heart",
  "deed_study_scriptures", "deed_take_disciple", "deed_talisman", "deed_teach_art",
  "deed_teleport_array", "deed_temper_body", "deed_temper_soul", "deed_tournament",
  "deed_train_body", "deed_travel", "deed_wander", "deed_world_monument",
];

const EVENT_SPLASH_SET = new Set(EVENT_SPLASH_KEYS);
const DEED_SPLASH_SET = new Set(DEED_SPLASH_KEYS);

export const EVENT_SPLASH_MAP = {
  // 18 multi-year sagas (55 events)
  swordtomb_start: "saga_swordtomb", swordtomb_trial: "saga_swordtomb",
  swordtomb_master: "saga_swordtomb", swordtomb_haunt: "saga_swordtomb",
  foundling_start: "saga_foundling", foundling_lost: "saga_foundling",
  foundling_raise: "saga_foundling", foundling_grown: "saga_foundling",
  soulpoison_start: "saga_soulpoison", soulpoison_seek: "saga_soulpoison",
  soulpoison_crisis: "saga_soulpoison",
  tutelage_start: "saga_tutelage", tutelage_trial: "saga_tutelage",
  tutelage_graduation: "saga_tutelage",
  beastking_start: "saga_beastking", beastking_lost: "saga_beastking",
  beastking_trial: "saga_beastking", beastking_boon: "saga_beastking",
  sealedwill_start: "saga_sealedwill", sealedwill_pull: "saga_sealedwill",
  sealedwill_climax: "saga_sealedwill",
  schism_start: "saga_schism", schism_moot: "saga_schism", schism_resolve: "saga_schism",
  rebornbond_start: "saga_rebornbond",
  demonpath_start: "saga_demonpath", demonpath_deepen: "saga_demonpath",
  demonpath_climax: "saga_demonpath",
  bloodline_start: "saga_bloodline", bloodline_trial: "saga_bloodline",
  bloodline_climax: "saga_bloodline",
  tragedy_start: "saga_tragedy", tragedy_moot: "saga_tragedy", tragedy_crisis: "saga_tragedy",
  alchemy_start: "saga_alchemy", alchemy_trial: "saga_alchemy", alchemy_climax: "saga_alchemy",
  severing_start: "saga_severing", severing_trial: "saga_severing", severing_climax: "saga_severing",
  convergence_start: "saga_convergence", convergence_trial: "saga_convergence", convergence_climax: "saga_convergence",
  plague_start: "saga_plague", plague_trial: "saga_plague", plague_climax: "saga_plague",
  auctionhouse_start: "saga_auctionhouse", auctionhouse_trial: "saga_auctionhouse", auctionhouse_climax: "saga_auctionhouse",
  ancientclan_start: "saga_ancientclan", ancientclan_trial: "saga_ancientclan", ancientclan_climax: "saga_ancientclan",
  heavenlytrial_start: "saga_heavenlytrial", heavenlytrial_trial: "saga_heavenlytrial", heavenlytrial_climax: "saga_heavenlytrial",
  weaponspirit_start: "saga_weaponspirit", weaponspirit_trial: "saga_weaponspirit", weaponspirit_climax: "saga_weaponspirit",
  mortalcrown_start: "saga_mortalcrown", mortalcrown_trial: "saga_mortalcrown", mortalcrown_climax: "saga_mortalcrown",
  pastwill_start: "saga_pastwill", pastwill_trial: "saga_pastwill", pastwill_climax: "saga_pastwill",
  heavenly_fire_start: "saga_heavenly_fire", heavenly_fire_trial: "saga_heavenly_fire", heavenly_fire_climax: "saga_heavenly_fire",
  puppet_legacy_start: "saga_puppet_legacy", puppet_legacy_trial: "saga_puppet_legacy", puppet_legacy_climax: "saga_puppet_legacy",
  immortal_court_start: "saga_immortal_court", immortal_court_trial: "saga_immortal_court", immortal_court_climax: "saga_immortal_court",
  world_shaper_start: "saga_world_shaper", world_shaper_trial: "saga_world_shaper", world_shaper_climax: "saga_world_shaper",
  calamity_tide_start: "saga_calamity_tide", calamity_tide_trial: "saga_calamity_tide", calamity_tide_climax: "saga_calamity_tide",
  starfall_destiny: "saga_starfall_destiny",
  starfall_destiny_start: "saga_starfall_destiny", starfall_destiny_trial: "saga_starfall_destiny", starfall_destiny_climax: "saga_starfall_destiny",
  nine_heavens_ascension: "saga_nine_heavens_ascension",
  nine_heavens_ascension_start: "saga_nine_heavens_ascension", nine_heavens_ascension_trial: "saga_nine_heavens_ascension", nine_heavens_ascension_climax: "saga_nine_heavens_ascension",
  abyssal_descent: "saga_abyssal_descent",
  abyssal_descent_start: "saga_abyssal_descent", abyssal_descent_trial: "saga_abyssal_descent", abyssal_descent_climax: "saga_abyssal_descent",
  avatar_dao: "saga_avatar_dao",
  avatar_dao_start: "saga_avatar_dao", avatar_dao_trial: "saga_avatar_dao", avatar_dao_climax: "saga_avatar_dao",

  // Wave 3 living-cosmos reactive events & dialogues (29)
  w3_auction_road_ambush: "ev_ambush",
  w3_centennial_ruin_rival: "ev_ruin",
  w3_dao_debate_plaza: "ev_dao_debate",
  w3_spirit_vein_omen: "ev_spirit_spring",
  w3_unrest_refugee_caravan: "ev_sect_war",
  w3_sect_border_patrol: "ev_sect_hall",
  w3_ancient_geomantic_array: "ev_formation_array",
  w3_ruin_ward_inversion: "ev_formation_array",
  w3_midnight_forging_epiphany: "ev_artifact_forge",
  w3_weapon_spirit_quiet_hours: "saga_weaponspirit",
  w3_tianji_teahouse_slip: "ev_tianji_pavilion",
  w3_rival_bounty_hunter: "ev_ambush",
  w3_blood_feud_avenger: "ev_duel",
  w3_favor_repaid_crisis: "ev_wandering_sage",
  w3_clan_envoy_visit: "ev_clan_council",
  w3_mortal_court_kowtow: "ev_imperial_court",
  w3_dynastic_war_karma: "saga_mortalcrown",
  w3_pill_toxicity_flare: "ev_bottleneck",
  w3_dao_scar_autumn_rain: "ev_illness",
  w3_mortal_tempering_ferry: "ev_mortal_town",
  w3_mortal_tempering_wedding: "ev_festival",
  w3_specialty_caravan: "ev_auction",
  w3_elder_tea_barter: "ev_auction",
  w3_past_life_ruin_whispers: "saga_pastwill",
  w3_upper_realm_envoy_suppression: "ev_calamity",
  dlg_weapon_spirit_dao: "saga_weaponspirit",
  dlg_tianji_seer: "ev_tianji_pavilion",
  dlg_feud_avenger_parley: "ev_duel",
  dlg_rival_elder_dao: "ev_dao_debate",

  // Wave 4 immortal-cosmos reactive events & dialogues (27)
  w4_volcanic_flame_rumor: "saga_heavenly_fire",
  w4_furnace_flame_resonance: "ev_artifact_forge",
  w4_rival_alchemist_covet: "saga_heavenly_fire",
  w4_dew_spirit_blessing: "ev_spirit_spring",
  w4_garden_spirit_thief: "ev_wild_beast",
  w4_derelict_puppet_workshop: "saga_puppet_legacy",
  w4_rogue_ironwood_bridge: "saga_puppet_legacy",
  w4_bandit_toll_road: "ev_ambush",
  w4_black_market_lantern: "ev_tianji_pavilion",
  w4_escort_guild_gratitude: "ev_auction",
  w4_drunken_sword_immortal: "ev_festival",
  w4_moonlit_tea_pavilion: "ev_festival",
  w4_storm_watcher_tips: "ev_calamity",
  w4_tribulation_scar_hum: "saga_immortal_court",
  w4_rival_sect_envoy: "ev_sect_hall",
  w4_soul_lantern_flicker: "ev_twilight",
  w4_waterfall_element_fusion: "ev_epiphany",
  w4_ancient_dao_domain_glimpse: "ev_dao_debate",
  w4_cliffside_stele_rubbing: "ev_ruin",
  w4_ruin_cartographer_trade: "ev_tianji_pavilion",
  w4_merit_halo_parting_storm: "saga_immortal_court",
  w4_karmic_blood_whispers: "ev_heart_demon",
  w4_tavern_epithet_ballad: "ev_festival",
  w4_merit_debt_pilgrim: "ev_wandering_sage",
  dlg_w4_flame_keeper: "saga_heavenly_fire",
  dlg_w4_puppet_automaton: "saga_puppet_legacy",
  dlg_w4_merit_arbiter: "saga_immortal_court",

  // Wave 5 living-world & world-shaping reactive events & dialogues (27)
  w5_dry_spring_petition: "ev_spirit_spring",
  w5_vein_poacher_confrontation: "saga_world_shaper",
  w5_ancient_dragon_vein_pulse: "saga_world_shaper",
  w5_migrating_prodigy_caravan: "ev_auction",
  w5_refugee_camp_crossroads: "ev_world_calamity",
  w5_specialty_shortage_boom: "ev_auction",
  w5_mountain_pass_roadbuilders: "saga_world_shaper",
  w5_merchant_guild_charter: "ev_auction",
  w5_abyssal_miasma_omen: "ev_world_calamity",
  w5_plague_apothecary_vigil: "ev_world_calamity",
  w5_volcanic_ash_sky: "saga_calamity_tide",
  w5_market_square_debate: "ev_dao_lecture",
  w5_young_listener_epiphany: "ev_dao_lecture",
  w5_warring_sect_envoys: "ev_sect_war",
  w5_fallen_sect_survivors: "ev_sect_hall",
  w5_border_skirmish_truce: "ev_sect_war",
  w5_tavern_song_of_your_deeds: "ev_festival",
  w5_terrified_village_tribute: "ev_heart_demon",
  w5_righteous_inspector_audit: "ev_tianji_pavilion",
  w5_celestial_omen_altar: "ev_epiphany",
  w5_blood_moon_cultists: "saga_calamity_tide",
  w5_teleport_gate_pilgrims: "ev_formation_array",
  w5_academy_scholars_discovery: "ev_dao_lecture",
  w5_ancient_monument_inscription: "saga_world_shaper",
  dlg_w5_geomancer: "saga_world_shaper",
  dlg_w5_calamity_refugee: "ev_world_calamity",
  dlg_w5_wandering_chronicler: "ev_dao_lecture",

  // Wave 6 celestial destiny, lineages & upper heavens reactive events & dialogues (31)
  w6_star_observatory: "ev_epiphany",
  w6_purple_tenuity_omen: "saga_starfall_destiny",
  w6_eclipse_whisper: "ev_starfall_crater",
  w6_starfall_descent: "ev_starfall_crater",
  w6_crater_rival_standoff: "ev_starfall_crater",
  w6_star_iron_meteor: "ev_artifact_forge",
  w6_bloodline_stirring: "saga_bloodline",
  w6_ancestral_marrow_spring: "saga_bloodline",
  w6_sacred_physique_echo: "ev_epiphany",
  w6_karmic_debt_collector: "ev_duel",
  w6_karmic_boon_repaid: "ev_wandering_sage",
  w6_vow_temptation: "ev_heart_demon",
  w6_spatial_seed_find: "ev_spirit_spring",
  w6_grotto_spirit_spring: "ev_spirit_spring",
  w6_inner_world_tremor: "ev_epiphany",
  w6_moonlit_dual_harmony: "ev_romance",
  w6_companion_shared_tribulation: "ev_romance",
  w6_yin_yang_lotus: "ev_spirit_spring",
  w6_assembly_herald: "ev_grand_assembly",
  w6_assembly_backstage_wager: "ev_grand_assembly",
  w6_assembly_elder_praise: "ev_grand_assembly",
  w6_disciple_returns_glory: "ev_sect_hall",
  w6_lineage_codex_epiphany: "ev_dao_lecture",
  w6_sect_hall_pilgrims: "ev_sect_hall",
  w6_heart_demon_whisper: "ev_heart_demon",
  w6_three_corpses_reflection: "ev_heart_demon",
  w6_celestial_envoy_scroll: "saga_nine_heavens_ascension",
  w6_ancestor_dream_blessing: "saga_nine_heavens_ascension",
  dlg_w6_star_diviner: "saga_starfall_destiny",
  dlg_w6_bloodline_sage: "saga_bloodline",
  dlg_w6_celestial_envoy: "saga_nine_heavens_ascension",

  // Wave 7 forbidden arcana, soul avatars & abyssal expeditions reactive events & dialogues (29)
  w7_avatar_soul_echo: "ev_soul_avatar",
  w7_avatar_rogue_encounter: "ev_soul_avatar",
  w7_avatar_resonance_flash: "saga_avatar_dao",
  w7_spirit_insect_egg: "ev_spirit_swarm",
  w7_gu_merchant_offer: "ev_spirit_swarm",
  w7_swarm_honey_harvest: "ev_spirit_swarm",
  w7_ancient_formula_scroll: "saga_alchemy",
  w7_pill_tribulation_cloud: "ev_calamity",
  w7_cauldron_spirit_hum: "ev_artifact_forge",
  w7_cliff_sword_intent: "saga_swordtomb",
  w7_weapon_intent_sparring: "ev_duel",
  w7_broken_blade_shrine: "ev_ruin",
  w7_blind_stone_gamble: "ev_relic_appraisal",
  w7_auction_bidding_frenzy: "ev_auction",
  w7_forgery_appraiser: "ev_relic_appraisal",
  w7_blood_scripture_cavern: "ev_heart_demon",
  w7_forbidden_price_whisper: "ev_heart_demon",
  w7_taboo_elder_warning: "ev_wandering_sage",
  w7_abyssal_mist_breach: "ev_abyssal_chasm",
  w7_nether_lantern_trader: "ev_abyssal_chasm",
  w7_abyss_survivor_map: "saga_abyssal_descent",
  w7_ancient_talisman_brush: "ev_formation_array",
  w7_thunder_scroll_ruin: "ev_ruin",
  w7_border_vein_skirmish: "ev_sect_war",
  w7_territory_tribute_festival: "ev_festival",
  w7_samsara_mirror_vision: "saga_pastwill",
  dlg_w7_gu_master: "ev_spirit_swarm",
  dlg_w7_abyss_ferryman: "ev_abyssal_chasm",
  dlg_w7_samsara_keeper: "saga_avatar_dao",

  // Ancestral Clan Expansion reactive events (6)
  w8_clan_prodigy_awakening: "ev_awakening",
  w8_clan_marriage_envoy: "ev_marriage",
  w8_clan_branch_schism: "ev_clan_council",
  w8_clan_ancestral_tablet_glow: "ev_clan_council",
  w8_clan_rival_encroachment: "ev_sect_war",
  w8_clan_heirloom_rediscovery: "ev_ruin",

  // Childhood & family
  child_bully: "ev_childhood", child_scripture: "ev_childhood", child_firstword: "ev_childhood",
  child_flyby: "ev_childhood", child_storyteller: "ev_childhood", child_lost: "ev_childhood",
  child_river: "ev_childhood", child_temple: "ev_childhood", child_lean_year: "ev_childhood",
  child_grandmother: "ev_childhood", child_jade_trinket: "ev_childhood",
  child_runaway_genius: "ev_childhood", youth_chores: "ev_childhood",
  parent_pride: "ev_childhood", youth_cliff_fall: "ev_childhood",
  youth_shadow_puppets: "ev_childhood", youth_stolen_bun: "ev_childhood",

  // Awakening & breakthroughs
  awakening: "ev_awakening", scout_visit: "ev_awakening", scout_follow_up: "ev_awakening",
  child_awakens: "ev_awakening", disciple_breakthrough: "ev_awakening",
  talisman_knack: "ev_awakening", bodyup: "ev_awakening", world_advance: "ev_awakening",

  // Illness, healing & wounds
  child_fever: "ev_illness", parent_illness: "ev_illness", wandering_healer: "ev_illness",
  old_wound_returns: "ev_illness", save_drowning_child: "ev_illness",
  youth_drowning_child: "ev_illness",

  // Festivals & banquets
  child_festival: "ev_festival", lantern_festival: "ev_festival", grand_banquet: "ev_festival",
  youth_festival_brawl: "ev_festival", admirer_gifts: "ev_festival",
  youth_kite_festival: "ev_festival", spirit_wine_brewer: "ev_festival",

  // Romance & spirits
  romance: "ev_romance", youth_firstcrush: "ev_romance", lover_neglected: "ev_romance",
  harem_jealousy: "ev_romance", fated_meeting: "ev_romance", fox_spirit: "ev_romance",
  companion_peril: "ev_romance", dlg_dao_companion_tea: "ev_romance",
  fox_spirit_inn: "ev_romance", dlg_ghost_bride: "ev_romance",

  // Marriage, children & dynasty
  fam_dynasty_pedigree_scroll: "ev_family_tree", mentor_shatter_ceiling_epiphany: "ev_epiphany",
  marriage: "ev_marriage", have_child: "ev_marriage", grandchild: "ev_marriage",
  harem_harmony: "ev_marriage", bloodline_descendant: "ev_marriage",

  // Duels & martial rivals
  duel: "ev_duel", rival_disciple: "ev_duel", destined_rival: "ev_duel",
  nemesis_surge: "ev_duel", nemesis_taunt: "ev_duel", youth_competition: "ev_duel",
  youth_streetfight: "ev_duel", wandering_swordsman: "ev_duel", disciple_rivalry: "ev_duel",
  stone_giant_toll: "ev_duel", dao_domain_clash: "ev_duel", dlg_nemesis_parley: "ev_duel",
  youth_village_tournament: "ev_duel", underground_arena: "ev_duel",
  world_genius_challenge: "ev_duel", disciple_challenged: "ev_duel", dlg_sword_spirit: "ev_duel",

  // Ambushes, rogues & betrayal
  enemy_strikes: "ev_ambush", nemesis_ambush: "ev_ambush", bounty_hunter: "ev_ambush",
  robbed: "ev_ambush", poison_plot: "ev_ambush", framed_theft: "ev_ambush",
  betrayed_friend: "ev_ambush", dlg_captured_rogue: "ev_ambush", caravan_guard: "ev_ambush",
  herb_poachers: "ev_ambush", caravan_siege: "ev_ambush",

  // Ruins, relics & forbidden tomes
  ruin: "ev_ruin", treasure_map: "ev_ruin", cursed_relic: "ev_ruin",
  old_battlefield: "ev_ruin", immortal_inheritance: "ev_ruin",
  youth_forbidden_book: "ev_ruin", fake_manual: "ev_ruin",
  void_rift_bygone: "ev_ruin", inheritance_stele: "ev_ruin",
  immortal_corpse: "ev_ruin", dlg_ancient_stele_spirit: "ev_ruin",
  broken_formation: "ev_formation_array", ghost_ship: "ev_ruin", ancient_bell: "ev_ruin",

  // Spirit springs, veins & alchemy windfalls
  spirit_spring: "ev_spirit_spring", spirit_vein: "ev_spirit_spring",
  abode_bloom: "ev_spirit_spring", drought_blessing: "ev_spirit_spring",
  era_abundance_tide: "ev_spirit_spring", alchemy_windfall: "ev_spirit_spring",
  effortless_pills: "ev_spirit_spring", dragon_vein_arbiter: "ev_spirit_spring",
  star_river_fishing: "ev_spirit_spring", mirror_lake: "ev_spirit_spring",
  thunderstruck_peach: "ev_spirit_spring", abode_vein_spirit: "ev_spirit_spring",
  dlg_wandering_alchemist: "ev_spirit_spring",

  // Epiphanies, stars & dao visions
  epiphany: "ev_epiphany", child_dream: "ev_epiphany", meteor_shower: "ev_epiphany",
  enlightenment_tree: "ev_epiphany", star_pavilion: "ev_epiphany", starlit_insight: "ev_epiphany",
  ascension_call: "ev_epiphany", era_dawn_sign: "ev_epiphany",
  prophetic_dream: "ev_epiphany", master_legacy: "ev_epiphany",
  time_eddy: "ev_epiphany", pocket_star: "ev_epiphany",
  heaven_will_whisper: "ev_epiphany", heaven_gate_threshold: "ev_epiphany",
  dlg_heavenly_envoy: "ev_epiphany", youth_whispering_well: "ev_epiphany",
  youth_comet_wish: "ev_epiphany", ascension_guardian: "ev_epiphany",

  // Bottlenecks & strain
  bottleneck: "ev_bottleneck", qi_deviation: "ev_bottleneck",
  reckless_cultivation: "ev_bottleneck", body_strain_high: "ev_bottleneck",
  closed_door_seclusion: "ev_bottleneck", qi_deviation_stranger: "ev_bottleneck",

  // Heart demons & dark whispers
  heart_demon_whisper: "ev_heart_demon", child_nightmare: "ev_heart_demon",
  seclusion_whisper: "ev_heart_demon", dlg_devil_bargain: "ev_heart_demon",
  karmic_reckoning: "ev_heart_demon", disciple_strays: "ev_heart_demon",
  karma_ledger: "ev_heart_demon", youth_graveyard_dare: "ev_heart_demon",

  // Auctions, gambling & trade
  auction: "ev_auction", auction_windfall: "ev_auction", gamble: "ev_auction",
  gambling_hall: "ev_auction", windfall: "ev_auction", traveling_merchant: "ev_auction",
  spirit_merchant: "ev_auction", dlg_merchant_haggle: "ev_auction", map_seller: "ev_auction",

  // Sect halls, elders & renown
  sect_invitation: "ev_sect_hall", elder_favor: "ev_sect_hall", sect_promotion: "ev_sect_hall",
  sect_glory: "ev_sect_hall", dao_debate: "ev_dao_debate", guest_elder: "ev_sect_hall",
  mentor_junior: "ev_sect_hall", grateful_disciple: "ev_sect_hall",
  grateful_clan: "ev_sect_hall", master_trial: "ev_sect_hall",
  emperor_tribute: "ev_imperial_court", sect_ancestor_portrait: "ev_sect_hall",
  grand_dao_debate: "ev_dao_debate", dlg_sect_elder_summons: "ev_sect_hall",
  sect_library_secret: "ev_sect_hall", sectwar_mediator: "ev_sect_hall",

  // Sect wars, raids & battles
  sect_war: "ev_sect_war", own_sect_raided: "ev_sect_war", rival_sect_challenge: "ev_sect_war",
  abode_raid: "ev_sect_war", mortal_war: "ev_sect_war", era_warring_band: "ev_sect_war",
  sectwar_refugees: "ev_sect_war",

  // Calamities, storms & demon tides
  demon_invasion: "ev_beast_tide", tribulation_omen: "ev_calamity", spirit_storm: "ev_calamity",
  natural_disaster: "ev_calamity", era_demontide_surge: "ev_beast_tide",
  era_drought_spring: "ev_calamity", mahayana_rejection: "ev_calamity",
  crimson_eclipse: "ev_calamity", world_demon_bounty: "ev_calamity",
  era_drought_hoarded_spring: "ev_calamity", era_demontide_bastion: "ev_beast_tide",

  // Spirit beasts & wilds
  child_creature: "ev_wild_beast", child_stray: "ev_wild_beast", save_villager: "ev_wild_beast",
  beast_forage_find: "ev_wild_beast", beast_peril: "ev_wild_beast",
  kind_beast_return: "ev_wild_beast", wild_beast_call: "ev_wild_beast",
  beast_egg: "ev_wild_beast",

  // Wandering sages, masters & taverns
  old_master: "ev_wandering_sage", discipleship_offer: "saga_tutelage", youth_oddmentor: "ev_wandering_sage",
  wandering_monk_riddle: "ev_wandering_sage", beggar_immortal: "ev_wandering_sage",
  chess_immortal: "ev_wandering_sage", kindly_elder: "ev_wandering_sage",
  drinking_contest: "ev_wandering_sage", dlg_hermit: "ev_wandering_sage",
  make_friend: "ev_wandering_sage", prodigy_mirror: "ev_wandering_sage",
  void_wanderer: "ev_wandering_sage", youth_apprentice_offer: "ev_wandering_sage",
  rogue_teahouse: "ev_wandering_sage", wandering_puppeteer: "ev_wandering_sage",
  drunken_sword_saint: "ev_wandering_sage", chronicle_storyteller: "ev_wandering_sage",
  dlg_blind_fortuneteller: "ev_wandering_sage",

  // Twilight, reunions & quiet reflection
  twilight_serenity: "ev_twilight", twilight_frailty: "ev_twilight",
  twilight_visitor: "ev_twilight", old_friend: "ev_twilight", sibling_reunion: "ev_twilight",
  rival_reconcile: "ev_twilight", abode_guest: "ev_twilight", shunned: "ev_twilight",
  childhood_village: "ev_mortal_town", last_mortal_spring: "ev_twilight",
  dlg_mortal_kin_farewell: "ev_twilight", dlg_fallen_patriarch: "ev_twilight",

  // Birth Overhaul: natal star, omen echo, innate destiny, origins, synergies & dialogues
  birth_natal_star_vigil: "ev_wheel_of_fate",
  birth_omen_echo: "ev_childhood",
  birth_destiny_manifest: "ev_wheel_of_fate",
  birth_origin_calling: "ev_wandering_sage",
  birth_orig_humble_grit: "ev_childhood",
  birth_orig_noble_banquet: "ev_festival",
  birth_orig_temple_bell: "ev_twilight",
  birth_orig_corsair_chart: "ev_ruin",
  birth_orig_physician_pestilence: "ev_illness",
  birth_orig_demon_bloodseal: "ev_heart_demon",
  birth_orig_hermit_riddle: "ev_wandering_sage",
  birth_orig_martial_duel: "ev_duel",
  birth_dest_sword_hum: "ev_artifact_forge",
  birth_dest_pill_fragrance: "ev_spirit_spring",
  birth_dest_array_leyline: "ev_formation_array",
  birth_dest_starfall_dream: "ev_wheel_of_fate",
  birth_dest_karmic_trial: "ev_heart_demon",
  birth_dest_reincarnator_flash: "ev_twilight",
  birth_dest_wild_kinship: "ev_wild_beast",
  birth_synergy_awakening: "ev_wheel_of_fate",
  dlg_birth_stargazer: "ev_wheel_of_fate",
  dlg_birth_pastlife_monk: "ev_wandering_sage",
  dlg_birth_origin_envoy: "ev_sect_hall",

  // World Systems Narrative Pack: Nobility & Imperial Court, Clan Rank, Mortals, Genetics & Arms
  noble_imperial_audience: "ev_imperial_court",
  noble_fief_famine: "ev_calamity",
  noble_imperial_blood_test: "ev_imperial_court",
  noble_fallen_petition: "ev_imperial_court",
  clan_rank_errand: "ev_clan_council",
  clan_elder_council: "ev_clan_council",
  mortal_village_hearth: "ev_mortal_town",
  mortal_hidden_sprout: "ev_awakening",
  mortal_rogue_rarity: "ev_mortal_town",
  child_genetic_spark: "ev_childhood",
  weapon_armory_temper: "ev_artifact_forge",
  dlg_noble_grand_chancellor: "ev_imperial_court",
  dlg_clan_patriarch_audience: "ev_clan_council",

  // Cultivation Methods & Breathing Styles Narrative Pack
  method_bookstall_scroll: "ev_cultivation_manual",
  method_cliff_inscription: "ev_cultivation_manual",
  method_root_resonance: "ev_cultivation_manual",
  method_meridian_friction: "ev_bottleneck",
  method_sect_pavilion_test: "ev_cultivation_manual",
  method_clan_scroll_cache: "ev_clan_council",
  method_blood_breath_tempt: "ev_heart_demon",
  method_ancient_jade_slip: "ev_cultivation_manual",
  dlg_method_breathing_hermit: "ev_cultivation_manual",
  dlg_method_pavilion_archivist: "ev_cultivation_manual",

  // Cross-System Integration Narrative Pack
  int_imperial_scripture_award: "ev_imperial_court",
  int_heir_method_transmission: "ev_cultivation_manual",
  int_weapon_breath_harmony: "ev_artifact_forge",
  int_clan_rank_breakthrough_ceremony: "ev_clan_council",

  // Living-NPC Simulation Reactive Events
  npc_peer_court_encounter: "ev_imperial_court",
  npc_rival_clan_elder_visit: "ev_clan_council",
  npc_prodigy_child_awakens: "ev_awakening",
  npc_armed_method_spar: "ev_duel",

  // Imperial Heir Origin Events
  birth_orig_imperial_heir_coronation_rehearsal: "ev_imperial_court",
  birth_orig_imperial_heir_succession_test: "ev_clan_council",
  dlg_birth_imperial_heir_tutor: "ev_imperial_court",

  // Imperial Court Service, Patronage & Dragon-Vein Cultivation
  imperial_prodigy_recruitment: "ev_imperial_court",
  imperial_court_patronage_offer: "ev_imperial_court",
  imperial_clan_dragon_pool_surge: "ev_clan_council",
};

const RELATION_DEED_MAP = {
  breakceiling: "deed_teach_art",
  court: "deed_courtship", propose: "deed_courtship", trychild: "deed_courtship",
  dual: "deed_dual_cultivate",
  teach: "deed_teach_art", seekteaching: "deed_teach_art",
  teachmethod: "deed_breathing_art", seekmethod: "deed_breathing_art",
  guide: "deed_teach_art", mguidance: "deed_teach_art", guidance: "deed_teach_art",
  spar: "deed_arena",
  duel: "deed_feud_duel", challenge: "deed_feud_duel",
  taunt: "deed_feud_duel", insult: "deed_feud_duel", harsh: "deed_feud_duel",
  breakup: "deed_feud_duel", expel: "deed_feud_duel",
  mission: "deed_sect_mission", bestow: "deed_sect_mission",
  recruit: "deed_sect_recruit",
  talk: "deed_social_bond", gift: "deed_social_bond", reconcile: "deed_social_bond",
  invite: "deed_social_bond", sendaway: "deed_social_bond",
  acquaint: "deed_social_bond", askhelp: "deed_social_bond", askmaster: "deed_social_bond",
};

export function eventSplashKey(eventOrId) {
  const id = typeof eventOrId === "string" ? eventOrId : eventOrId?.id || "";
  if (EVENT_SPLASH_MAP[id]) return EVENT_SPLASH_MAP[id];
  if (EVENT_SPLASH_SET.has(id)) return id;
  if (EVENT_SPLASH_SET.has(`saga_${id}`)) return `saga_${id}`;
  if (/^era_(abundance|dawn)/.test(id)) return "ev_epiphany";
  if (/^era_/.test(id)) return "ev_calamity";
  if (/^sect_rise_|^epithet_/.test(id)) return "ev_sect_hall";
  if (/^raid_|^sectwar_|^sectfall_/.test(id)) return "ev_sect_war";
  if (/^npc_death_|^quiet_/.test(id)) return "ev_twilight";
  if (/^karma_fortune_/.test(id)) return "ev_epiphany";
  if (/^annal_|^realm_tidings_/.test(id)) return "ev_wandering_sage";
  return "ev_twilight";
}

export function eventSplashUrl(eventOrId) {
  return url("events", eventSplashKey(eventOrId));
}

export function eventSplashHtml(eventOrId, caption = "", cls = "") {
  const src = eventSplashUrl(eventOrId);
  return `<div class="splash-card ${escape(cls)}"><img class="game-art splash-art" src="${escape(src)}" alt="" width="512" height="288" decoding="async"><span class="scene-frame" aria-hidden="true"></span>${caption ? `<span class="splash-cap">${escape(caption)}</span>` : ""}</div>`;
}

export function deedSplashKey(deedId) {
  if (DEED_SPLASH_SET.has(deedId)) return deedId;
  if (DEED_SPLASH_SET.has(`deed_${deedId}`)) return `deed_${deedId}`;
  if (RELATION_DEED_MAP[deedId]) return RELATION_DEED_MAP[deedId];
  return "deed_cultivate";
}

export function deedSplashUrl(deedId) {
  if (EVENT_SPLASH_SET.has(deedId)) return url("events", deedId);
  return url("deeds", deedSplashKey(deedId));
}

export function deedSplashBgHtml(deedId, cls = "") {
  const src = deedSplashUrl(deedId);
  return `<span class="splash-bg ${escape(cls)}" aria-hidden="true"><img class="game-art deed-art" src="${escape(src)}" alt="" width="512" height="288" decoding="async"></span>`;
}
