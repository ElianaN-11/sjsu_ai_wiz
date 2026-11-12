# Phishing Scanner — Chrome Extension

A client-side Chrome extension that scans any open webpage for phishing indicators
and highlights suspicious content inline. No data ever leaves your browser.

---

## Section 1: What Is a Chrome Extension?

A **Chrome extension** is a small program that runs inside the Chrome browser. It can
read and modify the pages you visit, add buttons to the toolbar, show popup panels, and
communicate with Chrome's built-in APIs — all without needing a server or a separate
application window.

Extensions are made up of a few key components:

| Component | What it is |
|---|---|
| **`manifest.json`** | The entry point. A JSON config file that tells Chrome everything about the extension: its name, version, which files to load, and what permissions it needs. |
| **Content scripts** | JavaScript (and CSS) files that Chrome injects directly into every webpage you visit. They can read and change the page's HTML, but they run in their own isolated context so they cannot interfere with the page's own JavaScript. |
| **Popup** | A small HTML page that appears when the user clicks the extension icon in the toolbar. It is a completely separate mini-webpage and cannot directly access the tab's DOM — it communicates via Chrome's storage or messaging APIs instead. |
| **Service worker** | An event-driven background script that handles tasks like responding to clicks and setting badge text. (This extension keeps its service worker minimal — most logic lives in content scripts.) |

### Why Manifest V3?

Chrome extensions are configured by a file called `manifest.json`. The version number
inside that file (`"manifest_version": 3`) tells Chrome which API generation to use.

**Manifest V2 (MV2)** was the previous standard. It was deprecated and removed because
it gave extensions too much power over network requests (via the `webRequest` API), which
could be misused by ad-blockers, trackers, and malicious extensions alike — compromising
user privacy.

**Manifest V3 (MV3)** replaced it. Key differences:

- **Service workers instead of persistent background pages** — background logic only runs
  when it is explicitly triggered, rather than sitting in memory permanently.
- **`declarativeNetRequest` instead of `webRequest`** — extensions declare blocking rules
  in advance rather than intercepting every request in real time.
- **`chrome.scripting` API** — script injection is more tightly scoped.
- **Explicit permission declarations** — users can see exactly what an extension can access.

This project uses `"manifest_version": 3` throughout.

---

## Section 2: What This Extension Does

Phishing attacks trick people into revealing passwords or clicking malicious links by
impersonating trusted brands (banks, email providers, payment services). This extension
analyses every page you visit and flags three categories of suspicious content:

1. **Suspicious keywords** — phrases like `"verify your account"` or `"urgent action required"`
   that are statistically common in phishing emails. High-severity phrases are directly
   credential-focused; medium-severity phrases are urgency/social-engineering cues.

2. **Misleading or unsafe URLs** — links where the visible label shows one domain but the
   actual `href` points somewhere else, links using plain `http://` (unencrypted), links
   pointing to raw IP addresses, or links with an unusually deep subdomain structure.

3. **Lookalike sender domains** — email addresses whose domain is a homoglyph substitute
   of a well-known brand (e.g. `paypa1.com` → `paypal.com`, `g00gle.com` → `google.com`).

When something suspicious is found the extension:

- **Highlights** the flagged text on the page — red background for high-severity findings,
  orange for medium. Suspicious links get a wavy red underline.
- Updates the **toolbar badge** with the total number of findings so you get instant
  feedback without having to open the popup.
- Shows a **popup panel** (click the icon) with the overall risk level, a score, and a
  card for every individual finding explaining what was detected and why it is suspicious.

All processing happens locally in your browser — there is no server, no API call, and no
account required.

---

## Section 3: How to Load the Extension (Step-by-Step)

Chrome supports loading extensions directly from a local folder during development. This
is called loading an **unpacked extension**.

1. **Open Chrome** and type `chrome://extensions` in the address bar, then press Enter.
2. **Enable Developer Mode** — flip the toggle in the **top-right corner** of the page.
   This unlocks the options needed to load local extensions that haven't been published
   to the Chrome Web Store.
3. **Click "Load unpacked"** — a file-picker dialog will open.
4. **Select the `phishing-scanner/` folder** — navigate to wherever you cloned or
   downloaded this project and select the `phishing-scanner` directory (the one that
   directly contains `manifest.json`). Do **not** select a subdirectory inside it.
