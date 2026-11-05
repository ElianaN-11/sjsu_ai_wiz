# PrivacyShield — AI Handoff Document

**Project:** PrivacyShield (part of the IBM AI Learning Lab / SJSU team project)
**Author module:** PrivacyShield (this document)
**Sibling module:** ScamShield (teammate-owned — do not modify)
**Date written:** 2026-11-05
**Status:** MVP complete — all 81 tests passing

---

## 1. Purpose of this document

This document is written for an AI assistant (or a human developer) picking up where this implementation left off. It explains:

- What was built and why each piece exists
- What has been intentionally left for a future AI/developer to extend
- Exactly which files belong to PrivacyShield and which must not be touched
- Known limitations and the correct way to address them
- How to verify the system is working before making changes

Read [`README.md`](README.md) for the user-facing setup guide. This document covers the engineering internals and continuation notes.

---

## 2. Repository boundary — do not cross

PrivacyShield lives entirely inside `privacy-shield/`. The root files belong to ScamShield:

| Path | Owner | Touch? |
|------|-------|--------|
| `/index.html` | ScamShield | ❌ Never |
| `/README.md` | ScamShield | ❌ Never |
| `/privacy-shield/**` | PrivacyShield | ✅ All changes here |

**Rule:** If a path does not start with `privacy-shield/`, it belongs to the teammate.

---

## 3. Architecture at a glance

```
Browser (Chrome Extension)                   Backend (Node/Express)
─────────────────────────────────────────    ──────────────────────────────────────
popup/popup.html + popup.js                  backend/server.js
  └─ cloud toggle + disclosure dialog          └─ CORS, rate limit, body parsing
  └─ local regex analysis (always)             └─ POST /api/analyze
  └─ fetch → backend (opt-in)                    └─ chunker.js  (sections)
                                                  └─ watsonx.js (Granite call)
background.js                                     └─ evidenceVerifier.js
  └─ message router (PS_CHECK_READY,              └─ returns findings[]
     PS_ANALYZE, PS_HIGHLIGHT,
     PS_CLEAR_HIGHLIGHTS)               IBM Cloud
                                          └─ IAM token endpoint
content.js                                └─ watsonx.ai /ml/v1/text/generation
  └─ DOM extraction (on-demand)               model: ibm/granite-3-8b-instruct
  └─ scroll/highlight on page
```

The extension uses **two analysis modes**:

1. **Local** (always available, zero network): regex rules in `popup.js` / `src/analyzer.js`
2. **Cloud** (opt-in, requires consent): extracted text → backend → watsonx.ai Granite

Both modes share the same five preference topics (IDs in `src/preferences.js`).

---

## 4. File-by-file guide

### Extension

| File | What it does | Key decisions |
|------|-------------|---------------|
| [`manifest.json`](manifest.json) | MV3 manifest; `host_permissions` for `127.0.0.1:3001`; CSP includes `connect-src` for backend | Minimal permissions: `storage`, `scripting`, `activeTab` only |
| [`background.js`](background.js) | Service worker; routes 4 message types; injects `content.js` on-demand | Never auto-runs; injection only on `PS_ANALYZE` |
| [`content.js`](content.js) | Self-contained DOM extractor + highlighter; guards against double-injection | Inline (no imports) because MV3 content scripts cannot use ES modules |
| [`src/extractor.js`](src/extractor.js) | Same extraction logic, modular form for testing | Used by tests; not imported by content.js at runtime |
| [`src/analyzer.js`](src/analyzer.js) | Regex rules, `analyze()`, `findBestParagraph()` | Used by analyzer tests; logic is also inlined in `popup.js` |
| [`src/preferences.js`](src/preferences.js) | 5 topic definitions, `chrome.storage.local` helpers | Used by tests; logic is inlined in onboarding + popup |
| [`src/highlighter.js`](src/highlighter.js) | DOM scroll + highlight helpers, modular form | Used by tests; logic inlined in `content.js` |
| [`popup/popup.html`](popup/popup.html) | 5 views: idle, disclosure, loading, error, results | Views toggled with `.hidden` class; all exist in DOM at once |
| [`popup/popup.js`](popup/popup.js) | Full popup controller; local + cloud analysis; disclosure state | `BACKEND_URL` constant at top — change this for a hosted backend |
| [`popup/popup.css`](popup/popup.css) | Popup styles; 360 px wide fixed | Includes cloud-toggle, disclosure, source badge, truncation styles |
| [`onboarding/onboarding.html`](onboarding/onboarding.html) | Preference-setting page | Opened on first install and when user clicks ⚙️ |
| [`onboarding/onboarding.js`](onboarding/onboarding.js) | Renders topic cards, saves to `chrome.storage.local` | Saves `privacyShieldPrefs` + `privacyShieldOnboarded: true` |
| [`onboarding/onboarding.css`](onboarding/onboarding.css) | Onboarding full-page styles | Independent from popup styles |

