/**
 * popup.js
 *
 * Orchestrator for the PrivacyShield Scam Communication Analyzer popup.
 *
 * Wires the "Check this message" button to the analysis pipeline:
 *   1. Read user input from the textarea
 *   2. Validate that the input is not empty
 *   3. Call scamAnalyzer.analyze() with the raw text
 *   4. Render the structured result via resultRenderer
 *
 * Also initialises the Grammarly-style per-site Allow section via siteAccess.js.
 *
 * This module runs in the browser extension popup context (Chrome MV3).
 * All imports use relative paths; no bundler is required.
 */

import { analyze }                    from './pipeline/scamAnalyzer.js';
import { analyzeWithProxy }           from './pipeline/watsonxClient.js';
import { renderResult, renderError }  from './pipeline/resultRenderer.js';
import { initSiteAccess }             from './siteAccess.js';

// ── DOM references ─────────────────────────────────────────────────────────
const messageInput = document.getElementById('messageInput');
const analyzeBtn   = document.getElementById('analyzeBtn');
const resultPanel  = document.getElementById('resultPanel');

// ── Validation ─────────────────────────────────────────────────────────────

const MIN_LENGTH = 20;   // characters — ignore very short accidental pastes

function validateInput(text) {
  if (!text || text.trim().length === 0) {
    return 'Please paste a message before clicking "Check this message".';
  }
  if (text.trim().length < MIN_LENGTH) {
    return 'The message is too short to analyze. Please paste the full text.';
  }
  return null; // valid
}

// ── Button state helpers ───────────────────────────────────────────────────

function setLoading(loading) {
  analyzeBtn.disabled = loading;
  if (loading) {
    analyzeBtn.innerHTML = '<span class="spinner" aria-hidden="true"></span> Checking…';
  } else {
    analyzeBtn.textContent = 'Check this message';
  }
}

// ── Main handler ───────────────────────────────────────────────────────────

async function handleAnalyze() {
  const rawText = messageInput.value;

  // Validate
  const validationError = validateInput(rawText);
  if (validationError) {
    renderError(validationError, resultPanel);
    return;
  }

  setLoading(true);

  try {
    // Step 1 — Rule-based analysis (instant, offline)
    const ruleResult = analyze(rawText);

    // Step 2 — AI fallback: if rules are inconclusive, ask the proxy
    if (ruleResult.riskLevel === 'low' || ruleResult.riskLevel === 'uncertain') {
      const aiResult = await analyzeWithProxy(rawText);
      if (aiResult) {
        renderResult(aiResult, resultPanel);
        return;
      }
      // AI unavailable or server not running — show rule result as-is
    }

    renderResult(ruleResult, resultPanel);
  } catch (err) {
    renderError(
      'Something went wrong while analyzing the message. Please try again.',
      resultPanel
    );
    console.error('[PrivacyShield] Analysis error:', err);
  } finally {
    setLoading(false);
  }
}

// ── Site-access panel (Grammarly-style Allow / Don't allow) ───────────────
// .catch() ensures async rejections are also caught and never break the paste-and-check feature.
initSiteAccess(document.getElementById('site-access'))
  .catch((err) => console.error('[PrivacyShield] siteAccess init error:', err));

// ── Event listeners ────────────────────────────────────────────────────────

analyzeBtn.addEventListener('click', handleAnalyze);

// Allow Ctrl+Enter / Cmd+Enter as a keyboard shortcut
messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleAnalyze();
  }
});
