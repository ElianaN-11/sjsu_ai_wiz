/**
 * scanner/scanner.js
 *
 * WHAT:
 *   This file is the bridge between the live webpage and the rules engine.
 *   It does three things:
 *     1. Reads content from the page using DOM APIs (extractBodyText, extractLinks,
 *        extractSenderText).
 *     2. Passes that content to the three rule functions from rules.js.
 *     3. Combines the findings, computes a risk score, and returns a structured
 *        ScanResult object that content.js can store and popup.js can display.
 *
 * DEPENDS ON:
 *   scanner/rules.js — MUST be loaded before this file.
 *
 *   HOW CONTENT-SCRIPT LOADING ORDER WORKS:
 *   Chrome extension content scripts listed in manifest.json's "content_scripts"
 *   array are injected into the page in order.  If the order is:
 *     ["scanner/rules.js", "scanner/scanner.js", "content/content.js"]
 *   then by the time scanner.js runs, rules.js has already executed and its
 *   functions (checkKeywords, checkURLs, checkSenderDomain) are available as
 *   plain globals on the shared content-script scope.  This is why there is no
 *   `import` or `require` statement here — the globals are already defined.
 *
 * KEY CS CONCEPT — DOM APIs and the Browser Object Model (BOM):
 *   The DOM (Document Object Model) is the browser's tree-shaped representation
 *   of the HTML on a page.  Every HTML element (a <p>, a <div>, an <a>) is a
 *   Node in that tree.  JavaScript can read and modify any Node through the
 *   global `document` object.
 *
 *   The BOM (Browser Object Model) is a broader set of browser-provided globals:
 *   `window`, `navigator`, `location`, `history`.  `window.location.href` (used
 *   in scanPage) is a BOM property — it tells you the full URL of the current page.
 *
 *   MDN introduction to the DOM:
 *   https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model/Introduction
 *
 * EXPORTS:
 *   scanPage() → ScanResult
 *
 * ScanResult shape:
 *   {
 *     url        : string   — window.location.href of the scanned page
 *     scannedAt  : string   — ISO 8601 timestamp (e.g. "2025-11-02T03:00:00.000Z")
 *     riskScore  : number   — weighted sum of finding severities
 *     riskLevel  : string   — "none" | "low" | "medium" | "high"
 *     findings   : Finding[] — every finding returned by the three rule functions
 *     rawExtract : {
 *       bodyText   : string
 *       links      : { displayText: string, href: string }[]
 *       senderText : string
 *     }
 *   }
 */

// ---------------------------------------------------------------------------
// Section 1 — DOM extraction helpers
// ---------------------------------------------------------------------------

/**
 * extractBodyText()
 *
 * Returns the visible text content of the page, trimmed and capped at 50,000
 * characters.
 *
 * @returns {string}
 *
 * innerText vs textContent — what is the difference?
 * ---------------------------------------------------
 * Both properties return the text inside an element, but they behave
 * differently with hidden content:
 *
 *   `innerText`   is "layout-aware".  It only returns text that is actually
 *                 visible to the user — it respects CSS rules like
 *                 `display: none` and `visibility: hidden`.  It also
 *                 collapses whitespace the same way a browser renders it.
 *                 This is what we want for phishing detection, because we
 *                 want to analyse the text the user actually reads.
 *
 *   `textContent` returns ALL text in the subtree, including text inside
 *                 hidden elements, <script> tags, and <style> blocks.  It is
 *                 faster (no layout pass needed) but includes noise we do not
 *                 want (e.g. JavaScript source code, CSS rules).
 *
 *   We prefer `innerText` and fall back to `textContent` only if innerText is
 *   not available (it is defined in all modern browsers, but this guard future-
 *   proofs the code).
 *
 * WHY CAP AT 50,000 CHARACTERS?
 *   Some pages (news articles, social media feeds) can contain hundreds of
 *   thousands of characters.  Scanning the full text would waste CPU time
 *   doing string searches on content that is very unlikely to be a phishing
 *   indicator buried deep in the page.  50,000 characters covers roughly the
 *   first 7,000–8,000 words — more than enough for any phishing email or login
 *   page rendered in a webview.
 */
function extractBodyText() {
  // Guard: if document.body doesn't exist (e.g. the page is still loading, or
  // it is a non-HTML resource like a PDF), return an empty string rather than
  // throwing a TypeError.
  if (!document.body) {
    return '';
  }

  // Use innerText (layout-aware); fall back to textContent if innerText is
  // somehow undefined.  The `??` (nullish coalescing) operator returns the
  // right-hand side only when the left-hand side is null or undefined — it
  // does NOT trigger for an empty string, which is fine here.
  const raw = document.body.innerText ?? document.body.textContent ?? '';

  // .trim() removes leading and trailing whitespace (spaces, newlines, tabs).
  // .slice(0, 50000) caps the string at 50,000 characters.
  return raw.trim().slice(0, 50_000);
}

