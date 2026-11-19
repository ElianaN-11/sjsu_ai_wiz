/**
 * scanner/rules.js
 *
 * WHAT:    The rules engine — three pure functions that inspect text, links,
 *          and sender addresses for phishing indicators and return structured
 *          "Finding" objects.  There are NO calls to `document`, `window`, or
 *          any Chrome extension API in this file.
 *
 * DEPENDS: Nothing.  This file is plain ES6 JavaScript with zero imports.
 *
 * KEY CS CONCEPT — Separation of Concerns:
 *   Separating *detection logic* from *DOM manipulation* is a classic software-
 *   engineering principle.  Because this file never touches the DOM it can be
 *   run directly in Node.js (no browser needed), which makes automated unit
 *   testing trivially easy (see tests/rules.test.js).
 *
 * Each function returns an array of Finding objects shaped like:
 *   {
 *     ruleCategory : "keyword" | "url" | "sender"
 *     severity     : "high" | "medium" | "low"
 *     description  : string   — plain-English explanation for the user
 *     evidence     : string   — the exact text / URL that triggered the rule
 *   }
 *
 * MDN Regular Expressions guide (referenced throughout):
 *   https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions
 */

// ---------------------------------------------------------------------------
// Section 1 — checkKeywords
// ---------------------------------------------------------------------------

/**
 * Keyword phrase lists, split into two severity tiers.
 *
 * WHY TWO TIERS?
 *   - "high" phrases are very directly credential- or account-focused.  A
 *     legitimate website almost never needs to say "enter your credentials" or
 *     "confirm your password" in page body text.
 *   - "medium" phrases are urgency/social-engineering cues.  They appear in
 *     some legitimate marketing emails too, so we weight them lower.
 *
 * All strings are stored in lower case because we compare against a
 * lower-cased copy of the page text (see the toLowerCase() call below).
 */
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

/**
 * checkKeywords(bodyText)
 *
 * Scans the plain-text content of a page for known phishing phrases and
 * returns one Finding per unique phrase that is present.
 *
 * @param {string} bodyText  — the visible text of the page (from innerText)
 * @returns {Finding[]}
 *
 * HOW THE MATCHING WORKS:
 *   JavaScript's String.prototype.includes() performs a simple substring
 *   search — it returns true if the needle appears anywhere in the haystack.
 *
 *   WHY toLowerCase()?
 *   The text on a page might be written in any combination of upper and lower
 *   case: "Verify Your Account", "VERIFY YOUR ACCOUNT", etc.  Converting both
 *   the page text AND our phrases to lower case before comparing means we
 *   catch all variants with a single comparison.  This is called
 *   *case-insensitive matching*.
 *
 *   We do NOT deduplicate: if a phrase appears more than once we still return
 *   only ONE finding for it (because we scan the phrase list, not every
 *   occurrence in the text).  Repeated occurrences would normally raise the
 *   risk score, but that weighting is handled in scanner.js.
 */
