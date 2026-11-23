/**
 * signup-detector.js — PrivacyShield consent-page interceptor
 *
 * Runs on every page as a declarative content script (document_idle).
 *
 * Scan modes (in priority order):
 *  1. Checkbox near a ToS <a> link  (e.g. "I agree to the Terms of Service [checkbox]")
 *  2. Submit button near a ToS <a>  (e.g. "Sign Up" button above consent text)
 *  3. Consent paragraph with a ToS <a> — catches Meta/Google/Twitter-style bottom paragraphs
 *     ("By clicking Sign Up, you agree to our Terms, Privacy Policy...")
 *     even without a checkbox or identifiable submit button nearby.
 *
 * On finding anything:
 *  - Stores found <a> elements and wrapper elements in module-level Sets.
 *  - Sends PS_GUIDANCE_DETECTED to background.js → badge + auto-open popup attempt.
 *  - Responds to PS_CHECK_GUIDANCE (popup manual fallback): "did you find anything?"
 *  - Responds to PS_HIGHLIGHT_LINKS (popup Scan button): highlights found elements.
 *
 * Highlight precision guardrails (PS_HIGHLIGHT_LINKS):
 *  1. Strict element targeting — always highlight the specific <a> tags (foundAnchors).
 *     Only add a wrapper highlight if it passes the structural guard below.
 *  2. Size / structural guard — a wrapper is skipped if it:
 *     • contains more than 150 characters of text, OR
 *     • contains form controls (input/select/textarea/fieldset/form), OR
 *     • is a top-level structural tag (FORM, MAIN, BODY, HEADER, NAV, ARTICLE, SECTION).
 *  3. CSS safety — .ps-tos-highlight uses rgba() background + box-shadow (no layout shift).
 *
 * Guards:
 *  - One-time guard per page load.
 *  - Actual TOS pages (title/URL match) are blocked by background.js — not this script.
 *  - Marketing opt-ins, age-verification, newsletter checkboxes are filtered out by
 *    requiring agree/accept wording OR consent-paragraph language.
 */

