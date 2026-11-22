// Background service worker.
// - Registers/unregisters the content script per website, only after the user says "Allow".
// - Opens the full-page results view when the on-page banner has no room.
// Stores site names only. Message content is never stored.

const idFor = (origin) => 'ps-' + origin.replace(/[^a-z0-9]/gi, '-');

async function getLists() {
  const { allowedSites = [], blockedSites = [] } = await chrome.storage.local.get([
    'allowedSites', 'blockedSites',
  ]);
  return { allowedSites, blockedSites };
}

async function enableSite(origin, { tabId } = {}) {
  const hasPermission = await chrome.permissions.contains({ origins: [origin + '/*'] });
  if (!hasPermission) throw new Error('Permission not granted');

  const id = idFor(origin);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (existing.length === 0) {
    await chrome.scripting.registerContentScripts([{
      id,
      matches: [origin + '/*'],
      js: ['content/loader.js'],
      runAt: 'document_idle',
      persistAcrossSessions: true,
    }]);
  }

  // Immediately inject into the already-open tab so the user sees results
  // without needing to navigate away and come back.
  // We use activeTab permission (granted when the popup opens) so we don't
  // need "tabs" permission to query by URL.
  if (tabId) {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: ['content/loader.js'],
    }).catch(() => {
      // Tab may have navigated away or be a privileged page — not fatal.
    });
  }

  const { allowedSites, blockedSites } = await getLists();
  await chrome.storage.local.set({
    allowedSites: [...new Set([...allowedSites, origin])],
    blockedSites: blockedSites.filter((o) => o !== origin),
  });
}

async function disableSite(origin, { block, tabId }) {
  const id = idFor(origin);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
  if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [id] });
  await chrome.permissions.remove({ origins: [origin + '/*'] }).catch(() => {});

  // Tell the already-running content script on the active tab to tear itself down
  // (remove all banners and disconnect its MutationObserver).
  // tabId is passed from the popup via siteAccess.js, which knows the active tab.
  if (tabId) {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      func: () => chrome.runtime.sendMessage({ type: 'ps-disable' }),
    }).catch(() => {});
  }

  const { allowedSites, blockedSites } = await getLists();
  await chrome.storage.local.set({
    allowedSites: allowedSites.filter((o) => o !== origin),
    blockedSites: block ? [...new Set([...blockedSites, origin])] : blockedSites,
  });
}

function isValidResult(r) {
  return r && typeof r === 'object' && typeof r.riskLevel === 'string';
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return; // ignore anything not from this extension

  (async () => {
    switch (msg?.type) {
      case 'get-site-status': {
        const { allowedSites, blockedSites } = await getLists();
        return { enabled: allowedSites.includes(msg.origin), blocked: blockedSites.includes(msg.origin) };
      }
      case 'enable-site':
        await enableSite(msg.origin, { tabId: msg.tabId });
        return { ok: true };
      case 'disable-site':
        await disableSite(msg.origin, { block: !!msg.block, tabId: msg.tabId });
        return { ok: true };
      case 'open-details': {
        if (!isValidResult(msg.result)) return { ok: false };
        const id = crypto.randomUUID();
        // session storage: cleared when the browser closes.
        await chrome.storage.session.set({
          ['result:' + id]: { result: msg.result, source: String(msg.source || '') },
        });
        await chrome.tabs.create({ url: chrome.runtime.getURL('results.html?id=' + id) });
        return { ok: true };
      }
      default:
        return { ok: false };
    }
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));

  return true; // keep the channel open for the async response
});
