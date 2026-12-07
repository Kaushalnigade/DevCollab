const express = require("express");
const {
    createProject,
    getProjects,
    getProjectsByTeam,
    getProjectById,
    getProjectTeams,
    updateProjectTeams,
    addProjectTeam,
    removeProjectTeam,
    updateProject,
    deleteProject,
} = require("../controllers/projectController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/", protect, createProject);
router.get("/", protect, getProjects);
router.get("/team/:teamId", protect, getProjectsByTeam);
router.get("/:projectId/teams", protect, getProjectTeams);
router.put("/:projectId/teams", protect, updateProjectTeams);
router.post("/:projectId/teams/:teamId", protect, addProjectTeam);
router.delete("/:projectId/teams/:teamId", protect, removeProjectTeam);
router.get("/:id", protect, getProjectById);
router.patch("/:id", protect, updateProject);
router.delete("/:id", protect, deleteProject);

module.exports = router;
