/**
 * Grapple helpers for D35E. The system already owns the grapple check dialog
 * and its CMB/CMD values; this module only lets the HUD use the selected
 * target's CMD as the opposed DC and reports the outcome without writing
 * conditions on the target.
 */

export function grappleDcFromActor(actor) {
  const cmd = Number(actor?.system?.attributes?.cmd?.total);
  if (Number.isFinite(cmd) && cmd > 0) return cmd;
  const cmb = Number(actor?.system?.attributes?.cmb?.total);
  if (Number.isFinite(cmb)) return 10 + cmb;
  return null;
}

export function grappleModifier(actor) {
  const cmb = Number(actor?.system?.attributes?.cmb?.total);
  return Number.isFinite(cmb) ? cmb : null;
}

export async function rollGrappleAction(actor, target, options = {}) {
  if (!actor?.rollGrapple) throw new Error("缺少角色，无法进行擒抱检定。");
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能进行擒抱检定。");
  }
  if (!target?.actor) throw new Error("请先选中一个目标 Token，再使用擒抱。");
  if (actor.uuid && target.actor.uuid === actor.uuid) throw new Error("不能把角色自身作为擒抱目标。");
  const dc = grappleDcFromActor(target.actor);
  if (!Number.isFinite(dc)) throw new Error("目标没有有效的 CMD 或 CMB 数据，无法确定擒抱 DC。");
  const roll = await actor.rollGrapple(dc, options);
  const total = Number(roll?.total);
  return {
    dc,
    modifier: grappleModifier(actor),
    roll,
    total: Number.isFinite(total) ? total : null,
    success: Number.isFinite(total) ? total >= dc : null,
    targetId: target.id ?? null,
    targetName: target.name ?? target.actor?.name ?? "目标"
  };
}

export const grappleRuleHelpers = {
  dcFromActor: grappleDcFromActor,
  modifier: grappleModifier,
  roll: rollGrappleAction
};
