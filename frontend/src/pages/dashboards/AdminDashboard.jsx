import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Layout, Users, GraduationCap, FileText, Activity, 
  Trash2, X, UserRound, UsersRound, ClipboardList,
  UserPlus, Check, Ban, ChevronLeft, ChevronRight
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
import AIChatbot from '../../components/common/AIChatbot';
import MessagePanel from '../../components/common/MessagePanel';
import OverflowMenu from '../../components/ui/OverflowMenu';
import SearchField from '../../components/ui/SearchField';
import ProfilePage from '../account/ProfilePage';
import SettingsPage from '../account/SettingsPage';
import { getApiOrigin } from '../../utils/apiBase';
import {
  clampSubmissionPage,
  goToNextSubmissionPage,
  goToPreviousSubmissionPage,
  submissionPageMeta,
  submissionsTotalPages,
} from '../../utils/submissionsPagination';

const API_ORIGIN = getApiOrigin();
const DIRECTORY_PAGE_SIZE = 8;
const SEARCH_DEBOUNCE_MS = 300;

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
  const [deptCampus, setDeptCampus] = useState('all');
  const [deptCampuses, setDeptCampuses] = useState([]);
  const [deptDistribution, setDeptDistribution] = useState([]);
  const [deptTotalStudents, setDeptTotalStudents] = useState(0);
  const [deptLoading, setDeptLoading] = useState(false);
  const [deptError, setDeptError] = useState('');
  const deptRequestId = useRef(0);
  const [viewData, setViewData] = useState([]);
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

  const fetchDepartmentDistribution = async (campus = deptCampus) => {
    const requestId = ++deptRequestId.current;
    setDeptLoading(true);
    setDeptError('');
    try {
      const res = await adminService.getDepartmentDistribution(campus);
      if (requestId !== deptRequestId.current) return;
      const departments = Array.isArray(res?.departments)
        ? res.departments
        : Array.isArray(res?.pieData)
          ? res.pieData
          : [];
      setDeptDistribution(departments);
      setDeptTotalStudents(Number(res?.totalStudents) || 0);
      if (Array.isArray(res?.campuses) && res.campuses.length) {
        setDeptCampuses(res.campuses);
      }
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
  }, [activeTab]);

  useEffect(() => {
    fetchContent();
  }, [activeTab, registrationFilter, debouncedQuery, directoryPage]);

  useEffect(() => {
    if (activeTab !== 'Dashboard') return;
    fetchDepartmentDistribution(deptCampus);
  }, [activeTab, deptCampus]);

  const buildDirectoryParams = () => {
    const params = {
      page: directoryPage,
      pageSize: DIRECTORY_PAGE_SIZE,
    };
    if (debouncedQuery) params.q = debouncedQuery;
    return params;
  };

  const directoryTotalPages =
    directoryTotal === 0
      ? 0
      : submissionsTotalPages(directoryTotal, DIRECTORY_PAGE_SIZE);
  const safeDirectoryPage =
    directoryTotalPages === 0
      ? 1
      : clampSubmissionPage(directoryPage, directoryTotalPages);
  const directoryRange = submissionPageMeta(
    safeDirectoryPage,
    DIRECTORY_PAGE_SIZE,
    directoryTotal
  );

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
          nextTotal === 0 ? 0 : submissionsTotalPages(nextTotal, DIRECTORY_PAGE_SIZE);
        const nextPage =
          nextPages === 0
            ? 1
            : clampSubmissionPage(Number(payload.page) || directoryPage, nextPages);
        if (nextPage !== directoryPage) setDirectoryPage(nextPage);
      } else if (activeTab === 'Assignments') {
        const data = await adminService.getAllAssignments();
        setViewData(Array.isArray(data) ? data : []);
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

  const handleDelete = async (id) => {
    if (window.confirm("Are you sure you want to delete this?")) {
      try {
        if (activeTab === 'Assignments') await adminService.deleteAssignment(id);
        else await adminService.deleteUser(id);
        fetchContent();
      } catch (err) {
        const status = err?.response?.status;
        if (!err?.response) {
          alert("Server unavailable. Nothing was deleted. Connect the API/database and try again.");
        } else if (status === 401 || status === 403) {
          alert(err.response?.data?.message || "Not authorized to delete this record.");
        } else {
          alert(err.response?.data?.message || "Delete failed");
        }
      }
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate('/admin');
  };

  const openMainTab = (tab) => {
    setShellView('main');
    setActiveTab(tab);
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
      ? 'My Profile'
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
        <>
        <div className="qc-page-header">
          <div>
            <h2 className="qc-page-title">{pageCopy.title}</h2>
            <p className="qc-page-subtitle">{pageCopy.subtitle}</p>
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
                <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                  <div>
                    <h3 className="qc-section-title">Department Distribution</h3>
                    <p className="text-xs theme-muted mt-0.5">
                      Approved students by department
                    </p>
                  </div>
                  <label className="sr-only" htmlFor="dept-campus-filter">
                    Campus
                  </label>
                  <select
                    id="dept-campus-filter"
                    className="qc-toolbar-select max-w-[11rem]"
                    value={deptCampus}
                    onChange={(e) => setDeptCampus(e.target.value)}
                    disabled={deptLoading && deptCampuses.length === 0}
                  >
                    <option value="all">All Campuses</option>
                    {deptCampuses.map((campus) => (
                      <option key={campus} value={campus}>
                        {campus} Campus
                      </option>
                    ))}
                  </select>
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
                      No registered students found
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="qc-card !py-3">
                <p className="qc-stat-label">Total Pending</p>
                <p className="text-xl font-bold">{totalPendingCount}</p>
              </div>
              <div className="qc-card !py-3" style={{ borderColor: 'color-mix(in srgb, var(--warning) 35%, var(--border))' }}>
                <p className="qc-stat-label" style={{ color: 'var(--warning)' }}>Awaiting Email Verification</p>
                <p className="text-xl font-bold" style={{ color: 'var(--warning)' }}>{awaitingVerificationCount}</p>
              </div>
              <div className="qc-card !py-3" style={{ borderColor: 'color-mix(in srgb, var(--success) 35%, var(--border))' }}>
                <p className="qc-stat-label" style={{ color: 'var(--success)' }}>Ready for Admin Approval</p>
                <p className="text-xl font-bold" style={{ color: 'var(--success)' }}>{readyForApprovalCount}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Registration request status">
              {['pending', 'approved', 'rejected'].map((status) => (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={registrationFilter === status}
                  onClick={() => setRegistrationFilter(status)}
                  className={`qc-filter-chip ${registrationFilter === status ? 'is-active' : ''}`}
                >
                  {status === 'pending'
                    ? 'Pending Requests'
                    : status === 'approved'
                      ? 'Approved'
                      : 'Rejected'}
                </button>
              ))}
            </div>
            <RegistrationRequestsTable
              data={registrationRequests}
              filter={registrationFilter}
              actionId={registrationActionId}
              onApprove={(id) => handleRegistrationAction(id, 'approve')}
              onReject={(item) => openRejectModal(item)}
              onViewHistory={async (item) => {
                setHistoryModal(item);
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
            onDelete={handleDelete}
            onViewDetails={(item) =>
              setRecordDetailModal({
                ...item,
                role: activeTab === 'Teachers' ? 'teacher' : 'student',
              })
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-3">
                <p className="text-sm theme-muted">{viewData.length} records</p>
            </div>
            <DataTable
              data={viewData}
              onDelete={handleDelete}
              type={activeTab}
            />
          </div>
        )}
        </>
        )}
        <AIChatbot role="admin" showTrigger={false} />
        <MessagePanel role="admin" showTrigger={false} />

      {rejectModal && (
        <div className="qc-modal-backdrop">
          <div className="qc-modal max-w-md">
            <button
              type="button"
              onClick={() => {
                if (registrationActionId) return;
                setRejectModal(null);
              }}
              className="absolute top-3 right-3 p-2 theme-muted hover:text-[var(--text)]"
              aria-label="Close reject dialog"
            >
              <X size={20} />
            </button>
            <h2 className="qc-page-title pr-10 mb-2">Reject Registration</h2>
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
              className="qc-input mb-3"
              placeholder="Briefly explain what needs to be corrected…"
              maxLength={500}
            />
            <label className="flex items-start gap-2 text-sm mb-5 cursor-pointer">
              <input
                type="checkbox"
                className="qc-check mt-1"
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
                className="qc-btn qc-btn-secondary"
                disabled={Boolean(registrationActionId)}
                onClick={() => setRejectModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="qc-btn qc-btn-danger"
                disabled={Boolean(registrationActionId)}
                onClick={confirmReject}
              >
                {registrationActionId === rejectModal.id ? 'Rejecting…' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}

      {historyModal && (
        <div className="qc-modal-backdrop">
          <div className="qc-modal max-w-lg">
            <button
              type="button"
              onClick={() => setHistoryModal(null)}
              className="absolute top-3 right-3 p-2 theme-muted hover:text-[var(--text)]"
              aria-label="Close application history"
            >
              <X size={20} />
            </button>
            <h2 className="qc-page-title pr-10 mb-2">Application Details</h2>
            <p className="text-sm theme-muted mb-4 break-all">
              {historyModal.name} · {historyModal.email}
              {historyModal.reapplied ? ' · Reapplied' : ''}
            </p>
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
            <RegistrationProfileDetails user={historyModal} />
            <p className="qc-stat-label mb-2">Previous decisions</p>
            {Array.isArray(historyModal.applicationHistory) &&
            historyModal.applicationHistory.length > 0 ? (
              <ul className="space-y-2 max-h-56 overflow-y-auto text-sm">
                {historyModal.applicationHistory.map((entry, idx) => (
                  <li
                    key={`${entry.attempt || idx}-${entry.decidedAt || idx}`}
                    className="rounded-lg border border-[var(--border)] px-3 py-2"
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
      )}

      {recordDetailModal && (
        <div className="qc-modal-backdrop">
          <div className="qc-modal max-w-lg">
            <button
              type="button"
              onClick={() => setRecordDetailModal(null)}
              className="absolute top-3 right-3 p-2 theme-muted hover:text-[var(--text)]"
              aria-label="Close record details"
            >
              <X size={20} />
            </button>
            <h2 className="qc-page-title pr-10 mb-2">
              {recordDetailModal.role === 'teacher' ? 'Teacher Details' : 'Student Details'}
            </h2>
            <p className="text-sm theme-muted mb-4 break-all">
              {recordDetailModal.name} · {recordDetailModal.email}
            </p>
            <RegistrationProfileDetails user={recordDetailModal} />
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

function profilePictureUrl(path) {
  if (!path) return '';
  const cleaned = String(path).replace(/^\/+/, '');
  return `${API_ORIGIN}/${cleaned}?v=${encodeURIComponent(cleaned)}`;
}

function accountStatusLabel(user) {
  const status = String(user?.approvalStatus || 'approved').toLowerCase();
  if (status === 'pending') return 'Pending';
  if (status === 'rejected') return 'Rejected';
  return 'Approved';
}

function RegistrationProfileDetails({ user }) {
  if (!user) return null;
  const isStudent = user.role === 'student';
  const isTeacher = user.role === 'teacher';
  const teaching = Array.isArray(user.teachingInformation) ? user.teachingInformation : [];
  const picture = profilePictureUrl(user.profilePicture);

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
        {isStudent ? (
          <>
            <div>
              <dt className="qc-stat-label">Registration Number</dt>
              <dd className="font-semibold">{displayOrNA(user.registrationNumber)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Campus</dt>
              <dd>{displayOrNA(user.campus)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Department</dt>
              <dd>{displayOrNA(user.department)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Degree Program</dt>
              <dd>{displayOrNA(user.degreeProgram || user.program)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Academic Session</dt>
              <dd>{displayOrNA(user.academicSession)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Batch</dt>
              <dd>{displayOrNA(user.batch)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Current Semester</dt>
              <dd>{displayOrNA(user.currentSemester)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Section</dt>
              <dd>{displayOrNA(user.section)}</dd>
            </div>
          </>
        ) : null}
        {isTeacher ? (
          <>
            <div>
              <dt className="qc-stat-label">Faculty / Employee ID</dt>
              <dd className="font-semibold">{displayOrNA(user.facultyEmployeeId)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Campus</dt>
              <dd>{displayOrNA(user.campus)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Primary Department</dt>
              <dd>{displayOrNA(user.department)}</dd>
            </div>
            <div>
              <dt className="qc-stat-label">Designation</dt>
              <dd>{displayOrNA(user.designation)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="qc-stat-label">Contact Number</dt>
              <dd>{displayOrNA(user.contactNumber)}</dd>
            </div>
          </>
        ) : null}
        <div>
          <dt className="qc-stat-label">Account Status</dt>
          <dd className="font-semibold">{accountStatusLabel(user)}</dd>
        </div>
        <div>
          <dt className="qc-stat-label">Email Verification Status</dt>
          <dd>{user.emailVerified === true ? 'Verified' : 'Unverified'}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="qc-stat-label mb-1">Profile Picture</dt>
          <dd>
            {picture ? (
              <img
                src={picture}
                alt=""
                className="w-16 h-16 rounded-qc object-cover border"
                style={{ borderColor: 'var(--border)' }}
              />
            ) : (
              <span className="theme-muted">N/A</span>
            )}
          </dd>
        </div>
      </dl>
      {isTeacher ? (
        <div className="mt-4">
          <p className="qc-stat-label mb-2">Teaching Information</p>
          <p className="text-xs theme-muted mb-2">
            Each entry is independent and may target a different department or section
            within the same campus.
          </p>
          {teaching.length > 0 ? (
            <ul className="space-y-3 max-h-72 overflow-y-auto text-sm pr-1">
              {teaching.map((entry, idx) => {
                const courseCode = entry.courseCode || entry.code || entry.course_code || "";
                return (
                <li
                  key={`${courseCode || 'course'}-${entry.department || 'dept'}-${entry.section || 'sec'}-${idx}`}
                  className="rounded-lg border border-[var(--border)] px-3 py-2.5"
                >
                  <p className="font-semibold mb-2">
                    Entry {idx + 1}
                  </p>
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
                      <dd className="font-semibold">{displayOrNA(entry.subjectName)}</dd>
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
                              ? entry.courseType.join(", ")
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
      ) : null}
    </div>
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
  onDelete,
  onViewDetails,
}) {
  const isStudent = type === 'Students';
  const hasSearch = Boolean(String(query || '').trim());
  const showPagination = total > 0 && totalPages > 1;

  return (
    <div className="space-y-4">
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
          : `${total} ${isStudent ? 'student' : 'teacher'}${total === 1 ? '' : 's'}`}
      </p>

      <DirectoryTable
        type={type}
        data={data}
        loading={loading}
        total={total}
        hasSearch={hasSearch}
        onDelete={onDelete}
        onViewDetails={onViewDetails}
      />

      {showPagination ? (
        <div className="qc-submissions-pagination !border-0 !px-0">
          <p className="qc-submissions-pagination__meta">
            Showing {range.from}–{range.to} of {range.total}
          </p>
          <div className="qc-submissions-pagination__controls">
            <button
              type="button"
              className="qc-btn qc-btn-ghost"
              disabled={page <= 1 || loading}
              onClick={() =>
                onPageChange((current) =>
                  goToPreviousSubmissionPage(current, totalPages)
                )
              }
              aria-label="Previous page"
            >
              <ChevronLeft size={14} aria-hidden="true" /> Previous
            </button>
            <span className="qc-submissions-pagination__page" aria-current="page">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              className="qc-btn qc-btn-ghost"
              disabled={page >= totalPages || loading}
              onClick={() =>
                onPageChange((current) =>
                  goToNextSubmissionPage(current, totalPages)
                )
              }
              aria-label="Next page"
            >
              Next <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DirectoryTable({ type, data, loading, total, hasSearch, onDelete, onViewDetails }) {
  const isStudent = type === 'Students';
  const colSpan = isStudent ? 9 : 8;

  return (
    <div className="qc-table-wrap">
      <table className={`qc-table ${isStudent ? 'min-w-[980px]' : 'min-w-[920px]'}`}>
        <thead>
          <tr>
            <th>Full Name</th>
            <th>{isStudent ? 'Registration Number' : 'Faculty/Employee ID'}</th>
            <th>Campus</th>
            <th>{isStudent ? 'Department' : 'Primary Department'}</th>
            <th>{isStudent ? 'Degree Program' : 'Designation'}</th>
            <th>{isStudent ? 'Batch' : 'Contact Number'}</th>
            <th>{isStudent ? 'Current Semester' : 'Teaching Subjects'}</th>
            {isStudent ? <th>Section</th> : null}
            <th className="text-center">Actions</th>
          </tr>
        </thead>
        <tbody>
          {data.length > 0 ? data.map((item) => (
            <tr key={item._id}>
              <td className="font-semibold">
                {item.name || 'N/A'}
                <div className="text-xs theme-muted font-normal break-all mt-0.5">{item.email || ''}</div>
              </td>
              <td className="theme-muted whitespace-nowrap">
                {isStudent
                  ? displayOrNA(item.registrationNumber)
                  : displayOrNA(item.facultyEmployeeId)}
              </td>
              <td className="theme-muted text-xs whitespace-nowrap">{displayOrNA(item.campus)}</td>
              <td className="theme-muted text-xs whitespace-nowrap">{displayOrNA(item.department)}</td>
              <td className="theme-muted text-xs">
                {isStudent
                  ? displayOrNA(item.degreeProgram || item.program)
                  : displayOrNA(item.designation)}
              </td>
              <td className="theme-muted text-xs whitespace-nowrap">
                {isStudent ? displayOrNA(item.batch) : displayOrNA(item.contactNumber)}
              </td>
              <td className="theme-muted text-xs">
                {isStudent
                  ? displayOrNA(item.currentSemester)
                  : (Array.isArray(item.teachingSubjects) && item.teachingSubjects.length
                      ? item.teachingSubjects.join(', ')
                      : displayOrNA(item.subject))}
              </td>
              {isStudent ? (
                <td className="theme-muted text-xs whitespace-nowrap">{displayOrNA(item.section)}</td>
              ) : null}
              <td className="text-center whitespace-nowrap">
                <div className="inline-flex items-center justify-center">
                  <OverflowMenu
                    label={`More actions for ${item.name || 'record'}`}
                    items={[
                      {
                        id: `view-${item._id}`,
                        label: 'View details',
                        onSelect: () => onViewDetails(item),
                      },
                      {
                        id: `delete-${item._id}`,
                        label: 'Delete record',
                        danger: true,
                        icon: <Trash2 size={14} />,
                        onSelect: () => onDelete(item._id),
                      },
                    ]}
                  />
                </div>
              </td>
            </tr>
          )) : (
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
      className={`qc-table-wrap qc-table-wrap--registration ${isPending ? 'is-pending' : 'is-review'}`}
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
            <tr key={item.id}>
              <td className="font-semibold">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-words">{item.name}</span>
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
              <td className="theme-muted qc-email-cell">{item.email}</td>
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
                {item.approvalStatus}
                {item.reapplicationDisabled ? (
                  <span className="block text-[10px] normal-case tracking-normal mt-0.5" style={{ color: 'var(--danger)' }}>
                    Reapply disabled
                  </span>
                ) : null}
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

function DataTable({ data, onDelete, type, onViewDetails }) {
  const isAssignment = type === 'Assignments';
  const isStudent = type === 'Students';
  const isTeacher = type === 'Teachers';
  const colSpan = isStudent ? 5 : 4;

  return (
    <div className="qc-table-wrap">
      <table className="qc-table min-w-[560px]">
        <thead>
          <tr>
            <th>{isAssignment ? 'Title' : 'Full Name'}</th>
            <th>{isStudent ? 'Reg #' : (isAssignment ? 'Teacher' : 'Subject')}</th>
            {isStudent ? <th>Campus</th> : null}
            <th>{isAssignment ? 'Due Date' : 'Dept'}</th>
            <th className="text-center">Actions</th>
          </tr>
        </thead>
        <tbody>
          {data.length > 0 ? data.map((item) => (
            <tr key={item._id}>
              <td className="font-semibold">
                {isAssignment ? item.title : item.name}
                {!isAssignment && <div className="text-xs theme-muted font-normal break-all mt-0.5">{item.email}</div>}
              </td>
              <td className="theme-muted whitespace-nowrap">
                {isStudent ? (item.registrationNumber || 'N/A') : (isAssignment ? (item.teacherName || "Admin") : (item.subject || 'Not Assigned'))}
              </td>
              {isStudent ? (
                <td className="theme-muted text-xs whitespace-nowrap">{item.campus || 'N/A'}</td>
              ) : null}
              <td className="theme-muted text-xs font-semibold uppercase tracking-wide whitespace-nowrap">
                {isAssignment ? (item.deadline ? new Date(item.deadline).toLocaleDateString() : 'N/A') : (item.department || 'N/A')}
              </td>
              <td className="text-center whitespace-nowrap">
                <div className="inline-flex items-center justify-center">
                  <OverflowMenu
                    label={`More actions for ${isAssignment ? (item.title || 'assignment') : (item.name || 'record')}`}
                    items={[
                      ...((isStudent || isTeacher) && onViewDetails
                        ? [{
                            id: `view-${item._id}`,
                            label: 'View details',
                            onSelect: () => onViewDetails(item),
                          }]
                        : []),
                      {
                        id: `delete-${item._id}`,
                        label: isAssignment ? 'Delete assignment' : 'Delete record',
                        danger: true,
                        icon: <Trash2 size={14} />,
                        onSelect: () => onDelete(item._id),
                      },
                    ]}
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

