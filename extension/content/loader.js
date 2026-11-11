// Content scripts cannot use static ES-module imports, so this tiny classic script
// dynamically imports the real module (which can reuse the existing pipeline files).
(async () => {
  if (window.__privacyShieldLoaded) return;
  window.__privacyShieldLoaded = true;
  try {
    const mod = await import(chrome.runtime.getURL('content/main.js'));
    mod.start();
  } catch {
    // Fail silently: never break the page the user is reading.
  }
})();
