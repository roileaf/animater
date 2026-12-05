// Demos main.mjs keeps to itself that the welcome tour needs to replay: the scene arrival, which canvasReady plays only
// when the scene changes, so a tour on the practice scene could never show it again. main.mjs registers the function
// once; a chapter asks for it by name. It runs only while a tour is running on this screen, so nothing here can ever
// play on a real scene, and a demo that throws is noted, never thrown into the step.
import { isTouring } from "./tour-session.mjs";

const demos = new Map();

export function registerTourDemo(name, fn) {
  if (typeof fn === "function") demos.set(name, fn);
}

const warn = (name, error) => console.warn(`Animater | tour: the ${name} demo failed`, error);

// The registered demo's result while touring, else undefined (and nothing called).
export function tourDemo(name, ...args) {
  if (!isTouring()) return undefined;
  const fn = demos.get(name);
  if (!fn) return undefined;
  try {
    const result = fn(...args);
    if (typeof result?.catch === "function") result.catch((error) => warn(name, error));
    return result;
  } catch (error) {
    warn(name, error);
    return undefined;
  }
}
