/**
 * server.js — PrivacyShield backend
 *
 * Express HTTP server.
 *
 * Security measures in place
 * ───────────────────────────
 *  - CORS restricted to the configured extension origin (or any origin in dev
 *    when ALLOWED_EXTENSION_ORIGIN is unset).
 *  - Rate limiting: configurable requests per IP per minute.
 *  - JSON body size limited (express.json limit + per-request char check).
 *  - Request timeout enforced on upstream watsonx.ai calls.
 *  - No agreement text or preferences logged anywhere in this process.
 *
 * Note on operational metadata
 * ──────────────────────────────
 * Express does not log requests by default; we intentionally omit a request
 * logger (e.g. morgan) to avoid capturing agreement content or client IPs in
 * access logs.  Your deployment environment (nginx, Cloud Foundry, etc.) may
 * still generate its own access log — configure that separately.
 */

'use strict';

require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');

// ── Configuration (from environment variables) ────────────────────────────────

const {
  PORT                   = '3001',
  IBM_CLOUD_API_KEY      = '',
  WATSONX_PROJECT_ID     = '',
  WATSONX_URL            = 'https://us-south.ml.cloud.ibm.com',
  WATSONX_MODEL_ID       = 'ibm/granite-3-8b-instruct',
  WATSONX_API_VERSION    = '2025-02-11',
  MOCK_MODE              = 'false',
  ALLOWED_EXTENSION_ORIGIN = '',
  MAX_TEXT_CHARS         = '200000',
  RATE_LIMIT_PER_MINUTE  = '10',
  WATSONX_TIMEOUT_MS     = '30000',
} = process.env;

const mockMode = MOCK_MODE.toLowerCase() === 'true';

// Verify required credentials unless running in mock mode.
if (!mockMode) {
  if (!IBM_CLOUD_API_KEY || IBM_CLOUD_API_KEY === 'your-ibm-cloud-api-key-here') {
    process.stderr.write(
      '[server] WARNING: IBM_CLOUD_API_KEY is not set. Set MOCK_MODE=true for development.\n'
    );
  }
  if (!WATSONX_PROJECT_ID || WATSONX_PROJECT_ID === 'your-watsonx-project-id-here') {
    process.stderr.write(
      '[server] WARNING: WATSONX_PROJECT_ID is not set. Set MOCK_MODE=true for development.\n'
    );
  }
}

const watsonxConfig = {
  mockMode,
  apiKey:     IBM_CLOUD_API_KEY,
  projectId:  WATSONX_PROJECT_ID,
  url:        WATSONX_URL,
  modelId:    WATSONX_MODEL_ID,
  apiVersion: WATSONX_API_VERSION,
  timeoutMs:  parseInt(WATSONX_TIMEOUT_MS, 10) || 30_000,
  maxTextChars: parseInt(MAX_TEXT_CHARS, 10) || 200_000,
};

// ── App setup ─────────────────────────────────────────────────────────────────

const app = express();

// CORS — restrict to the Chrome extension origin when configured.
const corsOptions = ALLOWED_EXTENSION_ORIGIN
  ? {
      origin: ALLOWED_EXTENSION_ORIGIN,
      methods: ['POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    }
  : {
      // Open in local development — lock this down before a public deployment.
      origin: true,
      methods: ['POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    };

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Body parsing — cap at 2 MB; per-request char limit is enforced in the route.
app.use(express.json({ limit: '2mb' }));

// Rate limiting.
const rateLimiter = rateLimit({
  windowMs: 60_000,
  max: parseInt(RATE_LIMIT_PER_MINUTE, 10) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Too many requests. Please wait a moment.' },
  // Do not include the IP in error responses.
  skip: () => false,
});
app.use('/api/', rateLimiter);

// ── Routes ────────────────────────────────────────────────────────────────────

const { createAnalyzeRouter } = require('./analyzeRoute');
app.use('/api/analyze', createAnalyzeRouter(watsonxConfig));

// Health check — used to verify the server is running without touching
// any agreement data.
app.get('/health', (_req, res) => {
  res.json({ ok: true, mockMode });
});

// 404 catch-all.
app.use((_req, res) => {
  res.status(404).json({ ok: false, error: 'Not found.' });
});

// ── Start ─────────────────────────────────────────────────────────────────────

const port = parseInt(PORT, 10) || 3001;

if (require.main === module) {
  app.listen(port, '127.0.0.1', () => {
    process.stdout.write(
      `[server] PrivacyShield backend running on http://127.0.0.1:${port} ` +
      `(mock=${mockMode})\n`
    );
  });
}

module.exports = app;
