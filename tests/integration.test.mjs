import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";
import * as D from "../scripts/automation/area-damage.js";
import * as A from "../scripts/automation/area-targeting.js";
import { installRestSync } from "../scripts/rest.js";
import { installCombatClock } from "../scripts/combat-clock.js";
const hooks = {},
  once = {},
  listeners = [],
  tick = () => new Promise((r) => setImmediate(r));
let actor, token, user, gm, messages, updates, flags, dialog, shape, damage, notice, docs;
class ItemUse {
  constructor(i) {
    this.item = i;
  }
  rollAttack() {
    return 5;
  }
}
class AbilityTemplate {
  static fromItem() {
    if (!shape) return;
    const t = new this();
    t.document = {
      t: shape,
      distance: 5,
      direction: 90,
      updateSource(o) {
        Object.assign(this, o);
      },
      toObject() {
        return this;
      },
    };
    return t;
  }
  drawPreview() {
    return this.result;
  }
  getTokensWithin() {
    return this.native;
  }
}
globalThis.qaInt = {
  ItemUse,
  AbilityTemplate,
  ItemRolls: class {},
  ChatAttack: class {},
  ActorPF: class {
    importItemFromCollectionByName() {}
  },
  ActorDamageHelper: { applyDamage: (...args) => damage(...args) },
};
registerHooks({
  resolve(s, c, n) {
    if (s.includes("/systems/D35E/"))
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const {ItemUse,AbilityTemplate,ItemRolls,ChatAttack,ActorPF,ActorDamageHelper}=globalThis.qaInt;export const getOriginalNameIfExists=x=>x.name",
      };
    return n(s, c);
  },
});
globalThis.Hooks = { on: (k, fn) => (hooks[k] ??= []).push(fn), once: (k, fn) => (once[k] = fn) };
const { processTime } = await import("../scripts/automation/main.js");
const trigger = (k, ...args) => hooks[k].at(-1)(...args);
beforeEach((t) => {
  messages = [];
  updates = [];
  notice = [];
  flags = null;
  shape = "circle";
  docs = [];
  gm = { id: "gm", isGM: true };
  user = { id: "p", active: true, name: "<test>" };
  actor = {
    documentName: "Actor",
    id: "a",
    uuid: "Actor.a",
    name: "法师",
    getRollData: () => ({}),
    testUserPermission: () => true,
    rollSavingThrow: () => ({ total: 18 }),
  };
  token = {
    id: "t",
    actor,
    center: { x: 0, y: 0 },
    isVisible: true,
    setTarget: (v, o) => updates.push([v, o.releaseOthers]),
  };
  Object.assign(globalThis, {
    foundry: {
      utils: { duplicate: structuredClone, randomID: () => t.name },
      applications: {
        api: {
          DialogV2: {
            wait: async (o) => {
              dialog = o;
              return o.buttons[0].callback();
            },
          },
        },
      },
    },
    game: {
      user: gm,
      system: { id: "D35E" },
      users: {
        activeGM: gm,
        get: (id) => (id === user.id ? user : null),
        filter: (f) => [user, gm].filter(f),
      },
      socket: { on: (_, cb) => listeners.push(cb), emit: (_, d) => messages.push(d) },
      settings: { get: () => flags, set: (_, k, v) => (flags = v) },
      time: { worldTime: 0, advance: (s) => (game.time.worldTime += s) },
      modules: new Map(),
      i18n: { localize: (s) => s },
    },
    ChatMessage: { create: (d) => messages.push(d), getSpeaker: () => ({}) },
    canvas: { scene: { id: "s", createEmbeddedDocuments: (_, d) => d }, tokens: { placeables: [token] } },
    ui: {
      notifications: {
        warn: (s) => notice.push(s),
        error: (s) => notice.push(s),
        info: (s) => notice.push(s),
      },
    },
    fromUuid: async () => actor,
  });
  damage = (...args) => docs.push(args);
});
test("图鉴·原生方法缺失时不安装", async (t) => {
  const proto = qaInt.ActorPF.prototype,
    old = proto.importItemFromCollectionByName;
  delete proto.importItemFromCollectionByName;
  const warn = t.mock.method(console, "warn", () => {});
  try {
    await installCommonBuffCompatibility();
    a.equal(warn.mock.callCount(), 1);
  } finally {
    proto.importItemFromCollectionByName = old;
  }
});
test("自动化·初始化、非本系统跳过及重复安装", async () => {
  once.init();
  game.settings.register = (_, k) => updates.push(k);
  once.init();
  a.equal(updates.length, 2);
  game.system.id = "x";
  once.ready();
  a.equal(listeners.length, 0);
  game.system.id = "D35E";
  once.ready();
  await tick();
  a.equal(listeners.length, 4);
  a.equal(await processTime(), 0);
  await A.installAreaTargeting();
  D.installAreaDamageAutomation();
  a.equal(hooks.createChatMessage.length, 1);
});
for (const mode of ["正常", "关闭", "抛错"])
  test("静默豁免·" + mode, async () => {
    const original = (globalThis.Dialog = class {});
    actor.rollSavingThrow = () =>
      new Promise((resolve, reject) => {
        a.ok(new Dialog({ title: "other" }) instanceof original);
        if (mode === "抛错") return reject(Error("roll"));
        new Dialog({
          title: "D35E.STRollSavingThrow - 法师",
          buttons:
            mode === "关闭"
              ? {}
              : {
                  normal: {
                    callback: (form) => {
                      resolve([
                        form.querySelector('[name="rollMode"]').value,
                        form.querySelector("x"),
                        form.querySelectorAll("x"),
                      ]);
                    },
                  },
                },
          close: () => resolve(null),
        }).render();
      });
    const run = D.rollSavingThrowSilent(actor, "ref", null, 12, "blindroll");
    if (mode === "抛错") await a.rejects(run, /roll/);
    else a.deepEqual(await run, mode === "关闭" ? null : ["blindroll", null, []]);
    a.equal(globalThis.Dialog, original);
  });
