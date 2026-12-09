import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capImageWait } from '../../scripts/shell/chat-image-wait.mjs';

test('a picture that never loads stops holding the chat log after the cap', async () => {
  class ChatLog { static waitForImages() { return new Promise(() => {}); } }
  assert.equal(capImageWait(ChatLog, { ms: 10 }), true);
  const r = await Promise.race([ChatLog.waitForImages({}).then(() => 'went on'), new Promise((go) => setTimeout(() => go('held'), 500))]);
  assert.equal(r, 'went on');
});

test('pictures that load in time still resolve the wait as Foundry would', async () => {
  let seen = null;
  class ChatLog { static waitForImages(el) { seen = el; return Promise.resolve('loaded'); } }
  capImageWait(ChatLog, { ms: 10_000 });
  assert.equal(await ChatLog.waitForImages('the log'), 'loaded');
  assert.equal(seen, 'the log');
});

test('nothing to wait for stays a plain return; capped once only, and a system log under it is not capped twice', () => {
  class ChatLog { static waitForImages() { return undefined; } }
  capImageWait(ChatLog, { ms: 10 });
  assert.equal(ChatLog.waitForImages({}), undefined);
  assert.equal(capImageWait(ChatLog), false);
  class SystemLog extends ChatLog {}
  assert.equal(capImageWait(SystemLog), false);
});

test('the wait Foundry keeps for every window is left as it was; only the chat log gets its own capped one', async () => {
  class ApplicationV2 { static waitForImages() { return new Promise(() => {}); } }
  const shared = ApplicationV2.waitForImages;
  class ChatLog extends ApplicationV2 {}
  assert.equal(capImageWait(ChatLog, { ms: 10 }), true);
  assert.equal(ApplicationV2.waitForImages, shared);
  assert.ok(Object.hasOwn(ChatLog, 'waitForImages'));
  assert.equal(await Promise.race([ChatLog.waitForImages({}).then(() => 'went on'), new Promise((go) => setTimeout(() => go('held'), 500))]), 'went on');
});
