/* Sect campaigns, imperial suppression, eradication and regional order.
 *
 * Run with:  node tests/test_sect_war.mjs
 */
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";
import * as W from "../web/world.js";
import { readFileSync } from "node:fs";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}: ${e.message}\n${e.stack.split("\n").slice(1, 4).join("\n")}`); }
}
const stub = (value = 0.001) => ({ random: () => value, randint: a => a, uniform: a => a, choice: arr => arr[0], sample: (arr, n) => arr.slice(0, n), choices: arr => arr[0] });
const reload = c => { const back = JSON.parse(JSON.stringify(c)); E.migrateSave(back, new E.RNG(1)); return back; };

function rogue(seed = 101, realm = 7) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Lone Blade", "male", {});
  E.ensurePopulation(c, rng);
  Object.assign(c, { age: 40, realm, stage: 5, awakened: true });
  return { c, rng };
}
function sovereign(seed = 777) {
  const rng = new E.RNG(seed);
  const c = L.bornCharacter(rng, "Yin Ming", "male", { backgroundKey: "imperial_heir" });
  Object.assign(c, { age: 30, realm: 7, stage: 5, awakened: true, location: E.getImperialCapital(c).id });
  Object.assign(c.nobility, { courtFavor: 200, mandate: 100 });
  assert(E.claimDragonThrone(c).ok, "the heir claims the throne");
  const empire = E.ensureEmpire(c, rng);
  empire.treasury = 300000; empire.stability = 70;
  return { c, rng, empire };
}
const goTo = (c, key) => { const seat = W.sectSeat(c, key); c.location = seat.id; W.syncLocation?.(c); return seat; };
const farFrom = (c, seat) => c.world.locations.find(l => l.id !== seat.id && !(seat.links || []).includes(l.id));
// Win both the battle and the field roll, deterministically.
// The field roll succeeds, then later rolls (who of the disciples flees) run high.
const winThenHigh = () => { let i = 0; return { ...stub(), random: () => (i++ === 0 ? 0.001 : 0.9) }; };
function winCampaign(c, key, opts = {}, rng = stub(0.001)) {
  const begun = E.beginSectCampaign(c, key, opts);
  assert(begun.ok, `campaign begins: ${begun.messages.join(" ")}`);
  return { begun, msgs: E.concludeSectCampaign(c, rng, "win") };
}

console.log("Sect campaigns, suppression & eradication\n");

test("a rogue may assault a sect from its seat or roads, but not from afar; the gate is explained", () => {
  const { c } = rogue();
  const seat = goTo(c, "bloodcult");
  const here = E.sectCampaignPlan(c, "bloodcult");
  assert(here.ok && here.atSeat && here.personal, `available at the seat: ${here.reason}`);
  assert(here.guardians.length >= 1 && here.guardians[0].sectRank === 5, "alone, you face the Sect Master himself");
  assert(here.odds > 0 && here.odds < 1 && here.garrison > 0, "odds and garrison are shown");
  if ((seat.links || []).length) { c.location = seat.links[0]; assert(E.sectCampaignPlan(c, "bloodcult").ok, "a place on its roads also serves"); }
  c.location = farFrom(c, seat).id;
  const far = E.sectCampaignPlan(c, "bloodcult");
  assert(!far.ok && /Travel to/.test(far.reason), `absent elsewhere: ${far.reason}`);
  c.location = seat.id; c.realm = 1;
  assert(!E.sectCampaignPlan(c, "bloodcult").ok, "a weakling cannot lay siege");
});

test("allies add might and raise the odds; the breakdown names each", () => {
  const { c, rng } = rogue(202);
  goTo(c, "bloodcult");
  const solo = E.sectCampaignPlan(c, "bloodcult");
  const friend = { name: "Mo Qingfeng", role: "companion", affinity: 80, alive: true, realm: 8, stage: 5, sworn: true, age: 120 };
  E.ensureNpcProfile(friend, rng);
  Object.assign(friend, { realm: 8, stage: 5 });
  c.relationships.push(friend);
  c.sectKey = "azure"; c.sectRank = 2;                         // your own sect, now at war with the cult
  E.ensureSectWorld(c).azure.rel.bloodcult = "war"; c.sectWorld.bloodcult.rel.azure = "war";
  const helped = E.sectCampaignPlan(c, "bloodcult");
  assert(helped.allies.some(a => a.kind === "companion") && helped.allies.some(a => a.kind === "sect"), "companion and warring sect both march");
  assert(helped.alliedMight > 0 && helped.odds > solo.odds, `odds rise with allies (${solo.odds.toFixed(2)} → ${helped.odds.toFixed(2)})`);
  assert(helped.legit, "a war your sect is fighting is sanctioned");
  assert(!E.sectCampaignPlan(c, "azure").ok, "you cannot march on your own sect");
});

test("the Sovereign's Imperial Banners cost treasury and stability, and swell the host", () => {
  const { c, empire } = sovereign();
  goTo(c, "bloodcult");
  const plain = E.sectCampaignPlan(c, "bloodcult");
  const plan = E.sectCampaignPlan(c, "bloodcult", { banners: true });
  assert(plan.banners.ok && plan.banners.used && plan.allies.some(a => a.kind === "banners"), `banners available: ${plan.banners.reason}`);
  assert(plan.odds > plain.odds, "the Banners raise the odds");
  const t0 = empire.treasury, s0 = empire.stability, cost = E.imperialBannerCost("bloodcult");
  assert(E.beginSectCampaign(c, "bloodcult", { banners: true }).ok, "the host marches");
  assert(empire.treasury === t0 - cost.treasury && empire.stability === s0 - cost.stability, "treasury and stability are paid");
  E.concludeSectCampaign(c, stub(0.999), "lose");
  assert(!E.imperialBannerStatus(c, "azure").ok, "the Banners do not march on an orthodox sect without an edict");
  empire.treasury = 10;
  assert(!E.imperialBannerStatus(c, "bloodcult").ok, "an empty treasury cannot provision the host");
});

test("purging a devil-path sect is virtuous; attacking an orthodox sect as an outsider is villainy", () => {
  const { c } = rogue(303, 9);
  goTo(c, "bloodcult");
  const k0 = c.karma, r0 = c.reputation;
  winCampaign(c, "bloodcult");
  assert(c.karma > k0 && c.reputation > r0, "karma and fame rise");
  assert(c.sectWorld.bloodcult.broken > 0, "the cult is broken");
  const k1 = c.karma, r1 = c.reputation;
  goTo(c, "azure");
  winCampaign(c, "azure");
  assert(c.karma < k1 && c.reputation < r1, "karma and reputation fall for an unprovoked assault on the orthodox");
});

test("a failed assault wounds and emboldens the sect", () => {
  const { c } = rogue(404);
  goTo(c, "cloudmist");
  c.hp = c.maxHp = 1000;
  const s0 = c.sectWorld?.cloudmist?.strength ?? E.ensureSectWorld(c).cloudmist.strength;
  E.beginSectCampaign(c, "cloudmist", {});
  E.concludeSectCampaign(c, stub(0.5), "lose");
  assert(c.hp < 1000 && c.sectWorld.cloudmist.strength >= s0 && !c.sectWorld.cloudmist.broken, "wounded, sect unbroken");
});

test("edicts of suppression: political consequences differ by alignment; orthodox sects answer the summons", () => {
  const { c, empire } = sovereign(515);
  const s0 = empire.stability, k0 = c.karma;
  const r = E.issueSuppressionEdict(c, "bloodcult");
  assert(r.ok && E.activeSuppression(c, "bloodcult"), "edict in force");
  assert(empire.stability > s0 && c.karma > k0 && empire.edicts.at(-1).cn === "剿灭令", "the realm rallies, recorded among the edicts");
  assert(!E.issueSuppressionEdict(c, "azure").ok, "one edict at a time");
  goTo(c, "bloodcult");
  const plan = E.sectCampaignPlan(c, "bloodcult", { banners: true });
  assert(plan.allies.some(a => a.kind === "edict"), "orthodox sects answer the imperial summons");
  const { c: c2, empire: e2 } = sovereign(616);
  const st0 = e2.stability, sch0 = e2.factions.scholars;
  assert(E.issueSuppressionEdict(c2, "azure").ok, "an orthodox sect can be proscribed");
  assert(e2.stability < st0 && e2.factions.scholars < sch0, "but stability and the scholars suffer");
  assert(E.imperialBannerStatus(c2, "azure").ok, "the edict lets the Banners march on it");
});

test("the Sovereign may dispatch the Banners from the capital; the Marshal leads", () => {
  const { c, empire } = sovereign(717);
  const marshal = E.imperialPersonByKey(c, empire.offices.marshal);
  const t0 = empire.treasury;
  const msgs = E.dispatchImperialBanners(c, stub(0.001), "bloodcult");
  if (marshal && marshal !== c) {
    assert(empire.treasury < t0 && msgs.some(m => /Marshal/.test(m)), "the Marshal led the host");
    assert(c.sectWorld.bloodcult.broken > 0, "the cult is broken without the Sovereign riding");
  } else assert(msgs.length && /Marshal/.test(msgs[0]), "without a Marshal the dispatch is refused");
});

test("eradication: destroyed, leaders slain, members scattered, seat in ruins, spoils, Annals; persists across save/load", () => {
  const { c } = rogue(808, 9);
  const seat = goTo(c, "bloodcult");
  winCampaign(c, "bloodcult");                                 // break it first
  const members = E.sectMembers(c, "bloodcult");
  const leaders = members.filter(n => (n.sectRank || 0) >= 3);
  const plan = E.sectCampaignPlan(c, "bloodcult", { eradicate: true });
  assert(plan.canEradicate && plan.eradicate, "a broken sect may be eradicated");
  const k0 = c.karma, m0 = (c.cultivationMethods || []).length;
  winCampaign(c, "bloodcult", { eradicate: true }, winThenHigh());
  const st = c.sectWorld.bloodcult;
  assert(st.destroyed && st.destroyed.by === c.name && E.sectDestroyed(c, "bloodcult") && !E.sectActive(c, "bloodcult"), "marked destroyed");
  assert(leaders.every(n => !n.alive), "its leaders are slain");
  assert(!c.world.npcs.some(n => n.alive && n.sectKey === "bloodcult"), "no one remains in the sect");
  assert(members.some(n => n.alive && !n.sectKey), "some disciples scatter as rogues");
  assert(seat.type === "ruin" && seat.ruinOf === "bloodcult" && seat.sectKey === "bloodcult", "its seat is ruins (still known as its seat)");
  assert(c.karma > k0 + 10 && (c.cultivationMethods || []).length >= m0, "great karma; the scripture pavilion is plundered");
  assert(c.world.chronicle.some(e => /is no more/.test(e.text)), "written into the Annals");
  assert(E.sectStanding(c, "bloodcult").destroyed && E.sectFigures("bloodcult", c) === null, "standing reads Eradicated; no figures");
  assert(!E.sectCampaignPlan(c, "bloodcult").ok, "nothing left to assault");
  const back = reload(c);
  assert(back.sectWorld.bloodcult.destroyed && W.sectSeat(back, "bloodcult").ruinOf === "bloodcult" && W.sectSeat(back, "bloodcult").type === "ruin", "persists across save/load");
  assert(!E.activeSectKeys(back).includes("bloodcult"), "still excluded after load");
});

test("an eradicated sect vanishes from every living system over 50 seeded years", () => {
  const { c, rng } = rogue(909, 9);
  goTo(c, "bloodcult");
  winCampaign(c, "bloodcult");
  winCampaign(c, "bloodcult", { eradicate: true });
  c.ownSect = { name: "Test Peak", prestige: 200, members: 20, alignment: "righteous" };
  assert(!E.sectWarRivals(c).some(r => r.key === "bloodcult"), "not a war rival");
  assert(!E.activeSects(c).some(s => s[0] === "bloodcult"), "not in the join list");
  assert(!E.grantSectTreaty(c, "bloodcult", "ally"), "no treaty with the dead");
  delete c.ownSect;
  const fresh = E.generatePopulation(new E.RNG(5), c.world, c);
  assert(!fresh.some(n => n.sectKey === "bloodcult"), "population generation skips it");
  c.alive = true;
  for (let y = 0; y < 50 && c.alive; y++) {
    L.ageUp(c, rng);
    assert(!c.world.npcs.some(n => n.alive && n.sectKey === "bloodcult") || !c.sectWorld.bloodcult.destroyed, `year ${y}: no NPC joins or is generated into a razed sect`);
    assert(!E.sectWarsActive(c).some(w => w.a === "bloodcult" || w.b === "bloodcult"), `year ${y}: no war with a razed sect`);
    assert(c.sectKey !== "bloodcult", "the player never joined it");
  }
  assert(c.sectWorld.bloodcult.destroyed, "still razed after 50 years (refounding needs 60+)");
});

test("random sect selection in events, recruiters and join lists draws only from standing sects", () => {
  const ev = readFileSync(new URL("../web/events.js", import.meta.url), "utf8");
  const life = readFileSync(new URL("../web/life.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(!/\(D\.SECTS \|\| \[\]\)\.map\(s => s\[0\]\)\.filter/.test(ev.replace(/const liveSectKeys[^\n]*\n/, "")), "events pick sects via liveSectKeys");
  assert(/!sectLive\(c, key\)/.test(ev), "event enrolment refuses a razed sect");
  assert(/E\.activeSects\(c\)\.filter\(s => s\[2\] !== "demonic"/.test(life), "the childhood recruiter skips razed sects");
  assert(/for \(const s of E\.activeSects\(c\)\) \{\n\s+const ok = c\.realm >= s\[5\]/.test(ui), "the Sect Affairs join list skips razed sects");
});

test("survivors may refound a razed sect decades later", () => {
  const { c, rng } = rogue(111, 9);
  goTo(c, "bloodcult");
  winCampaign(c, "bloodcult");
  winCampaign(c, "bloodcult", { eradicate: true });
  c.world.year = (c.sectWorld.bloodcult.destroyed.year || 0) + E.SECT_REFOUND_YEARS + 1;
  assert(E.refoundSect(c, "bloodcult", rng), "refounded");
  assert(E.sectActive(c, "bloodcult") && c.sectWorld.bloodcult.broken > 0 && W.sectSeat(c, "bloodcult").type !== "ruin", "standing again, still rebuilding");
  assert(E.sectMembers(c, "bloodcult").length > 0, "with a few members");
});

test("regional order: a demonic seat pinned at 100 unrest recovers once the cult is suppressed and razed", () => {
  const { c, rng } = rogue(222, 9);
  const seat = goTo(c, "bloodcult");
  seat.unrest = 100; seat.prosperity = 0;
  const before = E.regionalOrder(c, seat);
  assert(before.factors.some(f => /Blood Demon Cult/.test(f)), "the cult's shadow is named as a factor");
  for (let i = 0; i < 5; i++) E.tickGeography(c, rng);
  assert(seat.unrest < 100 && seat.prosperity > 0, `no longer pinned (unrest ${seat.unrest}, prosperity ${seat.prosperity})`);
  winCampaign(c, "bloodcult");
  const afterBreak = E.regionalOrder(c, seat);
  assert(afterBreak.unrest < before.unrest, "breaking the cult lowers where order settles");
  seat.unrest = 100; seat.prosperity = 0;
  winCampaign(c, "bloodcult", { eradicate: true });
  assert(seat.unrest <= 60, `eradication lifts the dread at once (${seat.unrest})`);
  const u1 = seat.unrest, p1 = seat.prosperity;
  for (let i = 0; i < 15; i++) E.tickGeography(c, rng);
  assert(seat.unrest < u1 && seat.prosperity > p1, `and the land heals over time (${u1}→${seat.unrest}, ${p1}→${seat.prosperity})`);
  // An imperial edict against a standing demonic sect calms its lands, too.
  const { c: s, empire } = sovereign(333);
  const bseat = W.sectSeat(s, "bloodcult");
  bseat.unrest = 100;
  const base0 = E.regionalOrder(s, bseat).unrest;
  E.issueSuppressionEdict(s, "bloodcult");
  assert(bseat.unrest < 100 && E.regionalOrder(s, bseat).unrest < base0, "an edict eases unrest and lowers its settling point");
  assert(empire.suppression?.key === "bloodcult", "edict recorded");
});

test("old saves without the new fields load and run", () => {
  const { c, rng } = rogue(444);
  const legacy = JSON.parse(JSON.stringify(c));
  delete legacy.sectWorld;
  if (legacy.world?.empire) delete legacy.world.empire.suppression;
  for (const l of legacy.world.locations) { delete l.ruinOf; delete l.formerType; }
  E.migrateSave(legacy, rng);
  assert(E.activeSects(legacy).length === D.SECTS.length, "every sect stands in an old save");
  goTo(legacy, "cloudmist");
  assert(E.sectCampaignPlan(legacy, "cloudmist").garrison > 0, "campaign plans work on an old save");
  L.ageUp(legacy, rng);
});

console.log(`\n${passed} passed, ${failed} failed.`);
if (failed) process.exit(1);
