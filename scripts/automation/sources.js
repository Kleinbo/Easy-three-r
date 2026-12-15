import { MODULE_ID, SYSTEM_ID } from "../constants.js";

// The Chinese 3R compendium module is the content source for automation.
// Keys are the compendium pack names exposed by zzzzz_3r_chn.
export const CN_MODULE_ID = "zzzzz_3r_chn";
export const CN_PACKS = Object.freeze({
  classes: "classes",
  feats: "feats",
  classAbilities: "class-abilities",
  racialAbilities: "racial-abilities",
  spells: "spells",
  spellLike: "spell-like-abilities",
  items: "items",
  magicItems: "magicitems",
  weapons: "weapons-and-ammo",
  armor: "armors-and-shields",
  bestiary: "bestiary",
  conditions: "conditions",
  commonBuffs: "commonbuffs",
  spellItems: "spellItems"
});

export function packCollection(packName) {
  return `module.${CN_MODULE_ID}.${packName}`;
}

export function isD35E() {
  return game.system?.id === SYSTEM_ID;
}

export function moduleFlag(document, key) {
  return document?.getFlag?.(MODULE_ID, key) ?? document?.flags?.[MODULE_ID]?.[key];
}
