import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const main=readFileSync(new URL('../../scripts/main.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n');

test('the GM can preview interface bleed: bleedAllowed lets a preview through, bleedPaint reads it, the host offers previewBleed',()=>{
 assert.match(main,/let bleedPreviewHurt = null, bleedPreviewTimer = null;/);
 assert.match(main,/const bleedAllowed = \(\) => bleedWorldOn\(\) && bleedLocalOn\(\) && \(game\.user\?\.isGM !== true \|\| bleedPreviewHurt !== null\) && allowsTokenFx\(localQuality\(\)\);/);
 assert.match(main,/hurt: bleedPreviewHurt \?\? bleedHurtOf\(bleedMine\(\)\?\.actor\)/);
 assert.match(main,/const previewBleed = \(o\) => \{/);
 assert.match(main,/previewBleed: \(o\) => previewBleed\(o\),/);
});
