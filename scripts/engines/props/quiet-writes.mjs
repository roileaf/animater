// Which document writes the map's rebuilds may ignore, as ONE thing in ONE place.
//
// Animater listens for walls, regions and scenes changing and rebuilds a great deal when they do: the floors and their
// planes, the canopy and its glows, the sky, the wall shadows, the trunks, the heights, the air, the life, the movement
// views, the ground looks, the blood, the drafts — and the smoke round's own room walk. All of that is right when a GM
// has really edited the map, and all of it is waste when the write was a feature talking to itself.
//
// Six such voices, and they are quiet:
//   - Foundry keeps the game's clock in a setting, so every tick of it arrives as a setting saved.
//   - A decoration break storing or clearing its own flag on a region (decor-break.mjs decorOnlySave).
//   - The smoke round putting its own cells back on the scene (smoke-round.mjs smokeOnlySave) and its own concealment
//     region back beside them (smoke-regions.mjs smokeRegionSave), every few seconds for as long as anything burns.
//   - The cutscene director saving or deleting its own cutscenes on the scene (cutscene-model.mjs cutsceneOnlySave),
//     every few hundred milliseconds while the GM edits a timeline.
//   - One GM keeping what the scene should remember (keptOnlySave): the blood that stays, the burrow holes and the old
//     tracks, every 15 to 30 seconds while anything bleeds, digs or walks. Each screen draws those from its own hooks.
//   - A trap going off, resetting or being disarmed (trapOnlySave): shell/traps.mjs redraws the trap itself.
//
// This lived spelled out in main.mjs, where the only thing that could check it was a source-text regex — three of them,
// in three different suites — and the test that cared most re-implemented the composition instead of using it, so a
// clause could have been dropped here while that test went on passing. It is one exported function now: main.mjs calls
// it and keeps no copy, and no test writes its own.
import { decorOnlySave } from "./decor-break.mjs";
import { smokeOnlySave } from "./smoke-round.mjs";
import { smokeRegionSave } from "./smoke-regions.mjs";
import { cutsceneOnlySave } from "../cutscene/cutscene-model.mjs";

const KEPT_MARK = "keptOnly";
const KEPT_OWN = new Set(["bloodKept", "burrowHoles", "tracks"]);
export const KEPT_NOTE = Object.freeze({ animater: Object.freeze({ [KEPT_MARK]: true }) });

// A scene write of only the kept blood, burrow holes or tracks, under KEPT_NOTE. Anything riding along is not quiet.
export function keptOnlySave(changes, options) {
  if (options?.animater?.[KEPT_MARK] !== true) return false;
  const keys = Object.keys(changes ?? {}).filter((k) => k !== "_id" && k !== "_stats");
  if (!keys.length) return false;
  if (keys.length === 1 && keys[0] === "flags") {
    const scopes = Object.keys(changes.flags ?? {});
    if (scopes.length !== 1 || scopes[0] !== "animater") return false;
    const own = Object.keys(changes.flags.animater ?? {});
    return own.length > 0 && own.every((k) => KEPT_OWN.has(k.replace(/^-=/, "")));
  }
  return keys.every((k) => k.startsWith("flags.animater.") && KEPT_OWN.has(k.slice("flags.animater.".length).split(".")[0].replace(/^-=/, "")));
}

// A region write of only what state its trap is in, marked as the trap's own. Anything riding along is a real edit.
export function trapOnlySave(changes, options) {
  if (options?.animater?.trap !== true) return false;
  const keys = Object.keys(changes ?? {}).filter((k) => k !== "_id" && k !== "_stats");
  if (keys.length !== 1) return false;
  if (keys[0] !== "flags") return keys[0] === "flags.animater.trapState" || keys[0].startsWith("flags.animater.trapState.");
  const scopes = Object.keys(changes.flags ?? {}), own = Object.keys(changes.flags?.animater ?? {});
  return scopes.length === 1 && own.length === 1 && own[0] === "trapState";
}

// Foundry's own clock, saved as a setting. `first` is the setting, not a document, so it has no documentName.
export const isClockSave = (first) => first?.key === "core.time";

// `first` is whatever the hook handed over first — a Setting for a clock save, else the document written. `changes` and
// `options` are the hook's next two, which for a create or a delete are the options and the user id instead (each
// reader below knows its own shapes). True: a feature talking to itself, so the rebuilds may skip it. Pure.
export function quietSave(first, changes, options) {
  if (isClockSave(first)) return true;
  if (first?.documentName === "Region") return decorOnlySave(changes, options) || trapOnlySave(changes, options) || smokeRegionSave(first, changes, options);
  if (first?.documentName === "Scene") return smokeOnlySave(changes, options) || cutsceneOnlySave(changes, options) || keptOnlySave(changes, options);
  return false;
}
