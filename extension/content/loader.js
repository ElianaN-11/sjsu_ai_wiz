// Content scripts cannot use static ES-module imports, so this tiny classic script
// dynamically imports the real module (which can reuse the existing pipeline files).
(async () => {
  if (window.__privacyShieldLoaded) return;
  window.__privacyShieldLoaded = true;
  console.log('[PS] loader starting on', location.hostname);
  try {
    const url = chrome.runtime.getURL('content/main.js');
    console.log('[PS] importing', url);
    const mod = await import(url);
    console.log('[PS] start() called');
    mod.start();
  } catch (err) {
    // Log to the page's console so developers can diagnose in DevTools.
    // Never break the page the user is reading.
    console.error('[PrivacyShield] Failed to load scanner:', err);
    window.__privacyShieldLoaded = false; // allow retry on next navigation
  }
})();
