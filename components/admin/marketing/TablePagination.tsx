"use client";

import React from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface TablePaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  itemLabel?: string;
}

export function TablePagination({
  currentPage,
  totalItems,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  onPageChange,
  onPageSizeChange,
  itemLabel = "items"
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, totalItems);

  // Build compact page number list with ellipsis
  const pages: Array<number | "ellipsis"> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (safePage > 3) pages.push("ellipsis");
    const winStart = Math.max(2, safePage - 1);
    const winEnd = Math.min(totalPages - 1, safePage + 1);
    for (let i = winStart; i <= winEnd; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push("ellipsis");
    pages.push(totalPages);
  }

  return (
    <div className="px-4 py-3 rounded-2xl bg-[#120709] border border-[#2C181B] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono">
      {/* Left: Range + Rows per page */}
      <div className="flex flex-wrap items-center gap-3 text-[#8A8175]">
        <span>
          Showing{" "}
          <strong className="text-[#FAF7F2]">
            {startIdx}–{endIdx}
          </strong>{" "}
          of <strong className="text-[#FAF7F2]">{totalItems}</strong> {itemLabel}
        </span>

        <div className="flex items-center gap-1 border-l border-[#2C181B] pl-3">
          <span className="text-[11px] mr-1">Rows:</span>
          {pageSizeOptions.map((size) => (
            <button
              key={size}
              type="button"
              onClick={() => onPageSizeChange(size)}
              className={`px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer ${
                pageSize === size
                  ? "bg-[#D6334A] text-white font-bold"
                  : "bg-[#180A0E] text-[#8A8175] hover:text-white border border-[#2C181B]"
              }`}
            >
              {size}
            </button>
          ))}
        </div>
      </div>

      {/* Right: Page Controls */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(1)}
          disabled={safePage <= 1}
          title="First page"
          className="p-1.5 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#B8AEA3] hover:text-white hover:border-[#D6334A]/50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          title="Previous page"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#B8AEA3] hover:text-white hover:border-[#D6334A]/50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {pages.map((p, idx) =>
          p === "ellipsis" ? (
            <span key={`el-${idx}`} className="px-1.5 text-[#635B50]">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              className={`min-w-[28px] px-2 py-1.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                safePage === p
                  ? "bg-[#D6334A] text-white font-bold shadow-md shadow-[#D6334A]/30"
                  : "bg-[#180A0E] border border-[#2C181B] text-[#B8AEA3] hover:text-white hover:border-[#D6334A]/40"
              }`}
            >
              {p}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          title="Next page"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#B8AEA3] hover:text-white hover:border-[#D6334A]/50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onPageChange(totalPages)}
          disabled={safePage >= totalPages}
          title="Last page"
          className="p-1.5 rounded-lg bg-[#180A0E] border border-[#2C181B] text-[#B8AEA3] hover:text-white hover:border-[#D6334A]/50 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
