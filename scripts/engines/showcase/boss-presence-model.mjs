// Pure model for boss arrivals and defeats: tables, validation, socket gate and light curves.
// Ported from the approved mock (tools/fx-gallery/boss-presence-mock.html); the runtime owns everything that touches Foundry.
export const BOSS_MESSAGE='boss-presence';
export const MOVES=Object.freeze({walk:'Walks in',fly:'Flies in',burrow:'Burrows up',swim:'Surfaces',climb:'Drops from above',incorporeal:'Seeps through a wall',teleport:'Blinks in',dormant:'Awakens',amorphous:'Seeps up',swarm:'Gathers'});
// The first move a creature can do, in this order, that the map allows (water to surface from, a ceiling to drop from,
// open sky to fly in from: underground the flyover draws no shadow, so a flight there was a wing sound and a pop-in).
export const PRIORITY=Object.freeze(['incorporeal','teleport','dormant','amorphous','swarm','burrow','fly','swim','climb','walk']);
const SPEED_WORD={incorporeal:'incorporeal trait',teleport:'teleport',dormant:'construct, dormant',amorphous:'amorphous trait',swarm:'swarm trait',burrow:'burrow speed',fly:'fly speed',swim:'swim speed',climb:'climb speed',walk:'walks'};
export const ENERGIES=Object.freeze({none:'None (plain)',fire:'Fire',cold:'Cold',electricity:'Electricity',acid:'Acid',poison:'Poison',void:'Void (necrotic)',radiant:'Radiant (holy, vitality)',force:'Force',sonic:'Sonic (thunder)',psychic:'Psychic (mental)'});
export const KILL_KINDS=Object.freeze([...Object.keys(ENERGIES).filter(k=>k!=='none'),'slashing','piercing','bludgeoning']);
const ALIASES={lightning:'electricity',necrotic:'void',negative:'void',corruption:'void',holy:'radiant',positive:'radiant',vitality:'radiant',spirit:'radiant',thunder:'sonic',mental:'psychic'};
const ID=/^[a-zA-Z0-9_-]{1,100}$/;

export function killKind(type){
 const k=String(type??'').trim().toLowerCase(),a=ALIASES[k]??k;
 return KILL_KINDS.includes(a)?a:'bludgeoning';
}
// A walker's steps (pure; the picture and the sound both follow them): it comes out of the dark at `start`, takes `steps`
// steps `gap` seconds apart (one footfall each, at `at`), and stops on its own square at `arrive`. The bigger it is, the
// fewer, slower and heavier its steps.
export function walkPlan(weight){
 const w=Number(weight)||1,heavy=w>=4,huge=w>=5;
 const steps=heavy?4:w>=3?5:6,gap=huge?.85:heavy?.7:w>=3?.48:.34,start=.4;
 return {heavy,huge,start,steps,gap,at:Array.from({length:steps},(_,i)=>start+(i+.5)*gap),arrive:start+steps*gap};
}

// Where a walker steps out from (pure): about four body-lengths off (3 to 6 squares), up-left first as before, then the
// directions nearest it. The start must lie on the map (`rect`, the scene rectangle, inset by R) and its straight walk to
// the token must not cross a wall (`blocked(from, to)`: true when it does; one that throws counts as clear). Boxed in,
// the longest walk that fits, shrunk toward the token; nowhere at all, it steps out where it stands.
const WALK_DIR=-2.62; // atan2(-0.499, -0.867): up-left
export function walkFrom({at,R=50,grid=100,rect=null,blocked=()=>false}={}){
 const g=Number(grid)>0?grid:100,r=Number(R)>0?R:g/2,far=Math.min(6*g,Math.max(3*g,8*r));
 const inside=p=>!rect||(p.x>=rect.x+r&&p.y>=rect.y+r&&p.x<=rect.x+rect.width-r&&p.y<=rect.y+rect.height-r);
 const clear=p=>{try{return !blocked(p,at);}catch{return true;}};
 const dirs=[0,1,-1,2,-2,3,-3,4].map(k=>WALK_DIR+k*Math.PI/4);
 for(let s=0;s<8;s++){
  const d=far*(1-s/8);
  for(const a of dirs){const p={x:at.x+Math.cos(a)*d,y:at.y+Math.sin(a)*d};if(inside(p)&&clear(p))return p;}
 }
 return {x:at.x,y:at.y};
}

