const express = require("express");
const router = express.Router();
const { protect, authorize } = require("../middleware/authMiddleware");
const evaluationHistoryController = require("../controllers/evaluationHistoryController");

// Teacher-only — students must never read these records.
router.use(protect, authorize("teacher"));

router.get("/", evaluationHistoryController.listEvaluationHistory);
router.delete("/", evaluationHistoryController.clearEvaluationHistory);
router.delete("/:id", evaluationHistoryController.deleteEvaluationHistoryOne);

module.exports = router;
