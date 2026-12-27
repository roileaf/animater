// Floating text styles (a settings menu, GM only): how each kind of damage and each condition is lettered, for the whole
// table. A live preview on top, the kinds below it, then the chosen one's style. Saved as the world setting
// "floatingTextStyles", holding only what differs from the original looks (engines/floattext/float-styles.mjs).
import { CONDITION_IDS, DAMAGE_IDS, FONTS, RANGES, defaultStyle, normalizeStyle, styleName } from "../engines/floattext/float-styles.mjs";

export const FLOAT_STYLES = "floatingTextStyles";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LETTERING = [["painted", "Painted"], ["metal", "Metal"], ["plain", "Plain"]];
const MOVEMENT = [["knock", "Knocked away by the blow"], ["rise", "Rises"], ["drop", "Drops and lands"], ["drift", "Drifts aside"], ["hold", "Stays on the creature"], ["list", "Listed beside the creature"]];
const SLIDERS = [["size", "Size", 5, (v) => `${v}%`], ["seconds", "Time on map", 0.1, (v) => `${Number(v).toFixed(1)} s`], ["effect", "Effect", 5, (v) => `${v}%`]];
const groupIds = (group) => (group === "conditions" ? CONDITION_IDS : DAMAGE_IDS);

// Only what differs from the original look is kept, so a look we improve later reaches everyone who left it alone.
const differing = (id, style) => { const base = defaultStyle(id); return Object.fromEntries(Object.entries(style).filter(([key, value]) => value !== base[key])); };
export function applyEdit(styles, { ids, key, value }) {
  if (key === "color" && ids.length > 1) return styles; // one colour for every kind would tell nothing apart
  const next = { ...styles };
  for (const id of ids) {
    const kept = differing(id, normalizeStyle(id, { ...next[id], [key]: value }));
    if (Object.keys(kept).length) next[id] = kept; else delete next[id];
  }
  return next;
}
export const resetStyles = (styles, ids) => Object.fromEntries(Object.entries(styles).filter(([id]) => !ids.includes(id)));

const VALUED = new Set(["frightened", "sickened", "stunned", "slowed"]);
export function exampleFact(id) {
  if (id === "miss") return { kind: "miss" };
  if (id === "tier") return { kind: "tier", tier: 2 };
  if (id === "heal" || id === "temp") return { kind: id, amount: 18, max: 60 };
  if (CONDITION_IDS.includes(id)) return { kind: "condition", slug: id === "condition" ? "" : id, name: id === "condition" ? "Deafened" : styleName(id), event: "gain", to: VALUED.has(id) ? 2 : null };
  return { kind: "damage", type: id === "untyped" ? null : id, amount: 18, max: 60 };
}

const segment = (action, options, now, extra = () => "") => `<div class="an-float-seg" role="group">${options.map(([value, label]) =>
  `<button type="button" data-action="${action}" data-value="${value}"${extra(value)} aria-pressed="${value === now}">${esc(label)}</button>`).join("")}</div>`;
export function floatingTextForm(styles, { group, id, scope }) {
  const all = scope === "all", style = normalizeStyle(id, styles[id]);
  const kinds = groupIds(group).map((k) => `<button type="button" data-action="pickStyle" data-style-id="${k}" aria-pressed="${!all && k === id}"${styles[k] ? ' class="is-changed" data-tooltip="Changed from the original look"' : ""}><i style="background:${normalizeStyle(k, styles[k]).color}"></i><span>${esc(styleName(k))}</span></button>`).join("");
  const select = (key, label, options, now) => `<label class="an-float-row"><span>${label}</span><select data-key="${key}">${options.map(([v, n]) => `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
  return `${segment("showGroup", [["damage", "Damage"], ["conditions", "Conditions"]], group)}
<div class="an-float-kinds">${kinds}</div>
<section class="an-float-style"><header><h4>${all ? (group === "conditions" ? "Every condition" : "Every kind of damage") : esc(styleName(id))}</h4>${segment("setScope", [["one", "Only this one"], ["all", "All of them"]], scope)}</header>
<div class="an-float-row"><span>Lettering</span>${segment("setStyle", LETTERING, style.letter, () => ' data-key="letter"')}</div>
${select("font", "Font", FONTS.map((f) => [f, f]), style.font)}
${select("move", "Movement", group === "conditions" ? MOVEMENT : MOVEMENT.filter(([m]) => m !== "list"), style.move)}
${all ? "" : `<label class="an-float-row"><span>Colour</span><input type="color" data-key="color" value="${style.color}"></label>`}
${SLIDERS.map(([key, label, step, say]) => `<label class="an-float-row"><span>${label}</span><input type="range" data-key="${key}" min="${RANGES[key][0]}" max="${RANGES[key][1]}" step="${step}" value="${style[key]}"><output>${say(style[key])}</output></label>`).join("\n")}
</section>
<footer class="an-float-footer"><button type="button" data-action="resetStyle"><i class="fa-solid fa-rotate-left"></i> ${all ? "Reset all of them" : "Reset this one"}</button><button type="button" data-action="tryStyle" data-tooltip="Shows on your screen only"><i class="fa-solid fa-play"></i> Try it on the selected creature</button><button type="button" data-action="saveStyles" class="an-float-save"><i class="fa-solid fa-floppy-disk"></i> Save</button></footer>`;
}

