import { qualityBadgeHTML, plugModeHTML, leftOutOnly, showingLeftOut, qualityLabel, catalogStatusHTML, previewRowHTML, entryDetailsHTML, stageListHTML } from "../catalogs/shared/catalog-terms.mjs";
import { lastingChoiceHTML, lastingChange, nextLastingChange } from "../catalogs/shared/lasting-choice.mjs";
import { conditionLookSwitchHTML } from "../catalogs/shared/condition-look-choice.mjs";
import { cardToggleHTML, cardSlotClass } from "../catalogs/shared/catalog-details.mjs";
import {DND5E_SOURCE,dndEntries,dndEntry,dndRecipe,filterDndEntries,normalizeDndCatalogState,dndEntryEnabled,useDndEntry,dndBookLabel,dndDisplayName} from '../catalogs/dnd5e/dnd5e-catalog.mjs';
import {recipeDuration} from '../engines/playback/choreography.mjs';
import {sampleRecipe} from '../engines/playback/composition.mjs';
import {EVENTS} from '../core/model.mjs';
import {motionSyncNoticeHTML} from './spell-catalog-ui.mjs';
const kinds={spells:'spell',feats:'feat',actions:'action',features:'feature',weapons:'weapon',items:'item',conditions:'condition',effects:'effect'};
const labels={spell:'spells',feat:'active features',action:'actions',feature:'class and ancestry features',weapon:'weapons',item:'activated items',condition:'conditions',effect:'persistent effects'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=(values,current)=>values.map(([value,label])=>`<option value="${esc(value)}" ${String(value)===String(current)?'selected':''}>${esc(label)}</option>`).join('');
export class DndCatalogWorkspace {
 constructor(workspace,profile={}){this.w=workspace;this.api={systemId:"dnd5e",label:"D&D 5e",source:DND5E_SOURCE,entries:dndEntries,entry:dndEntry,recipe:dndRecipe,filter:filterDndEntries,normalize:normalizeDndCatalogState,enabled:dndEntryEnabled,use:useDndEntry,stateKey:"dndCatalogState",setStateKey:"setDndCatalogState",...profile};this.filters={};this.selected={};this.variants={};this.pages={};}
 get kind(){return (this.api.kinds??kinds)[this.w.page];}
 label(kind){return (this.api.labels??labels)[kind];}
 // A profile with its own levels (Daggerheart cards 1-10) replaces the spell level/rank filter.
 levelFilterHTML(kind,filter){
  if(this.api.levels)return kind===this.api.levelKind?`<label>${esc(this.api.levelLabel)}<select data-dnd-filter="level" aria-label="${esc(this.api.label)} ${esc(this.api.levelLabel.toLowerCase())}">${opts([['all','All levels'],...this.api.levels.map(n=>[n,`${this.api.levelLabel} ${n}`])],filter.level)}</select></label>`:'';
  return kind==='spell'?`<label>Spell ${this.api.systemId==='sf2e'?'rank':'level'}<select data-dnd-filter="level" aria-label="${esc(this.api.label)} spell level">${opts([['all','All levels'],[0,'Cantrip'],...Array.from({length:this.api.systemId==='sf2e'?10:9},(_,i)=>i+1).map(n=>[n,`${this.api.systemId==='sf2e'?'Rank':'Level'} ${n}`])],filter.level)}</select></label>`:'';
 }
 themeLabel(kind){return this.api.themeLabel?.(kind)??'Animation family';}
 // Filter chips over the family filter (Daggerheart domains), when the profile has them.
 chipsHTML(kind,filter){
  const chips=this.api.chips?.(kind);if(!chips?.length)return '';
  return `<div class="an-chips" role="group" aria-label="${esc(this.api.label)} ${esc(this.themeLabel(kind).toLowerCase())}">${[['all','All'],...chips].map(([value,label])=>`<button class="${String(filter.theme)===String(value)?'is-active':''}" data-action="dnd-chip" data-value="${esc(value)}" aria-pressed="${String(filter.theme)===String(value)}">${esc(label)}</button>`).join('')}</div>`;
 }
 isCatalogPage(){return Boolean(this.kind);}
 state(kind=this.kind){return this.api.normalize(this.w.host[this.api.stateKey]?.(kind));}
 matches(){const kind=this.kind;this.filters[kind]??={search:'',edition:'all',level:'all',theme:'all'};return leftOutOnly(this.w,this.state(),this.api.filter(kind,this.filters[kind]));}
 entry(){const matches=this.matches();if(!matches.some(e=>e.id===this.selected[this.kind]))this.selected[this.kind]=(matches.find(e=>e.name==='Fireball'&&e.edition==='2024')??matches[0])?.id;return this.api.entry(this.selected[this.kind]);}
 variant(){const entry=this.entry();return entry?.variants.find(v=>v.id===this.variants[entry.id])??entry?.variants[0];}
 recipe(){const entry=this.entry(),state=this.state();return entry&&this.api.recipe(entry,this.variant()?.id,{motion:state.motion,sounds:state.sound?this.w.host.soundCatalog?.():null,soundVolume:state.soundVolume});}
 html(){
  const w=this.w,kind=this.kind,env=w.host.environment(),matches=this.matches(),entry=this.entry(),state=this.state(),filter=this.filters[kind];
  const pageCount=Math.max(1,Math.ceil(matches.length/36)),page=Math.min(this.pages[kind]??0,pageCount-1);this.pages[kind]=page;
  const persistent=['condition','effect'].includes(kind),canUse=!env.demo&&env.ready&&(env.systemId===this.api.systemId||this.api.borrowed===true);
  return `<section class="an-work an-spell-work"><div class="an-library an-spell-library"><div class="an-catalog-intro"><div class="an-eyebrow">${esc(this.api.label.toUpperCase())} · NATIVE CATALOG</div><h2>${this.api.entries(kind).length.toLocaleString()} ${kind==='feat'&&this.api.systemId==='sf2e'?'active feats':this.label(kind)}</h2><p>Choose a native activity, preview its full animation, then Use animation or Customize. ${this.api.intro??(this.api.systemId==='sf2e'?'Native Starfinder content; passive feats excluded.':'Public SRD 2014 and 2024 content; passive features excluded.')}</p></div>
   <div class="an-search"><span>⌕</span><input data-dnd-filter="search" data-search="dnd" aria-label="Search ${esc(this.api.label)} ${this.label(kind)}" placeholder="Search names, descriptions…" value="${esc(filter.search)}"></div>
   <div class="an-spell-filters">${this.api.systemId==='dnd5e'?`<label>Rules edition<select data-dnd-filter="edition" aria-label="D&D rules edition">${opts([['all','2014 + 2024'],['2024','2024'],['2014','2014']],filter.edition)}</select></label>`:''}${this.levelFilterHTML(kind,filter)}${this.api.chips?.(kind)?.length?'':`<label>${esc(this.themeLabel(kind))}<select data-dnd-filter="theme" aria-label="${esc(this.api.label)} ${esc(this.themeLabel(kind).toLowerCase())}">${opts([['all','All families'],...[...new Set(this.api.entries(kind).map(e=>e.theme))].sort().map(t=>[t,t])],filter.theme)}</select></label>`}</div>${this.chipsHTML(kind,filter)}
   <div class="an-catalog-controls"><div class="an-catalog-automation" data-catalog-automation="plug"><div><b>Plug & play</b><small>${persistent?'Attached visuals follow enabled native effects until removed or suppressed.':'Native activities select the correct animation; no saved recipe slot needed.'}</small></div><button data-action="dnd-auto" class="${state.enabled&&state.scope==='all'?'an-quiet':'an-primary'}" ${!canUse?'disabled':''}>${state.enabled&&state.scope==='all'?'Pause catalog':'Use entire catalog'}</button></div>
   ${persistent?`<div class="an-catalog-automation" data-catalog-automation="motion"><div><b>Token motion</b><small>The creature reacts: trembles, sways, lies down. Only its picture moves, never the token.</small></div><button role="switch" aria-label="${esc(this.api.label)} catalog token motion" aria-checked="${state.motion}" class="${state.motion ? "an-primary" : "an-quiet"}" data-action="dnd-motion">${state.motion?'On':'Effects only'}</button></div>${kind==='condition'?conditionLookSwitchHTML(w.host.catalogFxSettings?.()?.looks,{label:this.api.label,disabled:!canUse||w.host.isGM?.()===false}):''}${persistent?lastingChoiceHTML(state,'dnd-fade',{label:`${this.api.label} ${kind} catalog lasting animation`,deviceMode:w.host.lastingMode?.()}):''}<label class="an-hint">Visibility <span>${Math.round(state.opacity*100)}%</span><input type="range" min="10" max="100" step="5" value="${state.opacity*100}" data-dnd-option="opacity" aria-label="${esc(this.api.label)} persistent opacity"></label>`:`<div class="an-catalog-automation" data-catalog-automation="motion"><div><b>Token motion</b><small>Cosmetic motion; original positions return.</small></div><button role="switch" aria-label="${esc(this.api.label)} catalog token motion" aria-checked="${state.motion}" class="${state.motion ? "an-primary" : "an-quiet"}" data-action="dnd-motion">${state.motion?'On':'Off'}</button></div><div class="an-catalog-automation an-sound-settings" data-catalog-automation="sound"><div><b>Sounds</b><small>${esc(w.host.soundCatalog?.()?.packs?.map(p=>p.title).join(' · ')||'Matching optional audio packs unavailable.')}</small></div><button role="switch" aria-label="${esc(this.api.label)} catalog sounds" aria-checked="${state.sound}" class="${state.sound ? "an-primary" : "an-quiet"}" data-action="dnd-sound">${state.sound?'On':'Off'}</button><label>Volume <span>${Math.round(state.soundVolume*100)}%</span><input type="range" min="0" max="100" step="5" value="${state.soundVolume*100}" data-dnd-option="soundVolume" ${!state.sound ? "disabled" : ""} aria-label="${esc(this.api.label)} catalog sound volume"></label></div>`}
   </div><div class="an-section-title"><span>${matches.length.toLocaleString()} results</span>${plugModeHTML(state,this.api.entries(kind).length,showingLeftOut(w,state))}<button class="an-text-button" data-action="dnd-reset">Reset filters</button></div><div class="an-spell-grid">${matches.slice(page*36,page*36+36).map(e=>`<div class="an-card-slot${cardSlotClass(state, e.id)}"><button class="an-spell-card ${entry?.id===e.id?'is-selected':''}" data-action="dnd-select" data-id="${esc(e.id)}" role="radio" aria-checked="${entry?.id===e.id}">${e.img?`<img src="${esc(w.host.imageURL?.(e.img)??e.img)}" alt="" loading="lazy">`:''}<div><b>${esc(dndDisplayName(e))}</b><small>${esc(e.edition)}${e.requires?` · ${esc(dndBookLabel(e.requires))}`:""} · ${kind===(this.api.levelKind??'spell')?e.level===0?'Cantrip':`${this.api.levelLabel??(this.api.systemId==='sf2e'?'Rank':'Level')} ${e.level}`:esc(e.group)} · ${e.variants.length} ${e.variants.length===1?'activity':'activities'}</small>${qualityBadgeHTML(e.quality)}</div></button>${cardToggleHTML(state, "dnd-exclude", "dnd-include", e)}</div>`).join('')}</div>${!matches.length?'<div class="an-empty">No matching native entries. Reset filters.</div>':''}<div class="an-catalog-pagination"><button data-action="dnd-page" data-index="${page-1}" ${page===0?'disabled':''}>← Previous</button><span>Page ${page+1} of ${pageCount}</span><button data-action="dnd-page" data-index="${page+1}" ${page+1===pageCount?'disabled':''}>Next →</button></div><p class="an-hint">${esc(this.api.label)} ${esc(this.api.source.version)} · ${this.api.hint??(this.api.systemId==='sf2e'?'Native system compendiums.':'Public SRD catalog. Other owned content can use custom recipes.')} Shared artwork and symbolic substitutions remain labeled.</p></div><aside class="an-inspector an-spell-inspector">${entry?this.detail(entry,canUse):'<div class="an-empty">Choose a catalog entry.</div>'}</aside></section>`;
 }
 detail(entry,canUse){
  const w=this.w,env=w.host.environment(),variant=this.variant(),recipe=this.recipe(),state=this.state(),duration=recipeDuration(recipe),using=this.api.enabled(entry.id,state),persistent=recipe.lifecycle==='document',automatic=recipe.trigger!=='manual'&&!recipe.playbackRoles;
  const saved=w.host.recipes().find(r=>r.catalogEntry===entry.id&&r.id===recipe.id),sounds=recipe.stages.filter(s=>s.kind==='sound');
  // An entry a setting governs (Daggerheart's defeated set: the Defeated look) offers no Use, Customize or Exclude.
  const governed=this.api.governedBy?.(entry);
  return `<div class="an-eyebrow">${esc(this.api.label.toUpperCase())} · ${esc(qualityLabel(entry.quality).toUpperCase())}</div><div class="an-spell-detail-title">${entry.img?`<img src="${esc(w.host.imageURL?.(entry.img)??entry.img)}" alt="">`:''}<div><h2><button class="an-catalog-name" data-action="dnd-details" data-id="${esc(entry.id)}" ${env.demo||!entry.uuid?'disabled':''} aria-label="Open ${esc(dndDisplayName(entry))} details">${esc(dndDisplayName(entry))}</button></h2><small>${esc(entry.edition)} · ${esc(entry.group)}</small></div></div>
   ${entry.variants.length>1?`<label>Native activity / usage<select data-dnd-variant aria-label="${esc(this.api.label)} native activity">${opts(entry.variants.map(v=>[v.id,v.label]),variant.id)}</select></label>`:`<p class="an-catalog-direction">${esc(variant.label)}</p>`}
   ${motionSyncNoticeHTML(env,recipe)}<div class="an-preview an-full-preview" style="--effect:${recipe.color}">${w.recipePreviewHTML(recipe)}</div>${previewRowHTML({duration,canvasDisabled:!canUse,label:persistent?'▶ Preview loop':'▶ Preview',progressLabel:'Recipe playback progress'})}
   ${recipe.playbackRoles?.reason?`<p class="an-hint">${esc(recipe.playbackRoles.reason)}</p>`:''}${this.statusHTML({entry,recipe,state,using,persistent,automatic,saved,governed,canUse})}
   ${entryDetailsHTML([
    !persistent&&sounds.length?`<div class="an-entry-source"><b>Sound design · ${sounds.length} synchronized cue${sounds.length===1?'':'s'}</b>${sounds.map(s=>`<div class="an-sound-cue"><b>${esc(s.label)}</b><audio controls preload="none" src="${esc(w.host.mediaURL?.(s.soundFile)??s.soundFile)}" aria-label="${esc(s.label)} audio preview" data-cue-volume="${s.volume}"></audio></div>`).join('')}</div>`:'',
    stageListHTML(sampleRecipe(recipe).stages),
    `<div class="an-entry-source"><b>Media &amp; source</b>${recipe.stages.filter(s=>s.assets.length||s.fxPreset||s.fxType).map(s=>`<p class="an-hint">${esc(s.label)}<br>${esc(s.assets.join(' → ')||s.fxPreset||s.fxType)}</p>`).join('')}<a href="${esc(entry.sourceURL)}" target="_blank" rel="noopener noreferrer">Native ${esc(this.api.label)} source ↗</a></div>`,
   ])}`;
 }
 // Whether this entry plays, and the buttons that change that.
 statusHTML({entry,recipe,state,using,persistent,automatic,saved,governed,canUse}){
  if(governed)return catalogStatusHTML({tone:'manual',title:'Set by a module setting',text:governed});
  const all=state.enabled&&state.scope==='all',excluded=state.excluded.includes(entry.id);
  const when=persistent?'Shows while the native effect or condition is active.':`On: ${EVENTS[recipe.trigger]??recipe.trigger}`;
  const customize={label:saved?'Edit customization':'Customize',action:'dnd-copy'};
  const leave={label:excluded?'Put back in Plug & play':'Leave out of Plug & play',action:'dnd-exclude',disabled:!canUse};
  if(!automatic)return catalogStatusHTML({tone:'manual',title:'Plays on demand',text:'Play it with your selected tokens.',buttons:[{label:'Play animation',action:'play',primary:true,disabled:!canUse},customize]});
  if(using)return catalogStatusHTML({tone:'on',title:persistent?'Animates while it is active':'Plays automatically',text:when,buttons:[customize,all?leave:null]});
  // Left out, the catalog's animation is silent; the GM's customized version still plays (the catalogs' resolvers).
  if(all&&excluded&&saved&&!persistent&&state.customized.includes(entry.id))return catalogStatusHTML({tone:'custom',title:saved.enabled===false?'Your version is paused':'Your version plays',text:'The catalog animation is left out of Plug & play; yours plays instead.',buttons:[{...customize,primary:true},leave]});
  if(all&&excluded)return catalogStatusHTML({tone:'off',title:'Left out of Plug & play',text:when,buttons:[{...leave,primary:true},customize]});
  return catalogStatusHTML({tone:'off',title:'Not playing automatically',text:when,buttons:[{label:'Use animation',action:'dnd-use',primary:true,disabled:!canUse},customize]});
 }
 input(target){if(!target.dataset.dndFilter)return false;this.matches();this.filters[this.kind][target.dataset.dndFilter]=target.value;this.pages[this.kind]=0;this.w.render();return true;}
 async change(target){
  if(target.hasAttribute('data-dnd-variant')){const entry=this.entry();this.variants[entry.id]=target.value;this.w.stageIndex=0;this.w.render();return true;}
  if(target.dataset.dndOption){await this.w.host[this.api.setStateKey]?.(this.kind,{[target.dataset.dndOption]:Number(target.value)/100});this.w.render();return true;}
  return this.input(target);
 }
 async action(action,button){
  if(!action.startsWith('dnd-')&&!(action==='enable-state-custom'&&this.w.recipe()?.systemId===this.api.systemId))return false;
  const w=this.w,env=w.host.environment(),custom=action==='enable-state-custom',entry=custom?this.api.entry(w.recipe()?.catalogEntry):['dnd-exclude','dnd-include'].includes(action)&&button.dataset.id?this.api.entry(button.dataset.id):this.entry(),kind=entry?.kind??this.kind,state=this.state(kind);
  if(action==='dnd-select'){if(this.selected[kind]===button.dataset.id)return true;this.selected[kind]=button.dataset.id;w.stageIndex=0;}
  else if(action==='dnd-page')this.pages[kind]=Math.max(0,Number(button.dataset.index));
  else if(action==='dnd-reset'){this.filters[kind]={search:'',edition:'all',level:'all',theme:'all'};this.pages[kind]=0;}
  else if(action==='dnd-chip'){this.matches();this.filters[kind]={...this.filters[kind],theme:button.dataset.value??'all'};this.pages[kind]=0;}
  else if(action==='dnd-details'){if(env.demo)throw Error('Native details open inside Foundry.');const document=await w.host.resolveItem(entry.uuid);if(!document?.sheet)throw Error(`Native ${this.api.label} entry unavailable. Check its compendium.`);await document.sheet.render({force:true});return true;}
  else if(action==='dnd-copy'){
   const recipe=this.recipe(),saved=w.host.recipes().find(r=>r.id===recipe.id);
   if(!saved)await w.host.save([...w.host.recipes(),recipe]);
   // Customizing means using your version: the catalog turns on for this entry and plays your saved recipe.
   const use=this.api.use(state,entry.id);
   await w.host[this.api.setStateKey](kind,{...use,customized:[...new Set([...state.customized,entry.id])],selected:use.selected.filter(id=>id!==entry.id)});
   w.selected=saved?.id??recipe.id;w.page='recipes';w.studio=true;w.studioTime=0;w.search='';w.category='All';w.stageIndex=0;w.message='Your version now plays instead of the catalog one. Edit and save to change it.';
  }else{
   if(!['dnd-motion','dnd-sound','dnd-fade'].includes(action)&&(env.demo||(env.systemId!==this.api.systemId&&this.api.borrowed!==true)||!env.ready))throw Error(`Configure ${this.api.label} catalog playback inside its world with Sequencer and JB2A.`);
   let change=action==='dnd-auto'?{enabled:!(state.enabled&&state.scope==='all'),scope:'all',independent:true,preferCatalog:true}:action==='dnd-motion'?{motion:!state.motion}:action==='dnd-fade'?(lastingChange(button.dataset.choice)??nextLastingChange(state)):action==='dnd-sound'?{sound:!state.sound}:action==='dnd-include'&&state.enabled&&state.selected.includes(entry.id)?{selected:state.selected.filter(id=>id!==entry.id)}:action==='dnd-exclude'?{excluded:state.excluded.includes(entry.id)?state.excluded.filter(id=>id!==entry.id):[...state.excluded,entry.id]}:this.api.use(state,entry.id);
   if(custom){if(w.dirty.has(w.recipe().id))throw Error('Save your customization first.');change={...change,selected:change.selected.filter(id=>id!==entry.id),customized:[...new Set([...state.customized,entry.id])]};}
   await w.host[this.api.setStateKey](kind,change);w.message=`${this.api.label} catalog settings updated.`;
  }
  w.render();return true;
 }
}
