import { MODULE_ID } from "../constants.js";
import { actorToken, conditions, sight, uncanny } from "./sneak-attack.js";
import { isOutlined } from "./visibility.js";
import { hasBlindFight } from "./feats.js";

const ATTACK_TYPES = new Set(["mwak", "rwak", "msak", "rsak"]);
const MELEE_TYPES = new Set(["mwak", "msak"]);
const RANGED_TYPES = new Set(["rwak", "rsak"]);
const DEFENSE_CONTEXT_TTL = 120000;

const defenseContexts = new Map();

export const tacticalConditions = {
  supported: item => Boolean(item?.actor && item.hasAttack && ATTACK_TYPES.has(item.system?.actionType)),
  context: tacticalContext,
  prepareAttack: prepareTacticalAttack,
  finishAttack: finishTacticalAttack,
  adjustDefense: adjustDefense
};

function acTotal(actor, type) {
  return Number(actor?.system?.attributes?.ac?.[type]?.total) || 0;
}

function tokenForId(id) {
  return canvas.tokens?.get?.(id)
    ?? canvas.tokens?.placeables?.find(token => token.id === id)
    ?? null;
}

/**
 * Snapshot the combat conditions that affect one attack. Attack modifiers are
 * applied to the attack roll; target-side AC corrections are kept here until
 * D35E opens the target's defense dialog.
 */
export function tacticalContext(item, { sourceId = null, targetIds = [], hasForm = false } = {}) {
  const actionType = item?.system?.actionType;
  if (!item?.actor || !ATTACK_TYPES.has(actionType)) return null;
  const source = actorToken(item.actor, sourceId);
  if (!source?.actor) return null;
  const sourceConditions = conditions(source.actor);
  const sourceInvisible = Boolean(sourceConditions.invisible) && !isOutlined(source.actor);
  const sourceProne = Boolean(sourceConditions.prone);
  const targets = targetIds.map(tokenForId).filter(token => token?.actor);
  const targetContexts = targets.map(target => {
    const targetConditions = conditions(target.actor);
    const targetInvisible = Boolean(targetConditions.invisible) && !isOutlined(target.actor);
    const sightToTarget = sight(source, target);
    const sightToAttacker = sight(target, source);
    const targetHasBlindFight = MELEE_TYPES.has(actionType) && hasBlindFight(target.actor);
    const targetCannotSeeAttacker = sourceInvisible
      && sightToAttacker.value === false
      && !targetHasBlindFight;
    const targetSeeUnknown = sourceInvisible
      && sightToAttacker.value === null;
    const dexLoss = sourceInvisible && targetCannotSeeAttacker && !uncanny(target.actor)
      ? Math.max(0, acTotal(target.actor, "normal") - acTotal(target.actor, "flatFooted"))
      : 0;
    return {
      tokenId: target.id,
      actorId: target.actor.id,
      actorUuid: target.actor.uuid,
      targetInvisible,
      attackerCannotSeeTarget: targetInvisible && sightToTarget.value === false,
      targetCannotSeeAttacker,
      targetSeeUnknown,
      targetLostDex: dexLoss > 0,
      dexLoss
    };
  });
  return {
    actionType,
    melee: MELEE_TYPES.has(actionType),
    ranged: RANGED_TYPES.has(actionType),
    hasForm,
    sourceId: source.id,
    sourceInvisible,
    sourceProne,
    targets: targetContexts,
    timestamp: Date.now()
  };
}

function removeTacticalParts(parts = []) {
  return parts.filter(part => !part?.threeRTactical);
}

/**
 * Add attack modifiers. Target-side bonuses are intentionally limited to a
 * single target; multiple targets have different invisibility and prone states.
 * Prone attacker penalties are left to D35E's attack dialog when it is open.
 */
export function prepareTacticalAttack(chat, options = {}) {
  const context = chat.rollData?.threeRTactical;
  const extraParts = removeTacticalParts(options.extraParts);
  const notes = [];
  const add = (value, source) => {
    extraParts.push({
      part: String(value),
      value,
      source,
      threeRTactical: true
    });
  };
  if (context) {
    if (context.sourceProne && context.melee && !context.hasForm) {
      add(-4, "俯卧（近战攻击）");
      notes.push("俯卧：近战攻击检定 -4");
    }
    if (context.sourceInvisible && context.targets.length === 1) {
      const target = context.targets[0];
      if (target.targetCannotSeeAttacker && !target.targetSeeUnknown) {
        add(2, "隐形攻击");
        notes.push("隐形攻击：攻击检定 +2");
        if (target.targetLostDex && target.dexLoss > 0) {
          add(target.dexLoss, "目标失去敏捷防御");
          notes.push(`目标看不见隐形攻击者：目标失去敏捷防御 +${target.dexLoss}`);
        }
      }
    }
  }
  chat._threeRTacticalNotes = notes;
  return { ...options, extraParts };
}

export function finishTacticalAttack(chat, options = {}) {
  const notes = chat._threeRTacticalNotes ?? [];
  if (!options.critical && chat.attack && notes.length) {
    chat.attack.threeRTactical = { notes: [...notes] };
  }
}

