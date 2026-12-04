// The cutscene editor's panels as pure HTML builders: top bar, left library, right inspector, bottom timeline. Strings in,
// strings out: no Foundry globals and no DOM, so every panel is testable under plain node. The window shell (Task 5)
// renders these and wires the clicks and drags through the data-* vocabulary written down here.
//
// Every user-provided string goes through esc(). Numbers are formatted here, never interpolated raw.
//
// ---------------------------------------------------------------------------------------------------------------------
// WIRING VOCABULARY
//
// Clicks: any element with data-act="<name>" (optional data-val="<value>"). Fields: data-field="<name>", read on
// input (ranges, text) or change (selects, checkboxes, numbers). Drags: data-drag="<payload>" on library items, set on
// the dataTransfer as text/plain.
//
// ---- data-act: top bar -----------------------------------------------------------------------------------------------
//   cut-new         create a new cutscene and switch to it
//   cut-rename      rename the current cutscene (prompt for the name)
//   cut-delete      delete the current cutscene (confirm first)
//   play            toggle play / pause (disabled while held; from the end, restart at 0)
//   continue        release a held wait and carry on playing
//   follow          director view only, shown when not following: follow the camera again
//   undo / redo     step through the edit history
//   stop            stop playing and put the playhead back at 0 (Home does the same)
//   view            data-val "dir" | "pl": switch Director view / Player view
//   present         play the cutscene to the players
//   close           close the editor and put the table back to normal
//   data-field "cut"      <select> of cutscenes (value = cutscene id): switch to it
//   data-field "keepEnd"  checkbox "Tokens stay where it ends" (cs.keepEnd)
//
// ---- data-act: library -----------------------------------------------------------------------------------------------
//   lib-tab         data-val "fx" | "text" | "img" | "sound" | "frag" (the World tab)
//   sun-add         data-val hour: a sun key at that hour at the playhead
//   lib-src         data-val "own" | "jb2a": the Animater | JB2A switch (not rendered when lib.jb2a is null)
//   lib-cat         data-val category name (Animater groups, JB2A quick categories); "All" clears it
//   jb-open         data-val JB2A entry key: open it to list its looks (clicking a grid card; the card is draggable too)
//   jb-back         close the open JB2A entry
//   jb-more         show more JB2A cards (raise lib.shown)
//   pick-image      open Foundry's FilePicker for an image or video
//   pick-sound      open the file picker / playlists for a sound
//   sound-preview   data-val sound file: audition it; again (■) stops it
//   data-field "lib-q"    search box text (effects and sounds; cleared when the tab changes); data-field "lib-cat": JB2A "every folder" <select>
//
// ---- data-drag payloads (library items) ----------------------------------------------------------------------------
//   fx:<recipeId>                       an Animater effect recipe
//   jb2a|<entryKey>|<file>              one look of a JB2A entry (a pipe-separated triple)
//   text:<title|speech|hand|rune>       a words style
//   img:<file>                          a picture or video
//   sound:<file>                        a sound
//   frag:<pattern>                      pieces: a token broken apart with that cut (only lands on a token)
//   world:prop / world:light            break the prop / change the light it is dropped on
//   world:sun:<hour>                    a sun key at that hour (dropped on the timeline: at that time)
//   wx:<weatherId>                      a weather clip
//
// ---- data-act: inspector ---------------------------------------------------------------------------------------------
//   cam-mode        data-val "cut" | "glide": how the selected camera key is reached
//   cam-zoom        data-val factor: multiply the key's scale by it (1.25 zooms in, 0.8 out)
//   cam-frame       data-val token id: frame the key on that token (centre on it at the key's time)
//   key-delete      remove the selected camera or token key (the key's own data-key / sel says which)
//   tok-vis         data-val "1" | "0": make the selected token key Visible / Hidden
//   tok-appear      add a visible key for the selected token at the playhead
//   tok-vanish      add a hidden key for the selected token at the playhead
//   tok-fx          data-val token id: switch the library to Effects, hint to drop one on that token
//   tok-frag        switch the library to Pieces, hint to drop a cut on the token
//   text-color      data-val "#rrggbb": set the words colour
//   text-anim       data-val "fade" | "type" | "pop"
//   fx-loop         data-val "1" | "0": JB2A / file effect loops or plays once
//   fx-other        switch the library to JB2A (to drop another effect in)
//   clip-dup        duplicate the selected clip right after itself
//   clip-delete     delete the selected clip
//   frag-reseed     pieces: cut them a new way (a new seed)
//   prop-tile / prop-damage fields  a prop clip's tile (select, tile id) and damage (select)
//   frag-* fields   pieces: frag-on (select, token id), frag-pattern / frag-behavior / frag-tint (selects),
//                   frag-pieces / frag-spread / frag-spin / frag-fall / frag-angle (ranges)
//   data-field names, all on the selected clip unless noted:
//     glide (camera key, seconds)      text (textarea)       font (select)         size (range)
//     who (select, token id or "")     fx-scale (range)      fx-recipe (select)    jb-look (select, a file)
//     img-scale (range)                volume (range 0..1)   fadeOut (number, seconds)
//     t, d (number inputs, seconds: the clip's start and length)
//
// ---- data-act: timeline ----------------------------------------------------------------------------------------------
//   wait-add        add a wait at the playhead
//   split           cut the selected clip at the playhead
//   delete-selection  delete whatever is selected
//   data-field "pps"  zoom slider, pixels per second (40..160)
//   Pointer targets (read by the shell from the DOM, not data-act):
//     .lane[data-row]         "ruler" | "cam" | "tok:<tokenId>" | "text" | "fx" | "img" | "sound" | "frag": click to scrub
//     .clip[data-clip]        drag to move; its .eg[data-edge="l"|"r"] ends drag to change the length
//     .key[data-key]          "cam:<keyId>" or "tok:<tokenId>:<keyId>": click selects, drag moves along the row
//     .wait[data-wait]        a pause marker on the ruler (value = its time): drag to move, click + Delete or double-click to remove
//   Time maps to pixels as X(t) = 10 + t * pps, inside the lanes column.
//
// ---- state `s` ---------------------------------------------------------------------------------------------------
//   missing    Set of clip ids whose file can't be found: shown with a warning icon and the `missing` class
//   lib.jb2a   null when no JB2A is installed; else entries {key,name,cat,files:[{file,label}],rep}. A look's `file`
//              is also its thumbnail's video address (data-vsrc); the shell loads it and plays it only while visible.
//   tokens     {tokenId:{name,img,gone}}: an id with no entry, or gone:true, is labelled "(gone)"
// ---------------------------------------------------------------------------------------------------------------------

import { FRAGMENT_PATTERNS, FRAGMENT_COUNTS, FRAGMENT_TINTS } from '../engines/fragments/fragments.mjs';
import { fragmentsPreviewSVG } from './fragments-ui.mjs';
import { FRAG_BEHAVIORS, FRAG_OVERLAYS, finisherPieces, PROP_DAMAGE, FIN_GROUPS, finisherInfo } from '../engines/cutscene/cutscene-model.mjs';
import { WEATHERS } from '../engines/motion/sky-weather.mjs';
import { CUT_TOURS } from './cutscene-tour.mjs';
import { WIND_FROM } from '../engines/motion/sky-light.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (m) => ESC[m]);

const f1 = (n) => (Number.isFinite(+n) ? +n : 0).toFixed(1);
const base = (p) => String(p ?? '').split(/[\\/]/).pop();
const isVideo = (p) => /\.(mp4|webm|m4v|ogv)$/i.test(String(p ?? ''));
const byT = (list) => [...(list ?? [])].sort((a, b) => a.t - b.t);

