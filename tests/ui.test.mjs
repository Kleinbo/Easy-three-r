import { test } from "node:test";
import a from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
const require = createRequire(
  existsSync("runtime/qa-tools/node_modules/jsdom")
    ? process.cwd() + "/runtime/qa-tools/package.json"
    : import.meta.url,
);
const { JSDOM } = require("jsdom"),
  H = require("handlebars");
const { window } = new JSDOM('<div id="sidebar-content"></div><div id="ui-right-column-1"></div>', {
  url: "https://example.test",
});
for (const k of [
  "window",
  "document",
  "HTMLElement",
  "HTMLInputElement",
  "AbortController",
  "localStorage",
  "FormData",
])
  globalThis[k] = window[k];
const q = (s) => document.querySelector(s),
  tick = () => new Promise((r) => setImmediate(r));
const hooks = {},
  settings = { enabled: true, calendarEvents: [{ name: "节日", month: 0, day: 1, repeat: "yearly" }] };
let last,
  edited = 0,
  write,
  weather,
  opened = 0,
  calOpened = 0;
class App {
  constructor() {
    last = this;
    this.element = document.body.appendChild(document.createElement("div"));
  }
  render() {
    last = this;
    this.rendered = true;
    return Promise.resolve();
  }
  async close() {
    this.rendered = false;
  }
  async _prepareContext() {
    return {};
  }
  async _onRender() {}
}
const template = async (p, d) =>
  H.compile(readFileSync(new URL("../templates/" + p.split("/").pop(), import.meta.url), "utf8"))(d);
const draw = async (app) => {
  const ctx = await app._prepareContext({});
  app.element.innerHTML = await template(app.constructor.PARTS.content.template, ctx);
  await app._onRender(ctx, {});
  return ctx;
};
const action = (app, id, dataset = {}) =>
  app.constructor.DEFAULT_OPTIONS.actions[id].call(app, {}, { dataset });
const buff = {
  uuid: "Item.b",
  id: "b",
  documentName: "Item",
  type: "buff",
  name: "祝福术",
  system: { active: true, description: { value: "描述" } },
  getFlag: (_, k) => (k === "timer" ? { start: 0, end: 60, seconds: 60 } : null),
  update: (d) => (write = d),
  sheet: { render: () => edited++ },
};
const actor = {
  id: "a",
  uuid: "Actor.a",
  name: "猎手",
  system: { attributes: { hp: { value: 15, max: 20 }, conditions: { prone: true } } },
  testUserPermission: () => true,
  items: [buff],
  effects: [{ uuid: "e", name: "效果", getFlag: () => null, duration: { startTime: 0, seconds: 3600 } }],
  sheet: buff.sheet,
};
actor.items.get = (id) => actor.items.find((i) => i.id === id);
const token = { id: "t", actor, document: { getFlag: () => null, uuid: "Token.t" } };
const calendar = {
  isLeapYear: () => false,
  componentsToTime: () => 0,
  timeToComponents: () => ({ dayOfWeek: 1, day: 0, dayOfMonth: 0, month: 0, year: 2, hour: 10, minute: 0 }),
  months: {
    values: [
      { name: "一月", days: 30 },
      { name: "二月", days: 28 },
    ],
  },
  days: { values: [{ name: "甲" }, { name: "乙" }], hoursPerDay: 24, minutesPerHour: 60 },
};
Object.assign(globalThis, {
  Hooks: {
    on: (k, f) => {
      (hooks[k] ??= []).push(f);
      return f;
    },
    once: (k, f) => (hooks[k] ??= []).push(f),
  },
  ui: { notifications: { info() {}, warn: console.warn, error: console.error } },
  foundry: {
    utils: {
      deepClone: structuredClone,
      randomID: () => "evt",
      getProperty: (obj, path) => path.split(".").reduce((v, k) => v?.[k], obj),
      debounce: (f) => f,
      escapeHTML: H.escapeExpression,
    },
    applications: {
      api: {
        ApplicationV2: App,
        HandlebarsApplicationMixin: (x) => x,
        DialogV2: { confirm: async () => true },
      },
      ux: { TextEditor: { enrichHTML: async (s) => s } },
      handlebars: { renderTemplate: template },
    },
  },
  CONFIG: { statusEffects: [{ id: "prone", name: "俯卧" }], D35E: {} },
  canvas: {
    ready: true,
    tokens: { controlled: [token], placeables: [token] },
    scene: {
      grid: { units: "ft", distance: 5 },
      id: "s",
      tokens: [],
      getFlag: () => weather,
      update: (d) => (weather = d["flags.easy-three-r.weather"]),
      unsetFlag: () => (weather = null),
    },
  },
  game: {
    modules: new Map(),
    actors: { contents: [actor] },
    world: { id: "w" },
    system: { id: "D35E" },
    user: { id: "gm", isGM: true, targets: new Set() },
    users: { activeGM: { id: "gm" } },
    i18n: { localize: (s) => s },
    time: { calendar, worldTime: 0, advance: (n) => (game.time.worldTime += n) },
    settings: {
      register: (_, k, d) => (settings[k] ??= d.default),
      get: (_, k) => settings[k],
      set: (_, k, v) => (settings[k] = v),
    },
    keybindings: { register() {} },
  },
});
registerHooks({
  resolve(s, c, n) {
    if (s.includes("/systems/D35E/"))
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export class Item35E{};export class Roll35e{static safeEvaluate(f,d){return {total:parseFloat(f)*(f.includes("@cl")?d.cl:1)}}};export class ActorPF{importItemFromCollectionByName(){return "native"}};export const getOriginalNameIfExists=i=>i.name;export class ChatAttack{async addAttack(o){return o}};export class ItemUse{useAttack(o){return o.run()};rollAttack(a,b,c,d,e){return e}};export class D35ECombatTracker{}',
      };
    return n(s, c);
  },
});
const { initSurface } = await import("../scripts/surface.js");
const { openCalendarWeather } = await import("../scripts/calendar-weather.js");
const { ThreeRCombatHud } = await import("../scripts/hud.js");
const fire = (el, type, opts = {}) =>
  el.dispatchEvent(
    new (type === "keydown" ? window.KeyboardEvent : window.MouseEvent)(type, { bubbles: true, ...opts }),
  );
test("侧栏·原生效果、增益和状态渲染", async () => {
  initSurface({ openTimeline: () => opened++, openCalendar: () => calOpened++ });
  await tick();
  a.equal(document.querySelectorAll("[data-dwt-key]").length, 3);
  a.match(q(".dwt-time-value").textContent, /一月/);
});
test("侧栏·时钟入口及玩家禁止推进", () => {
  for (const k of ["calendar", "open"]) q("[data-dwt-action=" + k + "]").click();
  a.deepEqual([opened, calOpened], [1, 1]);
  const b = q("[data-dwt-action=advance]");
  game.user.isGM = false;
  b.click();
  game.user.isGM = true;
  a.equal(game.time.worldTime, 0);
  b.click();
  a.equal(game.time.worldTime, +b.dataset.seconds);
  game.time.worldTime = 0;
});
test("侧栏·固定详情、编辑、关闭", async () => {
  const b = q('[data-dwt-key="Item.b"]');
  fire(b, "pointerover");
  b.click();
  await tick();
  const card = q("#dwt-effect-card");
  a.match(card.textContent, /描述/);
  q("[data-dwt-card-action=edit]").click();
  a.equal(edited, 1);
  fire(document, "keydown", { key: "Escape" });
  a.ok(card.hidden);
});
test("侧栏·右键停用且不删除增益", async () => {
  fire(q('[data-dwt-key="Item.b"]'), "contextmenu");
  await tick();
  a.deepEqual(write, { "system.active": false });
});
test("月历·跨年往返、今天和节日", async () => {
  openCalendarWeather();
  const app = last,
    ctx = await draw(app);
  a.equal(ctx.events.length, 1);
  a.equal(ctx.cells.filter((c) => c.day).length, 30);
  action(app, "previousMonth");
  a.equal(app.viewYear, 1);
  action(app, "nextMonth");
  action(app, "selectDay", { day: 10 });
  a.equal(app.selectedDay, 10);
  action(app, "today");
  a.equal(app.selectedDay, 1);
});
test("天气·手动、自动、重投、玩家权限和释放", async () => {
  const app = last;
  await action(app, "saveWeather");
  a.equal(weather.mode, "manual");
  await action(app, "autoWeather");
  a.equal(weather.mode, "auto");
  await action(app, "rerollWeather");
  a.equal(weather.seed, 1);
  game.user.isGM = false;
  await action(app, "releaseWeather");
  game.user.isGM = true;
  a.equal(weather.seed, 1);
  await action(app, "releaseWeather");
  a.equal(weather, null);
});
test("时间轴·预览不写时间，确认按分钟推进", async () => {
  const { timelineApi } = await import("../scripts/timeline-main.js");
  timelineApi.open();
  const app = last;
  const ctx = await draw(app);
  a.ok(ctx.count >= 1);
  const slider = q(".dwt-slider");
  slider.value = "2";
  fire(slider, "input");
  a.match(q(".dwt-preview").textContent, /2分钟/);
  a.equal(game.time.worldTime, 0);
  await action(app, "applyPreview");
  a.equal(game.time.worldTime, 120);
  await action(app, "advance", { seconds: -1 });
  a.equal(game.time.worldTime, 120);
  await app.close();
});
const hud = new ThreeRCombatHud();
for (const tab of ["weapons", "abilities", "items", "spells", "skills", "checks", "actions", "effects"])
  test("HUD·渲染并切换 " + tab, async () => {
    await hud._prepareContext();
    await hud.handle("tab", { tab });
    const c = await draw(hud);
    a.equal(c.tab, tab);
    a.ok(c.hasActor);
    a.ok(hud.element.querySelector(".trh-dock"));
    clearTimeout(hud.refreshTimer);
  });
test("HUD·筛选、折叠、抽屉和角色卡", async () => {
  await hud.handle("tab", { tab: "weapons" });
  await hud.handle("filter-action", { kind: "standard" });
  a.equal(hud.actionFilter, "standard");
  await hud.handle("clear-filters", {});
  a.equal(hud.actionFilter, "");
  await hud.handle("drawer", { drawer: "appearance" });
  a.ok((await draw(hud)).showAppearance);
  await hud.handle("collapse", {});
  a.ok(hud.store.data.collapsed);
  const n = edited;
  await hud.handle("sheet", {});
  a.equal(edited, n + 1);
  clearTimeout(hud.refreshTimer);
});
for (const dir of ["nw", "ne", "sw", "se", "move"])
  test("HUD·指针拖动、边界、取消和复位 " + dir, () => {
    const root = hud.element,
      dock = root.querySelector(".trh-dock");
    dock.getBoundingClientRect = () => ({ left: 200, top: 200, width: 400, height: 240, bottom: 440 });
    dock.setPointerCapture = () => {};
    dock.hasPointerCapture = () => false;
    const el = document.createElement("div");
    if (dir === "move") el.className = "trh-topline";
    else el.dataset.trhResize = dir;
    root.append(el);
    fire(el, "pointerdown");
    fire(root, "pointermove", { clientX: 500, clientY: 600 });
    fire(root, "pointerup");
    const f = hud.frame.saved;
    a.ok(f.width >= 280 && f.x + f.width <= window.innerWidth && f.y + f.height <= window.innerHeight);
    fire(el, "pointerdown");
    fire(root, "pointercancel");
    a.deepEqual(hud.frame.saved, f);
    hud.frame.reset();
    a.equal(hud.frame.saved, undefined);
    clearTimeout(hud.refreshTimer);
  });
test("HUD·失去选择隐藏和关闭", async () => {
  canvas.tokens.controlled = [];
  await hud._onRender({ selectionKey: "Token.t" }, {});
  a.equal(hud.element.style.visibility, "hidden");
  await hud.toggle();
  a.equal(settings.enabled, false);
  canvas.tokens.controlled = [token];
});
test("HUD·模块初始化、快捷入口和动作记录", async () => {
  const { hudApi } = await import("../scripts/hud-main.js");
  const register = game.settings.register;
  let enabled;
  game.settings.register = (m, k, d) => {
    if (k === "enabled") enabled = d;
    return register(m, k, d);
  };
  try {
    hooks.init.at(-1)();
    enabled.onChange(false);
    hooks.controlToken.at(-1)(token, true);
    hooks.canvasTearDown.at(-1)();
  } finally {
    game.settings.register = register;
  }
  const invalid = document.createElement("link");
  invalid.rel = "stylesheet";
  invalid.href = "http://[";
  document.head.append(invalid);
  fire(q("#easy-three-r-hud-styles"), "load");
  a.ok(invalid.isConnected);
  invalid.remove();
  await hooks.ready.at(-1)();
  const c = { tokens: { tools: {} } };
  hooks.getSceneControlButtons.at(-1)(c);
  a.ok(c.tokens.tools.threeRCombatHud);
  hooks.controlToken.at(-1)(token, true);
  a.ok(hudApi.recordAction("move"));
  hooks.canvasTearDown.at(-1)();
});

