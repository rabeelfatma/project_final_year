import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Layout, Users, GraduationCap, FileText, Activity, 
  Trash2, X, UserRound, UsersRound, ClipboardList,
  UserPlus, Check, Ban, Eye
} from 'lucide-react';
import { 
  AreaChart, Area, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, 
  CartesianGrid, PieChart, Pie, Cell, Legend 
} from 'recharts';
import adminService from '../../services/adminService';
import SidebarControls from '../../components/common/SidebarControls';
import DashboardNavShell from '../../components/common/DashboardNavShell';
import DashboardNavItem from '../../components/common/DashboardNavItem';
import DashboardTopBar from '../../components/common/DashboardTopBar';
import WelcomeHeader from '../../components/common/WelcomeHeader';
import AIChatbot from '../../components/common/AIChatbot';
import MessagePanel from '../../components/common/MessagePanel';
import ProfileAvatar from '../../components/common/ProfileAvatar';
import OverflowMenu from '../../components/ui/OverflowMenu';
import SearchField from '../../components/ui/SearchField';
import ProfilePage from '../account/ProfilePage';
import SettingsPage from '../account/SettingsPage';
import { profilePictureUrl } from '../../utils/profilePictureUrl';
import {
  clampSubmissionPage,
  goToNextSubmissionPage,
  goToPreviousSubmissionPage,
  submissionPageMeta,
  submissionsTotalPages,
} from '../../utils/submissionsPagination';
import {
  downloadStudentRegistrationProfile,
  printStudentRegistrationProfile,
  shareOrDownloadStudentRegistrationProfile,
} from '../../utils/studentRegistrationProfile';
import {
  downloadTeacherRegistrationProfile,
  printTeacherRegistrationProfile,
  shareOrDownloadTeacherRegistrationProfile,
} from '../../utils/teacherRegistrationProfile';
import { openProtectedPreview } from '../../services/fileService';
import '../../styles/borderOnlyHover.css';
import './AdminDashboard.css';
import AdminPagination from './AdminPagination';

const DIRECTORY_PAGE_SIZE = 10;
const ADMIN_PAGE_SIZE = 10;

function openAdminDetailModal(setter, payload) {
  // Drop focus from the opener so row :focus-within does not wash the dashboard blue.
  if (typeof document !== 'undefined' && document.activeElement?.blur) {
    document.activeElement.blur();
  }
  setter(payload);
}
const SEARCH_DEBOUNCE_MS = 300;
/** Department Distribution is fixed to Vehari (matches backend campus key). */
const VEHARI_DEPT_CAMPUS = 'Vehari';

/** Accepts new API (`hasFile`) and legacy rows that still expose file/fileUrl. */
function adminAssignmentHasQuestionFile(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.hasFile === true) return true;
  return Boolean(
    String(item.originalFileName || '').trim() ||
      String(item.file || '').trim() ||
      String(item.fileUrl || '').trim()
  );
}

const DEPT_CHART_COLORS = [
  'var(--chart-primary)',
  'var(--chart-secondary)',
  'var(--chart-tertiary)',
  'var(--chart-quaternary)',
  '#22C55E',
  '#F59E0B',
  '#EC4899',
  '#14B8A6',
  '#8B5CF6',
  '#EF4444',
  '#06B6D4',
  '#A3E635',
];

function DepartmentDistributionTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs shadow-lg"
      style={{
        backgroundColor: 'var(--chart-tooltip-bg)',
        border: '1px solid var(--border)',
        color: 'var(--text)',
      }}
    >
      <p className="font-semibold mb-0.5">{item.name}</p>
      <p className="theme-muted">
        {item.value} student{item.value === 1 ? '' : 's'} ({item.percentage}%)
      </p>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  
  const [activeTab, setActiveTab] = useState('Dashboard');
  const [shellView, setShellView] = useState('main');
  const [loading, setLoading] = useState(false);

  const [systemStats, setSystemStats] = useState({ 
    totalUsers: 0, totalTeachers: 0, totalStudents: 0, totalAssignments: 0, 
    chartData: [], assignmentBarData: [], pieData: [] 
  });
  const [deptDistribution, setDeptDistribution] = useState([]);
  const [deptTotalStudents, setDeptTotalStudents] = useState(0);
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptError, setDeptError] = useState('');
  const deptRequestId = useRef(0);
  const [viewData, setViewData] = useState([]);
  const [adminAssignmentSelectedIds, setAdminAssignmentSelectedIds] = useState([]);
  const [adminAssignmentSelectMode, setAdminAssignmentSelectMode] = useState(false);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [registrationFilter, setRegistrationFilter] = useState('pending');
  const [registrationRequests, setRegistrationRequests] = useState([]);
  const [pendingRegistrationCount, setPendingRegistrationCount] = useState(0);
  const [readyForApprovalCount, setReadyForApprovalCount] = useState(0);
  const [awaitingVerificationCount, setAwaitingVerificationCount] = useState(0);
  const [totalPendingCount, setTotalPendingCount] = useState(0);
  const [registrationActionId, setRegistrationActionId] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectPermanent, setRejectPermanent] = useState(false);
  const [historyModal, setHistoryModal] = useState(null);
  const [recordDetailModal, setRecordDetailModal] = useState(null);

  const [directoryQuery, setDirectoryQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const directoryRequestId = useRef(0);
  const [registrationPage, setRegistrationPage] = useState(1);
  const [assignmentPage, setAssignmentPage] = useState(1);
  const directoryListRef = useRef(null);
  const registrationListRef = useRef(null);
  const assignmentsListRef = useRef(null);

  const scrollAdminListTop = (ref) => {
    const node = ref?.current;
    if (!node) return;
    if (typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  const applyRegistrationCounts = (payload) => {
    const ready = Number(payload?.readyForApprovalCount ?? payload?.pendingCount ?? 0) || 0;
    const awaiting = Number(payload?.awaitingVerificationCount ?? 0) || 0;
    const total = Number(payload?.totalPendingCount ?? ready + awaiting) || 0;
    setReadyForApprovalCount(ready);
    setAwaitingVerificationCount(awaiting);
    setTotalPendingCount(total);
    // Sidebar badge = approval-ready (verified) only.
    setPendingRegistrationCount(ready);
  };

  const COLORS = DEPT_CHART_COLORS;

  const fetchDepartmentDistribution = async () => {
    const requestId = ++deptRequestId.current;
    setDeptLoading(true);
    setDeptError('');
    try {
      const res = await adminService.getDepartmentDistribution(VEHARI_DEPT_CAMPUS);
      if (requestId !== deptRequestId.current) return;
      const departments = Array.isArray(res?.departments)
        ? res.departments
        : Array.isArray(res?.pieData)
          ? res.pieData
          : [];
      setDeptDistribution(departments);
      setDeptTotalStudents(Number(res?.totalStudents) || 0);
    } catch (err) {
      if (requestId !== deptRequestId.current) return;
      setDeptDistribution([]);
      setDeptTotalStudents(0);
      setDeptError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load department distribution'
      );
    } finally {
      if (requestId === deptRequestId.current) {
        setDeptLoading(false);
      }
    }
  };

  useEffect(() => {
    const next = directoryQuery.trim();
    const timer = setTimeout(() => {
      setDebouncedQuery((prev) => {
        if (prev === next) return prev;
        setDirectoryPage(1);
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [directoryQuery]);

  useEffect(() => {
    setDirectoryQuery('');
    setDebouncedQuery('');
    setDirectoryPage(1);
    setRegistrationPage(1);
    setAssignmentPage(1);
  }, [activeTab]);

  useEffect(() => {
    setRegistrationPage(1);
  }, [registrationFilter]);

  useEffect(() => {
    fetchContent();
  }, [activeTab, registrationFilter, debouncedQuery, directoryPage]);

  useEffect(() => {
    if (activeTab !== 'Dashboard') return;
    fetchDepartmentDistribution();
  }, [activeTab]);

  const buildDirectoryParams = () => {
    const params = {
      page: directoryPage,
      pageSize: DIRECTORY_PAGE_SIZE,
    };
    if (debouncedQuery) params.q = debouncedQuery;
    return params;
  };

  const directoryTotalPages = submissionsTotalPages(
    directoryTotal,
    DIRECTORY_PAGE_SIZE
  );
  const safeDirectoryPage = clampSubmissionPage(directoryPage, directoryTotalPages);
  const directoryRange = submissionPageMeta(
    safeDirectoryPage,
    DIRECTORY_PAGE_SIZE,
    directoryTotal
  );

  const registrationTotalPages = submissionsTotalPages(
    registrationRequests.length,
    ADMIN_PAGE_SIZE
  );
  const safeRegistrationPage = clampSubmissionPage(
    registrationPage,
    registrationTotalPages
  );
  const registrationRange = submissionPageMeta(
    safeRegistrationPage,
    ADMIN_PAGE_SIZE,
    registrationRequests.length
  );
  const pagedRegistrationRequests = registrationRequests.slice(
    (safeRegistrationPage - 1) * ADMIN_PAGE_SIZE,
    safeRegistrationPage * ADMIN_PAGE_SIZE
  );

  const filteredAssignments = filterAdminAssignments(viewData, assignmentSearch);
  const assignmentTotalPages = submissionsTotalPages(
    filteredAssignments.length,
    ADMIN_PAGE_SIZE
  );
  const safeAssignmentPage = clampSubmissionPage(assignmentPage, assignmentTotalPages);
  const assignmentRange = submissionPageMeta(
    safeAssignmentPage,
    ADMIN_PAGE_SIZE,
    filteredAssignments.length
  );
  const pagedAssignments = filteredAssignments.slice(
    (safeAssignmentPage - 1) * ADMIN_PAGE_SIZE,
    safeAssignmentPage * ADMIN_PAGE_SIZE
  );

  useEffect(() => {
    if (directoryPage !== safeDirectoryPage) setDirectoryPage(safeDirectoryPage);
  }, [directoryPage, safeDirectoryPage]);

  useEffect(() => {
    if (registrationPage !== safeRegistrationPage) {
      setRegistrationPage(safeRegistrationPage);
    }
  }, [registrationPage, safeRegistrationPage]);

  useEffect(() => {
    if (assignmentPage !== safeAssignmentPage) setAssignmentPage(safeAssignmentPage);
  }, [assignmentPage, safeAssignmentPage]);

  const fetchContent = async () => {
    setLoading(true);
    try {
      if (activeTab === 'Dashboard') {
        const res = await adminService.getSystemInsights();
        if (res) {
          setSystemStats({
            totalUsers: res.totalUsers || 0,
            totalTeachers: res.totalTeachers || 0,
            totalStudents: res.totalStudents || 0,
            totalAssignments: res.totalAssignments || 0,
            chartData: res.chartData || [],
            assignmentBarData: res.assignmentBarData || [],
            pieData: res.pieData || []
          });
        }
        try {
          const pending = await adminService.getRegistrationRequests('pending');
          applyRegistrationCounts(pending);
        } catch {
          /* non-blocking badge refresh */
        }
      } else if (activeTab === 'Registration Requests') {
        const res = await adminService.getRegistrationRequests(registrationFilter);
        setRegistrationRequests(Array.isArray(res?.requests) ? res.requests : []);
        applyRegistrationCounts(res);
      } else if (activeTab === 'Students' || activeTab === 'Teachers') {
        const requestId = ++directoryRequestId.current;
        const params = buildDirectoryParams();
        const payload =
          activeTab === 'Students'
            ? await adminService.getAllStudents(params)
            : await adminService.getAllTeachers(params);
        if (requestId !== directoryRequestId.current) return;

        // Defense in depth: backend already filters; exclude pending/rejected if present.
        const rows = (payload.users || []).filter(
          (row) =>
            row?.approvalStatus !== 'pending' &&
            row?.approvalStatus !== 'rejected'
        );
        setViewData(rows);
        setDirectoryTotal(Number(payload.total) || 0);
        const nextTotal = Number(payload.total) || 0;
        const nextPages =
          submissionsTotalPages(nextTotal, DIRECTORY_PAGE_SIZE);
        const nextPage = clampSubmissionPage(
          Number(payload.page) || directoryPage,
          nextPages
        );
        if (nextPage !== directoryPage) setDirectoryPage(nextPage);
      } else if (activeTab === 'Assignments') {
        const data = await adminService.getAllAssignments();
        setViewData(Array.isArray(data) ? data : []);
        setAdminAssignmentSelectedIds([]);
        setAdminAssignmentSelectMode(false);
      }
    } catch (err) {
      console.error("Fetch Error:", err);
      setViewData([]);
      setDirectoryTotal(0);
      if (activeTab === 'Registration Requests') setRegistrationRequests([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRegistrationAction = async (id, action, rejectOptions = null) => {
    if (!id || registrationActionId) return;
    setRegistrationActionId(id);
    try {
      if (action === 'approve') {
        await adminService.approveRegistrationRequest(id);
      } else {
        await adminService.rejectRegistrationRequest(id, {
          reason: rejectOptions?.reason || undefined,
          permanent: Boolean(rejectOptions?.permanent),
        });
      }
      setRejectModal(null);
      setRejectReason('');
      setRejectPermanent(false);
      await fetchContent();
    } catch (err) {
      alert(err?.response?.data?.message || `Failed to ${action} registration request.`);
    } finally {
      setRegistrationActionId(null);
    }
  };

  const openRejectModal = (item) => {
    if (!item?.id || registrationActionId) return;
    setRejectModal(item);
    setRejectReason('');
    setRejectPermanent(false);
  };

  const confirmReject = async () => {
    if (!rejectModal?.id || registrationActionId) return;
    await handleRegistrationAction(rejectModal.id, 'reject', {
      reason: rejectReason.trim(),
      permanent: rejectPermanent,
    });
  };

  const describeDeleteError = (err) => {
    const status = err?.response?.status;
    if (!err?.response) {
      return "Server unavailable. Nothing was deleted. Connect the API/database and try again.";
    }
    if (status === 401 || status === 403) {
      return err.response?.data?.message || "Not authorized to delete this record.";
    }
    return err.response?.data?.message || "Delete failed";
  };

  const handleDelete = async (id) => {
    const isAssignment = activeTab === 'Assignments';
    const ok = window.confirm(
      isAssignment
        ? 'Remove this assignment from the Admin dashboard only?\n\nTeacher and Student records, submissions, grades, and reports will NOT be deleted.'
        : 'Are you sure you want to delete this?'
    );
    if (!ok) return;
    try {
      if (isAssignment) await adminService.deleteAssignment(id);
      else await adminService.deleteUser(id);
      if (isAssignment) {
        setAdminAssignmentSelectedIds((prev) => prev.filter((x) => String(x) !== String(id)));
      }
      fetchContent();
    } catch (err) {
      alert(describeDeleteError(err));
    }
  };

  const exitAdminAssignmentSelectMode = () => {
    setAdminAssignmentSelectMode(false);
    setAdminAssignmentSelectedIds([]);
  };

  const handleAdminAssignmentBulkHide = async ({ scope, ids } = {}) => {
    const visibleAssignments = filterAdminAssignments(viewData, assignmentSearch);
    const list = Array.isArray(ids) ? ids.map(String).filter(Boolean) : [];
    const scopeAll = scope === 'all';
    const count = scopeAll ? visibleAssignments.length : list.length;
    if (!count) return;
    const ok = window.confirm(
      scopeAll
        ? `Remove ALL ${count} assignment(s) currently listed in the Admin dashboard?\n\nThis only hides them from Admin. Teacher/Student assignments, submissions, grades, and reports stay intact.\n\nPress Cancel to abort.`
        : `Remove ${count} selected assignment(s) from the Admin dashboard only?\n\nTeacher/Student records stay intact.\n\nPress Cancel to abort.`
    );
    if (!ok) return;
    try {
      await adminService.hideAssignmentsBulk(
        scopeAll
          ? { ids: visibleAssignments.map((row) => String(row._id)) }
          : { ids: list }
      );
      setAdminAssignmentSelectedIds([]);
      setAdminAssignmentSelectMode(false);
      await fetchContent();
    } catch (err) {
      alert(describeDeleteError(err));
    }
  };

  const openAdminAssignmentFile = async (item) => {
    if (!item?._id || !adminAssignmentHasQuestionFile(item)) {
      alert('No attachment is available for this assignment.');
      return;
    }
    try {
      await openProtectedPreview(
        adminService.previewAssignment(item._id),
        item.originalFileName || 'assignment',
        { downloadUrl: adminService.downloadAssignment(item._id) }
      );
    } catch (err) {
      alert(err?.message || 'Unable to open the assignment file.');
    }
  };

  /** Bulk delete for Students/Teachers directory (confirmation already shown by panel). */
  const handleBulkDeleteUsers = async (ids) => {
    const list = Array.isArray(ids) ? ids.map((id) => String(id)).filter(Boolean) : [];
    if (!list.length) return { deleted: 0, failed: 0 };
    let deleted = 0;
    let failed = 0;
    for (const id of list) {
      try {
        await adminService.deleteUser(id);
        deleted += 1;
      } catch (err) {
        failed += 1;
        if (failed === 1) {
          console.error('Bulk delete error:', describeDeleteError(err));
        }
      }
    }
    await fetchContent();
    return { deleted, failed };
  };

  const handleLogout = () => {
    localStorage.clear();
    sessionStorage.clear();
    navigate('/admin');
  };

  const openMainTab = (tab) => {
    setShellView('main');
    setActiveTab(tab);
    if (tab !== 'Assignments') {
      setAdminAssignmentSelectMode(false);
      setAdminAssignmentSelectedIds([]);
    }
  };

  const PAGE_COPY = {
    Dashboard: {
      title: 'Dashboard',
      subtitle: 'System overview, growth trends, and approval activity.',
    },
    Students: {
      title: 'Students',
      subtitle: 'Review student accounts, departments, and registration numbers.',
    },
    Teachers: {
      title: 'Teachers',
      subtitle: 'Manage teacher accounts, departments, and assigned subjects.',
    },
    Assignments: {
      title: 'Assignments',
      subtitle: 'Monitor assignments created across the platform.',
    },
    'Registration Requests': {
      title: 'Registration Requests',
      subtitle: 'Approve or reject new teacher and student registrations.',
    },
  };

  const pageCopy = PAGE_COPY[activeTab] || {
    title: activeTab,
    subtitle: 'Manage users, assignments, and registration approvals.',
  };

  const pageTitle =
    shellView === 'profile'
      ? 'Personal Details'
      : shellView === 'settings'
        ? 'Settings'
        : pageCopy.title;

  return (
    <DashboardNavShell
      widthClass="w-64"
      desktopMode="flow"
      mobileTitle="QuickCheck Hub"
      pageTitle={pageTitle}
      headerActions={
        <DashboardTopBar
          role="admin"
          onLogout={handleLogout}
          onOpenProfile={() => setShellView('profile')}
          onOpenSettings={() => setShellView('settings')}
          onRegistrationNotificationClick={() => {
            setRegistrationFilter('pending');
            openMainTab('Registration Requests');
          }}
        />
      }
      sidebar={
        <div className="p-5 flex flex-col flex-1 min-h-0">
          <div className="qc-sidebar-brand">
            <span className="qc-sidebar-brand__mark"><Activity size={18} /></span>
            <div>
              <span className="qc-sidebar-brand__text">QuickCheck Hub</span>
              <span className="qc-sidebar-brand__role">Admin</span>
            </div>
          </div>

          <nav className="qc-sidebar-nav space-y-1" aria-label="Admin navigation">
            <DashboardNavItem icon={<Layout size={18}/>} label="Dashboard" active={shellView === 'main' && activeTab === 'Dashboard'} onClick={() => openMainTab('Dashboard')} />
            <DashboardNavItem icon={<Users size={18}/>} label="Students" active={shellView === 'main' && activeTab === 'Students'} onClick={() => openMainTab('Students')} />
            <DashboardNavItem icon={<GraduationCap size={18}/>} label="Teachers" active={shellView === 'main' && activeTab === 'Teachers'} onClick={() => openMainTab('Teachers')} />
            <DashboardNavItem icon={<FileText size={18}/>} label="Assignments" active={shellView === 'main' && activeTab === 'Assignments'} onClick={() => openMainTab('Assignments')} />
            <DashboardNavItem
              icon={<UserPlus size={18}/>}
              label="Registration Requests"
              active={shellView === 'main' && activeTab === 'Registration Requests'}
              onClick={() => openMainTab('Registration Requests')}
              badge={pendingRegistrationCount > 0 ? pendingRegistrationCount : null}
            />
          </nav>

          <SidebarControls />
        </div>
      }
    >
        {shellView === 'profile' ? (
          <ProfilePage onBack={() => setShellView('main')} />
        ) : shellView === 'settings' ? (
          <SettingsPage role="admin" onBack={() => setShellView('main')} />
        ) : (
        <div className="qc-admin-dashboard">
        <div className="qc-page-header">
          <div>
            {activeTab === 'Dashboard' ? (
              <WelcomeHeader
                name={localStorage.getItem('userName') || ''}
                subtitle={pageCopy.subtitle || 'Manage students, teachers and registrations.'}
              />
            ) : (
              <>
                <h2 className="qc-page-title">{pageCopy.title}</h2>
                <p className="qc-page-subtitle">{pageCopy.subtitle}</p>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="h-56 flex items-center justify-center text-sm font-semibold accent-text">Loading system data…</div>
        ) : activeTab === 'Dashboard' ? (
          <div className="qc-overview">
            <div className="qc-overview__stats grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <StatBox label="Total Users" value={systemStats.totalUsers} icon={<UsersRound size={18}/>} />
              <StatBox label="Teachers" value={systemStats.totalTeachers} icon={<GraduationCap size={18}/>} />
              <StatBox label="Students" value={systemStats.totalStudents} icon={<UserRound size={18}/>} />
              <StatBox label="Assignments" value={systemStats.totalAssignments} icon={<ClipboardList size={18}/>} />
            </div>
            {pendingRegistrationCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRegistrationFilter('pending');
                  setActiveTab('Registration Requests');
                }}
                className="w-full text-left qc-card hover:border-[var(--accent)] transition-colors"
              >
                <p className="qc-section-title mb-1">Registration Requests</p>
                <p className="text-sm font-medium">
                  {readyForApprovalCount} ready for Admin approval
                  {awaitingVerificationCount > 0
                    ? ` · ${awaitingVerificationCount} awaiting email verification`
                    : ''}
                </p>
              </button>
            )}

            <div className="qc-overview__charts qc-overview__charts--thirds">
              <div className="qc-card qc-overview__panel">
                <h3 className="qc-section-title">Total Users</h3>
                <p className="text-xs theme-muted mb-2">User growth over the latest six months</p>
                <div className="qc-overview__plot">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={systemStats.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false}/>
                      <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} stroke="var(--chart-axis)" fontSize={12} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--border)', borderRadius: '12px'}} />
                      <Line type="monotone" dataKey="users" stroke="var(--chart-primary)" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="qc-card qc-overview__panel">
                <h3 className="qc-section-title">Total Assignments</h3>
                <p className="text-xs theme-muted mb-2">Assignments created over the latest six months</p>
                <div className="qc-overview__plot">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={systemStats.assignmentBarData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false}/>
                      <XAxis dataKey="name" stroke="var(--chart-axis)" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} stroke="var(--chart-axis)" fontSize={12} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{backgroundColor: 'var(--chart-tooltip-bg)', border: '1px solid var(--border)', borderRadius: '12px'}} />
                      <Bar dataKey="assignments" fill="var(--chart-primary)" radius={[8,8,0,0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="qc-card qc-overview__panel">
                <div className="mb-2">
                  <h3 className="qc-section-title">Department Distribution</h3>
                  <p className="text-xs theme-muted mt-0.5">
                    Approved students at Vehari Campus by department
                  </p>
                </div>
                <div className="qc-overview__plot">
                  {deptLoading ? (
                    <div className="absolute inset-0 flex items-center justify-center text-sm theme-muted">
                      Loading departments…
                    </div>
                  ) : deptError ? (
                    <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm" style={{ color: 'var(--danger, #EF4444)' }}>
                      {deptError}
                    </div>
                  ) : deptTotalStudents === 0 || deptDistribution.length === 0 ? (
                    <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm theme-muted">
                      No approved students at Vehari Campus yet
                    </div>
                  ) : (
                    <>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={deptDistribution}
                            innerRadius="42%"
                            outerRadius="66%"
                            dataKey="value"
                            nameKey="name"
                            paddingAngle={6}
                          >
                            {deptDistribution.map((entry, i) => (
                              <Cell
                                key={`${entry.name}-${i}`}
                                fill={COLORS[i % COLORS.length]}
                                stroke="none"
                              />
                            ))}
                          </Pie>
                          <Tooltip content={<DepartmentDistributionTooltip />} />
                          <Legend
                            verticalAlign="bottom"
                            height={36}
                            wrapperStyle={{ fontSize: '11px' }}
                            formatter={(value) => (
                              <span style={{ color: 'var(--text-muted, var(--text))' }}>{value}</span>
                            )}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none pb-8">
                        <div className="text-center">
                          <p className="text-lg font-bold leading-none">{deptTotalStudents}</p>
                          <p className="text-[10px] theme-muted mt-1">Students</p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'Registration Requests' ? (
          <div className="space-y-5">
            <div className="qc-admin-reg-summary-grid" role="group" aria-label="Registration request summary">
              <div className="qc-card qc-admin-reg-summary-card qc-admin-reg-summary-card--pending">
                <p className="qc-stat-label">Total Pending</p>
                <p className="qc-admin-reg-summary-card__value">{totalPendingCount}</p>
              </div>
              <div className="qc-card qc-admin-reg-summary-card qc-admin-reg-summary-card--awaiting">
                <p className="qc-stat-label">Awaiting Email Verification</p>
                <p className="qc-admin-reg-summary-card__value">{awaitingVerificationCount}</p>
              </div>
              <div className="qc-card qc-admin-reg-summary-card qc-admin-reg-summary-card--ready">
                <p className="qc-stat-label">Ready for Admin Approval</p>
                <p className="qc-admin-reg-summary-card__value">{readyForApprovalCount}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Registration request status">
              {['pending', 'approved', 'rejected'].map((status) => (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={registrationFilter === status}
                  onClick={() => {
                    setRegistrationFilter(status);
                    setRegistrationPage(1);
                  }}
                  className={`qc-filter-chip admin-reg-tab ${registrationFilter === status ? 'is-active' : ''}`}
                >
                  {status === 'pending'
                    ? 'Pending Requests'
                    : status === 'approved'
                      ? 'Approved'
                      : 'Rejected'}
                </button>
              ))}
            </div>
            <div
              className="admin-list-panel admin-list-panel--registration"
              ref={registrationListRef}
            >
              <RegistrationRequestsTable
                data={pagedRegistrationRequests}
                filter={registrationFilter}
                actionId={registrationActionId}
                onApprove={(id) => handleRegistrationAction(id, 'approve')}
                onReject={(item) => openRejectModal(item)}
                onViewHistory={async (item) => {
                  openAdminDetailModal(setHistoryModal, item);
                  if (!item?.id) return;
                  try {
                    const detail = await adminService.getRegistrationRequest(item.id);
                    if (detail && detail.id) {
                      setHistoryModal(detail);
                    }
                  } catch (err) {
                    console.error('Failed to refresh registration details:', err);
                  }
                }}
              />
              <AdminPagination
                from={registrationRange.from}
                to={registrationRange.to}
                total={registrationRange.total}
                page={safeRegistrationPage}
                totalPages={registrationTotalPages}
                onPrevious={() => {
                  setRegistrationPage((p) =>
                    goToPreviousSubmissionPage(p, registrationTotalPages)
                  );
                  scrollAdminListTop(registrationListRef);
                }}
                onNext={() => {
                  setRegistrationPage((p) =>
                    goToNextSubmissionPage(p, registrationTotalPages)
                  );
                  scrollAdminListTop(registrationListRef);
                }}
              />
            </div>
          </div>
        ) : activeTab === 'Students' || activeTab === 'Teachers' ? (
          <DirectoryManagementPanel
            type={activeTab}
            loading={loading}
            data={viewData}
            total={directoryTotal}
            page={safeDirectoryPage}
            totalPages={directoryTotalPages}
            range={directoryRange}
            query={directoryQuery}
            onQueryChange={setDirectoryQuery}
            onPageChange={setDirectoryPage}
            listRef={directoryListRef}
            onScrollListTop={() => scrollAdminListTop(directoryListRef)}
            onDelete={handleDelete}
            onBulkDelete={handleBulkDeleteUsers}
            onViewDetails={(item) =>
              openAdminDetailModal(setRecordDetailModal, {
                ...item,
                role: activeTab === 'Teachers' ? 'teacher' : 'student',
              })
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <SearchField
                value={assignmentSearch}
                onChange={(value) => {
                  setAssignmentSearch(value);
                  setAssignmentPage(1);
                }}
                placeholder="Search assignments…"
                label="Search assignments"
                className="max-w-md w-full"
              />
            </div>
            {adminAssignmentSelectMode ? (
              <div className="qc-admin-assignment-toolbar" role="toolbar" aria-label="Assignment selection">
                <label className="inline-flex items-center gap-2 text-xs font-bold">
                  <input
                    type="checkbox"
                    className="qc-check"
                    checked={
                      filteredAssignments.length > 0 &&
                      filteredAssignments.every((row) =>
                        adminAssignmentSelectedIds.map(String).includes(String(row._id))
                      )
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setAdminAssignmentSelectedIds(
                          filteredAssignments.map((row) => String(row._id))
                        );
                      } else {
                        setAdminAssignmentSelectedIds([]);
                      }
                    }}
                    aria-label="Select all assignments in Admin scope"
                  />
                  Select All
                </label>
                <span className="qc-admin-assignment-toolbar__count">
                  {adminAssignmentSelectedIds.length} selected ·{' '}
                  {filteredAssignments.length} in Admin scope
                </span>
                <button
                  type="button"
                  className="qc-btn qc-btn-ghost"
                  disabled={!adminAssignmentSelectedIds.length}
                  onClick={() => setAdminAssignmentSelectedIds([])}
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-danger"
                  disabled={!adminAssignmentSelectedIds.length}
                  onClick={() =>
                    handleAdminAssignmentBulkHide({ ids: adminAssignmentSelectedIds })
                  }
                >
                  Delete Selected
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-danger"
                  disabled={!filteredAssignments.length}
                  onClick={() => handleAdminAssignmentBulkHide({ scope: 'all' })}
                >
                  Delete All
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-secondary"
                  onClick={exitAdminAssignmentSelectMode}
                >
                  Exit Selection Mode
                </button>
              </div>
            ) : null}
            <div
              className="admin-list-panel admin-list-panel--assignments"
              ref={assignmentsListRef}
            >
              <DataTable
                data={pagedAssignments}
                onDelete={handleDelete}
                selectedIds={adminAssignmentSelectedIds}
                selectMode={adminAssignmentSelectMode}
                onEnterSelectMode={() => setAdminAssignmentSelectMode(true)}
                onToggleSelect={(id) => {
                  const key = String(id);
                  setAdminAssignmentSelectedIds((prev) =>
                    prev.map(String).includes(key)
                      ? prev.filter((x) => String(x) !== key)
                      : [...prev, key]
                  );
                }}
                onViewAssignmentFile={openAdminAssignmentFile}
                type={activeTab}
              />
              <AdminPagination
                from={assignmentRange.from}
                to={assignmentRange.to}
                total={assignmentRange.total}
                page={safeAssignmentPage}
                totalPages={assignmentTotalPages}
                onPrevious={() => {
                  setAssignmentPage((p) =>
                    goToPreviousSubmissionPage(p, assignmentTotalPages)
                  );
                  scrollAdminListTop(assignmentsListRef);
                }}
                onNext={() => {
                  setAssignmentPage((p) =>
                    goToNextSubmissionPage(p, assignmentTotalPages)
                  );
                  scrollAdminListTop(assignmentsListRef);
                }}
              />
            </div>
          </div>
        )}
        </div>
        )}
        <AIChatbot role="admin" showTrigger={false} />
        <MessagePanel role="admin" showTrigger={false} />

      {rejectModal && (
        <div
          className="qc-modal-backdrop qc-modal-backdrop--admin"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !registrationActionId) {
              setRejectModal(null);
            }
          }}
        >
          <div className="qc-modal qc-modal--admin-detail admin-modal-panel max-w-md" role="dialog" aria-modal="true">
            <div className="qc-modal__sticky-header admin-detail-header">
              <h2 className="qc-page-title mb-0 pr-2">Reject Registration</h2>
              <button
                type="button"
                onClick={() => {
                  if (registrationActionId) return;
                  setRejectModal(null);
                }}
                className="qc-modal__close-btn modal-field"
                aria-label="Close reject dialog"
              >
                <X size={20} />
              </button>
            </div>
            <div className="qc-modal__scroll-body">
              <p className="text-sm theme-muted mb-4">
                {rejectModal.name} · {rejectModal.email}
              </p>
              <label className="qc-label" htmlFor="reject-reason">
                Rejection reason (shown to applicant)
              </label>
              <textarea
                id="reject-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value.slice(0, 500))}
                rows={4}
                className="qc-input mb-3 modal-field"
                placeholder="Briefly explain what needs to be corrected…"
                maxLength={500}
              />
              <label className="flex items-start gap-2 text-sm mb-5" style={{ cursor: 'default' }}>
                <input
                  type="checkbox"
                  className="qc-check mt-1 modal-field"
                  checked={rejectPermanent}
                  onChange={(e) => setRejectPermanent(e.target.checked)}
                />
                <span>
                  Permanently reject — disable reapplication for this account
                  (policy or security only).
                </span>
              </label>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  className="qc-btn qc-btn-secondary modal-field"
                  disabled={Boolean(registrationActionId)}
                  onClick={() => setRejectModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="qc-btn qc-btn-danger modal-field"
                  disabled={Boolean(registrationActionId)}
                  onClick={confirmReject}
                >
                  {registrationActionId === rejectModal.id ? 'Rejecting…' : 'Confirm Reject'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {historyModal && (
        <div
          className="qc-modal-backdrop qc-modal-backdrop--admin"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setHistoryModal(null);
          }}
        >
          <div className="qc-modal qc-modal--admin-detail admin-modal-panel max-w-lg" role="dialog" aria-modal="true" aria-labelledby="qc-admin-history-title">
            <div className="qc-modal__sticky-header admin-detail-header">
              <div className="qc-modal__profile-head">
                <div className="qc-modal__profile-head-copy">
                  <h2 id="qc-admin-history-title" className="qc-page-title mb-0">Application Details</h2>
                  <p className="text-sm font-semibold mt-1 truncate">{historyModal.name || 'N/A'}</p>
                  <p className="text-sm theme-muted mt-0.5 break-all">
                    {historyModal.email}
                    {historyModal.reapplied ? ' · Reapplied' : ''}
                  </p>
                </div>
                <div className="qc-modal__profile-avatar">
                  <ProfileAvatar
                    profilePicture={historyModal.profilePicture}
                    name={historyModal.name}
                    size="lg"
                    alt={`${historyModal.name || 'Applicant'} profile picture`}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="qc-modal__close-btn modal-field admin-detail-box"
                aria-label="Close application history"
              >
                <X size={20} />
              </button>
            </div>
            <div className="qc-modal__scroll-body">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm mb-4">
                <div>
                  <dt className="qc-stat-label">Current name</dt>
                  <dd className="font-semibold">{historyModal.name || 'N/A'}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Previous name</dt>
                  <dd>{historyModal.previousName || 'N/A'}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Current email</dt>
                  <dd className="break-all">
                    {historyModal.pendingEmail || historyModal.currentEmail || historyModal.email || 'N/A'}
                    {historyModal.pendingEmail ? (
                      <span className="block text-[10px] theme-muted mt-0.5">
                        Pending verification (prior: {historyModal.currentEmail || historyModal.previousEmail || 'N/A'})
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Previous email</dt>
                  <dd className="break-all">{historyModal.previousEmail || 'N/A'}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Current role</dt>
                  <dd className="font-semibold uppercase">{historyModal.role}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Previous role</dt>
                  <dd className="uppercase">{historyModal.previousRole || 'N/A'}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Attempt</dt>
                  <dd className="font-semibold">{historyModal.applicationAttempt || 1}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Email verified</dt>
                  <dd>{historyModal.emailVerified === true ? 'Verified' : 'Unverified'}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Status</dt>
                  <dd className="uppercase font-semibold">{historyModal.approvalStatus}</dd>
                </div>
                <div>
                  <dt className="qc-stat-label">Last submitted</dt>
                  <dd>
                    {historyModal.lastSubmittedAt
                      ? new Date(historyModal.lastSubmittedAt).toLocaleString()
                      : 'N/A'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="qc-stat-label">Current / previous rejection reason</dt>
                  <dd className="whitespace-pre-wrap">
                    {historyModal.rejectionReason ||
                      historyModal.previousRejectionReason ||
                      'None recorded'}
                  </dd>
                </div>
              </dl>
              <RegistrationProfileDetails user={historyModal} hidePictureField />
              <p className="qc-stat-label mb-2">Previous decisions</p>
              {Array.isArray(historyModal.applicationHistory) &&
              historyModal.applicationHistory.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {historyModal.applicationHistory.map((entry, idx) => (
                    <li
                      key={`${entry.attempt || idx}-${entry.decidedAt || idx}`}
                      className="rounded-lg border px-3 py-2 admin-detail-box"
                    >
                      <p className="font-semibold uppercase tracking-wide text-xs">
                        Attempt {entry.attempt || '?'} · {entry.decision || 'n/a'}
                      </p>
                      <p className="theme-muted text-xs mt-1">
                        {entry.name || entry.email || entry.role
                          ? `${entry.name || '—'} · ${entry.email || '—'} · ${entry.role || '—'}`
                          : null}
                      </p>
                      <p className="theme-muted text-xs mt-1">
                        Submitted:{' '}
                        {entry.submittedAt
                          ? new Date(entry.submittedAt).toLocaleString()
                          : 'N/A'}
                        {' · '}
                        Decided:{' '}
                        {entry.decidedAt
                          ? new Date(entry.decidedAt).toLocaleString()
                          : 'N/A'}
                      </p>
                      {entry.rejectionReason ? (
                        <p className="mt-1 whitespace-pre-wrap">{entry.rejectionReason}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm theme-muted">No prior decisions recorded.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {recordDetailModal && (
        <div
          className="qc-modal-backdrop qc-modal-backdrop--admin"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRecordDetailModal(null);
          }}
        >
          <div className="qc-modal qc-modal--admin-detail admin-modal-panel max-w-lg" role="dialog" aria-modal="true" aria-labelledby="qc-admin-record-title">
            <div className="qc-modal__sticky-header admin-detail-header">
              <div className="qc-modal__profile-head">
                <div className="qc-modal__profile-head-copy">
                  <h2 id="qc-admin-record-title" className="qc-page-title mb-0">
                    {recordDetailModal.role === 'teacher' ? 'Teacher Details' : 'Student Details'}
                  </h2>
                  <p className="text-sm font-semibold mt-1 truncate">{recordDetailModal.name || 'N/A'}</p>
                  <p className="text-sm theme-muted mt-0.5 break-all">{recordDetailModal.email}</p>
                </div>
                <div className="qc-modal__profile-avatar">
                  <ProfileAvatar
                    profilePicture={recordDetailModal.profilePicture}
                    name={recordDetailModal.name}
                    size="lg"
                    alt={`${recordDetailModal.name || 'User'} profile picture`}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecordDetailModal(null)}
                className="qc-modal__close-btn modal-field admin-detail-box"
                aria-label="Close record details"
              >
                <X size={20} />
              </button>
            </div>
            <div className="qc-modal__scroll-body">
              <RegistrationProfileDetails user={recordDetailModal} hidePictureField />
            </div>
          </div>
        </div>
      )}

    </DashboardNavShell>
  );
}

function displayOrNA(value) {
  if (value == null) return 'N/A';
  const text = String(value).trim();
  return text ? text : 'N/A';
}

/** Admin Assignments table: never invent missing teacher/file fields. */
function displayAssignmentField(value) {
  if (value == null) return 'Not available';
  const text = String(value).trim();
  return text ? text : 'Not available';
}

function accountStatusLabel(user) {
  const status = String(user?.approvalStatus || 'approved').toLowerCase();
  if (status === 'pending') return 'Pending';
  if (status === 'rejected') return 'Rejected';
  return 'Approved';
}

function DetailSection({ title, children }) {
  return (
    <section className="qc-detail-section mb-4 admin-detail-section">
      <h3 className="qc-stat-label mb-2">{title}</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">{children}</dl>
    </section>
  );
}

function DetailField({ label, value, emphasize = false, wide = false }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="qc-stat-label">{label}</dt>
      <dd className={emphasize ? 'font-semibold' : undefined}>{value}</dd>
    </div>
  );
}

function DirectoryToast({ toast, onDismiss }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => onDismiss?.(), 3200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast?.message) return null;
  return (
    <div
      className={`qc-directory-toast qc-directory-toast--${toast.variant || 'info'}`}
      role="status"
      aria-live="polite"
    >
      <span>{toast.message}</span>
      <button
        type="button"
        className="qc-directory-toast__close"
        onClick={() => onDismiss?.()}
        aria-label="Dismiss notification"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function applyShareResultToast(result, showToast) {
  if (!result || typeof showToast !== 'function') return;
  if (result.mode === 'cancelled' || result.toast === 'none') return;
  if (result.mode === 'shared') {
    showToast('Share completed', 'success');
    return;
  }
  if (!result.message) return;
  const variant =
    result.toast === 'error' || result.ok === false
      ? 'error'
      : result.toast === 'success'
        ? 'success'
        : 'info';
  showToast(result.message, variant);
}

function RegistrationProfileDetails({ user, hidePictureField = false }) {
  if (!user) return null;
  const isStudent = user.role === 'student';
  const isTeacher = user.role === 'teacher';
  const teaching = Array.isArray(user.teachingInformation) ? user.teachingInformation : [];
  const pictureField = hidePictureField ? null : (
    <div className="sm:col-span-2">
      <dt className="qc-stat-label mb-1">Profile Picture</dt>
      <dd>
        <ProfileAvatar
          profilePicture={user.profilePicture}
          name={user.name}
          size="lg"
          alt={`${user.name || 'User'} profile picture`}
        />
      </dd>
    </div>
  );
  if (isStudent) {
    return (
      <div className="mb-2">
        <DetailSection title="Personal Information">
          <DetailField label="Full Name" value={displayOrNA(user.name)} emphasize />
          <DetailField
            label="Email"
            value={<span className="break-all">{displayOrNA(user.email)}</span>}
          />
          <DetailField label="Account Status" value={accountStatusLabel(user)} emphasize />
          <DetailField
            label="Email Verification Status"
            value={user.emailVerified === true ? 'Verified' : 'Unverified'}
          />
          {pictureField}
        </DetailSection>
        <DetailSection title="Registration Information">
          <DetailField
            label="Registration Number"
            value={displayOrNA(user.registrationNumber)}
            emphasize
          />
          <DetailField label="Campus" value={displayOrNA(user.campus)} />
          <DetailField label="Department" value={displayOrNA(user.department)} />
        </DetailSection>
        <DetailSection title="Academic Information">
          <DetailField
            label="Program"
            value={displayOrNA(user.program || user.degreeProgram)}
          />
          <DetailField
            label="Degree Program"
            value={displayOrNA(user.degreeProgram || user.program)}
          />
          <DetailField
            label="Academic Session"
            value={displayOrNA(user.academicSession)}
          />
          <DetailField label="Batch" value={displayOrNA(user.batch)} />
          <DetailField
            label="Current Semester"
            value={displayOrNA(user.currentSemester)}
          />
          <DetailField label="Section" value={displayOrNA(user.section)} />
        </DetailSection>
      </div>
    );
  }

  if (isTeacher) {
    return (
      <div className="mb-2">
        <DetailSection title="Personal Information">
          <DetailField label="Full Name" value={displayOrNA(user.name)} emphasize />
          <DetailField
            label="Email"
            value={<span className="break-all">{displayOrNA(user.email)}</span>}
          />
          <DetailField
            label="Contact Number"
            value={displayOrNA(user.contactNumber)}
            wide
          />
          <DetailField label="Account Status" value={accountStatusLabel(user)} emphasize />
          <DetailField
            label="Email Verification Status"
            value={user.emailVerified === true ? 'Verified' : 'Unverified'}
          />
          {pictureField}
        </DetailSection>
        <DetailSection title="Employment Information">
          <DetailField
            label="Faculty / Employee ID"
            value={displayOrNA(user.facultyEmployeeId)}
            emphasize
          />
          <DetailField label="Campus" value={displayOrNA(user.campus)} />
          <DetailField label="Department" value={displayOrNA(user.department)} />
          <DetailField label="Designation" value={displayOrNA(user.designation)} />
        </DetailSection>
        <DetailSection title="Teaching Information">
          <div className="sm:col-span-2">
            <p className="text-xs theme-muted mb-2">
              Each entry is independent and may target a different department or section
              within the same campus.
            </p>
            {teaching.length > 0 ? (
              <ul className="space-y-3 max-h-72 overflow-y-auto text-sm pr-1">
                {teaching.map((entry, idx) => {
                  const courseCode =
                    entry.courseCode || entry.code || entry.course_code || '';
                  return (
                    <li
                      key={`${courseCode || 'course'}-${entry.department || 'dept'}-${entry.section || 'sec'}-${idx}`}
                      className="rounded-lg border px-3 py-2.5 admin-detail-box"
                    >
                      <p className="font-semibold mb-2">Entry {idx + 1}</p>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div>
                          <dt className="qc-stat-label">Department</dt>
                          <dd>{displayOrNA(entry.department)}</dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Degree Program</dt>
                          <dd>{displayOrNA(entry.degreeProgram)}</dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Semester</dt>
                          <dd>{displayOrNA(entry.semester)}</dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Subject Name</dt>
                          <dd className="font-semibold">
                            {displayOrNA(entry.subjectName)}
                          </dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Course Code</dt>
                          <dd className="font-semibold">{displayOrNA(courseCode)}</dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Credit Hours</dt>
                          <dd>{displayOrNA(entry.creditHours)}</dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Course Type</dt>
                          <dd>
                            {displayOrNA(
                              entry.courseTypeLabel ||
                                (Array.isArray(entry.courseType)
                                  ? entry.courseType.join(', ')
                                  : entry.courseType)
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="qc-stat-label">Section</dt>
                          <dd>{displayOrNA(entry.section)}</dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="qc-stat-label">Academic Year</dt>
                          <dd>{displayOrNA(entry.academicYear)}</dd>
                        </div>
                      </dl>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm theme-muted">No teaching entries recorded.</p>
            )}
          </div>
        </DetailSection>
      </div>
    );
  }

  return (
    <div className="mb-4">
      <p className="qc-stat-label mb-2">Registration profile</p>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="qc-stat-label">Full Name</dt>
          <dd className="font-semibold">{displayOrNA(user.name)}</dd>
        </div>
        <div>
          <dt className="qc-stat-label">Email Address</dt>
          <dd className="break-all">{displayOrNA(user.email)}</dd>
        </div>
        <div>
          <dt className="qc-stat-label">Account Status</dt>
          <dd className="font-semibold">{accountStatusLabel(user)}</dd>
        </div>
        <div>
          <dt className="qc-stat-label">Email Verification Status</dt>
          <dd>{user.emailVerified === true ? 'Verified' : 'Unverified'}</dd>
        </div>
        {pictureField}
      </dl>
    </div>
  );
}

function isDirectoryInteractiveTarget(target) {
  return Boolean(
    target?.closest?.(
      'button, a, input, select, textarea, label, summary, [role="button"], [role="menuitem"], [role="menu"], [role="option"], .qc-directory-teaching, .qc-overflow-menu'
    )
  );
}

function DirectoryManagementPanel({
  type,
  loading,
  data,
  total,
  page,
  totalPages,
  range,
  query,
  onQueryChange,
  onPageChange,
  listRef,
  onScrollListTop,
  onDelete,
  onBulkDelete,
  onViewDetails,
}) {
  const isStudent = type === 'Students';
  const noun = isStudent ? 'student' : 'teacher';
  const hasSearch = Boolean(String(query || '').trim());
  const rows = Array.isArray(data) ? data : [];
  const pages = Math.max(1, Number(totalPages) || 1);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (message, variant = 'info') => {
    if (!message) return;
    setToast({ message, variant, id: Date.now() });
  };

  useEffect(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, [type]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, query, data]);

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const activateSelectionMode = (event) => {
    if (isDirectoryInteractiveTarget(event.target)) return;
    setSelectionMode(true);
  };

  const pageIds = rows.map((row) => String(row._id));
  const selectedCount = pageIds.filter((id) => selectedIds.has(id)).length;
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));

  const toggleSelectAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageIds.forEach((id) => next.delete(id));
      } else {
        pageIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleRowSelected = (id) => {
    const key = String(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runBulkDelete = async (ids, confirmMessage) => {
    if (!ids.length || bulkBusy || typeof onBulkDelete !== 'function') return;
    if (!window.confirm(confirmMessage)) return;
    setBulkBusy(true);
    try {
      const result = await onBulkDelete(ids);
      const failed = Number(result?.failed) || 0;
      const deleted = Number(result?.deleted) || 0;
      if (failed > 0) {
        alert(
          `Deleted ${deleted} ${noun}${deleted === 1 ? '' : 's'}. ${failed} could not be deleted.`
        );
      }
      exitSelectionMode();
    } catch (err) {
      alert(err?.message || 'Bulk delete failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteSelected = () => {
    const ids = pageIds.filter((id) => selectedIds.has(id));
    runBulkDelete(
      ids,
      `Delete ${ids.length} selected ${noun}${ids.length === 1 ? '' : 's'} on this page? This cannot be undone.`
    );
  };

  const handleDeleteAllOnPage = () => {
    runBulkDelete(
      pageIds,
      `Delete all ${pageIds.length} ${noun}${pageIds.length === 1 ? '' : 's'} on this page (page ${page} of the current filtered results)? This cannot be undone.`
    );
  };

  return (
    <div className="space-y-3">
      <DirectoryToast toast={toast} onDismiss={() => setToast(null)} />
      <SearchField
        value={query}
        onChange={onQueryChange}
        placeholder={isStudent ? 'Search students...' : 'Search teachers...'}
        label={isStudent ? 'Search students' : 'Search teachers'}
        className="max-w-md"
      />
      <p className="text-sm theme-muted">
        {loading
          ? 'Loading…'
          : `${total} ${noun}${total === 1 ? '' : 's'}`}
      </p>

      {selectionMode ? (
        <div className="qc-directory-selection-bar" role="toolbar" aria-label="Bulk selection">
          <p className="text-sm font-semibold">
            {selectedCount} selected on this page
          </p>
          <div className="qc-directory-selection-bar__actions">
            <button
              type="button"
              className="qc-btn qc-btn-danger !min-h-8 !px-3 !text-xs"
              disabled={bulkBusy || selectedCount === 0}
              onClick={handleDeleteSelected}
            >
              Delete Selected
            </button>
            <button
              type="button"
              className="qc-btn qc-btn-danger !min-h-8 !px-3 !text-xs"
              disabled={bulkBusy || pageIds.length === 0}
              onClick={handleDeleteAllOnPage}
              title="Deletes every record on the current filtered page only"
            >
              Delete All
            </button>
            <button
              type="button"
              className="qc-btn qc-btn-ghost !min-h-8 !px-3 !text-xs"
              disabled={bulkBusy}
              onClick={exitSelectionMode}
            >
              Exit selection
            </button>
          </div>
        </div>
      ) : null}

      <div className="admin-list-panel" ref={listRef}>
        <DirectoryTable
          type={type}
          data={rows}
          loading={loading}
          total={total}
          hasSearch={hasSearch}
          selectionMode={selectionMode}
          selectedIds={selectedIds}
          allPageSelected={allPageSelected}
          onActivateSelection={activateSelectionMode}
          onToggleSelectAll={toggleSelectAllPage}
          onToggleRow={toggleRowSelected}
          onDelete={onDelete}
          onViewDetails={onViewDetails}
          onToast={showToast}
        />

        <AdminPagination
          from={range?.from ?? 0}
          to={range?.to ?? 0}
          total={range?.total ?? total}
          page={page}
          totalPages={pages}
          onPrevious={() => {
            if (loading || bulkBusy) return;
            onPageChange((current) =>
              goToPreviousSubmissionPage(current, pages)
            );
            onScrollListTop?.();
          }}
          onNext={() => {
            if (loading || bulkBusy) return;
            onPageChange((current) =>
              goToNextSubmissionPage(current, pages)
            );
            onScrollListTop?.();
          }}
        />
      </div>
    </div>
  );
}

function DirectoryTable({
  type,
  data,
  loading,
  total,
  hasSearch,
  selectionMode,
  selectedIds,
  allPageSelected,
  onActivateSelection,
  onToggleSelectAll,
  onToggleRow,
  onDelete,
  onViewDetails,
  onToast,
}) {
  const isStudent = type === 'Students';
  const baseCols = isStudent ? 6 : 6;
  const colSpan = baseCols + (selectionMode ? 1 : 0);

  const studentMenuItems = (item, id) => [
    {
      id: `view-${id}`,
      label: 'View details',
      onSelect: () => onViewDetails(item),
    },
    {
      id: `print-${id}`,
      label: 'Print',
      onSelect: () => {
        try {
          printStudentRegistrationProfile(
            { ...item, role: 'student' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
        } catch (err) {
          onToast?.(err?.message || 'Unable to open print dialog.', 'error');
        }
      },
    },
    {
      id: `download-${id}`,
      label: 'Download PDF',
      onSelect: async () => {
        try {
          const result = await downloadStudentRegistrationProfile(
            { ...item, role: 'student' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
          applyShareResultToast(result, onToast);
        } catch (err) {
          onToast?.(err?.message || 'Unable to download PDF.', 'error');
        }
      },
    },
    {
      id: `share-${id}`,
      label: 'Share',
      onSelect: async () => {
        try {
          const result = await shareOrDownloadStudentRegistrationProfile(
            { ...item, role: 'student' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
          applyShareResultToast(result, onToast);
        } catch (err) {
          onToast?.(err?.message || 'Unable to create PDF for sharing.', 'error');
        }
      },
    },
    {
      id: `delete-${id}`,
      label: 'Delete record',
      danger: true,
      icon: <Trash2 size={14} />,
      onSelect: () => onDelete(item._id),
    },
  ];

  const teacherMenuItems = (item, id) => [
    {
      id: `view-${id}`,
      label: 'View details',
      onSelect: () => onViewDetails(item),
    },
    {
      id: `print-${id}`,
      label: 'Print',
      onSelect: () => {
        try {
          printTeacherRegistrationProfile(
            { ...item, role: 'teacher' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
        } catch (err) {
          onToast?.(err?.message || 'Unable to open print dialog.', 'error');
        }
      },
    },
    {
      id: `download-${id}`,
      label: 'Download PDF',
      onSelect: async () => {
        try {
          const result = await downloadTeacherRegistrationProfile(
            { ...item, role: 'teacher' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
          applyShareResultToast(result, onToast);
        } catch (err) {
          onToast?.(err?.message || 'Unable to download PDF.', 'error');
        }
      },
    },
    {
      id: `share-${id}`,
      label: 'Share',
      onSelect: async () => {
        try {
          const result = await shareOrDownloadTeacherRegistrationProfile(
            { ...item, role: 'teacher' },
            { pictureUrl: profilePictureUrl(item.profilePicture) }
          );
          applyShareResultToast(result, onToast);
        } catch (err) {
          onToast?.(err?.message || 'Unable to create PDF for sharing.', 'error');
        }
      },
    },
    {
      id: `delete-${id}`,
      label: 'Delete record',
      danger: true,
      icon: <Trash2 size={14} />,
      onSelect: () => onDelete(item._id),
    },
  ];

  return (
    <div
      className="qc-table-wrap qc-table-wrap--directory admin-table-wrapper"
      onDoubleClick={onActivateSelection}
      role="region"
      aria-label={`${type} directory table`}
    >
      <table
        className={`qc-table qc-table--directory ${
          isStudent ? 'qc-table--directory-student' : 'qc-table--directory-teacher'
        }`}
      >
        {isStudent ? (
          <colgroup>
            {selectionMode ? <col className="qc-col-check" /> : null}
            <col className="qc-col-name" />
            <col className="qc-col-email" />
            <col className="qc-col-reg" />
            <col className="qc-col-dept" />
            <col className="qc-col-program" />
            <col className="qc-col-actions" />
          </colgroup>
        ) : (
          <colgroup>
            {selectionMode ? <col className="qc-col-check" /> : null}
            <col className="qc-col-name" />
            <col className="qc-col-email" />
            <col className="qc-col-faculty" />
            <col className="qc-col-dept" />
            <col className="qc-col-designation" />
            <col className="qc-col-actions" />
          </colgroup>
        )}
        <thead onDoubleClick={onActivateSelection}>
          <tr>
            {selectionMode ? (
              <th scope="col" className="qc-directory-check-col">
                <label className="qc-directory-check">
                  <input
                    type="checkbox"
                    className="qc-check"
                    checked={allPageSelected}
                    onChange={onToggleSelectAll}
                    aria-label="Select all on this page"
                  />
                  <span className="sr-only">Select all on this page</span>
                </label>
                <span className="qc-directory-check-hint">Page</span>
              </th>
            ) : null}
            <th scope="col">Full Name</th>
            <th scope="col">Email</th>
            {isStudent ? (
              <>
                <th scope="col">Registration Number</th>
                <th scope="col">Department</th>
                <th scope="col">Program / Degree Program</th>
              </>
            ) : (
              <>
                <th scope="col">Faculty/Employee ID</th>
                <th scope="col">Department</th>
                <th scope="col">Designation</th>
              </>
            )}
            <th scope="col" className="text-center">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {data.length > 0 ? (
            data.map((item) => {
              const id = String(item._id);
              const selected = selectionMode && selectedIds.has(id);
              const programLabel =
                item.degreeProgram || item.program
                  ? displayOrNA(item.degreeProgram || item.program)
                  : 'N/A';

              return (
                <tr
                  key={id}
                  className={selected ? 'qc-directory-row-selected' : undefined}
                >
                  {selectionMode ? (
                    <td className="qc-directory-check-col">
                      <label className="qc-directory-check">
                        <input
                          type="checkbox"
                          className="qc-check"
                          checked={selected}
                          onChange={() => onToggleRow(id)}
                          aria-label={`Select ${item.name || 'record'}`}
                        />
                      </label>
                    </td>
                  ) : null}
                  <td className="font-semibold qc-directory-cell">
                    {displayOrNA(item.name)}
                  </td>
                  <td className="theme-muted qc-directory-cell qc-directory-cell--email">
                    {displayOrNA(item.email)}
                  </td>
                  {isStudent ? (
                    <>
                      <td className="theme-muted qc-directory-cell">
                        {displayOrNA(item.registrationNumber)}
                      </td>
                      <td className="theme-muted qc-directory-cell">
                        {displayOrNA(item.department)}
                      </td>
                      <td className="theme-muted qc-directory-cell">
                        {programLabel}
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="theme-muted qc-directory-cell">
                        {displayOrNA(item.facultyEmployeeId)}
                      </td>
                      <td className="theme-muted qc-directory-cell">
                        {displayOrNA(item.department)}
                      </td>
                      <td className="theme-muted qc-directory-cell">
                        {displayOrNA(item.designation)}
                      </td>
                    </>
                  )}
                  <td className="text-center whitespace-nowrap qc-directory-actions">
                    <div
                      className="inline-flex items-center justify-center"
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <OverflowMenu
                        label={`More actions for ${item.name || 'record'}`}
                        items={
                          isStudent
                            ? studentMenuItems(item, id)
                            : teacherMenuItems(item, id)
                        }
                      />
                    </div>
                  </td>
                </tr>
              );
            })
          ) : (
            <tr className="qc-table-empty">
              <td colSpan={colSpan} className="qc-empty">
                {loading
                  ? `Loading ${type.toLowerCase()}…`
                  : hasSearch
                    ? `No matching ${type.toLowerCase()} found.`
                    : total === 0
                      ? `No approved ${type.toLowerCase()} yet. Pending and rejected accounts stay in Registration Requests.`
                      : `No ${type.toLowerCase()} found.`}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function RegistrationRequestsTable({ data, filter, actionId, onApprove, onReject, onViewHistory }) {
  const isPending = filter === 'pending';
  const colSpan = isPending ? 8 : 7;
  return (
    <div
      className={`qc-table-wrap qc-table-wrap--registration admin-table-wrapper ${isPending ? 'is-pending' : 'is-review'}`}
      role="region"
      aria-label="Registration requests table"
    >
      <table
        className={`qc-table qc-table--registration ${
          isPending ? 'qc-table--registration-pending' : 'qc-table--registration-review'
        }`}
      >
        <colgroup>
          {isPending ? (
            <>
              <col style={{ width: '13%' }} />
              <col style={{ width: '18%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '25%' }} />
            </>
          ) : (
            <>
              <col style={{ width: '18%' }} />
              <col style={{ width: '28%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '8%' }} />
            </>
          )}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">Role</th>
            <th scope="col">Registered</th>
            <th scope="col">Verified</th>
            <th scope="col">Status</th>
            <th scope="col">Attempt</th>
            {isPending && (
              <th scope="col" className="qc-table-actions">
                <span className="qc-table-actions__label">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {data.length > 0 ? data.map((item) => (
            <tr key={item.id} className="qc-admin-registration-row">
              <td className="font-semibold">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="qc-admin-reg-cell" title={item.name || ''}>
                    {item.name}
                  </span>
                  {item.reapplied ? (
                    <span
                      className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider shrink-0"
                      style={{
                        color: 'var(--warning)',
                        background: 'color-mix(in srgb, var(--warning) 16%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--warning) 40%, transparent)',
                      }}
                    >
                      Reapplied
                    </span>
                  ) : null}
                </div>
              </td>
              <td className="theme-muted qc-email-cell">
                <span className="qc-admin-reg-cell" title={item.email || ''}>
                  {item.email}
                </span>
              </td>
              <td className="accent-text text-xs font-semibold uppercase tracking-wide whitespace-nowrap">{item.role}</td>
              <td className="theme-muted whitespace-nowrap">
                {item.lastSubmittedAt
                  ? new Date(item.lastSubmittedAt).toLocaleDateString()
                  : item.createdAt
                    ? new Date(item.createdAt).toLocaleDateString()
                    : 'N/A'}
              </td>
              <td className="text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                {item.emailVerified === true ? (
                  <span style={{ color: 'var(--success)' }}>Verified</span>
                ) : item.approvalStatus === 'pending' ? (
                  <span style={{ color: 'var(--warning)' }}>Unverified</span>
                ) : (
                  <span className="theme-muted">Not recorded</span>
                )}
              </td>
              <td className="theme-muted text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                <span
                  className="qc-admin-reg-cell"
                  title={
                    item.reapplicationDisabled
                      ? `${item.approvalStatus || ''} · Reapply disabled`
                      : item.approvalStatus || ''
                  }
                >
                  {item.approvalStatus}
                  {item.reapplicationDisabled ? ' · reapply off' : ''}
                </span>
              </td>
              <td className="theme-muted text-xs whitespace-nowrap">
                <button
                  type="button"
                  className="underline-offset-2 hover:underline accent-text"
                  onClick={() => onViewHistory?.(item)}
                  aria-label={`View application history for ${item.name}`}
                >
                  #{item.applicationAttempt || 1}
                </button>
              </td>
              {isPending && (
                <td className="qc-table-actions">
                  <div className="qc-table-actions__btns">
                    <button
                      type="button"
                      onClick={() => onViewHistory?.(item)}
                      className="qc-btn qc-btn-secondary !min-h-7 !px-2 !text-[11px] !gap-1"
                      aria-label={`Review details for ${item.name}`}
                      title="Review registration details"
                    >
                      Review
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionId) || item.emailVerified !== true}
                      onClick={() => onApprove(item.id)}
                      className="qc-btn qc-btn-secondary !min-h-7 !px-2 !text-[11px] !gap-1"
                      style={{ color: 'var(--success)' }}
                      aria-label={`Approve ${item.name}`}
                      title={item.emailVerified !== true ? 'Email must be verified first' : 'Approve'}
                    >
                      <Check size={13} /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(actionId)}
                      onClick={() => onReject(item)}
                      className="qc-btn qc-btn-danger !min-h-7 !px-2 !text-[11px] !gap-1"
                      aria-label={`Reject ${item.name}`}
                    >
                      <Ban size={13} /> Reject
                    </button>
                  </div>
                </td>
              )}
            </tr>
          )) : (
            <tr className="qc-table-empty">
              <td colSpan={colSpan} className="qc-empty">
                No {filter} registration requests.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function StatBox({ label, value, icon }) {
  const [selected, setSelected] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setSelected((current) => !current)}
      aria-pressed={selected}
      className="qc-stat-card"
    >
      <div className="flex items-start justify-between mb-3">
        <span
          className={`p-2.5 rounded-qc border ${selected ? 'accent-soft accent-text' : 'theme-muted'}`}
          style={{ borderColor: selected ? 'var(--accent)' : 'var(--border)' }}
        >
          {icon}
        </span>
      </div>
      <p className="qc-stat-label">{label}</p>
      <h3 className="qc-stat-value">{value || 0}</h3>
    </button>
  );
}

function filterAdminAssignments(rows, query) {
  const list = Array.isArray(rows) ? rows : [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((row) => {
    const haystack = [
      row?.title,
      row?.teacherName,
      row?.department,
      row?.teacherProgram,
      row?.program,
      row?.originalFileName,
    ]
      .map((v) => String(v || '').toLowerCase())
      .join(' ');
    return haystack.includes(q);
  });
}

function DataTable({
  data,
  onDelete,
  type,
  onViewDetails,
  selectedIds = [],
  onToggleSelect,
  selectMode = false,
  onEnterSelectMode,
  onViewAssignmentFile,
}) {
  const isAssignment = type === 'Assignments';
  const isStudent = type === 'Students';
  const isTeacher = type === 'Teachers';
  // Assignments: Title, Teacher, Department, Program, Actions (+ Select in selection mode).
  // Question File is intentionally omitted from the table; View File remains in the ⋮ menu.
  const colSpan = isAssignment ? (selectMode ? 6 : 5) : isStudent ? 5 : 4;
  const selectedSet = new Set((selectedIds || []).map(String));

  return (
    <div
      className={`qc-table-wrap admin-table-wrapper${
        isAssignment ? ' qc-table-wrap--assignments' : ''
      }`}
    >
      <table
        className={`qc-table${
          isAssignment ? ' qc-admin-assignments-table' : ' min-w-[560px]'
        }`}
      >
        <thead>
          <tr>
            {isAssignment && selectMode ? <th className="w-10 qc-admin-col-select">Select</th> : null}
            <th className={isAssignment ? 'qc-admin-col-title' : undefined}>
              {isAssignment ? 'Assignment Title' : 'Full Name'}
            </th>
            <th className={isAssignment ? 'qc-admin-col-teacher' : undefined}>
              {isStudent ? 'Reg #' : (isAssignment ? 'Teacher' : 'Subject')}
            </th>
            {isStudent ? <th>Campus</th> : null}
            {isAssignment ? <th className="qc-admin-col-department">Department</th> : null}
            {isAssignment ? <th className="qc-admin-col-program">Program</th> : null}
            {!isAssignment ? <th>Dept</th> : null}
            <th className={`text-center${isAssignment ? ' qc-admin-col-actions' : ''}`}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {data.length > 0 ? data.map((item) => (
            <tr
              key={item._id}
              className={
                isAssignment && selectedSet.has(String(item._id))
                  ? 'qc-admin-assignment-row is-selected'
                  : isAssignment
                    ? 'qc-admin-assignment-row'
                    : undefined
              }
              onDoubleClick={
                isAssignment
                  ? (event) => {
                      if (
                        event.target?.closest?.(
                          'button, a, input, label, .qc-overflow-menu, .qc-overflow-trigger, .qc-file-link, .qc-file-named'
                        )
                      ) {
                        return;
                      }
                      if (!selectMode) onEnterSelectMode?.();
                      onToggleSelect?.(item._id);
                    }
                  : undefined
              }
            >
              {isAssignment && selectMode ? (
                <td>
                  <input
                    type="checkbox"
                    className="qc-check"
                    checked={selectedSet.has(String(item._id))}
                    onChange={() => onToggleSelect?.(item._id)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Select assignment ${item.title || item._id}`}
                  />
                </td>
              ) : null}
              <td className={`font-semibold${isAssignment ? ' qc-admin-col-title' : ''}`}>
                {isAssignment ? (
                  <span className="qc-admin-cell-text" title={displayAssignmentField(item.title)}>
                    {displayAssignmentField(item.title)}
                  </span>
                ) : (
                  item.name
                )}
                {!isAssignment && <div className="text-xs theme-muted font-normal break-all mt-0.5">{item.email}</div>}
              </td>
              <td className={`theme-muted${isAssignment ? ' qc-admin-col-teacher' : ' whitespace-nowrap'}`}>
                {isStudent
                  ? (item.registrationNumber || 'N/A')
                  : (isAssignment
                    ? (
                      <span className="qc-admin-cell-text" title={displayAssignmentField(item.teacherName)}>
                        {displayAssignmentField(item.teacherName)}
                      </span>
                    )
                    : (item.subject || 'Not Assigned'))}
              </td>
              {isStudent ? (
                <td className="theme-muted text-xs whitespace-nowrap">{item.campus || 'N/A'}</td>
              ) : null}
              {isAssignment ? (
                <td className="theme-muted text-xs qc-admin-col-department">
                  <span
                    className="qc-admin-cell-text qc-admin-cell-text--wrap"
                    title={displayAssignmentField(item.department)}
                  >
                    {displayAssignmentField(item.department)}
                  </span>
                </td>
              ) : null}
              {isAssignment ? (
                <td className="theme-muted text-xs qc-admin-col-program">
                  <span
                    className="qc-admin-cell-text qc-admin-cell-text--wrap"
                    title={displayAssignmentField(item.teacherProgram || item.program)}
                  >
                    {displayAssignmentField(item.teacherProgram || item.program)}
                  </span>
                </td>
              ) : null}
              {!isAssignment ? (
                <td className="theme-muted text-xs font-semibold tracking-wide">
                  <span className="uppercase whitespace-nowrap">{item.department || 'N/A'}</span>
                </td>
              ) : null}
              <td className={`text-center whitespace-nowrap${isAssignment ? ' qc-admin-col-actions' : ''}`}>
                <div className="inline-flex items-center justify-center">
                  <OverflowMenu
                    label={`More actions for ${isAssignment ? (item.title || 'assignment') : (item.name || 'record')}`}
                    items={
                      isAssignment
                        ? [
                            {
                              id: `file-${item._id}`,
                              label: 'View File',
                              icon: <Eye size={14} />,
                              disabled: !adminAssignmentHasQuestionFile(item),
                              onSelect: () => onViewAssignmentFile?.(item),
                            },
                            {
                              id: `delete-${item._id}`,
                              label: 'Remove from Admin View',
                              danger: true,
                              icon: <Trash2 size={14} />,
                              onSelect: () => onDelete(item._id),
                            },
                          ]
                        : [
                            ...((isStudent || isTeacher) && onViewDetails
                              ? [{
                                  id: `view-${item._id}`,
                                  label: 'View details',
                                  onSelect: () => onViewDetails(item),
                                }]
                              : []),
                            {
                              id: `delete-${item._id}`,
                              label: 'Delete record',
                              danger: true,
                              icon: <Trash2 size={14} />,
                              onSelect: () => onDelete(item._id),
                            },
                          ]
                    }
                  />
                </div>
              </td>
            </tr>
          )) : (
            <tr className="qc-table-empty">
              <td colSpan={colSpan} className="qc-empty">No {type} found.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

