# AI_HANDOFF.md — PrivacyShield · Scam Communication Analyzer

> **Branch:** `ScamAnalysisAIPipeline-(Eliana)`
> **Last verified:** All 131 automated tests pass · `npm run test:all`

---

## 1. Project Name and Purpose

**PrivacyShield** is an AI-powered browser extension built for the IBM AI Learning Lab at SJSU. It helps people — especially adults aged 60 and older with limited technical experience — protect themselves from two threats:

1. **Scam Communication Analyzer** *(this branch)* — analyzes pasted emails, text messages, chat messages, and voicemail transcripts for scam warning signs, then returns a plain-language risk verdict and recommended actions.
2. **Agreement and Terms Checker** *(separate branch)* — analyzes privacy policies and terms of service, highlighting concerning clauses in plain language.

The output is **advisory only** — not legal or financial advice. The extension never intercepts live calls or accesses private voicemail; the user must deliberately paste content.

---

## 2. Target Users

Adults aged 60 and older with limited technical experience, and their family members. The UX philosophy is large text, high contrast, plain-language alerts, and simple risk labels — no technical knowledge required.

---

## 3. Current Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser Extension  (extension/)                                 │
│                                                                  │
│  popup.html ──► popup.js                                         │
│                   │                                              │
│                   ▼                                              │
│  inputNormalizer.js  (clean + detect type)                       │
│                   │                                              │
│                   ▼                                              │
│  ruleEngine.js       (7-category offline rule matching)          │
│                   │                                              │
│                   ▼                                              │
│  scamAnalyzer.js     (score → structured AnalysisResult)         │
│                   │                                              │
│                   ▼                                              │
│  resultRenderer.js   (render verdict card into popup DOM)        │
└─────────────────────────────────────────────────────────────────┘
                            │
                  (future: POST /api/analyze)
                            │
┌─────────────────────────────────────────────────────────────────┐
│  Backend Proxy  (server/)                                        │
│                                                                  │
│  server/index.js                                                 │
│    GET  /health        → server status                           │
│    POST /api/analyze   → validates input; returns placeholder    │
│                          (IBM watsonx.ai NOT yet connected)      │
│                                                                  │
│  API keys read from .env ONLY — never in extension JS            │
└─────────────────────────────────────────────────────────────────┘
```

**Runtime:** Node.js ≥ 18. Zero npm dependencies — uses only Node built-in modules (`node:http`, `node:test`, `node:assert`).

**Module system:** ES Modules throughout (`"type": "module"` in `package.json`). All `import`/`export` — no `require()`.

---

## 4. Current Git Branch

```
ScamAnalysisAIPipeline-(Eliana)
```

### Recent commits (newest first)

| Hash | Message |
|---|---|
| `cb5c517` | Add secure backend proxy foundation |
| `160de04` | Build Tier 1 scam communication analyzer |
| `5731481` | chore: create PrivacyShield project structure |
| `5172cff` | Rename ScamShield to PrivacyShield and update README |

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
- **Extension UI** — accessible Chrome MV3 popup: labeled textarea, submit button, color-coded verdict card, plain-language advice

### Tier 1 — Backend Proxy Foundation

- `GET /health` → server status JSON
- `POST /api/analyze` → full input validation + structured placeholder response
- CORS configured for Chrome extension origins and localhost
- Environment variable template (`server/.env.example`)
- API key security model established

---

## 6. Important Files and Their Roles

### Extension

| File | Role |
|---|---|
| `extension/manifest.json` | Chrome MV3 manifest. Registers popup, enforces strict CSP. |
| `extension/popup.html` | Extension UI. Textarea, submit button, result panel, accessible markup. |
| `extension/popup.css` | Styles. Design tokens mirrored from `index.html`. Verdict-badge color classes. |
| `extension/popup.js` | Orchestrator. Button click → normalize → analyze → render. Spinner, validation, keyboard shortcut. |
| `extension/pipeline/inputNormalizer.js` | Cleans raw pasted text. Strips HTML, decodes entities, collapses whitespace, infers input type. |
| `extension/pipeline/ruleEngine.js` | All 7 rule categories as `RegExp` arrays. Offline. Returns matched categories + fired signals + personal info. |
| `extension/pipeline/scamAnalyzer.js` | Main analyzer. Calls normalizer + rule engine, scores risk, classifies scam type, builds full `AnalysisResult`. |
| `extension/pipeline/resultRenderer.js` | DOM renderer. Translates `AnalysisResult` into a verdict card in the popup. |

### Backend

| File | Role |
|---|---|
| `server/index.js` | HTTP proxy server. Routes, validation, CORS, placeholder response. Exports `createAppServer()` for testing. |
| `server/.env.example` | Env var template. `PORT`, `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`. |

### Tests

| File | Role |
|---|---|
| `tests/inputNormalizer.test.js` | 25 unit tests for normalizer (whitespace, HTML, entities, type detection, edge cases). |
| `tests/ruleEngine.test.js` | 47 unit tests — one per rule pattern + false-positive check + all 10 scam fixture assertions. |
| `tests/scamAnalyzer.test.js` | 40 unit tests — result shape, all 4 risk levels, scam types, warning signs, actions. |
| `tests/server.test.js` | 19 integration tests — health, valid request, empty/non-string/oversized text, 404, CORS preflight. |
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

All tests verified on `2026-11-11`. Run with `npm run test:all`.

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
| **Total** | | **131** | **✅ 131 / 131** |

---

## 8. Security Requirements

These are hard constraints, not guidelines:

1. **API keys never go in extension JS.** The extension bundle is readable by anyone who installs it. All IBM credentials (`WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`) live in `server/.env` only.
2. **`.env` is git-ignored.** Only `server/.env.example` (with empty placeholder values) is tracked. The `.gitignore` already excludes `.env` and `.env.*`.
3. **CORS is not open.** The server allows `chrome-extension://` origins and `null` (local popup). `Access-Control-Allow-Credentials` is never set.
4. **No logging of message content.** User-pasted messages are analyzed but never stored, logged, or sent anywhere beyond the analysis call — consistent with the "No data collected" promise on `index.html`.
5. **Credentials are not committed, even in comments.** The `WATSONX_*` variables in `server/index.js` are read-only references, currently commented out until the AI layer is activated.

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
| MVP input: pasted text only | No live call interception; user must deliberately paste content |
| Screenshot / audio deferred | Out of MVP scope per README |
| `resultRenderer.js` is DOM-only | Safe to import anywhere; only accesses `document` inside the exported function |
| `server/index.js` exports `createAppServer()` | Enables ephemeral-port testing without a real running server |
| Risk scoring uses escalating pairs | Some category combinations (impersonation+threat) are far more dangerous than others; treated as high regardless of total count |

