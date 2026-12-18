import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";
import { setCondition } from "./conditions.js";
import { actorToken,armed,incapacitated,threatens } from "./sneak-attack.js";

/**
 * 3R grapple flow.
 *
 * Step 1: the target gets an opportunity attack against the attacker. If that
 * attack deals damage, the grapple fails. Improved Grapple (or an incapable
 * target, or a target that cannot threaten the attacker) skips the attack.
 * Step 2: the attacker makes a melee touch attack against the target's touch AC.
 * Step 3: both sides roll an opposed grapple check (CMB against CMB). The loser
 * does not grapple; the winner and the target both gain D35E's grappled state.
 *
 * Damage dealt by the touch check's free unarmed strike and follow-up grapple
 * maintenance are reported for the table, not silently written to hit points.
 */

let installed = false;
let d35e = null;

async function loadD35e() {
  if (d35e) return d35e;
  const [{ ItemRolls }, { Roll35e }, { ItemCombatChangesHelper }, { ActorDamageHelper }] = await Promise.all([
    import("../../../../systems/D35E/module/item/extensions/rolls.js"),
    import("../../../../systems/D35E/module/roll.js"),
    import("../../../../systems/D35E/module/item/helpers/itemCombatChangesHelper.js"),
    import("../../../../systems/D35E/module/actor/helpers/actorDamageHelper.js")
  ]);
  d35e = { ItemRolls, Roll35e, ItemCombatChangesHelper, ActorDamageHelper };
  return d35e;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));
}

function featLabel(item) {
  return `${item?.name ?? ""} ${item?.originalName ?? ""}`.trim();
}

/**
 * 3.5 PHB Improved Grapple: no opportunity attack when starting a grapple and
 * +4 on grapple checks. The +4 normally arrives through the feat's D35E changes;
 * this helper only decides whether the feat is available at all.
 */
export function hasImprovedGrapple(actor) {
  return Boolean(actor?.items?.some(item => {
    if (item.type !== "feat" || !effectIsActive(item)) return false;
    if (item.getFlag?.(MODULE_ID, "unselected")) return false;
    const label = featLabel(item);
    const named = /improved\s+grapple/i.test(label)
      || (/精通擒抱/.test(label) && !/攫抓|擒抓|improved\s+grab/i.test(label))
      || item.system?.customTag === "improvedGrapple";
    if (!named) return false;
    if (item.hasUnmetRequirements) {
      try {
        const unmet = item.hasUnmetRequirements(foundry.utils.deepClone(actor.getRollData()));
        if (Array.isArray(unmet) && unmet.length) return false;
      } catch { /* Requirement evaluation is optional in non-D35E test environments. */ }
    }
    return true;
  }));
}

const SIZE_ORDER = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];

export function sizeRank(actor) {
  const size = String(actor?.system?.traits?.actualSize ?? actor?.system?.traits?.size ?? "").toLowerCase();
  return SIZE_ORDER.indexOf(size);
}

export function prepareItemRollData(actor, item) {
  const data = actor.getRollData();
  data.item = foundry.utils.mergeObject(
    foundry.utils.deepClone(item.system ?? {}),
    item.getRollData?.() ?? {},
    { inplace: false }
  );
  return data;
}

/**
 * Add D35E's selected combat changes to a rollData object. Item attacks use the
 * item's helper; grapple checks use the actor's helper, matching D35E itself.
 */
export async function addCombatChanges(actor, attackType, rollData, item = null) {
  const { ItemCombatChangesHelper } = await loadD35e();
  try {
    const all = ItemCombatChangesHelper.getAllSelectedCombatChangesForRoll(
      actor.items, attackType, rollData, [], [], [], []
    );
    const persistent = (all ?? []).filter(change => !change.applyActionsOnlyOnce);
    const target = item?._addCombatChangesToRollData ? item : actor;
    target._addCombatChangesToRollData?.(persistent, rollData);
  } catch (error) {
    console.warn(`${MODULE_ID}: grapple combat changes were not added`, error);
  }
}

