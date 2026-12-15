/* The Nine Heavens -- persistent meta-progression. Achievements and a tally of
 * feats survive across every reincarnation and brand-new soul, stored apart from
 * the active save. Each achievement earns a sliver of "Heavenly Favor" that
 * subtly blesses the innate talent of all future lives. */

const KEY = "nineheavens.meta.v1";

// [id, name, description]
export const ACHIEVEMENTS = [
  ["first_blood", "First Blood", "Win your first battle."],
  ["foundation", "Foundation Laid", "Reach Foundation Establishment."],
  ["golden", "Golden Core", "Forge a Golden Core."],
  ["nascent", "Nascent Soul", "Reach the Nascent Soul realm."],
  ["ascend", "Ascendant", "Ascend to the Nine Heavens."],
  ["nemesis", "Grudge Settled", "Slay your sworn nemesis."],
  ["champion", "Arena Champion", "Win a sect grand tournament."],
  ["delver", "Realm Delver", "Conquer a Secret Realm to its heart."],
  ["bossslayer", "Giant-Killer", "Slay a boss-tier foe."],
  ["tamer", "Beast Tamer", "Tame a spirit beast companion."],
  ["beastlord", "Mythic Companion", "Raise a spirit beast to the Mythic rank."],
  ["bodysaint", "Indestructible", "Temper your body to the Golden Body realm or beyond."],
  ["rootless_legend", "Defy the Heavens", "Reach Golden Body as a rootless (Mortal Veins) cultivator."],
  ["daoist", "Dao Walker", "Comprehend a great Dao."],
  ["dao_master", "Master of the Law", "Deepen a Dao to Consummation (圆满)."],
  ["alchemist", "Grand Alchemist", "Refine a Flawless pill."],
  ["legendary", "Living Legend", "Reach Legendary world standing."],
  ["sectmaster", "Sect Master", "Rise to the seat of Sect Master."],
  ["companion", "Two Hearts as One", "Wed a dao companion."],
  ["harem", "Blessed Union", "Take three or more dao companions as spouses."],
  ["dynasty", "A Flourishing Line", "Raise five children."],
  ["bloodline", "The Bloodline Endures", "Play on as your own heir."],
  ["devil", "Heaven-Defying Devil", "Sink to the deepest sin."],
  ["saint", "Living Saint", "Attain the heights of merit."],
  ["patriarch", "Patriarch of a Lineage", "Teach 5 techniques to your students."],
  ["founder", "Open a Mountain Gate", "Found your own sect."],
  ["reborn_founder", "The Founder Returns", "Reclaim a sect you founded in a past life."],
  ["eternal", "Eternal Soul", "Live a fifth reincarnation."],
  ["array_master", "Grand Array Master", "Reach high Formation Mastery and deploy battle arrays."],
  ["weapon_spirit", "Awakened Armament", "Awaken a sentient Weapon Spirit inside your Natal Treasure."],
  ["bounty_hunter", "Heavenly Tracker", "Claim a live bounty through the Heavenly Secrets Pavilion."],
  ["clan_patriarch", "Pillar of the Clan", "Raise your ancestral cultivation clan to a Grand Immortal House."],
  ["past_will", "Echo of a Former Self", "Discover and overcome the Spirit-Will Inheritance of a past life."],
  ["flame_tamer", "Sovereign of Heavenly Fire", "Subjugate and bond a Heavenly Flame to your dantian."],
  ["puppet_master", "Thousand-Mechanism Artisan", "Construct an Earth-grade or higher Cultivation Battle Puppet."],
  ["caravan_lord", "Guardian of the Spirit Roads", "Complete three Caravan Escort contracts across the realm."],
  ["domain_lord", "Sovereign of a Dao Domain", "Unleash a full Dao Domain upon the tactical battlefield."],
  ["merit_halo", "Golden Wheel of Merit", "Condense a Heavenly Merit Halo through righteous deeds across the realm."],
  ["vein_shaper", "Geomancer of Heaven & Earth", "Reshape a region's Spirit Vein through ley-line geomancy."],
  ["calamity_breaker", "Breaker of World Calamities", "Quell a spreading regional catastrophe and save the realm."],
  ["dao_preacher", "Sage of Ten Thousand Listeners", "Hold a Public Dao Lecture that enlightens fellow cultivators."],
  ["realm_architect", "Architect of the Nine Heavens", "Construct a lasting World Landmark or Teleportation Array."],
  ["era_turner", "Turner of the Heavenly Tide", "Steer the World Era itself through a grand celestial ritual."],
  ["star_seer", "Reader of the Star-Chart", "Divine the celestial heavens and harvest a fallen Starfall Crater."],
  ["bloodline_sovereign", "Awakened Ancestral Blood", "Awaken a Primordial Bloodline to the Sovereign rank."],
  ["assembly_champion", "Champion of the Grand Assembly", "Claim victory in a 12-year Grand Daoist Assembly."],
  ["demon_slayer", "Severer of the Inner Demon", "Conquer your Inner Demon in the Heart-Demon Crucible."],
  ["heaven_ascendant", "Immortal of the Nine Heavens", "Pass the Upper Heavenly Gate and enter the Immortal Hall."],
  ["soul_avatar", "One Soul, Two Bodies", "Forge an External Soul Avatar to walk the realm alongside you."],
  ["insect_lord", "Sovereign of the Spirit Swarm", "Raise a Spirit-Insect Swarm to Swarm-Lord or Immortal Gu rank."],
  ["ancient_alchemist", "Grandmaster of Lost Formulas", "Refine an Ancient Pill Formula and awaken a Heaven-Patterned Pill."],
  ["abyss_conqueror", "Conqueror of the Nine Nethers", "Clear the ninth floor of the Abyssal Chasm."],
  ["samsara_keeper", "Keeper of the Samsara Mirror", "Enshrine a generational heirloom inside the Samsara Mirror Vault."],
];
const BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a[0], a]));

