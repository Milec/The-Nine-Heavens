/* The Nine Heavens — Grand Codex of Everything (万象典籍): the wiki engine.
 *
 * Indexes the hand-written guides from codex_lore.js together with an article
 * auto-generated for every catalog entry in data.js (realms, roots, physiques,
 * origins, destinies, omens, methods, arts, treasures, sects, daos, court,
 * clans, world, crafting…) and every multi-year saga in events.js ARC_META.
 *
 * Inline wiki links use [[target_id|Label]] or [[target_id]]. Every link in
 * every article is resolved here, "Referenced By" backlinks are computed
 * automatically, and validateCodexLinks() reports any link that points nowhere.
 * Pure data + lookups: no DOM. The UI (ui.js openCodex) renders it. */

import * as D from "./data.js";
import * as E from "./engine.js";
import { ARC_META } from "./events.js";
import { AWAKEN_BY_BAND } from "./life.js";
import { CODEX_CATEGORIES, CODEX_ARTICLES, GLOSSARY_TO_CODEX } from "./codex_lore.js";
import * as Hx from "./hexcrawl.js";

/* ------------------------------ helpers ---------------------------------- */
const fmtChanceG = p => `${(p * 100).toFixed(p < 0.0001 ? 4 : p < 0.01 ? 3 : 2)}%`;
const L = (id, label) => (label ? `[[${id}|${label}]]` : `[[${id}]]`);
const pct = (x, sign = true) => `${sign && x > 0 ? "+" : ""}${Math.round(x * 1000) / 10}%`;
const num = n => (typeof n === "number" ? n.toLocaleString("en-US") : String(n));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : "");
// "Mortal Veins (无灵根)" -> ["Mortal Veins", "无灵根"]
function splitCn(s) {
  const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(String(s || ""));
  return m ? [m[1], m[2]] : [String(s || ""), ""];
}
const joinList = arr => (arr.length <= 1 ? arr.join("") : `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}`);

// Readable labels for the many effect keys used across catalogs.
const EFFECT_LABELS = {
  atk: "attack", qi: "qi speed", def: "mitigation", hp: "max HP", dodge: "dodge", crit: "crit", life: "lifesteal", qiMax: "max qi",
  cultBonus: "cultivation", cultivate: "cultivation", breakBonus: "breakthrough odds", breakthrough: "breakthrough odds", atkBonus: "attack",
  alchemyBonus: "alchemy", forgeBonus: "forging", mitigBonus: "mitigation", mitig: "mitigation", dodgeBonus: "dodge", critBonus: "crit",
  bodyTemperBonus: "body tempering", temperSpeed: "tempering speed", lifespanBonus: "lifespan (years)", daoInsightBonus: "Dao insight", dao: "Dao insight",
  socialBonus: "social warmth", fameBonus: "fame", clanStandBonus: "clan standing", bloodlineTemperBonus: "bloodline tempering",
  travelBonus: "travel swiftness", lootBonus: "spoils", abyssBonus: "abyssal spoils", toxMult: "toxicity ×", gardenBonus: "garden yield",
  weaponIntentBonus: "weapon intent growth", deathSaveBonus: "survival grit", deathSave: "cheat-death chance", qiPool: "combat qi",
  healBonus: "healing arts", vsDemon: "damage vs demons", appraisalBonus: "relic appraisal", natalAmp: "natal resonance",
  starfallChance: "starfall chance", sectJoinBonus: "sect admission", sectContribBonus: "sect merit", tribSoften: "tribulation fury softened",
  grottoDisc: "Grotto/Abode discount", startKarma: "starting Karma", lightAttunement: "Light-art attunement",
};
// Multiplicative keys read as "×0.8", not as a percentage bonus.
const MULT_EFFECTS = new Set(["toxMult", "hazeMult"]);
const MULT_LABELS = { hazeMult: "Heart-Demon Haze", toxMult: "toxicity" };
function effectsText(eff) {
  if (!eff || typeof eff !== "object") return "";
  const out = [];
  for (const [k, v] of Object.entries(eff)) {
    if (k === "desc" || typeof v === "function") continue;
    const label = EFFECT_LABELS[k] || k.replace(/([A-Z])/g, " $1").toLowerCase();
    if (typeof v === "boolean") { if (v) out.push(label); continue; }
    if (typeof v === "string") { out.push(`${label}: ${v}`); continue; }
    if (typeof v !== "number") continue;
    if (MULT_EFFECTS.has(k)) { out.push(`${MULT_LABELS[k] || label} ×${v}`); continue; }
    out.push(k === "lifespanBonus" || Math.abs(v) >= 2 ? `${v > 0 ? "+" : ""}${v} ${label}` : `${pct(v)} ${label}`);
  }
  return out.join(", ");
}

/* ------------------------------ registry --------------------------------- */
const ENTRIES = new Map();         // id -> entry
const ORDER = [];                  // insertion order
const KIND_LABEL = {
  guide: "Guide", realm: "Qi Realm", bodyrealm: "Body Realm", root: "Spiritual Root", physique: "Physique", bg: "Origin",
  destiny: "Innate Destiny", omen: "Birth Omen", synergy: "Birth Resonance", star: "Natal Constellation", grade: "Fate Grade",
  method: "Cultivation Method", tech: "Technique", move: "Movement Art", artifact: "Artifact", sect: "Great Sect", dao: "Great Dao",
  clanrank: "Clan Rank", noble: "Noble Rank", decree: "Imperial Decree", house: "Noble House", mortal: "Mortal Trade",
  region: "Region", era: "World Era", bloodline: "Bloodline", beast: "Spirit Beast", flame: "Heavenly Flame", insect: "Spirit Insect",
  pill: "Pill Recipe", talisman: "Talisman", formation: "Formation", landmark: "Landmark", saga: "Saga",
  clanhall: "Clan Hall", commission: "Imperial Commission", supply: "Armory Supply", office: "Court Office",
  discovery: "Expedition Discovery",
};
export const CODEX_KIND_LABEL = KIND_LABEL;

function add(e) {
  if (!e || !e.id || ENTRIES.has(e.id)) return;
  const entry = {
    kind: e.id.includes(":") ? e.id.split(":")[0] : "guide",
    cn: "", summary: "", body: [], facts: [], tips: [], related: [], tags: [],
    ...e,
  };
  entry.kindLabel = KIND_LABEL[entry.kind] || "Entry";
  entry.related = [...new Set((entry.related || []).filter(r => r && r !== entry.id))];
  ENTRIES.set(entry.id, entry);
  ORDER.push(entry.id);
}

/* --------------------------- synergy components --------------------------- */
// Read each Birth Resonance's test source to find which traits it combines.
const OMEN_KEY_TO_IDX = Object.fromEntries(D.BIRTH_OMEN_IMPRINTS.map((o, i) => [o.key, i]));
const DESTINY_KEYS = new Set(D.BIRTH_DESTINIES.map(d => d.key));
function synergyComponents(s) {
  const src = String(s.test || "");
  const out = [];
  const push = id => { if (!out.includes(id)) out.push(id); };
  for (const seg of src.split(/\|\||&&/)) {
    const strs = [...seg.matchAll(/"([^"]+)"/g)].map(m => m[1]);
    if (!strs.length) continue;
    let kind = null;
    if (/root\??\.key/.test(seg)) kind = "root";
    else if (/physiqueKey/.test(seg)) kind = "physique";
    else if (/backgroundKey/.test(seg)) kind = "bg";
    else if (/omenKey/.test(seg)) kind = "omen";
    else if (/natalConstellation/.test(seg)) kind = "star";
    else if (/hasDest/.test(seg)) kind = "destiny";
    else if (/bloodline\??\.key|latentBloodline/.test(seg)) kind = "bloodline";
    for (const k of strs) {
      if (kind === "omen") { if (k in OMEN_KEY_TO_IDX) push(`omen:${OMEN_KEY_TO_IDX[k]}`); }
      else if (kind) push(`${kind}:${k}`);
      else if (DESTINY_KEYS.has(k)) push(`destiny:${k}`);
    }
  }
  return out;
}
const SYNERGY_PARTS = Object.fromEntries(D.BIRTH_SYNERGIES.map(s => [s.key, synergyComponents(s)]));
const synergiesWith = id => D.BIRTH_SYNERGIES.filter(s => SYNERGY_PARTS[s.key].includes(id)).map(s => `synergy:${s.key}`);

/* ----------------------- root ↔ method resonance -------------------------- */
const GRADE_SCORE = { incompatible: 0, strained: 1, compatible: 2, harmonious: 3, supreme: 4 };
function combos(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [h, ...t] = arr;
  return [...combos(t, k - 1).map(c => [h, ...c]), ...combos(t, k)];
}
// Representative element sets a root of this kind can be born with.
function rootElementSamples(key) {
  switch (key) {
    case "waste":
    case "true_five": return [D.ELEMENTS.slice()];
    case "quad": return combos(D.ELEMENTS, 4);
    case "triple": return combos(D.ELEMENTS, 3);
    case "dual": return combos(D.ELEMENTS, 2);
    case "heavenly": return D.ELEMENTS.map(e => [e]);
    case "swordroot": return [["Metal"]];
    case "thunderroot": return [["Lightning"]];
    case "iceroot": return [["Ice"]];
    case "voidroot": return [["Void"]];
    case "variant": return D.VARIANT_ELEMENTS.map(e => [e]);
    case "chaos": return [["Chaos"]];
    case "heavenly_jade": return [D.HEAVENLY_JADE_ELEMENTS];
    default: return [];
  }
}
// Average resonance of a method across every element set a root can carry.
function rootMethodFit(rootKey, m) {
  const samples = rootElementSamples(rootKey);
  if (!samples.length) return { score: 0, grade: "incompatible", mult: 0 };
  let g = 0, mult = 0;
  for (const els of samples) {
    const r = E.methodCompatibility({ root: { key: rootKey, elements: els } }, m.key);
    g += GRADE_SCORE[r.grade] || 0; mult += r.mult || 0;
  }
  g /= samples.length; mult /= samples.length;
  const bonus = (m.rootBonus && m.rootBonus[rootKey]) || 0;
  const grade = Object.keys(GRADE_SCORE).reduce((best, k) => (GRADE_SCORE[k] <= Math.round(g) ? k : best), "incompatible");
  return { score: mult * m.speedMult * (1 + bonus) + (bonus ? 0.5 : 0), grade, mult, bonus };
}
const bestMethodsForRoot = (rootKey, n = 5) => D.CULTIVATION_METHODS
  .map(m => ({ m, f: rootMethodFit(rootKey, m) }))
  .filter(x => x.f.mult > 0 && GRADE_SCORE[x.f.grade] >= 2)
  .sort((a, b) => b.f.score - a.f.score || b.m.tier - a.m.tier)
  .slice(0, n);
const bestRootsForMethod = m => D.ROOT_TYPES
  .map(r => ({ r, f: rootMethodFit(r[0], m) }))
  .filter(x => GRADE_SCORE[x.f.grade] >= 3 || x.f.bonus)
  .sort((a, b) => b.f.score - a.f.score)
  .slice(0, 5);

/* ============================ 1. guides =================================== */
for (const a of CODEX_ARTICLES) {
  add({ id: a.id, title: a.title, cn: a.cn || "", category: a.category, summary: a.summary || "",
    body: a.body || [], tips: a.tips || [], related: a.related || [], tags: ["guide", a.category], kind: "guide" });
}

// Guides whose numbers would drift if hand-written get generated paragraphs.
function extendGuide(id, paragraphs) {
  const e = ENTRIES.get(id);
  if (e) e.body = [...e.body, ...paragraphs];
}
{
  extendGuide("guide_body", D.BODY_MANUALS.map(m => "**" + m.name + "** · " + L("bodyrealm:" + m.realm, D.bodyRealmName(m.realm)) +
    " · " + num(m.cost) + " stones · " + pct(m.bonus) + " tempering speed."));
  const family = D.NPC_FAMILY;
  extendGuide("guide_genetics", [
    `**NPC families.** When both spouses are at least ${D.socialAgeMin("trychild")}, their usual chance of a child is ${pct(family.birth, false)} each year. Both parents wait ${family.birthInterval} years between births. Population size never blocks a birth.`,
    `**Seeking an heir.** A noble house without a living descendant other than its head has a ${pct(family.heirlessBirth, false)} annual chance per eligible couple. A house seeking an heir has first claim on a child born to two houses. The usual odds return as soon as a child joins the line. If the last heir dies or becomes head, the bonus returns.`,
    `Titled nobles outside the imperial line who have no house get the same boost until they have a living child. Each year the realm has a ${pct(family.extraMatch, false)} chance of an extra introduction or wedding for one eligible adult seeking an heir.`,
  ]);
  extendGuide("guide_treasury", ["Relief costs " + num(E.RELIEF_COST) + " stones. Raising the Imperial Banners costs " +
    [...new Set(D.SECTS.map(s => E.imperialBannerCost(s[0]).treasury))].sort((a,b) => a-b).map(num).join(" / ") + " stones by sect tier."]);
  const rows = D.ROOT_TYPES.slice().sort((a, b) => b[4] - a[4]).map(([key, display, mult]) => {
    const r = D.rootRarity(key);
    return `• ${L(`root:${key}`, splitCn(display)[0])} — ×${mult}, ${r.band.label}: ${fmtChanceG(r.chance)} (about 1 in ${Math.round(r.oneIn).toLocaleString("en-US")})`;
  });
  extendGuide("guide_roots", [`**Birth odds of every root** (from the generator's own weights):\n${rows.join("\n")}`]);
  const bands = D.ROOT_RARITY_BANDS.filter(b => b.key !== "common").map(b => {
    const roots = D.ROOT_TYPES.filter(r => D.rootRarity(r[0]).band?.key === b.key).map(r => L(`root:${r[0]}`, splitCn(r[1])[0]));
    return `• **${b.label} (${b.cn})** — ${joinList(roots)}`;
  });
  extendGuide("guide_awakening", [`The testing-stone's answer — and the world's reaction — scales with how rare your root truly is. A prodigy's root makes a clan proud; a once-in-a-generation root brings a sect envoy with a Jade Recommendation Token; a once-in-a-century root summons several sects; and a root of myth cracks the stone itself, honours the clan register and reaches the Imperial Court's records.\n${bands.join("\n")}`]);
}

