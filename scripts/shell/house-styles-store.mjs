// The GM's own house styles, kept in their user flag: the list the House styles window shows under Mine, saving one
// more, and taking them all out to a file or loading a file back in (engines/mapbuild/house-styles.mjs minePack and
// mineFromPack), so a GM keeps them past a world or hands them to another (Roi's ask). Plan view and the Map painting
// bar both open the window, and both keep the styles here.

import { mineList, withMine, minePack, mineFromPack } from '../engines/mapbuild/house-styles.mjs';

const ID = 'animater';

export function mineStore({ notify = (kind, text) => globalThis.ui?.notifications?.[kind]?.(text) } = {}) {
  let held = null;
  const user = () => globalThis.game?.user;
  const now = () => held ?? (held = mineList(user()?.getFlag?.(ID, 'houseStyles')));
  const keep = (list) => { held = list; try { void user()?.setFlag?.(ID, 'houseStyles', list); } catch { /* kept for this sitting */ } };
  return {
    list: now,
    save: (style, name) => { keep(withMine(now(), style, name)); return now()[0]; },
    /** Downloads the styles as a .json file. */
    toFile: () => {
      if (!now().length) return;
      const save = globalThis.foundry?.utils?.saveDataToFile ?? globalThis.saveDataToFile;
      try { save(minePack(now()), 'application/json', 'animater-house-styles.json'); } catch { notify('warn', 'Animater: the styles could not be saved to a file here.'); }
    },
    /** Asks for a .json file and adds its styles; resolves when done (true when any were added). */
    fromFile: () => new Promise((done) => {
      const input = Object.assign(globalThis.document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      input.addEventListener('change', async () => {
        const file = input.files?.[0]; if (!file) { done(false); return; }
        let text = ''; try { text = await file.text(); } catch { /* unread */ }
        const got = mineFromPack(text, now());
        if (got.bad) { notify('warn', 'Animater: that file holds no house styles.'); done(false); return; }
        if (got.added) keep(got.list);
        notify('info', `Animater: ${got.added} style${got.added === 1 ? '' : 's'} added${got.same ? `, ${got.same} you already had` : ''}. A picture of yours in one needs the same file in this world.`);
        done(got.added > 0);
      }, { once: true });
      input.click();
    }),
  };
}
