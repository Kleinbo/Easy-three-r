import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";
import { movementThreats } from "./sneak-attack.js";
import { threateningWeapons } from "./grapple.js";

const notified = new Set();
const confirming = new WeakSet();
let round = null;
const escape = text => String(text).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

function departurePoints(document, movement) {
  const mover = document.object;
  const path = [movement.origin, ...movement.passed.waypoints];
  const cell = point => `${Math.floor((point.x + mover.w / 2) / canvas.grid.size)}:${Math.floor((point.y + mover.h / 2) / canvas.grid.size)}`;
  return {
    cell,
    origin: cell(movement.origin),
    points: path.slice(0, -1).filter((point, index) => cell(point) !== cell(path[index + 1]))
  };
}

function moverAt(document, point) {
  const mover = document.object;
  return {
    actor: mover.actor, x: point.x, y: point.y, w: mover.w, h: mover.h,
    document: { elevation: point.elevation }
  };
}

function tokenFor(moverDocument, actorUuid, tokenId) {
  const tokens = canvas.tokens?.placeables ?? [];
  return tokens.find(token => token.id === tokenId && token.actor?.uuid === actorUuid)
    ?? null;
}

function hasWithdrawn(actor, combat, tokenId) {
  const flag = actor?.getFlag?.(MODULE_ID, "withdraw");
  return Boolean(flag
    && flag.combatId === combat.id
    && flag.round === combat.round
    && flag.turn === combat.turn
      && (!flag.tokenId || flag.tokenId === tokenId));
}

/**
 * Combat Reflexes is normally represented by D35E changes that raise
 * system.attributes.maxAoO. Keep a name/tag fallback for compendiums that
 * only carry the feat text or a custom tag.
 */
export function hasCombatReflexes(actor) {
  return Boolean(actor?.items?.some(item => {
    if (item.type !== "feat" || !effectIsActive(item)) return false;
    if (item.getFlag?.(MODULE_ID, "unselected")) return false;
    const label = `${item.name ?? ""} ${item.originalName ?? ""} ${item.system?.originalName ?? ""}`;
    return /combat\s+reflexes/i.test(label)
      || /战斗反射/.test(label)
      || item.system?.customTag === "combatReflexes"
      || item.system?.customTag === "combat-reflexes";
  }));
}

function dexModifier(actor) {
  const value = Number(actor?.system?.abilities?.dex?.mod);
  return Number.isFinite(value) ? value : 0;
}

function combatantFor(combat, actor, tokenId) {
  const combatants = Array.from(combat?.combatants ?? []);
  return combatants.find(combatant => combatant.tokenId === tokenId
      && combatant.actor?.uuid === actor?.uuid)
    ?? combatants.find(combatant => combatant.actor?.uuid === actor?.uuid)
    ?? null;
}

function maxOpportunities(actor, combatant) {
  const native = Number(combatant?.flags?.D35E?.aaoCount
    ?? combatant?.getFlag?.("D35E", "aaoCount"));
  const system = Number(actor?.system?.attributes?.maxAoO);
  const positive = [native, system].filter(value => Number.isFinite(value) && value > 0);
  let max = positive.length ? Math.max(...positive) : 1;
  if (hasCombatReflexes(actor)) max = Math.max(max, 1 + Math.max(0, dexModifier(actor)));
  return Math.max(1, max);
}

function tokenKey(tokenId) {
  return tokenId ?? "default";
}

function customUsed(actor, combat, tokenId) {
  if (!combat) return 0;
  try {
    const stored = actor?.getFlag?.(MODULE_ID, "aooUsed");
    if (stored?.combatId !== combat.id || stored?.round !== combat.round) return 0;
    return Math.max(0, Number(stored.counts?.[tokenKey(tokenId)]) || 0);
  } catch {
    return 0;
  }
}

/**
 * Remaining opportunity attacks for one creature. D35E tracks
 * usedAaoCount/aaoCount on the combatant. A second count on the actor records
 * attacks confirmed through these prompts, so a player-owned actor does not
 * need permission to edit the combat document and a full-attack dialog cannot
 * bypass the limit. The effective value is the larger of the two.
 */
export function opportunityState(actor, tokenId = null) {
  const combat = game.combat;
  const combatant = combatantFor(combat, actor, tokenId);
  const max = maxOpportunities(actor, combatant);
  let nativeUsed = 0;
  if (combatant) {
    const value = Number(combatant.flags?.D35E?.usedAaoCount
      ?? combatant.getFlag?.("D35E", "usedAaoCount"));
    nativeUsed = Number.isFinite(value) ? Math.max(0, value) : 0;
  }
  const used = Math.max(nativeUsed, customUsed(actor, combat, tokenId));
  return { max, used, remaining: Math.max(0, max - used), combatant };
}