const proneLabel = () => game.i18n?.localize?.("D35E.Prone") ?? "Prone";

/**
 * D35E always subtracts 4 AC when the prone checkbox is checked, including
 * against ranged attacks. Correct that after the defense roll is collected,
 * and add the invisible-target AC bonus when the attacker cannot see it.
 */
export function adjustDefense(actor, result, context) {
  if (!context || !result || !Number.isFinite(Number(result.ac))) return result;
  const tokenId = actorToken(actor)?.id ?? actor?.token?.id;
  const target = context.targets.find(entry => entry.tokenId === tokenId)
    ?? context.targets.find(entry => entry.actorId === actor?.id);
  if (!target) return result;
  let delta = 0;
  const notes = [];
  if (context.ranged && conditions(actor).prone) {
    const modifiers = (result.rollModifiers ?? []).map(value => String(value));
    const nativeApplied = modifiers.some(value => value.includes(proneLabel()));
    // Native prone gives -4 AC. A ranged attack needs +4 AC instead.
    delta += nativeApplied ? 8 : 4;
    notes.push(nativeApplied
      ? "俯卧（远程攻击）：+4 AC"
      : "俯卧（远程攻击，系统未勾选）：+4 AC");
  }
  if (target.attackerCannotSeeTarget) {
    delta += 2;
    notes.push("目标隐形且攻击者看不见：+2 AC");
  }
  if (!delta) return result;
  return {
    ...result,
    ac: Number(result.ac) + delta,
    rollModifiers: [...(result.rollModifiers ?? []), ...notes]
  };
}

function recordDefenseContexts(context) {
  if (!context) return;
  const now = Date.now();
  for (const target of context.targets) {
    defenseContexts.set(target.actorUuid, {
      context,
      tokenId: target.tokenId,
      timestamp: now
    });
  }
}

function defenseContextFor(actor) {
  const record = defenseContexts.get(actor.uuid);
  if (!record) return null;
  if (Date.now() - record.timestamp > DEFENSE_CONTEXT_TTL) {
    defenseContexts.delete(actor.uuid);
    return null;
  }
  return record.context;
}

let installed = false;

export async function installTacticalRules() {
  if (installed) return;
  const [{ ActorPF }, { ItemUse }, { ChatAttack }] = await Promise.all([
    import("../../../../systems/D35E/module/actor/entity.js"),
    import("../../../../systems/D35E/module/item/extensions/use.js"),
    import("../../../../systems/D35E/module/item/chat/chatAttack.js")
  ]);
  installed = true;

  const addAttack = ChatAttack.prototype.addAttack;
  ChatAttack.prototype.addAttack = async function(options = {}) {
    const prepared = prepareTacticalAttack(this, options);
    const result = await addAttack.call(this, prepared);
    finishTacticalAttack(this, prepared);
    return result;
  };

  const rollAttack = ItemUse.prototype.rollAttack;
  ItemUse.prototype.rollAttack = function(fullAttack, form, temporaryItem, actor, data, ...rest) {
    if (!tacticalConditions.supported(this.item)) {
      return rollAttack.call(this, fullAttack, form, temporaryItem, actor, data, ...rest);
    }
    const root = form?.nodeType === 1 ? form : form?.[0] ?? form;
    const rawTargets = root?.querySelector?.('[name="target-ids"]')?.value ?? "";
    const targetIds = rawTargets.trim()
      ? rawTargets.split(";").filter(Boolean)
      : [...(game.user.targets ?? [])].map(token => token.id);
    const context = tacticalContext(this.item, {
      sourceId: actorToken(actor)?.id,
      targetIds,
      hasForm: Boolean(form)
    });
    recordDefenseContexts(context);
    const copy = foundry.utils.deepClone(data ?? {});
    copy.threeRTactical = context;
    return rollAttack.call(this, fullAttack, form, temporaryItem, actor, copy, ...rest);
  };

  const rollDefenseDialog = ActorPF.prototype.rollDefenseDialog;
  ActorPF.prototype.rollDefenseDialog = async function(options = {}) {
    const context = defenseContextFor(this);
    const result = await rollDefenseDialog.call(this, options);
    try {
      return adjustDefense(this, result, context);
    } catch (error) {
      console.error(MODULE_ID, "combat condition defense adjustment failed", error);
      return result;
    }
  };

  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!message.isContentVisible
      || message.flags?.D35E?.template !== "systems/D35E/templates/chat/attack-roll.html") return;
    const root = html?.[0] ?? html;
    const rows = root?.querySelectorAll?.(".chat-attack");
    const attacks = message.flags.D35E.chatTemplateData?.attacks ?? [];
    if (!rows) return;
    attacks.forEach((attack, index) => {
      const notes = attack.threeRTactical?.notes ?? [];
      const row = rows[index];
      if (!row || !notes.length || row.querySelector(".easy-three-r-tactical-result")) return;
      const note = document.createElement("p");
      note.className = "easy-three-r-tactical-result";
      note.textContent = notes.join("；");
      row.append(note);
    });
  });
}
