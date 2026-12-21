import { actorToken, distance, lineOfEffect } from "./sneak-attack.js";
import { setUserTargets } from "./area-targeting.js";

const BUFF_ACTION = /create\s+unique|activate\s+buff/i;
const HOSTILE_NAME = /(?:^|\b)bane\b|灾祸术|灾祸|绝望术/i;

function tokenDisposition(token) {
  return Number(token?.document?.disposition ?? token?.disposition);
}

function isVisible(token) {
  if (!token?.actor) return false;
  if (token.document?.hidden) return false;
  if (!game.user?.isGM && !token.isVisible) return false;
  return true;
}

/**
 * D35E ships the area buff spells (Bless, Bane, Haste, Prayer, the Mass
 * ability spells...) as `special` spells with `specialActions` that create or
 * activate a buff "on target". Such spells never open the attack dialog and
 * never place a template, so the user has no chance to pick the affected
 * tokens. Detect them from their own data instead of hard-coding a list.
 */
export function isAreaBuffSpell(item) {
  if (!item || item.type !== "spell") return false;
  if (String(item.system?.actionType ?? "") !== "special") return false;
  const template = item.system?.measureTemplate;
  if (!template?.type || !(Number(template.size) > 0)) return false;
  const actions = item.system?.specialActions;
  if (!Array.isArray(actions) || !actions.length) return false;
  return actions.some(action => BUFF_ACTION.test(String(action?.action ?? "")));
}

/** The measure template size is the radius (in scene distance units). */
export function areaBuffRadius(item) {
  const radius = Number(item?.system?.measureTemplate?.size);
  return Number.isFinite(radius) && radius > 0 ? radius : 0;
}

/** Bane is the only shipped area buff aimed at enemies. */
export function isHostileAreaBuff(item) {
  const names = [
    item?.name,
    item?.system?.originalName,
    item?.flags?.D35E?.originalName,
    item?.flags?.["easy-three-r"]?.originalName
  ];
  return names.some(name => HOSTILE_NAME.test(String(name ?? "")));
}

/**
 * Collect visible tokens within the spell's template radius around the caster.
 * Friendly spells include the caster's own token and every ally on the same
 * disposition; hostile spells (Bane) collect non-neutral tokens on the other
 * side instead.
 */
export function areaBuffTargets(actor, item, options = {}) {
  const caster = actorToken(actor);
  const configured = Number(options.radius);
  const radius = Math.max(0, Number.isFinite(configured) ? configured : areaBuffRadius(item));
  if (!caster) return { caster: null, tokens: [], radius, hostile: isHostileAreaBuff(item) };
  const casterDisposition = tokenDisposition(caster);
  const hostile = options.hostile ?? isHostileAreaBuff(item);
  const tokens = (canvas.tokens?.placeables ?? []).filter(token => {
    if (!isVisible(token)) return false;
    const disposition = tokenDisposition(token);
    if (hostile) {
      if (disposition === casterDisposition || disposition === 0) return false;
    } else if (disposition !== casterDisposition) {
      return false;
    }
    if (token === caster) return !hostile;
    const value = distance(caster, token);
    return Number.isFinite(value) && value <= radius + 0.01 && lineOfEffect(caster, token);
  });
  return { caster, tokens, radius, hostile };
}

export async function selectAreaBuffTargets(actor, item, options = {}) {
  if (!isAreaBuffSpell(item)) return { tokens: [], radius: 0, selected: [] };
  const { caster, tokens, radius, hostile } = areaBuffTargets(actor, item, options);
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到施法者的 Token，无法自动选择范围增益法术的目标。");
    return { caster: null, tokens: [], radius, selected: [] };
  }
  const selected = await setUserTargets(tokens);
  const side = hostile ? "敌方" : "友方";
  if (!selected.length) {
    ui.notifications?.info?.(`Easy 3R：${radius} 尺内没有可选的${side}目标。`);
  } else {
    ui.notifications?.info?.(`Easy 3R：已选中 ${radius} 尺内的 ${selected.length} 个${side}目标。`);
  }
  return { caster, tokens, radius, hostile, selected };
}
