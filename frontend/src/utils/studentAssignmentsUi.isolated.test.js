import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dash = fs.readFileSync(
  path.resolve(__dirname, "../pages/dashboards/StudentDashboard.jsx"),
  "utf8"
);
const css = fs.readFileSync(
  path.resolve(__dirname, "../index.css"),
  "utf8"
);

describe("Student assignment boxes shared layout", () => {
  it("uses one AssignmentCard for Overview and My Assignments", () => {
    expect(dash).toContain("function AssignmentCard(");
    expect(dash.match(/<AssignmentCard\b/g)?.length).toBeGreaterThanOrEqual(2);
    expect(dash).toContain("qc-asgn-box-list");
  });

  it("keeps full Start/Due dates visible with wider title column", () => {
    expect(css).toMatch(
      /grid-template-columns:\s*40px\s+minmax\(160px,\s*1\.5fr\)\s+minmax\(140px,\s*1fr\)\s+minmax\(140px,\s*1fr\)\s+max-content\s+32px/
    );
    expect(css).toMatch(/\.qc-asgn-box__date[\s\S]*?font-size:\s*10\.5px/);
    expect(css).toMatch(/\.qc-asgn-box__date[\s\S]*?white-space:\s*nowrap/);
    expect(css).toMatch(/\.qc-asgn-box__date[\s\S]*?overflow:\s*visible/);
    expect(css).not.toMatch(/\.qc-asgn-box__date\{[^}]*text-overflow:\s*ellipsis/);
  });

  it("adds question file Share and Print overflow actions", () => {
    expect(dash).toContain('label: "Download question file"');
    expect(dash).toContain("printQuestionFile");
    expect(dash).toContain("shareQuestionFile");
  });

  it("uses clickable file blocks that open the in-app preview", () => {
    expect(dash).toContain("qc-asgn-box__file-link");
    expect(dash).not.toContain("qc-asgn-box__view");
    expect(dash).toContain("openProtectedPreview");
    expect(dash).not.toContain("openProtectedFileInNewTab");
    expect(dash).not.toContain('target="_blank"');
  });

  it("exposes My Assignments sort and status selects without Manage", () => {
    expect(dash).toContain("qc-toolbar-select");
    expect(dash).toContain("Due date: Earliest first");
    expect(dash).toContain("STUDENT_STATUS_OPTIONS");
    expect(dash).not.toContain('buttonLabel="Manage"');
  });

  it("places Submit before status badges on the right", () => {
    expect(dash).toContain("CircleMinus");
    expect(dash).toContain("<FileUp size={13}");
    expect(dash).toMatch(
      /qc-asgn-box__badges[\s\S]*?\{submitControl\}[\s\S]*?<StatusBadge status=\{activityStatus\}/
    );
    expect(dash).toMatch(/const submitControl = canUpload \?/);
    expect(css).toMatch(/\.qc-asgn-box__submit[\s\S]*?height:\s*26px/);
    expect(css).toMatch(/\.qc-asgn-box__badges[\s\S]*?align-items:\s*center/);
    expect(css).toMatch(/\.qc-asgn-box\s*\{[\s\S]*?min-height:\s*86px/);
  });
});
