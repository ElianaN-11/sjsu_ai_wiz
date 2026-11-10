/**
 * ruleEngine.js
 *
 * Runs a set of transparent, explainable rules against normalized (lowercased)
 * text and returns every category that matched, plus the individual signals
 * that triggered each match.
 *
 * Exported function:
 *   analyzeWithRules(cleanText) → RuleResult
 *
 * RuleResult shape:
 *   {
 *     matches: Array<{
 *       category: string,       // one of the 7 category IDs below
 *       label: string,          // human-readable category name
 *       signals: string[],      // specific phrases / patterns that triggered
 *       explanation: string,    // one-sentence plain-language description
 *     }>,
 *     matchedCategories: string[],   // deduplicated category IDs
 *     requestedInformation: string[] // personal data items the sender asked for
 *   }
 *
 * Rules are intentionally conservative — they flag only clear, unambiguous
 * language so false positives are kept low.
 *
 * No external dependencies. Runs entirely offline.
 */

// ── Rule definitions ───────────────────────────────────────────────────────
//
// Each rule entry:
//   category    — unique ID (matches the README category list)
//   label       — display name shown in results
//   explanation — plain-language description for the user
//   patterns    — array of RegExp tested against cleanText
//   signals     — parallel array of human-readable strings shown when matched
//
// A category is "matched" when at least ONE of its patterns fires.
// Every firing pattern adds its corresponding signal string to the output.

