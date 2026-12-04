import { MOD_ID, DICE, ICONS, KIND_ICONS, PF2E_LEVEL_DC, PF2E_ADJUST } from "./constants.js";
import { t, esc, bgUrl } from "./i18n.js";
import { dieSVG } from "./dice.js";
import { adapter, sharedGroups, levelOf, signed } from "./adapters.js";
import { createRequest, setting, portraitOf } from "./requests.js";

/* Janela do Mestre: escolher jogadores (cartões com retrato), o teste (grade com
 * ícone e modificador), CD, fortuna, bônus, segredo e um recado. Modo Dado do Destino
 * com sorteio animado. Pedidos recentes ficam guardados para repetir com um clique. */

const { ApplicationV2 } = foundry.applications.api;

/** Número que o personagem precisa tirar no d20 em cada dificuldade (CD = modificador + número). */
const NEED_ROLL = [{ id: "veryEasy", need: 5 }, { id: "easy", need: 8 }, { id: "normal", need: 11 }, { id: "hard", need: 14 }, { id: "veryHard", need: 17 }, { id: "incredible", need: 20 }];

const DND_DC = [{ id: "veryEasy", dc: 5 }, { id: "easy", dc: 10 }, { id: "normal", dc: 15 }, { id: "hard", dc: 20 }, { id: "veryHard", dc: 25 }, { id: "incredible", dc: 30 }];

function modRange(mods) {
  const v = mods.map(m => m.mod).filter(n => Number.isFinite(n));
  if (!v.length) return "";
  const lo = Math.min(...v), hi = Math.max(...v);
  return lo === hi ? signed(lo) : `${signed(lo)} ~ ${signed(hi)}`;
}

export class RequestApp extends ApplicationV2 {
  static #instance = null;

  /** Abre (ou traz para frente) a janela. `preset` pode pré-escolher jogadores, teste e modo. */
  static open(preset = {}) {
    if (!game.user.isGM) { ui.notifications.warn(t("GRR.Warn.GMOnly")); return null; }
    if (!adapter()) { ui.notifications.error(t("GRR.Err.Unsupported", { system: game.system.id })); return null; }
    const app = this.#instance ?? new this();
    this.#instance = app;
    app.applyPreset(preset);
    app.render({ force: true });
    return app;
  }

