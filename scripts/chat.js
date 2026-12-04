import { MOD_ID, ICONS, KIND_ICONS, DEGREE } from "./constants.js";
import { t, esc, bgUrl } from "./i18n.js";
import { dieSVG } from "./dice.js";
import { getRequest, remind, closeRequest, promptDataFrom } from "./requests.js";
import { chipsHTML, enqueue, updateTray } from "./prompt.js";

/* Cartão do pedido no chat: acompanha cada jogador ao vivo
 * (aguardando, depois, rolou), com grau de sucesso e resumo para o Mestre. */

const degreeLabel = (d) => t(`GRR.Degree.${DEGREE[d]?.id}`);

function row(req, tg, gm) {
  const mine = tg.userId === game.user.id;
  const canSee = gm || !req.secret;
  let status, sub = "";
  if (tg.status === "rolled") {
    if (canSee) {
      const deg = Number.isInteger(tg.degree) ? DEGREE[tg.degree] : null;
      const nat = tg.d20 === 20 && req.mode !== "fate" ? " nat20" : tg.d20 === 1 && req.mode !== "fate" ? " nat1" : "";
      status = `<span class="grr-total${nat}" ${deg ? `style="--d:${deg.color}"` : ""}>${tg.total ?? "?"}</span>`;
      sub = deg ? `<small class="grr-degree" style="--d:${deg.color}">${esc(degreeLabel(tg.degree))}</small>` : "";
    } else status = `<span class="grr-done"><i class="fa-solid fa-check"></i> ${esc(t("GRR.Status.Rolled"))}</span>`;
  } else if (tg.status === "closed") {
    status = `<span class="grr-state closed"><i class="fa-solid fa-ban"></i> ${esc(t("GRR.Status.Closed"))}</span>`;
  } else {
    const later = tg.status === "later";
    status = `<span class="grr-state ${later ? "later" : "pending"}">${later ? `<i class="fa-solid fa-hourglass-half"></i> ${esc(t("GRR.Status.Later"))}` : `<span class="grr-dots"><i></i><i></i><i></i></span> ${esc(t("GRR.Status.Pending"))}`}</span>
      ${mine && !req.closed ? `<button type="button" class="grr-card-roll" data-grr-roll><i class="fa-solid fa-dice-d20"></i> ${esc(t("GRR.Prompt.Roll"))}</button>` : ""}`;
  }
  return `<li class="grr-row ${tg.status}${mine ? " mine" : ""}">
    <span class="grr-face" style="background-image:url('${bgUrl(tg.img)}')"></span>
    <span class="grr-row-name"><b>${esc(tg.actorName)}</b>${sub || (tg.actorName !== tg.name ? `<small>${esc(tg.name)}</small>` : "")}</span>
    <span class="grr-row-status">${status}</span>
  </li>`;
}

export function cardHTML(req) {
  const gm = game.user.isGM;
  const fate = req.mode === "fate";
  const icon = fate ? "fa-dice" : (ICONS[req.slug] ?? KIND_ICONS[req.kind] ?? "fa-dice-d20");
  const n = req.targets.length;
  const rolled = req.targets.filter(x => x.status === "rolled").length;
  const counts = [0, 0, 0, 0];
  for (const x of req.targets) if (x.status === "rolled" && Number.isInteger(x.degree)) counts[x.degree]++;
  const showCounts = (gm || !req.secret) && counts.some(Boolean);
  const done = rolled === n;
  return `
  <div class="grr-card${fate ? " fate" : ""}${done ? " done" : ""}${req.closed ? " closed" : ""}" data-grr="${esc(req.id)}">
    <header class="grr-card-head">
      <div class="grr-card-die">${dieSVG(fate ? req.die : "d20")}</div>
      <div class="grr-card-titles">
        <div class="grr-card-kicker">${esc(t(fate ? "GRR.Fate.Title" : "GRR.Chat.Kicker"))}</div>
        <div class="grr-card-title"><i class="fa-solid ${icon}"></i> ${esc(fate ? req.die : req.label)}</div>
      </div>
    </header>
    ${chipsHTML(req, { gm }) ? `<div class="grr-chips">${chipsHTML(req, { gm })}</div>` : ""}
    ${req.note ? `<blockquote class="grr-card-note">${esc(req.note)}</blockquote>` : ""}
    <ul class="grr-rows">${req.targets.map(x => row(req, x, gm)).join("")}</ul>
    <footer class="grr-card-foot">
      <div class="grr-progress"><span style="width:${n ? (rolled / n) * 100 : 0}%"></span></div>
      <div class="grr-card-sum">
        <span>${esc(t("GRR.Chat.Progress", { rolled, n }))}</span>
        ${showCounts ? `<span class="grr-counts">${[3, 2, 1, 0].filter(d => counts[d]).map(d => `<span style="--d:${DEGREE[d].color}" data-tooltip="${esc(degreeLabel(d))}">${counts[d]}</span>`).join("")}</span>` : ""}
      </div>
      ${gm && !req.closed && !done ? `<div class="grr-card-gm">
        <button type="button" data-grr-remind><i class="fa-solid fa-bell"></i> ${esc(t("GRR.Chat.Remind"))}</button>
        <button type="button" data-grr-close><i class="fa-solid fa-flag-checkered"></i> ${esc(t("GRR.Chat.Close"))}</button>
      </div>` : ""}
    </footer>
  </div>`;
}

function onRender(message, html) {
  const req = getRequest(message);
  if (!req) return;
  const el = html instanceof HTMLElement ? html : html?.[0];
  if (!el) return;
  el.classList.add("grr-message");
  const holder = el.querySelector(".grr-card") ?? el.querySelector(".message-content");
  if (!holder) return;
  const wrap = document.createElement("div");
  wrap.innerHTML = cardHTML(req).trim();
  const card = wrap.firstElementChild;
  if (holder.classList.contains("grr-card")) holder.replaceWith(card); else { holder.innerHTML = ""; holder.appendChild(card); }
  card.querySelector("[data-grr-remind]")?.addEventListener("click", ev => { ev.preventDefault(); remind(message); });
  card.querySelector("[data-grr-close]")?.addEventListener("click", ev => { ev.preventDefault(); closeRequest(message); });
  card.querySelector("[data-grr-roll]")?.addEventListener("click", ev => {
    ev.preventDefault();
    const fresh = getRequest(message);
    const tg = fresh?.targets.find(x => x.userId === game.user.id);
    if (tg) enqueue(promptDataFrom(message, fresh, tg), { quiet: true });
  });
}

export function registerChat() {
  Hooks.on("renderChatMessageHTML", onRender);
  Hooks.on("updateChatMessage", (message) => { if (getRequest(message)) updateTray(); });
  Hooks.on("createChatMessage", (message) => { if (getRequest(message)) updateTray(); });
}
