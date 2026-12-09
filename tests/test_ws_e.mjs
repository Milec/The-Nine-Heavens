/* Workstream E regression tests — Codex mechanical transparency and
 * rarity-scaled Spiritual Root Awakening.
 *
 * Run with:  node tests/test_ws_e.mjs
 */
import { readFileSync } from "node:fs";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as Codex from "../web/codex.js";

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error("Assertion failed: " + (msg || ""));
}
function test(name, fn) {
  fn();
  passed += 1;
  console.log("  ✓ " + name);
}
const fact = (entry, label) => (entry.facts.find(f => f[0] === label) || [])[1];
const entryText = e => [e.summary, ...e.body, ...e.facts.map(f => `${f[0]} ${f[1]}`)].join("\n");

/* --------------------------- codex coverage ------------------------------ */
function testEveryBirthTraitHasCodexEntry() {
  const ids = [
    ...D.ROOT_CATALOG.map(r => `root:${r[0]}`),
    ...D.PHYSIQUES.map(p => `physique:${p[0]}`),
    ...D.BLOODLINES.map(b => `bloodline:${b.key}`),
    ...D.BIRTH_DESTINIES.map(d => `destiny:${d.key}`),
    ...D.BACKGROUNDS.map(b => `bg:${b[0]}`),
    ...D.BIRTH_OMENS.map((_, i) => `omen:${i}`),
    ...D.CONSTELLATIONS.map(s => `star:${s.key}`),
    ...D.BIRTH_SYNERGIES.map(s => `synergy:${s.key}`),
  ];
  const missing = ids.filter(id => !Codex.getCodexEntry(id));
  assert(!missing.length, `codex entries missing: ${missing.join(", ")}`);
  assert(Codex.validateCodexLinks().length === 0, "codex has no broken links");
}

/* ------------------- codex numbers match the data ------------------------ */
function testRootEntriesMatchData() {
  const total = D.ROOT_TYPES.reduce((s, r) => s + r[4], 0);
  for (const [key, , mult, comp, weight] of D.ROOT_CATALOG) {
    const e = Codex.getCodexEntry(`root:${key}`);
    const mx = Codex.codexRootMechanics(key);
    // Multiplier and its roll range come from ROOT_TYPES × engine ROOT_MULT_ROLL.
    assert(mx.mult === mult, `${key} base multiplier`);
    assert(String(fact(e, "Cultivation ×")).startsWith(`×${mult}`), `${key} codex multiplier fact shows ×${mult}`);
    if (weight) {
      const lo = Math.round(mult * E.ROOT_MULT_ROLL[0] * 1000) / 1000, hi = Math.round(mult * E.ROOT_MULT_ROLL[1] * 1000) / 1000;
      assert(fact(e, "Cultivation ×").includes(`×${lo}–×${hi}`), `${key} multiplier roll range ${lo}–${hi}`);
    }
    assert(fact(e, "Comprehension") === `${comp >= 0 ? "+" : ""}${comp}`, `${key} comprehension fact`);
    // Rarity is the generator's actual weight share.
    if (weight) {
      const p = weight / total;
      assert(Math.abs(mx.chance - p) < 1e-12, `${key} chance ${mx.chance} == ${p}`);
      assert(fact(e, "Odds") === `~1 in ${Math.round(1 / p).toLocaleString("en-US")}`, `${key} odds fact`);
      const band = D.rootRarity(key).band;
      assert(fact(e, "Rarity").startsWith(band.label), `${key} rarity band ${band.label}`);
    }
    // Realm potential is read through npcRealmCap (never a duplicated table).
    const cap = E.npcRealmCap({ geno: { rootKey: key } });
    assert(mx.npcRealmCap === cap, `${key} NPC realm cap`);
    assert(String(fact(e, "Realm potential (NPC)")).startsWith(D.REALMS[cap][0]), `${key} NPC realm potential names ${D.REALMS[cap][0]}`);
    assert(fact(e, "Realm potential (you)"), `${key} shows the player's realm potential`);
    // Elements: every element the generator can give appears in the entry.
    const rng = new E.RNG(7);
    for (let i = 0; i < 12; i++) {
      const c = E.generateCharacter(rng, "Probe", { rootKey: key === "true_five" ? "heavenly" : key });
      if (key === "true_five") break;
      for (const el of c.root.elements) assert(fact(e, "Elements").includes(el), `${key} elements fact lists ${el}`);
    }
  }
}