const card = () => ({
  id: "card",
  author: user,
  flags: {
    D35E: {
      template: "attack-roll.html",
      chatTemplateData: {
        measureId: "x",
        targets: [{ id: "t" }, { id: "t" }, { id: "missing" }],
        dc: { type: "reflexhalf", dc: 12, ability: "dex" },
        attacks: [
          {
            normalDamage: "invalid",
            cards: [{ action: "applyDamage", data: [1], enh: "2", alignment: "{}" }],
          },
        ],
      },
    },
  },
});
for (const [mode, match] of Object.entries({
  半伤: "一半",
  全伤: "全额",
  无效: "无法识别",
  空目标: "没有可用",
  无权限: "所有权",
  失败: "豁免失败",
  放弃: "未完成",
  抵消: "不受伤害",
  部分: "部分效果",
  扣血失败: "应用失败",
  非GM: "",
  非主GM: "",
  选举中: "",
  换届: "主GM已切换",
  文档: "一半",
  重复: "一半",
  缺总值: "未完成",
}))
  test("范围结算·" + mode, async (t) => {
    const m = card(),
      d = m.flags.D35E.chatTemplateData;
    switch (mode) {
      case "选举中":
        game.users.activeGM = null;
        break;
      case "换届":
        actor.rollSavingThrow = () => {
          game.users.activeGM = { id: "next" };
          return { total: 10 };
        };
        break;
      case "全伤":
        actor.rollSavingThrow = () => ({ total: 10 });
        break;
      case "无效":
        d.dc.type = "bad";
        break;
      case "空目标":
        canvas.tokens.placeables = [];
        break;
      case "无权限":
        actor.testUserPermission = () => false;
        break;
      case "失败":
        t.mock.method(console, "error", () => {});
        actor.rollSavingThrow = () => {
          throw Error("fail");
        };
        break;
      case "放弃":
        actor.rollSavingThrow = () => null;
        break;
      case "缺总值":
        actor.rollSavingThrow = () => ({});
        break;
      case "抵消":
        d.dc.type = "will";
        break;
      case "部分":
        d.dc.type = "fortitudepartial";
        break;
      case "扣血失败":
        t.mock.method(console, "error", () => {});
        damage = () => {
          throw Error("fail");
        };
        break;
      case "非GM":
        game.user = user;
        break;
      case "非主GM":
        game.users.activeGM = { id: "other" };
        break;
      case "文档":
        token.document = { id: "t" };
        token.id = "another";
        delete m.id;
        d.targets[0].name = "x";
        d.item = { name: "spell" };
        d.actor = actor;
        break;
      case "重复":
        trigger("createChatMessage", m);
        break;
    }
    trigger("createChatMessage", m);
    await tick();
    if (!match) a.equal(messages.length, 0);
    else a.match(messages[0]?.content ?? notice.join(), new RegExp(match));
    a.equal(docs.length, ["重复", "半伤", "文档", "全伤"].includes(mode) ? 1 : 0);
    if (docs.length) {
      a.equal(docs[0][0].applyHalf, mode !== "全伤");
      a.deepEqual(docs[0][8], [1]);
    }
  });
