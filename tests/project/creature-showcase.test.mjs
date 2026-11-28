import test from 'node:test';
import assert from 'node:assert/strict';
import {createCreatureShowcaseTools} from '../../scripts/integrations/creature-showcase.mjs';

test('Foundry bridge plays no Sequencer effects, keeps documents unchanged, and enforces GM/hidden guards',async t=>{
 const names=['game','canvas','CONFIG','document','Sequence','Sequencer'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 const calls=[],nodes=[];
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',items:[],system:{attributes:{speed:{otherSpeeds:[{type:'fly'}]}}}},document:{hidden:false,texture:{src:'dragon.webp'}}};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}],['player',{isGM:false}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:(...args)=>calls.push(['socket',...args])}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:p=>{calls.push(['pan',p]);return Promise.resolve();}};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>({addEventListener(){},removeEventListener(){}}),createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){this.removed=true;}}),body:{append:n=>nodes.push(n)}};
 globalThis.Sequence=class{constructor(){calls.push(['sequence']);}};
 globalThis.Sequencer={EffectManager:{endEffects:opts=>calls.push(['end',opts])}};
 const arrivals=[];
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[{key:'jb2a.smoke.puff.centered.grey'}],movement:()=>()=>{},trace:(...v)=>calls.push(v),quality:()=> 'full',canFocus:()=>true,clientId:'client',arrive:(id,o)=>{arrivals.push([id,o]);return {kind:'arrival'};}});
 t.after(()=>tools.clear());const raw=JSON.stringify(token);
 assert.equal(tools.snapshot().selectedId,'boss');assert.equal(tools.snapshot().steps[0].kind,'movement');
 assert.equal(tools.playBoss('boss',{sound:false,camera:false}),true);assert.equal(calls.some(c=>c[0]==='sequence'),false);assert.equal(calls.filter(c=>c[0]==='socket').length,0);assert.equal(arrivals.length,0);
 tools.stopBoss();assert.ok(nodes.every(n=>n.removed));assert.equal(JSON.stringify(token),raw);
 token.document.hidden=true;assert.equal(tools.playBoss('boss',{sound:false,camera:false}),true);tools.clear();
 token.document.hidden=false;assert.equal(tools.playBoss('boss',{everyone:true,sound:false,camera:false}),true);assert.equal(calls.filter(c=>c[0]==='socket').length,1);tools.stopBoss({everyone:true});assert.equal(calls.filter(c=>c[0]==='socket').length,2);
 assert.deepEqual(arrivals,[['boss',{mode:'auto',energy:'auto'}]]);
 // Hidden token arrives without entrance: no packet, no local title card, one arrival (which unhides it at the reveal).
 token.document.hidden=true;const sockets=calls.filter(c=>c[0]==='socket').length;assert.equal(tools.playBoss('boss',{everyone:true,move:'fly',sound:false,camera:false}),true);
 assert.equal(calls.filter(c=>c[0]==='socket').length,sockets);assert.equal(tools.playing,false);assert.deepEqual(arrivals.at(-1),['boss',{mode:'fly',energy:'auto'}]);assert.equal(arrivals.length,2);
 tools.stopBoss({everyone:true});assert.equal(calls.filter(c=>c[0]==='socket').length,sockets);token.document.hidden=false;
 game.user.isGM=false;assert.throws(()=>tools.snapshot(),/Only a GM/);assert.throws(()=>tools.playBoss('boss'),/Only a GM/);
 const request={type:'boss-entrance',action:'play',id:'remote-1',userId:'gm',tokenId:'boss',sceneId:'scene',options:{camera:false,sound:false}};
 assert.equal(tools.receive(request,'player'),false);token.visible=false;assert.equal(tools.receive(request,'gm'),false);token.visible=true;assert.equal(tools.receive(request,'gm'),true);
 assert.equal(tools.receive({...request,action:'stop',id:'other'},'gm'),true);assert.equal(tools.playing,true);
 assert.equal(tools.receive({...request,action:'stop'},'gm'),true);assert.equal(tools.playing,false);
});
test('playBoss sends an arrival: the entrance packet once and one arrival with the panel move and energy',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 const sent=[],arrivals=[],flags=[];
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{},setFlag:(...a)=>{flags.push(['set',...a]);return Promise.resolve();},unsetFlag:(...a)=>{flags.push(['unset',...a]);return Promise.resolve();}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{speed:{otherSpeeds:[{type:'fly'}]}}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:(channel,data)=>sent.push(data)}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append(){}}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',arrive:(id,o)=>{arrivals.push([id,o]);doc.flags.animater={boss:true};return {kind:'arrival'};}});
 t.after(()=>tools.clear());
 tools.playBoss('boss',{everyone:true,move:'swim',energy:'cold',sound:false});
 assert.equal(sent.filter(d=>d.type==='boss-entrance'&&d.action==='play').length,1);assert.equal(sent.filter(d=>d.type==='boss-presence').length,0);
 assert.deepEqual(arrivals,[['boss',{mode:'swim',energy:'cold'}]]);assert.deepEqual(flags,[]);
 // The snapshot carries what the panel needs: how it moves, its energy and whether it is a boss.
 const creature=tools.snapshot('boss').creature;assert.ok(creature.modes.includes('fly'));assert.equal(creature.energy,'none');assert.equal(creature.boss,true);
 await tools.setBoss('boss',false);await tools.setBoss('boss',true);assert.deepEqual(flags,[['unset','animater','boss'],['set','animater','boss',true]]);
 game.user.isGM=false;await assert.rejects(async()=>tools.setBoss('boss',true),/Only a GM/);
});
// "Stop entrance" for everyone stops the boss arrival too, on every screen (the host's stopArrival sends the stop and
// stops it here); a hidden boss's arrival, which has no title card, is stopped the same way.
test('stopBoss for everyone stops the arrival it started, once; a local stop leaves it',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 const sent=[],stops=[];
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:(channel,data)=>sent.push(data)}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append(){}}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',arrive:()=>({kind:'arrival'}),stopArrival:id=>{stops.push(id);return true;}});
 t.after(()=>tools.clear());
 tools.playBoss('boss',{everyone:true,sound:false,camera:false});
 tools.stopBoss();assert.deepEqual(stops,[],'a local stop is the title card alone');
 tools.stopBoss({everyone:true});assert.deepEqual(stops,['boss']);
 assert.equal(sent.filter(d=>d.type==='boss-entrance'&&d.action==='stop').length,1,'the title card stops everywhere too');
 tools.stopBoss({everyone:true});assert.deepEqual(stops,['boss'],'nothing left to stop');
 doc.hidden=true;tools.playBoss('boss',{everyone:true,sound:false,camera:false});
 tools.stopBoss({everyone:true});assert.deepEqual(stops,['boss','boss'],'a hidden boss\'s arrival is stopped too');
 tools.playBoss('boss',{sound:false,camera:false});tools.stopBoss({everyone:true});assert.deepEqual(stops,['boss','boss'],'a GM preview sends no stop');
});