// ---- CSS: ported from the approved mock, all scoped under the root class ----
export const EDITOR_CSS = `
.anim-cut-editor{--bg:#15161a;--panel:#1d1f25;--panel2:#24262d;--line:#33363f;--text:#e7e3da;--dim:#9a968c;--gold:#e0b25b;--cam:#ff6a3d;--tok:#7fb0ff;--txt:#f0d27a;--fx:#c58cff;--img:#6fd3a8;--snd:#7fd1e8;--frag:#ff9a6a;--prop:#d4a373;--light:#ffe066;--sun:#ffb347;--wx:#8fb8de;--fin:#e07a5f;--wait:#ff4d6d;position:fixed;inset:0;z-index:60;display:grid;grid-template-columns:250px 1fr 250px;grid-template-rows:44px 1fr 300px;pointer-events:none;color:var(--text);font:13px/1.35 "Segoe UI",system-ui,sans-serif;user-select:none}
.anim-cut-editor *{box-sizing:border-box}
.anim-cut-editor .ce-top,.anim-cut-editor .ce-lib,.anim-cut-editor .ce-insp,.anim-cut-editor .ce-tl{pointer-events:auto}
.anim-cut-editor .ce-mid{pointer-events:none;background:transparent}
.anim-cut-editor button{font:inherit;color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:5px;padding:4px 10px;cursor:pointer;line-height:normal;height:auto}
.anim-cut-editor button:hover{border-color:#555a66}
.anim-cut-editor button:disabled{opacity:.4;cursor:default}
.anim-cut-editor button.on{background:#3a2f1c;border-color:var(--gold);color:var(--gold)}
.anim-cut-editor button.primary{background:#5a3f16;border-color:var(--gold)}
.anim-cut-editor input,.anim-cut-editor select,.anim-cut-editor textarea{font:inherit;color:var(--text);background:#121317;border:1px solid var(--line);border-radius:4px;padding:3px 6px;user-select:text}
.anim-cut-editor .ce-top{grid-column:1/4;display:flex;align-items:center;gap:8px;padding:0 12px;border-bottom:1px solid var(--line);background:var(--panel);min-width:0;overflow:hidden}
.anim-cut-editor .ce-top>*{flex:none;white-space:nowrap}
.anim-cut-editor .ce-top select{max-width:180px;min-width:0;flex:0 1 auto;text-overflow:ellipsis}
.anim-cut-editor .ce-top .title{font-weight:600;margin-right:2px}
.anim-cut-editor .ce-top .time{font-variant-numeric:tabular-nums;color:var(--dim);min-width:96px}
.anim-cut-editor .ce-top .sp{flex:1 1 0;min-width:0}
.anim-cut-editor .ce-top .keep{display:inline-flex;align-items:center;gap:5px;color:var(--dim);cursor:pointer}
.anim-cut-editor .ce-top .tourmenu{position:fixed;top:46px;right:12px;z-index:5;display:flex;flex-direction:column;gap:2px;padding:4px;background:var(--panel);border:1px solid var(--gold);border-radius:6px;box-shadow:0 6px 18px #000a;white-space:normal}
.anim-cut-editor .ce-top .tourmenu button{display:flex;flex-direction:column;align-items:flex-start;text-align:left;width:260px;border:0;background:transparent;padding:6px 8px}
.anim-cut-editor .ce-top .tourmenu button:hover{background:#3a2f1c}
.anim-cut-editor .ce-top .tourmenu small{color:var(--dim);font-size:11px}
.anim-cut-editor .ce-top .held{background:#000c;padding:4px 8px;border-radius:5px;color:var(--wait)}
.anim-cut-editor .ce-top .seg button{white-space:nowrap}
.anim-cut-editor .ce-top .ico{display:none}
@media (max-width:1400px){.anim-cut-editor .ce-top .lbl{display:none}.anim-cut-editor .ce-top .ico{display:inline}.anim-cut-editor .ce-top .seg button{padding:4px 8px}}
.anim-cut-editor .seg{display:inline-flex;border:1px solid var(--line);border-radius:5px;overflow:hidden}
.anim-cut-editor .seg button{border:0;border-radius:0;background:transparent}
.anim-cut-editor .seg button.on{background:#3a2f1c}
.anim-cut-editor .ce-lib{background:var(--panel);border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.anim-cut-editor .ce-lib .tabs{display:flex;border-bottom:1px solid var(--line)}
.anim-cut-editor .ce-lib .tabs button{flex:1;min-width:0;border:0;border-radius:0;background:transparent;padding:5px 0;color:var(--dim);font-size:11px;display:flex;flex-direction:column;align-items:center;gap:1px}
.anim-cut-editor .ce-lib .tabs button b{font-size:14px;font-weight:400;line-height:1.1}
.anim-cut-editor .ce-lib .tabs button.on{color:var(--gold);box-shadow:inset 0 -2px var(--gold)}
.anim-cut-editor .ce-lib .body{padding:8px;overflow:auto;flex:1}
.anim-cut-editor .ce-lib input.search{width:100%;margin-bottom:6px}
.anim-cut-editor .cats{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}
.anim-cut-editor .cats span{font-size:11px;padding:2px 7px;border:1px solid var(--line);border-radius:10px;color:var(--dim);cursor:pointer}
.anim-cut-editor .cats span.on{color:var(--fx);border-color:var(--fx)}
.anim-cut-editor .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.anim-cut-editor .item{background:#111216;border:1px solid var(--line);border-radius:6px;padding:4px;cursor:grab;text-align:center;font-size:11px;color:var(--dim)}
.anim-cut-editor .item:hover{border-color:var(--gold);color:var(--text)}
.anim-cut-editor .item canvas{display:block;width:100%;height:70px;border-radius:4px;background:#0b0c0f}
.anim-cut-editor .item img,.anim-cut-editor .item video{display:block;width:100%;height:70px;object-fit:contain;background:#0b0c0f;border-radius:4px}
.anim-cut-editor .item .ph{height:70px;display:flex;align-items:center;justify-content:center;border-radius:4px;background:#0b0c0f;overflow:hidden}
.anim-cut-editor .item .sub{font-size:10px;color:#777}
.anim-cut-editor .txtstyle{font-size:22px;color:var(--text)}
.anim-cut-editor .libhelp{color:var(--dim);font-size:11px;margin:8px 2px 0}
.anim-cut-editor .snd{display:flex;align-items:center;gap:6px;padding:6px;border:1px solid var(--line);border-radius:6px;margin-bottom:5px;cursor:grab;background:#111216}
.anim-cut-editor .snd:hover{border-color:var(--snd)}
.anim-cut-editor .snd .wave{flex:1;height:18px;background:repeating-linear-gradient(90deg,var(--snd) 0 2px,transparent 2px 4px);opacity:.35;border-radius:2px}
.anim-cut-editor .snd.pick{cursor:pointer;justify-content:center}
.anim-cut-editor .ce-insp{background:var(--panel);border-left:1px solid var(--line);padding:10px;overflow:auto}
.anim-cut-editor .ce-insp h3{margin:0 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:.05em;color:var(--gold)}
.anim-cut-editor .ce-insp .row{display:flex;align-items:center;gap:6px;margin:7px 0;flex-wrap:wrap}
.anim-cut-editor .ce-insp label{color:var(--dim);min-width:56px}
.anim-cut-editor .ce-insp textarea{width:100%;height:54px;resize:vertical}
.anim-cut-editor .ce-insp .help{color:var(--dim);font-size:11.5px;margin:6px 0}
.anim-cut-editor .ce-insp .dimtxt{color:var(--dim)}
.anim-cut-editor .ce-insp .jbtag{color:var(--dim);font-size:11px}
.anim-cut-editor .ce-insp video{width:100%;height:120px;object-fit:contain;background:#0b0c0f;border-radius:6px}
.anim-cut-editor .sw{width:20px;height:20px;border-radius:50%;border:2px solid #000;cursor:pointer;display:inline-block}
.anim-cut-editor .ce-lib .item img,.anim-cut-editor .ce-lib .item video,.anim-cut-editor .ce-lib .item canvas{pointer-events:none}
.anim-cut-editor .sw.on{outline:2px solid var(--gold)}
.anim-cut-editor .ce-tl{grid-column:1/4;background:var(--panel);border-top:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.anim-cut-editor .tlbar{display:flex;align-items:center;gap:8px;padding:5px 10px;border-bottom:1px solid var(--line);color:var(--dim);font-size:12px}
.anim-cut-editor .tlbar .sp{flex:1}
.anim-cut-editor .tlbody{flex:1;display:flex;min-height:0;overflow:auto}
.anim-cut-editor .heads{width:150px;flex:none;border-right:1px solid var(--line);background:var(--panel);position:sticky;left:0;z-index:6;height:max-content;min-height:100%}
.anim-cut-editor .lanes{position:relative;flex:1;min-width:0}
.anim-cut-editor .head,.anim-cut-editor .lane{height:28px;border-bottom:1px solid #2a2c33}
.anim-cut-editor .head{display:flex;align-items:center;gap:6px;padding:0 10px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.anim-cut-editor .head.ruler,.anim-cut-editor .lane.ruler{height:26px;background:#191a1f}
.anim-cut-editor .head.ruler{color:var(--dim);font-size:11px}
.anim-cut-editor .head.gone{opacity:.55}
.anim-cut-editor .lane{position:relative}
.anim-cut-editor .lane.ruler{cursor:pointer}
.anim-cut-editor .tick{position:absolute;top:0;height:100%;border-left:1px solid #3a3d47;font-size:10px;color:var(--dim);padding-left:3px;pointer-events:none}
.anim-cut-editor .tick.minor{height:30%;top:70%}
.anim-cut-editor .clip{position:absolute;top:3px;height:22px;border-radius:4px;font-size:11px;padding:3px 7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:grab;color:#111;font-weight:600}
.anim-cut-editor .clip.sel{box-shadow:0 0 0 2px #fff}
.anim-cut-editor .clip.missing{opacity:.6;outline:2px dashed var(--wait);outline-offset:-2px}
.anim-cut-editor .clip .eg{position:absolute;top:0;width:7px;height:100%;cursor:ew-resize}
.anim-cut-editor .clip .eg.l{left:0}
.anim-cut-editor .clip .eg.r{right:0}
.anim-cut-editor .clip .mv{position:absolute;bottom:1px;width:7px;height:7px;margin-left:-3.5px;background:#111;transform:rotate(45deg);pointer-events:none;opacity:.7}
.anim-cut-editor .clip.text{background:var(--txt)}
.anim-cut-editor .clip.fx{background:var(--fx)}
.anim-cut-editor .clip.img{background:var(--img)}
.anim-cut-editor .clip.sound{background:var(--snd)}
.anim-cut-editor .clip.frag{background:var(--frag)}
.anim-cut-editor .clip.fin{background:var(--fin)}
.anim-cut-editor .sub2{font-size:10px;color:var(--dim);margin:6px 2px 2px}
.anim-cut-editor .clip.prop{background:var(--prop)}.anim-cut-editor .clip.light{background:var(--light)}.anim-cut-editor .clip.wx{background:var(--wx)}
.anim-cut-editor .an-fragments-preview{width:100%;height:100%;display:block}
.anim-cut-editor .an-fragments-preview polygon{fill:#d9c9a8;stroke:#15161a;stroke-width:.02}
.anim-cut-editor .an-fragments-preview .an-fragments-outline{fill:none;stroke:#555a66;stroke-width:.02;stroke-dasharray:.06 .05}
.anim-cut-editor .sec{font-size:11px;color:var(--gold);margin:10px 2px 4px;text-transform:uppercase;letter-spacing:.06em}
.anim-cut-editor .sec:first-child{margin-top:2px}
.anim-cut-editor .item .wcard{font-size:22px}
.anim-cut-editor .fragprev{height:120px;background:#0b0c0f;border-radius:6px;margin-bottom:6px}
.anim-cut-editor .walk{position:absolute;top:12px;height:4px;background:#7fb0ff66;border-radius:2px;pointer-events:none}
.anim-cut-editor .camseg{position:absolute;top:9px;height:10px;pointer-events:none;border-radius:2px}
.anim-cut-editor .camseg.hold{background:#ff6a3d22;border-top:1px dashed #ff6a3d77;top:13px;height:2px}
.anim-cut-editor .camseg.glide{background:repeating-linear-gradient(135deg,#ff6a3d88 0 5px,#ff6a3d33 5px 10px)}
.anim-cut-editor .key{position:absolute;top:7px;width:14px;height:14px;margin-left:-7px;transform:rotate(45deg);border:2px solid #000;cursor:grab}
.anim-cut-editor .key.cam{background:var(--cam)}
.anim-cut-editor .key.tk{background:var(--tok)}
.anim-cut-editor .key.sun{background:var(--sun)}
.anim-cut-editor .sunhr{position:absolute;top:-3px;margin-left:9px;font-size:10px;line-height:12px;color:var(--sun);white-space:nowrap;pointer-events:none}
.anim-cut-editor .sunseg{position:absolute;top:13px;height:2px;background:linear-gradient(90deg,#ffb34755,#ffb347aa);pointer-events:none}
.anim-cut-editor .key.cut{border-radius:0;background:#fff}
.anim-cut-editor .key.sel{box-shadow:0 0 0 3px #fff}
.anim-cut-editor .wait.sel{background:#ffffff26;border-radius:3px;color:#fff}
.anim-cut-editor .key.hid{background:#3a3d47}
.anim-cut-editor .playhead{position:absolute;top:0;bottom:0;width:2px;background:#ff3b3b;pointer-events:none;z-index:5}
.anim-cut-editor .playhead::before{content:"";position:absolute;top:0;left:-6px;border:7px solid transparent;border-top-color:#ff3b3b}
.anim-cut-editor .wait{position:absolute;top:0;width:16px;margin-left:-8px;height:100%;z-index:4;cursor:grab;color:var(--wait);font-size:13px;text-align:center;line-height:26px}
.anim-cut-editor .lenend{position:absolute;top:0;width:10px;margin-left:-5px;height:100%;z-index:4;cursor:ew-resize;border-right:3px solid var(--gold)}
.anim-cut-editor .waitline{position:absolute;top:26px;bottom:0;border-left:2px dashed #ff4d6d88;pointer-events:none;z-index:3}
`;

