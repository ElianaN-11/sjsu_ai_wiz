/**
 * server/index.js
 *
 * PrivacyShield — secure backend proxy server.
 *
 * Routes
 * ──────
 *   GET  /health         → confirms the server is running
 *   POST /api/analyze    → accepts { "text": "..." }, validates input,
 *                          returns a structured placeholder response
 *                          (watsonx.ai / Granite integration is NOT yet wired)
 *
 * Security model
 * ──────────────
 * API keys and IBM credentials are loaded from environment variables only.
 * They are never placed inside the browser extension bundle.
 *
 * CORS
 * ────
 * Allows requests from the Chrome extension runtime origin and localhost
 * during development. Does not set Access-Control-Allow-Credentials.
 *
 * No npm dependencies — uses Node.js built-in modules only.
 * Requires Node >= 18.
 */

import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

// ── Environment ────────────────────────────────────────────────────────────

const PORT    = Number(process.env.PORT)    || 3000;
// Credentials are read here in production; unused until watsonx.ai is wired.
// const WATSONX_API_KEY    = process.env.WATSONX_API_KEY    || '';
// const WATSONX_PROJECT_ID = process.env.WATSONX_PROJECT_ID || '';
// const WATSONX_URL        = process.env.WATSONX_URL        || '';

// ── Constants ──────────────────────────────────────────────────────────────

const MAX_TEXT_LENGTH = 10_000; // characters

// Allowed CORS origins for local development.
// Chrome extension pages use the chrome-extension:// scheme.
const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  // Chrome extension pages — the exact ID will vary per developer install;
  // for local dev we allow the scheme prefix. Production should lock this down
  // to the published extension's exact origin.
  'null', // Chrome extensions send Origin: null for local popup pages
]);

// ── Helpers ────────────────────────────────────────────────────────────────

/** Send a JSON response. */
function sendJSON(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type':  'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

/** Send a well-formed JSON error response. */
function sendError(res, statusCode, message) {
  sendJSON(res, statusCode, { error: message });
}

/** Apply CORS headers based on the request origin. */
function applyCORS(req, res) {
  const origin = req.headers['origin'] || '';
  // Allow any chrome-extension:// origin during development.
  const allowed =
    ALLOWED_ORIGINS.has(origin) ||
    origin.startsWith('chrome-extension://');

  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  // Do NOT set Access-Control-Allow-Credentials — we don't use cookies.
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

/** Read and parse the request body as JSON. Returns null on parse failure. */
async function readJSON(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

// ── Route handlers ─────────────────────────────────────────────────────────

/** GET /health */
function handleHealth(req, res) {
  sendJSON(res, 200, {
    status:  'ok',
    service: 'PrivacyShield backend proxy',
    version: '0.1.0',
    message: 'Server is running. watsonx.ai integration is not yet active.',
  });
}

/** POST /api/analyze */
async function handleAnalyze(req, res) {
  const body = await readJSON(req);

  // ── Input validation ────────────────────────────────────────────────────

  if (body === null) {
    return sendError(res, 400, 'Request body must be valid JSON.');
  }

  if (!('text' in body)) {
    return sendError(res, 400, 'Missing required field: "text".');
  }

  if (typeof body.text !== 'string') {
    return sendError(res, 400, 'Field "text" must be a string.');
  }

  const text = body.text.trim();

  if (text.length === 0) {
    return sendError(res, 400, 'Field "text" must not be empty.');
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return sendError(
      res,
      400,
      `Field "text" exceeds the maximum allowed length of ${MAX_TEXT_LENGTH} characters.`
    );
  }

  // ── Placeholder response ────────────────────────────────────────────────
  // IBM watsonx.ai / Granite is not yet connected.
  // The rule-based analysis in extension/pipeline/scamAnalyzer.js runs
  // client-side. This endpoint will eventually augment that with AI analysis.

  sendJSON(res, 200, {
    riskLevel:            'uncertain',
    scamType:             'Not yet analyzed',
    warningSigns:         [],
    requestedInformation: [],
    explanation:
      'AI analysis is not yet active. The rule-based analysis in the ' +
      'extension has already evaluated this message.',
    recommendedActions: [
      'Review the rule-based results shown in the extension.',
      'If you are unsure, contact the organization through an official channel.',
    ],
    meta: {
      source:    'placeholder',
      aiEnabled: false,
      textLength: text.length,
    },
  });
}

// ── Request router ─────────────────────────────────────────────────────────

async function router(req, res) {
  applyCORS(req, res);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url    = new URL(req.url, `http://localhost:${PORT}`);
  const path   = url.pathname;
  const method = req.method;

  if (method === 'GET' && path === '/health') {
    return handleHealth(req, res);
  }

  if (method === 'POST' && path === '/api/analyze') {
    return handleAnalyze(req, res);
  }

  sendError(res, 404, `Route not found: ${method} ${path}`);
}

// ── Server bootstrap ───────────────────────────────────────────────────────

export function createAppServer() {
  return createServer(router);
}

// Only start listening when this file is run directly (not when imported
// by tests).
const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const server = createAppServer();
  server.listen(PORT, () => {
    console.log(`PrivacyShield proxy server listening on http://localhost:${PORT}`);
    console.log('Routes: GET /health · POST /api/analyze');
    console.log('watsonx.ai integration: not yet active');
  });
}
