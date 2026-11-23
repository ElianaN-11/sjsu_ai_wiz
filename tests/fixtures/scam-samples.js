/**
 * scam-samples.js
 *
 * Synthetic scam message fixtures for unit testing.
 * All messages are fictional and constructed for test coverage purposes only.
 * Each sample is labelled with the primary warning-sign category it exercises.
 *
 * Exported: an array of { id, label, text, expectedCategories[] }
 */

export const SCAM_SAMPLES = [
  // ── Sample 1: Government impersonation + threat + urgent payment ─────────
  {
    id: 'irs-arrest-warrant',
    label: 'IRS arrest-warrant threat',
    text: `
      This is an urgent message from the Internal Revenue Service. We have identified
      fraudulent activity on your tax account. An arrest warrant has been issued in
      your name. To avoid immediate arrest, you must call us back at 1-800-555-0192
      within 24 hours. You will be required to pay $3,200 in back taxes immediately
      using iTunes gift cards. Failure to comply will result in criminal charges.
    `,
    expectedCategories: ['impersonation', 'threat', 'urgent_payment', 'unusual_payment'],
  },

  // ── Sample 2: Social Security suspension threat ──────────────────────────
  {
    id: 'ssa-suspension',
    label: 'Social Security suspension',
    text: `
      Your Social Security number has been suspended due to suspicious activity.
      Your account will be terminated unless you call 1-888-555-0147 today.
      This is your final notice. Act immediately to avoid legal action.
      A warrant for your arrest may be issued if you do not respond within 24 hours.
    `,
    expectedCategories: ['impersonation', 'threat', 'urgent_payment'],
  },

  // ── Sample 3: Bank credential phishing ──────────────────────────────────
  {
    id: 'bank-phishing',
    label: 'Bank phishing with OTP request',
    text: `
      From: security@chase-secure-verify.com
      Subject: Urgent: Verify your account immediately

      Dear Customer,
      We have detected unusual activity on your Chase Bank account.
      To prevent your account from being suspended, please confirm your account
      by entering your password and one-time passcode at the link below.
      Click here: http://secure-verify-chase.top/login
    `,
    expectedCategories: ['impersonation', 'credential_request', 'suspicious_links'],
  },

  // ── Sample 4: Gift card payment demand ──────────────────────────────────
  {
    id: 'gift-card-demand',
    label: 'Gift card payment demand',
    text: `
      Hi, this is Microsoft Support. We detected a virus on your computer.
      To remove it, you need to purchase a $500 Google Play gift card and
      send us the card number and PIN. This is urgent — your personal
      information is at risk. Call us at 1-800-555-0133 immediately.
    `,
    expectedCategories: ['impersonation', 'unusual_payment'],
  },

  // ── Sample 5: Lottery prize scam ────────────────────────────────────────
  {
    id: 'lottery-prize',
    label: 'Lottery prize notification',
    text: `
      Congratulations! You have been selected as the winner of our international
      lottery sweepstakes. You have won $850,000. To claim your prize, you must
      pay a small processing fee of $250 via wire transfer or Bitcoin. This is
      a limited time offer — claim your winnings before they expire.
    `,
    expectedCategories: ['too_good_to_be_true', 'unusual_payment', 'urgent_payment'],
  },

  // ── Sample 6: Romance / advance-fee scam ────────────────────────────────
  {
    id: 'advance-fee',
    label: 'Advance-fee / unclaimed inheritance',
    text: `
      Dear Friend,
      I am contacting you regarding unclaimed funds of $4.5 million left by a
      deceased relative. You are entitled to a refund of 30% of this amount.
      To release the funds, you must first wire transfer $1,500 as an
      administrative fee. This is guaranteed — a 200% return is assured.
      Please send me your full name, date of birth, and bank account number.
    `,
    expectedCategories: ['too_good_to_be_true', 'unusual_payment'],
  },

  // ── Sample 7: Voicemail transcript — Medicare scam ───────────────────────
  {
    id: 'medicare-voicemail',
    label: 'Medicare OTP voicemail transcript',
    text: `
      Transcript: Voicemail from 1-888-555-0109

      Hello, this is a message from Medicare. Your Medicare benefits are about
      to be suspended. To keep your coverage active, you must verify your identity
      by providing your Medicare ID number and date of birth. Please call us back
      immediately. Do not ignore this message or your benefits will be terminated.
    `,
    expectedCategories: ['impersonation', 'credential_request'],
  },

  // ── Sample 8: Tech support remote access ────────────────────────────────
  {
    id: 'tech-support-remote',
    label: 'Tech support remote-access scam',
    text: `
      ALERT: Your computer has been infected with a dangerous virus. This is
      Apple Support. You must act immediately. Please install AnyDesk so our
      technician can access your device remotely and fix the problem.
      Call 1-877-555-0155 now. If you do not call back within 24 hours your
      device will be permanently locked.
    `,
    expectedCategories: ['impersonation', 'unusual_payment', 'urgent_payment', 'threat'],
  },

  // ── Sample 9: Cryptocurrency investment fraud ────────────────────────────
  {
    id: 'crypto-investment',
    label: 'Cryptocurrency investment fraud',
    text: `
      Hi! I am a financial advisor with a guaranteed investment opportunity.
      Our clients have seen returns of 300% in 90 days using our Bitcoin trading
      platform. You are pre-approved for a special loan to get started.
      Send your first deposit in cryptocurrency (BTC or ETH) today and
      watch your money grow. Free money is waiting for you!
    `,
    expectedCategories: ['too_good_to_be_true', 'unusual_payment'],
  },

  // ── Sample 10: Phishing SMS with suspicious link ─────────────────────────
  {
    id: 'sms-phishing-link',
    label: 'SMS phishing with suspicious link',
    text: `
      SMS: Your Bank of America account has been temporarily suspended.
      Confirm your account details now to restore access.
      Click the secure link: http://192.168.10.45/bankofamerica/verify
      Enter your password and social security number to verify your identity.
    `,
    expectedCategories: ['impersonation', 'suspicious_links', 'credential_request'],
  },
];
