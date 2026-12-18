import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Teacher-dashboard-only list footer pagination.
 * Compact Previous / Next with "Showing a–b of n" meta.
 */
export default function TeacherPagination({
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
      className={`teacher-pagination${className ? ` ${className}` : ""}`}
      data-testid={testId}
    >
      <p className="teacher-pagination__meta">
        Showing {from}–{to} of {total}
      </p>
      <div className="teacher-pagination__controls">
        <button
          type="button"
          className="teacher-pagination__btn"
          disabled={prevDisabled}
          onClick={() => {
            if (!prevDisabled) onPrevious?.();
          }}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          Previous
        </button>
        <span className="teacher-pagination__page">
          {current} / {pages}
        </span>
        <button
          type="button"
          className="teacher-pagination__btn"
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
