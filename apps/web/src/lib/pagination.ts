export interface Pagination {
  page: number;
  pageSize: number;
}

function positiveInteger(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function parsePagination(params: URLSearchParams): Pagination {
  const page = positiveInteger(params.get("page")) ?? 1;
  const requestedSize = positiveInteger(params.get("pageSize")) ?? 25;
  return { page: Math.max(1, page), pageSize: Math.min(100, Math.max(1, requestedSize)) };
}
