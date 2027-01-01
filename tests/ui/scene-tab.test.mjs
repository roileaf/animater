import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCENE_TAB_GROUPS, SCENE_TAB_DEPENDS, sceneRowHTML, invertedCheckHTML, rowOn, rowShown } from "../../scripts/ui/scene-tab.mjs";
import { propSceneFieldsHTML } from "../../scripts/ui/prop-config.mjs";
import { UNDERWATER_SLIDERS } from "../../scripts/engines/motion/underwater-scene.mjs";

const main = readFileSync(new URL("../../scripts/main.mjs", import.meta.url), "utf8");
const grouped = SCENE_TAB_GROUPS.flatMap((g) => g.rows);
const groupOf = (key) => SCENE_TAB_GROUPS.find((g) => g.rows.includes(key))?.id;

test("the six groups, in the order the GM reads them, each row in one place", () => {
  assert.deepEqual(SCENE_TAB_GROUPS.map((g) => g.title), ["The place", "Arriving here", "Sun and shadows", "Weather", "Life and tracks", "Breaking, fire and ice"]);
  assert.equal(new Set(grouped).size, grouped.length, "no row in two groups");
});

test("every row the scene form writes has a group, and every grouped row is written", () => {
  const written = new Set([...main.matchAll(/sceneRowHTML\(\{ key: "(\w+)"/g)].map((m) => m[1]));
  for (const m of propSceneFieldsHTML({ wearSystem: true }).matchAll(/data-scene-row="(\w+)"/g)) written.add(m[1]);
  // (Written from their own list.)
  assert.match(main, /for \(const s of UNDERWATER_SLIDERS\) add\(sceneRowHTML\(\{ key: s\.flag/);
  for (const s of UNDERWATER_SLIDERS) written.add(s.flag);
  for (const key of written) assert.ok(grouped.includes(key), `${key} has no group: it would be left at the bottom of the tab`);
  for (const key of grouped) assert.ok(written.has(key), `${key} is grouped but no row writes it`);
});

test("a row under a switch is in the same group, below it, and the chain never loops", () => {
  for (const [key, dep] of Object.entries(SCENE_TAB_DEPENDS)) {
    assert.equal(groupOf(key), groupOf(dep.parent), `${key} sits with ${dep.parent}`);
    assert.ok(grouped.indexOf(key) > grouped.indexOf(dep.parent), `${key} comes after ${dep.parent}`);
    const parentNest = SCENE_TAB_DEPENDS[dep.parent]?.nest ?? 0;
    assert.equal(dep.nest, parentNest + 1, `${key} is one step further in than ${dep.parent}`);
  }
});

test("the breakable rows hang off Breakable props; Cold freezes water does not", () => {
  for (const key of ["propMissChance", "rubbleDifficult", "breakWalls", "askSuccess", "fireSpreads"]) assert.equal(SCENE_TAB_DEPENDS[key].parent, "breakableProps");
  assert.equal(SCENE_TAB_DEPENDS.wearDoors.parent, "breakWalls");
  assert.equal(SCENE_TAB_DEPENDS.fireBurnRounds.parent, "fireSpreads");
  assert.equal(SCENE_TAB_DEPENDS.smokeFills.parent, "fireSpreads");
  assert.equal(SCENE_TAB_DEPENDS.coldFreezes, undefined, "it works without Breakable props (main.mjs areasActOn)");
  assert.match(main, /const areasActOn = \(scene\) => propsOn\(scene\) \|\| coldFreezesOn\(scene\);/);
});

test("the hints say what the code needs", () => {
  const html = propSceneFieldsHTML({ wearSystem: true });
  const row = (key) => html.split(`data-scene-row="${key}"`)[1].split("data-scene-row=")[0];
  assert.match(row("coldFreezes"), /Works without Breakable props/);
  assert.doesNotMatch(row("coldFreezes"), /Needs Breakable props/);
  assert.match(row("propMissChance"), /a prop or window/, "the miss chance breaks windows too (wall-break-requests.mjs)");
  assert.match(row("breakableProps"), /Everything under it needs it on/);
});

test("a row: the label, its (i) with the whole text, the control, a one-line hint", () => {
  const html = sceneRowHTML({ key: "x", label: "A & B", tip: 'Say "this"', hint: "Short.", control: "<input>" });
  assert.equal(html, '<div class="form-group" data-scene-row="x"><label>A &amp; B <i class="fa-solid fa-circle-info animater-scene-tip" data-tooltip="Say &quot;this&quot;" data-tooltip-direction="UP" aria-label="Say &quot;this&quot;"></i></label><div class="form-fields"><input></div><p class="hint">Short.</p></div>');
});

test("a switch shown the right way round still saves the flag it always saved", () => {
  const off = invertedCheckHTML("flags.animater.weatherOff", false), on = invertedCheckHTML("flags.animater.weatherOff", true);
  assert.match(off, /<input type="checkbox" data-scene-switch data-inverts="flags\.animater\.weatherOff" checked>/, "weather on: the box is ticked");
  assert.match(off, /<input type="hidden" name="flags\.animater\.weatherOff" data-dtype="Boolean" value="false">/);
  assert.doesNotMatch(on, / checked>/);
  assert.match(on, /value="true"/);
  assert.doesNotMatch(off.split("<input type=\"hidden\"")[0], /name=/, "the visible box has no name: only the hidden field is saved");
});

// A form as far as rowOn/rowShown read it: each row's switch, by key.
const fakeTab = (values, data = {}) => ({
  dataset: data,
  querySelector(sel) {
    const key = sel.match(/data-scene-row="(\w+)"/)?.[1];
    if (!(key in values)) return null;
    const v = values[key], input = typeof v === "boolean" ? { type: "checkbox", checked: v } : { type: "select-one", value: v };
    if (/^\[data-scene-row="\w+"\]$/.test(sel)) return { querySelector: (s) => (s === "[data-scene-switch]" ? null : input) };
    return input;
  },
});

test("rows under an off switch are hidden, and their own rows with them", () => {
  const tab = fakeTab({ breakableProps: false, breakWalls: true, wearDoors: false, fireSpreads: true, smokeFills: false });
  assert.equal(rowShown(tab, "breakWalls"), false);
  assert.equal(rowShown(tab, "wearDoors"), false, "its parent is on, but its parent is folded away");
  assert.equal(rowShown(tab, "smokeFills"), false);
  const on = fakeTab({ breakableProps: true, breakWalls: true, fireSpreads: false });
  assert.equal(rowShown(on, "wearDoors"), true);
  assert.equal(rowShown(on, "smokeFills"), false);
  assert.equal(rowShown(on, "coldFreezes"), true, "no switch above it");
});

test("a select counts as on unless it is empty or Off; eyes show in a cave scene or one with levels", () => {
  assert.equal(rowOn(fakeTab({ oldTracks: "off" }), "oldTracks"), false);
  assert.equal(rowOn(fakeTab({ oldTracks: "gm" }), "oldTracks"), true);
  assert.equal(rowShown(fakeTab({ underground: false, acoustics: "" }), "eyes"), false);
  assert.equal(rowShown(fakeTab({ underground: false, acoustics: "cave" }), "eyes"), true);
  assert.equal(rowShown(fakeTab({ underground: false, acoustics: "" }, { severalLevels: "true" }), "eyes"), true);
});
