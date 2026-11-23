/**
 * tests/phishingRules.test.js
 *
 * Unit tests for extension/pipeline/phishingRules.js — the ES module version
 * of Josiah's rules engine. Tests run in Node.js (node:test) with no browser.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkKeywords,
  checkURLs,
  checkSenderDomain,
} from '../extension/pipeline/phishingRules.js';

// ---------------------------------------------------------------------------
// checkKeywords
// ---------------------------------------------------------------------------

describe('checkKeywords — high-severity phrases', () => {
  it('detects "verify your account"', () => {
    const findings = checkKeywords('Please verify your account immediately.');
    assert.ok(findings.some((f) => f.evidence === 'verify your account'));
    assert.ok(findings.some((f) => f.severity === 'high'));
  });

  it('detects "confirm your password"', () => {
    const findings = checkKeywords('You must confirm your password now.');
    assert.ok(findings.some((f) => f.evidence === 'confirm your password'));
  });

  it('detects "unusual sign-in activity"', () => {
    const findings = checkKeywords('We noticed unusual sign-in activity on your account.');
    assert.ok(findings.some((f) => f.evidence === 'unusual sign-in activity'));
  });

  it('is case-insensitive', () => {
    const findings = checkKeywords('VERIFY YOUR ACCOUNT');
    assert.ok(findings.some((f) => f.evidence === 'verify your account'));
  });
});

describe('checkKeywords — medium-severity phrases', () => {
  it('detects "urgent action required"', () => {
    const findings = checkKeywords('Urgent action required on your account.');
    assert.ok(findings.some((f) => f.evidence === 'urgent action required'));
    assert.ok(findings.some((f) => f.severity === 'medium'));
  });

  it('detects "final notice"', () => {
    const findings = checkKeywords('This is your final notice before closure.');
    assert.ok(findings.some((f) => f.evidence === 'final notice'));
  });
});

describe('checkKeywords — clean text produces no findings', () => {
  it('returns empty for a normal transactional email', () => {
    const findings = checkKeywords('Your order #12345 has shipped. It will arrive Tuesday.');
    assert.strictEqual(findings.length, 0);
  });

  it('returns empty for an empty string', () => {
    assert.strictEqual(checkKeywords('').length, 0);
  });
});

// ---------------------------------------------------------------------------
// checkURLs
// ---------------------------------------------------------------------------

describe('checkURLs — display-text mismatch', () => {
  it('flags a link that shows paypal.com but points elsewhere', () => {
    const links = [{ displayText: 'paypal.com', href: 'https://evil.com/steal' }];
    const findings = checkURLs(links);
    assert.ok(findings.some((f) => f.severity === 'high' && f.ruleCategory === 'url'));
  });

  it('does not flag when displayed domain matches href hostname', () => {
    const links = [{ displayText: 'paypal.com', href: 'https://paypal.com/pay' }];
    const findings = checkURLs(links);
    assert.strictEqual(findings.filter((f) => f.ruleCategory === 'url').length, 0);
  });
});

describe('checkURLs — IP address in href', () => {
  it('flags a link pointing to a raw IP address', () => {
    const links = [{ displayText: 'Click here', href: 'http://192.168.1.1/login' }];
    const findings = checkURLs(links);
    assert.ok(findings.some((f) => f.severity === 'high' && f.description.includes('raw IP')));
  });
});

describe('checkURLs — excessive subdomains', () => {
  it('flags a hostname with more than 5 labels', () => {
    const links = [{ displayText: 'link', href: 'https://a.b.c.d.e.evil.com/path' }];
    const findings = checkURLs(links);
    assert.ok(findings.some((f) => f.severity === 'medium' && f.description.includes('labels')));
  });
});

describe('checkURLs — empty input', () => {
  it('returns empty for no links', () => {
    assert.strictEqual(checkURLs([]).length, 0);
  });
});

// ---------------------------------------------------------------------------
// checkSenderDomain
// ---------------------------------------------------------------------------

describe('checkSenderDomain — homoglyph attack', () => {
  it('flags paypa1.com as a lookalike of paypal.com', () => {
    const findings = checkSenderDomain('From: support@paypa1.com');
    assert.ok(findings.some((f) => f.severity === 'high' && f.description.includes('paypal.com')));
  });

  it('flags g00gle.com as a lookalike of google.com', () => {
    const findings = checkSenderDomain('support@g00gle.com');
    assert.ok(findings.some((f) => f.description.includes('google.com')));
  });

  it('does NOT flag a legitimate gmail.com sender', () => {
    const findings = checkSenderDomain('From: alice@gmail.com');
    assert.strictEqual(findings.length, 0);
  });
});

describe('checkSenderDomain — brand-in-subdomain attack', () => {
  it('flags paypal as a brand subdomain on an unknown registrable domain', () => {
    const findings = checkSenderDomain('billing@paypal.evildomain.co');
    assert.ok(findings.some((f) => f.severity === 'high' && f.description.includes('paypal')));
  });
});

describe('checkSenderDomain — empty input', () => {
  it('returns empty for no text', () => {
    assert.strictEqual(checkSenderDomain('').length, 0);
  });
});
