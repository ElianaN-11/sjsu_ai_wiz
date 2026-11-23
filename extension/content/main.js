import { getAdapter } from './adapters.js';
import { showBanner } from './overlay.js';
import * as scamModule from '../pipeline/scamAnalyzer.js';
import { analyzeWithProxy } from '../pipeline/watsonxClient.js';
import { checkKeywords, checkURLs, checkSenderDomain } from '../pipeline/phishingRules.js';

// Tolerate either `export function analyze` or a default export.
const analyze = scamModule.analyze ?? scamModule.default?.analyze ?? scamModule.default;

const MIN_CHARS = 20;
const MAX_CHARS = 20000;
const DEBOUNCE_MS = 800; // ms to wait after a DOM mutation before scanning

// element -> { hash, host, dismissed }. Message TEXT is never stored, only a hash.
const seen = new WeakMap();

// All banner host elements ever inserted, so we can remove them all on disable.
const allBanners = new Set();

function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return h;
}

let scanning = false;
async function scan() {
  if (scanning) return;
  scanning = true;
  try {
    const adapter = getAdapter(location.hostname);
    if (!adapter) {
      console.debug('[PS] no adapter for', location.hostname);
      return;
    }

    const messages = adapter.findMessages(document);
    console.debug('[PS] scan fired — adapter:', adapter.label, '— messages found:', messages.length);

    for (const { el, subject } of messages) {
      const body = (el.innerText || '').trim();
      console.debug('[PS] element text length:', body.length, '— element:', el);

      if (body.length < MIN_CHARS) { console.debug('[PS] skip: too short'); continue; }
      if (body.length > MAX_CHARS) { console.debug('[PS] skip: too long'); continue; }

      const text = subject ? `${subject}\n${body}` : body;
      const h = hash(text);
      const prev = seen.get(el);
      if (prev && prev.hash === h && (prev.dismissed || prev.host?.isConnected)) {
        console.debug('[PS] skip: already shown for this element/hash');
        continue;
      }

      let result;
      try {
        // Step 1 — rule-based scam analysis (instant, offline)
        result = await analyze(text);
        console.debug('[PS] rule result:', result.riskLevel, result.scamType);

        // Step 2 — phishing rules: URL/sender checks on the email element
        const links = [...el.querySelectorAll('a[href]')]
          .map((a) => ({ displayText: (a.innerText || '').trim(), href: a.href }))
          .filter((l) => l.href && !l.href.startsWith('mailto:') && !l.href.startsWith('javascript:'));
        const senderText = subject; // subject line often contains sender info
        const phishFindings = [
          ...checkKeywords(body),
          ...checkURLs(links),
          ...checkSenderDomain(senderText),
        ];

        // Step 3 — merge phishing findings into the result
        if (phishFindings.length > 0) {
          // Escalate risk level if phishing checks found high-severity signals
          const highCount = phishFindings.filter((f) => f.severity === 'high').length;
          const medCount  = phishFindings.filter((f) => f.severity === 'medium').length;
          const phishSigns = phishFindings.map((f) => f.description);

          // Escalate: any high phishing finding → at least medium; 2+ high → high
          let escalatedLevel = result.riskLevel;
          if (highCount >= 2 && escalatedLevel !== 'high') escalatedLevel = 'high';
          else if (highCount >= 1 && escalatedLevel === 'uncertain') escalatedLevel = 'medium';
          else if (highCount >= 1 && escalatedLevel === 'low') escalatedLevel = 'medium';
          else if (medCount >= 2 && escalatedLevel === 'uncertain') escalatedLevel = 'low';

          result = {
            ...result,
            riskLevel: escalatedLevel,
            warningSigns: [...(result.warningSigns || []), ...phishSigns],
          };
          console.debug('[PS] phishing findings:', phishFindings.length, '→ escalated to', escalatedLevel);
        }

        // Step 4 — AI fallback if rules are inconclusive
        if (result.riskLevel === 'low' || result.riskLevel === 'uncertain') {
          const aiResult = await analyzeWithProxy(text);
          if (aiResult) {
            console.debug('[PS] AI result:', aiResult.riskLevel);
            result = aiResult;
          }
        }
      } catch (err) {
        console.error('[PS] analysis error:', err);
        continue;
      }

      console.debug('[PS] showing banner for riskLevel:', result.riskLevel);
      const entry = { hash: h, host: null, dismissed: false };
      entry.host = showBanner(el, result, {
        mode: 'floating',
        replace: prev?.host,
        onDismiss: () => { entry.dismissed = true; },
        onDetails: () =>
          chrome.runtime.sendMessage({ type: 'open-details', result, source: adapter.label }),
      });
      allBanners.add(entry.host);
      seen.set(el, entry);
    }
  } finally {
    scanning = false;
  }
}

export function start() {
  let timer = null;
  let observer = null;

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(scan, DEBOUNCE_MS); // debounce: webmail mutates the page constantly
  };

  observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true });
  schedule();

  // Listen for the background telling us to shut down (user clicked "Turn off").
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type !== 'ps-disable') return;
    // Stop the observer and cancel any pending scan.
    observer.disconnect();
    clearTimeout(timer);
    // Remove every banner we inserted on this page.
    for (const host of allBanners) {
      if (host.isConnected) host.remove();
    }
    allBanners.clear();
    // Reset the loaded flag so the script can be re-started if the user re-enables.
    window.__privacyShieldLoaded = false;
  });
}