let M = null;
function load() {
  if (M) return M;
  try { M = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { M = {}; }
  M.ach = M.ach || {}; M.stats = M.stats || {};
  return M;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) {} }

export function unlock(id) {
  load();
  if (M.ach[id] || !BY_ID[id]) return null;
  M.ach[id] = Date.now(); save();
  return BY_ID[id];               // returns [id,name,desc] for a fresh unlock
}
export function favor() { load(); return Object.keys(M.ach).length; }
export function bump(k, n = 1) { load(); M.stats[k] = (M.stats[k] || 0) + n; save(); }
export function stat(k) { load(); return M.stats[k] || 0; }
export function list() { load(); return ACHIEVEMENTS.map(a => ({ id: a[0], name: a[1], desc: a[2], got: !!M.ach[a[0]] })); }

/* Cross-Life Karmic Imprints & Post-Ascension Echoes (飞升遗迹与跨世道统).
 * Persists up to 6 notable past lives so future worlds can spawn their Cave
 * Abode as an Ancient Ruins delve, circulate their forged customTechs as lost
 * scriptures, and place their sealed Spirit-Will Inheritance on the map. */
export function recordEcho(echo) {
  if (!echo || !echo.name) return null;
  load();
  M.echoes = Array.isArray(M.echoes) ? M.echoes : [];
  const entry = {
    id: echo.id || `echo_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    name: echo.name,
    epithet: echo.epithet || "",
    realm: echo.realm || 0,
    age: echo.age || 0,
    ascended: !!echo.ascended,
    abode: echo.abode || 0,
    abodeName: echo.abodeName || "",
    daos: Array.isArray(echo.daos) ? echo.daos.slice(0, 4) : [],
    customTechs: Array.isArray(echo.customTechs) ? echo.customTechs.slice(0, 3) : [],
    natalTreasure: echo.natalTreasure || null,
    weaponSpirit: echo.weaponSpirit || null,
    spiritWillSealed: !!echo.spiritWillSealed,
    willMessage: echo.willMessage || "",
    // Breathing methods (功法) the past life circulated — reclaimed by conquering its echo.
    cultivationMethods: Array.isArray(echo.cultivationMethods) ? echo.cultivationMethods.filter(k => typeof k === "string").slice(0, 4) : [],
    activeMethod: typeof echo.activeMethod === "string" ? echo.activeMethod : null,
    createdAt: Date.now(),
  };
  M.echoes.unshift(entry);
  if (M.echoes.length > 6) M.echoes = M.echoes.slice(0, 6);
  save();
  return entry;
}
export function listEchoes() {
  load();
  return Array.isArray(M.echoes) ? M.echoes.slice() : [];
}
export function clearEchoes() {
  load();
  M.echoes = [];
  save();
}

/* Generational World Persistence (沧海桑田·纪年传承).
 * Preserves up to 8 historic world-shaping monuments/veins/deeds across lives
 * so reincarnated souls inherit the Teleportation Arrays, Academies, Pagodas,
 * and nourished Spirit Veins forged by past eras. */
export function recordWorldLegacy(entry) {
  if (!entry || !entry.kind) return null;
  load();
  M.worldLegacy = Array.isArray(M.worldLegacy) ? M.worldLegacy : [];
  const item = {
    id: entry.id || `wl_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    kind: entry.kind,
    landmarkKey: entry.landmarkKey || null,
    veinGrade: entry.veinGrade || null,
    biome: entry.biome || "azuredomain",
    locName: entry.locName || "",
    builderName: entry.builderName || "",
    summary: entry.summary || "",
    createdAt: Date.now(),
  };
  // Upsert durable site state by (kind, biome, locName) so repeated deeds at one
  // location never evict unrelated landmarks or veins from generational history.
  const idx = M.worldLegacy.findIndex(x => x && x.kind === item.kind && x.biome === item.biome && x.locName === item.locName);
  if (idx >= 0) {
    if (item.kind === "vein" && Number.isFinite(M.worldLegacy[idx].veinGrade) && Number.isFinite(item.veinGrade)) {
      item.veinGrade = Math.max(M.worldLegacy[idx].veinGrade, item.veinGrade);
    }
    M.worldLegacy.splice(idx, 1);
  }
  M.worldLegacy.unshift(item);
  if (M.worldLegacy.length > 12) M.worldLegacy = M.worldLegacy.slice(0, 12);
  save();
  return item;
}
export function listWorldLegacy() {
  load();
  return Array.isArray(M.worldLegacy) ? M.worldLegacy.slice() : [];
}
export function clearWorldLegacy() {
  load();
  M.worldLegacy = [];
  save();
}