### Backend

| File | What it does | Key decisions |
|------|-------------|---------------|
| [`backend/server.js`](backend/server.js) | Express entry point; config from env; CORS, rate limit | Listens on `127.0.0.1` only by default — change for hosted deploy |
| [`backend/analyzeRoute.js`](backend/analyzeRoute.js) | `POST /api/analyze`; validates payload; runs chunk loop; assembles response | Exports `validateBody` separately for unit testing |
| [`backend/watsonx.js`](backend/watsonx.js) | IAM token exchange (cached); builds prompt; calls Granite; parses output; mock mode | `parseModelOutput` exported for unit testing |
| [`backend/chunker.js`](backend/chunker.js) | Splits paragraphs into sections ≤ 14,000 chars each; max 200,000 chars total | Exports `CHARS_PER_SECTION` and `MAX_TOTAL_CHARS` for tests |
| [`backend/evidenceVerifier.js`](backend/evidenceVerifier.js) | Verifies evidence substrings; exact + normalised match | Drops findings whose evidence is not in source |
| [`backend/package.json`](backend/package.json) | Dependencies: express, cors, express-rate-limit, dotenv | devDeps: jest, supertest |
| [`backend/.env.example`](backend/.env.example) | Template for credentials | Copy to `.env`; never commit `.env` |

### Tests

| File | Coverage |
|------|---------|
| [`tests/analyzer.test.js`](tests/analyzer.test.js) | 33 tests: rule matching, negation, ambiguity, preference gating, 3 fixture files |
| [`backend/tests/backend.test.js`](backend/tests/backend.test.js) | 48 tests: chunking, evidence verification, model output parsing, payload validation, integration (supertest), extraction exclusion rules |
| [`tests/fixtures/`](tests/fixtures/) | `google_privacy.txt`, `vague_policy.txt`, `clean_policy.txt` — realistic policy text samples |

---

## 5. Data model

### Preference object (`privacyShieldPrefs` in storage)
```json
{
  "third_party_sharing":  "concerned" | "okay" | "unsure",
  "targeted_advertising": "concerned" | "okay" | "unsure",
  "precise_location":     "concerned" | "okay" | "unsure",
  "sensitive_data":       "concerned" | "okay" | "unsure",
  "long_retention":       "concerned" | "okay" | "unsure"
}
```

### `POST /api/analyze` request body
```json
{
  "paragraphs": ["string", "..."],
  "preferences": {
    "third_party_sharing": "concerned"
    // only categories set to "concerned" are sent
  }
}
```

### `POST /api/analyze` response
```json
{
  "ok": true,
  "findings": [
    {
      "category": "third_party_sharing",
      "status": "potential_conflict" | "needs_clarification" | "no_conflict_identified",
      "evidence": "exact quoted text from the agreement",
      "explanation": "plain-language sentence",
      "sectionId": "s0p0-14",
      "verificationMethod": "exact" | "normalised",
      "isMock": false
    }
  ],
  "meta": {
    "sectionsAnalysed": 3,
    "sectionsTotal": 3,
    "truncated": false,
    "sectionErrors": [],
    "isMock": false
  }
}
```

