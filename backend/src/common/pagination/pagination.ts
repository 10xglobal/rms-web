import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString } from 'class-validator';

export const MAX_PAGE_SIZE = 500;
export const DEFAULT_PAGE_SIZE = 20;

/** Contract `Paginated<T>`. */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const toPage = ({ value }: { value: unknown }) => Math.max(1, Math.trunc(Number(value)) || 1);
const toPageSize = ({ value }: { value: unknown }) =>
  Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(Number(value)) || DEFAULT_PAGE_SIZE));

/**
 * Query shared by every list endpoint (contract `ListQuery`). Out of range values are clamped,
 * like the mock: page at least 1, pageSize 1 to 500 (default 20).
 */
export class ListQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Transform(toPage)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Transform(toPageSize)
  pageSize: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({ description: 'Case insensitive contains search' })
  @IsOptional()
  @IsString()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ description: 'Field name, prefix with - for descending' })
  @IsOptional()
  @IsString()
  sort?: string;
}

export interface PageWindow {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export function pageWindow(query: Pick<ListQueryDto, 'page' | 'pageSize'>): PageWindow {
  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize || DEFAULT_PAGE_SIZE));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function toPaginated<T>(items: T[], total: number, window: PageWindow): Paginated<T> {
  return {
    items,
    total,
    page: window.page,
    pageSize: window.pageSize,
    totalPages: Math.max(1, Math.ceil(total / window.pageSize)),
  };
}

/** Paginates an in memory list (used where rows are derived, not queried directly). */
export function paginateArray<T>(rows: readonly T[], query: Pick<ListQueryDto, 'page' | 'pageSize'>): Paginated<T> {
  const window = pageWindow(query);
  return toPaginated(rows.slice(window.skip, window.skip + window.take), rows.length, window);
}

export type SortDirection = 'asc' | 'desc';

/**
 * Builds a Prisma orderBy from `sort`, only for whitelisted API field names. Unknown fields fall
 * back to `defaultSort`. `id` is always added as a tiebreaker so pages never overlap.
 */
export function orderByFor<O extends object>(
  sort: string | undefined,
  fields: Record<string, (direction: SortDirection) => O | O[]>,
  defaultSort: string,
): O[] {
  const pick = (spec: string) => {
    const descending = spec.startsWith('-');
    const name = descending ? spec.slice(1) : spec;
    const build = fields[name];
    return build ? build(descending ? 'desc' : 'asc') : null;
  };
  const chosen = (sort && pick(sort)) || pick(defaultSort);
  const list = chosen ? (Array.isArray(chosen) ? chosen : [chosen]) : [];
  return [...list, { id: 'asc' } as O];
}

/** Comma separated multi value query params. */
export function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}
