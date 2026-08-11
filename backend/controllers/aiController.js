const File = require("../models/File");
const Review = require("../models/Review");

const {
    readSourceCode,
    reviewCode,
} = require("../services/aiService");


const reviewFileWithAI = async (req, res) => {

    try {

        const { fileId } = req.params;

        // Find uploaded file
        const file = await File.findById(fileId);

        if (!file) {
            return res.status(404).json({
                message: "File not found",
            });
        }

        // Read source code from uploaded file
        const code = readSourceCode(file.fileUrl);

        // Send code to Gemini
        const aiReview = await reviewCode(code);

        // Return AI review
        res.status(200).json({
            message: "AI review generated successfully",
            file: {
                id: file._id,
                name: file.originalName,
            },
            review: aiReview,
        });

    } catch (error) {

        console.error("AI Review Error:", error);

        res.status(500).json({
            message: error.message,
        });

    }
};


module.exports = {
    reviewFileWithAI,
};