5. **The Phishing Scanner icon appears in your toolbar.** You should see it listed on the
   extensions page with the name "Phishing Scanner". If there is an error, see
   [Section 8: Troubleshooting](#section-8-troubleshooting).
6. **Visit any webpage** — the extension runs automatically. The badge on the icon will
   update with the number of findings (it stays blank/green if the page is clean).
7. **Click the icon** to open the full popup report with the risk level, score, and a
   card for each finding.

> **After any code change**, go back to `chrome://extensions` and click the circular
> refresh icon on the extension card to reload it. Content scripts also require a page
> reload on already-open tabs before the new code takes effect.

---

## Section 4: Project File Structure

```
phishing-scanner/
├── manifest.json            ← Extension entry point; declares permissions, files, icons
├── content/
│   ├── content.js           ← Injected into every page; runs the scan, stores the result,
│   │                           updates the badge, and applies visual highlights
│   └── highlight.css        ← CSS classes for the coloured highlight spans and wavy links
├── scanner/
│   ├── rules.js             ← Pure detection logic: keyword lists, URL checks, sender-domain
│   │                           homoglyph checks — no DOM code, no Chrome APIs
│   └── scanner.js           ← Reads content from the DOM, calls the three rule functions,
│                               computes risk score, assembles the ScanResult object
├── popup/
│   ├── popup.html           ← The HTML shell shown when you click the toolbar icon
│   ├── popup.js             ← Reads ScanResult from chrome.storage.session and renders
│   │                           the findings list in the popup
│   └── popup.css            ← Styles for the popup panel (banner, cards, button)
├── icons/
│   ├── icon16.png           ← 16×16 toolbar icon
│   ├── icon48.png           ← 48×48 extension-card icon
│   └── icon128.png          ← 128×128 icon (used in the Web Store and OS menus)
└── tests/
    ├── run-tests.js         ← Zero-dependency test runner (Node.js, no npm required)
    └── rules.test.js        ← Unit tests for the rules engine (checkKeywords, checkURLs,
                                checkSenderDomain)
```

---

## Section 5: How It Works — Data Flow Walkthrough

Here is exactly what happens from the moment a page loads to the moment the popup shows
results:

1. **Chrome injects the content scripts** — as defined in `manifest.json`, Chrome injects
   three files into the page in this order: `scanner/rules.js`, `scanner/scanner.js`, then
   `content/content.js`. They are injected at `document_idle`, meaning Chrome waits until
   the page's HTML is fully parsed and the DOM is ready before injecting. The CSS file
   `content/highlight.css` is also injected to style any highlights.

2. **`content.js` calls `scanPage()`** — the first thing `content.js` does is call the
   `scanPage()` function, which was defined by `scanner.js` (already injected in step 1).

3. **`scanPage()` extracts raw content from the DOM** by calling three helpers in sequence:
   - `extractBodyText()` — reads `document.body.innerText` (visible text only, up to 50,000 chars)
   - `extractLinks()` — calls `document.querySelectorAll('a[href]')` to get every hyperlink
     and returns `{ displayText, href }` objects for each
   - `extractSenderText()` — searches the body text for `"From:"`, `"Sender:"`, `"Reply-To:"`
     labels and returns the text that follows each one

4. **The three rule functions run** — the extracted content is passed to:
   - `checkKeywords(bodyText)` → scans for known phishing phrases
   - `checkURLs(links)` → checks each link for mismatched text, plain HTTP, raw IPs, deep subdomains
   - `checkSenderDomain(senderText)` → finds email addresses and checks for homoglyph lookalikes

5. **Findings are merged and scored** — all findings from the three functions are merged into a
   single flat array. `computeRiskScore(findings)` weights each finding (high = 3 pts, medium = 1 pt)
   and maps the total to a risk level: `none` / `low` / `medium` / `high`.

6. **A `ScanResult` object is assembled** containing the page URL, an ISO 8601 timestamp, the risk
   score, risk level, all findings, and the raw extracted content.

7. **The `ScanResult` is written to `chrome.storage.session`** — this is how the content script
   (which lives in the page) passes data to the popup (which is a separate browsing context).
   The call is fire-and-forget; the scan continues without waiting for storage to confirm.

8. **The toolbar badge is updated** — `chrome.action.setBadgeText()` sets the finding count on
   the icon. `chrome.action.setBadgeBackgroundColor()` colours it green (none), yellow (low),
   orange (medium), or red (high).

9. **`highlightFindings(result.findings)` runs** — for keyword findings, a `TreeWalker` walks all
   text nodes in the DOM and wraps matching phrases in `<span>` elements with the appropriate CSS
   class. For URL/sender findings, matching `<a>` elements get the `phish-highlight-url` class.

10. **User clicks the icon → popup opens** — `popup.js` runs inside the popup page. It calls
    `chrome.tabs.query()` to identify the active tab, then `chrome.storage.session.get('scanResult')`
    to retrieve the result stored in step 7. It then renders the banner, summary line, URL, and
    a card for each finding. If no result is found (e.g. the page hasn't been visited yet), it
    shows a "No scan data" placeholder.

---

## Section 6: Running the Tests

The test suite runs entirely in **Node.js** — no browser, no npm install, no build step
required. You only need Node.js installed on your machine.

```bash
cd phishing-scanner
node tests/run-tests.js
```

**What passing output looks like:**

```
Running: checkKeywords — high severity keywords
  ✓ PASS
Running: checkKeywords — medium severity keywords
  ✓ PASS
Running: checkKeywords — no false positive on clean text
  ✓ PASS
Running: checkURLs — display text mismatch
  ✓ PASS
Running: checkURLs — plain HTTP flagged
  ✓ PASS
Running: checkURLs — IP address flagged
  ✓ PASS
Running: checkURLs — deep subdomain flagged
  ✓ PASS
Running: checkSenderDomain — homoglyph lookalike
  ✓ PASS
Running: checkSenderDomain — legitimate domain not flagged
  ✓ PASS

9 tests passed, 0 failed.
```

If any test fails, the output shows what was expected versus what was actually returned.

See `tests/README.md` for more detail on how the test runner works and how to add new tests.

---

## Section 7: Extending This Extension

### Adding new detection rules

All keyword lists live in `scanner/rules.js`. To add new phishing phrases:

1. Open `scanner/rules.js`.
2. Find the `HIGH_KEYWORDS` or `MEDIUM_KEYWORDS` arrays near the top of the file.
3. Add your new phrase as a lowercase string, e.g. `'reset your password immediately'`.
4. Reload the extension in `chrome://extensions` and reload the page you want to test on.

To add an entirely new rule **category** (e.g. checking for suspicious form fields):

1. Write a new function in `rules.js`, e.g. `checkForms(forms)`, following the same
   pattern as `checkKeywords` — it should accept extracted data and return an array
   of `Finding` objects.
2. Add a corresponding extraction helper in `scanner.js` (e.g. `extractForms()`).
3. Call your new extraction helper and rule function inside `scanPage()` in `scanner.js`,
   then merge the results into the `findings` array.
4. Add unit tests for the new function in `tests/rules.test.js`.

The key design principle: **no DOM code in `rules.js`**. Keep detection logic pure so it
stays testable in Node.js without a browser.

### Wiring up the AI agent

In `popup/popup.js`, find the `btn.addEventListener('click', ...)` block near the bottom
of `renderResult()`. You will see this comment:

```js
// TODO: replace this console.log with a fetch() call to your AI agent endpoint.
```

Replace the `console.log(...)` line with a `fetch()` call:

```js
fetch('https://your-ai-agent.example.com/analyse', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(result)
});
```

The `result` object is already structured as clean JSON (see the `ScanResult` shape in
`scanner/scanner.js`). You will also need to remove the `disabled` attribute from the
button in `popup/popup.html` once the endpoint is live.

### Adding email-client-specific selectors

`extractSenderText()` in `scanner/scanner.js` currently searches the full page body text
for `"From:"`, `"Sender:"`, and `"Reply-To:"` labels. This works on most rendered email
views, but Gmail and Outlook Web have known, stable DOM structures you can query directly
for more reliable results.

To add Gmail support, inside `extractSenderText()` add a targeted query before the
generic label search:

```js
// Gmail stores the sender address in an element with class 'go'
const gmailSender = document.querySelector('.go');
if (gmailSender) {
  snippets.push(gmailSender.innerText.trim());
}
```

Use your browser's DevTools (F12 → Inspector) to find the right CSS selector for the
email client you want to target. The same pattern works for Outlook Web and any other
webmail interface.

---

## Section 8: Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Manifest file is missing or unreadable" when loading | You selected the wrong folder — Chrome can't find `manifest.json` | Re-select the folder that **directly contains** `manifest.json`, not a parent or subdirectory |
| Extension loads but nothing happens on the page | The content script didn't run, or there is a JavaScript error | Open `chrome://extensions`, look for an error badge on the extension card, then click "Errors" to see details. Reload the extension and reload the page. |
| Badge appears but popup is blank | `popup.js` threw a JavaScript error before it could render | Right-click the extension icon → **Inspect popup** → check the Console tab for the error message |
| "Could not load JavaScript '…'" error on load | A file listed in `manifest.json` doesn't exist, or has a typo in the filename | Check that the filename in `manifest.json` matches exactly (filenames are case-sensitive on macOS and Linux) |
| Highlights appear on the page but popup shows "No scan data" | The popup opened before `chrome.storage.session.set()` completed, or the extension was reloaded mid-session | Reload the page so the content script runs a fresh scan, then open the popup again |
| Changes to JS files don't take effect | The extension has not been reloaded | Go to `chrome://extensions` → click the circular ↻ refresh icon on the extension card → then reload the tab |
