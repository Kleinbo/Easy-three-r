import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import * as T from "../scripts/automation/area-targeting.js";
import { isBardicMusic, bardicMusicTargets, selectBardicMusicTargets } from "../scripts/automation/bard.js";
import {
  isAreaBuffSpell, areaBuffRadius, isHostileAreaBuff,
  areaBuffTargets, selectAreaBuffTargets
} from "../scripts/automation/area-buffs.js";
import { installMovementOpportunities, OPPORTUNITY_AUTO_OPEN_MS } from "../scripts/automation/movement-opportunities.js";

const hookHandlers = new Map();
let targets;

function token(x, disposition, { hidden = false, visible = true, id, uuid } = {}) {
  const actor = { uuid: uuid ?? `actor-${id ?? x}`, id: `id-${id ?? x}` };
  return {
    id: id ?? `t-${x}`,
    actor,
    x,
    y: 0,
    w: 100,
    h: 100,
    center: { x: x + 50, y: 50 },
    isVisible: visible,
    checkCollision: () => false,
    document: { elevation: 0, disposition, hidden },
    setTarget(active) {
      if (active) targets.add(this);
      else targets.delete(this);
    }
  };
}

function bardItem(specialActions, overrides = {}) {
  return {
    type: "attack",
    name: "吟唱Bardic Music",
    hasTemplate: false,
    system: { actionType: "special", specialActions },
    ...overrides
  };
}

beforeEach(() => {
  targets = new Set();
  const saved = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v) }
  });
  globalThis.game = {
    user: { id: "pl", isGM: false, targets },
    users: { activeGM: { id: "gm", isGM: true, active: true } },
    world: { id: "w" },
    time: { worldTime: 100 },
    settings: { get: (_, k) => saved.get(k), set: (_, k, v) => saved.set(k, v) },
    i18n: { localize: s => s }
  };
  globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.canvas = {
    ready: true,
    scene: { grid: { type: 1, units: "ft", distance: 5 } },
    grid: { size: 100 },
    dimensions: { distance: 5, size: 100 },
    tokens: { placeables: [] }
  };
  globalThis.Hooks = {
    on(name, fn) {
      if (!hookHandlers.has(name)) hookHandlers.set(name, []);
      hookHandlers.get(name).push(fn);
    }
  };
});

test("范围·喷吐等带模板的非法术动作也视为范围动作", () => {
  a.equal(T.isAreaAction({ type: "attack", hasTemplate: true, system: { actionType: "mwak" } }), true);
  a.equal(T.isAreaAction({ type: "spell", hasTemplate: true, system: { actionType: "rsak" } }), true);
  a.equal(T.isAreaAction({ type: "spell", hasTemplate: true, system: { actionType: "special" } }), false);
  a.equal(T.isAreaAction({ type: "attack", hasTemplate: false }), false);
  a.equal(T.isAreaAction(null), false);
  // 旧调用方继续可用
  a.equal(T.isAreaSpell({ type: "attack", hasTemplate: true, system: { actionType: "mwak" } }), true);
  a.equal(T.isAreaSpell({ type: "spell", hasTemplate: true, system: { actionType: "special" } }), false);
});

for (const [label, item] of [
  ["英文", {
    type: "attack",
    name: "Bardic Music",
    system: {
      actionType: "special",
      specialActions: [{ name: "Inspire Courage" }]
    }
  }],
  ["中文", {
    type: "attack",
    name: "吟唱Bardic Music",
    originalName: "Bardic Music",
    system: {
      actionType: "special",
      specialActions: [
        { name: "激发勇气", action: "inspire-courage" },
        { name: "提振战力" },
        { name: "激发豪情" }
      ]
    }
  }]
])
  test("诗人·识别吟唱条目（" + label + "）", () => {
    a.equal(isBardicMusic(item), true);
  });

