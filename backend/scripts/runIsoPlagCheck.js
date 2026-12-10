/**
 * Login as iso teacher and run plagiarism check against isolated backend.
 * Prints sanitized provider outcome only (no keys, URLs, or student text).
 */
const BASE = process.env.ISO_API_BASE || "http://127.0.0.1:5000/api";
const TEACHER_EMAIL = "iso.teacher.plag@quickcheck.local";
const TEACHER_PASSWORD = "IsoPlag#2026";
const ASSIGNMENT_ID = process.env.ISO_ASSIGNMENT_ID || "6b1ad9709029b58df95fd72d";
const SUBMISSION_ID = process.env.ISO_SUBMISSION_ID || "6b1ad9709029b58df95fd72f";

async function main() {
  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEACHER_EMAIL, password: TEACHER_PASSWORD }),
  });
  const loginBody = await loginRes.json().catch(() => ({}));
  if (!loginRes.ok) {
    console.log(
      JSON.stringify({
        event: "iso_login_failed",
        status: loginRes.status,
        code: loginBody.code || null,
        message: String(loginBody.message || "").slice(0, 160),
      })
    );
    process.exit(1);
  }
  const token = loginBody.token || loginBody.accessToken || loginBody?.data?.token;
  if (!token) {
    console.log(
      JSON.stringify({
        event: "iso_login_no_token",
        keys: Object.keys(loginBody || {}),
      })
    );
    process.exit(1);
  }

  const createRes = await fetch(`${BASE}/plagiarism/checks`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      assignmentId: ASSIGNMENT_ID,
      submissionIds: [SUBMISSION_ID],
      mode: "external_sources",
    }),
  });
  const createBody = await createRes.json().catch(() => ({}));
  const check = Array.isArray(createBody.checks) ? createBody.checks[0] : null;
  console.log(
    JSON.stringify({
      event: "iso_plag_create",
      httpStatus: createRes.status,
      success: Boolean(createBody.success),
      code: createBody.code || null,
      message: createBody.message
        ? String(createBody.message).slice(0, 160)
        : null,
      checkId: check?._id || null,
      checkStatus: check?.status || null,
      similarityPercent: check?.similarityPercent ?? null,
      reportAvailable: check?.reportAvailable ?? null,
      // list DTO must not include hostedReport
      leakedHostedInList: Boolean(
        check?.providerMeta?.hostedReport || check?.openUrl || check?.reportEvidence
      ),
    })
  );

  if (!check?._id) process.exit(createRes.ok ? 0 : 1);

  const reportRes = await fetch(`${BASE}/plagiarism/checks/${check._id}/report`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const reportBody = await reportRes.json().catch(() => ({}));
  const report = reportBody.report || {};
  const hostedErr = report.summary?.hostedReportError || null;
  console.log(
    JSON.stringify({
      event: "iso_plag_report",
      httpStatus: reportRes.status,
      hasOpenUrl: Boolean(report.openUrl && /^https:\/\//i.test(String(report.openUrl))),
      openUrlHost: report.openUrl
        ? (() => {
            try {
              return new URL(String(report.openUrl)).hostname;
            } catch {
              return "invalid";
            }
          })()
        : null,
      reportSkipReason: report.summary?.reportSkipReason || null,
      createReportRequested: report.summary?.createReportRequested ?? null,
      createReportAccepted: report.summary?.createReportAccepted ?? null,
      hostedReportErrorStatus: hostedErr?.status ?? null,
      hostedReportErrorCode: hostedErr?.code ?? null,
      hostedReportErrorMessage: hostedErr?.message
        ? String(hostedErr.message).slice(0, 180)
        : null,
      similarityPercent: report.summary?.similarityPercent ?? null,
      matchedSourcesCount: Array.isArray(report.matchedSources)
        ? report.matchedSources.length
        : 0,
      limitationsMentionHosted: Array.isArray(report.limitations)
        ? report.limitations.some((l) => /hosted|create_report/i.test(String(l)))
        : false,
    })
  );

  const origRes = await fetch(
    `${BASE}/plagiarism/checks/${check._id}/original-report`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const origBody = await origRes.json().catch(() => ({}));
  console.log(
    JSON.stringify({
      event: "iso_plag_original_report",
      httpStatus: origRes.status,
      code: origBody.code || null,
      failureCategory: origBody.failureCategory || null,
      message: origBody.message ? String(origBody.message).slice(0, 200) : null,
      hasEmbedToken: Boolean(origBody.embedToken),
      hasFramePath: Boolean(origBody.framePath),
      providerErrorStatus: origBody.providerError?.status ?? null,
    })
  );
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      event: "iso_plag_script_failed",
      message: String(err.message || err).slice(0, 200),
    })
  );
  process.exit(1);
});