async function markOpportunityUse(actor, tokenId, beforeUsed) {
  const combat = game.combat;
  if (!combat) return;
  let counts = {};
  try {
    const stored = actor.getFlag?.(MODULE_ID, "aooUsed");
    if (stored?.combatId === combat.id && stored?.round === combat.round) {
      counts = { ...(stored.counts ?? {}) };
    }
  } catch { /* Missing flags are treated as an empty count. */ }
  const key = tokenKey(tokenId);
  counts[key] = Math.max(
    Math.max(0, Number(counts[key]) || 0),
    Math.max(0, Number(beforeUsed) || 0)
  ) + 1;
  await actor.setFlag(MODULE_ID, "aooUsed", {
    combatId: combat.id,
    round: combat.round,
    counts
  });
}

function promptRecipients(actor) {
  const users = game.users?.filter?.(user => user.isGM
    || actor?.testUserPermission?.(user, "OWNER")) ?? [];
  return users.map(user => user.id);
}

async function notifyGm(content) {
  return ChatMessage.create({
    whisper: game.users.filter(user => user.isGM).map(user => user.id),
    content
  });
}

async function postOpportunityPrompt(moverDocument, mover, enemy, weapons, point, key) {
  const enemyActor = enemy.actor;
  const state = opportunityState(enemyActor, enemy.id);
  const data = {
    key,
    combatId: game.combat.id,
    round: game.combat.round,
    turn: game.combat.turn,
    moverActorUuid: mover.actor?.uuid ?? moverDocument.actor?.uuid,
    moverTokenId: mover.id ?? moverDocument.id,
    moverName: mover.name ?? mover.actor?.name ?? moverDocument.name ?? "移动者",
    enemyActorUuid: enemyActor.uuid,
    enemyTokenId: enemy.id,
    enemyName: enemy.name ?? enemyActor.name,
    triggerPoint: { x: point.x, y: point.y, elevation: Number(point.elevation) || 0 },
    weapons: weapons.map(weapon => ({ id: weapon.id, name: weapon.name }))
  };
  const buttons = data.weapons.map(weapon =>
    `<button type="button" data-e3r-aoo-confirm data-e3r-aoo-weapon-id="${escape(weapon.id)}" title="打开 D35E 攻击窗口">`
    + `${escape(weapon.name)}</button>`).join(" ");
  const content = `<div class="easy-three-r-aoo-prompt">`
    + `<p><strong>移动借机机会</strong>：${escape(data.moverName)} 离开了 ${escape(data.enemyName)} 威胁的格子。</p>`
    + `<p>${escape(data.enemyName)} 当前每轮可进行 ${state.max} 次借机攻击，剩余 ${state.remaining} 次。`
    + `点击下面的武器按钮打开 D35E 攻击窗口，在窗口中确认攻击方式；取消窗口不会消耗次数。</p>`
    + `<p>${buttons}</p></div>`;
  return ChatMessage.create({
    content,
    whisper: promptRecipients(enemyActor),
    flags: { [MODULE_ID]: { aooPrompt: data } }
  });
}

function promptData(message) {
  return message?.flags?.[MODULE_ID]?.aooPrompt
    ?? message?.getFlag?.(MODULE_ID, "aooPrompt");
}

function disablePromptButtons(root, used = false) {
  for (const button of root.querySelectorAll("[data-e3r-aoo-confirm]")) {
    button.disabled = true;
    if (used) button.textContent = "已确认借机";
  }
}

function restorePromptButtons(root, data) {
  for (const button of root.querySelectorAll("[data-e3r-aoo-confirm]")) {
    const weapon = data.weapons?.find(entry =>
      entry.id === button.getAttribute("data-e3r-aoo-weapon-id"));
    button.disabled = false;
    button.dataset.busy = "false";
    if (weapon) button.textContent = weapon.name;
  }
}

async function confirmOpportunity(message, data, weaponId, button, root) {
  const user = game.user;
  const combat = game.combat;
  if (!combat || !combat.started || combat.id !== data.combatId
    || combat.round !== data.round || combat.turn !== data.turn) {
    throw new Error("这次借机机会已经过期，只能在移动发生的当前回合确认。");
  }
  const enemy = tokenFor(null, data.enemyActorUuid, data.enemyTokenId);
  const mover = tokenFor(null, data.moverActorUuid, data.moverTokenId);
  if (!enemy || !mover) throw new Error("找不到借机攻击者或移动者 Token。");
  const enemyActor = enemy.actor;
  if (!user.isGM && !enemyActor?.testUserPermission?.(user, "OWNER")) {
    throw new Error("只有 GM 或该角色的所有者可以确认借机攻击。");
  }
  const before = opportunityState(enemyActor, enemy.id);
  if (before.remaining <= 0) throw new Error(`${data.enemyName} 本轮的借机次数已经用完。`);
  const point = data.triggerPoint;
  const triggerMover = moverAt(mover.document, point);
  const weapon = threateningWeapons(enemy, triggerMover).find(item => item.id === weaponId);
  if (!weapon) throw new Error("所选武器已不能威胁离开的格子，可能已被收起、移出或地形发生变化。");
  const targets = Array.from(game.user.targets ?? []);
  for (const target of targets) {
    await target.setTarget?.(false, { user, releaseOthers: false });
  }
  await mover.setTarget?.(true, { user, releaseOthers: true, groupSelection: false });
  disablePromptButtons(root);
  button.textContent = "等待攻击窗口…";
  let result;
  try {
    result = await weapon.use({ skipDialog: false });
  } catch (error) {
    console.error(`${MODULE_ID}: 借机攻击窗口失败`, error);
    button.disabled = false;
    button.textContent = weapon.name;
    throw error;
  }
  if (!result?.wasRolled) {
    restorePromptButtons(root, data);
    ui.notifications?.info?.("已取消借机攻击，借机次数没有消耗。");
    return;
  }
  await markOpportunityUse(enemyActor, enemy.id, before.used).catch(error =>
    console.warn(`${MODULE_ID}: 借机次数记录失败`, error));
  const next = {
    ...data, used: true, usedWeaponId: weapon.id,
    usedBy: user.id, usedAt: Date.now()
  };
  await message.setFlag?.(MODULE_ID, "aooPrompt", next).catch(error =>
    console.warn(`${MODULE_ID}: 借机提示标记失败`, error));
  disablePromptButtons(root, true);
  ui.notifications?.info?.(`${data.enemyName} 已确认借机攻击；本轮剩余次数以 D35E 战斗追踪器为准。`);
}

