export const LOCALES = ['en', 'pl', 'es', 'fr', 'it'] as const;

export type Locale = (typeof LOCALES)[number];

/** Native display name of each language, used by the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  pl: 'Polski',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
};

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === 'string' &&
    (LOCALES as readonly string[]).includes(value)
  );
}
