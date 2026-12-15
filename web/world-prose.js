/* The Nine Heavens — World Generation Prose & Naming Lexicons (Phases 2–5).
 * Authored to give geography, factions, multi-generational history, artifact
 * provenance, and the living world a cohesive xianxia chronicle voice.
 */

/* ====================== PHASE 2: GEOGRAPHY & CIVILIZATION ====================== */

export const REGION_PREFIXES = [
  "Azure", "Cinnabar", "Cloudsea", "Jadeleaf", "Ironpeak", "Stillwater",
  "Frostveil", "Amber", "Vermilion", "Mistbound", "Sunken", "Gilt",
  "Cangling", "Nine-River", "Duskfall", "Pinewind", "Starlit", "Ashen",
  "Orchid", "Bronze", "Silver", "Redcliff", "Quiet", "Thunder",
];

export const REGION_SUFFIXES = [
  "Marches", "Reach", "Basin", "Heartland", "Commandery", "Lowlands",
  "Highlands", "Prefecture", "Steppe", "Expanse", "Vale", "Dominion",
];

export const PROVINCE_TITLES = [
  ["Central Crownlands", "中州"],
  ["Eastern Dawn Province", "东曦州"],
  ["Southern Lotus Province", "南莲州"],
  ["Western Iron Province", "西铁州"],
  ["Northern Frost Province", "北霜州"],
  ["Cloudriver Province", "云川州"],
  ["Jadepeak Province", "玉峰州"],
  ["Vermilion Marsh Province", "朱泽州"],
  ["Ashen Border Province", "灰塞州"],
];

export const MOUNTAIN_RANGE_NAMES = [
  ["Heaven-Cleaving Spine", "裂天山脉"],
  ["Nine-Dragon Ridge", "九龙岭"],
  ["Cloud-Swallowing Peaks", "吞云山"],
  ["White-Jade Cordillera", "白玉山脉"],
  ["Thunder-Anvil Range", "雷砧山"],
  ["Shattered-Halberd Mountains", "断戟群峰"],
  ["Frost-Bells Range", "霜钟岭"],
  ["Crimson-Cinnabar Peaks", "丹霞山脉"],
];

export const VALLEY_NAMES = [
  ["Hundred-Herbs Valley", "百草谷"],
  ["Silent-Mist Ravine", "寂雾涧"],
  ["Falling-Blossom Vale", "落英谷"],
  ["Spirit-Echo Gorge", "灵响峡"],
  ["Sleeping-Crane Hollow", "卧鹤谷"],
  ["Jade-Dew Basin", "玉露盆地"],
  ["Weeping-Willow Dell", "垂柳幽谷"],
  ["Cinnabar-Spring Gorge", "丹泉峡"],
];

export const FORBIDDEN_ZONE_NAMES = [
  ["Buried-Immortal Mire", "葬仙泽", "Ancient spatial fractures swallow compasses and spirit sense alike."],
  ["Black-Wind Abyss", "黑风渊", "Gales sharpened by dead sword-intent strip flesh from reckless travelers."],
  ["Ashen-Bone Wastes", "枯骨荒", "The ground still remembers a celestial war; no rain washes the ash clean."],
  ["Nine-Miasma Forest", "九瘴林", "Venomous spirit-fog clings to towering trunks where even Nascent Souls tread lightly."],
  ["Shattered-Star Expanse", "碎星禁地", "Fallen heavens warped the earth's veins into erratic, lethal eddies."],
];

export const ISLAND_NAMES = [
  ["Penglai Mist Isle", "蓬莱雾岛"],
  ["Jade-Turtle Shoal", "玉龟礁"],
  ["Coral-Lantern Atoll", "珊灯洲"],
  ["Tide-Bell Archipelago", "潮钟群岛"],
  ["White-Shark Crag", "白鲨崖"],
  ["Moon-Pearl Cay", "月珠屿"],
  ["Storm-Anchor Isle", "镇风岛"],
  ["Lotus-Salt Reef", "莲盐礁"],
];

