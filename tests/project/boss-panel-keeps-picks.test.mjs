// Paulomat (Discord): a token's boss arrival settings went back to defaults after selecting another boss and switching
// back. The panel keeps each creature's own picks while it moves between them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBossPanel} from '../../scripts/ui/boss-entrance-panel.mjs';

function page(){
 const listeners={},box={className:'',innerHTML:'',isConnected:false,style:{},addEventListener:(t,fn)=>{listeners[t]=fn;},querySelector:()=>null,remove(){box.isConnected=false;}};
 const doc={createElement:()=>box,defaultView:globalThis};
 const target=(data,extra={})=>({...extra,dataset:data,closest:s=>{const k=s.match(/\[data-([a-z-]+)/)?.[1];const key=k?.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return key&&key in data?{dataset:data}:null;}});
 const fire=(type,data,extra)=>listeners[type]?.({type,target:target(data,extra)});
 return {doc,fire};
}

const creature=(id,name)=>({id,name,img:'x.webp',modes:['walk','fly','burrow'],energy:'none'});

function panelOn(creatures){
 const {doc,fire}=page();
 const panel=createBossPanel({document:doc,floated:el=>{el.isConnected=true;},creature:id=>creatures[id??'a']??null,facts:()=>({}),
  play:async()=>true,stop:()=>{},schedule:()=>0,cancel:()=>{}});
 return {panel,fire};
}

test('boss A keeps its arrival, energy, title and card after selecting boss B and switching back',()=>{
 const {panel,fire}=panelOn({a:creature('a','Dragon'),b:creature('b','Ogre')});
 panel.open('a');
 fire('click',{bpMove:'burrow'});fire('click',{bpEnergy:'fire'});
 fire('input',{bp:'title'},{type:'text',value:'The Wyrm'});fire('input',{bp:'subtitle'},{type:'text',value:'Ash falls'});
 fire('change',{bp:'card'},{type:'checkbox',checked:false});
 assert.equal(panel.follow('b'),true);
 assert.equal(panel.options.move,'auto','a creature not seen yet starts from Auto');
 assert.equal(panel.options.title,'');
 fire('click',{bpMove:'fly'});fire('input',{bp:'title'},{type:'text',value:'Big Ogre'});
 assert.equal(panel.follow('a'),true);
 const a=panel.options;
 assert.equal(a.move,'burrow');assert.equal(a.energy,'fire');assert.equal(a.title,'The Wyrm');assert.equal(a.subtitle,'Ash falls');assert.equal(a.card,false);
 assert.equal(panel.follow('b'),true);
 assert.equal(panel.options.move,'fly');assert.equal(panel.options.title,'Big Ogre');
});

test('the picks also survive closing the panel and opening it on the other boss',()=>{
 const {panel,fire}=panelOn({a:creature('a','Dragon'),b:creature('b','Ogre')});
 panel.open('a');fire('click',{bpMove:'burrow'});
 panel.close();panel.open('b');assert.equal(panel.options.move,'auto');
 panel.close();panel.open('a');assert.equal(panel.options.move,'burrow');
});
