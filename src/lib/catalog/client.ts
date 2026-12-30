"use client";

import type { FoodScope } from "./scope";
import type {
  BookLeafMeta,
  BookLeafMetaResult,
  BookPageRef,
  BookStreamResult,
  CatalogSearchResult,
  CatalogSpotResult,
  ScopeCounts,
  VernacularSuggestResult,
} from "./types";
import type { SearchState } from "@/lib/filters";
import type { SpeciesSteckbrief } from "@/lib/species";
import {
  DEFAULT_BOOK_LANGUAGE,
  DEFAULT_BOOK_SORT,
  type BookSortMode,
} from "@/lib/book-sort";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function fetchScopeCounts(): Promise<ScopeCounts> {
  return getJson<ScopeCounts>("/api/catalog/counts");
}

export async function fetchVernacularSuggest(params: {
  q: string;
  limit?: number;
  language?: string;
  allLanguages?: boolean;
  signal?: AbortSignal;
}): Promise<VernacularSuggestResult> {
  const qs = new URLSearchParams({
    q: params.q,
    limit: String(params.limit ?? 12),
    locale: params.language ?? DEFAULT_BOOK_LANGUAGE,
  });
  if (params.allLanguages) qs.set("allLang", "1");
  return getJson<VernacularSuggestResult>(
    `/api/catalog/vernacular-suggest?${qs.toString()}`,
    { signal: params.signal },
  );
}

export async function fetchCatalogSearch(params: {
  scope: FoodScope;
  search: SearchState;
  page?: number;
  pageSize?: number;
  language?: string;
}): Promise<CatalogSearchResult> {
  return getJson<CatalogSearchResult>("/api/catalog/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scope: params.scope,
      query: params.search.query,
      filters: params.search.filters,
      photoOnly: Boolean(params.search.photoOnly),
      photoOpen: Boolean(params.search.photoOpen),
      fruitLikely: Boolean(params.search.fruitLikely),
      speciesIds: params.search.speciesIds,
      traitMode: params.search.traitMode ?? "resilient",
      hideExcluded: true,
      reviewOnly: Boolean(params.search.reviewOnly),
      mediaRefreshOnly: Boolean(params.search.mediaRefreshOnly),
      coreOnly: Boolean(params.search.coreOnly),
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 24,
      language: params.language ?? DEFAULT_BOOK_LANGUAGE,
      locale: params.language ?? DEFAULT_BOOK_LANGUAGE,
    }),
  });
}

export async function fetchCatalogSpots(params: {
  scope: FoodScope;
  search: SearchState;
  speciesId?: string | null;
  pageSize?: number;
}): Promise<CatalogSpotResult> {
  const qs = new URLSearchParams({
    scope: params.scope,
    q: params.search.query,
    filters: JSON.stringify(params.search.filters ?? {}),
    pageSize: String(params.pageSize ?? 80),
  });
  if (params.search.photoOpen) qs.set("photo", "open");
  else if (params.search.photoOnly) qs.set("photo", "1");
  if (params.search.traitMode === "strict") qs.set("traits", "strict");
  if (params.search.speciesIds?.length) {
    qs.set("ids", params.search.speciesIds.join(","));
  }
  if (params.speciesId) qs.set("species", params.speciesId);
  return getJson<CatalogSpotResult>(`/api/catalog/spots?${qs.toString()}`);
}

export async function fetchIdentify(params: {
  q: string;
  scope: FoodScope;
  locale?: string;
}): Promise<{
  source: string;
  label: string;
  matches: {
    id: string;
    speciesId: string;
    scientificName: string;
    vernacularName?: string;
    confidence: number;
    reason: string;
    pro?: boolean;
  }[];
  createdAt: string;
}> {
  const qs = new URLSearchParams({
    q: params.q,
    scope: params.scope,
    locale: params.locale ?? DEFAULT_BOOK_LANGUAGE,
  });
  return getJson(`/api/catalog/identify?${qs.toString()}`);
}

export async function fetchSteckbrief(
  speciesId: string,
  options?: { locale?: string; includeMeta?: boolean },
): Promise<{
  data: SpeciesSteckbrief;
  source: string;
  meta?: BookLeafMeta;
}> {
  const qs = new URLSearchParams({
    locale: options?.locale ?? DEFAULT_BOOK_LANGUAGE,
  });
  if (options?.includeMeta === false) qs.set("meta", "0");
  return getJson(
    `/api/catalog/species/${encodeURIComponent(speciesId)}?${qs.toString()}`,
  );
}