test("诗人·非吟唱动作不被识别", () => {
  a.equal(isBardicMusic(null), false);
  a.equal(isBardicMusic(bardItem([], { name: "喷吐" })), false);
  a.equal(isBardicMusic(bardItem([{ name: "激发勇气" }], {
    system: { actionType: "mwak", specialActions: [{ name: "激发勇气" }] }
  })), false);
  a.equal(isBardicMusic(bardItem([{ name: "火焰吐息" }])), false);
  a.equal(isBardicMusic(bardItem([{ name: "激发勇气" }], { name: "普通攻击" })), false);
});

test("诗人·自动选择 60 尺内同阵营可见目标并包含自身", async () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const friend = token(500, 1, { id: "friend" });          // 25 尺
  const far = token(1300, 1, { id: "far" });               // 65 尺
  const enemy = token(200, -1, { id: "enemy" });           // 对方阵营
  const hidden = token(300, 1, { id: "hidden", hidden: true });
  const invisible = token(400, 1, { id: "invisible", visible: false });
  globalThis.canvas.tokens.placeables = [caster, friend, far, enemy, hidden, invisible];
  targets.add(enemy);

  const item = bardItem([{ name: "激发勇气" }]);
  const result = await selectBardicMusicTargets(caster.actor, item);
  a.equal(result.radius, 60);
  a.deepEqual(result.selected.map(t => t.id), ["caster", "friend"]);
  a.deepEqual(Array.from(targets).map(t => t.id), ["caster", "friend"]);
});

test("诗人·未找到施法者 Token 时给出提示且不清空旧目标", async () => {
  const friend = token(500, 1, { id: "friend" });
  globalThis.canvas.tokens.placeables = [friend];
  targets.add(friend);
  let warned = false;
  globalThis.ui.notifications.warn = () => { warned = true; };
  const result = await selectBardicMusicTargets({ uuid: "missing", name: "bard" }, bardItem([{ name: "激发勇气" }]));
  a.equal(warned, true);
  a.equal(result.caster, null);
  a.deepEqual(Array.from(targets).map(t => t.id), ["friend"]);
});

test("诗人·自定义半径", () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const near = token(500, 1, { id: "near" });
  const mid = token(900, 1, { id: "mid" });
  globalThis.canvas.tokens.placeables = [caster, near, mid];
  const { tokens } = bardicMusicTargets(caster.actor, 30);
  a.deepEqual(tokens.map(t => t.id), ["caster", "near"]);
});

test("诗人·墙壁阻挡吟唱范围", () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const near = token(200, 1, { id: "near" });
  const behindWall = token(500, 1, { id: "walled" });
  // Destination centres beyond x=300 are behind a solid wall.
  caster.checkCollision = (q, { type }) => q.x > 300 && (type === "sight" || type === "move");
  globalThis.canvas.tokens.placeables = [caster, near, behindWall];
  const { tokens } = bardicMusicTargets(caster.actor, 60);
  a.deepEqual(tokens.map(t => t.id), ["caster", "near"]);
});

function autoOpenMessage(overrides = {}) {
  const message = {
    flags: {
      "easy-three-r": {
        aooPrompt: {
          combatId: "C",
          round: 1,
          turn: 0,
          weapons: [{ id: "bite", name: "Bite" }],
          autoOpenFor: "pl",
          autoOpenAt: Date.now(),
          ...overrides
        }
      }
    },
    setFlag: async (_, k, d) => {
      if (message.flags["easy-three-r"]) message.flags["easy-three-r"][k] = d;
    }
  };
  return message;
}

function renderButton() {
  const button = {
    disabled: false,
    dataset: {},
    clicked: 0,
    getAttribute: () => "bite",
    addEventListener() { this.click = () => { this.clicked += 1; }; }
  };
  return {
    button,
    root: { querySelectorAll: () => [button] }
  };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 10));

