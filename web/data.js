/* The Nine Heavens — static game data (mirror of the Python nine_heavens/data.py).
 * Pure data plus a couple of tiny lookup helpers; no game logic here. */

import { icon } from "./icons.js";

export const REALMS = [
  // [name, cn, stages, lifespan, qiPerStage, breakthroughDiff]
  ["Mortal",                   "凡夫",     1,        80,       10, 1.00],
  ["Body Tempering",           "炼体",     9,       180,       40, 0.95],
  ["Qi Condensation",          "炼气",    13,       300,      120, 0.85],
  ["Foundation Establishment", "筑基",     4,       600,      500, 0.55],
  ["Golden Core",              "金丹",     9,       800,     2200, 0.40],
  ["Nascent Soul",             "元婴",     9,      2000,     9000, 0.28],
  ["Spirit Severing",          "化神",     9,      5000,    38000, 0.20],
  ["Void Refinement",          "炼虚",     9,     12000,   160000, 0.14],
  ["Dao Seeking",              "合体",     9,     30000,   700000, 0.09],
  ["Mahayana",                 "大乘",     9,    100000,  3200000, 0.05],
  ["Immortal Ascension",       "渡劫飞升", 1, 1000000000, 100000000, 0.02],
];

export function stageLabel(stage, total) {
  if (total <= 1) return "";
  if (stage >= total - 1) return "Peak";
  if (stage === 0) return "Early";
  return `${stage} Layer`;
}

export const ELEMENTS = ["Metal", "Wood", "Water", "Fire", "Earth"];
export const VARIANT_ELEMENTS =
  ["Ice", "Lightning", "Wind", "Thunder", "Dark", "Light", "Void", "Chaos"];

// [key, display, multiplier, comprehensionBonus, weight, blurb]
export const ALL_ELEMENTS = [...ELEMENTS, ...VARIANT_ELEMENTS];
export const HEAVENLY_JADE_ELEMENTS = ["Light", ...ALL_ELEMENTS.filter(element => element !== "Light")];

export const ROOT_TYPES = [
  ["none", "Mortal Veins (无灵根)", 0.15, -5, 500000,
    "No spiritual root at all. The heavens have shut their door — only the brutal path of body tempering remains open to you."],
  ["waste", "False Five Root (伪灵根)", 0.45, -2, 220000,
    "All five elements muddied together. Sneered at as a 'waste root', your cultivation will crawl where others fly."],
  ["quad", "Quad Root (四灵根)", 0.70, 0, 170000,
    "Four diffuse elements. The root is common and slow to cultivate, even with a decent manual."],
  ["triple", "Triple Root (三灵根)", 1.00, 2, 75000,
    "Three elements in balance. A respectable foundation a diligent disciple can ride to the Golden Core."],
  ["dual", "Dual Root (双灵根)", 1.55, 5, 29000,
    "Two harmonised elements. The kind of talent that earns a seat among a sect's core disciples."],
  ["heavenly", "Heavenly Root (天灵根)", 2.60, 10, 5366,
    "A single pure element. The hallmark of a clan or sect prodigy."],
  ["swordroot", "Sword-Bone Root (剑骨灵根)", 2.75, 11, 100,
    "A talent seen once in a generation, with a cutting Metal affinity that draws the eye of sword sects."],
  ["variant", "Variant Root (异灵根)", 3.40, 14, 300,
    "Only a handful appear in a generation, each channeling a power beyond the five elements."],
  ["thunderroot", "Heavenly Thunder Root (天雷灵根)", 3.35, 13, 100,
    "A root seen once in a generation, crackling with the heavens' own lightning. Tribulations recognise their own."],
  ["iceroot", "Profound Ice Root (玄冰灵根)", 3.35, 13, 100,
    "A root seen once in a generation, attuned to glacial cold and stillness."],
  ["voidroot", "Void Spirit Root (虚灵根)", 3.45, 16, 30,
    "Seen perhaps once in a century, a root attuned to the empty Void that underlies all things."],
  ["chaos", "Chaos Root (混沌灵根)", 5.00, 22, 2,
    "A root of myth, recorded perhaps once in ten thousand years. This primordial root devours all elements."],
  ["heavenly_jade", "Heavenly Jade Root (天玉灵根)", 5.00, 22, 2,
    "A root of myth, recorded perhaps once in ten thousand years: a righteous primordial root as powerful as Chaos, with every elemental affinity and a special mastery of Light."],
];

const heavenlyRoot = ROOT_TYPES.find(row => row[0] === "heavenly");
export const TRUE_FIVE_ROOT = ["true_five", "True Five Root (真五行灵根)", heavenlyRoot[2], heavenlyRoot[3], 0,
  "Forged from Mortal Veins at the Indestructible God-Body realm. All five elements circulate in balance with the power of a Heavenly Root."];
export const ROOT_CATALOG = [...ROOT_TYPES, TRUE_FIVE_ROOT];

// Actual birth rarity of each root, computed from the ROOT_TYPES weights the
// generator rolls (engine.js rollBirthRoot). Bands name how often such a child
// appears; awakening narration and the Codex both read them, so prose can't drift.
export const ROOT_WEIGHT_TOTAL = ROOT_TYPES.reduce((sum, row) => sum + row[4], 0);
export const ROOT_RARITY_BANDS = [   // ordered rarest first; minOneIn = rarity threshold
  { key: "myth",       minOneIn: 200000, label: "Once in Ten Thousand Years", cn: "万古一遇", phrase: "a root of myth, seen perhaps once in ten thousand years" },
  { key: "era",        minOneIn: 20000,  label: "Once in a Century",          cn: "百年一遇", phrase: "a root seen perhaps once in a century" },
  { key: "generation", minOneIn: 1000,   label: "Once in a Generation",       cn: "一代一遇", phrase: "a talent born once in a generation" },
  { key: "prodigy",    minOneIn: 100,    label: "Prodigy",                    cn: "天骄",     phrase: "a prodigy's root, perhaps one child in a few hundred" },
  { key: "common",     minOneIn: 0,      label: "Common",                     cn: "寻常",     phrase: "a common root" },
];
export const ROOT_RARITY_BAND_BY_KEY = Object.fromEntries(ROOT_RARITY_BANDS.map(b => [b.key, b]));
// Probability a random birth rolls this root (0 for roots that are earned, not born).
export function rootRollChance(key) {
  const row = ROOT_TYPES.find(r => r[0] === key);
  return row && ROOT_WEIGHT_TOTAL ? row[4] / ROOT_WEIGHT_TOTAL : 0;
}
// { band, chance, oneIn } — `band` is null for roots never rolled at birth (True Five).
export function rootRarity(key) {
  const chance = rootRollChance(key);
  if (!chance) return { band: null, chance: 0, oneIn: Infinity };
  const oneIn = 1 / chance;
  return { band: ROOT_RARITY_BANDS.find(b => oneIn >= b.minOneIn), chance, oneIn };
}

// [key, display, blurb, bodyMult, qiMult, soulMult, luckBonus, weight]
// bodyMult / soulMult strengthen Constitution / Soul Sense at birth (on the birth
// ladder — see engine.physiqueBirthValue); qiMult multiplies cultivation speed
// through the spiritual root; luckBonus adds to Fortune; weight is birth rarity.
export const PHYSIQUES = [
  ["ordinary", "Ordinary Body (凡体)", "An unremarkable mortal frame.", 1.0, 1.0, 1.0, 0, 820],
  ["sturdy", "Iron-Boned Body (铁骨体)", "Born with unusually dense bones and tendons.", 1.35, 1.0, 1.0, 0, 70],
  ["spirit", "Numinous Spirit Body (灵觉体)", "Your spirit sense is preternaturally sharp.", 1.0, 1.0, 1.45, 0, 45],
  ["yang", "Nine-Yang Divine Body (九阳神体)", "A blazing yang constitution that scorches all poisons and demons.", 1.5, 1.4, 1.1, 2, 18],
  ["yin", "Grand-Yin Mystic Body (太阴玄体)", "A still, cold body that drinks moonlight and soothes the soul.", 1.1, 1.5, 1.4, 2, 16],
  ["dao", "Innate Dao Embryo (先天道胎)", "A body the heavens themselves seem to have shaped for cultivation.", 1.6, 1.7, 1.6, 4, 6],
  ["phoenix", "Vermilion Phoenix Body (朱雀涅槃体)", "A body of fire and renewal that rises from its own ashes.", 1.3, 1.4, 1.2, 2, 10],
  ["gale", "Gale-Spirit Body (罡风之体)", "Quicksilver flesh, light as wind and twice as hard to pin.", 1.1, 1.2, 1.2, 1, 12],
  ["swordheart", "Sword-Heart Body (剑心通明体)", "A body and mind honed for the blade; killing intent comes as easily as breath.", 1.2, 1.2, 1.4, 1, 11],
  ["titan", "Earth-Titan Body (后土巨灵体)", "Flesh like living mountain-rock — slow to gather qi, but all but unbreakable.", 1.9, 0.9, 1.0, 0, 9],
  ["jade_dragon", "Jade Dragon Body (玉龙神体)", "The jade sovereign of dragons draws all elements into its scales. A Heavenly Jade Root quickens its renewal.", 1.7, 1.6, 1.3, 3, 2],
  ["dragon", "True Dragon Body (真龙之躯)", "The blood of dragons runs in you — overwhelming in body and qi alike.", 1.7, 1.5, 1.2, 3, 4],
  ["immortal", "Undying Golden Body (不灭金身)", "Legends say such flesh cannot truly die while a single drop of blood remains.", 2.2, 1.3, 1.2, 5, 2],
];

// A physique's rarity tier and specialty, derived from its row (so new physiques
// classify themselves): rarity from the birth weight, specialty from whichever of
// its body / qi / soul multipliers stand out.
export const PHYSIQUE_RARITY = [[400, "Common"], [40, "Uncommon"], [9, "Rare"], [3, "Legendary"], [0, "Mythic"]];
export function physiqueProfile(key) {
  const row = PHYSIQUES.find(p => p[0] === key) || PHYSIQUES[0];
  const [, , , body, qi, soul, luck, weight] = row;
  const tierIdx = PHYSIQUE_RARITY.findIndex(([min]) => weight >= min);
  const top = Math.max(body, qi, soul);
  const focus = top <= 1 ? [] : [["Body", body], ["Qi", qi], ["Soul", soul]]
    .filter(([, m]) => m > 1 && m >= top - 0.15).map(([n]) => n);
  return { key: row[0], rarity: PHYSIQUE_RARITY[tierIdx][1], rarityRank: PHYSIQUE_RARITY.length - 1 - tierIdx,
    focus: focus.length ? focus.join(" & ") : "None", body, qi, soul, luck, weight };
}

// [key, display, blurb, reputation, spiritStones, items, weight]
export const BACKGROUNDS = [
  ["slave", "Bond-Slave (奴籍)", "You were born property in a cultivator's household. You own nothing — not even your name.", -20, 0, [], 70],
  ["beggar", "Gutter Orphan (孤儿)", "Abandoned in a mortal city's slums, you survived on scraps and spite.", -10, 1, [], 110],
  ["peasant", "Peasant Child (农户)", "A farming family's child, far from any sect, ignorant of cultivation.", 0, 3, [], 200],
  ["hunter", "Hunter's Child (猎户)", "Raised in a mountain hamlet on game and old martial drills.", 0, 6, ["Coarse Iron Saber"], 150],
  ["merchant", "Merchant Family (商贾)", "Born to traders with coin enough to buy a cultivating child a foothold.", 8, 30, ["Spirit-Gathering Charm"], 120],
  ["martial", "Martial Clan (武宗)", "A clan of body-cultivators with drills, weapons and old grudges.", 12, 18, ["Tiger-Bone Manual"], 90],
  ["scholar", "Scholar House (书香门第)", "A learned family — ink, classics, and a quiet talent for comprehension.", 10, 22, ["Annotated Dao Classic"], 80],
  ["sect", "Cultivation Sect Disciple (宗门弟子)", "Born within a proper sect's walls, expected to cultivate from the cradle.", 25, 60, ["Outer-Sect Robes", "Qi-Gathering Pill"], 70],
  ["noble", "Noble Cultivation Clan (世家)", "An ancient family of golden cores and ancestral techniques.", 40, 150, ["Clan Spirit Sword", "Foundation Pill"], 35],
  ["royal", "Imperial Bloodline (皇族)", "A child of an immortal-blooded dynasty that rules ten thousand li.", 60, 400, ["Dragon-Pattern Jade", "Imperial Body Lotion"], 14],
  ["imperial_heir", "Imperial Heir (皇储)", "The acknowledged Crown Heir of an immortal-blooded Sovereign Dynasty — raised beneath golden dragon eaves atop an ancient Immortal Citadel.", 100, 1200, ["Imperial Dragon Seal", "Dragon-Pattern Jade", "Foundation Pill", "Imperial Body Lotion"], 4],
  ["demon", "Demonic Sect Scion (魔道传人)", "Heir to a hunted devil-path lineage — feared, powerful, and alone.", -5, 120, ["Blood Refining Manual", "Soul-Eating Talisman"], 25],
  ["hermit", "Hidden Master's Heir (隐世传人)", "Found and raised by a reclusive ancient who saw something in you.", 5, 40, ["Mysterious Jade Slip", "Spirit Herb Bundle"], 18],
  ["fallen", "Fallen Noble (没落世家)", "Your once-great clan crumbled before you were grown; you carry an old name, old debts, and one heirloom blade.", 5, 20, ["Clan Spirit Sword"], 55],
  ["corsair", "Sea-Raider's Child (海寇遗孤)", "Raised on a reaver fleet among salt, blood and stolen relics, you learned the knife before the brush.", -8, 24, ["Salt-Stained Cutlass"], 45],
  ["temple", "Temple Foundling (古刹弃儿)", "Left at a mountain monastery's gate and raised on sutras and cold gruel; the bells still ring in your dreams.", 6, 4, ["Worn Monastery Sutra"], 60],
  ["physician", "Physician's Child (杏林之家)", "Raised among herbs and silver needles, you could tell a poppy from a poison blindfold before you could read.", 8, 18, ["Spirit Herb Bundle"], 55],
  ["nomad", "Steppe Nomad (草原牧民)", "Born to the horse-clans under open sky — hardy, far-wandering, and a stranger to every sect.", 0, 8, [], 70],
];

// [text, comp, body, soul, luck, weight]
export const BIRTH_OMENS = [
  ["The midwife swore the room smelled of plum blossom though it was deep winter.", 0, 0, 1, 1, 60],
  ["You were born without crying, eyes already open and strangely calm.", 2, 0, 1, 0, 40],
  ["A white crane circled the roof three times and flew east.", 0, 0, 0, 2, 35],
  ["Lightning split a clear sky the moment you drew breath.", 1, 1, 0, 1, 25],
  ["A wandering fortune-teller fled the village, babbling of a 'star out of place'.", 1, 0, 1, -1, 30],
  ["You were born under a blood moon — the elders made warding signs.", 0, 1, 0, -2, 28],
  ["Nothing unusual happened at all. The heavens did not deign to notice.", 0, 0, 0, 0, 220],
  ["A spring bubbled up in the dry courtyard and ran sweet for a day.", 0, 0, 1, 2, 22],
  ["Crows gathered by the hundred and would not be driven off.", 0, 0, 1, -3, 18],
  ["An old turtle climbed from the river and bowed its head toward the house.", 1, 0, 1, 3, 10],
  ["Every flower in the valley bloomed at once the night you were born, then withered by dawn.", 1, 0, 1, 1, 18],
  ["A two-headed serpent was found coiled on the threshold, and could not be killed.", 0, 1, 0, -2, 16],
  ["Nine cranes flew down and kept vigil on the roof-ridge until you were named.", 1, 0, 1, 2, 9],
  ["The dry well ran with sweet wine for the space of a single breath.", 0, 0, 0, 3, 12],
  ["A meteor fell into the western hills the hour of your birth; treasure-hunters dig for it still.", 1, 1, 0, 1, 14],
  ["Your grandmother dreamed of a golden dragon coiling into your mother's womb.", 2, 1, 1, 1, 7],
  ["The family's old blind dog stared at your cradle and howled for three nights running.", 0, 0, 1, -3, 20],
  ["Frost-flowers spread across every window though it was the height of summer.", 1, 0, 1, 0, 16],
  ["You did not breathe for a full minute — then laughed, instead of crying.", 2, 0, 1, -1, 12],
  ["A wandering monk left a single copper coin in your swaddling and walked away without a word.", 0, 0, 1, 2, 14],
];

export const SURNAMES = ["Li","Wang","Zhang","Han","Mu","Lin","Ye","Xiao","Chu","Bai","Gu","Jiang","Yun","Ji","Su","Tang","Feng","Ling","Shen","Qin","Ning","Xu","Cao","Luo","Xie","Pei","Meng","Zhou","Gongsun","Murong","Ouyang","Sikong","Wei","Qi","Song","Lu","Yuan","Lian","He","Duan"];
export const GIVEN_FIRST = ["Tian","Yun","Xuan","Ling","Chen","Yu","Hao","Jian","Wu","Zhen","Bei","Fei","Qing","Han","Yan","Mo","Xi","Lan","Rou","Shu","Zhi","Yue","Zhao","Rui","Zhu","Ning","Wen","Qiu","Kun","Jin","Shuang","Ran","Heng","Xing","Lian","Zuo","Ying","Tong","Chao","Zong"];
export const GIVEN_SECOND = ["feng","long","yu","xue","er","ming","yan","shan","hai","chuan","yao","xin","zhi","ge","yi","lei","guang","yin","lou","ce","ru","qiu","lan","he","bai","wen","shuang","ning","zhao","lin","que","zhen","xiang","ting","xing","yuan","chen","ran","mu","jing"];

// key -> [display, tier, qiMultBonus, atkBonus, blurb]
export const TECHNIQUES = {
  basic_breathing: ["Mortal Breathing Art", 0, 0.00, 0, "The crudest method of drawing qi — better than nothing."],
  azure_cloud: ["Azure Cloud Scripture", 1, 0.15, 4, "A clean, orthodox circulation art favoured by righteous sects."],
  five_beasts: ["Five Beasts Body Sutra", 1, 0.05, 10, "Hardens flesh and bone through animal forms."],
  blood_refine: ["Blood Refining Manual", 2, 0.25, 14, "A demonic art — swift, potent, and a little hungry for life."],
  nine_yang: ["Nine-Yang Profound Art", 2, 0.30, 12, "A blazing yang scripture that pairs perfectly with a yang body."],
  moon_mirror: ["Moon-Mirror Heart Sutra", 2, 0.28, 8, "Stills the mind to a silver pool, sharpening the soul."],
  great_void: ["Great Void Immortal Canon", 3, 0.55, 22, "A near-mythical immortal canon said to lead all the way to ascension."],
  vajra_fist: ["Vajra Fist", 1, 0, 10, "A close strike that breaks through guard. Requires gauntlets."],
  heaven_palm: ["Heaven-Engulfing Palm", 3, 0, 20, "A sweeping physical blow that sunders armour. Requires gauntlets."],
  sword_rain: ["Myriad Sword Rain Art", 2, 0.20, 14, "A storm of flying swords that strikes again and again."],
  mirror_parry: ["Mirror-Light Body Art", 2, 0.18, 8, "A defensive art that turns a foe's own force back upon them."],
  spirit_bind: ["Spirit-Binding Seal", 2, 0.16, 6, "Soul-script that shackles an enemy's qi and will."],
  frost_lotus: ["Frost Lotus Palm", 2, 0.22, 11, "A blossoming palm of killing frost that can freeze a foe mid-step."],
  thunder_step: ["Nine-Heaven Thunder Step", 2, 0.24, 13, "Blink between thunderclaps, striking twice and quickening your own movements."],
  vajra_body: ["Vajra Indestructible Body", 2, 0.10, 6, "A Buddhist body-art of golden, unbreakable flesh that regenerates wounds."],
  tide_palm: ["Tide-Calling Palm", 2, 0.22, 12, "A surging Water art whose drowning pressure saps a foe's strength."],
  mountain_seal: ["Mountain-Bearing Seal", 2, 0.20, 14, "An Earth art that drops a mountain's weight on a foe, crushing and pinning them."],
  heaven_slash: ["Heaven-Splitting Sabre", 3, 0.42, 20, "A single annihilating cut that leaves you spent."],
  samsara_palm: ["Samsara Heaven-Turning Palm", 3, 0.50, 18, "Turn the wheel of life and death; void force that rends the foe and mends you."],
  mountain_render: ["Mountain-Splitting Sunder (裂山诀)", 2, 0.20, 14, "An Earth art that shatters a foe's guard, leaving their defenses rent and open."],
  flowing_light: ["Flowing-Light Sword (流光剑诀)", 2, 0.22, 12, "Quicksilver sword-light that scores a foe's armour with every glittering pass."],
  soul_reap: ["Soul-Reaping Scythe (夺魂镰)", 3, 0.40, 18, "A demonic scythe that reaps a faltering foe's very soul — death to the near-dead."],
  // — sect-exclusive signature arts (taught only by their sect, at high rank) —
  cloudmist_veil: ["Cloud-Mist Veiling Art (云雾隐)", 3, 0.30, 12, "Cloud Mist's hidden art — wreathe yourself in mist, shielded, serene, untouchable."],
  fiveelem_cycle: ["Five Elements Rotation (五行轮转)", 3, 0.42, 20, "Turn the five phases in endless cycle, each blow striking a foe's weakness."],
  spiritbeast_primal: ["Primal Beast Descent (蛮兽降世)", 3, 0.40, 22, "Call the savage spirit of the primordial beasts down into your own flesh."],
  azure_formation: ["Azure Sword Formation (青云剑阵)", 3, 0.55, 26, "The Azure Cloud Sect's grand formation of ten thousand azure flying swords."],
  heavensword_myriad: ["Ten-Thousand Swords Return (万剑归宗)", 3, 0.60, 30, "The Heavenly Sword Sect's supreme art — every blade under heaven heeds your call."],
  bloodcult_sea: ["Boundless Blood Sea (血海无边)", 3, 0.45, 22, "Drown the world in a sea of blood that feeds your every wound. The heavens recoil."],
  pillpavilion_flame: ["Nine-Cauldron Spirit Fire", 3, 0.44, 22, "Open nine alchemical furnaces at once and loose their refining flames."],
  frostpalace_domain: ["Ten-Thousand Mile Frost", 3, 0.48, 20, "Draw down the stillness of the glacial moon, freezing every foe in reach."],
  tidecourt_return: ["Tide Turns at Dusk", 3, 0.38, 20, "Turn a rolling wave into a current that saps a foe's strength."],
  stonebell_echo: ["Echo of the Stone Bell", 3, 0.45, 22, "A resonant pulse breaks the guard of those nearby."],
  stormspire_lamp: ["Thousand Lantern Storm", 3, 0.48, 24, "Bolts dance between the lamps above a battlefield."],
  starforge_descent: ["Astral Starfall Array", 3, 0.58, 28, "Anchor an array to distant stars and call their force through armor and wards."],
};

/* Movement arts (轻功): a light-body discipline letting a cultivator skim rivers
 * and leap whole mountains. The more you practise, the more road-stages you
 * cover with each travel deed — so the realm shrinks as your footwork ripens.
 * [key, name, cn, tier (price band), maxSpeed (extra stages/deed at mastery), blurb] */
export const MOVEMENT_ARTS = [
  ["windstep",   "Wind-Treading Step",  "微风踏",   0, 1, "A basic light-body skill — skim a half-step above the dust, tireless on the road."],
  ["cloudstride","Cloud-Soaring Stride","踏云步",   1, 2, "Tread the empty air as if on cloud, crossing a valley in a single bound."],
  ["shrink_inch","Inch-Shrinking Step", "缩地成寸", 2, 3, "Fold the road beneath your feet — a thousand li shrink to a single inch."],
  ["void_rift",  "Void-Rift Shift",     "虚空挪移", 3, 4, "Tear a seam in space and step through it; mountains are no barrier at all."],
];
export const MOVEMENT_BY_KEY = Object.fromEntries(MOVEMENT_ARTS.map(m => [m[0], m]));

// [key, display, charmBonus, blurb, weight]
export const APPEARANCES = [
  ["hideous", "Hideous (丑陋)", -25, "Scarred and misshapen; strangers flinch and look away.", 35],
  ["weathered", "Weathered (沧桑)", -3, "A hard, careworn face that has seen too much too young — but there's a flinty appeal in it.", 120],
  ["plain", "Plain (相貌平平)", -8, "An utterly forgettable face in any crowd.", 180],
  ["ordinary", "Ordinary (寻常)", 0, "Neither handsome nor homely — simply unremarkable.", 320],
  ["comely", "Comely (清秀)", 10, "Pleasant to look upon, with clear bright eyes.", 200],
  ["roguish", "Roguish (风流)", 16, "A wicked, careless handsomeness that charms even as it warns.", 95],
  ["striking", "Striking (俊美)", 22, "Strikingly handsome; heads turn when you pass.", 110],
  ["ethereal", "Ethereal Fairness (空灵之美)", 30, "A delicate, otherworldly fairness, as though you were not quite made for this world.", 50],
  ["peerless", "Peerless Beauty (倾国倾城)", 38, "A face from a master's painting — a beauty to topple cities.", 35],
  ["immortal", "Immortal Grace (谪仙之姿)", 55, "An otherworldly presence that stills a room the moment you enter.", 12],
];

// [key, name, alignment, element, prestige, joinMinRealm, joinTier, speedBonus, repOnJoin, blurb]
export const SECTS = [
  ["cloudmist", "Cloud Mist Sect (云雾宗)", "righteous", null, 1, 1, 0, 0.15, 5,
    "A humble mountain sect that takes in nearly any youth with a flicker of talent. A gentle first rung on the ladder."],
  ["fiveelem", "Five Elements Pavilion (五行阁)", "neutral", null, 2, 1, 1, 0.25, 8,
    "A pragmatic order that welcomes every spiritual root, prizing balance over purity. Rich in resources, poor in glory."],
  ["spiritbeast", "Spirit Beast Valley (灵兽谷)", "neutral", "Earth", 2, 1, 1, 0.30, 6,
    "Beast-tamers who roam the wild ranges with monstrous companions at heel."],
  ["azure", "Azure Cloud Sect (青云宗)", "righteous", "Wood", 3, 1, 3, 0.42, 18,
    "One of the great orthodox sects; its azure robes open doors across ten thousand li. It accepts only genuine talent."],
  ["heavensword", "Heavenly Sword Sect (天剑宗)", "righteous", "Metal", 4, 2, 4, 0.58, 25,
    "An elite sword sect of cold-eyed killers that admits only the very sharpest blades. To wear its crest is to be feared."],
  ["bloodcult", "Blood Demon Cult (血魔教)", "demonic", "Dark", 2, 1, 1, 0.55, -20,
    "A hunted devil-path cult. Power comes fast and red, but every righteous sect under heaven will want your head."],
  ["pillpavilion", "Myriad Pill Pavilion (万丹阁)", "neutral", "Fire", 3, 1, 2, 0.38, 13,
    "Its alchemists hold open lessons in the Cloud Marsh and guard the secret of nine spirit furnaces."],
  ["frostpalace", "Glacial Moon Palace (寒月宫)", "righteous", "Ice", 3, 2, 3, 0.44, 18,
    "Wardens of a spring beneath the Frost Peaks, whose disciples study the silence of the winter moon."],
  ["tidecourt", "Returning Tide Court (回潮庭)", "neutral", "Water", 2, 1, 1, 0.32, 9,
    "Marsh pilots who chart the currents of qi and shelter the ferries of the southern waterways."],
  ["stonebell", "Stone Bell Monastery (石钟寺)", "righteous", "Earth", 3, 1, 2, 0.40, 16,
    "At each dawn the mountain answers their great bell. The monks train breath and body together."],
  ["stormspire", "Storm Lantern Spire (雷灯塔)", "neutral", "Lightning", 3, 1, 2, 0.46, 14,
    "Keepers of the beacon fires on the waste roads. They bind the summer lightning in jade lamps."],
  ["starforge", "Starfall Observatory (摘星楼)", "neutral", "Void", 4, 2, 4, 0.56, 23,
    "Star-readers track the rifts over Starfall and bind the force of falling stars into formations."],
];
export const SECT_BY_KEY = Object.fromEntries(SECTS.map(s => [s[0], s]));

export const ROOT_TIER = { none:0, waste:0, quad:1, triple:2, dual:3, heavenly:4, true_five:4, swordroot:4, variant:5, thunderroot:5, iceroot:5, voidroot:5, chaos:6, heavenly_jade:6 };
// Representative root for a given tier (used by bloodline genetics).
export const ROOT_BY_TIER = { 0:"waste", 1:"quad", 2:"triple", 3:"dual", 4:"heavenly", 5:"variant", 6:"chaos" };

// [name, minRealm, minContribution, speedBonus, stipend, minMissions, minReputation]
// Promotion now also demands missions run for the sect and a name worth the rank;
// from Core Disciple up, a promotion trial-by-combat stands between the ranks.
export const SECT_RANKS = [
  ["Outer Disciple (外门弟子)", 0, 0,    0.00, 2,    0,  0],
  ["Inner Disciple (内门弟子)", 2, 60,   0.10, 6,    2,  0],
  ["Core Disciple (核心弟子)", 3, 220,  0.22, 16,   5,  25],
  ["Elder (长老)",             4, 650,  0.38, 45,   9,  60],
  ["Grand Elder (太上长老)",   6, 2200, 0.58, 120,  14, 120],
  ["Sect Master (宗主)",       7, 6500, 0.85, 300,  20, 200],
];
// A promotion trial pits you against a rank-guardian whose strength scales with
// the rank you reach into (index by the target rank). 0 = no trial (auto).
export const SECT_TRIAL_FACTOR = [0, 0, 0.85, 1.0, 1.2, 1.5];

// Each sect teaches its own arts, unlocked as you climb its ranks and paid for in
// contribution. The last entry of each is the sect's exclusive signature art.
// [techKey, minRank (index into SECT_RANKS), contributionCost]
export const SECT_ARTS = {
  cloudmist:   [["azure_cloud", 0, 35], ["moon_mirror", 1, 110], ["mirror_parry", 2, 220], ["cloudmist_veil", 3, 460]],
  fiveelem:    [["frost_lotus", 0, 45], ["tide_palm", 1, 110], ["mountain_seal", 1, 130], ["mountain_render", 2, 240], ["nine_yang", 2, 230], ["fiveelem_cycle", 3, 480]],
  spiritbeast: [["five_beasts", 0, 35], ["spirit_bind", 1, 120], ["vajra_body", 2, 220], ["spiritbeast_primal", 3, 470]],
  azure:       [["azure_cloud", 0, 45], ["sword_rain", 1, 140], ["flowing_light", 2, 250], ["great_void", 3, 430], ["azure_formation", 4, 820]],
  heavensword: [["sword_rain", 0, 55], ["thunder_step", 1, 150], ["flowing_light", 2, 250], ["heaven_slash", 3, 440], ["heavensword_myriad", 4, 920]],
  bloodcult:   [["blood_refine", 0, 45], ["spirit_bind", 1, 120], ["soul_reap", 2, 260], ["samsara_palm", 3, 440], ["bloodcult_sea", 3, 480]],
  pillpavilion: [["nine_yang", 0, 60], ["vajra_body", 1, 140], ["pillpavilion_flame", 3, 550]],
  frostpalace: [["frost_lotus", 0, 50], ["moon_mirror", 1, 130], ["spirit_bind", 2, 250], ["frostpalace_domain", 3, 590]],
  tidecourt: [["tide_palm", 0, 50], ["moon_mirror", 1, 140], ["tidecourt_return", 3, 500]],
  stonebell: [["mountain_seal", 0, 50], ["vajra_body", 1, 130], ["stonebell_echo", 3, 570]],
  stormspire: [["thunder_step", 0, 60], ["spirit_bind", 1, 140], ["stormspire_lamp", 3, 610]],
  starforge: [["spirit_bind", 0, 60], ["thunder_step", 1, 155], ["great_void", 2, 320], ["starforge_descent", 4, 900]],
};

