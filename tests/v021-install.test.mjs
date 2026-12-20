import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import { registerHooks } from "node:module";

const notes = [];

class Item35E {
  constructor(data = {}) {
    Object.assign(this, data);
    this.flags = data.flags ?? {};
  }
  get originalName() {
    return this.name;
  }
  getFlag(scope, key) {
    return this.flags?.[scope]?.[key];
  }
}

class ItemUse {
  constructor(item) {
    this.item = item;
  }
  async rollAttack(actor) {
    // This synchronous part mirrors D35E's rollAttack feat checks.
    this.compat = typeof globalThis.Babele !== "undefined"
      && actor.items.some(item => item.type === "feat"
        && item.getFlag("babele", "translated")
        && item.getFlag("babele", "originalName") === "Two-Weapon Fighting");
    await Promise.resolve();
    this.babeleAfter = typeof globalThis.Babele !== "undefined";
    return this.compat;
  }
  async use() {
    this.used = true;
  }
}

class ActorDamageHelper {
  static async applyDamage(...args) {
    const target = args[14];
    if (target) target.system.attributes.hp.value = 0;
    return "applied";
  }
}

globalThis.__featMocks = { Item35E, ItemUse, ActorDamageHelper };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes("/systems/D35E/")) {
      return {
        shortCircuit: true,
        url: "data:text/javascript,export const {Item35E,ItemUse,ActorDamageHelper}=globalThis.__featMocks"
      };
    }
    return next(specifier, context);
  }
});

globalThis.Hooks = { on() {} };
globalThis.ui = { notifications: { error() {}, warn() {} } };
globalThis.canvas = { tokens: { controlled: [] } };
globalThis.ChatMessage = {
  create: async data => {
    notes.push(data);
    return data;
  }
};

const attacker = {
  id: "attacker",
  name: "战士",
  uuid: "Actor.attacker",
  documentName: "Actor",
  testUserPermission: () => true,
  items: [
    new Item35E({ id: "cleave", type: "feat", name: "大顺势斩Great Cleave", system: {} }),
    new Item35E({ id: "twf", type: "feat", name: "双武器战斗Two-Weapon Fighting", system: {} }),
    new Item35E({ id: "sword", type: "attack", name: "长剑", system: { actionType: "mwak" } })
  ]
};
const target = {
  id: "target",
  name: "地精",
  uuid: "Actor.target",
  documentName: "Actor",
  system: { attributes: { hp: { value: 10 } } }
};

beforeEach(() => {
  notes.length = 0;
  target.system.attributes.hp.value = 10;
  globalThis.game = {
    time: { worldTime: 0 },
    combat: { id: "combat", round: 2 },
    user: { isGM: true, targets: new Set() },
    users: { filter: () => [] },
    actors: new Map([["attacker", attacker], ["target", target]])
  };
});

const { installFeatAutomation } = await import("../scripts/automation/feats.js");
await installFeatAutomation();

test("专长安装·中文专长原名供 D35E 原生攻击选项识别", () => {
  const powerAttack = new Item35E({ type: "feat", name: "猛力攻击Power Attack" });
  a.equal(powerAttack.originalName, "Power Attack");
  const normal = new Item35E({ type: "spell", name: "火球术Fireball" });
  a.equal(normal.originalName, "火球术Fireball");
});

test("专长安装·双武器战斗临时兼容标记只在本次掷攻击时生效", async () => {
  const use = new ItemUse(attacker.items[2]);
  const compat = await use.rollAttack(attacker);
  a.equal(compat, true);
  a.equal(use.babeleAfter, false);
  a.equal(typeof globalThis.Babele, "undefined");
});

test("专长安装·大顺势斩击倒目标后生成追加攻击按钮", async () => {
  const ev = {
    currentTarget: {
      closest: () => ({ dataset: { itemId: "sword" } })
    }
  };
  const result = await ActorDamageHelper.applyDamage(
    ev, null, null, null, null, null, null,
    12, 12, null, null, 0, 0, false, target, "attacker"
  );
  a.equal(result, "applied");
  a.equal(notes.length, 1);
  a.ok(notes[0].content.includes("顺势斩"));
  a.equal(notes[0].flags["easy-three-r"].cleavePrompt.weaponId, "sword");
  a.equal(notes[0].flags["easy-three-r"].cleavePrompt.targetName, "地精");
});