test("借机·向指定用户自动打开攻击窗口，重复渲染不重复打开", async () => {
  installMovementOpportunities();
  const handlers = hookHandlers.get("renderChatMessageHTML");
  const render = handlers.at(-1);
  const message = autoOpenMessage();
  const first = renderButton();
  render(message, first.root);
  await tick();
  a.equal(first.button.clicked, 1);
  // 同一条消息再次渲染，WeakSet 阻止重复自动打开
  const second = renderButton();
  render(message, second.root);
  await tick();
  a.equal(second.button.clicked, 0);
});

test("借机·非指定用户、已使用、已过期和缺少时间戳时不自动打开", async () => {
  installMovementOpportunities();
  const render = hookHandlers.get("renderChatMessageHTML").at(-1);
  for (const overrides of [
    { autoOpenFor: "someone-else" },
    { autoOpenFor: null },
    { used: true },
    { autoOpenAt: Date.now() - OPPORTUNITY_AUTO_OPEN_MS - 1000 },
    { autoOpenAt: "not-a-number" }
  ]) {
    const message = autoOpenMessage(overrides);
    const { button, root } = renderButton();
    render(message, root);
    await tick();
    a.equal(button.clicked, 0, `不应自动打开：${JSON.stringify(overrides)}`);
  }
});

test("借机·没有可点击按钮时不自动打开也不报错", async () => {
  installMovementOpportunities();
  const render = hookHandlers.get("renderChatMessageHTML").at(-1);
  const message = autoOpenMessage();
  const button = { disabled: true, dataset: {}, getAttribute: () => "bite", addEventListener() {} };
  render(message, { querySelectorAll: () => [button] });
  await tick();
  a.equal(button.click, undefined);
});

function areaBuffItem(name, { size = 50, action = "Create unique buff from D35E.commonbuffs on target", actionType = "special" } = {}) {
  return {
    type: "spell",
    name,
    hasTemplate: true,
    system: {
      actionType,
      measureTemplate: { type: "circle", size },
      specialActions: [{ name, action }]
    }
  };
}

test("范围增益法术·按模板与增益动作识别", () => {
  a.equal(isAreaBuffSpell(areaBuffItem("祝福术Bless")), true);
  a.equal(isAreaBuffSpell(areaBuffItem("灾祸术Bane", {
    action: "Create unique 灾祸术Bane from D35E.commonbuffs on target"
  })), true);
  a.equal(isAreaBuffSpell(areaBuffItem("加速术Haste", { size: 15 })), true);
  a.equal(isAreaBuffSpell(areaBuffItem("误导术Mislead", {
    size: 5, action: "Condition set invisible to true on self"
  })), false);
  a.equal(isAreaBuffSpell(areaBuffItem("祝福术Bless", { actionType: "rsak" })), false);
  a.equal(isAreaBuffSpell(areaBuffItem("祝福术Bless", { size: 0 })), false);
  a.equal(isAreaBuffSpell({ type: "attack", name: "喷吐", hasTemplate: true }), false);
  a.equal(isAreaBuffSpell(null), false);
});

test("范围增益法术·读取模板半径", () => {
  a.equal(areaBuffRadius(areaBuffItem("祝福术Bless")), 50);
  a.equal(areaBuffRadius(areaBuffItem("加速术Haste", { size: 15 })), 15);
  a.equal(areaBuffRadius({ system: {} }), 0);
});

test("范围增益法术·祝福术自动选择 50 尺内友方并包含自身", async () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const friend = token(500, 1, { id: "friend" });          // 25 尺
  const nearEdge = token(900, 1, { id: "edge" });          // 45 尺
  const far = token(1100, 1, { id: "far" });               // 55 尺
  const enemy = token(200, -1, { id: "enemy" });
  const neutral = token(300, 0, { id: "neutral" });
  const hidden = token(300, 1, { id: "hidden", hidden: true });
  const invisible = token(400, 1, { id: "invisible", visible: false });
  globalThis.canvas.tokens.placeables = [caster, friend, nearEdge, far, enemy, neutral, hidden, invisible];
  targets.add(enemy);

  const result = await selectAreaBuffTargets(caster.actor, areaBuffItem("祝福术Bless"));
  a.equal(result.radius, 50);
  a.equal(result.hostile, false);
  a.deepEqual(result.selected.map(t => t.id), ["caster", "friend", "edge"]);
  a.deepEqual(Array.from(targets).map(t => t.id), ["caster", "friend", "edge"]);
});

