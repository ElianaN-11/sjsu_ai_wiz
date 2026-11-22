import { getAdapter } from './adapters.js';
import { showBanner } from './overlay.js';
import * as scamModule from '../pipeline/scamAnalyzer.js';
import { analyzeWithProxy } from '../pipeline/watsonxClient.js';

// Tolerate either `export function analyze` or a default export.
const analyze = scamModule.analyze ?? scamModule.default?.analyze ?? scamModule.default;

const MIN_CHARS = 20;
const MAX_CHARS = 20000;
const NARROW_PX = 360; // below this width, use the floating card instead of inline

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
    if (!adapter) return;

    for (const { el, subject } of adapter.findMessages(document)) {
      const body = (el.innerText || '').trim();
      if (body.length < MIN_CHARS || body.length > MAX_CHARS) continue;

      const text = subject ? `${subject}\n${body}` : body;
      const h = hash(text);
      const prev = seen.get(el);
      if (prev && prev.hash === h && (prev.dismissed || prev.host?.isConnected)) continue;

      let result;
      try {
        // Step 1 — rule-based analysis (instant, offline)
        result = await analyze(text);

        // Step 2 — AI fallback if rules are inconclusive
        if (result.riskLevel === 'low' || result.riskLevel === 'uncertain') {
          const aiResult = await analyzeWithProxy(text);
          if (aiResult) result = aiResult;
        }
      } catch {
        continue;
      }

      const entry = { hash: h, host: null, dismissed: false };
      const narrow = el.getBoundingClientRect().width < NARROW_PX;
      entry.host = showBanner(el, result, {
        mode: narrow ? 'floating' : 'inline',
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
    timer = setTimeout(scan, 600); // debounce: webmail mutates the page constantly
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
