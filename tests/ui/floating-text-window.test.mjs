import test from "node:test";
import assert from "node:assert/strict";
import { applyEdit, exampleFact, floatingTextForm, floatingTextMenu, resetStyles } from "../../scripts/ui/floating-text-window.mjs";
import { CONDITION_IDS, DAMAGE_IDS, defaultStyle, describeFloat, normalizeStyles } from "../../scripts/engines/floattext/float-styles.mjs";

const state = (over) => ({ group: "damage", id: "fire", scope: "one", ...over });
const ids = (html) => [...html.matchAll(/data-style-id="([\w-]+)"/g)].map((m) => m[1]);

test("every style is offered, damage and conditions apart", () => {
  assert.deepEqual(ids(floatingTextForm({}, state())), [...DAMAGE_IDS]);
  assert.deepEqual(ids(floatingTextForm({}, state({ group: "conditions", id: "prone" }))), [...CONDITION_IDS]);
});
test("the form shows the style as saved", () => {
  const html = floatingTextForm({ fire: { size: 140, font: "Signika", color: "#123456" } }, state());
  assert.match(html, /data-key="size"[^>]*value="140"/); assert.match(html, /<option value="Signika" selected>/); assert.match(html, /type="color"[^>]*value="#123456"/);
});
test("one colour for all is not offered, and the list only for conditions", () => {
  assert.doesNotMatch(floatingTextForm({}, state({ scope: "all" })), /type="color"/);
  assert.doesNotMatch(floatingTextForm({}, state()), /value="list"/);
  assert.match(floatingTextForm({}, state({ group: "conditions", id: "prone" })), /value="list" selected/);
});
test("an edit saves only what differs from the original look", () => {
  const one = applyEdit({}, { ids: ["fire"], key: "size", value: "140" });
  assert.deepEqual(one, { fire: { size: 140 } });
  assert.deepEqual(applyEdit(one, { ids: ["fire"], key: "size", value: 100 }), {});
  assert.deepEqual(applyEdit(one, { ids: ["fire"], key: "font", value: "Signika" }), { fire: { font: "Signika", size: 140 } });
  assert.deepEqual(applyEdit({}, { ids: ["fire"], key: "size", value: 9999 }), { fire: { size: 170 } });
  assert.deepEqual(one, { fire: { size: 140 } }, "the saved styles are not touched until Save");
});
test("all of them means the group on show; a colour never spreads", () => {
  const all = applyEdit({}, { ids: DAMAGE_IDS, key: "seconds", value: 4 });
  assert.deepEqual(Object.keys(all), [...DAMAGE_IDS]); assert.ok(!Object.keys(all).some((id) => CONDITION_IDS.includes(id)));
  assert.deepEqual(applyEdit({}, { ids: DAMAGE_IDS, key: "color", value: "#ffffff" }), {});
});
test("resetting removes the saved entry", () => assert.deepEqual(resetStyles({ fire: { size: 140 }, cold: { size: 90 } }, ["fire"]), { cold: { size: 90 } }));
test("every style has an example that is drawn in that style", () => {
  const viewer = { isGM: true, misses: true, styles: normalizeStyles({}) };
  for (const id of [...DAMAGE_IDS, ...CONDITION_IDS]) assert.equal(describeFloat({ ...exampleFact(id), tokenId: "t" }, viewer)?.styleId, id);
  assert.equal(defaultStyle("fire").size, 100);
});
test("the window saves its working copy, and does nothing for a player", async () => {
  class AppV2 { render() {} close() { this.closed = true; } }
  const store = { floatingTextStyles: { fire: { size: 140 } } }, set = [], user = { isGM: true };
  const Menu = floatingTextMenu(AppV2, { id: "animater", settings: () => ({ get: (_i, k) => store[k], set: async (_i, k, v) => set.push([k, v]) }), user: () => user, preview: () => ({ show() {}, stop() {} }), tryOn: () => true, selected: () => "t" });
  const app = new Menu(), act = (name, data = {}) => Menu.DEFAULT_OPTIONS.actions[name].call(app, null, { dataset: data });
  assert.match(await app._renderHTML(), /value="140"/);
  await act("pickStyle", { styleId: "cold" }); await act("setStyle", { key: "letter", value: "metal" }); await act("saveStyles");
  assert.deepEqual(set, [["floatingTextStyles", { fire: { size: 140 }, cold: { letter: "metal" } }]]);
  user.isGM = false; await act("saveStyles"); assert.equal(set.length, 1);
});
