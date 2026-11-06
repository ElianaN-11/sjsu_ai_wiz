const SCAM_WARNING_SIGNS = [
  { label: 'Urgent pressure', pattern: /urgent|immediately|act now|final warning/i },
  { label: 'Sensitive information request', pattern: /password|one[- ]time code|verification code|social security/i },
  { label: 'Payment request', pattern: /gift card|wire transfer|cryptocurrency|bitcoin|send money/i },
  { label: 'Threat or impersonation', pattern: /arrest|account.{0,20}closed|police|government|bank/i }
];

function analyzeScamMessage(message) {
  const text = String(message || '').trim();
  const warningSigns = SCAM_WARNING_SIGNS
    .filter(({ pattern }) => pattern.test(text))
    .map(({ label }) => label);

  const riskLevel = warningSigns.length >= 2 ? 'High' : warningSigns.length === 1 ? 'Medium' : 'Low';
  return {
    riskLevel,
    warningSigns,
    summary: text ? 'This is a starter heuristic, not a definitive scam determination.' : 'Enter a message to begin.'
  };
}

if (typeof module !== 'undefined') {
  module.exports = { analyzeScamMessage, SCAM_WARNING_SIGNS };
}
