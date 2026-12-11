import type { Language } from "../types";
import { EN, type I18nKey } from "./locales/en";
import { ES } from "./locales/es";

export { EN, ES, type I18nKey };

const DICTIONARIES: Record<Language, Record<I18nKey, string>> = {
  en: EN,
  es: ES,
};

export function translate(
  lang: Language,
  key: I18nKey,
  vars?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] ?? EN;
  let text = dict[key] ?? EN[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}
