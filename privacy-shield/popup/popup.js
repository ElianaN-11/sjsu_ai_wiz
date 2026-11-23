/**
 * popup.js — PrivacyShield popup controller
 *
 * Orchestrates:
 *   preferences loading
 *   → tab check
 *   → content script injection + text extraction
 *   → (optional) cloud analysis via backend
 *   → local rule-based analysis (always runs)
 *   → rendering findings
 *
 * Cloud analysis is opt-in (checkbox) and always shows a disclosure dialog
 * before the first cloud request.  The user may cancel and fall back to
 * local-only matching.
 *
 * Data minimisation
 * ─────────────────
 * Only the extracted paragraph text and the preference keys that are set to
 * "concerned" are included in the cloud request.  Cookies, browsing history,
 * full HTML, form values, and tracking parameters are NEVER sent.
 */

'use strict';

// ── Configuration ─────────────────────────────────────────────────────────────
// This URL is shown in the disclosure dialog and must match the backend server.
const BACKEND_URL = 'http://127.0.0.1:3001';

// chrome.storage key used to remember whether the user has acknowledged the
// cloud disclosure.  We show it once and then respect the acknowledgement.
const DISCLOSURE_ACKED_KEY = 'privacyShieldCloudDisclosureAcked';

// ── Inline preference topics (no ES module bundler needed) ───────────────────
const PREFERENCE_TOPICS = [
  { id: 'third_party_sharing', label: 'Sharing your information with other companies' },
  { id: 'targeted_advertising', label: 'Using your data to show you targeted ads' },
  { id: 'precise_location',     label: 'Collecting your exact location' },
  { id: 'sensitive_data',       label: 'Collecting or sharing sensitive personal information' },
  { id: 'long_retention',       label: 'Keeping your data for a long time' },
];

