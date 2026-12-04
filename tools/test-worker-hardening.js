'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

test('worker resolves only packaged filename and export pairs', t => {
  const calls = [];
  const bundles = [
    ['parserlib.js', 'parserlib'], ['stylus-lang.js', 'stylus'],
    ['csslint.js', 'CSSLint'], ['stylelint.js', 'stylelint'], ['less.js', 'less'],
  ];
  global.importScripts = file => calls.push(file);
  t.after(() => {
    delete global.importScripts;
    for (const [, name] of bundles) delete global[name];
  });
  const {load} = require('../src/js/worker/util.js');
  for (const [file, name] of bundles) {
    const value = global[name] = {};
    assert.equal(load(file, name), value);
  }
  assert.deepEqual(calls, bundles.map(([file]) => file));
  calls.length = 0;
  for (const file of [
    undefined, null, 5, {}, '', 'other.js', 'https://example.invalid/test.js',
    '//example.invalid/test.js', '../sw.js', '.\\less.js', 'data:text/javascript,',
  ]) assert.throws(() => load(file, 'less'), /Unsupported worker bundle/);
  assert.throws(() => load('less.js', 'CSSLint'), /Unsupported worker bundle/);
  assert.throws(() => load(undefined, undefined), /Unsupported worker bundle/);
  assert.deepEqual(calls, []);
});

// The build matrix supplies its output directory to exercise the shipped worker entry point.
if (process.env.STYLUS_WORKER_DIST) test('packaged worker compiles and lints offline', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const files = ['worker.js', 'parserlib.js', 'csslint.js', 'stylelint.js', 'stylus-lang.js',
    'less.js'];
  let requests = 0;
  const denyRequest = () => {
    requests++;
    throw new Error('Unexpected network request');
  };
  const ctx = vm.createContext({
    URL, URLSearchParams, performance, console, TextEncoder, TextDecoder,
    location: new URL('https://extension.invalid/js/worker.js'),
    navigator: {userAgent: 'fixture'},
    fetch: denyRequest,
    XMLHttpRequest: function () { denyRequest(); },
    setTimeout: () => 1, clearTimeout() {}, close() {},
    importScripts: runBundle,
  });
  ctx.self = ctx;
  runBundle('worker.js');

  function runBundle(file) {
    assert.ok(files.includes(file), file);
    const filename = path.join(process.env.STYLUS_WORKER_DIST, 'js', file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, {filename: file});
  }
  function call(...args) {
    return new Promise((resolve, reject) => {
      const port = {postMessage({res, err}) {
        if (err) reject(new Error(err[0].message || String(err[0])));
        else resolve(res);
      }};
      ctx.onmessage({ports: [port], data: {id: 1, args}});
    });
  }

  const css = 'body { color: red; }';
  for (const [mode, source] of [
    ['default', css], ['less', '@shade: red; body { color: @shade; }'],
    ['stylus', 'shade = red\nbody\n  color shade'],
  ]) {
    const [sections] = await call('compileUsercss', source, mode);
    assert.match(sections[0].code, /color:\s*(red|#f00)/i);
  }
  assert.equal((await call('csslint', css, {})).length, 0);
  assert.equal((await call('stylelint', css, {rules: {'block-no-empty': true}}, 'css')).length, 0);
  const compileLess = code => call('compileUsercss', code, 'less');
  await assert.rejects(compileLess('@import "https://example.invalid/fixture.less";'),
    /file-manager/);
  await assert.rejects(compileLess('@import "https://example.invalid/fixture.css";'), /imports/);
  await assert.rejects(compileLess('@-moz-document domain("example.invalid") {' +
    '@import "fixture.css";}'), /imports/);
  await assert.rejects(compileLess('a { width: `1 + 1`; }'));
  const quoted = 'body::after { content: "@import fixture.css"; }';
  assert.match((await call('compileUsercss', quoted, 'less'))[0][0].code, /@import/);
  assert.equal(requests, 0);
});