// The wall a ghost seeps out of (pure): the nearest point on the nearest real wall segment ([x0, y0, x1, y1]) within
// `within` squares of the token, never a segment lying on the scene's own edge (`rect`), which players cannot see as a
// wall. Null for none.
export function ghostWall({at,walls=[],rect=null,grid=100,within=12}={}){
 // The scene's border walls are often drawn a few pixels inside its edge (live run 4: 5 px): within a quarter square of
 // an edge, along it, is that edge.
 const g=Number(grid)>0?grid:100,tol=g*.25,far=p=>Math.hypot(p.x-at.x,p.y-at.y),on=(a,b,v)=>Math.abs(a-v)<=tol&&Math.abs(b-v)<=tol;
 const edge=c=>!!rect&&(on(c[0],c[2],rect.x)||on(c[0],c[2],rect.x+rect.width)||on(c[1],c[3],rect.y)||on(c[1],c[3],rect.y+rect.height));
 let best=null;
 for(const c of walls){
  if(!Array.isArray(c)||c.length<4||edge(c))continue;
  const dx=c[2]-c[0],dy=c[3]-c[1],k=Math.max(0,Math.min(1,((at.x-c[0])*dx+(at.y-c[1])*dy)/(dx*dx+dy*dy||1)));
  const p={x:c[0]+dx*k,y:c[1]+dy*k};if(far(p)<=within*g&&(!best||far(p)<far(best)))best=p;
 }
 return best;
}

export function arrivalMode({modes=[],water=false,ceiling=false,sky=true}={}){
 const skipped=[],has=Array.isArray(modes)?modes:[];
 for(const m of PRIORITY){
  if(!has.includes(m))continue;
  if((m==='swim'&&!water)||(m==='climb'&&!ceiling)||(m==='fly'&&!sky)){skipped.push(m);continue;}
  return {mode:m,skipped};
 }
 return {mode:'walk',skipped};
}
export function arrivalLabel({mode='walk',skipped=[]}={}){
 const why=skipped.map(x=>x==='swim'?'no water':x==='fly'?'no open sky':'no ceiling').join(', ');
 return `${MOVES[mode]??MOVES.walk} (${SPEED_WORD[mode]??SPEED_WORD.walk}${why?'; '+why:''})`;
}

const text=(v,n=100)=>String(v??'').slice(0,n);
export function bossCall(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.kind!=='arrival'&&raw.kind!=='defeat'&&raw.kind!=='stop')return null;
 if(typeof raw.id!=='string'||!ID.test(raw.id)||!raw.tokenId||!raw.sceneId)return null;
 const w=Number(raw.weight),out={kind:raw.kind,id:raw.id,sceneId:text(raw.sceneId),tokenId:text(raw.tokenId),weight:Number.isFinite(w)?Math.min(10,Math.max(.1,w)):1,userId:text(raw.userId),sender:text(raw.sender)};
 if(raw.kind==='arrival'){out.mode=Object.hasOwn(MOVES,raw.mode)?raw.mode:'walk';out.energy=Object.hasOwn(ENERGIES,raw.energy)?raw.energy:'none';}
 else if(raw.kind==='defeat')out.killKind=killKind(raw.killKind);
 return out;
}
const defaultSeen=new Set();
// An arrival is a GM act, and so is its stop (handed to stop(), never to play()); a defeat may come from whoever landed
// the blow, as long as they sent it as themselves.
export function receiveBoss(data,senderId,{isGM,play,stop,seen=defaultSeen}={}){
 if(data?.type!==BOSS_MESSAGE||!senderId)return false;
 const call=bossCall(data);if(!call||seen.has(call.id)||(call.kind==='stop'&&!stop))return false;
 if(call.kind!=='defeat'?(call.userId!==senderId||!isGM(senderId)):call.userId!==senderId)return false;
 seen.add(call.id);if(seen.size>100)seen.delete(seen.values().next().value);
 (call.kind==='stop'?stop:play)(call);return true;
}

const WARM=[255,176,96];
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t,seg=(t,a,b)=>clamp((t-a)/(b-a)),sm=t=>t*t*(3-2*t);
const mix=(a,b,t)=>a.map((v,i)=>Math.round(lerp(v,b[i],t)));
const noise=(t,s)=>Math.sin(t*7.3+s*13)*.5+Math.sin(t*13.1+s*7)*.3+Math.sin(t*23.7+s*3)*.2;

