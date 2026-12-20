import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";

const CHINESE_NAME = /[\u3400-\u9fff]/;
const ENGLISH_RUN = /[A-Za-z][A-Za-z0-9 ,.'’\-\/]*/g;

function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function unique(values) {
  return [...new Set(values)];
}

/**
 * Chinese D35E compendium names are bilingual (for example
 * "猛力攻击Power Attack"). D35E itself compares feat names against the
 * English originals, so pull the trailing English name out for those checks.
 */
export function extractEnglishFeatName(name) {
  const text = String(name ?? "").trim();
  if (!text) return "";
  const matches = text.match(ENGLISH_RUN) ?? [];
  return matches.map(part => part.trim()).filter(Boolean).pop() ?? "";
}

export function canonicalFeatName(item) {
  if (item?.type !== "feat") return "";
  const name = String(item.name ?? "").trim();
  if (!name) return "";
  if (!CHINESE_NAME.test(name)) return name;
  return extractEnglishFeatName(name);
}

export function featLabel(item) {
  const canonical = canonicalFeatName(item);
  if (canonical) return `${item?.name ?? ""} ${canonical}`.trim();
  return `${item?.name ?? ""} ${item?.originalName ?? ""}`.trim();
}

function unmetRequirements(item, actor) {
  if (typeof item?.hasUnmetRequirements !== "function") return false;
  try {
    const unmet = item.hasUnmetRequirements(foundry.utils.deepClone(actor.getRollData()));
    return Array.isArray(unmet) && unmet.length > 0;
  } catch {
    return false;
  }
}

export function hasFeat(actor, patterns, customTag = null) {
  return Boolean(actor?.items?.some(item => {
    if (item.type !== "feat" || !effectIsActive(item)) return false;
    if (item.getFlag?.(MODULE_ID, "unselected")) return false;
    const labels = unique([
      canonicalFeatName(item),
      item.name,
      item.originalName
    ].filter(Boolean).map(value => String(value)));
    const named = patterns.some(pattern => labels.some(label => pattern.test(label)))
      || (customTag && item.system?.customTag === customTag);
    if (!named || unmetRequirements(item, actor)) return false;
    return true;
  }));
}

export function hasPowerAttack(actor) {
  return hasFeat(actor, [/^power\s*attack$/i, /^猛力攻击$/]);
}

export function hasCombatExpertise(actor) {
  return hasFeat(actor, [/^combat\s*expertise$/i, /^寓守于攻$/]);
}

export function hasCleave(actor) {
  return hasFeat(actor, [/^cleave$/i, /^顺势斩$/]);
}

export function hasGreatCleave(actor) {
  return hasFeat(actor, [/^great\s*cleave$/i, /^大顺势斩$/]);
}

export function hasBlindFight(actor) {
  return hasFeat(actor, [/^blind[- ]fight$/i, /^盲斗$/]);
}

export function hasImprovedBullRush(actor) {
  return hasFeat(actor, [/^improved\s+bull\s+rush$/i, /^精通冲撞$/], "improvedBullRush");
}

export function hasImprovedOverrun(actor) {
  return hasFeat(actor, [/^improved\s+overrun$/i, /^精通闯越$/], "improvedOverrun");
}

export function hasRapidShot(actor) {
  return hasFeat(actor, [/^rapid\s+shot$/i, /^快速射击$/]);
}

export function hasManyshot(actor) {
  return hasFeat(actor, [/^manyshot$/i, /^多重射击$/]);
}

export function hasGreaterManyshot(actor) {
  return hasFeat(actor, [/^greater\s+manyshot$/i, /^高等多重射击$/]);
}

export function hasTwoWeaponFighting(actor) {
  return hasFeat(actor, [/^two[- ]weapon\s+fighting$/i, /^双武器战斗$/]);
}

function ownerUsers(actor) {
  return game.users?.filter?.(user => user.isGM
    || actor?.testUserPermission?.(user, "OWNER")) ?? [];
}

async function cleaveUsedThisRound(actor) {
  const combat = game.combat;
  if (!combat) return false;
  const stored = actor.getFlag?.(MODULE_ID, "cleave");
  return stored?.combatId === combat.id && stored?.round === combat.round;
}

async function markCleaveUsed(actor) {
  const combat = game.combat;
  if (!combat) return;
  await actor.setFlag?.(MODULE_ID, "cleave", {
    combatId: combat.id,
    round: combat.round
  });
}

function damageTargetActors(actor) {
  if (actor) return [actor];
  const targeted = [...(game.user?.targets ?? [])]
    .map(token => token?.actor).filter(Boolean);
  if (targeted.length) return targeted;
  return (canvas?.tokens?.controlled ?? []).map(token => token?.actor).filter(Boolean);
}

function attackItemFromEvent(ev, attacker) {
  const card = ev?.target?.closest?.(".chat-card")
    ?? ev?.currentTarget?.closest?.(".chat-card");
  const itemId = card?.dataset?.itemId;
  if (!itemId) return null;
  return attacker?.items?.get?.(itemId)
    ?? attacker?.items?.find?.(item => item.id === itemId)
    ?? null;
}

async function postCleavePrompt(attacker, item, dropped) {
  const combat = game.combat;
  const data = {
    attackerActorUuid: attacker.uuid,
    attackerActorId: attacker.id,
    weaponId: item.id,
    weaponName: item.displayName ?? item.name ?? "近战武器",
    targetName: dropped.name ?? "目标",
    combatId: combat?.id ?? null,
    round: combat?.round ?? null
  };
  const content = `<div class="easy-three-r-cleave-prompt">`
    + `<p><strong>顺势斩</strong>：${escape(attacker.name)} 用${escape(data.weaponName)}`
    + ` 击倒了 ${escape(data.targetName)}，可以立即对触及范围内的另一名敌人追加一次近战攻击。</p>`
    + `<p>点击按钮打开同一武器的 D35E 攻击窗口；取消窗口不会造成额外攻击。</p>`
    + `<p><button type="button" data-e3r-cleave-attack>`
    + `用${escape(data.weaponName)}追加攻击</button></p></div>`;
  return ChatMessage.create({
    content,
    whisper: ownerUsers(attacker).map(user => user.id),
    flags: { [MODULE_ID]: { cleavePrompt: data } }
  });
}

async function maybePromptCleave(ev, before, attackerId) {
  const attacker = game.actors?.get?.(attackerId);
  if (!attacker) return;
  const dropped = [...before.entries()]
    .filter(([target, hp]) => hp > 0
      && (Number(target?.system?.attributes?.hp?.value) || 0) <= 0)
    .map(([target]) => target);
  if (!dropped.length) return;
  const great = hasGreatCleave(attacker);
  if (!great && !hasCleave(attacker)) return;
  if (!great && await cleaveUsedThisRound(attacker)) return;
  const item = attackItemFromEvent(ev, attacker);
  if (!item || item.type !== "attack" || item.system?.actionType !== "mwak") return;
  await postCleavePrompt(attacker, item, dropped[0]);
}

function installCleaveHook(ActorDamageHelper) {
  const original = ActorDamageHelper.applyDamage;
  ActorDamageHelper.applyDamage = function(
    ev, roll, critroll, natural20, natural20Crit, fubmle, fumble20Crit,
    damage, normalDamage, material, alignment, enh, nonLethalDamage, simpleDamage,
    actor, attackerId, attackerTokenId, ammoId, incorporeal, touch
  ) {
    const targets = damageTargetActors(actor);
    const before = new Map(targets.map(target =>
      [target, Number(target?.system?.attributes?.hp?.value) || 0]));
    const result = original.call(
      this, ev, roll, critroll, natural20, natural20Crit, fubmle, fumble20Crit,
      damage, normalDamage, material, alignment, enh, nonLethalDamage, simpleDamage,
      actor, attackerId, attackerTokenId, ammoId, incorporeal, touch
    );
    return Promise.resolve(result).then(async applied => {
      try {
        await maybePromptCleave(ev, before, attackerId);
      } catch (error) {
        console.warn(`${MODULE_ID}: cleave prompt failed`, error);
      }
      return applied;
    });
  };
}

async function resolveActor(uuid, id) {
  if (uuid && typeof globalThis.fromUuid === "function") {
    const doc = await globalThis.fromUuid(uuid);
    if (doc) return doc.documentName === "Token" ? doc.actor : doc;
  }
  return game.actors?.get?.(id) ?? null;
}

function installCleaveButtons() {
  if (!globalThis.Hooks?.on) return;
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const data = message?.flags?.[MODULE_ID]?.cleavePrompt;
    if (!data) return;
    const root = html?.[0] ?? html;
    const button = root?.querySelector?.("[data-e3r-cleave-attack]");
    if (!button || button.dataset?.e3rCleaveBound) return;
    if (button.dataset) button.dataset.e3rCleaveBound = "1";
    button.addEventListener("click", async event => {
      event.preventDefault();
      button.disabled = true;
      try {
        const attacker = await resolveActor(data.attackerActorUuid, data.attackerActorId);
        if (!attacker) throw new Error("找不到顺势斩的发起者。");
        if (!game.user?.isGM && !attacker.testUserPermission?.(game.user, "OWNER")) {
          throw new Error("只有该角色所有者或 GM 可以确认顺势斩。");
        }
        const item = attacker.items?.get?.(data.weaponId)
          ?? attacker.items?.find?.(entry => entry.id === data.weaponId);
        if (!item) throw new Error("原来的武器攻击条目已不存在。");
        const great = hasGreatCleave(attacker);
        if (!great && await cleaveUsedThisRound(attacker)) {
          throw new Error("本轮已经使用过顺势斩。");
        }
        if (!great) await markCleaveUsed(attacker);
        await item.use?.({ skipDialog: false });
      } catch (error) {
        console.error(`${MODULE_ID}: cleave attack failed`, error);
        ui.notifications?.error?.(`Easy 3R：${error.message ?? "顺势斩追加攻击失败。"}`);
        button.disabled = false;
      }
    });
  });
}

