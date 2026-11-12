# Phishing Scanner — Chrome Extension Plan

## Top-Level Overview

Build a Google Chrome extension (Manifest V3) that scans any open webpage for phishing
indicators entirely client-side — no external APIs. The extension:

1. Injects a **content script** into every page to extract text, links, and sender addresses.
2. Runs a **local rules engine** across three rule categories: suspicious keywords/phrases,
   mismatched or suspicious URLs, and lookalike sender-domain heuristics.
3. Produces a structured **ScanResult JSON object** summarising every finding.
4. **Highlights** flagged content inline on the page (coloured spans).
5. Shows a **popup panel** with a risk score, a list of findings, and a disabled
   "Send to AI" button ready for a future AI-agent integration.

All documentation in source files is written for a university student in year 2–3:
plain English, explains *why* as well as *what*, links concepts to common CS topics
(DOM, regex, event-driven programming, JSON).

---

## File Structure

```
phishing-scanner/
├── manifest.json          ← extension config (entry point for Chrome)
├── content/
│   ├── content.js         ← injected into every page; runs scan + applies highlights
│   └── highlight.css      ← CSS classes for red/orange highlighted spans
├── scanner/
│   ├── scanner.js         ← extracts page content, calls rules, builds ScanResult
│   └── rules.js           ← the three rule categories (keywords, URLs, domains)
├── popup/
│   ├── popup.html         ← the UI shown when the toolbar icon is clicked
│   ├── popup.js           ← reads ScanResult from storage, renders findings
│   └── popup.css          ← styles for the popup panel
└── icons/
    └── (icon16.png, icon48.png, icon128.png)
```

---

## Sub-Tasks

---

### Sub-Task 1 — Project Scaffold & Manifest

**Status:** `[x] done`

**Intent**
Set up the extension skeleton so Chrome can load it immediately as an unpacked
extension. This gives the student a working (though empty) extension to load in
`chrome://extensions` from the very first step — instant feedback loop.

**Expected Outcomes**
- `manifest.json` is valid Manifest V3 and Chrome accepts it without errors.
- Placeholder icon files exist so the toolbar icon renders.
- All directories are created.
- A `README.md` exists at the root with a "How to load this extension" guide aimed
  at a student who has never installed a Chrome extension before.

**Todo List**
1. Create the directory tree: `phishing-scanner/`, `content/`, `scanner/`, `popup/`, `icons/`.
2. Write `manifest.json` with:
   - `manifest_version: 3`
   - `name`, `version`, `description`
   - `permissions`: `["storage", "activeTab", "scripting"]`
   - `content_scripts` entry pointing at `content/content.js` matching `<all_urls>`
   - `action` pointing at `popup/popup.html`
   - `icons` map for 16/48/128
3. Create simple coloured square placeholder PNGs for the three icon sizes.
4. Write `README.md` with:
   - What the extension does (plain English)
   - Step-by-step instructions: open `chrome://extensions`, enable Developer Mode,
     click "Load unpacked", select the `phishing-scanner/` folder
   - Short explanation of what Manifest V3 is and why Chrome requires it
   - Glossary: content script, popup, storage, MV3

**Relevant Context**
- Chrome MV3 docs: https://developer.chrome.com/docs/extensions/mv3/intro/
- `content_scripts` with `"matches": ["<all_urls>"]` injects `content.js` on every page load.
- `"permissions": ["storage"]` is needed so the content script can write ScanResult and
  the popup can read it.

---

### Sub-Task 2 — Rules Engine (`rules.js`)

**Status:** `[x] done`

**Intent**
Build the core detection logic as a pure, self-contained module with no DOM access.
Keeping rules separate from DOM manipulation makes them easy to test in isolation and
easy to extend — a key software-engineering principle the student will recognise from
their coursework (separation of concerns).

**Expected Outcomes**
- `scanner/rules.js` exports (or exposes via `window`) three rule-runner functions.
- Each function takes plain text or structured data and returns an array of `Finding` objects.
- All three rule categories work correctly on sample input.

**Finding object shape:**
```json
{
  "ruleCategory": "keyword | url | sender",
  "severity": "high | medium | low",
  "description": "Human-readable explanation",
  "evidence": "The exact text or URL that triggered the rule"
}
```

