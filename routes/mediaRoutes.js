const express = require("express");
const router = express.Router();
const {
  getSingleMedia,
  uploadMedia,
  updateMedia,
  deleteMedia,
} = require("../controllers/mediaController");
const { protect, authorize } = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");

// Public route (view single photo)
router.get("/:mediaId", getSingleMedia);

// Protected routes (batch upload up to 20 images at once)
router.post(
  "/upload/:eventId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  upload.array("images", 20),
  uploadMedia,
);

router.put(
  "/:mediaId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  upload.single("image"),
  updateMedia,
);

router.delete(
  "/:mediaId",
  protect,
  authorize("SUPERADMIN", "STATION_ADMIN"),
  deleteMedia,
);

module.exports = router;