// ---- Top bar ----
export function topBarHtml(s) {
  const cs = s.cs;
  const list = s.list ?? [];
  const len = cs?.length ?? 0;
  const opts = list.map((c) => `<option value="${esc(c.id)}"${c.id === cs?.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  const dir = s.view !== 'pl';
  return `<span class="title">🎬</span>`
    + `<select data-field="cut" title="Choose a cutscene">${opts}</select>`
    + `<button data-act="cut-new" title="New cutscene">＋</button>`
    + `<button data-act="cut-rename" title="Rename this cutscene">✎</button>`
    + `<button data-act="cut-delete" title="Delete this cutscene">🗑</button>`
    + `<button data-act="play" class="primary"${s.held ? ' disabled' : ''}>${s.playing ? '❚❚ Pause' : '▶ Play'}</button>`
    + `<button data-act="stop" title="Stop and go back to the start (Home)">■</button>`
    + (s.held ? `<span class="held">⏸ Waiting for you</span><button data-act="continue" class="primary">▶ Continue</button>` : '')
    + `<span class="time">${f1(s.t)} / ${f1(len)} s</span>`
    + `<button data-act="undo" title="Undo (Ctrl+Z)"${s.canUndo ? '' : ' disabled'}>↶</button>`
    + `<button data-act="redo" title="Redo (Ctrl+Y)"${s.canRedo ? '' : ' disabled'}>↷</button>`
    + `<label class="keep" title="Tokens stay where it ends: when it is over, every token keeps the place the cutscene left it"><input type="checkbox" data-field="keepEnd"${cs?.keepEnd ? ' checked' : ''}> Tokens stay where it ends</label>`
    + `<span class="sp"></span>`
    + (dir && s.follow === false ? `<button data-act="follow" title="Follow the camera again">🎥 Follow</button>` : '')
    // Under about 1400 px wide the two views show as icons; their names stay in the tooltips.
    + `<span class="seg"><button data-act="view" data-val="dir" class="${dir ? 'on' : ''}" title="Director view: see the whole map with the camera frame"><span class="ico">🗺</span><span class="lbl">Director view</span></button>`
    + `<button data-act="view" data-val="pl" class="${dir ? '' : 'on'}" title="Player view: see exactly what players will see"><span class="ico">👁</span><span class="lbl">Player view</span></button></span>`
    + `<button data-act="present" class="primary">Present to players</button>`
    + toursHtml(s)
    + `<button data-act="close" title="Back to the normal table">✕ Close</button>`;
}

// The "Show me" button and its menu of guided tours (none while one runs).
function toursHtml(s) {
  const open = !!s.tourMenu && !s.touring;
  const menu = open ? `<span class="tourmenu" role="menu">${Object.entries(CUT_TOURS).map(([id, t]) => `<button role="menuitem" data-act="tour" data-val="${id}"><b>${esc(t.label)}</b><small>${esc(t.detail)}</small></button>`).join('')}</span>` : '';
  return `<span class="tours"><button data-act="tours" aria-expanded="${open}" title="Guided walkthroughs: watch a cutscene being made, step by step"${s.touring ? ' disabled' : ''}>🎓 <span class="lbl">Show me</span> ▾</button>${menu}</span>`;
}

// ---- Library ----
const TEXT_STYLES = [
  ['title', 'Title', 'font-family:Georgia,serif;letter-spacing:.06em'],
  ['speech', 'Speech bubble', 'font-family:Segoe UI,sans-serif;background:#000b;border-radius:10px;padding:2px 8px;font-size:15px'],
  ['hand', 'Handwritten', 'font-family:Segoe Print,Comic Sans MS,cursive;font-size:18px'],
  ['rune', 'Arcane', 'font-family:Courier New,monospace;color:#c58cff;font-size:18px'],
];
// Quick categories are the installed library's own biggest ones, so every chip matches something.
const JB_QUICK_MAX = 14;
const jbQuick = (list) => {
  const n = new Map();
  for (const g of list) n.set(g.cat, (n.get(g.cat) ?? 0) + 1);
  return ['All', ...[...n].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, JB_QUICK_MAX).map(([c]) => c)];
};

const vtag = (src) => `<video muted loop playsinline preload="none" data-vsrc="${esc(src)}"></video>`;
const catChips = (cats, cur) => `<div class="cats">${cats.map((c) => `<span data-act="lib-cat" data-val="${esc(c)}" class="${c === cur ? 'on' : ''}">${esc(c)}</span>`).join('')}</div>`;

function fxLibrary(lib) {
  const jbList = Array.isArray(lib.jb2a) ? lib.jb2a : null;
  const src = jbList && lib.fxSrc === 'jb2a' ? 'jb2a' : 'own';
  let h = '';
  if (jbList) {
    h += `<div class="seg" style="display:flex;margin-bottom:8px"><button data-act="lib-src" data-val="own" class="${src === 'own' ? 'on' : ''}" style="flex:1">Animater</button>`
      + `<button data-act="lib-src" data-val="jb2a" class="${src === 'jb2a' ? 'on' : ''}" style="flex:1">JB2A · ${jbList.length}</button></div>`;
  }
  const q = String(lib.q ?? '');
  const cat = lib.cat || 'All';
  if (src === 'own') {
    const recipes = lib.recipes ?? [];
    const groups = [...new Set(recipes.map((r) => r.group).filter(Boolean))];
    const shown = recipes.filter((r) => (cat === 'All' || r.group === cat) && (!q || String(r.name ?? '').toLowerCase().includes(q.toLowerCase())));
    return h + `<input class="search" data-field="lib-q" placeholder="Search effects…" value="${esc(q)}">`
      + catChips(['All', ...groups], cat)
      + `<div class="grid">${shown.map((r) => `<div class="item" draggable="true" data-drag="fx:${esc(r.id)}"><canvas data-thumb="${esc(r.id)}" width="200" height="140"></canvas>${esc(String(r.name ?? ''))}</div>`).join('')}</div>`
      + `<div class="libhelp">Drag an effect onto the map, onto a token, or onto the timeline.</div>`;
  }
  const folders = [...new Set(jbList.map((g) => g.cat))].sort();
  h += `<input class="search" data-field="lib-q" placeholder="Search all ${jbList.length} JB2A effects…" value="${esc(q)}">`
    + catChips(jbQuick(jbList), cat)
    + `<select data-field="lib-cat" style="width:100%;margin-bottom:8px"><option value="All">Every folder…</option>${folders.map((c) => `<option value="${esc(c)}"${c === cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
  const open = lib.open ? jbList.find((g) => g.key === lib.open) : null;
  if (open) {
    return h + `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><button data-act="jb-back">◀</button><b style="flex:1">${esc(open.name)}</b><span style="color:var(--dim);font-size:11px">${open.files.length} looks</span></div>`
      + `<div class="grid">${open.files.map((f) => `<div class="item" draggable="true" data-drag="jb2a|${esc(open.key)}|${esc(f.file)}">${vtag(f.file)}${esc(f.label)}</div>`).join('')}</div>`
      + `<div class="libhelp">Pick a colour or size and drag it onto the map, a token or the timeline.</div>`;
  }
  const ql = q.toLowerCase();
  const list = jbList.filter((g) => (cat === 'All' || g.cat === cat) && (!ql || `${g.name} ${g.cat} ${g.key}`.toLowerCase().includes(ql)));
  const shown = Number.isFinite(lib.shown) && lib.shown > 0 ? lib.shown : 40;
  return h + `<div style="color:var(--dim);font-size:11px;margin-bottom:6px">${list.length} effects. Click one to see its colours, or drag it as it is.</div>`
    + `<div class="grid">${list.slice(0, shown).map((g) => {
      const rep = g.files[g.rep] ?? g.files[0];
      return rep ? `<div class="item" draggable="true" data-act="jb-open" data-val="${esc(g.key)}" data-drag="jb2a|${esc(g.key)}|${esc(rep.file)}">${vtag(rep.file)}${esc(g.name)}<div class="sub">${esc(g.cat)} · ${g.files.length}</div></div>` : '';
    }).join('')}</div>`
    + (list.length > shown ? `<button data-act="jb-more" style="width:100%;margin-top:6px">Show more (${list.length - shown} left)</button>` : '');
}

const thumb = (file) => (isVideo(file) ? `<video muted loop playsinline preload="none" data-vsrc="${esc(file)}"></video>` : `<img src="${esc(file)}" loading="lazy" alt="" draggable="false">`);

export function libraryHtml(s) {
  const lib = s.lib ?? {};
  const tab = lib.tab ?? 'fx';
  const tabs = [['fx', '✦', 'Effects'], ['text', 'T', 'Text'], ['img', '🖼', 'Images'], ['sound', '♪', 'Sound'], ['frag', '🌍', 'World']];
  let body;
  if (tab === 'text') {
    body = `<div class="grid">${TEXT_STYLES.map(([k, n, css]) => `<div class="item" draggable="true" data-drag="text:${k}"><div class="ph"><span class="txtstyle" style="${css}">Aa</span></div>${n}</div>`).join('')}</div>`
      + `<div class="libhelp">Drag a style onto the map where the words should be, then type. Drag the words to move them, any time.</div>`;
  } else if (tab === 'img') {
    body = `<div class="grid">${(lib.images ?? []).map((i) => `<div class="item" draggable="true" data-drag="img:${esc(i.file)}"><div class="ph">${thumb(i.file)}</div>${esc(i.name)}</div>`).join('')}`
      + `<div class="item" data-act="pick-image" style="cursor:pointer"><div class="ph" style="font-size:28px">＋</div>From your files…</div></div>`
      + `<div class="libhelp">Drag a picture or video onto the map. Drag its corner on the map to size it.</div>`;
  } else if (tab === 'sound') {
    const sq = String(lib.q ?? '').trim().toLowerCase();
    body = `<input class="search" data-field="lib-q" placeholder="Search sounds…" value="${esc(lib.q ?? '')}">`
      + (lib.sounds ?? []).filter((n) => !sq || String(n.name ?? '').toLowerCase().includes(sq)).map((n) => `<div class="snd" draggable="true" data-drag="sound:${esc(n.file)}">${lib.hearing === n.file ? `<button data-act="sound-preview" data-val="${esc(n.file)}" class="on" style="padding:1px 7px" title="Stop">■</button>` : `<button data-act="sound-preview" data-val="${esc(n.file)}" style="padding:1px 7px" title="Listen">▶</button>`}<span>${esc(n.name)}</span><span class="wave"></span></div>`).join('')
      + `<div class="snd pick" data-act="pick-sound">＋ From your files or playlists…</div>`
      + `<div class="libhelp">Drag a sound onto the timeline. Its clip shows how long it plays.</div>`;
  } else if (tab === 'frag') {
    body = worldLibrary();
  } else {
    body = fxLibrary(lib);
  }
  return `<div class="tabs">${tabs.map(([k, i, n]) => `<button data-act="lib-tab" data-val="${k}" class="${k === tab ? 'on' : ''}"><b>${i}</b>${n}</button>`).join('')}</div><div class="body">${body}</div>`;
}

// ---- The World tab: breaking a token, props and lights on the map, the time of day, the weather ----
export const SUN_CARDS = [[6, '🌅', 'Dawn'], [12, '☀', 'Noon'], [18, '🌇', 'Dusk'], [22, '🌙', 'Night']];
export const WX_CARDS = [['clear', '☀'], ['cloudy', '☁'], ['rain', '🌧'], ['thunderstorm', '⛈'], ['snow', '❄'], ['fog', '🌫'], ['blizzard', '🌨'], ['autumn-leaves', '🍂']];
const wxIcon = (id) => WX_CARDS.find(([w]) => w === id)?.[1] ?? '🌦';
const wxName = (id) => String(id).split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const card = (attrs, icon, name) => `<div class="item" ${attrs}><div class="ph wcard">${icon}</div>${esc(name)}</div>`;
const FIN_ICONS = { launch: '🚀', 'wall-slam': '🧱', 'sky-launch': '✨', 'ragdoll-tumble': '🤸', jolt: '⚡', blast: '💨', skewer: '🗡', 'struck-down': '🏹', ash: '🔥', melt: '🫠', ascend: '🕊', unmade: '🌀', 'soul-departs': '👻', fall: '⬇', 'shaken-apart': '〰', pancake: '🥞', cleave: '🪓', shatter: '🧊', 'vortex-spiral': '🌀' };
function worldLibrary() {
  return '<div class="sec">Break a token</div>'
    + `<div class="grid">${Object.entries(FRAGMENT_PATTERNS).map(([k, n]) => `<div class="item" draggable="true" data-drag="frag:${k}"><div class="ph">${fragmentsPreviewSVG({ pattern: k, seed: 7, cut: 'fixed', angle: 30 }, 0.35)}</div>${esc(n)}</div>`).join('')}</div>`
    + '<div class="libhelp">Drag a cut onto a token on the map (or onto its row on the timeline): it breaks apart there and stays gone to the end.</div>'
    + '<div class="sec">Finish a token</div><div class="libhelp">Drag onto a token: it plays that finisher\'s moves.</div>'
    + Object.entries(FIN_GROUPS).map(([g, ids]) => `<div class="sub2">${esc(g)}</div><div class="grid">${ids.map((id) => card(`draggable="true" data-drag="fin:${id}"`, FIN_ICONS[id] ?? '🗡', finisherInfo(id)?.name ?? id)).join('')}</div>`).join('')
    + '<div class="sec">Props &amp; lights</div>'
    + `<div class="grid">${card('draggable="true" data-drag="world:prop"', '🪓', 'Break a prop')}${card('draggable="true" data-drag="world:light"', '💡', 'Change a light')}</div>`
    + '<div class="libhelp">Drag onto a breakable prop or a scene light on the map.</div>'
    + '<div class="sec">Time of day</div>'
    + `<div class="grid">${SUN_CARDS.map(([h, i, n]) => card(`draggable="true" data-drag="world:sun:${h}" data-act="sun-add" data-val="${h}" style="cursor:pointer"`, i, n)).join('')}</div>`
    + '<div class="libhelp">Click to add a sun key at the playhead, or drag onto the ☀ Sun row.</div>'
    + '<div class="sec">Weather</div>'
    + `<div class="grid">${WX_CARDS.map(([id, i]) => card(`draggable="true" data-drag="wx:${id}"`, i, wxName(id))).join('')}</div>`
    + '<div class="libhelp">Drag onto the timeline: the weather changes from there. Every other weather is in its settings.</div>';
}

// ---- Inspector ----
const COLOURS = ['#ffffff', '#f3e6c4', '#e0b25b', '#ff6a6a', '#c58cff', '#7dff9b', '#9cc7ff', '#111111'];
const FONT_NAMES = { title: 'Title', speech: 'Speech bubble', hand: 'Handwritten', rune: 'Arcane' };

const tokName = (s, id) => {
  const t = s.tokens?.[id];
  return t && !t.gone ? (t.name || 'Token') : null;
};

// A JB2A key read the way the library names its entries: "jb2a.explosion.01" -> "Explosion 01". A clip keeps the key it
// was dropped with, which may no longer be one of the library's entries (the grouping can change, or JB2A is missing).
export const jb2aKeyName = (key) => String(key ?? '').split('.').slice(1).join(' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (ch) => ch.toUpperCase());
const jbGroup = (s, c) => { const list = s.lib?.jb2a ?? []; return list.find((g) => g.key === c.key) ?? list.find((g) => g.files?.some((f) => f.file === c.file)) ?? null; };

function fxName(s, c) {
  if (c.source === 'jb2a') return (s.lib?.jb2a ?? []).find((g) => g.key === c.key)?.name ?? (jb2aKeyName(c.key) || 'JB2A effect');
  if (c.source === 'file') return base(c.file) || 'Effect';
  return (s.lib?.recipes ?? []).find((r) => r.id === c.recipe)?.name ?? c.recipe ?? 'Effect';
}

// Effects pick a token to follow, or a spot; pictures and words only have a spot.
function whereRow(s, c) {
  if (c.type !== 'fx') return '<div class="row"><label>Where</label><span>At a spot: drag it on the map</span></div>';
  const live = Object.entries(s.tokens ?? {}).filter(([, t]) => !t.gone).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name)));
  const opts = ['<option value="">A spot on the map</option>']
    .concat(live.map(([id, t]) => `<option value="${esc(id)}"${c.on === id ? ' selected' : ''}>🔗 ${esc(t.name || 'Token')}</option>`));
  if (c.on && !live.some(([id]) => id === c.on)) opts.push('<option value="" selected>🔗 A token that is gone</option>');
  const name = tokName(s, c.on);
  return `<div class="row"><label>On</label><select data-field="fx-on">${opts.join('')}</select></div>`
    + (c.on ? `<div class="row"><button data-act="fx-detach">Detach (stay here)</button></div><div class="help">${name ? `Follows ${esc(name)} wherever they walk.` : 'Its token is not on this scene.'} Drag it off them on the map to leave it at a spot.</div>`
      : '<div class="help">Drag it onto a token on the map to attach it; it then follows that token.</div>');
}

// Words and pictures: how to make them move, and how many moves they have.
export function movesRow(c) {
  const list = c.moves ?? [];
  const n = list.length;
  return `<div class="row"><label>Moves</label>${n ? `<span>${n} ◆</span>${n > 1 ? '<button data-act="clip-moves-clear" title="It stays where it starts">Clear all</button>' : ''}` : '<span>None</span>'}</div>`
    + list.map((m) => `<div class="row mvrow"><button data-act="clip-move-go" data-val="${esc(m.id)}" title="Put the playhead here">◆ ${f1(c.t + m.t)} s</button><button data-act="clip-move-del" data-val="${esc(m.id)}" title="Remove this move">✕</button></div>`).join('')
    + '<div class="help">Put the playhead later and drag it on the map: it glides there. Its ◆ marks show on its bar.</div>';
}

// An hour of the day as the clock shows it: 19.5 -> "19:30".
const hhmm = (h) => { const m = Math.round((((Number(h) || 0) % 24) + 24) % 24 * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

// A sun key: its time of day, quick picks, how it gets there, and where Present leaves the game clock.
function sunInspector(s) {
  const keys = byT(s.cs?.sun);
  const k = keys.find((q) => q.id === s.sel.id);
  if (!k) return null;
  const first = keys[0] === k, last = keys[keys.length - 1];
  const now = Number.isFinite(s.clock) ? ` (it is ${hhmm(s.clock)} now)` : '';
  return `<h3>☀ Sun at ${f1(k.t)}s</h3>`
    + `<div class="row"><label>Time</label><input data-field="sun-time" type="time" value="${hhmm(k.hour)}" style="width:100px"></div>`
    + `<div class="row"><label>Quick</label>${[[6, '🌅 Dawn'], [12, '☀ Noon'], [18, '🌇 Dusk'], [22, '🌙 Night']].map(([h, n]) => `<button data-act="sun-hour" data-val="${h}">${n}</button>`).join('')}</div>`
    + (first ? '<div class="help">Where the day starts in this cutscene.</div>'
      : `<div class="row"><label>Gets here</label><span class="seg"><button data-act="sun-mode" data-val="cut" class="${k.mode === 'cut' ? 'on' : ''}">✂ Cut</button><button data-act="sun-mode" data-val="glide" class="${k.mode === 'cut' ? '' : 'on'}">⟿ Glide</button></span></div><div class="help">The sun and shadows sweep across between keys.</div>`)
    + realNote(`Present: at the end the game clock moves forward to ${hhmm(last.hour)}${now}. Never backwards: an earlier hour means the next day.`)
    + '<div class="row"><button data-act="key-delete">🗑 Remove this sun key</button></div>';
}

// What a world clip's Present does for real (the editor only shows it on this screen).
const realNote = (txt) => `<div class="help" style="color:var(--gold)">⚠ ${txt}</div>`;
const capital = (v) => String(v).charAt(0).toUpperCase() + String(v).slice(1);
// A select of the scene's props or lights (s.props / s.lights: [{id, name}]); one no longer there shows as gone.
function targetSelect(field, list, cur, goneLabel) {
  const opts = (list ?? []).map((o) => `<option value="${esc(o.id)}"${o.id === cur ? ' selected' : ''}>${esc(o.name)}</option>`);
  if (!(list ?? []).some((o) => o.id === cur)) opts.unshift(`<option value="" selected>${goneLabel}</option>`);
  return `<select data-field="${field}" style="max-width:150px">${opts.join('')}</select>`;
}
const targetName = (list, id, fallback) => (list ?? []).find((o) => o.id === id)?.name ?? fallback;

function propInspector(s, c) {
  return `<h3>🪓 ${esc(targetName(s.props, c.tile, 'Prop (gone)'))}</h3>`
    + `<div class="row"><label>Breaks</label>${targetSelect('prop-tile', s.props, c.tile, 'A prop that is gone')}</div>`
    + `<div class="row"><label>Damage</label><select data-field="prop-damage" style="max-width:150px">${PROP_DAMAGE.map((d) => `<option value="${d}"${d === c.damage ? ' selected' : ''}>${capital(d)}</option>`).join('')}</select></div>`
    + '<div class="help">The wreck looks like the damage: fire chars and burns, cold shatters frosted, bludgeoning splinters.</div>'
    + realNote('Present breaks it for real (put it back from its tile as usual). Here in the editor it only shows on your screen.')
    + whenRow(c);
}

// A light: which one, on / off / a change (colour, brightness, flicker), and the fade (the clip's length).
const LIGHT_COLOURS = ['#ffffff', '#ffd27a', '#ff9a3c', '#ff4d4d', '#7dff9b', '#9cc7ff', '#c58cff'];
function lightInspector(s, c) {
  const seg = (act, opts, cur) => `<span class="seg">${opts.map(([v, n]) => `<button data-act="${act}" data-val="${v}" class="${v === cur ? 'on' : ''}">${n}</button>`).join('')}</span>`;
  const change = c.turn === 'change', bright = c.bright ?? 100;
  return `<h3>💡 ${esc(targetName(s.lights, c.light, 'Light (gone)'))}</h3>`
    + `<div class="row"><label>Light</label>${targetSelect('light-light', s.lights, c.light, 'A light that is gone')}</div>`
    + `<div class="row"><label>Turns</label>${seg('light-turn', [['on', 'On'], ['off', 'Off'], ['change', 'Changes']], c.turn)}</div>`
    + (change
      ? `<div class="row"><label>Colour</label>${LIGHT_COLOURS.map((k) => `<span class="sw${c.color === k ? ' on' : ''}" data-act="light-color" data-val="${k}" style="background:${k}"></span>`).join('')}</div>`
        + `<div class="row"><label>Brightness</label><input data-field="light-bright" type="range" min="10" max="200" step="5" value="${esc(bright)}" style="width:110px"> <span>${esc(bright)}%</span></div>`
        + `<div class="row"><label>Flicker</label>${seg('light-anim', [['none', 'None'], ['torch', 'Torch'], ['pulse', 'Pulse']], c.anim ?? 'none')}</div>`
      : '')
    + `<div class="row"><label>Fade</label><input data-field="light-fade" type="range" min="0.3" max="5" step="0.1" value="${f1(c.d)}" style="width:110px"> <span>${f1(c.d)} s</span></div>`
    + `<div class="help">Over the clip's length it fades from how it was to ${change ? 'the new look' : c.turn}.</div>`
    + realNote(`Present changes the light for real; it stays ${change ? 'like this' : c.turn} after. Here in the editor it only shows on your screen.`)
    + whenRow(c);
}

// The weather: which, how strong, the wind's way; from the clip's start to the end of the cutscene (or the next one).
const WIND_NAMES = { n: 'North', ne: 'North-east', e: 'East', se: 'South-east', s: 'South', sw: 'South-west', w: 'West', nw: 'North-west' };
function wxInspector(s, c) {
  const pct = Math.round((c.strength ?? 0.7) * 100);
  return `<h3>${wxIcon(c.weather)} ${esc(wxName(c.weather))}</h3>`
    + `<div class="row"><label>Weather</label><select data-field="wx-weather" style="max-width:150px">${WEATHERS.map((w) => `<option value="${w}"${w === c.weather ? ' selected' : ''}>${wxIcon(w)} ${esc(wxName(w))}</option>`).join('')}</select></div>`
    + `<div class="row"><label>Strength</label><input data-field="wx-strength" type="range" min="0" max="100" step="5" value="${pct}" style="width:110px"> <span>${pct}%</span></div>`
    + `<div class="row"><label>Wind from</label><select data-field="wx-wind" style="max-width:150px"><option value=""${c.windFrom ? '' : ' selected'}>As now</option>${Object.keys(WIND_FROM).map((k) => `<option value="${k}"${k === c.windFrom ? ' selected' : ''}>${WIND_NAMES[k] ?? k}</option>`).join('')}</select></div>`
    + '<div class="help">From the clip\'s start it holds to the end of the cutscene, or until the next weather clip.</div>'
    + realNote("Present sets the scene's weather for real (as the Weather panel does); it stays after. Here in the editor it only shows on your screen.")
    + whenRow(c);
}

// Pieces: which token breaks, the cut, how the pieces move, their tint, and the knobs that pattern uses.
// A finisher clip: which finisher, on which token, struck from a token or an angle, its effects on or off. Its length
// is the finisher's own.
function finInspector(s, c) {
  const info = finisherInfo(c.finisher);
  const live = Object.entries(s.tokens ?? {}).filter(([, t]) => !t.gone).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name)));
  const pick = (field, cur, skip) => `<select data-field="${field}" style="max-width:150px">${live.some(([id]) => id === cur) ? '' : '<option value="" selected>A token that is gone</option>'}${live.filter(([id]) => id !== skip).map(([id, t]) => `<option value="${esc(id)}"${id === cur ? ' selected' : ''}>${esc(t.name || 'Token')}</option>`).join('')}</select>`;
  const opts = Object.entries(FIN_GROUPS).map(([g, ids]) => `<optgroup label="${esc(g)}">${ids.map((id) => `<option value="${id}"${id === c.finisher ? ' selected' : ''}>${esc(finisherInfo(id)?.name ?? id)}</option>`).join('')}</optgroup>`).join('');
  const byToken = !!c.from;
  const angle = Number.isFinite(c.angle) ? c.angle : 0;
  const ends = !info ? '' : info.ending === 'vanish' ? 'It vanishes at the end.'
    : info.lands > 0 ? `It lands ${f1(info.lands).replace(/\.0$/, '')} square${info.lands === 1 ? '' : 's'} away and lies there.` : 'It lies where it stood.';
  return `<h3>${FIN_ICONS[c.finisher] ?? '🗡'} ${esc(info?.name ?? 'Finisher')}</h3><div class="help">${esc(info?.description ?? '')}</div>`
    + `<div class="row"><label>Finisher</label><select data-field="fin-id" style="max-width:150px">${opts}</select></div>`
    + `<div class="row"><label>Finishes</label>${pick('fin-on', c.on)}</div>`
    + `<div class="row"><label>Struck from</label><span class="seg"><button data-act="fin-by" data-val="token"${byToken ? ' class="on"' : ''}>A token</button><button data-act="fin-by" data-val="angle"${byToken ? '' : ' class="on"'}>An angle</button></span></div>`
    + (byToken ? `<div class="row"><label>By</label>${pick('fin-from', c.from, c.on)}</div><div class="help">It's knocked away from that token.</div>`
      : `<div class="row"><label>Angle</label><input data-field="fin-angle" type="range" min="0" max="355" step="5" value="${esc(angle)}" style="width:110px"> <span>${esc(angle)}°</span></div>`)
    + `<div class="row"><label>Effects</label><input type="checkbox" data-field="fin-effects"${c.effects === false ? '' : ' checked'}> <span style="font-size:12px">hits, dust, flames</span></div>`
    + `<div class="help">${ends} The clip is the finisher's own length (${f1(c.d)} s).</div>`
    + '<div class="help">Like Pieces: after the cutscene the token is back, unless "Tokens stay where it ends" is on (then it stays where it landed, or hidden).</div>'
    + `<div class="row"><label>From</label><input data-field="t" type="number" step="0.1" value="${f1(c.t)}" style="width:60px"> s <label style="min-width:0">for</label><input data-field="d" type="number" value="${f1(c.d)}" style="width:60px" disabled> s</div>`;
}

