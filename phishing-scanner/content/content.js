/**
 * content/content.js
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS FILE DOES
 * ─────────────────────────────────────────────────────────────────────────────
 * This is the "glue layer" of the extension.  It is the final content script
 * that Chrome injects into the page.  Its four responsibilities are:
 *
 *   1. SCAN  — call scanPage() (defined in scanner/scanner.js) to analyse the
 *              live DOM and get back a ScanResult object containing all findings.
 *
 *   2. STORE — persist the ScanResult into chrome.storage.session so that the
 *              popup (popup/popup.js) can read it when the user clicks the icon.
 *
 *   3. BADGE — update the little number badge on the toolbar icon so the user
 *              gets instant feedback without having to open the popup.
 *
 *   4. HIGHLIGHT — visually mark the suspicious content directly on the page:
 *              keyword phrases get a coloured background, suspicious links get a
 *              wavy underline.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW THIS SCRIPT IS INVOKED — ON-DEMAND INJECTION
 * ─────────────────────────────────────────────────────────────────────────────
 * This script is NO LONGER listed in the "content_scripts" section of
 * manifest.json.  Previously, Chrome would auto-inject it into every page the
 * user visited.  That had two downsides:
 *
 *   1. Privacy — the scanner was reading every page's DOM even when the user
 *      had no intention of scanning it.
 *   2. Performance — three JS files were injected on every page load, even for
 *      pages that are obviously safe.
 *
 * Instead, popup.js now injects this script on demand using:
 *
 *   chrome.scripting.executeScript({ target: { tabId }, files: ['content/content.js'] })
 *
 * This call is made ONLY when the user clicks "Scan This Page" in the popup.
 * The "scripting" permission in manifest.json grants the popup the right to do
 * this.  The injection order is:
 *
 *   1. scanner/rules.js    — defines the rule functions
 *   2. scanner/scanner.js  — defines scanPage(), depends on rules.js
 *   3. content/content.js  — (this file) calls scanPage(), depends on both
 *
 * Each file is injected and fully executed before the next one starts, so the
 * globals this file needs are always available by the time it runs.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DEPENDENCIES
 * ─────────────────────────────────────────────────────────────────────────────
 * This file relies on two globals that MUST already be defined before it runs:
 *
 *   • checkKeywords, checkURLs, checkSenderDomain  ← from scanner/rules.js
 *   • scanPage                                     ← from scanner/scanner.js
 *
 * popup.js injects them in that order (see above), so by the time this file
 * executes, both earlier files have already run and their functions are
 * available as globals.  There are no `import` statements because browser
 * content scripts do not support ES module syntax by default.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * KEY CS CONCEPT — EVENT-DRIVEN PROGRAMMING
 * ─────────────────────────────────────────────────────────────────────────────
 * This script does NOT register an event listener and wait.  Instead it runs
 * immediately, top-to-bottom, as a single synchronous "event".  The event that
 * triggers it is the popup calling chrome.scripting.executeScript.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * KEY CS CONCEPT — THE ISOLATED WORLD
 * ─────────────────────────────────────────────────────────────────────────────
 * Content scripts run in an "isolated world".  This means:
 *
 *   • We CAN read and modify the DOM (document, window.location, etc.) — the
 *     same DOM tree the page's own JavaScript uses.
 *
 *   • We CANNOT access the page's own JavaScript variables or functions.
 *     If a banking site defines `window.accountBalance = 42`, our script cannot
 *     read that variable.  The page's JS context and our JS context are
 *     completely separate, even though they share the same DOM.
 *
 *   • Chrome extension APIs (chrome.storage, chrome.action, etc.) are available
 *     to us here but NOT to the page's own JavaScript.
 *
 * This separation is a security boundary — it prevents malicious web pages from
 * tampering with extension code, and prevents extension code from accidentally
 * (or intentionally) leaking into page scope.
 *
 * MDN reference: https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Content_scripts#content_script_environment
 */

// =============================================================================
// SECTION 1 — MAIN FLOW
// =============================================================================
// This code runs immediately when the script is injected.

