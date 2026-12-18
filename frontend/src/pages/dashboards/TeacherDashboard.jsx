import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layout, PlusCircle, BookOpen, ClipboardCheck, Users, RotateCcw,
  Loader2, FileUp, X, CheckCircle, TrendingUp, Download,
  ShieldCheck, Clock, Trash2, Edit3, Sparkles, MessageSquare,
  Send, Eye, AlertCircle, ShieldAlert, FileText, Archive,
  Layers, Folder, CalendarDays, Search,
  ExternalLink, RefreshCw, History, Printer, Share2, ChevronDown
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend
} from 'recharts';
import './TeacherDashboard.css';
import teacherService from '../../services/teacherService';
import SidebarControls from '../../components/common/SidebarControls';
import DashboardNavShell from '../../components/common/DashboardNavShell';
import DashboardNavItem from '../../components/common/DashboardNavItem';
import DashboardTopBar from '../../components/common/DashboardTopBar';
import AIChatbot from '../../components/common/AIChatbot';
import MessagePanel from '../../components/common/MessagePanel';
import OverflowMenu from '../../components/ui/OverflowMenu';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import DetectionReportModal from '../../components/detection/DetectionReportModal';
import ProfilePage from '../account/ProfilePage';
import SettingsPage from '../account/SettingsPage';
import TeacherPagination from './TeacherPagination';
import WelcomeHeader from '../../components/common/WelcomeHeader';
import { downloadProtectedFile, openProtectedPreview } from '../../services/fileService';
import StatusBadge from '../../components/ui/StatusBadge';
import {
  ACADEMIC_ACCEPT,
  assertAcademicFile,
  uploadDurableFile,
  appendDurableFields,
} from '../../services/r2UploadService';
import {
  normalizeAssignmentId,
  toggleAssignmentSelection,
  isAssignmentSelected,
} from '../../utils/assignmentSelection';
import {
  filterAssignmentsByShelf,
  shelfAfterArchive,
  shelfAfterUnarchive,
} from '../../utils/assignmentShelf';
import {
  validateAssignmentFormFields,
  datetimeLocalToIso,
  suggestStartDatetimeLocal,
  utcIsoToKarachiDatetimeLocal,
  assignmentCreatedMessage,
} from '../../utils/assignmentFieldValidation';
import { validateAcademicContent, referenceFileSelectionError } from '../../utils/academicFileContent';
import { createSubmitLock } from '../../utils/submitLock';
import {
  filterSubmissionsForAssignment,
  describeNetworkOrApiError,
  normalizePlagiarismAssignmentId,
  toggleIdSelection,
  selectAllAssignmentIds,
  isIdSelected,
  filterPlagiarismAssignments,
  PLAGIARISM_MODES,
} from '../../utils/plagiarismSelection';
import {
  CONTENT_CHECK_TYPES,
  CONTENT_CHECK_TYPE_LABELS,
  contentCheckTypeLabel,
  describeContentCheckRequirements,
  mergeContentCheckHistory,
  filterContentCheckHistory,
  summarizeAssignmentDetectionScores,
  summarizeSubmissionDetectionScores,
} from '../../utils/contentCheckSelection';
import {
  TEACHER_STATUS,
  SUBMISSION_STATUS_FILTER_OPTIONS,
  DETECTION_STATUS_FILTER_OPTIONS,
  HISTORY_STATUS_FILTER_OPTIONS,
  EVALUATION_HISTORY_STATUS_FILTER_OPTIONS,
  mapTeacherSubmissionStatus,
  mapTeacherHistoryStatus,
  deriveTeacherDetectionPairStatus,
  teacherStatusMatchesFilter,
  teacherStatusFilterLabel,
  getTeacherStatusMeta,
  teacherStatusPillClass,
  teacherSubmissionPillClass,
} from './teacherStatusConfig';
import {
  filterSaplingEligibleSubmissions,
  filterAssignmentsWithEligibleSubmissions,
  buildEligibleDetectionSubmissionRows,
  SAPLING_NO_ELIGIBLE_MESSAGE,
  SAPLING_DETECTION_EXTENSIONS,
  saplingSupportedExtensionsLabel,
} from '../../utils/saplingDetectionSelection';
import { formatPercentDisplay } from '../../utils/detectionReportExport';
import {
  extractDetailedDetectionReport,
  hydrateDetailedDetectionReportFromCheck,
} from '../../utils/detectionReportEvidence';
import {
  downloadTeacherReviewResultPdf,
  printTeacherReviewResult,
  shareTeacherReviewResult,
  teacherReviewHasExportableReport,
} from '../../utils/teacherReviewResultExport';
import {
  submissionsTotalPages,
  clampSubmissionPage,
  goToPreviousSubmissionPage,
  goToNextSubmissionPage,
  submissionPageMeta,
} from '../../utils/submissionsPagination';
import { buildFileMeta } from '../../utils/fileMetaDisplay';
import {
  assignmentFileTypeBadgeLabelLen,
  getFileTypeMeta,
} from '../../utils/assignmentFileTypeMeta';

function newContentCheckRunId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function StatCard({ label, value, icon }) {
  const [selected, setSelected] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setSelected((current) => !current)}
      aria-pressed={selected}
      className="qc-stat-card teacher-box relative"
    >
      <div className="flex justify-between items-start mb-3">
        <div className="p-2 rounded-qc border transition-colors" style={{borderColor: selected ? 'var(--accent)' : 'var(--border)', color: selected ? 'var(--accent)' : 'var(--muted)'}}>{icon}</div>
      </div>
      <p className="qc-stat-label">{label}</p>
      <h3 className="qc-stat-value">{value || 0}</h3>
    </button>
  );
}

function LegendItem({ color, label }) {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold theme-muted">
      <div className={`w-2 h-2 rounded-full ${color}`}></div> {label}
    </div>
  );
}

function NoDataMessage({ icon, message }) {
  return (
    <div className="qc-card qc-empty teacher-box w-full">
      <div className="mx-auto mb-3 opacity-30 flex justify-center">{icon}</div>
      <p>{message}</p>
    </div>
  );
}

function CustomPieTooltip({ active, payload }) {
  if (active && payload && payload.length) {
    return (
      <div className="theme-card border rounded-xl px-4 py-3 shadow-xl">
        <p className="text-white font-black text-xs uppercase tracking-widest">{payload[0].name}</p>
        <p className="text-sky-400 font-black text-xl">{payload[0].value}</p>
      </div>
    );
  }
  return null;
}