function fragInspector(s, c) {
  const f = c.frag ?? {};
  const pattern = FRAGMENT_PATTERNS[f.pattern] ? f.pattern : 'halves';
  const [lo, hi] = FRAGMENT_COUNTS[pattern];
  const sel = (field, table, cur) => `<select data-field="${field}" style="max-width:150px">${Object.entries(table).map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const range = (field, label, min, max, step, v, unit = '') => `<div class="row"><label>${label}</label><input data-field="${field}" type="range" min="${min}" max="${max}" step="${step}" value="${esc(v)}" style="width:110px"> <span>${esc(v)}${unit}</span></div>`;
  const live = Object.entries(s.tokens ?? {}).filter(([, t]) => !t.gone).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name)));
  const opts = live.map(([id, t]) => `<option value="${esc(id)}"${c.on === id ? ' selected' : ''}>${esc(t.name || 'Token')}</option>`);
  if (!live.some(([id]) => id === c.on)) opts.unshift('<option value="" selected>A token that is gone</option>');
  // The other tokens (never the broken one): whose blow the cut runs along, which one the pieces fly into.
  const others = (field, cur) => `<select data-field="${field}" style="max-width:150px">${live.some(([id]) => id === cur) ? '' : '<option value="" selected>A token that is gone</option>'}${live.filter(([id]) => id !== c.on).map(([id, t]) => `<option value="${esc(id)}"${id === cur ? ' selected' : ''}>${esc(t.name || 'Token')}</option>`).join('')}</select>`;
  const byToken = !!f.cutFrom;
  const fade = Math.round((f.fade ?? 600) / 100) / 10;
  return `<h3>💥 ${esc(FRAGMENT_PATTERNS[pattern])}</h3><div class="fragprev">${fragmentsPreviewSVG({ ...f, pattern, cut: 'fixed' }, 0.6)}</div>`
    + `<div class="row"><label>Like</label><select data-field="frag-like" style="max-width:150px"><option value="" selected>— a finisher —</option>${finisherPieces().map((q) => `<option value="${esc(q.id)}">${esc(q.name)}</option>`).join('')}</select></div>`
    + '<div class="help">Fills everything below from that finisher\'s break. Change any of it after.</div>'
    + `<div class="row"><label>Breaks</label><select data-field="frag-on" style="max-width:150px">${opts.join('')}</select></div>`
    + `<div class="row"><label>Cut</label>${sel('frag-pattern', FRAGMENT_PATTERNS, pattern)}</div>`
    + `<div class="row"><label>Cut along</label><span class="seg"><button data-act="frag-cutby" data-val="angle"${byToken ? '' : ' class="on"'}>An angle</button><button data-act="frag-cutby" data-val="token"${byToken ? ' class="on"' : ''}>From a token</button></span></div>`
    + (byToken ? `<div class="row"><label>From</label>${others('frag-cutfrom', f.cutFrom)}</div><div class="help">The cut runs the way that token strikes: as if its blow did it.</div>`
      : range('frag-angle', 'Cut angle', 0, 180, 5, f.angle ?? 0, '°'))
    + `<div class="row"><label>Pieces</label>${sel('frag-behavior', FRAG_BEHAVIORS, f.behavior ?? 'burst')}</div>`
    + (f.behavior === 'absorb' ? `<div class="row"><label>Toward</label>${others('frag-toward', f.toward)}</div><div class="help">The pieces fly into that token, where it is when they arrive.</div>` : '')
    + `<div class="row"><label>Tint</label>${sel('frag-tint', FRAGMENT_TINTS, f.tint ?? 'none')}</div>`
    + `<div class="row"><label>Overlay</label><select data-field="frag-fx" style="max-width:150px"><option value=""${f.fragmentFx ? '' : ' selected'}>None</option>${FRAG_OVERLAYS.map((k) => `<option value="${esc(k)}"${k === f.fragmentFx ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></div>`
    + (hi > lo ? range('frag-pieces', 'How many', lo, hi, 1, f.pieces ?? lo) : '')
    + range('frag-spread', 'Spread', 0, 3, 0.1, f.spread ?? 0.6)
    + range('frag-spin', 'Spin', 0, 720, 10, f.spin ?? 30, '°')
    + range('frag-fall', 'Fall', 0, 1, 0.05, f.fall ?? 0.3)
    + range('frag-drift', 'Drift', 0, 1, 0.05, f.drift ?? 0)
    + range('frag-fade', 'Fade', 0.1, 3, 0.1, fade, ' s')
    + '<div class="row"><button data-act="frag-reseed" title="Same settings, new pieces">🎲 Cut another way</button></div>'
    + '<div class="help">The token breaks at the clip\'s start and is gone to the end of the cutscene. The clip\'s length is how long the pieces fly.</div>'
    + whenRow(c);
}

const whenRow = (c) => `<div class="row"><label>From</label><input data-field="t" type="number" step="0.1" value="${f1(c.t)}" style="width:60px"> s <label style="min-width:0">for</label><input data-field="d" type="number" step="0.1" value="${f1(c.d)}" style="width:60px"> s</div>`;

function camInspector(s) {
  const keys = byT(s.cs?.cam);
  const k = keys.find((q) => q.id === s.sel.id);
  if (!k) return null;
  const first = keys[0] === k;
  const prev = keys.filter((q) => q.t < k.t).pop();
  const gap = prev ? k.t - prev.t : 0;
  const glide = Math.min(k.glide || gap, gap);
  const mode = first ? '<div class="help">Where the cutscene opens.</div>'
    : `<div class="row"><label>Gets here</label><span class="seg"><button data-act="cam-mode" data-val="cut" class="${k.mode === 'cut' ? 'on' : ''}">✂ Cut</button><button data-act="cam-mode" data-val="glide" class="${k.mode === 'cut' ? '' : 'on'}">⟿ Glide</button></span></div>`
      + (k.mode === 'cut' ? '<div class="help">The view jumps here at once.</div>'
        : `<div class="row"><label>Glide</label><input data-field="glide" type="range" min="${f1(Math.min(0.3, gap))}" max="${f1(gap)}" step="0.1" value="${f1(glide)}" style="width:110px"> <span>${f1(glide)}s</span></div><div class="help">The camera holds, then glides for the last part. Drag right for a slower glide.</div>`);
  const toks = Object.keys(s.cs?.tokens ?? {}).filter((id) => tokName(s, id));
  return `<h3>🎥 Camera at ${f1(k.t)}s</h3>${mode}`
    + `<div class="row"><label>Zoom</label><button data-act="cam-zoom" data-val="1.25">＋</button><button data-act="cam-zoom" data-val="0.8">－</button><span class="dimtxt">${Math.round((k.scale || 1) * 100)}%</span></div>`
    + (toks.length ? `<div class="row"><label>Frame on</label>${toks.map((id) => `<button data-act="cam-frame" data-val="${esc(id)}">${esc(tokName(s, id))}</button>`).join('')}</div>` : '')
    + '<div class="row"><button data-act="key-delete">🗑 Remove this camera key</button></div>'
    + (first && keys.length > 1 ? '<div class="help">Remove it and the next key opens the cutscene.</div>' : '');
}

function tokInspector(s) {
  const sel = s.sel;
  const keys = byT(s.cs?.tokens?.[sel.tok]);
  const near = keys.reduce((b, k) => (Math.abs(k.t - s.t) <= 0.06 && (!b || Math.abs(k.t - s.t) < Math.abs(b.t - s.t)) ? k : b), null);
  const k = sel.kind === 'tokkey' ? keys.find((q) => q.id === sel.id) : near;
  if (sel.kind === 'tokkey' && !k) return null;
  const name = tokName(s, sel.tok) ?? `${s.tokens?.[sel.tok]?.name ?? ''} (gone)`.trim();
  let h = `<h3>♟ ${esc(name)}</h3>`;
  if (!k) {
    return h + `<div class="help">Drag ${esc(name)} on the map to walk them there by ${f1(s.t)}s.</div><div class="row"><button data-act="tok-appear">Appear here</button><button data-act="tok-vanish">Vanish here</button></div>`;
  }
  const first = keys[0] === k;
  return h + `<div class="help">${first ? 'At the start' : `At ${f1(k.t)}s`}${first ? '' : ', after walking from the last key'}.</div>`
    + `<div class="row"><label>Seen</label><span class="seg"><button data-act="tok-vis" data-val="1" class="${k.hidden ? '' : 'on'}">👁 Visible</button><button data-act="tok-vis" data-val="0" class="${k.hidden ? 'on' : ''}">🚫 Hidden</button></span></div>`
    + `<div class="help">Hidden tokens fade in or out over half a second.</div>`
    + `<div class="row"><button data-act="tok-fx" data-val="${esc(sel.tok)}">✦ Effect on ${esc(name)}…</button><button data-act="tok-frag" title="Break ${esc(name)} into pieces">💥 Break…</button></div>`
    + `<div class="row"><button data-act="key-delete">🗑 ${keys.length > 1 ? 'Remove this key' : `Take ${esc(name)} out of the cutscene`}</button></div>`;
}

function clipInspector(s) {
  const c = (s.cs?.clips ?? []).find((q) => q.id === s.sel.id);
  if (!c) return null;
  let h;
  if (c.type === 'text') {
    const tokIds = Object.keys(s.tokens ?? {}).filter((id) => tokName(s, id) || id === c.who);
    h = `<h3>T Words</h3><textarea data-field="text">${esc(c.text)}</textarea><div class="help">Or double-click the words on the map.</div>`
      + `<div class="row"><label>Style</label><select data-field="font">${Object.entries(FONT_NAMES).map(([f, n]) => `<option value="${f}"${c.font === f ? ' selected' : ''}>${n}</option>`).join('')}</select></div>`
      + `<div class="row"><label>Size</label><input data-field="size" type="range" min="14" max="120" value="${esc(c.size)}" style="width:120px"></div>`
      + `<div class="row"><label>Colour</label>${COLOURS.map((k) => `<span class="sw${c.color === k ? ' on' : ''}" data-act="text-color" data-val="${k}" style="background:${k}"></span>`).join('')}</div>`
      + `<div class="row"><label>Shows</label><span class="seg">${[['fade', 'Fade'], ['type', 'Typed'], ['pop', 'Pop']].map(([a, n]) => `<button data-act="text-anim" data-val="${a}" class="${c.anim === a ? 'on' : ''}">${n}</button>`).join('')}</span></div>`
      + movesRow(c)
      + `<div class="row"><label>Speaker</label><select data-field="who"><option value="">—</option>${tokIds.map((id) => `<option value="${esc(id)}"${c.who === id ? ' selected' : ''}>${esc(tokName(s, id) ?? '(gone)')}</option>`).join('')}</select></div>`
      + whenRow(c);
  } else if (c.type === 'fx') {
    const jbEntry = c.source === 'jb2a' ? jbGroup(s, c) : null;
    const loops = `<div class="row"><label>Plays</label><span class="seg"><button data-act="fx-loop" data-val="1" class="${c.loop ? 'on' : ''}">Loops</button><button data-act="fx-loop" data-val="0" class="${c.loop ? '' : 'on'}">Once</button></span></div>`;
    if (c.source === 'jb2a') {
      const looks = jbEntry?.files ?? [];
      const cur = looks.find((f) => f.file === c.file);
      h = `<h3>✦ ${esc(fxName(s, c))} <span class="jbtag">JB2A</span></h3>${c.file ? vtag(c.file) : ''}`
        + `<div class="row"><label>Look</label><select data-field="jb-look" style="max-width:170px">${looks.map((f) => `<option value="${esc(f.file)}"${f.file === c.file ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}${cur || !c.file ? '' : `<option value="${esc(c.file)}" selected>${esc(c.look ?? base(c.file))}</option>`}</select></div>`
        + `<div class="row"><label>Size</label><input data-field="fx-scale" type="range" min="0.2" max="4" step="0.1" value="${esc(c.scale)}" style="width:120px"></div>`
        + loops + whereRow(s, c)
        + `<div class="row"><button data-act="fx-other">Other JB2A effect…</button></div>` + whenRow(c);
    } else if (c.source === 'file') {
      h = `<h3>✦ ${esc(fxName(s, c))}</h3>${c.file ? vtag(c.file) : ''}`
        + `<div class="row"><label>Size</label><input data-field="fx-scale" type="range" min="0.2" max="4" step="0.1" value="${esc(c.scale)}" style="width:120px"></div>`
        + loops + whereRow(s, c) + whenRow(c);
    } else {
      const recipes = s.lib?.recipes ?? [];
      h = `<h3>✦ ${esc(fxName(s, c))}</h3><canvas data-thumb="${esc(c.recipe)}" width="220" height="120" style="width:100%;background:#0b0c0f;border-radius:6px"></canvas>`
        + `<div class="row"><label>Size</label><input data-field="fx-scale" type="range" min="0.3" max="3" step="0.1" value="${esc(c.scale)}" style="width:120px"></div>`
        + whereRow(s, c)
        + `<div class="row"><label>Swap</label><select data-field="fx-recipe">${recipes.map((r) => `<option value="${esc(r.id)}"${r.id === c.recipe ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>` + whenRow(c);
    }
  } else if (c.type === 'frag') {
    h = fragInspector(s, c);
  } else if (c.type === 'fin') {
    h = finInspector(s, c);
  } else if (c.type === 'prop') {
    h = propInspector(s, c);
  } else if (c.type === 'light') {
    h = lightInspector(s, c);
  } else if (c.type === 'wx') {
    h = wxInspector(s, c);
  } else if (c.type === 'img') {
    h = `<h3>🖼 ${esc(base(c.file))}</h3><div class="row"><label>Size</label><input data-field="img-scale" type="range" min="0.05" max="3" step="0.05" value="${esc(c.scale)}" style="width:120px"></div><div class="help">Fades in and out.</div>` + movesRow(c) + whenRow(c);
  } else {
    h = `<h3>♪ ${esc(base(c.file))}</h3><div class="row"><label>Volume</label><input data-field="volume" type="range" min="0" max="1" step="0.05" value="${esc(c.volume ?? 1)}" style="width:120px"></div>`
      + `<div class="row"><label>Fade out</label><input data-field="fadeOut" type="number" min="0" step="0.1" value="${f1(c.fadeOut)}" style="width:60px"> s</div>` + whenRow(c);
  }
  return h + `<div class="row"><button data-act="clip-dup">⧉ Duplicate</button><button data-act="clip-delete">🗑 Delete</button></div>`;
}

const HOW = `<h3>How it works</h3>
<div class="help"><b>1.</b> Move the red playhead to a moment.</div>
<div class="help"><b>2.</b> On the map: draw a box or drag the orange frame. That sets where the camera is at that moment. Between two camera keys it glides or cuts.</div>
<div class="help"><b>3.</b> Drag a token: it walks there by that moment.</div>
<div class="help"><b>4.</b> Drag effects, words, pictures and sounds from the left onto the map. Their clips appear on the timeline; drag them to change when and how long.</div>
<div class="help"><b>5.</b> ⏸ Wait here: the cutscene stops until you press Continue.</div>
<div class="help" style="margin-top:12px">The map view follows the camera. Right-drag pans it and the wheel zooms it (that stops following). Ctrl+Z undoes anything.</div>`;

export function inspectorHtml(s) {
  const sel = s.sel;
  let h = null;
  if (sel?.kind === 'cam') h = camInspector(s);
  else if (sel?.kind === 'sun') h = sunInspector(s);
  else if (sel?.kind === 'tok' || sel?.kind === 'tokkey') h = tokInspector(s);
  else if (sel?.kind === 'clip') h = clipInspector(s);
  else if (sel?.kind === 'wait' && (s.cs?.waits ?? []).includes(sel.t)) {
    h = `<h3>⏸ Wait at ${f1(sel.t)}s</h3><div class="help">Play and Present stop here until you press Continue.</div>`
      + '<div class="row"><button data-act="delete-selection">🗑 Remove this wait</button></div>';
  }
  return h ?? HOW;
}

// ---- Timeline ----
const MAX_TICKS = 400;
const CLIP_ROWS = [['text', 'T Words', 'var(--txt)'], ['fx', '✦ Effects', 'var(--fx)'], ['img', '🖼 Pictures', 'var(--img)'], ['sound', '♪ Sound', 'var(--snd)'], ['frag', '💥 Pieces', 'var(--frag)'], ['fin', '🗡 Finishers', 'var(--fin)'], ['prop', '🪓 Props', 'var(--prop)'], ['light', '💡 Lights', 'var(--light)'], ['wx', '🌦 Weather', 'var(--wx)']];

// Greedy: a clip takes the first line in its row that is free by its start.
function lanesOf(clips) {
  const ends = [];
  const line = new Map();
  for (const c of byT(clips)) {
    let i = ends.findIndex((e) => e <= c.t + 0.001);
    if (i < 0) { i = ends.length; ends.push(0); }
    ends[i] = c.t + c.d;
    line.set(c.id, i);
  }
  return { line, n: Math.max(1, ends.length) };
}

function clipLabel(s, c) {
  if (c.type === 'text') return `“${c.text ?? ''}”`;
  if (c.type === 'fx') {
    const on = c.on ? ` 🔗 ${tokName(s, c.on) ?? '(gone)'}` : '';
    const look = c.source === 'jb2a' && c.look ? ` · ${(s.lib?.jb2a ?? []).find((g) => g.key === c.key)?.files.find((f) => f.file === c.file)?.label ?? base(c.look)}` : '';
    return (c.source === 'jb2a' ? 'JB2A ' : '') + fxName(s, c) + look + on;
  }
  if (c.type === 'prop') return `${targetName(s.props, c.tile, '(gone)')} · ${c.damage}`;
  if (c.type === 'wx') return `${wxIcon(c.weather)} ${wxName(c.weather)} · ${Math.round((c.strength ?? 0.7) * 100)}%`;
  if (c.type === 'light') return `${targetName(s.lights, c.light, '(gone)')} → ${c.turn === 'change' ? 'changes' : c.turn}`;
  if (c.type === 'frag') return `${FRAGMENT_PATTERNS[c.frag?.pattern] ?? 'Pieces'} · ${tokName(s, c.on) ?? '(gone)'}`;
  if (c.type === 'fin') return `${finisherInfo(c.finisher)?.name ?? 'Finisher'} · ${tokName(s, c.on) ?? '(gone)'}`;
  return base(c.file);
}

export function timelineHtml(s) {
  const cs = s.cs ?? { length: 10, cam: [], tokens: {}, clips: [], waits: [] };
  const pps = Number.isFinite(+s.pps) && +s.pps > 0 ? +s.pps : 80;
  const X = (t) => 10 + t * pps;
  const sel = s.sel;
  let heads = '';
  let lanes = '';
  const row = (head, lane) => { heads += head; lanes += lane; };

  // ruler: a labelled tick every second (wider steps on long cutscenes, so it stays at most MAX_TICKS ticks)
  let ruler = '';
  const len = Math.min(Number.isFinite(+cs.length) ? +cs.length : 10, 3600);
  const step = Math.max(1, Math.ceil(len / MAX_TICKS));
  for (let sec = 0; sec <= Math.floor(len); sec += step) {
    ruler += `<div class="tick" style="left:${X(sec)}px">${sec}s</div>`;
    if (step === 1 && sec + 0.5 <= len) ruler += `<div class="tick minor" style="left:${X(sec + 0.5)}px"></div>`;
  }
  ruler += `<div class="lenend" data-len="1" style="left:${X(cs.length)}px" title="Drag to change how long the cutscene is"></div>`;
  for (const w of cs.waits ?? []) ruler += `<div class="wait${sel?.kind === 'wait' && sel.t === w ? ' sel' : ''}" data-wait="${esc(w)}" style="left:${X(w)}px" title="Waits here for you. Drag to move; click it and press Delete to remove.">⏸</div>`;
  row('<div class="head ruler">Time</div>', `<div class="lane ruler" data-row="ruler">${ruler}</div>`);

  // camera
  const ck = byT(cs.cam);
  let cam = '';
  for (let i = 1; i < ck.length; i++) {
    const a = ck[i - 1];
    const b = ck[i];
    if (b.mode === 'cut') cam += `<div class="camseg hold" style="left:${X(a.t)}px;width:${X(b.t) - X(a.t)}px"></div>`;
    else {
      const g = Math.min(b.glide || (b.t - a.t), b.t - a.t);
      cam += `<div class="camseg hold" style="left:${X(a.t)}px;width:${X(b.t - g) - X(a.t)}px"></div><div class="camseg glide" style="left:${X(b.t - g)}px;width:${X(b.t) - X(b.t - g)}px" title="Glides ${f1(g)}s"></div>`;
    }
  }
  for (const k of ck) {
    const cls = `key cam${k.mode === 'cut' && k !== ck[0] ? ' cut' : ''}${sel?.kind === 'cam' && sel.id === k.id ? ' sel' : ''}`;
    cam += `<div class="${cls}" data-key="cam:${esc(k.id)}" style="left:${X(k.t)}px" title="${k.mode === 'cut' ? 'Cut' : 'Glide'} at ${f1(k.t)}s"></div>`;
  }
  row('<div class="head" style="color:var(--cam)">🎥 Camera</div>', `<div class="lane" data-row="cam">${cam}</div>`);

  // the sun: its keys, the hour beside each (clear of the diamond), a bar where it glides
  const sk = byT(cs.sun);
  let sun = '';
  for (let i = 1; i < sk.length; i++) if (sk[i].mode !== 'cut') sun += `<div class="sunseg" style="left:${X(sk[i - 1].t)}px;width:${X(sk[i].t) - X(sk[i - 1].t)}px"></div>`;
  for (const k of sk) {
    const cls = `key sun${k.mode === 'cut' && k !== sk[0] ? ' cut' : ''}${sel?.kind === 'sun' && sel.id === k.id ? ' sel' : ''}`;
    sun += `<div class="${cls}" data-key="sun:${esc(k.id)}" style="left:${X(k.t)}px" title="${hhmm(k.hour)} at ${f1(k.t)}s"></div><span class="sunhr" style="left:${X(k.t)}px">${hhmm(k.hour)}</span>`;
  }
  row('<div class="head" style="color:var(--sun)">☀ Sun</div>', `<div class="lane" data-row="sun">${sun}</div>`);

  // one row per token used
  for (const [id, list] of Object.entries(cs.tokens ?? {})) {
    const info = s.tokens?.[id];
    const gone = !info || info.gone;
    const label = gone ? (info?.name ? `${info.name} (gone)` : '(gone)') : (info.name || 'Token');
    const keys = byT(list);
    let inner = '';
    for (let i = 1; i < keys.length; i++) if (keys[i].x !== keys[i - 1].x || keys[i].y !== keys[i - 1].y) inner += `<div class="walk" style="left:${X(keys[i - 1].t)}px;width:${X(keys[i].t) - X(keys[i - 1].t)}px"></div>`;
    for (const k of keys) {
      const cls = `key tk${k.hidden ? ' hid' : ''}${sel?.kind === 'tokkey' && sel.id === k.id ? ' sel' : ''}`;
      inner += `<div class="${cls}" data-key="tok:${esc(id)}:${esc(k.id)}" style="left:${X(k.t)}px" title="${k.hidden ? 'Hidden' : 'Visible'} at ${f1(k.t)}s"></div>`;
    }
    row(`<div class="head${gone ? ' gone' : ''}" style="color:var(--tok)">♟ ${esc(label)}</div>`, `<div class="lane" data-row="tok:${esc(id)}">${inner}</div>`);
  }

  // clip rows
  for (const [type, label, col] of CLIP_ROWS) {
    const mine = (cs.clips ?? []).filter((c) => c.type === type);
    const L = lanesOf(mine);
    let inner = '';
    for (const c of mine) {
      const miss = s.missing?.has?.(c.id);
      const cls = `clip ${type}${sel?.kind === 'clip' && sel.id === c.id ? ' sel' : ''}${miss ? ' missing' : ''}`;
      const ln = L.line.get(c.id);
      // A finisher is its own length: no edges to drag.
      const fixedLen = type === 'fin';
      inner += `<div class="${cls}" data-clip="${esc(c.id)}" data-lane="${ln}" style="left:${X(c.t)}px;width:${Math.max(14, c.d * pps)}px;top:${3 + ln * 28}px">${fixedLen ? '' : '<span class="eg l" data-edge="l"></span>'}${miss ? '⚠ ' : ''}${esc(clipLabel(s, c))}${(c.moves ?? []).map((m) => `<span class="mv" style="left:${(m.t * pps).toFixed(1)}px" title="Moves here"></span>`).join('')}${fixedLen ? '' : '<span class="eg r" data-edge="r"></span>'}</div>`;
    }
    row(`<div class="head" style="height:${28 * L.n}px;color:${col}">${label}</div>`, `<div class="lane" data-row="${type}" style="height:${28 * L.n}px">${inner}</div>`);
  }

  const width = X(cs.length) + 40;
  const waitLines = (cs.waits ?? []).map((w) => `<div class="waitline" style="left:${X(w)}px"></div>`).join('');
  return `<div class="tlbar"><span>Drag clips to move them, drag their ends to change length. Click a track to move the playhead.</span><span class="sp"></span>`
    + `<button data-act="wait-add" title="Stop here until you press Continue">⏸ Wait here</button>`
    + `<button data-act="split" title="Cut the selected clip at the playhead">✂ Split</button>`
    + `<button data-act="delete-selection" title="Delete the selection (Del)">🗑</button>`
    + `<span>Zoom</span><input data-field="pps" type="range" min="40" max="160" value="${pps}" style="width:90px"></div>`
    + `<div class="tlbody"><div class="heads">${heads}</div><div class="lanes" style="min-width:${width}px">${lanes}<div class="playhead" style="left:${X(s.t ?? 0)}px"></div>${waitLines}</div></div>`;
}

// ---- The whole editor: four panels around a transparent middle that lets the canvas receive input ----
export function editorHtml(s) {
  return `<div class="anim-cut-editor"><div class="ce-top">${topBarHtml(s)}</div><div class="ce-lib">${libraryHtml(s)}</div><div class="ce-mid"></div><div class="ce-insp">${inspectorHtml(s)}</div><div class="ce-tl">${timelineHtml(s)}</div></div>`;
}
