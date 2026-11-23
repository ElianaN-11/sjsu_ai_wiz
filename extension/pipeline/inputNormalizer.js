/**
 * inputNormalizer.js
 *
 * Cleans raw user-pasted text and infers what kind of communication it is.
 *
 * Exported function:
 *   normalizeInput(rawText) → { cleanText, originalText, inputType }
 *
 * inputType values: 'email' | 'sms' | 'voicemail' | 'chat' | 'unknown'
 *
 * No external dependencies. Runs entirely offline.
 */

// ── HTML entity map ────────────────────────────────────────────────────────
const HTML_ENTITIES = {
  '&amp;':  '&',
  '&lt;':   '<',
  '&gt;':   '>',
  '&quot;': '"',
  '&#39;':  "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&#160;': ' ',
};

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Strip HTML tags from a string.
 * Handles self-closing tags, attributes with quotes, and nested brackets.
 * Does not parse a DOM — pure regex is sufficient for pasted content.
 */
function stripHtmlTags(text) {
  return text.replace(/<[^>]*>/g, ' ');
}

/**
 * Decode common HTML entities found in copy-pasted content.
 */
function decodeHtmlEntities(text) {
  return text.replace(
    /&(?:amp|lt|gt|quot|#39|apos|nbsp|#160);/gi,
    (match) => HTML_ENTITIES[match.toLowerCase()] ?? match
  );
}

/**
 * Collapse runs of whitespace (spaces, tabs) into a single space.
 * Preserve paragraph breaks (double newlines) as a single blank line.
 */
function normalizeWhitespace(text) {
  return text
    .replace(/\r\n/g, '\n')          // normalize Windows line endings
    .replace(/\r/g, '\n')            // normalize old Mac line endings
    .replace(/[ \t]+/g, ' ')         // collapse horizontal whitespace
    .replace(/\n{3,}/g, '\n\n')      // collapse 3+ newlines → 2
    .trim();
}

// ── Input-type heuristics ──────────────────────────────────────────────────
//
// Order matters: more specific checks first.

const INPUT_TYPE_PATTERNS = [
  {
    type: 'voicemail',
    patterns: [
      /^(voicemail|transcript|voicemail\s+transcript)\b/i,
      /\bvoicemail\s+from\b/i,
      /\btranscript\s*:/i,
      /\b(caller|called\s+at|left\s+a\s+(voice\s*)?message)\b/i,
    ],
  },
  {
    type: 'email',
    patterns: [
      /^from\s*:/im,
      /^to\s*:/im,
      /^subject\s*:/im,
      /^date\s*:/im,
      /^reply-to\s*:/im,
    ],
  },
  {
    type: 'sms',
    patterns: [
      /^(sms|text\s+message|txt)\b/i,
      /\b(reply\s+stop\s+to\s+cancel|msg\s*&\s*data\s+rates|standard\s+messaging\s+rates)\b/i,
    ],
  },
  {
    type: 'chat',
    patterns: [
      /^(chat|message|dm|direct\s+message)\b/i,
      // chat often has short timestamp-prefixed lines
      /^\[\d{1,2}:\d{2}/m,
    ],
  },
];

/**
 * Infer the communication type from the (already-normalized) text.
 * Returns the first matched type or 'unknown'.
 */
function inferInputType(cleanText) {
  for (const { type, patterns } of INPUT_TYPE_PATTERNS) {
    if (patterns.some((re) => re.test(cleanText))) {
      return type;
    }
  }
  return 'unknown';
}

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Normalize raw user input.
 *
 * @param {string} rawText - The text pasted by the user, completely unprocessed.
 * @returns {{ cleanText: string, originalText: string, inputType: string }}
 *
 *   cleanText    — cleaned, entity-decoded, whitespace-collapsed plain text
 *                  (lowercased — use for rule matching)
 *   originalText — the trimmed original, preserving original case
 *                  (use for display)
 *   inputType    — 'email' | 'sms' | 'voicemail' | 'chat' | 'unknown'
 */
export function normalizeInput(rawText) {
  if (typeof rawText !== 'string') {
    return { cleanText: '', originalText: '', inputType: 'unknown' };
  }

  const originalText = rawText.trim();

  const cleanText = normalizeWhitespace(
    decodeHtmlEntities(
      stripHtmlTags(originalText)
    )
  ).toLowerCase();

  const inputType = inferInputType(cleanText);

  return { cleanText, originalText, inputType };
}