---

## 10. Features Not Implemented Yet

| Feature | Notes |
|---|---|
| **IBM watsonx.ai / Granite integration** | `server/index.js` currently returns a placeholder. The route, validation, and response shape are ready. Needs: env vars loaded, prompt engineering, API call wired. |
| **`watsonxClient.js` (extension side)** | The extension-side module that calls `POST /api/analyze`. Not yet created. |
| **AI fallback in `popup.js`** | `popup.js` currently calls only `scamAnalyzer.analyze()` (rules only). Needs a second path that calls the proxy when rule confidence is low. |
| **Extension icon** | `manifest.json` has no icon. Chrome shows a default puzzle-piece icon. |
| **URL reputation checking** | Currently only structural heuristics (IP addresses, unusual TLDs, shorteners). No live URL reputation API. |
| **Screenshot / image analysis** | Deferred per README. Requires OCR integration. |
| **Audio / voicemail transcription** | Deferred per README. Users must paste a transcript manually. |
| **Selected-text integration** | Content script to grab selected text from a webpage. Future scope. |
| **`resultRenderer.js` unit tests** | Renderer is DOM-dependent. Needs `jsdom` or a browser test harness (Playwright/Puppeteer). |
| **Agreement and Terms Checker** | Feature 2 per README — belongs to a separate branch. |
| **Production CORS** | Current CORS allows any `chrome-extension://` origin. Production should lock to the specific published extension ID. |
| **Rate limiting** | No rate limiting on `POST /api/analyze`. Should be added before public deployment. |

---

## 11. Exact Next Recommended Task

**Wire IBM watsonx.ai into the backend proxy.**

The proxy, validation, and response shape are all in place. The next step is activating the AI layer:

1. **Load env vars** in `server/index.js` — uncomment and use `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`
2. **Write `server/watsonxClient.js`** — a module that builds the Granite prompt, calls the IBM watsonx.ai text generation REST API, and maps the response to the agreed `AnalysisResult` shape
3. **Update `handleAnalyze()`** in `server/index.js` — replace the placeholder response with a call to `watsonxClient.js`
4. **Prompt engineering** — craft a system prompt instructing Granite to classify the input as scam/not-scam, name the scam type, list warning signs, and suggest actions; include the six-field JSON output format
5. **Write `extension/pipeline/watsonxClient.js`** — extension-side module that calls `POST /api/analyze` on the proxy; handles timeouts and network errors gracefully
6. **Update `popup.js`** — add a fallback path: if rule confidence is `low` or `uncertain`, call `watsonxClient.js` then merge AI result with rule result
7. **Add backend AI tests** — extend `tests/server.test.js` with tests for the live AI path (use a mock or check that `meta.aiEnabled` becomes `true`)

> **Prerequisites before starting:** Obtain `WATSONX_API_KEY` and `WATSONX_PROJECT_ID` from IBM Cloud, create `server/.env` from `server/.env.example`, and confirm the model endpoint URL.

---

## 12. Commands to Run and Test the Project

```bash
# ── Install (no npm deps required — but run this if node_modules appears) ──
# npm install   # currently nothing to install

# ── Run all tests (131 tests) ─────────────────────────────────────────────
npm run test:all

# ── Run only the pipeline unit tests (112 tests) ─────────────────────────
npm test

# ── Run only the backend integration tests (19 tests) ────────────────────
npm run test:server

# ── Start the backend proxy server (default port 3000) ───────────────────
npm run server
# Override port:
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

# ── Git status ───────────────────────────────────────────────────────────
git status --short
git log --oneline -5
```

---

*Generated from live codebase inspection on branch `ScamAnalysisAIPipeline-(Eliana)`. Re-run `npm run test:all` to confirm current test status before starting new work.*