function touchAttackItem(actor) {
  const system = {
    actionType: "mwak",
    attackType: "natural",
    baseWeaponType: "unarmed strike",
    ability: { attack: "str", damage: "str", critMult: 2 },
    attackBonus: "",
    enh: 0,
    proficient: true,
    masterwork: false
  };
  return {
    name: "近战接触攻击",
    type: "attack",
    actor,
    system,
    isSpellLike: () => false,
    getRollData: () => ({})
  };
}

export async function rollTouchAttack(actor, targetActor) {
  const { ItemRolls } = await loadD35e();
  const item = touchAttackItem(actor);
  const data = prepareItemRollData(actor, item);
  await addCombatChanges(actor, "attack", data);
  const roll = await new ItemRolls(item).rollAttack({ data, primaryAttack: true });
  const total = Number(roll?.total);
  const ac = Number(targetActor?.system?.attributes?.ac?.touch?.total);
  return {
    roll,
    total: Number.isFinite(total) ? total : null,
    ac: Number.isFinite(ac) ? ac : null,
    hit: Number.isFinite(total) && Number.isFinite(ac) ? total >= ac : null
  };
}

export function threateningWeapons(targetToken, attackerToken) {
  const actor = targetToken.actor;
  const candidates = (actor?.items ?? []).filter(item =>
    item.type === "attack"
    && item.system?.actionType === "mwak"
    && armed(item)
    && threatens(targetToken, attackerToken, item).value === true);
  return candidates.sort((a, b) =>
    (Number(b.system?.enh) || 0) - (Number(a.system?.enh) || 0)
    || (Number(b.system?.attackBonus) || 0) - (Number(a.system?.attackBonus) || 0));
}

export function bestThreateningWeapon(targetToken, attackerToken) {
  return threateningWeapons(targetToken, attackerToken)[0] ?? null;
}

export async function rollOpportunityAttack(targetToken, attackerToken, attackerActor, weaponOverride = null) {
  const targetActor = targetToken.actor;
  const weapon = weaponOverride ?? bestThreateningWeapon(targetToken, attackerToken);
  if (!weapon) return null;

  const { ItemRolls } = await loadD35e();
  const data = prepareItemRollData(targetActor, weapon);
  await addCombatChanges(targetActor, weapon.type, data, weapon);
  const enh = Number(weapon.system?.enh) || 0;
  const attackRoll = await new ItemRolls(weapon).rollAttack({
    data, primaryAttack: true, replacedEnh: enh
  });
  const total = Number(attackRoll?.total);
  const ac = Number(attackerActor?.system?.attributes?.ac?.normal?.total);
  const hit = Number.isFinite(total) && Number.isFinite(ac) ? total >= ac : null;
  let damage = 0;
  let damageEntries = [];
  if (hit === true) {
    try {
      const damageRolls = await new ItemRolls(weapon).rollDamage({
        data, critical: false, primaryAttack: true, replacedEnh: enh
      });
      damage = (damageRolls ?? []).reduce((sum, entry) => sum + (Number(entry?.roll?.total) || 0), 0);
      damageEntries = (damageRolls ?? []).map(entry => ({
        roll: { total: Number(entry?.roll?.total) || 0 },
        damageType: entry?.damageType,
        damageTypeUid: entry?.damageTypeUid,
        source: entry?.source
      }));
    } catch (error) {
      console.warn(`${MODULE_ID}: grapple opportunity damage failed`, error);
    }
  }
  return {
    performed: true,
    weapon: weapon.name,
    total: Number.isFinite(total) ? total : null,
    ac: Number.isFinite(ac) ? ac : null,
    hit,
    damage,
    damageEntries,
    enh,
    attackRoll
  };
}

