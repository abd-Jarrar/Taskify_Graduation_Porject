import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import ar from './ar.js';
import en from './en.js';
import { translate } from './translate.js';

const DICTS = { en, ar };
const STORAGE_KEY = 'mj.lang';
const LOCALES = { en: 'en-GB', ar: 'ar-u-nu-latn' }; // Latin digits in Arabic too, so keys like WEB-12 stay readable

function initialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    /* storage unavailable */
  }
  return (navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  const setLang = useCallback((l) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => {
    const dict = DICTS[lang];
    const t = (key, vars) => translate(dict, key, vars, lang);
    const formatDate = (iso) => (iso ? new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '');
    /** A readable message for an ApiError: our translation for its code, else the server's text. */
    const errorMessage = (err) => {
      if (!err) return '';
      const key = `err.${err.code}`;
      return dict[key] ?? en[key] ?? err.message ?? t('err.UNKNOWN');
    };
    return { lang, dir, setLang, t, formatDate, errorMessage };
  }, [lang, dir, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
