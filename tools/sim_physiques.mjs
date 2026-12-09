/* Seeded simulation of starting attributes per physique.
 *
 *   node tools/sim_physiques.mjs [birthsPerPhysique=3000] [seed=1]
 *
 * For every physique in D.PHYSIQUES it forces that physique, rolls N births
 * (everything else left to fate, deterministic from the seed) and reports the
 * mean / p10 / p50 / p90 / max of each birth attribute, the share of births
 * pinned to the birth cap, and the root qi multiplier. Exports `simulatePhysiques`
 * so tests can reuse the same numbers.
 */
import * as E from "../web/engine.js";
import * as D from "../web/data.js";

export const ATTRS = ["comprehension", "constitution", "soul", "luck", "charm"];

const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))))];

export function simulatePhysiques(n = 3000, seed = 1, keys = D.PHYSIQUES.map(p => p[0])) {
  const out = {};
  const cap = E.BIRTH_ATTR_CAP ?? 44;
  for (const [pi, pk] of keys.entries()) {
    const vals = Object.fromEntries(ATTRS.map(a => [a, []]));
    let qi = 0;
    for (let i = 0; i < n; i++) {
      const rng = new E.RNG((seed * 1000003 + pi * 7919 + i * 2654435761) >>> 0);
      const c = E.generateCharacter(rng, "Sim", { physiqueKey: pk, rootKey: "triple" });
      for (const a of ATTRS) vals[a].push(c[a]);
      qi += c.root.multiplier;
    }
    const row = { qiMult: qi / n };
    for (const a of ATTRS) {
      const s = vals[a].sort((x, y) => x - y);
      const mean = s.reduce((x, y) => x + y, 0) / n;
      row[a] = { mean, p10: pct(s, 0.1), p50: pct(s, 0.5), p90: pct(s, 0.9), max: s[n - 1], atCap: s.filter(v => v >= cap).length / n };
    }
    out[pk] = row;
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = Number(process.argv[2]) || 3000, seed = Number(process.argv[3]) || 1;
  const t0 = Date.now();
  const res = simulatePhysiques(n, seed);
  const f = x => x.toFixed(1).padStart(5);
  console.log(`physique sim — ${n} births each, seed ${seed}, root forced to triple (base qi 1.00)`);
  console.log("physique      | CON mean p10/p50/p90 max cap% | SOUL mean p10/p50/p90 max cap% | COMP mean | LUCK mean | qi mult");
  for (const [k, r] of Object.entries(res)) {
    const a = x => `${f(x.mean)} ${String(x.p10).padStart(2)}/${String(x.p50).padStart(2)}/${String(x.p90).padStart(2)} ${String(x.max).padStart(2)} ${(x.atCap * 100).toFixed(0).padStart(3)}%`;
    console.log(`${k.padEnd(13)} | ${a(r.constitution)} | ${a(r.soul)} | ${f(r.comprehension.mean)} | ${f(r.luck.mean)} | ${r.qiMult.toFixed(2)}`);
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