// ── Inline analyzer rules (same as src/analyzer.js but self-contained) ───────
const RULES = [
  {
    topicId: 'third_party_sharing',
    signals: [
      /\bshare[sd]?\b.*\b(third.?part(?:y|ies)|partners?|affiliates?|advertisers?|vendors?|service providers?)\b/i,
      /\b(third.?part(?:y|ies)|partners?|affiliates?|advertisers?|vendors?|service providers?)\b.*\b(may|will|can)\b.*\breceive\b/i,
      /\bdisclose[sd]?\b.*\b(third.?part(?:y|ies)|partners?|outside companies)\b/i,
      /\bsell[s]?\b.*\b(personal information|personal data|your data|user data)\b/i,
      /\b(personal information|personal data)\b.*\bsold?\b/i,
      /\btransfer[s]?\b.*\b(personal information|personal data)\b.*\b(third.?part(?:y|ies)|partners?)\b/i,
      /\bprovide[sd]?\b.*\b(personal information|personal data|your information)\b.*\b(third.?part(?:y|ies)|partners?|affiliates?)\b/i,
    ],
    negations: [
      /\bdo not\b.*\bsell\b/i,
      /\bnever sell\b/i,
      /\bwill not sell\b/i,
      /\bdo not share\b.*\b(with third part|with outside)\b/i,
      /\bwill not share\b.*\b(with third part|with outside)\b/i,
      /\bdo not disclose\b/i,
    ],
    ambiguity: /\b(may|might|could|in some cases|at our discretion|where permitted|as permitted|certain circumstances|limited circumstances)\b/i,
    explanation: 'This clause suggests the site may share your personal information with other companies or partners. Check what types of information are covered and whether you can opt out.',
  },
  {
    topicId: 'targeted_advertising',
    signals: [
      /\b(targeted|interest.?based|behavioral|personali[sz]ed)\b.{0,60}\b(advert|ads?)\b/i,
      /\b(advert|ads?)\b.{0,60}\b(targeted|interest.?based|behavioral|personali[sz]ed)\b/i,
      /\buse[sd]?\b.{0,80}\b(for|to)\b.{0,40}\b(advertis|target|market(?:ing)?)\b/i,
      /\badvertising partners?\b/i,
      /\bcross.?context behavioral advertising\b/i,
      /\btracking\b.{0,60}\b(ads?|advertis)\b/i,
      /\bprofil(?:e|ing)\b.{0,60}\b(advertis|market|target)\b/i,
    ],
    negations: [
      /\bdo not use\b.{0,60}\bfor advertising\b/i,
      /\bdo not track\b/i,
      /\bopt(?:ted)?.out\b.{0,60}\binterest.?based\b/i,
    ],
    ambiguity: /\b(may|might|could|in certain cases|with your consent|if you opt in|unless you opt out)\b/i,
    explanation: 'This clause indicates your browsing habits, interests, or activity may be used to show you personalised or targeted advertisements.',
  },
  {
    topicId: 'precise_location',
    signals: [
      /\bprecise\b.{0,40}\blocation\b/i,
      /\bGPS\b.{0,60}\blocation\b/i,
      /\blocation\b.{0,40}\b(GPS|coordinates|latitude|longitude|precise)\b/i,
      /\bcollect[s]?\b.{0,60}\blocation (data|information)\b/i,
      /\btrack[s]?\b.{0,60}\b(your )?location\b/i,
      /\bgeolocation\b/i,
      /\breal.?time location\b/i,
    ],
    negations: [
      /\bdo not collect\b.{0,60}\blocation\b/i,
      /\bdo not track\b.{0,60}\blocation\b/i,
      /\bonly.*general.*location\b/i,
    ],
    ambiguity: /\b(may|might|if you permit|when you allow|with your permission|if enabled|optional)\b/i,
    explanation: 'This clause suggests the site may collect your exact physical location (e.g. via GPS). Consider whether you need to grant location permission for the service to work.',
  },
  {
    topicId: 'sensitive_data',
    signals: [
      /\b(health|medical|biometric|genetic|racial|ethnic|religion(?:ious)?|sexual orientation|gender identity|immigration status|financial information|bank account|credit card|social security|national id)\b.{0,80}\b(collect|process|shar|use|store|disclos)\b/i,
      /\b(collect|process|shar|use|store|disclos)\b.{0,80}\b(health|medical|biometric|genetic|racial|ethnic|religion(?:ious)?|sexual orientation|gender identity|immigration status|financial information|bank account|credit card|social security)\b/i,
      /\bsensitive (personal |personal information|data|categories)\b/i,
      /\bspecial categor(?:y|ies) of (personal )?data\b/i,
    ],
    negations: [
      /\bdo not collect\b.{0,80}\bsensitive\b/i,
      /\bdo not process\b.{0,80}\b(sensitive|special categor)\b/i,
    ],
    ambiguity: /\b(may|might|in limited cases|with your explicit consent|only if you provide)\b/i,
    explanation: 'This clause refers to collecting or using sensitive personal information — such as health, biometric, financial, or demographic data. Review what specific data is involved and how it is protected.',
  },
  {
    topicId: 'long_retention',
    signals: [
      /\bretain[s]?\b.{0,60}\b(indefinitely|as long as|until you (delete|request)|for the life of)\b/i,
      /\bkeep[s]?\b.{0,60}\b(indefinitely|as long as necessary|for extended periods?)\b/i,
      /\bdata retention\b.{0,60}\b(indefinitely|no fixed|no set|no specific|until)\b/i,
      /\bstore[sd]?\b.{0,80}\b(indefinitely|for an extended period|for several years|for up to \d{2,} (year|month))\b/i,
      /\bfor as long as your account (exists|is active|remains)\b/i,
      /\bretain[s]?\b.{0,60}\b\d{2,}\s*(year|month|day)s?\b/i,
      /\bkeep[s]?\b.{0,60}\b\d{2,}\s*(year|month|day)s?\b/i,
    ],
    negations: [
      /\bdelete[sd]?\b.{0,60}\b(when no longer needed|promptly|immediately|within \d+ days)\b/i,
      /\bdo not retain\b/i,
    ],
    ambiguity: /\b(may|might|at our discretion|as required by law|as necessary)\b/i,
    explanation: 'This clause suggests your data may be kept for a long time — possibly indefinitely, or for many years. Check whether there is an option to delete your account and data.',
  },
];

// ── Local analyzer ────────────────────────────────────────────────────────────

function findBestParagraph(paragraphs, signals, negations) {
  let best = null;
  let bestScore = 0;
  for (const para of paragraphs) {
    const score = signals.filter((r) => r.test(para.text)).length;
    if (score === 0) continue;
    if (negations.some((r) => r.test(para.text))) continue;
    if (score > bestScore) {
      bestScore = score;
      best = { text: para.text };
    }
  }
  return best;
}

