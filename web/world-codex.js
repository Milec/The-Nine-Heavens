/* The Nine Heavens — Phase 7: Integration and presentation.
 *
 * 1. World-aware events: eligibility checks against the player's location,
 *    standing, family, alliances, recorded history and the factions that still
 *    survive; opponents drawn from the living census rankings; consequences
 *    that return as follow-up events and shift faction relations.
 * 2. The searchable World Codex: timelines, historical figures, family trees,
 *    territories, faction ties, regional histories, artifact provenance,
 *    battle records and expedition discoveries, built from live world state.
 * 3. World previews and cross-life reuse: a saved world regenerates from its
 *    seed and settings, then takes back the history its earlier lives wrote.
 *
 * Nothing here draws from the caller's main RNG unless it is handed one, so
 * the year-by-year random stream of Phases 1-6 keeps its values. */
import * as D from "./data.js";
import * as P from "./world-prose.js";
import * as W from "./world.js";
import * as E from "./engine.js";
import * as LW from "./living-world.js";

export const CODEX_SECTION_KEYS = P.WORLD_CODEX_SECTIONS.map(s => s.key);
export const CONSEQUENCE_KINDS = Object.keys(P.FOLLOWUP_CONSEQUENCE_PROSE);
// Years before a consequence returns as a follow-up event.
export const FOLLOWUP_DELAY = { spared_rival: 3, slain_rival: 2, backed_house: 3, defied_court: 2, relic_fame: 2 };
// Immediate shift in the faction's regard for you, and the further shift when the follow-up lands.
const RELATION_SHIFT = { spared_rival: [8, 6], slain_rival: [-20, -8], backed_house: [15, 8], defied_court: [-15, -6], relic_fame: [0, 0] };
const MAX_CONSEQUENCES = 60;
const MAX_BATTLES = 80;
const MAX_REUSABLE_LIVES = 24;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const HOUSE_KINDS = new Set(["Great house", "Lesser house", "Dispossessed house"]);
const SECT_KINDS = new Set(["Great sect", "Lesser sect"]);
const BATTLE_KINDS = new Set(["war", "coup", "rebellion", "sect_destruction", "beast_tide", "betrayal"]);
const BATTLE_TEXT = /\b(clash|clashed|war|battle|siege|besieg|routed|rebel|razed|sacked|slain|stormed|overthrew|campaign|invaded|fought|duel)/i;

