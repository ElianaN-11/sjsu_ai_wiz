/**
 * content.js — PrivacyShield content script
 *
 * Injected on demand (by the background service worker) only when the user
 * explicitly clicks "Analyze this page."  It is NOT injected on every page load.
 *
 * Responsibilities:
 *  - Listen for PS_EXTRACT messages → run extractor → return paragraphs.
 *  - Listen for PS_SCROLL_TO messages → run highlighter.scrollToPassage().
 *  - Listen for PS_CLEAR messages → run highlighter.clearHighlights().
 *
 * Security note:
 *  Page content is treated as untrusted text — it is never eval'd or
 *  written into innerHTML.  Regex patterns in the analyzer are defined in
 *  the extension source, not derived from page content.
 *
 * The script guards against being injected more than once per page load.
 */

'use strict';

// Guard: only register the listener once.
if (!window.__privacyShieldInjected) {
  window.__privacyShieldInjected = true;

  // ── Inline extractor (must work without ES module imports in MV3 content scripts) ──

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE',
    'HEAD', 'META', 'LINK', 'OBJECT', 'IFRAME',
  ]);

  const BLOCK_TAGS = new Set([
    'P', 'LI', 'TD', 'TH', 'BLOCKQUOTE',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'DIV', 'SECTION', 'ARTICLE', 'ASIDE',
    'HEADER', 'FOOTER', 'MAIN',
  ]);

  function isPdfPage() {
    const ct = document.contentType || '';
    if (ct === 'application/pdf') return true;
    if (document.querySelector('embed[type="application/pdf"]')) return true;
    return false;
  }

  function extractParagraphs() {
    const paragraphs = [];

    function walk(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node;
        if (SKIP_TAGS.has(el.tagName)) return;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (el.getAttribute('aria-hidden') === 'true') return;

        if (BLOCK_TAGS.has(el.tagName)) {
          const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
          if (text.length > 20) paragraphs.push({ text });
        }
        for (const child of el.children) walk(child);
      }
    }

    walk(document.body);

    // Deduplicate substrings
    return paragraphs.filter(
      (p, i) =>
        !paragraphs.some(
          (other, j) =>
            j !== i &&
            other.text.length > p.text.length &&
            other.text.includes(p.text)
        )
    );
  }

  // ── Inline highlighter ─────────────────────────────────────────────────────

  const HIGHLIGHT_CLASS = 'ps-highlight';

  function clearHighlights() {
    document.querySelectorAll('.' + HIGHLIGHT_CLASS).forEach((el) => {
      const parent = el.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(el.textContent || ''), el);
      parent.normalize();
    });
  }

  function scrollToPassage(passage) {
    const snippet = passage.slice(0, 120).trim();
    const found = window.find(snippet, false, false, true, false, false, false);
    if (found) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const el =
          container.nodeType === Node.TEXT_NODE
            ? container.parentElement
            : container;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          const prev = el.getAttribute('style') || '';
          el.setAttribute(
            'style',
            prev +
              '; outline: 3px solid #2563eb; outline-offset: 3px; transition: outline 0.4s;'
          );
          setTimeout(() => el.setAttribute('style', prev), 2500);
        }
      }
    }
    return found;
  }

  // ── Message listener ───────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    switch (message.type) {
      case 'PS_EXTRACT': {
        if (isPdfPage()) {
          sendResponse({ ok: false, reason: 'pdf', paragraphs: [] });
          return false;
        }
        const paragraphs = extractParagraphs();
        const totalText = paragraphs.map((p) => p.text).join(' ');
        if (totalText.trim().length < 200) {
          sendResponse({
            ok: false,
            reason: 'insufficient_text',
            paragraphs: [],
          });
          return false;
        }
        // Send only the text strings (elements can't cross message boundary).
        sendResponse({
          ok: true,
          paragraphs: paragraphs.map((p) => ({ text: p.text })),
        });
        return false;
      }

      case 'PS_SCROLL_TO': {
        const found = scrollToPassage(message.passage || '');
        sendResponse({ ok: found });
        return false;
      }

      case 'PS_CLEAR': {
        clearHighlights();
        sendResponse({ ok: true });
        return false;
      }

      default:
        return false;
    }
  });
}
