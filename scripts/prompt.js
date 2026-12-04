import { MOD_ID, ICONS, KIND_ICONS } from "./constants.js";
import { t, esc, bgUrl } from "./i18n.js";
import { dieSVG } from "./dice.js";
import { rollFor, modFor, signed, adapter } from "./adapters.js";
import { report, pendingFor, promptDataFrom, setting, portraitOf } from "./requests.js";

/* Aviso do jogador: um cartão que entra no centro da tela com o dado girando,
 * o teste pedido, a CD (se o Mestre mostrar) e o botão de rolar.
 * "Depois" guarda o pedido numa plaquinha no canto, e o chat também tem o botão. */

const QUEUE = [];
const DISMISSED = new Set(); // "Depois" nesta sessão
let current = null;
let root = null;

function host() {
  if (root?.isConnected) return root;
  root = document.createElement("div");
  root.id = "grr-stage";
  root.innerHTML = `<div class="grr-veil"></div><div class="grr-slot"></div><button type="button" class="grr-tray" hidden></button>`;
  document.body.appendChild(root);
  root.querySelector(".grr-tray").addEventListener("click", () => openPending());
  return root;
}

const fortuneText = (adv) => {
  if (adv === "advantage") return adapter()?.fortuneLabels ? t("GRR.Fortune") : t("GRR.Advantage");
  if (adv === "disadvantage") return adapter()?.fortuneLabels ? t("GRR.Misfortune") : t("GRR.Disadvantage");
  return "";
};

/** Chips com CD, fortuna, bônus e secreto. */
export function chipsHTML(d, { gm = false } = {}) {
  const chips = [];
  if (d.dc && (d.showDC || gm)) chips.push(`<span class="grr-chip dc${d.showDC ? "" : " hidden-dc"}"><i class="fa-solid fa-bullseye"></i> ${esc(t("GRR.DCShort"))} ${d.dc}${!d.showDC && gm ? ` <i class="fa-solid fa-eye-slash" data-tooltip="${esc(t("GRR.HiddenDC"))}"></i>` : ""}</span>`);
  const f = fortuneText(d.advantage);
  if (f) chips.push(`<span class="grr-chip ${d.advantage}"><i class="fa-solid ${d.advantage === "advantage" ? "fa-angles-up" : "fa-angles-down"}"></i> ${esc(f)}</span>`);
  if (d.bonus) chips.push(`<span class="grr-chip bonus"><i class="fa-solid fa-plus-minus"></i> ${esc(signed(d.bonus))}</span>`);
  if (d.secret) chips.push(`<span class="grr-chip secret"><i class="fa-solid fa-user-secret"></i> ${esc(t("GRR.Secret"))}</span>`);
  return chips.join("");
}

function cardHTML(d) {
  const fate = d.type === "fate-roll";
  const actor = game.user.character;
  const mod = !fate && actor ? modFor(actor, d.kind, d.slug) : null;
  const icon = fate ? "fa-dice" : (ICONS[d.slug] ?? KIND_ICONS[d.kind] ?? "fa-dice-d20");
  const title = fate ? t("GRR.Fate.Title") : d.label;
  const kicker = fate ? t("GRR.Prompt.FateKicker", { die: d.die }) : t("GRR.Prompt.Kicker");
  const img = portraitOf(game.user);
  return `
  <div class="grr-prompt ${fate ? "fate" : ""}" role="dialog" aria-label="${esc(title)}">
    <div class="grr-prompt-runes"></div>
    <div class="grr-prompt-die">${dieSVG(fate ? d.die : "d20", { cls: "spin" })}</div>
    <div class="grr-prompt-body">
      <div class="grr-prompt-kicker"><i class="fa-solid fa-crown"></i> ${esc(kicker)}</div>
      <div class="grr-prompt-title"><i class="fa-solid ${icon}"></i> <span>${esc(title)}</span></div>
      ${fate ? `<div class="grr-prompt-sub">${esc(t("GRR.Prompt.FateSub", { die: d.die }))}</div>` : ""}
      <div class="grr-chips">${chipsHTML(d)}</div>
      ${d.note ? `<blockquote class="grr-prompt-note">${esc(d.note)}</blockquote>` : ""}
      ${!fate && actor ? `
      <div class="grr-prompt-who">
        <span class="grr-face" style="background-image:url('${bgUrl(img)}')"></span>
        <span class="grr-who-name">${esc(actor.name)}</span>
        ${mod != null ? `<span class="grr-who-mod">${esc(signed(mod))}</span>` : ""}
      </div>` : ""}
      <div class="grr-prompt-actions">
        <button type="button" class="grr-btn-later"><i class="fa-solid fa-hourglass-half"></i> ${esc(t("GRR.Prompt.Later"))}</button>
        <button type="button" class="grr-btn-roll"><i class="fa-solid fa-dice-d20"></i> ${esc(t(fate ? "GRR.Prompt.RollDie" : "GRR.Prompt.Roll", { die: d.die }))}</button>
      </div>
    </div>
  </div>`;
}

