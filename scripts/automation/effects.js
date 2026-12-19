import { MODULE_ID, ROUND_SECONDS } from "../constants.js";
import { timer } from "../time.mjs";

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

export const effectKey = item => item?.flags?.[MODULE_ID]?.key;

/**
 * Build a D35E buff item carrying the unified Easy 3R timer data.
 * seconds = null creates a permanent/untimed buff; a positive number creates
 * a buff that the timeline expiry queue can remove when it expires.
 */
export function timedBuffData({
  name,
  key,
  seconds = null,
  changes = [],
  img = "icons/svg/aura.svg",
  description = null,
  extra = {}
} = {}) {
  if (!name || !key) throw new Error("timedBuffData 需要 name 与 key。");
  if (seconds != null && (!Number.isFinite(seconds) || seconds <= 0)) {
    throw new Error(`${name}的持续时间无效，未创建效果。`);
  }
  const now = game.time.worldTime;
  const timed = Number.isFinite(seconds) && seconds > 0;
  const total = timed ? seconds / ROUND_SECONDS : 0;
  const html = description ?? `<p>${escapeHtml(name)}</p>`;
  return {
    name,
    type: "buff",
    img,
    system: {
      active: true,
      buffType: "temp",
      changes: changes.map(row => [...row]),
      level: Number(extra.cl) > 0 ? Number(extra.cl) : 0,
      description: { value: html },
      timeline: {
        enabled: timed,
        total,
        formula: timed ? String(total) : "",
        elapsed: 0,
        deleteOnExpiry: timed
      }
    },
    flags: {
      [MODULE_ID]: {
        ...extra,
        key,
        ...(timed ? {
          timer: timer(now, seconds),
          expiresAt: now + seconds,
          nativeTimerVersion: 1
        } : {})
      }
    }
  };
}

/**
 * Replace one timed automation buff on an actor and return the created item.
 * By default every buff with the same automation key is replaced; pass
 * `{ matches: [(item, data) => boolean] }` for narrower replacement.
 */
export async function replaceTimedBuff(actor, spec, { matches = [] } = {}) {
  if (!actor?.createEmbeddedDocuments) throw new Error("缺少角色，无法施加效果。");
  const data = spec?.flags?.[MODULE_ID]?.key ? spec : timedBuffData(spec);
  const key = effectKey(data);
  const previous = actor.items.filter(item => item.type === "buff"
    && effectKey(item) === key
    && matches.every(match => match(item, data)));
  if (previous.length) await actor.deleteEmbeddedDocuments("Item", previous.map(item => item.id));
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);
  return created;
}

export const applyTimedBuff = replaceTimedBuff;

export async function removeTimedEffects(actor, key) {
  const previous = actor?.items?.filter(item => effectKey(item) === key) ?? [];
  if (!previous.length) return 0;
  await actor.deleteEmbeddedDocuments("Item", previous.map(item => item.id));
  return previous.length;
}

export function effectDeadline(item) {
  const marked = item?.flags?.[MODULE_ID];
  const end = marked?.timer?.end ?? marked?.expiresAt;
  return Number.isFinite(end) ? end : null;
}

export function effectIsActive(item, now = Number(game?.time?.worldTime) || 0) {
  if (!["buff", "aura"].includes(item?.type)) return true;
  const deadline = effectDeadline(item);
  return Boolean(item.system?.active) && (deadline === null || deadline > now);
}