// How light i looks at time t of the arrival, with the room hushed by `hush` (0..1). The runtime adds the dip on top.
// `reveal`: when the boss is revealed, which ends radiant's after-glow a second later.
export function arrivalLight(energy,t,hush,i,reveal){
 let mul=1,color=WARM;
 if(energy==='fire'){mul=1+.9*Math.sin(seg(t,0,.8)*Math.PI)-.45*hush+.35*hush*noise(t*1.6,i);color=mix(WARM,[255,128,50],hush);}
 else if(energy==='cold'){mul=1-.45*hush;color=mix(WARM,[190,220,255],hush);}
 else if(energy==='void'){mul=1-.75*hush;color=mix(WARM,[150,130,170],hush);}
 else if(energy==='electricity'){const st=(Math.floor(t*11+i*3.7)%5===0)?1.3:.35;mul=lerp(1,st,hush);color=mix(WARM,[205,220,255],hush);}
 else if(energy==='acid'){mul=1-.35*hush+.12*hush*noise(t*2.4,i);color=mix(WARM,[205,235,120],hush);}
 else if(energy==='poison'){mul=1-.5*hush;color=mix(WARM,[165,205,105],hush);}
 // A gentle glow (x1.45, then x1.35 washed the boss's art pale: live run 3), gone a second after the reveal.
 else if(energy==='radiant'){const glow=Number.isFinite(reveal)&&t>=reveal?1-seg(t,reveal,reveal+1):hush;mul=1+.15*glow;color=mix(WARM,[255,238,195],glow);}
 else if(energy==='force'){mul=1-.15*hush-.35*hush*(Math.sin(t*5)>.85?1:0);color=mix(WARM,[215,210,255],.5*hush);}
 else if(energy==='sonic'){mul=1-.2*hush+.3*hush*Math.sin(t*50+i);}
 else if(energy==='psychic'){mul=1-.3*hush+.3*hush*Math.sin(t*3.5+i*1.3);color=mix(WARM,[230,150,230],hush);}
 else mul=1-.4*hush+.15*hush*noise(t*2,i);
 return {mul:Math.max(0,mul),color};
}

// How light i looks t seconds into a killing blow of `kind`; `dist` is its distance from the boss (the void wave travels outward).
export function defeatLight(kind,t,i,dist){
 let mul=1,color=WARM,out=false;
 if(kind==='fire'){mul=1+.8*Math.sin(seg(t,0,.9)*Math.PI)-.35*sm(seg(t,1,2.5))+.1*noise(t,i);color=mix(WARM,[255,120,40],sm(seg(t,0,.6))*(1-.5*seg(t,3,6)));}
 else if(kind==='cold'){mul=1-.35*sm(seg(t,0,1.8));color=mix(WARM,[200,225,255],sm(seg(t,0,1.8)));}
 else if(kind==='electricity'){mul=t<2.6?((Math.floor(t*13+i*2.3)%4===0)?1.3:.35):1;color=mix(WARM,[205,220,255],t<2.6?1:0);out=t>=1.0+i*.5;}
 else if(kind==='void'){const at=.3+dist/600*1.4;mul=1-sm(seg(t,at,at+.35))+.6*sm(seg(t,3.6,5.6));color=mix(WARM,[160,150,190],.4);}
 else if(kind==='acid'){mul=1-.2*sm(seg(t,.3,2))+.08*noise(t*2,i);color=mix(WARM,[200,230,120],.5*sm(seg(t,.2,1.5)));}
 else if(kind==='poison'){mul=1-.35*sm(seg(t,.3,2.5));color=mix(WARM,[170,210,110],.55*sm(seg(t,.3,2)));}
 else if(kind==='radiant'){mul=1+.7*Math.sin(seg(t,0,1.2)*Math.PI)+.25*sm(seg(t,1.2,2.4))*(1-seg(t,3,6));color=mix(WARM,[255,236,190],sm(seg(t,0,.8))*(1-.6*seg(t,3,6)));}
 else if(kind==='force')mul=t<.35?lerp(.3,1,seg(t,0,.35)):1;
 else if(kind==='sonic')mul=t<1.8?1+.35*Math.sin(t*55+i):1;
 else if(kind==='psychic'){mul=t<2.6?1-.25+.25*Math.sin(t*4+i):1;color=mix(WARM,[230,150,230],t<2.6?.6:0);}
 return {mul:Math.max(0,mul),color,out};
}
