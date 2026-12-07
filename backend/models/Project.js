const mongoose = require("mongoose");
const { getProjectTeamIds } = require("../utils/projectTeams");

const projectSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },

        description: {
            type: String,
            default: "",
            trim: true,
        },

        // Legacy primary-team reference retained for existing API consumers/data.
        team: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Team",
            required: true,
        },

        // Canonical relationship: one project can be shared by multiple teams.
        teams: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Team",
            },
        ],

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

// Backfill the canonical array from the legacy single-team field and keep the
// legacy field aligned with the first assigned team on every save.
projectSchema.pre("validate", function () {
    const teamIds = getProjectTeamIds(this);
    this.teams = teamIds.map((teamId) => new mongoose.Types.ObjectId(teamId));
    if (this.teams.length) this.team = this.teams[0];
});

module.exports = mongoose.model("Project", projectSchema);
