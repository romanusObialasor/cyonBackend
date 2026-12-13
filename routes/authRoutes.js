const express = require("express");
const router = express.Router();
const {
  registerSuperadmin,
  loginUser,
  createStationAdmin,
  getMe,
} = require("../controllers/authController");
const { protect, authorize } = require("../middleware/authMiddleware");

router.post("/register-superadmin", registerSuperadmin);
router.post("/login", loginUser);
router.post(
  "/station-admins",
  protect,
  authorize("SUPERADMIN"),
  createStationAdmin,
);
router.get("/me", protect, getMe);

module.exports = router;
