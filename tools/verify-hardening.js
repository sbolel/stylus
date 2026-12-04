'use strict';

const assert = require('node:assert/strict');
const {readFileSync, readdirSync} = require('node:fs');
const {join, resolve} = require('node:path');
const {parseInstallOrigins} = require('./egress-origins');

const removedEndpoints = [
  'api.dropboxapi.com',
  'api.github.com/search/issues',
  'api.onedrive.com',
  'icons.duckduckgo.com',
  'oauth2.googleapis.com',
  'styles/install/',
  'userstyles.world/api/',
  'webdav.js',
];

function verifyManifest(manifest, mode, rawOrigins = '') {
  assert(['A', 'B'].includes(mode), 'Unknown egress mode');
  assert([2, 3].includes(manifest.manifest_version), 'Unknown manifest version');
  const mv3 = manifest.manifest_version === 3;
  const permissions = [...manifest.permissions || [], ...manifest.optional_permissions || []];
  assert(!permissions.includes('identity'), 'Remove identity permission');
  assert(!Object.hasOwn(manifest, 'key'), 'Remove static key');

  const policy = mv3 ? manifest.content_security_policy?.extension_pages
    : manifest.content_security_policy;
  assert.equal(typeof policy, 'string', 'Missing extension CSP');
  const actual = new Map();
  for (const directive of policy.split(';').map(value => value.trim()).filter(Boolean)) {
    const [name, ...sources] = directive.split(/\s+/);
    assert(!actual.has(name), `Duplicate CSP directive: ${name}`);
    actual.set(name, sources.sort());
  }
  const origins = mode === 'B' ? parseInstallOrigins(rawOrigins) : [];
  if (mode === 'B') {
    assert(origins.length > 0, 'Mode B requires STYLUS_INSTALL_ORIGINS');
  }
  const connect = ["'self'", 'blob:', 'data:', ...origins].sort();
  assert.deepEqual(Object.fromEntries(actual), {
    'default-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'blob:', 'data:'],
    'font-src': ["'self'", 'data:'],
    'connect-src': connect,
    'object-src': ["'none'"],
  }, `Unexpected Mode ${mode} extension CSP`);

  assert.equal(manifest.content_scripts?.length, 1, 'Expected exactly one core content script');
  const [apply] = manifest.content_scripts;
  assert.deepEqual(apply.js, ['js/apply.js'], 'Unexpected content script');
  assert.deepEqual(apply.matches, ['<all_urls>'], 'Unexpected content script matches');
  assert.notEqual(apply.world, 'MAIN', 'Remove MAIN-world script');
  assert.equal(apply.run_at, 'document_start');
  assert.equal(apply.all_frames, true);
  assert.equal(apply.match_about_blank, true);
  assert.equal(apply.match_origin_as_fallback, true);

  if (mv3) {
    const war = manifest.web_accessible_resources;
    assert(war?.some(rule => rule.resources?.includes('install-usercss.html')),
      'Missing installer resource');
    assert(war.every(rule => rule.use_dynamic_url === true), 'Require dynamic resource URLs');
  }
}

function verifyBuild(dir, mode, rawOrigins = process.env.STYLUS_INSTALL_ORIGINS || '') {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  verifyManifest(manifest, mode, rawOrigins);
  const files = readdirSync(dir, {recursive: true}).filter(file => file.endsWith('.js'));
  const mv3 = manifest.manifest_version === 3;
  assert(files.includes(join('js', 'apply.js')), 'Missing core apply bundle');
  assert(files.includes(mv3 ? 'sw.js' : join('js', 'background.js')), 'Missing background bundle');
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8');
    for (const endpoint of removedEndpoints) {
      assert(!text.includes(endpoint), `Removed endpoint "${endpoint}" found in ${file}`);
    }
  }
  return `MV${manifest.manifest_version} Mode ${mode}: manifest and ${files.length} bundles passed`;
}

module.exports = {verifyBuild};
if (require.main === module) {
  console.log(verifyBuild(resolve('dist'), process.env.STYLUS_EGRESS_MODE || 'A'));
}
