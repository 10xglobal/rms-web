export type QueryValue =
  string | number | boolean | null | undefined | readonly (string | number)[];
export type QueryParams = Record<string, QueryValue>;

/** Maximum page size accepted by list endpoints. */
export const MAX_PAGE_SIZE = 500;

/**
 * Turns a filter object into URL search params. Empty values are dropped, arrays become
 * comma separated lists and booleans become "true" or "false".
 */
export function toSearchParams(query?: object): URLSearchParams {
  const params = new URLSearchParams();
  if (!query) return params;
  for (const [key, value] of Object.entries(query as QueryParams)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(","));
    } else {
      params.set(key, String(value));
    }
  }
  return params;
}

export function buildQueryString(query?: object): string {
  const qs = toSearchParams(query).toString();
  return qs ? `?${qs}` : "";
}

/** Clamps paging values to what the API accepts. */
export function normalizePaging<T extends { page?: number; pageSize?: number }>(query: T): T {
  return {
    ...query,
    page: Math.max(1, query.page ?? 1),
    pageSize: Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? 20)),
  };
}

/** For screens that filter and sort in the browser and want every row. */
export const ALL_ROWS = { page: 1, pageSize: MAX_PAGE_SIZE } as const;
