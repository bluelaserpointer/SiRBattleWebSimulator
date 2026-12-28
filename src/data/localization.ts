import type { Locale, Translations } from '../game/types'

export const locales = { ja: '日本語', zh: '简体中文', en: 'English' } satisfies Record<Locale, string>

export function preferredLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0]
    if (isLocale(base)) return base
  }
  return 'en'
}

export function isLocale(value: string | null): value is Locale {
  return value !== null && Object.hasOwn(locales, value)
}

export function localize<T extends object>(entry: T & { translations?: Translations<T> }, locale: Locale): T {
  const translated = entry.translations?.[locale]
  return translated ? { ...entry, ...translated } : entry
}

export class LocalizedError extends Error {
  readonly template: string
  readonly values?: Record<string, string>

  constructor(template: string, values?: Record<string, string>) {
    super(template.replace(/\{(\w+)\}/g, (token, key) => values?.[key] ?? token))
    this.template = template
    this.values = values
  }
}