// ─── Main Component ────────────────────────────────────────────
export default function TeacherDashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const multimediaInputRef = useRef(null);

  const [activeTab, setActiveTab]               = useState('dashboard');
  const [shellView, setShellView]               = useState('main');
  const [loading, setLoading]                   = useState(true);
  const [editingId, setEditingId]               = useState(null);
  const [stats, setStats]                       = useState({ totalCreated: 0, totalStudents: 0, pendingCount: 0, completedCount: 0 });
  const [assignments, setAssignments]           = useState([]);
  const [students, setStudents]                 = useState([]);
  const [submissions, setSubmissions]           = useState([]);
  const [selectedSubmissions, setSelectedSubmissions] = useState([]);
  const [selectSubmissionsMode, setSelectSubmissionsMode] = useState(false);
  const [submissionSearch, setSubmissionSearch] = useState('');
  const [submissionAssignmentFilter, setSubmissionAssignmentFilter] = useState('all');
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState('all');
  const [submissionPage, setSubmissionPage] = useState(1);
  const SUBMISSIONS_PAGE_SIZE = 10;
  const [assignmentPage, setAssignmentPage] = useState(1);
  const ASSIGNMENTS_PAGE_SIZE = 10;
  const submissionsListRef = useRef(null);
  const assignmentsListRef = useRef(null);
  const plagiarismListRef = useRef(null);
  const historyListRef = useRef(null);
  const [selectedAssignments, setSelectedAssignments] = useState([]);
  const [manageAssignments, setManageAssignments] = useState(false);
  /** Active list = non-archived (active + legacy deactive). Archived = status archived only. */
  const [assignmentShelf, setAssignmentShelf] = useState('active');
  const [selectedQuestionAssignments, setSelectedQuestionAssignments] = useState([]);
  /** Shown when AI Evaluate is clicked: Include Question File? Yes / No */
  const [aiQuestionFilePrompt, setAiQuestionFilePrompt] = useState(null);
  const [aiLoading, setAiLoading]               = useState(false);
  const [isPublishing, setIsPublishing]         = useState(false);
  const [reviewModalOpen, setReviewModalOpen]   = useState(false);
  const [selectedReview, setSelectedReview]     = useState(null);
  const [manualScore, setManualScore]           = useState('');
  const [teacherNote, setTeacherNote]           = useState('');
  const [aiInstructions, setAiInstructions]     = useState('');
  const [multimediaFiles, setMultimediaFiles]   = useState([]);
  const [savingEval, setSavingEval]             = useState(false);
  // Teacher chooses what detection reports the student can see (default both shared).
  const [shareAiReport, setShareAiReport]       = useState(true);
  const [reviewContent, setReviewContent]       = useState({ loading: false, text: '', strengths: [], improvements: [] });
  const [reviewExportBusy, setReviewExportBusy] = useState('');
  const [detectionReportViewer, setDetectionReportViewer] = useState({
    open: false,
    loading: false,
    error: '',
    reportKind: 'ai',
    report: null,
  });
  const [checkingPlagiarism, setCheckingPlagiarism] = useState(false);
  const [contentCheckType, setContentCheckType] = useState(CONTENT_CHECK_TYPES.PLAGIARISM);
  const [plagiarismProvider, setPlagiarismProvider] = useState(null);
  const [aiDetectionProvider, setAiDetectionProvider] = useState(null);
  const [plagiarismAssignmentFilter, setPlagiarismAssignmentFilter] = useState('all');
  const [plagiarismStatusFilter, setPlagiarismStatusFilter] = useState('all');
  const [plagiarismSearch, setPlagiarismSearch] = useState('');
  const [plagiarismSelectMode, setPlagiarismSelectMode] = useState(false);
  const [plagiarismSelectedAssignmentIds, setPlagiarismSelectedAssignmentIds] = useState([]);
  const [plagiarismCheckProgress, setPlagiarismCheckProgress] = useState('');
  const [plagiarismAssignmentPage, setPlagiarismAssignmentPage] = useState(1);
  const [plagiarismHistoryPage, setPlagiarismHistoryPage] = useState(1);
  const [clearingPlagiarismHistory, setClearingPlagiarismHistory] = useState(false);
  const [plagiarismHistoryNotice, setPlagiarismHistoryNotice] = useState('');
  const [contentHistoryCheckTypeFilter, setContentHistoryCheckTypeFilter] = useState('all');
  const [contentHistoryAssignmentFilter, setContentHistoryAssignmentFilter] = useState('all');
  const [contentHistoryStatusFilter, setContentHistoryStatusFilter] = useState('all');
  const [contentHistorySearch, setContentHistorySearch] = useState('');
  const [contentHistoryPage, setContentHistoryPage] = useState(1);
  const [deletingDetectionHistoryId, setDeletingDetectionHistoryId] = useState('');
  const [sendingDetectionReports, setSendingDetectionReports] = useState(false);
  const [evaluationHistoryItems, setEvaluationHistoryItems] = useState([]);
  const [evaluationHistoryLoading, setEvaluationHistoryLoading] = useState(false);
  const [evaluationHistoryError, setEvaluationHistoryError] = useState('');
  const [evaluationHistorySearch, setEvaluationHistorySearch] = useState('');
  const [evaluationHistoryAssignmentFilter, setEvaluationHistoryAssignmentFilter] = useState('all');
  const [evaluationHistoryStatusFilter, setEvaluationHistoryStatusFilter] = useState('all');
  const [evaluationHistoryPage, setEvaluationHistoryPage] = useState(1);
  const [evaluationHistoryTotal, setEvaluationHistoryTotal] = useState(0);
  const [evaluationHistoryTotalPages, setEvaluationHistoryTotalPages] = useState(0);
  const [clearingEvaluationHistory, setClearingEvaluationHistory] = useState(false);
  const [deletingEvaluationHistoryId, setDeletingEvaluationHistoryId] = useState('');
  const [evaluationFeedbackRow, setEvaluationFeedbackRow] = useState(null);
  const evaluationHistoryListRef = useRef(null);
  const EVALUATION_HISTORY_PAGE_SIZE = 10;
  const PLAGIARISM_ASSIGNMENT_PAGE_SIZE = 10;
  const CONTENT_HISTORY_PAGE_SIZE = 10;
  const [plagiarismAssignmentsList, setPlagiarismAssignmentsList] = useState([]);
  const [plagiarismSubmissionsList, setPlagiarismSubmissionsList] = useState([]);
  const [plagiarismDataLoading, setPlagiarismDataLoading] = useState(false);
  const [plagiarismDataError, setPlagiarismDataError] = useState('');
  /** Per-assignment independent Active/Inactive for Content Check card sections. */
  const [detectionAiEnabledById, setDetectionAiEnabledById] = useState({});
  const [detectionPlagEnabledById, setDetectionPlagEnabledById] = useState({});
  const [similarityChecks, setSimilarityChecks] = useState([]);
  const [aiDetectionChecks, setAiDetectionChecks] = useState([]);
  const [similarityLoading, setSimilarityLoading] = useState(false);
  const [similarityError, setSimilarityError] = useState('');
  const [similarityDetailId, setSimilarityDetailId] = useState(null);
  const [activePieIndex, setActivePieIndex]     = useState(null);
  const [form, setForm] = useState({ title: '', startDate: '', deadline: '', description: '', points: '', file: null, existingFileName: '', existingFileId: '' });
  /** Original ISO dates while editing — used so unchanged past start/deadline are not blocked. */
  const [editingBaseline, setEditingBaseline] = useState(null);
  const [formErrors, setFormErrors] = useState({});
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const assignmentSubmitLock = useRef(createSubmitLock());
  const archiveActionLock = useRef(createSubmitLock());

  // ── Fetch ─────────────────────────────────────────────────
  // silent: refresh lists without the full-page loading gate (status archive/restore).
  const fetchAllData = async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const [sData, aData, subData, stData] = await Promise.all([
        teacherService.getOverviewStats().catch(() => null),
        teacherService.getMyAssignments().catch(() => []),
        teacherService.getRecentSubmissions().catch(() => []),
        teacherService.getStudents().catch(() => []),
      ]);

      const safeAssignments = Array.isArray(aData) ? aData : [];
      const safeSubmissions = Array.isArray(subData) ? subData : [];
      const safeStudents    = Array.isArray(stData) ? stData : [];

      const pending = safeSubmissions.filter(s => !['graded','GRADED','PUBLISHED','AI_GRADED'].includes(s.status)).length;
      const graded  = safeSubmissions.filter(s =>  ['graded','GRADED','PUBLISHED','AI_GRADED'].includes(s.status)).length;

      setStats({
        totalCreated:   safeAssignments.length || (sData?.totalCreated || 0),
        totalStudents:  safeStudents.length    || (sData?.totalStudents || 0),
        pendingCount:   pending,
        completedCount: graded,
      });
      setAssignments(safeAssignments);
      setSubmissions(safeSubmissions);
      setStudents(safeStudents);
    } catch (err) {
      console.error('Dashboard Load Error:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => { fetchAllData(); }, []);

  useEffect(() => {
    if (activeTab !== 'evaluationHistory') return undefined;
    const timer = window.setTimeout(() => {
      loadEvaluationHistory();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when tab/filters/page change
  }, [
    activeTab,
    evaluationHistorySearch,
    evaluationHistoryAssignmentFilter,
    evaluationHistoryStatusFilter,
    evaluationHistoryPage,
  ]);

  // Legacy display helper: mark overdue non-archived rows as deactive in UI only.
  // Never auto-archive, and never rewrite archived status.
  // Empty deps: do not rebind on every assignments change (that raced with Archive UI updates).
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setAssignments((prev) => prev.map((asgn) => {
        if (asgn.status === 'archived' || asgn.status === 'deactive') return asgn;
        if (new Date(asgn.deadline) < now) return { ...asgn, status: 'deactive' };
        return asgn;
      }));
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // ── Selection ─────────────────────────────────────────────
  const toggleSelect = (id) => {
    setSelectedSubmissions((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 40) {
        alert('Maximum 40 students can be selected at once.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const filteredSubmissions = submissions.filter((sub) => {
    const q = submissionSearch.trim().toLowerCase();
    if (q) {
      const hay = [
        sub.student?.name,
        sub.student?.registrationNumber,
        sub.student?.email,
        sub.assignment?.title,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (submissionAssignmentFilter !== 'all') {
      if (String(sub.assignment?._id || '') !== String(submissionAssignmentFilter)) return false;
    }
    if (
      !teacherStatusMatchesFilter(
        mapTeacherSubmissionStatus(sub.status),
        submissionStatusFilter
      )
    ) {
      return false;
    }
    return true;
  });

  const submissionAssignmentOptions = (() => {
    const map = new Map();
    for (const sub of submissions) {
      const id = sub.assignment?._id;
      if (!id) continue;
      const key = String(id);
      if (!map.has(key)) {
        map.set(key, sub.assignment?.title || 'Untitled');
      }
    }
    return [...map.entries()].map(([id, title]) => ({ id, title }));
  })();

  const submissionTotalPages = submissionsTotalPages(
    filteredSubmissions.length,
    SUBMISSIONS_PAGE_SIZE
  );
  // Clamp for display/slice — state can lag after filters shrink the page count.
  const safeSubmissionPage = clampSubmissionPage(submissionPage, submissionTotalPages);
  const submissionRange = submissionPageMeta(
    safeSubmissionPage,
    SUBMISSIONS_PAGE_SIZE,
    filteredSubmissions.length
  );
  const pagedSubmissions = filteredSubmissions.slice(
    (safeSubmissionPage - 1) * SUBMISSIONS_PAGE_SIZE,
    safeSubmissionPage * SUBMISSIONS_PAGE_SIZE
  );

  useEffect(() => {
    if (submissionPage !== safeSubmissionPage) {
      setSubmissionPage(safeSubmissionPage);
    }
  }, [submissionPage, safeSubmissionPage]);

  useEffect(() => {
    const allowed = new Set(DETECTION_STATUS_FILTER_OPTIONS);
    if (!allowed.has(plagiarismStatusFilter)) {
      setPlagiarismStatusFilter(TEACHER_STATUS.ALL);
    }
  }, [plagiarismStatusFilter]);

  useEffect(() => {
    const allowed = new Set(HISTORY_STATUS_FILTER_OPTIONS);
    if (!allowed.has(contentHistoryStatusFilter)) {
      setContentHistoryStatusFilter(TEACHER_STATUS.ALL);
    }
  }, [contentHistoryStatusFilter]);

  useEffect(() => {
    const allowed = new Set(SUBMISSION_STATUS_FILTER_OPTIONS);
    if (!allowed.has(submissionStatusFilter)) {
      setSubmissionStatusFilter(TEACHER_STATUS.ALL);
    }
  }, [submissionStatusFilter]);

  const handleSelectAllSubmissions = (checked) => {
    if (checked) {
      const first40 = filteredSubmissions.slice(0, 40).map((s) => s._id);
      setSelectedSubmissions(first40);
      if (filteredSubmissions.length > 40) alert('Only first 40 students selected due to limit.');
    } else {
      setSelectedSubmissions([]);
    }
  };

  const clearSubmissionSelection = () => {
    setSelectedSubmissions([]);
    setSelectedQuestionAssignments([]);
    setSelectSubmissionsMode(false);
    setAiQuestionFilePrompt(null);
  };

  const questionAssignmentIdsForSelection = () => {
    const ids = [];
    for (const sub of submissions) {
      if (!selectedSubmissions.includes(sub._id)) continue;
      if (sub.assignment?.file && sub.assignment?._id) {
        ids.push(String(sub.assignment._id));
      }
    }
    return [...new Set(ids)];
  };

  const eligiblePublishSubmissionIds = () =>
    submissions
      .filter((sub) => {
        if (sub.status === 'PUBLISHED') return false;
        const hasTeacher =
          sub.marks !== null &&
          sub.marks !== undefined &&
          Number.isFinite(Number(sub.marks)) &&
          Number(sub.marks) >= 0;
        const hasAi =
          sub.aiScore !== null &&
          sub.aiScore !== undefined &&
          Number.isFinite(Number(sub.aiScore)) &&
          Number(sub.aiScore) >= 0;
        return hasTeacher || hasAi;
      })
      .map((sub) => sub._id);

  // ── AI Evaluation ─────────────────────────────────────────
  const handleAiEvaluation = () => {
    if (!aiInstructions.trim()) {
      alert('Please provide grading instructions first.');
      return;
    }
    if (selectedSubmissions.length === 0) {
      alert(
        'Select at least one submission before AI Evaluate.\n\nDouble-click a row to enter selection mode, then choose the submissions to grade.'
      );
      return;
    }
    setAiQuestionFilePrompt({ open: true });
  };

  const runAiEvaluation = async (includeQuestionFiles) => {
    const includeIds = includeQuestionFiles ? questionAssignmentIdsForSelection() : [];
    setSelectedQuestionAssignments(includeIds);
    setAiQuestionFilePrompt(null);
    try {
      setAiLoading(true);
      const result = await teacherService.evaluateWithAiBulk({
        submissionIds: selectedSubmissions,
        teacherInstructions: aiInstructions,
        referenceFiles: multimediaFiles,
        includeQuestionAssignmentIds: includeIds,
      });
      if (Array.isArray(result?.failed) && result.failed.length) {
        alert(`AI evaluation completed with ${result.failed.length} failed file(s).\n\n` + result.failed.map((item) => `${item.fileName || item.submissionId || 'File'}: ${item.message || item.error || 'Evaluation failed'}`).join('\n'));
      }
      const failures = (result?.results || []).filter((item) => item.status !== "Success");
      if (failures.length) {
        alert(`AI grading finished. ${failures.filter((x) => x.status === "Success").length} checked successfully; ${failures.length} failed.\n\n${failures.slice(0, 5).map((x) => x.error || x.status).join("\n")}`);
      } else {
        alert("✅ AI Grading Completed. Publish results to release scores and feedback to students.");
      }
      clearSubmissionSelection();
      fetchAllData();
    } catch (err) {
      alert('AI grading failed. Please try again or check the server connection.');
    } finally {
      setAiLoading(false);
    }
  };

  // ── Publish Bulk ──────────────────────────────────────────
  const handlePublishBulk = async () => {
    const ids =
      selectedSubmissions.length > 0
        ? selectedSubmissions
        : eligiblePublishSubmissionIds();

    if (!ids.length) {
      alert(
        'No eligible submissions to publish.\n\nA submission needs AI marks or Teacher marks, and must not already be published. Students only see published results.'
      );
      return;
    }

    const usingSelection = selectedSubmissions.length > 0;
    const confirmMsg = usingSelection
      ? `Publish marks for ${ids.length} selected submission(s)? Students will see these results.`
      : `No rows selected. Publish marks for ${ids.length} eligible reviewed/graded submission(s)? Students will see these results.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsPublishing(true);
      const result = await teacherService.publishBulkResults({
        submissionIds: ids,
        aiReportShared: true,
        plagiarismReportShared: true,
      });
      const published = Number(result?.published);
      alert(
        Number.isFinite(published)
          ? `✅ Successfully published ${published} result(s) to students!`
          : '✅ Publish request completed.'
      );
      clearSubmissionSelection();
      fetchAllData();
    } catch (err) {
      alert('❌ Failed to publish results.');
    } finally {
      setIsPublishing(false);
    }
  };

  // ── Provider-agnostic plagiarism checker ───────────────────
  const plagiarismAssignments = (plagiarismAssignmentsList.length
    ? plagiarismAssignmentsList
    : assignments
  ).filter((asgn) => normalizePlagiarismAssignmentId(asgn._id));

  const plagiarismSubmissionSource = plagiarismSubmissionsList.length
    ? plagiarismSubmissionsList
    : submissions;
  const plagiarismAssignmentsWithSolutions = filterAssignmentsWithEligibleSubmissions(
    plagiarismAssignments,
    plagiarismSubmissionSource
  );
  const plagiarismFilteredAssignments = filterPlagiarismAssignments({
    assignments: plagiarismAssignmentsWithSolutions,
    search: plagiarismSearch,
    assignmentFilter: plagiarismAssignmentFilter,
    statusFilter: 'all',
    checks: similarityChecks,
  });
  const plagiarismEligibleDetectionRows = buildEligibleDetectionSubmissionRows(
    plagiarismFilteredAssignments,
    plagiarismSubmissionSource
  ).filter(({ assignment: asgn, assignmentId: rawAssignmentId, submission: sub }) => {
    if (plagiarismStatusFilter === TEACHER_STATUS.ALL) return true;
    const assignmentId = normalizePlagiarismAssignmentId(rawAssignmentId || asgn?._id);
    const submissionId = String(sub?._id || '');
    const scoreSummary = summarizeSubmissionDetectionScores(submissionId, assignmentId, {
      plagiarismChecks: similarityChecks,
      aiDetectionChecks,
    });
    const mapped = deriveTeacherDetectionPairStatus(
      scoreSummary.aiStatus,
      scoreSummary.plagiarismStatus,
      {
        treatAsBoth:
          scoreSummary.latestAiRow?.checkKind === 'both' ||
          scoreSummary.latestPlagiarismRow?.checkKind === 'both' ||
          Boolean(scoreSummary.aiStatus && scoreSummary.plagiarismStatus),
      }
    );
    return teacherStatusMatchesFilter(mapped, plagiarismStatusFilter);
  });
  const plagiarismAssignmentTotalPages = submissionsTotalPages(
    plagiarismEligibleDetectionRows.length,
    PLAGIARISM_ASSIGNMENT_PAGE_SIZE
  );
  const safePlagiarismAssignmentPage = clampSubmissionPage(
    plagiarismAssignmentPage,
    plagiarismAssignmentTotalPages
  );
  const plagiarismAssignmentRange = submissionPageMeta(
    safePlagiarismAssignmentPage,
    PLAGIARISM_ASSIGNMENT_PAGE_SIZE,
    plagiarismEligibleDetectionRows.length
  );
  const pagedPlagiarismDetectionRows = plagiarismEligibleDetectionRows.slice(
    (safePlagiarismAssignmentPage - 1) * PLAGIARISM_ASSIGNMENT_PAGE_SIZE,
    safePlagiarismAssignmentPage * PLAGIARISM_ASSIGNMENT_PAGE_SIZE
  );

  const mergedContentCheckHistory = mergeContentCheckHistory({
    plagiarismChecks: similarityChecks,
    aiDetectionChecks,
  });
  const filteredContentCheckHistory = filterContentCheckHistory({
    rows: mergedContentCheckHistory,
    search: contentHistorySearch,
    assignmentFilter: contentHistoryAssignmentFilter,
    statusFilter: 'all',
    checkTypeFilter: contentHistoryCheckTypeFilter,
  }).filter((row) =>
    teacherStatusMatchesFilter(
      mapTeacherHistoryStatus(row),
      contentHistoryStatusFilter
    )
  );
  const contentHistoryTotalPages = submissionsTotalPages(
    filteredContentCheckHistory.length,
    CONTENT_HISTORY_PAGE_SIZE
  );
  const safeContentHistoryPage = clampSubmissionPage(
    contentHistoryPage,
    contentHistoryTotalPages
  );
  const contentHistoryRange = submissionPageMeta(
    safeContentHistoryPage,
    CONTENT_HISTORY_PAGE_SIZE,
    filteredContentCheckHistory.length
  );
  const pagedContentCheckHistory = filteredContentCheckHistory.slice(
    (safeContentHistoryPage - 1) * CONTENT_HISTORY_PAGE_SIZE,
    safeContentHistoryPage * CONTENT_HISTORY_PAGE_SIZE
  );

  useEffect(() => {
    if (plagiarismAssignmentPage !== safePlagiarismAssignmentPage) {
      setPlagiarismAssignmentPage(safePlagiarismAssignmentPage);
    }
  }, [plagiarismAssignmentPage, safePlagiarismAssignmentPage]);

  useEffect(() => {
    if (contentHistoryPage !== safeContentHistoryPage) {
      setContentHistoryPage(safeContentHistoryPage);
    }
  }, [contentHistoryPage, safeContentHistoryPage]);

  const formatPlagiarismDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  /** Visible copy only — never rename API fields or status values. */
  const neutralizeTeacherDetectionCopy = (message) => {
    let text = String(message || '');
    if (!text) return text;
    text = text.replace(
      /No plagiarism provider is connected[^.]*\.?/gi,
      'Detection service is unavailable right now.'
    );
    text = text.replace(
      /No AI detection provider is connected[^.]*\.?/gi,
      'Detection service is unavailable right now.'
    );
    text = text.replace(/\bplagiarism provider status\b/gi, 'plagiarism detection status');
    text = text.replace(/\bAI detection provider status\b/gi, 'AI detection status');
    text = text.replace(/\bprovider report\b/gi, 'detailed report');
    text = text.replace(/\bprovider evidence\b/gi, 'detailed evidence');
    text = text.replace(/\bconnected provider\b/gi, 'detection service');
    text = text.replace(/\bprovider is not connected\b/gi, 'detection service is unavailable right now');
    text = text.replace(/\bno .*provider is connected\b/gi, 'Detection service is unavailable right now');
    return text;
  };

  const describePlagiarismApiError = (err, fallback) => {
    const status = err?.response?.status;
    if (!err?.response) {
      return neutralizeTeacherDetectionCopy(
        describeNetworkOrApiError(err, fallback)
      );
    }
    const apiMessage = err?.response?.data?.message || err?.response?.data?.code;
    if (status === 404) {
      return neutralizeTeacherDetectionCopy(
        apiMessage ||
        'Plagiarism API routes were not found on this backend (404). Restart the local API with APP_RUNTIME_MODE=full after the latest plagiarism routes are loaded, or deploy the backend update. No similarity score was generated.'
      );
    }
    return neutralizeTeacherDetectionCopy(apiMessage || err?.message || fallback);
  };

  /** Hide raw RBAC denials on Teacher Content Check UI (do not weaken backend auth). */
  const isRoleAccessDeniedMessage = (message) =>
    /Access denied for role:/i.test(String(message || ''));

  const contentCheckAiStatusMessage = aiDetectionProvider?.connected
    ? 'AI detection service is ready to analyze student submissions.'
    : 'AI detection service is currently unavailable.';

  const contentCheckPlagiarismStatusMessage = plagiarismProvider?.connected
    ? 'Student submissions can be checked against web sources.'
    : 'Plagiarism check against web sources is currently unavailable.';

  /**
   * Dedicated plagiarism workspace load — same teacher APIs as Dashboard,
   * but does NOT swallow Network Errors into an empty "no assignments" state.
   */
  const loadPlagiarismWorkspace = async () => {
    setPlagiarismDataLoading(true);
    setPlagiarismDataError('');
    try {
      const [aData, subData] = await Promise.all([
        teacherService.getMyAssignments(),
        teacherService.getRecentSubmissions(),
      ]);
      const safeAssignments = Array.isArray(aData) ? aData : [];
      const safeSubmissions = Array.isArray(subData) ? subData : [];
      setPlagiarismAssignmentsList(safeAssignments);
      setPlagiarismSubmissionsList(safeSubmissions);
      // Keep dashboard lists in sync when plagiarism refresh succeeds.
      setAssignments(safeAssignments);
      setSubmissions(safeSubmissions);
    } catch (err) {
      const message = describePlagiarismApiError(
        err,
        'Unable to load teacher assignments and submissions.'
      );
      // Keep RBAC errors out of this page banner; backend authorization is unchanged.
      if (!isRoleAccessDeniedMessage(message)) {
        setPlagiarismDataError(message);
      }
      // Do not clear existing lists on transient refresh failure if we already have data.
      if (!plagiarismAssignmentsList.length && !assignments.length) {
        setPlagiarismAssignmentsList([]);
        setPlagiarismSubmissionsList([]);
      }
    } finally {
      setPlagiarismDataLoading(false);
    }
  };

  const loadSimilarityHub = async ({ preserveError = false } = {}) => {
    setSimilarityLoading(true);
    if (!preserveError) setSimilarityError('');
    try {
      const [providerResult, checksResult, aiProviderResult, aiChecksResult] =
        await Promise.all([
          teacherService.getPlagiarismProviderStatus().then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err })
          ),
          teacherService.listSimilarityChecks().then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err })
          ),
          teacherService.getAiDetectionProviderStatus().then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err })
          ),
          teacherService.listAiDetectionChecks().then(
            (data) => ({ ok: true, data }),
            (err) => ({ ok: false, err })
          ),
        ]);

      if (providerResult.ok) {
        setPlagiarismProvider(providerResult.data);
      } else {
        const status = providerResult.err?.response?.status;
        const networkDown = !providerResult.err?.response;
        setPlagiarismProvider({
          connected: false,
          status: status === 404 ? 'api_unavailable' : 'provider_not_connected',
          apiUnavailable: status === 404 || networkDown,
          message: describePlagiarismApiError(
            providerResult.err,
            'Unable to read plagiarism detection status.'
          ),
        });
        if (!networkDown && status !== 404 && status !== 503 && !preserveError) {
          const providerError = describePlagiarismApiError(
            providerResult.err,
            'Unable to read plagiarism detection status.'
          );
          if (!isRoleAccessDeniedMessage(providerError)) {
            setSimilarityError(providerError);
          }
        }
      }

      if (checksResult.ok) {
        setSimilarityChecks(
          Array.isArray(checksResult.data?.checks) ? checksResult.data.checks : []
        );
        if (checksResult.data?.provider && providerResult.ok) {
          setPlagiarismProvider(checksResult.data.provider);
        }
      } else {
        setSimilarityChecks([]);
        const status = checksResult.err?.response?.status;
        const networkDown = !checksResult.err?.response;
        if (!networkDown && status !== 404 && !preserveError) {
          const checksError = describePlagiarismApiError(
            checksResult.err,
            'Unable to load plagiarism check history.'
          );
          if (!isRoleAccessDeniedMessage(checksError)) {
            setSimilarityError(checksError);
          }
        }
      }

      if (aiProviderResult.ok) {
        setAiDetectionProvider(aiProviderResult.data);
      } else {
        const status = aiProviderResult.err?.response?.status;
        const networkDown = !aiProviderResult.err?.response;
        setAiDetectionProvider({
          connected: false,
          status: status === 404 ? 'api_unavailable' : 'provider_not_connected',
          apiUnavailable: status === 404 || networkDown,
          message: describePlagiarismApiError(
            aiProviderResult.err,
            'Unable to read AI detection status.'
          ),
        });
      }

      if (aiChecksResult.ok) {
        setAiDetectionChecks(
          Array.isArray(aiChecksResult.data?.checks)
            ? aiChecksResult.data.checks
            : []
        );
        if (aiChecksResult.data?.provider && aiProviderResult.ok) {
          setAiDetectionProvider(aiChecksResult.data.provider);
        }
      } else {
        setAiDetectionChecks([]);
      }
    } catch (err) {
      if (!preserveError) {
        setSimilarityError(
          describePlagiarismApiError(err, 'Unable to load Content Check hub.')
        );
      }
      setSimilarityChecks([]);
      setAiDetectionChecks([]);
    } finally {
      setSimilarityLoading(false);
    }
  };

  const openPlagiarismTab = () => {
    setShellView('main');
    setActiveTab('contentCheck');
    loadPlagiarismWorkspace();
    loadSimilarityHub();
  };

  const openContentCheckHistoryTab = () => {
    setShellView('main');
    setActiveTab('contentCheckHistory');
    loadPlagiarismWorkspace();
    loadSimilarityHub();
  };

  const loadEvaluationHistory = async () => {
    setEvaluationHistoryLoading(true);
    setEvaluationHistoryError('');
    try {
      const data = await teacherService.listEvaluationHistoryRecords({
        search: evaluationHistorySearch.trim() || undefined,
        assignmentId:
          evaluationHistoryAssignmentFilter !== 'all'
            ? evaluationHistoryAssignmentFilter
            : undefined,
        status:
          evaluationHistoryStatusFilter !== 'all'
            ? evaluationHistoryStatusFilter
            : undefined,
        page: evaluationHistoryPage,
        limit: EVALUATION_HISTORY_PAGE_SIZE,
      });
      setEvaluationHistoryItems(Array.isArray(data?.items) ? data.items : []);
      setEvaluationHistoryTotal(Number(data?.total) || 0);
      setEvaluationHistoryTotalPages(Number(data?.totalPages) || 0);
      if (data?.page && Number(data.page) !== evaluationHistoryPage) {
        setEvaluationHistoryPage(Number(data.page));
      }
    } catch (err) {
      setEvaluationHistoryItems([]);
      setEvaluationHistoryTotal(0);
      setEvaluationHistoryTotalPages(0);
      setEvaluationHistoryError(
        describeNetworkOrApiError(err, 'Unable to load evaluation history.')
      );
    } finally {
      setEvaluationHistoryLoading(false);
    }
  };

  const openEvaluationHistoryTab = () => {
    setShellView('main');
    setActiveTab('evaluationHistory');
  };

  const handleClearEvaluationHistory = () => {
    if (clearingEvaluationHistory) return;
    setConfirmState({
      title: 'Clear Evaluation History?',
      description:
        'Clear all evaluation history? This does not delete submissions or marks.',
      confirmLabel: 'Clear History',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: async () => {
        if (clearingEvaluationHistory) return;
        setClearingEvaluationHistory(true);
        try {
          const result = await teacherService.clearEvaluationHistoryRecords();
          if (!result?.success) {
            throw new Error(result?.message || 'Unable to clear evaluation history.');
          }
          setEvaluationHistoryPage(1);
          await loadEvaluationHistory();
        } catch (err) {
          setEvaluationHistoryError(
            describeNetworkOrApiError(err, 'Unable to clear evaluation history.')
          );
        } finally {
          setClearingEvaluationHistory(false);
        }
      },
    });
  };

  const handleDeleteEvaluationHistoryRow = (row) => {
    const id = String(row?.id || row?._id || '');
    if (!id || deletingEvaluationHistoryId) return;
    setConfirmState({
      title: 'Delete evaluation record?',
      description:
        'Delete this evaluation history record? The submission, marks, and files will not be deleted.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: async () => {
        setDeletingEvaluationHistoryId(id);
        try {
          const result = await teacherService.deleteEvaluationHistoryRecord(id);
          if (!result?.success) {
            throw new Error(result?.message || 'Unable to delete record.');
          }
          await loadEvaluationHistory();
        } catch (err) {
          setEvaluationHistoryError(
            describeNetworkOrApiError(err, 'Unable to delete evaluation history record.')
          );
        } finally {
          setDeletingEvaluationHistoryId('');
        }
      },
    });
  };

  const openSubmissionFromEvaluationHistory = (row) => {
    const name = row?.student?.name || '';
    const reg = row?.student?.registrationNumber || '';
    const title = row?.assignmentTitle || row?.assignment?.title || '';
    setSubmissionSearch(String(reg || name || title || '').trim());
    setSubmissionAssignmentFilter(
      row?.assignmentId && String(row.assignmentId) !== 'undefined'
        ? String(row.assignmentId)
        : 'all'
    );
    setSubmissionStatusFilter('all');
    setSubmissionPage(1);
    setShellView('main');
    setActiveTab('submissions');
  };

  const handlePlagiarismAssignmentDoubleClick = (assignmentId) => {
    const id = normalizePlagiarismAssignmentId(assignmentId);
    if (!id) return;
    setPlagiarismSelectMode(true);
    setPlagiarismSelectedAssignmentIds((prev) => {
      if (isIdSelected(prev, id)) return prev.map(String);
      return toggleIdSelection(prev, id);
    });
  };

  const handlePlagiarismAssignmentClick = (assignmentId) => {
    const id = normalizePlagiarismAssignmentId(assignmentId);
    if (!id) return;
    setPlagiarismSelectMode(true);
    // Card body click highlights one assignment; checkboxes / Select All keep multi-select.
    setPlagiarismSelectedAssignmentIds([String(id)]);
  };

  const handlePlagiarismToggleAssignment = (assignmentId) => {
    if (!plagiarismSelectMode) return;
    setPlagiarismSelectedAssignmentIds((prev) =>
      toggleIdSelection(prev, assignmentId)
    );
  };

  const handlePlagiarismSelectAllAssignments = (checked) => {
    if (!plagiarismSelectMode) return;
    if (checked) {
      setPlagiarismSelectedAssignmentIds(
        selectAllAssignmentIds(plagiarismFilteredAssignments)
      );
      return;
    }
    setPlagiarismSelectedAssignmentIds([]);
  };

  const handleClearPlagiarismHistory = () => {
    if (clearingPlagiarismHistory) return;
    setConfirmState({
      title: 'Clear Detection History?',
      description:
        'Are you sure you want to permanently delete all your AI detection and plagiarism check history? Assignments, student submissions, and Gemini evaluations will not be deleted.',
      confirmLabel: 'Clear History',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: async () => {
        if (clearingPlagiarismHistory) return;
        setClearingPlagiarismHistory(true);
        setPlagiarismHistoryNotice('');
        setSimilarityError('');
        try {
          const [plagResult, aiResult] = await Promise.all([
            teacherService.clearSimilarityHistory(),
            teacherService.clearAiDetectionHistory().catch((error) => ({
              success: false,
              message: describeNetworkOrApiError(
                error,
                'Unable to clear AI detection history.'
              ),
            })),
          ]);
          if (!plagResult?.success) {
            throw new Error(
              plagResult?.message || 'Unable to clear plagiarism check history.'
            );
          }
          if (aiResult?.success === false && aiResult?.message) {
            throw new Error(aiResult.message);
          }
          const deletedCount =
            (Number(plagResult?.deletedCount) || 0) +
            (Number(aiResult?.deletedCount) || 0);
          setSimilarityChecks([]);
          setAiDetectionChecks([]);
          setSimilarityDetailId(null);
          setContentHistoryPage(1);
          setPlagiarismHistoryNotice(
            deletedCount > 0
              ? `Cleared ${deletedCount} content check${deletedCount === 1 ? '' : 's'}. Assignments and submissions were not deleted.`
              : 'No detection history to clear.'
          );
          await loadSimilarityHub({ preserveError: true });
        } catch (error) {
          setSimilarityError(
            describeNetworkOrApiError(
              error,
              'Unable to clear detection history.'
            )
          );
          throw error;
        } finally {
          setClearingPlagiarismHistory(false);
        }
      },
    });
  };

  const historyRowWasSharedWithStudent = (row) => {
    const submissionId = String(row?.submission?._id || row?.submission || '');
    if (!submissionId) return false;
    const sub =
      plagiarismSubmissionsList.find((s) => String(s._id) === submissionId) ||
      submissions.find((s) => String(s._id) === submissionId);
    if (!sub) return false;
    const hasAi = Boolean(row?.aiRow || row?.aiDetectionCheckId);
    const hasPlag = Boolean(row?.plagiarismRow || row?.plagiarismCheckId);
    return (
      (hasAi && sub.aiReportShared === true) ||
      (hasPlag && sub.plagiarismReportShared === true)
    );
  };

  const handleDeleteDetectionHistoryRow = (row) => {
    if (deletingDetectionHistoryId) return;
    const aiDetectionCheckId =
      row?.aiDetectionCheckId || row?.aiRow?._id || row?.aiRow?.id || null;
    const plagiarismCheckId =
      row?.plagiarismCheckId ||
      row?.plagiarismRow?._id ||
      row?.plagiarismRow?.id ||
      null;
    const submissionId = String(row?.submission?._id || row?.submission || '') || null;
    if (!aiDetectionCheckId && !plagiarismCheckId) {
      setPlagiarismHistoryNotice('No detection record to delete.');
      window.setTimeout(() => setPlagiarismHistoryNotice(''), 4000);
      return;
    }
    const wasShared = historyRowWasSharedWithStudent(row);
    setConfirmState({
      title: 'Delete this detection record?',
      description: wasShared
        ? 'This report was shared with the student. Deleting it will also remove it from the student\'s Checked Results.'
        : 'Delete this detection record? This cannot be undone.',
      detail: 'Assignments, submissions, grades, and files are not deleted.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      danger: true,
      onConfirm: async () => {
        if (deletingDetectionHistoryId) return;
        const rowKey = String(row?.id || '');
        setDeletingDetectionHistoryId(rowKey);
        try {
          const result = await teacherService.deleteDetectionHistoryRecord({
            aiDetectionCheckId: aiDetectionCheckId
              ? String(aiDetectionCheckId)
              : undefined,
            plagiarismCheckId: plagiarismCheckId
              ? String(plagiarismCheckId)
              : undefined,
            submissionId: submissionId || undefined,
          });
          if (aiDetectionCheckId) {
            setAiDetectionChecks((prev) =>
              prev.filter(
                (check) => String(check._id) !== String(aiDetectionCheckId)
              )
            );
          }
          if (plagiarismCheckId) {
            setSimilarityChecks((prev) =>
              prev.filter(
                (check) => String(check._id) !== String(plagiarismCheckId)
              )
            );
          }
          if (submissionId && (result?.shareCleared?.ai || result?.shareCleared?.plagiarism)) {
            const patchShare = (list) =>
              (Array.isArray(list) ? list : []).map((sub) => {
                if (String(sub._id) !== String(submissionId)) return sub;
                const next = { ...sub };
                if (result?.shareCleared?.ai) next.aiReportShared = false;
                if (result?.shareCleared?.plagiarism) {
                  next.plagiarismReportShared = false;
                }
                return next;
              });
            setPlagiarismSubmissionsList(patchShare);
            setSubmissions(patchShare);
          }
          setPlagiarismHistoryNotice(result?.message || 'Record deleted');
          window.setTimeout(() => setPlagiarismHistoryNotice(''), 4000);
        } catch (error) {
          const message =
            error?.response?.data?.message ||
            error.message ||
            'Unable to delete detection record.';
          if (!isRoleAccessDeniedMessage(message)) {
            setPlagiarismHistoryNotice(message);
            window.setTimeout(() => setPlagiarismHistoryNotice(''), 5000);
          }
          throw error;
        } finally {
          setDeletingDetectionHistoryId('');
        }
      },
    });
  };

  const handlePlagiarismClearSelection = () => {
    setPlagiarismSelectedAssignmentIds([]);
    setPlagiarismSelectMode(false);
  };

  const refreshPlagiarismAfterAssignmentChange = async () => {
    await Promise.all([loadPlagiarismWorkspace(), loadSimilarityHub({ preserveError: true }), fetchAllData()]);
  };

  const handlePlagiarismDeleteAssignment = (id) => {
    const assignmentId = normalizePlagiarismAssignmentId(id);
    const asgn = plagiarismAssignments.find(
      (item) => normalizePlagiarismAssignmentId(item._id) === assignmentId
    );
    const subCount = filterSubmissionsForAssignment(
      plagiarismSubmissionsList.length ? plagiarismSubmissionsList : submissions,
      assignmentId
    ).length;
    setConfirmState({
      title: 'Delete assignment?',
      description:
        'This permanently deletes the assignment, its student submissions, and plagiarism check history owned by your account. This cannot be undone.',
      detail: `${asgn?.title || 'Selected assignment'} · ${subCount} submission${subCount === 1 ? '' : 's'}`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteAssignment(assignmentId);
          setPlagiarismSelectedAssignmentIds((prev) =>
            prev.filter((value) => normalizePlagiarismAssignmentId(value) !== assignmentId)
          );
          if (plagiarismAssignmentFilter === assignmentId) {
            setPlagiarismAssignmentFilter('all');
          }
          await refreshPlagiarismAfterAssignmentChange();
        } catch (error) {
          alert(describeDeleteError(error));
          throw error;
        }
      },
    });
  };

  const handlePlagiarismDeleteSelectedAssignments = () => {
    const ids = plagiarismSelectedAssignmentIds
      .map(normalizePlagiarismAssignmentId)
      .filter(Boolean);
    if (!ids.length) return;
    setConfirmState({
      title: 'Delete selected assignments?',
      description: `Permanently delete ${ids.length} selected assignment(s)? This also removes their student submissions and plagiarism check history owned by your account. This cannot be undone.`,
      detail: `${ids.length} assignment${ids.length === 1 ? '' : 's'} selected`,
      confirmLabel: 'Delete All',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteAssignmentsBulk(ids);
          setPlagiarismSelectedAssignmentIds([]);
          setPlagiarismSelectMode(false);
          if (ids.includes(String(plagiarismAssignmentFilter))) {
            setPlagiarismAssignmentFilter('all');
          }
          await refreshPlagiarismAfterAssignmentChange();
        } catch (error) {
          alert(describeDeleteError(error));
          throw error;
        }
      },
    });
  };

  const handlePlagiarismCheck = async () => {
    if (checkingPlagiarism) return;

    const requirementsMessage = describeContentCheckRequirements({
      assignmentIds: plagiarismSelectedAssignmentIds,
      checkType: contentCheckType,
    });
    if (requirementsMessage) {
      setSimilarityError(requirementsMessage);
      return;
    }

    const globalRunPlagiarism =
      contentCheckType === CONTENT_CHECK_TYPES.PLAGIARISM ||
      contentCheckType === CONTENT_CHECK_TYPES.BOTH;
    const globalRunAiDetection =
      contentCheckType === CONTENT_CHECK_TYPES.AI_DETECTION ||
      contentCheckType === CONTENT_CHECK_TYPES.BOTH;

    const assignmentIds = plagiarismSelectedAssignmentIds
      .map(normalizePlagiarismAssignmentId)
      .filter(Boolean);
    const ownedIds = new Set(
      plagiarismAssignments.map((asgn) => normalizePlagiarismAssignmentId(asgn._id))
    );
    const scopedAssignmentIds = assignmentIds.filter((id) => ownedIds.has(id));
    if (scopedAssignmentIds.length !== assignmentIds.length) {
      setSimilarityError(
        'Selection included assignments that are not owned by this account. Selection was reset.'
      );
      setPlagiarismSelectedAssignmentIds([]);
      return;
    }

    const allSubs = plagiarismSubmissionsList.length
      ? plagiarismSubmissionsList
      : submissions;
    const jobs = [];
    const skipNotes = [];
    for (const assignmentId of scopedAssignmentIds) {
      const asgn = plagiarismAssignments.find(
        (row) => normalizePlagiarismAssignmentId(row._id) === assignmentId
      );
      const title = asgn?.title || 'Assignment';
      const cardAiOn = detectionAiEnabledById[assignmentId] !== false;
      const cardPlagOn = detectionPlagEnabledById[assignmentId] !== false;
      const runAiDetection = globalRunAiDetection && cardAiOn;
      const runPlagiarism = globalRunPlagiarism && cardPlagOn;
      if (!runAiDetection && !runPlagiarism) {
        skipNotes.push(
          `“${title}”: enable AI Detection and/or Plagiarism on the card (and select a check type above).`
        );
        continue;
      }
      const checkKind =
        runAiDetection && runPlagiarism
          ? 'both'
          : runAiDetection
            ? 'ai_detection'
            : 'plagiarism';
      const subs = filterSubmissionsForAssignment(allSubs, assignmentId);
      // Sapling Content Check only: hide unsupported types and files > 30 MB.
      // Gemini AI Evaluation keeps using the unrestricted submissions list.
      const eligibleSubs = filterSaplingEligibleSubmissions(subs);
      if (!subs.length) {
        skipNotes.push(`“${title}” has no student submissions yet.`);
        continue;
      }
      if (!eligibleSubs.length) {
        skipNotes.push(
          `“${title}”: ${SAPLING_NO_ELIGIBLE_MESSAGE}`
        );
        continue;
      }
      const submissionIds = selectAllAssignmentIds(
        eligibleSubs.map((sub) => ({ _id: sub._id }))
      );
      jobs.push({
        assignmentId,
        title,
        submissionIds,
        runAiDetection,
        runPlagiarism,
        checkKind,
      });
    }

    if (!jobs.length) {
      setSimilarityError(
        skipNotes[0] ||
          SAPLING_NO_ELIGIBLE_MESSAGE
      );
      return;
    }

    let pendingError = '';
    const typeLabel = contentCheckTypeLabel(contentCheckType);
    try {
      setCheckingPlagiarism(true);
      setSimilarityError('');
      setPlagiarismCheckProgress(`Starting ${jobs.length} ${typeLabel} job(s)…`);
      const runId = newContentCheckRunId();

      for (let index = 0; index < jobs.length; index += 1) {
        const job = jobs[index];
        setPlagiarismCheckProgress(
          `Checking ${index + 1}/${jobs.length}: ${job.title} · ${typeLabel}`
        );

        if (job.runPlagiarism) {
          const result = await teacherService.createSimilarityChecks({
            submissionIds: job.submissionIds,
            assignmentId: job.assignmentId,
            mode: PLAGIARISM_MODES.EXTERNAL_SOURCES,
            checkKind: job.checkKind,
            runId,
          });
          const checks = Array.isArray(result?.checks) ? result.checks : [];
          if (result?.provider) setPlagiarismProvider(result.provider);
          if (checks.length) {
            setSimilarityChecks((prev) => {
              const byId = new Map(checks.map((row) => [String(row._id), row]));
              const rest = (prev || []).filter((row) => !byId.has(String(row._id)));
              return [...checks, ...rest];
            });
          }
          if (result?.code === 'PROVIDER_NOT_CONNECTED') {
            if (result?.provider) setPlagiarismProvider(result.provider);
            else {
              setPlagiarismProvider((prev) => ({
                ...(prev || {}),
                connected: false,
                status: 'provider_not_connected',
                message: neutralizeTeacherDetectionCopy(
                  result?.message ||
                    'Detection service is unavailable right now. No similarity percentage was generated.'
                ),
              }));
            }
          } else if (result?.httpStatus === 404) {
            pendingError = describePlagiarismApiError(
              { response: { status: 404, data: result } },
              'Plagiarism check endpoint was not found (404).'
            );
          } else if (result?.thrown && result?.code !== 'PROVIDER_NOT_CONNECTED') {
            pendingError =
              `${job.title} (Plagiarism): ` +
              neutralizeTeacherDetectionCopy(
                result?.message || 'Plagiarism check failed.'
              );
          }
        }

        if (job.runAiDetection) {
          const result = await teacherService.createAiDetectionChecks({
            submissionIds: job.submissionIds,
            assignmentId: job.assignmentId,
            checkKind:
              job.checkKind === 'both' ? 'both' : 'ai_detection',
            runId,
          });
          const checks = Array.isArray(result?.checks) ? result.checks : [];
          if (result?.provider) setAiDetectionProvider(result.provider);
          if (checks.length) {
            setAiDetectionChecks((prev) => {
              const byId = new Map(checks.map((row) => [String(row._id), row]));
              const rest = (prev || []).filter((row) => !byId.has(String(row._id)));
              return [...checks, ...rest];
            });
          }
          if (result?.code === 'PROVIDER_NOT_CONNECTED') {
            if (result?.provider) setAiDetectionProvider(result.provider);
            else {
              setAiDetectionProvider((prev) => ({
                ...(prev || {}),
                connected: false,
                status: 'provider_not_connected',
                message: neutralizeTeacherDetectionCopy(
                  result?.message ||
                    'Detection service is unavailable right now. No AI probability was generated.'
                ),
              }));
            }
          } else if (result?.httpStatus === 404) {
            pendingError = describePlagiarismApiError(
              { response: { status: 404, data: result } },
              'AI detection endpoint was not found (404).'
            );
          } else if (result?.thrown && result?.code !== 'PROVIDER_NOT_CONNECTED') {
            pendingError =
              `${job.title} (AI Detection): ` +
              neutralizeTeacherDetectionCopy(
                result?.message || 'AI detection check failed.'
              );
          }
        }
      }

      if (skipNotes.length && !pendingError) {
        pendingError = skipNotes.join(' ');
      }
      await loadSimilarityHub({ preserveError: true });
      if (pendingError) {
        setSimilarityError(neutralizeTeacherDetectionCopy(pendingError));
      }
    } catch (err) {
      setSimilarityError(
        describePlagiarismApiError(err, 'Content check failed.')
      );
    } finally {
      setCheckingPlagiarism(false);
      setPlagiarismCheckProgress('');
    }
  };

  const closeDetectionReportViewer = () => {
    setDetectionReportViewer({
      open: false,
      loading: false,
      error: '',
      reportKind: 'ai',
      report: null,
    });
  };

  const handleOpenProviderReport = async (check) => {
    if (!check?.reportAvailable || check.status !== 'completed') {
      alert('No detailed report is available for this check yet.');
      return;
    }
    setDetectionReportViewer({
      open: true,
      loading: true,
      error: '',
      reportKind: 'plagiarism',
      report: null,
    });
    try {
      const result = await teacherService.getSimilarityReport(check._id);
      if (result?.thrown || !result?.success) {
        setDetectionReportViewer({
          open: true,
          loading: false,
          error: result?.message || 'Detailed report is not available.',
          reportKind: 'plagiarism',
          report: null,
        });
        return;
      }
      const openUrl = result?.report?.openUrl || result?.report?.downloadUrl;
      if (openUrl) {
        closeDetectionReportViewer();
        window.open(openUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      // Sapling and similar adapters have no hosted openUrl — show detailed in-app report.
      const extracted = extractDetailedDetectionReport(result);
      const report = hydrateDetailedDetectionReportFromCheck(extracted, {
        kind: 'plagiarism',
        checkRow: check,
        cardRow: null,
      });
      setDetectionReportViewer({
        open: true,
        loading: false,
        error: report
          ? ''
          : 'Detailed report payload was missing from the response.',
        reportKind: 'plagiarism',
        report,
      });
    } catch (err) {
      setDetectionReportViewer({
        open: true,
        loading: false,
        error:
          err.response?.data?.message ||
          err.message ||
          'Unable to open the detailed report.',
        reportKind: 'plagiarism',
        report: null,
      });
    }
  };

  const latestMergedRowForAssignment = (assignmentId) => {
    const target = normalizePlagiarismAssignmentId(assignmentId);
    const scores = summarizeAssignmentDetectionScores(target, {
      plagiarismChecks: similarityChecks,
      aiDetectionChecks,
    });
    return {
      id: `assignment:${target}`,
      assignment: target,
      assignmentTitle:
        plagiarismAssignments.find(
          (row) => normalizePlagiarismAssignmentId(row._id) === target
        )?.title || 'Assignment',
      student: null,
      requestedAt:
        scores.latestAiRow?.requestedAt ||
        scores.latestPlagiarismRow?.requestedAt ||
        null,
      status: deriveTeacherDetectionPairStatus(scores.aiStatus, scores.plagiarismStatus, {
        treatAsBoth:
          scores.latestAiRow?.checkKind === 'both' ||
          scores.latestPlagiarismRow?.checkKind === 'both' ||
          Boolean(scores.aiStatus && scores.plagiarismStatus),
      }),
      checkType: CONTENT_CHECK_TYPES.BOTH,
      aiProbability: scores.aiProbability,
      similarityPercent: scores.similarityPercent,
      aiStatus: scores.aiStatus,
      plagiarismStatus: scores.plagiarismStatus,
      aiRow: scores.latestAiRow,
      plagiarismRow: scores.latestPlagiarismRow,
    };
  };

  const resolveDetectionCheckId = (row, kind) => {
    if (kind === 'ai') {
      const raw =
        row?.aiDetectionCheckId ||
        row?.aiRow?._id ||
        row?.aiRow?.id ||
        null;
      return raw != null && String(raw).trim() ? String(raw) : '';
    }
    const raw =
      row?.plagiarismCheckId ||
      row?.plagiarismRow?._id ||
      row?.plagiarismRow?.id ||
      null;
    return raw != null && String(raw).trim() ? String(raw) : '';
  };

  const viewDetectionReportDetails = async (row, reportKind = 'ai') => {
    const kind = String(reportKind || 'ai').toLowerCase();
    const wantAi = kind === 'ai' || kind === 'ai_detection';
    const wantPlag = kind === 'plagiarism' || kind === 'plagiarism_check';

    // Combined "View Sapling Results": prefer plagiarism when present so
    // structured Sapling API evidence is not skipped by the AI original-only modal.
    // Dedicated AI Report / Plagiarism Report buttons still open the requested kind.
    let resolvedKind = wantAi ? 'ai' : wantPlag ? 'plagiarism' : 'ai';
    if (kind === 'combined') {
      if (resolveDetectionCheckId(row, 'plagiarism')) resolvedKind = 'plagiarism';
      else if (resolveDetectionCheckId(row, 'ai')) resolvedKind = 'ai';
      else {
        // Never use a summary browser alert for report viewing.
        setDetectionReportViewer({
          open: true,
          loading: false,
          error: 'No AI Detection or Plagiarism report data is available yet for this item.',
          reportKind: 'ai',
          report: null,
        });
        return;
      }
    }

    const checkId = resolveDetectionCheckId(row, resolvedKind);
    if (!checkId) {
      setDetectionReportViewer({
        open: true,
        loading: false,
        error:
          resolvedKind === 'ai'
            ? 'AI Detection report data is not available for this item.'
            : 'Plagiarism report data is not available for this item.',
        reportKind: resolvedKind,
        report: null,
      });
      return;
    }

    setDetectionReportViewer({
      open: true,
      loading: true,
      error: '',
      reportKind: resolvedKind,
      report: null,
    });

    try {
      const result =
        resolvedKind === 'ai'
          ? await teacherService.getAiDetectionReport(checkId)
          : await teacherService.getSimilarityReport(checkId);

      if (result?.thrown || result?.success === false) {
        const rawMessage =
          result?.message ||
          'Unable to load the detailed report for this check.';
        // Cache-expiry messages must never block durable Mongo reports; if the
        // API still returns one (legacy backend), show a re-run guidance note.
        const error =
          result?.code === 'REPORT_EXPIRED' ||
          /no longer available in cache/i.test(String(rawMessage))
            ? 'Detailed evidence is not available for this check. Re-run the check to persist a durable report.'
            : rawMessage;
        setDetectionReportViewer({
          open: true,
          loading: false,
          error,
          reportKind: resolvedKind,
          report: null,
        });
        return;
      }

      const checkRow =
        resolvedKind === 'ai' ? row?.aiRow || null : row?.plagiarismRow || null;
      const extracted = extractDetailedDetectionReport(result);
      const report = hydrateDetailedDetectionReportFromCheck(extracted, {
        kind: resolvedKind,
        checkRow,
        cardRow: row,
      });

      setDetectionReportViewer({
        open: true,
        loading: false,
        error: report
          ? ''
          : 'Detailed report payload was missing from the response.',
        reportKind: resolvedKind,
        report,
      });
    } catch (err) {
      const rawMessage =
        err?.response?.data?.message ||
        err?.message ||
        'Unable to load the detailed report for this check.';
      const error =
        err?.response?.data?.code === 'REPORT_EXPIRED' ||
        /no longer available in cache/i.test(String(rawMessage))
          ? 'Detailed evidence is not available for this check. Re-run the check to persist a durable report.'
          : rawMessage;
      setDetectionReportViewer({
        open: true,
        loading: false,
        error,
        reportKind: resolvedKind,
        report: null,
      });
    }
  };

  const buildSendItemsFromRows = (rows, reportType) => {
    return (Array.isArray(rows) ? rows : [])
      .map((row) => {
        const aiId = row?.aiDetectionCheckId || row?.aiRow?._id || null;
        const plagId = row?.plagiarismCheckId || row?.plagiarismRow?._id || null;
        const submissionId =
          row?.submission?._id ||
          row?.submission ||
          row?.submissionId ||
          null;
        if (reportType === 'ai' && !aiId) return null;
        if (reportType === 'plagiarism' && !plagId) return null;
        if (
          (reportType === 'combined' || reportType === 'both') &&
          !aiId &&
          !plagId
        ) {
          return null;
        }
        return {
          aiDetectionCheckId: aiId,
          plagiarismCheckId: plagId,
          runId: row.runId || null,
          submissionId: submissionId ? String(submissionId) : null,
        };
      })
      .filter(Boolean);
  };

  const detectionNotifyTypeLabel = (reportType) => {
    if (reportType === 'ai') return 'AI Report';
    if (reportType === 'plagiarism') return 'Plagiarism Report';
    return 'Both Reports';
  };

  /** Enrich plagiarism list rows with check ids / share flags for notify. */
  const enrichDetectionRowsForNotify = (rows) => {
    return (Array.isArray(rows) ? rows : []).map((row) => {
      if (row?.aiDetectionCheckId || row?.aiRow || row?.plagiarismCheckId || row?.plagiarismRow) {
        return row;
      }
      const assignmentId = normalizePlagiarismAssignmentId(
        row?.assignmentId || row?.assignment?._id
      );
      const submissionId = String(row?.submission?._id || row?.submission || '');
      const scoreSummary = summarizeSubmissionDetectionScores(
        submissionId,
        assignmentId,
        {
          plagiarismChecks: similarityChecks,
          aiDetectionChecks,
        }
      );
      const sub = row?.submission || {};
      return {
        ...row,
        student: sub.student || row.student,
        submission: submissionId,
        submissionId,
        aiDetectionCheckId:
          scoreSummary.latestAiRow?._id || scoreSummary.latestAiRow?.id || null,
        plagiarismCheckId:
          scoreSummary.latestPlagiarismRow?._id ||
          scoreSummary.latestPlagiarismRow?.id ||
          null,
        aiRow: scoreSummary.latestAiRow,
        plagiarismRow: scoreSummary.latestPlagiarismRow,
        aiStatus: scoreSummary.aiStatus,
        plagiarismStatus: scoreSummary.plagiarismStatus,
        aiReportShared: sub.aiReportShared === true,
        plagiarismReportShared: sub.plagiarismReportShared === true,
      };
    });
  };

  const confirmAndSendDetectionReports = (reportType, rows) => {
    const normalizedType =
      reportType === 'both' || reportType === 'combined' ? 'both' : reportType;
    const enriched = enrichDetectionRowsForNotify(rows);
    // Prefer completed checks when counting recipients for the confirm dialog.
    const completedOnly = enriched.filter((row) => {
      const aiOk =
        row.aiRow &&
        String(row.aiStatus || row.aiRow?.status || '').toLowerCase() ===
          'completed';
      const plagOk =
        row.plagiarismRow &&
        String(row.plagiarismStatus || row.plagiarismRow?.status || '').toLowerCase() ===
          'completed';
      if (normalizedType === 'ai') return aiOk;
      if (normalizedType === 'plagiarism') return plagOk;
      return aiOk || plagOk;
    });
    const items = buildSendItemsFromRows(
      completedOnly.length ? completedOnly : enriched,
      normalizedType === 'both' ? 'combined' : normalizedType
    );
    if (!items.length) {
      setPlagiarismHistoryNotice('No completed reports to send');
      window.setTimeout(() => setPlagiarismHistoryNotice(''), 4000);
      return;
    }
    const typeLabel = detectionNotifyTypeLabel(normalizedType);
    const count = items.length;
    setConfirmState({
      title: `Send ${typeLabel} to ${count} student${count === 1 ? '' : 's'}?`,
      description: `Students will see the shared report(s) on Checked Results. Grades and publish status are not changed.`,
      detail: `${count} recipient${count === 1 ? '' : 's'} from the current list.`,
      confirmLabel: 'Send',
      cancelLabel: 'Cancel',
      onConfirm: async () => {
        if (sendingDetectionReports) return;
        setSendingDetectionReports(true);
        try {
          const result = await teacherService.sendDetectionReports({
            reportType: normalizedType,
            items,
          });
          const sent = Number(result?.sent) || 0;
          const skipped = Number(result?.skipped) || 0;
          let notice =
            result?.message ||
            `${typeLabel} sent to ${sent} student${sent === 1 ? '' : 's'}`;
          if (skipped > 0 && !/skipped/i.test(notice)) {
            notice += `. ${skipped} skipped (not checked yet)`;
          }
          setPlagiarismHistoryNotice(notice);
          window.setTimeout(() => setPlagiarismHistoryNotice(''), 6000);
          // Refresh share flags on local submission lists.
          const sharedIds = new Set(
            (result?.details || result?.results || [])
              .filter((row) => row?.ok && row?.submissionId && !row?.skipped)
              .map((row) => String(row.submissionId))
          );
          if (sharedIds.size) {
            const patch = (list) =>
              (Array.isArray(list) ? list : []).map((sub) => {
                if (!sharedIds.has(String(sub._id))) return sub;
                const next = { ...sub };
                if (normalizedType === 'ai' || normalizedType === 'both') {
                  next.aiReportShared = true;
                }
                if (normalizedType === 'plagiarism' || normalizedType === 'both') {
                  next.plagiarismReportShared = true;
                }
                return next;
              });
            setPlagiarismSubmissionsList(patch);
            setSubmissions(patch);
          }
        } catch (error) {
          const sendError =
            error?.response?.data?.message ||
            error.message ||
            'Unable to send detection reports.';
          if (!isRoleAccessDeniedMessage(sendError)) {
            setPlagiarismHistoryNotice(sendError);
            window.setTimeout(() => setPlagiarismHistoryNotice(''), 6000);
          }
          throw error;
        } finally {
          setSendingDetectionReports(false);
        }
      },
    });
  };

  const buildDetectionNotifyMenuItems = ({
    idPrefix,
    hasAiReport,
    hasPlagReport,
    aiAlreadySent,
    plagAlreadySent,
    rows,
  }) => {
    const bothAlready = aiAlreadySent && plagAlreadySent;
    const aiDisabled = !hasAiReport || aiAlreadySent;
    const plagDisabled = !hasPlagReport || plagAlreadySent;
    const bothDisabled = (!hasAiReport && !hasPlagReport) || bothAlready;
    const aiTitle = !hasAiReport
      ? 'Not checked'
      : aiAlreadySent
        ? 'Already sent'
        : undefined;
    const plagTitle = !hasPlagReport
      ? 'Not checked'
      : plagAlreadySent
        ? 'Already sent'
        : undefined;
    const bothTitle =
      !hasAiReport && !hasPlagReport
        ? 'Not checked'
        : bothAlready
          ? 'Already sent'
          : undefined;
    return [
      {
        id: `${idPrefix}-notify-ai`,
        label: 'Notify AI Report',
        icon: <Send size={14} />,
        disabled: aiDisabled,
        title: aiTitle,
        onSelect: () => confirmAndSendDetectionReports('ai', rows),
      },
      {
        id: `${idPrefix}-notify-plag`,
        label: 'Notify Plagiarism Report',
        icon: <Send size={14} />,
        disabled: plagDisabled,
        title: plagTitle,
        onSelect: () => confirmAndSendDetectionReports('plagiarism', rows),
      },
      {
        id: `${idPrefix}-notify-both`,
        label: 'Notify Both Reports',
        icon: <Send size={14} />,
        disabled: bothDisabled,
        title: bothTitle,
        onSelect: () => confirmAndSendDetectionReports('both', rows),
      },
    ];
  };

  const handleRefreshSimilarityCheck = async (checkId) => {
    try {
      const result = await teacherService.refreshSimilarityCheck(checkId);
      if (result?.check) {
        setSimilarityChecks((prev) =>
          prev.map((row) => (String(row._id) === String(checkId) ? result.check : row))
        );
      }
      if (result?.thrown || result?.code === 'PROVIDER_NOT_CONNECTED') {
        setSimilarityError(
          result?.message || 'Detection service is unavailable right now.'
        );
      }
    } catch (err) {
      setSimilarityError(err.response?.data?.message || err.message || 'Refresh failed.');
    }
  };

  // ── Review Modal ──────────────────────────────────────────
  const openReviewModal = async (submission) => {
    setSelectedReview(submission);
    setManualScore(submission.marks ?? '');
    setTeacherNote(submission.feedback || '');
    // Default both checked until published; restore stored flags after publish.
    const alreadyPublished =
      submission?.aiPublished === true ||
      submission?.teacherMarksPublished === true ||
      submission?.teacherFeedbackPublished === true ||
      String(submission?.status || '').toUpperCase() === 'PUBLISHED';
    setShareAiReport(alreadyPublished ? submission.aiReportShared === true : true);
    setReviewContent({
      loading: true,
      text: submission.answerText || '',
      strengths: submission.aiStrengths || [],
      improvements: submission.aiImprovements || [],
    });
    setReviewModalOpen(true);
    try {
      const content = await teacherService.getSubmissionContent(submission._id);
      setSelectedReview((prev) => ({
        ...(prev || submission),
        ...content,
        student: prev?.student || submission.student,
        assignment: prev?.assignment || submission.assignment,
      }));
      {
        const publishedAfterLoad =
          content?.aiPublished === true ||
          content?.teacherMarksPublished === true ||
          content?.teacherFeedbackPublished === true ||
          String(content?.status || '').toUpperCase() === 'PUBLISHED';
        if (publishedAfterLoad) {
          setShareAiReport(content.aiReportShared === true);
        }
      }
      setReviewContent({
        loading: false,
        text: content.extractedText || content.answerText || '',
        strengths: content.aiStrengths || [],
        improvements: content.aiImprovements || [],
      });
    } catch (_) {
      setReviewContent((prev) => ({ ...prev, loading: false }));
    }
  };

  const buildReviewExportExtras = () => ({
    teacherMarks: manualScore,
    teacherFeedback: teacherNote,
    aiStrengths: reviewContent.strengths,
    aiImprovements: reviewContent.improvements,
  });

  const canExportReviewResult = teacherReviewHasExportableReport(
    selectedReview,
    buildReviewExportExtras()
  );

  const handleReviewDownloadPdf = async () => {
    if (!selectedReview || reviewExportBusy) return;
    try {
      setReviewExportBusy('download');
      await downloadTeacherReviewResultPdf(selectedReview, buildReviewExportExtras());
    } catch (err) {
      alert(err?.message || 'Unable to download PDF.');
    } finally {
      setReviewExportBusy('');
    }
  };

  const handleReviewPrint = () => {
    if (!selectedReview) return;
    try {
      printTeacherReviewResult(selectedReview, buildReviewExportExtras());
    } catch (err) {
      alert(err?.message || 'Unable to print result.');
    }
  };

  const handleReviewShare = async () => {
    if (!selectedReview || reviewExportBusy) return;
    try {
      setReviewExportBusy('share');
      const result = await shareTeacherReviewResult(selectedReview, buildReviewExportExtras());
      if (result?.toast === 'error' && result.message) {
        alert(result.message);
      } else if (result?.mode === 'downloaded' && result.message) {
        alert(result.message);
      }
    } catch (err) {
      alert(err?.message || 'Unable to share result.');
    } finally {
      setReviewExportBusy('');
    }
  };

  const handleSaveEvaluation = async () => {
    if (savingEval) return;
    if (manualScore === '' || manualScore === null || manualScore === undefined) {
      alert('Please enter Teacher Marks. AI Marks remain separate and will not be copied into this field.');
      return;
    }
    const maxMarks = Number(selectedReview?.totalMarks || selectedReview?.assignment?.points);
    const marksNum = Number(manualScore);
    if (!Number.isFinite(marksNum) || marksNum < 0) {
      alert('Teacher Marks must be a valid non-negative number.');
      return;
    }
    if (Number.isFinite(maxMarks) && marksNum > maxMarks) {
      alert(`Teacher Marks cannot exceed the maximum of ${maxMarks}.`);
      return;
    }
    try {
      setSavingEval(true);
      const response = await teacherService.updateFinalGrade(selectedReview._id, {
        marks:    marksNum,
        feedback: teacherNote,
        status:   'graded',
      });
      const saved = response?.data || response;
      // Keep Review Evaluation open after Save Teacher Grade so publish actions remain available.
      setSelectedReview((prev) => (prev ? {
        ...prev,
        ...(saved && typeof saved === 'object' ? saved : {}),
        marks: marksNum,
        feedback: teacherNote,
        status: prev.status === 'PUBLISHED' ? 'PUBLISHED' : 'graded',
      } : prev));
      setManualScore(String(marksNum));
      setTeacherNote(teacherNote);
      alert('✅ Teacher grade saved.');
      fetchAllData();
    } catch (err) {
      console.error('Save Evaluation Error:', err?.response?.data || err.message);
      alert('❌ Error saving evaluation: ' + (err?.response?.data?.message || err.message));
    } finally {
      setSavingEval(false);
    }
  };

  const applyPublishStateToReview = (result) => {
    const detail = Array.isArray(result?.details)
      ? result.details.find((row) => String(row.id) === String(selectedReview?._id))
      : null;
    const components = detail?.components || [];
    setSelectedReview((prev) => {
      if (!prev) return prev;
      const next = { ...prev, status: 'PUBLISHED' };
      if (result?.scope === 'ai' || components.includes('AI Result')) {
        next.aiPublished = true;
      }
      if (components.includes('Teacher Marks')) next.teacherMarksPublished = true;
      if (components.includes('Teacher Feedback')) next.teacherFeedbackPublished = true;
      if (typeof detail?.aiReportShared === 'boolean') {
        next.aiReportShared = detail.aiReportShared;
      } else {
        next.aiReportShared = shareAiReport;
      }
      if (typeof detail?.plagiarismReportShared === 'boolean') {
        next.plagiarismReportShared = detail.plagiarismReportShared;
      }
      return next;
    });
    return components;
  };

  const handlePublishAiResult = async () => {
    if (savingEval) return;
    if (selectedReview?.aiScore == null || !Number.isFinite(Number(selectedReview.aiScore))) {
      alert('No AI marks available to publish. Run AI grading first.');
      return;
    }
    try {
      setSavingEval(true);
      const result = await teacherService.publishBulkResults({
        submissionIds: [selectedReview._id],
        scope: 'ai',
        aiReportShared: shareAiReport,
      });
      const components = applyPublishStateToReview(result);
      if (Number(result?.published) > 0) {
        alert('✅ AI Result published to the student (AI Marks + AI Feedback only).');
      } else {
        alert(components.length || selectedReview.aiPublished
          ? 'AI Result was already published (report sharing updated).'
          : (result?.details?.[0]?.reason || 'Nothing new to publish.'));
      }
      // Keep modal open for further Teacher publication actions.
      fetchAllData();
    } catch (err) {
      alert('❌ Failed to publish AI result: ' + (err?.response?.data?.message || err.message));
    } finally {
      setSavingEval(false);
    }
  };

  const handlePublishAvailableResults = async () => {
    if (savingEval) return;
    const maxMarks = Number(selectedReview?.totalMarks || selectedReview?.assignment?.points);
    const marksRaw = manualScore;
    const hasMarksInput = marksRaw !== '' && marksRaw !== null && marksRaw !== undefined;
    const marksNum = Number(marksRaw);
    const hasValidMarks = hasMarksInput && Number.isFinite(marksNum) && marksNum >= 0 &&
      (!Number.isFinite(maxMarks) || marksNum <= maxMarks);
    const feedbackText = String(teacherNote || '');
    const hasFeedback = feedbackText.trim().length > 0;
    const hasAi = selectedReview?.aiScore != null && Number.isFinite(Number(selectedReview.aiScore));

    if (hasMarksInput && !hasValidMarks) {
      alert(
        Number.isFinite(maxMarks) && marksNum > maxMarks
          ? `Teacher Marks cannot exceed the maximum of ${maxMarks}.`
          : 'Teacher Marks must be a valid non-negative number.'
      );
      return;
    }

    if (!hasAi && !hasValidMarks && !hasFeedback &&
        !(selectedReview?.marks != null && Number.isFinite(Number(selectedReview.marks))) &&
        !String(selectedReview?.feedback || '').trim()) {
      alert('Nothing to publish. Run AI grading or enter Teacher Marks/Feedback first.');
      return;
    }

    try {
      setSavingEval(true);
      // Persist optional Teacher fields first without publishing.
      if (hasValidMarks || hasFeedback) {
        const payload = { status: 'graded', feedback: feedbackText };
        if (hasValidMarks) payload.marks = marksNum;
        const response = await teacherService.updateFinalGrade(selectedReview._id, payload);
        const saved = response?.data || response;
        setSelectedReview((prev) => (prev ? {
          ...prev,
          ...(saved && typeof saved === 'object' ? saved : {}),
          marks: hasValidMarks ? marksNum : prev.marks,
          feedback: feedbackText,
        } : prev));
        if (hasValidMarks) setManualScore(String(marksNum));
      }

      const result = await teacherService.publishBulkResults({
        submissionIds: [selectedReview._id],
        scope: 'full',
        aiReportShared: shareAiReport,
      });
      const components = applyPublishStateToReview(result);
      if (Number(result?.published) > 0) {
        alert(`✅ Published to student: ${components.join(', ') || 'available results'}.`);
      } else {
        alert(result?.details?.[0]?.reason || 'All available results were already published (report sharing updated).');
      }
      // Keep modal open unless Teacher closes manually.
      fetchAllData();
    } catch (err) {
      alert('❌ Failed to publish: ' + (err?.response?.data?.message || err.message));
    } finally {
      setSavingEval(false);
    }
  };

  // ── File handlers ─────────────────────────────────────────
  const handleFileChange = async (e) => {
    const selected = e.target.files;
    const multipleError = referenceFileSelectionError(selected);
    if (multipleError) {
      alert(multipleError);
      e.target.value = null;
      setFormErrors((prev) => ({ ...prev, file: multipleError }));
      return;
    }
    const file = selected?.[0];
    if (!file) return;
    try {
      assertAcademicFile(file);
      const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
      const content = validateAcademicContent(file.name, head);
      if (!content.ok) throw new Error(content.message);
    } catch (err) {
      alert(err.message || 'File not allowed.');
      e.target.value = null;
      return;
    }
    setForm({ ...form, file });
    setFormErrors((prev) => ({ ...prev, file: undefined }));
  };

  const handleMultimediaChange = (e) => {
    const chosen = Array.from(e.target.files || []);
    if (chosen.length > 20) alert('Maximum 20 reference files/images can be selected at once.');
    setMultimediaFiles(chosen.slice(0, 20));
  };

  const handleStatusToggle = async (id, currentStatus) => {
    try {
      // Preserve legacy Active/Deactive for non-archived rows only.
      if (currentStatus === 'archived') return;
      const newStatus = currentStatus === 'active' ? 'deactive' : 'active';
      await teacherService.updateAssignmentStatus(id, { status: newStatus });
      fetchAllData();
    } catch { alert('❌ Failed to change status.'); }
  };

  const applyArchivedIdsLocally = (archivedIds) => {
    const idSet = new Set((archivedIds || []).map(normalizeAssignmentId).filter(Boolean));
    if (!idSet.size) return;
    setAssignments((prev) =>
      prev.map((asgn) =>
        idSet.has(normalizeAssignmentId(asgn._id))
          ? { ...asgn, status: 'archived' }
          : asgn
      )
    );
  };

  const applyUnarchivedIdsLocally = (unarchivedIds) => {
    const idSet = new Set((unarchivedIds || []).map(normalizeAssignmentId).filter(Boolean));
    if (!idSet.size) return;
    setAssignments((prev) =>
      prev.map((asgn) =>
        idSet.has(normalizeAssignmentId(asgn._id))
          ? { ...asgn, status: 'active' }
          : asgn
      )
    );
  };

  const closeConfirm = () => {
    if (confirmBusy) return;
    setConfirmState(null);
  };

  const runConfirm = async () => {
    if (!confirmState?.onConfirm) return;
    if (!archiveActionLock.current.tryBegin()) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
      archiveActionLock.current.end();
    }
  };

  const handleArchiveAssignment = (id) => {
    const assignmentId = normalizeAssignmentId(id);
    const asgn = assignments.find((item) => normalizeAssignmentId(item._id) === assignmentId);
    if (!asgn || asgn.status === 'archived') return;
    setConfirmState({
      title: 'Archive assignment?',
      description:
        'This assignment will move out of Active and will no longer be available to students for new access or submissions. Existing files, submissions, marks and feedback are kept.',
      detail: asgn?.title || 'Selected assignment',
      confirmLabel: 'Archive',
      danger: false,
      onConfirm: async () => {
        try {
          const updated = await teacherService.updateAssignmentStatus(assignmentId, { status: 'archived' });
          if (String(updated?.status || '').toLowerCase() !== 'archived') {
            throw new Error('Server did not archive this assignment.');
          }
          setAssignmentShelf(shelfAfterArchive());
          setSelectedAssignments((prev) =>
            prev.filter((value) => normalizeAssignmentId(value) !== assignmentId)
          );
          applyArchivedIdsLocally([assignmentId]);
          await fetchAllData({ silent: true });
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not archive assignment.');
          throw error;
        }
      },
    });
  };

  const handleUnarchiveAssignment = (id) => {
    const assignmentId = normalizeAssignmentId(id);
    const asgn = assignments.find((item) => normalizeAssignmentId(item._id) === assignmentId);
    if (!asgn || asgn.status !== 'archived') return;
    setConfirmState({
      title: 'Unarchive assignment?',
      description:
        'This assignment will return to Active with its original title, attachments, dates, marks and submissions preserved. Start and due dates are not changed. If the due date has already passed, students still cannot submit.',
      detail: asgn?.title || 'Selected assignment',
      confirmLabel: 'Unarchive',
      danger: false,
      onConfirm: async () => {
        try {
          const beforeStart = asgn.startDate;
          const beforeDeadline = asgn.deadline;
          const updated = await teacherService.updateAssignmentStatus(assignmentId, { status: 'active' });
          if (String(updated?.status || '').toLowerCase() !== 'active') {
            throw new Error('Server did not unarchive this assignment.');
          }
          // Dates must remain unchanged after unarchive.
          if (
            beforeStart && updated?.startDate &&
            new Date(beforeStart).getTime() !== new Date(updated.startDate).getTime()
          ) {
            throw new Error('Unarchive unexpectedly changed the start date.');
          }
          if (
            beforeDeadline && updated?.deadline &&
            new Date(beforeDeadline).getTime() !== new Date(updated.deadline).getTime()
          ) {
            throw new Error('Unarchive unexpectedly changed the due date.');
          }
          setAssignmentShelf(shelfAfterUnarchive());
          setSelectedAssignments([]);
          applyUnarchivedIdsLocally([assignmentId]);
          await fetchAllData({ silent: true });
        } catch (error) {
          const message =
            error.response?.data?.message ||
            error.message ||
            'Could not unarchive assignment.';
          // Rule 2 / other errors: stay on Archived, no success toast, lists refreshed.
          alert(message);
          await fetchAllData({ silent: true });
          throw error;
        }
      },
    });
  };

  const handleArchiveSelectedAssignments = () => {
    const selectedActiveIds = selectedAssignments
      .map(normalizeAssignmentId)
      .filter(Boolean)
      .filter((id) => {
        const row = assignments.find((asgn) => normalizeAssignmentId(asgn._id) === id);
        return row && row.status !== 'archived';
      });
    if (!selectedActiveIds.length) {
      alert('Select at least one active assignment to archive.');
      return;
    }
    setConfirmState({
      title: 'Archive selected assignments?',
      description: `Archive ${selectedActiveIds.length} selected assignment(s)? They will leave Active and become unavailable to students for new submissions. Files, submissions and grades are kept.`,
      confirmLabel: 'Archive selected',
      danger: false,
      onConfirm: async () => {
        try {
          const result = await teacherService.archiveAssignmentsBulk(selectedActiveIds);
          applyArchivedIdsLocally(result?.archivedIds || selectedActiveIds);
          setSelectedAssignments([]);
          setAssignmentShelf(shelfAfterArchive());
          await fetchAllData({ silent: true });
          if (result?.failed?.length) {
            alert(result.message || `Archived ${result.archived || 0}. ${result.failed.length} could not be archived.`);
          }
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not archive selected assignments.');
          throw error;
        }
      },
    });
  };

  const handleUnarchiveSelectedAssignments = () => {
    const selectedArchivedIds = selectedAssignments
      .map(normalizeAssignmentId)
      .filter(Boolean)
      .filter((id) => {
        const row = assignments.find((asgn) => normalizeAssignmentId(asgn._id) === id);
        return row && row.status === 'archived';
      });
    if (!selectedArchivedIds.length) {
      alert('Select at least one archived assignment to unarchive.');
      return;
    }
    setConfirmState({
      title: 'Unarchive selected assignments?',
      description: `Return ${selectedArchivedIds.length} selected assignment(s) to Active? Original dates stay the same. Past due dates do not reopen submissions.`,
      confirmLabel: 'Unarchive selected',
      danger: false,
      onConfirm: async () => {
        try {
          const result = await teacherService.unarchiveAssignmentsBulk(selectedArchivedIds);
          const restoredIds = Array.isArray(result?.unarchivedIds) ? result.unarchivedIds : [];
          applyUnarchivedIdsLocally(restoredIds);
          setSelectedAssignments([]);
          if (restoredIds.length > 0) {
            setAssignmentShelf(shelfAfterUnarchive());
          }
          await fetchAllData({ silent: true });
          if (result?.failed?.length) {
            const titleConflict = (result.failed || []).find((f) => f.reason === 'title conflict');
            alert(
              titleConflict?.message ||
                result.message ||
                `Unarchived ${result.unarchived || 0}. ${result.failed.length} could not be unarchived.`
            );
          }
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not unarchive selected assignments.');
          throw error;
        }
      },
    });
  };

  const handleArchiveAllAssignments = () => {
    const activeOwned = assignments.filter((asgn) => asgn.status !== 'archived');
    if (!activeOwned.length) {
      alert('No active assignments to archive.');
      return;
    }
    setConfirmState({
      title: 'Archive all active assignments?',
      description: `Archive all ${activeOwned.length} active assignment(s)? Students will lose new access/submissions. Files, submissions and grades are kept.`,
      confirmLabel: 'Archive all',
      danger: false,
      onConfirm: async () => {
        try {
          const result = await teacherService.archiveAllAssignments();
          applyArchivedIdsLocally(result?.archivedIds || activeOwned.map((a) => a._id));
          setSelectedAssignments([]);
          setAssignmentShelf(shelfAfterArchive());
          await fetchAllData({ silent: true });
          if (result?.failed?.length) {
            alert(result.message || `Archived ${result.archived || 0}. Some items could not be archived.`);
          }
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not archive all assignments.');
          throw error;
        }
      },
    });
  };

  const handleUnarchiveAllAssignments = () => {
    const archivedOwned = assignments.filter((asgn) => asgn.status === 'archived');
    if (!archivedOwned.length) {
      alert('No archived assignments to unarchive.');
      return;
    }
    setConfirmState({
      title: 'Unarchive all archived assignments?',
      description: `Return all ${archivedOwned.length} archived assignment(s) to Active? Original start and due dates are preserved. Past due dates do not reopen submissions.`,
      confirmLabel: 'Unarchive all',
      danger: false,
      onConfirm: async () => {
        try {
          const result = await teacherService.unarchiveAllAssignments();
          const restoredIds = Array.isArray(result?.unarchivedIds) ? result.unarchivedIds : [];
          applyUnarchivedIdsLocally(restoredIds);
          setSelectedAssignments([]);
          if (restoredIds.length > 0) {
            setAssignmentShelf(shelfAfterUnarchive());
          }
          await fetchAllData({ silent: true });
          if (result?.failed?.length) {
            const titleConflict = (result.failed || []).find((f) => f.reason === 'title conflict');
            alert(
              titleConflict?.message ||
                result.message ||
                `Unarchived ${result.unarchived || 0}. Some items could not be unarchived.`
            );
          }
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not unarchive all assignments.');
          throw error;
        }
      },
    });
  };

  const visibleAssignments = filterAssignmentsByShelf(assignments, assignmentShelf);
  const assignmentTotalPages = submissionsTotalPages(
    visibleAssignments.length,
    ASSIGNMENTS_PAGE_SIZE
  );
  const safeAssignmentPage = clampSubmissionPage(assignmentPage, assignmentTotalPages);
  const assignmentRange = submissionPageMeta(
    safeAssignmentPage,
    ASSIGNMENTS_PAGE_SIZE,
    visibleAssignments.length
  );
  const pagedAssignments = visibleAssignments.slice(
    (safeAssignmentPage - 1) * ASSIGNMENTS_PAGE_SIZE,
    safeAssignmentPage * ASSIGNMENTS_PAGE_SIZE
  );

  useEffect(() => {
    if (assignmentPage !== safeAssignmentPage) {
      setAssignmentPage(safeAssignmentPage);
    }
  }, [assignmentPage, safeAssignmentPage]);

  const scrollTeacherListTop = (ref) => {
    const node = ref?.current;
    if (!node) return;
    if (typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  const describeDeleteError = (error) => {
    const status = error?.response?.status;
    if (!error?.response) {
      return 'Server unavailable. Assignment was not deleted. Connect MongoDB/API and try again.';
    }
    if (status === 401 || status === 403) {
      return error.response?.data?.message || 'Not authorized to delete this assignment.';
    }
    if (status === 404) {
      return error.response?.data?.message || 'Assignment not found (or already deleted).';
    }
    if (status === 503) {
      return error.response?.data?.message || 'Service unavailable. Assignment was not deleted.';
    }
    return error.response?.data?.message || error.message || 'Failed to delete.';
  };

  const handleDeleteAssignment = (id) => {
    const assignmentId = normalizeAssignmentId(id);
    const asgn = assignments.find((item) => normalizeAssignmentId(item._id) === assignmentId);
    setConfirmState({
      title: 'Delete assignment?',
      description:
        'This permanently deletes the assignment, its student submissions, and plagiarism check history owned by your account. This cannot be undone.',
      detail: asgn?.title || 'Selected assignment',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteAssignment(assignmentId);
          setSelectedAssignments((prev) =>
            prev.filter((value) => normalizeAssignmentId(value) !== assignmentId)
          );
          await fetchAllData();
        } catch (error) {
          alert(describeDeleteError(error));
          throw error;
        }
      },
    });
  };

  const handleDeleteSelectedAssignments = () => {
    if (!selectedAssignments.length) return;
    setConfirmState({
      title: 'Delete selected assignments?',
      description: `Permanently delete ${selectedAssignments.length} selected assignment(s)? This also removes their student submissions and plagiarism check history owned by your account. This cannot be undone.`,
      confirmLabel: 'Delete selected',
      danger: true,
      onConfirm: async () => {
        try {
          const ids = selectedAssignments.map(normalizeAssignmentId).filter(Boolean);
          await teacherService.deleteAssignmentsBulk(ids);
          setSelectedAssignments([]);
          await fetchAllData();
        } catch (error) {
          alert(describeDeleteError(error));
          throw error;
        }
      },
    });
  };

  const handleDeleteAllVisibleAssignments = () => {
    const ids = visibleAssignments.map((asgn) => normalizeAssignmentId(asgn._id)).filter(Boolean);
    if (!ids.length) {
      alert(assignmentShelf === 'archived' ? 'No archived assignments to delete.' : 'No active assignments to delete.');
      return;
    }
    setConfirmState({
      title: 'Delete all assignments on this shelf?',
      description: `Permanently delete all ${ids.length} ${assignmentShelf} assignment(s)? This cannot be undone.`,
      confirmLabel: 'Delete all',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteAssignmentsBulk(ids);
          setSelectedAssignments([]);
          await fetchAllData();
        } catch (error) {
          alert(describeDeleteError(error));
          throw error;
        }
      },
    });
  };

  const handleResetSubmissionGrade = (id) => {
    setConfirmState({
      title: 'Reset this grade?',
      description: 'Clear marks, feedback, and grading status so this submission can be graded again. The uploaded file is kept.',
      confirmLabel: 'Reset grade',
      danger: false,
      onConfirm: async () => {
        try {
          await teacherService.resetSubmissionGrade(id);
          setReviewModalOpen(false);
          await fetchAllData();
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not reset grading.');
          throw error;
        }
      },
    });
  };

  const handleDeleteSubmission = (id) => {
    setConfirmState({
      title: 'Delete submission?',
      description: 'Permanently delete this student submission? This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteSubmission(id);
          setSelectedSubmissions((prev) => prev.filter((x) => x !== id));
          await fetchAllData();
        } catch (error) {
          alert(error.response?.data?.message || 'Failed to delete submission.');
          throw error;
        }
      },
    });
  };

  const handleResetSelectedGrades = () => {
    if (!selectedSubmissions.length) return;
    setConfirmState({
      title: 'Reset All Grades?',
      description: `Reset grades for ${selectedSubmissions.length} selected submission(s)? AI scores, teacher marks and feedback will be cleared. Submitted files are kept. This does not delete submissions.`,
      confirmLabel: 'Reset All Grades',
      danger: false,
      onConfirm: async () => {
        try {
          await teacherService.resetSubmissionGradesBulk(selectedSubmissions);
          setSelectedReview(null);
          setReviewModalOpen(false);
          clearSubmissionSelection();
          await fetchAllData();
        } catch (error) {
          alert(error.response?.data?.message || error.message || 'Could not reset selected grades.');
          throw error;
        }
      },
    });
  };

  const handleDeleteSelectedSubmissions = () => {
    if (!selectedSubmissions.length) return;
    setConfirmState({
      title: 'Delete Selected submissions?',
      description: `Permanently delete ${selectedSubmissions.length} selected submission(s)? This cannot be undone. Grades are removed with the submission — this is not a grade reset.`,
      confirmLabel: 'Delete Selected',
      danger: true,
      onConfirm: async () => {
        try {
          await teacherService.deleteSubmissionsBulk(selectedSubmissions);
          clearSubmissionSelection();
          await fetchAllData();
        } catch (error) {
          alert(error.response?.data?.message || 'Failed to delete selected submissions.');
          throw error;
        }
      },
    });
  };

  const handleEditSetup = (asgn) => {
    setEditingId(asgn._id);
    setFormErrors({});
    const startLocal = asgn.startDate ? utcIsoToKarachiDatetimeLocal(asgn.startDate) : '';
    const deadlineLocal = asgn.deadline ? utcIsoToKarachiDatetimeLocal(asgn.deadline) : '';
    setEditingBaseline({
      startDate: asgn.startDate || null,
      deadline: asgn.deadline || null,
      startDateLocal: startLocal,
      deadlineLocal,
    });
    setForm({
      title:       asgn.title,
      startDate:   startLocal,
      deadline:    deadlineLocal,
      description: asgn.description || '',
      points: asgn.points ?? '',
      file: null,
      existingFileName: asgn.originalFileName || '',
      existingFileId: asgn._id,
    });
    setActiveTab('create');
  };

  const handleCancelCreate = () => {
    if (savingAssignment || assignmentSubmitLock.current.pending) return;
    setForm({ title: '', startDate: '', deadline: '', description: '', points: '', file: null, existingFileName: '', existingFileId: '' });
    setFormErrors({});
    setEditingBaseline(null);
    setEditingId(null);
    setActiveTab('assignments');
  };

  const handleCreateOrUpdate = async (e) => {
    e.preventDefault();
    if (savingAssignment || !assignmentSubmitLock.current.tryBegin()) return;

    // Keep original UTC ISO when the teacher did not change datetime-local fields
    // so edit-save does not shift timezone via slice(0,16) round-trip.
    const startUnchanged =
      Boolean(editingId) &&
      form.startDate === editingBaseline?.startDateLocal;
    const deadlineUnchanged =
      Boolean(editingId) &&
      form.deadline === editingBaseline?.deadlineLocal;
    const startIso = startUnchanged
      ? editingBaseline.startDate
      : datetimeLocalToIso(form.startDate);
    const deadlineIso = deadlineUnchanged
      ? editingBaseline.deadline
      : datetimeLocalToIso(form.deadline);
    const validationOptions = editingId
      ? {
          mode: 'update',
          existing: {
            startDate: editingBaseline?.startDate || null,
            deadline: editingBaseline?.deadline || null,
          },
        }
      : { mode: 'create' };

    // Early UX check (fresh Date.now — not form-open time). Backend remains authoritative.
    const validatedEarly = validateAssignmentFormFields(
      {
        ...form,
        startDate: startIso || form.startDate,
        deadline: deadlineIso || form.deadline,
      },
      validationOptions
    );
    if (!validatedEarly.ok) {
      assignmentSubmitLock.current.end();
      setFormErrors(validatedEarly.errors || {});
      return;
    }

    // Create requires a newly selected reference file; update may keep existingFileName.
    const hasReferenceFile = Boolean(form.file) || Boolean(editingId && form.existingFileName);
    if (!editingId && !form.file) {
      assignmentSubmitLock.current.end();
      setFormErrors((prev) => ({
        ...prev,
        file: 'Upload a reference file.',
      }));
      return;
    }
    if (editingId && !hasReferenceFile) {
      assignmentSubmitLock.current.end();
      setFormErrors((prev) => ({
        ...prev,
        file: 'Upload a reference file.',
      }));
      return;
    }

    setFormErrors({});
    setSavingAssignment(true);
    try {
      const formData = new FormData();
      formData.append('title', validatedEarly.values.title);
      formData.append('description', validatedEarly.values.description);
      formData.append('points', String(validatedEarly.values.points));
      formData.append('startDate', startIso);
      formData.append('deadline', deadlineIso);

      // Create: sign the selected schedule BEFORE the slow R2 upload.
      // The token stops date tampering. The server still re-checks that the
      // start and due instants are strictly in the future when the assignment is saved.
      if (!editingId) {
        const intent = await teacherService.createScheduleIntent({
          startDate: startIso,
          deadline: deadlineIso,
        });
        if (!intent?.scheduleIntentToken) {
          throw new Error('Unable to save assignment. Please try again.');
        }
        formData.append('scheduleIntentToken', intent.scheduleIntentToken);
      }

      // Durable assignment files go direct-to-R2 (presigned) so local + Vercel
      // share the same private bucket and bypass serverless body limits.
      if (form.file) {
        const durable = await uploadDurableFile(form.file, 'assignments');
        appendDurableFields(formData, durable);
      }

      if (editingId) {
        await teacherService.updateAssignment(editingId, formData);
        alert('Assignment updated successfully.');
      } else {
        await teacherService.createAssignment(formData);
        alert(assignmentCreatedMessage(startIso));
      }
      setForm({ title: '', startDate: '', deadline: '', description: '', points: '', file: null, existingFileName: '', existingFileId: '' });
      setFormErrors({});
      setEditingBaseline(null);
      setEditingId(null);
      setActiveTab('assignments');
      fetchAllData();
    } catch (err) {
      const status = err?.response?.status;
      const code = err?.response?.data?.code;
      const apiErrors = err?.response?.data?.errors;
      if (status === 409 || code === 'ASSIGNMENT_DUPLICATE') {
        const duplicateMessage = 'Assignment already exists.';
        setFormErrors((prev) => ({
          ...prev,
          ...(apiErrors && typeof apiErrors === 'object' ? apiErrors : null),
          title: duplicateMessage,
        }));
        // Keep form values and selected/uploaded file on expected duplicate conflict.
        alert(duplicateMessage);
        return;
      }
      if (apiErrors && typeof apiErrors === 'object') {
        setFormErrors(apiErrors);
      }
      const apiMessage = err?.response?.data?.message;
      const validationMessage =
        status >= 400 && status < 500 && typeof apiMessage === 'string' && apiMessage
          ? apiMessage
          : '';
      // Keep form + file on schedule/validation failures from the authoritative backend.
      alert(validationMessage || 'Unable to save assignment. Please try again.');
    } finally {
      assignmentSubmitLock.current.end();
      setSavingAssignment(false);
    }
  };

  const chartData = [
    { name: 'Assignments', count: stats.totalCreated },
    { name: 'Students',    count: stats.totalStudents },
    { name: 'Pending',     count: stats.pendingCount },
    { name: 'Graded',      count: stats.completedCount },
  ];

  const pieData = [
    { name: 'Pending', value: stats.pendingCount   || 0 },
    { name: 'Graded',  value: stats.completedCount || 0 },
  ];

  // ─── Loading ───────────────────────────────────────────────
  if (loading) return (
    <div className="h-screen theme-page flex flex-col items-center justify-center">
      <Loader2 className="animate-spin accent-text mb-4" size={40} />
      <p className="text-sm font-semibold theme-muted">Loading QuickCheck Hub…</p>
    </div>
  );

  const handleLogout = () => {
    localStorage.clear();
    navigate('/login');
  };

  const openMainTab = (tab) => {
    if (tab === 'plagiarism' || tab === 'contentCheck') {
      openPlagiarismTab();
      return;
    }
    if (tab === 'contentCheckHistory') {
      openContentCheckHistoryTab();
      return;
    }
    if (tab === 'evaluationHistory') {
      openEvaluationHistoryTab();
      return;
    }
    setShellView('main');
    setActiveTab(tab);
    if (tab !== 'create') setEditingId(null);
  };

  const mainPageTitle =
    activeTab === 'dashboard' ? 'Overview'
      : activeTab === 'create' ? (editingId ? 'Edit Assignment' : 'Create Assignment')
      : activeTab === 'assignments' ? 'My Assignments'
      : activeTab === 'submissions' ? 'Submissions'
      : activeTab === 'contentCheck' || activeTab === 'plagiarism'
        ? 'Plagiarism & AI Detection'
      : activeTab === 'contentCheckHistory' ? 'Detection History'
      : activeTab === 'evaluationHistory' ? 'Evaluation History'
      : 'Students';

  const pageTitle =
    shellView === 'profile' ? 'Personal Details'
      : shellView === 'settings' ? 'Settings'
      : mainPageTitle;

  // ─── Render ────────────────────────────────────────────────
  return (
    <>
    <DashboardNavShell
      widthClass="w-64"
      desktopMode="flow"
      mobileTitle="QuickCheck Hub"
      pageTitle={pageTitle}
      headerActions={
        <DashboardTopBar
          role="teacher"
          onLogout={handleLogout}
          onOpenProfile={() => setShellView('profile')}
          onOpenSettings={() => setShellView('settings')}
        />
      }
      sidebar={
        <div className="p-5 flex flex-col flex-1 min-h-0">
          <div className="qc-sidebar-brand">
            <span className="qc-sidebar-brand__mark"><ShieldCheck size={18}/></span>
            <div>
              <span className="qc-sidebar-brand__text">QuickCheck Hub</span>
              <span className="qc-sidebar-brand__role">Teacher</span>
            </div>
          </div>
          <nav className="qc-sidebar-nav flex flex-col gap-0.5" aria-label="Teacher navigation">
            <DashboardNavItem icon={<Layout size={18}/>} label="Overview" active={shellView === 'main' && activeTab==='dashboard'} onClick={() => openMainTab('dashboard')} />
            <DashboardNavItem icon={<PlusCircle size={18}/>} label={editingId ? 'Edit Assignment' : 'Create Assignment'} active={shellView === 'main' && activeTab==='create'} onClick={() => { setShellView('main'); setActiveTab('create'); }} />
            <DashboardNavItem icon={<BookOpen size={18}/>} label="My Assignments" active={shellView === 'main' && activeTab==='assignments'} onClick={() => openMainTab('assignments')} />
            <DashboardNavItem icon={<ClipboardCheck size={18}/>} label="Submissions" active={shellView === 'main' && activeTab==='submissions'} onClick={() => openMainTab('submissions')} />
            <DashboardNavItem icon={<ShieldAlert size={18}/>} label="Plagiarism & AI Detection" active={shellView === 'main' && (activeTab==='contentCheck' || activeTab==='plagiarism')} onClick={() => openMainTab('contentCheck')} />
            <DashboardNavItem icon={<History size={18}/>} label="Detection History" active={shellView === 'main' && activeTab==='contentCheckHistory'} onClick={() => openMainTab('contentCheckHistory')} />
            <DashboardNavItem icon={<Sparkles size={18}/>} label="Evaluation History" active={shellView === 'main' && activeTab==='evaluationHistory'} onClick={() => openMainTab('evaluationHistory')} />
            <DashboardNavItem icon={<Users size={18}/>} label="Students" active={shellView === 'main' && activeTab==='students'} onClick={() => openMainTab('students')} />
          </nav>
          <SidebarControls />
        </div>
      }
    >
        {shellView === 'profile' ? (
          <ProfilePage onBack={() => setShellView('main')} />
        ) : shellView === 'settings' ? (
          <SettingsPage role="teacher" onBack={() => setShellView('main')} />
        ) : (
        <div className="qc-teacher-dashboard">
        {activeTab === 'dashboard' && (
          <div className="qc-overview">
            <div className="qc-page-header">
              <WelcomeHeader
                name={localStorage.getItem('userName') || ''}
                subtitle="Live analytics and classroom performance."
              />
            </div>
            <div className="qc-overview__stats grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard label="Total Assignments" value={stats.totalCreated} icon={<BookOpen size={16}/>}/>
              <StatCard label="Total Students" value={stats.totalStudents} icon={<Users size={16}/>}/>
              <StatCard label="Pending Graded" value={stats.pendingCount} icon={<Clock size={16}/>}/>
              <StatCard label="Successful Graded" value={stats.completedCount} icon={<CheckCircle size={16}/>}/>
            </div>
            <div className="qc-overview__charts qc-overview__charts--split">
              <div className="lg:col-span-1 qc-card qc-overview__panel teacher-box">
                <h3 className="font-semibold mb-2 flex items-center gap-2"><TrendingUp className="accent-text" size={18}/> Activity Insights</h3>
                <div className="qc-overview__plot">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false}/>
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill:'var(--chart-axis)',fontSize:11}}/>
                      <YAxis axisLine={false} tickLine={false} tick={{fill:'var(--chart-axis)',fontSize:11}}/>
                      <Tooltip cursor={{fill:'#ffffff05'}} contentStyle={{backgroundColor:'var(--chart-tooltip-bg)',border:'1px solid var(--border)',borderRadius:'12px'}}/>
                      <Bar dataKey="count" fill="var(--chart-primary)" radius={[6,6,0,0]} barSize={40}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="qc-card qc-overview__panel items-center teacher-box">
                <h3 className="font-semibold mb-1">Grading Progress</h3>
                <p className="theme-muted text-xs mb-2 shrink-0">Click a slice for details</p>

                {activePieIndex !== null && (
                  <div className={`mb-4 px-6 py-3 rounded-2xl border text-center ${activePieIndex === 0 ? 'accent-soft' : 'accent-soft'}`}>
                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{pieData[activePieIndex].name} Submissions</p>
                    <p className="text-3xl font-black accent-text">{pieData[activePieIndex].value}</p>
                  </div>
                )}

                <div className="qc-overview__plot">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        innerRadius="46%" outerRadius="68%" paddingAngle={6} dataKey="value"
                        onClick={(_, index) => setActivePieIndex(activePieIndex === index ? null : index)}
                        style={{ cursor: 'pointer' }}
                      >
                        <Cell fill="var(--chart-primary)" fillOpacity={1} stroke="var(--surface)" strokeWidth={2}/>
                        <Cell fill="var(--chart-secondary)" fillOpacity={1} stroke="var(--surface)" strokeWidth={2}/>
                      </Pie>
                      <Tooltip content={<CustomPieTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex gap-4 mt-2 shrink-0">
                  <LegendItem color="bg-slate-500"   label="Pending"/>
                  <LegendItem color="bg-emerald-500" label="Graded"/>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ══ CREATE TAB ══ */}
        {activeTab === 'create' && (
          <div className="qc-create-form">
            <div className="qc-page-header">
              <div>
                <h2 className="qc-page-title">{editingId ? 'Update Assignment' : 'New Assignment'}</h2>
                <p className="qc-page-subtitle">Define the task, deadline, and supporting materials.</p>
              </div>
            </div>
            <form onSubmit={handleCreateOrUpdate} className="qc-card qc-create-form__body">
              <div className="qc-create-form__field">
                <label className="qc-label">Assignment Title <span className="text-red-400" aria-hidden="true">*</span></label>
                <input type="text" className="qc-input teacher-box" value={form.title} onChange={e => { setForm({...form, title:e.target.value}); setFormErrors((prev) => ({ ...prev, title: undefined })); }} placeholder="e.g. System Design Analysis" maxLength={100} aria-required="true" aria-invalid={Boolean(formErrors.title)}/>
                {formErrors.title ? <p className="text-red-400 text-[11px] mt-1.5 font-semibold" role="alert">{formErrors.title}</p> : null}
              </div>

              <div className="qc-create-form__meta">
                <div className="qc-create-form__field">
                  <label className="qc-label">Total Marks <span className="text-red-400" aria-hidden="true">*</span></label>
                  <input type="number" min="1" max="100" step="1" className="qc-input teacher-box" value={form.points} onChange={e => { setForm({...form, points:e.target.value}); setFormErrors((prev) => ({ ...prev, points: undefined })); }} placeholder="e.g. 30" aria-required="true" aria-invalid={Boolean(formErrors.points)}/>
                  {formErrors.points ? <p className="text-red-400 text-[11px] mt-1.5 font-semibold" role="alert">{formErrors.points}</p> : null}
                </div>
                <div className="qc-create-form__field">
                  <label className="qc-label">Start date and time <span className="text-red-400" aria-hidden="true">*</span></label>
                  <input type="datetime-local" className="qc-input teacher-box" value={form.startDate} onChange={e => { setForm({...form, startDate:e.target.value}); setFormErrors((prev) => ({ ...prev, startDate: undefined })); }} aria-required="true" aria-invalid={Boolean(formErrors.startDate)}/>
                  {formErrors.startDate ? (
                    <div className="mt-1.5 space-y-1.5">
                      <p className="text-red-400 text-[11px] font-semibold" role="alert">{formErrors.startDate}</p>
                      <button
                        type="button"
                        className="text-[10px] font-black uppercase tracking-widest accent-text hover:underline"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            startDate: suggestStartDatetimeLocal(Date.now(), 5 * 60 * 1000),
                          }));
                          setFormErrors((prev) => ({ ...prev, startDate: undefined }));
                        }}
                      >
                        Set start to 5 minutes from now
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="qc-create-form__field">
                  <label className="qc-label">Due date and time <span className="text-red-400" aria-hidden="true">*</span></label>
                  <input type="datetime-local" className="qc-input teacher-box" value={form.deadline} onChange={e => { setForm({...form, deadline:e.target.value}); setFormErrors((prev) => ({ ...prev, deadline: undefined })); }} aria-required="true" aria-invalid={Boolean(formErrors.deadline)}/>
                  {formErrors.deadline ? <p className="text-red-400 text-[11px] mt-1.5 font-semibold" role="alert">{formErrors.deadline}</p> : null}
                </div>
              </div>
              <p className="qc-create-form__hint">Whole marks from 1 to 100. Dates and times use Asia/Karachi.</p>

              <div className="qc-create-form__field">
                <label className="qc-label">Reference File <span className="text-red-400" aria-hidden="true">*</span></label>
                <div className={`qc-create-form__file teacher-box ${formErrors.file ? 'is-invalid' : ''}`} onClick={() => fileInputRef.current.click()} role="button" tabIndex={0} aria-invalid={Boolean(formErrors.file)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click(); } }}>
                  <input type="file" ref={fileInputRef} className="hidden" accept={ACADEMIC_ACCEPT} onChange={handleFileChange}/>
                  {form.file ? (
                    <div className="qc-create-form__file-row">
                      <CheckCircle size={18} className="accent-text shrink-0"/>
                      <span className="qc-create-form__file-name">{form.file.name}</span>
                      <X className="text-slate-500 hover:text-white shrink-0" size={16} onClick={e => { e.stopPropagation(); setForm({...form, file:null}); }}/>
                    </div>
                  ) : form.existingFileName ? (
                    <div className="qc-create-form__file-stack">
                      <div className="qc-create-form__file-row">
                        <CheckCircle size={18} className="accent-text shrink-0"/>
                        <span className="qc-create-form__file-name">Current file: {form.existingFileName}</span>
                      </div>
                      <div className="qc-create-form__file-actions">
                        <button type="button" className="accent-text" onClick={async (e) => { e.stopPropagation(); try { await openProtectedPreview(teacherService.previewAssignment(form.existingFileId), form.existingFileName, { downloadUrl: teacherService.downloadAssignment(form.existingFileId) }); } catch (err) { alert(err.message); } }}>Preview current</button>
                        <span className="theme-muted">Click this box to replace it</span>
                      </div>
                    </div>
                  ) : (
                    <div className="qc-create-form__file-row">
                      <FileUp size={16} className="text-slate-500 shrink-0" aria-hidden="true"/>
                      <span className="qc-create-form__file-title">Upload Reference File</span>
                      <span className="qc-create-form__file-hint">Required for new assignments</span>
                    </div>
                  )}
                </div>
                {formErrors.file ? <p className="text-red-400 text-[11px] mt-1.5 font-semibold" role="alert">{formErrors.file}</p> : null}
              </div>

              <div className="qc-create-form__actions">
                <button type="button" className="qc-btn qc-btn-secondary teacher-box" onClick={handleCancelCreate} disabled={savingAssignment}>
                  Cancel
                </button>
                <button type="submit" className="qc-btn qc-btn-primary teacher-box" disabled={savingAssignment} aria-busy={savingAssignment}>
                  {savingAssignment ? (editingId ? 'Updating…' : 'Uploading…') : (editingId ? 'Update Assignment' : 'Upload Assignment')}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ══ ASSIGNMENTS TAB ══ */}
        {activeTab === 'assignments' && (
          <div className="qc-assignment-workspace animate-in fade-in duration-500">
            <div className="qc-assignment-workspace__header">
              <div className="qc-assignment-workspace__heading">
                <div className="qc-assignment-workspace__title-row">
                  <FileText size={22} className="qc-assignment-workspace__title-icon" aria-hidden="true" />
                  <h1 className="qc-page-title">Assignment Workspace</h1>
                </div>
                <p className="qc-page-subtitle">Manage your assignments</p>
              </div>
              <div className="qc-list-toolbar">
                <OverflowMenu
                  label="Manage assignments"
                  buttonLabel="Manage"
                  items={[
                    assignmentShelf === 'active'
                      ? {
                          id: 'archive-all-assignments',
                          label: 'Archive All Active',
                          icon: <Archive size={14} />,
                          disabled: !assignments.some((a) => a.status !== 'archived'),
                          onSelect: handleArchiveAllAssignments,
                        }
                      : {
                          id: 'unarchive-all-assignments',
                          label: 'Restore All Archived',
                          icon: <RotateCcw size={14} />,
                          disabled: !assignments.some((a) => a.status === 'archived'),
                          onSelect: handleUnarchiveAllAssignments,
                        },
                    {
                      id: 'delete-all-assignments',
                      label: 'Delete All',
                      danger: true,
                      icon: <Trash2 size={14} />,
                      disabled: !visibleAssignments.length,
                      onSelect: handleDeleteAllVisibleAssignments,
                    },
                  ]}
                />
              </div>
            </div>

            <div className="qc-assignment-summary" aria-label="Assignment summary">
              <div className="qc-assignment-summary__card teacher-box">
                <div className="qc-assignment-summary__icon" aria-hidden="true">
                  <Layers size={16} />
                </div>
                <div>
                  <p className="qc-assignment-summary__label">Total Assignments</p>
                  <p className="qc-assignment-summary__value">{assignments.length}</p>
                </div>
              </div>
              <div className="qc-assignment-summary__card teacher-box">
                <div className="qc-assignment-summary__icon" aria-hidden="true">
                  <Folder size={16} />
                </div>
                <div>
                  <p className="qc-assignment-summary__label">Active Assignments</p>
                  <p className="qc-assignment-summary__value">
                    {assignments.filter((a) => a.status !== 'archived').length}
                  </p>
                </div>
              </div>
              <div className="qc-assignment-summary__card teacher-box">
                <div className="qc-assignment-summary__icon" aria-hidden="true">
                  <Archive size={16} />
                </div>
                <div>
                  <p className="qc-assignment-summary__label">Archived Assignments</p>
                  <p className="qc-assignment-summary__value">
                    {assignments.filter((a) => a.status === 'archived').length}
                  </p>
                </div>
              </div>
            </div>

            <div className="qc-segmented teacher-box mb-4" role="tablist" aria-label="Assignment shelf">
              <button
                type="button"
                role="tab"
                aria-selected={assignmentShelf === 'active'}
                className={`qc-segmented__item ${assignmentShelf === 'active' ? 'is-active' : ''}`}
                onClick={() => {
                  setAssignmentShelf('active');
                  setAssignmentPage(1);
                  setSelectedAssignments([]);
                  setManageAssignments(false);
                }}
              >
                Active
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={assignmentShelf === 'archived'}
                className={`qc-segmented__item ${assignmentShelf === 'archived' ? 'is-active' : ''}`}
                onClick={() => {
                  setAssignmentShelf('archived');
                  setAssignmentPage(1);
                  setSelectedAssignments([]);
                  setManageAssignments(false);
                }}
              >
                Archived
              </button>
            </div>

            {manageAssignments && (() => {
              const allVisibleSelected =
                visibleAssignments.length > 0 &&
                visibleAssignments.every((a) => isAssignmentSelected(selectedAssignments, a._id));
              const hasSelection = selectedAssignments.length > 0;
              const archiveLabel = allVisibleSelected ? 'Archive All' : 'Archive Selected';
              const restoreLabel = allVisibleSelected ? 'Restore All' : 'Restore Selected';
              const deleteLabel = allVisibleSelected ? 'Delete All' : 'Delete Selected';
              return (
              <div className="qc-selection-bar mb-4" role="status" aria-live="polite">
                <div className="qc-selection-bar__left">
                  <span className="qc-selection-bar__count">
                    {selectedAssignments.length} selected
                  </span>
                  <label className="qc-selection-bar__select-all">
                    <input
                      type="checkbox"
                      className="qc-check"
                      checked={allVisibleSelected}
                      onChange={(e) =>
                        setSelectedAssignments(
                          e.target.checked
                            ? visibleAssignments.map((a) => normalizeAssignmentId(a._id)).filter(Boolean)
                            : []
                        )
                      }
                    />
                    Select All
                  </label>
                </div>
                <div className="qc-selection-bar__actions">
                  {hasSelection && assignmentShelf === 'active' && (
                    <button
                      type="button"
                      onClick={
                        allVisibleSelected
                          ? handleArchiveAllAssignments
                          : handleArchiveSelectedAssignments
                      }
                      disabled={confirmBusy}
                      className="qc-chat-toolbar-btn"
                    >
                      <Archive size={13} aria-hidden="true" /> {archiveLabel}
                    </button>
                  )}
                  {hasSelection && assignmentShelf === 'archived' && (
                    <button
                      type="button"
                      onClick={
                        allVisibleSelected
                          ? handleUnarchiveAllAssignments
                          : handleUnarchiveSelectedAssignments
                      }
                      disabled={confirmBusy}
                      className="qc-chat-toolbar-btn"
                    >
                      <RotateCcw size={13} aria-hidden="true" /> {restoreLabel}
                    </button>
                  )}
                  {hasSelection && (
                    <button
                      type="button"
                      onClick={
                        allVisibleSelected
                          ? handleDeleteAllVisibleAssignments
                          : handleDeleteSelectedAssignments
                      }
                      disabled={confirmBusy}
                      className="qc-chat-toolbar-btn danger"
                    >
                      <Trash2 size={13} aria-hidden="true" /> {deleteLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    className="qc-selection-exit"
                    title="Exit selection"
                    aria-label="Exit selection mode"
                    onClick={() => {
                      setManageAssignments(false);
                      setSelectedAssignments([]);
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              );
            })()}

            <div className="qc-assignment-list qc-asgn-box-list teacher-panel-wrap" ref={assignmentsListRef}>
              {pagedAssignments.map((asgn) => {
                const isArchived = asgn.status === 'archived';
                const isOverdue = !isArchived && new Date(asgn.deadline) < new Date();
                const isInactive = !isArchived && (asgn.status === 'deactive' || isOverdue);
                const assignmentId = normalizeAssignmentId(asgn._id);
                const assignmentTitle = String(asgn.title || '').trim() || 'Assignment';
                const questionFileName = asgn.originalFileName || 'assignment';
                const hasQuestionFile = Boolean(asgn.file || asgn.originalFileName);
                const questionType = getFileTypeMeta(questionFileName);
                const questionSizeMeta = buildFileMeta(
                  questionFileName,
                  asgn.questionFile?.size ?? asgn.fileSize ?? asgn.assignmentFileSize ?? null
                );
                const overflowItems = isArchived
                  ? [{
                      id: `edit-assignment-${assignmentId}`,
                      label: 'Edit',
                      icon: <Edit3 size={14} />,
                      onSelect: () => handleEditSetup(asgn),
                    }, {
                      id: `unarchive-assignment-${assignmentId}`,
                      label: 'Unarchive',
                      icon: <RotateCcw size={14} />,
                      onSelect: () => handleUnarchiveAssignment(asgn._id),
                    }, {
                      id: `delete-assignment-${assignmentId}`,
                      label: 'Delete',
                      danger: true,
                      icon: <Trash2 size={14} />,
                      onSelect: () => handleDeleteAssignment(asgn._id),
                    }]
                  : [{
                      id: `edit-assignment-${assignmentId}`,
                      label: 'Edit',
                      icon: <Edit3 size={14} />,
                      onSelect: () => handleEditSetup(asgn),
                    }, {
                      id: `archive-assignment-${assignmentId}`,
                      label: 'Archive',
                      icon: <Archive size={14} />,
                      onSelect: () => handleArchiveAssignment(asgn._id),
                    }, {
                      id: `delete-assignment-${assignmentId}`,
                      label: 'Delete',
                      danger: true,
                      icon: <Trash2 size={14} />,
                      onSelect: () => handleDeleteAssignment(asgn._id),
                    }];
                const selected = isAssignmentSelected(selectedAssignments, assignmentId);
                const openQuestionFile = async () => {
                  if (!hasQuestionFile) return;
                  try {
                    await openProtectedPreview(
                      teacherService.previewAssignment(asgn._id),
                      questionFileName,
                      { downloadUrl: teacherService.downloadAssignment(asgn._id) }
                    );
                  } catch (e) {
                    alert(e.message);
                  }
                };
                return (
                  <article
                    key={assignmentId || asgn._id}
                    className={`qc-asgn-box qc-asgn-box--teacher teacher-box ${selected ? 'is-selected' : ''} ${manageAssignments ? 'is-selecting' : ''}`}
                    onDoubleClick={(event) => {
                      if (event.target?.closest?.('button, a, input, label, .qc-asgn-box__file-link, .qc-file-link, .qc-view-file-btn, .qc-overflow-menu')) return;
                      event.preventDefault();
                      if (!manageAssignments) setManageAssignments(true);
                      setSelectedAssignments((prev) => {
                        if (isAssignmentSelected(prev, assignmentId)) return prev;
                        return toggleAssignmentSelection(prev, assignmentId);
                      });
                    }}
                  >
                    <div className="qc-asgn-box__grid">
                      {manageAssignments ? (
                        <div className="qc-asgn-box__select">
                          <input
                            type="checkbox"
                            className="qc-check"
                            aria-label={`Select assignment ${assignmentTitle}`}
                            checked={selected}
                            onClick={(event) => event.stopPropagation()}
                            onChange={() =>
                              setSelectedAssignments((prev) =>
                                toggleAssignmentSelection(prev, assignmentId)
                              )
                            }
                          />
                        </div>
                      ) : null}
                      <div className="qc-asgn-box__icon" aria-hidden="true">
                        <FileText size={20} strokeWidth={2.2} />
                      </div>
                      <div className="qc-asgn-box__copy min-w-0">
                        <h3 className="qc-asgn-box__title" title={assignmentTitle}>
                          {assignmentTitle}
                        </h3>
                        <p className="qc-asgn-box__date">
                          <CalendarDays size={11} aria-hidden="true" />
                          Start: {formatAssignmentCardDate(asgn.startDate)}
                        </p>
                        <p className={`qc-asgn-box__date${isOverdue ? ' is-danger' : ''}`}>
                          <CalendarDays size={11} aria-hidden="true" />
                          Due: {formatAssignmentCardDate(asgn.deadline)}
                        </p>
                      </div>
                      <div className="qc-asgn-box__files min-w-0">
                        <div className="qc-asgn-box__file qc-asgn-box__file--question min-w-0">
                          <p className="qc-asgn-box__file-label">Question File</p>
                          {hasQuestionFile ? (
                            <button
                              type="button"
                              className="qc-asgn-box__file-link min-w-0"
                              onClick={openQuestionFile}
                            >
                              <span
                                className={`qc-asgn-box__type qc-asgn-box__type--len-${assignmentFileTypeBadgeLabelLen(questionType.label)}`}
                                style={{ background: questionType.bg, color: questionType.color }}
                                aria-hidden="true"
                              >
                                {questionType.label}
                              </span>
                              <div className="qc-asgn-box__file-meta min-w-0">
                                <p className="qc-asgn-box__file-name">
                                  {questionFileName}
                                </p>
                                <p className="qc-asgn-box__file-sub">
                                  {questionType.metaLabel}
                                  {questionSizeMeta.sizeKnown ? ` • ${questionSizeMeta.sizeLabel}` : ''}
                                </p>
                              </div>
                            </button>
                          ) : (
                            <p className="qc-asgn-box__empty">— <strong>No attachment</strong></p>
                          )}
                        </div>
                      </div>
                      <div className="qc-asgn-box__status min-w-0">
                        <div className="qc-asgn-box__badges">
                          {isArchived ? (
                            <StatusBadge label="Archived" tone="pending" />
                          ) : isInactive ? (
                            <StatusBadge status="deactive" label="Inactive" />
                          ) : (
                            <StatusBadge status="active" />
                          )}
                        </div>
                      </div>
                      <div className="qc-asgn-box__menu" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                          <div className="qc-asgn-box__menu-wrap">
                          <OverflowMenu
                            label={`More actions for ${assignmentTitle}`}
                            items={overflowItems}
                          />
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
              {visibleAssignments.length === 0 && (
                <NoDataMessage
                  icon={<BookOpen size={40}/>}
                  message={assignmentShelf === 'archived' ? 'No archived assignments.' : 'No active assignments found.'}
                />
              )}
              <TeacherPagination
                from={assignmentRange.from}
                to={assignmentRange.to}
                total={assignmentRange.total}
                page={safeAssignmentPage}
                totalPages={assignmentTotalPages}
                onPrevious={() => {
                  setAssignmentPage((p) =>
                    goToPreviousSubmissionPage(p, assignmentTotalPages)
                  );
                  scrollTeacherListTop(assignmentsListRef);
                }}
                onNext={() => {
                  setAssignmentPage((p) =>
                    goToNextSubmissionPage(p, assignmentTotalPages)
                  );
                  scrollTeacherListTop(assignmentsListRef);
                }}
              />
            </div>
          </div>
        )}

        {/* ══ SUBMISSIONS TAB ══ */}
        {activeTab === 'submissions' && (
          <div className="qc-submissions-page">
            <header className="qc-submissions-header">
              <div className="qc-submissions-header__copy">
                <div className="qc-submissions-header__title-row">
                  <ClipboardCheck size={22} className="qc-submissions-header__icon" aria-hidden="true" />
                  <h1 className="qc-page-title">Submissions</h1>
                </div>
                <p className="qc-page-subtitle">
                  Review, evaluate, and publish student submissions.
                </p>
              </div>
              <div className="qc-submissions-toolbar">
                <button
                  type="button"
                  onClick={handleAiEvaluation}
                  disabled={aiLoading}
                  className="qc-btn qc-btn-primary"
                >
                  {aiLoading ? <Loader2 size={14} className="animate-spin"/> : <Sparkles size={14}/>}
                  AI Evaluate
                </button>
                <button
                  type="button"
                  onClick={handlePublishBulk}
                  disabled={isPublishing}
                  className="qc-btn qc-btn-primary"
                >
                  {isPublishing ? <Loader2 size={14} className="animate-spin"/> : <Send size={14}/>}
                  Publish Marks
                </button>
              </div>
            </header>

            {selectSubmissionsMode && (
              <div className="qc-selection-bar" role="status" aria-live="polite">
                <div className="qc-selection-bar__left">
                  <label className="qc-selection-bar__select-all">
                    <input
                      type="checkbox"
                      className="qc-check"
                      aria-label="Select all filtered submissions"
                      checked={
                        filteredSubmissions.slice(0, 40).length > 0 &&
                        selectedSubmissions.length === filteredSubmissions.slice(0, 40).length
                      }
                      onChange={(e) => handleSelectAllSubmissions(e.target.checked)}
                    />
                    Select All
                  </label>
                  <span className="qc-selection-bar__count">
                    <span className={selectedSubmissions.length >= 40 ? 'text-red-500' : 'accent-text'}>
                      {selectedSubmissions.length}
                    </span>
                    {' '}selected
                  </span>
                </div>
                <div className="qc-selection-bar__actions">
                  <button
                    type="button"
                    className="qc-btn qc-btn-secondary"
                    onClick={handleResetSelectedGrades}
                    disabled={!selectedSubmissions.length}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Reset All Grades
                  </button>
                  <button
                    type="button"
                    className="qc-btn qc-btn-danger"
                    onClick={handleDeleteSelectedSubmissions}
                    disabled={!selectedSubmissions.length}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Delete Selected
                  </button>
                  <button type="button" className="qc-btn qc-btn-ghost" onClick={clearSubmissionSelection}>
                    Clear
                  </button>
                </div>
              </div>
            )}

            <section className="qc-submissions-ai-panel" aria-label="AI grading controls">
              <div className="qc-submissions-ai-panel__instructions">
                <div className="qc-submissions-ai-panel__label">
                  <MessageSquare size={14} aria-hidden="true" /> Grading Instructions for AI
                </div>
                <textarea
                  value={aiInstructions}
                  onChange={(e) => setAiInstructions(e.target.value)}
                  className="qc-submissions-ai-panel__textarea theme-input teacher-box"
                  placeholder="Example: Evaluate out of 30 marks. Check correctness, completeness and clarity."
                />
              </div>
              <div className="qc-submissions-ai-panel__files">
                <div className="qc-submissions-ai-panel__label qc-submissions-ai-panel__label--muted">
                  <FileUp size={14} aria-hidden="true" /> Reference Files (Optional)
                </div>
                <div
                  className="qc-submissions-choose-files teacher-box"
                  role="button"
                  tabIndex={0}
                  onClick={() => multimediaInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      multimediaInputRef.current?.click();
                    }
                  }}
                >
                  <input
                    type="file"
                    ref={multimediaInputRef}
                    className="hidden"
                    accept="*/*"
                    multiple
                    onChange={handleMultimediaChange}
                  />
                  {multimediaFiles.length ? (
                    <span className="qc-submissions-choose-files__selected">
                      <CheckCircle size={12} aria-hidden="true" />
                      <span className="truncate">{multimediaFiles.length} file(s) selected</span>
                      <button
                        type="button"
                        className="qc-submissions-choose-files__clear"
                        aria-label="Clear reference files"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMultimediaFiles([]);
                          if (multimediaInputRef.current) multimediaInputRef.current.value = null;
                        }}
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    </span>
                  ) : (
                    <span>Choose Files</span>
                  )}
                </div>
              </div>
            </section>

            <div className="qc-submissions-filters" role="search" aria-label="Filter submissions">
              <label className="qc-search-field qc-submissions-filters__search teacher-box">
                <Search size={14} className="qc-search-field__icon" aria-hidden="true" />
                <span className="sr-only">Search by student or assignment</span>
                <input
                  type="search"
                  value={submissionSearch}
                  onChange={(e) => {
                    setSubmissionSearch(e.target.value);
                    setSubmissionPage(1);
                  }}
                  placeholder="Search by student or assignment"
                  className="qc-search-field__input"
                />
              </label>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={submissionAssignmentFilter}
                aria-label="Filter by assignment"
                onChange={(e) => {
                  setSubmissionAssignmentFilter(e.target.value);
                  setSubmissionPage(1);
                }}
              >
                <option value="all">All Assignments</option>
                {submissionAssignmentOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.title}</option>
                ))}
              </select>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={submissionStatusFilter}
                aria-label="Filter by status"
                onChange={(e) => {
                  setSubmissionStatusFilter(e.target.value);
                  setSubmissionPage(1);
                }}
              >
                {SUBMISSION_STATUS_FILTER_OPTIONS.map((key) => (
                  <option key={key} value={key}>
                    {teacherStatusFilterLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div className="qc-submissions-card teacher-panel-wrap" ref={submissionsListRef}>
              <table className={`qc-submissions-table${selectSubmissionsMode ? ' is-selecting' : ''}`}>
                <colgroup>
                  {selectSubmissionsMode ? <col className="qc-submissions-col-check" /> : null}
                  <col className="qc-submissions-col-student" />
                  <col className="qc-submissions-col-assignment" />
                  <col className="qc-submissions-col-qfile" />
                  <col className="qc-submissions-col-solution" />
                  <col className="qc-submissions-col-score" />
                  <col className="qc-submissions-col-status" />
                  <col className="qc-submissions-col-review" />
                  <col className="qc-submissions-col-actions" />
                </colgroup>
                <thead>
                  <tr>
                    {selectSubmissionsMode && <th className="text-center" aria-label="Selection" />}
                    <th>Student</th>
                    <th>Assignment</th>
                    <th>Question File</th>
                    <th>Solution File</th>
                    <th>Score</th>
                    <th>Status</th>
                    <th className="text-center">Review</th>
                    <th className="text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedSubmissions.map((sub) => {
                    const maxPts = sub.totalMarks || sub.assignment?.points || '--';
                    const questionFileName = sub.assignment?.originalFileName || 'question';
                    const solutionFileName = sub.originalFileName || 'student-submission';
                    const hasQuestionFile = Boolean(sub.assignment?.file && sub.assignment?._id);
                    const hasSolutionFile = Boolean(sub.file || sub.originalFileName);
                    const questionFileSize =
                      sub.assignment?.fileSize ??
                      sub.assignment?.questionFile?.size ??
                      sub.assignment?.file?.size ??
                      null;
                    const solutionFileSize =
                      sub.fileSize ??
                      sub.submissionFileSize ??
                      sub.file?.size ??
                      null;
                    const submissionStatusKey = mapTeacherSubmissionStatus(sub.status);
                    const submissionStatusMeta = getTeacherStatusMeta(submissionStatusKey);
                    const statusLabel =
                      submissionStatusMeta.labelUpper || submissionStatusMeta.label;
                    const aiScoreLabel =
                      sub.aiScore != null && Number.isFinite(Number(sub.aiScore))
                        ? `${sub.aiScore}/${maxPts}`
                        : `—/${maxPts}`;
                    const teacherScoreLabel =
                      sub.marks != null && Number.isFinite(Number(sub.marks))
                        ? `${sub.marks}/${maxPts}`
                        : `—/${maxPts}`;
                    return (
                      <tr
                        key={sub._id}
                        className={`qc-submissions-row teacher-submission-row teacher-row-card${selectedSubmissions.includes(sub._id) ? ' is-selected' : ''}`}
                        onDoubleClick={(event) => {
                          if (event.target?.closest?.('button, a, input, label, .qc-asgn-box__file-link, .qc-file-link, .qc-file-named, .qc-view-file-btn, .qc-overflow-menu, .qc-overflow-trigger')) return;
                          if (!selectSubmissionsMode) setSelectSubmissionsMode(true);
                          toggleSelect(sub._id);
                        }}
                      >
                        {selectSubmissionsMode && (
                          <td className="text-center">
                            <input
                              type="checkbox"
                              className="qc-check"
                              aria-label={`Select submission from ${sub.student?.name || 'student'}`}
                              checked={selectedSubmissions.includes(sub._id)}
                              onChange={() => toggleSelect(sub._id)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </td>
                        )}
                        <td>
                          <p className="qc-submissions-student-name">{sub.student?.name || 'Unknown'}</p>
                          <p className="qc-submissions-student-reg">
                            {sub.student?.registrationNumber || 'Not assigned'}
                          </p>
                        </td>
                        <td>
                          <span className="qc-submissions-assignment-title" title={sub.assignment?.title || 'Untitled'}>
                            {sub.assignment?.title || 'Untitled'}
                          </span>
                        </td>
                        <td>
                          {hasQuestionFile ? (
                            <div className="qc-submissions-file-cell">
                              <SubmissionFileBlock
                                fileName={questionFileName}
                                fileSizeBytes={questionFileSize}
                                onOpen={async () => {
                                  try {
                                    await openProtectedPreview(
                                      teacherService.previewAssignment(sub.assignment._id),
                                      questionFileName,
                                      {
                                        downloadUrl: teacherService.downloadAssignment(sub.assignment._id),
                                        downloadLabel: 'Download File',
                                      }
                                    );
                                  } catch (err) {
                                    alert(err.message);
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <span className="qc-file-unavailable">Not Available</span>
                          )}
                        </td>
                        <td>
                          {hasSolutionFile ? (
                            <div className="qc-submissions-file-cell">
                              <SubmissionFileBlock
                                fileName={solutionFileName}
                                fileSizeBytes={solutionFileSize}
                                onOpen={async () => {
                                  try {
                                    await openProtectedPreview(
                                      teacherService.previewSubmission(sub._id),
                                      solutionFileName,
                                      {
                                        downloadUrl: teacherService.downloadSubmission(sub._id),
                                        downloadLabel: 'Download Submission',
                                      }
                                    );
                                  } catch (err) {
                                    alert(err.message);
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <span className="qc-file-unavailable">Not Available</span>
                          )}
                        </td>
                        <td className="qc-submissions-score-cell">
                          {sub.status === 'AI_PROCESSING' ? (
                            <span className="qc-submissions-score-muted">AI grading…</span>
                          ) : (
                            <div className="qc-submissions-score">
                              <span className="qc-submissions-score__label">AI:</span>
                              <span className="qc-submissions-score__value">{aiScoreLabel}</span>
                              <span className="qc-submissions-score__label">Teacher:</span>
                              <span className="qc-submissions-score__value">{teacherScoreLabel}</span>
                            </div>
                          )}
                        </td>
                        <td className="qc-submissions-status-cell">
                          <span
                            className={teacherSubmissionPillClass(submissionStatusKey)}
                            title={submissionStatusMeta.tooltip}
                          >
                            {statusLabel}
                          </span>
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openReviewModal(sub); }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            className="qc-icon-btn teacher-box"
                            title="Review Evaluation"
                            aria-label="Review evaluation"
                          >
                            <Eye size={16} />
                          </button>
                        </td>
                        <td className="text-center" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
                          <OverflowMenu
                            className="teacher-box"
                            label={`Actions for submission ${sub.student?.name || sub._id}`}
                            items={[{
                              id: `reset-submission-${sub._id}`,
                              label: 'Reset Grade',
                              icon: <RotateCcw size={14} />,
                              onSelect: () => handleResetSubmissionGrade(sub._id),
                            }, {
                              id: `delete-submission-${sub._id}`,
                              label: 'Delete submission',
                              danger: true,
                              icon: <Trash2 size={14} />,
                              onSelect: () => handleDeleteSubmission(sub._id),
                            }]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {submissions.length === 0 && (
                <NoDataMessage icon={<ClipboardCheck size={40}/>} message="No student submissions yet." />
              )}
              {submissions.length > 0 && filteredSubmissions.length === 0 && (
                <NoDataMessage icon={<Search size={40}/>} message="No submissions match your search or filters." />
              )}
              <TeacherPagination
                from={submissionRange.from}
                to={submissionRange.to}
                total={submissionRange.total}
                page={safeSubmissionPage}
                totalPages={submissionTotalPages}
                onPrevious={() => {
                  setSubmissionPage((p) =>
                    goToPreviousSubmissionPage(p, submissionTotalPages)
                  );
                  scrollTeacherListTop(submissionsListRef);
                }}
                onNext={() => {
                  setSubmissionPage((p) =>
                    goToNextSubmissionPage(p, submissionTotalPages)
                  );
                  scrollTeacherListTop(submissionsListRef);
                }}
              />
            </div>
          </div>
        )}

        {/* ══ PLAGIARISM & AI DETECTION TAB ══ */}
        {(activeTab === 'contentCheck' || activeTab === 'plagiarism') && (
          <div className="qc-plagiarism-page animate-in fade-in duration-500 space-y-5">
            <header className="qc-submissions-header">
              <div className="qc-submissions-header__copy">
                <div className="qc-submissions-header__title-row">
                  <ShieldAlert size={22} className="qc-submissions-header__icon" aria-hidden="true" />
                  <h1 className="qc-page-title">Plagiarism & AI Detection</h1>
                </div>
                <p className="qc-page-subtitle max-w-2xl">
                  Run AI Detection, Plagiarism Check, or Both on student submissions. Results appear here as soon as each check is completed.
                </p>
              </div>
              <div className="qc-submissions-toolbar flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    loadPlagiarismWorkspace();
                    loadSimilarityHub();
                  }}
                  disabled={similarityLoading || plagiarismDataLoading}
                  className="qc-btn qc-btn-secondary teacher-btn-border"
                >
                  {(similarityLoading || plagiarismDataLoading) ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Refresh
                </button>
                <OverflowMenu
                  className="teacher-btn-border teacher-btn-border-menu"
                  label="Notify students"
                  disabled={sendingDetectionReports}
                  buttonLabel={
                    <span className="inline-flex items-center gap-1.5">
                      {sendingDetectionReports ? 'Sending…' : 'Notify Students'}
                      <ChevronDown size={14} aria-hidden="true" />
                    </span>
                  }
                  items={[
                    {
                      id: 'plag-header-notify-ai',
                      label: 'Notify AI Report',
                      icon: <Send size={14} />,
                      onSelect: () =>
                        confirmAndSendDetectionReports(
                          'ai',
                          plagiarismEligibleDetectionRows
                        ),
                    },
                    {
                      id: 'plag-header-notify-plag',
                      label: 'Notify Plagiarism Report',
                      icon: <Send size={14} />,
                      onSelect: () =>
                        confirmAndSendDetectionReports(
                          'plagiarism',
                          plagiarismEligibleDetectionRows
                        ),
                    },
                    {
                      id: 'plag-header-notify-both',
                      label: 'Notify Both Reports',
                      icon: <Send size={14} />,
                      onSelect: () =>
                        confirmAndSendDetectionReports(
                          'both',
                          plagiarismEligibleDetectionRows
                        ),
                    },
                  ]}
                />
                <button
                  type="button"
                  onClick={handlePlagiarismCheck}
                  disabled={checkingPlagiarism}
                  aria-busy={checkingPlagiarism}
                  className="qc-btn qc-btn-primary"
                >
                  {checkingPlagiarism ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
                  {checkingPlagiarism
                    ? 'Checking…'
                    : plagiarismSelectedAssignmentIds.length
                      ? `Run Check (${plagiarismSelectedAssignmentIds.length})`
                      : 'Run Check'}
                </button>
              </div>
            </header>

            {plagiarismHistoryNotice ? (
              <div
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100"
                role="status"
                aria-live="polite"
              >
                {plagiarismHistoryNotice}
              </div>
            ) : null}

            {plagiarismDataError && !isRoleAccessDeniedMessage(plagiarismDataError) ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200" role="alert">
                {plagiarismDataError}
              </div>
            ) : null}

            {similarityError &&
            similarityError !== plagiarismDataError &&
            !isRoleAccessDeniedMessage(similarityError) ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200" role="alert">
                {similarityError}
              </div>
            ) : null}

            {plagiarismCheckProgress ? (
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs text-sky-100" role="status" aria-live="polite">
                <Loader2 size={14} className="inline animate-spin mr-2" />
                {plagiarismCheckProgress}
              </div>
            ) : null}

            <div className="qc-submissions-filters" role="search" aria-label="Filter content check assignments">
              <label className="qc-search-field qc-submissions-filters__search teacher-box">
                <Search size={14} className="qc-search-field__icon" aria-hidden="true" />
                <span className="sr-only">Search by assignment title</span>
                <input
                  type="search"
                  value={plagiarismSearch}
                  onChange={(e) => {
                    setPlagiarismSearch(e.target.value);
                    setPlagiarismAssignmentPage(1);
                  }}
                  placeholder="Search by assignment title"
                  className="qc-search-field__input"
                />
              </label>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={plagiarismAssignmentFilter}
                aria-label="Filter by assignment"
                onChange={(e) => {
                  setPlagiarismAssignmentFilter(e.target.value);
                  setPlagiarismAssignmentPage(1);
                }}
                disabled={plagiarismDataLoading || Boolean(plagiarismDataError && !plagiarismAssignments.length)}
              >
                <option value="all">All Assignments</option>
                {plagiarismAssignments.map((asgn) => (
                  <option key={String(asgn._id)} value={String(asgn._id)}>
                    {asgn.title || 'Untitled assignment'}
                    {asgn.status === 'archived' ? ' (Archived)' : ''}
                  </option>
                ))}
              </select>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={plagiarismStatusFilter}
                aria-label="Filter by checking status"
                onChange={(e) => {
                  setPlagiarismStatusFilter(e.target.value);
                  setPlagiarismAssignmentPage(1);
                }}
              >
                {DETECTION_STATUS_FILTER_OPTIONS.map((key) => (
                  <option key={key} value={key}>
                    {teacherStatusFilterLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div className="teacher-panel-wrap rounded-xl border border-[var(--border)] space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <fieldset className="flex flex-wrap gap-2 m-0 p-0 border-0">
                  <legend className="sr-only">Content check type</legend>
                  {[
                    CONTENT_CHECK_TYPES.AI_DETECTION,
                    CONTENT_CHECK_TYPES.PLAGIARISM,
                    CONTENT_CHECK_TYPES.BOTH,
                  ].map((type) => (
                    <label
                      key={type}
                      className={`teacher-check-type${
                        contentCheckType === type ? ' is-selected' : ''
                      }`}
                    >
                      <input
                        type="radio"
                        className="qc-check teacher-check-type__input"
                        name="content-check-type"
                        checked={contentCheckType === type}
                        onChange={() => {
                          setContentCheckType(type);
                          setPlagiarismAssignmentPage(1);
                        }}
                      />
                      <span className="teacher-check-type__label">
                        {CONTENT_CHECK_TYPE_LABELS[type]}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </div>

              <div className="space-y-1" role="status" aria-live="polite">
                {(contentCheckType === CONTENT_CHECK_TYPES.AI_DETECTION ||
                  contentCheckType === CONTENT_CHECK_TYPES.BOTH) && (
                  <p className="w-full text-xs theme-muted leading-relaxed m-0">
                    {contentCheckAiStatusMessage}
                  </p>
                )}
                {(contentCheckType === CONTENT_CHECK_TYPES.PLAGIARISM ||
                  contentCheckType === CONTENT_CHECK_TYPES.BOTH) && (
                  <p className="w-full text-xs theme-muted leading-relaxed m-0">
                    {contentCheckPlagiarismStatusMessage}
                  </p>
                )}
              </div>

              {plagiarismSelectMode ? (
                <div className="qc-selection-bar" role="status" aria-live="polite">
                  <div className="qc-selection-bar__left">
                    <label className="qc-selection-bar__select-all">
                      <input
                        type="checkbox"
                        className="qc-check"
                        aria-label="Select all filtered assignments"
                        checked={
                          plagiarismFilteredAssignments.length > 0 &&
                          plagiarismFilteredAssignments.every((asgn) =>
                            isIdSelected(
                              plagiarismSelectedAssignmentIds,
                              asgn._id
                            )
                          )
                        }
                        onChange={(e) =>
                          handlePlagiarismSelectAllAssignments(e.target.checked)
                        }
                      />
                      Select All
                    </label>
                    <span className="qc-selection-bar__count">
                      <span className="accent-text">{plagiarismSelectedAssignmentIds.length}</span>
                      {' '}selected
                    </span>
                  </div>
                  <div className="qc-selection-bar__actions">
                    <button
                      type="button"
                      className="qc-btn qc-btn-ghost"
                      onClick={handlePlagiarismClearSelection}
                    >
                      Deselect All
                    </button>
                    <button
                      type="button"
                      className="qc-btn qc-btn-danger"
                      onClick={handlePlagiarismDeleteSelectedAssignments}
                      disabled={!plagiarismSelectedAssignmentIds.length}
                    >
                      <Trash2 size={14} aria-hidden="true" /> Delete All
                    </button>
                  </div>
                </div>
              ) : plagiarismSelectedAssignmentIds.length > 0 ? (
                <div className="qc-selection-bar" role="status">
                  <div className="qc-selection-bar__left">
                    <span className="qc-selection-bar__count">
                      <span className="accent-text">{plagiarismSelectedAssignmentIds.length}</span>
                      {' '}assignment{plagiarismSelectedAssignmentIds.length === 1 ? '' : 's'} ready to check
                    </span>
                  </div>
                  <div className="qc-selection-bar__actions">
                    <button
                      type="button"
                      className="qc-btn qc-btn-ghost"
                      onClick={handlePlagiarismClearSelection}
                    >
                      Deselect All
                    </button>
                  </div>
                </div>
              ) : null}

              {plagiarismDataLoading ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center text-xs theme-muted">
                  <Loader2 size={16} className="inline animate-spin mr-2" />
                  Loading your assignments and submissions…
                </div>
              ) : plagiarismDataError && !plagiarismAssignments.length ? (
                <div className="rounded-lg border border-dashed border-red-500/30 px-4 py-8 text-center text-xs text-red-200">
                  Assignments could not be loaded. Fix the API connection above, then press Refresh.
                </div>
              ) : !plagiarismAssignments.length ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center text-xs theme-muted">
                  No assignments created yet. Create an assignment from Create Assignment first.
                </div>
              ) : !plagiarismAssignmentsWithSolutions.length ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center text-xs theme-muted">
                  No assignments with eligible student solutions yet
                  {SAPLING_DETECTION_EXTENSIONS.length
                    ? ` (${saplingSupportedExtensionsLabel()})`
                    : ''}
                  .
                </div>
              ) : plagiarismEligibleDetectionRows.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border)] px-4 py-8 text-center text-xs theme-muted">
                  No eligible student solutions match the current search and filters.
                </div>
              ) : (
                <div className="teacher-detection-list" ref={plagiarismListRef}>
                  <div
                    className={`teacher-detect-grid teacher-detection-header${plagiarismSelectMode ? ' is-selecting' : ''}`}
                    role="row"
                  >
                    {plagiarismSelectMode ? (
                      <span className="teacher-detection-header__cell teacher-detection-card__select" aria-hidden="true" />
                    ) : null}
                    <span className="teacher-detection-header__cell teacher-detection-card__student-col">Student</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__assignment">Assignment</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__file">Solution File</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__ai">AI Detection</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__plag">Plagiarism</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__status">Status</span>
                    <span className="teacher-detection-header__cell teacher-detection-card__menu">Actions</span>
                  </div>
                  {pagedPlagiarismDetectionRows.map(({ assignment: asgn, assignmentId: rawAssignmentId, submission: sub }) => {
                    const assignmentId = normalizePlagiarismAssignmentId(rawAssignmentId || asgn._id);
                    const submissionId = String(sub?._id || '');
                    const selected = isIdSelected(plagiarismSelectedAssignmentIds, assignmentId);
                    const scoreSummary = summarizeSubmissionDetectionScores(submissionId, assignmentId, {
                      plagiarismChecks: similarityChecks,
                      aiDetectionChecks,
                    });
                    const checkStatus = deriveTeacherDetectionPairStatus(
                      scoreSummary.aiStatus,
                      scoreSummary.plagiarismStatus,
                      {
                        treatAsBoth:
                          scoreSummary.latestAiRow?.checkKind === 'both' ||
                          scoreSummary.latestPlagiarismRow?.checkKind === 'both' ||
                          Boolean(
                            scoreSummary.aiStatus && scoreSummary.plagiarismStatus
                          ),
                      }
                    );
                    const checkStatusMeta = getTeacherStatusMeta(checkStatus);
                    const mergedRow = {
                      ...latestMergedRowForAssignment(assignmentId),
                      student: sub.student || null,
                      submission: submissionId,
                      aiRow: scoreSummary.latestAiRow,
                      plagiarismRow: scoreSummary.latestPlagiarismRow,
                      // Explicit check ids so AI/Plagiarism Report never depend on
                      // assignment-level fallback fields alone.
                      aiDetectionCheckId:
                        scoreSummary.latestAiRow?._id ||
                        scoreSummary.latestAiRow?.id ||
                        null,
                      plagiarismCheckId:
                        scoreSummary.latestPlagiarismRow?._id ||
                        scoreSummary.latestPlagiarismRow?.id ||
                        null,
                      aiProbability: scoreSummary.aiProbability,
                      similarityPercent: scoreSummary.similarityPercent,
                      aiStatus: scoreSummary.aiStatus,
                      plagiarismStatus: scoreSummary.plagiarismStatus,
                    };
                    const hasAiReport = Boolean(
                      scoreSummary.latestAiRow &&
                        (scoreSummary.latestAiRow._id || scoreSummary.latestAiRow.id)
                    );
                    const hasPlagReport = Boolean(
                      scoreSummary.latestPlagiarismRow &&
                        (scoreSummary.latestPlagiarismRow._id ||
                          scoreSummary.latestPlagiarismRow.id)
                    );
                    const studentName = sub.student?.name || sub.studentName || 'Student';
                    const studentReg =
                      sub.student?.registrationNumber || sub.studentRegNo || 'Not assigned';
                    const assignmentTitle = asgn.title || 'Untitled assignment';
                    const solutionFileName = sub.originalFileName || 'solution';
                    const solutionFileSize =
                      sub.fileSize ??
                      sub.submissionFileSize ??
                      sub.file?.size ??
                      null;
                    return (
                      <article
                        key={`${assignmentId}-${submissionId}`}
                        className={`teacher-detection-card teacher-row-card ${selected ? 'is-selected' : ''} ${plagiarismSelectMode ? 'is-selecting' : ''}`}
                        onClick={(event) => {
                          if (event.target?.closest?.(
                            'button, a, input, label, .qc-overflow-menu, .qc-overflow-trigger, .teacher-file-block, .qc-asgn-box__file-link, .teacher-detection-card__ai, .teacher-detection-card__plag, .teacher-detection-card__status, .teacher-detection-card__menu'
                          )) return;
                          handlePlagiarismAssignmentClick(assignmentId);
                        }}
                        onDoubleClick={(event) => {
                          if (event.target?.closest?.(
                            'button, a, input, label, .qc-overflow-menu, .qc-overflow-trigger, .teacher-file-block, .qc-asgn-box__file-link, .teacher-detection-card__ai, .teacher-detection-card__plag, .teacher-detection-card__status, .teacher-detection-card__menu'
                          )) return;
                          event.preventDefault();
                          handlePlagiarismAssignmentDoubleClick(assignmentId);
                        }}
                      >
                        <div className="teacher-detect-grid teacher-detection-card__grid">
                          {plagiarismSelectMode ? (
                            <div className="teacher-detection-card__select">
                              <input
                                type="checkbox"
                                className="qc-check"
                                aria-label={`Select assignment ${assignmentTitle}`}
                                checked={selected}
                                onClick={(event) => event.stopPropagation()}
                                onChange={() => handlePlagiarismToggleAssignment(assignmentId)}
                              />
                            </div>
                          ) : null}

                          <div className="teacher-detection-card__student-col">
                            <p className="teacher-detection-card__student-name">{studentName}</p>
                            <p className="teacher-detection-card__student-reg">{studentReg}</p>
                          </div>

                          <div className="teacher-detection-card__assignment">
                            <p className="teacher-detection-card__assignment-title">{assignmentTitle}</p>
                          </div>

                          <div className="teacher-detection-card__file">
                            <SubmissionFileBlock
                              fileName={solutionFileName}
                              fileSizeBytes={solutionFileSize}
                              onOpen={async () => {
                                try {
                                  await openProtectedPreview(
                                    teacherService.previewSubmission(sub._id),
                                    solutionFileName,
                                    { downloadUrl: teacherService.downloadSubmission(sub._id) }
                                  );
                                } catch (err) {
                                  alert(err?.message || 'Unable to open file.');
                                }
                              }}
                            />
                          </div>

                          <div
                            className="teacher-detection-card__ai"
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <span className="teacher-detection-card__pct">
                              {formatPercentDisplay(scoreSummary.aiProbability, scoreSummary.aiStatus)}
                            </span>
                            <button
                              type="button"
                              className="qc-btn qc-btn-ghost teacher-detection-card__report"
                              disabled={!hasAiReport}
                              onClick={() => viewDetectionReportDetails(mergedRow, 'ai')}
                            >
                              AI Report
                            </button>
                          </div>

                          <div
                            className="teacher-detection-card__plag"
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <span className="teacher-detection-card__pct">
                              {formatPercentDisplay(scoreSummary.similarityPercent, scoreSummary.plagiarismStatus)}
                            </span>
                            <button
                              type="button"
                              className="qc-btn qc-btn-ghost teacher-detection-card__report"
                              disabled={!hasPlagReport}
                              onClick={() => viewDetectionReportDetails(mergedRow, 'plagiarism')}
                            >
                              Plagiarism Report
                            </button>
                          </div>

                          <div
                            className="teacher-detection-card__status"
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <div className="teacher-detection-card__badges">
                              <StatusBadge
                                className="teacher-status-pill teacher-status-pill--assignment-active"
                                status="active"
                                label="Active"
                              />
                              <span
                                className={`qc-status-pill ${teacherStatusPillClass(checkStatus)}`}
                                title={checkStatusMeta.tooltip}
                              >
                                {checkStatusMeta.label}
                              </span>
                            </div>
                          </div>

                          <div
                            className="teacher-detection-card__menu"
                            onClick={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <OverflowMenu
                              className="teacher-btn-border teacher-btn-border-menu"
                              label={`More for ${studentName} · ${assignmentTitle}`}
                              items={[
                                ...buildDetectionNotifyMenuItems({
                                  idPrefix: `plag-row-${assignmentId}-${submissionId}`,
                                  hasAiReport:
                                    hasAiReport &&
                                    String(scoreSummary.aiStatus || '').toLowerCase() ===
                                      'completed',
                                  hasPlagReport:
                                    hasPlagReport &&
                                    String(scoreSummary.plagiarismStatus || '').toLowerCase() ===
                                      'completed',
                                  aiAlreadySent: sub.aiReportShared === true,
                                  plagAlreadySent: sub.plagiarismReportShared === true,
                                  rows: [mergedRow],
                                }),
                                {
                                  id: `view-${assignmentId}-${submissionId}`,
                                  label: 'View Sapling Results',
                                  icon: <Eye size={14} />,
                                  disabled: !(hasAiReport || hasPlagReport),
                                  onSelect: () =>
                                    viewDetectionReportDetails(mergedRow, 'combined'),
                                },
                                {
                                  id: `content-check-delete-${assignmentId}-${submissionId}`,
                                  label: 'Delete Assignment',
                                  danger: true,
                                  icon: <Trash2 size={14} />,
                                  onSelect: () => handlePlagiarismDeleteAssignment(assignmentId),
                                },
                              ]}
                            />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  <TeacherPagination
                    testId="qc-plagiarism-assignment-pagination"
                    from={plagiarismAssignmentRange.from}
                    to={plagiarismAssignmentRange.to}
                    total={plagiarismAssignmentRange.total}
                    page={safePlagiarismAssignmentPage}
                    totalPages={plagiarismAssignmentTotalPages}
                    onPrevious={() => {
                      setPlagiarismAssignmentPage((p) =>
                        goToPreviousSubmissionPage(p, plagiarismAssignmentTotalPages)
                      );
                      scrollTeacherListTop(plagiarismListRef);
                    }}
                    onNext={() => {
                      setPlagiarismAssignmentPage((p) =>
                        goToNextSubmissionPage(p, plagiarismAssignmentTotalPages)
                      );
                      scrollTeacherListTop(plagiarismListRef);
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* ══ DETECTION HISTORY TAB ══ */}
        {activeTab === 'contentCheckHistory' && (
          <div className="qc-plagiarism-page animate-in fade-in duration-500 space-y-5">
            <header className="qc-submissions-header">
              <div className="qc-submissions-header__copy">
                <div className="qc-submissions-header__title-row">
                  <History size={22} className="qc-submissions-header__icon" aria-hidden="true" />
                  <h1 className="qc-page-title">Detection History</h1>
                </div>
                <p className="qc-page-subtitle max-w-2xl">
                  AI Detection and Plagiarism check records from your Plagiarism & AI Detection runs. AI assignment evaluations are listed in Evaluation History.
                </p>
              </div>
              <div className="qc-submissions-toolbar flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    loadPlagiarismWorkspace();
                    loadSimilarityHub();
                  }}
                  disabled={similarityLoading || plagiarismDataLoading}
                  className="qc-btn qc-btn-secondary teacher-btn-border"
                >
                  {(similarityLoading || plagiarismDataLoading) ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Refresh
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-secondary teacher-btn-border"
                  onClick={handleClearPlagiarismHistory}
                  disabled={
                    clearingPlagiarismHistory ||
                    similarityLoading ||
                    (similarityChecks.length === 0 && aiDetectionChecks.length === 0)
                  }
                  aria-label="Clear detection history"
                >
                  {clearingPlagiarismHistory ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={14} aria-hidden="true" />
                  )}
                  Clear History
                </button>
              </div>
            </header>

            {plagiarismHistoryNotice ? (
              <div
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100"
                role="status"
                aria-live="polite"
              >
                {plagiarismHistoryNotice}
              </div>
            ) : null}

            {similarityError ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200" role="alert">
                {similarityError}
              </div>
            ) : null}

            <div className="qc-submissions-filters" role="search" aria-label="Filter detection history">
              <label className="qc-search-field qc-submissions-filters__search teacher-box">
                <Search size={14} className="qc-search-field__icon" aria-hidden="true" />
                <span className="sr-only">Search by assignment or student</span>
                <input
                  type="search"
                  value={contentHistorySearch}
                  onChange={(e) => {
                    setContentHistorySearch(e.target.value);
                    setContentHistoryPage(1);
                  }}
                  placeholder="Search by assignment or student"
                  className="qc-search-field__input"
                />
              </label>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={contentHistoryCheckTypeFilter}
                aria-label="Filter by check type"
                onChange={(e) => {
                  setContentHistoryCheckTypeFilter(e.target.value);
                  setContentHistoryPage(1);
                }}
              >
                <option value="all">All Check Types</option>
                <option value={CONTENT_CHECK_TYPES.AI_DETECTION}>AI Detection</option>
                <option value={CONTENT_CHECK_TYPES.PLAGIARISM}>Plagiarism Check</option>
                <option value={CONTENT_CHECK_TYPES.BOTH}>Both</option>
              </select>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={contentHistoryAssignmentFilter}
                aria-label="Filter by assignment"
                onChange={(e) => {
                  setContentHistoryAssignmentFilter(e.target.value);
                  setContentHistoryPage(1);
                }}
              >
                <option value="all">All Assignments</option>
                {plagiarismAssignments.map((asgn) => (
                  <option key={`hist-${String(asgn._id)}`} value={String(asgn._id)}>
                    {asgn.title || 'Untitled assignment'}
                  </option>
                ))}
              </select>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={contentHistoryStatusFilter}
                aria-label="Filter by status"
                onChange={(e) => {
                  setContentHistoryStatusFilter(e.target.value);
                  setContentHistoryPage(1);
                }}
              >
                {HISTORY_STATUS_FILTER_OPTIONS.map((key) => (
                  <option key={key} value={key}>
                    {teacherStatusFilterLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div className="teacher-history-table-wrap" ref={historyListRef}>
              <table className="teacher-history-table">
                <colgroup>
                  <col className="teacher-history-col-student" />
                  <col className="teacher-history-col-assignment" />
                  <col className="teacher-history-col-type" />
                  <col className="teacher-history-col-ai" />
                  <col className="teacher-history-col-plag" />
                  <col className="teacher-history-col-checked" />
                  <col className="teacher-history-col-status" />
                  <col className="teacher-history-col-report" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Assignment</th>
                    <th>Check Type</th>
                    <th>AI %</th>
                    <th>Plagiarism %</th>
                    <th>Checked</th>
                    <th>Status</th>
                    <th>Report</th>
                  </tr>
                </thead>
                <tbody>
                  {similarityLoading && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        <Loader2 size={18} className="inline animate-spin mr-2" />
                        Loading detection history…
                      </td>
                    </tr>
                  )}
                  {!similarityLoading && pagedContentCheckHistory.map((row) => {
                    const hasAi = Boolean(row.aiRow || row.aiDetectionCheckId);
                    const hasPlag = Boolean(row.plagiarismRow || row.plagiarismCheckId);
                    const historyStatusKey = mapTeacherHistoryStatus(row);
                    const historyStatusMeta = getTeacherStatusMeta(historyStatusKey);
                    const rowBusy =
                      deletingDetectionHistoryId &&
                      deletingDetectionHistoryId === String(row.id);
                    return (
                      <tr key={String(row.id)} className="teacher-history-row">
                        <td className="teacher-history-student teacher-history-student-cell">
                          <p className="qc-submissions-student-name">{row.student?.name || 'Student'}</p>
                          <p className="qc-submissions-student-reg">
                            {row.student?.registrationNumber || 'Not assigned'}
                          </p>
                        </td>
                        <td>{row.assignmentTitle || 'Assignment'}</td>
                        <td>{contentCheckTypeLabel(row.checkType)}</td>
                        <td className="teacher-history-ai">
                          {row.aiProbability != null ? `${row.aiProbability}%` : '—'}
                        </td>
                        <td className="teacher-history-plag">
                          {row.similarityPercent != null ? `${row.similarityPercent}%` : '—'}
                        </td>
                        <td>{formatPlagiarismDate(row.requestedAt)}</td>
                        <td className="teacher-history-status-cell">
                          <span
                            className={`qc-status-pill ${teacherStatusPillClass(historyStatusKey)}`}
                            title={historyStatusMeta.tooltip}
                          >
                            {historyStatusMeta.label}
                          </span>
                        </td>
                        <td>
                          <OverflowMenu
                            className="teacher-btn-border teacher-btn-border-menu"
                            label={`Report actions for ${row.student?.name || 'student'}`}
                            disabled={Boolean(rowBusy)}
                            items={[
                              {
                                id: `hist-view-ai-${row.id}`,
                                label: 'View AI Report',
                                icon: <Eye size={14} />,
                                disabled: !hasAi,
                                title: hasAi ? undefined : 'No AI result',
                                onSelect: () => viewDetectionReportDetails(row, 'ai'),
                              },
                              {
                                id: `hist-view-plag-${row.id}`,
                                label: 'View Plagiarism Report',
                                icon: <Eye size={14} />,
                                disabled: !hasPlag,
                                title: hasPlag ? undefined : 'No plagiarism result',
                                onSelect: () =>
                                  viewDetectionReportDetails(row, 'plagiarism'),
                              },
                              { id: `hist-divider-${row.id}`, divider: true },
                              {
                                id: `hist-delete-${row.id}`,
                                label: rowBusy ? 'Deleting…' : 'Delete',
                                icon: <Trash2 size={14} />,
                                danger: true,
                                disabled: Boolean(rowBusy),
                                onSelect: () => handleDeleteDetectionHistoryRow(row),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {!similarityLoading &&
                    mergedContentCheckHistory.length === 0 && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        No detection checks yet. Run checks from Plagiarism & AI Detection.
                      </td>
                    </tr>
                  )}
                  {!similarityLoading &&
                    mergedContentCheckHistory.length > 0 &&
                    filteredContentCheckHistory.length === 0 && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        No detection checks match your search or filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <TeacherPagination
                testId="qc-content-check-history-pagination"
                from={contentHistoryRange.from}
                to={contentHistoryRange.to}
                total={contentHistoryRange.total}
                page={safeContentHistoryPage}
                totalPages={contentHistoryTotalPages}
                onPrevious={() => {
                  setContentHistoryPage((p) =>
                    goToPreviousSubmissionPage(p, contentHistoryTotalPages)
                  );
                  scrollTeacherListTop(historyListRef);
                }}
                onNext={() => {
                  setContentHistoryPage((p) =>
                    goToNextSubmissionPage(p, contentHistoryTotalPages)
                  );
                  scrollTeacherListTop(historyListRef);
                }}
              />
            </div>
          </div>
        )}


        {/* ══ EVALUATION HISTORY TAB ══ */}
        {activeTab === 'evaluationHistory' && (
          <div className="qc-plagiarism-page animate-in fade-in duration-500 space-y-5">
            <header className="qc-submissions-header">
              <div className="qc-submissions-header__copy">
                <div className="qc-submissions-header__title-row">
                  <Sparkles size={22} className="qc-submissions-header__icon" aria-hidden="true" />
                  <h1 className="qc-page-title">Evaluation History</h1>
                </div>
                <p className="qc-page-subtitle max-w-2xl">
                  Records of every AI evaluation run on student submissions.
                </p>
              </div>
              <div className="qc-submissions-toolbar flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => loadEvaluationHistory()}
                  disabled={evaluationHistoryLoading}
                  className="qc-btn qc-btn-secondary teacher-btn-border"
                >
                  {evaluationHistoryLoading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  Refresh
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-secondary teacher-btn-border"
                  onClick={handleClearEvaluationHistory}
                  disabled={
                    clearingEvaluationHistory ||
                    evaluationHistoryLoading ||
                    evaluationHistoryTotal === 0
                  }
                  aria-label="Clear evaluation history"
                >
                  {clearingEvaluationHistory ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 size={14} aria-hidden="true" />
                  )}
                  Clear History
                </button>
              </div>
            </header>

            {evaluationHistoryError ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200" role="alert">
                {evaluationHistoryError}
              </div>
            ) : null}

            <div className="qc-submissions-filters" role="search" aria-label="Filter evaluation history">
              <label className="qc-search-field qc-submissions-filters__search teacher-box">
                <Search size={14} className="qc-search-field__icon" aria-hidden="true" />
                <span className="sr-only">Search by student, roll number or assignment</span>
                <input
                  type="search"
                  value={evaluationHistorySearch}
                  onChange={(e) => {
                    setEvaluationHistorySearch(e.target.value);
                    setEvaluationHistoryPage(1);
                  }}
                  placeholder="Search student, roll number or assignment"
                  className="qc-search-field__input"
                />
              </label>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={evaluationHistoryAssignmentFilter}
                aria-label="Filter by assignment"
                onChange={(e) => {
                  setEvaluationHistoryAssignmentFilter(e.target.value);
                  setEvaluationHistoryPage(1);
                }}
              >
                <option value="all">All Assignments</option>
                {(plagiarismAssignments.length ? plagiarismAssignments : assignments).map((asgn) => (
                  <option key={`eval-hist-${String(asgn._id)}`} value={String(asgn._id)}>
                    {asgn.title || 'Untitled assignment'}
                  </option>
                ))}
              </select>
              <select
                className="qc-submissions-filter-select teacher-box"
                value={evaluationHistoryStatusFilter}
                aria-label="Filter by status"
                onChange={(e) => {
                  setEvaluationHistoryStatusFilter(e.target.value);
                  setEvaluationHistoryPage(1);
                }}
              >
                {EVALUATION_HISTORY_STATUS_FILTER_OPTIONS.map((key) => (
                  <option key={key} value={key}>
                    {teacherStatusFilterLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div className="teacher-history-table-wrap" ref={evaluationHistoryListRef}>
              <table className="teacher-history-table">
                <colgroup>
                  <col className="teacher-eval-history-col-student" />
                  <col className="teacher-eval-history-col-assignment" />
                  <col className="teacher-eval-history-col-solution" />
                  <col className="teacher-eval-history-col-ai" />
                  <col className="teacher-eval-history-col-teacher" />
                  <col className="teacher-eval-history-col-evaluated" />
                  <col className="teacher-eval-history-col-status" />
                  <col className="teacher-eval-history-col-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Assignment</th>
                    <th>Solution File</th>
                    <th>AI Score</th>
                    <th>Teacher Score</th>
                    <th>Evaluated</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluationHistoryLoading && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        <Loader2 size={18} className="inline animate-spin mr-2" />
                        Loading evaluation history…
                      </td>
                    </tr>
                  )}
                  {!evaluationHistoryLoading && evaluationHistoryItems.map((row) => {
                    const statusKey = String(row.status || 'ai_graded');
                    const statusMeta = getTeacherStatusMeta(statusKey);
                    const maxMarks = row.maxMarks != null ? Number(row.maxMarks) : 10;
                    const aiLabel =
                      row.aiScore != null && Number.isFinite(Number(row.aiScore))
                        ? `${row.aiScore}/${maxMarks}`
                        : `—/${maxMarks}`;
                    const teacherLabel =
                      row.teacherScore != null && Number.isFinite(Number(row.teacherScore))
                        ? `${row.teacherScore}/${maxMarks}`
                        : `—/${maxMarks}`;
                    const assignmentTitle = row.assignmentTitle || row.assignment?.title || 'Assignment';
                    const fileName = row.solutionFileName || 'Solution';
                    const rowBusy =
                      deletingEvaluationHistoryId &&
                      deletingEvaluationHistoryId === String(row.id || row._id);
                    return (
                      <tr key={String(row.id || row._id)} className="teacher-history-row">
                        <td className="teacher-history-student teacher-history-student-cell">
                          <p className="qc-submissions-student-name">{row.student?.name || 'Student'}</p>
                          <p className="qc-submissions-student-reg">
                            {row.student?.registrationNumber || 'Not assigned'}
                          </p>
                        </td>
                        <td>
                          <span className="teacher-eval-history-assignment" title={assignmentTitle}>
                            {assignmentTitle}
                          </span>
                        </td>
                        <td>
                          {row.submissionId ? (
                            <div className="qc-submissions-file-cell">
                              <SubmissionFileBlock
                                fileName={fileName}
                                fileSizeBytes={row.solutionFileSize}
                                onOpen={async () => {
                                  try {
                                    await openProtectedPreview(
                                      teacherService.previewSubmission(row.submissionId),
                                      fileName,
                                      {
                                        downloadUrl: teacherService.downloadSubmission(row.submissionId),
                                        downloadLabel: 'Download File',
                                      }
                                    );
                                  } catch (err) {
                                    alert(err.message);
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <span className="qc-file-unavailable">Not Available</span>
                          )}
                        </td>
                        <td>
                          <span
                            className={
                              row.aiScore != null
                                ? 'teacher-eval-history-score'
                                : 'teacher-eval-history-score teacher-eval-history-score--muted'
                            }
                          >
                            {aiLabel}
                          </span>
                        </td>
                        <td>
                          <span
                            className={
                              row.teacherScore != null
                                ? 'teacher-eval-history-score'
                                : 'teacher-eval-history-score teacher-eval-history-score--muted'
                            }
                          >
                            {teacherLabel}
                          </span>
                        </td>
                        <td>{formatPlagiarismDate(row.evaluatedAt)}</td>
                        <td className="teacher-history-status-cell">
                          <span
                            className={`qc-status-pill ${teacherStatusPillClass(statusKey)}`}
                            title={statusMeta.tooltip}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td>
                          <OverflowMenu
                            className="teacher-btn-border teacher-btn-border-menu"
                            label={`Evaluation actions for ${row.student?.name || 'student'}`}
                            disabled={Boolean(rowBusy)}
                            items={[
                              {
                                id: `eval-view-${row.id || row._id}`,
                                label: 'View AI Feedback',
                                icon: <Eye size={14} />,
                                onSelect: () => setEvaluationFeedbackRow(row),
                              },
                              {
                                id: `eval-open-${row.id || row._id}`,
                                label: 'Open in Submissions',
                                icon: <ExternalLink size={14} />,
                                onSelect: () => openSubmissionFromEvaluationHistory(row),
                              },
                              { id: `eval-divider-${row.id || row._id}`, divider: true },
                              {
                                id: `eval-delete-${row.id || row._id}`,
                                label: rowBusy ? 'Deleting…' : 'Delete',
                                icon: <Trash2 size={14} />,
                                danger: true,
                                disabled: Boolean(rowBusy),
                                onSelect: () => handleDeleteEvaluationHistoryRow(row),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {!evaluationHistoryLoading &&
                    evaluationHistoryTotal === 0 &&
                    !evaluationHistoryError && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        No AI evaluations yet. Run AI Evaluate from Submissions.
                      </td>
                    </tr>
                  )}
                  {!evaluationHistoryLoading &&
                    evaluationHistoryTotal > 0 &&
                    evaluationHistoryItems.length === 0 && (
                    <tr>
                      <td colSpan="8" className="teacher-history-empty">
                        No evaluation records match your search or filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <TeacherPagination
                testId="qc-evaluation-history-pagination"
                from={
                  evaluationHistoryTotal === 0
                    ? 0
                    : (evaluationHistoryPage - 1) * EVALUATION_HISTORY_PAGE_SIZE + 1
                }
                to={Math.min(
                  evaluationHistoryPage * EVALUATION_HISTORY_PAGE_SIZE,
                  evaluationHistoryTotal
                )}
                total={evaluationHistoryTotal}
                page={evaluationHistoryPage}
                totalPages={Math.max(1, evaluationHistoryTotalPages)}
                onPrevious={() => {
                  setEvaluationHistoryPage((p) =>
                    goToPreviousSubmissionPage(p, Math.max(1, evaluationHistoryTotalPages))
                  );
                  scrollTeacherListTop(evaluationHistoryListRef);
                }}
                onNext={() => {
                  setEvaluationHistoryPage((p) =>
                    goToNextSubmissionPage(p, Math.max(1, evaluationHistoryTotalPages))
                  );
                  scrollTeacherListTop(evaluationHistoryListRef);
                }}
              />
            </div>
          </div>
        )}

        {/* ══ STUDENTS TAB ══ */}
        {activeTab === 'students' && (
          <div className="animate-in fade-in duration-500">
            <h1 className="qc-page-title mb-6">Student Directory</h1>
            <div className="teacher-student-grid">
              {students.map((st) => (
                <div key={st._id} className="qc-card qc-student-dir-card teacher-student-card">
                  <div className="qc-student-avatar teacher-student-card__avatar" aria-hidden="true">
                    {(st.name || st.studentName)?.charAt(0).toUpperCase() || '?'}
                  </div>
                  <div className="teacher-student-card__copy min-w-0">
                    <h4 className="teacher-student-card__name">{st.name || st.studentName}</h4>
                    <p className="teacher-student-card__reg">
                      Reg No: {st.registrationNumber || st.regNo || st.studentRegNo || 'Not assigned'}
                    </p>
                    <p className="teacher-student-card__email">
                      {st.email || 'Email not available'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            {students.length === 0 && <NoDataMessage icon={<Users size={40}/>} message="No students are currently enrolled."/>}
          </div>
        )}
        </div>
        )}
        <AIChatbot role="teacher" showTrigger={false} />
        <MessagePanel role="teacher" showTrigger={false} />

      {/* ══ REVIEW MODAL ══ */}
      {reviewModalOpen && selectedReview && (
        <div className="qc-modal-backdrop qc-modal-backdrop--elevated" role="presentation">
          <div className="qc-review-modal teacher-box" role="dialog" aria-modal="true" aria-label="Review evaluation">
            <header className="qc-review-modal__header">
              <div className="qc-review-modal__heading min-w-0">
                <h2 className="qc-review-modal__title">Review Evaluation</h2>
                <p className="qc-review-modal__student">
                  {selectedReview.student?.name || selectedReview.studentName || 'Unknown'}
                </p>
                <p className="qc-review-modal__reg">
                  Registration No:{' '}
                  {selectedReview.student?.registrationNumber || selectedReview.studentRegNo || 'Not assigned'}
                </p>
              </div>
              <div className="qc-review-modal__header-actions">
                <button
                  type="button"
                  onClick={() => handleResetSubmissionGrade(selectedReview._id)}
                  className="qc-btn qc-btn-secondary"
                  title="Clear current grading to allow regrading"
                >
                  <RotateCcw size={14} aria-hidden="true" /> Reset Grade
                </button>
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="qc-icon-btn"
                  aria-label="Close review dialog"
                >
                  <X size={18} />
                </button>
              </div>
            </header>

            <div className="qc-review-modal__body">
              <section className="qc-review-modal__block teacher-box">
                <h3 className="qc-review-modal__label">Student Submission</h3>
                <div className="qc-review-modal__file-row">
                  {(selectedReview.file || selectedReview.originalFileName) ? (
                    <SubmissionFileBlock
                      className="qc-review-modal__file-box"
                      fileName={selectedReview.originalFileName || 'student-submission'}
                      fileSizeBytes={
                        selectedReview.fileSize ??
                        selectedReview.submissionFileSize ??
                        selectedReview.file?.size ??
                        null
                      }
                      onOpen={async () => {
                        try {
                          await openProtectedPreview(
                            teacherService.previewSubmission(selectedReview._id),
                            selectedReview.originalFileName || 'student-submission',
                            {
                              downloadUrl: teacherService.downloadSubmission(selectedReview._id),
                              downloadLabel: 'Download Submission',
                            }
                          );
                        } catch (error) {
                          alert(error.message);
                        }
                      }}
                    />
                  ) : (
                    <span className="qc-file-unavailable">Not Available</span>
                  )}
                </div>
              </section>

              <section className="qc-review-modal__block qc-review-modal__block--ai teacher-box">
                <h3 className="qc-review-modal__label flex items-center gap-1.5">
                  <Sparkles size={12} className="text-sky-500" aria-hidden="true" /> AI Feedback
                </h3>
                <div className="qc-review-modal__ai-scroll">
                  <p className="qc-review-modal__ai-summary">
                    {selectedReview.aiFeedback || 'No AI feedback available yet.'}
                  </p>
                  <div className="qc-review-modal__ai-cols">
                    <div>
                      <h4 className="qc-review-modal__sublabel is-strength">Strengths</h4>
                      {reviewContent.strengths?.length ? (
                        <ul className="qc-review-modal__bullets">
                          {reviewContent.strengths.map((item, idx) => (
                            <li key={`s-${idx}`}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="theme-muted text-xs m-0">No strengths listed.</p>
                      )}
                    </div>
                    <div>
                      <h4 className="qc-review-modal__sublabel is-improve">Improvements</h4>
                      {reviewContent.improvements?.length ? (
                        <ul className="qc-review-modal__bullets">
                          {reviewContent.improvements.map((item, idx) => (
                            <li key={`i-${idx}`}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="theme-muted text-xs m-0">No improvements listed.</p>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className="qc-review-modal__block teacher-box">
                <h3 className="qc-review-modal__label">Marks</h3>
                <p className="qc-review-modal__max">
                  Maximum Marks:{' '}
                  <strong>{selectedReview.totalMarks || selectedReview.assignment?.points || 'Not set'}</strong>
                </p>
                <div className="qc-review-modal__marks">
                  <div className="qc-review-modal__mark-card is-ai">
                    <span className="qc-review-modal__mark-label">AI Marks</span>
                    <span className="qc-review-modal__mark-value">
                      {selectedReview.aiScore ?? '—'}
                      <span className="qc-review-modal__mark-denom">
                        / {selectedReview.totalMarks || selectedReview.assignment?.points || '—'}
                      </span>
                    </span>
                  </div>
                  <div className="qc-review-modal__mark-card is-teacher">
                    <label className="qc-review-modal__mark-label" htmlFor="qc-teacher-marks">
                      Teacher Marks
                    </label>
                    <input
                      id="qc-teacher-marks"
                      type="number"
                      value={manualScore}
                      onChange={(e) => setManualScore(e.target.value)}
                      min="0"
                      max={selectedReview.totalMarks || selectedReview.assignment?.points || undefined}
                      placeholder="Enter marks"
                      aria-label="Teacher marks"
                      className="qc-review-modal__mark-input"
                    />
                  </div>
                </div>
              </section>

              <section className="qc-review-modal__block teacher-box">
                <label className="qc-review-modal__label block" htmlFor="qc-teacher-feedback">
                  Teacher Feedback
                </label>
                <textarea
                  id="qc-teacher-feedback"
                  value={teacherNote}
                  onChange={(e) => setTeacherNote(e.target.value)}
                  className="theme-input border qc-review-modal__feedback outline-none"
                  placeholder="Write clear feedback for the student…"
                  rows={4}
                />
              </section>

              <section
                className="qc-review-modal__block qc-review-modal__result-actions teacher-box"
                aria-label="Result report actions"
              >
                <h3 className="qc-review-modal__label">Result Report</h3>
                <div className="qc-review-modal__result-actions-row">
                  <button
                    type="button"
                    className="qc-btn qc-btn-primary"
                    disabled={!canExportReviewResult || Boolean(reviewExportBusy)}
                    onClick={handleReviewDownloadPdf}
                  >
                    <Download size={14} aria-hidden="true" />
                    {reviewExportBusy === 'download' ? 'Preparing…' : 'Download PDF'}
                  </button>
                  <button
                    type="button"
                    className="qc-btn qc-btn-secondary"
                    disabled={!canExportReviewResult || Boolean(reviewExportBusy)}
                    onClick={handleReviewPrint}
                  >
                    <Printer size={14} aria-hidden="true" /> Print
                  </button>
                  <button
                    type="button"
                    className="qc-btn qc-btn-secondary"
                    disabled={!canExportReviewResult || Boolean(reviewExportBusy)}
                    onClick={handleReviewShare}
                  >
                    <Share2 size={14} aria-hidden="true" />
                    {reviewExportBusy === 'share' ? 'Sharing…' : 'Share'}
                  </button>
                </div>
              </section>
            </div>

            <footer className="qc-review-modal__footer">
              <div
                className="qc-review-modal__share-flags"
                role="group"
                aria-label="Share detection reports with student"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '12px 16px',
                  alignItems: 'center',
                  width: '100%',
                  marginBottom: '8px',
                }}
              >
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={shareAiReport}
                    disabled={savingEval}
                    onChange={(e) => setShareAiReport(e.target.checked)}
                  />
                  Share AI detection report with student
                </label>
                {(selectedReview?.aiPublished ||
                  selectedReview?.teacherMarksPublished ||
                  selectedReview?.teacherFeedbackPublished ||
                  String(selectedReview?.status || '').toUpperCase() === 'PUBLISHED') ? (
                  <button
                    type="button"
                    className="qc-btn qc-btn-secondary"
                    disabled={savingEval}
                    onClick={async () => {
                      if (!selectedReview?._id || savingEval) return;
                      try {
                        setSavingEval(true);
                        const result = await teacherService.updateReportShareFlags(
                          selectedReview._id,
                          {
                            aiReportShared: shareAiReport,
                          }
                        );
                        setSelectedReview((prev) =>
                          prev
                            ? {
                                ...prev,
                                aiReportShared: result?.aiReportShared === true,
                                plagiarismReportShared:
                                  result?.plagiarismReportShared === true,
                              }
                            : prev
                        );
                        alert('✅ Report sharing updated for the student.');
                        fetchAllData();
                      } catch (err) {
                        alert(
                          '❌ Failed to update report sharing: ' +
                            (err?.response?.data?.message || err.message)
                        );
                      } finally {
                        setSavingEval(false);
                      }
                    }}
                    title="Update report sharing without re-publishing marks"
                  >
                    Update report sharing
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={handleSaveEvaluation}
                disabled={savingEval}
                className="qc-btn qc-btn-primary"
              >
                {savingEval ? <Loader2 size={14} className="animate-spin" /> : null}
                Save Teacher Grade
              </button>
              <button
                type="button"
                onClick={handlePublishAiResult}
                disabled={savingEval || selectedReview.aiScore == null}
                className="qc-btn qc-btn-primary"
                title="Publish only AI Marks and AI Feedback to the student"
              >
                <Send size={14} aria-hidden="true" />
                Publish AI Result
              </button>
              <button
                type="button"
                onClick={handlePublishAvailableResults}
                disabled={savingEval}
                className="qc-btn qc-btn-primary"
                title="Publish available AI and entered Teacher results to the student"
              >
                {savingEval ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} aria-hidden="true" />}
                Publish
              </button>
            </footer>
          </div>
        </div>
      )}

      <DetectionReportModal
        open={Boolean(detectionReportViewer.open)}
        loading={Boolean(detectionReportViewer.loading)}
        error={detectionReportViewer.error || ''}
        reportKind={detectionReportViewer.reportKind}
        report={detectionReportViewer.report}
        viewerRole="teacher"
        onClose={closeDetectionReportViewer}
      />

      {aiQuestionFilePrompt?.open && (
        <div
          className="qc-modal-backdrop qc-modal-backdrop--elevated"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !aiLoading) setAiQuestionFilePrompt(null);
          }}
        >
          <div
            className="qc-modal qc-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="qc-ai-qfile-prompt-title"
          >
            <h3 id="qc-ai-qfile-prompt-title" className="qc-confirm-dialog__title">
              Do you want to include the Question File in AI Evaluation?
            </h3>
            <p className="qc-confirm-dialog__description">
              Yes includes each selected submission&apos;s assignment question/reference file (when available).
              No evaluates using only the student&apos;s submitted work. Extra reference uploads below the instructions
              are still included only if you already attached them.
            </p>
            <div className="qc-confirm-dialog__actions">
              <button
                type="button"
                className="qc-btn qc-btn-secondary"
                disabled={aiLoading}
                onClick={() => runAiEvaluation(false)}
              >
                No
              </button>
              <button
                type="button"
                className="qc-btn qc-btn-primary"
                disabled={aiLoading}
                onClick={() => runAiEvaluation(true)}
              >
                {aiLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                Yes
              </button>
            </div>
          </div>
        </div>
      )}

    </DashboardNavShell>
    {evaluationFeedbackRow ? (
      <div
        className="qc-modal-backdrop qc-modal-backdrop--elevated qc-eval-history-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setEvaluationFeedbackRow(null);
        }}
      >
        <div
          className="qc-modal qc-eval-feedback-modal teacher-box"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qc-eval-feedback-title"
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <h3 id="qc-eval-feedback-title" className="qc-page-title mb-1">
                AI Feedback
              </h3>
              <p className="qc-page-subtitle mb-0">
                {evaluationFeedbackRow.student?.name || 'Student'}
                {evaluationFeedbackRow.student?.registrationNumber
                  ? ` · ${evaluationFeedbackRow.student.registrationNumber}`
                  : ''}
                {' · '}
                {evaluationFeedbackRow.assignmentTitle ||
                  evaluationFeedbackRow.assignment?.title ||
                  'Assignment'}
              </p>
            </div>
            <button
              type="button"
              className="qc-btn qc-btn-secondary teacher-btn-border"
              onClick={() => setEvaluationFeedbackRow(null)}
              aria-label="Close AI feedback"
            >
              <X size={14} />
            </button>
          </div>
          <p className="teacher-eval-history-score mb-2">
            AI Score:{' '}
            {evaluationFeedbackRow.aiScore != null
              ? `${evaluationFeedbackRow.aiScore}/${evaluationFeedbackRow.maxMarks ?? 10}`
              : `—/${evaluationFeedbackRow.maxMarks ?? 10}`}
          </p>
          <p className="text-xs theme-muted mb-3">
            Evaluated {formatPlagiarismDate(evaluationFeedbackRow.evaluatedAt)}
          </p>
          <div className="qc-eval-feedback-section">
            <h4>Strengths</h4>
            {Array.isArray(evaluationFeedbackRow.strengths) &&
            evaluationFeedbackRow.strengths.length ? (
              <ul>
                {evaluationFeedbackRow.strengths.map((item, idx) => (
                  <li key={`str-${idx}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs theme-muted mb-0">No strengths recorded.</p>
            )}
          </div>
          <div className="qc-eval-feedback-section">
            <h4>Improvements</h4>
            {Array.isArray(evaluationFeedbackRow.improvements) &&
            evaluationFeedbackRow.improvements.length ? (
              <ul>
                {evaluationFeedbackRow.improvements.map((item, idx) => (
                  <li key={`imp-${idx}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs theme-muted mb-0">No improvements recorded.</p>
            )}
          </div>
          <div className="qc-eval-feedback-section">
            <h4>Grading instructions</h4>
            <p className="qc-eval-feedback-instructions">
              {evaluationFeedbackRow.gradingInstructions?.trim()
                ? evaluationFeedbackRow.gradingInstructions
                : 'No grading instructions stored for this run.'}
            </p>
          </div>
        </div>
      </div>
    ) : null}

    <ConfirmDialog
      open={Boolean(confirmState)}
      title={confirmState?.title}
      description={confirmState?.description}
      detail={confirmState?.detail}
      confirmLabel={confirmState?.confirmLabel}
      cancelLabel={confirmState?.cancelLabel || 'Cancel'}
      danger={Boolean(confirmState?.danger)}
      busy={confirmBusy || clearingPlagiarismHistory || Boolean(deletingDetectionHistoryId)}
      onCancel={closeConfirm}
      onConfirm={runConfirm}
    />
    </>
  );
}

function formatAssignmentCardDate(value) {
  if (value === undefined || value === null || value === '') return 'Not specified';
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Not specified';
    return date.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return 'Not specified';
  }
}

/** Clickable question/solution file block — teacher dashboard only. */
function SubmissionFileBlock({ fileName, fileSizeBytes, onOpen, className = '' }) {
  const type = getFileTypeMeta(fileName);
  const sizeMeta = buildFileMeta(fileName, fileSizeBytes);
  const rootClass = [
    'qc-asgn-box__file-link',
    'qc-submissions-file-link',
    'teacher-file-block',
    'min-w-0',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      className={rootClass}
      onClick={(event) => {
        event.stopPropagation();
        onOpen?.();
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <span
        className={`qc-asgn-box__type qc-asgn-box__type--len-${assignmentFileTypeBadgeLabelLen(type.label)}`}
        style={{ background: type.bg, color: type.color }}
        aria-hidden="true"
      >
        {type.label}
      </span>
      <div className="qc-asgn-box__file-meta min-w-0">
        <p className="qc-asgn-box__file-name">{fileName}</p>
        <p className="qc-asgn-box__file-sub">
          {type.metaLabel}
          {sizeMeta.sizeKnown ? ` • ${sizeMeta.sizeLabel}` : ''}
        </p>
      </div>
    </button>
  );
}
