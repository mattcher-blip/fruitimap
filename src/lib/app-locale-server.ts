import { cookies } from "next/headers";
import { APP_LOCALE_KEY, headerLocaleOrDefault } from "@/lib/app-locale";
import type { HeaderLocale } from "@/lib/vernacular-search";

export async function readRequestLocale(
  queryLang?: string | null,
  queryLocale?: string | null,
): Promise<HeaderLocale> {
  if (queryLang || queryLocale) {
    return headerLocaleOrDefault(queryLang ?? queryLocale);
  }
  const jar = await cookies();
  return headerLocaleOrDefault(jar.get(APP_LOCALE_KEY)?.value);
}
