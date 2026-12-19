import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import * as C from "../scripts/automation/checks.js";
import * as A from "../scripts/automation/area-damage.js";
import * as T from "../scripts/automation/area-targeting.js";
import * as P from "../scripts/automation/presets.js";
import * as E from "../scripts/automation/effects.js";
import * as S from "../scripts/automation/spells.js";
import * as K from "../scripts/automation/conditions.js";
import * as M from "../scripts/automation/maneuvers.js";
import * as G from "../scripts/automation/grapple.js";
import * as B from "../scripts/automation/point-blank-shot.js";
import * as N from "../scripts/automation/sneak-attack.js";
import * as W from "../scripts/automation/weapon-finesse.js";
import { opportunityState } from "../scripts/automation/movement-opportunities.js";
import { applyCommonAction } from "../scripts/automation/common-actions.js";
import { stackBonusRows } from "../scripts/automation/bonus-types.js";
import * as H from "../scripts/model.js";
import { HudStore, ACTIONS } from "../scripts/state.js";
import * as D from "../scripts/time.mjs";
import * as I from "../scripts/calendar-io.mjs";

const actor = (uuid = "a") => ({
  uuid,
  items: [],
  testUserPermission: () => true,
  system: { attributes: { conditions: {} }, abilities: { dex: { mod: 3 } }, skills: { tmb: { rank: 0 } } },
  async update(data) {
    for (const [k, v] of Object.entries(data)) this.system.attributes.conditions[k.split(".").pop()] = v;
  },
  async createEmbeddedDocuments(_, docs) {
    for (const doc of docs) this.items.push(Object.assign(doc, { id: String(this.items.length) }));
    return docs;
  },
  async deleteEmbeddedDocuments(_, ids) {
    this.items = this.items.filter((i) => !ids.includes(i.id));
  },
});
const feat = (name) => ({ name, type: "feat", system: {} });
const tok = (x, y = 0, owner = actor("b")) => ({
  id: owner.uuid,
  actor: owner,
  x,
  y,
  w: 100,
  h: 100,
  center: { x: x + 50, y: y + 50 },
  document: { elevation: 0 },
  isVisible: true,
});
beforeEach(() => {
  const saved = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => saved.get(k), setItem: (k, v) => saved.set(k, v) },
  });
  globalThis.game = {
    user: { id: "pl", targets: new Set(), isGM: false },
    world: { id: "w" },
    time: { worldTime: 100 },
    settings: { get: (_, k) => saved.get(k), set: (_, k, v) => saved.set(k, v) },
    i18n: { localize: (s) => s },
  };
  globalThis.CONST = { GRID_TYPES: { SQUARE: 1 } };
  globalThis.canvas = {
    ready: true,
    scene: { grid: { type: 1, units: "ft", distance: 5 } },
    grid: { size: 100 },
    dimensions: { distance: 5, size: 100 },
    tokens: { placeables: [] },
  };
});
for (const k of ACTIONS)
  test("HUD·" + k.name + "记录、扣减下限、撤销与跨轮隔离", () => {
    const s = new HudStore(),
      ctx = { key: "t1" };
    s.record(ctx, k.id, "x");
    s.record(ctx, k.id, "x", false, -1);
    s.record(ctx, k.id, "x", false, -1);
    a.equal(s.ledger(ctx).length, 2);
    a.equal(s.counts(ctx)[k.id], 0);
    s.undo(ctx);
    a.equal(new HudStore().counts(ctx)[k.id], 1);
    a.equal(s.counts({ key: "t2" })[k.id], 0);
    s.clear(ctx);
    a.equal(s.counts(ctx)[k.id], 0);
  });
