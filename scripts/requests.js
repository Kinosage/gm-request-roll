import { MOD_ID, SOCKET, FLAG } from "./constants.js";
import { t, esc } from "./i18n.js";
import { labelFor } from "./adapters.js";

/* O pedido vive nas flags de uma mensagem do chat. O Mestre cria, os jogadores
 * respondem pelo socket e o Mestre ativo grava o resultado. */

export const setting = (key, d) => { try { return game.settings.get(MOD_ID, key); } catch { return d; } };

export const getRequest = (message) => message?.getFlag?.(MOD_ID, FLAG) ?? message?.flags?.[MOD_ID]?.[FLAG] ?? null;

export function portraitOf(user) {
  const a = user?.character;
  return a?.prototypeToken?.texture?.src || a?.img || user?.avatar || "icons/svg/mystery-man.svg";
}

const isActiveGM = () => game.user.isGM && (game.users.activeGM?.id ?? game.user.id) === game.user.id;

/** Cria o pedido (só Mestre): mensagem no chat + aviso para cada jogador. */
export async function createRequest(spec) {
  if (!game.user.isGM) return null;
  const users = (spec.userIds ?? []).map(id => game.users.get(id)).filter(u => u && !u.isGM);
  if (!users.length) { ui.notifications.warn(t("GRR.Warn.NoTarget")); return null; }
  const fate = spec.mode === "fate";
  const targets = [];
  for (const u of users) {
    if (!fate && !u.character) continue;
    targets.push({
      userId: u.id, actorId: u.character?.id ?? null,
      name: u.name, actorName: u.character?.name ?? u.name, img: portraitOf(u),
      label: fate ? spec.die : labelFor(u.character, spec.kind, spec.slug),
      status: "pending", total: null, degree: null, d20: null
    });
  }
  if (!targets.length) { ui.notifications.warn(t("GRR.Warn.NoCharacter")); return null; }

  const req = {
    v: 2,
    id: foundry.utils.randomID(),
    mode: fate ? "fate" : "check",
    kind: spec.kind ?? null, slug: spec.slug ?? null,
    label: fate ? spec.die : (targets[0].label ?? spec.slug),
    die: fate ? (spec.die || "d20") : null,
    dc: !fate && spec.dc ? Number(spec.dc) : null,
    showDC: !!spec.showDC,
    secret: !!spec.secret,
    advantage: fate ? "normal" : (spec.advantage ?? "normal"),
    bonus: !fate && spec.bonus ? Number(spec.bonus) : null,
    note: String(spec.note ?? "").trim().slice(0, 400),
    by: game.user.id,
    at: Date.now(),
    targets
  };

  const priv = setting("chatVisibility", "public") === "private";
  const message = await ChatMessage.create({
    content: fallbackContent(req),
    speaker: { alias: t("GRR.Chat.Speaker") },
    whisper: priv ? [game.user.id, ...targets.map(x => x.userId)] : [],
    flags: { [MOD_ID]: { [FLAG]: req } }
  });
  for (const tg of targets) send(req, tg, message.id);
  return message;
}

/** Texto simples guardado na mensagem (aparece se o módulo for desligado). */
function fallbackContent(req) {
  const names = req.targets.map(x => esc(x.name)).join(", ");
  const what = req.mode === "fate" ? `${t("GRR.Fate.Title")} (${esc(req.die)})` : esc(req.label);
  return `<div class="grr-card" data-grr="${req.id}"><p>🎲 ${esc(t("GRR.Chat.Fallback", { names, what }))}</p></div>`;
}

function payload(req, tg, messageId) {
  const base = { targetUserId: tg.userId, messageId, requestId: req.id, note: req.note, secret: req.secret };
  if (req.mode === "fate") return { ...base, type: "fate-roll", die: req.die };
  return {
    ...base, type: "request",
    kind: req.kind, slug: req.slug, label: tg.label ?? req.label,
    dc: req.dc, showDC: req.showDC, advantage: req.advantage, bonus: req.bonus
  };
}

function send(req, tg, messageId) {
  game.socket.emit(SOCKET, payload(req, tg, messageId));
}