export async function fetchBookMeta(params: {
  speciesId: string;
  scope: FoodScope;
  search: SearchState;
  sort?: BookSortMode;
  language?: string;
}): Promise<BookLeafMetaResult> {
  return getJson<BookLeafMetaResult>("/api/catalog/book-meta", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      speciesId: params.speciesId,
      scope: params.scope,
      query: params.search.query,
      filters: params.search.filters,
      photoOnly: Boolean(params.search.photoOnly),
      photoOpen: Boolean(params.search.photoOpen),
      fruitLikely: Boolean(params.search.fruitLikely),
      speciesIds: params.search.speciesIds,
      traitMode: params.search.traitMode ?? "resilient",
      hideExcluded: true,
      reviewOnly: Boolean(params.search.reviewOnly),
      mediaRefreshOnly: Boolean(params.search.mediaRefreshOnly),
      coreOnly: Boolean(params.search.coreOnly),
      sort: params.sort ?? DEFAULT_BOOK_SORT,
      language: params.language ?? DEFAULT_BOOK_LANGUAGE,
    }),
  });
}

export async function fetchBookStream(params: {
  scope: FoodScope;
  search: SearchState;
  sort?: BookSortMode;
  language?: string;
}): Promise<BookStreamResult> {
  return getJson<BookStreamResult>("/api/catalog/book-stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scope: params.scope,
      query: params.search.query,
      filters: params.search.filters,
      photoOnly: Boolean(params.search.photoOnly),
      photoOpen: Boolean(params.search.photoOpen),
      fruitLikely: Boolean(params.search.fruitLikely),
      speciesIds: params.search.speciesIds,
      traitMode: params.search.traitMode ?? "resilient",
      hideExcluded: true,
      reviewOnly: Boolean(params.search.reviewOnly),
      mediaRefreshOnly: Boolean(params.search.mediaRefreshOnly),
      coreOnly: Boolean(params.search.coreOnly),
      sort: params.sort ?? DEFAULT_BOOK_SORT,
      language: params.language ?? DEFAULT_BOOK_LANGUAGE,
    }),
  });
}

export async function fetchBookPage(
  page: number,
  fruitLeaf = true,
  stream?: {
    scope: FoodScope;
    search: SearchState;
    sort?: BookSortMode;
    language?: string;
  },
): Promise<BookPageRef> {
  if (stream) {
    return getJson<BookPageRef>("/api/catalog/book-page", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page,
        scope: stream.scope,
        query: stream.search.query,
        filters: stream.search.filters,
        photoOnly: Boolean(stream.search.photoOnly),
        photoOpen: Boolean(stream.search.photoOpen),
        fruitLikely: Boolean(stream.search.fruitLikely),
        speciesIds: stream.search.speciesIds,
        traitMode: stream.search.traitMode ?? "resilient",
        hideExcluded: true,
        reviewOnly: Boolean(stream.search.reviewOnly),
        mediaRefreshOnly: Boolean(stream.search.mediaRefreshOnly),
        coreOnly: Boolean(stream.search.coreOnly),
        sort: stream.sort ?? DEFAULT_BOOK_SORT,
        language: stream.language ?? DEFAULT_BOOK_LANGUAGE,
      }),
    });
  }
  const qs = new URLSearchParams({
    page: String(page),
    scope: fruitLeaf ? "fruits" : "all",
  });
  return getJson(`/api/catalog/book-page?${qs.toString()}`);
}

export async function fetchSetSpeciesMediaRefresh(
  speciesId: string,
  needsMediaRefresh: boolean,
): Promise<{ speciesId: string; needsMediaRefresh: boolean }> {
  return getJson(
    `/api/catalog/species/${encodeURIComponent(speciesId)}/media-refresh`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ needsMediaRefresh }),
    },
  );
}

export async function fetchSetSpeciesExcluded(
  speciesId: string,
  excluded = true,
): Promise<{ speciesId: string; excluded: boolean }> {
  if (!excluded) {
    throw new Error("Nur Ausblenden ist erlaubt");
  }
  return getJson(`/api/catalog/species/${encodeURIComponent(speciesId)}/exclude`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ excluded: true }),
  });
}
