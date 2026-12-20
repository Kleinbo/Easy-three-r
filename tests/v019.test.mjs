import { test, beforeEach } from "node:test";
import a from "node:assert/strict";
import {
  classAbilityKind,
  POLYMORPH_KINDS,
  polymorphRules,
  polymorphFormEligible,
  polymorphFormOptions,
  polymorphFormLabel,
  polymorphBuffTimelineData,
  buildPolymorphBuffData,
  applyPolymorphForm,
  clearPolymorphFormCache
} from "../scripts/automation/class-abilities.js";

function actor(overrides = {}) {
  return {
    id: "caster",
    name: "施法者",
    type: "character",
    system: {
      abilities: {},
      classes: { wizard: { level: 7 }, druid: { level: 8 } },
      details: { totalLevel: 7 },
      traits: { size: "med" },
      attributes: { creatureType: "humanoid" },
      spells: { spellbooks: { primary: { cl: { total: 7 } } } },
      ...overrides.system
    },
    items: []
  };
}

function item(type, name, id) {
  return { id, name, type, system: { spellbook: "primary", level: 4 }, actor: null };
}

function form(name, type, size, hd, id = name) {
  return {
    id,
    name,
    type: "npc",
    system: {
      traits: { size },
      attributes: { creatureType: type, hd: { total: hd } }
    }
  };
}

function feat(name, id) {
  return { id, name, type: "feat", system: {} };
}

beforeEach(() => {
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.game = { user: { targets: new Set() } };
  clearPolymorphFormCache();
});

