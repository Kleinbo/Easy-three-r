import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";
import { actorToken, distance } from "./sneak-attack.js";

const POINT_BLANK_SHOT_NAMES = /point\s*blank\s*shot|近程射击|近距射击|贴身射击/i;
const RANGE_FEET = 30;
const EPSILON = 1e-6;
const recentTargets = new Map();
const TARGET_MEMORY_MS = 5 * 60 * 1000;

function itemLabel(item) {
  return `${item?.name ?? ""} ${item?.originalName ?? ""}`.trim();
}

function itemKey(item) {
  return item?.uuid ?? item?.id ?? null;
}

export function isPointBlankShotFeat(item) {
  if (item?.type !== "feat" || !effectIsActive(item)) return false;
  if (item.getFlag?.(MODULE_ID, "unselected")) return false;
  if (POINT_BLANK_SHOT_NAMES.test(itemLabel(item))) return true;
  return item.system?.customTag === "pointBlankShot";
}

export function hasPointBlankShot(actor) {
  return Boolean(actor?.items?.some(item => isPointBlankShotFeat(item)));
}

export function isRangedAttack(item) {
  if (!item || !["attack", "weapon", "full-attack"].includes(item.type ?? "attack")) return false;
  const actionType = item.system?.actionType;
  return ["rwak", "rsak"].includes(actionType) || Boolean(item.system?.properties?.thr);
}

function targetTokens() {
  return [...(game.user?.targets ?? [])].filter(token => token?.actor);
}

function sourceForTarget(actor, savedId = null) {
  const source = actorToken(actor, savedId);
  const targets = targetTokens();
  if (!source || targets.length !== 1) return null;
  const target = targets[0];
  if (target.id === source.id) return null;
  const feet = distance(source, target);
  if (feet === null || feet > RANGE_FEET + EPSILON) return null;
  return { source, target, feet };
}

function rememberAttackTarget(item, target) {
  const key = itemKey(item);
  if (!key) return;
  if (target) recentTargets.set(key, { targetId: target.id, at: Date.now() });
  else recentTargets.delete(key);
}

function rememberedTarget(item) {
  const key = itemKey(item);
  if (!key) return null;
  const saved = recentTargets.get(key);
  if (!saved || Date.now() - saved.at > TARGET_MEMORY_MS) {
    recentTargets.delete(key);
    return null;
  }
  return canvas?.tokens?.get?.(saved.targetId)
    ?? canvas?.tokens?.placeables?.find(token => token.id === saved.targetId)
    ?? null;
}

/**
 * Target context for Point Blank Shot: the actor must own the feat, the attack
 * must be ranged, and the single selected target must be within 30 feet.
 */
export function pointBlankShotTarget(actor, item) {
  if (!hasPointBlankShot(actor) || !isRangedAttack(item)) return null;
  return sourceForTarget(actor);
}

/**
 * Add +1 to the attack roll of a ranged attack within 30 feet. The target
 * selection is remembered briefly so the subsequent damage card can still
 * receive its +1 after the user clears targets.
 */
export function applyPointBlankShot(item, options = {}) {
  const actor = item?.actor;
  const context = pointBlankShotTarget(actor, item);
  rememberAttackTarget(item, context?.target ?? null);
  if (!context) return false;
  if ((options.extraParts ?? []).some(part => part?.threeRPointBlankShot)) return false;
  options.extraParts = [...(options.extraParts ?? []), {
    part: "1", value: 1, source: "近程射击", threeRPointBlankShot: true
  }];
  return true;
}

function damageTarget(item) {
  const current = targetTokens();
  if (current.length === 1) return current[0];
  if (current.length > 1) return null;
  return rememberedTarget(item);
}

/**
 * Add +1 damage for Point Blank Shot. The bonus is multiplied on a critical
 * hit just like other additive damage modifiers; `@critMult` is 1 for a normal
 * hit and the weapon's critical multiplier for a confirmed critical.
 */
export function applyPointBlankShotDamage(item, options = {}) {
  const actor = item?.actor;
  if (!hasPointBlankShot(actor) || !isRangedAttack(item)) return false;
  const target = damageTarget(item);
  const source = actorToken(actor);
  if (!target || !source || target.id === source.id) return false;
  const feet = distance(source, target);
  if (feet === null || feet > RANGE_FEET + EPSILON) return false;
  // A plain string is concatenated into the first damage part by D35E.
  options.extraParts = [...(options.extraParts ?? []), "@critMult"];
  return true;
}

let installed = false;

export async function installPointBlankShot() {
  if (installed) return;
  const { ItemRolls } = await import("../../../../systems/D35E/module/item/extensions/rolls.js");
  const rollAttack = ItemRolls.prototype.rollAttack;
  ItemRolls.prototype.rollAttack = function(options = {}) {
    try {
      const item = this.item;
      if (item?.actor) {
        options = { ...options, extraParts: [...(options.extraParts ?? [])] };
        applyPointBlankShot(item, options);
      }
    } catch (error) {
      console.error(`${MODULE_ID}: point blank shot attack preparation failed`, error);
    }
    return rollAttack.call(this, options);
  };
  const rollDamage = ItemRolls.prototype.rollDamage;
  ItemRolls.prototype.rollDamage = function(options = {}) {
    try {
      const item = this.item;
      if (item?.actor) {
        options = { ...options, extraParts: [...(options.extraParts ?? [])] };
        applyPointBlankShotDamage(item, options);
      }
    } catch (error) {
      console.error(`${MODULE_ID}: point blank shot damage preparation failed`, error);
    }
    return rollDamage.call(this, options);
  };
  installed = true;
}

export const pointBlankShotHelpers = {
  isFeat: isPointBlankShotFeat,
  has: hasPointBlankShot,
  isRanged: isRangedAttack,
  target: pointBlankShotTarget,
  applyAttack: applyPointBlankShot,
  applyDamage: applyPointBlankShotDamage
};
