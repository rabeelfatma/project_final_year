import axios from 'axios';
import { getApiBaseUrl, getApiOrigin } from '../utils/apiBase';
import { getAuthToken } from '../utils/authToken';

const API_ORIGIN = getApiOrigin();

const adminClient = axios.create({
    baseURL: `${getApiBaseUrl()}/admin`,
});

adminClient.interceptors.request.use((config) => {
    const token = getAuthToken();
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    } else if (config.headers?.Authorization) {
        delete config.headers.Authorization;
    }
    return config;
});

const handleResponse = async (request, defaultValue = []) => {
    try {
        const response = await request;
        return response.data || defaultValue;
    } catch (error) {
        console.error("Admin Service Error:", error.response?.data || error.message);
        return defaultValue;
    }
};

function normalizeDirectoryPayload(data, aliasKey) {
    if (Array.isArray(data)) {
        return {
            users: data,
            total: data.length,
            page: 1,
            pageSize: data.length || 20,
            totalPages: 1,
            filters: {},
        };
    }
    const users = Array.isArray(data?.users)
        ? data.users
        : Array.isArray(data?.[aliasKey])
          ? data[aliasKey]
          : [];
    const total = Number(data?.total ?? users.length) || 0;
    const pageSize = Number(data?.pageSize ?? 8) || 8;
    const totalPages =
      data?.totalPages != null
        ? Number(data.totalPages) || 0
        : total === 0
          ? 0
          : Math.ceil(total / pageSize);
    return {
        users,
        total,
        page: Number(data?.page ?? 1) || 1,
        pageSize,
        totalPages,
        filters: data?.filters && typeof data.filters === 'object' ? data.filters : {},
    };
}

const emptyDirectory = {
    users: [],
    total: 0,
    page: 1,
    pageSize: 8,
    totalPages: 0,
    filters: {},
};

const adminService = {
    getSystemInsights: async () => {
        const defaultStats = {
            totalUsers: 0,
            totalTeachers: 0,
            totalStudents: 0,
            totalAssignments: 0,
            chartData: [],
            pieData: [],
        };

        return handleResponse(adminClient.get('/insights'), defaultStats);
    },

    getDepartmentDistribution: async (campus = 'all') => {
        const response = await adminClient.get('/insights/department-distribution', {
            params: { campus: campus || 'all' },
        });
        return response.data;
    },

    addUser: async (data) => {
        const response = await adminClient.post('/users', data);
        return response.data;
    },

    updateUser: async (id, data) => {
        const response = await adminClient.put(`/users/${id}`, data);
        return response.data;
    },

    deleteUser: async (id) => {
        const response = await adminClient.delete(`/users/${id}`);
        return response.data;
    },

    deleteAssignment: async (id) => {
        const response = await adminClient.delete(`/assignments/${id}`);
        return response.data;
    },

    /** Admin-dashboard-only bulk hide (non-destructive for Teacher/Student). */
    hideAssignmentsBulk: async ({ ids, scope } = {}) => {
        const response = await adminClient.post('/assignments/hide-bulk', {
            ids: Array.isArray(ids) ? ids : [],
            scope: scope || undefined,
        });
        return response.data;
    },

    getAllStudents: async (params = {}) => {
        try {
            const response = await adminClient.get('/students', { params });
            return normalizeDirectoryPayload(response.data, 'students');
        } catch (error) {
            console.error("Admin Service Error:", error.response?.data || error.message);
            return { ...emptyDirectory };
        }
    },

    getAllTeachers: async (params = {}) => {
        try {
            const response = await adminClient.get('/teachers', { params });
            return normalizeDirectoryPayload(response.data, 'teachers');
        } catch (error) {
            console.error("Admin Service Error:", error.response?.data || error.message);
            return { ...emptyDirectory };
        }
    },

    getAllAssignments: async () => {
        return handleResponse(adminClient.get('/assignments'), []);
    },

    /** Protected assignment file URLs (Admin authorized in fileController). */
    previewAssignment: (id) => `${API_ORIGIN}/api/files/assignment/${id}/preview`,
    downloadAssignment: (id) => `${API_ORIGIN}/api/files/assignment/${id}`,

    /** @deprecated Use getAllStudents */
    getRecentUsers: async (params = {}) => {
        const payload = await adminService.getAllStudents(params);
        return payload.users;
    },

    getRegistrationRequests: async (status = 'pending') => {
        const response = await adminClient.get('/registration-requests', {
            params: { status },
        });
        return (
          response.data || {
            requests: [],
            pendingCount: 0,
            readyForApprovalCount: 0,
            awaitingVerificationCount: 0,
            totalPendingCount: 0,
          }
        );
    },

    getRegistrationRequest: async (id) => {
        const response = await adminClient.get(`/registration-requests/${id}`);
        return response.data || null;
    },

    approveRegistrationRequest: async (id) => {
        const response = await adminClient.post(`/registration-requests/${id}/approve`);
        return response.data;
    },

    rejectRegistrationRequest: async (id, payload = {}) => {
        const response = await adminClient.post(
            `/registration-requests/${id}/reject`,
            payload
        );
        return response.data;
    },
};

export default adminService;