/* ============================ 2. realms =================================== */
D.REALMS.forEach(([name, cn, stages, lifespan, qiPerStage, diff], i) => {
  const prev = i > 0 ? L(`realm:${i - 1}`, D.REALMS[i - 1][0]) : null;
  const next = i < D.REALMS.length - 1 ? L(`realm:${i + 1}`, D.REALMS[i + 1][0]) : null;
  const body = [
    `**${name} (${cn})** is Qi Realm ${i} of ${D.REALMS.length - 1} on the ${L("guide_realms", "Eleven Realms of Ascension")}. ` +
    `It spans ${stages} stage${stages === 1 ? "" : "s"}, each demanding ${num(qiPerStage)} qi, and raises your natural lifespan ceiling to ${lifespan >= 1e8 ? "near-eternity" : `${num(lifespan)} years`}.`,
    `${prev ? `It follows ${prev}` : "It is where every life begins"}${next ? ` and gives way to ${next} once you cross its Realm Wall (base breakthrough difficulty ×${diff}).` : " — the summit of the immortal road."} ` +
    `Breakthrough odds draw on your ${L("guide_stats", "attributes")}, pills, ${L("guide_abode", "Cave Abode")} and your ${L("guide_methods", "Cultivation Method")}.`,
  ];
  if (i >= 4) body.push(`From this height Heaven answers every crossing with **Heavenly Tribulation** — see ${L("guide_breakthrough", "Breakthroughs & Tribulation")}.`);
  const unlocks = [];
  if (i === 1) unlocks.push(L("guide_sects", "Great Sects"));
  if (i === 4) unlocks.push(L("guide_avatars", "Soul Avatars"), L("guide_nobility", "court access for commoners"));
  if (i === 5) unlocks.push(L("guide_daos", "the Great Daos"));
  if (i === 6) unlocks.push(L("guide_legacy", "Spirit-Will Inheritance"));
  if (unlocks.length) body.push(`Reaching it opens ${joinList(unlocks)}.`);
  const ceilingMethods = D.CULTIVATION_METHODS.filter(m => m.maxRealmHint === i).slice(0, 6);
  if (ceilingMethods.length) body.push(`Methods whose ceiling sits here: ${ceilingMethods.map(m => L(`method:${m.key}`, m.name)).join(", ")}.`);
  add({ id: `realm:${i}`, title: name, cn, category: "realms",
    summary: `Qi Realm ${i} — ${stages} stage${stages === 1 ? "" : "s"}, lifespan ${lifespan >= 1e8 ? "eternal" : num(lifespan)}.`,
    body, facts: [["Realm", `${i} / ${D.REALMS.length - 1}`], ["Stages", stages], ["Qi per stage", num(qiPerStage)],
      ["Lifespan", lifespan >= 1e8 ? "Eternal" : `${num(lifespan)} yrs`], ["Breakthrough difficulty", `×${diff}`],
      ...(prev ? [["Previous", prev]] : []), ...(next ? [["Next", next]] : [])],
    related: ["guide_realms", "guide_breakthrough", i > 0 ? `realm:${i - 1}` : null, i < 10 ? `realm:${i + 1}` : null],
    tags: ["realm", "qi", "cultivation"], order: i });
});

D.BODY_REALMS.forEach(([name, cn, req, martial, hpFrac, lifeBonus, mitig], i) => {
  const capped = D.PHYSIQUES.filter(p => (D.PHYSIQUE_BODY_CAP[p[0]] ?? 4) >= i);
  const prev = i > 0 ? L(`bodyrealm:${i - 1}`, D.BODY_REALMS[i - 1][0]) : null;
  const next = i < D.BODY_REALMS.length - 1 ? L(`bodyrealm:${i + 1}`, D.BODY_REALMS[i + 1][0]) : null;
  const body = [
    `**${name} (${cn})** is Body Realm ${i} of ${D.BODY_REALMS.length - 1} in ${L("guide_body", "Body Cultivation")}. It needs ${num(req)} cumulative tempering, ` +
    `grants ${num(martial)} martial power, ${pct(hpFrac)} battle HP, ${pct(mitig)} damage mitigation and +${num(lifeBonus)} years of lifespan.`,
    `${prev ? `It follows ${prev}` : "Every mortal frame starts here"}${next ? ` and leads to ${next}.` : " — the summit of the body path."} No spiritual root is needed: ${L("root:none", "Mortal Veins")} temper fastest of all.`,
  ];
  if (i >= 5) body.push(`These physiques can reach it naturally. Other frames can reforge their limits. ${capped.map(p => L(`physique:${p[0]}`, splitCn(p[1])[0])).join(", ")}.`);
  add({ id: `bodyrealm:${i}`, title: name, cn, category: "realms",
    summary: `Body Realm ${i} — ${num(req)} tempering, ${pct(mitig)} mitigation, +${num(lifeBonus)} yrs.`,
    body, facts: [["Body Realm", `${i} / ${D.BODY_REALMS.length - 1}`], ["Tempering required", num(req)], ["Martial power", num(martial)],
      ["Battle HP", pct(hpFrac)], ["Mitigation", pct(mitig)], ["Lifespan bonus", `+${num(lifeBonus)} yrs`],
      ...(prev ? [["Previous", prev]] : []), ...(next ? [["Next", next]] : [])],
    related: ["guide_body", "guide_physiques", i > 0 ? `bodyrealm:${i - 1}` : null, next ? `bodyrealm:${i + 1}` : null],
    tags: ["body", "realm", "tempering"], order: i });
});

/* ======================= 3. birth & destiny =============================== */
// Every number a root's article shows comes from here, read straight from the
// generator's tables and functions (ROOT_TYPES weights, ROOT_MULT_ROLL,
// ROOT_EFFECTS, npcRealmCap, methodCompatibility), so the Codex cannot drift.
const HEAVEN_DESTINY = D.BIRTH_DESTINIES.find(d => d.tier === "immortal" || d.tier === "heaven");
const fmtChance = fmtChanceG;
const fmtOneIn = n => Math.round(n).toLocaleString("en-US");
const roundMult = x => Math.round(x * 1000) / 1000;
export function codexRootMechanics(key) {
  const row = D.ROOT_CATALOG.find(r => r[0] === key);
  if (!row) return null;
  const [, display, mult, comp, weight] = row;
  const rarity = D.rootRarity(key);
  const fx = D.ROOT_EFFECTS[key] || {};
  const rolled = weight > 0;   // forged roots (True Five) keep their base multiplier
  const multRange = rolled ? [roundMult(mult * E.ROOT_MULT_ROLL[0]), roundMult(mult * E.ROOT_MULT_ROLL[1])] : [mult, mult];
  const samples = rootElementSamples(key);
  const elements = [...new Set(samples.flat())];
  const fixed = samples.length === 1;
  const npcBase = E.npcRealmCap({ geno: { rootKey: key } });
  const npcMax = E.npcRealmCap({ geno: { rootKey: key, bloodlineKey: D.BLOODLINES[0]?.key, destinyKey: HEAVEN_DESTINY?.key, potential: 100 } });
  const fits = D.CULTIVATION_METHODS.map(m => rootMethodFit(key, m));
  return {
    key, display, tier: D.ROOT_TIER[key] ?? 0, mult, multRange, comprehension: comp,
    weight, chance: rarity.chance, oneIn: rarity.oneIn, band: rarity.band,
    elements, elementsFixed: fixed, elementCount: samples[0]?.length || 0,
    lightAttunement: fx.lightAttunement || 0,
    qiRealms: key !== "none", npcRealmCap: npcBase, npcRealmCapMax: npcMax,
    methodsUsable: fits.filter(f => f.mult > 0 && GRADE_SCORE[f.grade] >= 1).length,
    methodsHarmonious: fits.filter(f => GRADE_SCORE[f.grade] >= 3).length,
    methodsTotal: D.CULTIVATION_METHODS.length,
    effects: fx,
  };
}
function rootElementText(mx) {
  const k = mx.key;
  if (k === "none") return "None — no element at all";
  if (k === "waste") return `All five, muddied: ${D.ELEMENTS.join(", ")}`;
  if (k === "true_five") return `All five, in balance: ${D.ELEMENTS.join(", ")}`;
  if (k === "heavenly_jade") return `All ${mx.elements.length}: ${mx.elements.map(e => (e === "Light" && mx.lightAttunement ? `Light (+${Math.round(mx.lightAttunement * 100)} pts attunement)` : e)).join(", ")}`;
  if (mx.elementsFixed) return mx.elements.join(", ");
  const pool = k === "variant" ? D.VARIANT_ELEMENTS : D.ELEMENTS;
  return `${mx.elementCount === 1 ? "One" : cap(String(mx.elementCount))} of ${pool.join(", ")} (rolled at birth)`;
}
const realmName = i => D.REALMS[Math.max(0, Math.min(D.REALMS.length - 1, i))][0];
function rootRealmText(mx) {
  if (!mx.qiRealms) return { you: "Qi realms sealed — Body Cultivation only", npc: `${realmName(mx.npcRealmCap)} unless guided past it` };
  return {
    you: `No root ceiling — up to ${realmName(D.REALMS.length - 1)} (method ceilings & breakthrough odds still apply)`,
    npc: `${realmName(mx.npcRealmCap)}${mx.npcRealmCapMax > mx.npcRealmCap ? `, up to ${realmName(mx.npcRealmCapMax)} with bloodline, Heaven destiny & high potential` : ""}`,
  };
}
for (const [key, display, , , weight, blurb] of D.ROOT_CATALOG) {
  const [title, cn] = splitCn(display);
  const mx = codexRootMechanics(key);
  const { mult, multRange, comprehension: comp, band } = mx;
  const chance = fmtChance(mx.chance);
  const fx = D.ROOT_EFFECTS[key];
  const methods = bestMethodsForRoot(key);
  const syns = synergiesWith(`root:${key}`);
  const els = rootElementSamples(key);
  const elText = rootElementText(mx);
  const realm = rootRealmText(mx);
  const multText = multRange[0] === multRange[1] ? `×${mult}` : `×${mult} (rolled ×${multRange[0]}–×${multRange[1]})`;
  const availability = weight ? `${chance} roll` : "Earned at Indestructible God-Body";
  const reaction = band ? AWAKEN_BY_BAND[band.key] : null;
  const body = [blurb,
    (weight ? `Revealed at the ${L("guide_awakening", "Age-6 Awakening")}: **${chance}** of standard random births (about 1 in ${fmtOneIn(mx.oneIn)}) — **${band.label} (${band.cn})**. ` : "") +
    `It multiplies qi cultivation **×${mult}**${multRange[0] === multRange[1] ? "" : ` — each birth rolls ×${multRange[0]}–×${multRange[1]}`}, then your ${L("guide_physiques", "physique")}'s qi multiplier scales it. It ${comp >= 0 ? "adds" : "costs"} ${Math.abs(comp)} Comprehension at birth. Elements: ${elText}.`,
    `**Realm potential:** ${realm.you}. An NPC born with it tops out at ${realm.npc}.`];
  if (fx && Object.keys(fx).length) body.push(`**Lifelong passive:** ${fx.desc || `${cap(effectsText(fx))}.`}`);
  if (reaction) body.push(`**At the Awakening:** +${reaction.fame} Fame, +${reaction.kin} parental affinity, +${reaction.clan} clan standing${reaction.recruit ? ", and a sect envoy brings a Jade Recommendation Token" : ""}${reaction.court ? `; peers of the realm gain +${reaction.court} court favour` : ""}.`);
  if (key === "none") body.push(`No ${L("guide_methods", "breathing method")} can draw qi through mortal veins — walk the ${L("guide_body", "Body Cultivation")} road instead, from ${L("bodyrealm:1", D.BODY_REALMS[1][0])} upward.`);
  else if (methods.length) body.push(`Circulates ${mx.methodsUsable} of ${mx.methodsTotal} ${L("guide_methods_compat", "Cultivation Methods")} (${mx.methodsHarmonious} at Harmonious or better). Best-resonating: ${methods.map(x => `${L(`method:${x.m.key}`, x.m.name)} (${E.METHOD_GRADES[x.f.grade]?.label || x.f.grade})`).join(", ")}.`);
  if (syns.length) body.push(`Part of the ${L("guide_birth", "Birth Resonances")} ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `root:${key}`, title, cn, category: "birth", summary: `${band ? `${band.label} · ` : ""}${availability} · ×${mult} cultivation · ${comp >= 0 ? "+" : ""}${comp} Comprehension.`,
    body, facts: [["Root tier", `${mx.tier} / 6`], ["Cultivation ×", multText], ["Comprehension", `${comp >= 0 ? "+" : ""}${comp}`],
      ...(weight ? [["Rarity", `${band.label} (${band.cn})`], ["Roll chance", chance], ["Odds", `~1 in ${fmtOneIn(mx.oneIn)}`]] : [["Availability", availability]]),
      ["Elements", elText],
      ["Realm potential (you)", realm.you], ["Realm potential (NPC)", realm.npc],
      ...(key !== "none" ? [["Method compatibility", `${mx.methodsUsable} / ${mx.methodsTotal} usable · ${mx.methodsHarmonious} Harmonious+`]] : []),
      ...(fx && Object.keys(fx).length ? [["Passive", effectsText(fx)]] : [])],
    related: ["guide_roots", "guide_awakening", "guide_methods_compat", ...methods.slice(0, 3).map(x => `method:${x.m.key}`), ...syns],
    tags: ["root", "birth", ...(band ? [band.key] : []), ...els.flat().map(e => e.toLowerCase())], order: D.ROOT_TIER[key] ?? 0 });
}

const PHYS_TOTAL = D.PHYSIQUES.reduce((s, r) => s + r[7], 0);
for (const [key, display, blurb, bodyM, qiM, soulM, luck, weight] of D.PHYSIQUES) {
  const [title, cn] = splitCn(display);
  const p = weight / PHYS_TOTAL;
  const fx = D.PHYSIQUE_EFFECTS[key] || {};
  const bcap = D.PHYSIQUE_BODY_CAP[key] ?? 4;
  const syns = synergiesWith(`physique:${key}`);
  const elements = D.physiqueElements({ physiqueKey: key });
  const body = [blurb,
    `Rolled at birth in **${(p * 100).toFixed(2)}%** of lives (about 1 in ${Math.round(1 / p)}). Birth multipliers: Constitution ×${bodyM}, qi ×${qiM} (applied to your ${L("guide_roots", "root's")} cultivation multiplier), Soul Sense ×${soulM}${luck ? `, +${luck} Fortune` : ""}.`,
    `**Ongoing effect:** ${fx.desc || "none"}`,
    `${L("guide_body", "Body Cultivation")} cap: ${L(`bodyrealm:${bcap}`, D.BODY_REALMS[bcap][0])}${D.BODY_PHYSIQUES.includes(key) ? " — a natural body-cultivation frame." : "."}`];
  if (syns.length) body.push(`Unlocks the ${L("guide_birth", "Birth Resonances")} ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `physique:${key}`, title, cn, category: "birth", summary: `${(p * 100).toFixed(2)}% roll · body cap ${D.BODY_REALMS[bcap][0]}.`,
    body, facts: [["Rarity", D.physiqueProfile(key).rarity], ["Constitution ×", bodyM], ["Qi ×", qiM], ["Soul Sense ×", soulM], ["Fortune", `+${luck}`], ["Natural body cap", L(`bodyrealm:${bcap}`, D.BODY_REALMS[bcap][0])],
      ["Roll chance", `${(p * 100).toFixed(2)}% (${weight} / ${PHYS_TOTAL})`], ...(elements.length ? [["Innate elements", elements.join(", ")]] : []),
      ...(effectsText(fx) ? [["Effect", effectsText(fx)]] : [])],
    related: ["guide_physiques", "guide_body", `bodyrealm:${bcap}`, ...syns], tags: ["physique", "birth", ...elements.map(element => element.toLowerCase())] });
}

