/* The Nine Heavens — Grand Codex (万象典籍) Encyclopedia Lore & Wiki Articles (Gemini).
 *
 * Pure narrative & encyclopedic reference data. Inline wiki links use the
 * syntax [[article_id|Display Label]] (or [[article_id]]), parsed and cross-
 * linked by web/codex.js together with all auto-generated data.js entries.
 *
 * Canonical auto-generated entry ID conventions (built by web/codex.js):
 *   realm:<0..10>, bodyrealm:<0..8>, root:<key>, physique:<key>, bg:<key>,
 *   destiny:<key>, omen:<index>, synergy:<key>, star:<key>, grade:<key>,
 *   method:<key>, tech:<key>, move:<key>, artifact:<key>, sect:<key>,
 *   dao:<key>, clanrank:<0..4>, noble:<0..7>, decree:<key>, house:<key>,
 *   mortal:<key>, region:<key>, era:<key>, bloodline:<key>, beast:<key>,
 *   flame:<key>, insect:<key>, pill:<key>, talisman:<key>, formation:<key>,
 *   landmark:<key>, saga:<key>.
 */

export const CODEX_CATEGORIES = [
  { id: "guides",      name: "Core Guides",          cn: "入门总纲", blurb: "How cultivation, breakthroughs, stats, deeds, and the living cosmos fit together." },
  { id: "realms",      name: "Realms & Body",        cn: "境界炼体", blurb: "The eleven Qi Realms to Immortal Ascension and the eight playable Body-Tempering stages." },
  { id: "birth",       name: "Birth & Destiny",      cn: "天命根骨", blurb: "Spiritual roots, physiques, origins, innate destinies, omens, natal stars, and genetics." },
  { id: "methods",     name: "Cultivation Methods",  cn: "功法吐纳", blurb: "Breathing styles across five tiers, elemental root affinity, and acquisition routes." },
  { id: "combat",      name: "Arts & Arms",          cn: "武技兵器", blurb: "Martial techniques, weapon-gated forms, movement arts, and tactical grid combat." },
  { id: "daos",        name: "Daos & Arcana",        cn: "大道玄法", blurb: "The twelve Great Daos, bloodlines, heavenly flames, spirit swarms, and soul avatars." },
  { id: "sects",       name: "Great Sects",          cn: "宗门道统", blurb: "The twelve great orthodox, neutral, and demonic mountain gates across the realm." },
  { id: "clans",       name: "Clans & Imperial Court", cn: "世家朝堂", blurb: "Ancestral clan ranks, rival houses, noble peerage, Dragon Qi, and imperial decrees." },
  { id: "world",       name: "World & Mortals",      cn: "山海凡尘", blurb: "Regions, world eras, mortal trades, landmarks, calamities, and NPC society." },
  { id: "crafting",    name: "Alchemy & Formations", cn: "丹器阵符", blurb: "Pills, artifacts, weapons, talismans, formations, and cave abode grottos." },
  { id: "sagas",       name: "Sagas & Legacy",       cn: "奇遇传承", blurb: "Multi-year storylines, Abyssal Chasm, Starfall, Spirit-Wills, and reincarnation." },
];

