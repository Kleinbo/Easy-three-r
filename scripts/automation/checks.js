import { escapeHtml } from "../constants.js";

// D35E may supply numeric strings. Blank or missing totals are not zero rolls.
export function rollNumber(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && value.trim() ? Number(value) : NaN;
}

export function damageRollTotal(rolls) {
  if (!Array.isArray(rolls) || !rolls.length) return null;
  const total = rolls.reduce((sum, entry) => sum + rollNumber(entry?.roll?.total), 0);
  return Number.isFinite(total) ? total : null;
}

const numberOr = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

const integerAtLeastZero = (value, name) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new Error(`${name}必须是非负整数。`);
  }
  return number;
};

const spellLevelOf = value => {
  const level = integerAtLeastZero(value, "法术环级");
  if (level > 9) throw new Error("法术环级必须在 0 到 9 之间。");
  return level;
};

/**
 * 3.5 PHB / SRD Concentration DC table. Values not relevant to a scenario are
 * ignored, so callers may pass a single input object from the HUD dialog.
 */
export const CONCENTRATION_SCENARIOS = Object.freeze([
  {
    id: "defensive", name: "施法防御", formula: "15 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 15 + spellLevel
  },
  {
    id: "damage", name: "施法期间受伤", formula: "10 + 伤害 + 法术环级",
    uses: ["damage", "spellLevel"],
    dc: ({ damage, spellLevel }) => 10 + damage + spellLevel
  },
  {
    id: "continuous-damage", name: "持续伤害（每轮）", formula: "10 + 伤害的一半 + 法术环级",
    uses: ["damage", "spellLevel"],
    dc: ({ damage, spellLevel }) => 10 + Math.floor(damage / 2) + spellLevel
  },
  {
    id: "grappled", name: "被擒抱或压制", formula: "20 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 20 + spellLevel
  },
  {
    id: "vigorous-motion", name: "剧烈运动（颠簸）", formula: "10 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 10 + spellLevel
  },
  {
    id: "violent-motion", name: "剧烈运动（恶劣）", formula: "15 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 15 + spellLevel
  },
  {
    id: "strong-wind", name: "强风", formula: "10 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 10 + spellLevel
  },
  {
    id: "entangled", name: "被纠缠", formula: "15 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 15 + spellLevel
  },
  {
    id: "weather", name: "恶劣天气（雨、冰雹或雪）", formula: "5 + 法术环级",
    uses: ["spellLevel"],
    dc: ({ spellLevel }) => 5 + spellLevel
  },
  {
    id: "distracting-spell", name: "分心法术或效果", formula: "分心法术的豁免 DC",
    uses: ["saveDc"],
    dc: ({ saveDc }) => saveDc
  }
]);

export function getConcentrationScenario(scenarioId) {
  return CONCENTRATION_SCENARIOS.find(entry => entry.id === scenarioId) ?? null;
}

/**
 * Calculate a Concentration DC without rolling. `spellLevel` is clamped only
 * by validation: pass the level of the spell being cast; damage is the total
 * damage taken during the action, or the per-round damage for continuous damage.
 */
export function concentrationDc(scenarioId, values = {}) {
  const scenario = getConcentrationScenario(scenarioId);
  if (!scenario) throw new Error(`未知的专注检定场景：${scenarioId}`);
  const spellLevel = scenario.uses.includes("spellLevel") ? spellLevelOf(values.spellLevel ?? 0) : 0;
  const damage = scenario.uses.includes("damage") ? integerAtLeastZero(values.damage ?? 0, "伤害") : 0;
  const saveDc = scenario.uses.includes("saveDc") ? integerAtLeastZero(values.saveDc ?? 0, "分心法术豁免 DC") : 0;
  return scenario.dc({ spellLevel, damage, saveDc });
}