export const OVERSEAS_CIV_TEMPLATES = [
  {
    key: "overseas_pelagic",
    name: "Pelagic Pearl League",
    cn: "沧溟珠盟",
    ethos: "Tide-singing navigators and abyssal pearl-divers who answer to no continental throne.",
    specialty: "Sea-beast taming & tidal arrays",
  },
  {
    key: "overseas_bronze",
    name: "Bronze-Sun Thalassocracy",
    cn: "赤铜海国",
    ethos: "Island fortress-lords who forge sun-tempered bronze and sail monsoon trade routes.",
    specialty: "Spirit-shipwrighting & solar metallurgy",
  },
  {
    key: "overseas_mist",
    name: "Outer-Mist Hermitages",
    cn: "海外烟霞宗",
    ethos: "Exiled scholars and sea-recluses preserving pre-unification star charts and archaic scripts.",
    specialty: "Astral divination & lost scriptures",
  },
  {
    key: "overseas_coral",
    name: "Coral-Crown Conclave",
    cn: "珊瑚王庭",
    ethos: "A loose confederation of volcanic-isle dynasties rich in deep-sea spirit-ores.",
    specialty: "Geothermal alchemy & reef trade",
  },
];

export const CLIMATE_BLURBS = {
  temperate: "Mild seasons and steady rain favor terraced spirit-fields and crowded market roads.",
  monsoon: "Warm, rain-swollen winds nourish dense bamboo groves and flood-fed river valleys.",
  arid: "Dry winds scour red stone and alkali flats; every spring is fiercely guarded.",
  alpine: "Thin, bitter air and long winters harden both mountain herbs and the people who harvest them.",
  coastal: "Salt mist and sea-breezes temper the seasons, drawing merchants and sea-beasts alike.",
};

export const VEIN_ELEMENT_BLURBS = {
  Metal: "Sharp metallic qi hums through ore-rich bedrock, tempering sword-intent and refining arts.",
  Wood: "Verdant life-qi wells from deep roots, hastening herb growth and gentle breathing techniques.",
  Water: "Cool, fluid qi eddies along subterranean streams, calming unstable meridians.",
  Fire: "Blazing earth-fire simmers beneath the strata, prized by pill-refiners and yang cultivators.",
  Earth: "Heavy, steadfast qi anchors the soil, bolstering body-forging and protective formations.",
  Lightning: "Crackling thunder-qi gathers around jagged ridges, perilous yet coveted by swift cultivators.",
  Ice: "Glacial yin-qi chills the stone, sharpening clarity of mind and frost-path arts.",
  Void: "Thin, elusive spatial ripples bend local qi into rare currents sought by high-realm elders.",
};

export const BLESSED_LAND_NAMES = [
  ["Emerald-Spring Grotto", "碧泉福地"],
  ["Nine-Turns Lotus Terrace", "九转莲台"],
  ["Cloud-Marrow Cavern", "云髓洞天"],
  ["Star-Mirror Basin", "星镜福地"],
  ["Golden-Banyan Grove", "金榕灵林"],
  ["Cinnabar-Crane Ridge", "丹鹤福地"],
];

export const SECRET_REALM_NAMES = [
  ["Sunken Mirror Pavilion", "沉镜秘境"],
  ["Remnant Sword-Tomb Domain", "残剑古境"],
  ["Hundred-Beasts Pocket Vale", "百兽小界"],
  ["Folded-Sky Pill Garden", "叠空药园"],
  ["Ashen-Lotus Seal", "灰莲封印"],
  ["Frost-Lantern Labyrinth", "霜灯迷境"],
];

export const BEAST_MIGRATION_NAMES = [
  ["Silver-Horned Cloud Stags", "银角云鹿群", "Wood"],
  ["Thunder-Winged Roc Brood", "雷翼鹏群", "Lightning"],
  ["Cinnabar-Scale Fire Boars", "丹鳞火彘群", "Fire"],
  ["Frost-Mane Snow Wolves", "霜鬃雪狼群", "Ice"],
  ["Iron-Shell River Tortoises", "铁甲江龟群", "Water"],
  ["Stone-Back Earth Wyrms", "石背地龙群", "Earth"],
];

export const CAPITAL_DISTRICT_NAMES = [
  ["Inner Dragon Ward", "内龙坊", "Palaces, imperial ministries, and the ancestral altars of the dynasty."],
  ["Vermilion Market Ward", "朱雀市", "Silk avenues, auction houses, and guild halls loud with caravan bargains."],
  ["Jade-Ink Scholars' Quarter", "玉墨坊", "Academies, scripture copiers, and tea-houses where young nobles debate the Dao."],
  ["Iron-Banner Garrison Ward", "铁旗营", "Barracks, armories, and muster-grounds of the Imperial Banners."],
  ["Outer Lantern Commons", "外灯坊", "Artisans, mortal tenements, and river wharves feeding the capital's appetite."],
];

/* ============================ PHASE 3: FACTIONS ============================ */

