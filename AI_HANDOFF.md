# AI_HANDOFF.md — PrivacyShield · Scam Communication Analyzer

> **Branch:** `active-scanning`
> **Last verified:** All 161 automated tests pass · `npm run test:all`

---

## 1. Project Name and Purpose

**PrivacyShield** is an AI-powered browser extension built for the IBM AI Learning Lab at SJSU. It helps people — especially adults aged 60 and older with limited technical experience — protect themselves from two threats:

1. **Scam Communication Analyzer** *(this branch)* — analyzes emails for scam warning signs in two modes: (a) paste-and-check in the popup, (b) automatic scanning of open emails on Gmail, Outlook, and Yahoo Mail with an on-page verdict banner.
2. **Agreement and Terms Checker** *(separate branch)* — analyzes privacy policies and terms of service, highlighting concerning clauses in plain language.

The output is **advisory only** — not legal or financial advice.

---

## 2. Target Users

Adults aged 60 and older with limited technical experience, and their family members. The UX philosophy is large text, high contrast, plain-language alerts, and simple risk labels — no technical knowledge required.

---

## 3. Current Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│  Browser Extension  (extension/)                                      │
│                                                                       │
│  ── Mode A: Paste and Check (popup) ─────────────────────────────    │
│                                                                       │
│  popup.html ──► popup.js                                              │
│                   │                                                   │
│                   ├── siteAccess.js  (Allow / Turn off per site)      │
│                   │                                                   │
│                   ▼                                                   │
│  pipeline/inputNormalizer.js  (clean + detect type)                   │
│                   │                                                   │
│                   ▼                                                   │
│  pipeline/ruleEngine.js       (7-category offline rule matching)      │
│                   │                                                   │
│                   ▼                                                   │
│  pipeline/scamAnalyzer.js     (score → structured AnalysisResult)    │
│                   │                                                   │
│                   ▼                                                   │
│  pipeline/resultRenderer.js   (render verdict card into popup DOM)   │
│                                                                       │
│  ── Mode B: Automatic Scanning (content script) ─────────────────    │
│                                                                       │
│  background.js  (service worker: registers script after Allow,        │
│                  opens results page, sends ps-disable on Turn off)    │
│         │                                                             │
│         ▼  (after user clicks Allow)                                  │
│  content/loader.js  (classic script: dynamic-imports main.js)         │
│         │                                                             │
│         ▼                                                             │
│  content/main.js  (MutationObserver scan loop, calls analyze(),       │
│                    shows banner, listens for ps-disable)              │
│         │                           │                                 │
│         ▼                           ▼                                 │
│  content/adapters.js          content/overlay.js                     │
│  (Gmail/Outlook/Yahoo          (shadow-DOM verdict banner)            │
│   selectors)                                                          │
│                   │                                                   │
│                   ▼                                                   │
│  shared/verdict.js  (labels, symbols, colors per risk level)          │
│                                                                       │
│  ── Full-page results view ───────────────────────────────────────    │
│                                                                       │
│  results.html / results.css / results.js                              │
│  (opened by background.js via chrome.tabs.create;                     │
│   reads AnalysisResult from chrome.storage.session)                  │
└──────────────────────────────────────────────────────────────────────┘
                            │
                  (future: POST /api/analyze)
                            │
