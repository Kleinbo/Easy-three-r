import { rollNumber } from "./checks.js";
import { escapeHtml, MODULE_ID } from "../constants.js";
import { applyEvasionOutcome } from "./class-abilities.js";

/**
 * D35E savings throw types that carry a damage outcome.
 * D35E stores the long form on attack cards ("reflexhalf", "willnegates", ...).
 */
export const AREA_SAVE_TYPES = Object.freeze([
  "fortitudenegates", "fortitudehalf", "fortitudepartial",
  "reflexnegates", "reflexhalf", "reflexpartial",
  "willnegates", "willhalf", "willpartial"
]);

const SHORT_SAVE_TYPES = Object.freeze({
  fort: "fortitudenegates",
  ref: "reflexnegates",
  will: "willnegates"
});

export function normalizeSaveType(type) {
  const raw = String(type ?? "").trim().toLowerCase();
  if (AREA_SAVE_TYPES.includes(raw)) return raw;
  return SHORT_SAVE_TYPES[raw] ?? null;
}

function normalizeAbility(ability) {
  const raw = String(ability ?? "").trim().toLowerCase();
  return ["str", "dex", "con", "int", "wis", "cha"].includes(raw) ? raw : "";
}

/**
 * Decide what a successful saving throw does to the damage of the card.
 * "partial" saves vary by spell, so their damage is left for the GM.
 */
export function saveOutcome({ type, rollTotal, dc }) {
  const saveType = normalizeSaveType(type);
  if (!saveType) return { supported: false, success: null, damage: "manual", applyHalf: false };
  const success = Number(rollTotal) >= Number(dc);
  if (!success) return { supported: true, success: false, damage: "full", applyHalf: false };
  if (saveType.endsWith("negates")) return { supported: true, success: true, damage: "none", applyHalf: false };
  if (saveType.endsWith("half")) return { supported: true, success: true, damage: "half", applyHalf: true };
  return { supported: true, success: true, damage: "partial-manual", applyHalf: false };
}