/**
 * Run rule-based analysis locally.
 * Returns findings in the internal format used by renderResults().
 *
 * @param {Array<{text:string}>} paragraphs
 * @param {Record<string,string>} preferences
 * @returns {Array}
 */
function analyzeLocally(paragraphs, preferences) {
  const topicLabelMap = Object.fromEntries(
    PREFERENCE_TOPICS.map((t) => [t.id, t.label])
  );
  const findings = [];
  for (const rule of RULES) {
    if (preferences[rule.topicId] !== 'concerned') continue;
    const match = findBestParagraph(paragraphs, rule.signals, rule.negations);
    if (!match) continue;
    findings.push({
      topicId:     rule.topicId,
      topicLabel:  topicLabelMap[rule.topicId] || rule.topicId,
      passage:     match.text,
      explanation: rule.explanation,
      isAmbiguous: rule.ambiguity.test(match.text),
      source:      'local',
    });
  }
  return findings;
}

// ── Cloud analysis ────────────────────────────────────────────────────────────

const TOPIC_LABEL_MAP = Object.fromEntries(
  PREFERENCE_TOPICS.map((t) => [t.id, t.label])
);

const STATUS_BADGE = {
  potential_conflict:      { label: '🚩 Potential conflict', cls: 'badge-concern' },
  needs_clarification:     { label: '⚠️ Needs clarification', cls: 'badge-ambiguous' },
  no_conflict_identified:  { label: '✅ No conflict found', cls: 'badge-ok' },
};

/**
 * Call the backend /api/analyze endpoint.
 *
 * @param {Array<{text:string}>} paragraphs
 * @param {Record<string,string>} preferences
 * @returns {Promise<{ok:boolean, findings:Array, meta:Object, error?:string}>}
 */
