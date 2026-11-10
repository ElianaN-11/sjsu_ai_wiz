/**
 * scamAnalyzer.test.js
 *
 * Unit tests for extension/pipeline/scamAnalyzer.js
 * Uses Node.js built-in test runner (node:test).
 *
 * Run with: node --test tests/scamAnalyzer.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../extension/pipeline/scamAnalyzer.js';
import { SCAM_SAMPLES } from './fixtures/scam-samples.js';
import { CLEAN_SAMPLES } from './fixtures/clean-samples.js';

// ── Result shape ────────────────────────────────────────────────────────────

describe('analyze — result shape', () => {
  it('returns all required fields', () => {
    const result = analyze('This is the IRS. Pay now or face arrest.');
    assert.ok('riskLevel'            in result, 'missing riskLevel');
    assert.ok('scamType'             in result, 'missing scamType');
    assert.ok('warningSigns'         in result, 'missing warningSigns');
    assert.ok('requestedInformation' in result, 'missing requestedInformation');
    assert.ok('explanation'          in result, 'missing explanation');
    assert.ok('recommendedActions'   in result, 'missing recommendedActions');
  });

  it('riskLevel is one of the four allowed values', () => {
    const allowed = new Set(['low', 'medium', 'high', 'uncertain']);
    const result = analyze('Some random text that may or may not be a scam.');
    assert.ok(allowed.has(result.riskLevel), `Unexpected riskLevel: ${result.riskLevel}`);
  });

  it('warningSigns is an array', () => {
    const result = analyze('This is the IRS. Pay now or face arrest.');
    assert.ok(Array.isArray(result.warningSigns));
  });

  it('requestedInformation is an array', () => {
    const result = analyze('Provide your social security number to verify.');
    assert.ok(Array.isArray(result.requestedInformation));
  });

  it('recommendedActions is a non-empty array', () => {
    const result = analyze('This is the IRS. Pay now or face arrest.');
    assert.ok(Array.isArray(result.recommendedActions));
    assert.ok(result.recommendedActions.length > 0);
  });

  it('explanation is a non-empty string', () => {
    const result = analyze('This is the IRS. Pay now or face arrest.');
    assert.ok(typeof result.explanation === 'string');
    assert.ok(result.explanation.length > 0);
  });
});

// ── Risk level classification ───────────────────────────────────────────────

describe('analyze — risk level', () => {
  it('returns "uncertain" for a clean, short unambiguous message', () => {
    const result = analyze('Hey, are you free for lunch on Saturday?');
    assert.equal(result.riskLevel, 'uncertain');
  });

  it('returns "low" for a single warning category', () => {
    // Only unusual_payment — gift card mention without triggering other categories
    const result = analyze(
      'You must purchase a gift card and send us the card number to complete your order.'
    );
    assert.equal(result.riskLevel, 'low');
  });

  it('returns "medium" for two unescalated categories', () => {
    // too_good_to_be_true + urgent_payment (no escalating pair)
    const result = analyze(
      'You have won a $10,000 prize! This is a limited time offer. Claim it today before it expires.'
    );
    assert.equal(result.riskLevel, 'medium');
  });

  it('returns "high" for an impersonation + threat combination', () => {
    const result = analyze(
      'This is the IRS. An arrest warrant has been issued in your name. Call us immediately.'
    );
    assert.equal(result.riskLevel, 'high');
  });

  it('returns "high" for three or more matched categories', () => {
    // impersonation + threat + unusual_payment
    const result = analyze(
      'This is the FBI. You are facing criminal charges. To avoid arrest, purchase a gift card ' +
      'and call us immediately.'
    );
    assert.equal(result.riskLevel, 'high');
  });

  it('returns "high" for impersonation + credential_request pair', () => {
    const result = analyze(
      'This is Chase Bank. Your account has been suspended. Please confirm your password ' +
      'and one-time passcode to restore access.'
    );
    assert.equal(result.riskLevel, 'high');
  });
});

// ── Scam type classification ────────────────────────────────────────────────

describe('analyze — scam type', () => {
  it('classifies government impersonation + threat as "Government impersonation scam"', () => {
    const result = analyze(
      'This is the Social Security Administration. A warrant for your arrest has been issued. ' +
      'Failure to comply will result in legal action.'
    );
    assert.equal(result.scamType, 'Government impersonation scam');
  });

  it('classifies phishing with links + credential request as "Phishing attempt"', () => {
    const result = analyze(
      'Click here to verify your account: http://bit.ly/abc123. Enter your password to confirm.'
    );
    assert.equal(result.scamType, 'Phishing attempt');
  });

  it('classifies lottery + unusual payment as "Lottery or prize scam"', () => {
    const result = analyze(
      'Congratulations! You have won our international lottery prize of $500,000. ' +
      'To claim your winnings, send $200 via wire transfer or Bitcoin.'
    );
    assert.equal(result.scamType, 'Lottery or prize scam');
  });

  it('returns "None identified" for a clean message', () => {
    const result = analyze('Thank you for shopping with us! Your order has been shipped.');
    assert.equal(result.scamType, 'None identified');
  });
});

// ── Warning signs ───────────────────────────────────────────────────────────

describe('analyze — warningSigns', () => {
  it('is empty for a clean message', () => {
    const result = analyze('Your library card renewal is due next month. Visit sjpl.org.');
    assert.equal(result.warningSigns.length, 0);
  });

  it('contains at least one entry for a scam message', () => {
    const result = analyze(
      'The IRS has issued an arrest warrant. Pay now with gift cards.'
    );
    assert.ok(result.warningSigns.length > 0);
  });
});

// ── Requested information ───────────────────────────────────────────────────

describe('analyze — requestedInformation', () => {
  it('surfaces SSN when requested', () => {
    const result = analyze(
      'Please provide your social security number to verify your account.'
    );
    assert.ok(result.requestedInformation.includes('Social Security number'));
  });

  it('is empty when no personal information is requested', () => {
    const result = analyze(
      'This is the IRS. Pay your overdue taxes immediately or face arrest.'
    );
    assert.equal(result.requestedInformation.length, 0);
  });
});

// ── Recommended actions ─────────────────────────────────────────────────────

describe('analyze — recommendedActions', () => {
  it('always includes "do not reply" advice', () => {
    const result = analyze('This is the IRS. Pay now.');
    const hasDoNotReply = result.recommendedActions.some((a) =>
      /do not reply/i.test(a)
    );
    assert.ok(hasDoNotReply, 'Expected "do not reply" in recommendedActions');
  });

  it('includes gift-card advice when unusual_payment is detected', () => {
    const result = analyze(
      'Purchase a $200 Google Play gift card and send us the PIN.'
    );
    const hasGiftCardAdvice = result.recommendedActions.some((a) =>
      /gift card/i.test(a)
    );
    assert.ok(hasGiftCardAdvice, 'Expected gift-card advice in recommendedActions');
  });

  it('includes OTP advice when credential_request is detected', () => {
    const result = analyze(
      'Please share your one-time passcode and confirm your password.'
    );
    const hasOtpAdvice = result.recommendedActions.some((a) =>
      /one-time passcode|otp|password/i.test(a)
    );
    assert.ok(hasOtpAdvice, 'Expected OTP/password advice in recommendedActions');
  });
});

// ── End-to-end: full scam samples ───────────────────────────────────────────

describe('analyze — full scam samples produce non-uncertain risk', () => {
  for (const sample of SCAM_SAMPLES) {
    it(`"${sample.label}" is NOT classified as uncertain`, () => {
      const result = analyze(sample.text);
      assert.notEqual(
        result.riskLevel,
        'uncertain',
        `Expected a risk level for scam sample "${sample.id}" but got "uncertain"`
      );
    });
  }
});

// ── End-to-end: clean samples return uncertain ──────────────────────────────

describe('analyze — clean samples return "uncertain" risk', () => {
  for (const sample of CLEAN_SAMPLES) {
    it(`"${sample.label}" is classified as uncertain`, () => {
      const result = analyze(sample.text);
      assert.equal(
        result.riskLevel,
        'uncertain',
        `Expected "uncertain" for clean sample "${sample.id}" but got "${result.riskLevel}"`
      );
    });
  }
});
