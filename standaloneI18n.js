// Localization fallback for the exported GitHub Pages site. The platform owns
// miniappI18n in preview; this module never replaces an existing service.
const ATTRIBUTE_MARKERS = {
  'data-i18n-placeholder': 'placeholder',
  'data-i18n-title': 'title',
  'data-i18n-alt': 'alt',
  'data-i18n-aria-label': 'aria-label'
};

export function translate(catalog, key, values = {}) {
  const value = key.split('.').reduce((current, part) => current?.[part], catalog);
  if (typeof value !== 'string') return key;
  return value.replace(/\{([^}]+)\}/g, (match, name) => values[name] ?? match);
}

function applyStaticLabels(t) {
  document.querySelectorAll('[data-i18n]').forEach(element => {
    element.textContent = t(element.dataset.i18n);
  });
  Object.entries(ATTRIBUTE_MARKERS).forEach(([marker, attribute]) => {
    document.querySelectorAll(`[${marker}]`).forEach(element => {
      element.setAttribute(attribute, t(element.getAttribute(marker)));
    });
  });
}

export async function initStandaloneI18n() {
  const standalone = !window.miniappI18n?.t;
  if (standalone) {
    const response = await fetch(new URL('./locales/en.json', import.meta.url));
    if (!response.ok) throw new Error(`Translation catalog returned ${response.status}`);
    const catalog = await response.json();
    const t = (key, values) => translate(catalog, key, values);
    // Existing modules read this global dynamically. It is supplied only when
    // standalone hosting has no platform service; preview remains untouched.
    window.miniappI18n = Object.freeze({ t });
  }
  applyStaticLabels((key, values) => window.miniappI18n.t(key, values));
  if (standalone) document.documentElement.lang = 'en';
  return standalone;
}