/**
 * extractLinks()
 *
 * Returns an array of { displayText, href } objects for every hyperlink on the
 * page that has a navigable href.  mailto: and javascript: pseudo-links are
 * excluded because they are not URLs the rule engine can analyse.
 *
 * @returns {{ displayText: string, href: string }[]}
 *
 * HOW querySelectorAll WORKS:
 *   `document.querySelectorAll(selector)` accepts any valid CSS selector and
 *   returns every matching element in the document.
 *
 *   The selector we use is  'a[href]'
 *     `a`      matches all <a> elements (anchor tags).
 *     `[href]` is a CSS ATTRIBUTE SELECTOR — it restricts the match to only
 *              those <a> elements that have an `href` attribute present (even
 *              if its value is empty).  Without this filter we would also pick
 *              up anchor tags used purely as named anchors (#section-heading),
 *              which have no destination URL.
 *
 * WHAT IS A NodeList?
 *   querySelectorAll does NOT return a plain JavaScript Array.  It returns a
 *   NodeList — a live (or sometimes static) collection type defined by the DOM
 *   specification.  A NodeList is iterable (you can use for...of on it) but it
 *   does NOT have Array methods like .map(), .filter(), or .reduce().
 *
 *   WHY DO WE SPREAD IT INTO AN ARRAY?
 *   The spread syntax `[...nodeList]` copies every item from the NodeList into
 *   a brand-new Array, giving us access to the full Array API.  This is the
 *   idiomatic modern way to convert a NodeList.  An older alternative is
 *   `Array.from(nodeList)` — both are equivalent.
 */
function extractLinks() {
  // querySelectorAll returns a static NodeList for this selector.
  // Spread into an Array so we can use .map() and .filter().
  const anchors = [...document.querySelectorAll('a[href]')];

  return anchors
    .map((el) => ({
      // el.innerText.trim() gives the human-visible label of the link, e.g.
      // "Click here" or "paypal.com".  We trim to remove surrounding whitespace.
      displayText: (el.innerText || '').trim(),

      // el.href returns the FULLY RESOLVED absolute URL (not the raw attribute
      // value).  For example, if the HTML says href="/login" on the page
      // https://evil.com, el.href returns "https://evil.com/login".  This is
      // exactly what we need for consistent URL parsing in checkURLs().
      href: el.href,
    }))
    .filter((link) => {
      // Exclude mailto: links (they open an email client, not a web page).
      // Exclude javascript: pseudo-URLs (they run code, not navigate anywhere).
      // Exclude empty hrefs that slipped through.
      const h = link.href;
      return h && !h.startsWith('mailto:') && !h.startsWith('javascript:');
    });
}

/**
 * extractSenderText()
 *
 * Searches the visible page text for common email-header labels — "From:",
 * "Sender:", and "Reply-To:" — and returns the text in the ~200 characters
 * immediately following each label.  All found snippets are joined with
 * newlines into one string.
 *
 * @returns {string}
 *
 * WHY THIS APPROACH?
 *   Phishing pages are often rendered webmail views (Gmail, Outlook Web, etc.)
 *   or HTML emails opened in a browser.  In both cases the raw email headers
 *   are not exposed as structured DOM elements — they appear as ordinary text
 *   somewhere in the body.  The most reliable cross-platform strategy is
 *   therefore to search the full body text for the label strings and grab
 *   what follows them.
 *
 *   We look for each label with a case-insensitive comparison
 *   (text.toLowerCase()) so that "FROM:", "from:", and "From:" are all matched.
 *
 *   We extract 200 characters after the label because that is enough to capture
 *   one or two email addresses without pulling in unrelated page content.
 */