test("第四批·变形物品识别", () => {
  a.equal(classAbilityKind(item("feat", "野性变身Wild Shape", "T9DoO0NLu23JDwrf")), "wild-shape");
  a.equal(classAbilityKind(item("feat", "野性变身（元素）Wild Shape (Elemental)", "Lh2JpPnPRugQWmoM")), "wild-shape-elemental");
  a.equal(classAbilityKind(item("spell", "变身术Alter Self", "q1oxGkhKHoXO1uBb")), "alter-self");
  a.equal(classAbilityKind(item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY")), "polymorph");
  a.equal(classAbilityKind(item("spell", "变形万物Polymorph Any Object", "v5FQGRbPWZkDzbbz")), "polymorph-any-object");
  a.equal(classAbilityKind(item("spell", "形体变化Shapechange", "uSof3dZWraRmkyX0")), "shapechange");
  a.equal(classAbilityKind(item("feat", "龙之变身Dragon Wild Shape", "JlREyxTIdHnCu5BU")), "wild-shape-dragon");
  a.equal(classAbilityKind(item("feat", "植物变身Plant Wild Shape", "iB80frLjSMoTcOp7")), "wild-shape-plant");
  a.equal(classAbilityKind(item("feat", "超微型变身Fine Wild Shape", "4982l5kt4fzgBgY7")), "wild-shape-fine");
  a.equal(classAbilityKind(item("feat", "强化元素变身Improved Elemental Wild Shape", "vJPpvASBVvN2tU5Z")), "wild-shape-elemental-improved");
  a.equal(classAbilityKind(item("spell", "龙类变形Draconic Polymorph", "y6054lYVkyUC5LAY")), "draconic-polymorph");
  a.equal(classAbilityKind(item("spell", "Polymorph", "random-polymorph")), "polymorph");
  a.equal(classAbilityKind(item("spell", "变形术（Polymorph）", "random-polymorph-cn")), "polymorph");
  a.equal(classAbilityKind(item("spell", "Polymorph Any Object", "random-pao")), "polymorph-any-object");
  a.equal(classAbilityKind(item("feat", "Wild Shape", "random-wild-shape")), "wild-shape");
  a.equal(classAbilityKind(item("feat", "Wild Shape (Elemental)", "random-elemental")), "wild-shape-elemental");
  a.deepEqual(POLYMORPH_KINDS, [
    "wild-shape", "wild-shape-elemental",
    "wild-shape-plant", "wild-shape-vermin", "wild-shape-dragon",
    "wild-shape-magical-beast", "wild-shape-elemental-improved",
    "wild-shape-diminutive", "wild-shape-fine", "wild-shape-gargantuan",
    "wild-shape-colossal", "alter-self", "polymorph", "draconic-polymorph",
    "polymorph-any-object", "shapechange"
  ]);
});

test("第四批·变形术/变身术/形体变化规则", () => {
  const caster = actor();
  const polymorph = polymorphRules(caster, item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY"));
  a.equal(polymorph.maxHd, 7);
  a.equal(polymorph.rounds, 70);
  a.equal(polymorph.buffType, "polymorph");
  a.ok(polymorph.excludedTypes.includes("undead"));

  const alter = polymorphRules(caster, item("spell", "变身术Alter Self", "q1oxGkhKHoXO1uBb"));
  a.equal(alter.maxHd, 5);
  a.equal(alter.rounds, 70);
  a.equal(alter.sizeDelta, 1);
  a.deepEqual(alter.allowedTypes, ["humanoid"]);
  a.equal(alter.buffType, "alter-self");

  const low = actor({ system: { details: { totalLevel: 3 }, classes: { wizard: { level: 3 } } } });
  const lowAlter = polymorphRules(low, item("spell", "变身术Alter Self", "q1oxGkhKHoXO1uBb"));
  a.equal(lowAlter.maxHd, 3);

  const shape = polymorphRules(caster, item("spell", "形体变化Shapechange", "uSof3dZWraRmkyX0"));
  a.equal(shape.maxHd, 7);
  a.equal(shape.rounds, 700);
  a.equal(shape.allowedTypes, null);
});

test("第四批·野性变身等级与体型/类型限制", () => {
  const druid = actor({ system: { details: { totalLevel: 8 }, classes: { druid: { level: 8 } } } });
  const wild = polymorphRules(druid, item("feat", "野性变身Wild Shape", "T9DoO0NLu23JDwrf"));
  a.equal(wild.available, true);
  a.equal(wild.maxHd, 8);
  a.equal(wild.minSize, "sm");
  a.equal(wild.maxSize, "lg");
  a.deepEqual(wild.allowedTypes, ["animal"]);
  a.equal(wild.rounds, 8 * 600);

  const high = actor({ system: { details: { totalLevel: 15 }, classes: { druid: { level: 15 } } } });
  const highRules = polymorphRules(high, item("feat", "野性变身Wild Shape", "T9DoO0NLu23JDwrf"));
  a.equal(highRules.minSize, "tiny");
  a.equal(highRules.maxSize, "huge");
  a.deepEqual(highRules.allowedTypes, ["animal", "plant"]);

  const lowElemental = polymorphRules(druid, item("feat", "野性变身（元素）", "Lh2JpPnPRugQWmoM"));
  a.equal(lowElemental.available, false);
  const elemental = actor({ system: { details: { totalLevel: 16 }, classes: { druid: { level: 16 } } } });
  const elementalRules = polymorphRules(elemental, item("feat", "野性变身（元素）", "Lh2JpPnPRugQWmoM"));
  a.equal(elementalRules.available, true);
  a.equal(elementalRules.maxSize, "lg");
  a.deepEqual(elementalRules.allowedTypes, ["elemental"]);
});

test("第四批·野性变身扩展专长：类型与体型", () => {
  const druid = actor({ system: { details: { totalLevel: 8 }, classes: { druid: { level: 8 } } } });
  druid.items = [
    feat("植物变身Plant Wild Shape", "iB80frLjSMoTcOp7"),
    feat("虫类变身Vermin Wild Shape", "EnPLo6lujqETskTC"),
    feat("龙之变身Dragon Wild Shape", "JlREyxTIdHnCu5BU"),
    feat("魔法兽变身Magical Beast Wild Shape", "hKDjJz047K2t22Zd"),
    feat("超微型变身Fine Wild Shape", "4982l5kt4fzgBgY7"),
    feat("超巨型变身Colossal Wild Shape", "fGisTlILTJvEy7nW")
  ];
  const wild = polymorphRules(druid, item("feat", "野性变身Wild Shape", "T9DoO0NLu23JDwrf"));
  a.deepEqual(wild.allowedTypes, ["animal", "plant", "vermin", "magicalBeast", "dragon"]);
  a.equal(wild.minSize, "fine");
  a.equal(wild.maxSize, "col");

  const dragonRules = polymorphRules(
    druid, item("feat", "龙之变身Dragon Wild Shape", "JlREyxTIdHnCu5BU")
  );
  a.equal(dragonRules.kind, "wild-shape-dragon");
  a.deepEqual(dragonRules.allowedTypes, ["dragon"]);
  a.equal(dragonRules.maxHd, 8);
  a.equal(dragonRules.rounds, 8 * 600);

  const fineRules = polymorphRules(
    druid, item("feat", "超微型变身Fine Wild Shape", "4982l5kt4fzgBgY7")
  );
  a.equal(fineRules.kind, "wild-shape-fine");
  a.equal(fineRules.minSize, "fine");
});

test("第四批·强化元素变身放开元素体型上限", () => {
  const druid = actor({
    system: { details: { totalLevel: 16 }, classes: { druid: { level: 16 } } }
  });
  const elemental = item("feat", "野性变身（元素）", "Lh2JpPnPRugQWmoM");
  const normal = polymorphRules(druid, elemental);
  a.equal(normal.maxSize, "lg");
  a.equal(normal.minSize, "sm");
  druid.items = [feat("强化元素变身Improved Elemental Wild Shape", "vJPpvASBVvN2tU5Z")];
  const improved = polymorphRules(druid, elemental);
  a.equal(improved.minSize, "tiny");
  a.equal(improved.maxSize, "huge");
  const direct = polymorphRules(
    druid, item("feat", "强化元素变身Improved Elemental Wild Shape", "vJPpvASBVvN2tU5Z")
  );
  a.equal(direct.kind, "wild-shape-elemental-improved");
  a.equal(direct.maxHd, 16);
});

test("第四批·龙类变形规则与属性加值", async () => {
  const caster = actor({ system: { details: { totalLevel: 13 }, classes: { wizard: { level: 13 } } } });
  const draconic = item("spell", "龙类变形Draconic Polymorph", "y6054lYVkyUC5LAY");
  const rules = polymorphRules(caster, draconic);
  a.equal(rules.kind, "draconic-polymorph");
  a.equal(rules.maxHd, 13);
  a.equal(rules.rounds, 130);
  a.equal(rules.buffType, "polymorph");
  a.ok(rules.excludedTypes.includes("undead"));

  const high = actor({ system: { details: { totalLevel: 25 }, classes: { wizard: { level: 25 } } } });
  a.equal(polymorphRules(high, draconic).maxHd, 20);

  const wolf = form("狼", "animal", "med", 2, "wolf");
  wolf.system.abilities = {
    str: { total: 16 }, dex: { total: 14 }, con: { total: 15 }
  };
  const built = await buildPolymorphBuffData(caster, draconic, wolf, {
    toPolymorphBuff: async () => ({
      name: "狼",
      system: {
        changes: [
          ["16", "ability", "str", "replace", 16],
          ["14", "ability", "dex", "replace", 14],
          ["15", "ability", "con", "replace", 15]
        ]
      }
    })
  });
  const changes = built.data.system.changes;
  a.deepEqual(changes.find(change => change[2] === "str").slice(0, 5), ["24", "ability", "str", "replace", 24]);
  a.equal(changes.find(change => change[2] === "dex")[4], 14);
  a.equal(changes.find(change => change[2] === "con")[4], 17);
});

test("第四批·变形万物持续时间", () => {
  const caster = actor({ system: { details: { totalLevel: 13 }, classes: { wizard: { level: 13 } } } });
  const pao = item("spell", "变形万物", "v5FQGRbPWZkDzbbz");
  const rules = polymorphRules(caster, pao);
  a.equal(rules.kind, "polymorph-any-object");
  a.equal(rules.maxHd, 13);
  a.equal(rules.rounds, 13 * 200);
  const builder = async source => ({ name: source.name, system: { buffType: "shapechange" } });
  return Promise.all([
    buildPolymorphBuffData(caster, pao, form("狼", "animal", "med", 2, "wolf"), { toPolymorphBuff: builder }),
    buildPolymorphBuffData(caster, pao, form("佣兵", "humanoid", "med", 2, "merc"), { toPolymorphBuff: builder })
  ]).then(([changed, sameType]) => {
    a.equal(changed.permanent, false);
    a.equal(changed.rounds, 13 * 200);
    a.equal(changed.data.system.timeline.enabled, true);
    a.equal(sameType.permanent, true);
    a.equal(sameType.data.system.timeline.enabled, false);
  });
});

test("第四批·形态筛选与排序", () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } }, traits: { size: "med" } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const rules = polymorphRules(caster, polymorph);
  const forms = [
    form("熊", "animal", "lg", 6),
    form("小妖精", "fey", "tiny", 4),
    form("骷髅", "undead", "med", 2),
    form("巨魔", "humanoid", "lg", 8),
    form("老鼠", "animal", "tiny", 1)
  ];
  a.equal(polymorphFormEligible(forms[0], rules), true);
  a.equal(polymorphFormEligible(forms[1], rules), true);
  a.equal(polymorphFormEligible(forms[2], rules), false);
  a.equal(polymorphFormEligible(forms[3], rules), false);

  const alterRules = polymorphRules(caster, item("spell", "变身术Alter Self", "q1oxGkhKHoXO1uBb"));
  const men = [
    form("人类", "humanoid", "med", 1),
    form("食人魔", "humanoid", "lg", 4),
    form("巨魔", "humanoid", "huge", 8)
  ];
  a.equal(polymorphFormEligible(men[0], alterRules), true);
  a.equal(polymorphFormEligible(men[1], alterRules), true);
  a.equal(polymorphFormEligible(men[2], alterRules), false);
});

