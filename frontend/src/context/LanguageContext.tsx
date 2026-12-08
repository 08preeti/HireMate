"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePlatformSettings } from "@/context/PlatformSettingsContext";
import type { Language } from "@/types";

interface LanguageContextValue {
  /** The language in use: the saved choice, or the first enabled one if that choice was switched off. */
  language: Language;
  setLanguage: (language: Language) => void;
  /** Languages enabled in Admin Settings (never empty). Language selectors list exactly these. */
  enabledLanguages: Language[];
}

/** Display names shared by every language selector. */
export const LANGUAGE_META: Record<Language, { label: string; short: string }> = {
  en: { label: "English", short: "EN" },
  hi: { label: "हिंदी", short: "हिं" },
  mr: { label: "मराठी", short: "मरा" },
};

const STORAGE_KEY = "hm_language";
const DEFAULT_LANGUAGE: Language = "en";
const SUPPORTED_LANGUAGES: readonly Language[] = ["en", "hi", "mr"];

const LanguageContext = createContext<LanguageContextValue | undefined>(
  undefined,
);

function isLanguage(value: string | null): value is Language {
  return value !== null && SUPPORTED_LANGUAGES.includes(value as Language);
}

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [savedLanguage, setLanguageState] = useState<Language>(DEFAULT_LANGUAGE);
  const { languageCodes } = usePlatformSettings();
  const enabledLanguages = languageCodes;
  // The stored choice is kept, so re-enabling a language brings it back; meanwhile the first enabled one is used.
  const language = enabledLanguages.includes(savedLanguage)
    ? savedLanguage
    : (enabledLanguages[0] ?? DEFAULT_LANGUAGE);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isLanguage(saved)) setLanguageState(saved);
    } catch {}

    const syncLanguage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !isLanguage(event.newValue)) return;
      setLanguageState(event.newValue);
    };

    window.addEventListener("storage", syncLanguage);
    return () => window.removeEventListener("storage", syncLanguage);
  }, []);

  useEffect(() => {
    document.documentElement.lang =
      language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : "en-IN";
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    if (!SUPPORTED_LANGUAGES.includes(next) || !enabledLanguages.includes(next)) return;
    setLanguageState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, [enabledLanguages]);

  const value = useMemo(
    () => ({ language, setLanguage, enabledLanguages }),
    [language, setLanguage, enabledLanguages],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx)
    throw new Error("useLanguage must be used inside <LanguageProvider>");
  return ctx;
}
