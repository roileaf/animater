import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beginTour, endTour } from '../../scripts/shell/tour-session.mjs';
import { PRACTICE_PLAYER_ID, practicePlayer, withPracticePlayer, seatAsPlayer, seatedAsPlayer } from '../../scripts/shell/tour-player.mjs';
import { playerSubmissions } from '../../scripts/core/player-recipes.mjs';

const real = { id: 'u1', name: 'Real player', isGM: false, getFlag: () => ({ recipes: [] }) };

test('no practice player outside a tour', () => {
  endTour();
  assert.equal(practicePlayer(), null);
  assert.deepEqual(withPracticePlayer([real]), [real]);
  seatAsPlayer(true);
  assert.equal(seatedAsPlayer(), false, 'never seated outside a tour');
});

test('the practice player joins playerSubmissions while touring and is gone after', async () => {
  beginTour('gm1');
  try {
    const p = practicePlayer();
    assert.equal(p.id, PRACTICE_PLAYER_ID);
    assert.equal(p.isGM, false);
    assert.equal(p.name, 'Practice player');
    assert.equal(practicePlayer(), p, 'the same one for the whole tour');
    const rows = playerSubmissions(withPracticePlayer([real]), {}, 'approval');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].userId, PRACTICE_PLAYER_ID);
    assert.equal(rows[0].recipe.name, 'Practice: sparkle strike');
    assert.equal(rows[0].recipe.trigger, 'attack');
    assert.equal(rows[0].state, 'pending');
    // Its flags live in memory: a save changes them, a read hands out a copy.
    await p.setFlag('animater', 'playerRecipes', { schema: 1, recipes: [] });
    assert.deepEqual(p.getFlag('animater', 'playerRecipes').recipes, []);
    p.getFlag('animater', 'playerRecipes').recipes.push('x');
    assert.deepEqual(p.getFlag('animater', 'playerRecipes').recipes, []);
  } finally { endTour(); }
  assert.equal(practicePlayer(), null);
  assert.deepEqual(playerSubmissions(withPracticePlayer([real]), {}, 'approval'), []);
  beginTour('gm1');
  try {
    assert.equal(practicePlayer().getFlag('animater', 'playerRecipes').recipes.length, 1, 'the next tour starts afresh');
  } finally { endTour(); }
});

test('a late save after the tour lands nowhere', async () => {
  beginTour('gm1');
  const p = practicePlayer();
  endTour();
  await p.setFlag('animater', 'playerRecipes', { schema: 1, recipes: [] });
  beginTour('gm1');
  try { assert.equal(practicePlayer().getFlag('animater', 'playerRecipes').recipes.length, 1); } finally { endTour(); }
});

test('seatAsPlayer drops when the tour ends', () => {
  beginTour('gm1');
  seatAsPlayer(true);
  assert.equal(seatedAsPlayer(), true);
  seatAsPlayer(false);
  assert.equal(seatedAsPlayer(), false);
  seatAsPlayer(true);
  endTour();
  assert.equal(seatedAsPlayer(), false);
  beginTour('gm1');
  try { assert.equal(seatedAsPlayer(), false, 'a new tour does not start seated'); } finally { endTour(); }
});

test('main.mjs hooks', () => {
  const main = readFileSync(new URL('../../scripts/main.mjs', import.meta.url), 'utf8');
  const has = (text, what) => assert.ok(main.includes(text), `${what}: ${text}`);
  has('import { withPracticePlayer, practicePlayer, seatedAsPlayer } from "./shell/tour-player.mjs";', 'import');
  has('game.users?.get(reviewing) ?? (practicePlayer()?.id === reviewing ? practicePlayer() : null)', 'reviewedUser');
  has('if (seatedAsPlayer()) return clone(practicePlayer()?.getFlag(ID, "playerRecipes")?.recipes ?? []);', 'recipes');
  has('get playerMode() { return !game.user.isGM || Boolean(reviewedUser()) || seatedAsPlayer(); }', 'playerMode');
  has('gmRecipes: () => (game.user.isGM && !reviewedUser() && !seatedAsPlayer() ? [] :', 'gmRecipes');
  has('(game.users?.get(userId) || practicePlayer()?.id === userId)', 'review');
  has('playerSubmissions(withPracticePlayer(Array.from(game.users?.contents ?? [])),', 'playerSubmissions');
  has('if (seatedAsPlayer()) return practicePlayer()?.setFlag(ID, "playerRecipes", { schema: 1, recipes: validatePlayerRecipes(data) });', 'save');
  // The seated save comes before any branch that could write the GM's recipes or a real user's flags.
  const save = main.indexOf('async save(data) {');
  const guard = main.indexOf('if (seatedAsPlayer()) return practicePlayer()?.setFlag', save);
  assert.ok(save > 0 && guard > save && guard < main.indexOf('game.user.setFlag(ID, "playerRecipes"', save) && guard < main.indexOf('game.settings.set(ID, "recipes"', save), 'the guard heads save');
});