// [name, minRank, contribution, stones, danger, blurb, reward?]
// reward (optional): "herbs" | "pill" | "rep" | "treasure" — a flavourful bonus
// beyond the usual stones, so missions vary in what they give as well as ask.
export const SECT_QUESTS = [
  // — Outer Disciple chores —
  ["Tend the Spirit Herb Gardens", 0, 8, 4, 0.05, "Quiet, patient work weeding the sect's spirit fields.", "herbs"],
  ["Patrol the Outer Mountain", 0, 14, 8, 0.25, "Walk the boundary wards and chase off stray beasts."],
  ["Gather Frost Lotus on the Cold Peak", 0, 20, 12, 0.30, "Climb the freezing summit for a rare alchemical bloom.", "herbs"],
  ["Sweep the Ancestral Hall", 0, 10, 5, 0.02, "Dust the patriarchs' tablets and trim ten thousand candle-wicks."],
  ["Carry a Message to a Branch Hall", 0, 16, 10, 0.18, "Run a sealed dispatch down the mountain roads before the new moon."],
  // — Inner Disciple duties —
  ["Hunt a Rampaging Spirit Beast", 1, 38, 26, 0.55, "A horned beast has been savaging the foothill villages."],
  ["Subjugate a Rogue Cultivator", 1, 55, 42, 0.60, "A masked rogue has been robbing the sect's outer disciples."],
  ["Guard the Treasury by Night", 1, 44, 30, 0.40, "Stand the midnight watch over the sect's vault of relics."],
  ["Recover Stolen Sect Manuals", 1, 62, 40, 0.58, "Thieves made off with three jade slips of the sect's arts — get them back.", "rep"],
  // — Core Disciple charges —
  ["Escort an Elder's Caravan", 2, 90, 64, 0.45, "Guard a treasure caravan across bandit-haunted passes."],
  ["Cleanse a Demonic Nest", 2, 150, 115, 0.72, "Burn out a corpse-refiner's lair festering in the marsh."],
  ["Win Face at an Allied Sect's Feast", 2, 110, 70, 0.20, "Represent the sect at a grand banquet; do not lose face.", "rep"],
  ["Tend the Grand Alchemy Furnace", 2, 120, 60, 0.35, "Mind a month-long refining; the elders will share the pills.", "pill"],
  // — Elder commissions —
  ["Chart a Secret Realm Rift", 3, 280, 210, 0.66, "Enter a newly-opened ruin and map its perils for the sect."],
  ["Slay a Devil-Path Elder", 3, 360, 240, 0.80, "A demonic elder has cursed the sect's water; end them.", "treasure"],
  ["Negotiate a Border Truce", 3, 300, 180, 0.30, "Broker peace with a jealous neighbour sect before blood is spilled.", "rep"],
  // — Grand Elder undertakings —
  ["Lead a Punitive Expedition", 4, 620, 460, 0.78, "Take a war-band to humble a sect that slighted yours."],
  ["Seal a Rampaging Earth Dragon", 4, 760, 520, 0.85, "An ancient dragon stirs beneath the spirit vein; bind it or die.", "treasure"],
];

export function relationshipLabel(a) {
  if (a <= -60) return "Sworn Enemy";
  if (a <= -25) return "Hostile";
  if (a < 25) return "Acquaintance";
  if (a < 55) return "Friendly";
  if (a < 80) return "Close";
  return "Inseparable";
}

// Blood relationships are independent of public offices and marital status.
export const KIN_UNION_KIN = /^(?:(?:Great[- ]?)*(?:Grand)?(?:Mother|Father|Parent|Son|Daughter|Child|Uncle|Aunt|Nephew|Niece)|(?:Half[- ])?(?:Brother|Sister|Sibling)|(?:Honoured )?Ancestor|Descendant|Cousin|Relative)$/i;
export const CLOSE_KIN = /^(?:Mother|Father|Parent|Son|Daughter|Child|(?:Half[- ])?(?:Brother|Sister|Sibling))$/i;
export const DYNASTIC_TRAIT = { name: "Dragon Vein Concord", protection: 0.80 };
export const NPC_FAMILY = { birth: 0.12, heirlessBirth: 0.36, birthInterval: 4, extraMatch: 0.30 };
export const HOUSE_MATCH_CHANCE = { imperial: 0.45, noble: 0.15 };
export const KIN_UNION_BACKGROUNDS = ["noble", "royal", "imperial_heir"];
export const KIN_UNION_DEFECT = { close: 0.25, distant: 0.1, compounding: 0.15 };   // first degree · extended · per affected parent
export const KIN_UNION_DEFECT_MULT = 0.8;   // constitution & soul of a child who bears the cost
export const KIN_UNION_PURITY_KEEP = 0.9;   // share of bloodline purity an heir keeps (an outside match keeps 0.6)
export const ROLE_LABEL = { master:"Master", rival:"Rival", friend:"Friend", companion:"Dao Companion", enemy:"Enemy", mentor:"Mentor", sworn:"Sworn Sibling" };
// A married companion's kin label, by their sex.
export const spouseLabel = n => n.sex === "female" ? "Wife" : n.sex === "male" ? "Husband" : "Dao Partner";
// Whom your heart turns toward: governs the sex of every suitor & dao companion.
export const ORIENTATIONS = [
  { key: "opposite", name: "Opposite Sex", cn: "异性" },
  { key: "same", name: "Same Sex", cn: "同性" },
  { key: "any", name: "Any", cn: "不限" },
];
export const HAREM_CAP = 6;   // how many dao companions you may gather at once

/* World Eras (天时): the realm turns through long ages that colour every life —
 * shifting how fast qi gathers, how dangerous the roads are, and which fates
 * tend to befall a cultivator. The world keeps turning across reincarnations. */
// [key, name, cn, blurb, cultMult, dangerMult, breakBonus, priceMult]
export const ERAS = [
  ["abundance", "Age of Abundance", "盛世", "Spirit qi runs thick and the realm is at peace; cultivation flourishes and fortune comes easily.", 1.15, 0.85, 0.00, 0.80],
  ["warring",   "Warring Era",      "乱世", "The great sects clash and war-bands roam; blood is cheap and the strong devour the weak.", 1.00, 1.30, 0.00, 1.25],
  ["demontide", "Demon Tide",       "魔潮", "Devil-path cultivators and corpse-fiends surge from the wastes; the righteous stand besieged.", 0.95, 1.45, 0.00, 1.20],
  ["drought",   "Spiritual Drought","灵气枯竭", "The heavens' qi thins to a trickle; every breakthrough is dearly bought and lifespans matter.", 0.78, 1.00, -0.03, 1.50],
  ["dawn",      "Dawn of Ascension","飞升之兆", "Auspicious signs fill the sky; the long-shut path to immortality seems, for a while, to stand open.", 1.25, 1.10, 0.06, 1.00],
];
export const ERA_BY_KEY = Object.fromEntries(ERAS.map(e => [e[0], e]));
export const eraAt = key => ERA_BY_KEY[key] || ERAS[0];
export const TOURNAMENT_TITLES = [[1,"Champion"],[2,"Runner-up"],[4,"Top Four"],[8,"Top Eight"]];

export const ARTIFACT_GRADES = ["Mortal","Spirit","Earth","Heaven","Immortal"];
export const ARTIFACT_GRADE_RANK = Object.fromEntries(ARTIFACT_GRADES.map((g,i)=>[g,i]));

// Equipment slots — a cultivator binds one treasure per slot.
// [key, name, cn, icon, blurb]
export const EQUIP_SLOTS = [
  ["weapon",    "Weapon",         "兵器", "⚔️", "Flying swords, blades and spears — your raw killing power."],
  ["treasure",  "Magic Treasure", "法宝", "🔮", "Offensive dharma treasures that channel spells and qi."],
  ["robe",      "Robe",           "法袍", "🥋", "Defensive robes and armour that turn aside blows and harden the body."],
  ["headpiece", "Headpiece",      "宝冠", "👑", "Crowns and diadems that sharpen the spirit and quicken cultivation."],
  ["boots",     "Boots",          "灵靴", "🥾", "Footwork treasures — evade blows and outpace any foe."],
  ["ring",      "Ring & Pendant", "戒指", "💍", "Rings and pendants holding varied arts: qi, lifesteal, fortune."],
];
export const EQUIP_SLOT_KEYS = EQUIP_SLOTS.map(s => s[0]);
export const EQUIP_SLOT_BY_KEY = Object.fromEntries(EQUIP_SLOTS.map(s => [s[0], s]));

// [key, name, slot, grade, effects, blurb]
// effects keys (all optional, fractions unless noted):
//   atk  — % combat power           qi   — % cultivation/qi speed
//   def  — flat combat mitigation    hp   — % max battle HP
//   dodge— flat dodge chance         crit — flat crit chance
//   life — passive lifesteal on hits qiMax— % max qi pool
export const ARTIFACTS = [
  // ── Weapons (兵器) ──────────────────────────────────────────────────────
  ["iron_sword",      "Chipped Iron Sword",        "weapon", "Mortal",   { atk: 0.06, crit: 0.02 },                     "A mortal-forged blade, barely a cut above a farmer's tool."],
  ["bronze_saber",    "Bronze Ringed Saber",       "weapon", "Mortal",   { atk: 0.07 },                                 "A heavy ring-pommel saber; ungainly, but it bites."],
  ["green_spear",     "Greenwood Spirit Spear",    "weapon", "Spirit",   { atk: 0.15, crit: 0.03 },                     "A spear grown from a thousand-year spirit-bamboo; light, swift and keen."],
  ["jade_gauntlets", "Jade Thread Gauntlets", "weapon", "Spirit", { atk: 0.16, hp: 0.06 }, "Jade threads draw tight with each clenched fist."],
  ["vajra_gauntlets", "Vajra Gauntlets", "weapon", "Heaven", { atk: 0.52, hp: 0.12 }, "The pressure of a mountain held in the palm."],
  ["azure_sword",     "Azure Flying Sword",        "weapon", "Spirit",   { atk: 0.16, qi: 0.02, crit: 0.04 },           "A true flying sword that hums and circles at its master's will."],
  ["python_whip",     "Coiling Python Whip",       "weapon", "Spirit",   { atk: 0.14, dodge: 0.04 },                    "A barbed spirit-whip that lashes and recoils, hard to corner against."],
  ["moonfrost_sabre", "Moon-Frost Sabre",          "weapon", "Earth",    { atk: 0.30, crit: 0.06 },                     "A curved sabre wreathed in cold light that bites deeper with every draw."],
  ["vermilion_blade", "Vermilion Blood Blade",     "weapon", "Earth",    { atk: 0.32, life: 0.06 },                     "A devil-path blade slick with old blood that feeds on the wounds it makes."],
  ["thunder_halberd", "Thunderclap Halberd",       "weapon", "Earth",    { atk: 0.33, crit: 0.05 },                     "A great halberd that cracks like a thunderhead with every sweep."],
  ["seven_star_sword","Seven-Star Northern Sword", "weapon", "Heaven",   { atk: 0.52, crit: 0.10 },                     "Forged under the seven stars of the north; its edge splits starlight."],
  ["heaven_cleaver",  "Heaven-Cleaving Greatsword","weapon", "Heaven",   { atk: 0.58, crit: 0.05, hp: 0.05 },           "A colossal blade said to have once parted a mountain in a single stroke."],
  ["dragonbone_spear","Dragonbone War Spear",      "weapon", "Heaven",   { atk: 0.54, hp: 0.06 },                       "Wrought from a true dragon's spine; it strikes with the weight of a leviathan."],
  ["glacial_sword",   "Glacial Tide Sword",        "weapon", "Heaven",   { atk: 0.53, crit: 0.08 },                     "A blade of everfrost that sheathes the foe in killing rime with each stroke."],
  ["thunderbolt_spear","Thunderbolt Sky-Spear",    "weapon", "Heaven",   { atk: 0.54, crit: 0.07 },                     "A spear that draws down the sky's own thunder at the thrust."],
  ["taibai_sword",    "Tai-Bai Immortal Sword",    "weapon", "Immortal", { atk: 0.94, crit: 0.14 },                     "An immortal's sword-spirit; one cut severs cause from effect."],
  ["mountain_axe",    "Mountain-Splitting Axe",    "weapon", "Immortal", { atk: 0.90, def: 0.08 },                      "A primordial axe that cleaves peaks; its haft alone could anchor a sect."],
  ["iron_scythe",    "Iron Reaping Scythe",       "weapon", "Mortal",   { atk: 0.07 }, "A sturdy iron crescent on a long ash haft.", null, "scythe"],
  ["shadow_scythe",  "Shadow Reaping Scythe",     "weapon", "Earth",    { atk: 0.30, life: 0.04 }, "A shadow-forged crescent that drinks a little of its wielder's spoils.", "Dark", "scythe"],
  ["blood_scythe",    "Abyssal Blood Scythe",      "weapon", "Immortal", { atk: 0.90, life: 0.10 },                     "A devil-immortal's scythe that reaps life and pours it into its wielder."],
  // ── Magic Treasures (法宝) ──────────────────────────────────────────────
  ["talisman",        "Yellow Paper Talisman",     "treasure", "Mortal",   { atk: 0.05, def: 0.02 },                    "A bundle of crude warding charms."],
  ["spirit_bottle",   "Azure Spirit-Gathering Bottle","treasure","Spirit", { atk: 0.10, qi: 0.08 },                     "A slender vase that inhales ambient spirit-qi and breathes it back into you."],
  ["frost_mirror",    "Frost-Moon Mirror",         "treasure", "Spirit",   { atk: 0.14, qi: 0.05, def: 0.04 },          "A cold silver disc that drinks moonlight and turns a foe's spells back as ice."],
  ["wood_vine",       "Verdant Wood-Spirit Vine",  "treasure", "Spirit",   { atk: 0.15, life: 0.04 },                   "A living vine-treasure that snares the foe and siphons their vitality."],
  ["flame_gourd",     "Crimson Flame Gourd",       "treasure", "Earth",    { atk: 0.30, qi: 0.05 },                     "Belches a torrent of spirit-fire that melts iron and beast alike."],
  ["element_pagoda",  "Five Elements Pagoda",      "treasure", "Earth",    { atk: 0.28, qi: 0.10 },                     "A layered treasure-pagoda that grinds enemies between the five elements."],
  ["bone_banner",     "Ten-Thousand Ghost Banner", "treasure", "Earth",    { atk: 0.30, life: 0.06 },                   "A demonic banner that looses a howling tide of vengeful spirits."],
  ["thunder_drum",    "Nine-Heaven Thunder Drum",  "treasure", "Earth",    { atk: 0.34, crit: 0.05 },                   "One beat looses the wrath of heaven; thunder rolls across the field."],
  ["soulbind_mirror", "Soul-Binding Bronze Mirror","treasure", "Earth",    { atk: 0.26, def: 0.06 },                    "An ancient mirror that pins a foe's spirit in place and dulls their blows."],
  ["dragon_cauldron", "Nine Dragon Cauldron",      "treasure", "Heaven",   { atk: 0.55, qi: 0.16 },                     "Nine dragons coil its rim; it can smelt mountains and refine pills."],
  ["stars_banner",    "River-of-Stars Banner",     "treasure", "Heaven",   { atk: 0.50, qi: 0.20 },                     "Unfurls a galaxy of killing starlight across the battlefield."],
  ["phoenix_plume",   "Vermilion Phoenix Plume",   "treasure", "Heaven",   { atk: 0.52, hp: 0.10, life: 0.05 },         "A single undying feather wreathed in nirvanic flame that burns and reblooms."],
  ["quaking_seal",    "Heaven-Quaking Mountain Seal","treasure","Heaven",  { atk: 0.50, def: 0.10 },                    "A jade seal heavy as a mountain range; it crushes foes and steadies its bearer."],
  ["bodhi_seed",      "World-Tree Bodhi Seed",     "treasure", "Heaven",   { atk: 0.50, hp: 0.12, life: 0.05 },         "A seed of the world-tree that buds endless verdant life around its bearer."],
  ["deluge_pearl",    "Great Deluge Pearl",        "treasure", "Heaven",   { atk: 0.52, qi: 0.10 },                     "A pearl that calls a drowning deluge to sweep the battlefield clean."],
  ["demon_pagoda",    "Demon-Sealing Pagoda",      "treasure", "Heaven",   { atk: 0.52, def: 0.10 },                    "A black pagoda that swallows devil-qi and seals fiends within its tiers."],
  ["chaos_bell",      "Primordial Chaos Bell",     "treasure", "Immortal", { atk: 0.95, def: 0.10, qiMax: 0.20 },       "A bell from the dawn of the world; one toll unmakes ten thousand spells."],
  ["samsara_disk",    "Wheel-of-Samsara Disk",     "treasure", "Immortal", { atk: 0.88, qi: 0.20, life: 0.10 },         "An immortal artifact that turns the wheel of rebirth, grinding all things back to dust."],
  ["taiyi_vase",      "Taiyi Purifying-Water Vase","treasure", "Immortal", { atk: 0.85, hp: 0.15, life: 0.06 },         "Pours the immortal waters of Taiyi; they drown calamity and mend the body."],
  ["glacial_coffin",  "Glacial Soul Coffin",       "treasure", "Immortal", { atk: 0.84, def: 0.12 },                    "An immortal coffin of black ice that entombs a foe's spirit in eternal winter."],
  ["nine_thunder_gourd","Nine-Thunder Calabash",   "treasure", "Immortal", { atk: 0.88, crit: 0.10 },                   "A calabash that brews nine heavenly thunders and pours them out as ruin."],
  // ── Robes & Armour (法袍) ───────────────────────────────────────────────
  ["cloth_robe",      "Coarse Cloth Robe",         "robe", "Mortal",   { def: 0.03, hp: 0.03 },                        "Plain spun cloth — better than baring your skin to a blade."],
  ["hide_vest",       "Beast-Hide Vest",           "robe", "Mortal",   { def: 0.04 },                                  "Cured hide from a low spirit-beast; coarse, but it turns a claw."],
  ["spirit_silk_robe","Spirit-Silk Robe",          "robe", "Spirit",   { def: 0.06, hp: 0.06 },                        "Woven from spirit-silkworm thread; light, cool, and quietly tough."],
  ["mistcloud_robe",  "Mistcloud Daoist Robe",     "robe", "Spirit",   { def: 0.07, qi: 0.04 },                        "A drifting grey robe that blurs your outline and settles a restless qi."],
  ["goldscale_robe",  "Golden-Scale War Robe",     "robe", "Earth",    { def: 0.12, hp: 0.12, atk: 0.04 },             "Overlapping spirit-gold scales that shrug off both blade and spell."],
  ["tortoise_robe",   "Black-Tortoise Profound Robe","robe","Earth",   { def: 0.16, hp: 0.15 },                        "Bears the sigil of the Black Tortoise; its wearer endures like a mountain."],
  ["vermilion_armor", "Vermilion Battle Armor",    "robe", "Earth",    { def: 0.13, hp: 0.10, crit: 0.03 },            "Lacquered blood-red plate favoured by devil-path warriors; built to trade blows."],
  ["star_robe",       "Star-Patterned Celestial Robe","robe","Heaven", { def: 0.20, hp: 0.20, qi: 0.05 },              "Constellations drift across its silk, sheltering you beneath the heavens."],
  ["nirvana_robe",    "Nirvana Phoenix Feather-Robe","robe","Heaven",  { def: 0.22, hp: 0.22, life: 0.05 },            "Plumed with phoenix down; wounds close as fast as they open."],
  ["dragonscale_mail","Azure Dragon Scale Mail",   "robe", "Heaven",   { def: 0.21, hp: 0.18, atk: 0.05 },             "Mail forged from a true dragon's shed scales; it answers blows with menace."],
  ["chaos_lotus_robe","Chaos Azure-Lotus Robe",    "robe", "Immortal", { def: 0.30, hp: 0.30, qiMax: 0.15 },           "An immortal lotus folded into a robe; calamity slides off its petals."],
  ["yinyang_robe",    "Primordial Yin-Yang Robe",  "robe", "Immortal", { def: 0.28, hp: 0.26, qi: 0.10 },              "Woven of intertwined yin and yang; it balances every force turned against you."],
  // ── Headpieces (宝冠) ───────────────────────────────────────────────────
  ["jade_pin",        "Jade Hairpin",              "headpiece", "Mortal",   { qi: 0.02, qiMax: 0.04 },                  "A cool jade pin that steadies a restless mind."],
  ["bronze_helm",     "Bronze War Helm",           "headpiece", "Mortal",   { def: 0.03, hp: 0.03 },                    "A dented foot-soldier's helm; humble protection for a hard head."],
  ["soulsense_circlet","Soul-Sense Circlet",       "headpiece", "Spirit",   { qi: 0.05, qiMax: 0.10, crit: 0.02 },      "A silver circlet that widens the spirit's eye."],
  ["spirit_band",     "Spirit-Eye Headband",       "headpiece", "Spirit",   { qi: 0.06, crit: 0.03 },                   "A woven band that opens the spirit-eye, spotting the gap before a strike."],
  ["cloud_crown",     "Purple-Gold Cloud Crown",   "headpiece", "Earth",    { qi: 0.10, qiMax: 0.15, def: 0.04 },       "A heavy crown of purple-gold that gathers ambient qi while you sit in meditation."],
  ["thunder_helm",    "Thunder-Pattern Battle Helm","headpiece","Earth",   { hp: 0.10, def: 0.05, crit: 0.05 },        "A war-helm graven with thunder sigils; it steels the body and sharpens the killing blow."],
  ["phoenix_coronet", "Nine-Phoenix Coronet",      "headpiece", "Heaven",   { qi: 0.16, qiMax: 0.20, crit: 0.05 },      "Nine phoenixes take wing about its brow, kindling insight."],
  ["starlit_crown",   "Starlit Phoenix Crown",     "headpiece", "Heaven",   { qi: 0.14, qiMax: 0.18, hp: 0.08 },        "A crown crowned with starfire that nourishes both spirit and flesh."],
  ["frostmoon_coronet","Frost-Moon Coronet",       "headpiece", "Heaven",   { qi: 0.14, qiMax: 0.18, def: 0.05 },       "A coronet of unmelting ice-jade that cools the mind to perfect, cutting clarity."],
  ["dao_diadem",      "Heavenly Dao Diadem",       "headpiece", "Immortal", { qi: 0.28, qiMax: 0.30, crit: 0.08 },      "A diadem inscribed with the Great Dao itself; comprehension flows like water."],
  ["primal_crown",    "Primordial Spirit Crown",   "headpiece", "Immortal", { qi: 0.26, qiMax: 0.28, crit: 0.06 },      "Bound to a primordial spirit; it floods the sea of consciousness with insight."],
  // ── Boots (灵靴) ────────────────────────────────────────────────────────
  ["straw_sandals",   "Straw Sandals",             "boots", "Mortal",   { dodge: 0.02 },                                "Humble woven sandals — light enough for a quick step aside."],
  ["travel_boots",    "Leather Travel Boots",      "boots", "Mortal",   { dodge: 0.02, hp: 0.02 },                      "Sturdy boots broken in on a thousand li of road; they keep you upright and moving."],
  ["cloud_boots",     "Cloud-Striding Boots",      "boots", "Spirit",   { dodge: 0.10, qi: 0.03 },                      "Tread the wind itself; foes struggle to pin you down."],
  ["mistwalk_slippers","Mist-Walking Slippers",    "boots", "Spirit",   { dodge: 0.09, qi: 0.04 },                      "Silent slippers that leave no print; mist gathers at the heel."],
  ["windwalk_greaves","Wind-Walking Greaves",      "boots", "Earth",    { dodge: 0.15, crit: 0.04 },                    "Each stride blurs into wind; you strike from where you are not."],
  ["flametread_boots","Flame-Tread War Boots",     "boots", "Earth",    { dodge: 0.13, atk: 0.06 },                     "Boots that scorch the ground at a sprint, carrying you into the foe like a comet."],
  ["shadowstep_boots","Shadow-Step Boots",         "boots", "Heaven",   { dodge: 0.20, atk: 0.06 },                     "Step through your own shadow to flank and vanish at will."],
  ["ninecloud_boots", "Nine-Cloud Soaring Boots",  "boots", "Heaven",   { dodge: 0.19, qi: 0.06 },                      "Ride nine layered clouds; the higher you soar, the freer your qi flows."],
  ["void_boots",      "Void-Treading Sky Boots",   "boots", "Immortal", { dodge: 0.28, crit: 0.08, atk: 0.08 },         "Walk on nothing at all; the void itself yields the road."],
  ["starstep_boots",  "Star-Stepping Immortal Boots","boots","Immortal",{ dodge: 0.26, qiMax: 0.15 },                   "Stride from star to star; distance means nothing, and the heavens lend their qi."],
  ["gale_boots",      "Gale-Riding Immortal Boots","boots", "Immortal", { dodge: 0.27, atk: 0.08 },                     "Ride a screaming gale into the fray; the wind itself flanks for you."],
  // ── Rings & Pendants (戒指) ─────────────────────────────────────────────
  ["copper_ring",     "Plain Copper Ring",         "ring", "Mortal",   { qi: 0.02 },                                   "A nameless ring with a faint qi-gathering array etched inside."],
  ["jade_ring",       "Jade Spirit Ring",          "ring", "Mortal",   { qi: 0.03, hp: 0.02 },                         "A smooth jade band, cool against the skin, that quiets and steadies the qi."],
  ["storage_ring",    "Spirit Storage Ring",       "ring", "Spirit",   { qi: 0.05, qiMax: 0.08 },                      "A storage ring whose hidden world hums with gathered spirit qi."],
  ["taming_pendant",  "Beast-Taming Jade Pendant", "ring", "Spirit",   { atk: 0.05, qi: 0.04 },                        "A pendant carved with a beast-soothing array; spirit-beasts heed its bearer."],
  ["bloodjade_ring",  "Blood-Jade Ring",           "ring", "Earth",    { life: 0.10, atk: 0.06 },                      "Carved from blood-jade; it drinks a foe's vitality back into yours."],
  ["fortune_pendant", "Fortune Dragon Pendant",    "ring", "Earth",    { crit: 0.06, qi: 0.06 },                       "A coiled-dragon pendant that nudges fate toward the telling blow."],
  ["lifewood_ring",   "Verdant Lifewood Ring",     "ring", "Earth",    { hp: 0.10, life: 0.06 },                       "A ring grown from world-tree heartwood; it nurses the body through any wound."],
  ["heaven_ring",     "Heaven-Refining Ring",      "ring", "Heaven",   { qi: 0.14, qiMax: 0.18, atk: 0.06 },           "A ring-furnace that refines raw heaven-and-earth qi as you wear it."],
  ["astral_ring",     "Astral Star Ring",          "ring", "Heaven",   { crit: 0.08, qi: 0.08 },                       "Set with a captured star; it sharpens the eye to the one fatal opening."],
  ["tidewater_ring",  "Tidewater Spirit Ring",     "ring", "Heaven",   { qi: 0.12, hp: 0.10 },                         "A ring brimming with an inner sea; its tides buoy both qi and flesh."],
  ["samsara_ring",    "Samsara True-Spirit Ring",  "ring", "Immortal", { qi: 0.20, life: 0.12, crit: 0.06 },           "An immortal ring binding a true-spirit that mends and sharpens its master."],
  ["chaos_ring",      "Chaos Spirit-Treasure Ring","ring", "Immortal", { qi: 0.16, qiMax: 0.16, def: 0.08 },           "A ring holding a sliver of primordial chaos; it shores up body, qi and soul alike."],
];
export const ARTIFACT_BY_KEY = Object.fromEntries(ARTIFACTS.map(a => [a[0], a]));

// Elemental affinity (五行 / 灵属性): many treasures carry an element. Equipping
// them attunes you to it — your matching-element arts strike harder and you
// resist that element in turn (see combat). Kept as a side-map so the item rows
// stay a clean fixed shape. Themed sets share an element, so a full set deepens
// one attunement (Five-Thunder → Lightning, Vermilion Blood Path → Dark, …).
export const ARTIFACT_ELEMENT = {
  // weapons
  jade_gauntlets: "Earth", vajra_gauntlets: "Metal", green_spear: "Wood", azure_sword: "Metal", python_whip: "Wood", moonfrost_sabre: "Ice",
  vermilion_blade: "Dark", thunder_halberd: "Lightning", seven_star_sword: "Metal",
  heaven_cleaver: "Metal", dragonbone_spear: "Earth", glacial_sword: "Ice", thunderbolt_spear: "Lightning",
  taibai_sword: "Metal", mountain_axe: "Earth", blood_scythe: "Dark",
  // treasures
  flame_gourd: "Fire", frost_mirror: "Ice", bone_banner: "Dark", thunder_drum: "Lightning",
  dragon_cauldron: "Fire", stars_banner: "Light", phoenix_plume: "Fire", quaking_seal: "Earth",
  bodhi_seed: "Wood", deluge_pearl: "Water", demon_pagoda: "Dark", chaos_bell: "Chaos",
  samsara_disk: "Void", wood_vine: "Wood", soulbind_mirror: "Light", taiyi_vase: "Water",
  glacial_coffin: "Ice", nine_thunder_gourd: "Lightning",
  // robes
  tortoise_robe: "Water", vermilion_armor: "Dark", nirvana_robe: "Fire", dragonscale_mail: "Metal",
  // headpieces
  thunder_helm: "Lightning", phoenix_coronet: "Fire", starlit_crown: "Light", frostmoon_coronet: "Ice",
  // boots
  flametread_boots: "Fire", windwalk_greaves: "Wind", ninecloud_boots: "Wind", gale_boots: "Wind",
  // rings
  bloodjade_ring: "Dark", lifewood_ring: "Wood", astral_ring: "Light", chaos_ring: "Chaos", tidewater_ring: "Water",
};
// Effect accessors (index-independent so the data shape can evolve safely).
export const artifactSlot    = key => { const a = ARTIFACT_BY_KEY[key]; return a ? a[2] : null; };
export const artifactGrade   = key => { const a = ARTIFACT_BY_KEY[key]; return a ? a[3] : null; };
export const artifactEffects = key => { const a = ARTIFACT_BY_KEY[key]; return (a && a[4]) || {}; };
export const artifactElement = key => ARTIFACT_ELEMENT[key] || null;

// Equipment sets (套装): bind matched treasures across slots for escalating
// bonuses (keyed by how many pieces are equipped). Members must sit in distinct
// slots so a full set can be worn at once.
// { key, name, cn, blurb, members:[artifactKey…], bonuses:{ count: effects } }
export const EQUIP_SETS = [
  { key: "azure_cloud", name: "Azure Cloud Wanderer", cn: "青云游侠", blurb: "The travelling sword-cultivator's kit: a keen flying sword, wind-treading boots and a humming storage ring.",
    members: ["azure_sword", "cloud_boots", "storage_ring"],
    bonuses: { 2: { dodge: 0.05 }, 3: { atk: 0.08, crit: 0.05 } } },
  { key: "nirvana_phoenix", name: "Nirvana Phoenix Regalia", cn: "涅槃神凰", blurb: "Plume, feather-robe and coronet of the undying phoenix — wounds close as fast as they open.",
    members: ["phoenix_plume", "nirvana_robe", "phoenix_coronet"],
    bonuses: { 2: { hp: 0.08 }, 3: { hp: 0.12, life: 0.10 } } },
  { key: "samsara_dao", name: "Samsara Immortal Dao", cn: "轮回仙道", blurb: "The wheel-disk, true-spirit ring and dao diadem turning as one — the great cycle bends to your will.",
    members: ["samsara_disk", "samsara_ring", "dao_diadem"],
    bonuses: { 2: { qi: 0.10, qiMax: 0.08 }, 3: { atk: 0.15, life: 0.10 } } },
  { key: "vermilion_path", name: "Vermilion Blood Path", cn: "赤血魔道", blurb: "Blood-blade, blood-red plate and blood-jade ring — a devil-path kit that turns every wound into your gain.",
    members: ["vermilion_blade", "vermilion_armor", "bloodjade_ring"],
    bonuses: { 2: { life: 0.06 }, 3: { atk: 0.10, life: 0.10 } } },
  { key: "five_thunder", name: "Five-Thunder Panoply", cn: "五雷战甲", blurb: "Halberd, war-helm and thunder-drum sounding as one storm — every blow lands like a falling bolt.",
    members: ["thunder_halberd", "thunder_helm", "thunder_drum"],
    bonuses: { 2: { crit: 0.06 }, 3: { atk: 0.10, crit: 0.08 } } },
  { key: "primordial_chaos", name: "Primordial Chaos Vestments", cn: "混元道袍", blurb: "Chaos bell, azure-lotus robe and chaos spirit-ring — relics from the dawn of the world, worn as one.",
    members: ["chaos_bell", "chaos_lotus_robe", "chaos_ring"],
    bonuses: { 2: { qiMax: 0.12, def: 0.06 }, 3: { atk: 0.18, def: 0.12, qiMax: 0.15 } } },
];
// member artifact key -> set key
export const SET_OF_ARTIFACT = Object.fromEntries(
  EQUIP_SETS.flatMap(s => s.members.map(k => [k, s.key])));
export const SET_BY_KEY = Object.fromEntries(EQUIP_SETS.map(s => [s.key, s]));