/* Upper Nine Heavens Immortal Hall (九天飞升仙录).
 * Enshrines cultivators who passed the Ascension Gate so future mortal lives
 * can pray to their Ascended Ancestor once per life for a Celestial Blessing. */
export function recordAscendedImmortal(entry) {
  if (!entry || !entry.name) return null;
  load();
  M.immortalHall = Array.isArray(M.immortalHall) ? M.immortalHall : [];
  const item = {
    id: entry.id || `imm_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    name: entry.name,
    epithet: entry.epithet || "Immortal Ancestor",
    daoKey: entry.daoKey || null,
    bloodlineKey: entry.bloodlineKey || null,
    element: entry.element || "Light",
    realm: entry.realm || 8,
    age: entry.age || 0,
    grottoTier: entry.grottoTier || 0,
    sectName: entry.sectName || "",
    createdAt: Date.now(),
  };
  const idx = M.immortalHall.findIndex(x => x && x.name === item.name && x.epithet === item.epithet);
  if (idx >= 0) M.immortalHall.splice(idx, 1);
  M.immortalHall.unshift(item);
  if (M.immortalHall.length > 8) M.immortalHall = M.immortalHall.slice(0, 8);
  save();
  return item;
}
export function listAscendedImmortals() {
  load();
  return Array.isArray(M.immortalHall) ? M.immortalHall.slice() : [];
}
export function clearAscendedImmortals() {
  load();
  M.immortalHall = [];
  save();
}

/* Living Lineage Codices (宗门镇派典籍) & Grand Assembly Roll of Honor (群仙榜). */
export function recordLineageCodex(entry) {
  if (!entry || !entry.title) return null;
  load();
  M.lineageCodices = Array.isArray(M.lineageCodices) ? M.lineageCodices : [];
  const existingIdx = M.lineageCodices.findIndex(x => x && x.title === entry.title && x.sectName === (entry.sectName || ""));
  const existing = existingIdx >= 0 ? M.lineageCodices[existingIdx] : null;
  const item = {
    id: existing?.id || entry.id || `codex_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    title: entry.title,
    founderName: entry.founderName || "",
    sectName: entry.sectName || "",
    tenetKey: entry.tenetKey || "sword_hall",
    techKey: entry.techKey || null,
    techName: entry.techName || "",
    daoKey: entry.daoKey || null,
    element: entry.element || "Light",
    createdAt: existing?.createdAt || Date.now(),
  };
  if (existingIdx >= 0) M.lineageCodices.splice(existingIdx, 1);
  M.lineageCodices.unshift(item);
  if (M.lineageCodices.length > 6) M.lineageCodices = M.lineageCodices.slice(0, 6);
  save();
  return item;
}
export function listLineageCodices() {
  load();
  return Array.isArray(M.lineageCodices) ? M.lineageCodices.slice() : [];
}
export function clearLineageCodices() {
  load();
  M.lineageCodices = [];
  save();
}

