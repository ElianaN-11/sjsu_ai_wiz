/**
 * scamAnalyzer.js
 *
 * Combines the outputs of inputNormalizer and ruleEngine into the agreed
 * structured result object.
 *
 * Exported function:
 *   analyze(rawText) → AnalysisResult
 *
 * AnalysisResult shape (matches the README specification):
 *   {
 *     riskLevel:            'low' | 'medium' | 'high' | 'uncertain',
 *     scamType:             string,
 *     warningSigns:         string[],
 *     requestedInformation: string[],
 *     explanation:          string,
 *     recommendedActions:   string[],
 *   }
 *
 * Risk-level scoring (transparent):
 *   high      — 3 or more distinct warning-sign categories matched, OR
 *                a threat category AND any payment/credential category matched
 *   medium    — 2 distinct categories matched
 *   low       — 1 category matched
 *   uncertain — 0 categories matched (cannot determine risk)
 *
 * No external dependencies. Runs entirely offline.
 */

import { normalizeInput } from './inputNormalizer.js';
import { analyzeWithRules } from './ruleEngine.js';

// ── Scam-type classification ───────────────────────────────────────────────
//
// Maps combinations of matched categories to a recognizable scam-type label.
// Evaluated in order; the first match wins.

const SCAM_TYPE_RULES = [
  {
    label: 'Government impersonation scam',
    requires: ['impersonation', 'threat'],
  },
  {
    label: 'Tech-support scam',
    requires: ['impersonation', 'unusual_payment'],
    anyOf: ['credential_request', 'threat'],
  },
  {
    label: 'Bank impersonation scam',
    requires: ['impersonation', 'credential_request'],
  },
  {
    label: 'Lottery or prize scam',
    requires: ['too_good_to_be_true', 'unusual_payment'],
  },
  {
    label: 'Romance or advance-fee scam',
    requires: ['unusual_payment', 'too_good_to_be_true'],
  },
  {
    label: 'Phishing attempt',
    requires: ['credential_request', 'suspicious_links'],
  },
  {
    label: 'Debt-collection or legal threat scam',
    requires: ['threat', 'urgent_payment'],
  },
  {
    label: 'Investment or refund scam',
    requires: ['too_good_to_be_true'],
  },
  {
    label: 'Credential theft attempt',
    requires: ['credential_request'],
  },
  {
    label: 'Impersonation scam',
    requires: ['impersonation'],
  },
  {
    label: 'Urgency scam',
    requires: ['urgent_payment'],
  },
  {
    label: 'Suspicious communication',
    requires: [],           // fallback — at least one category matched
  },
];

/**
 * Determine the human-readable scam type from matched categories.
 * @param {string[]} matchedCategories
 * @returns {string}
 */
function classifyScamType(matchedCategories) {
  const catSet = new Set(matchedCategories);

  for (const rule of SCAM_TYPE_RULES) {
    const hasAll = rule.requires.every((c) => catSet.has(c));
    const hasAny = !rule.anyOf || rule.anyOf.some((c) => catSet.has(c));
    if (hasAll && hasAny) {
      return rule.label;
    }
  }

  return 'Unknown communication';
}

// ── Risk scoring ───────────────────────────────────────────────────────────

/**
 * HIGH-risk escalation: certain category pairs are always high-risk regardless
 * of total count, because the combination is highly indicative of a scam.
 */
const HIGH_RISK_PAIRS = [
  ['threat',        'unusual_payment'],
  ['threat',        'credential_request'],
  ['impersonation', 'credential_request'],
  ['impersonation', 'unusual_payment'],
  ['impersonation', 'threat'],
];

/**
 * Calculate a risk level from the number and types of matched categories.
 * @param {string[]} matchedCategories
 * @returns {'high'|'medium'|'low'|'uncertain'}
 */
function calculateRiskLevel(matchedCategories) {
  const count = matchedCategories.length;

  if (count === 0) return 'uncertain';
  if (count === 1) return 'low';

  // Check for high-risk escalation pairs
  const catSet = new Set(matchedCategories);
  for (const [a, b] of HIGH_RISK_PAIRS) {
    if (catSet.has(a) && catSet.has(b)) return 'high';
  }

  if (count >= 3) return 'high';
  return 'medium';   // count === 2 and no escalating pair
}

// ── Recommended actions ────────────────────────────────────────────────────

const ALWAYS_ACTIONS = [
  'Do not reply to this message or call any phone number it contains.',
  'Do not click any links in the message.',
];