function parseJson(value, fallback) {
  if (value == null || value === "") return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/**
 * Read the attack card data D35E stores in the chat message flags.
 */
export function parseAttackCard(message) {
  const flags = message?.flags?.D35E ?? message?.getFlag?.("D35E") ?? {};
  if (!String(flags.template ?? "").endsWith("attack-roll.html")) return null;
  const data = flags.chatTemplateData ?? {};
  const templateId = data.measureId || message.flags?.[MODULE_ID]?.areaTemplateId;
  if (typeof templateId !== "string" || !templateId.trim()) return null;
  if (!Array.isArray(data.targets) || !data.targets.length || data.targets.some(target => !target?.id)) return null;
  const dc = data.dc;
  if (!dc || !Number.isFinite(rollNumber(dc.dc)) || rollNumber(dc.dc) <= 0 || !dc.type) return null;
  const attacks = Array.isArray(data.attacks) ? data.attacks : [];
  for (const attack of attacks) {
    if (!Array.isArray(attack?.cards)) continue;
    const card = attack.cards.find(candidate => candidate?.action === "applyDamage");
    if (card) return { data, dc, attack, card };
  }
  return null;
}

function resolveTargetActors(data) {
  const actors = [];
  const seen = new Set();
  for (const target of data.targets) {
    const token = canvas.tokens?.get?.(target.id) ??
      canvas.tokens?.placeables?.find(placeable =>
        placeable.id === target.id || placeable.document?.id === target.id
      );
    const actor = token?.actor;
    if (!actor || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    actors.push({ actor, name: target.name ?? actor.name });
  }
  return actors;
}

let saveQueue = Promise.resolve();

/**
 * D35E's rollSavingThrow always opens a roll dialog. The automation runs on
 * the GM client, so temporarily provide a Dialog that clicks the normal
 * "Roll" button for this exact actor's saving-throw dialog. Any other dialog
 * is delegated to the real Dialog class unchanged.
 */
export function rollSavingThrowSilent(actor, saveType, ability, dc, rollMode) {
  const task = async () => {
    const OriginalDialog = globalThis.Dialog;
    const originalTitle = `${game.i18n.localize("D35E.STRollSavingThrow")} - ${actor.name}`;
    class SilentSavingThrowDialog {
      constructor(config) {
        if (config?.title !== originalTitle) return new OriginalDialog(config);
        this.config = config;
      }
      render() {
        const button = this.config?.buttons?.normal;
        if (typeof button?.callback !== "function") {
          this.config?.close?.();
          return this;
        }
        const form = {
          querySelector(selector) {
            if (selector === '[name="rollMode"]') return { value: rollMode };
            return null;
          },
          querySelectorAll() {
            return [];
          }
        };
        Promise.resolve().then(() => button.callback(form));
        return this;
      }
    }
    globalThis.Dialog = SilentSavingThrowDialog;
    try {
      return await actor.rollSavingThrow(saveType, ability, dc, { rollMode });
    } finally {
      globalThis.Dialog = OriginalDialog;
    }
  };
  const run = saveQueue.then(task, task);
  saveQueue = run.catch(() => {});
  return run;
}

let d35eClasses = null;

async function loadD35EClasses() {
  if (!d35eClasses) {
    const [damageHelper, actorEntity] = await Promise.all([
      import("../../../../systems/D35E/module/actor/helpers/actorDamageHelper.js"),
      import("../../../../systems/D35E/module/actor/entity.js")
    ]);
    d35eClasses = {
      ActorDamageHelper: damageHelper.ActorDamageHelper,
      ActorPF: actorEntity.ActorPF
    };
  }
  return d35eClasses;
}

async function applyDamageToTarget(actor, attack, card, { half, attackerId }) {
  const { ActorDamageHelper, ActorPF } = await loadD35EClasses();
  const damage = parseJson(card.data, []);
  const normalDamage = parseJson(attack.normalDamage, damage);
  const material = parseJson(card.material, {});
  const alignment = parseJson(card.alignment, {});
  const enh = Number.parseInt(card.enh ?? "0", 10) || 0;
  const event = { applyHalf: half === true, shiftKey: false, preventDefault() {} };
  await ActorDamageHelper.applyDamage(
    event,
    ActorPF.SPELL_AUTO_HIT,
    0,
    false,
    false,
    false,
    false,
    damage,
    normalDamage,
    material,
    alignment,
    enh,
    false,
    false,
    actor,
    attackerId,
    null,
    null,
    Boolean(card.incorporeal),
    false
  );
}

function isPrimaryGM() {
  return Boolean(game.user?.isGM) &&
    game.users?.activeGM?.id === game.user.id;
}

function whisperRecipients(authorId) {
  return [...new Set([
    ...(game.users?.filter?.(user => user.isGM).map(user => user.id) ?? []),
    authorId,
    game.user?.id
  ].filter(Boolean))];
}

async function postSummary({ itemName, dc, outcomes, authorId }) {
  const rows = outcomes.map(outcome => {
    if (outcome.error) {
      return `<li>${escapeHtml(outcome.name)}：${escapeHtml(outcome.error)}</li>`;
    }
    return `<li>${escapeHtml(outcome.name)}：豁免 ${outcome.total} vs DC ${dc} ` +
      `— ${outcome.success ? "成功" : "失败"}，${escapeHtml(outcome.note)}</li>`;
  });
  await ChatMessage.create({
    whisper: whisperRecipients(authorId),
    content: `<p><strong>Easy 3R 范围伤害自动化</strong>：${escapeHtml(itemName)}</p>` +
      `<ul>${rows.join("")}</ul>`
  });
}

async function processAreaCard(message, parsed) {
  const { data, dc, attack, card } = parsed;
  const saveType = normalizeSaveType(dc.type);
  if (!saveType) {
    ui.notifications?.warn?.(`Easy 3R：无法识别豁免类型“${dc.type}”，已跳过范围伤害自动化。`);
    return null;
  }
  const targets = resolveTargetActors(data);
  if (!targets.length) {
    ui.notifications?.warn?.("Easy 3R：范围伤害卡没有可用的目标 Token，未自动结算。");
    return null;
  }
  const dcValue = rollNumber(dc.dc);
  const itemName = data.item?.name ?? "范围效果";
  const rollMode = game.settings?.get?.("core", "rollMode") ?? "gmroll";
  const outcomes = [];
  for (const { actor, name } of targets) {
    if (!actor.testUserPermission?.(game.user, "OWNER")) {
      outcomes.push({ name, error: "当前 GM 没有该角色的所有权，无法自动结算" });
      continue;
    }
    let roll;
    try {
      roll = await rollSavingThrowSilent(actor, saveType, normalizeAbility(dc.ability), dcValue, rollMode);
    } catch (error) {
      console.error(`${MODULE_ID} 范围伤害豁免失败`, error);
      outcomes.push({ name, error: `豁免失败：${error?.message ?? String(error)}` });
      continue;
    }
    if (!isPrimaryGM()) {
      outcomes.push({ name, error: "主GM已切换，请手动核对剩余目标" });
      break;
    }
    if (!Number.isFinite(rollNumber(roll?.total))) {
      outcomes.push({ name, error: "豁免未完成" });
      continue;
    }
    const baseOutcome = saveOutcome({ type: saveType, rollTotal: roll.total, dc: dcValue });
    const outcome = applyEvasionOutcome(actor, baseOutcome, saveType);
    let note = "";
    try {
      if (outcome.damage === "full" || outcome.damage === "half") {
        await applyDamageToTarget(actor, attack, card, {
          half: outcome.applyHalf,
          attackerId: data.actor?.id ?? null
        });
        note = outcome.note ?? (outcome.damage === "half" ? "受到一半伤害" : "受到全额伤害");
      } else if (outcome.damage === "none") {
        note = outcome.note ?? "豁免成功，不受伤害";
      } else {
        note = "豁免成功（部分效果），伤害请 DM 手动处理";
      }
    } catch (error) {
      console.error(`${MODULE_ID} 范围伤害应用失败`, error);
      note = `伤害应用失败：${error?.message ?? String(error)}`;
    }
    outcomes.push({ name, total: roll.total, success: outcome.success, note });
  }
  await postSummary({ itemName, dc: dcValue, outcomes, authorId: message.author?.id ?? null });
  return outcomes;
}

let installed = false;
const inFlight = new Set();

export function installAreaDamageAutomation() {
  if (installed) return;
  installed = true;
  Hooks.on("createChatMessage", message => {
    if (!isPrimaryGM()) return;
    const parsed = parseAttackCard(message);
    if (!parsed) return;
    const key = message.id ?? `${message.author?.id}-${Date.now()}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);
    processAreaCard(message, parsed)
      .catch(error => console.error(`${MODULE_ID} 范围伤害自动化错误`, error))
      .finally(() => inFlight.delete(key));
  });
}

export const areaDamageHelpers = {
  normalizeSaveType,
  saveOutcome,
  parseAttackCard
};
