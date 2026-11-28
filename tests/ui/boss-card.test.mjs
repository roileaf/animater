import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bossCardHtml,bossCardDesign,bossPlatePlace} from '../../scripts/ui/boss-card.mjs';
import {BOSS_CARDS,ENERGY_COLOURS,bossEntranceOptions} from '../../scripts/engines/showcase/boss-entrance.mjs';
import {ENERGIES} from '../../scripts/engines/showcase/boss-presence-model.mjs';

const css=readFileSync(new URL('../../styles/animater.css',import.meta.url),'utf8');

// Roi chose all six looks from tools/fx-gallery/boss-card-designs-mock.html.
test('six looks; an unknown one is the banner, on the card and in the packet options',()=>{
 assert.deepEqual(Object.keys(BOSS_CARDS),['banner','plate','brush','crest','whisper','portrait']);
 assert.equal(bossCardDesign('crest'),'crest');assert.equal(bossCardDesign('nope'),'banner');assert.equal(bossCardDesign(),'banner');
 assert.equal(bossEntranceOptions({design:'plate'}).design,'plate');assert.equal(bossEntranceOptions({design:'<x>'}).design,'banner');assert.equal(bossEntranceOptions({}).design,'banner');
 for(const k of Object.keys(ENERGIES))assert.match(ENERGY_COLOURS[k],/^#[0-9a-f]{6}$/,k);
});

test('each look carries the name and line, escaped, and its own parts',()=>{
 const parts={banner:/bc-banner/,plate:/data-bc-ring[\s\S]*data-bc-plate/,brush:/bc-stroke[\s\S]*bc-words/,crest:/bc-seal[\s\S]*textPath/,whisper:/bc-whisper/,portrait:/animater-boss-portrait/};
 for(const [design,part] of Object.entries(parts)){
  const html=bossCardHtml({design,title:'<Giant> Centipede',subtitle:'The "storm" has arrived',img:'c.webp',seed:'s1'});
  assert.match(html,part,design);assert.match(html,/&lt;Giant&gt; Centipede/,design);assert.doesNotMatch(html,/<Giant>/,design);
  assert.match(html,/The &quot;storm&quot; has arrived/,design);assert.match(html,/An ominous presence/,design);
 }
 // The seal and the portrait show its own art (a video plays muted); no line, no empty line.
 assert.match(bossCardHtml({design:'crest',title:'X',img:'a.webm'}),/<video class="bc-disc" src="a.webm" muted autoplay loop playsinline>/);
 assert.doesNotMatch(bossCardHtml({design:'banner',title:'X'}),/bc-s/);
 // Two brushstrokes on one page keep their filters apart.
 assert.notEqual(bossCardHtml({design:'brush',seed:'a'}).match(/filter id="([^"]+)"/)[1],bossCardHtml({design:'brush',seed:'b'}).match(/filter id="([^"]+)"/)[1]);
});

test('the nameplate sits under the boss with its ring around it',()=>{
 assert.deepEqual(bossPlatePlace({x:640,y:360,r:75}),{ring:{left:640,top:360,size:190},plate:{left:640,top:469}});
});

// Only the Portrait darkens the room and draws letterbox bars; the others leave the boss in view.
test('only the portrait darkens the room and draws bars; every look has its styles',()=>{
 const base=css.match(/\.animater-boss-entrance\{[^}]*\}/)[0];
 assert.doesNotMatch(base,/background/);
 assert.match(css,/\.animater-boss-entrance\.is-portrait\{[^}]*background:radial-gradient/);
 assert.match(css,/\.animater-boss-entrance\.is-portrait::before,\.animater-boss-entrance\.is-portrait::after\{content:''/);
 for(const cls of ['bc-banner','bc-plate','bc-ring','bc-brush','bc-stroke','bc-seal','bc-disc','bc-whisper'])assert.match(css,new RegExp(`\\.animater-boss-entrance \\.${cls}\\{`),cls);
});

// Live run 3: Whisper's top line was nearly unreadable, and Portrait's art much smaller than in the mock.
test('the whisper kicker reads; the portrait art is big',()=>{
 const kicker=css.match(/\.animater-boss-entrance \.bc-whisper \.bc-k\{[^}]*\}/)[0];
 assert.match(kicker,/font-size:12px/);assert.match(kicker,/text-shadow:0 1px 6px #000/);assert.match(kicker,/color:color-mix\(in srgb,var\(--boss-color\) \d+%,#fff\)/,'brighter than the plain energy colour');
 assert.match(css,/\.animater-boss-composition\{[^}]*grid-template-columns:minmax\(200px,42%\) minmax\(0,1fr\)/);
 assert.match(css,/\.animater-boss-portrait img,\.animater-boss-portrait video\{[^}]*max-height:62vh/);
});
