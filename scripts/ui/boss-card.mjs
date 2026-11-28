// The boss's title card, one look per design (engines/showcase/boss-entrance.mjs BOSS_CARDS), as worked out with Roi in
// tools/fx-gallery/boss-card-designs-mock.html. Pure: the HTML for the card's inside. The showcase integration puts it on
// the page, keeps the nameplate under the boss as the view moves, and takes it away.
//
// Portrait fills the middle of the screen and darkens the room; every other look leaves the boss in view.

import {BOSS_CARDS} from '../engines/showcase/boss-entrance.mjs';

const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KICKER='An ominous presence';
const isVideo=src=>/\.(webm|mp4)(?:\?|$)/i.test(src??'');
const media=(src,cls)=>isVideo(src)?`<video class="${cls}" src="${safe(src)}" muted autoplay loop playsinline></video>`:`<img class="${cls}" src="${safe(src||'icons/svg/mystery-man.svg')}" alt="">`;
const words=(title,subtitle)=>`<div class="bc-k">${KICKER}</div><div class="bc-n">${safe(title)}</div>${subtitle?`<div class="bc-s">${safe(subtitle)}</div>`:''}`;

/** The design a card is drawn in: its own, or the banner. */
export const bossCardDesign=design=>Object.hasOwn(BOSS_CARDS,design)?design:'banner';

/**
 * The card's inside, as HTML (pure). `seed` keeps the brushstroke's filter id apart from any other card on the page.
 * The plate's ring and plate are placed by the caller (data-bc-ring, data-bc-plate) at the boss on screen.
 */
export function bossCardHtml({design='banner',title='',subtitle='',img='',seed='1'}={}){
 switch(bossCardDesign(design)){
  case 'portrait':return `<div class="animater-boss-composition"><div class="animater-boss-portrait">${media(img,'bc-art')}</div><div class="animater-boss-copy"><div class="animater-boss-kicker">${KICKER}</div><div class="animater-boss-title">${safe(title)}</div><div class="animater-boss-subtitle">${safe(subtitle)}</div></div></div>`;
  case 'plate':return `<div class="bc-ring" data-bc-ring></div><div class="bc-plate" data-bc-plate>${words(title,subtitle)}</div>`;
  case 'brush':{const id=`an-bc-rough-${String(seed).replace(/[^a-zA-Z0-9_-]/g,'')}`;
   return `<div class="bc-brush"><svg viewBox="0 0 900 150" preserveAspectRatio="none" aria-hidden="true"><defs><filter id="${id}" x="-10%" y="-300%" width="120%" height="700%"><feTurbulence type="fractalNoise" baseFrequency=".035 .6" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="16"/></filter></defs>
    <path class="bc-stroke" filter="url(#${id})" d="M60 82 C 260 56, 560 104, 840 70"/><path class="bc-dry" filter="url(#${id})" d="M90 112 C 330 96, 600 120, 820 100"/></svg><div class="bc-words">${words(title,subtitle)}</div></div>`;}
  case 'crest':return `<div class="bc-crest"><div class="bc-k">${KICKER}</div><div class="bc-seal">${media(img,'bc-disc')}<svg viewBox="0 0 210 210" aria-hidden="true"><defs><path id="an-bc-top-${safe(seed)}" d="M 12 105 A 93 93 0 0 1 198 105"/><path id="an-bc-bot-${safe(seed)}" d="M 4 108 A 101 101 0 0 0 206 108"/></defs>
    <text class="bc-arc"><textPath href="#an-bc-top-${safe(seed)}" startOffset="50%" text-anchor="middle">${safe(title)}</textPath></text>${subtitle?`<text class="bc-arc bc-low"><textPath href="#an-bc-bot-${safe(seed)}" startOffset="50%" text-anchor="middle">${safe(subtitle)}</textPath></text>`:''}</svg></div></div>`;
  case 'whisper':return `<div class="bc-whisper">${words(title,subtitle)}</div>`;
  default:return `<div class="bc-banner"><div class="bc-k">${KICKER}</div><div class="bc-rule"></div><div class="bc-n">${safe(title)}</div>${subtitle?`<div class="bc-s">${safe(subtitle)}</div>`:''}</div>`;
 }
}

/** Where the nameplate's ring and plate go for a boss at screen point { x, y } with screen radius r (pure). */
export const bossPlatePlace=({x,y,r})=>({ring:{left:x,top:y,size:Math.round(r*2+40)},plate:{left:x,top:Math.round(y+r+34)}});
