const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
        },

        email: {
            type: String,
            required: true,
            unique: true,
        },

        password: {
            type: String,
            required: true,
            select: false,
        },

        emailVerifiedAt: { type: Date, default: null },
        tokenVersion: { type: Number, default: 0, min: 0 },

        role: {
            type: String,
            default: "student",
        },

        skills: {
            type: [String],
            default: [],
        },

        github: {
            type: String,
            default: "",
        },

        linkedin: {
            type: String,
            default: "",
        },

        college: {
            type: String,
            default: "",
        },
    },
    {
        timestamps: true,
    }
);

function removeSecrets(_doc, result) {
    delete result.password;
    delete result.tokenVersion;
    return result;
}

userSchema.set("toJSON", { transform: removeSecrets });
userSchema.set("toObject", { transform: removeSecrets });

module.exports = mongoose.model("User", userSchema);
