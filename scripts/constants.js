export const MOD_ID = "gm-request-roll";
export const SOCKET = `module.${MOD_ID}`;
export const FLAG = "request";

/** Dados do Dado do Destino. */
export const DICE = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];

/** CD por nível (PF2e, Tabela 10–5 do Guia do Mestre). */
export const PF2E_LEVEL_DC = [14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];

/** Ajustes de dificuldade (PF2e). */
export const PF2E_ADJUST = [
  { id: "veryEasy", mod: -5 },
  { id: "easy", mod: -2 },
  { id: "normal", mod: 0 },
  { id: "hard", mod: 2 },
  { id: "veryHard", mod: 5 },
  { id: "incredible", mod: 10 }
];

/** Ícones por teste (só ícones Font Awesome livres). */
export const ICONS = {
  perception: "fa-eye",
  fortitude: "fa-shield-halved", reflex: "fa-bolt", will: "fa-brain",
  acrobatics: "fa-feather", arcana: "fa-wand-sparkles", athletics: "fa-dumbbell", crafting: "fa-hammer",
  deception: "fa-masks-theater", diplomacy: "fa-handshake", intimidation: "fa-skull", medicine: "fa-kit-medical",
  nature: "fa-leaf", occultism: "fa-moon", performance: "fa-music", religion: "fa-place-of-worship",
  society: "fa-landmark", stealth: "fa-user-ninja", survival: "fa-campground", thievery: "fa-key",
  // dnd5e
  str: "fa-hand-fist", dex: "fa-feather", con: "fa-heart", int: "fa-book", wis: "fa-eye", cha: "fa-comment",
  acr: "fa-feather", ani: "fa-paw", arc: "fa-wand-sparkles", ath: "fa-dumbbell", dec: "fa-masks-theater",
  his: "fa-scroll", ins: "fa-lightbulb", itm: "fa-skull", inv: "fa-magnifying-glass", med: "fa-kit-medical",
  nat: "fa-leaf", prc: "fa-eye", prf: "fa-music", per: "fa-comments", rel: "fa-place-of-worship",
  slt: "fa-hand-sparkles", ste: "fa-user-ninja", sur: "fa-campground"
};

export const KIND_ICONS = { perception: "fa-eye", save: "fa-shield-halved", skill: "fa-star", lore: "fa-book", ability: "fa-dumbbell", fate: "fa-dice" };

/** Cores por grau de sucesso. */
export const DEGREE = [
  { id: "critFail", color: "#b0304a" },
  { id: "fail", color: "#d0643c" },
  { id: "success", color: "#4fbf7a" },
  { id: "critSuccess", color: "#f2c14e" }
];

export const ACCENT = "#8e5bd6";
