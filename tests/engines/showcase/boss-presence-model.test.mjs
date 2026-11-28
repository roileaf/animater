import test from 'node:test';
import assert from 'node:assert/strict';
import {BOSS_MESSAGE,MOVES,PRIORITY,ENERGIES,KILL_KINDS,killKind,arrivalMode,arrivalLabel,bossCall,receiveBoss,arrivalLight,defeatLight,walkFrom,ghostWall} from '../../../scripts/engines/showcase/boss-presence-model.mjs';

const good=(o={})=>({type:BOSS_MESSAGE,kind:'arrival',id:'a_1-x',sceneId:'s1',tokenId:'t1',mode:'fly',energy:'fire',weight:4,userId:'gm',sender:'Roi',...o});

test('killKind maps aliases',()=>{
 for(const [from,to] of [['lightning','electricity'],['necrotic','void'],['negative','void'],['corruption','void'],['holy','radiant'],['vitality','radiant'],['spirit','radiant'],['thunder','sonic'],['mental','psychic'],['Fire','fire'],[null,'bludgeoning'],['bleed','bludgeoning']])
  assert.equal(killKind(from),to,String(from));
 assert.ok(KILL_KINDS.includes('slashing')&&!KILL_KINDS.includes('none')&&Object.isFrozen(KILL_KINDS));
});
test('tables are frozen and complete',()=>{
 assert.ok(Object.isFrozen(MOVES)&&Object.isFrozen(ENERGIES));
 for(const m of PRIORITY)assert.ok(MOVES[m],m);
 assert.equal(Object.keys(ENERGIES).length,11);
});
test('arrivalMode follows priority',()=>{
 assert.equal(arrivalMode({modes:['fly','swim','walk'],water:true,ceiling:true}).mode,'fly');
 assert.deepEqual(arrivalMode({modes:['swim','walk'],water:false}),{mode:'walk',skipped:['swim']});
 assert.equal(arrivalMode({modes:['amorphous','climb','walk'],ceiling:false}).mode,'amorphous');
 assert.equal(arrivalMode({modes:[]}).mode,'walk');
});
// Flying in needs open sky: underground the flyover draws no shadow, so it was a wing sound and a pop-in (live run 3).
test('arrivalMode skips fly with no open sky, and says so',()=>{
 assert.deepEqual(arrivalMode({modes:['fly','walk'],sky:false}),{mode:'walk',skipped:['fly']});
 assert.equal(arrivalMode({modes:['fly','walk']}).mode,'fly','open sky by default');
 assert.equal(arrivalLabel(arrivalMode({modes:['fly','walk'],sky:false})),'Walks in (walks; no open sky)');
});
test('arrivalLabel names the reason',()=>{
 assert.equal(arrivalLabel({mode:'walk',skipped:['swim']}),'Walks in (walks; no water)');
 assert.equal(arrivalLabel({mode:'fly',skipped:[]}),'Flies in (fly speed)');
 assert.equal(arrivalLabel({mode:'walk',skipped:['swim','climb']}),'Walks in (walks; no water, no ceiling)');
});
test('bossCall rejects junk',()=>{
 assert.equal(bossCall(good({tokenId:''})),null);
 assert.equal(bossCall(good({id:'bad id!'})),null);
 assert.equal(bossCall(good({kind:'nope'})),null);
 assert.equal(bossCall(null),null);
 assert.equal(bossCall(good({mode:'zoom'})).mode,'walk');
 assert.equal(bossCall(good({energy:'plasma'})).energy,'none');
 assert.equal(bossCall(good({kind:'defeat',killKind:'lightning'})).killKind,'electricity');
 assert.equal(bossCall(good({weight:'x'})).weight,1);
});
test('receiveBoss gates senders',()=>{
 let n=0;const play=()=>{n++;};const seen=new Set();
 assert.equal(receiveBoss(good({id:'g1'}),'gm',{isGM:()=>false,play,seen}),false);
 assert.equal(receiveBoss(good({id:'g2',kind:'defeat',userId:'p1'}),'p2',{isGM:()=>false,play,seen}),false);
 assert.equal(receiveBoss(good({id:'g3',kind:'defeat',userId:'p1'}),'p1',{isGM:()=>false,play,seen}),true);
 assert.equal(receiveBoss(good({id:'g4'}),'gm',{isGM:id=>id==='gm',play,seen}),true);
 assert.equal(n,2);
});
// The GM's Stop ends the arrival on every screen: a stop packet, a GM act like an arrival, handed to stop(), never to play().
test('a stop packet: GM only, to stop() alone',()=>{
 const stop=good({kind:'stop',id:'s1'}),c=bossCall(stop);
 assert.deepEqual(c,{kind:'stop',id:'s1',sceneId:'s1',tokenId:'t1',weight:4,userId:'gm',sender:'Roi'});
 const played=[],stopped=[],seen=new Set(),o={isGM:id=>id==='gm',play:x=>played.push(x),stop:x=>stopped.push(x),seen};
 assert.equal(receiveBoss(good({kind:'stop',id:'s2',userId:'p1'}),'p1',o),false,'a player cannot stop it');
 assert.equal(receiveBoss(good({kind:'stop',id:'s3'}),'p1',o),false,'nor send as the GM');
 assert.equal(receiveBoss(stop,'gm',o),true);
 assert.deepEqual(stopped.map(x=>x.id),['s1']);assert.equal(played.length,0);
 assert.equal(receiveBoss(good({kind:'stop',id:'s4'}),'gm',{isGM:()=>true,play:x=>played.push(x),seen}),false,'no stop handler: dropped, never played');
 assert.equal(played.length,0);
});
test('receiveBoss dedupes ids',()=>{
 let n=0;const seen=new Set(),o={isGM:()=>true,play:()=>{n++;},seen};
 assert.equal(receiveBoss(good(),'gm',o),true);
 assert.equal(receiveBoss(good(),'gm',o),false);
 assert.equal(n,1);
});
test('arrivalLight keeps warm light when there is no hush',()=>{
 const l=arrivalLight('cold',0,0,0);
 assert.deepEqual(l.color,[255,176,96]);assert.equal(l.mul,1);
 assert.deepEqual(arrivalLight('cold',1,1,0).color,[190,220,255]);
 assert.ok(Math.abs(arrivalLight('cold',1,1,0).mul-.55)<1e-9);
});
// Live run 3: radiant's after-glow (x1.35) washed the boss's art pale for about 2 s. It peaks near 1.15 and is gone about
// a second after the reveal.
test('arrivalLight radiant: a gentle glow, peak 1.15, gone a second after the reveal',()=>{
 const reveal=1.6,muls=[];for(let t=0;t<=5;t+=.02){const hush=Math.min(1,t/1.2);muls.push([t,arrivalLight('radiant',t,hush,0,reveal).mul]);}
 const peak=Math.max(...muls.map(m=>m[1]));
 assert.ok(peak<=1.15+1e-9&&peak>1.1,`peak ${peak}`);
 for(const [t,m] of muls)if(t>=reveal+1.02)assert.equal(m,1,`back to plain at ${t}`);
 assert.ok(arrivalLight('radiant',1,1,0).mul<=1.15+1e-9,'no reveal given: still gentle');
});
test('defeatLight electricity puts lights out',()=>{
 assert.equal(defeatLight('electricity',2.0,0,100).out,true);
 assert.equal(defeatLight('electricity',.5,0,100).out,false);
 assert.equal(defeatLight('electricity',2.0,3,100).out,false);
 assert.equal(defeatLight('fire',2.0,0,100).out,false);
});
test('defeatLight void goes dark by distance',()=>{
 const near=defeatLight('void',.9,0,0),far=defeatLight('void',.9,0,600);
 assert.ok(near.mul<far.mul);
});

