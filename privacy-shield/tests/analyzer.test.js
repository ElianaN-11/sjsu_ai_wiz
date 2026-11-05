/**
 * analyzer.test.js
 *
 * Tests for the rule-based analyzer.
 *
 * Test categories:
 *  1. Correct findings   — clear clause, user concerned → finding expected
 *  2. Ambiguous language — hedged clause → finding with isAmbiguous = true
 *  3. False-positive guards — negation phrases → no finding expected
 *  4. Preference gating  — topic not "concerned" → no finding
 *  5. Fixture-based integration — full fixture text → expected behaviour
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const { RULES, analyze, findBestParagraph } = require('../src/analyzer');
const { PREFERENCE_TOPICS }                 = require('../src/preferences');

// Adapter: convert fixture text (plain lines) into paragraph objects.
function textToParagraphs(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 20)
    .map((text) => ({ text }));
}

// All-concerned preferences (worst-case for false-positive testing).
const ALL_CONCERNED = Object.fromEntries(
  PREFERENCE_TOPICS.map((t) => [t.id, 'concerned'])
);

// All-okay preferences (nothing should fire).
const ALL_OKAY = Object.fromEntries(
  PREFERENCE_TOPICS.map((t) => [t.id, 'okay'])
);

// ─────────────────────────────────────────────────────────────────────────────
// 1. Correct findings
// ─────────────────────────────────────────────────────────────────────────────

describe('Correct findings — clear clause language', () => {
  test('third_party_sharing: direct sharing clause fires', () => {
    const paragraphs = [
      { text: 'We share your personal information with third parties such as advertising partners and analytics providers.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'third_party_sharing');
    expect(f).toBeDefined();
    expect(f.passage).toContain('share your personal information with third parties');
  });

  test('third_party_sharing: sell clause fires', () => {
    const paragraphs = [
      { text: 'We may sell your personal data to marketing companies to fund our free service.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'third_party_sharing');
    expect(f).toBeDefined();
  });

  test('targeted_advertising: behavioral ads clause fires', () => {
    const paragraphs = [
      { text: 'We use interest-based targeted ads to show you relevant products based on your browsing history.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'targeted_advertising');
    expect(f).toBeDefined();
  });

  test('precise_location: GPS clause fires', () => {
    const paragraphs = [
      { text: 'We collect precise geolocation data, including GPS coordinates, when you enable location features.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'precise_location');
    expect(f).toBeDefined();
  });

  test('sensitive_data: health data clause fires', () => {
    const paragraphs = [
      { text: 'We collect and process health information provided by users to personalise medical recommendations.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'sensitive_data');
    expect(f).toBeDefined();
  });

  test('sensitive_data: special categories clause fires', () => {
    const paragraphs = [
      { text: 'We may process special categories of data including biometric and genetic information.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'sensitive_data');
    expect(f).toBeDefined();
  });

  test('long_retention: indefinite retention clause fires', () => {
    const paragraphs = [
      { text: 'We retain your personal data indefinitely unless you explicitly request deletion.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'long_retention');
    expect(f).toBeDefined();
  });

  test('long_retention: account-life retention fires', () => {
    const paragraphs = [
      { text: 'We keep your information for as long as your account remains active on our platform.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'long_retention');
    expect(f).toBeDefined();
  });

  test('long_retention: multi-year numeric retention fires', () => {
    const paragraphs = [
      { text: 'We retain transaction records and user data for up to 10 years to comply with financial regulations.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'long_retention');
    expect(f).toBeDefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Ambiguous language
// ─────────────────────────────────────────────────────────────────────────────

describe('Ambiguous language — isAmbiguous flag', () => {
  test('third_party_sharing: "may share" is flagged as ambiguous', () => {
    const paragraphs = [
      { text: 'In some cases, we may share certain information with carefully selected partners.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'third_party_sharing');
    expect(f).toBeDefined();
    expect(f.isAmbiguous).toBe(true);
  });

  test('precise_location: "may collect" with optional flag is ambiguous', () => {
    const paragraphs = [
      { text: 'We may collect location data if you permit location access in your device settings.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'precise_location');
    expect(f).toBeDefined();
    expect(f.isAmbiguous).toBe(true);
  });

  test('sensitive_data: "with your explicit consent" is ambiguous', () => {
    const paragraphs = [
      { text: 'We may process sensitive personal data only if you provide explicit consent in limited cases.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'sensitive_data');
    expect(f).toBeDefined();
    expect(f.isAmbiguous).toBe(true);
  });

  test('clear clause without hedging is NOT ambiguous', () => {
    const paragraphs = [
      { text: 'We share your personal information with third parties for their own marketing purposes.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const f = findings.find((x) => x.topicId === 'third_party_sharing');
    expect(f).toBeDefined();
    expect(f.isAmbiguous).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. False-positive guards — negation suppression
// ─────────────────────────────────────────────────────────────────────────────

describe('False-positive guards — negation phrases suppress findings', () => {
  test('third_party_sharing: "do not sell" suppresses', () => {
    const paragraphs = [
      { text: 'We do not sell your personal data to third parties or any outside companies.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'third_party_sharing')).toBeUndefined();
  });

  test('targeted_advertising: "do not track" suppresses', () => {
    const paragraphs = [
      { text: 'We do not track your activity for advertising purposes. No targeted ads are shown.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'targeted_advertising')).toBeUndefined();
  });

  test('precise_location: "do not collect location" suppresses', () => {
    const paragraphs = [
      { text: 'We do not collect location data of any kind from users of this service.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'precise_location')).toBeUndefined();
  });

  test('sensitive_data: "do not collect sensitive" suppresses', () => {
    const paragraphs = [
      { text: 'We do not collect sensitive personal information from our users at any point.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'sensitive_data')).toBeUndefined();
  });

  test('long_retention: "deleted when no longer needed" suppresses', () => {
    const paragraphs = [
      { text: 'Your data is deleted when no longer needed to provide our services, typically within 90 days.' },
    ];
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'long_retention')).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Preference gating
// ─────────────────────────────────────────────────────────────────────────────

describe('Preference gating — non-concerned topics produce no findings', () => {
  test('topic set to "okay" is skipped even when clause is present', () => {
    const paragraphs = [
      { text: 'We share your personal information with third-party advertising partners.' },
    ];
    const prefs = { ...ALL_CONCERNED, third_party_sharing: 'okay' };
    const findings = analyze(paragraphs, prefs, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'third_party_sharing')).toBeUndefined();
  });

  test('topic set to "unsure" is skipped', () => {
    const paragraphs = [
      { text: 'We use targeted behavioral advertising to show you relevant ads.' },
    ];
    const prefs = { ...ALL_CONCERNED, targeted_advertising: 'unsure' };
    const findings = analyze(paragraphs, prefs, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'targeted_advertising')).toBeUndefined();
  });

  test('all topics "okay" → zero findings', () => {
    const paragraphs = [
      { text: 'We share your personal information with third parties including advertising partners.' },
      { text: 'We use interest-based targeted ads to monetize our platform.' },
      { text: 'We collect precise GPS location data from your device.' },
      { text: 'We store your health and biometric information for personalization.' },
      { text: 'We retain your data indefinitely unless you delete your account.' },
    ];
    const findings = analyze(paragraphs, ALL_OKAY, { PREFERENCE_TOPICS });
    expect(findings).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Fixture-based integration tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Fixture: google_privacy.txt — all-concerned, expects 5 findings', () => {
  let paragraphs;
  beforeAll(() => {
    const raw = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'google_privacy.txt'),
      'utf8'
    );
    paragraphs = textToParagraphs(raw);
  });

  test('finds third_party_sharing', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'third_party_sharing')).toBeDefined();
  });

  test('finds targeted_advertising', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'targeted_advertising')).toBeDefined();
  });

  test('finds precise_location', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'precise_location')).toBeDefined();
  });

  test('finds sensitive_data', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'sensitive_data')).toBeDefined();
  });

  test('finds long_retention', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings.find((x) => x.topicId === 'long_retention')).toBeDefined();
  });

  test('each finding has a non-empty passage', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    for (const f of findings) {
      expect(f.passage.trim().length).toBeGreaterThan(0);
    }
  });
});

describe('Fixture: vague_policy.txt — hedged language should produce ambiguous findings', () => {
  let paragraphs;
  beforeAll(() => {
    const raw = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'vague_policy.txt'),
      'utf8'
    );
    paragraphs = textToParagraphs(raw);
  });

  test('at least one finding is marked ambiguous', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    const ambiguous = findings.filter((f) => f.isAmbiguous);
    expect(ambiguous.length).toBeGreaterThan(0);
  });
});

describe('Fixture: clean_policy.txt — negation-heavy policy should produce zero findings', () => {
  let paragraphs;
  beforeAll(() => {
    const raw = fs.readFileSync(
      path.join(__dirname, 'fixtures', 'clean_policy.txt'),
      'utf8'
    );
    paragraphs = textToParagraphs(raw);
  });

  test('zero findings when policy explicitly denies all practices', () => {
    const findings = analyze(paragraphs, ALL_CONCERNED, { PREFERENCE_TOPICS });
    expect(findings).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Unit: findBestParagraph picks highest-signal paragraph
// ─────────────────────────────────────────────────────────────────────────────

describe('findBestParagraph — selects the most specific matching paragraph', () => {
  const rule = RULES.find((r) => r.topicId === 'third_party_sharing');

  test('returns null when no paragraph matches', () => {
    const result = findBestParagraph(
      [{ text: 'We care about your privacy.' }],
      rule.signals,
      rule.negations
    );
    expect(result).toBeNull();
  });

  test('returns matching paragraph when signals match', () => {
    const result = findBestParagraph(
      [{ text: 'We share your personal information with third-party advertising partners.' }],
      rule.signals,
      rule.negations
    );
    expect(result).not.toBeNull();
    expect(result.text).toContain('third-party');
  });

  test('returns null when negation suppresses match', () => {
    const result = findBestParagraph(
      [{ text: 'We do not sell your personal information to third parties, ever.' }],
      rule.signals,
      rule.negations
    );
    expect(result).toBeNull();
  });

  test('prefers higher-signal paragraph over lower', () => {
    const low  = { text: 'We share data with partners.' };
    const high = { text: 'We share your personal information with third-party vendors and disclose personal data to advertising partners who may receive it.' };
    const result = findBestParagraph([low, high], rule.signals, rule.negations);
    expect(result.text).toBe(high.text);
  });
});