export const SPIRIT_BEASTS = [
  "Spirit Fox","Cloud Leopard","Crimson Fire Python","Thunder Hawk","Jade-Maned Lion",
  "Frost Wolf","Black Tortoise","Six-Eared Macaque","Azure Dragonling","Golden-Winged Roc",
  "Nine-Tailed Fox","Qilin Calf","White Tiger Cub","Vermilion Sparrow","Moonlight Jade Hare",
  "Stone Qilin","Abyssal Serpent","Wind-Roc Fledgling","Three-Eyed Spirit Ape","Bone-Crown Lizard",
];

// [key, name, herbCost, baseSuccess, blurb]
export const PILL_RECIPES = [
  ["qi", "Qi-Gathering Pill", 2, 0.88, "The alchemist's staple. It multiplies the qi drawn in a cultivation deed."],
  ["heal", "Spirit Healing Pill", 3, 0.78, "Knits wounds and meridians; auto-used when battle turns against you."],
  ["body", "Marrow-Cleansing Pill", 5, 0.55, "Tempers the flesh, permanently raising Constitution."],
  ["soul", "Soul-Nourishing Pill", 5, 0.55, "Refines the spirit, permanently raising Soul Sense."],
  ["breakthrough", "Foundation Breakthrough Pill", 7, 0.45, "Consumed on your next breakthrough to greatly improve its odds."],
  ["comprehension", "Spirit-Enlightening Pill", 6, 0.50, "Clears the sea of consciousness; permanently sharpens Comprehension."],
  ["charm", "Jade-Countenance Pill", 4, 0.58, "Refines the flesh to an immortal's grace; permanently raises Charm."],
  ["daoheart", "Heart-Calming Pill", 5, 0.52, "Stills the turbid heart; permanently steels your Dao Heart against demons."],
  ["fortune", "Heaven-Fortune Pill", 9, 0.32, "A near-mythical pill said to coax the threads of fate; permanently nudges Fortune."],
  ["longevity", "Nine-Turn Longevity Pill", 12, 0.30, "The grandmaster's art — adds precious years to your lifespan."],
];
export const PILL_BY_KEY = Object.fromEntries(PILL_RECIPES.map(p => [p[0], p]));

/* Talismans (符箓): one-use paper charms inscribed with spirit-script. In battle
 * each is a powerful instant action that costs no qi — but once spent, it's gone.
 * Bought at the Market or inscribed yourself (costs herbs; soul eases success). */
export const TALISMANS = {
  flame:   { name: "Flame-Burst Talisman", cn: "火符", kind: "attack", value: 0.85, element: "Fire", herbs: 3, price: 30, desc: "Erupts in a gout of spirit-fire." },
  frost:   { name: "Frost-Seal Talisman", cn: "冰封符", kind: "attack", value: 0.70, element: "Ice", herbs: 3, price: 34, desc: "Killing frost; may freeze the foe." },
  thunder: { name: "Thunderbolt Talisman", cn: "雷符", kind: "attack", value: 0.98, element: "Lightning", herbs: 4, price: 40, desc: "Calls down heaven's lightning." },
  sword:   { name: "Flying-Sword Talisman", cn: "飞剑符", kind: "attack", value: 0.90, element: "Metal", herbs: 4, price: 38, desc: "Looses a phantom flying sword." },
  shield:  { name: "Golden-Bell Talisman", cn: "金钟符", kind: "shield", value: 0.65, element: null, herbs: 2, price: 26, desc: "A golden bell of qi absorbs blows." },
  heal:    { name: "Spirit-Mending Talisman", cn: "回春符", kind: "heal", value: 0.45, element: null, herbs: 3, price: 32, desc: "Knits your wounds in warm light." },
  bind:    { name: "Binding Talisman", cn: "缚灵符", kind: "bind", value: 2, element: null, herbs: 3, price: 36, desc: "Soul-script locks the foe in place." },
  escape:  { name: "Escape Talisman", cn: "遁符", kind: "escape", value: 0, element: null, herbs: 2, price: 24, desc: "Tear space and vanish from any fight." },
};
export const TALISMAN_ORDER = ["flame", "frost", "thunder", "sword", "shield", "heal", "bind", "escape"];

// [key, name, powerBonus, breakthroughBonus, blurb]
export const DAOS = [
  ["body", "Dao of the Body (肉身道)", 0.25, 0, "Flesh is the foundation of the Way. Great power, but no aid in a qi breakthrough."],
  ["sword", "Dao of the Sword (剑道)", 0.18, 0.03, "All things may be cut; your every strike sharpens toward the one true edge."],
  ["flame", "Dao of Flame (火道)", 0.16, 0.03, "The burning law of transformation and ruin."],
  ["space", "Dao of Space (空间)", 0.14, 0.05, "Fold distance; step a thousand li, and let blows find only afterimages."],
  ["time", "Dao of Time (时间)", 0.12, 0.06, "The rarest law — moments stretch and your cultivation quickens."],
  ["vitality", "Dao of Vitality (生机)", 0.10, 0.04, "The law of life unending; the years bow and your lifespan lengthens."],
  ["slaughter", "Dao of Slaughter (杀戮)", 0.22, 0.02, "A blood-soaked law of killing intent that terrifies the heavens."],
  ["karma", "Dao of Karma (因果)", 0.12, 0.07, "Perceive the threads of cause and effect; tribulation reads you kindly."],
  ["void", "Dao of the Void (虚无)", 0.16, 0.05, "The empty law underlying all; the foundation of true immortality."],
  ["thunder", "Dao of Thunder (雷道)", 0.20, 0.03, "The punishing law of heaven's judgment; your strikes carry the sky's own wrath."],
  ["devour", "Dao of Devouring (吞噬)", 0.20, 0.02, "A ravenous law that swallows qi, spells and life alike to feed your own."],
  ["dream", "Dao of Dreams (幻梦)", 0.12, 0.06, "The law of illusion and mind; reality bends, and the heavens lose sight of you."],
];
export const DAO_BY_KEY = Object.fromEntries(DAOS.map(d => [d[0], d]));

/* 道之境界 — a comprehended Dao is not static. Through patient meditation it
 * deepens across four tiers of insight, each scaling the law's power and
 * breakthrough bonuses — and from Great Mastery upward, manifesting in battle.
 * A character's per-Dao tier (1..4) lives in c.daoLevels; 1 = freshly Glimpsed. */
export const DAO_MAX_TIER = 4;
// [english, 中文, bonus-scaling factor applied to the Dao's base bonuses]
export const DAO_TIERS = [
  null,                                 // index 0 unused — tiers are 1-based
  ["Glimpsed",      "初窥", 1.00],
  ["Minor Mastery", "小成", 1.60],
  ["Great Mastery", "大成", 2.30],
  ["Consummate",    "圆满", 3.20],
];
const daoTierClamp = lvl => Math.max(1, Math.min(DAO_MAX_TIER, lvl || 1));
export const daoTierFactor = lvl => DAO_TIERS[daoTierClamp(lvl)][2];
export function daoTierLabel(lvl) { const t = DAO_TIERS[daoTierClamp(lvl)]; return `${t[0]} (${t[1]})`; }
export const daoTierName = lvl => DAO_TIERS[daoTierClamp(lvl)][0];

/* Battle manifestations — unlocked at Great Mastery (tier 3) and intensified at
 * Consummation (tier 4). The label shows on a Dao's card; the numbers live in
 * one place, engine.daoBattleMods, so combat just reads the aggregate. */
export const DAO_MANIFEST = {
  body: "Tempered sinews grant extra battle health and armour penetration.",
  sword:     "Sword-heart increases critical chance and critical damage.",
  flame:     "Burning law can ignite foes on a landed attack and deals more damage to burning foes.",
  thunder:   "Heaven's wrath increases critical chance and armour penetration. Landed attacks can sunder armour.",
  space:     "Folded space grants evasion and one extra grid movement point. Consummation extends grid targeting range by one.",
  dream:     "Illusion grants evasion and mental resistance. Foes you dodge are weakened for two turns.",
  time:      "Stretched moments grant evasion, qi recovery, earlier grid initiative, and faster cultivation.",
  vitality:  "Life unending: +battle HP and steady regeneration.",
  void:      "Void edge: your strikes pierce more of the foe's defense.",
  devour:    "Ravenous law: passive lifesteal on every blow.",
  karma:     "Cause & effect — heaven shields you as the battle joins.",
  slaughter: "Killing intent — the foe enters cowed and bleeding.",
};

/* Themed Secret Realms (秘境): a delve is no longer a generic elemental rift but
 * one of these archetypes, lending its element, the mist-wreathed foes that
 * haunt it, the fortunes its rooms tend to hold (fortune bias), a signature
 * between-stage hazard, and a thematically-named guardian at its heart.
 *   element  — drives foe/treasure attunement and the guardian's arts.
 *   kind     — "beast" | "rogue" | null (mixed); shapes the foes within.
 *   foes     — flavour names drawn for the stage battles.
 *   fortune  — which fortune-room this realm favours (see realmFortune):
 *              "treasure" | "spring" | "herb" | "pill" | "insight".
 *   hazard   — signature peril fired between stages (see realmHazard).
 *   guardian — the named boss barring the inner sanctum.
 *   rewardSlot — (optional) treasure slot the realm's spoils favour. */
export const SECRET_REALMS = [
  { key: "swordtomb", name: "Ancient Sword Tomb", cn: "上古剑冢", element: "Metal", kind: "rogue",
    foes: ["Sword Spirit", "Rusted Sword-Puppet", "Tomb Blade-Cultivator", "Vengeful Sabre-Wraith"],
    fortune: "treasure", hazard: "blades", guardian: "the Sword-Tomb Warden", rewardSlot: "weapon",
    blurb: "ten thousand buried blades hum in the dark, each hungry for a worthy hand." },
  { key: "naga", name: "Sunken Naga Palace", cn: "蛟龙水府", element: "Water", kind: "beast",
    foes: ["Naga Sentinel", "Abyssal Drake", "Tide-Maned Hippocamp", "Pearl-Eyed Serpent"],
    fortune: "spring", hazard: "flood", guardian: "the Drowned Naga Lord",
    blurb: "a drowned immortal palace whose halls still brim with cold, living water." },
  { key: "demonabyss", name: "Demon-Sealing Abyss", cn: "镇魔渊", element: "Dark", kind: "rogue",
    foes: ["Corpse Refiner", "Shackled Devil", "Blood-Soaked Revenant", "Whispering Heart-Demon"],
    fortune: "treasure", hazard: "miasma", guardian: "the Unsealed Devil Ancestor",
    blurb: "a black pit where the old sects buried devils too vile to slay — and the seals are failing." },
  { key: "frostcave", name: "Frostmere Immortal Cave", cn: "冰寒仙府", element: "Ice", kind: "beast",
    foes: ["Frost Python", "Glacial Ape", "Hoarfrost Crane", "Rime-Bound Wolf"],
    fortune: "insight", hazard: "frost", guardian: "the Frostmere Immortal's Shade",
    blurb: "a cave-heaven sealed in eternal ice, where a dead immortal's serenity still lingers." },
  { key: "pillfurnace", name: "Volcanic Pill-Furnace Ruins", cn: "丹火遗址", element: "Fire", kind: "rogue",
    foes: ["Flame-Mane Lion", "Furnace-Guard Puppet", "Cinder Alchemist", "Magma Salamander"],
    fortune: "pill", hazard: "flame", guardian: "the Pill-Furnace Spirit",
    blurb: "the wreck of a grand alchemist's mountain, its furnaces still roaring with spirit-fire." },
  { key: "thunderpagoda", name: "Skyhigh Thunder Pagoda", cn: "九霄雷塔", element: "Lightning", kind: "rogue",
    foes: ["Thunder Roc", "Lightning-Forged Sentinel", "Storm Sword-Cultivator", "Voltaic Wraith"],
    fortune: "insight", hazard: "thunder", guardian: "the Pagoda's Thunder Sovereign",
    blurb: "a storm-wreathed pagoda that climbs into the clouds, each tier judged by heaven's lightning." },
  { key: "spiritgarden", name: "Verdant Spirit Garden", cn: "灵植秘园", element: "Wood", kind: "beast",
    foes: ["Venom Serpent", "Thornbark Treant", "Pollen Sprite-Swarm", "Vine-Coiled Beast"],
    fortune: "herb", hazard: "pollen", guardian: "the Ten-Thousand-Year Flower Demon",
    blurb: "a runaway immortal garden gone wild, thick with spirit-herbs — and the things that guard them." },
  { key: "godtreasury", name: "Earthen God-Treasury", cn: "后土宝库", element: "Earth", kind: "rogue",
    foes: ["Stone-Hide Rhino", "Clay Tomb-Guard", "Gilded Treasury-Puppet", "Jade-Armoured Sentinel"],
    fortune: "treasure", hazard: "quake", guardian: "the Treasury's Earthen Colossus", rewardSlot: "ring",
    blurb: "a buried vault of an old earth-god, its vaults heavy with hoarded immortal gold." },
];
export const SECRET_REALM_BY_KEY = Object.fromEntries(SECRET_REALMS.map(r => [r.key, r]));

export function karmaLabel(k) {
  if (k <= -120) return "Heaven-Defying Devil";
  if (k <= -40) return "Blood-Soaked";
  if (k < 40) return "Unremarkable";
  if (k < 120) return "Virtuous";
  return "Living Saint";
}

/* ===================================================================
 * BitLife-style life-sim layer: family, life stages, vitals, activities.
 * =================================================================== */

export const AWAKENING_AGE = 6;     // spiritual root revealed (测灵根)
export const COMING_OF_AGE = 16;    // adulthood; free to leave home
export const PARENTHOOD_AGE = 18;   // old enough to raise children of your own

// Descriptions for free-form sundry items that land in c.inventory.
// Keys are the exact string pushed into the array.
export const SUNDRY_DESCRIPTIONS = {
  "Salt-Stained Cutlass": { icon: "🗡️", desc: "A curved iron blade pitted by ocean spray, taken from a merchant galley before you could walk." },
  "Worn Monastery Sutra": { icon: "📖", desc: "A dog-eared scripture copied by candlelight. The chants of stillness conceal the rudiments of breath refinement." },
  // Hunter's Child
  "Coarse Iron Saber":      { icon: "🗡️", desc: "A heavy iron saber, rough-forged but battle-proven. Your family hunted mountain spirits with it for generations. No qi refinement — pure edge and weight." },
  // Martial Clan
  "Tiger-Bone Manual":      { icon: "📜", desc: "A clan scripture transcribed on oiled hide, detailing bone-forging exercises passed down through three generations of mortal warriors." },
  // Scholar House
  "Annotated Dao Classic":  { icon: "📖", desc: "A well-thumbed copy of the Dao De Jing annotated in your grandfather's hand. Each marginal note hints at a cultivation insight beyond the plain text." },
  // Sect Disciple
  "Outer-Sect Robes":       { icon: "🥋", desc: "Plain grey robes marked with your sect's outer-ring sigil. Ordinary cloth — no qi refinement — but wearing them marks you as a cultivator of record." },
  "Qi-Gathering Pill":      { icon: "⚗️", desc: "A pale-green spirit pill issued to new outer disciples. Take one during a cultivation deed to draw more ambient qi into your meridians." },
  // Noble Clan
  "Clan Spirit Sword":      { icon: "⚔️", desc: "A spirit-grade flying sword passed down your cultivation clan's ancestral line. Its qi pathways are worn smooth from generations of use — still keenly sharp." },
  "Foundation Pill":        { icon: "💊", desc: "A rare crimson pill refined from ten-year spirit herbs. Swallowing it at the right cultivation stage fortifies the meridians and all but guarantees Foundation establishment." },
  // Imperial Bloodline
  "Dragon-Pattern Jade":    { icon: "🐉", desc: "A thumb-sized jade tablet carved with a coiling imperial dragon. Its faint pulse resonates with bloodline arts and opens doors no amount of gold can buy." },
  "Imperial Body Lotion":   { icon: "🫙", desc: "A lacquered jar of golden salve refined for the imperial family. Applied nightly it nourishes the spirit channels and maintains the bloodline's natural cultivation lustre." },
  // Demon Scion
  "Blood Refining Manual":  { icon: "📕", desc: "A demonic scripture inked in dried lifeblood. Its techniques are swift and brutally potent — and quietly hungry for vital force. Orthodox sects will execute a bearer on sight." },
  "Soul-Eating Talisman":   { icon: "🧧", desc: "Ghost-script etched on bone-yellow paper. On detonation it tears a sliver of the target's soul. One use only — even the handle is cold to the touch." },
  // Hidden Master's Heir
  "Mysterious Jade Slip":   { icon: "💚", desc: "A slender jade slab carved with techniques your reclusive master left without explanation. Meditating on it reveals new layers each year; its full depth has yet to surface." },
  "Spirit Herb Bundle":     { icon: "🌿", desc: "Rare spirit herbs wrapped in oil-paper, still fragrant with earth-qi. Enough to start an alchemy session, or barter for spirit stones at any market." },
  // Merchant Family
  "Spirit-Gathering Charm": { icon: "🔮", desc: "A paper charm inscribed with qi-condensing arrays. Hang it in your cultivation chamber to thin the veil between your meridians and ambient spirit-qi." },
  // Loot drop & recommendation
  "Spirit Jade Shard":      { icon: "💠", desc: "A fragment of pure spirit jade dense with latent qi. Accepted as currency by most cultivators, useful as a talisman anchor, or readily sold at market." },
  "Jade Recommendation Token": { icon: "🪪", desc: "A sect envoy's jade seal pressed into your hand in youth. Present it at the sect's mountain gate for +25% admission odds and a head-start in contribution." },
};

// Canonical minimum ages for the game's endeavours — the single source of
// truth for age-appropriate gating, shared by the UI (which greys out a button
// too soon) and the model layer (which refuses the action outright, however it
// is reached). A six-year-old shouldn't be raiding Secret Realms, courting a
// dao companion, or travelling the world alone. Keyed by endeavour.
export const AGE_MIN = {
  train: 4, study: 5, spar: 6, oddjobs: 10, alchemy: 10, wander: 12, hunt: 12,
  arena: 12, duel: 12, quest: 12, mingle: 12, travel: 14, tournament: 14,
  romance: COMING_OF_AGE, boss: 16, secret: 16, abode: COMING_OF_AGE, disciple: 18, child: PARENTHOOD_AGE,
  showdown: COMING_OF_AGE,   // a duel to the death with a sworn nemesis — no child's affair
  carouse: COMING_OF_AGE,    // wine, drinking contests and gambling dens
  apprentice: AWAKENING_AGE, // formal discipleship (拜师) — once the root has been tested
};
// The minimum age for an endeavour (0 if ungated).
export const ageMin = key => AGE_MIN[key] || 0;
// True if the character is old enough for the endeavour.
export const oldEnoughFor = (c, key) => (c.age || 0) >= ageMin(key);

// What your parents do, and roughly how cultivated they are, by birth standing.
// [father_occupation, mother_occupation, parent_realm_index]
export const PARENT_PROFILE = {
  fallen: ["a deposed clan elder", "a proud clan lady", 2],
  corsair: ["a sea-reaver captain", "a fleet quartermaster", 1],
  temple: ["unknown", "unknown", 0],
  physician: ["a spirit-physician", "an apothecary", 1],
  nomad: ["a steppe horse-lord", "a herd-keeper", 1],
  slave:    ["a bond-servant", "a kitchen maid", 0],
  beggar:   ["unknown", "unknown", 0],
  peasant:  ["a rice farmer", "a weaver", 0],
  hunter:   ["a mountain hunter", "an herb-gatherer", 1],
  merchant: ["a spice merchant", "a shopkeeper", 1],
  martial:  ["a martial instructor", "a clan matron", 2],
  scholar:  ["a village teacher", "a calligrapher", 1],
  sect:     ["an outer-sect disciple", "a sect handmaiden", 2],
  noble:    ["a clan elder", "a clan lady", 4],
  royal:    ["an imperial prince", "an imperial consort", 5],
  imperial_heir: ["the Imperial Sovereign", "the Imperial Consort", 8],
  demon:    ["a devil-path cultivator", "a blood witch", 3],
  hermit:   ["a reclusive master", "a wandering immortal", 5],
};

// Sibling relation labels by sex.
export const KIN = {
  father: "Father", mother: "Mother",
  brother: "Brother", sister: "Sister",
  son: "Son", daughter: "Daughter",
  spouse: "Dao Partner",
};

// Avatar emoji by life stage / realm tier.
// A hand-drawn portrait that grows with the soul: an unawakened child, a youth,
// a grown mortal, then ever more rarefied cultivators as the realms climb.
export function avatarKey(c) {
  if (!c.awakened && c.age < AWAKENING_AGE) return "avChild";
  if (c.realm >= 9) return "avImmortal";
  if (c.realm >= 7) return "avElder";
  if (c.realm >= 5) return "avSage";
  if (c.realm >= 3) return "avAdept";
  if (c.age < COMING_OF_AGE) return "avYouth";
  return c.sex === "female" ? "avAdultF" : "avAdultM";
}
export function avatarFor(c, size = 30) {
  return icon(avatarKey(c), { size, cls: "av" });
}

/* The five innate attributes, named in tiers so a raw number reads as a
 * standing relative to an ordinary mortal (rolled around ~50). Eight bands,
 * each flavoured per attribute; the shared index drives the banner's colour. */
export const ATTR_TIER_CUTS = [15, 30, 45, 60, 80, 100, 125]; // -> bands 0..7
export function attrTierIndex(v) {
  let i = 0;
  for (const cut of ATTR_TIER_CUTS) { if (v >= cut) i++; else break; }
  return i;
}
const ATTR_TIER_NAMES = {
  comprehension: ["Dull", "Slow", "Plain", "Apt", "Keen", "Sharp", "Enlightened", "Sage-Minded"],
  constitution:  ["Frail", "Weak", "Sound", "Hardy", "Robust", "Ironclad", "Adamant", "Indestructible"],
  soul:          ["Dim", "Faint", "Clear", "Aware", "Deep", "Profound", "Boundless", "Heaven-Spanning"],
  luck:          ["Cursed", "Hapless", "Even", "Favoured", "Lucky", "Blessed", "Fated", "Heaven-Chosen"],
  charm:         ["Plain", "Modest", "Pleasing", "Comely", "Alluring", "Captivating", "Peerless", "Nation-Toppling"],
};
// `attr` is the character field key: comprehension|constitution|soul|luck|charm.
// For children, describe potential relative to their age. Mechanical cutoffs stay absolute.
export function attrTier(attr, v, age = 18) {
  if (age != null && age < 18) {
    const relative = attrTierIndex(v / (0.35 + 0.65 * Math.max(0, age) / 18));
    const label = ["Developing", "Steady", "Promising", "Gifted", "Exceptional", "Brilliant", "Prodigious", "Peerless"][relative];
    return { idx: relative, name: label + " for age", of: ATTR_TIER_CUTS.length + 1 };
  }
  const i = attrTierIndex(v);
  const names = ATTR_TIER_NAMES[attr] || ATTR_TIER_NAMES.comprehension;
  return { idx: i, name: names[i], of: ATTR_TIER_CUTS.length + 1 };
}
// Coarse banding for colour: low / middling / high / peak.
export function attrTierClass(idx) {
  if (idx <= 1) return "tier-lo";
  if (idx <= 3) return "tier-mid";
  if (idx <= 5) return "tier-hi";
  return "tier-top";
}

// Vital-stat descriptive bands.
export function vitalLabel(v) {
  if (v >= 85) return "Excellent";
  if (v >= 65) return "Good";
  if (v >= 40) return "Fair";
  if (v >= 20) return "Poor";
  return "Critical";
}

/* Technique mastery (功法精通): proficiency grows with use, boosting a skill. */
// [rank name, min points, damage/effect bonus]
export const MASTERY_RANKS = [
  ["Untrained", 0, 0.00],
  ["Novice", 25, 0.06],
  ["Adept", 80, 0.14],
  ["Master", 200, 0.24],
  ["Grand Master", 450, 0.36],
  ["Perfected", 900, 0.50],
];
export function masteryRank(points) {
  let r = MASTERY_RANKS[0];
  for (const m of MASTERY_RANKS) if (points >= m[1]) r = m;
  return r;
}
export function masteryNext(points) {
  for (const m of MASTERY_RANKS) if (points < m[1]) return m;
  return null;
}

/* World standing (声望) — how the cultivation world regards your name. */
export function standingLabel(rep) {
  if (rep <= -40) return "Notorious";
  if (rep <= -12) return "Disreputable";
  if (rep < 15) return "Unknown";
  if (rep < 40) return "Known";
  if (rep < 90) return "Renowned";
  if (rep < 180) return "Famous";
  return "Legendary";
}

/* Regions of the world (地域) — travel scales danger and reward. */
// [key, name, cn, dangerFactor, blurb]
export const REGIONS = [
  ["azuredomain", "Azure Heartlands", "青云腹地", 0.85, "Tranquil orthodox heartlands; gentle foes, modest spoils. A safe place to begin."],
  ["cloudmarsh", "Misty Cloud Marsh", "云泽", 1.0, "Trackless wetlands prowled by venomous spirit-beasts."],
  ["frostpeaks", "Ten-Thousand Frost Peaks", "万寒峰", 1.25, "Killing cold and frost-beasts — richer pickings for those strong enough."],
  ["demonwastes", "Demon-Haunted Wastes", "魔渊", 1.6, "Devil-path cultivators and corpse-fiends roam freely. Deadly, but lucrative."],
  ["starfall", "Starfall Frontier", "星陨之地", 2.0, "A shattered immortal battlefield at the edge of the map. Death and fortune in equal measure."],
];
export const REGION_BY_KEY = Object.fromEntries(REGIONS.map(r => [r[0], r]));
// Each region's elemental character — treasures found there (ruins, caches,
// quest spoils) lean toward this element, so where you hunt shapes what you find.
export const REGION_ELEMENT = {
  azuredomain: "Metal",   // orthodox sword-cultivation heartlands
  cloudmarsh: "Water",    // trackless wetlands
  frostpeaks: "Ice",      // killing cold
  demonwastes: "Dark",    // devil-path and corpse-fiends
  starfall: "Light",      // a shattered immortal battlefield of fallen stars
};

/* Cave Abode (洞府): a personal home-base staked on a spirit vein. You establish
 * one and upgrade it across a lifetime; each year it yields spirit herbs and
 * spirit stones and quickens your cultivation, and you can seclude in it for a
 * stronger bout of cultivation. Level 0 means you have no abode yet. */
// [level, name, cn, cost, qiBonus, herbsPerYear, stonesPerYear, seclusion, blurb]
export const ABODES = [
  [1, "Humble Cave Dwelling", "石洞",     50,    0.04,  1,   2, 0.16, "A dry cave with a crude qi-gathering array scratched into the stone."],
  [2, "Mountain Spirit Cottage", "山居",  180,   0.08,  2,   6, 0.18, "A tidy cottage on a thin spirit vein, with a small herb plot out back."],
  [3, "Spirit-Gathering Abode", "聚灵洞府", 600,  0.12,  4,  16, 0.21, "A true cave-abode astride a living spirit vein; arrays hum day and night."],
  [4, "Cloud-Veined Estate", "云脉别业",  2000,  0.16,  7,  40, 0.24, "A walled estate over a rich vein — herb fields, spirit ponds, a guardian array."],
  [5, "Earthly Blessed Land", "洞天福地", 7000,  0.20, 12,  95, 0.28, "A blessed land where qi falls like rain and rare herbs grow wild."],
  [6, "Cave Heaven", "大洞天",          24000,  0.25, 20, 240, 0.33, "A pocket paradise folded out of the world itself, where immortals are forged."],
];
// abodeAt(level): the row for your current level (null if none).
export const abodeAt = lvl => (lvl > 0 && lvl <= ABODES.length) ? ABODES[lvl - 1] : null;
// abodeNext(level): the row for the next tier up (null if already at the peak).
export const abodeNext = lvl => (lvl || 0) < ABODES.length ? ABODES[lvl || 0] : null;

/* Founding your own sect (开宗立派): once you are a recognized power with a
 * worthy abode to serve as its mountain seat, you may raise your own sect. It
 * gathers members and prestige over the years, spreading your name and feeding
 * you a stipend. The abode's grade caps how large the sect can grow. */
// [minPrestige, name, cn, speedBonus, repPerYear]
export const SECT_TIERS = [
  [0,    "Fledgling Sect",  "新立小宗", 0.05, 1],
  [40,   "Minor Sect",      "三流宗门", 0.10, 2],
  [120,  "Established Sect", "二流宗门", 0.16, 3],
  [300,  "Great Sect",      "一流大宗", 0.24, 5],
  [700,  "Dominant Sect",   "超然巨擘", 0.34, 8],
  [1600, "Holy Land",       "圣地",     0.48, 12],
];
export function sectTier(prestige) {
  let t = SECT_TIERS[0];
  for (const s of SECT_TIERS) if (prestige >= s[0]) t = s;
  return t;
}
export function sectTierNext(prestige) {
  for (const s of SECT_TIERS) if (prestige < s[0]) return s;
  return null;
}
// How many followers an abode-seat of each grade can house (index by abode tier 0..6).
export const SECT_CAPACITY = [0, 30, 80, 200, 500, 1200, 3000];
// Parts for auto-generating a sect name when the founder leaves it to fate.
export const SECT_NAME_ADJ = ["Azure", "Cloud", "Heaven", "Nine-Heaven", "Profound", "Jade", "Golden", "Mystic", "Boundless", "Crimson", "Spirit", "Void", "Thousand-Star", "Purple", "Divine", "Immortal", "Eternal", "Cangming"];
export const SECT_NAME_NOUN = ["Cloud Sect", "Sword Sect", "Sky Pavilion", "Heaven Palace", "Dao Sect", "Spirit Hall", "Mystic Gate", "Origin Sect", "Star Pavilion", "Sacred Hall", "Profound Sect", "Cloud Pavilion", "Sword Pavilion"];

/* Spirit beast companions (灵兽) grow with you: feed them and fight at their side
 * to raise their bond and exp, evolving them through five ranks into ever
 * mightier forms with their own elemental bite. */
export const BEAST_EXP_REQ = [0, 25, 70, 160, 340];   // exp to advance FROM rank r (1..4)
export const beastRankName = rank => ["Mortal Beast", "Spirit Beast", "Earth Beast", "Heaven Beast", "Mythic Beast"][Math.max(0, Math.min(4, (rank || 1) - 1))];
export function beastEvolvedName(base, rank) {
  switch (rank) {
    case 2: return `Awakened ${base}`;
    case 3: return `Elder ${base}`;
    case 4: return `${base} Sovereign`;
    case 5: return `Mythic ${base}`;
    default: return base;
  }
}
/* Innate beast traits (天赋): every spirit beast is born with one, a quirk of
 * its blood that shapes how it fights at your side and forages at your abode.
 * [key, name, cn, blurb, weight] */
export const BEAST_TRAITS = [
  ["ferocious", "Ferocious", "凶悍", "Born for the kill — its battle assists strike far harder.", 26],
  ["vigilant",  "Vigilant",  "机警", "Ever-watchful — it throws itself between you and harm, shielding you in battle.", 18],
  ["nimble",    "Nimble",    "灵巧", "Quicksilver and sure-footed — its presence sharpens your own evasion.", 16],
  ["auspicious","Auspicious","祥瑞", "A lucky omen of a beast — it forages far richer at your abode.", 20],
  ["devoted",   "Devoted",   "忠勇", "Bonds fast and deep — it trusts you sooner and treasures every kindness.", 20],
];
export const BEAST_TRAIT_BY_KEY = Object.fromEntries(BEAST_TRAITS.map(t => [t[0], t]));
export const beastTraitName = key => BEAST_TRAIT_BY_KEY[key] ? `${BEAST_TRAIT_BY_KEY[key][1]} (${BEAST_TRAIT_BY_KEY[key][2]})` : "";

// Infer a beast's innate element from its species name (null if none fits).
export function beastElement(species) {
  const s = (species || "").toLowerCase();
  if (/fire|flame|crimson|ember|phoenix|vermilion/.test(s)) return "Fire";
  if (/frost|ice|snow|cold/.test(s)) return "Ice";
  if (/thunder|lightning|storm|roc|bolt/.test(s)) return "Lightning";
  if (/wind|cloud|gale|leopard/.test(s)) return "Wind";
  if (/stone|rock|tortoise|qilin|bone|earth/.test(s)) return "Earth";
  if (/python|serpent|jade|macaque|hare|wood/.test(s)) return "Wood";
  if (/water|tide|abyss|kraken|dragon/.test(s)) return "Water";
  if (/fox|shadow|ghost|dark/.test(s)) return "Dark";
  if (/tiger|metal|sword|iron|fang|wolf/.test(s)) return "Metal";
  if (/light|sparrow|crane|roc/.test(s)) return "Light";
  return null;
}

