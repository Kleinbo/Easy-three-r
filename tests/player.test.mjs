import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { HudStore } from "../scripts/state.js";
import { actorChoices } from "../scripts/model.js";
import { installAreaTargeting, tokensWithinTemplate } from "../scripts/automation/area-targeting.js";

globalThis.foundry = {
  applications: { api: { HandlebarsApplicationMixin: (x) => x, ApplicationV2: class {} } },
};
globalThis.Hooks = { on() {} };
const { ThreeRCombatHud } = await import("../scripts/hud.js");

// D35E 3.1.3 stores ItemUse on the preview document, then replaces it on placement.
class AbilityTemplate {
  constructor(item, doc) {
    this.document = { item: { item } };
    this.doc = doc;
  }
  async drawPreview() {
    return { result: true, place: async () => (this.document = this.doc) };
  }
  getTokensWithin() {
    return this.doc.hits ?? [];
  }
}
globalThis.AbilityTemplate = AbilityTemplate;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith("/systems/D35E/module/item/extensions/use.js"))
      return { shortCircuit: true, url: "data:text/javascript,export class ItemUse {}" };
    if (specifier.endsWith("/systems/D35E/module/pixi/ability-template.js"))
      return { shortCircuit: true, url: "data:text/javascript,export default globalThis.AbilityTemplate" };
    return next(specifier, context);
  },
});
try {
  await installAreaTargeting();
} finally {
  hooks.deregister();
}

function token(id, x, y, isVisible = true) {
  return {
    id,
    actor: { testUserPermission: () => true },
    isVisible,
    center: { x, y },
    document: { x: x - 50, y: y - 50, uuid: id },
    setTarget(on, { user, releaseOthers }) {
      if (releaseOthers) user.targets.clear();
      if (on) user.targets.add(this);
      else user.targets.delete(this);
    },
  };
}
beforeEach(() => {
  globalThis.game = {
    user: { id: "pl", isGM: false, targets: new Set() },
    world: { id: "w" },
    settings: { get: () => false },
  };
  globalThis.canvas = {
    ready: true,
    scene: {},
    dimensions: { size: 100, distance: 5 },
    tokens: { placeables: [] },
  };
});

test("PL must control a single visible, owned token", () => {
  const t = token("hero", 0, 0);
  canvas.tokens.controlled = [t];
  assert.equal(actorChoices().length, 1);
  t.document.hidden = true;
  assert.deepEqual(actorChoices(), []);
  t.document.hidden = false;
  t.actor.testUserPermission = () => false;
  assert.deepEqual(actorChoices(), []);
  canvas.tokens.controlled = [t, token("other", 0, 0)];
  assert.deepEqual(actorChoices(), []);
});

test("drag snap skips unseen tokens even when stacked", () => {
  const visible = token("visible", 52, 52);
  canvas.tokens.placeables = [token("fog", 50, 50, false), visible];
  const hud = { canvasPointToWorld: () => ({ x: 50, y: 50 }) };
  assert.equal(ThreeRCombatHud.prototype.tokenAtClientPoint.call(hud, 50, 50)?.id, visible.id);
});

test("native preview replaces stale targets using the actual template instance", async () => {
  game.user.targets.add(token("old", 0, 0));
  const hit = token("hit", 10, 10);
  const doc = { hits: [hit, token("fog", 5, 5, false)] };
  const preview = new AbilityTemplate({ type: "spell", hasTemplate: true }, doc);
  const result = await preview.drawPreview();
  assert.equal(await result.place(), doc);
  assert.deepEqual(
    [...game.user.targets].map((t) => t.id),
    ["hit"],
  );
});

test("native placeable results respect PL vision and hidden status", async () => {
  const hidden = token("hidden", 10, 10);
  hidden.document.hidden = true;
  const doc = { object: { getTokensWithin: () => [hidden, token("fog", 5, 5, false), token("hit", 5, 5)] } };
  const preview = new AbilityTemplate({ type: "spell", hasTemplate: true }, doc);
  preview.item = preview.document.item;
  await (await preview.drawPreview()).place();
  assert.deepEqual(
    [...game.user.targets].map((t) => t.id),
    ["hit"],
  );
});

test("rectangles use the diagonal from the origin in either direction", () => {
  canvas.tokens.placeables = [token("east", 150, 150), token("west", -50, 50)];
  const doc = { t: "rect", x: 0, y: 0, distance: Math.hypot(10, 10) };
  for (const [direction, id] of [
    [45, "east"],
    [135, "west"],
  ])
    assert.deepEqual(
      tokensWithinTemplate({ ...doc, direction }).map((t) => t.id),
      [id],
    );
});

test("HUD cards move to the destination slot in both directions", () => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: () => null, setItem() {} },
  });
  const store = new HudStore();
  const actor = { uuid: "hero" };
  const ids = ["a", "b", "c"];
  store.reorder(actor, "a", "b", ids);
  assert.deepEqual(store.layout(actor).order, ["b", "a", "c"]);
  store.reorder(actor, "c", "b", ids);
  assert.deepEqual(store.layout(actor).order, ["c", "b", "a"]);
});
