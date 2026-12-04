import { en, type MessageKey, type Messages } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { isLocale, type Locale } from './locales';
import { pl } from './pl';

export {
  LOCALES,
  LOCALE_NAMES,
  isLocale,
  type Locale,
} from './locales';
export type { MessageKey, Messages } from './en';

export const LOCALE_STORAGE_KEY = 'guess-the-meme.locale';

export type LocaleListener = (locale: Locale) => void;

type InterpolationParams = Record<string, string | number>;

const TABLES: Record<Locale, Messages> = {
  en,
  pl,
  es,
  fr,
  it,
};

const listeners = new Set<LocaleListener>();

let currentLocale: Locale = 'en';

function setDocumentLanguage(locale: Locale): void {
  if (typeof document === 'undefined') {
    return;
  }

  try {
    document.documentElement.lang = locale;
  } catch {
    // A non-browser test double may not expose documentElement.
  }
}

function readStoredLocale(): string | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null;
    }

    return localStorage.getItem(LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeLocale(locale: Locale): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    }
  } catch {
    // Private mode or a blocked storage area must not break the game.
  }
}

function interpolate(template: string, params?: InterpolationParams): string {
  if (params === undefined) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];

    return value === undefined ? match : String(value);
  });
}

/** The active locale. English until `initLocale` or `setLocale` says otherwise. */
export function getLocale(): Locale {
  return currentLocale;
}

/**
 * Reads only the stored locale. A missing, invalid, or unreadable value falls
 * back to English; the browser language is intentionally never consulted.
 */
export function initLocale(): Locale {
  const stored = readStoredLocale();

  currentLocale = isLocale(stored) ? stored : 'en';
  setDocumentLanguage(currentLocale);

  return currentLocale;
}

/** Validates, persists, applies, and announces a locale change. */
export function setLocale(locale: Locale): void {
  if (!isLocale(locale)) {
    return;
  }

  currentLocale = locale;
  storeLocale(locale);
  setDocumentLanguage(locale);

  for (const listener of listeners) {
    listener(locale);
  }
}

/** Subscribe to locale changes. The returned function unsubscribes. */
export function onLocaleChange(listener: LocaleListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/**
 * Translate a key in the active locale. A key missing at runtime falls back to
 * the English source string, which keeps a partially shipped table usable.
 */
export function t(key: MessageKey, params?: InterpolationParams): string {
  const table = TABLES[currentLocale] ?? en;
  const template =
    (table as Partial<Record<string, string>>)[key] ?? en[key] ?? key;

  return interpolate(template, params);
}