/* Body Cultivation (炼体): a path parallel to qi cultivation, tempering the
 * mortal frame into something monstrous. It needs no spiritual root — so it is
 * the salvation of the rootless and the waste-rooted — and stacks atop qi
 * cultivation for those who would walk both roads. Driven by constitution and
 * physique, not your root. */
export const BODY_MANUALS = [
  { name: "Iron Marrow Forms", realm: 1, cost: 400, bonus: 0.30 },
  { name: "Jade Furnace Scripture", realm: 3, cost: 1800, bonus: 0.65 },
  { name: "Ninefold Diamond Sutra", realm: 5, cost: 6000, bonus: 1.20 },
];
// [name, cn, cumulative tempering, martial base, HP bonus, lifespan, mitigation]
export const BODY_REALMS = [
  ["Mortal Body",            "凡体",     0,     0,    0.00,    0, 0.00],
  ["Tempered Flesh",         "淬体境",   50,    5,    0.10,   30, 0.02],
  ["Iron Body",              "铁皮境",   180,   30,   0.22,   80, 0.05],
  ["Steel Bone",             "钢骨境",   500,   120,  0.36,  200, 0.08],
  ["Silver Marrow",          "银髓境",   1300,  400,  0.50,  500, 0.11],
  ["Golden Body",            "金身境",   3200,  1700, 0.68, 1300, 0.14],
  ["Diamond Sun-Body",       "琉璃金身", 8000,  5200, 0.90, 3500, 0.18],
  ["Indestructible God-Body","不灭神体", 20000, 12500, 1.20, 9000, 0.24],
  ["Immortal Sovereign Flesh","仙皇圣躯", 40000, 28000, 1.60, 18000, 0.30],
];
export const bodyRealmAt = i => BODY_REALMS[Math.max(0, Math.min(BODY_REALMS.length - 1, i || 0))];
export const bodyRealmName = i => bodyRealmAt(i)[0];
// Your physique is your destiny on the body axis: it caps how far you may temper.
// Mythic frames can reach Sovereign Flesh naturally. Others can reforge their limits.
export const PHYSIQUE_BODY_CAP = { ordinary: 4, sturdy: 5, spirit: 5, yin: 6, yang: 6, dao: 6, immortal: 8, phoenix: 6, gale: 5, swordheart: 5, titan: 7, dragon: 7, jade_dragon: 8 };

/* Ongoing physique (体质) effects, beyond the birth-stat multipliers. These bite
 * throughout life — cultivation speed, breakthroughs, Dao insight, and combat. */
const dragonPhysique = { cultivate: 0.12, mitig: 0.12, hp: 0.30, vsDemon: 0.20 };
export const PHYSIQUE_EFFECTS = {
  ordinary: { desc: "An ordinary frame — no special boons." },
  sturdy:   { mitig: 0.10, hp: 0.25, desc: "Iron bones: +10% combat damage-reduction and +25% battle stamina." },
  spirit:   { dodge: 0.10, qiPool: 0.30, dao: 0.25, desc: "Keen spirit sense: +10% dodge, +30% combat qi, and far faster Dao insight." },
  yang:     { cultivate: 0.15, burnImmune: true, vsDemon: 0.30, element: "Fire", desc: "Nine-Yang body: +15% cultivation, immune to burning, +30% damage vs demons, innate Fire." },
  yin:      { cultivate: 0.10, healBonus: 0.6, element: "Ice", desc: "Grand-Yin body: +10% cultivation, +60% to healing arts, innate Ice." },
  dao:      { cultivate: 0.30, breakthrough: 0.08, dao: 0.45, desc: "Innate Dao Embryo: +30% cultivation, +8% breakthrough odds, greatly faster Dao insight." },
  phoenix:  { cultivate: 0.12, healBonus: 0.6, burnImmune: true, deathSave: 0.12, element: "Fire", desc: "Vermilion Phoenix body: +12% cultivation, +60% to healing arts, immune to burning, a chance to rise from death, innate Fire." },
  gale:     { dodge: 0.16, qiPool: 0.20, element: "Wind", desc: "Gale-Spirit body: +16% dodge, +20% combat qi, innate Wind." },
  swordheart: { dodge: 0.06, crit: 0.10, dao: 0.20, element: "Metal", desc: "Sword-Heart body: +10% crit, +6% dodge, faster Dao insight, innate Metal." },
  titan:    { mitig: 0.20, hp: 0.55, element: "Earth", desc: "Earth-Titan body: heavy damage-reduction, +55% battle stamina, innate Earth." },
  jade_dragon: { ...dragonPhysique, temperSpeed: 0.40, elements: ALL_ELEMENTS, desc: "All elements temper the Jade Dragon’s scales (+40% tempering speed)." },
  dragon:   { ...dragonPhysique, temperSpeed: 0.15, element: "Water", desc: "True Dragon body: +15% tempering speed, +12% cultivation, strong mitigation, +30% battle stamina, innate Water." },
  immortal: { temperSpeed: 0.25, mitig: 0.18, hp: 0.50, deathSave: 0.25, desc: "Undying Golden Body: +25% tempering speed, heavy damage-reduction, +50% battle stamina, and a chance to cheat death." },
};
export const physEffect = c => PHYSIQUE_EFFECTS[c.physiqueKey] || PHYSIQUE_EFFECTS.ordinary;
export function physiqueElements(c) {
  const effects = physEffect(c);
  return effects.elements || (effects.element ? [effects.element] : []);
}

/* ------------------------- NPC temperament (性情) ------------------------- *
 * Every cultivator of the realm carries a temperament — the bent of their
 * character — which steers how they act in the living society: who they feud
 * with, who they swear brotherhood to, whether a won duel ends in mercy or a
 * corpse, and whether ambition curdles into the demon path. The weights are
 * read by engine.simulateSociety. `glyph` names an icon for the dossier.
 *   aggression — how readily they pick fights and press them to the death
 *   sociability — how readily they forge bonds (sworn kin, lovers, disciples)
 *   honor — restraint: high spares foes & keeps oaths; low betrays & murders
 *   ambition — drive to climb, take risks, and grasp at forbidden power      */
export const TEMPERAMENTS = {
  righteous: { name: "Righteous", cn: "正直", glyph: "lotus", aggression: 0.35, sociability: 0.6, honor: 0.95, ambition: 0.45, blurb: "Upright and principled — a shield to the weak, a sworn foe to the cruel." },
  ambitious: { name: "Ambitious", cn: "雄心", glyph: "crown", aggression: 0.6, sociability: 0.45, honor: 0.5, ambition: 0.95, blurb: "Eyes ever on the summit; every rival is a rung, every fortune a means." },
  ruthless:  { name: "Ruthless", cn: "狠辣", glyph: "blade", aggression: 0.85, sociability: 0.25, honor: 0.12, ambition: 0.8, blurb: "Spares nothing and no one — a won duel ends in a grave more often than not." },
  prideful:  { name: "Prideful", cn: "孤高", glyph: "trophy", aggression: 0.7, sociability: 0.3, honor: 0.6, ambition: 0.7, blurb: "Aloof and unbending — slights are never forgotten, challenges never refused." },
  cunning:   { name: "Cunning", cn: "机巧", glyph: "mask", aggression: 0.45, sociability: 0.55, honor: 0.2, ambition: 0.8, blurb: "Schemes in the long shadows; an ally only so long as it serves." },
  loyal:     { name: "Loyal", cn: "忠义", glyph: "heart", aggression: 0.45, sociability: 0.85, honor: 0.85, ambition: 0.45, blurb: "Steadfast to sworn kin and master; would cross the realm to avenge a friend." },
  jovial:    { name: "Jovial", cn: "豪爽", glyph: "couple", aggression: 0.35, sociability: 0.9, honor: 0.65, ambition: 0.4, blurb: "Open-handed and warm — drinks with strangers and makes them brothers." },
  reclusive: { name: "Reclusive", cn: "孤僻", glyph: "compass", aggression: 0.3, sociability: 0.12, honor: 0.6, ambition: 0.5, blurb: "Keeps to the deep mountains and their own Dao, troubling no one and troubled by none." },
  vengeful:  { name: "Vengeful", cn: "记仇", glyph: "flame", aggression: 0.8, sociability: 0.4, honor: 0.35, ambition: 0.6, blurb: "Nurses every grudge to a blaze — a debt of blood is repaid in blood." },
  eccentric: { name: "Eccentric", cn: "疯癫", glyph: "dice", aggression: 0.55, sociability: 0.45, honor: 0.4, ambition: 0.6, blurb: "Follows a logic all their own — unpredictable in friendship and in war." },
};
export const TEMPERAMENT_KEYS = Object.keys(TEMPERAMENTS);
export const temperamentOf = key => TEMPERAMENTS[key] || TEMPERAMENTS.reclusive;

export const stripThe = s => s.replace(/^the\s+/i, "");
export function withIndef(s) {
  const name = stripThe(s);
  return (/^[aeiou]/i.test(name) ? "an " : "a ") + name;
}

/* =========================================================================
 * WAVE 3: LIVING COSMOS CATALOGS
 * 1. Grand Gatherings   2. Spirit Veins      3. Formation Arrays & Wards
 * 4. Artifact Forging & Weapon Spirits       5. Heavenly Secrets / Bounties
 * 7. Ancestral Clans    8. Physiology/Scars  9. Biome Specialties
 * ========================================================================= */

// 1. Grand Realm Gatherings (盛会与天时周期) — telegraphed 2-3 years ahead.
export const GATHERING_TYPES = {
  auction: {
    key: "auction", name: "Ten-Year Grand Auction", cn: "万宝拍卖会", icon: "market",
    locTypes: ["city"], duration: 2, leadYears: 2,
    blurb: "Rare treasures, longevity pills, and lost manuals go under the hammer — while outbid rivals eye the road outside.",
  },
  secret_opening: {
    key: "secret_opening", name: "Centennial Secret Realm Opening", cn: "古秘境开启", icon: "ruin",
    locTypes: ["ruin", "sanctum"], duration: 2, leadYears: 3,
    blurb: "An ancient prohibition weakens for two years, drawing Heaven Board prodigies and sect elders into the same delve.",
  },
  dao_debate: {
    key: "dao_debate", name: "Dao Debate & Sword Assembly", cn: "论道大会", icon: "scroll",
    locTypes: ["sect", "academy"], duration: 2, leadYears: 2,
    blurb: "Ascendant sects open their plazas to trade Dao insight, test blades, and forge alliances across the realm.",
  },
  beast_tide: {
    key: "beast_tide", name: "Frontier Beast Tide", cn: "兽潮", icon: "flame",
    locTypes: ["frontier", "wild"], duration: 3, leadYears: 2,
    blurb: "A surging horde of spirit-beasts pours out of the wilds; defenders who hold the line earn rare cores and renown.",
  },
};
export const GATHERING_KEYS = Object.keys(GATHERING_TYPES);

// 2. Living Geography — Spirit Vein Grades (灵脉等级)
// [grade(1..5), name, cn, cultMultBonus, yieldMult]
export const SPIRIT_VEIN_GRADES = [
  [1, "Withered Vein",  "枯脉", -0.06, 0.75],
  [2, "Thin Vein",      "微脉",  0.00, 1.00],
  [3, "Verdant Vein",   "灵脉",  0.06, 1.20],
  [4, "Abundant Vein",  "上脉",  0.12, 1.45],
  [5, "Dragon Vein",    "龙脉",  0.20, 1.80],
];
export const spiritVeinAt = g => SPIRIT_VEIN_GRADES[Math.max(0, Math.min(SPIRIT_VEIN_GRADES.length - 1, Math.round(g || 2) - 1))];

// 3. Formation Arrays & Geomancy (阵法与风水)
// Abode / Sect Wards — passive installations that leverage c.arraySkill
export const ABODE_WARDS = [
  { key: "spirit_gather", name: "Spirit-Gathering Array", cn: "聚灵阵", minSkill: 0, stones: 80, herbs: 4,
    cultBonus: 0.08, raidReduce: 0.04, breakBonus: 0.02,
    blurb: "Draws ambient qi from the surrounding spirit vein, quickening cultivation and enriching the vein over time." },
  { key: "concealment", name: "Mist-Veil Concealment Array", cn: "隐匿幻阵", minSkill: 15, stones: 120, herbs: 6,
    cultBonus: 0.02, raidReduce: 0.22, breakBonus: 0.01,
    blurb: "Folds mountain mist around your sanctuary, baffling raiders, bounty hunters, and vengeful rivals." },
  { key: "killing_ward", name: "Nine-Sword Killing Array", cn: "九剑杀阵", minSkill: 30, stones: 180, herbs: 8,
    cultBonus: 0.03, raidReduce: 0.16, siegeWeaken: 0.25, breakBonus: 0.02,
    blurb: "Hidden sword-qi nodes shatter approaching raiders and cripple enemies besieging your mountain gate." },
];
export const ABODE_WARD_BY_KEY = Object.fromEntries(ABODE_WARDS.map(w => [w.key, w]));

// Battle Arrays deployed onto grid tiles in web/gridcombat.js
export const BATTLE_ARRAYS = [
  { key: "five_elem_lock", name: "Five-Element Locking Array", cn: "五行锁灵阵", element: "Earth", minSkill: 0,
    stones: 35, herbs: 2, qiCost: 22, range: 3, radius: 1, duration: 3, kind: "trap",
    desc: "Pins enemies inside a 3×3 ward: slows movement, lowers defense, and deals earth qi damage each turn." },
  { key: "thunder_net", name: "Nine-Heavens Thunder Net", cn: "九天雷网阵", element: "Lightning", minSkill: 18,
    stones: 55, herbs: 3, qiCost: 26, range: 4, radius: 1, duration: 3, kind: "damage",
    desc: "Crackling lightning field that zaps foes entering or ending their turn inside, with a chance to stun." },
  { key: "lotus_sanctuary", name: "Jade Lotus Sanctuary", cn: "青莲护灵阵", element: "Wood", minSkill: 12,
    stones: 45, herbs: 3, qiCost: 20, range: 3, radius: 1, duration: 3, kind: "sanctuary",
    desc: "Restores HP and grants a protective shield to allies standing inside the lotus petals each turn." },
  { key: "blood_seal", name: "Crimson Spirit-Draining Seal", cn: "血煞封元阵", element: "Dark", minSkill: 32,
    stones: 75, herbs: 4, qiCost: 28, range: 3, radius: 1, duration: 3, kind: "drain",
    desc: "Corrosive seal that bleeds and weakens foes on its tiles while siphoning qi back to the caster." },
];
export const BATTLE_ARRAY_BY_KEY = Object.fromEntries(BATTLE_ARRAYS.map(a => [a.key, a]));

// 4. Artifact Forging (炼器), Natal Treasures (本命法宝) & Weapon Spirits (器灵)
export const WEAPON_SPIRIT_TEMPERAMENTS = {
  proud:       { key: "proud",       name: "Proud",       cn: "孤傲", combatProc: "execute",  blurb: "Disdains the weak and strikes with lethal precision against mightier foes (+crit/execute)." },
  fierce:      { key: "fierce",      name: "Fierce",      cn: "暴烈", combatProc: "cleave",   blurb: "Thirsts for battle — unleashes searing follow-up bursts on hit." },
  serene:      { key: "serene",      name: "Serene",      cn: "清静", combatProc: "ward",     blurb: "Calm as mountain water — raises a protective shield and cleanses debuffs when you falter." },
  mischievous: { key: "mischievous", name: "Mischievous", cn: "狡黠", combatProc: "siphon",   blurb: "Playful and sly — twists enemy blows aside and siphons their qi." },
  ancient:     { key: "ancient",     name: "Ancient",     cn: "太古", combatProc: "daoBurst", blurb: "Remembers forgotten eras — resonates with your comprehended Daos for devastating bursts." },
};
export const WEAPON_SPIRIT_KEYS = Object.keys(WEAPON_SPIRIT_TEMPERAMENTS);

// 5. Heavenly Secrets Pavilion Intelligence Offerings (买天机)
export const INTEL_OFFERS = [
  { key: "locate_npc",   name: "Trace a Cultivator",    cn: "寻人天机", cost: 45,  blurb: "Pinpoint a named cultivator's current location (nemesis, master, bounty, or lost friend)." },
  { key: "realm_omen",   name: "Divine Secret Realm",   cn: "秘境推演", cost: 60,  blurb: "Foretell the guardian, element, and hazards of your next Secret Realm delve (+loot & safer steps)." },
  { key: "break_omen",   name: "Divine Breakthrough",   cn: "破境卦象", cost: 90,  blurb: "Read the celestial currents to steady your next realm breakthrough (+6% odds)." },
  { key: "sect_weakness",name: "Expose Sect Weakness",  cn: "宗门暗桩", cost: 110, blurb: "Uncover a rival sect's internal rift, tipping sect war momentum or diplomacy in your favor." },
];
export const INTEL_BY_KEY = Object.fromEntries(INTEL_OFFERS.map(i => [i.key, i]));

// 7. Ancestral Cultivation Clans (世家)
// [tier(0..5), name, cn, minStanding, stonesPerYear, herbsPerYear]
export const CLAN_TIERS = [
  [0, "Ruined House",            "落魄旧族", 0,    0,  0],
  [1, "Humble Lineage",          "寒微家族", 20,   8,  1],
  [2, "Local Gentry Clan",       "一方豪族", 50,  20,  2],
  [3, "Regional Cultivation Clan","修仙望族", 100, 48,  4],
  [4, "Grand Immortal House",    "顶级世家", 180, 110, 7],
  [5, "Sovereign Dynasty Clan",  "不朽仙族", 300, 240, 12],
];
export function clanTierOf(standing) {
  let t = CLAN_TIERS[0];
  for (const row of CLAN_TIERS) if ((standing || 0) >= row[3]) t = row;
  return t;
}

export const CLAN_BG_STARTS = {
  imperial_heir: { standing: 360, wealth: 2500, hallTier: 4 },
  royal:   { standing: 115, wealth: 400, hallTier: 2 },
  noble:   { standing: 65,  wealth: 180, hallTier: 1 },
  martial: { standing: 30,  wealth: 70,  hallTier: 1 },
  fallen:  { standing: 15,  wealth: 20,  hallTier: 0 },
};

export const CLAN_HALLS = [
  { tier: 0, name: "Weathered Ancestral Shrine", cn: "旧氏族祠", cost: 0,   vaultCap: 1, maxKinsmen: 3, bloodlineBonus: 0,    standingYr: 0, blurb: "A modest courtyard shrine holding the family's oldest wooden tablets." },
  { tier: 1, name: "Timber Lineage Hall",        cn: "宗族正堂", cost: 160, vaultCap: 2, maxKinsmen: 4, bloodlineBonus: 0.04, standingYr: 2, blurb: "Carved cedar pillars, a guarded scripture shelf, and rooms for clan elders." },
  { tier: 2, name: "Jade-Tile Clan Compound",    cn: "青玉世家府", cost: 420, vaultCap: 3, maxKinsmen: 5, bloodlineBonus: 0.08, standingYr: 4, blurb: "Spirit-warded walls, a martial courtyard, and a vault for generational heirlooms." },
  { tier: 3, name: "Spirit-Vein Grand Manor",    cn: "灵脉大族殿", cost: 950, vaultCap: 4, maxKinsmen: 6, bloodlineBonus: 0.12, standingYr: 7, blurb: "Built atop a spirit branch — accelerates kinsmen cultivation and bloodline awakening." },
  { tier: 4, name: "Immortal Dynasty Citadel",   cn: "不朽仙族圣城", cost: 2200, vaultCap: 5, maxKinsmen: 7, bloodlineBonus: 0.18, standingYr: 12, blurb: "An eternal ancestral citadel whose tablets radiate immortal resonance across the realm." },
];
export const CLAN_HALL_BY_TIER = Object.fromEntries(CLAN_HALLS.map(h => [h.tier, h]));

export const CLAN_ROLES = [
  { key: "elder",   name: "Clan Elder",    cn: "族老",   blurb: "Guides clan affairs, steadies standing, and bolsters martial defense." },
  { key: "captain", name: "Guard Captain", cn: "护族统领", blurb: "Leads the clan's martial retainers and fights beside you in clan duels." },
  { key: "steward", name: "Chief Steward", cn: "总管事", blurb: "Manages estates, boosting yearly clan treasury yield by +15%." },
  { key: "prodigy", name: "Clan Prodigy",  cn: "族中天骄", blurb: "A rising youth of your bloodline — nurture them to recruit as a gifted disciple." },
];
export const CLAN_ROLE_BY_KEY = Object.fromEntries(CLAN_ROLES.map(r => [r.key, r]));

export const RIVAL_CLANS = [
  { key: "house_bai",  name: "House Bai of Azure Peak",   cn: "青峰白氏", biome: "azuredomain", element: "Metal", power: 110, style: "orthodox", blurb: "Sword-tempered nobles renowned for rigid honor and crisp flying-blade lineages." },
  { key: "house_su",   name: "House Su of Cloudmarsh",    cn: "云泽苏氏", biome: "cloudmarsh",  element: "Water", power: 130, style: "merchant", blurb: "Silk-and-elixir magnates whose river barges control half the marshland trade." },
  { key: "house_han",  name: "House Han of Frostmere",    cn: "寒渊韩氏", biome: "frostpeaks",  element: "Ice",   power: 165, style: "aloof",    blurb: "Frost-blooded arcanists guarding glacial spirit springs and ancient seals." },
  { key: "house_yan",  name: "House Yan of Demon Wastes", cn: "赤荒严氏", biome: "demonwastes", element: "Fire",  power: 195, style: "fierce",   blurb: "Battle-hardened crimson-iron smiths who respect only raw martial might." },
  { key: "house_xing", name: "House Xing of Starfall",    cn: "星陨邢氏", biome: "starfall",    element: "Light", power: 240, style: "imperial", blurb: "Star-reading aristocrats claiming descent from an ancient immortal court." },
];
export const RIVAL_CLAN_BY_KEY = Object.fromEntries(RIVAL_CLANS.map(r => [r.key, r]));

export const CLAN_CRISES = [
  { key: "bandit_raid",     name: "Rogue Cultivator Raid",    cn: "散修劫族", threatMult: 0.85, rewardStones: 55,  standing: 24, blurb: "A band of lawless rogue cultivators demands tribute at your clan gates." },
  { key: "vein_poachers",   name: "Spirit-Field Encroachers", cn: "强占灵田", threatMult: 0.95, rewardStones: 80,  standing: 28, blurb: "Armed retainers from a neighboring house have staked claims on your clan's spirit fields." },
  { key: "beast_incursion", name: "Frontier Beast Pack",      cn: "妖兽袭庄", threatMult: 1.05, rewardStones: 95,  standing: 32, blurb: "A frenzied pack of spirit-beasts prowls the outskirts of your ancestral estate." },
  { key: "rival_vendetta",  name: "Noble House Vendetta",     cn: "世家寻仇", threatMult: 1.15, rewardStones: 130, standing: 38, blurb: "Champions of a hostile noble house challenge your clan's banner before the ancestral gates." },
];
export const CLAN_CRISIS_BY_KEY = Object.fromEntries(CLAN_CRISES.map(x => [x.key, x]));

// 8. Cultivation Physiology: Dao Scars (道伤) & Worldly Bottlenecks (心境瓶颈)
export const DAO_SCAR_TYPES = {
  meridian_tear: { key: "meridian_tear", name: "Torn Meridians",   cn: "经脉暗伤", qiPen: 0.16, hpPen: 0.08, healHerb: 12, healStones: 140, blurb: "Ragged qi channels slow cultivation until mended by rare herbs, a master, or a major breakthrough." },
  spirit_crack:  { key: "spirit_crack",  name: "Cracked Sea of Consciousness", cn: "神识裂纹", qiPen: 0.10, hpPen: 0.14, healHerb: 14, healStones: 180, blurb: "A fracture in your spirit sense reduces max vitality and clouds breakthroughs." },
  dao_fissure:   { key: "dao_fissure",   name: "Dao Foundation Fissure", cn: "道基裂痕", qiPen: 0.20, hpPen: 0.15, healHerb: 20, healStones: 280, blurb: "A severe wound to the Dao foundation from a lethal clash or botched tribulation." },
};
export const DAO_SCAR_KEYS = Object.keys(DAO_SCAR_TYPES);

// High-realm experiential walls: realms 4 (Golden Core->Nascent Soul), 6 (Void->Fusion), 8 (Mahayana->Tribulation)
export const ENLIGHTENMENT_WALLS = {
  4: { key: "mortal_tempering", name: "Temper the Heart in the Mortal World", cn: "红尘炼心",
       hint: "Walk among mortals (mingle, aid your ancestral clan, attend a Grand Gathering, or experience a mortal-world event) to shatter the Golden Core wall." },
  6: { key: "dao_debate_epiphany", name: "Witness the Clashing of Daos", cn: "论道悟真",
       hint: "Attend a Dao Debate, settle a deep feud, defeat a boss-tier foe, or deepen a Great Dao to dissolve the Void Refining bottleneck." },
  8: { key: "karmic_closure", name: "Sever or Reconcile Earthly Karma", cn: "了结因果",
       hint: "Settle a blood-feud, conquer a Secret Realm / Past-Life Ruin, or attain Dao Consummation to cross into Tribulation Transcendence." },
};

// 9. Regional Biome Specialties (区域特产) — trade arbitrage, alchemy & artifact forging
export const BIOME_SPECIALTIES = [
  { key: "azure_silk",    name: "Azure Spirit Silk",      cn: "青灵天蚕丝", biome: "azuredomain", basePrice: 40,  element: "Metal",  forForge: true,  desc: "Woven by spirit-silkworms of the Azure Domain; light as mist, prized by robe-forgers far abroad." },
  { key: "cloud_jade",    name: "Cloudmarsh Spirit Jade", cn: "云泽灵玉",   biome: "cloudmarsh",  basePrice: 55,  element: "Water",  forForge: true,  desc: "Translucent green jade condensed in wetland spirit springs; steadies arrays and alchemical furnaces." },
  { key: "frost_lotus",   name: "Frostmere Ice-Lotus",    cn: "寒渊冰莲",   biome: "frostpeaks",  basePrice: 80,  element: "Ice",    forForge: true,  desc: "A crystal-petalled lotus that purges pill toxicity and cools fiery artifact cores." },
  { key: "abyss_iron",    name: "Abyssal Blood-Iron",     cn: "幽冥血铁",   biome: "demonwastes", basePrice: 110, element: "Dark",   forForge: true,  desc: "Heavy crimson ore tempered by demonic miasma; yields razor-sharp blades and ferocious weapon spirits." },
  { key: "starfall_ore",  name: "Starfall Meteoric Ore",  cn: "星陨天铁",   biome: "starfall",    basePrice: 160, element: "Light",  forForge: true,  desc: "Fallen celestial iron from an ancient immortal battlefield — the supreme metal for Heaven-grade artifacts." },
  { key: "beast_core",    name: "Spirit Beast Core",      cn: "妖丹",       biome: "cloudmarsh",  basePrice: 70,  element: "Fire",   forForge: true,  desc: "A condensed core harvested from fierce spirit-beasts or Beast Tides; fuels forging and pill refinement." },
];
export const SPECIALTY_BY_KEY = Object.fromEntries(BIOME_SPECIALTIES.map(s => [s.key, s]));
export const specialtiesForBiome = biome => BIOME_SPECIALTIES.filter(s => s.biome === biome);

/* =========================================================================
 * WAVE 4: IMMORTAL COSMOS CATALOGS (Features 11-20)
 * 11. Heavenly Flames    12. Spirit Medicine Garden   13. Cultivation Puppets
 * 14. Caravan Escorts    15. Spirit Tea/Wine/Banquets 16. Tribulation Stances
 * 17. Sect Diplomacy & Soul Lanterns                  18. Fusion & Dao Domains
 * 19. Ruin Cartography & Stele Fragments              20. Merit Halo & Epithet Boons
 * ========================================================================= */

// 11. Heavenly Flames & Spirit Fires (异火与灵火)
export const HEAVENLY_FLAMES = [
  { key: "earth_core",    name: "Earth-Core Flame",         cn: "地心灵火", tier: 1, minRealm: 2, difficulty: 32, alchemyBonus: 0.06, forgeBonus: 0.08, toxReduce: 2, combatBurn: 0.05, element: "Fire",
    blurb: "Amber magma-fire drawn from deep fissures; steadies mortal furnaces and warms blade steel." },
  { key: "azure_lotus",   name: "Azure Lotus Core Flame",   cn: "青莲地心火", tier: 2, minRealm: 3, difficulty: 48, alchemyBonus: 0.10, forgeBonus: 0.14, toxReduce: 4, combatBurn: 0.08, element: "Fire",
    blurb: "A blooming emerald-jade flame that refines pill impurities into luminous morning dew." },
  { key: "ghost_chill",   name: "Bone-Chilling Ghost Fire", cn: "骨灵冷火", tier: 3, minRealm: 4, difficulty: 64, alchemyBonus: 0.14, forgeBonus: 0.20, toxReduce: 5, combatBurn: 0.11, element: "Ice",
    blurb: "Freezing-hot pale white fire born at the meeting of yin frost and nether-flame." },
  { key: "sun_serpent",   name: "Nine-Serpent Sunfire",     cn: "九蛟焚天焰", tier: 4, minRealm: 5, difficulty: 78, alchemyBonus: 0.18, forgeBonus: 0.26, toxReduce: 7, combatBurn: 0.15, element: "Fire",
    blurb: "Coiling golden solar flame whose heat can quench Heaven-grade natal armaments." },
  { key: "void_star",     name: "Star-Devouring Void Flame",cn: "吞星虚无炎", tier: 5, minRealm: 6, difficulty: 92, alchemyBonus: 0.22, forgeBonus: 0.34, toxReduce: 9, combatBurn: 0.20, element: "Void",
    blurb: "Silent violet fire that consumes ambient qi and burns straight through defensive arrays." },
  { key: "chaos_ember",   name: "Primordial Chaos Ember",   cn: "混沌初开火", tier: 6, minRealm: 8, difficulty: 108, alchemyBonus: 0.28, forgeBonus: 0.45, toxReduce: 12, combatBurn: 0.26, element: "Light",
    blurb: "A spark left over from the parting of Heaven and Earth; pills refined in it shed all mortal dregs." },
];
export const FLAME_BY_KEY = Object.fromEntries(HEAVENLY_FLAMES.map(f => [f.key, f]));

// 12. Spirit Medicine Garden Seeds (灵田灵种)
export const SPIRIT_SEEDS = [
  { key: "spirit_grass",  name: "Centennial Spirit Grass", cn: "百年灵草", cost: 30,  years: 3, yieldHerbs: 10, yieldSpecialty: null,          toxPurge: 0,  insight: 0,  blurb: "Hardy spirit grass that yields lush batches of refined alchemy herbs." },
  { key: "ice_lotus_seed",name: "Frostmere Lotus Seed",    cn: "寒渊冰莲种", cost: 65,  years: 4, yieldHerbs: 4,  yieldSpecialty: "frost_lotus", toxPurge: 10, insight: 0,  blurb: "Grows Frostmere Ice-Lotus petals prized for purging pill toxicity and cold forging." },
  { key: "blood_ginseng", name: "Blood-Marrow Ginseng",    cn: "血髓灵参", cost: 90,  years: 5, yieldHerbs: 8,  yieldSpecialty: "cloud_jade",  toxPurge: 0,  insight: 0,  healBody: 18, bodyTemper: 22, blurb: "Crimson roots that nourish flesh, accelerate body tempering, and mend meridian strain." },
  { key: "bodhi_leaf",    name: "Bodhi Enlightenment Leaf",cn: "悟道菩提叶", cost: 140, years: 6, yieldHerbs: 6,  yieldSpecialty: null,          toxPurge: 8,  insight: 28, clearWall: true, blurb: "Steeped into Enlightenment Tea, its fragrance quiets Heart Demons and dissolves bottlenecks." },
  { key: "phoenix_bloom", name: "Phoenix-Ash Blossom",     cn: "凤烬仙葩", cost: 220, years: 7, yieldHerbs: 14, yieldSpecialty: "starfall_ore",toxPurge: 15, insight: 20, blurb: "An immortal-vein flower whose ashes condense starlight essence and heal Dao Scars." },
];
export const SEED_BY_KEY = Object.fromEntries(SPIRIT_SEEDS.map(s => [s.key, s]));

