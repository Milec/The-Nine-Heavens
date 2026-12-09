/* Population-level seeded simulation of NPC realms, ceilings and lifespans.
 *
 *   node tools/sim_npc_realms.mjs [worlds=4] [years=300] [seed=1]
 *
 * Births a world per seed, then runs the realm's population forward year by year
 * (agePopulation + simulateSociety — the same ticks life.ageUp drives) and audits
 * every living NPC for impossible outcomes:
 *   • a realm above the NPC's ceiling without a recorded exception
 *   • a lifespan longer than the realm they actually hold grants
 *   • a living NPC older than their lifespan
 *   • a mortal holding a qi realm
 * Exits 1 if any violation is found. Exports `simulateNpcRealms` for the tests.
 * Set WEB_DIR to point the simulation at another build (e.g. a baseline copy).
 */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const webDir = process.env.WEB_DIR ? resolve(process.env.WEB_DIR) : new URL("../web/", import.meta.url).pathname;
const E = await import(pathToFileURL(resolve(webDir, "engine.js")).href);
const L = await import(pathToFileURL(resolve(webDir, "life.js")).href);
const D = await import(pathToFileURL(resolve(webDir, "data.js")).href);

const REALM_CAP = { none: 0, waste: 3, quad: 4, triple: 5, dual: 6, heavenly: 8, true_five: 8, swordroot: 8, variant: 9, thunderroot: 9, iceroot: 9, voidroot: 9, chaos: 10, heavenly_jade: 10 };
const lifespanOf = n => D.REALMS[n.realm || 0][3] + D.bodyRealmAt(n.bodyRealm || 0)[5] + (Number(n.longevityBonus) || 0);

export function auditNpc(n) {
  const out = [];
  if (!n || !n.alive) return out;
  const cap = E.npcRealmCap(n);
  if ((n.realm || 0) > cap) out.push(`realm ${n.realm} above ceiling ${cap}`);
  if (E.isMortalNpc(n) && (n.realm || 0) > 0) out.push(`mortal at realm ${n.realm}`);
  const span = lifespanOf(n) + ((n.realm || 0) === 0 ? 5 : 0);
  if (Number.isFinite(n.maxAge) && n.maxAge > span) out.push(`lifespan ${n.maxAge} beyond realm span ${span}`);
  if (n.age != null && Number.isFinite(n.maxAge) && n.age > n.maxAge + 1) out.push(`age ${n.age} past lifespan ${n.maxAge}`);
  // Exceptions must be recorded: the unassisted ceiling is root + bloodline/destiny/potential.
  const unassisted = cap - (Number(n.ceilingBonus) || 0);
  if ((n.realm || 0) > unassisted && !(n.ceilingReasons || []).length && !(Number(n.ceilingBonus) > 0))
    out.push(`realm ${n.realm} above unassisted ceiling ${unassisted} with no recorded reason`);
  return out;
}

export function populationStats(pop) {
  const live = pop.filter(n => n && n.alive && !E.isMortalNpc(n));
  const s = { living: live.length, overRootCap: 0, overCeiling: 0, immortalAscension: 0, maxLifespan: 0, exceptions: 0, byRealm: {} };
  for (const n of live) {
    const root = n.geno?.rootKey || "waste";
    if ((n.realm || 0) > (REALM_CAP[root] ?? 4)) s.overRootCap++;
    if ((n.realm || 0) > E.npcRealmCap(n)) s.overCeiling++;
    if ((n.realm || 0) >= D.REALMS.length - 1) s.immortalAscension++;
    if ((n.ceilingReasons || []).length || Number(n.ceilingBonus) > 0) s.exceptions++;
    s.maxLifespan = Math.max(s.maxLifespan, n.maxAge || 0);
    s.byRealm[n.realm || 0] = (s.byRealm[n.realm || 0] || 0) + 1;
  }
  return s;
}

export function simulateNpcRealms({ worlds = 4, years = 300, seed = 1, auditEvery = 25 } = {}) {
  const report = { worlds: [], violations: [] };
  for (let w = 0; w < worlds; w++) {
    const rng = new E.RNG(seed * 7919 + w);
    const c = L.bornCharacter(rng, `Sim ${seed}-${w}`, null);
    const pop = () => c.world.npcs;
    const audit = (year) => {
      for (const n of pop()) for (const v of auditNpc(n))
        if (report.violations.length < 50) report.violations.push(`world ${w} year ${year}: ${n.name} (${n.geno?.rootKey}) ${v}`);
        else report.violations.length++;
    };
    const atBirth = populationStats(pop());
    audit(0);
    for (let y = 1; y <= years; y++) {
      E.agePopulation(c, rng);
      if (typeof E.simulateSociety === "function") E.simulateSociety(c, rng);
      c.age += 1;
      if (y % auditEvery === 0 || y === years) audit(y);
    }
    report.worlds.push({ atBirth, atEnd: populationStats(pop()) });
  }
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const worlds = Number(process.argv[2]) || 4, years = Number(process.argv[3]) || 300, seed = Number(process.argv[4]) || 1;
  const t0 = Date.now();
  const r = simulateNpcRealms({ worlds, years, seed });
  const sum = key => phase => r.worlds.reduce((a, w) => a + w[phase][key], 0);
  for (const phase of ["atBirth", "atEnd"]) {
    console.log(`${phase === "atBirth" ? "world birth" : `after ${years} years`}: living cultivators ${sum("living")(phase)}, ` +
      `above root ceiling ${sum("overRootCap")(phase)}, above ceiling (no exception) ${sum("overCeiling")(phase)}, ` +
      `Immortal Ascension ${sum("immortalAscension")(phase)}, recorded exceptions ${sum("exceptions")(phase)}, ` +
      `max lifespan ${Math.max(...r.worlds.map(w => w[phase].maxLifespan))}`);
  }
  console.log(`violations: ${r.violations.length} (${((Date.now() - t0) / 1000).toFixed(1)}s, ${worlds} worlds × ${years} years, seed ${seed})`);
  for (const v of r.violations.slice(0, 15)) console.log("  ✗ " + v);
  process.exit(r.violations.length ? 1 : 0);
}
