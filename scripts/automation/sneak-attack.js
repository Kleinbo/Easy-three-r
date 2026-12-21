import { MODULE_ID } from "../constants.js";
import { effectIsActive } from "./effects.js";
import { hasVisibilityDetection, isOutlined, visibilitySightObstruction } from "./visibility.js";

// 3.5 SRD sneak attack: melee or ranged within 30 ft, target denied Dexterity
// bonus or flanked, and not immune to precision damage.
const key = item => item?.getFlag?.(MODULE_ID, "key") ?? item?.flags?.[MODULE_ID]?.key;
const currentTargetIds = () => Array.from(game.user.targets ?? [], token => token.id);
export const conditions = actor => actor?.system?.attributes?.conditions ?? {};
const attacks = new Set(["mwak", "rwak"]);
const active = item => effectIsActive(item)
  && (!["weapon", "equipment"].includes(item.type) || item.system?.equipped && !item.system?.melded)
  && !item.hasUnmetRequirements?.(foundry.utils.deepClone(item.actor.getRollData()))?.length;
const flag = (actor, name) => Boolean(actor?.getFlag?.("D35E", name)
  || actor?.items?.some(i => i.system?.changeFlags?.[name] && active(i)));
const ability = (actor, tag, names) => actor?.items?.some(i => active(i)
  && (i.system?.customTag === tag || names.includes(i.originalName) || names.includes(i.name)));
const dice = actor => Math.max(0, Math.floor(Number(actor?.system?.attributes?.sneakAttackDiceTotal) || 0));
const supported = item => item?.actor && attacks.has(item.system?.actionType) && item.hasAttack && item.hasDamage;
const classLevels = (actor, test) => actor?.items?.filter(i => i.type === "class" && test(i))
  .reduce((sum, i) => sum + (Number(i.system?.levels) || 0), 0) ?? 0;
const classMatches = (item, tags, names) => tags.includes(item.system?.customTag)
  || names.some(name => name.test(item.name ?? ""));
const sneakKnown = actor => dice(actor) > 0 || actor?.items?.some(i =>
  (key(i) === "sneak-attack" && active(i))
  || (i.type === "class" && classMatches(i, ["rogue", "unchainedRogue"], [/rogue|盗贼|游荡者|游荡剑客/i]) && Number(i.system?.levels) > 0));
export const uncanny = actor => flag(actor, "uncannyDodge")
  || ability(actor, "uncannyDodge", ["Uncanny Dodge", "直觉闪避"]);
const improved = actor => flag(actor, "improvedUncannyDodge")
  || ability(actor, "improvedUncannyDodge", ["Improved Uncanny Dodge", "精通直觉闪避"]);
const elemental = actor => actor?.system?.attributes?.creatureType === "elemental"
  || actor?.items?.some(i => i.type === "race" && i.system?.subTypes?.includes("elemental"));
const rogueLevels = actor => classLevels(actor, i =>
  classMatches(i, ["rogue", "unchainedRogue"], [/^rogue$|盗贼|游荡者/i]));
const dodgeClassLevels = actor => classLevels(actor, i =>
  classMatches(i, ["rogue", "unchainedRogue", "barbarian"], [/^rogue$|^barbarian$|盗贼|游荡者|野蛮人/i]));

export function actorToken(actor, savedId) {
  const tokens = canvas.tokens?.placeables ?? [];
  if (savedId) return tokens.find(t => t.id === savedId && t.actor?.uuid === actor.uuid) ?? null;
  if (actor.token) return tokens.find(t => t.id === actor.token.id) ?? null;
  let matching = tokens.filter(t => actor.uuid && t.actor?.uuid === actor.uuid);
  if (!matching.length && actor.id) matching = tokens.filter(t => t.actor?.id === actor.id);
  const controlled = matching.filter(t => t.controlled);
  if (controlled.length === 1) return controlled[0];
  if (matching.length === 1) return matching[0];
  if (!matching.length && actor.name && game.user.isGM) {
    // Unlinked NPC tokens carry synthetic actors. When a GM rolls from the
    // prototype actor in the sidebar, fall back to a uniquely matching token.
    const named = tokens.filter(t => t.actor?.name === actor.name);
    const namedControlled = named.filter(t => t.controlled);
    if (namedControlled.length === 1) return namedControlled[0];
    if (named.length === 1) return named[0];
  }
  return null;
}

export function feetUnit() {
  const units = String(canvas.scene?.grid?.units ?? "").trim().toLowerCase();
  if (["ft", "feet", "foot", "尺", "英尺"].includes(units)) return 1;
  if (["m", "meter", "meters", "metre", "metres", "米"].includes(units)) return 0.3048;
  return null;
}

