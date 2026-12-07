const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const AIReviewHistory = require("../models/AIReviewHistory");
const Invitation = require("../models/Invitation");
const Review = require("../models/Review");
const Comment = require("../models/Comment");
const { getIO } = require("../utils/socket");
const { userRoom } = require("../utils/socketRooms");

const emitNotificationState = async (userId, event) => {
    const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });
    getIO()
        .to(userRoom(userId))
        .emit("notificationStateChanged", { ...event, unreadCount });
    return unreadCount;
};

const backfillLegacyTargets = async (notifications, recipientId) => {
    const pendingUpdates = [];
    const idOf = (value) => String(value?._id || value || "");
    const missingAi = notifications.filter(
        (item) =>
            (!item.link || item.link === "/reviews") &&
            item.type === "ai_review" &&
            item.message?.startsWith("AI review completed for ") &&
            item.sender
    );

    const legacyReviewItems = notifications.filter(
        (item) =>
            (!item.link || item.link === "/reviews") &&
            ["review", "review_status", "comment"].includes(item.type)
    );
    for (const notification of legacyReviewItems) {
        if (!notification.sender || !notification.createdAt) continue;
        const toleranceMs = 10 * 60 * 1000;
        const timestamp = new Date(notification.createdAt).getTime();
        const range = {
            $gte: new Date(timestamp - toleranceMs),
            $lte: new Date(timestamp + toleranceMs),
        };
        let link = "";

        if (notification.type === "comment") {
            const title = notification.message?.match(/ commented on (.+)$/i)?.[1]?.trim();
            if (!title) continue;
            const comments = await Comment.find({
                createdBy: notification.sender._id || notification.sender,
                createdAt: range,
            })
                .select("review createdAt")
                .populate("review", "title")
                .limit(20)
                .lean();
            const matches = comments.filter((comment) => comment.review?.title === title);
            if (matches.length === 1)
                link = `/reviews/${matches[0].review._id}#comment-${matches[0]._id}`;
        } else if (notification.type === "review") {
            const title = notification.message?.match(/ created a review: (.+)$/i)?.[1]?.trim();
            if (!title) continue;
            const matches = await Review.find({
                createdBy: notification.sender._id || notification.sender,
                title,
                createdAt: range,
            })
                .select("_id")
                .limit(2)
                .lean();
            if (matches.length === 1) link = `/reviews/${matches[0]._id}`;
        } else {
            const senderName = notification.sender?.name;
            if (!senderName || !notification.message?.startsWith(`${senderName} changed `))
                continue;
            const details = notification.message?.match(/ changed (.+) to (.+)$/i);
            const title = details?.[1]?.trim();
            const status = details?.[2]?.trim();
            if (!title || !status) continue;
            const matches = await Review.find({ updatedAt: range, title, status })
                .select("_id")
                .limit(2)
                .lean();
            if (matches.length === 1) link = `/reviews/${matches[0]._id}`;
        }

        if (link) {
            notification.link = link;
            pendingUpdates.push({ notification, link });
        }
    }

    if (missingAi.length) {
        const toleranceMs = 10 * 60 * 1000;
        const windows = missingAi
            .filter((item) => item.createdAt)
            .map((item) => {
                const timestamp = new Date(item.createdAt).getTime();
                return {
                    createdAt: {
                        $gte: new Date(timestamp - toleranceMs),
                        $lte: new Date(timestamp + toleranceMs),
                    },
                };
            });
        if (windows.length) {
            const histories = await AIReviewHistory.find({
                reviewedBy: { $in: [...new Set(missingAi.map((item) => idOf(item.sender)))] },
                $or: windows,
            })
                .select("review file reviewedBy createdAt")
                .populate("file", "originalName")
                .limit(500)
                .lean();

            for (const notification of missingAi) {
                const fileName = notification.message
                    .slice("AI review completed for ".length)
                    .trim();
                const notificationTime = new Date(notification.createdAt).getTime();
                const matches = histories
                    .filter(
                        (history) =>
                            idOf(history.reviewedBy) === idOf(notification.sender) &&
                            history.file?.originalName === fileName
                    )
                    .map((history) => ({
                        history,
                        distance: Math.abs(
                            new Date(history.createdAt).getTime() - notificationTime
                        ),
                    }))
                    .filter(({ distance }) => distance <= toleranceMs)
                    .sort((a, b) => a.distance - b.distance);
                const closestMatchIsUnique =
                    matches.length === 1 || matches[0]?.distance < matches[1]?.distance;
                const match = closestMatchIsUnique ? matches[0]?.history : null;
                if (!match?.review || !match?.file?._id) continue;

                notification.link = `/reviews/${match.review}#file-${match.file._id}`;
                pendingUpdates.push({ notification, link: notification.link });
            }
        }
    }

    const legacyInvitations = notifications.filter(
        (item) =>
            item.type === "invitation" &&
            (!item.link ||
                item.link === "/invitations" ||
                item.link === "/teams" ||
                item.link.startsWith("/teams/"))
    );
    for (const notification of legacyInvitations) {
        const invitedMatch = notification.message?.match(/^You were invited to join (.+)$/i);
        const responseMatch = notification.message?.match(
            /^(?:.+) accepted the invitation to (.+)$|^(?:.+) declined your invitation to (.+)$/i
        );
        const teamName = (
            invitedMatch?.[1] ||
            responseMatch?.[1] ||
            responseMatch?.[2] ||
            ""
        ).trim();
        if (!teamName || !notification.createdAt) continue;

        const isIncomingInvite = Boolean(invitedMatch);
        const inviter = isIncomingInvite ? idOf(notification.sender) : idOf(notification.recipient);
        const receiver = isIncomingInvite
            ? idOf(notification.recipient)
            : idOf(notification.sender);
        const timeField = isIncomingInvite ? "createdAt" : "updatedAt";
        const timestamp = new Date(notification.createdAt).getTime();
        const toleranceMs = 10 * 60 * 1000;
        const invitations = await Invitation.find({
            sender: inviter,
            receiver,
            [timeField]: {
                $gte: new Date(timestamp - toleranceMs),
                $lte: new Date(timestamp + toleranceMs),
            },
        })
            .populate("team", "name")
            .limit(20)
            .lean();
        const matches = invitations.filter(
            (invitation) => invitation.team?.name?.toLowerCase() === teamName.toLowerCase()
        );
        if (matches.length !== 1) continue;
        const match = matches[0];

        const link = `/invitations?invitationId=${match._id}`;

        notification.link = link;
        pendingUpdates.push({ notification, link });
    }

    if (pendingUpdates.length) {
        await Notification.bulkWrite(
            pendingUpdates.map(({ notification, link }) => ({
                updateOne: {
                    filter: {
                        _id: notification._id,
                        recipient: recipientId,
                        $or: [
                            { link: "" },
                            { link: "/invitations" },
                            { link: "/reviews" },
                            { link: "/teams" },
                            { link: { $regex: "^/teams/" } },
                            { link: { $exists: false } },
                        ],
                    },
                    update: { $set: { link } },
                },
            })),
            { ordered: false }
        );
    }
};

