/**
 * clean-samples.js
 *
 * Synthetic clean / safe message fixtures for unit testing.
 * Used to verify the rule engine does not produce false positives on
 * normal, everyday communications.
 *
 * Exported: an array of { id, label, text }
 */

export const CLEAN_SAMPLES = [
  // ── Sample 1: Legitimate bank notification ───────────────────────────────
  {
    id: 'bank-notification',
    label: 'Legitimate bank transaction notification',
    text: `
      From: noreply@yourbank.com
      Subject: Your transaction receipt

      Hi Jane,
      A payment of $42.50 was made from your account ending in 4321 on
      November 1, 2026. If you did not make this transaction, please call
      the number on the back of your card.
    `,
  },

  // ── Sample 2: Doctor appointment reminder ───────────────────────────────
  {
    id: 'appointment-reminder',
    label: 'Doctor appointment reminder',
    text: `
      Reminder: You have an appointment with Dr. Hernandez on November 10, 2026
      at 2:30 PM. Please call our office at (408) 555-0180 if you need to
      reschedule. Bring your insurance card and a valid photo ID.
    `,
  },

  // ── Sample 3: Friend's text message ─────────────────────────────────────
  {
    id: 'friend-text',
    label: 'Normal text message from a friend',
    text: `
      Hey, are you free this weekend? We were thinking of going to the farmers
      market on Saturday morning and then maybe grabbing lunch. Let me know!
    `,
  },

  // ── Sample 4: Package delivery notification ──────────────────────────────
  {
    id: 'package-delivery',
    label: 'Legitimate package delivery notification',
    text: `
      Your package is out for delivery today. Estimated arrival: between
      12:00 PM and 4:00 PM. Tracking number: 1Z999AA10123456784.
      No signature required. Visit ups.com/track for updates.
    `,
  },

  // ── Sample 5: Newsletter from a known organization ───────────────────────
  {
    id: 'newsletter',
    label: 'Newsletter from a known organization',
    text: `
      Thank you for being a member of the San Jose Public Library. Your library
      card is valid through December 2027. New books are available for checkout
      online through our catalog at sjpl.org. Have a great week!
    `,
  },
];