test("范围解析·拒绝无效难度或损坏数据", () => {
  for (const changes of [
    { dc: null },
    { dc: { dc: 12 } },
    { dc: { dc: Infinity, type: "ref" } },
    { attacks: null },
    { attacks: [null, { cards: [null] }] },
    { targets: "t" },
    { targets: [null] },
  ]) {
    const m = card();
    Object.assign(m.flags.D35E.chatTemplateData, changes);
    a.equal(D.parseAttackCard(m), null);
  }
  for (const m of [null, {}, { getFlag: () => ({ template: "attack-roll.html" }) }])
    a.equal(D.parseAttackCard(m), null);
  a.equal(D.normalizeSaveType(), null);
});
test("模板几何·边界、无中心、反方向、未知形状", () => {
  const doc = { t: "circle", x: 0, y: 0, distance: 5 };
  canvas.tokens.placeables = [
    null,
    { x: 0, y: 0 },
    { document: { x: 0, y: 0, width: 1, height: 1 } },
    { x: 200, y: 500 },
    { x: NaN },
  ];
  a.equal(A.tokensWithinTemplate(doc).length, 2);
  for (const t of ["other", "ray", "rect", "cone"]) a.deepEqual(A.tokensWithinTemplate({ ...doc, t }), []);
  canvas.tokens.placeables = [{ center: { x: -10, y: 0 } }, { center: { x: 1000, y: 0 } }];
  a.deepEqual(A.tokensWithinTemplate({ ...doc, t: "ray" }), []);
  for (const v of [null, {}, { ...doc, x: "x" }, { ...doc, distance: -2 }])
    a.deepEqual(A.tokensWithinTemplate(v), []);
  canvas.tokens = {};
  a.deepEqual(A.tokensWithinTemplate(doc), []);
  delete canvas.scene;
  a.deepEqual(A.tokensWithinTemplate(doc), []);
});
for (const mode of [
  "无坐标",
  "无模板",
  "无文档",
  "吸附",
  "吸附异常",
  "未吸附",
  "重复",
  "空场景",
  "编号",
  "配置异常",
  "原生",
  "无数据",
  "非法吸附",
])
  test("范围放置·" + mode, async (t) => {
    const point = { x: 10, y: 10 },
      item = { system: { spellbook: "a", clOffset: 1 } };
    actor.system = { attributes: { energyDrain: 1, spells: { spellbooks: { a: { cl: { total: 2 } } } } } };
    if (mode === "无坐标") point.y = NaN;
    if (mode === "无模板") shape = null;
    if (mode === "无文档") canvas.scene.createEmbeddedDocuments = () => [];
    if (mode === "吸附") canvas.templates = { getSnappedPoint: () => ({ x: 20, y: 20 }) };
    if (mode === "非法吸附") canvas.templates = { getSnappedPoint: () => ({ x: NaN, y: "bad" }) };
    if (mode === "吸附异常") {
      t.mock.method(console, "warn", () => {});
      canvas.templates = {
        getSnappedPoint() {
          throw Error();
        },
      };
    }
    if (mode === "未吸附") canvas.templates = { getSnappedPoint: () => null };
    if (mode === "重复") {
      canvas.tokens.placeables.push(token);
      gm.targets = [token];
    }
    if (mode === "空场景") {
      shape = "cone";
      canvas.tokens = {};
    }
    if (mode === "编号") {
      shape = "ray";
      token.actor = { id: actor.id };
    }
    if (mode === "配置异常")
      game.settings.get = () => {
        throw Error();
      };
    if (mode === "原生") canvas.templates = { get: () => ({ getTokensWithin: () => [token] }) };
    if (mode === "无数据") {
      actor.getRollData = () => null;
      delete item.system;
    }
    const run = () => A.prepareAreaSpellCast(actor, item, point);
    if (mode.startsWith("无") && mode !== "无数据") await a.rejects(run);
    else {
      const { doc, tokens } = await run();
      a.equal(doc.x, mode === "吸附" ? 20 : mode === "编号" ? 0 : 10);
      a.equal(tokens.length, mode === "空场景" ? 0 : 1);
    }
  });
