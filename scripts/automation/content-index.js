import { CN_MODULE_ID, CN_PACKS, packCollection } from "./sources.js";

const packCache = new Map();
const packPromises = new Map();

export function clearContentIndex() {
  packCache.clear();
  packPromises.clear();
}

function compact(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

function extractAliases(name) {
  const text = String(name ?? "").replace(/<[^>]*>/g, " ").normalize("NFKC").toLowerCase();
  const full = compact(text);
  const ascii = (text.match(/[a-z][a-z0-9' -]*/g) ?? [])
    .map(part => compact(part)).filter(Boolean);
  const zh = (text.match(/[\u3400-\u9fff]+/g) ?? []).join("");
  return [...new Set([full, ...ascii, zh].filter(Boolean))];
}

export { extractAliases };

async function loadPack(packName, { refresh = false } = {}) {
  if (!refresh && packCache.has(packName)) return packCache.get(packName);
  if (!refresh && packPromises.has(packName)) return packPromises.get(packName);
  const task = (async () => {
    const collection = packCollection(packName);
    const pack = game.packs?.get?.(collection);
    if (!pack) return [];
    const documents = await pack.getDocuments();
    const entries = documents.map(doc => ({
      pack: packName,
      id: doc.id,
      uuid: doc.uuid ?? `Compendium.${collection}.Item.${doc.id}`,
      name: doc.name,
      type: doc.type ?? doc.documentName ?? "",
      aliases: extractAliases(doc.name)
    }));
    packCache.set(packName, entries);
    return entries;
  })().finally(() => packPromises.delete(packName));
  packPromises.set(packName, task);
  return task;
}

/**
 * Build (or reuse) the name index for the Chinese 3R compendium module.
 * No documents are created or modified.
 */
export async function buildContentIndex({ packs = Object.values(CN_PACKS), refresh = false } = {}) {
  if (refresh) clearContentIndex();
  const groups = await Promise.all(packs.map(packName => loadPack(packName, { refresh })));
  return groups.flat();
}

function entryMatches(entry, queryAliases) {
  return queryAliases.some(alias => entry.aliases.some(candidate =>
    candidate === alias || candidate.includes(alias) || alias.includes(candidate)));
}

export async function findContent(name, { pack = null } = {}) {
  const queryAliases = extractAliases(name);
  if (!queryAliases.length) return null;
  const entries = await buildContentIndex({ packs: pack ? [pack] : Object.values(CN_PACKS) });
  const exact = entries.find(entry => queryAliases.some(alias => entry.aliases.includes(alias)));
  if (exact) return exact;
  return entries.find(entry => entryMatches(entry, queryAliases)) ?? null;
}

export async function searchContent(query, { pack = null, limit = 20 } = {}) {
  const queryAliases = extractAliases(query);
  if (!queryAliases.length) return [];
  const entries = await buildContentIndex({ packs: pack ? [pack] : Object.values(CN_PACKS) });
  return entries.filter(entry => entryMatches(entry, queryAliases)).slice(0, Math.max(1, Number(limit) || 20));
}

export { CN_MODULE_ID };