test("第四批·图鉴优先读取轻量索引而非完整文档", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  let getDocumentsCalls = 0;
  let indexOptions = null;
  const pack = {
    documentName: "Actor",
    metadata: { id: "D35E.bestiary", type: "Actor" },
    async getIndex(options) {
      indexOptions = options;
      return new Map([["bear", {
        _id: "bear",
        name: "熊",
        type: "npc",
        system: {
          traits: { size: "lg" },
          attributes: { creatureType: "animal", hd: { total: 6 } },
          details: {}
        }
      }]]);
    },
    async getDocuments() {
      getDocumentsCalls++;
      return [];
    }
  };
  globalThis.game.packs = [pack];
  const options = await polymorphFormOptions(caster, polymorph);
  a.equal(getDocumentsCalls, 0);
  a.ok(Array.isArray(indexOptions.fields));
  a.ok(indexOptions.fields.includes("system.attributes.hd.total"));
  a.equal(options.length, 1);
  a.equal(options[0].id, "bear");
  a.equal(options[0].label, "熊 [动物，大型，6 HD]");
  a.equal(options[0].actor.indexed, true);
});

test("第四批·选中形态后才加载完整 Actor 文档", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const sourceData = {
    id: "bear",
    name: "熊",
    type: "npc",
    system: {
      traits: { size: "lg" },
      attributes: { creatureType: "animal", hd: { total: 6 } }
    }
  };
  let loadedId = null;
  const doc = {
    ...sourceData,
    toObject() { return { ...sourceData }; }
  };
  const descriptor = {
    id: "bear",
    name: "熊",
    type: "npc",
    system: sourceData.system,
    indexed: true,
    pack: {
      async getDocument(id) {
        loadedId = id;
        return doc;
      }
    }
  };
  let received = null;
  const built = await buildPolymorphBuffData(caster, polymorph, descriptor, {
    toPolymorphBuff: async source => {
      received = source;
      return {
        name: source.name,
        system: { buffType: "shapechange", shapechange: {} }
      };
    }
  });
  a.equal(loadedId, "bear");
  a.equal(received, doc);
  a.ok(typeof received.toObject === "function");
  a.equal(built.data.name, "熊");
  a.deepEqual(built.data.system.shapechange.source, sourceData);
});