export async function postOpportunityDamageMessage(aoo, actor, sourceActor) {
  if (!aoo || aoo.hit !== true || !(aoo.damage > 0)) return null;
  const data = {
    actorUuid: actor.uuid,
    actorId: actor.id,
    damage: Number(aoo.damage) || 0,
    damageEntries: aoo.damageEntries ?? [],
    enh: Number(aoo.enh) || 0,
    total: Number(aoo.total) || null,
    ac: Number(aoo.ac) || null,
    weaponName: aoo.weapon ?? "近战攻击",
    sourceName: sourceActor?.name ?? "借机攻击者",
    applied: false
  };
  const content = `
    <div class="easy-three-r-aoo-damage">
      <p><strong>借机攻击命中</strong>：${escapeHtml(data.sourceName)} 用${escapeHtml(data.weaponName)}
      对 ${escapeHtml(actor.name)} 造成 ${data.damage} 点伤害。</p>
      <p>攻击检定 ${data.total ?? "?"} 对 AC ${data.ac ?? "?"}。</p>
      <button type="button" data-e3r-apply-aoo-damage style="margin-top:4px;padding:4px 10px;cursor:pointer;">应用伤害</button>
    </div>`;
  try {
    return await ChatMessage.create({
      content,
      flags: { [MODULE_ID]: { grappleAooDamage: data } }
    });
  } catch (error) {
    console.warn(`${MODULE_ID}: grapple opportunity damage card failed`, error);
    return null;
  }
}

/**
 * Apply an opportunity attack's damage to the character who was hit. D35E's
 * calculateDamageToActor is used when available so DR, energy resistance and
 * immunities are respected; otherwise the rolled total is used directly.
 */
export async function applyGrappleOpportunityDamage(actor, data) {
  if (!actor) throw new Error("找不到受伤角色。");
  if (!game.user?.isGM && !actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能应用伤害。");
  }
  const { ActorDamageHelper } = await loadD35e();
  let value = Number(data?.damage) || 0;
  let nonLethalDamage = 0;
  if (Array.isArray(data?.damageEntries) && data.damageEntries.length
    && typeof ActorDamageHelper?.calculateDamageToActor === "function") {
    const calculated = ActorDamageHelper.calculateDamageToActor(
      actor, data.damageEntries, {}, {}, Number(data.enh) || 0, false, false, false, false
    );
    value = Number(calculated?.damage) || 0;
    nonLethalDamage = Number(calculated?.nonLethalDamage) || 0;
    if (calculated?.damagePoolPossibleReductionsUpdate?.length
      && typeof actor.updateDamageReductionPoolItems === "function") {
      await actor.updateDamageReductionPoolItems(calculated.damagePoolPossibleReductionsUpdate);
    }
  }
  const hp = actor.system?.attributes?.hp ?? {};
  const temp = Number(hp.temp) || 0;
  const existingNonLethal = Number(hp.nonlethal) || 0;
  const absorbed = value > 0 ? Math.min(temp, value) : 0;
  const nonLethalHeal = value < 0 ? value : 0;
  const max = Number(hp.max) || 0;
  const nextValue = Math.min(max, Math.max(-100, (Number(hp.value) || 0) - (value - absorbed)));
  await actor.update({
    "system.attributes.hp.nonlethal": Math.max(existingNonLethal + nonLethalDamage + nonLethalHeal, 0),
    "system.attributes.hp.temp": temp - absorbed,
    "system.attributes.hp.value": nextValue
  });
  return { value, nonLethalDamage };
}

async function grappleCheck(actor) {
  const { Roll35e } = await loadD35e();
  const data = actor.getRollData();
  const base = (Number(actor.system?.attributes?.cmb?.total) || 0)
    - Math.max(0, Math.abs(Number(actor.system?.attributes?.energyDrain) || 0));
  await addCombatChanges(actor, "grapple", data);
  const feat = Number(data.featGrapple) || 0;
  data.grappleModTotal = base;
  data.featGrappleBonus = feat;
  const roll = await new Roll35e(
    "1d20 + @grappleModTotal + @featGrappleBonus", data
  ).roll();
  return {
    roll,
    total: Number(roll?.total),
    modifier: base + feat
  };
}

