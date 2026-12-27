import test from "node:test";
import assert from "node:assert/strict";
import { setsOff, trapDefaults, trapStateOf } from "../../../scripts/engines/traps/trap-model.mjs";

const ask = (over = {}) => setsOff({ trap: trapDefaults("spikes"), state: trapStateOf({}), squares: ["3,4"], inside: (k) => k === "3,4", creature: { hidden: false, owned: false }, ...over });
test("a creature walking in sets it off", () => { assert.equal(ask(), true); assert.equal(ask({ squares: ["9,9"] }), false); assert.equal(ask({ squares: [] }), false); });
test("a hidden creature never does", () => assert.equal(ask({ creature: { hidden: true, owned: true } }), false));
test("player characters only", () => {
  const trap = { ...trapDefaults("spikes"), by: "pc" };
  assert.equal(ask({ trap }), false); assert.equal(ask({ trap, creature: { hidden: false, owned: true } }), true);
});
test("only an armed trap that waits for a step", () => {
  assert.equal(ask({ state: { is: "sprung", n: 1, token: null } }), false); assert.equal(ask({ state: { is: "off", n: 0, token: null } }), false);
  assert.equal(ask({ trap: { ...trapDefaults("spikes"), when: "say" } }), false); assert.equal(ask({ trap: { ...trapDefaults("spikes"), when: "always" } }), false);
});
