import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import {
  classAbilityKind, smiteTargetEligible, smiteAttackBonus, smiteDamageBonus,
  hasEvasion, hasImprovedEvasion, wearsRestrictiveArmor, applyEvasionOutcome,
  rageDuration, healingPool, wildEmpathyBonus, bardicKnowledgeBonus,
  darkKnowledgeBonus, deathAttackDc, quiveringPalmDc, applyHealing,
  evaluateFormula, smiteRollContext, smiteAttackParts, smiteDamageParts
} from "../scripts/automation/class-abilities.js";
import { saveOutcome } from "../scripts/automation/area-damage.js";

function feat(name, system = {}, extra = {}) {
  return { type: "feat", name, system, ...extra };
}

function actor(overrides = {}) {
  return {
    name: "测试角色",
    system: {
      abilities: {
        str: { value: 10, mod: 0 },
        con: { value: 14, mod: 2 },
        int: { value: 14, mod: 2 },
        wis: { value: 12, mod: 1 },
        cha: { value: 16, mod: 3 }
      },
      classes: {
        paladin: { level: 6 },
        blackguard: { level: 5 },
        barbarian: { level: 6 },
        monk: { level: 8 },
        assassin: { level: 5 },
        bard: { level: 6 },
        archivist: { level: 4 },
        ranger: { level: 3 },
        druid: { level: 2 }
      },
      skills: {
        han: { rank: 5 },
        khi: { rank: 5 }
      },
      attributes: {
        hp: { value: 10, max: 30, nonlethal: 4 },
        conditions: {}
      },
      details: { alignmentAxes: { goodEvil: "e" } }
    },
    items: [],
    ...overrides
  };
}

beforeEach(() => {
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.Hooks = { on() {} };
});

test("职业能力·识别中英文条目与忽略非专长", () => {
  a.equal(classAbilityKind(feat("狂暴Rage")), "rage");
  a.equal(classAbilityKind(feat("Rage", {}, { originalName: "Rage" })), "rage");
  a.equal(classAbilityKind(feat("反射闪避Evasion")), "evasion");
  a.equal(classAbilityKind(feat("精通反射闪避Improved Evasion")), "improved-evasion");
  a.equal(classAbilityKind(feat("圣疗Lay on Hands")), "lay-on-hands");
  a.equal(classAbilityKind(feat("黑暗学识Dark Knowledge")), "dark-knowledge");
  a.equal(classAbilityKind(feat("破邪斩Smite Evil")), "smite-evil");
  a.equal(classAbilityKind(feat("破善斩Smite Good")), "smite-good");
  a.equal(classAbilityKind({ type: "spell", name: "Rage" }), null);
  a.equal(classAbilityKind(null), null);
  a.equal(classAbilityKind(feat("普通专长")), null);
});

test("职业能力·破邪斩与破善斩阵营判定", () => {
  const evil = actor();
  const good = actor({ system: { ...actor().system, details: { alignmentAxes: { goodEvil: "g" } } } });
  const neutral = actor({ system: { ...actor().system, details: { alignmentAxes: { goodEvil: "n" } } } });
  const unknown = actor({ system: { ...actor().system, details: {} } });
  a.equal(smiteTargetEligible(feat("破邪斩Smite Evil"), evil), true);
  a.equal(smiteTargetEligible(feat("破邪斩Smite Evil"), good), false);
  a.equal(smiteTargetEligible(feat("破邪斩Smite Evil"), neutral), false);
  a.equal(smiteTargetEligible(feat("破邪斩Smite Evil"), unknown), true);
  a.equal(smiteTargetEligible(feat("破善斩Smite Good"), good), true);
  a.equal(smiteTargetEligible(feat("破善斩Smite Good"), evil), false);
  a.equal(smiteTargetEligible(feat("圣疗Lay on Hands"), evil), false);
});

test("职业能力·破邪/破善斩攻击与伤害加值", () => {
  a.equal(smiteAttackBonus(actor()), 3);
  a.equal(smiteDamageBonus(actor(), "smite-evil"), 6);
  a.equal(smiteDamageBonus(actor(), "smite-good"), 5);

  const chat = {
    item: { actor: actor(), name: "破邪斩Smite Evil" },
    rollData: { threeRSmite: { active: true, kind: "smite-evil", source: "破邪斩" } }
  };
  const attack = smiteAttackParts(chat, { extraParts: [] });
  a.deepEqual(attack.extraParts, [{ part: "3", value: 3, source: "破邪斩" }]);
  const damage = { extraParts: [] };
  smiteDamageParts(chat, damage);
  a.deepEqual(damage.extraParts, [["6", "无类型", "damage-untyped", "破邪斩"]]);
});

