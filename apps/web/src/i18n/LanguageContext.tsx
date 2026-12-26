import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { translations, type Lang } from './translations';
import { uiText } from './uiText';

const storageKey = 'snake_lang';

interface LanguageValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (typeof translations)[Lang];
  ui: (typeof uiText)[Lang];
}

const LanguageContext = createContext<LanguageValue | null>(null);

function getInitialLanguage(): Lang {
  const query = new URLSearchParams(window.location.search).get('lang');
  if (query === 'en' || query === 'ru') return query;
  try {
    return window.localStorage.getItem(storageKey) === 'ru' ? 'ru' : 'en';
  } catch {
    return 'en';
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(getInitialLanguage);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(storageKey, lang);
    } catch {
      // The language still works when storage is disabled.
    }

    const url = new URL(window.location.href);
    if (lang === 'ru') url.searchParams.set('lang', lang);
    else url.searchParams.delete('lang');
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [lang]);

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: translations[lang], ui: uiText[lang] }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const language = useContext(LanguageContext);
  if (!language) throw new Error('useLanguage requires LanguageProvider');
  return language;
}
