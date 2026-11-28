// The Boss entrance panel: a small console over the map, in the Moments dashboard's own look (its classes), in place of
// the column of fields Creature showcase had. Worked out as a clickable mock with Roi first
// (tools/fx-gallery/boss-entrance-panel-mock.html).
//
// The HTML and the readout are pure. createBossPanel hangs the listeners on them; main.mjs hands it what it plays.

import {MOVES,ENERGIES,arrivalMode,arrivalLabel} from '../engines/showcase/boss-presence-model.mjs';
import {BOSS_CARDS,ENERGY_COLOURS} from '../engines/showcase/boss-entrance.mjs';

// A glyph for each way in: small, single-stroke, about how it arrives.
export const BOSS_MOVE_GLYPHS=Object.freeze({
 auto:'<path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z"/>',
 walk:'<path d="M8 20l1-5M15 20l-1-5"/><path d="M6 11c0-4 12-4 12 0v2H6z"/><path d="M4 21h16" opacity=".5"/>',
 fly:'<path d="M2 12c4-5 7-5 10 0 3-5 6-5 10 0"/><path d="M8 18q4 2 8 0" opacity=".5"/>',
 burrow:'<path d="M3 15h18"/><path d="M7 15q5-9 10 0"/><path d="M5 19l1-2M12 20v-2M19 19l-1-2" opacity=".6"/>',
 swim:'<path d="M3 15q3-3 6 0t6 0 6 0"/><path d="M3 19q3-3 6 0t6 0 6 0" opacity=".5"/><path d="M9 11q3-7 6 0"/>',
 climb:'<path d="M5 3v18M19 3v18" opacity=".5"/><path d="M12 5v8M9 8l3-3 3 3M10 17l2-4 2 4"/>',
 incorporeal:'<path d="M7 20V10a5 5 0 0 1 10 0v10l-2.5-2-2.5 2-2.5-2z"/><circle cx="10" cy="10" r=".8"/><circle cx="14" cy="10" r=".8"/>',
 teleport:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" opacity=".7"/>',
 dormant:'<path d="M5 20l2-9 5-5 5 5 2 9z"/><path d="M10 13l2 2 2-2" opacity=".6"/>',
 amorphous:'<path d="M5 17c-2-4 1-9 5-8 1-3 6-3 7 1 3 1 3 6 0 7-3 2-9 2-12 0z"/>',
 swarm:'<circle cx="7" cy="8" r="1.4"/><circle cx="14" cy="6" r="1.4"/><circle cx="18" cy="11" r="1.4"/><circle cx="10" cy="13" r="1.4"/><circle cx="6" cy="17" r="1.4"/><circle cx="15" cy="17" r="1.4"/>',
});
// One word per tile; the tile's tooltip says it in full (MOVES).
export const BOSS_MOVE_NAMES=Object.freeze({auto:'Auto',walk:'Walks',fly:'Flies',burrow:'Burrows',swim:'Surfaces',climb:'Drops',incorporeal:'Ghosts',teleport:'Blinks',dormant:'Awakens',amorphous:'Oozes',swarm:'Swarms'});
// Each energy as a coloured chip: [short name, colour].
const C=ENERGY_COLOURS;
export const BOSS_ENERGY_CHIPS=Object.freeze({auto:['Auto','#9aa6bd'],none:['None','#6b7280'],fire:['Fire',C.fire],cold:['Cold',C.cold],electricity:['Shock',C.electricity],acid:['Acid',C.acid],
 poison:['Poison',C.poison],void:['Void',C.void],radiant:['Radiant',C.radiant],force:['Force',C.force],sonic:['Sonic',C.sonic],psychic:['Psychic',C.psychic]});

export const bossPanelDefaults=()=>({move:'auto',energy:'auto',design:'banner',title:'',subtitle:'',card:true,camera:true,sound:true,volume:.5});

