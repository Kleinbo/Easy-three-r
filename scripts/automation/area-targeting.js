import { MODULE_ID } from "../constants.js";
import { actorToken, pointLineOfEffect } from "./sneak-attack.js";

export const AREA_TEMPLATE_AUTO_REMOVE_SETTING = "autoRemoveAreaTemplate";

let d35eClasses = null;

async function loadD35EClasses() {
  if (!d35eClasses) {
    const [useModule, templateModule] = await Promise.all([
      import("../../../../systems/D35E/module/item/extensions/use.js"),
      import("../../../../systems/D35E/module/pixi/ability-template.js")
    ]);
    d35eClasses = {
      ItemUse: useModule.ItemUse,
      AbilityTemplate: templateModule.default ?? templateModule.AbilityTemplate
    };
  }
  return d35eClasses;
}

export function isAreaAction(item) {
  if (!item || !item.hasTemplate) return false;
  // D35E fast-forwards "special" actions without a cast dialog or template placement.
  return String(item.system?.actionType ?? "") !== "special";
}

// Kept for callers written before area attacks (breath weapons etc.) were
// covered. All template-bearing actions now share the same target selection.
export function isAreaSpell(item) {
  return isAreaAction(item);
}

function normalizeElement(value) {
  if (!value) return null;
  if (value.nodeType === 1) return value;
  if (value[0]?.nodeType === 1) return value[0];
  return value.querySelector ? value : null;
}

function snapPoint(point) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const layer = canvas.templates;
  if (typeof layer?.getSnappedPoint === "function") {
    try {
      const snapped = layer.getSnappedPoint({ x, y });
      if (Number.isFinite(snapped?.x) && Number.isFinite(snapped.y)) return snapped;
    } catch (error) {
      console.warn(`${MODULE_ID}: 范围法术落点吸附失败，使用原始坐标`, error);
    }
  }
  return { x, y };
}

export function findCasterToken(actor) {
  const tokens = canvas.tokens?.placeables ?? [];
  return tokens.find(token => token.actor === actor) ??
    tokens.find(token => token.actor?.id === actor?.id) ?? null;
}

