import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFaBridge } from '../../scripts/shell/fa-bridge.mjs';

// A stand-in FA Nexus whose download manager, like the real one with "use direct cloud URLs" on, hands back FA's own
// address for a free piece unless a download is forced.
function fakeNexus(calls) {
  class NexusContentService { async getFullURL() { return 'https://fa.example/free/a.webp'; } }
  class NexusDownloadManager {
    async initialize() { return true; }
    async ensureLocal(kind, item, url, opts = {}) { calls.push(opts); return opts.forceDownload ? 'fa-nexus/assets/a.webp' : url; }
  }
  return async (file) => (file.includes('content') ? { NexusContentService } : { NexusDownloadManager });
}

test('a piece is fetched into the world even when FA Nexus would hand back its web address', async () => {
  const calls = [];
  const bridge = createFaBridge({ load: fakeNexus(calls) });
  const url = await bridge.local({ path: 'A/a', raw: { tier: 'free' } });
  assert.equal(url, 'fa-nexus/assets/a.webp');
  assert.equal(calls[0].forceDownload, true);
});