// Preview is the whole entrance on the GM's screen only: its own arrival (nothing sent, nothing marked), then the card
// once it is over; with the card off, the arrival alone. Stop ends that arrival here.
test('a GM preview arrives on this screen only, then its card; Stop ends it here',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 t.mock.timers.enable({apis:['setTimeout']});
 const sent=[],shown=[],previews=[],stopped=[],arrivals=[];
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:(channel,data)=>sent.push(data)}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append:n=>shown.push(n)}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',
  arrive:(id,o)=>{arrivals.push([id,o]);return {kind:'arrival'};},stopArrival:()=>true,arrivalLength:()=>4,
  previewArrive:(id,o)=>{previews.push([id,o]);return {kind:'arrival'};},stopPreviewArrival:id=>stopped.push(id)});
 t.after(()=>tools.clear());
 assert.equal(tools.playBoss('boss',{move:'teleport',energy:'psychic',sound:false,camera:false}),true);
 assert.deepEqual(previews,[['boss',{mode:'teleport',energy:'psychic'}]]);assert.equal(arrivals.length,0);assert.equal(sent.length,0,'nothing sent');
 assert.equal(shown.length,0);t.mock.timers.tick(4000);assert.equal(shown.length,1,'its card after the arrival');
 tools.stopBoss();assert.deepEqual(stopped,['boss']);
 assert.equal(tools.playBoss('boss',{card:false,sound:false,camera:false}),true,'card off: the arrival alone');
 assert.equal(previews.length,2);t.mock.timers.tick(5000);assert.equal(shown.length,1,'and no card');
 tools.stopBoss();assert.deepEqual(stopped,['boss','boss']);assert.equal(sent.length,0);
});