// 13. Cultivation Puppets & Spirit Marionettes (傀儡之道)
export const PUPPET_TIERS = [
  { tier: 1, name: "Ironwood Spirit Puppet",  cn: "铁木战傀", minArray: 10, stones: 120, cores: 1, specialty: "azure_silk",   powerMult: 0.45, hpMult: 0.65, raidReduce: 0.06, repairCost: 30,  blurb: "A nimble hardwood marionette etched with basic guardian glyphs." },
  { tier: 2, name: "Cloud-Jade Marionette",   cn: "云玉灵傀", minArray: 25, stones: 300, cores: 2, specialty: "cloud_jade",   powerMult: 0.62, hpMult: 0.85, raidReduce: 0.10, repairCost: 65,  blurb: "Jade-jointed battle construct that channels swift elemental strikes on the grid." },
  { tier: 3, name: "Abyssal Blood-Iron Golem",cn: "血铁地傀", minArray: 45, stones: 750, cores: 3, specialty: "abyss_iron",   powerMult: 0.80, hpMult: 1.10, raidReduce: 0.15, repairCost: 140, blurb: "Heavy crimson war-puppet capable of holding a flank against sect elders." },
  { tier: 4, name: "Starfall Sovereign Puppet",cn: "星陨天傀", minArray: 68, stones: 1800,cores: 4, specialty: "starfall_ore", powerMult: 1.00, hpMult: 1.35, raidReduce: 0.22, repairCost: 280, blurb: "Forged from celestial iron and formation cores — fights like a peerless Nascent Soul guardian." },
];
export const puppetTierAt = t => PUPPET_TIERS.find(p => p.tier === t) || null;

// 15. Spirit Tea & Wine Brews (灵茶灵酒)
export const SPIRIT_BREWS = [
  { key: "cloud_tea",    name: "Cloud-Mist Spirit Tea",   cn: "云雾灵茶", herbs: 6,  stones: 35,  duration: 3, daoMult: 0.18, toxPurge: 12, breakBonus: 0.02, socialBonus: 8,  blurb: "Clears the meridians, purges pill toxicity, and sharpens Dao comprehension for 3 years." },
  { key: "crimson_wine", name: "Hundred-Blossom Spirit Wine", cn: "百花灵酒", herbs: 8,  stones: 55,  duration: 3, qiBonus: 0.12,  toxPurge: 4,  breakBonus: 0.03, socialBonus: 16, blurb: "Fragrant immortal vintage that warms qi circulation and opens hearts at banquets." },
  { key: "bodhi_brew",   name: "Bodhi Enlightenment Tea", cn: "悟道古茶", herbs: 12, stones: 120, duration: 4, daoMult: 0.30, toxPurge: 18, breakBonus: 0.06, socialBonus: 14, blurb: "Steeped with ancient serenity — steadies breakthroughs and wards off Heart Demons." },
];
export const BREW_BY_KEY = Object.fromEntries(SPIRIT_BREWS.map(b => [b.key, b]));

// 16. Heavenly Tribulation Stances (渡劫筹备法)
export const TRIBULATION_STANCES = [
  { key: "standard",  name: "Meet Heaven Unbowed",      cn: "正身渡劫", tribPowerMult: 1.00, bodyGain: 0,   refineSpirit: false, blurb: "Face the Heavenly Tribulation directly with your own arts and resolve." },
  { key: "array_anchor", name: "Anchor with Battle Array", cn: "引雷入阵", tribPowerMult: 0.80, bodyGain: 0,   refineSpirit: false, needsArray: true, blurb: "Expend 1 crafted Battle Array (or Abode Ward) to ground 20% of the tribulation's fury." },
  { key: "lightning_body", name: "Lightning Body Tempering", cn: "雷劫淬体", tribPowerMult: 1.15, bodyGain: 180, refineSpirit: false, blurb: "Invite +15% harsher lightning into your flesh; victory surges Body Cultivation & hardens resistance." },
  { key: "thunder_quench", name: "Thunder-Quench Natal Blade", cn: "天雷祭宝", tribPowerMult: 1.12, bodyGain: 0,   refineSpirit: true,  needsNatal: true, blurb: "Channel heavenly bolts into your Natal Treasure; victory refines it (+1) and levels its Weapon Spirit." },
];
export const TRIBULATION_STANCE_BY_KEY = Object.fromEntries(TRIBULATION_STANCES.map(s => [s.key, s]));

// 18. Dao Domains for Tactical Grid Combat (道域 — Nascent Soul+ & Dao Tier 3+, 1-to-1 with D.DAOS)
export const DAO_DOMAINS = {
  body: { key: "body", name: "Vajra Body Domain", cn: "金刚法域", element: "Earth", duration: 3, qiCost: 32, desc: "Each round, recover 5% of your maximum health and harden a shield up to 8% of it." },
  sword:     { key: "sword",     name: "Myriad-Sword Domain",  cn: "万剑道域", element: "Metal",     duration: 3, qiCost: 32, desc: "Razor sword-qi fills the field (+22% ally atk, piercing follow-ups each round)." },
  flame:     { key: "flame",     name: "Scorching Heaven Domain", cn: "焚天道域", element: "Fire",   duration: 3, qiCost: 32, desc: "Sea of immortal fire sears every foe on the grid each turn." },
  space:     { key: "space",     name: "Folded Space Domain",  cn: "缩地虚空域", element: "Void",    duration: 3, qiCost: 30, desc: "Folds distance — slows enemies (−1 move) while weaving spatial wards (+10% shield) around allies." },
  time:      { key: "time",      name: "River of Time Domain", cn: "岁月道域", element: "Light",     duration: 3, qiCost: 36, desc: "Dilates time — allies gain +1 move & faster qi recovery while foes falter." },
  vitality:  { key: "vitality",  name: "Evergreen Life Domain",cn: "长生道域", element: "Wood",      duration: 3, qiCost: 28, desc: "Verdant vitality heals allies (+8% max HP) and cleanses burn/bleed each turn." },
  slaughter: { key: "slaughter", name: "Asura Blood Domain",   cn: "修罗杀域", element: "Dark",      duration: 3, qiCost: 34, desc: "Blood-mist amplifies ally crits (+18%) and drains life from bleeding foes." },
  karma:     { key: "karma",     name: "Karmic Wheel Domain",  cn: "因果道域", element: "Light",     duration: 3, qiCost: 34, desc: "Reflects a portion of enemy aggression and weakens sinful/demonic foes." },
  void:      { key: "void",      name: "Shattered Void Domain",cn: "虚空道域", element: "Void",      duration: 3, qiCost: 34, desc: "Warps space — allies gain +15% evasion & attacks shred enemy shields." },
  thunder:   { key: "thunder",   name: "Nine-Heavens Thunder Domain", cn: "九霄雷域", element: "Lightning", duration: 3, qiCost: 34, desc: "Crackling thunderbolts lash foes each round with stun pressure." },
  devour:    { key: "devour",    name: "Devouring Abyss Domain", cn: "吞天噬道域", element: "Dark",  duration: 3, qiCost: 34, desc: "Dark vortex saps enemy vitality each round, siphoning stolen qi and HP to the caster." },
  dream:     { key: "dream",     name: "Illusory Dream Domain",cn: "太虚梦域", element: "Water",     duration: 3, qiCost: 30, desc: "Misty illusions weaken all enemies (−18% atk) and restore caster qi." },
};

// 19. Ancient Stele Rubbings & Lost Scriptures (古碑拓印)
export const ANCIENT_STELES = [
  { key: "stele_flame",  name: "Emperor Yan's Flame Stele",    cn: "炎帝古碑", fragmentsNeeded: 3, rewardKind: "flame_clue", rewardKey: "azure_lotus", blurb: "Three charred jade rubbings pointing to an untamed Heavenly Flame." },
  { key: "stele_puppet", name: "Thousand-Mechanism Blueprint", cn: "千机残卷", fragmentsNeeded: 3, rewardKind: "array_boost", rewardVal: 18, blurb: "Lost bronze-gear diagrams of an ancient puppet sect (+18 Array Mastery & Beast Cores)." },
  { key: "stele_sword",  name: "Primordial Sword-Intent Stele",cn: "太古剑碑", fragmentsNeeded: 3, rewardKind: "dao_insight", rewardVal: 45, blurb: "Carved by a single sword-stroke across a cliff face (+45 Dao Insight & comprehension)." },
];
export const STELE_BY_KEY = Object.fromEntries(ANCIENT_STELES.map(s => [s.key, s]));

// 20. Active Epithet Boons (称号加持 — makes earned epithets mechanically meaningful!)
export const EPITHET_BOONS = {
  lone_blade: { atk: 0.04, desc: "+4% combat power." },
  sword_imm: { atk: 0.08, crit: 0.02, desc: "+8% combat power and +2% critical chance." },
  sword_fiend: { atk: 0.06, crit: 0.04, desc: "+6% combat power and +4% critical chance." },
  gold_edict: { marketDisc: 0.05, cult: 0.02, desc: "−5% market prices and +2% cultivation." },
  flame_lord: { atk: 0.07, desc: "+7% combat power." },
  tide_sov: { cult: 0.05, mitig: 0.02, desc: "+5% cultivation and +2% mitigation." },
  frostsoul: { mitig: 0.05, desc: "+5% mitigation." },
  verdant: { alchemy: 0.08, toxMult: 0.9, desc: "+8% alchemy and −10% toxicity." },
  mountain: { mitig: 0.06, desc: "+6% mitigation." },
  thunderscourge: { crit: 0.06, tribSoften: 0.04, desc: "+6% critical chance and −4% tribulation fury." },
  grand_sov: { marketDisc: 0.08, atk: 0.05, desc: "−8% market prices and +5% combat power." },
  merciful: { tribSoften: 0.06, desc: "−6% tribulation fury." },
  rising_star: { cult: 0.04, desc: "+4% cultivation." },
  void_walker: { crit: 0.04, mitig: 0.03, desc: "+4% critical chance and +3% mitigation." },
  hourkeeper: { cult: 0.10, desc: "+10% cultivation." },
  dreamweaver: { cult: 0.06, crit: 0.03, desc: "+6% cultivation and +3% critical chance." },
  karma_arbiter: { tribSoften: 0.12, desc: "−12% tribulation fury." },
  evergreen: { cult: 0.05, toxMult: 0.8, desc: "+5% cultivation and −20% toxicity." },
  all_devourer: { atk: 0.09, desc: "+9% combat power." },
  bloodhand: { crit: 0.05, desc: "+5% critical chance." },
  infamous: { atk: 0.06, desc: "+6% combat power." },
  old_monster: { cult: 0.04, mitig: 0.05, desc: "+4% cultivation and +5% mitigation." },
  pill_adept:      { toxMult: 0.85, desc: "−15% pill toxicity from pills." },
  pill_sage:       { toxMult: 0.70, alchemy: 0.06, desc: "−30% pill toxicity & +6% alchemy precision." },
  beastmaster:     { beastPower: 0.12, desc: "+12% spirit beast battle power." },
  living_buddha:   { tribSoften: 0.10, daoHeart: 0.15, desc: "−10% tribulation fury & steadier Dao Heart." },
  devil_sov:       { atk: 0.08, desc: "+8% demonic attack ferocity." },
  blood_asura:     { atk: 0.07, crit: 0.04, desc: "+7% attack & +4% crit." },
  iron_bone:       { mitig: 0.04, desc: "+4% battle mitigation." },
  vajra:           { mitig: 0.07, desc: "+7% battle mitigation." },
  war_god:         { atk: 0.06, mitig: 0.06, desc: "+6% attack & +6% mitigation." },
  dao_born:        { cult: 0.08, desc: "+8% cultivation speed." },
  child_fortune:   { marketDisc: 0.06, desc: "−6% market prices & sharper fortune." },
  peerless_beauty: { social: 0.15, desc: "+15% social & fame resonance." },
  living_legend:   { cult: 0.06, atk: 0.05, desc: "+6% cultivation speed & +5% combat power." },
  peerless_uh:     { atk: 0.10, tribSoften: 0.08, desc: "+10% combat power & −8% tribulation fury." },
  founder:         { cult: 0.05, desc: "+5% cultivation speed & sect aura." },
  soul_of_ages:    { cult: 0.06, daoHeart: 0.10, desc: "+6% cultivation speed & resilient Dao Heart." },
};
export const epithetBoonOf = id => EPITHET_BOONS[id] || { cult: 0.03, desc: "+3% cultivation presence from your renowned moniker." };

/* =================== Wave 5 Living World & World-Shaping =================== */
// 24. Realm-Wide Dynamic Calamities (天灾大劫)
export const WORLD_CALAMITIES = [
  { key: "abyssal_rift",    name: "Abyssal Demon Rift",   cn: "幽冥裂隙", minRealm: 3, severity: 3, spreadChance: 0.35, unrestDelta: 14, prospDelta: -10, veinRisk: 0.22,
    quellKind: "combat", quellCost: 0, karmaGain: 28, repGain: 18, exploitKarma: -32, exploitGain: 180,
    blurb: "A bleeding tear in the firmament leaks abyssal miasma across neighboring peaks." },
  { key: "drought_plague",  name: "Crimson Drought-Plague", cn: "赤地瘟疫", minRealm: 2, severity: 2, spreadChance: 0.42, unrestDelta: 12, prospDelta: -12, veinRisk: 0.12,
    quellKind: "alchemy", quellHerbs: 12, quellCost: 60, karmaGain: 24, repGain: 15, exploitKarma: -26, exploitGain: 140,
    blurb: "Scorching pestilence withers mortal crops and clogs nearby spirit springs." },
  { key: "volcanic_surge",  name: "Earth-Fire Eruption",  cn: "地火喷发", minRealm: 3, severity: 3, spreadChance: 0.30, unrestDelta: 15, prospDelta: -11, veinRisk: 0.25,
    quellKind: "array", quellArray: 25, quellCost: 90, karmaGain: 26, repGain: 16, exploitKarma: -24, exploitGain: 160,
    blurb: "Volatile magma veins rupture beneath the hills, threatening towns and spirit fields." },
  { key: "blood_purge",     name: "Demonic Blood-Tide",   cn: "魔道血洗", minRealm: 4, severity: 4, spreadChance: 0.38, unrestDelta: 18, prospDelta: -14, veinRisk: 0.20,
    quellKind: "combat", quellCost: 0, karmaGain: 34, repGain: 22, exploitKarma: -38, exploitGain: 220,
    blurb: "Blood-cult raiders sweep through border roads, harvesting souls and sacking markets." },
];
export const CALAMITY_BY_KEY = Object.fromEntries(WORLD_CALAMITIES.map(x => [x.key, x]));

// 29. Player-Built World Landmarks & Monuments (奇观筑造·传送大阵)
export const WORLD_LANDMARKS = [
  { key: "teleport_array", name: "Realm Teleportation Array", cn: "跨界传送阵", minRealm: 4, minArray: 35, stones: 480, herbs: 15, specialty: "starfall_ore",
    prospBonus: 4, unrestReduce: 2, yearlyStones: 20, yearlyInsight: 0,
    blurb: "Links this location to every other Teleportation Array across the realm for instant 1-hop travel." },
  { key: "dao_academy",    name: "Immortal Dao Academy",      cn: "问道书院", minRealm: 4, minArray: 15, stones: 360, herbs: 12, specialty: "cloud_jade",
    prospBonus: 6, unrestReduce: 4, yearlyStones: 30, yearlyInsight: 8,
    blurb: "Attracts young prodigies, elevates local NPC cultivation, and yields yearly stones and Dao Insight." },
  { key: "seal_pagoda",    name: "Demon-Sealing Pagoda",      cn: "镇魔宝塔", minRealm: 3, minArray: 25, stones: 320, herbs: 10, specialty: "abyss_iron",
    prospBonus: 2, unrestReduce: 10, yearlyStones: 15, yearlyInsight: 4, blocksCalamity: true,
    blurb: "Suppresses regional unrest each year and shields this node and its neighbors from calamity spread." },
  { key: "spirit_market",  name: "Grand Spirit Emporium",     cn: "万宝仙市", minRealm: 3, minArray: 10, stones: 300, herbs: 8, specialty: "azure_silk",
    prospBonus: 12, unrestReduce: 3, yearlyStones: 48, yearlyInsight: 0, grantsMarket: true,
    blurb: "Transforms any settlement or outpost into a bustling market hub with caravans and yearly trade dividends." },
];
export const LANDMARK_BY_KEY = Object.fromEntries(WORLD_LANDMARKS.map(x => [x.key, x]));

// 28. World Era Steering Rituals (天时感应·改换纪元)
export const ERA_RITUALS = [
  { key: "abundance_rite", name: "Grand Rite of Abundance", cn: "聚灵祈丰大典", targetEra: "abundance", minRealm: 6, minArray: 45, stones: 600, herbs: 25, karmaReq: 40, karmaDelta: 22, momentum: 45,
    blurb: "Align regional spirit veins to pull Heaven's tide toward an Age of Abundance." },
  { key: "dawn_invocation", name: "Immortal Dawn Invocation", cn: "仙道初开祭", targetEra: "dawn", minRealm: 7, minArray: 60, stones: 950, herbs: 35, karmaReq: 70, karmaDelta: 30, momentum: 55,
    blurb: "Resonate with the upper firmament to usher in a Dawn of Immortals across the Nine Heavens." },
  { key: "blood_eclipse",  name: "Blood-Sky Eclipse Ritual", cn: "血祭逆天阵", targetEra: "demontide", minRealm: 6, minArray: 40, stones: 500, herbs: 20, karmaReq: -999, maxKarma: -30, karmaDelta: -45, momentum: 50,
    blurb: "Tear open the sky's karmic seals to hasten a Demon Tide — surging demonic might while plunging lands into strife." },
];
export const ERA_RITUAL_BY_KEY = Object.fromEntries(ERA_RITUALS.map(r => [r.key, r]));

// 27. Regional Sentiment Tiers (江湖风评)
export const SENTIMENT_TIERS = [
  [-100, "Dreaded Calamity", "谈之色变", -1],
  [-45,  "Feared & Shunned", "畏而远之", -1],
  [-15,  "Wary",             "心存戒备", 0],
  [15,   "Respected",        "颇有声望", 1],
  [50,   "Revered Patron",   "万民敬仰", 2],
  [85,   "Living Guardian",  "苍生共尊", 3],
];
export function sentimentTierOf(score = 0) {
  let out = SENTIMENT_TIERS[2];
  for (const t of SENTIMENT_TIERS) if (score >= t[0]) out = t;
  return out;
}

/* =================== Wave 6 Celestial Destiny, Lineages & Upper Heavens =================== */
// 31. Celestial Constellations & Star-Chart Divination (星象命盘)
export const CONSTELLATIONS = [
  { key: "azure_dragon",      name: "Azure Dragon Ascendant",   cn: "青龙抬头", element: "Wood",  cultBonus: 0.08, breakBonus: 0.02, atkBonus: 0.02, alchemyBonus: 0.04, starfallChance: 0.14, blurb: "Verdant spring starlight nourishes spirit veins, herbs, and steady cultivation." },
  { key: "vermilion_phoenix", name: "Vermilion Phoenix Star",   cn: "朱雀展翼", element: "Fire",  cultBonus: 0.04, breakBonus: 0.04, atkBonus: 0.04, alchemyBonus: 0.09, starfallChance: 0.16, blurb: "Crimson celestial fire steadies pill furnaces and kindles phoenix bloodlines." },
  { key: "white_tiger",       name: "White Tiger Fang",         cn: "白虎煞星", element: "Metal", cultBonus: 0.02, breakBonus: 0.02, atkBonus: 0.09, alchemyBonus: 0.00, starfallChance: 0.20, blurb: "Razor autumn stars sharpen sword intent, arena bouts, and martial breakthroughs." },
  { key: "black_tortoise",    name: "Black Tortoise Vault",     cn: "玄武镇渊", element: "Water", cultBonus: 0.06, breakBonus: 0.05, atkBonus: 0.00, alchemyBonus: 0.03, starfallChance: 0.12, blurb: "Deep winter stillness calms Heart Demons and anchors perilous breakthroughs." },
  { key: "seven_killings",    name: "Seven-Killings Star",      cn: "七杀星临", element: "Dark",  cultBonus: 0.03, breakBonus: 0.00, atkBonus: 0.12, alchemyBonus: 0.00, starfallChance: 0.24, blurb: "Fierce martial starlight spurs blood feuds, fierce strikes, and falling iron stars." },
  { key: "purple_tenuity",    name: "Purple Tenuity Imperial",  cn: "紫微帝星", element: "Light", cultBonus: 0.10, breakBonus: 0.06, atkBonus: 0.05, alchemyBonus: 0.05, starfallChance: 0.22, blurb: "The sovereign pole star shines brightly — an auspicious year for breakthroughs and lineages." },
  { key: "lonely_heaven",     name: "Lonely Star of Heaven",    cn: "天孤星照", element: "Void",  cultBonus: 0.05, breakBonus: 0.08, atkBonus: 0.03, alchemyBonus: 0.02, starfallChance: 0.18, blurb: "Solitary stars reward quiet seclusion, vow-keepers, and inner-world refinement." },
  { key: "void_eclipse",      name: "Void-Devouring Eclipse",   cn: "蚀天虚星", element: "Void",  cultBonus: 0.02, breakBonus: 0.02, atkBonus: 0.07, alchemyBonus: 0.00, starfallChance: 0.34, blurb: "The heavens dim under a dark halo, raining Starfall Meteors across the Nine Heavens." },
];
export const CONSTELLATION_BY_KEY = Object.fromEntries(CONSTELLATIONS.map(x => [x.key, x]));

export const OMEN_SEALS = [
  { key: "auspice_break",  name: "Sky-Opening Omen",     cn: "开天吉兆", breakBonus: 0.08, alchemyBonus: 0,    atkBonus: 0,    tradeDisc: 0,    tribSoften: 0,    hazeReduce: 0,  blurb: "+8% breakthrough odds until the next star cycle." },
  { key: "auspice_pill",   name: "Pill-Furnace Star",    cn: "丹星高照", breakBonus: 0,    alchemyBonus: 0.12, atkBonus: 0,    tradeDisc: 0,    tribSoften: 0,    hazeReduce: 0,  blurb: "+12% alchemy refinement fortune for the year." },
  { key: "auspice_blade",  name: "Sword-Edge Alignment", cn: "锋芒毕露", breakBonus: 0,    alchemyBonus: 0,    atkBonus: 0.10, tradeDisc: 0,    tribSoften: 0,    hazeReduce: 0,  blurb: "+10% battle attack edge under aligned martial stars." },
  { key: "auspice_wealth", name: "Golden Carriage Star", cn: "禄存星临", breakBonus: 0,    alchemyBonus: 0,    atkBonus: 0,    tradeDisc: 0.12, tribSoften: 0,    hazeReduce: 0,  blurb: "−12% market prices and brighter merchant fortune." },
  { key: "auspice_ward",   name: "Thunder-Shield Star",  cn: "避雷天印", breakBonus: 0.03, alchemyBonus: 0,    atkBonus: 0,    tradeDisc: 0,    tribSoften: 0.12, hazeReduce: 0,  blurb: "−12% Heavenly Tribulation fury & +3% breakthrough steadiness." },
  { key: "auspice_calm",   name: "Clear-Heart Star",     cn: "澄心明镜", breakBonus: 0.04, alchemyBonus: 0,    atkBonus: 0,    tradeDisc: 0,    tribSoften: 0,    hazeReduce: 15, blurb: "Purges 15 Heart-Demon Haze immediately and steadies breakthroughs (+4%)." },
];
export const OMEN_BY_KEY = Object.fromEntries(OMEN_SEALS.map(x => [x.key, x]));

// 33. Bloodline Awakening & Ancestral Physique (血脉觉醒·先天圣体)
export const BLOODLINE_RANKS = ["Dormant", "Stirring", "Awakened", "Sovereign"];
export const BLOODLINES = [
  { key: "azure_dragon",      name: "Azure Dragon Blood",       cn: "青龙真血", element: "Wood",  cultPerRank: 0.04, atkPerRank: 0.03, hpPerRank: 0.05, burstName: "Dragon-Blood Surge",  burstCn: "青龙沸血", burstAtk: 0.18, burstShield: 0.16, burstSpeed: 1, burstHpCost: 0.05, blurb: "Ancient dragon vitality — bolsters HP, steady cultivation, and a restorative battle surge." },
  { key: "vermilion_phoenix", name: "Vermilion Phoenix Marrow", cn: "朱雀神髓", element: "Fire",  cultPerRank: 0.03, atkPerRank: 0.05, hpPerRank: 0.04, burstName: "Phoenix Rebirth Flame",burstCn: "涅槃真炎", burstAtk: 0.24, burstShield: 0.10, burstSpeed: 1, burstHpCost: 0.06, blurb: "Scorching immortal fire in the marrow — explosive attack power and fiery battle bursts." },
  { key: "sword_bone",        name: "Ancient Sword-Bone",       cn: "太古剑骨", element: "Metal", cultPerRank: 0.02, atkPerRank: 0.06, hpPerRank: 0.02, burstName: "Bone-Sword Resonance", burstCn: "剑骨鸣霄", burstAtk: 0.28, burstShield: 0.06, burstSpeed: 1, burstHpCost: 0.06, blurb: "Born for the blade — sharpens every strike into a heaven-cleaving edge." },
  { key: "void_star",         name: "Void-Star Physique",       cn: "星辰虚体", element: "Void",  cultPerRank: 0.04, atkPerRank: 0.04, hpPerRank: 0.03, burstName: "Starlight Phase-Step", burstCn: "星虚瞬影", burstAtk: 0.20, burstShield: 0.12, burstSpeed: 2, burstHpCost: 0.05, blurb: "Attuned to starlight and folded space — swift movement and star-forged resonance." },
  { key: "nine_yin",          name: "Nine-Yin Moon Vessel",     cn: "九阴玄脉", element: "Water", cultPerRank: 0.05, atkPerRank: 0.03, hpPerRank: 0.03, burstName: "Moon-Veil Aegis",      burstCn: "九阴玄盾", burstAtk: 0.16, burstShield: 0.22, burstSpeed: 1, burstHpCost: 0.04, blurb: "Luminous yin meridians — swift cultivation and crystalline protective bursts." },
  { key: "chaos_gourd",       name: "Chaos-Gourd Constitution", cn: "混沌灵胎", element: "Light", cultPerRank: 0.05, atkPerRank: 0.04, hpPerRank: 0.04, burstName: "Primordial Chaos Pulse",burstCn: "混沌脉动", burstAtk: 0.22, burstShield: 0.15, burstSpeed: 1, burstHpCost: 0.05, blurb: "Harmonizes all elements — balanced supremacy in cultivation, vitality, and combat." },
];
export const BLOODLINE_BY_KEY = Object.fromEntries(BLOODLINES.map(x => [x.key, x]));

// 34. Karma Web & Heavenly Dao Vows (因果契约·天道誓言)
export const HEAVENLY_VOWS = [
  { key: "unbroken_blade",  name: "Vow of the Unbroken Blade", cn: "不退剑誓", cultBonus: 0.03, atkBonus: 0.10, breakBonus: 0.02, daoHeartYear: 3, backlashHaze: 22, rule: "Never withdraw from tactical battle.", blurb: "+10% attack and yearly Dao Heart resolve; fleeing a fight shatters the vow." },
  { key: "merciful_hand",   name: "Vow of Mercy",              cn: "慈悲戒杀誓", cultBonus: 0.08, atkBonus: 0.00, breakBonus: 0.05, daoHeartYear: 4, backlashHaze: 24, rule: "Never exploit calamities or fall below −20 karma.", blurb: "+8% cultivation, +5% breakthrough odds, and serene Dao Heart growth." },
  { key: "solitary_peak",   name: "Vow of Solitude",           cn: "孤峰问道誓", cultBonus: 0.14, atkBonus: 0.03, breakBonus: 0.04, daoHeartYear: 3, backlashHaze: 20, rule: "Walk the Dao unmarried (no living spouses).", blurb: "+14% solitary cultivation speed; taking a spouse breaks the oath." },
  { key: "iron_temperance", name: "Vow of Pure Meridians",     cn: "辟丹净脉誓", cultBonus: 0.08, atkBonus: 0.02, breakBonus: 0.06, daoHeartYear: 3, backlashHaze: 20, rule: "Keep pill toxicity at or below 25.", blurb: "+8% cultivation and +6% breakthrough clarity while meridians remain pure." },
  { key: "blood_feud",      name: "Vow of the Blood-Feud",     cn: "血海深仇誓", cultBonus: 0.05, atkBonus: 0.12, breakBonus: 0.00, daoHeartYear: 2, backlashHaze: 22, rule: "Carry unyielding wrath until vengeance is claimed.", blurb: "+12% martial ferocity and +5% cultivation speed forged in resolve." },
  { key: "realm_patron",    name: "Vow of the Benefactor",     cn: "济世安民誓", cultBonus: 0.09, atkBonus: 0.02, breakBonus: 0.03, daoHeartYear: 4, backlashHaze: 22, rule: "Never drain a Spirit Vein or collect Dread Tribute.", blurb: "+9% cultivation and steady Dao Heart while uplifting the mortal realm." },
];
export const VOW_BY_KEY = Object.fromEntries(HEAVENLY_VOWS.map(x => [x.key, x]));

// 35. Portable Pocket Grotto & Inner World (洞天福地·体内小世界)
export const GROTTO_STAGES = [
  { tier: 1, name: "Mustard-Seed Space",     cn: "芥子空间",     minRealm: 4, stones: 400,  starCores: 1, dilation: 1.4, gardenBonus: 1, cultBonus: 0.10, suppressPct: 0.05, blurb: "A palm-sized spatial fold carrying spirit mist (+10% cult, +1 extra herb growth/yr, 5% combat suppression)." },
  { tier: 2, name: "Jade Spirit Grotto",     cn: "碧玉洞天",     minRealm: 5, stones: 800,  starCores: 2, dilation: 1.8, gardenBonus: 1, cultBonus: 0.18, suppressPct: 0.09, blurb: "A miniature valley of jade springs (+18% cult, faster beasts & herbs, 9% combat suppression)." },
  { tier: 3, name: "Blessed Immortal Realm", cn: "福地灵界",     minRealm: 6, stones: 1400, starCores: 3, dilation: 2.3, gardenBonus: 2, cultBonus: 0.26, suppressPct: 0.14, blurb: "Mountains and clouds inside your dantian (+26% cult, +2 herb growth/yr, 14% combat suppression)." },
  { tier: 4, name: "Sovereign Inner World",  cn: "体内大千世界", minRealm: 7, stones: 2400, starCores: 5, dilation: 3.0, gardenBonus: 2, cultBonus: 0.36, suppressPct: 0.20, blurb: "A living cosmos with sun and moon (+36% cult, triple time dilation, 20% world-weight combat suppression)." },
];
export const GROTTO_BY_TIER = Object.fromEntries(GROTTO_STAGES.map(x => [x.tier, x]));

// 37. Grand Daoist Assembly Brackets (群仙大会)
export const ASSEMBLY_BRACKETS = [
  { key: "martial", name: "Martial Dao Arena",       cn: "演武擂台", blurb: "Step onto the cloud-stage for a 3-round tactical gauntlet against realm prodigies." },
  { key: "alchemy", name: "Alchemy & Crafting Trial",cn: "丹器大比", blurb: "Refine an immortal cauldron and array seal before the Grand Judges." },
  { key: "debate",  name: "Dao Debate Pavilion",     cn: "论道天梯", blurb: "Match Dao comprehension, Soul, and Dao Heart against ten-thousand-year elders." },
];
export const ASSEMBLY_BRACKET_BY_KEY = Object.fromEntries(ASSEMBLY_BRACKETS.map(x => [x.key, x]));

// 38. Sect Lineage Hall Tenets & Disciple Dispatches (道统传承·宗门秘殿)
export const LINEAGE_TENETS = [
  { key: "sword_hall",       name: "Sword-Sovereign Hall",     cn: "剑尊主殿", atkBonus: 0.08, cultBonus: 0.02, alchemyBonus: 0,    yearlyStones: 20, yearlyHerbs: 0,  yearlyArray: 0, blurb: "+8% attack for the Founder and martial sharpening for every disciple." },
  { key: "alchemy_pavilion", name: "Jade-Furnace Pavilion",    cn: "玉鼎丹阁", atkBonus: 0.00, cultBonus: 0.03, alchemyBonus: 0.08, yearlyStones: 30, yearlyHerbs: 8,  yearlyArray: 0, blurb: "+8% alchemy mastery plus yearly herb and stone dividends from your pill hall." },
  { key: "array_sanctum",    name: "Star-Array Sanctum",       cn: "星阵秘殿", atkBonus: 0.02, cultBonus: 0.04, alchemyBonus: 0,    yearlyStones: 25, yearlyHerbs: 0,  yearlyArray: 3, blurb: "+3 yearly Array Mastery and fortified mountain-gate wards." },
  { key: "bloodline_vault",  name: "Ancestral Bloodline Vault",cn: "血脉祖祠", atkBonus: 0.03, cultBonus: 0.08, alchemyBonus: 0,    yearlyStones: 20, yearlyHerbs: 3,  yearlyArray: 0, blurb: "+8% cultivation speed and accelerated bloodline tempering for your lineage." },
  { key: "mercenary_banner", name: "Roaming Banner Hall",      cn: "游侠义堂", atkBonus: 0.04, cultBonus: 0.02, alchemyBonus: 0,    yearlyStones: 65, yearlyHerbs: 4,  yearlyArray: 0, blurb: "+65 yearly Spirit Stones and richer spoils whenever disciples are dispatched." },
];
export const LINEAGE_TENET_BY_KEY = Object.fromEntries(LINEAGE_TENETS.map(x => [x.key, x]));