function hashStr(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// A side stream for world-aware draws: deterministic per life and year,
// independent of the main yearly RNG.
export function worldEventStream(c, tag = "world-events") {
  return new E.RNG(hashStr([tag, c?.inheritanceSeed ?? 0, c?.name ?? "", c?.age ?? 0].join("|")));
}
const worldOf = c => (c && Array.isArray(c.locations) ? c : c?.world) || null;
const atlasOf = c => worldOf(c)?.atlas || null;
const asList = v => v == null ? [] : Array.isArray(v) ? v : [v];
const locAt = (c, id) => worldOf(c)?.locations?.[id] ?? null;
const presentYear = c => { const w = worldOf(c); return (w?.atlas?.years || 0) + (w?.year || 0); };
const factionName = (c, key) => atlasOf(c)?.factions?.[key]?.name || (key === "throne" ? "the Dragon Throne" : key || "");

/* =========================== faction survival =========================== */

// "active" | "fallen" | "dispossessed" | "eradicated" | "unknown".
export function factionStatus(c, key) {
  const f = atlasOf(c)?.factions?.[key];
  if (!f) return "unknown";
  if (c?.sectWorld?.[key]?.destroyed) return "eradicated";
  if (f.fell != null && f.fell !== false) return "fallen";
  if (f.extinct || f.replacedBy) return "fallen";
  if (f.dispossessed || f.kind === "Dispossessed house") return "dispossessed";
  return "active";
}
export const isSurvivingFaction = (c, key) => factionStatus(c, key) === "active";
export function survivingFactions(c, { kind = null, kinds = null } = {}) {
  const want = kinds ? new Set(asList(kinds)) : kind ? new Set(asList(kind)) : null;
  return Object.values(atlasOf(c)?.factions || {}).filter(f => isSurvivingFaction(c, f.key) && (!want || want.has(f.kind)));
}

/* =========================== player context ============================ */

export function playerHouseKey(c) {
  const a = atlasOf(c), key = c?.origin?.key;
  return key && HOUSE_KINDS.has(a?.factions?.[key]?.kind) ? key : null;
}
export function playerFactionKeys(c) {
  const a = atlasOf(c), keys = [];
  const house = playerHouseKey(c);
  if (house) keys.push(house);
  if (c?.sectKey && a?.factions?.[c.sectKey]) keys.push(c.sectKey);
  if (c?.nobility?.imperialBlood || c?.backgroundKey === "imperial_heir" || c?.backgroundKey === "royal") keys.push("throne");
  return [...new Set(keys)];
}
const livingKin = c => (c?.relationships || []).filter(n => n.alive && (n.role === "family" || n.kin));
const isDispossessed = c => {
  const a = atlasOf(c), f = a?.factions?.[c?.origin?.key];
  return c?.backgroundKey === "fallen" || !!c?.nobility?.formerNoble || !!(f && (f.dispossessed || f.kind === "Dispossessed house"));
};
const pairKey = (x, y) => [x, y].sort().join("|");
function diplomacyOf(c, key) {
  const dip = worldOf(c)?.livingWorld?.politics?.diplomacy || {};
  const out = [];
  for (const [pair, stance] of Object.entries(dip)) {
    const [x, y] = pair.split("|");
    if (x === key || y === key) out.push({ other: x === key ? y : x, stance });
  }
  return out;
}
const tieKey = t => typeof t === "string" ? t : t?.house || t?.key || null;
function provinceTiles(c, provinceId) {
  return (worldOf(c)?.locations || []).filter(l => l.provinceId === provinceId);
}

/* ========================= event eligibility ============================ *
 * spec = {
 *   location: { terrain, type, province (id or name), region, island, forbidden, minVein, veinElement },
 *   status:   { nobility (bool | min rank), imperialBlood, minSectRank, sect (bool | key), dispossessed, minRealm, maxRealm },
 *   family:   { livingKin (bool | min count), clan, house (bool | key) },
 *   alliances:{ marriageTies, feuds, diplomacy (stance | [stances]) },
 *   history:  { figures (bool | min count), ruins, fallenOrders, wars },
 *   factions: { surviving (key | [keys]), kind (any surviving of a kind), rival: true (your house's feud foe survives) },
 * }
 * Every named requirement must hold. Fallen, dispossessed or eradicated
 * factions never count as active. */
export function eligibilityReport(c, spec = {}) {
  const failed = [];
  const fail = (group, why) => { failed.push(group + ": " + why); };
  const a = atlasOf(c);
  if (!c || !worldOf(c)) return { ok: false, failed: ["world: none"] };
  const loc = locAt(c, c.location);

  const L = spec.location;
  if (L) {
    if (!loc) fail("location", "unknown");
    else {
      if (L.terrain != null && !asList(L.terrain).includes(loc.terrain)) fail("location", "terrain");
      if (L.type != null && !asList(L.type).includes(loc.type)) fail("location", "type");
      if (L.province != null) {
        const prov = (a?.provinces || []).find(p => p.id === loc.provinceId);
        if (!asList(L.province).some(p => p === loc.provinceId || p === prov?.name)) fail("location", "province");
      }
      if (L.region != null && !asList(L.region).some(r => r === loc.regionId || r === loc.regionName)) fail("location", "region");
      if (L.island != null && !!loc.isIsland !== !!L.island) fail("location", "island");
      if (L.forbidden != null && !!loc.forbiddenZone !== !!L.forbidden) fail("location", "forbidden");
      if (L.minVein != null && (loc.vein || 0) < L.minVein) fail("location", "vein");
      if (L.veinElement != null && !asList(L.veinElement).includes(loc.veinElement)) fail("location", "veinElement");
    }
  }

  const S = spec.status;
  if (S) {
    const rank = c.nobility?.rank || 0;
    if (S.nobility === true && rank < 1) fail("status", "nobility");
    if (S.nobility === false && rank >= 1) fail("status", "nobility");
    if (typeof S.nobility === "number" && rank < S.nobility) fail("status", "nobility");
    if (S.imperialBlood != null && !!c.nobility?.imperialBlood !== !!S.imperialBlood) fail("status", "imperialBlood");
    if (S.minSectRank != null && (!c.sectKey || (c.sectRank || 0) < S.minSectRank)) fail("status", "sectRank");
    if (S.sect === true && !c.sectKey) fail("status", "sect");
    if (S.sect === false && c.sectKey) fail("status", "sect");
    if (typeof S.sect === "string" && c.sectKey !== S.sect) fail("status", "sect");
    if (S.dispossessed != null && isDispossessed(c) !== !!S.dispossessed) fail("status", "dispossessed");
    if (S.minRealm != null && (c.realm || 0) < S.minRealm) fail("status", "minRealm");
    if (S.maxRealm != null && (c.realm || 0) > S.maxRealm) fail("status", "maxRealm");
  }

  const Fm = spec.family;
  if (Fm) {
    const kin = livingKin(c).length;
    if (Fm.livingKin === true && kin < 1) fail("family", "livingKin");
    if (Fm.livingKin === false && kin > 0) fail("family", "livingKin");
    if (typeof Fm.livingKin === "number" && kin < Fm.livingKin) fail("family", "livingKin");
    if (Fm.clan === true && !c.clan) fail("family", "clan");
    const house = playerHouseKey(c);
    if (Fm.house === true && (!house || !isSurvivingFaction(c, house))) fail("family", "house");
    if (typeof Fm.house === "string" && house !== Fm.house) fail("family", "house");
  }

  const Al = spec.alliances;
  if (Al) {
    const house = playerHouseKey(c);
    const f = house ? a?.factions?.[house] : null;
    const ties = (f?.marriageTies || []).map(tieKey).filter(k => k && isSurvivingFaction(c, k));
    const feuds = (f?.feuds || []).map(tieKey).filter(k => k && isSurvivingFaction(c, k));
    if (Al.marriageTies && !ties.length) fail("alliances", "marriageTies");
    if (Al.feuds && !feuds.length) fail("alliances", "feuds");
    if (Al.diplomacy != null) {
      const want = asList(Al.diplomacy);
      const own = playerFactionKeys(c).flatMap(k => diplomacyOf(c, k));
      if (!own.some(d => want.includes(d.stance) && isSurvivingFaction(c, d.other))) fail("alliances", "diplomacy");
    }
  }

  const H = spec.history;
  if (H) {
    const prov = loc?.provinceId;
    const near = prov != null ? provinceTiles(c, prov) : (loc ? [loc] : []);
    if (H.figures) {
      const figs = near.reduce((s, l) => s + (l.historicalFigures?.length || 0), 0) +
        (playerHouseKey(c) ? (a?.historicalFigures || []).filter(p => p.faction === playerHouseKey(c)).length : 0);
      if (figs < (typeof H.figures === "number" ? H.figures : 1)) fail("history", "figures");
    }
    if (H.ruins && !near.some(l => l.type === "ruin" || l.tomb || l.relic || l.lostSect)) fail("history", "ruins");
    if (H.fallenOrders && !(a?.fallenHouses || []).some(h => h.fell != null)) fail("history", "fallenOrders");
    if (H.wars) {
      const ids = new Set(near.map(l => l.id));
      const mine = new Set(playerFactionKeys(c));
      if (!(a?.events || []).some(e => isBattleEvent(e) && (ids.has(e.site) || mine.has(e.key) || mine.has(e.other)))) fail("history", "wars");
    }
  }

  const Fx = spec.factions;
  if (Fx) {
    for (const key of asList(Fx.surviving)) if (!isSurvivingFaction(c, key)) fail("factions", key);
    if (Fx.kind != null && !survivingFactions(c, { kinds: Fx.kind }).length) fail("factions", "kind");
    if (Fx.rival) {
      const house = playerHouseKey(c);
      const feuds = (a?.factions?.[house]?.feuds || []).map(tieKey);
      if (!feuds.some(k => k && isSurvivingFaction(c, k))) fail("factions", "rival");
    }
  }
  return { ok: !failed.length, failed };
}
export const checkEventEligibility = (c, spec = {}) => eligibilityReport(c, spec).ok;

/* ============================ world rankings =========================== */

const realmOf = n => Number.isFinite(n?.realm) ? n.realm : 0;
function rankCategory(n, championName) {
  if (championName && n.name === championName) return "champion";
  if (/Sovereign|Emperor|Empress/.test(n.title || "")) return "sovereign";
  if (n.role === "sectmaster" || /^(Head|Guildmaster|Pavilion Master|Cult Patriarch|Beast Sovereign|Clan Elder|Rebel Marshal|Compact Speaker|Grand Alchemist|Forge Master) /.test(n.title || "")) return "leader";
  if (n.role === "elder" || /Elder/.test(n.title || "")) return "elder";
  if (n.role === "genius" || /^the /.test(n.title || "")) return "prodigy";
  if (n.role === "disciple") return "disciple";
  return "cultivator";
}
// Every living ranked cultivator in the world census, strongest first.
// Members of fallen or eradicated sects are left off the rolls.
export function worldRankings(c, { limit = 200 } = {}) {
  const w = worldOf(c);
  const npcs = Array.isArray(w?.npcs) ? w.npcs : [];
  const championName = w?.assembly?.championName || null;
  const rows = [];
  for (const n of npcs) {
    if (!n || !n.alive || n.role === "mortal" || realmOf(n) < 1 || !Number.isFinite(n.power)) continue;
    if (n.sectKey && !isSurvivingFaction(c, n.sectKey) && atlasOf(c)?.factions?.[n.sectKey]) continue;
    const faction = n.sectKey || n.clanKey || n.localFaction || null;
    rows.push({
      nid: n.nid, name: n.name, title: n.title || null, role: n.role, realm: realmOf(n),
      realmName: D.REALMS?.[realmOf(n)]?.[0] || "", power: Math.round(n.power), faction,
      factionName: faction ? factionName(c, faction) : null, category: rankCategory(n, championName), home: n.home ?? null,
    });
  }
  rows.sort((x, y) => y.power - x.power || y.realm - x.realm || (x.nid ?? 0) - (y.nid ?? 0));
  rows.forEach((r, i) => { r.rank = i + 1; });
  const byCategory = {};
  for (const r of rows) (byCategory[r.category] ||= []).push(r);
  return { total: rows.length, overall: rows.slice(0, limit), byCategory, champions: byCategory.champion || [] };
}

// A real living cultivator from the rankings, matched to the player's realm and standing.
// opts: { category | categories, realmSpread = 1, excludeNids, faction, hostileTo, rng }
export function matchRankedOpponent(c, rng = null, opts = {}) {
  const r = rng || worldEventStream(c, "ranked-opponent");
  const ranks = worldRankings(c, { limit: Infinity }).overall;
  const exclude = new Set(asList(opts.excludeNids));
  const cats = opts.categories ? new Set(asList(opts.categories)) : opts.category ? new Set(asList(opts.category)) : null;
  const mine = new Set(playerFactionKeys(c));
  let pool = ranks.filter(x => !exclude.has(x.nid) && (!cats || cats.has(x.category)) &&
    (!opts.faction || x.faction === opts.faction) && !(opts.hostile && x.faction && mine.has(x.faction)));
  // Skip your own kin and bonds: a ranked rival is a stranger of standing.
  const known = new Set((c?.relationships || []).map(n => n.nid).filter(v => v != null));
  pool = pool.filter(x => !known.has(x.nid));
  if (!pool.length) return null;
  const me = c?.realm || 0, spread = opts.realmSpread ?? 1;
  let near = pool.filter(x => Math.abs(x.realm - me) <= spread);
  if (!near.length) {
    const best = Math.min(...pool.map(x => Math.abs(x.realm - me)));
    near = pool.filter(x => Math.abs(x.realm - me) === best);
  }
  // Prefer peers of your own realm, then the closest in power.
  const weights = near.map(x => (x.realm === me ? 3 : 1) / (1 + Math.abs(x.realm - me)));
  const pick = r.choices(near, weights);
  const standing = pick.realm > me ? "superior" : pick.realm < me ? "junior" : "peer";
  return { ...pick, standing, npc: (worldOf(c)?.npcs || []).find(n => n.nid === pick.nid) || null };
}

/* ======================= consequences & follow-ups ====================== */

export function ensurePhase7State(c) {
  if (!c) return c;
  if (!Array.isArray(c.eventConsequences)) c.eventConsequences = [];
  if (!Array.isArray(c.battleRecords)) c.battleRecords = [];
  if (!c.factionRelations || typeof c.factionRelations !== "object" || Array.isArray(c.factionRelations)) c.factionRelations = {};
  if (!Array.isArray(c.recoveredRelics)) c.recoveredRelics = [];
  return c;
}
export function shiftFactionRelation(c, key, delta) {
  ensurePhase7State(c);
  if (!key || !delta) return c.factionRelations[key] || 0;
  c.factionRelations[key] = clamp((c.factionRelations[key] || 0) + delta, -100, 100);
  return c.factionRelations[key];
}

// entry: { kind, actor, actorNid, faction, site, item, delay }
export function recordEventConsequence(c, entry = {}) {
  ensurePhase7State(c);
  if (!CONSEQUENCE_KINDS.includes(entry.kind)) return null;
  const site = entry.site ?? c.location ?? null;
  const faction = entry.faction ?? (entry.kind === "defied_court" ? "throne" : null);
  const rec = {
    id: "cq" + c.age + "_" + c.eventConsequences.length + "_" + entry.kind,
    kind: entry.kind, actor: entry.actor || null, actorNid: entry.actorNid ?? null,
    faction, factionName: faction ? factionName(c, faction) : null,
    site, siteName: locAt(c, site)?.name || null, item: entry.item || null,
    age: c.age || 0, year: presentYear(c),
    dueAge: (c.age || 0) + Math.max(0, entry.delay ?? FOLLOWUP_DELAY[entry.kind] ?? 2),
    resolved: false,
  };
  c.eventConsequences.push(rec);
  if (faction) shiftFactionRelation(c, faction, RELATION_SHIFT[entry.kind][0]);
  if (c.eventConsequences.length > MAX_CONSEQUENCES) {
    const drop = c.eventConsequences.findIndex(x => x.resolved);
    c.eventConsequences.splice(drop >= 0 ? drop : 0, 1);
  }
  return rec;
}

// Unresolved consequences whose time has come. A grievance or debt owed by a
// faction that has since fallen dies with it.
export function pendingFollowUpEvents(c) {
  ensurePhase7State(c);
  return c.eventConsequences.filter(x => !x.resolved && x.dueAge <= (c.age || 0) &&
    (!x.faction || isSurvivingFaction(c, x.faction)));
}

// The consequence returns: narrate it with FOLLOWUP_CONSEQUENCE_PROSE and
// carry it into the faction's regard and the player's fortunes.
export function triggerFollowUpEvent(c, rng = null, { consequence = null } = {}) {
  const r = rng || worldEventStream(c, "follow-up");
  const due = consequence ? [consequence] : pendingFollowUpEvents(c);
  const x = due[0];
  if (!x) return null;
  const here = locAt(c, c.location);
  const site = here?.name || x.siteName || "the crossroads";
  const text = P.formatProse(P.FOLLOWUP_CONSEQUENCE_PROSE[x.kind], {
    actor: x.actor || "your rival", faction: x.factionName || factionName(c, x.faction) || "their elders", site, item: x.item || "relic",
  });
  const lines = [text];
  const delta = RELATION_SHIFT[x.kind][1];
  if (x.faction) shiftFactionRelation(c, x.faction, delta);
  switch (x.kind) {
    case "spared_rival": {
      const gift = 10 + (c.realm || 0) * 12 + r.randint(0, 10);
      c.spiritStones = (c.spiritStones || 0) + gift; c.reputation = (c.reputation || 0) + 2; c.karma = (c.karma || 0) + 2;
      lines.push(`The token holds ${gift} spirit stones and a sealed note of thanks. (+${gift} stones, +2 reputation)`);
      break;
    }
    case "slain_rival": {
      const fine = Math.min(c.spiritStones || 0, 15 + (c.realm || 0) * 10);
      c.spiritStones = Math.max(0, (c.spiritStones || 0) - fine);
      c.reputation = Math.max(0, (c.reputation || 0) - 1);
      lines.push(fine ? `You pay ${fine} spirit stones in blood-price to keep the grievance from becoming a vendetta.` : "You have nothing to pay; the envoys leave with cold eyes and a promise to return.");
      break;
    }
    case "backed_house": {
      const herbs = 2 + r.randint(0, 4), stones = 15 + (c.realm || 0) * 10;
      c.herbs = (c.herbs || 0) + herbs; c.spiritStones = (c.spiritStones || 0) + stones;
      lines.push(`You leave with ${herbs} spirit herbs and ${stones} spirit stones from their stores.`);
      break;
    }
    case "defied_court": {
      if (c.nobility) c.nobility.courtFavor = clamp((c.nobility.courtFavor || 0) - 6, -100, 100);
      c.happiness = clamp((c.happiness || 50) - 3, 0, 100);
      lines.push("Your court favor dims under the censors' scrutiny.");
      break;
    }
    case "relic_fame": {
      c.reputation = (c.reputation || 0) + 3;
      lines.push("Your name rises in the teahouses, for better and for worse. (+3 reputation)");
      break;
    }
  }
  x.resolved = true;
  x.resolvedAge = c.age || 0;
  x.resolvedText = text;
  return { id: "followup_" + x.kind + "_" + (c.age || 0), auto: true, followUp: true, consequence: x, text: lines };
}

/* ============================ battle records ============================ */

// rec: { opponent, nid, realm, faction, outcome: victory|defeat|draw|fled, fate: spared|slain|null, kind, site, note }
export function recordBattle(c, rec = {}) {
  ensurePhase7State(c);
  const site = rec.site ?? c.location ?? null;
  const entry = {
    id: "br" + (c.age || 0) + "_" + c.battleRecords.length,
    age: c.age || 0, year: presentYear(c), kind: rec.kind || "duel",
    opponent: rec.opponent || "an unnamed foe", nid: rec.nid ?? null, title: rec.title || null, realm: rec.realm ?? null,
    faction: rec.faction || null, factionName: rec.faction ? factionName(c, rec.faction) : null,
    outcome: rec.outcome || "draw", fate: rec.fate || null, site, siteName: locAt(c, site)?.name || null,
    rank: rec.rank ?? null, note: rec.note || null,
  };
  c.battleRecords.push(entry);
  if (c.battleRecords.length > MAX_BATTLES) c.battleRecords.splice(0, c.battleRecords.length - MAX_BATTLES);
  return entry;
}
export const battleOutcomeOf = msgs => {
  const text = (msgs || []).join("\n");
  if (/You slay the|you prevail|You win/i.test(text)) return "victory";
  if (/strikes you down|escape with your life/i.test(text)) return "defeat";
  if (/wisely flee/i.test(text)) return "fled";
  return "draw";
};

/* ========================== world-aware events ========================== *
 * Each card carries a `world` eligibility spec; events.js draws them from a
 * side stream after the ordinary yearly events, so the existing random stream
 * is untouched. Opponents come from the real census rankings. */
const ranked = c => c._rankedFoe && c._rankedFoe.age === c.age ? c._rankedFoe : null;
function pickRankedFoe(c) {
  const hit = matchRankedOpponent(c, worldEventStream(c, "ranked-duel"), { hostile: true });
  c._rankedFoe = hit ? { age: c.age, nid: hit.nid, name: hit.name, title: hit.title, realm: hit.realm, realmName: hit.realmName,
    power: hit.power, faction: hit.faction, factionName: hit.factionName, rank: hit.rank, standing: hit.standing } : null;
  return c._rankedFoe;
}
function feudFoe(c) {
  const a = atlasOf(c), house = playerHouseKey(c);
  const feud = (a?.factions?.[house]?.feuds || []).find(t => tieKey(t) && isSurvivingFaction(c, tieKey(t)));
  return feud ? { key: tieKey(feud), name: factionName(c, tieKey(feud)), cause: feud.cause || "an old grievance" } : null;
}
function buriedRelicNear(c) {
  const a = atlasOf(c), loc = locAt(c, c.location);
  if (!a || !loc) return null;
  const tiles = new Set(provinceTiles(c, loc.provinceId).map(l => l.id));
  return (a.artifactProvenance || []).find(p => p.status === "buried" && tiles.has(p.site)) || null;
}
const figureName = (a, id) => (a?.historicalFigures || []).find(p => p.id === id)?.name || null;

export const WORLD_EVENTS = [
  {
    id: "world_ranked_challenge", worldAware: true, weight: 4, minAge: 16, awakened: true, cooldown: 6,
    world: { status: { minRealm: 1 } },
    cond: c => !!pickRankedFoe(c),
    text: c => {
      const f = ranked(c) || pickRankedFoe(c);
      return `${f.title ? f.title + " " : ""}${f.name} of the ${f.factionName || "free cultivators"} — ranked ${f.rank} among the realm's living cultivators at ${f.realmName} — sends you a formal challenge to test your Dao.`;
    },
    choices: [
      {
        label: "Accept the duel", oddsNote: "Combat depends on your Power, HP, Luck and Soul Sense, and the opponent’s strength",
        result: (c, rng, A) => {
          const f = ranked(c) || pickRankedFoe(c);
          if (!f) return "The challenger never arrives.";
          // Fought directly (not through A.fight) so the record carries the rival's rank and faction.
          const rawMsgs = E.fight(c, rng, [f.name, f.power, (f.realm + 1) * 8, "rogue"]);
          const outcome = battleOutcomeOf(rawMsgs);
          const base = { opponent: f.name, nid: f.nid, title: f.title, realm: f.realm, faction: f.faction, rank: f.rank, kind: "ranked duel" };
          if (outcome !== "victory" || !c.alive) {
            recordBattle(c, { ...base, outcome });
            return ["You meet the challenger on the dueling stage."].concat(rawMsgs);
          }
          // Replace lethal kill wording before presenting the spare/end choice.
          const duelMsgs = rawMsgs.map(m => String(m).replace(/you slay|strike down|slain|falls dead|cuts down/gi, "you overwhelm"));
          return {
            speaker: f.name, text: ["You meet the challenger on the dueling stage."].concat(duelMsgs.map(m => m.trim()), [`${f.name} kneels in the dust, disarmed and defeated. The crowd waits for your verdict.`]).join(" "),
            choices: [
              { label: "Spare them", result: (c2) => {
                recordBattle(c2, { ...base, outcome, fate: "spared" });
                recordEventConsequence(c2, { kind: "spared_rival", actor: f.name, actorNid: f.nid, faction: f.faction });
                c2.reputation = (c2.reputation || 0) + 2; c2.karma = (c2.karma || 0) + 3;
                return `You lower your blade. ${f.name} bows deeply and withdraws; the ${f.factionName || "realm"} will remember your mercy.`;
              } },
              { label: "End them", result: (c2) => {
                recordBattle(c2, { ...base, outcome, fate: "slain" });
                recordEventConsequence(c2, { kind: "slain_rival", actor: f.name, actorNid: f.nid, faction: f.faction });
                const npc = (worldOf(c2)?.npcs || []).find(n => n.nid === f.nid);
                if (npc) { npc.alive = false; npc.causeOfDeath = "slain in a duel by " + c2.name; }
                c2.karma = (c2.karma || 0) - 4; c2.reputation = (c2.reputation || 0) + 3;
                return `${f.name} falls. Their name is struck from the living rankings, and the ${f.factionName || "realm"} will not forget.`;
              } },
            ],
          };
        },
      },
      { label: "Decline with courtesy", result: (c) => { c.reputation = Math.max(0, (c.reputation || 0) - 1); return "You send back a polite refusal. Some whisper of cowardice; you call it patience."; } },
    ],
  },
  {
    id: "world_house_feud", worldAware: true, weight: 3, minAge: 14, cooldown: 10,
    world: { family: { house: true }, alliances: { feuds: true }, factions: { rival: true } },
    text: c => {
      const foe = feudFoe(c), house = factionName(c, playerHouseKey(c));
      return `The old feud between ${house} and ${foe?.name || "its rivals"} — born of ${foe?.cause || "an old grievance"} — flares again. Your elders ask whether you will stand with the house.`;
    },
    choices: [
      { label: "Stand with your house", result: (c) => {
        const key = playerHouseKey(c), foe = feudFoe(c);
        recordEventConsequence(c, { kind: "backed_house", faction: key, actor: foe?.name });
        if (foe) shiftFactionRelation(c, foe.key, -10);
        if (c.clan) c.clan.standing = clamp((c.clan.standing || 0) + 3, 0, 100);
        recordBattle(c, { opponent: (foe?.name || "rival") + " retainers", faction: foe?.key, outcome: "victory", kind: "house feud skirmish" });
        return `You ride with ${factionName(c, key)}'s retainers and drive back the ${foe?.name || "rival"} skirmishers. The house will remember who answered.`;
      } },
      { label: "Keep your distance", result: (c) => { const key = playerHouseKey(c); shiftFactionRelation(c, key, -5); return "You stay out of it. The house elders note your absence."; } },
    ],
  },
  {
    id: "world_court_levy", worldAware: true, weight: 3, minAge: 16, cooldown: 12,
    world: { status: { nobility: true }, factions: { surviving: "throne" } },
    text: c => `An imperial censor arrives in ${locAt(c, c.location)?.name || "your fief"} with a levy from the Dragon Throne: grain, stones and sons for the frontier banners.`,
    choices: [
      { label: "Pay the levy", result: (c) => {
        const due = Math.min(c.spiritStones || 0, 20 + (c.realm || 0) * 10);
        c.spiritStones = Math.max(0, (c.spiritStones || 0) - due);
        if (c.nobility) c.nobility.courtFavor = clamp((c.nobility.courtFavor || 0) + 5, -100, 100);
        shiftFactionRelation(c, "throne", 5);
        return `You pay ${due} spirit stones. The censor's seal comes down with approval.`;
      } },
      { label: "Defy the censor", result: (c) => {
        recordEventConsequence(c, { kind: "defied_court", faction: "throne" });
        c.reputation = (c.reputation || 0) + 1;
        return "You send the censor away empty-handed. The local gentry admire your nerve; the capital will not.";
      } },
    ],
  },
  {
    id: "world_buried_relic", worldAware: true, weight: 3, minAge: 14, awakened: true, cooldown: 8,
    world: { history: { ruins: true } },
    cond: c => !!buriedRelicNear(c),
    text: c => {
      const rec = buriedRelicNear(c), a = atlasOf(c);
      const maker = figureName(a, rec?.creator) || "a forgotten master";
      return `Local diggers whisper that ${rec?.name || "an ancient treasure"}, forged by ${maker}, still lies buried at ${locAt(c, rec?.site)?.name || "the old ruins"}.`;
    },
    choices: [
      { label: "Unearth the relic", result: (c, rng, A) => {
        const rec = buriedRelicNear(c);
        const site = rec ? locAt(c, rec.site) : null;
        if (!rec || site?.relic?.foundBy) return "The ruin has already been stripped bare.";
        const year = presentYear(c);
        const lifeId = (c.inheritanceSeed ?? c.name) + "|" + c.name;
        rec.status = "recovered";
        const prevOwner = (rec.owners || []).at(-1);
        if (prevOwner && prevOwner.to == null) prevOwner.to = year;
        (rec.owners ||= []).push({ figure: null, lifeId, name: c.name, from: year, to: null, how: "recovered", player: true });
        if (site?.relic) {
          site.relic.foundBy = c.name;
          site.relic.foundYear = year;
          site.relic.foundLifeId = lifeId;
        }
        ensurePhase7State(c);
        c.recoveredRelics.push({ id: rec.id, key: rec.key, name: rec.name, year, age: c.age, site: rec.site, lifeId });
        const lines = [`You dig through the collapsed vault and lift out ${rec.name}.`];
        if (rec.key && D.ARTIFACT_BY_KEY?.[rec.key] && !(c.artifacts || []).includes(rec.key)) lines.push(...asList(E.acquireArtifact(c, rec.key)));
        else A.stones(20 + (c.realm || 0) * 10);
        recordEventConsequence(c, { kind: "relic_fame", item: rec.name, site: rec.site });
        return lines;
      } },
      { label: "Leave the dead in peace", result: (c) => { c.karma = (c.karma || 0) + 1; return "You burn incense at the ruin's edge and move on."; } },
    ],
  },
  {
    id: "world_war_memory", worldAware: true, weight: 2, minAge: 10, cooldown: 15,
    world: { history: { wars: true } },
    auto: (c) => {
      const a = atlasOf(c), loc = locAt(c, c.location);
      const ids = new Set(loc ? provinceTiles(c, loc.provinceId).map(l => l.id) : []);
      const war = (a?.events || []).filter(e => isBattleEvent(e) && ids.has(e.site)).at(-1)
        || (a?.events || []).filter(isBattleEvent).at(-1);
      c.comprehension = Math.min(160, (c.comprehension || 0) + 1);
      return `An old veteran at ${loc?.name || "the roadside"} tells of Year ${war?.year ?? "?"}: ${war?.text || "a war half the realm has forgotten"} You walk away a little wiser. (+1 Comprehension)`;
    },
  },
];

/* ================================ codex ================================= */

export function isBattleEvent(e) {
  return !!e && (BATTLE_KINDS.has(e.kind) || (!e.kind && BATTLE_TEXT.test(e.text || "")));
}
const entry = (section, id, title, extra = {}) => ({ section, id: section + ":" + id, title, subtitle: "", text: "", tags: [], facts: [], ...extra });
const realmLabel = r => D.REALMS?.[r]?.[0] || "Mortal";

function figureEntries(c, a) {
  const out = [];
  const sur = worldOf(c)?.imperialSurname || a.foundingSurname || null;
  for (const p of a.historicalFigures || []) {
    const name = p.imperial && sur && !p.surname ? sur + " " + p.name : p.name;
    const life = p.born + "–" + (p.died ?? "present");
    out.push(entry("people", p.id, name, {
      subtitle: [p.title || p.role, factionName(c, p.faction)].filter(Boolean).join(" · "),
      year: p.born, text: (p.deeds || []).join(" "),
      tags: [p.role, p.fate, p.priorLife ? "prior life" : null, p.imperial ? "imperial" : null, p.faction, p.died == null ? "living" : "dead",
        p.species || null].filter(Boolean).map(String),
      facts: [["Life", life], ["Realm", p.realmName || realmLabel(p.realm)], ["Faction", factionName(c, p.faction) || "—"],
        ["Fate", p.fate || (p.died == null ? "living" : "—")], ["Children", String(p.childIds?.length || 0)]],
      locId: p.home ?? null, ref: p.id,
    }));
  }
  return out;
}

export function buildWorldCodex(c) {
  const w = worldOf(c), a = w?.atlas;
  const sections = Object.fromEntries(P.WORLD_CODEX_SECTIONS.map(s => [s.key, { ...s, entries: [] }]));
  if (!a) return { sections: P.WORLD_CODEX_SECTIONS.map(s => sections[s.key]), entries: [], year: 0 };
  const locs = w.locations || [];
  const locName = id => locs[id]?.name || "";
  const year = presentYear(c);

  // Timelines: founding & history events, the living chronicle, prior lives.
  const T = sections.timelines.entries;
  (a.events || []).forEach((e, i) => T.push(entry("timelines", "ev" + i, "Year " + e.year + " · " + (e.kind ? e.kind.replace(/_/g, " ") : factionName(c, e.key) || "chronicle"), {
    year: e.year, text: e.text, subtitle: locName(e.site),
    tags: [e.kind, e.key, e.other, isBattleEvent(e) ? "battle" : null, e.year > a.years ? "present age" : "history"].filter(Boolean),
    facts: [["Year", String(e.year)], ["Site", locName(e.site) || "—"], ["Faction", factionName(c, e.key) || "—"]], locId: e.site ?? null,
  })));
  (w.livingWorld?.chronicle || []).forEach((e, i) => T.push(entry("timelines", "lw" + i, "Year " + (a.years + (e.year ?? 0)) + " · " + String(e.kind || "living world").replace(/_/g, " "), {
    year: a.years + (e.year ?? 0), text: e.text || "", subtitle: locName(e.site), tags: [e.kind, "living world", "present age"].filter(Boolean), locId: e.site ?? null,
  })));
  T.sort((x, y) => (x.year ?? 0) - (y.year ?? 0));

  // People: recorded lives (including prior incarnations) and today's ranked cultivators.
  sections.people.entries.push(...figureEntries(c, a));
  for (const r of worldRankings(c, { limit: 30 }).overall) sections.people.entries.push(entry("people", "npc" + r.nid, r.name, {
    subtitle: [r.title, r.factionName].filter(Boolean).join(" · "), text: `Ranked ${r.rank} among living cultivators (${r.realmName}, power ${r.power}).`,
    tags: ["living", "ranked", r.category, r.faction].filter(Boolean), facts: [["Rank", String(r.rank)], ["Realm", r.realmName], ["Power", String(r.power)]],
    locId: r.home, year,
  }));

  // Family trees.
  for (const t of a.familyTrees || []) {
    const members = t.members.map(id => (a.historicalFigures || []).find(p => p.id === id)).filter(Boolean);
    sections.trees.entries.push(entry("trees", t.id, (t.surname ? "House of " + t.surname : factionName(c, t.faction)) + " line", {
      subtitle: factionName(c, t.faction), text: members.slice(0, 16).map(p => p.name + " (gen " + (p.generation ?? 0) + ")").join(", "),
      tags: ["family tree", t.faction, t.surname].filter(Boolean), facts: [["Generations", String(t.generations)], ["Members", String(t.members.length)],
        ["Founder", figureName(a, t.founder) || "—"], ["Heads", (t.heads || []).map(id => figureName(a, id)).filter(Boolean).join(", ") || "—"]],
    }));
  }
  if (c?.familyTree?.nodes?.length) sections.trees.entries.push(entry("trees", "player", c.familyTree.dynastyName || "Your family", {
    subtitle: "Your own line", text: c.familyTree.nodes.slice(0, 20).map(n => n.name + (n.kin ? " (" + n.kin + ")" : "")).join(", "),
    tags: ["family tree", "player", c.familyTree.surname].filter(Boolean), facts: [["Members", String(c.familyTree.nodes.length)]],
  }));

  // Territories: provinces with domain control, veins, natural borders, forbidden zones and isles.
  for (const p of a.provinces || []) {
    const tiles = locs.filter(l => l.provinceId === p.id);
    const control = {};
    for (const l of tiles) if (l.domain) control[l.domain] = (control[l.domain] || 0) + 1;
    const top = Object.entries(control).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, n]) => factionName(c, k) + " " + n);
    const veins = tiles.reduce((s, l) => s + (l.vein || 0), 0) / Math.max(1, tiles.length);
    sections.territories.entries.push(entry("territories", "prov" + p.id, p.name, {
      subtitle: p.cn || "", text: "Domain control: " + (top.join(" · ") || "unclaimed") + ".",
      tags: ["province", ...Object.keys(control)], locId: p.seat,
      facts: [["Seat", locName(p.seat)], ["Tiles", String(tiles.length)], ["Regions", String(p.regions?.length || 0)], ["Mean vein grade", veins.toFixed(1)],
        ["Population", String(tiles.reduce((s, l) => s + (l.population?.mortal || 0) + (l.population?.cultivator || 0), 0))]],
    }));
  }
  for (const v of a.veinNetwork || []) sections.territories.entries.push(entry("territories", v.id, v.element + " dragon-vein", {
    subtitle: "Grade " + v.grade, text: "Runs through " + v.nodes.map(locName).filter(Boolean).slice(0, 6).join(", ") + ".",
    tags: ["vein", v.element.toLowerCase()], facts: [["Grade", String(v.grade)], ["Nodes", String(v.nodes.length)]], locId: v.nodes[0],
  }));
  for (const z of a.forbiddenZones || []) sections.territories.entries.push(entry("territories", z.id, z.name, {
    subtitle: (z.cn || "") + " · forbidden", text: z.blurb || "", tags: ["forbidden", "wilderness"], facts: [["Danger", String(z.danger)], ["Tiles", String(z.tiles.length)]], locId: z.tiles[0],
  }));
  for (const b of a.naturalBorders || []) if (b.interprovincial) sections.territories.entries.push(entry("territories", b.id, b.kind + " border: " + b.between.join(" / "), {
    text: "A natural " + b.kind + " border between " + b.between.join(" and ") + ".", tags: ["border", b.kind], locId: b.tiles?.[0] ?? null,
  }));
  for (const i of a.islands || []) sections.territories.entries.push(entry("territories", i.id, i.name, {
    subtitle: i.cn || "", text: "An isle held by " + ((a.overseas || []).find(o => o.key === i.civ)?.name || "its own people") + ".", tags: ["island", i.civ].filter(Boolean), locId: i.port,
  }));
  sections.territories.mapSvg = territorialMapSvg(w);

  // Factions: status, ties, feuds, vassals, live diplomacy and your standing with them.
  for (const f of Object.values(a.factions || {})) {
    const status = factionStatus(c, f.key);
    const ties = (f.marriageTies || []).map(tieKey).filter(Boolean).map(k => factionName(c, k));
    const feuds = (f.feuds || []).map(tieKey).filter(Boolean).map(k => factionName(c, k));
    const dip = diplomacyOf(c, f.key).map(d => factionName(c, d.other) + " (" + d.stance.replace(/_/g, " ") + ")");
    const rel = c?.factionRelations?.[f.key];
    sections.factions.entries.push(entry("factions", f.key, f.name, {
      subtitle: f.kind + " · " + status, year: f.founded, locId: f.seat,
      text: [ties.length ? "Marriage ties: " + ties.join(", ") + "." : "", feuds.length ? "Feuds: " + feuds.join(", ") + "." : "",
        dip.length ? "Diplomacy: " + dip.slice(0, 8).join(", ") + "." : ""].filter(Boolean).join(" "),
      tags: [f.kind, status, f.patron ? "vassal" : null, feuds.length ? "feud" : null, ties.length ? "marriage" : null].filter(Boolean),
      facts: [["Kind", f.kind], ["Status", status], ["Founded", "Year " + f.founded], ["Strength", String(f.strength ?? "—")],
        ["Patron", f.patron ? factionName(c, f.patron) : "—"], ["Seat", locName(f.seat)], ["Your standing", rel == null ? "—" : String(rel)],
        ["Vassals", (f.vassals || []).map(v => v.name).join(", ") || "—"], ["Schisms", String(f.schisms?.length || 0)]],
    }));
  }

  // Regional histories: per region chronicles, monuments, tombs and local conditions.
  for (const r of a.regions || []) {
    const tiles = locs.filter(l => l.regionId === r.id), ids = new Set(tiles.map(l => l.id));
    const mons = (a.monuments || []).filter(m => ids.has(m.site));
    const tombs = (a.tombs || []).filter(t => ids.has(t.site));
    const events = (a.events || []).filter(e => ids.has(e.site));
    const prosperity = tiles.reduce((s, l) => s + (l.prosperity || 0), 0) / Math.max(1, tiles.length);
    const unrest = tiles.reduce((s, l) => s + (l.unrest || 0), 0) / Math.max(1, tiles.length);
    sections.regions.entries.push(entry("regions", "rg" + r.id, r.name, {
      subtitle: [(a.provinces || []).find(p => p.id === r.provinceId)?.name, r.climate, r.zone].filter(Boolean).join(" · "),
      text: [events.slice(-3).map(e => "Year " + e.year + ": " + e.text).join(" "), mons.map(m => m.text).join(" "), tombs.map(t => t.name).join(", ")].filter(Boolean).join(" "),
      tags: ["region", r.climate, r.zone, r.island ? "island" : null, mons.length ? "monument" : null, tombs.length ? "tomb" : null].filter(Boolean),
      facts: [["Tiles", String(tiles.length)], ["Events", String(events.length)], ["Monuments", String(mons.length)], ["Tombs", String(tombs.length)],
        ["Prosperity", prosperity.toFixed(0)], ["Unrest", unrest.toFixed(0)]], locId: tiles[0]?.id ?? null,
    }));
  }
  for (const m of a.monuments || []) sections.regions.entries.push(entry("regions", m.id, m.name, {
    subtitle: "Monument · " + locName(m.site), year: m.year, text: m.text || "", tags: ["monument", m.faction, m.priorLife ? "prior life" : null].filter(Boolean), locId: m.site,
  }));
  for (const t of a.tombs || []) sections.regions.entries.push(entry("regions", t.id, t.name, {
    subtitle: "Tomb · " + locName(t.site), year: t.year, text: t.text || "", tags: ["tomb", t.faction, t.sealed ? "sealed" : "open", t.priorLife ? "prior life" : null].filter(Boolean), locId: t.site,
  }));

  // Artifacts and manuals: creators, ownership chains, status.
  for (const p of a.artifactProvenance || []) sections.artifacts.entries.push(entry("artifacts", p.id, p.name, {
    subtitle: p.kind + " · " + p.status, year: p.created,
    text: (p.note || "") + " Owners: " + (p.owners || []).map(o => o.name + (o.how ? " (" + o.how + ")" : "")).join(" → ") + ".",
    tags: ["artifact", p.kind, p.status, p.faction].filter(Boolean), locId: p.site ?? null,
    facts: [["Creator", figureName(a, p.creator) || "—"], ["Created", "Year " + p.created], ["Status", p.status], ["Owners", String(p.owners?.length || 0)], ["Site", locName(p.site) || "—"]],
  }));
  for (const p of a.manualProvenance || []) sections.artifacts.entries.push(entry("artifacts", p.id, p.title, {
    subtitle: "manual · " + p.status, year: p.created,
    text: (p.method ? "Teaches the " + p.method + ". " : "") + "Owners: " + (p.owners || []).map(o => o.name).join(" → ") + ".",
    tags: ["manual", p.status, p.faction].filter(Boolean), locId: p.site ?? null,
    facts: [["Creator", figureName(a, p.creator) || "—"], ["Created", "Year " + p.created], ["Status", p.status]],
  }));

  // Battle records: historic wars and coups, living-world upheavals, the player's own duels.
  (a.events || []).forEach((e, i) => {
    if (!isBattleEvent(e)) return;
    sections.battles.entries.push(entry("battles", "ev" + i, "Year " + e.year + " · " + [factionName(c, e.key), factionName(c, e.other)].filter(Boolean).join(" vs "), {
      year: e.year, text: e.text, subtitle: locName(e.site), tags: ["battle", e.kind || "clash", e.key, e.other].filter(Boolean), locId: e.site ?? null,
    }));
  });
  const pol = w.livingWorld?.politics || {};
  for (const [kind, list] of [["rebellion", pol.rebellions], ["throne challenge", pol.throneChallenges], ["border shift", pol.borderShifts]]) {
    (list || []).forEach((x, i) => sections.battles.entries.push(entry("battles", kind.replace(/ /g, "_") + i, kind[0].toUpperCase() + kind.slice(1) + (x.year != null ? " · Year " + (a.years + x.year) : ""), {
      year: x.year != null ? a.years + x.year : year, text: x.text || [x.rebel, x.challenger, x.faction, x.from, x.to, x.target].filter(Boolean).map(k => factionName(c, k) || k).join(" · "),
      tags: ["battle", kind, "living world"], locId: x.site ?? null,
    })));
  }
  for (const b of c?.battleRecords || []) sections.battles.entries.push(entry("battles", b.id, (b.outcome === "victory" ? "Victory over " : b.outcome === "defeat" ? "Defeat by " : "Clash with ") + b.opponent, {
    year: b.year, subtitle: [b.kind, b.siteName].filter(Boolean).join(" · "),
    text: `At age ${b.age} you fought ${b.opponent}${b.factionName ? " of the " + b.factionName : ""}${b.fate ? " and " + b.fate + " them" : ""}.`,
    tags: ["battle", "personal", b.kind, b.outcome, b.fate].filter(Boolean), locId: b.site,
  }));

  // Expedition discoveries: your own, then those inherited from earlier lives in this world.
  const disc = [...(c?.worldDiscoveries || []).map(d => ({ ...d, inherited: false })), ...(w.reuse?.discoveries || []).map(d => ({ ...d, inherited: true }))];
  for (const d of disc) sections.discoveries.entries.push(entry("discoveries", (d.inherited ? "past_" : "") + d.id, d.name || d.kind, {
    subtitle: [d.kind, locName(d.locId), d.inherited ? "found in a former life" : null].filter(Boolean).join(" · "), year: d.year, text: d.text || "",
    tags: ["discovery", d.kind, d.inherited ? "prior life" : "this life"].filter(Boolean), locId: d.locId ?? null,
  }));
  for (const rel of c?.recoveredRelics || []) sections.discoveries.entries.push(entry("discoveries", "relic_" + rel.id, rel.name, {
    subtitle: "recovered relic · " + locName(rel.site), year: rel.year, text: "Recovered from the ruins at age " + rel.age + ".", tags: ["discovery", "relic", "this life"], locId: rel.site,
  }));

  const list = P.WORLD_CODEX_SECTIONS.map(s => sections[s.key]);
  for (const s of list) for (const e of s.entries) {
    e.haystack = [e.title, e.subtitle, e.text, ...e.tags, ...e.facts.flat()].join(" ").toLowerCase();
  }
  return { sections: list, entries: list.flatMap(s => s.entries), year, territorialMap: sections.territories.mapSvg || "" };
}