const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shown=c=>/^(unknown|unidentified(?: creature)?)$/i.test(c?.name??'')?c.actorName||c.name:c?.name;

/** What Auto would pick for this creature on this map (pure): { move, why, energy }. */
export function bossAuto(creature,facts={}){
 const sky=facts.sky!==false,picked=arrivalMode({modes:creature?.modes??['walk'],water:!!facts.water,ceiling:!!facts.ceiling,sky});
 return {move:picked.mode,why:arrivalLabel(picked),energy:Object.hasOwn(ENERGIES,creature?.energy)?creature.energy:'none',water:!!facts.water,ceiling:!!facts.ceiling,sky};
}
// Surfacing needs water to come up out of, dropping a ceiling to drop from, flying open sky: on a map without, the tile
// says so instead.
export const bossMoveBlocked=(move,auto={})=>move==='swim'&&!auto.water?'Needs water on this map to surface from':move==='climb'&&!auto.ceiling?'Needs a ceiling to drop from: an indoor area or an underground scene':move==='fly'&&auto.sky===false?'Needs open sky: this scene is underground':'';

/** The line at the top, saying what will play (pure). */
export function bossPanelReadout({options=bossPanelDefaults(),auto={move:'walk',energy:'none'},creature=null,playing=false}={}){
 if(!creature)return 'Select a creature on the map.';
 if(playing)return `<b>Playing</b> ${playing==='here'?'on your screen only':'on every screen'}`+(options.card&&!(creature.hidden&&playing!=='here')?' · card once it has arrived':'');
 const move=options.move==='auto'?auto.move:options.move,energy=options.energy==='auto'?auto.energy:options.energy;
 const how=`<b>${safe(BOSS_MOVE_NAMES[move]??move).toLowerCase()}</b> in${options.move==='auto'?' (auto)':''}`;
 const light=energy==='none'?'no energy':`<b>${safe(BOSS_ENERGY_CHIPS[energy]?.[0]??energy).toLowerCase()}</b> light`;
 const card=creature.hidden?'hidden until it arrives':options.card?`then its ${safe(BOSS_CARDS[options.design]??BOSS_CARDS.banner).toLowerCase()} card`:'no card';
 // Played for everyone it becomes a boss, so its own defeat plays at 0 HP (no box to tick for it).
 return `${how} · ${light} · ${card} · its defeat at 0 HP`;
}