export const DISCIPLE_MISSIONS = [
  { key: "ruin_scout",    name: "Explore Ancient Ruins", cn: "探寻古迹", blurb: "Send a disciple to map forgotten caves for stones, insights, and rare Star-Cores." },
  { key: "herb_gather",   name: "Harvest Spirit Herbs",  cn: "采药寻灵", blurb: "Dispatch a disciple into misty valleys to gather Spirit Herbs and beast materials." },
  { key: "border_patrol", name: "Patrol Sect Borders",   cn: "巡山护道", blurb: "Quell local bandits, lower regional unrest, and raise regional sentiment." },
  { key: "intel_network", name: "Gather Realm Secrets",  cn: "刺探天机", blurb: "Scout rumors, Dao insight, and news of Starfall Craters across the realm." },
];
export const DISCIPLE_MISSION_BY_KEY = Object.fromEntries(DISCIPLE_MISSIONS.map(x => [x.key, x]));

// 39. Severing the Three Corpses (斩三尸)
export const CORPSE_SEALS = [
  { key: "avarice",  name: "Corpse of Avarice",  cn: "斩贪尸", minRealm: 6, soulGain: 12, cultBonus: 0.06, atkBonus: 0,    breakBonus: 0.02, blurb: "Sever mortal greed — +12 Soul, +6% cultivation speed, +2% breakthrough clarity." },
  { key: "wrath",    name: "Corpse of Wrath",    cn: "斩嗔尸", minRealm: 7, soulGain: 10, cultBonus: 0.02, atkBonus: 0.12, breakBonus: 0.03, blurb: "Subdue inner fury — +12% disciplined battle power, +10 Soul, +15 Dao Heart." },
  { key: "delusion", name: "Corpse of Delusion", cn: "斩痴尸", minRealm: 8, soulGain: 15, cultBonus: 0.05, atkBonus: 0.05, breakBonus: 0.10, blurb: "Shatter illusion — +10% breakthrough odds, +15 Soul, and permanent Heart-Demon resistance." },
];
export const CORPSE_BY_KEY = Object.fromEntries(CORPSE_SEALS.map(x => [x.key, x]));

// 40. Upper Nine Heavens Ascension Gate Layers (九天仙门)
export const ASCENSION_LAYERS = [
  { layer: 1, name: "Southern Heavenly Gate",      cn: "南天门",   powerMult: 1.05, blurb: "Celestial Armored Wardens test whether your mortal foundation can bear immortal pressure." },
  { layer: 2, name: "Star-River Tribulation Bridge",cn: "星河劫桥", powerMult: 1.18, blurb: "Ancient Star-Sovereign Phantoms judge your Dao, Bloodline, and Karma across the Milky River." },
  { layer: 3, name: "Empyrean Dao Throne",         cn: "九霄仙座", powerMult: 1.32, blurb: "The Final Heavenly Arbiter — prevail to tear the firmament and enter the Upper Immortal Hall." },
];

/* =================== Wave 7 Forbidden Arcana, Soul Avatars & Abyssal Expeditions =================== */
// 41. External Soul Avatar Archetypes & Posts (身外化身)
export const AVATAR_ARCHETYPES = [
  { key: "sword_shadow",  name: "Sword-Shadow Avatar",     cn: "剑影化身", element: "Metal", atkMult: 0.72, hpMult: 0.65, cultBonus: 0.08, blurb: "Forged from keen sword-intent — excels as a lethal tactical ally on the battlefield." },
  { key: "alchemy_vessel",name: "Alchemy-Vessel Avatar",   cn: "丹鼎化身", element: "Fire",  atkMult: 0.55, hpMult: 0.72, cultBonus: 0.10, blurb: "Attuned to pill-fires and spirit gardens — harvests herbs and refines pills each year." },
  { key: "void_scout",    name: "Void-Scout Avatar",       cn: "虚空巡化身", element: "Void",  atkMult: 0.62, hpMult: 0.60, cultBonus: 0.09, blurb: "Glides through folded space — uncovers stones, Dao Insight, and hidden Starfalls." },
  { key: "demon_warden",  name: "Demon-Suppression Avatar",cn: "镇魔化身", element: "Light", atkMult: 0.66, hpMult: 0.80, cultBonus: 0.07, blurb: "Radiates golden guardian light — shields your body and purges Heart-Demon Haze." },
];
export const AVATAR_BY_KEY = Object.fromEntries(AVATAR_ARCHETYPES.map(x => [x.key, x]));
export const AVATAR_POSTS = [
  { key: "cultivate", name: "Co-Cultivate Qi 共修灵气",  blurb: "Meditates in tandem, adding steady yearly Qi toward your next stage." },
  { key: "forage",    name: "Tend Furnace & Fields 司丹采药", blurb: "Gathers Spirit Herbs and refines bonus Qi Pills each year." },
  { key: "scout",     name: "Scout the Nine Heavens 巡天探秘", blurb: "Collects Spirit Stones, Dao Insight, and Nether-Essence on the road." },
  { key: "guard",     name: "Fight at Your Side 随行护道", blurb: "Deploys beside you as an active ally unit in tactical grid battles." },
];
export const AVATAR_POST_BY_KEY = Object.fromEntries(AVATAR_POSTS.map(x => [x.key, x]));

// 42. Spirit-Insect Swarm & Gu-Refining (灵虫宝匣)
export const SPIRIT_INSECTS = [
  { key: "gold_beetle",    name: "Gold-Devouring Beetles",    cn: "噬金虫", element: "Metal", role: "shred",   dmgMult: 0.58, shieldShred: 0.75, passiveDesc: "Shreds up to 75% of enemy battle shields.", blurb: "Legendary metal-eating swarm feared even by ancient elders." },
  { key: "frost_centipede",name: "Six-Winged Frost Centipede",cn: "六翼霜蜈", element: "Ice",   role: "chill",   dmgMult: 0.52, stunChance: 0.45,  passiveDesc: "Lashes foes with freezing venom (stun chance).", blurb: "Glacial winged centipedes that numb meridians on contact." },
  { key: "jade_bees",      name: "Jade-Cloud Spirit Bees",    cn: "碧云灵蜂", element: "Wood",  role: "honey",   dmgMult: 0.36, yearlyHerbs: 6,    passiveDesc: "Pollinate your Herb Garden and produce Immortal Honey each year.", blurb: "Golden-winged spirit bees prized by immortal alchemists." },
  { key: "blood_silkworm", name: "Blood-Silk Spirit Silkworm",cn: "血丝灵蚕", element: "Earth", role: "ward",    dmgMult: 0.35, mitigBonus: 0.05,  passiveDesc: "Spins spirit-silk armor (+5% mitigation & battle shield).", blurb: "Weaves translucent immortal silk stronger than cold iron." },
  { key: "void_moths",     name: "Void-Moth Swarm",           cn: "虚空灵蛾", element: "Void",  role: "evade",   dmgMult: 0.46, dodgeBonus: 0.05,  passiveDesc: "Shimmers through space (+5% battle dodge & agile void strike).", blurb: "Silver-dusted moths that drink stray spatial ripples." },
];
export const INSECT_BY_KEY = Object.fromEntries(SPIRIT_INSECTS.map(x => [x.key, x]));
export const INSECT_RANKS = ["Larval", "Awakened", "Mature", "Swarm-Lord", "Immortal Gu"];

// 43. Ancient Pill Formulas & Refining Cauldrons (上古丹方·丹鼎)
export const ANCIENT_PILL_FORMULAS = [
  { key: "nine_turn_soul",   name: "Nine-Turn Return-Soul Pill", cn: "九转还魂丹", minRealm: 4, minAlch: 40, herbs: 16, stones: 160, nether: 1, tox: 8,  effect: "soul_heal", blurb: "Restores full health, +10 Soul Sense, and purges 25 Heart-Demon Haze." },
  { key: "dragon_tiger_bone",name: "Dragon-Tiger Bone Elixir",   cn: "龙虎锻骨丹", minRealm: 3, minAlch: 30, herbs: 14, stones: 120, nether: 0, tox: 10, effect: "body_surge", blurb: "Tempests the bones — +12 Constitution and massive Body Cultivation surge." },
  { key: "star_marrow_long", name: "Star-Marrow Longevity Pill", cn: "星髓延寿丹", minRealm: 5, minAlch: 55, herbs: 20, stones: 240, nether: 1, tox: 6,  effect: "longevity", blurb: "Draws celestial marrow to add +14 years of lifespan (up to 3 times per life)." },
  { key: "clear_sky_lotus",  name: "Clear-Sky Heart-Lotus Pill", cn: "澄空心莲丹", minRealm: 4, minAlch: 42, herbs: 14, stones: 150, nether: 0, tox: 2,  effect: "clear_haze", blurb: "Washes away 40 Heart-Demon Haze, −20 Pill Toxicity, and +14 Dao Heart." },
  { key: "void_breaking_dao",name: "Void-Breaking Dao Pill",     cn: "破虚悟道丹", minRealm: 6, minAlch: 65, herbs: 22, stones: 300, nether: 2, tox: 10, effect: "dao_surge", blurb: "+35 Dao Insight, +8% next breakthrough fortune, and deep Qi surge." },
  { key: "bloodline_elixir", name: "Ancestral Bloodline Elixir", cn: "太古血脉丹", minRealm: 4, minAlch: 48, herbs: 18, stones: 200, nether: 1, tox: 8,  effect: "bloodline", blurb: "Awakens a dormant bloodline or surges Bloodline Purity by +22%." },
];
export const ANCIENT_FORMULA_BY_KEY = Object.fromEntries(ANCIENT_PILL_FORMULAS.map(x => [x.key, x]));

export const CAULDRON_TIERS = [
  { tier: 1, name: "Bronze Spirit Tripod",      cn: "青铜灵鼎", stones: 180, alchBonus: 0.08, toxReduce: 0.12, patternChance: 0.15, blurb: "+8% ancient pill success, −12% toxicity, 15% Heaven-Patterned Pill chance." },
  { tier: 2, name: "Earth-Fire Jade Cauldron",  cn: "地火玉鼎", stones: 520, alchBonus: 0.16, toxReduce: 0.25, patternChance: 0.30, blurb: "+16% ancient pill success, −25% toxicity, 30% Heaven-Patterned Pill chance." },
  { tier: 3, name: "Nine-Dragon Immortal Tripod",cn: "九龙仙鼎", stones: 1200, alchBonus: 0.25, toxReduce: 0.40, patternChance: 0.50, blurb: "+25% ancient pill success, −40% toxicity, 50% Heaven-Patterned Pill chance." },
];
export const CAULDRON_BY_TIER = Object.fromEntries(CAULDRON_TIERS.map(x => [x.tier, x]));

// 44. Weapon Intent & Dao Weapon Resonance (剑意通神)
export const WEAPON_INTENT_TIERS = [
  { tier: 0, name: "Unawakened Edge",       cn: "未悟器意", exp: 0,   pierce: 0,    crit: 0,    execBonus: 0 },
  { tier: 1, name: "Initial Edge",          cn: "初窥剑意", exp: 25,  pierce: 0.05, crit: 0.03, execBonus: 0.08 },
  { tier: 2, name: "Heart-Blade Unity",     cn: "心剑合一", exp: 65,  pierce: 0.11, crit: 0.06, execBonus: 0.16 },
  { tier: 3, name: "Heaven-Man Resonance",  cn: "天人合一", exp: 125, pierce: 0.18, crit: 0.10, execBonus: 0.25 },
  { tier: 4, name: "Myriad-Weapon Sovereign",cn: "万器至尊", exp: 210, pierce: 0.26, crit: 0.14, execBonus: 0.35 },
];
export function weaponIntentTierOf(exp = 0) {
  let out = WEAPON_INTENT_TIERS[0];
  for (const t of WEAPON_INTENT_TIERS) if (exp >= t.exp) out = t;
  return out;
}

// 45. Mystery Relics for Appraisal (奇珍鉴宝)
export const MYSTERY_RELICS = [
  { key: "cracked_embryo", name: "Cracked Stone Embryo", cn: "残纹石胎", cost: 85,  tier: 1, blurb: "A heavy river-stone hiding faint spirit ripples inside its crust." },
  { key: "sealed_casket",  name: "Sealed Jade Casket",   cn: "封灵古匣", cost: 185, tier: 2, blurb: "An ancient lacquer-and-jade box bound by faded formation talismans." },
  { key: "sunken_tablet",  name: "Sunken Star-Iron Stele",cn: "沉渊星碑", cost: 340, tier: 3, blurb: "Dredged from an abyssal trench — hums with forgotten immortal resonance." },
];
export const MYSTERY_RELIC_BY_KEY = Object.fromEntries(MYSTERY_RELICS.map(x => [x.key, x]));

// 46. Forbidden Taboo Arts (禁忌秘术)
export const FORBIDDEN_ARTS = [
  { key: "blood_escape",    name: "Blood-Escape Shadow Art",   cn: "血遁秘术", minRealm: 3, kind: "escape",  lifeCost: 2, hazeCost: 10, dmgMult: 0,    blurb: "Burn 2 years of lifespan to tear through any blockade and flee with certainty." },
  { key: "burn_lifespan",   name: "Burning-Lifespan Fury",     cn: "燃寿秘法", minRealm: 4, kind: "buff",    lifeCost: 3, hazeCost: 14, dmgMult: 0.45, blurb: "Burn 3 years of lifespan for +45% attack and +40% shield for 3 turns." },
  { key: "soul_devour",     name: "Soul-Devouring Gaze",       cn: "噬魂魔瞳", minRealm: 5, kind: "drain",   lifeCost: 2, hazeCost: 18, dmgMult: 1.55, blurb: "Tear a foe's spirit directly (1.55× strike, restores 45% of damage as HP; +18 Haze)." },
  { key: "nether_shift",    name: "Nine-Nether Corpse Shift",  cn: "九幽移尸术", minRealm: 5, kind: "aegis",   lifeCost: 3, hazeCost: 15, dmgMult: 0,    blurb: "Wrap yourself in nether armor (+70% maxHP shield & cleanse debuffs; −3 yrs lifespan)." },
  { key: "heaven_sever",    name: "Heaven-Severing Taboo Slash",cn: "断天禁忌斩", minRealm: 6, kind: "nuke",    lifeCost: 5, hazeCost: 22, dmgMult: 2.35, blurb: "Unleash a devastating 2.35× void-piercing strike at the price of 5 years of life & +22 Haze." },
];
export const FORBIDDEN_ART_BY_KEY = Object.fromEntries(FORBIDDEN_ARTS.map(x => [x.key, x]));

// 47. Abyssal Chasm Nine-Nether Floors (幽冥深渊·九层)
export const ABYSSAL_FLOORS = [
  { depth: 1, name: "Misty Bone-Threshold",    cn: "白骨雾口", minRealm: 3, powerMult: 0.92, netherGain: 1, stones: 90,  boss: "Bone-Lantern Warden" },
  { depth: 2, name: "Weeping Yin-River",       cn: "泣阴幽河", minRealm: 4, powerMult: 1.00, netherGain: 1, stones: 130, boss: "Yin-Tide Ferryman" },
  { depth: 3, name: "Cinder-Ash Catacombs",    cn: "灰烬古冢", minRealm: 4, powerMult: 1.08, netherGain: 2, stones: 170, boss: "Ashen Corpse General" },
  { depth: 4, name: "Shattered-Soul Bridge",   cn: "碎魂断桥", minRealm: 5, powerMult: 1.16, netherGain: 2, stones: 220, boss: "Seven-Sorrow Specter" },
  { depth: 5, name: "Blood-Iron Forge Pit",    cn: "血铁炼坑", minRealm: 5, powerMult: 1.24, netherGain: 3, stones: 280, boss: "Abyssal Forge-Fiend" },
  { depth: 6, name: "Frozen Nether-Sea",       cn: "玄冰冥海", minRealm: 6, powerMult: 1.32, netherGain: 3, stones: 350, boss: "Frost-Abyss Leviathan" },
  { depth: 7, name: "Fallen Immortal Ossuary", cn: "陨仙骨殿", minRealm: 7, powerMult: 1.40, netherGain: 4, stones: 440, boss: "Fallen Dao Remnant" },
  { depth: 8, name: "Void-Maw Sanctum",        cn: "虚噬魔坛", minRealm: 8, powerMult: 1.50, netherGain: 5, stones: 560, boss: "Devouring Void Monarch" },
  { depth: 9, name: "Throne of Nine Nethers",  cn: "九幽冥座", minRealm: 8, powerMult: 1.62, netherGain: 6, stones: 750, boss: "Sovereign of the Nine Nethers" },
];
export const ABYSSAL_FLOOR_BY_DEPTH = Object.fromEntries(ABYSSAL_FLOORS.map(x => [x.depth, x]));

// 48. Immortal Talisman Scrolls (神符刻录)
export const IMMORTAL_TALISMANS = [
  { key: "sword_rain",   name: "Grand Sword-Rain Talisman",  cn: "万剑神符", minSkill: 20, herbs: 8,  stones: 75,  kind: "aoe",      element: "Metal",     dmg: 1.15, blurb: "Calls down a 3×3 storm of golden flying swords across the grid." },
  { key: "spatial_blink",name: "Spatial Blink Talisman",     cn: "缩地神符", minSkill: 25, herbs: 6,  stones: 80,  kind: "teleport", element: "Void",      dmg: 0,    blurb: "Instantly blink to any open tile on the tactical battlefield." },
  { key: "thunder_seal", name: "Nine-Heavens Thunder Seal",  cn: "九霄神雷符", minSkill: 35, herbs: 10, stones: 110, kind: "strike",   element: "Lightning", dmg: 1.50, stun: 2, blurb: "Calls down a pillar of celestial thunder (1.5× damage + stun)." },
  { key: "golden_aegis", name: "Golden-Body Aegis Talisman", cn: "金刚护体符", minSkill: 15, herbs: 7,  stones: 70,  kind: "aegis",    element: "Light",     shield: 0.75, blurb: "Grants a massive +75% maxHP golden barrier and cleanses debuffs." },
];
export const IMMORTAL_TALISMAN_BY_KEY = Object.fromEntries(IMMORTAL_TALISMANS.map(x => [x.key, x]));

/* =========================================================================
 * BIRTH SYSTEM OVERHAUL (先天气运 · 命格 · 生辰星宿 · 异象命印 · 出身根基 · 天生共鸣)
 * Wires random birth deeply into cultivation, combat, alchemy, arrays,
 * forging, flames, market, sects, clans, bloodlines, beasts, insects,
 * grottoes, vows, abyss, starfalls, minigames, reincarnation & heirs.
 * ========================================================================= */

export const DESTINY_TIERS = {
  mortal:   { key: "mortal",   label: "Mortal",   cn: "凡品", score: 8 },
  earth:    { key: "earth",    label: "Earth",    cn: "地品", score: 18 },
  heaven:   { key: "heaven",   label: "Heaven",   cn: "天品", score: 34 },
  immortal: { key: "immortal", label: "Immortal", cn: "仙品", score: 54 },
  karmic:   { key: "karmic",   label: "Karmic",   cn: "劫命", score: 26 },
};

// 24 Innate Destinies (先天气运) — rolled 2-3 per birth (weighted by rarity + origin bias + favor)
export const BIRTH_DESTINIES = [
  { key: "sword_embryo", name: "Sword-Heart Embryo", cn: "剑心胚胎", tier: "heaven", weight: 16, heritable: true,
    tags: ["martial", "blade", "metal"], daoBias: ["sword"],
    startGrant: { weaponIntent: 12, weaponStyle: "sword" },
    effects: { weaponIntentBonus: 0.18, critBonus: 0.05, atkBonus: 0.05 },
    blurb: "Born humming with killing intent: +18% Weapon Intent growth, +5% crit & attack, starts with Sword Intent, drawn to the Dao of the Sword." },
  { key: "pill_tongue", name: "Immortal Pill-Tongue", cn: "丹道灵舌", tier: "earth", weight: 28, heritable: true,
    tags: ["alchemy", "scholar", "wood", "fire"],
    startGrant: { alchemySkill: 8, herbs: 4 },
    effects: { alchemyBonus: 0.10, toxMult: 0.80, gardenBonus: 0.10 },
    blurb: "Can taste the purity of spirit herbs at birth: +10% alchemy precision, −20% pill toxicity, +8 starting Alchemy skill & +4 herbs." },
  { key: "array_eyes", name: "Bagua Star-Eyes", cn: "八卦阵瞳", tier: "earth", weight: 26, heritable: true,
    tags: ["scholar", "array", "void"], daoBias: ["space"],
    startGrant: { arraySkill: 10 },
    effects: { arrayBonus: 0.16, breakBonus: 0.03, appraisalBonus: 0.08 },
    blurb: "Perceives hidden ley-lines and formations: +10 starting Array Mastery, +16% array training & ruin disarming, +3% breakthrough steadiness." },
  { key: "dragon_vein_child", name: "Dragon-Vein Child", cn: "龙脉之子", tier: "heaven", weight: 15, heritable: true,
    tags: ["clan", "noble", "earth"],
    startGrant: { clanStanding: 14 },
    effects: { veinCultBonus: 0.10, clanStandBonus: 0.16, bloodlineTemperBonus: 0.12 },
    blurb: "Beloved by the earth's spirit veins: +10% cultivation atop Verdant/Dragon veins, +16% clan standing gains, +12% bloodline tempering." },
  { key: "beast_whisperer", name: "Spirit-Beast Whisperer", cn: "通灵兽语", tier: "mortal", weight: 40, heritable: true,
    tags: ["wild", "hunter", "nomad", "wood"],
    startGrant: { herbs: 3 },
    effects: { beastTameBonus: 0.18, beastPowerBonus: 0.10 },
    blurb: "Wild beasts bow before your voice: +18% beast taming & bond growth, +10% spirit beast combat power." },
  { key: "gilded_abacus", name: "Gilded Abacus Fate", cn: "聚宝金算", tier: "mortal", weight: 42, heritable: false,
    tags: ["merchant", "social"],
    startGrant: { stones: 35 },
    effects: { marketDisc: 0.10, lootBonus: 0.14 },
    blurb: "Coin finds its way to your sleeve: −10% market prices, +14% caravan & trade profit, +35 starting spirit stones." },
  { key: "flame_kissed", name: "Ember-Born Soul", cn: "火灵之子", tier: "earth", weight: 24, heritable: true,
    tags: ["alchemy", "forge", "fire"], daoBias: ["flame"],
    startGrant: { discoverFlame: "earth_core" },
    effects: { flameBonus: 0.14, forgeBonus: 0.09, alchemyBonus: 0.05 },
    blurb: "Spirit flames answer your breath: +14% Heavenly Flame taming, +9% artifact forging, +5% alchemy, begins with a clue to Earth-Core Flame." },
  { key: "starfall_child", name: "Starfall-Touched", cn: "星陨遗子", tier: "heaven", weight: 14, heritable: true,
    tags: ["celestial", "void", "scholar"], daoBias: ["space", "void", "time"],
    startGrant: { starCores: 1 },
    effects: { appraisalBonus: 0.14, natalAmp: 0.50, forgeBonus: 0.06 },
    blurb: "Born beneath a falling star: begins with 1 Star-Core, +14% relic appraisal & Starfall fortune, +50% stronger Natal Constellation resonance." },
  { key: "crimson_karma", name: "Karmic Blood-Star", cn: "血煞孤星", tier: "karmic", weight: 22, heritable: false,
    tags: ["demon", "martial", "dark"], daoBias: ["slaughter", "devour"],
    startGrant: { karma: -15 },
    effects: { atkBonus: 0.11, critBonus: 0.05, tribSoften: -0.06, lootBonus: 0.10 },
    blurb: "Marked by a scarlet war-star: +11% combat attack, +5% crit, +10% battle spoils — but −15 starting karma and +6% harsher Heavenly Tribulations." },
  { key: "solitary_star", name: "Lonely Heaven-Star", cn: "天孤命格", tier: "karmic", weight: 24, heritable: false,
    tags: ["hermit", "temple", "void"], daoBias: ["void", "dream"],
    startGrant: { daoHeart: 8 },
    effects: { solitaryCultBonus: 0.14, breakBonus: 0.03, socialBonus: -0.15 },
    blurb: "Fated to walk alone: +14% cultivation while unmarried or rogue, +8 starting Dao Heart & +3% breakthroughs, but −15% social warmth." },
  { key: "iron_will", name: "Unbreakable Dao-Bone", cn: "道骨铮铮", tier: "earth", weight: 30, heritable: true,
    tags: ["martial", "temple", "slave", "body"],
    startGrant: { daoHeart: 10 },
    effects: { bodyTemperBonus: 0.10, hazeMult: 0.75, mitigBonus: 0.04 },
    blurb: "Bones forged like cold iron: +10 starting Dao Heart, +10% body tempering, −25% Heart-Demon Haze gain, +4% battle mitigation." },
  { key: "insect_sage", name: "Gu-Whisperer's Mark", cn: "百虫灵印", tier: "earth", weight: 22, heritable: true,
    tags: ["wild", "alchemy", "wood", "demon"],
    startGrant: { herbs: 4 },
    effects: { gardenBonus: 0.12, appraisalBonus: 0.10, insectBonus: 0.25 },
    blurb: "Attuned to ancient spirit-insects: +25% Spirit-Insect growth & yields, +12% herb garden yield, +10% relic appraisal." },
  { key: "ancient_reincarnator", name: "Old Monster Reborn", cn: "大能转世", tier: "immortal", weight: 7, heritable: false,
    tags: ["celestial", "hermit", "reborn"], daoBias: ["time", "karma"],
    startGrant: { daoHeart: 14 },
    effects: { cultBonus: 0.12, daoInsightBonus: 0.16, breakBonus: 0.05 },
    blurb: "Fragments of a ten-thousand-year sage linger in your spirit sea: +12% cultivation, +16% Dao insight, +5% breakthrough odds, +14 Dao Heart." },
  { key: "heaven_jealousy", name: "Heaven-Defying Anomaly", cn: "天妒英才", tier: "karmic", weight: 16, heritable: false,
    tags: ["celestial", "demon", "reborn"],
    startGrant: {},
    effects: { cultBonus: 0.16, daoInsightBonus: 0.14, tribSoften: -0.12 },
    blurb: "Too dazzling for the heavens to tolerate: +16% cultivation speed & +14% Dao insight — but Heavenly Tribulations strike 12% harder." },
  { key: "silver_tongue", name: "Silver-Tongued Scholar", cn: "妙语连珠", tier: "mortal", weight: 42, heritable: false,
    tags: ["scholar", "merchant", "noble", "social"],
    startGrant: { reputation: 6 },
    effects: { socialBonus: 0.18, fameBonus: 0.14, sectJoinBonus: 0.08 },
    blurb: "Words like falling jade: +18% social resonance, +14% fame gains, +8% sect admission & diplomacy favor." },
  { key: "vagabond_steps", name: "Wind-Chasing Nomad", cn: "逐风浪客", tier: "mortal", weight: 40, heritable: false,
    tags: ["nomad", "corsair", "beggar", "wild"],
    startGrant: { movementArt: "windstep" },
    effects: { travelBonus: 0.18, dodgeBonus: 0.04, lootBonus: 0.08 },
    blurb: "Born for ten thousand li of road: starts with Wind-Treading Step, +18% travel swiftness, +4% battle dodge, +8% road & caravan spoils." },
  { key: "bloodline_atavism", name: "Ancestral Atavism", cn: "返祖圣血", tier: "immortal", weight: 8, heritable: true,
    tags: ["noble", "clan", "body"],
    startGrant: { awakenBloodline: true },
    effects: { bloodlineTemperBonus: 0.18, hpBonus: 0.08, clanStandBonus: 0.12 },
    blurb: "Dormant sovereign blood sleeps in your cradle: awakens a matching Primordial Bloodline at Age 6, +18% bloodline tempering, +8% battle stamina." },
  { key: "jade_meridians", name: "Nine-Aperture Jade Meridians", cn: "九窍玉脉", tier: "heaven", weight: 15, heritable: true,
    tags: ["sect", "celestial", "water"],
    startGrant: { pills: 1 },
    effects: { cultBonus: 0.11, qiPoolBonus: 0.14, toxMult: 0.85 },
    blurb: "Luminous, unblocked meridians: +11% cultivation speed, +14% combat Qi pool, −15% pill toxicity, starts with 1 Qi-Gathering Pill." },
  { key: "ghost_eyes", name: "Nether-Seeing Eyes", cn: "阴司灵目", tier: "earth", weight: 24, heritable: true,
    tags: ["demon", "dark", "corsair"], daoBias: ["devour", "void"],
    startGrant: {},
    effects: { abyssBonus: 0.20, appraisalBonus: 0.12, vsDemon: 0.10 },
    blurb: "Glimpse ghosts and buried relics through stone: +20% Abyssal Chasm spoils, +12% relic appraisal, +10% damage against demons & fiends." },
  { key: "vow_keeper", name: "Heaven-Witnessed Soul", cn: "天道誓魂", tier: "earth", weight: 26, heritable: false,
    tags: ["temple", "sect", "righteous"], daoBias: ["karma"],
    startGrant: { daoHeart: 8, karma: 10 },
    effects: { vowPotency: 0.25, breakBonus: 0.04, tribSoften: 0.06 },
    blurb: "The Heavenly Dao hears your oaths clearly: +25% Heavenly Vow bonuses, +4% breakthroughs, −6% tribulation fury, +8 Dao Heart." },
  { key: "sect_prodigy", name: "Sect-Courted Prodigy", cn: "宗门奇才", tier: "earth", weight: 28, heritable: false,
    tags: ["sect", "noble", "scholar"],
    startGrant: { recommendToken: true },
    effects: { sectJoinBonus: 0.16, sectContribBonus: 0.15, fameBonus: 0.08 },
    blurb: "Recruiters whisper your name early: starts with a Jade Recommendation Token, +16% sect admission odds, +15% sect contribution gains." },
  { key: "grotto_embryo", name: "Mustard-Seed Dantian", cn: "芥子丹田", tier: "heaven", weight: 14, heritable: true,
    tags: ["hermit", "wood", "void"], daoBias: ["space", "vitality"],
    startGrant: { herbs: 3 },
    effects: { cultBonus: 0.08, grottoDisc: 0.20, gardenBonus: 0.18 },
    blurb: "A dantian vast as a hidden valley: +8% cultivation, −20% Abode & Pocket Grotto upgrade costs, +18% Spirit Medicine Garden yields." },
  { key: "grit_of_dust", name: "Grass-Roots Resilience", cn: "草芥不屈", tier: "mortal", weight: 44, heritable: false,
    tags: ["peasant", "slave", "beggar", "body"],
    startGrant: { daoHeart: 5 },
    effects: { bodyTemperBonus: 0.14, hpBonus: 0.10, deathSaveBonus: 0.08 },
    blurb: "Trodden beneath boots yet never broken: +14% body tempering, +10% battle stamina, +8% grit against lethal blows." },
  { key: "imperial_mandate", name: "Purple-Tenuity Mandate", cn: "紫微帝命", tier: "immortal", weight: 6, heritable: true,
    tags: ["noble", "clan", "social", "celestial"], daoBias: ["karma", "sword"],
    startGrant: { clanStanding: 22, reputation: 12 },
    effects: { fameBonus: 0.18, clanStandBonus: 0.20, breakBonus: 0.05, allyBonus: 0.10 },
    blurb: "Born under the Imperial Pole Star: +22 starting clan standing, +20% clan standing & +18% fame gains, +5% breakthroughs, stronger allies." },
];
export const DESTINY_BY_KEY = Object.fromEntries(BIRTH_DESTINIES.map(d => [d.key, d]));

