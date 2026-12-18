import { MODULE_ID } from "../constants.js";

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

export function isAreaSpell(item) {
  if (!item || item.type !== "spell" || !item.hasTemplate) return false;
  // D35E fast-forwards "special" actions without a cast dialog or template placement.
  return String(item.system?.actionType ?? "") !== "special";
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
      if (snapped) return { x: Number(snapped.x), y: Number(snapped.y) };
    } catch (error) {
      console.warn(`${MODULE_ID}: 范围法术落点吸附失败，使用原始坐标`, error);
    }
  }
  return { x, y };
}

function findCasterToken(actor) {
  const tokens = canvas.tokens?.placeables ?? [];
  return tokens.find(token => token.actor === actor) ??
    tokens.find(token => token.actor?.id === actor?.id) ?? null;
}

async function collectTokens(doc, fallbackTemplate = null) {
  const placeable = doc?.object ?? canvas.templates?.get?.(doc?.id) ?? null;
  if (typeof placeable?.getTokensWithin === "function") {
    return placeable.getTokensWithin();
  }
  if (fallbackTemplate) {
    fallbackTemplate.document = doc;
    return fallbackTemplate.getTokensWithin?.() ?? [];
  }
  return [];
}

async function setUserTargets(tokens) {
  const unique = [];
  const seen = new Set();
  for (const token of tokens ?? []) {
    if (!token?.actor || token.document?.hidden) continue;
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
  const tokens = await collectTokens(doc, template);
  const targeted = await setUserTargets(tokens);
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
    if (measure?.checked && isAreaSpell(this.item)) {
      formElement.querySelector("[name='target-ids']")?.remove();
    }
    return originalRollAttack.call(this, fullAttack, form, ...rest);
  };

  const originalDrawPreview = AbilityTemplate.prototype.drawPreview;
  AbilityTemplate.prototype.drawPreview = async function (event) {
    const result = await originalDrawPreview.call(this, event);
    if (!result?.result || typeof result.place !== "function") return result;
    const sourceItem = this.item?.item ?? this.item;
    if (!isAreaSpell(sourceItem)) return result;
    const originalPlace = result.place;
    result.place = async function (...args) {
      const doc = await originalPlace.apply(this, args);
      if (doc) await setUserTargets(await collectTokens(doc));
      return doc;
    };
    return result;
  };

  Hooks.on("renderDialog", onRenderDialog);
}
