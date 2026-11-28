import test from 'node:test';
import assert from 'node:assert/strict';
import {BOSS_MESSAGE,MOVES,PRIORITY,ENERGIES,KILL_KINDS,killKind,arrivalMode,arrivalLabel,bossCall,receiveBoss,arrivalLight,defeatLight} from '../../../scripts/engines/showcase/boss-presence-model.mjs';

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