export const CODEX_ARTICLES = [
  {
    id: "guide_martial", title: "Strength, Agility & Endurance", cn: "武道根基", category: "combat",
    summary: "Open Character Sheet → Attributes to see how growth and tempering affect combat.",
    body: [
      "Each of these values is rounded to a whole point. Players and NPCs use the same formulas.",
      "**Strength** adds its value as a percentage of the combined base might of your qi and body realms. It equals 80% of Constitution plus 50% of Soul Sense plus 6 per body realm.",
      "**Agility** equals 60% of Fortune plus 40% of Soul Sense plus 2 per body realm. Divide by 3.6 for your base dodge percentage. Movement arts and equipment can raise it in battle.",
      "**Endurance** equals Constitution plus 10 per body realm. Every 10 points add 1% to battle HP, multiplying the benefit of a tempered body."
    ],
    related: ["guide_stats", "guide_body", "guide_grid_combat", "guide_heaven_board"]
  },
  {
    id: "guide_heaven_board", title: "Heaven Board & House Champions", cn: "天骄榜", category: "world",
    summary: "Find the strongest living cultivators in The Wider World → Heaven Board.",
    body: [
      "Sect masters, senior nobles and the imperial family can begin with decades of body tempering and advanced qi training. The board orders every living cultivator by power. No house owns a place in the top 25.",
      "Open Noble Houses to inspect each roster. The strongest living member represents the house in a duel. A death or ascension can change both the roster and the next champion."
    ],
    related: ["guide_npc_world", "guide_martial", "guide_clans"]
  },
  {
    id: "guide_throne", title: "Dragon Throne • Succession & Conquest", cn: "皇位继承", category: "clans",
    summary: "Grand Duke and Grand Duchess are peerages. Imperial Heir is a separate office.",
    body: [
      "A dynast shares the reigning house’s surname and imperial blood. Claim the throne at the capital at peerage rank 6, age 20, qi realm 6, 80 favour and 70 mandate. A succession opening lowers the requirements to age 16, realm 2, 40 favour and 50 mandate.",
      "Outside the reigning house, reach rank 6, age 20, realm 6, 80 favour and 95 mandate. Open Imperial Court → War for the Dragon Throne to inspect the ruler and defenders. You can spend one Pursuit deed to lead a campaign once a year.",
      "Victory founds your dynasty, costs 20 stability and adds 15 capital unrest. Retreat or defeat costs 20 mandate. You can die in battle. An abdicated ruler cannot reclaim the throne."
    ],
    related: ["guide_nobility", "noble:6", "office:heir", "office:sovereign", "guide_treasury"]
  },
  {
    id: "guide_treasury", title: "Imperial Treasury & Pill Prices", cn: "国库", category: "clans",
    summary: "Tax income and upkeep depend on the settlements of the realm.",
    body: [
      "Each settlement contributes its prosperity reduced by local unrest. Each year the treasury moves a tenth of the way toward sustainable reserves based on average output and stability. The most prosperous, peaceful realm can support a million spirit stones.",
      "Court relief restores 12 stability and removes 10 capital unrest. The Imperial Banners draw on the treasury and their power grows with reserves and stability. Your annual stipend is 120 stones. The clan treasury and your purse are separate.",
      "Market pills cost 1.5 times their base price at Mortal, rising by 0.15 per qi realm up to 3 times at Immortal Ascension. Era, local conditions and discounts still apply. Refining your own pills uses herbs."
    ],
    related: ["guide_nobility", "guide_world", "guide_crafting", "guide_throne"]
  },
  {
    id: "guide_proposals", title: "Political Marriage & Primary Consorts", cn: "联姻", category: "clans",
    summary: "Review offers in People, Imperial Court or Clan Hall → Noble Houses.",
    body: [
      "From age 18 a reigning sovereign or member of the imperial house may receive a marriage proposal every five years. A house at peace with you may offer an eligible unmarried adult who matches your preference, even when you already have a spouse.",
      "Inspect the candidate before answering. You have three years. Declining carries no penalty. Accepting creates a real marriage and a house alliance with 18 standing, 15 stones per year and a local market discount. Divorce breaks this pact. A separate pact arranged by the clan head does not marry your character.",
      "All spouses of the Sovereign are consorts. Choose who holds the primary seal at the capital under Imperial Court. The first living spouse takes over if that position opens. The heir is chosen separately."
    ],
    related: ["guide_romance", "guide_clans", "household:consort", "office:heir"]
  },
  /* ============================== Core Guides ============================== */
  {
    id: "guide_cultivation",
    title: "The Immortal Road (Qi Cultivation)",
    cn: "修仙吐纳",
    category: "guides",
    summary: "Drawing heaven-and-earth qi through your spiritual root using a compatible breathing method.",
    body: [
      "To walk the orthodox immortal path, a mortal must first pass the [[guide_awakening|Age-6 Awakening]] to reveal their [[guide_roots|Spiritual Root]]. Yet a root alone is only an uncarved channel — without an active [[guide_methods|Cultivation Method]], ambient qi slips through your fingers and all qi cultivation remains sealed.",
      "Once you circulate a compatible breathing style, your cultivation speed multiplies across your [[guide_roots|Spiritual Root]], [[guide_stats|Comprehension]], [[guide_methods|Method Tier & Root Compatibility]], [[guide_physiques|Physique]], [[guide_sects|Sect]] bonuses, [[guide_abode|Cave Abode]], [[guide_nobility|Dragon Qi]], [[guide_world|World Era]], and [[guide_birth|Birth Destinies]].",
      "Those born with [[root:none|Mortal Veins]] — or humble youths who have not yet found a breathing manual — are never helpless: [[guide_body|Body Cultivation]] tempers flesh and bone without needing a spiritual root or breathing scripture."
    ],
    tips: [
      "Upgrade your Cultivation Method before your realm outgrows its ceiling — a Mortal primer chokes progress past Foundation Establishment.",
      "Stacking a Spirit-Vein Cave Abode, an orthodox sect, and a Supreme-Resonance method multiplies cultivation dramatically."
    ],
    related: ["guide_methods", "guide_breakthrough", "guide_roots", "guide_body", "guide_deeds", "guide_abode"]
  },
  {
    id: "guide_realms",
    title: "The Eleven Realms of Ascension",
    cn: "十一重境",
    category: "realms",
    summary: "The complete ladder from Mortal dust through Qi Condensation, Golden Core, and Nascent Soul up to Immortal Ascension.",
    body: [
      "If you linger after ascension, Heavenly Suppression rises by 2 points each year, slowing qi cultivation. At 25 or more, an encounter with strained earth veins can let you seal your aura or spend 500 spirit stones for relief.",
      "Every qi cultivator climbs eleven monumental realms — from [[realm:0|Mortal]] and [[realm:1|Qi Condensation]] through [[realm:2|Foundation Establishment]], [[realm:3|Core Formation]], [[realm:4|Golden Core]], [[realm:5|Nascent Soul]], [[realm:6|Soul Transformation]], [[realm:7|Void Refinement]], [[realm:8|Body Integration]], and [[realm:9|Mahayana]] to [[realm:10|Immortal Ascension]].",
      "Each realm multiplies combat power, extends your natural lifespan, and unlocks new horizons: [[guide_sects|Great Sects]] open at Realm 1, [[guide_nobility|Court Access for Commoners]] and [[guide_avatars|Soul Avatars]] at Realm 4, [[guide_daos|Twelve Great Daos]] at Realm 5, and [[guide_legacy|Spirit-Will Inheritance]] at Realm 6+."
    ],
    tips: [
      "Tap any individual Realm entry in the Realms & Body category to inspect its exact lifespan ceiling, stage count, and breakthrough threshold."
    ],
    related: ["guide_cultivation", "guide_breakthrough", "guide_body", "realm:1", "realm:4", "realm:5", "realm:10"]
  },
  {
    id: "guide_breakthrough",
    title: "Breakthroughs & Heavenly Tribulation",
    cn: "破境渡劫",
    category: "guides",
    summary: "Crossing realm walls, surviving Heavenly Tribulation from Golden Core upward, and shedding mortal lifespan limits.",
    body: [
      "Every [[guide_realms|Qi Realm]] rises through stages until you meet a Realm Wall. Crossing it lengthens your lifespan, raises your combat might, and unlocks deeper systems — [[guide_daos|Great Daos]] at [[realm:5|Nascent Soul]], [[guide_abode|Pocket Grottos]] and [[guide_avatars|Soul Avatars]] from [[realm:4|Golden Core]], and finally [[realm:10|Immortal Ascension]].",
      "Your breakthrough odds draw on [[guide_stats|Comprehension, Fortune, and Soul Sense]], serenity ([[guide_stats|Happiness]]), Breakthrough Pills, [[guide_abode|Cave Abode]] grade, [[guide_nobility|Dragon Qi]], and your active [[guide_methods|Cultivation Method]] tier and compatibility. Pushing past a low-tier method's realm ceiling imposes bottleneck drag.",
      "From [[realm:4|Golden Core]] onward, Heaven notices your defiance and sends down a **Heavenly Tribulation (天劫)**. Choose your Tribulation Stance wisely, keep your [[guide_karma|Karma]] clean and your [[guide_dao_heart|Dao Heart]] steady, and clear any Enlightenment Heart-Wall before challenging the lightning."
    ],
    tips: [
      "Overfilling qi past 150% of the stage threshold adds +8% breakthrough odds.",
      "High-tier Earth, Heaven, and Immortal Cultivation Methods grant a passive breakthrough bonus — and Supreme Compatibility adds another +3%."
    ],
    related: ["guide_cultivation", "guide_methods", "guide_dao_heart", "guide_karma", "realm:4", "realm:10"]
  },
  {
    id: "guide_deeds",
    title: "Deeds, Seasons & Aging Up",
    cn: "岁时行事",
    category: "guides",
    summary: "How yearly Cultivation, Pursuit, and Social deed budgets separate daily action from the turning of years.",
    body: [
      "Every year grants three separate deed pools — **Cultivation**, **Pursuit**, and **Social** — three deeds of each. Spending deeds never ages you; you may cultivate, forge pills, visit the market, attend [[guide_nobility|Imperial Court]], or speak with kin freely until your pools are spent.",
      "Only **Age Up** turns the calendar forward by one year: refreshing all deeds, firing life events and [[guide_sagas|Multi-Year Sagas]], collecting [[guide_clans|Clan]] and [[guide_nobility|Fief]] tributes, advancing [[guide_npc_world|every NPC in the realm]], and drawing you one step closer to your lifespan ceiling."
    ],
    tips: [
      "Spend your Social and Pursuit deeds before aging up — unused deeds do not roll over into the next year.",
      "Watch your apparent lifespan ratio: breaking through to a higher realm or taking Longevity Pills renews your youth and delays twilight frailty."
    ],
    related: ["guide_cultivation", "guide_age_gating", "guide_stats", "guide_npc_world"]
  },
  {
    id: "guide_stats",
    title: "Core Attributes, Vitals & Standing",
    cn: "属性命格",
    category: "guides",
    summary: "The five innate pillars (Comprehension, Constitution, Soul Sense, Fortune, Charm), vitals, currency, and renown.",
    body: [
      "Five attributes shape growth. Your current scores and body realm also determine [[guide_martial|Strength, Agility and Endurance]].",
      "**Comprehension (悟性)** accelerates [[guide_cultivation|qi cultivation]], [[guide_breakthrough|breakthroughs]], and [[guide_daos|Dao insight]] (raised by Studying Scriptures). **Constitution (根骨)** drives [[guide_body|Body Cultivation]], battle stamina, and survival (raised by Training the Body). **Soul Sense (神识)** fuels combat qi pools, mental ward, [[guide_crafting|alchemy, forging, and talismans]] (raised by Tempering the Soul).",
      "**Fortune (气运)** sweetens crits, lucky finds, pill quality, and narrow escapes — rising with righteous [[guide_karma|Karma]] and darkening under sin. **Charm (魅力)** amplifies [[guide_karma|Fame]], ally command, sect recruitment, and [[guide_nobility|Imperial Court]] favor (raised via Refine Your Presence).",
      "**Vitals & Resources**: **Health** reaching zero is fatal; **Happiness** steadies breakthroughs and wards off heart-demons; **Spirit Stones (灵石)** and **Spirit Herbs (灵草)** power trade, alchemy, and estate growth."
    ],
    tips: [
      "Tap any stat chip, vital bar, or ⓘ row anywhere in the game for a quick hint with a direct link back into this Codex.",
      "Earning high Fame unlocks grand Monikers (名号) that grant active boons — equip your strongest epithet from your Character Sheet."
    ],
    related: ["guide_cultivation", "guide_karma", "guide_body", "guide_crafting", "guide_birth"]
  },
  {
    id: "guide_karma",
    title: "Karma, Fame, Monikers & Wanted Status",
    cn: "业力声望",
    category: "guides",
    summary: "How righteous merit and blood-soaked sin reshape Fortune, Tribulations, Monikers, and bounty hunters.",
    body: [
      "**Karma (业力)** weighs your deeds across the mortal and immortal worlds. Righteous merit raises Fortune, calms Heavenly Tribulations, wins warm regional sentiment, and crowns young Living Saints with a radiant golden halo while preserving their youthful appearance (only venerable elders wear the white-bearded sage portrait); deep sin attracts demonic whispers, darkens your portrait aura, invites [[guide_dao_heart|Heart-Demon Haze]], and marks you **Wanted** by orthodox bounty hunters.",
      "**Fame (声望)** measures how widely ten thousand li know your name — from Unknown up to Legendary. Fame amplifies invitations from [[guide_sects|Great Sects]], deepens [[guide_clans|Clan]] prestige, and unlocks **Monikers (名号)** reflecting your deeds, Daos, and alignment."
    ],
    tips: [
      "You can switch your active Moniker anytime in your Character Sheet to tailor its passive boon to cultivation, combat, or renown.",
      "Walking the demonic path is swift and fierce, but keep Heart-Demon Haze in check or enter the Heart-Demon Crucible before breaking through."
    ],
    related: ["guide_stats", "guide_dao_heart", "guide_breakthrough", "guide_sects"]
  },
  {
    id: "guide_body",
    title: "Body Cultivation (Tempering the Flesh)",
    cn: "炼体之道",
    category: "guides",
    summary: "A parallel martial road needing no spiritual root or breathing manual — the salvation of the rootless.",
    body: [
      "Eight breakthroughs take you from [[bodyrealm:1|Tempered Flesh]] through [[bodyrealm:7|Indestructible God-Body]] to [[bodyrealm:8|Immortal Sovereign Flesh]]. Each raises [[guide_martial|martial attributes]] alongside the realm’s own bonuses.",
      "Learn manuals in order under Cultivate → Body Cultivation. Each replaces the previous speed bonus. At your natural limit, reforge one step for 200 spirit stones times the square of your current body realm. Reforging raises the ceiling. You still need to train.",
      "Body tempering requires neither a [[guide_roots|Spiritual Root]] nor a [[guide_methods|Cultivation Method]]. Driven by [[guide_stats|Constitution]] and your [[guide_physiques|Physique]] (which sets your natural body limit), every body tier grants raw martial power, damage reduction, stamina, and extended lifespan — and stacks fully atop qi cultivation for dual-path masters.",
      "Mortal Veins awaken into a [[root:true_five|True Five Root]] upon reaching Indestructible God-Body. Rootless [[guide_npc_world|NPCs]] who reach that realm can earn it too."
    ],
    tips: [
      "If you are born humble without a Cultivation Method yet, temper your body early so you stay strong while hunting for your first breathing scroll.",
      "Body tempering also purges Pill Toxicity from your meridians."
    ],
    related: ["guide_cultivation", "guide_physiques", "guide_roots", "bodyrealm:1", "bodyrealm:8"]
  },
  {
    id: "guide_dao_heart",
    title: "Dao Heart, Heavenly Vows & Heart-Demons",
    cn: "道心心魔",
    category: "guides",
    summary: "Inner resolve, vows sworn before Heaven, and purging Heart-Demon Haze in the Crucible.",
    body: [
      "Your **Dao Heart (道心)** is the unshakable center of your will. A firm Dao Heart wards off mental arts in battle, steadies [[guide_breakthrough|Breakthroughs]], and resists demonic temptation.",
      "Breaking a **Heavenly Vow**, cultivating forbidden or Dark-affinity [[guide_methods|breathing styles]] under ill [[guide_karma|Karma]], or reckless shortcuts accumulates **Heart-Demon Haze (心魔浊气)**. High haze clouds your focus and sabotages breakthroughs. Purge it via Still the Heart, Ancient Pills, calm orthodox breathing methods, or by entering the **Heart-Demon Crucible (斩心魔)** to defeat your own inner shadow."
    ],
    tips: [
      "Calm orthodox breathing methods like Lotus Mind Breath gently ease Heart-Demon Haze every year.",
      "Clearing the Heart-Demon Crucible purges all accumulated haze and broken-vow stains at once."
    ],
    related: ["guide_breakthrough", "guide_karma", "guide_methods", "guide_daos"]
  },
  {
    id: "guide_age_gating",
    title: "Coming of Age & Social Maturity",
    cn: "年岁礼法",
    category: "guides",
    summary: "Why childhood, youth, and adulthood unlock social actions, court attendance, and clan leadership step by step.",
    body: [
      "In *The Nine Heavens*, an infant cannot negotiate loans, duel elders, or command a clan treasury. Both the player and [[guide_npc_world|world NPCs]] obey realistic age thresholds:",
      "• **Age 0–4**: Toddlers can only babble and bond with immediate family — stranger town interactions stay closed.\n• **Age 5–6**: Seeking elder guidance (5+), the [[guide_awakening|Awakening Ceremony]] (6), sparring, and seeking teachings (6+).\n• **Age 8–12**: Gifting stones and seeking a Master (8+), asking for financial help, taunts, and reconciliation (10+), formal duels and challenges (12+).\n• **Age 14**: Inner Clansman promotion and attending the [[guide_nobility|Imperial Court]].\n• **Age 16–18**: [[guide_clan_ranks|Clan leadership (Deacon+)]], teaching arts or imparting [[guide_methods|Cultivation Methods]], courtship, marriage, and dual cultivation (16+); trying for children (18+)."
    ],
    tips: [
      "Spend ages 0–5 enjoying childhood events and bonding with parents; once you awaken at 6, immediately check whether you possess a Cultivation Method."
    ],
    related: ["guide_awakening", "guide_deeds", "guide_romance", "guide_clan_ranks", "guide_nobility", "guide_npc_world"]
  },
  {
    id: "guide_kin_unions", title: "Family Unions & Dragon Vein Concord", cn: "近亲联姻 · 龙脉同契", category: "guides",
    summary: "Review a relative in People → Family to see your chances of passing on an inherited penalty.",
    body: [
      "Any two living adult relatives can form a union, including direct ancestors and descendants. Both must be at least 18. Your romance preference, the companion limit and existing marriages still apply. Reach 50 affinity to begin courtship and 55 to propose. A relative can decline.",
      "Each year, imperial elders have a 45% chance to recommend an eligible relative in People. Noble elders have a 15% chance. Following a recommendation is optional. NPC houses also favor internal matches, especially in the imperial line. [[guide_proposals|Political proposals]] from other houses continue separately.",
      "A child of a family union has a 95% chance to receive the available house bloodline. An heir who carries your line retains 90% of its purity. The [[guide_family_tree|family tree]] preserves parentage through marriage and divorce.",
      "The inherited penalty starts at 25% for parent and adult child or siblings, including half siblings. Other relatives start at 10%. Each affected parent adds 15 percentage points. The penalty reduces Constitution and Soul Sense by 20% and Genetic Potential by 12 points.",
      "**Dragon Vein Concord** travels with Imperial Blood. If either parent carries it, multiply the final risk by 0.2. The usual 25% becomes 5%, and 10% becomes 2%. Two carriers give the same protection as one. Existing traits stay with their bearers."
    ],
    related: ["guide_romance", "guide_genetics", "guide_family_tree", "guide_nobility", "guide_proposals"]
  },
  {
    id: "guide_romance",
    title: "Romance, Orientation & Courting Friends",
    cn: "情缘道侣",
    category: "guides",
    summary: "Choosing your romance preference, courting friends and peers into Dao Companions, wedding, dual cultivation, and raising heirs.",
    body: [
      "All backgrounds can enter [[guide_kin_unions|family unions]] from age 18. The family tree keeps the original relationship alongside marriage.",
      "An imperial household may receive [[guide_proposals|marriage proposals]] from noble houses. Choose a primary consort at the Imperial Capital.",
      "Matters of the heart open once you come of age (16+). You control your **Romance Preference (情缘取向)** — **Opposite Sex (异性)**, **Same Sex (同性)**, or **Any (不限)** — from birth and may update it anytime on your Character Sheet. Every random romance encounter, social mingle, and reborn bond honours your preference.",
      "You never have to rely on random chance to find love: befriend any cultivator or court official, build rapport, and choose **Confess feelings & court (倾心相求)** to let friendship (or a warmed-up rivalry at affinity 25+) blossom into romance. Court officeholders who become your Dao Companion retain their political office, peerage, and imperial standing seamlessly.",
      "Once affinity reaches 55+, propose marriage to share **Dual Cultivation**, invite your spouse to live at your [[guide_abode|Cave Abode]], trigger **Companion Resonance**, and bear children (age 18+) whose genomes inherit from both parents on your [[guide_family_tree|Family Tree]]."
    ],
    tips: [
      "Neutral social events such as Grand Banquets and Lantern Festivals introduce warm friends rather than forcing a partner — court them in People only if you choose.",
      "Higher Charm, striking appearance, and deeper friendship affinity sharply improve the odds that a friend accepts your confession."
    ],
    related: ["guide_age_gating", "guide_genetics", "guide_family_tree", "guide_abode", "guide_nobility", "guide_npc_world"]
  },
  {
    id: "guide_awakening",
    title: "The Age-6 Awakening Ceremony",
    cn: "六岁测灵",
    category: "guides",
    summary: "Pressing a child's palm to the testing-stone to unveil their Spiritual Root and open the immortal road.",
    body: [
      "Before age six, a child's [[guide_roots|Spiritual Root]] lies veiled beneath mortal fog (unless peeked on the Wheel of Fate). On your sixth birthday, the family brings out the Spirit Testing-Stone: if it shines, the gates of cultivation open; if it stays dull grey, [[guide_body|Body Cultivation]] remains your road.",
      "Your own [[guide_genetics|children]] automatically undergo their own Awakening Ceremony at age six too, revealing their inherited root, physique, bloodline, and Genetic Potential so you can nurture or impart your [[guide_methods|Cultivation Method]] to them."
    ],
    tips: [
      "After Awakening, visit the Cultivate tab immediately: humble backgrounds start with no Cultivation Method and must acquire one to begin gathering qi."
    ],
    related: ["guide_roots", "guide_cultivation", "guide_genetics", "guide_age_gating"]
  },

  /* ============================ Birth & Destiny ============================ */
  {
    id: "guide_birth",
    title: "Wheel of Fate, Destinies, Omens & Fate Grades",
    cn: "天命轮回",
    category: "birth",
    summary: "How Spiritual Root, Physique, Background, Birth Omen, Natal Star, Innate Destinies, and Birth Resonances weave your fate.",
    body: [
      "Every soul entering the Nine Heavens is shaped by seven interlocking pillars on the **Wheel of Fate**: your [[guide_roots|Spiritual Root]], [[guide_physiques|Physique]], [[guide_backgrounds|Origin Background]], **Birth Omen (异象命印)**, **Natal Constellation (生辰星宿)**, 2–3 **Innate Destinies (先天气运)**, and any rare **Birth Resonances (天生共鸣)** triggered when those traits harmonize.",
      "Together these yield your **Fate Grade (命品)** — Mortal, Earth-Blessed, Heaven-Chosen, Immortal Sovereign, or Chaos-Defying. Every birth modifier is wired directly into live gameplay (cultivation, breakthroughs, formations, talismans, starfall, markets, auctions, clans, dual cultivation, and ally command) without double-stacking.",
      "Every eight years, when the turning celestial sphere aligns with your **Natal Constellation**, **Natal Star Resonance** activates for the full year — surging cultivation, breakthroughs, crafting, and battle power."
    ],
    tips: [
      "On the Wheel of Fate you can lock your Name or Sex while re-rolling the rest of your destiny, and toggle Divine Spiritual Root to peek past the Age-6 veil.",
      "Reincarnating with Heavenly Favor gently lifts the rarity of Innate Destinies rolled on future lives."
    ],
    related: ["guide_roots", "guide_physiques", "guide_backgrounds", "guide_genetics", "guide_legacy"]
  },
  {
    id: "guide_roots",
    title: "Spiritual Roots (灵根)",
    cn: "先天灵根",
    category: "birth",
    summary: "Every root grade from Mortal Veins to the primordial Chaos and Heavenly Jade roots — setting cultivation speed, elemental affinities, rarity and root passives.",
    body: [
      "A cultivator's **Spiritual Root** determines both raw qi-gathering speed and elemental affinities (Metal, Wood, Water, Fire, Earth — plus Variant elements Ice, Lightning, Wind, Void, and Primordial Chaos). Fewer, purer elements channel qi far faster than muddled four- or five-element roots. Half of all births have Mortal Veins and False Five and Quad roots account for most of the rest; the primordial [[root:chaos|Chaos]] and [[root:heavenly_jade|Heavenly Jade]] roots are roots of myth. The exact odds of every root are tabulated below.",
      "Beyond base speed, rare roots carry distinct **Root Passives**: [[root:none|Mortal Veins]] gains +18% body tempering speed; [[root:swordroot|Sword-Bone Root]] sharpens Weapon Intent and crit; [[root:thunderroot|Heavenly Thunder Root]] softens tribulations; [[root:iceroot|Profound Ice Root]] cuts Heart-Demon Haze; [[root:voidroot|Void Spirit Root]] boosts Dao insight, dodge, and grotto discounts; [[root:chaos|Chaos Root]] harmonizes across every law; and [[root:heavenly_jade|Heavenly Jade Root]] carries every elemental affinity with a special mastery of Light.",
      "Your root's elements directly govern [[guide_methods_compat|Cultivation Method Compatibility]] — pairing a pure single-element or variant root with its matching Heaven or Immortal canon produces extraordinary velocity."
    ],
    tips: [
      "Chaos and Heavenly Jade are the pinnacle roots, both able to wield Primordial Chaos Genesis Art at Supreme Resonance; tap any root for its exact multiplier, odds and realm potential.",
      "Mixed roots (Triple/Quad/False Five) thrive with Five-Element Balanced breathing methods that cycle all phases without waste."
    ],
    related: ["guide_methods_compat", "guide_physiques", "guide_genetics", "root:heavenly_jade", "root:chaos", "root:voidroot", "root:swordroot", "root:none"]
  },
  {
    id: "guide_physiques",
    title: "Innate Physiques (体质)",
    cn: "先天体质",
    category: "birth",
    summary: "Thirteen bodily constitutions governing body cultivation ceilings, qi/soul multipliers, healing, and special battle traits.",
    body: [
      "The Mythic [[physique:jade_dragon|Jade Dragon Body]] and [[physique:immortal|Undying Golden Body]] can reach [[bodyrealm:8|Immortal Sovereign Flesh]] without reforging. Most mortals are born with an [[physique:ordinary|Ordinary Body]], yet rare souls inherit mythical constitutions such as the [[physique:yang|Nine-Yang Divine Body]], [[physique:yin|Grand-Yin Mystic Body]], [[physique:dao|Innate Dao Embryo]], [[physique:phoenix|Vermilion Phoenix Body]], [[physique:dragon|True Dragon Body]], or [[physique:immortal|Undying Golden Body]].",
      "Your physique multiplies body, qi, and soul growth, sets your natural [[guide_body|Body Cultivation]] limit, and can combine with matching roots, backgrounds, and destinies to awaken rare [[guide_birth|Birth Resonances]]."
    ],
    tips: [
      "For rootless characters, a Body Physique (Iron-Boned, Earth-Titan, Nine-Yang, Phoenix, True Dragon, or Undying Golden Body) lets you climb far higher in Body Cultivation — both as a player and as an NPC."
    ],
    related: ["guide_body", "guide_roots", "guide_birth", "physique:dao", "physique:dragon", "physique:immortal"]
  },
  {
    id: "guide_backgrounds",
    title: "Origin Backgrounds (出身)",
    cn: "世俗出身",
    category: "birth",
    summary: "Eighteen starting origins shaping your wealth, reputation, clan rank, nobility status, and whether you begin with a Cultivation Method.",
    body: [
      "**Birth family.** In Create Your Soul choose Noble Cultivation Clan to select a great house or a lesser house. Martial Clan can choose a local family or an independent faction. Nomad and Sea-Raider families live on the frontier. Fallen nobles descend from the founders of ruined orders and live in exile near their old seat.",
      "**House fortunes.** A family’s territory, spirit veins, prosperity, unrest, strength, parents and role in unification shape its standing and treasury. Each year, lands the family still controls pay into the treasury. Prosperity and rich veins raise that income, while unrest reduces it. Lesser houses start allied with their patron. Rivals can inherit old feuds. Follow House history from your Family Tree to see the founding records.",
      "**Inheritance.** The world seed fixes a house’s parents. Each child draws a [[guide_genetics|genome]] from both parents. Siblings can inherit different spiritual roots, physiques, looks and talents. Selecting a specific trait in the creator overrides its inherited roll.",
      "Where you are born sets your opening chapter in the Nine Heavens. Institutional and lineage births — [[bg:imperial_heir|Imperial Heir]], [[bg:royal|Imperial Bloodline]], [[bg:noble|Noble Clan]], [[bg:sect|Sect Disciple]], [[bg:demon|Demonic Scion]], [[bg:hermit|Hidden Master's Heir]], [[bg:temple|Temple Foundling]], [[bg:scholar|Scholar House]], [[bg:fallen|Fallen Noble]], and [[bg:physician|Physician's Child]] — begin with a fitting [[guide_methods|Cultivation Method]].",
      "Humble and unaffiliated births — [[bg:peasant|Peasant]], [[bg:beggar|Orphan]], [[bg:slave|Bond-Slave]], [[bg:hunter|Hunter]], [[bg:nomad|Nomad]], [[bg:corsair|Corsair]], [[bg:merchant|Merchant]], and [[bg:martial|Martial Clan]] — start with **no qi method** and must earn or buy their first breathing scripture after Awakening.",
      "Backgrounds also anchor your starting [[guide_clan_ranks|Clan Rank]] and [[guide_nobility|Nobility & Imperial Blood]]: [[bg:royal|Imperial Bloodline]] begins as Viscount with a Jade-Tile Compound, while the ultra-rare [[bg:imperial_heir|Imperial Heir]] holds the **Grand Duke or Grand Duchess** peerage atop a **Max-Tier Sovereign Dynasty Clan** (Immortal Dynasty Citadel) with the dynasty's vaulted heirlooms and the [[method:imperial_dragon_canon|Imperial Dragon Sovereign Canon]] awaiting Realm 2."
    ],
    tips: [
      "Humble births can obtain a cheap Mortal Breathing Primer at any town Market, claim their clan's ancestral method, study under a Master, or seize one from a roadside bookstall event."
    ],
    related: ["guide_methods", "guide_clans", "guide_nobility", "bg:imperial_heir", "bg:royal", "bg:noble", "bg:peasant"]
  },
  {
    id: "guide_genetics",
    title: "Genetics, Bloodlines & Heir Succession",
    cn: "血脉遗传",
    category: "birth",
    summary: "How parents pass spiritual roots, physiques, bloodlines, Imperial Blood, destinies, and Genetic Potential to children.",
    body: [
      "**A house teaches its own (家传功法).** When a child of yours awakens with a spiritual root, the house begins their instruction at once, and keeps raising them to better arts as they grow: your own methods, the clan's scriptures, the other parent's art, the [[method:imperial_dragon_canon|Imperial Dragon Sovereign Canon]] for those of imperial blood (from its own realm), and open primers up to what the house's standing affords — commoners the simplest, nobles more, the imperial house the most. A sect's guarded art stays with the sect, and a righteous house never hands down a devil art. A rootless child learns no qi method. An untitled child of the imperial house is of the **Imperial Clan (宗室)**, never a commoner.",
      "Every character — player and [[guide_npc_world|NPC]] alike — carries a heritable genome recording root grade, physique, core aptitude genes, ancestral [[guide_daos|Bloodline]], [[guide_nobility|Imperial Blood]], and heritable [[guide_birth|Innate Destinies]].",
      "When two cultivators bear a child, **Genetic Potential (根骨潜质, 0–100)** combines both parents' lineage quality across five tiers: Mundane, Promising, Gifted, Prodigious, and Heaven-Defying. Stronger parents can improve a child's ordinary root up to Dual and influence physique rarity, starting attributes, NPC cultivation pace, and breakthrough odds. Mortal Veins and prodigy roots keep their standard birth odds.",
      "At age six your children undergo [[guide_awakening|Awakening]]. Once grown, you can impart your active [[guide_methods|Cultivation Method]] directly to them, and when your life concludes, **Heir Succession** passes your clan headship, nobility peerage, bloodline, and methods down to the next generation."
    ],
    tips: [
      "Courting a high-realm or high-root Dao Companion pays dividends across generations — your children inherit both genomes.",
      "World NPCs pass on their traits through the same inheritance rules. Check Noble Houses in your clan hall to see which families are seeking an heir."
    ],
    related: ["guide_kin_unions", "guide_roots", "guide_awakening", "guide_clans", "guide_family_tree", "guide_legacy", "guide_npc_world"]
  },
  {
    id: "guide_family_tree",
    title: "Family Trees, Imperial Dynasties & Guiding Past Ceilings",
    cn: "家族世系·破境引渡",
    category: "clans",
    summary: "Shared dynasty surnames, multi-generation interactive Family Trees, and how higher-realm mentors shatter an NPC's innate realm ceiling.",
    body: [
      "Every lineage in *The Nine Heavens* shares a consistent house surname — including the **Imperial Dynasty (皇朝)** itself. All members of the ruling Imperial Family (the sitting Sovereign, Imperial Heir, imperial parents, siblings, and imperial-blooded scions) share the dynasty's surname, while Rival Noble Houses carry their ancestral house surname.",
      "Open the interactive **Family Tree (家族世系图)** from **People → Family**, the **Clan Hall**, or your **Character Sheet** to trace ancestors, parents, siblings, spouses, children, and grandchildren across generations. When you continue as an heir via [[guide_genetics|Heir Succession]], your previous character takes their place in the parent generation while older ancestors remain recorded.",
      "**Guiding NPCs Past Their Ceiling (逆天引渡)**: Every NPC's spiritual root sets an innate realm ceiling (for example, False Five Roots normally halt at Core Formation). However, a cultivator of a **strictly higher realm** may spend spirit stones and Dao insight via **Guide Past Ceiling** on a bonded companion, kin, or disciple approaching their limit — permanently lifting their realm ceiling by +1 realm (up to the mentor's own realm) so love and mentorship can defy even humble birth."
    ],
    tips: [
      "Tap any node on the Family Tree to jump straight to that person's Dossier — inspect their realm, ceiling, Cultivation Method, and Genetic Potential.",
      "Guiding a spouse, child, or disciple past their innate ceiling opens at age 16 whenever your realm exceeds theirs and they stand near their cap."
    ],
    related: ["guide_genetics", "guide_clans", "guide_nobility", "guide_npc_world", "guide_breakthrough"]
  },

  /* ========================== Cultivation Methods ========================== */
  {
    id: "guide_methods",
    title: "Cultivation Methods & Breathing Styles",
    cn: "功法吐纳",
    category: "methods",
    summary: "Five-tier breathing scriptures required to cultivate qi, governing speed, breakthrough bonuses, and realm ceilings.",
    body: [
      "Unlike martial combat [[guide_techniques|Techniques]], a **Cultivation Method / Breathing Style (功法·吐纳法)** is the foundational scripture that draws ambient heaven-and-earth qi into your dantian. **You cannot cultivate qi without an active, compatible method** — only one circulates at a time, though switching between known methods is free.",
      "Methods span five tiers: **Tier 1 Mortal (凡阶)**, **Tier 2 Profound (玄阶)**, **Tier 3 Earth (地阶)**, **Tier 4 Heaven (天阶)**, and **Tier 5 Immortal (仙阶)**. Higher tiers multiply cultivation speed dramatically, grant passive [[guide_breakthrough|Breakthrough]] bonuses (Earth +2%, Heaven +5%, Immortal +9%), and support higher realms without bottleneck drag.",
      "**How to Acquire Methods**:\n1. **Join a [[guide_sects|Sect]]** (every sect grants its starter breathing art on entry, and higher sect ranks unlock Earth/Heaven/Immortal canons).\n2. **Town Markets & Treasure Auctions** (affordable Mortal/Profound manuals, Earth manuals in rich cities, and rare Heaven/Immortal auction lots).\n3. **Ancestral [[guide_clans|Clan Hall]]** (claim your clan's ancestral method or enshrined vault manuals).\n4. **[[guide_nobility|Imperial Court]]** (titled peers and Imperial Bloodlines can claim the [[method:imperial_dragon_canon|Imperial Dragon Sovereign Canon]]).\n5. **Ruins, Secret Realms, Masters, Events, and Heirs/Spirit-Wills**."
    ],
    tips: [
      "Always inspect the live Root Compatibility badge before buying a manual at Market or bidding at an Auction.",
      "Dark-affinity methods gather qi swiftly but tick Heart-Demon Haze if your Karma is negative; calm orthodox methods soothe Haze each year."
    ],
    related: ["guide_methods_compat", "guide_cultivation", "guide_breakthrough", "guide_sects", "guide_clans", "guide_nobility"]
  },
  {
    id: "guide_methods_compat",
    title: "Root Affinity & Method Compatibility",
    cn: "灵根契合",
    category: "methods",
    summary: "How your Spiritual Root's elements interact with a Cultivation Method's affinities — from Supreme Resonance to Incompatible clashes.",
    body: [
      "Every [[guide_methods|Cultivation Method]] carries elemental affinities (`Any`, `Balanced` Five-Element, or specific elements like `Metal`, `Wood`, `Water`, `Fire`, `Earth`, `Ice`, `Lightning`, `Wind`, `Dark`, `Void`, or `Chaos`). Comparing your [[guide_roots|Spiritual Root]] against a method yields one of five grades:",
      "• **Supreme Resonance (天作之合 · ×1.38 + +3% breakthrough)**: Pure single-element, variant-root, or Chaos match (plus extra root-specific bonuses on signature canons).\n• **Harmonious (契合 · ×1.18)**: Your root shares the method's primary element, or a multi-element root runs a Five-Element Balanced method.\n• **Compatible (相容 · ×1.00)**: Universal (`Any`) methods, or nourishing Five-Element generating cycle.\n• **Strained (勉强 · ×0.60)**: Unaligned elements — sluggish qi flow and meridian friction.\n• **Incompatible (相冲 · ×0.00, unusable)**: Rootless cultivators, strict elemental clashes (e.g., pure Ice/Water attempting a strict pure-Fire scripture or vice versa), or non-Chaos roots attempting strict Primordial Chaos arts.",
      "Cultivators bearing **Imperial Blood** also enjoy a natural +1-step compatibility resonance with Imperial Dragon canons."
    ],
    tips: [
      "A Profound or Earth method at Supreme Resonance (×1.38) often outpaces a higher-tier method that is Strained (×0.60) for your root.",
      "NPC cultivators follow these exact same compatibility and tier-ceiling rules."
    ],
    related: ["guide_methods", "guide_roots", "guide_breakthrough", "method:chaos_genesis", "method:imperial_dragon_canon"]
  },

  /* ============================ Combat & Weapons =========================== */
  {
    id: "guide_techniques",
    title: "Combat Techniques & Movement Arts",
    cn: "斗法武技",
    category: "combat",
    summary: "Active battle spells, martial arts, sect signatures, custom forged arts, and light-body movement disciplines.",
    body: [
      "Combat **Techniques** expand your martial repertoire in both classic duels and [[guide_grid_combat|Tactical Grid Combat]], granting passive attack scaling, elemental strikes, defensive wards, sunder/execute finishers, and sect-exclusive signature arts.",
      "Drilling techniques raises mastery and hones **Weapon Intent (剑意)**, adding armor pierce and critical precision. High-realm masters can even forge bespoke **Custom Arts** and fuse elemental techniques.",
      "**Movement Arts (轻功)** speed overland travel across the realm map and boost combat evasion."
    ],
    tips: [
      "Check a technique's required weapon family before purchasing it at Market or learning it from your Sect.",
      "Unarmed palms, spirit spells, and body arts work bare-handed even without a weapon equipped."
    ],
    related: ["guide_weapons", "guide_grid_combat", "guide_sects", "guide_crafting"]
  },
  {
    id: "guide_weapons",
    title: "Weapon-Gated Arts & Weapon Families",
    cn: "兵器法诀",
    category: "combat",
    summary: "Why sword arts require an equipped Sword, saber arts require a Saber, and how all seven weapon families work.",
    body: [
      "A sword-mantra spoken with empty hands cannot cut steel. Every weapon artifact belongs to one of seven families — **Fist (拳)**, **Sword (剑)**, **Saber (刀)**, **Spear (枪)**, **Whip (鞭)**, **Axe (斧)**, or **Scythe (镰)** — visible as a badge in your Armory and at Markets.",
      "Equip [[artifact:jade_gauntlets|Jade Thread Gauntlets]] or [[artifact:vajra_gauntlets|Vajra Gauntlets]] to train Fist Intent and use [[tech:vajra_fist|Vajra Fist]] or [[tech:heaven_palm|Heaven-Engulfing Palm]]. An Imperial Heir can choose the fist inheritance at birth.",
      "Weapon-gated techniques (such as [[tech:sword_rain|Myriad Sword Rain]], [[tech:flowing_light|Flowing-Light Sword]], [[tech:azure_formation|Azure Sword Formation]], [[tech:heavensword_myriad|Ten-Thousand Swords Return]] requiring a **Sword**; [[tech:heaven_slash|Heaven-Splitting Sabre]] requiring a **Saber**; and [[tech:soul_reap|Soul-Reaping Scythe]] requiring a **Scythe**) are locked in both classic and tactical grid combat unless a matching weapon is equipped.",
      "This rule applies equally to [[guide_npc_world|NPC enemies]]: an opponent without a sword equipped cannot unleash sword arts against you."
    ],
    tips: [
      "When forging a custom weapon, its name determines its weapon family (or defaults to Sword) — match it to your favourite martial arts.",
      "Bare-handed palm, seal, and elemental techniques never require a weapon."
    ],
    related: ["guide_techniques", "guide_grid_combat", "guide_crafting", "tech:sword_rain", "tech:heaven_slash", "tech:soul_reap"]
  },
  {
    id: "guide_grid_combat",
    title: "Tactical Grid Combat & Allies",
    cn: "战阵斗法",
    category: "combat",
    summary: "Positioning, terrain hazards, flanking, knockback, Dao domains, battle arrays, and fighting alongside allies.",
    body: [
      "Major battles unfold on a tactical hex/square grid featuring elemental terrain, pillars, flame hazards, flanking bonuses, ranged projectiles, and knockback collisions. Your [[guide_techniques|Techniques]] project distinct area shapes (single-target, line, cone, ring, or blast) while respecting [[guide_weapons|Weapon Gates]].",
      "You need not fight alone: bonded **Spirit Beasts**, **Battle Puppets**, **Soul Avatars**, **Dao Companions**, and **Spirit-Insect Swarms** take the field alongside you, amplified once by ally-command birth modifiers and Battle Arrays."
    ],
    tips: [
      "Knock foes into terrain hazards or pinch them with your Spirit Beast or Soul Avatar for flanking damage.",
      "Unleash your once-per-battle Bloodline Burst, Dao Domain, or Swarm Strike to swing boss fights and sect wars."
    ],
    related: ["guide_techniques", "guide_weapons", "guide_daos", "guide_avatars"]
  },

  /* ============================ Daos & Arcana ============================== */
  {
    id: "guide_daos",
    title: "The Twelve Great Daos & Bloodlines",
    cn: "大道血脉",
    category: "daos",
    summary: "Comprehending cosmic laws from Nascent Soul upward and awakening dormant Ancestral Bloodlines.",
    body: [
      "Upon reaching [[realm:5|Nascent Soul]], the veil lifts on the **Twelve Great Daos** — Body, Sword, Flame, Space, Time, Vitality, Slaughter, Karma, Void, Thunder, Devouring, and Dreams. Every learned law stays active. The Dao of the Body grants power without a breakthrough bonus. Comprehending and deepening a Dao through its mastery tiers grants unique battle modifiers, breakthrough scaling, and manifest **Dao Domains** in combat.",
      "Alongside Daos, ancient **Ancestral Bloodlines (血脉)** can be awakened and purified with Star-Cores or Beast Cores, granting passive cultivation and attack power, a once-per-battle Bloodline Burst, and heritable lineage power for your [[guide_genetics|children]]."
    ],
    tips: [
      "Variant and Chaos roots naturally accelerate Dao insight and bias comprehension toward matching laws.",
      "Awakening an Ancestral Bloodline lifts the cultivation realm cap of your future descendants."
    ],
    related: ["guide_breakthrough", "guide_genetics", "guide_grid_combat", "dao:sword", "dao:time", "dao:chaos"]
  },
  {
    id: "guide_avatars",
    title: "Spirit Beasts, Swarms, Puppets & Soul Avatars",
    cn: "灵兽化身",
    category: "daos",
    summary: "Raising spirit beasts, cultivating Gu insect swarms, forging battle puppets, and splitting a Soul Avatar.",
    body: [
      "High-realm immortals multiply their reach through bound allies: tame **Spirit Beasts** whose traits shape feeding and combat; rear rare **Spirit-Insect Swarms (灵虫)** in your [[guide_abode|Cave Abode]] for alchemy/garden/appraisal boons and a battlefield Swarm Strike; and craft **Battle Puppets** to guard your flanks.",
      "From [[realm:4|Golden Core]] upward, you may split off a **Soul Avatar (身外化身)** using Spirit Stones and Star-Cores or Nether-Essence — assigning it to Co-Cultivate, Tend Furnace & Fields, Scout the realm, or Fight beside you."
    ],
    tips: [
      "Keep your Spirit Beast well-fed and bonded — high bond unlocks beast-boon synergies and stronger battlefield strikes.",
      "Pocket Grottos accelerate both Spirit Beast growth and Spirit-Garden herb yields."
    ],
    related: ["guide_abode", "guide_grid_combat", "guide_crafting", "guide_abyss"]
  },

  /* ========================= Institutions & Power ========================== */
  {
    id: "guide_sects",
    title: "Great Sects & Mountain Gates",
    cn: "十二大宗门",
    category: "sects",
    summary: "Joining one of the twelve sects, earning contribution, learning sect breathing methods and signature arts, or founding your own sect.",
    body: [
      "Twelve **Great Sects** dominate the cultivation landscape — spanning righteous, neutral, and demonic alignments from the humble [[sect:cloudmist|Cloud Mist Sect]] to elite bastions like [[sect:heavensword|Heavenly Sword Sect]] and [[sect:starforge|Starfall Observatory]].",
      "On a generated continent, founding traditions shape the first roster. **Open Gates** schools draw more outer disciples, **Inner Lineage** schools train more core disciples, and a **Council of Elders** seats two extra elders. New schools include the [[sect:tidecourt|Returning Tide Court]], [[sect:stonebell|Stone Bell Monastery]] and [[sect:stormspire|Storm Lantern Spire]].",
      "Joining any sect immediately imparts its entry [[guide_methods|Cultivation Method]], grants a cultivation speed bonus and yearly stipend, and opens the **Scripture Pavilion** where contribution buys higher-tier breathing canons and sect-exclusive combat [[guide_techniques|Techniques]].",
      "Sects are living institutions that form alliances, wage wars, raid rivals, and rise or shatter over decades. High-realm experts may even break away and found their own Sovereign Sect.",
      "No sect is beyond reach: any strong cultivator may lay siege to one, alone or with allies and the Imperial Banners, and a broken sect can be eradicated outright — see [[guide_sect_campaigns|Sect Campaigns & Eradication]]."
    ],
    tips: [
      "Every sect requires at least Realm 1 (Qi Condensation) and a minimum root tier to join — humble mortals must first find a starter breathing method and reach Qi Condensation.",
      "From Core Disciple onward, sect promotions require passing a trial-by-combat against a rank guardian."
    ],
    related: ["guide_methods", "guide_techniques", "guide_clans", "guide_sect_campaigns", "sect:cloudmist", "sect:azure", "sect:heavensword"]
  },
  {
    id: "guide_clans",
    title: "Ancestral Clans & Rival Houses",
    cn: "世家宗祠",
    category: "clans",
    summary: "Building your generational noble house, upgrading halls, storing heirlooms, mentoring kinsmen, and dealing with rival houses.",
    body: [
      "Your **Ancestral Clan (世家)** is a generational pillar that endures across heirs. Inside the **Clan Hall**, upgrading your compound from Cottage up to an **Immortal Dynasty Citadel** boosts your cultivation speed directly (+8% / +18% / +32% / **+55%** at Tier 4) and steadies breakthroughs (up to +4%), letting a Sovereign Dynasty Clan rival and surpass [[guide_sects|great sects]] without ever joining one. You can also meditate inside your **Ancestral Spirit-Array (宗祠灵阵修行)**, store heirlooms in the Clan Vault, enshrine [[guide_methods|Cultivation Methods]] and combat manuals for descendants, nurture kinsmen, and seal alliances or marriage pacts with **Rival Noble Houses**.",
      "Authority inside your house is never handed out for free — it is governed strictly by your [[guide_clan_ranks|Clan Rank]]."
    ],
    tips: [
      "Enshrining a high-tier Cultivation Method in the Clan Hall lets both your kinsmen and your future heirs claim it.",
      "**People → Family → Clan members** lists the same retainers as the Clan Hall. Open a member to see their kinship, affection, spiritual root, innate destiny and natal star. Imperial relatives also appear among the peers at Court. Holding office or becoming a disciple keeps their original identity and training.",
      "Each child draws traits from both parents. Retainers without recorded parents receive their own birth rolls. Selecting a Heavenly Jade Root for yourself leaves your relatives’ roots unchanged.",
      "Your clan's kinsmen and rival-house NPCs actively cultivate, earn contribution, and climb clan ranks alongside you."
    ],
    related: ["guide_clan_ranks", "guide_nobility", "guide_genetics", "guide_methods", "guide_npc_world"]
  },
  {
    id: "guide_clan_ranks",
    title: "Clan Ranks & House Authority",
    cn: "族中地位",
    category: "clans",
    summary: "Climbing from Clansman to Patriarch/Matriarch to unlock the Clan Vault, Treasury, Kinsmen nurturing, Hall upgrades, and Marriage Pacts.",
    body: [
      "Every clan enforces a five-tier hierarchy — [[clanrank:0|Clansman]] → [[clanrank:1|Inner Clansman]] → [[clanrank:2|Deacon]] → [[clanrank:3|Elder]] → [[clanrank:4|Patriarch / Matriarch]].",
      "• **Clansman (Rank 0)**: May remit stones, worship the ancestors, patrol borders, defend against crises, and claim the clan's Tier-1 ancestral breathing method.\n• **Inner Clansman (Rank 1, age 14+)**: Opens the Heirloom Vault, scripture bestowal, enshrined clan methods, and rebuilding the house.\n• **Deacon (Rank 2, age 16+)**: Opens Clan leadership — nurturing kinsmen, drawing treasury stipends, and hosting the Coming-of-Age Trial.\n• **Elder (Rank 3, age 16+)**: Raises Ancestral Hall tiers, recruits Clan Prodigies, enshrines Cultivation Methods, conducts diplomacy, and duels rival champions.\n• **Patriarch / Matriarch (Rank 4, age 16+)**: Seals Marriage Alliances and constructs the Grand Manor and Citadel.",
      "Earn Clan Contribution by remitting stones, patrolling, worshipping, and aiding house crises, then petition for promotion once you meet the realm, standing, and age thresholds."
    ],
    tips: [
      "Cultivating-house origins (Martial, Fallen, Noble, Royal) start as Inner Clansmen once they reach age 14; heirs who succeed to the house inherit the Patriarch/Matriarch seat."
    ],
    related: ["guide_clans", "guide_age_gating", "clanrank:0", "clanrank:2", "clanrank:4"]
  },
  {
    id: "guide_nobility",
    title: "Nobility, Imperial Blood & The Imperial Court",
    cn: "爵位朝堂",
    category: "clans",
    summary: "Climbing the dynasty's eight-tier peerage seated at the Imperial Capital, taxing fiefs, issuing decrees, serving as State Preceptor, and ruling from the Dragon Throne.",
    body: [
      "Running alongside [[guide_sects|Sects]] and [[guide_clans|Clans]] stands the **Imperial Court (朝堂)** — a lasting institution anchored at the **Imperial Capital (帝都)** on the [[guide_world|World Map]]. Its eight ranks ascend from [[noble:0|Commoner]] through [[noble:1|Baron]], [[noble:2|Viscount]], [[noble:3|Earl]], [[noble:4|Marquis]], [[noble:5|Duke]], and [[noble:6|Grand Duke or Grand Duchess]] to [[noble:7|Imperial Sovereign]]. Six persistent **Court Offices** — Sovereign, Imperial Heir, Grand Chancellor, Imperial Marshal, State Preceptor, and Imperial Censor — plus the **Royal Household** (Empress Consort, Empress Dowager, Dowager Consort, Grand Retired Sovereign, Imperial Princes & Princesses) are held by real living figures stationed at the Capital in formal imperial regalia, while Reign Years, Imperial Treasury, Realm Stability, Past Sovereigns, and Imperial Edicts persist across years and [[guide_legacy|heir succession]].",
      "There is only **one sitting Imperial Sovereign** at a time. Every member of the ruling house shares the dynasty's ancestral surname and appears across the Imperial Court, Capital City, and your [[guide_family_tree|Family Tree]]. When born as an [[bg:imperial_heir|Imperial Heir]], your own **Father is that sitting Imperial Sovereign** and you begin at the Imperial Capital as the designated heir of the Sovereign Dynasty Clan; when born to [[bg:royal|Imperial Bloodline]], your family belongs to a cadet branch of the same ruling house.",
      "**Imperial Blood (皇族血脉)** grants court access from age 14, speeds favour and mandate gain, discounts peerage petitions, lowers the Dragon Throne mandate threshold, resonates with the [[method:imperial_dragon_canon|Imperial Dragon Sovereign Canon]], and deepens **Dragon Qi (龙气)** — a single-stacked bonus to both [[guide_cultivation|cultivation speed]] and [[guide_breakthrough|breakthroughs]].",
      "Even **non-imperial prodigies** (age 14+) may be scouted by an Imperial Censor or apply at the Capital to enter **Imperial Court Service (朝廷供奉)** — unlocking the **Pavilion** for **Imperial Commissions (皇命差事)**, **Dragon-Vein Pool Cultivation (龙脉灵池)**, **Imperial Academy Lectures**, and the **Imperial Armory (内库兑换)** (Qi Pills, Breakthrough Pills, spirit supplies, techniques, and a Profound breathing canon). Titled peers also govern a **Fief** marked on the World Map, issue **Imperial Decrees**, and seek **Imperial Audience** with the Sovereign. In-person Palace actions require standing at the Imperial Capital (with a 1-click Journey button when afar). Once you ascend the **Dragon Throne**, you **Hold Court (临朝听政)**, manage the **Imperial Treasury**, elevate your Clan into the ruling dynasty, and **Bestow Peerages (封爵)** upon kin and allies."
    ],
    tips: [
      "Read [[guide_throne|Claims and Conquest]] before marching on the capital. The [[guide_treasury|Imperial Treasury]] pays for relief and campaigns. [[guide_proposals|Marriage proposals]] can secure lasting alliances.",
      "Visit the Imperial Capital on the World Map (or People → Clan & Court) to enter the Imperial Court, inspect the sitting Sovereign, or manage your Fief.",
      "If the sitting Imperial Sovereign passes away or abdicates, the designated Imperial Heir — always a member of the reigning house — gains an immediate succession opening; with no eligible dynast the throne falls into a succession crisis. As Sovereign you appoint, replace and dismiss the Chancellor, Marshal, Preceptor and Censor, and designate your Heir, from Imperial Court → Offices.",
      "Titled peers (Earl+, or Viscount+ with Imperial Blood) can claim the dynasty's Heaven-tier Imperial Dragon Sovereign Canon at Court."
    ],
    related: ["guide_clans", "guide_family_tree", "guide_world", "guide_methods", "guide_genetics", "guide_npc_world", "noble:1", "noble:7", "method:imperial_dragon_canon"]
  },

  /* =========================== World & Mortals ============================= */
  {
    id: "guide_world",
    title: "The Living Realm, Biomes & World Eras",
    cn: "山海天时",
    category: "world",
    summary: "Hex travel across five biomes, faction histories, regional prosperity & unrest, spirit veins, calamities, and turning World Eras.",
    body: [
      "The Nine Heavens spans **one continent across five biomes** — from the orthodox [[region:azuredomain|Azure Heartlands]] and herb-rich [[region:cloudmarsh|Misty Cloud Marsh]] to the [[region:frostpeaks|Ten-Thousand Frost Peaks]], deadly [[region:demonwastes|Demon-Haunted Wastes]], and ancient [[region:starfall|Starfall Frontier]]. Each settlement tracks live **Spirit Vein** grade, **Prosperity**, **Unrest**, **Regional Sentiment**, and buildable **World Landmarks**.",
      "**Travel by hex.** Choose Map & Travel in Pursuits. Reeds mark passable wetlands. Settlements stand on dry land connected to the capital. Tap a hex to preview the route, then Inspect to set out. Each adjacent hex costs one step. Your realm, body and best trained movement art set your steps per Pursuit deed. Trade roads and linked teleport arrays provide shortcuts. Continue a long journey after aging up. Older worlds keep their road maps.",
      "**The founding wars.** In Annals, open World history and choose a faction. The God Emperor united the interior, while four factions kept their independence along the coast. Lesser houses and sects swear to greater patrons. The Dominions layer shows local control, and Spirit veins reveals rich ground for cultivation.",
      "**Sealed ruins.** Four ancient orders fell during unification. Follow a ruin from the records or find the 封 seal on the map. Visit with Foundation Establishment or Body Realm 3 and spend one Pursuit deed to recover the keeper’s treasure. Each vault opens once across generations.",
      "**Return to a continent.** On the title screen, expand World. Use the same seed, size and history length for the same terrain and founding wars. The people of your lifetime roll separately.",
      "Across the centuries, the cosmos turns through five **World Eras (天时)** — [[era:abundance|Age of Abundance]], [[era:warring|Warring Era]], [[era:demontide|Demon Tide]], [[era:drought|Spiritual Drought]], and [[era:dawn|Dawn of Ascension]] — reshaping qi flow, market prices, calamity tides, and breakthrough odds."
    ],
    tips: [
      "Prosperous settlements stock Tier-3 Earth Cultivation Methods and richer Market goods; high Spirit Veins supercharge Cave Abodes.",
      "Quelling regional calamities earns vast Karma, Fame, and warm regional sentiment."
    ],
    related: ["guide_mortal_world", "guide_abode", "guide_npc_world", "region:azuredomain", "era:abundance", "era:dawn"]
  },
  {
    id: "guide_mortal_world",
    title: "The Mortal Majority & Rare Cultivators",
    cn: "凡人众生",
    category: "world",
    summary: "Why roughly four in five townsfolk are ordinary mortals practicing fourteen trades while unaffiliated cultivators are genuinely rare.",
    body: [
      "Immortals are needles hidden in ten thousand stalks of grass. Outside the mountain gates of the [[guide_sects|Great Sects]] and ancestral estates, roughly **80% of settlement residents are ordinary mortals (凡人)** — farmers, artisans, merchants, weavers, fishers, innkeepers, guards, scribes, herbalists, and magistrates who live out ordinary 60–85 year lifespans without ever touching qi.",
      "Unaffiliated wandering cultivators are intentionally rare. Mortals are excluded from the Heaven Board, sect feuds, and cultivation duels, and carry clear `Mortal` vs `Cultivator` badges and filters on Location and People screens — though a tiny fraction of mortals carry dormant spiritual roots and may rarely awaken onto the immortal road."
    ],
    tips: [
      "Use the Cultivators / Mortals filter pills inside any Location card to quickly find local cultivators or inspect the mortal populace."
    ],
    related: ["guide_world", "guide_npc_world", "guide_nobility", "guide_sects"]
  },
  {
    id: "guide_npc_world",
    title: "Living NPC Simulation",
    cn: "众生演道",
    category: "world",
    summary: "How every major system — cultivation methods, peerage, clan ranks, weapon gates, marriage, genetics, and destinies — runs for NPCs too.",
    body: [
      "The Nine Heavens does not revolve around the player alone. Hundreds of named NPCs across the realm obey the **same rules as you**:",
      "• **Cultivation Methods & Qi Gate**: Cultivating NPCs practice real breathing styles, scale by root compatibility and tier ceilings, and acquire or upgrade methods through sects, markets, ruins, auctions, and masters.\n• **Nobility & Clan Ranks**: Real NPC Barons through Dukes and a sitting Imperial Sovereign climb the court, draw Dragon Qi, and enter the World Chronicle; rival-house NPCs and your own clan kinsmen earn contribution and rise from Clansman to Patriarch/Matriarch.\n• **Weapons & Combat**: NPC combatants equip real weapons and obey [[guide_weapons|Weapon-Gated Techniques]] in both classic and grid battles.\n• **Families & Genetics**: Married world NPCs bear children using [[guide_genetics|inheritGenome]] who age, awaken at six, and carry forward bloodlines, destinies, and methods; rootless body-physique NPCs advance Body Realms."
    ],
    tips: [
      "Tap any NPC's name anywhere in the game to open their full Dossier — inspecting their active Cultivation Method, equipped Weapon, Peerage, Clan Rank, Body Realm, and Genetic Potential."
    ],
    related: ["guide_mortal_world", "guide_methods", "guide_nobility", "guide_clans", "guide_genetics", "guide_weapons"]
  },

  /* ========================== Crafting & Abodes ============================ */
  {
    id: "guide_abode",
    title: "Cave Abodes, Spirit Gardens & Pocket Grottos",
    cn: "洞府洞天",
    category: "crafting",
    summary: "Claiming a spirit-vein sanctuary for cultivation speed, herb gardens, seclusion, ward arrays, and folded Pocket Grottos.",
    body: [
      "Establishing a **Cave Abode (洞府)** on a rich Spirit Vein accelerates [[guide_cultivation|qi cultivation]], boosts [[guide_breakthrough|breakthrough odds]], yields yearly Spirit Stones and Herbs, unlocks **Closed-Door Seclusion**, and lets you raise protective **Ward Formations** and **Spirit Gardens**.",
      "From [[realm:4|Golden Core]] onward, high-tier abodes can fold space into a **Pocket Grotto (洞天)** — an inner cave-heaven that dilates time for seclusion, accelerates herb harvests and [[guide_avatars|Spirit Beast]] growth, and suppresses enemies in battle."
    ],
    tips: [
      "Pair a Cave Abode on a Grade 4–5 Spirit Vein with a Void Spirit Root or formation-skilled crafter for maximum discounts and speed."
    ],
    related: ["guide_cultivation", "guide_crafting", "guide_avatars", "guide_world"]
  },
  {
    id: "guide_crafting",
    title: "Alchemy, Artifact Forging, Talismans & Formations",
    cn: "丹器阵符",
    category: "crafting",
    summary: "Refining pills and ancient formulas, forging spirit weapons and natal treasures, inscribing talismans, and laying battle arrays.",
    body: [
      "Immortal crafts turn raw herbs, ores, and cores into decisive advantages:\n• **Alchemy (炼丹)**: Refine Qi, Healing, Breakthrough, Stat, and Longevity Pills — or unlock lost **Ancient Pill Formulas** and tame **Heavenly Flames** for higher-grade cauldrons. Watch **Pill Toxicity** and purge it with Body Tempering or rest.\n• **Artifact Forging (炼器)**: Forge custom weapons (respecting [[guide_weapons|Weapon Families]]), armor, and treasures, refine grades, awaken **Weapon Spirits**, and bind a **Natal Treasure** to your soul.\n• **Talismans & Formations (符阵)**: Inscribe single-use combat/ward talismans, craft **Battle Arrays**, and reinforce your [[guide_abode|Cave Abode]] wards."
    ],
    tips: [
      "Raising Soul Sense improves success rates across alchemy, forging, and talisman inscription.",
      "Interactive mini-games (Forge Anvil, Talisman Trace, Bagua Array, Ancient Cauldron) reward precision with bonus yield, quality, and cost discounts."
    ],
    related: ["guide_weapons", "guide_abode", "guide_stats", "guide_avatars"]
  },

  /* ============================ Sagas & Legacy ============================= */
  {
    id: "guide_abyss",
    title: "Abyssal Chasm, Secret Realms & Starfall",
    cn: "秘境星陨",
    category: "sagas",
    summary: "Delving the 9-floor Abyssal Chasm, themed Secret Realms, ancient ruins, and Starfall Meteor Craters.",
    body: [
      "Beyond peaceful seclusion lie perilous frontiers of fortune: **Ruins** and themed **Secret Realms** hide ancient jade slips containing Tier 2–5 [[guide_methods|Cultivation Methods]], treasures, and legacies.",
      "The **Abyssal Chasm (幽冥深渊)** descends nine subterranean floors rich in Nether-Essence (needed for [[guide_avatars|Soul Avatars]]), Spirit Stones, and lost Ancient Pill Formulas. Meanwhile, **Starfall Craters (星陨)** rain down meteoric Star-Cores that temper Ancestral Bloodlines and empower high-tier forging."
    ],
    tips: [
      "Always enter the Abyssal Chasm or high-tier Secret Realms with healing pills, fresh talismans, and a weapon matching your strongest techniques."
    ],
    related: ["guide_methods", "guide_avatars", "guide_crafting", "guide_sagas"]
  },
  {
    id: "guide_sagas",
    title: "Multi-Year Sagas & Branching Chronicles",
    cn: "奇遇长卷",
    category: "sagas",
    summary: "Storylines spanning years or decades whose choices echo across your life and the world's annals.",
    body: [
      "The Nine Tribulations unfold at the Cloud-Mirror Terrace. Your own reflection weighs your deeds. The upper realm remains distant until ascension, and no imperial summons from above interrupts the mortal journey.",
      "Unlike one-off encounters, **Multi-Year Sagas** unfold across three or more dramatic acts spaced over years — from the *Sword-Immortal's Inheritance* and *The Foundling* to *Trial of the Nine Tribulations*, *Abyssal Descent*, and *Nine Heavens Ascension*. Your choices in early acts reshape later climaxes, grant unique allies or treasures, and etch your legend into the **World Chronicle**."
    ],
    tips: [
      "Check the Sagas screen inside your Character Sheet / Journal to track active multi-year storylines and see what stage each has reached."
    ],
    related: ["guide_abyss", "guide_legacy", "guide_deeds"]
  },
  {
    id: "guide_legacy",
    title: "Reincarnation, Spirit-Wills & Samsara Vault",
    cn: "轮回传承",
    category: "sagas",
    summary: "Carrying Heavenly Favor, Sealed Spirit-Wills, Cultivation Methods, and Samsara Vault heirlooms into future lives.",
    body: [
      "An heir inherits the living map, dynasty, past battles, treaties of the inherited sect and time remaining on world events. The child keeps their own training. Household members appear under their new relationship to the heir.",
      "Death or Ascension is never the end of your tale. Every completed life earns **Heavenly Favor (天道眷顾)** that sweetens future [[guide_birth|Wheel of Fate]] rolls and unlocks meta boons.",
      "High-realm cultivators (Realm 6+) may **Seal a Spirit-Will Inheritance (封印道统)**, leaving behind their Dao echoes, arts, and pinnacle [[guide_methods|Cultivation Method]] for a future incarnation to rediscover. Heirlooms placed in the **Samsara Vault** endure across cycles, while **Heir Succession** lets you continue directly inside the same living world as your [[guide_genetics|child]]."
    ],
    tips: [
      "Before ascending at the Heavenly Gate or reaching twilight age, seal your Spirit-Will and enshrine your best Cultivation Method in your Clan Hall so nothing is lost."
    ],
    related: ["guide_birth", "guide_genetics", "guide_clans", "guide_methods"]
  },
];