export function tokenCenter(token) {
  if (token?.center) {
    return { x: Number(token.center.x), y: Number(token.center.y) };
  }
  const doc = token?.document ?? token;
  if (!doc) return null;
  const dims = canvas?.dimensions ?? {};
  const grid = Number(dims.size) || 100;
  const x = Number(doc.x);
  const y = Number(doc.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const width = (Number(doc.width) || 1) * grid;
  const height = (Number(doc.height) || 1) * grid;
  return { x: x + width / 2, y: y + height / 2 };
}

function templateOrigin(doc) {
  const x = Number(doc?.x);
  const y = Number(doc?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * Walls block an area effect between the template's origin and a target even
 * when the target is geometrically inside the template. Returning the same
 * list when no usable source token exists keeps pure geometry helpers and
 * tests that do not construct collision-capable tokens working.
 */
function tokensWithLineOfEffect(tokens, doc, sourceToken) {
  if (!sourceToken) return tokens;
  const origin = templateOrigin(doc);
  if (!origin) return tokens;
  return tokens.filter(token => pointLineOfEffect(sourceToken, origin, token));
}

function casterTokenForTemplate(template) {
  const item = template?.document?.item?.item ?? template?.item?.item ?? template?.item ?? template?.document?.item;
  const actor = item?.actor ?? item?.parent;
  return actor ? actorToken(actor) : null;
}

function angleDelta(a, b) {
  return ((a - b + 540) % 360) - 180;
}

/**
 * Geometric fallback for D35E's getTokensWithin(). The native implementation
 * depends on a drawn placeable (id + shape) and on D35E's measureStyle setting,
 * which is not ready immediately after a template document is created.
 */
export function tokensWithinTemplate(doc, sourceToken = null) {
  if (!doc || !canvas?.scene) return [];
  const dims = canvas.dimensions ?? {};
  const gridDistance = Number(dims.distance) || 5;
  const gridSize = Number(dims.size) || 100;
  const pxPerUnit = gridSize / gridDistance;
  const x = Number(doc.x);
  const y = Number(doc.y);
  const distance = (Number(doc.distance) || 0) * pxPerUnit;
  const direction = Number(doc.direction) || 0;
  const angle = Number(doc.angle) || 0;
  const width = (Number(doc.width) || 0) * pxPerUnit;
  if (!Number.isFinite(x) || !Number.isFinite(y) || distance <= 0) return [];

  const tokens = canvas.tokens?.placeables ?? [];
  const inside = (point) => {
    if (!point) return false;
    const dx = point.x - x;
    const dy = point.y - y;
    const shape = doc.t;
    if (shape === "circle") return Math.hypot(dx, dy) <= distance + 1;
    if (shape === "cone") {
      if (Math.hypot(dx, dy) > distance + 1) return false;
      const pointAngle = Math.atan2(dy, dx) * 180 / Math.PI;
      return Math.abs(angleDelta(pointAngle, direction)) <= angle / 2 + 0.01;
    }
    if (shape === "ray") {
      const rad = direction * Math.PI / 180;
      const along = dx * Math.cos(rad) + dy * Math.sin(rad);
      const across = Math.abs(-dx * Math.sin(rad) + dy * Math.cos(rad));
      return along >= -1 && along <= distance + 1 && across <= (width || 0) / 2 + 1;
    }
    if (shape === "rect") {
      // D35E stores the diagonal from the placement corner, not a side length.
      const rad = direction * Math.PI / 180;
      const endX = distance * Math.cos(rad);
      const endY = distance * Math.sin(rad);
      return dx >= Math.min(0, endX) - 1 && dx <= Math.max(0, endX) + 1 &&
        dy >= Math.min(0, endY) - 1 && dy <= Math.max(0, endY) + 1;
    }
    return false;
  };

  return tokensWithLineOfEffect(tokens.filter(token => inside(tokenCenter(token))), doc, sourceToken);
}

async function collectTokens(doc, fallbackTemplate = null, sourceToken = null) {
  const placeable = doc?.object ?? canvas.templates?.get?.(doc?.id) ?? null;
  if (typeof placeable?.getTokensWithin === "function") {
    const native = Array.from(placeable.getTokensWithin() ?? []);
    if (native.length) return tokensWithLineOfEffect(native, doc, sourceToken);
  }
  if (fallbackTemplate) {
    fallbackTemplate.document = doc;
    const native = Array.from(fallbackTemplate.getTokensWithin?.() ?? []);
    if (native.length) return tokensWithLineOfEffect(native, doc, sourceToken);
  }
  return tokensWithinTemplate(doc, sourceToken);
}

function autoRemoveEnabled() {
  try {
    return Boolean(game.settings.get(MODULE_ID, AREA_TEMPLATE_AUTO_REMOVE_SETTING));
  } catch {
    return false;
  }
}

function persistentVisibilityArea(item) {
  const name = String(item?.name ?? item?.system?.originalName ?? "");
  return /darkness|fog cloud|obscuring mist|solid fog|sleet storm|acid fog|黑暗术|深幽黑暗术|云雾术|隐雾术|重雾术|雪风暴|酸雾术/i.test(name);
}

async function markPreparedTemplate(doc, item) {
  if (!doc?.update) return;
  try {
    await doc.update({
      [`flags.${MODULE_ID}.preparedSpellUuid`]: item.uuid ?? item.id,
      [`flags.${MODULE_ID}.preparedSpellName`]: item.name ?? ""
    });
  } catch (error) {
    console.warn(`${MODULE_ID}: 标记已准备的范围模板失败`, error);
  }
}

function scheduleTemplateRemoval(doc, item = null) {
  if (!autoRemoveEnabled() || !doc?.id) return;
  if (persistentVisibilityArea(item)) return;
  const scene = doc.parent ?? canvas.scene;
  globalThis.setTimeout(async () => {
    try {
      if (!scene?.id) return;
      const live = scene.templates?.get?.(doc.id)
        ?? (scene.templates?.contents ?? []).find(template => template.id === doc.id);
      if (live?.flags?.[MODULE_ID]?.persistentTemplate) return;
      await scene.deleteEmbeddedDocuments("MeasuredTemplate", [doc.id]);
    } catch (error) {
      console.warn(`${MODULE_ID}: 自动删除范围模板失败`, error);
    }
  }, 150);
}

export async function setUserTargets(tokens) {
  const unique = [];
  const seen = new Set();
  for (const token of tokens) {
    if (!token?.actor || token.document?.hidden || (!game.user.isGM && !token.isVisible)) continue;
    if (seen.has(token.id)) continue;
    seen.add(token.id);
    unique.push(token);
  }
  const keep = new Set(unique.map(token => token.id));
  for (const token of Array.from(game.user?.targets ?? [])) {
    if (!keep.has(token.id)) {
      await token.setTarget(false, { user: game.user, releaseOthers: false, groupSelection: false });
    }
  }
  let releaseOthers = true;
  for (const token of unique) {
    await token.setTarget(true, { user: game.user, releaseOthers, groupSelection: false });
    releaseOthers = false;
  }
  return unique;
}

/**
 * Place an area spell template at a canvas point and target every visible token
 * inside it. Used by the HUD drag-cast path before the native attack dialog runs.
 */
export async function prepareAreaSpellCast(actor, item, point) {
  const targetPoint = snapPoint(point);
  if (!targetPoint) throw new Error("无法确定范围法术的落点。");
  const { ItemUse, AbilityTemplate } = await loadD35EClasses();
  const rollData = foundry.utils.duplicate(actor.getRollData(null, true) ?? {});
  rollData.item = foundry.utils.duplicate(item.system ?? {});
  try {
    const spellbook = actor.system?.attributes?.spells?.spellbooks?.[item.system?.spellbook];
    rollData.cl =
      Number(spellbook?.cl?.total ?? 0) +
      Number(item.system?.clOffset ?? 0) +
      Number(rollData.featClBonus ?? 0) -
      Number(actor.system?.attributes?.energyDrain ?? 0);
  } catch (error) {
    console.warn(`${MODULE_ID}: 计算范围模板施法者等级失败，使用基础数据`, error);
  }
  const itemUse = new ItemUse(item);
  const template = AbilityTemplate.fromItem(itemUse, 1, rollData, {});
  if (!template) throw new Error("这个法术没有可用的范围模板数据。");

  const shape = template.document.t;
  let x = targetPoint.x;
  let y = targetPoint.y;
  let direction = Number(template.document.direction) || 0;
  if (shape === "cone" || shape === "ray") {
    const caster = findCasterToken(actor);
    if (caster?.center) {
      x = Number(caster.center.x);
      y = Number(caster.center.y);
      direction = Math.atan2(targetPoint.y - y, targetPoint.x - x) * 180 / Math.PI;
    }
  }
  template.document.updateSource({ x, y, direction });
  const [doc] = await canvas.scene.createEmbeddedDocuments(
    "MeasuredTemplate",
    [template.document.toObject(false)]
  );
  if (!doc) throw new Error("范围模板放置失败。");
  await markPreparedTemplate(doc, item);
  const tokens = await collectTokens(doc, template, findCasterToken(actor));
  const targeted = await setUserTargets(tokens);
  scheduleTemplateRemoval(doc, item);
  if (!targeted.length) ui.notifications?.info?.("Easy 3R：范围内没有可见目标。");
  return { doc, tokens: targeted };
}

let pendingAutoCast = null;
let autoCastTimer = null;

export function armAreaSpellAutoCast(actor, item) {
  disarmAreaSpellAutoCast();
  const pending = {
    title: `${game.i18n.localize("D35E.Use")}: ${item.name} - ${actor.name}`,
    actorId: actor.id,
    itemId: item.id,
    userId: game.user?.id ?? null
  };
  pendingAutoCast = pending;
  autoCastTimer = globalThis.setTimeout(() => disarmAreaSpellAutoCast(pending), 5000);
  return pending;
}

export function disarmAreaSpellAutoCast(pending = null) {
  if (pending && pendingAutoCast !== pending) return;
  pendingAutoCast = null;
  if (autoCastTimer != null) {
    globalThis.clearTimeout(autoCastTimer);
    autoCastTimer = null;
  }
}

function onRenderDialog(app, html) {
  const pending = pendingAutoCast;
  if (!pending) return;
  if (app?.title !== pending.title) return;
  const root = normalizeElement(html) ?? normalizeElement(app?.element);
  if (!root) return;
  const appRoot = normalizeElement(app?.element) ?? root;
  const form = root.querySelector("form.attack-form") ?? appRoot.querySelector("form.attack-form");
  if (!form) return;
  if (game.user?.id !== pending.userId) return;
  pendingAutoCast = null;
  if (autoCastTimer != null) {
    globalThis.clearTimeout(autoCastTimer);
    autoCastTimer = null;
  }
  const measure = form.querySelector("[name='measure-template']");
  if (measure) measure.checked = false;
  globalThis.setTimeout(() => {
    const button = appRoot.querySelector("button[data-button='multi']") ??
      appRoot.querySelector("button[data-button='normal']") ??
      root.querySelector("button[data-button='multi']") ??
      root.querySelector("button[data-button='normal']");
    if (!button) {
      console.warn(`${MODULE_ID}: 未找到范围法术施法弹窗的确认按钮，未自动施法。`);
      ui.notifications?.warn?.("Easy 3R：自动施法失败，请在弹窗中手动点击施法。");
      return;
    }
    button.click();
  }, 0);
}

let installed = false;

/**
 * Native D35E behavior only collects targets inside a placed template when the
 * attack dialog opened with no pre-existing targets.  Patch the two narrow
 * points used by the native flow:
 *  - drop stale target-ids when the user checks "measure template";
 *  - after placing a spell template, mirror the tokens inside it to user targets.
 */
export async function installAreaTargeting() {
  if (installed) return;
  installed = true;
  const { ItemUse, AbilityTemplate } = await loadD35EClasses();

  const originalRollAttack = ItemUse.prototype.rollAttack;
  ItemUse.prototype.rollAttack = async function (fullAttack, form, ...rest) {
    const formElement = normalizeElement(form);
    const measure = formElement?.querySelector?.("[name='measure-template']");
    if (measure?.checked && isAreaAction(this.item)) {
      formElement.querySelector("[name='target-ids']")?.remove();
    }
    return originalRollAttack.call(this, fullAttack, form, ...rest);
  };

  const originalDrawPreview = AbilityTemplate.prototype.drawPreview;
  AbilityTemplate.prototype.drawPreview = async function (event) {
    const result = await originalDrawPreview.call(this, event);
    if (!result?.result || typeof result.place !== "function") return result;
    // D35E 3.1.3 attaches ItemUse to the preview document, replaced by place().
    const template = this;
    const source = template.document?.item ?? template.item;
    const sourceItem = source?.item ?? source;
    if (!isAreaAction(sourceItem)) return result;
    const originalPlace = result.place;
    result.place = async function (...args) {
      const doc = await originalPlace.apply(this, args);
      if (doc) {
        await markPreparedTemplate(doc, sourceItem);
        await setUserTargets(await collectTokens(doc, template, casterTokenForTemplate(template)));
        scheduleTemplateRemoval(doc, sourceItem);
      }
      return doc;
    };
    return result;
  };

  const originalGetTokensWithin = AbilityTemplate.prototype.getTokensWithin;
  AbilityTemplate.prototype.getTokensWithin = function (...args) {
    const native = Array.from(originalGetTokensWithin.apply(this, args) ?? []);
    const caster = casterTokenForTemplate(this);
    if (native.length) return tokensWithLineOfEffect(native, this.document, caster);
    return tokensWithinTemplate(this.document, caster);
  };

  Hooks.on("renderDialog", onRenderDialog);
}
