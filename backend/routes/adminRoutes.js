const express = require('express');
const router = express.Router();
const adminCtrl = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');
router.use(protect, authorize('admin'));

// Dashboard Routes
router.get('/insights', adminCtrl.getSystemInsights);
router.get('/insights/department-distribution', adminCtrl.getDepartmentDistribution);

// List Routes (Matched with controller names)
router.get('/users/recent', adminCtrl.getRecentUsers);
router.get('/students', adminCtrl.getAllStudents);
router.get('/teachers', adminCtrl.getAllTeachers);
router.get('/assignments', adminCtrl.getAllAssignments);
router.post('/assignments/hide-bulk', adminCtrl.hideAssignmentsBulk);

// CRUD Routes
router.post('/users', adminCtrl.addUser);
router.put('/users/:id', adminCtrl.updateUser);
router.delete('/users/:id', adminCtrl.deleteUser);
// Soft-hides from Admin dashboard only — does not delete Teacher/Student records.
router.delete('/assignments/:id', adminCtrl.deleteAssignment);

// QC-17A public registration approval
router.get('/registration-requests', adminCtrl.listRegistrationRequests);
router.get('/registration-requests/:id', adminCtrl.getRegistrationRequest);
router.post('/registration-requests/:id/approve', adminCtrl.approveRegistrationRequest);
router.post('/registration-requests/:id/reject', adminCtrl.rejectRegistrationRequest);

module.exports = router;