'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {patchCsp, patchCspMetaTag} = require('../src/background/host-csp.js');
const {createApiInvoker} = require('../src/background/invoke-api.js');

const id = 'fixture-id';
const root = `chrome-extension://${id}/`;
const site = 'https://fixture.example/';
const allowed = [
  'styles.getSectionsByUrl',
  'styles.updateIconBadge',
  'util.setSystemDark',
  'util.styleViaAPI',
];
const privileged = [
  'prefs.set', 'usercss.install', 'styles.remove', 'util.download', 'uso.deleteStyle',
];

function rpcFixture() {
  const runtime = new WeakSet();
  const calls = [];
  function record(...args) {
    calls.push({context: this, args});
  }
  const api = {};
  for (const path of [...allowed, ...privileged, 'tabs.set']) {
    const [ns, method] = path.split('.');
    (api[ns] ??= {})[method] = record;
  }
  const invoke = createApiInvoker(api, {
    extensionRoot: root,
    runtimeId: id,
    isRuntimeSender: value => runtime.has(value),
    owns: Object.hasOwn,
  });
  function sender(fields) {
    const value = {id, url: root + 'popup.html', ...fields};
    runtime.add(value);
    return value;
  }
  return {api, calls, invoke, sender};
}

test('runtime provenance, extension ID and RPC message shape', () => {
  const {calls, invoke, sender} = rpcFixture();
  const msg = {path: 'prefs.set', args: []};
  const trusted = sender();
  for (const invalid of [undefined, {...trusted}, sender({id: 'other'})]) {
    assert.throws(() => invoke(msg, invalid), /Invalid API request/);
  }
  for (const path of [null, {}, '', 23]) {
    assert.throws(() => invoke({...msg, path}, trusted), /Invalid API request/);
  }
  assert.throws(() => invoke({...msg, args: {}}, trusted), /Invalid API request/);
  assert.equal(calls.length, 0);
});

test('ordinary pages, blank frames and third-party-framed extension views', () => {
  const {calls, invoke, sender} = rpcFixture();
  for (const frame of [
    sender({url: site, tab: {url: site}}),
    sender({url: 'about:blank', tab: {url: site}, frameId: 1}),
    sender({url: root + 'options.html', tab: {url: site, pendingUrl: root}, frameId: 1}),
    sender({url: root + 'options.html', tab: {}, frameId: 1}),
    sender({url: root + 'options.html', frameId: 1}),
  ]) {
    for (const path of privileged) {
      assert.throws(() => invoke({path, args: []}, frame), /Blocked content-script access/);
    }
    calls.length = 0;
    assert.equal(invoke({path: 'tabs.set', args: []}, frame), null);
    assert.equal(calls.length, 0);
    const targetUrl = frame.url.startsWith(root) ? frame.url : site;
    for (const path of allowed) {
      const arg = path === 'styles.getSectionsByUrl' ? targetUrl : 7;
      const msg = {path, args: [arg]};
      assert.equal(invoke(msg, frame), null);
      assert.deepEqual(calls.at(-1), {context: {msg, sender: frame}, args: [arg]});
    }
    assert.equal(calls.length, allowed.length);
    const cross = {path: 'styles.getSectionsByUrl', args: ['https://other.example/']};
    assert.throws(() => invoke(cross, frame), /Blocked content-script cross-origin/);
  }
});

test('popup, side panel, extension tabs and manager-framed Options retain API access', () => {
  const {calls, invoke, sender} = rpcFixture();
  for (const frame of [
    sender(),
    sender({url: root + 'sidepanel.html'}),
    ...['manage.html', 'edit.html', 'install-usercss.html'].map(page =>
      sender({url: root + page, tab: {url: root + page}})),
    sender({url: root + 'options.html', tab: {url: root + 'manage.html'}, frameId: 1}),
    sender({url: root + 'edit.html', tab: {pendingUrl: root + 'edit.html'}}),
  ]) {
    for (const path of privileged) {
      const msg = {path};
      assert.equal(invoke(msg, frame), null);
      assert.deepEqual(calls.at(-1), {context: {msg, sender: frame}, args: []});
    }
  }
});

test('only own callable API members resolve in either sender context', () => {
  const {api, calls, invoke, sender} = rpcFixture();
  const inherited = api.styles.getSectionsByUrl;
  api.styles = Object.create({getSectionsByUrl: inherited});
  for (const frame of [sender(), sender({url: site, tab: {url: site}})]) {
    for (const path of [
      'constructor', '__proto__', 'prototype', 'styles.constructor.assign', 'util.toString',
      'styles.getSectionsByUrl', 'styles', 'util.setSystemDark.prototype', 'util.missing',
    ]) {
      assert.throws(() => invoke({path, args: []}, frame), /Unknown API|Blocked content-script/);
    }
  }
  assert.equal(calls.length, 0);
});

test('header policies retain every byte and the meta path opens no response filter', () => {
  for (const policy of ['', "default-src 'none'", "STYLE-src  'nonce-fixture'; sandbox",
    "default-src 'self'; img-src data:; font-src 'none', script-src 'self'"]) {
    assert.equal(patchCsp(policy), policy);
  }
  assert.equal(patchCspMetaTag('fixture-request'), undefined);
});
