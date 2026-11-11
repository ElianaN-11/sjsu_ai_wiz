/**
 * tests/server.test.js
 *
 * Backend integration tests for server/index.js.
 * Uses Node.js built-in test runner (node:test) and the built-in
 * fetch API (available in Node >= 18).
 *
 * The server is started on an ephemeral port for each test run so
 * tests never conflict with a running development server.
 *
 * Run with:
 *   node --test tests/server.test.js
 * Or via npm:
 *   npm run test:server
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server/index.js';

// ── Server lifecycle ────────────────────────────────────────────────────────

let server;
let baseURL;

before(async () => {
  server = createAppServer();
  await new Promise((resolve) => {
    // Port 0 → OS assigns a free ephemeral port
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseURL = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

// ── GET /health ─────────────────────────────────────────────────────────────

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const res = await fetch(`${baseURL}/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.ok(typeof body.service === 'string');
    assert.ok(typeof body.message === 'string');
  });

  it('returns Content-Type application/json', async () => {
    const res = await fetch(`${baseURL}/health`);
    assert.ok(res.headers.get('content-type').includes('application/json'));
  });
});

// ── POST /api/analyze — valid request ──────────────────────────────────────

describe('POST /api/analyze — valid request', () => {
  it('returns 200 with all required result fields', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: 'This is a test message to analyze for scam content.' }),
    });

    assert.equal(res.status, 200);

    const body = await res.json();
    assert.ok('riskLevel'            in body, 'missing riskLevel');
    assert.ok('scamType'             in body, 'missing scamType');
    assert.ok('warningSigns'         in body, 'missing warningSigns');
    assert.ok('requestedInformation' in body, 'missing requestedInformation');
    assert.ok('explanation'          in body, 'missing explanation');
    assert.ok('recommendedActions'   in body, 'missing recommendedActions');
  });

  it('returns warningSigns and recommendedActions as arrays', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: 'This is a legitimate looking message.' }),
    });
    const body = await res.json();
    assert.ok(Array.isArray(body.warningSigns));
    assert.ok(Array.isArray(body.recommendedActions));
  });

  it('includes meta.aiEnabled = false in placeholder response', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: 'Hello, are you available tomorrow for a meeting?' }),
    });
    const body = await res.json();
    assert.equal(body.meta.aiEnabled, false);
  });

  it('includes meta.textLength matching the trimmed input length', async () => {
    const text = 'A normal looking message with no red flags at all.';
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text }),
    });
    const body = await res.json();
    assert.equal(body.meta.textLength, text.trim().length);
  });
});

// ── POST /api/analyze — empty text ─────────────────────────────────────────

describe('POST /api/analyze — empty text', () => {
  it('returns 400 for an empty string', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: '' }),
    });
    assert.equal(res.status, 400);

    const body = await res.json();
    assert.ok(typeof body.error === 'string', 'response must have an error string');
  });

  it('returns 400 for a whitespace-only string', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: '    ' }),
    });
    assert.equal(res.status, 400);
  });

  it('returns 400 when text field is missing entirely', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ message: 'wrong field name' }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /text/i);
  });
});

// ── POST /api/analyze — non-string text ────────────────────────────────────

describe('POST /api/analyze — non-string text', () => {
  it('returns 400 when text is a number', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: 42 }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(typeof body.error === 'string');
  });

  it('returns 400 when text is an array', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: ['this', 'is', 'an', 'array'] }),
    });
    assert.equal(res.status, 400);
  });

  it('returns 400 when text is null', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: null }),
    });
    assert.equal(res.status, 400);
  });

  it('returns 400 when text is a boolean', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: true }),
    });
    assert.equal(res.status, 400);
  });

  it('returns 400 when the body is not valid JSON', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    'not { valid json',
    });
    assert.equal(res.status, 400);
  });
});

// ── POST /api/analyze — text exceeding max length ──────────────────────────

describe('POST /api/analyze — text exceeding maximum length', () => {
  it('returns 400 for text longer than 10,000 characters', async () => {
    const longText = 'A'.repeat(10_001);
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: longText }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /10.?000|maximum/i);
  });

  it('returns 200 for text exactly at the limit (10,000 characters)', async () => {
    const exactText = 'B'.repeat(10_000);
    const res = await fetch(`${baseURL}/api/analyze`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text: exactText }),
    });
    assert.equal(res.status, 200);
  });
});

// ── 404 for unknown routes ──────────────────────────────────────────────────

describe('unknown routes', () => {
  it('returns 404 for an unrecognised GET path', async () => {
    const res = await fetch(`${baseURL}/does-not-exist`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.ok(typeof body.error === 'string');
  });

  it('returns 404 for a POST to an unrecognised path', async () => {
    const res = await fetch(`${baseURL}/api/unknown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hello' }),
    });
    assert.equal(res.status, 404);
  });
});

// ── CORS preflight ──────────────────────────────────────────────────────────

describe('CORS preflight', () => {
  it('returns 204 for OPTIONS preflight request', async () => {
    const res = await fetch(`${baseURL}/api/analyze`, {
      method: 'OPTIONS',
      headers: {
        'Origin': 'null',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(res.status, 204);
  });
});
