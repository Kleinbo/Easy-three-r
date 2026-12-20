import { damageRollTotal, rollNumber } from "./checks.js";
import { delegation, requestSource, approve } from "./delegation.js";
import { MODULE_ID } from "../constants.js";
import { setCondition } from "./conditions.js";
import { effectIsActive } from "./effects.js";
import { actorToken, incapacitated, threatens } from "./sneak-attack.js";
import {
  addCombatChanges, checkManeuverRange, postOpportunityDamageMessage,
  prepareItemRollData, rollOpportunityAttack, rollTouchAttack, sizeRank
} from "./grapple.js";

/**
 * 3R combat maneuvers that share the grapple structure: an optional target
 * opportunity attack, a melee touch attack, then an opposed check. Weapon
 * damage and dropped items remain table decisions unless explicitly noted.
 */

let installed = false;
let d35e = null;

async function loadD35e() {
  if (d35e) return d35e;
  const [{ ItemRolls }, { Roll35e }] = await Promise.all([
    import("../../../../systems/D35E/module/item/extensions/rolls.js"),
    import("../../../../systems/D35E/module/roll.js")
  ]);
  d35e = { ItemRolls, Roll35e };
  return d35e;
}

function featLabel(item) {
  return `${item?.name ?? ""} ${item?.originalName ?? ""}`.trim();
}

function hasImprovedFeat(actor, patterns, customTag) {
  return Boolean(actor?.items?.some(item => {
    if (item.type !== "feat" || !effectIsActive(item)) return false;
    if (item.getFlag?.(MODULE_ID, "unselected")) return false;
    const label = featLabel(item);
    const named = patterns.some(pattern => pattern.test(label))
      || (customTag && item.system?.customTag === customTag);
    if (!named) return false;
    if (item.hasUnmetRequirements) {
      try {
        const unmet = item.hasUnmetRequirements(foundry.utils.deepClone(actor.getRollData()));
        if (Array.isArray(unmet) && unmet.length) return false;
      } catch { /* Optional in non-D35E test environments. */ }
    }
    return true;
  }));
}

export function hasImprovedTrip(actor) {
  return hasImprovedFeat(actor, [/improved\s+trip/i, /精通(?:拌|绊)摔/], "improvedTrip");
}

export function hasImprovedDisarm(actor) {
  return hasImprovedFeat(actor, [/improved\s+disarm/i, /精通卸除武器/], "improvedDisarm");
}

export function hasImprovedSunder(actor) {
  return hasImprovedFeat(actor, [/improved\s+sunder/i, /精通击破武器/], "improvedSunder");
}

export function hasImprovedBullRush(actor) {
  return hasImprovedFeat(actor, [/improved\s+bull\s*rush/i, /精通冲撞/], "improvedBullRush");
}

export function hasImprovedOverrun(actor) {
  return hasImprovedFeat(actor, [/improved\s+overrun/i, /精通闯越/], "improvedOverrun");
}

async function maneuverCheck(actor, bonus = 0) {
  const { Roll35e } = await loadD35e();
  const data = actor.getRollData();
  const cmb = Number(actor.system?.attributes?.cmb?.total) || 0;
  const base = cmb - Math.max(0, Math.abs(Number(actor.system?.attributes?.energyDrain) || 0));
  data.e3rManeuverModifier = base;
  data.e3rManeuverBonus = Number(bonus) || 0;
  const roll = await new Roll35e("1d20 + @e3rManeuverModifier + @e3rManeuverBonus", data).roll();
  return {
    roll,
    total: rollNumber(roll?.total),
    modifier: base + (Number(bonus) || 0)
  };
}

async function opposedManeuver(actor, targetActor, attackerBonus = 0, targetBonus = 0) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const attacker = await maneuverCheck(actor, attackerBonus);
    const target = await maneuverCheck(targetActor, targetBonus);
    if (!Number.isFinite(attacker.total) || !Number.isFinite(target.total)) {
      return { attacker, target, winner: null, attempts: attempt + 1, invalid: true };
    }
    if (attacker.total !== target.total) {
      return {
        attacker, target,
        winner: attacker.total > target.total ? "attacker" : "target",
        attempts: attempt + 1
      };
    }
    if (attacker.modifier !== target.modifier) {
      return {
        attacker, target,
        winner: attacker.modifier > target.modifier ? "attacker" : "target",
        attempts: attempt + 1
      };
    }
  }
  return { attacker: null, target: null, winner: null, attempts: 10 };
}

