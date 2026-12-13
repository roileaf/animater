// A ringed token's subject picture, wrapped once per picture. Foundry's getTexture makes a new PIXI.Texture on every
// call, and each new one hooks itself to the picture's base texture for good; asked for every frame, that is tens of
// thousands of textures per token in a session, a heap that grows without end and seconds-long garbage collections.

/** `base(src)` gives the loaded base texture (or null); `wrap(base)` makes a texture over it. */
export function ringTextures({ base, wrap }) {
  const kept = new Map();
  const drop = (src) => {
    const old = kept.get(src);
    kept.delete(src);
    try { old?.destroy?.(false); } catch { /* already gone */ }
  };
  return {
    get(src) {
      if (!src) return null;
      const b = base(src);
      const old = kept.get(src);
      if (!b?.valid) {
        if (old) drop(src);
        return null;
      }
      if (old && !old.destroyed && old.baseTexture === b) return old;
      if (old) drop(src);
      const fresh = wrap(b);
      kept.set(src, fresh);
      return fresh;
    },
    clear() {
      for (const src of [...kept.keys()]) drop(src);
    },
  };
}
