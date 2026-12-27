import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { TRAP_SOUNDS, trapSound } from "../../../scripts/engines/traps/trap-sounds.mjs";
import { TRAP_KINDS, FORMS, trapDefaults } from "../../../scripts/engines/traps/trap-model.mjs";
import { bundledSounds } from "../../../scripts/engines/media/bundled-sounds.mjs";

const root = new URL("../../../", import.meta.url), disk = (file) => new URL(file.replace("modules/animater/", ""), root);
// (A rune has its burst's own; the GM's picture has the GM's sound; stopped time is silent.)
const SILENT = ["rune", "own", "time"];
test("every look has a sound that ships and is in the media library", () => {
  const known = new Set(bundledSounds().map((s) => s.file));
  for (const { id } of TRAP_KINDS) for (const [form] of FORMS[id] ?? [[""]]) {
    const heard = [0, 0.5, 0.999].map((r) => trapSound({ ...trapDefaults(id), form }, () => r)); if (SILENT.includes(id)) { assert.deepEqual(heard, [null, null, null]); continue; }
    for (const h of heard) { assert.ok(h, `${id} ${form}`); assert.ok(existsSync(disk(h.file)), h.file); assert.ok(known.has(h.file), h.file); assert.ok(h.wait >= 0 && h.wait < 1); }
  }
});
test("the GM's own file is used instead, and none is silence", () => {
  assert.equal(trapSound({ ...trapDefaults("pit"), sound: "file", soundFile: "worlds/x/a.ogg" }).file, "worlds/x/a.ogg"); assert.equal(trapSound({ ...trapDefaults("pit"), sound: "file", soundFile: "" }), null); assert.equal(trapSound({ ...trapDefaults("pit"), sound: "none" }), null);
});
test("a hammer is heard when it lands, sooner on a fast one", () => {
  const one = trapSound(trapDefaults("hammer")).wait, two = trapSound({ ...trapDefaults("hammer"), speed: 2 }).wait; assert.ok(one > 0.2); assert.ok(Math.abs(two - one / 2) < 1e-9);
});
test("every file of the folder is credited", () => {
  const credits = readFileSync(disk("assets/sounds/traps/License.txt"), "utf8"); for (const s of bundledSounds().filter((q) => q.file.includes("/sounds/traps/"))) { assert.equal(s.category, "Traps"); assert.ok(credits.includes(s.file.split("/").pop()), s.file); }
  assert.ok(Object.values(TRAP_SOUNDS).flat().length);
});