const BG_TOTAL = D.BACKGROUNDS.reduce((s, r) => s + r[6], 0);
const REGION_NAME = Object.fromEntries(D.REGIONS.map(r => [r[0], r[1]]));
for (const [key, display, blurb, rep, stones, items, weight] of D.BACKGROUNDS) {
  const [title, cn] = splitCn(display);
  const prof = D.BACKGROUND_PROFILES[key] || {};
  const starter = D.BACKGROUND_STARTER_METHOD[key];
  const sm = starter ? D.CULTIVATION_METHOD_BY_KEY[starter] : null;
  const clan = D.CLAN_BG_STARTS[key];
  const heir = key === "imperial_heir";
  const clanRank = heir ? 2 : D.CLAN_BORN_INNER.includes(key) ? 1 : 0;
  const clanRankLink = L(`clanrank:${clanRank}`, D.CLAN_RANKS[clanRank].name);
  const peerRank = heir ? 6 : key === "royal" ? 2 : key === "noble" ? 1 : 0;
  const peerLink = L(`noble:${peerRank}`, D.NOBILITY_RANKS[peerRank].name);
  const bias = prof.destinyBias || [];
  const dests = D.BIRTH_DESTINIES.filter(d => (d.tags || []).some(t => bias.includes(t))).slice(0, 5);
  const syns = synergiesWith(`bg:${key}`);
  const body = [blurb,
    `Drawn in ${((weight / BG_TOTAL) * 100).toFixed(1)}% of births. Starts with ${num(stones)} spirit stones, ${rep >= 0 ? "+" : ""}${rep} Fame${items.length ? ` and ${items.join(", ")}` : ""}.`];
  if (prof.originSummary) body.push(`**Origin profile:** ${prof.originSummary}${prof.biome && !["noble","royal","imperial_heir","fallen","martial","nomad","corsair"].includes(key) ? ` Born in the ${L(`region:${prof.biome}`, REGION_NAME[prof.biome] || prof.biome)}.` : ""}`);
  body.push(sm ? `Inherits the starter ${L("guide_methods", "Cultivation Method")} ${L(`method:${sm.key}`, sm.name)}${D.BACKGROUND_STARTER_ADAPTS.includes(key) ? " (refined to suit the child's root)" : ""}.`
    : `Knows no breathing method at birth — a ${L("guide_methods", "Cultivation Method")} must be found, bought or taught before qi will gather.`);
  if (clan) body.push(`Born into an ancestral ${L("guide_clans", "clan")} as ${heir ? `**${D.CROWN_HEIR_STANDING.name}** (${D.CROWN_HEIR_STANDING.cn}) of the house your Sovereign father heads as ${L("clanrank:4", D.CLAN_RANKS[4].name)}, with ${clanRankLink} privileges` : clanRankLink}${clanRank ? " once of age" : ""}.`);
  if (heir) body.push(`Holds the rank of ${peerLink} at birth with **Imperial Blood** and awakened ${L("bloodline:azure_dragon", "Azure Dragon Blood")}. The dynasty grants the ${L(`method:${D.IMPERIAL_METHOD_KEY}`, "Imperial Dragon Sovereign Canon")} at birth, ready to circulate at ${L("realm:2", D.REALMS[2][0])}. Court access opens at age ${D.COURT_MIN_AGE}.`);
  else if (key === "royal") body.push(`Carries **Imperial Blood** and enters the court as ${peerLink} — the ${L(`method:${D.IMPERIAL_METHOD_KEY}`, "Imperial Dragon Canon")} resonates with it (${L("guide_nobility", "Nobility")}).`);
  else if (key === "noble") body.push(`Enters the peerage as ${peerLink} (${L("guide_nobility", "Nobility")}).`);
  else if (key === "fallen") body.push(`A **former noble** house: the ${L("guide_nobility", "Imperial Court")} still remembers the name.`);
  if (dests.length) body.push(`Destinies this origin leans toward: ${dests.map(d => L(`destiny:${d.key}`, d.name)).join(", ")}.`);
  if (syns.length) body.push(`Required by ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `bg:${key}`, title, cn, category: "birth", summary: `${num(stones)} stones · ${rep >= 0 ? "+" : ""}${rep} Fame${sm ? ` · ${sm.name}` : ""}.`,
    body, facts: [["Spirit stones", num(stones)], ["Fame", `${rep >= 0 ? "+" : ""}${rep}`], ["Starting items", items.join(", ") || "—"],
      ["Starter method", sm ? L(`method:${sm.key}`, sm.name) : "None"], ["Clan rank", clan ? clanRankLink : "—"],
      ["Nobility", heir || key === "royal" ? `${peerLink} · Imperial Blood` : key === "noble" ? peerLink : key === "fallen" ? "Former noble" : "Commoner"],
      ...(prof.karma ? [["Karma", prof.karma]] : []), ...(prof.daoHeart ? [["Dao Heart", `+${prof.daoHeart}`]] : [])],
    related: ["guide_backgrounds", "guide_birth", sm ? `method:${sm.key}` : null, prof.biome ? `region:${prof.biome}` : null, clan ? "guide_clans" : null, ...syns],
    tags: ["origin", "background", "birth", ...bias] });
}

const DESTINY_WEIGHT_TOTAL = D.BIRTH_DESTINIES.reduce((sum, d) => sum + (d.weight || 0), 0);
for (const d of D.BIRTH_DESTINIES) {
  const tier = D.DESTINY_TIERS[d.tier] || {};
  const drawP = (d.weight || 0) / DESTINY_WEIGHT_TOTAL;
  const syns = synergiesWith(`destiny:${d.key}`);
  const bgs = D.BACKGROUNDS.filter(b => (D.BACKGROUND_PROFILES[b[0]]?.destinyBias || []).some(t => (d.tags || []).includes(t)));
  const body = [d.blurb,
    `A **${tier.label || d.tier} (${tier.cn || ""})** destiny${d.heritable ? ", heritable by your children" : ""}. Rolled 2–3 per birth on the ${L("guide_birth", "Wheel of Fate")}: base draw weight ${d.weight} of ${DESTINY_WEIGHT_TOTAL} (${(drawP * 100).toFixed(1)}% per draw before origin bias).`];
  if (d.effects) body.push(`**Effects:** ${effectsText(d.effects)}.`);
  if ((d.daoBias || []).length) body.push(`Drawn toward ${d.daoBias.filter(k => D.DAO_BY_KEY[k]).map(k => L(`dao:${k}`, splitCn(D.DAO_BY_KEY[k][1])[0])).join(", ")}.`);
  if (bgs.length) body.push(`Origins that favour it: ${bgs.map(b => L(`bg:${b[0]}`, splitCn(b[1])[0])).join(", ")}.`);
  if (syns.length) body.push(`Unlocks ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `destiny:${d.key}`, title: d.name, cn: d.cn, category: "birth", summary: d.blurb,
    body, facts: [["Tier", `${tier.label || d.tier} (${tier.cn || ""})`], ["Heritable", d.heritable ? "Yes" : "No"], ["Draw weight", `${d.weight} / ${DESTINY_WEIGHT_TOTAL} (${(drawP * 100).toFixed(1)}% per draw)`],
      ...(d.effects ? [["Effects", effectsText(d.effects)]] : []), ["Tags", (d.tags || []).join(", ")]],
    related: ["guide_birth", "guide_genetics", ...syns, ...(d.daoBias || []).filter(k => D.DAO_BY_KEY[k]).map(k => `dao:${k}`)],
    tags: ["destiny", "birth", d.tier, ...(d.tags || [])] });
}

const OMEN_TOTAL = D.BIRTH_OMENS.reduce((s, r) => s + r[5], 0);
D.BIRTH_OMENS.forEach(([text, comp, bodyB, soul, luck, weight], i) => {
  const imp = D.BIRTH_OMEN_IMPRINTS[i] || {};
  const syns = synergiesWith(`omen:${i}`);
  const nudges = [[comp, "Comprehension"], [bodyB, "Constitution"], [soul, "Soul Sense"], [luck, "Fortune"]].filter(([v]) => v).map(([v, n]) => `${v > 0 ? "+" : ""}${v} ${n}`);
  const body = [`*“${text}”*`,
    `Witnessed in ${((weight / OMEN_TOTAL) * 100).toFixed(1)}% of births. Birth nudge: ${nudges.join(", ") || "none"}.`,
    `**Lifelong imprint — ${imp.name || "?"} (${imp.cn || ""}):** ${imp.desc || "—"} Auspice ${imp.auspice ?? 0} feeds the ${L("grade:mortal", "Fate Grade")}.`];
  if (syns.length) body.push(`Required by ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `omen:${i}`, title: imp.name || `Omen ${i}`, cn: imp.cn || "", category: "birth", summary: text,
    body, facts: [["Omen #", i], ["Auspice", imp.auspice ?? 0], ["Birth nudge", nudges.join(", ") || "—"], ["Imprint", effectsText(imp.effects) || "—"]],
    related: ["guide_birth", ...syns], tags: ["omen", "birth", imp.key || ""] });
});

for (const s of D.BIRTH_SYNERGIES) {
  const parts = SYNERGY_PARTS[s.key];
  add({ id: `synergy:${s.key}`, title: s.name, cn: s.cn, category: "birth", summary: s.desc,
    body: [s.desc, `A rare ${L("guide_birth", "Birth Resonance")} that awakens with these possible contributing traits: ${parts.map(id => L(id)).join(", ") || "special conditions"}.`,
      `Each resonance adds 24 points to your ${L("grade:mortal", "Fate Grade")} score.`],
    facts: [["Effects", effectsText(s.effects)], ["Components", String(parts.length)]],
    related: ["guide_birth", ...parts], tags: ["synergy", "resonance", "birth"] });
}

for (const st of D.CONSTELLATIONS) {
  const syns = synergiesWith(`star:${st.key}`);
  const kin = D.BLOODLINE_BY_KEY[st.key];
  const body = [st.blurb, `A ${L("guide_birth", "Natal Constellation")} of ${st.element || "no"} element. Every 8 years its return triggers **Natal Star Resonance**.`,
    `**Bonuses:** ${effectsText({ cultBonus: st.cultBonus, breakBonus: st.breakBonus, atkBonus: st.atkBonus, alchemyBonus: st.alchemyBonus, starfallChance: st.starfallChance })}.`];
  if (kin) body.push(`Kindred bloodline: ${L(`bloodline:${kin.key}`, kin.name)}.`);
  if (syns.length) body.push(`Required by ${syns.map(s => L(s, D.BIRTH_SYNERGY_BY_KEY[s.slice(8)].name)).join(", ")}.`);
  add({ id: `star:${st.key}`, title: st.name, cn: st.cn, category: "birth", summary: st.blurb, body,
    facts: [["Element", st.element || "—"], ["Cultivation", pct(st.cultBonus || 0)], ["Breakthrough", pct(st.breakBonus || 0)], ["Attack", pct(st.atkBonus || 0)]],
    related: ["guide_birth", kin ? `bloodline:${kin.key}` : null, ...syns], tags: ["star", "constellation", "birth", (st.element || "").toLowerCase()] });
}

D.BIRTH_GRADES.forEach((g, i) => {
  const next = D.BIRTH_GRADES[i + 1];
  add({ id: `grade:${g.key}`, title: g.name, cn: g.cn, category: "birth", summary: `Fate Grade from score ${g.minScore}${next ? ` to ${next.minScore - 1}` : "+"}.`,
    body: [`**${g.name} (${g.cn})** is the Fate Grade for a birth score of ${g.minScore}${next ? `–${next.minScore - 1}` : " or more"}.`,
      `The score sums root tier ×16 (${L("guide_roots", "Spiritual Roots")}), +22/+38 for a rare ${L("guide_physiques", "Physique")}, each destiny's tier score, positive omen auspice ×6 and +24 per ${L("guide_birth", "Birth Resonance")}.`,
      `Ladder: ${D.BIRTH_GRADES.map(x => (x.key === g.key ? `**${x.name}**` : L(`grade:${x.key}`, x.name))).join(" → ")}.`],
    facts: [["Minimum score", g.minScore], ["Rank", `${i + 1} / ${D.BIRTH_GRADES.length}`]],
    related: ["guide_birth", i > 0 ? `grade:${D.BIRTH_GRADES[i - 1].key}` : null, next ? `grade:${next.key}` : null], tags: ["grade", "fate", "birth"] });
});

