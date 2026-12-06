import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { releaseFiles } from '../../tools/release-files.mjs';
import { gaitStepFiles, bodyStepFiles, FOOTSTEP_FILES, MOVE_SOUND_FILES, THUD_FILES } from '../../scripts/engines/motion/movement-feel.mjs';
import { BREAK_SOUNDS, SPLASH_SOUNDS } from '../../scripts/engines/props/prop-sounds.mjs';
import { ART_GROUPS } from '../../scripts/engines/motion/animal-art.mjs';

test('release includes every bundled movement recording and its attribution', () => {
  const files = new Set(releaseFiles());
  const sounds = [...gaitStepFiles(), ...bodyStepFiles(), ...Object.values(FOOTSTEP_FILES).flat(), ...Object.values(MOVE_SOUND_FILES).flat(), ...THUD_FILES];
  for (const file of sounds.filter(f => f.startsWith('modules/animater/'))) {
    assert.ok(files.has(file.replace('modules/animater/', '')), `Missing release sound: ${file}`);
  }
  for (const folder of ['creatures/reviewed', 'creatures/completed', 'creatures/wood', 'surfaces/freesound', 'surfaces/kenney', 'props']) {
    assert.ok(files.has(`assets/sounds/${folder}/License.txt`), `Missing attribution: ${folder}`);
  }
});

test('bundled sound packaging excludes local catalogs, audit reports and source recordings', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'animater-release-'));
  try {
    mkdirSync(path.join(root, 'assets/sounds/creatures'), { recursive: true });
    writeFileSync(path.join(root, 'module.json'), JSON.stringify({ esmodules: [] }));
    for (const name of ['step.ogg', 'License.txt', 'catalog.json', 'audit.csv', 'README.md', 'source.flac']) {
      writeFileSync(path.join(root, 'assets/sounds/creatures', name), 'fixture');
    }
    const files = releaseFiles(root);
    assert.ok(files.includes('assets/sounds/creatures/step.ogg'));
    assert.ok(files.includes('assets/sounds/creatures/License.txt'));
    for (const name of ['catalog.json', 'audit.csv', 'README.md', 'source.flac']) {
      assert.ok(!files.includes(`assets/sounds/creatures/${name}`));
    }
  } finally {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
    rmSync(root, { recursive: true, force: true });
  }
});

test('release includes every breakable-prop break sound', () => {
  const files = new Set(releaseFiles());
  for (const f of [...Object.values(BREAK_SOUNDS).flat(), ...SPLASH_SOUNDS]) assert.ok(files.has(f.replace('modules/animater/', '')), `Missing release sound: ${f}`);
});

test('water detection ships with the module', () => {
  const files = new Set(releaseFiles());
  assert.ok(files.has('scripts/engines/regions/floor-detect.mjs'));
  assert.ok(files.has('scripts/ui/floor-regions-ui.mjs'));
});

test('the tour practice map ships', () => {
  const files = new Set(releaseFiles());
  assert.ok(files.has('assets/tour/practice-pond.webp'), 'the Floor regions chapter reads it from the practice scene');
});

test('release includes workers a module reaches through new URL(..., import.meta.url)', () => {
  const files = new Set(releaseFiles());
  assert.ok(files.has('scripts/engines/camera/lens-blood-paint-worker.mjs'), 'the lens blood paint worker ships');
  assert.ok(files.has('scripts/engines/camera/lens-blood-paint.mjs'), 'and what it imports');
});

// GitHub issue #23: animal-art.mjs builds its sheet paths from group names (`${base}/${group}.json`), which the literal scan
// cannot see, so 4.1.4 shipped without assets/animals and every world logged seven 404s.
test('release includes every painted animal sheet: its map, its picture and its light map', () => {
  const files = new Set(releaseFiles());
  for (const group of ART_GROUPS) for (const name of [`${group}.json`, `${group}.webp`, `${group}-n.webp`]) assert.ok(files.has(`assets/animals/${name}`), `Missing animal sheet: ${name}`);
});