test("HUD·收藏持久化和角色隔离", () => {
  const s = new HudStore();
  s.favorite(actor(), "x");
  a.deepEqual(new HudStore().layout(actor()).favorites, ["x"]);
  a.deepEqual(s.layout(actor("b")).favorites, []);
  s.favorite(actor(), "x");
  a.equal(s.layout(actor()).favorites.length, 0);
});
test("HUD·武器去重、搜索和借机筛选", () => {
  const u = actor();
  u.items = [
    { id: "w", type: "weapon", system: {} },
    { id: "atk", type: "attack", name: "Dagger", system: { originalWeaponId: "w", actionType: "mwak" } },
    feat("a"),
  ];
  const s = new HudStore();
  a.equal(H.itemCards(u, s, "weapons").length, 1);
  a.equal(H.itemCards(u, s, "all", { query: "dag", action: "aao" })[0].id, "atk");
});
test("HUD·物品数量、充能、无限法术", () => {
  for (const [item, label] of [
    [{ type: "loot", system: { quantity: 4 } }, "×4"],
    [{ isCharged: true, charges: 0 }, "0次"],
    [{ type: "spell", charges: Infinity }, "无限"],
  ])
    a.equal(H.resourceLabel(item), label);
});
test("HUD·玩家目标卡排除隐藏和不可见", () => {
  const t = tok(0),
    z = tok(100),
    f = tok(200);
  z.document.hidden = true;
  f.isVisible = false;
  game.user.targets = new Set([t, z, f]);
  a.equal(H.targetCards().length, 1);
});
for (const [id, rank, value] of [
  ["defense", 4, 4],
  ["defense", 5, 6],
  ["defensive", 4, 2],
  ["defensive", 5, 3],
  ["charge", 0, -2],
])
  test("动作·" + id + " 翻滚" + rank + " AC " + value + " 持续6秒", async () => {
    const u = actor();
    u.system.skills.tmb.rank = rank;
    await applyCommonAction(u, id);
    a.equal(+u.items[0].system.changes[0][0], value);
    a.equal(E.effectDeadline(u.items[0]), 106);
  });
for (const [id, expected] of Object.entries({
  defensive: 18,
  damage: 22,
  "continuous-damage": 17,
  grappled: 23,
  "vigorous-motion": 13,
  "violent-motion": 18,
  "strong-wind": 13,
  entangled: 18,
  weather: 8,
  "distracting-spell": 19,
}))
  test("专注·" + C.getConcentrationScenario(id).name + " DC " + expected, () =>
    a.equal(C.concentrationDc(id, { spellLevel: 3, damage: 9, saveDc: 19 }), expected),
  );
test("专注·直接输入与非法环级", () => {
  a.equal(C.concentrationCheckSpec({ dc: 23 }).dc, 23);
  a.throws(() => C.concentrationDc("damage", { spellLevel: 10 }));
  a.throws(() => C.concentrationCheckSpec({ dc: 0 }));
});
for (const key of K.CONDITION_KEYS)
  test("状态·" + key + " 开启、重复跳过、解除", async () => {
    const u = actor();
    a.equal(await K.setCondition(u, key), true);
    a.equal(await K.setCondition(u, key), false);
    await K.setCondition(u, key, false);
    a.equal(K.getCondition(u, key), false);
  });
