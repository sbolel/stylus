const MAX_STYLE_BYTES = 2 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30e3;

/** The router supplies the authenticated sender. Only a top-level installer can submit a URL. */
export default async function download(value) {
  if (!__.MANUAL_INSTALLS) throw new Error('Remote style downloads are disabled');
  const sender = this?.sender;
  const installer = chrome.runtime.getURL('install-usercss.html');
  const tabUrl = sender?.tab?.url || sender?.tab?.pendingUrl || '';
  if (sender?.id !== chrome.runtime.id || sender.frameId !== 0 ||
      sender.url?.split(/[?#]/, 1)[0] !== installer ||
      tabUrl.split(/[?#]/, 1)[0] !== installer) {
    throw new Error('Open the extension installer in a tab to download a style');
  }
  const url = parseUrl(value);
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
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Style download failed: HTTP ${response.status}`);
  return readBoundedText(response);
}

function parseUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

async function readBoundedText(response) {
  const length = Number(response.headers?.get('content-length'));
  if (length > MAX_STYLE_BYTES) throw new Error('Style download exceeds size limit');
  if (!response.body?.getReader) {
    const fullText = await response.text();
    if (new TextEncoder().encode(fullText).byteLength > MAX_STYLE_BYTES) {
      throw new Error('Style download exceeds size limit');
    }
    return fullText;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = '';
  for (let step; !(step = await reader.read()).done;) {
    total += step.value.byteLength;
    if (total > MAX_STYLE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error('Style download exceeds size limit');
    }
    out += decoder.decode(step.value, {stream: true});
  }
  return out + decoder.decode();
}

function isPublicHostname(hostname) {
  // URL has canonicalized IPv4 literals. IPv6 literals retain their brackets.
  const host = hostname.replace(/\.$/, '').toLowerCase();
  return host.includes('.') && !host.startsWith('[') && !/^\d+(?:\.\d+){3}$/.test(host)
    && !host.endsWith('.localhost') && !host.endsWith('.local')
    && !host.endsWith('.internal') && !host.endsWith('.home.arpa');
}
