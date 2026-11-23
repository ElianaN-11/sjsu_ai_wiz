/**
 * analyzer.js
 *
 * Rule-based clause analyzer.
 *
 * Design philosophy
 * ─────────────────
 * Each rule targets one preference topic and contains:
 *   • A set of SIGNAL patterns — meaningful phrase patterns that suggest
 *     a data practice is present.  A finding is only emitted when at least
 *     one signal pattern matches a paragraph.
 *   • A set of NEGATION patterns — phrases that typically limit or negate
 *     the practice (e.g. "we do NOT sell your data").
 *   • An AMBIGUITY pattern — phrases that make a clause uncertain
 *     (e.g. "may", "in some cases", "at our discretion").
 *
 * What this approach can miss
 * ───────────────────────────
 * 1. Paraphrases not covered by the patterns (e.g. very novel wording).
 * 2. Context spanning multiple paragraphs (each paragraph is evaluated
 *    independently).
 * 3. Defined terms: "partners" might be defined elsewhere as "only our
 *    wholly-owned subsidiaries" — the analyzer cannot resolve that.
 * 4. Scoped exceptions buried in different sections (e.g. CCPA opt-out
 *    addendum that modifies an earlier blanket statement).
 * 5. Policies in languages other than English.
 * 6. Tables, lists, or structured data not extracted as readable sentences.
 *
 * The results are a decision aid, not legal advice.
 * Always show the supporting passage so the user can read it themselves.
 */

'use strict';

// ─── Rule definitions ─────────────────────────────────────────────────────────

/**
 * @typedef {Object} Rule
 * @property {string}   topicId      - matches a PREFERENCE_TOPICS id
 * @property {RegExp[]} signals      - at least one must match to flag
 * @property {RegExp[]} negations    - if any match the same paragraph, suppress
 * @property {RegExp}   ambiguity    - if matches, mark finding as uncertain
 * @property {string}   explanation  - plain-language explanation shown to user
 */

/** @type {Rule[]} */
const RULES = [
  // ── Third-party sharing ──────────────────────────────────────────────────
  {
    topicId: 'third_party_sharing',
    signals: [
      /\bshare[sd]?\b.*\b(third.?part(?:y|ies)|partners?|affiliates?|advertisers?|vendors?|service providers?)\b/i,
      /\b(third.?part(?:y|ies)|partners?|affiliates?|advertisers?|vendors?|service providers?)\b.*\b(may|will|can)\b.*\breceive\b/i,
      /\bdisclose[sd]?\b.*\b(third.?part(?:y|ies)|partners?|outside companies)\b/i,
      /\bsell[s]?\b.*\b(personal information|personal data|your data|user data)\b/i,
      /\b(personal information|personal data)\b.*\bsold?\b/i,
      /\btransfer[s]?\b.*\b(personal information|personal data)\b.*\b(third.?part(?:y|ies)|partners?)\b/i,
      /\bprovide[sd]?\b.*\b(personal information|personal data|your information)\b.*\b(third.?part(?:y|ies)|partners?|affiliates?)\b/i,
    ],
    negations: [
      /\bdo not\b.*\bsell\b/i,
      /\bnever sell\b/i,
      /\bwill not sell\b/i,
      /\bdo not share\b.*\b(with third part|with outside)\b/i,
      /\bwill not share\b.*\b(with third part|with outside)\b/i,
      /\bdo not disclose\b/i,
    ],
    ambiguity:
      /\b(may|might|could|in some cases|at our discretion|where permitted|as permitted|certain circumstances|limited circumstances)\b/i,
    explanation:
      'This clause suggests the site may share your personal information with other companies or partners. Check what types of information are covered and whether you can opt out.',
  },

  // ── Targeted advertising ─────────────────────────────────────────────────
  {
    topicId: 'targeted_advertising',
    signals: [
      /\b(targeted|interest.?based|behavioral|personali[sz]ed)\b.{0,60}\b(advert|ads?)\b/i,
      /\b(advert|ads?)\b.{0,60}\b(targeted|interest.?based|behavioral|personali[sz]ed)\b/i,
      /\buse[sd]?\b.{0,80}\b(for|to)\b.{0,40}\b(advertis|target|market(?:ing)?)\b/i,
      /\badvertising partners?\b/i,
      /\bcross.?context behavioral advertising\b/i,
      /\btracking\b.{0,60}\b(ads?|advertis)\b/i,
      /\bprofil(?:e|ing)\b.{0,60}\b(advertis|market|target)\b/i,
    ],
    negations: [
      /\bdo not use\b.{0,60}\bfor advertising\b/i,
      /\bdo not track\b/i,
      /\bopt(?:ted)?.out\b.{0,60}\binterest.?based\b/i,
    ],
    ambiguity:
      /\b(may|might|could|in certain cases|with your consent|if you opt in|unless you opt out)\b/i,
    explanation:
      'This clause indicates your browsing habits, interests, or activity may be used to show you personalised or targeted advertisements.',
  },

  // ── Precise location ─────────────────────────────────────────────────────
  {
    topicId: 'precise_location',
    signals: [
      /\bprecise\b.{0,40}\blocation\b/i,
      /\bGPS\b.{0,60}\blocation\b/i,
      /\blocation\b.{0,40}\b(GPS|coordinates|latitude|longitude|precise)\b/i,
      /\bcollect[s]?\b.{0,60}\blocation (data|information)\b/i,
      /\btrack[s]?\b.{0,60}\b(your )?location\b/i,
      /\bgeolocation\b/i,
      /\breal.?time location\b/i,
    ],
    negations: [
      /\bdo not collect\b.{0,60}\blocation\b/i,
      /\bdo not track\b.{0,60}\blocation\b/i,
      /\bonly.*general.*location\b/i,
    ],
    ambiguity:
      /\b(may|might|if you permit|when you allow|with your permission|if enabled|optional)\b/i,
    explanation:
      'This clause suggests the site may collect your exact physical location (e.g. via GPS). Consider whether you need to grant location permission for the service to work.',
  },

  // ── Sensitive personal data ───────────────────────────────────────────────
  {
    topicId: 'sensitive_data',
    signals: [
      /\b(health|medical|biometric|genetic|racial|ethnic|religion(?:ious)?|sexual orientation|gender identity|immigration status|financial information|bank account|credit card|social security|national id)\b.{0,80}\b(collect|process|shar|use|store|disclos)\b/i,
      /\b(collect|process|shar|use|store|disclos)\b.{0,80}\b(health|medical|biometric|genetic|racial|ethnic|religion(?:ious)?|sexual orientation|gender identity|immigration status|financial information|bank account|credit card|social security)\b/i,
      /\bsensitive (personal |personal information|data|categories)\b/i,
      /\bspecial categor(?:y|ies) of (personal )?data\b/i,
    ],
    negations: [
      /\bdo not collect\b.{0,80}\bsensitive\b/i,
      /\bdo not process\b.{0,80}\b(sensitive|special categor)\b/i,
    ],
    ambiguity:
      /\b(may|might|in limited cases|with your explicit consent|only if you provide)\b/i,
    explanation:
      'This clause refers to collecting or using sensitive personal information — such as health, biometric, financial, or demographic data. Review what specific data is involved and how it is protected.',
  },

  // ── Long retention ────────────────────────────────────────────────────────
  {
    topicId: 'long_retention',
    signals: [
      /\bretain[s]?\b.{0,60}\b(indefinitely|as long as|until you (delete|request)|for the life of)\b/i,
      /\bkeep[s]?\b.{0,60}\b(indefinitely|as long as necessary|for extended periods?)\b/i,
      /\bdata retention\b.{0,60}\b(indefinitely|no fixed|no set|no specific|until)\b/i,
      /\bstore[sd]?\b.{0,80}\b(indefinitely|for an extended period|for several years|for up to \d{2,} (year|month))\b/i,
      /\bfor as long as your account (exists|is active|remains)\b/i,
      /\bretain[s]?\b.{0,60}\b\d{2,}\s*(year|month|day)s?\b/i,
      /\bkeep[s]?\b.{0,60}\b\d{2,}\s*(year|month|day)s?\b/i,
    ],
    negations: [
      /\bdelete[sd]?\b.{0,60}\b(when no longer needed|promptly|immediately|within \d+ days)\b/i,
      /\bdo not retain\b/i,
    ],
    ambiguity:
      /\b(may|might|at our discretion|as required by law|as necessary)\b/i,
    explanation:
      'This clause suggests your data may be kept for a long time — possibly indefinitely, or for many years. Check whether there is an option to delete your account and data.',
  },
];

