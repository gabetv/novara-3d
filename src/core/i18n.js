// NOVARA 3D — i18n core (lead). French + English. User request (2026-12-02): game in French AND English, French voices.
// Usage:
//   import { t, tr, getLang, setLang, addStrings } from '../core/i18n.js';
//   addStrings({ fr: { 'hud.metal': 'Métal' }, en: { 'hud.metal': 'Metal' } });   // each module registers its strings at load
//   t('hud.metal')                      → 'Métal' | 'Metal'
//   t('notify.captured', { name: p.name }) with 'Planète {name} capturée !'
//   tr({ fr: 'Chasseur', en: 'Fighter' }) → picks the current language (for data objects); plain strings pass through
// Language changes emit bus 'lang' (HUD re-renders); persisted in localStorage 'novara3d_lang'.
import { bus } from './util.js';

const DICTS = { fr: Object.create(null), en: Object.create(null) };
export const LANGS = [{ id: 'fr', label: 'Français', voice: 'fr-FR' }, { id: 'en', label: 'English', voice: 'en-US' }];

function detect() {
  try {
    const saved = globalThis.localStorage && globalThis.localStorage.getItem('novara3d_lang');
    if (saved === 'fr' || saved === 'en') return saved;
  } catch (_) { /* ignore */ }
  if (!globalThis.document) return 'fr';   // node (tests): always French, even though Node ≥ 21 has navigator.language
  const nav = (globalThis.navigator && (globalThis.navigator.language || '')) || '';
  return nav.toLowerCase().startsWith('en') ? 'en' : 'fr';   // French by default
}
let lang = detect();
try { if (globalThis.document) globalThis.document.documentElement.lang = lang; } catch (_) { /* ignore */ }

export const getLang = () => lang;
export const voiceLocale = () => (LANGS.find((l) => l.id === lang) || LANGS[0]).voice;
export function setLang(l) {
  if (l !== 'fr' && l !== 'en') return;
  lang = l;
  try { globalThis.localStorage && globalThis.localStorage.setItem('novara3d_lang', l); } catch (_) { /* ignore */ }
  try { if (globalThis.document) globalThis.document.documentElement.lang = l; } catch (_) { /* ignore */ }
  bus.emit('lang', l);
}

/** Register strings: addStrings({ fr: {...}, en: {...} }). Later calls override earlier keys. */
export function addStrings(dicts) {
  for (const l of ['fr', 'en']) if (dicts && dicts[l]) Object.assign(DICTS[l], dicts[l]);
}

/** Translate a key with {param} substitution; falls back to French, then to the key itself. */
export function t(key, params) {
  let s = DICTS[lang][key];
  if (s == null) s = DICTS.fr[key];
  if (s == null) return key;
  if (typeof s === 'function') return s(params || {});
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? params[k] : m));
  return s;
}

/** Pick a localized value: {fr, en} objects → current language; anything else passes through. */
export function tr(v) {
  if (v && typeof v === 'object' && ('fr' in v || 'en' in v)) return v[lang] != null ? v[lang] : v.fr;
  return v;
}
