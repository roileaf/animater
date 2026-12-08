import {qualityRank} from '../core/quality.mjs';
import {uuid} from '../core/uuid.mjs';
import {buildCreatureShowcase,isShowcaseCreature} from '../engines/showcase/creature-showcase.mjs';
import {createBossEntrance,bossEntranceOptions,receiveBossEntrance,ENERGY_COLOURS,BOSS_TIMING} from '../engines/showcase/boss-entrance.mjs';
import {bossCardHtml,bossCardDesign,bossPlatePlace} from '../ui/boss-card.mjs';
import {creatureModes,creatureEnergy} from '../systems/creature-moves.mjs';
import {creatureBulk} from '../engines/motion/creature-gait.mjs';
import {thudFile,thudLevel,stepWeight} from '../engines/motion/movement-feel.mjs';
import {npcAbilityPreview} from '../catalogs/pf2e/npc-abilities.mjs';
import {BOSS_SOUND_FILES} from '../engines/showcase/boss-sounds.mjs';

const ID='animater';
const art=token=>{
 const grid=canvas.grid?.size||100,doc=token.document;
 return {id:token.id,name:token.name,img:doc?.texture?.src,width:(token.w||grid)/grid,height:(token.h||grid)/grid,
  spriteWidth:Math.abs(token.mesh?.width??token.w??grid)/grid,spriteHeight:Math.abs(token.mesh?.height??token.h??grid)/grid,
  textureScaleX:doc?.texture?.scaleX??1,textureScaleY:doc?.texture?.scaleY??1,rotation:doc?.rotation??0};
};
// arrive(tokenId,{mode,energy}) is the host's boss arrival (it marks the token a boss and plays on every screen);
// stopArrival(tokenId) stops it on every screen (a hidden boss not yet revealed stays hidden);
// arrivalLength(call) is how long that arrival lasts, in seconds (the title card waits for it).
// previewArrive(tokenId,{mode,energy}) plays that arrival on this screen only; stopPreviewArrival(tokenId) stops it.
// ownToken(tokenId) -> let go: the boss is held as owned (no per-token touches such as breath vapor) while its card shows.
export function createCreatureShowcaseTools({resolve,sounds,silent,movement,trace,quality,canFocus,clientId,arrive,stopArrival,arrivalLength,previewArrive,stopPreviewArrival,ownToken}){
 let lastShared=null,lastArrival=null,lastPreview=null,lastLength=null;
 const gm=()=>{if(!game.user.isGM)throw Error('Only a GM can use Creature showcase.');};
 const target=(id,sceneId,{preview=false}={})=>{
  const token=canvas?.ready&&canvas.scene?.id===sceneId?canvas.tokens?.get(id):null;
  if(!token||!isShowcaseCreature(token.actor)||qualityRank(quality())===0)return null;
  if(!(preview&&game.user.isGM)&&(token.visible!==true||token.document?.hidden===true))return null;
  return token;
 };
 const entrance=createBossEntrance({
  target,sameScene:id=>canvas?.ready&&canvas.scene?.id===id,
  view:()=>canvas?.ready?{x:canvas.stage.pivot.x,y:canvas.stage.pivot.y,scale:canvas.stage.scale.x}:null,
  maxZoom:()=>canvas.dimensions?.scale?.max??CONFIG.Canvas?.maxZoom??3,
  canPan:()=>qualityRank(quality())===3&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches&&canFocus(),
  pan:to=>void Promise.resolve(canvas.animatePan(to)).catch(()=>{}),
  watchCamera:interrupt=>{
   const board=document.getElementById('board');board?.addEventListener('pointerdown',interrupt);board?.addEventListener('wheel',interrupt,{passive:true});
   return ()=>{board?.removeEventListener('pointerdown',interrupt);board?.removeEventListener('wheel',interrupt);};
  },
  // The title card in its chosen look (ui/boss-card.mjs), coloured by the boss's energy; the nameplate follows the boss
  // on screen as the camera moves.
  overlay:options=>{
   const design=bossCardDesign(options.design),token=canvas?.tokens?.get(options.tokenId);
   // Its boss stays owned until the card ends, not only until its arrival does (its breath drew over the card).
   let letGo=null;try{letGo=ownToken?.(options.tokenId)??null;}catch{letGo=null;}
   let energy=options.energy;if(!Object.hasOwn(ENERGY_COLOURS,energy)){try{energy=creatureEnergy(token?.actor,game.system.id);}catch{energy='none';}}
   const root=document.createElement('div');root.className=`animater-boss-entrance is-${design}`;root.setAttribute('role','status');root.setAttribute('aria-live','polite');
   root.style?.setProperty('--boss-duration',`${options.duration}ms`);root.style?.setProperty('--boss-impact',`${options.impact}ms`);root.style?.setProperty('--boss-color',ENERGY_COLOURS[energy]??ENERGY_COLOURS.none);
   root.innerHTML=bossCardHtml({design,title:options.title,subtitle:options.subtitle,img:options.img,seed:uuid().slice(0,8)});
   const skip=document.createElement('button');skip.type='button';skip.className='animater-boss-skip';skip.textContent='Skip · Esc';skip.addEventListener('click',options.onSkip);
   const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();options.onSkip();}};
   globalThis.addEventListener?.('keydown',onKey,true);
   root.append(skip);document.body.append(root);
   let frame=null;
   const ring=root.querySelector?.('[data-bc-ring]'),plate=root.querySelector?.('[data-bc-plate]');
   if(ring&&plate&&globalThis.requestAnimationFrame){
    const place=()=>{
     const t=canvas?.tokens?.get(options.tokenId),m=canvas?.stage?.worldTransform;
     if(t?.center&&m){const p=m.apply(t.center),s=canvas.stage.scale?.x??1,at=bossPlatePlace({x:p.x,y:p.y,r:Math.max(t.w||100,t.h||100)*s/2});
      Object.assign(ring.style,{left:`${at.ring.left}px`,top:`${at.ring.top}px`,width:`${at.ring.size}px`,height:`${at.ring.size}px`});Object.assign(plate.style,{left:`${at.plate.left}px`,top:`${at.plate.top}px`});}
     frame=requestAnimationFrame(place);
    };
    place();
   }
   return ()=>{if(frame)cancelAnimationFrame(frame);globalThis.removeEventListener?.('keydown',onKey,true);root.querySelectorAll?.('video').forEach(v=>v.pause?.());root.remove();try{letGo?.();}catch{/* its holder is gone */}};
  },
  sound:async(token,options)=>{
   // A screen with Animater's sounds off hears no sting or thud (the entrance plays on every screen).
   if(silent?.())return {stop:()=>{}};
   const recipe=npcAbilityPreview('fear',{motion:false,soundCatalog:sounds(),soundVolume:options.volume});
   const cue=recipe?.stages.find(s=>s.kind==='sound'&&s.soundFile&&!s.skipSound);
   const bulk=creatureBulk({system:game.system.id,actor:token.actor,name:token.name}),weight=stepWeight({size:bulk.size,squares:(token.w||100)/(canvas.grid.size||100),heavy:bulk.heavy});
   const thud=weight>=3?thudFile(weight,0,token.id):null;
   // Its sting: the catalog's fear cue, else Animater's own low boom (a world with no outside sound catalog heard nothing):
   // slowed to 0.55, about 0.4 at the panel's default half volume.
   const sting=cue?game.audio.play(cue.soundFile,{volume:cue.volume*.8,context:game.audio.interface})
    :Promise.resolve(game.audio.play(BOSS_SOUND_FILES.boom2,{volume:Math.min(1,.8*options.volume),context:game.audio.interface})).then(s=>{const n=s?.sourceNode?.playbackRate;if(n)n.value=.55;return s;});
   const requests=[sting,...(thud?[game.audio.play(thud,{volume:Math.min(1,thudLevel(weight).gain*options.volume*.5),context:game.audio.interface})]:[])];
   const playing=(await Promise.allSettled(requests)).filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value);
   return {stop:()=>{for(const sound of playing)sound.stop?.();}};
  },
  schedule:(fn,ms)=>setTimeout(fn,ms),cancel:id=>clearTimeout(id),trace,
 });
 function snapshot(tokenId){
  gm();const all=canvas?.ready?(canvas.tokens?.placeables??[]).filter(t=>isShowcaseCreature(t.actor)):[];
  const selected=tokenId===undefined?all.find(t=>t.controlled):all.find(t=>t.id===tokenId);
  const tokens=all.map(t=>({id:t.id,name:t.name,actorName:t.actor?.name??'',img:t.document?.texture?.src||t.actor?.img||'icons/svg/mystery-man.svg',hidden:!!t.document?.hidden}));
  if(!selected)return {tokens,selectedId:'',steps:[],unavailable:[]};
  const plan=buildCreatureShowcase({actor:selected.actor,systemId:game.system.id,resolve});
  // Edit binds to the actor's own item; an unlinked token's copy of it matches the same recipe (matchRecipe).
  const actor=selected.actor,owner=actor?.isToken?`Actor.${actor.id}`:actor?.uuid;
  for(const step of plan.steps)if(step.itemId&&owner)step.bindUuid=`${owner}.Item.${step.itemId}`;
  const stand=i=>({id:`showcase-target-${i}`,name:`Target ${i+1}`,img:'icons/svg/target.svg',width:1,height:1});
  // How it moves and its energy feed the panel's auto labels; boss is the token's own flag.
  return {...plan,tokens,selectedId:selected.id,creature:{id:selected.id,name:selected.name,actorName:selected.actor?.name??'',hidden:!!selected.document?.hidden,
   modes:creatureModes(actor,game.system.id),energy:creatureEnergy(actor,game.system.id),boss:selected.document?.flags?.[ID]?.boss===true},
   previewTokens:{source:art(selected),targets:stand(0),targetList:[stand(0),stand(1),stand(2)],targetCount:3,gridDistance:canvas.scene?.grid?.distance??5}};
 }
 function playBoss(tokenId,raw={}){
  gm();if(!canvas?.ready)throw Error('Open a scene first.');
  const token=canvas.tokens.get(tokenId??canvas.tokens.controlled?.[0]?.id);
  if(!isShowcaseCreature(token?.actor))throw Error('Choose an NPC on this scene.');
  if(raw.everyone&&game.modules.get(ID)?.socket!==true)throw Error('Restart the Foundry server to register Animater’s broadcast channel, then reload. Local preview is available.');
  const options=bossEntranceOptions(raw),arrival=()=>{const call=arrive?.(token.id,{mode:options.move,energy:options.energy});if(call)lastArrival=token.id;return call;};
  // How long the arrival lasts here (ms); `length` is that plus the card's own when there is one, for the panel's readout.
  const lasts=call=>{if(!call)return 0;try{return Math.max(0,Number(arrivalLength?.(call))||0)*1000;}catch{return 0;}};
  lastLength=null;
  // A hidden creature has no title card (players' screens would drop it): it only arrives, and the arrival unhides it at the reveal.
  // With the card turned off it only arrives too.
  if(raw.everyone&&(token.document?.hidden||raw.card===false)){const call=arrival();lastLength=lasts(call)||null;return !!call;}
  // The creature arrives first and its title card follows once the arrival is over, so the card never covers it coming in.
  // For everyone it plays on every screen (and the creature becomes a boss); a GM preview plays both on this screen only,
  // sending and marking nothing. With the card off a preview is the arrival alone.
  const preview=()=>{const c=previewArrive?.(token.id,{mode:options.move,energy:options.energy});if(c)lastPreview=token.id;return c;};
  const call=raw.everyone?arrival():preview();
  if(!raw.everyone&&raw.card===false){lastLength=lasts(call)||null;return !!call;}
  const delay=lasts(call);lastLength=delay+BOSS_TIMING.duration;
  const data={type:'boss-entrance',action:'play',id:uuid(),tokenId:token.id,sceneId:canvas.scene.id,userId:game.user.id,sender:clientId,options,...(delay?{delay}:{})};
  if(raw.everyone){lastShared=data.id;game.socket.emit(`module.${ID}`,data);}
  return entrance.play({...data,preview:!raw.everyone,onFinish:raw.onFinish});
 }
 // The Boss checkbox. Unmarking never lets go of a held defeat: healing does.
 async function setBoss(tokenId,on){
  gm();const doc=canvas?.tokens?.get(tokenId)?.document;if(!doc)throw Error('Choose a token on this scene.');
  return on?doc.setFlag(ID,'boss',true):doc.unsetFlag(ID,'boss');
 }
 function stopBoss({everyone=false}={}){
  gm();if(everyone&&lastShared){game.socket.emit(`module.${ID}`,{type:'boss-entrance',action:'stop',id:lastShared,userId:game.user.id,sender:clientId});lastShared=null;}
  // The arrival under the title card stops with it, on every screen.
  if(everyone&&lastArrival){stopArrival?.(lastArrival);lastArrival=null;}
  // A preview's arrival is this screen's alone.
  if(lastPreview){stopPreviewArrival?.(lastPreview);lastPreview=null;}
  return entrance.stop();
 }
 return {snapshot,playBoss,stopBoss,setBoss,
  movement:id=>{gm();return movement(id);},
  receive:(data,senderId)=>receiveBossEntrance(data,senderId,{isGM:id=>game.users.get(id)?.isGM===true,play:data=>entrance.play(data),stop:id=>{if(entrance.id===id)entrance.stop();}}),
  clear:()=>entrance.stop({restore:false}),get playing(){return entrance.playing;},
  // How long the last playBoss plays on this screen (ms): its arrival, then its title card when it has one.
  get length(){return lastLength;},
 };
}