function conditionText(states) {
  const map = {
    applied: "已施加", already: "已处于该状态", delegated: "已请求GM施加",
    "no-gm": "没有在线GM，未施加", missing: "找不到角色", failed: "施加失败"
  };
  return map[states];
}

async function applyCondition(actor, condition, active = true, source) {
  if (actor.testUserPermission?.(game.user, "OWNER") || game.user?.isGM) {
    const changed = await setCondition(actor, condition, active);
    return changed ? "applied" : "already";
  }
  const gm = game.users?.activeGM;
  if (!gm || gm.id === game.user?.id) return "no-gm";
  game.socket?.emit?.(`module.${MODULE_ID}`, {
    ...delegation(source), type: "maneuverUpdate", action: "condition",
    actorUuid: actor.uuid, condition, active
  });
  return "delegated";
}

async function applyItemHp(item, value, source) {
  if (item.testUserPermission?.(game.user, "OWNER") || game.user?.isGM) {
    await item.update({ "system.hp.value": value });
    return "applied";
  }
  const gm = game.users?.activeGM;
  if (!gm || gm.id === game.user?.id) return "no-gm";
  game.socket?.emit?.(`module.${MODULE_ID}`, {
    ...delegation(source), type: "maneuverUpdate", action: "itemHp",
    itemUuid: item.uuid, value
  });
  return "delegated";
}

function heldWeapons(actor) {
  return (actor?.items ?? []).filter(item =>
    item.type === "weapon"
    && item.system?.equipped
    && !item.system?.melded
    && !item.getFlag?.(MODULE_ID, "unselected"));
}

function pickHeldItem(actor) {
  const weapons = heldWeapons(actor);
  return weapons.sort((a, b) =>
    (Number(b.system?.enh) || 0) - (Number(a.system?.enh) || 0)
    || (Number(b.system?.bonus) || 0) - (Number(a.system?.bonus) || 0))[0] ?? null;
}

function attackerMeleeWeapon(actor) {
  return (actor?.items ?? []).filter(item =>
    item.type === "attack"
    && item.system?.actionType === "mwak"
    && item.system?.equipped !== false
    && !item.getFlag?.(MODULE_ID, "unselected"))
    .sort((a, b) =>
      (Number(b.system?.enh) || 0) - (Number(a.system?.enh) || 0)
      || (Number(b.system?.attackBonus) || 0) - (Number(a.system?.attackBonus) || 0))[0] ?? null;
}

async function rollWeaponDamage(actor, weapon) {
  if (!weapon) return null;
  const { ItemRolls } = await loadD35e();
  const data = prepareItemRollData(actor, weapon);
  await addCombatChanges(actor, weapon.type, data, weapon);
  try {
    const rolls = await new ItemRolls(weapon).rollDamage({
      data, critical: false, primaryAttack: true, replacedEnh: Number(weapon.system?.enh) || 0
    });
    const total = damageRollTotal(rolls);
    return total === null ? null : { total, rolls };
  } catch (error) {
    console.warn(`${MODULE_ID}: maneuver weapon damage failed`, error);
    return null;
  }
}