test("原生预览·空表单、移除旧目标、取消与非范围", async () => {
  const use = new ItemUse({ type: "spell", hasTemplate: true }),
    t = new AbilityTemplate();
  for (const form of [null, {}, [{ nodeType: 1, querySelector: () => null }]])
    a.equal(await use.rollAttack(false, form), 5);
  let removed = false;
  await use.rollAttack(false, {
    querySelector: (s) => (s.includes("measure") ? { checked: true } : { remove: () => (removed = true) }),
  });
  a.ok(removed);
  a.equal(await t.drawPreview(), undefined);
  const place = () => null;
  t.result = { result: true, place };
  a.equal((await t.drawPreview()).place, place);
  t.item = use;
  t.document = {};
  a.equal(await (await t.drawPreview()).place(), null);
  t.native = [token];
  a.equal(t.getTokensWithin()[0], token);
});
for (const mode of ["取消", "无按钮", "普通", "再次施放"])
  test("自动施法·" + mode, async (t) => {
    const item = { name: "fire", id: "i" },
      p = A.armAreaSpellAutoCast(actor, item),
      app = { title: p.title };
    let clicks = 0;
    const form = { querySelector: () => null },
      root = {
        querySelector: (s) =>
          s.startsWith("form")
            ? form
            : s.includes("normal") && mode !== "无按钮"
              ? { click: () => clicks++ }
              : null,
      };
    const render = (...args) => hooks.renderDialog.forEach((f) => f(...args));
    render({}, root);
    render(app, null);
    render(app, { querySelector: () => null });
    game.user = user;
    render(app, root);
    game.user = gm;
    if (mode === "取消") A.disarmAreaSpellAutoCast(p);
    if (mode === "再次施放") {
      A.armAreaSpellAutoCast(actor, item);
      A.disarmAreaSpellAutoCast(p);
    }
    if (mode === "无按钮") t.mock.method(console, "warn", () => {});
    render({ ...app, element: { querySelector: () => null } }, root);
    await new Promise((r) => setTimeout(r, 5));
    a.equal(clicks, ["普通", "再次施放"].includes(mode) ? 1 : 0);
  });
function restSetup() {
  class Actor {
    async rest() {
      a.ok(this instanceof Actor);
      a.equal(this.name, actor.name);
      this.update();
      return this.native();
    }
    native() {
      return 1;
    }
    update() {
      updates.push(1);
      return Promise.resolve();
    }
    refresh() {}
  }
  Object.setPrototypeOf(actor, Actor.prototype);
  globalThis.CONFIG = { Actor: { documentClass: Actor } };
  installRestSync();
  return listeners.at(-1);
}
for (const mode of ["确认", "拒绝", "超时", "无GM", "无权限"])
  test("休息·PL " + mode, async (t) => {
    const cb = restSetup();
    game.user = user;
    if (mode === "无权限") {
      actor.testUserPermission = () => false;
      a.throws(() => actor.rest());
      return;
    }
    if (mode === "无GM") {
      game.users.activeGM = null;
      a.equal((await actor.rest()).completed, false);
      return;
    }
    if (mode === "超时") t.mock.timers.enable({ apis: ["setTimeout"] });
    const result = actor.rest(true, false, true),
      req = messages[0];
    a.equal(req.sender, "p");
    cb({ type: "rest-result", id: req.id, receiver: "p", gm: "other", completed: true });
    if (mode === "超时") t.mock.timers.tick(180001);
    else cb({ type: "rest-result", id: req.id, receiver: "p", gm: "gm", completed: mode === "确认" });
    a.equal((await result).completed, mode === "确认");
    a.equal(updates.length, 0);
  });
