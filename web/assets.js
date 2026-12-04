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