async function beginManeuver(actor, target, options, config) {
  if (!actor) throw new Error(`缺少攻击者，无法进行${config.name}。`);
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error(`需要该角色的所有者权限，才能进行${config.name}。`);
  }
  if (!target?.actor) throw new Error(`请先选中一个目标 Token，再使用${config.name}。`);
  if (actor.uuid && target.actor.uuid === actor.uuid) {
    throw new Error(`不能把角色自身作为${config.name}目标。`);
  }
  const targetActor = target.actor;
  const attackerToken = options.attackerToken ?? actorToken(actor);
  if (!attackerToken) {
    return {
      pending: true, stage: "token",
      summary: `找不到攻击者的地图 Token；${config.name}需要双方 Token，流程未执行。请先选中己方 Token。`
    };
  }
  if (config.inapplicable) {
    const reason = config.inapplicable(targetActor, target);
    if (reason) {
      return { pending: true, stage: "target", summary: reason, targetActor };
    }
  }

  const blocked = checkManeuverRange(attackerToken, target, config.weapon);
  if (blocked) return blocked;
  const stages = { aoo: { performed: false }, touch: null, check: null };
  if (config.improved) {
    stages.aoo.skipped = `攻击者拥有${config.improvedName}，不引发目标借机攻击`;
  } else if (incapacitated(targetActor)) {
    stages.aoo.skipped = "目标不能行动，无法借机攻击";
  } else {
    const threat = threatens(target, attackerToken);
    if (threat.value === null) {
      return {
        pending: true, stage: "aoo", stages, targetActor,
        summary: `无法确认${target.name ?? targetActor.name}是否能借机攻击：${threat.reason}。流程未执行，请由DM核对地图。`
      };
    }
    if (threat.value === false) {
      stages.aoo.skipped = `目标不能威胁攻击者：${threat.reason}`;
    } else {
      const aoo = await rollOpportunityAttack(target, attackerToken, actor);
      if (!aoo) {
        return {
          pending: true, stage: "aoo", stages, targetActor,
          summary: `目标能威胁攻击者，但没有可用于借机攻击的近战攻击条目；请由DM手动结算借机攻击后再继续${config.name}。`
        };
      }
      stages.aoo = aoo;
      if (aoo.hit === null || aoo.damageIncomplete) {
        return {
          pending: true, stage: "aoo", stages, targetActor,
          summary: `目标${targetActor.name}的借机攻击已掷出，但检定、AC 或伤害数据不完整，流程未继续。`
        };
      }
      if (aoo.performed && aoo.hit === true && aoo.damage > 0) {
        await postOpportunityDamageMessage(aoo, actor, targetActor);
        return {
          success: false, stage: "aoo", stages, targetActor,
          summary: `${config.name}失败：${target.name ?? targetActor.name}借机攻击命中（${aoo.total} 对 AC ${aoo.ac}），造成 ${aoo.damage} 点伤害。`
        };
      }
    }
  }

  const skipNote = stages.aoo.skipped ? `借机攻击跳过（${stages.aoo.skipped}）；` : "";
  const touch = await rollTouchAttack(actor, targetActor);
  stages.touch = touch;
  if (touch.hit === null) {
    return {
      pending: true, stage: "touch", stages, targetActor,
      summary: "接触攻击已掷出，但攻击者或目标的接触AC数据不完整，流程未继续。"
    };
  }
  if (!touch.hit) {
    return {
      success: false, stage: "touch", stages, targetActor,
      summary: `${config.name}失败：${skipNote}近战接触攻击 ${touch.total} 未命中${target.name ?? targetActor.name}的接触AC ${touch.ac}。`
    };
  }

  const opposed = await opposedManeuver(
    actor, targetActor, config.bonus, config.targetBonus
  );
  stages.check = opposed;
  if (opposed.invalid) {
    return { success: null, pending: true, stage: "check", stages,
      summary: "对抗检定未取得有效结果，请由 DM 核对。" };
  }
  if (!opposed.winner) {
    return {
      pending: true, stage: "check", stages, targetActor,
      summary: `对抗检定总值与调整值均相同，多次重掷后仍未分出胜负，请由DM裁定${config.name}结果。`
    };
  }
  return {
    pending: false, stage: "check", stages, targetActor, touch, opposed,
    skipNote,
    success: opposed.winner === "attacker",
    checkLine: `对抗检定 ${opposed.attacker.total} 对 ${opposed.target.total}（调整值 ${opposed.attacker.modifier} 对 ${opposed.target.modifier}${opposed.attempts > 1 ? `，平手后重掷 ${opposed.attempts - 1} 次` : ""}）`
  };
}

export async function startTrip(actor, target, options = {}) {
  const improved = hasImprovedTrip(actor);
  const result = await beginManeuver(actor, target, options, {
    name: "绊摔", improved, improvedName: "精通绊摔", bonus: improved ? 4 : 0
  });
  if (result.pending || result.stage !== "check") return result;
  if (!result.success) {
    return {
      ...result,
      summary: `${result.skipNote}接触攻击命中（${result.touch.total} 对接触AC ${result.touch.ac}），但${result.checkLine}未成功，${result.targetActor.name}未被绊倒；若其仍能行动，可按规则立即反摔攻击者（由DM裁定）。`
    };
  }
  const state = await applyCondition(result.targetActor, "prone", true, actor);
  return {
    ...result,
    state,
    summary: `绊摔成功！${result.skipNote}接触攻击 ${result.touch.total} 对接触AC ${result.touch.ac}；${result.checkLine}。${result.targetActor.name}陷入俯卧状态（${conditionText(state)}）。`
  };
}

