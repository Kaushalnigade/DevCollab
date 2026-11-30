const { protect } = require("../middleware/authMiddleware");
const express = require("express");

const {
  registerUser,
  loginUser,
  getMe,
  updateMe,
} = require("../controllers/authController");
const { deleteMyAccount } = require("../controllers/accountController");

const router = express.Router();

router.post("/register", registerUser);

router.post("/login", loginUser);

router.get("/me", protect, getMe);
router.patch("/me", protect, updateMe);
router.delete("/me", protect, deleteMyAccount);

module.exports = router;
