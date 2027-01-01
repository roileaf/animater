// The Animater tab in Scene configuration: which rows go in which group, in what order, which rows sit under which
// switch, and the one markup every row is written in. The rows themselves are still built where their feature lives
// (main.mjs's renderSceneConfig hooks, prop-config.mjs's breakable block, scene-sun-config.mjs's dial); each carries
// data-scene-row="<key>", and arrangeSceneTab moves them into the groups below after all the hooks have run.
//
// A row under a switch (SCENE_TAB_DEPENDS) is hidden, not disabled, while that switch is off: Foundry skips disabled
// fields on submit, and a hidden field must keep its value rather than be dropped from the save.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const SCENE_TAB_GROUPS = Object.freeze([
  { id: "place", title: "The place", rows: ["underground", "eyes", "roofedBuildings", "floor", "floorTextures", "floorCover", "acoustics", "fireView", "electricLights", "underwater", "underwaterDepth", "underwaterLight", "underwaterSway", "underwaterMotes"] },
  { id: "arrival", title: "Arriving here", rows: ["arrival", "arrivalCard", "handout"] },
  // The sun dial's own fieldset (scene-sun-config.mjs, data-scene-group="sun") is this group: its rows go in under the dial.
  { id: "sun", title: "Sun and shadows", rows: ["noShadows", "tileProps", "tileRelief", "skyColour"] },
  { id: "weather", title: "Weather", rows: ["weatherOff", "wind", "fallsDown", "stormDarkOff", "cold", "seasonGround", "reflections"] },
  { id: "life", title: "Life and tracks", rows: ["animals", "nightSounds", "oldTracks", "oldTrackHours"] },
  { id: "break", title: "Breaking, fire and ice", rows: ["breakableProps", "propMissChance", "rubbleDifficult", "breakWalls", "wearDoors", "askSuccess", "fireSpreads", "fireBurnRounds", "smokeFills", "coldFreezes", "propActions"] },
]);

// Each row that only means something while another is on: its parent's key and how deep it is indented.
// `also`: other rows whose value can make it count anyway ([key, values]); eyes show in a cave-acoustics scene too.
// `levels`: it also counts on a scene with several levels (a level can be underground on a scene that is not).
// Cold freezes water is deliberately NOT under Breakable props: it works without them (main.mjs areasActOn).
export const SCENE_TAB_DEPENDS = Object.freeze({
  eyes: { parent: "underground", nest: 1, also: [["acoustics", ["cave", "hall"]]], levels: true },
  underwaterDepth: { parent: "underwater", nest: 1 },
  underwaterLight: { parent: "underwater", nest: 1 },
  underwaterSway: { parent: "underwater", nest: 1 },
  underwaterMotes: { parent: "underwater", nest: 1 },
  tileRelief: { parent: "tileProps", nest: 1 },
  fallsDown: { parent: "weatherOff", nest: 1 },
  stormDarkOff: { parent: "weatherOff", nest: 1 },
  oldTrackHours: { parent: "oldTracks", nest: 1 },
  propMissChance: { parent: "breakableProps", nest: 1 },
  rubbleDifficult: { parent: "breakableProps", nest: 1 },
  breakWalls: { parent: "breakableProps", nest: 1 },
  wearDoors: { parent: "breakWalls", nest: 2 },
  askSuccess: { parent: "breakableProps", nest: 1 },
  fireSpreads: { parent: "breakableProps", nest: 1 },
  fireBurnRounds: { parent: "fireSpreads", nest: 2 },
  smokeFills: { parent: "fireSpreads", nest: 2 },
});

// One row: the label with an (i) holding the full explanation, the control, and a one-line hint under it.
// `control` is trusted HTML (built by the caller); everything else is escaped here.
export function sceneRowHTML({ key, label, tip = "", hint = "", control = "", extra = "" }) {
  const info = tip ? ` <i class="fa-solid fa-circle-info animater-scene-tip" data-tooltip="${esc(tip)}" data-tooltip-direction="UP" aria-label="${esc(tip)}"></i>` : "";
  return `<div class="form-group" data-scene-row="${esc(key)}"${extra}><label>${esc(label)}${info}</label><div class="form-fields">${control}</div>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}</div>`;
}