(function () {
  'use strict';

  if (window.__privacyShieldSignupDetector) return;
  window.__privacyShieldSignupDetector = true;

  // ── Patterns ───────────────────────────────────────────────────────────────

  // Search engine results pages — never show guidance on these.
  const SEARCH_ENGINE_PATTERN =
    /^https?:\/\/(www\.)?(google\.|bing\.com|search\.yahoo\.|duckduckgo\.com|baidu\.com|yandex\.)/i;

  // ToS/privacy keywords in <a> href or link text.
  const LEGAL_LINK_PATTERN = /terms|conditions|privacy|policy|eula|cookie/i;

  // Submit button text that indicates a sign-up action.
  const SIGNUP_BTN_PATTERN =
    /\b(sign.?up|create.?account|register|join now|get.?started|continue|next)\b/i;

  // Consent paragraph text: indicates the user is implicitly agreeing.
  const CONSENT_TEXT_PATTERN =
    /\b(by clicking|by signing up|by registering|by continuing|by creating|you agree|i agree|i accept|agree to our|agree to the|accept our|accept the)\b/i;

  // Wrapper text: checkbox/label context must have agree/accept language.
  const CHECKBOX_AGREE_PATTERN = /\b(agree|accept|consent|acknowledge)\b/i;

  // ── State ──────────────────────────────────────────────────────────────────

  const foundAnchors  = new Set(); // <a> elements pointing to ToS
  const foundWrappers = new Set(); // their containing wrappers

  let reportedToBackground = false; // only report once per initial scan

  // ── Styles ─────────────────────────────────────────────────────────────────

  function injectStyles() {
    if (document.getElementById('ps-signup-styles')) return;
    const style = document.createElement('style');
    style.id = 'ps-signup-styles';
    style.textContent = `
      .ps-scan-btn {
        display: inline-block;
        background: #2563eb;
        color: #fff;
        border: none;
        border-radius: 5px;
        padding: 0.2rem 0.65rem;
        font-size: 0.8rem;
        font-weight: 600;
        cursor: pointer;
        margin-left: 0.5rem;
        vertical-align: middle;
        line-height: 1.5;
        white-space: nowrap;
      }
      .ps-scan-btn:hover { background: #1d4ed8; }

      /*
       * Highlight applied by PS_HIGHLIGHT_LINKS.
       * Uses rgba() background (no layout-disrupting solid fill) and
       * box-shadow ring instead of border (zero layout shift).
       */
      .ps-tos-highlight {
        background: rgba(255, 220, 0, 0.35) !important;
        box-shadow: 0 0 0 3px #ef4444 !important;
        border-radius: 3px !important;
        color: inherit !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // ── DOM helpers ─────────────────────────────────────────────────────────────

  // Resolve href to absolute URL.
  function absoluteHref(anchor) {
    try { return new URL(anchor.getAttribute('href') || '', location.href).href; }
    catch { return ''; }
  }

  // Find the label/wrapper for a checkbox.
  function findWrapper(checkbox) {
    if (checkbox.id) {
      const labelled = document.querySelector(`label[for="${CSS.escape(checkbox.id)}"]`);
      if (labelled) return labelled;
    }
    let el = checkbox.parentElement;
    while (el) {
      if (el.tagName === 'LABEL') return el;
      el = el.parentElement;
    }
    return checkbox.parentElement;
  }

  // Find first <a> in a container that points to a ToS/privacy page.
  function findTermsAnchor(container) {
    if (!container) return null;
    for (const a of container.querySelectorAll('a')) {
      const href = a.getAttribute('href') || '';
      const text = a.innerText || a.textContent || '';
      if (LEGAL_LINK_PATTERN.test(href) || LEGAL_LINK_PATTERN.test(text)) {
        return a;
      }
    }
    return null;
  }

  // ── Highlight precision guardrail ──────────────────────────────────────────

  /**
   * Returns true if an element is "structural" — too large or contains form
   * controls — and therefore should NOT receive the highlight class directly.
   * In that case the caller relies on the specific anchors in foundAnchors.
   *
   * Guardrail 1 — tag blocklist: form, main, body, header, nav, article, section.
   * Guardrail 2 — text length > 150 chars (wrapper is a paragraph block, not a label).
   * Guardrail 3 — contains form controls: input, select, textarea, fieldset, form.
   */
  function isStructuralElement(el) {
    // Tag-level block: never highlight these outright.
    const BLOCK_TAGS = new Set(['FORM', 'MAIN', 'BODY', 'HEADER', 'FOOTER', 'NAV', 'ARTICLE', 'SECTION']);
    if (BLOCK_TAGS.has(el.tagName)) return true;

    // Text length guard: consent text containers with > 150 chars are paragraph-level
    // elements that likely wrap the whole consent paragraph — skip them, we have the
    // specific <a> links already in foundAnchors.
    if ((el.innerText || el.textContent || '').trim().length > 150) return true;

    // Structural child guard: skip wrappers that contain form controls.
    const CONTROL_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'FIELDSET', 'FORM']);
    for (const child of el.querySelectorAll('*')) {
      if (CONTROL_TAGS.has(child.tagName)) return true;
    }

    return false;
  }

  // ── Scan mode 1: checkboxes with agree/accept wording ──────────────────────

  function processCheckbox(checkbox) {
    const wrapper = findWrapper(checkbox);
    if (!wrapper) return;
    const wrapperText = wrapper.innerText || wrapper.textContent || '';
    if (!CHECKBOX_AGREE_PATTERN.test(wrapperText)) return;
    const anchor = findTermsAnchor(wrapper);
    if (anchor) {
      foundAnchors.add(anchor);
      foundWrappers.add(wrapper);
      injectScanButton(anchor);
    }
  }

  function scanForCheckboxes(root) {
    if (!root.querySelectorAll) return;
    for (const cb of root.querySelectorAll('input[type="checkbox"]')) {
      processCheckbox(cb);
    }
    if (root.matches && root.matches('input[type="checkbox"]')) processCheckbox(root);
  }

  // ── Scan mode 2: submit/sign-up buttons near a ToS anchor ──────────────────

  function processSubmitButton(button) {
    if (button.getAttribute('data-ps-btn-scanned')) return;
    button.setAttribute('data-ps-btn-scanned', 'true');
    const areas = [
      button.parentElement,
      button.previousElementSibling,
      button.nextElementSibling,
      button.parentElement && button.parentElement.previousElementSibling,
      button.parentElement && button.parentElement.nextElementSibling,
    ].filter(Boolean);
    for (const area of areas) {
      const anchor = findTermsAnchor(area);
      if (anchor && !anchor.getAttribute('data-ps-injected')) {
        foundAnchors.add(anchor);
        foundWrappers.add(area);
        injectScanButton(anchor);
        return;
      }
    }
  }

  function scanForSubmitButtons(root) {
    if (!root.querySelectorAll) return;
    for (const inp of root.querySelectorAll('input[type="submit"]')) {
      if (SIGNUP_BTN_PATTERN.test(inp.getAttribute('value') || '')) {
        processSubmitButton(inp);
      }
    }
    for (const btn of root.querySelectorAll('button')) {
      if (btn.classList.contains('ps-scan-btn')) continue;
      if (SIGNUP_BTN_PATTERN.test(btn.innerText || btn.textContent || '')) {
        processSubmitButton(btn);
      }
    }
  }

  // ── Scan mode 3: consent paragraphs (Meta/Google/Twitter style) ────────────
  // Scans <p>, <div>, <span>, <footer> elements whose visible text contains
  // consent language AND an inline ToS <a> link.

  const CONSENT_BLOCK_TAGS = new Set(['P', 'DIV', 'SPAN', 'FOOTER', 'SECTION', 'SMALL']);

  function processConsentParagraph(el) {
    if (el.getAttribute('data-ps-consent-scanned')) return;
    el.setAttribute('data-ps-consent-scanned', 'true');

    const text = el.innerText || el.textContent || '';
    if (!CONSENT_TEXT_PATTERN.test(text)) return;

    // Must contain at least one ToS <a> link.
    const anchor = findTermsAnchor(el);
    if (!anchor) return;

    // Collect ALL ToS anchors in this consent block (Terms + Privacy Policy + Cookies).
    for (const a of el.querySelectorAll('a')) {
      const href = a.getAttribute('href') || '';
      const linkText = a.innerText || a.textContent || '';
      if (LEGAL_LINK_PATTERN.test(href) || LEGAL_LINK_PATTERN.test(linkText)) {
        foundAnchors.add(a);
      }
    }
    foundWrappers.add(el);
    // Inject one scan button after the first anchor found.
    injectScanButton(anchor);
  }

  function scanForConsentParagraphs(root) {
    if (!root.querySelectorAll) return;
    const selector = [...CONSENT_BLOCK_TAGS].map(t => t.toLowerCase()).join(',');
    for (const el of root.querySelectorAll(selector)) {
      const text = el.innerText || el.textContent || '';
      if (text.trim().length < 15) continue;
      processConsentParagraph(el);
    }
  }

  // ── Inject scan button after a ToS anchor ──────────────────────────────────

  function injectScanButton(anchor) {
    if (anchor.getAttribute('data-ps-injected')) return;
    anchor.setAttribute('data-ps-injected', 'true');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ps-scan-btn';
    btn.textContent = '🛡️ Scan Terms';
    anchor.insertAdjacentElement('afterend', btn);
  }

  // ── Highlight TOS anchors/wrappers (called by PS_HIGHLIGHT_LINKS) ───────────

  function highlightTosLinks() {
    let count = 0;

    // Always highlight the specific <a> tags — they are the safest, most
    // precise targets (never structural, always small).
    for (const a of foundAnchors) {
      a.classList.add('ps-tos-highlight');
      // Scroll the first anchor into view.
      if (count === 0) a.scrollIntoView({ behavior: 'smooth', block: 'center' });
      count++;
    }

    // Only add a wrapper highlight if it passes all three structural guardrails.
    // If a wrapper is too large (a form, a multi-child div, etc.) we skip it —
    // the foundAnchors highlight above already marks the right elements.
    for (const w of foundWrappers) {
      if (isStructuralElement(w)) continue;
      w.classList.add('ps-tos-highlight');
      count++;
    }

    return count > 0;
  }

  function clearTosHighlights() {
    document.querySelectorAll('.ps-tos-highlight').forEach(el => {
      el.classList.remove('ps-tos-highlight');
    });
  }

  // ── Report to background.js ─────────────────────────────────────────────────

  function reportToBackground() {
    if (reportedToBackground) return;
    reportedToBackground = true;
    chrome.runtime.sendMessage({ type: 'PS_GUIDANCE_DETECTED' });
  }

  // ── Event delegation: "Scan Terms" button click ────────────────────────────

  document.addEventListener('click', (e) => {
    if (!e.target.matches('.ps-scan-btn')) return;
    chrome.runtime.sendMessage({ type: 'PS_SCAN_TERMS_LINK' });
  });

  // ── Message listener ────────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    // Popup asks: "did you find any ToS consent links on this page?"
    if (message.type === 'PS_CHECK_GUIDANCE') {
      sendResponse({
        hasGuidance: foundAnchors.size > 0 || foundWrappers.size > 0,
      });
      return false;
    }

    // Popup Scan button: highlight everything we found (with guardrails).
    if (message.type === 'PS_HIGHLIGHT_LINKS') {
      clearTosHighlights();
      const ok = highlightTosLinks();
      sendResponse({ ok });
      return false;
    }

    return false;
  });

  // ── MutationObserver: catch dynamically added elements ─────────────────────

  const observer = new MutationObserver((mutations) => {
    const prevSize = foundAnchors.size + foundWrappers.size;
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        scanForCheckboxes(node);
        scanForSubmitButtons(node);
        scanForConsentParagraphs(node);
      }
    }
    // If new ToS elements appeared, re-notify background (once per new batch).
    if (foundAnchors.size + foundWrappers.size > prevSize) {
      reportedToBackground = false; // allow re-report for dynamic SPAs
      reportToBackground();
    }
  });

  // ── Initialise ─────────────────────────────────────────────────────────────

  // Search engine guard — do nothing on SERP pages (Google, Bing, etc.).
  if (SEARCH_ENGINE_PATTERN.test(location.href)) return;

  injectStyles();
  scanForCheckboxes(document.body);
  scanForSubmitButtons(document.body);
  scanForConsentParagraphs(document.body);

  // Report after initial synchronous scan if anything was found.
  if (foundAnchors.size > 0 || foundWrappers.size > 0) {
    reportToBackground();
  }

  observer.observe(document.body, { childList: true, subtree: true });

})();
