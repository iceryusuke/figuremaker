// ============================================================================
// I18n helpers
// ============================================================================

window.I18n = (() => {
  const STORAGE_KEY = 'figureMaker.language';
  const dictionaries = window.I18nDictionaries || {};

  let currentLanguage = 'en';
  const listeners = new Set();

  function getNavigatorLanguages() {
    return window.RuntimeBridge.getPreferredLanguages();
  }

  function isJapaneseLanguage(languageTag) {
    return typeof languageTag === 'string' && languageTag.toLowerCase().startsWith('ja');
  }

  function getStoredLanguage() {
    const stored = window.RuntimeBridge.getLocalItem(STORAGE_KEY);
    return dictionaries[stored] ? stored : null;
  }

  function setStoredLanguage(language) {
    window.RuntimeBridge.setLocalItem(STORAGE_KEY, language);
  }

  function detectInitialLanguage() {
    const stored = getStoredLanguage();
    if (stored) return stored;
    return getNavigatorLanguages().some(isJapaneseLanguage) ? 'ja' : 'en';
  }

  function resolveLanguage(language) {
    return dictionaries[language] ? language : 'en';
  }

  function lookup(language, key) {
    return key.split('.').reduce((value, segment) => (value && value[segment] != null ? value[segment] : undefined), dictionaries[language]);
  }

  function interpolate(text, params = {}) {
    return String(text).replace(/\{(\w+)\}/g, (_, token) => (params[token] != null ? String(params[token]) : `{${token}}`));
  }

  function t(key, params) {
    const value = lookup(currentLanguage, key) ?? lookup('en', key) ?? key;
    return typeof value === 'string' ? interpolate(value, params) : key;
  }

  function applyToElement(element) {
    if (!(element instanceof Element)) return;

    const textKey = element.getAttribute('data-i18n');
    if (textKey) element.textContent = t(textKey);

    const htmlKey = element.getAttribute('data-i18n-html');
    if (htmlKey) element.innerHTML = t(htmlKey);

    const attrMap = element.getAttribute('data-i18n-attrs');
    if (attrMap) {
      attrMap.split(';').map((entry) => entry.trim()).filter(Boolean).forEach((entry) => {
        const [attr, key] = entry.split(':').map((part) => part.trim());
        if (!attr || !key) return;
        element.setAttribute(attr, t(key));
      });
    }
  }

  // The initial rollout covers the main UI and notification messages.
  // Low-level exception messages and developer logs remain for later, step-by-step work.
  function apply(root = document) {
    if (!root) return;
    if (root instanceof Element) applyToElement(root);

    const elements = root.querySelectorAll
      ? root.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-attrs]')
      : [];
    elements.forEach((element) => applyToElement(element));
    document.documentElement.lang = currentLanguage;
  }

  function setLanguage(language, options = {}) {
    const nextLanguage = resolveLanguage(language);
    const changed = nextLanguage !== currentLanguage;
    currentLanguage = nextLanguage;
    if (options.persist !== false) setStoredLanguage(nextLanguage);
    apply(document);
    if (changed) listeners.forEach((listener) => listener(nextLanguage));
    return nextLanguage;
  }

  function init() {
    currentLanguage = detectInitialLanguage();
    apply(document);
    return currentLanguage;
  }

  function onChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    dictionaries,
    getLanguage: () => currentLanguage,
    init,
    onChange,
    setLanguage,
    t,
  };
})();
