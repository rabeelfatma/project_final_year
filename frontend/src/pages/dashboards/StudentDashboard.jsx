import React, { useEffect, useRef, useState } from "react";

import { useNavigate, useSearchParams } from 'react-router-dom';

import {

  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,

  Cell, PieChart, Pie, Legend

} from 'recharts';

import {

  BookOpen, CheckCircle, Clock, FileUp, Layout,

  Award, Loader2, Download, Eye, X, FileText, Activity, TrendingUp,

  Sparkles, Info, Layers, Folder, CalendarDays, UserRound,

  Printer, Share2, CircleMinus, Trophy, FileBarChart,

} from "lucide-react";

import studentService from '../../services/studentService';
import {
  ACADEMIC_ACCEPT,
  assertAcademicFile,
  uploadDurableFile,
} from '../../services/r2UploadService';
import { getAuthToken } from '../../utils/authToken';
import './StudentDashboard.css';
import StudentPagination from './StudentPagination';
import {
  submissionsTotalPages,
  clampSubmissionPage,
  goToPreviousSubmissionPage,
  goToNextSubmissionPage,
  submissionPageMeta,
} from '../../utils/submissionsPagination';

import SidebarControls from '../../components/common/SidebarControls';

import DashboardNavShell from '../../components/common/DashboardNavShell';

import DashboardNavItem from '../../components/common/DashboardNavItem';

import DashboardTopBar from '../../components/common/DashboardTopBar';

import WelcomeHeader from '../../components/common/WelcomeHeader';

import ProfilePage from '../account/ProfilePage';

import SettingsPage from '../account/SettingsPage';

import AIChatbot from '../../components/common/AIChatbot';

import MessagePanel from '../../components/common/MessagePanel';

import SearchField from '../../components/ui/SearchField';
import OverflowMenu from '../../components/ui/OverflowMenu';

import { sortAssignmentsByDueDate } from '../../utils/assignmentSort';
import { countActiveStudentAssignments } from '../../utils/studentAssignmentActivity';
import {
  STUDENT_STATUS_OPTIONS,
  assignmentMatchesStatusFilter,
  getActivityStatus,
  getPrimarySubmissionStatus,
} from '../../utils/studentStatusBadge';

import { downloadProtectedFile, openProtectedPreview } from '../../services/fileService';
import FileMetaDisplay from '../../components/files/FileMetaDisplay';
import { buildFileMeta } from '../../utils/fileMetaDisplay';
import {
  assignmentFileTypeBadgeLabelLen,
  getFileTypeMeta,
} from '../../utils/assignmentFileTypeMeta';
import {
  downloadStudentCheckedResultPdf,
  formatResultDatePart,
  formatResultTimePart,
  printStudentCheckedResult,
  shareStudentCheckedResult,
  studentResultHasExportableReport,
} from '../../utils/studentCheckedResultExport';
import InlineStudentReportPanel from "../../components/detection/InlineStudentReportPanel";
import StatusBadge from "../../components/ui/StatusBadge";
import { getAuthHeader } from "../../utils/authToken";