for (const mode of ["新休息", "恢复", "加入", "取消", "无效权限", "不在线"])
  test("休息·GM " + mode, async (t) => {
    const cb = restSetup();
    const req = {
      type: "rest-request",
      id: t.name,
      gm: "gm",
      uuid: actor.uuid,
      sender: "p",
      daily: true,
      care: true,
    };
    if (mode === "无效权限") actor.testUserPermission = () => false;
    if (mode === "不在线") user.active = false;
    if (mode === "加入") flags = { id: "team", actors: ["other"], end: 0 };
    if (mode === "取消") foundry.applications.api.DialogV2.wait = async () => null;
    if (["加入", "恢复"].includes(mode))
      foundry.applications.api.DialogV2.wait = async (o) =>
        o.buttons.find((b) => b.action === (mode === "加入" ? "join" : "recover")).callback();
    game.modules.set("easy-three-r", { api: { processTime() {}, processExpirations() {} } });
    cb({});
    cb({ ...req, id: 3 });
    cb(req);
    cb(req);
    await tick();
    const ok = ["新休息", "恢复", "加入"].includes(mode);
    a.equal(updates.length, ok ? 1 : 0);
    a.equal(game.time.worldTime, mode === "新休息" ? 28800 : 0);
    a.equal(messages.at(-1).completed, ok);
    if (mode === "新休息") a.match(dialog.content, /&lt;test&gt;/);
  });
test("战斗时间·跳过无效回合、非本系统和非活动战斗", () => {
  installCombatClock();
  for (const [active, round, change] of [
    [false, 1, { round: 2 }],
    [true, "?", { round: 2 }],
    [true, 2, null],
    [true, 1, {}],
    [true, 1, { round: NaN }],
  ]) {
    const o = {};
    trigger("preUpdateCombat", { active, round }, change, o);
    a.deepEqual(o, {});
  }
});

import {
  findCommonBuffFallback,
  installCommonBuffCompatibility,
} from "../scripts/automation/compendium-compat.js";
for (const mode of [
  "预警",
  "监牢",
  "原生",
  "无ID",
  "无文档",
  "无图鉴",
  "非该包",
  "元数据",
  "缺配置",
  "同名",
  "英文",
])
  test("图鉴分支·" + mode, async () => {
    const name = mode === "预警" ? "Foresight - Self" : mode === "监牢" ? "Forcecage" : "Fly";
    const pack = {
      metadata: { name: "commonbuffs", package: "zzzzz_3r_chn" },
      getIndex() {},
      index: [
        {
          id: mode === "无ID" ? undefined : "k",
          name: ["预警", "监牢"].includes(mode) ? "Foresight - Another" : "Fly",
        },
      ],
      getDocument: () =>
        mode === "无文档"
          ? null
          : { toObject: () => ({ type: "buff", name: "Fly", system: { changes: [[1]] } }) },
    };
    game.packs = {
      get: (k) => (k === "D35E.commonbuffs" && mode === "原生" ? pack : null),
      find: (f) => [{}, pack].find(f),
    };
    if (mode === "无图鉴") delete game.packs;
    if (mode === "英文") game.packs = { get: (k) => (k === "D35E.commonbuffs" ? pack : null) };
    if (mode === "缺配置") pack.metadata = { id: "zzzzz_3r_chn.commonbuffs" };
    if (mode === "同名") actor.items = [{ type: "buff", name: "Fly" }];
    const r = await findCommonBuffFallback({
      actor,
      name,
      unique: true,
      collection:
        mode === "非该包"
          ? "other"
          : mode === "英文"
            ? "module.zzzzz_3r_chn.commonbuffs"
            : "D35E.commonbuffs",
      getOriginalNameIfExists: (i) => i.name,
    });
    a.equal(r.handled, !["原生", "无ID", "无文档", "无图鉴", "非该包"].includes(mode));
    if (mode === "监牢") a.equal(r.data.system.changes.length, 0);
    if (mode === "预警") a.equal(r.data.system.changes.length, 1);
    if (mode === "同名") a.equal(r.data, undefined);
  });
