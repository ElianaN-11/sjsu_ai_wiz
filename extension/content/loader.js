// Content scripts cannot use static ES-module imports, so this tiny classic script
// dynamically imports the real module (which can reuse the existing pipeline files).
(async () => {
  if (window.__privacyShieldLoaded) return;
  window.__privacyShieldLoaded = true;
  try {
    const mod = await import(chrome.runtime.getURL('content/main.js'));
    mod.start();
  } catch (err) {
    // Log to the page's console so developers can diagnose in DevTools.
    // Never break the page the user is reading.
    console.error('[PrivacyShield] Failed to load scanner:', err);
    window.__privacyShieldLoaded = false; // allow retry on next navigation
  }
})();