function testHeavenlyJadeEntry() {
  const e = Codex.getCodexEntry("root:heavenly_jade");
  const row = D.ROOT_TYPES.find(r => r[0] === "heavenly_jade");
  const text = entryText(e);
  assert(fact(e, "Cultivation ×").startsWith(`×${row[2]}`), "jade multiplier shown");
  for (const el of D.HEAVENLY_JADE_ELEMENTS) assert(fact(e, "Elements").includes(el), `jade lists element ${el}`);
  assert(/Light \(\+15 pts attunement\)/.test(fact(e, "Elements")), "jade Light attunement comes from ROOT_EFFECTS");
  assert(D.ROOT_EFFECTS.heavenly_jade.lightAttunement === 0.15, "Light attunement data unchanged");
  assert(fact(e, "Odds") === "~1 in 500,000" && fact(e, "Rarity").startsWith("Once in Ten Thousand Years"), "jade rarity is myth-tier, 1 in 500,000");
  assert(fact(e, "Realm potential (NPC)").startsWith(D.REALMS[E.npcRealmCap({ geno: { rootKey: "heavenly_jade" } })][0]), "jade NPC realm potential");
  assert(/46 \/ 46|(\d+) \/ \1/.test(fact(e, "Method compatibility")), "jade can circulate every method");
  assert(/Dao insight/.test(fact(e, "Passive")) && /starting Karma/.test(fact(e, "Passive")), "jade passive lists its effects");
  assert(!/once in a generation/i.test(text), "jade entry never says 'once in a generation'");
  assert(!/once in a generation/i.test(row[5]), "jade blurb never says 'once in a generation'");
  // Searching finds it.
  assert(Codex.searchCodex("heavenly jade")[0]?.id === "root:heavenly_jade", "search finds the Heavenly Jade Root first");
  // The Spiritual Roots guide tabulates generated odds — no stale hand-written percentages.
  const guide = entryText(Codex.getCodexEntry("guide_roots"));
  assert(guide.includes("[[root:heavenly_jade|Heavenly Jade Root]] — ×5, Once in Ten Thousand Years: 0.0002% (about 1 in 500,000)"), "roots guide lists the jade odds");
  assert(!/0\.35%|once-in-a-millennium/.test(guide), "roots guide drops the stale Chaos odds");
}

// Hand-written rarity phrases in root blurbs must agree with the generator's odds.
function testRootBlurbRarityMatchesBand() {
  const phrases = { generation: /generation/i, era: /century/i, myth: /ten thousand years/i };
  for (const [key, , , , weight, blurb] of D.ROOT_TYPES) {
    if (!weight) continue;
    const band = D.rootRarity(key).band.key;
    for (const [bk, re] of Object.entries(phrases)) {
      if (bk !== band && re.test(blurb)) throw new Error(`Assertion failed: ${key} (${band}) blurb uses ${bk}-tier rarity wording: ${blurb}`);
    }
    if (band === "myth") assert(phrases.myth.test(blurb), `${key} myth-tier blurb says so`);
  }
}