/** The panel, as HTML (pure). */
export function bossPanelHtml({creature=null,auto=bossAuto(null),options=bossPanelDefaults()}={}){
 const none=!creature,img=creature?.img||'icons/svg/mystery-man.svg',name=shown(creature)??'No creature selected';
 const tile=k=>{const blocked=bossMoveBlocked(k,auto);return `<button type="button" class="an-tile${k===options.move?' is-on':''}${k===auto.move?' is-auto':''}" data-bp-move="${k}" title="${safe(k==='auto'?`Auto: ${auto.why}`:blocked||MOVES[k])}"${none||blocked?' disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true">${BOSS_MOVE_GLYPHS[k]}</svg><span>${safe(BOSS_MOVE_NAMES[k])}</span></button>`;};
 const chip=k=>`<button type="button" class="an-chip${k===options.energy?' is-on':''}${k===auto.energy?' is-auto':''}" data-bp-energy="${k}" style="--c:${BOSS_ENERGY_CHIPS[k][1]}" title="${safe(k==='auto'?`Auto: ${ENERGIES[auto.energy]} (from its strikes)`:ENERGIES[k])}"${none?' disabled':''}><i></i>${safe(BOSS_ENERGY_CHIPS[k][0])}</button>`;
 const check=(field,label)=>`<label class="an-check"><input type="checkbox" data-bp="${field}"${options[field]?' checked':''}> ${label}</label>`;
 return `<header><span>Boss entrance</span><button type="button" data-bp-close title="Close">×</button></header>
  <div class="an-boss-who">${/\.(webm|mp4)(?:\?|$)/i.test(img)?'<i></i>':`<img src="${safe(img)}" alt="">`}<b title="${safe(name)}">${safe(name)}</b></div>
  <div class="an-readout" data-bp-readout>${bossPanelReadout({options,auto,creature})}</div>
  <section class="an-group"><h2>Arrives</h2><div class="an-tiles">${['auto',...Object.keys(MOVES)].map(tile).join('')}</div></section>
  <section class="an-group"><h2>Energy</h2><div class="an-boss-chips">${['auto',...Object.keys(ENERGIES)].map(chip).join('')}</div></section>
  <details class="an-boss-more"><summary>Title card and camera</summary><div class="an-fields">
   <div class="an-field"><span>Look</span><select data-bp="design" title="How the title card looks. Portrait fills the middle of the screen; the others leave the boss in view">${Object.entries(BOSS_CARDS).map(([k,l])=>`<option value="${k}"${k===options.design?' selected':''}>${safe(l)}</option>`).join('')}</select></div>
   <div class="an-field"><span>Title</span><input type="text" data-bp="title" maxlength="100" placeholder="${safe(creature?.name??'Creature name')}" value="${safe(options.title)}" title="Blank uses the token's name"></div>
   <div class="an-field"><span>Line</span><input type="text" data-bp="subtitle" maxlength="160" placeholder="The storm has arrived" value="${safe(options.subtitle)}"></div>
   <div class="an-field"><span>Show</span>${check('card','Card')}${check('camera','Camera')}${check('sound','Sound')}</div>
   <div class="an-field"><span>Volume</span><input type="range" data-bp="volume" min="0" max="1" step="0.05" value="${options.volume}"><b class="an-val" data-bp-volume>${Math.round(options.volume*100)}%</b></div>
  </div></details>
  <div class="an-feet"><button type="button" data-bp-preview title="The whole entrance on your screen only: it arrives, then its card. Nothing is sent or marked"${none?' disabled':''}>▶ Preview</button><button type="button" class="an-go" data-bp-play title="Every screen: it arrives the way it moves, then its title card. It becomes a boss: its own defeat plays when it drops to 0 HP"${none?' disabled':''}>Play for everyone</button></div>
  <button type="button" class="an-stop" data-bp-stop disabled>Stop entrance</button>`;
}

/**
 * The panel on the page. host: { document, floated(el), creature(tokenId) -> creature | null (its own snapshot, with
 * img; undefined asks for the selected token), facts() -> { water, ceiling, sky }, play(id, options) ->
 * Promise<boolean | ms it plays>, stop(), playFor? (ms the Stop stays live after Play when play answers only true),
 * schedule?, cancel? }.
 */