const removeNotificationsForDeletedReviews = async (recipientId) => {
    const linkedNotifications = await Notification.find({
        recipient: recipientId,
        type: { $in: ["review", "review_status", "comment", "ai_review"] },
        link: { $regex: "^/reviews/[a-fA-F0-9]{24}($|[?#/])" },
    })
        .select("_id link")
        .lean();
    if (!linkedNotifications.length) return;

    const targets = linkedNotifications
        .map((item) => ({
            item,
            reviewId: item.link.match(/^\/reviews\/([a-f\d]{24})(?:$|[?#/])/i)?.[1],
        }))
        .filter(({ reviewId }) => reviewId);
    const existingIds = new Set(
        (
            await Review.find({
                _id: { $in: [...new Set(targets.map(({ reviewId }) => reviewId))] },
            }).distinct("_id")
        ).map(String)
    );
    const staleIds = targets
        .filter(({ reviewId }) => !existingIds.has(reviewId.toLowerCase()))
        .map(({ item }) => item._id);
    if (staleIds.length)
        await Notification.deleteMany({ _id: { $in: staleIds }, recipient: recipientId });
};

const getMyNotifications = async (req, res) => {
    try {
        const requestedPage = Number.parseInt(req.query.page, 10);
        const requestedLimit = Number.parseInt(req.query.limit, 10);
        const page =
            Number.isFinite(requestedPage) && requestedPage > 0
                ? Math.min(requestedPage, 1000000)
                : 1;
        const limit =
            Number.isFinite(requestedLimit) && requestedLimit > 0
                ? Math.min(requestedLimit, 50)
                : 25;
        const requestedFilter = req.query.filter;
        const filter = ["all", "unread", "read"].includes(requestedFilter)
            ? requestedFilter
            : "all";
        const baseQuery = { recipient: req.user._id };
        const listQuery = { ...baseQuery };
        if (filter === "unread") listQuery.isRead = false;
        if (filter === "read") listQuery.isRead = true;

        await removeNotificationsForDeletedReviews(req.user._id);

        const [notifications, total, unreadCount] = await Promise.all([
            Notification.find(listQuery)
                .populate("sender", "name email")
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit),
            Notification.countDocuments(listQuery),
            Notification.countDocuments({ ...baseQuery, isRead: false }),
        ]);

        await backfillLegacyTargets(notifications, req.user._id);

        return res.status(200).json({
            notifications,
            page,
            limit,
            total,
            pages: Math.max(1, Math.ceil(total / limit)),
            unreadCount,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const markNotificationAsRead = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid notification ID" });
        }
        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, recipient: req.user._id },
            { $set: { isRead: true } },
            { new: true }
        );
        if (!notification) return res.status(404).json({ message: "Notification not found" });
        const unreadCount = await emitNotificationState(req.user._id, {
            action: "read",
            notificationId: notification._id,
        });
        return res
            .status(200)
            .json({ message: "Notification marked as read", notification, unreadCount });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const markAllNotificationsAsRead = async (req, res) => {
    try {
        await Notification.updateMany(
            { recipient: req.user._id, isRead: false },
            { $set: { isRead: true } }
        );
        const unreadCount = await emitNotificationState(req.user._id, { action: "read-all" });
        return res.status(200).json({ message: "All notifications marked as read", unreadCount });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteNotification = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid notification ID" });
        }
        const notification = await Notification.findOneAndDelete({
            _id: req.params.id,
            recipient: req.user._id,
        });
        if (!notification) return res.status(404).json({ message: "Notification not found" });
        const unreadCount = await emitNotificationState(req.user._id, {
            action: "deleted",
            notificationId: notification._id,
        });
        return res.status(200).json({ message: "Notification deleted successfully", unreadCount });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getMyNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
};
