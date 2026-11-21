/**
 * server/watsonxClient.js
 *
 * IBM watsonx.ai client for PrivacyShield.
 *
 * Responsibilities:
 *   1. Exchange the IAM API key for a short-lived Bearer token
 *   2. Build a structured prompt asking Granite to classify the message
 *   3. Call the watsonx.ai text generation REST API
 *   4. Parse the JSON response and map it to AnalysisResult shape
 *   5. Fall back gracefully on any error
 *
 * No npm dependencies — uses Node.js built-in `node:https` only.
 * Requires Node >= 18.
 *
 * Security: credentials are read from process.env only. Never logged or returned.
 */

import { request as httpsRequest } from 'node:https';

// ── IAM token cache ─────────────────────────────────────────────────────────
// Tokens are valid for 1 hour; we refresh 5 minutes before expiry.

let _tokenCache = null; // { accessToken, expiresAt }

/**
 * Exchange an IBM Cloud IAM API key for a Bearer token.
 * Caches the token and refreshes automatically before expiry.
 */
async function getIAMToken(apiKey) {
  const now = Date.now();
  if (_tokenCache && _tokenCache.expiresAt > now + 5 * 60 * 1000) {
    return _tokenCache.accessToken;
  }

  const body = `grant_type=urn%3Aibm%3Aparams%3Aoauth%3Agrant-type%3Aapikey&apikey=${encodeURIComponent(apiKey)}`;

  const raw = await httpsPost(
    'iam.cloud.ibm.com',
    '/identity/token',
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  );

  const parsed = JSON.parse(raw);
  if (!parsed.access_token) {
    throw new Error('IAM token response missing access_token');
  }

  // IBM tokens expire in 3600 seconds
  _tokenCache = {
    accessToken: parsed.access_token,
    expiresAt:   now + (parsed.expires_in || 3600) * 1000,
  };
  return _tokenCache.accessToken;
}

// ── Low-level HTTPS helper ──────────────────────────────────────────────────

function httpsPost(hostname, path, headers, body) {
  return new Promise((resolve, reject) => {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    const req = httpsRequest(
      {
        hostname,
        path,
        method: 'POST',
        headers: {
          ...headers,
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => resolve(raw));
      }
    );
    req.on('error', reject);
    req.setTimeout(15_000, () => {
      req.destroy(new Error('watsonx request timed out'));
    });
    req.write(payload);
    req.end();
  });
}

// ── Prompt builder ──────────────────────────────────────────────────────────

/**
 * Build the prompt sent to Granite.
 * We ask for a JSON object with exactly the six AnalysisResult fields.
 * Keeping the message text out of the JSON structure prevents prompt injection.
 */
function buildPrompt(messageText) {
  return `You are a scam detection assistant helping older adults stay safe. Analyze the following message and respond with ONLY a valid JSON object — no markdown, no explanation, no extra text.

The JSON must have exactly these six fields:
{
  "riskLevel": "high" | "medium" | "low" | "uncertain",
  "scamType": "string — name of scam type, or 'None identified'",
  "warningSigns": ["array of plain-English warning signs found, or empty array"],
  "requestedInformation": ["array of personal info types requested, or empty array"],
  "explanation": "one plain-English paragraph explaining the verdict for a non-technical adult",
  "recommendedActions": ["array of plain-English action steps"]
}

Risk level definitions:
- high: strong signs of a scam (impersonation + threat, or 3+ warning categories)
- medium: 2 warning categories matched
- low: 1 warning category matched
- uncertain: no clear warning signs found

Message to analyze:
---
${messageText}
---

Respond with ONLY the JSON object.`;
}

// ── Response parser ─────────────────────────────────────────────────────────

const VALID_RISK_LEVELS = new Set(['high', 'medium', 'low', 'uncertain']);

/**
 * Parse and validate the AI response text into an AnalysisResult.
 * Returns null if the response cannot be parsed or is missing required fields.
 */
function parseResponse(rawText) {
  // Extract JSON from the response — Granite sometimes wraps it in ```json fences
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  let parsed;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }

  // Validate required fields
  if (!VALID_RISK_LEVELS.has(parsed.riskLevel)) return null;
  if (typeof parsed.scamType !== 'string') return null;
  if (typeof parsed.explanation !== 'string') return null;

  return {
    riskLevel:            parsed.riskLevel,
    scamType:             String(parsed.scamType || 'None identified'),
    warningSigns:         Array.isArray(parsed.warningSigns) ? parsed.warningSigns.map(String) : [],
    requestedInformation: Array.isArray(parsed.requestedInformation) ? parsed.requestedInformation.map(String) : [],
    explanation:          String(parsed.explanation),
    recommendedActions:   Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions.map(String) : [],
  };
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Analyze a message using IBM watsonx.ai / Granite.
 *
 * @param {string} text        — The message text to analyze (already trimmed)
 * @param {object} credentials — { apiKey, projectId, url, modelId }
 * @returns {Promise<AnalysisResult|null>} — null means caller should use rule-based fallback
 */
export async function analyzeWithWatsonx(text, credentials) {
  const { apiKey, projectId, url, modelId } = credentials;

  if (!apiKey || !projectId || !url || !modelId) {
    return null; // not configured — caller falls back to rules
  }

  let token;
  try {
    token = await getIAMToken(apiKey);
  } catch {
    return null; // IAM unreachable or key invalid — caller falls back to rules
  }

  // Parse the base URL to get hostname and base path
  const baseUrl = new URL(url);
  const hostname = baseUrl.hostname;
  const apiPath  = '/ml/v1/text/generation?version=2023-05-29';

  const requestBody = {
    model_id:   modelId,
    project_id: projectId,
    input:      buildPrompt(text),
    parameters: {
      decoding_method: 'greedy',
      max_new_tokens:  600,
      stop_sequences:  [],
      temperature:     0,
    },
  };

  const raw = await httpsPost(
    hostname,
    apiPath,
    {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${token}`,
    },
    requestBody
  );

  const response = JSON.parse(raw);

  // watsonx wraps results in results[0].generated_text
  const generatedText = response?.results?.[0]?.generated_text;
  if (!generatedText) return null;

  return parseResponse(generatedText);
}

/**
 * Reset the IAM token cache. Used in tests.
 */
export function resetTokenCache() {
  _tokenCache = null;
}