export async function startDisarm(actor, target, options = {}) {
  const improved = hasImprovedDisarm(actor);
  const result = await beginManeuver(actor, target, options, {
    name: "卸除武器", improved, improvedName: "精通卸除武器", bonus: improved ? 4 : 0,
    inapplicable(targetActor) {
      const item = pickHeldItem(targetActor);
      if (!item) return `${targetActor.name}没有装备中的手持武器，无法卸除武器（天生武器与徒手攻击不能被卸除）。`;
      return null;
    }
  });
  if (result.pending || result.stage !== "check") return result;
  const item = pickHeldItem(result.targetActor);
  if (!result.success) {
    const counter = hasImprovedDisarm(result.targetActor)
      ? "目标拥有精通卸除武器，可按规则立即反卸攻击者的武器（由DM裁定）。"
      : "目标可按规则立即反卸攻击者的武器（由DM裁定）。";
    return {
      ...result,
      itemName: item?.name ?? null,
      summary: `${result.skipNote}接触攻击命中（${result.touch.total} 对接触AC ${result.touch.ac}），但${result.checkLine}未成功，${result.targetActor.name}的${item?.name ?? "武器"}未被卸除。${counter}`
    };
  }
  return {
    ...result,
    itemName: item?.name ?? null,
    summary: `卸除武器成功！${result.skipNote}接触攻击 ${result.touch.total} 对接触AC ${result.touch.ac}；${result.checkLine}。${result.targetActor.name}需丢弃或收起一件手持武器：${item?.name ?? "目标武器"}（物品栏未自动修改，请玩家/DM确认）。`
  };
}

export async function startSunder(actor, target, options = {}) {
  const improved = hasImprovedSunder(actor);
  const selectedWeapon = attackerMeleeWeapon(actor);
  const result = await beginManeuver(actor, target, options, {
    weapon: selectedWeapon,
    name: "击破武器", improved, improvedName: "精通击破武器", bonus: improved ? 4 : 0,
    inapplicable(targetActor) {
      const item = pickHeldItem(targetActor);
      if (!item) return `${targetActor.name}没有装备中的可击破武器或物品。`;
      if (!selectedWeapon) return "攻击者没有可用的近战攻击条目，无法击破武器。";
      return null;
    }
  });
  if (result.pending || result.stage !== "check") return result;
  const item = pickHeldItem(result.targetActor);
  if (!result.success) {
    return {
      ...result,
      itemName: item?.name ?? null,
      summary: `${result.skipNote}接触攻击命中（${result.touch.total} 对接触AC ${result.touch.ac}），但${result.checkLine}未成功，${result.targetActor.name}的${item?.name ?? "物品"}未受损。`
    };
  }

  const currentWeapon = attackerMeleeWeapon(actor);
  const weapon = currentWeapon === selectedWeapon ? currentWeapon : null;
  const damage = await rollWeaponDamage(actor, weapon);
  let itemNote = "未能掷出攻击者武器伤害，请手动结算物品伤害。";
  let itemState = null;
  if (damage && item) {
    const hardness = Number(item.system?.hardness) || 0;
    const before = rollNumber(item.system?.hp?.value);
    const afterHardness = Math.max(0, damage.total - hardness);
    if (Number.isFinite(before)) {
      const next = Math.max(0, before - afterHardness);
      itemState = await applyItemHp(item, next, actor);
      itemNote = `武器伤害 ${damage.total}，扣除硬度 ${hardness} 后为 ${afterHardness}；${item.name} 生命值 ${before} → ${next}（${conditionText(itemState)}）`;
    } else {
      itemNote = `武器伤害 ${damage.total}，物品硬度 ${hardness}；该物品没有生命值数据，请手动结算。`;
    }
  }
  return {
    ...result,
    itemName: item?.name ?? null,
    weaponName: weapon?.name ?? null,
    damageTotal: damage?.total ?? null,
    itemState,
    summary: `击破武器成功！${result.skipNote}接触攻击 ${result.touch.total} 对接触AC ${result.touch.ac}；${result.checkLine}。目标物品：${item?.name ?? "未知"}。${weapon ? `攻击武器：${weapon.name}；` : ""}${itemNote}。`
  };
}

