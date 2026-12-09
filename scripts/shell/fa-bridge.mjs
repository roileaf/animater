// FA Nexus, as the Plan view uses it: the catalogue of Forgotten Adventures' pieces, and a piece fetched when it is laid.
//
// FA Nexus is Forgotten Adventures' own Foundry module. It keeps their catalogue in the browser and fetches a piece
// into the world's data folder when one is placed; it has no API for other modules, so this reaches its two services
// the way its own windows do (its code is MIT; nothing of it is copied here). Only the free pieces are offered: the
// paid ones need the GM signed in to FA's Patreon in FA Nexus, and a map built for everyone should not depend on that.
// Without FA Nexus the Plan view still works, with our own painted decorations.

import { faThings, faStructures } from '../engines/mapbuild/fa-things.mjs';

const BASE = '/modules/fa-nexus/scripts/content/';
const FREE = 'https://r2-public.forgotten-adventures.net/assets/free_assets/';

/** Whether FA Nexus is on in this world. */
export const faNexusOn = () => globalThis.game?.modules?.get?.('fa-nexus')?.active === true;

export function createFaBridge({ load = (file) => import(`${BASE}${file}`) } = {}) {
  let services = null, things = null, items = [], built = null, loading = null, ready = null, running = 0;
  const made = new Map(), waiting = [];
  // (FA Nexus makes its folder the first time it fetches; fetches started together all try to, and all but one fail.
  // And each folder under it likewise. So pieces are fetched one at a time.)
  const slot = () => new Promise((go) => { if (running < 1) { running++; go(); } else waiting.push(go); });
  const done = () => { const next = waiting.shift(); if (next) next(); else running--; };

  async function svc() {
    if (services) return services;
    const [{ NexusContentService }, { NexusDownloadManager }] = await Promise.all([load('nexus-content-service.js'), load('nexus-download-manager.js')]);
    services = { content: new NexusContentService(), download: new NexusDownloadManager() };
    return services;
  }

  /**
   * Every free FA thing, sorted into things (fa-things.mjs). Synced first when FA Nexus has never fetched its list.
   * `onStep(text)` says how it is going, for whoever is waiting (the first time can take half a minute).
   */
  const steps = new Set();
  const say = (text) => { for (const fn of steps) { try { fn(text); } catch { /* a window closed meanwhile */ } } };
  async function catalogue({ onStep = null } = {}) {
    if (things) return things;
    if (!faNexusOn()) return [];
    if (onStep) steps.add(onStep);
    loading ??= (async () => {
      try {
        const { content } = await svc();
        say("Reading FA Nexus's list of pieces…");
        let all = await content.list('assets', { tier: 'free' });
        if (!(all?.items?.length)) {
          say("Fetching FA's list of pieces for the first time (about half a minute)…");
          await content.sync('assets', { onManifestProgress: (p) => { const n = Number(p?.loaded ?? p?.done ?? p?.count); if (Number.isFinite(n) && n > 0) say(`Fetching FA's list of pieces… ${n.toLocaleString()}`); } });
          all = await content.list('assets', { tier: 'free' });
        }
        say("Sorting FA's pieces into things…");
        items = all?.items ?? [];
        things = faThings(items);
      } catch (err) { console.warn('Animater | FA Nexus catalogue', err); things = []; }
      steps.clear();
      return things;
    })();
    return loading;
  }

  /** A picture FA has for a variant, to show (not to lay): its address on FA's free store. */
  const thumb = (v) => (v ? `${FREE}${String(v.path).split('/').map(encodeURIComponent).join('/')}${v.ext ?? '.webp'}` : '');

  /** Where a variant's picture is once fetched into the world (FA Nexus's own folder), or its free address. */
  async function local(v) {
    if (!v) return null;
    if (made.has(v.path)) return made.get(v.path);
    const job = (async () => {
      try {
        const { content, download } = await svc();
        ready ??= download.initialize();
        await ready;
        await slot();
        try {
          const url = await content.getFullURL('assets', v.raw, null, { notifyTierRefusal: false });
          // (Downloaded even when FA Nexus is set to use FA's own web addresses for free pieces: a map laid with those
          // would show nothing the day FA's store moves, and House styles takes only a picture in the world.)
          return (await download.ensureLocal('assets', v.raw, url, { forceDownload: true })) || url;
        } finally { done(); }
      } catch (err) {
        // (Laid from FA's free store this time; tried again the next time it is painted.)
        console.warn('Animater | FA Nexus fetch', v.path, err); made.delete(v.path); return thumb(v);
      }
    })();
    made.set(v.path, job);
    return job;
  }

  /** Whether a variant's picture is already in the world (so laying it waits on nothing). */
  const fetched = (v) => !!v && made.has(v.path);
  /**
   * FA's wall strips, doors and windows (fa-things.mjs faStructures), for House styles; null until the catalogue is in.
   * `structuresSoon()` reads the catalogue first.
   */
  const structures = () => (things ? (built ??= faStructures(items)) : null);
  const structuresSoon = async (opts) => { await catalogue(opts); return structures(); };
  return { catalogue, thumb, local, fetched, structures, structuresSoon, ready: () => !!things };
}

/**
 * What House styles needs of FA (ui/house-styles-panel.mjs `fa`): the walls, doors and windows, read on first asking
 * (`ready()` once they are in, to draw them), each picture shown from FA's store and fetched into the world when picked.
 */
export function faStyles(bridge, ready = () => {}) {
  let asked = false;
  return {
    list: (part) => {
      const s = bridge.structures();
      if (!s && !asked) { asked = true; void bridge.structuresSoon().then(() => ready()); }
      return s ? (s[part] ?? []) : null;
    },
    thumb: (v) => bridge.thumb(v),
    failed: (piece) => globalThis.ui?.notifications?.warn?.(`Animater: ${piece.name} could not be fetched from FA Nexus. Click it to try again.`),
    // (Only a picture in the world: one left on FA's store would tie the map to their site for good.)
    take: (piece) => bridge.local(piece.variant).then((url) => (url && url !== bridge.thumb(piece.variant) ? url : null)),
  };
}