test("第四批·变身术补上速度与天生护甲，且不改属性值", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const alter = item("spell", "变身术Alter Self", "q1oxGkhKHoXO1uBb");
  const lizard = form("蜥蜴人", "humanoid", "med", 3, "lizard");
  lizard.system.attributes.speed = {
    land: { total: 30 },
    climb: { total: 15 },
    fly: { total: 0 }
  };
  lizard.system.attributes.naturalACTotal = 7;
  const built = await buildPolymorphBuffData(caster, alter, lizard, {
    toPolymorphBuff: async () => ({ name: "蜥蜴人", system: { changes: [] } })
  });
  const changes = built.data.system.changes;
  a.ok(changes.some(change =>
    change[1] === "speed" && change[2] === "landSpeed" && change[3] === "replace" && change[4] === 30));
  a.ok(changes.some(change =>
    change[1] === "speed" && change[2] === "climbSpeed" && change[3] === "replace" && change[4] === 15));
  const nac = changes.find(change => change[1] === "ac" && change[2] === "nac");
  a.ok(nac);
  a.equal(nac[3], "base");
  a.equal(nac[4], 5);
  a.equal(changes.some(change => change[1] === "ability"), false);
});

test("第四批·变形激活动作修复无效头像地址", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const sourceData = form("熊", "animal", "lg", 6, "bear");
  sourceData.system.tokenImg = "";
  sourceData.img = "systems/D35E/icons/creatures/bear.webp";
  const bear = {
    ...sourceData,
    toObject() { return JSON.parse(JSON.stringify(sourceData)); }
  };
  const data = (await buildPolymorphBuffData(caster, polymorph, bear, {
    toPolymorphBuff: async source => ({
      name: source.name,
      system: {
        changes: [],
        shapechange: {
          source: source.toObject(false),
          type: "polymorph"
        },
        activateActions: [
          { action: `Update set data.shapechangeImg to ${source.system.tokenImg} on self` }
        ],
        deactivateActions: [
          { action: "Update set data.shapechangeImg to icons/svg/mystery-man.svg on self" }
        ]
      }
    })
  })).data;
  a.equal(
    data.system.activateActions[0].action,
    "Update set data.shapechangeImg to systems/D35E/icons/creatures/bear.webp on self"
  );
  a.equal(
    data.system.deactivateActions[0].action,
    "Update set data.shapechangeImg to icons/svg/mystery-man.svg on self"
  );
  a.equal(data.system.shapechange.source.system.tokenImg, "systems/D35E/icons/creatures/bear.webp");
});

