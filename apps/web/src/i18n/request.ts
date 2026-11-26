import { getRequestConfig } from 'next-intl/server';
import { cookies, headers } from 'next/headers';

const supportedLocales = ['en', 'hi'];

export default getRequestConfig(async () => {
  // 1. Check NEXT_LOCALE cookie
  const cookieStore = cookies();
  const cookieLocale = cookieStore.get('NEXT_LOCALE')?.value;

  // 2. Check Accept-Language header
  const headersList = headers();
  const acceptLang = headersList.get('accept-language');

  let locale = 'en';
  if (cookieLocale && supportedLocales.includes(cookieLocale)) {
    locale = cookieLocale;
  } else if (acceptLang?.startsWith('hi')) {
    locale = 'hi';
  }

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
