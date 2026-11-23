/**
 * chunker.js — PrivacyShield backend
 *
 * Splits extracted paragraphs into bounded sections with stable IDs.
 *
 * Why chunking is needed
 * ─────────────────────
 * Long agreements can exceed a model's context window (input + output).
 * ibm/granite-3-8b-instruct supports 128 K tokens; however, the backend
 * limits each Granite request to a safe maximum to leave room for the
 * system prompt and structured output.  Anything beyond one chunk is
 * processed in additional bounded requests whose findings are merged.
 *
 * Section IDs
 * ───────────
 * Each section gets a stable ID of the form "s<index>p<startPara>-<endPara>"
 * (e.g. "s0p0-14").  The ID is included in every finding so the frontend
 * can always map a finding back to the source paragraphs.
 *
 * Limitations reported to the caller
 * ────────────────────────────────────
 * If the total text exceeds MAX_TOTAL_CHARS the function sets
 * `truncated: true` in the returned metadata and caps the sections at
 * MAX_TOTAL_CHARS of text.  The caller must surface this to the user.
 *
 * This module has no browser dependencies and is tested in Node.
 */

'use strict';

// ~3 500 tokens × ~4 chars/token ≈ 14 000 chars of agreement text per chunk.
// Leaves ample room for the system prompt (~800 tokens) and output (~1 200
// tokens) within the model's 128 K context window.
const CHARS_PER_SECTION = 14_000;

// Hard ceiling on total agreement text we will process.
// Agreements larger than this are truncated; the caller must tell the user.
const MAX_TOTAL_CHARS = 200_000;

/**
 * @typedef {Object} Section
 * @property {string}   id           - stable section identifier
 * @property {string}   text         - concatenated paragraph text for this section
 * @property {number}   startPara    - index of first paragraph in this section
 * @property {number}   endPara      - index of last paragraph in this section (inclusive)
 * @property {string[]} paragraphs   - individual paragraph texts
 */

/**
 * @typedef {Object} ChunkResult
 * @property {Section[]} sections
 * @property {boolean}   truncated  - true when input exceeded MAX_TOTAL_CHARS
 * @property {number}    totalChars - characters of text actually included
 */

/**
 * Split an array of paragraph strings into bounded sections.
 *
 * @param {string[]} paragraphs  - plain text paragraphs from the extractor
 * @returns {ChunkResult}
 */
function chunkParagraphs(paragraphs) {
  if (!Array.isArray(paragraphs) || paragraphs.length === 0) {
    return { sections: [], truncated: false, totalChars: 0 };
  }

  let totalChars = 0;
  let truncated = false;

  /** @type {Section[]} */
  const sections = [];

  let sectionIndex = 0;
  let currentParas = [];
  let currentChars = 0;
  let sectionStart = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const para = String(paragraphs[i]);

    // Hard ceiling check: stop adding more paragraphs if we hit MAX_TOTAL_CHARS.
    if (totalChars + para.length > MAX_TOTAL_CHARS) {
      truncated = true;
      break;
    }

    // If adding this paragraph would exceed the section budget, flush the
    // current section first.
    if (currentChars + para.length > CHARS_PER_SECTION && currentParas.length > 0) {
      sections.push(buildSection(sectionIndex, sectionStart, i - 1, currentParas));
      sectionIndex++;
      currentParas = [];
      currentChars = 0;
      sectionStart = i;
    }

    currentParas.push(para);
    currentChars += para.length;
    totalChars += para.length;
  }

  // Flush any remaining paragraphs.
  if (currentParas.length > 0) {
    sections.push(
      buildSection(sectionIndex, sectionStart, sectionStart + currentParas.length - 1, currentParas)
    );
  }

  return { sections, truncated, totalChars };
}

/**
 * @param {number}   idx
 * @param {number}   startPara
 * @param {number}   endPara
 * @param {string[]} paras
 * @returns {Section}
 */
function buildSection(idx, startPara, endPara, paras) {
  return {
    id: `s${idx}p${startPara}-${endPara}`,
    text: paras.join('\n'),
    startPara,
    endPara,
    paragraphs: paras,
  };
}

module.exports = { chunkParagraphs, CHARS_PER_SECTION, MAX_TOTAL_CHARS };
