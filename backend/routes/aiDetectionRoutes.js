const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middleware/authMiddleware");
const aiDetectionController = require("../controllers/aiDetectionController");

router.use(protect, authorize("teacher", "admin"));

router.get("/provider-status", aiDetectionController.getProviderStatus);
router.post("/checks", aiDetectionController.createChecks);
router.get("/checks", aiDetectionController.listChecks);
router.post("/checks/clear", aiDetectionController.clearHistory);
router.delete("/checks", aiDetectionController.clearHistory);
router.get("/checks/:id", aiDetectionController.getCheck);
router.post("/checks/:id/refresh", aiDetectionController.refreshCheck);
router.get("/checks/:id/report", aiDetectionController.getReport);

module.exports = router;