test("侧栏·延迟返回的旧卡不得覆盖新卡", async () => {
  const api = foundry.applications.handlebars;
  let release;
  api.renderTemplate = async (p, d) =>
    d.name === "祝福术" ? new Promise((r) => (release = r)) : template(p, d);
  try {
    q('[data-dwt-key="Item.b"]').click();
    await tick();
    q('[data-dwt-key="status:prone"]').click();
    await tick();
    release("过期内容");
    await tick();
    a.match(q("#dwt-effect-card").textContent, /俯卧/);
  } finally {
    api.renderTemplate = template;
  }
});
test("HUD·画布坐标、目标预览、越界隐藏及清理", async () => {
  const view = document.body.appendChild(document.createElement("canvas"));
  view.getBoundingClientRect = () => ({ left: 5, top: 5, right: 600, bottom: 400 });
  document.elementFromPoint = () => view;
  canvas.app = { view };
  canvas.stage = { worldTransform: { apply: (p) => p, applyInverse: (p) => p } };
  token.center = { x: 50, y: 50 };
  hud.beginActionDrag({ action: "use", itemId: "b" }, { clientX: 5, clientY: 5 });
  const e = { target: view, clientX: 30, clientY: 40, preventDefault() {}, dataTransfer: {} };
  hud.onActionDragOver(e);
  a.equal(e.dataTransfer.dropEffect, "copy");
  a.match(hud.dragPreview.label.textContent, /猎手/);
  a.deepEqual(hud.tokenScreenCenter(token), { x: 55, y: 55 });
  hud.onActionDragOver({ ...e, clientX: -1 });
  a.ok(hud.dragPreview.svg.hidden || hud.dragPreview.svg.style.display === "none");
  hud.clearActionDrag();
  a.equal(hud.dragPreview, null);
});
test("HUD·Rutz 2.5D 视图下仍可拖到 Token", async (t) => {
  const { h, tok } = playerHud();
  const previousElementFromPoint = document.elementFromPoint;
  const previousGet = canvas.tokens.get;
  const previousModule = game.modules.get("rutz-diorama");
  const host = document.body.appendChild(document.createElement("div"));
  host.id = "rutz-diorama";
  host.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600 });
  const view = host.appendChild(document.createElement("canvas"));
  document.elementFromPoint = () => view;
  const target = { ...tok, name: "ally", center: { x: 50, y: 50 }, setTarget: async () => {} };
  canvas.tokens.get = (id) => (id === target.id ? target : null);
  game.modules.set("rutz-diorama", {
    active: true,
    api: {
      isOpen: true,
      view: {
        pickAt: (x, y) => x === 10 && y === 20 ? { type: "token", id: target.id } : { type: "cell", col: 0, row: 0 },
      },
      groundSpot: () => ({ mid: { x: 50, y: 50 }, exact: { x: 51, y: 52 } }),
      tokenTipPoint: () => ({ x: 70, y: 80 }),
    },
  });
  try {
    a.equal(h.isPointOverCanvas(10, 20), true);
    a.equal(h.tokenAtClientPoint(10, 20), target);
    a.deepEqual(h.canvasPointToWorld(10, 20), { x: 51, y: 52 });
    a.deepEqual(h.tokenScreenCenter(target), { x: 70, y: 80 });
    const spy = t.mock.method(h, "handle", async () => {});
    const event = {
      target: view, clientX: 10, clientY: 20,
      preventDefault() {}, stopPropagation() {}, dataTransfer: {},
    };
    h.beginActionDrag({ action: "use", itemId: "a" }, event);
    h.onActionDragOver(event);
    a.equal(event.dataTransfer.dropEffect, "copy");
    a.match(h.dragPreview.label.textContent, /ally/);
    h.onActionDrop(event);
    await tick();
    a.equal(h.actionDrag, null);
    a.equal(spy.mock.callCount(), 1);
  } finally {
    document.elementFromPoint = previousElementFromPoint;
    if (previousGet === undefined) delete canvas.tokens.get;
    else canvas.tokens.get = previousGet;
    if (previousModule === undefined) game.modules.delete("rutz-diorama");
    else game.modules.set("rutz-diorama", previousModule);
    canvas.tokens.controlled = [token];
    host.remove();
  }
});
test("月历·添加每年事件、删除及设置日期", async () => {
  openCalendarWeather();
  const app = last;
  await draw(app);
  const root = app.element;
  root.querySelector("[name=eventTitle]").value = " 春节 ";
  root.querySelector("[name=eventRepeat]").checked = true;
  await action(app, "addEvent");
  a.equal(settings.calendarEvents.at(-1).title, "春节");
  a.equal(settings.calendarEvents.at(-1).repeat, "yearly");
  await action(app, "deleteEvent", { eventId: "evt" });
  a.equal(settings.calendarEvents.length, 1);
  let time;
  game.time.set = (n) => (time = n);
  await action(app, "setDate");
  a.equal(time, 0);
  await app.close();
});
test("时间轴·精确推进、定时器与标记", async () => {
  const { timelineApi } = await import("../scripts/timeline-main.js");
  timelineApi.open();
  const app = last;
  await draw(app);
  const root = app.element,
    run = (id) =>
      app.constructor.DEFAULT_OPTIONS.actions[id].call(
        app,
        {},
        root.querySelector("[data-action=" + id + '][data-uuid="Item.b"]'),
      );
  const fill = (el) => {
    el.querySelector("[name=amount]").value = "2";
    el.querySelector("[name=unit]").value = "60";
  };
  fill(root.querySelector(".dwt-exact"));
  const start = game.time.worldTime;
  await action(app, "advanceExact");
  a.equal(game.time.worldTime, start + 120);
  const btn = root.querySelector('[data-action=setTimer][data-uuid="Item.b"]');
  fill(btn.closest(".dwt-entry"));
  buff.system.timeline = { enabled: true };
  await run("setTimer");
  a.equal(write["system.timeline.total"], 20);
  buff.unsetFlag = (_, k) => (write = k);
  await run("clearTimer");
  a.equal(write, "timer");
  const form = root.querySelector(".dwt-new-marker");
  fill(form);
  form.querySelector("[name=name]").value = "提醒";
  actor.createEmbeddedDocuments = (_, docs) => (write = docs[0]);
  await action(app, "createMarker");
  a.equal(write.flags["easy-three-r"].timer.seconds, 120);
  await app.close();
});
test("时间轴·原生施法持续时间、延时与去重", async () => {
  CONFIG.Actor = {
    documentClass: class {
      rest() {}
    },
  };
  game.socket = { on() {} };
  game.scenes = new Map();
  game.actors.get = () => actor;
  actor.getRollData = () => ({});
  actor.createEmbeddedDocuments = (_, docs) => (write = docs[0]);
  game.time.worldTime = 0;
  hooks.ready[0]();
  await tick();
  const s = {
    id: "s",
    type: "spell",
    name: "光",
    system: { spellDuration: "2 minutes/level" },
    hasAction: true,
  };
  actor.items.push(s);
  const msg = {
    id: "m",
    getFlag: () => ({ extendSelf: true }),
    flags: {
      D35E: {
        template: "systems/D35E/templates/chat/attack-roll.html",
        chatTemplateData: { isSpell: true, item: { id: "s" }, actor: { id: "a" }, cl: 3 },
      },
    },
  };
  const post = async () => {
    write = null;
    hooks.createChatMessage.at(-1)(msg);
    await tick();
    return write;
  };
  try {
    a.equal((await post()).flags["easy-three-r"].timer.seconds, 720);
    s.system.spellDuration = "永久";
    a.equal(await post(), null);
    s.system.spellDurationData = { units: "round", value: "3" };
    a.equal((await post()).flags["easy-three-r"].timer.seconds, 18);
    msg.getFlag = () => ({ actual: true, automated: true });
    a.equal(await post(), null);
  } finally {
    actor.items.pop();
  }
});
test("图鉴·中文回退、别名、唯一和原生查找", async () => {
  const { installCommonBuffCompatibility } = await import("../scripts/automation/compendium-compat.js");
  const { ActorPF } = await import("/systems/D35E/module/actor/entity.js");
  await installCommonBuffCompatibility();
  const owner = new ActorPF();
  owner.items = [];
  game.packs = new Map([
    [
      "zzzzz_3r_chn.commonbuffs",
      {
        getIndex() {},
        index: [{ name: "Fly", id: "f" }],
        getDocument: () => ({ toObject: () => ({ name: "Fly", type: "buff", system: {} }) }),
      },
    ],
  ]);
  const get = (n, u) => owner.importItemFromCollectionByName("D35E.commonbuffs", n, u);
  a.equal((await get("Fly buff")).name, "Fly buff");
  owner.items.push({ name: "Fly", type: "buff" });
  a.equal(await get("Fly", true), undefined);
  a.equal(await get("Unknown"), "native");
});
test("偷袭·原生攻击窗口和夹击选项传递", async (t) => {
  const { installSneakRules } = await import("../scripts/automation/sneak-attack.js");
  await installSneakRules();
  const { ItemUse } = await import("/systems/D35E/module/item/extensions/use.js");
  const use = new ItemUse();
  use.item = { actor, name: "剑", hasAttack: true, hasDamage: true, system: { actionType: "mwak" } };
  const form = document.createElement("form");
  form.className = "attack-form";
  form.innerHTML = '<input type="checkbox" name="flanking"><input name="target-ids" value="">';
  const oldTokens = canvas.tokens;
  t.after(() => {canvas.tokens = oldTokens});
  canvas.tokens = { placeables: [token, {id:"target",actor:{uuid:"target"}}] };
  const result = await use.useAttack({
    run() {
      hooks.renderDialog.at(-1)({ title: "D35E.Use: 剑 - 猎手" }, [form]);
      const box = form.querySelector("input");
      form.querySelector('[name="target-ids"]').value = "target;";
      box.checked = true;
      fire(box, "change");
      a.ok(box.checked);
      return use.rollAttack(false, [form], null, actor, {});
    },
  });
  a.equal(result.threeRSneak.flanking, true);
  a.deepEqual(result.threeRSneak.targetIds, ["target"]);
});
test("偷袭·夹击只加一次、精准伤害与聊天去重", async () => {
  const { ChatAttack } = await import("/systems/D35E/module/item/chat/chatAttack.js");
  actor.system.attributes.sneakAttackDiceTotal = 2;
  canvas.tokens.placeables.push({ id: "target", actor: { uuid: "t" } });
  const chat = Object.assign(new ChatAttack(), {
    item: { actor, hasAttack: true, hasDamage: true, system: { actionType: "mwak" } },
    attack: {},
    rollData: { threeRSneak: { sourceId: "t", targetIds: ["target"], mode: "gm-flank" } },
  });
  const o = await chat.addAttack({ extraParts: [{ part: "@flanking" }] });
  a.equal(o.extraParts.length, 1);
  a.equal(o.extraParts[0].value, 2);
  const dmg = {};
  hooks["D35E.ChatAttack.preAddDamage"][0](chat, dmg);
  a.equal(dmg.extraParts[0][0], "2d6");
  const rolls = [{ damageTypeUid: "damage-precision", source: "偷袭" }];
  hooks["D35E.ItemRolls.postRollDamage"][0](chat.item, rolls);
  a.equal(rolls[0].damageType, "精准伤害");
  const root = document.createElement("div");
  root.innerHTML = '<div class="chat-attack"></div>';
  chat.normalDamage = JSON.stringify(rolls);
  for (let i = 0; i < 2; i++)
    hooks.renderChatMessageHTML.at(-1)(
      {
        isContentVisible: true,
        flags: {
          D35E: {
            template: "systems/D35E/templates/chat/attack-roll.html",
            chatTemplateData: { attacks: [chat] },
          },
        },
      },
      root,
    );
  a.equal(root.querySelectorAll("p").length, 1);
  a.match(root.textContent, /2d6/);
});
test("偷袭·首轮先攻和战斗结束", () => {
  let state;
  const c = {
    round: 1,
    turn: 0,
    started: true,
    turns: [{ id: "a" }, { id: "b" }],
    getFlag: () => state,
    setFlag: async (_, k, d) => (state = d),
    unsetFlag: async () => (state = null),
  };
  const step = () => hooks.updateCombat.at(-1)(c, { turn: c.turn });
  step();
  a.deepEqual(state.acted, ["a"]);
  c.round = 2;
  step();
  a.deepEqual(state.acted, ["a", "b"]);
  c.started = false;
  step();
  a.equal(state, null);
});
for (const mode of ["原生轮数", "删除", "停用", "Times Up", "玩家"])
  test("到期处理·" + mode, async () => {
    const { timelineApi } = await import("../scripts/timeline-main.js");
    const log = [],
      prev = game.actors.contents;
    const item = {
      ...buff,
      system: {
        active: true,
        timeline: { enabled: mode === "原生轮数", total: 12, elapsed: 4, deleteOnExpiry: mode === "删除" },
      },
      addElapsedTime: (n) => log.push(n),
      update: (d) => log.push(d["system.active"]),
    };
    game.user.isGM = mode !== "玩家";
    game.time.worldTime = 90;
    game.modules.set("times-up", { active: mode === "Times Up" });
    game.actors.contents = [
      {
        ...actor,
        items: [item],
        deleteEmbeddedDocuments: () => log.push("del"),
        effects: [
          { getFlag: () => null, duration: { startTime: 0, seconds: 90 }, delete: () => log.push("effect") },
        ],
      },
    ];
    try {
      await timelineApi.processExpirations();
      a.deepEqual(
        log,
        mode === "玩家"
          ? []
          : mode === "Times Up"
            ? [false]
            : [mode === "原生轮数" ? 8 : mode === "删除" ? "del" : false, "effect"],
      );
    } finally {
      game.actors.contents = prev;
      game.user.isGM = true;
      game.time.worldTime = 0;
      game.modules.clear();
    }
  });
