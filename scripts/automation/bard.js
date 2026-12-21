import { MODULE_ID } from "../constants.js";
import { actorToken, distance, lineOfEffect } from "./sneak-attack.js";
import { setUserTargets } from "./area-targeting.js";

export const BARDIC_MUSIC_RADIUS = 60;

/**
 * The class-abilities compendium stores the whole bardic music feature as one
 * special attack with three "on target" action buttons. Its range is
 * "seeText", so D35E has no template to use for automatic target selection.
 */
export function isBardicMusic(item) {
  if (!item || item.type !== "attack") return false;
  if (String(item.system?.actionType ?? "") !== "special") return false;
  const label = `${item.name ?? ""} ${item.originalName ?? ""} ${item.system?.originalName ?? ""}`;
  if (!/bardic\s+music|吟唱/i.test(label)) return false;
  return (item.system?.specialActions ?? []).some(action =>
    /inspire\s+(courage|greatness|heroics)|激发勇气|提振战力|激发豪情/i.test(`${action?.name ?? ""} ${action?.action ?? ""}`));
}

function isFriendlyToken(token, casterToken) {
  const tokenDisposition = token?.document?.disposition ?? token?.disposition;
  const casterDisposition = casterToken?.document?.disposition ?? casterToken?.disposition;
  return Number(tokenDisposition) === Number(casterDisposition);
}

/**
 * Collect visible tokens on the bard's side within the base bardic music
 * radius. The bard's own token is included because the feature allows the bard
 * to include himself; the player can still deselect individual targets.
 */
export function bardicMusicTargets(actor, radius = BARDIC_MUSIC_RADIUS) {
  const caster = actorToken(actor);
  if (!caster) return { caster: null, tokens: [], radius };
  const maximum = Math.max(0, Number(radius) || 0);
  const tokens = (canvas.tokens?.placeables ?? []).filter(token => {
    if (!token?.actor || token === caster) return false;
    if (token.document?.hidden || (!game.user.isGM && !token.isVisible)) return false;
    if (!isFriendlyToken(token, caster)) return false;
    const value = distance(caster, token);
    return Number.isFinite(value) && value <= maximum + 0.01 && lineOfEffect(caster, token);
  });
  return { caster, tokens: [caster, ...tokens], radius: maximum };
}

export async function selectBardicMusicTargets(actor, item, options = {}) {
  if (!isBardicMusic(item)) return { tokens: [], radius: 0, selected: [] };
  const { caster, tokens, radius } = bardicMusicTargets(actor, options.radius);
  if (!caster) {
    ui.notifications?.warn?.("Easy 3R：找不到施法者的 Token，无法自动选择吟唱范围内的友方。");
    return { caster: null, tokens: [], radius, selected: [] };
  }
  const selected = await setUserTargets(tokens);
  if (!selected.length) {
    ui.notifications?.info?.(`Easy 3R：${radius} 尺内没有可选的友方目标。`);
  } else {
    ui.notifications?.info?.(`Easy 3R：已选中 ${radius} 尺内的 ${selected.length} 个友方目标。`);
  }
  return { caster, tokens, radius, selected };
}

let installed = false;

/**
 * Hook the native attack roll rather than the HUD only, so using bardic music
 * from the character sheet gets the same preselected friendly targets. The
 * native special-action buttons then apply their buffs to those targets.
 */
export async function installBardAutomation() {
  if (installed) return;
  installed = true;
  try {
    const { ItemUse } = await import("../../../../systems/D35E/module/item/extensions/use.js");
    const original = ItemUse.prototype.rollAttack;
    ItemUse.prototype.rollAttack = async function (...args) {
      const actor = this.item?.actor;
      if (actor && isBardicMusic(this.item)) {
        try {
          await selectBardicMusicTargets(actor, this.item);
        } catch (error) {
          console.warn(`${MODULE_ID}: 吟唱自动选目标失败`, error);
        }
      }
      return original.apply(this, args);
    };
  } catch (error) {
    installed = false;
    throw error;
  }
}
