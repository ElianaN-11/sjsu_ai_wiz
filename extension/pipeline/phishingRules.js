/**
 * extension/pipeline/phishingRules.js
 *
 * ES module version of phishing-scanner/scanner/rules.js (Josiah's work).
 * Logic is identical — only the export style changed (ES `export` instead of
 * `module.exports`) so it can be imported by content/main.js.
 *
 * Three pure functions — no DOM, no Chrome APIs, no side effects:
 *   checkKeywords(bodyText)   → Finding[]
 *   checkURLs(links)          → Finding[]
 *   checkSenderDomain(text)   → Finding[]
 *
 * Finding shape:
 *   { ruleCategory: 'keyword'|'url'|'sender', severity: 'high'|'medium'|'low',
 *     description: string, evidence: string }
 */

// ---------------------------------------------------------------------------
// Section 1 — checkKeywords
// ---------------------------------------------------------------------------

const HIGH_KEYWORDS = [
  'verify your account',
  'confirm your password',
  'enter your credentials',
  'update your payment',
  'your account has been suspended',
  'your account will be closed',
  'unusual sign-in activity',
  'unauthorized access',
  'verify your identity',
  'billing information required',
];

const MEDIUM_KEYWORDS = [
  'urgent action required',
  'immediate action required',
  'click here to avoid',
  'act now',
  'limited time offer',
  'you have been selected',
  'congratulations you',
  'congratulations!',
  'dear valued customer',
  'final notice',
  'last warning',
];

export function checkKeywords(bodyText) {
  const text = String(bodyText || '').toLowerCase();
  const findings = [];

  for (const phrase of HIGH_KEYWORDS) {
    if (text.includes(phrase)) {
      findings.push({
        ruleCategory: 'keyword',
        severity: 'high',
        description: `High-risk credential/account phrase detected: "${phrase}"`,
        evidence: phrase,
      });
    }
  }

  for (const phrase of MEDIUM_KEYWORDS) {
    if (text.includes(phrase)) {
      findings.push({
        ruleCategory: 'keyword',
        severity: 'medium',
        description: `Urgency/social-engineering phrase detected: "${phrase}"`,
        evidence: phrase,
      });
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Section 2 — checkURLs
// ---------------------------------------------------------------------------

const IP_URL_REGEX = /https?:\/\/\d+\.\d+\.\d+\.\d+/;
const DISPLAY_DOMAIN_REGEX = /[\w-]+\.[a-z]{2,}/i;

export function checkURLs(links) {
  const findings = [];

  for (const link of links) {
    const { displayText, href } = link;

    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      continue;
    }

    const hrefHostname = parsed.hostname.toLowerCase();

    // Check 1 — display-text domain mismatch
    const displayDomainMatch = displayText.match(DISPLAY_DOMAIN_REGEX);
    if (displayDomainMatch) {
      const displayedDomain = displayDomainMatch[0].toLowerCase();
      if (!hrefHostname.endsWith(displayedDomain) && displayedDomain !== hrefHostname) {
        findings.push({
          ruleCategory: 'url',
          severity: 'high',
          description:
            `Link displays "${displayedDomain}" but actually points to "${hrefHostname}". ` +
            'This is a classic phishing technique — the visible text is designed to mislead you.',
          evidence: href,
        });
      }
    }

    // Check 2 — plain HTTP on a cross-origin link
    if (parsed.protocol === 'http:') {
      // window may not exist in Node test context — guard it
      const currentHost = (typeof window !== 'undefined'
        ? window.location.hostname
        : ''
      ).toLowerCase();
      if (currentHost && !hrefHostname.endsWith(currentHost) && hrefHostname !== currentHost) {
        findings.push({
          ruleCategory: 'url',
          severity: 'medium',
          description:
            'Link uses plain HTTP (not HTTPS) and points to an external domain. ' +
            'Any data submitted to this destination is sent unencrypted.',
          evidence: href,
        });
      }
    }

    // Check 3 — IP address in href
    if (IP_URL_REGEX.test(href)) {
      findings.push({
        ruleCategory: 'url',
        severity: 'high',
        description:
          'Link points to a raw IP address instead of a domain name. ' +
          'Legitimate sites almost never do this.',
        evidence: href,
      });
    }

    // Check 4 — excessive subdomains
    const labels = hrefHostname.split('.');
    if (labels.length > 5) {
      findings.push({
        ruleCategory: 'url',
        severity: 'medium',
        description:
          `URL hostname "${hrefHostname}" has ${labels.length} dot-separated labels, ` +
          'which is unusually deep and is sometimes used to disguise the real domain.',
        evidence: href,
      });
    }
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Section 3 — checkSenderDomain
// ---------------------------------------------------------------------------

const KNOWN_GOOD_DOMAINS = new Set([
  'gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com',
  'paypal.com', 'amazon.com', 'apple.com', 'microsoft.com',
  'google.com', 'facebook.com', 'instagram.com', 'netflix.com',
  'bankofamerica.com', 'chase.com', 'wellsfargo.com',
]);

const KNOWN_BRAND_NAMES = new Set([
  'paypal', 'amazon', 'apple', 'microsoft', 'google', 'facebook',
  'instagram', 'netflix', 'bankofamerica', 'chase', 'wellsfargo',
  'gmail', 'outlook', 'yahoo', 'ubereats', 'uber', 'ebay',
  'twitter', 'linkedin', 'dropbox', 'adobe',
]);

function normaliseDomain(domain) {
  return domain
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w');
}

const EMAIL_REGEX = /[\w.+-]+@([\w-]+\.[\w.-]+)/g;

export function checkSenderDomain(senderText) {
  const findings = [];
  const text = String(senderText || '');

  EMAIL_REGEX.lastIndex = 0;

  let match;
  while ((match = EMAIL_REGEX.exec(text)) !== null) {
    const originalDomain = match[1].toLowerCase();
    const normalisedDomain = normaliseDomain(originalDomain);

    if (KNOWN_GOOD_DOMAINS.has(originalDomain)) continue;

    if (KNOWN_GOOD_DOMAINS.has(normalisedDomain)) {
      findings.push({
        ruleCategory: 'sender',
        severity: 'high',
        description:
          `"${originalDomain}" is a lookalike of the legitimate domain "${normalisedDomain}". ` +
          'Attackers substitute visually similar characters (e.g. 0→o, 1→l) to trick you ' +
          'into trusting the sender.',
        evidence: match[0],
      });
      continue;
    }

    // Brand-in-subdomain check
    const labels = originalDomain.split('.');
    if (labels.length > 2) {
      const registrableDomain = labels.slice(-2).join('.');
      if (!KNOWN_GOOD_DOMAINS.has(registrableDomain)) {
        const subdomainLabels = labels.slice(0, -2);
        const matchedBrand = subdomainLabels.find((l) => KNOWN_BRAND_NAMES.has(l));
        if (matchedBrand) {
          findings.push({
            ruleCategory: 'sender',
            severity: 'high',
            description:
              `The sender domain "${originalDomain}" uses "${matchedBrand}" as a subdomain ` +
              `label to impersonate that brand, but the actual sending domain is ` +
              `"${registrableDomain}". This is a common spoofing technique.`,
            evidence: match[0],
          });
        }
      }
    }
  }

  return findings;
}