async function abilityModifier(actor, ability) {
  const data = actor?.getRollData?.() ?? {};
  const raw = Number(data.abilities?.[ability]?.mod
    ?? actor?.system?.abilities?.[ability]?.mod
    ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

async function abilityCheck(actor, ability, bonus = 0) {
  const { Roll35e } = await loadD35e();
  const data = actor?.getRollData?.() ?? {};
  const modifier = await abilityModifier(actor, ability) + (Number(bonus) || 0);
  data.e3rAbilityCheckModifier = modifier;
  const roll = await new Roll35e("1d20 + @e3rAbilityCheckModifier", data).roll();
  return { roll, total: rollNumber(roll?.total), modifier, ability };
}

async function bestAbilityFor(actor, abilities) {
  let best = { ability: abilities[0], modifier: -Infinity };
  for (const ability of abilities) {
    const modifier = await abilityModifier(actor, ability);
    if (modifier > best.modifier) best = { ability, modifier };
  }
  return best;
}

async function opposedAbilityCheck(attacker, defender, options = {}) {
  const attackerAbility = options.attackerAbility ?? "str";
  const defenderAbilities = options.defenderAbilities ?? ["str"];
  const attackerBonus = Number(options.attackerBonus) || 0;
  const defenderBonus = Number(options.defenderBonus) || 0;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const attackerResult = await abilityCheck(attacker, attackerAbility, attackerBonus);
    const defenderChoice = await bestAbilityFor(defender, defenderAbilities);
    const defenderResult = await abilityCheck(defender, defenderChoice.ability, defenderBonus);
    if (!Number.isFinite(attackerResult.total) || !Number.isFinite(defenderResult.total)) {
      return {
        attacker: attackerResult, defender: defenderResult, winner: null,
        attempts: attempt + 1, invalid: true
      };
    }
    if (attackerResult.total !== defenderResult.total) {
      return {
        attacker: attackerResult, defender: defenderResult,
        winner: attackerResult.total > defenderResult.total ? "attacker" : "target",
        attempts: attempt + 1
      };
    }
    if (attackerResult.modifier !== defenderResult.modifier) {
      return {
        attacker: attackerResult, defender: defenderResult,
        winner: attackerResult.modifier > defenderResult.modifier ? "attacker" : "target",
        attempts: attempt + 1
      };
    }
  }
  return { attacker: null, defender: null, winner: null, attempts: 10 };
}

function preparePushManeuver(actor, target, options, config) {
  if (!actor) throw new Error(`缺少攻击者，无法进行${config.name}。`);
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error(`需要该角色的所有者权限，才能进行${config.name}。`);
  }
  if (!target?.actor) throw new Error(`请先选中一个目标 Token，再使用${config.name}。`);
  if (actor.uuid && target.actor.uuid === actor.uuid) {
    throw new Error(`不能把角色自身作为${config.name}目标。`);
  }
  const targetActor = target.actor;
  const attackerToken = options.attackerToken ?? actorToken(actor);
  if (!attackerToken) {
    return {
      result: {
        pending: true, stage: "token",
        summary: `找不到攻击者的地图 Token，${config.name}需要双方 Token，流程未执行。请先选中己方 Token。`
      }
    };
  }
  const blocked = checkManeuverRange(attackerToken, target, null);
  if (blocked) return { result: blocked };
  const attackerSize = sizeRank(actor);
  const targetSize = sizeRank(targetActor);
  if (attackerSize < 0 || targetSize < 0) {
    return {
      result: {
        pending: true, stage: "size",
        summary: `无法确认攻击者或目标的体型，${config.name}未自动结算。`
      }
    };
  }
  if (targetSize - attackerSize > 1) {
    return {
      result: {
        pending: true, stage: "size", targetActor,
        summary: `${targetActor.name}的体型比攻击者大两个等级以上，按规则无法${config.name}。`
      }
    };
  }
  const stages = { aoo: { performed: false }, check: null };
  if (config.improved) {
    stages.aoo.skipped = `攻击者拥有${config.improvedName}，不引发目标借机攻击`;
  } else if (incapacitated(targetActor)) {
    stages.aoo.skipped = "目标不能行动，无法借机攻击";
  }
  return { attackerToken, targetActor, stages };
}

