import { rollNumber } from "./checks.js";
import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";

const weaponFor = item => item?.actor?.items?.get(item.system?.originalWeaponId)
  ?? (item?.type === "weapon" ? item : null);

function itemLabel(item) {
  return `${item?.name ?? ""} ${item?.originalName ?? ""}`.trim();
}

function hasUsableWeaponFinesse(actor) {
  const bab = Number(actor?.system?.attributes?.bab?.total ?? 0);
  if (!Number.isFinite(bab) || bab < 1) return false;
  return Boolean(actor.items.some(item => {
    if (item.type !== "feat" || !effectIsActive(item)) return false;
    if (item.getFlag?.(MODULE_ID, "unselected")) return false;
    const named = /weapon\s*finesse|武器娴熟/i.test(itemLabel(item))
      || item.system?.customTag === "weaponFinesse";
    if (!named) return false;
    // Some imported feat entries carry requirements; respect them when D35E exposes the check.
    if (item.hasUnmetRequirements) {
      try {
        const unmet = item.hasUnmetRequirements(foundry.utils.deepClone(actor.getRollData()));
        if (Array.isArray(unmet) && unmet.length) return false;
      } catch { /* Requirement evaluation is optional in non-D35E test environments. */ }
    }
    return true;
  }));
}

/**
 * 3.5 PHB: Weapon Finesse applies to light weapons, rapier, whip, spiked chain
 * and natural weapons. The feat only changes the attack ability; damage is not
 * changed here. It is only useful when Dexterity is better than Strength.
 */
export function isFinesseableWeapon(weapon, dataItem = {}) {
  if (dataItem.finesseable || weapon?.system?.properties?.fin) return true;
  if (weapon?.system?.weaponSubtype === "light") return true;
  if (dataItem.attackType === "natural") return true;
  const type = String(weapon?.system?.baseWeaponType ?? dataItem.baseWeaponType
    ?? weapon?.name ?? "").trim();
  return /^(rapier|whip|spiked\s*chain|细剑|长鞭|刺链)$/i.test(type);
}

export function shieldCheckPenalty(actor) {
  return actor?.items?.filter(item => item.type === "equipment"
    && item.system?.equipped && !item.system?.melded
    && (item.system?.equipmentType === "shield" || /shield|盾/iu.test(item.system?.equipmentSubtype ?? "")))
    .reduce((sum, item) => sum - Math.abs(Number(item.system?.armor?.acp) || 0), 0) ?? 0;
}

export function applyWeaponFinesse(item, data, options = {}) {
  const actor = item?.actor;
  if (!actor || !data?.item || data.item.actionType !== "mwak") return false;
  if (!["str", "dex"].includes(data.item.ability?.attack)) return false;
  const weapon = weaponFor(item);
  if (!isFinesseableWeapon(weapon, data.item)) return false;
  if (!hasUsableWeaponFinesse(actor)) return false;
  const dex = rollNumber(data.abilities?.dex?.mod);
  const str = rollNumber(data.abilities?.str?.mod);
  if (!Number.isFinite(dex) || !Number.isFinite(str) || dex <= str) return false;
  data.item.ability.attack = "dex";
  const penalty = shieldCheckPenalty(actor);
  if (penalty) {
    options.extraParts = [...(options.extraParts ?? []), {
      part: String(penalty), value: penalty, source: "盾牌检定减值"
    }];
  }
  return true;
}

let installed = false;

export async function installWeaponFinesseRules() {
  if (installed) return;
  const { ItemRolls } = await import("../../../../systems/D35E/module/item/extensions/rolls.js");
  const rollAttack = ItemRolls.prototype.rollAttack;
  ItemRolls.prototype.rollAttack = function(options = {}) {
    try {
      const item = this.item;
      if (item?.actor) {
        options = { ...options, ...(options.data ? { data: foundry.utils.deepClone(options.data) } : {}) };
        if (!options.data) {
          options.data = foundry.utils.deepClone(item.actor.getRollData());
          options.data.item = foundry.utils.mergeObject(
            foundry.utils.deepClone(item.system), item.getRollData(), { inplace: false });
        }
        applyWeaponFinesse(item, options.data, options);
      }
    } catch (error) {
      console.error(`${MODULE_ID}: weapon finesse preparation failed`, error);
    }
    return rollAttack.call(this, options);
  };
  installed = true;
}