const ACTIONS_BY_RISK = {
  high: [
    'Stop all contact with the sender immediately.',
    'Contact your bank or financial institution using the phone number on the back of your card or on their official website.',
    'Report the message to the FTC at reportfraud.ftc.gov.',
    'If you have already sent money or shared personal information, contact your bank immediately and consider filing a police report.',
  ],
  medium: [
    'Do not provide any personal information, passwords, or payment until you have independently verified the sender.',
    "Look up the organization's official contact information and call them directly to confirm.",
    'Consider reporting the message to the FTC at reportfraud.ftc.gov.',
  ],
  low: [
    'Be cautious. Verify the sender through an official channel before responding.',
    'If the message requests personal information or payment, do not comply without independent verification.',
  ],
  uncertain: [
    'No clear scam warning signs were found, but always be cautious about unsolicited messages.',
    'If you are unsure, contact the organization directly using information from their official website.',
  ],
};

function buildRecommendedActions(riskLevel, matchedCategories) {
  const catSet = new Set(matchedCategories);
  const actions = [...ALWAYS_ACTIONS];

  if (catSet.has('credential_request')) {
    actions.push(
      'Never share one-time passcodes, passwords, or PINs — not even with someone claiming to be your bank or a government agency.'
    );
  }
  if (catSet.has('unusual_payment')) {
    actions.push(
      'Legitimate organizations never request payment via gift cards, cryptocurrency, or wire transfers.'
    );
  }
  if (catSet.has('suspicious_links')) {
    actions.push(
      'Do not enter any information on websites reached through links in this message.'
    );
  }

  return [...actions, ...ACTIONS_BY_RISK[riskLevel]];
}

// ── Explanation builder ────────────────────────────────────────────────────

function buildExplanation(riskLevel, scamType, matchedCategories, inputType) {
  const inputLabel = {
    email:    'email',
    sms:      'text message',
    voicemail:'voicemail transcript',
    chat:     'chat message',
    unknown:  'message',
  }[inputType] ?? 'message';

  if (riskLevel === 'uncertain') {
    return (
      `This ${inputLabel} does not contain clear scam warning signs, ` +
      `but always be cautious about unsolicited messages. ` +
      `If you did not expect this message or something feels wrong, ` +
      `contact the organization through an official channel.`
    );
  }

  const categoryDescriptions = matchedCategories.map((cat) => {
    const descriptions = {
      impersonation:       'it claims to be from a trusted organization',
      urgent_payment:      'it pressures you to pay immediately',
      credential_request:  'it asks for sensitive information such as a password or passcode',
      suspicious_links:    'it contains suspicious links',
      unusual_payment:     'it requests payment in an unusual form such as gift cards or cryptocurrency',
      threat:              'it threatens serious consequences such as arrest or account closure',
      too_good_to_be_true: 'it offers an unlikely prize, refund, or financial gain',
    };
    return descriptions[cat] ?? cat;
  });

  const riskDescriptions = {
    high:   'This message shows strong signs of being a scam.',
    medium: 'This message contains warning signs that are often associated with scams.',
    low:    'This message contains one warning sign that may indicate a scam.',
  };

  const reasonList = categoryDescriptions.join('; ');

  return (
    `${riskDescriptions[riskLevel]} ` +
    `It may be a ${scamType.toLowerCase()} because ${reasonList}. ` +
    `Do not respond, click any links, or provide personal information until you have independently verified the sender.`
  );
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Analyze a raw pasted message for scam warning signs.
 *
 * @param {string} rawText - The unprocessed text pasted by the user.
 * @returns {AnalysisResult}
 */
export function analyze(rawText) {
  // Step 1 — Normalize input
  const { cleanText, inputType } = normalizeInput(rawText);

  // Step 2 — Run rule engine
  const { matches, matchedCategories, requestedInformation } =
    analyzeWithRules(cleanText);

  // Step 3 — Score risk level
  const riskLevel = calculateRiskLevel(matchedCategories);

  // Step 4 — Classify scam type
  const scamType =
    matchedCategories.length > 0
      ? classifyScamType(matchedCategories)
      : 'None identified';

  // Step 5 — Collect warning signs (flat list of all fired signals)
  const warningSigns = matches.flatMap((m) => m.signals);

  // Step 6 — Build explanation
  const explanation = buildExplanation(
    riskLevel,
    scamType,
    matchedCategories,
    inputType
  );

  // Step 7 — Build recommended actions
  const recommendedActions = buildRecommendedActions(riskLevel, matchedCategories);

  return {
    riskLevel,
    scamType,
    warningSigns,
    requestedInformation,
    explanation,
    recommendedActions,
  };
}
