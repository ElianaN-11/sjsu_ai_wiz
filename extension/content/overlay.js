import { verdictFor } from '../shared/verdict.js';

const CSS = `
:host { all: initial; }
.card {
  box-sizing: border-box; width: 100%;
  font: 20px/1.5 Verdana, Tahoma, 'Segoe UI', sans-serif;
  border: 4px solid var(--border); border-radius: 12px;
  background: var(--bg); color: var(--fg); padding: 16px 20px;
}
.top { display: flex; align-items: center; gap: 14px; }
.icon {
  flex: none; width: 44px; height: 44px; border-radius: 50%;
  background: var(--border); color: #fff; font-weight: 700; font-size: 28px;
  display: flex; align-items: center; justify-content: center;
}
.title { font-size: 24px; font-weight: 700; margin: 0; line-height: 1.25; }
.sub { margin: 2px 0 0; font-size: 18px; }
.body { margin: 12px 0 0; }
.body p { margin: 0 0 8px; }
.body ul { margin: 4px 0 8px 22px; padding: 0; }
.body li { margin: 2px 0; }
.row { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 14px; }
button {
  font: inherit; font-weight: 700; min-height: 48px; padding: 8px 20px;
  border-radius: 8px; cursor: pointer;
  border: 3px solid var(--fg); background: var(--fg); color: var(--bg);
}
button.secondary { background: transparent; color: var(--fg); }
button:focus-visible { outline: 4px solid #1a73e8; outline-offset: 2px; }
.compact .title { font-size: 20px; }
.compact .icon { width: 36px; height: 36px; font-size: 22px; }
.compact button { min-height: 44px; font-size: 18px; }
`;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function list(items, max) {
  const ul = el('ul');
  items.slice(0, max).forEach((t) => ul.appendChild(el('li', '', String(t))));
  return ul;
}

/**
 * Show a verdict banner.
 * @param anchorEl  the message element (inline mode inserts the banner just before it)
 * @param result    AnalysisResult from scamAnalyzer
 * @param opts      { mode: 'inline' | 'floating', onDetails, onDismiss, replace }
 * @returns the host element (so the caller can track / remove it)
 */
export function showBanner(anchorEl, result, opts = {}) {
  const { mode = 'inline', onDetails, onDismiss, replace } = opts;
  if (replace && replace.isConnected) replace.remove();

  const v = verdictFor(result.riskLevel);
  const level = result.riskLevel;
  // compact = small header-only style; use it only for low-risk verdicts
  const compact = level === 'low';

  const host = document.createElement('privacyshield-banner');
  host.style.cssText = mode === 'floating'
    ? 'position:fixed;top:16px;right:16px;z-index:2147483647;display:block;width:min(480px,calc(100vw - 32px));box-shadow:0 4px 24px rgba(0,0,0,0.18);'
    : 'display:block;margin:12px 0;';

  const root = host.attachShadow({ mode: 'closed' });
  const style = el('style');
  style.textContent = CSS;

  const card = el('section', compact ? 'card compact' : 'card');
  card.style.setProperty('--fg', v.fg);
  card.style.setProperty('--bg', v.bg);
  card.style.setProperty('--border', v.border);
  card.setAttribute('role', level === 'high' ? 'alert' : 'status');
  card.setAttribute('aria-label', 'PrivacyShield result');

  const top = el('div', 'top');
  top.appendChild(el('div', 'icon', v.symbol));
  const heading = el('div');
  heading.appendChild(el('h2', 'title', v.label));
  if (level === 'high' || level === 'medium') {
    heading.appendChild(el('p', 'sub', result.scamType || ''));
  }
  top.appendChild(heading);
  card.appendChild(top);

  // Show advice text for every risk level so the banner is never just a colored header.
  // For high/medium (non-compact) also show the warning signs list.
  const body = el('div', 'body');
  body.appendChild(el('p', '', v.advice));
  if (!compact && (level === 'high' || level === 'medium') && result.warningSigns?.length) {
    body.appendChild(el('p', '', 'What we noticed:'));
    body.appendChild(list(result.warningSigns, 3));
  }
  card.appendChild(body);

  const row = el('div', 'row');
  const more = el('button', '', 'See full details');
  more.type = 'button';
  more.addEventListener('click', () => onDetails && onDetails());
  row.appendChild(more);

  const hide = el('button', 'secondary', 'Hide this');
  hide.type = 'button';
  hide.addEventListener('click', () => {
    host.remove();
    onDismiss && onDismiss();
  });
  row.appendChild(hide);
  card.appendChild(row);

  root.append(style, card);

  if (mode === 'floating' || !anchorEl?.parentElement) {
    document.body.appendChild(host);
  } else {
    anchorEl.parentElement.insertBefore(host, anchorEl);
  }
  return host;
}
