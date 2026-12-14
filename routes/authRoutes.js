const express = require("express");
const router = express.Router();
const {
  registerSuperadmin,
  loginUser,
  createStationAdmin,
  getMe,
  getAllUsers,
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
router.get("/users", protect, authorize("SUPERADMIN"), getAllUsers);

module.exports = router;
