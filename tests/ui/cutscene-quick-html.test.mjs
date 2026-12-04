import test from "node:test";
import assert from "node:assert/strict";
import { quickListHtml, cutsceneMacro, cutsceneSummary, QUICK_DRAG_TYPE } from "../../scripts/ui/cutscene-quick-html.mjs";

const list = [
  { id: "a1", name: "Ambush at the gate", length: 12, waits: [2, 5] },
  { id: "b2", name: "<b>Lich</b>", length: 8.5, waits: [] },
];

test("the cutscene list: Show, Edit and a drag handle per cutscene, then New", () => {
  const h = quickListHtml({ sceneName: "Town", list });
  assert.match(h, /Cutscenes <span>Town<\/span>/);
  assert.match(h, /data-q="show" data-id="a1"/);
  assert.match(h, /data-q="edit" data-id="b2"/);
  assert.match(h, /data-drag-cs="a1"/);
  assert.match(h, /12\.0 s · 2 waits/);
  assert.match(h, /data-q="new"/);
  assert.match(h, /&lt;b&gt;Lich&lt;\/b&gt;/);
  assert.doesNotMatch(h, /disabled/);
});

test("while one is showing, Show is off; with none there is a line saying so", () => {
  assert.match(quickListHtml({ list, playing: true }), /data-q="show" data-id="a1" disabled/);
  const empty = quickListHtml({ list: [] });
  assert.match(empty, /No cutscenes on this scene yet/);
  assert.match(empty, /data-q="new"/);
});

test("summary counts waits", () => {
  assert.equal(cutsceneSummary({ length: 3, waits: [1] }), "3.0 s · 1 wait");
  assert.equal(cutsceneSummary({ length: 3 }), "3.0 s");
});

test("a cutscene on the hotbar is a script macro that shows it by id", () => {
  const m = cutsceneMacro('x"1', "Ending");
  assert.equal(m.type, "script");
  assert.equal(m.name, "▶ Ending");
  assert.equal(m.command, 'game.modules.get("animater")?.api?.cutscene?.present("x\\"1");');
  assert.equal(QUICK_DRAG_TYPE, "AnimaterCutscene");
});
