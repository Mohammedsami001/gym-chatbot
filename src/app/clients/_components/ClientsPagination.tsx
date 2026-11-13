"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ClientsPaginationProps {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export function ClientsPagination({
  currentPage,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: ClientsPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const startItem = totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItem = Math.min(safeCurrentPage * pageSize, totalItems);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-2 py-3 text-xs text-zinc-500 border-t border-zinc-200 bg-white">
      {/* Rows per page selector */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-zinc-600">Rows per page:</span>
        <Select value={String(pageSize)} onValueChange={(val) => onPageSizeChange(Number(val))}>
          <SelectTrigger size="sm" className="h-8 w-18 text-xs bg-white border-zinc-200">
            <SelectValue placeholder={String(pageSize)} />
          </SelectTrigger>
          <SelectContent className="text-xs min-w-18">
            <SelectItem value="10">10</SelectItem>
            <SelectItem value="25">25</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Showing count indicator */}
      <div className="text-[11px]">
        Showing <strong className="font-semibold text-zinc-900">{startItem}</strong> to{" "}
        <strong className="font-semibold text-zinc-900">{endItem}</strong> of{" "}
        <strong className="font-semibold text-zinc-900">{totalItems}</strong> entries
      </div>

      {/* Previous / Next pagination navigation */}
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-zinc-500 mr-2">
          Page {safeCurrentPage} of {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1}
          className="h-8 w-8 p-0 border-zinc-200 cursor-pointer disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onPageChange(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= totalPages}
          className="h-8 w-8 p-0 border-zinc-200 cursor-pointer disabled:opacity-40"
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
