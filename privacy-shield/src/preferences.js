/**
 * preferences.js
 *
 * Manages user privacy preferences stored in chrome.storage.local.
 * All data stays on the user's device — nothing is sent to a server.
 *
 * Each preference has a "concern level":
 *   "concerned"  – user does NOT want this practice
 *   "okay"       – user is comfortable with this practice
 *   "unsure"     – user is not sure how they feel
 */

'use strict';

/**
 * The five preference topics shown to the user in plain language.
 * `id` is the stable key used by the analyzer.
 */
const PREFERENCE_TOPICS = [
  {
    id: 'third_party_sharing',
    label: 'Sharing your information with other companies',
    description:
      'Some websites pass your personal details to advertisers, data brokers, or partner companies.',
  },
  {
    id: 'targeted_advertising',
    label: 'Using your data to show you targeted ads',
    description:
      'Your browsing habits, interests, or purchases may be used to decide which ads you see.',
  },
  {
    id: 'precise_location',
    label: 'Collecting your exact location',
    description:
      'The site may track where you are in real time, beyond just knowing your general region.',
  },
  {
    id: 'sensitive_data',
    label: 'Collecting or sharing sensitive personal information',
    description:
      'This includes things like your health information, race or ethnicity, religious beliefs, or financial details.',
  },
  {
    id: 'long_retention',
    label: 'Keeping your data for a long time',
    description:
      'Some companies store your information indefinitely or for many years after you stop using their service.',
  },
];

/** Default: user is unsure about everything. */
const DEFAULT_PREFERENCES = Object.fromEntries(
  PREFERENCE_TOPICS.map((t) => [t.id, 'unsure'])
);

/**
 * Load preferences from storage.
 * Resolves with the stored object, falling back to defaults for any missing key.
 *
 * @returns {Promise<Record<string, 'concerned'|'okay'|'unsure'>>}
 */
async function loadPreferences() {
  return new Promise((resolve) => {
    chrome.storage.local.get({ privacyShieldPrefs: null }, (result) => {
      const stored = result.privacyShieldPrefs;
      if (!stored) {
        resolve({ ...DEFAULT_PREFERENCES });
        return;
      }
      // Merge stored values with defaults so new topics get a fallback.
      resolve({ ...DEFAULT_PREFERENCES, ...stored });
    });
  });
}

/**
 * Save preferences to storage.
 *
 * @param {Record<string, 'concerned'|'okay'|'unsure'>} prefs
 * @returns {Promise<void>}
 */
async function savePreferences(prefs) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ privacyShieldPrefs: prefs }, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve();
      }
    });
  });
}

/**
 * Returns true if the user has explicitly set at least one preference
 * (i.e. onboarding has been completed).
 *
 * @returns {Promise<boolean>}
 */
async function hasCompletedOnboarding() {
  return new Promise((resolve) => {
    chrome.storage.local.get({ privacyShieldOnboarded: false }, (result) => {
      resolve(result.privacyShieldOnboarded === true);
    });
  });
}

/**
 * Mark onboarding as completed.
 * @returns {Promise<void>}
 */
async function markOnboardingComplete() {
  return new Promise((resolve) => {
    chrome.storage.local.set({ privacyShieldOnboarded: true }, resolve);
  });
}

// Export for use in other modules (content script, popup) via importScripts /
// ES module imports, and for Node.js tests via module.exports.
if (typeof module !== 'undefined') {
  module.exports = {
    PREFERENCE_TOPICS,
    DEFAULT_PREFERENCES,
    loadPreferences,
    savePreferences,
    hasCompletedOnboarding,
    markOnboardingComplete,
  };
}
