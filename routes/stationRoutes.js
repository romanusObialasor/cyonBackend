const express = require("express");
const router = express.Router();
const {
  getAllStations,
  getStationById,
  createStation,
  updateStation,
  deleteStation,
} = require("../controllers/stationController");
const { protect, authorize } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

const stationImageUploads = upload.fields([
  { name: "coverImage", maxCount: 1 },
  { name: "profilePic", maxCount: 1 },
]);

// Public routes
router.get("/", getAllStations);
router.get("/:stationId", getStationById);

// Protected routes
router.post(
  "/",
  protect,
  authorize("SUPERADMIN"),
  stationImageUploads,
  createStation,
);

router.put(
  "/:stationId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  stationImageUploads,
  updateStation,
);

router.delete("/:stationId", protect, authorize("SUPERADMIN"), deleteStation);

module.exports = router;
