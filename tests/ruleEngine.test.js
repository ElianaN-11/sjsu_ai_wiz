/**
 * ruleEngine.test.js
 *
 * Unit tests for extension/pipeline/ruleEngine.js
 * Uses Node.js built-in test runner (node:test).
 *
 * Run with: node --test tests/ruleEngine.test.js
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWithRules } from '../extension/pipeline/ruleEngine.js';
import { normalizeInput } from '../extension/pipeline/inputNormalizer.js';
import { SCAM_SAMPLES } from './fixtures/scam-samples.js';
import { CLEAN_SAMPLES } from './fixtures/clean-samples.js';

// ── Helper: normalize then analyze ────────────────────────────────────────

function runPipeline(rawText) {
  const { cleanText } = normalizeInput(rawText);
  return analyzeWithRules(cleanText);
}

// ── Category 1: Bank or government impersonation ───────────────────────────

describe('ruleEngine — impersonation', () => {
  it('detects IRS mention', () => {
    const r = runPipeline('This is the IRS calling about your tax account.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });

  it('detects Social Security Administration', () => {
    const r = runPipeline('Your Social Security Administration benefits are at risk.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });

  it('detects Medicare', () => {
    const r = runPipeline('Medicare requires you to verify your information.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });

  it('detects FBI', () => {
    const r = runPipeline('The FBI has opened an investigation into your account.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });

  it('detects a named bank (Chase Bank)', () => {
    const r = runPipeline('Your Chase Bank account has been suspended.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });

  it('detects Apple Support claim', () => {
    const r = runPipeline('This is Apple Support. Your account has a security alert.');
    assert.ok(r.matchedCategories.includes('impersonation'));
  });
});

// ── Category 2: Urgent payment requests ────────────────────────────────────

describe('ruleEngine — urgent_payment', () => {
  it('detects "pay now"', () => {
    const r = runPipeline('You must pay now to avoid service interruption.');
    assert.ok(r.matchedCategories.includes('urgent_payment'));
  });

  it('detects "final notice"', () => {
    const r = runPipeline('This is your final notice. Your account balance is overdue.');
    assert.ok(r.matchedCategories.includes('urgent_payment'));
  });

  it('detects 24-hour deadline to pay', () => {
    const r = runPipeline('You have 24 hours to pay or your account will be closed.');
    assert.ok(r.matchedCategories.includes('urgent_payment'));
  });

  it('detects "act immediately"', () => {
    const r = runPipeline('You must act immediately to prevent account termination.');
    assert.ok(r.matchedCategories.includes('urgent_payment'));
  });
});

// ── Category 3: Password / OTP requests ────────────────────────────────────

describe('ruleEngine — credential_request', () => {
  it('detects request for password', () => {
    const r = runPipeline('Please provide your password to verify your identity.');
    assert.ok(r.matchedCategories.includes('credential_request'));
  });

  it('detects OTP request', () => {
    const r = runPipeline('Enter the one-time passcode we just sent to your phone.');
    assert.ok(r.matchedCategories.includes('credential_request'));
  });

  it('detects verification code request', () => {
    const r = runPipeline('Share the verification code you received to confirm your account.');
    assert.ok(r.matchedCategories.includes('credential_request'));
  });

  it('detects PIN request', () => {
    const r = runPipeline('Confirm your PIN to complete the transaction.');
    assert.ok(r.matchedCategories.includes('credential_request'));
  });
});

// ── Category 4: Suspicious links ───────────────────────────────────────────

describe('ruleEngine — suspicious_links', () => {
  it('detects bit.ly shortened URL', () => {
    const r = runPipeline('Click here to verify: http://bit.ly/abc123');
    assert.ok(r.matchedCategories.includes('suspicious_links'));
  });

  it('detects IP address as link', () => {
    const r = runPipeline('Visit http://192.168.1.1/login to update your account.');
    assert.ok(r.matchedCategories.includes('suspicious_links'));
  });

  it('detects unusual TLD (.xyz)', () => {
    const r = runPipeline('Please go to secure-bank.xyz to reset your password.');
    assert.ok(r.matchedCategories.includes('suspicious_links'));
  });

  it('detects "click here" instruction', () => {
    const r = runPipeline('To confirm your identity, click here now.');
    assert.ok(r.matchedCategories.includes('suspicious_links'));
  });
});

// ── Category 5: Gift cards / crypto / wire transfer / remote access ────────

describe('ruleEngine — unusual_payment', () => {
  it('detects gift card request', () => {
    const r = runPipeline('Purchase a $500 gift card and send us the card number.');
    assert.ok(r.matchedCategories.includes('unusual_payment'));
  });

  it('detects Bitcoin payment request', () => {
    const r = runPipeline('Send payment in Bitcoin to the following address.');
    assert.ok(r.matchedCategories.includes('unusual_payment'));
  });

  it('detects wire transfer request', () => {
    const r = runPipeline('You must wire transfer $3,000 to this account.');
    assert.ok(r.matchedCategories.includes('unusual_payment'));
  });

  it('detects remote-access software (AnyDesk)', () => {
    const r = runPipeline('Install AnyDesk so we can remotely access your computer.');
    assert.ok(r.matchedCategories.includes('unusual_payment'));
  });

  it('detects Western Union', () => {
    const r = runPipeline('Send the funds via Western Union immediately.');
    assert.ok(r.matchedCategories.includes('unusual_payment'));
  });
});

// ── Category 6: Threats ─────────────────────────────────────────────────────

describe('ruleEngine — threat', () => {
  it('detects arrest warrant threat', () => {
    const r = runPipeline('An arrest warrant has been issued in your name.');
    assert.ok(r.matchedCategories.includes('threat'));
  });

  it('detects lawsuit threat', () => {
    const r = runPipeline('We will take legal action against you if you do not respond.');
    assert.ok(r.matchedCategories.includes('threat'));
  });

  it('detects criminal charges threat', () => {
    const r = runPipeline('You are facing criminal charges related to tax fraud.');
    assert.ok(r.matchedCategories.includes('threat'));
  });

  it('detects account freeze threat', () => {
    const r = runPipeline('Your bank account will be frozen if you do not verify now.');
    assert.ok(r.matchedCategories.includes('threat'));
  });

  it('detects "failure to comply" language', () => {
    const r = runPipeline('Failure to comply will result in immediate termination of your benefits.');
    assert.ok(r.matchedCategories.includes('threat'));
  });
});

// ── Category 7: Unrealistic offers ─────────────────────────────────────────

describe('ruleEngine — too_good_to_be_true', () => {
  it('detects lottery-winner claim', () => {
    const r = runPipeline('Congratulations! You have won our international lottery prize.');
    assert.ok(r.matchedCategories.includes('too_good_to_be_true'));
  });

  it('detects unclaimed funds', () => {
    const r = runPipeline('There are unclaimed funds of $20,000 in your name waiting to be collected.');
    assert.ok(r.matchedCategories.includes('too_good_to_be_true'));
  });

  it('detects guaranteed investment return', () => {
    const r = runPipeline('Our investment platform offers a guaranteed return of 300% in 60 days.');
    assert.ok(r.matchedCategories.includes('too_good_to_be_true'));
  });

  it('detects pre-approved loan offer', () => {
    const r = runPipeline('You are pre-approved for a $50,000 personal loan with no credit check.');
    assert.ok(r.matchedCategories.includes('too_good_to_be_true'));
  });

  it('detects "free money" offer', () => {
    const r = runPipeline('Free money is available! Claim your cash reward today.');
    assert.ok(r.matchedCategories.includes('too_good_to_be_true'));
  });
});

// ── Personal information extraction ────────────────────────────────────────

describe('ruleEngine — requestedInformation', () => {
  it('detects Social Security number request', () => {
    const r = runPipeline('Please provide your social security number to verify your identity.');
    assert.ok(r.requestedInformation.includes('Social Security number'));
  });

  it('detects date of birth request', () => {
    const r = runPipeline('We need your date of birth to process your claim.');
    assert.ok(r.requestedInformation.includes('Date of birth'));
  });

  it('detects bank account number request', () => {
    const r = runPipeline('Provide your bank account number and routing number to receive your refund.');
    assert.ok(r.requestedInformation.includes('Bank account number'));
  });

  it('detects OTP request in requestedInformation', () => {
    const r = runPipeline('Share the one-time passcode sent to your device.');
    assert.ok(r.requestedInformation.includes('One-time passcode (OTP)'));
  });
});

// ── Clean samples — false-positive verification ─────────────────────────────

describe('ruleEngine — clean samples produce no false positives', () => {
  for (const sample of CLEAN_SAMPLES) {
    it(`does not flag clean sample: "${sample.label}"`, () => {
      const r = runPipeline(sample.text);
      assert.equal(
        r.matchedCategories.length,
        0,
        `Expected 0 matched categories but got: [${r.matchedCategories.join(', ')}]`
      );
    });
  }
});

// ── Scam samples — must flag expected categories ───────────────────────────

describe('ruleEngine — scam samples detect expected categories', () => {
  for (const sample of SCAM_SAMPLES) {
    it(`flags "${sample.label}" for expected categories`, () => {
      const r = runPipeline(sample.text);
      for (const expected of sample.expectedCategories) {
        assert.ok(
          r.matchedCategories.includes(expected),
          `Expected category "${expected}" to be matched in sample "${sample.id}". ` +
          `Got: [${r.matchedCategories.join(', ')}]`
        );
      }
    });
  }
});