export function recordAssemblyChampion(entry) {
  if (!entry || !entry.name) return null;
  load();
  M.assemblyRoll = Array.isArray(M.assemblyRoll) ? M.assemblyRoll : [];
  const item = {
    id: entry.id || `asm_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    name: entry.name,
    bracket: entry.bracket || "martial",
    locName: entry.locName || "",
    year: entry.year || 0,
    realm: entry.realm || 0,
    createdAt: Date.now(),
  };
  M.assemblyRoll.unshift(item);
  if (M.assemblyRoll.length > 12) M.assemblyRoll = M.assemblyRoll.slice(0, 12);
  save();
  return item;
}
export function listAssemblyChampions() {
  load();
  return Array.isArray(M.assemblyRoll) ? M.assemblyRoll.slice() : [];
}
export function clearAssemblyChampions() {
  load();
  M.assemblyRoll = [];
  save();
}

/* Samsara Mirror Vault (轮回镜宝库) & Deepest Abyssal Record (九幽深渊志).
 * Stores up to 2 generational heirlooms (artifact, ancient formula, or spirit insect)
 * that future reincarnations or heirs may reclaim once per life. */
export function storeSamsaraHeirloom(entry) {
  if (!entry || !entry.kind || !entry.key) return null;
  load();
  M.samsaraVault = Array.isArray(M.samsaraVault) ? M.samsaraVault : [];
  const idx = M.samsaraVault.findIndex(x => x && x.kind === entry.kind && x.key === entry.key);
  if (idx < 0 && M.samsaraVault.length >= 2) return null;
  const existing = idx >= 0 ? M.samsaraVault[idx] : null;
  const item = {
    id: existing?.id || entry.id || `sam_${Date.now()}_${Math.floor(Math.random() * 1e5)}`,
    kind: entry.kind,         // "artifact" | "formula" | "insect"
    key: entry.key,
    label: entry.label || entry.key,
    ownerName: entry.ownerName || "",
    artifactData: entry.artifactData || null,
    insectData: entry.insectData || null,
    createdAt: existing?.createdAt || Date.now(),
  };
  if (idx >= 0) M.samsaraVault.splice(idx, 1);
  M.samsaraVault.unshift(item);
  save();
  return item;
}
export function removeSamsaraHeirloom(id) {
  load();
  M.samsaraVault = Array.isArray(M.samsaraVault) ? M.samsaraVault : [];
  const idx = M.samsaraVault.findIndex(x => x && x.id === id);
  if (idx < 0) return null;
  const [removed] = M.samsaraVault.splice(idx, 1);
  save();
  return removed;
}
export function listSamsaraVault() {
  load();
  return Array.isArray(M.samsaraVault) ? M.samsaraVault.slice() : [];
}
export function clearSamsaraVault() {
  load();
  M.samsaraVault = [];
  save();
}
export function recordAbyssDepth(depth, name = "") {
  load();
  const d = Math.max(0, Math.min(9, Math.trunc(depth || 0)));
  if (!M.abyssBest || d > (M.abyssBest.depth || 0)) {
    M.abyssBest = { depth: d, name, at: Date.now() };
    save();
  }
  return M.abyssBest;
}
export function bestAbyssDepth() {
  load();
  return M.abyssBest || { depth: 0, name: "" };
}
export function clearAbyssRecord() {
  load();
  M.abyssBest = { depth: 0, name: "" };
  save();
}

/* Reusable Worlds (轮回故土) — Phase 7.
 * A world saved here regenerates from its seed and settings in a later life,
 * then takes back the history earlier lives wrote into it: prior lives,
 * monuments, tombs, recovered relics, borders and the years that have passed.
 * Entries are compact recipes + deltas (see world-codex.js snapshotReusableWorld). */
const MAX_REUSABLE_WORLDS = 6;
export function saveReusableWorld(entry) {
  if (!entry || !entry.id || !entry.config) return null;
  load();
  M.reusableWorlds = Array.isArray(M.reusableWorlds) ? M.reusableWorlds : [];
  const item = JSON.parse(JSON.stringify({ ...entry, savedAt: entry.savedAt || Date.now() }));
  M.reusableWorlds = M.reusableWorlds.filter(w => w && w.id !== item.id);
  M.reusableWorlds.unshift(item);
  if (M.reusableWorlds.length > MAX_REUSABLE_WORLDS) M.reusableWorlds = M.reusableWorlds.slice(0, MAX_REUSABLE_WORLDS);
  save();
  return item;
}
// Light summaries for menus; use getReusableWorld for the full record.
export function listReusableWorlds() {
  load();
  return (Array.isArray(M.reusableWorlds) ? M.reusableWorlds : []).map(w => ({
    id: w.id, name: w.name, config: { ...w.config }, elapsedYears: w.elapsedYears || 0,
    lives: (w.priorLives || []).length, lastLife: (w.priorLives || []).at(-1)?.name || null, savedAt: w.savedAt || 0,
  }));
}
export function getReusableWorld(id) {
  load();
  const hit = (Array.isArray(M.reusableWorlds) ? M.reusableWorlds : []).find(w => w && w.id === id);
  return hit ? JSON.parse(JSON.stringify(hit)) : null;
}
export function deleteReusableWorld(id) {
  load();
  const before = (M.reusableWorlds || []).length;
  M.reusableWorlds = (Array.isArray(M.reusableWorlds) ? M.reusableWorlds : []).filter(w => w && w.id !== id);
  save();
  return M.reusableWorlds.length < before;
}
