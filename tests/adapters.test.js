/**
 * adapters.test.js
 *
 * Unit tests for the pure helpers in extension/content/adapters.js:
 *   getAdapter(hostname) — returns the matching adapter or null
 *   supportedSiteNames() — returns an array of human-readable site labels
 *
 * No browser APIs needed — adapters.js only calls document.querySelectorAll
 * inside findMessages(), not at module load time. getAdapter/supportedSiteNames
 * are fully synchronous and DOM-free.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAdapter, supportedSiteNames } from '../extension/content/adapters.js';

// ── getAdapter ──────────────────────────────────────────────────────────────

describe('getAdapter — supported hostnames', () => {
  it('returns an adapter for mail.google.com', () => {
    const a = getAdapter('mail.google.com');
    assert.ok(a !== null, 'should not be null');
    assert.equal(a.label, 'Gmail');
  });

  it('returns an adapter for outlook.live.com', () => {
    const a = getAdapter('outlook.live.com');
    assert.ok(a !== null, 'should not be null');
    assert.equal(a.label, 'Outlook');
  });

  it('returns an adapter for outlook.office.com', () => {
    const a = getAdapter('outlook.office.com');
    assert.ok(a !== null, 'should not be null');
    assert.equal(a.label, 'Outlook');
  });

  it('returns an adapter for outlook.office365.com', () => {
    const a = getAdapter('outlook.office365.com');
    assert.ok(a !== null, 'should not be null');
    assert.equal(a.label, 'Outlook');
  });

  it('returns an adapter for mail.yahoo.com', () => {
    const a = getAdapter('mail.yahoo.com');
    assert.ok(a !== null, 'should not be null');
    assert.equal(a.label, 'Yahoo Mail');
  });
});

describe('getAdapter — unsupported hostnames', () => {
  it('returns null for an unsupported hostname', () => {
    assert.equal(getAdapter('protonmail.com'), null);
  });

  it('returns null for an empty string', () => {
    assert.equal(getAdapter(''), null);
  });

  it('returns null for undefined', () => {
    assert.equal(getAdapter(undefined), null);
  });

  it('does not match on partial hostname (google.com without subdomain)', () => {
    assert.equal(getAdapter('google.com'), null);
  });

  it('does not match on partial hostname (outlook.com without subdomain)', () => {
    assert.equal(getAdapter('outlook.com'), null);
  });
});

describe('getAdapter — adapter shape', () => {
  it('each adapter has label (string) and findMessages (function)', () => {
    const hostnames = [
      'mail.google.com',
      'outlook.live.com',
      'outlook.office.com',
      'outlook.office365.com',
      'mail.yahoo.com',
    ];
    for (const h of hostnames) {
      const a = getAdapter(h);
      assert.ok(a, `adapter for ${h} exists`);
      assert.equal(typeof a.label, 'string', `${h} adapter.label is string`);
      assert.ok(a.label.length > 0, `${h} adapter.label is non-empty`);
      assert.equal(typeof a.findMessages, 'function', `${h} adapter.findMessages is function`);
    }
  });
});

// ── supportedSiteNames ──────────────────────────────────────────────────────

describe('supportedSiteNames', () => {
  it('returns an array', () => {
    assert.ok(Array.isArray(supportedSiteNames()));
  });

  it('includes Gmail', () => {
    assert.ok(supportedSiteNames().includes('Gmail'));
  });

  it('includes Outlook', () => {
    assert.ok(supportedSiteNames().includes('Outlook'));
  });

  it('includes Yahoo Mail', () => {
    assert.ok(supportedSiteNames().includes('Yahoo Mail'));
  });

  it('returns at least 3 distinct names', () => {
    const names = supportedSiteNames();
    assert.ok(names.length >= 3, `expected ≥3 names, got ${names.length}`);
    const unique = new Set(names);
    assert.equal(unique.size, names.length, 'all names are distinct');
  });
});
