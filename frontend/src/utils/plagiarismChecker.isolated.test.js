/**
 * Content Check / provider-agnostic checker UI contracts (source inspection).
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const teacherDash = fs.readFileSync(
  path.join(root, "pages/dashboards/TeacherDashboard.jsx"),
  "utf8"
);
const teacherService = fs.readFileSync(
  path.join(root, "services/teacherService.js"),
  "utf8"
);
const appFull = fs.readFileSync(
  path.resolve(root, "../../backend/appFull.js"),
  "utf8"
);
const plagiarismRoutes = fs.readFileSync(
  path.resolve(root, "../../backend/routes/plagiarismRoutes.js"),
  "utf8"
);
const plagiarismProvider = fs.readFileSync(
  path.resolve(root, "../../backend/services/plagiarismProvider.js"),
  "utf8"
);
const aiDetectionRoutes = fs.readFileSync(
  path.resolve(root, "../../backend/routes/aiDetectionRoutes.js"),
  "utf8"
);

describe("Content Check hub (AI Detection & Plagiarism)", () => {
  it("exposes Content Check and separate history sidebar pages", () => {
    expect(teacherDash).toMatch(/Content Check \(AI Detection & Plagiarism\)/);
    expect(teacherDash).toMatch(/Content Check History/);
    expect(teacherDash).toMatch(/AI Evaluation History/);
    expect(teacherDash).toMatch(/openPlagiarismTab/);
    expect(teacherDash).toMatch(/activeTab === ['"]contentCheck['"]/);
    expect(teacherDash).toMatch(/activeTab === ['"]contentCheckHistory['"]/);
    expect(teacherDash).toMatch(/activeTab === ['"]aiEvaluationHistory['"]/);
  });

  it("uses one check-type selector and never invents scores", () => {
    expect(teacherDash).toMatch(/CONTENT_CHECK_TYPES/);
    expect(teacherDash).toMatch(/AI Detection/);
    expect(teacherDash).toMatch(/Plagiarism Check/);
    expect(teacherDash).toMatch(/CONTENT_CHECK_TYPE_LABELS\[type\]/);
    expect(teacherDash).toMatch(/name=["']content-check-type["']/);
    expect(teacherDash).toMatch(/Run Check/);
    expect(teacherDash).toMatch(/Select All/);
    expect(teacherDash).toMatch(/Deselect All/);
    expect(teacherDash).toMatch(/Delete Assignment/);
    expect(teacherDash).toMatch(
      /No plagiarism provider is connected\. Configure a supported provider to enable plagiarism checks/
    );
    expect(teacherDash).toMatch(
      /No AI detection provider is connected\. Configure a supported provider to enable AI detection checks/
    );
    expect(teacherDash).not.toMatch(/Turnitin/i);
    expect(teacherDash).not.toMatch(/Local text-shingle similarity/);
    expect(teacherDash).not.toMatch(/plagiarismResults/);
  });

  it("keeps history off the Content Check page and wires provider APIs", () => {
    // History table lives on Content Check History tab, not embedded under Run Check.
    expect(teacherDash).toMatch(/Content Check History/);
    expect(teacherDash).toMatch(/getEvaluationHistory/);
    expect(teacherService).toMatch(/getPlagiarismProviderStatus/);
    expect(teacherService).toMatch(/getAiDetectionProviderStatus/);
    expect(teacherService).toMatch(/\/ai-detection\/provider-status/);
    expect(teacherService).toMatch(/\/teacher\/evaluation-history/);
    expect(teacherService).not.toMatch(/VITE_TURNITIN|VITE_PLAGIARISM_API_KEY/);
    expect(plagiarismRoutes).toMatch(/router\.get\("\/provider-status"/);
    expect(aiDetectionRoutes).toMatch(/router\.get\("\/provider-status"/);
    expect(appFull).toMatch(/app\.use\("\/api\/plagiarism", plagiarismRoutes\)/);
    expect(appFull).toMatch(/app\.use\("\/api\/ai-detection", aiDetectionRoutes\)/);
    expect(plagiarismProvider).toMatch(/PLAGIARISM_PROVIDER/);
    expect(plagiarismProvider).toMatch(/nullAdapter/);
    expect(plagiarismProvider).not.toMatch(/TURNITIN_/);
  });

  it("shows provider unavailable and preserves assignment selection helpers", () => {
    expect(teacherDash).toMatch(/Plagiarism API Unavailable|apiUnavailable/);
    expect(teacherDash).toMatch(/status === 404/);
    expect(teacherDash).toMatch(/plagiarismSelectedAssignmentIds/);
    expect(teacherDash).toMatch(/plagiarismSelectMode/);
    expect(teacherDash).toMatch(/loadPlagiarismWorkspace/);
    expect(teacherDash).toMatch(/qc-plagiarism-assignment-pagination/);
    expect(teacherDash).toMatch(/qc-content-check-history-pagination/);
    expect(teacherDash).toMatch(/qc-ai-evaluation-history-pagination/);
  });
});
