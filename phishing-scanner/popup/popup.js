/**
 * popup/popup.js
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT THIS FILE DOES
 * ─────────────────────────────────────────────────────────────────────────────
 * This is the entry point for the extension popup — the small panel that
 * appears when you click the extension icon in the Chrome toolbar.
 *
 * It does four things:
 *   1. Wires up the "Scan This Page" button so the user controls when a scan
 *      runs (rather than scanning automatically on every page load).
 *   2. Asks Chrome which tab the user is currently looking at
 *      (chrome.tabs.query).
 *   3. Reads the most recent ScanResult from session storage
 *      (chrome.storage.session).
 *   4. Renders that result into the popup HTML — or shows a "no data" message
 *      if no scan has been run yet.
 *
 * DEPENDS ON:
 *   chrome.storage.session  — Chrome Extension Storage API (session-scoped,
 *                             cleared when the browser window closes).
 *   chrome.tabs             — Chrome Extension Tabs API.
 *   chrome.scripting        — Chrome Extension Scripting API (used to inject
 *                             the scanner scripts into the active tab on demand).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * KEY CS CONCEPT — Asynchronous programming
 * ─────────────────────────────────────────────────────────────────────────────
 * Most code you write runs *synchronously*: the interpreter executes one line,
 * finishes it completely, then moves to the next.  You always know the exact
 * order things happen in.
 *
 * Some operations — reading from storage, making network requests, querying
 * the OS — take an unpredictable amount of time.  If JavaScript waited for
 * them (i.e. blocked the thread), the browser UI would freeze.  Instead,
 * JavaScript uses *asynchronous* programming: you hand the browser a callback
 * function and say "call this when you're done".  The browser kicks off the
 * work in the background and carries on rendering the page; when the work is
 * ready, it places your callback onto the event queue to run next.
 *
 * There are two main ways to express this in modern JavaScript:
 *
 *   1. Callbacks (older style, used by the Chrome Extension APIs here):
 *      You pass a function as an argument; the API calls it with the result.
 *      Example:
 *        chrome.storage.session.get('key', function(data) {
 *          // runs after storage has been read — data is available here
 *          console.log(data.key);
 *        });
 *        // This line runs IMMEDIATELY, before the callback above fires.
 *        console.log('this runs first');
 *
 *   2. Promises / async-await (modern style):
 *      Functions return a Promise object.  You can chain .then() or use the
 *      `await` keyword inside an `async` function to write code that looks
 *      synchronous but runs asynchronously.
 *      Example:
 *        const data = await chrome.storage.session.get('key');
 *
 * This file uses the callback style because the Manifest V3 versions of the
 * Chrome Extension APIs still accept (and in some cases require) callbacks.
 * The logic is identical either way — just a different syntax.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ─────────────────────────────────────────────────────────────────────────────
// Main entry point
// ─────────────────────────────────────────────────────────────────────────────

/**
 * WHY DOMContentLoaded instead of window.onload?
 *
 * `DOMContentLoaded` fires as soon as the browser has fully parsed the HTML
 * document and built the DOM tree.  It does NOT wait for images, stylesheets,
 * or other external resources to finish loading.
 *
 * `window.onload` fires only after EVERYTHING on the page has finished
 * loading — including every image, font, and stylesheet.
 *
 * For this popup:
 *   - The HTML is tiny and loads almost instantly.
 *   - There are no external images to wait for.
 *   - We need to read the DOM (getElementById) immediately.
 *
 * Using DOMContentLoaded means the script runs as soon as the DOM is ready
 * (which is very fast) rather than waiting unnecessarily for resources that
 * do not even exist in this popup.
 *
 * `defer` on the <script> tag in popup.html already delays execution until
 * the DOM is parsed, so these two approaches are equivalent here.
 * DOMContentLoaded is kept as a defensive best practice.
 */