// Live run 3: the ghost seeped out of the scene's top edge, not a wall the players can see. Its wall is the nearest real
// wall segment within about 12 squares, never one lying on the scene's edge; none, and it has no wall.
test('ghostWall: the nearest real wall within 12 squares, never the scene edge',()=>{
 const rect={x:0,y:0,width:3000,height:2000},at={x:1000,y:1000};
 const edge=[0,0,3000,0],near=[1300,600,1300,1400],far=[200,100,200,300];
 assert.deepEqual(ghostWall({at,walls:[edge,near,far],rect,grid:100}),{x:1300,y:1000},'the nearest point on the nearest wall');
 assert.equal(ghostWall({at,walls:[edge],rect,grid:100}),null,'the scene edge is no wall');
 assert.equal(ghostWall({at,walls:[[2400,0,2400,2000]],rect,grid:100}),null,'14 squares off: too far');
 assert.deepEqual(ghostWall({at,walls:[[2100,900,2100,1100]],rect,grid:100}),{x:2100,y:1000},'11 squares: near enough');
 assert.equal(ghostWall({at,walls:[],rect,grid:100}),null);
 assert.deepEqual(ghostWall({at,walls:[[0,500,3000,500],[0,2000,3000,2000]],rect,grid:100}),{x:1000,y:500},'a wall along the map is fine; only the edge itself is not');
 // Live run 4: the Boss Room's border walls sit 5 px inside the scene edge; the ghost rose out of the bottom border.
 assert.equal(ghostWall({at,walls:[[5,1995,2995,1995],[5,5,5,1995]],rect,grid:100}),null,'a border wall a few pixels in is still the edge');
 assert.deepEqual(ghostWall({at,walls:[[0,1960,3000,1960]],rect,grid:100}),{x:1000,y:1960},'two fifths of a square in is a real wall');
});