function chime() {
  if (!setting("sound", true)) return;
  try {
    const AH = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
    AH?.play({ src: "sounds/notify.wav", volume: 0.5, autoplay: true, loop: false }, false);
  } catch { /* sem som */ }
}

/** Entrada pelo socket (ou pelo botão do chat). */
export function enqueue(d, { quiet = false } = {}) {
  if (!d || d.targetUserId !== game.user.id) return;
  if (current?.messageId && current.messageId === d.messageId) return;
  if (QUEUE.some(q => q.messageId && q.messageId === d.messageId)) return;
  QUEUE.push(d);
  if (!quiet) chime();
  if (!current) next();
  updateTray();
}

function next() {
  current = QUEUE.shift() ?? null;
  const r = host();
  const slot = r.querySelector(".grr-slot");
  if (!current) { r.classList.remove("open"); slot.innerHTML = ""; updateTray(); return; }
  slot.innerHTML = cardHTML(current);
  r.classList.toggle("dim", setting("dimScreen", true));
  void r.offsetWidth;
  r.classList.add("open");
  const card = slot.querySelector(".grr-prompt");
  card.querySelector(".grr-btn-roll").addEventListener("click", () => doRoll(card));
  card.querySelector(".grr-btn-later").addEventListener("click", () => later(card));
  updateTray();
}

function leave(card, cls) {
  return new Promise(res => {
    card.classList.add(cls);
    setTimeout(res, cls === "rolled" ? 520 : 320);
  });
}

async function later(card) {
  const d = current;
  if (d?.messageId) { DISMISSED.add(d.messageId); report(d.messageId, { status: "later" }); }
  await leave(card, "away");
  next();
}

async function doRoll(card) {
  const d = current;
  if (!d || card.classList.contains("busy")) return;
  card.classList.add("busy");
  let out;
  try {
    if (d.type === "fate-roll") {
      const roll = await new Roll(`1${d.die}`).evaluate();
      await roll.toMessage({ speaker: ChatMessage.getSpeaker({ user: game.user }), flavor: t("GRR.Fate.Flavor", { die: d.die }) }, { rollMode: d.secret ? "blindroll" : undefined });
      out = { ok: true, result: { total: roll.total, degree: null, d20: roll.total } };
    } else {
      const actor = game.user.character;
      if (!actor) { ui.notifications.error(t("GRR.Err.NoCharacter")); card.classList.remove("busy"); return; }
      // Some da frente para a janela do sistema aparecer limpa.
      host().classList.add("hold");
      out = await rollFor(actor, d);
      host().classList.remove("hold");
    }
  } catch (err) {
    console.error(`${MOD_ID} | rolagem`, err);
    out = { ok: false };
    host().classList.remove("hold");
  }
  if (!out.ok) { ui.notifications.error(t("GRR.Err.RollFailed")); card.classList.remove("busy"); return; }
  if (out.cancelled) { card.classList.remove("busy"); return; }
  if (d.messageId) report(d.messageId, { status: "rolled", ...(out.result ?? {}) });
  await leave(card, "rolled");
  next();
}

/** O Mestre encerrou: some com o aviso. */
export function cancel(messageId) {
  for (let i = QUEUE.length - 1; i >= 0; i--) if (QUEUE[i].messageId === messageId) QUEUE.splice(i, 1);
  if (current?.messageId === messageId) {
    const card = root?.querySelector(".grr-prompt");
    if (card) leave(card, "away").then(next); else next();
  }
  updateTray();
}

/** Reabre o que ficou para depois. */
export function openPending({ onlyNew = false } = {}) {
  for (const { message, req, tg } of pendingFor()) {
    if (onlyNew && (tg.status !== "pending" || DISMISSED.has(message.id))) continue;
    enqueue(promptDataFrom(message, req, tg), { quiet: onlyNew ? false : true });
  }
}

export function updateTray() {
  if (game.user.isGM) return;
  const r = host();
  const tray = r.querySelector(".grr-tray");
  const n = pendingFor().filter(p => p.message.id !== current?.messageId && !QUEUE.some(q => q.messageId === p.message.id)).length;
  tray.hidden = !n || !!current;
  tray.innerHTML = `${dieSVG("d20", { label: "" })}<span>${esc(t(n === 1 ? "GRR.Tray.One" : "GRR.Tray.Many", { n }))}</span>`;
}