// Compact inline SVG territorial map for the World Codex Territories section.
export function territorialMapSvg(world) {
  const locs = world?.locations, a = world?.atlas;
  if (!locs?.length || !a) return "";
  const R = 7, dx = R * 1.85, dy = R * 1.62;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const pts = locs.map(l => {
    const x = dx * ((l.q || 0) + (l.r || 0) / 2), y = dy * (l.r || 0);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    return [l, x, y];
  });
  const pad = R * 2.2;
  const w = Math.max(120, Math.round(maxX - minX + pad * 2));
  const h = Math.max(100, Math.round(maxY - minY + pad * 2));
  const colorFor = l => {
    if (l.isIsland) return "#3e6274";
    const key = l.controlSect || l.domain || "throne";
    if (l.independent) return "#7a4950";
    if (key === "throne") return "#a3803c";
    return `hsl(${hashStr(key) % 360} 36% 36%)`;
  };
  const hexes = pts.map(([l, x, y]) =>
    `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(R * 0.85).toFixed(1)}" fill="${colorFor(l)}" stroke="${l.isCapital ? "#f4d37e" : "rgba(0,0,0,0.35)"}" stroke-width="${l.isCapital ? 1.5 : 0.6}"><title>${String(l.name || "").replace(/[<>&"]/g, "")} (${String(a.factions?.[l.domain]?.name || l.domain || "wild").replace(/[<>&"]/g, "")})</title></circle>`
  ).join("");
  return `<svg class="wcodex-map" viewBox="${(minX - pad).toFixed(1)} ${(minY - pad).toFixed(1)} ${w} ${h}" role="img" aria-label="Territorial map of the continent">${hexes}</svg>`;
}

