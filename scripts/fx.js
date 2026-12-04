import { MOD_ID, DEGREE, ACCENT } from "./constants.js";
import { t } from "./i18n.js";
import { getRequest, setting } from "./requests.js";

/* Motor gráfico no canvas (PIXI): enquanto o pedido está aberto, o token de cada
 * personagem chamado ganha um círculo rúnico girando com um dado flutuando.
 * Quando ele rola, o círculo se desfaz num estouro na cor do grau de sucesso,
 * com o resultado subindo. Tudo em brilho suave, sem clarões brancos. */

const RINGS = new Map(); // tokenId -> ring
const SEEN = new Map(); // messageId -> {userId: status}
const statusOf = (req) => Object.fromEntries(req.targets.map(x => [x.userId, x.status]));
let ticking = false;

const hex = (c) => { try { return Number(foundry.utils.Color.from(c)); } catch { return 0x8e5bd6; } };
const enabled = () => setting("tokenFx", true) && !!globalThis.canvas?.ready;
const layer = () => canvas.interface ?? canvas.stage;

function tokensOf(actorId) {
  if (!actorId || !canvas?.tokens) return [];
  return canvas.tokens.placeables.filter(tk => tk.actor?.id === actorId && tk.visible !== false);
}

function tick() {
  const dt = canvas.app.ticker.deltaMS / 1000;
  for (const [id, r] of RINGS) {
    const tk = canvas.tokens?.get(id);
    if (!tk || r.root.destroyed) { kill(id); continue; }
    r.time += dt;
    r.root.position.set(tk.center.x, tk.center.y);
    r.outer.rotation += dt * 0.5;
    r.inner.rotation -= dt * 0.8;
    r.glow.alpha = 0.18 + Math.sin(r.time * 2.6) * 0.08;
    r.die.y = -r.R - 22 + Math.sin(r.time * 2.2) * 5;
    r.die.rotation = Math.sin(r.time * 1.4) * 0.12;
    r.root.alpha = Math.min(1, r.time * 3);
  }
  if (!RINGS.size) stop();
}

function start() { if (!ticking) { canvas.app.ticker.add(tick); ticking = true; } }
function stop() { if (ticking) { canvas.app.ticker.remove(tick); ticking = false; } }

function drawDie(g, size, color) {
  const pts = [0, -size, size * 0.87, -size / 2, size * 0.87, size / 2, 0, size, -size * 0.87, size / 2, -size * 0.87, -size / 2];
  g.lineStyle(2, color, 1).beginFill(0x15101f, 0.92).drawPolygon(pts).endFill();
  g.lineStyle(1.4, color, 0.8).drawPolygon([0, -size * 0.55, size * 0.5, size * 0.33, -size * 0.5, size * 0.33]);
}

function ring(tk, color) {
  const R = Math.max(tk.w, tk.h) * 0.62;
  const root = new PIXI.Container();
  root.eventMode = "none";
  const glow = new PIXI.Graphics();
  glow.beginFill(color, 1).drawCircle(0, 0, R * 1.05).endFill();
  glow.filters = [new PIXI.BlurFilter(Math.max(8, R * 0.18))];
  glow.blendMode = PIXI.BLEND_MODES.ADD;
  const outer = new PIXI.Graphics();
  const segs = 14;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2, a1 = a0 + (Math.PI * 2 / segs) * 0.62;
    outer.lineStyle(3, color, 0.95).moveTo(Math.cos(a0) * R, Math.sin(a0) * R).arc(0, 0, R, a0, a1);
  }
  const inner = new PIXI.Graphics();
  inner.lineStyle(1.5, color, 0.55).drawCircle(0, 0, R * 0.86);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    inner.lineStyle(2, color, 0.75).drawPolygon([
      Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86,
      Math.cos(a + 0.06) * R * 0.78, Math.sin(a + 0.06) * R * 0.78,
      Math.cos(a - 0.06) * R * 0.78, Math.sin(a - 0.06) * R * 0.78
    ]);
  }
  const die = new PIXI.Graphics();
  drawDie(die, Math.max(10, R * 0.2), color);
  root.addChild(glow, inner, outer, die);
  root.alpha = 0;
  layer().addChild(root);
  return { root, glow, outer, inner, die, R, time: 0, color };
}

function kill(id) {
  const r = RINGS.get(id);
  RINGS.delete(id);
  if (r && !r.root.destroyed) r.root.destroy({ children: true });
}

/** Liga os círculos dos personagens ainda devendo a rolagem. */
export function showRings(req) {
  if (!enabled() || !req || req.closed) return;
  const color = hex(setting("accent", ACCENT));
  for (const tg of req.targets) {
    if (tg.status !== "pending" && tg.status !== "later") continue;
    for (const tk of tokensOf(tg.actorId)) {
      if (RINGS.has(tk.id)) continue;
      RINGS.set(tk.id, ring(tk, color));
    }
  }
  if (RINGS.size) start();
}

