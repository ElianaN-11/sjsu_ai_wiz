/**
 * tests/rules.test.js
 *
 * WHAT IS UNIT TESTING?
 *   Unit testing means testing individual functions (units) in isolation —
 *   one function at a time, with known inputs, checking the output matches
 *   what you expect.  Unlike manual testing (clicking around in a browser),
 *   unit tests run in milliseconds, can be run thousands of times, and catch
 *   regressions automatically whenever you change the code.
 *
 *   Think of it like testing individual LEGO bricks before assembling the whole
 *   model.  If every brick works perfectly on its own, you have much more
 *   confidence the finished model will hold together.
 *
 * WHY TEST BOTH "SHOULD FLAG" AND "SHOULD NOT FLAG" CASES?
 *   A phishing scanner has two failure modes, both harmful:
 *     1. FALSE NEGATIVES — real phishing that slips through undetected.
 *     2. FALSE POSITIVES — legitimate content wrongly flagged as suspicious,
 *        which erodes user trust and causes alert fatigue.
 *   Testing "should not flag" cases is just as important as testing "should flag"
 *   cases.  If we only tested for flagging, we might write rules so aggressive
 *   they mark every email as suspicious.
 *
 * WHAT DOES require() DO HERE?
 *   require('../scanner/rules.js') tells Node.js to load and execute rules.js,
 *   then return whatever that file assigned to module.exports.  rules.js exports
 *   { checkKeywords, checkURLs, checkSenderDomain }, so we destructure those
 *   three functions out of the returned object and can call them directly below.
 *
 * NOTE: assert() and test() are provided as globals by run-tests.js, which
 *   require()s this file after setting up global.assert and global.test.
 */

const { checkKeywords, checkURLs, checkSenderDomain } = require('../scanner/rules.js');

// ===========================================================================
// checkKeywords tests
// ===========================================================================
// checkKeywords(bodyText) scans page text for known phishing phrases and
// returns an array of Finding objects.

// ---------------------------------------------------------------------------
// Test 1 — "verify your account" is a HIGH_KEYWORDS phrase; must flag high
// ---------------------------------------------------------------------------
test('checkKeywords: should flag "verify your account" as high severity', function () {
  // "verify your account" is explicitly listed in HIGH_KEYWORDS in rules.js.
  // Any message asking users to verify their account is a classic credential-
  // harvesting technique, so we expect a high-severity finding.
  const findings = checkKeywords('Please verify your account immediately');

  assert(findings.length >= 1,
    'Expected at least one finding but got none');
  assert(findings[0].severity === 'high',
    `Expected severity "high" but got "${findings[0].severity}"`);
  assert(findings[0].ruleCategory === 'keyword',
    `Expected ruleCategory "keyword" but got "${findings[0].ruleCategory}"`);
});

// ---------------------------------------------------------------------------
// Test 2 — Clean text must produce zero findings (false-positive check)
// ---------------------------------------------------------------------------
test('checkKeywords: should not flag clean invoice text', function () {
  // This text contains no HIGH_KEYWORDS or MEDIUM_KEYWORDS phrases.
  // It tests that the function does not generate false positives on innocent,
  // everyday business language.
  const findings = checkKeywords(
    'Hello, here is your invoice for last month. Thank you for your business.'
  );

  assert(findings.length === 0,
    `Expected 0 findings for clean text but got ${findings.length}`);
});

// ---------------------------------------------------------------------------
// Test 3 — "urgent action required" is a MEDIUM_KEYWORDS phrase
// ---------------------------------------------------------------------------
test('checkKeywords: should flag "urgent action required" as medium severity', function () {
  // "urgent action required" is in MEDIUM_KEYWORDS.  These urgency phrases are
  // used by phishers to pressure victims into acting without thinking, but also
  // appear occasionally in legitimate communications — hence medium, not high.
  const findings = checkKeywords('Urgent action required on your subscription');

  assert(findings.length >= 1,
    'Expected at least one finding but got none');

  // Check that at least one finding in the array has severity 'medium'.
  // (There could be additional findings if other phrases also matched.)
  const hasMedium = findings.some(f => f.severity === 'medium');
  assert(hasMedium,
    'Expected at least one finding with severity "medium" but found none');
});

// ---------------------------------------------------------------------------
// Test 4 — Matching must be case-insensitive
// ---------------------------------------------------------------------------
test('checkKeywords: should be case-insensitive', function () {
  // rules.js converts both the input and the phrase list to lower case before
  // comparing, so "VERIFY YOUR ACCOUNT" should match "verify your account".
  // This test confirms that ALL-CAPS text is caught.
  const findings = checkKeywords('VERIFY YOUR ACCOUNT NOW');

  assert(findings.length >= 1,
    'Expected at least one finding for all-caps text but got none');
});

