// Keeps Animater's first-login prompts out of the way of a tour: work asked during a tour waits until it ends, and
// prompts already on screen are hidden (windows) or taken down and shown again (notices) while it runs.
import { ID } from "../core/model.mjs";
import { isTouring, onTourChange } from "./tour-session.mjs";

export const TOUR_HOLD_DELAY = 1500;
export const HELD_WINDOWS = [`${ID}-welcome`, `${ID}-immersion`];

let queue = [];
let timer = null;
const notices = [];
let hidden = [];

function runOne(fn) {
  try { fn(); } catch (e) { console.warn(`Animater | tour hold: ${e?.message ?? e}`); }
}

function flush() {
  timer = null;
  if (isTouring()) return;
  const work = queue;
  queue = [];
  for (const fn of work) runOne(fn);
}

export function afterTour(fn) {
  if (!isTouring() && !queue.length && timer === null) return void runOne(fn);
  queue.push(fn);
}

export function holdNotice(show) {
  const entry = { show, notice: null };
  notices.push(entry);
  afterTour(() => { entry.notice = show(); });
}

const heldApps = () => [...(globalThis.foundry?.applications?.instances?.values?.() ?? [])]
  .filter((app) => app?.rendered && app.element?.style && HELD_WINDOWS.includes(app.id ?? app.options?.id));

function began() {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  for (const app of heldApps()) {
    hidden.push({ app, display: app.element.style.display });
    app.element.style.display = "none";
  }
  const nf = globalThis.ui?.notifications;
  for (const entry of notices) {
    const n = entry.notice;
    if (!n || !nf?.has?.(n)) continue;
    nf.remove(n);
    entry.notice = null;
    afterTour(() => { entry.notice = entry.show(); });
  }
}

function ended() {
  for (const { app, display } of hidden) if (app.element?.style) app.element.style.display = display;
  hidden = [];
  if (queue.length && timer === null) timer = setTimeout(flush, TOUR_HOLD_DELAY);
}

onTourChange((touring) => (touring ? began() : ended()));
