import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFlash, flashSounds, pickFlashSound, SOUND_LIMIT } from "../../../scripts/engines/flash/flash-model.mjs";
import { flashScreens } from "../../../scripts/engines/flash/flash-combat.mjs";

test("a screen saved with one sound keeps it, with no alternates", () => {
  const s = validateFlash({ sound: { file: " sounds/drums.ogg ", volume: 0.4 } });
  assert.deepEqual(s.sound, { file: "sounds/drums.ogg", volume: 0.4, alternates: [] });
  assert.deepEqual(validateFlash({}).sound, { file: "", volume: 0.6, alternates: [] });
  assert.deepEqual(flashSounds(s.sound), ["sounds/drums.ogg"]);
  assert.equal(pickFlashSound(s.sound), "sounds/drums.ogg");
});

test("alternates are kept (empty rows too, while being filled in) up to the limit", () => {
  const s = validateFlash({ sound: { file: "a.ogg", alternates: ["b.ogg", "", 7, ...Array(30).fill("x.ogg")] } });
  assert.equal(s.sound.alternates.length, SOUND_LIMIT - 1);
  assert.deepEqual(s.sound.alternates.slice(0, 3), ["b.ogg", "", ""], "a non-text entry is dropped to an empty row");
  assert.deepEqual(flashSounds(s.sound), ["a.ogg", "b.ogg", "x.ogg"], "empty and repeated ones never play");
  assert.deepEqual(flashSounds({ file: "", alternates: ["b.ogg"] }), ["b.ogg"], "an empty first row still lets the others play");
});

test("each showing picks one at random, never the last one again", () => {
  const sound = { file: "a.ogg", alternates: ["b.ogg", "c.ogg"] };
  assert.equal(pickFlashSound(sound, "", () => 0), "a.ogg");
  assert.equal(pickFlashSound(sound, "", () => 0.99), "c.ogg");
  assert.equal(pickFlashSound(sound, "a.ogg", () => 0), "b.ogg");
  for (let i = 0; i < 50; i++) assert.notEqual(pickFlashSound(sound, "b.ogg"), "b.ogg");
  assert.equal(pickFlashSound({ file: "a.ogg" }, "a.ogg"), "a.ogg", "a single sound always plays");
  assert.equal(pickFlashSound({ file: "" }), "");
});

test("the GM picks the sound once and sends that one, so every client hears the same", () => {
  const sent = [];
  globalThis.Hooks = { on: () => {} };
  globalThis.canvas = { scene: { name: "Crypt" } };
  globalThis.ui = {};
  globalThis.game = { system: { id: "pf2e" }, user: { id: "gm", isGM: true }, users: { activeGM: { isSelf: true } }, combats: [],
    settings: { get: () => undefined, set: async () => {} }, socket: { emit: (_, data) => sent.push(data) } };
  const api = flashScreens({ ID: "animater", clientId: "gm", quietHere: () => true, resolveMedia: (s) => s, trace: () => {} });
  const screen = validateFlash({ id: "crit", event: "crit", sound: { file: "a.ogg", alternates: ["b.ogg", "c.ogg"] } });
  for (let i = 0; i < 12; i++) api.play(screen, { everyone: true });
  const files = sent.map((d) => d.screen.sound.file);
  assert.ok(sent.every((d) => d.screen.sound.alternates.length === 0), "clients get the one sound, not the list");
  assert.ok(files.every((f) => ["a.ogg", "b.ogg", "c.ogg"].includes(f)));
  assert.ok(files.every((f, i) => i === 0 || f !== files[i - 1]), "never the same twice in a row");
  const single = validateFlash({ id: "one", sound: { file: "a.ogg" } });
  api.play(single, { everyone: true });
  assert.equal(sent.at(-1).screen, single, "a one-sound screen goes out as it is");
});

test("the editor shows a row per sound with add, listen and remove", () => {
  const src = readFileSync(new URL("../../../scripts/ui/flash-editor.mjs", import.meta.url), "utf8");
  for (const action of ["flash-sound-add", "flash-sound-remove", "flash-sound-hear"]) assert.ok(src.includes(`case "${action}"`), action);
  assert.ok(src.includes("sound.alternates.${i - 1}"), "alternate rows edit their own entry");
});
