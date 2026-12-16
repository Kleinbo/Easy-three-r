/**
 * D35E condition flags. D35E already applies the mechanical penalties for many
 * of these in actor preparation or its native roll dialogs; automation should
 * set the native flag rather than adding a duplicate buff.
 */
export const CONDITION_KEYS = Object.freeze([
  "blind", "dazzled", "deaf", "entangled", "fatigued", "exhausted", "grappled",
  "helpless", "paralyzed", "pinned", "fear", "sickened", "stunned", "shaken",
  "polymorphed", "wildshaped", "prone", "dead", "dying", "disabled", "stable",
  "unconscious", "staggered", "invisible", "banished"
]);

// Verified in D35E 3.1.0 actor preparation / roll dialogs. Do not duplicate.
const SYSTEM_HANDLED = new Set([
  "blind", "dazzled", "deaf", "entangled", "grappled", "helpless", "paralyzed",
  "pinned", "fear", "sickened", "stunned", "fatigued", "exhausted", "shaken",
  "prone"
]);

export function getCondition(actor, condition) {
  return Boolean(actor?.system?.attributes?.conditions?.[condition]);
}

export function isSystemHandledCondition(condition) {
  return SYSTEM_HANDLED.has(condition);
}

export async function setCondition(actor, condition, active = true) {
  if (!CONDITION_KEYS.includes(condition)) throw new Error(`未知的 D35E 状态：${condition}`);
  if (!actor?.update) throw new Error("缺少角色，无法修改状态。");
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能修改状态。");
  }
  const next = Boolean(active);
  if (getCondition(actor, condition) === next) return false;
  await actor.update({ [`system.attributes.conditions.${condition}`]: next });
  return true;
}