const io = await import("../scripts/calendar-io.mjs"),
  weatherApi = await import("../scripts/calendar-weather.js");
globalThis.DOMParser = window.DOMParser;
const calDef = {
  months: {
    values: [
      { name: "一月", days: 30 },
      { name: "二月", days: 28 },
    ],
  },
  days: { values: [{ name: "甲" }] },
};
CONFIG.time = {
  worldCalendarClass: class {
    constructor(o) {
      this.o = o;
    }
    validate(o) {
      a.ok(o.strict);
    }
    toObject() {
      return this.o;
    }
  },
};
const example = {
  format: "d35e-world-timeline-calendar",
  version: 1,
  calendar: calDef,
  events: [{ year: 1, month: 0, day: 2, title: "聚会" }],
};
const simple = { calendar: { months: [{ numberOfDays: 28 }], weekdays: [{}] }, notes: [] };
for (const [mode, obj] of Object.entries({
  空: null,
  格式: {},
  无月: { ...example, calendar: {} },
  空月: { ...example, calendar: { ...calDef, months: { values: [] } } },
  无日: { ...example, calendar: { ...calDef, days: { values: [] } } },
  无记录: { ...example, events: null },
  超限: { ...example, events: Array(5001) },
  空行: { ...example, events: [null] },
  空标题: { ...example, events: [{ year: 1, month: 0, day: 1 }] },
  月份越界: { ...example, events: [{ year: 0, month: 3, day: 1, title: "x" }] },
  日越界: { ...example, events: [{ year: 0, month: 0, day: 31, title: "x" }] },
  格式残缺: { calendar: { months: [] }, notes: [] },
  闰年缺配置: {
    ...simple,
    calendar: { ...simple.calendar, months: [{ numberOfDays: 28, numberOfLeapYearDays: 29 }] },
  },
  负天数: {
    ...simple,
    calendar: { ...simple.calendar, months: [{ numberOfDays: -2, numberOfLeapYearDays: -2 }] },
  },
  笔记超出: { ...simple, notes: Array(5001) },
}))
  test("日历拒绝·" + mode, () => a.throws(() => io.readCalendarFile(obj, "test.json")));
test("日历·简单月份没有闰年字段应视作平年", () => {
  const r = io.readCalendarFile(simple, "短历.json");
  a.equal(r.calendar.years.leapYear, null);
  a.equal(r.calendar.months.values[0].leapDays, 28);
});
test("日历·笔记、日期范围、年重复和纯文本", () => {
  const date = { year: 4, month: 0, day: 0 },
    note = (d, name = "聚会") => ({
      name,
      content: "<b>文本</b>",
      flags: { "foundryvtt-simple-calendar": { noteData: { startDate: date, ...d } } },
    });
  a.equal(io.readCalendarFile({ ...simple, notes: [{ ...note({}), content: null }] }).events[0].detail, "");
  const notes = [
    {},
    note({}),
    note({ repeats: 3, endDate: date }),
    note({ repeats: 1 }),
    note({ endDate: { ...date, day: 2 } }),
    note({ endDate: { ...date, month: 1 } }),
    note({ endDate: { ...date, year: 5 } }),
    note({}, ""),
  ];
  const result = io.readCalendarFile(
    {
      calendar: {
        name: "历",
        months: [{ name: "月", startingWeekday: 0, numberOfDays: 28, numberOfLeapYearDays: 29 }],
        leapYear: { rule: "custom", customMod: 4 },
        year: { firstWeekday: 2 },
        weekdays: [{ name: "日" }],
        time: { hoursInDay: 12, minutesInHour: 30, secondsInMinute: 30 },
      },
      notes,
    },
    "x.json",
  );
  a.equal(result.skipped, 6);
  a.equal(result.events[0].detail, "文本");
  a.equal(result.events[1].repeat, "yearly");
  a.equal(result.events[1].year, 3);
  a.ok(io.sameMonths(null, null));
  a.ok(!io.sameMonths(calDef, result.calendar));
  a.ok(io.sameMonths(calendar, calDef));
  a.equal(io.combineEvents(example.events, example.events, false).length, 1);
  a.throws(() => io.combineEvents(Array(5000).fill({}), example.events, false));
});
test("日历·注册世界配置、重载和原生战斗追踪器", async (t) => {
  const regs = {};
  t.mock.method(game.settings, "register", (_, k, d) => (regs[k] = d));
  CONFIG.ui = {};
  hooks.init[0]();
  a.ok(CONFIG.ui.combat);
  openCalendarWeather();
  const app = last;
  game.time.initializeCalendar = () => {};
  regs.calendarDefinition.onChange(calDef);
  a.deepEqual(CONFIG.time.worldCalendarConfig, calDef);
  regs.calendarEvents.onChange();
  a.equal(app.viewYear, 2);
  t.mock.method(console, "error", () => {});
  const err = t.mock.method(ui.notifications, "error", () => {});
  game.time.initializeCalendar = () => {
    throw Error();
  };
  regs.calendarDefinition.onChange(calDef);
  a.equal(err.mock.callCount(), 1);
  game.time.initializeCalendar = () => {};
});
for (const mode of [
  "未选文件",
  "太大",
  "错误JSON",
  "取消",
  "无内容",
  "合并",
  "替换",
  "历法",
  "月份冲突",
  "旧事件",
  "错月合并",
  "保存异常",
  "导出",
])
  test("月历文件·" + mode, async (t) => {
    openCalendarWeather();
    const app = last;
    app.pendingImport = null;
    const warn = t.mock.method(ui.notifications, "warn", () => {}),
      err = t.mock.method(ui.notifications, "error", () => {}),
      info = t.mock.method(ui.notifications, "info", () => {});
    await draw(app);
    if (mode === "导出") {
      calendar.toObject = () => calDef;
      const click = t.mock.method(window.HTMLAnchorElement.prototype, "click", () => {});
      t.mock.timers.enable({ apis: ["setTimeout"] });
      await action(app, "exportCalendar");
      t.mock.timers.tick(60001);
      a.equal(click.mock.callCount(), 1);
      return;
    }
    const data = structuredClone(example);
    if (["月份冲突", "旧事件", "错月合并"].includes(mode)) data.calendar.months.values.pop();
    const file = {
      name: "x.json",
      size: mode === "太大" ? 2000001 : 100,
      text: async () => (mode === "错误JSON" ? "bad" : JSON.stringify(data)),
    };
    Object.defineProperty(app.element.querySelector("[name=calendarFile]"), "files", {
      value: mode === "未选文件" ? [] : [file],
    });
    await action(app, "previewImport");
    if (["未选文件", "太大", "错误JSON"].includes(mode)) {
      a.equal(warn.mock.callCount() + err.mock.callCount(), 1);
      return;
    }
    a.ok(app.pendingImport);
    await draw(app);
    if (mode === "取消") {
      await action(app, "cancelImport");
      a.equal(app.pendingImport, null);
      return;
    }
    for (const [k, v] of Object.entries({
      importDefinition: ["替换", "历法", "旧事件", "错月合并"].includes(mode),
      importEvents: !["无内容", "历法", "旧事件"].includes(mode),
      replaceEvents: mode === "替换",
    }))
      app.element.querySelector("[name=" + k + "]").checked = v;
    if (mode === "保存异常")
      t.mock.method(game.settings, "set", () => {
        throw Error();
      });
    await action(app, "applyImport");
    if (["无内容", "月份冲突", "旧事件", "错月合并", "保存异常"].includes(mode))
      a.equal(warn.mock.callCount() + err.mock.callCount(), 1);
    else {
      a.equal(info.mock.callCount(), 1);
      a.equal(app.pendingImport, null);
    }
  });
for (const season of ["春", "summer", "fall", "winter", "unknown"])
  test("天气·按日稳定 " + season, () => {
    const original = calendar.timeToComponents;
    calendar.seasons = { values: [{ name: season }, {}, {}, {}] };
    calendar.timeToComponents = () => ({ ...original(), season: 0 });
    const scene = { id: "s", getFlag: () => ({ mode: "auto", climate: "other" }) };
    try {
      const w = weatherApi.weatherSummary(scene);
      a.equal(w.isAuto, true);
      a.deepEqual(weatherApi.weatherSummary(scene), w);
    } finally {
      delete calendar.seasons;
      calendar.timeToComponents = original;
    }
  });
test("天气·无场景、外部效果和过日刷新", async () => {
  a.equal(weatherApi.weatherSummary(null).mode, "none");
  CONFIG.weatherEffects = { custom: { label: "外部" } };
  a.equal(weatherApi.weatherSummary({ weather: "custom", getFlag: () => null }).name, "外部");
  game.user.isActiveGM = true;
  weather = { mode: "auto", dayKey: "old" };
  game.scenes.contents = [canvas.scene, { getFlag: () => null }];
  weatherApi.initCalendarWeather();
  await tick();
  a.equal(weather.dayKey, "2:0");
  hooks.updateWorldTime.at(-1)();
  await tick();
  game.user.isActiveGM = false;
  weather = null;
});
test("月历·非法时间、气温、事件、只读玩家", async (t) => {
  openCalendarWeather();
  const app = last;
  await draw(app);
  const warn = t.mock.method(ui.notifications, "warn", () => {});
  for (const [k, v, id] of [
    ["hour", "25", "setDate"],
    ["minute", "61", "setDate"],
    ["temperature", "-81", "saveWeather"],
    ["temperature", "71", "saveWeather"],
    ["eventTitle", "", "addEvent"],
  ]) {
    const el = app.element.querySelector("[name=" + k + "]"),
      old = el.value;
    el.value = v;
    await action(app, id);
    el.value = old;
  }
  a.equal(warn.mock.callCount(), 5);
  const before = structuredClone(settings);
  game.user.isGM = false;
  try {
    for (const id of [
      "setDate",
      "saveWeather",
      "autoWeather",
      "rerollWeather",
      "releaseWeather",
      "addEvent",
      "deleteEvent",
      "exportCalendar",
      "previewImport",
      "applyImport",
    ])
      await action(app, id);
    a.deepEqual(settings, before);
  } finally {
    game.user.isGM = true;
  }
});
test("月历·闰月修正、无日期、无月份", async () => {
  openCalendarWeather();
  const app = last;
  const prev = calendar.months.values;
  try {
    app.viewMonth = 1;
    await app._prepareContext();
    calendar.isLeapYear = () => true;
    calendar.months.values = [
      { name: "跳月", days: 0, leapDays: 0 },
      { name: "闰月", days: 2, leapDays: 3 },
    ];
    app.selectedDay = 50;
    app.viewMonth = 1;
    a.equal((await app._prepareContext()).cells.filter((c) => c.day).length, 3);
    a.equal(app.selectedDay, 3);
    app.viewMonth = 0;
    a.ok((await app._prepareContext()).noDays);
    app.viewMonth = 1;
    await app._prepareContext();
    a.equal(app.selectedDay, 1);
    calendar.months.values = [];
    a.ok((await app._prepareContext()).unavailable);
  } finally {
    calendar.months.values = prev;
    calendar.isLeapYear = () => false;
    await app.close();
  }
});
test("外观·样式链接替换、失败与背景路径", async () => {
  const { loadHudStyles, applyAppearance } = await import("../scripts/appearance.js");
  const old = q("#easy-three-r-hud-styles").cloneNode();
  old.id = "old";
  document.head.append(old);
  const p = loadHudStyles();
  fire(q("#easy-three-r-hud-styles"), "load");
  await p;
  a.ok(!old.isConnected);
  const bad = loadHudStyles();
  fire(q("#easy-three-r-hud-styles"), "error");
  await a.rejects(bad);
  for (const path of ["", "https://example.test/p.png", "javascript:void(0)", "http://["]) {
    settings.backgroundImage = path;
    applyAppearance(hud.element, { theme: "illustrated", layout: "compact" });
    a.equal(Boolean(hud.element.style.getPropertyValue("--trh-art")), path.startsWith("https"));
  }
});
test("窗口·键盘调整、按下取消、重新绑定", async () => {
  const h = new ThreeRCombatHud();
  await draw(h);
  const el = h.element.querySelector("[data-trh-resize=e]"),
    dock = h.element.querySelector(".trh-dock");
  dock.getBoundingClientRect = () => ({ left: 90, top: 90, width: 400, height: 260, bottom: 350 });
  dock.setPointerCapture = () => {};
  dock.hasPointerCapture = () => true;
  dock.releasePointerCapture = () => {};
  h.frame.apply(document.createElement("div"));
  h.frame.saved = null;
  dock.classList.add("is-collapsed");
  h.frame.begin(h.element, "move", { pointerId: 8, preventDefault() {} });
  a.equal(h.frame.active.start.height, 240);
  fire(el, "keydown", { key: "Escape" });
  dock.classList.remove("is-collapsed");
  for (const shiftKey of [true, false]) {
    fire(el, "keydown", { key: "ArrowRight", shiftKey });
    a.equal(h.frame.saved.width, shiftKey ? 424 : 408);
  }
  fire(el, "pointerdown");
  fire(el, "keydown", { key: "Escape" });
  a.equal(h.frame.active, null);
  fire(el, "pointerdown");
  fire(el, "lostpointercapture");
  a.equal(h.frame.active, null);
  await h.close();
});
const model = await import("../scripts/model.js");
const made = [],
  feedback = [];
