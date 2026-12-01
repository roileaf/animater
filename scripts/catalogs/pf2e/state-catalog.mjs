import {catalogData,fillList} from '../shared/catalog-data.mjs';
import {moduleAuraEntries,moduleActive} from './module-auras.mjs';
import {normalize,validateRecipe,matchRecipe,resolveAsset} from '../../core/model.mjs';
import {statePresentation} from '../shared/state-presentation.mjs';
import {withCatalogFx} from '../shared/catalog-fx.mjs';
// PF2e's conditions and own effects, then the auras PF2e Workbench and patreon-v3 add (module-auras.mjs). Filled
// when the data loads (catalog-data.mjs).
const PF2E_CONDITIONS=[],PF2E_EFFECTS=[],PF2E_STATE_SOURCE={};
export {PF2E_CONDITIONS,PF2E_EFFECTS,PF2E_STATE_SOURCE};
const byId=new Map(),byUuid=new Map(); // aliases: another module's copy (module-auras.mjs)
const byCondition=new Map();
const byName=new Map();
let loaded=false;
await catalogData('pf2e','states',async()=>{
 const data=await import('../../../data/pf2e-state-catalog.mjs');
 fillList(PF2E_CONDITIONS,data.PF2E_CONDITIONS);
 fillList(PF2E_EFFECTS,data.PF2E_EFFECTS.length?[...data.PF2E_EFFECTS,...moduleAuraEntries(data.PF2E_EFFECTS)]:[]);
 Object.assign(PF2E_STATE_SOURCE,data.PF2E_STATE_SOURCE);
 const entries=[...PF2E_CONDITIONS,...PF2E_EFFECTS];
 for(const e of entries){byId.set(e.id,e);for(const uuid of [e.uuid,...(e.aliases??[])])byUuid.set(uuid,e);}
 for(const e of PF2E_CONDITIONS)byCondition.set(e.slug,e);
 for(const e of entries){const key=`${e.kind}:${normalize(e.name)}`;if(!byName.has(key))byName.set(key,[]);byName.get(key).push(e);}
 loaded=true;
});
export const catalogStateEntry=id=>byId.get(String(id).replace(/^pf2e-state-/,''))??null;
export function normalizeStateCatalogState(state={}){
 state??={};const ids=vs=>[...new Set((Array.isArray(vs)?vs:[]).filter(id=>!loaded?typeof id==="string"&&id:byId.has(id)))];
 return {enabled:state.enabled===true,scope:state.scope==='selected'?'selected':'all',selected:ids(state.selected),excluded:ids(state.excluded),customized:ids(state.customized),motion:state.motion!==false,fade:state.fade===true,turn:state.turn===true,opacity:Number.isFinite(Number(state.opacity))?Math.min(1,Math.max(.1,Number(state.opacity))):1};
}
// Reuse timers (Treat Wounds, Battle Medicine, Shield Immunity...) are bookkeeping, not magic on the creature: they
// show nothing unless the GM picked or customized one.
// Off-guard is on creatures constantly (flanked, prone, grabbed) and a look for it only clutters theirs: it shows
// nothing either, unless picked or customized.
const QUIET=new Set(['off-guard','flat-footed']);
const timerOnly=id=>byId.get(id)?.theme==='cooldown'||QUIET.has(byId.get(id)?.slug);
export function stateEntryEnabled(id,state){return state?.enabled===true&&!state.excluded?.includes(id)&&(state.selected?.includes(id)||state.customized?.includes(id)||state.scope!=='selected'&&!timerOnly(id));}
export function useStateEntry(state,id){
 state=normalizeStateCatalogState(state);if(!byId.has(id))throw Error('Choose a condition or effect first.');
 return normalizeStateCatalogState({...state,enabled:true,scope:state.enabled?state.scope:'selected',selected:state.enabled?[...state.selected,id]:[id],excluded:state.excluded.filter(v=>v!==id),customized:state.customized.filter(v=>v!==id)});
}
export function findStateEntry(item){
 if(item?.animaterAura)return byId.get(item.animaterAura.entryId)??null;
 if(!['condition','effect'].includes(item?.type))return null;
 if(item.type==='condition')return byCondition.get(item.slug??item.system?.slug??normalize(item.name).replaceAll(' ','-'))??null;
 for(const uuid of [item.uuid,item.sourceId,item._stats?.compendiumSource,item.flags?.core?.sourceId,item.original?.uuid]){const e=byUuid.get(uuid);if(e?.kind===item.type)return e;}
 const found=byName.get(`${item.type}:${normalize(item.name)}`)??[];
 // A source-less custom document must not bind to one of several native effects.
 return found.length===1?found[0]:null;
}
export function auraStateEntry(uuid){
 if(byUuid.get(uuid)?.kind==='effect')return byUuid.get(uuid);
 const match=/^Compendium\.pf2e\.([^.]+)\.Item\.(.+)$/.exec(uuid??'');
 const found=match?PF2E_EFFECTS.filter(e=>e.pack===match[1]&&e.name===match[2]):[];
 return found.length===1?found[0]:null;
}
// The element or resistance type an effect's ChoiceSet (or its origin) selected.
export function stateElement(entry,item){
 if(!entry?.elementVariants||!item)return null;
 const ref=entry.elementChoice??{},selections=item.flags?.system?.rulesSelections??{};
 const value=ref.origin?ref.origin.split('.').reduce((v,k)=>v?.[k],item.origin?.flags?.system):selections[ref.flag];
 return entry.elementVariants[value]?value:Object.values(selections).find(v=>typeof v==='string'&&entry.elementVariants[v])??null;
}
// A thin Zoning ring at the radius, like every aura design's reach (tools/pf2e-aura-designs.mjs).
const BORROWED_RING=['jb2a.zoning.outward.circle.loop.bluegreen.01.03','jb2a.zoning.outward.circle.loop.bluegreen.01.01'];
export function stateRecipe(entry,{damageType,element,catalog,auraVariant,aura=entry?.auras?.[0]??entry?.auraSources?.[0],fx=true,fxCatalog}={}){
 if(!entry)throw Error('Choose a condition or effect first.');
 const variantBase=entry.damageVariants?.[damageType]??(entry.elementVariants?.[element]?{...entry,...entry.elementVariants[element]}:entry);
 const base=aura?{...variantBase,assets:entry.auraAssets??variantBase.assets}:variantBase;
 const key=catalog?.length?resolveAsset(base,catalog):null;
 const design=key&&!base.conditionDesign?{...base,...statePresentation({assets:[key]})}:base;
 const wardTint=base.wardColor&&!(key??base.assets[0]).split('.').includes(base.wardColor)?{tintEnabled:true,colorize:true,tint:base.wardTint}:{};
 // Single-stage markers record whether the edition had to substitute a color;
 // honor it so a "green boon" or "red penalty" never renders as a stock blue ring.
 const chosenKey=key??base.assets[0],chosenEdition=Object.values(base.editions??{}).find(e=>e.key===chosenKey)??Object.values(base.editions??{})[0];
 const markerTint=!wardTint.tint&&chosenEdition?.colorSubstitution&&/^#[0-9a-f]{6}$/i.test(base.color??entry.color??'')?{tintEnabled:true,colorize:true,tint:base.color??entry.color}:{};
 const variant=entry.damageVariants?.[damageType]?damageType:null;
 const source=aura?.source,flags=source?.actor?.flags?.system??{},selections=source?.flags?.system?.rulesSelections??{};
 const choice=auraVariant??(entry.auraDesign?.choice==='thermal'?(flags.kineticist?.thermalNimbus??selections.thermalNimbus):entry.auraDesign?.choice==='tradition'?(flags.manifestWillTradition??selections.manifestWillTradition):null);
 const field=aura&&(entry.auraDesign?.variants?.[choice]??entry.auraDesign);
 const lifetime={kind:'aura',subject:'source',persist:true,duration:6000,fadeIn:400,fadeOut:400,bindAlpha:true,bindRotation:false};
 const area=aura?{auraSlug:aura.slug,auraRadius:aura.radius??5,scale:1,offsetX:0,offsetY:0,offsetUnits:'grid'}:{};
 const layers=field?.layers??base.conditionDesign?.layers;
 // An aura known only by the effect it hands out (a homebrew "Aura: Courageous Anthem" granting the spell's effect)
 // has no field of its own: it gets a ring at its radius in the effect's colour, and the effect's own look stays
 // token-sized on its owner, so the aura no longer looks just like the allies inside it.
 const borrowed=Boolean(aura)&&!field&&!entry.auraAssets&&!entry.auras&&!entry.auraSources;
 const ring=borrowed?[{stageId:'aura-field',label:'Aura field',...lifetime,...area,assets:BORROWED_RING,opacity:.6,playbackRate:.6,below:true,...(/^#[0-9a-f]{6}$/i.test(design.color??entry.color??'')?{tintEnabled:true,colorize:true,tint:design.color??entry.color}:{})}]:[];
 const spread=borrowed?{}:area;
 const own=layers?layers.map(l=>{
  const selected=catalog?.length?resolveAsset(l,catalog):null,edition=selected?Object.values(l.editions??{}).find(e=>e.key===selected):null;
  // An aura design's own layers are a small accent on the creature (no radius); its reach ring spans the radius.
  const {accent,...layer}=l;
  return {...layer,...lifetime,...(accent?{}:spread),...(edition?{tintEnabled:edition.colorSubstitution,colorize:edition.colorSubstitution}:{}),...(edition?.anchor?{customAnchor:true,anchorX:edition.anchor.x,anchorY:edition.anchor.y}:{})};
 }):[{stageId:'sustained',label:'Sustained visual',...lifetime,assets:design.assets,scale:design.scale??entry.scale,opacity:design.opacity??entry.opacity,below:design.below??entry.below,offsetX:design.offsetX??entry.offsetX,offsetY:design.offsetY??entry.offsetY,offsetUnits:design.offsetUnits??entry.offsetUnits,...spread,...(aura&&!borrowed?{below:true}:{}),...markerTint,...wardTint}];
 const stages=own;
 const built=withCatalogFx(validateRecipe({id:`${entry.systemId??'pf2e'}-state-${entry.id}${variant?`-${variant}`:''}`,name:variant?`${entry.name} (${variant[0].toUpperCase()+variant.slice(1)})`:entry.name,description:field?.rationale??design.rationale??entry.rationale,category:entry.group,color:design.color??entry.color,trigger:'effect',itemUuid:entry.uuid,match:entry.name,lifecycle:'document',stateEntry:entry.id,...(variant?{stateDamageType:variant}:{}),stages}),entry,{damageType,fx,fxCatalog});
 // The ring goes on after any reviewed design, which replaces the stages it is given.
 // It takes the colour of the design's first tinted layer (the anthem's warm gold), else the entry's.
 const hue=built.stages.find(s=>s.tintEnabled&&/^#[0-9a-f]{6}$/i.test(s.tint??''))?.tint;
 return ring.length?validateRecipe({...built,stages:[...ring.map(s=>hue?{...s,tintEnabled:true,colorize:true,tint:hue}:s),...built.stages]}):built;
}
export function resolveStateRecipe(item,state,saved=[],catalog,{customEnabled=true}={}){
 const entry=findStateEntry(item);
 const own=saved.filter(r=>r.lifecycle==='document'&&(!r.stateDamageType||r.stateDamageType===item.system?.persistent?.damageType)).sort((a,b)=>Number(Boolean(b.stateDamageType))-Number(Boolean(a.stateDamageType)));
 const custom=(entry?own.find(r=>r.stateEntry===entry.id):null)??matchRecipe(own,{type:'effect',item});
 // Your own recipe plays whenever it is enabled and custom recipes play, catalog on or off,
 // unless you explicitly picked the catalog's version of this entry.
 const handmade=Boolean(custom?.enabled&&customEnabled&&!(entry&&state?.enabled&&state.selected?.includes(entry.id)&&!state.customized?.includes(entry.id)));
 if(!handmade&&entry&&!stateEntryEnabled(entry.id,state))return null;
 if(!handmade&&!entry&&state?.enabled!==true)return null;
 const aura=item.animaterAura??null;
 if(!handmade&&entry&&state.selected?.includes(entry.id)&&!state.customized?.includes(entry.id))return stateRecipe(entry,{damageType:item.system?.persistent?.damageType,element:stateElement(entry,item),catalog,aura});
 if(custom&&!custom.enabled)return null;
 // A customized aura keeps its own split: its reach stages take the aura's live radius, its accents stay on the
 // creature. Spread over every stage, the accent (a kinetic gate's sign) grew to the whole reach and, as the first
 // stage with a radius, stood in for the reach, so its JB2A footage played whatever the Aura style. A recipe made by
 // hand with no reach of its own still spans the radius with every stage.
 const reaches=custom?.stages.some(s=>s.auraRadius>0);
 if(custom)return validateRecipe({...custom,stages:custom.stages.map(s=>{
  const {auraRadius,auraSlug,...stage}=s;
  return aura&&(!reaches||auraRadius>0)?{...stage,auraRadius:aura.radius,auraSlug:aura.slug}:stage;
 })});
 return entry?stateRecipe(entry,{damageType:item.system?.persistent?.damageType,element:stateElement(entry,item),catalog,aura}):null;
}
export function filterStateCatalog(kind,{search='',group='all',theme='all',quality='all'}={}){
 const query=normalize(search);return (kind==='condition'?PF2E_CONDITIONS:PF2E_EFFECTS).filter(e=>moduleActive(e)&&(group==='all'||e.group===group)&&(theme==='all'||e.theme===theme)&&(quality==='all'||e.quality===quality)&&(!query||normalize(`${e.name} ${e.slug} ${e.group} ${e.theme}`).includes(query)));
}