const RULES = [
  // ── Category 1: Bank or government impersonation ────────────────────────
  {
    category: 'impersonation',
    label: 'Bank or government impersonation',
    explanation:
      'The message claims to be from a bank, government agency, or well-known company. ' +
      'Scammers often impersonate trusted organizations to gain your trust.',
    patterns: [
      /\b(irs|internal revenue service)\b/,
      /\b(social security administration|ssa|social security)\b/,
      /\b(medicare|medicaid)\b/,
      /\b(fbi|federal bureau of investigation)\b/,
      /\b(dea|drug enforcement)\b/,
      /\b(u\.?s\.?\s+treasury|department of the treasury)\b/,
      /\b(u\.?s\.?\s+customs|border protection|cbp)\b/,
      /\b(bank of america|wells fargo|chase bank|citibank|us bank|capital one)\b/,
      /\b(paypal|venmo|zelle|cash\s*app)\b.*\b(account|verify|suspend)\b/,
      /\b(apple|microsoft|google|amazon)\b.*\b(support|security|alert|account)\b/,
      /\byour\s+(bank|financial institution)\b/,
      /\bwe\s+are\s+(calling|contacting)\s+(on\s+behalf\s+of|from)\b/,
    ],
    signals: [
      'Mentions IRS or Internal Revenue Service',
      'Mentions Social Security Administration',
      'Mentions Medicare or Medicaid',
      'Mentions FBI or federal law enforcement',
      'Mentions DEA or drug enforcement',
      'Mentions U.S. Treasury',
      'Mentions U.S. Customs or Border Protection',
      'Claims to be a major bank',
      'References PayPal, Venmo, Zelle, or Cash App account issues',
      'Claims to be Apple, Microsoft, Google, or Amazon support',
      'Claims to be from "your bank"',
      'Claims to be calling on behalf of an organization',
    ],
  },

  // ── Category 2: Urgent payment requests ────────────────────────────────
  {
    category: 'urgent_payment',
    label: 'Urgent payment request',
    explanation:
      'The message creates urgency around a payment. Scammers pressure victims ' +
      'to act immediately before they have time to think or verify the request.',
    patterns: [
      /\b(pay\s+immediately|pay\s+now|payment\s+required\s+immediately|pay\s+today)\b/,
      /\b(overdue|past\s+due|balance\s+due)\b.*\b(account|payment|bill)\b/,
      /\b(final\s+notice|last\s+notice|final\s+warning|last\s+chance)\b/,
      /\b(act\s+now|act\s+immediately|respond\s+immediately|act\s+fast)\b/,
      /\b(24\s*hours?|48\s*hours?|72\s*hours?)\b.*\b(pay|send|respond|call)\b/,
      /\byour\s+(account|subscription)\s+(will\s+be\s+)?terminated\b/,
      /\byour\s+(account|subscription)\s+(will\s+be\s+)?closed\b/,
      /\b(limited\s+time|time\s+sensitive|expires?\s+(today|soon|immediately))\b/,
      /\b(urgent|urgently)\b.*\b(payment|transfer|send)\b/,
    ],
    signals: [
      'Demands immediate payment',
      'Mentions overdue or past-due balance',
      'Uses phrases like "final notice" or "last warning"',
      'Tells you to act now or act immediately',
      'Gives a short time limit to pay or respond',
      'Threatens account termination',
      'Threatens account closure',
      'Creates urgency with "limited time" or "expires today"',
      'Urgent demand for payment or transfer',
    ],
  },

  // ── Category 3: Password or one-time passcode requests ─────────────────
  {
    category: 'credential_request',
    label: 'Password or one-time passcode request',
    explanation:
      'The message asks for your password, PIN, or a one-time passcode (OTP). ' +
      'Legitimate companies will never ask for these over email, text, or phone.',
    patterns: [
      /\b(enter|provide|confirm|share|send|give)\s+(your\s+)?(password|passcode|pin\b)/,
      /\b(one[- ]?time\s*(password|passcode|code)|otp)\b/,
      /\bverification\s+(code|pin)\b/,
      /\b(confirm|verify)\s+(your\s+)?(account|identity|login|credentials)\b/,
      /\bwe\s+(need|require)\s+(your\s+)?(login|credentials|password|pin)\b/,
      /\b(security\s+code|auth(entication)?\s+code)\b.*\b(send|give|share|enter|provide)\b/,
      /\bnever\s+share\s+(this\s+code|your\s+(otp|code|pin))\b/,  // attacker pre-empting suspicion
    ],
    signals: [
      'Asks you to enter or share your password or PIN',
      'Asks for a one-time passcode (OTP)',
      'Asks for a verification code',
      'Asks you to confirm or verify your account credentials',
      'Claims to need your login credentials',
      'Asks for a security or authentication code',
      'Includes the phrase "never share this code" (a known scam tactic)',
    ],
  },

  // ── Category 4: Suspicious links ───────────────────────────────────────
  {
    category: 'suspicious_links',
    label: 'Suspicious links',
    explanation:
      'The message contains links that may lead to fraudulent or harmful websites. ' +
      'Scammers use lookalike domain names, URL shorteners, or unusual domains to steal information.',
    patterns: [
      /\bbit\.ly\b/,
      /\btinyurl\.com\b/,
      /\bt\.co\b/,
      /\bgoo\.gl\b/,
      /\bshorten\b.*\burl\b/,
      /\b(click|tap)\s+(here|this\s+link|below|the\s+link)\b/,
      // IP address used as a domain
      /https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/,
      // lookalike bank/gov domains (hyphens or extra words)
      /\b(secure|verify|login|account|update)-[a-z0-9-]+\.(com|net|info|xyz|top|click|online)\b/,
      // unusual TLDs commonly used in phishing
      /\b[a-z0-9-]+\.(top|xyz|click|online|gq|tk|ml|cf|ga)\b/,
      /\bclick\s+(the\s+)?(secure\s+)?(link|button|here)\b/,
    ],
    signals: [
      'Contains a bit.ly shortened link',
      'Contains a tinyurl.com shortened link',
      'Contains a t.co shortened link',
      'Contains a goo.gl shortened link',
      'Mentions a shortened URL',
      'Tells you to click a link',
      'Contains a raw IP address used as a link',
      'Contains a lookalike or hyphenated domain name',
      'Contains a link with an unusual top-level domain (.top, .xyz, .click, etc.)',
      'Tells you to click a secure link or button',
    ],
  },

  // ── Category 5: Gift cards, cryptocurrency, wire transfers, remote access
  {
    category: 'unusual_payment',
    label: 'Gift-card, cryptocurrency, wire-transfer, or remote-access request',
    explanation:
      'The message asks for payment or access in an unusual form. Legitimate ' +
      'organizations never request gift cards, cryptocurrency, or wire transfers ' +
      'as payment, and government agencies never ask for remote access to your computer.',
    patterns: [
      /\b(gift\s*cards?|itunes\s*cards?|google\s*play\s*cards?|amazon\s*gift|steam\s*cards?)\b/,
      /\b(bitcoin|ethereum|crypto(currency)?|btc|eth|usdt|litecoin)\b/,
      /\b(wire\s*transfer|wire\s+the\s+money|bank\s+transfer|send\s+a\s+wire)\b/,
      /\b(western\s*union|moneygram|ria\s+money)\b/,
      /\b(remote\s*(access|desktop|control)|teamviewer|anydesk|logmein|ultraviewer)\b/,
      /\b(purchase|buy)\s+(gift\s*card|card|voucher)\b/,
      /\bsend\s+(me\s+)?(the\s+)?(code(s)?|card\s+number|pin\s+number)\b/,
      /\binstall\s+(this\s+)?(app|software|program)\b/,
    ],
    signals: [
      'Asks you to purchase or send a gift card',
      'Asks for payment in Bitcoin or another cryptocurrency',
      'Asks you to wire money',
      'Asks you to send money through Western Union or MoneyGram',
      'Asks for remote access to your computer (TeamViewer, AnyDesk, etc.)',
      'Tells you to purchase a gift card or voucher',
      'Asks you to send card numbers or PIN codes',
      'Asks you to install software',
    ],
  },

  // ── Category 6: Threats involving account closure, arrest, or legal action
  {
    category: 'threat',
    label: 'Threat of account closure, arrest, or legal action',
    explanation:
      'The message threatens serious consequences to frighten you into complying. ' +
      'Scammers use fear to prevent you from thinking clearly or consulting others.',
    patterns: [
      /\b(arrest|arrested|warrant\s+(for\s+your\s+arrest|has\s+been\s+issued))\b/,
      /\b(lawsuit|legal\s+action|legal\s+proceedings?|sue\s+you)\b/,
      /\b(criminal\s+charges?|criminal\s+investigation|federal\s+charges?)\b/,
      /\b(deport|deportation|immigration)\b.*\b(arrest|detain|remove)\b/,
      /\b(suspend|suspended|terminate|terminated)\s+(your\s+)?(account|service|social\s+security|benefits)\b/,
      /\b(freeze|frozen)\s+(your\s+)?(account|assets|funds)\b/,
      /\byour\s+.{0,30}(will\s+be\s+(frozen|locked)|has\s+been\s+(frozen|locked))\b/,
      /\byou\s+(will\s+be|are\s+being|could\s+be)\s+(arrested|detained|prosecuted)\b/,
      /\bfailure\s+to\s+(comply|respond|pay)\s+(will\s+result\s+in|may\s+lead\s+to)\b/,
      /\b(permanently\s+locked|permanently\s+(blocked|disabled|closed))\b/,
    ],
    signals: [
      'Threatens arrest or claims a warrant has been issued',
      'Threatens a lawsuit or legal proceedings',
      'Mentions criminal charges or a federal investigation',
      'Threatens deportation or immigration enforcement',
      'Threatens to suspend your account or benefits',
      'Threatens to freeze your account or assets',
      'Threatens to freeze or lock your account or device',
      'States you will be arrested or prosecuted',
      'States that failure to comply will result in consequences',
      'Threatens permanent lockout or disabling',
    ],
  },

  // ── Category 7: Unrealistic investment, loan, prize, or refund offers ──
  {
    category: 'too_good_to_be_true',
    label: 'Unrealistic investment, loan, prize, or refund offer',
    explanation:
      'The message promises an unexpected reward, unusually high return, easy loan, ' +
      'or refund you did not request. If an offer seems too good to be true, it usually is.',
    patterns: [
      /\b(you\s+(have\s+)?won|you\s+are\s+a\s+(winner|lucky\s+winner))\b/,
      /\b(congratulations?|congrats?)\b.*\b(won|selected|chosen|prize|winner)\b/,
      /\b(lottery|sweepstakes|raffle)\b.*\b(won|win|prize|claim)\b/,
      /\b(unclaimed|uncashed)\s+(funds?|money|prize|inheritance|refund)\b/,
      /\bguaranteed\s+(return|profit|income|investment)\b/,
      /\b\d{2,4}\s*%\s*(return|profit|roi)\b/,
      /\b(government|stimulus|covid)\s+(grant|check|payment|refund)\b.*\b(claim|apply|eligible)\b/,
      /\b(pre[- ]?approved|pre[- ]?qualified)\s+\S+(\s+\S+){0,3}\s+(personal\s+)?(loan|credit|mortgage)\b|\b(pre[- ]?approved|pre[- ]?qualified)\s+(personal\s+)?(loan|credit|mortgage)\b/,
      /\byou\s+(are\s+)?(eligible\s+for|owe|entitled\s+to)\s+(a\s+)?(refund|reimbursement|rebate)\b/,
      /\b(free\s+(money|cash|prize|gift))\b/,
      /\bclaim\s+(your\s+)?(prize|reward|refund|winnings|inheritance)\b/,
    ],
    signals: [
      'Claims you have won something',
      'Congratulates you on winning a prize',
      'References a lottery, sweepstakes, or raffle',
      'Mentions unclaimed funds or an inheritance',
      'Promises a guaranteed return on investment',
      'Promises an unusually high percentage return',
      'Promises a government grant or stimulus payment',
      'Offers a pre-approved loan or credit',
      'Claims you are owed a refund',
      'Offers free money, cash, or a gift',
      'Tells you to claim a prize or reward',
    ],
  },
];