export default function StudentDashboard() {

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('Overview');

  const [shellView, setShellView] = useState(() =>
    searchParams.get('view') === 'settings' ? 'settings' : 'main'
  );

  useEffect(() => {
    if (searchParams.get('view') !== 'settings') return;
    setShellView('settings');
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    // Keep tab=account for SettingsPage; drop view after applying.
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const [selectedAsgn, setSelectedAsgn] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");

  const [assignmentStatusFilter, setAssignmentStatusFilter] = useState("all");

  const [assignmentSort, setAssignmentSort] = useState("due-asc");

  const [uploadStatus, setUploadStatus] = useState({ id: null, loading: false, success: false });

  // Assignment id for which the inline duplicate-submit notice is visible (null = hidden).
  const [duplicateNoticeId, setDuplicateNoticeId] = useState(null);

  const [openReport, setOpenReport] = useState(null);



  const userName = localStorage.getItem("userName") || "Student";

  const userRegNo = localStorage.getItem("userRegNo") || "Not Assigned";



  const [studentData, setStudentData] = useState({

    name: userName,

    regNo: userRegNo,

    tasksCompleted: 0,

    performanceHistory: [],

    gradeDistribution: [],

    subjectWise: []

  });

  const [assignments, setAssignments] = useState([]);

  const [checkedResults, setCheckedResults] = useState([]);

  const STUDENT_PAGE_SIZE = 10;
  const [overviewPage, setOverviewPage] = useState(1);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const [checkedPage, setCheckedPage] = useState(1);
  const overviewListRef = useRef(null);
  const assignmentsListRef = useRef(null);
  const checkedListRef = useRef(null);

  useEffect(() => {

    const token = getAuthToken();

    if (!token) {

      navigate('/login');

      return;

    }

    fetchAllData();

  }, []);



  const fetchAllData = async () => {

    try {

      setLoading(true);

      const [stats, asgns, submissions] = await Promise.all([

        studentService.getDashboardStats(),

        studentService.getAssignments(),

        studentService.getMySubmissions(),

      ]);



      if (stats) setStudentData(prev => ({ ...prev, ...stats }));

      const assignmentRows = Array.isArray(asgns) ? asgns : [];
      const visibleAssignments = assignmentRows.filter((item) => item?.notOpenYet !== true);
      if (Array.isArray(asgns)) {
        setAssignments(visibleAssignments);
      }

      let mappedChecked = [];
      if (Array.isArray(submissions)) {
        mappedChecked = submissions
          // Only published result components are student-visible (API redacts unpublished fields).
          .filter((s) => {
            if (!s.assignment) return false;
            return (
              s.status === "PUBLISHED" ||
              s.resultStatus === "PUBLISHED" ||
              s.aiPublished === true ||
              s.teacherMarksPublished === true ||
              s.teacherFeedbackPublished === true ||
              s.aiScore != null ||
              s.marks != null ||
              Boolean(String(s.feedback || "").trim()) ||
              Boolean(String(s.aiFeedback || "").trim())
            );
          })
          .map((s) => {
            const assignment =
              s.assignment && typeof s.assignment === "object" ? s.assignment : {};
            const assignmentId = assignment._id || s.assignment;
            // Prefer populated assignment fields; fall back to the live assignments list.
            const fromList = assignmentRows.find(
              (item) => String(item._id) === String(assignmentId)
            );
            const startDate =
              assignment.startDate || s.startDate || fromList?.startDate || null;
            const deadline =
              assignment.deadline || s.deadline || fromList?.deadline || null;
            const questionName =
              assignment.originalFileName ||
              s.assignmentOriginalFileName ||
              fromList?.assignmentOriginalFileName ||
              fromList?.originalFileName ||
              "";
            const hasFile = Boolean(
              assignment.hasFile === true ||
                s.hasFile === true ||
                fromList?.hasFile === true ||
                questionName ||
                assignment.file ||
                fromList?.file
            );
            return {
              _id: assignmentId,
              title: assignment.title || fromList?.title || "Assignment",
              subject: assignment.subject || fromList?.subject || "",
              points: assignment.points ?? fromList?.points ?? null,
              startDate,
              deadline,
              // Keep AI and Teacher marks separate — never coalesce.
              marks: s.marks ?? null,
              aiScore: s.aiScore ?? null,
              totalMarks: s.totalMarks || assignment.points || fromList?.points || null,
              feedback: s.feedback || "",
              aiFeedback: s.aiFeedback || "",
              aiStrengths: s.aiStrengths || [],
              aiImprovements: s.aiImprovements || [],
              aiPublished: s.aiPublished === true,
              teacherMarksPublished: s.teacherMarksPublished === true,
              teacherFeedbackPublished: s.teacherFeedbackPublished === true,
              submissionId: s._id,
              originalFileName: questionName,
              assignmentOriginalFileName: questionName || (hasFile ? "assignment" : ""),
              assignmentFileSize:
                assignment.fileSize ??
                s.assignmentFileSize ??
                fromList?.assignmentFileSize ??
                fromList?.fileSize ??
                null,
              submissionOriginalFileName:
                s.originalFileName || s.submissionOriginalFileName || "",
              submissionFileSize: s.fileSize ?? s.submissionFileSize ?? null,
              hasFile,
              // Published results remain accessible for question/submission files.
              canAccessMaterials: true,
              notOpenYet: false,
              status: s.status,
              resultStatus: s.resultStatus || s.status,
              checkedAt: s.updatedAt || s.createdAt,
              isSubmitted: true,
              aiDetection: s.aiDetection ?? null,
              plagiarism: s.plagiarism ?? null,
            };
          });

        setCheckedResults(mappedChecked);
        setSelectedResultIds([]);
      }

      setSelectedAsgn((previous) => {
        if (!previous) return previous;
        // Checked-result modal: refresh from mapped results so dates/files stay intact.
        if (previous.submissionId) {
          const freshChecked = mappedChecked.find(
            (item) => String(item.submissionId) === String(previous.submissionId)
          );
          return freshChecked || previous;
        }
        const fresh = visibleAssignments.find(
          (item) => String(item._id) === String(previous._id)
        );
        return fresh || null;
      });

    } catch (err) {

      console.error("Dashboard Sync Error:", err);

      if (err.response?.status === 401) {

        handleLogout();

      }

    } finally {

      setLoading(false);

    }

  };



  const showAlreadySubmittedNotice = (assignmentId) => {
    const id = assignmentId?._id || assignmentId;
    if (!id) return;
    // One anchored notice on the matching card only — never a banner or global toast.
    setDuplicateNoticeId(String(id));
  };

  // Clear when leaving the current dashboard view / tab.
  useEffect(() => {
    setDuplicateNoticeId(null);
  }, [activeTab, shellView]);

  // Auto-dismiss after 3s; clear timer on dismiss, assignment change, or unmount.
  useEffect(() => {
    if (!duplicateNoticeId) return undefined;
    const timer = setTimeout(() => setDuplicateNoticeId(null), 3000);
    return () => clearTimeout(timer);
  }, [duplicateNoticeId]);

  const handleFileUpload = async (e, asgnId) => {

    const input = e.target;
    const file = input.files?.[0];

    if (!file) return;

    const current = assignments.find((item) => String(item._id) === String(asgnId));
    const alreadySubmitted = Boolean(
      current &&
      (current.canSubmit === false ||
        current.isSubmitted ||
        current.submissionId ||
        ["submitted", "published"].includes(String(current.status || "").toLowerCase()))
    );
    // Backend does not allow resubmission while a submission exists.
    if (alreadySubmitted && current?.canSubmit !== true) {
      input.value = "";
      showAlreadySubmittedNotice(asgnId);
      return;
    }

    try {
      assertAcademicFile(file);
    } catch (err) {
      alert(err.message || `Error: file not allowed.`);
      input.value = "";
      return;
    }

    if (!getAuthToken()) {

      alert("Session expired. Please login again.");

      handleLogout();

      return;

    }



    setUploadStatus({ id: asgnId, loading: true, success: false });

    const formData = new FormData();

    try {
      // Direct-to-R2 for durable submissions (shared bucket locally + on Vercel).
      const durable = await uploadDurableFile(file, 'submissions');
      formData.append('storedFileKey', durable.storedFileKey);
      formData.append('originalFileName', durable.originalFileName || '');
      formData.append('fileMimeType', durable.fileMimeType || '');
      formData.append('fileSize', String(durable.fileSize || ''));
    } catch (uploadErr) {
      const uploadStatus = uploadErr?.response?.status;
      const uploadMessage = uploadErr?.response?.data?.message;
      alert(
        uploadStatus && uploadStatus < 500 && uploadMessage
          ? uploadMessage
          : !uploadErr?.response && uploadErr?.message && !/network|axios|failed to fetch/i.test(uploadErr.message)
            ? uploadErr.message
            : 'Unable to upload file. Please try again.'
      );
      setUploadStatus({ id: null, loading: false, success: false });
      input.value = "";
      return;
    }

    try {

      const result = await studentService.submitAssignment(asgnId, formData);

      const submission = result?.submission;

      const submittedPatch = {
        isSubmitted: true,
        canSubmit: false,
        status: 'submitted',
        availabilityLabel: 'Awaiting evaluation',
        submissionId: submission?._id || null,
        // Keep assignment.originalFileName; store the student's upload name separately.
        submissionOriginalFileName: submission?.originalFileName || '',
        marks: null,
        aiScore: null,
        feedback: '',
        aiFeedback: '',
      };

      // Immediate card update from authenticated response; fetchAllData remains source of truth.
      setAssignments((previous) =>
        previous.map((item) =>
          String(item._id) === String(asgnId) ? { ...item, ...submittedPatch } : item
        )
      );
      setSelectedAsgn((previous) =>
        previous && String(previous._id) === String(asgnId)
          ? { ...previous, ...submittedPatch }
          : previous
      );

      setDuplicateNoticeId((previous) =>
        previous && String(previous) === String(asgnId) ? null : previous
      );
      setUploadStatus({ id: asgnId, loading: false, success: true });

      await fetchAllData();

      setTimeout(() => setUploadStatus({ id: null, loading: false, success: false }), 3000);

    } catch (err) {

      const errCode = err.response?.data?.code;
      const errStatus = err.response?.status;
      const errMsg = err.response?.data?.message || "";
      const isDuplicate =
        errCode === "ALREADY_SUBMITTED" ||
        /already submitted/i.test(String(errMsg));

      if (isDuplicate) {
        showAlreadySubmittedNotice(asgnId);
        await fetchAllData();
      } else {
        alert(errStatus && errStatus < 500 && errMsg ? errMsg : "Unable to submit. Please try again.");
      }

      setUploadStatus({ id: null, loading: false, success: false });

    } finally {
      input.value = "";
    }

  };



  const handleLogout = () => {

    localStorage.clear();
    sessionStorage.clear();

    navigate('/login');

  };



  const totalCount = assignments.length;

  const gradedCount = assignments.filter(a => a.status === 'PUBLISHED').length;

  const submittedCount = assignments.filter(a => a.status === 'submitted' || a.status === 'Submitted').length;

  const pendingCount = assignments.filter(a => a.status === 'pending' || !a.status).length;

  const checkedAssignments = checkedResults.length
    ? checkedResults
    : assignments.filter((a) => a.status === 'PUBLISHED');

  const filteredSortedAssignments = sortAssignmentsByDueDate(
    assignments.filter((asgn) => {
      const titleOk = String(asgn.title || "")
        .toLowerCase()
        .includes(String(searchTerm || "").toLowerCase());
      if (!titleOk) return false;
      return assignmentMatchesStatusFilter(asgn, assignmentStatusFilter);
    }),
    assignmentSort
  );

  const overviewTotalPages = submissionsTotalPages(assignments.length, STUDENT_PAGE_SIZE);
  const safeOverviewPage = clampSubmissionPage(overviewPage, overviewTotalPages);
  const overviewRange = submissionPageMeta(
    safeOverviewPage,
    STUDENT_PAGE_SIZE,
    assignments.length
  );
  const pagedOverviewAssignments = assignments.slice(
    (safeOverviewPage - 1) * STUDENT_PAGE_SIZE,
    safeOverviewPage * STUDENT_PAGE_SIZE
  );

  const assignmentTotalPages = submissionsTotalPages(
    filteredSortedAssignments.length,
    STUDENT_PAGE_SIZE
  );
  const safeAssignmentPage = clampSubmissionPage(assignmentPage, assignmentTotalPages);
  const assignmentRange = submissionPageMeta(
    safeAssignmentPage,
    STUDENT_PAGE_SIZE,
    filteredSortedAssignments.length
  );
  const pagedAssignments = filteredSortedAssignments.slice(
    (safeAssignmentPage - 1) * STUDENT_PAGE_SIZE,
    safeAssignmentPage * STUDENT_PAGE_SIZE
  );

  const checkedTotalPages = submissionsTotalPages(
    checkedAssignments.length,
    STUDENT_PAGE_SIZE
  );
  const safeCheckedPage = clampSubmissionPage(checkedPage, checkedTotalPages);
  const checkedRange = submissionPageMeta(
    safeCheckedPage,
    STUDENT_PAGE_SIZE,
    checkedAssignments.length
  );
  const pagedCheckedAssignments = checkedAssignments.slice(
    (safeCheckedPage - 1) * STUDENT_PAGE_SIZE,
    safeCheckedPage * STUDENT_PAGE_SIZE
  );

  const scrollStudentListTop = (ref) => {
    const node = ref?.current;
    if (!node) return;
    if (typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  };

  // If the current page becomes empty (filters / fewer rows), clamp to a valid page.
  useEffect(() => {
    if (overviewPage !== safeOverviewPage) setOverviewPage(safeOverviewPage);
  }, [overviewPage, safeOverviewPage]);

  useEffect(() => {
    if (assignmentPage !== safeAssignmentPage) setAssignmentPage(safeAssignmentPage);
  }, [assignmentPage, safeAssignmentPage]);

  useEffect(() => {
    if (checkedPage !== safeCheckedPage) setCheckedPage(safeCheckedPage);
  }, [checkedPage, safeCheckedPage]);

  useEffect(() => {
    if (!selectedAsgn) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setSelectedAsgn(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedAsgn]);

  const totalAssignmentCount = assignments.length;
  // Must match ACTIVE badges on cards (schedule window), not submission status.
  const activeAssignmentCount = countActiveStudentAssignments(assignments);

  const totalVsPendingData = [

    { name: 'Completed/Submitted', value: submittedCount + gradedCount },

    { name: 'Pending Action', value: pendingCount }

  ];



  const gradedPerformanceData = [

    { name: 'Total Assignments', count: totalCount },

    { name: 'Graded (Results)', count: gradedCount }

  ];





  const publishedScoreForChart = (item) => {
    if (item?.teacherMarksPublished === true && item.marks != null) return Number(item.marks);
    if (item?.aiPublished === true && item.aiScore != null) return Number(item.aiScore);
    if (item?.marks != null) return Number(item.marks);
    if (item?.aiScore != null) return Number(item.aiScore);
    return NaN;
  };

  const realPerformanceData = checkedResults

    .filter((item) => Number.isFinite(publishedScoreForChart(item)))

    .slice()

    .sort((a, b) => new Date(a.checkedAt || 0) - new Date(b.checkedAt || 0))

    .map((item) => ({
      name: item.title || 'Assignment',
      score: publishedScoreForChart(item),
      total: Number(item.totalMarks || item.points || 100),
    }));



  const realDistributionData = Array.isArray(studentData.gradeDistribution) && studentData.gradeDistribution.length

    ? studentData.gradeDistribution

    : totalVsPendingData;



  if (loading) return (

    <div className="h-screen theme-page flex items-center justify-center">

        <Loader2 className="animate-spin accent-text" size={40} />

    </div>

  );



  return (

    <DashboardNavShell

      widthClass="w-64"

      desktopMode="flow"

      mobileTitle="QuickCheck Hub"
      pageTitle={
        shellView === 'profile' ? 'Personal Details'
          : shellView === 'settings' ? 'Settings'
          : (activeTab === 'Analytics' ? 'Performance' : activeTab)
      }

      headerActions={
        <DashboardTopBar
          role="student"
          onLogout={handleLogout}
          onOpenProfile={() => setShellView('profile')}
          onOpenSettings={() => setShellView('settings')}
          onDetectionReportNotificationClick={(item) => {
            setShellView('main');
            setActiveTab('Checked');
            const submissionId = item?.meta?.submissionId;
            const reportType = item?.meta?.reportType;
            if (!submissionId) {
              setCheckedPage(1);
              return;
            }
            const idx = checkedAssignments.findIndex(
              (row) => String(row.submissionId || row._id) === String(submissionId)
            );
            if (idx < 0) {
              setCheckedPage(1);
              return;
            }
            setCheckedPage(Math.floor(idx / STUDENT_PAGE_SIZE) + 1);
            const kind =
              reportType === "plagiarism"
                ? "plagiarism"
                : reportType === "ai"
                  ? "ai"
                  : null;
            if (kind) {
              setOpenReport({ submissionId, kind });
            }
          }}
        />
      }

      sidebar={

        <div className="p-6 flex flex-col flex-1 min-h-0">

          <div className="qc-sidebar-brand">
            <span className="qc-sidebar-brand__mark"><BookOpen size={18}/></span>
            <div>
              <span className="qc-sidebar-brand__text">QuickCheck Hub</span>
              <span className="qc-sidebar-brand__role">Student</span>
            </div>
          </div>

          <nav className="qc-sidebar-nav space-y-1" aria-label="Student navigation">

            <DashboardNavItem icon={<Layout size={18}/>} label="Overview" active={shellView === 'main' && activeTab === 'Overview'} onClick={() => { setShellView('main'); setActiveTab('Overview'); setOverviewPage(1); }} />

            <DashboardNavItem icon={<FileText size={18}/>} label="My Assignments" active={shellView === 'main' && activeTab === 'Assignments'} onClick={() => { setShellView('main'); setActiveTab('Assignments'); setAssignmentPage(1); }} />

            <DashboardNavItem icon={<CheckCircle size={18}/>} label="Checked Results" active={shellView === 'main' && activeTab === 'Checked'} onClick={() => { setShellView('main'); setActiveTab('Checked'); setCheckedPage(1); }} />

            <DashboardNavItem icon={<TrendingUp size={18}/>} label="Performance" active={shellView === 'main' && activeTab === 'Analytics'} onClick={() => { setShellView('main'); setActiveTab('Analytics'); }} />

          </nav>



          <SidebarControls />

        </div>

      }

    >
        {shellView === 'profile' ? (
          <ProfilePage onBack={() => setShellView('main')} />
        ) : shellView === 'settings' ? (
          <SettingsPage role="student" onBack={() => setShellView('main')} />
        ) : (
        <div className="qc-student-dashboard">
        <header className="qc-page-header qc-student-heading">
            <div className="min-w-0">
              {activeTab === "Overview" ? (
                <WelcomeHeader
                  name={studentData.name || userName}
                  subtitle="Track assignments, submissions, and published results."
                />
              ) : (
                <>
                  <h1 className="qc-page-title">Dashboard</h1>
                  <p className="qc-page-subtitle">Track assignments, submissions, and published results.</p>
                </>
              )}
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold theme-muted uppercase tracking-wide">Roll Number</p>
              <p className="accent-text font-black">{studentData.regNo || userRegNo}</p>
            </div>
        </header>



        {activeTab === 'Overview' && (

          <div className="qc-overview">

             <div className="qc-overview__stats qc-student-stats">

                <StatCard label="Assignments" value={totalCount} color="text-sky-400" icon={<FileText size={16}/>} sub="Assigned to you" />

                <StatCard label="Submitted" value={submittedCount} color="text-slate-400" icon={<CheckCircle size={16}/>} sub="Under Review" />

                <StatCard label="Graded" value={gradedCount} color="text-sky-400" icon={<Award size={16}/>} sub="Results Published" />

                <StatCard label="Pending" value={pendingCount} color="text-slate-400" icon={<Clock size={16}/>} sub="Action Needed" />

                <StatCard label="Average Score" value={`${studentData.averageScore || 0}%`} color="text-sky-400" icon={<TrendingUp size={16}/>} sub="From graded work" />

             </div>



             <div className="qc-card qc-overview__panel qc-student-recent recent-assignments-wrapper min-h-0">

                <h2 className="text-base font-semibold flex items-center gap-2 mb-3 shrink-0"><FileUp size={18} className="accent-text"/> Recent Assignments</h2>

                <div className="qc-overview__list qc-asgn-box-list student-list-panel" ref={overviewListRef}>

                  {assignments.length > 0 ? (

                    pagedOverviewAssignments.map(asgn => (

                      <AssignmentCard
                        key={asgn._id}
                        asgn={asgn}
                        onUpload={handleFileUpload}
                        onAlreadySubmitted={showAlreadySubmittedNotice}
                        showDuplicateNotice={String(duplicateNoticeId) === String(asgn._id)}
                        onDismissDuplicate={() => setDuplicateNoticeId(null)}
                        uploadStatus={uploadStatus}
                      />

                    ))

                  ) : (

                    <p className="text-slate-500 text-xs italic">No assignments found.</p>

                  )}

                  <StudentPagination
                    from={overviewRange.from}
                    to={overviewRange.to}
                    total={overviewRange.total}
                    page={safeOverviewPage}
                    totalPages={overviewTotalPages}
                    onPrevious={() => {
                      setOverviewPage((p) =>
                        goToPreviousSubmissionPage(p, overviewTotalPages)
                      );
                      scrollStudentListTop(overviewListRef);
                    }}
                    onNext={() => {
                      setOverviewPage((p) =>
                        goToNextSubmissionPage(p, overviewTotalPages)
                      );
                      scrollStudentListTop(overviewListRef);
                    }}
                  />

                </div>

             </div>

          </div>

        )}



        {activeTab === 'Checked' && (

          <div className="space-y-5 animate-in fade-in duration-500">

            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">

              <div>

                <h2 className="qc-page-title">Checked Results</h2>

                <p className="theme-muted text-xs mt-1">Published AI and teacher-reviewed results for your submissions.</p>

              </div>

            </div>

            {checkedAssignments.length ? (
              <div className="qc-checked-results-list qc-asgn-box-list" ref={checkedListRef}>
                {pagedCheckedAssignments.map((asgn) => {
                  const submissionKey = String(asgn.submissionId || asgn._id);
                  const reportOpen =
                    openReport &&
                    String(openReport.submissionId) === submissionKey
                      ? openReport
                      : null;
                  return (
                    <CheckedResultCard
                      key={submissionKey}
                      asgn={asgn}
                      openReportKind={reportOpen?.kind || null}
                      onToggleReport={(kind) => {
                        setOpenReport((prev) => {
                          if (
                            prev &&
                            String(prev.submissionId) === submissionKey &&
                            prev.kind === kind
                          ) {
                            return null;
                          }
                          return { submissionId: asgn.submissionId || asgn._id, kind };
                        });
                      }}
                      onCloseReport={() => setOpenReport(null)}
                      onViewResult={() => setSelectedAsgn(asgn)}
                    />
                  );
                })}
                <StudentPagination
                  from={checkedRange.from}
                  to={checkedRange.to}
                  total={checkedRange.total}
                  page={safeCheckedPage}
                  totalPages={checkedTotalPages}
                  onPrevious={() => {
                    setCheckedPage((p) =>
                      goToPreviousSubmissionPage(p, checkedTotalPages)
                    );
                    scrollStudentListTop(checkedListRef);
                  }}
                  onNext={() => {
                    setCheckedPage((p) =>
                      goToNextSubmissionPage(p, checkedTotalPages)
                    );
                    scrollStudentListTop(checkedListRef);
                  }}
                />
              </div>
            ) : (
              <p className="theme-muted text-sm py-12 text-center qc-checked-results-empty border rounded-3xl">
                No checked assignments yet.
              </p>
            )}

          </div>

        )}



        {activeTab === 'Analytics' && (

          <div className="space-y-8 animate-in slide-in-from-right duration-500">

             <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 qc-performance-grid">

                <div className="qc-card qc-performance-card">

                    <h2 className="text-lg font-black uppercase text-white mb-4">Workload Distribution</h2>

                    <div className="qc-performance-chart">

                        <ResponsiveContainer width="100%" height="100%">

                            <PieChart>

                                <Pie data={realDistributionData} innerRadius={48} outerRadius={68} paddingAngle={5} dataKey="value" label>

                                    {realDistributionData.map((entry, index) => <Cell key={`cell-${index}`} fill={index === 0 ? "var(--chart-primary)" : "var(--chart-secondary)"} />)}

                                </Pie>

                                <Tooltip contentStyle={{backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--border)', borderRadius: '10px'}} />

                                <Legend />

                            </PieChart>

                        </ResponsiveContainer>

                    </div>

                </div>



                <div className="qc-card qc-performance-card">

                    <h2 className="text-lg font-black uppercase text-white mb-4">Real Score Trend</h2>

                    <div className="qc-performance-chart">

                        {realPerformanceData.length ? (

                          <ResponsiveContainer width="100%" height="100%">

                            <LineChart data={realPerformanceData}>

                              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />

                              <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={9} />

                              <YAxis domain={[0, 'auto']} stroke="var(--chart-axis)" fontSize={10} />

                              <Tooltip contentStyle={{backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--border)', borderRadius: '10px'}} />

                              <Line type="monotone" dataKey="score" name="Marks earned" stroke="var(--chart-primary)" strokeWidth={3} dot={{r:4}} />

                            </LineChart>

                          </ResponsiveContainer>

                        ) : <div className="h-full flex items-center justify-center text-slate-500 text-xs">No graded scores yet.</div>}

                    </div>

                </div>



                <div className="qc-card qc-performance-card">

                    <h2 className="text-lg font-black uppercase text-white mb-4">Grading Progress</h2>

                    <div className="qc-performance-chart">

                        <ResponsiveContainer width="100%" height="100%">

                            <BarChart data={gradedPerformanceData}>

                                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />

                                <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={10} />

                                <YAxis stroke="var(--chart-axis)" fontSize={10} allowDecimals={false} />

                                <Tooltip cursor={{fill: 'var(--chart-grid)'}} contentStyle={{backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--border)'}} />

                                <Bar dataKey="count" radius={[10, 10, 0, 0]} barSize={44}>

                                    <Cell fill="var(--chart-primary)" />

                                    <Cell fill="var(--chart-secondary)" />

                                </Bar>

                            </BarChart>

                        </ResponsiveContainer>

                    </div>

                </div>

             </div>

          </div>

        )}



        {activeTab === 'Assignments' && (

          <div className="qc-assignment-workspace qc-student-assignments animate-in slide-in-from-bottom-4 duration-500">

             <div className="qc-assignment-workspace__header">
               <div className="qc-assignment-workspace__heading">
                 <div className="qc-assignment-workspace__title-row">
                   <FileText size={22} className="qc-assignment-workspace__title-icon" aria-hidden="true" />
                   <h1 className="qc-page-title">My Assignments</h1>
                 </div>
                 <p className="qc-page-subtitle">Open question files, track due dates, and submit your work.</p>
               </div>
             </div>

             <div className="qc-assignment-summary qc-assignment-summary--student" aria-label="Assignment summary">
               <div className="qc-assignment-summary__card">
                 <div className="qc-assignment-summary__icon" aria-hidden="true">
                   <Layers size={16} />
                 </div>
                 <div>
                   <p className="qc-assignment-summary__label">Total Assignments</p>
                   <p className="qc-assignment-summary__value">{totalAssignmentCount}</p>
                 </div>
               </div>
               <div className="qc-assignment-summary__card">
                 <div className="qc-assignment-summary__icon" aria-hidden="true">
                   <Folder size={16} />
                 </div>
                 <div>
                   <p className="qc-assignment-summary__label">Active Assignments</p>
                   <p className="qc-assignment-summary__value">{activeAssignmentCount}</p>
                 </div>
               </div>
             </div>

             <div className="qc-assignments-toolbar mb-4">
               <SearchField
                 value={searchTerm}
                 onChange={(value) => {
                   setSearchTerm(value);
                   setAssignmentPage(1);
                 }}
                 placeholder="Search by title..."
                 label="Search by title..."
               />
               <div className="qc-assignments-toolbar__selects">
                 <label className="qc-toolbar-select-wrap">
                   <span className="sr-only">Sort by due date</span>
                   <select
                     className="qc-toolbar-select"
                     value={assignmentSort}
                     onChange={(event) => {
                       setAssignmentSort(event.target.value);
                       setAssignmentPage(1);
                     }}
                     aria-label="Sort by due date"
                   >
                     <option value="due-asc">Due date: Earliest first</option>
                     <option value="due-desc">Due date: Latest first</option>
                   </select>
                 </label>
                 <label className="qc-toolbar-select-wrap">
                   <span className="sr-only">Status filter</span>
                   <select
                     className="qc-toolbar-select"
                     value={assignmentStatusFilter}
                     onChange={(event) => {
                       setAssignmentStatusFilter(event.target.value);
                       setAssignmentPage(1);
                     }}
                     aria-label="Status filter"
                   >
                     {STUDENT_STATUS_OPTIONS.map((option) => (
                       <option key={option.id} value={option.id}>
                         {option.label}
                       </option>
                     ))}
                   </select>
                 </label>
               </div>
             </div>

             <div className="qc-assignment-list qc-asgn-box-list student-list-panel" ref={assignmentsListRef}>
               {pagedAssignments.map((asgn) => (
                 <AssignmentCard
                   key={asgn._id}
                   asgn={asgn}
                   onUpload={handleFileUpload}
                   onAlreadySubmitted={showAlreadySubmittedNotice}
                   showDuplicateNotice={String(duplicateNoticeId) === String(asgn._id)}
                   onDismissDuplicate={() => setDuplicateNoticeId(null)}
                   uploadStatus={uploadStatus}
                 />
               ))}
               {filteredSortedAssignments.length === 0 && (
                 <p className="theme-muted text-sm py-10 text-center">
                   No assignments found
                 </p>
               )}
               <StudentPagination
                 from={assignmentRange.from}
                 to={assignmentRange.to}
                 total={assignmentRange.total}
                 page={safeAssignmentPage}
                 totalPages={assignmentTotalPages}
                 onPrevious={() => {
                   setAssignmentPage((p) =>
                     goToPreviousSubmissionPage(p, assignmentTotalPages)
                   );
                   scrollStudentListTop(assignmentsListRef);
                 }}
                 onNext={() => {
                   setAssignmentPage((p) =>
                     goToNextSubmissionPage(p, assignmentTotalPages)
                   );
                   scrollStudentListTop(assignmentsListRef);
                 }}
               />
             </div>

          </div>

        )}



        {/* ========== ASSIGNMENT DETAIL MODAL ========== */}

        {selectedAsgn && (() => {
          const detailStatus = getPrimarySubmissionStatus(selectedAsgn);
          const totalMarks = selectedAsgn.totalMarks || selectedAsgn.points || null;
          // Backend already redacts unpublished scores — never coalesce AI ↔ Teacher.
          const aiScoreRaw = selectedAsgn.aiScore;
          const teacherMarksRaw = selectedAsgn.marks;
          const hasAiScore =
            aiScoreRaw !== undefined &&
            aiScoreRaw !== null &&
            Number.isFinite(Number(aiScoreRaw));
          const hasTeacherScore =
            teacherMarksRaw !== undefined &&
            teacherMarksRaw !== null &&
            Number.isFinite(Number(teacherMarksRaw));
          const aiPublished = selectedAsgn.aiPublished === true || hasAiScore;
          const teacherMarksPublished =
            selectedAsgn.teacherMarksPublished === true && hasTeacherScore;
          const aiText = String(selectedAsgn.aiFeedback || "").trim();
          const strengths = Array.isArray(selectedAsgn.aiStrengths) ? selectedAsgn.aiStrengths : [];
          const improvements = Array.isArray(selectedAsgn.aiImprovements)
            ? selectedAsgn.aiImprovements
            : [];
          const hasAiFeedbackContent = Boolean(aiText || strengths.length || improvements.length);
          // AI Feedback from API implies published AI result (unpublished feedback is redacted).
          const showAiResult = aiPublished || hasAiFeedbackContent;
          const showAiMarks = showAiResult && hasAiScore;
          const showTeacherMarksScore = teacherMarksPublished;
          const showResultsOverview = showAiResult || showTeacherMarksScore;
          const showAiFeedbackSection = showAiResult;
          const showTeacherFeedbackSection = showAiResult || showTeacherMarksScore;
          const teacherFeedbackText =
            selectedAsgn.teacherFeedbackPublished === true
              ? String(selectedAsgn.feedback || "").trim()
              : "";
          const anyPublishedResult =
            showAiMarks || showTeacherMarksScore || showAiFeedbackSection || Boolean(teacherFeedbackText);
          const awaitingEvaluation =
            (selectedAsgn.isSubmitted || selectedAsgn.submissionId) && !anyPublishedResult;
          const studentMeta = {
            name: studentData.name || userName,
            regNo: studentData.regNo || userRegNo,
          };
          const canExportResult = studentResultHasExportableReport(selectedAsgn);
          const isCheckedResultView = Boolean(
            selectedAsgn.submissionId && anyPublishedResult
          );

          return (
          <div
            className={`qc-student-detail-overlay${isCheckedResultView ? " qc-student-detail-overlay--view-result" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Assignment details"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSelectedAsgn(null);
            }}
          >
             <div
               className={`qc-student-detail-modal${
                 isCheckedResultView ? " qc-student-detail-modal--view-result sv-modal" : ""
               }`}
               onClick={(event) => event.stopPropagation()}
             >
                {isCheckedResultView ? (
                  <header className="qc-student-detail-modal__header qc-student-view-result-header">
                    <h2 className="qc-student-detail-modal__title">{selectedAsgn.title}</h2>
                    <div className="qc-student-view-result-header__actions">
                      <StatusBadge status={detailStatus} />
                      {canExportResult ? (
                        <>
                          <button
                            type="button"
                            className="qc-btn qc-btn-secondary qc-detection-report__action-btn"
                            onClick={async () => {
                              try {
                                await downloadStudentCheckedResultPdf(selectedAsgn, studentMeta);
                              } catch (err) {
                                alert(err?.message || "Unable to download PDF.");
                              }
                            }}
                          >
                            <Download size={14} aria-hidden="true" /> Download
                          </button>
                          <button
                            type="button"
                            className="qc-btn qc-btn-secondary qc-detection-report__action-btn"
                            onClick={() => {
                              try {
                                printStudentCheckedResult(selectedAsgn, studentMeta);
                              } catch (err) {
                                alert(err?.message || "Unable to print result.");
                              }
                            }}
                          >
                            <Printer size={14} aria-hidden="true" /> Print
                          </button>
                          <button
                            type="button"
                            className="qc-btn qc-btn-secondary qc-detection-report__action-btn"
                            onClick={async () => {
                              try {
                                const result = await shareStudentCheckedResult(
                                  selectedAsgn,
                                  studentMeta
                                );
                                if (result?.toast === "error" && result.message) {
                                  alert(result.message);
                                } else if (result?.mode === "downloaded" && result.message) {
                                  alert(result.message);
                                }
                              } catch (err) {
                                alert(err?.message || "Unable to share result.");
                              }
                            }}
                          >
                            <Share2 size={14} aria-hidden="true" /> Share
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className="qc-btn qc-btn-secondary qc-detection-report__action-btn qc-detection-report__action-btn--close"
                        onClick={() => setSelectedAsgn(null)}
                        aria-label="Close assignment details"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </header>
                ) : (
                  <>
                    <button type="button" onClick={() => setSelectedAsgn(null)} className="qc-student-detail-modal__close" aria-label="Close assignment details"><X size={18}/></button>
                    <header className="qc-student-detail-modal__header">
                      <h2 className="qc-student-detail-modal__title">{selectedAsgn.title}</h2>
                      <StatusBadge status={detailStatus} />
                    </header>
                  </>
                )}

                <div className="qc-student-detail-modal__body">
                  <section
                    className={`qc-student-detail-modal__section${isCheckedResultView ? " sv-box" : ""}`}
                    aria-label="Student Information"
                  >
                    <p className="qc-student-detail-modal__stat-label">Student</p>
                    <p className="qc-student-detail-modal__stat-text">
                      {studentMeta.name}
                      {studentMeta.regNo ? ` · ${studentMeta.regNo}` : ""}
                    </p>
                  </section>

                  <section
                    className={`qc-student-detail-modal__section${isCheckedResultView ? " sv-box" : ""}`}
                    aria-label="Assignment Schedule"
                  >
                    <p className="qc-student-detail-modal__stat-label">Schedule</p>
                    <div className="qc-student-detail-modal__meta-row">
                      <p className="qc-assignment-card__meta-item">
                        <CalendarDays size={12} aria-hidden="true" /> Start: {formatDateTime(selectedAsgn.startDate)}
                      </p>
                      <p className="qc-assignment-card__meta-item">
                        <Clock size={12} aria-hidden="true" /> Due: {formatDateTime(selectedAsgn.deadline)}
                      </p>
                    </div>
                  </section>

                  {showResultsOverview ? (
                    <section
                      className={`qc-student-detail-modal__section${isCheckedResultView ? " sv-box" : ""}`}
                      aria-label="Results Overview"
                    >
                      <p className="qc-student-detail-modal__stat-label">Results Overview</p>
                      <div className="qc-student-detail-modal__marks-grid">
                        {showAiMarks ? (
                          <div className={`qc-student-detail-modal__mark-card${isCheckedResultView ? " sv-box" : ""}`}>
                            <p className="qc-student-detail-modal__stat-label">
                              <Sparkles size={12} aria-hidden="true" /> AI Marks
                            </p>
                            <p className="qc-student-detail-modal__stat-value">
                              {Number(aiScoreRaw)}
                              {totalMarks != null ? <span className="theme-muted text-sm font-semibold"> / {totalMarks}</span> : null}
                            </p>
                          </div>
                        ) : showAiResult ? (
                          <div className={`qc-student-detail-modal__mark-card${isCheckedResultView ? " sv-box" : ""}`}>
                            <p className="qc-student-detail-modal__stat-label">
                              <Sparkles size={12} aria-hidden="true" /> AI Marks
                            </p>
                            <p className="qc-student-detail-modal__stat-text">AI Marks Not Available</p>
                          </div>
                        ) : null}
                        <div className={`qc-student-detail-modal__mark-card${isCheckedResultView ? " sv-box" : ""}`}>
                          <p className="qc-student-detail-modal__stat-label">
                            <UserRound size={12} aria-hidden="true" /> Teacher Marks
                          </p>
                          {showTeacherMarksScore ? (
                            <p className="qc-student-detail-modal__stat-value">
                              {Number(teacherMarksRaw)}
                              {totalMarks != null ? <span className="theme-muted text-sm font-semibold"> / {totalMarks}</span> : null}
                            </p>
                          ) : (
                            <p className="qc-student-detail-modal__stat-text">
                              Teacher has not graded yet.
                            </p>
                          )}
                        </div>
                      </div>
                    </section>
                  ) : awaitingEvaluation ? (
                    <p className="qc-student-detail-modal__hint">Awaiting Evaluation</p>
                  ) : null}

                  {showAiFeedbackSection ? (
                    <section
                      className={`qc-student-detail-modal__section qc-student-detail-modal__section--ai${isCheckedResultView ? " sv-box" : ""}`}
                      aria-label="AI Feedback"
                    >
                      <p className="qc-student-detail-modal__stat-label">
                        <Sparkles size={12} aria-hidden="true" /> AI Feedback
                      </p>
                      {hasAiFeedbackContent ? (
                        <div className="qc-student-ai-feedback">
                          {aiText ? (
                            <p className="qc-student-detail-modal__stat-text qc-student-detail-modal__stat-text--open">{aiText}</p>
                          ) : (
                            <p className="qc-student-detail-modal__stat-text">AI Feedback Not Available</p>
                          )}
                          {(strengths.length > 0 || improvements.length > 0) && (
                            <div className="qc-student-ai-feedback__cols">
                              {strengths.length > 0 && (
                                <div>
                                  <p className="qc-student-detail-modal__stat-label">Strengths</p>
                                  <ul className="qc-student-ai-feedback__list">
                                    {strengths.map((item, idx) => <li key={`st-${idx}`}>{item}</li>)}
                                  </ul>
                                </div>
                              )}
                              {improvements.length > 0 && (
                                <div>
                                  <p className="qc-student-detail-modal__stat-label">Areas for Improvement</p>
                                  <ul className="qc-student-ai-feedback__list">
                                    {improvements.map((item, idx) => <li key={`im-${idx}`}>{item}</li>)}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="qc-student-detail-modal__stat-text">AI Feedback Not Available</p>
                      )}
                    </section>
                  ) : null}

                  {showTeacherFeedbackSection ? (
                    <section
                      className={`qc-student-detail-modal__section${isCheckedResultView ? " sv-box" : ""}`}
                      aria-label="Teacher Feedback"
                    >
                      <p className="qc-student-detail-modal__stat-label">
                        <UserRound size={12} aria-hidden="true" /> Teacher Feedback
                      </p>
                      <p className="qc-student-detail-modal__stat-text qc-student-detail-modal__stat-text--open">
                        {teacherFeedbackText || "No Teacher Feedback Available"}
                      </p>
                    </section>
                  ) : null}

                  {/* Assignment files stay on My Assignments / Overview detail only — not View Result. */}
                  {!isCheckedResultView ? (
                    <>
                      <section className="qc-student-detail-modal__section" aria-label="Question File">
                        <p className="qc-student-detail-modal__stat-label">Question File</p>
                        {selectedAsgn.notOpenYet || selectedAsgn.canAccessMaterials === false ? (
                          <p className="qc-student-detail-modal__hint">Not open yet.</p>
                        ) : (selectedAsgn.hasFile || selectedAsgn.assignmentOriginalFileName || selectedAsgn.originalFileName) ? (
                          <div className="qc-student-file-actions">
                            <div className="qc-student-file-action">
                              <FileMetaDisplay
                                fileName={
                                  selectedAsgn.assignmentOriginalFileName ||
                                  selectedAsgn.originalFileName ||
                                  "assignment"
                                }
                                openLabel="View File"
                                onOpen={async () => {
                                  try {
                                    await openProtectedPreview(
                                      studentService.previewAssignment(selectedAsgn._id),
                                      selectedAsgn.assignmentOriginalFileName ||
                                        selectedAsgn.originalFileName ||
                                        "assignment",
                                      { downloadUrl: studentService.downloadAssignment(selectedAsgn._id) }
                                    );
                                  } catch (error) {
                                    alert(error.message);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await downloadProtectedFile(
                                      studentService.downloadAssignment(selectedAsgn._id),
                                      `${
                                        selectedAsgn.assignmentOriginalFileName ||
                                        selectedAsgn.originalFileName ||
                                        "assignment"
                                      }`
                                    );
                                  } catch (error) {
                                    alert(error.message);
                                  }
                                }}
                                className="qc-btn qc-btn-secondary"
                              >
                                <Download size={14} aria-hidden="true" /> Download File
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="qc-student-detail-modal__stat-text">No question file attached.</p>
                        )}
                      </section>

                      <section className="qc-student-detail-modal__section" aria-label="Submitted File">
                        <p className="qc-student-detail-modal__stat-label">Submitted File</p>
                        {selectedAsgn.submissionId ? (
                          <div className="qc-student-file-actions">
                            <div className="qc-student-file-action">
                              <FileMetaDisplay
                                fileName={selectedAsgn.submissionOriginalFileName || 'my-submission'}
                                openLabel="View File"
                                onOpen={async () => {
                                  try {
                                    await openProtectedPreview(
                                      studentService.previewSubmission(selectedAsgn.submissionId),
                                      selectedAsgn.submissionOriginalFileName || 'my-submission',
                                      { downloadUrl: studentService.downloadSubmission(selectedAsgn.submissionId) }
                                    );
                                  } catch (error) {
                                    alert(error.message);
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await downloadProtectedFile(
                                      studentService.downloadSubmission(selectedAsgn.submissionId),
                                      selectedAsgn.submissionOriginalFileName || "my-submission"
                                    );
                                  } catch (error) {
                                    alert(error.message);
                                  }
                                }}
                                className="qc-btn qc-btn-secondary"
                              >
                                <Download size={14} aria-hidden="true" /> Download File
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="qc-student-detail-modal__stat-text">Not Submitted</p>
                        )}
                      </section>
                    </>
                  ) : null}

                </div>
             </div>
          </div>
          );
        })()}

        <AIChatbot role="student" showTrigger={false} />

        <MessagePanel role="student" showTrigger={false} />
        </div>
        )}

    </DashboardNavShell>

  );

}



function StatCard({ label, value, color, icon, sub }) {
  return (
    <div className="qc-stat-card">
      <div className="flex justify-between items-start mb-2">
        <div>
          <p className="qc-stat-label">{label}</p>
          <h3 className={`qc-stat-value ${color}`}>{value}</h3>
        </div>
        <div className={`p-3 rounded-xl bg-slate-800/50 ${color}`}>{icon}</div>
      </div>
      <p className="qc-stat-sub">{sub}</p>
    </div>
  );
}



function formatDateTime(value) {
  if (value === undefined || value === null || value === "") return "Not specified";
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not specified";
    return date.toLocaleString();
  } catch {
    return "Not specified";
  }
}

function meaningfulSubject(subject) {
  const value = String(subject || "").trim();
  if (!value) return "";
  if (/^general$/i.test(value)) return "";
  return value;
}

function formatSharedDetectionPercent(value) {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const rounded = Math.abs(n - Math.round(n)) < 0.05 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${rounded}%`;
}

function resolveSharedDetectionPercent(sharedBlock, legacyFallback) {
  if (sharedBlock == null) return { shared: false, label: "Not shared", value: null };
  const raw =
    sharedBlock?.percentage ??
    (legacyFallback !== undefined && legacyFallback !== null ? legacyFallback : null);
  if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) {
    return { shared: true, label: formatSharedDetectionPercent(null), value: null };
  }
  return { shared: true, label: formatSharedDetectionPercent(raw), value: Number(raw) };
}

function CheckedResultCard({
  asgn,
  onViewResult,
  openReportKind,
  onToggleReport,
  onCloseReport,
}) {
  const totalMarks = asgn.totalMarks || asgn.points || null;
  const aiScore =
    asgn.aiScore !== undefined &&
    asgn.aiScore !== null &&
    Number.isFinite(Number(asgn.aiScore))
      ? Number(asgn.aiScore)
      : null;
  const teacherMarks =
    asgn.teacherMarksPublished === true &&
    asgn.marks !== undefined &&
    asgn.marks !== null &&
    Number.isFinite(Number(asgn.marks))
      ? Number(asgn.marks)
      : null;
  const publishedAiScore = asgn.aiPublished === true && aiScore !== null ? aiScore : null;
  const scoreValue = teacherMarks ?? publishedAiScore;
  const scoreText =
    scoreValue !== null
      ? `${scoreValue}${totalMarks != null ? ` / ${totalMarks}` : ""}`
      : "—";

  const aiInfo = resolveSharedDetectionPercent(asgn.aiDetection, asgn.aiDetectionPercent);
  const plagiarismInfo = resolveSharedDetectionPercent(
    asgn.plagiarism,
    asgn.plagiarismPercent
  );
  const submittedWhen = asgn.checkedAt || asgn.startDate;
  const submittedLine = `Submitted: ${formatResultDatePart(submittedWhen)} · ${formatResultTimePart(submittedWhen)}`;

  const toggleReportLink = (kind) => {
    onToggleReport?.(kind);
  };

  return (
    <div className="qc-checked-result-stack">
      <article className="qc-asgn-box qc-checked-result-card">
        <div className="qc-checked-result-card__grid">
          <div className="qc-checked-result-card__icon" aria-hidden="true">
            <FileText size={18} strokeWidth={2.2} />
          </div>

          <div className="qc-checked-result-card__copy min-w-0">
            <h3 className="qc-checked-result-card__title" title={asgn.title || "Assignment"}>
              {asgn.title || "Assignment"}
            </h3>
            <p className="qc-checked-result-card__submitted">
              <CalendarDays size={11} aria-hidden="true" />
              {submittedLine}
            </p>
          </div>

          <div className="qc-checked-result-card__metrics-row" aria-label="Result metrics">
            <div className="qc-checked-result-card__metric qc-checked-result-card__metric--score min-w-0">
              <span className="qc-checked-result-card__metric-head">
                <Trophy size={18} className="qc-checked-result-card__metric-icon is-amber" aria-hidden="true" />
                <span className="qc-checked-result-card__metric-label">Score</span>
              </span>
              <span className="qc-checked-result-card__metric-value">{scoreText}</span>
            </div>

            {aiInfo.shared ? (
              <div className="qc-checked-result-card__metric qc-checked-result-card__metric--ai min-w-0">
                <span className="qc-checked-result-card__metric-head">
                  <Sparkles size={18} className="qc-checked-result-card__metric-icon is-purple" aria-hidden="true" />
                  <span className="qc-checked-result-card__metric-label">AI Detection</span>
                </span>
                <span className="qc-checked-result-card__metric-value">{aiInfo.label}</span>
                <button
                  type="button"
                  className={`qc-checked-result-card__report-link${openReportKind === "ai" ? " is-open" : ""}`}
                  onClick={() => toggleReportLink("ai")}
                  aria-expanded={openReportKind === "ai"}
                >
                  <FileBarChart size={14} aria-hidden="true" />
                  View AI Report
                </button>
              </div>
            ) : null}

            {plagiarismInfo.shared ? (
              <div className="qc-checked-result-card__metric qc-checked-result-card__metric--plagiarism min-w-0">
                <span className="qc-checked-result-card__metric-head">
                  <Layers size={18} className="qc-checked-result-card__metric-icon is-red" aria-hidden="true" />
                  <span className="qc-checked-result-card__metric-label">Plagiarism</span>
                </span>
                <span className="qc-checked-result-card__metric-value">{plagiarismInfo.label}</span>
                <button
                  type="button"
                  className={`qc-checked-result-card__report-link${openReportKind === "plagiarism" ? " is-open" : ""}`}
                  onClick={() => toggleReportLink("plagiarism")}
                  aria-expanded={openReportKind === "plagiarism"}
                >
                  <FileBarChart size={14} aria-hidden="true" />
                  View Plagiarism Report
                </button>
              </div>
            ) : null}
          </div>

          <StatusBadge status="published" className="qc-checked-result-card__badge" />

          <button
            type="button"
            className="qc-checked-result-card__view"
            title="View Result"
            aria-label={`View result for ${asgn.title || "assignment"}`}
            onClick={() => onViewResult?.()}
          >
            <Eye size={13} aria-hidden="true" />
            View Result
          </button>
        </div>
      </article>

      {openReportKind && asgn.submissionId ? (
        <InlineStudentReportPanel
          submissionId={asgn.submissionId}
          kind={openReportKind}
          onClose={onCloseReport}
        />
      ) : null}
    </div>
  );
}

const PRINTABLE_QUESTION_EXTENSIONS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "svg",
  "txt",
  "md",
  "html",
  "htm",
  "css",
  "json",
  "xml",
]);

function questionFileExtension(fileName) {
  const name = String(fileName || "");
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

async function fetchQuestionAssignmentBlob(assignmentId) {
  const response = await fetch(studentService.downloadAssignment(assignmentId), {
    headers: { ...getAuthHeader() },
  });
  if (!response.ok) {
    let message = "File download failed.";
    try {
      const data = await response.json();
      message = data.message || message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return response.blob();
}

function AssignmentCard({
  asgn,
  onUpload,
  onAlreadySubmitted,
  showDuplicateNotice = false,
  onDismissDuplicate,
  uploadStatus,
}) {
  const [questionLinkCopied, setQuestionLinkCopied] = useState(false);
  const status = String(asgn.status || "").toLowerCase();
  // Backend GET /student/assignments sets isSubmitted/submissionId/canSubmit from real Submission rows.
  const isSubmitted = Boolean(
    asgn.isSubmitted === true ||
    asgn.submissionId ||
    ["submitted", "published", "graded", "ai_graded"].includes(status)
  );
  // Backend canSubmit is authoritative; resubmission is not supported while a submission exists.
  const canUpload = asgn.canSubmit === true && !isSubmitted;
  const availability = String(asgn.availabilityLabel || "").trim();
  const questionFileName =
    asgn.assignmentOriginalFileName ||
    asgn.originalFileName ||
    "assignment";
  const hasAssignmentFile = Boolean(
    asgn.hasFile || asgn.file || asgn.assignmentOriginalFileName || asgn.originalFileName || asgn.fileUrl
  );
  // Only show Submitted File after backend-confirmed submission — never a "Not Submitted" stub.
  const showSubmittedFile = Boolean(
    isSubmitted && (asgn.submissionId || asgn.submissionOriginalFileName)
  );
  const activityStatus = getActivityStatus(asgn);
  const submissionStatus = getPrimarySubmissionStatus(asgn);
  const assignmentTitle = String(asgn.title || "").trim() || "Assignment";
  const questionSizeMeta = buildFileMeta(
    questionFileName,
    asgn.assignmentFileSize ?? asgn.fileSize ?? null
  );
  const submittedFileName = asgn.submissionOriginalFileName || "my-submission";
  const submittedSizeMeta = buildFileMeta(
    submittedFileName,
    asgn.submissionFileSize ?? null
  );
  const actionLabel = (() => {
    if (uploadStatus.id === asgn._id) {
      if (uploadStatus.loading) return "Submitting…";
      if (uploadStatus.success) return "Submitted";
    }
    if (canUpload) return "Submit";
    return availability || "Closed";
  })();

  // Same in-app FilePreviewModal path the old View button used (PDF / PPTX / DOCX).
  const openAssignmentFile = async () => {
    if (!hasAssignmentFile) return;
    try {
      await openProtectedPreview(
        studentService.previewAssignment(asgn._id),
        questionFileName,
        { downloadUrl: studentService.downloadAssignment(asgn._id) }
      );
    } catch (error) {
      alert(error.message);
    }
  };

  const openSubmittedFile = async () => {
    if (!asgn.submissionId) return;
    try {
      await openProtectedPreview(
        studentService.previewSubmission(asgn.submissionId),
        submittedFileName,
        { downloadUrl: studentService.downloadSubmission(asgn.submissionId) }
      );
    } catch (error) {
      alert(error.message);
    }
  };

  const downloadQuestionFile = async () => {
    if (!hasAssignmentFile) return;
    try {
      await downloadProtectedFile(
        studentService.downloadAssignment(asgn._id),
        questionFileName
      );
    } catch (error) {
      alert(error.message);
    }
  };

  const downloadSubmittedFile = async () => {
    if (!asgn.submissionId) return;
    try {
      await downloadProtectedFile(
        studentService.downloadSubmission(asgn.submissionId),
        submittedFileName
      );
    } catch (error) {
      alert(error.message);
    }
  };

  const shareQuestionFile = async () => {
    if (!hasAssignmentFile) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: assignmentTitle, text: assignmentTitle });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      const blob = await fetchQuestionAssignmentBlob(asgn._id);
      const url = URL.createObjectURL(blob);
      try {
        await navigator.clipboard.writeText(url);
        setQuestionLinkCopied(true);
        window.setTimeout(() => setQuestionLinkCopied(false), 2000);
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (error) {
      alert(error.message || "Unable to share file.");
    }
  };

  const printQuestionFile = async () => {
    if (!hasAssignmentFile) return;
    try {
      const blob = await fetchQuestionAssignmentBlob(asgn._id);
      const url = URL.createObjectURL(blob);
      const ext = questionFileExtension(questionFileName);
      if (PRINTABLE_QUESTION_EXTENSIONS.has(ext)) {
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.src = url;
        document.body.appendChild(iframe);
        iframe.onload = () => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            window.open(url, "_blank", "noopener,noreferrer");
          }
          window.setTimeout(() => {
            iframe.remove();
            URL.revokeObjectURL(url);
          }, 1500);
        };
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (error) {
      alert(error.message || "Unable to print file.");
    }
  };

  const noQuestionFileTitle = "No question file";
  const questionMenuDisabled = !hasAssignmentFile;

  const overflowItems = [
    {
      id: "download-question",
      label: "Download question file",
      icon: <Download size={14} aria-hidden="true" />,
      disabled: questionMenuDisabled,
      title: questionMenuDisabled ? noQuestionFileTitle : undefined,
      onSelect: downloadQuestionFile,
    },
    {
      id: "share-question",
      label: questionLinkCopied ? "Link copied" : "Share",
      icon: <Share2 size={14} aria-hidden="true" />,
      disabled: questionMenuDisabled,
      title: questionMenuDisabled ? noQuestionFileTitle : undefined,
      onSelect: shareQuestionFile,
    },
    {
      id: "print-question",
      label: "Print",
      icon: <Printer size={14} aria-hidden="true" />,
      disabled: questionMenuDisabled,
      title: questionMenuDisabled ? noQuestionFileTitle : undefined,
      onSelect: printQuestionFile,
    },
    showSubmittedFile
      ? {
          id: "download-submission",
          label: "Download Submitted File",
          icon: <Download size={14} aria-hidden="true" />,
          onSelect: downloadSubmittedFile,
        }
      : null,
  ].filter(Boolean);

  const duplicateNotice = showDuplicateNotice ? (
    <div
      className="qc-assignment-inline-notice"
      role="status"
      aria-live="polite"
      data-testid="qc-already-submitted-inline"
    >
      <Info size={14} className="qc-assignment-inline-notice__icon" aria-hidden="true" />
      <div className="qc-assignment-inline-notice__body">
        <p className="qc-assignment-inline-notice__title">
          Already Submitted — You don&apos;t need to submit again.
        </p>
      </div>
      <button
        type="button"
        className="qc-assignment-inline-notice__close"
        aria-label="Dismiss notice"
        onClick={() => onDismissDuplicate?.()}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const questionType = getFileTypeMeta(questionFileName);
  const submittedType = getFileTypeMeta(submittedFileName);

  const renderFileBadge = (meta) => (
    <span
      className={`qc-asgn-box__type qc-asgn-box__type--len-${assignmentFileTypeBadgeLabelLen(meta.label)}`}
      style={{ background: meta.bg, color: meta.color }}
      aria-hidden="true"
    >
      {meta.label}
    </span>
  );

  const submitControl = canUpload ? (
    <label className="qc-asgn-box__submit qc-btn qc-btn-primary cursor-pointer">
      <FileUp size={13} aria-hidden="true" />
      {actionLabel}
      <input
        type="file"
        accept={ACADEMIC_ACCEPT}
        className="hidden"
        onChange={(e) => onUpload(e, asgn._id)}
      />
    </label>
  ) : null;

  return (
    <article className="qc-asgn-box">
      <div className="qc-asgn-box__grid">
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
          <p className="qc-asgn-box__date">
            <CalendarDays size={11} aria-hidden="true" />
            Due: {formatAssignmentCardDate(asgn.deadline)}
          </p>
        </div>

        <div className="qc-asgn-box__files min-w-0">
          <div className="qc-asgn-box__file qc-asgn-box__file--question min-w-0">
            <p className="qc-asgn-box__file-label">Question File</p>
            {hasAssignmentFile ? (
              <button
                type="button"
                className="qc-asgn-box__file-link min-w-0"
                onClick={openAssignmentFile}
              >
                {renderFileBadge(questionType)}
                <div className="qc-asgn-box__file-meta min-w-0">
                  <p className="qc-asgn-box__file-name">
                    {questionFileName}
                  </p>
                  <p className="qc-asgn-box__file-sub">
                    {questionType.metaLabel}
                    {questionSizeMeta.sizeKnown ? ` • ${questionSizeMeta.sizeLabel}` : ""}
                  </p>
                </div>
              </button>
            ) : (
              <p className="qc-asgn-box__empty">— <strong>No attachment</strong></p>
            )}
          </div>

          <div className="qc-asgn-box__file qc-asgn-box__file--submitted min-w-0">
            <p className="qc-asgn-box__file-label">Submitted File</p>
            {showSubmittedFile ? (
              <button
                type="button"
                className="qc-asgn-box__file-link min-w-0"
                onClick={openSubmittedFile}
              >
                {renderFileBadge(submittedType)}
                <div className="qc-asgn-box__file-meta min-w-0">
                  <p className="qc-asgn-box__file-name">
                    {submittedFileName}
                  </p>
                  <p className="qc-asgn-box__file-sub">
                    {submittedType.metaLabel}
                    {submittedSizeMeta.sizeKnown ? ` • ${submittedSizeMeta.sizeLabel}` : ""}
                  </p>
                </div>
              </button>
            ) : (
              <p className="qc-asgn-box__empty">
                <CircleMinus size={13} aria-hidden="true" />
                <strong>Not Submitted</strong>
              </p>
            )}
          </div>
        </div>

        <div className="qc-asgn-box__status min-w-0">
          <div className="qc-asgn-box__badges">
            {submitControl}
            <StatusBadge status={activityStatus} />
            <StatusBadge
              status={submissionStatus}
              testId={
                isSubmitted
                  ? "qc-assignment-submitted-badge"
                  : "qc-assignment-not-submitted-badge"
              }
            />
          </div>
          {!canUpload && duplicateNotice ? (
            <div className="qc-asgn-box__actions">{duplicateNotice}</div>
          ) : null}
        </div>

        <div className="qc-asgn-box__menu">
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
}

function formatAssignmentCardDate(value) {
  if (value === undefined || value === null || value === "") return "Not specified";
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not specified";
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "Not specified";
  }
}