let nameCompatDepth = 0;
let installed = false;

/**
 * Restore D35E's native feat recognition for the Chinese compendium:
 * - feat.originalName returns the English portion so Power Attack, Manyshot,
 *   Rapid Shot, Flurry of Blows and Weapon Focus checks see their feats;
 * - during D35E rollAttack, a temporary Babele flag lets the Two-Weapon
 *   Fighting chain use the same canonical names.
 */
function installNameCompatibility(Item35E, ItemUse) {
  const nameDescriptor = Object.getOwnPropertyDescriptor(Item35E.prototype, "originalName");
  if (nameDescriptor?.get) {
    Object.defineProperty(Item35E.prototype, "originalName", {
      configurable: true,
      get() {
        const canonical = canonicalFeatName(this);
        return canonical || nameDescriptor.get.call(this);
      }
    });
  }

  const originalGetFlag = Item35E.prototype.getFlag;
  if (typeof originalGetFlag === "function") {
    Item35E.prototype.getFlag = function(scope, key, ...rest) {
      if (nameCompatDepth > 0 && scope === "babele") {
        const canonical = canonicalFeatName(this);
        if (canonical) {
          if (key === "translated") return true;
          if (key === "originalName") return canonical;
        }
      }
      return originalGetFlag.call(this, scope, key, ...rest);
    };
  }

  const originalRollAttack = ItemUse.prototype.rollAttack;
  if (typeof originalRollAttack === "function") {
    ItemUse.prototype.rollAttack = function(...args) {
      const hadBabele = typeof globalThis.Babele !== "undefined";
      if (!hadBabele) globalThis.Babele = {};
      nameCompatDepth += 1;
      try {
        return originalRollAttack.apply(this, args);
      } finally {
        nameCompatDepth -= 1;
        if (!hadBabele && nameCompatDepth === 0) delete globalThis.Babele;
      }
    };
  }
}

export async function installFeatAutomation() {
  if (installed) return;
  try {
    const [{ Item35E }, { ItemUse }, { ActorDamageHelper }] = await Promise.all([
      import("../../../../systems/D35E/module/item/entity.js"),
      import("../../../../systems/D35E/module/item/extensions/use.js"),
      import("../../../../systems/D35E/module/actor/helpers/actorDamageHelper.js")
    ]);
    if (!Item35E || !ItemUse || !ActorDamageHelper) {
      throw new Error("D35E feat automation interfaces are unavailable");
    }
    installNameCompatibility(Item35E, ItemUse);
    installCleaveHook(ActorDamageHelper);
    installCleaveButtons();
    installed = true;
  } catch (error) {
    installed = false;
    throw error;
  }
}

export const featRuleHelpers = {
  canonicalName: canonicalFeatName,
  extractEnglishName: extractEnglishFeatName,
  hasFeat,
  hasPowerAttack,
  hasCombatExpertise,
  hasCleave,
  hasGreatCleave,
  hasBlindFight,
  hasImprovedBullRush,
  hasImprovedOverrun,
  hasRapidShot,
  hasManyshot,
  hasGreaterManyshot,
  hasTwoWeaponFighting
};