document.addEventListener('DOMContentLoaded', () => {

  // ─────────────────────────────────────────────────────────────────────────
  // "Scan This Page" button
  //
  // WHY chrome.scripting.executeScript INSTEAD OF content_scripts in manifest?
  //
  //   manifest.json's "content_scripts" entry causes Chrome to inject the
  //   scanner into EVERY page the user visits, automatically, before they've
  //   asked for anything to happen.  This has two problems:
  //
  //     1. Privacy: the scanner reads the page's DOM on every site, even sites
  //        the user has no reason to scan.
  //     2. Performance: injecting and running three JS files on every page load
  //        has a small but real cost, even for pages that are perfectly safe.
  //
  //   The on-demand approach used here only runs the scanner when the user
  //   explicitly clicks "Scan This Page".  It requires the "scripting"
  //   permission in manifest.json (which is already listed there).
  //
  // WHY THREE SEPARATE executeScript CALLS?
  //
  //   Each call injects one file.  The files must be injected IN ORDER because
  //   each depends on globals defined by the previous one:
  //     rules.js   — defines checkKeywords, checkURLs, checkSenderDomain
  //     scanner.js — depends on rules.js; defines scanPage
  //     content.js — depends on both; calls scanPage and highlights results
  //
  //   chrome.scripting.executeScript does not guarantee ordering across
  //   multiple parallel calls, so we use async/await to inject them
  //   sequentially.
  //
  // WHY POLLING INSTEAD OF AWAITING THE RESULT DIRECTLY?
  //
  //   chrome.scripting.executeScript returns whatever value the injected
  //   script's last expression evaluates to.  content.js ends with a call to
  //   chrome.runtime.sendMessage (which returns undefined), so we cannot get
  //   the ScanResult back through the return value.
  //
  //   Instead, content.js writes the ScanResult to chrome.storage.session,
  //   and the popup polls that storage key every 200 ms until the value
  //   appears (or 5 seconds pass without a result).  This is a simple and
  //   reliable way to pass data from an injected script back to the popup.
  // ─────────────────────────────────────────────────────────────────────────
  const scanBtn = document.getElementById('scan-btn');

  scanBtn.addEventListener('click', async () => {
    // Disable the button and update its label so the user knows work is
    // in progress and can't accidentally trigger a second scan.
    scanBtn.disabled = true;
    scanBtn.textContent = 'Scanning…';

    try {
      // Find the active tab in the current window — this is the page we
      // will inject the scanner into.
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

      // ── Inject the scanner scripts in dependency order ──────────────────
      //
      // chrome.scripting.executeScript({ target, files }) injects the listed
      // JS files into the given tab.  The "scripting" permission in
      // manifest.json is what allows the extension to do this.
      //
      // We await each call so the next file is only injected AFTER the
      // previous one has finished executing — ensuring globals defined by
      // rules.js are available when scanner.js runs, and so on.
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['scanner/rules.js'],
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['scanner/scanner.js'],
      });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/content.js'],
      });

      // ── Inject the highlight stylesheet ─────────────────────────────────
      //
      // chrome.scripting.insertCSS works like executeScript but for CSS files.
      // It injects the stylesheet into the page so the highlight spans and
      // link classes added by content.js are actually visible.
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content/highlight.css'],
      });

      // ── Poll for the scan result ─────────────────────────────────────────
      //
      // content.js writes the ScanResult to chrome.storage.session under the
      // key 'scanResult'.  We check every 200 ms, up to 25 times (5 seconds
      // total), waiting for that key to be populated.
      //
      // WHY POLLING?  See the comment above the click listener.
      const MAX_ATTEMPTS  = 25;   // 25 × 200 ms = 5 000 ms maximum wait
      const POLL_INTERVAL = 200;  // milliseconds between each check

      let attempts = 0;
      const pollInterval = setInterval(async () => {
        attempts++;

        const data = await chrome.storage.session.get('scanResult');

        if (data.scanResult) {
          // Found it — stop polling and display the result.
          clearInterval(pollInterval);

          // Clear any previous state that might be showing (e.g. "no data").
          resetPopupState();

          renderResult(data.scanResult, tab);
          // Leave the button hidden now that results are on screen — the user
          // can close and reopen the popup to scan again (which clears state).
          scanBtn.style.display = 'none';

        } else if (attempts >= MAX_ATTEMPTS) {
          // Timed out — the scan took longer than 5 seconds or something went
          // wrong.  Re-enable the button so the user can try again.
          clearInterval(pollInterval);
          scanBtn.disabled = false;
          scanBtn.textContent = 'Scan This Page';

          document.getElementById('summary').textContent =
            'Scan timed out — please try again.';
        }
      }, POLL_INTERVAL);

    } catch (err) {
      // Something unexpected went wrong (e.g. the tab is a chrome:// page
      // that extensions are not allowed to access).
      console.error('[Phishing Scanner] Scan failed:', err);
      scanBtn.disabled = false;
      scanBtn.textContent = 'Scan This Page';

      document.getElementById('summary').textContent =
        'Could not scan this page. Try a regular http/https page.';
    }
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Step 1 — Find out which tab the user is currently looking at.
  //
  // WHY chrome.tabs.query({ active: true, currentWindow: true })?
  //
  // The browser can have many windows open, and each window can have many
  // tabs.  This query filters to:
  //   active: true       — only the tab that is currently selected / visible
  //   currentWindow: true — only within the window the user is interacting with
  //
  // The callback receives an array `tabs`.  Because we filtered to exactly one
  // active tab per window, tabs[0] is always the tab we care about.
  //
  // We need the tab object so we can display the scanned page's URL at the
  // top of the popup, helping the user know which page was scanned if they
  // have multiple tabs open.
  // ─────────────────────────────────────────────────────────────────────────
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {

    // ───────────────────────────────────────────────────────────────────────
    // Step 2 — Read the most recent scan result from session storage.
    //
    // chrome.storage.session stores data for the lifetime of the browser
    // session (cleared when the browser is closed).  content.js writes the
    // ScanResult here after each scan; popup.js reads it back here.
    //
    // 'scanResult' is the key we look up — it matches the key used in
    // content.js when saving.
    //
    // This callback is nested inside the tabs callback because we need
    // `tabs[0]` later when calling renderResult().  Nesting callbacks like
    // this is sometimes called "callback chaining".  In a larger codebase
    // you would refactor this with async/await to avoid deep nesting.
    // ───────────────────────────────────────────────────────────────────────
    chrome.storage.session.get('scanResult', (data) => {
      console.log('[Phishing Scanner] popup storage.get result:', data);

      if (!data.scanResult) {
        // No scan has been run yet (or session storage was cleared).
        renderNoData();
      } else {
        renderResult(data.scanResult, tabs[0]);
      }

    }); // end storage callback
  }); // end tabs callback

}); // end DOMContentLoaded

