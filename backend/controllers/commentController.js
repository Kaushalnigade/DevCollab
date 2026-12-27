const { isObjectIdOrHexString } = require("mongoose");
const Comment = require("../models/Comment");
const Review = require("../models/Review");
const ReviewActivity = require("../models/ReviewActivity");
const Project = require("../models/Project");
const { isProjectMember } = require("../utils/projectAccess");
const { emitToReview } = require("../utils/socket");
const { notifyProjectMembers } = require("../utils/notifications");

const validContent = (content) => {
    if (typeof content !== "string") return false;
    const length = content.trim().length;
    return length >= 1 && length <= 5000;
};
const invalidContent = { message: "Comment content must contain 1 to 5000 characters." };

const createComment = async (req, res) => {
    try {
        const { content, reviewId } = req.body || {};
        if (!validContent(content)) return res.status(400).json(invalidContent);
        if (!isObjectIdOrHexString(reviewId))
            return res.status(400).json({ message: "Invalid review ID" });

        const review = await Review.findById(reviewId);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        const project = await Project.findById(review.project);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const comment = await Comment.create({
            content,
            review: reviewId,
            createdBy: req.user._id,
        });

        await ReviewActivity.create({
            review: reviewId,
            performedBy: req.user._id,
            action: "Comment Added",
        });

        const populatedComment = await Comment.findById(comment._id).populate(
            "createdBy",
            "name email"
        );

        await emitToReview(reviewId, "newComment", populatedComment);
        void notifyProjectMembers({
            projectId: project._id,
            sender: req.user._id,
            type: "comment",
            message: `${req.user.name} commented on ${review.title}`,
            link: `/reviews/${review._id}#comment-${comment._id}`,
        }).catch((error) => console.error("Comment notification failed:", error.message));

        res.status(201).json(comment);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const getCommentsByReview = async (req, res) => {
    try {
        const { reviewId } = req.params;
        if (!isObjectIdOrHexString(reviewId))
            return res.status(400).json({ message: "Invalid review ID" });

        const review = await Review.findById(reviewId);

        if (!review) {
            return res.status(404).json({
                message: "Review not found",
            });
        }

        const project = await Project.findById(review.project);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        const comments = await Comment.find({
            review: reviewId,
        })
            .populate("createdBy", "name email")
            .sort({ createdAt: 1 });

        res.status(200).json(comments);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const updateComment = async (req, res) => {
    try {
        const { content } = req.body || {};
        if (!validContent(content)) return res.status(400).json(invalidContent);
        if (!isObjectIdOrHexString(req.params.id))
            return res.status(400).json({ message: "Invalid comment ID" });

        const comment = await Comment.findById(req.params.id);

        if (!comment) {
            return res.status(404).json({
                message: "Comment not found",
            });
        }

        const review = await Review.findById(comment.review);
        if (!review) return res.status(404).json({ message: "Review not found" });
        const project = await Project.findById(review.project);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        // Only the comment author can edit it.
        if (comment.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "You can only edit your own comments",
            });
        }

        comment.content = content.trim();
        await comment.save();

        const updatedComment = await Comment.findById(comment._id).populate(
            "createdBy",
            "name email"
        );

        res.status(200).json(updatedComment);
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

const deleteComment = async (req, res) => {
    try {
        if (!isObjectIdOrHexString(req.params.id))
            return res.status(400).json({ message: "Invalid comment ID" });
        const comment = await Comment.findById(req.params.id);

        if (!comment) {
            return res.status(404).json({
                message: "Comment not found",
            });
        }

        const review = await Review.findById(comment.review);
        if (!review) return res.status(404).json({ message: "Review not found" });
        const project = await Project.findById(review.project);
        if (!project) return res.status(404).json({ message: "Project not found" });
        if (!(await isProjectMember(project, req.user._id))) {
            return res.status(403).json({ message: "You are not a member of this project" });
        }

        // Only the comment author can delete it.
        if (comment.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "You can only delete your own comments",
            });
        }

        await Comment.findByIdAndDelete(comment._id);

        res.status(200).json({
            message: "Comment deleted successfully",
        });
    } catch (error) {
        res.status(500).json({
            message: error.message,
        });
    }
};

module.exports = {
    createComment,
    getCommentsByReview,
    updateComment,
    deleteComment,
};
