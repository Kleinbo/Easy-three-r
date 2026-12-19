import { test } from "node:test";
import assert from "node:assert/strict";
import { installAreaDamageAutomation } from "../scripts/automation/area-damage.js";

test("范围伤害·无模板的单体非范围卡不应触发自动豁免", async () => {
  let onMessage,
    rolls = 0;
  globalThis.Hooks = {
    on(name, fn) {
      if (name === "createChatMessage") onMessage = fn;
    },
  };
  globalThis.game = {
    user: { id: "gm", isGM: true },
    users: { activeGM: { id: "gm" } },
    i18n: { localize: (t) => t },
  };
  globalThis.ChatMessage = { create: async () => {} };
  const actor = {
    name: "target",
    uuid: "a",
    testUserPermission: () => true,
    async rollSavingThrow() {
      rolls++;
      return { total: 18 };
    },
  };
  globalThis.canvas = { tokens: { placeables: [{ id: "t", actor }] } };
  installAreaDamageAutomation();
  const chatTemplateData = {
    measureId: "",
    item: { type: "attack", name: "single", hasTemplate: false },
    targets: [{ id: "t" }],
    dc: { type: "willnegates", dc: 12 },
    attacks: [{ cards: [{ action: "applyDamage" }] }],
  };
  onMessage({ id: "single", flags: { D35E: { template: "attack-roll.html", chatTemplateData } } });
  await new Promise((r) => setImmediate(r));
  assert.equal(rolls, 0);
});
import { parseAttackCard } from "../scripts/automation/area-damage.js";
for (const [mid, hid, targets, ok] of [
  ["native", "", 1, true],
  ["", "hud", 1, true],
  ["", "hud", 0, false],
  [" ", "", 1, false],
])
  test("范围卡·" + JSON.stringify([mid, hid, targets]), () => {
    const data = {
      measureId: mid,
      targets: Array(targets).fill({ id: "t" }),
      dc: { dc: 15, type: "reflexhalf" },
      attacks: [{ cards: [{ action: "applyDamage" }] }],
    };
    assert.equal(
      Boolean(
        parseAttackCard({
          flags: {
            D35E: { template: "attack-roll.html", chatTemplateData: data },
            "easy-three-r": { areaTemplateId: hid },
          },
        }),
      ),
      ok,
    );
  });
