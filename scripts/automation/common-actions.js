import { ROUND_SECONDS } from "../constants.js";
import { replaceTimedBuff, timedBuffData } from "./effects.js";

/**
 * 3R common actions that the combat HUD can apply directly after the GM/player
 * confirms them. Only full defense is implemented in the skeleton.
 */
export async function applyCommonAction(actor, actionId) {
  if (actionId !== "defense") return false;
  if (!actor?.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能施加全防御。");
  }
  // 3R: full defense grants +4 dodge AC, or +6 with 5 ranks of Tumble.
  const ranks = Number(actor.system?.skills?.tmb?.rank ?? 0);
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