test("图鉴接口·索引异常回退", async (t) => {
  await installCommonBuffCompatibility();
  const log = t.mock.method(console, "error", () => {});
  game.packs = {
    get: () => {
      throw Error();
    },
  };
  await new qaInt.ActorPF().importItemFromCollectionByName("D35E.commonbuffs", "test");
  a.equal(log.mock.callCount(), 1);
});
test("模板·无法计算等级与删除失败时保留已选目标", async (t) => {
  const logs = t.mock.method(console, "warn", () => {});
  actor.system = { attributes: { energyDrain: Symbol() } };
  game.settings.get = () => true;
  canvas.scene.createEmbeddedDocuments = (_, d) => [{ ...d[0], id: "x" }];
  canvas.scene.deleteEmbeddedDocuments = async () => {
    throw Error();
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const result = await A.prepareAreaSpellCast(actor, {}, token.center);
  t.mock.timers.tick(151);
  await tick();
  a.equal(result.tokens.length, 1);
  a.equal(logs.mock.callCount(), 2);
});
test("自动施法·五秒过期后不再点击", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const p = A.armAreaSpellAutoCast(actor, { name: "s" });
  t.mock.timers.tick(5100);
  let clicks = 0;
  const root = {
    querySelector: (s) => (s.includes("form") ? { querySelector: () => null } : { click: () => clicks++ }),
  };
  for (const cb of hooks.renderDialog) cb({ title: p.title }, root);
  t.mock.timers.tick(2);
  a.equal(clicks, 0);
});
test("范围·姓名转义及消息失败后允许重试", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const m = card();
  const d = m.flags.D35E.chatTemplateData;
  d.item = { name: "<x>" };
  token.actor.name = "<a>";
  game.users.filter = null;
  damage = (ev) => ev.preventDefault();
  const create = ChatMessage.create;
  ChatMessage.create = async () => {
    throw Error("chat");
  };
  trigger("createChatMessage", m);
  await tick();
  a.equal(log.mock.callCount(), 1);
  ChatMessage.create = create;
  trigger("createChatMessage", m);
  await tick();
  a.match(messages[0].content, /&lt;x&gt;/);
});
test("休息·原生失败后可重试，代理保留原型", async () => {
  restSetup();
  let ok = false;
  actor.update = () => {
    if (!ok) throw Error("update");
    return Promise.resolve();
  };
  await a.rejects(actor.rest(true, true, true));
  ok = true;
  a.ok((await actor.rest()).completed);
});
test("休息·无效代理输入和过期请求", async () => {
  const cb = restSetup();
  const req = { type: "rest-request", gm: "gm", id: "valid", sender: "p", uuid: actor.uuid };
  cb({ ...req, sender: null });
  cb({ ...req, uuid: null });
  cb({ ...req, gm: "other" });
  await tick();
  a.equal(messages.length, 0);
  game.user = user;
  game.users.activeGM = user;
  await a.rejects(actor.rest(), /DM/);
});

test("休息·回执断线后继续处理、缓存上限", async (t) => {
  const cb = restSetup(),
    log = t.mock.method(console, "error", () => {});
  const emit = game.socket.emit;
  let n = 0;
  game.socket.emit = (k, d) => {
    if (!n++) throw Error("offline");
    emit(k, d);
  };
  for (let i = 0; i < 130; i++)
    cb({ type: "rest-request", gm: gm.id, sender: "missing", id: "bad" + i, uuid: actor.uuid });
  await tick();
  a.equal(log.mock.callCount(), 1);
  a.equal(messages.length, 129);
  a.equal(updates.length, 0);
});
test("模板·DOM元素、缺少使用者和原生预览范围", async () => {
  const use = new ItemUse({ type: "spell", hasTemplate: true });
  a.equal(await use.rollAttack(false, { nodeType: 1, querySelector: () => null }), 5);
  game.user = {};
  const pending = A.armAreaSpellAutoCast(actor, { id: "s" });
  a.equal(pending.userId, null);
  A.disarmAreaSpellAutoCast();
});
test("范围伤害·原生索引与非字符串错误", async (t) => {
  const m = card();
  delete m.author;
  m.flags.D35E.chatTemplateData.targets = [{ id: "t" }];
  canvas.tokens.get = () => token;
  const log = t.mock.method(console, "error", () => {});
  actor.rollSavingThrow = () => {
    throw "invalid roll";
  };
  trigger("createChatMessage", m);
  await tick();
  a.match(messages[0].content, /invalid roll/);
  actor.rollSavingThrow = () => ({ total: 13 });
  damage = () => {
    throw "invalid damage";
  };
  trigger("createChatMessage", m);
  await tick();
  a.match(messages[1].content, /invalid damage/);
  a.equal(log.mock.callCount(), 2);
});
test("图鉴·备选元数据、缺省描述及合成条目", async () => {
  for (const meta of [{ module: "zzzzz_3r_chn" }, { id: "zzzzz_3r_chn.commonbuffs" }]) {
    game.packs = {
      find: (f) =>
        [
          {
            metadata: { name: "commonbuffs", ...meta },
            index: [{ id: "i", name: "Foresight - Another" }],
            getIndex() {},
            getDocument: () => ({ toObject: () => ({ type: "buff" }) }),
          },
        ].find(f),
    };
    const x = await findCommonBuffFallback({
      collection: "D35E.commonbuffs",
      name: "Forcecage",
      getOriginalNameIfExists: (i) => i.name,
    });
    a.equal(x.data.system.changes.length, 0);
  }
});