┌──────────────────────────────────────────────────────────────────────┐
│  Backend Proxy  (server/)                                             │
│                                                                       │
│  server/index.js                                                      │
│    GET  /health        → server status                                │
│    POST /api/analyze   → validates input; returns placeholder         │
│                          (IBM watsonx.ai NOT yet connected)           │
│                                                                       │
│  API keys read from .env ONLY — never in extension JS                 │
└──────────────────────────────────────────────────────────────────────┘
```

**Runtime:** Node.js ≥ 18. Zero npm dependencies — uses only Node built-in modules (`node:http`, `node:zlib`, `node:test`, `node:assert`).

**Module system:** ES Modules throughout (`"type": "module"` in `package.json`). All `import`/`export` — no `require()`.

---

## 4. Current Git Branch

```
active-scanning
```

### Recent commits (newest first)

| Hash | Message |
|---|---|
| `4791b55` | Fix dynamic URL blocking and add clean shutdown on turn-off |
| `34f63f8` | Merge manifest, wire popup site access, add tests for active scanning |
| `e59e03c` | Add active-scanning files (unmerged) |
| `49b6a51` | Add project AI handoff documentation |
| `cb5c517` | Add secure backend proxy foundation |

---

## 5. Completed Features

### Tier 1 — Rule-Based Scam Analyzer (client-side, fully offline)

- **Input normalization** — strips HTML tags, decodes HTML entities, collapses whitespace, normalizes line endings, lowercases for matching, detects input type (`email` / `sms` / `voicemail` / `chat` / `unknown`)
- **7-category rule engine** — runs entirely offline with no API calls:
  1. Bank or government impersonation
  2. Urgent payment requests
  3. Password or one-time passcode requests
  4. Suspicious links
  5. Gift-card, cryptocurrency, wire-transfer, or remote-access requests
  6. Threats of account closure, arrest, or legal action
  7. Unrealistic investment, loan, prize, or refund offers
- **Personal information extraction** — detects requests for SSN, date of birth, passwords, OTPs, bank account numbers, etc.
- **Risk scoring** — transparent, explainable: `high` / `medium` / `low` / `uncertain`
- **Scam-type classification** — maps category combinations to a human-readable scam type (e.g., "Government impersonation scam", "Phishing attempt")
- **Structured result** — all six agreed fields: `riskLevel`, `scamType`, `warningSigns`, `requestedInformation`, `explanation`, `recommendedActions`
- **Extension popup UI** — accessible Chrome MV3 popup: labeled textarea, submit button, color-coded verdict card, plain-language advice

### Tier 1 — Automatic Scanning (content script)

- **Per-site Allow / Turn off** — Grammarly-style toggle in the popup; uses `chrome.permissions.request` inside the click handler (required by Chrome MV3 for user-gesture gating)
- **Dynamic content script registration** — background service worker registers `content/loader.js` via `chrome.scripting.registerContentScripts` only after the user grants permission; persists across sessions
- **MutationObserver scan loop** — watches for DOM changes with a 600 ms debounce; re-scans when the user opens a new message in the same tab (single-page app navigation)
- **Duplicate-banner guard** — `WeakMap` keyed on the message element, with a hash of the text; skips re-analysis if the content hasn't changed and the banner is still on screen
- **Shadow DOM banner** — verdict card in a closed shadow root so Gmail/Outlook CSS cannot affect it; 20px+ text, symbol + label (never color-only), "See full details" and "Hide this" buttons
- **Full-page results view** — `results.html` opened via `chrome.tabs.create`; reads `AnalysisResult` from `chrome.storage.session` (cleared when browser closes; message text is never stored)
- **Clean shutdown on Turn off** — clicking "Turn off for this site" immediately removes all banners from the current page and disconnects the observer, without requiring a page reload
- **Site adapters** — Gmail (`div.a3s`, `h2.hP`), Outlook (`#UniqueMessageBody`, `div[aria-label="Message body"]`), Yahoo Mail (`div[data-test-id="message-view-body-content"]`)

### Tier 1 — Backend Proxy Foundation

- `GET /health` → server status JSON
- `POST /api/analyze` → full input validation + structured placeholder response
- CORS configured for Chrome extension origins and localhost
- Environment variable template (`server/.env.example`)
- API key security model established

### Extension Icon

