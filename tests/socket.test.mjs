import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
import { installGrappleAutomation } from "../scripts/automation/grapple.js";
import { installManeuverAutomation } from "../scripts/automation/maneuvers.js";
import { installSpellAutomation } from "../scripts/automation/spells.js";
const listeners = [],
  gm = { id: "gm", isGM: true },
  player = { id: "p", name: "<PL>", active: true };
let prompts,
  writes,
  allow,
  request,
  seq = 0,
  owns,
  hook,
  sent;
const actor = {
  documentName: "Actor",
  name: "法师",
  uuid: "Actor.a",
  id: "a",
  testUserPermission: () => owns,
  items: new Map(),
};
const spell = { id: "s", name: "Shield", actor, type: "spell", system: {}, charges: 2 };
actor.items.set("s", spell);
const target = {
  documentName: "Actor",
  uuid: "Actor.t",
  name: "靶子",
  testUserPermission: (u) => u === gm,
  update: (d) => writes.push(d),
};
const weapon = {
  type: "weapon",
  actor: target,
  name: "剑",
  system: { equipped: true, hp: { value: 10 } },
  update: target.update,
};
Object.assign(globalThis, {
  game: {
    user: gm,
    users: { activeGM: gm, get: (id) => (id === "p" ? player : null) },
    socket: { on: (_, f) => listeners.push(f), emit: (_, data) => sent.push(data) },
  },
  foundry: {
    utils: { randomID: () => String(++seq) },
    applications: {
      api: {
        DialogV2: {
          confirm: async (d) => {
            prompts.push(d.content);
            return allow();
          },
        },
      },
    },
  },
  Hooks: {
    on: (k, f) => {
      if (k === "preCreateChatMessage") hook = f;
      return f;
    },
    off: (k, f) => {
      if (f === hook) hook = null;
    },
  },
  fromUuid: async (id) => ({ "Actor.a": actor, "Actor.t": target, w: weapon })[id],
  MockUse: class {
    item = spell;
    async useSpell(fn) {
      return fn();
    }
  },
});
registerHooks({
  resolve(s, c, n) {
    if (s.includes("/systems/D35E/"))
      return { shortCircuit: true, url: "data:text/javascript,export const ItemUse=globalThis.MockUse" };
    return n(s, c);
  },
});
installManeuverAutomation();
installGrappleAutomation();
await installSpellAutomation();
beforeEach(() => {
  prompts = [];
  writes = [];
  sent = [];
  allow = () => true;
  game.user = gm;
  player.active = true;
  owns = true;
  weapon.system.hp.value = 10;
  spell.charges = 2;
  request = {
    type: "maneuverUpdate",
    condition: "prone",
    action: "condition",
    actorUuid: target.uuid,
    active: true,
    gmId: "gm",
    requesterId: "p",
    sourceUuid: actor.uuid,
    requestId: String(++seq),
  };
});
const send = (d) => Promise.all(listeners.map((f) => f({ ...request, ...d })));
for (const bad of [
  { gmId: "x" },
  { requesterId: "x" },
  { sourceUuid: "x" },
  { condition: "dead" },
  { active: false },
  { requestId: "" },
  { actorUuid: "w" },
])
  test("委托·拒绝 " + JSON.stringify(bad), async () => {
    await send(bad);
    a.deepEqual([prompts, writes], [[], []]);
  });
for (const mode of ["离线", "未授权", "非GM", "拒绝", "权限变化"])
  test("委托·" + mode + "不写入", async () => {
    if (mode === "离线") player.active = false;
    if (mode === "未授权") owns = false;
    if (mode === "非GM") game.user = player;
    if (mode === "拒绝") allow = () => false;
    if (mode === "权限变化")
      allow = () => {
        owns = false;
        return true;
      };
    await send();
    a.equal(writes.length, 0);
  });
for (const [type, key] of [
  ["grappleCondition", "grappled"],
  ["maneuverUpdate", "prone"],
])
  test("委托·GM确认、转义与并发去重 " + key, async () => {
    await Promise.all([send({ type }), send({ type })]);
    a.equal(prompts.length, 1);
    a.match(prompts[0], /&lt;PL&gt;/);
    a.deepEqual(writes, [{ ["system.attributes.conditions." + key]: true }]);
  });
for (const value of [-1, 0, 5, 10, 12, NaN, "2"])
  test("破武·校验剩余HP " + JSON.stringify(value), async () => {
    await send({ action: "itemHp", itemUuid: "w", value });
    a.deepEqual(writes, [0, 5].includes(value) ? [{ "system.hp.value": value }] : []);
  });