function playerHud() {
  localStorage.clear();
  settings.enabled = true;
  settings.layout = "command";
  settings.theme = "noir";
  settings.temporaryPresets = {
    x: { name: "临时", id: "x", changes: [], seconds: 6 },
    y: { name: "永久", id: "y", description: "测试", seconds: null, changes: [] },
  };
  game.combat = null;
  game.user.isGM = true;
  game.user.targets.clear();
  made.length = 0;
  feedback.length = 0;
  globalThis.ChatMessage = { create: (o) => made.push(o), getSpeaker: () => ({}) };
  ui.notifications = {
    info: (m) => feedback.push(m),
    warn: (m) => feedback.push(m),
    error: (m) => feedback.push(m),
  };
  Hooks.off = (k, fn) => {
    hooks[k] = hooks[k].filter((f) => f !== fn);
  };
  const character = {
    ...actor,
    uuid: "Actor.new",
    img: "img",
    items: [],
    system: {
      attributes: {
        init: { total: 1 },
        speed: { land: { total: 30 } },
        hp: { value: 0, max: 0 },
        ac: { normal: { total: 19 }, touch: { total: 11 }, flatFooted: { total: 13 } },
        spells: {
          spellbooks: {
            primary: { name: "Primary", class: "wiz", cl: { total: 5 } },
            secondary: { class: "_hd" },
            other: { name: "Primary" },
            unused: {},
            psi: { class: "s", usePowerPoints: true, powerPoints: 4, dailyPowerPointsTotal: 8 },
          },
        },
      },
      skills: {
        tmb: { name: "翻滚", mod: 2, subSkills: { a: { total: 3 }, b: { name: "其他", mod: 1 } } },
        unknown: { total: 9 },
        apr: { total: 4 },
      },
      resources: {
        bad: null,
        stale: { _id: "none" },
        non: { _id: "c" },
        attr: { label: "点", value: 2 },
        zero: { value: 0 },
        invalid: { value: "a" },
        named: { name: "能量", value: 1, max: 2 },
        linked: { _id: "f" },
      },
    },
    sourceDetails: {
      "system.attributes.ac.normal.total": [
        { name: "Base", value: 10 },
        { name: "Equipment → 盾", value: 1 },
        { value: -1 },
        null,
        { value: 0 },
      ],
      "system.attributes.ac.touch.total": { x: { name: "外部", value: "?" } },
    },
    createEmbeddedDocuments: async (_, d) => {
      made.push(d[0]);
      return d;
    },
    update: (d) => made.push(d),
    setFlag: (_, k, d) => made.push(d),
    promptRest: () => made.push("rest"),
  };
  character.items.get = (id) => character.items.find((i) => i.id === id);
  for (const [id, type, system, charges] of [
    ["c", "class", { customTag: "wiz" }],
    ["f", "feat", { uses: { isResource: true, value: 1, max: 4 } }],
    ["b", "buff", { active: false }],
    ["b2", "buff", { active: true }],
    ["w", "weapon", { quantity: 1 }],
    ["s", "spell", { level: 1 }, Infinity],
    ["s2", "spell", { level: 2, spellbook: "secondary" }, 0],
    ["s3", "spell", { spellbook: "other" }, 2],
    ["s4", "spell", { spellbook: "psi", powerPointsCost: 3 }, 1],
    ["a", "attack", { actionType: "mwak", activation: { type: "attack" } }],
    ["l", "loot", {}],
  ])
    character.items.push({
      getFlag: () => null,
      actor: character,
      name: id === "a" ? "<剑>" : id,
      id,
      uuid: "Item." + id,
      type,
      system,
      charges,
      hasAction: id === "a",
      sheet: { render: () => made.push(id) },
      use: async () => true,
      update: (d) => made.push(d),
    });
  const doc = {
    id: "h",
    uuid: "Token.h",
    parent: canvas.scene,
    getFlag: () => null,
    isOwner: true,
    actor: character,
    setFlag: async (_, k, d) => made.push(d),
  };
  const tok = { actor: character, id: "h", name: "新角色", document: doc };
  canvas.tokens.controlled = [tok];
  const h = new ThreeRCombatHud();
  h.currentChoice = h.selection().choice;
  return { h, r: character, tok, run: (k, d = {}) => h.handle(k, d, {}) };
}
function combatFor(tok) {
  game.combat = {
    id: "combat",
    scene: canvas.scene,
    started: true,
    turn: 1,
    round: 1,
    current: { tokenId: "h", combatantId: "h" },
    combatants: [
      {
        actor: tok.actor,
        id: "h",
        tokenId: "h",
        getFlag: () => true,
        usedAttackAction: true,
        usedMoveAction: true,
        usedSwiftAction: true,
      },
    ],
    nextTurn: () => made.push("end"),
  };
}
test("HUD·资源、自定义技能、豁免来源及动作提醒", async () => {
  const { h, r, tok } = playerHud();
  combatFor(tok);
  const ctx = h.store.context(r);
  a.equal(ctx.offTurn, false);
  for (const k of ["move", "step", "aao", "aao"]) h.store.record(ctx, k, k, true);
  a.ok(model.reminderView(r, null, h.store, ctx).messages.length >= 3);
  const data = await draw(h);
  a.ok(data.canEndTurn);
  a.ok(data.identityResources.length >= 3);
  a.match(data.defenses[0].tooltip, /基础/);
  a.match(data.defenses[0].tooltip, /装备/);
  a.equal(data.hpPercent, 0);
  a.equal(model.checkCards(r).skills.length, 5);
  a.equal(model.resourceLabel(r.items.get("s4")), "3点");
  a.equal(model.itemCards(r, h.store, "spells", { book: "primary", level: "1" }).length, 1);
  a.equal(model.itemCards(r, h.store, "spells", { level: "8" }).length, 0);
  a.deepEqual(model.actionKinds({ type: "weapon", system: { weaponSubtype: "light" } }), [
    "standard",
    "full",
    "aao",
  ]);
  a.deepEqual(model.actionKinds({ type: "feat", system: { activation: { type: "round" } } }), ["full"]);
  await h.close();
});
test("HUD·收藏、排序、条件筛选与详情", async () => {
  const { h, run, r } = playerHud();
  await run("favorite", { itemId: "a" });
  await run("favorite-common", { common: "move" });
  await run("favorite-common", { common: "invalid" });
  h.tab = "favorites";
  a.equal((await draw(h)).quickFavorites.length, 2);
  h.tab = "all";
  a.ok((await draw(h)).sections.length > 4);
  h.tab = "effects";
  h.query = "永久";
  a.equal((await draw(h)).sections[0].cards.length, 1);
  h.tab = "skills";
  h.query = "翻滚";
  a.equal((await draw(h)).checks.skills.length, 2);
  h.tab = "spells";
  h.query = "";
  h.book = "primary";
  h.level = "1";
  const c = await draw(h);
  a.match(c.filterBook, /主法术书/);
  await run("details", { itemId: "a" });
  a.ok(made.includes("a"));
  await run("favorite", { itemId: "a" });
  a.ok(!h.store.layout(r).favorites.includes("a"));
  await run("filter-action", { kind: "standard" });
  a.equal((await draw(h)).cards.length, 0);
  await run("filter-action", { kind: "standard" });
  a.equal(h.actionFilter, "");
  await run("tab", { tab: "utility" });
  await run("tab", { tab: "invalid" });
  await run("reset-frame");
  await h.close();
});
test("HUD·手动补记、返还、撤销、重置和切换回合权限", async () => {
  const { h, tok, run } = playerHud();
  combatFor(tok);
  const ctx = h.store.context(tok.actor, tok);
  for (const delta of [-1, 1, -1, -1]) await run("count", { kind: "standard", delta });
  a.equal(h.store.ledger(ctx).length, 2);
  await run("undo");
  a.equal(h.store.counts(ctx).standard, 1);
  await run("reset");
  await run("reset");
  await run("undo");
  a.equal(h.store.ledger(ctx).length, 0);
  await run("end-turn");
  game.user.isGM = false;
  await run("end-turn");
  game.user.isGM = true;
  game.combat.current.tokenId = "other";
  await run("end-turn");
  a.equal(made.filter((v) => v === "end").length, 1);
  const enemy = {
    name: "t",
    document: { texture: { src: "x" } },
    setTarget(v) {
      game.user.targets.delete(this);
    },
  };
  game.user.targets.add(enemy);
  a.equal(model.targetCards()[0].img, "x");
  await run("clear-targets");
  a.equal(game.user.targets.size, 0);
  await h.close();
});
for (const id of [
  "move",
  "withdraw",
  "defense",
  "double-move",
  "stand",
  "prone",
  "charge",
  "defensive",
  "aao",
  "step",
  "movement-correction",
  "trip",
  "disarm",
])
  test("HUD·常用动作 " + id, async () => {
    const { h, run, r, tok } = playerHud();
    combatFor(tok);
    foundry.applications.api.DialogV2.wait = async (o) => o.buttons[0].callback();
    if (id === "disarm")
      game.user.targets.add({ id: "other", actor: { uuid: "actor2", name: "other", items: [] } });
    await run("common", { common: id });
    if (["trip", "disarm"].includes(id)) a.ok(feedback.length);
    else if (id === "double-move") {
      a.equal(h.store.counts(h.store.context(r, tok)).move, 1);
    } else a.ok(made.length > 0, id);
    if (id === "step") {
      await run("step");
      a.ok(feedback.at(-1).includes("快步"));
    }
    await h.close();
  });
test("HUD·原生检定、休息和先攻", async () => {
  const { r, h, run } = playerHud();
  for (const [k, f] of [
    ["ability", "rollAbilityTest"],
    ["skill", "rollSkill"],
    ["save", "rollSavingThrow"],
  ]) {
    r[f] = (key) => made.push(key);
    await run("check", { kind: k, key: k });
    a.equal(made.at(-1), k);
  }
  r.rollInitiative = (o) => made.push(o);
  await run("initiative");
  a.ok(made.at(-1).createCombatants);
  await run("rest");
  a.equal(made.at(-1), "rest");
  await h.close();
});
for (const [mode, match] of Object.entries({
  取消: "已取消",
  完成: "已记录",
  未知: "未收到",
  详情: "详情",
  启用: "切换",
  停用: "切换",
  回合: "回合",
  异常: "错误",
  繁忙: "尚未结束",
  预设: "已施加",
  失败: "施加失败",
}))
  test("HUD·原生结果 " + mode, async (t) => {
    const { r, h, run, tok } = playerHud(),
      weapon = r.items.get("a");
    if (mode === "取消") weapon.use = () => ({ wasRolled: false });
    if (mode === "未知") weapon.use = () => undefined;
    if (mode === "繁忙") h.busy = true;
    if (mode === "回合")
      weapon.use = () => {
        combatFor(tok);
        return true;
      };
    if (mode === "异常")
      weapon.use = () => {
        throw Error("test");
      };
    if (mode === "失败") {
      t.mock.method(console, "error", () => {});
      r.createEmbeddedDocuments = () => {
        throw Error();
      };
    }
    const invoke = () =>
      ["失败", "预设"].includes(mode)
        ? run("preset", { preset: "x" })
        : run("use", { itemId: { 启用: "b", 停用: "b2", 详情: "f" }[mode] ?? "a" });
    if (mode === "异常") await a.rejects(invoke);
    else await invoke();
    a.match(mode === "繁忙" ? feedback.at(-1) : h.status, new RegExp(match));
    await h.close();
  });
