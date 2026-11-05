/**
 * highlighter.js
 *
 * Locates and highlights a passage in the live DOM.
 *
 * Strategy:
 *  1. Find the element whose innerText contains the passage (from extractor).
 *  2. Use the browser's native window.find() to scroll the passage into view.
 *  3. Wrap the first occurrence with a highlight span for persistent marking.
 *
 * This runs in the content-script context (has access to the live DOM).
 * Page content is treated as untrusted — no eval, no innerHTML assignment
 * from page-derived strings beyond text nodes that already exist.
 */

'use strict';

const HIGHLIGHT_CLASS = 'ps-highlight';
const HIGHLIGHT_STYLE = [
  'background-color: #fef08a',   // yellow-200
  'outline: 2px solid #ca8a04',  // yellow-600
  'border-radius: 2px',
  'padding: 0 2px',
].join('; ');

/**
 * Remove all existing PrivacyShield highlights from the page.
 */
function clearHighlights() {
  const existing = document.querySelectorAll('.' + HIGHLIGHT_CLASS);
  existing.forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    // Replace highlight wrapper with its text node.
    parent.replaceChild(document.createTextNode(el.textContent || ''), el);
    parent.normalize();
  });
}

/**
 * Scroll to the element whose innerText best matches `passage`,
 * and briefly highlight the surrounding container.
 *
 * Uses window.find() as a fast path so the user can see exactly where the
 * passage is even when wrapping individual text nodes would be fragile.
 *
 * @param {string} passage   - the exact passage text returned by the analyzer
 * @returns {boolean}        - true if the passage was found and scrolled to
 */
function scrollToPassage(passage) {
  // Take the first ~120 characters as a search snippet (enough to be unique,
  // short enough that line-wrapped text doesn't confuse window.find).
  const snippet = passage.slice(0, 120).trim();

  // window.find is non-standard but supported in all Chromium browsers.
  // It selects the text range, which the browser scrolls into view.
  const found = window.find(
    snippet,
    false,  // caseSensitive
    false,  // backwards
    true,   // wrapAround
    false,  // wholeWord
    false,  // searchInFrames
    false   // showDialog
  );

  if (found) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const container = range.commonAncestorContainer;
      const el =
        container.nodeType === Node.TEXT_NODE
          ? container.parentElement
          : /** @type {Element} */ (container);

      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Flash the element with a brief pulsing outline.
        const prev = el.getAttribute('style') || '';
        el.setAttribute(
          'style',
          prev + '; outline: 3px solid #2563eb; outline-offset: 3px; transition: outline 0.3s;'
        );
        setTimeout(() => el.setAttribute('style', prev), 2500);
      }
    }
  }

  return found;
}

/**
 * Wrap ALL occurrences of `passage` within the page in highlight spans.
 * Persistent — remains visible until clearHighlights() is called.
 *
 * Operates on Text nodes only; never touches element structure beyond
 * inserting wrapper spans around existing text content.
 *
 * @param {string} passage
 * @returns {number}  number of wrapped occurrences
 */
function wrapPassage(passage) {
  const snippet = passage.slice(0, 150).trim();
  if (!snippet) return 0;

  let count = 0;

  /**
   * @param {Node} node
   */
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const idx = node.textContent ? node.textContent.indexOf(snippet) : -1;
      if (idx === -1) return;

      // Split the text node and wrap the matching portion.
      const before = node.textContent.slice(0, idx);
      const match  = node.textContent.slice(idx, idx + snippet.length);
      const after  = node.textContent.slice(idx + snippet.length);

      const parent = node.parentNode;
      if (!parent) return;

      const span = document.createElement('mark');
      span.className = HIGHLIGHT_CLASS;
      span.setAttribute('style', HIGHLIGHT_STYLE);
      span.textContent = match;

      const frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));
      frag.appendChild(span);
      if (after) frag.appendChild(document.createTextNode(after));

      parent.replaceChild(frag, node);
      count++;
      return; // Stop recursing — node has been replaced.
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = /** @type {Element} */ (node);
      // Don't re-wrap existing highlights.
      if (el.classList && el.classList.contains(HIGHLIGHT_CLASS)) return;
    }

    // Snapshot childNodes because the list may mutate during traversal.
    const children = Array.from(node.childNodes);
    for (const child of children) {
      walk(child);
    }
  }

  walk(document.body);
  return count;
}

if (typeof module !== 'undefined') {
  module.exports = { clearHighlights, scrollToPassage, wrapPassage, HIGHLIGHT_CLASS };
}
