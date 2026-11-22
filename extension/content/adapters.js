// Site adapters: how to find the OPEN message on each supported site.
// NOTE: webmail CSS selectors change over time. Verify each against the live site
// and update here if a site stops being detected. Adding a site = adding one entry.

const isVisible = (el) => el.offsetHeight > 0 && el.offsetWidth > 0;

// Keep only outermost matches so nested/quoted blocks are not scanned twice.
function outermost(els) {
  return els.filter((el) => !els.some((other) => other !== el && other.contains(el)));
}

const ADAPTERS = [
  {
    label: 'Gmail',
    hosts: ['mail.google.com'],
    findMessages(doc) {
      // h2.hP — subject line (stable since ~2015, verify if Gmail redesigns)
      const subject = doc.querySelector('h2.hP')?.innerText || '';
      // div.a3s.aiL — the rendered message body in the current Gmail UI.
      // Plain div.a3s matches many elements including empty quoted-reply wrappers;
      // the .aiL sub-class narrows it to the actual visible message content.
      // Fall back to plain div.a3s if .aiL matches nothing (older Gmail layout).
      let candidates = [...doc.querySelectorAll('div.a3s.aiL')].filter(isVisible);
      if (candidates.length === 0) {
        candidates = [...doc.querySelectorAll('div.a3s')].filter(isVisible);
      }
      return outermost(candidates).map((el) => ({ el, subject }));
    },
  },
  {
    label: 'Outlook',
    hosts: ['outlook.live.com', 'outlook.office.com', 'outlook.office365.com'],
    findMessages(doc) {
      return outermost(
        [...doc.querySelectorAll('#UniqueMessageBody, div[aria-label="Message body"]')]
          .filter(isVisible)
      ).map((el) => ({ el, subject: '' }));
    },
  },
  {
    label: 'Yahoo Mail',
    hosts: ['mail.yahoo.com'],
    findMessages(doc) {
      return outermost(
        [...doc.querySelectorAll('div[data-test-id="message-view-body-content"]')]
          .filter(isVisible)
      ).map((el) => ({ el, subject: '' }));
    },
  },
];

export function getAdapter(hostname) {
  return ADAPTERS.find((a) => a.hosts.includes(hostname)) || null;
}

export function supportedSiteNames() {
  return ADAPTERS.map((a) => a.label);
}