- Blue circle (#1d4ed8), white shield shape, blue "P" initial
- Sizes: 16×16, 48×48, 128×128 px — PNGs in `extension/icons/`
- Generator script: `scripts/generate-icons.js` (no dependencies, uses `node:zlib`)

---

## 6. Important Files and Their Roles

### Extension

| File | Role |
|---|---|
| `extension/manifest.json` | Chrome MV3 manifest. Service worker, permissions, optional host permissions, web_accessible_resources, icons, CSP. |
| `extension/background.js` | Service worker. Registers/unregisters content scripts per site. Opens results page. Sends `ps-disable` to active tab on Turn off. |
| `extension/siteAccess.js` | Popup module. Renders Allow / Turn off panel. Passes `tabId` with disable messages. |
| `extension/popup.html` | Extension UI. Site-access section + paste form + result panel. |
| `extension/popup.css` | Styles. Design tokens, verdict badge classes, `.ps-btn` / `.ps-primary` (≥48px, ≥18px text). |
| `extension/popup.js` | Orchestrator. Calls `initSiteAccess` and wires paste-and-check. |
| `extension/results.html` | Full-page results view. Text-size controls, all six result fields. |
| `extension/results.css` | Full-page results styles. High-contrast, 20px+ base. |
| `extension/results.js` | Reads `AnalysisResult` from `chrome.storage.session`, renders via `textContent` only. |
| `extension/shared/verdict.js` | Labels, symbols, colors per risk level. `verdictFor()` falls back to `uncertain`. |
| `extension/content/loader.js` | Classic content script. Guards against double-loading. Dynamic-imports `content/main.js`. |
| `extension/content/main.js` | Scan loop. MutationObserver + debounce. Hash-based duplicate guard. `ps-disable` listener for clean shutdown. |
| `extension/content/adapters.js` | Per-site DOM selectors. `getAdapter(hostname)`, `supportedSiteNames()`. |
| `extension/content/overlay.js` | Shadow-DOM verdict banner. Closed shadow root. All text via `textContent`. |
| `extension/pipeline/inputNormalizer.js` | Cleans raw pasted text. Strips HTML, decodes entities, collapses whitespace, infers input type. |
| `extension/pipeline/ruleEngine.js` | All 7 rule categories as `RegExp` arrays. Offline. Returns matched categories + fired signals + personal info. |
| `extension/pipeline/scamAnalyzer.js` | Main analyzer. Calls normalizer + rule engine, scores risk, classifies scam type, builds full `AnalysisResult`. |
| `extension/pipeline/resultRenderer.js` | DOM renderer. Translates `AnalysisResult` into a verdict card in the popup. |
| `extension/icons/` | Icon PNGs at 16, 48, 128 px. Generated by `scripts/generate-icons.js`. |

### Backend

| File | Role |
|---|---|
| `server/index.js` | HTTP proxy server. Routes, validation, CORS, placeholder response. Exports `createAppServer()` for testing. |
| `server/.env.example` | Env var template. `PORT`, `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`. |

### Scripts

| File | Role |
|---|---|
| `scripts/generate-icons.js` | Generates extension icon PNGs. No dependencies. Run with `node scripts/generate-icons.js`. |

### Tests

| File | Role |
|---|---|
| `tests/inputNormalizer.test.js` | 25 unit tests for normalizer (whitespace, HTML, entities, type detection, edge cases). |
| `tests/ruleEngine.test.js` | 47 unit tests — one per rule pattern + false-positive check + all 10 scam fixture assertions. |
| `tests/scamAnalyzer.test.js` | 40 unit tests — result shape, all 4 risk levels, scam types, warning signs, actions. |
| `tests/server.test.js` | 19 integration tests — health, valid request, empty/non-string/oversized text, 404, CORS preflight. |
| `tests/verdict.test.js` | 14 unit tests — `VERDICTS` shape, `verdictFor` known levels, fallback for null/undefined/unknown. |
| `tests/adapters.test.js` | 16 unit tests — `getAdapter` for all 5 hosts + unsupported cases + shape, `supportedSiteNames`. |
| `tests/fixtures/scam-samples.js` | 10 synthetic scam message fixtures with `expectedCategories[]`. |
| `tests/fixtures/clean-samples.js` | 5 synthetic safe message fixtures for false-positive verification. |

### Root

| File | Role |
|---|---|
| `package.json` | `"type": "module"`, npm scripts, Node ≥ 18 engine requirement. |
| `README.md` | Official project documentation — do not modify without team consensus. |
| `index.html` | Marketing/landing page — do not modify on this branch. |
| `.gitignore` | Excludes `node_modules/`, `.env`, `.env.*`, `.DS_Store`. |

---

## 7. Tests and Their Results

All tests verified on `2026-11-17`. Run with `npm run test:all`.

| Suite | File | Tests | Result |
|---|---|---|---|
| normalizeInput — whitespace | `inputNormalizer.test.js` | 5 | ✅ pass |
| normalizeInput — case | `inputNormalizer.test.js` | 2 | ✅ pass |
| normalizeInput — HTML stripping | `inputNormalizer.test.js` | 3 | ✅ pass |
| normalizeInput — entity decoding | `inputNormalizer.test.js` | 4 | ✅ pass |
| normalizeInput — type detection | `inputNormalizer.test.js` | 5 | ✅ pass |
| normalizeInput — edge cases | `inputNormalizer.test.js` | 3 | ✅ pass |
| ruleEngine — 7 categories | `ruleEngine.test.js` | 31 | ✅ pass |
| ruleEngine — requestedInformation | `ruleEngine.test.js` | 4 | ✅ pass |
| ruleEngine — clean false-positive | `ruleEngine.test.js` | 5 | ✅ pass |
| ruleEngine — scam fixtures | `ruleEngine.test.js` | 10 | ✅ pass |
| analyze — result shape | `scamAnalyzer.test.js` | 6 | ✅ pass |
| analyze — risk level | `scamAnalyzer.test.js` | 6 | ✅ pass |
| analyze — scam type | `scamAnalyzer.test.js` | 4 | ✅ pass |
| analyze — warningSigns / requestedInformation | `scamAnalyzer.test.js` | 4 | ✅ pass |
| analyze — recommendedActions | `scamAnalyzer.test.js` | 3 | ✅ pass |
| analyze — e2e scam samples | `scamAnalyzer.test.js` | 10 | ✅ pass |
| analyze — e2e clean samples | `scamAnalyzer.test.js` | 5 | ✅ pass |
| GET /health | `server.test.js` | 2 | ✅ pass |
| POST /api/analyze valid | `server.test.js` | 4 | ✅ pass |
| POST /api/analyze empty text | `server.test.js` | 3 | ✅ pass |
| POST /api/analyze non-string | `server.test.js` | 5 | ✅ pass |
| POST /api/analyze oversized | `server.test.js` | 2 | ✅ pass |
| Unknown routes | `server.test.js` | 2 | ✅ pass |
| CORS preflight | `server.test.js` | 1 | ✅ pass |
| VERDICTS — shape | `verdict.test.js` | 6 | ✅ pass |
| verdictFor — known levels | `verdict.test.js` | 4 | ✅ pass |
| verdictFor — fallback | `verdict.test.js` | 4 | ✅ pass |
| getAdapter — supported hosts | `adapters.test.js` | 5 | ✅ pass |
| getAdapter — unsupported | `adapters.test.js` | 5 | ✅ pass |
| getAdapter — shape | `adapters.test.js` | 1 | ✅ pass |
| supportedSiteNames | `adapters.test.js` | 5 | ✅ pass |
| **Total** | | **161** | **✅ 161 / 161** |

---

## 8. Security Requirements

These are hard constraints, not guidelines:

1. **API keys never go in extension JS.** The extension bundle is readable by anyone who installs it. All IBM credentials (`WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`) live in `server/.env` only.
2. **`.env` is git-ignored.** Only `server/.env.example` (with empty placeholder values) is tracked. The `.gitignore` already excludes `.env` and `.env.*`.
3. **CORS is not open.** The server allows `chrome-extension://` origins and `null` (local popup). `Access-Control-Allow-Credentials` is never set.
4. **No logging of message content.** User messages are analyzed but never stored, logged, or sent anywhere. Only the `AnalysisResult` (never the original text) is stored in `chrome.storage.session` for the results page.
5. **Credentials are not committed, even in comments.** The `WATSONX_*` variables in `server/index.js` are read-only references, currently commented out until the AI layer is activated.
6. **All result text rendered via `textContent`.** No `innerHTML` anywhere in the extension. Shadow DOM is used for the on-page banner to prevent CSS leakage in both directions.

---

## 9. Decisions Already Made

| Decision | Rationale |
|---|---|
| Rule-based engine runs client-side (no network) | Instant results; works offline; no API cost for obvious scams |
| Proxy server holds all credentials | Extension source is public; keys must never be in the bundle |
| AI called only when rules are inconclusive | Minimizes API cost and latency |
| Zero npm dependencies | Reduces supply-chain risk; Node ≥ 18 built-ins cover all needs |
| ES Modules throughout (`"type": "module"`) | Consistent with modern JS; required for browser extension imports |
| Node built-in `node:test` for all tests | No extra devDependencies; works on Node 18+ |
| `use_dynamic_url: false` (omitted) in `web_accessible_resources` | `true` caused Chrome to assign randomized URLs; relative imports in `main.js` resolved to stable URLs not on the dynamic allowlist → all three imports blocked silently |
| `ps-disable` message for shutdown | Chrome cannot kill already-injected scripts remotely; content script must self-terminate on receiving the message |
| `tabId` passed from popup to background on disable | `chrome.scripting.executeScript` requires a `tabId`; the popup already has it from `chrome.tabs.query({ active, currentWindow })` without the `tabs` permission |
| Closed shadow DOM for the on-page banner | Prevents Gmail/Outlook CSS from affecting the banner and vice versa |
| `chrome.storage.session` for results page data | Cleared when the browser closes; never persists message content |
| `persistAcrossSessions: true` on registered content scripts | User only needs to click Allow once; the script re-registers automatically after browser restart |
| Risk scoring uses escalating pairs | Some category combinations (impersonation+threat) are far more dangerous than others; treated as high regardless of total count |

---

## 10. Features Not Implemented Yet

| Feature | Notes |
|---|---|
| **IBM watsonx.ai / Granite integration** | `server/index.js` currently returns a placeholder. The route, validation, and response shape are ready. Needs: env vars loaded, prompt engineering, API call wired. See Section 11. |
| **`watsonxClient.js` (extension side)** | The extension-side module that calls `POST /api/analyze`. Not yet created. |
| **AI fallback in `popup.js` and `content/main.js`** | Both currently call only `scamAnalyzer.analyze()` (rules only). Need a second path that calls the proxy when rule confidence is `low` or `uncertain`. |
| **Inject into already-open tabs on Allow** | After clicking Allow, the content script only runs on the *next* page load, not the currently-open tab. Fixing this requires the `"tabs"` permission (or the user to reload). Currently documented in the popup as expected behavior. |
| **URL reputation checking** | Currently only structural heuristics (IP addresses, unusual TLDs, shorteners). No live URL reputation API. |
| **Screenshot / image analysis** | Deferred per README. Requires OCR integration. |
| **Audio / voicemail transcription** | Deferred per README. Users must paste a transcript manually. |
| **`resultRenderer.js` unit tests** | Renderer is DOM-dependent. Needs `jsdom` or a browser test harness (Playwright/Puppeteer). |
| **Agreement and Terms Checker** | Feature 2 per README — belongs to a separate branch. |
| **Production CORS** | Current CORS allows any `chrome-extension://` origin. Production should lock to the specific published extension ID. |
| **Rate limiting** | No rate limiting on `POST /api/analyze`. Should be added before public deployment. |

---

## 11. Exact Next Recommended Task

**Wire IBM watsonx.ai into the backend proxy.**

The proxy, validation, and response shape are all in place. The next step is activating the AI layer:

1. **Prerequisites:** Obtain `WATSONX_API_KEY` and `WATSONX_PROJECT_ID` from IBM Cloud. Create `server/.env` from `server/.env.example`. Confirm the model endpoint URL (`WATSONX_URL`).

2. **Load env vars** in `server/index.js` — uncomment and use `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`.

3. **Write `server/watsonxClient.js`** — a module that:
   - Builds a system prompt instructing Granite to analyze the message for scam signs
   - Calls the IBM watsonx.ai text generation REST API
   - Parses the JSON response and maps it to the agreed `AnalysisResult` shape (`riskLevel`, `scamType`, `warningSigns`, `requestedInformation`, `explanation`, `recommendedActions`)
   - Handles timeouts, network errors, and malformed AI responses gracefully

4. **Update `handleAnalyze()`** in `server/index.js` — replace the placeholder response with a call to `watsonxClient.js`. Set `meta.aiEnabled: true` when the AI path runs.

5. **Write `extension/pipeline/watsonxClient.js`** — extension-side module that:
   - Calls `POST /api/analyze` on the proxy server
   - Handles timeouts and network errors (falls back to rule-based result)
   - Never sends message text anywhere other than the proxy

6. **Update `popup.js` and `content/main.js`** — add a fallback path: if `riskLevel` is `low` or `uncertain`, call `watsonxClient.js` and merge the AI result with the rule result.

7. **Add backend AI tests** — extend `tests/server.test.js` with tests for the AI path (mock `watsonxClient.js` or check `meta.aiEnabled`).

---

## 12. Known Selector Fragility (verify in live browser)

Webmail CSS classes change without notice. Before every release, verify these in DevTools on the live site:

| Site | Selector | DevTools check |
|---|---|---|
| Gmail body | `div.a3s` | `document.querySelectorAll('div.a3s')` — should return the message body |
| Gmail subject | `h2.hP` | `document.querySelector('h2.hP')?.innerText` — should return the subject line |
| Outlook | `#UniqueMessageBody` | `document.querySelector('#UniqueMessageBody')` — should return the message body |
| Outlook (fallback) | `div[aria-label="Message body"]` | `document.querySelector('div[aria-label="Message body"]')` |
| Yahoo Mail | `div[data-test-id="message-view-body-content"]` | `document.querySelector('div[data-test-id="message-view-body-content"]')` |

If any selector returns `null`, update the relevant adapter in `extension/content/adapters.js`.

---

## 13. Commands to Run and Test the Project

```bash
# ── Run all tests (161 tests) ─────────────────────────────────────────────
npm run test:all

# ── Run only the pipeline + adapter unit tests ────────────────────────────
npm test

# ── Run only the backend integration tests (19 tests) ────────────────────
npm run test:server

# ── Regenerate extension icons ────────────────────────────────────────────
node scripts/generate-icons.js

# ── Start the backend proxy server (default port 3000) ───────────────────
npm run server
PORT=8080 npm run server

# ── Check the server is running ───────────────────────────────────────────
curl http://localhost:3000/health

# ── Test the analyze endpoint manually ───────────────────────────────────
curl -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"text": "This is the IRS. Pay now or face arrest."}'

# ── Load the extension in Chrome ─────────────────────────────────────────
# 1. Open chrome://extensions
# 2. Enable Developer mode (top-right toggle)
# 3. Click "Load unpacked"
# 4. Select the extension/ folder in this repository
# 5. Navigate to Gmail, open the popup, click Allow
# 6. Open an email — the PrivacyShield banner should appear above the message

# ── Git status ───────────────────────────────────────────────────────────
git status --short
git log --oneline -5
```

---

*Generated from live codebase inspection on branch `active-scanning`. Re-run `npm run test:all` to confirm current test status before starting new work.*