  static rerender() { if (this.#instance?.rendered) this.#instance.render(); }

  constructor(options = {}) {
    super(options);
    this.mode = "check";
    this.selected = new Set();
    this.cat = "all";
    this.search = "";
    this.pick = null; // {kind, slug, label}
    this.dc = "";
    this.showDC = setting("showDCDefault", true);
    this.secret = false;
    this.advantage = "normal";
    this.bonus = 0;
    this.note = "";
    this.die = "d20";
    this.fateUser = null;
  }

  static DEFAULT_OPTIONS = {
    id: "grr-request",
    classes: ["grr-app"],
    window: { icon: "fa-solid fa-dice-d20", resizable: true },
    position: { width: 900, height: 720 },
    actions: {
      grrMode: RequestApp.#onMode,
      grrUser: RequestApp.#onUser,
      grrAll: RequestApp.#onAll,
      grrSelected: RequestApp.#onSelectedTokens,
      grrCat: RequestApp.#onCat,
      grrCheck: RequestApp.#onCheck,
      grrDc: RequestApp.#onDc,
      grrDcStep: RequestApp.#onDcStep,
      grrBonusStep: RequestApp.#onBonusStep,
      grrAdv: RequestApp.#onAdv,
      grrToggle: RequestApp.#onToggle,
      grrDie: RequestApp.#onDie,
      grrRandom: RequestApp.#onRandom,
      grrRecent: RequestApp.#onRecent,
      grrForget: RequestApp.#onForget,
      grrSend: RequestApp.#onSend
    }
  };

  get title() { return t("GRR.Title"); }

  _onClose(options) {
    RequestApp.#instance = null;
    super._onClose(options);
  }

  applyPreset(p = {}) {
    if (p.mode === "fate" && setting("fateRollEnabled", false)) this.mode = "fate";
    else if (p.mode === "check") this.mode = "check";
    if (Array.isArray(p.userIds)) { this.selected = new Set(p.userIds); this.fateUser = p.userIds[0] ?? this.fateUser; }
    if (p.actorId) {
      const owners = this.players().filter(u => u.character?.id === p.actorId).map(u => u.id);
      if (owners.length) { this.selected = new Set(owners); this.fateUser = owners[0]; }
    }
    if (p.kind && p.slug) this.pick = { kind: p.kind, slug: p.slug, label: p.label ?? p.slug };
    if (p.dc != null) this.dc = String(p.dc);
  }

  /* ---------------- dados ---------------- */

  players() {
    return game.users.filter(u => !u.isGM).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
  }

  selectedActors() {
    const sel = [...this.selected].map(id => game.users.get(id)).filter(u => u?.active && u.character);
    return sel.map(u => u.character);
  }

  poolActors() {
    const sel = this.selectedActors();
    if (sel.length) return sel;
    return this.players().filter(u => u.active && u.character).map(u => u.character);
  }

  partyLevel() {
    const lv = this.poolActors().map(levelOf).filter(n => Number.isFinite(n));
    if (!lv.length) return null;
    return Math.round(lv.reduce((a, b) => a + b, 0) / lv.length);
  }

  /* ---------------- render ---------------- */

  async _renderHTML() {
    const fateOn = setting("fateRollEnabled", false);
    if (!fateOn) this.mode = "check";
    const fate = this.mode === "fate";
    return `
    <header class="grr-hero">
      <div class="grr-hero-die">${dieSVG(fate ? this.die : "d20", { cls: "spin-slow" })}</div>
      <div class="grr-hero-text">
        <div class="grr-hero-kicker">${esc(t("GRR.Hero.Kicker"))}</div>
        <div class="grr-hero-title">${esc(t(fate ? "GRR.Fate.Title" : "GRR.Title"))}</div>
        <div class="grr-hero-sub">${esc(t(fate ? "GRR.Hero.FateSub" : "GRR.Hero.Sub"))}</div>
      </div>
      ${fateOn ? `<nav class="grr-modes">
        <button type="button" data-action="grrMode" data-mode="check" class="${fate ? "" : "active"}"><i class="fa-solid fa-dice-d20"></i> ${esc(t("GRR.Mode.Check"))}</button>
        <button type="button" data-action="grrMode" data-mode="fate" class="${fate ? "active" : ""}"><i class="fa-solid fa-dice"></i> ${esc(t("GRR.Mode.Fate"))}</button>
      </nav>` : ""}
    </header>
    <div class="grr-body">
      <section class="grr-col grr-players-col">${this.#playersHTML(fate)}</section>
      <section class="grr-col grr-main-col">${fate ? this.#fateHTML() : this.#checkHTML()}</section>
    </div>
    <footer class="grr-foot">
      <div class="grr-summary">${this.#summary(fate)}</div>
      <button type="button" class="grr-send" data-action="grrSend" ${this.#ready(fate) ? "" : "disabled"}>
        <i class="fa-solid fa-paper-plane"></i> ${esc(t("GRR.Send"))}
      </button>
    </footer>`;
  }

  _replaceHTML(result, content) {
    const keep = [".grr-players", ".grr-grid"].map(s => content.querySelector(s)?.scrollTop ?? 0);
    const focus = document.activeElement?.name;
    content.innerHTML = result;
    [".grr-players", ".grr-grid"].forEach((s, i) => { const el = content.querySelector(s); if (el) el.scrollTop = keep[i]; });
    if (focus) {
      const el = content.querySelector(`[name="${focus}"]`);
      if (el) { el.focus(); if (el.setSelectionRange && el.type === "text") el.setSelectionRange(el.value.length, el.value.length); }
    }
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    const search = el.querySelector('[name="grrSearch"]');
    search?.addEventListener("input", () => { this.search = search.value; this.#filterGrid(); });
    const dc = el.querySelector('[name="grrDc"]');
    dc?.addEventListener("input", () => { this.dc = dc.value; this.#refreshFoot(); this.#markDc(); });
    const bonus = el.querySelector('[name="grrBonus"]');
    bonus?.addEventListener("input", () => { this.bonus = Number(bonus.value) || 0; this.#refreshFoot(); });
    const note = el.querySelector('[name="grrNote"]');
    note?.addEventListener("input", () => { this.note = note.value; });
    this.#filterGrid();
  }

  #playersHTML(fate) {
    const list = this.players();
    const cards = list.map(u => {
      const usable = u.active && (fate || u.character);
      const on = fate ? this.fateUser === u.id : this.selected.has(u.id);
      const why = !u.active ? t("GRR.Player.Offline") : !u.character ? t("GRR.Player.NoChar") : "";
      const lvl = u.character ? levelOf(u.character) : null;
      return `<button type="button" class="grr-pcard${on && usable ? " on" : ""}${usable ? "" : " off"}" data-action="grrUser" data-user="${u.id}" ${usable ? "" : "disabled"} style="--u:${esc(u.color?.css ?? u.color ?? "#8e5bd6")}">
        <span class="grr-face" style="background-image:url('${bgUrl(portraitOf(u))}')"><i class="grr-online${u.active ? " on" : ""}"></i></span>
        <span class="grr-pcard-text">
          <b>${esc(u.character?.name ?? u.name)}</b>
          <small>${esc(u.name)}${lvl != null ? ` · ${esc(t("GRR.Level", { n: lvl }))}` : ""}${why ? ` · ${esc(why)}` : ""}</small>
        </span>
        <i class="grr-pcheck fa-solid ${fate ? "fa-crosshairs" : "fa-check"}"></i>
      </button>`;
    }).join("");
    const head = fate
      ? `<button type="button" class="grr-mini" data-action="grrRandom"><i class="fa-solid fa-shuffle"></i> ${esc(t("GRR.Random"))}</button>`
      : `<button type="button" class="grr-mini" data-action="grrAll"><i class="fa-solid fa-users"></i> ${esc(t("GRR.All"))}</button>
         <button type="button" class="grr-mini" data-action="grrSelected" data-tooltip="${esc(t("GRR.FromTokensHint"))}"><i class="fa-solid fa-expand"></i> ${esc(t("GRR.FromTokens"))}</button>`;
    return `
      <div class="grr-col-head"><h3><i class="fa-solid fa-users"></i> ${esc(t("GRR.Players"))}</h3><div class="grr-col-tools">${head}</div></div>
      <div class="grr-players">${cards || `<p class="grr-empty">${esc(t("GRR.NoPlayers"))}</p>`}</div>`;
  }

  #checkHTML() {
    const groups = sharedGroups(this.poolActors()).filter(g => g.checks.length);
    const cats = [["all", "fa-border-all", t("GRR.Cat.all")], ...groups.map(g => [g.kind, KIND_ICONS[g.kind] ?? "fa-star", g.label])];
    if (!cats.some(c => c[0] === this.cat)) this.cat = "all";
    const tiles = groups.map(g => `
      <div class="grr-group" data-kind="${g.kind}" ${this.cat !== "all" && this.cat !== g.kind ? "hidden" : ""}>
        <div class="grr-group-label">${esc(g.label)}</div>
        <div class="grr-tiles">${g.checks.map(c => {
          const on = this.pick?.kind === g.kind && this.pick?.slug === c.slug;
          return `<button type="button" class="grr-tile${on ? " on" : ""}" data-action="grrCheck" data-kind="${g.kind}" data-slug="${esc(c.slug)}" data-label="${esc(c.label)}" data-search="${esc(c.label.toLowerCase())}">
            <i class="fa-solid ${ICONS[c.slug] ?? KIND_ICONS[g.kind] ?? "fa-star"}"></i>
            <span class="grr-tile-name">${esc(c.label)}</span>
            <span class="grr-tile-mod">${esc(modRange(c.mods))}</span>
          </button>`;
        }).join("")}</div>
      </div>`).join("");
    const pf = adapter()?.id === "pf2e";
    const lvl = this.partyLevel();
    const sugg = this.#suggestions(groups);
    const dcChips = sugg.chips;
    const adv = [["normal", "fa-equals", t("GRR.Normal")], ["advantage", "fa-angles-up", pf ? t("GRR.Fortune") : t("GRR.Advantage")], ["disadvantage", "fa-angles-down", pf ? t("GRR.Misfortune") : t("GRR.Disadvantage")]];
    return `
      <div class="grr-col-head">
        <h3><i class="fa-solid fa-dice-d20"></i> ${esc(t("GRR.Check"))}</h3>
        <label class="grr-search"><i class="fa-solid fa-magnifying-glass"></i><input type="text" name="grrSearch" value="${esc(this.search)}" placeholder="${esc(t("GRR.Search"))}" autocomplete="off"></label>
      </div>
      <nav class="grr-cats">${cats.map(([id, icon, label]) => `<button type="button" data-action="grrCat" data-cat="${id}" class="${this.cat === id ? "active" : ""}"><i class="fa-solid ${icon}"></i> ${esc(label)}</button>`).join("")}</nav>
      <div class="grr-grid">${tiles || `<p class="grr-empty">${esc(t("GRR.NoChecks"))}</p>`}<p class="grr-empty grr-nomatch" hidden>${esc(t("GRR.NoMatch"))}</p></div>
      <div class="grr-options">
        <div class="grr-opt grr-opt-dc">
          <label>${esc(t("GRR.DC"))}${sugg.note ? ` <small>${esc(sugg.note)}</small>` : ""}</label>
          <div class="grr-dc-row">
            <div class="grr-stepper">
              <button type="button" data-action="grrDcStep" data-step="-1"><i class="fa-solid fa-minus"></i></button>
              <input type="number" name="grrDc" value="${esc(this.dc)}" placeholder="—" min="0" max="99">
              <button type="button" data-action="grrDcStep" data-step="1"><i class="fa-solid fa-plus"></i></button>
            </div>
            <div class="grr-dc-chips">${dcChips.map(c => `<button type="button" data-action="grrDc" data-dc="${c.dc}" class="${String(c.dc) === String(this.dc) ? "on" : ""}" data-tooltip="${esc(c.tip ?? t(`GRR.Diff.${c.id}`))}"><span>${esc(t(`GRR.Diff.${c.id}`))}</span><b>${c.dc}</b>${c.chance != null ? `<em>${c.chance}%</em>` : ""}</button>`).join("")}</div>
          </div>
        </div>
        <div class="grr-opt-row">
          <div class="grr-opt">
            <label>${esc(t(pf ? "GRR.FortuneLabel" : "GRR.AdvantageLabel"))}</label>
            <div class="grr-seg">${adv.map(([id, icon, label]) => `<button type="button" data-action="grrAdv" data-adv="${id}" class="${this.advantage === id ? "on " + id : ""}"><i class="fa-solid ${icon}"></i> ${esc(label)}</button>`).join("")}</div>
          </div>
          <div class="grr-opt">
            <label>${esc(t("GRR.Bonus"))}</label>
            <div class="grr-stepper">
              <button type="button" data-action="grrBonusStep" data-step="-1"><i class="fa-solid fa-minus"></i></button>
              <input type="number" name="grrBonus" value="${this.bonus || ""}" placeholder="0">
              <button type="button" data-action="grrBonusStep" data-step="1"><i class="fa-solid fa-plus"></i></button>
            </div>
          </div>
        </div>
        <div class="grr-opt-row">
          ${this.#switch("showDC", "fa-eye", "GRR.ShowDC", "GRR.ShowDCHint")}
          ${this.#switch("secret", "fa-user-secret", "GRR.Secret", "GRR.SecretHint")}
        </div>
        <div class="grr-opt">
          <label>${esc(t("GRR.Note"))}</label>
          <textarea name="grrNote" rows="2" maxlength="400" placeholder="${esc(t("GRR.NotePlaceholder"))}">${esc(this.note)}</textarea>
        </div>
        ${this.#recentHTML()}
      </div>`;
  }

  /**
   * Sugestões de CD. Com um teste escolhido, a CD sai do modificador dos personagens nesse teste
   * (pelo número que precisam tirar no d20); sem teste, cai na tabela de CD por nível (PF2e) ou nas CDs clássicas.
   */
  #suggestions(groups) {
    const pf = adapter()?.id === "pf2e";
    const hit = this.pick && groups.find(g => g.kind === this.pick.kind)?.checks.find(c => c.slug === this.pick.slug);
    const mods = (hit?.mods ?? []).filter(m => Number.isFinite(m.mod));
    if (mods.length) {
      const avg = Math.round(mods.reduce((a, m) => a + m.mod, 0) / mods.length);
      const chance = (mod, dc) => Math.max(5, Math.min(95, (21 - (dc - mod)) * 5));
      const names = new Map(this.poolActors().map(a => [a.id, a.name]));
      const chips = NEED_ROLL.map(r => {
        const dc = avg + r.need;
        const per = mods.map(m => chance(m.mod, dc));
        const tip = `${t(`GRR.Diff.${r.id}`)} — ${mods.map((m, i) => `${names.get(m.actorId) ?? "?"} ${per[i]}%`).join(" · ")}`;
        return { id: r.id, dc, chance: Math.round(per.reduce((a, b) => a + b, 0) / per.length), tip };
      });
      const note = mods.length === 1
        ? t("GRR.DCByCheck", { check: this.pick.label, mod: signed(avg) })
        : t("GRR.DCByCheckAvg", { check: this.pick.label, mod: signed(avg) });
      return { chips, note };
    }
    if (pf) {
      const lvl = this.partyLevel();
      if (lvl == null) return { chips: [], note: "" };
      const base = PF2E_LEVEL_DC[Math.max(0, Math.min(25, lvl))];
      return { chips: PF2E_ADJUST.map(a => ({ id: a.id, dc: base + a.mod })), note: t("GRR.DCByLevel", { n: lvl }) };
    }
    return { chips: DND_DC, note: "" };
  }

  #switch(key, icon, label, hint) {
    return `<button type="button" class="grr-switch${this[key] ? " on" : ""}" data-action="grrToggle" data-key="${key}" data-tooltip="${esc(t(hint))}">
      <span class="grr-knob"></span><i class="fa-solid ${icon}"></i> ${esc(t(label))}
    </button>`;
  }

  #recentHTML() {
    const list = setting("recent", { list: [] })?.list ?? [];
    if (!list.length) return "";
    return `<div class="grr-opt grr-recent">
      <label>${esc(t("GRR.Recent"))} <button type="button" class="grr-link" data-action="grrForget">${esc(t("GRR.Forget"))}</button></label>
      <div class="grr-recent-list">${list.map((r, i) => `<button type="button" data-action="grrRecent" data-i="${i}"><i class="fa-solid ${ICONS[r.slug] ?? KIND_ICONS[r.kind] ?? "fa-star"}"></i> ${esc(r.label)}${r.dc ? ` <b>${esc(t("GRR.DCShort"))} ${r.dc}</b>` : ""}${r.secret ? ` <i class="fa-solid fa-user-secret"></i>` : ""}</button>`).join("")}</div>
    </div>`;
  }

  #fateHTML() {
    return `
      <div class="grr-col-head"><h3><i class="fa-solid fa-dice"></i> ${esc(t("GRR.Fate.Die"))}</h3></div>
      <div class="grr-dice">${DICE.map(d => `<button type="button" class="grr-die-btn${this.die === d ? " on" : ""}" data-action="grrDie" data-die="${d}">${dieSVG(d)}<span>${d}</span></button>`).join("")}</div>
      <p class="grr-fate-hint"><i class="fa-solid fa-circle-info"></i> ${esc(t("GRR.Fate.Hint"))}</p>
      <div class="grr-options">
        <div class="grr-opt-row">${this.#switch("secret", "fa-user-secret", "GRR.Secret", "GRR.SecretHint")}</div>
        <div class="grr-opt">
          <label>${esc(t("GRR.Note"))}</label>
          <textarea name="grrNote" rows="3" maxlength="400" placeholder="${esc(t("GRR.Fate.NotePlaceholder"))}">${esc(this.note)}</textarea>
        </div>
      </div>`;
  }

  #ready(fate) {
    if (fate) return !!this.fateUser && game.users.get(this.fateUser)?.active;
    return !!this.pick && this.selectedActors().length > 0;
  }

  #summary(fate) {
    if (fate) {
      const u = game.users.get(this.fateUser);
      return u ? t("GRR.Summary.Fate", { die: `<b>${esc(this.die)}</b>`, who: `<b>${esc(u.character?.name ?? u.name)}</b>` }) : `<span class="grr-muted">${esc(t("GRR.Summary.PickOne"))}</span>`;
    }
    const actors = this.selectedActors();
    if (!actors.length) return `<span class="grr-muted">${esc(t("GRR.Summary.PickPlayers"))}</span>`;
    if (!this.pick) return `<span class="grr-muted">${esc(t("GRR.Summary.PickCheck"))}</span>`;
    const names = actors.map(a => esc(a.name)).join(", ");
    const extra = [];
    if (this.dc) extra.push(`${t("GRR.DCShort")} ${esc(this.dc)}${this.showDC ? "" : ` <i class="fa-solid fa-eye-slash"></i>`}`);
    if (this.bonus) extra.push(esc(signed(this.bonus)));
    if (this.secret) extra.push(`<i class="fa-solid fa-user-secret"></i>`);
    return t("GRR.Summary.Check", { check: `<b>${esc(this.pick.label)}</b>`, who: `<b>${names}</b>` }) + (extra.length ? ` <span class="grr-sum-extra">${extra.join(" · ")}</span>` : "");
  }

