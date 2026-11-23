import { verdictFor } from './shared/verdict.js';

const $ = (id) => document.getElementById(id);

function fill(listId, wrapId, items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const ul = $(listId);
  items.forEach((t) => {
    const li = document.createElement('li');
    li.textContent = String(t); // textContent only: result text is never treated as HTML
    ul.appendChild(li);
  });
  $(wrapId).hidden = false;
}

async function render() {
  const id = new URLSearchParams(location.search).get('id');
  const stored = id ? (await chrome.storage.session.get('result:' + id))['result:' + id] : null;

  if (!stored) {
    $('label').textContent = 'This result is no longer available';
    $('scamType').textContent = 'Open your message again and click "See full details".';
    return;
  }

  const { result } = stored;
  const v = verdictFor(result.riskLevel);
  const root = document.documentElement.style;
  root.setProperty('--v-fg', v.fg);
  root.setProperty('--v-bg', v.bg);
  root.setProperty('--v-border', v.border);

  $('icon').textContent = v.symbol;
  $('label').textContent = v.label;
  $('scamType').textContent = result.scamType || '';

  if (result.explanation) {
    $('explanation').textContent = result.explanation;
    $('explanation-wrap').hidden = false;
  }
  fill('signs', 'signs-wrap', result.warningSigns);
  fill('info', 'info-wrap', result.requestedInformation);
  fill('actions', 'actions-wrap', result.recommendedActions);
  $('main').focus();
}

// Text size controls (older readers often need bigger text).
let size = 20;
const setSize = (n) => {
  size = Math.min(32, Math.max(16, n));
  document.documentElement.style.fontSize = size + 'px';
};
$('larger').addEventListener('click', () => setSize(size + 2));
$('smaller').addEventListener('click', () => setSize(size - 2));
$('close').addEventListener('click', () => window.close());

render();
