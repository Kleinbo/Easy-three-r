import { delegation, requestSource, approve } from "./delegation.js";
import { escapeHtml, MODULE_ID, ROUND_SECONDS } from "../constants.js";
import { timedBuffData, replaceTimedBuff } from "./effects.js";
import { isAreaBuffSpell, selectAreaBuffTargets } from "./area-buffs.js";

const normalizeName = value => String(value ?? "").trim().toLowerCase()
  .normalize("NFKD").replace(/\([^)]*\)|（[^）]*）/g, "")
  .replace(/[\s\-_'’.·:：()（）【】\[\]]/g, "");

const minutes = cl => 60 * cl;
const tensOfMinutes = cl => 600 * cl;
const hours = cl => 3600 * cl;
const rounds = cl => ROUND_SECONDS * cl;
const fixed = seconds => () => seconds;

/**
 * 3.5 SRD spells with straightforward numeric effects. Everything is applied
 * as a D35E temporary buff with a shared Easy 3R key so recasting refreshes
 * the same effect instead of stacking it. Conditional parts are listed in
 * `note` and are left to the GM.
 */
export const SPELL_EFFECTS = Object.freeze([
  {
    id: "resistance", name: "提升抗力", aliases: ["Resistance", "提升抗力", "抗性"],
    target: "target", duration: fixed(60),
    changes: [["1", "savingThrows", "allSavingThrows", "resistance"]]
  },
  {
    id: "bless", name: "祝福术", aliases: ["Bless", "祝福术", "祝福"],
    target: "targets", duration: minutes,
    changes: [
      ["1", "attack", "attack", "morale"]
    ],
    note: "仅用于盟友。对抗恐惧的豁免另加 +1 士气加值，由 DM 核对。"
  },
  {
    id: "bane", name: "灾祸术", aliases: ["Bane", "灾祸术"],
    target: "targets", duration: minutes,
    changes: [
      ["-1", "attack", "attack", "penalty"]
    ],
    note: "仅用于受影响的敌人。对抗恐惧的豁免另减 1，由 DM 核对。"
  },
  {
    id: "shield", name: "护盾术", aliases: ["Shield", "护盾术"],
    target: "self", duration: minutes,
    changes: [["4", "ac", "sac", "base"]]
  },
  {
    id: "mage-armor", name: "法师护甲", aliases: ["Mage Armor", "法师护甲"],
    target: "target", duration: hours,
    changes: [["4", "ac", "aac", "base"]],
    note: "3.5规则下无法术失败率；此效果仅记录护甲加值，不改变装备判定。"
  },
  {
    id: "protection-from-evil", name: "防护邪恶", aliases: ["Protection from Evil", "防护邪恶"],
    target: "target", duration: minutes,
    changes: [
      ["2", "ac", "ac", "deflection"],
      ["2", "savingThrows", "allSavingThrows", "resistance"]
    ],
    note: "此处按固定+2偏斜AC与+2抗力豁免记录；仅对邪恶生物生效、心灵控制与召唤封锁由DM核对。"
  },
  {
    id: "shield-of-faith", name: "虔诚护盾", aliases: ["Shield of Faith", "虔诚护盾"],
    target: "target", duration: minutes,
    changes: cl => [[String(Math.min(5, 2 + Math.floor(cl / 6))), "ac", "ac", "deflection"]]
  },
  {
    id: "magic-weapon", name: "魔化武器", aliases: ["Magic Weapon", "魔化武器", "魔法武器"],
    target: "target", duration: minutes,
    changes: [
      ["1", "attack", "attack", "enh"],
      ["1", "damage", "wdamage", "enh"]
    ],
    note: "加值作用于目标全部攻击与武器伤害；只能影响一件武器的限制由DM核对。"
  },
  {
    id: "greater-magic-weapon", name: "高等魔化武器", aliases: ["Greater Magic Weapon", "高等魔化武器"],
    target: "target", duration: hours,
    changes: cl => {
      const bonus = Math.min(5, Math.max(1, Math.floor(cl / 4)));
      return [
        [String(bonus), "attack", "attack", "enh"],
        [String(bonus), "damage", "wdamage", "enh"]
      ];
    },
    note: "加值按施法者等级每4级+1，最高+5；具体影响哪件武器由DM核对。"
  },
  {
    id: "divine-favor", name: "神恩", aliases: ["Divine Favor", "神恩", "圣恩"],
    target: "self", duration: fixed(60),
    changes: cl => {
      const bonus = Math.min(3, Math.max(1, Math.floor(cl / 3)));
      return [
        [String(bonus), "attack", "attack", "luck"],
        [String(bonus), "damage", "wdamage", "luck"]
      ];
    }
  },
  ...["str", "dex", "con", "int", "wis", "cha"].map((ability, index) => {
    const names = [
      ["Bull's Strength", "蛮牛之力"], ["Cat's Grace", "猫之优雅"],
      ["Bear's Endurance", "熊之坚韧"], ["Fox's Cunning", "狐之狡黠"],
      ["Owl's Wisdom", "枭之睿智"], ["Eagle's Splendor", "鹰之威仪"]
    ][index];
    return {
      id: `${ability}-enhance`, name: names[1], aliases: [names[0], names[1]],
      target: "target", duration: minutes,
      changes: [["4", "ability", ability, "enh"]]
    };
  }),
  {
    id: "enlarge-person", name: "变巨术", aliases: ["Enlarge Person", "变巨术", "人类变巨术"],
    target: "target", duration: minutes,
    changes: [
      ["2", "ability", "str", "size"],
      ["-2", "ability", "dex", "size"],
      ["-1", "attack", "attack", "size"],
      ["-1", "ac", "ac", "size"],
      ["4", "misc", "cmb", "size"]
    ],
    note: "武器伤害骰增大、触及增加与空间限制未自动改写，由DM核对。"
  },
  {
    id: "reduce-person", name: "缩小术", aliases: ["Reduce Person", "缩小术", "人类缩小术"],
    target: "target", duration: minutes,
    changes: [
      ["-2", "ability", "str", "size"],
      ["2", "ability", "dex", "size"],
      ["1", "attack", "attack", "size"],
      ["1", "ac", "ac", "size"]
    ],
    note: "武器伤害骰减小、触及与空间限制未自动改写，由DM核对。"
  },
  {
    id: "haste", name: "加速术", aliases: ["Haste", "加速术"],
    target: "targets", duration: rounds,
    changes: [
      ["1", "attack", "attack", "untyped"],
      ["1", "ac", "ac", "dodge"],
      ["1", "savingThrows", "ref", "untyped"],
      ["30", "speed", "landSpeed", "enh"]
    ],
    note: "加速术的额外攻击、全回合攻击与施法限制未自动处理，由DM核对。"
  },
  {
    id: "heroism", name: "英雄气概", aliases: ["Heroism", "英雄气概"],
    target: "target", duration: tensOfMinutes,
    changes: [
      ["2", "attack", "attack", "morale"],
      ["2", "savingThrows", "allSavingThrows", "morale"],
      ["2", "skills", "skills", "morale"]
    ],
    note: "恐惧免疫与临时生命值未自动处理，由DM核对。"
  },
  {
    id: "expeditious-retreat", name: "脚底抹油", aliases: ["Expeditious Retreat", "脚底抹油", "飞速撤退"],
    target: "self", duration: minutes,
    changes: [["30", "speed", "landSpeed", "enh"]]
  },
  {
    id: "prayer", name: "祈祷术", aliases: ["Prayer", "祈祷术", "祈祷"],
    target: "targets", duration: rounds,
    changes: [
      ["1", "attack", "attack", "luck"],
      ["1", "damage", "wdamage", "luck"],
      ["1", "savingThrows", "allSavingThrows", "luck"],
      ["1", "skills", "skills", "luck"]
    ],
    note: "只施加给目标列表中的盟友；对敌人的-1减值需由DM另行施加。"
  },
  {
    id: "aid", name: "援助术", aliases: ["Aid", "援助术", "援助"],
    target: "targets", duration: minutes,
    changes: [
      ["1", "attack", "attack", "morale"]
    ],
    note: "对抗恐惧的豁免另加 +1 士气加值。临时生命值（1d8+施法者等级，最高+10）未自动加入生命值，由DM核对。"
  },
  {
    id: "barkskin", name: "树皮术", aliases: ["Barkskin", "树皮术"],
    target: "target", duration: tensOfMinutes,
    changes: cl => {
      const bonus = Math.min(5, Math.max(2, Math.floor(cl / 3) + 1));
      return [[String(bonus), "ac", "nac", "enh"]];
    }
  },
  {
    id: "fly", name: "飞行术", aliases: ["Fly", "飞行术"],
    target: "target", duration: minutes,
    changes: [["60", "speed", "flySpeed", "untyped"]],
    note: "仅添加60尺飞行速度；机动性、法术结束坠落与地形限制由DM核对。"
  }
]);

const SPELLS_BY_ID = new Map(SPELL_EFFECTS.map(def => [def.id, def]));
const SPELLS_BY_ALIAS = new Map();
for (const def of SPELL_EFFECTS) {
  for (const alias of [def.name, ...def.aliases]) SPELLS_BY_ALIAS.set(normalizeName(alias), def);
}

export function findSpellEffect(item) {
  if (!item || item.type !== "spell") return null;
  const names = [
    item.name,
    item.system?.originalName,
    item.flags?.D35E?.originalName,
    item.flags?.["easy-three-r"]?.originalName
  ];
  for (const name of names) {
    const def = SPELLS_BY_ALIAS.get(normalizeName(name));
    if (def) return def;
  }
  return null;
}

export function spellCasterLevel(item, actor = item?.actor) {
  const data = item?.system ?? {};
  const book = actor?.system?.attributes?.spells?.spellbooks?.[data.spellbook] ?? {};
  const base = Number(book?.cl?.total ?? 0);
  const offset = Number(data.clOffset ?? 0);
  const total = base + offset;
  return Number.isFinite(total) && total > 0 ? Math.floor(total) : 1;
}

export function spellChanges(defOrId, cl = 1) {
  const def = typeof defOrId === "string" ? SPELLS_BY_ID.get(defOrId) : defOrId;
  if (!def) return [];
  const changes = typeof def.changes === "function" ? def.changes(cl) : def.changes;
  return changes.map(row => [...row]);
}

export function spellDuration(defOrId, cl = 1) {
  const def = typeof defOrId === "string" ? SPELLS_BY_ID.get(defOrId) : defOrId;
  if (!def) return 0;
  const seconds = Number(def.duration(cl));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

export function spellEffectSpec(defOrId, { cl = 1, casterName = "" } = {}) {
  const def = typeof defOrId === "string" ? SPELLS_BY_ID.get(defOrId) : defOrId;
  if (!def) throw new Error("未知的法术效果定义。");
  const level = Math.max(1, Math.floor(Number(cl) || 1));
  const seconds = spellDuration(def, level);
  const note = def.note ? `<p><em>${escapeHtml(def.note)}</em></p>` : "";
  return timedBuffData({
    name: def.name,
    key: `spell-${def.id}`,
    seconds,
    changes: spellChanges(def, level),
    description: `<p>由 ${escapeHtml(casterName || "施法者")} 施放的${escapeHtml(def.name)}。</p>${note}`,
    extra: { cl: level, source: "spell", spellId: def.id, casterName: casterName || null }
  });
}

function actorByUuidSync(uuid) {
  try {
    const actor = globalThis.fromUuidSync?.(uuid);
    if (actor) return actor;
  } catch { /* Fall through to the world actor collection. */ }
  return game.actors?.find?.(actor => actor.uuid === uuid) ?? null;
}

async function actorByUuid(uuid) {
  try {
    const actor = await globalThis.fromUuid?.(uuid);
    if (actor) return actor;
  } catch { /* Fall through to the world actor collection. */ }
  return actorByUuidSync(uuid);
}

export async function applySpellEffect(actor, defOrId, { cl = 1, casterName = "" } = {}) {
  if (!actor?.createEmbeddedDocuments) throw new Error("缺少角色，无法施加法术效果。");
  const spec = spellEffectSpec(defOrId, { cl, casterName });
  const created = await replaceTimedBuff(actor, spec);
  return created;
}

export function spellTargetUuids(defOrId, caster, targetActors = []) {
  const def = typeof defOrId === "string" ? SPELLS_BY_ID.get(defOrId) : defOrId;
  if (!def) return [];
  if (def.target === "self") return caster?.uuid ? [caster.uuid] : [];
  const uuids = [];
  for (const actor of targetActors) {
    if (actor?.uuid) uuids.push(actor.uuid);
  }
  if (def.target === "target") uuids.splice(1);
  return [...new Set(uuids)];
}

const whisperRecipients = requesterId => [...new Set([
  ...(game.users?.filter?.(user => user.isGM).map(user => user.id) ?? []),
  requesterId,
  game.user?.id
].filter(Boolean))];

async function postSpellSummary({ spellName, results, failures, requesterId }) {
  const rows = [
    ...results.map(result => `<li>${escapeHtml(result.actorName)}：${escapeHtml(result.effect)}，持续约${Math.round(result.seconds / ROUND_SECONDS)}轮</li>`),
    ...failures.map(failure => `<li>施加失败（${escapeHtml(failure.actorName)}）：${escapeHtml(failure.error)}</li>`)
  ];
  await ChatMessage.create({
    whisper: whisperRecipients(requesterId),
    content: `<p><strong>Easy 3R 法术效果自动化</strong>：${escapeHtml(spellName)}</p><ul>${rows.join("")}</ul>`
  });
}

async function applySpellJobs(jobs, { def, spellName, requesterId, failures = [] }) {
  const results = [];
  for (const job of jobs) {
    const actor = await actorByUuid(job.actorUuid);
    if (!actor?.createEmbeddedDocuments) {
      failures.push({ actorName: job.actorName ?? job.actorUuid, error: "角色不存在或不可写" });
      continue;
    }
    try {
      await applySpellEffect(actor, def, { cl: job.cl, casterName: job.casterName });
      results.push({ actorName: actor.name, effect: def.name, seconds: spellDuration(def, job.cl) });
    } catch (error) {
      console.error(`${MODULE_ID} 法术效果自动施加失败`, error);
      failures.push({ actorName: actor.name, error: error?.message ?? String(error) });
    }
  }
  await postSpellSummary({
    spellName: spellName || def.name,
    results, failures, requesterId
  });
  return { results, failures };
}

async function dispatchSpellCast({ def, caster, item, targetActors, cl, spellName }) {
  const originUuids = spellTargetUuids(def, caster, targetActors);
  if (!originUuids.length) {
    const message = def.target === "self"
      ? "没有可施加效果的施法者角色。"
      : "请先选中目标Token再施放该法术，才能自动施加效果。";
    ui.notifications?.warn?.(`Easy 3R：${spellName}未自动施加——${message}`);
    return { results: [], failures: [{ actorName: "-", error: message }] };
  }
  if (def.target === "target" && targetActors.length > 1) {
    ui.notifications?.warn?.(`Easy 3R：${spellName}只对第一个选中目标自动施加，其余目标请由DM核对。`);
  }
  const jobs = originUuids.map(uuid => ({
    actorUuid: uuid, spellId: def.id, cl,
    casterName: caster?.name ?? item?.actor?.name ?? "",
    actorName: actorByUuidSync(uuid)?.name ?? uuid
  }));
  const activeGM = game.users?.activeGM;
  if (activeGM && activeGM.id !== game.user?.id) {
    game.socket?.emit?.(`module.${MODULE_ID}`, {
      type: "castSpell", jobs, itemId: item.id, ...delegation(caster)
    });
    return { results: [], failures: [], delegated: true };
  }
  let localJobs = jobs;
  const failures = [];
  if (!game.user?.isGM) {
    localJobs = [];
    for (const job of jobs) {
      const actor = actorByUuidSync(job.actorUuid);
      if (actor?.testUserPermission?.(game.user, "OWNER")) localJobs.push(job);
      else failures.push({ actorName: job.actorName, error: "当前玩家没有目标角色所有权" });
    }
  }
  return applySpellJobs(localJobs, {
    def, spellName, requesterId: game.user?.id, failures
  });
}

let installed = false;

export async function installSpellAutomation() {
  if (installed) return;
  const { ItemUse } = await import("../../../../systems/D35E/module/item/extensions/use.js");
  installed = true;
  game.socket?.on?.(`module.${MODULE_ID}`, async payload => {
    if (payload?.type !== "castSpell") return;
    try {
      const caster = await requestSource(payload);
      const item = caster?.items.get(payload.itemId);
      const def = item?.type === "spell" && findSpellEffect(item);
      if (!def || !Array.isArray(payload.jobs) || payload.jobs.length > 100) return;
      const targets = [];
      for (const uuid of new Set(payload.jobs.map(job => job.actorUuid))) {
        const target = await actorByUuid(uuid);
        if (target?.documentName !== "Actor") return;
        targets.push(target);
      }
      const cl = spellCasterLevel(item, caster);
      const jobs = spellTargetUuids(def, caster, targets).map(actorUuid => ({
        actorUuid, spellId: def.id, cl, casterName: caster.name
      }));
      const names = jobs.map(job => targets.find(t => t.uuid === job.actorUuid)?.name ?? job.actorUuid);
      if (!jobs.length || !await approve(payload, caster, `对 ${names.join("、")} 施加 ${def.name}（CL ${cl}）`)) return;
      await applySpellJobs(jobs, { def, spellName: def.name, requesterId: payload.requesterId });
    } catch (error) {
      console.error("Easy 3R 法术委托失败", error);
    }
  });
  const originalUseSpell = ItemUse.prototype.useSpell;
  ItemUse.prototype.useSpell = async function(ev, options = {}, actor = null) {
    const usedItem = options.replacementItem ?? this.item;
    const def = findSpellEffect(usedItem);
    const caster = actor ?? usedItem.actor;
    if (caster && isAreaBuffSpell(usedItem)) {
      try {
        await selectAreaBuffTargets(caster, usedItem);
      } catch (error) {
        console.warn(`${MODULE_ID} 范围增益法术自动选目标失败`, error);
      }
    }
    const targetActors = [...(game.user?.targets ?? [])]
      .map(token => token?.actor).filter(Boolean);
    if (!def || !caster) return originalUseSpell.call(this, ev, options, actor);
    const { result, cast } = await captureSpellCast(this, usedItem, caster,
      () => originalUseSpell.call(this, ev, options, actor));
    if (!cast) return result;
    try {
      const cl = spellCasterLevel(usedItem, caster);
      await dispatchSpellCast({
        def, caster, item: usedItem, targetActors, cl,
        spellName: usedItem.name ?? def.name
      });
    } catch (error) {
      console.error(`${MODULE_ID} 法术效果自动化错误`, error);
    }
    return result;
  };
}

export const spellRuleHelpers = {
  findSpellEffect, spellCasterLevel, spellChanges, spellDuration,
  spellEffectSpec, spellTargetUuids, applySpellEffect
};

export async function captureSpellCast(use, usedItem, caster, invoke) {
  // D35E 3.1.x returns undefined for both cancelled and completed attack spells.
  // Capture the matching local card, including at-will casts without charge changes.
  const before = Number(use.item.charges);
  let rolled = false, failed = false;
  const hook = Hooks.on("preCreateChatMessage", message => {
    const flags = message.flags?.D35E;
    const data = flags?.chatTemplateData;
    if (!data || data.actor?.id !== caster.id || data.item?.id !== usedItem.id) return;
    if (data.spellFailureSuccess === false && game.settings?.get("D35E", "fizzleSpellOnArcaneFailure") !== false) failed = true;
    if (flags.template?.endsWith("attack-roll.html")) rolled = true;
  });
  let result;
  try {
    result = await invoke();
  } finally {
    Hooks.off?.("preCreateChatMessage", hook);
  }
  const after = Number(use.item.charges);
  const spent = Number.isFinite(before) && Number.isFinite(after) && after < before;
  if (failed || result === false || result?.wasRolled === false || result?.rolled === false ||
      !(rolled || spent || result === true || result?.documentName === "ChatMessage" || result?.wasRolled === true || result?.rolled === true)) {
    return { result, cast: false };
  }
  return { result, cast: true };
}