  #refreshFoot() {
    const el = this.element;
    if (!el) return;
    const fate = this.mode === "fate";
    el.querySelector(".grr-summary").innerHTML = this.#summary(fate);
    el.querySelector(".grr-send").disabled = !this.#ready(fate);
  }

  #markDc() {
    for (const b of this.element.querySelectorAll(".grr-dc-chips button")) b.classList.toggle("on", b.dataset.dc === String(this.dc));
  }

  #filterGrid() {
    const el = this.element;
    if (!el) return;
    const q = this.search.trim().toLowerCase();
    let any = false;
    for (const g of el.querySelectorAll(".grr-group")) {
      const catOk = this.cat === "all" || this.cat === g.dataset.kind;
      let shown = 0;
      for (const tile of g.querySelectorAll(".grr-tile")) {
        const ok = !q || tile.dataset.search.includes(q);
        tile.hidden = !ok; if (ok) shown++;
      }
      g.hidden = !catOk || !shown;
      if (!g.hidden) any = true;
    }
    const nm = el.querySelector(".grr-nomatch");
    if (nm) nm.hidden = any || !el.querySelector(".grr-group");
  }

  /* ---------------- ações ---------------- */

  static #onMode(ev, btn) { this.mode = btn.dataset.mode; this.render(); }

  static #onUser(ev, btn) {
    const id = btn.dataset.user;
    if (this.mode === "fate") this.fateUser = this.fateUser === id ? null : id;
    else this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
    this.render();
  }

  static #onAll() {
    const usable = this.players().filter(u => u.active && u.character).map(u => u.id);
    const all = usable.every(id => this.selected.has(id));
    this.selected = new Set(all ? [] : usable);
    this.render();
  }

  static #onSelectedTokens() {
    const actors = new Set((canvas.tokens?.controlled ?? []).map(tk => tk.actor?.id).filter(Boolean));
    const ids = this.players().filter(u => u.active && u.character && actors.has(u.character.id)).map(u => u.id);
    if (!ids.length) { ui.notifications.info(t("GRR.Notif.NoTokens")); return; }
    this.selected = new Set(ids);
    this.render();
  }

  static #onCat(ev, btn) {
    this.cat = btn.dataset.cat;
    for (const b of this.element.querySelectorAll(".grr-cats button")) b.classList.toggle("active", b === btn);
    this.#filterGrid();
  }

  static #onCheck(ev, btn) {
    this.pick = { kind: btn.dataset.kind, slug: btn.dataset.slug, label: btn.dataset.label };
    for (const b of this.element.querySelectorAll(".grr-tile.on")) b.classList.remove("on");
    btn.classList.add("on");
    this.render();
  }

  static #onDc(ev, btn) {
    this.dc = String(this.dc) === btn.dataset.dc ? "" : btn.dataset.dc;
    const input = this.element.querySelector('[name="grrDc"]');
    if (input) input.value = this.dc;
    this.#markDc(); this.#refreshFoot();
  }

  static #onDcStep(ev, btn) {
    const lvl = this.partyLevel();
    const start = this.dc === "" ? (adapter()?.id === "pf2e" && lvl != null ? PF2E_LEVEL_DC[Math.max(0, Math.min(25, lvl))] : 15) : Number(this.dc) + Number(btn.dataset.step);
    this.dc = String(Math.max(0, Math.min(99, start)));
    const input = this.element.querySelector('[name="grrDc"]');
    if (input) input.value = this.dc;
    this.#markDc(); this.#refreshFoot();
  }

  static #onBonusStep(ev, btn) {
    this.bonus = Math.max(-20, Math.min(20, (this.bonus || 0) + Number(btn.dataset.step)));
    const input = this.element.querySelector('[name="grrBonus"]');
    if (input) input.value = this.bonus || "";
    this.#refreshFoot();
  }

  static #onAdv(ev, btn) {
    this.advantage = btn.dataset.adv;
    for (const b of this.element.querySelectorAll(".grr-seg button")) b.className = b.dataset.adv === this.advantage ? `on ${this.advantage}` : "";
  }

  static #onToggle(ev, btn) {
    const k = btn.dataset.key;
    this[k] = !this[k];
    btn.classList.toggle("on", this[k]);
    this.#refreshFoot();
  }

  static #onDie(ev, btn) {
    this.die = btn.dataset.die;
    for (const b of this.element.querySelectorAll(".grr-die-btn")) b.classList.toggle("on", b === btn);
    const hero = this.element.querySelector(".grr-hero-die");
    if (hero) hero.innerHTML = dieSVG(this.die, { cls: "spin-slow" });
    this.#refreshFoot();
  }

  /** Sorteio com roleta: o destaque corre pelos cartões e vai desacelerando. */
  static async #onRandom(ev, btn) {
    const cards = [...this.element.querySelectorAll(".grr-pcard:not(.off)")];
    if (!cards.length) { ui.notifications.warn(t("GRR.NoPlayers")); return; }
    if (this._spinning) return;
    this._spinning = true;
    btn.disabled = true;
    const winner = Math.floor(Math.random() * cards.length);
    const laps = cards.length > 1 ? cards.length * 3 + winner : 6;
    for (const c of cards) c.classList.remove("on");
    let delay = 55;
    for (let i = 0; i <= laps; i++) {
      const c = cards[i % cards.length];
      c.classList.add("spin-hit");
      await new Promise(r => setTimeout(r, delay));
      if (i < laps) c.classList.remove("spin-hit");
      delay *= i > laps - 8 ? 1.28 : 1.04;
    }
    const pick = cards[winner];
    pick.classList.remove("spin-hit");
    this.fateUser = pick.dataset.user;
    this._spinning = false;
    this.render();
    setTimeout(() => this.element?.querySelector(`.grr-pcard[data-user="${this.fateUser}"]`)?.classList.add("won"), 30);
  }

  static #onRecent(ev, btn) {
    const r = (setting("recent", { list: [] })?.list ?? [])[Number(btn.dataset.i)];
    if (!r) return;
    Object.assign(this, { pick: { kind: r.kind, slug: r.slug, label: r.label }, dc: r.dc ? String(r.dc) : "", showDC: !!r.showDC, secret: !!r.secret, advantage: r.advantage ?? "normal", bonus: r.bonus ?? 0 });
    this.cat = "all";
    this.render();
  }

  static async #onForget() {
    await game.settings.set(MOD_ID, "recent", { list: [] });
    this.render();
  }

  static async #onSend(ev, btn) {
    const fate = this.mode === "fate";
    if (!this.#ready(fate)) return;
    btn.disabled = true;
    const spec = fate
      ? { mode: "fate", userIds: [this.fateUser], die: this.die, secret: this.secret, note: this.note }
      : {
        mode: "check", userIds: [...this.selected].filter(id => { const u = game.users.get(id); return u?.active && u.character; }),
        kind: this.pick.kind, slug: this.pick.slug, dc: this.dc ? Number(this.dc) : null, showDC: this.showDC,
        secret: this.secret, advantage: this.advantage, bonus: this.bonus || null, note: this.note
      };
    const msg = await createRequest(spec);
    if (!msg) { btn.disabled = false; return; }
    if (!fate) await remember({ kind: spec.kind, slug: spec.slug, label: this.pick.label, dc: spec.dc, showDC: spec.showDC, secret: spec.secret, advantage: spec.advantage, bonus: spec.bonus });
    this.note = "";
    if (setting("closeOnSend", true)) this.close();
    else this.render();
  }
}

async function remember(r) {
  const key = (x) => [x.kind, x.slug, x.dc, x.secret, x.advantage, x.bonus].join("|");
  const list = (setting("recent", { list: [] })?.list ?? []).filter(x => key(x) !== key(r));
  list.unshift(r);
  await game.settings.set(MOD_ID, "recent", { list: list.slice(0, 6) });
}
