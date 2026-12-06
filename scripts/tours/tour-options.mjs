// Settings rows and option steps for the welcome tour chapters.
//
// Kept apart from tour-kit.mjs: the settings window imports the chapters (through the welcome tour), so a tour-kit that
// imported SETTINGS_TABS would make every chapter module run before tour-kit's own constants exist (seen: "Cannot
// access 'WORKSPACE' before initialization"). tour-kit comes first here, and a chapter only calls optionStep, a function
// declaration, while its module is read; the rows are looked up when a step is shown or filtered.
import { read, settingsAside, quietly, setting, reveal, control, SETTINGS } from "./tour-kit.mjs";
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
export function optionStep(tab, row, field, demo, { stage, explainOnly = false, when } = {}) {
  return {
    kind: "option", row, ...(field ? { field } : {}), ...(explainOnly ? { explainOnly: true } : {}),
    when: when ?? ((env) => rowOf(row)?.when?.(env) ?? true),
    show: async (hand, ctx) => {
      await settingsAside(ctx, tab);
      await stage?.(hand, ctx);
      const { local, world } = explainOnly ? {} : rowOf(row) ?? {};
      if (local && read(local) === false) await quietly(ctx, local, true);
      if (field && world && read(world) === false) await setting(hand, ctx, world, true);
      // The row the caption is about in view (its extra opened out of its group), whatever the demo then points at.
      // (A drawn row's data-row is its key: world, else local, else menu or id, as rowKey.)
      reveal(field ? control(field) : `${SETTINGS} [data-row="${row}"]`);
      await demo(hand, ctx);
    },
  };
}
// A chapter's own option-step builder: optionStep on one settings tab with the chapter's stage. `locals` names a row's
// screen switch where the chapter keeps its own list of them (a map chapter's LOCAL); it is turned on, when off, before
// the demo, as optionStep turns on the row's own. An explain-only step turns nothing on.
export function optionFor({ tab, locals = {}, stage } = {}) {
  return (row, field, demo, { explainOnly = false, when } = {}) => optionStep(tab, row, field, async (hand, ctx) => {
    const local = explainOnly ? null : locals[row];
    if (local && read(local) === false) await quietly(ctx, local, true);
    await demo(hand, ctx);
  }, { stage, explainOnly, when });
}
