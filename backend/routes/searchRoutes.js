const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { searchWorkspace } = require("../controllers/searchController");
const router = express.Router();
router.get("/", protect, searchWorkspace);
module.exports = router;