export function centers(token) {
  const size = canvas.grid.size;
  const cols = Math.max(1, Math.round(token.w / size));
  const rows = Math.max(1, Math.round(token.h / size));
  return Array.from({ length: cols * rows }, (_, i) => ({
    x: token.x + (i % cols + 0.5) * token.w / cols,
    y: token.y + (Math.floor(i / cols) + 0.5) * token.h / rows,
    elevation: Number(token.document?.elevation) || 0
  }));
}

export function distance(a, b) {
  const unit = feetUnit();
  if (!unit) return null;
  const values = centers(a).flatMap(p => centers(b).map(q => {
    if (canvas.scene.grid.type !== CONST.GRID_TYPES.SQUARE) {
      return Number(canvas.grid.measurePath([p, q]).distance) / unit;
    }
    // 3.5/PF: first diagonal 5 ft, second 10 ft.
    if (Math.abs(p.elevation - q.elevation) > 1e-6) return null;
    const [middle, high] = [Math.abs(p.x - q.x) / canvas.grid.size, Math.abs(p.y - q.y) / canvas.grid.size]
      .sort((x, y) => x - y);
    const round = value => Math.abs(value - Math.round(value)) < 1e-6 ? Math.round(value) : value;
    const diagonal = round(middle);
    const steps = round(high);
    return (steps + Math.floor(diagonal / 2)) * (Number(canvas.scene.grid.distance) || 5) / unit;
  }));
  return values.length && values.every(Number.isFinite) ? Math.min(...values) : null;
}

export function clearLine(source, target, type = "sight") {
  // Unit tests and unusual synthetic tokens may not carry Foundry's collision
  // API. Without it we cannot prove a wall is in the way, so stay permissive.
  if (typeof source?.checkCollision !== "function") return true;
  return centers(source).some(p => centers(target).some(q =>
    !source.checkCollision(q, { origin: p, type, mode: "any" })));
}

/**
 * 3.5 line of effect: a solid wall blocks a spell/ability even when the target
 * is inside the numeric range. Check both sight and movement walls so that
 * glass/force barriers and opaque walls are treated consistently.
 */
export function lineOfEffect(source, target) {
  return clearLine(source, target, "sight") && clearLine(source, target, "move");
}

