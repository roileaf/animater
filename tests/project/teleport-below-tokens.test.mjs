import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateRecipe, parseImport } from '../../scripts/core/model.mjs';
import { teleportVisuals, playTeleport } from '../../scripts/engines/motion/teleport.mjs';
import { Workspace } from '../../scripts/ui/workspace.mjs';

// A teleport recipe's "Below tokens": its departure and arrival effects play under the tokens. Off by default.
const recipe = (extra = {}) => ({ id: 'blink', name: 'Blink', trigger: 'attack', teleport: 'source', stages: [{ kind: 'cast', subject: 'source', assets: ['jb2a.misty_step.01.blue'] }], ...extra });

test('a recipe keeps Below tokens only when it is on, and it survives export and import', () => {
  assert.equal(validateRecipe(recipe({ teleportBelow: true })).teleportBelow, true);
  assert.equal('teleportBelow' in validateRecipe(recipe()), false, 'existing recipes stay as they were');
  assert.equal('teleportBelow' in validateRecipe(recipe({ teleportBelow: false })), false);
  assert.equal('teleportBelow' in validateRecipe(recipe({ teleportBelow: 'yes' })), false, 'only a real true turns it on');
  const back = parseImport(JSON.stringify({ schema: 1, recipes: [validateRecipe(recipe({ teleportBelow: true }))] }))[0];
  assert.equal(back.teleportBelow, true);
});

test('the teleport visuals say below only when the recipe asks; the default is unchanged', () => {
  const catalog = [{ key: 'jb2a.misty_step.01.blue' }, { key: 'jb2a.misty_step.02.blue' }];
  assert.deepEqual(teleportVisuals({}, catalog), { out: catalog[0].key, in: catalog[1].key, scale: 1.8, tint: '' });
  assert.equal(teleportVisuals({ teleportBelow: true }, catalog).below, true);
  assert.equal('below' in teleportVisuals({ teleportBelow: false }, catalog), false);
});

const mover = { id: 't1', w: 100, h: 100, center: { x: 50, y: 50 }, document: { id: 't1', x: 0, y: 0 } };
const run = async (visuals) => {
  const looks = [];
  await playTeleport({ mover, x: 300, y: 0, visuals: { out: 'a.out', in: 'a.in', scale: 1, tint: '', ...visuals } }, {
    wait: async () => {}, move: async () => {},
    effect: (asset, point, size, tint, data = null, look = null) => looks.push([asset, look]),
  });
  return looks;
};

test('both the departure and the arrival effect go below tokens, on the ground under the mover', async () => {
  const looks = await run({ below: true });
  assert.deepEqual(looks.map(([asset]) => asset), ['a.out', 'a.in']);
  for (const [, look] of looks) assert.deepEqual(look, { below: true, token: mover });
});

test('without Below tokens both effects play as before, over the tokens', async () => {
  const looks = await run({});
  assert.deepEqual(looks, [['a.out', null], ['a.in', null]]);
});

test('the teleport host sends a below-tokens effect under the tokens and onto the ground', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /import \{ onGroundBelow \} from "\.\/engines\/playback\/ground-elevation\.mjs";/);
  const at = main.indexOf('function teleportHost(');
  assert.ok(at > 0);
  const host = main.slice(at, main.indexOf('\r\n}\r\n', at));
  assert.match(host, /effect: \(asset, point, size, tint, data = null, look = null\) =>/);
  assert.match(host, /if \(look\?\.below\) onGroundBelow\(effect, look\.token \?\? null\);/);
});

test('the Teleport look has a Below tokens box, ticked only when the recipe has it on', () => {
  const html = (r) => Workspace.prototype.teleportHTML.call({ host: { catalog: () => [] }, teleportAssetHTML: () => '' }, r);
  const box = /<input type="checkbox" data-field="teleportBelow"( checked)?> Below tokens/;
  assert.equal(html({ teleport: 'source' }).match(box)?.[1], undefined);
  assert.equal(html({ teleport: 'source', teleportBelow: true }).match(box)?.[1], ' checked');
  assert.doesNotMatch(html({ teleport: 'none' }), box, 'no teleport, no look to set');
});
