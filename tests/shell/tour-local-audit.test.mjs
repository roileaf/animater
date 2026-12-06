import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every Sequencer play path in scripts/ stays on the touring GM's screen.
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPTS = join(ROOT, 'scripts');
const BENCHMARK = 'scripts/integrations/sequencer-turbo/benchmark.mjs';

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? walk(path) : entry.name.endsWith('.mjs') ? [path] : [];
});

test('every Sequence built in scripts/ is toured or local', () => {
  const bad = [];
  let seen = 0;
  for (const path of walk(SCRIPTS)) {
    const rel = relative(ROOT, path).replaceAll('\\', '/');
    readFileSync(path, 'utf8').split(/\r?\n/).forEach((line, i) => {
      if (!/new (?:globalThis\.)?Sequence\(/.test(line)) return;
      seen++;
      if (rel === BENCHMARK) return; // every chain there is .locally(), checked below
      if (!line.includes('tourSequence(') && !line.includes('.play({ local: true })')) bad.push(`${rel}:${i + 1}`);
    });
  }
  assert.ok(seen > 0, 'the walk found Sequences');
  assert.deepEqual(bad, [], `Sequences that can reach other screens during a tour:\n${bad.join('\n')}`);
});

test('every effect and sound in the stress benchmark plays locally', () => {
  const lines = readFileSync(join(ROOT, BENCHMARK), 'utf8').split(/\r?\n/);
  const chains = [];
  lines.forEach((line, i) => {
    if (!/\.(?:effect|sound)\(\)/.test(line)) return;
    // A chain runs to the line that ends it with a semicolon.
    let chain = '';
    for (let j = i; j < lines.length; j++) { chain += lines[j]; if (lines[j].trimEnd().endsWith(';')) break; }
    chains.push([i + 1, chain]);
  });
  assert.ok(chains.length >= 2, 'the benchmark builds effects and sounds');
  const bad = chains.filter(([, chain]) => !chain.includes('.locally()')).map(([n]) => `${BENCHMARK}:${n}`);
  assert.deepEqual(bad, [], `benchmark chains without .locally():\n${bad.join('\n')}`);
});

test('the teleport effect is built through tourSequence', () => {
  const main = readFileSync(join(SCRIPTS, 'main.mjs'), 'utf8');
  const at = main.indexOf('function teleportHost(');
  assert.ok(at > 0);
  const host = main.slice(at, main.indexOf('\r\n}\r\n', at));
  assert.match(host, /tourSequence\(new Sequence\(\{ moduleName: ID \}\)\)\.effect\(\)/);
});

test("Sequencer's own end calls never push during a tour", () => {
  const main = readFileSync(join(SCRIPTS, 'main.mjs'), 'utf8');
  assert.match(main, /endEffects: \(filters, push\) => Sequencer\.EffectManager\.endEffects\(filters, push && !isTouring\(\)\)/);
  assert.match(main, /endSounds: \(filters\) => Sequencer\.SoundManager\.endSounds\(filters, !isTouring\(\)\)/);
});