// The title card covered the boss as it came in: for everyone it now waits for the whole arrival, on every screen
// (the packet carries the wait), and a Stop before then calls it off. A GM preview still shows at once.
test('the title card waits for the arrival to finish, here and on every screen; Stop calls it off',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 t.mock.timers.enable({apis:['setTimeout']});
 const sent=[],shown=[];
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:(channel,data)=>sent.push(data)}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append:n=>shown.push(n)}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',arrive:()=>({kind:'arrival'}),stopArrival:()=>true,arrivalLength:()=>5.2});
 t.after(()=>tools.clear());
 assert.equal(tools.playBoss('boss',{everyone:true,sound:false,camera:false}),true);
 assert.equal(sent.find(d=>d.type==='boss-entrance').delay,5200,'every screen waits the same');
 assert.equal(shown.length,0,'no card while the boss arrives');assert.equal(tools.playing,true);
 t.mock.timers.tick(5199);assert.equal(shown.length,0);
 t.mock.timers.tick(1);assert.equal(shown.length,1,'the card once it has arrived');
 tools.stopBoss({everyone:true});
 tools.playBoss('boss',{everyone:true,sound:false,camera:false});tools.stopBoss({everyone:true});
 t.mock.timers.tick(6000);assert.equal(shown.length,1,'stopped before it came: no card');assert.equal(tools.playing,false);
 tools.playBoss('boss',{sound:false,camera:false});assert.equal(shown.length,2,'a GM preview shows at once');tools.stopBoss();
 // A player's screen hears the packet and waits too; the GM's stop calls it off there.
 game.user={id:'player',isGM:false};
 tools.receive({type:'boss-entrance',action:'play',id:'remote-wait',userId:'gm',tokenId:'boss',sceneId:'scene',delay:3000,options:{camera:false,sound:false}},'gm');
 assert.equal(shown.length,2);t.mock.timers.tick(3000);assert.equal(shown.length,3);
 tools.receive({type:'boss-entrance',action:'stop',id:'remote-wait',userId:'gm'},'gm');
 tools.receive({type:'boss-entrance',action:'play',id:'remote-wait-2',userId:'gm',tokenId:'boss',sceneId:'scene',delay:3000,options:{camera:false,sound:false}},'gm');
 tools.receive({type:'boss-entrance',action:'stop',id:'remote-wait-2',userId:'gm'},'gm');
 t.mock.timers.tick(4000);assert.equal(shown.length,3,'stopped while waiting');
});

// Live run 3: the title card's own "fear" cue comes from an outside sound catalog, so a world without one heard nothing.
// The card always has a sting: Animater's own low boom when the catalog has none, and the heavy thud for weight 3 and up.
test('the title card always has a sting: a low boom from Animater\'s own library when the catalog has none',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 t.mock.timers.enable({apis:['setTimeout']});
 const played=[];
 const doc={hidden:false,texture:{src:'statue.webp'},flags:{}};
 const token={id:'boss',name:'Statue',visible:true,controlled:true,w:100,h:100,center:{x:500,y:400},actor:{type:'npc',name:'Animated Statue',items:[],system:{attributes:{},traits:{value:['construct'],size:{value:'med'}}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:()=>{}},
  audio:{interface:'ui',play:(src,o)=>{const s={src,o,sourceNode:{playbackRate:{value:1}},stop(){}};played.push(s);return Promise.resolve(s);}}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append(){}}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client'});
 t.after(()=>tools.clear());
 const flush=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r));};
 assert.equal(tools.playBoss('boss',{camera:false,volume:.5}),true);
 t.mock.timers.tick(1100);await flush();
 assert.equal(played.length,1,'a Medium statue: the boom alone, no thud');
 assert.match(played[0].src,/props\/explosion\/tannerite-tree-530163\.ogg$/);
 assert.ok(Math.abs(played[0].o.volume-.4)<1e-9,`about 0.4 at the panel's default volume: ${played[0].o.volume}`);
 assert.ok(Math.abs(played[0].sourceNode.playbackRate.value-.55)<1e-9,'slowed low');
 tools.stopBoss();
 // A Huge one adds the heavy thud, as before.
 token.w=token.h=300;token.actor.system.traits.size.value='huge';played.length=0;
 tools.playBoss('boss',{camera:false,volume:.5});t.mock.timers.tick(1100);await flush();
 assert.equal(played.length,2);assert.ok(played.some(s=>/tannerite-tree/.test(s.src))&&played.some(s=>/impactSoft_heavy|thud|kenney/i.test(s.src)),played.map(s=>s.src).join());
 tools.stopBoss();
});

