/**
 * resultRenderer.js
 *
 * Renders an AnalysisResult object (produced by scamAnalyzer.js) into a
 * DOM container element inside the popup.
 *
 * Exported function:
 *   renderResult(result, container)
 *   renderError(message, container)
 *
 * No external dependencies. Only accesses the DOM inside the exported
 * functions — safe to import in any environment.
 */

// ── Risk-level display config ──────────────────────────────────────────────

const RISK_CONFIG = {
  high: {
    cssModifier: 'high',
    emoji:       '🚨',
    label:       'High Risk — Likely Scam',
  },
  medium: {
    cssModifier: 'medium',
    emoji:       '⚠️',
    label:       'Medium Risk — Possible Scam',
  },
  low: {
    cssModifier: 'low',
    emoji:       '⚠️',
    label:       'Low Risk — One Warning Sign Found',
  },
  uncertain: {
    cssModifier: 'uncertain',
    emoji:       '✅',
    label:       'No Clear Warning Signs Found',
  },
};

// ── Helpers ────────────────────────────────────────────────────────────────

/** Create an element with optional text content and class names. */
function el(tag, { text, classes = [], attrs = {} } = {}) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (classes.length) node.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Build a labeled section with a list of items. Returns null if list is empty. */
function buildListSection(title, items) {
  if (!items || items.length === 0) return null;

  const section = el('div');
  const heading = el('p', { text: title, classes: ['result-section-title'] });
  const list = el('ul', { classes: ['result-list'] });
  items.forEach((item) => {
    const li = el('li', { text: item, classes: ['result-text'] });
    list.appendChild(li);
  });
  section.appendChild(heading);
  section.appendChild(list);
  return section;
}

/** Build a labeled text section. */
function buildTextSection(title, text) {
  const section = el('div');
  const heading = el('p', { text: title, classes: ['result-section-title'] });
  const body = el('p', { text, classes: ['result-text'] });
  section.appendChild(heading);
  section.appendChild(body);
  return section;
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Render a structured AnalysisResult into the given container element.
 *
 * @param {object} result      - AnalysisResult from scamAnalyzer.analyze()
 * @param {Element} container  - DOM element to render into (will be cleared)
 */
export function renderResult(result, container) {
  // Clear previous content
  container.innerHTML = '';

  const config = RISK_CONFIG[result.riskLevel] ?? RISK_CONFIG.uncertain;

  // ── Verdict badge ────────────────────────────────────────────────────────
  const badge = el('div', {
    classes: ['verdict-badge', `verdict-badge--${config.cssModifier}`],
    attrs: { role: 'status' },
  });
  badge.textContent = `${config.emoji}  ${config.label}`;
  container.appendChild(badge);

  // ── Result body ──────────────────────────────────────────────────────────
  const body = el('div', { classes: ['result-body'] });

  // Scam type (only when a type was identified)
  if (result.scamType && result.scamType !== 'None identified') {
    body.appendChild(buildTextSection('Possible scam type', result.scamType));
  }

  // Explanation
  body.appendChild(buildTextSection('What this means', result.explanation));

  // Warning signs
  const signsSection = buildListSection('Warning signs found', result.warningSigns);
  if (signsSection) body.appendChild(signsSection);

  // Requested information
  const infoSection = buildListSection(
    'Information the sender asked for',
    result.requestedInformation
  );
  if (infoSection) body.appendChild(infoSection);

  // Recommended actions
  const actionsSection = buildListSection(
    'What to do next',
    result.recommendedActions
  );
  if (actionsSection) body.appendChild(actionsSection);

  container.appendChild(body);

  // Show the panel
  container.hidden = false;
  container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/**
 * Render an error message into the given container element.
 *
 * @param {string}  message   - Plain-language error text.
 * @param {Element} container - DOM element to render into.
 */
export function renderError(message, container) {
  container.innerHTML = '';
  const errorDiv = el('div', {
    text: message,
    classes: ['error-message'],
    attrs: { role: 'alert' },
  });
  container.appendChild(errorDiv);
  container.hidden = false;
}
