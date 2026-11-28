import test from 'node:test';
import assert from 'node:assert/strict';
import {bossPanelHtml,bossPanelReadout,bossAuto,bossPanelDefaults,createBossPanel,BOSS_MOVE_GLYPHS,BOSS_MOVE_NAMES,BOSS_ENERGY_CHIPS} from '../../scripts/ui/boss-entrance-panel.mjs';
import {MOVES,ENERGIES} from '../../scripts/engines/showcase/boss-presence-model.mjs';

const centipede=()=>({id:'c1',name:'<Giant Centipede>',actorName:'Giant Centipede',hidden:false,modes:['walk','climb'],energy:'none',boss:true,img:'centipede.webp'});

test('every way in and every energy has its tile, glyph and chip; Auto first',()=>{
 for(const k of ['auto',...Object.keys(MOVES)]){assert.ok(BOSS_MOVE_GLYPHS[k],k);assert.ok(BOSS_MOVE_NAMES[k],k);}
 for(const k of ['auto',...Object.keys(ENERGIES)])assert.ok(BOSS_ENERGY_CHIPS[k],k);
 const html=bossPanelHtml({creature:centipede(),auto:bossAuto(centipede(),{}),options:bossPanelDefaults()});
 const moves=[...html.matchAll(/data-bp-move="([^"]+)"/g)].map(m=>m[1]),energies=[...html.matchAll(/data-bp-energy="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(moves,['auto',...Object.keys(MOVES)]);assert.deepEqual(energies,['auto',...Object.keys(ENERGIES)]);
 assert.match(html,/&lt;Giant Centipede&gt;/);assert.doesNotMatch(html,/<Giant Centipede>/);
 assert.match(html,/class="animater-moments-panel|<header><span>Boss entrance/);
});

test('Auto is marked on what it would pick, with the reason in its tooltip; the chosen tile is on',()=>{
 const c=centipede(),auto=bossAuto(c,{ceiling:false});
 assert.deepEqual([auto.move,auto.energy],['walk','none']);
 const html=bossPanelHtml({creature:c,auto,options:{...bossPanelDefaults(),move:'teleport'}});
 assert.match(html,/class="an-tile is-auto" data-bp-move="walk"/);assert.match(html,/class="an-tile is-on" data-bp-move="teleport"/);
 assert.match(html,/title="Auto: Walks in \(walks; no ceiling\)"/);
 assert.equal(bossAuto(c,{ceiling:true}).move,'climb');
});

// Surfacing on dry ground looked wrong (Roi): with no water Surfaces is greyed and says why, as Drops is with no ceiling.
test('Surfaces needs water and Drops a ceiling; without, the tile is greyed and says why',()=>{
 const c=centipede(),dry=bossAuto(c,{water:false,ceiling:false}),wet=bossAuto(c,{water:true,ceiling:true});
 const html=bossPanelHtml({creature:c,auto:dry});
 assert.match(html,/data-bp-move="swim" title="Needs water on this map to surface from" disabled/);
 assert.match(html,/data-bp-move="climb" title="Needs a ceiling[^"]*" disabled/);
 const ok=bossPanelHtml({creature:c,auto:wet});
 assert.doesNotMatch(ok,/data-bp-move="(swim|climb)"[^>]* disabled/);
});

test('Flies needs open sky: underground the tile is greyed and says why',()=>{
 const c={...centipede(),modes:['fly','walk']},under=bossAuto(c,{sky:false}),open=bossAuto(c,{});
 assert.equal(under.move,'walk');assert.equal(open.move,'fly');
 assert.match(bossPanelHtml({creature:c,auto:under}),/data-bp-move="fly" title="Needs open sky: this scene is underground" disabled/);
 assert.doesNotMatch(bossPanelHtml({creature:c,auto:open}),/data-bp-move="fly"[^>]* disabled/);
});

test('the readout says what will play, the card, and a hidden creature',()=>{
 const c=centipede(),auto={move:'walk',energy:'none'};
 assert.equal(bossPanelReadout({options:bossPanelDefaults(),auto,creature:c}),'<b>walks</b> in (auto) · no energy · then its banner card · its defeat at 0 HP');
 assert.match(bossPanelReadout({options:{...bossPanelDefaults(),design:'crest'},auto,creature:c}),/then its crest card/);
 // The Look choice lists all six, the chosen one selected.
 const html=bossPanelHtml({creature:c,options:{...bossPanelDefaults(),design:'whisper'}});
 assert.deepEqual([...html.matchAll(/<option value="([a-z]+)"/g)].map(m=>m[1]),['banner','plate','brush','crest','whisper','portrait']);
 assert.match(html,/<option value="whisper" selected>/);
 assert.equal(bossPanelReadout({options:{...bossPanelDefaults(),move:'teleport',energy:'fire',card:false},auto,creature:c}),'<b>blinks</b> in · <b>fire</b> light · no card · its defeat at 0 HP');
 assert.match(bossPanelReadout({options:bossPanelDefaults(),auto,creature:{...c,hidden:true}}),/hidden until it arrives/);
 assert.match(bossPanelReadout({options:bossPanelDefaults(),auto,creature:c,playing:true}),/Playing/);
 assert.equal(bossPanelReadout({creature:null}),'Select a creature on the map.');
});

// Preview is the whole entrance on the GM's screen, so it still has something to show with the card off.
test('no creature: nothing to press; card off: Preview still plays the arrival',()=>{
 const empty=bossPanelHtml({creature:null});
 assert.match(empty,/data-bp-play title="[^"]*" disabled/);assert.match(empty,/data-bp-preview title="[^"]*" disabled/);assert.match(empty,/No creature selected/);
 const off=bossPanelHtml({creature:centipede(),options:{...bossPanelDefaults(),card:false}});
 assert.doesNotMatch(off,/data-bp-preview title="[^"]*" disabled/);assert.doesNotMatch(off,/data-bp-play title="[^"]*" disabled/);
 assert.match(bossPanelReadout({options:bossPanelDefaults(),auto:{move:'walk',energy:'none'},creature:centipede(),playing:'here'}),/on your screen only/);
});

// A small stand-in page: the box keeps its HTML; events carry a target whose closest() answers by data attribute.
function page(){
 const listeners={},box={className:'',innerHTML:'',isConnected:false,style:{},addEventListener:(t,fn)=>{listeners[t]=fn;},querySelector:()=>null,remove(){box.isConnected=false;}};
 const doc={createElement:()=>box,defaultView:globalThis};
 const target=(data,extra={})=>({...extra,dataset:data,closest:s=>{const k=s.match(/\[data-([a-z-]+)/)?.[1];const key=k?.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return key&&key in data?{dataset:data}:null;}});
 const fire=(type,data,extra)=>listeners[type]?.({type,target:target(data,extra)});
 return {box,doc,fire};
}

test('the panel opens on a creature, plays what is chosen for everyone, stops, follows the selection and closes',async()=>{
 const {box,doc,fire}=page(),plays=[],flags=[],timers=[];let stops=0,closed=0;
 const creatures={c1:centipede(),c2:{...centipede(),id:'c2',name:'Ogre',modes:['walk'],boss:false}};
 const panel=createBossPanel({document:doc,floated:el=>{el.isConnected=true;},creature:id=>creatures[id??'c1']??null,facts:()=>({}),
  setBoss:(id,on)=>flags.push([id,on]),play:async(id,o)=>{plays.push([id,o]);return true;},stop:()=>{stops++;},onClose:()=>{closed++;},
  schedule:(fn,ms)=>{timers.push([fn,ms]);return timers.length;},cancel:()=>{}});
 assert.equal(panel.open(),true);assert.equal(panel.isOpen,true);assert.equal(panel.tokenId,'c1');assert.match(box.innerHTML,/Giant Centipede/);
 fire('click',{bpMove:'swarm'});fire('click',{bpEnergy:'void'});
 assert.match(box.innerHTML,/class="an-tile is-on" data-bp-move="swarm"/);
 fire('change',{bp:'card'},{type:'checkbox',checked:false});fire('input',{bp:'title'},{type:'text',value:'The Hunger'});
 fire('click',{bpPlay:''});await Promise.resolve();
 assert.deepEqual(plays[0][0],'c1');assert.equal(plays[0][1].everyone,true);assert.equal(plays[0][1].move,'swarm');assert.equal(plays[0][1].energy,'void');
 assert.equal(plays[0][1].card,false);assert.equal(plays[0][1].title,'The Hunger');assert.equal(panel.playing,'everyone');
 fire('click',{bpStop:''});assert.equal(stops,1);assert.equal(panel.playing,false);
 fire('click',{bpPreview:''});await Promise.resolve();assert.equal(plays[1][1].everyone,false);assert.equal(plays[1][1].card,false,'card off still previews');
 assert.equal(panel.playing,'here');fire('click',{bpStop:''});assert.equal(stops,2);assert.equal(panel.playing,false);
 // No Boss box (Roi: Play for everyone marks it): nothing in the panel writes the flag, and no stray field is kept.
 assert.doesNotMatch(box.innerHTML,/data-bp="boss"/);
 fire('change',{bp:'boss'},{type:'checkbox',checked:false});assert.deepEqual(flags,[]);assert.equal('boss' in panel.options,false);
 // Selecting another creature moves the panel to it, starting from Auto again; a token that is no creature leaves it.
 assert.equal(panel.follow('c2'),true);assert.equal(panel.tokenId,'c2');assert.equal(panel.options.move,'auto');assert.equal(panel.options.title,'');
 assert.equal(panel.follow('wall'),false);assert.equal(panel.tokenId,'c2');
 fire('click',{bpClose:''});assert.equal(panel.isOpen,false);assert.equal(closed,1);assert.equal(panel.follow('c1'),false);
});

// Live run 3: "Playing on every screen" stayed for a fixed 15 s, after the arrival had long ended or the GM had moved on.
// host.play may answer with how long it plays (ms); the readout says Playing for that long, and no longer than it is true.
test('Playing lasts as long as what plays, and goes on close, on following another creature and on Stop',async()=>{
 const {doc,fire}=page(),timers=[],cancelled=[];
 const creatures={c1:centipede(),c2:{...centipede(),id:'c2',name:'Ogre'}};
 const panel=createBossPanel({document:doc,floated:el=>{el.isConnected=true;},creature:id=>creatures[id??'c1']??null,facts:()=>({}),
  play:async()=>11400,stop:()=>{},schedule:(fn,ms)=>{timers.push([fn,ms]);return timers.length;},cancel:id=>cancelled.push(id)});
 panel.open();
 fire('click',{bpPlay:''});await Promise.resolve();await Promise.resolve();
 assert.equal(panel.playing,'everyone');assert.equal(timers.at(-1)[1],11400,'for its real length');
 timers.at(-1)[0]();assert.equal(panel.playing,false,'then it is over');
 fire('click',{bpPreview:''});await Promise.resolve();await Promise.resolve();assert.equal(panel.playing,'here');
 panel.follow('c2');assert.equal(panel.playing,false,'another creature: not playing');
 fire('click',{bpPlay:''});await Promise.resolve();await Promise.resolve();fire('click',{bpStop:''});assert.equal(panel.playing,false);
 fire('click',{bpPlay:''});await Promise.resolve();await Promise.resolve();panel.close();assert.equal(panel.playing,false);
 // A host that answers only true keeps the old fallback.
 const pg=page(),t2=[],p2=createBossPanel({document:pg.doc,floated:el=>{el.isConnected=true;},creature:()=>centipede(),facts:()=>({}),play:async()=>true,stop:()=>{},playFor:9000,schedule:(fn,ms)=>{t2.push(ms);return 1;},cancel:()=>{}});
 p2.open();pg.fire('click',{bpPlay:''});await Promise.resolve();await Promise.resolve();
 assert.deepEqual(t2,[9000]);assert.equal(p2.playing,'everyone');
});
