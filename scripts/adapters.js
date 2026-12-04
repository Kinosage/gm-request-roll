import { MOD_ID } from "./constants.js";
import { t } from "./i18n.js";

/* Lógica de sistema herdada da 1.x: cada adaptador lista os testes de um personagem
 * e rola um teste pela própria janela do sistema (o jogador ainda pode pôr modificadores).
 * Agora o rolar também devolve o resultado, para o cartão no chat acompanhar. */

const signed = (n) => (n == null || Number.isNaN(n) ? "" : n >= 0 ? `+${n}` : `${n}`);

/** Tenta tirar {total, degree, formula, d20} de qualquer coisa que um sistema devolva. */
function readRoll(r) {
  if (!r) return null;
  if (Array.isArray(r)) r = r[0];
  if (r?.rolls) r = r.rolls[0];
  if (!r || r.total == null) return null;
  let d20 = null;
  try { d20 = r.dice?.[0]?.total ?? null; } catch { /* nada */ }
  const deg = r.degreeOfSuccess ?? r.options?.degreeOfSuccess;
  return { total: Number(r.total), degree: Number.isInteger(deg) ? deg : null, formula: r.formula ?? "", d20 };
}

const pf2e = {
  id: "pf2e",
  fortuneLabels: true,
  groups(actor) {
    if (!actor) return [];
    const perception = [];
    if (actor.perception?.check) perception.push({ slug: "perception", label: actor.perception.label ?? t("GRR.Cat.perception"), mod: actor.perception.mod });
    const saves = [];
    for (const key of ["fortitude", "reflex", "will"]) {
      const s = actor.saves?.[key];
      if (s?.check) saves.push({ slug: key, label: s.label ?? key, mod: s.mod });
    }
    const skills = [], lores = [];
    for (const [key, s] of Object.entries(actor.skills ?? {})) {
      if (!s?.check) continue;
      (s.lore ? lores : skills).push({ slug: key, label: s.label ?? key, mod: s.mod, rank: s.rank ?? 0 });
    }
    skills.sort((a, b) => a.label.localeCompare(b.label));
    lores.sort((a, b) => a.label.localeCompare(b.label));
    return [
      { kind: "perception", label: t("GRR.Cat.perception"), checks: perception },
      { kind: "save", label: t("GRR.Cat.save"), checks: saves },
      { kind: "skill", label: t("GRR.Cat.skill"), checks: skills },
      { kind: "lore", label: t("GRR.Cat.lore"), checks: lores }
    ];
  },
  statistic(actor, kind, slug) {
    if (kind === "perception") return actor.perception;
    if (kind === "save") return actor.saves?.[slug];
    return actor.skills?.[slug];
  },
  async roll(actor, req) {
    let stat = this.statistic(actor, req.kind, req.slug);
    if (!stat?.check?.roll) return { ok: false };
    if (req.bonus) {
      const Mod = game.pf2e?.Modifier;
      if (Mod && typeof stat.extend === "function") {
        stat = stat.extend({ modifiers: [new Mod({ slug: "gm-request-roll-bonus", label: t("GRR.GmBonus"), modifier: req.bonus, type: "untyped" })] });
      } else console.warn(`${MOD_ID} | não deu para somar o bônus do Mestre automaticamente.`);
    }
    const options = {};
    if (req.dc) options.dc = { value: req.dc, visible: !!req.showDC };
    if (req.advantage === "advantage") options.rollTwice = "keep-higher";
    else if (req.advantage === "disadvantage") options.rollTwice = "keep-lower";
    if (req.secret) options.rollMode = "blindroll";
    if (req.label) options.extraRollOptions = ["gm-request-roll"];
    const r = await stat.check.roll(options);
    if (r === null) return { ok: true, cancelled: true };
    return { ok: true, result: readRoll(r) };
  },
  levelOf: (actor) => actor?.level ?? actor?.system?.details?.level?.value ?? null
};