test("破武·确认期间HP变化则放弃覆盖", async () => {
  allow = () => {
    weapon.system.hp.value = 9;
    return true;
  };
  await send({ action: "itemHp", itemUuid: "w", value: 1 });
  a.equal(writes.length, 0);
});
test("施法委托·由角色法术表重算自身目标及CL", async () => {
  allow = () => false;
  await send({
    type: "castSpell",
    itemId: "s",
    jobs: [{ actorUuid: target.uuid, spellId: "bane", cl: 999 }],
  });
  a.match(prompts[0], /护盾术（CL 1）/);
  a.doesNotMatch(prompts[0], /靶子|999/);
  a.equal(writes.length, 0);
});
for (const mode of ["取消", "无次数提示", "失败且扣次", "其他物品", "随意施法", "异常"])
  test("施法反馈·" + mode, async () => {
    game.user = player;
    const invoke = () =>
      new MockUse().useSpell(() => {
        if (mode === "异常") throw Error("中断");
        if (mode === "取消") return;
        if (mode === "无次数提示") return 42;
        const failed = mode === "失败且扣次";
        if (failed) spell.charges--;
        hook({
          flags: {
            D35E: {
              template: failed ? "spell-failure-card.html" : "attack-roll.html",
              chatTemplateData: {
                actor: { id: "a" },
                item: { id: mode === "其他物品" ? "x" : "s" },
                spellFailureSuccess: !failed,
              },
            },
          },
        });
      });
    if (mode === "异常") await a.rejects(invoke, /中断/);
    else await invoke();
    a.equal(hook, null);
    a.equal(sent.length, mode === "随意施法" ? 1 : 0);
  });

test("施法委托·批准后实际写入自身增益并回执", async () => {
  game.time = { worldTime: 0 };
  actor.items.filter = () => [];
  actor.createEmbeddedDocuments = async (_, docs) => {
    writes.push(docs[0]);
    return docs;
  };
  let summary;
  globalThis.ChatMessage = { create: async (data) => (summary = data) };
  await send({
    type: "castSpell",
    itemId: "s",
    jobs: [{ actorUuid: target.uuid, spellId: "bane", cl: 999 }],
  });
  a.equal(writes.length, 1);
  a.match(writes[0].name, /护盾术/);
  a.ok(summary.whisper.includes("p"));
});
test("施法反馈·关闭奥术失败中止时遵循原生设置", async () => {
  game.settings = { get: () => false };
  game.user = player;
  await new MockUse().useSpell(() => {
    spell.charges--;
    hook({
      flags: {
        D35E: {
          template: "spell-failure-card.html",
          chatTemplateData: { actor, item: spell, spellFailureSuccess: false },
        },
      },
    });
  });
  a.equal(sent.length, 1);
});
import * as S from "../scripts/automation/spells.js";
test("法术定义·未知条目、多个来源与等级回退", async () => {
  a.equal(S.findSpellEffect(null), null);
  a.equal(S.findSpellEffect({ type: "spell", name: "other" }), null);
  a.equal(
    S.findSpellEffect({ type: "spell", flags: { "easy-three-r": { originalName: "Shield" } } }).id,
    "shield",
  );
  a.equal(S.spellCasterLevel(), 1);
  a.equal(
    S.spellCasterLevel(
      { system: { spellbook: "b", clOffset: 1 } },
      { system: { attributes: { spells: { spellbooks: { b: { cl: { total: 5 } } } } } } },
    ),
    6,
  );
  a.deepEqual(S.spellChanges("bad"), []);
  a.equal(S.spellDuration("bad"), 0);
  a.equal(S.spellDuration({ duration: () => -1 }), 0);
  a.throws(() => S.spellEffectSpec("bad"));
  a.equal(S.spellEffectSpec("shield", { cl: 0 }).system.level, 1);
  a.deepEqual(S.spellTargetUuids("bad"), []);
  a.deepEqual(S.spellTargetUuids("shield", null), []);
  a.deepEqual(S.spellTargetUuids("bless", actor, [null, {}]), []);
  await a.rejects(S.applySpellEffect(null, "shield"));
});
for (const mode of [
  "缺施法者",
  "未识别",
  "取消",
  "未掷",
  "未完成",
  "无目标",
  "多目标",
  "无GM自有",
  "无GM无权限",
  "缺角色",
  "写入异常",
  "回执失败",
  "缺名称",
  "未知卡片",
  "同步回退",
  "异步回退",
  "空UUID",
  "无名施法",
  "字符串异常",
])
  test("本地施法分支·" + mode, async (t) => {
    const notices = [],
      errors = t.mock.method(console, "error", () => {});
    globalThis.ui = { notifications: { warn: (s) => notices.push(s) } };
    const use = new MockUse(),
      item = { ...spell, name: "Mage Armor" };
    use.item = item;
    game.user = gm;
    game.time = { worldTime: 0 };
    game.users.activeGM = null;
    const trg = {
      ...target,
      items: [],
      testUserPermission: () => mode !== "无GM无权限",
      createEmbeddedDocuments: async (_, d) => {
        if (mode === "字符串异常") throw "denied";
        if (mode === "写入异常") throw Error("write");
        writes.push(d[0]);
        return d;
      },
    };
    gm.targets = player.targets = new Set([{ actor: trg }]);
    const sync = (id) => (id === trg.uuid ? trg : null);
    globalThis.fromUuidSync = (id) => {
      if (mode === "同步回退") throw Error();
      return sync(id);
    };
    game.actors = [trg];
    t.mock.method(globalThis, "fromUuid", async (id) => {
      if (mode === "异步回退") throw Error();
      return sync(id);
    });
    globalThis.ChatMessage = {
      create: async (d) => {
        if (mode === "回执失败") throw Error("chat");
        sent.push(d);
      },
    };
    if (mode === "无名施法") {
      item.name = "";
      item.flags = { D35E: { originalName: "Mage Armor" } };
      item.actor = { ...actor, name: null };
    }
    if (mode === "缺施法者") item.actor = null;
    if (mode === "未识别") item.name = "unknown";
    if (mode === "无目标") gm.targets.clear();
    if (mode === "空UUID") {
      item.name = "Shield";
      item.actor = {};
    }
    if (mode === "多目标") gm.targets.add({ actor });
    if (mode.startsWith("无GM")) game.user = player;
    if (mode === "缺角色") delete trg.createEmbeddedDocuments;
    if (mode === "缺名称") {
      delete item.name;
      item.system = { originalName: "Mage Armor" };
    }
    try {
      await use.useSpell(() => {
        if (mode === "未知卡片") {
          hook({});
          hook({ flags: { D35E: { chatTemplateData: { actor: { id: "wrong" } } } } });
        }
        return (
          { 取消: false, 未掷: { wasRolled: false }, 未完成: { rolled: false } }[mode] ?? { rolled: true }
        );
      });
      a.equal(
        writes.length,
        ["多目标", "无GM自有", "回执失败", "缺名称", "未知卡片", "同步回退", "异步回退", "无名施法"].includes(
          mode,
        )
          ? 1
          : 0,
      );
      if (["空UUID", "无目标", "多目标"].includes(mode)) a.ok(notices.length);
      if (mode === "字符串异常") a.match(sent[0].content, /denied/);
      if (mode === "无GM无权限") a.match(sent[0]?.content ?? notices.join(), /所有权/);
      if (["回执失败", "写入异常"].includes(mode)) a.equal(errors.mock.callCount(), 1);
    } finally {
      game.users.activeGM = gm;
      gm.targets = player.targets = undefined;
      delete globalThis.fromUuidSync;
      delete game.actors;
    }
  });
