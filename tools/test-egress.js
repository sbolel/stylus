'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {parseInstallOrigins} = require('./egress-origins');

const origin = 'https://styles.example';
const installer = 'chrome-extension://fixture/install-usercss.html';
const style = origin + '/theme.user.css';
const sender = {id: 'fixture', url: installer, frameId: 0, tab: {url: installer}};

test('manual downloads require an approved origin and a top-level installer', async t => {
  const {default: download} = await import('../src/background/download.js');
  global.chrome = {runtime: {id: sender.id, getURL: () => installer}};
  global.__ = {MANUAL_INSTALLS: false, INSTALL_ORIGINS: [origin]};
  t.after(() => {
    delete global.chrome;
    delete global.__;
  });
  const request = t.mock.method(global, 'fetch', async () => new Response('/* preview */'));
  await assert.rejects(download.call({sender}, style), /disabled/);
  global.__.MANUAL_INSTALLS = true;
  global.__.INSTALL_ORIGINS = [];
  await assert.rejects(download.call({sender}, style), /Unsupported/);
  for (const host of ['localhost', 'service.localhost', 'service.local', '127.1', '10.0.0.1',
    '192.168.0.1', '172.16.0.1', '172.31.0.1', '169.254.1.1', '0.0.0.0', '[::1]', '[fe80::1]']) {
    const url = new URL(`https://${host}/style.user.css`);
    global.__.INSTALL_ORIGINS = [url.origin];
    await assert.rejects(download.call({sender}, url.href), /Unsupported/);
  }
  global.__.INSTALL_ORIGINS = [origin];
  for (const value of [null, 'file:///tmp/test.user.css', 'http://styles.example/test.user.css',
    'https://user:pass@styles.example/test.user.css', 'https://other.example/install.user.css',
    ':::invalid', 'https://svc.internal/a.user.css', origin + '/script.js']) {
    await assert.rejects(download.call({sender}, value), /Unsupported/);
  }
  for (const context of [{}, {...sender, frameId: 1}, {...sender, id: 'other'},
    {...sender, url: style}, {...sender, tab: {url: origin}}]) {
    await assert.rejects(download.call({sender: context}, style), /installer/);
  }
  assert.equal(request.mock.callCount(), 0);
  assert.equal(await download.call({sender}, style), '/* preview */');
  assert.equal(request.mock.callCount(), 1);
  const [calledUrl, opts] = request.mock.calls[0].arguments;
  assert.equal(calledUrl, style);
  assert.ok(opts.signal instanceof AbortSignal);
  assert.deepEqual({...opts, signal: undefined}, {
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: undefined,
  });
});

test('download enforces response size limits and origin canonicalization', async t => {
  const {default: download} = await import('../src/background/download.js');
  global.chrome = {runtime: {id: sender.id, getURL: () => installer}};
  global.__ = {MANUAL_INSTALLS: true, INSTALL_ORIGINS: [origin]};
  t.after(() => {
    delete global.chrome;
    delete global.__;
  });
  t.mock.method(global, 'fetch', async () => new Response('x', {
    headers: {'content-length': String(3 * 1024 * 1024)},
  }));
  await assert.rejects(download.call({sender}, style), /size limit/);
  let cancelled = false;
  const chunk = new Uint8Array(1024 * 1024 + 1);
  t.mock.method(global, 'fetch', async () => new Response(new ReadableStream({
    pull(ctl) { ctl.enqueue(chunk); },
    cancel() { cancelled = true; },
  })));
  await assert.rejects(download.call({sender}, style), /size limit/);
  assert.equal(cancelled, true);
  assert.deepEqual(parseInstallOrigins('https://styles.example/, https://styles.example'), [
    'https://styles.example',
  ]);
  for (const bad of ['http://styles.example', 'https://styles.example/path', 'https://127.1',
    'https://localhost', 'https://user:pw@styles.example', 'not-a-url']) {
    assert.throws(() => parseInstallOrigins(bad), /STYLUS_INSTALL_ORIGINS/);
  }
});
