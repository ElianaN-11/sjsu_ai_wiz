// Grammarly-style per-site choice for the popup.
// Usage in popup.js:   import { initSiteAccess } from './siteAccess.js';
//                      initSiteAccess(document.getElementById('site-access'));
import { getAdapter, supportedSiteNames } from './content/adapters.js';

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

const send = (msg) => chrome.runtime.sendMessage(msg);

export async function initSiteAccess(container) {
  container.replaceChildren();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // tab can be undefined if the popup is opened from the extensions management page.
  let url;
  try { url = tab ? new URL(tab.url) : null; } catch { url = null; }

  if (!url || !/^https?:$/.test(url.protocol)) {
    container.appendChild(el('p', 'PrivacyShield cannot run on this page.'));
    return;
  }

  const origin = url.origin;
  // tabId is needed so the background can target the correct tab when disabling.
  const tabId = tab?.id;

  if (!getAdapter(url.hostname)) {
    container.appendChild(el('p',
      `Automatic checking works on ${supportedSiteNames().join(', ')}. You can still paste a message below.`));
    return;
  }

  const status = await send({ type: 'get-site-status', origin });
  container.appendChild(el('h2', `Check messages on ${url.hostname} automatically?`));

  if (status.enabled) {
    container.appendChild(el('p', 'PrivacyShield is ON for this site.'));
    const off = el('button', 'Turn off for this site', 'ps-btn');
    off.addEventListener('click', async () => {
      await send({ type: 'disable-site', origin, block: false, tabId });
      initSiteAccess(container);
    });
    container.appendChild(off);
    return;
  }

  container.appendChild(el('p', status.blocked
    ? 'PrivacyShield is OFF for this site.'
    : 'PrivacyShield reads only the message you have open — not your inbox or any other email. Your message text is never stored or sent to any cloud service. Analysis runs on your device; if a deeper check is needed, the text is sent only to a local server on your own computer.'));

  const allow = el('button', 'Allow', 'ps-btn ps-primary');
  // permissions.request must run directly inside the click handler (user gesture).
  allow.addEventListener('click', async () => {
    const granted = await chrome.permissions.request({ origins: [origin + '/*'] });
    if (granted) await send({ type: 'enable-site', origin, tabId });
    else await send({ type: 'disable-site', origin, block: true, tabId });
    initSiteAccess(container);
  });

  const deny = el('button', "Don't allow", 'ps-btn');
  deny.addEventListener('click', async () => {
    await send({ type: 'disable-site', origin, block: true, tabId });
    initSiteAccess(container);
  });

  container.append(allow, deny);
}
