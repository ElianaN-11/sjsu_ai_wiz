/**
 * background.js — PrivacyShield Service Worker (Manifest V3)
 *
 * Responsibilities:
 *  - Open the onboarding page on first install.
 *  - Respond to messages from the popup requesting analysis.
 *  - Forward highlight/scroll requests to the active content script.
 *  - Receive PS_GUIDANCE_DETECTED from signup-detector.js when consent links
 *    are found on a sign-up page, store the tab ID in session storage, and
 *    attempt to open the popup (badge only — popup auto-open requires user gesture).
 *
 * The service worker does NOT auto-scan pages on navigation.
 * Analysis happens only when the user explicitly presses "Analyze this page."
 */

'use strict';

// ── First install: open onboarding ──────────────────────────────────────────
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.storage.local.get({ privacyShieldOnboarded: false }, (result) => {
      if (!result.privacyShieldOnboarded) {
        chrome.tabs.create({
          url: chrome.runtime.getURL('onboarding/onboarding.html'),
        });
      }
    });
  }
});

// ── Guidance session storage ─────────────────────────────────────────────────
// Maps tabId → true for tabs where signup-detector found consent links.
// Stored in memory (service worker); popup checks this on open.
const guidanceTabs = new Map();

// ── Message router ───────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  switch (message.type) {
    // signup-detector.js reports: "I found consent links on this tab."
    case 'PS_GUIDANCE_DETECTED': {
      const tabId = sender && sender.tab && sender.tab.id;
      if (tabId) {
        guidanceTabs.set(tabId, true);
        // Set a badge so the user knows the extension has something to show.
        chrome.action.setBadgeText({ text: '!', tabId });
        chrome.action.setBadgeBackgroundColor({ color: '#2563eb', tabId });
      }
      return false;
    }

    // Popup asks: "does the current tab have a guidance session?"
    case 'PS_CHECK_GUIDANCE': {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.id) {
          sendResponse({ hasGuidance: false });
          return;
        }
        // Also ask the content script directly in case the service worker
        // was restarted and guidanceTabs was cleared.
        if (guidanceTabs.has(tab.id)) {
          sendResponse({ hasGuidance: true, tabId: tab.id });
          return;
        }
        // Fallback: ask the still-running content script.
        chrome.tabs.sendMessage(
          tab.id,
          { type: 'PS_CHECK_GUIDANCE' },
          (resp) => {
            const hasGuidance = !!(resp && resp.hasGuidance);
            if (hasGuidance) guidanceTabs.set(tab.id, true);
            sendResponse({ hasGuidance, tabId: tab.id });
          }
        );
      });
      return true; // async
    }

    // Popup Scan button: forward PS_HIGHLIGHT_LINKS to the tab's content script.
    case 'PS_HIGHLIGHT_LINKS': {
      const { tabId } = message;
      if (!tabId) { sendResponse({ ok: false }); return false; }
      chrome.tabs.sendMessage(tabId, { type: 'PS_HIGHLIGHT_LINKS' }, (resp) => {
        sendResponse(resp || { ok: false });
      });
      return true; // async
    }

    // The popup asks: "are we ready to analyze this tab?"
    case 'PS_CHECK_READY': {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.id) {
          sendResponse({ ready: false, reason: 'no_tab' });
          return;
        }
        const url = tab.url || '';
        // Cannot inject into chrome:// or extension pages.
        if (
          url.startsWith('chrome://') ||
          url.startsWith('chrome-extension://') ||
          url.startsWith('about:')
        ) {
          sendResponse({ ready: false, reason: 'restricted_url' });
          return;
        }
        sendResponse({ ready: true, tabId: tab.id, url });
      });
      return true; // keep channel open for async response
    }

    // The popup says: "inject and run analysis on tab X".
    case 'PS_ANALYZE': {
      const { tabId } = message;
      if (!tabId) {
        sendResponse({ ok: false, error: 'no_tabId' });
        return false;
      }

      // Inject the content script then ask it to extract.
      chrome.scripting.executeScript(
        {
          target: { tabId },
          files: ['content.js'],
        },
        () => {
          if (chrome.runtime.lastError) {
            sendResponse({
              ok: false,
              error: chrome.runtime.lastError.message,
            });
            return;
          }
          // Ask the content script to extract and return paragraphs.
          chrome.tabs.sendMessage(
            tabId,
            { type: 'PS_EXTRACT' },
            (response) => {
              sendResponse(response || { ok: false, error: 'no_response' });
            }
          );
        }
      );
      return true;
    }

    // The popup asks the content script to highlight a passage.
    case 'PS_HIGHLIGHT': {
      const { tabId, passage } = message;
      if (!tabId || !passage) {
        sendResponse({ ok: false });
        return false;
      }
      chrome.tabs.sendMessage(
        tabId,
        { type: 'PS_SCROLL_TO', passage },
        (response) => {
          sendResponse(response || { ok: false });
        }
      );
      return true;
    }

    // The popup asks the content script to clear all highlights.
    case 'PS_CLEAR_HIGHLIGHTS': {
      const { tabId } = message;
      if (!tabId) return false;
      chrome.tabs.sendMessage(tabId, { type: 'PS_CLEAR' }, () => {});
      return false;
    }

    // signup-detector's inline "🛡️ Scan Terms" button was clicked on the page —
    // treat it like the user opening the popup with guidance intent.
    case 'PS_SCAN_TERMS_LINK': {
      const tabId = sender && sender.tab && sender.tab.id;
      if (tabId) guidanceTabs.set(tabId, true);
      return false;
    }

    default:
      return false;
  }
});
