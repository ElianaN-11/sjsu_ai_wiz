/**
 * verdict.test.js
 *
 * Unit tests for extension/shared/verdict.js
 * Tests: VERDICTS shape, verdictFor known levels, verdictFor fallback.
 * No browser APIs needed — runs directly in Node.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { VERDICTS, verdictFor } from '../extension/shared/verdict.js';

// ── VERDICTS shape ──────────────────────────────────────────────────────────

describe('VERDICTS — shape', () => {
  const LEVELS = ['high', 'medium', 'low', 'uncertain'];

  for (const level of LEVELS) {
    it(`${level} has required fields: symbol, label, advice, fg, bg, border`, () => {
      const v = VERDICTS[level];
      assert.ok(v, `VERDICTS.${level} exists`);
      assert.equal(typeof v.symbol, 'string', 'symbol is string');
      assert.ok(v.symbol.length > 0, 'symbol is non-empty');
      assert.equal(typeof v.label, 'string', 'label is string');
      assert.ok(v.label.length > 0, 'label is non-empty');
      assert.equal(typeof v.advice, 'string', 'advice is string');
      assert.ok(v.advice.length > 0, 'advice is non-empty');
      assert.equal(typeof v.fg, 'string', 'fg is string');
      assert.equal(typeof v.bg, 'string', 'bg is string');
      assert.equal(typeof v.border, 'string', 'border is string');
    });
  }

  it('every verdict has a distinct label (not just color)', () => {
    const labels = LEVELS.map((l) => VERDICTS[l].label);
    const unique = new Set(labels);
    assert.equal(unique.size, LEVELS.length, 'all labels are distinct');
  });

  it('every verdict has a symbol (not color-only)', () => {
    for (const level of LEVELS) {
      assert.ok(VERDICTS[level].symbol.length > 0, `${level} has symbol`);
    }
  });
});

// ── verdictFor — known levels ───────────────────────────────────────────────

describe('verdictFor — known levels', () => {
  it('returns VERDICTS.high for "high"', () => {
    const v = verdictFor('high');
    assert.equal(v, VERDICTS.high);
  });

  it('returns VERDICTS.medium for "medium"', () => {
    const v = verdictFor('medium');
    assert.equal(v, VERDICTS.medium);
  });

  it('returns VERDICTS.low for "low"', () => {
    const v = verdictFor('low');
    assert.equal(v, VERDICTS.low);
  });

  it('returns VERDICTS.uncertain for "uncertain"', () => {
    const v = verdictFor('uncertain');
    assert.equal(v, VERDICTS.uncertain);
  });
});

// ── verdictFor — fallback ───────────────────────────────────────────────────

describe('verdictFor — fallback for unknown levels', () => {
  it('returns VERDICTS.uncertain for an empty string', () => {
    assert.equal(verdictFor(''), VERDICTS.uncertain);
  });

  it('returns VERDICTS.uncertain for an unknown string', () => {
    assert.equal(verdictFor('critical'), VERDICTS.uncertain);
  });

  it('returns VERDICTS.uncertain for undefined', () => {
    assert.equal(verdictFor(undefined), VERDICTS.uncertain);
  });

  it('returns VERDICTS.uncertain for null', () => {
    assert.equal(verdictFor(null), VERDICTS.uncertain);
  });
});