// ── Double-inject guard ───────────────────────────────────────────────────────
//
// WHY IS THIS GUARD NEEDED?
//   If the user clicks "Scan This Page" more than once without closing the
//   popup, popup.js will call executeScript again and inject this script a
//   second time into the same tab.  Without a guard that would:
//     • Run the scanner twice, doubling the work.
//     • Call highlightFindings() again on already-highlighted nodes, wrapping
//       <span> elements inside more <span> elements and corrupting the layout.
//
// HOW DOES THE GUARD WORK?
//   `window` is the global scope of the page's tab.  Content scripts share the
//   same `window` object across multiple injections, so a flag set here on the
//   first injection is still present on the second injection.
//
//   We store the URL that was scanned in `window.__phishScanDoneUrl`.  On each
//   injection we compare that stored URL to the current `window.location.href`.
//   If they match, the same page has already been scanned and we bail out.
//   If they differ, the user has navigated to a new page (or a new email inside
//   a single-page webmail app like Gmail or Outlook Web) and we run a fresh scan.
//
// WHY URL COMPARISON INSTEAD OF A BOOLEAN FLAG?
//   Webmail clients (Gmail, Outlook Web) are single-page applications (SPAs).
//   When you click from one email to another the browser does NOT perform a full
//   page navigation — the existing `window` object persists with all its
//   properties intact.  A simple boolean `window.__phishScanDone = true` would
//   therefore block scanning of every email after the first one in the session.
//
//   Storing the scanned URL and re-checking it on every injection means:
//     • Clicking "Scan This Page" twice on the same email → second click is a no-op.
//     • Clicking "Scan This Page" on a different email   → fresh scan runs correctly.
//
//   A full page navigation also works correctly: navigation creates a new window
//   object, so `window.__phishScanDoneUrl` is undefined and the scan always runs.
if (window.__phishScanDoneUrl === window.location.href) {
  // This exact URL has already been scanned in this window — nothing to do.
  // eslint-disable-next-line no-console
  console.log('[Phishing Scanner] content.js: scan already done for this URL, skipping.');
  // Wrap in a void expression so the script exits cleanly without a syntax
  // error (top-level `return` is not valid in a plain script context).
  void 0;
} else {

// Step 1 — Run the scan.
// scanPage() (defined in scanner/scanner.js) reads the DOM and runs all
// three rule functions.  It returns a ScanResult object.
const result = scanPage();

// Step 2 — Send the result to the background service worker.
//
// WHY SEND A MESSAGE INSTEAD OF CALLING chrome.action / chrome.storage DIRECTLY?
//   Content scripts run inside the webpage's context.  Chrome restricts which
//   extension APIs they can call:
//     • chrome.action  (badge updates) is NOT available in content scripts.
//     • chrome.storage.session can be blocked by some pages' Content Security
//       Policy (CSP) headers.
//
//   The correct MV3 pattern is to use chrome.runtime.sendMessage() to hand the
//   result to the BACKGROUND SERVICE WORKER (background.js), which runs in the
//   extension's own trusted context and has full access to both APIs.
//
//   Think of it like delegation: the content script does the scanning work, then
//   passes the results to a specialist (the background worker) to handle storage
//   and UI updates.
//
// chrome.runtime.sendMessage({ type, payload }) sends a one-off message.
// The background worker's onMessage listener receives it.
chrome.runtime.sendMessage({ type: 'SCAN_RESULT', payload: result }, (response) => {
  // chrome.runtime.lastError must be checked inside the callback to suppress
  // the "Could not establish connection" warning that appears if the background
  // worker is not yet awake (it wakes on first message, so the first page load
  // after installing the extension may occasionally miss the badge update —
  // reloading the tab fixes it).
  if (chrome.runtime.lastError) {
    console.warn('[Phishing Scanner] sendMessage failed:', chrome.runtime.lastError.message);
  }
});

// Step 3 — Highlight suspicious content on the page immediately.
// Highlighting is pure DOM work — it does not need storage or the background.
highlightFindings(result.findings);

// Mark this URL as scanned.  Storing the URL (instead of a simple boolean)
// means that navigating to a different email in a single-page webmail app
// (Gmail, Outlook Web) will correctly allow a fresh scan, because the new
// email's URL will not match the stored one.
window.__phishScanDoneUrl = window.location.href;

} // end of double-inject guard else-block

