# Gmail Scan Fix — Plan

## Top-Level Overview

**Problem:** After clicking Allow on Gmail and opening an email, no PrivacyShield banner appears.

**Root cause (confirmed from DevTools console):**

```
Denying load of chrome-extension://.../content/adapters.js.
Denying load of chrome-extension://.../content/overlay.js.
Denying load of chrome-extension://.../pipeline/scamAnalyzer.js.
Resources must be listed in the web_accessible_resources manifest key in order to be loaded by pages outside the extension.
```

The `web_accessible_resources` entry in `extension/manifest.json` has `"use_dynamic_url": true`.

When this flag is set, Chrome assigns a randomized, one-time URL to each listed resource instead of the stable `chrome-extension://<id>/path` URL. `loader.js` calls `chrome.runtime.getURL('content/main.js')` — which returns a *dynamic* URL — and Chrome loads `main.js` via that URL fine. But `main.js` then does static relative imports:

```js
import { getAdapter } from './adapters.js';       // resolves to stable URL
import { showBanner } from './overlay.js';         // resolves to stable URL
import * as scamModule from '../pipeline/scamAnalyzer.js'; // resolves to stable URL
```

The relative imports resolve to the **stable** `chrome-extension://` URLs, which are NOT on the dynamic-URL allowlist. Chrome blocks all three with the "must be listed in web_accessible_resources" error. `loader.js` catches the error silently, `start()` is never called, and no banner ever appears.

**Fix:** Remove `"use_dynamic_url": true` from the `web_accessible_resources` entry.
With stable URLs, `chrome.runtime.getURL('content/main.js')` returns the real URL, and all relative imports resolve correctly against the same origin.

**Scope:** One manifest field change. No JS code changes needed.

---

## Sub-Tasks

### Sub-Task 1 — Remove `use_dynamic_url` from manifest.json

- **Status:** `[ ] pending`

- **Intent:**
  Remove the `"use_dynamic_url": true` line from the `web_accessible_resources` block in `extension/manifest.json`. This is the sole cause of the import-denial errors seen in DevTools.

- **Expected Outcomes:**
  - `manifest.json` no longer contains `use_dynamic_url`.
  - `chrome.runtime.getURL('content/main.js')` returns a stable `chrome-extension://<id>/content/main.js` URL.
  - Chrome can load `content/main.js` and resolve all its relative imports (`adapters.js`, `overlay.js`, `scamAnalyzer.js` and its own imports) without any "Denying load" errors.
  - After reloading the extension unpacked and opening Gmail with an email, the PrivacyShield banner appears.

- **Todo List:**
  1. Open `extension/manifest.json`.
  2. In the `web_accessible_resources` array, remove the `"use_dynamic_url": true` line.
  3. Save the file.
  4. In Chrome → `chrome://extensions` → click the reload (↻) icon on the PrivacyShield extension.
  5. Open Gmail, open an email, verify the banner appears.

- **Relevant Context:**
  - File: `extension/manifest.json`, lines 22–33, `web_accessible_resources` block.
  - The MV3 `use_dynamic_url` option is optional (default `false`). It is only needed when you want to prevent cross-extension resource sharing by ID; we do not need it here.
  - Chrome documentation: "If `use_dynamic_url` is true, the resources can only be accessed using their dynamic URL." Relative imports from a dynamic-URL context resolve to the stable URL, which is then not on the allowlist.

---

### Sub-Task 2 — Confirm tests still pass

- **Status:** `[ ] pending`

- **Intent:**
  The manifest change has no effect on Node.js test code, but confirm all 161 tests still pass to avoid any regression.

- **Expected Outcomes:**
  - `npm run test:all` reports `161 pass, 0 fail`.

- **Todo List:**
  1. Run `npm run test:all` from the project root.
  2. Confirm output: `ℹ tests 161 … ℹ pass 161 … ℹ fail 0`.

- **Relevant Context:**
  - `package.json` `test:all` script runs 6 test files.
  - Previous run: 161/161 pass.

---

### Sub-Task 3 — Manual verification on Gmail

- **Status:** `[ ] pending`

- **Intent:**
  Confirm end-to-end that the banner now works correctly on Gmail after the manifest fix.

- **Expected Outcomes:**
  - No "Denying load" errors in DevTools Console.
  - A PrivacyShield banner appears above the open email body.
  - The banner correctly shows "Danger" for a scam email and "No warning signs" for a normal one.
  - "See full details" opens the results page correctly.

- **Todo List:**
  1. Go to `chrome://extensions`, reload the PrivacyShield extension.
  2. Navigate to Gmail, open an email with scam language (e.g. "This is the IRS. You have an arrest warrant. Pay $500 in gift cards immediately.").
  3. Verify: a banner appears above the email body with the red "Danger" verdict.
  4. Click "See full details" — verify the results page opens with the full analysis.
  5. Open a normal email — verify the green "No warning signs" banner appears.
  6. Open DevTools Console — confirm no "Denying load" errors.
  7. Check DevTools Console for the Gmail adapter selector:
     - Run `document.querySelectorAll('div.a3s')` — should return the message body element(s).
     - Run `document.querySelector('h2.hP')?.innerText` — should return the email subject.
     - If either returns nothing, the Gmail CSS classes have changed and `content/adapters.js` needs a selector update.
