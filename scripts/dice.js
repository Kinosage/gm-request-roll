/* Desenhos dos dados em SVG (usados na janela, no aviso e no chat). */

const SHAPES = {
  d4: { outer: "50,6 94,88 6,88", inner: "" },
  d6: { outer: "14,14 86,14 86,86 14,86", inner: "" },
  d8: { outer: "50,4 94,50 50,96 6,50", inner: "6,50 94,50" },
  d10: { outer: "50,4 94,42 50,96 6,42", inner: "6,42 30,52 50,40 70,52 94,42 M30,52 50,96 M70,52 50,96" },
  d12: { outer: "50,4 94,36 77,92 23,92 6,36", inner: "50,24 71,40 63,66 37,66 29,40" },
  d20: { outer: "50,3 92,27 92,73 50,97 8,73 8,27", inner: "50,22 77,68 23,68" },
  d100: { outer: "50,4 94,42 50,96 6,42", inner: "6,42 30,52 50,40 70,52 94,42" }
};

function innerPath(spec) {
  if (!spec) return "";
  return spec.split("M").map(seg => seg.trim()).filter(Boolean).map(seg => {
    const pts = seg.split(/\s+/);
    return `M${pts.join(" L")}`;
  }).join(" ") + (spec.includes("M") ? "" : " Z");
}

/** SVG de um dado. `label` aparece no meio (ex.: "20"). */
export function dieSVG(die = "d20", { label = null, cls = "" } = {}) {
  const s = SHAPES[die] ?? SHAPES.d20;
  const txt = label ?? die.replace("d", "");
  const inner = s.inner ? `<path class="grr-die-inner" d="${innerPath(s.inner)}"/>` : "";
  const fs = String(txt).length > 2 ? 22 : 28;
  const ty = die === "d4" ? 70 : die === "d10" || die === "d100" ? 56 : 60;
  return `<svg class="grr-die ${cls}" viewBox="0 0 100 100" width="40" height="40" aria-hidden="true">
    <polygon class="grr-die-face" points="${s.outer}"/>${inner}
    <text class="grr-die-text" x="50" y="${ty}" text-anchor="middle" font-size="${fs}">${txt}</text>
  </svg>`;
}
