const { getAiReviewLimits } = require("../config/aiReviewLimits");

const getPublicAIReviewLimits = (_req, res) => {
    const { maxFileSizeKB, maxLines } = getAiReviewLimits();
    return res.status(200).json({ maxFileSizeKB, maxLines });
};

module.exports = { getPublicAIReviewLimits };