**Todo List**
1. Write `rules.js` with heavy inline comments explaining:
   - What a regular expression is and how the patterns work (link to MDN Regex guide).
   - Why `toLowerCase()` is used before matching (case-insensitive scanning).
   - What a "lookalike domain" is (e.g. `paypa1.com` vs `paypal.com`).
2. Implement `checkKeywords(bodyText)`:
   - Maintain a list of ~20 high-signal phishing phrases
     (e.g. "verify your account", "urgent action required", "confirm your password",
     "your account has been suspended", "click here to avoid", "unusual sign-in activity").
   - Return one `Finding` per matched phrase, severity `high` for account/credential
     phrases, `medium` for urgency phrases.
3. Implement `checkURLs(links)` — `links` is an array of `{ displayText, href }`:
   - Flag links where display text contains a domain that differs from the actual `href` domain.
   - Flag `href` domains that use `http://` (not HTTPS).
   - Flag URLs with IP addresses instead of domain names (regex: `http[s]?://\d+\.\d+`).
   - Flag URLs with excessive subdomains (more than 3 dot-separated labels before the TLD).
4. Implement `checkSenderDomain(senderText)`:
   - Extract anything that looks like an email address from `senderText`.
   - Compare the domain against a list of well-known legitimate domains
     (`gmail.com`, `outlook.com`, `paypal.com`, `amazon.com`, `apple.com`, etc.).
   - Flag if the domain is a single-character substitution away (simple homoglyph check:
     replace `0→o`, `1→l`, `rn→m`) from a known-good domain.
   - Return findings with severity `high`.

**Relevant Context**
- A `Finding` object is consumed by `scanner.js` (Sub-Task 3) and eventually displayed
  in the popup (Sub-Task 5).
- Keeping this file free of `document` or `chrome` API calls means it can be unit-tested
  in Node.js without a browser — a good habit to establish early.

---

### Sub-Task 3 — Page Scanner (`scanner.js`)

**Status:** `[x] done`

**Intent**
Bridge the raw DOM and the rules engine. `scanner.js` is responsible for extracting
the right content from the live page (text, links, sender info) and assembling the
final `ScanResult` object. This is where DOM APIs meet data-processing logic.

**Expected Outcomes**
- `scanner/scanner.js` exports/exposes a `scanPage()` function.
- `scanPage()` returns a fully populated `ScanResult` object (see shape below).
- The function handles pages with no visible text or no links gracefully (empty arrays,
  not errors).

**ScanResult object shape:**
```json
{
  "url": "https://...",
  "scannedAt": "ISO timestamp",
  "riskScore": 0,
  "riskLevel": "none | low | medium | high",
  "findings": [ ...Finding objects... ],
  "rawExtract": {
    "bodyText": "...",
    "links": [ { "displayText": "...", "href": "..." } ],
    "senderText": "..."
  }
}
```

**Todo List**
1. Write `scanner.js` with inline comments explaining:
   - `document.body.innerText` vs `textContent` (why `innerText` respects visibility).
   - How `querySelectorAll('a[href]')` works — CSS selectors, NodeList, spreading to array.
   - What `Array.prototype.flatMap` does (useful for merging finding arrays).
2. Implement DOM extraction helpers:
   - `extractBodyText()` — `document.body.innerText`, trimmed, max 50 000 chars
     (explain why: performance limit).
   - `extractLinks()` — collect all `<a href>` elements, map to `{ displayText, href }`,
     skip `mailto:` and `javascript:` hrefs.
   - `extractSenderText()` — look for common patterns: elements with text containing
     `"From:"`, `"Sender:"`, or `"Reply-To:"` (case-insensitive), return the surrounding
     ~200 characters.
3. Implement `computeRiskScore(findings)`:
   - `high` finding = 3 points, `medium` = 1 point, `low` = 0 points (explain the
     rationale — weighted scoring).
   - `riskLevel`: 0 = `"none"`, 1–2 = `"low"`, 3–5 = `"medium"`, 6+ = `"high"`.