test("权限·非所有者不可写状态或全防御", async () => {
  const u = actor();
  u.testUserPermission = () => false;
  await a.rejects(K.setCondition(u, "blind"), /权限/);
  await a.rejects(applyCommonAction(u, "defense"), /权限/);
});
for (const [i, def] of Object.values(S.SPELL_EFFECTS).entries()) {
  const sec = [
    60, 360, 360, 360, 21600, 360, 360, 360, 21600, 60, 360, 360, 360, 360, 360, 360, 360, 360, 36, 3600, 360,
    36, 360, 3600, 360,
  ][i];
  test("法术·" + def.name + " 别名、CL6时长" + sec + "秒与重施刷新", async () => {
    const u = actor();
    for (const name of [def.name, ...def.aliases])
      a.equal(S.findSpellEffect({ type: "spell", name })?.id, def.id);
    await S.applySpellEffect(u, def.id, { cl: 6 });
    game.time.worldTime += 2;
    await S.applySpellEffect(u, def.id, { cl: 6 });
    a.equal(u.items.length, 1);
    a.equal(E.effectDeadline(u.items[0]), 102 + sec);
    a.ok(E.effectIsActive(u.items[0], 101 + sec));
    a.ok(!E.effectIsActive(u.items[0], 102 + sec));
  });
}
test("法术·自身与群体去重", () => {
  a.deepEqual(S.spellTargetUuids("shield", actor(), [actor("b")]), ["a"]);
  a.deepEqual(S.spellTargetUuids("bless", actor(), [actor("b"), actor("b"), actor("c")]), ["b", "c"]);
});
for (const type of A.AREA_SAVE_TYPES)
  test("豁免·" + type + " 低于及等于DC", () => {
    const run = (rollTotal) => A.saveOutcome({ type, rollTotal, dc: 17 }).damage;
    a.equal(run(16), "full");
    a.equal(run(17), type.endsWith("half") ? "half" : type.endsWith("negates") ? "none" : "partial-manual");
  });
test("豁免·未知类型转人工、无伤害卡跳过", () => {
  a.equal(A.saveOutcome({ type: "bad" }).damage, "manual");
  a.equal(
    A.parseAttackCard({
      flags: {
        D35E: {
          template: "attack-roll.html",
          chatTemplateData: { dc: { dc: 16, type: "willhalf" }, attacks: [] },
        },
      },
    }),
    null,
  );
});
for (const [t, hits] of [
  ["circle", [0, 1, 2]],
  ["cone", [0]],
  ["ray", [0]],
])
  test("模板·" + t + " 边界和方向", () => {
    canvas.tokens.placeables = [
      [100, 0],
      [0, 100],
      [-100, 0],
      [150, 0],
    ].map(([x, y], id) => ({ id, center: { x, y } }));
    a.deepEqual(
      T.tokensWithinTemplate({ t, x: 0, y: 0, distance: 5, angle: 60, width: 5, direction: 0 }).map(
        (v) => v.id,
      ),
      hits,
    );
  });
test("模板·特殊动作和无模板法术跳过", () => {
  a.equal(T.isAreaSpell({ type: "spell", hasTemplate: true, system: { actionType: "special" } }), false);
  a.equal(T.isAreaSpell({ type: "spell" }), false);
});
for (const [name, has, start] of [
  ["精通擒抱", G.hasImprovedGrapple, G.startGrapple],
  ["精通绊摔", M.hasImprovedTrip, M.startTrip],
  ["精通卸除武器", M.hasImprovedDisarm, M.startDisarm],
  ["精通击破武器", M.hasImprovedSunder, M.startSunder],
])
  test("战技·" + name + " 识别及拒绝无目标", async () => {
    const u = actor();
    a.equal(has(u), false);
    u.items.push(feat(name));
    a.ok(has(u));
    await a.rejects(start(u, null), /目标/);
  });
test("擒抱·CMD优先和CMB回退", () => {
  const u = actor();
  u.system.attributes.cmb = { total: 6 };
  a.equal(G.grappleDcFromActor(u), 16);
  u.system.attributes.cmd = { total: 21 };
  a.equal(G.grappleDcFromActor(u), 21);
});
test("武器娴熟·轻武器敏代力、盾罚及伤害不变", () => {
  const u = actor();
  u.system.attributes.bab = { total: 1 };
  u.items.push(feat("武器娴熟"), {
    type: "equipment",
    system: { equipped: true, equipmentType: "shield", armor: { acp: 2 } },
  });
  u.items.get = () => null;
  const data = {
      item: { actionType: "mwak", ability: { attack: "str", damage: "str" } },
      abilities: { dex: { mod: 4 }, str: { mod: 1 } },
    },
    o = {};
  a.ok(W.applyWeaponFinesse({ type: "weapon", actor: u, system: { weaponSubtype: "light" } }, data, o));
  a.deepEqual(data.item.ability, { attack: "dex", damage: "str" });
  a.equal(o.extraParts[0].value, -2);
});
for (const ft of [30, 35])
  test("近程射击·" + ft + "尺攻击和伤害记忆", () => {
    const u = actor();
    u.items.push(feat("近程射击"));
    const t = tok(ft * 20);
    canvas.tokens.placeables = [tok(0, 0, u), t];
    game.user.targets.add(t);
    const item = { actor: u, id: "bow", type: "attack", system: { actionType: "rwak" } },
      o = {};
    a.equal(B.applyPointBlankShot(item, o), ft <= 30);
    game.user.targets.clear();
    const d = {};
    a.equal(B.applyPointBlankShotDamage(item, d), ft <= 30);
    if (ft === 30) {
      a.equal(o.extraParts[0].value, 1);
      a.deepEqual(d.extraParts, ["@critMult"]);
    }
  });