test("职业能力·破邪斩目标筛选上下文", () => {
  const caster = actor();
  const evilToken = { id: "e", actor: actor() };
  const goodToken = { id: "g", actor: actor({ system: { ...actor().system, details: { alignmentAxes: { goodEvil: "g" } } } }) };
  globalThis.canvas = { tokens: { get: id => ({ e: evilToken, g: goodToken })[id] } };
  globalThis.game = { user: { targets: new Set([goodToken]) } };
  const item = feat("破邪斩Smite Evil");
  const bad = smiteRollContext(item, caster, null);
  a.equal(bad.active, false);
  globalThis.game.user.targets = new Set([evilToken]);
  const good = smiteRollContext(item, caster, null);
  a.equal(good.active, true);
  a.equal(good.kind, "smite-evil");
});

test("职业能力·反射闪避与精通反射闪避判定", () => {
  const base = actor();
  const evasionActor = actor({ items: [feat("反射闪避Evasion")] });
  const improvedActor = actor({ items: [feat("精通反射闪避Improved Evasion")] });
  const armoredActor = actor({
    items: [feat("反射闪避Evasion"), {
      type: "equipment",
      system: { equipmentType: "armor", equipmentSubtype: "heavy" }
    }]
  });
  const success = saveOutcome({ type: "reflexhalf", rollTotal: 20, dc: 15 });
  const fail = saveOutcome({ type: "reflexhalf", rollTotal: 5, dc: 15 });

  a.equal(hasEvasion(base), false);
  a.equal(hasEvasion(evasionActor), true);
  a.equal(hasImprovedEvasion(improvedActor), true);
  a.equal(wearsRestrictiveArmor(armoredActor), true);

  a.equal(applyEvasionOutcome(base, success, "reflexhalf").damage, "half");
  a.equal(applyEvasionOutcome(evasionActor, success, "reflexhalf").damage, "none");
  a.equal(applyEvasionOutcome(evasionActor, fail, "reflexhalf").damage, "full");
  a.equal(applyEvasionOutcome(improvedActor, success, "reflexhalf").damage, "none");
  a.equal(applyEvasionOutcome(improvedActor, fail, "reflexhalf").damage, "half");
  a.equal(applyEvasionOutcome(armoredActor, success, "reflexhalf").damage, "half");
  const negates = saveOutcome({ type: "reflexnegates", rollTotal: 20, dc: 15 });
  a.equal(applyEvasionOutcome(evasionActor, negates, "reflexnegates").damage, "none");
  a.equal(applyEvasionOutcome(evasionActor, success, "willhalf").damage, "half");
});

test("职业能力·狂暴持续轮数与治疗池", () => {
  a.equal(rageDuration(actor()), 7); // 3 + (2 + 2)
  const lay = feat("圣疗Lay on Hands", { uses: { value: 0, max: 0 } });
  a.equal(healingPool(lay, actor()), 18); // paladin 6 * cha 3
  const layWithPool = feat("圣疗Lay on Hands", { uses: { value: 7, max: 18 } });
  a.equal(healingPool(layWithPool, actor()), 7);
  const wholeness = feat("混元体Wholeness of Body", { uses: { value: 0, max: 0 } });
  a.equal(healingPool(wholeness, actor()), 16); // 2 * monk 8
});

test("职业能力·技能检定加值与豁免 DC", () => {
  a.equal(wildEmpathyBonus(actor()), 3 + 3 + 2); // ranger 3 + cha 3 + synergy 2
  const noRanger = actor({ system: { ...actor().system, classes: { ...actor().system.classes, ranger: { level: 0 } } } });
  a.equal(wildEmpathyBonus(noRanger), 2 + 3 + 2);
  a.equal(bardicKnowledgeBonus(actor()), 6 + 2 + 2); // bard 6 + int 2 + synergy 2
  a.equal(darkKnowledgeBonus(actor()), 4 + 2);
  a.equal(deathAttackDc(actor()), 10 + 5 + 2);
  a.equal(quiveringPalmDc(actor()), 10 + 4 + 1);
});

test("职业能力·应用治疗不越过生命上限", async () => {
  const target = actor();
  let updates;
  target.update = async data => { updates = data; };
  const healed = await applyHealing(target, 100);
  a.equal(healed, 20);
  a.equal(updates["system.attributes.hp.value"], 30);
  a.equal(updates["system.attributes.hp.nonlethal"], 0);
});

test("职业能力·公式求值使用原生 Roll", async () => {
  class RollStub {
    constructor(formula, data) { this.formula = formula; this.data = data; }
    evaluateSync() { return { total: 12 }; }
  }
  globalThis.Roll = RollStub;
  a.equal(await evaluateFormula("1d20 + 2", {}), 12);
  a.equal(await evaluateFormula("", {}), 0);
});

test("职业能力·公式含骰子时优先异步求值", async () => {
  class RollStub {
    constructor(formula, data) { this.formula = formula; this.data = data; }
    async evaluate() { return { total: 17 }; }
    evaluateSync() { throw new Error("This Roll contains terms that cannot be synchronously evaluated."); }
  }
  globalThis.Roll = RollStub;
  a.equal(await evaluateFormula("1d20", {}), 17);
});