// query: words match by substring; `tag:x` (or `#x`) must match a tag;
// `section:x` limits the search. opts: { section | sections, tags, limit }.
export function searchWorldCodex(c, query = "", opts = {}) {
  const codex = opts.codex || buildWorldCodex(c);
  const words = [], tags = [...asList(opts.tags).map(t => String(t).toLowerCase())];
  let sections = opts.sections ? asList(opts.sections) : opts.section ? [opts.section] : null;
  for (const raw of String(query || "").toLowerCase().split(/\s+/).filter(Boolean)) {
    // Multi-word tags are written with underscores: tag:great_house.
    if (raw.startsWith("tag:") || raw.startsWith("#")) tags.push(raw.replace(/^(tag:|#)/, ""));
    else if (raw.startsWith("section:")) sections = [...(sections || []), raw.slice(8)];
    else words.push(raw);
  }
  const wanted = sections ? new Set(sections) : null;
  const hits = [];
  for (const e of codex.entries) {
    if (wanted && !wanted.has(e.section)) continue;
    if (tags.length && !tags.every(t => e.tags.some(x => { const v = String(x).toLowerCase(); return v.includes(t) || v.includes(t.replace(/_/g, " ")); }))) continue;
    if (!words.every(wd => e.haystack.includes(wd))) continue;
    const title = e.title.toLowerCase();
    const score = words.reduce((s, wd) => s + (title.startsWith(wd) ? 6 : title.includes(wd) ? 3 : 1), 0);
    hits.push({ e, score });
  }
  hits.sort((x, y) => y.score - x.score || (x.e.year ?? 0) - (y.e.year ?? 0));
  const limit = opts.limit ?? 50;
  return hits.slice(0, limit).map(h => h.e);
}
export function worldCodexCounts(c, codex = null) {
  const built = codex || buildWorldCodex(c);
  return Object.fromEntries(built.sections.map(s => [s.key, s.entries.length]));
}

/* ============================ world preview ============================= */

// A fast structured preview of the world a config would generate: same seed,
// same settings, same continent. `history: false` skips the Phase 4 pass.
export function previewWorld(config = {}, { history = true } = {}) {
  const cfg = W.normalizeWorldConfig(config);
  const seed = cfg.seed ?? hashStr("preview|" + JSON.stringify(cfg));
  const world = W.generateWorld(new E.RNG(seed), { ...cfg, seed, history });
  const a = world.atlas, locs = world.locations;
  const kinds = {};
  for (const f of Object.values(a.factions)) {
    const k = f.fell != null || f.dispossessed ? "Fallen & dispossessed" : f.kind;
    kinds[k] = (kinds[k] || 0) + 1;
  }
  const grades = [1, 2, 3, 4, 5].map(g => locs.filter(l => Math.round(l.vein || 0) === g).length);
  const elements = {};
  for (const v of a.veinNetwork || []) elements[v.element] = (elements[v.element] || 0) + 1;
  const pop = locs.reduce((s, l) => s + (l.population?.mortal || 0), 0), cult = locs.reduce((s, l) => s + (l.population?.cultivator || 0), 0);
  const era = cfg.startingEra ? D.ERA_BY_KEY[cfg.startingEra] : null;
  const highlights = [
    a.provinces?.length ? `${a.provinces.length} provinces under the ${a.foundingSurname ? a.foundingSurname + " " : ""}Dragon Throne, unified in Year ${a.unification}.` : null,
    a.mountainRanges?.[0] ? `The ${a.mountainRanges[0].name} divides the land; ${a.forbiddenZones?.length || 0} forbidden wilds and ${a.islands?.length || 0} isles lie beyond.` : null,
    a.blessedLands?.length ? `${a.blessedLands.length} blessed lands, led by the ${a.blessedLands[0].name} (grade ${a.blessedLands[0].grade}).` : null,
    a.lostSects?.length ? `Lost sects: ${a.lostSects.map(x => x.name).join(", ")}.` : null,
    a.fallenHouses?.length ? `${a.fallenHouses.length} fallen or dispossessed orders haunt the chronicles.` : null,
    a.historicalFigures?.length ? `${a.historicalFigures.length} recorded lives across ${a.familyTrees?.length || 0} family trees.` : null,
    ...W.SETTING_KEYS.filter(k => cfg[k] !== "standard").map(k => P.WORLD_SETTING_PRESETS[k]?.[cfg[k]]).filter(Boolean),
    era ? `Births open in the ${era[1]} (${era[2]}): ${era[3]}` : null,
  ].filter(Boolean);
  return {
    seed, size: a.size, years: a.years, settings: W.worldSettingsOf(world), startingEra: cfg.startingEra,
    era: era ? { key: era[0], name: era[1], cn: era[2], blurb: era[3] } : null,
    tiles: locs.length, provinces: (a.provinces || []).map(p => ({ id: p.id, name: p.name, tiles: p.tiles })),
    regions: a.regions?.length || 0,
    factions: { total: Object.keys(a.factions).length, byKind: kinds },
    veins: { meanGrade: +(locs.reduce((s, l) => s + (l.vein || 0), 0) / Math.max(1, locs.length)).toFixed(2), byGrade: grades, lines: a.veinNetwork?.length || 0, elements, blessedLands: a.blessedLands?.length || 0 },
    population: { mortal: pop, cultivator: cult },
    meanUnrest: +(locs.reduce((s, l) => s + (l.unrest || 0), 0) / Math.max(1, locs.length)).toFixed(1),
    meanProsperity: +(locs.reduce((s, l) => s + (l.prosperity || 0), 0) / Math.max(1, locs.length)).toFixed(1),
    politics: (() => {
      const stances = Object.values(world.livingWorld?.politics?.diplomacy || {});
      return { rivalries: stances.filter(x => x === "rival").length, alliances: stances.filter(x => x === "allied").length,
        marriagePacts: stances.filter(x => x === "marriage_pact").length,
        meanWarDamage: +(locs.reduce((s, l) => s + (l.economy?.warDamage || 0), 0) / Math.max(1, locs.length)).toFixed(2) };
    })(),
    events: a.events?.length || 0, highlights,
  };
}

/* ========================= cross-life world reuse ======================== */

// Everything a life wrote into its world, small enough to keep across lives:
// the recipe (seed + settings) and the history layered on top of it.
export function previewReusableWorld(entry, advanceYears = 0) {
  if (!entry?.config) return previewWorld({});
  const cfg = W.normalizeWorldConfig(entry.config);
  const world = W.generateWorld(new E.RNG(cfg.seed), cfg);
  applyReusableWorld(world, entry);
  if (advanceYears > 0) advanceReusableWorld({ world }, advanceYears);
  const a = world.atlas, locs = world.locations;
  const byKind = {};
  for (const f of Object.values(a.factions)) if (!f.fell) byKind[f.kind] = (byKind[f.kind] || 0) + 1;
  const pop = locs.reduce((s, l) => { s.mortal += l.population?.mortal || 0; s.cultivator += l.population?.cultivator || 0; return s; }, { mortal: 0, cultivator: 0 });
  const meanVein = locs.reduce((s, l) => s + (l.vein || 0), 0) / Math.max(1, locs.length);
  const meanUnrest = locs.reduce((s, l) => s + (l.unrest || 0), 0) / Math.max(1, locs.length);
  const meanProsperity = locs.reduce((s, l) => s + (l.prosperity || 0), 0) / Math.max(1, locs.length);
  const era = cfg.startingEra ? D.ERA_BY_KEY?.[cfg.startingEra] : null;
  const highlights = (a.events || []).slice(-6).map(e => `Year ${e.year}: ${e.text}`);
  return {
    seed: a.seed, size: a.size, years: a.years + (world.year || 0), config: cfg, tiles: locs.length,
    reusedName: entry.name, lives: (entry.priorLives || []).length, elapsedYears: world.year || 0,
    era: era ? { key: era[0], name: era[1], cn: era[2] } : null,
    provinces: (a.provinces || []).map(p => ({ id: p.id, name: p.name, cn: p.cn })),
    regions: a.regions?.length || 0,
    factions: { total: Object.values(a.factions).filter(f => !f.fell).length, byKind },
    veins: { meanGrade: +meanVein.toFixed(2), lines: a.veinNetwork?.length || 0, blessedLands: a.blessedLands?.length || 0, secretRealms: a.secretRealms?.length || 0 },
    population: pop, meanUnrest: Math.round(meanUnrest), meanProsperity: Math.round(meanProsperity),
    politics: { rivalries: Object.values(world.livingWorld?.politics?.diplomacy || {}).filter(v => v === "rival" || v === "war").length, meanWarDamage: 0 },
    events: a.events?.length || 0, highlights,
  };
}

export function snapshotReusableWorld(c, { name = null, id = null, previous = null } = {}) {
  const w = worldOf(c), a = w?.atlas;
  if (!a) return null;
  const prev = previous || w.reuse || null;
  const settings = W.worldSettingsOf(w);
  const config = { size: a.size, years: a.years, seed: a.seed >>> 0, ...settings };
  const elapsedYears = w.year || 0;
  const home = locAt(c, c.location);
  const priorLives = [...(prev?.priorLives || [])];
  const curLifeId = c && c.name ? (c.inheritanceSeed ?? c.name) + "|" + c.name : null;
  if (curLifeId && !priorLives.some(p => p.lifeId === curLifeId)) {
    const rels = c.relationships || [];
    priorLives.push({
      lifeId: curLifeId, name: c.name, sex: c.sex || null, realm: c.realm || 0, realmName: realmLabel(c.realm || 0),
      age: c.age || 0, born: a.years + elapsedYears - (c.age || 0), died: c.alive === false ? a.years + elapsedYears : null,
      ascended: !!c.ascended, cause: c.causeOfDeath || null, locId: home?.id ?? c.birthLocId ?? null, house: playerHouseKey(c),
      sectKey: c.sectKey || null, epithet: (c.epithets || []).at?.(-1)?.name || null, battles: (c.battleRecords || []).length,
      parents: rels.filter(r => r.kin === "Father" || r.kin === "Mother").map(r => r.name),
      spouses: rels.filter(r => r.kin === "Wife" || r.kin === "Husband" || r.role === "companion").map(r => r.name),
      children: rels.filter(r => r.kin === "Son" || r.kin === "Daughter" || r.kin === "Child").map(r => r.name),
    });
  }
  const freshEvents = (a.events || []).filter(e => e.year > a.years && !e.reused).slice(-40);
  const landmarks = (w.locations || []).filter(l => l.landmark?.key).map(l => ({ locId: l.id, ...l.landmark }));
  const relics = [...(prev?.relics || [])];
  for (const r of c?.recoveredRelics || []) if (!relics.some(x => x.id === r.id)) relics.push({ ...r, by: c.name, lifeId: r.lifeId || curLifeId });
  // Also capture travel-only E.recoverRelic recoveries directly from site.relic so none revert to buried.
  for (const l of w.locations || []) {
    if (!l.relic?.foundBy) continue;
    const rid = l.relic.provenance || (a.artifactProvenance || []).find(p => p.kind === "relic" && p.site === l.id)?.id;
    if (rid && !relics.some(x => x.id === rid)) {
      relics.push({
        id: rid, key: l.relic.key, name: D.ARTIFACT_BY_KEY?.[l.relic.key]?.[1] || l.relic.key,
        site: l.id, year: l.relic.foundYear ?? (a.years + elapsedYears), by: l.relic.foundBy,
        lifeId: l.relic.foundLifeId || (l.relic.foundBy === c?.name ? curLifeId : null),
      });
    }
  }
  const discoveries = [...(prev?.discoveries || [])];
  for (const d of c?.worldDiscoveries || []) if (!discoveries.some(x => x.id === d.id)) discoveries.push({ id: d.id, kind: d.kind, name: d.name, locId: d.locId, year: d.year, text: d.text, by: c.name });
  const factionState = {};
  for (const f of Object.values(a.factions)) {
    factionState[f.key] = {
      fell: f.fell ?? null, dispossessed: !!f.dispossessed, strength: f.strength ?? null, kind: f.kind,
      replacedBy: f.replacedBy || null, patron: f.patron ?? null, charter: f.charter ?? null, recognized: !!f.recognized,
      lands: Array.isArray(f.lands) ? f.lands.slice() : null,
      vassals: Array.isArray(f.vassals) ? JSON.parse(JSON.stringify(f.vassals)) : null,
      marriageTies: Array.isArray(f.marriageTies) ? JSON.parse(JSON.stringify(f.marriageTies)) : null,
      feuds: Array.isArray(f.feuds) ? JSON.parse(JSON.stringify(f.feuds)) : null,
    };
  }
  const empireState = w.empire ? {
    sitting: w.empire.sitting ? { ...w.empire.sitting } : null,
    pastSovereigns: Array.isArray(w.empire.pastSovereigns) ? JSON.parse(JSON.stringify(w.empire.pastSovereigns)) : [],
    stability: w.empire.stability, treasury: w.empire.treasury, sovereignCount: w.empire.sovereignCount,
    reignYears: w.empire.reignYears,
  } : null;
  return {
    id: id || prev?.id || "rw_" + a.seed + "_" + hashStr(JSON.stringify(config) + "|" + (c?.name || "")).toString(36),
    name: name || prev?.name || ((w.dynastyName || "Realm") + " · seed " + a.seed),
    // A reused world's calendar already starts at its saved elapsed years.
    version: 2, config, elapsedYears,
    priorLives: priorLives.slice(-MAX_REUSABLE_LIVES),
    events: [...(prev?.events || []).filter(e => !freshEvents.some(f => f.text === e.text && f.year === e.year)), ...freshEvents.map(e => ({ year: e.year, key: e.key, site: e.site, text: e.text, other: e.other ?? null, kind: e.kind || null }))].slice(-80),
    landmarks, relics: relics.slice(-40), discoveries: discoveries.slice(-80),
    borders: (w.locations || []).map(l => l.domain ?? null),
    seats: (w.locations || []).map(l => l.seatOf ?? null),
    strongholds: (w.locations || []).map(l => l.strongholdOf ?? null),
    factionState,
    dynastyReigns: Array.isArray(a.dynasty?.reigns) ? JSON.parse(JSON.stringify(a.dynasty.reigns)) : null,
    imperialSurname: w.imperialSurname || a.foundingSurname || null,
    empireState,
    // Factions raised after the founding (successor houses and halls) are not in the seed.
    extraFactions: Object.values(a.factions).filter(f => f.key.startsWith("dyn_") || (prev?.baseFactionKeys && !prev.baseFactionKeys.includes(f.key)))
      .map(f => JSON.parse(JSON.stringify(f))),
    diplomacy: w.livingWorld?.politics?.diplomacy ? { ...w.livingWorld.politics.diplomacy } : null,
    savedAt: Date.now(),
  };
}

// Restore a saved world's continued history onto its freshly regenerated base.
export function applyReusableWorld(world, entry) {
  if (!world?.atlas || !entry || typeof entry !== "object") return world;
  const a = world.atlas, locs = world.locations;
  if (a.reuseApplied === entry.id) return world;
  const baseFactionKeys = Object.keys(a.factions);
  // Factions raised by later politics come back before borders/seats refer to them.
  for (const f of entry.extraFactions || []) if (f?.key && !a.factions[f.key]) a.factions[f.key] = JSON.parse(JSON.stringify(f));
  for (const [key, st] of Object.entries(entry.factionState || {})) {
    const f = a.factions[key];
    if (!f || !st) continue;
    if (st.fell != null) f.fell = st.fell;
    if (st.dispossessed) f.dispossessed = true;
    if (Number.isFinite(st.strength)) f.strength = st.strength;
    if (st.replacedBy) f.replacedBy = st.replacedBy;
    if (st.patron !== undefined) f.patron = st.patron;
    if (st.charter !== undefined && st.charter !== null) f.charter = st.charter;
    if (st.recognized) f.recognized = true;
    if (Array.isArray(st.lands)) f.lands = st.lands.slice();
    if (Array.isArray(st.vassals)) f.vassals = JSON.parse(JSON.stringify(st.vassals));
    if (Array.isArray(st.marriageTies)) f.marriageTies = JSON.parse(JSON.stringify(st.marriageTies));
    if (Array.isArray(st.feuds)) f.feuds = JSON.parse(JSON.stringify(st.feuds));
  }
  if (entry.diplomacy && world.livingWorld?.politics) world.livingWorld.politics.diplomacy = { ...entry.diplomacy };
  for (const f of entry.extraFactions || []) if (world.livingWorld?.economy?.factions && !world.livingWorld.economy.factions[f.key])
    world.livingWorld.economy.factions[f.key] = { treasury: 120, taxIncome: 0, estateIncome: 0, sectConsumption: 0, netBalance: 0, warDamage: 0 };
  (entry.borders || []).forEach((dom, i) => { if (locs[i] && dom && a.factions[dom]) locs[i].domain = dom; });
  (entry.seats || []).forEach((seatOf, i) => {
    if (!locs[i]) return;
    if (seatOf && a.factions[seatOf]) locs[i].seatOf = seatOf;
    else if (seatOf === null) delete locs[i].seatOf;
  });
  (entry.strongholds || []).forEach((hold, i) => {
    if (!locs[i]) return;
    if (hold && a.factions[hold]) locs[i].strongholdOf = hold;
    else if (hold === null) delete locs[i].strongholdOf;
  });
  if (Array.isArray(entry.dynastyReigns) && a.dynasty) a.dynasty.reigns = JSON.parse(JSON.stringify(entry.dynastyReigns));
  if (entry.imperialSurname) world.imperialSurname = entry.imperialSurname;
  if (entry.empireState) world._reusedEmpireState = JSON.parse(JSON.stringify(entry.empireState));
  for (const lm of entry.landmarks || []) {
    const l = locs[lm.locId];
    if (l && D.LANDMARK_BY_KEY?.[lm.key]) l.landmark = { key: lm.key, builderName: lm.builderName || "a former life", builtAge: lm.builtAge ?? 0, legacy: true };
  }
  const elapsed = Math.max(0, Math.round(entry.elapsedYears || 0));
  for (const e of entry.events || []) a.events.push({ ...e, reused: true });
  a.historicalFigures ||= []; a.tombs ||= []; a.monuments ||= [];
  const lifeFigureById = {}, lifeFigureByName = {};
  for (const life of entry.priorLives || []) {
    const id = "hf" + a.historicalFigures.length;
    if (life.lifeId) lifeFigureById[life.lifeId] = id;
    if (!lifeFigureByName[life.name]) lifeFigureByName[life.name] = id;
    const kinNote = [
      life.parents?.length ? "Child of " + life.parents.join(" & ") : null,
      life.spouses?.length ? "Wed to " + life.spouses.join(", ") : null,
      life.children?.length ? "Parent of " + life.children.join(", ") : null,
    ].filter(Boolean).join("; ");
    a.historicalFigures.push({
      id, lifeId: life.lifeId || null, name: life.name, surname: null, sex: life.sex || "male", faction: life.house || life.sectKey || null, role: "Former incarnation",
      born: life.born ?? a.years, died: life.died, fate: life.ascended ? "ascended" : life.died != null ? (life.cause || "died") : "vanished",
      realm: life.realm || 0, realmName: life.realmName || realmLabel(life.realm || 0), awakened: null, breakthroughs: [],
      parentIds: [], childIds: [], spouseIds: [], kinSummary: kinNote || null, married: null, mentorId: null, rivalIds: [], home: life.locId ?? 0, bloodline: null, generation: 0,
      deeds: [`Lived ${life.age} years and reached ${life.realmName || realmLabel(life.realm || 0)}${life.epithet ? ", remembered as " + life.epithet : ""}.`, ...(kinNote ? [kinNote + "."] : [])],
      priorLife: true,
    });
    const site = life.locId ?? 0;
    if (life.ascended) {
      a.monuments.push({ id: "mn" + a.monuments.length, name: "Ascension Terrace of " + life.name, site, year: life.died ?? a.years + elapsed, figure: id,
        faction: life.house || null, text: `Pilgrims mark the terrace where ${life.name} rose to the Nine Heavens.`, priorLife: true });
    } else if (life.died != null) {
      a.tombs.push({ id: "tb" + a.tombs.length, name: "Tomb of " + life.name, figure: id, site, year: life.died, faction: life.house || null, sealed: false,
        text: `${life.name} was laid to rest at ${locs[site]?.name || "the old road"} after ${life.age} years under heaven.`, priorLife: true });
      if (locs[site] && !locs[site].tomb) locs[site].tomb = a.tombs.at(-1).id;
    }
    if (locs[site]) (locs[site].historicalFigures ||= []).push(id);
  }
  for (const r of entry.relics || []) {
    const rec = (a.artifactProvenance || []).find(p => p.id === r.id);
    if (!rec) continue;
    rec.status = "recovered";
    const site = locs[r.site ?? rec.site];
    if (site?.relic) {
      site.relic.foundBy = r.by || "a former life";
      site.relic.foundYear = r.year;
      if (r.lifeId) site.relic.foundLifeId = r.lifeId;
    }
    const figId = (r.lifeId && lifeFigureById[r.lifeId]) || lifeFigureByName[r.by] || null;
    const prevOwner = (rec.owners || []).at(-1);
    if (prevOwner && prevOwner.to == null && !prevOwner.player && prevOwner.how !== "recovered") prevOwner.to = r.year;
    if (!(rec.owners || []).some(o => (figId && o.figure === figId) || (r.lifeId && o.lifeId === r.lifeId) || (o.name === r.by && (o.how === "recovered" || o.how === "recovered from the ruins"))))
      (rec.owners ||= []).push({ figure: figId, lifeId: r.lifeId || null, name: r.by || "a former life", from: r.year, to: null, how: "recovered" });
  }
  world.year = elapsed;
  if (world.livingWorld) world.livingWorld.lastTickYear = elapsed;
  a.elapsedYears = elapsed;
  a.reuseApplied = entry.id;
  world.reuse = {
    id: entry.id, name: entry.name, lives: (entry.priorLives || []).length, priorLives: entry.priorLives || [],
    discoveries: entry.discoveries || [], relics: entry.relics || [], baseElapsed: elapsed, appliedElapsed: elapsed, baseFactionKeys,
    events: entry.events || [],
  };
  return world;
}

// Let years pass in a reused world before the next birth. The first decades
// run the living-world simulation; the rest pass quietly on the calendar.
export function advanceReusableWorld(c, years = 0, rng = null) {
  const w = worldOf(c);
  if (!w?.atlas || !(years > 0)) return 0;
  const r = rng || new E.RNG(hashStr("advance|" + w.atlas.seed + "|" + (w.year || 0) + "|" + years));
  const simulated = Math.min(Math.round(years), 30);
  const holder = c.world ? c : { world: w, age: 0, location: w.start ?? 0 };
  for (let i = 0; i < simulated; i++) {
    w.year = (w.year || 0) + 1;
    LW.tickLivingWorld(holder, r);
  }
  w.year = (w.year || 0) + Math.max(0, Math.round(years) - simulated);
  w.atlas.elapsedYears = w.year;
  const lastLife = w.reuse?.priorLives?.at(-1);
  w.atlas.events.push({ year: w.atlas.years + w.year, key: "throne", site: w.start ?? 0, other: null, kind: "passage",
    text: `${Math.round(years)} years turned over the Nine Heavens${lastLife ? " since the days of " + lastLife.name : ""}.` });
  return Math.round(years);
}
