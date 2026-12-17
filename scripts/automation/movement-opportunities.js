import { MODULE_ID } from "../constants.js";
import { movementThreats } from "./sneak-attack.js";
import {
  bestThreateningWeapon, rollOpportunityAttack, postOpportunityDamageMessage
} from "./grapple.js";

const notified = new Set();
const spent = new Set();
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

function hasWithdrawn(actor, combat, tokenId) {
  const flag = actor?.getFlag?.(MODULE_ID, "withdraw");
  return Boolean(flag
    && flag.combatId === combat.id
    && flag.round === combat.round
    && flag.turn === combat.turn
    && (!flag.tokenId || flag.tokenId === tokenId));
}

function loadSpent(combat, key) {
  spent.clear();
  try {
    const stored = combat.getFlag(MODULE_ID, "aooSpent");
    if (stored?.key === key) {
      for (const id of stored.actors ?? []) spent.add(id);
    }
  } catch { /* The combat flag is optional outside a real combat document. */ }
}

function saveSpent(combat, key) {
  try {
    combat.setFlag(MODULE_ID, "aooSpent", {
      key, actors: [...spent]
    }).catch(error => console.warn(`${MODULE_ID}: 借机记录保存失败`, error));
  } catch { /* Ignore in reduced test environments. */ }
}

async function notify(content) {
  return ChatMessage.create({
    whisper: game.users.filter(user => user.isGM).map(user => user.id),
    content
  });
}

/**
 * Roll opportunity attacks when a token moves out of an enemy's threatened
 * area. A hit with damage posts a card with an "apply damage" button; misses
 * and unresolved cases are reported so the table can confirm them.
 */
export function installMovementOpportunities() {
  Hooks.on("moveToken", (document, movement, operation) => {
    if (game.users.activeGM?.id !== game.user.id || !game.combat?.started || operation.isUndo) return;
    if (movement.passed.waypoints.some(point => CONFIG.Token.movement.actions[point.action]?.teleport)) return;
    const key = `${game.combat.id}:${game.combat.round}`;
    if (round !== key) { notified.clear(); loadSpent(game.combat, key); round = key; }
    const state = document.getFlag(MODULE_ID, "movement");
    // Only explicitly activated step mode suppresses movement opportunities. Distance alone never does.
    if (state?.turn === key && state.mode === "step") return;
    try {
      const enemies = movementThreats(document, movement)
        .filter(enemy => !notified.has(`${document.uuid}:${enemy.id}`)
          && !spent.has(enemy.actor?.id ?? enemy.id));
      if (!enemies.length) return;
      const mover = document.object;
      const { cell, origin, points } = departurePoints(document, movement);
      const withdrawing = hasWithdrawn(mover.actor, game.combat, document.id);
      const checkedPoints = withdrawing
        ? points.filter(point => cell(point) !== origin)
        : points;
      const automatic = [];
      const manual = [];
      for (const enemy of enemies) {
        let weapon = null;
        for (const point of checkedPoints) {
          weapon = bestThreateningWeapon(enemy, moverAt(document, point));
          if (weapon) break;
        }
        if (weapon) automatic.push({ enemy, weapon });
        else if (!withdrawing) manual.push(enemy);
      }
      for (const enemy of manual) notified.add(`${document.uuid}:${enemy.id}`);
      if (manual.length) {
        notify(`<p><strong>移动借机提醒</strong>：${escape(document.name)}离开了${manual.map(enemy => escape(enemy.name)).join("、")}威胁的格子，但未能自动找到可用的近战攻击条目。</p><p>请 GM 核对手动处理；滚翻、特殊能力与借机次数仍由 DM 裁定。</p>`)
          .catch(error => console.error(`${MODULE_ID} 移动借机提醒`, error));
      }
      for (const { enemy, weapon } of automatic) {
        notified.add(`${document.uuid}:${enemy.id}`);
        const attackerKey = enemy.actor?.id ?? enemy.id;
        spent.add(attackerKey);
        saveSpent(game.combat, key);
        (async () => {
          try {
            const aoo = await rollOpportunityAttack(
              enemy, moverAt(document, movement.origin), mover.actor, weapon
            );
            if (!aoo) {
              spent.delete(attackerKey);
              saveSpent(game.combat, key);
              await notify(`<p><strong>移动借机提醒</strong>：${escape(enemy.name)} 对 ${escape(document.name)} 的借机攻击未能自动结算，请 GM 手动处理。</p>`);
              return;
            }
            if (aoo.hit === true && aoo.damage > 0) {
              const message = await postOpportunityDamageMessage(aoo, mover.actor, enemy.actor);
              if (!message) {
                await notify(`<p><strong>移动借机攻击</strong>：${escape(enemy.name)} 用 ${escape(weapon.name)} 对 ${escape(document.name)} 造成 ${aoo.damage} 点伤害，但伤害卡创建失败，请 GM 手动核对。</p>`);
              }
              return;
            }
            const result = aoo.hit === true
              ? (aoo.damage > 0 ? `命中并造成 ${aoo.damage} 点伤害` : "命中但未造成伤害")
              : (aoo.hit === false ? "未命中" : "无法与目标 AC 比较");
            await ChatMessage.create({
              content: `<p><strong>移动借机攻击</strong>：${escape(enemy.name)} 用 ${escape(weapon.name)} 对 ${escape(document.name)} 进行借机攻击，攻击检定 ${aoo.total ?? "?"} 对 AC ${aoo.ac ?? "?"}，${result}。</p>`
            });
          } catch (error) {
            spent.delete(attackerKey);
            saveSpent(game.combat, key);
            console.error(`${MODULE_ID} 移动借机攻击`, error);
            await notify(`<p><strong>移动借机提醒</strong>：${escape(enemy.name)} 对 ${escape(document.name)} 的借机攻击结算出错，请 GM 手动处理。</p>`);
          }
        })().catch(error => console.error(`${MODULE_ID} 移动借机攻击`, error));
      }
    } catch (error) {
      console.error(`${MODULE_ID} 移动威胁判定`, error);
    }
  });
  Hooks.on("canvasTearDown", () => { notified.clear(); spent.clear(); round = null; });
}
