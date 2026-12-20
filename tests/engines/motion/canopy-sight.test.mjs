// The trees' dappled shade (canopy-light.mjs) keeps to what the viewer sees, as the window light does: past a wall, or
// on ground only explored, no sun flecks. Roi: canopy shade showed past a cabin wall, outside the token's vision.
// canopyRootOf is run as main.mjs writes it, on a stand-in canvas; the sight hook's wiring is read from the source.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keepToSight } from "../../../scripts/engines/motion/wall-shadows.mjs";

const main = readFileSync(new URL("../../../scripts/main.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");

const canopyRootSource = () => {
  const start = main.indexOf("const canopyRootOf = () => {");
  assert.ok(start >= 0, "canopyRootOf is in main.mjs");
  const end = main.indexOf("\n};\n", start);
  return main.slice(start, end + 3);
};

// A canvas as the sight clip and canopyRootOf look at it: `seeing` a token's vision in force on this screen.
const standIn = ({ seeing = true, mask = { destroyed: false } } = {}) => ({
  visibility: { visible: seeing, vision: { light: { mask } } }, visibilityOptions: { persistentVision: false },
  level: { elevation: { base: 0 } }, primary: { children: [], addChild(c) { this.children.push(c); return c; } },
});
class Container { constructor() { this.mask = null; this.destroyed = false; } }

const run = (cnv) => {
  // eslint-disable-next-line no-new-func
  const make = new Function("PIXI", "canvas", "keepToSight", `let canopyRoot = null;\n${canopyRootSource()}\nreturn canopyRootOf;`);
  return make({ Container }, cnv, keepToSight)();
};

test("the canopy shade is clipped to the viewer's sight when it is first drawn", () => {
  const mask = { destroyed: false }, cnv = standIn({ mask });
  const root = run(cnv);
  assert.equal(cnv.primary.children[0], root, "on the floor, in the primary group");
  assert.equal(root.mask, mask, "a player, or a GM with a token selected: only where the token sees");
});

test("a GM with no token selected sees the canopy shade everywhere", () => {
  const root = run(standIn({ seeing: false }));
  assert.equal(root.mask, null);
});

test("the canopy shade follows the sight as tokens are selected and let go", () => {
  const hook = main.split("\n").find((l) => l.startsWith('Hooks.on("sightRefresh", () => { keepToSight(glowRoot'));
  assert.ok(hook, "the window light's sight hook is in main.mjs");
  assert.match(hook, /keepToSight\(canopyRoot, canvas\)/);
});