function testPhysiqueBloodlineDestinyFacts() {
  const total = D.PHYSIQUES.reduce((s, p) => s + p[7], 0);
  for (const [key, , , bodyM, qiM, soulM, , weight] of D.PHYSIQUES) {
    const e = Codex.getCodexEntry(`physique:${key}`);
    assert(fact(e, "Qi ×") === qiM && fact(e, "Constitution ×") === bodyM && fact(e, "Soul Sense ×") === soulM, `${key} multipliers`);
    assert(fact(e, "Roll chance") === `${((weight / total) * 100).toFixed(2)}% (${weight} / ${total})`, `${key} roll chance`);
  }
  for (const b of D.BLOODLINES) {
    const e = Codex.getCodexEntry(`bloodline:${b.key}`);
    const lift = E.npcRealmCap({ geno: { rootKey: "triple", bloodlineKey: b.key } }) - E.npcRealmCap({ geno: { rootKey: "triple" } });
    assert(fact(e, "NPC realm ceiling") === `+${lift}`, `${b.key} realm ceiling lift`);
    assert(fact(e, "HP / rank"), `${b.key} HP per rank`);
  }
  const dTotal = D.BIRTH_DESTINIES.reduce((s, d) => s + d.weight, 0);
  for (const d of D.BIRTH_DESTINIES) {
    assert(fact(Codex.getCodexEntry(`destiny:${d.key}`), "Draw weight").startsWith(`${d.weight} / ${dTotal}`), `${d.key} draw weight`);
  }
}

/* ------------------------ rarity-scaled awakening ------------------------ */
function awaken(rootKey, seed = 11, opts = {}) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Awaken " + rootKey, null, { rootKey, backgroundKey: opts.backgroundKey || "peasant" });
  c.world.npcs = [];
  c.age = D.AWAKENING_AGE - 1; c.awakened = false;
  const before = {
    rep: c.reputation, clan: E.ensureClan(c).standing,
    father: c.relationships.find(n => n.kin === "Father")?.affinity,
    favor: c.nobility?.courtFavor || 0,
  };
  if (opts.prep) opts.prep(c);
  const fx = { rep: c.reputation, clan: E.ensureClan(c).standing, favor: c.nobility?.courtFavor || 0 };
  // Isolate the awakening's own effects: replay just that milestone.
  const res = L.ageUp(c, rng);
  const ev = res.events.find(x => x.id === "awakening");
  assert(ev, `${rootKey}: awakening fires`);
  return { c, text: ev.text.join("\n"), before, fx };
}

function testAwakeningScalesWithRarity() {
  const jade = awaken("heavenly_jade");
  const dual = awaken("dual");
  const heav = awaken("heavenly");
  const sword = awaken("swordroot");
  const voidr = awaken("voidroot");
  assert(jade.text !== dual.text, "jade awakening differs from a common root's");
  assert(!/once in a generation/i.test(jade.text), "jade awakening never says 'once in a generation'");
  assert(/ten thousand years/i.test(jade.text), "jade awakening names its myth-tier rarity");
  assert(/Light/.test(jade.text), "jade awakening shows its Light portent");
  assert(/once in a generation/i.test(sword.text), "a 1-in-10,000 root is 'once in a generation'");
  assert(/century/i.test(voidr.text), "a 1-in-33,333 root is 'once in a century'");
  assert(!/once in a generation/i.test(heav.text), "a 1-in-186 root is not overstated as once in a generation");
  assert(jade.text.length > dual.text.length, "jade awakening narration exceeds the common one");
  // Reactions scale monotonically with the rarity band.
  const bands = ["prodigy", "generation", "era", "myth"].map(k => L.AWAKEN_BY_BAND[k]);
  for (const field of ["happy", "fame", "kin", "clan", "court"]) {
    for (let i = 1; i < bands.length; i++) assert(bands[i][field] >= bands[i - 1][field], `${field} never shrinks as rarity rises`);
  }
  assert(bands[3].fame > bands[1].fame && bands[3].clan > bands[1].clan, "myth reactions exceed generation reactions");
  // Applied reactions: fame and clan standing grow with rarity.
  const gain = r => ({ rep: r.c.reputation - r.fx.rep, clan: E.ensureClan(r.c).standing - r.fx.clan });
  const gJ = gain(jade), gS = gain(sword), gH = gain(heav);
  assert(gJ.rep > gS.rep && gS.rep > gH.rep, `fame gain scales: jade ${gJ.rep} > sword ${gS.rep} > heavenly ${gH.rep}`);
  assert(gJ.clan > gS.clan && gS.clan > gH.clan, `clan standing gain scales: jade ${gJ.clan} > sword ${gS.clan} > heavenly ${gH.clan}`);
  // Sect recruiters arrive for generation-tier roots and above, through the existing token pipeline.
  assert(jade.c._scouted && jade.c._scoutedSect && D.SECT_BY_KEY[jade.c._scoutedSect], "a sect envoy recruits the jade child");
  assert(jade.c.inventory.includes("Jade Recommendation Token"), "the envoy leaves a recommendation token");
  assert(D.SECT_BY_KEY[jade.c._scoutedSect][5] <= 1, "the recruiting sect admits at Body Tempering");
  assert(!L.AWAKEN_BY_BAND.prodigy.recruit && L.AWAKEN_BY_BAND.generation.recruit, "recruiters start at generation tier");
  // Imperial court favour only for characters already in the peerage.
  const royal = awaken("heavenly_jade", 12, { backgroundKey: "royal" });
  if (royal.c.nobility && (royal.c.nobility.rank || 0) >= 1) {
    assert(royal.text.includes(`+${L.AWAKEN_BY_BAND.myth.court} court favour`), "the court honours a myth-tier royal awakening");
  }
}

