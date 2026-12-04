/** The router supplies the authenticated sender. Only a top-level installer can submit a URL. */
export default async function download(value) {
  if (!__.MANUAL_INSTALLS) throw new Error('Remote style downloads are disabled');
  const sender = this?.sender;
  const installer = chrome.runtime.getURL('install-usercss.html');
  if (sender?.id !== chrome.runtime.id || sender.frameId !== 0 ||
      sender.url?.split(/[?#]/, 1)[0] !== installer ||
      (sender.tab?.url || sender.tab?.pendingUrl || '').split(/[?#]/, 1)[0] !== installer) {
    throw new Error('Open the extension installer in a tab to download a style');
  }
  const url = typeof value === 'string' && new URL(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
      !isPublicHostname(url.hostname) || !__.INSTALL_ORIGINS.includes(url.origin) ||
      !url.pathname.toLowerCase().endsWith('.user.css')) {
    throw new Error('Unsupported UserCSS download URL');
  }
  const response = await fetch(url.href, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(`Style download failed: HTTP ${response.status}`);
  return response.text();
}

function isPublicHostname(hostname) {
  // URL has canonicalized IPv4 literals. IPv6 literals retain their brackets.
  const host = hostname.replace(/\.$/, '');
  return host.includes('.') && !host.startsWith('[') && !/^\d+(?:\.\d+){3}$/.test(host)
    && !host.endsWith('.localhost') && !host.endsWith('.local');
}
