const Invitation = require("../models/Invitation");
const Team = require("../models/Team");
const User = require("../models/User");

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

module.exports = {
  sendInvitation,
};