// preview(canvasElement): { show(fact, styles), stop() }. tryOn(tokenId, fact, styles): draws on this screen.
export function floatingTextMenu(ApplicationV2, { id, preview, tryOn, settings = () => globalThis.game.settings, user = () => globalThis.game.user,
  selected = () => globalThis.canvas?.tokens?.controlled?.[0]?.id ?? null, notify = (text) => globalThis.ui?.notifications?.info(text) }) {
  return class FloatingTextStyles extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${id}-floating-text`, classes: ["animater-floating-text"], window: { title: "Animater: floating text", icon: "fa-solid fa-text-height" }, position: { width: 520 },
      actions: {
        showGroup(_event, target) { const group = target.dataset.value; if (group !== this.picked.group) this.picked = { ...this.picked, group, id: groupIds(group)[group === "damage" ? 3 : 0] }; return this.redraw(); },
        pickStyle(_event, target) { this.picked = { ...this.picked, id: target.dataset.styleId, scope: "one" }; return this.redraw(); },
        setScope(_event, target) { this.picked = { ...this.picked, scope: target.dataset.value }; return this.redraw(); },
        setStyle(_event, target) { this.edit(target.dataset.key, target.dataset.value); return this.redraw(); },
        resetStyle() { this.styles = resetStyles(this.styles, this.editing); return this.redraw(); },
        tryStyle() {
          const tokenId = selected();
          if (!tokenId) return notify("Select a creature on the map first.");
          if (!tryOn(tokenId, exampleFact(this.picked.id), this.styles)) notify("This look is still getting ready. Try again in a moment.");
          return undefined;
        },
        async saveStyles() { if (!user()?.isGM) return; await settings().set(id, FLOAT_STYLES, this.styles); this.close(); },
      },
    };
    // (Not "state": ApplicationV2 keeps its own there.)
    picked = { group: "damage", id: "fire", scope: "one" };
    styles = null;
    show = null;
    get editing() { return this.picked.scope === "all" ? groupIds(this.picked.group) : [this.picked.id]; }
    edit(key, value) { this.styles = applyEdit(this.styles, { ids: this.editing, key, value }); this.play(); }
    play() { this.show?.show(exampleFact(this.picked.id), this.styles); }
    redraw() { this.play(); return this.render(); }
    async _renderHTML() {
      if (!this.styles) { let saved = {}; try { saved = settings().get(id, FLOAT_STYLES) ?? {}; } catch { /* not registered yet */ } this.styles = { ...saved }; }
      return floatingTextForm(this.styles, this.picked);
    }
    // The preview stays as the form under it is drawn again.
    _replaceHTML(html, content) {
      if (!content.querySelector(".an-float-form")) {
        content.innerHTML = '<canvas class="an-float-preview" aria-label="Preview"></canvas><div class="an-float-form"></div>';
        const form = content.querySelector(".an-float-form");
        form.addEventListener("input", (event) => {
          const { key } = event.target.dataset;
          if (!key) return;
          this.edit(key, event.target.value);
          const say = SLIDERS.find(([k]) => k === key)?.[3], output = event.target.parentElement?.querySelector("output");
          if (say && output) output.textContent = say(event.target.value);
        });
        // The mark and the colour dot in the grid follow once the hand is off the slider.
        form.addEventListener("change", (event) => { if (event.target.dataset.key) void this.render(); });
        this.show = preview(content.querySelector(".an-float-preview"));
        this.play();
      }
      content.querySelector(".an-float-form").innerHTML = html;
    }
    _onClose(options) { super._onClose?.(options); this.show?.stop(); this.show = null; this.styles = null; }
  };
}