/** Estouro no token quando o personagem rola. */
export function burst(actorId, { degree = null, total = null, secret = false } = {}) {
  if (!enabled()) return;
  const show = game.user.isGM || !secret;
  const color = hex(show && Number.isInteger(degree) ? DEGREE[degree].color : setting("accent", ACCENT));
  for (const tk of tokensOf(actorId)) {
    kill(tk.id);
    const R = Math.max(tk.w, tk.h) * 0.62;
    const root = new PIXI.Container();
    root.eventMode = "none";
    root.position.set(tk.center.x, tk.center.y);
    const glow = new PIXI.Graphics();
    glow.beginFill(color, 1).drawCircle(0, 0, R).endFill();
    glow.filters = [new PIXI.BlurFilter(R * 0.25)];
    glow.blendMode = PIXI.BLEND_MODES.ADD;
    const wave = new PIXI.Graphics();
    const sparks = [];
    for (let i = 0; i < 22; i++) {
      const g = new PIXI.Graphics();
      g.beginFill(color, 1).drawPolygon([0, -4, 2.4, 0, 0, 4, -2.4, 0]).endFill();
      g.blendMode = PIXI.BLEND_MODES.ADD;
      const a = Math.random() * Math.PI * 2, v = R * (1.2 + Math.random() * 1.4);
      sparks.push({ g, vx: Math.cos(a) * v, vy: Math.sin(a) * v, spin: (Math.random() - 0.5) * 8 });
      root.addChild(g);
    }
    let label = null;
    if (show && (total != null || Number.isInteger(degree))) {
      const txt = [total != null ? String(total) : null, Number.isInteger(degree) ? t(`GRR.Degree.${DEGREE[degree].id}`) : null].filter(Boolean).join("  ·  ");
      label = new PIXI.Text(txt, {
        fontFamily: "Modesto Condensed, Signika, serif", fontSize: Math.max(18, Math.round(R * 0.34)), fontWeight: "700",
        fill: color, stroke: 0x0b0710, strokeThickness: 5, letterSpacing: 1,
        dropShadow: true, dropShadowColor: color, dropShadowBlur: 8, dropShadowDistance: 0, dropShadowAlpha: 0.7
      });
      label.anchor.set(0.5, 1);
      label.position.set(0, -R * 0.9);
    }
    root.addChildAt(glow, 0);
    root.addChild(wave);
    if (label) root.addChild(label);
    layer().addChild(root);
    let el = 0;
    const life = 1.9;
    const step = () => {
      const dt = canvas.app.ticker.deltaMS / 1000;
      el += dt;
      const k = Math.min(1, el / life);
      const e = 1 - Math.pow(1 - Math.min(1, el / 0.6), 3);
      glow.alpha = 0.45 * (1 - k);
      glow.scale.set(0.6 + e * 0.6);
      wave.clear().lineStyle(Math.max(1, 6 * (1 - e)), color, 0.9 * (1 - e)).drawCircle(0, 0, R * (0.7 + e * 0.9));
      for (const s of sparks) {
        s.g.x += s.vx * dt; s.g.y += s.vy * dt;
        s.vx *= 0.93; s.vy *= 0.93;
        s.g.rotation += s.spin * dt;
        s.g.alpha = 1 - k;
      }
      if (label) { label.y = -R * 0.9 - e * 26; label.alpha = el < 1.3 ? 1 : Math.max(0, 1 - (el - 1.3) / 0.6); label.scale.set(0.7 + 0.3 * e); }
      if (el >= life) { canvas.app.ticker.remove(step); root.destroy({ children: true }); }
    };
    canvas.app.ticker.add(step);
  }
}

/** Some com todos os círculos de um pedido. */
export function clearRings(req) {
  for (const tg of req?.targets ?? []) for (const tk of tokensOf(tg.actorId)) kill(tk.id);
}

function rescan() {
  for (const id of [...RINGS.keys()]) kill(id);
  const now = Date.now();
  for (const m of game.messages.contents.slice(-40)) {
    const req = getRequest(m);
    if (!req) continue;
    SEEN.set(m.id, statusOf(req));
    if (!req.closed && now - (req.at ?? 0) < 4 * 3600000) showRings(req);
  }
}

export function registerFx() {
  Hooks.on("createChatMessage", (m) => { const r = getRequest(m); if (r) { SEEN.set(m.id, statusOf(r)); showRings(r); } });
  Hooks.on("updateChatMessage", (m) => {
    const req = getRequest(m);
    if (!req) return;
    const before = SEEN.get(m.id);
    if (before) for (const tg of req.targets) {
      if (tg.status === "rolled" && before[tg.userId] !== "rolled") burst(tg.actorId, { degree: tg.degree, total: tg.total, secret: req.secret });
    }
    SEEN.set(m.id, statusOf(req));
    if (req.closed) clearRings(req); else showRings(req);
  });
  Hooks.on("deleteChatMessage", (m) => { const r = getRequest(m); if (r) clearRings(r); });
  Hooks.on("canvasReady", rescan);
  Hooks.on("canvasTearDown", () => { for (const id of [...RINGS.keys()]) kill(id); stop(); });
}

export { rescan };
