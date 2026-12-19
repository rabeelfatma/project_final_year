import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Student-dashboard-only list footer pagination.
 * Compact Previous / Next with "Showing a–b of n" meta.
 * Always visible (including a single page: "1 / 1", both buttons disabled).
 */
export default function StudentPagination({
  from = 0,
  to = 0,
  total = 0,
  page = 1,
  totalPages = 1,
  onPrevious,
  onNext,
  className = "",
  testId,
}) {
  const pages = Math.max(1, Number(totalPages) || 1);
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  const prevDisabled = current <= 1;
  const nextDisabled = current >= pages;

  return (
    <div
      className={`student-pagination${className ? ` ${className}` : ""}`}
      data-testid={testId}
    >
      <p className="student-pagination__meta">
        Showing {from}–{to} of {total}
      </p>
      <div className="student-pagination__controls">
        <button
          type="button"
          className="student-pagination__btn"
          disabled={prevDisabled}
          onClick={() => {
            if (!prevDisabled) onPrevious?.();
          }}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          Previous
        </button>
        <span className="student-pagination__page">
          {current} / {pages}
        </span>
        <button
          type="button"
          className="student-pagination__btn"
          disabled={nextDisabled}
          onClick={() => {
            if (!nextDisabled) onNext?.();
          }}
          aria-label="Next page"
        >
          Next
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