/* ======================= 4. cultivation methods =========================== */
const SECT_NAME = key => splitCn(D.SECT_BY_KEY[key]?.[1] || key)[0];
for (const m of D.CULTIVATION_METHODS) {
  const tier = D.METHOD_TIERS[m.tier] || {};
  const sects = Object.entries(D.SECT_METHODS).filter(([, v]) => v.starter === m.key || v.scriptures.some(([k]) => k === m.key));
  const bgs = Object.entries(D.BACKGROUND_STARTER_METHOD).filter(([, v]) => v === m.key).map(([k]) => k);
  const roots = bestRootsForMethod(m);
  const ceiling = Math.min(10, m.maxRealmHint);
  const body = [m.blurb,
    `A **${tier.name} (${tier.cn})** tier breathing style circulating at ×${m.speedMult} speed. Affinity: ${m.affinities.join(", ")}${m.strict ? " — **strict**: other roots cannot use it" : ""}. ${m.perk}`,
    `Realm ceiling ≈ ${L(`realm:${ceiling}`, D.REALMS[ceiling][0])}: past it, breakthroughs suffer bottleneck drag. Available from ${L(`realm:${m.minRealm}`, D.REALMS[m.minRealm][0])}. See ${L("guide_methods_compat", "Root Compatibility")}.`];
  if (Object.keys(m.rootBonus || {}).length) body.push(`Root bonus: ${Object.entries(m.rootBonus).map(([k, v]) => `${L(`root:${k}`, splitCn(D.ROOT_TYPES.find(r => r[0] === k)?.[1] || k)[0])} ${pct(v)}`).join(", ")}.`);
  if (roots.length) body.push(`Resonates best with ${roots.map(x => L(`root:${x.r[0]}`, splitCn(x.r[1])[0])).join(", ")}.`);
  if (m.sectKey) body.push(`Guarded by the ${L(`sect:${m.sectKey}`, SECT_NAME(m.sectKey))}.`);
  for (const [sk, v] of sects) {
    if (v.starter === m.key) body.push(`Starter method of the ${L(`sect:${sk}`, SECT_NAME(sk))}.`);
    for (const [k, r, cost] of v.scriptures) if (k === m.key) body.push(`Taught by the ${L(`sect:${sk}`, SECT_NAME(sk))} from ${splitCn(D.SECT_RANKS[r]?.[0] || "")[0]} for ${cost} contribution.`);
  }
  if (bgs.length) body.push(`Inherited at birth by ${bgs.map(k => L(`bg:${k}`, splitCn(D.BACKGROUNDS.find(b => b[0] === k)[1])[0])).join(", ")}.`);
  if (m.imperial) body.push(`The dynasty's canon: claimed at court for ${D.IMPERIAL_METHOD_COST} favour by an ${L(`noble:${D.IMPERIAL_METHOD_MIN_RANK}`, D.NOBILITY_RANKS[D.IMPERIAL_METHOD_MIN_RANK].name)} or higher — or a ${L(`noble:${D.IMPERIAL_METHOD_BLOOD_MIN_RANK}`, D.NOBILITY_RANKS[D.IMPERIAL_METHOD_BLOOD_MIN_RANK].name)} of ${L("bg:royal", "Imperial Blood")}, whose blood lifts its resonance one grade (${L("guide_nobility", "Nobility")}).`);
  add({ id: `method:${m.key}`, title: m.name, cn: m.cn, category: "methods", summary: `${tier.name} tier · ×${m.speedMult} · ${m.affinities.join("/")}${m.strict ? " (strict)" : ""}.`,
    body, facts: [["Tier", `${m.tier} · ${tier.name} (${tier.cn})`], ["Speed", `×${m.speedMult}`], ["Affinities", m.affinities.join(", ")], ["Strict", m.strict ? "Yes" : "No"],
      ["Ceiling", L(`realm:${ceiling}`, D.REALMS[ceiling][0])], ["Min realm", L(`realm:${m.minRealm}`, D.REALMS[m.minRealm][0])], ["Price", `${num(m.buyPrice)} stones`],
      ["Breakthrough bonus", pct(D.METHOD_BREAKTHROUGH_TIER_BONUS[m.tier] || 0)]],
    related: ["guide_methods", "guide_methods_compat", m.sectKey ? `sect:${m.sectKey}` : null, ...sects.map(([sk]) => `sect:${sk}`), ...roots.slice(0, 3).map(x => `root:${x.r[0]}`), m.imperial ? "guide_nobility" : null],
    tags: ["method", "breathing", tier.name?.toLowerCase(), ...m.affinities.map(a => a.toLowerCase()), m.imperial ? "imperial" : null].filter(Boolean), order: m.tier });
}

/* ========================== 5. arts & arms ================================ */
const WEAPONS = D.ARTIFACTS.filter(a => a[2] === "weapon");
const weaponsOf = fam => WEAPONS.filter(a => D.weaponTypeOf(a[0], a) === fam);
const TECH_SECTS = {};
for (const [sk, arts] of Object.entries(D.SECT_ARTS)) for (const [tk, r, cost] of arts) (TECH_SECTS[tk] ||= []).push([sk, r, cost]);
for (const [key, [display, tier, qiB, atkB, blurb]] of Object.entries(D.TECHNIQUES)) {
  const [title, cn] = splitCn(display);
  const req = D.TECH_WEAPON_REQ[key];
  const sects = TECH_SECTS[key] || [];
  const signature = sects.some(([sk]) => { const a = D.SECT_ARTS[sk]; return a[a.length - 1][0] === key; });
  const body = [blurb, `A tier-${tier} ${L("guide_techniques", "martial technique")}: ${pct(qiB)} qi circulation and +${atkB} attack when mastered.`];
  if (req) {
    const ws = weaponsOf(req);
    body.push(`**Weapon-gated:** needs a ${D.WEAPON_TYPES[req].name} (${D.WEAPON_TYPES[req].cn}) in hand — ${ws.map(a => L(`artifact:${a[0]}`, a[1])).join(", ")}. See ${L("guide_weapons", "Weapons & Families")}.`);
  }
  if (sects.length) body.push(`Taught by ${sects.map(([sk, r, cost]) => `${L(`sect:${sk}`, SECT_NAME(sk))} (${splitCn(D.SECT_RANKS[r]?.[0] || "")[0]}, ${cost} contribution)`).join(", ")}${signature ? " — a sect signature art." : "."}`);
  add({ id: `tech:${key}`, title, cn, category: "combat", summary: blurb,
    body, facts: [["Tier", tier], ["Qi bonus", pct(qiB)], ["Attack", `+${atkB}`], ["Weapon", req ? `${D.WEAPON_TYPES[req].name} (${D.WEAPON_TYPES[req].cn})` : "Any / bare-handed"]],
    related: ["guide_techniques", req ? "guide_weapons" : null, ...sects.map(([sk]) => `sect:${sk}`), ...(req ? weaponsOf(req).slice(0, 3).map(a => `artifact:${a[0]}`) : [])],
    tags: ["technique", "art", "combat", req, signature ? "signature" : null].filter(Boolean), order: tier });
}
for (const [key, name, cn, tier, speed, blurb] of D.MOVEMENT_ARTS) {
  add({ id: `move:${key}`, title: name, cn, category: "combat", summary: blurb,
    body: [blurb, `A tier-${tier} light-body art (轻功). Fully practised it adds up to ${speed} extra step${speed === 1 ? "" : "s"} per travel deed across the ${L("guide_world", "realm")}. Bought at the market and drilled with Pursuit deeds (${L("guide_deeds", "Deeds")}).`],
    facts: [["Tier", tier], ["Max speed", `+${speed} steps/deed`]], related: ["guide_techniques", "guide_world"], tags: ["movement", "footwork", "travel"], order: tier });
}

/* ============================ 6. artifacts ================================ */
const TECH_BY_FAMILY = {};
for (const [tk, fam] of Object.entries(D.TECH_WEAPON_REQ)) (TECH_BY_FAMILY[fam] ||= []).push(tk);
for (const row of D.ARTIFACTS) {
  const [key, name, slot, grade, effects, blurb] = row;
  const slotRow = D.EQUIP_SLOT_BY_KEY[slot] || [slot, slot, ""];
  const element = D.artifactElement(key) || row[6] || null;
  const fam = slot === "weapon" ? D.weaponTypeOf(key, row) : null;
  const techs = fam ? (TECH_BY_FAMILY[fam] || []) : [];
  const setKey = D.SET_OF_ARTIFACT[key];
  const set = setKey ? D.SET_BY_KEY[setKey] : null;
  const body = [blurb, `A **${grade}-grade ${slotRow[1]} (${slotRow[2]})**: ${effectsText(effects) || "no listed bonuses"}.${element ? ` It attunes its bearer to **${element}**.` : ""}`];
  if (fam) body.push(`Weapon family: **${D.WEAPON_TYPES[fam].name} (${D.WEAPON_TYPES[fam].cn})**.${techs.length ? ` Unlocks the weapon-gated arts ${techs.map(t => L(`tech:${t}`, splitCn(D.TECHNIQUES[t][0])[0])).join(", ")}.` : ""} See ${L("guide_weapons", "Weapons & Families")}.`);
  if (set) body.push(`Part of the **${set.name} (${set.cn})** set with ${set.members.filter(k => k !== key).map(k => L(`artifact:${k}`, D.ARTIFACT_BY_KEY[k][1])).join(" and ")}.`);
  add({ id: `artifact:${key}`, title: name, cn: slotRow[2], category: "crafting", summary: blurb,
    body, facts: [["Slot", `${slotRow[1]} (${slotRow[2]})`], ["Grade", grade], ["Effects", effectsText(effects) || "—"], ...(element ? [["Element", element]] : []),
      ...(fam ? [["Weapon family", `${D.WEAPON_TYPES[fam].name} (${D.WEAPON_TYPES[fam].cn})`]] : []), ...(set ? [["Set", set.name]] : [])],
    related: ["guide_crafting", fam ? "guide_weapons" : null, ...techs.map(t => `tech:${t}`), ...(set ? set.members.map(k => `artifact:${k}`) : [])],
    tags: ["artifact", slot, grade.toLowerCase(), element ? element.toLowerCase() : null, fam].filter(Boolean), order: D.ARTIFACT_GRADE_RANK[grade] ?? 0 });
}

/* ============================== 7. sects ================================== */
const ROOT_BY_TIER_NAMES = t => D.ROOT_TYPES.filter(r => (D.ROOT_TIER[r[0]] ?? 0) === t);
for (const [key, display, align, element, prestige, minRealm, joinTier, speed, rep, blurb] of D.SECTS) {
  const [title, cn] = splitCn(display);
  const sm = D.SECT_METHODS[key];
  const arts = D.SECT_ARTS[key] || [];
  const minRoots = ROOT_BY_TIER_NAMES(joinTier);
  const body = [blurb,
    `A **${align}** sect${element ? ` of the ${element} element` : ""} with prestige ${prestige}. Admits disciples from ${L(`realm:${minRealm}`, D.REALMS[minRealm][0])} with a root of tier ${joinTier}+${minRoots.length ? ` (e.g. ${minRoots.map(r => L(`root:${r[0]}`, splitCn(r[1])[0])).join(", ")})` : ""}. Members cultivate ${pct(speed)} faster; joining shifts Fame by ${rep >= 0 ? "+" : ""}${rep}.`];
  if (sm) body.push(`Breathing methods: starter ${L(`method:${sm.starter}`, D.CULTIVATION_METHOD_BY_KEY[sm.starter]?.name)}; scriptures ${sm.scriptures.map(([k, r, c]) => `${L(`method:${k}`, D.CULTIVATION_METHOD_BY_KEY[k]?.name)} (${splitCn(D.SECT_RANKS[r]?.[0] || "")[0]}, ${c})`).join(", ")}.`);
  if (arts.length) body.push(`Martial arts: ${arts.map(([k, r, c]) => `${L(`tech:${k}`, splitCn(D.TECHNIQUES[k][0])[0])} (${splitCn(D.SECT_RANKS[r]?.[0] || "")[0]}, ${c})`).join(", ")} — the last is its signature art.`);
  add({ id: `sect:${key}`, title, cn, category: "sects", summary: `${cap(align)} · prestige ${prestige} · ${pct(speed)} cultivation.`,
    body, facts: [["Alignment", cap(align)], ["Element", element || "—"], ["Prestige", prestige], ["Min realm", L(`realm:${minRealm}`, D.REALMS[minRealm][0])], ["Min root tier", joinTier],
      ["Cultivation speed", pct(speed)], ["Fame on joining", `${rep >= 0 ? "+" : ""}${rep}`]],
    related: ["guide_sects", "guide_sect_campaigns", ...(sm ? [`method:${sm.starter}`] : []), ...arts.slice(-2).map(([k]) => `tech:${k}`)],
    tags: ["sect", align, element ? element.toLowerCase() : null].filter(Boolean), order: prestige });
}

/* Sect campaigns, imperial suppression & eradication — numbers drawn from the engine. */
{
  const demonic = D.SECTS.filter(s => s[2] === "demonic"), orthodox = D.SECTS.filter(s => s[2] === "righteous");
  const minR = E.SECT_CAMPAIGN_MIN_REALM;
  const costs = D.SECTS.map(s => [s, E.imperialBannerCost(s[0])]);
  add({ id: "guide_sect_campaigns", title: "Sect Campaigns & Eradication", cn: "征伐·剿灭·灭门", category: "sects",
    summary: "Assault a great sect alone or with allies, raise the Imperial Banners, proscribe a sect by edict, and raze a broken sect for good.",
    body: [
      `Any cultivator of ${L(`realm:${minR}`, D.REALMS[minR][0])} or above may march on a [[guide_sects|great sect]] — a rogue alone, a disciple whose sect is at war, a founder with their own disciples, or the Dragon Throne. Stand at the sect's mountain seat or any place on its roads and open its location card (or the **Sect Campaigns** list in Sect Affairs, or a sect's dossier in Sects of the Realm).`,
      "**Garrison might** is the sect's living roster in combat power: its Sect Master in full, each Elder at half, each disciple at 15%, scaled by its standing (a broken sect fields barely a third). Your side adds your own power and every ally. You personally face its guardians in a [[guide_grid_combat|grid battle]] — alone, the Sect Master and its foremost Elder; with allies worth a quarter of the garrison, the Master alone; with allies worth 60%, only an Elder while your host ties down the Master. Defeat can kill you as in any battle.",
      "If the guardians fall, the hosts clash at the **field odds** shown beforehand: with your might M against what remains of the garrison G, the odds are (M/G)^1.5 ÷ (1 + (M/G)^1.5), bounded between 4% and 96% (+10% with Pavilion intelligence on that sect). Victory breaks the sect for 8–15 years and wins spirit stones, fame and sometimes a treasure; failure wounds you, emboldens the sect and costs your allies.",
      `**Allies**: your founded sect (by prestige and disciples), your own sect if it is at war with the target (35% of its garrison), each sect sworn to you in alliance (25%), up to four companions, sworn kin, disciples or a spouse (half their power), and — under an Edict of Suppression against a devil-path sect — every standing orthodox sect (${orthodox.map(s => L(`sect:${s[0]}`, splitCn(s[1])[0])).join(", ")}) answering the summons (15% each).`,
      `**The Imperial Banners (御林军)**: the Sovereign or the Imperial Marshal may raise a standing host whose might grows with Realm Stability and the Imperial Treasury, led by the Marshal of the [[guide_nobility|Imperial Court]]. The Banners march on devil-path sects (${demonic.map(s => L(`sect:${s[0]}`, splitCn(s[1])[0])).join(", ")}) or on any sect named in an edict. Each campaign costs ${costs.map(([s, c]) => `${splitCn(s[1])[0]} ${c.treasury}💎/−${c.stability}`).join(", ")} (treasury / stability). The Sovereign may also **dispatch** the Banners from afar — the Marshal duels the Sect Master in your stead.`,
      `**Edicts of Suppression (剿灭令)**: from the Decrees tab the Sovereign proscribes one sect at a time for ${E.SECT_SUPPRESSION_YEARS} years. Against a devil-path sect the court rallies (+stability, Martial faction pleased, +mandate, +Karma), imperial patrols ease the dread in its lands, and the orthodox sects join the Banners. Against an orthodox sect the realm recoils: −10 stability, −mandate, −Karma, and the Scholar-Officials and Old Nobility are outraged (a neutral sect costs half as much).`,
      "**Karma & reputation**: purging a devil-path sect is a righteous deed (+Karma, +fame). Attacking an orthodox sect unprovoked is villainy (−Karma, −reputation) and the orthodox sects renounce their pacts with you; a neutral sect costs less. A sanctioned war — your own sect at war with it, or an edict the throne enforces — softens the stain.",
      `**Eradication (灭门)**: a sect already broken, or one your host outnumbers three to one, may be wiped out (you are asked twice). Its leaders die, most disciples are slain and the rest scatter as rogues, its seat becomes **ruins**, its land falls to the victor or lies unclaimed, and it vanishes from join lists, wars, recruitment and the realm's random tidings. You plunder its Scripture Pavilion (a sect canon), a signature art and a treasure. Razing a devil-path sect earns great Karma and fame and lifts the dread across its region; razing an orthodox one is an atrocity. After ${E.SECT_REFOUND_YEARS} years or more, scattered survivors may rekindle it at its old seat, written into the Annals.`,
      "**Regional order**: unrest is no longer permanent. Each year a place's unrest eases toward its settled level, and prosperity recovers toward what that order allows. A standing devil-path sect presses +22 unrest on the lands it holds (+12 under an edict, +6 while broken), demons in residence +8 each; wars and calamities still push the other way. A location card shows where its order is settling and why.",
      "The world's own powers use the same rules: an overwhelming sect may raze a routed rival, and an NPC Sovereign may proscribe a devil-path sect and send the Banners against it.",
    ],
    facts: [["Minimum realm", D.REALMS[minR][0]], ["Edict lasts", `${E.SECT_SUPPRESSION_YEARS} years`], ["Refounding after", `${E.SECT_REFOUND_YEARS}+ years`]],
    related: ["guide_sects", "guide_nobility", "guide_grid_combat", "guide_karma", ...demonic.map(s => `sect:${s[0]}`)],
    tags: ["sect", "war", "campaign", "eradication", "edict", "empire"], order: 1 });
}