/** Volta a avisar quem ainda não rolou. */
export function remind(message) {
  const req = getRequest(message);
  if (!req || !game.user.isGM) return 0;
  let n = 0;
  for (const tg of req.targets) {
    if (tg.status === "rolled") continue;
    if (!game.users.get(tg.userId)?.active) continue;
    send(req, tg, message.id); n++;
  }
  ui.notifications.info(n ? t("GRR.Notif.Reminded", { n }) : t("GRR.Notif.NobodyPending"));
  return n;
}

/** Encerra: some o aviso da tela de quem não rolou. */
export async function closeRequest(message) {
  const req = getRequest(message);
  if (!req || !game.user.isGM) return;
  game.socket.emit(SOCKET, { type: "cancel", messageId: message.id, requestId: req.id });
  const targets = req.targets.map(x => (x.status === "rolled" ? x : { ...x, status: "closed" }));
  await message.update({ [`flags.${MOD_ID}.${FLAG}`]: { ...req, targets, closed: true } });
}

/** Jogador → Mestre: manda o que aconteceu. */
export function report(messageId, data) {
  const msg = { type: "result", messageId, userId: game.user.id, ...data };
  if (game.user.isGM) return applyResult(msg);
  game.socket.emit(SOCKET, msg);
}

/** Só o Mestre ativo grava, para não haver duas escritas. */
export async function applyResult(data) {
  if (!isActiveGM()) return;
  const message = game.messages.get(data.messageId);
  const req = getRequest(message);
  if (!req) return;
  const i = req.targets.findIndex(x => x.userId === data.userId);
  if (i < 0) return;
  const tg = { ...req.targets[i] };
  if (tg.status === "rolled" && data.status !== "rolled") return;
  tg.status = data.status;
  if (data.status === "rolled") {
    tg.total = Number.isFinite(data.total) ? data.total : null;
    tg.degree = Number.isInteger(data.degree) ? data.degree : null;
    tg.d20 = Number.isFinite(data.d20) ? data.d20 : null;
  }
  const targets = req.targets.slice(); targets[i] = tg;
  await message.update({ [`flags.${MOD_ID}.${FLAG}.targets`]: targets });
  if (data.status === "rolled" && targets.every(x => x.status === "rolled" || x.status === "closed")) allDone(req, targets);
}

function allDone(req, targets) {
  if (!setting("notifyDone", true)) return;
  const rolled = targets.filter(x => x.status === "rolled");
  const c = [0, 0, 0, 0];
  for (const x of rolled) if (Number.isInteger(x.degree)) c[x.degree]++;
  const parts = [];
  if (c[3]) parts.push(t("GRR.Count.critSuccess", { n: c[3] }));
  if (c[2]) parts.push(t("GRR.Count.success", { n: c[2] }));
  if (c[1]) parts.push(t("GRR.Count.fail", { n: c[1] }));
  if (c[0]) parts.push(t("GRR.Count.critFail", { n: c[0] }));
  const what = req.mode === "fate" ? req.die : req.label;
  if (rolled.length === 1) {
    const x = rolled[0];
    const deg = Number.isInteger(x.degree) ? ` (${t(`GRR.Degree.${["critFail", "fail", "success", "critSuccess"][x.degree]}`)})` : "";
    ui.notifications.info(t("GRR.Notif.OneDone", { name: x.actorName, what, total: x.total ?? "?", degree: deg }));
    return;
  }
  ui.notifications.info(t("GRR.Notif.AllDone", { n: rolled.length, what, summary: parts.length ? ` — ${parts.join(", ")}` : "" }));
}

/** Pedidos recentes em que este usuário ainda deve uma rolagem. */
export function pendingFor(user = game.user, maxAgeMin = 240) {
  const out = [];
  const now = Date.now();
  for (const m of game.messages.contents.slice(-60)) {
    const req = getRequest(m);
    if (!req || req.closed || now - (req.at ?? 0) > maxAgeMin * 60000) continue;
    const tg = req.targets.find(x => x.userId === user.id);
    if (tg && (tg.status === "pending" || tg.status === "later")) out.push({ message: m, req, tg });
  }
  return out;
}

/** Transforma o pedido salvo na forma que o aviso do jogador usa. */
export function promptDataFrom(message, req, tg) {
  return payload(req, tg, message.id);
}