/**
 * Roll both sides of the opposed check. A tie goes to the higher modifier; a
 * tie on both total and modifier is rerolled (3R PHB grapple rules).
 */
async function opposedGrappleCheck(actor, targetActor) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const attacker = await grappleCheck(actor);
    const target = await grappleCheck(targetActor);
    if (attacker.total !== target.total) {
      return { attacker, target, winner: attacker.total > target.total ? "attacker" : "target", attempts: attempt + 1 };
    }
    if (attacker.modifier !== target.modifier) {
      return { attacker, target, winner: attacker.modifier > target.modifier ? "attacker" : "target", attempts: attempt + 1 };
    }
  }
  return { attacker: null, target: null, winner: null, attempts: 10 };
}

async function applyGrappled(actor, active = true) {
  if (!actor) return "missing";
  if (actor.testUserPermission?.(game.user, "OWNER")) {
    const changed = await setCondition(actor, "grappled", active);
    return changed ? "applied" : "already";
  }
  const gm = game.users?.activeGM;
  if (!gm) return "no-gm";
  if (gm.id === game.user?.id) {
    const changed = await setCondition(actor, "grappled", active);
    return changed ? "applied" : "already";
  }
  game.socket?.emit?.(`module.${MODULE_ID}`, {
    type: "grappleCondition", actorUuid: actor.uuid, active
  });
  return "delegated";
}

function conditionText(states) {
  const map = {
    applied: "已施加", already: "已处于擒抱状态", delegated: "已请求GM施加",
    "no-gm": "没有在线GM，未施加", missing: "找不到角色", failed: "施加失败"
  };
  return `攻击者：${map[states.attacker] ?? states.attacker}；目标：${map[states.target] ?? states.target}`;
}

/**
 * Full 3R start-a-grapple flow. Returns a plain result object; the HUD decides
 * what to show and whether to record the standard action.
 */
