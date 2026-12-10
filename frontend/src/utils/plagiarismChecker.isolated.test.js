/**
 * Plagiarism & AI Detection UI contracts (source inspection).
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
const aiDetectionRoutes = fs.readFileSync(
  path.resolve(root, "../../backend/routes/aiDetectionRoutes.js"),
  "utf8"
);
const plagiarismProvider = fs.readFileSync(
  path.resolve(root, "../../backend/services/plagiarismProvider.js"),
  "utf8"
);

describe("Plagiarism & AI Detection hub", () => {
  it("exposes renamed sidebar pages and keeps Submissions AI evaluation", () => {
    expect(teacherDash).toMatch(/Plagiarism & AI Detection/);
    expect(teacherDash).toMatch(/Detection History/);
    expect(teacherDash).not.toMatch(/label=["']Content Check["']/);
    expect(teacherDash).not.toMatch(/AI Evaluation History/);
    expect(teacherDash).not.toMatch(/aiEvaluationHistory/);
    expect(teacherDash).toMatch(/openPlagiarismTab/);
    expect(teacherDash).toMatch(/qc-submissions-ai-panel|evaluateWithAiBulk|AI Evaluate/);
  });

  it("uses one check-type selector and report actions without inventing scores", () => {
    expect(teacherDash).toMatch(/CONTENT_CHECK_TYPES/);
    expect(teacherDash).toMatch(/name=["']content-check-type["']/);
    expect(teacherDash).toMatch(/Run Check/);
    expect(teacherDash).toMatch(/Refresh/);
    expect(teacherDash).not.toMatch(/downloadDetectionReportPdf/);
    expect(teacherDash).not.toMatch(/Download Report \(PDF\)/);
    expect(teacherDash).toMatch(/View Sapling Results/);
    expect(teacherDash).toMatch(/DetectionReportModal/);
    expect(teacherDash).toMatch(/DetectionReportModal/);
    expect(teacherDash).toMatch(/getAiDetectionReport/);
    expect(teacherDash).toMatch(/viewDetectionReportDetails/);
    expect(teacherDash).toMatch(
      /AI detection service is ready to analyze student submissions\./
    );
    expect(teacherDash).toMatch(
      /Student submissions can be checked against web sources\./
    );
    expect(teacherDash).toMatch(
      /AI detection service is currently unavailable\./
    );
    expect(teacherDash).toMatch(
      /Plagiarism check against web sources is currently unavailable\./
    );
    expect(teacherDash).not.toMatch(
      /No plagiarism provider is connected\. Configure a supported provider to enable plagiarism checks/
    );
    expect(teacherDash).not.toMatch(
      /No AI detection provider is connected\. Configure a supported provider to enable AI detection checks/
    );
    expect(teacherDash).not.toMatch(/AI Detection Provider Connected/);
    expect(teacherDash).not.toMatch(/Plagiarism Provider Connected/);
    // Score notifications remain on Detection History only — not QC Sapling PDF exports.
    expect(teacherDash).toMatch(/Notify AI scores/);
    expect(teacherDash).toMatch(/Notify Plagiarism scores/);
    expect(teacherDash).toMatch(/Notify Combined scores/);
    expect(teacherDash).not.toMatch(/label=["']Send Report["']/);
    expect(teacherDash).not.toMatch(/Download Report \(PDF\)/);
    expect(teacherDash).not.toMatch(/Turnitin/i);
  });

  it("hides Access denied role banners and keeps Refresh + Run Check on the checker page", () => {
    expect(teacherDash).toMatch(/isRoleAccessDeniedMessage/);
    expect(teacherDash).toMatch(/Access denied for role:/i);
    expect(teacherDash).toMatch(/loadPlagiarismWorkspace\(\);\s*loadSimilarityHub\(\);/);
    expect(teacherDash).toMatch(/onClick=\{handlePlagiarismCheck\}/);
    expect(teacherDash).toMatch(/disabled=\{checkingPlagiarism\}/);
  });

  it("wires provider APIs and detection-report send without client secrets", () => {
    expect(teacherService).toMatch(/getPlagiarismProviderStatus/);
    expect(teacherService).toMatch(/getAiDetectionProviderStatus/);
    expect(teacherService).toMatch(/detection-reports\/send/);
    expect(teacherService).not.toMatch(/VITE_TURNITIN|VITE_PLAGIARISM_API_KEY/);
    expect(plagiarismRoutes).toMatch(/router\.get\("\/provider-status"/);
    expect(aiDetectionRoutes).toMatch(/router\.get\("\/provider-status"/);
    expect(appFull).toMatch(/app\.use\("\/api\/plagiarism", plagiarismRoutes\)/);
    expect(appFull).toMatch(/app\.use\("\/api\/ai-detection", aiDetectionRoutes\)/);
    expect(plagiarismProvider).toMatch(/nullAdapter/);
  });

  it("keeps Detection History paginated separately from the main checker page", () => {
    expect(teacherDash).toMatch(/qc-content-check-history-pagination/);
    expect(teacherDash).toMatch(/qc-plagiarism-assignment-pagination/);
    expect(teacherDash).toMatch(/activeTab === ['"]contentCheckHistory['"]/);
  });
});