function testChildAwakeningNamesRarity() {
  const rng = new E.RNG(3);
  const c = L.bornCharacter(rng, "Parent", null, { rootKey: "dual" });
  c.age = 40;
  const geno = { ...E.rollGenome(rng), rootKey: "heavenly_jade" };
  const kid = { name: "Jade Kid", kin: "Son", role: "family", born: c.age - 6, alive: true, geno, realm: 0, stage: 0, affinity: 10 };
  c.relationships.push(kid);
  const lines = L.awakenChild(c, kid, rng).join("\n");
  assert(/ten thousand years/.test(lines), "a myth-tier child's awakening names its rarity");
}

/* ----------------------------- UI linkage -------------------------------- */
function testSheetLinksToSpecificCodexEntries() {
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(/function showTip\(key, codexId = null\)/.test(ui), "showTip accepts a specific codex id");
  assert(/"root", c\.awakened \? `root:\$\{c\.root\.key\}`/.test(ui), "sheet root row links to your root's codex entry");
  assert(/×\$\{c\.root\.multiplier\} cultivation/.test(ui), "sheet shows your root's cultivation multiplier");
  assert(/"physique", `physique:\$\{c\.physiqueKey\}`/.test(ui), "sheet physique row links to its codex entry");
  assert(/`bloodline:\$\{bl\.key\}`/.test(ui), "sheet bloodline row links to its codex entry");
  const css = readFileSync(new URL("../web/style.css", import.meta.url), "utf8");
  assert(/\.codex-facts dd \{[^}]*overflow-wrap: anywhere/.test(css), "long codex fact values wrap");
  assert(/t\.id = "tip"; document\.body\.appendChild\(t\)/.test(ui), "tips live on <body>, above the overlay, so their Codex link is reachable from the sheet");
}

try {
  console.log("Workstream E — Codex transparency & rarity-scaled awakening");
  test("every root, physique, bloodline, destiny, origin, omen, star & resonance has a codex entry", testEveryBirthTraitHasCodexEntry);
  test("root codex numbers (multiplier, roll range, rarity, realm potential, elements) match the generator", testRootEntriesMatchData);
  test("Heavenly Jade Root entry shows multiplier, all elements, myth rarity, realm potential & passives", testHeavenlyJadeEntry);
  test("root blurbs' rarity wording agrees with actual roll odds", testRootBlurbRarityMatchesBand);
  test("physique, bloodline and destiny facts are generated from data", testPhysiqueBloodlineDestinyFacts);
  test("awakening narration and reactions scale with actual root rarity", testAwakeningScalesWithRarity);
  test("a child's awakening names an extraordinary root's rarity", testChildAwakeningNamesRarity);
  test("character sheet links birth traits to their own codex entries", testSheetLinksToSpecificCodexEntries);
  console.log(`\nAll ${passed} workstream-E tests passed.`);
} catch (err) {
  console.error("\n✗ " + err.message);
  console.error(err.stack);
  process.exit(1);
}