4. Implement `scanPage()`:
   - Call the three extraction helpers.
   - Pass results to the three rule functions from `rules.js`.
   - Merge all findings, compute risk score, return `ScanResult`.

**Relevant Context**
- `scanner.js` is loaded by `content.js` (Sub-Task 4) via a `<script>` import or by
  being listed alongside it in `manifest.json`'s `content_scripts.js` array.
- `rules.js` must be listed before `scanner.js` in the `content_scripts` array so its
  functions are available when `scanner.js` runs.

---

### Sub-Task 4 — Content Script & Inline Highlights (`content.js` + `highlight.css`)

**Status:** `[x] done`

**Intent**
This is the glue layer. `content.js` is injected into every webpage by Chrome. It
calls `scanPage()`, stores the result, then walks the DOM to wrap suspicious text in
styled `<span>` elements. This introduces the student to DOM mutation and the Chrome
extension messaging model.

**Expected Outcomes**
- On every page load `content.js` runs, calls `scanPage()`, and stores `ScanResult`
  in `chrome.storage.session` under the key `"scanResult"`.
- Suspicious keywords found on the page are wrapped in a `<span class="phish-highlight-high">`
  or `phish-highlight-medium` span.
- Suspicious links get a CSS outline/underline treatment without breaking the link.
- The browser toolbar icon badge updates with the finding count (red badge, white text).
- `highlight.css` is injected alongside `content.js`.

