// Plain-language labels and colors for each risk level.
// Color is never the only signal: every verdict also has a symbol and a sentence.
export const VERDICTS = {
  high: {
    symbol: '!',
    label: 'Danger: this looks like a scam',
    advice: 'Do not reply, click any link, or send money or information.',
    fg: '#7A1410', bg: '#FDECEA', border: '#B3261E',
  },
  medium: {
    symbol: '!',
    label: 'Be careful: this message has warning signs',
    advice: 'Check with someone you trust before you do anything it asks.',
    fg: '#5C3700', bg: '#FFF3D6', border: '#B26A00',
  },
  low: {
    symbol: '✓',
    label: 'No warning signs found',
    advice: 'Stay careful with any message that asks for money or passwords.',
    fg: '#12421F', bg: '#E6F4EA', border: '#1E6B34',
  },
  uncertain: {
    symbol: '?',
    label: 'We could not be sure about this message',
    advice: 'If it asks for money or personal details, check with someone you trust first.',
    fg: '#1B2F52', bg: '#E8EEF7', border: '#3A5A8C',
  },
};

export function verdictFor(level) {
  return VERDICTS[level] || VERDICTS.uncertain;
}
