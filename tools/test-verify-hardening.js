'use strict';

const assert = require('node:assert/strict');
const {mkdtempSync, mkdirSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {test} = require('node:test');
const {verifyBuild} = require('./verify-hardening');

function fixture(t, version = 3, mode = 'A', origins = 'https://styles.example/') {
  const dir = mkdtempSync(join(tmpdir(), 'stylus-build-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  mkdirSync(join(dir, 'js'));
  const background = version === 3 ? 'sw.js' : join('js', 'background.js');
  writeFileSync(join(dir, background), '');
  writeFileSync(join(dir, 'js', 'apply.js'), '');
  const extra = mode === 'B' ? ' https://styles.example' : '';
  const connect = "connect-src 'self' data: blob:" + extra;
  const csp = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
    `font-src 'self' data:; ${connect}; object-src 'none'`;
  const manifest = {
    manifest_version: version,
    permissions: ['tabs'],
    content_security_policy: version === 3 ? {extension_pages: csp} : csp,
    content_scripts: [{
      js: ['js/apply.js'],
      matches: ['<all_urls>'],
      run_at: 'document_start',
      all_frames: true,
      match_about_blank: true,
      match_origin_as_fallback: true,
    }],
  };
  if (version === 3) manifest.web_accessible_resources = [{
    resources: ['install-usercss.html'],
    use_dynamic_url: true,
  }];
  function check(edit, rawOrigins = origins) {
    const copy = structuredClone(manifest);
    if (edit) edit(copy);
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(copy));
    return verifyBuild(dir, mode, mode === 'B' ? rawOrigins : '');
  }
  return {dir, background, check};
}

test('the build gate accepts both manifest shapes in both egress modes', t => {
  for (const version of [2, 3]) {
    for (const mode of ['A', 'B']) {
      const {check} = fixture(t, version, mode);
      assert.match(check(), new RegExp(`MV${version} Mode ${mode}`));
    }
    const {check: checkModeB} = fixture(t, version, 'B');
    assert.throws(() => checkModeB(null, ''), /STYLUS_INSTALL_ORIGINS/);
    assert.throws(() => checkModeB(m => {
      const from = 'https://styles.example';
      if (version === 3) {
        m.content_security_policy.extension_pages =
          m.content_security_policy.extension_pages.replace(from, 'https:');
      } else {
        m.content_security_policy = m.content_security_policy.replace(from, 'https:');
      }
    }), /CSP/);
  }
});

test('permission, optional permission, key, script and WAR regressions fail the gate', t => {
  const {check} = fixture(t);
  for (const [edit, message] of [
    [m => m.permissions.push('identity'), /identity/],
    [m => { m.optional_permissions = ['identity']; }, /identity/],
    [m => { m.key = 'static'; }, /static key/],
    [m => { m.content_scripts[0].world = 'MAIN'; }, /MAIN/],
    [m => { m.content_scripts[0].matches = ['https://userstyles.org/*']; }, /matches/],
    [m => m.content_scripts.push({matches: ['https://greasyfork.org/*']}), /exactly one/],
    [m => { m.web_accessible_resources = []; }, /Missing installer/],
    [m => { m.web_accessible_resources[0].use_dynamic_url = false; }, /dynamic/],
    [m => m.web_accessible_resources.push({resources: ['x']}), /dynamic/],
  ]) {
    assert.throws(() => check(edit), message);
  }
});

test('weakened CSP sources, missing directives and duplicate directives fail the gate', t => {
  const {check} = fixture(t);
  for (const [old, replacement] of [
    ["default-src 'self'", 'default-src *'],
    ["connect-src 'self' data: blob:", ''],
    ["connect-src 'self'", "connect-src 'self' https:"],
    ["img-src 'self'", "img-src 'self' http:"],
    ["object-src 'none'", "object-src 'self'"],
    ["object-src 'none'", "object-src 'none'; connect-src *"],
    ["object-src 'none'", "object-src 'none'; script-src https:"],
  ]) {
    assert.throws(() => check(({content_security_policy: policy}) => {
      policy.extension_pages = policy.extension_pages.replace(old, replacement);
    }), /CSP/);
  }
});

test('the gate checks nested JS chunks and background scripts in both manifest builds', t => {
  for (const version of [2, 3]) {
    const {dir, background, check} = fixture(t, version);
    mkdirSync(join(dir, 'js', 'chunks'));
    for (const [file, endpoint] of [
      [background, 'styles/install/'],
      [join('js', 'apply.js'), 'api.dropboxapi.com'],
      [join('js', 'chunks', 'popup.js'), 'api.github.com/search/issues'],
      [background, 'oauth2.googleapis.com'],
      [background, 'api.onedrive.com'],
      [background, 'webdav.js'],
      [join('js', 'chunks', 'popup.js'), 'icons.duckduckgo.com'],
      [join('js', 'chunks', 'popup.js'), 'userstyles.world/api/'],
    ]) {
      writeFileSync(join(dir, file), JSON.stringify(endpoint));
      assert.throws(() => check(), /Removed endpoint/);
      writeFileSync(join(dir, file), '');
    }
  }
});