test("范围增益法术·灾祸术自动选择 50 尺内敌人并排除自身与友方", async () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const friend = token(500, 1, { id: "friend" });
  const enemyNear = token(500, -1, { id: "enemy-near" });
  const enemyFar = token(1100, -1, { id: "enemy-far" });
  const neutral = token(300, 0, { id: "neutral" });
  globalThis.canvas.tokens.placeables = [caster, friend, enemyNear, enemyFar, neutral];

  const item = areaBuffItem("灾祸术Bane");
  a.equal(isHostileAreaBuff(item), true);
  const result = await selectAreaBuffTargets(caster.actor, item);
  a.equal(result.hostile, true);
  a.deepEqual(result.selected.map(t => t.id), ["enemy-near"]);
});

test("范围增益法术·非范围增益法术不改变现有目标", async () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const friend = token(500, 1, { id: "friend" });
  globalThis.canvas.tokens.placeables = [caster, friend];
  targets.add(friend);
  const result = await selectAreaBuffTargets(caster.actor, areaBuffItem("误导术Mislead", {
    size: 5, action: "Condition set invisible to true on self"
  }));
  a.deepEqual(result.selected, []);
  a.deepEqual(Array.from(targets).map(t => t.id), ["friend"]);
});

test("范围增益法术·未找到施法者 Token 时提示且不清空旧目标", async () => {
  const friend = token(500, 1, { id: "friend" });
  globalThis.canvas.tokens.placeables = [friend];
  targets.add(friend);
  let warned = false;
  globalThis.ui.notifications.warn = () => { warned = true; };
  const result = await selectAreaBuffTargets({ uuid: "missing", name: "cleric" }, areaBuffItem("祝福术Bless"));
  a.equal(warned, true);
  a.equal(result.caster, null);
  a.deepEqual(Array.from(targets).map(t => t.id), ["friend"]);
});

test("范围增益法术·可用自定义半径", () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const near = token(500, 1, { id: "near" });
  const mid = token(900, 1, { id: "mid" });
  globalThis.canvas.tokens.placeables = [caster, near, mid];
  const { tokens } = areaBuffTargets(caster.actor, areaBuffItem("祝福术Bless"), { radius: 30 });
  a.deepEqual(tokens.map(t => t.id), ["caster", "near"]);
});

test("范围增益法术·墙壁阻挡范围", () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const near = token(200, 1, { id: "near" });
  const behindWall = token(500, 1, { id: "walled" });
  caster.checkCollision = (q, { type }) => q.x > 300 && (type === "sight" || type === "move");
  globalThis.canvas.tokens.placeables = [caster, near, behindWall];
  const { tokens } = areaBuffTargets(caster.actor, areaBuffItem("祝福术Bless"), { radius: 60 });
  a.deepEqual(tokens.map(t => t.id), ["caster", "near"]);
});

test("范围模板·墙壁阻挡模板内的目标", () => {
  const caster = token(0, 1, { id: "caster", uuid: "caster-actor" });
  const near = token(200, 1, { id: "near" });
  const behindWall = token(500, 1, { id: "walled" });
  caster.checkCollision = (q, { type }) => q.x > 400 && (type === "sight" || type === "move");
  globalThis.canvas.tokens.placeables = [caster, near, behindWall];
  const doc = { t: "circle", x: 100, y: 50, distance: 50, direction: 0, angle: 0, width: 0 };
  a.deepEqual(T.tokensWithinTemplate(doc).map(t => t.id), ["caster", "near", "walled"]);
  a.deepEqual(T.tokensWithinTemplate(doc, caster).map(t => t.id), ["caster", "near"]);
});
