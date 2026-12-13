const express = require("express");
const router = express.Router();
const {
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  getAllEvents,
} = require("../controllers/eventController");
const { protect, authorize } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

// Public route
router.get("/:eventId", getEventById);
router.get("/", getAllEvents);
// Protected routes
router.post(
  "/",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  upload.single("coverImage"),
  createEvent,
);

router.put(
  "/:eventId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  upload.single("coverImage"),
  updateEvent,
);

router.delete(
  "/:eventId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  deleteEvent,
);

module.exports = router;
