const Invitation = require("../models/Invitation");
const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");
const { notifyUser } = require("../utils/notifications");

const sendInvitation = async (req, res) => {
  try {
    const { teamId, email } = req.body;

    const team = await Team.findById(teamId);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    if (team.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "Only team creator can send invitations",
      });
    }

    const receiver = await User.findOne({ email });

    if (!receiver) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (team.members.includes(receiver._id)) {
      return res.status(400).json({
        message: "User is already a team member",
      });
    }

    const existingInvitation = await Invitation.findOne({
      team: teamId,
      receiver: receiver._id,
      status: "pending",
    });

    if (existingInvitation) {
      return res.status(400).json({
        message: "Invitation already sent",
      });
    }

    const invitation = await Invitation.create({
      team: teamId,
      sender: req.user._id,
      receiver: receiver._id,
    });

    void notifyUser({ recipient: receiver._id, sender: req.user._id, type: "invitation", message: `You were invited to join ${team.name}`, link: `/invitations?invitationId=${invitation._id}` }).catch((error) => console.error("Invitation notification failed:", error.message));

    res.status(201).json({
      message: "Invitation sent successfully",
      invitation,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const acceptInvitation = async (req, res) => {
  try {
    const invitation = await Invitation.findById(req.params.id);

    if (!invitation) {
      return res.status(404).json({
        message: "Invitation not found",
      });
    }

    if (invitation.receiver.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "You are not authorized to accept this invitation",
      });
    }

    if (invitation.status !== "pending") {
      return res.status(400).json({
        message: "Invitation already processed",
      });
    }

    const team = await Team.findById(invitation.team);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    if (team.members.includes(req.user._id)) {
      return res.status(400).json({
        message: "You are already a team member",
      });
    }

    team.members.push(req.user._id);

    await team.save();

    invitation.status = "accepted";

    await invitation.save();
    void notifyUser({ recipient: invitation.sender, sender: req.user._id, type: "invitation", message: `${req.user.name} accepted the invitation to ${team.name}`, link: `/invitations?invitationId=${invitation._id}` }).catch((error) => console.error("Invitation response notification failed:", error.message));

    res.status(200).json({
      message: "Invitation accepted successfully",
      invitation,
      team,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const rejectInvitation = async (req, res) => {
  try {
    const invitation = await Invitation.findById(req.params.id);

    if (!invitation) {
      return res.status(404).json({
        message: "Invitation not found",
      });
    }

    // Only the receiver can reject the invitation
    if (invitation.receiver.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "You are not authorized to reject this invitation",
      });
    }

    // Invitation must be pending
    if (invitation.status !== "pending") {
      return res.status(400).json({
        message: "Invitation already processed",
      });
    }

    invitation.status = "rejected";

    await invitation.save();
    const team = await Team.findById(invitation.team).select("name");
    void notifyUser({ recipient: invitation.sender, sender: req.user._id, type: "invitation", message: `${req.user.name} declined your invitation${team ? ` to ${team.name}` : ""}`, link: `/invitations?invitationId=${invitation._id}` }).catch((error) => console.error("Invitation response notification failed:", error.message));

    res.status(200).json({
      message: "Invitation rejected successfully",
      invitation,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getPendingInvitations = async (req, res) => {
  try {
    const invitations = await Invitation.find({
      receiver: req.user._id,
      status: "pending",
    })
      .populate("team", "name")
      .populate("sender", "name email");

    res.status(200).json(invitations);

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getInvitationById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: "Invalid invitation ID" });
    }

    const invitation = await Invitation.findOne({
      _id: req.params.id,
      $or: [{ sender: req.user._id }, { receiver: req.user._id }],
    })
      .populate("team", "name")
      .populate("sender", "name email")
      .populate("receiver", "name email");

    if (!invitation) {
      return res.status(404).json({ message: "Invitation not found" });
    }

    return res.status(200).json(invitation);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  sendInvitation,
  acceptInvitation,
  rejectInvitation,
  getPendingInvitations,
  getInvitationById,
};