// Background Origin Profiles (1-to-1 with BACKGROUNDS) — wires every origin into world, skills, gear & passives
export const BACKGROUND_PROFILES = {
  slave: {
    biome: "azuredomain", locTypes: ["city", "town"], karma: 0, daoHeart: 6,
    skills: {}, resources: {},
    passive: { bodyTemperBonus: 0.08, mitigBonus: 0.04, deathSaveBonus: 0.05 },
    destinyBias: ["slave", "body", "martial"],
    originSummary: "Hardened in chains: +8% body tempering, +4% battle mitigation, +5% survival grit, +6 Dao Heart.",
  },
  beggar: {
    biome: "azuredomain", locTypes: ["city", "town"], karma: -2, daoHeart: 5,
    skills: {}, resources: {},
    passive: { dodgeBonus: 0.04, lootBonus: 0.10, travelBonus: 0.08 },
    destinyBias: ["beggar", "wild", "social"],
    originSummary: "Street-sharp survivor: +4% battle dodge, +10% finds & spoils, +8% road swiftness.",
  },
  peasant: {
    biome: "azuredomain", locTypes: ["village"], karma: 4, daoHeart: 2,
    skills: {}, resources: { herbs: 2 },
    passive: { gardenBonus: 0.14, bodyTemperBonus: 0.06, hpBonus: 0.05 },
    destinyBias: ["peasant", "wood", "body"],
    originSummary: "Child of the good earth: +14% herb & garden yields, +6% body tempering, +5% battle stamina.",
  },
  hunter: {
    biome: "cloudmarsh", locTypes: ["village", "outpost", "wild"], karma: 0, daoHeart: 3,
    skills: { weaponIntent: 5, weaponStyle: "blade" }, resources: { herbs: 2, artifact: "bronze_saber" },
    passive: { beastTameBonus: 0.12, lootBonus: 0.10, critBonus: 0.03 },
    destinyBias: ["hunter", "wild", "martial"],
    originSummary: "Mountain tracker: starts with Bronze Ringed Saber, +12% beast taming, +10% hunt spoils, +3% crit.",
  },
  merchant: {
    biome: "azuredomain", locTypes: ["city", "town"], karma: 2, daoHeart: 0,
    skills: {}, resources: { artifact: "copper_ring" },
    passive: { marketDisc: 0.08, lootBonus: 0.08, socialBonus: 0.06 },
    destinyBias: ["merchant", "social"],
    originSummary: "Raised on ledgers & caravans: starts with Plain Copper Ring, −8% market prices, +8% trade profits, +6% social charm.",
  },
  martial: {
    biome: "azuredomain", locTypes: ["town", "city", "outpost"], karma: 2, daoHeart: 5,
    skills: { weaponIntent: 10, weaponStyle: "blade" }, resources: { technique: "five_beasts" },
    passive: { bodyTemperBonus: 0.12, atkBonus: 0.05, weaponIntentBonus: 0.10 },
    destinyBias: ["martial", "body", "blade"],
    originSummary: "Martial clan drill: starts with Five Beasts Body Sutra & Weapon Intent, +12% body tempering, +5% attack.",
  },
  scholar: {
    biome: "azuredomain", locTypes: ["city", "academy", "town"], karma: 6, daoHeart: 4,
    skills: { arraySkill: 8 }, resources: { artifact: "jade_pin" },
    passive: { daoInsightBonus: 0.10, arrayBonus: 0.10, sectJoinBonus: 0.06 },
    destinyBias: ["scholar", "array", "social"],
    originSummary: "Ink & classics: starts with Jade Hairpin & +8 Array Mastery, +10% Dao insight & array growth.",
  },
  sect: {
    biome: "azuredomain", locTypes: ["sect", "town"], karma: 5, daoHeart: 4,
    skills: {}, resources: { pills: 1, artifact: "cloth_robe", recommendToken: true },
    passive: { sectJoinBonus: 0.14, sectContribBonus: 0.12, cultBonus: 0.04 },
    destinyBias: ["sect", "celestial", "righteous"],
    originSummary: "Cradled inside a mountain gate: starts with Qi Pill, Cloth Robe & Sect Recommendation, +14% admission & +12% contribution.",
  },
  noble: {
    biome: "azuredomain", locTypes: ["city"], karma: 4, daoHeart: 3,
    skills: {}, resources: { breakthroughPills: 1, artifact: "iron_sword" },
    passive: { clanStandBonus: 0.14, fameBonus: 0.10, bloodlineTemperBonus: 0.08 },
    destinyBias: ["noble", "clan", "sect"],
    originSummary: "Ancient house privilege: starts with Foundation Pill, Iron Sword & strong Clan Hall, +14% clan standing & +10% fame.",
  },
  royal: {
    biome: "azuredomain", locTypes: ["city"], karma: 6, daoHeart: 4,
    skills: {}, resources: { breakthroughPills: 1, pills: 1, artifact: "jade_pin" },
    passive: { clanStandBonus: 0.18, fameBonus: 0.14, bloodlineTemperBonus: 0.12 },
    destinyBias: ["noble", "clan", "celestial"],
    originSummary: "Imperial bloodline: starts with Jade-Tile Clan Hall, pills & Dragon-Jade heirloom, +18% clan standing & +14% fame.",
  },
  imperial_heir: {
    biome: "azuredomain", locTypes: ["city"], karma: 12, daoHeart: 8,
    skills: { weaponIntent: 8, weaponStyle: "sword" },
    resources: { breakthroughPills: 2, pills: 3, healingPills: 2, herbs: 12, artifact: "azure_sword", movementArt: "cloudstride", technique: "azure_cloud" },
    passive: { clanStandBonus: 0.25, fameBonus: 0.22, bloodlineTemperBonus: 0.20, socialBonus: 0.12, cultBonus: 0.06 },
    destinyBias: ["noble", "clan", "celestial"],
    originSummary: "Crown Heir of the Sovereign Dynasty Clan, raised in the Immortal Dynasty Citadel. Inherits awakened Azure Dragon Blood and the dynasty's sovereign canon.",
  },
  demon: {
    biome: "demonwastes", locTypes: ["sect", "outpost", "town"], karma: -24, daoHeart: 4,
    skills: { weaponIntent: 6, weaponStyle: "blade" }, resources: { technique: "blood_refine", artifact: "talisman", talismans: { shock: 1 } },
    passive: { atkBonus: 0.08, abyssBonus: 0.12, cultBonus: 0.05, tribSoften: -0.04 },
    destinyBias: ["demon", "dark", "martial"],
    originSummary: "Devil-path scion: starts in the Demon Wastes with Blood Refining Manual, +8% attack, +12% abyssal spoils, −24 karma.",
  },
  hermit: {
    biome: "frostpeaks", locTypes: ["sanctum", "ruin", "village"], karma: 6, daoHeart: 10,
    skills: { arraySkill: 6, alchemySkill: 5 }, resources: { herbs: 5 },
    passive: { daoInsightBonus: 0.12, cultBonus: 0.06, grottoDisc: 0.10 },
    destinyBias: ["hermit", "celestial", "scholar"],
    originSummary: "Raised by a hidden sage: +10 Dao Heart, +6 Array & +5 Alchemy, +12% Dao insight & +6% cultivation.",
  },
  fallen: {
    biome: "cloudmarsh", locTypes: ["town", "village"], karma: 0, daoHeart: 6,
    skills: { weaponIntent: 6, weaponStyle: "sword" }, resources: { artifact: "iron_sword" },
    passive: { clanStandBonus: 0.16, critBonus: 0.04, weaponIntentBonus: 0.08 },
    destinyBias: ["clan", "martial", "blade"],
    originSummary: "Heir to a ruined name: carries an ancestral blade, +16% clan restoration standing, +4% crit & +8% Weapon Intent.",
  },
  corsair: {
    biome: "cloudmarsh", locTypes: ["frontier", "outpost", "town"], karma: -12, daoHeart: 4,
    skills: { weaponIntent: 8, weaponStyle: "blade" }, resources: { artifact: "bronze_saber" },
    passive: { lootBonus: 0.14, dodgeBonus: 0.04, atkBonus: 0.04 },
    destinyBias: ["corsair", "wild", "martial"],
    originSummary: "Sea-reaver upbringing: starts with Bronze Ringed Saber, +14% plunder & caravan spoils, +4% dodge & attack.",
  },
  temple: {
    biome: "frostpeaks", locTypes: ["sanctum", "village", "sect"], karma: 20, daoHeart: 12,
    skills: {}, resources: {},
    passive: { hazeMult: 0.78, tribSoften: 0.08, daoInsightBonus: 0.06 },
    destinyBias: ["temple", "righteous", "body"],
    originSummary: "Raised on mountain sutras: +20 Karma & +12 Dao Heart, −22% Heart-Demon Haze, −8% tribulation fury & +6% Dao insight.",
  },
  physician: {
    biome: "cloudmarsh", locTypes: ["town", "village"], karma: 10, daoHeart: 3,
    skills: { alchemySkill: 10 }, resources: { herbs: 6, healingPills: 1 },
    passive: { alchemyBonus: 0.08, toxMult: 0.86, gardenBonus: 0.10 },
    destinyBias: ["alchemy", "scholar", "wood"],
    originSummary: "Apothecary cradle: +10 Alchemy skill, +6 herbs & Healing Pill, +8% alchemy precision, −14% pill toxicity.",
  },
  nomad: {
    biome: "starfall", locTypes: ["frontier", "outpost", "wild"], karma: 0, daoHeart: 4,
    skills: {}, resources: { movementArt: "windstep" },
    passive: { travelBonus: 0.16, beastTameBonus: 0.14, hpBonus: 0.06 },
    destinyBias: ["nomad", "wild", "body"],
    originSummary: "Steppe rider: starts on the Frontier with Wind-Treading Step, +16% travel speed, +14% beast taming, +6% battle stamina.",
  },
};

// Birth Omen Imprints (parallel 1-to-1 with BIRTH_OMENS[0..19]) — lasting lifelong imprints!
export const BIRTH_OMEN_IMPRINTS = [
  { key: "plum_winter",    name: "Winter-Plum Grace",    cn: "寒梅暗香", auspice: 1,  effects: { alchemyBonus: 0.04, socialBonus: 0.08 }, desc: "+4% alchemy grace & +8% social warmth." },
  { key: "silent_birth",   name: "Still-Water Mind",     cn: "止水灵心", auspice: 1,  effects: { daoInsightBonus: 0.07, hazeMult: 0.90 }, startDaoHeart: 6, desc: "+6 starting Dao Heart, +7% Dao insight, −10% haze." },
  { key: "white_crane",    name: "Eastward Crane",       cn: "白鹤东飞", auspice: 1,  effects: { travelBonus: 0.10, dodgeBonus: 0.04 }, desc: "+10% travel speed & +4% battle dodge." },
  { key: "clear_lightning",name: "Sky-Split Spark",      cn: "晴空惊雷", auspice: 2,  effects: { tribSoften: 0.08, critBonus: 0.04 }, daoBias: ["thunder"], desc: "−8% Heavenly Tribulation fury & +4% battle crit." },
  { key: "star_out_place", name: "Uncharted Star",       cn: "异星偏位", auspice: 0,  effects: { appraisalBonus: 0.10, breakBonus: 0.04 }, daoBias: ["space"], desc: "+10% relic appraisal & Starfall luck, +4% breakthrough odds." },
  { key: "blood_moon",     name: "Blood-Moon Mark",      cn: "血月降世", auspice: -1, effects: { atkBonus: 0.07, critBonus: 0.04, hazeMult: 1.12 }, startKarma: -8, daoBias: ["slaughter"], desc: "+7% attack & +4% crit, but −8 starting karma & +12% haze." },
  { key: "unnoticed",      name: "Unwatched Mortal",     cn: "天道未察", auspice: 0,  effects: { tribSoften: 0.10, bodyTemperBonus: 0.06 }, desc: "The heavens overlook you: −10% tribulation fury & +6% body tempering." },
  { key: "sweet_spring",   name: "Spirit-Spring Blessing",cn: "甘泉涌瑞", auspice: 1, effects: { gardenBonus: 0.12, cultBonus: 0.04 }, desc: "+12% herb garden yield & +4% cultivation speed." },
  { key: "hundred_crows",  name: "Crow-Omen Sight",      cn: "百鸦聚煞", auspice: -1, effects: { abyssBonus: 0.12, appraisalBonus: 0.08, socialBonus: -0.08 }, desc: "+12% abyssal spoils & +8% relic sight, −8% social warmth." },
  { key: "old_turtle",     name: "Longevity Tortoise",   cn: "灵龟献寿", auspice: 2,  effects: { lifespanBonus: 14, mitigBonus: 0.04 }, desc: "+14 years innate lifespan & +4% battle mitigation." },
  { key: "valley_bloom",   name: "Ephemeral Bloom",      cn: "百花同绽", auspice: 1,  effects: { alchemyBonus: 0.06, daoInsightBonus: 0.06 }, daoBias: ["vitality"], desc: "+6% alchemy precision & +6% Dao insight." },
  { key: "two_serpent",    name: "Twin-Fang Ward",       cn: "双头灵蛇", auspice: -1, effects: { critBonus: 0.05, toxMult: 0.85 }, startKarma: -5, desc: "+5% battle crit & −15% pill toxicity, −5 starting karma." },
  { key: "nine_cranes",    name: "Nine-Crane Vigil",     cn: "九鹤守屋", auspice: 2,  effects: { breakBonus: 0.05, lifespanBonus: 8 }, desc: "+5% breakthrough odds & +8 years innate lifespan." },
  { key: "wine_well",      name: "Immortal Vintage",     cn: "井涌琼浆", auspice: 1,  effects: { socialBonus: 0.10, cultBonus: 0.04 }, desc: "+10% banquet & social charm, +4% cultivation speed." },
  { key: "meteor_hills",   name: "Fallen-Star Echo",     cn: "天外陨铁", auspice: 2,  effects: { forgeBonus: 0.10, appraisalBonus: 0.08 }, desc: "+10% artifact forging & +8% relic/starfall fortune." },
  { key: "golden_dragon",  name: "Golden-Dragon Dream",  cn: "金龙入怀", auspice: 3,  effects: { clanStandBonus: 0.12, bloodlineTemperBonus: 0.12, hpBonus: 0.05 }, desc: "+12% clan standing & bloodline tempering, +5% battle stamina." },
  { key: "blind_dog",      name: "Spirit-Ward Bark",     cn: "灵犬吠邪", auspice: -1, effects: { vsDemon: 0.10, hazeMult: 0.88, dodgeBonus: 0.03 }, desc: "+10% damage vs demons, −12% haze & +3% dodge." },
  { key: "frost_flowers",  name: "Summer-Frost Heart",   cn: "夏窗霜花", auspice: 1,  effects: { hazeMult: 0.84, toxMult: 0.88 }, startDaoHeart: 5, desc: "+5 Dao Heart, −16% Heart-Demon Haze & −12% pill toxicity." },
  { key: "defiant_breath", name: "Defiant Breath",       cn: "逆天一笑", auspice: 1,  effects: { deathSaveBonus: 0.08, breakBonus: 0.05 }, desc: "+8% survival grit against death & +5% breakthrough courage." },
  { key: "monk_coin",      name: "Karmic Penny",         cn: "禅僧遗钱", auspice: 2,  effects: { marketDisc: 0.05, fameBonus: 0.08 }, startKarma: 10, startStones: 12, desc: "+10 Karma, +12 stones, −5% market prices & +8% fame." },
];
export const omenImprintAt = idx => BIRTH_OMEN_IMPRINTS[idx] || BIRTH_OMEN_IMPRINTS[6];

// Root System Passives — wires special spiritual roots into combat, daos, tribulations & crafting
const heavenlyRootEffects = { sectJoinBonus: 0.08, cultBonus: 0.04 };
const primordialRootEffects = { daoInsightBonus: 0.12, breakBonus: 0.04, cultBonus: 0.05 };
export const ROOT_EFFECTS = {
  none:        { bodyTemperBonus: 0.18, mitigBonus: 0.04, desc: "Mortal Veins grit: +18% body tempering speed & +4% battle mitigation." },
  waste:       { bodyTemperBonus: 0.06, desc: "Muddied root persistence: +6% body tempering speed." },
  quad:        {},
  triple:      {},
  dual:        { sectJoinBonus: 0.04 },
  heavenly:    heavenlyRootEffects,
  true_five:   heavenlyRootEffects,
  swordroot:   { weaponIntentBonus: 0.16, critBonus: 0.05, daoBias: ["sword"], desc: "Sword-Bone edge: +16% Weapon Intent gain, +5% crit, Sword Dao affinity." },
  variant:     { daoInsightBonus: 0.06, sectJoinBonus: 0.08 },
  thunderroot: { tribSoften: 0.12, critBonus: 0.05, daoBias: ["thunder"], desc: "Heavenly Thunder kinship: −12% tribulation fury, +5% crit, Thunder Dao affinity." },
  iceroot:     { hazeMult: 0.80, breakBonus: 0.03, daoBias: ["dream"], desc: "Profound Ice clarity: −20% Heart-Demon Haze & +3% calmer breakthroughs." },
  voidroot:    { daoInsightBonus: 0.10, dodgeBonus: 0.05, grottoDisc: 0.10, daoBias: ["void", "space"], desc: "Void resonance: +10% Dao insight, +5% dodge, −10% Grotto/Abode costs." },
  heavenly_jade: { ...primordialRootEffects, startKarma: 40, lightAttunement: 0.15, desc: "All elemental affinities, with +15 percentage points of attack attunement for Light arts. Also grants +12% Dao insight, +4% breakthroughs, +5% cultivation, and at least 40 starting Karma." },
  chaos:       { ...primordialRootEffects, desc: "Primordial Chaos harmony: +12% Dao insight across all laws & +4% breakthroughs." },
};

// Birth Resonances / Synergies (天生共鸣) — named combos when birth traits align!
export const BIRTH_SYNERGIES = [
  {
    key: "jade_dragon_foundation", name: "Jade Dragon Foundation", cn: "玉龙道基",
    test: c => c.root?.key === "heavenly_jade" && c.physiqueKey === "jade_dragon",
    effects: { cultBonus: 0.08, bodyTemperBonus: 0.30, breakBonus: 0.04 },
    desc: "Jade root and dragon flesh strengthen each other: +8% cultivation, +30% body tempering, and +4 percentage points to breakthrough odds.",
  },
  {
    key: "body_sovereign", name: "Heaven-Defying Body Sovereign", cn: "逆天体尊",
    test: c => c.root?.key === "none" && (["sturdy", "titan", "dragon", "jade_dragon", "immortal"].includes(c.physiqueKey) || hasDest(c, "iron_will", "grit_of_dust")),
    effects: { bodyTemperBonus: 0.22, mitigBonus: 0.06, lifespanBonus: 15 },
    desc: "Rootless yet blessed in flesh: +22% body tempering, +6% mitigation, +15 years lifespan.",
  },
  {
    key: "peerless_sword", name: "Peerless Sword Embryo", cn: "无双剑胎",
    test: c => (c.root?.key === "swordroot" || c.physiqueKey === "swordheart") &&
      ((c.root?.key === "swordroot" && c.physiqueKey === "swordheart") || hasDest(c, "sword_embryo") || c.natalConstellation === "white_tiger"),
    effects: { weaponIntentBonus: 0.20, critBonus: 0.06, atkBonus: 0.07 },
    desc: "Blade and soul born as one: +20% Weapon Intent, +6% crit & +7% attack.",
  },
  {
    key: "phoenix_nirvana", name: "Phoenix Nirvana Vessel", cn: "涅槃凤体",
    test: c => ["phoenix", "yang"].includes(c.physiqueKey) && (c.natalConstellation === "vermilion_phoenix" || hasDest(c, "flame_kissed") || c.root?.elements?.includes("Fire")),
    effects: { alchemyBonus: 0.10, flameBonus: 0.12, cultBonus: 0.06 },
    desc: "Undying flame resonance: +10% alchemy, +12% flame taming & +6% cultivation.",
  },
  {
    key: "glacial_heart", name: "Glacial Dao Heart", cn: "玄冰道心",
    test: c => (c.root?.key === "iceroot" || c.physiqueKey === "yin") && (c.natalConstellation === "black_tortoise" || c.omenKey === "frost_flowers" || c.backgroundKey === "temple"),
    effects: { hazeMult: 0.75, breakBonus: 0.06, daoInsightBonus: 0.10 },
    desc: "Crystalline winter stillness: −25% haze, +6% breakthroughs & +10% Dao insight.",
  },
  {
    key: "star_sovereign", name: "Star-Forged Sovereign", cn: "星辰圣子",
    test: c => (c.root?.key === "voidroot" || hasDest(c, "starfall_child") || c.bloodline?.key === "void_star" || c.latentBloodline === "void_star") &&
      (["purple_tenuity", "void_eclipse", "lonely_heaven"].includes(c.natalConstellation) || c.omenKey === "meteor_hills"),
    effects: { cultBonus: 0.08, appraisalBonus: 0.14, arrayBonus: 0.12 },
    desc: "Anchored to the upper stars: +8% cultivation, +14% relic/starfall fortune, +12% array mastery.",
  },
  {
    key: "dragon_dynasty", name: "Primordial Dragon Lineage", cn: "真龙世家",
    test: c => c.backgroundKey === "imperial_heir" || ["noble", "royal", "fallen"].includes(c.backgroundKey) && (c.physiqueKey === "dragon" || c.omenKey === "golden_dragon" || c.natalConstellation === "azure_dragon" || hasDest(c, "imperial_mandate", "dragon_vein_child")),
    effects: { clanStandBonus: 0.20, bloodlineTemperBonus: 0.15, fameBonus: 0.10 },
    desc: "Sovereign blood of an ancient house: +20% clan standing, +15% bloodline tempering, +10% fame.",
  },
  {
    key: "born_pill_sage", name: "Alchemical Grandmaster Born", cn: "天生丹圣",
    test: c => c.backgroundKey === "physician" && (hasDest(c, "pill_tongue", "flame_kissed") || c.natalConstellation === "vermilion_phoenix" || c.omenKey === "valley_bloom"),
    effects: { alchemyBonus: 0.12, toxMult: 0.80, gardenBonus: 0.15 },
    desc: "Furnace & herb obey you from childhood: +12% alchemy, −20% toxicity, +15% garden yield.",
  },
  {
    key: "devil_prodigy", name: "Devil-Path Prodigy", cn: "天生魔胎",
    test: c => c.backgroundKey === "demon" && (hasDest(c, "crimson_karma", "ghost_eyes") || c.omenKey === "blood_moon" || c.natalConstellation === "seven_killings"),
    effects: { atkBonus: 0.09, abyssBonus: 0.16, cultBonus: 0.06 },
    desc: "Born to shake the orthodox realm: +9% attack, +16% abyssal spoils & +6% cultivation.",
  },
  {
    key: "samsara_chaos", name: "Samsara Chaos Vessel", cn: "混沌轮回",
    test: c => c.root?.key === "chaos" || (hasDest(c, "ancient_reincarnator") && (c.reincarnationCount || 0) >= 1),
    effects: { cultBonus: 0.10, daoInsightBonus: 0.14, breakBonus: 0.05 },
    desc: "Primordial wheel turns in your dantian: +10% cultivation, +14% Dao insight & +5% breakthroughs.",
  },
  {
    key: "ten_thousand_li", name: "Wandering Daoist of Ten Thousand Li", cn: "万里逍遥",
    test: c => ["nomad", "corsair", "hermit"].includes(c.backgroundKey) && (hasDest(c, "vagabond_steps") || c.omenKey === "white_crane" || c.physiqueKey === "gale"),
    effects: { travelBonus: 0.20, dodgeBonus: 0.05, lootBonus: 0.12 },
    desc: "Unbound by mountain or sea: +20% travel swiftness, +5% dodge & +12% caravan/ruin spoils.",
  },
];
export const BIRTH_SYNERGY_BY_KEY = Object.fromEntries(BIRTH_SYNERGIES.map(s => [s.key, s]));
function hasDest(c, ...keys) { return Array.isArray(c?.destinies) && keys.some(k => c.destinies.includes(k)); }

export function evaluateBirthSynergies(c) {
  if (!c) return [];
  const out = [];
  for (const s of BIRTH_SYNERGIES) if (s.test(c)) out.push(s.key);
  return out;
}

export const BIRTH_GRADES = [
  { key: "mortal",   minScore: 0,   name: "Mortal Fate",          cn: "凡命", color: "tier-mid" },
  { key: "earth",    minScore: 55,  name: "Earth-Blessed Fate",   cn: "地命", color: "tier-hi" },
  { key: "heaven",   minScore: 95,  name: "Heaven-Chosen Fate",   cn: "天命", color: "tier-top" },
  { key: "immortal", minScore: 145, name: "Immortal Sovereign",   cn: "仙命", color: "tier-top" },
  { key: "chaos",    minScore: 195, name: "Chaos-Defying Fate",   cn: "混沌逆命", color: "tier-top" },
];

export function computeBirthGrade(c) {
  if (!c) return BIRTH_GRADES[0];
  const rt = ROOT_TIER[c.root?.key] || 0;
  let score = rt * 16;
  if (c.physiqueKey && c.physiqueKey !== "ordinary") {
    score += ["dao", "dragon", "jade_dragon", "immortal"].includes(c.physiqueKey) ? 38 : 22;
  }
  for (const dk of c.destinies || []) {
    const d = DESTINY_BY_KEY[dk];
    if (d) score += DESTINY_TIERS[d.tier]?.score || 10;
  }
  const imp = omenImprintAt(c.omenIndex ?? 6);
  score += Math.max(0, (imp?.auspice || 0) * 6);
  const syns = evaluateBirthSynergies(c);
  score += syns.length * 24;
  let grade = BIRTH_GRADES[0];
  for (const g of BIRTH_GRADES) if (score >= g.minScore) grade = g;
  return { ...grade, score };
}

/* ======================= World Systems Overhaul ========================== *
 * Clan rank gating, nobility & the Imperial Court, child genetics, a
 * mortal-majority world, weapon-gated techniques and social age gating. */

// 1. Clan member ranks (族中地位). Promotion needs realm, personal contribution,
// the house's standing and age; authority over clan affairs is gated by rank.
export const CLAN_RANKS = [
  { rank: 0, key: "clansman",  name: "Clansman",       cn: "族人",     minRealm: 0, minContrib: 0,   minStanding: 0,   minAge: 0,  blurb: "A child of the house — may remit stones, worship the ancestors and patrol for contribution." },
  { rank: 1, key: "inner",     name: "Inner Clansman", cn: "嫡系子弟", minRealm: 1, minContrib: 40,  minStanding: 0,   minAge: 14, blurb: "A trusted direct-line youth — may enshrine and withdraw heirlooms and bestow scriptures." },
  { rank: 2, key: "deacon",    name: "Deacon",         cn: "执事",     minRealm: 2, minContrib: 120, minStanding: 20,  minAge: 16, blurb: "Keeps the clan's ledgers — may nurture kinsmen, draw stipends and host the Awakening." },
  { rank: 3, key: "elder",     name: "Elder",          cn: "长老",     minRealm: 3, minContrib: 300, minStanding: 50,  minAge: 16, blurb: "Sits on the elder council — may raise halls, take prodigies, treat with houses and duel champions." },
  { rank: 4, key: "patriarch", name: "Patriarch",      nameF: "Matriarch", cn: "家主", minRealm: 4, minContrib: 600, minStanding: 100, minAge: 16, blurb: "Head of the house — seals marriage pacts and raises the Grand Manor and Citadel." },
];
export const clanRankName = (rank, sex) => {
  const r = CLAN_RANKS[Math.max(0, Math.min(CLAN_RANKS.length - 1, rank | 0))];
  return sex === "female" && r.nameF ? r.nameF : r.name;
};
// The Imperial Heir's place in the reigning house: named successor to the Sovereign
// who heads it. It is a standing, not a rank — clan privileges still follow the
// held rank and its age gates.
export const CROWN_HEIR_STANDING = { key: "crown_heir", name: "Crown Heir", cn: "皇储",
  blurb: "Named successor to the reigning Sovereign, who heads the imperial house as its Patriarch. Clan privileges follow your held rank once you are of age." };
// Backgrounds born into a cultivating house start as Inner Clansmen (once of age).
export const CLAN_BORN_INNER = ["martial", "fallen", "noble", "royal", "imperial_heir"];

// 2. Nobility (爵位) and the Imperial Court (朝堂).
// favorCost: court favour spent to petition up to this rank; stipend: base yearly
// fief tax; dragonQi: share of the dynasty's Dragon Qi (龙气) the rank commands.
export const NOBILITY_RANKS = [
  { rank: 0, key: "commoner",  name: "Commoner",           cn: "庶民", favorCost: 0,   minRealm: 0, minAge: 0,  stipend: 0,   dragonQi: 0,    blurb: "Without title — the court notices only cultivators of real power." },
  { rank: 1, key: "baron",     name: "Baron",              cn: "男爵", favorCost: 30,  minRealm: 1, minAge: 14, stipend: 30,  dragonQi: 0.02, blurb: "A minor peer granted a village fief and a seat at the lower court." },
  { rank: 2, key: "viscount",  name: "Viscount",           cn: "子爵", favorCost: 45,  minRealm: 2, minAge: 16, stipend: 55,  dragonQi: 0.04, blurb: "A titled lord of the realm, entitled to wear violet at court." },
  { rank: 3, key: "earl",      name: "Earl",               cn: "伯爵", favorCost: 60,  minRealm: 3, minAge: 16, stipend: 85,  dragonQi: 0.06, blurb: "Holds a county and may raise levies in the Emperor's name." },
  { rank: 4, key: "marquis",   name: "Marquis",            cn: "侯爵", favorCost: 75,  minRealm: 4, minAge: 18, stipend: 120, dragonQi: 0.08, blurb: "A border-lord whose seal can command garrisons." },
  { rank: 5, key: "duke",      name: "Duke",               cn: "公爵", favorCost: 90,  minRealm: 5, minAge: 18, stipend: 170, dragonQi: 0.11, blurb: "A pillar of the dynasty — the realm's Dragon Qi courses through your fief." },
  { rank: 6, key: "grand_duke", name: "Grand Duke",        cn: "大公", favorCost: 110, minRealm: 5, minAge: 20, stipend: 230, dragonQi: 0.14, blurb: "Grand Duke or Grand Duchess, the highest peerage. Succession belongs to the reigning dynasty." },
  { rank: 7, key: "sovereign", name: "Imperial Sovereign", cn: "天子", favorCost: 0,   minRealm: 6, minAge: 20, stipend: 320, dragonQi: 0.18, blurb: "Seated on the Dragon Throne, the dynasty's Dragon Qi is yours to command." },
];
export const NOBILITY_BY_RANK = Object.fromEntries(NOBILITY_RANKS.map(r => [r.rank, r]));
export const COURT_MIN_AGE = 14;      // no child is presented at court alone
export const FIEF_TAX_MODES = {
  light:    { key: "light",    name: "Light Levy",    cn: "轻徭薄赋", mult: 0.6, mandate: 3,  unrest: -4, karma: 1 },
  standard: { key: "standard", name: "Standard Levy", cn: "常赋",     mult: 1.0, mandate: 0,  unrest: 0,  karma: 0 },
  heavy:    { key: "heavy",    name: "Heavy Levy",    cn: "苛捐杂税", mult: 1.6, mandate: -5, unrest: 8,  karma: -2 },
};
export const IMPERIAL_DECREES = [
  { key: "grain_relief", name: "Open the Granaries",    cn: "开仓赈灾", minRank: 1, cooldown: 3, stones: -120, mandate: 8,   favor: 4,  karma: 6,  unrest: -10, reputation: 4,  blurb: "Feed the hungry from your own stores; the people remember." },
  { key: "heavy_levy",   name: "Extraordinary Levy",    cn: "加征赋税", minRank: 1, cooldown: 3, stones: 160,  mandate: -12, favor: 2,  karma: -6, unrest: 15,  reputation: 0,  blurb: "Squeeze the fief for silver; mandate and goodwill bleed away." },
  { key: "martial_exam", name: "Martial Examination",   cn: "开武举",   minRank: 3, cooldown: 3, stones: -80,  mandate: 5,   favor: 6,  karma: 0,  unrest: -4,  reputation: 10, clanStanding: 10, blurb: "Summon the realm's young talents to compete — your house gains retainers and renown." },
  { key: "amnesty",      name: "Great Amnesty",         cn: "大赦天下", minRank: 4, cooldown: 4, stones: 0,    mandate: -6,  favor: 8,  karma: 12, unrest: -15, reputation: 6,  blurb: "Throw open the prisons; heaven smiles though ministers grumble." },
  { key: "sect_edict",   name: "Enfeoff the Sects",     cn: "敕封宗门", minRank: 5, cooldown: 4, stones: -200, mandate: 6,   favor: 10, karma: 0,  unrest: -6,  reputation: 20, blurb: "Grant imperial charters to the great sects — they owe the throne a debt." },
  { key: "dragon_rite",  name: "Dragon-Vein Sacrifice", cn: "龙脉祭典", minRank: 6, cooldown: 5, stones: -300, mandate: 15,  favor: 6,  karma: 2,  unrest: -8,  reputation: 12, insight: 20, blurb: "Offer at the dynasty's dragon veins; the Dragon Qi swells." },
];
export const IMPERIAL_DECREE_BY_KEY = Object.fromEntries(IMPERIAL_DECREES.map(d => [d.key, d]));

