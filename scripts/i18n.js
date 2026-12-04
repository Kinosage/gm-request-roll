import { MOD_ID } from "./constants.js";
import { STRINGS } from "./strings.js";

/** Idioma em uso: o escolhido no módulo, ou o do Foundry. Nunca chame t() no topo de um arquivo. */
export function lang() {
  let v = "auto";
  try { v = game.settings.get(MOD_ID, "language"); } catch { /* ainda não registrado */ }
  if (v && v !== "auto" && STRINGS[v]) return v;
  return String(game.i18n?.lang ?? "en").toLowerCase().startsWith("pt") ? "pt-BR" : "en";
}

export function t(key, data) {
  let s = STRINGS[lang()]?.[key] ?? STRINGS.en[key] ?? key;
  if (data) s = s.replace(/\{(\w+)\}/g, (m, k) => (data[k] ?? m));
  return s;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Valor seguro para style="background-image:url('…')". */
export const bgUrl = (src) => esc(String(src ?? "").replace(/'/g, "%27").replace(/"/g, "%22"));
