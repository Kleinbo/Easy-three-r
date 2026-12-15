import { MODULE_ID } from "../constants.js";
import { timer, ROUND_SECONDS } from "../time.mjs";

const key = item => item?.flags?.[MODULE_ID]?.key;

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
  const previous = actor.items.filter(item => key(item) === "common-total-defense");
  if (previous.length) await actor.deleteEmbeddedDocuments("Item", previous.map(item => item.id));
  const now = game.time.worldTime;
  const seconds = ROUND_SECONDS;
  await actor.createEmbeddedDocuments("Item", [{
    name: "全防御",
    type: "buff",
    img: "icons/svg/aura.svg",
    system: {
      active: true,
      buffType: "temp",
      changes: [[String(amount), "ac", "ac", "dodge"]],
      level: 0,
      description: { value: `<p>全防御：AC 获得 +${amount} 闪避加值，持续至下一轮。</p>` },
      timeline: { enabled: true, total: 1, formula: "1", elapsed: 0, deleteOnExpiry: true }
    },
    flags: {
      [MODULE_ID]: {
        key: "common-total-defense",
        timer: timer(now, seconds),
        expiresAt: now + seconds
      }
    }
  }]);
  return true;
}
