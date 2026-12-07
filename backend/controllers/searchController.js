const Team = require("../models/Team");
const Project = require("../models/Project");
const Review = require("../models/Review");
const File = require("../models/File");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const searchWorkspace = async (req, res) => {
    try {
        const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
        if (query.length < 2) return res.status(200).json([]);
        const pattern = new RegExp(escapeRegex(query), "i");
        const teams = await Team.find({
            $or: [{ createdBy: req.user._id }, { members: req.user._id }],
        })
            .select("name createdBy members")
            .populate("createdBy", "name email")
            .populate("members", "name email")
            .limit(100);
        const teamIds = teams.map((team) => team._id);
        const projects = await Project.find({
            $or: [{ teams: { $in: teamIds } }, { team: { $in: teamIds } }],
        })
            .select("name description team teams")
            .populate("team", "name")
            .sort({ updatedAt: -1 })
            .limit(200);
        const projectIds = projects.map((project) => project._id);
        const [reviews, files] = await Promise.all([
            Review.find({
                project: { $in: projectIds },
                $or: [{ title: pattern }, { description: pattern }],
            })
                .select("title description status project")
                .populate("project", "name")
                .sort({ updatedAt: -1 })
                .limit(8),
            File.find({
                project: { $in: projectIds },
                $or: [{ originalName: pattern }, { fileName: pattern }],
            })
                .select("originalName fileName project")
                .populate("project", "name")
                .sort({ createdAt: -1 })
                .limit(8),
        ]);
        const teamMatches = teams.filter((team) => pattern.test(team.name));
        const projectMatches = projects.filter(
            (project) => pattern.test(project.name) || pattern.test(project.description || "")
        );
        const visiblePeople = new Map();
        teams.forEach((team) =>
            [...team.members, ...(team.createdBy ? [team.createdBy] : [])].forEach((person) => {
                if (person && (pattern.test(person.name || "") || pattern.test(person.email || "")))
                    visiblePeople.set(person._id.toString(), { person, team });
            })
        );

        const results = [
            ...teamMatches.map((team) => ({
                kind: "Team",
                title: team.name,
                subtitle: "Team workspace",
                path: `/teams/${team._id}`,
            })),
            ...[...visiblePeople.values()].map(({ person, team }) => ({
                kind: "Person",
                title: person.name || person.email,
                subtitle: `${person.email || "Team member"} · ${team.name}`,
                path: `/teams/${team._id}`,
            })),
            ...projectMatches.map((project) => ({
                kind: "Project",
                title: project.name,
                subtitle: `Project · ${project.team?.name || "Workspace"}`,
                path: `/projects/${project._id}`,
            })),
            ...reviews.map((review) => ({
                kind: "Review",
                title: review.title || "Untitled review",
                subtitle: `${review.project?.name || "Project"} · ${review.status || "Open"}`,
                path: `/reviews/${review._id}`,
            })),
            ...files.map((file) => ({
                kind: "File",
                title: file.originalName || file.fileName,
                subtitle: `Source file · ${file.project?.name || "Project"}`,
                path: `/projects/${file.project?._id}`,
            })),
        ];
        return res.status(200).json(results.slice(0, 20));
    } catch (error) {
        return res.status(500).json({ message: "Workspace search failed" });
    }
};

module.exports = { searchWorkspace };
