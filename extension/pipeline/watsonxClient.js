/**
 * extension/pipeline/watsonxClient.js
 *
 * Extension-side client that calls the PrivacyShield backend proxy
 * (server/index.js → POST /api/analyze) and returns an AnalysisResult.
 *
 * Used as a fallback when the rule-based analyzer returns 'low' or 'uncertain'.
 * The rule engine runs first (offline, instant). Only if confidence is low do
 * we call the proxy, which calls IBM watsonx.ai / Granite on the server side.
 *
 * Security:
 *   - No API keys here. The proxy holds all credentials.
 *   - Message text is sent to the proxy only (never to any third party directly).
 *   - The proxy URL is the only configuration needed here.
 *
 * Zero npm dependencies. ES module.
 */

// The proxy server URL. Adjust the port if you run the server on a different port.
// In production this would be a deployed URL.
const PROXY_URL = 'http://localhost:3000/api/analyze';

// Timeout in milliseconds before giving up on the AI call.
const TIMEOUT_MS = 12_000;

/**
 * Call the backend proxy to get an AI-powered AnalysisResult.
 *
 * @param {string} text — raw message text (already validated by the caller)
 * @returns {Promise<AnalysisResult|null>} — null means use the rule-based result
 */
export async function analyzeWithProxy(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(PROXY_URL, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ text }),
      signal:  controller.signal,
    });

    if (!res.ok) return null;

    const data = await res.json();

    // Only return AI result if the server actually ran AI analysis.
    // If aiEnabled is false the server returned a placeholder — ignore it,
    // the rule-based result the caller already has is more useful.
    if (!data?.meta?.aiEnabled) return null;

    // Validate the shape before returning
    if (typeof data.riskLevel !== 'string') return null;

    return {
      riskLevel:            data.riskLevel,
      scamType:             String(data.scamType || 'None identified'),
      warningSigns:         Array.isArray(data.warningSigns) ? data.warningSigns : [],
      requestedInformation: Array.isArray(data.requestedInformation) ? data.requestedInformation : [],
      explanation:          String(data.explanation || ''),
      recommendedActions:   Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
    };
  } catch {
    // Network error, timeout, server not running — return null, use rules
    return null;
  } finally {
    clearTimeout(timer);
  }
}
