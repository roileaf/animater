// The made-up scene the "Show me" tours run on: a plain grass field with two made-up tokens (Aria and Brute), so a tour
// never touches the GM's own scenes or tokens. It is a real, temporary scene (players cannot see it; nobody is moved
// to it), flagged as practice and deleted when the tour ends; one left over by a crash is deleted on the next tour.
import { ID } from "../core/model.mjs";

export const PRACTICE_FLAG = "practice";
export const PRACTICE_OWNER = "practiceOwner";
const GRID = 100;
// In squares. Aria comes first by name, so she is token A (the one that walks, and strikes); Brute is B.
export const PRACTICE_TOKENS = Object.freeze([
  Object.freeze({ name: "Aria", tint: "#8fbfff", x: 10, y: 8 }),
  Object.freeze({ name: "Brute", tint: "#ff9a7a", x: 15, y: 8 }),
]);

export function practiceSceneData(owner) {
  return {
    name: "Animater practice (temporary)",
    navigation: false,
    ownership: { default: 0 },
    width: 30 * GRID, height: 18 * GRID, padding: 0.1,
    backgroundColor: "#33402b",
    grid: { size: GRID, type: 1, color: "#000000", alpha: 0.25 },
    tokenVision: false,
    fog: { exploration: false },
    environment: { darknessLevel: 0, globalLight: { enabled: true } },
    // A bare field, so its regions paint their floors (Scene and sky's "Regions paint their floors: Yes, for a bare
    // map"): without it every practice pond, sand patch and stage top shows as a plain fill and a chapter about ground
    // or water shows nothing of either.
    flags: { [ID]: { [PRACTICE_FLAG]: true, [PRACTICE_OWNER]: owner, floorTextures: "on" } },
  };
}

export function practiceTokenData() {
  return PRACTICE_TOKENS.map((t) => ({
    name: t.name, x: t.x * GRID, y: t.y * GRID, width: 1, height: 1,
    texture: { src: "icons/svg/mystery-man.svg", tint: t.tint },
    actorLink: false, displayName: 50, disposition: 0, hidden: false,
  }));
}

export const isPractice = (scene) => !!scene?.flags?.[ID]?.[PRACTICE_FLAG];

// Foundry's side: make it, show it on this screen only, and delete practice scenes.
const Scenes = () => globalThis.foundry?.documents?.Scene ?? globalThis.Scene?.implementation ?? globalThis.Scene;
// Only the given owner's (a scene with no owner is an old leftover and counts as the current user's); never the one on this canvas.
export async function clearPracticeScenes(owner = globalThis.game?.user?.id) {
  const me = globalThis.game?.user?.id;
  const ids = (globalThis.game?.scenes?.contents ?? [])
    .filter((s) => isPractice(s) && (s.flags[ID][PRACTICE_OWNER] ?? me) === owner && s.id !== globalThis.canvas?.scene?.id)
    .map((s) => s.id);
  if (ids.length) await Scenes().deleteDocuments(ids);
}
export async function makePracticeScene() {
  await clearPracticeScenes();
  const scene = await Scenes().create(practiceSceneData(globalThis.game.user.id));
  if (!scene) throw new Error("the practice scene was not made");
  await scene.createEmbeddedDocuments("Token", practiceTokenData());
  return scene;
}
// Viewing (not activating) a scene moves only this screen. Resolves once the canvas shows it.
export async function viewScene(scene) {
  if (!scene) return false;
  if (globalThis.canvas?.scene?.id !== scene.id || !globalThis.canvas?.ready) await scene.view();
  for (let i = 0; i < 100 && !(globalThis.canvas?.ready && globalThis.canvas.scene?.id === scene.id); i++) await new Promise((r) => setTimeout(r, 50));
  return globalThis.canvas?.scene?.id === scene.id;
}
export async function dropPracticeScene(scene) {
  if (scene && isPractice(scene) && globalThis.game?.scenes?.get?.(scene.id)) await scene.delete();
}

export const PRACTICE_OPS = Object.freeze({
  make: makePracticeScene,
  go: viewScene,
  drop: dropPracticeScene,
  scene: (id) => globalThis.game?.scenes?.get?.(id) ?? null,
});
