/**
 * extractor.js
 *
 * Extracts readable text from the current page for analysis.
 *
 * This module runs inside the page context (via the content script).
 * It treats all page text as untrusted input — no content from the page
 * is executed or evaluated.
 *
 * Limitations documented:
 *  - Cannot read text inside iframes from other origins.
 *  - Cannot extract text from images (scanned PDFs rendered as <img>).
 *  - Inline PDF viewers vary; a fallback message is shown when a PDF is detected.
 *  - Shadow DOM content is not traversed.
 *  - JavaScript-rendered text that loads after extraction runs may be missed;
 *    the popup button is user-initiated so most SPAs will be fully rendered by then.
 */

'use strict';

/**
 * Attempt to detect if the page is primarily a PDF viewer.
 * Chrome's built-in PDF viewer uses a specific embed/plugin structure.
 *
 * @returns {boolean}
 */
function isPdfPage() {
  const ct = document.contentType || '';
  if (ct === 'application/pdf') return true;
  // Chrome's PDF viewer embed
  if (document.querySelector('embed[type="application/pdf"]')) return true;
  if (document.querySelector('embed[name="plugin"]')) return true;
  return false;
}

/**
 * Walk the DOM and collect visible text paragraphs.
 * Returns an array of { text: string, node: Element } objects.
 * Skips script, style, noscript, and hidden elements.
 *
 * @returns {Array<{text: string, element: Element}>}
 */
function extractParagraphs() {
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE',
    'HEAD', 'META', 'LINK', 'OBJECT', 'IFRAME',
  ]);

  const paragraphs = [];

  /**
   * @param {Node} node
   */
  function walk(node) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = /** @type {Element} */ (node);
      if (SKIP_TAGS.has(el.tagName)) return;

      // Skip visually hidden elements (aria-hidden, display:none, visibility:hidden).
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return;
      if (el.getAttribute('aria-hidden') === 'true') return;

      // Treat block-level containers as paragraph boundaries.
      const BLOCK_TAGS = new Set([
        'P', 'LI', 'TD', 'TH', 'BLOCKQUOTE',
        'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'DIV', 'SECTION', 'ARTICLE', 'ASIDE',
        'HEADER', 'FOOTER', 'MAIN',
      ]);

      if (BLOCK_TAGS.has(el.tagName)) {
        // Collect all inner text of this block as one paragraph, then recurse
        // into children so nested blocks also get captured individually.
        const raw = el.innerText || '';
        const text = raw.replace(/\s+/g, ' ').trim();
        if (text.length > 20) {
          paragraphs.push({ text, element: el });
        }
      }

      for (const child of el.children) {
        walk(child);
      }
    }
  }

  walk(document.body);

  // Deduplicate: remove any paragraph whose text is fully contained in a
  // longer paragraph that was already added (parent vs child block).
  const deduped = [];
  for (let i = 0; i < paragraphs.length; i++) {
    const dominated = paragraphs.some(
      (other, j) =>
        j !== i &&
        other.text.length > paragraphs[i].text.length &&
        other.text.includes(paragraphs[i].text)
    );
    if (!dominated) deduped.push(paragraphs[i]);
  }

  return deduped;
}

/**
 * Extract the full plain text of the page for analysis.
 *
 * @returns {{ ok: boolean, text: string, paragraphs: Array<{text:string, element:Element}>, reason?: string }}
 */
function extractPageContent() {
  if (isPdfPage()) {
    return {
      ok: false,
      text: '',
      paragraphs: [],
      reason: 'pdf',
    };
  }

  const paragraphs = extractParagraphs();
  const text = paragraphs.map((p) => p.text).join('\n');

  if (text.trim().length < 200) {
    return {
      ok: false,
      text,
      paragraphs,
      reason: 'insufficient_text',
    };
  }

  return { ok: true, text, paragraphs };
}

if (typeof module !== 'undefined') {
  module.exports = { extractPageContent, extractParagraphs, isPdfPage };
}