export function createBossPanel(host){
 let box=null,tokenId=null,creature=null,auto=bossAuto(null),options=bossPanelDefaults(),playing=false,timer=null;
 const schedule=host.schedule??((fn,ms)=>setTimeout(fn,ms)),cancel=host.cancel??(id=>clearTimeout(id));
 const q=s=>box?.querySelector(s);
 const readout=()=>{const r=q('[data-bp-readout]');if(r)r.innerHTML=bossPanelReadout({options,auto,creature,playing});const stop=q('[data-bp-stop]');if(stop)stop.disabled=!playing;};
 const draw=()=>{
  if(!box)return;const open=q('details')?.open;
  box.innerHTML=bossPanelHtml({creature,auto,options});
  if(open){const d=q('details');if(d)d.open=true;}
  readout();
 };
 // What the GM picked for each creature, kept while the panel moves between them: back on one, its own picks again.
 // One it has not seen starts from Auto, with the last card look, camera, sound and volume carried over.
 const picked=new Map();
 const load=id=>{
  const next=host.creature(id)??null;
  if(next?.id!==creature?.id){
   if(creature?.id)picked.set(creature.id,{...options});
   const kept=next?.id?picked.get(next.id):null;
   options=kept?{...kept}:{...bossPanelDefaults(),volume:options.volume,camera:options.camera,sound:options.sound,design:options.design,card:options.card};
  }
  creature=next;tokenId=next?.id??null;auto=bossAuto(creature,host.facts?.()??{});
  if(bossMoveBlocked(options.move,auto))options.move='auto';
 };
 const done=()=>{cancel(timer);timer=null;playing=false;readout();};
 const play=async everyone=>{
  if(!creature)return;
  cancel(timer);playing=everyone?'everyone':'here';readout();const mine=timer=schedule(done,host.playFor??15000);
  // host.play may answer with how long it plays (ms): Playing for exactly that long.
  try{const ok=await host.play(tokenId,{...options,everyone});if(!ok)done();else if(typeof ok==='number'&&ok>0&&timer===mine){cancel(timer);timer=schedule(done,ok);}}
  catch(error){done();throw error;}
 };
 const onClick=event=>{
  const hit=s=>event.target?.closest?.(s);
  if(hit('[data-bp-close]')){close();return;}
  const move=hit('[data-bp-move]')?.dataset?.bpMove;if(move){if(!bossMoveBlocked(move,auto))options.move=move;draw();return;}
  const energy=hit('[data-bp-energy]')?.dataset?.bpEnergy;if(energy){options.energy=energy;draw();return;}
  if(hit('[data-bp-preview]')){void play(false).catch(e=>host.warn?.(e));return;}
  if(hit('[data-bp-play]')){void play(true).catch(e=>host.warn?.(e));return;}
  if(hit('[data-bp-stop]')){host.stop();done();}
 };
 const onChange=event=>{
  const el=event.target,field=el?.dataset?.bp;if(!field)return;
  // A box fires both input and change: one is enough.
  if((el.type==='checkbox'&&event.type==='input')||!Object.hasOwn(options,field))return;
  if(field==='volume'){options.volume=Number(el.value);const v=q('[data-bp-volume]');if(v)v.textContent=`${Math.round(options.volume*100)}%`;return;}
  options[field]=el.type==='checkbox'?el.checked===true:String(el.value??'');
  readout();
 };
 const onDrag=event=>{
  if(!event.target?.closest?.('header')||event.target.closest('button'))return;
  const view=host.document.defaultView??globalThis,r=box.getBoundingClientRect(),dx=event.clientX-r.left,dy=event.clientY-r.top;
  const move=e=>{box.style.left=`${Math.round(Math.min(Math.max(8,e.clientX-dx),Math.max(8,view.innerWidth-box.offsetWidth-8)))}px`;box.style.top=`${Math.round(Math.min(Math.max(8,e.clientY-dy),Math.max(8,view.innerHeight-40)))}px`;box.style.right=box.style.bottom='auto';};
  const up=()=>{view.removeEventListener('pointermove',move);view.removeEventListener('pointerup',up);};
  view.addEventListener('pointermove',move);view.addEventListener('pointerup',up);
 };
 function open(id){
  load(id);
  if(!box?.isConnected){
   box=host.document.createElement('div');box.className='animater animater-moments-panel animater-boss-panel';
   box.addEventListener('click',onClick);box.addEventListener('change',onChange);box.addEventListener('input',onChange);box.addEventListener('pointerdown',onDrag);
   draw();host.floated(box);
  } else draw();
  return true;
 }
 function close(){cancel(timer);timer=null;playing=false;box?.remove();box=null;host.onClose?.();}
 // Follows the token the GM selects, while open; a token that is not a creature leaves it where it was.
 // (What plays on the last one is no longer this panel's to say.)
 function follow(id){if(!box?.isConnected||id===tokenId)return false;const next=host.creature(id);if(!next)return false;cancel(timer);timer=null;playing=false;load(id);draw();return true;}
 return {open,close,follow,get isOpen(){return !!box?.isConnected;},get tokenId(){return tokenId;},get options(){return {...options};},get playing(){return playing;}};
}
