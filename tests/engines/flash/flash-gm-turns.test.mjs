import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gmSkipsTurn } from "../../../scripts/engines/flash/flash-model.mjs";

test("a GM with the switch off skips a player character's turn-start screen; everyone else still sees it", () => {
  assert.equal(gmSkipsTurn(true, { isGM: true, showGM: false }), true);
  assert.equal(gmSkipsTurn(true, { isGM: true, showGM: true }), false, "on by default");
  assert.equal(gmSkipsTurn(true, { isGM: false, showGM: false }), false, "players always see their turn");
  assert.equal(gmSkipsTurn(false, { isGM: true, showGM: false }), false, "an NPC's turn still shows to the GM");
  assert.equal(gmSkipsTurn(undefined, { isGM: true, showGM: false }), false);
});

test("turn-start screens of player characters carry playerTurn, and both the sender and the receivers honour it", () => {
  const src = readFileSync(new URL("../../../scripts/engines/flash/flash-combat.mjs", import.meta.url), "utf8");
  assert.match(src, /FLASH_GM_TURNS = "flashPlayerTurnsForGM"/);
  assert.match(src, /register\(ID, FLASH_GM_TURNS, \{[^}]*scope: "client", config: true, type: Boolean, default: true/);
  assert.match(src, /const playerTurn = event === "turn" && ownersOf\(c\)\.some\(\(id\) => !gms\.includes\(id\)\)/);
  assert.match(src, /if \(skipHere\(playerTurn\)\) here = false;/);
  assert.match(src, /data\.screen && !skipHere\(data\.playerTurn\)/);
});