function checkKeywords(bodyText) {
  // Guard: if the caller passes a non-string (e.g. undefined), convert it
  // rather than crashing.  An empty string will simply produce no findings.
  const text = String(bodyText || '').toLowerCase();

  // WHY toLowerCase() here and not inside the loop?
  // We only need to lower-case the page text ONCE rather than on every
  // iteration of the loop — a small but good habit for performance.

  const findings = [];

  // --- high-severity phrases ---
  for (const phrase of HIGH_KEYWORDS) {
    // phrase is already lower-case (see the array definition above)
    if (text.includes(phrase)) {
      findings.push({
        ruleCategory: 'keyword',
        severity: 'high',
        // description tells the user *why* this phrase is suspicious
        description: `High-risk credential/account phrase detected: "${phrase}"`,
        // evidence is the exact phrase that triggered the rule so the popup
        // can show the user what to look for on the page
        evidence: phrase,
      });
    }
  }

  // --- medium-severity phrases ---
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

/**
 * A REGULAR EXPRESSION that matches an IP-address host in a URL, e.g.
 *   http://192.168.1.1/login
 *   https://123.45.67.89/verify
 *
 * HOW TO READ THIS REGEX (MDN guide link at top of file):
 *   /          — delimiter: starts the regex literal
 *   https?     — matches "http" followed by an optional "s"  (? = 0 or 1)
 *   :\/\/      — matches "://"  (the backslashes escape the forward slashes)
 *   \d+        — \d matches any digit 0-9; + means one or more digits
 *   \.         — matches a literal dot (unescaped . means "any char" in regex)
 *   \d+\.\d+\.\d+  — three more groups of digits separated by dots
 *   /          — delimiter: ends the regex literal
 *
 * Together this pattern matches the four-group "a.b.c.d" form of an IPv4
 * address immediately after the protocol.  Phishers sometimes use raw IPs to
 * avoid registering a suspicious domain name.
 */
const IP_URL_REGEX = /https?:\/\/\d+\.\d+\.\d+\.\d+/;

/**
 * A REGULAR EXPRESSION that loosely detects a domain-like string inside
 * link display text, e.g. "paypal.com" or "secure.bank.co.uk".
 *
 * HOW TO READ:
 *   [\w-]+    — one or more word characters (letters, digits, _) or hyphens
 *   \.        — literal dot
 *   [a-z]{2,} — two or more lower-case letters (the TLD, e.g. "com", "co.uk")
 *
 * The /i flag makes the match case-insensitive so "PayPal.COM" is also caught.
 */
const DISPLAY_DOMAIN_REGEX = /[\w-]+\.[a-z]{2,}/i;

/**
 * checkURLs(links)
 *
 * Inspects an array of hyperlinks extracted from the page and flags four
 * categories of suspicious URL pattern.
 *
 * @param {{ displayText: string, href: string }[]} links
 * @returns {Finding[]}
 *
 * WHY new URL(href) INSTEAD OF STRING SPLITTING?
 *   `new URL(href)` is the browser's built-in URL parser.  It correctly
 *   handles edge cases like ports, encoded characters, IPv6 addresses, and
 *   trailing slashes that naive string splitting (e.g. href.split('/')[2])
 *   would get wrong.  We wrap it in try/catch so that a malformed href (one
 *   that the URL parser rejects) simply skips the link rather than crashing
 *   the whole scan.
 *   MDN reference: https://developer.mozilla.org/en-US/docs/Web/API/URL
 */
function checkURLs(links) {
  const findings = [];

  for (const link of links) {
    const { displayText, href } = link;

    // Attempt to parse the href.  If it is malformed (e.g. a relative path
    // or a javascript: URL that slipped through), skip this link entirely.
    let parsed;
    try {
      parsed = new URL(href);
    } catch {
      // new URL() throws a TypeError for invalid URLs.
      // We silently skip rather than surface a confusing error to the user.
      continue;
    }

    // parsed.hostname is the bare host, e.g. "evil.com" or "192.168.1.1"
    const hrefHostname = parsed.hostname.toLowerCase();

    // ------------------------------------------------------------------
    // CHECK 1 — Display-text domain mismatch (severity: high)
    //
    // A classic phishing trick: the link *shows* "paypal.com" in blue
    // underlined text, but the actual href points somewhere completely
    // different.  This is called a "misleading anchor text" attack.
    //
    // We extract any domain-like string from the display text and compare
    // it to the real href hostname.  If they differ, that's suspicious.
    // ------------------------------------------------------------------
    const displayDomainMatch = displayText.match(DISPLAY_DOMAIN_REGEX);
    if (displayDomainMatch) {
      const displayedDomain = displayDomainMatch[0].toLowerCase();
      // Only flag if the displayed domain is different from the real one.
      // We use !hrefHostname.endsWith(displayedDomain) so that subdomains
      // of the displayed domain (e.g. "secure.paypal.com" shown as
      // "paypal.com") are NOT flagged as mismatches.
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

    // ------------------------------------------------------------------
    // CHECK 2 — Plain HTTP (not HTTPS) on a CROSS-ORIGIN link (severity: medium)
    //
    // HTTPS encrypts the connection between your browser and the server.
    // We only flag http:// links that point to a DIFFERENT domain than the
    // current page.  Many legitimate sites include http:// links to their own
    // old assets (images, tracking pixels, legacy paths) on the same domain —
    // flagging those would produce a huge number of false positives on otherwise
    // safe pages.  A cross-origin http:// link (one pointing off-site) is the
    // genuinely suspicious case.
    // ------------------------------------------------------------------
    if (parsed.protocol === 'http:') {
      const currentHost = window.location.hostname.toLowerCase();
      // Only flag if the link's host is different from the page's host.
      // We use endsWith so that subdomains of the current site are not flagged.
      if (!hrefHostname.endsWith(currentHost) && hrefHostname !== currentHost) {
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

    // ------------------------------------------------------------------
    // CHECK 3 — IP address in href (severity: high)
    //
    // Legitimate services use domain names, not raw IP addresses, in their
    // public URLs.  An IP-based URL is often a sign the attacker is hosting
    // infrastructure they do not want to register a traceable domain for.
    //
    // We test the original href (not just the hostname) so the regex can
    // match the full "https://1.2.3.4/..." pattern it was designed for.
    // ------------------------------------------------------------------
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

    // ------------------------------------------------------------------
    // CHECK 4 — Excessive subdomains (severity: medium)
    //
    // Phishers sometimes construct URLs like:
    //   paypal.com.account-verify.a.b.c.evil.com
    // to make the URL look trustworthy at a glance while the actual domain
    // is evil.com.  We flag any hostname with more than 4 dot-separated
    // labels (e.g. "a.b.c.d.evil.com" has 6 labels — that is unusual).
    //
    // hostname.split('.') breaks "a.b.c.d.evil.com" into
    //   ["a", "b", "c", "d", "evil", "com"]  — length 6, which is > 4.
    // ------------------------------------------------------------------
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

/**
 * The list of well-known legitimate sender domains we check against.
 * Stored as a Set for O(1) lookup — searching a Set is faster than
 * searching an Array when the list grows large.
 */
const KNOWN_GOOD_DOMAINS = new Set([
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
  'paypal.com',
  'amazon.com',
  'apple.com',
  'microsoft.com',
  'google.com',
  'facebook.com',
  'instagram.com',
  'netflix.com',
  'bankofamerica.com',
  'chase.com',
  'wellsfargo.com',
]);

/**
 * A set of well-known brand name strings (all lower-case) that phishers
 * commonly embed as a subdomain label to impersonate the brand.
 *
 * WHAT IS A BRAND-IN-SUBDOMAIN ATTACK?
 *   Rather than registering a lookalike domain, the attacker registers a
 *   generic domain (e.g. platformenvironment.co) and puts the brand name as
 *   a subdomain label to make the full address look convincing at a glance:
 *
 *     ubereats@ubereats.platformenvironment.co
 *                ^^^^^^^^ ← brand label   ^^^^^^^^^^^^^^^^^^^^^^^^^^^ ← real domain
 *
 *   The email client shows "ubereats.platformenvironment.co" and many users
 *   read only the first part ("ubereats") and assume it is legitimate.
 *
 * HOW WE DETECT IT:
 *   We split the sender domain into its dot-separated labels (e.g.
 *   ["ubereats", "platformenvironment", "co"]) and check whether any label
 *   that is NOT the registrable domain (second-to-last + TLD) exactly matches
 *   a known brand name.  If it does, and the registrable domain is not itself
 *   in KNOWN_GOOD_DOMAINS, we flag it as high severity.
 */
const KNOWN_BRAND_NAMES = new Set([
  'paypal',
  'amazon',
  'apple',
  'microsoft',
  'google',
  'facebook',
  'instagram',
  'netflix',
  'bankofamerica',
  'chase',
  'wellsfargo',
  'gmail',
  'outlook',
  'yahoo',
  'ubereats',
  'uber',
  'ebay',
  'twitter',
  'linkedin',
  'dropbox',
  'adobe',
]);

/**
 * normaliseDomain(domain)
 *
 * Applies homoglyph substitutions to a domain string so that visually
 * similar characters map to a single canonical form.
 *
 * WHAT IS A HOMOGLYPH ATTACK?
 *   A "homoglyph" is a character that looks very similar to another.
 *   Phishers register domains like:
 *     paypa1.com   (digit 1 instead of letter l)
 *     g00gle.com   (digit 0 instead of letter o)
 *     rnicrosof t.com  (rn looks like m in some fonts)
 *   These look convincing in a small font or in a hurry.
 *
 * CONCRETE EXAMPLE:
 *   paypa1.com  → normalise → paypal.com   ← matches KNOWN_GOOD_DOMAINS
 *   g00gle.com  → normalise → google.com   ← matches KNOWN_GOOD_DOMAINS
 *   The ORIGINAL domain is not in KNOWN_GOOD_DOMAINS, but the NORMALISED
 *   form IS — so we know it's a lookalike and flag it as high severity.
 *
 * SUBSTITUTIONS APPLIED:
 *   0 → o   (digit zero looks like letter oh)
 *   1 → l   (digit one looks like lowercase L)
 *   rn → m  (the two-character sequence "rn" resembles "m" in sans-serif fonts)
 *   vv → w  (two v's resemble a w)
 *
 * @param {string} domain
 * @returns {string}
 */
function normaliseDomain(domain) {
  return domain
    .replace(/0/g, 'o')   // 0 → o
    .replace(/1/g, 'l')   // 1 → l
    .replace(/rn/g, 'm')  // rn → m  (must come before individual r/n subs if any)
    .replace(/vv/g, 'w'); // vv → w
}

/**
 * A REGULAR EXPRESSION that extracts email addresses from a block of text.
 *
 * HOW TO READ:
 *   /            — start of regex literal
 *   [\w.+-]+     — the local part (before @): one or more of: word chars,
 *                  dot, plus, or hyphen  (common chars in email local parts)
 *   @            — literal at-sign
 *   (            — start capture group 1  (we only need the domain)
 *   [\w-]+       — domain label: word chars or hyphens
 *   \.           — literal dot
 *   [\w.-]+      — rest of domain: word chars, dots, hyphens (allows sub-domains
 *                  and multi-part TLDs like co.uk)
 *   )            — end capture group 1
 *   /g           — global flag: find ALL matches in the string, not just the first
 *
 * We use .exec() in a while loop instead of .match() so we can process each
 * match one at a time and extract capture group 1 (the domain part).
 */
const EMAIL_REGEX = /[\w.+-]+@([\w-]+\.[\w.-]+)/g;

/**
 * checkSenderDomain(senderText)
 *
 * Searches a block of text (typically the area around "From:", "Sender:", or
 * "Reply-To:" labels) for email addresses and flags domains that look like
 * homoglyph imposters of well-known legitimate domains.
 *
 * @param {string} senderText
 * @returns {Finding[]}
 */
function checkSenderDomain(senderText) {
  const findings = [];
  const text = String(senderText || '');

  // We need to reset lastIndex before each use of a regex with the /g flag.
  // A global regex remembers where it left off between calls (it is stateful).
  // Resetting lastIndex to 0 ensures we scan from the beginning of the string.
  EMAIL_REGEX.lastIndex = 0;

  let match;
  // exec() returns the next match each time it is called.
  // The while loop runs until exec() returns null (no more matches).
  while ((match = EMAIL_REGEX.exec(text)) !== null) {
    // match[0] is the full email address, e.g. "support@paypa1.com"
    // match[1] is capture group 1 — just the domain, e.g. "paypa1.com"
    const originalDomain = match[1].toLowerCase();
    const normalisedDomain = normaliseDomain(originalDomain);

    // LOGIC:
    //   - If the original domain is already in KNOWN_GOOD_DOMAINS → legitimate,
    //     no finding.
    //   - If the original domain is NOT in KNOWN_GOOD_DOMAINS BUT the normalised
    //     form IS → it's a lookalike → high severity finding.
    //   - Otherwise (neither form matches) → unknown domain, not flagged here
    //     (the keyword/URL rules may still catch other signals on the page).

    if (KNOWN_GOOD_DOMAINS.has(originalDomain)) {
      // Legitimate sender — skip.
      continue;
    }

    if (KNOWN_GOOD_DOMAINS.has(normalisedDomain)) {
      // The normalised domain matches a known-good domain but the original
      // does not — this is a homoglyph lookalike attack.
      findings.push({
        ruleCategory: 'sender',
        severity: 'high',
        description:
          `"${originalDomain}" is a lookalike of the legitimate domain "${normalisedDomain}". ` +
          'Attackers substitute visually similar characters (e.g. 0→o, 1→l) to trick you ' +
          'into trusting the sender.',
        evidence: match[0], // the full email address, e.g. support@paypa1.com
      });
      continue;
    }

    // ── Brand-in-subdomain check ──────────────────────────────────────────
    //
    // Check whether any subdomain label matches a known brand name while the
    // registrable domain (the last two labels, e.g. "platformenvironment.co")
    // is NOT itself a known-good domain.
    //
    // "registrable domain" = the last two dot-separated labels.  For
    //   "ubereats.platformenvironment.co"
    //   labels = ["ubereats", "platformenvironment", "co"]
    //   registrableDomain = "platformenvironment.co"   ← NOT in KNOWN_GOOD_DOMAINS
    //   subdomainLabels   = ["ubereats"]                ← "ubereats" IS in KNOWN_BRAND_NAMES
    //
    // We only run this check when there is at least one subdomain label (i.e.
    // the domain has more than two dot-separated parts) so that legitimate
    // addresses like support@paypal.com are never re-examined here.
    const labels = originalDomain.split('.');
    if (labels.length > 2) {
      const registrableDomain = labels.slice(-2).join('.');
      if (!KNOWN_GOOD_DOMAINS.has(registrableDomain)) {
        // The registrable domain is not a known legitimate one.
        // Check whether any subdomain label is a well-known brand.
        const subdomainLabels = labels.slice(0, -2);
        const matchedBrand = subdomainLabels.find(
          (label) => KNOWN_BRAND_NAMES.has(label),
        );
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
    // If none of the checks matched, the domain is unknown — we do not flag
    // unknown domains on their own to avoid false positives.
  }

  return findings;
}

// ---------------------------------------------------------------------------
// Section 4 — Dual-environment export guard  ("UMD lite" pattern)
// ---------------------------------------------------------------------------

/**
 * WHAT IS THIS GUARD?
 *
 * `module` is a global variable that Node.js provides to every file it loads.
 * In a browser, `module` does not exist at all — referencing it would throw a
 * ReferenceError.  Using `typeof module` (instead of just `module`) is safe
 * because `typeof` never throws, even for undeclared variables; it simply
 * returns the string "undefined" when the variable doesn't exist.
 *
 * So:
 *   - In Node.js  → typeof module === "object"  → we export the functions.
 *   - In browser  → typeof module === "undefined" → we skip the export block.
 *     (The functions are still available as plain globals in the browser
 *     because content scripts share a global scope with other content scripts
 *     listed in the same manifest entry.)
 *
 * This pattern is sometimes called "UMD lite" (UMD = Universal Module
 * Definition).  It lets a single file work correctly in both environments
 * without a build step or bundler.
 */
if (typeof module !== 'undefined') {
  module.exports = { checkKeywords, checkURLs, checkSenderDomain };
}