async function resolvePushOpportunity(actor, target, attackerToken, targetActor, stages, config) {
  if (config.improved || incapacitated(targetActor)) return null;
  const threat = threatens(target, attackerToken);
  if (threat.value === null) {
    return {
      pending: true, stage: "aoo", stages, targetActor,
      summary: `无法确认${target.name ?? targetActor.name}是否能够借机攻击：${threat.reason}。流程未执行，请由DM核对地图。`
    };
  }
  if (threat.value === false) {
    stages.aoo.skipped = `目标不能威胁攻击者：${threat.reason}`;
    return null;
  }
  const aoo = await rollOpportunityAttack(target, attackerToken, actor);
  if (!aoo) {
    return {
      pending: true, stage: "aoo", stages, targetActor,
      summary: `目标能威胁攻击者，但没有可用于借机攻击的近战攻击条目；请由DM手动结算借机攻击后再继续${config.name}。`
    };
  }
  stages.aoo = aoo;
  if (aoo.hit === null || aoo.damageIncomplete) {
    return {
      pending: true, stage: "aoo", stages, targetActor,
      summary: `目标${targetActor.name}的借机攻击已掷出，但检定、AC或伤害数据不完整，流程未继续。`
    };
  }
  if (aoo.performed && aoo.hit === true && aoo.damage > 0) {
    await postOpportunityDamageMessage(aoo, actor, targetActor);
    return {
      success: false, stage: "aoo", stages, targetActor,
      summary: `${config.name}失败：${target.name ?? targetActor.name}借机攻击命中（${aoo.total} 对 AC ${aoo.ac}），造成 ${aoo.damage} 点伤害。`
    };
  }
  return null;
}

export async function startBullRush(actor, target, options = {}) {
  const improved = hasImprovedBullRush(actor);
  const config = { name: "冲撞", improved, improvedName: "精通冲撞" };
  const prep = preparePushManeuver(actor, target, options, config);
  if (prep.result) return prep.result;
  const { attackerToken, targetActor, stages } = prep;
  const aooResult = await resolvePushOpportunity(
    actor, target, attackerToken, targetActor, stages, config
  );
  if (aooResult) return aooResult;
  const bonus = (improved ? 4 : 0) + (options.charge ? 2 : 0);
  const opposed = await opposedAbilityCheck(actor, targetActor, {
    attackerAbility: "str", defenderAbilities: ["str"], attackerBonus: bonus
  });
  stages.check = opposed;
  if (opposed.invalid) {
    return {
      success: null, pending: true, stage: "check", stages, targetActor, opposed,
      summary: "力量对抗未能取得有效结果，请由DM核对。"
    };
  }
  if (!opposed.winner) {
    return {
      pending: true, stage: "check", stages, targetActor, opposed,
      summary: "力量对抗总值与调整值均相同，多次重掷后仍未分出胜负，请由DM裁定冲撞结果。"
    };
  }
  const success = opposed.winner === "attacker";
  const margin = success ? opposed.attacker.total - opposed.defender.total : 0;
  const pushFeet = success ? 5 + Math.max(0, Math.floor(margin / 5)) * 5 : 0;
  const skipNote = stages.aoo.skipped ? `借机攻击跳过（${stages.aoo.skipped}）；` : "";
  const checkLine = `力量对抗 ${opposed.attacker.total} 对 ${opposed.defender.total}（调整值 ${opposed.attacker.modifier} 对 ${opposed.defender.modifier}${opposed.attempts > 1 ? `，平手后重掷 ${opposed.attempts - 1} 次` : ""}）`;
  return {
    success, pending: false, stage: "check", stages, targetActor, opposed, pushFeet,
    summary: success
      ? `冲撞成功！${skipNote}${checkLine}。${targetActor.name}被推后 ${pushFeet} 尺；攻击者可以随目标移动不超过自身速度的距离，请手动移动 Token，并避免把目标推过其他生物或障碍。`
      : `冲撞失败！${skipNote}${checkLine}。${targetActor.name}未被推退，攻击者不能继续随目标前进。`
  };
}