function installPromptListener() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const root = html?.[0] ?? html;
    const buttons = root?.querySelectorAll?.("[data-e3r-aoo-confirm]");
    if (!buttons?.length) return;
    const data = promptData(message);
    if (!data) return;
    if (data.used) {
      disablePromptButtons(root, true);
      return;
    }
    for (const button of buttons) {
      button.addEventListener("click", async event => {
        event.preventDefault();
        if (button.dataset.busy === "true" || confirming.has(message) || promptData(message)?.used) return;
        confirming.add(message);
        button.dataset.busy = "true";
        try {
          await confirmOpportunity(
            message, data, button.getAttribute("data-e3r-aoo-weapon-id"), button, root
          );
        } catch (error) {
          console.error(`${MODULE_ID}: 移动借机确认失败`, error);
          restorePromptButtons(root, data);
          ui.notifications?.warn?.(error.message ?? String(error));
        } finally {
          confirming.delete(message);
        }
      });
    }
  });
}

/**
 * Offer opportunity attacks when a token moves out of an enemy's threatened
 * area. The prompt is whispered to the GM and the attacker's owners; a clicked
 * weapon opens D35E's own attack dialog so the table still chooses attack
 * options. D35E combatant counters track how many opportunities remain.
 */
export function installMovementOpportunities() {
  Hooks.on("moveToken", (document, movement, operation) => {
    if (game.users.activeGM?.id !== game.user.id || !game.combat?.started || operation.isUndo) return;
    if (movement.passed.waypoints.some(point => CONFIG.Token.movement.actions[point.action]?.teleport)) return;
    const key = `${game.combat.id}:${game.combat.round}`;
    if (round !== key) { notified.clear(); round = key; }
    const state = document.getFlag(MODULE_ID, "movement");
    // Only explicitly activated step mode suppresses movement opportunities. Distance alone never does.
    if (state?.turn === key && state.mode === "step") return;
    try {
      const enemies = movementThreats(document, movement)
        .filter(enemy => !notified.has(`${document.uuid}:${enemy.id}`));
      if (!enemies.length) return;
      const mover = document.object;
      const { cell, origin, points } = departurePoints(document, movement);
      const withdrawing = hasWithdrawn(mover.actor, game.combat, document.id);
      const checkedPoints = withdrawing
        ? points.filter(point => cell(point) !== origin)
        : points;
      const offered = [];
      const manual = [];
      for (const enemy of enemies) {
        const remaining = opportunityState(enemy.actor, enemy.id).remaining;
        if (remaining <= 0) {
          notified.add(`${document.uuid}:${enemy.id}`);
          continue;
        }
        let weapons = [];
        let triggerPoint = null;
        for (const point of checkedPoints) {
          weapons = threateningWeapons(enemy, moverAt(document, point));
          if (weapons.length) { triggerPoint = point; break; }
        }
        if (weapons.length) offered.push({ enemy, weapons, triggerPoint });
        else if (!withdrawing) manual.push(enemy);
      }
      for (const enemy of manual) notified.add(`${document.uuid}:${enemy.id}`);
      if (manual.length) {
        notifyGm(`<p><strong>移动借机提醒</strong>：${escape(document.name)}离开了${manual.map(enemy => escape(enemy.name)).join("、")}威胁的格子，但未能找到可用的近战攻击条目。</p><p>请 GM 核对手动处理；滚翻、特殊能力与借机次数仍由 DM 裁定。</p>`)
          .catch(error => console.error(`${MODULE_ID} 移动借机提醒`, error));
      }
      for (const { enemy, weapons, triggerPoint } of offered) {
        notified.add(`${document.uuid}:${enemy.id}`);
        postOpportunityPrompt(document, mover, enemy, weapons, triggerPoint, key)
          .catch(error => console.error(`${MODULE_ID} 移动借机提示`, error));
      }
    } catch (error) {
      console.error(`${MODULE_ID} 移动威胁判定`, error);
    }
  });
  installPromptListener();
  Hooks.on("canvasTearDown", () => { notified.clear(); round = null; });
}