/* ======================= 8. daos & arcana ================================= */
for (const [key, display, power, brk, blurb] of D.DAOS) {
  const [title, cn] = splitCn(display);
  const dom = D.DAO_DOMAINS?.[key];
  const dests = D.BIRTH_DESTINIES.filter(d => (d.daoBias || []).includes(key));
  const body = [blurb, `One of the ${L("guide_daos", "Twelve Great Daos")}, comprehended from ${L("realm:5", D.REALMS[5][0])}. Each grasp adds ${pct(power)} power and ${pct(brk)} breakthrough odds, deepening through ${D.DAO_TIERS.filter(Boolean).map(t => t[0]).join(" → ")}.`];
  if (dom) body.push(`At its height it manifests the **${dom.name} (${dom.cn})**: ${dom.desc}`);
  if (dests.length) body.push(`Destinies drawn to it: ${dests.map(d => L(`destiny:${d.key}`, d.name)).join(", ")}.`);
  add({ id: `dao:${key}`, title, cn, category: "daos", summary: blurb, body,
    facts: [["Power", pct(power)], ["Breakthrough", pct(brk)], ...(dom ? [["Domain", `${dom.name} (${dom.element})`]] : [])],
    related: ["guide_daos", ...dests.map(d => `destiny:${d.key}`)], tags: ["dao", "law", dom?.element?.toLowerCase()].filter(Boolean) });
}
if (!D.DAO_BY_KEY.chaos) {
  add({ id: "dao:chaos", title: "Dao of Chaos", category: "daos",
    summary: "A law described in the Great Daos guide.",
    body: [`The ${L("guide_daos", "Great Daos guide")} names the Dao of Chaos in its account of cosmic laws. In play, Chaos appears as a ${L("root:chaos", "Spiritual Root")} affinity.`],
    facts: [["Availability", "Lore"]], related: ["guide_daos", "root:chaos"], tags: ["dao", "chaos", "lore"] });
}
const BLOODLINE_DESTINIES = D.BIRTH_DESTINIES.filter(d => d.startGrant?.awakenBloodline);
for (const b of D.BLOODLINES) {
  const star = D.CONSTELLATION_BY_KEY[b.key];
  // Realm-ceiling lift for an NPC of middling root, read from npcRealmCap itself.
  const capLift = E.npcRealmCap({ geno: { rootKey: "triple", bloodlineKey: b.key } }) - E.npcRealmCap({ geno: { rootKey: "triple" } });
  add({ id: `bloodline:${b.key}`, title: b.name, cn: b.cn, category: "daos", summary: b.blurb,
    body: [b.blurb, `A ${b.element} ${L("guide_daos", "bloodline")} that ripens through ${D.BLOODLINE_RANKS.join(" → ")}. Per rank: ${pct(b.cultPerRank)} cultivation, ${pct(b.atkPerRank)} attack, ${pct(b.hpPerRank)} HP.`,
      `Battle burst — **${b.burstName} (${b.burstCn})**: ${pct(b.burstAtk)} attack and a ${pct(b.burstShield, false)} shield for ${pct(b.burstHpCost, false)} HP.`,
      ...(star ? [`Its kindred natal star is ${L(`star:${star.key}`, star.name)}.`] : []),
      `**Realm potential:** a bloodline lifts an NPC's qi-realm ceiling by ${capLift} realm${capLift === 1 ? "" : "s"} and passes to children through ${L("guide_genetics", "heredity")}.` +
      (BLOODLINE_DESTINIES.length ? ` At birth it can also stir through the destin${BLOODLINE_DESTINIES.length === 1 ? "y" : "ies"} ${BLOODLINE_DESTINIES.map(d => L(`destiny:${d.key}`, d.name)).join(", ")}, awakening at the ${L("guide_awakening", "Age-6 Awakening")}.` : "")],
    facts: [["Element", b.element], ["Cultivation / rank", pct(b.cultPerRank)], ["Attack / rank", pct(b.atkPerRank)], ["HP / rank", pct(b.hpPerRank)],
      ["Burst", `${b.burstName}: ${pct(b.burstAtk)} attack, ${pct(b.burstShield, false)} shield, costs ${pct(b.burstHpCost, false)} HP`],
      ["NPC realm ceiling", `+${capLift}`]],
    related: ["guide_daos", "guide_genetics", star ? `star:${star.key}` : null], tags: ["bloodline", b.element.toLowerCase()] });
}
for (const f of D.HEAVENLY_FLAMES) {
  add({ id: `flame:${f.key}`, title: f.name, cn: f.cn, category: "daos", summary: f.blurb,
    body: [f.blurb, `A tier-${f.tier} Heavenly Flame, tameable from ${L(`realm:${f.minRealm}`, D.REALMS[f.minRealm][0])} (difficulty ${f.difficulty}). Refined into your furnace it grants ${pct(f.alchemyBonus || 0)} alchemy, ${pct(f.forgeBonus || 0)} forging and ${pct(f.combatBurn || 0)} battle burn (${L("guide_crafting", "Alchemy & Forging")}).`],
    facts: [["Tier", f.tier], ["Min realm", L(`realm:${f.minRealm}`, D.REALMS[f.minRealm][0])], ["Alchemy", pct(f.alchemyBonus || 0)], ["Forging", pct(f.forgeBonus || 0)], ["Element", f.element || "Fire"]],
    related: ["guide_crafting", "guide_daos"], tags: ["flame", "fire", "alchemy"], order: f.tier });
}
for (const ins of D.SPIRIT_INSECTS) {
  add({ id: `insect:${ins.key}`, title: ins.name, cn: ins.cn, category: "daos", summary: ins.blurb,
    body: [ins.blurb, `A ${ins.element} spirit swarm (${ins.role}) that strikes at ×${ins.dmgMult} power. ${ins.passiveDesc} Swarms rise through ${D.INSECT_RANKS.join(" → ")} (${L("guide_avatars", "Soul Avatars & Swarms")}).`],
    facts: [["Element", ins.element], ["Role", cap(ins.role)], ["Strike ×", ins.dmgMult]], related: ["guide_avatars"], tags: ["insect", "swarm", ins.element.toLowerCase()] });
}