const dnd5e = {
  id: "dnd5e",
  groups(actor) {
    if (!actor) return [];
    const ab = actor.system?.abilities ?? {}, sk = actor.system?.skills ?? {};
    const abilities = [], saves = [];
    for (const [key, cfg] of Object.entries(CONFIG.DND5E?.abilities ?? {})) {
      if (!ab[key]) continue;
      const label = game.i18n.localize(cfg.label ?? cfg);
      abilities.push({ slug: key, label, mod: ab[key].mod });
      saves.push({ slug: key, label, mod: ab[key].save?.value ?? ab[key].save });
    }
    const skills = [];
    for (const [key, cfg] of Object.entries(CONFIG.DND5E?.skills ?? {})) {
      if (!sk[key]) continue;
      skills.push({ slug: key, label: game.i18n.localize(cfg.label ?? cfg), mod: sk[key].total });
    }
    skills.sort((a, b) => a.label.localeCompare(b.label));
    return [
      { kind: "ability", label: t("GRR.Cat.ability"), checks: abilities },
      { kind: "save", label: t("GRR.Cat.save"), checks: saves },
      { kind: "skill", label: t("GRR.Cat.skill"), checks: skills }
    ];
  },
  async roll(actor, req) {
    const config = {};
    if (req.dc) config.target = Number(req.dc);
    if (req.advantage === "advantage") { config.advantage = true; config.rolls = [{ options: { advantage: true } }]; }
    else if (req.advantage === "disadvantage") { config.disadvantage = true; config.rolls = [{ options: { disadvantage: true } }]; }
    if (req.bonus) config.situational = signed(req.bonus);
    const message = req.secret ? { rollMode: "blindroll" } : {};
    let p;
    if (req.kind === "ability") p = actor.rollAbilityCheck?.({ ...config, ability: req.slug }, {}, message);
    else if (req.kind === "save") p = actor.rollSavingThrow?.({ ...config, ability: req.slug }, {}, message);
    else p = actor.rollSkill?.({ ...config, skill: req.slug }, {}, message);
    if (!p) return { ok: false };
    const r = await p;
    if (!r) return { ok: true, cancelled: true };
    const res = readRoll(r);
    if (res && req.dc) res.degree = res.total >= req.dc ? (res.d20 === 20 ? 3 : 2) : (res.d20 === 1 ? 0 : 1);
    return { ok: true, result: res };
  },
  levelOf: (actor) => actor?.system?.details?.level ?? null
};

const ADAPTERS = { pf2e, dnd5e };

export const adapter = () => ADAPTERS[game.system.id] ?? null;
export const supported = () => Object.keys(ADAPTERS);

export function groupsFor(actor) {
  try { return adapter()?.groups(actor) ?? []; } catch (err) { console.warn(`${MOD_ID} | testes de ${actor?.name}`, err); return []; }
}

/**
 * Testes que todos os personagens têm em comum, com o modificador de cada um.
 * Cada teste volta com `mods: [{actorId, mod}]`.
 */
export function sharedGroups(actors) {
  if (!actors.length) return [];
  const all = actors.map(a => ({ a, groups: groupsFor(a) }));
  return all[0].groups.map(cat => {
    const checks = [];
    for (const c of cat.checks) {
      const mods = [];
      let everyone = true;
      for (const { a, groups } of all) {
        const hit = groups.find(g => g.kind === cat.kind)?.checks.find(x => x.slug === c.slug);
        if (!hit) { everyone = false; break; }
        mods.push({ actorId: a.id, mod: hit.mod });
      }
      if (everyone) checks.push({ ...c, mods });
    }
    return { ...cat, checks };
  });
}

/** Nome do teste no personagem (ou o slug). */
export function labelFor(actor, kind, slug) {
  return groupsFor(actor).find(g => g.kind === kind)?.checks.find(c => c.slug === slug)?.label ?? slug;
}

export function modFor(actor, kind, slug) {
  return groupsFor(actor).find(g => g.kind === kind)?.checks.find(c => c.slug === slug)?.mod ?? null;
}

export async function rollFor(actor, req) {
  const ad = adapter();
  if (!ad || !actor) return { ok: false };
  const kind = req.kind === "lore" ? "skill" : req.kind;
  return ad.roll(actor, { ...req, kind });
}

export const levelOf = (actor) => adapter()?.levelOf?.(actor) ?? null;
export { signed };
