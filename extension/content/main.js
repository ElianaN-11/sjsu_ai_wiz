import { getAdapter } from './adapters.js';
import { showBanner } from './overlay.js';
import * as scamModule from '../pipeline/scamAnalyzer.js';

// Tolerate either `export function analyze` or a default export.
const analyze = scamModule.analyze ?? scamModule.default?.analyze ?? scamModule.default;

const MIN_CHARS = 20;
const MAX_CHARS = 20000;
const NARROW_PX = 360; // below this width, use the floating card instead of inline

// element -> { hash, host, dismissed }. Message TEXT is never stored, only a hash.
const seen = new WeakMap();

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
        result = await analyze(text);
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
      seen.set(el, entry);
    }
  } finally {
    scanning = false;
  }
}

export function start() {
  let timer = null;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(scan, 600); // debounce: webmail mutates the page constantly
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
}
