const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeScamMessage } = require('../extension/scam-analyzer');

test('detects multiple common scam warning signs', () => {
  const result = analyzeScamMessage('Act now or your bank account will be closed. Send a gift card immediately.');

  assert.equal(result.riskLevel, 'High');
  assert.ok(result.warningSigns.includes('Urgent pressure'));
  assert.ok(result.warningSigns.includes('Payment request'));
});

test('returns low risk when no starter warning signs are present', () => {
  const result = analyzeScamMessage('Hello, are we still meeting for lunch tomorrow?');

  assert.equal(result.riskLevel, 'Low');
  assert.deepEqual(result.warningSigns, []);
});