// ===========================================================================
// checkURLs tests
// ===========================================================================
// checkURLs(links) inspects an array of { displayText, href } objects.

// ---------------------------------------------------------------------------
// Test 5 — Display-text domain mismatch is a HIGH severity finding
// ---------------------------------------------------------------------------
test('checkURLs: should flag display-text domain mismatch as high', function () {
  // This is the classic phishing trick: the link *shows* "paypal.com" in blue
  // underlined text, but the actual href points to evil.com.  The user sees
  // a trusted name but their browser navigates somewhere completely different.
  const links = [{ displayText: 'paypal.com', href: 'http://evil.com/paypal' }];
  const findings = checkURLs(links);

  assert(findings.length >= 1,
    'Expected at least one finding for domain mismatch but got none');

  const hasHigh = findings.some(f => f.severity === 'high');
  assert(hasHigh,
    'Expected at least one finding with severity "high" for domain mismatch');
});

// ---------------------------------------------------------------------------
// Test 6 — Matching HTTPS link with non-domain display text must not be flagged
// ---------------------------------------------------------------------------
test('checkURLs: should not flag matching legitimate HTTPS link', function () {
  // The display text "Visit our site" contains no domain-like substring, so
  // Check 1 (display-domain mismatch) does not apply.  The href uses HTTPS so
  // Check 2 (plain HTTP) does not apply.  The hostname is a proper domain name
  // (not an IP) so Check 3 does not apply.  "example.com" has only 2 labels so
  // Check 4 (excessive subdomains) does not apply.  Result: zero findings.
  const links = [{ displayText: 'Visit our site', href: 'https://example.com/page' }];
  const findings = checkURLs(links);

  assert(findings.length === 0,
    `Expected 0 findings for clean HTTPS link but got ${findings.length}`);
});

// ---------------------------------------------------------------------------
// Test 7 — Plain http:// link should be flagged as medium severity
// ---------------------------------------------------------------------------
test('checkURLs: should flag plain http:// link as medium', function () {
  // Legitimate login and payment pages always use HTTPS.  An http:// link is a
  // red flag because data submitted through it travels unencrypted.
  // rules.js maps parsed.protocol === 'http:' to a medium-severity finding.
  const links = [{ displayText: 'Login', href: 'http://somesite.com/login' }];
  const findings = checkURLs(links);

  assert(findings.length >= 1,
    'Expected at least one finding for plain HTTP link but got none');

  const hasMedium = findings.some(f => f.severity === 'medium');
  assert(hasMedium,
    'Expected at least one finding with severity "medium" for plain HTTP link');
});

// ---------------------------------------------------------------------------
// Test 8 — IP address in URL should be flagged as high severity
// ---------------------------------------------------------------------------
test('checkURLs: should flag IP address URL as high', function () {
  // Phishers use raw IP addresses to avoid registering a traceable domain name.
  // rules.js tests the href against IP_URL_REGEX (/https?:\/\/\d+\.\d+\.\d+\.\d+/)
  // and flags matches as high severity.
  const links = [{ displayText: 'Click here', href: 'http://192.168.1.1/login' }];
  const findings = checkURLs(links);

  assert(findings.length >= 1,
    'Expected at least one finding for IP address URL but got none');

  const hasHigh = findings.some(f => f.severity === 'high');
  assert(hasHigh,
    'Expected at least one finding with severity "high" for IP address URL');
});

// ===========================================================================
// checkSenderDomain tests
// ===========================================================================
// checkSenderDomain(senderText) extracts email addresses from text and checks
// their domains against a homoglyph normalisation of KNOWN_GOOD_DOMAINS.

// ---------------------------------------------------------------------------
// Test 9 — paypa1.com is a homoglyph lookalike of paypal.com
// ---------------------------------------------------------------------------
test('checkSenderDomain: should flag lookalike domain paypa1.com as high', function () {
  // normaliseDomain() replaces digit 1 → letter l, so "paypa1.com" normalises
  // to "paypal.com", which IS in KNOWN_GOOD_DOMAINS.  The original "paypa1.com"
  // is NOT, so rules.js identifies it as a lookalike and returns a high finding.
  const findings = checkSenderDomain('From: support@paypa1.com');

  assert(findings.length >= 1,
    'Expected at least one finding for paypa1.com but got none');
  assert(findings[0].severity === 'high',
    `Expected severity "high" but got "${findings[0].severity}"`);
  assert(findings[0].ruleCategory === 'sender',
    `Expected ruleCategory "sender" but got "${findings[0].ruleCategory}"`);
});