// ─────────────────────────────────────────────────────────────────────────────
// resetPopupState()
//
// Clears any text or CSS classes that a previous call to renderNoData() or
// renderResult() may have left behind.  Called before rendering fresh results
// so the UI doesn't show stale content alongside the new scan.
// ─────────────────────────────────────────────────────────────────────────────
function resetPopupState() {
  const banner = document.getElementById('banner');
  // Remove all risk-* classes so the new renderResult() call can add the
  // correct one without the old class lingering.
  banner.className = '';
  banner.textContent = '';

  document.getElementById('summary').textContent   = '';
  document.getElementById('page-url').textContent  = '';
  document.getElementById('findings-list').innerHTML = '';
}

// ─────────────────────────────────────────────────────────────────────────────
// renderNoData()
//
// Called when chrome.storage.session returns nothing for 'scanResult'.
// Shows a neutral banner and prompts the user to use the Scan button.
// ─────────────────────────────────────────────────────────────────────────────
function renderNoData() {
  const banner = document.getElementById('banner');
  banner.classList.add('risk-none');
  banner.textContent = 'No scan data';

  document.getElementById('summary').textContent =
    "Click 'Scan This Page' to analyse the current tab.";

  // No meaningful data to send to the AI agent — keep that button hidden.
  document.getElementById('send-ai-btn').style.display = 'none';
}