// ── Personal information keywords ──────────────────────────────────────────
//
// When these phrases appear in matched rule text, they are surfaced as
// "requestedInformation" in the final result.

const INFO_PATTERNS = [
  { pattern: /\b(social\s+security\s+(number|no\.?|#)?|ssn)\b/, label: 'Social Security number' },
  { pattern: /\b(date\s+of\s+birth|d\.?o\.?b\.?|birth\s+date)\b/, label: 'Date of birth' },
  { pattern: /\b(full\s+name|legal\s+name)\b/, label: 'Full legal name' },
  { pattern: /\b(home\s+address|mailing\s+address|street\s+address)\b/, label: 'Home address' },
  { pattern: /\b(bank\s+account\s+(number|info)|routing\s+(number|no\.?))\b/, label: 'Bank account number' },
  { pattern: /\b(credit\s+card\s+(number|info|details)|card\s+number|cvv|cvc)\b/, label: 'Credit card number' },
  { pattern: /\b(password|pin\b|passcode)\b/, label: 'Password or PIN' },
  { pattern: /\b(one[- ]?time\s*(code|passcode|password)|otp|verification\s+code)\b/, label: 'One-time passcode (OTP)' },
  { pattern: /\b(medicare\s+(id|number)|insurance\s+(id|number|info))\b/, label: 'Medicare or insurance ID' },
  { pattern: /\b(driver'?s?\s+licen(s|c)e\s+(number|no\.?))\b/, label: "Driver's license number" },
  { pattern: /\b(passport\s+(number|no\.?))\b/, label: 'Passport number' },
  { pattern: /\bgift\s*(card)?\s*(number|code|pin)\b/, label: 'Gift card number or PIN' },
];

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Run all rules against cleaned, lowercased text.
 *
 * @param {string} cleanText - Lowercased, normalized text from inputNormalizer.
 * @returns {RuleResult}
 */
export function analyzeWithRules(cleanText) {
  const matches = [];
  const matchedCategories = [];

  for (const rule of RULES) {
    const firedSignals = [];

    rule.patterns.forEach((pattern, index) => {
      if (pattern.test(cleanText)) {
        firedSignals.push(rule.signals[index]);
      }
    });

    if (firedSignals.length > 0) {
      matches.push({
        category:    rule.category,
        label:       rule.label,
        signals:     firedSignals,
        explanation: rule.explanation,
      });
      matchedCategories.push(rule.category);
    }
  }

  // Extract personal information being requested
  const requestedInformation = INFO_PATTERNS
    .filter(({ pattern }) => pattern.test(cleanText))
    .map(({ label }) => label);

  return { matches, matchedCategories, requestedInformation };
}
