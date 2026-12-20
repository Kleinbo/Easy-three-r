// Single source of truth for the merged module.
export const MODULE_ID = "easy-three-r";
export const MODULE_VERSION = "0.1.7-test";
export const SYSTEM_ID = "D35E";
export const ROUND_SECONDS = 6;

export const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
