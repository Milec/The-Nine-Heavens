import * as D from "./data.js";
import { SKILLS } from "./combat.js";

const url = (folder, file) => new URL(`./assets/${folder}/${file}.webp`, import.meta.url).href;
const escape = value => String(value).replace(/[&<>"']/g, ch =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const image = (src, alt, cls) =>
  `<img class="game-art ${escape(cls)}" src="${escape(src)}" alt="${escape(alt)}" width="256" height="256" decoding="async">`;

export function portraitUrlForNpc(npc = {}) {
  const female = npc.sex === "female" || (!npc.sex && /^(Mother|Sister|Daughter)$/.test(npc.kin));
  const identity = `${npc.title || ""} ${npc.name || ""} ${npc.kind || ""} ${npc.sectKey || ""}`;
  let face = "cultivator";
  if (npc.demonic || /demon|devil|bloodcult/i.test(identity)) face = "demon";
  else if (npc.role === "sectmaster" || /sect master/i.test(identity)) face = "sectmaster";
  else if (npc.role === "elder" || npc.role === "master" || /elder|abbot/i.test(identity)) face = "elder";
  else if (npc.age != null && npc.age < 7) face = "child";
  else if (npc.role === "companion") face = "companion";
  else if (npc.age != null && npc.age < 17 || npc.role === "disciple" && npc.age == null) face = "youth";
  else if (/sword|sabre|saber/i.test(identity) || npc.techniques?.some(key => /sword|flowing_light/.test(key))) face = "sword";
  else if ((npc.realm || 0) >= 6 || (npc.age || 0) >= 65) face = "elder";
  return url("portraits", `${face}_${female ? "f" : "m"}`);
}

export function portraitUrlForPlayer(c) {
  return portraitUrlForNpc({
    ...c,
    role: c.ownSect || c.sectKey && c.sectRank === 5 ? "sectmaster" : c.sectKey && c.sectRank >= 3 ? "elder" : "",
    demonic: c.age >= 7 && (c.karma <= -60 || c.sectKey === "bloodcult"),
  });
}

export function portraitHtml(src, alt = "", cls = "") {
  return image(src, alt, `portrait-art ${cls}`);
}

const slotIcons = {
  weapon: "weapon_sword", treasure: "treasure_gourd", robe: "robe_silk",
  headpiece: "headpiece_crown", boots: "boots_cloud", ring: "ring_jade",
};
const pillIcons = {
  qi: "pill_qi", heal: "pill_heal", body: "pill_heal", soul: "pill_qi",
  breakthrough: "pill_breakthrough", comprehension: "pill_qi", charm: "pill_heal",
  daoheart: "pill_qi", fortune: "pill_breakthrough", longevity: "pill_breakthrough",
};

function artifactIcon(key) {
  const art = D.ARTIFACT_BY_KEY[key];
  if (!art) return "treasure_gourd";
  const [, name, slot, grade] = art;
  if (slot === "weapon") {
    if (D.artifactElement(key) === "Dark" || /blood|demon|soul|devil/i.test(name)) return "weapon_demonic";
    if (!/sword|sabre|saber|blade/i.test(name)) return "weapon_heavy";
  }
  if (slot === "robe" && /armou?r|mail|plate|carapace/i.test(name)) return "robe_armor";
  if (slot === "treasure") {
    if (/mirror/i.test(name)) return "treasure_mirror";
    if (/pagoda|bell|seal|tower|crown/i.test(name) || D.ARTIFACT_GRADE_RANK[grade] >= 3) return "treasure_pagoda";
  }
  return slotIcons[slot];
}

function sundryIcon(key) {
  const name = key || "";
  if (/herb/i.test(name)) return "herb_spirit";
  if (/stone|shard/i.test(name)) return "stone_spirit";
  if (/charm|talisman/i.test(name)) return "talisman_charm";
  if (/foundation|breakthrough/i.test(name)) return "pill_breakthrough";
  if (/pill/i.test(name)) return "pill_qi";
  if (/lotion|salve/i.test(name)) return "pill_heal";
  if (/jade|pendant/i.test(name) && !/slip/i.test(name)) return "ring_jade";
  if (/sword|sabre|saber|blade/i.test(name)) return "weapon_sword";
  return "manual_scroll";
}

export function itemIconUrl(kind, key) {
  const icons = { talisman: "talisman_charm", herb: "herb_spirit", stone: "stone_spirit", manual: "manual_scroll" };
  const file = kind === "artifact" ? artifactIcon(key)
    : kind === "slot" ? slotIcons[key]
    : kind === "pill" ? pillIcons[key] || "pill_qi"
    : kind === "sundry" ? sundryIcon(key) : icons[kind];
  return url("items", file || "treasure_gourd");
}

export function itemIconHtml(kind, key, alt = "", cls = "") {
  const grade = kind === "artifact" ? D.artifactGrade(key) : null;
  return image(itemIconUrl(kind, key), alt, `item-art ${grade ? "grade-" + grade.toLowerCase() : ""} ${cls}`);
}

const skillById = Object.fromEntries(Object.values(SKILLS).map(skill => [skill.id, skill]));
const techStyles = {
  basic_breathing: "guard", five_beasts: "beast", spiritbeast_primal: "beast", moon_mirror: "moon",
  great_void: "void", heaven_slash: "sabre", mirror_parry: "light", vajra_body: "earth",
  cloudmist_veil: "water", fiveelem_cycle: "light",
};
const elementIcons = {
  Metal: "sword", Wood: "wood", Water: "water", Fire: "fire", Earth: "earth", Ice: "ice",
  Lightning: "lightning", Thunder: "lightning", Dark: "dark", Light: "light", Wind: "movement",
  Void: "void", Chaos: "void",
};

export function techIconUrl(skillOrKey) {
  const key = typeof skillOrKey === "string" ? skillOrKey : skillOrKey?.tech || skillOrKey?.id;
  const skill = typeof skillOrKey === "object" ? skillOrKey : SKILLS[key] || skillById[key];
  const style = D.MOVEMENT_BY_KEY[key] ? "movement" : techStyles[skill?.tech || key]
    || elementIcons[skill?.element] || (skill?.type === "defend" ? "guard" : skill?.type === "heal" ? "moon" : "strike");
  return url("techniques", `tech_${style}`);
}

export function techIconHtml(skillOrKey, alt = "", cls = "") {
  return image(techIconUrl(skillOrKey), alt, `tech-art ${cls}`);
}

/* ============================ splash cards ============================ */
export const EVENT_SPLASH_KEYS = [
  "ev_ambush", "ev_auction", "ev_awakening", "ev_bottleneck", "ev_calamity",
  "ev_childhood", "ev_duel", "ev_epiphany", "ev_festival", "ev_heart_demon",
  "ev_illness", "ev_marriage", "ev_romance", "ev_ruin", "ev_sect_hall",
  "ev_sect_war", "ev_spirit_spring", "ev_twilight", "ev_wandering_sage", "ev_wild_beast",
  "saga_alchemy", "saga_ancientclan", "saga_auctionhouse", "saga_beastking", "saga_bloodline",
  "saga_convergence", "saga_demonpath", "saga_foundling", "saga_heavenlytrial", "saga_plague",
  "saga_rebornbond", "saga_schism", "saga_sealedwill", "saga_severing",
  "saga_soulpoison", "saga_swordtomb", "saga_tragedy", "saga_tutelage",
];

export const DEED_SPLASH_KEYS = [
  "deed_alchemy", "deed_arena", "deed_boss_fight", "deed_call_to_arms",
  "deed_comprehend_dao", "deed_courtship", "deed_cultivate", "deed_defend_sect",
  "deed_drill_art", "deed_dual_cultivate", "deed_feud_duel", "deed_footwork",
  "deed_forge_art", "deed_hunt_beast", "deed_mingle", "deed_nemesis",
  "deed_odd_jobs", "deed_qi_pill", "deed_rankboard", "deed_refine_presence",
  "deed_rest", "deed_seclusion", "deed_secret_realm", "deed_sect_mission",
  "deed_sect_recruit", "deed_sect_war", "deed_skirmish", "deed_slay_demon",
  "deed_social_bond", "deed_still_heart", "deed_study_scriptures", "deed_take_disciple",
  "deed_talisman", "deed_teach_art", "deed_temper_body", "deed_temper_soul",
  "deed_tournament", "deed_train_body", "deed_travel", "deed_wander",
];

const EVENT_SPLASH_SET = new Set(EVENT_SPLASH_KEYS);
const DEED_SPLASH_SET = new Set(DEED_SPLASH_KEYS);

export const EVENT_SPLASH_MAP = {
  // 18 multi-year sagas (55 events)
  swordtomb_start: "saga_swordtomb", swordtomb_trial: "saga_swordtomb",
  swordtomb_master: "saga_swordtomb", swordtomb_haunt: "saga_swordtomb",
  foundling_start: "saga_foundling", foundling_lost: "saga_foundling",
  foundling_raise: "saga_foundling", foundling_grown: "saga_foundling",
  soulpoison_start: "saga_soulpoison", soulpoison_seek: "saga_soulpoison",
  soulpoison_crisis: "saga_soulpoison",
  tutelage_start: "saga_tutelage", tutelage_trial: "saga_tutelage",
  tutelage_graduation: "saga_tutelage",
  beastking_start: "saga_beastking", beastking_lost: "saga_beastking",
  beastking_trial: "saga_beastking", beastking_boon: "saga_beastking",
  sealedwill_start: "saga_sealedwill", sealedwill_pull: "saga_sealedwill",
  sealedwill_climax: "saga_sealedwill",
  schism_start: "saga_schism", schism_moot: "saga_schism", schism_resolve: "saga_schism",
  rebornbond_start: "saga_rebornbond",
  demonpath_start: "saga_demonpath", demonpath_deepen: "saga_demonpath",
  demonpath_climax: "saga_demonpath",
  bloodline_start: "saga_bloodline", bloodline_trial: "saga_bloodline",
  bloodline_climax: "saga_bloodline",
  tragedy_start: "saga_tragedy", tragedy_moot: "saga_tragedy", tragedy_crisis: "saga_tragedy",
  alchemy_start: "saga_alchemy", alchemy_trial: "saga_alchemy", alchemy_climax: "saga_alchemy",
  severing_start: "saga_severing", severing_trial: "saga_severing", severing_climax: "saga_severing",
  convergence_start: "saga_convergence", convergence_trial: "saga_convergence", convergence_climax: "saga_convergence",
  plague_start: "saga_plague", plague_trial: "saga_plague", plague_climax: "saga_plague",
  auctionhouse_start: "saga_auctionhouse", auctionhouse_trial: "saga_auctionhouse", auctionhouse_climax: "saga_auctionhouse",
  ancientclan_start: "saga_ancientclan", ancientclan_trial: "saga_ancientclan", ancientclan_climax: "saga_ancientclan",
  heavenlytrial_start: "saga_heavenlytrial", heavenlytrial_trial: "saga_heavenlytrial", heavenlytrial_climax: "saga_heavenlytrial",

  // Childhood & family
  child_bully: "ev_childhood", child_scripture: "ev_childhood", child_firstword: "ev_childhood",
  child_flyby: "ev_childhood", child_storyteller: "ev_childhood", child_lost: "ev_childhood",
  child_river: "ev_childhood", child_temple: "ev_childhood", child_lean_year: "ev_childhood",
  child_grandmother: "ev_childhood", child_jade_trinket: "ev_childhood",
  child_runaway_genius: "ev_childhood", youth_chores: "ev_childhood",
  parent_pride: "ev_childhood", youth_cliff_fall: "ev_childhood",
  youth_shadow_puppets: "ev_childhood", youth_stolen_bun: "ev_childhood",

  // Awakening & breakthroughs
  awakening: "ev_awakening", scout_visit: "ev_awakening", scout_follow_up: "ev_awakening",
  child_awakens: "ev_awakening", disciple_breakthrough: "ev_awakening",
  talisman_knack: "ev_awakening", bodyup: "ev_awakening", world_advance: "ev_awakening",

  // Illness, healing & wounds
  child_fever: "ev_illness", parent_illness: "ev_illness", wandering_healer: "ev_illness",
  old_wound_returns: "ev_illness", save_drowning_child: "ev_illness",
  youth_drowning_child: "ev_illness",

  // Festivals & banquets
  child_festival: "ev_festival", lantern_festival: "ev_festival", grand_banquet: "ev_festival",
  youth_festival_brawl: "ev_festival", admirer_gifts: "ev_festival",
  youth_kite_festival: "ev_festival", spirit_wine_brewer: "ev_festival",

  // Romance & spirits
  romance: "ev_romance", youth_firstcrush: "ev_romance", lover_neglected: "ev_romance",
  harem_jealousy: "ev_romance", fated_meeting: "ev_romance", fox_spirit: "ev_romance",
  companion_peril: "ev_romance", dlg_dao_companion_tea: "ev_romance",
  fox_spirit_inn: "ev_romance", dlg_ghost_bride: "ev_romance",

  // Marriage, children & dynasty
  marriage: "ev_marriage", have_child: "ev_marriage", grandchild: "ev_marriage",
  harem_harmony: "ev_marriage", bloodline_descendant: "ev_marriage",

  // Duels & martial rivals
  duel: "ev_duel", rival_disciple: "ev_duel", destined_rival: "ev_duel",
  nemesis_surge: "ev_duel", nemesis_taunt: "ev_duel", youth_competition: "ev_duel",
  youth_streetfight: "ev_duel", wandering_swordsman: "ev_duel", disciple_rivalry: "ev_duel",
  stone_giant_toll: "ev_duel", dao_domain_clash: "ev_duel", dlg_nemesis_parley: "ev_duel",
  youth_village_tournament: "ev_duel", underground_arena: "ev_duel",
  world_genius_challenge: "ev_duel", disciple_challenged: "ev_duel", dlg_sword_spirit: "ev_duel",

  // Ambushes, rogues & betrayal
  enemy_strikes: "ev_ambush", nemesis_ambush: "ev_ambush", bounty_hunter: "ev_ambush",
  robbed: "ev_ambush", poison_plot: "ev_ambush", framed_theft: "ev_ambush",
  betrayed_friend: "ev_ambush", dlg_captured_rogue: "ev_ambush", caravan_guard: "ev_ambush",
  herb_poachers: "ev_ambush", caravan_siege: "ev_ambush",

  // Ruins, relics & forbidden tomes
  ruin: "ev_ruin", treasure_map: "ev_ruin", cursed_relic: "ev_ruin",
  old_battlefield: "ev_ruin", immortal_inheritance: "ev_ruin",
  youth_forbidden_book: "ev_ruin", fake_manual: "ev_ruin",
  void_rift_bygone: "ev_ruin", inheritance_stele: "ev_ruin",
  immortal_corpse: "ev_ruin", dlg_ancient_stele_spirit: "ev_ruin",
  broken_formation: "ev_ruin", ghost_ship: "ev_ruin", ancient_bell: "ev_ruin",

  // Spirit springs, veins & alchemy windfalls
  spirit_spring: "ev_spirit_spring", spirit_vein: "ev_spirit_spring",
  abode_bloom: "ev_spirit_spring", drought_blessing: "ev_spirit_spring",
  era_abundance_tide: "ev_spirit_spring", alchemy_windfall: "ev_spirit_spring",
  effortless_pills: "ev_spirit_spring", dragon_vein_arbiter: "ev_spirit_spring",
  star_river_fishing: "ev_spirit_spring", mirror_lake: "ev_spirit_spring",
  thunderstruck_peach: "ev_spirit_spring", abode_vein_spirit: "ev_spirit_spring",
  dlg_wandering_alchemist: "ev_spirit_spring",

  // Epiphanies, stars & dao visions
  epiphany: "ev_epiphany", child_dream: "ev_epiphany", meteor_shower: "ev_epiphany",
  enlightenment_tree: "ev_epiphany", star_pavilion: "ev_epiphany", starlit_insight: "ev_epiphany",
  ascension_call: "ev_epiphany", era_dawn_sign: "ev_epiphany",
  prophetic_dream: "ev_epiphany", master_legacy: "ev_epiphany",
  time_eddy: "ev_epiphany", pocket_star: "ev_epiphany",
  heaven_will_whisper: "ev_epiphany", heaven_gate_threshold: "ev_epiphany",
  dlg_heavenly_envoy: "ev_epiphany", youth_whispering_well: "ev_epiphany",
  youth_comet_wish: "ev_epiphany", ascension_guardian: "ev_epiphany",

  // Bottlenecks & strain
  bottleneck: "ev_bottleneck", qi_deviation: "ev_bottleneck",
  reckless_cultivation: "ev_bottleneck", body_strain_high: "ev_bottleneck",
  closed_door_seclusion: "ev_bottleneck", qi_deviation_stranger: "ev_bottleneck",

  // Heart demons & dark whispers
  heart_demon_whisper: "ev_heart_demon", child_nightmare: "ev_heart_demon",
  seclusion_whisper: "ev_heart_demon", dlg_devil_bargain: "ev_heart_demon",
  karmic_reckoning: "ev_heart_demon", disciple_strays: "ev_heart_demon",
  karma_ledger: "ev_heart_demon", youth_graveyard_dare: "ev_heart_demon",

  // Auctions, gambling & trade
  auction: "ev_auction", auction_windfall: "ev_auction", gamble: "ev_auction",
  gambling_hall: "ev_auction", windfall: "ev_auction", traveling_merchant: "ev_auction",
  spirit_merchant: "ev_auction", dlg_merchant_haggle: "ev_auction", map_seller: "ev_auction",

  // Sect halls, elders & renown
  sect_invitation: "ev_sect_hall", elder_favor: "ev_sect_hall", sect_promotion: "ev_sect_hall",
  sect_glory: "ev_sect_hall", dao_debate: "ev_sect_hall", guest_elder: "ev_sect_hall",
  mentor_junior: "ev_sect_hall", grateful_disciple: "ev_sect_hall",
  grateful_clan: "ev_sect_hall", master_trial: "ev_sect_hall",
  emperor_tribute: "ev_sect_hall", sect_ancestor_portrait: "ev_sect_hall",
  grand_dao_debate: "ev_sect_hall", dlg_sect_elder_summons: "ev_sect_hall",
  sect_library_secret: "ev_sect_hall", sectwar_mediator: "ev_sect_hall",

  // Sect wars, raids & battles
  sect_war: "ev_sect_war", own_sect_raided: "ev_sect_war", rival_sect_challenge: "ev_sect_war",
  abode_raid: "ev_sect_war", mortal_war: "ev_sect_war", era_warring_band: "ev_sect_war",
  sectwar_refugees: "ev_sect_war",

  // Calamities, storms & demon tides
  demon_invasion: "ev_calamity", tribulation_omen: "ev_calamity", spirit_storm: "ev_calamity",
  natural_disaster: "ev_calamity", era_demontide_surge: "ev_calamity",
  era_drought_spring: "ev_calamity", mahayana_rejection: "ev_calamity",
  crimson_eclipse: "ev_calamity", world_demon_bounty: "ev_calamity",
  era_drought_hoarded_spring: "ev_calamity", era_demontide_bastion: "ev_calamity",

  // Spirit beasts & wilds
  child_creature: "ev_wild_beast", child_stray: "ev_wild_beast", save_villager: "ev_wild_beast",
  beast_forage_find: "ev_wild_beast", beast_peril: "ev_wild_beast",
  kind_beast_return: "ev_wild_beast", wild_beast_call: "ev_wild_beast",
  beast_egg: "ev_wild_beast",

  // Wandering sages, masters & taverns
  old_master: "ev_wandering_sage", youth_oddmentor: "ev_wandering_sage",
  wandering_monk_riddle: "ev_wandering_sage", beggar_immortal: "ev_wandering_sage",
  chess_immortal: "ev_wandering_sage", kindly_elder: "ev_wandering_sage",
  drinking_contest: "ev_wandering_sage", dlg_hermit: "ev_wandering_sage",
  make_friend: "ev_wandering_sage", prodigy_mirror: "ev_wandering_sage",
  void_wanderer: "ev_wandering_sage", youth_apprentice_offer: "ev_wandering_sage",
  rogue_teahouse: "ev_wandering_sage", wandering_puppeteer: "ev_wandering_sage",
  drunken_sword_saint: "ev_wandering_sage", chronicle_storyteller: "ev_wandering_sage",
  dlg_blind_fortuneteller: "ev_wandering_sage",

  // Twilight, reunions & quiet reflection
  twilight_serenity: "ev_twilight", twilight_frailty: "ev_twilight",
  twilight_visitor: "ev_twilight", old_friend: "ev_twilight", sibling_reunion: "ev_twilight",
  rival_reconcile: "ev_twilight", abode_guest: "ev_twilight", shunned: "ev_twilight",
  childhood_village: "ev_twilight", last_mortal_spring: "ev_twilight",
  dlg_mortal_kin_farewell: "ev_twilight", dlg_fallen_patriarch: "ev_twilight",
};

const RELATION_DEED_MAP = {
  court: "deed_courtship", propose: "deed_courtship", trychild: "deed_courtship",
  dual: "deed_dual_cultivate",
  teach: "deed_teach_art", seekteaching: "deed_teach_art",
  guide: "deed_teach_art", mguidance: "deed_teach_art", guidance: "deed_teach_art",
  spar: "deed_arena",
  duel: "deed_feud_duel", challenge: "deed_feud_duel",
  taunt: "deed_feud_duel", insult: "deed_feud_duel", harsh: "deed_feud_duel",
  breakup: "deed_feud_duel", expel: "deed_feud_duel",
  mission: "deed_sect_mission", bestow: "deed_sect_mission",
  recruit: "deed_sect_recruit",
  talk: "deed_social_bond", gift: "deed_social_bond", reconcile: "deed_social_bond",
  invite: "deed_social_bond", sendaway: "deed_social_bond",
  acquaint: "deed_social_bond", askhelp: "deed_social_bond", askmaster: "deed_social_bond",
};

export function eventSplashKey(eventOrId) {
  const id = typeof eventOrId === "string" ? eventOrId : eventOrId?.id || "";
  if (EVENT_SPLASH_MAP[id]) return EVENT_SPLASH_MAP[id];
  if (EVENT_SPLASH_SET.has(id)) return id;
  if (EVENT_SPLASH_SET.has(`saga_${id}`)) return `saga_${id}`;
  if (/^era_(abundance|dawn)/.test(id)) return "ev_epiphany";
  if (/^era_/.test(id)) return "ev_calamity";
  if (/^sect_rise_|^epithet_/.test(id)) return "ev_sect_hall";
  if (/^raid_|^sectwar_|^sectfall_/.test(id)) return "ev_sect_war";
  if (/^npc_death_|^quiet_/.test(id)) return "ev_twilight";
  if (/^karma_fortune_/.test(id)) return "ev_epiphany";
  if (/^annal_|^realm_tidings_/.test(id)) return "ev_wandering_sage";
  return "ev_twilight";
}

export function eventSplashUrl(eventOrId) {
  return url("events", eventSplashKey(eventOrId));
}

export function eventSplashHtml(eventOrId, caption = "", cls = "") {
  const src = eventSplashUrl(eventOrId);
  return `<div class="splash-card ${escape(cls)}"><img class="game-art splash-art" src="${escape(src)}" alt="" width="512" height="288" decoding="async"><span class="scene-frame" aria-hidden="true"></span>${caption ? `<span class="splash-cap">${escape(caption)}</span>` : ""}</div>`;
}

export function deedSplashKey(deedId) {
  if (DEED_SPLASH_SET.has(deedId)) return deedId;
  if (DEED_SPLASH_SET.has(`deed_${deedId}`)) return `deed_${deedId}`;
  if (RELATION_DEED_MAP[deedId]) return RELATION_DEED_MAP[deedId];
  return "deed_cultivate";
}

export function deedSplashUrl(deedId) {
  return url("deeds", deedSplashKey(deedId));
}

export function deedSplashBgHtml(deedId, cls = "") {
  const src = deedSplashUrl(deedId);
  return `<span class="splash-bg ${escape(cls)}" aria-hidden="true"><img class="game-art deed-art" src="${escape(src)}" alt="" width="512" height="288" decoding="async"></span>`;
}
