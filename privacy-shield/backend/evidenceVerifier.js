/**
 * evidenceVerifier.js — PrivacyShield backend
 *
 * Validates that a quoted passage returned by the model actually appears in
 * the source section text.
 *
 * Why this matters
 * ────────────────
 * LLMs can hallucinate: they may quote a passage that sounds plausible but
 * does not exist in the supplied text.  Before we show a finding to the user
 * we verify that the exact quoted evidence substring is present in the section
 * the model cited.
 *
 * Verification logic
 * ──────────────────
 * 1. Exact-match: the evidence string appears verbatim (case-insensitive) in
 *    the section text.
 * 2. Normalised-match: common whitespace/encoding differences are normalised
 *    before comparison (collapsed spaces, curly quotes → straight quotes).
 * 3. If neither matches, the finding is rejected.
 *
 * The verifier returns a result object rather than throwing so callers can
 * decide whether to reject the finding or flag it as unverified.
 */

'use strict';

/**
 * Normalise a string for fuzzy-equality comparison.
 * Collapses whitespace and converts curly/smart quotes to straight quotes.
 *
 * @param {string} s
 * @returns {string}
 */
function normalise(s) {
  return s
    .replace(/\u2018|\u2019|\u0060|\u00B4/g, "'") // curly single quotes
    .replace(/\u201C|\u201D/g, '"')               // curly double quotes
    .replace(/\u2013|\u2014/g, '-')               // en-dash / em-dash
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

/**
 * @typedef {Object} VerifyResult
 * @property {boolean} verified   - true when evidence was found in source
 * @property {string}  method     - 'exact' | 'normalised' | 'none'
 * @property {string}  [reason]   - description when not verified
 */

/**
 * Verify that `evidence` appears in `sectionText`.
 *
 * @param {string} evidence    - the passage the model quoted
 * @param {string} sectionText - the full text of the section sent to the model
 * @returns {VerifyResult}
 */
function verifyEvidence(evidence, sectionText) {
  if (!evidence || typeof evidence !== 'string' || evidence.trim().length === 0) {
    return { verified: false, method: 'none', reason: 'empty_evidence' };
  }
  if (!sectionText || typeof sectionText !== 'string') {
    return { verified: false, method: 'none', reason: 'empty_source' };
  }

  // 1. Exact match (case-insensitive).
  if (sectionText.toLowerCase().includes(evidence.toLowerCase())) {
    return { verified: true, method: 'exact' };
  }

  // 2. Normalised match.
  const normEvidence = normalise(evidence);
  const normSource   = normalise(sectionText);
  if (normSource.includes(normEvidence)) {
    return { verified: true, method: 'normalised' };
  }

  return {
    verified: false,
    method: 'none',
    reason: 'evidence_not_found_in_source',
  };
}

module.exports = { verifyEvidence, normalise };
