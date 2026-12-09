/* Cross-workstream integration tests for the playtest remediation.
 *
 * Each workstream has its own suite (tests/test_ws_*.mjs). This file checks the
 * seams between them: one imperial-heir life replayed end to end through
 * chargen, awakening, childhood events, family support, accession, the court and
 * NPC simulation, then saved and reloaded. It also covers ordinary backgrounds.
 *
 * Run with:  node tests/test_integration.mjs
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as Ev from "../web/events.js";
import * as Codex from "../web/codex.js";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message}\n${e.stack.split("\n").slice(1, 4).join("\n")}`); }
}
const kinOf = (c, kin) => c.relationships.find(n => n.kin === kin && n.alive);
const ROMANCE = /partner|court(ship)?\b|romance|flirt|marr|dao companion|seduce|wine|drink/i;
const reload = c => { const back = JSON.parse(JSON.stringify(c)); E.migrateSave(back, new E.RNG(1)); return back; };

console.log("Playtest remediation — integration\n");

test("an imperial heir's childhood: devout methods, child-safe banquet, contextual family support", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const c = L.bornCharacter(new E.RNG(seed), "Silver Test", seed % 2 ? "male" : "female", { backgroundKey: "imperial_heir" });
    E.ensureCultivationMethods(c);
    for (const key of c.cultivationMethods || [])
      assert(!D.methodIsDevilPath(key) || E.isDevilAligned(c), `seed ${seed}: a virtuous imperial house teaches no devil-path art (${key})`);
    // Age six at a banquet: no romantic option is offered, and something else is.
    c.age = 6;
    const banquet = Ev.EVENTS.find(e => e.id === "grand_banquet");
    const shown = Ev.visibleChoices(c, banquet);
    assert(shown.length > 0, "a six-year-old heir still has things to do at the banquet");
    for (const ch of shown) assert(!ROMANCE.test(ch.label), `child sees no romantic choice: "${ch.label}"`);
    // Age ten: asking each parent for resources is answered in context, never with the generic brush-off.
    c.age = 10;
    for (const kin of ["Father", "Mother"]) {
      const p = kinOf(c, kin);
      if (!p) continue;
      const msg = L.askFamilySupport(c, p, new E.RNG(seed * 7)).join(" ");
      assert(!/refuses to coddle you/.test(msg), `seed ${seed}: no generic refusal from the ${kin}`);
      assert(msg.includes(p.name), `the ${kin}'s answer names them: ${msg}`);
    }
  }
});

test("accession: one sovereign, a dynastic heir, consistent titles in every reader, and survives save/load", () => {
  for (const seed of [11, 222, 3333, 4444, 777]) {
    const c = L.bornCharacter(new E.RNG(seed), "Silver Test", "male", { backgroundKey: "imperial_heir" });
    const father = kinOf(c, "Father"), mother = kinOf(c, "Mother");
    Object.assign(c, { age: 25, realm: 6, awakened: true, location: E.getImperialCapital(c).id });
    Object.assign(c.nobility, { courtFavor: 200, mandate: 100 });
    assert(E.claimDragonThrone(c).ok, "the heir claims the throne");
    for (const who of [c, reload(c)]) {
      const f = who === c ? father : kinOf(who, "Father");
      const m = who === c ? mother : kinOf(who, "Mother");
      assert(E.getSittingSovereign(who).isPlayer, "the player is the sitting sovereign");
      assert(!E.uniquePeople([...who.relationships, ...who.world.npcs]).some(n => n.alive && n.nobilityRank === 7), "no NPC is still sovereign");
      if (f) {
        assert(E.resolveTitle(who, f) === E.RETIRED_SOVEREIGN_TITLE, `father reads as retired: ${E.resolveTitle(who, f)}`);
        assert(!/Imperial Sovereign/.test(L.familyWho(who, f)), `family text drops the stale title: ${L.familyWho(who, f)}`);
        assert(E.displayOccupation(who, f) !== "the Imperial Sovereign", "People occupation line is not stale");
      }
      if (m) assert(/Dowager/.test(E.resolveTitle(who, m) || ""), `mother is a dowager: ${E.resolveTitle(who, m)}`);
      const heirKey = who.world.empire.offices.heir;
      if (heirKey != null) {
        const heir = E.imperialPersonByKey(who, heirKey);
        assert(E.imperialHeirCandidates(who).some(x => E.sameNpc(x.person, heir) || x.person === heir), "the heir is in the dynastic line");
      }
    }
    // The sovereign can actually govern: dismiss a minister and appoint someone else.
    const held = ["chancellor", "marshal", "censor"].find(o => c.world.empire.offices[o] != null);
    if (held) {
      const out = E.dismissCourtOffice(c, held);
      assert(out.ok && c.world.empire.offices[held] == null, `dismissing the ${held} leaves the seat vacant`);
    }
  }
});

test("befriending a senior never binds a master; NPC worlds stay inside their realm ceilings", () => {
  const c = L.bornCharacter(new E.RNG(99), "Plain Test", "female", { backgroundKey: "peasant" });
  const rng = new E.RNG(98);
  for (let y = 0; y < 50 && c.alive; y++) {
    L.ageUp(c, rng);
    if (c.discipleOffer) E.declineDiscipleship(c);
  }
  const masters = c.relationships.filter(n => n.alive && n.role === "master");
  assert(masters.length === 0, `a player who declines every offer has no master (${masters.map(m => m.name).join(", ")})`);
  for (const npc of c.world?.npcs || []) {
    if (!npc.alive || npc.realm == null) continue;
    const info = E.npcCeilingInfo(npc);
    const lift = info.exceptions.reduce((a, r) => a + (r.levels || r.amount || 0), 0);
    assert(npc.realm <= E.npcRealmCap(npc), `${npc.name} realm ${npc.realm} within ceiling ${E.npcRealmCap(npc)} (+${lift} recorded)`);
    const slack = (npc.realm || 0) === 0 ? 5 : 0;   // a mortal's natural span varies a few years either side
    assert(npc.maxAge == null || npc.maxAge <= E.npcLifespan(npc) + slack, `${npc.name} lifespan derives from realm (${npc.maxAge} vs ${E.npcLifespan(npc)})`);
  }
});

test("creation: changing the physique does not reroll other attributes; roots never touch Constitution", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const fateSeed = seed * 7919;
    const born = o => L.bornCharacter(new E.RNG(fateSeed), "Same Soul", "male", { fateSeed, backgroundKey: "imperial_heir", ...o });
    const a = born({ physiqueKey: "ordinary", rootKey: "triple" });
    const b = born({ physiqueKey: "jade_dragon", rootKey: "triple" });
    const g = born({ physiqueKey: "immortal", rootKey: "triple" });
    for (const k of ["comprehension", "charm"]) assert(a[k] === b[k] && a[k] === g[k], `physique leaves ${k} alone`);
    assert(g.constitution >= b.constitution && b.soul >= g.soul, "Golden Body leads on body, Jade Dragon on soul");
    assert(E.physiqueQiMult(b) > E.physiqueQiMult(g), "Jade Dragon leads on qi");
    const r2 = born({ physiqueKey: "immortal", rootKey: "heavenly_jade" });
    assert(g.constitution === r2.constitution, "the root does not change Constitution");
  }
});

test("Codex documents the court as implemented: household seats, dynastic heir, appointable offices", () => {
  for (const key of Object.keys(E.ROYAL_HOUSEHOLD)) assert(Codex.getCodexEntry(`household:${key}`), `household:${key} has an entry`);
  const heirText = JSON.stringify(Codex.getCodexEntry("office:heir"));
  assert(/reigning house/.test(heirText) && !/of the court\. When the throne/.test(heirText), "the heir entry states dynastic eligibility");
  for (const [k, info] of Object.entries(E.COURT_OFFICE_INFO)) {
    const txt = JSON.stringify(Codex.getCodexEntry(`office:${k}`));
    assert(info.kind !== "appointed" || /dismiss/.test(txt), `office:${k} explains appointment and dismissal`);
    assert(!info.minRealm || txt.includes(D.REALMS[info.minRealm][0]), `office:${k} shows its minimum realm from data`);
  }
});

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
