/**
 * onboarding.js
 *
 * Renders the preference topics, handles saving, and marks onboarding complete.
 * Preferences are stored locally via chrome.storage.local — nothing is sent
 * to a server.
 */

'use strict';

// Inline the topics so this page works as a standalone extension page
// without ES module bundling.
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

const CHOICE_OPTIONS = [
  { value: 'concerned', emoji: '😟', text: "I'm not okay with this" },
  { value: 'okay',      emoji: '✅', text: "I'm fine with this" },
  { value: 'unsure',    emoji: '🤷', text: "I'm not sure" },
];

/**
 * Build a topic card DOM element.
 * @param {{ id: string, label: string, description: string }} topic
 * @param {string} currentValue - 'concerned' | 'okay' | 'unsure'
 * @returns {HTMLElement}
 */
function buildTopicCard(topic, currentValue) {
  const card = document.createElement('div');
  card.className = 'topic-card';

  const title = document.createElement('div');
  title.className = 'topic-title';
  title.textContent = topic.label;

  const desc = document.createElement('p');
  desc.className = 'topic-desc';
  desc.textContent = topic.description;

  const group = document.createElement('div');
  group.className = 'radio-group';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', topic.label);

  for (const opt of CHOICE_OPTIONS) {
    const wrapper = document.createElement('div');
    wrapper.className = 'radio-option';
    wrapper.dataset.value = opt.value;

    const input = document.createElement('input');
    input.type = 'radio';
    input.name = topic.id;
    input.value = opt.value;
    input.id = `${topic.id}_${opt.value}`;
    input.checked = opt.value === currentValue;

    const lbl = document.createElement('label');
    lbl.htmlFor = input.id;
    lbl.textContent = `${opt.emoji} ${opt.text}`;

    wrapper.appendChild(input);
    wrapper.appendChild(lbl);
    group.appendChild(wrapper);
  }

  card.appendChild(title);
  card.appendChild(desc);
  card.appendChild(group);
  return card;
}

/**
 * Read saved preferences then render all topic cards.
 */
function renderForm() {
  const container = document.getElementById('topics-container');
  if (!container) return;

  chrome.storage.local.get({ privacyShieldPrefs: null }, (result) => {
    const stored = result.privacyShieldPrefs || {};

    for (const topic of PREFERENCE_TOPICS) {
      const current = stored[topic.id] || 'unsure';
      const card = buildTopicCard(topic, current);
      container.appendChild(card);
    }
  });
}

/**
 * Collect form values and save them.
 */
function handleSubmit(e) {
  e.preventDefault();
  const btn = document.getElementById('save-btn');
  if (btn) btn.disabled = true;

  const prefs = {};
  for (const topic of PREFERENCE_TOPICS) {
    const selected = document.querySelector(
      `input[name="${topic.id}"]:checked`
    );
    prefs[topic.id] = selected ? selected.value : 'unsure';
  }

  chrome.storage.local.set(
    { privacyShieldPrefs: prefs, privacyShieldOnboarded: true },
    () => {
      // Show a brief confirmation then close.
      if (btn) {
        btn.textContent = '✅ Preferences saved!';
        btn.disabled = false;
      }
      setTimeout(() => window.close(), 1200);
    }
  );
}

// ── Init ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  renderForm();
  const form = document.getElementById('prefs-form');
  if (form) form.addEventListener('submit', handleSubmit);
});
