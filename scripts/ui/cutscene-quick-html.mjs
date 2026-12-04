// The 🎬 cutscene list: what the toolbar button opens. Each of the scene's cutscenes can be shown to everyone at once
// (▶ Show) or opened in the editor (✎); "+ New cutscene" opens the editor on a new one. A cutscene dragged by its ⠿
// onto the hotbar becomes a macro that shows it in one click. Pure: HTML and the macro's data only.
import { esc } from "./cutscene-editor-html.mjs";

export const QUICK_DRAG_TYPE = "AnimaterCutscene";
export const MACRO_ICON = "icons/svg/video.svg";

export const QUICK_CSS = `
.anim-cut-quick{position:fixed;z-index:100;width:330px;max-height:70vh;overflow:auto;background:#1d1f25;color:#e7e3da;border:1px solid #33363f;border-radius:8px;box-shadow:0 8px 30px #000a;font:13px/1.4 "Segoe UI",system-ui,sans-serif}
.anim-cut-quick h4{margin:0;padding:10px 12px;border-bottom:1px solid #33363f;font-size:13px;display:flex;justify-content:space-between;gap:8px}
.anim-cut-quick h4 span{color:#9a968c;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.anim-cut-quick .cs{display:flex;align-items:center;gap:6px;padding:8px 12px;border-bottom:1px solid #2a2c33}
.anim-cut-quick .grip{cursor:grab;color:#9a968c;padding:0 2px}
.anim-cut-quick .nm{flex:1;min-width:0}
.anim-cut-quick .nm b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.anim-cut-quick .nm small{color:#9a968c}
.anim-cut-quick button{font:inherit;color:#e7e3da;background:#24262d;border:1px solid #33363f;border-radius:5px;padding:4px 9px;cursor:pointer;width:auto;line-height:1.4;margin:0}
.anim-cut-quick button:hover{border-color:#e0b25b}
.anim-cut-quick button.show{background:#3a2f1c;border-color:#e0b25b;color:#e0b25b}
.anim-cut-quick button:disabled{opacity:.45;cursor:default}
.anim-cut-quick .empty{padding:12px;color:#9a968c}
.anim-cut-quick .foot{padding:8px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;color:#9a968c;font-size:12px}
`;

const f1 = (n) => (Number.isFinite(+n) ? (+n).toFixed(1) : "0.0");

// One line under a cutscene's name: how long it is and how many waits it has.
export function cutsceneSummary(cs) {
  const waits = Array.isArray(cs?.waits) ? cs.waits.length : 0;
  return `${f1(cs?.length)} s${waits ? ` · ${waits} wait${waits === 1 ? "" : "s"}` : ""}`;
}

// list: the scene's cutscenes; playing: one is being shown now (Show is off until it ends).
export function quickListHtml({ sceneName = "", list = [], playing = false } = {}) {
  const rows = list.map((cs) => `<div class="cs">`
    + `<span class="grip" draggable="true" data-drag-cs="${esc(cs.id)}" title="Drag onto the hotbar to show it in one click">⠿</span>`
    + `<div class="nm"><b>${esc(cs.name || "Cutscene")}</b><small>${cutsceneSummary(cs)}</small></div>`
    + `<button class="show" data-q="show" data-id="${esc(cs.id)}"${playing ? " disabled" : ""} title="Play it on every screen now">▶ Show</button>`
    + `<button data-q="edit" data-id="${esc(cs.id)}" title="Open it in the editor">✎</button>`
    + `</div>`).join("");
  return `<h4>Cutscenes <span>${esc(sceneName)}</span></h4>`
    + (rows || '<div class="empty">No cutscenes on this scene yet.</div>')
    + `<div class="foot"><button data-q="new">+ New cutscene</button>${list.length ? "<span>Drag ⠿ to the hotbar</span>" : ""}</div>`;
}

// The macro a cutscene dropped on the hotbar becomes. It shows the cutscene on the scene the GM is viewing.
export function cutsceneMacro(id, name) {
  const label = String(name || "Cutscene").slice(0, 100);
  return {
    name: `▶ ${label}`,
    type: "script",
    img: MACRO_ICON,
    command: `game.modules.get("animater")?.api?.cutscene?.present(${JSON.stringify(String(id))});`,
  };
}