test("借机·战斗反射敏捷+3与原生已用次数", () => {
  const u = actor();
  u.items.push(feat("战斗反射"));
  game.combat = {
    id: "c",
    round: 1,
    combatants: [{ actor: u, flags: { D35E: { usedAaoCount: 2, aaoCount: 1 } } }],
  };
  a.equal(opportunityState(u).remaining, 2);
});
test("偷袭·对角线5/15尺、无目标待裁定", () => {
  a.equal(N.distance(tok(0), tok(100, 100)), 5);
  a.equal(N.distance(tok(0), tok(200, 200)), 15);
  a.ok(
    N.evaluateSneak({ actor: actor(), system: { actionType: "mwak" }, hasAttack: true, hasDamage: true })
      .pending,
  );
});
test("夹击·远程与泥怪排除", () => {
  const t = tok(0);
  t.actor.system.attributes.creatureType = "ooze";
  for (const actionType of ["mwak", "rwak"])
    a.equal(N.flank(tok(100), t, { system: { actionType } }).value, false);
});
test("预设·PL拒绝，GM新增、应用、删除", async () => {
  const u = actor(),
    p = { name: "测试", seconds: 12, changes: [["2", "ac", "ac", "dodge"]] };
  await a.rejects(P.savePreset("qa", p), /GM/);
  game.user.isGM = true;
  await P.savePreset("qa", p);
  await P.applyPreset(u, "qa");
  a.equal(E.effectDeadline(u.items[0]), 112);
  a.ok(await P.deletePreset("qa"));
  a.equal(P.getPreset("qa"), null);
});
test("加值·同类取高、闪避累加", () => {
  const row = (n, t) => [String(n), "ac", "ac", t];
  a.deepEqual(stackBonusRows([row(1, "armor"), row(3, "armor")]), [row(3, "armor")]);
  a.equal(stackBonusRows([row(1, "dodge"), row(2, "dodge")]).length, 2);
});
test("时间·剩余向上取整、过期归零与格式", () => {
  const t = D.timer(10, 61);
  a.equal(D.remaining(t, 70.5), 1);
  a.equal(D.remaining(t, 73), 0);
  a.equal(D.durationLabel(90061), "1天 1小时 1分钟 1秒");
  a.equal(D.timer(0, -1), null);
});
test("时间·原生Buff轮数和效果起始时间", () => {
  a.equal(
    D.nativeBuffSeconds({ system: { active: true, timeline: { enabled: true, total: 4, elapsed: 2 } } }),
    12,
  );
  a.equal(D.nativeEffectTimer({ duration: { startTime: 0, seconds: 8 } }).end, 8);
});
test("日历·合并去重、覆盖、非法格式和数量上限", () => {
  const e = { year: 1, month: 1, day: 1, title: "甲" };
  a.equal(I.combineEvents([e], [{ ...e }], false).length, 1);
  a.deepEqual(I.combineEvents([e], [], true), []);
  a.throws(() => I.readCalendarFile({}));
  a.throws(() => I.combineEvents(Array(5000).fill(e), [{ ...e, title: "乙" }], false));
});