/* ======================== 9. clans & court ================================ */
D.CLAN_RANKS.forEach((r, i) => {
  const bgs = i === 1 ? D.CLAN_BORN_INNER : [];
  add({ id: `clanrank:${r.rank}`, title: r.name, cn: r.cn, category: "clans", summary: r.blurb,
    body: [r.blurb, `Clan rank ${r.rank} of ${D.CLAN_RANKS.length - 1} (${L("guide_clan_ranks", "Clan Ranks")}). Requires ${L(`realm:${r.minRealm}`, D.REALMS[r.minRealm][0])}, ${r.minContrib} contribution, house standing ${r.minStanding} and age ${r.minAge}.`,
      ...(bgs.length ? [`Born into this rank: ${bgs.map(k => L(`bg:${k}`, splitCn(D.BACKGROUNDS.find(b => b[0] === k)[1])[0])).join(", ")}.`] : []),
      `Ladder: ${D.CLAN_RANKS.map(x => (x.rank === r.rank ? `**${x.name}**` : L(`clanrank:${x.rank}`, x.name))).join(" → ")}.`],
    facts: [["Rank", r.rank], ["Min realm", L(`realm:${r.minRealm}`, D.REALMS[r.minRealm][0])], ["Contribution", r.minContrib], ["House standing", r.minStanding], ["Min age", r.minAge]],
    related: ["guide_clan_ranks", "guide_clans", ...bgs.map(k => `bg:${k}`)], tags: ["clan", "rank"], order: r.rank });
});
D.NOBILITY_RANKS.forEach(r => {
  const decrees = D.IMPERIAL_DECREES.filter(d => d.minRank === r.rank);
  const body = [r.blurb, `Peerage rank ${r.rank} of ${D.NOBILITY_RANKS.length - 1} (${L("guide_nobility", "Nobility & Imperial Court")}). ${r.favorCost ? `Costs ${r.favorCost} court favour; ` : ""}requires ${L(`realm:${r.minRealm}`, D.REALMS[r.minRealm][0])} and age ${r.minAge}. Stipend ${r.stipend} stones/yr; Dragon Qi ${pct(r.dragonQi || 0)}.`];
  if (decrees.length) body.push(`Unlocks decrees: ${decrees.map(d => L(`decree:${d.key}`, d.name)).join(", ")}.`);
  if (r.rank === D.IMPERIAL_METHOD_MIN_RANK) body.push(`May claim the ${L(`method:${D.IMPERIAL_METHOD_KEY}`, "Imperial Dragon Canon")}.`);
  if (r.rank === D.IMPERIAL_METHOD_BLOOD_MIN_RANK) body.push(`With Imperial Blood (${L("bg:royal", "Imperial Bloodline")}), may already claim the ${L(`method:${D.IMPERIAL_METHOD_KEY}`, "Imperial Dragon Canon")}.`);
  body.push(`Ladder: ${D.NOBILITY_RANKS.map(x => (x.rank === r.rank ? `**${x.name}**` : L(`noble:${x.rank}`, x.name))).join(" → ")}.`);
  add({ id: `noble:${r.rank}`, title: r.name, cn: r.cn, category: "clans", summary: r.blurb, body,
    facts: [["Rank", r.rank], ["Favour cost", r.favorCost], ["Min realm", L(`realm:${r.minRealm}`, D.REALMS[r.minRealm][0])], ["Min age", r.minAge], ["Stipend", r.stipend], ["Dragon Qi", pct(r.dragonQi || 0)]],
    related: ["guide_nobility", ...decrees.map(d => `decree:${d.key}`)], tags: ["noble", "court", "peerage"], order: r.rank });
});
for (const d of D.IMPERIAL_DECREES) {
  const fx = { stones: d.stones, mandate: d.mandate, favor: d.favor, karma: d.karma, unrest: d.unrest, reputation: d.reputation };
  const fxText = Object.entries(fx).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? "+" : ""}${v} ${k}`).join(", ");
  add({ id: `decree:${d.key}`, title: d.name, cn: d.cn, category: "clans", summary: d.blurb,
    body: [d.blurb, `An ${L("guide_nobility", "Imperial Decree")} open to peers of ${L(`noble:${d.minRank}`, D.NOBILITY_RANKS[d.minRank]?.name)} or higher, every ${d.cooldown} years. Effects: ${fxText}.`],
    facts: [["Min rank", L(`noble:${d.minRank}`, D.NOBILITY_RANKS[d.minRank]?.name)], ["Cooldown", `${d.cooldown} yrs`], ["Effects", fxText]],
    related: ["guide_nobility", `noble:${d.minRank}`], tags: ["decree", "court"] });
}
for (const h of D.RIVAL_CLANS) {
  add({ id: `house:${h.key}`, title: h.name, cn: h.cn, category: "clans", summary: h.blurb,
    body: [h.blurb, `A ${h.style} ${L("guide_clans", "noble house")} of the ${L(`region:${h.biome}`, REGION_NAME[h.biome] || h.biome)}, wielding ${h.element} arts with power ${h.power}. Houses can be courted, feuded with or bound by marriage pact.`],
    facts: [["Region", L(`region:${h.biome}`, REGION_NAME[h.biome] || h.biome)], ["Element", h.element], ["Power", h.power], ["Style", cap(h.style)]],
    related: ["guide_clans", `region:${h.biome}`], tags: ["house", "clan", h.element.toLowerCase(), h.style] });
}

/* --- Clan Halls (宗祠) · Imperial Commissions · Armory Supplies · Court Offices --- */
const HALL_RANK = E.CLAN_ACTION_MIN_RANK || {};
const clanRankName = r => D.CLAN_RANKS[r]?.name || `Rank ${r}`;
D.CLAN_HALLS.forEach(h => {
  const speed = D.CLAN_HALL_SPEED[h.tier] || 0, brk = D.CLAN_HALL_BREAK[h.tier] || 0;
  const needRank = h.tier >= 3 ? (HALL_RANK.hallTier3 ?? 4) : (HALL_RANK.upgradeClanHall ?? 3);
  const body = [h.blurb,
    `Clan Hall tier ${h.tier} of ${D.CLAN_HALLS.length - 1} (${L("guide_clans", "Clans & Ancestral Halls")}). ${h.cost ? `Raised for ${num(h.cost)} spirit stones (clan treasury first, then your own purse) by a ${L(`clanrank:${needRank}`, clanRankName(needRank))} or higher (${L("guide_clan_ranks", "Clan Ranks")}).` : "Every house begins here."}`,
    `**Ancestral Spirit-Array (宗祠灵阵):** ${speed ? `${pct(speed)} cultivation speed and ${pct(brk)} breakthrough chance for every kinsman who cultivates beneath its tablets — including you.` : "too weak yet to stir the tablets' qi; raise the hall to wake the array."}`,
    `Heirloom Vault holds ${h.vaultCap} treasure${h.vaultCap === 1 ? "" : "s"}; houses up to ${h.maxKinsmen} kinsmen; ${h.standingYr ? `+${h.standingYr} house standing each year` : "no yearly standing"}; ${h.bloodlineBonus ? `${pct(h.bloodlineBonus)} bloodline tempering` : "no bloodline tempering"}.`];
  if (h.tier === D.CLAN_HALLS.length - 1) body.push(`The Citadel doubles as an imperial cultivation site: members of the ${L("guide_nobility", "Imperial Court")} may run the Dragon-Vein Pool and Academy at their own clan seat instead of travelling to the Capital. Heirs of the dynasty (${L("bg:imperial_heir", "Imperial Heir")}) are raised toward it.`);
  body.push(`Halls: ${D.CLAN_HALLS.map(x => (x.tier === h.tier ? `**${x.name}**` : L(`clanhall:${x.tier}`, x.name))).join(" → ")}.`);
  add({ id: `clanhall:${h.tier}`, title: h.name, cn: h.cn, category: "clans",
    summary: `Tier ${h.tier} hall · ${pct(speed)} cultivation · ${pct(brk)} breakthrough · vault ${h.vaultCap} · ${h.maxKinsmen} kinsmen.`, body,
    facts: [["Tier", h.tier], ["Cost", h.cost ? `${num(h.cost)} stones` : "—"], ["Spirit-Array speed", pct(speed)], ["Breakthrough", pct(brk)],
      ["Vault cap", h.vaultCap], ["Kinsmen cap", h.maxKinsmen], ["Standing / yr", h.standingYr ? `+${h.standingYr}` : "—"], ["Bloodline", pct(h.bloodlineBonus)],
      ["Raised by", h.cost ? L(`clanrank:${needRank}`, clanRankName(needRank)) : "—"]],
    related: ["guide_clans", "guide_clan_ranks", h.tier > 0 ? `clanhall:${h.tier - 1}` : null, h.tier < D.CLAN_HALLS.length - 1 ? `clanhall:${h.tier + 1}` : null,
      h.tier === D.CLAN_HALLS.length - 1 ? "guide_nobility" : null],
    tags: ["clan", "hall", "ancestral", "spirit-array", "citadel"], order: h.tier });
});
const J = D.IMPERIAL_SERVICE_JOIN || {};
for (const m of D.IMPERIAL_COMMISSIONS) {
  const gains = [`+${m.favor} court favour`, `+${m.mandate} mandate`, m.stones ? `+${m.stones} spirit stones` : "", m.herbs ? `+${m.herbs} herbs` : "",
    m.pills ? `+${m.pills} Qi pill${m.pills > 1 ? "s" : ""}` : "", m.qi ? `+${Math.round(m.qi * 100)}% of a realm's qi` : "", m.reputation ? `+${m.reputation} Fame` : ""].filter(Boolean);
  add({ id: `commission:${m.key}`, title: m.name, cn: m.cn, category: "clans", summary: m.blurb,
    body: [m.blurb,
      `An **Imperial Commission (皇命差事)** run from the Pavilion of the ${L("guide_nobility", "Imperial Court")} for one Pursuit deed. Open to Imperial Retainers (age ${J.minAge ?? D.COURT_MIN_AGE}+), titled peers (${L("noble:1", D.NOBILITY_RANKS[1].name)} and up) and those of ${L("bg:royal", "Imperial Blood")}.`,
      `Requires age ${m.minAge} and ${L(`realm:${m.minRealm}`, D.REALMS[m.minRealm][0])}${m.bloodOk ? " — Imperial Blood may skip the realm gate" : ""}. Rewards: ${gains.join(", ")}${m.unrest ? `; capital unrest ${m.unrest}` : ""}.`,
      `Spend the favour at the Imperial Armory: ${D.IMPERIAL_SUPPLIES.map(x => L(`supply:${x.key}`, x.name)).join(", ")}.`],
    facts: [["Min age", m.minAge], ["Min realm", L(`realm:${m.minRealm}`, D.REALMS[m.minRealm][0])], ["Court favour", `+${m.favor}`], ["Mandate", `+${m.mandate}`],
      ["Spirit stones", m.stones ? `+${m.stones}` : "—"], ["Unrest", m.unrest || "—"], ["Fame", m.reputation ? `+${m.reputation}` : "—"], ["Imperial Blood", m.bloodOk ? "Skips realm gate" : "—"]],
    related: ["guide_nobility", "office:marshal", ...D.IMPERIAL_SUPPLIES.map(x => `supply:${x.key}`)],
    tags: ["commission", "court", "imperial", "service", "pavilion", "favour"] });
}
for (const sp of D.IMPERIAL_SUPPLIES) {
  const reward = sp.kind === "kit" ? `+${sp.stones} spirit stones and +${sp.herbs} spirit herbs`
    : sp.kind === "technique" ? `an unowned Tier ${(sp.tiers || []).join("–")} technique`
    : sp.kind === "method" ? `a Profound (玄阶) ${L("guide_methods", "Cultivation Method")} suited to your root`
    : sp.kind === "break" ? `+${sp.amount} Breakthrough Pill` : `+${sp.amount} Qi-Gathering Pills`;
  add({ id: `supply:${sp.key}`, title: sp.name, cn: sp.cn, category: "clans", summary: sp.blurb,
    body: [sp.blurb,
      `Issued by the **Imperial Armory (御库)** of the ${L("guide_nobility", "Imperial Court")} for ${sp.cost} court favour to Retainers, peers and Imperial Blood. Grants ${reward}.`,
      `**Delivery:** collected in person at the Imperial Capital — or sent by imperial courier anywhere in the realm to a ${L("noble:2", D.NOBILITY_RANKS[2].name)} or higher, or to one of ${L("bg:royal", "Imperial Blood")}.`,
      `Favour is earned through ${D.IMPERIAL_COMMISSIONS.map(x => L(`commission:${x.key}`, x.name)).join(", ")}.`],
    facts: [["Favour cost", sp.cost], ["Grants", reward], ["Delivery", `Capital · courier for ${L("noble:2", D.NOBILITY_RANKS[2].name)}+`]],
    related: ["guide_nobility", "noble:2", ...D.IMPERIAL_COMMISSIONS.map(x => `commission:${x.key}`)],
    tags: ["supply", "armory", "court", "imperial", "favour"] });
}
const OFFICE_LORE = {
  sovereign:  { cn: "天子", text: "Seated upon the Dragon Throne, the Sovereign commands the dynasty's Dragon Qi, holds court, keeps the Imperial Treasury and bestows peerages.",
    path: () => `Held by whoever sits the throne — ${L(`noble:7`, D.NOBILITY_RANKS[7].name)} is the peak of the peerage. A dynast may claim the seat. Outsiders must win a [[guide_throne|war for the capital]] as a ${L("noble:6", D.NOBILITY_RANKS[6].name)}.`, related: ["noble:7", "office:heir"] },
  heir:       { cn: "储君", text: "The acknowledged successor, schooled in statecraft and shadowed by every faction at court.",
    path: () => `Drawn only from the reigning house — never an unrelated courtier. The line runs children → grandchildren → siblings → nephews & nieces → other dynasts of the imperial blood (consorts, retired sovereigns and demonic cultivators are excluded), and is recalculated after every birth, death, marriage and abdication. The Sovereign may designate any eligible dynast; if no one is eligible the seat stays vacant, and an empty throne without an heir opens a succession crisis. Born the ${L("bg:imperial_heir", "Imperial Heir")}, you hold it from the cradle.`, related: ["noble:6", "bg:imperial_heir", "office:sovereign"] },
  chancellor: { cn: "丞相", text: "Head of the ministries, the Grand Chancellor balances revenue, tribute and the endless petitions of the provinces.",
    path: () => `Appointed from the court's own officials or great peers (${L("noble:4", D.NOBILITY_RANKS[4].name)}+ outside the imperial kin).`, related: ["noble:4", "office:censor"] },
  marshal:    { cn: "大将军", text: "Commander of the Imperial Banners; the Marshal rides against rebels and keeps the prefectures quiet.",
    path: () => `Appointed from the court's officials or great peers (${L("noble:4", D.NOBILITY_RANKS[4].name)}+). The Marshal's banners lead ${L("commission:suppress_rebels", "Suppress the Rebel Bands")}.`, related: ["noble:4", "commission:suppress_rebels"] },
  preceptor:  { cn: "国师", text: "The State Preceptor is the throne's cultivator-advisor, reading omens and guarding the dynasty's dragon vein.",
    path: () => `A player who serves as State Preceptor holds this office in person; otherwise the court appoints from its officials or great peers. Linked to ${L("commission:guard_dragon_vein", "Guard the Dragon Vein")}.`, related: ["commission:guard_dragon_vein", "noble:4"] },
  censor:     { cn: "御史", text: "Eyes of the throne: the Censor impeaches corrupt officials and scouts promising non-imperial prodigies for Court Service.",
    path: () => `Appointed from the court's officials or great peers (${L("noble:4", D.NOBILITY_RANKS[4].name)}+). Prodigies the Censor scouts may run ${L("commission:patrol_wards", "Imperial Commissions")}.`, related: ["noble:4", "commission:patrol_wards"] },
};
Object.entries(E.COURT_OFFICES || {}).forEach(([key, title], i) => {
  const o = OFFICE_LORE[key] || { cn: "", text: `${title} of the Imperial Court.`, path: () => "", related: [] };
  const info = (E.COURT_OFFICE_INFO || {})[key] || {};
  const KIND = { throne: "Throne — passes only by succession", dynastic: "Dynastic — designated from the reigning house", appointed: "Appointed — the Sovereign may appoint, replace or dismiss" };
  add({ id: `office:${key}`, title, cn: o.cn, category: "clans", summary: o.text,
    body: [o.text,
      `One of the ${Object.keys(E.COURT_OFFICES).length} physical **Court Offices (朝廷官职)** of the ${L("guide_nobility", "Imperial Court")}. Its holder is stationed at the Imperial Capital and appears there on the World Map; a holder you befriend, court or wed keeps the office — your bond waits beneath the court robes (${L("guide_romance", "Romance")}).`,
      o.path(),
      ...(info.kind === "appointed" ? [`As Sovereign you manage this seat from **Imperial Court → Offices**: each candidate shows loyalty, ${info.stat || "competence"}, faction and cultivation, and every appointment or dismissal previews its cost to Realm Stability, your Mandate and the court factions before you commit. A seat may be changed once a year; a vacancy costs stability each year it stays open. NPC sovereigns obey the same rules.`] : []),
      `Offices: ${Object.entries(E.COURT_OFFICES).map(([k, t]) => (k === key ? `**${t}**` : L(`office:${k}`, t))).join(" · ")}.`],
    facts: [["Office", title], ["Kind", KIND[info.kind] || "—"], ...(info.minRealm ? [["Minimum realm", D.REALMS[info.minRealm][0]]] : []), ...(info.stat ? [["Judged on", info.stat]] : []), ["Stationed", "Imperial Capital"], ["Order", `${i + 1} of ${Object.keys(E.COURT_OFFICES).length}`]],
    related: ["guide_nobility", ...o.related, "guide_romance"], tags: ["office", "court", "imperial", "official"], order: i });
});
// The royal household: seats held by marriage, birth or retirement, not appointment.
Object.entries(E.ROYAL_HOUSEHOLD || {}).forEach(([key, h], i) => {
  const title = h.female === h.male ? h.female : `${h.female} / ${h.male}`;
  add({ id: `household:${key}`, title, cn: h.cn, category: "clans", summary: h.blurb,
    body: [h.blurb,
      ...(key === "consort" ? ["The reigning player may designate a [[guide_proposals|primary consort]] from among their living spouses."] : []),
      `A seat of the **Royal Household (皇室)**, shown beside the Court Offices. It is held by marriage, birth or retirement — never by appointment — and is re-derived from the throne itself, so every screen (People, Imperial Court, Clan Hall, profiles) reads the same title. When a reign ends by death or abdication the consort becomes Empress Dowager if mother of the new Sovereign or Heir, otherwise Dowager Consort; an abdicating Sovereign becomes ${E.RETIRED_SOVEREIGN_TITLE}. There is only ever one sitting Sovereign.`,
      `Household: ${Object.entries(E.ROYAL_HOUSEHOLD).map(([k, x]) => (k === key ? `**${x.female}**` : L(`household:${k}`, x.female))).join(" · ")}.`],
    facts: [["Seat", title], ["Held by", "Marriage, birth or retirement"]],
    related: ["guide_nobility", "office:sovereign", "office:heir"], tags: ["household", "court", "imperial", "consort", "dowager"], order: 10 + i });
});
// Cross-links: the peerage ladder points at offices, commissions & supplies; the
// Imperial Heir origin points at the Citadel and the throne's offices.
for (const r of D.NOBILITY_RANKS) {
  const e = ENTRIES.get(`noble:${r.rank}`);
  if (!e) continue;
  const extra = [];
  if (r.rank === 0) extra.push(`Commoners reach the court through Imperial Service: run ${L(`commission:${D.IMPERIAL_COMMISSIONS[0].key}`, "Imperial Commissions")} and draw on the ${L(`supply:${D.IMPERIAL_SUPPLIES[0].key}`, "Imperial Armory")}.`);
  if (r.rank === 2) extra.push(`From this rank the ${L(`supply:${D.IMPERIAL_SUPPLIES[0].key}`, "Imperial Armory")} sends supplies by imperial courier.`);
  if (r.rank >= 4 && r.rank <= 5) extra.push(`Eligible for appointment to the ${L("office:chancellor", "Grand Chancellor")}, ${L("office:marshal", "Imperial Marshal")}, ${L("office:preceptor", "State Preceptor")} or ${L("office:censor", "Imperial Censor")} seats.`);
  if (r.rank === 6) extra.push(`The highest petitionable rank. See [[guide_throne|Claims and Conquest]] for the separate powers of the ${L("office:heir", "Imperial Heir")}.`);
  if (r.rank === 7) extra.push(`Holds the ${L("office:sovereign", "Imperial Sovereign")} office; a dynasty's ${L(`clanhall:${D.CLAN_HALLS.length - 1}`, D.CLAN_HALLS[D.CLAN_HALLS.length - 1].name)} becomes a second seat of power.`);
  e.body.push(...extra);
  e.related = [...new Set([...e.related,
    r.rank <= 2 ? `commission:${D.IMPERIAL_COMMISSIONS[0].key}` : null, r.rank >= 2 ? `supply:${D.IMPERIAL_SUPPLIES[0].key}` : null,
    r.rank >= 4 && r.rank <= 5 ? "office:chancellor" : null, r.rank === 6 ? "office:heir" : null, r.rank === 7 ? "office:sovereign" : null].filter(Boolean))];
}
{
  const heir = ENTRIES.get("bg:imperial_heir");
  if (heir) {
    const top = D.CLAN_HALLS[D.CLAN_HALLS.length - 1];
    heir.body.push(`Destined for the ${L("office:heir", "Imperial Heir")} office and, one day, the ${L("office:sovereign", "Imperial Sovereign")}'s throne. Serve through ${L(`commission:${D.IMPERIAL_COMMISSIONS[0].key}`, "Imperial Commissions")} (Imperial Blood skips the realm gate of ${L("commission:guard_dragon_vein", "Guard the Dragon Vein")}), draw ${L(`supply:${D.IMPERIAL_SUPPLIES[0].key}`, "Armory supplies")} by courier, and raise the clan seat into an ${L(`clanhall:${top.tier}`, top.name)} to cultivate Dragon Qi at home.`);
    heir.related = [...new Set([...heir.related, "office:heir", "office:sovereign", `clanhall:${top.tier}`, "commission:guard_dragon_vein", `supply:${D.IMPERIAL_SUPPLIES[0].key}`, "guide_nobility"])];
  }
}

