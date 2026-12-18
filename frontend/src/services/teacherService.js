import api from '../utils/api';

import { getApiOrigin } from '../utils/apiBase';
const API_ORIGIN = getApiOrigin();

const teacherService = {
  // 1. Dashboard Stats
  getOverviewStats: async () => {
    try {
      const response = await api.get('/teacher/overview-stats');
      return response.data;
    } catch (error) {
      console.error("Error fetching overview stats:", error.response?.data || error.message);
      throw error;
    }
  },

  // 2. Fetch Assignments
  getMyAssignments: async () => {
    try {
      const response = await api.get('/teacher/my-assignments');
      return response.data;
    } catch (error) {
      console.error("Error fetching assignments:", error.response?.data || error.message);
      throw error;
    }
  },

  // Validate start/deadline on the server before a slow durable upload.
  createScheduleIntent: async ({ startDate, deadline }) => {
    const response = await api.post('/teacher/assignments/schedule-intent', {
      startDate,
      deadline,
    });
    return response.data;
  },

  // 3. Create Assignment (File Upload)
  createAssignment: async (formData) => {
    try {
      if (!formData) throw new Error("FormData is missing");

      const response = await api.post('/teacher/assignments', formData);
      return response.data;

    } catch (error) {
      console.error("Error creating assignment:", error.response?.data || error.message);
      throw error;
    }
  },

  // 4. Fetch Submissions
  getRecentSubmissions: async () => {
    try {
      const response = await api.get('/teacher/recent-submissions');
      return response.data;
    } catch (error) {
      console.error("Error fetching submissions:", error.response?.data || error.message);
      throw error;
    }
  },

  // 5. Fetch Students
  getStudents: async () => {
    try {
      const response = await api.get('/teacher/students');
      return response.data;
    } catch (error) {
      console.error("Error fetching students:", error.response?.data || error.message);
      throw error;
    }
  },

  // 6. Update Assignment
  updateAssignment: async (id, formData) => {
    try {
      if (!id) throw new Error("Assignment ID missing");

      const response = await api.put(
        `/teacher/assignments/${id}`,
        formData
      );
      return response.data;

    } catch (error) {
      console.error("Error updating assignment:", error.response?.data || error.message);
      throw error;
    }
  },

  // 7. Delete Assignment
  deleteAssignment: async (id) => {
    try {
      if (!id) throw new Error("Assignment ID missing");

      const response = await api.delete(`/teacher/assignments/${id}`);
      return response.data;

    } catch (error) {
      console.error("Error deleting assignment:", error.response?.data || error.message);
      throw error;
    }
  },

  // 8. Download files using authenticated browser request
  downloadAssignment: (id) => `${API_ORIGIN}/api/files/assignment/${id}`,
  downloadSubmission: (id) => `${API_ORIGIN}/api/files/submission/${id}`,
  previewAssignment: (id) => `${API_ORIGIN}/api/files/assignment/${id}/preview`,
  previewSubmission: (id) => `${API_ORIGIN}/api/files/submission/${id}/preview`,

  // 9. Update Status
  updateAssignmentStatus: async (id, statusData) => {
    try {
      const response = await api.patch(
        `/teacher/assignments/${id}/status`,
        statusData
      );
      return response.data;

    } catch (error) {
      console.error("Error updating status:", error.response?.data || error.message);
      throw error;
    }
  },

  // 🔥 NEW: Update Final Grade (Manual Marks & Feedback Save)
  // Yeh function aapke "Save & Publish" button ke liye zaroori hai
  updateFinalGrade: async (id, data) => {
    try {
      // Backend route: /api/assignments/evaluate/:id
      const response = await api.put(`/teacher/evaluate/${id}`, data);
      return response.data;
    } catch (error) {
      console.error("Error saving final grade:", error.response?.data || error.message);
      throw error;
    }
  },

  // 🔥 AI BULK EVALUATION (FIXED & CLEAN)
  evaluateWithAiBulk: async (data) => {
    try {
      if (!data?.submissionIds?.length) {
        throw new Error("No submission IDs provided");
      }

      const formData = new FormData();
      data.submissionIds.forEach((id) => formData.append('submissionIds', id));
      formData.append('teacherInstructions', data.teacherInstructions || '');
      formData.append('includeQuestionAssignmentIds', (data.includeQuestionAssignmentIds || []).join(','));
      (data.referenceFiles || []).slice(0, 20).forEach((file) => formData.append('references', file));
      const response = await api.post('/teacher/evaluate-ai', formData);
      return response.data;

    } catch (error) {
      console.error("Bulk Evaluation Error:", error.response?.data || error.message);
      throw error;
    }
  },

  // 🔥 PUBLISH RESULTS — scope: 'ai' | 'full' (default full)
  // Optional aiReportShared / plagiarismReportShared (default true when omitted).
  publishBulkResults: async (data) => {
    try {
      if (!data?.submissionIds?.length) throw new Error("No submission IDs provided");
      const scope = data.scope === 'ai' ? 'ai' : 'full';
      const payload = {
        submissionIds: data.submissionIds,
        scope,
      };
      if (typeof data.aiReportShared === 'boolean') {
        payload.aiReportShared = data.aiReportShared;
      }
      if (typeof data.plagiarismReportShared === 'boolean') {
        payload.plagiarismReportShared = data.plagiarismReportShared;
      }
      const response = await api.post('/teacher/publish-results', payload);
      return response.data;
    } catch (error) {
      console.error("Publish Error:", error.response?.data || error.message);
      throw error;
    }
  },

  /** Update AI / plagiarism report share flags on a published submission. */
  updateReportShareFlags: async (submissionId, flags) => {
    const response = await api.patch(`/teacher/submissions/${submissionId}/report-share`, {
      aiReportShared: flags?.aiReportShared,
      plagiarismReportShared: flags?.plagiarismReportShared,
    });
    return response.data;
  },

  getSubmissionContent: async (id) => {
    const response = await api.get(`/teacher/submissions/${id}/content`);
    return response.data;
  },

  deleteAssignmentsBulk: async (ids) => {
    const response = await api.post('/teacher/assignments/bulk-delete', { ids });
    return response.data;
  },

  /** Archive selected owned assignments (ownership validated server-side). */
  archiveAssignmentsBulk: async (ids) => {
    const response = await api.post('/teacher/assignments/bulk-archive', { ids });
    return response.data;
  },

  /** Archive every non-archived assignment owned by the logged-in teacher. */
  archiveAllAssignments: async () => {
    const response = await api.post('/teacher/assignments/bulk-archive', { scope: 'all' });
    return response.data;
  },

  /** Unarchive selected owned assignments (status → active; dates unchanged). */
  unarchiveAssignmentsBulk: async (ids) => {
    const response = await api.post('/teacher/assignments/bulk-unarchive', { ids });
    return response.data;
  },

  /** Unarchive every archived assignment owned by the logged-in teacher. */
  unarchiveAllAssignments: async () => {
    const response = await api.post('/teacher/assignments/bulk-unarchive', { scope: 'all' });
    return response.data;
  },
  resetSubmissionGradesBulk: async (ids) => {
    if (!Array.isArray(ids) || !ids.length) throw new Error('Select at least one submission');
    const response = await api.post('/teacher/submissions/bulk-reset-grades', { ids });
    return response.data;
  },
  resetSubmissionGrade: async (id) => {
    if (!id) throw new Error('Submission ID missing');
    const response = await api.patch(`/teacher/submissions/${id}/reset-grade`);
    return response.data;
  },
  deleteSubmission: async (id) => {
    const response = await api.delete(`/teacher/submissions/${id}`);
    return response.data;
  },
  deleteSubmissionsBulk: async (ids) => {
    const response = await api.post('/teacher/submissions/bulk-delete', { ids });
    return response.data;
  },

  // Provider-agnostic plagiarism / similarity (server provider; no local Jaccard scores).
  getPlagiarismProviderStatus: async () => {
    const response = await api.get('/plagiarism/provider-status');
    return response.data;
  },
  listSimilarityChecks: async (params = {}) => {
    const response = await api.get('/plagiarism/checks', { params });
    return response.data;
  },
  clearSimilarityHistory: async () => {
    // POST /checks/clear avoids DELETE-collection 404s on some hosts/proxies.
    try {
      const response = await api.post('/plagiarism/checks/clear');
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        const err = new Error(
          error.response.data.message ||
            'Unable to clear plagiarism check history.'
        );
        err.response = error.response;
        err.code = error.response.data.code;
        throw err;
      }
      throw error;
    }
  },
  createSimilarityChecks: async ({
    submissionIds,
    mode,
    assignmentId,
    checkKind,
    runId,
  }) => {
    try {
      const response = await api.post('/plagiarism/checks', {
        submissionIds,
        mode,
        assignmentId,
        checkKind,
        runId,
      });
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },
  getSimilarityCheck: async (id) => {
    const response = await api.get(`/plagiarism/checks/${id}`);
    return response.data;
  },
  refreshSimilarityCheck: async (id) => {
    try {
      const response = await api.post(`/plagiarism/checks/${id}/refresh`);
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },
  getSimilarityReport: async (id) => {
    try {
      const response = await api.get(`/plagiarism/checks/${id}/report`);
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },

  // Provider-agnostic AI detection (server provider; never invents AI %).
  getAiDetectionProviderStatus: async () => {
    const response = await api.get('/ai-detection/provider-status');
    return response.data;
  },
  listAiDetectionChecks: async (params = {}) => {
    const response = await api.get('/ai-detection/checks', { params });
    return response.data;
  },
  clearAiDetectionHistory: async () => {
    try {
      const response = await api.post('/ai-detection/checks/clear');
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        const err = new Error(
          error.response.data.message ||
            'Unable to clear AI detection check history.'
        );
        err.response = error.response;
        err.code = error.response.data.code;
        throw err;
      }
      throw error;
    }
  },
  createAiDetectionChecks: async ({ submissionIds, assignmentId, checkKind, runId }) => {
    try {
      const response = await api.post('/ai-detection/checks', {
        submissionIds,
        assignmentId,
        checkKind,
        runId,
      });
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },
  refreshAiDetectionCheck: async (id) => {
    try {
      const response = await api.post(`/ai-detection/checks/${id}/refresh`);
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },
  getAiDetectionReport: async (id) => {
    try {
      const response = await api.get(`/ai-detection/checks/${id}/report`);
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },

  /** Teacher-owned proxy of genuine Sapling-hosted AI report HTML (never invents URLs). */
  getAiDetectionOriginalReportHtml: async (id) => {
    try {
      const response = await api.get(
        `/ai-detection/checks/${id}/original-report`
      );
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },

  /** Teacher-owned proxy of genuine Sapling-hosted plagiarism report HTML (never invents URLs). */
  getPlagiarismOriginalReportHtml: async (id) => {
    try {
      const response = await api.get(
        `/plagiarism/checks/${id}/original-report`
      );
      return { ...response.data, httpStatus: response.status };
    } catch (error) {
      if (error.response?.data) {
        return {
          ...error.response.data,
          httpStatus: error.response.status,
          thrown: true,
        };
      }
      throw error;
    }
  },

  // Gemini AI evaluation history (existing Submission records — does not re-run Gemini).
  getEvaluationHistory: async (params = {}) => {
    const response = await api.get('/teacher/evaluation-history', { params });
    return response.data;
  },

  /** Dedicated Evaluation History collection (AI Evaluate runs from Submissions). */
  listEvaluationHistoryRecords: async (params = {}) => {
    const response = await api.get('/evaluation-history', { params });
    return response.data;
  },

  deleteEvaluationHistoryRecord: async (id) => {
    const response = await api.delete(`/evaluation-history/${id}`);
    return response.data;
  },

  clearEvaluationHistoryRecords: async () => {
    const response = await api.delete('/evaluation-history');
    return response.data;
  },

  /** Send AI / plagiarism / both detection reports to owned students (sets share flags). */
  sendDetectionReports: async ({ reportType, items, submissionIds } = {}) => {
    const response = await api.post('/teacher/detection/notify-students', {
      reportType,
      items,
      submissionIds,
    });
    return response.data;
  },

  /** Delete one Detection History row (AI and/or plagiarism check). Does not delete submissions. */
  deleteDetectionHistoryRecord: async ({
    aiDetectionCheckId,
    plagiarismCheckId,
    submissionId,
  } = {}) => {
    const response = await api.delete('/teacher/detection/history', {
      data: { aiDetectionCheckId, plagiarismCheckId, submissionId },
    });
    return response.data;
  },
};

// 🔥 SINGLE AI EVALUATION
export const evaluateWithAI = async (text, instructions = "") => {
  try {
    if (!text) throw new Error("No text provided for evaluation");

    const response = await api.post('/teacher/evaluate-ai', {
      text,
      teacherInstructions: instructions
    });

    return response.data;

  } catch (error) {
    console.error("Single Evaluation Error:", error.response?.data || error.message);
    throw error;
  }
};

export default teacherService;