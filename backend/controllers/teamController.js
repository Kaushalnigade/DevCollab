const Team = require("../models/Team");

const createTeam = async (req, res) => {
  try {
    const { name } = req.body;

    const team = await Team.create({
      name,
      createdBy: req.user._id,
      members: [req.user._id],
    });

    res.status(201).json(team);
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const getTeams = async (req, res) => {
  try {
    const teams = await Team.find({
      $or: [
        { createdBy: req.user._id },
        { members: req.user._id },
      ],
    })
      .populate("createdBy", "name email")
      .populate("members", "name email");

    res.status(200).json(teams);
  } catch (error) {
    console.error("Get teams error:", error.message);

    res.status(500).json({
      message: "Failed to retrieve teams",
    });
  }
};

const getTeamById = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    const userId = req.user._id.toString();

    const isCreator = team.createdBy.toString() === userId;

    const isMember = team.members.some(
      (memberId) => memberId.toString() === userId
    );

    if (!isCreator && !isMember) {
      return res.status(403).json({
        message: "You are not authorized to access this team",
      });
    }

    await team.populate("createdBy", "name email");
    await team.populate("members", "name email");

    return res.status(200).json(team);
  } catch (error) {
    console.error("Get team by ID error:", error.message);

    return res.status(500).json({
      message: "Failed to retrieve team details",
    });
  }
};


const updateTeam = async (req, res) => {
  try {
    const { name } = req.body;

    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    team.name = name || team.name;

    await team.save();

    res.status(200).json({
      message: "Team Updated",
      team,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const deleteTeam = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    await team.deleteOne();

    res.status(200).json({
      message: "Team Deleted Successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const addMember = async (req, res) => {
  try {
    const { email } = req.body;

    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    const User = require("../models/User");

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (team.members.includes(user._id)) {
      return res.status(400).json({
        message: "User already in team",
      });
    }

    team.members.push(user._id);

    await team.save();

    res.status(200).json({
      message: "Member Added Successfully",
      team,
    });
  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

const removeMember = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found",
      });
    }

    // Only creator can remove members
    if (team.createdBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "Only team creator can remove members",
      });
    }

    const memberId = req.params.memberId;

    // Creator cannot remove themselves
    if (team.createdBy.toString() === memberId) {
      return res.status(400).json({
        message: "Team creator cannot remove themselves",
      });
    }

    // Check if member exists in team
    if (!team.members.includes(memberId)) {
      return res.status(404).json({
        message: "Member not found in team",
      });
    }

    // Remove member
    team.members = team.members.filter(
      (member) => member.toString() !== memberId
    );

    await team.save();

    res.status(200).json({
      message: "Member removed successfully",
      team,
    });

  } catch (error) {
    res.status(500).json({
      message: error.message,
    });
  }
};

module.exports = {
  createTeam,
  getTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
  addMember,
  removeMember,
};