const CONTENT_API_ALLOWLIST = new Set([
  'styles.getSectionsByUrl',
  'styles.updateIconBadge',
  'util.setSystemDark',
  'util.styleViaAPI',
]);
const forbidden = new Set(['__proto__', 'constructor', 'prototype', 'toString']);

export function createApiInvoker(api, {runtimeId, extensionRoot, isRuntimeSender, owns}) {
  const isExtensionUrl = url => typeof url === 'string' && url.startsWith(extensionRoot);
  return (m, sender) => {
    if (!isRuntimeSender(sender) || sender?.id !== runtimeId ||
        typeof m.path !== 'string' || !m.path || (m.args !== undefined && !Array.isArray(m.args))) {
      throw new Error('Invalid API request');
    }
    const tabUrl = sender.tab?.url || sender.tab?.pendingUrl || '';
    const trusted = isExtensionUrl(sender.url) &&
      (sender.tab ? isExtensionUrl(tabUrl) : !(sender.frameId > 0));
    if (!trusted) {
      if (m.path === 'tabs.set') return null;
      if (!CONTENT_API_ALLOWLIST.has(m.path)) {
        throw new Error(`Blocked content-script access to API.${m.path}`);
      }
      if (m.path === 'styles.getSectionsByUrl' &&
          !canReadStyleUrl(m.args?.[0], sender, isExtensionUrl)) {
        throw new Error('Blocked content-script cross-origin style lookup');
      }
    }
    let method = api;
    for (const part of m.path.split('.')) {
      if (!method || typeof method !== 'object' || forbidden.has(part) || !owns(method, part)) {
        throw new Error(`Unknown API.${m.path}`);
      }
      method = method[part];
    }
    if (typeof method !== 'function') throw new Error(`Unknown API.${m.path}`);
    return Reflect.apply(method, {msg: m, sender}, m.args || []) ?? null;
  };
}

function parseUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function canReadStyleUrl(targetUrl, sender, isExtensionUrl) {
  if (isExtensionUrl(targetUrl)) return isExtensionUrl(sender.url);
  const target = parseUrl(targetUrl);
  if (!target) return false;
  if (target.protocol === 'about:') return true;
  const allowed = new Set();
  for (const raw of [sender.origin, sender.url, sender.tab?.url]) {
    const url = parseUrl(raw);
    if (!url) continue;
    if (url.protocol === 'https:' || url.protocol === 'http:') allowed.add(url.origin);
    else if (url.protocol === 'file:') allowed.add('file:');
    else if (url.protocol === 'blob:') {
      const inner = parseUrl(url.pathname);
      if (inner && (inner.protocol === 'https:' || inner.protocol === 'http:')) {
        allowed.add(inner.origin);
      }
    }
  }
  const key = target.protocol === 'file:' ? 'file:' : target.origin;
  return key !== 'null' && allowed.has(key);
}
