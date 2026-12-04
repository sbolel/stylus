'use strict';

function isPublicHostname(hostname) {
  const host = hostname.replace(/\.$/, '').toLowerCase();
  return host.includes('.') && !host.startsWith('[') && !/^\d+(?:\.\d+){3}$/.test(host) &&
    !host.endsWith('.localhost') && !host.endsWith('.local') &&
    !host.endsWith('.internal') && !host.endsWith('.home.arpa');
}

function parseInstallOrigins(raw = '') {
  if (typeof raw !== 'string') {
    throw new Error('STYLUS_INSTALL_ORIGINS must be a comma-separated string');
  }
  const origins = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    let url;
    try {
      url = new URL(trimmed);
    } catch {
      throw new Error(`Invalid STYLUS_INSTALL_ORIGINS entry: ${trimmed}`);
    }
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || !isPublicHostname(url.hostname)) {
      throw new Error(`Unsupported STYLUS_INSTALL_ORIGINS entry: ${trimmed}`);
    }
    if (!origins.includes(url.origin)) origins.push(url.origin);
  }
  return origins;
}

module.exports = {isPublicHostname, parseInstallOrigins};
