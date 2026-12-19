import { MODULE_ID } from "../constants.js";

const LEADING_FUNCTION_CALL = /^[A-Za-z_$][\w$]*\s*\(/;

/**
 * Some compendium damage formulas use a function call directly as a dice count
 * without wrapping the call in parentheses, e.g. `min(15,(@cl))d6`. Foundry's
 * Roll parser expects `(min(15,(@cl)))d6`. Fix the formula without changing the
 * source compendium so module updates do not reintroduce the error.
 */
export function normalizeDamageFormula(formula) {
  if (typeof formula !== "string") return formula;
  const leading = formula.match(/^\s*/)?.[0] ?? "";
  const text = formula.trim();
  if (!LEADING_FUNCTION_CALL.test(text)) return formula;
  const open = text.indexOf("(");
  let depth = 0;
  let close = -1;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close < 0) return formula;
  const rest = text.slice(close + 1);
  if (!/^\s*[dD]/.test(rest)) return formula;
  return `${leading}(${text.slice(0, close + 1)})${rest}`;
}

function normalizePart(part) {
  if (!Array.isArray(part) || typeof part[0] !== "string") return part;
  const fixed = normalizeDamageFormula(part[0]);
  return fixed === part[0] ? part : [fixed, ...part.slice(1)];
}

function normalizeParts(parts) {
  if (!Array.isArray(parts)) return parts;
  return parts.map(normalizePart);
}

export function normalizeDamageData(itemData) {
  if (!itemData?.damage) return;
  if (Array.isArray(itemData.damage.parts)) {
    itemData.damage.parts = normalizeParts(itemData.damage.parts);
  }
  if (Array.isArray(itemData.damage.alternativeParts)) {
    itemData.damage.alternativeParts = normalizeParts(itemData.damage.alternativeParts);
  }
}

let installed = false;

export async function installFormulaCompatibility() {
  if (installed) return;
  const { ItemRolls } = await import("../../../../systems/D35E/module/item/extensions/rolls.js");
  const originalRollDamage = ItemRolls.prototype.rollDamage;
  ItemRolls.prototype.rollDamage = function (options = {}) {
    try {
      if (options?.data?.item?.damage) {
        normalizeDamageData(options.data.item);
      } else if (this.item?.actor?.getRollData && this.item.system?.damage) {
        const data = this.item.actor.getRollData();
        data.item = foundry.utils.duplicate(this.item.system);
        normalizeDamageData(data.item);
        options = { ...options, data };
      }
    } catch (error) {
      console.warn(`${MODULE_ID}: 伤害公式兼容处理失败`, error);
    }
    return originalRollDamage.call(this, options);
  };
  installed = true;
}