function extractSenderText() {
  if (!document.body) {
    return '';
  }

  const snippets = [];

  // ── Email-client-specific selectors ────────────────────────────────────────
  //
  // Generic label searching (see below) is unreliable on Gmail and Outlook Web
  // because those apps render the sender address in specific DOM elements rather
  // than as plain "From: ..." text in the visible body.  We query those elements
  // directly first, before falling back to the generic approach.
  //
  // HOW TO FIND THESE SELECTORS:
  //   Open the email client in Chrome, open DevTools (F12), click the Inspector
  //   tab, hover over the sender address in the email, and note the element's
  //   class or data attribute.  These selectors were chosen because they target
  //   the sender name/address region specifically and are stable across common
  //   Gmail and Outlook Web versions.

  // Gmail — the sender address appears inside an element with class "go".
  // The .go span is a direct child of the message header area and contains
  // only the "From" address value (not a label), making it safe to push directly.
  const gmailSender = document.querySelector('.go');
  if (gmailSender) {
    const text = (gmailSender.innerText || '').trim();
    if (text) snippets.push(text);
  }

  // Outlook Web — the sender block lives inside a <div> with the
  // data-testid attribute "emailRecipientSection".
  // We grab all text from that element, which includes the "From" value.
  const outlookSender = document.querySelector('[data-testid="emailRecipientSection"]');
  if (outlookSender) {
    const text = (outlookSender.innerText || '').trim();
    if (text) snippets.push(text);
  }

  // ── Generic label search (fallback) ────────────────────────────────────────
  //
  // For any other rendered email view (e.g. a forwarded email opened as a
  // webpage, or a less common webmail client), we search the visible body text
  // for the standard email-header label strings: "From:", "Sender:", "Reply-To:".

  // We reuse innerText (layout-aware) for the same reasons as extractBodyText.
  // We cap at 50,000 chars to avoid scanning an unnecessarily large string.
  const fullText = (document.body.innerText ?? document.body.textContent ?? '')
    .slice(0, 50_000);

  // Lower-case version used only for label searching; we extract from the
  // original `fullText` so the email addresses keep their original casing.
  const lowerText = fullText.toLowerCase();

  // The labels we recognise as header-field markers.
  const LABELS = ['from:', 'sender:', 'reply-to:'];

  for (const label of LABELS) {
    // String.prototype.indexOf returns -1 if the label is not found, or the
    // index of the first character of the match.
    const idx = lowerText.indexOf(label);
    if (idx !== -1) {
      // Start extracting just after the label itself ends.
      const start = idx + label.length;
      // Grab up to 200 characters after the label.
      const snippet = fullText.slice(start, start + 200).trim();
      if (snippet) {
        snippets.push(snippet);
      }
    }
  }

  // Join all found snippets with a newline.  If no labels were found, this
  // produces an empty string — checkSenderDomain handles that gracefully.
  return snippets.join('\n');
}

// ---------------------------------------------------------------------------
// Section 2 — Risk scoring
// ---------------------------------------------------------------------------

/**
 * computeRiskScore(findings)
 *
 * Converts an array of Finding objects into a numeric score and a human-
 * readable risk level.
 *
 * @param {{ severity: string }[]} findings
 * @returns {{ score: number, level: string }}
 *
 * WHY WEIGHTED SCORING INSTEAD OF COUNTING?
 *   Not all findings carry the same urgency.  A single "unusual sign-in
 *   activity" (high-severity keyword) is far more alarming than three
 *   "limited time offer" phrases (medium-severity).  Assigning weights
 *   (high = 3 pts, medium = 1 pt, low = 0 pts) means the risk level
 *   reflects the nature of the findings, not just their quantity.
 *
 *   The thresholds were chosen so that:
 *     - A page needs at least TWO medium findings (2 pts) to reach "low" risk.
 *     - Two high findings (6 pts) push the page to "medium" risk.
 *     - Three or more high findings (9+ pts) trigger "high" risk.
 *     A single ambiguous signal is no longer enough to colour the whole page.
 *
 * SEVERITY POINT VALUES:
 *   "high"   → 3 points
 *   "medium" → 1 point
 *   "low"    → 0 points  (included for completeness; no current rule emits low)
 *
 * RISK LEVEL THRESHOLDS:
 *   0–1 pts  → "none"
 *   2–5 pts  → "low"
 *   6–8 pts  → "medium"
 *   9+ pts   → "high"
 */
function computeRiskScore(findings) {
  // POINT VALUES — defined as constants so the numbers are self-documenting.
  const POINTS = { high: 3, medium: 1, low: 0 };

  // Array.prototype.reduce accumulates a single value from an array.
  // Here we start with 0 and add the point value of each finding's severity.
  // If a finding somehow has an unrecognised severity, `?? 0` defaults to 0.
  const score = findings.reduce(
    (total, finding) => total + (POINTS[finding.severity] ?? 0),
    0,
  );

  // Determine the level from the score using a simple chain of comparisons.
  let level;
  if (score <= 1) {
    level = 'none';
  } else if (score <= 5) {
    level = 'low';
  } else if (score <= 8) {
    level = 'medium';
  } else {
    level = 'high';
  }

  return { score, level };
}

// ---------------------------------------------------------------------------
// Section 3 — Main scan function
// ---------------------------------------------------------------------------