// =============================================================================
// SECTION 2 — highlightFindings()
// =============================================================================

/**
 * highlightFindings(findings)
 *
 * Visually marks two categories of finding directly on the page:
 *
 *   1. KEYWORD findings — wraps matching text in a <span> with a coloured
 *      background so the suspicious phrase is highlighted in place.
 *
 *   2. URL / SENDER findings — adds a CSS class to matching <a> elements so
 *      they receive a wavy underline indicating a suspicious link.
 *
 * @param {Finding[]} findings — array of Finding objects from scanPage()
 */
function highlightFindings(findings) {
  // Guard: if document.body doesn't exist (e.g. the script somehow ran on a
  // non-HTML resource like a PDF, or the page is unusually structured), bail
  // out immediately rather than throwing a TypeError.
  if (!document.body) {
    return;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PART A — Keyword highlighting via TreeWalker
  // ─────────────────────────────────────────────────────────────────────────

  // Pull out only the keyword findings.  We need to do text-node walking for
  // these, which is a separate operation from the link highlighting below.
  const keywordFindings = findings.filter(
    (f) => f.ruleCategory === 'keyword',
  );

  if (keywordFindings.length > 0) {
    // WHAT IS A TreeWalker?
    //   A TreeWalker is a DOM API that lets you iterate ("walk") over nodes in
    //   a subtree one at a time.  It is the right tool here because:
    //
    //   WHY NOT innerHTML.replace?
    //     Replacing innerHTML would:
    //       (a) Re-parse the entire HTML, wiping out all existing event
    //           listeners attached to DOM elements — a silent, hard-to-debug
    //           bug.
    //       (b) Create an XSS (cross-site scripting) vulnerability: if the
    //           evidence string contained HTML characters like <, >, or &,
    //           they could be interpreted as markup when re-inserted via
    //           innerHTML.
    //     TreeWalker + createTextNode/createElement is safe because we only
    //     ever create new nodes; we never parse arbitrary strings as HTML.
    //
    //   document.createTreeWalker(root, whatToShow, filter)
    //     root       — start of the subtree to walk (document.body here)
    //     whatToShow — NodeFilter.SHOW_TEXT means only text nodes (not
    //                  elements, comments, etc.) will be visited
    //     filter     — null means accept every text node (no custom filtering
    //                  at the TreeWalker level; we filter manually below)
    //
    //   MDN reference: https://developer.mozilla.org/en-US/docs/Web/API/TreeWalker
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      null,
    );

    // WHY COLLECT ALL TEXT NODES INTO AN ARRAY FIRST?
    //   If we called walker.nextNode() inside the same loop where we mutate the
    //   DOM (by splitting a text node into three pieces), the TreeWalker's
    //   internal position pointer could become confused — it might revisit nodes
    //   we already processed, skip nodes, or loop forever.
    //
    //   Collecting a snapshot of all text nodes BEFORE making any DOM changes
    //   is the safe, correct pattern.  We pay a small memory cost (one array
    //   entry per text node on the page) in exchange for correct behaviour.
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      textNodes.push(node);
    }

    // For each keyword finding, scan every text node for the evidence phrase.
    for (const finding of keywordFindings) {
      // Map finding severity to the appropriate CSS class (defined in
      // content/highlight.css).
      const cssClass =
        finding.severity === 'high'
          ? 'phish-highlight-high'
          : 'phish-highlight-medium';

      for (const textNode of textNodes) {
        // GUARD — skip text nodes whose parent element is a <script> or <style>
        // tag.  Those nodes contain JavaScript source code or CSS rules, not
        // visible text.  Wrapping part of a JS string in a <span> would break
        // the page's own code.
        const parentTag = textNode.parentNode &&
          textNode.parentNode.nodeName
            ? textNode.parentNode.nodeName.toUpperCase()
            : '';
        if (parentTag === 'SCRIPT' || parentTag === 'STYLE') {
          continue;
        }

        wrapTextNode(textNode, finding.evidence, cssClass);
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PART B — URL and sender link highlighting
  // ─────────────────────────────────────────────────────────────────────────

  // Pull out findings from the 'url' and 'sender' rule categories.
  // Both types record a full URL or email address in finding.evidence.
  const linkFindings = findings.filter(
    (f) => f.ruleCategory === 'url' || f.ruleCategory === 'sender',
  );

  if (linkFindings.length > 0) {
    // Get all anchor elements on the page.
    // We query once and reuse the array for all link findings.
    const anchors = [...document.querySelectorAll('a[href]')];

    for (const finding of linkFindings) {
      for (const el of anchors) {
        // el.href returns the fully resolved absolute URL (the browser
        // resolves relative paths automatically), so we compare it directly
        // to finding.evidence which was also recorded as an absolute URL
        // by scanner.js.
        if (el.href === finding.evidence) {
          // classList.add() safely adds the class without duplicates — if
          // the class is already present, nothing happens.
          el.classList.add('phish-highlight-url');
        }
      }
    }
  }
}

// =============================================================================
// SECTION 3 — wrapTextNode()
// =============================================================================

/**
 * wrapTextNode(textNode, phrase, cssClass)
 *
 * Finds the FIRST occurrence of `phrase` (case-insensitive) inside `textNode`
 * and replaces that text node with three sibling nodes:
 *   1. A plain text node for the text BEFORE the match.
 *   2. A <span> element containing the matched text, styled with `cssClass`.
 *   3. A plain text node for the text AFTER the match.
 *
 * If the phrase is not found in this text node, nothing is changed.
 *
 * @param {Text}   textNode — a DOM Text node (type 3 in the DOM Node spec)
 * @param {string} phrase   — the phrase to search for (case-insensitive)
 * @param {string} cssClass — the CSS class to apply to the wrapping <span>
 */
function wrapTextNode(textNode, phrase, cssClass) {
  const text = textNode.nodeValue;  // the raw string content of the text node
  const lowerText = text.toLowerCase();
  const lowerPhrase = phrase.toLowerCase();

  // String.prototype.indexOf returns -1 if the phrase is not found.
  // This is our exit condition — no match means no change to the DOM.
  const idx = lowerText.indexOf(lowerPhrase);
  if (idx === -1) return;

  // Split the original text into three portions:
  //   before — everything before the match starts
  //   match  — the matched portion (preserving original casing from the page)
  //   after  — everything after the match ends
  const before = text.slice(0, idx);
  const match  = text.slice(idx, idx + phrase.length);
  const after  = text.slice(idx + phrase.length);

  // Create the <span> that will visually highlight the matched text.
  // We set textContent (not innerHTML) to avoid any XSS risk — the matched
  // text is treated as a plain string, never parsed as HTML markup.
  const span = document.createElement('span');
  span.className = cssClass;
  span.textContent = match;

  // WHAT IS document.createDocumentFragment()?
  //   A DocumentFragment is a lightweight, in-memory container for DOM nodes.
  //   It is NOT part of the live DOM tree — it has no parent element.
  //
  //   WHY IS IT EFFICIENT?
  //   If we inserted `before`, `span`, and `after` into the live DOM one at a
  //   time, the browser would trigger a separate layout recalculation for each
  //   insertion — potentially three reflows for one highlight operation.
  //   By assembling all three nodes into a DocumentFragment first and then
  //   inserting the fragment in a single replaceChild() call, the browser only
  //   needs to perform one reflow.  On pages with many highlights this is a
  //   meaningful performance saving.
  //
  //   When a DocumentFragment is inserted into the DOM, its children are moved
  //   into the target position and the fragment itself becomes empty — it is a
  //   "transparent container" that transfers its contents.
  const frag = document.createDocumentFragment();
  if (before) frag.appendChild(document.createTextNode(before));
  frag.appendChild(span);
  if (after)  frag.appendChild(document.createTextNode(after));

  // Replace the original single text node with the fragment (which expands
  // into the before-text + span + after-text trio).
  // textNode.parentNode is the element that contains this text node.
  textNode.parentNode.replaceChild(frag, textNode);
}
