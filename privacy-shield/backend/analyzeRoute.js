/**
 * analyzeRoute.js — PrivacyShield backend
 *
 * POST /api/analyze
 *
 * Receives extracted agreement text and user preferences from the extension,
 * runs them through the watsonx.ai Granite model in bounded sections, verifies
 * each finding against the source, and returns structured results.
 *
 * What this endpoint receives
 * ────────────────────────────
 *   { paragraphs: string[], preferences: Record<string, 'concerned'|'okay'|'unsure'> }
 *
 *   - Only preference categories set to "concerned" are analysed.
 *   - cookies, form data, full HTML, browsing history are NEVER sent by the
 *     extension and are not expected or stored here.
 *
 * What is NOT logged
 * ───────────────────
 *   - Agreement text
 *   - User preferences
 *   - Model prompts or responses
 *   - Client IP (beyond rate-limiter in-memory store, which is not persisted)
 *   Error messages logged to stderr do NOT include agreement content.
 *
 * Data retention
 * ──────────────
 *   This route holds text in memory only for the duration of a single HTTP
 *   request.  No database, no files, no analytics pipeline.  The Node process
 *   does not persist anything to disk.  Note: your deployment environment
 *   (reverse proxy, hosting provider) may have its own access-log or error-log
 *   retention policy that you must separately verify and configure.
 */

'use strict';

const express = require('express');
const { chunkParagraphs } = require('./chunker');
const { analyseSection, VALID_CATEGORIES } = require('./watsonx');
const { verifyEvidence } = require('./evidenceVerifier');

const router = express.Router();

// ── Payload validation helpers ────────────────────────────────────────────────

const VALID_PREF_VALUES = new Set(['concerned', 'okay', 'unsure']);
const MAX_PARAGRAPH_COUNT = 5000;

/**
 * Returns an error string if the request body is invalid, otherwise null.
 *
 * @param {any} body
 * @param {number} maxTextChars
 * @returns {string|null}
 */
function validateBody(body, maxTextChars) {
  if (!body || typeof body !== 'object') return 'Request body must be JSON.';

  const { paragraphs, preferences } = body;

  if (!Array.isArray(paragraphs)) return '"paragraphs" must be an array.';
  if (paragraphs.length === 0) return '"paragraphs" must not be empty.';
  if (paragraphs.length > MAX_PARAGRAPH_COUNT) {
    return `"paragraphs" must not exceed ${MAX_PARAGRAPH_COUNT} items.`;
  }

  for (let i = 0; i < paragraphs.length; i++) {
    if (typeof paragraphs[i] !== 'string') {
      return `paragraphs[${i}] must be a string.`;
    }
  }

  // Check total size.
  const totalChars = paragraphs.reduce((sum, p) => sum + p.length, 0);
  if (totalChars > maxTextChars) {
    return `Agreement text exceeds the ${maxTextChars}-character limit.`;
  }

  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
    return '"preferences" must be an object.';
  }

  for (const [key, value] of Object.entries(preferences)) {
    if (!VALID_CATEGORIES.has(key)) {
      return `Unrecognised preference key: "${key}".`;
    }
    if (!VALID_PREF_VALUES.has(value)) {
      return `Invalid preference value for "${key}": must be concerned, okay, or unsure.`;
    }
  }

  return null;
}

// ── Route handler ─────────────────────────────────────────────────────────────

/**
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {Object} config
 */
async function handleAnalyze(req, res, config) {
  const maxTextChars = config.maxTextChars || 200_000;

  // 1. Validate payload.
  const validationError = validateBody(req.body, maxTextChars);
  if (validationError) {
    return res.status(400).json({ ok: false, error: validationError });
  }

  const { paragraphs, preferences } = req.body;

  // 2. Determine which categories the user is concerned about.
  const concernedCategories = Object.entries(preferences)
    .filter(([, v]) => v === 'concerned')
    .map(([k]) => k);

  if (concernedCategories.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'No preference categories are set to "concerned". Set at least one before analyzing.',
    });
  }

  // 3. Chunk paragraphs into bounded sections.
  const { sections, truncated, totalChars } = chunkParagraphs(paragraphs);

  if (sections.length === 0) {
    return res.status(400).json({ ok: false, error: 'No processable text sections found.' });
  }

  // 4. Analyse each section and collect findings.
  const allFindings = [];
  const sectionErrors = [];

  for (const section of sections) {
    try {
      const rawFindings = await analyseSection(
        section.text,
        section.id,
        concernedCategories,
        config
      );

      // 5. Verify evidence: drop findings whose quoted text is not in the source.
      for (const finding of rawFindings) {
        const { verified, method } = verifyEvidence(finding.evidence, section.text);
        if (verified) {
          allFindings.push({
            ...finding,
            verificationMethod: method,
          });
        }
        // Unverified findings are silently dropped — they are not shown to the user.
        // We do not log the finding content.
      }
    } catch (err) {
      // Capture section-level error without logging agreement content.
      sectionErrors.push({
        sectionId: section.id,
        error: err.name === 'AbortError' ? 'timeout' : 'upstream_error',
      });
    }
  }

  // 6. Respond.
  return res.json({
    ok: true,
    findings: allFindings,
    meta: {
      sectionsAnalysed: sections.length - sectionErrors.length,
      sectionsTotal: sections.length,
      truncated,          // true when agreement exceeded MAX_TOTAL_CHARS
      sectionErrors,      // non-empty if some sections could not be analysed
      isMock: config.mockMode,
    },
  });
}

/**
 * Factory: create the /analyze router with the given config object.
 *
 * @param {Object} config
 * @returns {import('express').Router}
 */
function createAnalyzeRouter(config) {
  router.post('/', (req, res) => {
    handleAnalyze(req, res, config).catch((err) => {
      // Do not surface internal errors including any agreement content.
      process.stderr.write(`[analyze] Unhandled error: ${err.message}\n`);
      if (!res.headersSent) {
        res.status(500).json({ ok: false, error: 'Internal server error.' });
      }
    });
  });

  return router;
}

module.exports = { createAnalyzeRouter, validateBody };