async function callBackend(paragraphs, preferences) {
  const paraTexts = paragraphs.map((p) => p.text);

  // Only send preference keys set to "concerned" — minimise payload.
  const concernedPrefs = Object.fromEntries(
    Object.entries(preferences).filter(([, v]) => v === 'concerned')
  );

  const body = JSON.stringify({ paragraphs: paraTexts, preferences: concernedPrefs });

  try {
    const resp = await fetch(`${BACKEND_URL}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(45_000),
    });
    return await resp.json();
  } catch (err) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      return { ok: false, error: 'The AI analysis timed out. Try again or use local matching.' };
    }
    if (err.message && err.message.includes('Failed to fetch')) {
      return {
        ok: false,
        error: 'Could not reach the PrivacyShield backend server. Is it running on port 3001?',
      };
    }
    return { ok: false, error: `AI analysis failed: ${err.message}` };
  }
}

/**
 * Convert a backend finding to the internal UI format.
 */
function backendFindingToUI(f) {
  return {
    topicId:     f.category,
    topicLabel:  TOPIC_LABEL_MAP[f.category] || f.category,
    passage:     f.evidence,
    explanation: f.explanation,
    isAmbiguous: f.status === 'needs_clarification',
    status:      f.status,
    sectionId:   f.sectionId,
    source:      f.isMock ? 'mock' : 'ai',
  };
}

// ── UI helpers ────────────────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);

function showView(name) {
  const views = ['guidance', 'fallback', 'idle', 'disclosure', 'loading', 'error', 'results'];
  views.forEach((v) => {
    const el = $('view-' + v);
    if (el) el.classList.toggle('hidden', v !== name);
  });
}

function showError(msg) {
  const el = $('error-message');
  if (el) el.textContent = msg;
  showView('error');
}

function setLoadingText(msg) {
  const el = $('loading-text');
  if (el) el.textContent = msg;
}

function truncate(text, maxLen) {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen) + '…';
}

/**
 * Trim a passage to the single sharpest sentence — the longest one that fits
 * within maxLen chars.  Falls back to truncate() if no sentence fits.
 *
 * @param {string} text
 * @param {number} [maxLen=160]
 * @returns {string}
 */
function sharpCitation(text, maxLen = 160) {
  if (!text) return '';
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  let best = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (trimmed.length > best.length && trimmed.length <= maxLen) {
      best = trimmed;
    }
  }
  return best || truncate(text, maxLen);
}

/**
 * Build a single finding card element.
 */
function buildFindingCard(finding, tabId) {
  const card = document.createElement('div');
  card.className = 'finding-card' + (finding.isAmbiguous ? ' ambiguous' : '');
  card.setAttribute('role', 'listitem');

  const header = document.createElement('div');
  header.className = 'finding-header';

  const topicSpan = document.createElement('span');
  topicSpan.className = 'finding-topic';
  topicSpan.textContent = finding.topicLabel;

  let badgeLabel, badgeCls;
  if (finding.source === 'ai' || finding.source === 'mock') {
    // Use structured status from AI
    const info = STATUS_BADGE[finding.status] || STATUS_BADGE['potential_conflict'];
    badgeLabel = info.label;
    badgeCls   = info.cls;
  } else {
    // Local finding
    badgeLabel = finding.isAmbiguous ? '⚠️ Unclear' : '🚩 Concern';
    badgeCls   = finding.isAmbiguous ? 'badge-ambiguous' : 'badge-concern';
  }

  const badge = document.createElement('span');
  badge.className = `badge ${badgeCls}`;
  badge.textContent = badgeLabel;

  header.appendChild(topicSpan);
  header.appendChild(badge);

  const body = document.createElement('div');
  body.className = 'finding-body';

  const explanation = document.createElement('p');
  explanation.className = 'finding-explanation';
  explanation.textContent = finding.explanation;

  const passage = document.createElement('div');
  passage.className = 'finding-passage';
  // Show the sharpest single sentence; hover title reveals the full passage.
  passage.title = finding.passage;
  passage.textContent = sharpCitation(finding.passage);

  const locateBtn = document.createElement('button');
  locateBtn.className = 'locate-btn';
  locateBtn.textContent = '📍 Find on page';
  locateBtn.addEventListener('click', () => {
    // Send directly to the tab — bypasses background.js service-worker relay
    // that caused a race condition / no-response on the locate button.
    chrome.tabs.sendMessage(tabId, {
      type: 'PS_SCROLL_TO',
      passage: finding.passage,
    });
  });

  body.appendChild(explanation);
  body.appendChild(passage);
  body.appendChild(locateBtn);

  card.appendChild(header);
  card.appendChild(body);
  return card;
}

/**
 * Render findings into the results view.
 *
 * @param {Array} findings
 * @param {number} tabId
 * @param {'local'|'ai'|'mock'} sourceMode
 * @param {boolean} truncated
 * @param {Array} sectionErrors
 */
function renderResults(findings, tabId, sourceMode, truncated, sectionErrors) {
  const list         = $('findings-list');
  const noFindings   = $('no-findings');
  const summary      = $('results-summary');
  const sourceBadge  = $('results-source-badge');
  const truncNotice  = $('truncation-notice');

  if (!list || !noFindings || !summary) return;

  list.innerHTML = '';

  // Source label
  if (sourceBadge) {
    sourceBadge.classList.remove('hidden', 'ai-badge');
    if (sourceMode === 'ai') {
      sourceBadge.textContent = '✨ Checked by Smart Scan';
      sourceBadge.classList.add('ai-badge');
    } else if (sourceMode === 'mock') {
      sourceBadge.textContent = '⚠️ Test Mode Scan';
      sourceBadge.classList.add('ai-badge');
    } else {
      sourceBadge.textContent = '💻 Results from local pattern matching (no data sent)';
    }
  }

  // Truncation notice
  if (truncNotice) {
    truncNotice.classList.toggle('hidden', !truncated);
  }

  // Section errors (non-fatal — partial results)
  if (sectionErrors && sectionErrors.length > 0) {
    const errNote = document.createElement('p');
    errNote.className = 'truncation-notice';
    errNote.textContent =
      `⚠️ ${sectionErrors.length} section(s) could not be analysed due to errors or timeouts.` +
      ' Results may be incomplete.';
    list.appendChild(errNote);
  }

  // Findings
  if (findings.length === 0) {
    noFindings.classList.remove('hidden');
    list.classList.add('hidden');
    summary.textContent = 'No concerns found';
  } else {
    noFindings.classList.add('hidden');
    list.classList.remove('hidden');

    const conflicts  = findings.filter((f) => !f.isAmbiguous && f.status !== 'no_conflict_identified').length;
    const clarify    = findings.filter((f) => f.isAmbiguous).length;
    const noConflict = findings.filter((f) => f.status === 'no_conflict_identified').length;

    const parts = [];
    if (conflicts  > 0) parts.push(`${conflicts} concern${conflicts   > 1 ? 's' : ''}`);
    if (clarify    > 0) parts.push(`${clarify} unclear`);
    if (noConflict > 0) parts.push(`${noConflict} no-conflict`);
    summary.textContent = parts.join(', ');

    for (const finding of findings) {
      list.appendChild(buildFindingCard(finding, tabId));
    }
  }

  showView('results');
}

// ── Disclosure state machine ──────────────────────────────────────────────────

/**
 * Check if the user has already acknowledged the cloud disclosure.
 * @returns {Promise<boolean>}
 */
function hasAckedDisclosure() {
  return new Promise((resolve) =>
    chrome.storage.local.get({ [DISCLOSURE_ACKED_KEY]: false }, (r) =>
      resolve(r[DISCLOSURE_ACKED_KEY] === true)
    )
  );
}

function markDisclosureAcked() {
  return new Promise((resolve) =>
    chrome.storage.local.set({ [DISCLOSURE_ACKED_KEY]: true }, resolve)
  );
}

// ── Main flow ─────────────────────────────────────────────────────────────────

let currentTabId          = null;
let currentParagraphs     = null;
let currentPrefs          = null;
let pendingCloudAnalysis  = false;
let guidanceTabId         = null; // tab that has consent links detected

async function runAnalysis(useCloud) {
  showView('loading');
  setLoadingText('Reading the page…');

  // 1. Check if the tab is analyzable.
  const readyResp = await new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: 'PS_CHECK_READY' }, resolve)
  );

  if (!readyResp || !readyResp.ready) {
    const msgs = {
      no_tab:          'No active tab found.',
      restricted_url:  'PrivacyShield cannot read Chrome system pages or extension pages.',
    };
    showError(msgs[readyResp?.reason] || 'Cannot analyze this page.');
    return;
  }

  currentTabId = readyResp.tabId;

  // 2. Load preferences.
  const prefsResult = await new Promise((resolve) =>
    chrome.storage.local.get({ privacyShieldPrefs: null }, resolve)
  );
  currentPrefs = prefsResult.privacyShieldPrefs || {};
  const hasConcerns = Object.values(currentPrefs).some((v) => v === 'concerned');

  if (!hasConcerns) {
    showError(
      "You haven't marked any topics as concerns yet.\n\nClick ⚙️ to set your preferences first."
    );
    return;
  }

  // 3. Inject content script and extract paragraphs.
  const extractResp = await new Promise((resolve) =>
    chrome.runtime.sendMessage(
      { type: 'PS_ANALYZE', tabId: currentTabId },
      resolve
    )
  );

  if (!extractResp || !extractResp.ok) {
    const msgs = {
      pdf:              'This page appears to be a PDF. PrivacyShield cannot read PDF files directly. Try copying the text into a plain web page.',
      insufficient_text:'Not enough readable text was found on this page. Make sure you are on a policy or terms page.',
    };
    const reason = extractResp?.reason;
    let errMsg = msgs[reason] || 'Could not read this page. The page may use a format PrivacyShield cannot process.';
    if (reason === 'pdf' || reason === 'insufficient_text' || !reason) {
      // not applicable for dynamic-load notice
    }
    showError(errMsg);
    return;
  }

  currentParagraphs = extractResp.paragraphs || [];

  // 4a. If cloud analysis requested, call the backend.
  if (useCloud) {
    setLoadingText('Running Smart Scan…');
    const backendResp = await callBackend(currentParagraphs, currentPrefs);

    if (!backendResp.ok) {
      // Show the in-popup fallback card instead of a native confirm() dialog.
      showView('fallback');
      return;
    }

    const aiFindings = (backendResp.findings || []).map(backendFindingToUI);
    const isMock = !!(backendResp.meta && backendResp.meta.isMock);
    const truncated = !!(backendResp.meta && backendResp.meta.truncated);
    const sectionErrors = (backendResp.meta && backendResp.meta.sectionErrors) || [];

    renderResults(
      aiFindings,
      currentTabId,
      isMock ? 'mock' : 'ai',
      truncated,
      sectionErrors
    );
    return;
  }

  // 4b. Local-only analysis.
  const localFindings = analyzeLocally(currentParagraphs, currentPrefs);
  renderResults(localFindings, currentTabId, 'local', false, []);
}

// ── Analyze button click flow ─────────────────────────────────────────────────

async function onAnalyzeClick() {
  const cloudToggle = $('cloud-toggle');
  const wantsCloud = cloudToggle && cloudToggle.checked;

  if (!wantsCloud) {
    // Local only — no disclosure needed.
    runAnalysis(false);
    return;
  }

  // Cloud requested — check disclosure.
  const alreadyAcked = await hasAckedDisclosure();
  if (alreadyAcked) {
    runAnalysis(true);
    return;
  }

  // Show disclosure dialog.
  pendingCloudAnalysis = true;
  showView('disclosure');
}

// ── Event listeners ───────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  $('analyze-btn').addEventListener('click', onAnalyzeClick);

  // Disclosure: confirm → ack + run cloud analysis.
  $('disclosure-confirm-btn').addEventListener('click', async () => {
    await markDisclosureAcked();
    pendingCloudAnalysis = false;
    runAnalysis(true);
  });

  // Disclosure: cancel → fall back to local analysis.
  $('disclosure-cancel-btn').addEventListener('click', () => {
    pendingCloudAnalysis = false;
    const cloudToggle = $('cloud-toggle');
    if (cloudToggle) cloudToggle.checked = false;
    runAnalysis(false);
  });

  $('retry-btn').addEventListener('click', () => {
    showView('idle');
  });

  $('reanalyze-btn').addEventListener('click', () => {
    if (currentTabId) {
      chrome.runtime.sendMessage({ type: 'PS_CLEAR_HIGHLIGHTS', tabId: currentTabId });
    }
    showView('idle');
  });

  $('clear-btn').addEventListener('click', () => {
    if (currentTabId) {
      chrome.runtime.sendMessage({ type: 'PS_CLEAR_HIGHLIGHTS', tabId: currentTabId });
    }
  });

  $('settings-btn').addEventListener('click', () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL('onboarding/onboarding.html'),
    });
  });

  // ── Guidance view buttons ──────────────────────────────────────────────────

  // "Scan & Highlight Consent Links" — forward PS_HIGHLIGHT_LINKS to the content script.
  $('guidance-scan-btn').addEventListener('click', () => {
    if (!guidanceTabId) return;
    chrome.runtime.sendMessage(
      { type: 'PS_HIGHLIGHT_LINKS', tabId: guidanceTabId },
      (resp) => {
        if (!resp || !resp.ok) showView('idle');
      }
    );
  });

  // "Dismiss" — go to the normal idle/analyze view.
  $('guidance-dismiss-btn').addEventListener('click', () => {
    showView('idle');
  });

  // ── Fallback view buttons ──────────────────────────────────────────────────

  $('fallback-local-btn').addEventListener('click', () => {
    if (currentParagraphs && currentPrefs) {
      const localFindings = analyzeLocally(currentParagraphs, currentPrefs);
      renderResults(localFindings, currentTabId, 'local', false, []);
    } else {
      runAnalysis(false);
    }
  });

  $('fallback-dismiss-btn').addEventListener('click', () => {
    showView('idle');
  });

  // ── 3-path routing on popup open ──────────────────────────────────────────
  // Path 1: onboarding needed → show error/welcome.
  // Path 2: guidance session on this tab → show guidance view.
  // Path 3: normal idle view (default).

  chrome.storage.local.get({ privacyShieldOnboarded: false }, (result) => {
    if (!result.privacyShieldOnboarded) {
      showError(
        'Welcome to PrivacyShield! Click ⚙️ above to set your privacy preferences before analyzing a page.'
      );
      return;
    }

    // Check whether signup-detector found consent links on the active tab.
    chrome.runtime.sendMessage({ type: 'PS_CHECK_GUIDANCE' }, (resp) => {
      if (resp && resp.hasGuidance && resp.tabId) {
        guidanceTabId = resp.tabId;
        showView('guidance');
      }
      // Otherwise stay on the default idle view.
    });
  });
});
