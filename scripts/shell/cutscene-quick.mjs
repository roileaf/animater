// The 🎬 toolbar button's list of the scene's cutscenes: ▶ Show plays one to everyone at once, ✎ opens the editor,
// "+ New cutscene" opens the editor on a new one. A cutscene dragged by ⠿ onto the hotbar becomes a macro.
// Foundry and the DOM are touched only inside functions, so this file imports under plain node.
import { QUICK_CSS, QUICK_DRAG_TYPE, quickListHtml, cutsceneMacro } from "../ui/cutscene-quick-html.mjs";
import { loadCutscenes, presentCutscene, presenting } from "./cutscene-present.mjs";
import { openCutsceneEditor, editorOpen } from "./cutscene-editor.mjs";

const STYLE_ID = "anim-cut-quick-css";
let pop = null;

export function cutsceneListOpen() {
  return !!pop;
}

export function closeCutsceneList() {
  if (!pop) return;
  const p = pop;
  pop = null;
  for (const off of p.offs) { try { off(); } catch { /* gone */ } }
  p.el.remove();
}

// The toolbar button: with the editor open it brings the editor forward instead (the list would sit under it).
export function toggleCutsceneList(anchor) {
  if (pop) { closeCutsceneList(); return false; }
  const game = globalThis.game, canvas = globalThis.canvas, doc = globalThis.document;
  if (!game?.user?.isGM || !canvas?.ready || !canvas.scene || !doc?.createElement) return false;
  if (editorOpen()) { openCutsceneEditor(); return false; }
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = QUICK_CSS;
    doc.head.appendChild(style);
  }
  const el = doc.createElement("div");
  el.className = "anim-cut-quick";
  // The welcome tour's Cutscenes chapter finds the list by this.
  el.setAttribute("data-cutscene-list", "");
  doc.body.appendChild(el);
  pop = { el, offs: [], scene: canvas.scene };
  paint();
  place(el, anchor ?? doc.querySelector('[data-tool="animaterCutscenes"]'));

  const win = globalThis.window ?? globalThis;
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); pop.offs.push(() => target.removeEventListener(type, fn, opts)); };
  on(el, "click", onClick);
  on(el, "dragstart", onDragStart);
  // A press anywhere else, Escape, or a scene change closes it; the toolbar button toggles it itself.
  on(win, "pointerdown", (e) => {
    if (el.contains(e.target) || e.target?.closest?.('[data-tool="animaterCutscenes"]')) return;
    closeCutsceneList();
  }, true);
  on(win, "keydown", (e) => { if (e.key === "Escape") closeCutsceneList(); }, true);
  const Hooks = globalThis.Hooks;
  if (Hooks?.on) {
    const hookId = Hooks.on("canvasTearDown", () => closeCutsceneList());
    pop.offs.push(() => Hooks.off("canvasTearDown", hookId));
  }
  return true;
}

function paint() {
  if (!pop) return;
  const list = Object.values(loadCutscenes(pop.scene)).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  pop.el.innerHTML = quickListHtml({ sceneName: pop.scene.name ?? "", list, playing: presenting() });
}

// Right of the button, its top level with the button's, kept on screen.
function place(el, anchor) {
  const win = globalThis.window ?? globalThis;
  const r = anchor?.getBoundingClientRect?.();
  const left = r ? r.right + 8 : 70;
  const top = r ? r.top : 70;
  el.style.left = `${Math.max(8, Math.min(left, (win.innerWidth ?? 1200) - 340))}px`;
  el.style.top = `${Math.max(8, Math.min(top, (win.innerHeight ?? 800) - (el.offsetHeight || 200) - 8))}px`;
}

function onClick(e) {
  const btn = e.target?.closest?.("[data-q]");
  if (!btn || btn.disabled) return;
  const q = btn.dataset.q;
  const scene = pop?.scene;
  const id = btn.dataset.id;
  if (q === "show") {
    const cs = loadCutscenes(scene)[id];
    closeCutsceneList();
    if (cs) presentCutscene(cs);
  } else if (q === "edit") {
    closeCutsceneList();
    openCutsceneEditor(id);
  } else if (q === "new") {
    closeCutsceneList();
    openCutsceneEditor(null, { fresh: true });
  }
}

function onDragStart(e) {
  const grip = e.target?.closest?.("[data-drag-cs]");
  if (!grip || !e.dataTransfer) return;
  const cs = loadCutscenes(pop?.scene)[grip.dataset.dragCs];
  if (!cs) return;
  e.dataTransfer.setData("text/plain", JSON.stringify({ type: QUICK_DRAG_TYPE, sceneId: pop?.scene?.id, id: cs.id, name: cs.name }));
  e.dataTransfer.effectAllowed = "copy";
}

// A cutscene dropped on the hotbar becomes a macro in that slot (an existing macro of the same name and command is
// reused). False tells Foundry the drop was handled.
export async function cutsceneHotbarDrop(data, slot) {
  if (data?.type !== QUICK_DRAG_TYPE || !data.id) return true;
  const game = globalThis.game;
  const Macro = globalThis.Macro ?? globalThis.CONFIG?.Macro?.documentClass;
  if (!game?.user?.isGM || !Macro) return false;
  const want = cutsceneMacro(data.id, data.name);
  try {
    const macro = game.macros?.find?.((m) => m.name === want.name && m.command === want.command && m.isOwner) ?? await Macro.create(want);
    if (macro) await game.user.assignHotbarMacro(macro, slot);
  } catch (error) {
    console.warn("Animater | cutscene macro", error);
  }
  return false;
}

export function initCutsceneQuick() {
  const Hooks = globalThis.Hooks;
  if (!Hooks?.on) return;
  Hooks.on("hotbarDrop", (bar, data, slot) => {
    if (data?.type !== QUICK_DRAG_TYPE) return true;
    cutsceneHotbarDrop(data, slot);
    return false;
  });
}