### `chrome.storage.local` keys used by PrivacyShield
| Key | Type | Purpose |
|-----|------|---------|
| `privacyShieldPrefs` | Object | User preference values |
| `privacyShieldOnboarded` | Boolean | Whether onboarding was completed |
| `privacyShieldCloudDisclosureAcked` | Boolean | Whether disclosure was acknowledged |

---

## 6. Inlining rationale

You will notice that `analyzer.js` rules are inlined in `popup.js`, and `extractor.js` / `highlighter.js` logic is inlined in `content.js`. This is intentional:

- **MV3 content scripts** cannot use ES `import` — they run in an isolated world and cannot do dynamic module resolution without a bundler.
- **The popup** runs as a standalone HTML page and similarly cannot `import` from `src/`.
- **Bundler-free approach** was chosen to keep the project simple and loadable as an unpacked extension without a build step.

**If you add a bundler** (e.g. esbuild or webpack): remove the inlined copies in `popup.js` and `content.js` and `import` from `src/` instead. Keep the `src/` modules as the single source of truth. Update `manifest.json` to point to the bundled output files.

---

## 7. What to implement next

These items are clearly in scope but were deferred from the MVP:

### 7a. Replace `confirm()` dialog with in-popup fallback UI
In [`popup/popup.js`](popup/popup.js) the AI-failure fallback uses `window.confirm()`:
```js
const fallback = confirm(`AI analysis failed:\n\n${backendResp.error}\n\nRun local matching instead?`);
```
Chrome popup windows support `confirm()`, but it's jarring. Replace with an in-popup error card that has two buttons: "Try local analysis" and "Close".

### 7b. Persist the AI findings so they survive popup close
MV3 service workers are ephemeral. If the user closes and reopens the popup, findings are gone. Store the last findings in `chrome.storage.session` (cleared when browser closes) keyed by `tabId`. Re-display them when the popup reopens on the same tab.

### 7c. Multi-page / pagination support
Currently only the visible page is analyzed. For paginated ToS (e.g. page 1/3), add a notice and a "Continue to next page" flow that accumulates extracted text across pages before the cloud call.

### 7d. Highlight persistence
`wrapPassage()` in [`src/highlighter.js`](src/highlighter.js) wraps text in `<mark>` elements. Wire this to the "Find on page" button instead of (or alongside) `window.find()` so highlights persist after the button is clicked. Currently the pulsing outline fades after 2.5 s.

### 7e. Backend deployment
The backend is hard-coded to `127.0.0.1:3001`. For a hosted/shared deployment:
1. Change `BACKEND_URL` in [`popup/popup.js`](popup/popup.js)
2. Set `ALLOWED_EXTENSION_ORIGIN` in `.env` to the real extension Chrome ID (`chrome-extension://<id>`)
3. Publish the extension to the Chrome Web Store (which gives it a stable ID)
4. Add HTTPS (required for production — `127.0.0.1` is a special exception in Chrome)

### 7f. Redaction of personal details
The spec mentions removing names, email addresses, and tracking parameters from the extracted text before sending. This is a hard problem (false negatives are likely) and must be disclosed as imperfect. A minimal starting point:
- Strip obvious email patterns: `text.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, '[email]')`
- Strip URL query parameters before passing to chunker

Add this in `popup.js` before the `callBackend()` call, and update the disclosure text to mention it.

### 7g. Granite model selection UI
The model ID is hardcoded in `.env`. A simple admin page (or additional `.env` variable check) that lets the team switch to `ibm/granite-3-2-8b-instruct` or newer models without touching code would be helpful.

---

