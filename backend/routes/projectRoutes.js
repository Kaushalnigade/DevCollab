const express = require("express");

const {
    createProject,
    getProjects,
    getProjectById,
} = require("../controllers/projectController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", protect, getProjects);

router.get("/:id", protect, getProjectById);

router.post("/", protect, createProject);

module.exports = router;    