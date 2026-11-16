import Link from "next/link";

export function Pagination({
  pathname,
  page,
  pageCount,
  params,
}: Readonly<{ pathname: string; page: number; pageCount: number; params: URLSearchParams }>) {
  if (pageCount <= 1) return null;
  function href(target: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(target));
    return `${pathname}?${next.toString()}`;
  }
  return (
    <nav
      aria-label="Pagination"
      className="mt-5 flex items-center justify-between border-t border-[#e4e3da] pt-4 text-sm"
    >
      <span className="text-[#6e7268]">
        Page {page} of {pageCount}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link
            className="rounded-full px-4 py-2 text-[#52574d] transition hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
            href={href(page - 1)}
          >
            Previous
          </Link>
        ) : (
          <span className="rounded-full px-4 py-2 text-[#a5a69d]">Previous</span>
        )}
        {page < pageCount ? (
          <Link
            className="rounded-full px-4 py-2 text-[#52574d] transition hover:bg-[#e9e9df] hover:text-[#20251e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#71875d]"
            href={href(page + 1)}
          >
            Next
          </Link>
        ) : (
          <span className="rounded-full px-4 py-2 text-[#a5a69d]">Next</span>
        )}
      </div>
    </nav>
  );
}
