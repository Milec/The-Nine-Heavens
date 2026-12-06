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
