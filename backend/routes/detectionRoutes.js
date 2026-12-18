const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middleware/authMiddleware");
const detectionDownloadController = require("../controllers/detectionDownloadController");

router.get(
  "/:id/report/download",
  protect,
  authorize("teacher", "admin", "student"),
  detectionDownloadController.downloadReport
);

module.exports = router;