test("HUD·按键、拖动、搜索焦点与外观控件", async (t) => {
  const { h, r } = playerHud();
  h.tab = "weapons";
  h.drawer = "appearance";
  t.mock.method(game.settings, "set", async (_, k, v) => (settings[k] = v));
  await draw(h);
  const root = h.element;
  for (const k of ["theme", "layout", "opacity", "solid-panels"]) {
    const el = root.querySelector("[name=trh-" + k + "]");
    if (el) fire(el, "change");
  }
  const input = root.querySelector("[name=trh-search]");
  input.focus();
  input.value = "剑";
  fire(input, "input");
  a.equal(h.query, "剑");
  await draw(h);
  a.equal(document.activeElement.name, "trh-search");
  const grid = root.querySelector(".trh-grid");
  grid.scrollTop = 7;
  fire(grid, "scroll");
  a.equal(h.scroll, 7);
  const use = root.querySelector("[data-trh-action=use]");
  fire(use, "contextmenu");
  a.ok(made.includes("a"));
  const drag = (el) => {
    fire(el, "pointerdown");
    const e = new window.Event("dragstart", { bubbles: true });
    e.dataTransfer = { setData: (_, v) => made.push(v) };
    el.dispatchEvent(e);
    a.ok(h.actionDrag);
    fire(el, "dragend");
    a.equal(h.actionDrag, null);
  };
  drag(use);
  h.query = "";
  h.tab = "actions";
  await draw(h);
  drag(root.querySelector("[data-trh-action=common]"));
  const evt = {
    preventDefault() {},
    target: root,
    dataTransfer: { getData: () => JSON.stringify({ type: "Item", uuid: "Item.a" }) },
  };
  globalThis.fromUuid = async () => r.items.get("a");
  await h.drop(evt);
  await h.drop(evt);
  a.equal(h.tab, "favorites");
  globalThis.fromUuid = async () => null;
  await h.drop(evt);
  a.match(feedback.at(-1), /当前角色/);
  for (const x of ["{}", "bad"]) await h.drop({ ...evt, dataTransfer: { getData: () => x } });
  await h.close();
});
test("HUD·存储损坏、配额不足与无效动作", async (t) => {
  const { r, h } = playerHud();
  t.mock.method(console, "warn", () => {});
  const Store = h.store.constructor;
  localStorage.setItem(h.store.key, "{");
  const store = new Store();
  store.data.layouts[r.uuid] = { favorites: null, order: 4 };
  a.deepEqual(store.layout(r), { favorites: [], order: [] });
  const ctx = store.context(r);
  store.data.ledgers[ctx.key] = [null, { kind: "invalid" }];
  a.equal(store.ledger(ctx).length, 0);
  store.record(ctx, "invalid", "test");
  store.record(ctx, "move", "test", false, -1);
  a.equal(store.ledger(ctx).length, 0);
  store.reorder(r, "a", "a", []);
  store.reorder(r, "a", "unknown", ["a"]);
  store.reorder(r, "unknown", "a", ["a"]);
  t.mock.method(window.Storage.prototype, "setItem", () => {
    throw Error();
  });
  store.save();
  store.save();
  a.equal(feedback.length, 1);
  await h.close();
});
const timeline = (await import("../scripts/timeline-main.js")).timelineApi;
const refreshPanel = async () => {
  hooks.controlToken[0]();
  await tick();
};
test("效果栏·不同倒计时、重叠状态、隐藏标记与观察权限", async () => {
  game.user.isGM = false;
  game.user.character = actor;
  canvas.tokens.controlled = [];
  const old = actor.items,
    oldEffects = actor.effects;
  actor.items = [
    ...[0, 5, 90, 3700, 86400, null].map((end, i) => ({
      ...buff,
      uuid: "b" + i,
      getFlag: (_, k) => (k === "timer" && end !== null ? { end } : null),
    })),
    { type: "attack" },
    { type: "buff", system: { active: false } },
  ];
  actor.effects = [
    { disabled: true },
    { isSuppressed: true },
    { origin: "b0" },
    { getFlag: (_, k) => k === "autoSpell" },
    { ...oldEffects[0], duration: null, statuses: new Set(["prone"]) },
  ];
  try {
    await refreshPanel();
    const panel = q("#dwt-effects-panel");
    a.equal(panel.querySelectorAll("[data-dwt-key]").length, 7);
    a.match(panel.innerHTML, /1天/);
    actor.testUserPermission = () => false;
    await refreshPanel();
    a.ok(panel.hidden);
    game.user.character = null;
    await refreshPanel();
    a.ok(panel.hidden);
    game.user.character = actor;
    actor.testUserPermission = () => true;
    actor.items = [];
    actor.effects = [];
    const conditions = actor.system.attributes.conditions;
    actor.system.attributes.conditions = { unknown: true, prone: false };
    await refreshPanel();
    a.ok(panel.hidden);
    actor.system.attributes.conditions = conditions;
  } finally {
    game.user.isGM = true;
    canvas.tokens.controlled = [token];
    actor.items = old;
    actor.effects = oldEffects;
    await refreshPanel();
  }
});
for (const mode of [
  "法术",
  "读取失败",
  "无权限",
  "来源物品",
  "原生物品",
  "无来源",
  "异常",
  "右键删除",
  "拒绝",
  "玩家",
])
  test("效果卡交互·" + mode, async (t) => {
    const effect = {
      uuid: "e2",
      name: "新效果",
      documentName: "ActiveEffect",
      description: "效果说明",
      origin: "o",
      getFlag: (_, k) => (k === "sourceItemUuid" && mode === "来源物品" ? "src" : null),
      testUserPermission: () => false,
    };
    const spell = {
      name: "法术",
      type: "spell",
      parent: { documentName: "Actor" },
      testUserPermission: () => mode !== "无权限",
      getChatDescription: async () => {
        if (mode === "读取失败") throw Error();
        return "法术内容";
      },
      system: { shortDescription: "回退" },
    };
    globalThis.fromUuid = async (id) => {
      if (mode === "无来源") throw Error();
      if (mode === "原生物品" || id === "src") return { getDescription: () => "装备说明" };
      return spell;
    };
    if (mode === "异常") {
      t.mock.method(foundry.applications.ux.TextEditor, "enrichHTML", async () => {
        throw Error();
      });
      t.mock.method(console, "error", () => {});
    }
    if (mode === "读取失败") t.mock.method(console, "warn", () => {});
    let deleted = 0;
    effect.delete = () => deleted++;
    actor.effects.push(effect);
    if (mode === "玩家") game.user.isGM = false;
    if (mode === "拒绝") t.mock.method(foundry.applications.api.DialogV2, "confirm", async () => false);
    try {
      await refreshPanel();
      const b = q("[data-dwt-key=e2]"),
        card = q("#dwt-effect-card");
      fire(b, "focusin");
      await tick();
      a.match(
        card.textContent,
        new RegExp(
          {
            无来源: "效果说明",
            无权限: "效果说明",
            原生物品: "装备说明",
            来源物品: "装备说明",
            读取失败: "回退",
            异常: "暂时无法读取",
          }[mode] ?? "法术内容",
        ),
      );
      fire(b, "focusout");
      fire(b, "pointerout");
      fire(card, "pointerenter");
      fire(card, "pointerleave");
      b.click();
      await tick();
      fire(b, "pointerdown");
      fire(card, "pointerdown");
      fire(q('[data-dwt-key="Item.b"]'), "pointerover");
      await tick();
      a.ok(!card.hidden);
      if (["右键删除", "拒绝", "玩家"].includes(mode)) {
        fire(b, "contextmenu");
        await tick();
        a.equal(deleted, mode === "右键删除" ? 1 : 0);
      } else {
        b.click();
        a.ok(card.hidden);
        b.click();
        await tick();
        card.querySelector("[data-dwt-card-action=time]")?.click();
        card.querySelector("[data-dwt-card-action=close]")?.click();
      }
    } finally {
      fire(document.body, "pointerdown");
      actor.effects.pop();
      game.user.isGM = true;
      await refreshPanel();
    }
  });
test("侧栏·动态刷新、过期卡移除和缺少宿主容器", async () => {
  let calls = 0;
  ui.combat = { rendered: true, render: async () => calls++ };
  q('[data-dwt-key="Item.b"]').click();
  await refreshPanel();
  a.ok(calls);
  const items = actor.items;
  actor.items = [];
  await refreshPanel();
  a.ok(q("#dwt-effect-card").hidden);
  actor.items = items;
  const panel = q("#ui-right-column-1"),
    side = q("#sidebar-content");
  panel.remove();
  side.remove();
  hooks.renderSidebar[0]();
  await refreshPanel();
  document.body.append(panel, side);
  await refreshPanel();
  a.equal(document.querySelectorAll("#dwt-effects-panel").length, 1);
});
test("时间轴·未设置、原生、手动及场景独立效果", async () => {
  const b = {
    ...buff,
    uuid: "bx",
    name: "独立",
    getFlag: () => null,
    system: { active: true, timeline: { enabled: true, total: 20 } },
  };
  const e = { name: "标记", uuid: "ex", getFlag: (_, k) => k === "autoSpell" };
  canvas.scene.tokens.contents = [
    {
      actor: {
        ...actor,
        name: "副本",
        uuid: "extra",
        items: [b, { ...b, uuid: "by", system: { active: true } }],
        effects: [
          e,
          {
            ...e,
            name: "手动",
            uuid: "ey",
            getFlag: (_, k) => (k === "timer" ? { end: 0, seconds: 60 } : null),
          },
          { ...e, uuid: "ez", getFlag: () => null },
          { disabled: true },
          { isSuppressed: true },
        ],
      },
    },
  ];
  timeline.open();
  const app = last;
  try {
    const c = await draw(app);
    a.ok(c.rows.some((x) => x.expired));
    a.ok(c.rows.some((x) => x.note === "未设置时长"));
    a.ok(c.rows.some((x) => x.note.includes("战斗轮")));
    game.user.isGM = false;
    canvas.scene.tokens.contents[0].actor.testUserPermission = () => false;
    canvas.tokens.controlled = [];
    const pl = await app._prepareContext();
    a.equal(pl.count, 2);
    a.equal(pl.selectedActor, "未选择 Token");
  } finally {
    game.user.isGM = true;
    canvas.tokens.controlled = [token];
    canvas.scene.tokens.contents = [];
    await app.close();
  }
});
test("时间轴·预览上限、精确时间限制、非GM和空目标保护", async (t) => {
  timeline.open();
  const app = last;
  await draw(app);
  const root = app.element,
    slider = root.querySelector(".dwt-slider"),
    span = root.querySelector(".dwt-span");
  slider.max = "10000";
  slider.value = "9999";
  span.selectedIndex = 0;
  fire(span, "change");
  a.equal(+slider.value, +span.value);
  const btn = root.querySelector("[data-action=setTimer]");
  btn.closest(".dwt-entry").querySelector("[name=amount]").value = "0";
  const before = game.time.worldTime;
  feedback.length = 0;
  await app.constructor.DEFAULT_OPTIONS.actions.setTimer.call(app, {}, btn);
  root.querySelector(".dwt-exact input").value = "0";
  await action(app, "advanceExact");
  await action(app, "createMarker");
  canvas.tokens.controlled = [];
  await action(app, "createMarker");
  canvas.tokens.controlled = [token];
  a.equal(feedback.length, 4);
  action(app, "refresh");
  slider.value = "0";
  await action(app, "applyPreview");
  game.user.isGM = false;
  for (const id of ["applyPreview", "advance", "advanceExact", "createMarker", "setTimer", "clearTimer"])
    await action(app, id, { seconds: 60 });
  game.user.isGM = true;
  a.equal(game.time.worldTime, before);
  globalThis.fromUuid = async () => null;
  btn.dataset.uuid = "missing";
  btn.closest(".dwt-entry").querySelector("[name=amount]").value = "2";
  await app.constructor.DEFAULT_OPTIONS.actions.setTimer.call(app, {}, btn);
  await action(app, "clearTimer", { uuid: "gone" });
  const n = edited;
  await action(app, "openDocument", { uuid: "Item.b" });
  a.equal(edited, n + 1);
  await action(app, "advance", { seconds: 6 });
  a.equal(game.time.worldTime, before + 6);
  game.time.worldTime = before;
  await app.close();
});
test("时间轴·原生增益启动、暂停及到期标记保留", async () => {
  let timer;
  const b = {
    ...buff,
    system: { active: true, timeline: { enabled: true, total: 12 } },
    setFlag: async (_, k, v) => (timer = v),
    unsetFlag: async () => (timer = null),
    getFlag: (_, k) => (k === "timer" ? timer : null),
  };
  const create = hooks.createItem.find((f) => f.toString().includes("nativeBuffSeconds")),
    update = hooks.updateItem.find((f) => f.toString().includes("wasActivated"));
  create(b);
  a.equal(timer.seconds, 72);
  update(b, { "system.active": false });
  a.equal(timer, null);
  update(b, { system: { active: true } });
  a.ok(timer);
  b.getFlag = (_, k) => (k === "expiresAt" ? 72 : timer);
  update(b, { system: { active: false } });
  a.ok(timer);
  for (const it of [b, { type: "attack" }]) {
    update(it, {});
    create(it);
  }
});
for (const [duration, cl, expected] of [
  ["1 round", 1, 6],
  ["2 小时", 1, 7200],
  ["1天", 1, 86400],
  ["3轮/等级", 2, 36],
  ["4 minutes/level", null, 0],
  ["1 minute", 0, 60],
  ["0 round", 1, 0],
  ["99999 days", 1, 0],
  ["1轮每等级", 3, 18],
  [{ units: "hourPerLevel", value: 2 }, 4, 28800],
  [{ units: "minute", value: "bad" }, 1, 0],
])
  test("时间轴持续·" + JSON.stringify(duration), async () => {
    let created;
    const item = {
      type: "spell",
      id: "s",
      name: "test",
      system: typeof duration === "string" ? { spellDuration: duration } : { spellDurationData: duration },
    };
    const caster = {
      ...actor,
      items: new Map([["s", item]]),
      createEmbeddedDocuments: async (_, d) => (created = d[0]),
    };
    game.scenes.set("s", { tokens: new Map([["t", { actor: caster }]]) });
    const data = { isSpell: true, item: { id: "s" }, cl, targets: [{ name: "目标" }] };
    const msg = {
      id: "id",
      speaker: { scene: "s", token: "t" },
      flags: { D35E: { template: "systems/D35E/templates/chat/item-card.html", chatTemplateData: data } },
      getFlag: () => null,
    };
    hooks.createChatMessage[0](msg);
    await tick();
    a.equal(created?.flags["easy-three-r"].timer.seconds ?? 0, expected);
  });