export function concentrationCheckSpec(spec = {}) {
  const explicit = spec.dc;
  const hasExplicit = explicit !== undefined && explicit !== null && explicit !== "";
  const scenario = getConcentrationScenario(spec.scenario);
  if (!hasExplicit && !scenario) throw new Error(`未知的专注检定场景：${spec.scenario ?? ""}`);
  const dc = hasExplicit
    ? integerAtLeastZero(explicit, "专注检定 DC")
    : concentrationDc(spec.scenario, spec);
  if (dc <= 0) throw new Error("专注检定 DC 必须大于 0。");
  return {
    dc,
    scenario: hasExplicit ? "direct" : scenario.id,
    scenarioName: hasExplicit ? "直接输入 DC" : scenario.name,
    formula: hasExplicit ? "直接输入" : scenario.formula
  };
}

/**
 * Use D35E's native Concentration skill roll. `options.target` becomes the DC
 * printed on the skill card; the native dialog still handles situational
 * modifiers and optional combat feats.
 */
export async function rollConcentration(actor, spec = {}) {
  if (!actor?.rollSkill) throw new Error("缺少角色，无法进行专注检定。");
  if (!actor.testUserPermission?.(game.user, "OWNER")) {
    throw new Error("需要该角色的所有者权限，才能进行专注检定。");
  }
  const check = concentrationCheckSpec(spec);
  const roll = await actor.rollSkill("coc", {
    target: check.dc,
    skipDialog: Boolean(spec.skipDialog),
    ...(spec.event ? { event: spec.event } : {})
  });
  return {
    ...check,
    roll,
    success: roll && Number.isFinite(Number(roll.total)) ? Number(roll.total) >= check.dc : null
  };
}

/**
 * Small HUD form for a Concentration DC. Returns null when cancelled.
 * Kept independent of the HUD class so macros can call it too.
 */
export function promptConcentration() {
  if (typeof Dialog === "undefined") throw new Error("当前环境不支持专注检定对话框。");
  const options = CONCENTRATION_SCENARIOS.map(scenario =>
    `<option value="${escapeHtml(scenario.id)}">${escapeHtml(scenario.name)}（${escapeHtml(scenario.formula)}）</option>`
  ).join("");
  const content = `
    <form class="easy-three-r-concentration-form">
      <div class="form-group"><label>场景</label><select name="scenario">${options}</select></div>
      <div class="form-group"><label>法术环级（0-9）</label><input name="spellLevel" type="number" min="0" max="9" step="1" value="0"></div>
      <div class="form-group"><label>本次伤害（持续伤害填每轮伤害）</label><input name="damage" type="number" min="0" step="1" value="0"></div>
      <div class="form-group"><label>分心法术豁免 DC</label><input name="saveDc" type="number" min="0" step="1" value="15"></div>
      <div class="form-group"><label>直接指定 DC（留空则按场景计算）</label><input name="dc" type="number" min="1" step="1" value=""></div>
      <p class="notes">只输入当前场景需要的数值；未用到的字段会被忽略。</p>
    </form>`;
  return new Promise(resolve => {
    let settled = false;
    const finish = value => { if (!settled) { settled = true; resolve(value); } };
    new Dialog({
      title: "3R 专注检定",
      content,
      buttons: {
        roll: {
          label: "计算 DC 并掷骰",
          callback: html => {
            const root = html?.nodeType === 1 ? html : html?.[0] ?? html;
            const value = name => root?.querySelector?.(`[name="${name}"]`)?.value;
            finish({
              scenario: value("scenario") || "defensive",
              spellLevel: numberOr(value("spellLevel"), 0),
              damage: numberOr(value("damage"), 0),
              saveDc: numberOr(value("saveDc"), 0),
              dc: value("dc") === "" ? null : numberOr(value("dc"), 0)
            });
          }
        },
        cancel: { label: "取消", callback: () => finish(null) }
      },
      default: "roll",
      close: () => finish(null)
    }).render(true);
  });
}

export const concentrationRuleHelpers = {
  scenarios: CONCENTRATION_SCENARIOS,
  getScenario: getConcentrationScenario,
  dc: concentrationDc,
  spec: concentrationCheckSpec,
  roll: rollConcentration,
  prompt: promptConcentration
};
