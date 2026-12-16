import { ROUND_SECONDS } from "../constants.js";
import { replaceTimedBuff, timedBuffData } from "./effects.js";

/**
 * 3R common actions that the combat HUD can apply directly after the GM/player
 * confirms them.
 *
 * Attack-side modifiers (defensive fighting -4, charge +2) are already applied
 * by the D35E native attack dialog. These handlers only apply the lasting AC
 * consequences that D35E does not persist on the actor.
 */
export const AUTOMATED_COMMON_ACTIONS = Object.freeze(["defense", "defensive", "charge"]);

export function isAutomatedCommonAction(actionId) {
  return AUTOMATED_COMMON_ACTIONS.includes(actionId);
}

export async function applyCommonAction(actor, actionId) {
  if (!isAutomatedCommonAction(actionId)) return false;
  if (!actor?.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能施加动作效果。");
  }
  const ranks = Number(actor.system?.skills?.tmb?.rank ?? 0);
  if (actionId === "defense") {
    // 3R: full defense grants +4 dodge AC, or +6 with 5 ranks of Tumble.
    const amount = ranks >= 5 ? 6 : 4;
    await replaceTimedBuff(actor, timedBuffData({
      name: "全防御",
      key: "common-total-defense",
      seconds: ROUND_SECONDS,
      changes: [[String(amount), "ac", "ac", "dodge"]],
      description: `<p>全防御：AC 获得 +${amount} 闪避加值，持续至下一轮。</p>`
    }));
    return true;
  }
  if (actionId === "defensive") {
    // 3R: fighting defensively gives +2 dodge AC, or +3 with 5 ranks of Tumble.
    // The native D35E attack dialog applies the -4 attack penalty.
    const amount = ranks >= 5 ? 3 : 2;
    await replaceTimedBuff(actor, timedBuffData({
      name: "防御式战斗",
      key: "common-defensive-fighting",
      seconds: ROUND_SECONDS,
      changes: [[String(amount), "ac", "ac", "dodge"]],
      description: `<p>防御式战斗：攻击检定 -4 由 D35E 原生攻击窗口结算；AC 获得 +${amount} 闪避加值，持续至下一轮。</p>`
    }));
    return true;
  }
  if (actionId === "charge") {
    // 3R: charge gives +2 on the attack (native dialog) and -2 AC until next turn.
    await replaceTimedBuff(actor, timedBuffData({
      name: "冲锋",
      key: "common-charge",
      seconds: ROUND_SECONDS,
      changes: [["-2", "ac", "ac", "penalty"]],
      description: "<p>冲锋：攻击检定 +2 由 D35E 原生攻击窗口结算；AC 受到 -2 减值，持续至下一轮。</p>"
    }));
    return true;
  }
  return false;
}
