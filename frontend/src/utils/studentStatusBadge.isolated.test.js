import { describe, it, expect } from "vitest";
import {
  STUDENT_STATUS_OPTIONS,
  assignmentMatchesStatusFilter,
  collectStudentAssignmentStatusIds,
  getActivityStatus,
  getPrimarySubmissionStatus,
} from "./studentStatusBadge";

describe("studentStatusBadge mapping", () => {
  it("omits In Progress and Completed from the status filter dropdown", () => {
    const ids = STUDENT_STATUS_OPTIONS.map((option) => option.id);
    expect(ids).toEqual([
      "all",
      "submitted",
      "published",
      "active",
      "deactive",
      "pending",
    ]);
    expect(ids).not.toContain("in_progress");
    expect(ids).not.toContain("completed");
  });

  it("marks active + pending for an open unsubmitted assignment", () => {
    const asgn = {
      startDate: new Date(Date.now() - 86_400_000).toISOString(),
      deadline: new Date(Date.now() + 86_400_000).toISOString(),
      isSubmitted: false,
      status: "pending",
    };
    const ids = collectStudentAssignmentStatusIds(asgn);
    expect(ids).toContain("active");
    expect(ids).toContain("pending");
    expect(ids).not.toContain("submitted");
    expect(getPrimarySubmissionStatus(asgn).label).toBe("Pending");
    expect(getActivityStatus(asgn).label).toBe("Active");
  });

  it("matches OR across multi-status filters", () => {
    const asgn = {
      startDate: new Date(Date.now() - 86_400_000).toISOString(),
      deadline: new Date(Date.now() + 86_400_000).toISOString(),
      isSubmitted: true,
      submissionId: "s1",
      status: "submitted",
    };
    expect(assignmentMatchesStatusFilter(asgn, "all")).toBe(true);
    expect(assignmentMatchesStatusFilter(asgn, "submitted")).toBe(true);
    expect(assignmentMatchesStatusFilter(asgn, "in_progress")).toBe(true);
    expect(assignmentMatchesStatusFilter(asgn, "active")).toBe(true);
    expect(assignmentMatchesStatusFilter(asgn, "published")).toBe(false);
  });

  it("treats published results as published + completed + submitted", () => {
    const asgn = {
      status: "PUBLISHED",
      isSubmitted: true,
      submissionId: "s2",
      aiPublished: true,
      deadline: new Date(Date.now() + 86_400_000).toISOString(),
      startDate: new Date(Date.now() - 86_400_000).toISOString(),
    };
    const ids = collectStudentAssignmentStatusIds(asgn);
    expect(ids).toEqual(
      expect.arrayContaining(["published", "completed", "submitted", "active"])
    );
    expect(getPrimarySubmissionStatus(asgn).label).toBe("Published");
  });
});
