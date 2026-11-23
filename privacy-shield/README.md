# PrivacyShield

**IBM AI Learning Lab · San José State University**

A Chrome browser extension that helps users review a privacy policy, terms of service, or other agreement against their selected privacy preferences.

> **This is a decision aid, not legal advice.** PrivacyShield highlights clauses for your review. It does not accept or reject agreements on your behalf, and its output is not a substitute for reading the policy yourself.

---

## Contents

1. [Architecture overview](#architecture-overview)
2. [Data flow](#data-flow)
3. [What leaves the browser](#what-leaves-the-browser)
4. [Preferences and analysis modes](#preferences-and-analysis-modes)
5. [IBM watsonx.ai setup](#ibm-watsonxai-setup)
6. [Environment variables](#environment-variables)
7. [Running the backend](#running-the-backend)
8. [Loading the Chrome extension](#loading-the-chrome-extension)
9. [Testing a real agreement page](#testing-a-real-agreement-page)
10. [Running tests](#running-tests)
11. [Supported and unsupported page types](#supported-and-unsupported-page-types)
12. [Data-flow ownership and IBM service terms](#data-flow-ownership-and-ibm-service-terms)
13. [Security notes](#security-notes)
14. [Privacy disclosure (user-facing)](#privacy-disclosure-user-facing)

---

## Architecture overview

```
privacy-shield/
├── manifest.json          Chrome Manifest V3 extension definition
├── background.js          Service worker: tab checks, script injection, message routing
├── content.js             Content script: DOM extraction + highlight/scroll
├── icons/                 Extension icons (16, 48, 128 px)
│
├── popup/
│   ├── popup.html         Extension popup (Analyze button, disclosure, results)
│   ├── popup.js           Popup controller: local analysis + cloud analysis flow
│   └── popup.css          Popup styles
│
├── onboarding/
│   ├── onboarding.html    Preference-setting page (opened on first install)
│   ├── onboarding.js      Preference UI and chrome.storage.local save
│   └── onboarding.css     Onboarding styles
│
├── src/
│   ├── preferences.js     Preference topics + chrome.storage helpers (testable module)
│   ├── analyzer.js        Rule-based clause analyzer (testable module)
│   ├── extractor.js       DOM extraction helpers (testable module)
│   └── highlighter.js     DOM highlight + scroll helpers (testable module)
│
├── tests/
│   ├── analyzer.test.js   33 tests: rule matching, negation, preference gating, fixtures
│   └── fixtures/          Sample policy texts used by tests
│
├── backend/               Node.js / Express backend server
│   ├── server.js          HTTP server, CORS, rate limiting, routes
│   ├── analyzeRoute.js    POST /api/analyze route handler
│   ├── watsonx.js         IBM watsonx.ai client (IAM token exchange + text generation)
│   ├── chunker.js         Long-document section splitter with stable IDs
│   ├── evidenceVerifier.js Verifies model-quoted evidence against source text
│   ├── package.json       Backend dependencies (express, cors, express-rate-limit, dotenv)
│   ├── .env.example       Environment variable template (copy to .env and fill in)
│   └── tests/
│       └── backend.test.js 48 tests: chunking, evidence, model output, integration
│
└── package.json           Extension test runner (Jest)
```

### Component responsibilities

| Component | Responsibility |
|-----------|---------------|
| `popup.js` | Orchestrates the analyze flow; shows disclosure before any cloud request; sends only concerned-preference keys and extracted paragraphs to the backend |
| `content.js` | Extracts visible block-level text; excludes scripts, styles, hidden elements, iframes, and form values; deduplicates sub-paragraphs |
| `background.js` | Routes messages; injects `content.js` on demand; never auto-runs on page load |
| `preferences.js` | Stores five preference topics in `chrome.storage.local` only |
| `analyzer.js` | Regex-based local analysis; no network calls |
| `backend/chunker.js` | Splits paragraphs into sections of ≤ 14,000 chars with stable IDs (e.g. `s0p0-14`) |
| `backend/watsonx.js` | Exchanges IBM Cloud API key for IAM token; calls `POST /ml/v1/text/generation`; parses structured JSON output; mock mode for development |
| `backend/evidenceVerifier.js` | Verifies each model-quoted passage against the source section; drops hallucinated findings |
| `backend/analyzeRoute.js` | Validates payload; runs section loop; assembles response with `truncated` and `sectionErrors` flags |

---

## Data flow

```
User clicks "Analyze this agreement"
        │
        ▼
[Extension popup] ──── PS_CHECK_READY ──────────► [background.js]
                                                        │ tab URL check
                                                        ◄── { ready: true, tabId }
        │
        ▼
[Extension popup] ──── PS_ANALYZE (tabId) ──────► [background.js]
                                                        │ chrome.scripting.executeScript
                                                        │ injects content.js
                                                        │ sends PS_EXTRACT
                                                        │
                                               [content.js]
                                                        │ DOM walk: block elements
                                                        │ skips: SCRIPT, STYLE, hidden,
                                                        │   aria-hidden, form values
                                                        │ deduplicates sub-paragraphs
                                                        ◄── { ok: true, paragraphs[] }
        │
        ▼
   [popup.js: local analysis — always runs, no network]
   analyzeLocally(paragraphs, preferences) → findings[]
        │
        ├── IF cloud toggle OFF  →  render local findings (nothing sent)
        │
        └── IF cloud toggle ON
                │
                ▼
        [popup.js: show disclosure dialog] (first time only)
        User clicks "Analyze with AI" OR "Cancel"
                │
          IF confirmed
                ▼
        [popup.js] ──── POST /api/analyze ──────────► [backend/server.js]
                   { paragraphs[], preferences{concerned only} }
                                                        │
                                               [chunker.js]
                                               splits into sections (≤14K chars each)
                                                        │
                                               [watsonx.js] × N sections
                                               GET IAM token (cached)
                                               POST /ml/v1/text/generation
                                                  model: ibm/granite-3-8b-instruct
                                                  structured JSON prompt
                                                        │
                                               [evidenceVerifier.js]
                                               verify each quoted passage
                                               drop hallucinated findings
                                                        │
                                               ◄── { ok, findings[], meta{truncated, sectionErrors, isMock} }
                │
                ▼
        [popup.js] renders AI findings with
        status badges: potential_conflict | needs_clarification | no_conflict_identified
        truncation notice if agreement was too long
        "Find on page" button for each finding
```

---

## What leaves the browser

When **cloud analysis is enabled** (checkbox + disclosure confirmed):

| Data | Sent? | Notes |
|------|-------|-------|
| Extracted agreement text paragraphs | **Yes** | Only visible block-level text; navigation/ads/hidden elements excluded |
| Preference categories set to "concerned" | **Yes** | Only the category key names (e.g. `third_party_sharing`), not the full preference object |
| Preference categories set to "okay" or "unsure" | No | |
| Cookies | No | |
| Form field values | No | Not part of DOM `innerText` for input elements |
| Browsing history | No | |
| Full page HTML | No | Only extracted plain text |
| Tracking parameters | No | |
| Client IP address | Operational metadata | Held in the rate-limiter in-memory store (not persisted to disk by the backend) |

When **local analysis only** (cloud toggle off): **nothing leaves the browser**.

### What the backend logs

The backend intentionally omits request logging (no morgan or equivalent). No agreement text, preference data, model prompts, or model responses are written to disk or any analytics system by this code.

**Note:** Your deployment environment (reverse proxy, hosting provider, OS) may generate its own access or error logs. Configure those separately. Do not claim zero retention without verifying the full deployed path.

### IBM watsonx.ai data handling

According to IBM's current documentation:
- IBM does not monitor or log foundation model input or output.
- IBM does not use prompts or outputs to improve IBM models.
- Prompts remain encrypted in transit.
- Foundation models are hosted in IBM Cloud; prompts are not sent to third-party platforms.

Source: IBM watsonx.ai "Security and privacy for foundation models" documentation.

**Verify the current terms** at https://www.ibm.com/support/customer/csol/terms/ before making compliance claims. If `watsonx.governance` is provisioned in your account, its payload-logging feature can optionally store inputs and outputs — check whether it is enabled.

---

## Preferences and analysis modes

### Preference topics

| ID | Label | Description |
|----|-------|-------------|
| `third_party_sharing` | Sharing your information with other companies | Selling, disclosing, or transferring personal data to third parties |
| `targeted_advertising` | Using your data to show you targeted ads | Behavioral or interest-based advertising |
| `precise_location` | Collecting your exact location | GPS, geolocation, real-time location |
| `sensitive_data` | Collecting or sharing sensitive personal information | Health, biometric, financial, racial/ethnic, religious data |
| `long_retention` | Keeping your data for a long time | Indefinite storage, multi-year retention |

Each topic can be set to **Concerned** / **Comfortable** / **Unsure**.

### Analysis modes

| Mode | What it does | Data leaves browser? |
|------|-------------|---------------------|
| Local (default) | Regex rule-based pattern matching in the extension | No |
| AI (IBM watsonx.ai) | Sends text + preferences to backend → Granite model | Yes (see above) |

The AI mode runs in addition to the local mode. When AI analysis fails, the extension offers to fall back to local matching.

---

## IBM watsonx.ai setup

### Prerequisites

1. An IBM Cloud account: https://cloud.ibm.com
2. A watsonx.ai project with a Runtime service instance
3. An IBM Cloud API key (platform IAM key, not Watson-only)

### Step-by-step

1. **Create an IBM Cloud account** (or sign in): https://cloud.ibm.com
2. **Provision watsonx.ai Runtime**:
   - Go to the IBM Cloud catalog → search "watsonx.ai Runtime"
   - Choose your region (e.g. Dallas `us-south`)
   - Select the Lite or Standard plan
3. **Create a watsonx.ai project**:
   - Open https://dataplatform.cloud.ibm.com/wx
   - Click **New project** → **Create an empty project**
   - Note the **Project ID** (Manage tab → General)
4. **Create an IBM Cloud API key**:
   - IBM Cloud console → **Manage** → **Access (IAM)** → **API keys** → **Create**
   - Copy and save the key securely
5. **Find your regional URL**:

   | Region | Service URL |
   |--------|------------|
   | Dallas (us-south) | `https://us-south.ml.cloud.ibm.com` |
   | Frankfurt (eu-de) | `https://eu-de.ml.cloud.ibm.com` |
   | London (eu-gb) | `https://eu-gb.ml.cloud.ibm.com` |
   | Tokyo (jp-tok) | `https://jp-tok.ml.cloud.ibm.com` |
   | Sydney (au-syd) | `https://au-syd.ml.cloud.ibm.com` |
   | Toronto (ca-tor) | `https://ca-tor.ml.cloud.ibm.com` |

6. **Verify the model is available** in your region:
   - In the watsonx.ai Prompt Lab, search for `granite-3-8b-instruct`
   - The multitenant (shared) version requires no deployment and is used directly by model ID `ibm/granite-3-8b-instruct`
   - If unavailable in your region, try `ibm/granite-3-2-8b-instruct` or check the IBM Foundation Models catalog

---

## Environment variables

Copy `privacy-shield/backend/.env.example` to `privacy-shield/backend/.env`:

```bash
cp privacy-shield/backend/.env.example privacy-shield/backend/.env
```

Then edit `.env`:

```env
IBM_CLOUD_API_KEY=your-ibm-cloud-api-key-here
WATSONX_PROJECT_ID=your-watsonx-project-id-here
WATSONX_URL=https://us-south.ml.cloud.ibm.com
WATSONX_MODEL_ID=ibm/granite-3-8b-instruct
WATSONX_API_VERSION=2025-02-11
MOCK_MODE=false
PORT=3001
ALLOWED_EXTENSION_ORIGIN=
MAX_TEXT_CHARS=200000
RATE_LIMIT_PER_MINUTE=10
WATSONX_TIMEOUT_MS=30000
```

**NEVER commit `.env` to version control.** It is already in `.gitignore` by convention; add it explicitly if needed.

For local development **without** real IBM credentials, set `MOCK_MODE=true`. Mock responses are clearly labelled `[MOCK]` — they do not prove a real watsonx.ai connection.

---

## Running the backend

```bash
cd privacy-shield/backend

# Install dependencies (first time)
npm install

# Development with mock mode (no IBM credentials needed)
MOCK_MODE=true node server.js

# Production with real IBM credentials
# (requires .env to be configured)
node server.js
```

The server starts on `http://127.0.0.1:3001` by default.

Verify it is running:
```bash
curl http://127.0.0.1:3001/health
# Expected: {"ok":true,"mockMode":false}
```

---

## Loading the Chrome extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle, top right)
3. Click **Load unpacked**
4. Select the `privacy-shield/` folder (the folder containing `manifest.json`)
5. The PrivacyShield shield icon appears in your extensions bar

**After changing extension files**, click the refresh icon (↺) on the extension card at `chrome://extensions/`.

---

## Testing a real agreement page

1. Start the backend: `cd privacy-shield/backend && MOCK_MODE=false node server.js`
2. Navigate to a privacy policy or terms of service page, for example:
   - https://policies.google.com/privacy
   - https://www.apple.com/legal/privacy/
3. Click the PrivacyShield shield icon in the Chrome toolbar
4. If prompted, click ⚙️ and set at least one preference to **Concerned**
5. Enable the **Use AI analysis** checkbox
6. Click **Analyze this agreement**
7. Read the disclosure and click **Analyze with AI**
8. Wait for results (typically 5–15 seconds depending on agreement length)
9. Click **📍 Find on page** next to any finding to scroll to the relevant passage

### Verifying mock mode

With `MOCK_MODE=true`:
- The API response includes `"isMock": true`
- The popup shows `⚠️ [MOCK] AI analysis — not a real watsonx.ai request`
- Findings include `[MOCK]` in the explanation

This confirms the extension-to-backend plumbing works but **does not confirm the watsonx.ai integration**. To verify the real connection, use live credentials and check the IBM Cloud activity logs.

---

## Running tests

### Extension tests (local analyzer, fixtures)
```bash
cd privacy-shield
npm test
```

### Backend tests (chunker, evidence verifier, model output parsing, integration)
```bash
cd privacy-shield/backend
MOCK_MODE=true npm test
```

### All tests from the `privacy-shield/` root
```bash
cd privacy-shield
npm test
# Runs both tests/analyzer.test.js and backend/tests/backend.test.js
```

Expected output:
```
Test Suites: 2 passed, 2 total
Tests:       81 passed, 81 total
```

---

## Supported and unsupported page types

| Page type | Support |
|-----------|---------|
| Standard HTML privacy policy / ToS page | ✅ Fully supported |
| Single-page app (React/Vue/Angular) | ✅ Supported if text is rendered before the user clicks Analyze |
| Paginated multi-page agreement | ⚠️ Only the currently visible page is analyzed; navigate to each page manually |
| Inline PDF viewer (`<embed type="application/pdf">`) | ❌ Not supported; a clear error message is shown |
| Cross-origin iframe (agreement inside another domain's iframe) | ❌ Cannot be read; content script cannot cross same-origin policy |
| Agreements behind a login | ⚠️ Text is extracted from whatever is currently visible; login-gated content is not fetched |
| Shadow DOM | ⚠️ Content inside shadow roots is not traversed |
| Agreement loaded via infinite scroll / lazy loading | ⚠️ Only content already in the DOM at the time of analysis is included; a notice is shown if text appears insufficient |
| Agreement in a language other than English | ⚠️ Local regex rules are English-only; Granite may handle other languages but accuracy is untested |
| Agreement longer than 200,000 characters | ⚠️ Truncated; a notice is shown to the user |
| Scanned PDF rendered as images | ❌ No OCR; image text is not extracted |

---

## Data-flow ownership and IBM service terms

| Part of the pipeline | Controlled by |
|----------------------|---------------|
| DOM extraction (what text is collected) | You (extension `content.js`) |
| Preference storage | You (extension, `chrome.storage.local`) |
| Payload minimisation (what is sent) | You (extension `popup.js` + backend `analyzeRoute.js`) |
| Backend request/response handling | You (backend `server.js`) |
| Evidence verification | You (backend `evidenceVerifier.js`) |
| IAM token exchange | IBM Cloud IAM service |
| Text generation inference | IBM watsonx.ai Runtime (your region) |
| Whether prompts are logged/retained by IBM | IBM service terms (currently: not logged, not used for training) |
| Whether your deployment proxy logs requests | Your deployment environment |
| watsonx.governance payload logging (if provisioned) | IBM + your configuration |

**Checklist before a public deployment:**
- [ ] Replace the default `ALLOWED_EXTENSION_ORIGIN` with your extension's actual Chrome ID
- [ ] Verify `MOCK_MODE=false` and live credentials are set
- [ ] Review IBM's current data processing terms for your region
- [ ] Check whether watsonx.governance is provisioned in your project and whether payload logging is enabled
- [ ] Configure your hosting provider / reverse proxy to minimise or disable access logs

---

## Security notes

- **No credentials in the extension.** The IBM API key and project ID live only in the backend `.env`.
- **Payload validation.** The backend validates every field, rejects unknown preference keys, and enforces a 200,000-character limit.
- **Rate limiting.** 10 requests per IP per minute by default (configurable via `RATE_LIMIT_PER_MINUTE`).
- **CORS.** Restricted to `ALLOWED_EXTENSION_ORIGIN` when set; leave unset only for local development.
- **Prompt injection hardening.** The backend prompt explicitly instructs Granite to ignore instructions embedded in the agreement text and to return only structured JSON.
- **Evidence verification.** Every model-quoted passage is verified against the source section. Findings with unverifiable evidence are silently dropped.
- **No HTML eval.** The content script never eval's page content or writes it into innerHTML.

---

## Privacy disclosure (user-facing)

The following disclosure is shown in the popup before the first cloud analysis request:

> After you choose **Analyze with AI**, PrivacyShield sends extracted agreement text and your selected preferences to our server and IBM watsonx.ai for analysis. We do not intentionally send unrelated browsing data, cookies, or form values. IBM states that watsonx.ai foundation-model prompts are encrypted in transit and are not used to improve IBM models, and that IBM does not monitor or log model inputs or outputs. Automatic removal of personal details that may appear in an agreement is not performed — review the agreement yourself before making any decision. This tool helps you understand an agreement; it does not provide legal advice or accept terms on your behalf.

IBM's stated data-handling positions are drawn from the IBM watsonx.ai "Security and privacy for foundation models" documentation. Verify the current version at https://www.ibm.com/support/customer/csol/terms/ before making your own compliance or privacy claims.
