/* Sect entry by standing, and courting that honours romance preference.
 *
 * Playtest: an Imperial Sovereign at Void Refinement joined a sect as an Outer
 * Disciple and was taken as an elder's personal disciple; a stray tap joined a
 * sect with no confirmation.
 *
 * Run with:  node tests/test_sect_entry.mjs
 */
import { readFileSync } from "node:fs";
import * as E from "../web/engine.js";
import * as L from "../web/life.js";
import * as D from "../web/data.js";

let passed = 0, failed = 0;
function assert(cond, msg) { if (!cond) throw new Error("Assertion failed: " + (msg || "")); }
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`✗ ${name}\n  ${e.message}\n${e.stack.split("\n").slice(1, 3).join("\n")}`); }
}
const ALWAYS = { random: () => 0, randint: a => a, uniform: a => a, choice: arr => arr[0], choices: arr => arr[0], sample: (arr, n) => arr.slice(0, n) };
const NEVER = { random: () => 0.999999, randint: (a, b) => b, uniform: (a, b) => b, choice: arr => arr.at(-1), choices: arr => arr.at(-1), sample: (arr, n) => arr.slice(-n) };
const rankKey = c => D.SECT_RANKS[c.sectRank][0];
function cultivator(seed, realm, bg = "peasant") {
  const c = L.bornCharacter(new E.RNG(seed), "Sect Tester", "male", { backgroundKey: bg });
  Object.assign(c, { age: Math.max(20, realm * 15), realm, stage: 0, awakened: true, alive: true });
  return c;
}

console.log("Sect entry & romance preference\n");

test("entry rank follows realm along the sect ladder, capped below Sect Master", () => {
  const sect = D.SECT_BY_KEY.azure;
  const expect = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 3, 6: 4, 7: 4, 9: 4, 10: 4 };
  for (const [realm, rank] of Object.entries(expect)) {
    const c = cultivator(10 + +realm, +realm);
    c.reputation = 0;
    assert(E.sectEntryRank(c, sect).rank === rank, `realm ${realm} enters at rank ${rank}, got ${E.sectEntryRank(c, sect).rank}`);
  }
  const top = cultivator(3, 10); top.reputation = 9999; top.nobility.rank = 7;
  assert(E.sectEntryRank(top, sect).rank < D.SECT_RANKS.length - 1, "no one is seated as Sect Master at the gate");
});

test("a Void Refinement Sovereign is received as Grand Elder, untested, with no master or rival", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const c = cultivator(seed, 7);
    c.nobility.rank = 7;
    const msgs = E.attemptJoin(c, NEVER, "azure").join(" ");
    assert(c.sectKey === "azure", `a senior is never turned away: ${msgs}`);
    assert(rankKey(c).startsWith("Grand Elder"), `seated as Grand Elder, got ${rankKey(c)}`);
    assert(!E.pendingDiscipleOffer(c) && !E.hasFormalMaster(c), "no elder offers to take an elder as disciple");
    assert(!/personal disciple|sniffs at your talent|for assessment/.test(msgs), `no outer-disciple narration: ${msgs}`);
  }
});

test("standing lifts entry by one rank only near that rank's realm; ordinary entrants are still assessed", () => {
  const sect = D.SECT_BY_KEY.azure;
  const golden = cultivator(21, 4); golden.reputation = 0;
  assert(E.sectEntryRank(golden, sect).rank === 3, "Golden Core enters as Elder");
  golden.nobility.rank = 7;
  assert(E.sectEntryRank(golden, sect).rank === 3, "Golden Core is two realms short of Grand Elder: standing does not lift");
  const nascent = cultivator(22, 5); nascent.nobility.rank = 7;
  const e = E.sectEntryRank(nascent, sect);
  assert(e.rank === 4 && e.byRealm === 3 && /Dragon Throne/.test(e.standing), "a Nascent Soul Sovereign is lifted to Grand Elder by the throne");
  const famed = cultivator(23, 3); famed.reputation = 500;
  const fe = E.sectEntryRank(famed, sect);
  assert(fe.byRealm === 2 && fe.rank === 3 && /renown/.test(fe.standing), "renown lifts a Foundation cultivator from Core to Elder, one step only");
  const plain = cultivator(25, 3); plain.reputation = 0;
  assert(E.sectEntryRank(plain, sect).rank === 2, "without standing, Foundation enters as Core Disciple");
  const novice = cultivator(24, 1); novice.reputation = 0;
  E.attemptJoin(novice, NEVER, "cloudmist");
  assert(!novice.sectKey, "an ordinary Body Tempering entrant can still fail the assessment");
  E.attemptJoin(novice, ALWAYS, "cloudmist");
  assert(novice.sectKey && novice.sectRank === 0, "and passes as an Outer Disciple");
});

test("promotion past an entry rank still uses the normal ladder; save/load keeps the rank", () => {
  const c = cultivator(31, 7); c.nobility.rank = 7;
  E.attemptJoin(c, ALWAYS, "heavensword");
  const back = JSON.parse(JSON.stringify(c)); E.migrateSave(back, new E.RNG(1));
  assert(back.sectRank === c.sectRank && back.sectKey === "heavensword", "rank persists");
  const blockers = E.promotionBlockers(back);
  assert(blockers && blockers.length > 0, "Sect Master still requires promotion requirements");
});

test("the join and leave buttons ask for confirmation first", () => {
  const ui = readFileSync(new URL("../web/ui.js", import.meta.url), "utf8");
  assert(!/row\.onclick = \(\) => runFree\(\(\) => E\.attemptJoin/.test(ui), "tapping a sect row no longer joins at once");
  assert(/confirmJoinSect\(c, s\)/.test(ui) && /function confirmStep\(/.test(ui), "joining goes through a confirmation step");
  assert(!/leave\.onclick = \(\) => runFree\(\(\) => E\.leaveSect/.test(ui), "leaving is confirmed too");
});

test("courting is offered only to friends who match the romance preference", () => {
  let checked = 0;
  for (let seed = 1; seed <= 30; seed++) {
    for (const ori of ["opposite", "same"]) {
      const c = L.bornCharacter(new E.RNG(seed), "Heart Tester", seed % 2 ? "male" : "female", { backgroundKey: "noble" });
      c.orientation = ori; c.age = 20;
      const mk = sex => ({ name: `Friend ${seed}${sex}`, role: "friend", affinity: 80, age: 20, alive: true, sex });
      for (const f of [mk("male"), mk("female")]) {
        c.relationships.push(f);
        const offered = L.relationActions(c, f).some(a => a.id === "court");
        const fits = ori === "same" ? f.sex === c.sex : f.sex !== c.sex;
        assert(offered === fits, `${ori} ${c.sex}: court offered=${offered} for a ${f.sex} friend`);
        checked++;
      }
    }
  }
  assert(checked === 120, "sweep ran");
});

console.log(`\n${failed ? `${failed} failed, ` : ""}${passed} passed.`);
if (failed) process.exit(1);