test("委托·异常来源、非法法术任务和超长列表", async (t) => {
  const spy = t.mock.method(console, "error", () => {});
  for (const data of [
    { itemId: "none" },
    { itemId: "s", jobs: null },
    { itemId: "s", jobs: Array(101) },
    { itemId: "s", jobs: [{ actorUuid: "bad" }] },
  ])
    await send({ type: "castSpell", requestId: String(++seq), ...data });
  a.equal(prompts.length, 0);
  t.mock.method(globalThis, "fromUuid", async () => {
    throw Error();
  });
  for (const type of ["castSpell", "grappleCondition", "maneuverUpdate"])
    await send({ type, requestId: String(++seq) });
  a.equal(spy.mock.callCount(), 3);
  a.equal(writes.length, 0);
});
test("委托·去重缓存限制与非活动GM", async () => {
  for (let i = 0; i < 515; i++) await send({ sourceUuid: "bad", requestId: String(++seq) });
  await send({ requestId: "x".repeat(65) });
  game.users.activeGM = player;
  try {
    await send();
  } finally {
    game.users.activeGM = gm;
  }
  a.equal(writes.length, 0);
});
test("施法·回执转义并仅通知GM和请求者", async () => {
  game.users.filter = (f) => [gm, player].filter(f);
  game.time = { worldTime: 0 };
  game.user = gm;
  const old = actor.name;
  actor.name = "<Caster>";
  actor.items.filter = () => [];
  actor.createEmbeddedDocuments = (_, d) => d;
  globalThis.ChatMessage = { create: (d) => sent.push(d) };
  try {
    await send({ type: "castSpell", itemId: "s", jobs: [{ actorUuid: actor.uuid }] });
    a.deepEqual(sent[0].whisper, ["gm", "p"]);
    a.match(sent[0].content, /&lt;Caster&gt;/);
  } finally {
    actor.name = old;
    delete game.users.filter;
  }
});
test("委托·拒绝取消擒抱及法术目标不可写", async () => {
  await send({ type: "grappleCondition", active: false });
  a.equal(prompts.length, 0);
  const name = spell.name;
  spell.name = "Mage Armor";
  globalThis.ChatMessage = { create: (d) => sent.push(d) };
  try {
    await send({
      requestId: String(++seq),
      type: "castSpell",
      itemId: "s",
      jobs: [{ actorUuid: target.uuid }],
    });
    a.match(sent[0].content, /不可写/);
  } finally {
    spell.name = name;
  }
  a.equal(S.spellCasterLevel({ actor: {}, system: {} }), 1);
});