**Todo List**
1. Write `content.js` with inline comments explaining:
   - Why content scripts run in an "isolated world" (they can read the DOM but cannot
     access the page's own JavaScript variables).
   - What `chrome.storage.session` is vs `localStorage` — session storage is cleared
     when the browser closes; `localStorage` persists.
   - Event-driven flow: the script runs once at `document_idle` (after DOM is ready).
2. Implement the main flow:
   - Call `scanPage()` to get `ScanResult`.
   - Write result to `chrome.storage.session.set({ scanResult: result })`.
   - Call `chrome.action.setBadgeText` with the finding count (string).
   - Call `chrome.action.setBadgeBackgroundColor` — red for high, orange for medium,
     green for none.
   - Call `highlightFindings(result.findings)`.
3. Implement `highlightFindings(findings)`:
   - For each `keyword` finding, search `document.body` text nodes using a `TreeWalker`
     and wrap matches in `<span>` with the appropriate CSS class.
   - For each `url` finding, find the matching `<a>` element and add the CSS class
     directly to it.
   - Add a comment explaining `TreeWalker` — it is the correct, performant way to walk
     text nodes without using `innerHTML` (which would break event listeners).
4. Write `highlight.css`:
   - `.phish-highlight-high` — red background, white text, subtle pulsing border.
   - `.phish-highlight-medium` — orange background, dark text.
   - `.phish-highlight-url` — red dashed underline on links.
   - Add a CSS comment at the top explaining CSS specificity and why these styles need
     `!important` to override Gmail/Outlook's own stylesheets.
5. Add both files to `content_scripts` in `manifest.json` (css array + js array), in
   load order: `rules.js`, `scanner.js`, `content.js`.

**Relevant Context**
- `chrome.action.setBadgeText` requires the `"action"` permission declared in
  `manifest.json` — this is already covered by the `"action"` key from Sub-Task 1.
- `TreeWalker` replaces the naive `innerHTML.replace()` approach; the comment should
  explain *why* (preserves event listeners, avoids XSS risk from re-parsing HTML).

---

### Sub-Task 5 — Popup UI (`popup.html`, `popup.js`, `popup.css`)

**Status:** `[x] done`

**Intent**
Build the user-facing panel that appears when the toolbar icon is clicked. It reads
`ScanResult` from storage and renders a clear, scannable summary. The disabled
"Send to AI" button is wired up structurally so a future developer only needs to
add the fetch/API call — not redesign the UI.

**Expected Outcomes**
- Popup opens and shows the current page's risk level and finding count.
- Each finding is listed with its category icon, severity badge, description, and
  evidence text.
- "Send to AI" button is visible but disabled, with a tooltip explaining it is coming
  soon.
- Popup renders cleanly with no JS errors when there are zero findings.
- `popup.js` includes comments explaining how `chrome.tabs` and `chrome.storage` work
  for communication between the popup and content script.

**Todo List**
1. Write `popup.html`:
   - Risk level banner (colour-coded: red/orange/green).
   - Finding count summary line.
   - Scrollable list container for findings.
   - "Send to AI" `<button>` with `disabled` attribute and `title="Coming soon"`.
   - Link to the page URL being scanned.
2. Write `popup.css`:
   - Clean, readable card-style layout (~320 px wide, standard extension popup width).
   - Severity badge colours consistent with highlight colours from Sub-Task 4.
   - Comment at top: "Popup width is constrained by Chrome to ~800 px; 320 px is
     conventional for readability."
3. Write `popup.js`:
   - On `DOMContentLoaded`, query the active tab (`chrome.tabs.query`).
   - Read `ScanResult` from `chrome.storage.session`.
   - If no result exists (page not yet scanned / storage empty), show a "Scanning..."
     or "No data yet" state.
   - Render the risk banner, summary line, and findings list dynamically from the JSON.
   - Attach a click listener to the "Send to AI" button that logs the `ScanResult` JSON
     to the console with a comment: `// TODO: replace with fetch() call to AI agent endpoint`.
   - Add inline comments explaining:
     - Why `DOMContentLoaded` is used instead of `window.onload`.
     - What `chrome.tabs.query({ active: true, currentWindow: true })` does.
     - How `document.createElement` + `appendChild` builds the DOM safely vs setting
       `innerHTML` with user-derived content (XSS prevention).

**Relevant Context**
- The `ScanResult` shape is defined in Sub-Task 3; `popup.js` should treat it as a
  typed contract and guard against missing fields.
- The "Send to AI" wire-up aligns with the future plan: the caller will swap the
  `console.log` for a real `fetch()` to an AI endpoint.

---

### Sub-Task 6 — Manual Test Suite (`tests/`)

**Status:** `[x] done`

**Intent**
Because the rules engine (`rules.js`) is pure JavaScript with no DOM or `chrome` API
dependencies, it can be tested in Node.js directly — no browser required. This sub-task
creates a lightweight, zero-dependency test runner and a set of test cases that verify
the rules engine produces the right findings for known-good and known-bad inputs.
This is also a gentle introduction to the concept of unit testing for students who may
not yet have encountered it in their coursework.

**Expected Outcomes**
- A `tests/` directory exists containing a test runner and test files.
- Running `node tests/run-tests.js` from the command line prints a pass/fail summary
  for every test case, with no external libraries needed.
- All three rule functions (`checkKeywords`, `checkURLs`, `checkSenderDomain`) have
  test coverage for at least one "should flag" case and one "should not flag" case each.
- A `tests/README.md` explains what unit testing is, why it matters, and how to run
  the tests — aimed at the year-2/3 student audience.

**Todo List**
1. Create `tests/run-tests.js` — a minimal test harness (~30 lines) that:
   - Defines a `test(description, fn)` helper that catches assertion failures and logs
     PASS / FAIL with a message.
   - Defines an `assert(condition, message)` helper.
   - Tracks total pass/fail counts and prints a summary at the end.
   - Includes inline comments explaining: what a test harness is, what an assertion is,
     and why we `require()` rather than use `<script>` tags here.
2. Create `tests/rules.test.js` — import `rules.js` via `require()` and write test cases:
   - `checkKeywords`: pass a string containing "verify your account" → expect ≥ 1 high finding.
   - `checkKeywords`: pass a clean "Hello, here is your invoice" string → expect 0 findings.
   - `checkURLs`: pass a link where display text shows `paypal.com` but href is
     `http://evil.com/paypal` → expect ≥ 1 finding.
   - `checkURLs`: pass a normal HTTPS link with matching display text → expect 0 findings.
   - `checkURLs`: pass an `http://` (non-HTTPS) link → expect ≥ 1 finding.
   - `checkURLs`: pass a link with an IP address href → expect ≥ 1 finding.
   - `checkSenderDomain`: pass `"From: support@paypa1.com"` → expect ≥ 1 high finding.
   - `checkSenderDomain`: pass `"From: support@paypal.com"` → expect 0 findings.
3. Adjust `rules.js` to support both browser (global `window` attachment) and
   Node.js (`module.exports`) environments using a guard:
   ```js
   if (typeof module !== 'undefined') module.exports = { checkKeywords, checkURLs, checkSenderDomain };
   ```
   Add a comment explaining what `typeof module !== 'undefined'` detects and why this
   pattern is needed (the "UMD lite" pattern).
4. Write `tests/README.md` with:
   - A plain-English explanation of what unit testing is and why it is valuable.
   - Instructions: `cd phishing-scanner && node tests/run-tests.js`
   - A note on what to do when a test fails (read the evidence, trace back to the rule).
   - A challenge prompt encouraging the student to add their own test cases.

**Relevant Context**
- `rules.js` is the only file testable in Node.js without browser stubs; `scanner.js`
  and `content.js` depend on `document` and `chrome`, which don't exist in Node.
- If the student wants to go further, they can look into Jest or Mocha later — but the
  hand-rolled harness here is intentionally simple so the tooling doesn't obscure the concept.

---

### Sub-Task 8 — Manual Scan Button

**Status:** `[x] done`

**Intent**
Currently the scan runs automatically every time a page loads (via the content script
being injected by Chrome at `document_idle`). The user wants full control: the scan
should only run when they click a **"Scan This Page"** button inside the popup.
This also teaches the student a new Chrome Extension API: `chrome.scripting.executeScript`,
which lets the popup inject and run code into the active tab on demand.

**Expected Outcomes**
- The content script (`content/content.js`) is removed from the `content_scripts` array
  in `manifest.json` — it no longer runs automatically on every page load.
- The popup shows a **"Scan This Page"** button prominently at the top.
- Clicking that button injects `rules.js`, `scanner.js`, and `content.js` into the active
  tab using `chrome.scripting.executeScript`, then waits for the background worker to store
  the result, then re-renders the popup with the fresh `ScanResult`.
- While the scan is running, the button shows a "Scanning…" disabled state so the user
  knows something is happening.
- The popup's "no data" state now shows a clear call-to-action: "Click 'Scan This Page'
  to start."
- The `"scripting"` permission is already present in `manifest.json` — no manifest change
  needed for permissions.

**Todo List**
1. Edit `manifest.json`:
   - Remove the entire `content_scripts` array entry (the one with `rules.js`, `scanner.js`,
     `content.js`, and `highlight.css`).
   - Keep `background.js` and the `"scripting"` permission as-is.
2. Edit `popup.html`:
   - Add a `<button id="scan-btn">Scan This Page</button>` near the top of the body,
     above the banner.
   - The `#send-ai-btn` button stays where it is.
3. Edit `popup.js`:
   - Add a click listener on `#scan-btn`.
   - On click: disable the button and set its text to `"Scanning…"`.
   - Use `chrome.scripting.executeScript` to inject the four files in order into the
     active tab:
     `scanner/rules.js` → `scanner/scanner.js` → `content/content.js`
     (CSS is injected separately via `chrome.scripting.insertCSS` for `content/highlight.css`).
   - After injection, poll `chrome.storage.session` with a short `setTimeout` loop
     (e.g. check every 200 ms, give up after 5 s) waiting for `scanResult` to appear,
     then call `renderResult()` with the fresh data.
   - Re-enable the button and reset its label once the result is rendered or the timeout
     fires.
   - Add inline comments explaining:
     - What `chrome.scripting.executeScript` does and why it requires `"scripting"` permission.
     - Why we poll storage instead of waiting for a direct return value (the injected script
       runs asynchronously in the tab's context; we cannot `await` it directly from the popup).
4. Update `renderNoData()` in `popup.js` to show the call-to-action text:
   `"Click 'Scan This Page' to analyse the current tab."` instead of the old instruction.
5. Add a comment to `content.js` explaining its new role: it is now invoked on-demand
   by the popup rather than auto-injected by Chrome.

**Relevant Context**
- `chrome.scripting.executeScript` requires `{ target: { tabId }, files: [...] }`.
  Files must be listed relative to the extension root (e.g. `"scanner/rules.js"`).
- `chrome.scripting.insertCSS` is the equivalent for CSS files.
- The `"scripting"` permission is already declared in `manifest.json` from Sub-Task 1.
- The background worker (`background.js`) continues to handle badge updates and storage
  writes — the popup just waits for storage to be populated rather than receiving a
  direct message.

---

### Sub-Task 9 — Enriched AI Payload + watsonx.ai Integration

**Status:** `[x] done`

**Intent**
Replace the disabled "Send to AI Agent" stub with a working integration against the
**IBM watsonx.ai Chat API** using the IBM Granite model. The button is enabled,
the payload is rich (structured natural-language prompt **plus** full JSON), and
the AI's response is displayed inside the popup. A `config.js` file lets the user
supply their own API key and project ID without touching any logic code.

**Expected Outcomes**
- A new file `phishing-scanner/config.js` exists. It exports two constants:
  `WATSONX_API_KEY` and `WATSONX_PROJECT_ID`. The user fills these in once.
- `config.js` is listed in `manifest.json`'s `web_accessible_resources` (or loaded
  as a popup script) so `popup.js` can read the constants.
- The `#send-ai-btn` button is **enabled** (remove the `disabled` attribute from HTML)
  whenever a `ScanResult` is present.
- Clicking "Send to AI Agent":
  1. Builds an **IAM Bearer Token** by POSTing the API key to
     `https://iam.cloud.ibm.com/identity/token`.
  2. Builds a **structured natural-language prompt** (see format below).
  3. Sends a POST to the watsonx.ai Chat API endpoint:
     `https://us-south.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-01-29`
     with `model_id: "ibm/granite-3-2b-instruct"`, `project_id`, and a `messages`
     array containing both the prompt string and the full `ScanResult` JSON.
  4. Displays the AI's response text in a new `#ai-response` section in the popup.
  5. Shows a loading spinner / "Waiting for AI…" message while the request is in flight.
- `popup.js` includes detailed comments explaining:
  - What an IAM Bearer Token is and why it is needed.
  - The two-step auth flow (API key → bearer token → API call).
  - Why API keys in extensions are insecure for public distribution.
  - The structure of the watsonx.ai Chat API request body.

**Structured prompt format** (built in `popup.js`):
```
You are a phishing detection assistant. Analyse the following web page scan
and give a clear verdict: is this page likely a phishing attempt? Explain your reasoning.

Page URL: <url>
Page Title: <document.title from rawExtract or "(unknown)">
Scanned At: <scannedAt>
Risk Score: <riskScore> (<riskLevel upper-cased>)

--- FINDINGS ---
<one line per finding: [SEVERITY] [category] description — evidence>

--- PAGE TEXT EXCERPT (first 500 chars) ---
<rawExtract.bodyText.slice(0, 500)>

--- LINKS ON PAGE ---
<rawExtract.links listed as numbered lines: N. href  (display: "displayText")>

Full scan data (JSON):
<JSON.stringify(scanResult, null, 2)>
```

**Todo List**
1. Create `phishing-scanner/config.js`:
   - Export `WATSONX_API_KEY = ""` and `WATSONX_PROJECT_ID = ""` as `const` globals
     (no `module.exports` — plain globals, consistent with the project's no-bundler style).
   - Add a large comment block explaining:
     - How to create an IBM Cloud account and get a free watsonx.ai API key.
     - Where to find the Project ID in the watsonx.ai UI.
     - The security warning: do not commit this file to a public git repository.
2. Add `config.js` to `manifest.json`:
   - Add it to the popup's script list in `popup.html` as `<script src="../config.js"></script>`
     loaded before `popup.js`.
3. Edit `popup.html`:
   - Remove the `disabled` attribute from `#send-ai-btn`.
   - Add a `<div id="ai-response"></div>` section below the button for the AI reply.
4. Edit `popup.js` — add the AI integration logic:
   - `buildPrompt(result)` — pure function that takes a `ScanResult` and returns the
     formatted string described above. No side effects.
   - `getIamToken(apiKey)` — async function that POSTs to the IBM IAM endpoint and
     returns the `access_token` string.
   - `callWatsonx(iamToken, promptText, scanResult)` — async function that POSTs to the
     watsonx.ai Chat API with both the structured prompt and the JSON in the messages array,
     and returns the AI's reply text.
   - Update the `#send-ai-btn` click listener to call these functions in sequence,
     manage loading state, and render the response into `#ai-response`.
   - Guard: if `WATSONX_API_KEY` is empty, show an inline message directing the user
     to fill in `config.js` rather than attempting the API call.
5. Edit `popup.css`:
   - Add styles for `#ai-response` — a card with a light background, monospace font,
     max-height with scroll, and a subtle border.
   - Add a `.loading` spinner style for the "Waiting for AI…" state.

**Relevant Context**
- watsonx.ai Chat API endpoint (IBM Cloud, Dallas region):
  `POST https://us-south.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-01-29`
- IAM token endpoint: `POST https://iam.cloud.ibm.com/identity/token`
  Body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=<KEY>`
- Request body shape for the Chat API:
  ```json
  {
    "model_id": "ibm/granite-3-2b-instruct",
    "project_id": "<PROJECT_ID>",
    "messages": [
      { "role": "user", "content": "<prompt string>" }
    ],
    "parameters": { "max_new_tokens": 500 }
  }
  ```
- The AI response text is at `response.choices[0].message.content`.
- `config.js` must be loaded before `popup.js` in `popup.html` so its globals are
  available when `popup.js` runs.
- The `"host_permissions"` key in `manifest.json` must include the watsonx.ai and IAM
  domains so Chrome allows those `fetch()` calls:
  `"https://us-south.ml.cloud.ibm.com/*"` and `"https://iam.cloud.ibm.com/*"`.

---

### Sub-Task 7 — Documentation & Code Comments Pass

**Status:** `[x] done`

**Intent**
Do a final pass across all files to ensure documentation quality meets the standard
for a year-2/3 CS student. Every file should be self-explanatory. The README should
read like a short tutorial, not just a reference doc.

**Expected Outcomes**
- Every source file has a header block comment explaining: what the file does, what it
  imports/depends on, and one key CS concept it demonstrates.
- `README.md` includes a "How It Works" section with a plain-English walkthrough of
  the data flow (page load → scan → highlight → popup).
- `README.md` includes a "Extending This Extension" section explaining where to add
  new rules, how to wire up the AI endpoint, and how to add support for a specific
  email client.
- A `CONCEPTS.md` file is created listing every browser/extension API used, with a
  one-paragraph plain-English explanation and a link to MDN or Chrome docs.

**Todo List**
1. Review every `*.js` and `*.css` file; add or improve inline comments where a
   concept is introduced without explanation.
2. Update `README.md` with:
   - "What is a Chrome Extension?" intro paragraph.
   - Data-flow walkthrough (text, no diagrams needed).
   - "Extending This Extension" section.
   - Troubleshooting section: common errors when loading unpacked extensions.
3. Create `CONCEPTS.md` covering:
   - Manifest V3 and why Google moved from V2.
   - Content Scripts and the isolated world model.
   - `chrome.storage.session` vs `localStorage` vs `chrome.storage.local`.
   - The `TreeWalker` API.
   - Regular expressions (basic syntax, with examples from `rules.js`).
   - JSON as a data-interchange format.
   - XSS (Cross-Site Scripting) and why `createElement` is safer than `innerHTML`.

**Relevant Context**
- This sub-task has no code changes — it is purely documentation.
- The student audience is comfortable with variables, functions, loops, and basic
  OOP but may not have used browser APIs or written extensions before.

---

## Implementation Notes

- Sub-Tasks must be completed in order (1 → 2 → 3 → 4 → 5 → 6 → 7) because each builds
  on the files created by the previous one. Sub-Task 6 (tests) should be run after
  Sub-Task 2 is complete; it is listed after Sub-Task 5 so it validates the full rules
  engine before the final documentation pass.
- All JS is plain ES6+ (no bundler, no TypeScript, no npm) — keeping the setup simple
  is intentional for the learning context.
- The extension uses `chrome.storage.session` (not `local`) so scan data is never
  persisted to disk between browser sessions — a privacy-conscious default.
- Icons can be simple coloured squares for now; they can be replaced with real artwork
  later without touching any logic.