// ─────────────────────────────────────────────────────────────────────────────
// renderResult(result, tab)
//
// @param {ScanResult} result — the object stored by content.js, shaped as:
//   {
//     url        : string
//     scannedAt  : string  (ISO 8601)
//     riskScore  : number
//     riskLevel  : "none" | "low" | "medium" | "high"
//     findings   : Finding[]
//     rawExtract : { bodyText, links, senderText }
//   }
//
// @param {chrome.tabs.Tab} tab — the active tab (may be undefined if the
//   API returned an empty array; guarded below).
//
// Populates all four visible sections of the popup.
// ─────────────────────────────────────────────────────────────────────────────
function renderResult(result, tab) {

  // ── Banner ──────────────────────────────────────────────────────────────
  const banner = document.getElementById('banner');

  // Map riskLevel → CSS class and display label.
  // The CSS classes (risk-high etc.) are defined in popup.css.
  const LEVEL_MAP = {
    high:   { cssClass: 'risk-high',   label: '⚠ HIGH RISK'           },
    medium: { cssClass: 'risk-medium', label: '⚠ MEDIUM RISK'         },
    low:    { cssClass: 'risk-low',    label: 'LOW RISK'               },
    none:   { cssClass: 'risk-none',   label: '✓ NO THREATS DETECTED'  },
  };

  // Use 'none' as the fallback if riskLevel is somehow unrecognised.
  const levelInfo = LEVEL_MAP[result.riskLevel] || LEVEL_MAP['none'];
  banner.classList.add(levelInfo.cssClass);
  banner.textContent = levelInfo.label;

  // ── Summary line ─────────────────────────────────────────────────────────
  const count = result.findings.length;
  document.getElementById('summary').textContent =
    count > 0
      ? `${count} finding(s) — score: ${result.riskScore}`
      : 'No findings';

  // ── Page URL ─────────────────────────────────────────────────────────────
  // We show the URL that was embedded in the ScanResult (result.url) rather
  // than tab.url so the popup always reflects the page that was actually
  // scanned, even if the tab has since navigated away.
  const rawUrl = result.url || (tab && tab.url) || '(unknown)';
  // Truncate long URLs so they fit on a single line in the 320px popup.
  const displayUrl = rawUrl.length > 60
    ? rawUrl.slice(0, 60) + '…'
    : rawUrl;
  document.getElementById('page-url').textContent = displayUrl;

  // ── Findings list ─────────────────────────────────────────────────────────
  const list = document.getElementById('findings-list');

  if (count === 0) {
    // Empty-state message — no cards needed.
    const noFindings = document.createElement('p');
    noFindings.className = 'no-findings';
    noFindings.textContent = 'No suspicious content detected on this page.';
    list.appendChild(noFindings);
  } else {
    // Build one card per finding and append it to the list container.
    for (const finding of result.findings) {
      list.appendChild(createFindingCard(finding));
    }
  }

  // ── "Send to AI Agent" button ──────────────────────────────────────────────
  const btn = document.getElementById('send-ai-btn');
  const aiResponseDiv = document.getElementById('ai-response');

  btn.addEventListener('click', async () => {
    // ── SECURITY NOTE ──────────────────────────────────────────────────────
    // Putting an API key directly in a browser extension is only acceptable
    // for personal/educational use.  If you publish this extension to the
    // Chrome Web Store, every user who installs it would see your key by
    // inspecting the extension files — do not do that with a real key.
    //
    // For a production extension you would proxy all AI requests through a
    // back-end server you control, and the key would live only on that server.
    //
    // WHY TWO-STEP AUTH (IAM token)?
    //
    //   IBM's APIs use OAuth 2.0 bearer tokens rather than accepting raw API
    //   keys directly.  The flow is:
    //     1. Exchange the long-lived API key for a short-lived bearer token
    //        (valid ~1 hour) by calling iam.cloud.ibm.com.
    //     2. Use that bearer token as the Authorization header on every call
    //        to the actual watsonx.ai endpoint.
    //
    //   This way the secret API key travels only once (to the IAM service)
    //   and the token that travels to other services cannot be used to
    //   generate new tokens or manage your account.
    // ──────────────────────────────────────────────────────────────────────

    // Guard: check that the user has filled in config.js.
    // WATSONX_API_KEY is a global defined in config.js (loaded before this
    // script).  If the user has not filled it in it will be an empty string.
    if (!WATSONX_API_KEY) {
      aiResponseDiv.textContent =
        'Please fill in your API key and Project ID in config.js before using this feature.';
      return;
    }

    try {
      // Disable the button so the user can't trigger a second request while
      // one is already in flight.
      btn.disabled = true;
      btn.textContent = 'Analysing…';

      // Show a loading message while we wait for the network.
      aiResponseDiv.className = 'ai-loading';
      aiResponseDiv.textContent = 'Waiting for AI…';

      // Step 1 — exchange the API key for a short-lived IAM bearer token.
      const iamToken = await getIamToken(WATSONX_API_KEY);

      // Step 2 — build the natural-language prompt from the scan result.
      const promptText = buildPrompt(result);

      // Step 3 — send the prompt to the watsonx.ai Granite model.
      const aiText = await callWatsonx(iamToken, promptText);

      // Display the AI's response.  We use textContent (not innerHTML) so
      // any HTML-like characters in the response are shown as plain text
      // rather than being parsed and executed by the browser.
      aiResponseDiv.className = '';
      aiResponseDiv.textContent = aiText;

    } catch (err) {
      // Something went wrong — show the error message so the user knows what
      // happened (e.g. "Failed to fetch" means the URL is blocked by CORS or
      // the host_permissions in manifest.json are missing).
      console.error('[Phishing Scanner] AI call failed:', err);
      aiResponseDiv.className = '';
      aiResponseDiv.textContent = `Error: ${err.message}`;
    } finally {
      // Always re-enable the button so the user can try again.
      btn.disabled = false;
      btn.textContent = 'Send to AI Agent';
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// buildPrompt(result)
//
// @param {ScanResult} result — the full scan result object from content.js.
// @returns {string} — a formatted natural-language prompt ready to send to the
//   Granite model.
//
// WHY A SEPARATE FUNCTION?
//
//   Keeping prompt construction separate from the click handler makes it easy
//   to read, test, and change the prompt wording without touching the network
//   logic.  Pure functions (no side effects, same output for same input) are
//   simpler to reason about than code that mixes string building with fetch().
//
// PROMPT ENGINEERING NOTE:
//
//   Large language models respond better when you give them a clear role
//   ("You are a phishing detection assistant") and structured input (headings,
//   labelled sections).  Including the full JSON at the end lets the model
//   access any field we didn't explicitly mention in the text sections.
// ─────────────────────────────────────────────────────────────────────────────
function buildPrompt(result) {
  // Build the findings section — one line per finding, or "None".
  let findingsText;
  if (!result.findings || result.findings.length === 0) {
    findingsText = 'None';
  } else {
    findingsText = result.findings
      .map(f => `[${f.severity.toUpperCase()}] [${f.ruleCategory}] ${f.description} — ${f.evidence}`)
      .join('\n');
  }

  // Build the links section — up to 20 links, or "None".
  let linksText;
  if (!result.rawExtract || !result.rawExtract.links || result.rawExtract.links.length === 0) {
    linksText = 'None';
  } else {
    linksText = result.rawExtract.links
      .slice(0, 20)
      .map((link, i) => `${i + 1}. ${link.href}  (display: "${link.displayText}")`)
      .join('\n');
  }

  // Take the first 500 characters of the page body text for context.
  const bodyExcerpt = (result.rawExtract && result.rawExtract.bodyText)
    ? result.rawExtract.bodyText.slice(0, 500)
    : '(no body text extracted)';

  return (
    'You are a phishing detection assistant. Analyse the following web page scan ' +
    'and give a clear verdict: is this page likely a phishing attempt? Explain your reasoning.\n\n' +
    `Page URL: ${result.url}\n` +
    `Scanned At: ${result.scannedAt}\n` +
    `Risk Score: ${result.riskScore} (${result.riskLevel.toUpperCase()})\n\n` +
    '--- FINDINGS ---\n' +
    findingsText + '\n\n' +
    '--- PAGE TEXT EXCERPT (first 500 chars) ---\n' +
    bodyExcerpt + '\n\n' +
    '--- LINKS ON PAGE ---\n' +
    linksText + '\n\n' +
    'Full scan data (JSON):\n' +
    JSON.stringify(result, null, 2)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// getIamToken(apiKey)
//
// @param {string} apiKey — your IBM Cloud API key (from config.js).
// @returns {Promise<string>} — resolves to a short-lived IAM bearer token.
//
// WHAT IS AN IAM TOKEN?
//
//   IBM Cloud uses OAuth 2.0 for authentication.  Rather than sending your
//   secret API key on every request, you first exchange it for a temporary
//   "bearer token" (a long string that starts with "eyJ…").  This token:
//     - Is valid for approximately 1 hour.
//     - Can be sent to any IBM service to prove you are authorised.
//     - Cannot itself be used to generate more tokens or manage your account.
//
//   For this demo we fetch a fresh token on every button click.  In a
//   production app you would cache the token and only refresh it when it is
//   about to expire, to avoid unnecessary round-trips to the IAM service.
//
// CONTENT-TYPE NOTE:
//
//   The IAM token endpoint expects the body to be URL-encoded
//   (application/x-www-form-urlencoded), the same format a plain HTML <form>
//   would submit.  This is different from the JSON bodies used by most modern
//   APIs.
// ─────────────────────────────────────────────────────────────────────────────
async function getIamToken(apiKey) {
  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    // The body is URL-encoded key=value pairs, just like a form submission.
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${apiKey}`,
  });

  if (!response.ok) {
    throw new Error(`IAM token request failed: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  // data.access_token is the bearer token string we need for subsequent calls.
  return data.access_token;
}

// ─────────────────────────────────────────────────────────────────────────────
// callWatsonx(iamToken, promptText)
//
// @param {string} iamToken  — short-lived bearer token from getIamToken().
// @param {string} promptText — the formatted prompt string from buildPrompt().
// @returns {Promise<string>} — resolves to the model's reply text.
//
// THE GRANITE MODEL:
//
//   ibm/granite-4-h-small is IBM's newest Granite 4 generation model — a compact
//   but powerful instruction-following model.  "h-small" refers to its size tier
//   in the Granite 4 family.  It is well-suited to tasks like "analyse this data
//   and give me a verdict".
//
// REQUEST STRUCTURE:
//
//   The /ml/v1/text/chat endpoint follows the OpenAI Chat Completions format:
//     - "messages" is an array of { role, content } objects.
//     - "role" is "user" for input we send and "assistant" for the model reply.
//     - "parameters.max_new_tokens" caps the length of the model's response.
//
//   The response has a "choices" array (same shape as OpenAI's API).
//   choices[0].message.content is the text the model generated.
//
// AUTHORIZATION:
//
//   The bearer token is passed in the Authorization header as "Bearer <token>".
//   This is the standard HTTP bearer token scheme (RFC 6750).
// ─────────────────────────────────────────────────────────────────────────────
async function callWatsonx(iamToken, promptText) {
  const response = await fetch(
    'https://us-south.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-01-29',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${iamToken}`,
      },
      body: JSON.stringify({
        model_id: 'ibm/granite-4-h-small',
        project_id: WATSONX_PROJECT_ID,
        messages: [
          { role: 'user', content: promptText },
        ],
        parameters: {
          max_new_tokens: 500,
        },
      }),
    }
  );

  if (!response.ok) {
    // Read the response body — IBM puts the actual reason for failure in here.
    let detail = '';
    try { detail = await response.text(); } catch (_) { /* ignore */ }
    console.error('[Phishing Scanner] watsonx.ai error body:', detail);
    throw new Error(`watsonx.ai request failed: ${response.status} ${response.statusText} — ${detail}`);
  }

  const data = await response.json();
  // The Chat Completions response shape mirrors OpenAI's API:
  //   data.choices[0].message.content — the model's reply as a plain string.
  return data.choices[0].message.content;
}

// ─────────────────────────────────────────────────────────────────────────────
// createFindingCard(finding)
//
// @param {Finding} finding — shaped as:
//   {
//     ruleCategory : "keyword" | "url" | "sender"
//     severity     : "high" | "medium" | "low"
//     description  : string
//     evidence     : string
//   }
//
// @returns {HTMLDivElement}
//
// WHY document.createElement + textContent INSTEAD OF innerHTML?
//
//   innerHTML parses the string you give it as HTML.  If the string contains
//   content derived from the scanned page — like finding.description or
//   finding.evidence — and that content contains a <script> tag or an
//   event-handler attribute (e.g. <img onerror="stealCookies()">), the browser
//   would execute that code.  This is called a Cross-Site Scripting (XSS)
//   attack.
//
//   document.createElement creates a real DOM element object.  Setting
//   .textContent on it treats the value as PLAIN TEXT — the browser never
//   tries to parse or execute it.  A string like "<script>alert(1)</script>"
//   stored in textContent is displayed literally on screen, not executed.
//
//   Rule of thumb: never use innerHTML with data that came from a web page or
//   user input.  Use textContent or createElement/appendChild instead.
// ─────────────────────────────────────────────────────────────────────────────
function createFindingCard(finding) {

  // Outer container card
  const card = document.createElement('div');
  card.className = 'finding-card';

  // ── Severity badge ────────────────────────────────────────────────────────
  // badge-high / badge-medium / badge-low map to colours in popup.css.
  const badge = document.createElement('span');
  badge.className = `severity-badge badge-${finding.severity}`;
  // textContent is safe — even if finding.severity were malicious, it becomes
  // plain text, not HTML.
  badge.textContent = finding.severity;
  card.appendChild(badge);

  // ── Rule category label ───────────────────────────────────────────────────
  const category = document.createElement('span');
  category.className = 'category';
  category.textContent = `[${finding.ruleCategory}]`;
  card.appendChild(category);

  // ── Description ───────────────────────────────────────────────────────────
  const description = document.createElement('p');
  description.className = 'description';
  description.textContent = finding.description;
  card.appendChild(description);

  // ── Evidence ──────────────────────────────────────────────────────────────
  const evidence = document.createElement('p');
  evidence.className = 'evidence';
  // Prefix makes it clear to the user what they're looking at.
  evidence.textContent = `Evidence: ${finding.evidence}`;
  card.appendChild(evidence);

  return card;
}