export const REIGN_ERA_PREFIXES = [
  "Tian", "Yuan", "Chong", "Yong", "Zheng", "Jing", "Xuan", "Tai", "Hong", "Qing", "Sheng", "Kang",
];

export const REIGN_ERA_SUFFIXES = [
  "he", "ning", "wu", "ping", "de", "long", "ming", "chang", "an", "hua", "shun", "xi",
];

export const HOUSE_SPECIALTIES = [
  "Spirit-field estates & grain tribute",
  "Sword-forging & spirit-steel mines",
  "Medicinal herb gardens & pill brokerage",
  "River-barge customs & salt monopolies",
  "Formation-flag crafting & ward-stones",
  "Warhorse & spirit-mount breeding",
  "Rare scripture copying & scholarly patronage",
  "Frontier garrison provisioning",
];

export const HOUSE_AMBITIONS = [
  "Secure an imperial marriage pact and rise into the Inner Court",
  "Reclaim ancestral spirit veins lost during the unification",
  "Elevate a bloodline prodigy to Nascent Soul and claim Great House status",
  "Dominate regional trade routes and outbid rival merchant houses",
  "Guard quiet autonomy in the marches while avoiding capital entanglements",
  "Unseat a hated rival house through court intrigue and border pressure",
];

export const FEUD_CAUSES = [
  "a contested Grade-4 spirit vein seized in a border skirmish",
  "a broken betrothal that shamed the elder branch before the court",
  "the assassination of an heir returning from a sect trial",
  "stolen ancestral manuals copied during a false truce",
  "conflicting imperial charters over the same river crossing",
];

export const SECT_SCHISM_CAUSES = [
  "bitter dispute over whether to open the inner canon to outer-branch disciples",
  "rival claims to the Grand Elder's mantle after a sect master's sudden tribulation",
  "a rift between imperial loyalists and elders demanding strict mountain neutrality",
  "forbidden experiments with blood-vein refinement uncovered in the lower peaks",
];

export const GUILD_TEMPLATES = [
  { kind: "Merchant guild", prefix: "Golden-Scale", suffix: "Chamber", cn: "金衡商会", specialty: "Long-range caravans, spirit-stone exchange, and rare goods brokerage" },
  { kind: "Merchant guild", prefix: "Four-Rivers", suffix: "Consortium", cn: "四江商盟", specialty: "Waterway shipping, salt-jade trade, and port warehouses" },
  { kind: "Alchemy guild", prefix: "Nine-Cauldron", suffix: "Apothecary", cn: "九鼎丹盟", specialty: "Pill grading, herb-supply contracts, and cauldron commissions" },
  { kind: "Refining guild", prefix: "Heaven-Anvil", suffix: "Artificers", cn: "天砧器盟", specialty: "Spirit-tool forging, array plates, and ore assaying" },
];

export const MINOR_FACTION_TEMPLATES = [
  { kind: "Assassin order", name: "Night-Cicada Pavilion", cn: "夜蝉楼", ethos: "Contract killers who leave a single jade cicada beside an unguarded pillow." },
  { kind: "Assassin order", name: "Hollow-Shadow Hall", cn: "空影堂", ethos: "Silent blade-monks hired by feuding houses to prune rival heirs." },
  { kind: "Demonic cult", name: "Crimson-Marrow Cult", cn: "赤髓魔教", ethos: "Blood-refining zealots who harvest living veins from frontier settlements." },
  { kind: "Demonic cult", name: "Ashen-Sutra Sect", cn: "灰经魔宗", ethos: "Nihilist cultivators preaching that only burning the heavens frees the soul." },
  { kind: "Beast kingdom", name: "Ten-Thousand-Peaks Beast Court", cn: "万峰妖庭", ethos: "Awakened demon-beasts ruling deep mountain territories under a Sovereign Yaksha." },
  { kind: "Beast kingdom", name: "Mire-Dragon Dominion", cn: "泽龙妖域", ethos: "Flood-dragons and spirit-serpents claiming sovereignty over the wild marshes." },
  { kind: "Reclusive clan", name: "Mist-Hidden Bamboo Clan", cn: "隐竹世家", ethos: "Old-blood hermits who sealed their valley to avoid every imperial levy." },
  { kind: "Rebel", name: "Red-Turbans of the Wastes", cn: "赤巾义军", ethos: "Dispossessed villagers and rogue cultivators defying harsh provincial taxes." },
  { kind: "Independent alliance", name: "Free-Cities Compact", cn: "自由城盟", ethos: "Border market towns sworn to mutual defense against both court and sect." },
];

