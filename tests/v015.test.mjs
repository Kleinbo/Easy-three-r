import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import * as T from "../scripts/automation/area-targeting.js";
import { isBardicMusic, bardicMusicTargets, selectBardicMusicTargets } from "../scripts/automation/bard.js";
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
    isVisible: visible,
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