// Imperial Court Service (朝廷供奉): the court's own cultivation path. Retainers,
// peers and Imperial Blood run Commissions (1 Pursuit deed) for favour and
// spend that favour at the Imperial Armory (御库) — a sect-surpassing ladder.
// minAge/minRealm gate a commission; bloodOk lets Imperial Blood skip the realm gate.
export const IMPERIAL_COMMISSIONS = [
  { key: "patrol_wards",      name: "Patrol the Capital Wards",   cn: "巡查京畿", minAge: 14, minRealm: 0, favor: 8,  mandate: 2, stones: 25,  herbs: 2, pills: 0, qi: 0,    unrest: -3, reputation: 2,
    blurb: "Walk the lantern-lit wards with the city watch, settling quarrels in the Sovereign's name." },
  { key: "escort_tribute",    name: "Escort the Tribute Caravan", cn: "护送贡纲", minAge: 14, minRealm: 1, favor: 12, mandate: 3, stones: 45,  herbs: 3, pills: 1, qi: 0,    unrest: -2, reputation: 4,
    blurb: "Guard the provinces' tribute of spirit jade across bandit-haunted passes to the palace treasury." },
  { key: "suppress_rebels",   name: "Suppress the Rebel Bands",   cn: "平定叛乱", minAge: 16, minRealm: 2, favor: 18, mandate: 5, stones: 70,  herbs: 0, pills: 1, qi: 0.2,  unrest: -8, reputation: 8,
    blurb: "Ride with the Marshal's banners against the rebels stirring unrest in the outer prefectures." },
  { key: "guard_dragon_vein", name: "Guard the Dragon Vein",      cn: "镇守龙脉", minAge: 16, minRealm: 3, bloodOk: true, favor: 24, mandate: 8, stones: 90, herbs: 4, pills: 0, qi: 0.45, unrest: -5, reputation: 10,
    blurb: "Keep the night watch over the dynasty's sleeping dragon vein, drinking the qi that seeps from its scales." },
];
export const IMPERIAL_COMMISSION_BY_KEY = Object.fromEntries(IMPERIAL_COMMISSIONS.map(m => [m.key, m]));
// Imperial Armory (御库): court favour → supplies. kind drives the grant.
export const IMPERIAL_SUPPLIES = [
  { key: "qi_pills",       name: "Imperial Qi-Gathering Pills",  cn: "御制聚气丹", cost: 15, kind: "pills",     amount: 2, blurb: "+2 Qi-Gathering Pills from the palace alchemists." },
  { key: "break_pill",     name: "Dragon-Marrow Breakthrough Pill", cn: "龙髓破境丹", cost: 30, kind: "break",  amount: 1, blurb: "+1 Breakthrough Pill — steadies your next realm assault." },
  { key: "grant_kit",      name: "Retainer's Provision Grant",   cn: "供奉月俸",   cost: 20, kind: "kit",       stones: 80, herbs: 5, blurb: "+80 spirit stones and +5 spirit herbs from the Ministry of Revenue." },
  { key: "court_manual",   name: "Court Martial Manual",         cn: "宫廷武典",   cost: 45, kind: "technique", tiers: [2, 3], blurb: "An unowned Tier 2–3 technique from the Hanlin martial archive." },
  { key: "retainer_canon", name: "Retainer's Breathing Canon",   cn: "供奉吐纳经", cost: 25, kind: "method",    tier: 2, blurb: "A Profound (玄阶) breathing method compatible with your root." },
];
export const IMPERIAL_SUPPLY_BY_KEY = Object.fromEntries(IMPERIAL_SUPPLIES.map(s => [s.key, s]));
export const IMPERIAL_SERVICE_JOIN = { minAge: 14, favor: 25, mandate: 10, reputation: 8 };
export const IMPERIAL_ACADEMY_COST = 15;        // court favour (Imperial Blood attend free)
// Clan Ancestral Spirit-Array (宗祠灵阵) by hall tier: cultivation speed & breakthrough.
export const CLAN_HALL_SPEED = [0, 0.08, 0.18, 0.32, 0.55];
export const CLAN_HALL_BREAK = [0, 0.005, 0.012, 0.024, 0.04];

// 3. Child genetics — a 0..100 Genetic Potential (根骨潜质).
export const GENETIC_POTENTIAL_TIERS = [
  [0,  "Mundane",          "凡骨"],
  [25, "Promising",        "可造之材"],
  [45, "Gifted",           "资质上佳"],
  [65, "Prodigious",       "天纵之资"],
  [82, "Heaven-Defying",   "逆天之资"],
];
export function geneticPotentialLabel(p) {
  let row = GENETIC_POTENTIAL_TIERS[0];
  for (const t of GENETIC_POTENTIAL_TIERS) if ((p || 0) >= t[0]) row = t;
  return `${row[1]} (${row[2]})`;
}
// Physiques that temper the flesh enough for a rootless child to climb by body alone.
export const BODY_PHYSIQUES = ["sturdy", "titan", "dragon", "jade_dragon", "immortal", "yang", "phoenix"];

// 4. The mortal majority (凡人) — most people never touch qi.
export const MORTAL_OCCUPATIONS = [
  { key: "farmer",     name: "Rice Farmer",       cn: "农夫",   weight: 22 },
  { key: "artisan",    name: "Artisan",           cn: "工匠",   weight: 12 },
  { key: "merchant",   name: "Merchant",          cn: "商贾",   weight: 10 },
  { key: "innkeeper",  name: "Innkeeper",         cn: "掌柜",   weight: 6 },
  { key: "weaver",     name: "Silk Weaver",       cn: "织女",   weight: 8 },
  { key: "fisher",     name: "Fisher",            cn: "渔夫",   weight: 7 },
  { key: "porter",     name: "Porter",            cn: "脚夫",   weight: 7 },
  { key: "scribe",     name: "Scribe",            cn: "书吏",   weight: 5 },
  { key: "herbalist",  name: "Herbalist",         cn: "药农",   weight: 5 },
  { key: "guard",      name: "Town Guard",        cn: "衙役",   weight: 5 },
  { key: "magistrate", name: "Magistrate",        cn: "县令",   weight: 2 },
  { key: "monk",       name: "Temple Monk",       cn: "僧人",   weight: 3 },
  { key: "storyteller",name: "Storyteller",       cn: "说书人", weight: 3 },
  { key: "beggar",     name: "Beggar",            cn: "乞丐",   weight: 4 },
];
export const MORTAL_OCCUPATION_BY_KEY = Object.fromEntries(MORTAL_OCCUPATIONS.map(o => [o.key, o]));

// 5. Weapon-gated techniques. Every weapon belongs to a family; a sword art
// cannot be wielded with a saber (or bare hands).
export const WEAPON_TYPES = {
  fist: { key: "fist", name: "Fist", cn: "拳" },
  sword:  { key: "sword",  name: "Sword",  cn: "剑" },
  saber:  { key: "saber",  name: "Saber",  cn: "刀" },
  spear:  { key: "spear",  name: "Spear",  cn: "枪" },
  whip:   { key: "whip",   name: "Whip",   cn: "鞭" },
  axe:    { key: "axe",    name: "Axe",    cn: "斧" },
  scythe: { key: "scythe", name: "Scythe", cn: "镰" },
};
export const ARTIFACT_WEAPON_TYPE = {
  jade_gauntlets: "fist", vajra_gauntlets: "fist",
  iron_sword: "sword", azure_sword: "sword", seven_star_sword: "sword", heaven_cleaver: "sword",
  glacial_sword: "sword", taibai_sword: "sword",
  bronze_saber: "saber", moonfrost_sabre: "saber", vermilion_blade: "saber",
  green_spear: "spear", thunder_halberd: "spear", dragonbone_spear: "spear", thunderbolt_spear: "spear",
  python_whip: "whip", mountain_axe: "axe", blood_scythe: "scythe",
};
const WEAPON_NAME_PATTERNS = [
  ["scythe", /scythe|sickle|reaper|镰/i],
  ["whip",   /whip|lash|鞭/i],
  ["axe",    /\baxe|hatchet|斧/i],
  ["spear",  /spear|halberd|lance|pike|trident|glaive|枪|戟/i],
  ["sword",  /sword|jian|rapier|剑/i],
  ["saber",  /sabre|saber|blade|cleaver|machete|\bdao\b|刀/i],
];
// The weapon family of an artifact key (meta = artifact row, needed for forged
// customs). Returns null for anything that is not a weapon.
export function weaponTypeOf(key, meta = null) {
  if (key && Object.hasOwn(ARTIFACT_WEAPON_TYPE, key)) return ARTIFACT_WEAPON_TYPE[key];
  const row = meta || (key ? ARTIFACT_BY_KEY[key] : null);
  if (!row || row[2] !== "weapon") return null;
  const explicit = row[7] || row.weaponType;
  if (explicit && WEAPON_TYPES[explicit]) return explicit;
  const name = String(row[1] || "");
  for (const [type, re] of WEAPON_NAME_PATTERNS) if (re.test(name)) return type;
  return "sword";   // a forged blade of no stated form is cast as a straight sword
}
export const TECH_WEAPON_REQ = {
  vajra_fist: "fist", heaven_palm: "fist",
  sword_rain: "sword", flowing_light: "sword", azure_formation: "sword", heavensword_myriad: "sword",
  heaven_slash: "saber", soul_reap: "scythe",
};
export const techWeaponReq = techKey => (techKey && TECH_WEAPON_REQ[techKey]) || null;

// 6. Social actions by minimum age.
export const SOCIAL_ACTION_AGE_MIN = {
  talk: 0,
  guidance: 5, bodylesson: 5, mguidance: 5,
  spar: 6, seekteaching: 6, askdisciple: 6,
  gift: 8, askmaster: 8,
  askhelp: 10, harsh: 10, taunt: 10, insult: 10, reconcile: 10,
  duel: 12, challenge: 12, swear: 12,
  teach: 16, guide: 16, breakceiling: 16, mission: 16, bestow: 16, invite: 16, sendaway: 16, expel: 16,
  court: 16, propose: 16, dual: 16, breakup: 16, teachmethod: 16,
  leavemaster: 12, sever: 8, divorce: 16,
  trychild: 18,
};
export const socialAgeMin = action => SOCIAL_ACTION_AGE_MIN[action] || 0;

/* ===================================================================== *
 * Cultivation Methods / Breathing Styles (功法·吐纳法)
 * A qi cultivator must circulate a breathing method to draw heaven-and-earth
 * qi at all — distinct from combat TECHNIQUES. Each method has a tier, an
 * elemental affinity and (optionally) strict purity demands; how well it
 * suits your spiritual root decides how fast it carries you.
 * ===================================================================== */
// [tier] -> { name, cn, color }
export const METHOD_TIERS = {
  1: { tier: 1, name: "Mortal", cn: "凡阶", color: "#9aa3ad" },
  2: { tier: 2, name: "Profound", cn: "玄阶", color: "#5fb3a1" },
  3: { tier: 3, name: "Earth", cn: "地阶", color: "#c9a14a" },
  4: { tier: 4, name: "Heaven", cn: "天阶", color: "#7aa2ff" },
  5: { tier: 5, name: "Immortal", cn: "仙阶", color: "#d07bff" },
};
export const methodTierName = t => { const m = METHOD_TIERS[t] || METHOD_TIERS[1]; return `${m.name} (${m.cn})`; };
// affinities: ["Any"] = universal, ["Balanced"] = five-element, else element names.
// strict: the method demands its own element and refuses clashing roots.
// rootBonus: { rootKey: extra multiplier } for roots the method was made for.
// sectKey: guarded by that sect (not sold on the open market).
// buyPrice: base market/auction price; minRealm: realm needed to circulate it;
// maxRealmHint: past this realm the method's ceiling slowly chokes progress.
const CM = (key, name, cn, tier, speedMult, affinities, opts = {}) => ({
  key, name, cn, tier, speedMult, affinities, strict: !!opts.strict, rootBonus: opts.rootBonus || {},
  sectKey: opts.sectKey || null, buyPrice: opts.buyPrice ?? [0, 14, 90, 520, 2100, 7200][tier],
  minRealm: opts.minRealm ?? [0, 0, 0, 2, 3, 4][tier], maxRealmHint: opts.maxRealmHint ?? [0, 3, 5, 7, 9, 10][tier],
  perk: opts.perk || "", blurb: opts.blurb || "", imperial: !!opts.imperial,
  // Devil-path (魔道) canon: guarded by a demonic sect, or flagged outright.
  devil: !!opts.devil || SECT_BY_KEY[opts.sectKey]?.[2] === "demonic",
});
export const CULTIVATION_METHODS = [
  // ---- Tier 1 · Mortal (凡阶) ----
  CM("mortal_breathing", "Mortal Breathing Primer", "凡人吐纳诀", 1, 0.80, ["Any"], { buyPrice: 6,
    perk: "Suits any spiritual root.", blurb: "The humblest breathing chant, copied into a thousand village almanacs. It works — slowly — for anyone with a root." }),
  CM("lotus_breath", "Lotus-Seat Breathing Sutra", "莲台吐纳经", 1, 0.90, ["Any"], { buyPrice: 16,
    perk: "Universal; a calm heart.", blurb: "Monastery breathing taught to novices before dawn bells — even, patient and kind to every root." }),
  CM("five_phase_circulation", "Five-Phase Circulation Art", "五行周天功", 1, 1.00, ["Balanced"], { buyPrice: 22,
    perk: "Favours many-element roots.", blurb: "Qi is walked through all five organs in turn. Mixed roots that flounder on pure methods find footing here." }),
  CM("iron_marrow", "Iron-Marrow Breathing", "铁髓吐纳法", 1, 1.00, ["Metal"], { rootBonus: { swordroot: 0.10 },
    perk: "Metal affinity.", blurb: "Breath drawn cold and sharp as a whetstone; old sword-houses start their children on it." }),
  CM("green_sprout", "Green Sprout Sutra", "青木长生诀", 1, 1.00, ["Wood"], {
    perk: "Wood affinity.", blurb: "A physician's breathing that coaxes qi up the meridians like sap in spring." }),
  CM("still_water", "Still Water Meditation", "静水观心诀", 1, 1.00, ["Water", "Ice"], {
    perk: "Water affinity.", blurb: "Sit by moving water until your breath stops moving at all." }),
  CM("ember_heart", "Ember Heart Method", "炎心诀", 1, 1.00, ["Fire"], {
    perk: "Fire affinity.", blurb: "A bellows-breath that banks a coal of qi beneath the heart." }),
  CM("stone_root", "Stone-Root Breathing", "磐石吐纳法", 1, 1.00, ["Earth"], {
    perk: "Earth affinity.", blurb: "Breathe down through the soles until you feel the mountain breathe back." }),
  CM("cloud_mist_breath", "Cloud Mist Breathing", "云雾吐纳诀", 1, 0.95, ["Any"], { sectKey: "cloudmist", buyPrice: 30,
    perk: "Universal sect primer.", blurb: "The Cloud Mist Sect's gentle entry art — every outer disciple learns it in their first winter." }),
  // ---- Tier 2 · Profound (玄阶) ----
  CM("five_elements_cycle", "Five Elements Cycling Scripture", "五行轮转经", 2, 1.30, ["Balanced"], { sectKey: "fiveelem",
    perk: "Mixed roots cycle qi without waste.", blurb: "The Five Elements Pavilion's founding scripture: generation feeds generation, nothing is lost." }),
  CM("beast_roar", "Hundred Beasts Breathing", "百兽吐息法", 2, 1.25, ["Earth", "Wood"], { sectKey: "spiritbeast",
    perk: "Breath of the wild.", blurb: "Learned by lying among sleeping spirit beasts until your breath falls into their rhythm." }),
  CM("azure_wood", "Azure Wood Longevity Art", "青云长青功", 2, 1.30, ["Wood"], { sectKey: "azure",
    perk: "Wood; orthodox and stable.", blurb: "Azure Cloud's inner-court art — slow-growing, deep-rooted, nearly impossible to deviate." }),
  CM("sword_qi", "Sword-Qi Refining Art", "剑气炼心诀", 2, 1.35, ["Metal"], { sectKey: "heavensword", strict: true, rootBonus: { swordroot: 0.15 },
    perk: "Strict Metal; sword-bones sing.", blurb: "Qi is honed into an edge before it is stored. Roots that cannot hold an edge are cut by it." }),
  CM("blood_sea", "Blood Sea Devouring Art", "血海吞噬功", 2, 1.40, ["Dark"], { sectKey: "bloodcult",
    perk: "Dark affinity; fast and red.", blurb: "A devil-path art that drinks qi as a leech drinks blood. Swift — and it never forgets the taste." }),
  CM("pill_fire", "Furnace Fire Breathing", "丹炉炎息诀", 2, 1.30, ["Fire"], { sectKey: "pillpavilion",
    perk: "Fire; an alchemist's breath.", blurb: "The Pill Pavilion keeps its furnaces lit by this breathing. So do its disciples." }),
  CM("frost_moon", "Frost Moon Heart Sutra", "寒月心经", 2, 1.35, ["Ice", "Water"], { sectKey: "frostpalace", strict: true, rootBonus: { iceroot: 0.15 },
    perk: "Strict Ice/Water.", blurb: "Recited beneath the winter moon at the Glacial Palace. Fire-rooted souls who try it scald from within." }),
  CM("star_gazing", "Star-Gazing Void Breath", "观星虚息法", 2, 1.35, ["Void", "Light"], { sectKey: "starforge", rootBonus: { voidroot: 0.12 },
    perk: "Void affinity.", blurb: "Breathe in time with the slow wheel of the stars until the gaps between them breathe for you." }),
  CM("thunder_breath", "Thunder Drum Breathing", "雷鼓吐纳法", 2, 1.30, ["Lightning", "Thunder"], { rootBonus: { thunderroot: 0.12 },
    perk: "Lightning affinity.", blurb: "Short, booming breaths that drum qi into the dantian like a storm on a hide." }),
  CM("wind_whisper", "Wind-Whisper Art", "风语诀", 2, 1.25, ["Wind", "Wood"], {
    perk: "Wind affinity.", blurb: "A nomad shaman's art: breath so light the wind forgets you are there." }),
  // ---- Tier 3 · Earth (地阶) ----
  CM("cloud_sea", "Boundless Cloud Sea Canon", "云海无涯经", 3, 1.45, ["Any"], { sectKey: "cloudmist",
    perk: "Universal; broad and deep.", blurb: "Cloud Mist's guarded inner canon. It turns no root away and carries all of them far." }),
  CM("nine_revolutions", "Nine Revolutions Mystic Art", "九转玄功", 3, 1.60, ["Balanced"], { sectKey: "fiveelem",
    perk: "Five-element; nine cycles.", blurb: "Qi is turned through the five phases nine times before it settles. Mixed roots rise like pure ones." }),
  CM("beast_king", "Beast-King Primal Canon", "兽王原典", 3, 1.60, ["Earth", "Wood", "Fire"], { sectKey: "spiritbeast",
    perk: "Primal; earth, wood and fire.", blurb: "Copied from claw-marks in the den of a slain beast king." }),
  CM("myriad_wood", "Myriad Wood Spring Canon", "万木回春经", 3, 1.60, ["Wood"], { sectKey: "azure",
    perk: "Wood; endless renewal.", blurb: "Azure Cloud's core-disciple canon: your dantian becomes a forest that never stops growing." }),
  CM("heaven_sword_heart", "Heaven-Splitting Sword Heart", "天剑心经", 3, 1.70, ["Metal"], { sectKey: "heavensword", strict: true, rootBonus: { swordroot: 0.18 },
    perk: "Strict Metal; sword heart.", blurb: "The Heavenly Sword Sect's core canon. Only a Metal root can keep this blade from turning inward." }),
  CM("shadow_devour", "Nether Shadow Devouring Canon", "幽冥噬影经", 3, 1.70, ["Dark"], { sectKey: "bloodcult",
    perk: "Dark; devours ambient qi.", blurb: "The Blood Demon Cult's inner canon — it eats the light around you to feed your core." }),
  CM("vermilion_cauldron", "Vermilion Cauldron Canon", "朱雀丹火经", 3, 1.65, ["Fire"], { sectKey: "pillpavilion",
    perk: "Fire; refines as it gathers.", blurb: "Your body becomes the cauldron and your breath the flame." }),
  CM("glacial_moon", "Glacial Moon Soul Canon", "冰魄寒月典", 3, 1.75, ["Ice"], { sectKey: "frostpalace", strict: true, rootBonus: { iceroot: 0.20 },
    perk: "Strict Ice.", blurb: "The Palace's core canon, cold as the far side of the moon. Fire-rooted fools have frozen solid attempting it." }),
  CM("star_river", "Star River Mystic Canon", "星河玄典", 3, 1.70, ["Void", "Light"], { sectKey: "starforge", rootBonus: { voidroot: 0.15 },
    perk: "Void; star-river currents.", blurb: "Maps the river of stars onto your meridians and lets it flow." }),
  CM("golden_crow", "Golden Crow Sun-Fire Art", "金乌焚天诀", 3, 1.70, ["Fire"], { strict: true,
    perk: "Strict Fire.", blurb: "A sun-worshippers' art lost for an age. Water and ice roots are boiled away by it." }),
  CM("abyssal_tide", "Abyssal Tide Scripture", "玄冥真水经", 3, 1.65, ["Water", "Ice"], {
    perk: "Water; deep currents.", blurb: "Drawn from the trench-temples of the sea. Your qi runs heavy and endless as the abyss." }),
  CM("purple_thunder", "Purple Thunder Heavenly Art", "紫霄雷法", 3, 1.75, ["Lightning", "Thunder"], { strict: true, rootBonus: { thunderroot: 0.18 },
    perk: "Strict Lightning.", blurb: "Each breath calls a sliver of the sky's own lightning into the dantian." }),
  CM("great_earth", "Great Earth Mountain Canon", "厚土镇岳经", 3, 1.60, ["Earth"], {
    perk: "Earth; unshakable.", blurb: "Your dantian becomes a sealed mountain. Slow to stir — impossible to topple." }),
  CM("tempest_heart", "Nine-Tempest Heart Canon", "九天罡风经", 3, 1.60, ["Wind"], {
    perk: "Wind; the high gales.", blurb: "Breath taken from the gales above the clouds, where no bird flies." }),
  // ---- Tier 4 · Heaven (天阶) ----
  CM("dao_heart_canon", "Great Dao Heart Canon", "大道心经", 4, 1.90, ["Any"], { sectKey: "cloudmist",
    perk: "Universal; the heart of the dao.", blurb: "A canon that asks only that you breathe with the dao itself. Every root may walk it." }),
  CM("primordial_five", "Primordial Five-Phase Creation Canon", "鸿蒙五行造化经", 4, 2.10, ["Balanced"], { sectKey: "fiveelem",
    perk: "Five-element creation.", blurb: "The five phases are not cycled but forged into one. Waste roots have become legends on it." }),
  CM("sword_immortal", "Sword Immortal's Heart Canon", "剑仙心典", 4, 2.30, ["Metal"], { sectKey: "heavensword", strict: true, rootBonus: { swordroot: 0.25 },
    perk: "Strict Metal; sword immortal.", blurb: "Left by the sect's first Sword Immortal. Only Metal roots survive its first page." }),
  CM("phoenix_nirvana", "Vermilion Phoenix Nirvana Canon", "朱雀涅槃经", 4, 2.25, ["Fire"], { sectKey: "pillpavilion", strict: true,
    perk: "Strict Fire; rebirth in flame.", blurb: "Burn your qi to ash each night and rise from it fuller each dawn." }),
  CM("yin_absolute", "Absolute Yin Frozen Heaven Canon", "太阴冰天经", 4, 2.25, ["Ice", "Water"], { sectKey: "frostpalace", strict: true, rootBonus: { iceroot: 0.22 },
    perk: "Strict Ice/Water.", blurb: "Freezes heaven and earth qi into still crystal you may drink at leisure." }),
  CM("tide_moon", "Moon on the Returning Tide", "潮月诀", 4, 1.99, ["Water"], { sectKey: "tidecourt", blurb: "Match each breath to the ebb and surge of a moonlit estuary." }),
  CM("bell_breath", "Stone Bell Resonance", "石钟共鸣", 4, 2.05, ["Earth", "Metal"], { sectKey: "stonebell", blurb: "Hold the deep note of the monastery bell within the bones." }),
  CM("storm_wick", "Thunderwick Canon", "雷芯经", 4, 2.10, ["Lightning", "Fire"], { sectKey: "stormspire", blurb: "Draw lightning into a single unwavering point of light." }),
  CM("great_void_sutra", "Great Void Mirror Sutra", "太虚镜心经", 4, 2.20, ["Void"], { sectKey: "starforge", rootBonus: { voidroot: 0.22 },
    perk: "Void; the empty mirror.", blurb: "Polish the mind to an empty mirror; the Void pours into what is not there." }),
  CM("heavenly_tribulation", "Heavenly Tribulation Thunder Canon", "九霄神雷经", 4, 2.30, ["Lightning", "Thunder"], { strict: true, rootBonus: { thunderroot: 0.25 },
    perk: "Strict Lightning; tribulation-born.", blurb: "Written by one who drank a tribulation bolt and lived. Only lightning roots can bear its rhythm." }),
  CM("myriad_life", "Myriad Life Verdant Canon", "万灵青帝经", 4, 2.15, ["Wood", "Earth"], {
    perk: "Wood & Earth; life-giving.", blurb: "The Green Emperor's canon of ten thousand living things." }),
  // ---- Tier 5 · Immortal (仙阶) ----
  CM("immortal_canon", "Nine Heavens Immortal Canon", "九天仙经", 5, 2.60, ["Any"], {
    perk: "Universal immortal canon.", blurb: "Said to fall from the Nine Heavens once an age. It accepts any root — and takes it all the way." }),
  CM("five_emperors", "Five Emperors' Immortal Canon", "五帝仙经", 5, 2.90, ["Balanced"], {
    perk: "Five-element immortal canon.", blurb: "Five emperors, five phases, one immortal body." }),
  CM("void_sovereign", "Void Sovereign Immortal Scripture", "虚空帝经", 5, 3.00, ["Void"], { rootBonus: { voidroot: 0.30 },
    perk: "Void immortal canon.", blurb: "The scripture of one who walked out of the world through the gaps between moments." }),
  CM("chaos_genesis", "Primordial Chaos Genesis Art", "混沌开天诀", 5, 3.20, ["Chaos"], { strict: true, rootBonus: { chaos: 0.30 },
    perk: "Strict Chaos; only a Chaos root may begin.", blurb: "The art that split heaven from earth. Any root but Chaos is torn apart on the first breath." }),
  // ---- Imperial Court (宫廷) · the dynasty's guarded Heaven canon ----
  CM("imperial_dragon_canon", "Imperial Dragon Sovereign Canon", "皇极真龙经", 4, 2.05, ["Any"], { imperial: true, minRealm: 2, maxRealmHint: 9, buyPrice: 2400,
    perk: "Universal; resonates with Imperial Blood.", blurb: "Kept in the Forbidden Archive and granted only to peers of the Dragon Throne. Those of Imperial Blood feel the dynasty's Dragon Qi coil in answer to every breath." }),
];
export const CULTIVATION_METHOD_BY_KEY = Object.fromEntries(CULTIVATION_METHODS.map(m => [m.key, m]));
// Method alignment: devil-path canons are taught only within devil-path houses,
// cults and those whose karma has already sunk into the demonic. Orthodox and
// imperial families never pass them to a child (E.methodAlignmentOk applies this
// rule to the player and the NPC simulation alike).
export const DEVIL_PATH_BACKGROUNDS = ["demon"];
export const DEVIL_PATH_KARMA = -40;
export const methodIsDevilPath = key => !!CULTIVATION_METHOD_BY_KEY[key]?.devil;

// Each sect grants a starter breathing style on joining, and keeps higher-rank
// scriptures in its pavilion for contribution. [methodKey, minRank, contribution]
export const SECT_METHODS = {
  cloudmist:    { starter: "cloud_mist_breath",      scriptures: [["five_phase_circulation", 0, 25], ["cloud_sea", 2, 320], ["dao_heart_canon", 4, 1400]] },
  fiveelem:     { starter: "five_phase_circulation", scriptures: [["five_elements_cycle", 1, 120], ["nine_revolutions", 2, 360], ["primordial_five", 4, 1500]] },
  spiritbeast:  { starter: "beast_roar",             scriptures: [["stone_root", 0, 20], ["beast_king", 2, 340], ["myriad_life", 4, 1450]] },
  azure:        { starter: "green_sprout",           scriptures: [["azure_wood", 1, 140], ["myriad_wood", 2, 380], ["dao_heart_canon", 4, 1500]] },
  heavensword:  { starter: "iron_marrow",            scriptures: [["sword_qi", 0, 90], ["heaven_sword_heart", 2, 420], ["sword_immortal", 4, 1800]] },
  bloodcult:    { starter: "blood_sea",              scriptures: [["shadow_devour", 2, 380]] },
  pillpavilion: { starter: "ember_heart",            scriptures: [["pill_fire", 1, 130], ["vermilion_cauldron", 2, 380], ["phoenix_nirvana", 4, 1700]] },
  frostpalace:  { starter: "still_water",            scriptures: [["frost_moon", 1, 140], ["glacial_moon", 2, 400], ["yin_absolute", 4, 1700]] },
  tidecourt:    { starter: "still_water",           scriptures: [["cloud_sea", 2, 330], ["tide_moon", 4, 1380]] },
  stonebell:    { starter: "stone_root",            scriptures: [["nine_revolutions", 2, 360], ["bell_breath", 4, 1480]] },
  stormspire:   { starter: "lotus_breath",          scriptures: [["star_river", 2, 390], ["storm_wick", 4, 1560]] },
  starforge:    { starter: "star_gazing",            scriptures: [["star_river", 2, 420], ["great_void_sutra", 4, 1600]] },
};

// Lineage / institutional births arrive with a breathing method; humble and
// unaffiliated births have none and must seek one (sect, market, master, ruin).
export const BACKGROUND_STARTER_METHOD = {
  sect: "five_phase_circulation", noble: "five_phase_circulation", royal: "five_elements_cycle", imperial_heir: "five_elements_cycle",
  demon: "blood_sea", hermit: "lotus_breath", temple: "lotus_breath", scholar: "five_phase_circulation",
  fallen: "mortal_breathing", physician: "green_sprout",
  peasant: null, beggar: null, slave: null, hunter: null, nomad: null, corsair: null, merchant: null, martial: null,
};
// Houses with an ancestral lineage refine the family method to the child's root
// (an element-matched method of the same tier, if one suits better).
export const BACKGROUND_STARTER_ADAPTS = ["noble", "royal", "imperial_heir", "fallen", "hermit", "sect"];

// Five-phase overcoming & variant clashes (symmetric) used by method compatibility.
export const ELEMENT_CLASH = {
  Fire: ["Water", "Ice", "Metal"], Water: ["Fire", "Earth"], Ice: ["Fire"], Metal: ["Wood", "Fire"],
  Wood: ["Metal", "Earth"], Earth: ["Wood", "Water"], Dark: ["Light"], Light: ["Dark"],
};
// Kindred elements resonate partially (Ice is a child of Water, etc.).
// Imperial Court: the dynasty's canon is claimed for court favour by titled peers
// (Earl+), or by those of Imperial Blood from Viscount up.
export const IMPERIAL_METHOD_KEY = "imperial_dragon_canon";
export const IMPERIAL_METHOD_COST = 60;          // court favour
export const IMPERIAL_METHOD_MIN_RANK = 3;       // Earl
export const IMPERIAL_METHOD_BLOOD_MIN_RANK = 2; // Viscount, with Imperial Blood
// Cultivation Method → breakthrough: a deeper canon steadies the assault.
export const METHOD_BREAKTHROUGH_TIER_BONUS = { 1: 0, 2: 0, 3: 0.02, 4: 0.05, 5: 0.09 };
export const METHOD_BREAKTHROUGH_SUPREME_BONUS = 0.03;
export const METHOD_BREAKTHROUGH_CEILING_DRAG = 0.06;
// Calm orthodox canons ease Heart-Demon Haze each year; devil arts feed it when karma sours.
export const CALM_METHOD_KEYS = ["lotus_breath", "still_water", "azure_wood", "myriad_wood", "dao_heart_canon", "cloud_sea", "cloud_mist_breath", "great_void_sutra", "immortal_canon"];
export const ELEMENT_KIN = { Ice: ["Water"], Water: ["Ice"], Lightning: ["Thunder"], Thunder: ["Lightning"], Wind: ["Wood"] };
