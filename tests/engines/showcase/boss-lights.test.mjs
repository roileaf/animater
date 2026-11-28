import test from 'node:test';
import assert from 'node:assert/strict';
import {createLightOverride} from '../../../scripts/engines/showcase/boss-lights.mjs';

const WARM=[255,176,96];
const mk=(over={})=>({active:true,data:{alpha:.5,luminosity:.5,color:0xffaa66},refresh(){this.n=(this.n||0)+1},...over});
const rig=(list)=>{const r={n:0};const o=createLightOverride({sources:()=>list,refresh:()=>{r.n++;}});return {o,r};};

test('dims and restores',()=>{
    const s=mk();const {o,r}=rig([s]);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    assert.equal(s.data.alpha,.25);assert.equal(s.data.luminosity,.5);assert.equal(s.data.color,0xffaa66);
    assert.equal(s.n,1);assert.equal(r.n,1);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    assert.equal(s.data.alpha,.25,'snapshot is taken once, not compounded');
    o.restore();
    assert.equal(s.data.alpha,.5);assert.equal(s.data.luminosity,.5);assert.equal(s.data.color,0xffaa66);
});
test('tints with a non-warm colour and restores a null base colour',()=>{
    const s=mk({data:{alpha:.5,luminosity:.5,color:null}});const {o}=rig([s]);
    o.apply(()=>({mul:1,color:[10,20,30],out:false}));
    assert.equal(s.data.color,(10<<16)|(20<<8)|30);
    o.restore();assert.equal(s.data.color,null);
});
test('warm or missing colour leaves the base colour',()=>{
    const s=mk({data:{alpha:.5,luminosity:.5,color:null}});const {o}=rig([s]);
    o.apply(()=>({mul:.5,color:WARM,out:false}));assert.equal(s.data.color,null);
    o.apply(()=>({mul:.5,out:false}));assert.equal(s.data.color,null);
});
test('out switches off',()=>{
    const s=mk();const {o}=rig([s]);
    o.apply(()=>({mul:1,color:WARM,out:true}));
    assert.equal(s.data.luminosity,0);
    o.restore();assert.equal(s.data.luminosity,.5);
});
test('skips global light and inactive sources',()=>{
    class GlobalLightSource{}
    const g=Object.assign(new GlobalLightSource(),mk());const off=mk({active:false});
    const {o}=rig([g,off]);
    o.apply(()=>({mul:0,color:[1,2,3],out:true}));
    assert.equal(g.data.alpha,.5);assert.equal(g.data.luminosity,.5);assert.equal(off.data.alpha,.5);
    assert.equal(g.n,undefined);
});
test('passes index and source to fn',()=>{
    const a=mk(),b=mk();const {o}=rig([a,b]);const seen=[];
    o.apply((i,s)=>{seen.push([i,s]);return {mul:1,color:WARM,out:false};});
    assert.deepEqual(seen,[[0,a],[1,b]]);
});
test('restore after source re-init',()=>{
    const old=mk();const list=[old];const {o}=rig(list);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    const fresh=mk();list[0]=fresh;
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    assert.equal(fresh.data.alpha,.25);
    list.length=0;
    assert.doesNotThrow(()=>o.restore());
    assert.equal(old.data.alpha,.5);
});
test('restore drops destroyed sources and resets the snapshots',()=>{
    const a=mk(),dead=mk();const list=[a,dead];const {o,r}=rig(list);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    dead.destroyed=true;
    o.restore();
    assert.equal(a.data.alpha,.5);assert.equal(dead.data.alpha,.25);
    assert.equal(r.n,2);
    a.data.alpha=.8;
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    assert.equal(a.data.alpha,.4,'fresh snapshot after restore');
    o.restore();const n=a.n;o.restore();assert.equal(a.n,n,'second restore leaves sources alone');
});
test('forget(source) drops that snapshot without writing, so an edited light is never reverted',()=>{
    const a=mk(),b=mk();const {o,r}=rig([a,b]);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    const n=r.n;
    a.data.alpha=.9;o.forget(a);
    assert.equal(a.data.alpha,.9,'nothing written');assert.equal(r.n,n,'no refresh');
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    assert.equal(a.data.alpha,.45,'fresh snapshot of the edited light');
    o.restore();
    assert.equal(a.data.alpha,.9,'restored to the edit, not the old value');assert.equal(b.data.alpha,.5);
});
test('forget() drops every snapshot without writing',()=>{
    const a=mk();const {o}=rig([a]);
    o.apply(()=>({mul:.5,color:WARM,out:false}));
    o.forget();
    assert.equal(a.data.alpha,.25);
    const n=a.n;o.restore();assert.equal(a.data.alpha,.25);assert.equal(a.n,n,'restore has nothing to put back');
});