test("第四批·变形保留合法的形态头像地址", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const sourceData = form("熊", "animal", "lg", 6, "bear");
  sourceData.system.tokenImg = "systems/D35E/icons/creatures/bear.png";
  const bear = {
    ...sourceData,
    toObject() { return JSON.parse(JSON.stringify(sourceData)); }
  };
  const data = (await buildPolymorphBuffData(caster, polymorph, bear, {
    toPolymorphBuff: async source => ({
      name: source.name,
      system: {
        changes: [],
        shapechange: { source: source.toObject(false), type: "polymorph" },
        activateActions: [
          { action: `Update set data.shapechangeImg to ${source.system.tokenImg} on self` }
        ]
      }
    })
  })).data;
  a.equal(
    data.system.activateActions[0].action,
    "Update set data.shapechangeImg to systems/D35E/icons/creatures/bear.png on self"
  );
  a.equal(data.system.shapechange.source.system.tokenImg, "systems/D35E/icons/creatures/bear.png");
});

test("第四批·变形头像动作在浏览器中写为绝对 URL", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const sourceData = form("熊", "animal", "lg", 6, "bear");
  sourceData.system.tokenImg = "";
  sourceData.img = "systems/D35E/icons/creatures/bear.webp";
  const bear = {
    ...sourceData,
    toObject() { return JSON.parse(JSON.stringify(sourceData)); }
  };
  const previous = globalThis.document;
  globalThis.document = { baseURI: "https://foundry.example/" };
  try {
    const data = (await buildPolymorphBuffData(caster, polymorph, bear, {
      toPolymorphBuff: async source => ({
        name: source.name,
        system: {
          changes: [],
          shapechange: { source: source.toObject(false), type: "polymorph" },
          activateActions: [
            { action: `Update set data.shapechangeImg to ${source.system.tokenImg} on self` }
          ],
          deactivateActions: [
            { action: "Update set data.shapechangeImg to icons/svg/mystery-man.svg on self" }
          ]
        }
      })
    })).data;
    a.equal(
      data.system.activateActions[0].action,
      "Update set data.shapechangeImg to https://foundry.example/systems/D35E/icons/creatures/bear.webp on self"
    );
    a.equal(
      data.system.deactivateActions[0].action,
      "Update set data.shapechangeImg to https://foundry.example/icons/svg/mystery-man.svg on self"
    );
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("第四批·应用变形前修复目标角色残留的非法头像", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  caster.system.shapechangeImg = "";
  caster.system.tokenImg = "broken-token";
  caster.prototypeToken = { texture: { src: "systems/D35E/icons/creatures/bear.png" } };
  let repaired = null;
  caster.update = async patch => {
    repaired = patch;
    for (const [key, value] of Object.entries(patch)) {
      const field = key.split(".").pop();
      caster.system[field] = value;
    }
  };
  caster.items = [];
  caster.deleteEmbeddedDocuments = async () => {};
  caster.createEmbeddedDocuments = async (type, docs) => [
    { id: "new-buff", ...docs[0], async update() {} }
  ];
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const bear = form("熊", "animal", "lg", 6, "bear");
  const result = await applyPolymorphForm(caster, polymorph, bear, {
    toPolymorphBuff: async source => ({
      name: source.name,
      system: { buffType: "shapechange", shapechange: { source } }
    })
  });
  a.ok(result.buff);
  a.equal(repaired["system.shapechangeImg"], "systems/D35E/icons/creatures/bear.png");
  a.equal(repaired["system.tokenImg"], "systems/D35E/icons/creatures/bear.png");
  a.equal(caster.system.shapechangeImg, "systems/D35E/icons/creatures/bear.png");
});

test("第四批·默认变形入口拒绝非 Actor 文档", async () => {
  const caster = actor({
    system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } }
  });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  await a.rejects(
    buildPolymorphBuffData(caster, polymorph, form("熊", "animal", "lg", 6, "bear")),
    /完整的 Actor 文档/
  );
});