test("时间轴·失败施法、原生激活、重复卡及无效来源", async () => {
  const { Item35E } = await import("/systems/D35E/module/item/entity.js");
  Item35E.parseAction = () => [{ action: "Activate", parameters: ["buff"] }];
  const d = { isSpell: true, item: { id: "s" } },
    m = {
      id: "id",
      speaker: { scene: "s", token: "t" },
      flags: { D35E: { template: "systems/D35E/templates/chat/item-card.html", chatTemplateData: d } },
      getFlag: () => null,
    };
  let count = 0;
  const caster = game.scenes.get("s").tokens.get("t").actor;
  caster.createEmbeddedDocuments = () => count++;
  const s = caster.items.get("s");
  s.system = { spellDuration: "1 hour", specialActions: [{ action: "buff" }] };
  const post = async () => {
    hooks.createChatMessage[0](m);
    await tick();
  };
  await post();
  s.system.specialActions = [];
  s.hasAction = true;
  await post();
  s.hasAction = false;
  settings.fizzleSpellOnArcaneFailure = true;
  d.spellFailureSuccess = false;
  await post();
  d.spellFailureSuccess = true;
  caster.effects = [{ getFlag: () => m.id }];
  await post();
  d.item.id = "gone";
  await post();
  d.isSpell = false;
  await post();
  a.equal(count, 0);
});
test("HUD·延迟刷新、重选、快捷键及重载", async (t) => {
  const { h, r, tok, run } = playerHud();
  const regs = {},
    keys = {};
  t.mock.method(game.settings, "register", (_, k, d) => (regs[k] = d));
  t.mock.method(game.keybindings, "register", (_, k, d) => (keys[k] = d));
  const { hudApi } = await import("../scripts/hud-main.js");
  hooks.init.at(-1)();
  fire(q("#easy-three-r-hud-styles"), "load");
  await hooks.ready.at(-1)();
  a.equal(keys.toggle.onDown(), true);
  await hudApi.open();
  await hudApi.toggle();
  regs.enabled.onChange(false);
  regs.enabled.onChange(true);
  regs.scale.onChange();
  regs.backgroundOpacity.onChange();
  regs.layout.onChange();
  hooks.getSceneControlButtons.at(-1)({});
  const controls = { tokens: { tools: {} } };
  hooks.getSceneControlButtons.at(-1)(controls);
  controls.tokens.tools.threeRCombatHud.onChange();
  for (const f of hooks.updateActor) f(actor, {});
  fire(window, "resize");
  for (const f of hooks.controlToken) f(tok, false);
  await draw(h);
  await run("drawer", { drawer: "search" });
  a.equal(document.activeElement.name, "trh-search");
  const root = h.element;
  root.querySelector("[data-trh-action=collapse]").click();
  a.ok(h.store.data.collapsed);
  h.frame.active = {};
  h.refresh();
  h.frame.active = null;
  const active = h.currentChoice;
  h.currentChoice = null;
  h.frame.active = { root, dock: root.querySelector(".trh-dock"), original: null };
  h.frame.active.dock.hasPointerCapture = () => false;
  h.refresh();
  a.equal(h.frame.active, null);
  h.currentChoice = active;
  h.rendered = false;
  h.refresh();
  await new Promise((r) => setTimeout(r, 110));
  a.ok(h.rendered);
  await run("toggle");
  await run("toggle");
  a.ok(h.enabled);
  await h.close();
  canvas.tokens.controlled = [];
  a.equal(hudApi.recordAction("move"), false);
  hooks.canvasTearDown.at(-1)();
  canvas.tokens.controlled = [tok];
});
test("HUD·法术书和等级筛选变更", async () => {
  const { h } = playerHud();
  h.tab = "spells";
  await draw(h);
  for (const k of ["book", "level"]) {
    const input = h.element.querySelector("[name=trh-" + k + "]");
    input.selectedIndex = 1;
    fire(input, "change");
    a.equal(h[k], input.value);
  }
  await h.close();
});
test("HUD·投放成功、画布空白、原地取消与丢失选择", async (t) => {
  const { h, r, tok } = playerHud();
  const board = canvas.app.view;
  const spy = t.mock.method(h, "handle", async () => {}),
    e = { target: board, clientX: 15, clientY: 15, preventDefault() {}, stopPropagation() {} };
  const begin = () => h.beginActionDrag({ action: "use", itemId: "a" }, e);
  const target = {
    ...token,
    id: "enemy",
    setTarget: async () => {},
    name: "enemy",
    document: { x: 0, y: 0, width: 1, height: 1 },
  };
  canvas.tokens.placeables = [target, { ...target, document: { x: 10, y: 10 } }, {}];
  h.onActionDrop(e);
  h.onActionDragOver(e);
  h.updateDragPreview(1, 1);
  begin();
  h.onActionDragOver({ ...e, target: h.element });
  h.onActionDrop({ ...e, target: h.element });
  a.equal(h.actionDrag, null);
  begin();
  h.onActionDragOver({ ...e, clientX: 340 });
  h.onActionDrop({ ...e, clientX: 340 });
  a.equal(h.actionDrag, null);
  begin();
  h.onActionDrop({ ...e, clientX: 999 });
  a.equal(h.actionDrag, null);
  begin();
  h.onActionDragOver(e);
  h.onActionDrop(e);
  await tick();
  a.equal(spy.mock.callCount(), 1);
  const spell = r.items.get("s");
  spell.hasTemplate = true;
  const payload = { action: "use", itemId: "s" };
  h.beginActionDrag(payload, e);
  h.updateDragPreview(100, 100, target);
  h.updateDragPreview(250, 250, null);
  a.match(h.dragPreview.label.textContent, /落点/);
  h.onActionDrop({ ...e, clientX: 300 });
  await tick();
  a.equal(spy.mock.callCount(), 2);
  await h.dropActionOnToken({ action: "use", itemId: "gone" }, target, e);
  await h.dropActionOnToken({ action: "common" }, null, e);
  const app = canvas.app;
  delete canvas.app;
  try {
    a.ok(!h.isPointOverCanvas(1, 1));
    a.equal(h.tokenAtClientPoint(1, 1), null);
    a.equal(h.tokenScreenCenter(target), null);
    await h.dropActionOnToken(payload, null, e);
  } finally {
    canvas.app = app;
  }
  canvas.tokens.controlled = [];
  await h.dropActionOnToken(payload, null, e);
  a.equal(feedback.length, 4);
  h.openDetails("s");
  canvas.tokens.controlled = [tok];
  canvas.tokens.placeables = [token];
  await h.close();
});
for (const [mode, total] of [
  ["成功", 21],
  ["失败", 9],
  ["未掷", null],
  ["取消", 0],
  ["异常", -1],
])
  test("HUD专注·" + mode, async (t) => {
    const { h, r, run } = playerHud();
    globalThis.Dialog = class {
      constructor(o) {
        this.o = o;
      }
      render() {
        if (total === 0) this.o.close();
        else this.o.buttons.roll.callback({ nodeType: 1, querySelector: () => ({ value: "" }) });
      }
    };
    r.rollSkill = () => {
      if (total === -1) throw Error("bad");
      return total ? { total } : null;
    };
    if (total === -1) t.mock.method(console, "error", () => {});
    await run("common", { common: "concentration" });
    if (total === -1) a.ok(feedback.length);
    else if (total === 0) a.equal(h.status, "");
    else a.ok(h.status.includes(total === null ? "取消" : mode));
    await h.close();
  });
