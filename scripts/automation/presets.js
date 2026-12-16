import { MODULE_ID, ROUND_SECONDS } from "../constants.js";
import { BONUS_TYPES, normalizeBonusType } from "./bonus-types.js";
import { replaceTimedBuff, timedBuffData } from "./effects.js";

export const PRESETS_SETTING = "temporaryPresets";

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/i;
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export function normalizePresetId(id) {
  const normalized = String(id ?? "").trim();
  if (!ID_PATTERN.test(normalized)) {
    throw new Error("预设 ID 只能使用字母、数字、- 和 _，且不超过 40 个字符。");
  }
  return normalized;
}

function normalizeChange(raw, index) {
  if (!Array.isArray(raw) || raw.length < 3) {
    throw new Error(`第 ${index + 1} 条 changes 至少需要 [值, 目标, 子目标, 类型]。`);
  }
  const [value, target, subTarget, rawType] = raw;
  const type = normalizeBonusType(rawType);
  if (!Object.hasOwn(BONUS_TYPES, type)) {
    throw new Error(`第 ${index + 1} 条 changes 的加值类型“${rawType ?? ""}”不受 D35E 支持；可用类型：${Object.keys(BONUS_TYPES).join("、")}。`);
  }
  if (!String(target ?? "").trim()) {
    throw new Error(`第 ${index + 1} 条 changes 缺少目标属性。`);
  }
  return [String(value ?? "0"), String(target).trim(), String(subTarget ?? "").trim(), type];
}

export function normalizePreset(id, preset = {}) {
  const presetId = normalizePresetId(id);
  const name = String(preset.name ?? "").trim();
  if (!name) throw new Error("临时效果预设需要 name。");
  const rawSeconds = preset.seconds ?? (preset.rounds != null ? Number(preset.rounds) * ROUND_SECONDS : null);
  const seconds = rawSeconds == null ? null : Number(rawSeconds);
  if (seconds != null && (!Number.isFinite(seconds) || seconds <= 0)) {
    throw new Error("临时效果预设的持续时间必须是正数秒。");
  }
  if (!Array.isArray(preset.changes) || !preset.changes.length) {
    throw new Error("临时效果预设至少需要一条 changes。");
  }
  return {
    id: presetId,
    name,
    seconds,
    changes: preset.changes.map(normalizeChange),
    img: String(preset.img ?? "icons/svg/aura.svg"),
    description: String(preset.description ?? "")
  };
}

function readAll() {
  let raw;
  try {
    raw = game.settings.get(MODULE_ID, PRESETS_SETTING);
  } catch {
    return {};
  }
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function assertGM() {
  if (!game.user?.isGM) throw new Error("只有 GM 可以修改临时效果预设。");
}

export function listPresets() {
  return Object.values(readAll()).map(preset => ({
    ...preset,
    changes: preset.changes.map(row => [...row])
  }));
}

export function getPreset(id) {
  const key = String(id ?? "").trim();
  return listPresets().find(preset => preset.id === key) ?? null;
}

export async function savePreset(id, preset) {
  assertGM();
  const normalized = normalizePreset(id, preset);
  const all = readAll();
  all[normalized.id] = normalized;
  await game.settings.set(MODULE_ID, PRESETS_SETTING, all);
  return normalized;
}

export async function deletePreset(id) {
  assertGM();
  const key = normalizePresetId(id);
  const all = readAll();
  if (!Object.hasOwn(all, key)) return false;
  delete all[key];
  await game.settings.set(MODULE_ID, PRESETS_SETTING, all);
  return true;
}

export async function applyPreset(actor, id, { seconds = null } = {}) {
  const preset = getPreset(id);
  if (!preset) throw new Error(`找不到临时效果预设“${id}”。`);
  const duration = seconds == null ? preset.seconds : Number(seconds);
  if (duration != null && (!Number.isFinite(duration) || duration <= 0)) {
    throw new Error("持续时间必须是正数秒。");
  }
  if (!actor?.createEmbeddedDocuments) throw new Error("缺少角色，无法施加临时效果。");
  const description = `<p>${escapeHtml(preset.name)}</p>${preset.description ? `<p>${escapeHtml(preset.description)}</p>` : ""}`;
  return replaceTimedBuff(actor, timedBuffData({
    name: preset.name,
    key: `custom-${preset.id}`,
    seconds: duration,
    changes: preset.changes,
    img: preset.img,
    description
  }));
}
