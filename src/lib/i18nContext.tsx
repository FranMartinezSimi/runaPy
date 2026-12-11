import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Language } from "../types";
import { translate, type I18nKey } from "./i18n";

export interface I18nContextValue {
  lang: Language;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  t: (key, vars) => translate("en", key, vars),
});

export function I18nProvider({
  lang,
  children,
}: {
  lang: Language;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      t: (key, vars) => translate(lang, key, vars),
    }),
    [lang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
