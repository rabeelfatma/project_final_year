import { describe, it, expect } from "vitest";
import {
  CONTENT_CHECK_TYPES,
  canRunContentCheck,
  describeContentCheckRequirements,
  mergeContentCheckHistory,
  filterContentCheckHistory,
  filterEvaluationHistory,
  deriveAssignmentContentCheckStatus,
  contentCheckTypeLabel,
} from "./contentCheckSelection";

describe("contentCheckSelection helpers", () => {
  it("requires assignment selection and a valid check type", () => {
    expect(
      describeContentCheckRequirements({
        assignmentIds: [],
        checkType: CONTENT_CHECK_TYPES.PLAGIARISM,
      })
    ).toMatch(/assignment/i);
    expect(
      canRunContentCheck({
        assignmentIds: ["a1"],
        checkType: CONTENT_CHECK_TYPES.BOTH,
      })
    ).toBe(true);
    expect(contentCheckTypeLabel(CONTENT_CHECK_TYPES.AI_DETECTION)).toMatch(
      /AI Detection/
    );
  });

  it("merges plagiarism and AI detection rows by runId without inventing scores", () => {
    const merged = mergeContentCheckHistory({
      plagiarismChecks: [
        {
          _id: "p1",
          runId: "run-1",
          submission: "s1",
          assignment: "a1",
          assignmentTitle: "Essay",
          student: { name: "Ada" },
          status: "provider_not_connected",
          similarityPercent: 44,
          checkKind: "both",
          requestedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
      aiDetectionChecks: [
        {
          _id: "d1",
          runId: "run-1",
          submission: "s1",
          assignment: "a1",
          assignmentTitle: "Essay",
          student: { name: "Ada" },
          status: "provider_not_connected",
          aiProbability: 91,
          checkKind: "both",
          requestedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0].checkType).toBe(CONTENT_CHECK_TYPES.BOTH);
    expect(merged[0].similarityPercent).toBeNull();
    expect(merged[0].aiProbability).toBeNull();
    expect(merged[0].status).toBe("provider_not_connected");
  });

  it("filters content check and evaluation history without fabricating rows", () => {
    const content = filterContentCheckHistory({
      rows: [
        {
          assignment: "a1",
          assignmentTitle: "Midterm",
          student: { name: "Bob" },
          checkType: CONTENT_CHECK_TYPES.PLAGIARISM,
          status: "completed",
        },
      ],
      checkTypeFilter: CONTENT_CHECK_TYPES.AI_DETECTION,
    });
    expect(content).toHaveLength(0);

    const evals = filterEvaluationHistory({
      evaluations: [
        {
          assignmentId: "a1",
          assignmentTitle: "Lab",
          student: { name: "Cara" },
          publicationStatus: "unpublished",
          status: "AI_GRADED",
        },
      ],
      statusFilter: "published",
    });
    expect(evals).toHaveLength(0);
  });

  it("derives assignment content-check status from real rows only", () => {
    expect(
      deriveAssignmentContentCheckStatus("a1", {
        plagiarismChecks: [],
        aiDetectionChecks: [],
      })
    ).toBe("not_checked");
    expect(
      deriveAssignmentContentCheckStatus("a1", {
        plagiarismChecks: [
          {
            assignment: "a1",
            status: "processing",
            requestedAt: "2026-01-03T00:00:00.000Z",
          },
        ],
        aiDetectionChecks: [],
      })
    ).toBe("in_progress");
  });

  it("Both-mode completed history keeps independent AI and plagiarism scores", () => {
    const merged = mergeContentCheckHistory({
      plagiarismChecks: [
        {
          _id: "p-ok",
          runId: "run-both",
          submission: "s1",
          assignment: "a1",
          assignmentTitle: "Lab",
          student: { name: "Isolated Student" },
          status: "completed",
          similarityPercent: 41,
          checkKind: "both",
          reportAvailable: true,
          requestedAt: "2026-12-08T00:00:00.000Z",
        },
      ],
      aiDetectionChecks: [
        {
          _id: "a-ok",
          runId: "run-both",
          submission: "s1",
          assignment: "a1",
          assignmentTitle: "Lab",
          student: { name: "Isolated Student" },
          status: "completed",
          aiProbability: 72,
          checkKind: "both",
          reportAvailable: true,
          requestedAt: "2026-12-08T00:00:00.000Z",
        },
      ],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0].checkType).toBe(CONTENT_CHECK_TYPES.BOTH);
    expect(merged[0].aiProbability).toBe(72);
    expect(merged[0].similarityPercent).toBe(41);
    expect(merged[0].aiDetectionCheckId).toBe("a-ok");
    expect(merged[0].plagiarismCheckId).toBe("p-ok");
    expect(merged[0].status).toBe("completed");
  });

  it("partial failure history keeps successful AI score while plagiarism stays failed", () => {
    const merged = mergeContentCheckHistory({
      plagiarismChecks: [
        {
          _id: "p-fail",
          runId: "run-partial",
          submission: "s1",
          assignment: "a1",
          status: "failed",
          similarityPercent: null,
          checkKind: "both",
          requestedAt: "2026-12-08T00:00:00.000Z",
        },
      ],
      aiDetectionChecks: [
        {
          _id: "a-ok",
          runId: "run-partial",
          submission: "s1",
          assignment: "a1",
          status: "completed",
          aiProbability: 72,
          checkKind: "both",
          requestedAt: "2026-12-08T00:00:00.000Z",
        },
      ],
    });
    expect(merged[0].checkType).toBe(CONTENT_CHECK_TYPES.BOTH);
    expect(merged[0].aiProbability).toBe(72);
    expect(merged[0].similarityPercent).toBeNull();
    expect(merged[0].status).toBe("failed");
  });
});