// ─── Analyzer ────────────────────────────────────────────────────────────────

/**
 * Find the best-matching paragraph for a given pattern set.
 * Returns the paragraph with the most signal hits, or null if none match.
 *
 * @param {Array<{text: string}>} paragraphs
 * @param {RegExp[]} signals
 * @param {RegExp[]} negations
 * @returns {{ text: string, signalCount: number } | null}
 */
function findBestParagraph(paragraphs, signals, negations) {
  let best = null;
  let bestScore = 0;

  for (const para of paragraphs) {
    const t = para.text;

    // Count how many signal patterns match this paragraph.
    const score = signals.filter((r) => r.test(t)).length;
    if (score === 0) continue;

    // Suppress if a negation matches.
    const negated = negations.some((r) => r.test(t));
    if (negated) continue;

    if (score > bestScore) {
      bestScore = score;
      best = { text: t, signalCount: score };
    }
  }

  return best;
}

/**
 * @typedef {Object} Finding
 * @property {string}  topicId      - preference id
 * @property {string}  topicLabel   - human-readable topic name
 * @property {string}  passage      - exact supporting text from the page
 * @property {string}  explanation  - plain-language concern
 * @property {boolean} isAmbiguous  - true when wording is uncertain/conditional
 */

/**
 * Analyze page paragraphs against the user's preferences.
 *
 * Only emits findings for topics the user has marked "concerned".
 * Topics marked "okay" or "unsure" are skipped — the tool is a decision aid,
 * not a comprehensive audit.
 *
 * @param {Array<{text: string}>} paragraphs   - from extractor
 * @param {Record<string, 'concerned'|'okay'|'unsure'>} preferences
 * @param {{ PREFERENCE_TOPICS: Array<{id:string, label:string}> }} prefsModule
 * @returns {Finding[]}
 */
function analyze(paragraphs, preferences, prefsModule) {
  const topicLabelMap = Object.fromEntries(
    prefsModule.PREFERENCE_TOPICS.map((t) => [t.id, t.label])
  );

  const findings = [];

  for (const rule of RULES) {
    // Only flag topics the user is concerned about.
    if (preferences[rule.topicId] !== 'concerned') continue;

    const match = findBestParagraph(paragraphs, rule.signals, rule.negations);
    if (!match) continue;

    const isAmbiguous = rule.ambiguity.test(match.text);

    findings.push({
      topicId: rule.topicId,
      topicLabel: topicLabelMap[rule.topicId] || rule.topicId,
      passage: match.text,
      explanation: rule.explanation,
      isAmbiguous,
    });
  }

  return findings;
}

if (typeof module !== 'undefined') {
  module.exports = { RULES, analyze, findBestParagraph };
}