// ---------------------------------------------------------------------------
// Test 10 — Legitimate paypal.com sender must NOT be flagged (false-positive check)
// ---------------------------------------------------------------------------
test('checkSenderDomain: should not flag legitimate paypal.com sender', function () {
  // "paypal.com" is in KNOWN_GOOD_DOMAINS directly, so rules.js skips it with
  // the "continue" branch.  Zero findings expected — this is the most important
  // false-positive test for the sender check.
  const findings = checkSenderDomain('From: support@paypal.com');

  assert(findings.length === 0,
    `Expected 0 findings for legitimate paypal.com but got ${findings.length}`);
});

// ---------------------------------------------------------------------------
// Test 11 — g00gle.com is a homoglyph lookalike of google.com
// ---------------------------------------------------------------------------
test('checkSenderDomain: should flag g00gle.com as a lookalike', function () {
  // normaliseDomain() replaces digit 0 → letter o, so "g00gle.com" normalises
  // to "google.com", which is in KNOWN_GOOD_DOMAINS.  The raw domain is not,
  // so it is correctly identified as a homoglyph attack.
  const findings = checkSenderDomain('From: no-reply@g00gle.com');

  assert(findings.length >= 1,
    'Expected at least one finding for g00gle.com but got none');
});

// ---------------------------------------------------------------------------
// Test 12 — Completely unknown domain must NOT be flagged (false-positive check)
// ---------------------------------------------------------------------------
test('checkSenderDomain: should not flag unrecognised unknown domain', function () {
  // "randomdomain.xyz" is not in KNOWN_GOOD_DOMAINS, and its normalised form
  // "randorndonrain.xyz" is also not in KNOWN_GOOD_DOMAINS.  rules.js only
  // flags domains whose *normalised* form matches a known-good domain — an
  // unknown domain by itself is not evidence of phishing.
  const findings = checkSenderDomain('From: hello@randomdomain.xyz');

  assert(findings.length === 0,
    `Expected 0 findings for unknown domain but got ${findings.length}`);
});

// ---------------------------------------------------------------------------
// Test 13 — Brand name used as subdomain on a foreign domain must be flagged
// ---------------------------------------------------------------------------
test('checkSenderDomain: should flag brand-in-subdomain spoofing as high', function () {
  // "ubereats@ubereats.platformenvironment.co" is the exact pattern seen in
  // the screenshot.  The registrable domain is "platformenvironment.co" which
  // is NOT in KNOWN_GOOD_DOMAINS, but "ubereats" IS in KNOWN_BRAND_NAMES.
  // rules.js should detect this as a brand-in-subdomain spoofing attack.
  const findings = checkSenderDomain('From: ubereats@ubereats.platformenvironment.co');

  assert(findings.length >= 1,
    'Expected at least one finding for brand-in-subdomain spoofing but got none');

  const hasHigh = findings.some(f => f.severity === 'high');
  assert(hasHigh,
    'Expected severity "high" for brand-in-subdomain spoofing');

  const hasSenderCategory = findings.some(f => f.ruleCategory === 'sender');
  assert(hasSenderCategory,
    'Expected ruleCategory "sender" for brand-in-subdomain spoofing');
});

// ---------------------------------------------------------------------------
// Test 14 — Legitimate subdomain of a known-good domain must NOT be flagged
// ---------------------------------------------------------------------------
test('checkSenderDomain: should not flag legitimate subdomain of known-good domain', function () {
  // "support@mail.google.com" — the registrable domain is "google.com" which
  // IS in KNOWN_GOOD_DOMAINS, so the brand-in-subdomain check must not fire.
  // The homoglyph check also does not fire because "mail.google.com" normalises
  // to itself and is not directly in KNOWN_GOOD_DOMAINS, but we guard against
  // false-positives by checking the registrable domain first.
  //
  // NOTE: the homoglyph check compares the full domain "mail.google.com" against
  // KNOWN_GOOD_DOMAINS which contains "google.com" — no match, so it passes
  // through to the brand-in-subdomain check.  The registrable domain
  // "google.com" IS in KNOWN_GOOD_DOMAINS, so we correctly skip it.
  const findings = checkSenderDomain('From: support@mail.google.com');

  assert(findings.length === 0,
    `Expected 0 findings for legitimate Google subdomain but got ${findings.length}`);
});

// ---------------------------------------------------------------------------
// Test 15 — "congratulations!" in page body must be flagged as medium
// ---------------------------------------------------------------------------
test('checkKeywords: should flag "congratulations!" as medium severity', function () {
  // "congratulations!" (with exclamation mark) is in MEDIUM_KEYWORDS.
  // This matches the exact text shown in the phishing email screenshot
  // ("Congratulations!" in the purple banner).
  const findings = checkKeywords('Congratulations! You have won a gift card.');

  assert(findings.length >= 1,
    'Expected at least one finding for "congratulations!" but got none');

  const hasMedium = findings.some(f => f.severity === 'medium');
  assert(hasMedium,
    'Expected severity "medium" for "congratulations!" but found none');
});