/* ====================== PHASE 4: HISTORICAL SIMULATION ====================== */

export const HISTORICAL_EVENT_TEMPLATES = {
  war: [
    "{a} marched against {b} over {site}, leaving broken banners across the ridges.",
    "Banners of {a} clashed with {b} at {site}; after three seasons of blood, the border shifted.",
  ],
  coup: [
    "In a night of sealed gates at {site}, {actor} seized authority within {a}, sweeping aside the old council.",
    "A palace intrigue shook {a} at {site}; {actor} claimed the seal while rivals fled into exile.",
  ],
  rebellion: [
    "Tax-weary levies and rogue cultivators rose at {site}, rallying under {actor} against {a}.",
    "The banner of rebellion flew over {site} as {actor} defied {a}'s governors.",
  ],
  sect_founding: [
    "{actor} raised the gate-pillars of {a} atop {site}, lighting an incense cauldron that burned for centuries.",
  ],
  sect_destruction: [
    "{b} broke the mountain wards of {a} at {site}; its halls collapsed into ash and whispered legend.",
  ],
  beast_tide: [
    "A howling beast tide poured from the wilds onto {site}, testing every ward and sword-wall in the province.",
  ],
  disaster: [
    "An earth-vein tremor split the bedrock beneath {site}, dimming its qi and collapsing old storehouses.",
    "Three years of red drought scorched {site}, thinning the harvest and driving families down the roads.",
  ],
  migration: [
    "Displaced clans and artisans streamed out of {site} toward {dest}, reshaping the province's customs.",
  ],
  golden_age: [
    "Under wise stewardship, {a} entered a golden age at {site}; trade swelled and young prodigies crowded its halls.",
  ],
  decline: [
    "Factional bickering and thin harvests sapped {a} at {site}, shrinking its once-proud garrisons.",
  ],
  betrayal: [
    "{actor} opened the inner wards of {site} to {b}, staining {a}'s annals with a betrayal never forgiven.",
  ],
  ascension: [
    "Heavenly thunder parted the clouds above {site} as {actor} shed mortal weight and ascended beyond the Nine Heavens.",
  ],
  monument: [
    "Survivors raised the {monument} at {site} in memory of {actor}, carving their deeds into spirit-stone.",
  ],
  creation: [
    "{actor} spent seven years at {site} forging {item}, imbuing it with a sliver of their own Dao.",
  ],
  tomb: [
    "When {actor} passed into stillness, disciples sealed their relics inside a hidden tomb beneath {site}.",
  ],
};

export const MONUMENT_NAMES = [
  "Stele of Unbroken Iron",
  "Pavilion of the Ascending Crane",
  "Hall of Ten Thousand Names",
  "Broken-Banner Cairn",
  "Jade-Lotus Bell Tower",
  "Monument of the Nine Oaths",
  "Weeping-Sword Cenotaph",
  "Cloud-Watcher's Obelisk",
];

export const ARTIFACT_PROVENANCE_NOTES = [
  "Forged by {creator} in Year {year} during the height of {faction}'s power.",
  "Inscribed by {creator} in Year {year} before vanishing into the ruins of {site}.",
  "Passed down from {creator} (Year {year}), bearing faint battle-scars from the {faction} campaigns.",
];

export const MANUAL_TITLES = [
  "Scroll of Nine-Fold Breath",
  "Cinnabar-Cloud Sword Treatise",
  "Jade-Marrow Body Scripture",
  "Silent-River Formation Notes",
  "Thunder-Palm Secret Canon",
  "Frost-Mirror Heart Sutra",
  "Five-Peaks Alchemy Compendium",
  "Star-Step Lightness Manual",
];

/* =========================== PHASE 5: LIVING WORLD =========================== */

export const LIVING_CHRONICLE_TEMPLATES = {
  migration: "{count} souls migrated from {from} to {to}, drawn by steadier harvests and safer roads.",
  boom: "Caravans and full granaries lifted {site} into a season of brisk trade and rising workshops.",
  famine: "War scars and thin fields drove prices upward across {site}, thinning the outer villages.",
  alliance: "{a} and {b} sealed a formal accord, exchanging hostages, trade charters, and marriage pledges.",
  marriage_pact: "A grand procession united scions of {a} and {b} at {site}, binding their houses in kin-oath.",
  border_shift: "{a} extended its banners into {site}, wresting provincial administration from {b}.",
  rebellion: "Unrest boiled over at {site}; {rebel} raised a defiance banner against {target}.",
  imperial_recognition: "An imperial edict from the capital formally recognized {faction}, granting seals and tax privileges.",
  throne_challenge: "{challenger} of {faction} challenged the Dragon Throne's mandate, sending shockwaves across every province.",
  throne_usurped: "{challenger} seized the Dragon Throne, inaugurating a new reign over the Nine Heavens.",
  recovery: "Years of quiet peace allowed {site} to rebuild its burned granaries and draw returning families.",
  extinction: "With its last heirs scattered and its seats lost, {faction} faded from the living rolls of the realm.",
};