/**
 * scanPage()
 *
 * The single entry point exposed by this file.  Orchestrates the full scan:
 *   1. Extract content from the DOM.
 *   2. Run each of the three rule functions.
 *   3. Merge all findings, compute a risk score.
 *   4. Return a fully populated ScanResult object.
 *
 * @returns {ScanResult}
 *
 * ABOUT THE GLOBALS checkKeywords, checkURLs, checkSenderDomain:
 *   These three functions are defined in scanner/rules.js.  They are NOT
 *   imported here because browser extension content scripts don't support
 *   ES module imports in the same way a Node.js project would.  Instead,
 *   Chrome loads the scripts in the order listed in manifest.json:
 *
 *     "js": ["scanner/rules.js", "scanner/scanner.js", "content/content.js"]
 *
 *   Because rules.js runs first, checkKeywords, checkURLs, and
 *   checkSenderDomain are already defined as globals in the shared content-
 *   script scope by the time this line executes.  Calling them directly is
 *   the correct pattern for this extension architecture.
 *
 * WHAT DOES Array.prototype.flatMap DO?
 *   flatMap is a combination of .map() followed by .flat(1).
 *   It is useful here because each rule function returns an *array* of findings,
 *   and we want to merge them into a single flat array:
 *
 *     [
 *       [findingA, findingB],   ← from checkKeywords
 *       [findingC],             ← from checkURLs
 *       [],                     ← from checkSenderDomain (none found)
 *     ].flatMap(arr => arr)
 *     // → [findingA, findingB, findingC]
 *
 *   An alternative is [].concat(kw, url, sender) which is also correct;
 *   flatMap reads more declaratively when you have a list of lists.
 *
 * WHY window.location.href?
 *   `window` is the global object in a browser — it represents the current
 *   browser window (or tab).  `window.location` is a Location object that
 *   describes the URL of the page currently loaded in that window.
 *   `.href` is the full URL as a string, e.g. "https://evil.com/login?ref=1".
 *   Recording it in ScanResult means the popup knows which page was scanned,
 *   which is essential if the user has multiple tabs open.
 *
 * WHY new Date().toISOString()?
 *   `new Date()` creates a Date object representing the current moment in time.
 *   `.toISOString()` formats it as an ISO 8601 string, for example:
 *     "2025-11-02T03:00:00.000Z"
 *   ISO 8601 is the international standard for date/time strings.  It is:
 *     - Unambiguous (no "05/06/07" vs "07/06/05" confusion).
 *     - Sortable as a plain string (lexicographic order = chronological order).
 *     - Timezone-aware: the trailing "Z" means UTC (Coordinated Universal Time).
 *   Storing a timestamp lets the popup show "scanned 3 seconds ago" and lets
 *   future code discard stale results.
 */
function scanPage() {
  // ------------------------------------------------------------------
  // Step 1 — Extract raw content from the DOM.
  // ------------------------------------------------------------------
  const bodyText   = extractBodyText();
  const links      = extractLinks();
  const senderText = extractSenderText();

  // ------------------------------------------------------------------
  // Step 2 — Run each rule category.
  // Each function returns an array (possibly empty) of Finding objects.
  // ------------------------------------------------------------------
  const keywordFindings = checkKeywords(bodyText);
  const urlFindings     = checkURLs(links);
  const senderFindings  = checkSenderDomain(senderText);

  // ------------------------------------------------------------------
  // Step 3 — Merge all findings into one flat array.
  //
  // flatMap(arr => arr) takes each inner array and spreads its elements
  // into the outer array, producing a single-level array of Findings.
  // This is equivalent to [].concat(keywordFindings, urlFindings, senderFindings).
  // ------------------------------------------------------------------
  const findings = [keywordFindings, urlFindings, senderFindings].flatMap(
    (arr) => arr,
  );

  // ------------------------------------------------------------------
  // Step 4 — Compute the overall risk score from the merged findings.
  // ------------------------------------------------------------------
  const { score, level } = computeRiskScore(findings);

  // ------------------------------------------------------------------
  // Step 5 — Assemble and return the ScanResult object.
  // ------------------------------------------------------------------
  return {
    // The full URL of the page being scanned.
    // window.location.href is a BOM (Browser Object Model) property.
    url: window.location.href,

    // ISO 8601 timestamp of when the scan ran.
    // Useful for cache invalidation and display ("scanned N seconds ago").
    scannedAt: new Date().toISOString(),

    // The numeric risk score (sum of weighted finding points).
    riskScore: score,

    // The human-readable risk level: "none" | "low" | "medium" | "high".
    riskLevel: level,

    // Every Finding object produced by the three rule functions.
    findings,

    // The raw extracted text/data, stored alongside findings so the popup
    // (or a future AI agent) can reference what the scanner actually saw.
    rawExtract: {
      bodyText,
      links,
      senderText,
    },
  };
}