test("模板·缺原生取目标方法仍按几何选取", async () => {
  const fn = AbilityTemplate.prototype.getTokensWithin;
  delete AbilityTemplate.prototype.getTokensWithin;
  try {
    const x = await A.prepareAreaSpellCast(
      actor,
      { system: { spellbook: "a", clOffset: 1 } },
      { x: 10, y: 10 },
    );
    a.equal(x.tokens.length, 1);
  } finally {
    AbilityTemplate.prototype.getTokensWithin = fn;
  }
});
test("多GM·世界时间只由当前主GM处理，换届、重复安装及PL调用", async () => {
  const calls = [];
  class Actor {
    async progressTime(n) {
      calls.push([game.user.id, this.id, n]);
      return n;
    }
  }
  globalThis.CONFIG = { Actor: { documentClass: Actor } };
  installCombatClock();
  installCombatClock();
  const a1 = new Actor();
  a1.id = "actor";
  const second = { id: "g2", isGM: true };
  for (const active of [gm, second, null]) {
    game.users.activeGM = active;
    for (game.user of [gm, second]) await a1.progressTime(10);
  }
  game.user = user;
  a.equal(await a1.progressTime(3), 3);
  a.deepEqual(calls, [
    ["gm", "actor", 10],
    ["g2", "actor", 10],
    ["p", "actor", 3],
  ]);
});
test("多GM·休息弹窗打开后换届，旧GM不能继续推进时间", async () => {
  restSetup();
  foundry.applications.api.DialogV2.wait = () => {
    game.users.activeGM = { id: "new" };
    return "new";
  };
  a.equal((await actor.rest()).cancelled, true);
  a.equal(game.time.worldTime, 0);
  a.equal(updates.length, 0);
});
for (const mode of ["持久法术", "普通", "切换场景", "已标记", "旧集合", "标记失败"])
  test("范围模板·" + mode, async (t) => {
    const preview = new AbilityTemplate();
    preview.item = {
      type: "spell",
      hasTemplate: true,
      uuid: "x",
      name: mode === "持久法术" ? "Darkness" : undefined,
    };
    const scene = canvas.scene,
      doc = { id: "tpl", parent: scene, update: (o) => updates.push(o) };
    if (mode === "普通") {
      delete preview.item.uuid;
      preview.item.id = "ordinary";
    }
    if (mode === "标记失败")
      doc.update = () => {
        throw Error("mark");
      };
    if (mode === "切换场景") delete scene.id;
    if (mode === "已标记")
      scene.templates = new Map([[doc.id, { flags: { "easy-three-r": { persistentTemplate: true } } }]]);
    if (mode === "旧集合") scene.templates = { contents: [doc] };
    scene.deleteEmbeddedDocuments = () => docs.push(doc.id);
    flags = true;
    let fn;
    t.mock.method(console, "warn", () => {});
    t.mock.method(globalThis, "setTimeout", (f) => (fn = f));
    preview.result = { result: true, place: () => doc };
    await (await preview.drawPreview()).place();
    canvas.scene = { id: "other" };
    if (fn) await fn();
    a.equal(updates.length, mode === "标记失败" ? 0 : 1);
    a.equal(docs.length, ["普通", "旧集合", "标记失败"].includes(mode) ? 1 : 0);
  });
