/**
 * background.js
 *
 * WHAT:
 *   A Manifest V3 "service worker" — a background script that runs in the
 *   extension's own context (not inside any webpage).  It handles two jobs
 *   that content scripts cannot do directly:
 *
 *     1. Writing the ScanResult to chrome.storage.session
 *        (content scripts on some pages are blocked from storage access).
 *
 *     2. Updating the toolbar badge via chrome.action
 *        (chrome.action is only available in background/popup contexts,
 *         NOT in content scripts).
 *
 * HOW IT WORKS:
 *   The content script (content.js) calls chrome.runtime.sendMessage() to
 *   pass the ScanResult to this background worker.  This worker receives it
 *   via chrome.runtime.onMessage, then writes to storage and updates the badge.
 *
 * KEY CS CONCEPT — Message Passing:
 *   Different parts of a Chrome extension run in completely separate JavaScript
 *   contexts.  They cannot share variables directly.  Instead they communicate
 *   by passing messages — like sending a letter.  The sender calls sendMessage()
 *   with a payload object; the receiver registers an onMessage listener and
 *   acts on whatever arrives.
 *
 *   Chrome Docs: https://developer.chrome.com/docs/extensions/mv3/messaging/
 */

const BADGE_COLOURS = {
  high:   '#dc2626',
  medium: '#f97316',
  low:    '#facc15',
  none:   '#16a34a',
};

/**
 * Listen for messages from content scripts.
 *
 * Every message we handle has the shape:
 *   { type: 'SCAN_RESULT', payload: <ScanResult object> }
 *
 * sendResponse is called to acknowledge receipt (required to keep the message
 * channel open when using async operations).
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'SCAN_RESULT') return;

  const result = message.payload;
  const tabId  = sender.tab && sender.tab.id;

  // --- Update the badge ---
  // chrome.action.setBadgeText requires a tabId when called from a background
  // worker so that the badge updates only for the specific tab that was scanned.
  if (tabId !== undefined) {
    chrome.action.setBadgeText({
      tabId,
      text: result.findings.length > 0 ? String(result.findings.length) : '',
    });
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: BADGE_COLOURS[result.riskLevel] ?? BADGE_COLOURS.none,
    });
  }

  // --- Persist to session storage ---
  // We store under 'scanResult' (a single shared key) — simple and sufficient
  // for a single-user extension.  The popup always reads the most recent result.
  chrome.storage.session.set({ scanResult: result }, () => {
    if (chrome.runtime.lastError) {
      console.warn('[Phishing Scanner BG] storage.set error:', chrome.runtime.lastError.message);
      sendResponse({ ok: false });
    } else {
      console.log('[Phishing Scanner BG] stored result, riskLevel:', result.riskLevel);
      sendResponse({ ok: true });
    }
  });

  // Return true to tell Chrome we will call sendResponse asynchronously
  // (required whenever the response is sent inside a callback).
  return true;
});