// Live run 3: a Huge walker started 900 px off along a fixed line, outside the scene and through a walled room. Its start
// is on the map (the scene rectangle, inset by its radius), with a clear straight walk to its square.
const off=(p,at)=>Math.hypot(p.x-at.x,p.y-at.y);
test('walkFrom: about four body-lengths up-left, clamped to 3-6 squares, on the map and clear of walls',()=>{
 const rect={x:0,y:0,width:2000,height:2000},free=()=>false,at={x:1000,y:1000};
 const p=walkFrom({at,R:50,grid:100,rect,blocked:free});
 assert.ok(Math.abs(off(p,at)-400)<1,`4 body-lengths of a Medium: ${off(p,at)}`);assert.ok(p.x<at.x&&p.y<at.y,'up-left first');
 assert.ok(Math.abs(off(walkFrom({at,R:150,grid:100,rect,blocked:free}),at)-600)<1,'a Huge one: at most 6 squares');
 assert.ok(Math.abs(off(walkFrom({at,R:20,grid:100,rect,blocked:free}),at)-300)<1,'a Tiny one: at least 3 squares');
});
test('walkFrom: another direction when up-left leaves the map or crosses a wall',()=>{
 const rect={x:0,y:0,width:2000,height:2000};
 // Near the top-left corner: up-left would start off the map.
 const corner={x:300,y:300},p=walkFrom({at:corner,R:50,grid:100,rect,blocked:()=>false});
 assert.ok(p.x>=50&&p.y>=50&&p.x<=1950&&p.y<=1950,'inside the inset rectangle');assert.ok(Math.abs(off(p,corner)-400)<1,'still the full walk');
 // A wall everywhere to its left: it comes from elsewhere.
 const at={x:1000,y:1000},wall=(a,b)=>Math.min(a.x,b.x)<at.x-1;
 const q=walkFrom({at,R:50,grid:100,rect,blocked:wall});
 assert.equal(wall(q,at),false,'not through the wall');assert.ok(off(q,at)>399);
});
test('walkFrom: boxed in, the longest clear walk, else from its own square',()=>{
 const rect={x:0,y:0,width:2000,height:2000},at={x:1000,y:1000};
 // Walls 2 squares off on every side: shrunk toward the token to fit.
 const near=(a,b)=>off(a,b)>200;
 const d=off(walkFrom({at,R:50,grid:100,rect,blocked:near}),at);
 assert.ok(d>0&&d<=200,`shrunk to fit: ${d}`);
 assert.deepEqual(walkFrom({at,R:50,grid:100,rect,blocked:()=>true}),{x:1000,y:1000},'nowhere clear: it steps out where it stands');
 // A collision test that throws counts as clear (Foundry's own test is optional).
 assert.ok(off(walkFrom({at,R:50,grid:100,rect,blocked:()=>{throw Error('x');}}),at)>399);
 // No scene rectangle: only the walls decide.
 assert.ok(off(walkFrom({at,R:50,grid:100,blocked:()=>false}),at)>399);
});
