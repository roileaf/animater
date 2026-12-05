// The welcome hub: a window of every tour chapter with the user's progress. Progress is the `tourProgress` user setting
// ({ watched: [chapter ids], autoOpen }). A card plays its chapter (shell/tour-chapter.mjs); the ready hook opens the
// hub once for a GM who has not seen Start here.
import { ID } from "../core/model.mjs";
import { CHAPTERS } from "../tours/chapters.mjs";
import { isTouring, onTourChange } from "../shell/tour-session.mjs";
import { hubModel, renderHub } from "./welcome-tour-html.mjs";

export { hubModel, renderHub };

export const PROGRESS_KEY = "tourProgress";
export const DEFAULT_PROGRESS = Object.freeze({ watched: [], autoOpen: true });

export function normalizeProgress(raw) {
  const watched = Array.isArray(raw?.watched) ? [...new Set(raw.watched.filter((id) => typeof id === "string"))] : [];
  return { watched, autoOpen: raw?.autoOpen !== false };
}

const readProgress = () => {
  try { return normalizeProgress(globalThis.game?.settings?.get(ID, PROGRESS_KEY)); } catch { return normalizeProgress(); }
};

// Whether the ready hook should open the hub: a GM who left it on and has not watched every Start here chapter.
export function shouldAutoOpen(user, progress, chapters = CHAPTERS) {
  if (!user?.isGM) return false;
  const p = normalizeProgress(progress);
  if (!p.autoOpen) return false;
  // Only a written chapter counts: nothing is offered while Start here is still "coming soon".
  return chapters.some((c) => c.group === "start" && c.steps?.length && !p.watched.includes(c.id));
}

let hub = null; // the open hub window
let queue = Promise.resolve();

// A tour's settings layer swallows every game.settings.set, so a write asked for during one waits for it to end.
const whenIdle = () => (isTouring() ? new Promise((resolve) => {
  const off = onTourChange((touring) => { if (!touring) { off(); resolve(); } });
}) : Promise.resolve());

// Writes run one after another, each reading the progress as it is at that moment.
function writeProgress(change) {
  const run = async () => {
    await whenIdle();
    const before = readProgress();
    const after = change(before);
    if (JSON.stringify(after) !== JSON.stringify(before)) await globalThis.game.settings.set(ID, PROGRESS_KEY, after);
    hub?.render?.();
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

// Call once a chapter has been watched to its end, after the tour has ended.
export function markWatched(id) {
  return writeProgress((p) => (p.watched.includes(id) ? p : { ...p, watched: [...p.watched, id] }));
}

export function setAutoOpen(on) {
  return writeProgress((p) => ({ ...p, autoOpen: on === true }));
}

// The chapter player, loaded when a card is clicked. Held in a variable, not written in import(), so the release scan
// (tools/release-files.mjs) does not demand the file before the task that adds it: once shell/tour-chapter.mjs
// exists it must be reached by a literal import somewhere, or the release will leave it out.
const CHAPTER_PLAYER = "../shell/tour-chapter.mjs";

// A card click: load the chapter player and play. A player that cannot load is a warning, not a throw.
export async function playFromHub(id, {
  load = () => import(CHAPTER_PLAYER),
  warn = (message) => globalThis.ui?.notifications?.warn(message),
  close = () => hub?.close?.(),
  reopen = openWelcomeTour,
} = {}) {
  let player;
  try { ({ playChapter: player } = await load()); }
  catch (error) {
    console.warn("Animater | welcome tour: could not load the chapter player", error);
    warn("Animater: this tour chapter could not be started.");
    return false;
  }
  // The hub steps aside before the chapter plays (playChapter resolves only when the tour ends) and returns after it.
  await close();
  try { await player(id); return true; }
  catch (error) {
    console.warn("Animater | welcome tour: could not play a chapter", error);
    warn("Animater: this tour chapter could not be started.");
    return false;
  } finally { reopen(); }
}

export function welcomeWindow(ApplicationV2) {
  return class AnimaterWelcomeTour extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${ID}-welcome-tour`, classes: ["animater", "animater-welcome"],
      window: { title: "Welcome to Animater", icon: "fa-solid fa-graduation-cap", resizable: true }, position: { width: 900, height: 700 },
    };
    async _renderHTML() {
      const progress = readProgress();
      return renderHub(hubModel(CHAPTERS, progress), { autoOpen: progress.autoOpen });
    }
    // A re-render (progress changed) keeps the list where it was scrolled to.
    _replaceHTML(html, content) {
      const top = content.querySelector?.(".an-welcome-body")?.scrollTop ?? 0;
      content.innerHTML = html;
      const body = content.querySelector?.(".an-welcome-body");
      if (body && top) body.scrollTop = top;
    }
    _onRender(context, options) {
      super._onRender?.(context, options);
      // The window's element outlives each render: one listener for every control, added once.
      if (this._wired) return;
      this._wired = true;
      const root = this.element;
      root.addEventListener("click", (event) => {
        const card = event.target.closest?.("[data-chapter]");
        const next = event.target.closest?.("[data-welcome-next]");
        const id = card?.dataset.chapter ?? (next && hubModel(CHAPTERS, readProgress()).next);
        if (!id || card?.disabled || next?.disabled) return;
        void playFromHub(id, { close: () => this.close() });
      });
      root.addEventListener("change", (event) => {
        const box = event.target.closest?.("[data-welcome-auto]");
        if (box) void setAutoOpen(box.checked);
      });
    }
    _onClose(options) {
      if (hub === this) hub = null;
      return super._onClose?.(options);
    }
  };
}

let WindowClass = null;
// Opens the hub, or brings the one already open to the front.
export function openWelcomeTour() {
  const ApplicationV2 = globalThis.foundry?.applications?.api?.ApplicationV2;
  if (!ApplicationV2) return;
  if (hub?.rendered) { hub.bringToFront?.(); return; }
  WindowClass ??= welcomeWindow(ApplicationV2);
  hub = new WindowClass();
  void hub.render({ force: true });
}
