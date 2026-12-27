const express = require("express");
const { protect } = require("../middleware/authMiddleware");
const { getAnalytics } = require("../controllers/analyticsController");

const router = express.Router();
router.get(
    "/",
    (_req, res, next) => {
        res.set("Cache-Control", "private, no-store");
        next();
    },
    protect,
    getAnalytics
);

module.exports = router;