test("第四批·形态条目生成与标签", async () => {
  const caster = actor({ system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } } });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const forms = [
    form("熊", "animal", "lg", 6, "bear"),
    form("老鼠", "animal", "tiny", 1, "rat"),
    form("施法者", "humanoid", "med", 7, "caster"),
    form("骷髅", "undead", "med", 2, "skeleton")
  ];
  const options = await polymorphFormOptions(caster, polymorph, { forms });
  a.deepEqual(options.map(option => option.name), ["老鼠", "熊"]);
  a.ok(options[0].label.includes("老鼠"));
  a.ok(options[0].label.includes("1 HD"));
  a.equal(polymorphFormLabel(form("狼", "animal", "med", 2)), "狼 [动物，中型，2 HD]");
});

test("第四批·timeline 与 buff 创建", async () => {
  a.deepEqual(polymorphBuffTimelineData(30), {
    enabled: true, total: 30, elapsed: 0, formula: "", deleteOnExpiry: true, tickOnEnd: true
  });
  a.equal(polymorphBuffTimelineData(0, true).enabled, false);

  const caster = actor({ system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } } });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const bear = form("熊", "animal", "lg", 6, "bear");
  const data = (await buildPolymorphBuffData(caster, polymorph, bear, {
    toPolymorphBuff: async (source, type) => ({
      name: source.name,
      img: source.img,
      system: { buffType: "shapechange", shapechange: { source, type }, active: false }
    })
  })).data;
  a.equal(data.name, "熊");
  a.equal(data.system.active, false);
  a.equal(data.system.shapechange.type, "polymorph");
  a.equal(data.system.shapechange.sourceSpell, "变形术Polymorph");
  a.deepEqual(data.system.timeline, {
    enabled: true, total: 70, elapsed: 0, formula: "", deleteOnExpiry: true, tickOnEnd: true
  });
});

test("第四批·应用变形替换旧形态并激活", async () => {
  const caster = actor({ system: { details: { totalLevel: 7 }, classes: { wizard: { level: 7 } } } });
  const polymorph = item("spell", "变形术Polymorph", "b6tshkluJWhKRFrY");
  const bear = form("熊", "animal", "lg", 6, "bear");
  const deleted = [];
  const created = [];
  let buffUpdate = null;
  caster.items = [{ id: "old-buff", system: { buffType: "shapechange" } }, { id: "sword", system: {} }];
  caster.deleteEmbeddedDocuments = async (type, ids) => { deleted.push([type, ids]); };
  caster.createEmbeddedDocuments = async (type, docs) => {
    const buff = { id: "new-buff", ...docs[0], async update(patch) { buffUpdate = patch; } };
    created.push(buff);
    return [buff];
  };
  const result = await applyPolymorphForm(caster, polymorph, bear, {
    toPolymorphBuff: async source => ({
      name: source.name,
      system: { buffType: "shapechange", shapechange: { source }, active: false }
    })
  });
  a.deepEqual(deleted, [["Item", ["old-buff"]]]);
  a.equal(created.length, 1);
  a.equal(result.buff.id, "new-buff");
  a.equal(result.permanent, false);
  a.equal(result.rounds, 70);
  a.deepEqual(buffUpdate, { "system.active": true });
});