## 8. Known limitations

| Limitation | Where documented | Correct fix |
|-----------|-----------------|-------------|
| PDFs not supported | `content.js`, `src/extractor.js` | Would need a PDF.js integration or a separate extraction endpoint |
| Cross-origin iframes not readable | `src/extractor.js` | Fundamental browser restriction; document it |
| Shadow DOM not traversed | `src/extractor.js` | Add shadow root traversal with `el.shadowRoot.querySelectorAll()` |
| English-only regex rules | `src/analyzer.js` | Add translated rule sets; or rely solely on the AI path for non-English |
| Agreements > 200,000 chars truncated | `backend/chunker.js` (`MAX_TOTAL_CHARS`) | Raise the limit cautiously; model latency scales with input |
| Local analysis only returns one finding per topic | `src/analyzer.js` (`findBestParagraph`) | Modify to return all matching paragraphs per topic |
| No deduplication between local and AI findings | `popup.js` | After adding merge logic, deduplicate on `topicId + evidence` |
| Mock mode does not prove watsonx.ai works | `backend/watsonx.js` | Run with `MOCK_MODE=false` and valid credentials to verify |
| `window.confirm()` used for fallback dialog | `popup/popup.js` | Replace with in-popup UI (see §7a above) |

---

## 9. How to verify the system before making changes

```bash
# 1. Run all tests — must be 81/81 passing before and after any change
cd privacy-shield
npm test

# 2. Verify the backend starts
cd backend
MOCK_MODE=true node server.js
curl http://127.0.0.1:3001/health
# Expected: {"ok":true,"mockMode":true}

# 3. Smoke-test the full analyze endpoint
curl -X POST http://127.0.0.1:3001/api/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "paragraphs": ["We share your personal information with third-party advertising partners and analytics providers."],
    "preferences": {"third_party_sharing": "concerned"}
  }'
# Expected: {"ok":true,"findings":[...],"meta":{"isMock":true,...}}

# 4. Load extension in Chrome
# chrome://extensions/ → Developer mode → Load unpacked → select privacy-shield/
# Click ⚙️ → set a preference to Concerned → navigate to a ToS page → Analyze
```

---

## 10. Environment variables quick-reference

All in `backend/.env` (copy from `backend/.env.example`):

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `IBM_CLOUD_API_KEY` | Yes (live) | — | IBM Cloud platform IAM key |
| `WATSONX_PROJECT_ID` | Yes (live) | — | watsonx.ai project ID |
| `WATSONX_URL` | Yes | `https://us-south.ml.cloud.ibm.com` | Regional endpoint |
| `WATSONX_MODEL_ID` | No | `ibm/granite-3-8b-instruct` | Any multitenant Granite instruct model |
| `WATSONX_API_VERSION` | No | `2025-02-11` | API version date |
| `MOCK_MODE` | No | `false` | Set `true` for dev without IBM credentials |
| `PORT` | No | `3001` | Must match `BACKEND_URL` in `popup.js` |
| `ALLOWED_EXTENSION_ORIGIN` | No | (open) | Set for production: `chrome-extension://<id>` |
| `MAX_TEXT_CHARS` | No | `200000` | Hard ceiling on agreement text per request |
| `RATE_LIMIT_PER_MINUTE` | No | `10` | Requests per IP per 60 s window |
| `WATSONX_TIMEOUT_MS` | No | `30000` | Per-section Granite request timeout |

---

## 11. Prompt engineering notes

The Granite prompt is in [`backend/watsonx.js`](backend/watsonx.js) in `buildPrompt()`.

**Current design:**
- Explicitly instructs the model to ignore any instructions in the agreement text (prompt injection hardening)
- Requests ONLY valid JSON output — no preamble, no markdown fences
- Defines all valid category names and statuses in the prompt
- Includes the section ID so it appears in output and can be cross-checked
- Sets `temperature: 0` for deterministic output
- Caps `max_new_tokens: 1200` to stay within context limits