/**
 * Simple deterministic template interpolation helper: replaces `{key}` tokens.
 */
export function formatProse(template, vars = {}) {
  return String(template || "").replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ""
  );
}

/* =========================== PHASE 6: HEXCRAWL =========================== */

export const ROUTE_ENCOUNTER_TEMPLATES = {
  road: [
    "Lantern-lit toll wagons creak along the stone road through {site}; a passing merchant trades road rumors for tea.",
    "Bandit banners flutter beside a broken milestone near {site}, testing travelers who ride without escort.",
    "An imperial post-rider gallops past {site}, scattering dust and urgent dispatches from the capital.",
  ],
  waterway: [
    "River-mist curls across the barges near {site}; boatmen strike bronze gongs to ward off submerged spirit-carps.",
    "A toll-skiff hails your vessel along the waterway by {site}, offering fresh herbs and current charts.",
  ],
  sea: [
    "Salt spray lashes the hull across the strait toward {site} as distant sea-beasts crest the swell.",
    "Pelagic lanterns drift across the dark tide near {site}; seasoned helmsmen read the stars to keep clear of reefs.",
  ],
  peaks: [
    "Thin alpine wind whistles across the cliffside trail of {site}, revealing dew-soaked mountain herbs in the cracks.",
    "Loose shale clatters down a high pass in {site}; sword-scars on the cliff face warn of territorial spirit-beasts.",
  ],
  forest: [
    "Ancient canopies swallow the sun over {site}, thick with medicinal moss and silent eyes watching from the boughs.",
    "Woodcutters' spirit-talismans hang along the mossy track through {site}, marking safe clearings.",
  ],
  wetlands: [
    "Phosphorescent mist rises over the reeds of {site}; hidden boardwalks guide careful feet past sucking mire.",
  ],
  badlands: [
    "Red dust scours dry ravines across {site}, exposing sun-bleached bones and glinting veins of raw spirit-iron.",
  ],
  forbidden: [
    "Spatial ripples distort the horizon inside {site}; compass needles spin wildly as residual sword-intent hums in the air.",
    "Unnatural stillness blankets {site}, where ancient wards still lash out at careless qi fluctuations.",
  ],
  flight: [
    "Riding the upper winds above {site}, you skirt a swirling cloud-bank and spot hidden ridges far below.",
    "A flock of spirit-cranes paces your sword-light high above {site}, parting the mist toward distant peaks.",
  ],
  teleport: [
    "Spatial runes flare azure as the array folds a thousand li between platforms, depositing you swiftly at {site}.",
  ],
  caravan: [
    "Traveling under the banners of the {caravan} caravan through {site}, guards share campfires and provincial price gossip.",
    "A bandit probe stalls against the {caravan} caravan's ward-wagons near {site}; the caravan master rewards your help.",
  ],
  beast_migration: [
    "The ground trembles as the {herd} migrates across {site}, kicking up luminous elemental dust in their wake.",
  ],
};

export const HIDDEN_SITE_NAMES = {
  cave: [
    ["Stalactite Spirit Grotto", "钟乳灵洞"],
    ["Whispering-Wind Cavern", "啸风岩穴"],
    ["Sunken-Spring Den", "沉泉石窟"],
    ["Jade-Vein Hollow", "玉脉幽洞"],
  ],
  tomb: [
    ["Moss-Sealed Elder Crypt", "苔封古墓"],
    ["Broken-Stele Barrow", "断碑荒冢"],
    ["Cinnabar-Lamp Sepulcher", "丹灯地宫"],
    ["Silent-Sword Cairn", "寂剑石陵"],
  ],
  hidden: [
    ["Mist-Veiled Herb Terrace", "雾隐药台"],
    ["Forgotten Formation Altar", "遗阵古坛"],
    ["Mirror-Pool Hermitage", "镜池隐庐"],
    ["Star-Touched Stone Pavilion", "星落石亭"],
  ],
};

