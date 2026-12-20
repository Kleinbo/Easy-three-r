import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import {
  canonicalFeatName,
  extractEnglishFeatName,
  hasFeat,
  hasPowerAttack,
  hasCombatExpertise,
  hasCleave,
  hasGreatCleave,
  hasBlindFight,
  hasImprovedBullRush,
  hasImprovedOverrun,
  hasRapidShot,
  hasManyshot,
  hasGreaterManyshot,
  hasTwoWeaponFighting
} from "../scripts/automation/feats.js";

function feat(name, { system = {}, flags = {} } = {}) {
  return {
    type: "feat",
    name,
    system,
    flags,
    getFlag(scope, key) {
      return this.flags?.[scope]?.[key];
    }
  };
}

function actor(items) {
  return { items, getRollData: () => ({}) };
}

beforeEach(() => {
  globalThis.game = { time: { worldTime: 0 } };
});

test("专长·从汉化合集中提取英文原名", () => {
  a.equal(extractEnglishFeatName("猛力攻击Power Attack"), "Power Attack");
  a.equal(extractEnglishFeatName("专攻武器 (未选择)Weapon Focus"), "Weapon Focus");
  a.equal(extractEnglishFeatName("技能专攻 (Not Set)Skill Focus"), "Skill Focus");
  a.equal(extractEnglishFeatName("灵能身躯 Psionic Body"), "Psionic Body");
  a.equal(extractEnglishFeatName("能量替代(未选择能量类型)"), "");
  a.equal(canonicalFeatName(feat("猛力攻击Power Attack")), "Power Attack");
  a.equal(canonicalFeatName(feat("Zone of Animation")), "Zone of Animation");
  a.equal(canonicalFeatName({ type: "spell", name: "火球术Fireball" }), "");
  a.equal(canonicalFeatName(feat("猛力攻击")), "");
});

test("专长·猛力攻击与寓守于攻识别", () => {
  a.equal(hasPowerAttack(actor([feat("猛力攻击Power Attack")])), true);
  a.equal(hasPowerAttack(actor([feat("猛力攻击")])), true);
  a.equal(hasPowerAttack(actor([feat("闪避Dodge")])), false);
  a.equal(hasCombatExpertise(actor([feat("寓守于攻Combat Expertise")])), true);
});

test("专长·引用已禁用或未满足先决条件的专长不生效", () => {
  globalThis.foundry = { utils: { deepClone: value => structuredClone(value) } };
  const disabled = feat("猛力攻击Power Attack", {
    flags: { "easy-three-r": { unselected: true } }
  });
  a.equal(hasPowerAttack(actor([disabled])), false);
  const unmet = feat("猛力攻击Power Attack");
  unmet.hasUnmetRequirements = () => ["力量 13"];
  a.equal(hasPowerAttack(actor([unmet])), false);
});

test("专长·顺势斩、盲斗、闯越与远程专长识别", () => {
  a.equal(hasCleave(actor([feat("顺势斩Cleave")])), true);
  a.equal(hasGreatCleave(actor([feat("顺势斩Cleave")])), false);
  a.equal(hasGreatCleave(actor([feat("大顺势斩Great Cleave")])), true);
  a.equal(hasBlindFight(actor([feat("盲斗Blind-Fight")])), true);
  a.equal(hasImprovedBullRush(actor([feat("精通冲撞Improved Bull Rush")])), true);
  a.equal(hasImprovedOverrun(actor([feat("精通闯越Improved Overrun")])), true);
  a.equal(hasRapidShot(actor([feat("快速射击Rapid Shot")])), true);
  a.equal(hasManyshot(actor([feat("多重射击Manyshot")])), true);
  a.equal(hasGreaterManyshot(actor([feat("高等多重射击Greater Manyshot")])), true);
  a.equal(hasTwoWeaponFighting(actor([feat("双武器战斗Two-Weapon Fighting")])), true);
  a.equal(hasFeat(actor([feat("闪避Dodge")]), [/^dodge$/i]), true);
});