/* ======================== 10. world & mortals ============================= */
const OCC_TOTAL = D.MORTAL_OCCUPATIONS.reduce((s, o) => s + (o.weight || 0), 0);
for (const o of D.MORTAL_OCCUPATIONS) {
  add({ id: `mortal:${o.key}`, title: o.name, cn: o.cn, category: "world", summary: `A mortal trade held by ~${Math.round((o.weight / OCC_TOTAL) * 100)}% of ordinary folk.`,
    body: [`**${o.name} (${o.cn})** is one of the ${D.MORTAL_OCCUPATIONS.length} trades of the ${L("guide_mortal_world", "mortal-majority world")} — about ${Math.round((o.weight / OCC_TOTAL) * 100)}% of rootless NPCs earn their bread this way. Mortals age, marry and die beside the immortals (${L("guide_npc_world", "the living world")}).`],
    facts: [["Share of mortals", `${Math.round((o.weight / OCC_TOTAL) * 100)}%`]], related: ["guide_mortal_world", "guide_npc_world"], tags: ["mortal", "occupation", "npc"] });
}
for (const [key, name, cn, danger, blurb] of D.REGIONS) {
  const houses = D.RIVAL_CLANS.filter(h => h.biome === key);
  const bgs = D.BACKGROUNDS.filter(b => D.BACKGROUND_PROFILES[b[0]]?.biome === key);
  const el = D.REGION_ELEMENT[key];
  add({ id: `region:${key}`, title: name, cn, category: "world", summary: blurb,
    body: [blurb, `A ${el || ""} region of the ${L("guide_world", "realm")} with danger ×${danger}.`,
      ...(houses.length ? [`Seat of ${houses.map(h => L(`house:${h.key}`, h.name)).join(", ")}.`] : []),
      ...(bgs.length ? [`Birthplace of ${bgs.map(b => L(`bg:${b[0]}`, splitCn(b[1])[0])).join(", ")}.`] : [])],
    facts: [["Danger ×", danger], ["Element", el || "—"]], related: ["guide_world", ...houses.map(h => `house:${h.key}`)], tags: ["region", "world", (el || "").toLowerCase()] });
}
for (const [key, name, cn, blurb, cult, danger, brk, price] of D.ERAS) {
  add({ id: `era:${key}`, title: name, cn, category: "world", summary: blurb,
    body: [blurb, `A ${L("guide_world", "World Era")}: cultivation ×${cult}, danger ×${danger}, breakthroughs ${pct(brk)}, market prices ×${price}. The era turns across lives and reincarnations.`],
    facts: [["Cultivation ×", cult], ["Danger ×", danger], ["Breakthrough", pct(brk)], ["Prices ×", price]], related: ["guide_world"], tags: ["era", "world"] });
}
for (const lm of D.WORLD_LANDMARKS) {
  add({ id: `landmark:${lm.key}`, title: lm.name, cn: lm.cn, category: "world", summary: lm.blurb,
    body: [lm.blurb, `A world-shaping wonder raised from ${L(`realm:${lm.minRealm}`, D.REALMS[lm.minRealm][0])} with ${lm.minArray} array mastery, ${num(lm.stones)} stones and ${lm.herbs} herbs. It adds ${lm.prospBonus} prosperity, calms ${lm.unrestReduce} unrest and yields ${lm.yearlyStones} stones a year (${L("guide_world", "World")}).`],
    facts: [["Min realm", L(`realm:${lm.minRealm}`, D.REALMS[lm.minRealm][0])], ["Array mastery", lm.minArray], ["Cost", `${num(lm.stones)} stones · ${lm.herbs} herbs`]],
    related: ["guide_world", "guide_crafting"], tags: ["landmark", "world", "wonder"] });
}
for (const species of D.SPIRIT_BEASTS) {
  const el = D.beastElement(species);
  add({ id: `beast:${slug(species)}`, title: species, cn: "灵兽", category: "world", summary: `A ${el || "neutral"} spirit beast that can be tamed and evolved.`,
    body: [`The **${species}** is a ${el || "neutral"}-aspected spirit beast found while hunting the wilds. Tamed, it fights beside you and evolves through ${[0, 1, 2, 3, 4].map(r => D.beastRankName(r)).join(" → ")}, each rank naming it anew.`,
      `Every beast is born with a trait: ${D.BEAST_TRAITS.map(t => `${t[1]} (${t[2]})`).join(", ")}. See ${L("guide_world", "the World")} and ${L("guide_grid_combat", "Tactical Combat")}.`],
    facts: [["Element", el || "—"]], related: ["guide_world", "guide_grid_combat"], tags: ["beast", "pet", (el || "").toLowerCase()] });
}

/* ===================== 11. alchemy & formations =========================== */
for (const [key, name, herbs, success, blurb] of D.PILL_RECIPES) {
  add({ id: `pill:${key}`, title: name, cn: "丹药", category: "crafting", summary: blurb,
    body: [blurb, `Refined from ${herbs} spirit herbs with a ${pct(success, false)} base success rate, improved by Soul Sense, furnace and ${L("guide_crafting", "alchemy")} skill.`],
    facts: [["Base price", herbs * 8 + 15], ["Herbs", herbs], ["Base success", pct(success, false)]], related: ["guide_crafting", "guide_treasury"], tags: ["pill", "alchemy"] });
}
for (const key of D.TALISMAN_ORDER) {
  const t = D.TALISMANS[key];
  add({ id: `talisman:${key}`, title: t.name, cn: t.cn, category: "crafting", summary: t.desc,
    body: [t.desc, `A one-use ${t.kind} talisman${t.element ? ` of ${t.element}` : ""} (power ${t.value}). Inscribe it from ${t.herbs} herbs or buy it for ${t.price} stones; it costs no qi in battle (${L("guide_crafting", "Talismans")}).`],
    facts: [["Kind", cap(t.kind)], ["Element", t.element || "—"], ["Herbs", t.herbs], ["Price", t.price]], related: ["guide_crafting", "guide_grid_combat"], tags: ["talisman", t.kind, (t.element || "").toLowerCase()] });
}
for (const a of D.BATTLE_ARRAYS) {
  add({ id: `formation:${a.key}`, title: a.name, cn: a.cn, category: "crafting", summary: a.desc,
    body: [a.desc, `A ${a.element || ""} battle formation (${a.kind}) cast in ${L("guide_grid_combat", "tactical combat")} for ${a.qiCost} qi: range ${a.range}, radius ${a.radius}, lasting ${a.duration} turns. Prepared with ${a.stones} stones and ${a.herbs} herbs.`],
    facts: [["Kind", cap(a.kind)], ["Element", a.element || "—"], ["Qi cost", a.qiCost], ["Range", a.range], ["Duration", a.duration]],
    related: ["guide_grid_combat", "guide_crafting"], tags: ["formation", "array", "battle", (a.element || "").toLowerCase()] });
}
for (const w of D.ABODE_WARDS) {
  add({ id: `formation:${w.key}`, title: w.name, cn: w.cn, category: "crafting", summary: w.blurb,
    body: [w.blurb, `A ${L("guide_abode", "Cave Abode")} ward array costing ${w.stones} stones and ${w.herbs} herbs. ${effectsText({ cultBonus: w.cultBonus, breakBonus: w.breakBonus, raidReduce: w.raidReduce })}.`],
    facts: [["Cost", `${w.stones} stones · ${w.herbs} herbs`], ["Bonuses", effectsText({ cultBonus: w.cultBonus, breakBonus: w.breakBonus, raidReduce: w.raidReduce })]],
    related: ["guide_abode", "guide_crafting"], tags: ["formation", "ward", "abode"] });
}

/* ============================== 12. sagas ================================= */
for (const [key, m] of Object.entries(ARC_META)) {
  const stages = Object.entries(m.stages || {});
  add({ id: `saga:${key}`, title: m.name, cn: m.cn, category: "sagas", summary: stages[0]?.[1] || "A multi-year storyline whose choices echo across your life.",
    body: [`**${m.name} (${m.cn})** is one of the ${L("guide_sagas", "Multi-Year Sagas")}, unfolding across several acts spaced years apart.`,
      ...stages.map(([n, t]) => `**Act ${n}:** ${t}`)],
    facts: [["Acts tracked", stages.length || "—"]], related: ["guide_sagas", "guide_legacy"], tags: ["saga", "story", key] });
}

/* ===================== 13. expeditions (Phase 6) ======================== */
// Expedition Discoveries: one guide here; each character's own finds are
// built on demand from c.worldDiscoveries (see discoveryCodexEntries below).
// They live under World & Mortals (the category list itself is fixed).
const EXPEDITION_CATEGORY = "world";
add({ id: "guide_expeditions", title: "Expedition Discoveries", cn: "行旅探索", category: EXPEDITION_CATEGORY,
  summary: "Travel is priced by terrain and movement art. Unknown hexes lie under fog until background knowledge, maps, rumors or your own feet reveal them.",
  body: [
    "Each hop is priced by the ground you enter: plains 1, forest 1.5, badlands 1.75, wetlands 2, peaks 2.5, with +1.5 inside forbidden wilderness. Roads cut the price by 40%, waterways by 30% (55% by boat), and crossing a strait to an isle costs 3 on foot or 1.2 by sea lane.",
    "From Golden Core, or with an adept grasp of a cloud-soaring or void-shifting art, you may fly: every hex costs 0.8 and danger falls. Linked teleport arrays jump any distance for 0.5. Your movement speed decides how much route cost one travel deed covers (see [[guide_world|the World]]).",
    "Each route carries a danger estimate (0–100) from terrain, region, unrest, war damage, forbidden zones and migrating herds. Dao companions, sworn kin and disciples travelling with you lower it; riding with a living caravan on a shared trade road lowers it further.",
    "You are born knowing the capital, your birthplace and its province, your clan lands and the seats your upbringing taught you. Buy provincial charts at markets, listen to teahouse rumors, scout from high ground, and every road you walk is charted.",
    "Explore a hex to uncover caves, tombs of recorded historical figures and hidden sites along the spirit veins. Gather herbs and hunt spirit beasts: yields follow terrain, vein grade, climate, rainfall and the seasonal beast migrations. Every find is preserved here.",
  ],
  facts: [["Plains / Forest / Peaks", "1 / 1.5 / 2.5"], ["Road", "×0.6"], ["Flight", "0.8 per hex"], ["Teleport jump", "0.5"]],
  related: ["guide_world"], tags: ["hexcrawl", "explore", "exploration", "fog", "map", "travel", "cave", "tomb", "hidden", "hunt", "gather", "discovery", "expedition", "route"] });

/* ========================== link parsing ================================== */
const LINK_RE = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;
const resolveId = id => ENTRIES.has(id) ? id : null;
// Split a text into plain text and link segments.
export function parseCodexText(text) {
  const out = [];
  const s = String(text ?? "");
  let last = 0;
  for (const m of s.matchAll(LINK_RE)) {
    if (m.index > last) out.push({ type: "text", text: s.slice(last, m.index) });
    const raw = m[1].trim();
    const id = resolveId(raw);
    out.push({ type: "link", raw, id, ok: !!id, label: m[2] ? m[2].trim() : (id ? ENTRIES.get(id).title : raw) });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ type: "text", text: s.slice(last) });
  return out;
}
const plain = text => parseCodexText(text).map(seg => (seg.type === "text" ? seg.text : seg.label)).join("").replace(/\*+/g, "");
function textsOf(e) {
  return [e.summary, ...(e.body || []), ...(e.tips || []), ...(e.facts || []).map(f => String(f[1]))];
}
function rawLinksOf(e) {
  const out = [];
  for (const t of textsOf(e)) for (const m of String(t ?? "").matchAll(LINK_RE)) out.push(m[1].trim());
  return out;
}

// Backlinks & search index (built once).
const BACKLINKS = new Map();
for (const id of ORDER) {
  const e = ENTRIES.get(id);
  const targets = new Set([...rawLinksOf(e), ...e.related].map(resolveId).filter(Boolean));
  targets.delete(id);
  e.links = [...targets];
  for (const t of targets) { if (!BACKLINKS.has(t)) BACKLINKS.set(t, new Set()); BACKLINKS.get(t).add(id); }
  e._title = e.title.toLowerCase();
  e._cn = e.cn || "";
  e._tags = (e.tags || []).filter(Boolean).map(t => String(t).toLowerCase());
  e._text = textsOf(e).map(plain).join(" ").toLowerCase();
}

/* ============================ public API ================================== */
export const CODEX_HOME = "home";
export const codexCount = () => ORDER.length;
export const allCodexIds = () => ORDER.slice();

