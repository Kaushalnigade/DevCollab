const mongoose = require("mongoose");
const { emitToReview } = require("../utils/socket");

const Comment = require("../models/Comment");
const AIReviewHistory = require("../models/AIReviewHistory");
const Notification = require("../models/Notification");

const Project = require("../models/Project");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const { isProjectMember } = require("../utils/projectAccess");
const { resolveProjectTeamId } = require("../utils/projectTeams");
const { notifyProjectMembers } = require("../utils/notifications");

const createReview = async (req, res) => {
    try {
        const { title, description, projectId, teamId, clientRequestId } = req.body;

        if (!mongoose.Types.ObjectId.isValid(projectId)) {
            return res.status(400).json({ message: "Invalid project ID" });
        }
        const project = await Project.findById(projectId);

        if (!project) {
            return res.status(404).json({
                message: "Project not found",
            });
        }

        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        if (clientRequestId !== undefined) {
            if (typeof clientRequestId !== "string" || clientRequestId.length > 200)
                return res.status(400).json({ message: "Invalid request key" });
            const existingReview = await Review.findOne({ clientRequestId });
            if (existingReview) {
                if (
                    existingReview.project.toString() !== projectId ||
                    existingReview.createdBy.toString() !== req.user._id.toString()
                )
                    return res
                        .status(409)
                        .json({ message: "This review request key was already used" });
                await existingReview.populate("team", "name");
                return res.status(200).json(existingReview);
            }
        }

        const teamSelection = resolveProjectTeamId(project, teamId);
        if (teamSelection.error) return res.status(400).json({ message: teamSelection.error });

        const review = await Review.create({
            title,
            description,
            project: projectId,
            team: teamSelection.teamId,
            createdBy: req.user._id,
            clientRequestId: clientRequestId || undefined,
        });

        await ReviewActivity.create({
            review: review._id,
            performedBy: req.user._id,
            action: "Review Created",
        });

        await review.populate("team", "name");
        void notifyProjectMembers({
            projectId: project._id,
            sender: req.user._id,
            type: "review",
            message: `${req.user.name} created a review: ${review.title}`,
            link: `/reviews/${review._id}`,
        }).catch((error) => console.error("Review notification failed:", error.message));
        res.status(201).json(review);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const getReviews = async (req, res) => {
    try {
        const { projectId } = req.params;

        const project = await Project.findById(projectId);

        if (!project) {
            return res.status(404).json({
                message: "Project not found",
            });
        }

        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const reviews = await Review.find({
            project: projectId,
        })
            .populate("createdBy", "name email")
            .populate("team", "name")
            .sort({ createdAt: -1 });

        res.status(200).json(reviews);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const getReviewById = async (req, res) => {
    try {
        const review = await Review.findById(req.params.id)
            .populate("createdBy", "name email")
            .populate({
                path: "project",
                select: "name description createdBy",
                populate: { path: "createdBy", select: "name email" },
            })
            .populate("team", "name");

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        const project = await Project.findById(review.project._id);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const comments = await Comment.find({
            review: review._id,
        })
            .populate("createdBy", "name email")
            .sort({ createdAt: 1 });

        const history = await AIReviewHistory.find({
            review: review._id,
        })
            .populate("file", "fileName originalName fileType")
            .populate("reviewedBy", "name email")
            .sort({ createdAt: -1 });

        const activities = await ReviewActivity.find({
            review: review._id,
        })
            .populate("performedBy", "name email")
            .sort({ createdAt: -1 });

        res.status(200).json({
            review,
            comments,
            history,
            activities,
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const updateReviewStatus = async (req, res) => {
    try {
        const { status } = req.body;

        const review = await Review.findById(req.params.id);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        if (!["Open", "Approved", "Changes Requested"].includes(status)) {
            return res.status(400).json({
                message: "Invalid status",
            });
        }

        const project = await Project.findById(review.project);

        if (!project) {
            return res.status(404).json({
                message: "Project not found",
            });
        }

        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const oldStatus = review.status;

        review.status = status;

        await review.save();
        await ReviewActivity.create({
            review: review._id,
            performedBy: req.user._id,
            action: "Status Changed",
            oldStatus: oldStatus,
            newStatus: status,
        });

        const populatedReview = await Review.findById(review._id)
            .populate("createdBy", "name email")
            .populate("project", "name description")
            .populate("team", "name");

        await emitToReview(review._id, "reviewStatusUpdated", populatedReview);
        void notifyProjectMembers({
            projectId: project._id,
            sender: req.user._id,
            type: "review_status",
            message: `${req.user.name} changed ${review.title} to ${status}`,
            link: `/reviews/${review._id}`,
        }).catch((error) => console.error("Status notification failed:", error.message));

        res.status(200).json(populatedReview);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const deleteReview = async (req, res) => {
    try {
        const review = await Review.findById(req.params.id);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        const project = await Project.findById(review.project);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (project.createdBy?.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: "Only the project creator can delete reviews" });
        }

        await Promise.all([
            Comment.deleteMany({ review: review._id }),
            AIReviewHistory.deleteMany({ review: review._id }),
            ReviewActivity.deleteMany({ review: review._id }),
            Notification.deleteMany({ link: { $regex: `^/reviews/${review._id}(?:$|[?#/])` } }),
        ]);
        await Review.findByIdAndDelete(req.params.id);

        res.status(200).json({ message: "Review deleted successfully" });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

module.exports = {
    createReview,
    getReviews,
    getReviewById,
    updateReviewStatus,
    deleteReview,
};
