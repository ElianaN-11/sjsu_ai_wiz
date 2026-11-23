/**
 * inputNormalizer.test.js
 *
 * Unit tests for extension/pipeline/inputNormalizer.js
 * Uses Node.js built-in test runner (node:test).
 *
 * Run with: node --test tests/inputNormalizer.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInput } from '../extension/pipeline/inputNormalizer.js';

// ── Whitespace normalization ───────────────────────────────────────────────

describe('normalizeInput — whitespace', () => {
  it('trims leading and trailing whitespace', () => {
    const { cleanText } = normalizeInput('  hello world  ');
    assert.equal(cleanText, 'hello world');
  });

  it('collapses multiple spaces into one', () => {
    const { cleanText } = normalizeInput('hello     world');
    assert.equal(cleanText, 'hello world');
  });

  it('collapses multiple blank lines into a single blank line', () => {
    const { cleanText } = normalizeInput('line one\n\n\n\nline two');
    assert.equal(cleanText, 'line one\n\nline two');
  });

  it('normalizes Windows CRLF line endings', () => {
    const { cleanText } = normalizeInput('line one\r\nline two');
    assert.equal(cleanText, 'line one\nline two');
  });

  it('collapses tabs into a single space', () => {
    const { cleanText } = normalizeInput('hello\t\tworld');
    assert.equal(cleanText, 'hello world');
  });
});

// ── Case normalization ─────────────────────────────────────────────────────

describe('normalizeInput — case', () => {
  it('lowercases the cleanText', () => {
    const { cleanText } = normalizeInput('Hello WORLD');
    assert.equal(cleanText, 'hello world');
  });

  it('preserves original case in originalText', () => {
    const { originalText } = normalizeInput('Hello WORLD');
    assert.equal(originalText, 'Hello WORLD');
  });
});

// ── HTML stripping ─────────────────────────────────────────────────────────

describe('normalizeInput — HTML tag stripping', () => {
  it('removes a simple HTML tag', () => {
    const { cleanText } = normalizeInput('<b>bold text</b>');
    assert.match(cleanText, /bold text/);
    assert.doesNotMatch(cleanText, /<b>/);
  });

  it('removes an anchor tag but keeps the text', () => {
    const { cleanText } = normalizeInput('<a href="http://example.com">click here</a>');
    assert.match(cleanText, /click here/);
    assert.doesNotMatch(cleanText, /<a/);
  });

  it('removes a self-closing img tag', () => {
    const { cleanText } = normalizeInput('before<img src="x.png"/>after');
    assert.match(cleanText, /before.*after/);
    assert.doesNotMatch(cleanText, /<img/);
  });
});

// ── HTML entity decoding ───────────────────────────────────────────────────

describe('normalizeInput — HTML entity decoding', () => {
  it('decodes &amp; to &', () => {
    const { cleanText } = normalizeInput('AT&amp;T');
    assert.match(cleanText, /at&t/);
  });

  it('decodes &lt; and &gt; to < and >', () => {
    const { cleanText } = normalizeInput('a &lt; b &gt; c');
    assert.match(cleanText, /a < b > c/);
  });

  it('decodes &quot; to "', () => {
    const { cleanText } = normalizeInput('say &quot;hello&quot;');
    assert.match(cleanText, /say "hello"/);
  });

  it('decodes &nbsp; to a space', () => {
    const { cleanText } = normalizeInput('hello&nbsp;world');
    assert.match(cleanText, /hello world/);
  });
});

// ── Input type detection ───────────────────────────────────────────────────

describe('normalizeInput — inputType detection', () => {
  it('detects email from "From:" header', () => {
    const { inputType } = normalizeInput('From: sender@example.com\nSubject: Test');
    assert.equal(inputType, 'email');
  });

  it('detects email from "Subject:" header alone', () => {
    const { inputType } = normalizeInput('Subject: Important notice');
    assert.equal(inputType, 'email');
  });

  it('detects voicemail from "Transcript:" prefix', () => {
    const { inputType } = normalizeInput('Transcript: Hello, this is a message…');
    assert.equal(inputType, 'voicemail');
  });

  it('detects voicemail from "Voicemail from" phrase', () => {
    const { inputType } = normalizeInput('Voicemail from 1-800-555-0100: Your account…');
    assert.equal(inputType, 'voicemail');
  });

  it('returns unknown for a plain message with no indicators', () => {
    const { inputType } = normalizeInput('Hey, how are you doing today?');
    assert.equal(inputType, 'unknown');
  });
});

// ── Edge cases ─────────────────────────────────────────────────────────────

describe('normalizeInput — edge cases', () => {
  it('handles an empty string', () => {
    const result = normalizeInput('');
    assert.equal(result.cleanText, '');
    assert.equal(result.originalText, '');
    assert.equal(result.inputType, 'unknown');
  });

  it('handles a non-string input (number)', () => {
    const result = normalizeInput(42);
    assert.equal(result.cleanText, '');
    assert.equal(result.inputType, 'unknown');
  });

  it('handles a non-string input (null)', () => {
    const result = normalizeInput(null);
    assert.equal(result.cleanText, '');
  });
});