// A switch shown the right way round for a flag saved the other way (weatherOff, noShadows, stormDarkOff): the
// visible box is ticked while the flag is false, and a hidden Boolean field carries the flag itself into the save.
export function invertedCheckHTML(name, flagOn) {
  return `<input type="checkbox" data-scene-switch data-inverts="${esc(name)}"${flagOn === true ? "" : " checked"}><input type="hidden" name="${esc(name)}" data-dtype="Boolean" value="${flagOn === true ? "true" : "false"}">`;
}

// A world-backed select's first option, saying what the world setting is now rather than "From the module".
export const worldDefault = (now) => `World setting (${now})`;

// Whether a row's switch is on, read off the form as it stands (unsaved changes included).
export function rowOn(tab, key) {
  const row = tab.querySelector(`[data-scene-row="${key}"]`);
  const input = row?.querySelector("[data-scene-switch]") ?? row?.querySelector("input[type=checkbox], select");
  if (!input) return false;
  if (input.type === "checkbox") return input.checked;
  return input.value !== "" && input.value !== "off";
}
const valueOf = (tab, key) => tab.querySelector(`[data-scene-row="${key}"] select, [data-scene-row="${key}"] input`)?.value ?? "";

export function rowShown(tab, key, seen = new Set()) {
  const dep = SCENE_TAB_DEPENDS[key];
  if (!dep || seen.has(key)) return true;
  seen.add(key);
  const parentOn = rowOn(tab, dep.parent) && rowShown(tab, dep.parent, seen);
  const also = (dep.also ?? []).some(([k, values]) => values.includes(valueOf(tab, k))) || (dep.levels === true && tab.dataset?.severalLevels === "true");
  return parentOn || also;
}

// Show and hide the rows under each switch, keep each reversed switch's hidden field in step, and say under an off
// switch how many options it is folding away.
export function syncSceneTab(tab) {
  for (const box of tab.querySelectorAll("input[data-inverts]")) {
    const field = box.parentElement?.querySelector(`input[type=hidden][name="${box.dataset.inverts}"]`);
    if (field) field.value = box.checked ? "false" : "true";
  }
  for (const key of Object.keys(SCENE_TAB_DEPENDS)) {
    const row = tab.querySelector(`[data-scene-row="${key}"]`);
    if (row) row.hidden = !rowShown(tab, key);
  }
  for (const note of tab.querySelectorAll(".animater-scene-more")) note.remove();
  for (const parent of new Set(Object.values(SCENE_TAB_DEPENDS).map((d) => d.parent))) {
    const row = tab.querySelector(`[data-scene-row="${parent}"]`);
    if (!row || row.hidden || rowOn(tab, parent)) continue;
    const folded = Object.entries(SCENE_TAB_DEPENDS).filter(([k, d]) => d.parent === parent && tab.querySelector(`[data-scene-row="${k}"]`)?.hidden).length;
    if (!folded) continue;
    row.insertAdjacentHTML("afterend", `<p class="hint animater-scene-more">${folded} more option${folded === 1 ? "" : "s"} when this is on</p>`);
  }
}

// Move every tagged row into its group, in order. Safe to run on every render: a row already in place is moved onto
// itself. A group with no rows on this system (none today) is left out.
export function arrangeSceneTab(tab, { severalLevels = false } = {}) {
  if (!tab) return;
  tab.dataset.severalLevels = String(!!severalLevels);
  for (const group of SCENE_TAB_GROUPS) {
    const rows = group.rows.map((key) => tab.querySelector(`[data-scene-row="${key}"]`)).filter(Boolean);
    if (!rows.length) continue;
    let set = tab.querySelector(`fieldset[data-scene-group="${group.id}"]`);
    if (!set) {
      set = document.createElement("fieldset");
      set.dataset.sceneGroup = group.id;
      set.innerHTML = `<legend>${esc(group.title)}</legend>`;
    }
    tab.append(set);
    for (const row of rows) {
      const nest = SCENE_TAB_DEPENDS[row.dataset.sceneRow]?.nest ?? 0;
      row.classList.toggle("animater-nest-1", nest === 1);
      row.classList.toggle("animater-nest-2", nest === 2);
      if (row !== set) set.append(row);
    }
  }
  if (tab.dataset.sceneWired !== "true") {
    tab.dataset.sceneWired = "true";
    tab.addEventListener("change", () => syncSceneTab(tab));
  }
  syncSceneTab(tab);
}
