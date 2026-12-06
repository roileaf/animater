// Settings rows and option steps for the welcome tour chapters.
//
// Kept apart from tour-kit.mjs: the settings window imports the chapters (through the welcome tour), so a tour-kit that
// imported SETTINGS_TABS would make every chapter module run before tour-kit's own constants exist (seen: "Cannot
// access 'WORKSPACE' before initialization"). tour-kit comes first here, and a chapter only calls optionStep, a function
// declaration, while its module is read; the rows are looked up when a step is shown or filtered.
import { read, optionShow, quietly, setting, reveal, control, SETTINGS, parkAt, parking } from "./tour-kit.mjs";
import { SETTINGS_TABS } from "../ui/settings-window.mjs";

// A SETTINGS_TABS row is claimed by its world key, else its local key, else its menu or id (menu, checklist and mirror
// rows).
export function rowKey(row) { return row.world ?? row.local ?? row.menu ?? row.id; }
let rows = null;
// The SETTINGS_TABS row claimed by `key`, else null.
export function rowOf(key) {
  rows ??= new Map(SETTINGS_TABS.flatMap((tab) => tab.rows.map((row) => [rowKey(row), row])));
  return rows.get(key) ?? null;
}
// An option step: the settings tab beside the field, the chapter's own staging, then the demo with the feature on (a GM
// may have turned it off, on this screen or for everyone). The screen's switch is the row's own `local`, which some
// rows share (inspirationGlow's is heroPointGlowLocal). An extra (a field) needs the row's world switch on to do
// anything. The step plays only where its row applies: `when`, unless the chapter gives its own (chapterSteps also
// checks the row's). An explain-only step only points: it never turns a switch on.
// A workspace (or showcase) a step before left open is put away first (windowsBack), unless the step says it wants it
// (`workspace: true`). `focus(ctx)` names what the demo plays on, in scene pixels (tour-kit focusBox: points or rects,
// such as the practice room or a house): the camera frames it with the practice tokens beside the settings window, and
// again after the stage, which may have made the pieces it names (a scout, a giant); the hand then waits over it, and
// parks there whenever what it points at is missing. Without a focus the hand parks on the row the caption is about.
// All of that up to the demo's switches is tour-kit optionShow, which a chapter's own option builder calls too.
export function optionStep(tab, row, field, demo, { stage, explainOnly = false, when, focus = null, workspace = false } = {}) {
  // A focus that throws (a piece not made yet) frames the tokens alone.
  const focusOf = (ctx) => { if (!focus) return null; try { return focus(ctx) ?? null; } catch { return null; } };
  return {
    kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
    when: when ?? ((env) => rowOf(row)?.when?.(env) ?? true),
    show: async (hand, ctx) => {
      // The hand waits over the focus only once the caption's row is revealed (below).
      await optionShow(ctx, tab, { hand, focus: focus ? focusOf : null, stage, workspace, hover: false });
      const { local, world } = explainOnly ? {} : rowOf(row) ?? {};
      if (local && read(local) === false) await quietly(ctx, local, true);
      if (field && world && read(world) === false) await setting(hand, ctx, world, true);
      // The row the caption is about in view (its extra opened out of its group), whatever the demo then points at.
      // (A drawn row's data-row is its key: world, else local, else menu or id, as rowKey.)
      const subject = reveal(field ? control(field) : `${SETTINGS} [data-row="${row}"]`);
      if (focus) { const p = parking(); if (p) await hand.moveTo?.(p, 400); }
      else {
        const r = subject?.getBoundingClientRect?.();
        if (r && (r.width > 0 || r.height > 0)) parkAt({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }
      await demo(hand, ctx);
    },
  };
}
// A chapter's own option-step builder: optionStep on one settings tab with the chapter's stage. `locals` names a row's
// screen switch where the chapter keeps its own list of them (a map chapter's LOCAL); it is turned on, when off, before
// the demo, as optionStep turns on the row's own. An explain-only step turns nothing on. `focus` (the chapter's, for every
// step) and `workspace` as optionStep takes them; a step's own focus or workspace wins over the chapter's.
export function optionFor({ tab, locals = {}, stage, focus = null, workspace = false } = {}) {
  return (row, field, demo, { explainOnly = false, when, focus: own = focus, workspace: wants = workspace } = {}) => optionStep(tab, row, field, async (hand, ctx) => {
    const local = explainOnly ? null : locals[row];
    if (local && read(local) === false) await quietly(ctx, local, true);
    await demo(hand, ctx);
  }, { stage, explainOnly, when, focus: own, workspace: wants });
}