test("HUD·无武器、无效选择、取消声明和权限切换", async (t) => {
  const { h, r, run } = playerHud();
  await run("common", { common: "missing" });
  await run("preset", { preset: "missing" });
  await run("filter-action", { kind: "bad" });
  await run("other");
  t.mock.method(foundry.applications.api.DialogV2, "confirm", async () => false);
  await run("common", { common: "move" });
  t.mock.method(foundry.applications.api.DialogV2, "wait", async () => null);
  await run("common", { common: "charge" });
  r.items.length = 0;
  await run("common", { common: "charge" });
  a.equal(feedback.length, 1);
  a.equal(made.length, 0);
  r.testUserPermission = () => false;
  await run("use", { itemId: "x" });
  a.ok(!h.currentChoice);
  await h.close();
});
test("原生动作·攻击表单、聊天过滤、全攻击与错误提示", async (t) => {
  const { r, tok, h } = playerHud();
  const { useNative, postHudAction, reportError } = await import("../scripts/actions.js");
  const weapon = r.items.get("a");
  weapon.type = "full-attack";
  weapon.system.attacks = { a: { id: "b" }, b: {} };
  weapon.use = async () => {
    const form = document.createElement("div");
    form.innerHTML =
      '<form class="attack-form"><input name="charge"><input name="defensive"><button type="button" data-button="multi"></button><button type="button" data-button="normal"></button></form>';
    const render = hooks.renderDialog.at(-1);
    render({}, null);
    render({ title: "other" }, form);
    render({ title: "D35E.Use: <剑> - 猎手" }, [form]);
    for (const el of form.querySelectorAll("input")) fire(el, "change");
    for (const el of form.querySelectorAll("button")) el.click();
    const post = hooks.createChatMessage.at(-1);
    post({});
    post({ user: game.user.id });
    const d = { actor: r, item: weapon, attacks: [{}, {}] };
    const m = {
      user: game.user,
      flags: { D35E: { template: "chat/item-card.html", chatTemplateData: d } },
      speaker: { token: "other" },
    };
    post(m);
    m.speaker.token = tok.id;
    post(m);
    m.flags.D35E.template = "chat/attack-roll.html";
    post(m);
    return { roll: Promise.resolve({ rolled: true }) };
  };
  let result = await useNative(r, tok, "a", {}, {});
  a.equal(result.kind, "full");
  a.ok(result.hasChat);
  weapon.type = "attack";
  weapon.system.activation.type = "round";
  weapon.use = () => true;
  a.equal((await useNative(r, tok, "a", {}, {})).kind, "full");
  weapon.use = () => {
    hooks.createChatMessage.at(-1)({
      author: game.user,
      flags: {
        D35E: {
          template: "chat/attack-roll.html",
          chatTemplateData: { actor: r, item: weapon, attacks: [{}, {}] },
        },
      },
    });
  };
  a.equal((await useNative(r, tok, "a", {}, {})).kind, null);
  r.testUserPermission = () => false;
  await a.rejects(useNative(r, tok, "a"));
  t.mock.method(console, "error", () => {});
  ChatMessage.create = () => {
    throw Error();
  };
  a.equal(await postHudAction(r, null, { label: "x" }), null);
  reportError(Error("x"));
  a.match(feedback.at(-1), /HUD/);
  await h.close();
});
test("HUD·无效对象与原生图鉴回退", async (t) => {
  const { h } = playerHud();
  const { ActorPF } = await import("/systems/D35E/module/actor/entity.js");
  const { installCommonBuffCompatibility } = await import("../scripts/automation/compendium-compat.js");
  const prev = ActorPF.prototype.importItemFromCollectionByName;
  delete ActorPF.prototype.importItemFromCollectionByName;
  const log = t.mock.method(console, "warn", () => {});
  try {
    await installCommonBuffCompatibility();
    a.equal(log.mock.callCount(), 0);
  } finally {
    ActorPF.prototype.importItemFromCollectionByName = prev;
    await h.close();
  }
});
test("战斗追踪器·无战斗、隐藏、有限观察及原生计时", async () => {
  const { BetterD35ECombatTracker, installCombatTracker } = await import("../scripts/combat-tracker.js");
  const parent = Object.getPrototypeOf(BetterD35ECombatTracker.prototype);
  parent._prepareTrackerContext = async () => {};
  const tracker = new BetterD35ECombatTracker(),
    ctx = {};
  await tracker._prepareTrackerContext(ctx);
  a.equal(ctx.hasCombat, false);
  const target = {
    ...actor,
    testUserPermission: (_, k) => k === "OBSERVER",
    items: [{ ...buff, getFlag: () => null }, buff],
    effects: [
      { disabled: true },
      { isSuppressed: true },
      { origin: buff.uuid },
      { getFlag: () => null },
      { getFlag: () => ({ end: 23 }) },
    ],
  };
  const c = { actor: target };
  tracker.viewed = { combatant: c, combatants: new Map([["a", c]]) };
  ctx.turns = [{ id: "a" }, { id: "b" }];
  game.user.isGM = false;
  await tracker._prepareTrackerContext(ctx);
  a.equal(ctx.turns[0].dwtEffects.length, 4);
  a.equal(ctx.turns[0].dwtShowHp, false);
  c.hidden = true;
  await tracker._prepareTrackerContext(ctx);
  a.equal(ctx.dwtCurrentName, "未知目标");
  game.user.isGM = true;
  game.system.id = "x";
  installCombatTracker();
  game.system.id = "D35E";
});
test("偷袭窗口·缺目标集合、快掷、原生委托与缺省卡片", async (t) => {
  const { ItemUse } = await import("/systems/D35E/module/item/extensions/use.js");
  const use = new ItemUse(),
    { h, r, tok } = playerHud();
  use.item = { actor: r, name: "刀", system: { actionType: "mwak" }, hasAttack: true, hasDamage: true };
  const log = t.mock.method(console, "error", () => {});
  const form = document.createElement("form");
  form.className = "attack-form";
  form.innerHTML = '<input name="flanking" type="checkbox">';
  const render = hooks.renderDialog.at(-1);
  canvas.tokens.placeables = [tok];
  game.user.targets = new Set([{ id: "x" }]);
  const original = canvas.tokens.get;
  canvas.tokens.get = () => {
    throw Error("scene");
  };
  try {
    const app = { data: { title: "D35E.Use: 刀 - " + r.name } };
    await use.useAttack({
      run() {
        render(app, [form]);
        render(app, [form]);
        return 1;
      },
    });
    a.equal(log.mock.callCount(), 1);
    a.equal(form.firstChild.checked, false);
    a.equal(await use.useAttack({ skipDialog: true, run: () => 2 }), 2);
    a.equal(await use.useAttack({ run: () => 3 }, { uuid: "other" }), 3);
    canvas.tokens.get = original;
    const N = await import("../scripts/automation/sneak-attack.js");
    await N.installSneakRules();
    for (const html of [
      "",
      '<input name="flanking" type="checkbox"><input name="nonLethal" type="checkbox" checked>',
    ]) {
      const f = form.cloneNode(false);
      f.innerHTML = html;
      await use.useAttack(
        {
          run() {
            render({ ...app }, f);
          },
        },
        null,
      );
      a.equal(use.rollAttack(false, f, null, r, {}).threeRSneak.nonLethal, !!html);
    }
    render(app, {
      matches() {
        throw Error("bad form");
      },
      querySelector() {
        throw Error("bad form");
      },
    });
    a.equal(log.mock.callCount(), 2);
    const data = use.rollAttack(false, null, null, r, {});
    a.deepEqual(data.threeRSneak.targetIds, ["x"]);
    use.item = {};
    a.equal(use.rollAttack(false, null, null, r, "native"), "native");
  } finally {
    canvas.tokens.get = original;
    canvas.tokens.placeables = [token];
    game.user.targets.clear();
    await h.close();
  }
  const msg = {
    isContentVisible: true,
    flags: {
      D35E: {
        template: "systems/D35E/templates/chat/attack-roll.html",
        chatTemplateData: { attacks: [{ normalDamage: "bad", attack: { threeRSneak: {} } }] },
      },
    },
  };
  const root = document.createElement("div");
  root.innerHTML = '<div class="chat-attack"></div>';
  const renderMsg = hooks.renderChatMessageHTML.at(-1);
  renderMsg({}, root);
  renderMsg(msg, {});
  renderMsg(msg, [root]);
  delete msg.flags.D35E.chatTemplateData.attacks[0].normalDamage;
  renderMsg(msg, root);
  delete msg.flags.D35E.chatTemplateData;
  renderMsg(msg, root);
  a.equal(root.querySelectorAll("p").length, 0);
  for (const cb of hooks.canvasTearDown) cb();
});
test("HUD·紧凑布局、快捷键、法术资源及排序持久化", async (t) => {
  const { h, r, run } = playerHud();
  settings.layout = "compact";
  r.system.abilities = { str: { total: 12, mod: 1 }, extra: { total: Infinity, mod: -3 } };
  r.system.attributes.savingThrows = { fort: { total: 8 }, other: { total: 3 } };
  r.system.attributes.spells.spellbooks.more = { usePowerPoints: true, powerPoints: 3, powerPointsTotal: 9 };
  r.system.attributes.speed.land = { base: 15 };
  r.items.get("a").img = "attack.png";
  t.mock.method(game.i18n, "localize", (k) => (k === "extra" ? "自定义" : k));
  h.store.layout(r).order = ["a"];
  await run("drawer", { drawer: "search" });
  const view = await draw(h);
  a.equal(view.saves.length, 2);
  a.equal(model.checkCards(r).abilities[1].name, "自定义");
  const grid = h.element.querySelector(".trh-grid");
  fire(grid, "dragover");
  fire(grid, "drop");
  await tick();
  const root = h.element;
  root.style.removeProperty("--trh-scale");
  const dock = root.querySelector(".trh-dock");
  dock.getBoundingClientRect = () => ({ top: 300, bottom: 600, width: 400, height: 300, left: 200 });
  h.frame.apply(root, { x: 200, y: 300, width: 400, height: 300 });
  h.frame.saved = { x: 200, y: 300, width: 400, height: 300 };
  h.store.save();
  const restored = new h.store.constructor();
  a.equal(restored.data.frame.height, 300);
  dock.setPointerCapture = () => {};
  dock.hasPointerCapture = () => false;
  dock.classList.add("is-collapsed");
  const el = document.createElement("div");
  el.dataset.trhResize = "n";
  root.append(el);
  fire(el, "pointerdown");
  fire(el, "pointerdown");
  fire(el, "pointerdown", { button: 2 });
  fire(el, "keydown", { key: "Escape" });
  fire(el, "keydown", { key: "A" });
  root.querySelector(".trh-identity")?.remove();
  root.querySelector(".trh-rest-control")?.remove();
  root.querySelector(".trh-main")?.remove();
  a.equal(h.frame.limits(root).left, 136);
  await h.close();
});
test("时间轴与天气·异常队列、天气同步与文档变动", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  canvas.tokens.controlled = [token];
  game.actors.contents = [actor];
  weather = { mode: "auto", dayKey: "old" };
  game.scenes.contents = [
    {
      getFlag: () => weather,
      update: async () => {
        throw Error("weather");
      },
    },
  ];
  game.user.isActiveGM = true;
  for (const k of [
    "updateScene",
    "canvasReady",
    "updateWorldTime",
    "deleteItem",
    "createActiveEffect",
    "updateActiveEffect",
    "deleteActiveEffect",
    "createCombatant",
  ])
    for (const cb of hooks[k]) cb();
  await tick();
  game.user.isActiveGM = false;
  weather = null;
  a.ok(log.mock.callCount() >= 1);
  const n = log.mock.callCount();
  const actors = game.actors.contents;
  game.actors.contents = null;
  await timeline.processExpirations();
  game.actors.contents = actors;
  await timeline.processExpirations();
  const scenes = game.scenes;
  game.scenes = null;
  hooks.createChatMessage[0]({
    flags: {
      D35E: { template: "systems/D35E/templates/chat/attack-roll.html", chatTemplateData: { isSpell: true } },
    },
  });
  await tick();
  game.scenes = scenes;
  a.equal(log.mock.callCount(), n + 2);
});
test("效果栏·物品链接失效时回退到原始说明", async () => {
  const e = {
    uuid: "broken",
    name: "断链",
    getFlag: (_, k) => (k === "sourceItemUuid" ? "missing" : null),
    description: "原始说明",
  };
  globalThis.fromUuid = async () => {
    throw Error();
  };
  actor.effects.push(e);
  await refreshPanel();
  try {
    q("[data-dwt-key=broken]").click();
    await tick();
    a.match(q("#dwt-effect-card").textContent, /原始说明/);
  } finally {
    actor.effects.pop();
    await refreshPanel();
  }
});
test("先攻·写入失败记录与跳过无关变动", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const hook = hooks.updateCombat.find((f) => f.toString().includes("sneakInitiative"));
  const c = {
    started: true,
    getFlag: () => null,
    round: 1,
    turn: 0,
    turns: [{ id: "a" }],
    setFlag: async () => {
      throw Error();
    },
    unsetFlag: async () => {
      throw Error();
    },
  };
  hook(c, {});
  hook(c, { round: 1 });
  c.turn = 1;
  hook(c, { turn: 1 });
  c.round = 2;
  hook(c, { turn: 0 });
  c.started = false;
  hook(c, { turn: 0 });
  c.getFlag = () => ({});
  hook(c, { turn: 0 });
  await tick();
  a.equal(log.mock.callCount(), 2);
});
test("HUD启动·资源加载失败与非D35E系统", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  hooks.init.at(-1)();
  fire(q("#easy-three-r-hud-styles"), "error");
  await hooks.ready.at(-1)();
  a.equal(log.mock.callCount(), 1);
  game.system.id = "other";
  try {
    for (const cb of hooks.ready) await cb();
    hooks.getSceneControlButtons.at(-1)({});
  } finally {
    game.system.id = "D35E";
  }
});
test("动作账本·上限与旧版无效条目、职业及未绑定法术书", async () => {
  const { h, r } = playerHud();
  for (let i = 0; i < 42; i++) h.store.record({ key: "k" + i }, "standard", "a");
  a.equal(Object.keys(h.store.data.ledgers).length, 40);
  a.ok(!h.store.data.ledgers.k0);
  const ctx = h.store.context(r);
  for (const k of ["standard", "move", "full"]) h.store.record(ctx, k, k);
  h.store.record(ctx, "move", "return", false, -1);
  h.store.record(ctx, "move", "move");
  a.equal(model.reminderView(r, null, h.store, ctx).messages.length, 3);
  a.equal(
    model.reminderView(r, null, { counts: () => ({}), ledger: () => [{ kind: "old", delta: -1 }] }, ctx)
      .history[0].name,
    "动作",
  );
  a.deepEqual(model.actionKinds({ type: "full-attack" }), ["full"]);
  a.deepEqual(model.actionKinds({ type: "attack", system: { actionType: "rwak" } }), ["standard", "full"]);
  a.deepEqual(model.actionKinds({ type: "feat", system: { activation: { type: "attack" } } }), ["standard"]);
  const book = r.system.attributes.spells.spellbooks;
  book.primary.class = "missing";
  book.other = { name: "Extra", class: "unknown" };
  r.system.classes = { missing: { name: "Wizard" } };
  const s = r.items.get("s2");
  s.system.spellbook = "orphan";
  s.system.activation = { type: "standard" };
  a.ok(model.itemCards(r, h.store, "spells").some((i) => i.spellInfo.includes("Wizard")));
  CONFIG.D35E.abilities = { odd: "oddName" };
  CONFIG.D35E.skills = { odd: "oddSkill" };
  r.system.abilities = { odd: {} };
  r.system.skills = { odd: {} };
  a.equal(model.checkCards(r).abilities[0].name, "odd");
  const original = canvas.tokens.controlled;
  delete canvas.tokens.controlled;
  a.equal(model.actorChoices().length, 0);
  canvas.ready = false;
  a.deepEqual(model.actorChoices(), []);
  canvas.ready = true;
  canvas.tokens.controlled = original;
  await h.close();
});
test("HUD·延迟渲染期间隐藏或取消选择", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { h, tok, r } = playerHud();
  h.refresh();
  h.enabled = false;
  t.mock.timers.tick(100);
  a.ok(!h.rendered);
  h.enabled = true;
  h.refresh();
  h.frame.active = {};
  t.mock.timers.tick(100);
  a.ok(!h.rendered);
  h.frame.active = null;
  h.refresh();
  canvas.tokens.controlled = [];
  t.mock.timers.tick(100);
  a.ok(!(await h._prepareContext()).hasActor);
  canvas.tokens.controlled = [tok];
  const initial = r.system.attributes;
  r.system.attributes = {};
  a.equal((await h._prepareContext()).hp, "0 / 0");
  r.system.attributes = initial;
  await h.close();
});
test("HUD·侧栏占位、拖动忽略、切换角色和按键校验", async (t) => {
  const { h, tok, r, run } = playerHud();
  const sidebar = document.body.appendChild(document.createElement("aside"));
  sidebar.id = "sidebar";
  sidebar.getBoundingClientRect = () => ({ right: window.innerWidth, width: 280 });
  await draw(h);
  const root = h.element;
  a.equal(root.style.getPropertyValue("--trh-sidebar-width"), "280px");
  sidebar.remove();
  fire(root, "contextmenu");
  fire(root, "dragstart");
  fire(root, "pointermove");
  const btn = root.appendChild(document.createElement("button"));
  btn.dataset.trhAction = "common";
  fire(btn, "dragstart");
  btn.dataset.trhAction = "use";
  btn.dataset.itemId = "a";
  fire(btn, "dragstart");
  a.ok(h.actionDrag);
  fire(btn, "dragend");
  btn.removeAttribute("data-trh-action");
  btn.className = "trh-card";
  fire(btn, "dragstart");
  a.equal(h.draggedId, "a");
  fire(btn, "dragend");
  canvas.tokens.controlled = [];
  fire(btn, "dragstart");
  await h.drop({ preventDefault() {} });
  canvas.tokens.controlled = [tok];
  await run("drawer", { drawer: "resources" });
  await run("drawer", { drawer: "resources" });
  a.equal(h.drawer, null);
  h.tab = "effects";
  await run("filter-action", { kind: "standard" });
  a.equal(h.actionFilter, "");
  globalThis.fromUuid = async () => {
    canvas.tokens.controlled = [];
    return r.items.get("a");
  };
  await h.drop({
    preventDefault() {},
    target: root,
    dataTransfer: { getData: () => JSON.stringify({ type: "Item", uuid: "Item.a" }) },
  });
  a.ok(!h.store.layout(r).favorites.length);
  canvas.tokens.controlled = [tok];
  r.items.get("a").use = () => {
    canvas.tokens.controlled = [];
    return true;
  };
  await run("use", { itemId: "a", areaPoint: { x: 1, y: 1 } });
  a.equal(h.status, "");
  canvas.tokens.controlled = [tok];
  await h.close();
});
test("HUD·预览缺少网格与画布被遮挡", async (t) => {
  const { h, r } = playerHud();
  const original = canvas.tokens.placeables;
  delete canvas.tokens.placeables;
  a.equal(h.tokenAtClientPoint(10, 10), null);
  canvas.tokens.placeables = original;
  const old = canvas.grid;
  canvas.grid = { size: 90 };
  document.elementFromPoint = () => h.element;
  a.equal(h.isPointOverCanvas(15, 12), false);
  document.elementFromPoint = () => canvas.app.view;
  h.beginActionDrag({ action: "use", itemId: "a" });
  h.updateDragPreview(1, 1, null);
  a.match(h.dragPreview.label.textContent, /拖到/);
  h.updateDragPreview(1, 1, {});
  a.match(h.dragPreview.label.textContent, /目标/);
  r.items.get("s").hasTemplate = true;
  h.beginActionDrag({ action: "use", itemId: "s" });
  h.updateDragPreview(1, 1, { actor: { name: "法师" } });
  a.match(h.dragPreview.label.textContent, /法师/);
  h.updateDragPreview(1, 1, {});
  a.match(h.dragPreview.label.textContent, /目标/);
  t.mock.method(h, "dropActionOnToken", async () => {});
  let stop = false;
  h.onActionDrop({
    target: canvas.app.view,
    clientX: 20,
    clientY: 20,
    preventDefault() {},
    stopPropagation() {},
    stopImmediatePropagation() {
      stop = true;
    },
  });
  a.ok(stop);
  canvas.grid = old;
  await h.close();
});
test("月历·未设置日期、非法气候、事件备注缺失与自动天气重投", async () => {
  openCalendarWeather();
  const app = last,
    original = settings.calendarEvents;
  settings.calendarEvents = [{ year: 2, day: 1, month: 0, repeat: "none", title: "当年" }];
  calendar.isLeapYear = () => true;
  await draw(app);
  a.equal((await app._prepareContext()).events.length, 1);
  action(app, "selectDay", { day: -1 });
  action(app, "selectDay", { day: "x" });
  a.equal(app.selectedDay, 1);
  action(app, "nextMonth");
  await draw(app);
  action(app, "today");
  calendar.isLeapYear = () => false;
  app.selectedDay = 0;
  await action(app, "addEvent");
  app.selectedDay = 1;
  app.element.querySelector("[name=eventDetail]").remove();
  app.element.querySelector("[name=eventTitle]").value = "事件";
  await action(app, "addEvent");
  a.equal(settings.calendarEvents.at(-1).detail, "");
  settings.calendarEvents = original;
  weather = null;
  await action(app, "rerollWeather");
  app.element.querySelector("[name=climate]").remove();
  await action(app, "autoWeather");
  a.equal(weather, null);
  weather = { mode: "auto" };
  await action(app, "rerollWeather");
  a.equal(weather.seed, 1);
  weather = null;
  for (const k of ["canvasReady", "updateScene"]) for (const f of hooks[k]) f();
  await app.close();
});
test("时间轴·坏数据隔离与触发钩子刷新", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const fail = () => {
    throw Error("invalid doc");
  };
  const prior = game.actors.contents;
  const x = { ...buff, uuid: "x", getFlag: (_, k) => (k === "timer" ? { end: 0 } : null), update: fail };
  const y = { ...x, system: { active: true, timeline: { enabled: true, total: "?" } }, addElapsedTime: fail };
  game.actors.contents = [
    {
      ...actor,
      items: [
        x,
        y,
        { type: "buff", system: { active: false } },
        { ...x, getFlag: () => 1 },
        { type: "attack" },
      ],
      effects: [
        { disabled: true },
        { isSuppressed: true },
        { name: "bad", getFlag: () => ({ end: 0 }), delete: fail },
      ],
    },
  ];
  timeline.open();
  const app = last;
  try {
    await timeline.processExpirations();
    a.equal(log.mock.callCount(), 2);
    await draw(app);
    await draw(app);
    app.element.innerHTML = "";
    await app._onRender({});
    game.actors.contents = prior;
    for (const k of ["updateWorldTime", "deleteItem", "createItem", "updateItem"])
      for (const f of hooks[k]) f({ type: "feat" }, {});
    await tick();
    a.ok(app.rendered);
    game.user.isGM = false;
    hooks.createChatMessage[0]({});
    game.user.isGM = true;
  } finally {
    game.actors.contents = prior;
    await app.close();
  }
});
test("日历·无笔记的简单历法和非法列表", () => {
  const x = io.readCalendarFile({ calendar: simple.calendar });
  a.deepEqual(x.events, []);
  a.equal(x.calendar.name, "导入的历法");
  a.throws(() => io.readCalendarFile({ ...simple, notes: {} }));
});
test("HUD·空属性、无编号撤退及权限撤销", async (t) => {
  const { h, r, tok, run } = playerHud();
  try {
    const attrs = r.system.attributes;
    delete r.system.attributes;
    r.items.length = 0;
    await h._prepareContext();
    r.system.attributes = attrs;
    combatFor(tok);
    delete tok.id;
    await run("common", { common: "withdraw" });
    a.ok(made.some((x) => x?.tokenId === null));
    await draw(h);
    const choice = h.currentChoice;
    t.mock.method(h, "selection", () => ({ choice }));
    const origin = h.element.appendChild(document.createElement("button"));
    origin.dataset.trhAction = "common";
    origin.dataset.common = "withdraw";
    r.testUserPermission = () => false;
    fire(origin, "dragstart");
    a.ok(!h.actionDrag);
    let read = false;
    await h.drop({
      preventDefault() {},
      dataTransfer: {
        getData() {
          read = true;
        },
      },
    });
    a.equal(read, false);
    let n = 0;
    r.testUserPermission = () => ++n === 1;
    await a.rejects(run("preset", { preset: "x" }), /权限/);
  } finally {
    await h.close();
    canvas.tokens.controlled = [token];
    game.combat = null;
  }
});
test("时间轴·发言者回退、法术书等级偏移、延时与公式失败", async (t) => {
  const { Roll35e } = await import("/systems/D35E/module/roll.js");
  const item = {
    type: "spell",
    name: "追踪",
    system: { spellbook: "a", clOffset: 1, spellDurationData: { units: "round", value: null } },
  };
  const created = [],
    caster = {
      ...actor,
      system: { attributes: { spells: { spellbooks: { a: { cl: { total: 4 } } } } } },
      items: new Map([["s", item]]),
      effects: [],
      getRollData: () => ({}),
      createEmbeddedDocuments: (_, ds) => created.push(...ds),
    };
  const old = game.actors.get;
  game.actors.get = (id) => (id === "caster" ? caster : null);
  const f = { template: "other", chatTemplateData: { isSpell: true, item: { id: "s" } } },
    m = {
      id: "new",
      flags: { D35E: f },
      speaker: { actor: "caster" },
      getFlag: () => ({ extendSelf: true }),
    };
  const post = async () => {
    hooks.createChatMessage[0](m);
    await tick();
  };
  timeline.open();
  const app = last;
  try {
    await post();
    f.template = "systems/D35E/templates/chat/item-card.html";
    await post();
    a.equal(created.length, 0);
    item.system.spellDurationData = { units: "roundPerLevel", value: "1" };
    await post();
    a.equal(created[0].flags["easy-three-r"].timer.seconds, 60);
    t.mock.method(Roll35e, "safeEvaluate", () => {
      throw Error("formula");
    });
    await post();
    a.equal(created.length, 1);
  } finally {
    game.actors.get = old;
    await app.close();
  }
});
test("效果栏·自动标记、状态名、悬浮位置及空白区域", async (t) => {
  game.user.isGM = true;
  canvas.tokens.controlled = [token];
  const old = actor.effects,
    c = actor.system.attributes.conditions,
    orig = CONFIG.statusEffects;
  const e = { uuid: "marked", name: "标记", changes: [{}], getFlag: (_, k) => k === "autoSpell" };
  actor.effects = [e, { ...e, uuid: "marker", changes: [], statuses: new Set(["other"]) }];
  CONFIG.statusEffects = [{ id: "a", label: "备用名" }, { id: "b" }];
  actor.system.attributes.conditions = { a: true, b: true };
  try {
    await refreshPanel();
    const p = q("#dwt-effects-panel");
    q("#dwt-time-strip").click();
    p.click();
    a.equal(p.querySelectorAll('[data-dwt-key^="status:"]').length, 2);
    a.ok(q("[data-dwt-key=marker]"));
    const invalid = p.appendChild(document.createElement("button"));
    invalid.dataset.dwtKey = "missing";
    invalid.click();
    const b = q("[data-dwt-key=marked]");
    b.getBoundingClientRect = () => ({ left: 200, top: 30, right: 220 });
    b.click();
    fire(b, "pointerout");
    await tick();
    const card = q("#dwt-effect-card");
    a.equal(card.hidden, false);
    a.equal(card.style.left, "188px");
    b.click();
    a.ok(card.hidden);
  } finally {
    actor.effects = old;
    actor.system.attributes.conditions = c;
    CONFIG.statusEffects = orig;
    await refreshPanel();
  }
});
for (const mode of ["详细", "空白", "渲染中移除", "切换后失败", "取消权限", "删除前切换", "效果过期"])
  test("效果详情·" + mode, async (t) => {
    game.user.isGM = true;
    canvas.tokens.controlled = [token];
    const old = globalThis.fromUuid,
      source = {
        type: "spell",
        system: mode === "空白" ? {} : { description: { value: "法术长描述" } },
        getChatDescription() {
          throw Error("chat");
        },
        getActorItemRollData: () => ({}),
      };
    globalThis.fromUuid = async () => source;
    const warn = t.mock.method(console, "warn", () => {}),
      err = t.mock.method(console, "error", () => {});
    let deleted = 0;
    const e = {
      uuid: "linked",
      name: "效果",
      documentName: "ActiveEffect",
      getFlag: (_, k) => (k === "sourceItemUuid" ? "spell" : null),
      delete: () => deleted++,
    };
    actor.effects.push(e);
    try {
      await refreshPanel();
      const b = q("[data-dwt-key=linked]");
      if (["取消权限", "删除前切换", "效果过期"].includes(mode)) {
        t.mock.method(foundry.applications.api.DialogV2, "confirm", async () => {
          if (mode === "取消权限") game.user.isGM = false;
          else if (mode === "效果过期") {
            actor.effects.pop();
            await refreshPanel();
            actor.effects.push(e);
          } else {
            canvas.tokens.controlled = [];
            game.user.character = null;
            await refreshPanel();
          }
          return true;
        });
        fire(b, "contextmenu");
        await tick();
        await tick();
        a.equal(deleted, 0);
        return;
      }
      let fail;
      if (mode === "切换后失败")
        t.mock.method(
          foundry.applications.ux.TextEditor,
          "enrichHTML",
          () => new Promise((_, reject) => (fail = reject)),
        );
      b.click();
      if (mode === "渲染中移除") b.remove();
      await tick();
      if (mode === "切换后失败") {
        b.click();
        fail(Error("stale"));
        await tick();
        a.equal(err.mock.callCount(), 0);
      } else {
        a.equal(warn.mock.callCount(), 1);
        if (mode !== "空白") a.match(q("#dwt-effect-card").textContent, /法术长描述/);
      }
    } finally {
      globalThis.fromUuid = old;
      game.user.isGM = true;
      canvas.tokens.controlled = [token];
      actor.effects.pop();
      await refreshPanel();
    }
  });

test("实机·D35E 移除战斗增益时传入空战斗员，不改先攻记录", () => {
  const hook = hooks.updateCombat.find((f) => f.toString().includes("sneakInitiative"));
  const c = { started: false, getFlag: () => a.fail("不应读取先攻记录") };
  for (const change of [null, undefined, { id: "combatant" }]) hook(c, change);
});

test("实机·全防御增益与关联效果只列一次，独立计时和同名效果保留", async () => {
  const original = game.actors.contents;
  const linked = { uuid: "effect.shadow", name: buff.name, origin: buff.uuid, getFlag: () => null };
  const other = { ...linked, uuid: "effect.other", origin: "unrelated" };
  const timed = { ...linked, uuid: "effect.timed", getFlag: buff.getFlag };
  game.actors.contents = [{ ...actor, items: [buff], effects: [linked, other, timed] }];
  timeline.open();
  const app = last;
  try {
    const { rows } = await app._prepareContext({});
    a.deepEqual(rows.map(r => r.uuid).sort(), [buff.uuid, other.uuid, timed.uuid].sort());
  } finally {
    game.actors.contents = original;
    await app.close();
  }
});
