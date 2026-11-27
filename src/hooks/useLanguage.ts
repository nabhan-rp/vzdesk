import { useEffect, useState } from 'react';
import type { Language } from '../types/desk';
import { safeStorageGet, safeStorageSet } from '../utils/browserCompat';

const STORAGE_KEY = 'vz_lang';

export function useLanguage() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = safeStorageGet(STORAGE_KEY);
    if (saved === 'id' || saved === 'en') return saved;
    return 'id';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    safeStorageSet(STORAGE_KEY, lang);
  }, [lang]);

  return { lang, setLang };
}
