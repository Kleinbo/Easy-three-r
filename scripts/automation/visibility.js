import { MODULE_ID, ROUND_SECONDS } from "../constants.js";
import { timedBuffData, replaceTimedBuff, effectIsActive } from "./effects.js";
import { getCondition, setCondition } from "./conditions.js";
import { spellCasterLevel, captureSpellCast } from "./spells.js";
import { tokensWithinTemplate } from "./area-targeting.js";
import { rollSavingThrowSilent } from "./area-damage.js";

import { delegation, requestSource, approve } from "./delegation.js";
import { escapeHtml } from "../constants.js";

const normalizeName = value => String(value ?? "").trim().toLowerCase()
  .normalize("NFKD").replace(/\([^)]*\)|（[^）]*）/g, "")
  .replace(/[\s\-_'’.·:：()（）【】\[\]]/g, "");

const minutes = cl => 60 * cl;
const tensOfMinutes = cl => 600 * cl;
const days = cl => 86400 * cl;
const rounds = cl => ROUND_SECONDS * cl;

/**
 * 3.5 visibility spells. The compendium entries in the Chinese packs use
 * native "Condition set ..." actions that only toggle a flag and never expire
 * or clean up after themselves. Easy 3R applies a shared timed buff instead,
 * keeps the real D35E condition flag in sync, and marks sight-blocking areas
 * on the placed MeasuredTemplate.
 */
export const VISIBILITY_SPELLS = Object.freeze([
  {
    id: "invisibility", name: "隐形术", kind: "invisibility", condition: "invisible",
    target: "target-or-self", duration: minutes, breakOnAttack: true,
    aliases: ["Invisibility", "隐形术"]
  },
  {
    id: "greater-invisibility", name: "高等隐形术", kind: "invisibility", condition: "invisible",
    target: "target-or-self", duration: rounds, breakOnAttack: false,
    aliases: ["Invisibility, Greater", "Greater Invisibility", "高等隐形术"]
  },
  {
    id: "mass-invisibility", name: "群体隐形术", kind: "invisibility", condition: "invisible",
    target: "targets", duration: minutes, breakOnAttack: true,
    aliases: ["Invisibility, Mass", "Mass Invisibility", "群体隐形术"]
  },
  {
    id: "invisibility-sphere", name: "隐形法球", kind: "invisibility", condition: "invisible",
    target: "self-aura", radius: 10, duration: minutes, breakOnAttack: true,
    aliases: ["Invisibility Sphere", "隐形法球"]
  },
  {
    id: "swift-invisibility", name: "迅捷隐形术", kind: "invisibility", condition: "invisible",
    target: "self", duration: () => ROUND_SECONDS, breakOnAttack: true,
    aliases: ["Invisibility, Swift", "Swift Invisibility", "迅捷隐形术"]
  },
  {
    id: "superior-invisibility", name: "进阶隐形术", kind: "invisibility", condition: "invisible",
    target: "self", duration: rounds, breakOnAttack: false,
    aliases: ["Invisibility, Superior", "Superior Invisibility", "进阶隐形术"]
  },
  {
    id: "invisibility-to-enemies", name: "仇敌无视术", kind: "invisibility", condition: "invisible",
    target: "self", duration: rounds, breakOnAttack: true,
    aliases: ["Invisibility to Enemies", "仇敌无视术"]
  },
  {
    id: "invisibility-to-spirits", name: "灵体无视术", kind: "invisibility", condition: "invisible",
    target: "self", duration: tensOfMinutes, breakOnAttack: true,
    aliases: ["Invisibility to Spirits", "灵体无视术"]
  },
  {
    id: "see-invisibility", name: "识破隐形", kind: "detect", detection: "seeInvisibility",
    target: "self", duration: tensOfMinutes,
    aliases: ["See Invisibility", "识破隐形"]
  },
  {
    id: "true-seeing", name: "真知术", kind: "detect", detection: "trueSeeing",
    target: "target-or-self", duration: minutes,
    aliases: ["True Seeing", "真知术"]
  },
  {
    id: "true-seeing-mass", name: "群体真知术", kind: "detect", detection: "trueSeeing",
    target: "targets", duration: minutes,
    aliases: ["True Seeing, Mass", "Mass True Seeing", "群体真知术"]
  },
  {
    id: "invisibility-purge", name: "消除隐形", kind: "purge",
    target: "self-burst", radius: 20, duration: minutes,
    aliases: ["Invisibility Purge", "消除隐形"]
  },
  {
    id: "glitterdust", name: "闪光尘", kind: "glitterdust", outlined: true,
    target: "targets", duration: rounds, saveType: "willnegates", saveAbility: "wis",
    aliases: ["Glitterdust", "闪光尘"]
  },
  {
    id: "faerie-fire", name: "妖火", kind: "faerie-fire", outlined: true, negatesConcealment: true,
    target: "targets", duration: minutes,
    aliases: ["Faerie Fire", "妖火"]
  },
  {
    id: "darkness", name: "黑暗术", kind: "area", areaKind: "darkness",
    target: "area", duration: tensOfMinutes,
    aliases: ["Darkness", "黑暗术"]
  },
  {
    id: "deeper-darkness", name: "深幽黑暗术", kind: "area", areaKind: "darkness",
    target: "area", duration: days,
    aliases: ["Deeper Darkness", "深幽黑暗术", "deep darkness"]
  },
  {
    id: "fog-cloud", name: "云雾术", kind: "area", areaKind: "fog",
    target: "area", duration: tensOfMinutes,
    aliases: ["Fog Cloud", "云雾术"]
  },
  {
    id: "obscuring-mist", name: "隐雾术", kind: "area", areaKind: "fog",
    target: "area", duration: minutes,
    aliases: ["Obscuring Mist", "隐雾术"]
  },
  {
    id: "solid-fog", name: "重雾术", kind: "area", areaKind: "fog",
    target: "area", duration: minutes,
    aliases: ["Solid Fog", "重雾术"]
  },
  {
    id: "sleet-storm", name: "雪风暴", kind: "area", areaKind: "fog",
    target: "area", duration: rounds,
    aliases: ["Sleet Storm", "雪风暴"]
  },
  {
    id: "acid-fog", name: "酸雾术", kind: "area", areaKind: "fog",
    target: "area", duration: rounds,
    aliases: ["Acid Fog", "酸雾术"]
  }
]);

const VISIBILITY_BY_ID = new Map(VISIBILITY_SPELLS.map(def => [def.id, def]));
const VISIBILITY_BY_ALIAS = new Map();
for (const def of VISIBILITY_SPELLS) {
  for (const alias of [def.name, ...def.aliases]) VISIBILITY_BY_ALIAS.set(normalizeName(alias), def);
}

export function findVisibilitySpell(item) {
  if (!item || item.type !== "spell") return null;
  const names = [
    item.name,
    item.system?.originalName,
    item.flags?.D35E?.originalName,
    item.flags?.["easy-three-r"]?.originalName
  ];
  for (const name of names) {
    const normalized = normalizeName(name);
    if (!normalized) continue;
    const exact = VISIBILITY_BY_ALIAS.get(normalized);
    if (exact) return exact;
    // Compendium names are often Chinese and English concatenated
    // (e.g. "隐形术Invisibility"). Prefer the longest matching alias so
    // "高等隐形术" and "深幽黑暗术" do not degrade to their shorter base.
    let best = null;
    let bestLength = 0;
    for (const [alias, def] of VISIBILITY_BY_ALIAS.entries()) {
      if (alias.length > bestLength && normalized.includes(alias)) {
        best = def;
        bestLength = alias.length;
      }
    }
    if (best) return best;
  }
  return null;
}

export function visibilityDuration(defOrId, cl = 1) {
  const def = typeof defOrId === "string" ? VISIBILITY_BY_ID.get(defOrId) : defOrId;
  if (!def) return 0;
  const seconds = Number(def.duration(cl));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

const buffFlag = (item, name) => item?.flags?.[MODULE_ID]?.[name];

function visibilityBuffSpec(def, { cl, casterName }) {
  const level = Math.max(1, Math.floor(Number(cl) || 1));
  const seconds = visibilityDuration(def, level);
  const description = `<p>由 ${escapeHtml(casterName || "施法者")} 施放的${escapeHtml(def.name)}。</p>`;
  return timedBuffData({
    name: def.name,
    key: `visibility-${def.id}`,
    seconds,
    changes: [],
    description,
    extra: {
      source: "visibility",
      spellId: def.id,
      visibilityKind: def.kind,
      cl: level,
      casterName: casterName || null,
      condition: def.condition ?? null,
      conditionApplied: false,
      breakOnAttack: Boolean(def.breakOnAttack),
      detection: def.detection ?? null,
      outlined: Boolean(def.outlined),
      negatesConcealment: Boolean(def.negatesConcealment)
    }
  });
}

// Keep the previous source active until its replacement owns the native flag.
// Deleting it first can trigger a remote GM cleanup during a recast.
async function replaceCondition(actor, spec, condition) {
  const previous = actor.items.filter(item => item.type === "buff"
    && buffFlag(item, "key") === buffFlag(spec, "key"));
  const [created] = await actor.createEmbeddedDocuments("Item", [spec]);
  if (!created) return;
  await claimCondition(actor, created, condition);
  if (previous.length) await actor.deleteEmbeddedDocuments("Item", previous.map(item => item.id));
  return created;
}

async function claimCondition(actor, buff, condition) {
  const already = getCondition(actor, condition);
  const others = actor.items.filter(item => item.id !== buff.id
    && effectIsActive(item)
    && buffFlag(item, "condition") === condition);
  const applied = !already || others.some(other => buffFlag(other, "conditionApplied"));
  if (Boolean(buffFlag(buff, "conditionApplied")) !== applied) {
    await buff.update({ [`flags.${MODULE_ID}.conditionApplied`]: applied });
  }
  if (!already) await setCondition(actor, condition, true);
}

async function applyBlindCondition(actor, { cl, casterName, spellId, seconds }) {
  const level = cl;
  const spec = timedBuffData({
    name: "闪光尘（目盲）",
    key: `visibility-${spellId}-blind`,
    seconds,
    changes: [],
    description: `<p>由 ${escapeHtml(casterName || "施法者")} 施放的闪光尘；目盲持续约${Math.round(seconds / ROUND_SECONDS)}轮。</p>`,
    extra: {
      source: "visibility", spellId: `${spellId}-blind`, cl: level,
      casterName: casterName || null, condition: "blind", conditionApplied: false
    }
  });
  return replaceCondition(actor, spec, "blind");
}

export async function applyVisibilityEffect(actor, defOrId, { cl = 1, casterName = "" } = {}) {
  if (!actor?.createEmbeddedDocuments) throw new Error("缺少角色，无法施加法术效果。");
  const def = typeof defOrId === "string" ? VISIBILITY_BY_ID.get(defOrId) : defOrId;
  if (!def) throw new Error("未知的视觉法术效果定义。");
  const spec = visibilityBuffSpec(def, { cl, casterName });
  return def.condition ? replaceCondition(actor, spec, def.condition) : replaceTimedBuff(actor, spec);
}

export function hasVisibilityDetection(actor, detection) {
  return Boolean(actor?.items?.some(item => effectIsActive(item)
    && buffFlag(item, "detection") === detection));
}

export function isOutlined(actor, { negatesConcealmentOnly = false } = {}) {
  return Boolean(actor?.items?.some(item => {
    if (!effectIsActive(item) || !buffFlag(item, "outlined")) return false;
    return !negatesConcealmentOnly || Boolean(buffFlag(item, "negatesConcealment"));
  }));
}

export async function removeInvisibility(actor) {
  if (!actor?.items || !actor?.deleteEmbeddedDocuments) return 0;
  const buffs = actor.items.filter(item => buffFlag(item, "condition") === "invisible");
  for (const buff of buffs) {
    try { await actor.deleteEmbeddedDocuments("Item", [buff.id]); }
    catch (error) { console.warn(`${MODULE_ID}: 移除隐形 buff 失败`, error); }
  }
  if (getCondition(actor, "invisible")) {
    try { await setCondition(actor, "invisible", false); }
    catch (error) { console.warn(`${MODULE_ID}: 移除隐形状态失败`, error); }
  }
  return buffs.length;
}

export async function releaseConditionForBuff(item, { deactivated = false } = {}) {
  const actor = item?.parent;
  const condition = buffFlag(item, "condition");
  if (!actor || !condition || !buffFlag(item, "conditionApplied")) return false;
  if (deactivated && item.system?.active) return false;
  if (!actor.testUserPermission?.(game.user, "OWNER")) return false;
  const others = actor.items.filter(other => other.id !== item.id
    && effectIsActive(other)
    && buffFlag(other, "condition") === condition);
  if (others.length) return false;
  try {
    if (getCondition(actor, condition)) await setCondition(actor, condition, false);
    return true;
  } catch (error) {
    console.warn(`${MODULE_ID}: 自动清除状态失败`, error);
    return false;
  }
}

/** Geometric helpers (kept here so sight decisions have no D35E render dependencies). */
function tokenCenter(token) {
  if (token?.center) return { x: Number(token.center.x), y: Number(token.center.y) };
  const doc = token?.document ?? token;
  if (!doc) return null;
  const grid = Number(canvas?.dimensions?.size) || 100;
  const x = Number(doc.x);
  const y = Number(doc.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x: x + (Number(doc.width) || 1) * grid / 2,
    y: y + (Number(doc.height) || 1) * grid / 2
  };
}

function activeTemplateDocs() {
  const templates = canvas.scene?.templates;
  const docs = templates?.contents ?? (Array.isArray(templates) ? templates : []);
  const now = Number(game.time?.worldTime) || 0;
  return docs.filter(doc => {
    const area = doc?.flags?.[MODULE_ID]?.visibilityArea;
    if (!area) return false;
    return area.expiresAt == null || Number(area.expiresAt) > now;
  });
}

function pointInTemplate(doc, point) {
  const dims = canvas.dimensions ?? {};
  const gridDistance = Number(dims.distance) || 5;
  const gridSize = Number(dims.size) || 100;
  const pxPerUnit = gridSize / gridDistance;
  const x = Number(doc.x);
  const y = Number(doc.y);
  const shape = doc.t ?? doc.type ?? doc.shape;
  const dist = (Number(doc.distance) || 0) * pxPerUnit;
  const width = (Number(doc.width) || 0) * pxPerUnit;
  const direction = Number(doc.direction) || 0;
  const angle = Number(doc.angle) || 0;
  if (!Number.isFinite(x) || !Number.isFinite(y) || dist <= 0) return false;
  const dx = point.x - x;
  const dy = point.y - y;
  if (shape === "circle") return Math.hypot(dx, dy) <= dist + 1;
  if (shape === "cone") {
    if (Math.hypot(dx, dy) > dist + 1) return false;
    const delta = ((Math.atan2(dy, dx) * 180 / Math.PI - direction + 540) % 360) - 180;
    return Math.abs(delta) <= angle / 2 + 0.01;
  }
  if (shape === "ray") {
    const rad = direction * Math.PI / 180;
    const along = dx * Math.cos(rad) + dy * Math.sin(rad);
    const across = Math.abs(-dx * Math.sin(rad) + dy * Math.cos(rad));
    return along >= -1 && along <= dist + 1 && across <= width / 2 + 1;
  }
  if (shape === "rect") {
    return Math.abs(dx) <= dist / 2 + 1 && Math.abs(dy) <= dist / 2 + 1;
  }
  return false;
}

function segmentPoints(a, b, steps = 16) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return points;
}

function distanceFeet(a, b) {
  const dims = canvas.dimensions ?? {};
  const grid = Number(canvas.grid?.size) || Number(dims.size) || 100;
  const unitDistance = Number(dims.distance) || Number(canvas.scene?.grid?.distance) || 5;
  const dx = Math.abs(b.x - a.x) / grid;
  const dy = Math.abs(b.y - a.y) / grid;
  const [diagonal, straight] = [Math.min(dx, dy), Math.max(dx, dy)];
  const steps = straight + Math.floor(diagonal / 2);
  let feet = steps * unitDistance;
  const units = String(canvas.scene?.grid?.units ?? "").trim().toLowerCase();
  if (["m", "meter", "meters", "metre", "metres", "米"].includes(units)) feet *= 3.28084;
  return feet;
}

/**
 * Return whether an active darkness/fog area blocks sight or imposes
 * concealment between two tokens. True Seeing bypasses magical darkness;
 * blindsight is handled by sneak-attack.js before this function is consulted.
 */
export function visibilitySightObstruction(source, target) {
  const areas = activeTemplateDocs();
  if (!areas.length) return { blocked: false, concealment: 0, reason: "" };
  const a = tokenCenter(source);
  const b = tokenCenter(target);
  if (!a || !b) return { blocked: false, concealment: 0, reason: "" };
  const trueSeeing = hasVisibilityDetection(source.actor, "trueSeeing");
  const faerieFire = isOutlined(target.actor, { negatesConcealmentOnly: true });
  const distance = distanceFeet(a, b);
  const points = segmentPoints(a, b);
  for (const doc of areas) {
    const area = doc.flags[MODULE_ID].visibilityArea;
    if (!points.some(point => pointInTemplate(doc, point))) continue;
    if (area.kind === "darkness") {
      if (trueSeeing) continue;
      return {
        blocked: true, concealment: 0.5,
        reason: `魔法黑暗遮挡视线（${area.spellName ?? "黑暗术"}）`
      };
    }
    if (area.kind === "fog") {
      if (faerieFire) continue;
      if (distance <= 5 + 1e-6) {
        return { blocked: false, concealment: 0.2, reason: "云雾遮挡：5尺内隐蔽（失手率20%）" };
      }
      return { blocked: true, concealment: 0.5, reason: "云雾遮挡：5尺外全隐蔽（失手率50%）" };
    }
  }
  return { blocked: false, concealment: 0, reason: "" };
}

export function visibilityAreaData(def, caster, cl, seconds) {
  return {
    spellId: def.id,
    spellName: def.name,
    kind: def.areaKind,
    cl,
    casterUuid: caster?.uuid ?? null,
    casterName: caster?.name ?? "",
    seconds,
    expiresAt: (Number(game.time?.worldTime) || 0) + seconds
  };
}

export async function cleanupExpiredVisibilityAreas() {
  if (!game.user?.isGM) return 0;
  const activeGM = game.users?.activeGM;
  if (activeGM?.id !== game.user.id) return 0;
  const now = Number(game.time?.worldTime) || 0;
  const docs = canvas.scene?.templates?.contents ?? [];
  const expired = docs.filter(doc => {
    const area = doc?.flags?.[MODULE_ID]?.visibilityArea;
    if (area?.expiresAt == null || doc.id == null) return false;
    const deadline = Number(area.expiresAt);
    return Number.isFinite(deadline) && deadline <= now;
  });
  if (!expired.length) return 0;
  await canvas.scene.deleteEmbeddedDocuments("MeasuredTemplate", expired.map(doc => doc.id));
  return expired.length;
}

async function spellSaveDc(item, caster, cl) {
  if (!item?.system || !caster) return null;
  try {
    const { Roll35e } = await import("../../../../systems/D35E/module/roll.js");
    const data = item.system;
    const rollData = foundry.utils.duplicate(caster.getRollData?.(null, true) ?? {});
    rollData.item = foundry.utils.duplicate(data);
    const book = caster.system?.attributes?.spells?.spellbooks?.[data.spellbook] ?? {};
    rollData.cl = Math.max(1, Math.floor(Number(cl) || 1));
    rollData.sl = Number(data.level ?? 0) + Number(data.slOffset ?? 0);
    const ability = book.ability;
    rollData.ablMod = Number(caster.system?.abilities?.[ability]?.mod) || 0;
    let dc = 0;
    if (data.save?.dc) {
      dc += Number(new Roll35e(String(data.save.dc), rollData).evaluateSync().total) || 0;
    }
    if (book.baseDCFormula) {
      dc += Number(new Roll35e(String(book.baseDCFormula), rollData).evaluateSync().total) || 0;
    }
    if (rollData.featSpellDCBonus) {
      dc += Number(new Roll35e(String(rollData.featSpellDCBonus), rollData).evaluateSync().total) || 0;
    }
    return dc > 0 ? dc : null;
  } catch (error) {
    console.warn(`${MODULE_ID}: 计算法术DC失败`, error);
    return null;
  }
}

function selectedActors() {
  return [...(game.user?.targets ?? [])].map(token => token?.actor).filter(Boolean);
}

function uniqueActors(actors) {
  const seen = new Set();
  return actors.filter(actor => {
    const key = actor.uuid;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function tokensInRadius(caster, radius) {
  const center = tokenCenter(canvas.tokens.placeables.find(token => token.actor?.uuid === caster.uuid));
  if (!center) return [caster];
  const docs = tokensWithinTemplate({
    t: "circle", x: center.x, y: center.y, distance: radius, direction: 0, angle: 0, width: 0
  });
  return uniqueActors([caster, ...docs.map(placeable => placeable?.actor).filter(Boolean)]);
}

function resolveTargetActors(def, caster, targetActors) {
  const selected = uniqueActors(targetActors);
  if (def.target === "self") return [caster];
  if (def.target === "targets") return selected;
  if (def.target === "target-or-self") return selected.length ? [selected[0]] : [caster];
  if (def.target === "self-aura") return tokensInRadius(caster, def.radius);
  if (def.target === "self-burst") return tokensInRadius(caster, def.radius);
  return [];
}

const whisperRecipients = requesterId => [...new Set([
  ...game.users.filter(user => user.isGM).map(user => user.id),
  requesterId,
  game.user?.id
].filter(Boolean))];

async function postVisibilitySummary({ spellName, results, failures, requesterId }) {
  const rows = [
    ...results.map(row => `<li>${escapeHtml(row.actorName)}：${escapeHtml(row.effect)}</li>`),
    ...failures.map(row => `<li>施加失败（${escapeHtml(row.actorName)}）：${escapeHtml(row.error)}</li>`)
  ];
  await ChatMessage.create({
    whisper: whisperRecipients(requesterId),
    content: `<p><strong>Easy 3R 视觉法术自动化</strong>：${escapeHtml(spellName)}</p><ul>${rows.join("")}</ul>`
  });
}

async function applyVisibilityJob(job) {
  const { def, item, caster } = job;
  const results = [];
  const failures = [];
  let areaNote = null;

  if (def.kind === "area") {
    const doc = job.templateDoc;
    const area = visibilityAreaData(def, caster, job.cl, visibilityDuration(def, job.cl));
    if (!doc?.update) {
      failures.push({ actorName: "区域", error: "未找到视野遮挡模板" });
    } else {
      try {
        await doc.update({
          [`flags.${MODULE_ID}.persistentTemplate`]: true,
          [`flags.${MODULE_ID}.visibilityArea`]: area
        });
        areaNote = {
          actorName: "区域", effect: `${def.name}视野遮挡已记录，持续约${Math.round(Number(area.seconds) / ROUND_SECONDS)}轮`
        };
      } catch (error) {
        failures.push({ actorName: "区域", error: error?.message ?? String(error) });
      }
    }
  }

  for (const actor of job.targets) {
    if (!game.user.isGM && !actor.testUserPermission(game.user, "OWNER")) {
      failures.push({ actorName: actor.name, error: "当前玩家没有目标角色所有权" });
      continue;
    }
    try {
      if (def.kind === "invisibility" || def.kind === "detect" || def.kind === "faerie-fire") {
        await applyVisibilityEffect(actor, def, { cl: job.cl, casterName: job.casterName });
        const seconds = visibilityDuration(def, job.cl);
        results.push({
          actorName: actor.name,
          effect: `${def.name}${def.kind === "detect" ? "（识破隐形）" : ""}，约${Math.round(seconds / ROUND_SECONDS)}轮`
        });
      } else if (def.kind === "purge") {
        await removeInvisibility(actor);
        results.push({ actorName: actor.name, effect: "移除隐形状态与 Easy 3R 隐形效果" });
      } else {
        await removeInvisibility(actor);
        await applyVisibilityEffect(actor, def, { cl: job.cl, casterName: job.casterName });
        let saved = null;
        const dc = await spellSaveDc(item, caster, job.cl);
        if (dc != null) {
          try {
            const roll = await rollSavingThrowSilent(actor, "will", "wis", dc, "gmroll");
            if (roll?.total != null && Number.isFinite(Number(roll.total))) saved = Number(roll.total) >= dc;
          } catch (error) {
            console.warn(`${MODULE_ID}: 闪光尘豁免掷骰失败`, error);
          }
        }
        let extra = "并被粉尘勾勒";
        if (saved === false) {
          await applyBlindCondition(actor, {
            cl: job.cl, casterName: job.casterName, spellId: def.id,
            seconds: visibilityDuration(def, job.cl)
          });
          extra += "；意志豁免失败，目盲";
        } else if (saved === true) {
          extra += "；通过意志豁免，未目盲";
        } else {
          extra += "；目盲豁免请GM手动处理";
        }
        results.push({ actorName: actor.name, effect: `隐形被破除${extra}` });
      }
    } catch (error) {
      console.error(`${MODULE_ID}: 视觉法术效果施加失败`, error);
      failures.push({ actorName: actor.name, error: error?.message ?? String(error) });
    }
  }
  if (areaNote) results.push(areaNote);
  return { results, failures };
}

function findPreparedTemplate(item) {
  const docs = canvas.scene?.templates?.contents ?? [];
  const uuid = item?.uuid;
  if (!uuid) return null;
  return docs.find(doc => !doc.flags?.[MODULE_ID]?.visibilityArea
    && (doc.flags?.[MODULE_ID]?.preparedSpellUuid === uuid
      || doc.flags?.[MODULE_ID]?.preparedSpellUuid === item.id)) ?? null;
}

async function dispatchVisibilityCast(def, item, caster, selected, templateDoc, request = null) {
  const targets = resolveTargetActors(def, caster, selected);
  if (!targets.length && def.kind !== "area") {
    ui.notifications.warn("Easy 3R：请先选中目标Token，再施放" + def.name);
    return;
  }
  if (def.target === "target-or-self" && selected.length > 1) {
    ui.notifications.warn("Easy 3R：" + def.name + "只对第一个选中目标自动施加。");
  }
  if (!request && !game.user.isGM && game.users.activeGM) {
    game.socket.emit("module." + MODULE_ID, {
      type: "visibilityCast", ...delegation(caster), itemId: item.id,
      targets: targets.map(actor => actor.uuid), templateId: templateDoc?.id, sceneId: canvas.scene.id
    });
    return;
  }
  const cl = spellCasterLevel(item, caster);
  if (request) {
    const names = targets.map(actor => actor.name).join("、") || "模板 " + templateDoc.id;
    if (!await approve(request, caster, `对 ${names} 施加 ${def.name}（CL ${cl}）`) ||
        canvas.scene.id !== request.sceneId) return;
  }
  const outcome = await applyVisibilityJob({
    def, item, caster, targets, cl, casterName: caster.name, templateDoc
  });
  await postVisibilitySummary({ ...outcome, spellName: def.name, requesterId: request?.requesterId });
}

async function receiveCast(data) {
  if (data?.type !== "visibilityCast" || !Array.isArray(data.targets) ||
      data.targets.length > 100 || canvas.scene?.id !== data.sceneId) return;
  try {
    const caster = await requestSource(data);
    const item = caster?.items.get(data.itemId);
    const def = findVisibilitySpell(item);
    if (!def) return;
    let template;
    if (def.kind === "area") {
      template = canvas.scene.templates.get(data.templateId);
      if (!template || buffFlag(template, "visibilityArea") ||
          buffFlag(template, "preparedSpellUuid") !== item.uuid) return;
    }
    const targets = [];
    for (const uuid of new Set(data.targets)) {
      const actor = await fromUuid(uuid);
      if (actor?.documentName !== "Actor") return;
      targets.push(actor);
    }
    await dispatchVisibilityCast(def, item, caster, targets, template, data);
  } catch (error) {
    console.error(MODULE_ID, "视觉法术委托失败", error);
  }
}

// Foundry broadcasts document hooks to every client. Only the elected GM
// (or the originating owner when no GM is online) synchronizes native flags.
const releasing = new WeakMap();
async function releaseOnce(item, userId, deactivated) {
  if ((game.users.activeGM?.id ?? userId) !== game.user.id) return;
  const actor = item.parent;
  const key = buffFlag(item, "condition");
  if (!actor || !key) return;
  const pending = releasing.get(actor) ?? new Set();
  if (pending.has(key)) return;
  releasing.set(actor, pending);
  pending.add(key);
  try {
    await releaseConditionForBuff(item, { deactivated });
  } finally {
    pending.delete(key);
  }
}

let installed = false;
export async function installVisibilityAutomation() {
  if (installed) return;
  const [{ ItemUse }, { ChatAttack }] = await Promise.all([
    import("../../../../systems/D35E/module/item/extensions/use.js"),
    import("../../../../systems/D35E/module/item/chat/chatAttack.js")
  ]);
  installed = true;
  game.socket.on("module." + MODULE_ID, receiveCast);
  Hooks.on("updateWorldTime", () => cleanupExpiredVisibilityAreas()
    .catch(error => console.warn(MODULE_ID, "清理过期视野模板失败", error)));

  const originalUseSpell = ItemUse.prototype.useSpell;
  ItemUse.prototype.useSpell = async function(ev, options = {}, actor = null) {
    const item = options.replacementItem ?? this.item;
    const def = findVisibilitySpell(item);
    const caster = actor ?? item.actor;
    const invoke = () => originalUseSpell.call(this, ev, options, actor);
    if (!def || !caster) return invoke();
    const selected = selectedActors();
    let template;
    const hook = Hooks.on("createMeasuredTemplate", (doc, options, userId) => {
      if (userId === game.user.id) template = doc;
    });
    try {
      const { result, cast } = await captureSpellCast(this, item, caster, invoke);
      if (cast) {
        try {
          const doc = def.kind === "area" ? template ?? findPreparedTemplate(item) : null;
          await dispatchVisibilityCast(def, item, caster, selected, doc);
        } catch (error) {
          console.error(MODULE_ID, "视觉法术自动化错误", error);
        }
      }
      return result;
    } finally {
      Hooks.off("createMeasuredTemplate", hook);
    }
  };

  const originalAddAttack = ChatAttack.prototype.addAttack;
  ChatAttack.prototype.addAttack = async function(options = {}) {
    const result = await originalAddAttack.call(this, options);
    if (!options.critical) {
      try {
        const actor = this.item?.actor;
        if (actor && getCondition(actor, "invisible")
          && actor.testUserPermission?.(game.user, "OWNER")) {
          const buffs = actor.items.filter(item => buffFlag(item, "condition") === "invisible"
            && buffFlag(item, "breakOnAttack") && effectIsActive(item));
          if (buffs.length) {
            await actor.deleteEmbeddedDocuments("Item", buffs.map(item => item.id));
            ui.notifications?.info?.("Easy 3R：攻击后普通隐形结束。");
          }
        }
      } catch (error) {
        console.warn(`${MODULE_ID}: 攻击破除隐形失败`, error);
      }
    }
    return result;
  };

  Hooks.on("deleteItem", (item, options, userId) => releaseOnce(item, userId, false));
  Hooks.on("updateItem", (item, changes, options, userId) => {
    if (changes.system?.active === false || changes["system.active"] === false) {
      return releaseOnce(item, userId, true);
    }
  });
}

export const visibilityRuleHelpers = {
  findSpell: findVisibilitySpell,
  duration: visibilityDuration,
  applyEffect: applyVisibilityEffect,
  hasDetection: hasVisibilityDetection,
  isOutlined,
  sightObstruction: visibilitySightObstruction,
  removeInvisibility,
  activeAreas: activeTemplateDocs,
  cleanupExpiredAreas: cleanupExpiredVisibilityAreas,
  spellSaveDc
};
