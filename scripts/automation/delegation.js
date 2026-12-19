// A module socket supplies no trustworthy sender identity. Require GM consent.
const seen = new Set();

export function delegation(source) {
  return { gmId: game.users.activeGM.id, requesterId: game.user.id,
    sourceUuid: source.uuid, requestId: foundry.utils.randomID() };
}

export async function requestSource(data) {
  if (!game.user.isGM || game.users.activeGM?.id !== game.user.id || data.gmId !== game.user.id) return;
  const user = game.users.get(data.requesterId);
  if (!user?.active || typeof data.requestId !== "string" || !data.requestId ||
      data.requestId.length > 64 || seen.has(data.requestId)) return;
  seen.add(data.requestId);
  if (seen.size > 512) seen.delete(seen.values().next().value);
  const actor = await fromUuid(data.sourceUuid);
  if (actor?.documentName === "Actor" && actor.testUserPermission(user, "OWNER")) return actor;
}

export async function approve(data, actor, description) {
  const user = game.users.get(data.requesterId);
  const text = `请求自称来自 ${user.name}（身份未经验证），来源角色 ${actor.name}。确认执行 ${description}？`;
  const accepted = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Easy 3R · 确认代执行" }, rejectClose: false, defaultYes: false,
    content: text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  });
  return accepted && game.user.isGM && game.users.activeGM?.id === game.user.id &&
    user.active && actor.testUserPermission(user, "OWNER");
}