export async function startGrapple(actor, target, options = {}) {
  if (!actor) throw new Error("缺少攻击者，无法进行擒抱。");
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能进行擒抱。");
  }
  if (!target?.actor) throw new Error("请先选中一个目标 Token，再使用擒抱。");
  if (actor.uuid && target.actor.uuid === actor.uuid) throw new Error("不能把角色自身作为擒抱目标。");
  const targetActor = target.actor;
  const attackerToken = options.attackerToken ?? actorToken(actor);
  if (!attackerToken) {
    return {
      success: null, pending: true, stage: "token",
      summary: "找不到攻击者的地图 Token；借机攻击与接触攻击需要双方 Token，流程未执行。请先选中己方 Token。"
    };
  }

  const stages = { aoo: { performed: false }, touch: null, check: null, conditions: null };

  // Step 1: target's opportunity attack. Improved Grapple suppresses it.
  if (hasImprovedGrapple(actor)) {
    stages.aoo.skipped = "攻击者拥有精通擒抱，不引发目标借机攻击";
  } else if (incapacitated(targetActor)) {
    stages.aoo.skipped = "目标不能行动，无法借机攻击";
  } else {
    const threat = threatens(target, attackerToken);
    if (threat.value === null) {
      return {
        success: null, pending: true, stage: "aoo", stages,
        summary: `无法确认${target.name ?? targetActor.name}是否能借机攻击：${threat.reason}。流程未执行，请由DM核对地图。`
      };
    }
    if (threat.value === false) {
      stages.aoo.skipped = `目标不能威胁攻击者：${threat.reason}`;
    } else {
      const aoo = await rollOpportunityAttack(target, attackerToken, actor);
      if (!aoo) {
        return {
          success: null, pending: true, stage: "aoo", stages,
          summary: `目标能威胁攻击者，但没有可用于借机攻击的近战攻击条目；请由DM手动结算借机攻击后再继续擒抱。`
        };
      }
      stages.aoo = aoo;
      if (aoo.performed && aoo.hit === null) {
        return {
          success: null, pending: true, stage: "aoo", stages,
          summary: `目标${targetActor.name}的借机攻击已掷出，但缺少可比较的AC数据，流程未继续。`
        };
      }
      if (aoo.performed && aoo.hit === true && aoo.damage > 0) {
        await postOpportunityDamageMessage(aoo, actor, targetActor);
        return {
          success: false, stage: "aoo", stages,
          summary: `擒抱失败：${target.name ?? targetActor.name}借机攻击命中（${aoo.total} 对 AC ${aoo.ac}），造成 ${aoo.damage} 点伤害。`
        };
      }
    }
  }

  // Step 2: melee touch attack against touch AC.
  const skipNote = stages.aoo.skipped ? `借机攻击跳过（${stages.aoo.skipped}）；` : "";
  const touch = await rollTouchAttack(actor, targetActor);
  stages.touch = touch;
  if (touch.hit === null) {
    return {
      success: null, pending: true, stage: "touch", stages,
      summary: "接触攻击已掷出，但攻击者或目标的接触AC数据不完整，流程未继续。"
    };
  }
  if (!touch.hit) {
    return {
      success: false, stage: "touch", stages,
      summary: `擒抱失败：${skipNote}近战接触攻击 ${touch.total} 未命中${target.name ?? targetActor.name}的接触AC ${touch.ac}。`
    };
  }

  // Step 3a: a target two or more size categories larger cannot be grappled.
  const attackerSize = sizeRank(actor);
  const targetSize = sizeRank(targetActor);
  if (attackerSize >= 0 && targetSize >= 0 && targetSize - attackerSize >= 2) {
    return {
      success: false, stage: "size", stages,
      summary: `${skipNote}接触攻击命中（${touch.total} 对接触AC ${touch.ac}），但目标体型比攻击者大两个等级以上，擒抱自动失败。`
    };
  }

  // Step 3b: opposed grapple checks.
  const opposed = await opposedGrappleCheck(actor, targetActor);
  stages.check = opposed;
  if (!opposed.winner) {
    return {
      success: null, pending: true, stage: "check", stages,
      summary: "对抗擒抱检定的总值与调整值均相同，多次重掷后仍未分出胜负，请由DM裁定。"
    };
  }
  if (opposed.winner !== "attacker") {
    return {
      success: false, stage: "check", stages,
      summary: `接触攻击命中（${touch.total} 对接触AC ${touch.ac}），但对抗擒抱检定未成功：攻击者 ${opposed.attacker.total}，目标 ${opposed.target.total}（调整值 ${opposed.attacker.modifier} 对 ${opposed.target.modifier}）。${skipNote}`
    };
  }

  // Step 4: both participants are grappling. Target updates may require the GM.
  const states = {
    attacker: await applyGrappled(actor, true),
    target: await applyGrappled(targetActor, true)
  };
  stages.conditions = states;
  const checkLine = `对抗擒抱检定 ${opposed.attacker.total} 对 ${opposed.target.total}（调整值 ${opposed.attacker.modifier} 对 ${opposed.target.modifier}${opposed.attempts > 1 ? `，平手后重掷 ${opposed.attempts - 1} 次` : ""}）`;
  return {
    success: true, stage: "complete", stages,
    summary: `擒抱成功！${skipNote}接触攻击 ${touch.total} 对接触AC ${touch.ac}；${checkLine}。双方获得擒抱状态（${conditionText(states)}）。徒手击打伤害与后续维持请按角色卡/规则结算，生命值未自动扣除。`
  };
}

export function grappleDcFromActor(actor) {
  const cmd = Number(actor?.system?.attributes?.cmd?.total);
  if (Number.isFinite(cmd) && cmd > 0) return cmd;
  const cmb = Number(actor?.system?.attributes?.cmb?.total);
  if (Number.isFinite(cmb)) return 10 + cmb;
  return null;
}