// Live run 3: the boss's breath vapor drew over its title card. The card holds the boss (ownToken) while it shows, on
// every screen that shows it, and lets go when it ends.
test('a title card holds its boss while it shows',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 t.mock.timers.enable({apis:['setTimeout']});
 const holds=[];let let_go=0;
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:()=>{}}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append(){}}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',
  arrive:()=>({kind:'arrival'}),stopArrival:()=>true,arrivalLength:()=>4,ownToken:id=>{holds.push(id);return ()=>{let_go++;};}});
 t.after(()=>tools.clear());
 tools.playBoss('boss',{everyone:true,sound:false,camera:false});
 assert.deepEqual(holds,[],'not before the card shows');
 t.mock.timers.tick(4000);assert.deepEqual(holds,['boss'],'held as the card shows');assert.equal(let_go,0);
 t.mock.timers.tick(6200);assert.equal(let_go,1,'let go when the card ends');
 tools.playBoss('boss',{sound:false,camera:false});t.mock.timers.tick(4000);assert.equal(holds.length,2);tools.stopBoss();assert.equal(let_go,2,'and when it is stopped');
});

// Live run 3: the panel said "Playing" for a fixed 15 s. playBoss keeps how long what it started runs on this screen: the
// arrival, plus the title card's own length when there is one.
test('playBoss knows how long it plays: the arrival, then the card when there is one',async t=>{
 const names=['game','canvas','CONFIG','document'],before=Object.fromEntries(names.map(k=>[k,globalThis[k]]));
 t.after(()=>{for(const k of names)if(before[k]===undefined)delete globalThis[k];else globalThis[k]=before[k];});
 t.mock.timers.enable({apis:['setTimeout']});
 const doc={hidden:false,texture:{src:'dragon.webp'},flags:{}};
 const token={id:'boss',name:'Dragon',visible:true,controlled:true,w:300,h:300,center:{x:500,y:400},actor:{type:'npc',name:'Young Red Dragon',items:[],system:{attributes:{}}},document:doc};
 globalThis.game={user:{id:'gm',isGM:true},users:new Map([['gm',{isGM:true}]]),system:{id:'pf2e'},modules:new Map([['animater',{socket:true}]]),socket:{emit:()=>{}}};
 globalThis.canvas={ready:true,scene:{id:'scene',grid:{distance:5}},grid:{size:100},tokens:{get:id=>id==='boss'?token:null,placeables:[token],controlled:[token]},stage:{pivot:{x:0,y:0},scale:{x:1}},animatePan:()=>Promise.resolve()};
 globalThis.CONFIG={Canvas:{maxZoom:3}};
 globalThis.document={getElementById:()=>null,createElement:()=>({append(){},setAttribute(){},addEventListener(){},remove(){}}),body:{append(){}}};
 const tools=createCreatureShowcaseTools({resolve:()=>null,sounds:()=>null,catalog:()=>[],movement:()=>()=>{},trace:()=>{},quality:()=>'full',canFocus:()=>false,clientId:'client',
  arrive:()=>({kind:'arrival'}),stopArrival:()=>true,arrivalLength:()=>5.2,previewArrive:()=>({kind:'arrival'}),stopPreviewArrival:()=>{}});
 t.after(()=>tools.clear());
 tools.playBoss('boss',{everyone:true,sound:false,camera:false});assert.equal(tools.length,5200+6200,'arrival then card');tools.stopBoss({everyone:true});
 tools.playBoss('boss',{everyone:true,card:false,sound:false,camera:false});assert.equal(tools.length,5200,'card off: the arrival alone');tools.stopBoss({everyone:true});
 doc.hidden=true;tools.playBoss('boss',{everyone:true,sound:false,camera:false});assert.equal(tools.length,5200,'hidden: no card');tools.stopBoss({everyone:true});doc.hidden=false;
 tools.playBoss('boss',{sound:false,camera:false});assert.equal(tools.length,5200+6200,'a preview the same');tools.stopBoss();
});
