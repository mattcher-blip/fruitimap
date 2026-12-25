/**
 * Locale-fähige Katalogabfragen.
 * Standard ist Deutsch; fehlende oder veraltete Übersetzungen fallen auf Deutsch zurück.
 */
import {
  DEFAULT_BOOK_LANGUAGE,
  parseBookLanguage,
} from "@/lib/book-sort";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getBookLeafMetaForSearch,
  getBookPageByNumber,
  listBookStreamIds,
  queryBookOverview,
  querySpeciesDetail,
} from "./queries";
import type {
  BookLeafMetaResult,
  BookPageRef,
  BookStreamResult,
  CatalogSearchParams,
  CatalogSearchResult,
  SteckbriefResult,
} from "./types";

export function resolveQueryLocale(value?: string | null): string {
  return parseBookLanguage(value ?? DEFAULT_BOOK_LANGUAGE);
}

export async function queryCatalogPage(
  params: CatalogSearchParams,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<CatalogSearchResult> {
  return queryBookOverview(
    { ...params, locale: resolveQueryLocale(locale) },
    client,
  );
}

export async function querySpeciesSteckbrief(
  speciesId: string,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<SteckbriefResult> {
  return querySpeciesDetail(speciesId, resolveQueryLocale(locale), client);
}

export async function queryBookStream(
  params: CatalogSearchParams,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<BookStreamResult> {
  return listBookStreamIds(
    { ...params, locale: resolveQueryLocale(locale), language: resolveQueryLocale(locale) },
    client,
  );
}

export async function queryBookMeta(
  speciesId: string,
  params: CatalogSearchParams,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<BookLeafMetaResult> {
  return getBookLeafMetaForSearch(
    speciesId,
    { ...params, locale: resolveQueryLocale(locale), language: resolveQueryLocale(locale) },
    client,
  );
}

export async function queryBookPage(
  pageNumber: number,
  fruitLeaf: boolean,
  params: CatalogSearchParams,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<BookPageRef | null> {
  return getBookPageByNumber(pageNumber, fruitLeaf, client, {
    ...params,
    locale: resolveQueryLocale(locale),
    language: resolveQueryLocale(locale),
  });
}