export function clearPointLine(source, origin, target, type = "sight") {
  if (typeof source?.checkCollision !== "function") return true;
  const x = Number(origin?.x);
  const y = Number(origin?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  return centers(target).some(q => !source.checkCollision(q, { origin: { x, y }, type, mode: "any" }));
}

export function pointLineOfEffect(source, origin, target) {
  return clearPointLine(source, origin, target, "sight")
    && clearPointLine(source, origin, target, "move");
}

export function incapacitated(actor) {
  const c = conditions(actor);
  return ["dead", "dying", "unconscious", "helpless", "paralyzed", "stunned", "pinned", "dazed"]
    .some(k => c[k]) || actor?.statuses?.has?.("dazed");
}

export function weaponFor(item) {
  return item.actor?.items?.get?.(item.system?.originalWeaponId)
    ?? (item.type === "weapon" ? item : null);
}

function weaponDestroyed(weapon) {
  if (!weapon) return false;
  if (weapon.getFlag?.(MODULE_ID, "fragile")?.state === "destroyed") return true;
  const max = Number(weapon.system?.hp?.max);
  const value = Number(weapon.system?.hp?.value);
  return max > 0 && Number.isFinite(value) && value <= 0;
}

export function reach(item) {
  const actor = item.actor;
  const weapon = weaponFor(item);
  const declared = actor.system?.traits?.reach;
  // D35E often leaves reach empty on NPC attack items. 3R's default reach is
  // 5 ft.; treat a missing value as 5 ft. instead of making threat unknown.
  const text = declared == null ? "" : String(declared).trim();
  const parsed = text.match(/^\d+(?:\.\d+)?/)?.[0];
  const base = text === "" ? 5 : parsed != null ? Number(parsed) : NaN;
  if (base == null || !Number.isFinite(base)) return null;
  const extended = Boolean((weapon?.system?.properties ?? item.system?.originalWeaponProperties)?.rch);
  return { min: extended ? base : 0, max: extended ? base * 2 : base };
}

export function armed(item) {
  if (item.system?.melded || weaponDestroyed(weaponFor(item))) return false;
  const weapon = weaponFor(item);
  const npc = item.actor?.type === "npc";
  if (weapon) {
    // NPC stat-block weapons sometimes arrive with equipped=false. Their listed
    // melee attacks are still usable, so only player characters require the
    // equipped toggle to be on.
    const equipped = npc || Boolean(weapon.system?.equipped);
    return equipped && !weapon.system?.melded && weapon.system?.weaponSubtype !== "ranged"
      && (!item.system?.actionType || item.system.actionType === "mwak");
  }
  if (item.type !== "attack" || item.system?.actionType !== "mwak") return false;
  if (item.system?.attackType === "natural") return true;
  const unarmed = ["unarmed", "unarmedstrike", "unarmed strike"]
    .includes(String(item.system?.baseWeaponType).toLowerCase())
    || /徒手|^Unarmed Strike$/i.test(item.name ?? "");
  return item.system?.attackType === "weapon"
    && (!unarmed || ability(item.actor, "improvedUnarmedStrike", ["Improved Unarmed Strike", "精通徒手击打"]));
}

export function threatens(source, target, item = null) {
  if (incapacitated(source.actor)) return { value: false, reason: "不能行动，不能威胁目标" };
  const d = distance(source, target);
  if (d == null) return { value: null, reason: "无法确认距离：地图单位或双方高差需确认" };
  if (conditions(source.actor).blind && !blindsight(source, d)) {
    return { value: false, reason: "目盲且没有能感知目标的盲视" };
  }
  const choices = item ? [item] : source.actor.items.filter(i =>
    armed(i) && (i.type === "weapon" || i.system?.actionType === "mwak"));
  let unknown = false;
  const reasons = new Set();
  const feet = value => Number(value.toFixed(2));
  for (const attack of choices) {
    const name = weaponFor(attack)?.name ?? attack.name;
    if (!armed(attack)) {
      reasons.add(`${name}不是当前可用且已装备的近战武器／天然攻击`);
      continue;
    }
    const r = reach(attack);
    if (!r) {
      unknown = true;
      reasons.add(`${name}的触及距离未记录`);
      continue;
    }
    if (r.max <= 0) {
      reasons.add(`${name}的触及为0尺，不能威胁目标`);
      continue;
    }
    if (d <= r.min) {
      reasons.add(r.min > 0
        ? `${name}是长触及武器：目标距离${feet(d)}尺，在${feet(r.min)}尺以内，不能用它威胁目标（最大触及${feet(r.max)}尺）`
        : `${name}与目标占据同一位置，不能自动确认威胁`);
      continue;
    }
    if (d > r.max + 1e-6) {
      reasons.add(`${name}最大触及${feet(r.max)}尺，目标距离${feet(d)}尺，超出范围`);
      continue;
    }
    if (!clearLine(source, target)) {
      reasons.add(`${name}与目标之间的视线被墙壁阻挡`);
      continue;
    }
    if (!clearLine(source, target, "move")) {
      reasons.add(`${name}与目标之间的攻击路径被墙壁阻挡`);
      continue;
    }
    return { value: true };
  }
  return {
    value: unknown ? null : false,
    reason: reasons.size ? [...reasons].join("；") : "没有已装备的可用近战武器或天然攻击"
  };
}

/**
 * Enemies whose threatened squares the mover left during this movement.
 * The result is only an opportunity-attack reminder; it never rolls or
 * consumes the attacker's reaction.
 */
export function movementThreats(document, movement) {
  const mover = document.object;
  if (!mover?.actor || !canvas.grid?.size) return [];
  const path = [movement.origin, ...movement.passed.waypoints];
  const cell = point => `${Math.floor((point.x + mover.w / 2) / canvas.grid.size)}:${Math.floor((point.y + mover.h / 2) / canvas.grid.size)}`;
  const departed = path.slice(0, -1).filter((point, index) => cell(point) !== cell(path[index + 1]));
  const at = point => ({
    actor: mover.actor, x: point.x, y: point.y, w: mover.w, h: mover.h,
    document: { elevation: point.elevation }
  });
  return (canvas.tokens?.placeables ?? []).filter(enemy => enemy.actor && enemy.id !== document.id
    && Number(enemy.document?.disposition) * Number(document.disposition) < 0
    && !enemy.actor.items.some(item => key(item) === "common-total-defense" && effectIsActive(item))
    && departed.some(point => threatens(enemy, at(point)).value === true));
}

function opposite(a, b, target) {
  const left = target.x, right = target.x + target.w;
  const top = target.y, bottom = target.y + target.h;
  const dx = b.x - a.x, dy = b.y - a.y, epsilon = 1e-6;
  const between = (v, min, max) => v >= min - epsilon && v <= max + epsilon;
  if (between(a.x, left, right) && between(a.y, top, bottom)
    || between(b.x, left, right) && between(b.y, top, bottom)) return false;
  if (dx !== 0) {
    const t1 = (left - a.x) / dx, t2 = (right - a.x) / dx;
    if (between(t1, 0, 1) && between(t2, 0, 1)
      && between(a.y + t1 * dy, top, bottom) && between(a.y + t2 * dy, top, bottom)) return true;
  }
  if (dy !== 0) {
    const t1 = (top - a.y) / dy, t2 = (bottom - a.y) / dy;
    if (between(t1, 0, 1) && between(t2, 0, 1)
      && between(a.x + t1 * dx, left, right) && between(a.x + t2 * dx, left, right)) return true;
  }
  return false;
}

export function flank(source, target, item) {
  if (item.system?.actionType !== "mwak") return { value: false, reason: "远程攻击不形成夹击" };
  if (target.actor.system?.attributes?.creatureType === "ooze" || elemental(target.actor)) {
    return { value: false, reason: "目标类型不能被夹击" };
  }
  if (canvas.scene.grid.type !== CONST.GRID_TYPES.SQUARE) {
    return { value: null, reason: "此地图不是方格地图，夹击待GM裁定" };
  }
  if (improved(target.actor)) {
    const defender = dodgeClassLevels(target.actor);
    if (!defender) return { value: null, reason: "精通直觉闪避的相关职业等级未记录" };
    if (rogueLevels(source.actor) < defender + 4) {
      return { value: false, reason: "精通直觉闪避阻止夹击" };
    }
  }
  const ownThreat = threatens(source, target, item);
  if (ownThreat.value !== true) return { value: ownThreat.value, reason: `攻击者：${ownThreat.reason}` };
  const disposition = Number(source.document?.disposition ?? 0);
  const sameSide = value => {
    const other = Number(value ?? 0);
    return other === disposition || (other > 0 && disposition > 0) || (other < 0 && disposition < 0);
  };
  let unknown = false;
  const failures = new Set();
  for (const ally of canvas.tokens.placeables) {
    if (ally.id === source.id || ally.id === target.id || !ally.actor
      || !sameSide(ally.document?.disposition)) continue;
    if (!game.user.isGM && (!ally.isVisible || ally.document?.hidden)) continue;
    const positions = centers(source).some(p => centers(ally).some(q => opposite(p, q, target)));
    if (!positions) continue;
    const threat = threatens(ally, target);
    unknown ||= threat.value === null;
    const name = ally.document?.name ?? ally.actor.name;
    if (threat.value === true) return { value: true, reason: `${name}从相对边威胁目标` };
    failures.add(`${name}：${threat.reason}`);
  }
  return {
    value: unknown ? null : false,
    reason: failures.size
      ? [...failures].join("；")
      : disposition === 0
        ? "中立Token没有站在目标相对边的同阵营同伴；夹击待GM确认"
        : "没有站在目标相对边／角的同伴"
  };
}

function detectionModes(observer) {
  const modes = observer.document?.detectionModes ?? {};
  return Array.isArray(modes) ? modes : Object.entries(modes).map(([id, mode]) => ({ ...mode, id }));
}

function detectionVisibility(observer, target, ids) {
  const vision = observer.vision;
  if (!vision?.active) return null;
  const level = canvas.scene.levels?.get(target.document?.level);
  if (!level) return null;
  const points = target.document.getVisibilityTestPoints?.() ?? [];
  let checked = false;
  for (const mode of detectionModes(observer)) {
    if (!mode.enabled || !ids.includes(mode.id)) continue;
    const detector = CONFIG.Canvas?.detectionModes?.[mode.id];
    if (!detector?.testVisibility) continue;
    checked = true;
    const config = { object: target, level, tests: points.map(point => ({ point, level, los: new Map() })) };
    if (detector.testVisibility(vision, mode, config)) return true;
  }
  return checked ? false : null;
}

function blindsight(observer, d) {
  if (d == null) return false;
  const range = Number(observer.actor.system?.attributes?.senses?.blindsight) || 0;
  const unit = feetUnit();
  return (range > 0 && d <= range)
    || (unit && detectionModes(observer).some(m =>
      m.id === "blindSight" && m.enabled && Number(m.range) > 0 && d <= Number(m.range) / unit));
}

function detectsInvisible(observer, target, d) {
  if (!clearLine(observer, target)) return false;
  if (hasVisibilityDetection(observer.actor, "seeInvisibility")
    || hasVisibilityDetection(observer.actor, "trueSeeing")) return true;
  const senses = observer.actor.system?.attributes?.senses ?? {};
  if (d != null && [senses.blindsight, senses.truesight].some(r => Number(r) > 0 && d <= Number(r))) return true;
  if (blindsight(observer, d)) return true;
  const modes = detectionModes(observer).filter(m => m.id === "seeInvisibility" && m.enabled);
  return modes.length ? detectionVisibility(observer, target, ["seeInvisibility"]) : false;
}

export function sight(source, target, d = distance(source, target)) {
  if (!clearLine(source, target)) return { value: false, reason: "墙壁阻挡视线" };
  if (blindsight(source, d)) return { value: true };
  if (conditions(source.actor).blind) return { value: false, reason: "攻击者目盲，不能看清要害" };
  if (conditions(target.actor).invisible && !isOutlined(target.actor)) {
    const detection = detectsInvisible(source, target, d);
    if (detection !== true) {
      return {
        value: detection,
        reason: detection === null ? "识破隐形的视野未启用，待GM裁定" : "不能看见隐形目标"
      };
    }
  }
  const area = visibilitySightObstruction(source, target);
  if (area.blocked) return { value: false, reason: area.reason };
  if (!canvas.scene.tokenVision) {
    return { value: true, concealment: area.concealment, reason: area.reason };
  }
  const visible = detectionVisibility(source, target, ["basicSight", "lightPerception", "seeInvisibility", "blindSight"]);
  return visible === true
    ? { value: true, concealment: area.concealment, reason: area.reason }
    : visible === false
      ? { value: false, reason: "攻击者不能通过自身视野看清目标" }
      : { value: null, reason: "攻击Token视野或地图楼层未记录，能否看清待GM裁定" };
}

function firstTurn(target) {
  const combat = game.combat;
  const record = combat?.getFlag?.(MODULE_ID, "sneakInitiative");
  if (!combat?.started || combat.scene?.id !== canvas.scene.id || combat.round !== 1 || !record) return false;
  const combatant = combat.turns?.find(c => c.tokenId === target.id);
  return Boolean(combatant && record.roster.includes(combatant.id)
    && !record.acted.includes(combatant.id)
    && combat.turns.indexOf(combatant) > combat.turn);
}

export function deniedDex(source, target, d = distance(source, target)) {
  const c = conditions(target.actor);
  if (["helpless", "paralyzed", "stunned", "unconscious", "pinned", "cowering"].some(k => c[k])
    || (c.blind && !blindsight(target, d))
    || flag(target.actor, "loseDexToAC")) return "目标失去敏捷防御";
  // 3.5 grappling denies Dexterity only against creatures outside that grapple.
  if (c.grappled && !conditions(source.actor).grappled) return "目标正被他人擒抱";
  if (!uncanny(target.actor) && (c.flatFooted || firstTurn(target))) {
    return "目标措手不及／尚未轮到首次行动";
  }
  if (!uncanny(target.actor) && conditions(source.actor).invisible && !isOutlined(source.actor)) {
    const detection = detectsInvisible(target, source, d);
    if (detection === null) return { pending: true, reason: "目标有识破隐形能力，但其视野未启用，待GM裁定" };
    if (detection === false) return "目标不能看见隐形攻击者";
  }
  return null;
}

export function evaluateSneak(item, context = {}) {
  const actor = item.actor;
  const result = {
    eligible: false, flanking: false, flankingReason: "", flankingPending: false,
    dice: dice(actor), reason: "", pending: false
  };
  const stop = (reason, pending = false) => ({ ...result, reason, pending });
  if (!supported(item)) return stop("本次不是带伤害的武器攻击");
  const targetIds = context.targetIds ?? currentTargetIds();
  if (targetIds.length !== 1) return stop("请只指定一个目标；多目标攻击须分别结算", true);
  const source = actorToken(actor, context.sourceId);
  const target = canvas.tokens?.get?.(targetIds[0])
    ?? canvas.tokens?.placeables?.find(token => token.id === targetIds[0]);
  if (!source || !target?.actor || source.id === target.id) {
    return stop("无法唯一确定攻击者与目标Token", true);
  }
  result.targetId = target.id;
  if (incapacitated(actor)) return stop("攻击者不能行动");
  const mode = game.user.isGM ? context.mode ?? "auto" : context.mode === "off" ? "off" : "auto";
  if (mode === "gm-flank") {
    return {
      ...result, eligible: result.dice > 0, flanking: item.system.actionType === "mwak",
      flankingReason: "GM裁定本次夹击",
      reason: result.dice > 0 ? "GM裁定本次夹击且符合全部偷袭条件" : "GM裁定本次夹击；没有可用的原生偷袭伤害骰"
    };
  }
  if (mode === "gm-eligible") {
    let f = { value: null, reason: "地图夹击判定接口不可用" };
    try { f = flank(source, target, item); } catch (error) { console.error(MODULE_ID, error); }
    return {
      ...result, eligible: result.dice > 0, flanking: f.value === true,
      flankingReason: f.reason, flankingPending: f.value === null,
      reason: result.dice > 0 ? "GM裁定本次符合全部偷袭条件" : "没有可用的原生偷袭伤害骰，不能凭裁定增加骰数"
    };
  }
  let f;
  try {
    f = typeof context.flanking === "boolean"
      ? {
        value: context.flanking && item.system.actionType === "mwak",
        reason: context.flanking ? "本次攻击窗口已指定夹击" : "本次攻击窗口已取消夹击"
      }
      : flank(source, target, item);
  } catch (error) {
    console.error(MODULE_ID, "夹击判定程序错误", error);
    f = { value: null, reason: "自动夹击判定发生程序错误", error: true };
  }
  result.flanking = f.value === true;
  result.flankingReason = f.reason;
  result.flankingPending = f.value === null;
  result.flankingError = Boolean(f.error);
  if (mode === "off") return stop("本次关闭偷袭");
  if (result.dice <= 0) {
    return stop(sneakKnown(actor)
      ? "已有偷袭能力，但系统偷袭骰数为0；请由GM刷新客户端完成旧职业数据修复"
      : "没有偷袭能力", sneakKnown(actor));
  }
  try {
    const d = distance(source, target);
    if (d == null) return stop("地图距离单位未识别或双方高差需GM裁定", true);
    if (item.system.actionType === "rwak" && d > 30 + 1e-6) return stop("远程偷袭超出30尺");
    if (item.system.actionType === "mwak") {
      const r = reach(item);
      if (!r) return stop("近战触及未记录", true);
      if (d > r.max + 1e-6 || (r.min > 0 && d <= r.min)) return stop("目标不在本次武器的触及范围内");
      if (!clearLine(source, target, "move")) return stop("墙壁阻挡攻击；特殊障碍待GM裁定", true);
    }
    const inherent = Boolean(item.system.nonLethal || item.system.nonLethalNoPenalty);
    if (context.nonLethal && !inherent) return stop("致命武器改作非致命攻击不能偷袭");
    const concealment = Number(target.actor.system?.attributes?.concealment?.total) || 0;
    if (concealment >= 1 && !blindsight(source, d)) return stop("3R偷袭不能对隐蔽目标使用");
    const type = target.actor.system?.attributes?.creatureType;
    if (elemental(target.actor) || ["undead", "construct", "ooze", "plant"].includes(type)) {
      return stop("3R规则下该生物类型免疫偷袭");
    }
    if (target.actor.system?.traits?.incorporeal) return stop("虚体的精准伤害例外须GM裁定", true);
    if (target.actor.system?.combinedResistances?.some(r => r.uid === "damage-precision" && r.immunity)) {
      return stop("目标免疫精准伤害");
    }
    const visible = sight(source, target, d);
    if (visible.value !== true) return stop(visible.reason, visible.value === null);
    if ((visible.concealment ?? 0) > 0) {
      return stop(visible.reason, false);
    }
    const denial = deniedDex(source, target, d);
    if (denial?.pending && !result.flanking) return stop(denial.reason, true);
    if (typeof denial === "string" || result.flanking) {
      return { ...result, eligible: true, reason: typeof denial === "string" ? denial : f.reason };
    }
    return stop(f.reason, f.value === null);
  } catch (error) {
    console.error(MODULE_ID, "偷袭判定程序错误", error);
    return { ...stop("自动偷袭判定发生程序错误，本次未加入偷袭伤害", true), error: true };
  }
}

export function prepareSneakAttack(chat, options) {
  if (options.critical || !supported(chat.item)) return options;
  const context = chat.rollData.threeRSneak ?? {};
  let result;
  try {
    result = evaluateSneak(chat.item, context);
  } catch (error) {
    console.error(MODULE_ID, "偷袭判定程序错误", error);
    result = {
      eligible: false, flanking: false, pending: true, error: true, flankingError: true,
      reason: "自动攻击判定发生程序错误，本次未加入自动加值或偷袭伤害"
    };
  }
  chat._threeRSneak = result;
  // Replace the native aggregate once; critical confirmation inherits these extra parts.
  const extra = (options.extraParts ?? []).filter(p => p.part !== "@flanking" && !p.threeRFlanking);
  chat.rollData.flanking = result.flanking ? 2 : 0;
  chat.rollData.attackToggles = { ...chat.rollData.attackToggles, flanking: result.flanking };
  if (result.flanking) extra.push({ part: "2", value: 2, source: "无名加值", threeRFlanking: true });
  return { ...options, extraParts: extra };
}

export function sneakDamage(chat, options) {
  const result = chat._threeRSneak;
  if (!result?.eligible || chat.attack?.isFumble || options.multiattack > 0) return;
  options.extraParts = [
    ...(options.extraParts ?? []),
    [`${result.dice}d6`, "精准伤害", "damage-precision", "偷袭"]
  ];
}

function verdict(result, attack) {
  const notes = [];
  if (result.flanking) notes.push("夹击：+2无名加值");
  let precision = false;
  try {
    precision = JSON.parse(attack.normalDamage || "[]").some(roll =>
      roll.damageTypeUid === "damage-precision" && roll.source === "偷袭");
  } catch { /* Old cards may not have readable damage. */ }
  if (result.eligible && !attack.attack?.isFumble && precision) {
    notes.push(`偷袭：额外${result.dice}d6精准伤害（命中后结算，不乘重击）`);
  }
  return notes.length ? `${notes.join("。")}。` : "";
}

export function finishSneakAttack(chat, options) {
  if (!options.critical && chat._threeRSneak) chat.attack.threeRSneak = { ...chat._threeRSneak };
}

const openAttacks = new Set();
const dialogAttacks = new WeakMap();
const attackForms = new WeakMap();

function attackDialog(app, html) {
  const root = html?.nodeType === 1 ? html : html?.[0] ?? html;
  const form = root?.matches?.("form.attack-form") ? root : root?.querySelector?.("form.attack-form");
  if (!form) return;
  let context = dialogAttacks.get(app);
  if (!context) {
    const title = app.data?.title ?? app.title;
    const candidates = [...openAttacks].filter(c => !c.dialog && c.title === title);
    if (candidates.length !== 1) return;
    context = candidates[0];
    context.dialog = app;
    dialogAttacks.set(app, context);
  }
  if (attackForms.has(form)) return;
  const item = context.item;
  const source = actorToken(context.actor);
  const state = { sourceId: source?.id };
  attackForms.set(form, state);
  const box = form.querySelector('[name="flanking"]');
  if (!box) return;
  let note = form.querySelector(".easy-three-r-flank-note");
  if (!note) {
    note = document.createElement("p");
    note.className = "easy-three-r-flank-note";
    note.style.cssText = "margin: 2px 0 6px; font-size: 12px; opacity: 0.85;";
    (box.closest(".form-group") ?? box.parentElement)?.after?.(note);
  }
  const refresh = () => {
    const rawTargets = form.querySelector('[name="target-ids"]')?.value ?? "";
    const targetIds = rawTargets.trim() ? rawTargets.split(";").filter(Boolean)
      : currentTargetIds();
    let result;
    try {
      result = evaluateSneak(item, {
        ...state, targetIds,
        nonLethal: Boolean(form.querySelector('[name="nonLethal"]')?.checked)
      });
    } catch (error) {
      console.error(MODULE_ID, "攻击窗口判定程序错误", error);
      result = { flankingError: true, flankingReason: "自动夹击判定发生程序错误" };
    }
    box.checked = Boolean(result.flanking);
    box.title = result.flankingReason
      || "自动判断夹击；可使用原有勾选指定本次夹击，偷袭仍检查其他条件";
    note.textContent = `夹击判定：${result.flanking ? "已勾选" : "未勾选"}${result.flankingReason ? ` — ${result.flankingReason}` : ""}`;
  };
  form.addEventListener("change", event => {
    if (event.target === box) state.flanking = box.checked;
    refresh();
  });
  refresh();
}

let installed = false;

export async function installSneakRules() {
  if (installed) return;
  const [{ ItemUse }, { ChatAttack }] = await Promise.all([
    import("../../../../systems/D35E/module/item/extensions/use.js"),
    import("../../../../systems/D35E/module/item/chat/chatAttack.js")
  ]);
  installed = true;
  Hooks.on("D35E.ChatAttack.preAddDamage", (chatAttack, options) => {
    sneakDamage(chatAttack, options);
  });
  const addAttack = ChatAttack.prototype.addAttack;
  ChatAttack.prototype.addAttack = async function(options = {}) {
    const prepared = prepareSneakAttack(this, options);
    const result = await addAttack.call(this, prepared);
    finishSneakAttack(this, prepared);
    return result;
  };
  Hooks.on("D35E.ItemRolls.postRollDamage", (item, rolls) => {
    for (const roll of rolls) {
      if (roll.damageTypeUid === "damage-precision" && roll.source === "偷袭") {
        roll.damageType = "精准伤害";
      }
    }
  });
  const rollAttack = ItemUse.prototype.rollAttack;
  ItemUse.prototype.rollAttack = function(fullAttack, form, temporaryItem, actor, data, ...rest) {
    if (!supported(this.item)) return rollAttack.call(this, fullAttack, form, temporaryItem, actor, data, ...rest);
    const root = form?.nodeType === 1 ? form : form?.[0] ?? form;
    const attackForm = root?.matches?.("form.attack-form") ? root : root?.querySelector?.("form.attack-form");
    const state = attackForms.get(attackForm);
    const rawIds = root?.querySelector?.('[name="target-ids"]')?.value ?? "";
    const copy = foundry.utils.deepClone(data);
    copy.threeRSneak = {
      sourceId: state?.sourceId ?? actorToken(actor)?.id,
      targetIds: rawIds.trim() ? rawIds.split(";").filter(Boolean) : currentTargetIds(),
      nonLethal: Boolean(root?.querySelector?.('[name="nonLethal"]')?.checked),
      mode: "auto",
      flanking: state ? state.flanking : root?.querySelector?.('[name="flanking"]')?.checked ? true : undefined
    };
    return rollAttack.call(this, fullAttack, form, temporaryItem, actor, copy, ...rest);
  };
  const useAttack = ItemUse.prototype.useAttack;
  ItemUse.prototype.useAttack = async function(options = {}, actor = this.item.actor, ...rest) {
    if (!supported(this.item) || options.skipDialog || (actor && actor.uuid !== this.item.actor.uuid)) {
      return useAttack.call(this, options, actor, ...rest);
    }
    const owner = actor ?? this.item.actor;
    const context = {
      item: this.item, actor: owner,
      title: `${game.i18n.localize("D35E.Use")}: ${this.item.name} - ${owner.name}`
    };
    openAttacks.add(context);
    try {
      return await useAttack.call(this, options, actor, ...rest);
    } finally {
      openAttacks.delete(context);
    }
  };
  Hooks.on("renderDialog", (app, html) => {
    try { attackDialog(app, html); } catch (error) { console.error(MODULE_ID, "攻击窗口", error); }
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!message.isContentVisible
      || message.flags?.D35E?.template !== "systems/D35E/templates/chat/attack-roll.html") return;
    const root = html?.[0] ?? html;
    const rows = root?.querySelectorAll?.(".chat-attack");
    if (!rows) return;
    const attacks = message.flags.D35E.chatTemplateData?.attacks ?? [];
    attacks.forEach((attack, i) => {
      const result = attack.attack?.threeRSneak;
      const row = rows[i];
      if (!result || !row || row.querySelector(".easy-three-r-sneak-result")) return;
      const text = verdict(result, attack);
      if (!text) return;
      const note = document.createElement("p");
      note.className = "easy-three-r-sneak-result";
      note.textContent = text;
      row.append(note);
    });
  });
  Hooks.on("updateCombat", (combat, change) => {
    // D35E also emits updateCombat with the current combatant (possibly null) after removing buffs.
    if (game.users.activeGM?.id !== game.user.id || !change || !("round" in change || "turn" in change)) return;
    if (!combat.started) {
      if (combat.getFlag(MODULE_ID, "sneakInitiative")) {
        combat.unsetFlag(MODULE_ID, "sneakInitiative").catch(error => console.error(MODULE_ID, error));
      }
      return;
    }
    const old = combat.getFlag(MODULE_ID, "sneakInitiative");
    if (!old && (combat.round !== 1 || combat.turn !== 0)) return;
    const record = old ?? { roster: combat.turns.map(c => c.id), acted: [] };
    const passed = combat.round > 1
      ? record.roster
      : combat.turns.slice(0, combat.turn + 1).map(c => c.id);
    const acted = [...new Set([...record.acted, ...passed])];
    combat.setFlag(MODULE_ID, "sneakInitiative", { roster: record.roster, acted })
      .catch(error => console.error(MODULE_ID, error));
  });
}

export const sneakRuleHelpers = {
  supported, dice, flank, threatens, distance, reach, armed,
  evaluateSneak, prepareSneakAttack, sneakDamage, finishSneakAttack
};
