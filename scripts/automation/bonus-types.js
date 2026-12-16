// 3R bonus types and a pure stacking helper.
// Values are kept as strings because D35E change rows may contain formulas.
export const BONUS_TYPES = Object.freeze({
  untyped: "无名",
  dodge: "闪避",
  deflection: "偏斜",
  naturalArmor: "天生防御",
  armor: "盔甲",
  shield: "盾牌",
  insight: "洞察",
  luck: "幸运",
  morale: "士气",
  competence: "表现",
  circumstance: "环境",
  size: "体型",
  resistance: "抗力",
  sacred: "神圣",
  profane: "亵渎",
  inherent: "内在",
  enhancement: "增强",
  alchemical: "炼金",
  trait: "背景",
  racial: "种族",
  penalty: "减值",
  base: "基础",
  replace: "替换",
  "base-replace": "基础替换"
});

const ALIASES = Object.freeze({
  enhance: "enhancement",
  enhancement: "enhancement",
  resist: "resistance",
  resistance: "resistance",
  "natural armor": "naturalArmor",
  natural: "naturalArmor",
  naturalarmor: "naturalArmor",
  "natural-armor": "naturalArmor",
  env: "circumstance",
  environment: "circumstance",
  circumstance: "circumstance",
  moral: "morale",
  dodgeac: "dodge",
  sizeModifier: "size",
  "size modifier": "size",
  armour: "armor",
  penal: "penalty"
});

const ADDITIVE_TYPES = new Set(["untyped", "penalty", "dodge", "circumstance"]);
const SPECIAL_TYPES = new Set(["base", "replace", "base-replace"]);

export function normalizeBonusType(type) {
  const raw = String(type ?? "").trim();
  if (!raw) return "untyped";
  const lower = raw.toLowerCase();
  if (ALIASES[lower]) return ALIASES[lower];
  if (Object.hasOwn(BONUS_TYPES, raw)) return raw;
  if (Object.hasOwn(BONUS_TYPES, lower)) return lower;
  return raw;
}

export function bonusTypeLabel(type) {
  const normalized = normalizeBonusType(type);
  return BONUS_TYPES[normalized] ?? normalized;
}

function numericValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Fold D35E change rows ([value, target, subTarget, type]) without touching the actor.
 *
 * 3R baseline used here:
 * - typed bonuses of the same type on the same target do not stack (highest wins)
 * - untyped bonuses and typed penalties add
 * - dodge and circumstance bonuses from different sources add
 * - a repeated copy of the same module effect (same `sourceKey`) does not double-apply
 * - `base`, `replace` and speed multipliers are passed through to D35E
 *
 * D35E evaluates the returned rows itself; this helper only removes the rows
 * that must not be added by the system.
 */
export function stackBonusRows(rows = [], { sourceKey = "" } = {}) {
  const kept = [];
  const typed = new Map();
  const sameSource = new Map();

  for (const raw of rows) {
    if (!Array.isArray(raw) || raw.length < 3) continue;
    const value = raw[0];
    const target = raw[1];
    const subTarget = raw[2];
    const type = normalizeBonusType(raw[3]);
    const row = [String(value ?? "0"), target, subTarget, type];

    if (SPECIAL_TYPES.has(type) || subTarget === "speedMult") {
      kept.push(row);
      continue;
    }

    if (ADDITIVE_TYPES.has(type)) {
      if (!sourceKey) {
        kept.push(row);
        continue;
      }
      const key = `${target}|${subTarget}|${type}|${sourceKey}`;
      const existing = sameSource.get(key);
      if (!existing) {
        sameSource.set(key, row);
        kept.push(row);
        continue;
      }
      const nextNumber = numericValue(row[0]);
      const oldNumber = numericValue(existing[0]);
      if (nextNumber !== null && oldNumber !== null) {
        const best = type === "penalty" ? Math.min(nextNumber, oldNumber) : Math.max(nextNumber, oldNumber);
        existing[0] = String(best);
      }
      continue;
    }

    const key = `${target}|${subTarget}|${type}`;
    const existing = typed.get(key);
    if (!existing) {
      typed.set(key, row);
      kept.push(row);
      continue;
    }
    const nextNumber = numericValue(row[0]);
    const oldNumber = numericValue(existing[0]);
    if (nextNumber !== null && oldNumber !== null) {
      existing[0] = String(Math.max(nextNumber, oldNumber));
    } else {
      // A formula cannot be compared numerically; keep it visible instead of silently dropping it.
      kept.push(row);
    }
  }
  return kept;
}

export const stackChanges = stackBonusRows;
