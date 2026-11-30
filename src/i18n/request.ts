import { getRequestConfig } from 'next-intl/server'
import en from './messages/en.json'

// The app has one supported language. Ignore any legacy locale cookies.
export default getRequestConfig(async () => ({ locale: 'en', messages: en }))
