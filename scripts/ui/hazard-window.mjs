// What a hazard's strikes and actions look like (shell/hazard-play.mjs): one line for each, with the look it gets by itself, any other,
// one of the GM's own traps or none, and that look's own settings under it. Saved on the item.
import { TRAP_KINDS, makesWalls, cleanTrap, trapDefaults, trapKind, trapUpdate } from "../engines/traps/trap-model.mjs";
import { element, button, icon, tip } from "./region-panel-sections.mjs";
import { choice } from "./region-steps-ui.mjs";
import { trapSections } from "./trap-panel.mjs";

export const offersHazard = (actor, gm) => gm === true && actor?.type === "hazard";
export const hazardItems = (actor) => [...(actor?.items ?? [])].filter((i) => ["melee", "action"].includes(i.type)).sort((a, b) => (a.type === b.type ? (a.sort ?? 0) - (b.sort ?? 0) : a.type === "melee" ? -1 : 1));
/** What to save of a choice over the one saved before (trap-model.mjs trapUpdate). */
export const savedLook = (was, look) => (look.kind === "none" ? { kind: "none" } : trapUpdate(was?.kind === "none" ? { ...was, kind: look.kind } : was, look));

/**
 * One element for each strike and action. lookOf(item) → { trap, own }; autoOf(item) its look by itself or null; opened the ids of those
 * with their settings shown, toggle(id); save(item, look): null for by itself, { kind: "none" } or a whole trap; play(item, trap);
 * `controls` what trapSections takes (thumb, mine, saveMine, dropMine, pickFile, recipes).
 */
export function hazardRows({ actor, lookOf, autoOf, opened, toggle, save, play, controls = {} }) {
  const mine = (controls.mine ?? []).filter((m) => cleanTrap(m.trap) && !makesWalls(m.trap.kind));
  return hazardItems(actor).map((item) => {
    const { trap, own } = lookOf(item), auto = autoOf(item), box = element("div", "an-hazard-item"), line = element("div", "an-hazard-line"), open = opened.has(item.id) && !!trap;
    const same = own && trap ? mine.findIndex((m) => JSON.stringify({ ...cleanTrap(m.trap), when: "step", from: null }) === JSON.stringify(trap)) : -1;
    const picture = element("span", "an-hazard-picture"), src = trap && controls.thumb?.(trap); if (src) { const img = element("img"); img.src = src; img.alt = ""; picture.append(img); } else picture.append(icon(trap ? "fa-image" : "fa-ban"));
    const name = element("span", "an-hazard-name"); name.append(element("b", "", item.name), element("span", "", item.type === "melee" ? "Strike" : "Action"));
    const looks = choice([["auto", `${auto ? trapKind(auto.kind).name : "None"} (auto)`], ["none", "None"], ...TRAP_KINDS.filter((k) => !makesWalls(k.id)).map((k) => [k.id, k.name, k.group]), ...mine.map((m, i) => [`mine:${i}`, m.name, "Mine"])],
      !own ? "auto" : !trap ? "none" : same >= 0 ? `mine:${same}` : trap.kind, `Look of ${item.name}`,
      (v) => save(item, v === "auto" ? null : v === "none" ? { kind: "none" } : v.startsWith("mine:") ? cleanTrap(mine[Number(v.slice(5))].trap) : trapDefaults(v)));
    const act = (glyph, label, words, on, run) => { const b = button("", on === "open" ? "an-hazard-act an-rp-on" : "an-hazard-act", () => { if (on) run(); }); b.disabled = !on; b.append(icon(glyph)); tip(b, words); b.setAttribute("aria-label", label); return b; };
    line.append(picture, name, looks, act("fa-sliders", `Customize ${item.name}`, "Customize", !trap ? false : open ? "open" : true, () => toggle(item.id)), act("fa-play", `Play ${item.name}`, "Play it, on your screen only", !!trap, () => play(item, trap)));
    box.append(line);
    if (open) { const more = element("div", "an-hazard-more"); more.append(...trapSections({ ...controls, mine: [], trap, save: (t) => save(item, t), onSheet: true }).custom); box.append(more); }
    return box;
  });
}

const windows = new Map();
/** The window for one hazard. `make(actor, redraw)` gives what hazardRows takes besides the actor and what is open. */
export function openHazardWindow(actor, make) {
  const id = `animater-hazard-${String(actor.uuid).replace(/[^\w-]/g, "-")}`, was = windows.get(id); if (was?.rendered) { was.bringToFront?.(); return was; }
  const opened = new Set(), { ApplicationV2 } = foundry.applications.api;
  class HazardWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = { classes: ["animater-hazard-window"], window: { icon: "fa-solid fa-burst", resizable: true }, position: { width: 480, height: "auto" } };
    get title() { return `Hazard looks: ${actor.name}`; }
    async _renderHTML() {
      const root = element("div", "an-region-panel an-hazard-panel"), redraw = () => { if (this.rendered) void this.render(); };
      const rows = hazardRows({ ...make(actor, redraw), actor, opened, toggle: (item) => { if (!opened.delete(item)) opened.add(item); redraw(); } });
      root.append(element("p", "an-hazard-note", "Each plays by itself when you roll or use it, at your targets, in its template or where the hazard stands. While the hazard is hidden, only GMs see it."));
      if (rows.length) root.append(...rows); else root.append(element("p", "an-hazard-note", "This hazard has no strikes or actions."));
      return root;
    }
    _replaceHTML(root, content) { const top = content.scrollTop; content.replaceChildren(root); content.scrollTop = top; }
    _onFirstRender(...a) { super._onFirstRender?.(...a); const changed = (item) => { if (item?.parent?.uuid === actor.uuid && this.rendered) void this.render(); }; this.hooks = ["updateItem", "createItem", "deleteItem"].map((name) => [name, Hooks.on(name, (item) => { changed(item); })]); }
    _onClose(...a) { super._onClose?.(...a); for (const [name, n] of this.hooks ?? []) Hooks.off(name, n); windows.delete(id); }
  }
  const app = new HazardWindow({ id }); windows.set(id, app); void app.render({ force: true }); return app;
}