// Every GLOSSARY key in web/ui.js maps directly to a canonical Codex entry ID.
export const GLOSSARY_TO_CODEX = {
  age:               "guide_deeds",
  deeds:             "guide_deeds",
  cultivationMethod: "guide_methods",
  cultivation:       "guide_cultivation",
  power:             "guide_stats",
  health:            "guide_stats",
  happiness:         "guide_stats",
  comprehension:     "guide_stats",
  constitution:      "guide_stats",
  soul:              "guide_stats",
  fortune:           "guide_stats",
  charm:             "guide_stats",
  karma:             "guide_karma",
  fame:              "guide_karma",
  monikers:          "guide_karma",
  stones:            "guide_stats",
  herbs:             "guide_crafting",
  region:            "guide_world",
  era:               "guide_world",
  wanted:            "guide_karma",
  breakthrough:      "guide_breakthrough",
  root:              "guide_roots",
  physique:          "guide_physiques",
  realm:             "realm:0",
  abode:             "guide_abode",
  body:              "guide_body",
  clanRank:          "guide_clan_ranks",
  nobility:          "guide_nobility",
  clan:              "guide_clans",
  concord:           "guide_kin_unions",
  bloodline:         "guide_daos",
  grotto:            "guide_abode",
  avatar:            "guide_avatars",
  weaponIntent:      "guide_techniques",
  insects:           "guide_avatars",
  haze:              "guide_dao_heart",
  abyss:             "guide_abyss",
  destinies:         "guide_birth",
  natalStar:         "guide_birth",
  omen:              "guide_birth",
  birthGrade:        "guide_birth",
  birthSynergy:      "guide_birth",
};
