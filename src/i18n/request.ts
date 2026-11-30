import { getRequestConfig } from 'next-intl/server'
import { defaultLocale } from './config'
import en from './messages/en.json'

// English only: the app has no language switch, so a locale cookie left from an earlier visit is ignored.
// The other dictionaries stay in ./messages and keep being checked by the i18n tools.
export default getRequestConfig(async () => ({ locale: defaultLocale, messages: en }))
