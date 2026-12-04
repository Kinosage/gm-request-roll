import { MOD_ID, SOCKET } from "./constants.js";
import { t } from "./i18n.js";
import { adapter, supported, groupsFor } from "./adapters.js";
import { createRequest, applyResult, remind, closeRequest, getRequest, setting } from "./requests.js";
import { enqueue, cancel, openPending, updateTray } from "./prompt.js";
import { registerChat } from "./chat.js";
import { registerFx, rescan } from "./fx.js";
import { RequestApp } from "./request-app.js";

/* GM Request Roll 2.0 — o Mestre pede um teste, o jogador recebe um aviso
 * na tela e rola pela janela do próprio sistema; o chat acompanha ao vivo. */

function registerSettings() {
  const reg = (key, data) => game.settings.register(MOD_ID, key, data);
  reg("language", {
    name: "Idioma / Language", hint: "Idioma das janelas e avisos do módulo (por usuário). / Module language (per user).",
    scope: "client", config: true, type: String,
    choices: { auto: "Automático / Automatic", "pt-BR": "Português (Brasil)", en: "English" },
    default: "auto",
    onChange: () => { RequestApp.rerender(); ui.chat?.render?.(); }
  });
  reg("fateRollEnabled", {
    name: t("GRR.Setting.Fate.Name"), hint: t("GRR.Setting.Fate.Hint"),
    scope: "world", config: true, type: Boolean, default: false, onChange: () => RequestApp.rerender()
  });
  reg("chatVisibility", {
    name: t("GRR.Setting.Chat.Name"), hint: t("GRR.Setting.Chat.Hint"),
    scope: "world", config: true, type: String, default: "public",
    choices: { public: t("GRR.Setting.Chat.Public"), private: t("GRR.Setting.Chat.Private") }
  });
  reg("showDCDefault", {
    name: t("GRR.Setting.ShowDC.Name"), hint: t("GRR.Setting.ShowDC.Hint"),
    scope: "world", config: true, type: Boolean, default: true
  });
  reg("closeOnSend", {
    name: t("GRR.Setting.Close.Name"), hint: t("GRR.Setting.Close.Hint"),
    scope: "client", config: true, type: Boolean, default: true
  });
  reg("notifyDone", {
    name: t("GRR.Setting.Done.Name"), hint: t("GRR.Setting.Done.Hint"),
    scope: "client", config: true, type: Boolean, default: true
  });
  reg("tokenFx", {
    name: t("GRR.Setting.Fx.Name"), hint: t("GRR.Setting.Fx.Hint"),
    scope: "client", config: true, type: Boolean, default: true, onChange: () => rescan()
  });
  reg("dimScreen", {
    name: t("GRR.Setting.Dim.Name"), hint: t("GRR.Setting.Dim.Hint"),
    scope: "client", config: true, type: Boolean, default: true
  });
  reg("sound", {
    name: t("GRR.Setting.Sound.Name"), hint: t("GRR.Setting.Sound.Hint"),
    scope: "client", config: true, type: Boolean, default: true
  });
  reg("recent", { scope: "client", config: false, type: Object, default: { list: [] } });
}

function onSocket(data) {
  if (!data?.type) return;
  switch (data.type) {
    case "request":
    case "fate-roll": enqueue(data); break;
    case "cancel": cancel(data.messageId); break;
    case "result": applyResult(data); break;
  }
}

/** API pública. `openRequestDialog` continua igual à 1.x (o Ateliê usa). */
function buildApi() {
  return {
    openRequestDialog: (preset) => RequestApp.open(preset ?? {}),
    openFateDialog: (preset) => RequestApp.open({ ...(preset ?? {}), mode: "fate" }),
    /** Pede direto, sem janela: { userIds, kind, slug, dc, showDC, secret, advantage, bonus, note } ou { mode: "fate", userIds, die }. */
    request: (spec) => createRequest(spec),
    remind: (message) => remind(message ?? lastRequestMessage()),
    close: (message) => closeRequest(message ?? lastRequestMessage()),
    openPending,
    checksFor: (actor) => groupsFor(actor),
    supportedSystems: supported
  };
}

function lastRequestMessage() {
  return game.messages.contents.slice().reverse().find(m => getRequest(m));
}

function registerAtelie(api) {
  const hub = game.modules.get("atelie-hub");
  if (!hub?.active || typeof hub.api?.register !== "function") return;
  hub.api.register({
    id: MOD_ID,
    icon: "fa-solid fa-dice-d20",
    color: "#8e5bd6",
    blurb: t("GRR.Hub.Blurb"),
    tools: ["gmRequestRoll"],
    actions: [
      { id: "open", label: t("GRR.Hub.Open"), icon: "fa-solid fa-dice-d20", gm: true, main: true, run: (a) => a.openRequestDialog() },
      { id: "fate", label: t("GRR.Hub.Fate"), icon: "fa-solid fa-dice", gm: true, visible: () => setting("fateRollEnabled", false), run: (a) => a.openFateDialog() },
      { id: "remind", label: t("GRR.Hub.Remind"), icon: "fa-solid fa-bell", gm: true, run: (a) => a.remind() },
      { id: "pending", label: t("GRR.Hub.Pending"), icon: "fa-solid fa-hourglass-half", player: true, run: (a) => a.openPending() }
    ],
    sheet: [
      { id: "ask", label: t("GRR.Hub.Sheet"), icon: "fa-solid fa-dice-d20", gm: true, run: (actor, a) => a.openRequestDialog({ actorId: actor.id }) }
    ]
  });
}

Hooks.once("init", () => {
  registerSettings();
  registerChat();
  registerFx();
});

Hooks.once("setup", () => {
  const api = buildApi();
  game.modules.get(MOD_ID).api = api;
  registerAtelie(api);
});

Hooks.once("ready", () => {
  game.socket.on(SOCKET, onSocket);
  if (game.user.isGM && !adapter()) console.warn(`${MOD_ID} | sistema "${game.system.id}" sem suporte. Suportados: ${supported().join(", ")}.`);
  if (!game.user.isGM) {
    updateTray();
    // Quem entrou depois do pedido também recebe o aviso.
    setTimeout(() => openPending({ onlyNew: true }), 1500);
  }
});

Hooks.on("userConnected", () => RequestApp.rerender());

Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM) return;
  const tokens = controls.tokens ?? controls.token;
  if (!tokens?.tools) return;
  tokens.tools.gmRequestRoll = {
    name: "gmRequestRoll",
    title: t("GRR.Title"),
    icon: "fa-solid fa-dice-d20",
    button: true,
    order: Object.keys(tokens.tools).length + 1,
    onChange: () => RequestApp.open(),
    visible: true
  };
});