// Live badges for the current character (Active / Known / Equipped / Compatibility…).
export function codexPlayerBadges(id, c) {
  if (!c || !id) return [];
  const [kind, key] = id.includes(":") ? id.split(/:(.*)/s) : ["guide", id];
  const b = (label, tone = "on") => ({ label, tone });
  const out = [];
  try {
    switch (kind) {
      case "realm": { const i = +key, r = c.realm || 0; if (c.awakened && r === i) out.push(b("Your Realm")); else if (c.awakened && r > i) out.push(b("Surpassed", "done")); break; }
      case "bodyrealm": { const i = +key, r = c.bodyRealm || 0; if (r === i) out.push(b("Your Body Realm")); else if (r > i) out.push(b("Surpassed", "done")); break; }
      case "root": if (c.awakened && c.root?.key === key) out.push(b("Your Root")); break;
      case "physique": if (c.physiqueKey === key) out.push(b("Your Physique")); break;
      case "bg": if (c.backgroundKey === key) out.push(b("Your Origin")); break;
      case "destiny": if ((c.destinies || []).includes(key)) out.push(b("Your Destiny")); break;
      case "omen": if ((c.omenIndex ?? -1) === +key) out.push(b("Your Omen")); break;
      case "synergy": if (D.evaluateBirthSynergies(c).includes(key)) out.push(b("Active")); break;
      case "star": if (c.natalConstellation === key) out.push(b("Your Natal Star")); break;
      case "grade": if (D.computeBirthGrade(c).key === key) out.push(b("Your Fate Grade")); break;
      case "method": {
        if (c.activeMethod === key) out.push(b("Active"));
        else if ((c.cultivationMethods || []).includes(key)) out.push(b("Known", "done"));
        if (c.awakened) { const comp = E.methodCompatibility(c, key); out.push(b(`${comp.label} ×${comp.mult}`, comp.usable ? (comp.mult >= 1.18 ? "good" : comp.mult >= 1 ? "on" : "warn") : "bad")); }
        break;
      }
      case "tech": {
        if ((c.techniques || []).includes(key)) out.push(b("Known", "done"));
        const req = D.TECH_WEAPON_REQ[key];
        if (req) { const have = E.equippedWeaponType(c); out.push(have === req ? b(`${D.WEAPON_TYPES[req].name} in hand`, "good") : b(`Needs a ${D.WEAPON_TYPES[req].name}`, "warn")); }
        break;
      }
      case "move": if ((c.movementArts || []).includes(key)) out.push(b("Known", "done")); break;
      case "artifact": {
        if (Object.values(c.equipment || {}).includes(key)) out.push(b("Equipped"));
        else if ((c.artifacts || []).includes(key)) out.push(b("Owned", "done"));
        break;
      }
      case "sect": if (c.sectKey === key) out.push(b("Your Sect")); break;
      case "dao": if ((c.daos || []).includes(key)) out.push(b("Comprehended", "done")); break;
      case "clanrank": if (c.clan && (c.clan.memberRank || 0) === +key) out.push(b("Your Clan Rank")); break;
      case "noble": if (c.nobility && (c.nobility.rank || 0) === +key) out.push(b("Your Title")); break;
      case "region": if (c.region === key) out.push(b("You are here")); break;
      case "era": if (c.era === key) out.push(b("Current Era")); break;
      case "bloodline": if (c.bloodline?.key === key) out.push(b("Your Bloodline")); break;
      case "flame": if (c.flame === key) out.push(b("Tamed")); break;
      case "insect": if ((c.spiritInsects || []).some(i => i.key === key)) out.push(b("In your swarm")); break;
      case "beast": if (c.beast && slug(c.beast.species || c.beast.base || "") === key) out.push(b("Your companion")); break;
      case "clanhall": if (c.clan && (c.clan.hallTier || 0) === +key) out.push(b("Current Hall")); else if (c.clan && (c.clan.hallTier || 0) > +key) out.push(b("Surpassed", "done")); break;
      case "office": {
        const held = c.courtOffice === key || (key === "sovereign" && c.nobility?.rank === 7) || (key === "preceptor" && !!c.statePreceptor);
        if (held) out.push(b("Held by You"));
        break;
      }
      case "commission": {
        const st = E.imperialCommissionStatus ? E.imperialCommissionStatus(c, key) : null;
        if (st) out.push(st.ok ? b("Available", "good") : b("Locked", "warn"));
        break;
      }
      case "supply": if ((c.nobility?.courtFavor ?? -1) >= (D.IMPERIAL_SUPPLY_BY_KEY[key]?.cost ?? Infinity)) out.push(b("Affordable", "good")); break;
      case "pill": if (D.PILL_BY_KEY[key]) out.push(b("Market · " + E.pricePill(c, key) + " stones")); break;
      case "guide":
        if (key === "guide_expeditions" && c.world?.locations?.length) {
          const st = Hx.explorationStats(c);
          out.push(b(`${st.known}/${st.total} hexes charted`), b(`${st.discoveries} discover${st.discoveries === 1 ? "y" : "ies"}`, st.discoveries ? "done" : "on"));
        } else if (key === "guide_world" && c.world?.atlas) {
          const a = c.world.atlas;
          out.push(b(c.world.locations.length + " hexes"), b("Seed " + a.seed), b("Year " + (a.years + (c.world.year || 0))));
        } else if (key === "guide_kin_unions" && E.hasDragonConcord(c)) {
          out.push(b(D.DYNASTIC_TRAIT.name + " · −80% risk", "good"));
        } else if (key === "guide_martial") {
          const s = E.martialStats(c);
          out.push(b("Strength " + s.strength), b("Agility " + s.agility), b("Endurance " + s.endurance));
        } else if (key === "guide_treasury" && c.world?.empire) {
          out.push(b("Treasury · " + num(c.world.empire.treasury)), b("Target · " + num(E.imperialReserveTarget(c))));
        } else if (key === "guide_nobility") {
          const n = c.nobility || {};
          if (n.rank === 7) out.push(b("Sitting Sovereign"));
          else if (n.rank >= 1) out.push(b(`Peerage · ${E.peerName(n.rank, c) || n.rank}`));
          if (n.courtService && n.rank !== 7) out.push(b("Imperial Retainer", "done"));
          if (c.courtOffice && c.courtOffice !== "sovereign") out.push(b(E.COURT_OFFICES?.[c.courtOffice] || "Court Office", "good"));
        } else if (key === "guide_romance") {
          const o = D.ORIENTATIONS.find(x => x.key === E.normalizeOrientation(c.orientation));
          if (o) out.push(b(`Preference · ${o.name}`));
          const lovers = (c.relationships || []).filter(x => x.alive && E.isCompanion(x));
          if (lovers.length) out.push(b(`${lovers.length} Dao Companion${lovers.length > 1 ? "s" : ""}`, "done"));
        }
        break;
      case "discovery": {
        const d = (c.worldDiscoveries || []).find(x => `discovery:${slug(x.id)}` === id);
        if (d) {
          out.push(b("Discovered", "done"), b(`Age ${d.age ?? "?"}`));
          if (d.times > 1) out.push(b(`Visited ×${d.times}`));
          if (d.locId === c.location) out.push(b("You are here", "good"));
        }
        break;
      }
      case "saga": { const st = c.arcs?.[key]?.stage; if (st === 99) out.push(b("Resolved", "done")); else if (st > 0) out.push(b(`Act ${st} active`)); break; }
      default: break;
    }
  } catch (err) { /* badges are decorative — never break the page */ }
  return out;
}

/* Phase 6: a character's expedition discoveries as Codex entries
 * (id "discovery:<slug>"), built from c.worldDiscoveries on demand. */
export function discoveryCodexEntry(c, d) {
  if (!d?.id) return null;
  const kindLabel = Hx.DISCOVERY_KIND_LABEL[d.kind] || "Discovery";
  const r = d.reward || {};
  const reward = [r.stones && `${r.stones} stones`, r.herbs && `${r.herbs} herbs`, r.insight && `${r.insight} insight`, r.qi && `${r.qi} qi`].filter(Boolean).join(", ");
  const body = [d.text || `${d.name} at ${d.locName}.`];
  if (d.figure && d.kind === "tomb") body.push(`The tomb is linked to **${d.figure}**${d.tombId ? ", whose burial the chronicles record" : ""}.`);
  if (d.blessedName) body.push(`It lies within the blessed land **${d.blessedName}**.`);
  if (d.secretRealmName) body.push(`The entrance to the secret realm **${d.secretRealmName}** is close by.`);
  if (d.herd) body.push(`The ${d.herd} migrate through these grounds.`);
  body.push(`See ${L("guide_expeditions", "Expedition Discoveries")}.`);
  const e = {
    id: `discovery:${slug(d.id)}`, kind: "discovery", kindLabel: KIND_LABEL.discovery, category: EXPEDITION_CATEGORY,
    title: d.name || kindLabel, cn: d.cn || "", summary: `${kindLabel} at ${d.locName || "an unnamed hex"}.`, body,
    facts: [["Kind", kindLabel], ["Where", d.locName || "—"], ["Element", d.element || "—"], ["Found", `age ${d.age ?? "?"} · year ${d.year ?? "?"}`],
      ...(d.times > 1 ? [["Visits", d.times]] : []), ...(reward ? [["Yield", reward]] : []), ...(d.figure && d.kind === "tomb" ? [["Interred", d.figure]] : [])],
    tips: [], related: ["guide_expeditions"], tags: ["discovery", "expedition", d.kind, String(d.element || "").toLowerCase(), slug(d.locName || "")].filter(Boolean),
    links: ["guide_expeditions"], discovery: d,
  };
  e._title = e.title.toLowerCase();
  e._cn = e.cn;
  e._tags = e.tags.map(t => String(t).toLowerCase());
  e._text = [e.summary, ...e.body, ...e.facts.map(f => String(f[1]))].map(plain).join(" ").toLowerCase();
  return e;
}
export function discoveryCodexEntries(c) {
  return (c?.worldDiscoveries || []).map(d => discoveryCodexEntry(c, d)).filter(Boolean);
}
const discoveryById = (c, id) => discoveryCodexEntries(c).find(e => e.id === id) || null;

// One entry by id. With a character, adds live badges (and resolves their discoveries).
export function getCodexEntry(id, c = null) {
  if (c && typeof id === "string" && id.startsWith("discovery:")) {
    const d = discoveryById(c, id);
    return d ? { ...d, badges: codexPlayerBadges(id, c) } : null;
  }
  const rid = resolveId(id);
  if (!rid) return null;
  const e = ENTRIES.get(rid);
  if (!c) return e;
  const extra = rid === "guide_expeditions" ? discoveryCodexEntries(c).map(x => x.id) : [];
  return { ...e, related: extra.length ? [...e.related, ...extra] : e.related, badges: codexPlayerBadges(rid, c) };
}
export function listCodexCategories(c = null) {
  const extra = c ? discoveryCodexEntries(c).length : 0;
  return CODEX_CATEGORIES.map(cat => ({ ...cat,
    count: ORDER.reduce((n, id) => n + (ENTRIES.get(id).category === cat.id ? 1 : 0), 0) + (cat.id === EXPEDITION_CATEGORY ? extra : 0) }));
}
// Entries of a category: guides first, then grouped by kind in natural order.
export function entriesInCategory(catId, c = null) {
  const list = ORDER.map(id => ENTRIES.get(id)).filter(e => e.category === catId);
  if (c && catId === EXPEDITION_CATEGORY) list.push(...discoveryCodexEntries(c));
  const kinds = [...new Set(list.map(e => e.kind))];
  kinds.sort((a, b) => (a === "guide" ? -1 : b === "guide" ? 1 : 0));
  return kinds.flatMap(k => list.filter(e => e.kind === k));
}
// Instant search across titles (EN), Chinese names, tags and article text
// (and, given a character, their expedition discoveries).
export function searchCodex(q, limit = 60, c = null) {
  const query = String(q || "").trim().toLowerCase();
  if (!query) return [];
  const terms = query.split(/\s+/).filter(Boolean);
  const scored = [];
  const pool = c ? [...ORDER.map(id => ENTRIES.get(id)), ...discoveryCodexEntries(c)] : ORDER.map(id => ENTRIES.get(id));
  for (const e of pool) {
    const id = e.id;
    let score = 0, all = true;
    for (const t of terms) {
      let s = 0;
      if (e._title === t) s += 120;
      else if (e._title.startsWith(t)) s += 70;
      else if (e._title.includes(t)) s += 45;
      if (e._cn && e._cn.includes(t)) s += 60;
      if (id.toLowerCase() === t || id.toLowerCase().endsWith(`:${t}`)) s += 50;
      if (e._tags.includes(t)) s += 25;
      else if (e._tags.some(x => x.startsWith(t))) s += 12;
      if (e.kindLabel.toLowerCase().includes(t)) s += 8;
      if (e._text.includes(t)) s += 6;
      if (!s) { all = false; break; }
      score += s;
    }
    if (all && score) scored.push([score + (e.kind === "guide" ? 3 : 0), e]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
  return scored.slice(0, limit).map(x => x[1]);
}
// "Referenced By": every entry that links to this one (body, facts, tips or related).
export function codexBacklinks(id) {
  const rid = resolveId(id);
  if (!rid) return [];
  return [...(BACKLINKS.get(rid) || [])].map(x => ENTRIES.get(x)).sort((a, b) => (a.kind === "guide" ? -1 : 0) - (b.kind === "guide" ? -1 : 0) || a.title.localeCompare(b.title));
}
export function codexIdForGlossary(key) {
  const id = GLOSSARY_TO_CODEX[key];
  return id ? resolveId(id) : null;
}
// Every link (inline or related) that fails to resolve. [] means a clean wiki.
export function validateCodexLinks() {
  const broken = [];
  for (const id of ORDER) {
    const e = ENTRIES.get(id);
    for (const raw of rawLinksOf(e)) if (!resolveId(raw)) broken.push({ from: id, to: raw, where: "inline" });
    for (const raw of e.related) if (!resolveId(raw)) broken.push({ from: id, to: raw, where: "related" });
  }
  for (const [k, raw] of Object.entries(GLOSSARY_TO_CODEX)) if (!resolveId(raw)) broken.push({ from: `glossary:${k}`, to: raw, where: "glossary" });
  return broken;
}
// A small, stable "featured" set for the Codex home page.
export function featuredCodexIds() {
  return ["guide_cultivation", "guide_birth", "guide_methods", "guide_realms", "guide_techniques", "guide_nobility"].filter(id => ENTRIES.has(id));
}
