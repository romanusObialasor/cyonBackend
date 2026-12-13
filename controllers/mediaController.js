const Media = require("../models/Media");
const Event = require("../models/Event");
const cloudinary = require("../config/cloudinary");
const { uploadBufferToCloudinary } = require("../utils/cloudinaryHelper");
const { canManageStation } = require("./stationController");

// @desc    Get a single image + prev/next sibling IDs in the same event
// @route   GET /api/media/:mediaId
// @access  Public
const getSingleMedia = async (req, res) => {
  try {
    const { mediaId } = req.params;

    const media = await Media.findById(mediaId)
      .populate("stationId", "name profilePic")
      .populate("eventId", "title eventDate")
      .populate("uploadedBy", "name role")
      .lean();

    if (!media) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    // Find sibling photo IDs in the same event for Next / Previous navigation
    const siblingPhotos = await Media.find({ eventId: media.eventId._id })
      .sort({ createdAt: -1 })
      .select("_id")
      .lean();

    const currentIndex = siblingPhotos.findIndex(
      (item) => item._id.toString() === mediaId,
    );

    const prevPhotoId =
      currentIndex > 0 ? siblingPhotos[currentIndex - 1]._id : null;
    const nextPhotoId =
      currentIndex >= 0 && currentIndex < siblingPhotos.length - 1
        ? siblingPhotos[currentIndex + 1]._id
        : null;

    res.status(200).json({
      success: true,
      media,
      navigation: {
        prevPhotoId,
        nextPhotoId,
        position: currentIndex + 1,
        total: siblingPhotos.length,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error fetching image details.",
    });
  }
};

// @desc    Upload one or multiple images into an event folder
// @route   POST /api/media/upload/:eventId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const uploadMedia = async (req, res) => {
  try {
    const { eventId } = req.params;
    const { caption } = req.body;

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one image to upload.",
      });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event folder not found.",
      });
    }

    if (!canManageStation(req.user, event.stationId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to upload photos to this station.",
      });
    }

    const folderPath = `cyon-repository/station_${event.stationId}/event_${event._id}`;

    // Upload all selected files to Cloudinary in parallel
    const uploadPromises = req.files.map((file) =>
      uploadBufferToCloudinary(file.buffer, folderPath),
    );
    const uploadedResults = await Promise.all(uploadPromises);

    // Create Media records in MongoDB
    const mediaDocs = uploadedResults.map((item) => ({
      imageUrl: item.url,
      publicId: item.publicId,
      caption: caption || "",
      stationId: event.stationId,
      eventId: event._id,
      uploadedBy: req.user._id,
    }));

    const createdMedia = await Media.insertMany(mediaDocs);

    // If the event folder doesn't have a coverImage yet, use the first uploaded photo
    if (!event.coverImage?.url && uploadedResults.length > 0) {
      event.coverImage = {
        url: uploadedResults[0].url,
        publicId: "", // Leave empty so deleting this single photo doesn't break cover ref logic
      };
      await event.save();
    }

    res.status(201).json({
      success: true,
      message: `${createdMedia.length} photo(s) uploaded successfully.`,
      count: createdMedia.length,
      media: createdMedia,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error uploading images.",
    });
  }
};

// @desc    Update an image's caption (or replace the image file)
// @route   PUT /api/media/:mediaId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const updateMedia = async (req, res) => {
  try {
    const { mediaId } = req.params;
    const { caption } = req.body;

    const media = await Media.findById(mediaId);
    if (!media) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    if (!canManageStation(req.user, media.stationId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this image.",
      });
    }

    if (caption !== undefined) {
      media.caption = caption.trim();
    }

    // Optional: replace image file if a new file was attached
    if (req.file) {
      if (media.publicId) {
        await cloudinary.uploader.destroy(media.publicId);
      }
      const folderPath = `cyon-repository/station_${media.stationId}/event_${media.eventId}`;
      const newUpload = await uploadBufferToCloudinary(
        req.file.buffer,
        folderPath,
      );
      media.imageUrl = newUpload.url;
      media.publicId = newUpload.publicId;
    }

    await media.save();

    res.status(200).json({
      success: true,
      message: "Image updated successfully.",
      media,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error updating image.",
    });
  }
};

// @desc    Delete a single image
// @route   DELETE /api/media/:mediaId
// @access  Private (SUPERADMIN or assigned STATION_ADMIN)
const deleteMedia = async (req, res) => {
  try {
    const { mediaId } = req.params;

    const media = await Media.findById(mediaId);
    if (!media) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    if (!canManageStation(req.user, media.stationId)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this image.",
      });
    }

    // 1. Delete from Cloudinary
    if (media.publicId) {
      await cloudinary.uploader.destroy(media.publicId);
    }

    // 2. Delete from MongoDB
    await Media.findByIdAndDelete(mediaId);

    res.status(200).json({
      success: true,
      message: "Image deleted successfully.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message || "Error deleting image.",
    });
  }
};

module.exports = {
  getSingleMedia,
  uploadMedia,
  updateMedia,
  deleteMedia,
};