export function grappleModifier(actor) {
  const cmb = Number(actor?.system?.attributes?.cmb?.total);
  return Number.isFinite(cmb) ? cmb : null;
}

/**
 * Native single-check helper retained for macros and the API. The full grapple
 * flow above does not use this because it needs both sides and both states.
 */
export async function rollGrappleAction(actor, target, options = {}) {
  if (!actor?.rollGrapple) throw new Error("缺少角色，无法进行擒抱检定。");
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能进行擒抱检定。");
  }
  if (!target?.actor) throw new Error("请先选中一个目标 Token，再使用擒抱。");
  if (actor.uuid && target.actor.uuid === actor.uuid) throw new Error("不能把角色自身作为擒抱目标。");
  const dc = grappleDcFromActor(target.actor);
  if (!Number.isFinite(dc)) throw new Error("目标没有有效的 CMD 或 CMB 数据，无法确定擒抱 DC。");
  const roll = await actor.rollGrapple(dc, options);
  const total = Number(roll?.total);
  return {
    dc,
    modifier: grappleModifier(actor),
    roll,
    total: Number.isFinite(total) ? total : null,
    success: Number.isFinite(total) ? total >= dc : null,
    targetId: target.id ?? null,
    targetName: target.name ?? target.actor?.name ?? "目标"
  };
}

export function installGrappleAutomation() {
  if (installed) return;
  installed = true;
  game.socket?.on?.(`module.${MODULE_ID}`, async payload => {
    if (payload?.type !== "grappleCondition") return;
    const gm = game.users?.activeGM;
    if (!gm || gm.id !== game.user?.id) return;
    try {
      const document = globalThis.fromUuid
        ? await globalThis.fromUuid(payload.actorUuid)
        : game.actors?.get?.(payload.actorUuid);
      const actor = document?.documentName === "Actor" ? document : document?.actor;
      if (actor) await setCondition(actor, "grappled", payload.active !== false);
    } catch (error) {
      console.error(`${MODULE_ID}: grapple condition update failed`, error);
    }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const root = html?.[0] ?? html;
    const button = root?.querySelector?.("[data-e3r-apply-aoo-damage]");
    if (!button) return;
    const data = message?.flags?.[MODULE_ID]?.grappleAooDamage
      ?? message?.getFlag?.(MODULE_ID, "grappleAooDamage");
    if (!data) return;
    if (data.applied) {
      button.disabled = true;
      button.textContent = "已应用伤害";
      return;
    }
    button.addEventListener("click", async event => {
      event.preventDefault();
      if (button.dataset.busy === "true") return;
      button.dataset.busy = "true";
      button.disabled = true;
      try {
        const document = globalThis.fromUuid
          ? await globalThis.fromUuid(data.actorUuid)
          : game.actors?.get?.(data.actorId);
        const actor = document?.documentName === "Actor" ? document : document?.actor;
        if (!actor) throw new Error("找不到受伤角色。");
        const result = await applyGrappleOpportunityDamage(actor, data);
        await message.setFlag?.(MODULE_ID, "grappleAooDamage", {
          ...data, applied: true, appliedValue: result.value, appliedNonLethal: result.nonLethalDamage
        });
        button.textContent = `已应用伤害（${result.value}）`;
        ui.notifications?.info?.(`${actor.name} 已应用 ${result.value} 点伤害。`);
      } catch (error) {
        console.error(`${MODULE_ID}: apply grapple opportunity damage failed`, error);
        button.disabled = false;
        button.dataset.busy = "false";
        ui.notifications?.warn?.(error.message ?? String(error));
      }
    });
  });
}

export const grappleRuleHelpers = {
  dcFromActor: grappleDcFromActor,
  modifier: grappleModifier,
  roll: rollGrappleAction,
  start: startGrapple,
  hasImprovedGrapple
};
