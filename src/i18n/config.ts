// i18n configuration. The app runs in English only (src/i18n/request.ts); this list names the dictionaries in ./messages.
export const locales = [
  'en',
  'zh',
  'es',
  'hi',
  'ar',
  'pt',
  'fr',
  'ru',
  'de',
  'ja',
  'bn',
  'id',
  'ur',
  'tr',
  'ko',
  'it',
  'vi',
  'fa',
  'th',
  'zh-Hant',
  'arz',
  'pcm',
  'lah',
  'en-Runr'
] as const

export type Locale = (typeof locales)[number]

export const defaultLocale: Locale = 'en'

// Right-to-left locales need dir="rtl" on the <html> element.
const rtlLocales: Locale[] = ['fa', 'ar', 'arz', 'ur', 'lah']

export const getLangDir = (locale: Locale): 'rtl' | 'ltr' => (rtlLocales.includes(locale) ? 'rtl' : 'ltr')

