// Where a background worker starts from. A worker's script has to be on the page's own origin; where the module is served
// from elsewhere (The Forge's assets CDN), the worker starts from a small same-origin stub (a blob) that imports the real
// script from there (module workers only). `url` the worker script; `origin` the page's; `blobUrl(src)` makes the stub's URL.
// (The stub is a line of text, made once for a worker, so it is left in place.)
const stubUrl = (src) => URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
export function workerUrl(url, { origin = globalThis.location?.origin, blobUrl = stubUrl } = {}) {
  const href = String(url);
  if (!origin || new URL(href).origin === origin) return url;
  return blobUrl(`import ${JSON.stringify(href)};`);
}