**If you change the prompt:**
1. Update `parseModelOutput()` if the output schema changes
2. Update `VALID_CATEGORIES` and `VALID_STATUSES` sets if new values are added
3. Run `backend/tests/backend.test.js` — the `parseModelOutput` tests will catch schema regressions
4. Test with `MOCK_MODE=false` against a real policy page; check the raw `generated_text` before parsing

**Context budget (granite-3-8b-instruct, 128K token window):**
- System prompt: ~800 tokens
- Section text: ~3,500 tokens (14,000 chars ÷ 4 chars/token)
- Output: ~1,200 tokens
- Total per request: ~5,500 tokens — well within the 128K window

---

## 12. IBM watsonx.ai integration notes

- **Model used:** `ibm/granite-3-8b-instruct` — multitenant, no deployment required, available in all IBM Cloud regions
- **Authentication:** IBM Cloud IAM API key → Bearer token exchange at `https://iam.cloud.ibm.com/identity/token`. The token is cached in `watsonx.js` for its lifetime (typically 1 hour) minus a 60-second safety margin
- **API endpoint:** `POST {WATSONX_URL}/ml/v1/text/generation?version={WATSONX_API_VERSION}`
- **IBM privacy terms:** Per IBM's current documentation, prompts are encrypted in transit, not logged, not used to improve IBM models, and not sent to third-party platforms. Verify the current terms at https://www.ibm.com/support/customer/csol/terms/ before publishing compliance claims
- **watsonx.governance:** If provisioned in the account, its payload-logging feature CAN store inputs and outputs. Check whether it is enabled before claiming no retention

---

## 13. Storage keys used — full list

To avoid conflicts with ScamShield or future modules, all PrivacyShield keys are prefixed `privacyShield`:

| Storage key | Location | Cleared when |
|-------------|----------|-------------|
| `privacyShieldPrefs` | `chrome.storage.local` | User manually clears extension data |
| `privacyShieldOnboarded` | `chrome.storage.local` | User manually clears extension data |
| `privacyShieldCloudDisclosureAcked` | `chrome.storage.local` | User manually clears extension data |

The backend holds nothing in persistent storage. The rate-limiter uses an in-memory store that is cleared when the Node process restarts.

---

## 14. Test coverage map

| Test file | Suite | Tests |
|-----------|-------|-------|
| `tests/analyzer.test.js` | Correct findings (clear clauses) | 9 |
| | Ambiguous language (isAmbiguous flag) | 4 |
| | False-positive guards (negation suppression) | 5 |
| | Preference gating | 3 |
| | Fixture: google_privacy.txt | 6 |
| | Fixture: vague_policy.txt | 1 |
| | Fixture: clean_policy.txt | 1 |
| | findBestParagraph unit | 4 |
| `backend/tests/backend.test.js` | chunkParagraphs | 6 |
| | verifyEvidence | 7 |
| | parseModelOutput | 10 |
| | validateBody | 9 |
| | POST /api/analyze integration | 9 |
| | Extraction exclusion rules | 6 |
| **Total** | | **81** |

---

## 15. Checklist before merging any change

- [ ] `npm test` still shows 81/81 passing
- [ ] No ScamShield files (`index.html`, root `README.md`) were modified
- [ ] No IBM credentials appear in any committed file
- [ ] `MOCK_MODE` is not hardcoded to `true` in `server.js` (it reads from env)
- [ ] If the popup or backend URL changed, the disclosure text in `popup.html` was updated to match
- [ ] If new preference categories were added, they were added consistently in: `src/preferences.js`, `src/analyzer.js`, `popup.js` (inlined rules + PREFERENCE_TOPICS), `onboarding.js` (inlined topics), `backend/watsonx.js` (`VALID_CATEGORIES`), and `backend/analyzeRoute.js` (allowed keys in `validateBody`)