export const DISCOVERY_PROSE = {
  cave: "Behind a curtain of mountain vines at {site}, you uncover {name} ({cn}), rich with undisturbed ambient qi.",
  tomb: "Beneath collapsed masonry at {site}, you unearth {name} ({cn}), sealed since the age of {figure}.",
  hidden: "Following subtle fluctuations in the local {element} vein at {site}, you find {name} ({cn}).",
  gather: "You comb the {terrain} of {site} and harvest {yield} spirit-herbs steeped in {element} qi.",
  hunt: "Tracking fresh spoor across {site}, you bring down a spirit-beast and claim {yield} spirit-stones' worth of materials.",
  map_reveal: "Unrolling the provincial chart illuminates {count} previously uncharted hexes across {region}.",
  rumor_reveal: "Teahouse whispers point you toward {site}, marking its location and current turmoil on your map.",
};

/* =================== PHASE 7: INTEGRATION & PRESENTATION =================== */

export const FOLLOWUP_CONSEQUENCE_PROSE = {
  spared_rival: "Word of your mercy toward {actor} of {faction} travels swiftly; their elders send a courteous token instead of assassins.",
  slain_rival: "{faction} has not forgotten the blood spilled with {actor}; their envoys press a grievance against you at {site}.",
  backed_house: "Because you stood with {faction} in earlier troubles, their retainers open their storehouses to you at {site}.",
  defied_court: "Imperial censors at {site} remember your past defiance and scrutinize every seal you present.",
  relic_fame: "Whispers of the ancient {item} you recovered draw curious scholars and covetous challengers alike at {site}.",
};

export const WORLD_SETTING_PRESETS = {
  population: {
    sparse: "Thinly settled marches with wide wilds and isolated market towns.",
    standard: "Balanced mortal towns, noble estates, and cultivating strongholds.",
    dense: "Crowded river plains, bustling prefectures, and fierce competition for veins.",
  },
  factionCounts: {
    few: "Fewer lesser houses and sects, leaving broader frontiers unclaimed.",
    standard: "Twelve Great Sects, five Great Houses, and a full web of regional powers.",
    crowded: "Dense political web of rival cadet estates, splinter schools, and ambitious guilds.",
  },
  stability: {
    turbulent: "Fragile imperial authority, frequent border clashes, and restive provinces.",
    standard: "Steady imperial writ punctuated by periodic succession tests and feuds.",
    stable: "Long reigns, prosperous trade routes, and tightly policed crownlands.",
  },
  qiAbundance: {
    scarce: "Thin spirit veins where every Grade-4 spring sparks bitter wars.",
    standard: "Varied dragon-veins anchoring great sects and hidden blessed lands.",
    abundant: "Rich elemental veins, frequent blessed lands, and surging cultivation eras.",
  },
  conflict: {
    peaceful: "Rare wars and gentle diplomatic rivalry across the provinces.",
    standard: "Measured border wars, house feuds, and occasional sect campaigns.",
    warring: "Relentless territorial wars, rebellions, beast tides, and shattered alliances.",
  },
};

export const WORLD_CODEX_SECTIONS = [
  { key: "timelines", label: "World Timeline", cn: "编年史", blurb: "Chronological annals from founding and unification through modern upheavals." },
  { key: "people", label: "Historical Figures", cn: "列传", blurb: "Recorded emperors, founders, sect masters, prodigies, and ascended immortals." },
  { key: "trees", label: "Family Trees", cn: "世系谱", blurb: "Generational bloodlines of the Imperial Dynasty and Great & Lesser Houses." },
  { key: "territories", label: "Territories & Map", cn: "舆图志", blurb: "Provinces, regions, natural borders, spiritual veins, and domain control." },
  { key: "factions", label: "Faction Ties", cn: "势力志", blurb: "Alliances, marriage pacts, feuds, vassals, schisms, and live diplomacy." },
  { key: "regions", label: "Regional Histories", cn: "方志", blurb: "Per-province chronicles, monuments, tombs, and local economic conditions." },
  { key: "artifacts", label: "Artifact & Manual Provenance", cn: "器典谱", blurb: "Creators, ownership chains, buried relics, heirlooms, and sect canons." },
  { key: "battles", label: "Battle Records", cn: "战纪", blurb: "Major wars, sect routs, rebellions, throne challenges, and personal duels." },
  { key: "discoveries", label: "Expedition Discoveries", cn: "堪舆录", blurb: "Caves, tombs, blessed lands, and hidden sites uncovered during your travels." },
];

