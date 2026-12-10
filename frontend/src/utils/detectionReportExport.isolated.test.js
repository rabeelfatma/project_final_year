import { describe, it, expect } from "vitest";
import {
  buildDetectionReportModel,
  formatPercentDisplay,
} from "./detectionReportExport";

describe("detectionReportExport", () => {
  it("never invents completed percentages from incomplete checks", () => {
    const model = buildDetectionReportModel(
      {
        assignmentTitle: "Essay",
        student: { name: "Ada" },
        status: "provider_not_connected",
        aiProbability: 91,
        similarityPercent: 44,
        aiRow: { status: "provider_not_connected", aiProbability: 91, provider: "none" },
        plagiarismRow: {
          status: "provider_not_connected",
          similarityPercent: 44,
          provider: "none",
        },
      },
      "combined"
    );
    expect(model.aiProbability).toBe("N/A");
    expect(model.similarityPercent).toBe("N/A");
    expect(model.canClaimSuccess).toBe(false);
    expect(formatPercentDisplay(87, "provider_not_connected")).toBe("Unavailable");
    expect(formatPercentDisplay(87, "completed")).toBe("87%");
    expect(formatPercentDisplay(12, null)).toBe("Not checked");
    expect(formatPercentDisplay(12, "processing")).toBe("Pending");
    expect(formatPercentDisplay(12, "failed")).toBe("Failed");
  });

  it("exposes completed provider percentages only", () => {
    const model = buildDetectionReportModel(
      {
        assignmentTitle: "Lab",
        student: { name: "Bob" },
        status: "completed",
        aiProbability: 87,
        similarityPercent: 32,
        aiRow: { status: "completed", aiProbability: 87, provider: "vendor" },
        plagiarismRow: {
          status: "completed",
          similarityPercent: 32,
          provider: "vendor",
          matchedSources: [{ title: "Source A", percent: 10 }],
        },
      },
      "combined"
    );
    expect(model.aiProbability).toBe("87%");
    expect(model.similarityPercent).toBe("32%");
    expect(model.canClaimSuccess).toBe(true);
    expect(model.matchedSources).toHaveLength(1);
  });
});
