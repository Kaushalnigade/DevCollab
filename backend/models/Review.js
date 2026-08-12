const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      required: true,
    },

    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    status: {
      type: String,
      enum: ["Open", "Approved", "Changes Requested"],
      default: "Open",
    },

    aiReview: {
    summary: {
        type: String,
        default: "",
    },

    bugs: {
        type: [String],
        default: [],
    },

    codeQuality: {
        type: [String],
        default: [],
    },

    securityIssues: {
        type: [String],
        default: [],
    },

    performanceIssues: {
        type: [String],
        default: [],
    },

    suggestions: {
        type: [String],
        default: [],
    },
  },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Review", reviewSchema);