export async function startOverrun(actor, target, options = {}) {
  const improved = hasImprovedOverrun(actor);
  const config = { name: "闯越", improved, improvedName: "精通闯越" };
  const prep = preparePushManeuver(actor, target, options, config);
  if (prep.result) return prep.result;
  const { attackerToken, targetActor, stages } = prep;
  const aooResult = await resolvePushOpportunity(
    actor, target, attackerToken, targetActor, stages, config
  );
  if (aooResult) return aooResult;
  if (!improved && options.defenderAvoids === true) {
    return {
      success: true, pending: false, stage: "avoid", stages, targetActor, avoided: true,
      summary: "目标选择避让：无需进行对抗，已经让开空间；攻击者可以继续移动穿过目标原来的位置（请手动移动 Token），目标不会俯卧。"
    };
  }
  const bonus = improved ? 4 : 0;
  const opposed = await opposedAbilityCheck(actor, targetActor, {
    attackerAbility: "str", defenderAbilities: ["str", "dex"], attackerBonus: bonus
  });
  stages.check = opposed;
  if (opposed.invalid) {
    return {
      success: null, pending: true, stage: "check", stages, targetActor, opposed,
      summary: "力量对抗未能取得有效结果，请由DM核对。"
    };
  }
  if (!opposed.winner) {
    return {
      pending: true, stage: "check", stages, targetActor, opposed,
      summary: "力量对抗总值与调整值均相同，多次重掷后仍未分出胜负，请由DM裁定闯越结果。"
    };
  }
  const success = opposed.winner === "attacker";
  const skipNote = stages.aoo.skipped ? `借机攻击跳过（${stages.aoo.skipped}）；` : "";
  const choice = opposed.defender?.ability === "dex" ? "敏捷" : "力量";
  const checkLine = `力量对抗 ${opposed.attacker.total} 对 ${opposed.defender.total}（攻击者力量调整值 ${opposed.attacker.modifier}，目标${choice}调整值 ${opposed.defender.modifier}${opposed.attempts > 1 ? `，平手后重掷 ${opposed.attempts - 1} 次` : ""}）`;
  if (!success) {
    const avoidNote = improved ? "" : "（未拥有精通闯越时，目标本可选择避让；本次按目标阻挡结算。）";
    return {
      success: false, pending: false, stage: "check", stages, targetActor, opposed,
      summary: `闯越失败！${skipNote}${checkLine}。攻击者停在目标前方一格，移动结束。${avoidNote}`
    };
  }
  const state = await applyCondition(targetActor, "prone", true, actor);
  const avoidNote = improved ? "" : "（未拥有精通闯越时，目标本可选择避让；本次按目标阻挡结算。）";
  return {
    success: true, pending: false, stage: "check", stages, targetActor, opposed, state,
    summary: `闯越成功！${skipNote}${checkLine}。${targetActor.name}被撞倒并陷入俯卧状态（${conditionText(state)}）；攻击者可以移动穿过目标原来的空间，请手动移动 Token。${avoidNote}`
  };
}

export function installManeuverAutomation() {
  if (installed) return;
  installed = true;
  game.socket?.on?.(`module.${MODULE_ID}`, async payload => {
    if (payload?.type !== "maneuverUpdate") return;
    try {
      const source = await requestSource(payload);
      if (!source) return;
      if (payload.action === "itemHp") {
        const item = await fromUuid(payload.itemUuid);
        const hp = item?.system?.hp?.value;
        const value = payload.value;
        if (item?.type !== "weapon" || !item.actor || !item.system.equipped ||
            !Number.isFinite(hp) || !Number.isFinite(value) || value < 0 || value >= hp) return;
        if (await approve(payload, source, `破武 ${item.actor.name} 的 ${item.name} HP ${hp} → ${value}`) &&
            item.system.hp.value === hp && item.system.equipped) await item.update({ "system.hp.value": value });
        return;
      }
      if (payload.action !== "condition" || payload.condition !== "prone") return;
      if (payload.active !== true) return;
      const actor = await fromUuid(payload.actorUuid);
      if (actor?.documentName === "Actor" && await approve(payload, source, `使 ${actor.name} 俯卧`)) {
        await setCondition(actor, "prone", true);
      }
    } catch (error) {
      console.error(`${MODULE_ID}: maneuver update failed`, error);
    }
  });
}

export const maneuverRuleHelpers = {
  hasImprovedTrip,
  hasImprovedDisarm,
  hasImprovedSunder,
  hasImprovedBullRush,
  hasImprovedOverrun,
  trip: startTrip,
  disarm: startDisarm,
  sunder: startSunder,
  bullRush: startBullRush,
  overrun: startOverrun
};
